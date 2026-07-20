import {
    Camera,
    Group,
    Mesh,
    Object3D,
    Vector3,
} from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader";

import type {
    IslandSurfaceContext,
    IslandSurfaceRecordView,
} from "../IslandField/IslandFieldSurfaceContext";
import {
    getIslandFieldBoundaryRadiusAtAngle,
    hashIslandFieldCell,
    sampleIslandFieldSurface,
    type IslandFieldSurfaceSample,
} from "../IslandField/IslandFieldGenerator";
import TreeObject from "../Three/Three";
import type { WorldVolumeResidencyTier } from "../WorldWind/WorldVolumeGrid";
import { stableSpawnRank } from "../WorldGeneration/SeamlessSpawnContract";
import { getTreeSpeciesCatalogItem } from "./TreeSpeciesCatalog";
import { applyTreeFadeCurve as applyFadeCurve } from "./TreeFadeMath";
import type {
    TreeAssetModel,
    TreeAssetTier,
} from "./TreeAssetRegistry";
import { resolveTreeRuntimeScale } from "./TreeChunkLodRenderer";
import type {
    TreeIslandLayerSource,
    TreeIslandRecordPresence,
    TreeIslandRecordSource,
} from "./TreeWorldLayerAdapter";
import type { WorldVisualLabConfig } from "./WorldVisualLabConfig";

export type IslandTreeBand = "near" | "mid" | "far";

export type IslandTreeBudgetRequest = {
    key: string;
    band: IslandTreeBand;
    visible: boolean;
    requested: number;
};

export type IslandTreeBudgetExisting = {
    key: string;
    band: IslandTreeBand;
    allocation: number;
};

export type IslandTreeCandidate = {
    id: number;
    slot: number;
    speciesId: string;
    x: number;
    y: number;
    z: number;
    yaw: number;
};

type IslandTreeEntry = IslandTreeCandidate & {
    scale: number;
    rootOffset: number;
    tree: TreeObject | null;
    asset: GLTF | null;
    bindingKey: string | null;
    tier: TreeAssetTier | null;
    assetFade: number;
    retiringTree: TreeObject | null;
    retiringAsset: GLTF | null;
    retiringScale: number;
    retiringRootOffset: number;
    retiringStartFade: number;
};

type IslandTreeRecord = {
    key: string;
    band: IslandTreeBand;
    layoutKey: string;
    allocation: number;
    group: Group;
    entries: IslandTreeEntry[];
    /** Read-only слепок presence authority (IslandField) для snapshot adapter. */
    presence: TreeIslandRecordPresence;
};

export type IslandTreeUpdateInput = {
    islandField: IslandSurfaceContext | null;
    camera: Camera | null;
    config: WorldVisualLabConfig["trees"];
    /** Debounced/applied placement snapshot; live visual scalars stay in config. */
    islandConfig: WorldVisualLabConfig["trees"]["island_surface"];
    models: readonly TreeAssetModel[];
    speciesIds: readonly string[];
    densityKey: string;
    sampleDensityAtField: ((fieldX: number, fieldZ: number) => number) | null;
};

const BAND_ORDER: Record<IslandTreeBand, number> = { near: 0, mid: 1, far: 2 };
const TAU = Math.PI * 2;
const R2_X = 0.7548776662466927;
const R2_Z = 0.5698402909980532;
const fract = (value: number) => value - Math.floor(value);
const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

const tierToBand = (tier: WorldVolumeResidencyTier): IslandTreeBand | null => {
    if (tier === "near" || tier === "mid" || tier === "far") return tier;
    return null;
};

export function resolveIslandTreeCandidateSpecies(
    record: IslandSurfaceRecordView,
    slot: number,
    speciesIds: readonly string[],
    densitySeed: number,
) {
    if (speciesIds.length === 0) return null;
    const speciesIndex = Math.min(
        speciesIds.length - 1,
        Math.floor(hashIslandFieldCell(
            record.cellX,
            record.cellY,
            record.cellZ,
            densitySeed ^ Math.imul(slot + 1, 0x27d4eb2d),
            404,
        ) * speciesIds.length),
    );
    return speciesIds[speciesIndex];
}

