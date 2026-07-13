uniform float uEffect;
uniform float uGlow;
uniform float uRgbSpread;
uniform float uSaturation;
uniform float uColorMode;
uniform float uDebugMode;
uniform float uSoftness;
uniform float uHeadBrightness;
uniform float uExposure;
uniform float uPixelRatio;
uniform float uProfileMode;
uniform float uStarVisualMode;
uniform vec2 uMorphRayLengthRange;
uniform float uMorphRayWidth;
uniform float uMorphRayShare;
uniform vec2 uMorphRayFadeRange;
uniform float uMorphTrailWidth;
uniform float uMorphTipBrightness;
uniform float uTrailEnabled;
uniform float uSourceMode;
uniform float uSourceIntensity;
uniform float uNightVisibility;

varying vec2 vLocalPx;
varying float vSegmentLengthPx;
varying float vCoreRadiusPx;
varying float vBrightness;
varying float vVisibility;
varying float vApproach;
varying vec3 vStarStyle;
varying float vStarType;
varying float vBackdrop;
varying float vWarpWeight;
varying float vShapeType;

float capsuleDistance(vec2 point, float segmentLength) {
    float along = clamp(point.x, 0.0, segmentLength);
    return length(vec2(point.x - along, point.y));
}

float coreProfile(float distanceToCore, float radius) {
    float normalizedDistance = distanceToCore / max(0.001, radius);
    float profilePower = mix(7.0, 1.6, clamp(uSoftness, 0.0, 1.0));
    return pow(max(0.0, 1.0 - normalizedDistance), profilePower);
}

float haloProfile(float distanceToCore, float radius) {
    float normalizedDistance = distanceToCore / max(0.001, radius);
    float falloff = mix(10.0, 1.6, clamp(uSoftness, 0.0, 1.0));
    return exp(-normalizedDistance * normalizedDistance * falloff);
}

vec2 rotatePoint(vec2 point, float angle) {
    float sine = sin(angle);
    float cosine = cos(angle);
    return mat2(cosine, -sine, sine, cosine) * point;
}

float spikeProfile(vec2 point, float lengthScale, float widthScale) {
    float along = abs(point.x);
    float across = abs(point.y);
    float safeLength = max(0.6, lengthScale);
    float alongT = clamp(along / safeLength, 0.0, 1.0);
    float width = max(0.035, widthScale) * mix(1.55, 0.72, alongT);
    float lateral = exp(-(across * across) / max(0.0001, width * width));
    float longitudinal = exp(-along / max(0.35, safeLength * 0.46));
    float coreCut = smoothstep(0.42, 0.88, along);
    float endCut = 1.0 - smoothstep(safeLength * 0.68, safeLength, along);
    return lateral * longitudinal * coreCut * endCut;
}

