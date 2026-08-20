// Water fragment shader. Два режима шейдинга:
//  ocean   — рецепт примера dli/waves (Resources/waves-master, MIT): непрозрачная
//            вода, fresnel = 0.02+0.98·(1−N·V)^p, sky = fresnel·skyHDR,
//            water = (1−fresnel)·oceanColor·skyHDR·diffuse(N·sun), tone-map
//            1−exp(−c·exposure);
//  shallow — прозрачная вода по глубине (shallow/deep/absorption/opacity).
// Общее: нормаль из dli/waves normal map (Gerstner + micro fallback) + следа,
// гребней/следа, уход к горизонту вдали, мягкий берег по глубине
// (уровень − рельеф из той же height texture, WATER_SHORE_PER_FRAGMENT).
// Surface — один проход; spectral backend готовит shared textures до main render.
uniform vec3 cameraPosition;

uniform float uGroundHeightMaskEnabled;
uniform float uGroundHeightMaskMode;
uniform float uGroundHeightMaskMin;
uniform float uGroundHeightMaskMax;
uniform float uGroundHeightMaskInvert;
uniform float uGroundHeightMaskStrength;
uniform float uGroundHeightMaskCutoff;
uniform float uGroundHeightMaskSoftness;

// (ocean flag, exposure, world-sky flag, sky_intensity)
uniform vec4 uWaterOceanMode;
uniform vec3 uWaterOcean;
uniform vec3 uWaterSkyHdr;
// Прибавка к мягкому берегу на единицу дистанции: против z-fighting вдали.
uniform float uWaterDepthBias;

uniform vec3 uWaterShallow;
uniform vec3 uWaterDeep;
uniform float uWaterAbsorption;
uniform float uWaterOpacity;
uniform float uWaterShoreFade;
uniform vec3 uWaterZenith;
uniform vec3 uWaterHorizon;
// (power, strength, alpha, 0)
uniform vec4 uWaterFresnel;
uniform vec3 uWaterSunDir;
uniform vec3 uWaterSunColor;
// (power, strength, 0, 0)
uniform vec2 uWaterSun;
uniform vec3 uWaterFoamColor;
// (enabled, shore depth, crest, intensity)
uniform vec4 uWaterFoam;
uniform float uWaterWakeFoam;
// (strength, k, speed, 0)
uniform vec4 uWaterMicro;
uniform vec2 uWaterMicroFade;
uniform vec2 uWaterFarFade;
uniform float uWaterFarMix;

varying vec3 vWorldPos;
varying vec2 vFieldPos;
varying vec2 vCoverageFieldPos;
varying float vGroundY;
varying float vWaveFade;
varying float vCrest;
varying float vPresence;
varying vec2 vSpectralUv;

float waterGroundCoverage(float height) {
    if(uGroundHeightMaskEnabled < 0.5) return 1.0;
    float heightMax = max(uGroundHeightMaskMin + 0.0001, uGroundHeightMaskMax);
    float source = smoothstep(uGroundHeightMaskMin, heightMax, height);
    if(uGroundHeightMaskInvert > 0.5) source = 1.0 - source;
    float softness = max(0.001, uGroundHeightMaskSoftness);
    float shaped = smoothstep(
        uGroundHeightMaskCutoff - softness,
        uGroundHeightMaskCutoff + softness,
        source
    );
    float mask = mix(1.0, shaped, clamp(uGroundHeightMaskStrength, 0.0, 1.0));
    return uGroundHeightMaskMode < 0.5 ? step(0.5, mask) : mask;
}

// Стабильное world-space alpha coverage: сохраняет depthWrite и не зависит от
// development/player camera. Квантизация использует недеформированное field XZ,
// поэтому Gerstner не заставляет рисунок мерцать или плавать.
float waterCoverageNoise(vec2 fieldPos) {
    vec2 cell = floor(fieldPos * 64.0);
    return fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
}

