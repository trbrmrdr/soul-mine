import { Vector3 } from "three";

import type { IslandSurfaceContext } from "../IslandField/IslandFieldSurfaceContext";
import {
    WORLD_LAYER_SNAPSHOT_SCHEMA_VERSION,
    type WorldLayerRecordVisitor,
    type WorldLayerSnapshot,
    type WorldLayerSnapshotProvider,
} from "../WorldField/WorldLayerSnapshot";
import type { GrassCameraTileRenderer } from "./GrassCameraTileRenderer";
import type { IslandGrassRenderer } from "./IslandGrassRenderer";
import type { GrassWorldFieldPort } from "./GrassWorldContext";

type MutableSnapshot = {
    -readonly [Key in keyof WorldLayerSnapshot]: WorldLayerSnapshot[Key];
};

const createCounts = () => ({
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
});

const setVec3 = (target: { x: number; y: number; z: number }, x: number, y: number, z: number) => {
    target.x = x;
    target.y = y;
    target.z = z;
};

export type GrassGroundLayerSync = {
    enabled: boolean;
    available: boolean;
    worldField: GrassWorldFieldPort;
    renderer: GrassCameraTileRenderer | null;
    chunkWorld: number;
    windowTiles: number;
    nearTiles: number;
    midTiles: number;
    focusFieldX: number;
    focusFieldZ: number;
    requestedInstances: number;
    candidateInstances: number;
    maxInstances: number;
};

/** Production read-model плоских Grass tiles; config и lifecycle остаются у Grass. */
export class GrassGroundWorldLayerAdapter implements WorldLayerSnapshotProvider {
    private _renderer: GrassCameraTileRenderer | null = null;
    private readonly _budget = { steadyRecords: 0, transitionRecords: 0, residentInstances: 0 };
    private readonly _nearWindow = { xz: 1, y: 1 };
    private readonly _midWindow = { xz: 1, y: 1 };
    private readonly _farWindow = { xz: 1, y: 1 };
    private readonly _snapshot: WorldLayerSnapshot = {
        schemaVersion: WORLD_LAYER_SNAPSHOT_SCHEMA_VERSION,
        ownerId: "grass",
        layerId: "ground_tiles",
        spatialType: "surface_shell",
        runtimeKind: "retained_records",
        presenceMode: "record_presence",
        enabled: false,
        available: false,
        unavailableReason: "Camera tile renderer has not published a frame yet",
        topologyRevision: 0,
        origin: { x: 0, y: 0, z: 0 },
        layoutToWorldOffset: { x: 0, y: 0, z: 0 },
        presenceAuthorityOwnerId: null,
        metersPerWorldUnit: null,
        cellSize: { x: 1, y: 1, z: 1 },
        focusSource: "hero",
        focusWorld: { x: 0, y: 0, z: 0 },
        focusCell: { x: 0, y: 0, z: 0 },
        windows: {
            near: this._nearWindow,
            mid: this._midWindow,
            far: this._farWindow,
            preload: null,
        },
        counts: createCounts(),
        budget: this._budget,
    };

