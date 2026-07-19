import {
    WORLD_LAYER_SNAPSHOT_SCHEMA_VERSION,
    type WorldLayerBudget,
    type WorldLayerFocusSource,
    type WorldLayerPresenceMode,
    type WorldLayerPresencePhase,
    type WorldLayerRecordSnapshot,
    type WorldLayerRecordVisitor,
    type WorldLayerRuntimeKind,
    type WorldLayerSnapshot,
    type WorldLayerSnapshotProvider,
    type WorldLayerSpatialType,
    type WorldLayerTier,
} from "../WorldField/WorldLayerSnapshot";

/**
 * Плоское write-представление агрегата. Оно создаётся один раз адаптером и
 * заполняется production owner-ом без временных Vec3/Window/Counts объектов.
 */
export type MorphWorldLayerAggregateState = {
    enabled: boolean;
    available: boolean;
    unavailableReason: string;
    topologyRevision: string | number;
    originX: number;
    originY: number;
    originZ: number;
    layoutToWorldOffsetX: number;
    layoutToWorldOffsetY: number;
    layoutToWorldOffsetZ: number;
    presenceAuthorityOwnerId: string | null;
    metersPerWorldUnit: number | null;
    cellSizeX: number;
    cellSizeY: number;
    cellSizeZ: number;
    focusSource: WorldLayerFocusSource | null;
    focusWorldX: number;
    focusWorldY: number;
    focusWorldZ: number;
    focusCellX: number;
    focusCellY: number;
    focusCellZ: number;
    nearWindowXZ: number | null;
    midWindowXZ: number | null;
    farWindowXZ: number | null;
    preloadWindowXZ: number | null;
    plannedRecords: number;
    retainedRecords: number;
    preparedRecords: number;
    submittedRecords: number;
    frustumVisibleRecords: number;
    enteringRecords: number;
    retiringRecords: number;
    transitionRecords: number;
    requestedInstances: number;
    candidateInstances: number;
    acceptedInstances: number;
    residentInstances: number;
    submittedInstances: number;
    forcedReleaseRecords: number;
    budget: WorldLayerBudget;
};

export type MorphWorldLayerRecordState = {
    key: string;
    topologyRevision: string | number;
    cellX: number;
    cellY: number;
    cellZ: number;
    centerX: number;
    centerY: number;
    centerZ: number;
    halfX: number;
    halfY: number;
    halfZ: number;
    tier: WorldLayerTier;
    phase: WorldLayerPresencePhase;
    presenceLinear: number;
    presenceRender: number;
    lodProgress: number;
    prepared: boolean;
    frustumVisible: boolean;
    submitted: boolean;
    population: number;
    releaseReason: WorldLayerRecordSnapshot["releaseReason"];
};

export type MorphWorldLayerAdapterSource = {
    writeAggregate(target: MorphWorldLayerAggregateState): void;
    forEachRecord?: (visit: (record: Readonly<MorphWorldLayerRecordState>) => void) => void;
};

export type MorphWorldLayerAdapterOptions = {
    ownerId: string;
    layerId: string;
    spatialType: WorldLayerSpatialType;
    runtimeKind: WorldLayerRuntimeKind;
    presenceMode: WorldLayerPresenceMode;
    source: MorphWorldLayerAdapterSource;
};

function createAggregateState(): MorphWorldLayerAggregateState {
    return {
        enabled: false,
        available: false,
        unavailableReason: "Runtime owner has not published a frame yet",
        topologyRevision: 0,
        originX: 0,
        originY: 0,
        originZ: 0,
        layoutToWorldOffsetX: 0,
        layoutToWorldOffsetY: 0,
        layoutToWorldOffsetZ: 0,
        presenceAuthorityOwnerId: null,
        metersPerWorldUnit: null,
        cellSizeX: 1,
        cellSizeY: 1,
        cellSizeZ: 1,
        focusSource: null,
        focusWorldX: 0,
        focusWorldY: 0,
        focusWorldZ: 0,
        focusCellX: 0,
        focusCellY: 0,
        focusCellZ: 0,
        nearWindowXZ: null,
        midWindowXZ: null,
        farWindowXZ: null,
        preloadWindowXZ: null,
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
        budget: null,
    };
}

