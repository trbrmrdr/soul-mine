varying vec3 vPosition;
varying vec2 vUv;

uniform vec4 uMainColor;
uniform float uTime;
uniform float uGlow;
uniform float uLineCount;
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

float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}

float starLayer(vec3 dir, float scale, float threshold, float size, float seed) {
    vec3 p = dir * scale + seed;
    vec3 cell = floor(p);
    vec3 local = fract(p) - 0.5;
    float rnd = hash13(cell + seed);
    float starMask = step(threshold, rnd);
    float core = smoothstep(size, 0.0, length(local));
    float twinkle = 0.88 + 0.12 * sin(uTime * (0.18 + rnd * 0.7) + rnd * TAU);
    return starMask * core * twinkle;
}

float streakCell(vec2 c, float lengthMul, float widthMul) {
    vec2 cell = floor(c);
    vec2 local = fract(c) * 2.0 - 1.0;
    float rnd = hash12(cell);
    float lane = step(0.965, rnd);
    local.x /= max(0.02, lengthMul);
    local.y /= max(0.015, widthMul);
    return lane * smoothstep(1.0, 0.0, length(local));
}

void main() {
    vec3 dir = normalize(vPosition);
    float ca = cos(uDirectionAngle);
    float sa = sin(uDirectionAngle);
    dir.xz = mat2(ca, -sa, sa, ca) * dir.xz;

    float motion = clamp(uMotionAmount, 0.0, 1.0);
    float front = smoothstep(-0.10, 0.92, dir.z);
    float rear = smoothstep(0.10, -0.92, dir.z);
    float side = 1.0 - max(front, rear) * 0.72;

    float starsA = starLayer(dir, max(18.0, uLineCount * 0.42), 0.958, mix(0.150, 0.092, motion), 3.7);
    float starsB = starLayer(dir, max(34.0, uLineCount * 0.78), 0.978, mix(0.110, 0.064, motion), 19.1);
    float starsC = starLayer(dir, max(58.0, uLineCount * 1.18), 0.990, mix(0.076, 0.048, motion), 41.4);
    float starMask = starsA * 0.78 + starsB * 0.84 + starsC * 0.62;

    float depth = max(0.095, 1.12 - dir.z);
    vec2 tunnel = dir.xy / depth;
    float radius = max(0.0001, length(tunnel));
    float angle = atan(tunnel.y, tunnel.x) / TAU;
    float laneCount = max(10.0, uLineCount * 0.34);
    float flow = uTime * uLineSpeed * mix(0.0, 3.15, motion);
    float lengthMul = mix(0.10, max(0.12, uLineLength * 1.35), motion);
    float widthMul = max(0.018, uLineWidth * mix(0.028, 0.052, motion));

    vec3 streak = vec3(0.0);
    for(int i = 0; i < 3; i++) {
        float channel = float(i) - 1.0;
        float chroma = channel * max(0.0, uRgbSpread);
        vec2 c = vec2(
            pow(radius, 0.34) * laneCount - flow * (1.0 + chroma * 0.08) + chroma * 1.25,
            angle * laneCount * 0.52 + sin(radius * 1.7 + chroma) * 0.16
        );
        float source = starLayer(normalize(vec3(tunnel * 0.32, mix(0.55, 1.0, front))), max(20.0, uLineCount * 0.46), 0.955, 0.18, 75.2 + float(i) * 3.1);
        streak[i] = streakCell(c, lengthMul, widthMul) * (0.55 + source * 1.45);
    }

    float radialFade = smoothstep(0.012, 0.28, radius);
    float frontBoost = mix(0.42, 1.36, front);
    float starKeep = mix(1.0, 0.24 + side * 0.16 + rear * 0.10, smoothstep(0.04, 0.92, motion));
    float rearTrail = rear * motion * 0.72;

    vec3 starTint = mix(vec3(1.0), mix(vec3(1.15, 0.78, 0.44), vec3(0.58, 0.82, 1.70), front), motion * 0.55);
    vec3 streakTint = mix(vec3(1.0), vec3(0.56, 0.78, 1.75), front * motion);
    vec3 rearTint = vec3(1.55, 0.48, 0.16) * rearTrail;
    float galaxyBand = 1.0 - smoothstep(0.10, 0.72, abs(dir.y + sin(dir.x * 2.3 + dir.z * 1.7) * 0.12));
    float galaxyDust = galaxyBand * (0.055 + 0.035 * sin(dir.x * 10.0 + dir.y * 4.0 + dir.z * 7.0));
    vec3 nebula = vec3(0.06, 0.10, 0.20) * galaxyDust * (1.0 - motion * 0.45);
    vec3 stars = starMask * starTint * starKeep * 1.38;
    vec3 warp = streak * radialFade * frontBoost * streakTint * motion;
    warp += streak.rrr * rearTint;
    warp *= smoothstep(0.02, 0.18, motion);

    vec3 back = uMainColor.rgb * 0.08 + vec3(0.007, 0.011, 0.026);
    vec3 finalColor = back + nebula + (stars + warp * 1.55) * uGlow;
    finalColor = mix(vec3(dot(finalColor, vec3(0.3333333))), finalColor, uSaturation);

    if(uDebugMode > 0.5 && uDebugMode < 1.5) {
        finalColor = vec3(rear, side, front);
    } else if(uDebugMode >= 1.5 && uDebugMode < 2.5) {
        finalColor = vec3(starMask);
    } else if(uDebugMode >= 2.5) {
        finalColor = streak * radialFade;
    }

    gl_FragColor = vec4(max(finalColor, vec3(0.0)), 1.0);
}
