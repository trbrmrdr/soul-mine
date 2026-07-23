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
#endif
uniform float _h;
// uniform float time;
varying vec2 vUv;
varying float frc;
varying float vAnimationPulse;
varying vec2 vWindGlow;
varying float vInteractionStrength;
varying float vInteractionPulse;
varying float vInteractionIslandPulse;
varying float vLodVisibility;
varying float vSideLightFacing;

uniform vec4 uColor;
uniform vec2 uInteractionRootOffset;
uniform float uGrassTileSize;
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
uniform float uInteractionPulseElapsed;
uniform float uCenterHalf;
uniform float uMidHalf;
uniform float uBorderBlend;
uniform float uLodTransitionBlend;
uniform sampler2D uLodTransitionCurveMap;
uniform float uLodExperimental;
// Вертикальный вес детализации (1 на земле → 0 к far-границе подлёта).
// Применяется только к наземной tile-раскладке; острова живут своей политикой.
uniform float uVerticalDetail;
// Пространственное растворение внешнего края окна, world units (0 = резкий край).
uniform float uOuterEdgeFade;
uniform float uOrganicRootsEnabled;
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
#endif
uniform float uAnimationDuration;
uniform mediump float uAnimationEnabled;
uniform float uAnimationPause;
uniform float uAnimationSoftness;
uniform float uAnimationScatter;
uniform float uWindGlowEnabled;
uniform float uWindGlowThreshold;
uniform float uWindGlowSoftness;
uniform float uWindGlowEcho;
uniform float uWindGlowTipStart;
uniform float uWindGlowActivity;

uniform float uAmbientPulseTime;
uniform float uWindVariation;
uniform float uWindBendStrength;
uniform float uWindWaveScale;
uniform float uWindElasticEnabled;
uniform float uWindElasticity;
uniform float uWindElasticDamping;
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

