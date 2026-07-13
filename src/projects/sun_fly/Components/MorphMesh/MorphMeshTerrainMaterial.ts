import {
    Color,
    LinearMipmapLinearFilter,
    RepeatWrapping,
    SRGBColorSpace,
    Texture,
    TextureLoader,
} from "three";

import type {
    MorphMeshEnvironmentConfig,
} from "./MorphMeshEnvironmentConfig";
import {
    MORPH_MESH_TERRAIN_ASSET_ROOT,
    MORPH_MESH_TERRAIN_THEMES,
    type MorphMeshTerrainTheme,
} from "./MorphMeshTerrainCatalog";

export type MorphMeshTerrainTextures = {
    groundAlbedo: Texture;
    groundNormal: Texture;
    groundRoughness: Texture;
    gravelAlbedo: Texture;
    gravelNormal: Texture;
    gravelRoughness: Texture;
    rockAlbedo: Texture;
    rockNormal: Texture;
    rockRoughness: Texture;
    blendBrush: Texture;
};

const ROOT = MORPH_MESH_TERRAIN_ASSET_ROOT;
const loader = new TextureLoader();
const cache: Partial<Record<MorphMeshTerrainTheme, MorphMeshTerrainTextures>> = {};

function loadTexture(name: string, srgb: boolean) {
    const texture = loader.load(`${ROOT}/${name}`, loaded => {
        // Setting colorSpace increments Texture.version. Do it only after image
        // data exists, otherwise the first render emits an upload warning.
        if (srgb) loaded.colorSpace = SRGBColorSpace;
        loaded.userData.morphTerrainReady = true;
        loaded.needsUpdate = true;
    });
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = 4;
    return texture;
}

function readyTexture(texture: Texture) {
    return texture.userData.morphTerrainReady === true ? texture : null;
}

export function getMorphMeshTerrainTextures(themeId: MorphMeshTerrainTheme) {
    const cached = cache[themeId];
    if (cached) return cached;

    const theme = MORPH_MESH_TERRAIN_THEMES[themeId];
    const ground = theme.ground;
    const gravel = theme.transition;
    const rock = theme.rock;
    const textures: MorphMeshTerrainTextures = {
        groundAlbedo: loadTexture(`${ground}_albedo.png`, true),
        groundNormal: loadTexture(`${ground}_normal.png`, false),
        groundRoughness: loadTexture(`${ground}_roughness.png`, false),
        gravelAlbedo: loadTexture(`${gravel}_albedo.png`, true),
        gravelNormal: loadTexture(`${gravel}_normal.png`, false),
        gravelRoughness: loadTexture(`${gravel}_roughness.png`, false),
        rockAlbedo: loadTexture(`${rock}_albedo.png`, true),
        rockNormal: loadTexture(`${rock}_normal.png`, false),
        rockRoughness: loadTexture(`${rock}_roughness.png`, false),
        blendBrush: loadTexture("blend_brush.png", false),
    };
    cache[themeId] = textures;
    return textures;
}

export function releaseMorphMeshTerrainTextures() {
    const textures = new Set<Texture>();
    Object.values(cache).forEach((set) => {
        if (!set) return;
        Object.values(set).forEach(texture => textures.add(texture));
    });
    textures.forEach(texture => texture.dispose());
    Object.keys(cache).forEach(key => delete cache[key as MorphMeshTerrainTheme]);
}

