precision mediump float;
uniform sampler2D map;
uniform sampler2D alphaMap;
varying vec2 vUv;
varying float frc;
varying float vAnimationPulse;
varying vec2 vWindGlow;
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
uniform vec4 uWindGlowDownColor;
uniform vec4 uWindGlowUpColor;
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

vec3 screenColor(vec3 base, vec3 layer) {
    vec3 safeBase = clamp(base, vec3(0.0), vec3(1.0));
    vec3 safeLayer = clamp(layer, vec3(0.0), vec3(1.0));
    return vec3(1.0) - (vec3(1.0) - safeBase) * (vec3(1.0) - safeLayer);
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

    vec2 windGlow = clamp(vWindGlow, vec2(0.0), vec2(1.0));
    float windGlowTotal = clamp(windGlow.x + windGlow.y, 0.0, 1.0);
    if(windGlowTotal > 0.001) {
        float glowBlend = windGlow.y / max(windGlowTotal, 0.0001);
        vec3 windGlowRgb = mix(uWindGlowDownColor.rgb, uWindGlowUpColor.rgb, glowBlend);
        float animationMask = outlineEnabled ? outlineMask : fillMask;
        float windGlowStrength = clamp(animationMask * windGlowTotal * uWindGlowMix, 0.0, 1.0);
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
