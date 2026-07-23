import * as THREE from "three";

import type { HeroLabAssetProfile } from "./HeroLabConfig";
import {
    collectExpandedTriangleStripCardRuns,
    reconstructNonIndexedQuadSourceIds,
} from "./HeroLabQuadCardTopology";
import { getRuntimeDefaultVisualConfig } from "../../Components/AssetProfiles/RuntimeAssetDefaults";

export const HERO_LAB_VISUAL_CONFIG_KEY = "hero_lab_visual_config";

export type HeroLabVisualPreset = "source" | "balanced" | "quality" | "custom";
export type HeroLabUv2DraftMode = "copy_uv0" | "quad_cards" | "direction_debug" | "fur_noise";
export type HeroLabUv2AlphaSource = "alpha" | "luma";

export type HeroLabUv2DraftConfig = {
    enabled: boolean;
    target: string;
    mode: HeroLabUv2DraftMode;
    manualMode: boolean;
    overwrite: boolean;
    textureRepeatX: number;
    textureRepeatY: number;
    textureRotation: number;
    textureOffsetX: number;
    textureOffsetY: number;
    alphaSource: HeroLabUv2AlphaSource;
    invert: boolean;
    opacity: number;
    alphaTest: number;
    strength: number;
    alphaStrength: number;
    darken: number;
    brighten: number;
};

export type HeroLabPerformanceConfig = {
    enabled: boolean;
    preset: HeroLabVisualPreset;
    opacity: number;
    alphaTest: number;
    depthWrite: boolean;
    roughness: number;
    specularIntensity: number;
    emissiveIntensity: number;
    transmission: number;
    thickness: number;
    bumpScale: number;
    edgeGlow: number;
    sparkle: number;
};

export type HeroLabVisualConfig = {
    assetId: string;
    enabled: boolean;
    performance: HeroLabPerformanceConfig;
    uv2Draft: HeroLabUv2DraftConfig;
};

export type HeroLabVisualRuntime = {
    profile: string;
    uv2_status: string;
    uv0_meshes: number;
    uv2_meshes: number;
    uv2_generated: number;
    uv2_targets: number;
    material_patches: number;
};

type MaterialBase = {
    opacity?: number;
    transparent?: boolean;
    alphaTest?: number;
    depthWrite?: boolean;
    roughness?: number;
    metalness?: number;
    emissiveIntensity?: number;
    specularIntensity?: number;
    transmission?: number;
    thickness?: number;
    bumpScale?: number;
};

const UV2_DRAFT_TEXTURES: Record<string, string> = {
    sparrow: "/assets/sun_fly/05- Eurasian.Tree.Sparrow/runtime/89b17bf3d6db4409890e7d6c7b06bb55_A_UV2_TreeSparrow_subsur.png",
    platypus: "/assets/sun_fly/05- Platypus/70e7793585174ed0a9d85654934da483_A_Uv2_Platypus_bump.png",
    cheetah: "/assets/sun_fly/08- Cheetah/runtime/4620b94082854d33bcfa4884cd1b6af4_R_uv2_Cheetah_bump.png",
};

const textureLoader = new THREE.TextureLoader();

export const HERO_LAB_VISUAL_PRESET_OPTIONS = {
    source: "source",
    balanced: "balanced",
    quality: "quality",
    custom: "custom",
};

export const HERO_LAB_UV2_MODE_OPTIONS = {
    "fur noise": "fur_noise",
    "direction debug": "direction_debug",
    "copy uv0": "copy_uv0",
    "quad cards": "quad_cards",
};

export const HERO_LAB_UV2_ALPHA_OPTIONS = {
    alpha: "alpha",
    luma: "luma",
};

export function createHeroLabVisualDefaults(assetId = "bird"): HeroLabVisualConfig {
    const isJellyfish = /jellyfish/.test(assetId);
    const defaults: HeroLabVisualConfig = {
        assetId,
        enabled: true,
        performance: {
            enabled: true,
            preset: "quality",
            opacity: isJellyfish ? 0.74 : 1,
            alphaTest: isJellyfish ? 0.02 : 0,
            depthWrite: false,
            roughness: isJellyfish ? 0.28 : assetId === "whale" ? 0.54 : 0.72,
            specularIntensity: isJellyfish ? 0.85 : 0.45,
            emissiveIntensity: isJellyfish ? 0.72 : 1,
            transmission: isJellyfish ? 0.46 : 0,
            thickness: isJellyfish ? 0.34 : 0,
            bumpScale: isJellyfish ? 0.045 : 0.035,
            edgeGlow: isJellyfish ? 0.62 : 0.08,
            sparkle: isJellyfish ? 0.36 : 0,
        },
        uv2Draft: {
            enabled: false,
            target: "fur|feather|wing",
            mode: "copy_uv0",
            manualMode: false,
            overwrite: false,
            textureRepeatX: 1,
            textureRepeatY: 1,
            textureRotation: 0,
            textureOffsetX: 0,
            textureOffsetY: 0,
            alphaSource: "alpha",
            invert: false,
            opacity: 1,
            alphaTest: 0.08,
            strength: 0.28,
            alphaStrength: 0.12,
            darken: 0.16,
            brighten: 0.26,
        },
    };

    if (assetId === "sparrow") {
        defaults.uv2Draft = {
            ...defaults.uv2Draft,
            enabled: true,
            target: "feather|wing",
            mode: "copy_uv0",
            alphaSource: "luma",
            alphaTest: 0.04,
            strength: 0.34,
            alphaStrength: 0.16,
        };
    }

    if (assetId === "platypus") {
        defaults.uv2Draft = {
            ...defaults.uv2Draft,
            enabled: true,
            target: "fur",
            mode: "copy_uv0",
            textureRepeatX: 2,
            textureRepeatY: 3,
            alphaSource: "luma",
            alphaTest: 0.16,
            strength: 0.48,
            alphaStrength: 0.36,
            darken: 0.22,
            brighten: 0.42,
        };
    }

    if (assetId === "cheetah") {
        defaults.uv2Draft = {
            ...defaults.uv2Draft,
            enabled: true,
            target: "fur_0",
            mode: "fur_noise",
            overwrite: true,
            textureRepeatX: 1,
            textureRepeatY: 1,
            textureRotation: 0,
            alphaSource: "alpha",
            opacity: 0.58,
            alphaTest: 0.015,
            strength: 0.64,
            alphaStrength: 0.72,
            darken: 0.08,
            brighten: 0.2,
        };
    }

    if (assetId === "whale") {
        defaults.performance = {
            ...defaults.performance,
            depthWrite: true,
            roughness: 0.48,
            specularIntensity: 0.7,
            bumpScale: 0.07,
            edgeGlow: 0.08,
            sparkle: 0,
        };
        defaults.uv2Draft.enabled = false;
        defaults.uv2Draft.target = "";
    }

    if (assetId === "bird") {
        defaults.uv2Draft.enabled = false;
        defaults.uv2Draft.target = "feather";
    }

    const assetDefaults = getRuntimeDefaultVisualConfig(assetId);
    return assetDefaults ? deepMerge(defaults, assetDefaults) : defaults;
}

