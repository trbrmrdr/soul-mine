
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
    return 1.0 - easeInOutSine01(age / closeTime);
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

float decodedBilinearStrengthAt(vec2 uv) {
    vec2 texel = max(uTexelSize, vec2(0.000001));
    vec2 grid = uv / texel - 0.5;
    vec2 base = floor(grid);
    vec2 f = fract(grid);

    vec2 uv00 = clamp((base + vec2(0.5, 0.5)) * texel, texel * 0.5, vec2(1.0) - texel * 0.5);
    vec2 uv10 = clamp((base + vec2(1.5, 0.5)) * texel, texel * 0.5, vec2(1.0) - texel * 0.5);
    vec2 uv01 = clamp((base + vec2(0.5, 1.5)) * texel, texel * 0.5, vec2(1.0) - texel * 0.5);
    vec2 uv11 = clamp((base + vec2(1.5, 1.5)) * texel, texel * 0.5, vec2(1.0) - texel * 0.5);

    float s00 = strengthFromState(texture2D(uTexture, uv00));
    float s10 = strengthFromState(texture2D(uTexture, uv10));
    float s01 = strengthFromState(texture2D(uTexture, uv01));
    float s11 = strengthFromState(texture2D(uTexture, uv11));

    return mix(mix(s00, s10, f.x), mix(s01, s11, f.x), f.y);
}

void main() {
    vec4 data = sampleStateAtCenter(vUv);
    vec2 dir = decodeDir(data.xy);
    float peak = clamp(data.z, 0.0, 1.0);
    float age = max(0.0, data.w);
    float strength = decodedBilinearStrengthAt(vUv);
    float recent = recentFromState(data);
    float ageNorm = uCloseTime > 0.00001 ? clamp(age / uCloseTime, 0.0, 1.0) : step(0.00001, age);
    float timeLeft = uCloseTime > 0.00001 ? max(0.0, 1.0 - ageNorm) : (age <= 0.00001 ? 1.0 : 0.0);

    vec3 color = vec3(0.0);
    float alpha = 0.0;

    if (uMode < 0.5) {
        vec3 base = vec3(0.03, 0.04, 0.06);
        vec3 openColor = vec3(0.12, 0.92, 1.0);
        vec3 closeColor = vec3(1.0, 0.52, 0.12);
        vec3 peakColor = vec3(1.0, 0.95, 0.58);
        vec3 dirTint = 0.5 + 0.5 * vec3(dir.x, 0.0, dir.y);

        color = mix(base, mix(closeColor, openColor, recent), strength);
        color = mix(color, peakColor, strength * 0.8);
        color += dirTint * strength * 0.45;
        alpha = strength * uOpacity;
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

    if (alpha <= 0.001) {
        discard;
    }

    gl_FragColor = vec4(color, alpha);
}
