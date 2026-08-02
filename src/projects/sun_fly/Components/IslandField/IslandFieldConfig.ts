import { normalizeWorldVolumeWindow } from "../WorldWind/WorldVolumeGrid";
import { SUN_FLY_STORAGE_KEYS } from "../../RuntimeConfig/SunFlyStorageKeys";

export type IslandFieldIslandType = "balanced" | "plateau" | "spire";
export type IslandFieldFadeMode = "scale" | "dither_scale";

export interface IslandFieldGenerationConfig {
    island_type: IslandFieldIslandType;
    seed: number;
    density: number;
    spacing_cells: number;
    min_cell_y: number;
    max_cell_y: number;
    horizontal_jitter_cells: number;
    vertical_jitter_cells: number;
}

export interface IslandFieldShapeConfig {
    radius_min_cells: number;
    radius_max_cells: number;
    top_relief_cells: number;
    edge_depth_cells: number;
    core_depth_cells: number;
    underside_power: number;
    boundary_irregularity: number;
    boundary_smoothness: number;
    contour_segments: number;
}

export interface IslandFieldResidencyConfig {
    near_window: number;
    mid_window: number;
    far_window: number;
    preload_window: number;
    max_records: number;
    near_resolution: number;
    mid_resolution: number;
    far_resolution: number;
}

export interface IslandFieldAppearanceConfig {
    top_color: string;
    side_color: string;
    bottom_color: string;
    roughness: number;
    metalness: number;
    flat_shading: boolean;
    cast_shadows: boolean;
    receive_shadows: boolean;
}

export interface IslandFieldTransitionConfig {
    enabled: boolean;
    fade_mode: IslandFieldFadeMode;
    appear_seconds: number;
    disappear_seconds: number;
    lod_crossfade_seconds: number;
    min_scale: number;
    frustum_margin_cells: number;
}

export interface IslandFieldPhysicsConfig {
    enabled: boolean;
    collision_margin_world: number;
    query_margin_cells: number;
}

export type IslandFieldInnerLatticeMode = "off" | "near" | "all";

export interface IslandFieldDebugConfig {
    enabled: boolean;
    trace_height_offset: number;
    /** Additive low-alpha copy of the exact Island residency topology at Hero. */
    hero_probe: boolean;
    /** Подсветка focus-клетки героя (общий debug-контракт, внутри D). */
    show_focus_cell: boolean;
    /** «Зонирование от героя»: у volume-владельца поле disabled (residency). */
    effective_zones: boolean;
    /** Внутренняя клеточная решётка окон: off — только 4 рамки. */
    inner_lattice: IslandFieldInnerLatticeMode;
}

export interface IslandFieldConfig {
    enabled: boolean;
    generation: IslandFieldGenerationConfig;
    shape: IslandFieldShapeConfig;
    residency: IslandFieldResidencyConfig;
    appearance: IslandFieldAppearanceConfig;
    transition: IslandFieldTransitionConfig;
    physics: IslandFieldPhysicsConfig;
    debug: IslandFieldDebugConfig;
}

export const ISLAND_FIELD_CONFIG_VERSION = 1;
export const ISLAND_FIELD_CONFIG_STORAGE_KEY = SUN_FLY_STORAGE_KEYS.islandField;

const finiteOr = (value: unknown, fallback: number) => {
    const numberValue = Number(value);
    return Number.isFinite(numberValue) ? numberValue : fallback;
};

const clamp = (value: unknown, fallback: number, min: number, max: number) => {
    return Math.max(min, Math.min(max, finiteOr(value, fallback)));
};

const clampInt = (value: unknown, fallback: number, min: number, max: number) => {
    return Math.round(clamp(value, fallback, min, max));
};

const boolOr = (value: unknown, fallback: boolean) => {
    return typeof value === "boolean" ? value : fallback;
};

const colorOr = (value: unknown, fallback: string) => {
    if (typeof value !== "string") return fallback;
    const normalized = value.trim();
    return /^#[0-9a-f]{6}$/i.test(normalized) ? normalized : fallback;
};

const asRecord = (value: unknown): Record<string, any> => {
    return value && typeof value === "object" ? value as Record<string, any> : {};
};

