uniform sampler2D uMask;

varying vec3 vColor;
varying float vAlpha;

void main() {
    float maskStrength = texture2D(uMask, gl_PointCoord).r;

                            //  gl_FragColor = vec4(0.25, 0.17, 1.0, maskStrength * vAlpha);
    gl_FragColor = vec4(vColor, maskStrength * vAlpha);

}