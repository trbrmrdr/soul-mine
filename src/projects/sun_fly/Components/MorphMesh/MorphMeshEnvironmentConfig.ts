import {
    getDefaultMorphMeshTerrainTheme,
    normalizeMorphMeshTerrainTheme,
    type MorphMeshTerrainTheme,
} from "./MorphMeshTerrainCatalog";

export type MorphMeshEnvironmentBiome = "temperate" | "desert";
export type MorphMeshEnvironmentPreset = "legacy_off" | "temperate_balanced" | "desert_balanced";

export type MorphMeshTerrainHeightConfig = {
    enabled: boolean;
    seed: number;
    blend: number;
    warp_scale: number;
    warp_strength: number;
    macro_scale: number;
    macro_strength: number;
    hills_scale: number;
    hills_strength: number;
    ridge_scale: number;
    ridge_strength: number;
    detail_scale: number;
    detail_strength: number;
};

export type MorphMeshEnvironmentConfig = {
    schema_version: 2;
    enabled: boolean;
    biome: MorphMeshEnvironmentBiome;
    terrain: MorphMeshTerrainHeightConfig;
    material: {
        source: "legacy" | "environment";
        enabled: boolean;
        theme: MorphMeshTerrainTheme;
        ground_tile: number;
        rock_tile: number;
        slope_start: number;
        slope_end: number;
        geology_scale: number;
        geology_strength: number;
        gravel_strength: number;
        normal_strength: number;
    };
    wind: {
        enabled: boolean;
        sync_grass: boolean;
        sync_clouds: boolean;
        direction: number;
        speed: number;
        strength: number;
        wave_scale: number;
        cloud_speed_scale: number;
    };
    scatter: {
        enabled: boolean;
        seed: number;
        rocks: boolean;
        scrub: boolean;
        ground_cover: boolean;
        near_chunks: number;
        mid_chunks: number;
        rock_per_chunk: number;
        scrub_per_chunk: number;
        cover_per_chunk: number;
        mid_density: number;
        max_slope: number;
        cast_shadows: boolean;
    };
    sun: {
        enabled: boolean;
        helpers: boolean;
        source: "morph_manual" | "cloud_timeline";
        sync_clouds: boolean;
        azimuth: number;
        elevation: number;
        color: string;
        intensity: number;
        distance: number;
        shadows: {
            enabled: boolean;
            map_size: number;
            radius: number;
            near: number;
            far: number;
            bias: number;
            normal_bias: number;
        };
    };
};

const clamp = (value: unknown, fallback: number, min: number, max: number) => {
    const parsed = Number(value);
    return Math.max(min, Math.min(max, Number.isFinite(parsed) ? parsed : fallback));
};

const bool = (value: unknown, fallback = false) => value == null ? fallback : value === true;

export function createMorphMeshEnvironmentConfig(): MorphMeshEnvironmentConfig {
    return {
        schema_version: 2,
        enabled: false,
        biome: "temperate",
        terrain: {
            enabled: false,
            seed: 1737,
            blend: 1,
            warp_scale: 0.16,
            warp_strength: 0.8,
            macro_scale: 0.12,
            macro_strength: 0.42,
            hills_scale: 0.48,
            hills_strength: 0.72,
            ridge_scale: 0.82,
            ridge_strength: 0.22,
            detail_scale: 2.4,
            detail_strength: 0.08,
        },
        material: {
            source: "legacy",
            enabled: false,
            theme: "temperate_meadow",
            ground_tile: 3.5,
            rock_tile: 6.5,
            slope_start: 0.12,
            slope_end: 0.48,
            geology_scale: 0.018,
            geology_strength: 0.28,
            gravel_strength: 0.72,
            normal_strength: 0.62,
        },
        wind: {
            enabled: false,
            sync_grass: true,
            sync_clouds: true,
            direction: 32,
            speed: 0.32,
            strength: 0.42,
            wave_scale: 0.8,
            cloud_speed_scale: 1,
        },
        scatter: {
            enabled: false,
            seed: 4919,
            rocks: true,
            scrub: true,
            ground_cover: false,
            near_chunks: 5,
            mid_chunks: 9,
            rock_per_chunk: 2,
            scrub_per_chunk: 24,
            cover_per_chunk: 96,
            mid_density: 0.32,
            max_slope: 0.58,
            cast_shadows: false,
        },
        sun: {
            enabled: false,
            helpers: false,
            source: "morph_manual",
            sync_clouds: true,
            azimuth: 40,
            elevation: 32,
            color: "#fff2e0",
            intensity: 1.35,
            distance: 100,
            shadows: {
                enabled: false,
                map_size: 1024,
                radius: 36,
                near: 1,
                far: 260,
                bias: -0.0003,
                normal_bias: 0.035,
            },
        },
    };
}

