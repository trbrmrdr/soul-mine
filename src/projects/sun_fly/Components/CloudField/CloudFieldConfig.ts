import {
    CloudFieldStateConfig,
    createCloudFieldStateConfig,
    normalizeCloudFieldStateConfig,
} from "./CloudFieldStateConfig";
import {
    CloudFieldSkyConfig,
    CloudFieldSkyTimeConfig,
    createCloudFieldSkyConfig,
    createCloudFieldSkyTimeConfig,
    normalizeCloudFieldSkyConfig,
    normalizeCloudFieldSkyTimeConfig,
} from "./CloudFieldSkyTimeState";

export type CloudFieldVolumeQuality = "low" | "medium" | "high";
export type CloudFieldScreenMode = "source_reference" | "source_world";
export type CloudFieldScreenDebugView = "final" | "cloud_only" | "depth" | "density";
export type CloudFieldScreenDensityModel = "source" | "signed_lod";
export type CloudFieldColorResponse = "legacy_tint" | "true_palette";
export type CloudFieldIslandDistributionSource = "cloud_height" | "world_height_mask" | "full_surface";
export type CloudFieldIslandShapeVariant = "cloud_v1" | "tapered_v2";

export type CloudFieldVolumePalette = {
    shadow: string;
    body: string;
    light: string;
};

export type CloudFieldAppearanceConfig = {
    color_response: CloudFieldColorResponse;
    day: CloudFieldVolumePalette;
    night: CloudFieldVolumePalette;
    sun_day_color: string;
    sun_twilight_color: string;
};

export type CloudFieldVolumeGeometryConfig = {
    altitude: number;
    height: number;
    haze: number;
};

export type CloudFieldVolumeAppearanceConfig = {
    experimental_enabled: boolean;
    /** Upper-cloud geometry used only while the experiment is enabled. */
    experimental: CloudFieldVolumeGeometryConfig;
    /** Untouched screen-pass geometry restored when the experiment is disabled. */
    stable: CloudFieldVolumeGeometryConfig;
    underside_lift: number;
    underside_density: number;
};

export type CloudFieldIslandCloudsConfig = {
    experimental_enabled: boolean;
    mode: "upper_only" | "upper_island" | "island_only";
    shape_variant: CloudFieldIslandShapeVariant;
    distribution_source: CloudFieldIslandDistributionSource;
    height_min: number;
    height_max: number;
    height_invert: boolean;
    height_cutoff: number;
    height_softness: number;
    depth: number;
    surface_gap: number;
    /** Distance haze used only while marching the Island interval. */
    haze: number;
    density: number;
    edge_softness: number;
    detail: number;
    underside_taper: number;
};

export type CloudFieldSkyPathDebugConfig = {
    enabled: boolean;
    radius: number;
    sphere_opacity: number;
    path_width: number;
    samples: number;
    show_sphere: boolean;
    show_path: boolean;
    show_marker: boolean;
};

export const CLOUD_FIELD_VOLUME_DAY_PALETTE_DEFAULTS: Readonly<CloudFieldVolumePalette> = {
    shadow: "#526baf",
    body: "#eef5ff",
    light: "#ffc77e",
};

export const CLOUD_FIELD_VOLUME_NIGHT_PALETTE_DEFAULTS: Readonly<CloudFieldVolumePalette> = {
    shadow: "#25395f",
    body: "#6f8fbd",
    light: "#c4d8f2",
};

export const CLOUD_FIELD_SCREEN_QUALITY_STEPS: Record<CloudFieldVolumeQuality, number> = {
    low: 48,
    medium: 72,
    high: 96,
};
export const CLOUD_FIELD_SCREEN_FAR_CHUNKS_MAX = 63;
export const CLOUD_FIELD_SCREEN_WINDOW_MAX = 127;

// Старые CPU carrier/Soft/Cluster/Canvas preview и нечитавшиеся screen-поля
// больше не являются частью runtime-конфига. Явный список нужен, потому что normalizer сначала
// объединяет defaults с raw save и иначе сохранил бы неизвестные legacy keys.
const CLOUD_FIELD_REMOVED_LEGACY_KEYS = [
    "mesh_enabled",
    "soft_enabled",
    "soft_layers",
    "soft_detail",
    "soft_warp",
    "soft_drift",
    "soft_light",
    "soft_opacity",
    "cluster_enabled",
    "cluster_wireframe",
    "cluster_resolution",
    "cluster_threshold",
    "cluster_min_cells",
    "cluster_max_count",
    "cluster_segments",
    "cluster_padding",
    "cluster_vertical_scale",
    "wireframe",
    "chunk_resolution",
    "center_chunk_resolution",
    "map_resolution",
    "preview_enabled",
    "preview_size",
    "octaves",
    "lacunarity",
    "gain",
    "surface_follow",
    "radius_min",
    "radius_max",
    "lobes_per_cell",
    "lobe_spread",
    "lobe_scale_jitter",
    "vertical_scale",
    "opacity",
    "screen_far",
    "screen_edge_fix",
] as const;

