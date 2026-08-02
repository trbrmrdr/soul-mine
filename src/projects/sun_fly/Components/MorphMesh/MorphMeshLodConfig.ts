import {
    createSurfaceVerticalLodConfig,
    normalizeSurfaceVerticalLodConfig,
    type SurfaceVerticalLod,
    type SurfaceVerticalLodConfig,
} from "../WorldField/SurfaceVerticalLodPolicy";
import {
    normalizeChunkTraceHeroProbe,
} from "../WorldField/ChunkTraceHeroProbe";

export type MorphMeshLodBand = "near" | "mid" | "far";
export type MorphMeshLodWindowKey = MorphMeshLodBand;
export type MorphMeshLodResolutionKey = MorphMeshLodBand;

export const MORPH_MESH_LOD_CONFIG_SCHEMA_VERSION = 8 as const;

export type MorphMeshLodConfig = {
    schema_version: typeof MORPH_MESH_LOD_CONFIG_SCHEMA_VERSION;
    frustum_visibility: boolean;
    near_window: number;
    mid_window: number;
    far_window: number;
    near_resolution: number;
    mid_resolution: number;
    far_resolution: number;
    /** Вертикальная политика по общему WorldField/SurfaceVerticalLodPolicy. */
    vertical_lod: SurfaceVerticalLodConfig;
    debug: {
        /** Мастер planned/vertical trace (root Chunks D слоя Morph). */
        enabled: boolean;
        /** Дочерний Vertical D: XY/ZY thresholds + 12-рёберные призмы tier-ов. */
        vertical_lod_enabled: boolean;
        height_offset: number;
        /** Аддитивная бледная копия точной Morph topology возле Hero. */
        hero_probe: boolean;
        /** Подсветка focus-клетки героя (общий debug-контракт, внутри D). */
        show_focus_cell: boolean;
        /** «Зонирование от героя»: красить полосы зонами от canonical Hero. */
        effective_zones: boolean;
    };
};

export type MorphMeshLodLayout = {
    windowSize: number;
    radius: number;
    nearWindow: number;
    midWindow: number;
    farWindow: number;
    nearRadius: number;
    midRadius: number;
    farRadius: number;
    resolutions: Record<MorphMeshLodBand, number>;
    stateKey: string;
};

export type MorphMeshLodTransition = {
    edge: "left" | "right" | "top" | "bottom";
    denseResolution: number;
};

const WINDOW_MIN = 1;
const WINDOW_MAX = 31;
const RESOLUTION_MIN = 2;
const RESOLUTION_MAX = 4096;

const clampInt = (value: unknown, fallback: number, min: number, max: number) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return Math.max(min, Math.min(max, Math.floor(fallback)));
    return Math.max(min, Math.min(max, Math.floor(n)));
};

const normalizeOddWindow = (value: unknown, fallback: number) => {
    let next = clampInt(value, fallback, WINDOW_MIN, WINDOW_MAX);
    if (next % 2 === 0) next = Math.min(WINDOW_MAX, next + 1);
    return next;
};

export const getMorphMeshMidWindowDefault = (nearWindow: number, farWindow: number) => {
    return Math.max(
        nearWindow + 2,
        Math.min(farWindow - 2, normalizeOddWindow((nearWindow + farWindow) * 0.5, nearWindow + 2)),
    );
};

const getMidResolutionDefault = (nearResolution: number, farResolution: number) => {
    return clampInt(
        Math.round((nearResolution + farResolution) * 0.5),
        farResolution,
        farResolution,
        nearResolution,
    );
};

export function createMorphMeshLodConfig(): MorphMeshLodConfig {
    const nearWindow = 1;
    const farWindow = 5;
    const nearResolution = 256;
    const farResolution = 96;

    return {
        schema_version: MORPH_MESH_LOD_CONFIG_SCHEMA_VERSION,
        frustum_visibility: true,
        near_window: nearWindow,
        mid_window: getMorphMeshMidWindowDefault(nearWindow, farWindow),
        far_window: farWindow,
        near_resolution: nearResolution,
        mid_resolution: getMidResolutionDefault(nearResolution, farResolution),
        far_resolution: farResolution,
        vertical_lod: createSurfaceVerticalLodConfig(),
        debug: {
            enabled: false,
            vertical_lod_enabled: false,
            height_offset: 0,
            hero_probe: false,
            show_focus_cell: true,
            effective_zones: false,
        },
    };
}

/**
 * Пишет lod-конфиг в существующий объект, сохраняя identity вложенных
 * `debug` И `vertical_lod`: Tweakpane bindings (SurfaceVerticalLodGui) и
 * production (`_syncVerticalLodTier`) обязаны читать один и тот же объект.
 * Паттерн — `applyMorphMeshEnvironmentConfigInPlace`.
 */
