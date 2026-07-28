import { getChunkPresencePhase } from "../WorldField/ChunkPresenceLifecycle";
import type { ChunkPresenceState } from "../WorldField/ChunkPresenceLifecycle";
import { countWorldLayerWindowCells, WORLD_LAYER_SNAPSHOT_SCHEMA_VERSION } from "../WorldField/WorldLayerSnapshot";
import type {
    WorldLayerCounts,
    WorldLayerFocusSource,
    WorldLayerPresencePhase,
    WorldLayerRecordSnapshot,
    WorldLayerRecordVisitor,
    WorldLayerSnapshot,
    WorldLayerSnapshotProvider,
    WorldLayerVec3,
    WorldLayerWindow,
} from "../WorldField/WorldLayerSnapshot";
import { applyTreeFadeCurve } from "./TreeFadeMath";
import type { TreeFadeCurve } from "./WorldVisualLabConfig";

// Read-only WorldLayerSnapshot-проекция деревьев World Visual Lab.
//
// Adapter не владеет config/apply/save и ничего не пишет в production state:
// TreeChunkLodRenderer и IslandTreeRenderer остаются единственными носителями
// retained records, а WorldVisualLab - единственным owner config.trees.
// Наземный слой публикует record lifecycle как presence; retained map-proxy
// остаётся логическим, а per-entry edge/asset presence живёт в dense debug datum.
// Island-слой не создаёт второй lifecycle - его presence authority является IslandField.
//
// WorldVisualLab вызывает ground.sync(...)/island.sync(...) один раз за кадр
// после update своих renderer-ов и публично отдаёт providers. Регистрацию в
// scene-level registry по-прежнему выполняет только integration owner.

export const TREE_WORLD_LAYER_OWNER_ID = "world_visual_lab_trees";
export const TREE_GROUND_WORLD_LAYER_ID = "ground";
export const TREE_ISLAND_WORLD_LAYER_ID = "island_surface";
/** Остров владеет lifecycle island-деревьев; adapter только читает его records. */
export const TREE_ISLAND_PRESENCE_AUTHORITY_OWNER_ID = "island_field";

/** Узкий read-only срез config.trees; настоящий config владельца ему соответствует структурно. */
export type TreeWorldLayerConfigView = {
    readonly enabled: boolean;
    readonly chunk_lod_enabled: boolean;
    readonly count: number;
    readonly near_chunks: number;
    readonly mid_chunks: number;
    readonly far_chunks: number;
    readonly preload_chunks: number;
    readonly fade_curve: TreeFadeCurve;
    readonly island_surface: {
        readonly enabled: boolean;
        readonly max_instances: number;
    };
};

export type TreeGroundEntrySource = {
    /** null = asset вида ещё не готов для этой identity. */
    readonly model: unknown;
    readonly full: { readonly visible: boolean } | null;
    readonly retiringFull: { readonly visible: boolean } | null;
};

export type TreeGroundRecordSource = {
    readonly sourceKey: string;
    readonly chunkX: number;
    readonly chunkZ: number;
    readonly centerX: number;
    readonly centerZ: number;
    readonly size: number;
    readonly revision: number;
    readonly band: "near" | "mid" | "far" | "preload";
    /** Линейная release-grace фаза записи 0..1 (advanceFade без curve). */
    readonly fade: number;
    readonly targetFade: number;
    /** Независимый LOD crossfade 0..1. */
    readonly detailFade: number;
    readonly retained: boolean;
    /** Record-frustum гейт submitted (optimizationCamera); отсутствие поля = видим. */
    readonly frustumVisible?: boolean;
    readonly entries: ReadonlyArray<TreeGroundEntrySource>;
    readonly proxy: { readonly visible: boolean } | null;
};

/** Реализуется TreeChunkLodRenderer; добавляет только read-only доступ. */
export interface TreeGroundLayerSource {
    /** Planned cells текущего окна до density/budget-отбора. */
    plannedCellCount: number;
    /** Cumulative счётчик немедленных освобождений (owner Off / topology / dispose). */
    forcedReleaseRecords: number;
    getTopologyRevision(): string | number;
    forEachRetainedRecord(visitor: (record: TreeGroundRecordSource) => void): void;
}

/**
 * Слепок presence одного island-record, заполняемый IslandTreeRenderer из
 * production records IslandField в момент его собственного update.
 */
export type TreeIslandRecordPresence = {
    renderFade: number;
    lodProgress: number;
    frustumVisible: boolean;
    visible: boolean;
    retained: boolean;
    cellX: number;
    cellY: number;
    cellZ: number;
    centerX: number;
    centerY: number;
    centerZ: number;
    halfX: number;
    halfY: number;
    halfZ: number;
    submittedClones: number;
    waitingAssets: number;
};