export type CloudFieldVerticalBounds = {
    bottom: number;
    top: number;
    center: number;
    halfHeight: number;
};

/**
 * Единый world-space контракт вертикального cloud slab для render/debug/consumers.
 * Функция не читает runtime-состояние и пишет результат в переданный стабильный bag.
 */
export function resolveCloudFieldVerticalBounds(
    config: Pick<CloudFieldConfig, "altitude" | "height" | "screen_ground_clearance">,
    worldOriginY: number,
    terrainAmplitude: number,
    out: CloudFieldVerticalBounds,
) {
    const height = Math.max(0, Number(config.height) || 0);
    const halfHeight = height * 0.5;
    const requestedBottom = worldOriginY + (Number(config.altitude) || 0) - halfHeight;
    const clearance = Math.max(0, Number(config.screen_ground_clearance) || 0);
    const terrainTop = worldOriginY + Math.abs(Number(terrainAmplitude) || 0);
    const bottom = clearance > 0
        ? Math.max(requestedBottom, terrainTop + clearance)
        : requestedBottom;

    out.bottom = bottom;
    out.top = bottom + height;
    out.center = bottom + halfHeight;
    out.halfHeight = halfHeight;
    return out;
}

export type CloudFieldConfig = {
    enabled: boolean;
    screen_enabled: boolean;
    screen_clouds_enabled: boolean;
    screen_mode: CloudFieldScreenMode;
    screen_quality: CloudFieldVolumeQuality;
    screen_scale: number;
    screen_steps: number;
    screen_far_chunks: number;
    screen_warp: number;
    screen_detail: number;
    screen_density_model: CloudFieldScreenDensityModel;
    screen_lod_chunks: number;
    screen_wind: number;
    screen_opacity: number;
    screen_light: number;
    screen_shadow: number;
    screen_fog: number;
    screen_depth_bias: number;
    screen_dither_strength: number;
    screen_open_sky: number;
    screen_height_softness: number;
    screen_ground_clearance: number;
    screen_mood: number;
    screen_exposure: number;
    screen_wind_dir: number;
    screen_sun_elevation: number;
    screen_sun_azimuth: number;
    screen_sun_glow: number;
    screen_sun_flare: number;
    screen_debug_view: CloudFieldScreenDebugView;
    screen_bounds_debug: boolean;
    state_field: CloudFieldStateConfig;
    sky_time: CloudFieldSkyTimeConfig;
    sky: CloudFieldSkyConfig;
    appearance: CloudFieldAppearanceConfig;
    volume_appearance: CloudFieldVolumeAppearanceConfig;
    island_clouds: CloudFieldIslandCloudsConfig;
    sky_path_debug: CloudFieldSkyPathDebugConfig;
    // Reference lock: параметры только для source_reference, аналог ShaderToy input
    // (iMouse.x/y + time scale/pause). Дефолты воспроизводят эталонный вид 1:1.
    ref_mouse_x: number;
    ref_mouse_y: number;
    ref_time_scale: number;
    ref_pause: boolean;
    chunk_window: number;
    center_chunk_window: number;
    edge_fade_chunks: number;
    frequency: number;
    coverage: number;
    softness: number;
    seed: number;
    altitude: number;
    height: number;
    /** @deprecated Только входная миграция старых save/lab seed; normalizer удаляет поля. */
    color_low?: string;
    /** @deprecated Только входная миграция старых save/lab seed; normalizer удаляет поля. */
    color_mid?: string;
    /** @deprecated Только входная миграция старых save/lab seed; normalizer удаляет поля. */
    color_high?: string;
};

