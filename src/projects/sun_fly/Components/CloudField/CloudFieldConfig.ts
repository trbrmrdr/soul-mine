export type CloudFieldVolumeMode = "field_mesh" | "debug_lobes";
export type CloudFieldVolumeQuality = "low" | "medium" | "high";
export type CloudFieldScreenMode = "source_reference" | "source_world" | "source_clouds" | "fast_field" | "flow_volume" | "raymarch_debug";
export type CloudFieldScreenDebugView = "final" | "cloud_only" | "depth" | "density";
export type CloudFieldScreenDensityModel = "source" | "signed_lod";

export const CLOUD_FIELD_SCREEN_QUALITY_STEPS: Record<CloudFieldVolumeQuality, number> = {
    low: 48,
    medium: 72,
    high: 96,
};
export const CLOUD_FIELD_SCREEN_FAR_CHUNKS_MAX = 63;
export const CLOUD_FIELD_SCREEN_WINDOW_MAX = 127;

export type CloudFieldConfig = {
    enabled: boolean;
    mesh_enabled: boolean;
    screen_enabled: boolean;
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
    screen_mood: number;
    screen_exposure: number;
    screen_wind_dir: number;
    screen_sun_elevation: number;
    screen_sun_azimuth: number;
    screen_sun_glow: number;
    screen_sun_flare: number;
    screen_debug_view: CloudFieldScreenDebugView;
    // Reference lock: параметры только для source_reference, аналог ShaderToy input
    // (iMouse.x/y + time scale/pause). Дефолты воспроизводят эталонный вид 1:1.
    ref_mouse_x: number;
    ref_mouse_y: number;
    ref_time_scale: number;
    ref_pause: boolean;
    volume_enabled: boolean;
    volume_mode: CloudFieldVolumeMode;
    volume_quality: CloudFieldVolumeQuality;
    volume_res: number;
    volume_segments: number;
    volume_puff: number;
    volume_noise: number;
    volume_edge_soft: number;
    volume_opacity: number;
    volume_light: number;
    volume_fog: number;
    volume_wireframe: boolean;
    volume_solid_debug: boolean;
    volume_bounds_debug: boolean;
    hero_radius: number;
    hero_radius_k: number;
    hero_wake_enabled: boolean;
    hero_wake: number;
    // Время растворения следа героя в тучах, сек (fade = exp(-age/(close/3))).
    hero_wake_close: number;
    // Сила «расталкивания»: облачный узор выдавливается к краям тоннеля (domain warp).
    hero_wake_push: number;
    // Debug «цветной дым»: след заполняется маджентовой дымкой прямо в raymarch —
    // виден путь героя в тучах с любого ракурса.
    hero_wake_tint: boolean;
    // Header-кнопка D: world-preview wake-текстуры + кольцо радиуса героя.
    hero_wake_debug: boolean;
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
    color_low: string;
    color_mid: string;
    color_high: string;
};

