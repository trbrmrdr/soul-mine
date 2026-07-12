attribute vec3 aStarPosition;
attribute vec4 aStarData;
attribute vec3 aStarStyle;
attribute float aStarLayer;

uniform vec2 uResolution;
uniform float uPixelRatio;
uniform vec3 uTravelOffset;
uniform vec3 uDirection;
uniform float uTime;
uniform float uEffect;
uniform float uVolumeSize;
uniform vec2 uSizeRange;
uniform vec2 uBrightnessRange;
uniform float uTwinkle;
uniform float uTrailLength;
uniform float uStreakWidth;
uniform float uGlow;
uniform float uRgbSpread;
uniform float uProfileMode;
uniform vec2 uMorphRayLengthRange;
uniform float uMorphRayShare;
uniform vec2 uMorphRayFadeRange;
uniform float uWarpShare;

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

vec3 wrapVolume(vec3 value, float size) {
    float halfSize = size * 0.5;
    return mod(value + halfSize, size) - halfSize;
}

float resolveWarpWeight(float rank) {
    if(uProfileMode <= 0.5 || uWarpShare >= 0.9999) return 1.0;
    if(uWarpShare <= 0.0001) return 0.0;
    float threshold = 1.0 - clamp(uWarpShare, 0.0, 1.0);
    return smoothstep(threshold - 0.025, threshold + 0.025, rank);
}

void main() {
    float volumeSize = max(1.0, uVolumeSize);
    float halfSize = volumeSize * 0.5;
    float isBackdrop = step(0.5, aStarLayer);
    float warpWeight = resolveWarpWeight(aStarStyle.x);
    vec3 volumeRelative = wrapVolume(aStarPosition - uTravelOffset * warpWeight, volumeSize);
    vec3 relative = mix(volumeRelative, aStarPosition, isBackdrop);
    vec3 worldPosition = cameraPosition + relative;
    vec4 headView = viewMatrix * vec4(worldPosition, 1.0);
    float headDepth = -headView.z;

    float cubeEdge = max(max(abs(relative.x), abs(relative.y)), abs(relative.z)) / halfSize;
    float boundaryFade = 1.0 - smoothstep(0.86, 0.995, cubeEdge);
    float radialDistance = length(relative);
    float nearFade = smoothstep(1.5, 8.0, radialDistance);
    float farFade = 1.0 - smoothstep(halfSize * 1.05, halfSize * 1.62, radialDistance);
    float volumeVisibility = boundaryFade * nearFade * farFade;
    vVisibility = mix(volumeVisibility, 1.0, isBackdrop) * step(0.05, headDepth);

    if(vVisibility <= 0.0001) {
        vLocalPx = vec2(0.0);
        vSegmentLengthPx = 0.0;
        vCoreRadiusPx = 1.0;
        vBrightness = 0.0;
        vApproach = 0.0;
        vStarStyle = aStarStyle;
        vStarType = aStarStyle.z;
        vBackdrop = isBackdrop;
        vWarpWeight = warpWeight;
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
    }

    vec3 direction = normalize(uDirection + vec3(0.000001, 0.0, 0.0));
    vec3 tailWorldPosition = worldPosition + direction * max(0.0, uTrailLength) * warpWeight;
    vec4 tailView = viewMatrix * vec4(tailWorldPosition, 1.0);
    if(tailView.z > -0.05) {
        float denominator = max(0.000001, tailView.z - headView.z);
        float nearT = clamp((-0.05 - headView.z) / denominator, 0.0, 1.0);
        tailView.xyz = mix(headView.xyz, tailView.xyz, nearT);
    }

    vec4 headClip = projectionMatrix * headView;
    vec4 tailClip = projectionMatrix * tailView;
    vec2 safeResolution = max(uResolution, vec2(1.0));
    vec2 headNdc = headClip.xy / max(0.000001, headClip.w);
    vec2 tailNdc = tailClip.xy / max(0.000001, tailClip.w);
    vec2 headPx = (headNdc * 0.5 + 0.5) * safeResolution;
    vec2 tailPx = (tailNdc * 0.5 + 0.5) * safeResolution;
    vec2 segmentPx = tailPx - headPx;
    float segmentLengthPx = length(segmentPx);
    vec2 radialAxis = headPx - safeResolution * 0.5;
    vec2 axisPx = segmentLengthPx > 0.001
        ? segmentPx / segmentLengthPx
        : (length(radialAxis) > 0.001 ? normalize(radialAxis) : vec2(1.0, 0.0));
    float pixelRatio = max(1.0, uPixelRatio);
    segmentLengthPx = min(segmentLengthPx, min(420.0 * pixelRatio, max(safeResolution.x, safeResolution.y) * 0.55));
    vec2 normalPx = vec2(-axisPx.y, axisPx.x);

    float volumeDepthScale = clamp((volumeSize * 0.12) / max(0.05, headDepth), 0.65, 2.8);
    float depthScale = mix(volumeDepthScale, 1.0, isBackdrop);
    float coreRadius = max(0.6 * pixelRatio, mix(uSizeRange.x, uSizeRange.y, aStarData.x) * depthScale * uStreakWidth * pixelRatio);
    float starEffect = uEffect * warpWeight;
    float spreadPx = max(0.0, uRgbSpread) * starEffect * 6.0 * pixelRatio;
    float extentPx = coreRadius * (2.4 + max(0.0, uGlow) * 2.0) + spreadPx + 2.0 * pixelRatio;
    if(uProfileMode > 0.5) {
        float prominentRay = step(1.0 - clamp(uMorphRayShare, 0.0, 1.0), aStarStyle.x);
        float shortRayScale = max(1.0, uMorphRayLengthRange.x * 0.48);
        float longRayScale = mix(uMorphRayLengthRange.x, uMorphRayLengthRange.y, aStarStyle.y);
        float rayScale = mix(shortRayScale, longRayScale, prominentRay);
        float rayFadeSpan = max(0.0001, uMorphRayFadeRange.y - uMorphRayFadeRange.x);
        float rayFadeT = clamp((starEffect - uMorphRayFadeRange.x) / rayFadeSpan, 0.0, 1.0);
        rayFadeT = rayFadeT * rayFadeT * (3.0 - 2.0 * rayFadeT);
        float rayExtentPx = coreRadius * rayScale * (1.0 - rayFadeT);
        extentPx = max(extentPx, rayExtentPx + 2.0 * pixelRatio);
    }
    float alongPx = mix(-extentPx, segmentLengthPx + extentPx, position.x);
    float acrossPx = position.y * extentPx;
    vec2 screenPx = headPx + axisPx * alongPx + normalPx * acrossPx;
    vec2 screenNdc = screenPx / safeResolution * 2.0 - 1.0;

    float flicker = 0.68 + 0.32 * sin(uTime * aStarData.z + aStarData.w);
    float twinkle = mix(1.0, flicker, clamp(uTwinkle, 0.0, 1.0));
    vLocalPx = vec2(alongPx, acrossPx);
    vSegmentLengthPx = segmentLengthPx;
    vCoreRadiusPx = coreRadius;
    vBrightness = mix(uBrightnessRange.x, uBrightnessRange.y, aStarData.y) * twinkle;
    vApproach = dot(normalize(relative), direction);
    vStarStyle = aStarStyle;
    vStarType = aStarStyle.z;
    vBackdrop = isBackdrop;
    vWarpWeight = warpWeight;

    float ndcDepth = headClip.z / max(0.000001, headClip.w);
    gl_Position = vec4(screenNdc, ndcDepth, 1.0);
}
