varying vec3 vPosition;
varying vec2 vUv;

uniform vec4 uMainColor;
uniform float uTime;
uniform sampler2D iChannel0;

// Interstellar
// Hazel Quantock
// This code is licensed under the CC0 license http://creativecommons.org/publicdomain/zero/1.0/

const float tau = 6.28318530717958647692;

// Gamma correction
#define GAMMA (2.2)

vec3 ToLinear(in vec3 col) {
	// simulate a monitor, converting colour values into light values
    return pow(col, vec3(GAMMA));
}

vec3 ToGamma(in vec3 col) {
	// convert back into colour values, so the correct light will come out of the monitor
    return pow(col, vec3(1.0 / GAMMA));
}

vec4 Noise(in ivec2 x) {
    return texture(iChannel0, (vec2(x) + 0.5) / 256.0, -100.0);
}

vec4 Rand(in int x) {
    vec2 uv;
    uv.x = (float(x) + 0.5) / 256.0;
    uv.y = (floor(uv.x) + 0.5) / 256.0;
    return texture(iChannel0, uv, -100.0);
}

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

void main() {
    vec2 iResolution = vec2(2000., 1000.);
    vec2 fragCoord = iResolution * vUv;

    vec2 p = fragCoord.xy / iResolution.xy - .5;
    if(true) {

        vec3 ray;
        // ray.xy = 2.0 * (fragCoord.xy - iResolution.xy * .5) / iResolution.x;
        ray.xy =  p;
        ray.z = 1.0;

        float offset = uTime * .5;
        float speed2 = (cos(offset) + 1.0) * 2.0;
        float speed = speed2 + .1;
        offset += sin(offset) * .96;
        offset *= 2.0;

        vec3 col = vec3(0);

        vec3 stp = ray / max(abs(ray.x), abs(ray.y));

        vec3 pos = 2.0 * stp + .5;
        for(int i = 0; i < 20; i++) {
            float z = Noise(ivec2(pos.xy)).x;
            z = fract(z - offset);
            float d = 50.0 * z - pos.z;
            float w = pow(max(0.0, 1.0 - 8.0 * length(fract(pos.xy) - .5)), 2.0);
            vec3 c = max(vec3(0), vec3(1.0 - abs(d + speed2 * .5) / speed, 1.0 - abs(d) / speed, 1.0 - abs(d - speed2 * .5) / speed));
            col += 1.5 * (1.0 - z) * c * w;
            pos += stp;
        }

        gl_FragColor = vec4(ToGamma(col), 1.0);

    } else {
        vec3 R = vec3(iResolution, .0);
        vec3 p = (vec3(fragCoord, 0.) - .5 * R) / R.y;
                    // p = vec3(vUv*vec2(2.-1.),.0);
        vec4 fragColor = pow(vec4(f(p)), vec4(1, 2, 3, 0)) * pow(vec4(f(p * 2.5)), vec4(3, 2, 1, 0));
        gl_FragColor = fragColor;
    }
    // gl_FragColor = gl_FragColor * 0.15;
}