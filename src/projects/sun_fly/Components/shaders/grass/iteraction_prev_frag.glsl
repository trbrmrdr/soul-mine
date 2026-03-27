
varying vec2 vUv;

uniform sampler2D uTexture;
uniform float uOpacity;
uniform float uOpenTime;
uniform float uCloseTime;

float phaseProgress(float age, float duration) {
    if (duration <= 0.00001) {
        return 1.0;
    }
    return saturate01(age / duration);
}

vec2 decodeDir(vec2 encoded) {
    return encoded * 2.0 - 1.0;
}

void main() {
    vec4 data = texture2D(uTexture, vUv);
    vec2 dir = decodeDir(data.xy);
    float strength = clamp(data.z, 0.0, 1.0);
    float recent = clamp(data.w, 0.0, 1.0);
    float bend = strength;
    float trail = strength;

    vec3 base = vec3(0.03, 0.04, 0.06);
    vec3 openColor = vec3(0.12, 0.92, 1.0);
    vec3 closeColor = vec3(1.0, 0.52, 0.12);
    vec3 peakColor = vec3(1.0, 0.95, 0.58);
    vec3 dirTint = 0.5 + 0.5 * vec3(dir.x, 0.0, dir.y);

    vec3 color = mix(base, mix(closeColor, openColor, recent), max(0.2, trail));
    color = mix(color, peakColor, bend * 0.8);
    color += dirTint * max(0.18, trail) * 0.45;

    float alpha = max(trail, bend) * uOpacity;
    if (alpha <= 0.001) {
        discard;
    }

    gl_FragColor = vec4(color, alpha);
}
