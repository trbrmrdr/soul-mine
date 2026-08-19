precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 modelMatrix;
attribute vec3 position;
attribute vec3 offset;
attribute vec4 regionRect;
attribute vec2 uv;
attribute vec4 orientation;
attribute float halfRootAngleSin;
attribute float halfRootAngleCos;
attribute float stretch;
attribute float rootDensity;
#ifdef CAMERA_TILE
attribute float rootRank;
#ifndef ISLAND_SURFACE
attribute vec2 lodCloneOrigin;
#endif
#endif
uniform float _h;
// uniform float time;
varying vec2 vUv;
varying float frc;
varying float vAnimationPulse;
varying float vWindGlow;
varying float vInteractionStrength;
varying float vInteractionPulse;
varying float vInteractionIslandPulse;
varying float vLodVisibility;
varying float vSideLightFacing;

uniform vec4 uColor;
uniform vec2 uInteractionRootOffset;
uniform vec2 uInteractionWindowCenter;
uniform float uGrassWindowSize;
uniform sampler2D uInteractionMap;
uniform vec2 uInteractionTexelSize;
uniform float uInteractionEnabled;
uniform float uInteractionMaxTilt;
uniform float uInteractionDebugMixEnabled;
uniform float uInteractionDebugMix;
uniform float uInteractionDebugTrailOnly;
uniform float uInteractionWindowSize;
uniform float uInteractionPulseEnabled;
// 0 = impulse (конверт по касанию), 1 = press (следует применённому изгибу).
uniform float uInteractionPulseMode;
uniform float uInteractionPulseTravelTime;
uniform float uInteractionPulseFadeTime;
uniform float uInteractionPulseSoftness;
uniform float uInteractionPulsePressureMin;
uniform float uInteractionPulsePressureMax;
uniform float uInteractionPulseSpreadEnabled;
uniform sampler2D uInteractionPulseSpreadMap;
uniform vec2 uInteractionPulseSpreadTexelSize;
uniform float uInteractionPulseSpreadFadeInTime;
uniform float uInteractionPulseSpreadEndFalloffWidth;
uniform float uInteractionPulseSpreadReleaseTime;
uniform float uInteractionPulseSpreadReach;
uniform float uInteractionPulseSpreadSpeed;
uniform float uInteractionPulseElapsed;
uniform float uNearHalf;
uniform float uMidHalf;
uniform float uLodTransitionBlend;
uniform sampler2D uLodTransitionCurveMap;
// Вертикальный вес детализации (1 на земле → 0 к far-границе подлёта).
// Применяется только к наземной tile-раскладке; острова живут своей политикой.
uniform float uVerticalDetail;
// Пространственное растворение внешнего края окна, world units (0 = резкий край).
uniform float uOuterEdgeFade;
uniform float uGrassGroundMaskEnabled;
uniform float uGroundHeightMaskEnabled;
uniform float uGroundHeightMaskMode;
uniform float uGroundHeightMaskMin;
uniform float uGroundHeightMaskMax;
uniform float uGroundHeightMaskInvert;
uniform float uGroundHeightMaskStrength;
uniform float uGroundHeightMaskCutoff;
uniform float uGroundHeightMaskSoftness;
#ifdef CAMERA_TILE
uniform vec3 uLodPerChunk;
uniform float uGrassChunkFade;
uniform float uGrassSourcePerChunk;
#if defined(CAMERA_TILE) && !defined(ISLAND_SURFACE)
uniform float uGroundLodMorph;
uniform float uGroundLodSparsePerChunk;
uniform vec2 uGrassLocalTileCenter;
#endif
#endif
uniform float uAnimationDuration;
uniform mediump float uAnimationEnabled;
uniform float uAnimationPause;
uniform float uAnimationSoftness;
uniform float uAnimationScatter;
uniform float uWindGlowEnabled;
uniform float uWindGlowThreshold;
uniform float uWindGlowSoftness;
uniform float uWindGlowTipStart;
uniform float uWindGlowActivity;

uniform float uAmbientPulseTime;
uniform float uWindVariation;
uniform float uWindBendStrength;
uniform float uWindWaveScale;
uniform float uWindLoadedPoseEnabled;
uniform float uWindLoadedPoseLoad;
uniform float uWindLoadedPoseMaxLean;
uniform float uWindLoadedPoseGustMotion;
uniform float uWindLoadedPoseSpring;
uniform vec2 uWindDirection;
uniform float uWindPhase;
uniform mediump float uVisualDepthEnabled;
uniform float uFastOrientationEnabled;
uniform vec2 uBladeHeightScaleRange;
uniform vec2 uBladeWidthScaleRange;
uniform float uNaturalEdgeEnabled;
uniform vec2 uNaturalEdgeDensityRange;
uniform float uNaturalEdgeMinHeight;
uniform mediump float uSideLightStrength;
uniform vec2 uSideLightDirection;
// ---- Grass Variation (кусты, микроветер, бархатный свет) ----
// Формулы кластеров/качки/поворота к ветру адаптированы из r3f-procedural-grass
// и False Earth (Ming-Jyun Hung, MIT — LICENSE.momentchan-*.txt рядом с Grass).
uniform mediump float uVarEnabled;
uniform mediump float uVarVelvetEnabled;
uniform mediump float uVarClumpEnabled;
uniform float uVarClumpCellSize;
uniform float uVarClumpRadius;
uniform vec2 uVarClumpHeightRange;
uniform vec2 uVarClumpWidthRange;
uniform vec2 uVarClumpBendRange;
uniform float uVarClumpCenterYaw;
uniform float uVarClumpYaw;
uniform float uVarClumpEdgeFade;
uniform mediump float uVarMicroWindEnabled;
uniform float uVarFlutterStrength;
uniform vec2 uVarSwayFreq;
uniform float uVarHighFreqMul;
uniform float uVarCrossWind;
uniform float uVarGustBreath;
uniform float uVarTravelWave;
uniform float uVarWindFacing;
uniform float uVarTime;
uniform float uVarWindActivity;
// xyz: мировая нормаль травинки после всех изгибов, w: активность flutter 0..1.
varying vec4 vVarNormalFlutter;
// xyz: мировая ось ширины травинки, w: view depth для Far Simplify.
varying vec4 vVarSideDepth;
// xyz: мировая позиция вершины, w: стабильный seed травинки 0..1.
varying vec4 vVarWorldSeed;
// xy: направление к центру куста (XZ), z: 0 центр → 1 край, w: seed куста.
varying vec4 vVarClump;
#ifdef ISLAND_SURFACE
uniform float uIslandInteractionEnabled;
uniform vec2 uIslandInteractionCenter;
uniform vec2 uIslandInteractionDirection;
uniform float uIslandInteractionRadius;
uniform float uIslandInteractionSoftness;
uniform float uIslandInteractionStrength;
uniform float uIslandLodProgress;
uniform float uIslandLodRole;
#endif

const float PI = 3.14159265358979323846;


// https://www.geeks3d.com/20141201/how-to-rotate-a-vertex-by-a-quaternion-in-glsl/
vec3 rotateVectorByQuaternion(vec3 v, vec4 q) {
    return 2.0 * cross(q.xyz, v * q.w + cross(q.xyz, v)) + v;
}

float hash11(float n) {
    return fract(sin(n) * 43758.5453123);
}

vec2 hash21(float n) {
    return vec2(
        hash11(n + 0.173),
        hash11(n + 4.731)
    );
}

