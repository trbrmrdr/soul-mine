import { Vector3 } from "three";

import {
    WORLD_LAYER_SNAPSHOT_SCHEMA_VERSION,
    type WorldLayerPresencePhase,
    type WorldLayerRecordSnapshot,
    type WorldLayerRecordVisitor,
    type WorldLayerSnapshot,
    type WorldLayerSnapshotProvider,
    type WorldLayerTier,
} from "../WorldField/WorldLayerSnapshot";
import type {
    WorldVolumeGridWorldField,
    WorldVolumeResidencyTier,
} from "../WorldWind/WorldVolumeGrid";
import type { IslandField, IslandFieldRecordView } from "./IslandField";
import {
    createIslandFieldRecordShape,
    getIslandFieldSurfaceBounds,
    islandFieldRecordKey,
    shouldGenerateIslandFieldRecord,
    type IslandFieldSurfaceBounds,
} from "./IslandFieldGenerator";

type MutableSnapshot = {
    -readonly [Key in keyof WorldLayerSnapshot]: WorldLayerSnapshot[Key];
};

const PREVIEW_ROOT = new Vector3();
const PREVIEW_BOUNDS: IslandFieldSurfaceBounds = { radiusX: 0, radiusZ: 0, top: 0, bottom: 0 };
export type IslandFieldPreviewVolume = {
    id: string;
    cellX: number;
    cellY: number;
    cellZ: number;
    centerX: number;
    centerY: number;
    centerZ: number;
    sizeX: number;
    sizeY: number;
    sizeZ: number;
};

const PREVIEW_VOLUME: IslandFieldPreviewVolume = {
    id: "",
    cellX: 0,
    cellY: 0,
    cellZ: 0,
    centerX: 0,
    centerY: 0,
    centerZ: 0,
    sizeX: 0,
    sizeY: 0,
    sizeZ: 0,
};
/** Страховка от гигантских AABB: превью-скан не длиннее этого числа клеток. */
const PREVIEW_MAX_CELL_VISITS = 250_000;

const resolvePreviewScanPadding = (source: IslandField) => {
    const generation = source.config.generation;
    const shape = source.config.shape;
    const typeRadiusScale = generation.island_type === "plateau"
        ? 1.16
        : generation.island_type === "spire" ? 0.88 : 1;
    const typeReliefScale = generation.island_type === "plateau"
        ? 0.58
        : generation.island_type === "spire" ? 0.82 : 1;
    const typeDepthScale = generation.island_type === "plateau"
        ? 0.72
        : generation.island_type === "spire" ? 1.65 : 1;
    const smoothness = Math.max(0, Math.min(1, shape.boundary_smoothness));
    const lowFrequency = 1 - smoothness * 0.28;
    const highFrequency = 1 - smoothness * 0.92;
    const maximumIrregularity = Math.abs(shape.boundary_irregularity) * 1.3;
    const boundaryMaximum = Math.max(
        0.55,
        1 + maximumIrregularity * (lowFrequency + 0.42 * highFrequency),
    );
    // createIslandFieldRecordShape uses aspect 0.72..1.28. This hypotenuse
    // conservatively contains the rotated local XZ rectangle at any angle.
    const aspectMinimum = 0.72;
    const rotatedAspectMaximum = Math.sqrt(
        aspectMinimum * aspectMinimum + 1 / (aspectMinimum * aspectMinimum),
    );
    const horizontal = shape.radius_max_cells
        * typeRadiusScale
        * boundaryMaximum
        * rotatedAspectMaximum
        + generation.horizontal_jitter_cells;
    const topReliefMaximum = shape.top_relief_cells * typeReliefScale * 1.28;
    const coreDepthMaximum = shape.core_depth_cells * typeDepthScale * 1.28;
    const top = topReliefMaximum * 1.14 + generation.vertical_jitter_cells;
    const bottom = topReliefMaximum * 0.14
        + shape.edge_depth_cells
        + coreDepthMaximum * (generation.island_type === "spire" ? 1.45 : 1)
        + generation.vertical_jitter_cells;
    return { horizontal, top, bottom };
};

/**
 * Детерминированное превью островов для карты: перечисляет острова hash-
 * генератора в мировом AABB БЕЗ residency и record-жизненного цикла. Те же
 * generation-функции, что у production, но authored-root намеренно не следует
 * за WORLD_SCROLL. Скан идёт сразу по spacing-кратным клеткам.
 */