function resetAggregateState(state: MorphWorldLayerAggregateState) {
    state.enabled = false;
    state.available = false;
    state.unavailableReason = "Runtime owner has not published a frame yet";
    state.topologyRevision = 0;
    state.originX = 0;
    state.originY = 0;
    state.originZ = 0;
    state.layoutToWorldOffsetX = 0;
    state.layoutToWorldOffsetY = 0;
    state.layoutToWorldOffsetZ = 0;
    state.presenceAuthorityOwnerId = null;
    state.metersPerWorldUnit = null;
    state.cellSizeX = 1;
    state.cellSizeY = 1;
    state.cellSizeZ = 1;
    state.focusSource = null;
    state.focusWorldX = 0;
    state.focusWorldY = 0;
    state.focusWorldZ = 0;
    state.focusCellX = 0;
    state.focusCellY = 0;
    state.focusCellZ = 0;
    state.nearWindowXZ = null;
    state.midWindowXZ = null;
    state.farWindowXZ = null;
    state.preloadWindowXZ = null;
    state.plannedRecords = 0;
    state.retainedRecords = 0;
    state.preparedRecords = 0;
    state.submittedRecords = 0;
    state.frustumVisibleRecords = 0;
    state.enteringRecords = 0;
    state.retiringRecords = 0;
    state.transitionRecords = 0;
    state.requestedInstances = 0;
    state.candidateInstances = 0;
    state.acceptedInstances = 0;
    state.residentInstances = 0;
    state.submittedInstances = 0;
    state.forcedReleaseRecords = 0;
    state.budget = null;
}

function createRecordState(): MorphWorldLayerRecordState {
    return {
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
        lodProgress: 1,
        prepared: false,
        frustumVisible: false,
        submitted: false,
        population: 0,
        releaseReason: null,
    };
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, Number(value) || 0));

/** Фаза существующего scatter fade; функция ничего не меняет в production lifecycle. */
export function resolveMorphScatterPresencePhase(
    presence: number,
    target: number,
    retained: boolean,
    epsilon = 0.001,
): WorldLayerPresencePhase {
    const current = clamp01(presence);
    const next = clamp01(target);
    const eps = Math.max(0.000001, Number(epsilon) || 0.001);
    if (current <= eps && next <= eps) return "hidden";
    if (!retained || next < current - eps) return "retiring";
    if (next > current + eps) return "entering";
    return "resident";
}

/**
 * Общий Morph-only adapter. Snapshot, window objects, counts и record view
 * сохраняют identity; source только переписывает числа из production state.
 */
export class MorphWorldLayerAdapter implements WorldLayerSnapshotProvider {
    private readonly _state = createAggregateState();
    private readonly _record = createRecordState();
    private readonly _nearWindow = { xz: 1, y: 1 };
    private readonly _midWindow = { xz: 1, y: 1 };
    private readonly _farWindow = { xz: 1, y: 1 };
    private readonly _preloadWindow = { xz: 1, y: 1 };
    private readonly _windows = {
        near: null as { xz: number; y: number } | null,
        mid: null as { xz: number; y: number } | null,
        far: null as { xz: number; y: number } | null,
        preload: null as { xz: number; y: number } | null,
    };
    private readonly _snapshot: WorldLayerSnapshot;
    private _recordVisitor: WorldLayerRecordVisitor | null = null;
    private readonly _acceptRecordState = (state: Readonly<MorphWorldLayerRecordState>) => {
        const target = this._record;
        target.key = state.key;
        target.topologyRevision = state.topologyRevision;
        target.cellX = state.cellX;
        target.cellY = state.cellY;
        target.cellZ = state.cellZ;
        target.centerX = state.centerX;
        target.centerY = state.centerY;
        target.centerZ = state.centerZ;
        target.halfX = state.halfX;
        target.halfY = state.halfY;
        target.halfZ = state.halfZ;
        target.tier = state.tier;
        target.phase = state.phase;
        target.presenceLinear = clamp01(state.presenceLinear);
        target.presenceRender = clamp01(state.presenceRender);
        target.lodProgress = clamp01(state.lodProgress);
        target.prepared = state.prepared;
        target.frustumVisible = state.frustumVisible;
        target.submitted = state.submitted;
        target.population = Math.max(0, Math.floor(state.population));
        target.releaseReason = state.releaseReason;
        this._recordVisitor?.(target);
    };