export function applyHeroLabPerformancePreset(config: HeroLabVisualConfig, preset: HeroLabVisualPreset) {
    config.performance.preset = preset;
    if (preset === "source" || preset === "custom") return config;

    const isJellyfish = /jellyfish/.test(config.assetId);
    const isWhale = config.assetId === "whale";
    const quality = createHeroLabVisualDefaults(config.assetId).performance;
    const next: HeroLabPerformanceConfig = {
        ...quality,
        enabled: config.performance.enabled,
        preset,
    };

    if (preset === "balanced") {
        if (isJellyfish) {
            Object.assign(next, {
                opacity: 0.66,
                alphaTest: 0.035,
                depthWrite: false,
                roughness: 0.38,
                specularIntensity: 0.62,
                emissiveIntensity: 0.42,
                transmission: 0.32,
                thickness: 0.22,
                bumpScale: 0.025,
                edgeGlow: 0.36,
                sparkle: 0.16,
            });
        } else if (isWhale) {
            Object.assign(next, {
                alphaTest: 0.18,
                depthWrite: true,
                roughness: 0.58,
                specularIntensity: 0.48,
                bumpScale: 0.045,
                edgeGlow: 0.03,
                sparkle: 0,
            });
        } else {
            Object.assign(next, {
                roughness: 0.72,
                specularIntensity: 0.42,
                emissiveIntensity: 1,
                bumpScale: 0.025,
                edgeGlow: 0,
                sparkle: 0,
            });
        }
    }

    config.performance = next;
    return config;
}

export function normalizeHeroLabVisualConfig(source: any, assetId: string): HeroLabVisualConfig {
    const def = createHeroLabVisualDefaults(assetId);
    const resetForAsset = !source || typeof source !== "object" || source.assetId !== assetId;
    const config = resetForAsset ? def : deepMerge(def, source);
    config.assetId = assetId;
    config.enabled = config.enabled !== false;
    config.performance.enabled = config.performance.enabled !== false;
    config.performance.preset = normalizeOption(config.performance.preset, def.performance.preset, HERO_LAB_VISUAL_PRESET_OPTIONS);
    config.performance.opacity = clamp(config.performance.opacity, def.performance.opacity, 0, 1);
    config.performance.alphaTest = clamp(config.performance.alphaTest, def.performance.alphaTest, 0, 1);
    config.performance.depthWrite = config.performance.depthWrite === true;
    config.performance.roughness = clamp(config.performance.roughness, def.performance.roughness, 0, 1);
    config.performance.specularIntensity = clamp(config.performance.specularIntensity, def.performance.specularIntensity, 0, 3);
    config.performance.emissiveIntensity = clamp(config.performance.emissiveIntensity, def.performance.emissiveIntensity, 0, 5);
    config.performance.transmission = clamp(config.performance.transmission, def.performance.transmission, 0, 1);
    config.performance.thickness = clamp(config.performance.thickness, def.performance.thickness, 0, 2);
    config.performance.bumpScale = clamp(config.performance.bumpScale, def.performance.bumpScale, 0, 0.35);
    config.performance.edgeGlow = clamp(config.performance.edgeGlow, def.performance.edgeGlow, 0, 3);
    config.performance.sparkle = clamp(config.performance.sparkle, def.performance.sparkle, 0, 3);

    config.uv2Draft.enabled = config.uv2Draft.enabled === true;
    config.uv2Draft.target = typeof config.uv2Draft.target === "string" ? config.uv2Draft.target : def.uv2Draft.target;
    config.uv2Draft.mode = normalizeOption(config.uv2Draft.mode, def.uv2Draft.mode, HERO_LAB_UV2_MODE_OPTIONS);
    config.uv2Draft.manualMode = config.uv2Draft.manualMode === true;
    config.uv2Draft.overwrite = config.uv2Draft.overwrite === true;
    config.uv2Draft.textureRepeatX = clamp(config.uv2Draft.textureRepeatX, def.uv2Draft.textureRepeatX, 0.05, 64);
    config.uv2Draft.textureRepeatY = clamp(config.uv2Draft.textureRepeatY, def.uv2Draft.textureRepeatY, 0.05, 64);
    config.uv2Draft.textureRotation = clamp(config.uv2Draft.textureRotation, def.uv2Draft.textureRotation, -180, 180);
    config.uv2Draft.textureOffsetX = clamp(config.uv2Draft.textureOffsetX, def.uv2Draft.textureOffsetX, -10, 10);
    config.uv2Draft.textureOffsetY = clamp(config.uv2Draft.textureOffsetY, def.uv2Draft.textureOffsetY, -10, 10);
    config.uv2Draft.alphaSource = normalizeOption(config.uv2Draft.alphaSource, def.uv2Draft.alphaSource, HERO_LAB_UV2_ALPHA_OPTIONS);
    config.uv2Draft.invert = config.uv2Draft.invert === true;
    config.uv2Draft.opacity = clamp(config.uv2Draft.opacity, def.uv2Draft.opacity, 0, 1);
    config.uv2Draft.alphaTest = clamp(config.uv2Draft.alphaTest, def.uv2Draft.alphaTest, 0, 1);
    config.uv2Draft.strength = clamp(config.uv2Draft.strength, def.uv2Draft.strength, 0, 1);
    config.uv2Draft.alphaStrength = clamp(config.uv2Draft.alphaStrength, def.uv2Draft.alphaStrength, 0, 1);
    config.uv2Draft.darken = clamp(config.uv2Draft.darken, def.uv2Draft.darken, 0, 1);
    config.uv2Draft.brighten = clamp(config.uv2Draft.brighten, def.uv2Draft.brighten, 0, 1);
    migrateCheetahUvDraft(config, source);
    return config;
}

