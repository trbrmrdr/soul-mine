attribute vec3 aStarPosition;
attribute vec4 aStarData;
attribute vec3 aStarStyle;

uniform vec2 uResolution;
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

varying vec2 vLocalPx;
varying float vSegmentLengthPx;
varying float vCoreRadiusPx;
varying float vBrightness;
varying float vVisibility;
varying float vApproach;
varying vec3 vStarStyle;

vec3 wrapVolume(vec3 value, float size) {
    float halfSize = size * 0.5;
    return mod(value + halfSize, size) - halfSize;
}

void main() {
    float volumeSize = max(1.0, uVolumeSize);
    float halfSize = volumeSize * 0.5;
    vec3 relative = wrapVolume(aStarPosition - uTravelOffset, volumeSize);
    vec3 worldPosition = cameraPosition + relative;
    vec4 headView = viewMatrix * vec4(worldPosition, 1.0);
    float headDepth = -headView.z;

    float cubeEdge = max(max(abs(relative.x), abs(relative.y)), abs(relative.z)) / halfSize;
    float boundaryFade = 1.0 - smoothstep(0.86, 0.995, cubeEdge);
    float radialDistance = length(relative);
    float nearFade = smoothstep(1.5, 8.0, radialDistance);
    float farFade = 1.0 - smoothstep(halfSize * 1.05, halfSize * 1.62, radialDistance);
    vVisibility = boundaryFade * nearFade * farFade * step(0.05, headDepth);

    if(vVisibility <= 0.0001) {
        vLocalPx = vec2(0.0);
        vSegmentLengthPx = 0.0;
        vCoreRadiusPx = 1.0;
        vBrightness = 0.0;
        vApproach = 0.0;
        vStarStyle = aStarStyle;
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
    }

    vec3 direction = normalize(uDirection + vec3(0.000001, 0.0, 0.0));
    vec3 tailWorldPosition = worldPosition + direction * max(0.0, uTrailLength);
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
    segmentLengthPx = min(segmentLengthPx, min(420.0, max(safeResolution.x, safeResolution.y) * 0.55));
    vec2 normalPx = vec2(-axisPx.y, axisPx.x);

    float depthScale = clamp((volumeSize * 0.12) / max(0.05, headDepth), 0.65, 2.8);
    float coreRadius = max(0.35, mix(uSizeRange.x, uSizeRange.y, aStarData.x) * depthScale * uStreakWidth);
    float spreadPx = max(0.0, uRgbSpread) * uEffect * 6.0;
    float extentPx = coreRadius * (2.4 + max(0.0, uGlow) * 2.0) + spreadPx + 2.0;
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

    float ndcDepth = headClip.z / max(0.000001, headClip.w);
    gl_Position = vec4(screenNdc, ndcDepth, 1.0);
}
