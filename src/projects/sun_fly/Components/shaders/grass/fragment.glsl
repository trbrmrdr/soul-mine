precision mediump float;
uniform sampler2D map;
uniform sampler2D alphaMap;
varying vec2 vUv;
varying float frc;
varying float vAnimationPulse;
varying float vWindGlow;
varying float vInteractionStrength;
varying float vInteractionPulse;
varying float vInteractionIslandPulse;
varying float vLodVisibility;
varying float vSideLightFacing;

uniform vec4 uColor_B;
uniform vec4 uColor_T;
uniform float uFillEnabled;
uniform float uOutlineEnabled;
uniform float uOutlineWidth;
uniform vec4 uOutlineColor;
uniform vec4 uOutlineGlowColor;
uniform float uAnimationEnabled;
uniform vec4 uAnimationColor;
uniform float uAnimationMix;
uniform vec4 uWindGlowColor;
uniform float uWindGlowMix;
uniform float uInteractionThin;
uniform highp float uInteractionPulseEnabled;
uniform vec4 uInteractionPulseColor;
uniform vec4 uInteractionPulseIslandColor;
uniform float uInteractionPulseMix;
uniform highp float uInteractionPulseSpreadEnabled;
uniform float uInteractionPulseSpreadMix;
uniform float uVisualDepthEnabled;
uniform float uTextureDetailContrast;
uniform float uRootAoStrength;
uniform float uRootAoHeight;
uniform float uSideLightStrength;

// ---- Grass Variation (бархатный свет, вариация цвета, упрощение вдали) ----
// Освещение — вычисление этого же shader-а: не Light, не shadow map, не pass.
// Формулы нормали жилки/края, clump normal, трёхслойной вариации цвета и
// backlight адаптированы из r3f-procedural-grass (Ming-Jyun Hung, MIT).
uniform highp vec3 cameraPosition;
uniform float uVarEnabled;
uniform float uVarVelvetEnabled;
uniform vec3 uVarLightDir;
uniform vec3 uVarLightColor;
uniform float uVarNormalMid;
uniform float uVarNormalRim;
uniform float uVarNormalStrength;
uniform float uVarClumpNormal;
uniform vec2 uVarClumpNormalRange;
uniform float uVarDiffuse;
uniform float uVarSheen;
uniform float uVarSheenPower;
uniform float uVarSpecular;
uniform float uVarShininess;
uniform float uVarBacklight;
uniform float uVarSheenTint;
uniform vec2 uVarLightFadeRange;
uniform float uVarTipGlow;
uniform vec3 uVarGlowColor;
uniform float uVarColorEnabled;
uniform vec2 uVarBladeColorRange;
uniform vec2 uVarClumpColorRange;
uniform vec2 uVarClumpInnerRange;
uniform float uVarHueShift;
uniform float uVarFarEnabled;
uniform vec2 uVarFarDistance;
uniform float uVarFarDesaturate;
uniform vec3 uVarFarGroundColor;
uniform float uVarFarGroundMix;
varying vec4 vVarNormalFlutter;
varying vec4 vVarSideDepth;
varying highp vec4 vVarWorldSeed;
varying vec4 vVarClump;

vec3 screenColor(vec3 base, vec3 layer) {
    vec3 safeBase = clamp(base, vec3(0.0), vec3(1.0));
    vec3 safeLayer = clamp(layer, vec3(0.0), vec3(1.0));
    return vec3(1.0) - (vec3(1.0) - safeBase) * (vec3(1.0) - safeLayer);
}

// Дешёвый поворот оттенка вокруг серой оси (Rodrigues), без HSV-конверсии.
vec3 varHueRotate(vec3 color, float angle) {
    const vec3 axis = vec3(0.57735027);
    float c = cos(angle);
    float s = sin(angle);
    return color * c + cross(axis, color) * s + axis * dot(axis, color) * (1.0 - c);
}

