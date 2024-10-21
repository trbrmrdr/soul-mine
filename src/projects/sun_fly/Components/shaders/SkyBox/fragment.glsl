varying vec3 vPosition;
varying vec2 vUv;

uniform vec4 uMainColor;
uniform float uTime;

            // 383 left with removed define
float f(vec3 p) {
    float a, l, t, i;

    for(; ++i < 32.;) {
        float m = dot(p, p);
        p = abs(p) / m + .4 * vec2(cos(uTime / 4.), sin(uTime / 4.)).xxy - .5;

        float w = exp(-.2 * i);
        a += w * exp(-9.5 * pow(abs(m - l), 2.3));
        t += w, l = m;
    }

    return max(0., 5. * a / t - .7);
}

float Cell(vec2 c) {
    vec2 uv = fract(c);
    c -= uv;
    return (1. - length(uv * 2. - 1.)) * step(fract(sin(c.x + c.y * 1e2) * 1e3), .04);
}

void main() {
    vec2 iResolution = vec2(2000., 1000.);
    vec2 fragCoord = iResolution * vUv;

    if(true) {
        vec2 p = fragCoord.xy / iResolution.xy - .5;
        float a = fract(atan(p.x, p.y) / 6.2832);
        float d = length(p);
        float z = uTime / 8.;
        vec3 col;

        for(int i = 0; i < 3; i++) {
            z += 0.02;
            vec2 coord = vec2(pow(d, .04), a) * 256.;
            vec2 delta = vec2(1. + z * 20., 1.);
            float c = Cell(coord -= delta);
                        // c += Cell(coord-=delta);
            col[i] = c * d * 3.;
        }

        vec4 mixs = uMainColor - vec4(col, 1);
        mixs = max(vec4(0.), mixs);
        mixs = min(vec4(1.), mixs);
                    // mixs = vec4(0.);
        gl_FragColor = mix(vec4(col, 1), uMainColor, mixs);

                    // gl_FragColor = vec4(uMainColor.rgb+col,1);
                    // gl_FragColor = vec4(vec3(length(col)-1.,1);

    } else {
        vec3 R = vec3(iResolution, .0);
        vec3 p = (vec3(fragCoord, 0.) - .5 * R) / R.y;
                    // p = vec3(vUv*vec2(2.-1.),.0);
        vec4 fragColor = pow(vec4(f(p)), vec4(1, 2, 3, 0)) * pow(vec4(f(p * 2.5)), vec4(3, 2, 1, 0));
        gl_FragColor = fragColor;
    }
    gl_FragColor = gl_FragColor * 0.15;
}