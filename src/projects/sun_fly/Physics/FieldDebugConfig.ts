import { options } from "../options";
import type { WorldField } from "../Components/WorldField/WorldField";

export type FieldDebugConfig = {
    chunk_enable: boolean;
    surface_enable: boolean;
    vectors_enable: boolean;
    focus_enable: boolean;
    world_physics_enable: boolean;
    near_enable: boolean;
    collider_enable: boolean;
    capture_enable: boolean;
    layer_enable: boolean;
    surface_follow_enable: boolean;
    focus_layer: boolean;
    focus_vectors: boolean;
    focus_hero_vectors: boolean;
    focus_sector_box: boolean;
    focus_dim: number;
    focus_fade_t: number;
    focus_surface_opacity: number;
    focus_surface_radius: number;
    focus_vector_radius: number;
    focus_history_limit: number;
    focus_vector_limit: number;
    sample_resolution: number;
    sample_node_budget: number;
    vector_chunk_window: number;
    render_chunk_resolution: number;
    render_chunk_window: number;
    render_chunk_padding: number;
    vector_scale: number;
    vector_band: number;
    point_size: number;
    core_chunk_bounds: boolean;
    surface_layer_count: number;
    field_extent_mul: number;
    surface_opacity: number;
    world_physics_active_gravity: boolean;
    world_physics_applied_gravity: boolean;
    near_active_hold: boolean;
    near_active_drag: boolean;
    near_applied_hold: boolean;
    collider_active_boundary: boolean;
    collider_applied_boundary: boolean;
    capture_active_flow: boolean;
    capture_applied_flow: boolean;
    layer_applied_hold: boolean;
    surface_follow_active_flow: boolean;
    surface_follow_active_slope: boolean;
    surface_follow_applied_flow: boolean;
    surface_follow_applied_slope: boolean;
};

export function createFieldDebugDefaults(worldField: WorldField): FieldDebugConfig {
    const mainChunkSize = Math.max(0.25, Number(worldField.chunkConfig.chunkSize) || 1);
    const worldFieldChunkResolution = Math.max(
        2,
        Math.floor(Number(worldField.chunkConfig.chunkResolution) || 32),
    );
    return normalizeFieldDebugConfig(worldField, {
        chunk_enable: false,
        surface_enable: true,
        vectors_enable: true,
        focus_enable: false,
        world_physics_enable: false,
        near_enable: false,
        collider_enable: false,
        capture_enable: false,
        layer_enable: false,
        surface_follow_enable: false,
        focus_layer: true,
        focus_vectors: true,
        focus_hero_vectors: true,
        focus_sector_box: false,
        focus_dim: 0.22,
        focus_fade_t: 0.7,
        focus_surface_opacity: 0.52,
        focus_surface_radius: 1,
        focus_vector_radius: 1,
        focus_history_limit: 48,
        focus_vector_limit: 12,
        sample_resolution: 4,
        sample_node_budget: 65536,
        vector_chunk_window: 3,
        render_chunk_resolution: worldFieldChunkResolution,
        render_chunk_window: 3,
        render_chunk_padding: 1,
        vector_scale: 0.18,
        vector_band: Math.max(0.05, mainChunkSize * 0.16),
        point_size: 0.02,
        core_chunk_bounds: true,
        surface_layer_count: 5,
        field_extent_mul: 1,
        surface_opacity: 0.36,
        world_physics_active_gravity: true,
        world_physics_applied_gravity: true,
        near_active_hold: true,
        near_active_drag: false,
        near_applied_hold: true,
        collider_active_boundary: true,
        collider_applied_boundary: true,
        capture_active_flow: false,
        capture_applied_flow: true,
        layer_applied_hold: true,
        surface_follow_active_flow: false,
        surface_follow_active_slope: false,
        surface_follow_applied_flow: true,
        surface_follow_applied_slope: true,
    });
}

