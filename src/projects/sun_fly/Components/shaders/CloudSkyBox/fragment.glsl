varying vec2 vUv;
varying vec3 vPosition;

uniform vec4 uMainColor;
uniform vec4 uCloudColorA;
uniform vec4 uCloudColorB;

uniform float uTime;
uniform float uSkyAlpha;
uniform float uOpacity;
uniform float uSunAlpha;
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

vec3 skyBackgroundBase(vec3 rd, vec3 sunDir) {
    float sunDot = clamp(dot(rd, sunDir), 0.0, 1.0);
    float up = clamp(rd.y * 0.5 + 0.5, 0.0, 1.0);

    vec3 base = mix(vec3(0.10, 0.14, 0.24), vec3(0.45, 0.66, 0.92), up);
    base = mix(base, vec3(0.82, 0.58, 0.40), pow(sunDot, 3.0) * 0.28);
    base = mix(base, uMainColor.rgb * 0.35 + base, 0.65);
    return base;
}

void main() {
    vec3 rd = normalize(vPosition);
    vec3 sunDir = normalize(vec3(
        cos(uSunAzimuth) * cos(uSunElevation),
        sin(uSunElevation),
        sin(uSunAzimuth) * cos(uSunElevation)
    ));

    vec3 skyBase = skyBackgroundBase(rd, sunDir);
    float skyAlpha = clamp(uSkyAlpha, 0.0, 1.0);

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
    float cloudAlpha = clamp(cloudMask * uOpacity, 0.0, 1.0);

    // Солнце собираем отдельно от фона неба, чтобы его можно было оставить
    // видимым даже при полностью прозрачном sky background.
    float sunCore = exp2(sunDot * 160.0 - 160.0) * (1.1 * uSunGlow);
    float sunHalo = exp2(sunDot * 36.0 - 36.0) * (0.40 * uSunGlow);
    vec3 sunCol = vec3(1.0, 0.95, 0.88) * sunCore;
    sunCol += vec3(1.0, 0.72, 0.25) * sunHalo;

    float sunMask = clamp(pow(sunDot, 64.0) + pow(sunDot, 12.0) * 0.65, 0.0, 1.0);
    float sunAlpha = clamp(sunMask * uSunAlpha, 0.0, 1.0);

    float outAlpha = 1.0 - (1.0 - skyAlpha) * (1.0 - cloudAlpha) * (1.0 - sunAlpha);
    vec3 outColor = vec3(0.0);

    if (outAlpha > 0.000001) {
        vec3 accum = skyBase * skyAlpha;
        accum += cloudCol * uBrightness * cloudAlpha;
        accum += sunCol * sunAlpha;
        outColor = accum / outAlpha;
    }

    outColor = clamp(outColor, 0.0, 1.0);
    outColor = outColor * 0.6 + 0.4 * outColor * outColor * (3.0 - 2.0 * outColor);

    gl_FragColor = vec4(outColor, outAlpha);
}
