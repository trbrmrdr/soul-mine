import { Vector3 } from "three";

type Vec3Like = { x: number; y: number; z: number; };
type MountDefaults = {
    position: Vec3Like;
    rotation: Vec3Like;
    scale: number;
};

export type RuntimeAssetDefaults = {
    configSeed?: Record<string, unknown>;
    visual?: Record<string, unknown>;
    birdPerformanceDetails?: Record<string, unknown>;
    whaleMaterialDetails?: Record<string, unknown>;
    jellyfishMaterialDetails?: Record<string, unknown>;
};

const vec3 = (value: Vec3Like) => new Vector3(value.x, value.y, value.z);

const mountSeed = (mount: MountDefaults) => ({
    hero_confModel: {
        debug: false,
        mount: {
            position: vec3(mount.position),
            rotation: vec3(mount.rotation),
            scale: mount.scale,
        },
    },
});

const clone = <T>(value: T): T => value == null ? value : JSON.parse(JSON.stringify(value));

export const RUNTIME_ASSET_DEFAULTS: Record<string, RuntimeAssetDefaults> = {
    bird: {
        configSeed: mountSeed({
            position: { x: 0, y: 0, z: 0 },
            rotation: { x: 0, y: 0.3553326884892325, z: 0 },
            scale: 1,
        }),
        visual: {
            assetId: "bird",
            enabled: true,
            performance: {
                enabled: true,
                preset: "quality",
                opacity: 1,
                alphaTest: 0,
                depthWrite: false,
                roughness: 0.72,
                specularIntensity: 0.45,
                emissiveIntensity: 1,
                transmission: 0,
                thickness: 0,
                bumpScale: 0.035,
                edgeGlow: 0.08,
                sparkle: 0,
            },
            uv2Draft: {
                enabled: false,
                target: "feather",
                mode: "copy_uv0",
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
        },
        birdPerformanceDetails: {
            enabled: true,
            preset: "quality",
            environment: {
                enabled: true,
                path: "assets/sun_fly/bird/environment/sunset_forest_1k.hdr",
                intensity: 1.15,
            },
            eyes: {
                enabled: true,
                lens: true,
                eyelids: true,
                eyeRoughness: 0.12,
                eyeSpecular: 1,
                eyeEnv: 1.45,
                lensOpacity: 0.24,
                lensRoughness: 0.015,
                lensEnv: 1.75,
                renderOrder: 3,
            },
            feathers: {
                enabled: true,
                saturation: 1.18,
                contrast: 1.08,
                brightness: 1.04,
                roughness: 0.52,
                specularIntensity: 0.72,
                normalScale: 1.75,
                normalUv: 1,
                alphaUv: 1,
                specGlossUv: 0,
                glossBoost: 1.75,
                roughnessMin: 0.22,
                roughnessMax: 0.78,
                alphaTest: 0.34,
                env: 0.95,
                reflection: 0.62,
                sheen: 0.5,
                relief: 0.34,
                debugMap: "off",
            },
            detailMaps: {
                enabled: true,
                bump: true,
                subsur: true,
                bodyBumpScale: 0.055,
                hardBumpScale: 0.04,
                featherBumpStrength: 0.18,
                subsurStrength: 0.16,
                subsurContrast: 1.25,
            },
            hardParts: {
                enabled: true,
                beak: true,
                legs: true,
                tongue: true,
                beakRoughness: 0.34,
                beakSpecular: 0.9,
                beakEnv: 0.72,
                beakClearcoat: 0.18,
                legRoughness: 0.92,
                legSpecular: 0.08,
                legEnv: 0.02,
                tongueRoughness: 0.68,
                tongueSpecular: 0.32,
                tongueEnv: 0.1,
                debugMap: "off",
            },
        },
    },
    whale: {
        configSeed: mountSeed({
            position: { x: 0, y: 0, z: 0 },
            rotation: { x: 0, y: 0, z: 0 },
            scale: 0.08,
        }),
        visual: {
            assetId: "whale",
            enabled: true,
            performance: {
                enabled: true,
                preset: "quality",
                opacity: 1,
                alphaTest: 0,
                depthWrite: true,
                roughness: 0.48,
                specularIntensity: 0.9,
                emissiveIntensity: 1,
                transmission: 0,
                thickness: 0,
                bumpScale: 0.07,
                edgeGlow: 0.08,
                sparkle: 0,
            },
            uv2Draft: {
                enabled: true,
                target: "",
                mode: "copy_uv0",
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
        },
        whaleMaterialDetails: {
            enabled: true,
            preset: "quality",
            body: {
                enabled: true,
                roughness: 0.48,
                specular: 0.72,
                env: 0.9,
                normalScale: 0.95,
            },
            eyes: {
                enabled: true,
                tint: false,
                roughness: 0.08,
                specular: 1.25,
                env: 1.45,
                clearcoat: 0.9,
                clearcoatRoughness: 0.045,
                color: "#ffffff",
            },
            mouth: {
                enabled: true,
                tongue: true,
                baleen: true,
                tongueTint: false,
                baleenTint: false,
                tongueColor: "#ff7f8a",
                baleenColor: "#d7c2a5",
                tongueRoughness: 0.38,
                tongueSpecular: 0.78,
                tongueEnv: 0.42,
                baleenRoughness: 0.56,
                baleenSpecular: 0.36,
                baleenEnv: 0.24,
                baleenAlphaTest: 0.22,
                baleenDoubleSide: true,
            },
        },
    },
    moon_jellyfish: {
        configSeed: mountSeed({
            position: { x: 0, y: 0, z: 0 },
            rotation: { x: 0, y: 0, z: 0 },
            scale: 0.01,
        }),
        visual: {
            assetId: "moon_jellyfish",
            enabled: true,
            performance: {
                enabled: true,
                preset: "custom",
                opacity: 0.74,
                alphaTest: 0.01,
                depthWrite: true,
                roughness: 0.28,
                specularIntensity: 0.85,
                emissiveIntensity: 0.72,
                transmission: 0.46,
                thickness: 0.34,
                bumpScale: 0.074,
                edgeGlow: 0.62,
                sparkle: 0.36,
            },
            uv2Draft: {
                enabled: false,
                target: "fur|feather|wing",
                mode: "copy_uv0",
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
        },
        jellyfishMaterialDetails: {
            enabled: true,
            preset: "custom",
            look: {
                preset: "custom",
                rimColor: "#7adcf4",
                innerColor: "#a940e4",
                sparkleColor: "#16cf5b",
                effectStrength: 9.07,
                innerGlow: 4.19,
                ridgeGlow: 1.76,
                chromatic: 0.67,
                alphaEdge: 0.23,
                lightResponse: 2.55,
                rimSharpness: 3.95,
                iridescence: 1.44,
                debugMode: "production",
            },
            motion: {
                enabled: true,
                speed: 1.28,
                glowMin: 0.15,
                glowMax: 0.42,
                ridgeMin: 0.55,
                ridgeMax: 0.69,
                sparkleMin: 0.25,
                sparkleMax: 1.09,
                chromaticMin: 0.39,
                chromaticMax: 1.04,
            },
            glass: {
                enabled: true,
                opacity: 0.43,
                alphaTest: 0.44,
                depthWrite: true,
                transmission: 0.7,
                thickness: 0.08,
                ior: 1.12,
                roughness: 0.24,
                specular: 1.05,
                clearcoat: 0.82,
                normalScale: 0.064,
                emissive: 0.8,
                rim: 0.87,
                sparkle: 2.47,
            },
            shell: {
                insideOpacity: 0.32,
                outsideOpacity: 0.46,
                insideBackSide: true,
                outsideFrontSide: true,
            },
            heart: {
                opacity: 0.31,
                roughness: 0.53,
                specular: 0.42,
                emissive: 0.12,
            },
            appendage: {
                opacity: 0.36,
                roughness: 0.36,
                specular: 0.9,
                forceSinglePass: true,
            },
            sorting: {
                enabled: true,
                baseOrder: 38,
            },
        },
    },
    purple_jellyfish: {
        configSeed: mountSeed({
            position: { x: 0, y: 0, z: 0 },
            rotation: { x: 0, y: 0, z: 0 },
            scale: 0.009,
        }),
        visual: {
            assetId: "purple_jellyfish",
            enabled: true,
            performance: {
                enabled: true,
                preset: "balanced",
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
            },
            uv2Draft: {
                enabled: false,
                target: "fur|feather|wing",
                mode: "quad_cards",
                overwrite: false,
                textureRepeatX: 1,
                textureRepeatY: 1,
                textureRotation: 0,
                textureOffsetX: 0,
                textureOffsetY: 0,
                alphaSource: "alpha",
                invert: true,
                opacity: 1,
                alphaTest: 0.08,
                strength: 0.28,
                alphaStrength: 0.12,
                darken: 0.16,
                brighten: 0.26,
            },
        },
        jellyfishMaterialDetails: {
            enabled: true,
            preset: "custom",
            look: {
                preset: "custom",
                rimColor: "#10b14c",
                innerColor: "#9d25c4",
                sparkleColor: "#4130d8",
                effectStrength: 1.49,
                innerGlow: 5.83,
                ridgeGlow: 2.83,
                chromatic: 0.585,
                alphaEdge: 0.47,
                lightResponse: 2.23,
                rimSharpness: 1.79,
                iridescence: 1.54,
                debugMode: "production",
            },
            motion: {
                enabled: true,
                speed: 0.72,
                glowMin: 0.55,
                glowMax: 1.12,
                ridgeMin: 0.55,
                ridgeMax: 1.75,
                sparkleMin: 0.25,
                sparkleMax: 2.4,
                chromaticMin: 0.65,
                chromaticMax: 1.45,
            },
            glass: {
                enabled: true,
                opacity: 0.59,
                alphaTest: 0,
                depthWrite: false,
                transmission: 0.52,
                thickness: 0.38,
                ior: 1.12,
                roughness: 0.34,
                specular: 0.82,
                clearcoat: 0.41,
                normalScale: 0.095,
                emissive: 0.82,
                rim: 2.15,
                sparkle: 3.97,
            },
            shell: {
                insideOpacity: 0.46,
                outsideOpacity: 0.66,
                insideBackSide: true,
                outsideFrontSide: true,
            },
            heart: {
                opacity: 0.86,
                roughness: 0.52,
                specular: 0.42,
                emissive: 0.16,
            },
            appendage: {
                opacity: 0.71,
                roughness: 0.52,
                specular: 0.71,
                forceSinglePass: true,
            },
            sorting: {
                enabled: true,
                baseOrder: 30,
            },
        },
    },
};

export function createRuntimeAssetConfigSeed(assetId: string, baseSeed: Record<string, unknown> = {}) {
    const defaults = RUNTIME_ASSET_DEFAULTS[assetId] || {};
    return {
        ...clone(baseSeed),
        ...createSeedWithVectors(defaults.configSeed),
        ...(defaults.visual ? { hero_lab_visual_config: clone(defaults.visual) } : {}),
        ...(defaults.birdPerformanceDetails ? { bird_performance_details_config: clone(defaults.birdPerformanceDetails) } : {}),
        ...(defaults.whaleMaterialDetails ? { hero_lab_whale_material_details_config: clone(defaults.whaleMaterialDetails) } : {}),
        ...(defaults.jellyfishMaterialDetails ? { hero_lab_jellyfish_material_details_config: clone(defaults.jellyfishMaterialDetails) } : {}),
    };
}

export function getRuntimeDefaultVisualConfig(assetId: string) {
    const visual = RUNTIME_ASSET_DEFAULTS[assetId]?.visual;
    return visual ? clone(visual) : null;
}

export function getWhaleRuntimeMaterialDetailsConfig() {
    return clone(RUNTIME_ASSET_DEFAULTS.whale.whaleMaterialDetails);
}

export function getJellyfishRuntimeMaterialDetailsConfig(assetId = "") {
    const key = assetId === "purple_jellyfish" ? "purple_jellyfish" : assetId === "moon_jellyfish" ? "moon_jellyfish" : "";
    const config = key ? RUNTIME_ASSET_DEFAULTS[key]?.jellyfishMaterialDetails : null;
    return clone(config || RUNTIME_ASSET_DEFAULTS.moon_jellyfish.jellyfishMaterialDetails);
}

function createSeedWithVectors(seed?: Record<string, unknown>) {
    const raw = clone(seed || {});
    const mount = (raw as any).hero_confModel?.mount;
    if (mount?.position) mount.position = vec3(mount.position);
    if (mount?.rotation) mount.rotation = vec3(mount.rotation);
    return raw;
}
