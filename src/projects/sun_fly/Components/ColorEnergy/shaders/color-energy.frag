precision highp float;

varying vec3 vColor;
varying float vAlpha;

void main() {
    vec2 point = gl_PointCoord * 2.0 - 1.0;
    float radiusSq = dot(point, point);
    if (radiusSq > 1.0 || vAlpha <= 0.0001) discard;
    float core = 1.0 - smoothstep(0.0, 0.28, radiusSq);
    float halo = 1.0 - smoothstep(0.2, 1.0, radiusSq);
    float alpha = (core * 0.72 + halo * 0.58) * vAlpha;
    gl_FragColor = vec4(vColor * (0.72 + core * 0.95), alpha);
}