function migrateCheetahUvDraft(config: HeroLabVisualConfig, source: any) {
    if (config.assetId !== "cheetah") return;
    const savedDraft = source?.uv2Draft;
    if (config.uv2Draft.manualMode) return;
    const isOldDraft = savedDraft?.target === "fur" || savedDraft?.mode === "direction_debug";
    if (!isOldDraft) return;
    Object.assign(config.uv2Draft, {
        enabled: true,
        target: "fur_0",
        mode: "fur_noise" as HeroLabUv2DraftMode,
        overwrite: true,
        textureRepeatX: 1,
        textureRepeatY: 1,
        textureRotation: 0,
        textureOffsetX: 0,
        textureOffsetY: 0,
        invert: false,
        opacity: 0.58,
        alphaTest: 0.015,
        strength: 0.64,
        alphaStrength: 0.72,
        darken: 0.08,
        brighten: 0.2,
    });
}

export function createHeroLabVisualRuntime(): HeroLabVisualRuntime {
    return {
        profile: "source",
        uv2_status: "off",
        uv0_meshes: 0,
        uv2_meshes: 0,
        uv2_generated: 0,
        uv2_targets: 0,
        material_patches: 0,
    };
}

export function applyHeroLabVisualProfile(
    asset: HeroLabAssetProfile,
    scene: THREE.Object3D,
    config: HeroLabVisualConfig,
): HeroLabVisualRuntime {
    const runtime = createHeroLabVisualRuntime();
    const usesCharacterDetails = usesProductionMaterialDetails(asset.id);
    runtime.profile = usesCharacterDetails
        ? "character-details"
        : config.enabled && config.performance.enabled ? config.performance.preset : "source";
    collectUvStats(scene, runtime);

    if (!config.enabled) {
        runtime.uv2_status = runtime.uv2_meshes > 0 ? "source uv2" : "source uv0";
        return runtime;
    }

    if (!usesCharacterDetails && config.performance.enabled && config.performance.preset !== "source") {
        runtime.material_patches += applyPerformanceProfile(asset.id, scene, config.performance);
    }

    if (config.uv2Draft.enabled) {
        runtime.material_patches += applyUv2DraftProfile(asset.id, scene, config.uv2Draft, runtime);
    }

    collectUvStats(scene, runtime);
    if (runtime.uv2_generated > 0) {
        runtime.uv2_status = `draft ${config.uv2Draft.mode}`;
    } else if (runtime.uv2_meshes > 0) {
        runtime.uv2_status = "source uv2";
    } else if (config.uv2Draft.enabled) {
        runtime.uv2_status = "uv2 draft no target";
    } else {
        runtime.uv2_status = "uv0 only";
    }
    return runtime;
}

function usesProductionMaterialDetails(assetId: string) {
    return assetId === "bird"
        || assetId === "whale"
        || assetId === "cheetah"
        || assetId === "purple_jellyfish"
        || assetId === "moon_jellyfish";
}

export function getHeroLabUv2DraftTexturePath(assetId: string) {
    return UV2_DRAFT_TEXTURES[assetId] || "";
}

function applyPerformanceProfile(assetId: string, scene: THREE.Object3D, config: HeroLabPerformanceConfig) {
    if (/jellyfish/.test(assetId)) return applyJellyfishPerformance(scene, config);
    if (assetId === "whale") return applyWhalePerformance(scene, config);
    return applyAnimalPerformance(assetId, scene, config);
}

function applyJellyfishPerformance(scene: THREE.Object3D, config: HeroLabPerformanceConfig) {
    let patched = 0;
    scene.traverse((object: any) => {
        if (!object?.material) return;
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        object.material = materials.map((material: THREE.Material) => {
            patched++;
            return createJellyfishMaterial(material, config);
        });
        if (object.material.length === 1) object.material = object.material[0];
        object.renderOrder = 30 + getJellyfishRenderOrder(object.material);
    });
    return patched;
}

function createJellyfishMaterial(material: THREE.Material, config: HeroLabPerformanceConfig) {
    const source = ((material as any).userData?.heroLabSourceMaterial as THREE.Material | undefined) || material;
    const src = source as any;
    const name = source.name || "jellyfish";
    const lower = name.toLowerCase();
    const isHeart = lower.includes("heart");
    const isInside = lower.includes("skin_in");
    const isArm = lower.includes("arms") || lower.includes("tentacles");
    const bumpSource = src.normalMap || src.bumpMap || src.roughnessMap || src.metalnessMap || null;
    const opacity = isHeart ? Math.min(1, config.opacity + 0.24) : config.opacity;
    const transparent = !isHeart || opacity < 0.98;
    const mat = new THREE.MeshPhysicalMaterial({
        name,
        color: src.color?.clone?.() ?? new THREE.Color(1, 1, 1),
        map: src.map ?? null,
        alphaMap: src.alphaMap ?? src.map ?? null,
        normalMap: src.normalMap ?? null,
        bumpMap: bumpSource,
        bumpScale: config.bumpScale,
        emissive: src.emissive?.clone?.() ?? new THREE.Color(isHeart ? 0.2 : 0.08, 0.1, 0.18),
        emissiveMap: src.emissiveMap ?? null,
        emissiveIntensity: isHeart ? config.emissiveIntensity * 0.45 : config.emissiveIntensity,
        roughness: isHeart ? Math.min(0.72, config.roughness + 0.24) : config.roughness,
        metalness: 0,
        specularIntensity: config.specularIntensity,
        clearcoat: isHeart ? 0.18 : Math.min(1, 0.48 + config.specularIntensity * 0.12),
        clearcoatRoughness: isHeart ? 0.28 : 0.12,
        transmission: isHeart ? 0 : config.transmission,
        thickness: isHeart ? 0 : config.thickness,
        ior: 1.16,
        attenuationColor: new THREE.Color(0.62, 0.82, 1),
        attenuationDistance: 1.8,
        transparent,
        opacity,
        alphaTest: isHeart ? 0 : config.alphaTest,
        depthWrite: isHeart ? !transparent : config.depthWrite,
        side: isInside ? THREE.BackSide : isArm ? THREE.DoubleSide : THREE.FrontSide,
        premultipliedAlpha: false,
    } as any);
    (mat as any).iridescence = isHeart ? 0.05 : Math.min(0.75, 0.18 + config.sparkle * 0.18);
    (mat as any).iridescenceIOR = 1.3;
    (mat as any).iridescenceThicknessRange = [70, 210];
    mat.depthTest = true;
    mat.userData.heroLabSourceMaterial = source;
    mat.userData.heroLabPreserveSide = true;
    mat.userData.heroLabProfileSide = mat.side;
    (mat as any).forceSinglePass = isArm;
    patchJellyfishSurface(mat, config, isHeart);
    return mat;
}