    sync(input: GrassGroundLayerSync) {
        this._renderer = input.renderer;
        const snapshot = this._snapshot as MutableSnapshot;
        const shift = input.worldField.getDataFieldShiftWorld(1);
        const chunkWorld = Math.max(0.0001, Number(input.chunkWorld) || 1);
        const wrapDeltaX = input.renderer?.worldLayerState.wrapDeltaX ?? 0;
        const wrapDeltaZ = input.renderer?.worldLayerState.wrapDeltaZ ?? 0;
        const focusFieldX = input.renderer?.worldLayerState.unwrappedFieldCenterX
            ?? input.focusFieldX;
        const focusFieldZ = input.renderer?.worldLayerState.unwrappedFieldCenterZ
            ?? input.focusFieldZ;
        snapshot.enabled = input.enabled;
        snapshot.available = input.available && input.renderer != null;
        snapshot.unavailableReason = snapshot.available
            ? ""
            : "Grass is using the legacy full-window renderer";
        snapshot.topologyRevision = input.renderer?.worldLayerState.topologyRevision ?? 0;
        setVec3(snapshot.origin, input.worldField.origin.x, input.worldField.origin.y, input.worldField.origin.z);
        // Canonical mapping: identity живёт в unwrapped field, а offset
        // возвращает её в текущий wrapped world domain.
        setVec3(
            snapshot.layoutToWorldOffset,
            shift.x - wrapDeltaX,
            shift.y,
            shift.z - wrapDeltaZ,
        );
        setVec3(snapshot.cellSize!, chunkWorld, 1, chunkWorld);
        setVec3(
            snapshot.focusWorld!,
            input.worldField.origin.x + focusFieldX + shift.x - wrapDeltaX,
            input.worldField.origin.y,
            input.worldField.origin.z + focusFieldZ + shift.z - wrapDeltaZ,
        );
        setVec3(
            snapshot.focusCell!,
            Math.round(focusFieldX / chunkWorld),
            0,
            Math.round(focusFieldZ / chunkWorld),
        );
        this._nearWindow.xz = Math.max(1, Math.floor(input.nearTiles));
        this._midWindow.xz = Math.max(this._nearWindow.xz, Math.floor(input.midTiles));
        this._farWindow.xz = Math.max(this._midWindow.xz, Math.floor(input.windowTiles));

        const counts = snapshot.counts;
        const renderer = input.renderer;
        counts.plannedRecords = Math.max(0, Math.floor(input.windowTiles)) ** 2;
        counts.retainedRecords = renderer?.worldLayerState.retainedRecordCount ?? 0;
        counts.preparedRecords = counts.retainedRecords;
        counts.submittedRecords = renderer?.monitors.visible_tiles ?? 0;
        counts.frustumVisibleRecords = counts.submittedRecords;
        counts.enteringRecords = renderer?.worldLayerState.enteringRecords ?? 0;
        counts.retiringRecords = renderer?.worldLayerState.retiringRecords ?? 0;
        counts.transitionRecords = counts.enteringRecords + counts.retiringRecords;
        counts.requestedInstances = Math.max(0, Math.floor(input.requestedInstances));
        counts.candidateInstances = renderer?.worldLayerState.candidateInstances
            ?? Math.max(0, Math.floor(input.candidateInstances));
        counts.acceptedInstances = renderer?.worldLayerState.acceptedInstances ?? 0;
        counts.residentInstances = renderer?.worldLayerState.residentInstances ?? 0;
        counts.submittedInstances = renderer?.monitors.visible_instances ?? 0;
        counts.forcedReleaseRecords = renderer?.worldLayerState.forcedReleaseRecords ?? 0;
        this._budget.steadyRecords = counts.plannedRecords;
        this._budget.transitionRecords = renderer?.worldLayerState.transitionRecordCap ?? 0;
        this._budget.residentInstances = Math.max(0, Math.floor(input.maxInstances));
    }

    getWorldLayerSnapshot() {
        return this._snapshot;
    }

    forEachWorldLayerRecord(visit: WorldLayerRecordVisitor) {
        this._renderer?.forEachWorldLayerRecord(visit);
    }
}

export type GrassIslandLayerSync = {
    enabled: boolean;
    worldField: GrassWorldFieldPort;
    islandField: IslandSurfaceContext | null;
    renderer: IslandGrassRenderer | null;
    maxInstances: number;
};

/** Grass scatter на островах; identity и presence строго принадлежат IslandField. */
export class GrassIslandWorldLayerAdapter implements WorldLayerSnapshotProvider {
    private _renderer: IslandGrassRenderer | null = null;
    private readonly _budget = { steadyRecords: 0, transitionRecords: 0, residentInstances: 0 };
    private readonly _nearWindow = { xz: 1, y: 1 };
    private readonly _midWindow = { xz: 1, y: 1 };
    private readonly _farWindow = { xz: 1, y: 1 };
    private readonly _preloadWindow = { xz: 1, y: 1 };
    private readonly _rootWorld = new Vector3();
    private readonly _snapshot: WorldLayerSnapshot = {
        schemaVersion: WORLD_LAYER_SNAPSHOT_SCHEMA_VERSION,
        ownerId: "grass",
        layerId: "island_surface",
        spatialType: "surface_shell",
        runtimeKind: "retained_records",
        presenceMode: "record_presence",
        enabled: false,
        available: false,
        unavailableReason: "Island Grass has not published a frame yet",
        topologyRevision: 0,
        origin: { x: 0, y: 0, z: 0 },
        layoutToWorldOffset: { x: 0, y: 0, z: 0 },
        presenceAuthorityOwnerId: "island_field",
        metersPerWorldUnit: null,
        cellSize: { x: 1, y: 1, z: 1 },
        // Residency-адрес принадлежит IslandField и является canonical
        // ProductionFocus (Hero); камера у острова — только frustum/visibility.
        focusSource: "hero",
        focusWorld: { x: 0, y: 0, z: 0 },
        focusCell: { x: 0, y: 0, z: 0 },
        windows: {
            near: this._nearWindow,
            mid: this._midWindow,
            far: this._farWindow,
            preload: this._preloadWindow,
        },
        counts: createCounts(),
        budget: this._budget,
    };