// ---- Grass Variation helpers ----
// Поворот вокруг Y на угол a: угол нормали травинки «от +Z к +X» растёт на a,
// то есть согласован с корневым quaternion vec4(0, sin(a/2), 0, cos(a/2)).
vec3 varRotateY(vec3 v, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
}

// Hash по клеткам Voronoi. Период 512 клеток делает узор бесшовно
// повторяющимся и защищает sin-hash от потери точности на больших координатах.
const float VAR_CLUMP_HASH_PERIOD = 512.0;
vec2 varHash2(vec2 p) {
    p = mod(p, VAR_CLUMP_HASH_PERIOD);
    return fract(sin(vec2(
        dot(p, vec2(127.1, 311.7)),
        dot(p, vec2(269.5, 183.3))
    )) * 43758.5453);
}

float varHash1(vec2 p) {
    p = mod(p, VAR_CLUMP_HASH_PERIOD);
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

float varWrapAngle(float a) {
    return atan(sin(a), cos(a));
}

// Ближайшая клетка Voronoi по canonical root XZ. out: distToCenter (world), cellId.
vec3 varClumpInfo(vec2 worldXZ, float cellSize) {
    vec2 cell = worldXZ / cellSize;
    vec2 baseCell = floor(cell);
    float minDist = 1e9;
    vec2 bestCell = baseCell;
    for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
            vec2 neighbor = baseCell + vec2(float(i), float(j));
            vec2 seedCoord = neighbor + varHash2(neighbor);
            vec2 diff = cell - seedCoord;
            float d2 = dot(diff, diff);
            if (d2 < minDist) {
                minDist = d2;
                bestCell = neighbor;
            }
        }
    }
    return vec3(sqrt(minDist) * cellSize, bestCell);
}

float windEnvelopeFromSample(float sampleValue) {
    float gust01 = clamp(0.5 - sampleValue * 0.5, 0.0, 1.0);
    float variableEnvelope = mix(0.2, 1.0, gust01);
    return mix(1.0, variableEnvelope, clamp(uWindVariation, 0.0, 1.0));
}

float windNoise01FromSample(float sampleValue) {
    return clamp(0.5 - sampleValue * 0.5, 0.0, 1.0);
}

float normalizedWindEnvelope(float envelope) {
    float variation = clamp(uWindVariation, 0.0, 1.0);
    if(variation <= 0.0001) return 1.0;
    float minimumEnvelope = mix(1.0, 0.2, variation);
    return clamp(
        (envelope - minimumEnvelope) / max(0.001, 1.0 - minimumEnvelope),
        0.0,
        1.0
    );
}

float grassGroundHeightMask(float height) {
    if (uGrassGroundMaskEnabled < 0.5 || uGroundHeightMaskEnabled < 0.5) return 1.0;
    float heightMax = max(uGroundHeightMaskMin + 0.0001, uGroundHeightMaskMax);
    float source = smoothstep(uGroundHeightMaskMin, heightMax, height);
    if (uGroundHeightMaskInvert > 0.5) source = 1.0 - source;
    float softness = max(0.001, uGroundHeightMaskSoftness);
    float shaped = smoothstep(
        uGroundHeightMaskCutoff - softness,
        uGroundHeightMaskCutoff + softness,
        source
    );
    float mask = mix(1.0, shaped, clamp(uGroundHeightMaskStrength, 0.0, 1.0));
    return uGroundHeightMaskMode < 0.5 ? step(0.5, mask) : mask;
}

#ifdef CAMERA_TILE
float sampleLodTransitionCurve(float value) {
    return texture2D(uLodTransitionCurveMap, vec2(clamp(value, 0.0, 1.0), 0.5)).r;
}

float getLodTransitionK(float signedDepth, float blendWidth) {
    if (signedDepth <= 0.0) return 0.0;
    if (signedDepth >= blendWidth) return 1.0;
    return sampleLodTransitionCurve(signedDepth / blendWidth);
}

#ifndef ISLAND_SURFACE
float getGroundLodCloneProgress() {
    float sourceCount = max(0.0, uGrassSourcePerChunk);
    if (sourceCount <= 0.0001) return 0.0;
    float sparseRatio = clamp(uGroundLodSparsePerChunk / sourceCount, 0.0, 1.0);
    if (rootRank <= sparseRatio || sparseRatio >= 0.9999) return 1.0;

    float morph = sampleLodTransitionCurve(clamp(uGroundLodMorph, 0.0, 1.0));
    if (morph <= 0.0001) return 0.0;
    if (morph >= 0.9999) return 1.0;
    float birth = clamp(
        (rootRank - sparseRatio) / max(0.0001, 1.0 - sparseRatio),
        0.0,
        1.0
    );
    return smoothstep(birth - 0.06, birth + 0.06, morph);
}
#endif

float getLodRootVisibility(float band, float rootRadius) {
    float nearCount = max(0.0, uLodPerChunk.x);
    float midCount = max(0.0, uLodPerChunk.y);
    float farCount = max(0.0, uLodPerChunk.z);
    float ownCount = band < 0.5
        ? nearCount
        : band < 1.5 ? midCount : farCount;
    float targetCount = ownCount;
    float blendWidth = max(0.0, uLodTransitionBlend);
    // Внешний край окна растворяется тем же alpha coverage и той же curve, что
    // внутренние N/M/F переходы: последняя полоса uOuterEdgeFade доводит
    // плотность до нуля к границе окна. blend, ch на край не влияет — это
    // отдельная настройка Outer Edge Fade.
    float edgeK = 1.0;
    if (uOuterEdgeFade > 0.0001) {
        float windowHalf = uGrassWindowSize * 0.5;
        edgeK = 1.0 - getLodTransitionK(
            rootRadius - (windowHalf - uOuterEdgeFade),
            uOuterEdgeFade
        );
    }
    if (blendWidth <= 0.0001) {
        float hardSourceCount = max(0.0, uGrassSourcePerChunk);
        float hardTargetCount = ownCount
            * clamp(uVerticalDetail, 0.0, 1.0)
            * edgeK;
        return hardSourceCount > 0.0001
            ? clamp(hardTargetCount / hardSourceCount, 0.0, 1.0)
            : 0.0;
    }

    // Каждая сторона перехода использует только уже выделенный ей compact
    // draw. Более плотная сторона оставляет общий редкий набор и проявляет
    // добавочные roots через clone morph + alpha; hidden Near-pool для Far нет.
    if (band < 0.5) {
        if (nearCount > midCount) {
            float k = getLodTransitionK(uNearHalf - rootRadius, blendWidth);
            targetCount = mix(midCount, nearCount, k);
        }
    } else if (band < 1.5) {
        if (midCount > nearCount) {
            float nearK = getLodTransitionK(rootRadius - uNearHalf, blendWidth);
            targetCount = min(targetCount, mix(nearCount, midCount, nearK));
        }
        if (midCount > farCount && uMidHalf > uNearHalf + 0.0001) {
            float farK = getLodTransitionK(uMidHalf - rootRadius, blendWidth);
            targetCount = min(targetCount, mix(farCount, midCount, farK));
        }
    } else if (farCount > midCount && uMidHalf > uNearHalf + 0.0001) {
        float k = getLodTransitionK(rootRadius - uMidHalf, blendWidth);
        targetCount = mix(midCount, farCount, k);
    }

    // Подлёт прореживает только добавочные roots поверх стабильного префикса:
    // identity не меняется, coverage растворяется как на N/M/F границах.
    targetCount *= clamp(uVerticalDetail, 0.0, 1.0) * edgeK;
    float sourceCount = max(0.0, uGrassSourcePerChunk);
    return sourceCount > 0.0001
        ? clamp(targetCount / sourceCount, 0.0, 1.0)
        : 0.0;
}
#endif

