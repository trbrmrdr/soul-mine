// Grass Reference Patch — compute-pass одного кольца (порт grassComputeShader.glsl
// из r3f-procedural-grass, Ming-Jyun Hung, MIT). Один texel = одна травинка:
// Voronoi-куст, параметры травинки, поворот к ветру и сила ветра считаются один
// раз на травинку, а не на каждую вершину. Дополнительно (наше): высота и нормаль
// рельефа из WorldField и presence кольца N/M/F. GLSL3, четыре MRT-выхода.
// Перед файлом подключены noise.glsl и WorldField-партиалы (getPosInMesh).
precision highp float;

uniform float uRefRes;
// Целочисленный индекс центральной клетки сетки кольца (snap якоря к шагу).
// Root травинки = cellIndex * spacing + jitter(cellIndex): все входы — точные
// целые, поэтому одна и та же физическая травинка бит-в-бит воспроизводится
// в любом кадре независимо от того, куда переехал origin (иначе hash от
// непрерывной координаты «мигал» при каждом snap).
uniform vec2 uRefOriginCell;
uniform float uRefSpacing;
uniform vec3 uRefFieldToWorld;
uniform vec2 uRefAnchorField;
uniform vec2 uRefRingRadii;
uniform float uRefRingFade;
uniform float uRefSlopeAlign;

uniform vec2 uRefHeightRange;
uniform vec2 uRefWidthRange;
uniform vec2 uRefBendRange;
uniform vec3 uRefRandomness;
uniform float uRefClumpSize;
uniform float uRefClumpRadius;
uniform float uRefTypeTrendScale;
uniform float uRefCenterYaw;
uniform float uRefBladeYaw;
uniform float uRefClumpYaw;
uniform float uRefWindTime;
uniform vec2 uRefWindDir;
uniform float uRefWindScale;
uniform float uRefWindSpeed;
uniform float uRefWindStrength;
uniform float uRefWindFacing;

layout(location = 0) out vec4 outBladeParams;   // height, width, bend, type01
layout(location = 1) out vec4 outClumpData;     // toCenter.x, toCenter.y, presence, clumpSeed01
layout(location = 2) out vec4 outMotion;        // facingAngle01, perBladeHash01, windStrength01, groundY
layout(location = 3) out vec4 outGround;        // terrainNormal.x, terrainNormal.z, ringPresence, 0

const float REF_PI = 3.14159265359;
const float REF_TWO_PI = 6.28318530718;
// Hash-и оригинала считались внутри 20-метрового патча; в data-field координаты
// достигают сотен метров и sin-hash в fp32 деградирует. Все hash-входы
// заворачиваются периодом 512 м (шов раз в 512 м; та же схема, что в Grass Variation).
const float REF_HASH_PERIOD = 512.0;

vec2 refWrap(vec2 p) {
    return p - REF_HASH_PERIOD * floor(p / REF_HASH_PERIOD);
}

// Целочисленный PCG-hash: точный и качественный на любых индексах клеток
// (sin-hash от больших координат в fp32 деградирует и не воспроизводим).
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

// Совместимость: hash-и по непрерывным координатам не используются для
// параметров травинок; оставлены для Voronoi-джиттера семян по целым клеткам.
vec2 refHash2(vec2 p) {
    return refCellHash2(p, 5u);
}

vec2 refSafeNormalize(vec2 v) {
    float m2 = dot(v, v);
    return (m2 > 1e-6) ? v * inversesqrt(m2) : vec2(1.0, 0.0);
}

float refNormalizeAngle(float angle) {
    return atan(sin(angle), cos(angle));
}

float refFbm2(vec2 p) {
    float value = 0.0;
    float amplitude = 0.5;
    float total = 0.0;
    for (int i = 0; i < 4; i++) {
        value += snoise(p) * amplitude;
        total += amplitude;
        p = p * 2.02 + vec2(17.3, 9.1);
        amplitude *= 0.5;
    }
    return value / total;
}

vec3 refClumpInfo(vec2 worldXZ) {
    vec2 cell = refWrap(worldXZ) / uRefClumpSize;
    vec2 baseCell = floor(cell);
    float minDist = 1e9;
    vec2 bestCellId = vec2(0.0);
    for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
            vec2 neighborCell = baseCell + vec2(float(i), float(j));
            vec2 seedCoord = neighborCell + refHash2(neighborCell);
            vec2 diff = cell - seedCoord;
            float d2 = dot(diff, diff);
            if (d2 < minDist) {
                minDist = d2;
                bestCellId = neighborCell;
            }
        }
    }
    return vec3(sqrt(minDist) * uRefClumpSize, bestCellId.x, bestCellId.y);
}

vec2 refToCenter(vec2 worldXZ, vec2 cellId) {
    vec2 clumpCenter = (cellId + refHash2(cellId)) * uRefClumpSize;
    vec2 dir = clumpCenter - refWrap(worldXZ);
    float len = length(dir);
    return len > 1e-5 ? dir / len : vec2(1.0, 0.0);
}

float refPresence(float distToCenter) {
    float r = clamp(distToCenter / uRefClumpRadius, 0.0, 1.0);
    float t = clamp((r - 0.7) / 0.3, 0.0, 1.0);
    return 1.0 - t * t * (3.0 - 2.0 * t);
}