export type TreeIslandRecordSource = {
    readonly key: string;
    readonly band: "near" | "mid" | "far";
    readonly allocation: number;
    readonly entries: ReadonlyArray<unknown>;
    readonly presence: Readonly<TreeIslandRecordPresence>;
};

/** Реализуется IslandTreeRenderer; добавляет только read-only доступ. */
export interface TreeIslandLayerSource {
    /** Island records near/mid/far c mesh до tree-allocation. */
    plannedRecordCount: number;
    requestedInstanceCount: number;
    grantedInstanceCount: number;
    forcedReleaseRecords: number;
    forEachRecordSource(visitor: (record: TreeIslandRecordSource) => void): void;
}

export type TreeGroundLayerSyncInput = {
    source: TreeGroundLayerSource;
    trees: TreeWorldLayerConfigView;
    /** Канонический scale Visual World; не asset calibration деревьев. */
    metersPerWorldUnit: number;
    chunkSize: number;
    origin: WorldLayerVec3;
    layoutToWorldOffset: WorldLayerVec3;
    focusSource: WorldLayerFocusSource;
    focusCellX: number;
    focusCellZ: number;
    focusWorld: WorldLayerVec3 | null;
    activeSpeciesCount: number;
};

export type TreeIslandLayerSyncInput = {
    source: TreeIslandLayerSource;
    trees: TreeWorldLayerConfigView;
    /** Канонический scale Visual World; не asset calibration деревьев. */
    metersPerWorldUnit: number;
    /** islandField != null && islandField.config.enabled. */
    islandActive: boolean;
    cellSize: number;
    origin: WorldLayerVec3;
    layoutToWorldOffset: WorldLayerVec3;
    /** Revision авторитетной island-топологии; меняется не каждый кадр. */
    topologyRevision: string | number;
};

type MutableWorldLayerSnapshot = {
    -readonly [K in keyof WorldLayerSnapshot]: WorldLayerSnapshot[K];
};

type MutableWorldLayerRecordSnapshot = {
    -readonly [K in keyof WorldLayerRecordSnapshot]: WorldLayerRecordSnapshot[K];
};