export function forEachIslandFieldPreviewVolume(
    source: IslandField,
    minX: number,
    minY: number,
    minZ: number,
    maxX: number,
    maxY: number,
    maxZ: number,
    visitor: (volume: Readonly<IslandFieldPreviewVolume>) => boolean,
) {
    if (
        ![minX, minY, minZ, maxX, maxY, maxZ].every(Number.isFinite)
        || maxX < minX
        || maxY < minY
        || maxZ < minZ
    ) return;
    const config = source.config;
    const cellSize = source.getCellSize();
    if (!(cellSize > 0) || !Number.isFinite(cellSize)) return;
    const root = source.getAuthoredWorldRootPosition(PREVIEW_ROOT);
    if (![root.x, root.y, root.z].every(Number.isFinite)) return;
    const generation = config.generation;
    const spacing = Math.max(1, Math.round(generation.spacing_cells));
    const padding = resolvePreviewScanPadding(source);
    const alignedStart = (value: number) => Math.ceil(value / spacing) * spacing;
    const minCellX = alignedStart(Math.floor((minX - root.x) / cellSize - padding.horizontal));
    const maxCellX = Math.ceil((maxX - root.x) / cellSize + padding.horizontal);
    const minCellY = alignedStart(Math.max(
        generation.min_cell_y,
        Math.floor((minY - root.y) / cellSize - padding.top),
    ));
    const maxCellY = Math.min(
        generation.max_cell_y,
        Math.ceil((maxY - root.y) / cellSize + padding.bottom),
    );
    const minCellZ = alignedStart(Math.floor((minZ - root.z) / cellSize - padding.horizontal));
    const maxCellZ = Math.ceil((maxZ - root.z) / cellSize + padding.horizontal);
    let visits = 0;
    for (let cellY = minCellY; cellY <= maxCellY; cellY += spacing) {
        for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ += spacing) {
            for (let cellX = minCellX; cellX <= maxCellX; cellX += spacing) {
                if (++visits > PREVIEW_MAX_CELL_VISITS) return;
                if (!shouldGenerateIslandFieldRecord(cellX, cellY, cellZ, config)) continue;
                const shape = createIslandFieldRecordShape(cellX, cellY, cellZ, config);
                getIslandFieldSurfaceBounds(shape, cellSize, PREVIEW_BOUNDS);
                const cos = Math.abs(Math.cos(shape.rotation));
                const sin = Math.abs(Math.sin(shape.rotation));
                const halfWorldX = cos * PREVIEW_BOUNDS.radiusX + sin * PREVIEW_BOUNDS.radiusZ;
                const halfWorldZ = sin * PREVIEW_BOUNDS.radiusX + cos * PREVIEW_BOUNDS.radiusZ;
                PREVIEW_VOLUME.id = islandFieldRecordKey(cellX, cellY, cellZ);
                PREVIEW_VOLUME.cellX = cellX;
                PREVIEW_VOLUME.cellY = cellY;
                PREVIEW_VOLUME.cellZ = cellZ;
                PREVIEW_VOLUME.centerX = root.x + (cellX + shape.offsetXCells) * cellSize;
                PREVIEW_VOLUME.centerY = root.y + (cellY + shape.offsetYCells) * cellSize
                    + (PREVIEW_BOUNDS.top + PREVIEW_BOUNDS.bottom) * 0.5;
                PREVIEW_VOLUME.centerZ = root.z + (cellZ + shape.offsetZCells) * cellSize;
                PREVIEW_VOLUME.sizeX = halfWorldX * 2;
                PREVIEW_VOLUME.sizeY = Math.max(0.001, PREVIEW_BOUNDS.top - PREVIEW_BOUNDS.bottom);
                PREVIEW_VOLUME.sizeZ = halfWorldZ * 2;
                const halfY = PREVIEW_VOLUME.sizeY * 0.5;
                if (
                    PREVIEW_VOLUME.centerX + halfWorldX < minX
                    || PREVIEW_VOLUME.centerX - halfWorldX > maxX
                    || PREVIEW_VOLUME.centerY + halfY < minY
                    || PREVIEW_VOLUME.centerY - halfY > maxY
                    || PREVIEW_VOLUME.centerZ + halfWorldZ < minZ
                    || PREVIEW_VOLUME.centerZ - halfWorldZ > maxZ
                ) continue;
                if (!visitor(PREVIEW_VOLUME)) return;
            }
        }
    }
}

type MutableRecordSnapshot = {
    -readonly [Key in keyof WorldLayerRecordSnapshot]: WorldLayerRecordSnapshot[Key];
};