export function createFieldDebugConfig(worldField: WorldField): FieldDebugConfig {
    const stored = options.Read("-field_debug_config", null, true) ?? {};
    const mainChunkSize = Math.max(0.25, Number(worldField.chunkConfig.chunkSize) || 1);
    const worldFieldChunkResolution = Math.max(
        2,
        Math.floor(Number(worldField.chunkConfig.chunkResolution) || 32),
    );
    const legacyCubeResolution = Number.isFinite(Number(stored.cube_resolution))
        ? Number(stored.cube_resolution)
        : 4;
    const hasLegacyMaster = typeof stored.enable === "boolean";
    const legacyMasterEnabled = stored.enable === true;
    const readDebugGroup = (key: string, legacyDefault: boolean) => {
        if (hasLegacyMaster && !legacyMasterEnabled) return false;
        if (typeof stored[key] === "boolean") return stored[key] === true;
        return legacyMasterEnabled && legacyDefault;
    };
    const legacyVectorsEnabled = readDebugGroup("vectors_enable", true);
    const readOwnerGroup = (key: string, legacyChannel: string, legacyChannelDefault: boolean) => {
        if (typeof stored[key] === "boolean") return stored[key] === true;
        const channelEnabled = typeof stored[legacyChannel] === "boolean"
            ? stored[legacyChannel] === true
            : legacyChannelDefault;
        return legacyVectorsEnabled && channelEnabled;
    };
    const readChannel = (key: string, legacyKey: string, fallback: boolean) => {
        if (typeof stored[key] === "boolean") return stored[key] === true;
        if (typeof stored[legacyKey] === "boolean") return stored[legacyKey] === true;
        return fallback;
    };

    return normalizeFieldDebugConfig(worldField, {
        chunk_enable: readDebugGroup("chunk_enable", true),
        surface_enable: typeof stored.show_surface_layers === "boolean"
            ? stored.show_surface_layers !== false
            : stored.surface_enable !== false,
        vectors_enable: typeof stored.show_nodes === "boolean"
            ? stored.show_nodes !== false
            : stored.vectors_enable !== false,
        focus_enable: readDebugGroup("focus_enable", false),
        world_physics_enable: readOwnerGroup("world_physics_enable", "show_gravity", true),
        near_enable: readOwnerGroup("near_enable", "show_hold", true),
        collider_enable: readOwnerGroup("collider_enable", "show_boundary", true),
        capture_enable: readOwnerGroup("capture_enable", "show_flow", false),
        layer_enable: readOwnerGroup("layer_enable", "show_hold", true),
        surface_follow_enable: readOwnerGroup("surface_follow_enable", "show_slope", false),
        focus_layer: stored.focus_layer !== false,
        focus_vectors: stored.focus_vectors !== false,
        focus_hero_vectors: stored.focus_hero_vectors !== false,
        focus_sector_box: stored.focus_sector_box === true,
        focus_dim: Number.isFinite(Number(stored.focus_dim))
            ? Number(stored.focus_dim)
            : 0.22,
        focus_fade_t: Number.isFinite(Number(stored.focus_fade_t))
            ? Number(stored.focus_fade_t)
            : 0.7,
        focus_surface_opacity: Number.isFinite(Number(stored.focus_surface_opacity))
            ? Number(stored.focus_surface_opacity)
            : 0.52,
        focus_surface_radius: Number.isFinite(Number(stored.focus_surface_radius))
            ? Number(stored.focus_surface_radius)
            : (Number.isFinite(Number(stored.focus_radius)) ? Number(stored.focus_radius) : 1),
        focus_vector_radius: Number.isFinite(Number(stored.focus_vector_radius))
            ? Number(stored.focus_vector_radius)
            : (Number.isFinite(Number(stored.focus_radius)) ? Number(stored.focus_radius) : 1),
        focus_history_limit: Number.isFinite(Number(stored.focus_history_limit))
            ? Number(stored.focus_history_limit)
            : 48,
        focus_vector_limit: Number.isFinite(Number(stored.focus_vector_limit))
            ? Number(stored.focus_vector_limit)
            : 12,
        sample_resolution: Number.isFinite(Number(stored.sample_resolution))
            ? Number(stored.sample_resolution)
            : legacyCubeResolution,
        sample_node_budget: Number.isFinite(Number(stored.sample_node_budget))
            ? Number(stored.sample_node_budget)
            : 65536,
        vector_chunk_window: Number.isFinite(Number(stored.vector_chunk_window))
            ? Number(stored.vector_chunk_window)
            : 3,
        render_chunk_resolution: Number.isFinite(Number(stored.render_chunk_resolution))
            ? Number(stored.render_chunk_resolution)
            : (Number.isFinite(Number(stored.surface_resolution)) ? Number(stored.surface_resolution) : worldFieldChunkResolution),
        render_chunk_window: Number.isFinite(Number(stored.render_chunk_window))
            ? Number(stored.render_chunk_window)
            : 3,
        render_chunk_padding: Number.isFinite(Number(stored.render_chunk_padding))
            ? Number(stored.render_chunk_padding)
            : 1,
        vector_scale: Number.isFinite(Number(stored.vector_scale))
            ? Number(stored.vector_scale)
            : 0.18,
        vector_band: Number.isFinite(Number(stored.vector_band))
            ? Number(stored.vector_band)
            : Math.max(0.05, mainChunkSize * 0.16),
        point_size: Number.isFinite(Number(stored.point_size))
            ? Number(stored.point_size)
            : 0.02,
        core_chunk_bounds: readChannel("core_chunk_bounds", "show_chunk_bounds", true),
        surface_layer_count: Number.isFinite(Number(stored.surface_layer_count))
            ? Number(stored.surface_layer_count)
            : 5,
        field_extent_mul: Number.isFinite(Number(stored.field_extent_mul))
            ? Number(stored.field_extent_mul)
            : (
                Number.isFinite(Number(stored.field_extent))
                    ? Math.max(0.01, Number(stored.field_extent) / Math.max(0.001, 0.4))
                    : 1
            ),
        surface_opacity: Number.isFinite(Number(stored.surface_opacity))
            ? Number(stored.surface_opacity)
            : 0.36,
        world_physics_active_gravity: readChannel("world_physics_active_gravity", "show_gravity", true),
        world_physics_applied_gravity: readChannel("world_physics_applied_gravity", "show_applied_gravity", true),
        near_active_hold: readChannel("near_active_hold", "show_hold", true),
        near_active_drag: readChannel("near_active_drag", "show_drag", false),
        near_applied_hold: readChannel("near_applied_hold", "show_applied_hold", true),
        collider_active_boundary: readChannel("collider_active_boundary", "show_boundary", true),
        collider_applied_boundary: readChannel("collider_applied_boundary", "show_applied_boundary", true),
        capture_active_flow: readChannel("capture_active_flow", "show_flow", false),
        capture_applied_flow: readChannel("capture_applied_flow", "show_applied_flow", true),
        layer_applied_hold: readChannel("layer_applied_hold", "show_applied_hold", true),
        surface_follow_active_flow: readChannel("surface_follow_active_flow", "show_flow", false),
        surface_follow_active_slope: readChannel("surface_follow_active_slope", "show_slope", false),
        surface_follow_applied_flow: readChannel("surface_follow_applied_flow", "show_applied_flow", true),
        surface_follow_applied_slope: readChannel("surface_follow_applied_slope", "show_applied_slope", true),
    });
}

