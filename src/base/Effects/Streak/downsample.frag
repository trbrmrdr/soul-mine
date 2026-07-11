varying vec2 vUv;
uniform sampler2D tInput;
uniform vec2 uInputTexel;

void main() {
    float dx = uInputTexel.x;
    vec3 c0 = texture2D(tInput, vUv + vec2(-5.0 * dx, 0.0)).rgb;
    vec3 c1 = texture2D(tInput, vUv + vec2(-3.0 * dx, 0.0)).rgb;
    vec3 c2 = texture2D(tInput, vUv + vec2(-1.0 * dx, 0.0)).rgb;
    vec3 c3 = texture2D(tInput, vUv + vec2( 1.0 * dx, 0.0)).rgb;
    vec3 c4 = texture2D(tInput, vUv + vec2( 3.0 * dx, 0.0)).rgb;
    vec3 c5 = texture2D(tInput, vUv + vec2( 5.0 * dx, 0.0)).rgb;
    gl_FragColor = vec4((c0 + c1 * 2.0 + c2 * 3.0 + c3 * 3.0 + c4 * 2.0 + c5) / 12.0, 1.0);
}
