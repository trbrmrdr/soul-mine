// Water fragment shader. Два режима шейдинга:
//  ocean   — рецепт примера dli/waves (Resources/waves-master, MIT): непрозрачная
//            вода, fresnel = 0.02+0.98·(1−N·V)^p, sky = fresnel·skyHDR,
//            water = (1−fresnel)·oceanColor·skyHDR·diffuse(N·sun), tone-map
//            1−exp(−c·exposure); формулы, код не копировался;
//  shallow — прозрачная вода по глубине (shallow/deep/absorption/opacity).
// Общее: нормаль из Gerstner + микроволн + следа, блик солнца, пена берега/
// гребней/следа, уход к горизонту вдали, мягкий берег по глубине
// (уровень − рельеф из той же height texture, WATER_SHORE_PER_FRAGMENT).
// Один проход, без RTT.
uniform vec3 cameraPosition;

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
varying float vGroundY;
varying float vWaveFade;
varying float vCrest;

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
        vec2 localXZ = vWorldPos.xz - uDpos.xz;
        vec2 texField = localXZ + uMeshFieldOffset + uTexture_offset + vec2(uTexture_size * 0.5);
        if(uTexture_size > 0.0001 && uTexture_px > 0.0
            && all(greaterThanEqual(texField, vec2(0.0)))
            && all(lessThanEqual(texField, vec2(uTexture_size)))) {
            groundY = getPosInMesh(localXZ);
        }
    }
#endif
    float depth = vWorldPos.y - groundY;
    float wet = step(0.0, depth);
    float depthPos = max(depth, 0.0);

    vec3 toCamera = cameraPosition - vWorldPos;
    float viewDist = length(toCamera);
    vec3 V = toCamera / max(viewDist, 0.0001);

    // ---- нормаль ----
    vec3 n = waterGerstnerNormal(p, uWaterTime, vWaveFade);
    float microFade = 1.0 - smoothstep(uWaterMicroFade.x, uWaterMicroFade.y, viewDist);
    n.xz -= waterMicroSlope(p, uWaterTime, uWaterMicro.x * microFade);
    float wakeHeight = 0.0;
    vec2 wakeGrad = vec2(0.0);
    float wakeFoam = 0.0;
    if(vWaveFade > 0.0001) {
        // След живёт только внутри ближней сетки (дальнее кольцо его не считает).
        waterWake(p, uWaterTime, wakeHeight, wakeGrad, wakeFoam);
        n.xz -= wakeGrad;
    }
    n = normalize(n);
    // Двусторонняя поверхность: снизу нормаль смотрит к камере.
    if(dot(n, V) < 0.0) n = -n;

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
        // Пример: diffuse = N·sun при солнце ≈ 35° над горизонтом (0.58 для
        // плоской нормали). Наше солнце ходит по небу, поэтому пол 0.35: тело
        // воды не гаснет при низком солнце (при 16° даёт ≈ 0.53, как в примере).
        float diffuse = 0.35 + 0.65 * clamp(dot(n, uWaterSunDir), 0.0, 1.0);
        vec3 water = (1.0 - fresnel) * uWaterOcean * skyHdr * diffuse;
        color = 1.0 - exp(-(sky + water + uWaterSunColor * spec) * uWaterOceanMode.y);
        alpha = uWaterOpacity * (1.0 - exp(-depthPos / shoreFade));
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
    alpha = clamp(alpha, 0.0, 1.0) * wet;

    gl_FragColor = vec4(color, alpha);
}
