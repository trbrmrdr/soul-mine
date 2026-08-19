// Grass Reference Layer — vertex-часть порта r3f-procedural-grass
// (Ming-Jyun Hung, MIT — Components/Grass/LICENSE.momentchan-r3f-procedural-grass.txt).
// Per-blade данные (Voronoi-куст, параметры травинки, поворот к ветру, сила
// ветра, высота/нормаль рельефа, presence кольца) приходят из compute-pass
// (reference_compute.glsl) четырьмя текстурами кольца; здесь остаётся только
// геометрия травинки: кубический Bezier, качание, LOD-складывание, cull и
// view-dependent псевдотолщина. Файл разделён маркером «MAIN» (см. конец
// объявлений): первая часть вставляется после <common>, вторая заменяет
// <beginnormal_vertex> в MeshStandardMaterial (GrassReferencePatch.ts).
// highp обязательно: precision sampler-а определяет точность выборки float-текстур.
uniform highp sampler2D uRefBladeParamsTex;
uniform highp sampler2D uRefClumpDataTex;
uniform highp sampler2D uRefMotionTex;
uniform highp sampler2D uRefGroundTex;

uniform float uRefRes;
// Целочисленный индекс центральной клетки сетки кольца: root = cellIndex * spacing
// + jitter(cellIndex) — та же формула, что в compute-pass (точные целые).
uniform vec2 uRefOriginCell;
uniform float uRefSpacing;
// world = field + uRefFieldToWorld; y — подъём/опускание слоя над рельефом.
uniform vec3 uRefFieldToWorld;
uniform float uRefBladeSegments;
uniform float uRefBaseWidth;
uniform float uRefTipThin;
uniform float uRefThickness;
uniform float uRefWindTime;
uniform vec2 uRefWindDir;
uniform vec2 uRefSwayFreq;
uniform float uRefSwayStrength;
uniform vec2 uRefWindDistance;
uniform vec2 uRefLod;
uniform vec3 uRefCull;
uniform float uRefSlopeAlign;
// Точка отсчёта дистанций cull/ветер: 0 — камера (как в оригинале), 1 — якорь (герой).
uniform float uRefDistMode;
uniform vec3 uRefAnchorWorld;
// Изгиб от героя: xy — world XZ контакта, z — радиус, w — сила 0..1.
uniform vec4 uRefContact;
uniform float uRefContactPush;
uniform float uRefContactFlatten;
// Impact-волны (createWaveLogic оригинала): xy — центр в data-field, z — старт (с),
// w — maxRadius; второй массив: x — lifetime, y — seed. maxRadius <= 0 — слот пуст.
#define REF_MAX_WAVES 8
uniform vec4 uRefWaves[REF_MAX_WAVES];
uniform vec2 uRefWaveMeta[REF_MAX_WAVES];
uniform float uRefWavePush;
uniform float uRefWaveTime;

varying float vRefHeight;
varying vec2 vRefUv;
varying vec3 vRefN;
varying vec3 vRefTangent;
varying vec3 vRefSide;
varying vec2 vRefToCenter;
varying vec3 vRefWorldPos;
varying float vRefClumpSeed;
varying float vRefBladeSeed;
varying float vRefWave;
varying float vRefCrackle;

const float REF_PI = 3.14159265359;
const float REF_TWO_PI = 6.28318530718;
uint refPcg(uint v) {
    uint state = v * 747796405u + 2891336453u;
    uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
    return (word >> 22u) ^ word;
}

float refCellHash(vec2 cell, uint salt) {
    uvec2 c = uvec2(ivec2(floor(cell + 0.5)) + ivec2(0x20000000));
    uint h = refPcg(refPcg(refPcg(c.x + salt) + c.y) + salt * 7919u);
    return float(h) * (1.0 / 4294967296.0);
}

vec2 refCellHash2(vec2 cell, uint salt) {
    return vec2(refCellHash(cell, salt), refCellHash(cell, salt + 101u));
}

vec2 refSafeNormalize(vec2 v) {
    float m2 = dot(v, v);
    return (m2 > 1e-6) ? v * inversesqrt(m2) : vec2(1.0, 0.0);
}

vec2 refRotate2D(vec2 v, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec2(v.x * c - v.y * s, v.x * s + v.y * c);
}

vec3 refRotateAxis(vec3 v, vec3 axis, float a) {
    float c = cos(a);
    float s = sin(a);
    return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
}

// ---- Bezier blade ----
vec3 refBezier3(vec3 p0, vec3 p1, vec3 p2, vec3 p3, float t) {
    float u = 1.0 - t;
    return u * u * u * p0 + 3.0 * u * u * t * p1 + 3.0 * u * t * t * p2 + t * t * t * p3;
}