/** Near -> Mid -> Far allocator. Existing visible records keep identity first. */
export function allocateIslandTreeBudget(
    requests: readonly IslandTreeBudgetRequest[],
    existing: readonly IslandTreeBudgetExisting[],
    maxInstances: number,
) {
    const output = new Map<string, number>();
    const existingByKey = new Map(existing.map(item => [item.key, item]));
    let remaining = Math.max(0, Math.floor(maxInstances));
    (["near", "mid", "far"] as IslandTreeBand[]).forEach((band) => {
        ([true, false] as const).forEach((visible) => {
            const group = requests
                .filter(request => request.band === band
                    && request.visible === visible
                    && request.requested > 0)
                .sort((a, b) => {
                    const aStable = existingByKey.has(a.key) ? 0 : 1;
                    const bStable = existingByKey.has(b.key) ? 0 : 1;
                    return aStable - bStable || a.key.localeCompare(b.key);
                });
            group.forEach(request => {
                const previous = existingByKey.get(request.key);
                const stableCount = previous?.band === band
                    ? Math.min(request.requested, previous.allocation)
                    : 0;
                const count = Math.min(
                    Math.max(0, Math.floor(request.requested)),
                    remaining,
                );
                // Preserve the old prefix, then allow it to grow if budget remains.
                const allocation = Math.max(Math.min(stableCount, remaining), count);
                output.set(request.key, allocation);
                remaining -= allocation;
            });
        });
    });
    return output;
}

export function createIslandTreeCandidates(
    record: IslandSurfaceRecordView,
    count: number,
    cellSize: number,
    edgeInset: number,
    speciesIds: readonly string[],
    densitySeed: number,
    sampleDensityAtField: ((fieldX: number, fieldZ: number) => number) | null,
) {
    if (count <= 0) return [];
    const candidates: IslandTreeCandidate[] = [];
    const phaseX = hashIslandFieldCell(record.cellX, record.cellY, record.cellZ, densitySeed, 401);
    const phaseZ = hashIslandFieldCell(record.cellX, record.cellY, record.cellZ, densitySeed, 402);
    const acceptedRadial = Math.max(0.05, 1 - clamp01(edgeInset));
    const shapeCos = Math.cos(record.shape.rotation);
    const shapeSin = Math.sin(record.shape.rotation);
    const surface: IslandFieldSurfaceSample = {
        radial: 0,
        inside: false,
        top: 0,
        bottom: 0,
        sideDistance: 0,
    };
    for (let slot = 0; slot < count; slot++) {
        const order = slot + 0.5;
        const angle = fract(phaseZ + order * R2_Z) * TAU;
        const radial = Math.sqrt(fract(phaseX + order * R2_X))
            * acceptedRadial
            * getIslandFieldBoundaryRadiusAtAngle(angle, record.shape);
        const shapeX = Math.cos(angle) * radial * record.shape.radiusXCells * cellSize;
        const shapeZ = Math.sin(angle) * radial * record.shape.radiusZCells * cellSize;
        const x = shapeCos * shapeX - shapeSin * shapeZ;
        const z = shapeSin * shapeX + shapeCos * shapeZ;
        sampleIslandFieldSurface(x, z, record.shape, cellSize, surface);
        const density = sampleDensityAtField
            ? clamp01(sampleDensityAtField(record.localX + x, record.localZ + z))
            : 1;
        const id = Math.floor(hashIslandFieldCell(
            record.cellX,
            record.cellY,
            record.cellZ,
            densitySeed ^ Math.imul(slot + 1, 0x45d9f3b),
            403,
        ) * 0xffffffff) | 0;
        if (stableSpawnRank(id, densitySeed + 2903) > density) continue;
        candidates.push({
            id,
            slot,
            // Empty is a canonical root waiting for a provider. Keeping the
            // root means enabling a palette later does not rebuild the record.
            speciesId: resolveIslandTreeCandidateSpecies(
                record,
                slot,
                speciesIds,
                densitySeed,
            ) ?? "",
            x,
            y: surface.top,
            z,
            yaw: hashIslandFieldCell(
                record.cellX,
                record.cellY,
                record.cellZ,
                densitySeed ^ slot,
                405,
            ) * TAU,
        });
    }
    return candidates;
}

