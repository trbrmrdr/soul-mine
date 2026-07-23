import { conf_many, normalizeChSize } from "../../config";
import {
    cloneCurve,
    CURVE_PRESETS,
    curveFromUnknown,
    type Curve4,
    type CurvePresetName,
} from "../../../../base/tweakpane/MotionCurve";
import { normalizeGrassDensitySamplesPerChunk } from "./GrassDensityMap";
import { GrassTrailConfigModel, type GrassTrailConfig } from "./GrassTrailConfig";
import {
    createSurfaceVerticalLodConfig,
    normalizeSurfaceVerticalLodConfig,
    type SurfaceVerticalLodConfig,
} from "../WorldField/SurfaceVerticalLodPolicy";

// UI safety rails. Current production presets stay below 1k / chunk and about
// 250k total. These limits leave tuning headroom without allowing one slider
// drag to request gigabytes of typed arrays.
export const GRASS_PER_CHUNK_MAX = 50_000;
export const GRASS_TOTAL_INSTANCE_MAX = 500_000;

export type GrassOutlineConfig = {
    enabled: boolean;
    width: number;
    color: string;
    glowColor: string;
};

export type GrassAnimationConfig = {
    enabled: boolean;
    color: string;
    mix: number;
    duration: number;
    pause: number;
    softness: number;
    scatter: number;
};

export type GrassVisualDepthRange = {
    min: number;
    max: number;
};

/**
 * A0/A1 material-only настройки. Они не входят в root/layout key: форма,
 * natural edge и fake lighting меняются uniforms без пересоздания чанков.
 */
export type GrassVisualDepthConfig = {
    enabled: boolean;
    fast_orientation: boolean;
    height_scale: GrassVisualDepthRange;
    width_scale: GrassVisualDepthRange;
    natural_edge_enabled: boolean;
    natural_edge_density: GrassVisualDepthRange;
    natural_edge_min_height: number;
    texture_contrast: number;
    root_ao_strength: number;
    root_ao_height: number;
    side_light_strength: number;
    side_light_direction_deg: number;
};

export const GRASS_VISUAL_DEPTH_LIMITS = {
    height_scale: { min: 0.2, max: 2.5, step: 0.01 },
    width_scale: { min: 0.4, max: 2, step: 0.01 },
    natural_edge_density: { min: 0, max: 1, step: 0.01 },
    natural_edge_min_height: { min: 0.1, max: 1, step: 0.01 },
    texture_contrast: { min: 0.5, max: 2, step: 0.01 },
    root_ao_strength: { min: 0, max: 0.8, step: 0.01 },
    root_ao_height: { min: 0.05, max: 1, step: 0.01 },
    side_light_strength: { min: 0, max: 0.6, step: 0.01 },
    side_light_direction_deg: { min: 0, max: 360, step: 1 },
} as const;

export type GrassEnergyTransferFlow = "tip_to_root" | "root_to_tip" | "meet";

/**
 * Канонический Grass-owned тайминг визуальной передачи энергии в одну травинку.
 * EnergyFlow и будущие эффекты читают блок через surface port Grass и не хранят
 * зеркальные значения в собственных конфигах.
 */
export type GrassEnergyTransferConfig = {
    duration: number;
    flow: GrassEnergyTransferFlow;
    meet_at: number;
};

export const GRASS_ENERGY_TRANSFER_LIMITS = {
    duration: { min: 0.05, max: 8, step: 0.01 },
    meet_at: { min: 0, max: 1, step: 0.01 },
} as const;

export type GrassWindGlowConfig = {
    enabled: boolean;
    down_color: string;
    up_color: string;
    mix: number;
    threshold: number;
    softness: number;
    echo: number;
    tip_start: number;
};

export type GrassWindLoadedPoseConfig = {
    enabled: boolean;
    max_lean_deg: number;
    full_lean_speed: number;
    gust_motion: number;
    spring: number;
};

export const GRASS_WIND_LOADED_POSE_LIMITS = {
    max_lean_deg: { min: 0, max: 82, step: 0.1 },
    full_lean_speed: { min: 0.05, max: 20, step: 0.01 },
    gust_motion: { min: 0, max: 1, step: 0.001 },
    spring: { min: 0, max: 1, step: 0.001 },
} as const;

/**
 * Художественный adapter ветра травы.
 *
 * `local_speed` задаёт физическую скорость Local-входа, а `phase_scale` и
 * `bend_gain` отдельно управляют видом shader-волны. Поэтому World Wind может
 * менять реальную скорость воздуха без скрытой зависимости от legacy strength.
 */
export type GrassWindConfig = {
    enabled: boolean;
    local_direction_deg: number;
    local_speed: number;
    phase_scale: number;
    bend_gain: number;
    variation: number;
    wave_scale: number;
    smoothing_time: number;
    elastic_return_enabled: boolean;
    elasticity: number;
    elastic_damping: number;
    loaded_pose: GrassWindLoadedPoseConfig;
};

export type GrassGroundMaskMode = "off" | "replace" | "multiply";
export type GrassStreamFadeMode = "time" | "depth" | "hybrid";

export type GrassStreamFadeConfig = {
    mode: GrassStreamFadeMode;
    time: number;
    depth_ch: number;
    curve_preset: CurvePresetName;
    curve: Curve4;
};

export type GrassLodTransitionConfig = {
    curve_preset: CurvePresetName;
    curve: Curve4;
};

export type GrassIslandSurfaceConfig = {
    enabled: boolean;
    use_density_map: boolean;
    interaction_enabled: boolean;
    density_scale: number;
    edge_inset: number;
    max_instances: number;
};