function patchJellyfishSurface(material: THREE.Material, config: HeroLabPerformanceConfig, isHeart: boolean) {
    const mat = material as any;
    const baseCompile = mat.userData?.heroLabJellyBaseOnBeforeCompile || material.onBeforeCompile;
    const baseKey = mat.userData?.heroLabJellyBaseProgramKey || material.customProgramCacheKey;
    mat.userData = mat.userData || {};
    mat.userData.heroLabJellyBaseOnBeforeCompile = baseCompile;
    mat.userData.heroLabJellyBaseProgramKey = baseKey;

    const edgeGlow = isHeart ? config.edgeGlow * 0.25 : config.edgeGlow;
    const sparkle = isHeart ? config.sparkle * 0.2 : config.sparkle;
    const patchKey = `jelly:${edgeGlow}:${sparkle}:${config.emissiveIntensity}:${config.specularIntensity}`;

    material.onBeforeCompile = (shader, renderer) => {
        shader.uniforms.heroLabJellyEdgeGlow = { value: edgeGlow };
        shader.uniforms.heroLabJellySparkle = { value: sparkle };
        shader.uniforms.heroLabJellyLight = { value: config.specularIntensity };
        shader.fragmentShader = shader.fragmentShader.replace(
            "#include <map_pars_fragment>",
            `
            #include <map_pars_fragment>
            uniform float heroLabJellyEdgeGlow;
            uniform float heroLabJellySparkle;
            uniform float heroLabJellyLight;
            `,
        );
        shader.fragmentShader = shader.fragmentShader.replace(
            "#include <output_fragment>",
            `
            float heroLabFacing = abs(dot(normalize(normal), normalize(vViewPosition)));
            float heroLabEdge = pow(1.0 - clamp(heroLabFacing, 0.0, 1.0), 2.35);
            float heroLabSpark = 0.0;
            #ifdef USE_MAP
                vec2 heroLabUv = vMapUv * vec2(42.0, 88.0);
                float heroLabHash = fract(sin(dot(floor(heroLabUv), vec2(12.9898, 78.233))) * 43758.5453);
                heroLabSpark = smoothstep(0.82, 1.0, heroLabHash) * smoothstep(0.28, 1.0, heroLabEdge + 0.2);
            #endif
            outgoingLight += vec3(0.50, 0.78, 1.0) * heroLabEdge * heroLabJellyEdgeGlow;
            outgoingLight += vec3(0.86, 0.96, 1.0) * heroLabSpark * heroLabJellySparkle * heroLabJellyLight;
            #include <output_fragment>
            `,
        );

        if (typeof baseCompile === "function") {
            baseCompile.call(material, shader, renderer);
        }
    };

    material.customProgramCacheKey = () => {
        const base = typeof baseKey === "function" ? baseKey.call(material) : "";
        return `${base}|${patchKey}`;
    };
    material.needsUpdate = true;
}

function getJellyfishRenderOrder(material: THREE.Material | THREE.Material[]) {
    const materials = Array.isArray(material) ? material : [material];
    return Math.min(...materials.map((item) => {
        const name = (item.name || "").toLowerCase();
        if (name.includes("skin_in")) return 0;
        if (name.includes("heart")) return 1;
        if (name.includes("arms") || name.includes("tentacles")) return 2;
        if (name.includes("skin_out")) return 3;
        return 2;
    }));
}

function applyWhalePerformance(scene: THREE.Object3D, config: HeroLabPerformanceConfig) {
    let patched = 0;
    scene.traverse((object: any) => {
        if (!object?.material) return;
        forEachMaterial(object.material, (material) => {
            const base = rememberMaterialBase(material);
            const mat = material as any;
            const name = `${material.name || object.name || ""}`.toLowerCase();
            const isEye = name.includes("eye");
            mat.transparent = false;
            mat.opacity = base.opacity ?? 1;
            mat.alphaTest = Math.max(0.35, config.alphaTest);
            mat.depthWrite = true;
            mat.depthTest = true;
            mat.side = THREE.FrontSide;
            mat.userData = mat.userData || {};
            mat.userData.heroLabPreserveSide = true;
            mat.userData.heroLabProfileSide = mat.side;
            mat.roughness = isEye ? Math.min(0.22, config.roughness) : config.roughness;
            mat.metalness = 0;
            if ("specularIntensity" in mat) mat.specularIntensity = isEye ? Math.max(1.0, config.specularIntensity) : config.specularIntensity;
            if ("clearcoat" in mat && isEye) mat.clearcoat = 0.7;
            if ("clearcoatRoughness" in mat && isEye) mat.clearcoatRoughness = 0.08;
            if ("bumpScale" in mat) mat.bumpScale = config.bumpScale;
            if (mat.normalScale?.setScalar) mat.normalScale.setScalar(Math.max(0.2, config.bumpScale * 18));
            material.needsUpdate = true;
            patched++;
        });
    });
    return patched;
}

function applyAnimalPerformance(assetId: string, scene: THREE.Object3D, config: HeroLabPerformanceConfig) {
    let patched = 0;
    scene.traverse((object: any) => {
        if (!object?.material) return;
        const name = `${object.name || ""}`.toLowerCase();
        forEachMaterial(object.material, (material) => {
            const base = rememberMaterialBase(material);
            const mat = material as any;
            mat.opacity = base.opacity ?? 1;
            mat.alphaTest = base.alphaTest ?? 0;
            mat.transparent = base.transparent ?? false;
            mat.depthWrite = base.depthWrite ?? true;
            if ("roughness" in mat) {
                mat.roughness = /eye|lens/.test(name) ? Math.min(0.24, config.roughness) : config.roughness;
            }
            if ("metalness" in mat) mat.metalness = 0;
            if ("specularIntensity" in mat) mat.specularIntensity = /eye|lens/.test(name) ? Math.max(0.8, config.specularIntensity) : config.specularIntensity;
            if (/lens/.test(name)) {
                mat.transparent = true;
                mat.opacity = Math.min(0.34, config.opacity);
                mat.depthWrite = false;
            }
            if ((assetId === "sparrow" || assetId === "platypus" || assetId === "cheetah") && /fur|feather/.test(name)) {
                mat.roughness = Math.max(0.78, config.roughness);
            }
            material.needsUpdate = true;
            patched++;
        });
    });
    return patched;
}

