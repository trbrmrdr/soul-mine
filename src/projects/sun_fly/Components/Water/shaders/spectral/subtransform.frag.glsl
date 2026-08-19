// Stockham GPU FFT ported from dli/waves (MIT). See ../../LICENSE.dli-waves.txt.
precision highp float;

const float PI = 3.14159265359;
uniform sampler2D uInput;
uniform float uTransformSize;
uniform float uSubtransformSize;
varying vec2 vCoordinates;

vec2 multiplyComplex(vec2 a, vec2 b) {
    return vec2(a.x * b.x - a.y * b.y, a.y * b.x + a.x * b.y);
}

void main() {
#ifdef HORIZONTAL
    float index = vCoordinates.x * uTransformSize - 0.5;
#else
    float index = vCoordinates.y * uTransformSize - 0.5;
#endif
    float evenIndex = floor(index / uSubtransformSize) * (uSubtransformSize * 0.5)
        + mod(index, uSubtransformSize * 0.5);
#ifdef HORIZONTAL
    vec4 even = texture2D(uInput, vec2(evenIndex + 0.5, gl_FragCoord.y) / uTransformSize);
    vec4 odd = texture2D(uInput, vec2(evenIndex + uTransformSize * 0.5 + 0.5, gl_FragCoord.y) / uTransformSize);
#else
    vec4 even = texture2D(uInput, vec2(gl_FragCoord.x, evenIndex + 0.5) / uTransformSize);
    vec4 odd = texture2D(uInput, vec2(gl_FragCoord.x, evenIndex + uTransformSize * 0.5 + 0.5) / uTransformSize);
#endif
    float twiddleArgument = -2.0 * PI * (index / uSubtransformSize);
    vec2 twiddle = vec2(cos(twiddleArgument), sin(twiddleArgument));
    vec2 outputA = even.xy + multiplyComplex(twiddle, odd.xy);
    vec2 outputB = even.zw + multiplyComplex(twiddle, odd.zw);
    gl_FragColor = vec4(outputA, outputB);
}
