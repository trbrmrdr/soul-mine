precision mediump float;
uniform sampler2D map;
uniform sampler2D alphaMap;
varying vec2 vUv;
varying float frc;
varying float vAnimationPulse;
varying float vInteractionStrength;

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
uniform float uInteractionThin;

void main() {
    float alpha = texture2D(alphaMap, vUv).r;
    float alphaCutoff = 0.15;
    float alphaSoftness = 0.02;
    // В хвосте close-фазы bend ещё должен плавно доживать,
    // но thinning уже не должен дёргать alpha/discard на последнем кадре.
    float interactionThinFade = smoothstep(0.08, 0.24, clamp(vInteractionStrength, 0.0, 1.0));
    float interactionThin = clamp(interactionThinFade * uInteractionThin, 0.0, 0.75);
    float thinBias = mix(1.0, 0.58, clamp(frc, 0.0, 1.0));
    float dynamicCutoff = alphaCutoff + interactionThin * 0.32 * thinBias;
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
            texDetail = mix(0.35, 1.0, texDetail);

            float bladeMix = clamp(frc, 0.0, 1.0);
            vec3 gradientRgb = mix(uColor_B.rgb, uColor_T.rgb, bladeMix);
            finalRgb = gradientRgb * texDetail;
        } else {
            finalRgb = texRgb;
        }
    }

    if(uAnimationEnabled > 0.5) {
        float animationPulse = clamp(vAnimationPulse, 0.0, 1.0);
        if(animationPulse > 0.001) {
            float animationCore = smoothstep(0.12, 0.92, animationPulse);
            float animationMask = outlineEnabled ? outlineMask : fillMask;
            vec3 animationRgb = uAnimationColor.rgb * (0.35 + animationCore * 0.85);
            float animationMix = clamp(uAnimationMix, 0.0, 1.0);
            float animationStrength = clamp(animationMask * max(0.08, animationPulse) * animationMix, 0.0, 1.0);
            finalRgb = mix(finalRgb, animationRgb, animationStrength);
        }
    }

    gl_FragColor = vec4(finalRgb, 1.0);
}