export function applyMorphMeshLodConfigInPlace(
    target: MorphMeshLodConfig,
    source: MorphMeshLodConfig,
): MorphMeshLodConfig {
    const debug = target.debug;
    const verticalLod = target.vertical_lod;
    Object.assign(target, source);
    delete (debug as MorphMeshLodConfig["debug"] & { grid_anchor?: unknown }).grid_anchor;
    Object.assign(debug, source.debug);
    Object.assign(verticalLod, source.vertical_lod);
    target.debug = debug;
    target.vertical_lod = verticalLod;
    return target;
}

export function normalizeMorphMeshLodConfig(
    source: Partial<MorphMeshLodConfig> | null | undefined,
): MorphMeshLodConfig {
    const defaults = createMorphMeshLodConfig();
    const raw = source ?? {};
    const rawDebug = (
        raw.debug && typeof raw.debug === "object" ? raw.debug : defaults.debug
    ) as Partial<MorphMeshLodConfig["debug"]> & { grid_anchor?: unknown };
    // Три зоны должны иметь ненулевую толщину: нечётные полные окна идут
    // минимум через два чанка — Near < Mid < Far.
    const nearWindow = Math.min(WINDOW_MAX - 4, normalizeOddWindow(raw.near_window, defaults.near_window));
    const midWindow = Math.max(
        nearWindow + 2,
        Math.min(WINDOW_MAX - 2, normalizeOddWindow(raw.mid_window, defaults.mid_window)),
    );
    const farWindow = Math.max(
        midWindow + 2,
        normalizeOddWindow(raw.far_window, defaults.far_window),
    );
    const nearResolution = clampInt(raw.near_resolution, defaults.near_resolution, RESOLUTION_MIN, RESOLUTION_MAX);
    const farResolution = clampInt(raw.far_resolution, defaults.far_resolution, RESOLUTION_MIN, nearResolution);
    return {
        schema_version: MORPH_MESH_LOD_CONFIG_SCHEMA_VERSION,
        frustum_visibility: raw.frustum_visibility !== false,
        near_window: nearWindow,
        mid_window: midWindow,
        far_window: farWindow,
        near_resolution: nearResolution,
        mid_resolution: clampInt(
            raw.mid_resolution,
            defaults.mid_resolution,
            farResolution,
            nearResolution,
        ),
        far_resolution: farResolution,
        vertical_lod: normalizeSurfaceVerticalLodConfig(raw.vertical_lod, defaults.vertical_lod),
        debug: {
            enabled: rawDebug.enabled === true,
            vertical_lod_enabled: rawDebug.vertical_lod_enabled === true,
            height_offset: Math.max(-20, Math.min(
                20,
                Number.isFinite(Number(rawDebug.height_offset))
                    ? Number(rawDebug.height_offset)
                    : defaults.debug.height_offset,
            )),
            hero_probe: normalizeChunkTraceHeroProbe(
                rawDebug.hero_probe,
                rawDebug.grid_anchor,
                defaults.debug.hero_probe,
            ),
            show_focus_cell: rawDebug.show_focus_cell !== false,
            effective_zones: rawDebug.effective_zones === true,
        },
    };
}

// Границы хранятся отдельно друг от друга.
// При пересечении ограничивается только редактируемая граница: соседние inputs
// никогда не меняются вслед за ней.
export function constrainMorphMeshLodWindow(
    lod: MorphMeshLodConfig,
    changed: MorphMeshLodWindowKey,
) {
    let near = normalizeOddWindow(lod.near_window, 1);
    let mid = normalizeOddWindow(lod.mid_window, near);
    let far = normalizeOddWindow(lod.far_window, mid);

    if (changed === "near") {
        near = Math.min(near, mid - 2, far - 4);
    } else if (changed === "mid") {
        mid = Math.max(near + 2, Math.min(mid, far - 2));
    } else {
        far = Math.max(far, mid + 2, near + 4);
    }

    lod.near_window = near;
    lod.mid_window = mid;
    lod.far_window = far;
}

// Для resolution порядок обратный: near >= mid >= far. Как и для window,
// исправляется только редактируемая ступень.
export function constrainMorphMeshLodResolution(
    lod: MorphMeshLodConfig,
    changed: MorphMeshLodResolutionKey,
) {
    let near = clampInt(lod.near_resolution, 16, RESOLUTION_MIN, RESOLUTION_MAX);
    let mid = clampInt(lod.mid_resolution, near, RESOLUTION_MIN, RESOLUTION_MAX);
    let far = clampInt(lod.far_resolution, mid, RESOLUTION_MIN, RESOLUTION_MAX);

    if (changed === "near") {
        near = Math.max(near, mid, far);
    } else if (changed === "mid") {
        mid = Math.min(near, Math.max(mid, far));
    } else {
        far = Math.min(far, mid, near);
    }

    lod.near_resolution = near;
    lod.mid_resolution = mid;
    lod.far_resolution = far;
}