const islandTypeOr = (value: unknown, fallback: IslandFieldIslandType): IslandFieldIslandType => {
    return value === "balanced" || value === "plateau" || value === "spire"
        ? value
        : fallback;
};

const fadeModeOr = (value: unknown, fallback: IslandFieldFadeMode): IslandFieldFadeMode => {
    return value === "scale" || value === "dither_scale" ? value : fallback;
};

export function createIslandFieldConfig(): IslandFieldConfig {
    return {
        enabled: false,
        generation: {
            island_type: "balanced",
            seed: 1337,
            density: 0.22,
            spacing_cells: 3,
            min_cell_y: 2,
            max_cell_y: 12,
            horizontal_jitter_cells: 0.34,
            vertical_jitter_cells: 0.2,
        },
        shape: {
            radius_min_cells: 0.85,
            radius_max_cells: 1.65,
            top_relief_cells: 0.22,
            edge_depth_cells: 0.12,
            core_depth_cells: 1.25,
            underside_power: 1.55,
            boundary_irregularity: 0.2,
            boundary_smoothness: 0.62,
            contour_segments: 32,
        },
        residency: {
            near_window: 5,
            mid_window: 9,
            far_window: 15,
			// One cell shell outside Far (15 -> 17), not a second hidden band.
            preload_window: 17,
            max_records: 256,
            near_resolution: 32,
            mid_resolution: 18,
            far_resolution: 8,
        },
        appearance: {
            top_color: "#698c4b",
            side_color: "#70513b",
            bottom_color: "#352d29",
            roughness: 0.92,
            metalness: 0,
            flat_shading: false,
            cast_shadows: false,
            receive_shadows: true,
        },
        transition: {
            enabled: true,
            fade_mode: "dither_scale",
            appear_seconds: 0.7,
            disappear_seconds: 0.5,
            lod_crossfade_seconds: 0.35,
            min_scale: 0.82,
            frustum_margin_cells: 2.25,
        },
        physics: {
            enabled: false,
            collision_margin_world: 0.08,
            query_margin_cells: 0.75,
        },
        debug: {
            enabled: false,
            trace_height_offset: 0,
            hero_probe: false,
            show_focus_cell: true,
            effective_zones: false,
            inner_lattice: "off",
        },
    };
}

/**
 * Копирует и нормализует вход в существующий config object. Вложенные ссылки
 * сохраняются, поэтому Tweakpane bindings не теряются после apply/reset.
 */