void main() {
    if(vLodVisibility <= 0.001) {
        discard;
    }
    float alpha = texture2D(alphaMap, vUv).r;
    float alphaCutoff = 0.15;
    float alphaSoftness = 0.02;
    // В хвосте close-фазы bend ещё должен плавно доживать,
    // но thinning уже не должен дёргать alpha/discard на последнем кадре.
    float interactionThinFade = smoothstep(0.08, 0.24, clamp(vInteractionStrength, 0.0, 1.0));
    float interactionThin = clamp(interactionThinFade * uInteractionThin, 0.0, 0.75);
    float thinBias = mix(1.0, 0.58, clamp(frc, 0.0, 1.0));
    float dynamicCutoff = alphaCutoff + interactionThin * 0.32 * thinBias;
    // Внутренний LOD проявляет дополнительную травинку покрытием её alpha-map,
    // не меняя высоту и не включая дорогой transparent blending всего поля.
    dynamicCutoff = mix(1.0, dynamicCutoff, clamp(vLodVisibility, 0.0, 1.0));
    float fillMask = smoothstep(dynamicCutoff - alphaSoftness, dynamicCutoff + alphaSoftness, alpha);

    if(fillMask <= 0.001) {
        discard;
    }

    float outlineWidth = max(uOutlineWidth, 0.001);
    float outlineInnerMask = smoothstep(
        dynamicCutoff + outlineWidth - alphaSoftness,
        dynamicCutoff + outlineWidth + alphaSoftness,
        alpha
    );
    float outlineMask = clamp(fillMask - outlineInnerMask, 0.0, 1.0);

    bool outlineEnabled = uOutlineEnabled > 0.5;
    if(outlineEnabled) {
        if(outlineMask <= 0.001) {
            discard;
        }
    } else if(fillMask <= 0.001) {
        discard;
    }

    vec3 finalRgb;
    if(outlineEnabled) {
        float edgeDepth = clamp((alpha - alphaCutoff) / max(outlineWidth, 0.0001), 0.0, 1.0);
        float coreMask = smoothstep(0.08, 0.65, edgeDepth);
        vec3 outlineRgb = mix(uOutlineGlowColor.rgb * 1.4, uOutlineColor.rgb, coreMask);
        finalRgb = outlineRgb * outlineMask;
    } else {
        vec3 texRgb = texture2D(map, vUv).rgb;
        if(uFillEnabled > 0.5) {
            float texDetail = dot(texRgb, vec3(0.299, 0.587, 0.114));
            if(uVisualDepthEnabled > 0.5) {
                texDetail = clamp(
                    (texDetail - 0.5) * max(0.0, uTextureDetailContrast) + 0.5,
                    0.0,
                    1.0
                );
            }
            texDetail = mix(0.35, 1.0, texDetail);

            float bladeMix = clamp(frc, 0.0, 1.0);
            vec3 gradientRgb = mix(uColor_B.rgb, uColor_T.rgb, bladeMix);
            finalRgb = gradientRgb * texDetail;
        } else {
            finalRgb = texRgb;
        }
    }

    // Cheap depth belongs to the base blade only. Glow/pressure/energy layers
    // below remain bright and are not multiplied by AO.
    if(uVisualDepthEnabled > 0.5 && !outlineEnabled) {
        if(uRootAoStrength > 0.0001) {
            float rootMask = 1.0 - smoothstep(
                0.0,
                max(0.0001, uRootAoHeight),
                clamp(frc, 0.0, 1.0)
            );
            finalRgb *= 1.0 - rootMask * clamp(uRootAoStrength, 0.0, 1.0);
        }
        if(uSideLightStrength > 0.0001) {
            float facing = gl_FrontFacing ? vSideLightFacing : -vSideLightFacing;
            float lightK = clamp(0.5 + facing * 0.5, 0.0, 1.0);
            finalRgb *= 1.0 - (1.0 - lightK) * clamp(uSideLightStrength, 0.0, 1.0);
        }
    }

    // Grass Variation принадлежит базовому цвету травинки: слои ниже (Ambient,
    // Wind Glow, Pressure, Island) накладываются поверх и не зависят от него.
    if(uVarEnabled > 0.5 && !outlineEnabled) {
        if(uVarColorEnabled > 0.5) {
            // Три слоя вариации: травинка, куст, центр→край куста.
            float bladeK = mix(uVarBladeColorRange.x, uVarBladeColorRange.y, clamp(vVarWorldSeed.w, 0.0, 1.0));
            float clumpK = mix(uVarClumpColorRange.x, uVarClumpColorRange.y, clamp(vVarClump.w, 0.0, 1.0));
            float innerK = mix(uVarClumpInnerRange.x, uVarClumpInnerRange.y, clamp(vVarClump.z, 0.0, 1.0));
            finalRgb = clamp(finalRgb * (bladeK * clumpK * innerK), 0.0, 1.0);
            if(uVarHueShift > 0.0001) {
                finalRgb = clamp(varHueRotate(
                    finalRgb,
                    (vVarClump.w - 0.5) * 2.0 * uVarHueShift * 6.2831853
                ), 0.0, 1.0);
            }
        }
        float velvetSheenMask = 0.0;
        if(uVarVelvetEnabled > 0.5) {
            vec3 viewDir = normalize(cameraPosition - vVarWorldSeed.xyz);
            vec3 baseNormal = normalize(vVarNormalFlutter.xyz);
            // Двусторонняя травинка: нормаль всегда смотрит к камере (winding
            // геометрии для этого не нужен).
            if(dot(baseNormal, viewDir) < 0.0) baseNormal = -baseNormal;
            vec3 sideAxis = normalize(vVarSideDepth.xyz);
            // Псевдообъём: жилка посередине и загнутые края меняют нормаль по
            // ширине без дополнительной геометрии.
            float u = vUv.x - 0.5;
            float mid = max(0.001, uVarNormalMid);
            float mid01 = smoothstep(-mid, mid, u);
            float rimMask = smoothstep(uVarNormalRim, uVarNormalRim + 0.05, abs(u));
            float ny = mix(mid01, 1.0 - mid01, rimMask) * 2.0 - 1.0;
            vec3 geoNormal = normalize(baseNormal + sideAxis * ny * clamp(uVarNormalStrength, 0.0, 1.0));
            // Вдали и у корня нормаль стремится к «холму» куста: поле читается
            // как мягкие объёмы, а не как шум отдельных травинок.
            float depth = vVarSideDepth.w;
            float clumpBlend = clamp(uVarClumpNormal, 0.0, 1.0)
                * pow(1.0 - clamp(frc, 0.0, 1.0), 0.7)
                * smoothstep(uVarClumpNormalRange.x, max(uVarClumpNormalRange.x + 0.001, uVarClumpNormalRange.y), depth);
            vec3 clumpNormal = normalize(vec3(vVarClump.x, 0.7, vVarClump.y));
            vec3 lightNormal = normalize(mix(geoNormal, clumpNormal, clumpBlend));
            vec3 lightDir = normalize(uVarLightDir);
            float ndl = dot(lightNormal, lightDir);
            float ndv = clamp(dot(lightNormal, viewDir), 0.0, 1.0);
            // Half-lambert: направленная светотень без чёрной теневой стороны.
            float halfLambert = clamp(ndl * 0.5 + 0.5, 0.0, 1.0);
            finalRgb = clamp(finalRgb * mix(1.0, 0.45 + 0.75 * halfLambert, clamp(uVarDiffuse, 0.0, 1.0)), 0.0, 1.0);
            // Блик и бархатный rim под углом взгляда: полосы света бегут вслед
            // за ветром, потому что нормаль уже включает изгиб и поворот.
            vec3 halfVec = normalize(lightDir + viewDir);
            float specular = pow(max(dot(lightNormal, halfVec), 0.0), max(1.0, uVarShininess)) * uVarSpecular;
            float sheen = pow(1.0 - ndv, max(0.5, uVarSheenPower)) * uVarSheen * (0.35 + 0.65 * halfLambert);
            // Просвечивание: свет из-за травинки под скользящим углом взгляда,
            // сильнее у толстого корня.
            float backNdl = clamp(dot(-lightNormal, lightDir), 0.0, 1.0);
            float grazing = smoothstep(0.0, 0.6, 1.0 - ndv);
            float thickness = pow(1.0 - clamp(frc, 0.0, 1.0), 1.3);
            float backlight = backNdl * grazing * thickness * uVarBacklight;
            // Вдали скользящие углы взгляда суммируют блик и rim до белёсой
            // пелены: световые слои гаснут по view depth, а не по LOD.
            float lightFade = 1.0 - smoothstep(
                uVarLightFadeRange.x,
                max(uVarLightFadeRange.x + 0.001, uVarLightFadeRange.y),
                depth
            );
            // Чисто белый блик обесцвечивает зелень: tint подмешивает в световой
            // слой оттенок самой травинки (velvet сохраняет цвет ткани).
            float baseMax = max(finalRgb.r, max(finalRgb.g, finalRgb.b));
            vec3 baseTint = baseMax > 0.001 ? finalRgb / baseMax : vec3(1.0);
            vec3 layerColor = uVarLightColor * mix(vec3(1.0), baseTint, clamp(uVarSheenTint, 0.0, 1.0));
            vec3 lightLayer = clamp(layerColor * (specular + sheen + backlight) * lightFade, 0.0, 1.0);
            finalRgb = screenColor(finalRgb, lightLayer);
            velvetSheenMask = clamp((sheen + specular) * lightFade, 0.0, 1.0);
            if(uVarTipGlow > 0.0001) {
                // Сияние кончиков: питается активностью flutter и бликом,
                // остаётся bounded — bloom (если включён) подхватывает его сам.
                float tipMask = pow(clamp(frc, 0.0, 1.0), 3.0);
                float glow = uVarTipGlow * tipMask * lightFade
                    * (0.35 + 0.65 * clamp(vVarNormalFlutter.w, 0.0, 1.0))
                    * (0.5 + 0.5 * velvetSheenMask);
                finalRgb = screenColor(finalRgb, clamp(uVarGlowColor * glow, 0.0, 1.0));
            }
        }
        if(uVarFarEnabled > 0.5) {
            // Упрощение вдали: меньше контраста и цветового шума, ближе к земле.
            float farK = smoothstep(
                uVarFarDistance.x,
                max(uVarFarDistance.x + 0.001, uVarFarDistance.y),
                vVarSideDepth.w
            );
            float gray = dot(finalRgb, vec3(0.299, 0.587, 0.114));
            finalRgb = mix(finalRgb, vec3(gray), farK * clamp(uVarFarDesaturate, 0.0, 1.0));
            finalRgb = mix(finalRgb, clamp(uVarFarGroundColor, 0.0, 1.0), farK * clamp(uVarFarGroundMix, 0.0, 1.0));
        }
    }

    if(uAnimationEnabled > 0.5) {
        float animationPulse = clamp(vAnimationPulse, 0.0, 1.0);
        if(animationPulse > 0.001) {
            float animationCore = smoothstep(0.0, 1.0, animationPulse);
            float animationMask = outlineEnabled ? outlineMask : fillMask;
            vec3 animationRgb = uAnimationColor.rgb * (0.28 + animationCore * 0.92);
            float animationMix = clamp(uAnimationMix, 0.0, 1.0);
            float animationStrength = clamp(animationMask * animationPulse * animationMix, 0.0, 1.0);
            finalRgb = mix(finalRgb, animationRgb, animationStrength);
        }
    }

    float windGlow = clamp(vWindGlow, 0.0, 1.0);
    if(windGlow > 0.001) {
        vec3 windGlowRgb = uWindGlowColor.rgb;
        float animationMask = outlineEnabled ? outlineMask : fillMask;
        float windGlowStrength = clamp(animationMask * windGlow * uWindGlowMix, 0.0, 1.0);
        windGlowRgb *= 0.35 + windGlowStrength * 1.25;
        finalRgb = mix(finalRgb, screenColor(finalRgb, windGlowRgb), windGlowStrength);
    }

    if(uInteractionPulseEnabled > 0.5 || uInteractionPulseSpreadEnabled > 0.5) {
        float localPulse = clamp(vInteractionPulse, 0.0, 1.0)
            * clamp(uInteractionPulseMix, 0.0, 1.0);
        float islandPulse = clamp(vInteractionIslandPulse, 0.0, 1.0)
            * clamp(uInteractionPulseSpreadMix, 0.0, 1.0);
        float islandVisible = islandPulse * (1.0 - localPulse);
        float pulse = clamp(localPulse + islandVisible, 0.0, 1.0);
        float pulseMask = outlineEnabled ? outlineMask : fillMask;
        float pulseStrength = clamp(pulse * pulseMask, 0.0, 1.0);
        if(pulseStrength > 0.001) {
            float localWeight = localPulse / max(pulse, 0.0001);
            vec3 pulseColor = mix(
                uInteractionPulseIslandColor.rgb,
                uInteractionPulseColor.rgb,
                clamp(localWeight, 0.0, 1.0)
            );
            vec3 pulseRgb = pulseColor * (0.45 + pulseStrength * 1.1);
            finalRgb = mix(finalRgb, screenColor(finalRgb, pulseRgb), pulseStrength);
        }
    }
    gl_FragColor = vec4(finalRgb, 1.0);
}
