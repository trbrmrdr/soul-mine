varying vec2 vUv;
uniform sampler2D tInput;
uniform sampler2D tHigh;
uniform vec2 uInputTexel;
uniform float uStretch;

void main() {
    float dx = uInputTexel.x * 1.5;
    vec3 c0 = texture2D(tInput, vUv + vec2(-dx, 0.0)).rgb;
    vec3 c1 = texture2D(tInput, vUv).rgb;
    vec3 c2 = texture2D(tInput, vUv + vec2(dx, 0.0)).rgb;
    vec3 high = texture2D(tHigh, vUv).rgb;
    vec3 low = c0 * 0.25 + c1 * 0.5 + c2 * 0.25;
    gl_FragColor = vec4(mix(high, low, uStretch), 1.0);
}
