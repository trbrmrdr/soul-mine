import {
    getDefaultMorphMeshTerrainTheme,
    normalizeMorphMeshTerrainTheme,
    type MorphMeshTerrainTheme,
} from "./MorphMeshTerrainCatalog";
import {
    createSurfaceVerticalLodConfig,
    normalizeSurfaceVerticalLodConfig,
    type SurfaceVerticalLodConfig,
} from "../WorldField/SurfaceVerticalLodPolicy";
import {
    normalizeChunkTraceHeroProbe,
} from "../WorldField/ChunkTraceHeroProbe";

export type MorphMeshEnvironmentBiome = "temperate" | "desert";
export type MorphMeshEnvironmentPreset = "legacy_off" | "temperate_balanced" | "desert_balanced";
export type MorphMeshTerrainDebugView = "final" | "weights" | "ground" | "transition" | "rock" | "alpha";
export type MorphMeshTerrainAlphaMode = "masked" | "soft";
export type MorphMeshTerrainAlphaSource = "ground" | "transition" | "rock" | "height";
export type MorphMeshTerrainOpacityComposite = "blend" | "dither";

export const MORPH_MESH_ENVIRONMENT_CONFIG_SCHEMA_VERSION = 8 as const;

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
    schema_version: typeof MORPH_MESH_ENVIRONMENT_CONFIG_SCHEMA_VERSION;
    enabled: boolean;
    biome: MorphMeshEnvironmentBiome;
    scale: {
        reference_enabled: boolean;
        reference_length_m: number;
        meters_per_unit: number;
        object_scale: number;
    };
    terrain: MorphMeshTerrainHeightConfig;
    material: {
        source: "legacy" | "environment";
        enabled: boolean;
        theme: MorphMeshTerrainTheme;
        // One proportional multiplier for every terrain texture footprint.
        texture_scale: number;
        // Physical meters. Runtime converts these to WorldField units.
        ground_tile: number;
        transition_tile: number;
        rock_tile: number;
        patch_size: number;
        transition_strength: number;
        rock_coverage: number;
        slope_influence: number;
        debug_view: MorphMeshTerrainDebugView;
        slope_start: number;
        slope_end: number;
        geology_scale: number;
        geology_strength: number;
        gravel_strength: number;
        normal_strength: number;
        roughness_floor: number;
        alpha_enabled: boolean;
        alpha_mode: MorphMeshTerrainAlphaMode;
        alpha_source: MorphMeshTerrainAlphaSource;
        alpha_invert: boolean;
        alpha_strength: number;
        alpha_cutoff: number;
        alpha_softness: number;
        // Physical meters measured from the actual displaced MorphMesh plane.
        alpha_height_min_m: number;
        alpha_height_max_m: number;
        // Blend is smooth but accumulates on overlapping faces. Dither writes
        // depth and therefore keeps one visual opacity through folded terrain.
        opacity_composite: MorphMeshTerrainOpacityComposite;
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
        ground_mask_mode: "off" | "replace";
        seed: number;
        rocks: boolean;
        scrub: boolean;
        ground_cover: boolean;
        near_chunks: number;
        mid_chunks: number;
        preload_chunks: number;
        fade_seconds: number;
        rock_per_chunk: number;
        scrub_per_chunk: number;
        cover_per_chunk: number;
        /** Реальная вертикальная visibility/detail policy surface-shell records. */
        vertical_lod: SurfaceVerticalLodConfig;
        // Legacy save key. Runtime keeps one stable object set across all LODs.
        mid_density: number;
        max_slope: number;
        rock_size_m: number;
        scrub_size_m: number;
        cover_size_m: number;
        cast_shadows: boolean;
        /** 2D production-record map in DebugMapDock; independent from 3D chunk trace. */
        map_debug_enabled: boolean;
        /** Мастер planned trace scatter (root Chunks D слоя Objects). */
        debug_enabled: boolean;
        /** Дочерний Vertical D: XY/ZY thresholds + 12-рёберные призмы tier-ов. */
        debug_vertical_lod_enabled: boolean;
        debug_height_offset: number;
        /** Аддитивная бледная копия точной Objects topology возле Hero. */
        debug_hero_probe: boolean;
        /** Подсветка focus-клетки героя (общий debug-контракт, внутри D). */
        debug_show_focus_cell: boolean;
        /** «Зонирование от героя»: красить полосы зонами от canonical Hero. */
        debug_effective_zones: boolean;
    };
    sun: {
        enabled: boolean;
        helpers: boolean;
        /** @deprecated Каноническое направление солнца принадлежит CloudField. */
        source: "morph_manual" | "cloud_timeline";
        /** @deprecated MorphMesh больше не записывает состояние солнца в CloudField. */
        sync_clouds: boolean;
        /** Legacy fallback, только если CloudField не передал runtime-солнце. */
        azimuth: number;
        /** Legacy fallback, только если CloudField не передал runtime-солнце. */
        elevation: number;
        /** Legacy fallback, только если CloudField не передал runtime-солнце. */
        color: string;
        /** Legacy fallback, только если CloudField не передал runtime-солнце. */
        intensity: number;
        /** Техническая позиция DirectionalLight; угол солнечной дуги не меняет. */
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
        schema_version: MORPH_MESH_ENVIRONMENT_CONFIG_SCHEMA_VERSION,
        enabled: false,
        biome: "temperate",
        scale: {
            reference_enabled: false,
            reference_length_m: 0.1,
            // One current world unit is approximately one hummingbird length.
            meters_per_unit: 0.1,
            object_scale: 1,
        },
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
            texture_scale: 1,
            ground_tile: 0.45,
            transition_tile: 0.65,
            rock_tile: 0.8,
            patch_size: 2.4,
            transition_strength: 0.78,
            rock_coverage: 0.42,
            slope_influence: 0.58,
            debug_view: "final",
            slope_start: 0.12,
            slope_end: 0.48,
            geology_scale: 0.018,
            geology_strength: 0.28,
            gravel_strength: 0.72,
            normal_strength: 0.62,
            // SeedThree terrain is dielectric and keeps soil near 0.88 roughness.
            roughness_floor: 0.88,
            alpha_enabled: false,
            alpha_mode: "masked",
            alpha_source: "height",
            alpha_invert: false,
            alpha_strength: 1,
            alpha_cutoff: 0.5,
            alpha_softness: 0.08,
            alpha_height_min_m: -0.04,
            alpha_height_max_m: 0.04,
            opacity_composite: "blend",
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
            ground_mask_mode: "off",
            seed: 4919,
            rocks: true,
            scrub: true,
            ground_cover: false,
            near_chunks: 5,
            mid_chunks: 9,
            preload_chunks: 1,
            fade_seconds: 0.55,
            rock_per_chunk: 2,
            scrub_per_chunk: 24,
            cover_per_chunk: 96,
            vertical_lod: createSurfaceVerticalLodConfig(),
            mid_density: 0.32,
            max_slope: 0.58,
            rock_size_m: 0.085,
            scrub_size_m: 0.12,
            cover_size_m: 0.04,
            cast_shadows: false,
            map_debug_enabled: false,
            debug_enabled: false,
            debug_vertical_lod_enabled: false,
            debug_height_offset: 0,
            debug_hero_probe: false,
            debug_show_focus_cell: true,
            debug_effective_zones: false,
        },
        sun: {
            enabled: false,
            helpers: false,
            source: "cloud_timeline",
            sync_clouds: false,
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
    config.scatter.enabled = true;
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
        config.material.ground_tile = 0.55;
        config.material.transition_tile = 0.75;
        config.material.rock_tile = 0.9;
        config.material.patch_size = 3.2;
        config.material.slope_start = 0.09;
        config.material.slope_end = 0.38;
        config.material.gravel_strength = 0.86;
        config.wind.strength = 0.28;
        config.sun.color = "#ffd8ad";
        config.sun.intensity = 1.55;
        config.sun.elevation = 27;
        config.scatter.scrub = true;
        config.scatter.ground_cover = false;
    } else {
        config.scatter.scrub = false;
        config.scatter.ground_cover = true;
    }
    return config;
}