function applyUv2DraftProfile(
    assetId: string,
    scene: THREE.Object3D,
    config: HeroLabUv2DraftConfig,
    runtime: HeroLabVisualRuntime,
) {
    const texturePath = getHeroLabUv2DraftTexturePath(assetId);
    if (!texturePath || !config.target.trim()) return 0;

    let targetRe: RegExp;
    try {
        targetRe = new RegExp(config.target, "i");
    } catch {
        targetRe = /fur|feather|wing/i;
    }

    let patched = 0;
    scene.traverse((object: any) => {
        if (!object?.isMesh || !object.geometry || !targetRe.test(`${object.name || ""}`)) return;
        runtime.uv2_targets++;
        const uv2Result = ensureDraftUv2(object, config);
        if (uv2Result === "generated") runtime.uv2_generated++;
        if (!object.material) return;

        const texture = createDraftTexture(texturePath, config, uv2Result !== "none");
        forEachMaterial(object.material, (material) => {
            rememberMaterialBase(material);
            applyDraftTextureToMaterial(material, texture, config, uv2Result !== "none");
            patched++;
        });
    });
    return patched;
}

function ensureDraftUv2(mesh: any, config: HeroLabUv2DraftConfig): "existing" | "generated" | "none" {
    let geometry = mesh.geometry as THREE.BufferGeometry | undefined;
    if (!geometry?.attributes?.position) return "none";
    const usesQuadCards = config.mode === "quad_cards" || config.mode === "direction_debug" || config.mode === "fur_noise";
    if (geometry.attributes.uv2 && !config.overwrite) {
        if (!geometry.attributes.heroLabUv2) {
            geometry.setAttribute("heroLabUv2", cloneUvAttribute(geometry.attributes.uv2 as THREE.BufferAttribute));
        }
        return "existing";
    }

    if ((geometry as any).index && usesQuadCards) {
        const sourceIndex = geometry.index!;
        const sourceVertexIds = new Uint32Array(sourceIndex.count);
        for (let i = 0; i < sourceIndex.count; i++) {
            sourceVertexIds[i] = sourceIndex.getX(i);
        }
        geometry = geometry.toNonIndexed();
        // Preserve real source connectivity for the card diagnostic. Grouping
        // every six expanded vertices is incorrect for this asset: a portion
        // of its two-triangle cards is not consecutive in the index buffer.
        geometry.userData.heroLabSourceVertexIds = sourceVertexIds;
        mesh.geometry = geometry;
    } else if (!(geometry as any).userData?.heroLabCloned) {
        geometry = geometry.clone();
        geometry.userData.heroLabCloned = true;
        mesh.geometry = geometry;
    }

    const position = geometry.attributes.position;
    if (usesQuadCards) {
        const savedSourceIds = geometry.userData?.heroLabSourceVertexIds as ArrayLike<number> | undefined;
        if (geometry.index == null && savedSourceIds?.length !== position.count) {
            const reconstructed = reconstructNonIndexedQuadSourceIds(position);
            geometry.userData.heroLabSourceVertexIds = reconstructed.sourceIds;
            geometry.userData.heroLabReconstructedCardCount = reconstructed.cardCount;
        }
    }
    const count = position.count;
    const uv2 = new Float32Array(count * 2);
    const uv0 = geometry.attributes.uv;

    if (config.mode === "copy_uv0" && uv0) {
        for (let i = 0; i < count; i++) {
            uv2[i * 2] = uv0.getX(i);
            uv2[i * 2 + 1] = uv0.getY(i);
        }
    } else {
        for (let i = 0; i < count; i += 6) {
            writeQuadUv(uv2, i, count);
        }
        const sourceVertexIds = geometry.userData?.heroLabSourceVertexIds as ArrayLike<number> | undefined;
        if (usesQuadCards && sourceVertexIds?.length === count) {
            geometry.userData.heroLabQuadCardCount = writeConnectedQuadCardUv(
                uv2,
                position as THREE.BufferAttribute,
                sourceVertexIds,
            );
        }
    }

    const uv2Attribute = new THREE.BufferAttribute(uv2, 2);
    geometry.setAttribute("uv2", uv2Attribute);
    geometry.setAttribute("heroLabUv2", cloneUvAttribute(uv2Attribute));
    geometry.attributes.uv2.needsUpdate = true;
    geometry.attributes.heroLabUv2.needsUpdate = true;
    return "generated";
}

function cloneUvAttribute(attribute: THREE.BufferAttribute) {
    return new THREE.BufferAttribute(new Float32Array(attribute.array as ArrayLike<number>), 2);
}

function writeQuadUv(buffer: Float32Array, start: number, count: number) {
    const values = [
        [0, 0], [1, 0], [1, 1],
        [0, 0], [1, 1], [0, 1],
    ];
    const triValues = [
        [0, 0], [1, 0], [0.5, 1],
    ];
    const max = Math.min(count - start, 6);
    for (let i = 0; i < max; i++) {
        const src = max >= 6 ? values[i] : triValues[i % 3];
        buffer[(start + i) * 2] = src[0];
        buffer[(start + i) * 2 + 1] = src[1];
    }
}

/**
 * Reconstructs Cheetah's short TRIANGLE_STRIP ribbons from the source IDs.
 * GLTFLoader expands that strip into a triangle list but keeps its degenerate
 * separators, so the cards do not have to be consecutive six-vertex quads.
 * V=0 is closest to the body (red), V=1 is the outer edge (blue).
 */