export function createMorphMeshEnvironmentPreset(preset: MorphMeshEnvironmentPreset) {
    const config = createMorphMeshEnvironmentConfig();
    if (preset === "legacy_off") return config;

    config.enabled = true;
    config.biome = preset === "desert_balanced" ? "desert" : "temperate";
    config.terrain.enabled = true;
    config.material.enabled = true;
    config.material.source = "environment";
    config.wind.enabled = true;
    config.sun.enabled = true;
    // Balanced presets keep the expensive shadow pass explicit.
    config.sun.shadows.enabled = false;

    if (preset === "desert_balanced") {
        config.material.theme = "desert_mojave";
        config.terrain.seed = 82421;
        config.terrain.warp_strength = 0.58;
        config.terrain.macro_strength = 0.56;
        config.terrain.hills_strength = 0.48;
        config.terrain.ridge_strength = 0.34;
        config.terrain.detail_strength = 0.045;
        config.material.ground_tile = 4.8;
        config.material.rock_tile = 7.4;
        config.material.slope_start = 0.09;
        config.material.slope_end = 0.38;
        config.material.gravel_strength = 0.86;
        config.wind.strength = 0.28;
        config.sun.color = "#ffd8ad";
        config.sun.intensity = 1.55;
        config.sun.elevation = 27;
    }
    return config;
}

export function normalizeMorphMeshEnvironmentConfig(raw: Partial<MorphMeshEnvironmentConfig> | null | undefined): MorphMeshEnvironmentConfig {
    const defaults = createMorphMeshEnvironmentConfig();
    const terrain = raw?.terrain ?? {} as MorphMeshTerrainHeightConfig;
    const material = raw?.material ?? {} as MorphMeshEnvironmentConfig["material"];
    const wind = raw?.wind ?? {} as MorphMeshEnvironmentConfig["wind"];
    const scatter = raw?.scatter ?? {} as MorphMeshEnvironmentConfig["scatter"];
    const sun = raw?.sun ?? {} as MorphMeshEnvironmentConfig["sun"];
    const shadows = sun.shadows ?? {} as MorphMeshEnvironmentConfig["sun"]["shadows"];
    const scatterNearChunks = Math.round(clamp(scatter.near_chunks, defaults.scatter.near_chunks, 1, 31));
    const scatterMidChunks = Math.max(
        scatterNearChunks,
        Math.round(clamp(scatter.mid_chunks, defaults.scatter.mid_chunks, 1, 31)),
    );

    const biome: MorphMeshEnvironmentBiome = raw?.biome === "desert" ? "desert" : "temperate";
    const materialSource = material.source === "environment" || material.enabled === true
        ? "environment"
        : "legacy";
    return {
        schema_version: 2,
        enabled: bool(raw?.enabled),
        biome,
        terrain: {
            enabled: bool(terrain.enabled),
            seed: Math.round(clamp(terrain.seed, defaults.terrain.seed, 1, 999999)),
            blend: clamp(terrain.blend, defaults.terrain.blend, 0, 1),
            warp_scale: clamp(terrain.warp_scale, defaults.terrain.warp_scale, 0.01, 4),
            warp_strength: clamp(terrain.warp_strength, defaults.terrain.warp_strength, 0, 4),
            macro_scale: clamp(terrain.macro_scale, defaults.terrain.macro_scale, 0.01, 4),
            macro_strength: clamp(terrain.macro_strength, defaults.terrain.macro_strength, 0, 2),
            hills_scale: clamp(terrain.hills_scale, defaults.terrain.hills_scale, 0.01, 8),
            hills_strength: clamp(terrain.hills_strength, defaults.terrain.hills_strength, 0, 2),
            ridge_scale: clamp(terrain.ridge_scale, defaults.terrain.ridge_scale, 0.01, 8),
            ridge_strength: clamp(terrain.ridge_strength, defaults.terrain.ridge_strength, 0, 2),
            detail_scale: clamp(terrain.detail_scale, defaults.terrain.detail_scale, 0.01, 16),
            detail_strength: clamp(terrain.detail_strength, defaults.terrain.detail_strength, 0, 1),
        },
        material: {
            source: materialSource,
            enabled: materialSource === "environment",
            theme: normalizeMorphMeshTerrainTheme(
                material.theme ?? getDefaultMorphMeshTerrainTheme(biome),
                biome,
            ),
            ground_tile: clamp(material.ground_tile, defaults.material.ground_tile, 0.25, 64),
            rock_tile: clamp(material.rock_tile, defaults.material.rock_tile, 0.25, 64),
            slope_start: clamp(material.slope_start, defaults.material.slope_start, 0, 1),
            slope_end: clamp(material.slope_end, defaults.material.slope_end, 0, 1),
            geology_scale: clamp(material.geology_scale, defaults.material.geology_scale, 0.001, 1),
            geology_strength: clamp(material.geology_strength, defaults.material.geology_strength, 0, 1),
            gravel_strength: clamp(material.gravel_strength, defaults.material.gravel_strength, 0, 1),
            normal_strength: clamp(material.normal_strength, defaults.material.normal_strength, 0, 2),
        },
        wind: {
            enabled: bool(wind.enabled),
            sync_grass: bool(wind.sync_grass, true),
            sync_clouds: bool(wind.sync_clouds, true),
            direction: clamp(wind.direction, defaults.wind.direction, -180, 180),
            speed: clamp(wind.speed, defaults.wind.speed, 0, 4),
            strength: clamp(wind.strength, defaults.wind.strength, 0, 2),
            wave_scale: clamp(wind.wave_scale, defaults.wind.wave_scale, 0.02, 8),
            cloud_speed_scale: clamp(wind.cloud_speed_scale, defaults.wind.cloud_speed_scale, 0, 4),
        },
        scatter: {
            enabled: bool(scatter.enabled),
            seed: Math.round(clamp(scatter.seed, defaults.scatter.seed, 1, 999999)),
            rocks: bool(scatter.rocks, true),
            scrub: bool(scatter.scrub, true),
            ground_cover: bool(scatter.ground_cover),
            near_chunks: scatterNearChunks,
            mid_chunks: scatterMidChunks,
            rock_per_chunk: Math.round(clamp(scatter.rock_per_chunk, defaults.scatter.rock_per_chunk, 0, 32)),
            scrub_per_chunk: Math.round(clamp(scatter.scrub_per_chunk, defaults.scatter.scrub_per_chunk, 0, 256)),
            cover_per_chunk: Math.round(clamp(scatter.cover_per_chunk, defaults.scatter.cover_per_chunk, 0, 512)),
            mid_density: clamp(scatter.mid_density, defaults.scatter.mid_density, 0, 1),
            max_slope: clamp(scatter.max_slope, defaults.scatter.max_slope, 0, 1),
            cast_shadows: bool(scatter.cast_shadows),
        },
        sun: {
            enabled: bool(sun.enabled),
            helpers: bool(sun.helpers),
            source: sun.source === "cloud_timeline" ? "cloud_timeline" : "morph_manual",
            sync_clouds: bool(sun.sync_clouds, true),
            azimuth: clamp(sun.azimuth, defaults.sun.azimuth, -180, 180),
            elevation: clamp(sun.elevation, defaults.sun.elevation, -15, 89),
            color: typeof sun.color === "string" ? sun.color : defaults.sun.color,
            intensity: clamp(sun.intensity, defaults.sun.intensity, 0, 8),
            distance: clamp(sun.distance, defaults.sun.distance, 10, 1000),
            shadows: {
                enabled: bool(shadows.enabled),
                map_size: Math.round(clamp(shadows.map_size, defaults.sun.shadows.map_size, 256, 4096)),
                radius: clamp(shadows.radius, defaults.sun.shadows.radius, 4, 250),
                near: clamp(shadows.near, defaults.sun.shadows.near, 0.01, 100),
                far: clamp(shadows.far, defaults.sun.shadows.far, 10, 2000),
                bias: clamp(shadows.bias, defaults.sun.shadows.bias, -0.02, 0.02),
                normal_bias: clamp(shadows.normal_bias, defaults.sun.shadows.normal_bias, 0, 2),
            },
        },
    };
}