/** WorldVisualLab-owned adapter from IslandField records to shared tree assets. */
export class IslandTreeRenderer extends Group implements TreeIslandLayerSource {
    /** Island records near/mid/far c mesh до tree-allocation; для snapshot adapter. */
    plannedRecordCount = 0;
    requestedInstanceCount = 0;
    grantedInstanceCount = 0;
    /** Cumulative счётчик немедленных освобождений ещё видимых records (Off/dispose). */
    forcedReleaseRecords = 0;

    readonly runtime = {
        records: 0,
        visible_records: 0,
        instances: 0,
        visible_instances: 0,
        waiting_assets: 0,
        pooled_models: 0,
        transitions: 0,
        preload_requests: 0,
        budget_limited: "no",
    };

    private readonly _records = new Map<string, IslandTreeRecord>();
    private readonly _pool = new Map<string, TreeObject[]>();
    private readonly _demandedSpecies = new Set<string>();
    private readonly _rootWorld = new Vector3();
    private readonly _rootLocal = new Vector3();
    private readonly _cameraWorld = new Vector3();
    private readonly _belowSample: IslandFieldSurfaceSample = {
        radial: 0,
        inside: false,
        top: 0,
        bottom: 0,
        sideDistance: 0,
    };

    constructor() {
        super();
        this.name = "IslandTreeRenderer";
        this.visible = false;
    }

    getDemandedSpeciesIds() {
        return Array.from(this._demandedSpecies);
    }