// Три направленные микроволны только в нормали: дешёвая рябь без текстур.
vec2 waterMicroSlope(vec2 p, float time, float strength) {
    if(strength <= 0.0001) return vec2(0.0);
    float k = uWaterMicro.y;
    float w = uWaterMicro.z * k;
    vec2 d0 = vec2(0.94, 0.34);
    vec2 d1 = vec2(-0.39, 0.92);
    vec2 d2 = vec2(0.71, -0.70);
    float s = 0.18 * strength;
    vec2 slope = vec2(0.0);
    slope += d0 * (s * cos(k * dot(d0, p) - w * time));
    slope += d1 * (s * 0.8 * cos(k * 1.37 * dot(d1, p) - w * 1.21 * time + 1.7));
    slope += d2 * (s * 0.6 * cos(k * 1.93 * dot(d2, p) + w * 0.83 * time + 4.1));
    return slope;
}

void main() {
    vec2 p = vFieldPos;
    float groundY = vGroundY;
#ifdef WATER_SHORE_PER_FRAGMENT
    {
        // Тот же guard, что в get_one_pos: внутри опубликованного окна текстуры
        // берём высоту на фрагмент (один texel), иначе оставляем вершинную —
        // analytic fallback на фрагмент недопустимо дорог.
        // Глубина/маска привязаны к исходной XZ, а не к движущейся вершине.
        vec2 coverageWorldXZ = vCoverageFieldPos + uWaterFieldOrigin.xz;
        vec2 localXZ = coverageWorldXZ - uDpos.xz;
        vec2 texField = localXZ + uMeshFieldOffset + uTexture_offset + vec2(uTexture_size * 0.5);
        if(uTexture_size > 0.0001 && uTexture_px > 0.0
            && all(greaterThanEqual(texField, vec2(0.0)))
            && all(lessThanEqual(texField, vec2(uTexture_size)))) {
            groundY = getPosInMesh(localXZ);
        }
    }
#endif
    // Неподвижная береговая линия: гребень меняет поверхность и свет, но не
    // решает, стала ли точка суши водой в этом кадре.
    float depth = uWaterLevel - groundY;
    float wet = 1.0;
    if(uGroundHeightMaskEnabled > 0.5) {
        wet = 1.0 - waterGroundCoverage(groundY);
    } else {
        if(depth <= 0.0) discard;
    }
    // Одна coverage-операция одновременно делает depth-safe мягкий берег и
    // reversible chunk presence. Far-ring остаётся под переходным near-record,
    // поэтому исчезает детализация волн, а не сама водная поверхность.
    float surfaceCoverage = clamp(wet * vPresence, 0.0, 1.0);
    if(surfaceCoverage <= 0.001) discard;
    if(surfaceCoverage < 0.999 && waterCoverageNoise(vCoverageFieldPos) > surfaceCoverage) discard;
    float depthPos = max(depth, 0.0);

    vec3 toCamera = cameraPosition - vWorldPos;
    float viewDist = length(toCamera);
    vec3 V = toCamera / max(viewDist, 0.0001);

    // ---- нормаль ----
    vec3 n = uWaterSpectralReady > 0.5
        ? normalize(mix(vec3(0.0, 1.0, 0.0), texture2D(uWaterNormalMap, vSpectralUv).rgb, vWaveFade))
        : waterGerstnerNormal(p, uWaterTime, vWaveFade);
    float microFade = 1.0 - smoothstep(uWaterMicroFade.x, uWaterMicroFade.y, viewDist);
    if(uWaterSpectralReady < 0.5) {
        n.xz -= waterMicroSlope(p, uWaterTime, uWaterMicro.x * microFade);
    }
    float wakeHeight = 0.0;
    vec2 wakeGrad = vec2(0.0);
    float wakeFoam = 0.0;
    if(vWaveFade > 0.0001) {
        // След живёт только внутри ближней сетки (дальнее кольцо его не считает).
        waterWake(p, uWaterTime, wakeHeight, wakeGrad, wakeFoam);
        n.xz -= wakeGrad * vWaveFade;
        wakeFoam *= vWaveFade;
    }
    n = normalize(n);

    // ---- отражение неба и солнце ----
    float ndv = max(dot(n, V), 0.0);
    float fresnel = 0.02 + 0.98 * pow(1.0 - ndv, uWaterFresnel.x);
    fresnel *= uWaterFresnel.y;
    float far = smoothstep(uWaterFarFade.x, uWaterFarFade.y, viewDist);
    vec3 H = normalize(uWaterSunDir + V);
    // Блик гаснет вдали: иначе субпиксельные нормали дают «искры».
    float spec = pow(max(dot(n, H), 0.0), uWaterSun.x) * uWaterSun.y * (1.0 - far);
    // Мягкий берег: вдали полоса шире на depth_bias·дистанция, чтобы мелководье
    // растворилось раньше z-fighting плоскости воды с пологим рельефом.
    float shoreFade = uWaterShoreFade + uWaterDepthBias * viewDist;

    vec3 color;
    float alpha;
    if(uWaterOceanMode.x > 0.5) {
        // Режим примера: непрозрачная вода, HDR-небо, экспозиция. Небо world —
        // градиент zenith/horizon light-порта по отражённому лучу × sky_intensity.
        vec3 skyHdr = uWaterSkyHdr;
        if(uWaterOceanMode.z > 0.5) {
            vec3 R = reflect(-V, n);
            float skyT = pow(clamp(R.y, 0.0, 1.0), 0.6);
            skyHdr = mix(uWaterHorizon, uWaterZenith, skyT) * uWaterOceanMode.w;
        }
        vec3 sky = fresnel * skyHdr;
        float diffuse = clamp(dot(n, uWaterSunDir), 0.0, 1.0);
        vec3 water = (1.0 - fresnel) * uWaterOcean * skyHdr * diffuse;
        color = 1.0 - exp(-(sky + water + uWaterSunColor * spec) * uWaterOceanMode.y);
        alpha = uWaterOpacity;
    } else {
        vec3 R = reflect(-V, n);
        float skyT = pow(clamp(R.y, 0.0, 1.0), 0.6);
        vec3 sky = mix(uWaterHorizon, uWaterZenith, skyT);
        vec3 body = mix(uWaterShallow, uWaterDeep, 1.0 - exp(-depthPos * uWaterAbsorption));
        body *= 0.8 + 0.2 * max(dot(n, uWaterSunDir), 0.0);
        color = mix(body, sky, fresnel) + uWaterSunColor * spec;
        alpha = uWaterOpacity * (1.0 - exp(-depthPos / shoreFade));
        alpha += fresnel * uWaterFresnel.z;
    }

    // ---- пена ----
    if(uWaterFoam.x > 0.5) {
        float shore = 1.0 - smoothstep(0.0, max(uWaterFoam.y, 0.001), depthPos);
        float crest = smoothstep(0.15, 0.9, vCrest) * uWaterFoam.z;
        float foam = shore + crest + wakeFoam * uWaterWakeFoam;
        if(foam > 0.01) {
            // Разбивка пены шумом поля (valueNoise из партиалов): без текстур.
            float breakup = valueNoise(vec3(p.x * 4.0 + uWaterTime * 0.35, 0.0, p.y * 4.0 - uWaterTime * 0.2));
            breakup = 0.55 + 0.9 * breakup;
            foam = clamp(foam * breakup, 0.0, 1.0) * uWaterFoam.w;
            color = mix(color, uWaterFoamColor, foam);
            alpha = max(alpha, foam * 0.85);
        }
    }

    // ---- даль ----
    color = mix(color, uWaterHorizon, far * uWaterFarMix);
    alpha = clamp(alpha, 0.0, 1.0);
    if(alpha <= 0.001) discard;

    gl_FragColor = vec4(color, alpha);
}
