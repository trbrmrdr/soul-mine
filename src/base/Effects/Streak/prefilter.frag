varying vec2 vUv;
uniform sampler2D tSource;
uniform vec2 uSourceTexel;
uniform float uThreshold;

void main() {
    vec3 c0 = texture2D(tSource, vUv - vec2(0.0, uSourceTexel.y * 0.5)).rgb;
    vec3 c1 = texture2D(tSource, vUv + vec2(0.0, uSourceTexel.y * 0.5)).rgb;
    vec3 color = (c0 + c1) * 0.5;
    float brightness = max(color.r, max(color.g, color.b));
    color *= max(0.0, brightness - uThreshold) / max(brightness, 0.00001);
    gl_FragColor = vec4(color, 1.0);
}
