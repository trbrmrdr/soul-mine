varying vec3 vPosition;
varying vec2 vUv;

uniform vec4 uMainColor;
uniform float uTime;
uniform float uGlow;
uniform float uLineCount;
uniform float uSaturation;
uniform float uLineSpeed;
uniform float uLineLength;
uniform float uLineWidth;
uniform float uDirectionAngle;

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
    vec2 cell = uv * 2. - 1.;
    cell.x /= max(0.01, uLineLength);
    cell.y /= max(0.01, uLineWidth);
    return (1. - length(cell)) * step(fract(sin(c.x + c.y * 1e2) * 1e3), .04);
}

void main() {
    vec2 iResolution = vec2(2000., 1000.);
    vec2 fragCoord = iResolution * vUv;
    vec3 dir = normalize(vPosition);
    float ca = cos(uDirectionAngle);
    float sa = sin(uDirectionAngle);
    dir.xz = mat2(ca, -sa, sa, ca) * dir.xz;
    vec2 p = dir.xy / max(0.18, 0.65 + abs(dir.z));
    float a = fract(atan(p.x, p.y) / 6.2832);
    float d = max(0.0001, length(p));
    float edgeFade = smoothstep(0.0, 0.12, d);

    if(true) {
        float z = uTime * uLineSpeed / 8.;
        vec3 col = vec3(0.);
        float lineCount = max(8., uLineCount);

        for(int i = 0; i < 3; i++) {
            z += 0.02;
            vec2 coord = vec2(pow(d, .04), a) * lineCount;
            vec2 delta = vec2(1. + z * 20., 1.);
            float c = Cell(coord -= delta);
                        // c += Cell(coord-=delta);
            col[i] = c * min(d, 1.6) * 3.;
        }

        float gray = dot(col, vec3(0.3333333));
        col = mix(vec3(gray), col, uSaturation);
        col *= edgeFade;

        vec3 back = uMainColor.rgb * 0.12;
        vec3 finalColor = back + col * uGlow;
        gl_FragColor = vec4(finalColor, 1.);

                    // gl_FragColor = vec4(uMainColor.rgb+col,1);
                    // gl_FragColor = vec4(vec3(length(col)-1.,1);

    } else {
        vec3 R = vec3(iResolution, .0);
        vec3 p = (vec3(fragCoord, 0.) - .5 * R) / R.y;
                    // p = vec3(vUv*vec2(2.-1.),.0);
        vec4 fragColor = pow(vec4(f(p)), vec4(1, 2, 3, 0)) * pow(vec4(f(p * 2.5)), vec4(3, 2, 1, 0));
        gl_FragColor = fragColor;
    }
    gl_FragColor.rgb = max(gl_FragColor.rgb, vec3(0.0));
}
