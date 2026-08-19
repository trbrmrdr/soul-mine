// Grass Reference Patch — fragment-часть порта grassFragment.glsl из
// r3f-procedural-grass (Ming-Jyun Hung, MIT). Три слоя цвета, нормаль
// жилка/края, clump normal, height AO, упрощение вдали, backlight и noise.
// Маркеры «COLOR», «NORMAL» и «OUTPUT» (см. ниже): первый блок вставляется после
// <color_fragment> и пишет diffuseColor, второй — после <normal_fragment_begin>
// и подменяет normal во view space, третий — перед <opaque_fragment> и при
// собственном освещении переписывает outgoingLight.
uniform vec3 uRefBaseColor;
uniform vec3 uRefTipColor;
uniform vec2 uRefBladeSeedRange;
uniform vec2 uRefClumpInternalRange;
uniform vec2 uRefClumpSeedRange;
uniform float uRefAOPower;
uniform vec3 uRefGroundColor;
uniform vec4 uRefNoiseParams;
uniform float uRefMidSoft;
uniform float uRefRimPos;
uniform float uRefRimSoft;
uniform vec3 uRefLightDirection;
uniform vec3 uRefLightColor;
uniform float uRefLightBackStrength;
uniform vec3 uRefCullF;
uniform vec2 uRefDistFade;
uniform vec2 uRefClumpNormalDist;
uniform float uRefDistMode;
uniform vec3 uRefAnchorWorld;
// Собственное освещение (как HDR + DirectionalLight оригинала), независимое от ламп сцены.
uniform float uRefOwnLight;
uniform vec3 uRefOwnSky;
uniform vec3 uRefOwnGround;
uniform float uRefOwnAmbient;
uniform float uRefOwnSun;
uniform float uRefOwnSpecular;
uniform float uRefOwnShininess;
uniform vec3 uRefWaveGlowColor;
uniform float uRefWaveGlow;

varying float vRefHeight;
varying vec2 vRefUv;
varying vec3 vRefN;
varying vec3 vRefTangent;
varying vec3 vRefSide;
varying vec2 vRefToCenter;
varying vec3 vRefWorldPos;
varying float vRefClumpSeed;
varying float vRefBladeSeed;
varying float vRefWave;
varying float vRefCrackle;

vec3 refDistOriginWorld() {
    return uRefDistMode > 0.5 ? uRefAnchorWorld : cameraPosition;
}

vec3 refLightingNormal(vec3 geoNormal, vec2 toCenter, float t, vec3 worldPos) {
    vec3 clumpNormal = normalize(vec3(toCenter.x, 0.7, toCenter.y));
    float heightMask = pow(1.0 - t, 0.7);
    float dist = length(refDistOriginWorld() - worldPos);
    float distMask = smoothstep(uRefClumpNormalDist.x, uRefClumpNormalDist.y, dist);
    vec3 blended = normalize(mix(geoNormal, clumpNormal, heightMask * distMask));
    float mixToGround = smoothstep(uRefCullF.x, uRefCullF.y, dist);
    return normalize(mix(blended, vec3(0.0, 1.0, 0.0), mixToGround));
}