    update(delta: number, input: IslandTreeUpdateInput) {
        const islandConfig = input.islandConfig;
        const islandField = input.islandField;
        const active = input.config.enabled
            && islandConfig.enabled
            && islandConfig.max_instances > 0
            && islandConfig.density_scale > 0
            && islandField?.config.enabled === true;
        this._demandedSpecies.clear();
        if (!active || !islandField) {
            this.clearRuntime(true);
            return;
        }

        this.visible = true;
        this.runtime.preload_requests = 0;
        const cellSize = islandField.getCellSize();
        islandField.getWorldRootPosition(this._rootWorld);
        this._rootLocal.copy(this._rootWorld);
        if (this.parent) {
            this.parent.updateWorldMatrix(true, false);
            this.parent.worldToLocal(this._rootLocal);
        }
        this.position.copy(this._rootLocal);
        input.camera?.getWorldPosition(this._cameraWorld);

        const requests: Array<{
            record: IslandSurfaceRecordView;
            band: IslandTreeBand;
            requested: number;
            layoutKey: string;
        }> = [];
        const retiringRecords: IslandSurfaceRecordView[] = [];
        islandField.forEachRecord(record => {
            if (record.tier === "preload") {
                this._collectPreloadDemand(record, input.speciesIds, input.config.density_seed);
            }
            const band = tierToBand(record.tier);
            const outgoing = !record.retained || band === null;
            // A new preload/outside record must not clone. An already rendered
            // record keeps its canonical roots while IslandField drives the
            // shared fade to zero, including a direct Far -> outside unload.
            if (outgoing) {
                if (this._records.has(record.key) && record.renderFade > 0) {
                    retiringRecords.push(record);
                }
                return;
            }
            if (!band || !record.hasMesh) return;
            const footprintCells = Math.max(
                0.2,
                Math.PI * record.shape.radiusXCells * record.shape.radiusZCells,
            );
            const requested = Math.max(
                1,
                Math.round(footprintCells * islandConfig.density_scale),
            );
            requests.push({
                record,
                band,
                requested,
                layoutKey: this._makeLayoutKey(
                    record,
                    cellSize,
                    islandConfig.edge_inset,
                    islandConfig.use_density_map ? input.densityKey : "uniform",
                    input.config.density_seed,
                ),
            });
        });
        requests.sort((a, b) => BAND_ORDER[a.band] - BAND_ORDER[b.band]
            || a.record.key.localeCompare(b.record.key));
        retiringRecords.sort((a, b) => a.key.localeCompare(b.key));
        let retiringCanonicalCount = 0;
        retiringRecords.forEach((record) => {
            const runtimeRecord = this._records.get(record.key);
            if (!runtimeRecord) return;
            const available = Math.max(
                0,
                islandConfig.max_instances - retiringCanonicalCount,
            );
            if (runtimeRecord.entries.length > available) {
                runtimeRecord.entries.splice(available).forEach(entry => {
                    if (entry.tree) this._releaseTree(entry.tree);
                    if (entry.retiringTree) this._releaseTree(entry.retiringTree);
                });
                runtimeRecord.allocation = Math.min(
                    runtimeRecord.allocation,
                    runtimeRecord.entries.length,
                );
            }
            retiringCanonicalCount += runtimeRecord.entries.length;
        });
        const requestedTotal = requests.reduce((sum, request) => sum + request.requested, 0);
        this.plannedRecordCount = requests.length;
        this.requestedInstanceCount = requestedTotal;
        const allocations = allocateIslandTreeBudget(
            requests.map(request => ({
                key: request.record.key,
                band: request.band,
                visible: request.record.frustumVisible || request.record.visible,
                requested: request.requested,
            })),
            Array.from(this._records.values()).map(record => ({
                key: record.key,
                band: record.band,
                allocation: record.allocation,
            })),
            Math.max(0, islandConfig.max_instances - retiringCanonicalCount),
        );
        const models = new Map(input.models.map(model => [model.name, model]));
        const desired = new Set<string>();
        let allocated = 0;
        let visibleRecords = 0;
        let visibleInstances = 0;
        let waitingAssets = 0;
        let transitions = 0;

        const updateRuntimeRecord = (
            runtimeRecord: IslandTreeRecord,
            record: IslandSurfaceRecordView,
            syncAssets: boolean,
        ) => {
            runtimeRecord.group.position.set(record.localX, record.localY, record.localZ);
            runtimeRecord.group.scale.setScalar(Math.max(0.0001, record.renderScale));
            const hiddenBelow = input.camera
                ? this._isOccludedFromBelow(record, cellSize)
                : false;
            runtimeRecord.group.visible = (record.visible || record.frustumVisible)
                && record.renderFade > 0.0001
                && !hiddenBelow;
            if (runtimeRecord.group.visible) visibleRecords++;
            const presence = runtimeRecord.presence;
            presence.renderFade = record.renderFade;
            presence.lodProgress = record.lodProgress;
            presence.frustumVisible = record.frustumVisible;
            presence.visible = runtimeRecord.group.visible;
            presence.retained = record.retained && tierToBand(record.tier) !== null;
            presence.cellX = record.cellX;
            presence.cellY = record.cellY;
            presence.cellZ = record.cellZ;
            presence.centerX = record.localX;
            presence.centerY = record.localY;
            presence.centerZ = record.localZ;
            presence.halfX = record.shape.radiusXCells * cellSize;
            presence.halfY = cellSize * 0.5;
            presence.halfZ = record.shape.radiusZCells * cellSize;
            presence.submittedClones = 0;
            presence.waitingAssets = 0;

            runtimeRecord.entries.forEach(entry => {
                let bindingReady = !syncAssets;
                let desiredSpeciesId: string | null = entry.speciesId || null;
                if (syncAssets) {
                    desiredSpeciesId = resolveIslandTreeCandidateSpecies(
                        record,
                        entry.slot,
                        input.speciesIds,
                        input.config.density_seed,
                    );
                    if (desiredSpeciesId) this._demandedSpecies.add(desiredSpeciesId);
                    bindingReady = this._syncEntryModel(
                        entry,
                        runtimeRecord.band,
                        desiredSpeciesId,
                        desiredSpeciesId ? models.get(desiredSpeciesId) ?? null : null,
                    );
                    if (desiredSpeciesId && bindingReady) {
                        entry.speciesId = desiredSpeciesId;
                        entry.scale = resolveTreeRuntimeScale(
                            entry.id,
                            desiredSpeciesId,
                            input.config.species[desiredSpeciesId],
                            input.config,
                        );
                        entry.rootOffset = this._resolveRootOffset(
                            desiredSpeciesId,
                            input.config,
                        );
                    }
                } else if (entry.speciesId) {
                    this._demandedSpecies.add(entry.speciesId);
                }
                if (entry.tree && entry.tree.parent !== runtimeRecord.group) {
                    runtimeRecord.group.add(entry.tree);
                }
                if (entry.retiringTree && entry.retiringTree.parent !== runtimeRecord.group) {
                    runtimeRecord.group.add(entry.retiringTree);
                }
                const ready = this._updateEntryVisual(
                    entry,
                    runtimeRecord,
                    record,
                    Math.max(0, Math.min(0.1, delta)),
                    input.config,
                );
                if (!ready || (desiredSpeciesId != null && !bindingReady)) {
                    waitingAssets++;
                    presence.waitingAssets++;
                }
                if (entry.retiringTree) transitions++;
                if (runtimeRecord.group.visible && entry.tree?.visible) {
                    visibleInstances++;
                    presence.submittedClones++;
                }
                if (runtimeRecord.group.visible && entry.retiringTree?.visible) {
                    visibleInstances++;
                    presence.submittedClones++;
                }
            });
        };

        requests.forEach(({ record, band, layoutKey }) => {
            const allocation = allocations.get(record.key) ?? 0;
            if (allocation <= 0) return;
            desired.add(record.key);
            allocated += allocation;
            let runtimeRecord = this._records.get(record.key);
            if (!runtimeRecord
                || runtimeRecord.layoutKey !== layoutKey
                || runtimeRecord.allocation !== allocation) {
                if (runtimeRecord) this._removeRecord(runtimeRecord);
                runtimeRecord = this._createRecord(
                    record,
                    band,
                    allocation,
                    layoutKey,
                    cellSize,
                    input,
                );
                this._records.set(record.key, runtimeRecord);
            }
            runtimeRecord.band = band;
            updateRuntimeRecord(runtimeRecord, record, true);
        });

        this.grantedInstanceCount = allocated;

        retiringRecords.forEach(record => {
            const runtimeRecord = this._records.get(record.key);
            if (!runtimeRecord || runtimeRecord.entries.length === 0) return;
            desired.add(record.key);
            updateRuntimeRecord(runtimeRecord, record, false);
        });

        Array.from(this._records.values()).forEach(record => {
            if (!desired.has(record.key)) this._removeRecord(record);
        });
        const activeCloneCount = Array.from(this._records.values()).reduce(
            (sum, record) => sum + record.entries.reduce(
                (entrySum, entry) => entrySum
                    + (entry.tree ? 1 : 0)
                    + (entry.retiringTree ? 1 : 0),
                0,
            ),
            0,
        );
        this._prunePool(Math.max(0, islandConfig.max_instances * 2 - activeCloneCount));
        this.runtime.records = this._records.size;
        this.runtime.visible_records = visibleRecords;
        this.runtime.instances = Array.from(this._records.values())
            .reduce((sum, record) => sum + record.entries.length, 0);
        this.runtime.visible_instances = visibleInstances;
        this.runtime.waiting_assets = waitingAssets;
        this.runtime.pooled_models = Array.from(this._pool.values())
            .reduce((sum, pool) => sum + pool.length, 0);
        this.runtime.transitions = transitions;
        this.runtime.budget_limited = allocated < requestedTotal ? "yes" : "no";
    }

