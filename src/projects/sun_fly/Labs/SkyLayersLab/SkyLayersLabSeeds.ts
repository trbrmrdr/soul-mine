import type { CloudFieldConfig } from "../../Components/CloudField/CloudFieldConfig";

// v10: source_world uses chunk-based far/window defaults matching production scale.
// source_reference остаётся отдельным preset "reference 1:1".
export const SKY_LAYERS_LAB_SEED_VERSION = 10;

export const SUN_FLYE_BIRD_WORLD_CHUNK_CONFIG = {
    enabled: true,
    ch_size: 23,
    chunkSize: 5,
    chunkResolution: 8,
    debugShowGrid: false,
    debugShowCenterChunk: false,
    debugShowLocalBounds: false,
    debugShowSamples: false,
    debugShowStartPoints: false,
    debugShowTexture: false,
};

export const SUN_FLYE_BIRD_CLOUD_FIELD_CONFIG: Partial<CloudFieldConfig> = {
    enabled: false,
    screen_enabled: true,
    screen_mode: "source_world",
    screen_quality: "medium",
    screen_scale: 0.5,
    screen_steps: 72,
    screen_far_chunks: 24,
    screen_warp: 1.35,
    screen_detail: 0.86,
    screen_density_model: "source",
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
    screen_mood: 0.58,
    screen_exposure: 1,
    screen_wind_dir: -33,
    screen_debug_view: "final",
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