float getLodRootVisibility(float band, float rootRadius) {
    float nearCount = max(0.0, uLodPerChunk.x);
    float midCount = max(0.0, uLodPerChunk.y);
    float farCount = max(0.0, uLodPerChunk.z);
    float ownCount = band < 0.5
        ? nearCount
        : band < 1.5 ? midCount : farCount;
    float targetCount = ownCount;
    float blendWidth = uLodExperimental > 0.5
        ? max(0.0, uLodTransitionBlend)
        : max(0.0, uBorderBlend);

    if (uLodExperimental < 0.5 && uOrganicRootsEnabled < 0.5) {
        return 1.0;
    }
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
        return hardSourceCount > 0.0001
            ? clamp(ownCount * edgeK / hardSourceCount, 0.0, 1.0)
            : 0.0;
    }

    // Каждая сторона перехода использует только уже выделенный ей compact
    // draw. Более плотная сторона оставляет общий редкий набор и проявляет
    // добавочные roots через alpha coverage; hidden Near-pool для Far нет.
    if (band < 0.5) {
        if (nearCount > midCount) {
            float k = getLodTransitionK(uCenterHalf - rootRadius, blendWidth);
            targetCount = mix(midCount, nearCount, k);
        }
    } else if (band < 1.5) {
        if (midCount > nearCount) {
            float nearK = getLodTransitionK(rootRadius - uCenterHalf, blendWidth);
            targetCount = min(targetCount, mix(nearCount, midCount, nearK));
        }
        if (uLodExperimental > 0.5 && midCount > farCount && uMidHalf > uCenterHalf + 0.0001) {
            float farK = getLodTransitionK(uMidHalf - rootRadius, blendWidth);
            targetCount = min(targetCount, mix(farCount, midCount, farK));
        }
    } else if (uLodExperimental > 0.5 && farCount > midCount && uMidHalf > uCenterHalf + 0.0001) {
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
    float activation = fadeInTime <= 0.0001
        ? 1.0
        : clamp(age / fadeInTime, 0.0, 1.0);
    float travelK = clamp(age / travelTime, 0.0, 1.0);
    float front = 1.0 - travelK;
    float fill = smoothstep(front - pulseSoftness, front, heightFrc);
    float releaseStart = max(travelTime, fadeInTime);
    float releaseTime = max(0.0, uInteractionPulseSpreadReleaseTime);
    float release = age < releaseStart
        ? 1.0
        : releaseTime <= 0.0001
            ? 0.0
            : 1.0 - clamp((age - releaseStart) / releaseTime, 0.0, 1.0);
    float reach = max(0.0, uInteractionPulseSpreadReach);
    float endFalloff = min(reach, max(0.0, uInteractionPulseSpreadEndFalloffWidth));
    float edgeStrength = pathDistance > reach + 0.0001
        ? 0.0
        : endFalloff <= 0.0001
            ? 1.0
            : clamp((reach - pathDistance) / endFalloff, 0.0, 1.0);
    return fill * activation * release * edgeStrength * strength;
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
    vWindGlow = vec2(0.0);
    vLodVisibility = 1.0;
    vAnimationPulse = 0.0;
    vSideLightFacing = 0.0;

    float grassWindowSize = max(1.0, uGrassWindowSize);
#ifdef ISLAND_SURFACE
    // Island roots are already sampled on the analytic top shell. Mesh origin
    // is the stable IslandField record anchor; no XZ wrapping/terrain lookup.
    vec2 tileOffset = modelMatrix[3].xz - uDpos.xz;
    vec2 tileLocalRoot = offset.xz;
    vec2 rootOffset = tileLocalRoot + tileOffset;
    vec2 tOffset = rootOffset;
#elif defined(CAMERA_TILE)
    // Organic path: mesh является canonical WorldField chunk и целиком едет с
    // общей фазой MorphMesh. Root identity никогда не wrap-ается внутри render
    // tile. Старый R2 fallback сохраняет прежний локальный torus для A/B.
    vec2 tileOffset = modelMatrix[3].xz - uDpos.xz;
    vec2 tileLocalRoot = uOrganicRootsEnabled > 0.5
        ? offset.xz
        : sm_path(
            offset.xz + uInteractionRootOffset,
            vec2(max(0.25, uGrassTileSize) * 0.5)
        );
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
    float windBendEnvelope = 1.0;
    float windElasticRelease = 0.0;
    float windBendAngle = 0.0;
    float loadedPoseEnabled = step(0.5, uWindLoadedPoseEnabled);
    float loadedPoseLoad = clamp(uWindLoadedPoseLoad, 0.0, 1.0);
    float loadedPoseMaxLean = clamp(uWindLoadedPoseMaxLean, 0.0, 1.45);
    bool loadedPoseActive = loadedPoseEnabled > 0.5
        && loadedPoseLoad > 0.00001
        && loadedPoseMaxLean > 0.00001;
    bool legacyWindActive = loadedPoseEnabled < 0.5
        && abs(uWindBendStrength) > 0.00001;
    if(legacyWindActive || loadedPoseActive || uWindGlowEnabled > 0.5) {
        float windWaveSize = grassWindowSize * max(0.02, uWindWaveScale);
        vec2 windSide = vec2(-windDir.y, windDir.x);
        vec2 windUv = vec2(
            uWindPhase - dot(tOffset, windDir) / windWaveSize,
            uWindPhase * 0.73 - dot(tOffset, windSide) / windWaveSize
        );
        float windSample = snoise(windUv);
        float windNoise01 = windNoise01FromSample(windSample);
        windEnvelope = windEnvelopeFromSample(windSample);
        windBendEnvelope = windEnvelope;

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
                windElasticRelease = releasePulse
                    * (1.0 - windNoise01)
                    * spring;
                float loadedFloor = equilibrium * max(
                    0.0,
                    1.0 - 0.28 * gustMotion - 0.18 * spring
                );
                windBendAngle = max(
                    loadedFloor,
                    windBendAngle - equilibrium * 0.32 * windElasticRelease
                );
            }
            windBendAngle = clamp(windBendAngle, 0.0, loadedPoseMaxLean);
        } else {
            if(uWindElasticEnabled > 0.5
                && uWindElasticity > 0.0001
                && abs(uWindBendStrength) > 0.00001) {
                // Старый A/B-path сохраняет один bounded обратный перегиб.
                float elasticDamping = clamp(uWindElasticDamping, 0.0, 1.0);
                float elasticEcho = mix(0.34, 0.08, elasticDamping);
                vec2 elasticPhaseEcho = vec2(elasticEcho, elasticEcho * 0.73);
                float envelopePastElastic = windEnvelopeFromSample(
                    snoise(windUv - elasticPhaseEcho)
                );
                float currentEnvelopeNormalized = normalizedWindEnvelope(windEnvelope);
                float pastEnvelopeNormalized = normalizedWindEnvelope(envelopePastElastic);
                float releaseVelocity = max(
                    pastEnvelopeNormalized - currentEnvelopeNormalized,
                    0.0
                );
                float releaseGain = mix(3.5, 1.0, elasticDamping);
                float releasePulse = clamp(releaseVelocity * releaseGain, 0.0, 1.0);
                releasePulse = releasePulse * releasePulse * (3.0 - 2.0 * releasePulse);
                windElasticRelease = releasePulse
                    * (1.0 - currentEnvelopeNormalized)
                    * clamp(uWindElasticity, 0.0, 1.0);
                float reboundTarget = -mix(
                    0.12,
                    0.55,
                    clamp(uWindElasticity, 0.0, 1.0)
                );
                windBendEnvelope = mix(
                    windEnvelope,
                    reboundTarget,
                    windElasticRelease
                );
            }
            windBendAngle = windBendEnvelope
                * min(abs(uWindBendStrength), PI / 3.0);
        }

        if(uWindGlowEnabled > 0.5) {
            // Симметричная выборка фазы не зависит от frame delta и не мигает.
            float echo = max(0.001, uWindGlowEcho);
            vec2 phaseEcho = vec2(echo, echo * 0.73);
            float samplePast = snoise(windUv - phaseEcho);
            float sampleNext = snoise(windUv + phaseEcho);
            float envelopePast = loadedPoseEnabled > 0.5
                ? windNoise01FromSample(samplePast)
                : windEnvelopeFromSample(samplePast);
            float envelopeNext = loadedPoseEnabled > 0.5
                ? windNoise01FromSample(sampleNext)
                : windEnvelopeFromSample(sampleNext);
            float windVariation = clamp(uWindVariation, 0.0, 1.0);
            float minimumEnvelope = mix(1.0, 0.2, windVariation);
            float envelopeRange = loadedPoseEnabled > 0.5
                ? 1.0
                : max(0.001, 1.0 - minimumEnvelope);
            float velocityActivity = loadedPoseEnabled > 0.5
                ? clamp(uWindLoadedPoseGustMotion, 0.0, 1.0) * loadedPoseLoad
                : clamp(uWindGlowActivity, 0.0, 1.0);
            float bendVelocity = (envelopeNext - envelopePast)
                / envelopeRange
                * velocityActivity;
            float glowSoftness = max(0.001, uWindGlowSoftness);
            float glowThreshold = max(0.0, uWindGlowThreshold);
            float appliedBend = loadedPoseEnabled > 0.5
                ? windBendAngle / max(0.0001, loadedPoseMaxLean)
                : max(normalizedWindEnvelope(windEnvelope), windElasticRelease)
                    * clamp(uWindGlowActivity, 0.0, 1.0);
            float glowLevel = smoothstep(
                glowThreshold,
                glowThreshold + glowSoftness,
                appliedBend
            );
            float bendDirection = smoothstep(
                -glowSoftness,
                glowSoftness,
                bendVelocity
            );
            // Elastic release bends against the gust and therefore uses the
            // existing up/release colour instead of a separate colour layer.
            bendDirection = mix(
                bendDirection,
                0.0,
                smoothstep(0.0, 1.0, windElasticRelease)
            );
            float tipMask = smoothstep(
                clamp(uWindGlowTipStart, 0.0, 0.98),
                1.0,
                clamp(frc, 0.0, 1.0)
            );
            // Brightness follows the current applied bend. The symmetric echo only
            // selects whether that same bend is increasing or releasing.
            vWindGlow = vec2(
                glowLevel * bendDirection,
                glowLevel * (1.0 - bendDirection)
            ) * tipMask;
        }
    }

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

    if(visualDepthEnabled > 0.5 && uSideLightStrength > 0.0001) {
        vec2 lightDirection = length(uSideLightDirection) > 0.0001
            ? normalize(uSideLightDirection)
            : vec2(1.0, 0.0);
        vec2 rootNormal = vec2(
            2.0 * halfRootAngleSin * halfRootAngleCos,
            halfRootAngleCos * halfRootAngleCos - halfRootAngleSin * halfRootAngleSin
        );
        vSideLightFacing = dot(rootNormal, lightDirection);
    }

    // Organic Roots превращает Center/Outer и N/M/F blend в индивидуальное
    // появление roots. При выключенном fallback сохраняет прежнюю высотную
    // Center/Outer-полосу для точного визуального A/B.
    float rootRadius = max(abs(rootOffset.x), abs(rootOffset.y));
    float fullHalf = grassWindowSize * 0.5;
    float borderWidth = uBorderBlend;
    float borderDist = abs(rootRadius - uCenterHalf);