// Постоянная решётка render-секторов вокруг carrier-центра.
export type GrassCameraTilesConfig = {
    enabled: boolean;
    experimental_enabled: boolean;
    organic_roots_enabled: boolean;
    mid_ch_size: number;
    near_per_chunk: number;
    mid_per_chunk: number;
    far_per_chunk: number;
    transition_blend_ch: number;
    /** Пространственное растворение внешнего края окна, в чанках (0 = резко). */
    edge_fade_ch: number;
    stream_fade: GrassStreamFadeConfig;
    lod_transition: GrassLodTransitionConfig;
    density_map: {
        enabled: boolean;
        scale_ch: number;
        coverage: number;
        softness: number;
        seed: number;
        samples_per_chunk: number;
    };
    ground_mask: {
        mode: GrassGroundMaskMode;
    };
    /** Вертикальная политика по общему WorldField/SurfaceVerticalLodPolicy. */
    vertical_lod: SurfaceVerticalLodConfig;
    debug: {
        enabled: boolean;
        height_offset: number;
    };
};

export type GrassTreeConfig = {
    enabled: boolean;
    ch_size: number;
    ch_size_c: number;
    prt_grass: number;
    prt_grass_out: number;
    camera_tiles: GrassCameraTilesConfig;
    island_surface: GrassIslandSurfaceConfig;
    border_blend: number;
    w: number;
    h: number;
    fill: boolean;
    color_b: string;
    color_t: string;
    outline: GrassOutlineConfig;
    visual_depth: GrassVisualDepthConfig;
    energy_transfer: GrassEnergyTransferConfig;
    animation: GrassAnimationConfig;
    wind_glow: GrassWindGlowConfig;
    wind: GrassWindConfig;
    interaction: GrassTrailConfig;
};

export type GrassConfigRoot = {
    tree: GrassTreeConfig;
};

// Дефолты выровнены по эталонному Project JSON пользователя (2026-07-21).
const DEFAULT_OUTLINE: GrassOutlineConfig = {
    enabled: false,
    width: 0.605,
    color: "#040c69",
    glowColor: "#9154e7",
};

const DEFAULT_ANIMATION: GrassAnimationConfig = {
    enabled: false,
    color: "#7b41cc",
    mix: 1,
    duration: 10.05,
    pause: 3.5,
    softness: 0.153,
    scatter: 0.775,
};

const DEFAULT_VISUAL_DEPTH: GrassVisualDepthConfig = {
    enabled: true,
    fast_orientation: true,
    height_scale: { min: 0.65, max: 1.4 },
    width_scale: { min: 0.85, max: 1.2 },
    natural_edge_enabled: true,
    natural_edge_density: { min: 0.15, max: 0.55 },
    natural_edge_min_height: 0.45,
    texture_contrast: 1.15,
    root_ao_strength: 0.26,
    root_ao_height: 0.36,
    side_light_strength: 0.18,
    side_light_direction_deg: 135,
};

const DEFAULT_ENERGY_TRANSFER: GrassEnergyTransferConfig = {
    duration: 0.65,
    flow: "tip_to_root",
    meet_at: 1,
};

const DEFAULT_WIND_GLOW: GrassWindGlowConfig = {
    enabled: true,
    down_color: "#0c6bba",
    up_color: "#c34ba5",
    mix: 0.468,
    threshold: 0.104,
    softness: 0.136,
    echo: 0.973,
    tip_start: 0.61,
};

const DEFAULT_LOADED_WIND_POSE: GrassWindLoadedPoseConfig = {
    enabled: false,
    max_lean_deg: 72,
    full_lean_speed: 1.5,
    gust_motion: 0.45,
    spring: 0.55,
};

const DEFAULT_WIND: GrassWindConfig = {
    enabled: true,
    local_direction_deg: 45,
    local_speed: 0.5,
    phase_scale: 1,
    bend_gain: 0.44,
    variation: 0.65,
    wave_scale: 1,
    smoothing_time: 0.35,
    elastic_return_enabled: false,
    elasticity: 0.65,
    elastic_damping: 0.55,
    loaded_pose: { ...DEFAULT_LOADED_WIND_POSE },
};

const DEFAULT_ISLAND_SURFACE: GrassIslandSurfaceConfig = {
    enabled: false,
    use_density_map: false,
    interaction_enabled: false,
    density_scale: 0.35,
    edge_inset: 0.1,
    max_instances: 40_000,
};

const DEFAULT_CAMERA_TILES: GrassCameraTilesConfig = {
    enabled: true,
    experimental_enabled: true,
    organic_roots_enabled: true,
    mid_ch_size: 9,
    near_per_chunk: 3352,
    mid_per_chunk: 1473,
    far_per_chunk: 314,
    transition_blend_ch: 1.78,
    edge_fade_ch: 1.5,
    stream_fade: {
        mode: "depth",
        time: 0.32,
        depth_ch: 1,
        curve_preset: "ease_out",
        curve: cloneCurve(CURVE_PRESETS.ease_out),
    },
    lod_transition: {
        curve_preset: "ease_in_out",
        curve: cloneCurve(CURVE_PRESETS.ease_in_out),
    },
    density_map: {
        enabled: true,
        scale_ch: 4,
        coverage: 0.81,
        softness: 0.37,
        seed: 37,
        samples_per_chunk: 8,
    },
    ground_mask: {
        mode: "multiply",
    },
    // Пороги вертикали — целые клетки (Единообразие owner-групп).
    vertical_lod: {
        enabled: true,
        near_end_cells: 2,
        fit_end_cells: 2,
        far_end_cells: 41,
        hysteresis_cells: 0.35,
        smoothing_s: 0.9,
    },
    debug: {
        enabled: false,
        height_offset: 0,
    },
};

