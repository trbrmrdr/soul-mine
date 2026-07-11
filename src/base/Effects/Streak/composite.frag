varying vec2 vUv;
uniform sampler2D tSource;
uniform sampler2D tStreak;
uniform vec2 uStreakTexel;
uniform float uIntensity;
uniform vec3 uTint;

void main() {
    vec4 source = texture2D(tSource, vUv);
    float dx = uStreakTexel.x * 1.5;
    vec3 c0 = texture2D(tStreak, vUv + vec2(-dx, 0.0)).rgb;
    vec3 c1 = texture2D(tStreak, vUv).rgb;
    vec3 c2 = texture2D(tStreak, vUv + vec2(dx, 0.0)).rgb;
    vec3 streak = (c0 * 0.25 + c1 * 0.5 + c2 * 0.25) * uTint * uIntensity * 5.0;
    gl_FragColor = vec4(source.rgb + streak, source.a);
}
