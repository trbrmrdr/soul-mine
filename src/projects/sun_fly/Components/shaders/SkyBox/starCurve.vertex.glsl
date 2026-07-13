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
uniform float uMorphTrailWidth;
uniform float uStarVisualMode;
uniform float uWarpShare;
uniform float uPathSegments;
uniform vec3 uPathPoints[9];
uniform float uFlowEnabled;
uniform vec2 uWaveAmplitudeRange;
uniform vec2 uWaveFrequencyRange;

varying float vAcrossPx;
varying float vTrailRadiusPx;
varying float vTrailT;
varying float vBrightness;
varying float vVisibility;
varying float vApproach;
varying float vWarpWeight;
varying vec3 vStarStyle;
varying float vStarType;
varying float vBackdrop;

#define SKY_PI 3.14159265359
#define SKY_TAU 6.28318530718

vec3 wrapVolume(vec3 value, float size) {
    float halfSize = size * 0.5;
    return mod(value + halfSize, size) - halfSize;
}

vec3 readPathPoint(float index) {
    vec3 point = uPathPoints[0];
    if(index > 0.5) point = uPathPoints[1];
    if(index > 1.5) point = uPathPoints[2];
    if(index > 2.5) point = uPathPoints[3];
    if(index > 3.5) point = uPathPoints[4];
    if(index > 4.5) point = uPathPoints[5];
    if(index > 5.5) point = uPathPoints[6];
    if(index > 6.5) point = uPathPoints[7];
    if(index > 7.5) point = uPathPoints[8];
    return point;
}

vec4 clipTrailPoint(vec4 headView, vec3 worldPoint) {
    vec4 pointView = viewMatrix * vec4(worldPoint, 1.0);
    if(pointView.z > -0.05) {
        float denominator = max(0.000001, pointView.z - headView.z);
        float nearT = clamp((-0.05 - headView.z) / denominator, 0.0, 1.0);
        pointView.xyz = mix(headView.xyz, pointView.xyz, nearT);
    }
    return projectionMatrix * pointView;
}

vec2 clipToPixels(vec4 clipPoint, vec2 resolution) {
    vec2 ndc = clipPoint.xy / max(0.000001, clipPoint.w);
    return (ndc * 0.5 + 0.5) * resolution;
}

float resolveWarpWeight(float rank) {
    if(uWarpShare <= 0.0001) return 0.0;
    if(uWarpShare >= 0.9999) return 1.0;
    float threshold = 1.0 - clamp(uWarpShare, 0.0, 1.0);
    return smoothstep(threshold - 0.025, threshold + 0.025, rank);
}