export function applyMorphMeshEnvironmentConfigInPlace(target: MorphMeshEnvironmentConfig, raw: Partial<MorphMeshEnvironmentConfig> | null | undefined) {
    const next = normalizeMorphMeshEnvironmentConfig(raw);
    const terrain = target.terrain;
    const material = target.material;
    const wind = target.wind;
    const scatter = target.scatter;
    const sun = target.sun;
    const shadows = target.sun.shadows;
    Object.assign(target, next);
    Object.assign(terrain, next.terrain);
    Object.assign(material, next.material);
    Object.assign(wind, next.wind);
    Object.assign(scatter, next.scatter);
    Object.assign(sun, next.sun);
    Object.assign(shadows, next.sun.shadows);
    target.terrain = terrain;
    target.material = material;
    target.wind = wind;
    target.scatter = scatter;
    target.sun = sun;
    target.sun.shadows = shadows;
    return target;
}

export function morphMeshTerrainConfigKey(config: MorphMeshTerrainHeightConfig | null | undefined) {
    if (!config?.enabled) return "legacy";
    return [
        "layered-v1", config.seed, config.blend, config.warp_scale, config.warp_strength,
        config.macro_scale, config.macro_strength, config.hills_scale, config.hills_strength,
        config.ridge_scale, config.ridge_strength, config.detail_scale, config.detail_strength,
    ].map(value => typeof value === "number" ? value.toFixed(6) : value).join("|");
}
