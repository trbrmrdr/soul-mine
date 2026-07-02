export type CloudFieldConfig = {
    enabled: boolean;
    mesh_enabled: boolean;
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
        mesh_enabled: true,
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