export function createCloudFieldConfig(): CloudFieldConfig {
    return {
        enabled: true,
        screen_enabled: true,
        screen_clouds_enabled: true,
        // Рабочий игровой режим по умолчанию: облака поверх реальной сцены.
        // source_reference остаётся отдельным locked-эталоном (preset "reference 1:1").
        screen_mode: "source_world" as CloudFieldScreenMode,
        screen_quality: "medium" as CloudFieldVolumeQuality,
        screen_scale: 0.5,
        screen_steps: 72,
        screen_far_chunks: 24,
        screen_warp: 1.35,
        screen_detail: 0.86,
        screen_density_model: "source" as CloudFieldScreenDensityModel,
        screen_lod_chunks: 24,
        screen_wind: 0.16,
        screen_opacity: 1.14,
        screen_light: 2.1,
        screen_shadow: 0.46,
        screen_fog: 0.1,
        screen_depth_bias: 0.08,
        screen_dither_strength: 0.42,
        screen_open_sky: 0.58,
        screen_height_softness: 0.52,
        // 0 keeps the original fly-through slab, values above 0 opt into a
        // terrain-cleared layer. The camera must never move this slab.
        screen_ground_clearance: 0,
        // mood по умолчанию совпадает со старой связкой mood=0.32+open_sky*0.58 при open_sky=0.58.
        screen_mood: 0.58,
        screen_exposure: 1,
        screen_wind_dir: -33,
        screen_sun_elevation: 16,
        screen_sun_azimuth: 122,
        screen_sun_glow: 1,
        screen_sun_flare: 0.85,
        screen_debug_view: "final" as CloudFieldScreenDebugView,
        screen_bounds_debug: false,
        state_field: createCloudFieldStateConfig(),
        sky_time: createCloudFieldSkyTimeConfig(),
        sky: createCloudFieldSkyConfig(),
        appearance: createCloudFieldAppearanceConfig(),
        volume_appearance: createCloudFieldVolumeAppearanceConfig(),
        island_clouds: createCloudFieldIslandCloudsConfig(),
        sky_path_debug: createCloudFieldSkyPathDebugConfig(),
        ref_mouse_x: 0,
        ref_mouse_y: 0.58,
        ref_time_scale: 1,
        ref_pause: false,
        chunk_window: 63,
        center_chunk_window: 15,
        edge_fade_chunks: 5,
        frequency: 0.032,
        coverage: 0.38,
        softness: 0.42,
        seed: 7,
        altitude: 15,
        height: 16,
    };
}

function readNumber(value: unknown, fallback: number) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}

function readBoolean(value: unknown, fallback: boolean) {
    return typeof value === "boolean" ? value : fallback;
}

function normalizeOddWindow(value: unknown, fallback: number) {
    const n = Math.max(1, Math.floor(readNumber(value, fallback)));
    return n % 2 === 0 ? n + 1 : n;
}

function clamp(value: number, min: number, max: number) {
    return Math.min(max, Math.max(min, value));
}

function readColor(value: unknown, fallback: string) {
    return typeof value === "string" && value.trim().length > 0 ? value : fallback;
}

function normalizeCloudFieldVolumePalette(
    source: Partial<CloudFieldVolumePalette> | null | undefined,
    fallback: Readonly<CloudFieldVolumePalette>,
): CloudFieldVolumePalette {
    const raw = source ?? {};
    return {
        shadow: readColor(raw.shadow, fallback.shadow),
        body: readColor(raw.body, fallback.body),
        light: readColor(raw.light, fallback.light),
    };
}

export function createCloudFieldAppearanceConfig(
    dayFallback: Partial<CloudFieldVolumePalette> | null = null,
    nightFallback: Partial<CloudFieldVolumePalette> | null = null,
): CloudFieldAppearanceConfig {
    return {
        color_response: "legacy_tint",
        day: normalizeCloudFieldVolumePalette(dayFallback, CLOUD_FIELD_VOLUME_DAY_PALETTE_DEFAULTS),
        night: normalizeCloudFieldVolumePalette(nightFallback, CLOUD_FIELD_VOLUME_NIGHT_PALETTE_DEFAULTS),
        sun_day_color: "#fff1c4",
        sun_twilight_color: "#f58a68",
    };
}