export function normalizeIslandFieldConfig(
    value: unknown,
    target: IslandFieldConfig = createIslandFieldConfig(),
): IslandFieldConfig {
    const defaults = createIslandFieldConfig();
    const source = asRecord(value);
    const sourceGeneration = asRecord(source.generation);
    const sourceShape = asRecord(source.shape);
    const sourceResidency = asRecord(source.residency);
    const sourceAppearance = asRecord(source.appearance);
    const sourceTransition = asRecord(source.transition);
    const sourcePhysics = asRecord(source.physics);
    const sourceDebug = asRecord(source.debug);

    target.enabled = boolOr(source.enabled, defaults.enabled);

    const generation = target.generation || (target.generation = { ...defaults.generation });
    generation.island_type = islandTypeOr(
        sourceGeneration.island_type,
        defaults.generation.island_type,
    );
    generation.seed = clampInt(sourceGeneration.seed, defaults.generation.seed, -2147483648, 2147483647);
    generation.density = clamp(sourceGeneration.density, defaults.generation.density, 0, 1);
    generation.spacing_cells = clampInt(
        sourceGeneration.spacing_cells,
        defaults.generation.spacing_cells,
        1,
        12,
    );
    generation.min_cell_y = clampInt(
        sourceGeneration.min_cell_y,
        defaults.generation.min_cell_y,
        -4096,
        4096,
    );
    generation.max_cell_y = clampInt(
        sourceGeneration.max_cell_y,
        defaults.generation.max_cell_y,
        generation.min_cell_y,
        4096,
    );
    generation.horizontal_jitter_cells = clamp(
        sourceGeneration.horizontal_jitter_cells,
        defaults.generation.horizontal_jitter_cells,
        0,
        0.48,
    );
    generation.vertical_jitter_cells = clamp(
        sourceGeneration.vertical_jitter_cells,
        defaults.generation.vertical_jitter_cells,
        0,
        0.48,
    );

    const shape = target.shape || (target.shape = { ...defaults.shape });
    shape.radius_min_cells = clamp(
        sourceShape.radius_min_cells,
        defaults.shape.radius_min_cells,
        0.15,
        8,
    );
    shape.radius_max_cells = clamp(
        sourceShape.radius_max_cells,
        defaults.shape.radius_max_cells,
        shape.radius_min_cells,
        12,
    );
    shape.top_relief_cells = clamp(
        sourceShape.top_relief_cells,
        defaults.shape.top_relief_cells,
        0,
        3,
    );
    shape.edge_depth_cells = clamp(
        sourceShape.edge_depth_cells,
        defaults.shape.edge_depth_cells,
        0.02,
        2,
    );
    shape.core_depth_cells = clamp(
        sourceShape.core_depth_cells,
        defaults.shape.core_depth_cells,
        shape.edge_depth_cells,
        12,
    );
    shape.underside_power = clamp(
        sourceShape.underside_power,
        defaults.shape.underside_power,
        0.25,
        5,
    );
    shape.boundary_irregularity = clamp(
        sourceShape.boundary_irregularity,
        defaults.shape.boundary_irregularity,
        0,
        0.42,
    );
    shape.boundary_smoothness = clamp(
        sourceShape.boundary_smoothness,
        defaults.shape.boundary_smoothness,
        0,
        1,
    );
    shape.contour_segments = clampInt(
        sourceShape.contour_segments,
        defaults.shape.contour_segments,
        16,
        96,
    );

    const residency = target.residency || (target.residency = { ...defaults.residency });
    residency.near_window = normalizeWorldVolumeWindow(
        sourceResidency.near_window ?? defaults.residency.near_window,
        1,
        31,
    );
    residency.mid_window = normalizeWorldVolumeWindow(
        sourceResidency.mid_window ?? defaults.residency.mid_window,
        residency.near_window,
        31,
    );
    residency.far_window = normalizeWorldVolumeWindow(
        sourceResidency.far_window ?? defaults.residency.far_window,
        residency.mid_window,
        31,
    );
    residency.preload_window = normalizeWorldVolumeWindow(
        sourceResidency.preload_window ?? defaults.residency.preload_window,
        residency.far_window,
        31,
    );
    residency.max_records = clampInt(
        sourceResidency.max_records,
        defaults.residency.max_records,
        1,
        2048,
    );
    residency.near_resolution = clampInt(
        sourceResidency.near_resolution,
        defaults.residency.near_resolution,
        4,
        64,
    );
    residency.mid_resolution = clampInt(
        sourceResidency.mid_resolution,
        defaults.residency.mid_resolution,
        4,
        residency.near_resolution,
    );
    residency.far_resolution = clampInt(
        sourceResidency.far_resolution,
        defaults.residency.far_resolution,
        3,
        residency.mid_resolution,
    );

    const appearance = target.appearance || (target.appearance = { ...defaults.appearance });
    appearance.top_color = colorOr(sourceAppearance.top_color, defaults.appearance.top_color);
    appearance.side_color = colorOr(sourceAppearance.side_color, defaults.appearance.side_color);
    appearance.bottom_color = colorOr(sourceAppearance.bottom_color, defaults.appearance.bottom_color);
    appearance.roughness = clamp(sourceAppearance.roughness, defaults.appearance.roughness, 0, 1);
    appearance.metalness = clamp(sourceAppearance.metalness, defaults.appearance.metalness, 0, 1);
    appearance.flat_shading = boolOr(sourceAppearance.flat_shading, defaults.appearance.flat_shading);
    appearance.cast_shadows = boolOr(sourceAppearance.cast_shadows, defaults.appearance.cast_shadows);
    appearance.receive_shadows = boolOr(sourceAppearance.receive_shadows, defaults.appearance.receive_shadows);

    const transition = target.transition || (target.transition = { ...defaults.transition });
    transition.enabled = boolOr(sourceTransition.enabled, defaults.transition.enabled);
    transition.fade_mode = fadeModeOr(sourceTransition.fade_mode, defaults.transition.fade_mode);
    transition.appear_seconds = clamp(
        sourceTransition.appear_seconds,
        defaults.transition.appear_seconds,
        0.02,
        5,
    );
    transition.disappear_seconds = clamp(
        sourceTransition.disappear_seconds,
        defaults.transition.disappear_seconds,
        0.02,
        5,
    );
    transition.lod_crossfade_seconds = clamp(
        sourceTransition.lod_crossfade_seconds,
        defaults.transition.lod_crossfade_seconds,
        0.02,
        3,
    );
    transition.min_scale = clamp(
        sourceTransition.min_scale,
        defaults.transition.min_scale,
        0.05,
        1,
    );
    transition.frustum_margin_cells = clamp(
        sourceTransition.frustum_margin_cells,
        defaults.transition.frustum_margin_cells,
        0,
        8,
    );

    const physics = target.physics || (target.physics = { ...defaults.physics });
    physics.enabled = boolOr(sourcePhysics.enabled, defaults.physics.enabled);
    physics.collision_margin_world = clamp(
        sourcePhysics.collision_margin_world,
        defaults.physics.collision_margin_world,
        0,
        2,
    );
    physics.query_margin_cells = clamp(
        sourcePhysics.query_margin_cells,
        defaults.physics.query_margin_cells,
        0.05,
        4,
    );

    const debug = target.debug || (target.debug = { ...defaults.debug });
    debug.enabled = boolOr(sourceDebug.enabled, defaults.debug.enabled);
    debug.trace_height_offset = clamp(
        sourceDebug.trace_height_offset,
        defaults.debug.trace_height_offset,
        -20,
        20,
    );
    const sourceDebugWithLegacy = sourceDebug as typeof sourceDebug & {
        grid_anchor?: unknown;
    };
    debug.hero_probe = sourceDebug.hero_probe === true
        || (
            sourceDebug.hero_probe == null
            && sourceDebugWithLegacy.grid_anchor === "hero"
        );
    delete (debug as IslandFieldDebugConfig & { grid_anchor?: unknown }).grid_anchor;
    debug.show_focus_cell = boolOr(sourceDebug.show_focus_cell, defaults.debug.show_focus_cell);
    debug.effective_zones = sourceDebug.effective_zones === true;
    debug.inner_lattice = sourceDebug.inner_lattice === "near" || sourceDebug.inner_lattice === "all"
        ? sourceDebug.inner_lattice
        : defaults.debug.inner_lattice;

    return target;
}