export function createMorphMeshTerrainUniforms(environment: MorphMeshEnvironmentConfig) {
    const textures = getMorphMeshTerrainTextures(environment.material.theme);
    const material = environment.material;
    const physicalScale = material.texture_scale / Math.max(0.001, environment.scale.meters_per_unit);
    return {
        uTerrainGroundAlbedo: { value: readyTexture(textures.groundAlbedo) },
        uTerrainGroundNormal: { value: readyTexture(textures.groundNormal) },
        uTerrainGroundRoughness: { value: readyTexture(textures.groundRoughness) },
        uTerrainGravelAlbedo: { value: readyTexture(textures.gravelAlbedo) },
        uTerrainGravelNormal: { value: readyTexture(textures.gravelNormal) },
        uTerrainGravelRoughness: { value: readyTexture(textures.gravelRoughness) },
        uTerrainRockAlbedo: { value: readyTexture(textures.rockAlbedo) },
        uTerrainRockNormal: { value: readyTexture(textures.rockNormal) },
        uTerrainRockRoughness: { value: readyTexture(textures.rockRoughness) },
        uTerrainBlendBrush: { value: readyTexture(textures.blendBrush) },
        uTerrainGroundTile: { value: material.ground_tile * physicalScale },
        uTerrainTransitionTile: { value: material.transition_tile * physicalScale },
        uTerrainRockTile: { value: material.rock_tile * physicalScale },
        uTerrainPatchSize: { value: material.patch_size * physicalScale },
        uTerrainTransitionStrength: { value: material.transition_strength },
        uTerrainRockCoverage: { value: material.rock_coverage },
        uTerrainSlopeInfluence: { value: material.slope_influence },
        uTerrainDebugView: { value: terrainDebugViewIndex(material.debug_view) },
        uTerrainSlopeStart: { value: material.slope_start },
        uTerrainSlopeEnd: { value: material.slope_end },
        uTerrainGeologyScale: { value: material.geology_scale },
        uTerrainGeologyStrength: { value: material.geology_strength },
        uTerrainGravelStrength: { value: material.gravel_strength },
        uTerrainNormalStrength: { value: material.normal_strength },
        uTerrainRoughnessFloor: { value: material.roughness_floor },
        uTerrainAlphaEnabled: { value: material.alpha_enabled ? 1 : 0 },
        uTerrainAlphaMode: { value: material.alpha_mode === "soft" ? 1 : 0 },
        uTerrainAlphaSource: { value: material.alpha_source === "transition" ? 1 : material.alpha_source === "rock" ? 2 : material.alpha_source === "height" ? 3 : 0 },
        uTerrainAlphaInvert: { value: material.alpha_invert ? 1 : 0 },
        uTerrainAlphaStrength: { value: material.alpha_strength },
        uTerrainAlphaCutoff: { value: material.alpha_cutoff },
        uTerrainAlphaSoftness: { value: material.alpha_softness },
        uTerrainAlphaHeightMin: { value: material.alpha_height_min_m / Math.max(0.001, environment.scale.meters_per_unit) },
        uTerrainAlphaHeightMax: { value: material.alpha_height_max_m / Math.max(0.001, environment.scale.meters_per_unit) },
        uMorphOpacityComposite: { value: material.opacity_composite === "dither" ? 1 : 0 },
        // PBR albedo должен оставаться исходного цвета. Биомный tint на этом
        // уровне делал desert-ground похожим на однотонный асфальт.
        uTerrainBiomeTint: { value: new Color(0xffffff) },
    };
}