function writeConnectedQuadCardUv(
    buffer: Float32Array,
    position: THREE.BufferAttribute,
    sourceVertexIds: ArrayLike<number>,
) {
    const sourceToOccurrence = new Map<number, number>();
    for (let occurrence = 0; occurrence < sourceVertexIds.length; occurrence++) {
        const sourceId = Number(sourceVertexIds[occurrence]);
        if (sourceToOccurrence.has(sourceId)) continue;
        sourceToOccurrence.set(sourceId, occurrence);
    }

    const stripRuns = collectExpandedTriangleStripCardRuns(sourceVertexIds);
    const cardGroups: number[][] = stripRuns
        ? stripRuns
            .filter((run) => (
                run.triangles >= 2
                && run.triangles <= 5
                && run.sourceIds.length === run.triangles + 2
            ))
            .map((run) => run.sourceIds)
        : collectDisconnectedQuadGroups(sourceVertexIds, sourceToOccurrence);

    if (cardGroups.length === 0) {
        return 0;
    }

    const bounds = new THREE.Box3().setFromBufferAttribute(position);
    const center = bounds.getCenter(new THREE.Vector3());
    const extent = bounds.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const minimumExtent = Math.max(1e-5, extent.length() * 0.0125);
    extent.set(
        Math.max(minimumExtent, extent.x),
        Math.max(minimumExtent, extent.y),
        Math.max(minimumExtent, extent.z),
    );
    const pointBySource = new Map<number, THREE.Vector3>();
    sourceToOccurrence.forEach((occurrence, sourceId) => {
        pointBySource.set(
            sourceId,
            new THREE.Vector3().fromBufferAttribute(position, occurrence),
        );
    });

    const uvBySource = new Map<number, readonly [number, number]>();
    let cardCount = 0;
    cardGroups.forEach((sourceIds) => {
        const sorted = sourceIds.slice().sort((a, b) => (
            normalizedRadiusSq(pointBySource.get(a)!, center, extent)
            - normalizedRadiusSq(pointBySource.get(b)!, center, extent)
        ));
        if (sourceIds.length > 4) {
            const radii = sourceIds.map((sourceId) => (
                normalizedRadiusSq(pointBySource.get(sourceId)!, center, extent)
            ));
            const minRadius = Math.min(...radii);
            const radiusRange = Math.max(1e-8, Math.max(...radii) - minRadius);
            sourceIds.forEach((sourceId, index) => {
                uvBySource.set(sourceId, [
                    index % 2,
                    (radii[index] - minRadius) / radiusRange,
                ]);
            });
            cardCount++;
            return;
        }
        let roots: [number, number] = [sorted[0], sorted[1]];
        let tips: [number, number] = [sorted[2], sorted[3]];
        const rootDelta = pointBySource.get(roots[1])!.clone().sub(pointBySource.get(roots[0])!);
        const rootAxis = dominantVectorAxis(rootDelta);
        if (pointBySource.get(roots[0])!.getComponent(rootAxis)
            > pointBySource.get(roots[1])!.getComponent(rootAxis)) {
            roots = [roots[1], roots[0]];
        }
        const direct = pointBySource.get(roots[0])!.distanceToSquared(pointBySource.get(tips[0])!)
            + pointBySource.get(roots[1])!.distanceToSquared(pointBySource.get(tips[1])!);
        const crossed = pointBySource.get(roots[0])!.distanceToSquared(pointBySource.get(tips[1])!)
            + pointBySource.get(roots[1])!.distanceToSquared(pointBySource.get(tips[0])!);
        if (crossed < direct) tips = [tips[1], tips[0]];
        uvBySource.set(roots[0], [0, 0]);
        uvBySource.set(roots[1], [1, 0]);
        uvBySource.set(tips[0], [0, 1]);
        uvBySource.set(tips[1], [1, 1]);
        cardCount++;
    });

    for (let occurrence = 0; occurrence < sourceVertexIds.length; occurrence++) {
        const uv = uvBySource.get(Number(sourceVertexIds[occurrence]));
        if (!uv) continue;
        buffer[occurrence * 2] = uv[0];
        buffer[occurrence * 2 + 1] = uv[1];
    }
    return cardCount;
}

function collectDisconnectedQuadGroups(
    sourceVertexIds: ArrayLike<number>,
    sourceToOccurrence: Map<number, number>,
) {
    let maxSourceId = 0;
    for (let i = 0; i < sourceVertexIds.length; i++) {
        maxSourceId = Math.max(maxSourceId, Number(sourceVertexIds[i]) || 0);
    }
    const parent = new Int32Array(maxSourceId + 1);
    for (let i = 0; i < parent.length; i++) parent[i] = i;
    const find = (value: number) => {
        let root = value;
        while (parent[root] !== root) root = parent[root];
        while (parent[value] !== value) {
            const next = parent[value];
            parent[value] = root;
            value = next;
        }
        return root;
    };
    const union = (a: number, b: number) => {
        const rootA = find(a);
        const rootB = find(b);
        if (rootA !== rootB) parent[rootB] = rootA;
    };
    for (let i = 0; i + 2 < sourceVertexIds.length; i += 3) {
        const a = Number(sourceVertexIds[i]);
        union(a, Number(sourceVertexIds[i + 1]));
        union(a, Number(sourceVertexIds[i + 2]));
    }
    const groups = new Map<number, number[]>();
    sourceToOccurrence.forEach((_occurrence, sourceId) => {
        const root = find(sourceId);
        const group = groups.get(root) ?? [];
        group.push(sourceId);
        groups.set(root, group);
    });
    const triangleCounts = new Map<number, number>();
    for (let i = 0; i + 2 < sourceVertexIds.length; i += 3) {
        const root = find(Number(sourceVertexIds[i]));
        triangleCounts.set(root, (triangleCounts.get(root) ?? 0) + 1);
    }
    return [...groups.entries()]
        .filter(([root, sourceIds]) => (
            sourceIds.length === 4 && triangleCounts.get(root) === 2
        ))
        .map(([, sourceIds]) => sourceIds);
}

function normalizedRadiusSq(point: THREE.Vector3, center: THREE.Vector3, extent: THREE.Vector3) {
    const x = (point.x - center.x) / extent.x;
    const y = (point.y - center.y) / extent.y;
    const z = (point.z - center.z) / extent.z;
    return x * x + y * y + z * z;
}

function dominantVectorAxis(vector: THREE.Vector3) {
    const x = Math.abs(vector.x);
    const y = Math.abs(vector.y);
    const z = Math.abs(vector.z);
    return y > x && y >= z ? 1 : z > x && z > y ? 2 : 0;
}

function createDraftTexture(path: string, config: HeroLabUv2DraftConfig, useUv2: boolean) {
    const texture = textureLoader.load(path);
    texture.colorSpace = THREE.NoColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(config.textureRepeatX, config.textureRepeatY);
    texture.rotation = THREE.MathUtils.degToRad(config.textureRotation);
    texture.center.set(0.5, 0.5);
    texture.offset.set(config.textureOffsetX, config.textureOffsetY);
    texture.flipY = false;
    (texture as any).channel = useUv2 ? 1 : 0;
    texture.needsUpdate = true;
    return texture;
}