export function normalizeCloudFieldAppearanceConfig(
    source: Partial<CloudFieldAppearanceConfig> | null | undefined,
    legacyVolumeAppearance: Record<string, any> | null | undefined = null,
    legacyDayFallback: Partial<CloudFieldVolumePalette> | null = null,
): CloudFieldAppearanceConfig {
    const raw = source ?? {};
    const legacyVolume = legacyVolumeAppearance ?? {};
    const defaults = createCloudFieldAppearanceConfig(legacyDayFallback);
    const response = String(raw.color_response ?? "");
    return {
        color_response: response === "true_palette"
            ? "true_palette"
            : response === "legacy_tint"
                ? "legacy_tint"
                : legacyVolume.experimental_enabled === true ? "true_palette" : defaults.color_response,
        day: normalizeCloudFieldVolumePalette(raw.day ?? legacyVolume.day, defaults.day),
        night: normalizeCloudFieldVolumePalette(raw.night ?? legacyVolume.night, defaults.night),
        sun_day_color: readColor(raw.sun_day_color, defaults.sun_day_color),
        sun_twilight_color: readColor(raw.sun_twilight_color, defaults.sun_twilight_color),
    };
}

export function normalizeCloudFieldAppearanceConfigInPlace(
    target: CloudFieldAppearanceConfig,
    source: Partial<CloudFieldAppearanceConfig> | null | undefined = target,
) {
    const normalized = normalizeCloudFieldAppearanceConfig(source);
    const day = target.day;
    const night = target.night;
    target.color_response = normalized.color_response;
    target.sun_day_color = normalized.sun_day_color;
    target.sun_twilight_color = normalized.sun_twilight_color;
    Object.assign(day, normalized.day);
    Object.assign(night, normalized.night);
    return target;
}

export function createCloudFieldVolumeGeometryConfig(
    source: Partial<CloudFieldVolumeGeometryConfig> | null = null,
): CloudFieldVolumeGeometryConfig {
    return {
        altitude: readNumber(source?.altitude, 15),
        height: Math.max(0, readNumber(source?.height, 16)),
        haze: clamp(readNumber(source?.haze, 0.1), 0, 1),
    };
}

function normalizeCloudFieldVolumeGeometryConfig(
    source: Partial<CloudFieldVolumeGeometryConfig> | null | undefined,
    fallback: CloudFieldVolumeGeometryConfig,
) {
    return {
        altitude: readNumber(source?.altitude, fallback.altitude),
        height: Math.max(0, readNumber(source?.height, fallback.height)),
        haze: clamp(readNumber(source?.haze, fallback.haze), 0, 1),
    };
}

export function createCloudFieldVolumeAppearanceConfig(
    geometryFallback: Partial<CloudFieldVolumeGeometryConfig> | null = null,
): CloudFieldVolumeAppearanceConfig {
    const base = createCloudFieldVolumeGeometryConfig(geometryFallback);
    return {
        experimental_enabled: false,
        experimental: { ...base },
        stable: { ...base },
        underside_lift: 0.3,
        underside_density: 0.82,
    };
}

export function normalizeCloudFieldVolumeAppearanceConfig(
    source: Partial<CloudFieldVolumeAppearanceConfig> | null | undefined,
    geometryFallback: Partial<CloudFieldVolumeGeometryConfig> | null = null,
): CloudFieldVolumeAppearanceConfig {
    const defaults = createCloudFieldVolumeAppearanceConfig(geometryFallback);
    const raw = source ?? {};
    const legacy = raw as Record<string, any>;
    const legacyProfiles = legacy.profiles ?? {};
    const legacyProfile = String(legacy.profile ?? "both");
    // Old Island profile reused root Altitude/Height as gap/depth. For the new
    // independent layer model the upper volume must instead inherit Both.
    const legacySelected = legacyProfile === "island"
        ? legacyProfiles.both
        : legacyProfiles[legacyProfile];
    return {
        experimental_enabled: readBoolean(raw.experimental_enabled, defaults.experimental_enabled),
        experimental: normalizeCloudFieldVolumeGeometryConfig(
            legacy.experimental ?? legacySelected,
            defaults.experimental,
        ),
        stable: normalizeCloudFieldVolumeGeometryConfig(raw.stable, defaults.stable),
        underside_lift: clamp(readNumber(raw.underside_lift, defaults.underside_lift), 0, 1),
        underside_density: clamp(readNumber(raw.underside_density, defaults.underside_density), 0.25, 1),
    };
}

/**
 * Нормализует volume appearance без замены объектов, к которым уже привязан GUI.
 */
export function normalizeCloudFieldVolumeAppearanceConfigInPlace(
    target: CloudFieldVolumeAppearanceConfig,
    source: Partial<CloudFieldVolumeAppearanceConfig> | null | undefined = target,
    geometryFallback: Partial<CloudFieldVolumeGeometryConfig> | null = null,
) {
    const normalized = normalizeCloudFieldVolumeAppearanceConfig(source, geometryFallback);
    const experimental = target.experimental;
    const stable = target.stable;
    target.experimental_enabled = normalized.experimental_enabled;
    target.underside_lift = normalized.underside_lift;
    target.underside_density = normalized.underside_density;
    Object.assign(experimental, normalized.experimental);
    Object.assign(stable, normalized.stable);
    return target;
}

