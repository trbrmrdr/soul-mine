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
#ifdef CAMERA_TILE
attribute float rootOrder;
#endif
uniform float _h;
// uniform float time;
varying vec2 vUv;
varying float frc;
varying float vAnimationPulse;
varying vec2 vWindGlow;
varying float vInteractionStrength;

uniform vec4 uColor;
uniform vec2 uFlowOffset;
uniform vec2 uInteractionRootOffset;
uniform float uGrassTileSize;
uniform vec2 uInteractionWindowCenter;
uniform float uGrassWindowSize;
uniform sampler2D uInteractionMap;
uniform vec2 uInteractionTexelSize;
uniform float uInteractionEnabled;
uniform float uInteractionMaxTilt;
uniform float uInteractionCloseTime;
uniform float uInteractionDebugMixEnabled;
uniform float uInteractionDebugMix;
uniform float uInteractionDebugTrailOnly;
uniform float uInteractionWindowSize;
uniform float uCenterHalf;
uniform float uMidHalf;
uniform float uBorderBlend;
uniform float uLodTransitionBlend;
uniform float uLodExperimental;
#ifdef CAMERA_TILE
uniform vec3 uLodPerChunk;
#endif
uniform float uAnimationDuration;
uniform float uAnimationPause;
uniform float uAnimationSoftness;
uniform float uAnimationScatter;
uniform float uWindGlowEnabled;
uniform float uWindGlowThreshold;
uniform float uWindGlowSoftness;
uniform float uWindGlowEcho;
uniform float uWindGlowTipStart;

uniform float uTest_1/* =0.5 */;
uniform float uTest_2/* =1.2 */;
uniform float uTest_3/* =0.44 */;
uniform float uWindWaveScale;
uniform vec2 uWindDirection;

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

float interactionFadeFromAge(float age, float closeTime) {
    age = max(0.0, age);
    if (closeTime <= 0.00001) {
        return age <= 0.00001 ? 1.0 : 0.0;
    }
    float closeTail = max(0.22, min(1.5, closeTime * 0.04));
    float effectiveCloseTime = closeTime + closeTail;
    return 1.0 - easeInOutSine01(age / effectiveCloseTime);
}

float interactionBendFromState(vec4 state, float closeTime) {
    float peak = max(0.0, state.z);
    float age = max(0.0, state.w);
    if (peak <= 0.00001) {
        return 0.0;
    }
    return peak * interactionFadeFromAge(age, closeTime);
}