function applyDraftTextureToMaterial(material: THREE.Material, texture: THREE.Texture, config: HeroLabUv2DraftConfig, useUv2: boolean) {
    const mat = material as any;
    const directionDebug = config.mode === "direction_debug";
    const furNoise = config.mode === "fur_noise";
    if (directionDebug) {
        mat.alphaMap = null;
        mat.transparent = false;
        mat.opacity = 1;
        mat.alphaTest = 0;
        mat.depthWrite = true;
        mat.side = THREE.DoubleSide;
    } else if (furNoise) {
        mat.alphaMap = null;
        mat.transparent = true;
        mat.opacity = 1;
        mat.alphaTest = config.alphaTest;
        mat.depthWrite = false;
        mat.side = THREE.DoubleSide;
    } else {
        mat.alphaMap = texture;
        mat.transparent = true;
        mat.opacity = config.opacity;
        mat.alphaTest = config.alphaTest;
        mat.depthWrite = config.alphaTest > 0.2;
    }
    if ("roughness" in mat) mat.roughness = Math.max(0.78, Number(mat.roughness ?? 0.8));
    if ("sheen" in mat) mat.sheen = Math.max(Number(mat.sheen ?? 0), 0.6);
    const shaderChanged = patchMaterialUv2Overlay(material, texture, config, useUv2);
    if (shaderChanged) material.needsUpdate = true;
}

function patchMaterialUv2Overlay(material: THREE.Material, texture: THREE.Texture, config: HeroLabUv2DraftConfig, useUv2: boolean) {
    const mat = material as any;
    const baseCompile = mat.userData?.heroLabBaseOnBeforeCompile || material.onBeforeCompile;
    const baseKey = mat.userData?.heroLabBaseProgramKey || material.customProgramCacheKey;
    mat.userData = mat.userData || {};
    mat.userData.heroLabBaseOnBeforeCompile = baseCompile;
    mat.userData.heroLabBaseProgramKey = baseKey;

    const patchKey = JSON.stringify({
        useUv2,
        mode: config.mode === "direction_debug" || config.mode === "fur_noise" ? config.mode : "texture",
    });

    updateMaterialUv2Uniforms(material, texture, config, useUv2);
    if (mat.userData.heroLabUv2PatchKey === patchKey) return false;
    mat.userData.heroLabUv2PatchKey = patchKey;

    material.onBeforeCompile = (shader, renderer) => {
        mat.userData.heroLabUv2Shader = shader;
        updateMaterialUv2Uniforms(material, texture, config, useUv2);

        if (useUv2) {
            shader.vertexShader = shader.vertexShader.replace(
                "#include <common>",
                "#include <common>\nattribute vec2 heroLabUv2;\nvarying vec2 vHeroLabUv2;",
            );
            shader.vertexShader = shader.vertexShader.replace(
                "#include <uv_vertex>",
                "#include <uv_vertex>\nvHeroLabUv2 = heroLabUv2;",
            );
            shader.fragmentShader = shader.fragmentShader.replace(
                "#include <common>",
                "#include <common>\nvarying vec2 vHeroLabUv2;",
            );
        }

        shader.fragmentShader = shader.fragmentShader.replace(
            "#include <map_pars_fragment>",
            `
            #include <map_pars_fragment>
            uniform sampler2D heroLabUv2Map;
            uniform float heroLabUv2Strength;
            uniform float heroLabUv2AlphaStrength;
            uniform float heroLabUv2Darken;
            uniform float heroLabUv2Brighten;
            uniform float heroLabUv2Invert;
            uniform float heroLabUv2AlphaSource;
            uniform float heroLabUv2UseUv2;
            uniform float heroLabUv2DirectionDebug;
            uniform float heroLabUv2FurNoise;
            uniform float heroLabUv2Opacity;
            uniform vec2 heroLabUv2Repeat;
            uniform vec2 heroLabUv2Offset;
            uniform float heroLabUv2Rotation;

            float heroLabHash21(vec2 p) {
                p = fract(p * vec2(123.34, 456.21));
                p += dot(p, p + 45.32);
                return fract(p.x * p.y);
            }

            vec2 heroLabTransformUv2(vec2 uv) {
                uv = uv * heroLabUv2Repeat + heroLabUv2Offset;
                vec2 centered = uv - vec2(0.5);
                float s = sin(heroLabUv2Rotation);
                float c = cos(heroLabUv2Rotation);
                centered = mat2(c, -s, s, c) * centered;
                return centered + vec2(0.5);
            }
            `,
        );
        shader.fragmentShader = shader.fragmentShader.replace(
            "#include <map_fragment>",
            `
            #include <map_fragment>
            ${useUv2 ? "vec2 heroLabUv = vHeroLabUv2;" : "vec2 heroLabUv = vMapUv;"}
            heroLabUv = heroLabTransformUv2(heroLabUv);
            if (heroLabUv2DirectionDebug > 0.5) {
                vec2 heroLabCellUv = clamp(heroLabUv, vec2(0.0), vec2(1.0));
                vec3 heroLabRoot = vec3(1.0, 0.08, 0.04);
                vec3 heroLabTip = vec3(0.02, 0.34, 1.0);
                vec3 heroLabDebugColor = mix(heroLabRoot, heroLabTip, heroLabCellUv.y);
                diffuseColor.rgb = heroLabDebugColor;
                diffuseColor.a = 1.0;
            } else if (heroLabUv2FurNoise > 0.5) {
                vec2 heroLabCellUv = clamp(heroLabUv, vec2(0.0), vec2(1.0));
                vec4 heroLabTexel = texture2D(heroLabUv2Map, fract(heroLabUv));
                float heroLabBlock = heroLabHash21(floor(heroLabCellUv * vec2(9.0, 13.0)));
                float heroLabFine = heroLabHash21(floor(heroLabCellUv * vec2(31.0, 37.0)));
                float heroLabStrand = sin(heroLabCellUv.y * 82.0 + heroLabCellUv.x * 16.0 + heroLabBlock * 6.2831) * 0.5 + 0.5;
                float heroLabEdgeX = smoothstep(0.02, 0.18, heroLabCellUv.x) * (1.0 - smoothstep(0.82, 0.98, heroLabCellUv.x));
                float heroLabEdgeY = smoothstep(0.01, 0.12, heroLabCellUv.y) * (1.0 - smoothstep(0.76, 0.98, heroLabCellUv.y));
                float heroLabMask = heroLabEdgeX * heroLabEdgeY;
                float heroLabNoise = clamp(heroLabTexel.r * 0.55 + heroLabBlock * 0.3 + heroLabFine * 0.15, 0.0, 1.0);
                float heroLabAlpha = heroLabMask * mix(0.42, 1.0, heroLabNoise) * mix(0.72, 1.0, heroLabStrand);
                vec3 heroLabFurDark = vec3(0.17, 0.11, 0.055);
                vec3 heroLabFurWarm = vec3(0.75, 0.52, 0.27);
                vec3 heroLabFurLight = vec3(0.98, 0.78, 0.44);
                vec3 heroLabFurColor = mix(heroLabFurDark, heroLabFurWarm, heroLabNoise);
                heroLabFurColor = mix(heroLabFurColor, heroLabFurLight, smoothstep(0.72, 1.0, heroLabStrand) * 0.22);
                diffuseColor.rgb = mix(diffuseColor.rgb, heroLabFurColor, heroLabUv2Strength);
                diffuseColor.a *= heroLabUv2Opacity * heroLabAlpha;
            } else {
                vec4 heroLabTexel = texture2D(heroLabUv2Map, fract(heroLabUv));
                float heroLabLuma = dot(heroLabTexel.rgb, vec3(0.299, 0.587, 0.114));
                float heroLabMask = mix(heroLabLuma, heroLabTexel.a, heroLabUv2AlphaSource);
                heroLabMask = mix(heroLabMask, 1.0 - heroLabMask, heroLabUv2Invert);
                float heroLabLine = smoothstep(0.05, 0.92, heroLabMask);
                float heroLabShade = mix(1.0 - heroLabUv2Darken, 1.0 + heroLabUv2Brighten, heroLabLine);
                diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * heroLabShade, heroLabUv2Strength);
                diffuseColor.a *= mix(1.0, heroLabLine, heroLabUv2AlphaStrength);
            }
            `,
        );

        if (typeof baseCompile === "function") {
            baseCompile.call(material, shader, renderer);
        }
    };
    material.customProgramCacheKey = () => {
        const base = typeof baseKey === "function" ? baseKey.call(material) : "";
        return `${base}|hero-lab-uv2:${patchKey}`;
    };
    return true;
}