export function createCloudFieldIslandCloudsConfig(): CloudFieldIslandCloudsConfig {
    return {
        experimental_enabled: false,
        mode: "upper_only",
        shape_variant: "cloud_v1",
        distribution_source: "cloud_height",
        // Morph defaults are -0.04..0.04 m at 0.1 m/world-unit.
        height_min: -0.4,
        height_max: 0.4,
        height_invert: false,
        height_cutoff: 0.5,
        height_softness: 0.08,
        depth: 8,
        surface_gap: 0.2,
        haze: 0.1,
        density: 0.8,
        edge_softness: 0.2,
        detail: 0.65,
        underside_taper: 0.72,
    };
}

export function normalizeCloudFieldIslandCloudsConfig(
    source: Partial<CloudFieldIslandCloudsConfig> | null | undefined,
): CloudFieldIslandCloudsConfig {
    const defaults = createCloudFieldIslandCloudsConfig();
    const raw = source ?? {};
    return {
        experimental_enabled: readBoolean(raw.experimental_enabled, defaults.experimental_enabled),
        mode: raw.mode === "upper_island" || raw.mode === "island_only" ? raw.mode : "upper_only",
        shape_variant: raw.shape_variant === "tapered_v2" ? "tapered_v2" : "cloud_v1",
        distribution_source: raw.distribution_source === "world_height_mask"
            || raw.distribution_source === "full_surface"
            ? raw.distribution_source
            : "cloud_height",
        height_min: readNumber(raw.height_min, defaults.height_min),
        height_max: readNumber(raw.height_max, defaults.height_max),
        height_invert: readBoolean(raw.height_invert, defaults.height_invert),
        height_cutoff: clamp(readNumber(raw.height_cutoff, defaults.height_cutoff), 0, 1),
        height_softness: clamp(readNumber(raw.height_softness, defaults.height_softness), 0.001, 0.5),
        depth: clamp(readNumber(raw.depth, defaults.depth), 0.1, 80),
        surface_gap: clamp(readNumber(raw.surface_gap, defaults.surface_gap), 0, 20),
        haze: clamp(readNumber(raw.haze, defaults.haze), 0, 1),
        density: clamp(readNumber(raw.density, defaults.density), 0, 2),
        edge_softness: clamp(readNumber(raw.edge_softness, defaults.edge_softness), 0.001, 1),
        detail: clamp(readNumber(raw.detail, defaults.detail), 0, 2),
        underside_taper: clamp(readNumber(raw.underside_taper, defaults.underside_taper), 0, 1),
    };
}

export function createCloudFieldSkyPathDebugConfig(): CloudFieldSkyPathDebugConfig {
    return {
        enabled: false,
        radius: 32,
        sphere_opacity: 0.08,
        path_width: 0.35,
        samples: 96,
        show_sphere: true,
        show_path: true,
        show_marker: true,
    };
}

export function normalizeCloudFieldSkyPathDebugConfig(
    source: Partial<CloudFieldSkyPathDebugConfig> | null | undefined,
): CloudFieldSkyPathDebugConfig {
    const defaults = createCloudFieldSkyPathDebugConfig();
    const raw = source ?? {};
    return {
        enabled: readBoolean(raw.enabled, defaults.enabled),
        radius: clamp(readNumber(raw.radius, defaults.radius), 2, 500),
        sphere_opacity: clamp(readNumber(raw.sphere_opacity, defaults.sphere_opacity), 0, 0.5),
        path_width: clamp(readNumber(raw.path_width, defaults.path_width), 0.02, 10),
        samples: clamp(Math.floor(readNumber(raw.samples, defaults.samples)), 12, 360),
        show_sphere: readBoolean(raw.show_sphere, defaults.show_sphere),
        show_path: readBoolean(raw.show_path, defaults.show_path),
        show_marker: readBoolean(raw.show_marker, defaults.show_marker),
    };
}

export function captureCloudFieldVolumeGeometry(
    target: CloudFieldVolumeGeometryConfig,
    config: Pick<CloudFieldConfig, "altitude" | "height" | "screen_fog">,
) {
    target.altitude = readNumber(config.altitude, target.altitude);
    target.height = Math.max(0, readNumber(config.height, target.height));
    target.haze = clamp(readNumber(config.screen_fog, target.haze), 0, 1);
    return target;
}