    sync(input: GrassIslandLayerSync) {
        this._renderer = input.renderer;
        const snapshot = this._snapshot as MutableSnapshot;
        const islandField = input.islandField;
        const shift = input.worldField.getFieldShiftWorld(1);
        snapshot.enabled = input.enabled;
        snapshot.available = input.enabled && islandField != null && input.renderer != null;
        snapshot.unavailableReason = snapshot.available ? "" : "IslandField or Island Grass is disabled";
        snapshot.topologyRevision = islandField?.metrics.residencyRevision ?? 0;
        setVec3(snapshot.origin, input.worldField.origin.x, input.worldField.origin.y, input.worldField.origin.z);
        setVec3(snapshot.layoutToWorldOffset, shift.x, shift.y, shift.z);
        const cellSize = islandField?.getCellSize() ?? 1;
        setVec3(snapshot.cellSize!, cellSize, cellSize, cellSize);
        const metrics = islandField?.metrics;
        setVec3(snapshot.focusCell!, metrics?.focusCellX ?? 0, metrics?.focusCellY ?? 0, metrics?.focusCellZ ?? 0);
        if (islandField) islandField.getWorldRootPosition(this._rootWorld);
        else this._rootWorld.copy(input.worldField.origin);
        setVec3(
            snapshot.focusWorld!,
            this._rootWorld.x + (metrics?.focusCellX ?? 0) * cellSize,
            this._rootWorld.y + (metrics?.focusCellY ?? 0) * cellSize,
            this._rootWorld.z + (metrics?.focusCellZ ?? 0) * cellSize,
        );
        const residency = islandField?.config.residency;
        this._nearWindow.xz = this._nearWindow.y = residency?.near_window ?? 1;
        this._midWindow.xz = this._midWindow.y = residency?.mid_window ?? 1;
        this._farWindow.xz = this._farWindow.y = residency?.far_window ?? 1;
        this._preloadWindow.xz = this._preloadWindow.y = residency?.preload_window ?? 1;

        const counts = snapshot.counts;
        const renderer = input.renderer;
        counts.plannedRecords = metrics?.residentRecords ?? 0;
        counts.retainedRecords = renderer?.worldLayerState.retainedRecordCount ?? 0;
        counts.preparedRecords = counts.retainedRecords;
        counts.submittedRecords = renderer?.monitors.visible_records ?? 0;
        counts.frustumVisibleRecords = counts.submittedRecords;
        counts.enteringRecords = renderer?.worldLayerState.enteringRecords ?? 0;
        counts.retiringRecords = renderer?.worldLayerState.retiringRecords ?? 0;
        counts.transitionRecords = counts.enteringRecords + counts.retiringRecords;
        counts.requestedInstances = renderer?.monitors.requested_instances ?? 0;
        counts.candidateInstances = counts.requestedInstances;
        counts.acceptedInstances = renderer?.monitors.instances ?? 0;
        counts.residentInstances = renderer?.monitors.resident_instances ?? 0;
        counts.submittedInstances = renderer?.monitors.visible_instances ?? 0;
        counts.forcedReleaseRecords = 0;
        this._budget.steadyRecords = residency?.max_records ?? 0;
        this._budget.transitionRecords = 0;
        this._budget.residentInstances = Math.max(0, Math.floor(input.maxInstances));
    }

    getWorldLayerSnapshot() {
        return this._snapshot;
    }

    forEachWorldLayerRecord(visit: WorldLayerRecordVisitor) {
        this._renderer?.forEachWorldLayerRecord(visit);
    }
}