export function normalizeIslandFieldConfigInPlace(config: IslandFieldConfig) {
    return normalizeIslandFieldConfig(config, config);
}

export function islandFieldGenerationStateKey(config: IslandFieldConfig) {
    const g = config.generation;
    const s = config.shape;
    return [
        g.island_type,
        g.seed,
        g.density,
        g.spacing_cells,
        g.min_cell_y,
        g.max_cell_y,
        g.horizontal_jitter_cells,
        g.vertical_jitter_cells,
        s.radius_min_cells,
        s.radius_max_cells,
        s.top_relief_cells,
        s.edge_depth_cells,
        s.core_depth_cells,
        s.underside_power,
        s.boundary_irregularity,
        s.boundary_smoothness,
        s.contour_segments,
    ].join("|");
}

export function islandFieldResidencyStateKey(config: IslandFieldConfig) {
    const r = config.residency;
    return [
        r.near_window,
        r.mid_window,
        r.far_window,
        r.preload_window,
        r.max_records,
        r.near_resolution,
        r.mid_resolution,
        r.far_resolution,
    ].join("|");
}

export function islandFieldAppearanceStateKey(config: IslandFieldConfig) {
    const a = config.appearance;
    return [
        a.top_color,
        a.side_color,
        a.bottom_color,
        a.roughness,
        a.metalness,
        a.flat_shading ? 1 : 0,
        a.cast_shadows ? 1 : 0,
        a.receive_shadows ? 1 : 0,
    ].join("|");
}