float refRemap(float value, vec2 from, vec2 to) {
    return to.x + (value - from.x) * (to.y - to.x) / max(0.0001, from.y - from.x);
}
//__COLOR__
    // ---- Grass Reference Patch: цвет и нормаль освещения (порт r3f) ----
    vec3 refT = normalize(vRefTangent);
    vec3 refSideN = normalize(vRefSide);
    vec3 refBaseNormal = normalize(vRefN);
    float refU = vRefUv.x - 0.5;
    float refAu = abs(refU);
    float refMid01 = smoothstep(-uRefMidSoft, uRefMidSoft, refU);
    float refRimMask = smoothstep(uRefRimPos, uRefRimPos + uRefRimSoft, refAu);
    float refV01 = mix(refMid01, 1.0 - refMid01, refRimMask);
    float refNy = refV01 * 2.0 - 1.0;
    vec3 refGeoNormal = normalize(refBaseNormal + refSideN * refNy * 0.35);
    vec3 refLightingNormalW = refLightingNormal(refGeoNormal, vRefToCenter, vRefHeight, vRefWorldPos);

    vec3 refColor = mix(uRefBaseColor, uRefTipColor, vRefHeight);
    float refInnerClump = smoothstep(0.0, 1.0, length(vRefToCenter));
    refColor *= mix(uRefClumpInternalRange.x, uRefClumpInternalRange.y, refInnerClump);
    refColor *= mix(uRefClumpSeedRange.x, uRefClumpSeedRange.y, vRefClumpSeed);
    refColor *= mix(uRefBladeSeedRange.x, uRefBladeSeedRange.y, vRefBladeSeed);
    float refAo = mix(0.35, 1.0, clamp(pow(vRefHeight, uRefAOPower), 0.0, 1.0));
    refColor *= refAo;

    float refDist = length(refDistOriginWorld() - vRefWorldPos);
    float refDistFade = smoothstep(uRefDistFade.x, uRefDistFade.y, refDist);
    refColor = mix(refColor, vec3(dot(refColor, vec3(0.333))), refDistFade * 0.35);
    float refMixToGround = smoothstep(uRefCullF.x, uRefCullF.y, refDist);
    refColor = mix(refColor, uRefGroundColor, refMixToGround * 0.5);

    vec3 refNg = normalize(refBaseNormal);
    vec3 refV = normalize(cameraPosition - vRefWorldPos);
    vec3 refL = normalize(uRefLightDirection);
    float refBackNdL = clamp(dot(-refLightingNormalW, refL), 0.0, 1.0);
    float refNdV = dot(refNg, refV);
    float refViewGrazing = smoothstep(0.0, 0.6, 1.0 - refNdV);
    float refThickness = pow(1.0 - vRefHeight, 1.3);
    float refBackLight = refBackNdL * refViewGrazing * refThickness;
    refColor += uRefLightColor * refBackLight * uRefLightBackStrength;

    float refNoise = refRemap(
        snoise(vRefUv * uRefNoiseParams.xy + vec2(vRefBladeSeed, vRefClumpSeed)),
        vec2(-1.0, 1.0),
        uRefNoiseParams.zw
    );
    refColor *= refNoise;
    diffuseColor.rgb = max(refColor, vec3(0.0));
    // Impact glow (emissiveNode оригинала): сила кольца × tipGlow (height²) × crackle × boost.
    if (vRefWave > 0.001) {
        float refTipGlow = smoothstep(0.0, 1.0, vRefHeight);
        refTipGlow *= refTipGlow;
        float refCrackle = vRefCrackle * 0.5 + 1.0;
        vec3 refHot = mix(uRefWaveGlowColor, vec3(1.0), 0.8);
        vec3 refGlowColor = mix(uRefWaveGlowColor, refHot, vRefWave * vRefWave);
        totalEmissiveRadiance += refGlowColor * (vRefWave * refTipGlow * refCrackle * uRefWaveGlow);
    }
//__NORMAL__
    // Нормаль освещения — во view space; смотрит к камере с любой стороны.
    vec3 refNormalView = normalize((viewMatrix * vec4(refLightingNormalW, 0.0)).xyz);
    if (refNormalView.z < 0.0) refNormalView = -refNormalView;
    normal = refNormalView;
//__OUTPUT__
    // Собственное освещение: небо/земля (hemisphere) + солнце (wrap-diffuse) + Blinn-Phong.
    if (uRefOwnLight > 0.5) {
        vec3 refOwnN = normalize(inverseTransformDirection(normal, viewMatrix));
        vec3 refOwnV = normalize(cameraPosition - vRefWorldPos);
        vec3 refOwnL = normalize(uRefLightDirection);
        vec3 refOwnAmbient = mix(uRefOwnGround, uRefOwnSky, refOwnN.y * 0.5 + 0.5) * uRefOwnAmbient;
        float refOwnWrap = clamp(dot(refOwnN, refOwnL) * 0.5 + 0.5, 0.0, 1.0);
        refOwnWrap *= refOwnWrap;
        vec3 refOwnH = normalize(refOwnL + refOwnV);
        float refOwnSpec = pow(max(dot(refOwnN, refOwnH), 0.0), max(uRefOwnShininess, 1.0)) * uRefOwnSpecular;
        outgoingLight = diffuseColor.rgb * (refOwnAmbient + uRefLightColor * refOwnWrap * uRefOwnSun)
            + uRefLightColor * refOwnSpec
            + totalEmissiveRadiance;
    }
