export const HERO_LAB_CHEETAH_MATERIAL_CONFIG_KEY = "hero_lab_cheetah_material_details_config";

export type HeroLabCheetahMaterialPreset = "source" | "quality" | "wireframe" | "custom";

export type HeroLabCheetahMaterialConfig = {
    enabled: boolean;
    preset: HeroLabCheetahMaterialPreset;
    body: {
        enabled: boolean;
        roughness: number;
        metalness: number;
        environment: number;
        wireframe: boolean;
    };
    fur: {
        enabled: boolean;
        roughness: number;
        metalness: number;
        environment: number;
        opacity: number;
        alphaTest: number;
        doubleSide: boolean;
        wireframe: boolean;
    };
};

export function createHeroLabCheetahMaterialDefaults(): HeroLabCheetahMaterialConfig {
    return {
        enabled: true,
        preset: "quality",
        body: {
            enabled: true,
            roughness: 0.58,
            metalness: 0,
            environment: 0.82,
            wireframe: false,
        },
        fur: {
            enabled: true,
            roughness: 0.76,
            metalness: 0,
            environment: 0.48,
            opacity: 1,
            alphaTest: 0.015,
            doubleSide: true,
            wireframe: false,
        },
    };
}

/** Lab-only material seeds layered over the production character seed. */
export function createHeroLabCharacterMaterialSeed(assetId: string) {
    if (assetId === "cheetah") {
        return {
            [HERO_LAB_CHEETAH_MATERIAL_CONFIG_KEY]: createHeroLabCheetahMaterialDefaults(),
        };
    }
    return {};
}

export function normalizeHeroLabCheetahMaterialConfig(source: any): HeroLabCheetahMaterialConfig {
    const defaults = createHeroLabCheetahMaterialDefaults();
    const config = deepMerge(defaults, source && typeof source === "object" ? source : {});
    config.enabled = config.enabled !== false;
    config.preset = config.preset === "source"
        || config.preset === "wireframe"
        || config.preset === "custom"
        ? config.preset
        : "quality";
    config.body.enabled = config.body.enabled !== false;
    config.body.roughness = clamp(config.body.roughness, defaults.body.roughness, 0, 1);
    config.body.metalness = clamp(config.body.metalness, defaults.body.metalness, 0, 1);
    config.body.environment = clamp(config.body.environment, defaults.body.environment, 0, 3);
    config.body.wireframe = config.body.wireframe === true;
    config.fur.enabled = config.fur.enabled !== false;
    config.fur.roughness = clamp(config.fur.roughness, defaults.fur.roughness, 0, 1);
    config.fur.metalness = clamp(config.fur.metalness, defaults.fur.metalness, 0, 1);
    config.fur.environment = clamp(config.fur.environment, defaults.fur.environment, 0, 3);
    config.fur.opacity = clamp(config.fur.opacity, defaults.fur.opacity, 0, 1);
    config.fur.alphaTest = clamp(config.fur.alphaTest, defaults.fur.alphaTest, 0, 1);
    config.fur.doubleSide = config.fur.doubleSide !== false;
    config.fur.wireframe = config.fur.wireframe === true;
    return config;
}

function clamp(value: unknown, fallback: number, min: number, max: number) {
    const number = Number(value);
    return Math.max(min, Math.min(max, Number.isFinite(number) ? number : fallback));
}

function deepMerge<T>(target: T, source: any): T {
    if (!source || typeof source !== "object" || Array.isArray(source)) return target;
    Object.entries(source).forEach(([key, value]) => {
        if (
            value
            && typeof value === "object"
            && !Array.isArray(value)
            && (target as any)[key]
            && typeof (target as any)[key] === "object"
        ) {
            deepMerge((target as any)[key], value);
        } else {
            (target as any)[key] = value;
        }
    });
    return target;
}