#ifdef CAMERA_TILE
float getLodRootTargetCount(float band, float rootRadius) {
    float nearCount = max(0.0, uLodPerChunk.x);
    float midCount = max(0.0, uLodPerChunk.y);
    float farCount = max(0.0, uLodPerChunk.z);
    float targetCount = band < 0.5
        ? nearCount
        : band < 1.5 ? midCount : farCount;
    float blendWidth = max(0.0, uLodTransitionBlend);

    if (uLodExperimental < 0.5 || blendWidth <= 0.0001) {
        return targetCount;
    }

    // Каждая сторона перехода использует только уже выделенный ей compact
    // prefix roots. Более плотная сторона стохастически редеет до количества
    // менее плотной; дополнительных hidden instances для blend не создаётся.
    if (band < 0.5) {
        if (nearCount > midCount) {
            float k = smoothstep(0.0, blendWidth, uCenterHalf - rootRadius);
            targetCount = mix(midCount, nearCount, k);
        }
    } else if (band < 1.5) {
        if (midCount > nearCount) {
            float nearK = smoothstep(0.0, blendWidth, rootRadius - uCenterHalf);
            targetCount = min(targetCount, mix(nearCount, midCount, nearK));
        }
        if (midCount > farCount && uMidHalf > uCenterHalf + 0.0001) {
            float farK = smoothstep(0.0, blendWidth, uMidHalf - rootRadius);
            targetCount = min(targetCount, mix(farCount, midCount, farK));
        }
    } else if (farCount > midCount && uMidHalf > uCenterHalf + 0.0001) {
        float k = smoothstep(0.0, blendWidth, rootRadius - uMidHalf);
        targetCount = mix(midCount, farCount, k);
    }

    return max(0.0, targetCount);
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

void main() {

    // Relative position of vertex along the mesh Y direction
    frc = position.y / _h;
    // frc = easeOutSine(frc);

    // frc = 1.;
    vInteractionStrength = 0.0;
    vWindGlow = vec2(0.0);

    float grassWindowSize = max(1.0, uGrassWindowSize);
#ifdef CAMERA_TILE
    // Плитки стоят на месте вокруг carrier-центра, а корни едут вместе с
    // WorldField и wrap-аются внутри каждой плитки. Поэтому полёт меняет только
    // координаты корней, но никогда не создаёт и не пересаживает chunk-меши.
    // Смещение плитки читается из built-in modelMatrix: shared per-draw uniform
    // заставлял соседние draw повторять height/trail текстуру первого меша.
    vec2 tileOffset = modelMatrix[3].xz - uDpos.xz;
    vec2 tileLocalRoot = sm_path(
        offset.xz + uInteractionRootOffset,
        vec2(max(0.25, uGrassTileSize) * 0.5)
    );
    vec2 rootOffset = tileLocalRoot + tileOffset;
    vec2 tOffset = rootOffset + (uFlowOffset - uInteractionRootOffset);
#else
    // Flow transport of grass roots (keeps count fixed and gives endless motion).
    vec2 regionCenter = regionRect.xy;
    vec2 regionHalfSize = max(regionRect.zw, vec2(0.0001));
    vec2 rootOffset = sm_path(offset.xz + uInteractionRootOffset - regionCenter, regionHalfSize) + regionCenter;
    // Домен ветра/пульса не wrap-ается по регионам: при flowMul != 1 региональный
    // wrap рвал фазу анимации ровно по границе центра и внешнего кольца.
    vec2 tOffset = rootOffset + (uFlowOffset - uInteractionRootOffset);
#endif
    // Волне пульса нужны ограниченные координаты окна, но расстояние считаем
    // torus-метрикой: иначе sm_path даёт прямой квадратный шов в цветовой маске.
    vec2 pulsePos = sm_path(tOffset, vec2(grassWindowSize * 0.5));

    float tTime = time * uTest_1;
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
    float spreadNoise = snoise(
        vec2(
            tOffset.x * 0.075 + pulseCycle * 0.41,
            tOffset.y * 0.075 - pulseCycle * 0.29
        )
    );
    float bladeRnd = hash11(offset.x * 12.9898 + offset.z * 78.233 + halfRootAngleSin * 37.73);
    float bladeDither = (bladeRnd - 0.5) * uAnimationScatter * 0.16;
    float activationThreshold = clamp(distNorm + spreadNoise * uAnimationScatter + bladeDither, 0.0, 1.0);
    float pulseSoftness = max(0.001, uAnimationSoftness);
    float clearSoftness = pulseSoftness * 1.35 + 0.015;
    // Волна проходит чуть за пределы диапазона 0..1. Так крайние зоны
    // не остаются в полусостоянии и не обрубаются step() в конце цикла.
    float fillProgress = -pulseSoftness + fillProgressRaw * (1.0 + pulseSoftness * 2.0);
    float clearProgress = -clearSoftness + clearProgressRaw * (1.0 + clearSoftness * 2.0);

    // Первая фаза: волна из случайной точки постепенно включает анимационный слой.
    float fillState = 1.0 - smoothstep(
        fillProgress - pulseSoftness,
        fillProgress + pulseSoftness,
        activationThreshold
    );

    // Вторая фаза: из той же точки слой плавно снимается наружу.
    float clearState = smoothstep(
        clearProgress - clearSoftness,
        clearProgress + clearSoftness,
        activationThreshold
    );

    vAnimationPulse =
        fillPhase * fillState +
        clearPhase * clearState;
    // Get wind data from simplex noise
    float windWaveSize = grassWindowSize * max(0.02, uWindWaveScale);
    vec2 windDir = length(uWindDirection) > 0.0001
        ? normalize(uWindDirection)
        : normalize(vec2(1.0));
    vec2 windSide = vec2(-windDir.y, windDir.x);
    vec2 windUv = vec2(
        tTime - dot(tOffset, windDir) / windWaveSize,
        tTime * 0.73 - dot(tOffset, windSide) / windWaveSize
    );
    float windSample = snoise(windUv);
    float noise = uTest_2 - windSample;

    if(uWindGlowEnabled > 0.5) {
        float windSamplePast = snoise(windUv - vec2(max(0.001, uWindGlowEcho)));
        float noisePast = uTest_2 - windSamplePast;
        float bendVelocity = (noise - noisePast) * abs(uTest_3);
        float glowSoftness = max(0.001, uWindGlowSoftness);
        float glowThreshold = max(0.0, uWindGlowThreshold);
        float tipMask = smoothstep(clamp(uWindGlowTipStart, 0.0, 0.98), 1.0, clamp(frc, 0.0, 1.0));
        float downGlow = smoothstep(glowThreshold, glowThreshold + glowSoftness, bendVelocity);
        float upGlow = smoothstep(glowThreshold, glowThreshold + glowSoftness, -bendVelocity);
        vWindGlow = vec2(downGlow, upGlow) * tipMask;
    }

    // Define the direction of an unbent blade of grass rotated around the Y axis
    vec4 direction = vec4(0.0, halfRootAngleSin, 0.0, halfRootAngleCos);

    // Interpolate between the unbent direction and the direction of growth calculated on the CPU.
    // Using the relative location of the vertex along the Y axis as the weight, we get a smooth bend
    direction = slerp(direction, orientation, frc);

    // Legacy сохраняет прежнее физическое сглаживание высоты Center -> Outer.
    // Camera Tiles N/M/F вместо общей квадратной траншеи ниже выбирает
    // отдельные roots из стабильного prefix и не меняет высоту всей полосы.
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
#ifdef CAMERA_TILE
    float lodRootScale = 1.0;
    if (uLodExperimental > 0.5) {
        borderHeightK = 1.0;
        float rootLodBand = rootRadius < uCenterHalf
            ? 0.0
            : rootRadius < uMidHalf ? 1.0 : 2.0;
        float lodTargetCount = getLodRootTargetCount(rootLodBand, rootRadius);
        // rootOrder = 0.5, 1.5, ...; clamp даёт максимум одну частично
        // масштабированную травинку на tile, остальные roots целиком on/off.
        lodRootScale = clamp(lodTargetCount - rootOrder + 0.5, 0.0, 1.0);
    }
#endif
    vec3 bladeLocal = vec3(position.x, (position.y + position.y * stretch) * borderHeightK, position.z);
#ifdef CAMERA_TILE
    bladeLocal *= lodRootScale;
#endif
    vec3 restPosition = rotateVectorByQuaternion(bladeLocal, direction);

    float angle = noise * uTest_3 * frc;
    vec3 windAxis = normalize(vec3(windDir.y, 0.0, -windDir.x));
    vec4 windQuat = normalize(vec4(windAxis * sin(angle / 2.0), cos(angle / 2.0)));
    vec3 windPosition = rotateVectorByQuaternion(restPosition, windQuat);
    vec3 trailPosition = restPosition;
    vec3 finalBladePosition = windPosition;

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
        vec2 interactionDirVec = interactionDirVectorFromState(interactionState);
        vec2 interactionCenterDirVec = interactionDirVectorFromState(interactionStateCenter);
        float interactionDirLen = length(interactionDirVec);
        float interactionCenterDirLen = length(interactionCenterDirVec);
        float interactionMixLinear = interactionInside
            ? clamp(interactionBendFromState(interactionState, uInteractionCloseTime), 0.0, 1.0)
            : 0.0;
        float interactionMixCenter = interactionInside
            ? clamp(interactionBendFromState(interactionStateCenter, uInteractionCloseTime), 0.0, 1.0)
            : 0.0;
        float tailSampleBlend = smoothstep(0.015, 0.08, interactionMixLinear);
        float interactionMixK = mix(interactionMixCenter, interactionMixLinear, tailSampleBlend);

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
        float bladeHeight = max(0.0001, _h * (1.0 + stretch));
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
    // Размещение остаётся tile-local; mesh.position задаёт постоянный сектор.
    // Корни могут течь внутри сектора без изменения его bounding volume.
    vec3 d_pos = vec3(tileLocalRoot.x, 0., tileLocalRoot.y)
                + finalBladePosition ;
#else
    vec3 d_pos = vec3(rootOffset.x, 0., rootOffset.y)
                + finalBladePosition ;
#endif

    float pos_in_mesh_y = getPosInMesh(rootOffset);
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