const deriveMidWindow = (centerWindow: number, fullWindow: number) => {
    const centerRadius = Math.floor(centerWindow * 0.5);
    const fullRadius = Math.floor(fullWindow * 0.5);
    const midRadius = centerRadius + Math.ceil((fullRadius - centerRadius) * 0.5);
    return midRadius * 2 + 1;
};

const normalizeParticleCount = (value: unknown, fallback: number, min = 0) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return Math.max(min, Math.floor(fallback));
    return Math.max(min, Math.floor(n));
};

const normalizePerChunkCount = (value: unknown, fallback: number) => {
    const n = Number(value);
    const resolved = !Number.isFinite(n) || n < 0 ? fallback : n;
    return Math.max(0, Math.min(GRASS_PER_CHUNK_MAX, Math.round(resolved)));
};

const fitConfiguredInstanceBudget = ({
    nearPerChunk,
    midPerChunk,
    farPerChunk,
    nearChunks,
    midChunks,
    farChunks,
}: {
    nearPerChunk: number;
    midPerChunk: number;
    farPerChunk: number;
    nearChunks: number;
    midChunks: number;
    farChunks: number;
}) => {
    const requested = nearPerChunk * nearChunks
        + midPerChunk * midChunks
        + farPerChunk * farChunks;
    if (requested <= GRASS_TOTAL_INSTANCE_MAX || requested <= 0) {
        return { nearPerChunk, midPerChunk, farPerChunk };
    }
    const scale = GRASS_TOTAL_INSTANCE_MAX / requested;
    return {
        nearPerChunk: Math.floor(nearPerChunk * scale),
        midPerChunk: Math.floor(midPerChunk * scale),
        farPerChunk: Math.floor(farPerChunk * scale),
    };
};

const asRecord = (value: unknown): Record<string, any> => {
    if (!value || typeof value !== "object") return {};
    return value as Record<string, any>;
};

const normalizeVisualDepthNumber = (
    value: unknown,
    fallback: number,
    limits: { min: number; max: number },
) => {
    const number = Number(value);
    return Math.max(limits.min, Math.min(limits.max, Number.isFinite(number) ? number : fallback));
};

const normalizeVisualDepthRange = (
    value: unknown,
    fallback: GrassVisualDepthRange,
    limits: { min: number; max: number },
): GrassVisualDepthRange => {
    const raw = asRecord(value);
    const min = normalizeVisualDepthNumber(raw.min, fallback.min, limits);
    const max = normalizeVisualDepthNumber(raw.max, fallback.max, limits);
    return min <= max ? { min, max } : { min: max, max: min };
};

const normalizeCurvePreset = (value: unknown, fallback: CurvePresetName): CurvePresetName => {
    if (value === "custom") return value;
    return typeof value === "string" && value in CURVE_PRESETS
        ? value as CurvePresetName
        : fallback;
};

export function createGrassConfigDefaults(): GrassConfigRoot {
    return {
        tree: {
            enabled: false,
            ch_size: 21,
            ch_size_c: 5,
            prt_grass: conf_many.CNT_PARTICLES_GRASS ?? 100 * 100 * 14,
            prt_grass_out: conf_many.CNT_PARTICLES_GRASS_OUT ?? 100 * 100 * 4,
            camera_tiles: {
                ...DEFAULT_CAMERA_TILES,
                stream_fade: {
                    ...DEFAULT_CAMERA_TILES.stream_fade,
                    curve: cloneCurve(DEFAULT_CAMERA_TILES.stream_fade.curve),
                },
                lod_transition: {
                    ...DEFAULT_CAMERA_TILES.lod_transition,
                    curve: cloneCurve(DEFAULT_CAMERA_TILES.lod_transition.curve),
                },
                density_map: { ...DEFAULT_CAMERA_TILES.density_map },
                ground_mask: { ...DEFAULT_CAMERA_TILES.ground_mask },
                vertical_lod: { ...DEFAULT_CAMERA_TILES.vertical_lod },
                debug: { ...DEFAULT_CAMERA_TILES.debug },
            },
            island_surface: { ...DEFAULT_ISLAND_SURFACE },
            border_blend: 0.23,
            w: 0.0187,
            h: 0.44,
            fill: true,
            color_b: "#45412b",
            color_t: "#158435",
            outline: { ...DEFAULT_OUTLINE },
            visual_depth: {
                ...DEFAULT_VISUAL_DEPTH,
                height_scale: { ...DEFAULT_VISUAL_DEPTH.height_scale },
                width_scale: { ...DEFAULT_VISUAL_DEPTH.width_scale },
                natural_edge_density: { ...DEFAULT_VISUAL_DEPTH.natural_edge_density },
            },
            energy_transfer: { ...DEFAULT_ENERGY_TRANSFER },
            animation: { ...DEFAULT_ANIMATION },
            wind_glow: { ...DEFAULT_WIND_GLOW },
            wind: {
                ...DEFAULT_WIND,
                loaded_pose: { ...DEFAULT_LOADED_WIND_POSE },
            },
            interaction: GrassTrailConfigModel.createDefaults(),
        },
    };
}