export function updateMorphMeshTerrainUniforms(uniforms: Record<string, any>, environment: MorphMeshEnvironmentConfig) {
    const material = environment.material;
    const textures = getMorphMeshTerrainTextures(material.theme);
    const textureUniforms: Array<[string, Texture]> = [
        ["uTerrainGroundAlbedo", textures.groundAlbedo],
        ["uTerrainGroundNormal", textures.groundNormal],
        ["uTerrainGroundRoughness", textures.groundRoughness],
        ["uTerrainGravelAlbedo", textures.gravelAlbedo],
        ["uTerrainGravelNormal", textures.gravelNormal],
        ["uTerrainGravelRoughness", textures.gravelRoughness],
        ["uTerrainRockAlbedo", textures.rockAlbedo],
        ["uTerrainRockNormal", textures.rockNormal],
        ["uTerrainRockRoughness", textures.rockRoughness],
        ["uTerrainBlendBrush", textures.blendBrush],
    ];
    textureUniforms.forEach(([key, texture]) => {
        if (uniforms[key]) uniforms[key].value = readyTexture(texture);
    });
    const metersPerUnit = Math.max(0.001, environment.scale.meters_per_unit);
    const physicalScale = material.texture_scale / metersPerUnit;
    if (uniforms.uTerrainGroundTile) uniforms.uTerrainGroundTile.value = material.ground_tile * physicalScale;
    if (uniforms.uTerrainTransitionTile) uniforms.uTerrainTransitionTile.value = material.transition_tile * physicalScale;
    if (uniforms.uTerrainRockTile) uniforms.uTerrainRockTile.value = material.rock_tile * physicalScale;
    if (uniforms.uTerrainPatchSize) uniforms.uTerrainPatchSize.value = material.patch_size * physicalScale;
    if (uniforms.uTerrainTransitionStrength) uniforms.uTerrainTransitionStrength.value = material.transition_strength;
    if (uniforms.uTerrainRockCoverage) uniforms.uTerrainRockCoverage.value = material.rock_coverage;
    if (uniforms.uTerrainSlopeInfluence) uniforms.uTerrainSlopeInfluence.value = material.slope_influence;
    if (uniforms.uTerrainDebugView) uniforms.uTerrainDebugView.value = terrainDebugViewIndex(material.debug_view);
    if (uniforms.uTerrainSlopeStart) uniforms.uTerrainSlopeStart.value = material.slope_start;
    if (uniforms.uTerrainSlopeEnd) uniforms.uTerrainSlopeEnd.value = Math.max(material.slope_start + 0.001, material.slope_end);
    if (uniforms.uTerrainGeologyScale) uniforms.uTerrainGeologyScale.value = material.geology_scale;
    if (uniforms.uTerrainGeologyStrength) uniforms.uTerrainGeologyStrength.value = material.geology_strength;
    if (uniforms.uTerrainGravelStrength) uniforms.uTerrainGravelStrength.value = material.gravel_strength;
    if (uniforms.uTerrainNormalStrength) uniforms.uTerrainNormalStrength.value = material.normal_strength;
    if (uniforms.uTerrainRoughnessFloor) uniforms.uTerrainRoughnessFloor.value = material.roughness_floor;
    if (uniforms.uTerrainAlphaEnabled) uniforms.uTerrainAlphaEnabled.value = material.alpha_enabled ? 1 : 0;
    if (uniforms.uTerrainAlphaMode) uniforms.uTerrainAlphaMode.value = material.alpha_mode === "soft" ? 1 : 0;
    if (uniforms.uTerrainAlphaSource) uniforms.uTerrainAlphaSource.value = material.alpha_source === "transition" ? 1 : material.alpha_source === "rock" ? 2 : material.alpha_source === "height" ? 3 : 0;
    if (uniforms.uTerrainAlphaInvert) uniforms.uTerrainAlphaInvert.value = material.alpha_invert ? 1 : 0;
    if (uniforms.uTerrainAlphaStrength) uniforms.uTerrainAlphaStrength.value = material.alpha_strength;
    if (uniforms.uTerrainAlphaCutoff) uniforms.uTerrainAlphaCutoff.value = material.alpha_cutoff;
    if (uniforms.uTerrainAlphaSoftness) uniforms.uTerrainAlphaSoftness.value = material.alpha_softness;
    if (uniforms.uTerrainAlphaHeightMin) uniforms.uTerrainAlphaHeightMin.value = material.alpha_height_min_m / metersPerUnit;
    if (uniforms.uTerrainAlphaHeightMax) uniforms.uTerrainAlphaHeightMax.value = material.alpha_height_max_m / metersPerUnit;
    if (uniforms.uMorphOpacityComposite) uniforms.uMorphOpacityComposite.value = material.opacity_composite === "dither" ? 1 : 0;
}

function terrainDebugViewIndex(view: MorphMeshEnvironmentConfig["material"]["debug_view"]) {
    return view === "weights" ? 1 : view === "ground" ? 2 : view === "transition" ? 3 : view === "rock" ? 4 : view === "alpha" ? 5 : 0;
}

export const MORPH_TERRAIN_VERTEX_VARYINGS = `
varying vec2 vTerrainFieldPos;
varying float vTerrainSlope;
varying float vTerrainHeight;
uniform vec2 uTerrainFlowOffset;
`;

export const MORPH_TERRAIN_VERTEX_ASSIGN = `
    // Height sampling uses the discrete uTexture_offset window. Material UVs
    // instead follow a separately unwrapped continuous world-flow phase: the
    // terrain moves with grass/scatter, but never jumps when chunks recycle.
    vTerrainFieldPos = position.xz + uMeshFieldOffset + uTerrainFlowOffset;
    vTerrainSlope = clamp(1.0 - displacedNormal.y, 0.0, 1.0);
    // This is the exact height used by displacedPosition. Reusing it costs no
    // extra CPU map, texture upload or vertex texture sample.
    vTerrainHeight = centerHeight;
`;