vec3 refBezier3Tangent(vec3 p0, vec3 p1, vec3 p2, vec3 p3, float t) {
    float u = 1.0 - t;
    return 3.0 * u * u * (p1 - p0) + 6.0 * u * t * (p2 - p1) + 3.0 * t * t * (p3 - p2);
}

vec3 refWindDirection3() {
    vec2 d = refSafeNormalize(uRefWindDir);
    return vec3(d.x, 0.0, d.y);
}

void refApplyWindPush(inout vec3 p1, inout vec3 p2, inout vec3 p3, float windStrength, float height) {
    vec3 windDir = refWindDirection3();
    p1 += windDir * (windStrength * height * 0.08);
    p2 += windDir * (windStrength * height * 0.15);
    p3 += windDir * (windStrength * height * 0.25);
}

void refApplyWindSway(
    inout vec3 p1, inout vec3 p2, inout vec3 p3,
    float windStrength, float height, float perBladeHash01, float t, vec2 worldXZ
) {
    vec3 W = refWindDirection3();
    vec3 CW = normalize(vec3(-W.z, 0.0, W.x));
    vec2 windDir2 = vec2(W.x, W.z);
    float seed = mod(perBladeHash01 * 3.567, 1.0);
    float gust = 0.65 + 0.35 * sin(uRefWindTime * 0.35 + seed * 6.28318);
    float wave = dot(worldXZ, windDir2) * 0.15;
    float baseFreq = mix(uRefSwayFreq.x, uRefSwayFreq.y, seed);
    float phase = perBladeHash01 * 6.28318 + wave;
    float low = sin(uRefWindTime * baseFreq + phase + t * 2.2);
    float high = sin(uRefWindTime * (baseFreq * 5.0) + phase * 1.7 + t * 5.0);
    float amp = height * windStrength;
    float swayLow = amp * gust * uRefSwayStrength;
    float swayHigh = amp * 0.8 * uRefSwayStrength;
    vec3 dir = normalize(W + CW * (high * 0.35));
    p1 += dir * (low * swayLow * 0.25 + high * swayHigh * 0.25 * 0.3);
    p2 += dir * (low * swayLow * 0.55 + high * swayHigh * 0.55 * 0.6);
    p3 += dir * (low * swayLow * 1.00 + high * swayHigh * 1.00 * 1.0);
}

vec3 refViewDependentTilt(vec3 posW, vec3 tangentW, vec3 sideW, vec3 normalW, vec2 uvCoords, float t) {
    vec3 camDirW = normalize(cameraPosition - posW);
    mat3 toLocal = mat3(tangentW, sideW, normalW);
    vec3 camDirLocal = normalize(transpose(toLocal) * camDirW);
    float edgeMask = (uvCoords.x - 0.5) * camDirLocal.y;
    edgeMask *= pow(abs(camDirLocal.y), 1.2);
    edgeMask = clamp(edgeMask, 0.0, 1.0);
    float centerMask = pow(1.0 - t, 0.5) * pow(t + 0.05, 0.33);
    centerMask = clamp(centerMask, 0.0, 1.0);
    float tilt = uRefThickness * edgeMask * centerMask;
    vec3 nXZ = normalize(normalW * vec3(1.0, 0.0, 1.0));
    return posW + nXZ * tilt;
}

void refBezierControlPoints(float discreteType, float height, float bend, out vec3 p1, out vec3 p2) {
    if (discreteType == 0.0) {
        p1 = vec3(0.0, height * 0.4, bend * 0.5);
        p2 = vec3(0.0, height * 0.75, bend * 0.7);
    } else if (discreteType == 1.0) {
        p1 = vec3(0.0, height * 0.35, bend * 0.6);
        p2 = vec3(0.0, height * 0.7, bend * 0.8);
    } else {
        p1 = vec3(0.0, height * 0.3, bend * 0.7);
        p2 = vec3(0.0, height * 0.65, bend * 1.0);
    }
}

float refEaseOutCubic(float x) { return 1.0 - pow(1.0 - x, 3.0); }
float refEaseOutExpo(float x) { return x >= 1.0 ? 1.0 : 1.0 - pow(2.0, -10.0 * x); }

