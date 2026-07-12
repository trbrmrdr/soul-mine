uniform float uEffect;
uniform float uGlow;
uniform float uRgbSpread;
uniform float uSaturation;
uniform float uColorMode;
uniform float uDebugMode;
uniform float uSoftness;
uniform float uExposure;
uniform float uSourceMode;
uniform float uSourceIntensity;
uniform float uNightVisibility;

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

    float spreadK = clamp(uRgbSpread / 3.0, 0.0, 1.0) * effect;
    vec3 spectrum = hsvToRgb(vec3(fract(0.68 - trailT * 0.58), min(1.0, saturation), 1.0));
    color = mix(color, color * spectrum * 1.35, spreadK);
    float gray = dot(color, vec3(0.3333333));
    return mix(vec3(gray), color, saturation);
}

void main() {
    if((uDebugMode > 0.5 && uDebugMode < 1.5)
        || (uDebugMode >= 3.5 && uDebugMode < 5.5)) discard;
    if(uDebugMode >= 5.5 && vWarpWeight <= 0.5) discard;

    float distanceToTrail = abs(vAcrossPx);
    float core = coreProfile(distanceToTrail, vTrailRadiusPx);
    float halo = haloProfile(
        distanceToTrail,
        vTrailRadiusPx * (1.9 + max(0.0, uGlow) * 0.58)
    ) * max(0.0, uGlow) * 0.34;
    float trailFade = mix(1.0, 0.18, clamp(vTrailT, 0.0, 1.0));
    float backdropGain = mix(1.0, 0.82, vBackdrop);
    vec3 starColor = resolveStarColor(vTrailT);
    if(uDebugMode >= 2.5 && uDebugMode < 3.5) {
        starColor = vApproach >= 0.0
            ? vec3(0.18, 0.48, 1.0)
            : vec3(1.0, 0.24, 0.08);
    }

    vec3 finalColor = starColor
        * (core + halo)
        * trailFade
        * backdropGain
        * vBrightness
        * vVisibility
        * max(0.0, uExposure)
        * max(0.0, uSourceIntensity)
        * clamp(uNightVisibility, 0.0, 1.0);
    if(max(max(finalColor.r, finalColor.g), finalColor.b) < 0.001) discard;
    gl_FragColor = vec4(max(finalColor, vec3(0.0)), 1.0);
}
