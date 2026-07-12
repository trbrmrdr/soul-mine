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
        uTerrainGroundTile: { value: material.ground_tile },
        uTerrainRockTile: { value: material.rock_tile },
        uTerrainSlopeStart: { value: material.slope_start },
        uTerrainSlopeEnd: { value: material.slope_end },
        uTerrainGeologyScale: { value: material.geology_scale },
        uTerrainGeologyStrength: { value: material.geology_strength },
        uTerrainGravelStrength: { value: material.gravel_strength },
        uTerrainNormalStrength: { value: material.normal_strength },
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
    if (uniforms.uTerrainGroundTile) uniforms.uTerrainGroundTile.value = material.ground_tile;
    if (uniforms.uTerrainRockTile) uniforms.uTerrainRockTile.value = material.rock_tile;
    if (uniforms.uTerrainSlopeStart) uniforms.uTerrainSlopeStart.value = material.slope_start;
    if (uniforms.uTerrainSlopeEnd) uniforms.uTerrainSlopeEnd.value = Math.max(material.slope_start + 0.001, material.slope_end);
    if (uniforms.uTerrainGeologyScale) uniforms.uTerrainGeologyScale.value = material.geology_scale;
    if (uniforms.uTerrainGeologyStrength) uniforms.uTerrainGeologyStrength.value = material.geology_strength;
    if (uniforms.uTerrainGravelStrength) uniforms.uTerrainGravelStrength.value = material.gravel_strength;
    if (uniforms.uTerrainNormalStrength) uniforms.uTerrainNormalStrength.value = material.normal_strength;
}

export const MORPH_TERRAIN_VERTEX_VARYINGS = `
varying vec2 vTerrainFieldPos;
varying float vTerrainSlope;
`;

export const MORPH_TERRAIN_VERTEX_ASSIGN = `
    vTerrainFieldPos = position.xz + uMeshFieldOffset + uTexture_offset;
    vTerrainSlope = clamp(1.0 - displacedNormal.y, 0.0, 1.0);
`;

export const MORPH_TERRAIN_FRAGMENT_HEADER = `
varying vec2 vTerrainFieldPos;
varying float vTerrainSlope;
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
uniform float uTerrainRockTile;
uniform float uTerrainSlopeStart;
uniform float uTerrainSlopeEnd;
uniform float uTerrainGeologyScale;
uniform float uTerrainGeologyStrength;
uniform float uTerrainGravelStrength;
uniform float uTerrainNormalStrength;
uniform vec3 uTerrainBiomeTint;

float terrainRockWeight() {
    float brush = texture2D(uTerrainBlendBrush, vTerrainFieldPos * uTerrainGeologyScale).r;
    float geology = (brush - 0.5) * uTerrainGeologyStrength;
    return smoothstep(uTerrainSlopeStart, max(uTerrainSlopeStart + 0.001, uTerrainSlopeEnd), vTerrainSlope + geology);
}

float terrainGravelWeight(float rockWeight) {
    float border = 4.0 * rockWeight * (1.0 - rockWeight);
    float brush = texture2D(uTerrainBlendBrush, vTerrainFieldPos * uTerrainGeologyScale * 1.73 + vec2(0.37, 0.71)).g;
    return clamp(border * mix(0.55, 1.0, brush) * uTerrainGravelStrength, 0.0, 1.0);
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
    float terrainRock = terrainRockWeight();
    float terrainGravel = terrainGravelWeight(terrainRock);
    vec2 terrainGroundUv = vTerrainFieldPos / max(0.001, uTerrainGroundTile);
    vec2 terrainRockUv = vTerrainFieldPos / max(0.001, uTerrainRockTile);
    vec3 terrainGroundColor = texture2D(uTerrainGroundAlbedo, terrainGroundUv).rgb;
    vec3 terrainGravelColor = texture2D(uTerrainGravelAlbedo, terrainGroundUv * 0.83).rgb;
    vec3 terrainRockColor = texture2D(uTerrainRockAlbedo, terrainRockUv).rgb;
    vec3 terrainMacro = texture2D(uTerrainRockAlbedo, vTerrainFieldPos * 0.011).rgb;
    terrainRockColor *= mix(vec3(0.72), terrainMacro * 1.22, 0.34);
    vec3 terrainColor = mix(terrainGroundColor, terrainRockColor, terrainRock);
    terrainColor = mix(terrainColor, terrainGravelColor, terrainGravel);
    diffuseColor.rgb *= terrainColor * uTerrainBiomeTint;
`;

export const MORPH_TERRAIN_ROUGHNESS_FRAGMENT = `
    float roughnessFactor = roughness;
    float terrainRockRough = terrainRockWeight();
    float terrainGravelRough = terrainGravelWeight(terrainRockRough);
    vec2 terrainGroundRoughUv = vTerrainFieldPos / max(0.001, uTerrainGroundTile);
    vec2 terrainRockRoughUv = vTerrainFieldPos / max(0.001, uTerrainRockTile);
    float terrainGroundRgh = texture2D(uTerrainGroundRoughness, terrainGroundRoughUv).g;
    float terrainGravelRgh = texture2D(uTerrainGravelRoughness, terrainGroundRoughUv * 0.83).g;
    float terrainRockRgh = texture2D(uTerrainRockRoughness, terrainRockRoughUv).g;
    float terrainRgh = mix(terrainGroundRgh, terrainRockRgh, terrainRockRough);
    terrainRgh = mix(terrainRgh, terrainGravelRgh, terrainGravelRough);
    roughnessFactor *= clamp(terrainRgh, 0.12, 1.0);
`;

export const MORPH_TERRAIN_NORMAL_FRAGMENT = `
    float terrainRockNormalW = terrainRockWeight();
    float terrainGravelNormalW = terrainGravelWeight(terrainRockNormalW);
    vec2 terrainGroundNormalUv = vTerrainFieldPos / max(0.001, uTerrainGroundTile);
    vec2 terrainRockNormalUv = vTerrainFieldPos / max(0.001, uTerrainRockTile);
    vec3 terrainGroundN = texture2D(uTerrainGroundNormal, terrainGroundNormalUv).xyz * 2.0 - 1.0;
    vec3 terrainGravelN = texture2D(uTerrainGravelNormal, terrainGroundNormalUv * 0.83).xyz * 2.0 - 1.0;
    vec3 terrainRockN = texture2D(uTerrainRockNormal, terrainRockNormalUv).xyz * 2.0 - 1.0;
    vec3 terrainMapN = normalize(mix(terrainGroundN, terrainRockN, terrainRockNormalW));
    terrainMapN = normalize(mix(terrainMapN, terrainGravelN, terrainGravelNormalW));
    terrainMapN.xy *= uTerrainNormalStrength;
    mat3 terrainTbn = terrainTangentFrame(-vViewPosition, normal, terrainGroundNormalUv);
    normal = normalize(terrainTbn * terrainMapN);
`;