vec4 refClumpParams(vec2 cellId) {
    vec2 c1 = refCellHash2(cellId, 11u);
    vec2 c2 = refCellHash2(cellId, 23u);
    float typeTrend = snoise(cellId * uRefTypeTrendScale) * 0.5 + 0.5;
    return vec4(
        mix(uRefHeightRange.x, uRefHeightRange.y, c1.x),
        mix(uRefWidthRange.x, uRefWidthRange.y, c1.y),
        mix(uRefBendRange.x, uRefBendRange.y, c2.x),
        typeTrend
    );
}

vec4 refBladeParams(vec2 cellIndex, vec4 clumpParams) {
    vec2 h1 = refCellHash2(cellIndex, 13u);
    vec2 h2 = refCellHash2(cellIndex, 29u);
    return vec4(
        clumpParams.x * mix(1.0 - uRefRandomness.x, 1.0 + uRefRandomness.x, h1.x),
        clumpParams.y * mix(1.0 - uRefRandomness.y, 1.0 + uRefRandomness.y, h1.y),
        clumpParams.z * mix(1.0 - uRefRandomness.z, 1.0 + uRefRandomness.z, h2.x),
        clumpParams.w
    );
}

float refBaseAngle(vec2 toCenter, vec2 cellId, float perBladeHash01) {
    float clumpAngle = atan(toCenter.y, toCenter.x) * uRefCenterYaw;
    float randomOffset = (perBladeHash01 - 0.5) * uRefBladeYaw;
    float clumpHash = refCellHash(cellId, 97u);
    float clumpYaw = (clumpHash - 0.5) * uRefClumpYaw;
    return clumpAngle + randomOffset + clumpYaw;
}

float refApplyWindFacingAndNormalize(float baseAngle, vec2 windDir, float windStrength01) {
    float windAngle = atan(windDir.y, windDir.x);
    float angleDiff = atan(sin(windAngle - baseAngle), cos(windAngle - baseAngle));
    float facingAngle = baseAngle + angleDiff * (uRefWindFacing * windStrength01);
    return (refNormalizeAngle(facingAngle) + REF_PI) / REF_TWO_PI;
}

float refWindStrength(vec2 worldXZ) {
    vec2 windDir = refSafeNormalize(uRefWindDir);
    vec2 windUv = worldXZ * uRefWindScale + windDir * uRefWindTime * uRefWindSpeed;
    float windStrength01 = refFbm2(windUv) * 0.5 + 0.5;
    return clamp(windStrength01 * uRefWindStrength, 0.0, 1.0);
}

float refGroundHeight(vec2 worldXZ) {
    return getPosInMesh(worldXZ - uDpos.xz);
}

void main() {
    // Texel ↔ травинка: id = iy * N + ix; сетка геометрии: id = x * N + z.
    float res = max(1.0, uRefRes);
    vec2 texel = floor(gl_FragCoord.xy);
    float gridX = texel.y;
    float gridZ = texel.x;
    // Та же формула во vertex shader: точные целые → бит-в-бит воспроизводимый root.
    vec2 cellIndex = uRefOriginCell + vec2(gridX, gridZ) - floor(res * 0.5);
    vec2 rootField = cellIndex * uRefSpacing + (refCellHash2(cellIndex, 3u) - 0.5) * (uRefSpacing * 0.9);
    vec2 rootWorldXZ = rootField + uRefFieldToWorld.xz;

    vec3 clumpInfo = refClumpInfo(rootField);
    vec2 cellId = clumpInfo.yz;
    vec2 toCenter = refToCenter(rootField, cellId);
    float presence = refPresence(clumpInfo.x);
    vec4 clumpP = refClumpParams(cellId);
    vec4 bladeP = refBladeParams(cellIndex, clumpP);
    float perBladeHash = refCellHash(cellIndex, 37u);
    float clumpSeed = refCellHash(cellId, 47u);
    float baseAngle = refBaseAngle(toCenter, cellId, perBladeHash);
    float windStrength = refWindStrength(rootField);
    float facing01 = refApplyWindFacingAndNormalize(baseAngle, refSafeNormalize(uRefWindDir), windStrength);

    float groundY = refGroundHeight(rootWorldXZ);
    vec2 terrainNormalXZ = vec2(0.0);
    if (uRefSlopeAlign > 0.5) {
        float eps = 0.35;
        float hx = refGroundHeight(rootWorldXZ + vec2(eps, 0.0));
        float hz = refGroundHeight(rootWorldXZ + vec2(0.0, eps));
        vec3 n = normalize(vec3(groundY - hx, eps, groundY - hz));
        terrainNormalXZ = n.xz;
    }

    // Кольцо N/M/F: presence гаснет на границах кольца по расстоянию от якоря.
    float ringDist = length(rootField - uRefAnchorField);
    float fade = max(0.001, uRefRingFade);
    float ringPresence = smoothstep(uRefRingRadii.x - fade, uRefRingRadii.x, ringDist)
        * (1.0 - smoothstep(uRefRingRadii.y, uRefRingRadii.y + fade, ringDist));
    if (uRefRingRadii.x <= 0.0001) ringPresence = 1.0 - smoothstep(uRefRingRadii.y, uRefRingRadii.y + fade, ringDist);

    outBladeParams = bladeP;
    outClumpData = vec4(toCenter, presence, clumpSeed);
    outMotion = vec4(facing01, perBladeHash, windStrength, groundY);
    outGround = vec4(terrainNormalXZ, ringPresence, 0.0);
}
