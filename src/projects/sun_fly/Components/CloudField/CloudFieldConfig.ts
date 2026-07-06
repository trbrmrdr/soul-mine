export type CloudFieldVolumeMode = "field_mesh" | "debug_lobes";
export type CloudFieldVolumeQuality = "low" | "medium" | "high";

export type CloudFieldConfig = {
    enabled: boolean;
    mesh_enabled: boolean;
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
    hero_wake: number;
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

const CLUSTER_MESH_EXPERIMENT_ACTIVE = false;

export function createCloudFieldConfig(): CloudFieldConfig {
    return {
        enabled: false,
        mesh_enabled: false,
        volume_enabled: true,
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
        hero_wake: 1,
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
        chunk_window: 3,
        chunk_resolution: 5,
        center_chunk_window: 3,
        center_chunk_resolution: 8,
        edge_fade_chunks: 1.5,
        cluster_resolution: 48,
        cluster_threshold: 0.38,
        cluster_min_cells: 6,
        cluster_max_count: 32,
        cluster_segments: 10,
        cluster_padding: 1.18,
        cluster_vertical_scale: 0.55,
        map_resolution: 128,
        preview_size: 168,
        frequency: 0.018,
        octaves: 4,
        lacunarity: 2.08,
        gain: 0.52,
        coverage: 0.46,
        softness: 0.18,
        seed: 7,
        altitude: 2.6,
        height: 1.8,
        surface_follow: 0.25,
        radius_min: 0.22,
        radius_max: 1.15,
        lobes_per_cell: 2,
        lobe_spread: 0.55,
        lobe_scale_jitter: 0.38,
        vertical_scale: 0.42,
        opacity: 0.48,
        color_low: "#7296c9",
        color_mid: "#e8edf7",
        color_high: "#ffc7a4",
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
    const config = {
        ...defaults,
        ...(source ?? {}),
    };

    config.enabled = readBoolean(config.enabled, defaults.enabled);
    config.mesh_enabled = readBoolean(config.mesh_enabled, defaults.mesh_enabled);
    config.volume_enabled = readBoolean(config.volume_enabled, defaults.volume_enabled);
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
    config.volume_wireframe = readBoolean(config.volume_wireframe, defaults.volume_wireframe);
    config.volume_solid_debug = readBoolean(config.volume_solid_debug, defaults.volume_solid_debug);
    config.volume_bounds_debug = readBoolean(config.volume_bounds_debug, defaults.volume_bounds_debug);
    config.hero_radius = clamp(readNumber(config.hero_radius, defaults.hero_radius), 0, 20);
    config.hero_radius_k = clamp(readNumber(config.hero_radius_k, defaults.hero_radius_k), 0.1, 10);
    config.hero_wake = clamp(readNumber(config.hero_wake, defaults.hero_wake), 0, 3);
    config.soft_enabled = readBoolean(config.soft_enabled, defaults.soft_enabled);
    config.soft_layers = clamp(Math.floor(readNumber(config.soft_layers, defaults.soft_layers)), 1, 7);
    config.soft_detail = clamp(readNumber(config.soft_detail, defaults.soft_detail), 0, 2);
    config.soft_warp = clamp(readNumber(config.soft_warp, defaults.soft_warp), 0, 3);
    config.soft_drift = clamp(readNumber(config.soft_drift, defaults.soft_drift), 0, 2);
    config.soft_light = clamp(readNumber(config.soft_light, defaults.soft_light), 0, 2);
    config.soft_opacity = clamp(readNumber(config.soft_opacity, defaults.soft_opacity), 0, 1);
    config.cluster_enabled = CLUSTER_MESH_EXPERIMENT_ACTIVE && readBoolean(config.cluster_enabled, defaults.cluster_enabled);
    config.preview_enabled = readBoolean(config.preview_enabled, defaults.preview_enabled);
    config.wireframe = readBoolean(config.wireframe, defaults.wireframe);
    config.cluster_wireframe = readBoolean(config.cluster_wireframe, defaults.cluster_wireframe);
    config.chunk_window = clamp(normalizeOddWindow(config.chunk_window, defaults.chunk_window), 1, 51);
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