void main() {
    float warpWeight = resolveWarpWeight(aStarStyle.x);
    if(warpWeight <= 0.0001 || uEffect <= 0.0001 || uTrailLength <= 0.0001) {
        vAcrossPx = 0.0;
        vTrailRadiusPx = 1.0;
        vTrailT = 0.0;
        vBrightness = 0.0;
        vVisibility = 0.0;
        vApproach = 0.0;
        vWarpWeight = 0.0;
        vStarStyle = aStarStyle;
        vStarType = aStarStyle.z;
        vBackdrop = aStarLayer;
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
    }

    float volumeSize = max(1.0, uVolumeSize);
    float halfSize = volumeSize * 0.5;
    float isBackdrop = step(0.5, aStarLayer);
    vec3 volumeRelative = wrapVolume(aStarPosition - uTravelOffset * warpWeight, volumeSize);
    vec3 relative = mix(volumeRelative, aStarPosition, isBackdrop);
    vec3 headWorld = cameraPosition + relative;
    vec4 headView = viewMatrix * vec4(headWorld, 1.0);
    float headDepth = -headView.z;

    float cubeEdge = max(max(abs(relative.x), abs(relative.y)), abs(relative.z)) / halfSize;
    float boundaryFade = 1.0 - smoothstep(0.86, 0.995, cubeEdge);
    float radialDistance = length(relative);
    float nearFade = smoothstep(1.5, 8.0, radialDistance);
    float farFade = 1.0 - smoothstep(halfSize * 1.05, halfSize * 1.62, radialDistance);
    float volumeVisibility = boundaryFade * nearFade * farFade;
    float visibility = mix(volumeVisibility, 1.0, isBackdrop) * step(0.05, headDepth);
    if(visibility <= 0.0001) {
        vAcrossPx = 0.0;
        vTrailRadiusPx = 1.0;
        vTrailT = 0.0;
        vBrightness = 0.0;
        vVisibility = 0.0;
        vApproach = 0.0;
        vWarpWeight = warpWeight;
        vStarStyle = aStarStyle;
        vStarType = aStarStyle.z;
        vBackdrop = isBackdrop;
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
    }

    float segmentCount = max(1.0, uPathSegments);
    float pointIndex = clamp(position.x, 0.0, segmentCount);
    float previousIndex = max(0.0, pointIndex - 1.0);
    float nextIndex = min(segmentCount, pointIndex + 1.0);
    float trailT = pointIndex / segmentCount;
    vec3 pointWorld = headWorld + readPathPoint(pointIndex) * warpWeight;
    vec3 previousWorld = headWorld + readPathPoint(previousIndex) * warpWeight;
    vec3 nextWorld = headWorld + readPathPoint(nextIndex) * warpWeight;
    vec3 endWorld = headWorld + readPathPoint(segmentCount) * warpWeight;

    vec4 pointClip = clipTrailPoint(headView, pointWorld);
    vec4 previousClip = clipTrailPoint(headView, previousWorld);
    vec4 nextClip = clipTrailPoint(headView, nextWorld);
    vec4 endClip = clipTrailPoint(headView, endWorld);
    vec4 headClip = projectionMatrix * headView;
    vec2 safeResolution = max(uResolution, vec2(1.0));
    vec2 pointPx = clipToPixels(pointClip, safeResolution);
    vec2 previousPx = clipToPixels(previousClip, safeResolution);
    vec2 nextPx = clipToPixels(nextClip, safeResolution);
    vec2 headPx = clipToPixels(headClip, safeResolution);
    vec2 endPx = clipToPixels(endClip, safeResolution);
    vec2 tangent = nextPx - previousPx;
    if(length(tangent) <= 0.001) {
        tangent = pointPx - headPx;
    }
    if(length(tangent) <= 0.001) {
        tangent = vec2(1.0, 0.0);
    } else {
        tangent = normalize(tangent);
    }
    vec2 normalPx = vec2(-tangent.y, tangent.x);

    float pixelRatio = max(1.0, uPixelRatio);
    float volumeDepthScale = clamp((volumeSize * 0.12) / max(0.05, headDepth), 0.65, 2.8);
    float depthScale = mix(volumeDepthScale, 1.0, isBackdrop);
    float coreRadius = max(
        0.6 * pixelRatio,
        mix(uSizeRange.x, uSizeRange.y, aStarData.x) * depthScale * uStreakWidth * pixelRatio
    );
    float laserCollapse = step(0.5, uStarVisualMode)
        * smoothstep(0.06, 0.74, uEffect * warpWeight);
    coreRadius *= mix(1.0, 0.58, laserCollapse);
    float trailRadius = coreRadius
        * clamp(uMorphTrailWidth, 0.08, 1.5)
        * mix(1.0, 0.52, trailT);
    float extentPx = trailRadius * (2.0 + max(0.0, uGlow) * 1.4) + pixelRatio;

    float phase = fract(aStarData.w / SKY_TAU);
    float frequency = mix(
        uWaveFrequencyRange.x,
        uWaveFrequencyRange.y,
        fract(aStarData.z * 0.61803398875)
    );
    float amplitude = mix(uWaveAmplitudeRange.x, uWaveAmplitudeRange.y, phase)
        * min(420.0 * pixelRatio, length(endPx - headPx));
    float waveEnvelope = sin(SKY_PI * trailT);
    float wavePx = sin((phase + trailT * frequency) * SKY_TAU)
        * waveEnvelope
        * amplitude
        * uFlowEnabled
        * uEffect
        * warpWeight;
    vec2 screenPx = pointPx + normalPx * (position.y * extentPx + wavePx);
    vec2 screenNdc = screenPx / safeResolution * 2.0 - 1.0;

    float flicker = 0.68 + 0.32 * sin(uTime * aStarData.z + aStarData.w);
    flicker = mix(flicker, 1.0, step(0.5, uStarVisualMode) * smoothstep(0.2, 0.82, uEffect));
    float twinkle = mix(1.0, flicker, clamp(uTwinkle, 0.0, 1.0));
    vec3 direction = normalize(uDirection + vec3(0.000001, 0.0, 0.0));
    vAcrossPx = position.y * extentPx;
    vTrailRadiusPx = trailRadius;
    vTrailT = trailT;
    vBrightness = mix(uBrightnessRange.x, uBrightnessRange.y, aStarData.y) * twinkle;
    vVisibility = visibility;
    vApproach = dot(normalize(relative), direction);
    vWarpWeight = warpWeight;
    vStarStyle = aStarStyle;
    vStarType = aStarStyle.z;
    vBackdrop = isBackdrop;

    float ndcDepth = pointClip.z / max(0.000001, pointClip.w);
    gl_Position = vec4(screenNdc, ndcDepth, 1.0);
}