export const MORPH_TERRAIN_FRAGMENT_HEADER = `
varying vec2 vTerrainFieldPos;
varying float vTerrainSlope;
varying float vTerrainHeight;
uniform sampler2D uTerrainGroundAlbedo;
uniform sampler2D uTerrainGroundNormal;
uniform sampler2D uTerrainGroundRoughness;
uniform sampler2D uTerrainGravelAlbedo;
uniform sampler2D uTerrainGravelNormal;
uniform sampler2D uTerrainGravelRoughness;
uniform sampler2D uTerrainRockAlbedo;
uniform sampler2D uTerrainRockNormal;
uniform sampler2D uTerrainRockRoughness;
uniform sampler2D uTerrainBlendBrush;
uniform float uTerrainGroundTile;
uniform float uTerrainTransitionTile;
uniform float uTerrainRockTile;
uniform float uTerrainPatchSize;
uniform float uTerrainTransitionStrength;
uniform float uTerrainRockCoverage;
uniform float uTerrainSlopeInfluence;
uniform int uTerrainDebugView;
uniform float uTerrainSlopeStart;
uniform float uTerrainSlopeEnd;
uniform float uTerrainGeologyScale;
uniform float uTerrainGeologyStrength;
uniform float uTerrainGravelStrength;
uniform float uTerrainNormalStrength;
uniform float uTerrainRoughnessFloor;
uniform int uTerrainAlphaEnabled;
uniform int uTerrainAlphaMode;
uniform int uTerrainAlphaSource;
uniform int uTerrainAlphaInvert;
uniform float uTerrainAlphaStrength;
uniform float uTerrainAlphaCutoff;
uniform float uTerrainAlphaSoftness;
uniform float uTerrainAlphaHeightMin;
uniform float uTerrainAlphaHeightMax;
uniform float uMorphSurfaceOpacity;
uniform int uMorphOpacityComposite;
uniform vec3 uTerrainBiomeTint;

vec3 terrainLayerWeights() {
    vec2 patchUv = vTerrainFieldPos / max(0.001, uTerrainPatchSize);
    vec3 brush = texture2D(uTerrainBlendBrush, patchUv).rgb;
    float slopeRock = smoothstep(uTerrainSlopeStart, max(uTerrainSlopeStart + 0.001, uTerrainSlopeEnd), vTerrainSlope);
    float patchRock = mix(brush.r, max(brush.r, slopeRock), clamp(uTerrainSlopeInfluence, 0.0, 1.0));
    float rockThreshold = 1.0 - uTerrainRockCoverage;
    float rock = smoothstep(rockThreshold - 0.16, rockThreshold + 0.16, patchRock);
    float transitionPatch = 1.0 - abs(brush.g * 2.0 - 1.0);
    float transition = (1.0 - rock) * mix(0.22, 0.88, transitionPatch) * uTerrainTransitionStrength;
    transition = clamp(transition, 0.0, 0.92);
    float ground = max(0.0, 1.0 - rock - transition);
    vec3 weights = vec3(ground, transition, rock);
    return weights / max(0.0001, weights.x + weights.y + weights.z);
}

float terrainAlphaMask(vec3 weights) {
    float source = uTerrainAlphaSource == 1 ? weights.y : uTerrainAlphaSource == 2 ? weights.z : weights.x;
    if (uTerrainAlphaSource == 3) {
        float heightMax = max(uTerrainAlphaHeightMin + 0.0001, uTerrainAlphaHeightMax);
        source = smoothstep(uTerrainAlphaHeightMin, heightMax, vTerrainHeight);
    }
    if (uTerrainAlphaInvert == 1) source = 1.0 - source;
    float softness = max(0.001, uTerrainAlphaSoftness);
    float shaped = smoothstep(uTerrainAlphaCutoff - softness, uTerrainAlphaCutoff + softness, source);
    return mix(1.0, shaped, clamp(uTerrainAlphaStrength, 0.0, 1.0));
}

float morphBayer4(vec2 pixel) {
    vec2 p = mod(floor(pixel), 4.0);
    float value = 0.0;
    if (p.y < 1.0) {
        value = p.x < 1.0 ? 0.0 : p.x < 2.0 ? 8.0 : p.x < 3.0 ? 2.0 : 10.0;
    } else if (p.y < 2.0) {
        value = p.x < 1.0 ? 12.0 : p.x < 2.0 ? 4.0 : p.x < 3.0 ? 14.0 : 6.0;
    } else if (p.y < 3.0) {
        value = p.x < 1.0 ? 3.0 : p.x < 2.0 ? 11.0 : p.x < 3.0 ? 1.0 : 9.0;
    } else {
        value = p.x < 1.0 ? 15.0 : p.x < 2.0 ? 7.0 : p.x < 3.0 ? 13.0 : 5.0;
    }
    return (value + 0.5) / 16.0;
}

mat3 terrainTangentFrame(vec3 eyePos, vec3 surfaceNormal, vec2 uv) {
    vec3 q0 = dFdx(eyePos);
    vec3 q1 = dFdy(eyePos);
    vec2 st0 = dFdx(uv);
    vec2 st1 = dFdy(uv);
    vec3 q1perp = cross(q1, surfaceNormal);
    vec3 q0perp = cross(surfaceNormal, q0);
    vec3 tangent = q1perp * st0.x + q0perp * st1.x;
    vec3 bitangent = q1perp * st0.y + q0perp * st1.y;
    float det = max(dot(tangent, tangent), dot(bitangent, bitangent));
    float scale = det == 0.0 ? 0.0 : inversesqrt(det);
    return mat3(tangent * scale, bitangent * scale, surfaceNormal);
}
`;

