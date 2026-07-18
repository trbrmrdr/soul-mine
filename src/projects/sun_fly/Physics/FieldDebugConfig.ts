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
    focus_vector_thickness: number;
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
    show_chunk_bounds: boolean;
    show_sub_chunks: boolean;
    show_axes: boolean;
    surface_wireframe: boolean;
    surface_layer_count: number;
    field_extent_mul: number;
    surface_opacity: number;
    show_gravity: boolean;
    show_flow: boolean;
    show_hold: boolean;
    show_drag: boolean;
    show_boundary: boolean;
    show_slope: boolean;
    show_applied_gravity: boolean;
    show_applied_flow: boolean;
    show_applied_hold: boolean;
    show_applied_drag: boolean;
    show_applied_boundary: boolean;
    show_applied_slope: boolean;
    show_total: boolean;
};

export function createFieldDebugDefaults(worldField: WorldField): FieldDebugConfig {
    const mainChunkSize = Math.max(0.25, Number(worldField.chunkConfig.chunkSize) || 1);
    const morphSurfaceStored = options.Read("morphMesh_config", null, true) ?? {};
    const morphCenterResolution = Math.max(
        2,
        Math.floor(Number(morphSurfaceStored?.surface?.centerResolution) || Number(worldField.chunkConfig.chunkResolution) || 32),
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
        focus_vector_thickness: 1.6,
        focus_history_limit: 48,
        focus_vector_limit: 12,
        sample_resolution: 4,
        sample_node_budget: 65536,
        vector_chunk_window: 3,
        render_chunk_resolution: morphCenterResolution,
        render_chunk_window: 3,
        render_chunk_padding: 1,
        vector_scale: 0.18,
        vector_band: Math.max(0.05, mainChunkSize * 0.16),
        point_size: 0.02,
        show_chunk_bounds: true,
        show_sub_chunks: true,
        show_axes: false,
        surface_wireframe: false,
        surface_layer_count: 5,
        field_extent_mul: 1,
        surface_opacity: 0.36,
        show_gravity: true,
        show_flow: false,
        show_hold: true,
        show_drag: false,
        show_boundary: true,
        show_slope: false,
        show_applied_gravity: true,
        show_applied_flow: true,
        show_applied_hold: true,
        show_applied_drag: true,
        show_applied_boundary: true,
        show_applied_slope: true,
        show_total: false,
    });
}

export function createFieldDebugConfig(worldField: WorldField): FieldDebugConfig {
    const stored = options.Read("-field_debug_config", null, true) ?? {};
    const mainChunkSize = Math.max(0.25, Number(worldField.chunkConfig.chunkSize) || 1);
    const morphSurfaceStored = options.Read("morphMesh_config", null, true) ?? {};
    const morphCenterResolution = Math.max(
        2,
        Math.floor(Number(morphSurfaceStored?.surface?.centerResolution) || Number(worldField.chunkConfig.chunkResolution) || 32),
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
        focus_vector_thickness: Number.isFinite(Number(stored.focus_vector_thickness))
            ? Number(stored.focus_vector_thickness)
            : 1.6,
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
            : (Number.isFinite(Number(stored.surface_resolution)) ? Number(stored.surface_resolution) : morphCenterResolution),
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
        show_chunk_bounds: stored.show_chunk_bounds !== false,
        show_sub_chunks: stored.show_sub_chunks !== false,
        show_axes: false,
        surface_wireframe: stored.surface_wireframe === true,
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
        show_gravity: stored.show_gravity !== false,
        show_flow: stored.show_flow === true,
        show_hold: stored.show_hold !== false,
        show_drag: stored.show_drag === true,
        show_boundary: stored.show_boundary === true || stored.show_boundary == null,
        show_slope: stored.show_slope === true,
        show_applied_gravity: stored.show_applied_gravity !== false,
        show_applied_flow: stored.show_applied_flow !== false,
        show_applied_hold: stored.show_applied_hold !== false,
        show_applied_drag: stored.show_applied_drag !== false,
        show_applied_boundary: stored.show_applied_boundary !== false,
        show_applied_slope: stored.show_applied_slope !== false,
        show_total: false,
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
    source.focus_vector_thickness = Math.max(0.25, Math.min(8, Number(source.focus_vector_thickness) || 1.6));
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
    source.show_chunk_bounds = source.show_chunk_bounds !== false;
    source.show_sub_chunks = source.show_sub_chunks !== false;
    source.show_axes = false;
    source.surface_wireframe = source.surface_wireframe === true;
    source.surface_layer_count = Math.max(1, Math.floor(Number(source.surface_layer_count) || 1));
    source.field_extent_mul = Math.max(0, Number(source.field_extent_mul) || 0);
    source.surface_opacity = Math.max(0.01, Math.min(1, Number(source.surface_opacity) || 0.36));
    source.show_gravity = source.show_gravity === true;
    source.show_flow = source.show_flow === true;
    source.show_hold = source.show_hold !== false;
    source.show_drag = source.show_drag === true;
    source.show_boundary = source.show_boundary === true;
    source.show_slope = source.show_slope === true;
    source.show_applied_gravity = source.show_applied_gravity !== false;
    source.show_applied_flow = source.show_applied_flow !== false;
    source.show_applied_hold = source.show_applied_hold !== false;
    source.show_applied_drag = source.show_applied_drag !== false;
    source.show_applied_boundary = source.show_applied_boundary !== false;
    source.show_applied_slope = source.show_applied_slope !== false;
    source.show_total = false;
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