const TIER_BY_RESIDENCY: Record<WorldVolumeResidencyTier, WorldLayerTier> = {
    near: "near",
    mid: "mid",
    far: "far",
    preload: "preload",
    outside: "none",
};

const setVec3 = (target: { x: number; y: number; z: number }, x: number, y: number, z: number) => {
    target.x = x;
    target.y = y;
    target.z = z;
};

/**
 * Record-присутствие острова бинарно: retained запись резидентна независимо от
 * визуального renderFade — fade стартует только в camera-frustum и остаётся
 * appearance-деталью (её публикуют prepared/frustumVisible/submitted). Иначе
 * карта не видела бы острова, пока игровая камера на них не посмотрит.
 * Retiring возможен только на world-edge unload.
 */
const resolveRecordPhase = (record: IslandFieldRecordView): WorldLayerPresencePhase => {
    if (record.retained) return "resident";
    if (record.renderFade > 0.001) return "retiring";
    return "hidden";
};

/**
 * Read-only WorldLayerSnapshot-провайдер IslandField. Pull-модель: снимок
 * обновляется in-place при чтении, отдельный per-frame sync не нужен. Config,
 * records и lifecycle остаются у IslandField; второй chunk-runtime не создаётся.
 */
export class IslandFieldWorldLayerAdapter implements WorldLayerSnapshotProvider {
    private readonly _rootWorld = new Vector3();
    private readonly _bounds: IslandFieldSurfaceBounds = { radiusX: 0, radiusZ: 0, top: 0, bottom: 0 };
    private readonly _budget = { steadyRecords: 0, transitionRecords: 0, residentInstances: 0 };
    private readonly _nearWindow = { xz: 1, y: 1 };
    private readonly _midWindow = { xz: 1, y: 1 };
    private readonly _farWindow = { xz: 1, y: 1 };
    private readonly _preloadWindow = { xz: 1, y: 1 };
    private _cellSize = 1;

    private readonly _recordScratch: WorldLayerRecordSnapshot = {
        key: "",
        topologyRevision: 0,
        cellX: 0,
        cellY: 0,
        cellZ: 0,
        centerX: 0,
        centerY: 0,
        centerZ: 0,
        halfX: 0,
        halfY: 0,
        halfZ: 0,
        tier: "none",
        phase: "hidden",
        presenceLinear: 0,
        presenceRender: 0,
        lodProgress: 0,
        prepared: false,
        frustumVisible: false,
        submitted: false,
        population: 0,
        releaseReason: null,
    };

    private readonly _snapshot: WorldLayerSnapshot = {
        schemaVersion: WORLD_LAYER_SNAPSHOT_SCHEMA_VERSION,
        ownerId: "island_field",
        layerId: "islands",
        spatialType: "volume_3d",
        runtimeKind: "retained_records",
        presenceMode: "record_presence",
        enabled: false,
        available: false,
        unavailableReason: "IslandField is disabled",
        topologyRevision: 0,
        origin: { x: 0, y: 0, z: 0 },
        layoutToWorldOffset: { x: 0, y: 0, z: 0 },
        presenceAuthorityOwnerId: null,
        metersPerWorldUnit: null,
        cellSize: { x: 1, y: 1, z: 1 },
        // Residency-адрес выбирает Production Focus (Hero), а не камера; камера
        // остаётся только зависимостью frustum/visibility.
        focusSource: "hero",
        focusWorld: { x: 0, y: 0, z: 0 },
        focusCell: { x: 0, y: 0, z: 0 },
        windows: {
            near: this._nearWindow,
            mid: this._midWindow,
            far: this._farWindow,
            preload: this._preloadWindow,
        },
        counts: {
            plannedRecords: 0,
            retainedRecords: 0,
            preparedRecords: 0,
            submittedRecords: 0,
            frustumVisibleRecords: 0,
            enteringRecords: 0,
            retiringRecords: 0,
            transitionRecords: 0,
            requestedInstances: 0,
            candidateInstances: 0,
            acceptedInstances: 0,
            residentInstances: 0,
            submittedInstances: 0,
            forcedReleaseRecords: 0,
        },
        budget: this._budget,
    };

    constructor(
        private readonly _source: IslandField,
        private readonly _worldField: WorldVolumeGridWorldField,
    ) {}