export const MORPH_TERRAIN_MAP_FRAGMENT = `
    vec3 terrainWeights = terrainLayerWeights();
    float terrainGround = terrainWeights.x;
    float terrainGravel = terrainWeights.y;
    float terrainRock = terrainWeights.z;
    vec2 terrainGroundUv = vTerrainFieldPos / max(0.001, uTerrainGroundTile);
    vec2 terrainTransitionUv = vTerrainFieldPos / max(0.001, uTerrainTransitionTile);
    vec2 terrainRockUv = vTerrainFieldPos / max(0.001, uTerrainRockTile);
    vec3 terrainGroundColor = texture2D(uTerrainGroundAlbedo, terrainGroundUv).rgb;
    vec3 terrainGravelColor = texture2D(uTerrainGravelAlbedo, terrainTransitionUv).rgb;
    vec3 terrainRockColor = texture2D(uTerrainRockAlbedo, terrainRockUv).rgb;
    vec3 terrainMacro = texture2D(uTerrainRockAlbedo, vTerrainFieldPos / max(0.001, uTerrainPatchSize * 3.2)).rgb;
    terrainRockColor *= mix(vec3(0.72), terrainMacro * 1.22, 0.34);
    vec3 terrainColor = terrainGroundColor * terrainGround + terrainGravelColor * terrainGravel + terrainRockColor * terrainRock;
    if (uTerrainDebugView == 1) terrainColor = terrainWeights;
    else if (uTerrainDebugView == 2) terrainColor = terrainGroundColor;
    else if (uTerrainDebugView == 3) terrainColor = terrainGravelColor;
    else if (uTerrainDebugView == 4) terrainColor = terrainRockColor;
    else if (uTerrainDebugView == 5) terrainColor = vec3(terrainAlphaMask(terrainWeights));
    diffuseColor.rgb *= terrainColor * uTerrainBiomeTint;
`;

