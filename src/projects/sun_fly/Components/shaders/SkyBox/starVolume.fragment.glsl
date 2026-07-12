uniform float uEffect;
uniform float uGlow;
uniform float uRgbSpread;
uniform float uSaturation;
uniform float uColorMode;
uniform float uDebugMode;

varying vec2 vLocalPx;
varying float vSegmentLengthPx;
varying float vCoreRadiusPx;
varying float vBrightness;
varying float vVisibility;
varying float vApproach;
varying vec3 vStarStyle;

float capsuleDistance(vec2 point, float segmentLength) {
    float along = clamp(point.x, 0.0, segmentLength);
    return length(vec2(point.x - along, point.y));
}

float coreProfile(float distanceToCore, float radius) {
    return 1.0 - smoothstep(radius * 0.22, radius, distanceToCore);
}

float haloProfile(float distanceToCore, float radius) {
    float normalizedDistance = distanceToCore / max(0.001, radius);
    return exp(-normalizedDistance * normalizedDistance * 1.55);
}

vec3 hsvToRgb(vec3 value) {
    vec3 rgb = clamp(abs(mod(value.x * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
    return value.z * mix(vec3(1.0), rgb, value.y);
}

vec3 resolveStarColor() {
    vec3 warm = vec3(1.0, 0.73, 0.48);
    vec3 cool = vec3(0.63, 0.80, 1.0);
    vec3 stellar = mix(warm, cool, vStarStyle.x);
    vec3 spectrum = hsvToRgb(vec3(vStarStyle.y, 0.72, 1.0));

    vec3 color = stellar;
    if(uColorMode > 1.5) {
        color = vec3(1.0, 0.96, 0.88);
    } else if(uColorMode > 0.5) {
        color = spectrum;
    } else if(vStarStyle.z < 0.18) {
        color = spectrum;
    }

    float front = max(0.0, vApproach);
    float rear = max(0.0, -vApproach);
    vec3 dopplerTint = mix(vec3(1.0), vec3(0.54, 0.72, 1.18), front * uEffect * 0.72);
    dopplerTint = mix(dopplerTint, vec3(1.18, 0.58, 0.32), rear * uEffect * 0.58);
    color *= dopplerTint;

    float gray = dot(color, vec3(0.3333333));
    return mix(vec3(gray), color, max(0.0, uSaturation));
}

void main() {
    float effect = clamp(uEffect, 0.0, 1.0);
    float radius = max(0.25, vCoreRadiusPx);
    float spread = max(0.0, uRgbSpread) * effect * 6.0;
    float spreadDirection = vApproach >= 0.0 ? 1.0 : -1.0;

    float headDistance = length(vLocalPx);
    float headCore = coreProfile(headDistance, radius);
    float headHalo = haloProfile(headDistance, radius * (1.8 + uGlow * 0.65));

    float redDistance = capsuleDistance(vLocalPx + vec2(spread * spreadDirection, 0.0), vSegmentLengthPx);
    float greenDistance = capsuleDistance(vLocalPx, vSegmentLengthPx);
    float blueDistance = capsuleDistance(vLocalPx - vec2(spread * spreadDirection, 0.0), vSegmentLengthPx);
    vec3 trailCore = vec3(
        coreProfile(redDistance, radius),
        coreProfile(greenDistance, radius),
        coreProfile(blueDistance, radius)
    ) * effect;
    float trailHalo = haloProfile(
        capsuleDistance(vLocalPx, vSegmentLengthPx),
        radius * (1.9 + uGlow * 0.72)
    ) * effect;

    float headStrength = mix(1.0, 0.68, effect);
    vec3 energy = trailCore + vec3(headCore * headStrength);
    float halo = (trailHalo + headHalo * headStrength) * max(0.0, uGlow) * 0.34;

    if(uDebugMode > 0.5 && uDebugMode < 1.5) {
        energy = vec3(headCore);
        halo = headHalo * 0.18;
    } else if(uDebugMode >= 1.5 && uDebugMode < 2.5) {
        energy = trailCore;
        halo = trailHalo * 0.18;
    }

    vec3 starColor = resolveStarColor();
    if(uDebugMode >= 2.5) {
        starColor = vApproach >= 0.0
            ? vec3(0.18, 0.48, 1.0)
            : vec3(1.0, 0.24, 0.08);
    }

    vec3 finalColor = starColor * (energy + halo) * vBrightness * vVisibility;
    if(max(max(finalColor.r, finalColor.g), finalColor.b) < 0.001) discard;
    gl_FragColor = vec4(max(finalColor, vec3(0.0)), 1.0);
}
