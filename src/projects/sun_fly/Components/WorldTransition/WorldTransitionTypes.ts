export type WorldSceneMode = "surface" | "transition" | "upper";

export type WorldTransitionDirection = "none" | "to_upper" | "to_surface";

export type SurfaceVerticalLod = "near" | "fit" | "far" | "off";

export interface SurfaceVerticalLodConfig {
    near_end_cells: number;
    fit_end_cells: number;
    far_end_cells: number;
    hysteresis_cells: number;
}

export interface WorldTransitionTimingConfig {
    duration_s: number;
    enter_upper_cells: number;
    return_surface_cells: number;
}

export interface UpperWorldPreviewConfig {
    enabled: boolean;
    height_cells: number;
    size_cells: number;
    opacity: number;
    color: string;
}

export interface WorldTransitionDebugConfig {
    enabled: boolean;
}

export interface WorldTransitionConfig {
    enabled: boolean;
    automatic_mode_enabled: boolean;
    transition: WorldTransitionTimingConfig;
    surface_lod: SurfaceVerticalLodConfig;
    upper_preview: UpperWorldPreviewConfig;
    debug: WorldTransitionDebugConfig;
}

export interface WorldTransitionRuntimeState {
    mode: WorldSceneMode;
    direction: WorldTransitionDirection;
    progress: number;
    upper_weight: number;
    surface_weight: number;
    transition_count: number;
    last_request: string;
}

export interface WorldTransitionMetrics extends WorldTransitionRuntimeState {
    enabled: boolean;
    altitude_world: number;
    altitude_cells: number;
    base_cell_size: number;
    surface_lod: SurfaceVerticalLod;
    lod_surface_weight: number;
    focus_cell_x: number;
    focus_cell_y: number;
    focus_cell_z: number;
}