    private _sync() {
        const source = this._source;
        const worldField = this._worldField;
        const snapshot = this._snapshot as MutableSnapshot;
        const metrics = source.metrics;
        const residency = source.config.residency;
        this._cellSize = source.getCellSize();
        source.getWorldRootPosition(this._rootWorld);

        snapshot.enabled = source.config.enabled === true;
        snapshot.available = snapshot.enabled;
        snapshot.unavailableReason = snapshot.enabled ? "" : "IslandField is disabled";
        snapshot.topologyRevision = metrics.residencyRevision;
        setVec3(snapshot.origin, worldField.origin.x, worldField.origin.y, worldField.origin.z);
        // Identity живёт в layout field; root уже содержит канонический сдвиг.
        setVec3(
            snapshot.layoutToWorldOffset,
            this._rootWorld.x - worldField.origin.x,
            0,
            this._rootWorld.z - worldField.origin.z,
        );
        setVec3(snapshot.cellSize!, this._cellSize, this._cellSize, this._cellSize);
        setVec3(snapshot.focusCell!, metrics.focusCellX, metrics.focusCellY, metrics.focusCellZ);
        setVec3(
            snapshot.focusWorld!,
            this._rootWorld.x + metrics.focusCellX * this._cellSize,
            this._rootWorld.y + metrics.focusCellY * this._cellSize,
            this._rootWorld.z + metrics.focusCellZ * this._cellSize,
        );
        this._nearWindow.xz = this._nearWindow.y = residency.near_window;
        this._midWindow.xz = this._midWindow.y = residency.mid_window;
        this._farWindow.xz = this._farWindow.y = residency.far_window;
        this._preloadWindow.xz = this._preloadWindow.y = residency.preload_window;

        const counts = snapshot.counts;
        // Sparse hash-набор не имеет отдельного planned-набора до budget:
        // deterministic generation и есть план, поэтому planned == retained.
        counts.plannedRecords = metrics.residentRecords;
        counts.retainedRecords = metrics.residentRecords;
        counts.preparedRecords = metrics.meshCount;
        counts.submittedRecords = metrics.visibleMeshes;
        counts.frustumVisibleRecords = metrics.visibleMeshes;
        counts.enteringRecords = metrics.transitioningRecords;
        counts.retiringRecords = metrics.retiringRecords;
        counts.transitionRecords = metrics.transitioningRecords + metrics.retiringRecords;
        counts.requestedInstances = metrics.residentRecords;
        counts.candidateInstances = metrics.candidateCellsScanned;
        counts.acceptedInstances = metrics.residentRecords;
        counts.residentInstances = metrics.residentRecords;
        counts.submittedInstances = metrics.visibleMeshes;
        counts.forcedReleaseRecords = 0;
        // Transient ceiling владельца равен 2×max_records.
        this._budget.steadyRecords = residency.max_records;
        this._budget.transitionRecords = residency.max_records;
        this._budget.residentInstances = residency.max_records;
    }

    getWorldLayerSnapshot() {
        this._sync();
        return this._snapshot;
    }

    forEachWorldLayerRecord(visit: WorldLayerRecordVisitor) {
        this._sync();
        const scratch = this._recordScratch as MutableRecordSnapshot;
        const cellSize = this._cellSize;
        const root = this._rootWorld;
        const topologyRevision = this._snapshot.topologyRevision;
        this._source.forEachRecord((record) => {
            getIslandFieldSurfaceBounds(record.shape, cellSize, this._bounds);
            scratch.key = record.key;
            scratch.topologyRevision = topologyRevision;
            scratch.cellX = record.cellX;
            scratch.cellY = record.cellY;
            scratch.cellZ = record.cellZ;
            scratch.centerX = root.x + record.localX;
            scratch.centerY = root.y + record.localY + (this._bounds.top + this._bounds.bottom) * 0.5;
            scratch.centerZ = root.z + record.localZ;
            scratch.halfX = this._bounds.radiusX;
            scratch.halfY = Math.max(0.001, (this._bounds.top - this._bounds.bottom) * 0.5);
            scratch.halfZ = this._bounds.radiusZ;
            scratch.tier = TIER_BY_RESIDENCY[record.tier];
            scratch.phase = resolveRecordPhase(record);
            scratch.presenceLinear = record.renderFade;
            // Map-прокси масштабируются presenceRender: retained запись видна
            // полностью, визуальный fade остаётся производственной деталью.
            scratch.presenceRender = record.retained ? 1 : record.renderFade;
            scratch.lodProgress = record.lodProgress;
            scratch.prepared = record.hasMesh;
            scratch.frustumVisible = record.frustumVisible;
            scratch.submitted = record.visible;
            scratch.population = 1;
            scratch.releaseReason = null;
            visit(scratch);
        });
    }
}
