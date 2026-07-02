varying vec3 vPosition;
varying vec2 vUv;

uniform vec4 uMainColor;
uniform float uTime;
uniform float uGlow;
uniform float uLineCount;
uniform float uStarDensity;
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

float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float cellStar(vec2 coord, float len, float width, float density) {
    vec2 cellId = floor(coord);
    vec2 local = fract(coord) * 2.0 - 1.0;
    local.x /= max(0.01, len);
    local.y /= max(0.01, width);

    float rnd = hash21(cellId);
    float visibleMask = step(rnd, clamp(density, 0.01, 0.16));
    float core = max(0.0, 1.0 - length(local));
    return visibleMask * core * (0.7 + rnd * 0.8);
}

void main() {
    vec3 dir = normalize(vPosition);
    float ca = cos(uDirectionAngle);
    float sa = sin(uDirectionAngle);
    dir.xz = mat2(ca, -sa, sa, ca) * dir.xz;

    vec2 p = dir.xy / max(0.18, 0.65 + abs(dir.z));
    float angle = fract(atan(p.x, p.y) / TAU + 0.5);
    float radius = max(0.0001, length(p));
    float edgeFade = smoothstep(0.0, 0.08, radius);

    float motion = clamp(uMotionAmount, 0.0, 1.0);
    float motionK = smoothstep(0.001, 0.52, motion);
    float density = mix(0.04, 0.10, clamp(uStarDensity, 0.0, 1.0));
    float lineCount = clamp(uLineCount, 24.0, 2048.0);
    vec2 baseCoord = vec2(pow(radius, 0.04), angle) * lineCount;

    float travel = uTime * max(0.0, uLineSpeed) * mix(2.5, 16.0, motionK);
    float lineLength = mix(0.16, max(0.16, uLineLength), motionK);
    float lineWidth = mix(0.16, max(0.03, uLineWidth) * 0.34, motionK);
    float rgbSpread = max(0.0, uRgbSpread) * motionK;

    vec3 staticLayer = vec3(0.0);
    vec3 movingLayer = vec3(0.0);
    for(int i = 0; i < 3; i++) {
        float channel = float(i) - 1.0;
        vec2 staticCoord = baseCoord - vec2(1.0 + channel * 0.018, 1.0);
        vec2 movingCoord = baseCoord - vec2(1.0 + travel + channel * (0.018 + rgbSpread * 0.18), 1.0);
        staticLayer[i] = cellStar(staticCoord, 0.16, 0.16, density);
        movingLayer[i] = cellStar(movingCoord, lineLength, lineWidth, density);
    }

    float front = smoothstep(-0.15, 0.95, dir.z);
    float rear = smoothstep(0.15, -0.95, dir.z);
    float side = sqrt(max(0.0, 1.0 - dir.z * dir.z));
    vec3 col = staticLayer * mix(1.25, 0.38, motionK);
    col += movingLayer * motionK * (1.2 + side * 1.4 + rear * 0.45);
    col *= min(radius, 1.6) * 2.6 * edgeFade;

    float gray = dot(col, vec3(0.3333333));
    col = mix(vec3(gray), col, uSaturation);

    vec3 back = uMainColor.rgb * 0.08 + vec3(0.010, 0.014, 0.034);
    vec3 finalColor = back + col * max(0.25, uGlow);

    if(uDebugMode > 0.5 && uDebugMode < 1.5) {
        finalColor = vec3(rear, side, front);
    } else if(uDebugMode >= 1.5 && uDebugMode < 2.5) {
        finalColor = staticLayer * edgeFade * 3.0 + back;
    } else if(uDebugMode >= 2.5) {
        finalColor = movingLayer * motionK * edgeFade * 3.0 + back;
    }

    gl_FragColor = vec4(max(finalColor, vec3(0.0)), 1.0);
}
