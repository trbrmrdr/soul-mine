// Ported from dli/waves (MIT). See ../../LICENSE.dli-waves.txt.
precision highp float;

const float PI = 3.14159265359;
const float G = 9.81;
const float KM = 370.0;

varying vec2 vCoordinates;
uniform sampler2D uPhases;
uniform float uDeltaTime;
uniform float uResolution;
uniform float uSize;

float omega(float k) { return sqrt(G * k * (1.0 + k * k / KM * KM)); }

void main() {
    vec2 coordinates = gl_FragCoord.xy - 0.5;
    float n = coordinates.x < uResolution * 0.5 ? coordinates.x : coordinates.x - uResolution;
    float m = coordinates.y < uResolution * 0.5 ? coordinates.y : coordinates.y - uResolution;
    vec2 waveVector = (2.0 * PI * vec2(n, m)) / uSize;
    float phase = texture2D(uPhases, vCoordinates).r;
    phase = mod(phase + omega(length(waveVector)) * uDeltaTime, 2.0 * PI);
    gl_FragColor = vec4(phase, 0.0, 0.0, 0.0);
}