export function normalizeGrassConfig(input: unknown): GrassConfigRoot {
    const defaults = createGrassConfigDefaults();
    const rawRoot = asRecord(input);
    const treeRaw = asRecord(rawRoot.tree);
    const tree = {
        ...defaults.tree,
        ...treeRaw,
    } as any;

    tree.enabled = tree.enabled !== false;
    tree.ch_size = normalizeChSize(tree.ch_size, 1);
    tree.ch_size_c = normalizeChSize(tree.ch_size_c, 1);
    tree.fill = tree.fill !== false;

    const visualDepthRaw = asRecord(treeRaw.visual_depth);
    tree.visual_depth = {
        enabled: visualDepthRaw.enabled !== false,
        fast_orientation: visualDepthRaw.fast_orientation !== false,
        height_scale: normalizeVisualDepthRange(
            visualDepthRaw.height_scale,
            DEFAULT_VISUAL_DEPTH.height_scale,
            GRASS_VISUAL_DEPTH_LIMITS.height_scale,
        ),
        width_scale: normalizeVisualDepthRange(
            visualDepthRaw.width_scale,
            DEFAULT_VISUAL_DEPTH.width_scale,
            GRASS_VISUAL_DEPTH_LIMITS.width_scale,
        ),
        natural_edge_enabled: visualDepthRaw.natural_edge_enabled !== false,
        natural_edge_density: normalizeVisualDepthRange(
            visualDepthRaw.natural_edge_density,
            DEFAULT_VISUAL_DEPTH.natural_edge_density,
            GRASS_VISUAL_DEPTH_LIMITS.natural_edge_density,
        ),
        natural_edge_min_height: normalizeVisualDepthNumber(
            visualDepthRaw.natural_edge_min_height,
            DEFAULT_VISUAL_DEPTH.natural_edge_min_height,
            GRASS_VISUAL_DEPTH_LIMITS.natural_edge_min_height,
        ),
        texture_contrast: normalizeVisualDepthNumber(
            visualDepthRaw.texture_contrast,
            DEFAULT_VISUAL_DEPTH.texture_contrast,
            GRASS_VISUAL_DEPTH_LIMITS.texture_contrast,
        ),
        root_ao_strength: normalizeVisualDepthNumber(
            visualDepthRaw.root_ao_strength,
            DEFAULT_VISUAL_DEPTH.root_ao_strength,
            GRASS_VISUAL_DEPTH_LIMITS.root_ao_strength,
        ),
        root_ao_height: normalizeVisualDepthNumber(
            visualDepthRaw.root_ao_height,
            DEFAULT_VISUAL_DEPTH.root_ao_height,
            GRASS_VISUAL_DEPTH_LIMITS.root_ao_height,
        ),
        side_light_strength: normalizeVisualDepthNumber(
            visualDepthRaw.side_light_strength,
            DEFAULT_VISUAL_DEPTH.side_light_strength,
            GRASS_VISUAL_DEPTH_LIMITS.side_light_strength,
        ),
        side_light_direction_deg: normalizeVisualDepthNumber(
            visualDepthRaw.side_light_direction_deg,
            DEFAULT_VISUAL_DEPTH.side_light_direction_deg,
            GRASS_VISUAL_DEPTH_LIMITS.side_light_direction_deg,
        ),
    } as GrassVisualDepthConfig;

    const energyTransferRaw = asRecord(treeRaw.energy_transfer);
    tree.energy_transfer = {
        duration: Math.max(
            GRASS_ENERGY_TRANSFER_LIMITS.duration.min,
            Math.min(
                GRASS_ENERGY_TRANSFER_LIMITS.duration.max,
                Number.isFinite(Number(energyTransferRaw.duration))
                    ? Number(energyTransferRaw.duration)
                    : DEFAULT_ENERGY_TRANSFER.duration,
            ),
        ),
        flow: energyTransferRaw.flow === "root_to_tip" || energyTransferRaw.flow === "meet"
            ? energyTransferRaw.flow
            : "tip_to_root",
        meet_at: Math.max(
            GRASS_ENERGY_TRANSFER_LIMITS.meet_at.min,
            Math.min(
                GRASS_ENERGY_TRANSFER_LIMITS.meet_at.max,
                Number.isFinite(Number(energyTransferRaw.meet_at))
                    ? Number(energyTransferRaw.meet_at)
                    : DEFAULT_ENERGY_TRANSFER.meet_at,
            ),
        ),
    } as GrassEnergyTransferConfig;

    if (tree.prt_grass == null) tree.prt_grass = conf_many.CNT_PARTICLES_GRASS ?? 100 * 100 * 14;
    if (tree.prt_grass_out == null) tree.prt_grass_out = conf_many.CNT_PARTICLES_GRASS_OUT ?? 100 * 100 * 4;
    tree.prt_grass = normalizeParticleCount(tree.prt_grass, conf_many.CNT_PARTICLES_GRASS ?? 1000, 0);
    tree.prt_grass_out = normalizeParticleCount(tree.prt_grass_out, conf_many.CNT_PARTICLES_GRASS_OUT ?? 0, 0);
    tree.border_blend = Number.isFinite(Number(tree.border_blend))
        ? Math.max(0.0, Math.min(0.5, Number(tree.border_blend)))
        : defaults.tree.border_blend;
    // Старые Claude-параметры плотности/fade/max_chunks намеренно не
    // переносятся. prt_grass/prt_grass_out читаются только один раз как
    // migration source для новых понятных бюджетов instances / chunk.
    const cameraTilesRaw = asRecord(treeRaw.camera_tiles ?? treeRaw.per_chunk);
    const islandSurfaceRaw = asRecord(treeRaw.island_surface);
    const centerWindow = Math.min(tree.ch_size, tree.ch_size_c);
    const derivedMidWindow = deriveMidWindow(centerWindow, tree.ch_size);
    const rawMidWindow = Number(cameraTilesRaw.mid_ch_size);
    const requestedMidWindow = Number.isFinite(rawMidWindow)
        ? normalizeChSize(rawMidWindow, derivedMidWindow)
        : derivedMidWindow;
    const hasThreeBandRoom = tree.ch_size >= centerWindow + 4;
    const midWindow = hasThreeBandRoom
        ? Math.max(
            centerWindow + 2,
            Math.min(
                tree.ch_size - 2,
                requestedMidWindow <= centerWindow ? derivedMidWindow : requestedMidWindow,
            ),
        )
        : Math.max(centerWindow, Math.min(tree.ch_size, requestedMidWindow));
    const cameraTilesDebugRaw = asRecord(cameraTilesRaw.debug);
    const streamFadeRaw = asRecord(cameraTilesRaw.stream_fade);
    const lodTransitionRaw = asRecord(cameraTilesRaw.lod_transition);
    const densityMapRaw = asRecord(cameraTilesRaw.density_map);
    const groundMaskRaw = asRecord(cameraTilesRaw.ground_mask);
    const nearChunks = Math.max(1, centerWindow * centerWindow);
    const outerChunks = Math.max(0, tree.ch_size * tree.ch_size - nearChunks);
    const legacyNearPerChunk = tree.prt_grass / nearChunks;
    const legacyOuterPerChunk = outerChunks > 0 ? tree.prt_grass_out / outerChunks : 0;
    const legacyBlendChunks = tree.border_blend * centerWindow;
    // Приёмка 2026-07-21: frustum submission — постоянный инвариант чанк-канона,
    // Camera Tiles всегда включены; сохранённый ключ — только совместимость сейвов.
    const cameraTilesEnabled = true;
    // N/M/F описывает layout и не зависит от camera-culling backend.
    const experimentalEnabled = cameraTilesRaw.experimental_enabled === true;
    const midChunks = experimentalEnabled
        ? Math.max(0, midWindow * midWindow - nearChunks)
        : outerChunks;
    const farChunks = experimentalEnabled
        ? Math.max(0, tree.ch_size * tree.ch_size - midWindow * midWindow)
        : 0;
    const fittedBudget = fitConfiguredInstanceBudget({
        nearPerChunk: normalizePerChunkCount(cameraTilesRaw.near_per_chunk, legacyNearPerChunk),
        midPerChunk: normalizePerChunkCount(cameraTilesRaw.mid_per_chunk, legacyOuterPerChunk),
        farPerChunk: normalizePerChunkCount(cameraTilesRaw.far_per_chunk, legacyOuterPerChunk),
        nearChunks,
        midChunks,
        farChunks,
    });
    tree.camera_tiles = {
        enabled: cameraTilesEnabled,
        // Layout и camera-culling включаются независимо. Camera Tiles может
        // оптимизировать и Center/Outer, и N/M/F.
        experimental_enabled: cameraTilesRaw.experimental_enabled === true,
        // Приёмка 2026-07-21: canonical WorldField identity всегда включена;
        // R2-ветка остаётся в коде внутренним эталоном, ключ — совместимость сейвов.
        organic_roots_enabled: true,
        mid_ch_size: midWindow,
        near_per_chunk: fittedBudget.nearPerChunk,
        mid_per_chunk: fittedBudget.midPerChunk,
        far_per_chunk: fittedBudget.farPerChunk,
        edge_fade_ch: Math.max(
            0,
            Math.min(
                8,
                Number.isFinite(Number(cameraTilesRaw.edge_fade_ch))
                    ? Number(cameraTilesRaw.edge_fade_ch)
                    : DEFAULT_CAMERA_TILES.edge_fade_ch,
            ),
        ),
        transition_blend_ch: Math.max(
            0,
            Math.min(
                3,
                Number.isFinite(Number(cameraTilesRaw.transition_blend_ch))
                    && Number(cameraTilesRaw.transition_blend_ch) >= 0
                    ? Number(cameraTilesRaw.transition_blend_ch)
                    : legacyBlendChunks,
            ),
        ),
        stream_fade: {
            mode: streamFadeRaw.mode === "time" || streamFadeRaw.mode === "depth"
                ? streamFadeRaw.mode
                : "hybrid",
            time: Math.max(
                0,
                Math.min(
                    10,
                    Number.isFinite(Number(streamFadeRaw.time))
                        ? Number(streamFadeRaw.time)
                        : DEFAULT_CAMERA_TILES.stream_fade.time,
                ),
            ),
            depth_ch: Math.max(
                0,
                Math.min(
                    8,
                    Number.isFinite(Number(streamFadeRaw.depth_ch))
                        ? Number(streamFadeRaw.depth_ch)
                        : DEFAULT_CAMERA_TILES.stream_fade.depth_ch,
                ),
            ),
            curve_preset: normalizeCurvePreset(
                streamFadeRaw.curve_preset,
                DEFAULT_CAMERA_TILES.stream_fade.curve_preset,
            ),
            curve: curveFromUnknown(
                streamFadeRaw.curve,
                DEFAULT_CAMERA_TILES.stream_fade.curve,
            ),
        },
        lod_transition: {
            curve_preset: normalizeCurvePreset(
                lodTransitionRaw.curve_preset,
                DEFAULT_CAMERA_TILES.lod_transition.curve_preset,
            ),
            curve: curveFromUnknown(
                lodTransitionRaw.curve,
                DEFAULT_CAMERA_TILES.lod_transition.curve,
            ),
        },
        density_map: {
            enabled: densityMapRaw.enabled !== false,
            scale_ch: Math.max(0.25, Math.min(32, Number(densityMapRaw.scale_ch) || DEFAULT_CAMERA_TILES.density_map.scale_ch)),
            coverage: Math.max(0, Math.min(1, Number.isFinite(Number(densityMapRaw.coverage)) ? Number(densityMapRaw.coverage) : DEFAULT_CAMERA_TILES.density_map.coverage)),
            softness: Math.max(0.01, Math.min(0.5, Number(densityMapRaw.softness) || DEFAULT_CAMERA_TILES.density_map.softness)),
            seed: Math.max(0, Math.min(9999, Math.round(
                Number.isFinite(Number(densityMapRaw.seed))
                    ? Number(densityMapRaw.seed)
                    : DEFAULT_CAMERA_TILES.density_map.seed,
            ))),
            samples_per_chunk: normalizeGrassDensitySamplesPerChunk(
                densityMapRaw.samples_per_chunk ?? DEFAULT_CAMERA_TILES.density_map.samples_per_chunk,
            ),
        },
        ground_mask: {
            mode: groundMaskRaw.mode === "replace" || groundMaskRaw.mode === "multiply"
                ? groundMaskRaw.mode
                : "off",
        },
        vertical_lod: normalizeSurfaceVerticalLodConfig(
            cameraTilesRaw.vertical_lod,
            DEFAULT_CAMERA_TILES.vertical_lod,
        ),
        debug: {
            enabled: cameraTilesDebugRaw.enabled === true,
            height_offset: Math.max(-20, Math.min(
                20,
                Number.isFinite(Number(cameraTilesDebugRaw.height_offset))
                    ? Number(cameraTilesDebugRaw.height_offset)
                    : DEFAULT_CAMERA_TILES.debug.height_offset,
            )),
        },
    } as GrassCameraTilesConfig;
    tree.island_surface = {
        enabled: islandSurfaceRaw.enabled === true,
        use_density_map: islandSurfaceRaw.use_density_map === true,
        interaction_enabled: islandSurfaceRaw.interaction_enabled === true,
        density_scale: Math.max(0, Math.min(
            2,
            Number.isFinite(Number(islandSurfaceRaw.density_scale))
                ? Number(islandSurfaceRaw.density_scale)
                : DEFAULT_ISLAND_SURFACE.density_scale,
        )),
        edge_inset: Math.max(0, Math.min(
            0.45,
            Number.isFinite(Number(islandSurfaceRaw.edge_inset))
                ? Number(islandSurfaceRaw.edge_inset)
                : DEFAULT_ISLAND_SURFACE.edge_inset,
        )),
        max_instances: Math.max(0, Math.min(
            100_000,
            Math.round(Number.isFinite(Number(islandSurfaceRaw.max_instances))
                ? Number(islandSurfaceRaw.max_instances)
                : DEFAULT_ISLAND_SURFACE.max_instances),
        )),
    };
    // per_chunk читается выше только как migration alias и больше не попадает
    // обратно в сохранённую нормализованную схему.
    delete tree.per_chunk;

    if (tree.color_b == null) tree.color_b = tree.color_1 ?? defaults.tree.color_b;
    if (tree.color_t == null) tree.color_t = tree.color_2 ?? defaults.tree.color_t;
    delete tree.color_1;
    delete tree.color_2;

    const outlineRaw = asRecord(tree.outline);
    tree.outline = {
        ...DEFAULT_OUTLINE,
        ...outlineRaw,
        enabled: outlineRaw.enabled === true,
        width: Number.isFinite(Number(outlineRaw.width))
            ? Math.max(0.01, Math.min(0.95, Number(outlineRaw.width)))
            : DEFAULT_OUTLINE.width,
        color: outlineRaw.color ?? DEFAULT_OUTLINE.color,
        glowColor: outlineRaw.glowColor ?? DEFAULT_OUTLINE.glowColor,
    } as GrassOutlineConfig;

    const animationRaw = asRecord(tree.animation);
    tree.animation = {
        ...DEFAULT_ANIMATION,
        ...animationRaw,
        enabled: animationRaw.enabled === true,
        color: animationRaw.color ?? DEFAULT_ANIMATION.color,
        mix: Number.isFinite(Number(animationRaw.mix)) ? Math.max(0.0, Math.min(1.0, Number(animationRaw.mix))) : DEFAULT_ANIMATION.mix,
        duration: Number.isFinite(Number(animationRaw.duration)) ? Math.max(0.1, Math.min(60, Number(animationRaw.duration))) : DEFAULT_ANIMATION.duration,
        pause: Number.isFinite(Number(animationRaw.pause)) ? Math.max(0.0, Math.min(60, Number(animationRaw.pause))) : DEFAULT_ANIMATION.pause,
        softness: Number.isFinite(Number(animationRaw.softness)) ? Math.max(0.001, Math.min(0.45, Number(animationRaw.softness))) : DEFAULT_ANIMATION.softness,
        scatter: Number.isFinite(Number(animationRaw.scatter)) ? Math.max(0.0, Math.min(1.0, Number(animationRaw.scatter))) : DEFAULT_ANIMATION.scatter,
    } as GrassAnimationConfig;

    const windGlowRaw = asRecord(tree.wind_glow);
    tree.wind_glow = {
        ...DEFAULT_WIND_GLOW,
        ...windGlowRaw,
        enabled: windGlowRaw.enabled === true,
        down_color: windGlowRaw.down_color ?? DEFAULT_WIND_GLOW.down_color,
        up_color: windGlowRaw.up_color ?? DEFAULT_WIND_GLOW.up_color,
        mix: Number.isFinite(Number(windGlowRaw.mix)) ? Math.max(0.0, Math.min(1.0, Number(windGlowRaw.mix))) : DEFAULT_WIND_GLOW.mix,
        threshold: Number.isFinite(Number(windGlowRaw.threshold)) ? Math.max(0.0, Math.min(0.25, Number(windGlowRaw.threshold))) : DEFAULT_WIND_GLOW.threshold,
        softness: Number.isFinite(Number(windGlowRaw.softness)) ? Math.max(0.001, Math.min(0.25, Number(windGlowRaw.softness))) : DEFAULT_WIND_GLOW.softness,
        echo: Number.isFinite(Number(windGlowRaw.echo)) ? Math.max(0.001, Math.min(2.0, Number(windGlowRaw.echo))) : DEFAULT_WIND_GLOW.echo,
        tip_start: Number.isFinite(Number(windGlowRaw.tip_start)) ? Math.max(0.0, Math.min(0.98, Number(windGlowRaw.tip_start))) : DEFAULT_WIND_GLOW.tip_start,
    } as GrassWindGlowConfig;

    const windRaw = asRecord(treeRaw.wind);
    const legacyWindSpeed = Number(treeRaw.uTest_1);
    const legacyNoiseBias = Number(treeRaw.uTest_2);
    const legacyBendGain = Number(treeRaw.uTest_3);
    const legacyWaveScale = Number(treeRaw.wind_wave_scale);
    const loadedPoseRaw = asRecord(windRaw.loaded_pose);
    const rawDirection = Number(windRaw.local_direction_deg);
    const normalizedDirection = Number.isFinite(rawDirection)
        ? ((rawDirection % 360) + 360) % 360
        : DEFAULT_WIND.local_direction_deg;
    tree.wind = {
        enabled: windRaw.enabled !== false,
        local_direction_deg: normalizedDirection,
        local_speed: Math.max(0, Math.min(
            20,
            Number.isFinite(Number(windRaw.local_speed))
                ? Number(windRaw.local_speed)
                : Number.isFinite(legacyWindSpeed) ? legacyWindSpeed : DEFAULT_WIND.local_speed,
        )),
        phase_scale: Math.max(0, Math.min(
            2,
            Number.isFinite(Number(windRaw.phase_scale))
                ? Number(windRaw.phase_scale)
                : DEFAULT_WIND.phase_scale,
        )),
        bend_gain: Math.max(0, Math.min(
            Math.PI / 3,
            Number.isFinite(Number(windRaw.bend_gain))
                ? Number(windRaw.bend_gain)
                : Number.isFinite(legacyBendGain) ? legacyBendGain : DEFAULT_WIND.bend_gain,
        )),
        variation: Math.max(0, Math.min(
            1,
            Number.isFinite(Number(windRaw.variation))
                ? Number(windRaw.variation)
                : Number.isFinite(Number(windRaw.noise_bias))
                    ? (Number(windRaw.noise_bias) - 0.2) / 1.5
                    : Number.isFinite(legacyNoiseBias)
                        ? (legacyNoiseBias - 0.2) / 1.5
                        : DEFAULT_WIND.variation,
        )),
        wave_scale: Math.max(0.02, Math.min(
            4,
            Number.isFinite(Number(windRaw.wave_scale))
                ? Number(windRaw.wave_scale)
                : Number.isFinite(legacyWaveScale) ? legacyWaveScale : DEFAULT_WIND.wave_scale,
        )),
        smoothing_time: Math.max(0, Math.min(
            2,
            Number.isFinite(Number(windRaw.smoothing_time))
                ? Number(windRaw.smoothing_time)
                : DEFAULT_WIND.smoothing_time,
        )),
        // Old presets deliberately remain on the original direct-bend path.
        elastic_return_enabled: windRaw.elastic_return_enabled === true,
        elasticity: Math.max(0, Math.min(
            1,
            Number.isFinite(Number(windRaw.elasticity))
                ? Number(windRaw.elasticity)
                : DEFAULT_WIND.elasticity,
        )),
        elastic_damping: Math.max(0, Math.min(
            1,
            Number.isFinite(Number(windRaw.elastic_damping))
                ? Number(windRaw.elastic_damping)
                : DEFAULT_WIND.elastic_damping,
        )),
        loaded_pose: {
            // Отсутствующий блок означает preset до v2: он обязан сохранить
            // прежний direct-bend, пока пользователь явно не включит A/B-режим.
            enabled: loadedPoseRaw.enabled === true,
            max_lean_deg: Math.max(
                GRASS_WIND_LOADED_POSE_LIMITS.max_lean_deg.min,
                Math.min(
                    GRASS_WIND_LOADED_POSE_LIMITS.max_lean_deg.max,
                    Number.isFinite(Number(loadedPoseRaw.max_lean_deg))
                        ? Number(loadedPoseRaw.max_lean_deg)
                        : DEFAULT_LOADED_WIND_POSE.max_lean_deg,
                ),
            ),
            full_lean_speed: Math.max(
                GRASS_WIND_LOADED_POSE_LIMITS.full_lean_speed.min,
                Math.min(
                    GRASS_WIND_LOADED_POSE_LIMITS.full_lean_speed.max,
                    Number.isFinite(Number(loadedPoseRaw.full_lean_speed))
                        ? Number(loadedPoseRaw.full_lean_speed)
                        : DEFAULT_LOADED_WIND_POSE.full_lean_speed,
                ),
            ),
            gust_motion: Math.max(
                GRASS_WIND_LOADED_POSE_LIMITS.gust_motion.min,
                Math.min(
                    GRASS_WIND_LOADED_POSE_LIMITS.gust_motion.max,
                    Number.isFinite(Number(loadedPoseRaw.gust_motion))
                        ? Number(loadedPoseRaw.gust_motion)
                        : DEFAULT_LOADED_WIND_POSE.gust_motion,
                ),
            ),
            spring: Math.max(
                GRASS_WIND_LOADED_POSE_LIMITS.spring.min,
                Math.min(
                    GRASS_WIND_LOADED_POSE_LIMITS.spring.max,
                    Number.isFinite(Number(loadedPoseRaw.spring))
                        ? Number(loadedPoseRaw.spring)
                        : DEFAULT_LOADED_WIND_POSE.spring,
                ),
            ),
        },
    } as GrassWindConfig;
    // uTest_* и wind_wave_scale остаются только migration aliases. Новый save
    // содержит один явный nested-config и больше не возвращает технические поля.
    delete tree.uTest_1;
    delete tree.uTest_2;
    delete tree.uTest_3;
    delete tree.wind_wave_scale;
    delete tree.flowMul;

    const nextInteraction = GrassTrailConfigModel.normalize(tree.interaction, tree.ch_size);
    const interaction = (tree.interaction && typeof tree.interaction === "object"
        ? tree.interaction
        : GrassTrailConfigModel.createDefaults()) as GrassTrailConfig;
    const interactionApplication = (
        interaction.application && typeof interaction.application === "object"
            ? interaction.application
            : { ...nextInteraction.application }
    );
    const interactionPreview = (
        interaction.preview && typeof interaction.preview === "object"
            ? interaction.preview
            : { ...nextInteraction.preview }
    );
    const interactionPulse = (
        interaction.pulse && typeof interaction.pulse === "object"
            ? interaction.pulse
            : { ...nextInteraction.pulse }
    );
    const interactionPulseDebugChannels = (
        interactionPulse.debug_channels && typeof interactionPulse.debug_channels === "object"
            ? interactionPulse.debug_channels
            : { ...nextInteraction.pulse.debug_channels }
    );
    const interactionPulseIsland = (
        interactionPulse.island && typeof interactionPulse.island === "object"
            ? interactionPulse.island
            : { ...nextInteraction.pulse.island }
    );
    const interactionPulseIslandDebugChannels = (
        interactionPulseIsland.debug_channels && typeof interactionPulseIsland.debug_channels === "object"
            ? interactionPulseIsland.debug_channels
            : { ...nextInteraction.pulse.island.debug_channels }
    );
    const interactionSpeedRange = (
        interaction.speed_range && typeof interaction.speed_range === "object"
            ? interaction.speed_range
            : { ...nextInteraction.speed_range }
    );
    const interactionPulsePressureRange = (
        interactionPulse.pressure_range && typeof interactionPulse.pressure_range === "object"
            ? interactionPulse.pressure_range
            : { ...nextInteraction.pulse.pressure_range }
    );
    Object.assign(interactionSpeedRange, nextInteraction.speed_range);
    Object.assign(interactionPulsePressureRange, nextInteraction.pulse.pressure_range);
    Object.assign(interactionApplication, nextInteraction.application);
    Object.assign(interactionPreview, nextInteraction.preview);
    Object.assign(interactionPulseDebugChannels, nextInteraction.pulse.debug_channels);
    Object.assign(interactionPulseIslandDebugChannels, nextInteraction.pulse.island.debug_channels);
    Object.assign(interactionPulseIsland, nextInteraction.pulse.island);
    interactionPulseIsland.debug_channels = interactionPulseIslandDebugChannels;
    Object.assign(interactionPulse, nextInteraction.pulse);
    interactionPulse.pressure_range = interactionPulsePressureRange;
    interactionPulse.debug_channels = interactionPulseDebugChannels;
    interactionPulse.island = interactionPulseIsland;
    Object.assign(interaction, nextInteraction);
    interaction.speed_range = interactionSpeedRange;
    interaction.pulse = interactionPulse;
    interaction.application = interactionApplication;
    interaction.preview = interactionPreview;
    delete (interaction as Record<string, unknown>).mode;
    delete (interaction as Record<string, unknown>).auto_actor;
    delete (interaction as Record<string, unknown>).autoActor;
    delete (interaction as Record<string, unknown>).speed_start;
    delete (interaction as Record<string, unknown>).speed_end;
    delete (interaction as Record<string, unknown>).speedStart;
    delete (interaction as Record<string, unknown>).speedEnd;
    delete (interactionPulse as unknown as Record<string, unknown>).threshold;
    delete (interactionPulseIsland as unknown as Record<string, unknown>).fade;
    delete (interactionPulseIsland as unknown as Record<string, unknown>).tail_width;
    delete (interactionPulseIsland as unknown as Record<string, unknown>).tailWidth;
    delete (interactionPulseIsland as unknown as Record<string, unknown>).fadeInTime;
    delete (interactionPulseIsland as unknown as Record<string, unknown>).endFalloffWidth;
    delete (interactionPulseIsland as unknown as Record<string, unknown>).releaseTime;
    tree.interaction = interaction;

    return {
        tree: tree as GrassTreeConfig,
    };
}
