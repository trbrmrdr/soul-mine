/** Версия read-only схемы, которую публикуют world-layer owners. */
export const WORLD_LAYER_SNAPSHOT_SCHEMA_VERSION = 1 as const;

/** Геометрическая природа слоя; она не является его LOD или render mode. */
export type WorldLayerSpatialType =
    | "surface_2d"
    | "surface_shell"
    | "volume_3d"
    | "fullscreen_field"
    | "global_analytic";

/** Способ хранения production-представления слоя. */
export type WorldLayerRuntimeKind =
    | "carrier"
    | "retained_records"
    | "fixed_gpu_pool"
    | "fullscreen_pass"
    | "analytic";

/** Механизм появления/удержания production-представления. */
export type WorldLayerPresenceMode =
    | "none"
    | "record_presence"
    | "spatial_edge"
    | "interval_demand";

export type WorldLayerTier = "none" | "near" | "mid" | "far" | "preload";

/**
 * Жизненная фаза retained record. Released намеренно отсутствует: после
 * освобождения record больше не публикуется provider-ом.
 */
export type WorldLayerPresencePhase = "hidden" | "entering" | "resident" | "retiring";

export type WorldLayerFocusSource = "hero" | "camera" | "map_camera" | "map_probe" | "custom";

export type WorldLayerReleaseReason =
    | "outside_window"
    | "owner_disabled"
    | "topology_reset"
    | "budget_pressure"
    | "dispose";

export type WorldLayerVec3 = {
    x: number;
    y: number;
    z: number;
};

export type WorldLayerCell = {
    x: number;
    y: number;
    z: number;
};

/** Полные нечётные размеры окна; для surface owner значение y всегда равно 1. */
export type WorldLayerWindow = {
    xz: number;
    y: number;
};

export type WorldLayerWindows = {
    near: WorldLayerWindow | null;
    mid: WorldLayerWindow | null;
    far: WorldLayerWindow | null;
    preload: WorldLayerWindow | null;
};

export type WorldLayerCounts = {
    /** Математически запланированные records/cells до density и budget. */
    plannedRecords: number;
    /** Стабильные CPU/logical identities, включая preload и outgoing records. */
    retainedRecords: number;
    /** Records, для которых уже подготовлено GPU/asset-представление. */
    preparedRecords: number;
    /** Records, реально прошедшие camera submission в текущем кадре. */
    submittedRecords: number;
    /** Records внутри фактического padded frustum до draw submission. */
    frustumVisibleRecords: number;
    enteringRecords: number;
    retiringRecords: number;
    /** Временный запас поверх steady window: entering + retiring overlap. */
    transitionRecords: number;
    requestedInstances: number;
    candidateInstances: number;
    acceptedInstances: number;
    residentInstances: number;
    submittedInstances: number;
    /** Немедленное освобождение только по явно разрешённой причине. */
    forcedReleaseRecords: number;
};

export type WorldLayerBudget = {
    steadyRecords: number;
    transitionRecords: number;
    residentInstances: number;
} | null;

/**
 * Маленький агрегированный snapshot владельца. Объект создаётся один раз и
 * обновляется in-place; он не сериализуется в Project Save.
 */
export type WorldLayerSnapshot = {
    readonly schemaVersion: typeof WORLD_LAYER_SNAPSHOT_SCHEMA_VERSION;
    /** Runtime-владелец config/apply/save. */
    readonly ownerId: string;
    /** Стабильный слой владельца: один owner может публиковать surface и scatter. */
    readonly layerId: string;
    readonly spatialType: WorldLayerSpatialType;
    readonly runtimeKind: WorldLayerRuntimeKind;
    readonly presenceMode: WorldLayerPresenceMode;
    readonly enabled: boolean;
    readonly available: boolean;
    readonly unavailableReason: string;
    /** Меняется только при изменении topology/identity, не каждый кадр. */
    readonly topologyRevision: string | number;
    readonly origin: WorldLayerVec3;
    /** Текущий канонический layout→world offset, включая WORLD_SCROLL. */
    readonly layoutToWorldOffset: WorldLayerVec3;
    /** null/ownerId другого слоя для externally-owned presence (например Island Grass). */
    readonly presenceAuthorityOwnerId: string | null;
    /** Физическая калибровка мира; null, если owner её не знает. */
    readonly metersPerWorldUnit: number | null;
    /** null у fullscreen/analytic owner без дискретной решётки. */
    readonly cellSize: WorldLayerVec3 | null;
    readonly focusSource: WorldLayerFocusSource | null;
    readonly focusWorld: WorldLayerVec3 | null;
    readonly focusCell: WorldLayerCell | null;
    readonly windows: WorldLayerWindows | null;
    readonly counts: WorldLayerCounts;
    readonly budget: WorldLayerBudget;
};

/**
 * Переиспользуемое представление одного retained record. Consumer не имеет
 * права сохранять ссылку: provider может передавать один scratch-object на весь
 * обход, либо читать значения из typed buffers.
 */
export type WorldLayerRecordSnapshot = {
    readonly key: string;
    readonly topologyRevision: string | number;
    readonly cellX: number;
    readonly cellY: number;
    readonly cellZ: number;
    readonly centerX: number;
    readonly centerY: number;
    readonly centerZ: number;
    readonly halfX: number;
    readonly halfY: number;
    readonly halfZ: number;
    readonly tier: WorldLayerTier;
    readonly phase: WorldLayerPresencePhase;
    /** Необработанная обратимая фаза 0..1. */
    readonly presenceLinear: number;
    /** Результат ровно одного owner-curve evaluation, 0..1. */
    readonly presenceRender: number;
    /** Независимый LOD crossfade, 0..1; не заменяет presence. */
    readonly lodProgress: number;
    readonly prepared: boolean;
    readonly frustumVisible: boolean;
    readonly submitted: boolean;
    readonly population: number;
    readonly releaseReason: WorldLayerReleaseReason | null;
};

export type WorldLayerRecordVisitor = (record: Readonly<WorldLayerRecordSnapshot>) => void;

/**
 * Единственная production-проекция слоя для Chunks, DebugGizmo, DebugMap и
 * будущего MapEditor. Provider не владеет config/apply/save владельца.
 */
export interface WorldLayerSnapshotProvider {
    /** Возвращает тот же переиспользуемый snapshot object. */
    getWorldLayerSnapshot(): Readonly<WorldLayerSnapshot>;
    /** Optional: только для owners с retained records; без массива JS-объектов. */
    forEachWorldLayerRecord?(visit: WorldLayerRecordVisitor): void;
}

/** Pure budget helper; не создаёт массивов и не меняет окно. */
export function countWorldLayerWindowCells(window: WorldLayerWindow | null) {
    if (!window) return 0;
    const xz = Math.max(0, Math.floor(Number(window.xz) || 0));
    const y = Math.max(0, Math.floor(Number(window.y) || 0));
    return xz * xz * y;
}

export function isWorldLayerWindowCanonical(window: WorldLayerWindow | null, surface = false) {
    if (!window) return true;
    const xz = Number(window.xz);
    const y = Number(window.y);
    if (!Number.isInteger(xz) || !Number.isInteger(y) || xz < 1 || y < 1) return false;
    if ((xz & 1) === 0 || (y & 1) === 0) return false;
    return !surface || y === 1;
}
