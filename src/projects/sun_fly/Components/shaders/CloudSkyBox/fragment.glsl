varying vec2 vUv;
varying vec3 vPosition;

uniform vec4 uMainColor;
uniform vec4 uCloudColorA;
uniform vec4 uCloudColorB;

uniform float uTime;
uniform float uOpacity;
uniform float uBrightness;
uniform float uCoverage;
uniform float uSoftness;
uniform float uScale;
uniform float uSpeed;
uniform float uSunElevation;
uniform float uSunAzimuth;
uniform float uSunGlow;

uniform sampler2D iChannel0;

float texNoise(vec2 p) {
    return texture2D(iChannel0, fract((p + 0.5) / 256.0)).x;
}

float noise2(vec2 p) {
    vec2 ip = floor(p);
    vec2 fp = fract(p);
    fp = fp * fp * (3.0 - 2.0 * fp);

    float a = texNoise(ip);
    float b = texNoise(ip + vec2(1.0, 0.0));
    float c = texNoise(ip + vec2(0.0, 1.0));
    float d = texNoise(ip + vec2(1.0, 1.0));
    float x1 = mix(a, b, fp.x);
    float x2 = mix(c, d, fp.x);
    return mix(x1, x2, fp.y);
}

float fbm(vec2 p) {
    float value = 0.0;
    float amp = 0.55;

    for (int i = 0; i < 4; i++) {
        value += noise2(p) * amp;
        p = p * 2.15 + vec2(37.2, 19.4);
        amp *= 0.5;
    }

    return value;
}

vec3 skyBackground(vec3 rd, vec3 sunDir) {
    float sunDot = clamp(dot(rd, sunDir), 0.0, 1.0);
    float up = clamp(rd.y * 0.5 + 0.5, 0.0, 1.0);

    vec3 base = mix(vec3(0.10, 0.14, 0.24), vec3(0.45, 0.66, 0.92), up);
    base = mix(base, vec3(0.82, 0.58, 0.40), pow(sunDot, 3.0) * 0.28);
    base = mix(base, uMainColor.rgb * 0.35 + base, 0.65);
    base += vec3(1.0, 0.95, 0.88) * exp2(sunDot * 160.0 - 160.0) * (1.1 * uSunGlow);
    base += vec3(1.0, 0.72, 0.25) * exp2(sunDot * 36.0 - 36.0) * (0.40 * uSunGlow);

    return base;
}

void main() {
    vec3 rd = normalize(vPosition);
    vec3 sunDir = normalize(vec3(
        cos(uSunAzimuth) * cos(uSunElevation),
        sin(uSunElevation),
        sin(uSunAzimuth) * cos(uSunElevation)
    ));

    vec3 col = skyBackground(rd, sunDir);

    // Для первого этапа облака работают как дешёвый sky-dome эффект:
    // без raymarch, только проекция направления взгляда в UV домен купола.
    float horizonFade = smoothstep(-0.08, 0.25, rd.y);
    vec2 domeUv = rd.xz / max(0.18, rd.y + 0.35);
    domeUv *= max(0.05, uScale);
    domeUv += vec2(uTime * uSpeed, uTime * uSpeed * 0.3);

    float shapeA = fbm(domeUv);
    float shapeB = fbm(domeUv * 1.9 + vec2(8.3, -3.7));
    float cloudShape = shapeA * 0.72 + shapeB * 0.28;
    float cloudMask = smoothstep(uCoverage - uSoftness, uCoverage + uSoftness, cloudShape);
    cloudMask *= horizonFade;

    float sunDot = clamp(dot(rd, sunDir), 0.0, 1.0);
    float lightMix = clamp(0.25 + sunDot * 0.75, 0.0, 1.0);
    vec3 cloudCol = mix(uCloudColorB.rgb, uCloudColorA.rgb, lightMix);
    cloudCol += vec3(1.0, 0.88, 0.66) * pow(sunDot, 6.0) * cloudMask * 0.18 * uSunGlow;

    col = mix(col, cloudCol * uBrightness, cloudMask * uOpacity);
    col = clamp(col, 0.0, 1.0);
    col = col * 0.6 + 0.4 * col * col * (3.0 - 2.0 * col);

    gl_FragColor = vec4(col, 1.0);
}
