// Ported from dli/waves (MIT). See ../../LICENSE.dli-waves.txt.
precision highp float;

const float PI = 3.14159265359;
varying vec2 vCoordinates;
uniform float uSize;
uniform float uResolution;
uniform sampler2D uPhases;
uniform sampler2D uInitialSpectrum;
uniform float uChoppiness;

vec2 multiplyComplex(vec2 a, vec2 b) {
    return vec2(a.x * b.x - a.y * b.y, a.y * b.x + a.x * b.y);
}
vec2 multiplyByI(vec2 z) { return vec2(-z.y, z.x); }

void main() {
    vec2 coordinates = gl_FragCoord.xy - 0.5;
    float n = coordinates.x < uResolution * 0.5 ? coordinates.x : coordinates.x - uResolution;
    float m = coordinates.y < uResolution * 0.5 ? coordinates.y : coordinates.y - uResolution;
    vec2 waveVector = (2.0 * PI * vec2(n, m)) / uSize;
    float waveLength = length(waveVector);
    if(waveLength < 0.000001) {
        gl_FragColor = vec4(0.0);
        return;
    }

    float phase = texture2D(uPhases, vCoordinates).r;
    vec2 phaseVector = vec2(cos(phase), sin(phase));
    vec2 h0 = texture2D(uInitialSpectrum, vCoordinates).rg;
    vec2 h0Star = texture2D(uInitialSpectrum, 1.0 - vCoordinates + 1.0 / uResolution).rg;
    h0Star.y *= -1.0;
    vec2 h = multiplyComplex(h0, phaseVector)
        + multiplyComplex(h0Star, vec2(phaseVector.x, -phaseVector.y));
    vec2 hX = -multiplyByI(h * (waveVector.x / waveLength)) * uChoppiness;
    vec2 hZ = -multiplyByI(h * (waveVector.y / waveLength)) * uChoppiness;
    gl_FragColor = vec4(hX + multiplyByI(h), hZ);
}