#ifndef CAMERA_TILE
    if (uLodExperimental > 0.5) {
        borderWidth = uLodTransitionBlend;
        borderDist = 1e8;
        if (uCenterHalf < fullHalf - 0.0001) {
            borderDist = abs(rootRadius - uCenterHalf);
        }
        if (uMidHalf > uCenterHalf + 0.0001 && uMidHalf < fullHalf - 0.0001) {
            borderDist = min(borderDist, abs(rootRadius - uMidHalf));
        }
    }
#endif
    float borderHeightK = borderWidth > 0.0001 && borderDist < 1e7
        ? mix(0.35, 1.0, smoothstep(0.0, borderWidth, borderDist))
        : 1.0;
    if (uOrganicRootsEnabled > 0.5) {
        borderHeightK = 1.0;
    }
#ifdef ISLAND_SURFACE
    // Island roots have no Center/Outer border. Reusing the ground window
    // distance would shorten arbitrary world-space stripes across the shell.
    borderHeightK = 1.0;
#endif
#ifdef CAMERA_TILE
    float lodRootVisibility = 1.0;
    if (uLodExperimental > 0.5 || uOrganicRootsEnabled > 0.5) {
        borderHeightK = 1.0;
        float rootLodBand = rootRadius < uCenterHalf
            ? 0.0
            : (uLodExperimental > 0.5 && rootRadius >= uMidHalf) ? 2.0 : 1.0;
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
        vLodVisibility = lodRootVisibility;
    }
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
    // сохраняет размер общего prefix: только полностью скрытые extra roots
    // схлопываются, а частичные проявляются через alpha coverage во fragment.
    float lodGeometryVisible = step(0.0001, lodRootVisibility);
#ifdef ISLAND_SURFACE
    // Shell scale is applied by the record mesh itself. Here the same owner
    // fade controls depth-safe alpha coverage instead of a second timer.
    bladeLocal *= lodGeometryVisible;
    vLodVisibility *= clamp(uGrassChunkFade, 0.0, 1.0);
#else
    bladeLocal *= lodGeometryVisible * clamp(uGrassChunkFade, 0.0, 1.0);
#endif
#endif
    vec3 restPosition = rotateVectorByQuaternion(bladeLocal, direction);

    vec3 windPosition = restPosition;
    if(abs(windBendAngle) > 0.00001) {
        float bladeWindResponse = 1.0;
        if(loadedPoseEnabled > 0.5) {
            float heightResponse = clamp(
                bladeHeightScale * naturalEdgeHeight / 1.35,
                0.55,
                1.15
            );
            float rootResponseRnd = fract(
                stretch * 0.754877666
                + (halfRootAngleCos * 0.5 + 0.5) * 0.569840296
            );
            float stiffnessResponse = mix(0.92, 1.08, rootResponseRnd);
            bladeWindResponse = clamp(
                heightResponse * stiffnessResponse,
                0.55,
                1.15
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
#ifdef CAMERA_TILE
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
}