vec3 hsvToRgb(vec3 value) {
    vec3 rgb = clamp(abs(mod(value.x * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
    return value.z * mix(vec3(1.0), rgb, value.y);
}

float resolvedStarType() {
    if(uColorMode > 1.5 && vStarType < 2.5) return 0.0;
    if(uColorMode > 0.5 && uColorMode < 1.5 && vStarType < 2.5) return 1.0;
    return vStarType;
}

vec3 resolveStarColor(float trailT) {
    float type = resolvedStarType();
    float saturation = clamp(uSaturation, 0.0, 2.0);
    vec3 color;

    if(uSourceMode > 0.5 && uColorMode < 0.5) {
        color = mix(vec3(0.62, 0.78, 1.0), vec3(1.0, 0.82, 0.58), vStarStyle.y);
    } else if(type > 2.5) {
        color = hsvToRgb(vec3(fract(vStarStyle.x * 1.7), min(1.0, saturation * 0.72), 1.0));
    } else if(type > 1.5) {
        color = mix(vec3(0.62, 0.12, 0.18), vec3(0.11, 0.015, 0.035), trailT);
    } else if(type > 0.5) {
        color = hsvToRgb(vec3(0.75 * trailT + vStarStyle.y * 0.06, min(1.0, saturation), 1.0));
    } else {
        vec3 warm = vec3(1.0, 0.72 + vStarStyle.x * 0.2, 0.5 + vStarStyle.x * 0.45);
        vec3 cool = vec3(0.66, 0.82, 1.0);
        color = mix(warm, cool, vStarStyle.y * 0.38);
    }

    float effect = clamp(uEffect * vWarpWeight, 0.0, 1.0);
    float front = max(0.0, vApproach);
    float rear = max(0.0, -vApproach);
    vec3 dopplerTint = mix(vec3(1.0), vec3(0.54, 0.72, 1.18), front * effect * 0.72);
    dopplerTint = mix(dopplerTint, vec3(1.18, 0.58, 0.32), rear * effect * 0.58);
    color *= dopplerTint;

    float gray = dot(color, vec3(0.3333333));
    return mix(vec3(gray), color, saturation);
}

void main() {
    float effect = clamp(uEffect * vWarpWeight, 0.0, 1.0);
    if(uDebugMode > 4.5 && uDebugMode < 5.5 && vWarpWeight > 0.5) discard;
    if(uDebugMode >= 5.5 && vWarpWeight <= 0.5) discard;
    float morphProfile = step(0.5, uProfileMode);
    float visualMode = step(0.5, uStarVisualMode);
    float starProfileActive = max(morphProfile, visualMode);
    float radius = max(0.25, vCoreRadiusPx);
    float spread = max(0.0, uRgbSpread) * effect * 6.0 * max(1.0, uPixelRatio);
    float spreadDirection = vApproach >= 0.0 ? 1.0 : -1.0;
    float trailT = clamp(vLocalPx.x / max(0.001, vSegmentLengthPx), 0.0, 1.0);

    float headDistance = length(vLocalPx);
    float headCore = coreProfile(headDistance, radius);
    float headHalo = haloProfile(headDistance, radius * (1.8 + uGlow * 0.65));
    float pointShape = 1.0 - step(0.5, vShapeType);
    float softShape = step(0.5, vShapeType) * (1.0 - step(1.5, vShapeType));
    float crossShape = step(1.5, vShapeType);
    float shapedCore = pointShape * coreProfile(headDistance, radius * 0.72)
        + softShape * coreProfile(headDistance, radius * 0.9)
        + crossShape * coreProfile(headDistance, radius * 0.7);
    float shapedHalo = pointShape * haloProfile(headDistance, radius * (1.15 + uGlow * 0.35))
        + softShape * haloProfile(headDistance, radius * (2.15 + uGlow * 0.82))
        + crossShape * haloProfile(headDistance, radius * (1.45 + uGlow * 0.42));
    headCore = mix(headCore, shapedCore, visualMode);
    headHalo = mix(headHalo, shapedHalo, visualMode);
    float laserCollapse = smoothstep(0.06, 0.72, effect);
    headCore *= mix(1.0, mix(1.0, 0.72, laserCollapse), visualMode);
    headHalo *= mix(1.0, 1.0 - laserCollapse * 0.88, visualMode);

    vec2 redPoint = vLocalPx + vec2(spread * spreadDirection, 0.0);
    vec2 bluePoint = vLocalPx - vec2(spread * spreadDirection, 0.0);
    float redDistance = capsuleDistance(redPoint, vSegmentLengthPx);
    float greenDistance = capsuleDistance(vLocalPx, vSegmentLengthPx);
    float blueDistance = capsuleDistance(bluePoint, vSegmentLengthPx);
    float trailRadius = radius;
    float trailHaloRadius = radius * (1.9 + uGlow * 0.72);
    float trailEndGain = 0.36;
    float headStrength = mix(1.0, clamp(uHeadBrightness, 0.0, 1.5), effect);
    float haloGain = 0.34;
    float rayEnergy = 0.0;

    if(starProfileActive > 0.5) {
        trailRadius = radius
            * clamp(uMorphTrailWidth, 0.08, 1.5)
            * mix(1.0, 0.52, trailT);
        trailRadius *= mix(1.0, 0.72, visualMode * smoothstep(0.18, 0.82, effect));
        trailHaloRadius = trailRadius * (1.9 + uGlow * 0.58);
        trailEndGain = 0.18;
        headStrength = mix(1.0, clamp(uMorphTipBrightness, 0.25, 3.0), effect);
        headStrength *= mix(1.0, mix(1.0, 0.58, effect), visualMode);
        haloGain = 0.42;

        float rayFadeSpan = max(0.0001, uMorphRayFadeRange.y - uMorphRayFadeRange.x);
        float rayFadeT = clamp((effect - uMorphRayFadeRange.x) / rayFadeSpan, 0.0, 1.0);
        rayFadeT = rayFadeT * rayFadeT * (3.0 - 2.0 * rayFadeT);
        float rayVisibility = 1.0 - rayFadeT;
        rayVisibility *= mix(
            1.0,
            crossShape * (1.0 - smoothstep(0.02, 0.42, effect)),
            visualMode
        );
        float prominentRay = step(1.0 - clamp(uMorphRayShare, 0.0, 1.0), vStarStyle.x);
        float shortRayScale = max(1.0, uMorphRayLengthRange.x * 0.48);
        float longRayScale = mix(uMorphRayLengthRange.x, uMorphRayLengthRange.y, vStarStyle.y);
        float rayScale = mix(shortRayScale, longRayScale, prominentRay);
        float rayAngle = fract(vStarStyle.x + vStarStyle.y * 0.37) * 1.57079632679;
        vec2 rayPoint = rotatePoint(vLocalPx / radius, rayAngle);
        float rayWidth = mix(uMorphRayWidth, max(0.025, uMorphRayWidth * 0.56), visualMode);
        float rayShape = max(
            spikeProfile(rayPoint, rayScale, rayWidth),
            spikeProfile(rayPoint.yx, rayScale, rayWidth)
        );
        rayEnergy = rayShape * mix(0.2, 0.92, prominentRay) * rayVisibility;
    }

    vec3 trailCore = vec3(
        coreProfile(redDistance, trailRadius),
        coreProfile(greenDistance, trailRadius),
        coreProfile(blueDistance, trailRadius)
    ) * effect * uTrailEnabled;
    float trailHalo = haloProfile(
        capsuleDistance(vLocalPx, vSegmentLengthPx),
        trailHaloRadius
    ) * effect * uTrailEnabled;
    float trailFade = mix(1.0, trailEndGain, trailT);
    float backdropGain = mix(1.0, 0.82, vBackdrop);
    trailCore *= trailFade * backdropGain;
    trailHalo *= trailFade * backdropGain;

    vec3 energy = trailCore + vec3(headCore * headStrength + rayEnergy);
    float halo = (trailHalo + headHalo * headStrength) * max(0.0, uGlow) * haloGain;

    if(uDebugMode > 0.5 && uDebugMode < 1.5) {
        energy = vec3(headCore);
        halo = headHalo * 0.18;
    } else if(uDebugMode >= 1.5 && uDebugMode < 2.5) {
        energy = trailCore;
        halo = trailHalo * 0.18;
    } else if(uDebugMode >= 3.5 && uDebugMode < 4.5) {
        energy = vec3(rayEnergy);
        halo = 0.0;
    }

    float colorTrailT = mix(trailT, trailT * effect, starProfileActive);
    vec3 starColor = resolveStarColor(colorTrailT);
    if(uDebugMode >= 2.5 && uDebugMode < 3.5) {
        starColor = vApproach >= 0.0
            ? vec3(0.18, 0.48, 1.0)
            : vec3(1.0, 0.24, 0.08);
    }

    float typeGain = resolvedStarType() > 2.5 ? 0.56 : (resolvedStarType() > 1.5 ? 0.62 : 1.0);
    vec3 finalColor = starColor
        * (energy + halo)
        * vBrightness
        * vVisibility
        * max(0.0, uExposure)
        * max(0.0, uSourceIntensity)
        * clamp(uNightVisibility, 0.0, 1.0)
        * typeGain;
    if(max(max(finalColor.r, finalColor.g), finalColor.b) < 0.001) discard;
    gl_FragColor = vec4(max(finalColor, vec3(0.0)), 1.0);
}
