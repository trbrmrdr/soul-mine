export type WorldMapLayerFilter = "all" | "morph_mesh" | "grass" | "world_visual_lab_trees";

export type WorldMapConfig = {
    enabled: boolean;
    show_grid: boolean;
    show_origin: boolean;
    show_surface: boolean;
    show_zones: boolean;
    show_records: boolean;
    show_hero: boolean;
    show_disabled_layers: boolean;
    selected_layer: WorldMapLayerFilter;
    surface_resolution: number;
    surface_opacity: number;
    height_exaggeration: number;
    record_limit: number;
    refresh_interval_s: number;
};

export function createWorldMapConfig(): WorldMapConfig {
    return {
        enabled: true,
        show_grid: true,
        show_origin: true,
        show_surface: true,
        show_zones: true,
        show_records: true,
        show_hero: true,
        show_disabled_layers: false,
        selected_layer: "all",
        surface_resolution: 33,
        surface_opacity: 0.72,
        height_exaggeration: 1,
        record_limit: 2048,
        refresh_interval_s: 0.2,
    };
}

const finite = (value: unknown, fallback: number) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
};

export function normalizeWorldMapConfig(raw: Partial<WorldMapConfig> | null | undefined): WorldMapConfig {
    const defaults = createWorldMapConfig();
    const source = raw || {};
    const selected = source.selected_layer;
    return {
        enabled: source.enabled !== false,
        show_grid: source.show_grid !== false,
        show_origin: source.show_origin !== false,
        show_surface: source.show_surface !== false,
        show_zones: source.show_zones !== false,
        show_records: source.show_records !== false,
        show_hero: source.show_hero !== false,
        show_disabled_layers: source.show_disabled_layers === true,
        selected_layer: selected === "morph_mesh"
            || selected === "grass"
            || selected === "world_visual_lab_trees"
            ? selected
            : "all",
        surface_resolution: Math.max(3, Math.min(65, Math.round(finite(source.surface_resolution, defaults.surface_resolution)))),
        surface_opacity: Math.max(0, Math.min(1, finite(source.surface_opacity, defaults.surface_opacity))),
        height_exaggeration: Math.max(0, Math.min(8, finite(source.height_exaggeration, defaults.height_exaggeration))),
        record_limit: Math.max(0, Math.min(8192, Math.round(finite(source.record_limit, defaults.record_limit)))),
        refresh_interval_s: Math.max(0.05, Math.min(2, finite(source.refresh_interval_s, defaults.refresh_interval_s))),
    };
}
