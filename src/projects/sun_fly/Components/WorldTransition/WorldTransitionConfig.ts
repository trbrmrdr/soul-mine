import type { WorldTransitionConfig } from "./WorldTransitionTypes";

export const WORLD_TRANSITION_CONFIG_KEY = "world_transition_config_v1";

const finiteOr = (value: unknown, fallback: number) => {
    const numberValue = Number(value);
    return Number.isFinite(numberValue) ? numberValue : fallback;
};

const clamp = (value: unknown, fallback: number, min: number, max: number) => {
    return Math.max(min, Math.min(max, finiteOr(value, fallback)));
};

const normalizeOddInteger = (value: unknown, fallback: number, min: number, max: number) => {
    let normalized = Math.max(min, Math.min(max, Math.round(finiteOr(value, fallback))));
    if (normalized % 2 === 0) normalized += normalized < max ? 1 : -1;
    return normalized;
};

export function createWorldTransitionConfig(): WorldTransitionConfig {
    return {
        enabled: false,
        automatic_mode_enabled: false,
        transition: {
            duration_s: 2.4,
            enter_upper_cells: 8,
            return_surface_cells: 4,
        },
        surface_lod: {
            near_end_cells: 1.5,
            fit_end_cells: 4,
            far_end_cells: 12,
            hysteresis_cells: 0.35,
        },
        upper_preview: {
            enabled: true,
            height_cells: 10,
            size_cells: 9,
            opacity: 0.16,
            color: "#84d9ff",
        },
        debug: {
            enabled: false,
        },
    };
}

export function normalizeWorldTransitionConfigInPlace(
    config: WorldTransitionConfig,
): WorldTransitionConfig {
    const defaults = createWorldTransitionConfig();
    const source = (config ?? defaults) as WorldTransitionConfig;
    const transition = source.transition ?? defaults.transition;
    const surfaceLod = source.surface_lod ?? defaults.surface_lod;
    const upperPreview = source.upper_preview ?? defaults.upper_preview;
    const debug = source.debug ?? defaults.debug;

    source.enabled = source.enabled === true;
    source.automatic_mode_enabled = source.automatic_mode_enabled === true;

    transition.duration_s = clamp(transition.duration_s, defaults.transition.duration_s, 0.05, 60);
    transition.enter_upper_cells = clamp(
        transition.enter_upper_cells,
        defaults.transition.enter_upper_cells,
        0.1,
        256,
    );
    transition.return_surface_cells = clamp(
        transition.return_surface_cells,
        defaults.transition.return_surface_cells,
        0,
        Math.max(0, transition.enter_upper_cells - 0.1),
    );

    surfaceLod.near_end_cells = clamp(
        surfaceLod.near_end_cells,
        defaults.surface_lod.near_end_cells,
        0.05,
        252,
    );
    surfaceLod.fit_end_cells = clamp(
        surfaceLod.fit_end_cells,
        defaults.surface_lod.fit_end_cells,
        surfaceLod.near_end_cells + 0.05,
        254,
    );
    surfaceLod.far_end_cells = clamp(
        surfaceLod.far_end_cells,
        defaults.surface_lod.far_end_cells,
        surfaceLod.fit_end_cells + 0.05,
        256,
    );
    const smallestGap = Math.min(
        surfaceLod.near_end_cells,
        surfaceLod.fit_end_cells - surfaceLod.near_end_cells,
        surfaceLod.far_end_cells - surfaceLod.fit_end_cells,
    );
    surfaceLod.hysteresis_cells = clamp(
        surfaceLod.hysteresis_cells,
        defaults.surface_lod.hysteresis_cells,
        0,
        Math.max(0, smallestGap * 0.49),
    );

    upperPreview.enabled = upperPreview.enabled !== false;
    upperPreview.height_cells = clamp(
        upperPreview.height_cells,
        defaults.upper_preview.height_cells,
        0.25,
        256,
    );
    upperPreview.size_cells = normalizeOddInteger(
        upperPreview.size_cells,
        defaults.upper_preview.size_cells,
        1,
        101,
    );
    upperPreview.opacity = clamp(
        upperPreview.opacity,
        defaults.upper_preview.opacity,
        0,
        1,
    );
    upperPreview.color = typeof upperPreview.color === "string"
        ? upperPreview.color
        : defaults.upper_preview.color;
    debug.enabled = debug.enabled === true;

    source.transition = transition;
    source.surface_lod = surfaceLod;
    source.upper_preview = upperPreview;
    source.debug = debug;
    return source;
}