    clearRuntime(releasePool = false) {
        const hasRuntime = this._records.size > 0
            || this.visible
            || this.runtime.records > 0
            || this.runtime.visible_records > 0
            || this.runtime.instances > 0
            || this.runtime.visible_instances > 0
            || this.runtime.waiting_assets > 0
            || this.runtime.pooled_models > 0
            || this.runtime.transitions > 0
            || this.runtime.preload_requests > 0
            || this.runtime.budget_limited !== "no"
            || this.plannedRecordCount > 0
            || this.requestedInstanceCount > 0
            || this.grantedInstanceCount > 0;
        const hasPool = this._pool.size > 0;
        if (!hasRuntime && (!releasePool || !hasPool)) return;
        // Немедленное освобождение ещё видимой записи (owner Off / dispose) -
        // forced release; штатный уход через retiring сюда не попадает.
        this._records.forEach(record => {
            if (record.presence.renderFade > 0.0001) this.forcedReleaseRecords++;
        });
        this.plannedRecordCount = 0;
        this.requestedInstanceCount = 0;
        this.grantedInstanceCount = 0;
        Array.from(this._records.values()).forEach(record => this._removeRecord(record));
        this._records.clear();
        if (releasePool) this._clearPool();
        this._demandedSpecies.clear();
        this.visible = false;
        Object.assign(this.runtime, {
            records: 0,
            visible_records: 0,
            instances: 0,
            visible_instances: 0,
            waiting_assets: 0,
            pooled_models: 0,
            transitions: 0,
            preload_requests: 0,
            budget_limited: "no",
        });
    }