function createEmptyCounts(): WorldLayerCounts {
    return {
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
}

function resetCounts(counts: WorldLayerCounts) {
    counts.plannedRecords = 0;
    counts.retainedRecords = 0;
    counts.preparedRecords = 0;
    counts.submittedRecords = 0;
    counts.frustumVisibleRecords = 0;
    counts.enteringRecords = 0;
    counts.retiringRecords = 0;
    counts.transitionRecords = 0;
    counts.requestedInstances = 0;
    counts.candidateInstances = 0;
    counts.acceptedInstances = 0;
    counts.residentInstances = 0;
    counts.submittedInstances = 0;
    counts.forcedReleaseRecords = 0;
}

function createEmptyRecordSnapshot(): MutableWorldLayerRecordSnapshot {
    return {
        key: "",
        topologyRevision: "",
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
}

function copyVec3(target: WorldLayerVec3, source: WorldLayerVec3) {
    target.x = source.x;
    target.y = source.y;
    target.z = source.z;
}

/**
 * Read-only проекция наземного tree-слоя (surface_shell / retained_records).
 * Snapshot и record view создаются один раз и переиспользуются in-place.
 */
export class TreeGroundWorldLayerProvider implements WorldLayerSnapshotProvider {
    private readonly _counts = createEmptyCounts();
    private readonly _origin: WorldLayerVec3 = { x: 0, y: 0, z: 0 };
    private readonly _offset: WorldLayerVec3 = { x: 0, y: 0, z: 0 };
    private readonly _cellSize: WorldLayerVec3 = { x: 1, y: 1, z: 1 };
    private readonly _focusWorld: WorldLayerVec3 = { x: 0, y: 0, z: 0 };
    private readonly _focusCell = { x: 0, y: 0, z: 0 };
    private readonly _windows = {
        near: { xz: 3, y: 1 } as WorldLayerWindow,
        mid: { xz: 5, y: 1 } as WorldLayerWindow,
        far: { xz: 7, y: 1 } as WorldLayerWindow,
        preload: { xz: 9, y: 1 } as WorldLayerWindow,
    };
    private readonly _budget = { steadyRecords: 0, transitionRecords: 0, residentInstances: 0 };
    private readonly _record = createEmptyRecordSnapshot();
    private readonly _presenceScratch: ChunkPresenceState = { linearPresence: 0, target: 1 };
    private readonly _snapshot: MutableWorldLayerSnapshot = {
        schemaVersion: WORLD_LAYER_SNAPSHOT_SCHEMA_VERSION,
        ownerId: TREE_WORLD_LAYER_OWNER_ID,
        layerId: TREE_GROUND_WORLD_LAYER_ID,
        spatialType: "surface_shell",
        runtimeKind: "retained_records",
        presenceMode: "record_presence",
        enabled: false,
        available: false,
        unavailableReason: "not synced",
        topologyRevision: "",
        origin: this._origin,
        layoutToWorldOffset: this._offset,
        presenceAuthorityOwnerId: null,
        metersPerWorldUnit: null,
        cellSize: this._cellSize,
        focusSource: null,
        focusWorld: null,
        focusCell: this._focusCell,
        windows: this._windows,
        counts: this._counts,
        budget: this._budget,
    };
    private _source: TreeGroundLayerSource | null = null;
    private _fadeCurve: TreeFadeCurve = "smootherstep";

    /** Вызывается owner-ом один раз за кадр после update наземного renderer-а. */
    sync(input: TreeGroundLayerSyncInput) {
        const trees = input.trees;
        const source = input.source;
        this._source = source;
        this._fadeCurve = trees.fade_curve;

        const snapshot = this._snapshot;
        snapshot.enabled = trees.enabled && trees.chunk_lod_enabled && trees.count > 0;
        snapshot.available = input.activeSpeciesCount > 0;
        snapshot.unavailableReason = snapshot.available ? "" : "no tree species enabled";
        snapshot.topologyRevision = source.getTopologyRevision();
        snapshot.metersPerWorldUnit = input.metersPerWorldUnit > 0
            ? input.metersPerWorldUnit
            : null;
        snapshot.focusSource = input.focusSource;
        copyVec3(this._origin, input.origin);
        copyVec3(this._offset, input.layoutToWorldOffset);
        this._cellSize.x = input.chunkSize;
        this._cellSize.y = input.chunkSize;
        this._cellSize.z = input.chunkSize;
        this._focusCell.x = input.focusCellX;
        this._focusCell.y = 0;
        this._focusCell.z = input.focusCellZ;
        if (input.focusWorld) {
            copyVec3(this._focusWorld, input.focusWorld);
            snapshot.focusWorld = this._focusWorld;
        } else {
            snapshot.focusWorld = null;
        }

        this._windows.near.xz = trees.near_chunks * 2 + 1;
        this._windows.mid.xz = trees.mid_chunks * 2 + 1;
        this._windows.far.xz = trees.far_chunks * 2 + 1;
        const outerRadius = trees.far_chunks + trees.preload_chunks;
        this._windows.preload.xz = outerRadius * 2 + 1;
        this._budget.steadyRecords = countWorldLayerWindowCells(this._windows.preload);
        // Transition reserve XZ-окна: одна исходящая оболочка внешнего окна.
        this._budget.transitionRecords = Math.max(0, outerRadius * 8);
        this._budget.residentInstances = Math.max(0, Math.floor(trees.count));

        const counts = this._counts;
        resetCounts(counts);
        counts.plannedRecords = source.plannedCellCount;
        counts.forcedReleaseRecords = source.forcedReleaseRecords;
        counts.requestedInstances = Math.max(0, Math.floor(trees.count));
        source.forEachRetainedRecord(record => {
            counts.retainedRecords++;
            const population = record.entries.length;
            counts.acceptedInstances += population;
            let prepared = population > 0;
            let submittedClones = 0;
            // Record-frustum гейт submitted (optimizationCamera, этап 2):
            // culled record не отправляет клоны в draw независимо от их fade.
            const frustumVisible = record.frustumVisible !== false;
            for (let i = 0; i < record.entries.length; i++) {
                const entry = record.entries[i];
                if (entry.model == null) prepared = false;
                if (entry.full?.visible) submittedClones++;
                if (entry.retiringFull?.visible) submittedClones++;
            }
            if (record.proxy?.visible) submittedClones += population;
            if (!frustumVisible) submittedClones = 0;
            if (prepared) counts.preparedRecords++;
            // Retained identity, включая невидимый Preload, логически resident.
            // fade/target описывают только release grace уже вышедшей записи.
            const phase = record.retained
                ? "resident"
                : this._resolvePhase(record.fade, record.targetFade);
            if (phase === "entering") counts.enteringRecords++;
            if (phase === "retiring") counts.retiringRecords++;
            if (phase === "resident") counts.residentInstances += population;
            if (frustumVisible) counts.frustumVisibleRecords++;
            if (submittedClones > 0) counts.submittedRecords++;
            counts.submittedInstances += submittedClones;
        });
        // Кандидаты после density-отбора не хранятся отдельно от принятых
        // identities, поэтому candidate == accepted у этого owner-а.
        counts.candidateInstances = counts.acceptedInstances;
        counts.transitionRecords = counts.enteringRecords + counts.retiringRecords;
    }

    getWorldLayerSnapshot(): Readonly<WorldLayerSnapshot> {
        return this._snapshot;
    }

    forEachWorldLayerRecord(visit: WorldLayerRecordVisitor) {
        const source = this._source;
        if (!source) return;
        const out = this._record;
        source.forEachRetainedRecord(record => {
            out.key = record.sourceKey;
            out.topologyRevision = record.revision;
            out.cellX = record.chunkX;
            out.cellY = 0;
            out.cellZ = record.chunkZ;
            // WorldLayerRecordSnapshot centers are world-space, одинаково с
            // Morph/Grass adapters; identity остаётся в cellX/Z.
            out.centerX = this._origin.x + this._offset.x + record.centerX;
            out.centerY = this._origin.y + this._offset.y;
            out.centerZ = this._origin.z + this._offset.z + record.centerZ;
            out.halfX = record.size * 0.5;
            out.halfY = 0;
            out.halfZ = record.size * 0.5;
            out.tier = record.band;
            out.phase = record.retained
                ? "resident"
                : record.fade > 0.001
                    ? "retiring"
                    : "hidden";
            out.presenceLinear = record.fade;
            // Retained record остаётся полноценным proxy карты даже в Preload;
            // производственный scale-fade хранится отдельно в presenceLinear.
            out.presenceRender = record.retained
                ? 1
                : applyTreeFadeCurve(record.fade, this._fadeCurve);
            out.lodProgress = record.detailFade;
            let prepared = record.entries.length > 0;
            let submitted = record.proxy?.visible === true;
            const frustumVisible = record.frustumVisible !== false;
            for (let i = 0; i < record.entries.length; i++) {
                const entry = record.entries[i];
                if (entry.model == null) prepared = false;
                if (entry.full?.visible || entry.retiringFull?.visible) submitted = true;
            }
            out.prepared = prepared;
            // Record-frustum гейт (optimizationCamera): submitted требует и гейт,
            // и фактически видимые клоны/прокси.
            out.frustumVisible = frustumVisible;
            out.submitted = submitted && frustumVisible;
            out.population = record.entries.length;
            out.releaseReason = null;
            visit(out);
        });
    }

    private _resolvePhase(fade: number, targetFade: number): WorldLayerPresencePhase {
        this._presenceScratch.linearPresence = fade;
        this._presenceScratch.target = targetFade >= 0.5 ? 1 : 0;
        return getChunkPresencePhase(this._presenceScratch);
    }
}

/**
 * Read-only проекция island tree-слоя. Presence authority - IslandField:
 * adapter публикует его renderFade как presence без второго lifecycle и без
 * повторного применения curve.
 */
export class TreeIslandWorldLayerProvider implements WorldLayerSnapshotProvider {
    private readonly _counts = createEmptyCounts();
    private readonly _origin: WorldLayerVec3 = { x: 0, y: 0, z: 0 };
    private readonly _offset: WorldLayerVec3 = { x: 0, y: 0, z: 0 };
    private readonly _cellSize: WorldLayerVec3 = { x: 1, y: 1, z: 1 };
    // Record budget и окна принадлежат presence authority (IslandField);
    // здесь остаётся только собственный instance cap island-деревьев.
    private readonly _budget = { steadyRecords: 0, transitionRecords: 0, residentInstances: 0 };
    private readonly _record = createEmptyRecordSnapshot();
    private readonly _presenceScratch: ChunkPresenceState = { linearPresence: 0, target: 1 };
    private readonly _snapshot: MutableWorldLayerSnapshot = {
        schemaVersion: WORLD_LAYER_SNAPSHOT_SCHEMA_VERSION,
        ownerId: TREE_WORLD_LAYER_OWNER_ID,
        layerId: TREE_ISLAND_WORLD_LAYER_ID,
        spatialType: "volume_3d",
        runtimeKind: "retained_records",
        presenceMode: "record_presence",
        enabled: false,
        available: false,
        unavailableReason: "not synced",
        topologyRevision: "",
        origin: this._origin,
        layoutToWorldOffset: this._offset,
        presenceAuthorityOwnerId: TREE_ISLAND_PRESENCE_AUTHORITY_OWNER_ID,
        metersPerWorldUnit: null,
        cellSize: this._cellSize,
        focusSource: null,
        focusWorld: null,
        focusCell: null,
        // Окна residency принадлежат IslandField и не дублируются деревьями.
        windows: null,
        counts: this._counts,
        budget: this._budget,
    };
    private _source: TreeIslandLayerSource | null = null;

    /** Вызывается owner-ом один раз за кадр после update island renderer-а. */
    sync(input: TreeIslandLayerSyncInput) {
        const trees = input.trees;
        const source = input.source;
        this._source = source;

        const snapshot = this._snapshot;
        snapshot.enabled = trees.enabled
            && trees.island_surface.enabled
            && trees.island_surface.max_instances > 0;
        snapshot.available = input.islandActive;
        snapshot.unavailableReason = input.islandActive ? "" : "IslandField off";
        snapshot.topologyRevision = input.topologyRevision;
        snapshot.metersPerWorldUnit = input.metersPerWorldUnit > 0
            ? input.metersPerWorldUnit
            : null;
        copyVec3(this._origin, input.origin);
        copyVec3(this._offset, input.layoutToWorldOffset);
        this._cellSize.x = input.cellSize;
        this._cellSize.y = input.cellSize;
        this._cellSize.z = input.cellSize;
        this._budget.residentInstances = Math.max(0, Math.floor(trees.island_surface.max_instances));

        const counts = this._counts;
        resetCounts(counts);
        counts.plannedRecords = source.plannedRecordCount;
        counts.requestedInstances = source.requestedInstanceCount;
        counts.candidateInstances = source.grantedInstanceCount;
        counts.forcedReleaseRecords = source.forcedReleaseRecords;
        source.forEachRecordSource(record => {
            const presence = record.presence;
            counts.retainedRecords++;
            const population = record.entries.length;
            counts.acceptedInstances += population;
            if (population > 0 && presence.waitingAssets === 0) counts.preparedRecords++;
            if (presence.frustumVisible) counts.frustumVisibleRecords++;
            if (presence.visible && presence.submittedClones > 0) counts.submittedRecords++;
            counts.submittedInstances += presence.submittedClones;
            const phase = this._resolvePhase(presence);
            if (phase === "entering") counts.enteringRecords++;
            if (phase === "retiring") counts.retiringRecords++;
            if (phase === "resident") counts.residentInstances += population;
        });
        counts.transitionRecords = counts.enteringRecords + counts.retiringRecords;
    }

    getWorldLayerSnapshot(): Readonly<WorldLayerSnapshot> {
        return this._snapshot;
    }

    forEachWorldLayerRecord(visit: WorldLayerRecordVisitor) {
        const source = this._source;
        if (!source) return;
        const out = this._record;
        const topologyRevision = this._snapshot.topologyRevision;
        source.forEachRecordSource(record => {
            const presence = record.presence;
            out.key = record.key;
            out.topologyRevision = topologyRevision;
            out.cellX = presence.cellX;
            out.cellY = presence.cellY;
            out.cellZ = presence.cellZ;
            out.centerX = this._origin.x + this._offset.x + presence.centerX;
            out.centerY = this._origin.y + this._offset.y + presence.centerY;
            out.centerZ = this._origin.z + this._offset.z + presence.centerZ;
            out.halfX = presence.halfX;
            out.halfY = presence.halfY;
            out.halfZ = presence.halfZ;
            out.tier = record.band;
            out.phase = presence.retained
                ? "resident"
                : presence.renderFade > 0.001
                    ? "retiring"
                    : "hidden";
            // Authority уже применил curve к renderFade. Карта держит retained
            // identity полной, а visual fade использует только при уходе записи.
            out.presenceLinear = presence.renderFade;
            out.presenceRender = presence.retained ? 1 : presence.renderFade;
            out.lodProgress = presence.lodProgress;
            out.prepared = record.entries.length > 0 && presence.waitingAssets === 0;
            out.frustumVisible = presence.frustumVisible;
            out.submitted = presence.visible && presence.submittedClones > 0;
            out.population = record.entries.length;
            out.releaseReason = null;
            visit(out);
        });
    }

    private _resolvePhase(presence: Readonly<TreeIslandRecordPresence>): WorldLayerPresencePhase {
        this._presenceScratch.linearPresence = presence.renderFade;
        this._presenceScratch.target = presence.retained ? 1 : 0;
        return getChunkPresencePhase(this._presenceScratch);
    }
}

/** Оба tree-слоя одним объектом для будущей одной строки wiring. */
export class TreeWorldLayerAdapter {
    readonly ground = new TreeGroundWorldLayerProvider();
    readonly island = new TreeIslandWorldLayerProvider();
    readonly providers: readonly WorldLayerSnapshotProvider[] = [this.ground, this.island];
}
