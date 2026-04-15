
varying vec2 vUv;

uniform sampler2D uTexture;
uniform vec2 uTexelSize;
uniform float uOpacity;
uniform float uOpenTime;
uniform float uCloseTime;
uniform float uMode;

vec2 decodeDir(vec2 encoded) {
    return encoded * 2.0 - 1.0;
}

float fadeFromAge(float age, float closeTime) {
    age = max(0.0, age);
    if (closeTime <= 0.00001) {
        return age <= 0.00001 ? 1.0 : 0.0;
    }
    float closeTail = max(0.22, min(1.5, closeTime * 0.04));
    float effectiveCloseTime = closeTime + closeTail;
    return 1.0 - easeInOutSine01(age / effectiveCloseTime);
}

float strengthFromState(vec4 data) {
    float peak = clamp(data.z, 0.0, 1.0);
    float age = max(0.0, data.w);
    return peak * fadeFromAge(age, uCloseTime);
}

float recentFromState(vec4 data) {
    float age = max(0.0, data.w);
    float freshWindow = max(0.15, uOpenTime + min(uCloseTime * 0.25, 1.5));
    if (freshWindow <= 0.00001) {
        return age <= 0.00001 ? 1.0 : 0.0;
    }
    return 1.0 - easeInOutSine01(age / freshWindow);
}

vec4 sampleStateAtCenter(vec2 uv) {
    vec2 texel = max(uTexelSize, vec2(0.000001));
    vec2 pixel = floor(uv / texel);
    vec2 centerUv = (pixel + 0.5) * texel;
    centerUv = clamp(centerUv, texel * 0.5, vec2(1.0) - texel * 0.5);
    return texture2D(uTexture, centerUv);
}

void main() {
    vec4 linearData = texture2D(uTexture, vUv);
    vec4 data = sampleStateAtCenter(vUv);
    vec2 weightedDir = decodeDir(linearData.xy);
    vec2 centerDir = decodeDir(data.xy);
    float weightedDirLen = length(weightedDir);
    float centerDirLen = length(centerDir);
    float strength = clamp(max(0.0, linearData.z) * fadeFromAge(max(0.0, linearData.w), uCloseTime), 0.0, 1.0);
    vec2 dir = weightedDirLen > 0.0001
        ? weightedDir / weightedDirLen
        : (centerDirLen > 0.0001 ? centerDir / centerDirLen : vec2(0.0));
    float peak = clamp(data.z, 0.0, 1.0);
    float age = max(0.0, data.w);
    float recent = recentFromState(data);
    float closeTail = uCloseTime > 0.00001 ? max(0.22, min(1.5, uCloseTime * 0.04)) : 0.0;
    float effectiveCloseTime = uCloseTime + closeTail;
    float ageNorm = effectiveCloseTime > 0.00001 ? clamp(age / effectiveCloseTime, 0.0, 1.0) : step(0.00001, age);
    float timeLeft = effectiveCloseTime > 0.00001 ? max(0.0, 1.0 - ageNorm) : (age <= 0.00001 ? 1.0 : 0.0);

    vec3 color = vec3(0.0);
    float alpha = 0.0;

    if (uMode < 0.5) {
        vec3 base = vec3(0.03, 0.04, 0.06);
        vec3 openColor = vec3(0.12, 0.92, 1.0);
        vec3 closeColor = vec3(1.0, 0.52, 0.12);
        vec3 peakColor = vec3(1.0, 0.95, 0.58);
        vec3 dirTint = 0.5 + 0.5 * vec3(dir.x, 0.0, dir.y);
        float debugStrength = pow(clamp(strength, 0.0, 1.0), 0.55);

        color = mix(base, mix(closeColor, openColor, recent), debugStrength);
        color = mix(color, peakColor, debugStrength * 0.8);
        color += dirTint * debugStrength * 0.45;
        alpha = max(debugStrength, peak * 0.18) * uOpacity;
    } else if (uMode < 1.5) {
        vec2 safeDir = length(dir) > 0.0001 ? normalize(dir) : vec2(0.0);
        color = 0.5 + 0.5 * vec3(safeDir.x, 0.0, safeDir.y);
        alpha = max(strength, peak * 0.35) * uOpacity;
    } else if (uMode < 2.5) {
        color = mix(vec3(0.04, 0.05, 0.08), vec3(1.0, 0.95, 0.58), peak);
        alpha = peak * uOpacity;
    } else if (uMode < 3.5) {
        color = mix(vec3(0.05, 0.03, 0.10), vec3(0.95, 0.30, 0.98), ageNorm);
        alpha = peak * uOpacity;
    } else if (uMode < 4.5) {
        color = mix(vec3(0.92, 0.18, 0.12), vec3(0.12, 0.92, 1.0), timeLeft);
        alpha = max(strength, peak * 0.25) * uOpacity;
    } else {
        color = vec3(data.x, data.y, data.z);
        alpha = max(peak, ageNorm) * uOpacity;
    }

    float frameX = 1.0 - smoothstep(0.0, 0.012, min(vUv.x, 1.0 - vUv.x));
    float frameY = 1.0 - smoothstep(0.0, 0.012, min(vUv.y, 1.0 - vUv.y));
    float frameMask = max(frameX, frameY);
    color = mix(color, vec3(0.18, 0.22, 0.28), frameMask * 0.32);
    alpha = max(alpha, frameMask * uOpacity * 0.18);

    if (alpha <= 0.001) {
        discard;
    }

    gl_FragColor = vec4(color, alpha);
}