    private _createRecord(
        record: IslandSurfaceRecordView,
        band: IslandTreeBand,
        allocation: number,
        layoutKey: string,
        cellSize: number,
        input: IslandTreeUpdateInput,
    ): IslandTreeRecord {
        const group = new Group();
        group.name = `IslandTrees:${record.key}`;
        const candidates = createIslandTreeCandidates(
            record,
            allocation,
            cellSize,
            input.islandConfig.edge_inset,
            input.speciesIds,
            input.config.density_seed,
            input.islandConfig.use_density_map
                ? input.sampleDensityAtField
                : null,
        );
        const entries: IslandTreeEntry[] = candidates.map(candidate => ({
            ...candidate,
            scale: candidate.speciesId
                ? resolveTreeRuntimeScale(
                    candidate.id,
                    candidate.speciesId,
                    input.config.species[candidate.speciesId],
                    input.config,
                )
                : 1,
            rootOffset: candidate.speciesId
                ? this._resolveRootOffset(candidate.speciesId, input.config)
                : input.config.root_offset,
            tree: null,
            asset: null,
            bindingKey: null,
            tier: null,
            assetFade: 0,
            retiringTree: null,
            retiringAsset: null,
            retiringScale: 1,
            retiringRootOffset: 0,
            retiringStartFade: 1,
        }));
        this.add(group);
        return {
            key: record.key,
            band,
            layoutKey,
            allocation,
            group,
            entries,
            presence: {
                renderFade: record.renderFade,
                lodProgress: record.lodProgress,
                frustumVisible: record.frustumVisible,
                visible: false,
                retained: record.retained && tierToBand(record.tier) !== null,
                cellX: record.cellX,
                cellY: record.cellY,
                cellZ: record.cellZ,
                centerX: record.localX,
                centerY: record.localY,
                centerZ: record.localZ,
                halfX: record.shape.radiusXCells * cellSize,
                halfY: cellSize * 0.5,
                halfZ: record.shape.radiusZCells * cellSize,
                submittedClones: 0,
                waitingAssets: 0,
            },
        };
    }

    /** Read-only обход runtime records для WorldLayerSnapshot adapter. */
    forEachRecordSource(visitor: (record: TreeIslandRecordSource) => void) {
        this._records.forEach(record => visitor(record));
    }

    private _syncEntryModel(
        entry: IslandTreeEntry,
        band: IslandTreeBand,
        desiredSpeciesId: string | null,
        model: TreeAssetModel | null,
    ) {
        if (!desiredSpeciesId) {
            this._startRetiringEntry(entry);
            return false;
        }
        // Asset loading is asynchronous. Keep the old binding visible until
        // the desired provider/model is ready instead of creating a hole.
        if (!model) return false;
        const tier: TreeAssetTier = band;
        const asset = model.lods?.[tier] ?? model.gltf;
        const bindingKey = `${desiredSpeciesId}@${model.revision}`;
        if (
            entry.tree
            && entry.asset === asset
            && entry.bindingKey === bindingKey
        ) {
            entry.tier = tier;
            entry.tree.userData.islandTreePoolKey = `${desiredSpeciesId}@${tier}@${model.revision}`;
            this._syncTreeShadows(entry.tree, band);
            return true;
        }
        this._startRetiringEntry(entry);
        entry.speciesId = desiredSpeciesId;
        entry.tree = this._acquireTree(entry, tier, model, asset);
        entry.asset = asset;
        entry.bindingKey = bindingKey;
        entry.tier = tier;
        // Both first appearance and replacement start at zero. Previously a
        // replacement started at 1 and released the retiring clone instantly.
        entry.assetFade = 0;
        this._syncTreeShadows(entry.tree, band);
        return true;
    }

