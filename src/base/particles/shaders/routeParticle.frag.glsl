precision highp float;

varying vec3 vParticleColor;
varying float vParticleAlpha;
varying float vParticleCore;

void main() {
    vec2 centered = gl_PointCoord * 2.0 - 1.0;
    float radiusSq = dot(centered, centered);
    float softMask = 1.0 - smoothstep(0.18, 1.0, radiusSq);
    if (softMask <= 0.001 || vParticleAlpha <= 0.0001) discard;
    float core = 1.0 - smoothstep(0.0, 0.22, radiusSq);
    vec3 color = vParticleColor * mix(0.72, 1.7, core * vParticleCore);
    gl_FragColor = vec4(color, softMask * vParticleAlpha);
}