export const MORPH_TERRAIN_ROUGHNESS_FRAGMENT = `
    float roughnessFactor = roughness;
    vec3 terrainRoughWeights = terrainLayerWeights();
    float terrainRockRough = terrainRoughWeights.z;
    float terrainGravelRough = terrainRoughWeights.y;
    vec2 terrainGroundRoughUv = vTerrainFieldPos / max(0.001, uTerrainGroundTile);
    vec2 terrainTransitionRoughUv = vTerrainFieldPos / max(0.001, uTerrainTransitionTile);
    vec2 terrainRockRoughUv = vTerrainFieldPos / max(0.001, uTerrainRockTile);
    float terrainGroundRgh = texture2D(uTerrainGroundRoughness, terrainGroundRoughUv).g;
    float terrainGravelRgh = texture2D(uTerrainGravelRoughness, terrainTransitionRoughUv).g;
    float terrainRockRgh = texture2D(uTerrainRockRoughness, terrainRockRoughUv).g;
    float terrainRgh = mix(terrainGroundRgh, terrainRockRgh, terrainRockRough);
    terrainRgh = mix(terrainRgh, terrainGravelRgh, terrainGravelRough);
    // SeedThree uses a ~0.88 soil base and metalness 0. The map adds local
    // variation but may not turn terrain into polished reflective material.
    roughnessFactor = clamp(max(uTerrainRoughnessFloor, terrainRgh), uTerrainRoughnessFloor, 1.0);
`;

export const MORPH_TERRAIN_NORMAL_FRAGMENT = `
    vec3 terrainNormalWeights = terrainLayerWeights();
    float terrainRockNormalW = terrainNormalWeights.z;
    float terrainGravelNormalW = terrainNormalWeights.y;
    vec2 terrainGroundNormalUv = vTerrainFieldPos / max(0.001, uTerrainGroundTile);
    vec2 terrainTransitionNormalUv = vTerrainFieldPos / max(0.001, uTerrainTransitionTile);
    vec2 terrainRockNormalUv = vTerrainFieldPos / max(0.001, uTerrainRockTile);
    vec3 terrainGroundN = texture2D(uTerrainGroundNormal, terrainGroundNormalUv).xyz * 2.0 - 1.0;
    vec3 terrainGravelN = texture2D(uTerrainGravelNormal, terrainTransitionNormalUv).xyz * 2.0 - 1.0;
    vec3 terrainRockN = texture2D(uTerrainRockNormal, terrainRockNormalUv).xyz * 2.0 - 1.0;
    vec3 terrainMapN = normalize(mix(terrainGroundN, terrainRockN, terrainRockNormalW));
    terrainMapN = normalize(mix(terrainMapN, terrainGravelN, terrainGravelNormalW));
    terrainMapN.xy *= uTerrainNormalStrength;
    mat3 terrainTbn = terrainTangentFrame(-vViewPosition, normal, terrainGroundNormalUv);
    normal = normalize(terrainTbn * terrainMapN);
`;

// ShaderLib may inject OPAQUE for the physical shader variant and force alpha
// back to 1. Environment PBR deliberately obeys the shared MorphMesh opacity.
export const MORPH_TERRAIN_OPACITY_FRAGMENT = `
float morphSurfaceAlpha = clamp(uMorphSurfaceOpacity, 0.0, 1.0);
if (uTerrainAlphaEnabled == 1) {
    float terrainMaskAlpha = terrainAlphaMask(terrainWeights);
    if (uTerrainAlphaMode == 0) {
        if (terrainMaskAlpha < 0.5) discard;
    } else {
        morphSurfaceAlpha *= terrainMaskAlpha;
    }
}
if (uMorphOpacityComposite == 1) {
    // Ordered screen-door transparency writes depth. Folded/double-sided
    // terrain therefore does not become denser where several faces overlap.
    if (morphSurfaceAlpha <= morphBayer4(gl_FragCoord.xy)) discard;
    morphSurfaceAlpha = 1.0;
}
// Opacity is an editor/display fade, not physical glass. Blend an LDR-safe
// radiance while faded so a large directional-light HDR value cannot become a
// white veil over a black night sky after alpha blending.
float morphHdrRestore = smoothstep(0.94, 1.0, morphSurfaceAlpha);
vec3 morphAlphaSafeLight = mix(
    min(outgoingLight, vec3(1.0)),
    outgoingLight,
    morphHdrRestore
);
diffuseColor.a = morphSurfaceAlpha;
#ifdef USE_TRANSMISSION
    diffuseColor.a *= material.transmissionAlpha;
#endif
gl_FragColor = vec4(morphAlphaSafeLight, diffuseColor.a);
`;
