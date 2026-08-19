precision highp float;
// Roses VAT fragment shader — цветовая часть vatMaterial.ts из False Earth
// (Ming-Jyun Hung, MIT — LICENSE.momentchan-false-earth.txt): лепесток из
// текстуры × outline × шум с hue/value-сдвигом по seed, стебель/лист — шум между
// двумя зелёными, normal map через TBN, затухание к концу жизни; освещение — наш
// half-lambert + просвечивание, emissive — fresnel + бегущая волна (как в оригинале).
uniform highp vec3 cameraPosition;
uniform highp float uRoseTime;
uniform vec3 uRoseLightDir;
uniform vec3 uRoseLightColor;
uniform vec3 uRoseGlowColor;
uniform float uRoseDiffuse;
uniform float uRoseBacklight;
uniform float uRoseRimGlow;
uniform float uRoseRimPower;
uniform float uRoseGlowWave;

uniform sampler2D uVatPetalDiffuse;
uniform sampler2D uVatPetalNormal;
uniform sampler2D uVatOutline;
uniform float uVatNormalScale;
uniform vec3 uVatGreen;
uniform vec3 uVatGreen2;
uniform vec2 uVatNoiseScale;
uniform float uVatHueShift;
uniform float uVatHueRandomness;
uniform float uVatValueRandomness;
uniform float uVatEmissive;

varying vec3 vNormalW;
varying vec3 vTangentW;
varying highp vec3 vWorldPos;
varying vec2 vUv;
varying float vPart;
varying float vSeed;
varying float vProgress;

vec3 vatRgb2Hsv(vec3 c) {
    vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
    vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
    vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
    float d = q.x - min(q.w, q.y);
    float e = 1.0e-10;
    return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}

vec3 vatHsv2Rgb(vec3 c) {
    vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
    vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
    return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}

vec3 vatShiftHsv(vec3 color, vec3 shift) {
    vec3 hsv = vatRgb2Hsv(color);
    hsv.x = fract(hsv.x + shift.x);
    hsv.y = clamp(hsv.y + shift.y, 0.0, 1.0);
    hsv.z = clamp(hsv.z + shift.z, 0.0, 1.0);
    return vatHsv2Rgb(hsv);
}

vec3 vatScreen(vec3 base, vec3 layer) {
    vec3 safeBase = clamp(base, vec3(0.0), vec3(1.0));
    vec3 safeLayer = clamp(layer, vec3(0.0), vec3(1.0));
    return vec3(1.0) - (vec3(1.0) - safeBase) * (vec3(1.0) - safeLayer);
}

float vatRemap(float value, float fromA, float fromB, float toA, float toB) {
    return clamp(toA + (value - fromA) * (toB - toA) / max(0.0001, fromB - fromA), min(toA, toB), max(toA, toB));
}

void main() {
    bool isPetal = abs(vPart - 0.7) < 0.05;
    bool isStem = abs(vPart) < 0.05;
    bool isLeaf = abs(vPart - 1.0) < 0.05;

    vec2 uvCord = vec2((vUv.x - 0.5) * 0.8 + 0.5, vUv.y);
    vec3 viewDir = normalize(cameraPosition - vWorldPos);

    // ---- цвет ----
    vec2 ns = isPetal ? vec2(5.0, 5.0) : uVatNoiseScale;
    vec2 nr = isPetal ? vec2(0.5, 1.0) : vec2(0.0, 1.0);
    float n = vatRemap(snoise(vUv * ns), -1.0, 1.0, nr.x, nr.y);
    vec3 stemColor = mix(uVatGreen, uVatGreen2, n);

    vec3 petalCol = texture2D(uVatPetalDiffuse, uvCord).rgb;
    float seed2 = fract(vSeed * 87.65);
    float hueShift = seed2 * (uVatHueRandomness + smoothstep(0.6, 1.0, vProgress) * 0.03) + uVatHueShift;
    float valueShift = fract(seed2 * 25.0) * uVatValueRandomness;
    petalCol = vatShiftHsv(petalCol, vec3(hueShift, 0.0, valueShift));
    vec3 darker = vatShiftHsv(petalCol, vec3(0.0, 0.0, -0.1));
    vec3 outline = texture2D(uVatOutline, vUv).rgb;
    petalCol = mix(darker, petalCol, outline);
    petalCol *= n;

    vec3 base = isPetal ? petalCol : ((isStem || isLeaf) ? stemColor : mix(petalCol, stemColor, 0.5));

    // ---- нормаль: TBN + normal map (лепестки), двусторонняя к камере ----
    vec3 nW = normalize(vNormalW);
    vec3 tW = normalize(vTangentW - nW * dot(nW, vTangentW));
    vec3 bW = normalize(cross(tW, nW));
    vec3 mapN = texture2D(uVatPetalNormal, uvCord).rgb * 2.0 - 1.0;
    mapN.xy *= uVatNormalScale;
    vec3 normal = normalize(mat3(tW, bW, nW) * normalize(mapN));
    if(!isPetal) normal = nW;
    if(dot(normal, viewDir) < 0.0) normal = -normal;

    // ---- свет: half-lambert + просвечивание ----
    vec3 lightDir = normalize(uRoseLightDir);
    float ndl = dot(normal, lightDir);
    float ndv = clamp(dot(normal, viewDir), 0.0, 1.0);
    float halfLambert = clamp(ndl * 0.5 + 0.5, 0.0, 1.0);
    vec3 color = clamp(base * mix(1.0, 0.4 + 0.8 * halfLambert, clamp(uRoseDiffuse, 0.0, 1.0)), 0.0, 1.0);
    float backNdl = clamp(dot(-normal, lightDir), 0.0, 1.0);
    float grazing = smoothstep(0.0, 0.6, 1.0 - ndv);
    float backlight = backNdl * grazing * uRoseBacklight * (isPetal ? 1.0 : 0.3);
    float baseMax = max(base.r, max(base.g, base.b));
    vec3 baseTint = baseMax > 0.001 ? base / baseMax : vec3(1.0);
    color = vatScreen(color, clamp(uRoseLightColor * baseTint * backlight, 0.0, 1.0));

    // ---- emissive: fresnel + бегущая волна (оригинал: pow(1-|n·v|, p)·i + wave) ----
    float fresnel = pow(1.0 - ndv, max(0.5, uRoseRimPower)) * uRoseRimGlow;
    float u = isPetal ? vUv.y : vUv.x;
    float animSpeed = mix(-0.2, -0.7, fract(vSeed * 35.8));
    float tt = (uRoseTime + vSeed * 123.0) * animSpeed;
    float wave = smoothstep(0.3, 0.0, abs(u - mix(-0.2, 1.2, fract(tt)))) * uRoseGlowWave;
    vec3 glow = clamp(uRoseGlowColor * (fresnel + wave) * uVatEmissive, 0.0, 1.0);
    color = vatScreen(color, glow);

    // Затухание к концу жизни, как в оригинале.
    color *= smoothstep(0.95, 0.8, vProgress);
    gl_FragColor = vec4(color, 1.0);
}