vec2 interactionDirVectorFromState(vec4 state) {
    return state.xy * 2.0 - 1.0;
}

vec4 interactionSampleStateAtCenter(vec2 uv) {
    vec2 texel = max(uInteractionTexelSize, vec2(0.000001));
    vec2 pixel = floor(uv / texel);
    vec2 centerUv = (pixel + 0.5) * texel;
    centerUv = clamp(centerUv, texel * 0.5, vec2(1.0) - texel * 0.5);
    return texture2D(uInteractionMap, centerUv);
}

// Выход волны островов для одной клетки: arrival хранит абсолютные секунды,
// сентинел -1 означает «фронт ещё не пришёл».
float islandSpreadOutputFromState(
    vec4 state,
    float travelTime,
    float pulseSoftness,
    float heightFrc
) {
    float arrival = state.r;
    float strength = clamp(state.g, 0.0, 1.0);
    float pathDistance = max(0.0, state.b);
    if (arrival < 0.0 || strength <= 0.0001 || uInteractionPulseElapsed + 0.0001 < arrival) {
        return 0.0;
    }
    float age = max(0.0, uInteractionPulseElapsed - arrival);
    float fadeInTime = max(0.0, uInteractionPulseSpreadFadeInTime);
    // Вертикальный reveal травинки (корень→кончик) — сохраняем в 3D.
    float activation = fadeInTime <= 0.0001
        ? 1.0
        : clamp(age / fadeInTime, 0.0, 1.0);
    float travelK = clamp(age / travelTime, 0.0, 1.0);
    float front = 1.0 - travelK;
    float fill = smoothstep(front - pulseSoftness, front, heightFrc);
    float reach = max(0.0, uInteractionPulseSpreadReach);
    // Общий (сессионный) фейд: вся волна гаснет вместе, а не из центра.
    // waveBirth = arrival - distance/speed выводится из каналов, т.к. шаг волны
    // stepTime = cellSize/speed даёт arrival = waveBirth + distance/speed.
    float speed = max(0.0001, uInteractionPulseSpreadSpeed);
    float sessionAge = age + pathDistance / speed;
    float fadeStartAge = reach / speed + max(travelTime, fadeInTime);
    float releaseTime = max(0.0, uInteractionPulseSpreadReleaseTime);
    float globalFade = sessionAge <= fadeStartAge
        ? 1.0
        : releaseTime <= 0.0001
            ? 0.0
            : clamp(1.0 - (sessionAge - fadeStartAge) / releaseTime, 0.0, 1.0);
    float endFalloff = min(reach, max(0.0, uInteractionPulseSpreadEndFalloffWidth));
    float edgeStrength = pathDistance > reach + 0.0001
        ? 0.0
        : endFalloff <= 0.0001
            ? 1.0
            : clamp((reach - pathDistance) / endFalloff, 0.0, 1.0);
    return fill * activation * globalFade * edgeStrength * strength;
}

// Выход вычисляется в центрах четырёх соседних клеток и билинейно
// интерполируется уже готовым. Линейно фильтровать arrival запрещено: смесь
// сентинела -1 с абсолютными секундами даёт «время в прошлом», и трава за
// фронтом загорается раньше, чем волна реально до неё дошла.
float islandSpreadOutputAt(vec2 uv, float travelTime, float pulseSoftness, float heightFrc) {
    vec2 texel = max(uInteractionPulseSpreadTexelSize, vec2(0.000001));
    vec2 pos = uv / texel - 0.5;
    vec2 base = floor(pos);
    vec2 f = clamp(pos - base, 0.0, 1.0);
    vec2 minUv = texel * 0.5;
    vec2 maxUv = vec2(1.0) - texel * 0.5;
    vec2 uv00 = clamp((base + 0.5) * texel, minUv, maxUv);
    vec2 uv11 = clamp((base + 1.5) * texel, minUv, maxUv);
    float s00 = islandSpreadOutputFromState(
        texture2D(uInteractionPulseSpreadMap, uv00), travelTime, pulseSoftness, heightFrc);
    float s10 = islandSpreadOutputFromState(
        texture2D(uInteractionPulseSpreadMap, vec2(uv11.x, uv00.y)), travelTime, pulseSoftness, heightFrc);
    float s01 = islandSpreadOutputFromState(
        texture2D(uInteractionPulseSpreadMap, vec2(uv00.x, uv11.y)), travelTime, pulseSoftness, heightFrc);
    float s11 = islandSpreadOutputFromState(
        texture2D(uInteractionPulseSpreadMap, uv11), travelTime, pulseSoftness, heightFrc);
    return clamp(mix(mix(s00, s10, f.x), mix(s01, s11, f.x), f.y), 0.0, 1.0);
}

// https://en.wikipedia.org/wiki/Slerp
vec4 slerp(vec4 v0, vec4 v1, float t) {
    // Only unit quaternions are valid rotations.
    // Normalize to avoid undefined behavior.
    normalize(v0);
    normalize(v1);

    // Compute the cosine of the angle between the two vectors.
    float dot_ = dot(v0, v1);

    // If the dot product is negative, slerp won't take
    // the shorter path. Note that v1 and -v1 are equivalent when
    // the negation is applied to all four components. Fix by
    // reversing one quaternion.
    if(dot_ < 0.0) {
        v1 = -v1;
        dot_ = -dot_;
    }

    const float DOT_THRESHOLD = 0.9995;
    if(dot_ > DOT_THRESHOLD) {
        // If the inputs are too close for comfort, linearly interpolate
        // and normalize the result.

        vec4 result = t * (v1 - v0) + v0;
        normalize(result);
        return result;
        // return easeOutSine(result);
    }

    // Since dot is in range [0, DOT_THRESHOLD], acos is safe
    float theta_0 = acos(dot_);       // theta_0 = angle between input vectors
    float theta = theta_0 * t;        // theta = angle between v0 and result
    float sin_theta = sin(theta);     // compute this value only once
    float sin_theta_0 = sin(theta_0); // compute this value only once

    float s0 = cos(theta) - dot_ * sin_theta / sin_theta_0; // == sin(theta_0 - theta) / sin(theta_0)
    float s1 = sin_theta / sin_theta_0;

    return (s0 * v0) + (s1 * v1);
}

// Hemisphere-correct normalized lerp avoids acos/sin while preserving the
// shortest quaternion path. Legacy slerp remains selectable for visual A/B.
vec4 nlerpOrientation(vec4 v0, vec4 v1, float t) {
    vec4 from = normalize(v0);
    vec4 to = normalize(v1);
    if(dot(from, to) < 0.0) {
        to = -to;
    }
    return normalize(mix(from, to, clamp(t, 0.0, 1.0)));
}

