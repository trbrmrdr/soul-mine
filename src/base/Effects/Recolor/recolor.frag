#include <packing>

varying vec2 vUv;

uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform sampler2D tNormal;
uniform vec2 uResolution;
uniform float uCameraNear;
uniform float uCameraFar;
uniform float uIsPerspective;

uniform vec3 uGradientColors[8];
uniform float uGradientPositions[8];
uniform int uGradientCount;
uniform int uGradientMode;
uniform float uFillOpacity;

uniform int uEdgeSource;
uniform vec3 uEdgeColor;
uniform float uEdgeOpacity;
uniform float uEdgeThreshold;
uniform float uEdgeContrast;

uniform int uDitherType;
uniform float uDitherStrength;

float recolorLuminance(vec3 color) {
    return dot(color, vec3(0.2126, 0.7152, 0.0722));
}

float bayer2Value(vec2 p) {
    float x = mod(p.x, 2.0);
    float y = mod(p.y, 2.0);
    if (y < 0.5) return x < 0.5 ? 0.0 : 2.0;
    return x < 0.5 ? 3.0 : 1.0;
}

float bayer4Value(vec2 p) {
    return 4.0 * bayer2Value(mod(p, 2.0)) + bayer2Value(floor(mod(p, 4.0) / 2.0));
}

float bayer8Value(vec2 p) {
    return 4.0 * bayer4Value(mod(p, 4.0)) + bayer2Value(floor(mod(p, 8.0) / 4.0));
}

float bayer3Value(vec2 p) {
    vec2 q = mod(p, 3.0);
    float index = q.y * 3.0 + q.x;
    if (index < 0.5) return 0.0;
    if (index < 1.5) return 7.0;
    if (index < 2.5) return 3.0;
    if (index < 3.5) return 6.0;
    if (index < 4.5) return 5.0;
    if (index < 5.5) return 2.0;
    if (index < 6.5) return 4.0;
    if (index < 7.5) return 1.0;
    return 8.0;
}

float orderedDither(vec2 pixel) {
    float value = 0.0;
    float range = 16.0;
    if (uDitherType == 0) {
        value = bayer2Value(pixel);
        range = 4.0;
    } else if (uDitherType == 1) {
        value = bayer3Value(pixel);
        range = 9.0;
    } else if (uDitherType == 3) {
        value = bayer8Value(pixel);
        range = 64.0;
    } else {
        value = bayer4Value(pixel);
        range = 16.0;
    }
    return (value / max(range - 1.0, 1.0) - 0.5) * uDitherStrength;
}

vec3 sampleGradient(float value) {
    vec3 result = uGradientColors[0];
    for (int i = 1; i < 8; i++) {
        if (i < uGradientCount) {
            if (uGradientMode == 0) {
                float from = uGradientPositions[i - 1];
                float to = max(uGradientPositions[i], from + 0.00001);
                result = mix(result, uGradientColors[i], clamp((value - from) / (to - from), 0.0, 1.0));
            } else if (value > uGradientPositions[i - 1]) {
                result = uGradientColors[i];
            }
        }
    }
    return result;
}

float viewDistance(float depth) {
    float viewZ = uIsPerspective > 0.5
        ? perspectiveDepthToViewZ(depth, uCameraNear, uCameraFar)
        : orthographicDepthToViewZ(depth, uCameraNear, uCameraFar);
    return max(abs(viewZ), 0.0001);
}

float colorEdge(vec2 uv0, vec2 uv1, vec2 uv2, vec2 uv3) {
    vec3 c0 = texture2D(tDiffuse, uv0).rgb;
    vec3 c1 = texture2D(tDiffuse, uv1).rgb;
    vec3 c2 = texture2D(tDiffuse, uv2).rgb;
    vec3 c3 = texture2D(tDiffuse, uv3).rgb;
    vec3 g1 = c1 - c0;
    vec3 g2 = c3 - c2;
    return sqrt(dot(g1, g1) + dot(g2, g2)) * 2.0;
}

float depthEdge(vec2 uv0, vec2 uv1, vec2 uv2, vec2 uv3) {
    float d0 = viewDistance(texture2D(tDepth, uv0).x);
    float d1 = viewDistance(texture2D(tDepth, uv1).x);
    float d2 = viewDistance(texture2D(tDepth, uv2).x);
    float d3 = viewDistance(texture2D(tDepth, uv3).x);
    float g1 = abs(d1 - d0) / max(min(d1, d0), 0.0001);
    float g2 = abs(d3 - d2) / max(min(d3, d2), 0.0001);
    return length(vec2(g1, g2)) * 2.0;
}

float normalEdge(vec2 uv0, vec2 uv1, vec2 uv2, vec2 uv3) {
    vec3 n0 = texture2D(tNormal, uv0).rgb * 2.0 - 1.0;
    vec3 n1 = texture2D(tNormal, uv1).rgb * 2.0 - 1.0;
    vec3 n2 = texture2D(tNormal, uv2).rgb * 2.0 - 1.0;
    vec3 n3 = texture2D(tNormal, uv3).rgb * 2.0 - 1.0;
    vec3 g1 = n1 - n0;
    vec3 g2 = n3 - n2;
    return sqrt(dot(g1, g1) + dot(g2, g2));
}

void main() {
    vec2 texel = 1.0 / max(uResolution, vec2(1.0));
    vec2 uv0 = vUv;
    vec2 uv1 = min(vUv + texel, vec2(1.0));
    vec2 uv2 = vec2(uv1.x, uv0.y);
    vec2 uv3 = vec2(uv0.x, uv1.y);

    vec4 source = texture2D(tDiffuse, vUv);
    float lum = recolorLuminance(source.rgb) + orderedDither(gl_FragCoord.xy);
    vec3 recolored = sampleGradient(lum);
    vec3 base = mix(source.rgb, recolored, uFillOpacity);

    float signal = colorEdge(uv0, uv1, uv2, uv3);
    if (uEdgeSource == 1) signal = depthEdge(uv0, uv1, uv2, uv3);
    if (uEdgeSource == 2) signal = normalEdge(uv0, uv1, uv2, uv3);
    float edgeWidth = max(0.002, 1.002 - uEdgeContrast);
    float edge = smoothstep(uEdgeThreshold, uEdgeThreshold + edgeWidth, signal);
    vec3 result = mix(base, uEdgeColor, edge * uEdgeOpacity);

    gl_FragColor = vec4(result, source.a);
}