// Порт createWaveLogic: сила кольца (форма × fade) и толчок наружу; wave.w = 0 — пусто.
vec4 refWaves(vec2 fieldXZ) {
    float strength = 0.0;
    vec2 force = vec2(0.0);
    for (int i = 0; i < REF_MAX_WAVES; i++) {
        vec4 wave = uRefWaves[i];
        if (wave.w <= 0.0) continue;
        vec2 meta = uRefWaveMeta[i];
        float age = uRefWaveTime - wave.z;
        float life = max(meta.x, 0.001);
        float progress = mix(refEaseOutCubic(age / life), refEaseOutExpo(age / life), meta.y);
        if (progress <= 0.0 || progress >= 1.0) continue;
        float currentRadius = wave.w * progress;
        vec2 toWave = fieldXZ - wave.xy;
        float dist = length(toWave);
        float ringWidth = wave.w * 0.2;
        float shape = smoothstep(ringWidth, 0.0, abs(dist - currentRadius));
        float fade = smoothstep(1.0, 0.5, progress) * smoothstep(0.0, 0.1, progress);
        float combined = shape * fade;
        strength += combined;
        force += (dist > 1e-4 ? toWave / dist : vec2(1.0, 0.0)) * (combined * 0.7);
    }
    return vec4(force, strength, 0.0);
}