// Вертикальный tier понижает пер-band разрешение правилом «итог = более
// дальняя ось»: fit опускает Near до Mid-разрешения, far/off — все зоны до
// Far. XZ-окна и identity секторов не меняются; смена tier — обычная
// пересборка по stateKey (гистерезис policy делает её редкой).
const VERTICAL_TIER_BAND_INDEX: Record<SurfaceVerticalLod, number> = {
    near: 0,
    fit: 1,
    far: 2,
    off: 2,
};
const BAND_BY_INDEX: readonly MorphMeshLodBand[] = ["near", "mid", "far"];

export function createMorphMeshLodLayout(
    config: MorphMeshLodConfig,
    availableWindow: number,
    verticalTier: SurfaceVerticalLod = "near",
): MorphMeshLodLayout {
    const available = normalizeOddWindow(availableWindow, config.far_window);
    const farWindow = Math.min(normalizeOddWindow(config.far_window, 1), available);
    const nearWindow = Math.min(normalizeOddWindow(config.near_window, 1), farWindow);
    const midWindow = Math.max(
        nearWindow,
        Math.min(normalizeOddWindow(config.mid_window, nearWindow), farWindow),
    );
    const nearResolution = clampInt(config.near_resolution, 16, RESOLUTION_MIN, RESOLUTION_MAX);
    const farResolution = clampInt(config.far_resolution, 8, RESOLUTION_MIN, nearResolution);
    const baseResolutions = {
        near: nearResolution,
        mid: clampInt(config.mid_resolution, nearResolution, farResolution, nearResolution),
        far: farResolution,
    };
    const tierIndex = VERTICAL_TIER_BAND_INDEX[verticalTier] ?? 0;
    const resolutions = {
        near: baseResolutions[BAND_BY_INDEX[Math.max(0, tierIndex)]],
        mid: baseResolutions[BAND_BY_INDEX[Math.max(1, tierIndex)]],
        far: baseResolutions.far,
    };

    return {
        windowSize: farWindow,
        radius: Math.floor(farWindow * 0.5),
        nearWindow,
        midWindow,
        farWindow,
        nearRadius: Math.floor(nearWindow * 0.5),
        midRadius: Math.floor(midWindow * 0.5),
        farRadius: Math.floor(farWindow * 0.5),
        resolutions,
        stateKey: [
            farWindow,
            nearWindow,
            midWindow,
            resolutions.near,
            resolutions.mid,
            resolutions.far,
        ].join("|"),
    };
}

export function getMorphMeshLodBand(x: number, z: number, layout: MorphMeshLodLayout): MorphMeshLodBand {
    const distance = Math.max(Math.abs(x), Math.abs(z));
    if (distance <= layout.nearRadius) return "near";
    if (distance <= layout.midRadius) return "mid";
    return "far";
}

export function getMorphMeshLodResolution(x: number, z: number, layout: MorphMeshLodLayout) {
    return layout.resolutions[getMorphMeshLodBand(x, z, layout)];
}

// Transition всегда строится на более редком секторе. Сосед к центру сообщает
// плотное разрешение своей общей границы; triangulation остаётся в
// CustomPlaneGeometry и поддерживает произвольное отношение resolutions.
export function getMorphMeshLodTransition(
    x: number,
    z: number,
    layout: MorphMeshLodLayout,
): MorphMeshLodTransition | null {
    const resolution = getMorphMeshLodResolution(x, z, layout);
    const neighbors: Array<{ x: number; z: number; edge: MorphMeshLodTransition["edge"] }> = [
        { x: x - 1, z, edge: "left" },
        { x: x + 1, z, edge: "right" },
        { x, z: z - 1, edge: "bottom" },
        { x, z: z + 1, edge: "top" },
    ];

    let transition: MorphMeshLodTransition | null = null;
    neighbors.forEach((neighbor) => {
        if (Math.abs(neighbor.x) > layout.radius || Math.abs(neighbor.z) > layout.radius) return;
        const neighborResolution = getMorphMeshLodResolution(neighbor.x, neighbor.z, layout);
        if (neighborResolution <= resolution) return;
        if (!transition || neighborResolution > transition.denseResolution) {
            transition = {
                edge: neighbor.edge,
                denseResolution: neighborResolution,
            };
        }
    });

    return transition;
}
