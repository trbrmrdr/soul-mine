varying vec3 vPosition;
varying vec2 vUv;

uniform vec4 uMainColor;
uniform float uTime;
uniform float uGlow;
uniform float uLineCount;
uniform float uStarDensity;
uniform float uFlowTime;
uniform float uSaturation;
uniform float uLineSpeed;
uniform float uLineLength;
uniform float uLineWidth;
uniform float uDirectionAngle;
uniform float uMotionAmount;
uniform float uRgbSpread;
uniform float uDebugMode;

const float PI = 3.14159265359;
const float TAU = 6.28318530718;

float hash13(vec3 p3) {
    p3 = fract(p3 * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}

float starLayer(vec3 dir, float scale, float threshold, float size, float seed, float density) {
    vec3 p = dir * scale + seed;
    vec3 cell = floor(p);
    vec3 local = fract(p) - 0.5;
    float rnd = hash13(cell + seed);
    float stableDensity = clamp(density, 0.01, 1.0);
    float activeThreshold = mix(0.9975, threshold, stableDensity);
    float starMask = step(activeThreshold, rnd);
    float core = smoothstep(size, 0.0, length(local));
    float twinkle = 0.88 + 0.12 * sin(uTime * (0.18 + rnd * 0.7) + rnd * TAU);
    return starMask * core * twinkle;
}

float starField(vec3 dir, float count, float sizeMul, float density) {
    float starsA = starLayer(dir, max(18.0, count * 0.42), 0.958, 0.142 * sizeMul, 3.7, density);
    float starsB = starLayer(dir, max(34.0, count * 0.78), 0.978, 0.098 * sizeMul, 19.1, density);
    float starsC = starLayer(dir, max(58.0, count * 1.18), 0.990, 0.066 * sizeMul, 41.4, density);
    return starsA * 0.78 + starsB * 0.84 + starsC * 0.62;
}

vec3 safeNormalize(vec3 value, vec3 fallback) {
    float lenSq = dot(value, value);
    if(lenSq <= 0.0000001) return fallback;
    return value * inversesqrt(lenSq);
}

void main() {
    vec3 baseDir = normalize(vPosition);
    float ca = cos(uDirectionAngle);
    float sa = sin(uDirectionAngle);
    mat2 toMotionSpace = mat2(ca, -sa, sa, ca);
    mat2 toStarSpace = mat2(ca, sa, -sa, ca);
    vec3 dir = baseDir;
    dir.xz = toMotionSpace * dir.xz;

    float motion = clamp(uMotionAmount, 0.0, 1.0);
    float visualMotion = smoothstep(0.015, 0.30, motion);
    float front = smoothstep(-0.10, 0.92, dir.z);
    float rear = smoothstep(0.10, -0.92, dir.z);
    float side = 1.0 - max(front, rear) * 0.72;

    float density = clamp(uStarDensity, 0.01, 1.0);
    float starMask = starField(baseDir, uLineCount, 1.0, density);
    float flowStrength = sqrt(max(0.0, 1.0 - dir.z * dir.z));
    vec3 opticalFlow = safeNormalize(dir * dir.z - vec3(0.0, 0.0, 1.0), vec3(0.0, 0.0, -1.0));
    float trailLen = flowStrength * visualMotion * max(0.02, uLineLength) * 0.074;
    float trailWidth = mix(1.0, 2.25 + max(0.0, uLineWidth) * 1.18, visualMotion);
    float flowPhase = fract(uFlowTime * max(0.0, uLineSpeed) * 0.42);
    float flowHead = flowPhase * trailLen;

    vec3 streak = vec3(0.0);
    for(int i = 0; i < 3; i++) {
        float channel = float(i) - 1.0;
        float chroma = channel * max(0.0, uRgbSpread) * visualMotion * 0.0045;
        float acc = 0.0;
        float weightSum = 0.0;
        for(int j = 0; j < 12; j++) {
            float t = float(j) / 11.0;
            float weight = exp(-t * 1.55) * mix(1.0, 0.82, t);
            vec3 sampleMotionDir = safeNormalize(
                dir - opticalFlow * (flowHead + trailLen * t + chroma),
                dir
            );
            vec3 sampleStarDir = sampleMotionDir;
            sampleStarDir.xz = toStarSpace * sampleStarDir.xz;
            acc += starField(sampleStarDir, uLineCount, trailWidth, density) * weight;
            weightSum += weight;
        }
        streak[i] = acc / max(0.0001, weightSum);
    }

    float radialFade = smoothstep(0.015, 0.42, flowStrength);
    float frontBoost = mix(0.95, 1.55, front);
    float starKeep = mix(1.0, 0.26 + side * 0.24 + rear * 0.18, visualMotion);

    vec3 starTint = mix(vec3(1.0), mix(vec3(1.06, 0.86, 0.66), vec3(0.68, 0.88, 1.48), front), visualMotion * 0.42);
    vec3 streakTint = mix(vec3(1.0), vec3(0.78, 0.90, 1.28), front * visualMotion);
    float galaxyBand = 1.0 - smoothstep(0.10, 0.72, abs(dir.y + sin(dir.x * 2.3 + dir.z * 1.7) * 0.12));
    float galaxyDust = galaxyBand * (0.055 + 0.035 * sin(dir.x * 10.0 + dir.y * 4.0 + dir.z * 7.0));
    vec3 nebula = vec3(0.06, 0.10, 0.20) * galaxyDust * (1.0 - visualMotion * 0.45);
    vec3 stars = starMask * starTint * starKeep * 1.38;
    vec3 warp = streak * radialFade * frontBoost * streakTint * visualMotion;
    warp *= smoothstep(0.02, 0.16, visualMotion);

    vec3 back = uMainColor.rgb * 0.08 + vec3(0.007, 0.011, 0.026);
    vec3 finalColor = back + nebula + (stars + warp * 4.6) * uGlow;
    finalColor = mix(vec3(dot(finalColor, vec3(0.3333333))), finalColor, uSaturation);

    if(uDebugMode > 0.5 && uDebugMode < 1.5) {
        finalColor = vec3(rear, side, front);
    } else if(uDebugMode >= 1.5 && uDebugMode < 2.5) {
        finalColor = vec3(starMask);
    } else if(uDebugMode >= 2.5) {
        finalColor = streak * radialFade * visualMotion;
    }

    gl_FragColor = vec4(max(finalColor, vec3(0.0)), 1.0);
}