function updateMaterialUv2Uniforms(material: THREE.Material, texture: THREE.Texture, config: HeroLabUv2DraftConfig, useUv2: boolean) {
    const shader = (material as any).userData?.heroLabUv2Shader;
    const uniforms = shader?.uniforms;
    if (!uniforms) return;
    setUniform(uniforms, "heroLabUv2Map", texture);
    setUniform(uniforms, "heroLabUv2Strength", config.strength);
    setUniform(uniforms, "heroLabUv2AlphaStrength", config.alphaStrength);
    setUniform(uniforms, "heroLabUv2Darken", config.darken);
    setUniform(uniforms, "heroLabUv2Brighten", config.brighten);
    setUniform(uniforms, "heroLabUv2Invert", config.invert ? 1 : 0);
    setUniform(uniforms, "heroLabUv2AlphaSource", config.alphaSource === "alpha" ? 1 : 0);
    setUniform(uniforms, "heroLabUv2UseUv2", useUv2 ? 1 : 0);
    setUniform(uniforms, "heroLabUv2DirectionDebug", config.mode === "direction_debug" ? 1 : 0);
    setUniform(uniforms, "heroLabUv2FurNoise", config.mode === "fur_noise" ? 1 : 0);
    setUniform(uniforms, "heroLabUv2Opacity", config.opacity);
    setUniform(uniforms, "heroLabUv2Repeat", new THREE.Vector2(config.textureRepeatX, config.textureRepeatY));
    setUniform(uniforms, "heroLabUv2Offset", new THREE.Vector2(config.textureOffsetX, config.textureOffsetY));
    setUniform(uniforms, "heroLabUv2Rotation", THREE.MathUtils.degToRad(config.textureRotation));
}

function setUniform(uniforms: Record<string, { value: any }>, key: string, value: any) {
    if (uniforms[key]) {
        uniforms[key].value = value;
    } else {
        uniforms[key] = { value };
    }
}

function collectUvStats(scene: THREE.Object3D, runtime: HeroLabVisualRuntime) {
    runtime.uv0_meshes = 0;
    runtime.uv2_meshes = 0;
    scene.traverse((object: any) => {
        if (!object?.isMesh || !object.geometry) return;
        if (object.geometry.attributes?.uv) runtime.uv0_meshes++;
        if (object.geometry.attributes?.uv2) runtime.uv2_meshes++;
    });
}

function forEachMaterial(material: THREE.Material | THREE.Material[], cb: (material: THREE.Material) => void) {
    const list = Array.isArray(material) ? material : [material];
    list.forEach((item) => item && cb(item));
}

function rememberMaterialBase(material: THREE.Material): MaterialBase {
    const mat = material as any;
    mat.userData = mat.userData || {};
    if (!mat.userData.heroLabMaterialBase) {
        mat.userData.heroLabMaterialBase = {
            opacity: mat.opacity,
            transparent: mat.transparent,
            alphaTest: mat.alphaTest,
            depthWrite: mat.depthWrite,
            roughness: mat.roughness,
            metalness: mat.metalness,
            emissiveIntensity: mat.emissiveIntensity,
            specularIntensity: mat.specularIntensity,
            transmission: mat.transmission,
            thickness: mat.thickness,
            bumpScale: mat.bumpScale,
        };
    }
    return mat.userData.heroLabMaterialBase;
}

function deepMerge<T>(base: T, source: any): T {
    if (!source || typeof source !== "object") return base;
    Object.keys(source).forEach((key) => {
        const value = source[key];
        if (value && typeof value === "object" && !Array.isArray(value) && (base as any)[key]) {
            deepMerge((base as any)[key], value);
        } else {
            (base as any)[key] = value;
        }
    });
    return base;
}

function normalizeOption<T extends string>(value: unknown, fallback: T, options: Record<string, string>): T {
    const allowed = new Set(Object.values(options));
    return allowed.has(String(value)) ? String(value) as T : fallback;
}

function clamp(value: unknown, fallback: number, min: number, max: number) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
}