export function normalizeFieldDebugConfig(worldField: WorldField, source: FieldDebugConfig): FieldDebugConfig {
    source.chunk_enable = source.chunk_enable === true;
    source.surface_enable = source.surface_enable === true;
    source.vectors_enable = source.vectors_enable === true;
    source.focus_enable = source.focus_enable === true;
    source.world_physics_enable = source.world_physics_enable === true;
    source.near_enable = source.near_enable === true;
    source.collider_enable = source.collider_enable === true;
    source.capture_enable = source.capture_enable === true;
    source.layer_enable = source.layer_enable === true;
    source.surface_follow_enable = source.surface_follow_enable === true;
    source.focus_layer = source.focus_layer !== false;
    source.focus_vectors = source.focus_vectors !== false;
    source.focus_hero_vectors = source.focus_hero_vectors !== false;
    source.focus_sector_box = source.focus_sector_box === true;
    source.focus_dim = Math.max(0.02, Math.min(1, Number(source.focus_dim) || 0.22));
    source.focus_fade_t = Math.max(0, Number(source.focus_fade_t) || 0);
    source.focus_surface_opacity = Math.max(0.02, Math.min(1, Number(source.focus_surface_opacity) || 0.52));
    source.focus_surface_radius = Math.max(0, Math.floor(Number(source.focus_surface_radius) || 0));
    source.focus_vector_radius = Math.max(0, Math.floor(Number(source.focus_vector_radius) || 0));
    source.focus_history_limit = Math.max(1, Math.min(512, Math.floor(Number(source.focus_history_limit) || 48)));
    source.focus_vector_limit = Math.max(1, Math.min(64, Math.floor(Number(source.focus_vector_limit) || 12)));
    source.sample_resolution = Math.max(1, Math.floor(Number(source.sample_resolution) || 1));
    source.sample_node_budget = Math.max(4096, Math.min(524288, Math.floor(Number(source.sample_node_budget) || 65536)));
    source.vector_chunk_window = normalizeOddWindow(Number(source.vector_chunk_window) || 3);
    source.render_chunk_resolution = Math.max(2, Math.floor(Number(source.render_chunk_resolution) || 2));
    source.render_chunk_window = normalizeOddWindow(Number(source.render_chunk_window) || 3);
    source.render_chunk_padding = Math.max(0, Math.floor(Number(source.render_chunk_padding) || 0));
    source.vector_scale = Math.max(0, Number(source.vector_scale) || 0);
    source.vector_band = Math.max(0, Number(source.vector_band) || 0);
    source.point_size = Math.max(0.001, Number(source.point_size) || 0.02);
    source.core_chunk_bounds = source.core_chunk_bounds !== false;
    source.surface_layer_count = Math.max(1, Math.floor(Number(source.surface_layer_count) || 1));
    source.field_extent_mul = Math.max(0, Number(source.field_extent_mul) || 0);
    source.surface_opacity = Math.max(0.01, Math.min(1, Number(source.surface_opacity) || 0.36));
    source.world_physics_active_gravity = source.world_physics_active_gravity === true;
    source.world_physics_applied_gravity = source.world_physics_applied_gravity !== false;
    source.near_active_hold = source.near_active_hold !== false;
    source.near_active_drag = source.near_active_drag === true;
    source.near_applied_hold = source.near_applied_hold !== false;
    source.collider_active_boundary = source.collider_active_boundary !== false;
    source.collider_applied_boundary = source.collider_applied_boundary !== false;
    source.capture_active_flow = source.capture_active_flow === true;
    source.capture_applied_flow = source.capture_applied_flow !== false;
    source.layer_applied_hold = source.layer_applied_hold !== false;
    source.surface_follow_active_flow = source.surface_follow_active_flow === true;
    source.surface_follow_active_slope = source.surface_follow_active_slope === true;
    source.surface_follow_applied_flow = source.surface_follow_applied_flow !== false;
    source.surface_follow_applied_slope = source.surface_follow_applied_slope !== false;
    return source;
}

export function saveFieldDebugConfig(worldField: WorldField, config: FieldDebugConfig) {
    options.Set("-field_debug_config", normalizeFieldDebugConfig(worldField, config));
}

function normalizeOddWindow(value: number) {
    let next = Math.max(1, Math.floor(Number(value) || 1));
    if (next % 2 === 0) next += 1;
    return next;
}