export function createCloudFieldConfig(): CloudFieldConfig {
    return {
        enabled: true,
        mesh_enabled: false,
        screen_enabled: true,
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
        // mood по умолчанию совпадает со старой связкой mood=0.32+open_sky*0.58 при open_sky=0.58.
        screen_mood: 0.58,
        screen_exposure: 1,
        screen_wind_dir: -33,
        screen_sun_elevation: 16,
        screen_sun_azimuth: 122,
        screen_sun_glow: 1,
        screen_sun_flare: 0.85,
        screen_debug_view: "final" as CloudFieldScreenDebugView,
        ref_mouse_x: 0,
        ref_mouse_y: 0.58,
        ref_time_scale: 1,
        ref_pause: false,
        volume_enabled: false,
        volume_mode: "field_mesh" as CloudFieldVolumeMode,
        volume_quality: "medium" as CloudFieldVolumeQuality,
        volume_res: 10,
        volume_segments: 10,
        volume_puff: 0.5,
        volume_noise: 0.55,
        volume_edge_soft: 0.35,
        volume_opacity: 0.82,
        volume_light: 1,
        volume_fog: 0.35,
        volume_wireframe: false,
        volume_solid_debug: false,
        volume_bounds_debug: false,
        hero_radius: 2.2,
        hero_radius_k: 2.5,
        hero_wake_enabled: true,
        hero_wake: 1,
        hero_wake_close: 8,
        hero_wake_push: 0.6,
        hero_wake_tint: false,
        hero_wake_debug: false,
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
        color_low: "#526baf",
        color_mid: "#eef5ff",
        color_high: "#ffc77e",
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
            color_low: "#526baf",
            color_mid: "#eef5ff",
            color_high: "#ffc77e",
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
    config.screen_scale = config.screen_scale === 0.75 || config.screen_scale === 1 ? config.screen_scale : 0.5;
    // Phase 5a: full-res march (scale 1) — только для лабораторного
    // source_reference. В игровом source_world это чистая GPU-регрессия
    // (~4x пикселей против 0.5) без заметного выигрыша в качестве.
    if (config.screen_mode === "source_world" && config.screen_scale === 1) {
        console.warn("[CloudFieldConfig] screen_scale=1 clamped to 0.75 for source_world (perf guard)");
        config.screen_scale = 0.75;
    }
    // Quality owns source_world step count. Older saves could keep "high" with tiny
    // manual step values, which made the game sky flatter than the lab version.
    config.screen_steps = CLOUD_FIELD_SCREEN_QUALITY_STEPS[config.screen_quality];
    config.screen_far = clamp(readNumber(config.screen_far, defaults.screen_far), 10, 400);
    config.screen_far_chunks = clamp(Math.floor(readNumber(config.screen_far_chunks, config.screen_far / 5)), 2, CLOUD_FIELD_SCREEN_FAR_CHUNKS_MAX);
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
    config.screen_mood = clamp(readNumber(config.screen_mood, defaults.screen_mood), 0, 1);
    config.screen_exposure = clamp(readNumber(config.screen_exposure, defaults.screen_exposure), 0.1, 3);
    config.screen_wind_dir = clamp(readNumber(config.screen_wind_dir, defaults.screen_wind_dir), -180, 180);
    config.screen_sun_elevation = clamp(readNumber(config.screen_sun_elevation, defaults.screen_sun_elevation), -25, 85);
    config.screen_sun_azimuth = clamp(readNumber(config.screen_sun_azimuth, defaults.screen_sun_azimuth), -180, 180);
    config.screen_sun_glow = clamp(readNumber(config.screen_sun_glow, defaults.screen_sun_glow), 0, 3);
    config.screen_sun_flare = clamp(readNumber(config.screen_sun_flare, defaults.screen_sun_flare), 0, 3);
    config.ref_mouse_x = clamp(readNumber(config.ref_mouse_x, defaults.ref_mouse_x), 0, 1);
    config.ref_mouse_y = clamp(readNumber(config.ref_mouse_y, defaults.ref_mouse_y), 0, 1);
    config.ref_time_scale = clamp(readNumber(config.ref_time_scale, defaults.ref_time_scale), 0, 4);
    config.ref_pause = readBoolean(config.ref_pause, defaults.ref_pause);
    config.screen_debug_view = "final";
    config.volume_enabled = false;
    config.volume_mode = config.volume_mode === "debug_lobes" ? "debug_lobes" : "field_mesh";
    config.volume_quality = config.volume_quality === "low" || config.volume_quality === "high"
        ? config.volume_quality
        : "medium";
    config.volume_res = clamp(Math.floor(readNumber(config.volume_res, defaults.volume_res)), 2, 24);
    config.volume_segments = clamp(Math.floor(readNumber(config.volume_segments, defaults.volume_segments)), 6, 20);
    config.volume_puff = clamp(readNumber(config.volume_puff, defaults.volume_puff), 0, 1.5);
    config.volume_noise = clamp(readNumber(config.volume_noise, defaults.volume_noise), 0.01, 4);
    config.volume_edge_soft = clamp(readNumber(config.volume_edge_soft, defaults.volume_edge_soft), 0.02, 1);
    config.volume_opacity = clamp(readNumber(config.volume_opacity, defaults.volume_opacity), 0, 1);
    config.volume_light = clamp(readNumber(config.volume_light, defaults.volume_light), 0, 2);
    config.volume_fog = clamp(readNumber(config.volume_fog, defaults.volume_fog), 0, 1);
    config.volume_wireframe = false;
    config.volume_solid_debug = false;
    config.volume_bounds_debug = false;
    config.hero_radius = clamp(readNumber(config.hero_radius, defaults.hero_radius), 0, 20);
    config.hero_radius_k = clamp(readNumber(config.hero_radius_k, defaults.hero_radius_k), 0.1, 10);
    config.hero_wake_enabled = readBoolean(config.hero_wake_enabled, defaults.hero_wake_enabled);
    config.hero_wake = clamp(readNumber(config.hero_wake, defaults.hero_wake), 0, 3);
    config.hero_wake_close = clamp(readNumber(config.hero_wake_close, defaults.hero_wake_close), 1, 30);
    config.hero_wake_push = clamp(readNumber(config.hero_wake_push, defaults.hero_wake_push), 0, 2);
    config.hero_wake_tint = readBoolean(config.hero_wake_tint, defaults.hero_wake_tint);
    config.hero_wake_debug = readBoolean(config.hero_wake_debug, defaults.hero_wake_debug);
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
    config.color_low = String(config.color_low ?? defaults.color_low);
    config.color_mid = String(config.color_mid ?? defaults.color_mid);
    config.color_high = String(config.color_high ?? defaults.color_high);
    return config;
}