    private _startRetiringEntry(entry: IslandTreeEntry) {
        if (!entry.tree) return;
        // Keep active clones bounded to current + retiring. A third rapid
        // provider revision retires the oldest clone to the pool first.
        if (entry.retiringTree) this._releaseTree(entry.retiringTree);
        entry.retiringTree = entry.tree;
        entry.retiringAsset = entry.asset;
        entry.retiringScale = entry.scale;
        entry.retiringRootOffset = entry.rootOffset;
        entry.retiringStartFade = clamp01(entry.assetFade);
        entry.tree = null;
        entry.asset = null;
        entry.bindingKey = null;
        entry.tier = null;
        entry.assetFade = 0;
    }

    private _updateEntryVisual(
        entry: IslandTreeEntry,
        runtimeRecord: IslandTreeRecord,
        record: IslandSurfaceRecordView,
        delta: number,
        config: WorldVisualLabConfig["trees"],
    ) {
        const tree = entry.tree;
        const retiring = entry.retiringTree;
        if (!tree && !retiring) return false;
        const transitionSeconds = tree
            ? retiring
                ? config.lod_crossfade_s
                : config.fade_in_s
            : config.fade_out_s;
        entry.assetFade = Math.min(
            1,
            entry.assetFade + delta / Math.max(0.05, transitionSeconds),
        );
        const recordStrength = applyFadeCurve(record.renderFade, config.fade_curve);
        const transitionProgress = tree && retiring && record.lodProgress < 0.999
            ? Math.min(entry.assetFade, record.lodProgress)
            : entry.assetFade;
        const transitionK = applyFadeCurve(transitionProgress, config.fade_curve);
        if (tree) {
            const strength = recordStrength * transitionK;
            this._placeTree(
                tree,
                entry,
                strength,
                runtimeRecord.group.visible,
                entry.scale,
                entry.rootOffset,
            );
            if (runtimeRecord.band === "near" && tree.visible) {
                tree.mixer?.update(Math.min(0.05, delta));
            }
        }

        if (retiring) {
            const retiringStrength = recordStrength
                * applyFadeCurve(entry.retiringStartFade, config.fade_curve)
                * (1 - transitionK);
            this._placeTree(
                retiring,
                entry,
                retiringStrength,
                runtimeRecord.group.visible,
                entry.retiringScale,
                entry.retiringRootOffset,
            );
            if (retiringStrength <= 0.0001) {
                this._releaseTree(retiring);
                entry.retiringTree = null;
                entry.retiringAsset = null;
            }
        }
        return true;
    }

    private _placeTree(
        tree: TreeObject,
        entry: IslandTreeEntry,
        strength: number,
        recordVisible: boolean,
        scale: number,
        rootOffset: number,
    ) {
        tree.position.set(
            entry.x,
            entry.y - tree.oxy_three.y + rootOffset,
            entry.z,
        );
        tree.scene.scale.setScalar(Math.max(0.0001, scale * strength));
        tree.visible = recordVisible && strength > 0.005;
    }

    private _acquireTree(
        entry: IslandTreeEntry,
        tier: TreeAssetTier,
        model: TreeAssetModel,
        asset: GLTF,
    ) {
        const poolKey = `${entry.speciesId}@${tier}@${model.revision}`;
        const pool = this._pool.get(poolKey);
        const tree = pool?.pop() ?? new TreeObject(asset, entry.speciesId, entry.id);
        tree.userData.islandTreePoolKey = poolKey;
        tree.id_in_arr = entry.id;
        tree.name = `island_tree_${entry.speciesId}_${entry.id}`;
        tree.scene.rotation.y = entry.yaw;
        tree.visible = true;
        tree.activeAction = null;
        tree.lastAction = null;
        tree.setAction();
        return tree;
    }