    constructor(private readonly _options: MorphWorldLayerAdapterOptions) {
        const counts = {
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
        };
        this._snapshot = {
            schemaVersion: WORLD_LAYER_SNAPSHOT_SCHEMA_VERSION,
            ownerId: _options.ownerId,
            layerId: _options.layerId,
            spatialType: _options.spatialType,
            runtimeKind: _options.runtimeKind,
            presenceMode: _options.presenceMode,
            enabled: false,
            available: false,
            unavailableReason: this._state.unavailableReason,
            topologyRevision: 0,
            origin: { x: 0, y: 0, z: 0 },
            layoutToWorldOffset: { x: 0, y: 0, z: 0 },
            presenceAuthorityOwnerId: null,
            metersPerWorldUnit: null,
            cellSize: { x: 1, y: 1, z: 1 },
            focusSource: null,
            focusWorld: { x: 0, y: 0, z: 0 },
            focusCell: { x: 0, y: 0, z: 0 },
            windows: this._windows,
            counts,
            budget: null,
        };
    }

    getWorldLayerSnapshot(): Readonly<WorldLayerSnapshot> {
        // Source может корректно завершиться раньше (owner ещё не обновлялся).
        // Сброс in-place не оставляет в таком кадре counts/windows прошлого состояния.
        resetAggregateState(this._state);
        this._options.source.writeAggregate(this._state);
        this._syncSnapshot();
        return this._snapshot;
    }

    forEachWorldLayerRecord(visit: WorldLayerRecordVisitor) {
        const forEachRecord = this._options.source.forEachRecord;
        if (!forEachRecord) return;
        this._recordVisitor = visit;
        try {
            forEachRecord(this._acceptRecordState);
        } finally {
            this._recordVisitor = null;
        }
    }

    private _syncSnapshot() {
        const state = this._state;
        const snapshot = this._snapshot as any;
        snapshot.enabled = state.enabled;
        snapshot.available = state.available;
        snapshot.unavailableReason = state.unavailableReason;
        snapshot.topologyRevision = state.topologyRevision;
        snapshot.presenceAuthorityOwnerId = state.presenceAuthorityOwnerId;
        snapshot.metersPerWorldUnit = state.metersPerWorldUnit;
        snapshot.focusSource = state.focusSource;
        snapshot.budget = state.budget;

        snapshot.origin.x = state.originX;
        snapshot.origin.y = state.originY;
        snapshot.origin.z = state.originZ;
        snapshot.layoutToWorldOffset.x = state.layoutToWorldOffsetX;
        snapshot.layoutToWorldOffset.y = state.layoutToWorldOffsetY;
        snapshot.layoutToWorldOffset.z = state.layoutToWorldOffsetZ;
        snapshot.cellSize.x = state.cellSizeX;
        snapshot.cellSize.y = state.cellSizeY;
        snapshot.cellSize.z = state.cellSizeZ;
        snapshot.focusWorld.x = state.focusWorldX;
        snapshot.focusWorld.y = state.focusWorldY;
        snapshot.focusWorld.z = state.focusWorldZ;
        snapshot.focusCell.x = state.focusCellX;
        snapshot.focusCell.y = state.focusCellY;
        snapshot.focusCell.z = state.focusCellZ;
        this._syncWindow("near", state.nearWindowXZ, this._nearWindow);
        this._syncWindow("mid", state.midWindowXZ, this._midWindow);
        this._syncWindow("far", state.farWindowXZ, this._farWindow);
        this._syncWindow("preload", state.preloadWindowXZ, this._preloadWindow);

        const counts = snapshot.counts;
        counts.plannedRecords = state.plannedRecords;
        counts.retainedRecords = state.retainedRecords;
        counts.preparedRecords = state.preparedRecords;
        counts.submittedRecords = state.submittedRecords;
        counts.frustumVisibleRecords = state.frustumVisibleRecords;
        counts.enteringRecords = state.enteringRecords;
        counts.retiringRecords = state.retiringRecords;
        counts.transitionRecords = state.transitionRecords;
        counts.requestedInstances = state.requestedInstances;
        counts.candidateInstances = state.candidateInstances;
        counts.acceptedInstances = state.acceptedInstances;
        counts.residentInstances = state.residentInstances;
        counts.submittedInstances = state.submittedInstances;
        counts.forcedReleaseRecords = state.forcedReleaseRecords;
    }

    private _syncWindow(
        key: "near" | "mid" | "far" | "preload",
        xz: number | null,
        target: { xz: number; y: number },
    ) {
        if (xz == null || xz < 1) {
            this._windows[key] = null;
            return;
        }
        target.xz = Math.max(1, Math.floor(xz));
        target.y = 1;
        this._windows[key] = target;
    }
}