void main() {

    // Relative position of vertex along the mesh Y direction
    frc = position.y / _h;
    // frc = easeOutSine(frc);

    // frc = 1.;
    vInteractionStrength = 0.0;
    vInteractionPulse = 0.0;
    vInteractionIslandPulse = 0.0;
    vWindGlow = 0.0;
    vLodVisibility = 1.0;
    vAnimationPulse = 0.0;
    vSideLightFacing = 0.0;

    float grassWindowSize = max(1.0, uGrassWindowSize);
    float groundLodCloneProgress = 1.0;
#if defined(CAMERA_TILE) && !defined(ISLAND_SURFACE)
    groundLodCloneProgress = getGroundLodCloneProgress();
#endif
#ifdef ISLAND_SURFACE
    // Island roots are already sampled on the analytic top shell. Mesh origin
    // is the stable IslandField record anchor; no XZ wrapping/terrain lookup.
    vec2 tileOffset = modelMatrix[3].xz - uDpos.xz;
    vec2 tileLocalRoot = offset.xz;
    vec2 rootOffset = tileLocalRoot + tileOffset;
    vec2 tOffset = rootOffset;
#elif defined(CAMERA_TILE)
    // Mesh является canonical WorldField chunk и целиком едет с общей фазой
    // MorphMesh. Root identity не wrap-ается внутри render tile.
    vec2 tileOffset = modelMatrix[3].xz - uDpos.xz;
    vec2 tileLocalRoot = offset.xz;
    // Clone/grow меняет только render-position blade. Terrain, Density, Wind,
    // Interaction и LOD всегда читают неизменную canonical root identity.
    vec2 renderTileLocalRoot = mix(lodCloneOrigin, tileLocalRoot, groundLodCloneProgress);
    vec2 localLodRoot = tileLocalRoot + uGrassLocalTileCenter;
    vec2 rootOffset = tileLocalRoot + tileOffset;
    vec2 tOffset = rootOffset;
#else
    // Flow transport of grass roots (keeps count fixed and gives endless motion).
    vec2 regionCenter = regionRect.xy;
    vec2 regionHalfSize = max(regionRect.zw, vec2(0.0001));
    vec2 rootOffset = sm_path(offset.xz + uInteractionRootOffset - regionCenter, regionHalfSize) + regionCenter;
    // Ветер и цветовой pulse используют тот же field-space, что и roots.
    // Отдельный parallax multiplier создавал скольжение рисунка при WORLD_SCROLL.
    vec2 tOffset = rootOffset;
#endif
    // Эта выборка уже нужна для посадки root на Terrain. Та же высота даёт
    // точную визуальную границу Ground Mask без дополнительного texture sample.
#ifdef ISLAND_SURFACE
    float pos_in_mesh_y = offset.y;
    float groundHeightMask = 1.0;
#else
    float pos_in_mesh_y = getPosInMesh(rootOffset);
    float groundHeightMask = grassGroundHeightMask(pos_in_mesh_y);
#endif
    if(uAnimationEnabled > 0.5) {
        // Ambient/Legacy pulse использует отдельное интегрированное время.
        // В выключенном состоянии ветка не делает hash/noise работу.
        // Torus-метрика не даёт квадратный шов в цветовой маске.
        vec2 pulsePos = sm_path(tOffset, vec2(grassWindowSize * 0.5));
        float tTime = uAmbientPulseTime;
        float pulseDuration = max(0.1, uAnimationDuration);
        float pulsePause = max(0.0, uAnimationPause);
        float pulseCycleDuration = max(0.1, pulseDuration * 2.0 + pulsePause);
        float pulseCycle = floor(tTime / pulseCycleDuration);
        float pulseTime = mod(tTime, pulseCycleDuration);
        float fillProgressRaw = clamp(pulseTime / pulseDuration, 0.0, 1.0);
        float clearProgressRaw = clamp((pulseTime - pulseDuration) / pulseDuration, 0.0, 1.0);
        float fillPhase = 1.0 - step(pulseDuration, pulseTime);
        float clearPhase = step(pulseDuration, pulseTime) * (1.0 - step(pulseDuration * 2.0, pulseTime));
        vec2 pulseOriginRnd = hash21(pulseCycle * 1.173 + 0.37);
        vec2 pulseOrigin = (pulseOriginRnd - 0.5) * grassWindowSize;
        float maxRadius = grassWindowSize * 0.95;
        vec2 pulseDelta = abs(pulsePos - pulseOrigin);
        pulseDelta = min(pulseDelta, vec2(grassWindowSize) - pulseDelta);
        float distNorm = length(pulseDelta) / max(maxRadius, 0.0001);
        float spreadNoise = snoise(vec2(
            tOffset.x * 0.075 + pulseCycle * 0.41,
            tOffset.y * 0.075 - pulseCycle * 0.29
        ));
        float bladeRnd = hash11(offset.x * 12.9898 + offset.z * 78.233 + halfRootAngleSin * 37.73);
        float bladeDither = (bladeRnd - 0.5) * uAnimationScatter * 0.16;
        float activationThreshold = clamp(
            distNorm + spreadNoise * uAnimationScatter + bladeDither,
            0.0,
            1.0
        );
        float pulseSoftness = max(0.001, uAnimationSoftness);
        float clearSoftness = pulseSoftness * 1.35 + 0.015;
        float fillProgress = -pulseSoftness + fillProgressRaw * (1.0 + pulseSoftness * 2.0);
        float clearProgress = -clearSoftness + clearProgressRaw * (1.0 + clearSoftness * 2.0);
        float fillState = 1.0 - smoothstep(
            fillProgress - pulseSoftness,
            fillProgress + pulseSoftness,
            activationThreshold
        );
        float clearState = smoothstep(
            clearProgress - clearSoftness,
            clearProgress + clearSoftness,
            activationThreshold
        );
        vAnimationPulse = fillPhase * fillState + clearPhase * clearState;
    }

    vec2 windDir = length(uWindDirection) > 0.0001
        ? normalize(uWindDirection)
        : normalize(vec2(1.0));
    float windEnvelope = 1.0;
    float windSpringRelease = 0.0;
    float windBendAngle = 0.0;
    float windGlowSignal = 0.0;
    float loadedPoseEnabled = step(0.5, uWindLoadedPoseEnabled);
    float loadedPoseLoad = clamp(uWindLoadedPoseLoad, 0.0, 1.0);
    float loadedPoseMaxLean = clamp(uWindLoadedPoseMaxLean, 0.0, 1.45);
    bool loadedPoseActive = loadedPoseEnabled > 0.5
        && loadedPoseLoad > 0.00001
        && loadedPoseMaxLean > 0.00001;
    bool legacyWindActive = loadedPoseEnabled < 0.5
        && abs(uWindBendStrength) > 0.00001;
    // Grass Variation: микроветер читает тот же крупный порыв (windNoise01), а не
    // второе поле; без активности ветра он не делает noise-выборок.
    bool varActive = uVarEnabled > 0.5;
    bool varMicroWindActive = varActive
        && uVarMicroWindEnabled > 0.5
        && uVarWindActivity > 0.0001;
    float varWindNoise01 = 0.5;
    if(legacyWindActive || loadedPoseActive || uWindGlowEnabled > 0.5 || varMicroWindActive) {
        float windWaveSize = grassWindowSize * max(0.02, uWindWaveScale);
        vec2 windSide = vec2(-windDir.y, windDir.x);
        vec2 windUv = vec2(
            uWindPhase - dot(tOffset, windDir) / windWaveSize,
            uWindPhase * 0.73 - dot(tOffset, windSide) / windWaveSize
        );
        float windSample = snoise(windUv);
        float windNoise01 = windNoise01FromSample(windSample);
        varWindNoise01 = windNoise01;
        windEnvelope = windEnvelopeFromSample(windSample);

        if(loadedPoseEnabled > 0.5) {
            float gustMotion = clamp(uWindLoadedPoseGustMotion, 0.0, 1.0);
            float equilibrium = loadedPoseMaxLean * loadedPoseLoad;
            float gustLoad = gustMotion * loadedPoseLoad;
            float minimumLean = equilibrium * (1.0 - 0.28 * gustMotion);
            float maximumLean = equilibrium
                + (loadedPoseMaxLean - equilibrium) * gustLoad;
            windBendAngle = mix(minimumLean, maximumLean, windNoise01);

            float spring = clamp(uWindLoadedPoseSpring, 0.0, 1.0);
            if(spring > 0.0001 && loadedPoseActive) {
                // Один phase echo даёт ограниченный возврат без per-blade state.
                // При постоянной нагрузке hard floor не позволяет траве
                // вернуться к вертикали или перегнуться против ветра.
                float springEcho = mix(0.08, 0.34, spring);
                vec2 springPhaseEcho = vec2(springEcho, springEcho * 0.73);
                float pastNoise01 = windNoise01FromSample(
                    snoise(windUv - springPhaseEcho)
                );
                float releaseVelocity = max(pastNoise01 - windNoise01, 0.0);
                float releasePulse = clamp(
                    releaseVelocity * mix(1.0, 3.5, spring),
                    0.0,
                    1.0
                );
                releasePulse = releasePulse
                    * releasePulse
                    * (3.0 - 2.0 * releasePulse);
                windSpringRelease = releasePulse
                    * (1.0 - windNoise01)
                    * spring;
                float loadedFloor = equilibrium * max(
                    0.0,
                    1.0 - 0.28 * gustMotion - 0.18 * spring
                );
                windBendAngle = max(
                    loadedFloor,
                    windBendAngle - equilibrium * 0.32 * windSpringRelease
                );
            }
            windBendAngle = clamp(windBendAngle, 0.0, loadedPoseMaxLean);
            float gustRange = max(0.0001, maximumLean - minimumLean);
            windGlowSignal = clamp(
                (windBendAngle - minimumLean) / gustRange,
                0.0,
                1.0
            ) * gustMotion * loadedPoseLoad;
        } else {
            windBendAngle = windEnvelope
                * min(abs(uWindBendStrength), PI / 3.0);
            windGlowSignal = normalizedWindEnvelope(windEnvelope)
                * clamp(uWindGlowActivity, 0.0, 1.0);
        }

        if(uWindGlowEnabled > 0.5) {
            float glowSoftness = max(0.001, uWindGlowSoftness);
            float glowThreshold = max(0.0, uWindGlowThreshold);
            float glowLevel = smoothstep(
                glowThreshold,
                glowThreshold + glowSoftness,
                windGlowSignal
            );
            float tipMask = smoothstep(
                clamp(uWindGlowTipStart, 0.0, 0.98),
                1.0,
                clamp(frc, 0.0, 1.0)
            );
            vWindGlow = glowLevel * tipMask;
        }
    }

    // ---- Grass Variation: кусты (Voronoi по canonical root) и поворот к ветру ----
    // Всё выводится из уже существующих стабильных данных root (canonical XZ,
    // stretch, halfRootAngle): нового instance attribute и кадрового random нет.
    float varClumpHeightMul = 1.0;
    float varClumpWidthMul = 1.0;
    float varClumpBendMul = 1.0;
    float varPresence = 1.0;
    float varYawDelta = 0.0;
    vec2 varToCenter = vec2(0.0);
    float varClumpInner = 0.0;
    float varClumpSeed = 0.5;
    float varFlutter = 0.0;
    float varBladeSeed = fract(
        hash11(offset.x * 12.9898 + offset.z * 78.233 + halfRootAngleCos * 3.17)
        + stretch * 0.618034
    );
    // Угол нормали травинки «от +Z к +X»: rootNormal = (sin a, cos a).
    float varRootAngle = 2.0 * atan(halfRootAngleSin, halfRootAngleCos);
    if(varActive && uVarClumpEnabled > 0.5) {
        float clumpCell = max(0.05, uVarClumpCellSize);
        vec3 clumpInfo = varClumpInfo(tOffset, clumpCell);
        vec2 cellId = clumpInfo.yz;
        vec2 clumpCenter = (cellId + varHash2(cellId)) * clumpCell;
        vec2 toCenter = clumpCenter - tOffset;
        float toCenterLen = length(toCenter);
        varToCenter = toCenterLen > 0.00001 ? toCenter / toCenterLen : vec2(1.0, 0.0);
        float clumpRadiusWorld = max(0.01, uVarClumpRadius) * clumpCell;
        varClumpInner = clamp(clumpInfo.x / clumpRadiusWorld, 0.0, 1.0);
        float presenceT = clamp((varClumpInner - 0.7) / 0.3, 0.0, 1.0);
        varPresence = 1.0 - presenceT * presenceT * (3.0 - 2.0 * presenceT);
        vec2 c1 = varHash2(cellId * 11.0 + 3.1);
        vec2 c2 = varHash2(cellId * 23.0 + 7.9);
        varClumpHeightMul = mix(uVarClumpHeightRange.x, uVarClumpHeightRange.y, c1.x);
        varClumpWidthMul = mix(uVarClumpWidthRange.x, uVarClumpWidthRange.y, c1.y);
        varClumpBendMul = mix(uVarClumpBendRange.x, uVarClumpBendRange.y, c2.x);
        varClumpSeed = varHash1(cellId + 17.3);
        // Три уровня поворота: к центру куста, общий поворот куста; индивидуальный
        // поворот уже задан корневым углом травинки.
        float centerAngle = atan(varToCenter.x, varToCenter.y);
        float centerDelta = varWrapAngle(centerAngle - varRootAngle);
        // Плоскость травинки симметрична: достаточно ближайшей из двух граней.
        if(centerDelta > 1.5707963) centerDelta -= 3.14159265;
        if(centerDelta < -1.5707963) centerDelta += 3.14159265;
        varYawDelta += centerDelta * clamp(uVarClumpCenterYaw, 0.0, 1.0)
            + (c2.y - 0.5) * uVarClumpYaw;
    }
    if(varMicroWindActive && uVarWindFacing > 0.0001) {
        // Ghost-style wind facing: сильный порыв постепенно разворачивает
        // плоскость травинки поперёк потока, ближайшей гранью.
        float windAngle = atan(windDir.x, windDir.y);
        float facingDelta = varWrapAngle(windAngle - varRootAngle - varYawDelta);
        if(facingDelta > 1.5707963) facingDelta -= 3.14159265;
        if(facingDelta < -1.5707963) facingDelta += 3.14159265;
        float facingStrength = clamp(uVarWindActivity * mix(0.35, 1.0, varWindNoise01), 0.0, 1.0);
        varYawDelta += facingDelta * clamp(uVarWindFacing, 0.0, 1.0) * facingStrength;
    }
    windBendAngle *= varClumpBendMul;

    // Define the direction of an unbent blade of grass rotated around the Y axis
    vec4 direction = vec4(0.0, halfRootAngleSin, 0.0, halfRootAngleCos);

    // Interpolate between the unbent direction and the direction of growth calculated on the CPU.
    // Using the relative location of the vertex along the Y axis as the weight, we get a smooth bend
    direction = uFastOrientationEnabled > 0.5
        ? nlerpOrientation(direction, orientation, frc)
        : slerp(direction, orientation, frc);

    float visualDepthEnabled = step(0.5, uVisualDepthEnabled);
    float bladeHeightScale = 1.0 + stretch;
    float bladeWidthScale = 1.0;
    float naturalEdgeHeight = 1.0;
    if(visualDepthEnabled > 0.5) {
        float heightRnd = clamp(stretch, 0.0, 1.0);
        float widthRnd = fract(
            stretch * 0.754877666
            + (halfRootAngleSin * 0.5 + 0.5) * 0.569840296
        );
        bladeHeightScale = mix(
            uBladeHeightScaleRange.x,
            uBladeHeightScaleRange.y,
            heightRnd
        );
        bladeWidthScale = mix(
            uBladeWidthScaleRange.x,
            uBladeWidthScaleRange.y,
            widthRnd
        );
        if(uNaturalEdgeEnabled > 0.5) {
            float edgeK = smoothstep(
                uNaturalEdgeDensityRange.x,
                max(uNaturalEdgeDensityRange.x + 0.0001, uNaturalEdgeDensityRange.y),
                clamp(rootDensity, 0.0, 1.0)
            );
            naturalEdgeHeight = mix(
                clamp(uNaturalEdgeMinHeight, 0.0, 1.0),
                1.0,
                edgeK
            );
        }
    }
    if(varActive && uVarClumpEnabled > 0.5) {
        // Кусты меняют только uniforms-множители формы; roots и LOD не трогаются.
        bladeHeightScale *= varClumpHeightMul
            * mix(1.0, varPresence, clamp(uVarClumpEdgeFade, 0.0, 1.0));
        bladeWidthScale *= varClumpWidthMul;
    }

    if(visualDepthEnabled > 0.5 && uSideLightStrength > 0.0001) {
        vec2 lightDirection = length(uSideLightDirection) > 0.0001
            ? normalize(uSideLightDirection)
            : vec2(1.0, 0.0);
        vec2 rootNormal = vec2(
            2.0 * halfRootAngleSin * halfRootAngleCos,
            halfRootAngleCos * halfRootAngleCos - halfRootAngleSin * halfRootAngleSin
        );
        if(abs(varYawDelta) > 0.00001) {
            // Тот же поворот, что получит плоскость травинки ниже.
            float yawC = cos(varYawDelta);
            float yawS = sin(varYawDelta);
            rootNormal = vec2(
                rootNormal.x * yawC + rootNormal.y * yawS,
                -rootNormal.x * yawS + rootNormal.y * yawC
            );
        }
        vSideLightFacing = dot(rootNormal, lightDirection);
    }

    // Общий canonical prefix неподвижен. Только дополнительные roots растут
    // от ближайшего общего root и набирают alpha на N/M/F переходах.
#if defined(CAMERA_TILE) && !defined(ISLAND_SURFACE)
    float rootRadius = max(abs(localLodRoot.x), abs(localLodRoot.y));
#else
    float rootRadius = max(abs(rootOffset.x), abs(rootOffset.y));
#endif
    float borderHeightK = 1.0;
#ifdef CAMERA_TILE
    float lodRootVisibility = 1.0;
#ifndef ISLAND_SURFACE
    float rootLodBand = rootRadius < uNearHalf
        ? 0.0
        : rootRadius >= uMidHalf ? 2.0 : 1.0;
    float visibility = getLodRootVisibility(rootLodBand, rootRadius);
    // Общий редкий набор остаётся полного размера. Только добавочные
    // roots меняют alpha coverage по стабильному birth threshold.
    if (visibility <= 0.0001) {
        lodRootVisibility = 0.0;
    } else if (visibility >= 0.9999) {
        lodRootVisibility = 1.0;
    } else {
        lodRootVisibility = smoothstep(rootRank - 0.06, rootRank + 0.06, visibility);
    }
    lodRootVisibility = min(lodRootVisibility, groundLodCloneProgress);
    vLodVisibility = lodRootVisibility;
#endif
#ifdef ISLAND_SURFACE
    // Текущий и уходящий LOD делят стабильные roots строго комплементарно.
    // Поэтому совпадающие prefix-травинки никогда не пишут depth одновременно.
    float islandLodCurrent = step(rootRank, clamp(uIslandLodProgress, 0.0, 1.0));
    if (uIslandLodRole > 0.5) {
        lodRootVisibility *= islandLodCurrent;
    } else if (uIslandLodRole < -0.5) {
        lodRootVisibility *= 1.0 - islandLodCurrent;
    }
    vLodVisibility = lodRootVisibility;
#endif
#endif
    vec3 bladeLocal = vec3(
        position.x * bladeWidthScale,
        position.y * bladeHeightScale * naturalEdgeHeight * borderHeightK,
        position.z
    );
    bladeLocal *= groundHeightMask;
#ifdef CAMERA_TILE
    // Внешний streamed edge по-прежнему растёт целиком. Внутренний LOD
    // сохраняет размер общего prefix, а extra roots растут и расходятся из
    // локальной clone origin вместе с alpha coverage во fragment.
    float lodGeometryVisible = step(0.0001, lodRootVisibility);
#ifdef ISLAND_SURFACE
    // Shell scale is applied by the record mesh itself. Here the same owner
    // fade controls depth-safe alpha coverage instead of a second timer.
    bladeLocal *= lodGeometryVisible;
    vLodVisibility *= clamp(uGrassChunkFade, 0.0, 1.0);
#else
    bladeLocal *= (
        lodGeometryVisible
        * groundLodCloneProgress
        * clamp(uGrassChunkFade, 0.0, 1.0)
    );
#endif
#endif
    vec3 restPosition = rotateVectorByQuaternion(bladeLocal, direction);
    if(abs(varYawDelta) > 0.00001) {
        // Кусты/поворот к ветру: вся плоскость травинки вместе с CPU-изгибом.
        restPosition = varRotateY(restPosition, varYawDelta);
    }
    // Нормаль и ось ширины проходят те же повороты, что и позиция: без этого
    // бархатный свет читал бы неверную ориентацию согнутой травинки.
    bool varVelvetActive = varActive && uVarVelvetEnabled > 0.5;
    vec3 varNormalRest = vec3(0.0, 1.0, 0.0);
    vec3 varSideRest = vec3(1.0, 0.0, 0.0);
    if(varVelvetActive) {
        varNormalRest = rotateVectorByQuaternion(vec3(0.0, 0.0, 1.0), direction);
        varSideRest = rotateVectorByQuaternion(vec3(1.0, 0.0, 0.0), direction);
        if(abs(varYawDelta) > 0.00001) {
            varNormalRest = varRotateY(varNormalRest, varYawDelta);
            varSideRest = varRotateY(varSideRest, varYawDelta);
        }
    }
    vec3 varNormal = varNormalRest;
    vec3 varSide = varSideRest;

    vec3 windPosition = restPosition;
    if(abs(windBendAngle) > 0.00001) {
        float bladeWindResponse = 1.0;
        if(loadedPoseEnabled > 0.5) {
            float normalizedHeight = clamp(
                bladeHeightScale * naturalEdgeHeight / 1.35,
                0.0,
                1.0
            );
            float heightResponse = mix(0.94, 1.04, normalizedHeight);
            float rootResponseRnd = fract(
                stretch * 0.754877666
                + (halfRootAngleCos * 0.5 + 0.5) * 0.569840296
            );
            float stiffnessResponse = mix(0.97, 1.03, rootResponseRnd);
            bladeWindResponse = clamp(
                heightResponse * stiffnessResponse,
                0.90,
                1.08
            );
        }
        float angle = windBendAngle * bladeWindResponse;
        if(loadedPoseEnabled > 0.5) {
            angle = clamp(angle, 0.0, loadedPoseMaxLean);
        }
        angle *= frc;
        vec3 windAxis = normalize(vec3(windDir.y, 0.0, -windDir.x));
        vec4 windQuat = normalize(vec4(windAxis * sin(angle / 2.0), cos(angle / 2.0)));
        windPosition = rotateVectorByQuaternion(restPosition, windQuat);
        if(varVelvetActive) {
            varNormal = rotateVectorByQuaternion(varNormalRest, windQuat);
            varSide = rotateVectorByQuaternion(varSideRest, windQuat);
        }
    }
    if(varMicroWindActive && uVarFlutterStrength > 0.0001) {
        // Второй масштаб ветра: индивидуальная качка кончика (низкая + высокая
        // гармоника) с поперечной составляющей и медленным «дыханием» порыва.
        // Амплитуда следует крупному порыву (varWindNoise01) и общей активности.
        vec3 windAlong = vec3(windDir.x, 0.0, windDir.y);
        vec3 windCross = vec3(-windDir.y, 0.0, windDir.x);
        float gust = 1.0 - clamp(uVarGustBreath, 0.0, 1.0)
            * (0.5 - 0.5 * sin(uVarTime * 0.35 + varBladeSeed * 6.2831853));
        float wave = dot(tOffset, windDir) * uVarTravelWave;
        float baseFreq = mix(uVarSwayFreq.x, uVarSwayFreq.y, varBladeSeed) * 6.2831853;
        float phase = varBladeSeed * 6.2831853 + wave;
        float low = sin(uVarTime * baseFreq + phase + frc * 2.2);
        float high = sin(uVarTime * baseFreq * max(1.0, uVarHighFreqMul) + phase * 1.7 + frc * 5.0);
        float amp = _h * bladeHeightScale * naturalEdgeHeight
            * uVarFlutterStrength
            * uVarWindActivity
            * mix(0.35, 1.0, varWindNoise01);
        vec3 flutterDir = normalize(windAlong + windCross * (high * clamp(uVarCrossWind, 0.0, 1.0)));
        float swaySignal = low * gust + high * 0.45;
        windPosition += flutterDir * (swaySignal * amp * frc * frc);
        varFlutter = clamp(abs(swaySignal) * uVarWindActivity, 0.0, 1.0);
    }
    vec3 trailPosition = restPosition;
    vec3 finalBladePosition = windPosition;

#ifdef ISLAND_SURFACE
    // The ground trail atlas is intentionally not sampled here: it has no Y or
    // record identity and would bend vertically stacked islands together.
    // Instead each IslandField draw receives one record-local hero contact.
    if(uIslandInteractionEnabled > 0.5) {
        vec2 contactDelta = tileLocalRoot - uIslandInteractionCenter;
        float contactDistance = length(contactDelta);
        float contactRadius = max(0.0001, uIslandInteractionRadius);
        float contactSoftness = max(0.0001, uIslandInteractionSoftness);
        float contactMask = 1.0 - smoothstep(
            max(0.0, contactRadius - contactSoftness),
            contactRadius + contactSoftness,
            contactDistance
        );
        vec2 radialDir = contactDistance > 0.0001
            ? contactDelta / contactDistance
            : vec2(0.0, 1.0);
        vec2 motionDir = length(uIslandInteractionDirection) > 0.0001
            ? normalize(uIslandInteractionDirection)
            : radialDir;
        vec2 contactDir = normalize(mix(radialDir, motionDir, 0.65));
        float bladeHeight = max(0.0001, _h * bladeHeightScale * naturalEdgeHeight);
        float heightFactor = clamp(bladeHeight / max(0.0001, _h * 1.35), 0.12, 1.0);
        float bendAngle = min(1.45, uInteractionMaxTilt * heightFactor);
        vec3 bendAxis = vec3(contactDir.y, 0.0, -contactDir.x);
        float bendAxisLength = length(bendAxis);
        float contactStrength = clamp(
            contactMask * uIslandInteractionStrength,
            0.0,
            1.0
        );
        if(bendAxisLength > 0.0001 && bendAngle > 0.0001) {
            bendAxis /= bendAxisLength;
            vec4 contactQuat = normalize(vec4(
                bendAxis * sin(bendAngle * 0.5),
                cos(bendAngle * 0.5)
            ));
            trailPosition = rotateVectorByQuaternion(restPosition, contactQuat);
            finalBladePosition = mix(windPosition, trailPosition, contactStrength);
            vInteractionStrength = contactStrength;
            if(varVelvetActive) {
                varNormal = mix(varNormal, rotateVectorByQuaternion(varNormalRest, contactQuat), contactStrength);
                varSide = mix(varSide, rotateVectorByQuaternion(varSideRest, contactQuat), contactStrength);
            }
        }
    }
#endif

    if(uInteractionEnabled > 0.5) {
        float interactionWindowSize = max(grassWindowSize, uInteractionWindowSize);
        vec2 interactionLocal = rootOffset - uInteractionWindowCenter;
        vec2 interactionUv = interactionLocal / interactionWindowSize + 0.5;
        bool interactionInside =
            interactionUv.x >= 0.0 && interactionUv.x <= 1.0 &&
            interactionUv.y >= 0.0 && interactionUv.y <= 1.0;
        vec4 interactionState = interactionInside
            ? texture2D(uInteractionMap, interactionUv)
            : vec4(0.5, 0.5, 0.0, 0.0);
        vec4 interactionStateCenter = interactionInside
            ? interactionSampleStateAtCenter(interactionUv)
            : interactionState;
        // B хранит уже вычисленную на CPU силу peak * fade(age), поэтому
        // аппаратная билинейная фильтрация остаётся непрерывной и в кадр
        // смерти текселя. Fade в шейдере пересчитывать запрещено.
        float interactionMixFiltered = clamp(interactionState.z, 0.0, 1.0);
        vec2 interactionDirVec = interactionDirVectorFromState(interactionState);
        vec2 interactionCenterDirVec = interactionDirVectorFromState(interactionStateCenter);
        float interactionDirLen = length(interactionDirVec);
        float interactionCenterDirLen = length(interactionCenterDirVec);

        if(uInteractionPulseEnabled > 0.5 || uInteractionPulseSpreadEnabled > 0.5) {
            // A хранит только actual contact: целая часть — peak
            // с шагом 1/255, дробная — age / 256 c. Predictive bend
            // живёт в B и не запускает цвет.
            float pulsePacked = max(0.0, interactionStateCenter.w);
            float pulsePeak = clamp(floor(pulsePacked) / 255.0, 0.0, 1.0);
            float pulseAge = fract(pulsePacked) * 256.0;
            float pulsePressureMin = clamp(uInteractionPulsePressureMin, 0.0, 1.0);
            float pulsePressureMax = max(
                pulsePressureMin + 0.0001,
                clamp(uInteractionPulsePressureMax, 0.0, 1.0)
            );
            float travelTime = max(0.01, uInteractionPulseTravelTime);
            float pulseSoftness = max(0.001, uInteractionPulseSoftness);
            if(uInteractionPulseEnabled > 0.5) {
                if (uInteractionPulseMode > 0.5) {
                    // Press: закраска = текущая применённая сила изгиба
                    // (линейно отфильтрованный B) под гейтом фактического
                    // контакта (A по центру текселя). Краска растёт с open и
                    // гаснет с close синхронно с позой; predictive front
                    // по-прежнему не запускает цвет.
                    float contactGate = step(0.002, pulsePeak);
                    vInteractionPulse = smoothstep(
                        pulsePressureMin,
                        pulsePressureMax,
                        interactionMixFiltered
                    ) * contactGate;
                } else {
                    float pressureK = smoothstep(pulsePressureMin, pulsePressureMax, pulsePeak);
                    float travelK = clamp(pressureK + pulseAge / travelTime, 0.0, 1.0);
                    float pulseFront = 1.0 - travelK;
                    float verticalFill = smoothstep(
                        pulseFront - pulseSoftness,
                        pulseFront,
                        clamp(frc, 0.0, 1.0)
                    );
                    float pulseFade = uInteractionPulseFadeTime <= 0.0001
                        ? 1.0 - step(travelTime, pulseAge)
                        : 1.0 - smoothstep(
                            travelTime,
                            travelTime + uInteractionPulseFadeTime,
                            pulseAge
                        );
                    vInteractionPulse = verticalFill * pulseFade * pressureK;
                }
            }

            if(uInteractionPulseSpreadEnabled > 0.5) {
                vInteractionIslandPulse = islandSpreadOutputAt(
                    interactionUv,
                    travelTime,
                    pulseSoftness,
                    clamp(frc, 0.0, 1.0)
                );
            }
        }
        float interactionMixK = interactionMixFiltered;

        vec2 linearDir = interactionDirLen > 0.0001
            ? interactionDirVec / interactionDirLen
            : vec2(0.0, -1.0);
        vec2 centerDir = interactionCenterDirLen > 0.0001
            ? interactionCenterDirVec / interactionCenterDirLen
            : linearDir;
        float dirBlend = smoothstep(0.0006, 0.01, interactionDirLen);
        vec2 mixedDir = mix(centerDir, linearDir, dirBlend);
        float mixedDirLen = length(mixedDir);
        vec2 interactionDir = mixedDirLen > 0.0001
            ? mixedDir / mixedDirLen
            : vec2(0.0, -1.0);
        float dirMetric = max(interactionDirLen, interactionCenterDirLen);
        float directionPresence = smoothstep(0.00025, 0.0022, dirMetric);
        float interactionStrength = interactionMixK * directionPresence;
        float interactionApply = interactionStrength;
        if (uInteractionDebugMixEnabled > 0.5) {
            interactionApply *= clamp(uInteractionDebugMix, 0.0, 1.0);
        }
        // Короткая трава не должна уезжать так же сильно, как высокая.
        // Поэтому силу отклонения масштабируем по высоте травинки,
        // но tilt остаётся углом bend-позы, а не вторым множителем pose-mix.
        float bladeHeight = max(0.0001, _h * bladeHeightScale * naturalEdgeHeight);
        float referenceBladeHeight = max(0.0001, _h * 1.35);
        float bladeHeightFactor = clamp(bladeHeight / referenceBladeHeight, 0.12, 1.0);
        float bendAngle = min(1.45, uInteractionMaxTilt * bladeHeightFactor);
        vec3 bendAxis = vec3(interactionDir.y, 0.0, -interactionDir.x);
        float bendAxisLen = length(bendAxis);

        if(bendAxisLen > 0.0001 && bendAngle > 0.0001) {
            bendAxis /= bendAxisLen;
            vec4 interactionQuat = normalize(vec4(
                bendAxis * sin(bendAngle * 0.5),
                cos(bendAngle * 0.5)
            ));
            trailPosition = rotateVectorByQuaternion(restPosition, interactionQuat);
            if(varVelvetActive) {
                float interactionNormalMix = clamp(interactionApply, 0.0, 1.0);
                varNormal = mix(varNormal, rotateVectorByQuaternion(varNormalRest, interactionQuat), interactionNormalMix);
                varSide = mix(varSide, rotateVectorByQuaternion(varSideRest, interactionQuat), interactionNormalMix);
            }
        }

        float interactionPoseMix = clamp(interactionApply, 0.0, 1.0);
        vInteractionStrength = interactionPoseMix;
        finalBladePosition = mix(
            uInteractionDebugTrailOnly > 0.5 ? restPosition : windPosition,
            trailPosition,
            interactionPoseMix
        );
    }

//_____position
#if defined(CAMERA_TILE) && !defined(ISLAND_SURFACE)
    // Временный LOD clone влияет только на позицию отображаемой травинки.
    vec3 d_pos = vec3(renderTileLocalRoot.x, 0., renderTileLocalRoot.y)
                + finalBladePosition ;
#elif defined(CAMERA_TILE)
    // modelViewMatrix уже содержит canonical chunk center + общий field shift.
    // Поэтому вершина остаётся локальной, а rootOffset выше используется для
    // terrain/trail/LOD sampling в фактической мировой позиции.
    vec3 d_pos = vec3(tileLocalRoot.x, 0., tileLocalRoot.y)
                + finalBladePosition ;
#else
    vec3 d_pos = vec3(rootOffset.x, 0., rootOffset.y)
                + finalBladePosition ;
#endif

    d_pos.y += pos_in_mesh_y;
    //###########
    // frc = ( pos_in_mesh_y) / _h;
    // direction = slerp(direction, orientation, frc);
    // vPosition = vec3(position.x, position.y + position.y * stretch, position.z);
    // vPosition = rotateVectorByQuaternion(vPosition, direction);
    // angle = noise * 0.25 * frc;
    // vPosition = rotateVectorByQuaternion(vPosition, normalize(vec4(sin(angle / 2.0), 0.0, -sin(angle / 2.0), cos(angle / 1.0))));

    // d_pos = offset * vec3(1., 0., 1.) + vPosition;
    // d_pos.y += pos_in_mesh_y;
//_____position END
    // UV for texture
    vUv = uv;
    //__

    // Calculate final position of the vertex from the world offset and the above shenanigans
    gl_Position = projectionMatrix * modelViewMatrix * vec4(d_pos, 1.0);

    // ---- Grass Variation: данные для fragment (бархатный свет, цвет, даль) ----
    // При выключенной вариации varyings получают нейтральные значения без работы,
    // а строка gl_Position выше остаётся исходной — картинка бит-в-бит прежняя.
    if(varActive) {
        vec4 varMvPosition = modelViewMatrix * vec4(d_pos, 1.0);
        vec3 varNormalWorld = varVelvetActive
            ? normalize(mat3(modelMatrix) * varNormal)
            : vec3(0.0, 1.0, 0.0);
        vec3 varSideWorld = varVelvetActive
            ? normalize(mat3(modelMatrix) * varSide)
            : vec3(1.0, 0.0, 0.0);
        vVarNormalFlutter = vec4(varNormalWorld, varFlutter);
        vVarSideDepth = vec4(varSideWorld, -varMvPosition.z);
        vVarWorldSeed = vec4((modelMatrix * vec4(d_pos, 1.0)).xyz, varBladeSeed);
        vVarClump = vec4(varToCenter, varClumpInner, varClumpSeed);
    } else {
        vVarNormalFlutter = vec4(0.0, 1.0, 0.0, 0.0);
        vVarSideDepth = vec4(1.0, 0.0, 0.0, 0.0);
        vVarWorldSeed = vec4(0.0, 0.0, 0.0, 0.5);
        vVarClump = vec4(1.0, 0.0, 0.0, 0.5);
    }
}