export function applyCloudFieldVolumeGeometry(
    config: Pick<CloudFieldConfig, "altitude" | "height" | "screen_fog">,
    geometry: CloudFieldVolumeGeometryConfig,
) {
    config.altitude = geometry.altitude;
    config.height = geometry.height;
    config.screen_fog = geometry.haze;
    return config;
}

export function normalizeCloudFieldConfig(source: Partial<CloudFieldConfig> | null | undefined): CloudFieldConfig {
    const defaults = createCloudFieldConfig();
    const raw = source ?? {};
    const config = {
        ...defaults,
        ...raw,
    };

    config.enabled = readBoolean(config.enabled, defaults.enabled);
    config.screen_enabled = readBoolean(config.screen_enabled, defaults.screen_enabled);
    config.screen_clouds_enabled = readBoolean(config.screen_clouds_enabled, defaults.screen_clouds_enabled);
    const rawScreenMode = String((config as any).screen_mode ?? "");
    const looksLikeOldSourceSeed = rawScreenMode === "raymarch_debug"
        && readNumber((config as any).screen_steps, 0) <= 24
        && readNumber((config as any).screen_warp, 0) >= 1.8
        && readNumber((config as any).screen_open_sky, 1) < 0.3;
    const looksLikeThinGameSky = rawScreenMode === "source_world"
        && readNumber(raw.screen_steps, defaults.screen_steps) <= 24
        && readNumber(raw.coverage, defaults.coverage) < 0.08
        && (
            readNumber(raw.screen_opacity, defaults.screen_opacity) > 1.8
            || readNumber(raw.screen_fog, defaults.screen_fog) > 0.35
        );
    const legacyScreenFar = readNumber((raw as any).screen_far, defaults.screen_far_chunks * 5);
    const isPreChunkFarConfig = raw && typeof raw === "object" && !("screen_far_chunks" in raw);
    const looksLikeOverstretchedGameSky = rawScreenMode === "source_world"
        && isPreChunkFarConfig
        && legacyScreenFar > 180
        && readNumber(raw.coverage, defaults.coverage) < 0.12
        && readNumber(raw.screen_detail, defaults.screen_detail) < 0.4
        && readNumber(raw.screen_opacity, defaults.screen_opacity) > 1.5;
    if (looksLikeThinGameSky || looksLikeOverstretchedGameSky) {
        Object.assign(config, {
            screen_quality: "high",
            // Не форсируем full-res march: 1.0 давала 4x пикселей против дефолта
            // и была главным GPU-пожирателем в игровых сейвах (Phase 5a).
            screen_scale: 0.75,
            screen_far_chunks: 28,
            screen_warp: 1.35,
            screen_detail: 0.86,
            screen_density_model: "source",
            screen_lod_chunks: 24,
            screen_wind: 0.446,
            screen_opacity: 1.14,
            screen_light: 2.1,
            screen_shadow: 0.46,
            screen_fog: 0.1,
            screen_depth_bias: 0.08,
            screen_dither_strength: 0.42,
            screen_open_sky: 0.58,
            screen_height_softness: 0.52,
            screen_mood: 0.58,
            screen_exposure: 1,
            screen_wind_dir: -33,
            screen_sun_elevation: 16,
            screen_sun_azimuth: 122,
            screen_sun_glow: 1,
            screen_sun_flare: 0.85,
            chunk_window: 63,
            center_chunk_window: 15,
            edge_fade_chunks: 5,
            frequency: 0.032,
            coverage: 0.38,
            softness: 0.42,
            altitude: 15,
            height: 16,
        });
    }
    // Основные режимы: source_world (игровой) и source_reference (эталон).
    // Legacy source_clouds/flow_volume/fast_field/raymarch_debug мигрируют в source_world.
    config.screen_mode = rawScreenMode === "source_reference"
            ? "source_reference"
            : "source_world";
    config.screen_quality = config.screen_quality === "low" || config.screen_quality === "high"
        ? config.screen_quality
        : "medium";
    const requestedScreenScale = readNumber(config.screen_scale, defaults.screen_scale);
    config.screen_scale = requestedScreenScale >= 0.875
        ? 1
        : requestedScreenScale >= 0.625
            ? 0.75
            : 0.5;
    // Quality owns source_world step count. Older saves could keep "high" with tiny
    // manual step values, which made the game sky flatter than the lab version.
    config.screen_steps = CLOUD_FIELD_SCREEN_QUALITY_STEPS[config.screen_quality];
    config.screen_far_chunks = clamp(
        Math.floor(readNumber(config.screen_far_chunks, legacyScreenFar / 5)),
        2,
        CLOUD_FIELD_SCREEN_FAR_CHUNKS_MAX,
    );
    config.state_field = normalizeCloudFieldStateConfig((config as any).state_field);
    config.sky_time = normalizeCloudFieldSkyTimeConfig((config as any).sky_time);
    config.sky = normalizeCloudFieldSkyConfig((config as any).sky);
    config.sky_path_debug = normalizeCloudFieldSkyPathDebugConfig((raw as any).sky_path_debug);
    delete (config as any).experimental_lod;
    config.screen_warp = clamp(readNumber(config.screen_warp, defaults.screen_warp), 0, 3);
    config.screen_detail = clamp(readNumber(config.screen_detail, defaults.screen_detail), 0, 2);
    config.screen_density_model = config.screen_density_model === "signed_lod" ? "signed_lod" : "source";
    config.screen_lod_chunks = clamp(Math.floor(readNumber(config.screen_lod_chunks, defaults.screen_lod_chunks)), 2, CLOUD_FIELD_SCREEN_WINDOW_MAX);
    config.screen_wind = clamp(readNumber(config.screen_wind, defaults.screen_wind), 0, 3);
    config.screen_opacity = clamp(readNumber(config.screen_opacity, defaults.screen_opacity), 0, 3);
    config.screen_light = clamp(readNumber(config.screen_light, defaults.screen_light), 0, 4);
    config.screen_shadow = clamp(readNumber(config.screen_shadow, defaults.screen_shadow), 0, 1);
    config.screen_fog = clamp(readNumber(config.screen_fog, defaults.screen_fog), 0, 1);
    config.screen_depth_bias = clamp(readNumber(config.screen_depth_bias, defaults.screen_depth_bias), 0, 2);
    config.screen_dither_strength = clamp(readNumber(config.screen_dither_strength, defaults.screen_dither_strength), 0, 1);
    config.screen_open_sky = clamp(readNumber(config.screen_open_sky, defaults.screen_open_sky), 0, 1);
    config.screen_height_softness = clamp(readNumber(config.screen_height_softness, defaults.screen_height_softness), 0, 1);
    config.screen_ground_clearance = clamp(readNumber(config.screen_ground_clearance, defaults.screen_ground_clearance), 0, 50);
    config.screen_mood = clamp(readNumber(config.screen_mood, defaults.screen_mood), 0, 1);
    config.screen_exposure = clamp(readNumber(config.screen_exposure, defaults.screen_exposure), 0.1, 3);
    config.screen_wind_dir = clamp(readNumber(config.screen_wind_dir, defaults.screen_wind_dir), -180, 180);
    config.screen_sun_elevation = clamp(readNumber(config.screen_sun_elevation, defaults.screen_sun_elevation), -25, 85);
    config.screen_sun_azimuth = clamp(readNumber(config.screen_sun_azimuth, defaults.screen_sun_azimuth), -180, 180);
    config.screen_sun_glow = clamp(readNumber(config.screen_sun_glow, defaults.screen_sun_glow), 0, 3);
    config.screen_sun_flare = clamp(readNumber(config.screen_sun_flare, defaults.screen_sun_flare), 0, 3);
    config.screen_bounds_debug = readBoolean(config.screen_bounds_debug, defaults.screen_bounds_debug);
    config.ref_mouse_x = clamp(readNumber(config.ref_mouse_x, defaults.ref_mouse_x), 0, 1);
    config.ref_mouse_y = clamp(readNumber(config.ref_mouse_y, defaults.ref_mouse_y), 0, 1);
    config.ref_time_scale = clamp(readNumber(config.ref_time_scale, defaults.ref_time_scale), 0, 4);
    config.ref_pause = readBoolean(config.ref_pause, defaults.ref_pause);
    config.screen_debug_view = config.screen_debug_view === "cloud_only"
        || config.screen_debug_view === "depth"
        || config.screen_debug_view === "density"
        ? config.screen_debug_view
        : "final";
    delete (config as any).volume_enabled;
    delete (config as any).volume_mode;
    delete (config as any).volume_quality;
    delete (config as any).volume_res;
    delete (config as any).volume_segments;
    delete (config as any).volume_puff;
    delete (config as any).volume_noise;
    delete (config as any).volume_edge_soft;
    delete (config as any).volume_opacity;
    delete (config as any).volume_light;
    delete (config as any).volume_fog;
    delete (config as any).volume_wireframe;
    delete (config as any).volume_solid_debug;
    delete (config as any).volume_bounds_debug;
    // Удалённый 2D Hero Wake не переносим в нормализованный конфиг: он не
    // создавал нужного объёмного следа, но добавлял CPU/GPU стоимость raymarch.
    delete (config as any).hero_radius;
    delete (config as any).hero_radius_k;
    delete (config as any).hero_wake_enabled;
    delete (config as any).hero_wake;
    delete (config as any).hero_wake_close;
    delete (config as any).hero_wake_push;
    delete (config as any).hero_wake_tint;
    delete (config as any).hero_wake_debug;
    config.chunk_window = clamp(normalizeOddWindow(config.chunk_window, defaults.chunk_window), 1, CLOUD_FIELD_SCREEN_WINDOW_MAX);
    const minChunkWindowForFar = normalizeOddWindow(config.screen_far_chunks * 2 + 1, defaults.chunk_window);
    config.chunk_window = clamp(Math.max(config.chunk_window, minChunkWindowForFar), 1, CLOUD_FIELD_SCREEN_WINDOW_MAX);
    config.center_chunk_window = clamp(normalizeOddWindow(config.center_chunk_window, defaults.center_chunk_window), 1, config.chunk_window);
    config.edge_fade_chunks = clamp(readNumber(config.edge_fade_chunks, defaults.edge_fade_chunks), 0, 8);
    config.frequency = Math.max(0.0001, readNumber(config.frequency, defaults.frequency));
    config.coverage = clamp(readNumber(config.coverage, defaults.coverage), 0, 1);
    config.softness = clamp(readNumber(config.softness, defaults.softness), 0.001, 0.8);
    config.seed = readNumber(config.seed, defaults.seed);
    config.altitude = readNumber(config.altitude, defaults.altitude);
    config.height = Math.max(0, readNumber(config.height, defaults.height));
    const legacyDayPalette = {
        shadow: readColor((raw as any).color_low, CLOUD_FIELD_VOLUME_DAY_PALETTE_DEFAULTS.shadow),
        body: readColor((raw as any).color_mid, CLOUD_FIELD_VOLUME_DAY_PALETTE_DEFAULTS.body),
        light: readColor((raw as any).color_high, CLOUD_FIELD_VOLUME_DAY_PALETTE_DEFAULTS.light),
    };
    config.appearance = normalizeCloudFieldAppearanceConfig(
        (raw as any).appearance,
        (raw as any).volume_appearance,
        legacyDayPalette,
    );
    const rawVolumeAppearance = (raw as any).volume_appearance as Record<string, any> | undefined;
    config.volume_appearance = normalizeCloudFieldVolumeAppearanceConfig(
        rawVolumeAppearance,
        {
            altitude: config.altitude,
            height: config.height,
            haze: config.screen_fog,
        },
    );
    config.island_clouds = normalizeCloudFieldIslandCloudsConfig((raw as any).island_clouds);
    if (rawVolumeAppearance?.profile === "island") {
        const legacyIsland = rawVolumeAppearance.profiles?.island;
        const rawIsland = (raw as any).island_clouds ?? {};
        config.island_clouds.experimental_enabled = true;
        config.island_clouds.mode = "island_only";
        if (rawIsland.depth == null && legacyIsland?.height != null) {
            config.island_clouds.depth = clamp(readNumber(legacyIsland.height, 8), 0.1, 80);
        }
        if (rawIsland.surface_gap == null && legacyIsland?.altitude != null) {
            config.island_clouds.surface_gap = clamp(readNumber(legacyIsland.altitude, 0.2), 0, 20);
        }
        if (rawIsland.haze == null && legacyIsland?.haze != null) {
            config.island_clouds.haze = clamp(readNumber(legacyIsland.haze, 0.1), 0, 1);
        }
    }
    if (config.volume_appearance.experimental_enabled) {
        applyCloudFieldVolumeGeometry(config, config.volume_appearance.experimental);
    } else {
        applyCloudFieldVolumeGeometry(config, config.volume_appearance.stable);
    }
    delete (config as any).color_low;
    delete (config as any).color_mid;
    delete (config as any).color_high;
    CLOUD_FIELD_REMOVED_LEGACY_KEYS.forEach((key) => delete (config as any)[key]);
    return config;
}