    private _releaseTree(tree: TreeObject) {
        tree.mixer?.stopAllAction();
        tree.visible = false;
        tree.removeFromParent();
        const key = String(tree.userData.islandTreePoolKey || tree.speciesId);
        const pool = this._pool.get(key) ?? [];
        pool.push(tree);
        this._pool.set(key, pool);
    }

    private _syncTreeShadows(tree: TreeObject, band: IslandTreeBand) {
        tree.scene.traverse((object: Object3D) => {
            const mesh = object as Mesh;
            if (!mesh.isMesh) return;
            mesh.castShadow = band === "near";
            mesh.receiveShadow = band === "near";
        });
    }

    private _resolveRootOffset(speciesId: string, config: WorldVisualLabConfig["trees"]) {
        const preset = config.species[speciesId];
        const physicalSeedThree = getTreeSpeciesCatalogItem(speciesId).provider === "seedthree";
        return config.root_offset + (
            (config.use_species_scale || physicalSeedThree) && preset
                ? preset.root_offset_m / Math.max(0.001, config.calibration.meters_per_world_unit)
                : 0
        );
    }

    private _collectPreloadDemand(
        record: IslandSurfaceRecordView,
        speciesIds: readonly string[],
        seed: number,
    ) {
        if (speciesIds.length === 0) return;
        const index = Math.min(
            speciesIds.length - 1,
            Math.floor(hashIslandFieldCell(
                record.cellX,
                record.cellY,
                record.cellZ,
                seed,
                411,
            ) * speciesIds.length),
        );
        this._demandedSpecies.add(speciesIds[index]);
        this.runtime.preload_requests++;
    }

    private _makeLayoutKey(
        record: IslandSurfaceRecordView,
        cellSize: number,
        edgeInset: number,
        densityKey: string,
        densitySeed: number,
    ) {
        const shape = record.shape;
        return [
            cellSize.toFixed(5),
            edgeInset.toFixed(4),
            densityKey,
            densitySeed,
            shape.radiusXCells.toFixed(5),
            shape.radiusZCells.toFixed(5),
            shape.rotation.toFixed(5),
            shape.topReliefCells.toFixed(5),
            shape.boundaryIrregularity.toFixed(5),
            shape.boundarySmoothness.toFixed(5),
            shape.phaseA.toFixed(5),
            shape.phaseB.toFixed(5),
            shape.detailPhase.toFixed(5),
            shape.islandType,
        ].join("|");
    }

    private _isOccludedFromBelow(record: IslandSurfaceRecordView, cellSize: number) {
        const worldX = this._rootWorld.x + record.localX;
        const worldY = this._rootWorld.y + record.localY;
        const worldZ = this._rootWorld.z + record.localZ;
        const renderScale = Math.max(0.05, record.renderScale || 1);
        sampleIslandFieldSurface(
            (this._cameraWorld.x - worldX) / renderScale,
            (this._cameraWorld.z - worldZ) / renderScale,
            record.shape,
            cellSize,
            this._belowSample,
        );
        return this._belowSample.inside
            && this._cameraWorld.y < worldY + this._belowSample.bottom * renderScale;
    }

    private _removeRecord(record: IslandTreeRecord) {
        record.entries.forEach(entry => {
            if (entry.tree) this._releaseTree(entry.tree);
            if (entry.retiringTree) this._releaseTree(entry.retiringTree);
            entry.tree = null;
            entry.retiringTree = null;
        });
        record.group.removeFromParent();
        record.group.clear();
        this._records.delete(record.key);
    }

    private _prunePool(maxTotal: number) {
        let remaining = Math.max(0, Math.floor(maxTotal));
        Array.from(this._pool.entries()).forEach(([key, pool]) => {
            if (pool.length > remaining) {
                pool.splice(remaining).forEach(tree => {
                    tree.mixer?.stopAllAction();
                    tree.removeFromParent();
                });
            }
            remaining -= Math.min(remaining, pool.length);
            if (pool.length === 0) this._pool.delete(key);
        });
    }

    private _clearPool() {
        this._pool.forEach(pool => pool.forEach(tree => {
            tree.mixer?.stopAllAction();
            tree.removeFromParent();
        }));
        this._pool.clear();
    }

    dispose() {
        this.clearRuntime(true);
        this.removeFromParent();
    }
}