export function normalizeMorphMeshEnvironmentConfig(raw: Partial<MorphMeshEnvironmentConfig> | null | undefined): MorphMeshEnvironmentConfig {
    const defaults = createMorphMeshEnvironmentConfig();
    const rawScale = raw?.scale ?? {} as MorphMeshEnvironmentConfig["scale"];
    const terrain = raw?.terrain ?? {} as MorphMeshTerrainHeightConfig;
    const material = raw?.material ?? {} as MorphMeshEnvironmentConfig["material"];
    const wind = raw?.wind ?? {} as MorphMeshEnvironmentConfig["wind"];
    const scatter = (raw?.scatter ?? {}) as Partial<MorphMeshEnvironmentConfig["scatter"]> & {
        debug_grid_anchor?: unknown;
    };
    const sun = raw?.sun ?? {} as MorphMeshEnvironmentConfig["sun"];
    const shadows = sun.shadows ?? {} as MorphMeshEnvironmentConfig["sun"]["shadows"];
    const scatterNearChunks = Math.round(clamp(scatter.near_chunks, defaults.scatter.near_chunks, 1, 31));
    const scatterMidChunks = Math.max(
        scatterNearChunks,
        Math.round(clamp(scatter.mid_chunks, defaults.scatter.mid_chunks, 1, 31)),
    );
    const sourceSchema = Number(raw?.schema_version) || 1;
    const metersPerUnit = clamp(rawScale.meters_per_unit, defaults.scale.meters_per_unit, 0.001, 10);
    const migrateTileMeters = (value: unknown, fallback: number) => {
        const parsed = Number(value);
        if (!Number.isFinite(parsed)) return fallback;
        return sourceSchema < 3 ? parsed * metersPerUnit : parsed;
    };

    const biome: MorphMeshEnvironmentBiome = raw?.biome === "desert" ? "desert" : "temperate";
    const materialSource = material.source === "environment" || material.enabled === true
        ? "environment"
        : "legacy";
    return {
        schema_version: MORPH_MESH_ENVIRONMENT_CONFIG_SCHEMA_VERSION,
        enabled: bool(raw?.enabled),
        biome,
        scale: {
            reference_enabled: bool(rawScale.reference_enabled),
            reference_length_m: clamp(rawScale.reference_length_m, defaults.scale.reference_length_m, 0.01, 5),
            meters_per_unit: metersPerUnit,
            object_scale: clamp(rawScale.object_scale, defaults.scale.object_scale, 0.05, 20),
        },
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
            texture_scale: clamp(material.texture_scale, defaults.material.texture_scale, 0.05, 20),
            ground_tile: clamp(migrateTileMeters(material.ground_tile, defaults.material.ground_tile), defaults.material.ground_tile, 0.01, 100),
            transition_tile: clamp(migrateTileMeters(material.transition_tile, defaults.material.transition_tile), defaults.material.transition_tile, 0.01, 100),
            rock_tile: clamp(migrateTileMeters(material.rock_tile, defaults.material.rock_tile), defaults.material.rock_tile, 0.01, 100),
            patch_size: clamp(migrateTileMeters(material.patch_size, defaults.material.patch_size), defaults.material.patch_size, 0.05, 1000),
            transition_strength: clamp(material.transition_strength, defaults.material.transition_strength, 0, 1),
            rock_coverage: clamp(material.rock_coverage, defaults.material.rock_coverage, 0, 1),
            slope_influence: clamp(material.slope_influence, defaults.material.slope_influence, 0, 2),
            debug_view: material.debug_view === "weights"
                || material.debug_view === "ground"
                || material.debug_view === "transition"
                || material.debug_view === "rock"
                || material.debug_view === "alpha"
                ? material.debug_view
                : "final",
            slope_start: clamp(material.slope_start, defaults.material.slope_start, 0, 1),
            slope_end: clamp(material.slope_end, defaults.material.slope_end, 0, 1),
            geology_scale: clamp(material.geology_scale, defaults.material.geology_scale, 0.001, 1),
            geology_strength: clamp(material.geology_strength, defaults.material.geology_strength, 0, 1),
            gravel_strength: clamp(material.gravel_strength, defaults.material.gravel_strength, 0, 1),
            normal_strength: clamp(material.normal_strength, defaults.material.normal_strength, 0, 2),
            roughness_floor: clamp(material.roughness_floor, defaults.material.roughness_floor, 0.5, 1),
            alpha_enabled: bool(material.alpha_enabled),
            alpha_mode: material.alpha_mode === "soft" ? "soft" : "masked",
            alpha_source: material.alpha_source === "ground"
                || material.alpha_source === "transition"
                || material.alpha_source === "rock"
                || material.alpha_source === "height"
                ? material.alpha_source
                : defaults.material.alpha_source,
            alpha_invert: bool(material.alpha_invert),
            alpha_strength: clamp(material.alpha_strength, defaults.material.alpha_strength, 0, 1),
            alpha_cutoff: clamp(material.alpha_cutoff, defaults.material.alpha_cutoff, 0, 1),
            alpha_softness: clamp(material.alpha_softness, defaults.material.alpha_softness, 0.001, 0.5),
            alpha_height_min_m: clamp(material.alpha_height_min_m, defaults.material.alpha_height_min_m, -20, 20),
            alpha_height_max_m: clamp(material.alpha_height_max_m, defaults.material.alpha_height_max_m, -20, 20),
            opacity_composite: material.opacity_composite === "dither" ? "dither" : "blend",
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
            ground_mask_mode: scatter.ground_mask_mode === "replace" ? "replace" : "off",
            seed: Math.round(clamp(scatter.seed, defaults.scatter.seed, 1, 999999)),
            rocks: bool(scatter.rocks, true),
            scrub: bool(scatter.scrub, true),
            ground_cover: bool(scatter.ground_cover),
            near_chunks: scatterNearChunks,
            mid_chunks: scatterMidChunks,
            preload_chunks: Math.round(clamp(scatter.preload_chunks, defaults.scatter.preload_chunks, 1, 4)),
            fade_seconds: clamp(scatter.fade_seconds, defaults.scatter.fade_seconds, 0.05, 5),
            rock_per_chunk: Math.round(clamp(scatter.rock_per_chunk, defaults.scatter.rock_per_chunk, 0, 32)),
            scrub_per_chunk: Math.round(clamp(scatter.scrub_per_chunk, defaults.scatter.scrub_per_chunk, 0, 256)),
            cover_per_chunk: Math.round(clamp(scatter.cover_per_chunk, defaults.scatter.cover_per_chunk, 0, 512)),
            vertical_lod: normalizeSurfaceVerticalLodConfig(
                scatter.vertical_lod,
                defaults.scatter.vertical_lod,
            ),
            mid_density: clamp(scatter.mid_density, defaults.scatter.mid_density, 0, 1),
            max_slope: clamp(scatter.max_slope, defaults.scatter.max_slope, 0, 1),
            rock_size_m: clamp(scatter.rock_size_m, defaults.scatter.rock_size_m, 0.005, 10),
            scrub_size_m: clamp(scatter.scrub_size_m, defaults.scatter.scrub_size_m, 0.005, 10),
            cover_size_m: clamp(scatter.cover_size_m, defaults.scatter.cover_size_m, 0.002, 5),
            cast_shadows: bool(scatter.cast_shadows),
            map_debug_enabled: bool(scatter.map_debug_enabled),
            debug_enabled: bool(scatter.debug_enabled),
            debug_vertical_lod_enabled: bool(scatter.debug_vertical_lod_enabled),
            debug_height_offset: clamp(
                scatter.debug_height_offset,
                defaults.scatter.debug_height_offset,
                -20,
                20,
            ),
            debug_hero_probe: normalizeChunkTraceHeroProbe(
                scatter.debug_hero_probe,
                scatter.debug_grid_anchor,
                defaults.scatter.debug_hero_probe,
            ),
            debug_show_focus_cell: scatter.debug_show_focus_cell !== false,
            debug_effective_zones: scatter.debug_effective_zones === true,
        },
        sun: {
            enabled: bool(sun.enabled),
            helpers: bool(sun.helpers),
            // Legacy-поля остаются читаемыми для старых save и standalone
            // fallback MorphMesh, но runtime-владельцем теперь является CloudField.
            source: "cloud_timeline",
            sync_clouds: false,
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
    const scale = target.scale;
    const terrain = target.terrain;
    const material = target.material;
    const wind = target.wind;
    const scatter = target.scatter;
    const scatterVerticalLod = target.scatter.vertical_lod;
    const sun = target.sun;
    const shadows = target.sun.shadows;
    Object.assign(target, next);
    Object.assign(scale, next.scale);
    Object.assign(terrain, next.terrain);
    Object.assign(material, next.material);
    Object.assign(wind, next.wind);
    delete (
        scatter as MorphMeshEnvironmentConfig["scatter"] & { debug_grid_anchor?: unknown }
    ).debug_grid_anchor;
    Object.assign(scatter, next.scatter);
    Object.assign(scatterVerticalLod, next.scatter.vertical_lod);
    Object.assign(sun, next.sun);
    Object.assign(shadows, next.sun.shadows);
    target.terrain = terrain;
    target.scale = scale;
    target.material = material;
    target.wind = wind;
    target.scatter = scatter;
    target.scatter.vertical_lod = scatterVerticalLod;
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
    ].map(value => {
        if (typeof value !== "number") return value;
        const finite = Number.isFinite(value) ? value : 0;
        return Object.is(finite, -0) ? "0" : String(finite);
    }).join("|");
}