// LOD-складывание нечётных рядов: в оригинале бинарный step по дистанции —
// при движении камеры травинки на границе LOD «щёлкают»; здесь переход
// непрерывный по всему диапазону lod.
float refLodPositionT(float shapeT, float dist) {
    float lodWeight = smoothstep(uRefLod.x, uRefLod.y, dist);
    float totalSegments = max(1.0, uRefBladeSegments);
    float vertexRow = floor(shapeT * totalSegments + 0.5);
    float foldedRow = floor(vertexRow / 2.0) * 2.0;
    return mix(vertexRow, foldedRow, lodWeight) / totalSegments;
}
//__MAIN__
    // ---- Grass Reference Layer: геометрия травинки по per-blade текстурам ----
    float refShapeT = uv.y;
    float refS = (uv.x - 0.5) * 2.0;

    int refN = int(uRefRes + 0.5);
    ivec2 refTexel = ivec2(gl_InstanceID % refN, gl_InstanceID / refN);
    vec4 refBladeP = texelFetch(uRefBladeParamsTex, refTexel, 0);
    vec4 refClumpD = texelFetch(uRefClumpDataTex, refTexel, 0);
    vec4 refMotion = texelFetch(uRefMotionTex, refTexel, 0);
    vec4 refGround = texelFetch(uRefGroundTex, refTexel, 0);

    // Root в data-field — та же формула, что в compute-pass (texel ↔ травинка).
    float refGridX = float(refTexel.y);
    float refGridZ = float(refTexel.x);
    vec2 refCellIndex = uRefOriginCell + vec2(refGridX, refGridZ) - floor(uRefRes * 0.5);
    vec2 refRootField = refCellIndex * uRefSpacing + (refCellHash2(refCellIndex, 3u) - 0.5) * (uRefSpacing * 0.9);
    vec2 refRootWorldXZ = refRootField + uRefFieldToWorld.xz;

    float refHeight = refBladeP.x;
    float refWidth = refBladeP.y;
    float refBend = refBladeP.z;
    float refBladeType = floor(refBladeP.w * 3.0);
    vec2 refToCenterDir = refClumpD.xy;
    float refPresenceK = refClumpD.z * refGround.z;
    float refClumpSeed = refClumpD.w;
    float refFacingAngle = refMotion.x * REF_TWO_PI - REF_PI;
    float refPerBladeHash = refMotion.y;
    float refWindStrengthV = refMotion.z;

    float refGroundY = refMotion.w + uRefFieldToWorld.y;
    vec3 refWorldBase = vec3(refRootWorldXZ.x, refGroundY, refRootWorldXZ.y);
    float refCamDist = length(cameraPosition - refWorldBase);
    vec3 refDistOrigin = uRefDistMode > 0.5 ? uRefAnchorWorld : cameraPosition;
    float refDist = length(refDistOrigin - refWorldBase);
    // LOD-складывание — всегда по камере (детализация для наблюдателя).
    float refPositionT = refLodPositionT(refShapeT, refCamDist);

    float refWindFalloff = uRefWindDistance.y > 0.0
        ? 1.0 - smoothstep(uRefWindDistance.x, uRefWindDistance.y, refDist)
        : 1.0;
    float refWindS = refWindStrengthV * refWindFalloff;

    vec3 refP0 = vec3(0.0);
    vec3 refP3 = vec3(0.0, refHeight, 0.0);
    vec3 refP1;
    vec3 refP2;
    refBezierControlPoints(refBladeType, refHeight, refBend, refP1, refP2);
    refApplyWindPush(refP1, refP2, refP3, refWindS, refHeight);
    refApplyWindSway(refP1, refP2, refP3, refWindS, refHeight, refPerBladeHash, refPositionT, refRootField);

    vec3 refSpine = refBezier3(refP0, refP1, refP2, refP3, refPositionT);
    vec3 refTangent = normalize(refBezier3Tangent(refP0, refP1, refP2, refP3, refPositionT));
    vec3 refSideV = normalize(cross(vec3(0.0, 0.0, 1.0), refTangent));
    vec3 refNormalV = normalize(cross(refSideV, refTangent));

    float refCullWeight = smoothstep(uRefCull.x, uRefCull.y, refDist);
    float refIsCulled = step(1.0 - refCullWeight, refPerBladeHash);
    float refShrink = smoothstep(1.0 - refCullWeight, 1.0 - refCullWeight + 0.1, refPerBladeHash);
    float refDensityComp = mix(1.0, uRefCull.z, refCullWeight);
    float refFinalPresence = refPresenceK * (1.0 - refIsCulled) * (1.0 - refShrink);

    float refWidthFactor = (refShapeT + uRefBaseWidth) * pow(1.0 - refShapeT, uRefTipThin);
    vec3 refLocal = refSpine + refSideV * (refWidth * refDensityComp) * refWidthFactor * refS * refFinalPresence;

    refLocal.xz = refRotate2D(refLocal.xz, refFacingAngle);
    refTangent.xz = refRotate2D(refTangent.xz, refFacingAngle);
    refSideV.xz = refRotate2D(refSideV.xz, refFacingAngle);
    refTangent = normalize(refTangent);
    refSideV = normalize(refSideV);
    refNormalV = normalize(refNormalV);

    if (uRefSlopeAlign > 0.5) {
        vec2 refTnXZ = refGround.xy;
        vec3 refTn = normalize(vec3(refTnXZ.x, sqrt(max(0.0, 1.0 - dot(refTnXZ, refTnXZ))), refTnXZ.y));
        vec3 refUp = vec3(0.0, 1.0, 0.0);
        vec3 refAxis = cross(refUp, refTn);
        float refDot = clamp(dot(refUp, refTn), -1.0, 1.0);
        float refAngle = acos(refDot);
        if (length(refAxis) > 0.001) {
            refAxis = normalize(refAxis);
            refLocal = refRotateAxis(refLocal, refAxis, refAngle);
            refTangent = refRotateAxis(refTangent, refAxis, refAngle);
            refSideV = refRotateAxis(refSideV, refAxis, refAngle);
            refNormalV = refRotateAxis(refNormalV, refAxis, refAngle);
        }
    }

    // Impact-волны: толчок наружу от кольца ∝ высоте (в оригинале p1/p2/p3 × 0.3/0.7/1.2).
    vec4 refWaveData = refWaves(refRootField);
    if (refWaveData.z > 0.0001) {
        refLocal.xz += refWaveData.xy * (uRefWavePush * (0.3 + 0.9 * refShapeT) * refShapeT * refHeight * 3.0);
    }
    vRefWave = refWaveData.z;
    // «Электрический треск» кончиков: бегущий шум по миру, как vCrackleNoise оригинала.
    vRefCrackle = snoise(refRootField * 3.0 + vec2(uRefWaveTime * 2.0, -uRefWaveTime * 1.3));

    // Изгиб от героя: травинки в радиусе контакта отклоняются от него и приминаются.
    if (uRefContact.w > 0.0) {
        vec2 refAway = refRootWorldXZ - uRefContact.xy;
        float refAwayLen = length(refAway);
        float refContactK = (1.0 - smoothstep(0.0, max(uRefContact.z, 0.01), refAwayLen)) * uRefContact.w;
        if (refContactK > 0.0) {
            vec2 refAwayDir = refAwayLen > 1e-4 ? refAway / refAwayLen : vec2(1.0, 0.0);
            float refT2 = refShapeT * refShapeT;
            refLocal.xz += refAwayDir * (refContactK * refT2 * uRefContactPush * refHeight);
            refLocal.y *= 1.0 - refContactK * uRefContactFlatten * refShapeT;
        }
    }

    vec3 refPosW = refWorldBase + refLocal;
    vec3 refPosWTilted = refViewDependentTilt(refPosW, refTangent, refSideV, refNormalV, uv, refShapeT);

    vRefN = -refNormalV;
    vRefTangent = refTangent;
    vRefSide = refSideV;
    vRefToCenter = refToCenterDir;
    vRefWorldPos = refPosWTilted;
    vRefUv = uv;
    vRefHeight = refShapeT;
    vRefClumpSeed = refClumpSeed;
    vRefBladeSeed = refPerBladeHash;

    vec3 refWorldPosition = refPosWTilted;
    vec3 objectNormal = vRefN;
