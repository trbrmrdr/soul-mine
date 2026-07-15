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
export type CloudFieldVolumeRenderSides = "both" | "above" | "below";
export type CloudFieldVolumeProfileId = "both" | "above" | "below" | "island";
export type CloudFieldColorResponse = "legacy_tint" | "true_palette";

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

export type CloudFieldVolumeProfileConfig = {
    altitude: number;
    height: number;
    haze: number;
};

export type CloudFieldVolumeProfilesConfig = Record<CloudFieldVolumeProfileId, CloudFieldVolumeProfileConfig>;

export type CloudFieldVolumeAppearanceConfig = {
    experimental_enabled: boolean;
    profile: CloudFieldVolumeProfileId;
    // Runtime compatibility for the current shader. Profile is the canonical UI value.
    render_sides: CloudFieldVolumeRenderSides;
    profiles: CloudFieldVolumeProfilesConfig;
    stable: CloudFieldVolumeProfileConfig;
    underside_lift: number;
    underside_density: number;
};

export type CloudFieldIslandCloudsConfig = {
    experimental_enabled: boolean;
    mode: "upper_only" | "upper_island" | "island_only";
    render_sides: "both" | "below";
    depth: number;
    surface_gap: number;
    density: number;
    edge_softness: number;
    detail: number;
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
    mesh_enabled: boolean;
    screen_enabled: boolean;
    screen_clouds_enabled: boolean;
    screen_mode: CloudFieldScreenMode;
    screen_quality: CloudFieldVolumeQuality;
    screen_scale: number;
    screen_steps: number;
    screen_far: number;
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
    screen_edge_fix: number;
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
    soft_enabled: boolean;
    soft_layers: number;
    soft_detail: number;
    soft_warp: number;
    soft_drift: number;
    soft_light: number;
    soft_opacity: number;
    cluster_enabled: boolean;
    preview_enabled: boolean;
    wireframe: boolean;
    cluster_wireframe: boolean;
    chunk_window: number;
    chunk_resolution: number;
    center_chunk_window: number;
    center_chunk_resolution: number;
    edge_fade_chunks: number;
    cluster_resolution: number;
    cluster_threshold: number;
    cluster_min_cells: number;
    cluster_max_count: number;
    cluster_segments: number;
    cluster_padding: number;
    cluster_vertical_scale: number;
    map_resolution: number;
    preview_size: number;
    frequency: number;
    octaves: number;
    lacunarity: number;
    gain: number;
    coverage: number;
    softness: number;
    seed: number;
    altitude: number;
    height: number;
    surface_follow: number;
    radius_min: number;
    radius_max: number;
    lobes_per_cell: number;
    lobe_spread: number;
    lobe_scale_jitter: number;
    vertical_scale: number;
    opacity: number;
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
        mesh_enabled: false,
        screen_enabled: true,
        screen_clouds_enabled: true,
        // Рабочий игровой режим по умолчанию: облака поверх реальной сцены.
        // source_reference остаётся отдельным locked-эталоном (preset "reference 1:1").
        screen_mode: "source_world" as CloudFieldScreenMode,
        screen_quality: "medium" as CloudFieldVolumeQuality,
        screen_scale: 0.5,
        screen_steps: 72,
        screen_far: 120,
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
        screen_edge_fix: 0.06,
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
        soft_enabled: false,
        soft_layers: 4,
        soft_detail: 0.55,
        soft_warp: 0.65,
        soft_drift: 0.12,
        soft_light: 0.85,
        soft_opacity: 0.62,
        cluster_enabled: false,
        preview_enabled: true,
        wireframe: false,
        cluster_wireframe: false,
        chunk_window: 63,
        chunk_resolution: 5,
        center_chunk_window: 15,
        center_chunk_resolution: 8,
        edge_fade_chunks: 5,
        cluster_resolution: 48,
        cluster_threshold: 0.38,
        cluster_min_cells: 6,
        cluster_max_count: 32,
        cluster_segments: 10,
        cluster_padding: 1.18,
        cluster_vertical_scale: 0.55,
        map_resolution: 128,
        preview_size: 168,
        frequency: 0.032,
        octaves: 4,
        lacunarity: 2.08,
        gain: 0.52,
        coverage: 0.38,
        softness: 0.42,
        seed: 7,
        altitude: 15,
        height: 16,
        surface_follow: 0.25,
        radius_min: 0.22,
        radius_max: 1.15,
        lobes_per_cell: 2,
        lobe_spread: 0.55,
        lobe_scale_jitter: 0.38,
        vertical_scale: 0.42,
        opacity: 0.48,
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

export function createCloudFieldVolumeProfileConfig(
    source: Partial<CloudFieldVolumeProfileConfig> | null = null,
): CloudFieldVolumeProfileConfig {
    return {
        altitude: readNumber(source?.altitude, 15),
        height: Math.max(0, readNumber(source?.height, 16)),
        haze: clamp(readNumber(source?.haze, 0.1), 0, 1),
    };
}

function normalizeCloudFieldVolumeProfileConfig(
    source: Partial<CloudFieldVolumeProfileConfig> | null | undefined,
    fallback: CloudFieldVolumeProfileConfig,
) {
    return {
        altitude: readNumber(source?.altitude, fallback.altitude),
        height: Math.max(0, readNumber(source?.height, fallback.height)),
        haze: clamp(readNumber(source?.haze, fallback.haze), 0, 1),
    };
}

export function createCloudFieldVolumeAppearanceConfig(
    profileFallback: Partial<CloudFieldVolumeProfileConfig> | null = null,
): CloudFieldVolumeAppearanceConfig {
    const base = createCloudFieldVolumeProfileConfig(profileFallback);
    const createProfile = () => ({ ...base });
    return {
        experimental_enabled: false,
        profile: "both",
        render_sides: "both",
        profiles: {
            both: createProfile(),
            above: createProfile(),
            below: createProfile(),
            // Island is surface-relative: altitude is the gap below Morph cap,
            // height is the underside depth. It must not inherit world altitude.
            island: { altitude: 0.2, height: 8, haze: base.haze },
        },
        stable: createProfile(),
        underside_lift: 0.3,
        underside_density: 0.82,
    };
}

export function normalizeCloudFieldVolumeAppearanceConfig(
    source: Partial<CloudFieldVolumeAppearanceConfig> | null | undefined,
    profileFallback: Partial<CloudFieldVolumeProfileConfig> | null = null,
): CloudFieldVolumeAppearanceConfig {
    const defaults = createCloudFieldVolumeAppearanceConfig(profileFallback);
    const raw = source ?? {};
    const renderSides = String(raw.render_sides ?? "");
    const rawProfile = String(raw.profile ?? "");
    const profile: CloudFieldVolumeProfileId = rawProfile === "above"
        || rawProfile === "below"
        || rawProfile === "island"
        || rawProfile === "both"
        ? rawProfile
        : renderSides === "above" || renderSides === "below" ? renderSides : "both";
    const rawProfiles = raw.profiles ?? ({} as CloudFieldVolumeProfilesConfig);
    const profiles: CloudFieldVolumeProfilesConfig = {
        both: normalizeCloudFieldVolumeProfileConfig(rawProfiles.both, defaults.profiles.both),
        above: normalizeCloudFieldVolumeProfileConfig(rawProfiles.above, defaults.profiles.above),
        below: normalizeCloudFieldVolumeProfileConfig(rawProfiles.below, defaults.profiles.below),
        island: normalizeCloudFieldVolumeProfileConfig(rawProfiles.island, defaults.profiles.island),
    };
    profiles.island.altitude = clamp(profiles.island.altitude, 0, 20);
    profiles.island.height = clamp(profiles.island.height, 0.1, 80);
    return {
        experimental_enabled: readBoolean(raw.experimental_enabled, defaults.experimental_enabled),
        profile,
        render_sides: profile === "above" || profile === "below" ? profile : "both",
        profiles,
        stable: normalizeCloudFieldVolumeProfileConfig(raw.stable, defaults.stable),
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
    profileFallback: Partial<CloudFieldVolumeProfileConfig> | null = null,
) {
    const normalized = normalizeCloudFieldVolumeAppearanceConfig(source, profileFallback);
    const profiles = target.profiles;
    const stable = target.stable;
    target.experimental_enabled = normalized.experimental_enabled;
    target.profile = normalized.profile;
    target.render_sides = normalized.render_sides;
    target.underside_lift = normalized.underside_lift;
    target.underside_density = normalized.underside_density;
    Object.assign(profiles.both, normalized.profiles.both);
    Object.assign(profiles.above, normalized.profiles.above);
    Object.assign(profiles.below, normalized.profiles.below);
    Object.assign(profiles.island, normalized.profiles.island);
    Object.assign(stable, normalized.stable);
    return target;
}

export function createCloudFieldIslandCloudsConfig(): CloudFieldIslandCloudsConfig {
    return {
        experimental_enabled: false,
        mode: "upper_only",
        render_sides: "below",
        depth: 8,
        surface_gap: 0.2,
        density: 0.8,
        edge_softness: 0.2,
        detail: 0.65,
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
        render_sides: raw.render_sides === "both" ? "both" : "below",
        depth: clamp(readNumber(raw.depth, defaults.depth), 0.1, 80),
        surface_gap: clamp(readNumber(raw.surface_gap, defaults.surface_gap), 0, 20),
        density: clamp(readNumber(raw.density, defaults.density), 0, 2),
        edge_softness: clamp(readNumber(raw.edge_softness, defaults.edge_softness), 0.001, 1),
        detail: clamp(readNumber(raw.detail, defaults.detail), 0, 2),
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

export function captureCloudFieldVolumeProfile(
    target: CloudFieldVolumeProfileConfig,
    config: Pick<CloudFieldConfig, "altitude" | "height" | "screen_fog">,
) {
    target.altitude = readNumber(config.altitude, target.altitude);
    target.height = Math.max(0, readNumber(config.height, target.height));
    target.haze = clamp(readNumber(config.screen_fog, target.haze), 0, 1);
    return target;
}

export function applyCloudFieldVolumeProfile(
    config: Pick<CloudFieldConfig, "altitude" | "height" | "screen_fog">,
    profile: CloudFieldVolumeProfileConfig,
) {
    config.altitude = profile.altitude;
    config.height = profile.height;
    config.screen_fog = profile.haze;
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
    config.mesh_enabled = false;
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
    const isPreChunkFarConfig = raw && typeof raw === "object" && !("screen_far_chunks" in raw);
    const looksLikeOverstretchedGameSky = rawScreenMode === "source_world"
        && isPreChunkFarConfig
        && readNumber(raw.screen_far, defaults.screen_far) > 180
        && readNumber(raw.coverage, defaults.coverage) < 0.12
        && readNumber(raw.screen_detail, defaults.screen_detail) < 0.4
        && readNumber(raw.screen_opacity, defaults.screen_opacity) > 1.5;
    if (looksLikeThinGameSky || looksLikeOverstretchedGameSky) {
        Object.assign(config, {
            screen_quality: "high",
            // Не форсируем full-res march: 1.0 давала 4x пикселей против дефолта
            // и была главным GPU-пожирателем в игровых сейвах (Phase 5a).
            screen_scale: 0.75,
            screen_far: 140,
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
            screen_edge_fix: 0.06,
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
    config.screen_far = clamp(readNumber(config.screen_far, defaults.screen_far), 10, 400);
    config.screen_far_chunks = clamp(Math.floor(readNumber(config.screen_far_chunks, config.screen_far / 5)), 2, CLOUD_FIELD_SCREEN_FAR_CHUNKS_MAX);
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
    config.screen_edge_fix = clamp(readNumber(config.screen_edge_fix, defaults.screen_edge_fix), 0, 1);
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
    config.screen_debug_view = "final";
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
    config.soft_enabled = false;
    config.soft_layers = clamp(Math.floor(readNumber(config.soft_layers, defaults.soft_layers)), 1, 7);
    config.soft_detail = clamp(readNumber(config.soft_detail, defaults.soft_detail), 0, 2);
    config.soft_warp = clamp(readNumber(config.soft_warp, defaults.soft_warp), 0, 3);
    config.soft_drift = clamp(readNumber(config.soft_drift, defaults.soft_drift), 0, 2);
    config.soft_light = clamp(readNumber(config.soft_light, defaults.soft_light), 0, 2);
    config.soft_opacity = clamp(readNumber(config.soft_opacity, defaults.soft_opacity), 0, 1);
    config.cluster_enabled = false;
    config.preview_enabled = readBoolean(config.preview_enabled, defaults.preview_enabled);
    config.wireframe = false;
    config.cluster_wireframe = false;
    config.chunk_window = clamp(normalizeOddWindow(config.chunk_window, defaults.chunk_window), 1, CLOUD_FIELD_SCREEN_WINDOW_MAX);
    const minChunkWindowForFar = normalizeOddWindow(config.screen_far_chunks * 2 + 1, defaults.chunk_window);
    config.chunk_window = clamp(Math.max(config.chunk_window, minChunkWindowForFar), 1, CLOUD_FIELD_SCREEN_WINDOW_MAX);
    config.chunk_resolution = clamp(Math.floor(readNumber(config.chunk_resolution, defaults.chunk_resolution)), 1, 32);
    config.center_chunk_window = clamp(normalizeOddWindow(config.center_chunk_window, defaults.center_chunk_window), 1, config.chunk_window);
    config.center_chunk_resolution = clamp(Math.floor(readNumber(config.center_chunk_resolution, defaults.center_chunk_resolution)), 1, 40);
    config.edge_fade_chunks = clamp(readNumber(config.edge_fade_chunks, defaults.edge_fade_chunks), 0, 8);
    config.cluster_resolution = clamp(Math.floor(readNumber(config.cluster_resolution, defaults.cluster_resolution)), 8, 128);
    config.cluster_threshold = clamp(readNumber(config.cluster_threshold, defaults.cluster_threshold), 0.001, 1);
    config.cluster_min_cells = clamp(Math.floor(readNumber(config.cluster_min_cells, defaults.cluster_min_cells)), 1, 128);
    config.cluster_max_count = clamp(Math.floor(readNumber(config.cluster_max_count, defaults.cluster_max_count)), 1, 128);
    config.cluster_segments = clamp(Math.floor(readNumber(config.cluster_segments, defaults.cluster_segments)), 4, 24);
    config.cluster_padding = clamp(readNumber(config.cluster_padding, defaults.cluster_padding), 0.5, 3);
    config.cluster_vertical_scale = clamp(readNumber(config.cluster_vertical_scale, defaults.cluster_vertical_scale), 0.05, 3);
    config.map_resolution = clamp(Math.floor(readNumber(config.map_resolution, defaults.map_resolution)), 16, 512);
    config.preview_size = clamp(Math.floor(readNumber(config.preview_size, defaults.preview_size)), 64, 320);
    config.frequency = Math.max(0.0001, readNumber(config.frequency, defaults.frequency));
    config.octaves = clamp(Math.floor(readNumber(config.octaves, defaults.octaves)), 1, 8);
    config.lacunarity = clamp(readNumber(config.lacunarity, defaults.lacunarity), 1.01, 4);
    config.gain = clamp(readNumber(config.gain, defaults.gain), 0.05, 0.95);
    config.coverage = clamp(readNumber(config.coverage, defaults.coverage), 0, 1);
    config.softness = clamp(readNumber(config.softness, defaults.softness), 0.001, 0.8);
    config.seed = readNumber(config.seed, defaults.seed);
    config.altitude = readNumber(config.altitude, defaults.altitude);
    config.height = Math.max(0, readNumber(config.height, defaults.height));
    config.surface_follow = clamp(readNumber(config.surface_follow, defaults.surface_follow), 0, 1);
    config.radius_min = Math.max(0.01, readNumber(config.radius_min, defaults.radius_min));
    config.radius_max = Math.max(config.radius_min, readNumber(config.radius_max, defaults.radius_max));
    config.lobes_per_cell = clamp(Math.floor(readNumber(config.lobes_per_cell, defaults.lobes_per_cell)), 1, 5);
    config.lobe_spread = clamp(readNumber(config.lobe_spread, defaults.lobe_spread), 0, 2);
    config.lobe_scale_jitter = clamp(readNumber(config.lobe_scale_jitter, defaults.lobe_scale_jitter), 0, 1);
    config.vertical_scale = Math.max(0.01, readNumber(config.vertical_scale, defaults.vertical_scale));
    config.opacity = clamp(readNumber(config.opacity, defaults.opacity), 0, 1);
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
    config.volume_appearance = normalizeCloudFieldVolumeAppearanceConfig(
        (raw as any).volume_appearance,
        {
            altitude: config.altitude,
            height: config.height,
            haze: config.screen_fog,
        },
    );
    config.island_clouds = normalizeCloudFieldIslandCloudsConfig((raw as any).island_clouds);
    if (config.volume_appearance.experimental_enabled) {
        const profile = config.volume_appearance.profiles[config.volume_appearance.profile];
        config.altitude = profile.altitude;
        config.height = profile.height;
        config.screen_fog = profile.haze;
        config.volume_appearance.render_sides = config.volume_appearance.profile === "above"
            || config.volume_appearance.profile === "below"
            ? config.volume_appearance.profile
            : "both";
        const islandProfile = config.volume_appearance.profile === "island";
        if (islandProfile) {
            config.island_clouds.experimental_enabled = true;
            config.island_clouds.mode = "island_only";
        }
    } else {
        applyCloudFieldVolumeProfile(config, config.volume_appearance.stable);
    }
    delete (config as any).color_low;
    delete (config as any).color_mid;
    delete (config as any).color_high;
    return config;
}
