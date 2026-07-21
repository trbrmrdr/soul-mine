import {
    BufferGeometry,
    Camera,
    Color,
    ConeGeometry,
    CylinderGeometry,
    Float32BufferAttribute,
    Group,
    InstancedMesh,
    Matrix4,
    MeshBasicMaterial,
    Points,
    PointsMaterial,
    Quaternion,
    Vector3,
} from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils";

import TreeObject from "../Three/Three";
import {
    ChunkLayerTraceView,
    type ChunkLayerTraceCell,
} from "../WorldField/ChunkLayerTraceView";
import { stableSpawnRank } from "../WorldGeneration/SeamlessSpawnContract";
import { getTreeSpeciesCatalogItem } from "./TreeSpeciesCatalog";
import { TreeDensityField } from "./TreeDensityField";
import { applyTreeFadeCurve as applyFadeCurve } from "./TreeFadeMath";
import type { TreeAssetModel, TreeAssetTier } from "./TreeAssetRegistry";
import type { TreeSchematicPointVisitor } from "./TreeChunkRepresentation";
import {
    computeSurfaceRepresentationWeight,
    resolveSurfaceVerticalLod,
    resolveTreeEffectiveAssetTier,
    type SurfaceVerticalLod,
} from "./TreeSurfaceLodPolicy";
import type { TreeGroundLayerSource, TreeGroundRecordSource } from "./TreeWorldLayerAdapter";
import type {
    TreesChunkWindowState,
    TreesWorldChunkView,
    TreesWorldContext,
} from "./TreesWorldContext";
import { WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS } from "./WorldVisualLabDebugColors";
import type { TreeSpeciesCalibration, WorldVisualLabConfig } from "./WorldVisualLabConfig";

export type TreeLodBand = "near" | "mid" | "far" | "preload";

export type TreeLodModel = TreeAssetModel;

export type TreeLodDebugChunk = {
    key: string;
    chunkX: number;
    chunkZ: number;
    centerX: number;
    centerZ: number;
    size: number;
    band: TreeLodBand;
    fade: number;
    instances: number;
    readyInstances: number;
    assetFade: number;
};

type TreeEntry = {
    id: number;
    rank: number;
    speciesId: string;
    model: TreeLodModel | null;
    fullTier: TreeAssetTier | null;
    fieldX: number;
    fieldZ: number;
    localHeight: number;
    scale: number;
    rootOffset: number;
    yaw: number;
    color: Color;
    full: TreeObject | null;
    fullAsset: GLTF | null;
    assetFade: number;
    retiringFull: TreeObject | null;
    retiringFade: number;
};

type TreeChunkRecord = {
    id: string;
    sourceKey: string;
    chunkX: number;
    chunkZ: number;
    centerX: number;
    centerZ: number;
    size: number;
    revision: number;
    band: TreeLodBand;
    group: Group;
    entries: TreeEntry[];
    proxy: InstancedMesh | null;
    fade: number;
    targetFade: number;
    detailFade: number;
    targetDetailFade: number;
    retained: boolean;
};

const UP = new Vector3(0, 1, 0);

function hash01(x: number, z: number, seed: number, salt = 0) {
    let h = Math.imul((x | 0) ^ seed, 0x45d9f3b);
    h = Math.imul(h ^ (z | 0), 0x45d9f3b);
    h = Math.imul(h ^ salt, 0x45d9f3b);
    h ^= h >>> 16;
    return (h >>> 0) / 0xffffffff;
}

function treeColor(speciesId: string) {
    if (speciesId.includes("yellow")) return new Color(0xb7c94c);
    if (speciesId.includes("red")) return new Color(0xa94f43);
    if (speciesId.includes("blue")) return new Color(0x596fb7);
    if (speciesId.includes("pink")) return new Color(0xc574a8);
    if (speciesId.includes("white")) return new Color(0xc8d2c5);
    return new Color(0x4f8a55);
}

function advanceFade(value: number, target: number, delta: number, duration: number) {
    if (value === target) return value;
    const step = Math.max(0, delta) / Math.max(0.0001, duration);
    return target > value ? Math.min(target, value + step) : Math.max(target, value - step);
}

/** Shared presentation policy for ground and IslandField tree adapters. */
export function resolveTreeRuntimeScale(
    id: number,
    speciesId: string,
    preset: TreeSpeciesCalibration | undefined,
    config: WorldVisualLabConfig["trees"],
) {
    const catalog = getTreeSpeciesCatalogItem(speciesId);
    // Production-путь — банальный прямой скейл: общий scale × множитель группы.
    // Метрика лаборатории калибровки (meters_per_world_unit) сюда не течёт.
    if (!config.use_species_scale || !preset) {
        return config.scale * (catalog.provider === "seedthree"
            ? config.scale_seedthree
            : config.scale_soulmine);
    }
    const metersPerUnit = Math.max(0.001, config.calibration.meters_per_world_unit);
    const normalizedScale = preset.target_height_m / metersPerUnit / Math.max(0.0001, catalog.nativeHeight);
    const variationK = stableSpawnRank(id, config.density_seed + 4021);
    const variation = preset.generation_scale_min
        + (preset.generation_scale_max - preset.generation_scale_min) * variationK;
    return normalizedScale * preset.individual_scale * variation * config.scale;
}

function createLowPolyTreeGeometry() {
    const trunk = new CylinderGeometry(0.09, 0.15, 0.36, 5, 1, false);
    trunk.translate(0, 0.18, 0);
    const lowerCanopy = new ConeGeometry(0.5, 0.64, 6, 1, false);
    lowerCanopy.translate(0, 0.57, 0);
    const upperCanopy = new ConeGeometry(0.34, 0.56, 6, 1, false);
    upperCanopy.translate(0, 0.72, 0);
    const geometry = mergeGeometries([trunk, lowerCanopy, upperCanopy], false) ?? new BufferGeometry();
    trunk.dispose();
    lowerCanopy.dispose();
    upperCanopy.dispose();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    geometry.name = "TreeFarLowPolyProxy";
    return geometry;
}

const TREE_DEBUG_COLORS: Record<TreeLodBand, Color> = {
    near: new Color(WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.near.solid),
    mid: new Color(WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.mid.solid),
    far: new Color(WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.far.solid),
    preload: new Color(WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.preload.solid),
};

function createEmptyDebugGeometry(name: string) {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute([], 3));
    geometry.setAttribute("color", new Float32BufferAttribute([], 3));
    geometry.computeBoundingSphere();
    geometry.name = name;
    return geometry;
}

export class TreeChunkLodRenderer extends Group implements TreeGroundLayerSource {
    /** Planned cells текущего окна до density/budget; читается snapshot adapter-ом. */
    plannedCellCount = 0;
    /** Cumulative счётчик немедленных освобождений (owner Off / palette / topology / dispose). */
    forcedReleaseRecords = 0;

    readonly runtime = {
        active_chunks: 0,
        near_chunks: 0,
        mid_chunks: 0,
        far_chunks: 0,
        preload_chunks: 0,
        instances: 0,
        full_models: 0,
        pooled_models: 0,
        proxies: 0,
        waiting_assets: 0,
        transitions: 0,
        fade_progress: "idle",
        data_window_limited: false,
        near_window: "3×3",
        mid_window: "5×5",
        far_window: "7×7",
        preload_window: "9×9",
        ground_mask_source: "Off",
        vertical_lod: "Off",
        altitude_world: 0,
        altitude_cells: 0,
        vertical_detail: 1,
        animated_models: 0,
        shadow_casters: 0,
    };

    private readonly _density = new TreeDensityField();
    private readonly _records = new Map<string, TreeChunkRecord>();
    private readonly _emptyRecordIds = new Set<string>();
    private readonly _treePool = new Map<string, TreeObject[]>();
    private readonly _proxyGeometry = createLowPolyTreeGeometry();
    private readonly _debugRoot = new Group();
    private readonly _chunkTrace = new ChunkLayerTraceView("TreeChunkLodLayoutTrace");
    private readonly _debugPoints = new Points(
        createEmptyDebugGeometry("TreeChunkLodDebugPoints"),
        new PointsMaterial({ vertexColors: true, size: 5, sizeAttenuation: false, depthTest: false, depthWrite: false }),
    );
    private readonly _position = new Vector3();
    private readonly _scale = new Vector3();
    private readonly _quaternion = new Quaternion();
    private readonly _matrix = new Matrix4();
    private readonly _fieldShift = new Vector3();
    private readonly _worldOrigin = new Vector3();
    private readonly _cameraPosition = new Vector3();
    private readonly _windowState: TreesChunkWindowState = {
        chunkSize: 1,
        windowSize: 1,
        centerChunkX: 0,
        centerChunkZ: 0,
        centerFieldX: 0,
        centerFieldZ: 0,
    };
    private _layoutKey = "";
    private _paletteKey = "";
    private _speciesIds: string[] = [];
    private _verticalLod: SurfaceVerticalLod = "near";
    private _debugGeometryKey = "";
    private _cleared = true;
    // Кадровое состояние пространственной каймы: непрерывный центр окна в field
    // координатах (= -flowOffset) и ширина/край в чанках. Не входит в layout key.
    private _frameCenterFieldX = 0;
    private _frameCenterFieldZ = 0;
    private _frameChunkSize = 1;
    private _frameFadeBandCh = 0;
    private _frameFarEdgeCh = 0.5;
    private _lastRetainedEntryCount = 0;

    constructor() {
        super();
        this.name = "TreeChunkLodRenderer";
        this._debugRoot.name = "TreeChunkLodGroundDebug";
        this._debugPoints.name = "TreeChunkLodCandidates";
        this._debugPoints.frustumCulled = false;
        this._debugPoints.renderOrder = 1001;
        this._debugRoot.add(this._chunkTrace, this._debugPoints);
        this.add(this._debugRoot);
        this.visible = false;
    }

    update(
        delta: number,
        world: TreesWorldContext,
        config: WorldVisualLabConfig["trees"],
        models: TreeLodModel[],
        speciesIds: readonly string[],
        camera: Camera | null = null,
    ) {
        const productionEnabled = config.chunk_lod_enabled && config.enabled && config.count > 0;
        const debugEnabled = config.lod_debug;
        const enabled = productionEnabled || debugEnabled;
        this.runtime.ground_mask_source = config.ground_mask_mode === "off"
            ? "Off"
            : !world.available
                ? "Off · Tree Density (neutral world)"
                : world.isGroundHeightMaskAvailable() ? "Ready" : "Morph Height Alpha off";
        if (!enabled) {
            this.clearRecords(true);
            this._verticalLod = "near";
            this.runtime.vertical_lod = "Off";
            this.runtime.altitude_world = 0;
            this.runtime.altitude_cells = 0;
            this.runtime.vertical_detail = 1;
            return;
        }

        this._syncVerticalLod(world, config, camera);

        const layoutKey = this._getLayoutKey(world, config);
        if (layoutKey !== this._layoutKey) {
            this.clearRecords();
            this._layoutKey = layoutKey;
        }
        this._cleared = false;
        this.visible = true;

        world.getOriginPosition(this._worldOrigin);
        world.getFlowOffset(this._fieldShift);
        this.position.set(
            this._worldOrigin.x + this._fieldShift.x,
            this._worldOrigin.y,
            this._worldOrigin.z + this._fieldShift.z,
        );

        // worldToFieldXZ(origin) == -getFieldShiftWorld(): непрерывный центр окна
        // без ожидания дискретного rebuildChunkWindow.
        this._frameChunkSize = Math.max(0.0001, world.getChunkWindowState(this._windowState).chunkSize);
        this._frameCenterFieldX = -this._fieldShift.x;
        this._frameCenterFieldZ = -this._fieldShift.z;
        this._frameFarEdgeCh = config.far_chunks + 0.5;
        this._frameFadeBandCh = Math.min(Math.max(0, config.fade_band_ch), this._frameFarEdgeCh);

        const desired = this._collectDesiredChunks(world, config);
        this.plannedCellCount = desired.size;
        this._syncPlannedChunkTrace(desired, world, config);
        if (!productionEnabled) {
            if (this._records.size > 0 || this._emptyRecordIds.size > 0) {
                this._clearProductionRecords();
            }
            this._syncRuntime(world, config);
            this._syncDebugGeometry(config);
            return;
        }

        this._syncPalette(speciesIds, config);
        this._syncRecords(desired, world, config);
        this._syncPresentation(config);
        this._syncModelAvailability(models, config);
        this._records.forEach(record => this._syncRecordRepresentation(record, config));
        this._updateRecords(Math.min(0.1, Math.max(0, delta)), config);
        this._prunePool(Math.max(0, Math.floor(config.count)));
        this._syncRuntime(world, config);
        this._syncDebugGeometry(config);
    }

    getDemandedSpeciesIds() {
        const demanded = new Set<string>();
        this._records.forEach(record => record.entries.forEach(entry => demanded.add(entry.speciesId)));
        return Array.from(demanded);
    }

    sampleDensityAtField(
        fieldX: number,
        fieldZ: number,
        chunkSize: number,
        config: WorldVisualLabConfig["trees"],
        world: TreesWorldContext,
    ) {
        return this._sampleDistributionDensity(fieldX, fieldZ, chunkSize, config, world);
    }

    sampleOwnDensityAtField(
        fieldX: number,
        fieldZ: number,
        chunkSize: number,
        config: WorldVisualLabConfig["trees"],
    ) {
        return this._density.sample(fieldX, fieldZ, chunkSize, config);
    }

    getDebugChunks(): TreeLodDebugChunk[] {
        return Array.from(this._records.values()).map(record => ({
            key: record.sourceKey,
            chunkX: record.chunkX,
            chunkZ: record.chunkZ,
            centerX: record.centerX,
            centerZ: record.centerZ,
            size: record.size,
            band: this._getDebugBand(record),
            fade: record.fade,
            instances: record.entries.length,
            readyInstances: record.entries.filter(entry => entry.model != null).length,
            assetFade: record.entries.length > 0
                ? record.entries.reduce((sum, entry) => sum + entry.assetFade, 0) / record.entries.length
                : 1,
        }));
    }

    forEachDebugPoint(visitor: (fieldX: number, fieldZ: number, band: TreeLodBand, fade: number, ready: boolean) => void) {
        this._records.forEach(record => {
            record.entries.forEach(entry => visitor(
                entry.fieldX,
                entry.fieldZ,
                this._getDebugBand(record),
                record.fade * entry.assetFade,
                entry.model != null,
            ));
        });
    }

    /** Read-only topology revision наземного слоя для WorldLayerSnapshot adapter. */
    getTopologyRevision(): string {
        return this._layoutKey;
    }

    /** Read-only обход retained records; consumers не мутируют record. */
    forEachRetainedRecord(visitor: (record: TreeGroundRecordSource) => void) {
        this._records.forEach(record => visitor(record));
    }

    /** Asset-free точки из уже принятых production records; GLTF не обходятся. */
    forEachSchematicPoint(
        visitor: TreeSchematicPointVisitor,
        config: WorldVisualLabConfig["trees"],
    ) {
        this._records.forEach(record => {
            const presence = record.retained
                ? 1
                : applyFadeCurve(record.fade, config.fade_curve);
            record.entries.forEach(entry => visitor(
                entry.fieldX,
                entry.localHeight + entry.rootOffset,
                entry.fieldZ,
                record.band,
                presence,
                this._density.sample(entry.fieldX, entry.fieldZ, record.size, config),
            ));
        });
    }

    clearRecords(releasePool = false) {
        if (this._cleared && (!releasePool || this._treePool.size === 0)) return;
        this.plannedCellCount = 0;
        this._clearProductionRecords();
        if (releasePool) this._clearPool();
        this._chunkTrace.hide();
        this._debugRoot.visible = false;
        this.visible = false;
        this._cleared = true;
    }

    private _clearProductionRecords() {
        // Немедленное снятие ещё видимой записи - forced release (owner Off,
        // смена palette/topology, dispose); обычный выход из окна сюда не попадает.
        this._records.forEach(record => {
            if (record.fade > 0.0001) this.forcedReleaseRecords++;
        });
        this._records.forEach(record => this._disposeRecord(record));
        this._records.clear();
        this._emptyRecordIds.clear();
        this._lastRetainedEntryCount = 0;
        this._resetDebugGeometry();
        this._syncRuntimeEmpty();
    }

    private _clearPool(predicate: ((key: string) => boolean) | null = null) {
        if (this._treePool.size === 0) return;
        Array.from(this._treePool.entries()).forEach(([key, pool]) => {
            if (predicate && !predicate(key)) return;
            pool.forEach(tree => {
                tree.mixer?.stopAllAction();
                tree.visible = false;
                tree.removeFromParent();
            });
            this._treePool.delete(key);
        });
    }

    private _prunePool(maxTotal: number) {
        let remaining = Math.max(0, maxTotal);
        this._treePool.forEach((pool, key) => {
            if (remaining <= 0) {
                pool.splice(0).forEach(tree => {
                    tree.mixer?.stopAllAction();
                    tree.removeFromParent();
                });
                this._treePool.delete(key);
                return;
            }
            if (pool.length > remaining) {
                pool.splice(0, pool.length - remaining).forEach(tree => {
                    tree.mixer?.stopAllAction();
                    tree.removeFromParent();
                });
            }
            remaining -= pool.length;
            if (pool.length === 0) this._treePool.delete(key);
        });
    }

    releaseProvider(provider: "soulmine" | "seedthree") {
        const isProviderSpecies = (id: string) => provider === "seedthree"
            ? id.startsWith("seedthree-")
            : !id.startsWith("seedthree-");
        this._records.forEach(record => record.entries.forEach(entry => {
            if (!isProviderSpecies(entry.speciesId)) return;
            if (entry.full) this._releaseFullTree(entry.full);
            if (entry.retiringFull) this._releaseFullTree(entry.retiringFull);
            entry.full = null;
            entry.fullAsset = null;
            entry.fullTier = null;
            entry.retiringFull = null;
            entry.retiringFade = 0;
            entry.model = null;
            entry.assetFade = 0;
        }));
        this._clearPool(key => isProviderSpecies(key.split("@")[0]));
    }

    dispose() {
        this.clearRecords(true);
        this._proxyGeometry.dispose();
        this._chunkTrace.dispose();
        this._debugPoints.geometry.dispose();
        (this._debugPoints.material as PointsMaterial).dispose();
        this.clear();
    }

    private _getLayoutKey(world: TreesWorldContext, config: WorldVisualLabConfig["trees"]) {
        const window = world.getChunkWindowState(this._windowState);
        const groundMaskMode = world.available ? config.ground_mask_mode : "off";
        return [
            config.enabled ? 1 : 0,
            config.count,
            config.clear_radius_ch.toFixed(3),
            config.density_enabled ? 1 : 0,
            groundMaskMode,
            groundMaskMode === "off" ? "-" : world.getGroundHeightMaskRevision(),
            config.density_seed,
            config.density_scale_ch.toFixed(3),
            config.density_coverage.toFixed(3),
            config.density_softness.toFixed(3),
            window.chunkSize,
            window.windowSize,
        ].join("|");
    }

    private _syncVerticalLod(
        world: TreesWorldContext,
        config: WorldVisualLabConfig["trees"],
        camera: Camera | null,
    ) {
        if (!config.vertical_lod.enabled || !camera) {
            this._verticalLod = "near";
            this.runtime.vertical_lod = config.vertical_lod.enabled ? "No camera" : "Off";
            this.runtime.altitude_world = 0;
            this.runtime.altitude_cells = 0;
            this.runtime.vertical_detail = 1;
            return;
        }
        camera.getWorldPosition(this._cameraPosition);
        const surfaceY = world.sampleHeightWorld(this._cameraPosition);
        const altitudeWorld = Math.max(0, this._cameraPosition.y - surfaceY);
        const chunkSize = world.getChunkWindowState(this._windowState).chunkSize;
        const altitudeCells = altitudeWorld / Math.max(0.0001, chunkSize);
        this._verticalLod = resolveSurfaceVerticalLod(
            altitudeCells,
            this._verticalLod,
            config.vertical_lod,
        );
        this.runtime.vertical_lod = this._verticalLod;
        this.runtime.altitude_world = altitudeWorld;
        this.runtime.altitude_cells = altitudeCells;
        this.runtime.vertical_detail = computeSurfaceRepresentationWeight(altitudeCells, config.vertical_lod);
    }

    private _syncPalette(speciesIds: readonly string[], config: WorldVisualLabConfig["trees"]) {
        const uniqueIds = Array.from(new Set(speciesIds));
        const key = uniqueIds.join("|");
        if (key === this._paletteKey) return;
        this._paletteKey = key;
        this._speciesIds = uniqueIds;
        this._emptyRecordIds.clear();
        if (!uniqueIds.length) {
            this._clearProductionRecords();
            return;
        }
        this._records.forEach(record => record.entries.forEach(entry => {
            const nextId = uniqueIds[Math.floor(
                stableSpawnRank(entry.id, config.density_seed + 3761) * uniqueIds.length,
            ) % uniqueIds.length];
            if (nextId === entry.speciesId) return;
            if (entry.full) this._releaseFullTree(entry.full);
            if (entry.retiringFull) this._releaseFullTree(entry.retiringFull);
            entry.full = null;
            entry.fullAsset = null;
            entry.fullTier = null;
            entry.retiringFull = null;
            entry.retiringFade = 0;
            entry.model = null;
            entry.assetFade = 0;
            entry.speciesId = nextId;
            entry.color = treeColor(nextId);
        }));
    }

    private _syncPresentation(config: WorldVisualLabConfig["trees"]) {
        this._records.forEach(record => record.entries.forEach(entry => {
            const preset = config.species[entry.speciesId];
            entry.scale = this._getRuntimeScale(entry.id, entry.speciesId, preset, config);
            entry.rootOffset = config.root_offset + (
                config.use_species_scale && preset
                    ? preset.root_offset_m / Math.max(0.001, config.calibration.meters_per_world_unit)
                    : 0
            );
        }));
    }

    private _collectDesiredChunks(world: TreesWorldContext, config: WorldVisualLabConfig["trees"]) {
        const desired = new Map<string, { chunk: TreesWorldChunkView; band: TreeLodBand }>();
        const maxRadius = config.far_chunks + config.preload_chunks;
        const window = world.getChunkWindowState(this._windowState);
        const cx = window.centerChunkX;
        const cz = window.centerChunkZ;
        world.forEachChunk(chunk => {
            const distance = Math.max(Math.abs(chunk.chunkX - cx), Math.abs(chunk.chunkZ - cz));
            if (distance > maxRadius) return;
            const band: TreeLodBand = distance <= config.near_chunks
                ? "near"
                : distance <= config.mid_chunks
                    ? "mid"
                    : distance <= config.far_chunks ? "far" : "preload";
            desired.set(`${chunk.key}@${chunk.revision}`, { chunk, band });
        });
        return desired;
    }

    private _syncPlannedChunkTrace(
        desired: Map<string, { chunk: TreesWorldChunkView; band: TreeLodBand }>,
        world: TreesWorldContext,
        config: WorldVisualLabConfig["trees"],
    ) {
        if (!config.lod_debug) {
            this._chunkTrace.hide();
            return;
        }
        const cells: ChunkLayerTraceCell[] = Array.from(desired.entries()).map(([key, { chunk, band }]) => ({
            key,
            centerX: chunk.centerX,
            centerZ: chunk.centerZ,
            size: chunk.size,
            color: WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS[band].solid,
        }));
        const stateKey = Array.from(desired.entries())
            .map(([key, { band }]) => `${key}:${band}`)
            .sort()
            .join("|");
        const chunkSize = world.getChunkWindowState(this._windowState).chunkSize;
        const yOffset = Math.max(0.03, chunkSize * 0.0015)
            + config.lod_debug_height_offset;
        this._chunkTrace.updateCells(true, cells, {
            stateKey,
            yOffset,
            sampleHeight: (x, z) => world.sampleHeightField(x, z),
        });
        // Объём vertical LOD теми же tier-токенами: рамки+перекрестия уровней
        // над центром окна (канон «Единообразие owner-групп»).
        const verticalLod = config.vertical_lod;
        if (verticalLod.enabled && cells.length > 0) {
            let minX = Infinity;
            let maxX = -Infinity;
            let minZ = Infinity;
            let maxZ = -Infinity;
            cells.forEach((cell) => {
                minX = Math.min(minX, cell.centerX);
                maxX = Math.max(maxX, cell.centerX);
                minZ = Math.min(minZ, cell.centerZ);
                maxZ = Math.max(maxZ, cell.centerZ);
            });
            const centerX = (minX + maxX) * 0.5;
            const centerZ = (minZ + maxZ) * 0.5;
            this._chunkTrace.updateVerticalLevels(
                [
                    { id: "near_end", height: verticalLod.near_end_cells * chunkSize, color: WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.near.solid, alpha: 0.85 },
                    { id: "fit_end", height: verticalLod.fit_end_cells * chunkSize, color: WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.mid.solid, alpha: 0.6 },
                    { id: "far_end", height: verticalLod.far_end_cells * chunkSize, color: WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.far.solid, alpha: 0.4 },
                ],
                (config.far_chunks + 0.5) * chunkSize,
                world.sampleHeightField(centerX, centerZ) + yOffset,
                centerX,
                centerZ,
            );
        } else {
            this._chunkTrace.updateVerticalLevels([], 0, 0, 0, 0);
        }
    }

    private _syncRecords(
        desired: Map<string, { chunk: TreesWorldChunkView; band: TreeLodBand }>,
        world: TreesWorldContext,
        config: WorldVisualLabConfig["trees"],
    ) {
        const newRecords: TreeChunkRecord[] = [];
        this._emptyRecordIds.forEach(id => {
            if (!desired.has(id)) this._emptyRecordIds.delete(id);
        });
        this._records.forEach(record => {
            record.retained = false;
            record.targetFade = 0;
        });
        desired.forEach(({ chunk, band }, id) => {
            let record = this._records.get(id);
            if (!record) {
                if (this._emptyRecordIds.has(id)) return;
                record = this._createRecord(id, chunk, band, world, config);
                if (record.entries.length === 0) {
                    this._emptyRecordIds.add(id);
                    return;
                }
                this._records.set(id, record);
                newRecords.push(record);
            } else if (record.band !== band) {
                record.band = band;
                this._syncRecordRepresentation(record, config);
            }
            record.retained = true;
            // Preload prepares deterministic identities and assets but never draws
            // a visible placeholder at the edge of the world.
            record.targetFade = band === "preload" ? 0 : 1;
        });
        this._trimNewRecordsToBudget(newRecords, config.count);
        newRecords.forEach(record => {
            if (record.entries.length === 0) {
                this._records.delete(record.id);
                this._emptyRecordIds.add(record.id);
                return;
            }
            this.add(record.group);
            this._syncRecordRepresentation(record, config);
        });
        let retainedEntryCount = 0;
        this._records.forEach(record => {
            if (record.retained) retainedEntryCount += record.entries.length;
        });
        // Бюджет освободился и не был разобран новыми клетками в этом же кадре:
        // сбрасываем кэш «пустых по бюджету» клеток, иначе они остаются лысыми
        // до выхода из окна, а весь лес скапливается позади полёта.
        if (retainedEntryCount < this._lastRetainedEntryCount) this._emptyRecordIds.clear();
        this._lastRetainedEntryCount = retainedEntryCount;
    }

    private _createRecord(
        id: string,
        chunk: TreesWorldChunkView,
        band: TreeLodBand,
        world: TreesWorldContext,
        config: WorldVisualLabConfig["trees"],
    ): TreeChunkRecord {
        const group = new Group();
        group.name = `tree_chunk_${chunk.key}`;
        const entries = this._createEntries(chunk, world, config);
        const fullVisible = this._usesFullRepresentation(band, config);
        const record: TreeChunkRecord = {
            id,
            sourceKey: chunk.key,
            chunkX: chunk.chunkX,
            chunkZ: chunk.chunkZ,
            centerX: chunk.centerX,
            centerZ: chunk.centerZ,
            size: chunk.size,
            revision: chunk.revision,
            band,
            group,
            entries,
            proxy: null,
            fade: 0,
            targetFade: band === "preload" ? 0 : 1,
            detailFade: fullVisible ? 1 : 0,
            targetDetailFade: fullVisible ? 1 : 0,
            retained: true,
        };
        return record;
    }

    private _createEntries(
        chunk: TreesWorldChunkView,
        world: TreesWorldContext,
        config: WorldVisualLabConfig["trees"],
    ) {
        if (config.count <= 0) return [];
        const speciesIds = this._speciesIds;
        if (speciesIds.length === 0) return [];
        const window = world.getChunkWindowState(this._windowState);
        const dataRadius = Math.max(0, Math.floor((window.windowSize - 1) * 0.5));
        const effectiveRadius = Math.max(0, Math.min(config.far_chunks, dataRadius));
        const cells = Math.max(1, (effectiveRadius * 2 + 1) ** 2);
        const groundMaskMode = world.available ? config.ground_mask_mode : "off";
        const usesOwnDensity = groundMaskMode !== "replace" && config.density_enabled;
        const expectedDensity = usesOwnDensity ? Math.max(0.1, config.density_coverage) : 1;
        const candidates = Math.max(1, Math.ceil(config.count / cells / expectedDensity));
        const acceptance = Math.min(1, config.count / Math.max(1, cells * candidates * expectedDensity));
        const clearRadius = config.clear_radius_ch * chunk.size;
        const centerX = window.centerFieldX;
        const centerZ = window.centerFieldZ;
        const entries: TreeEntry[] = [];
        for (let slot = 0; slot < candidates; slot++) {
            const canonicalId = ((chunk.chunkX * 73856093) ^ (chunk.chunkZ * 19349663) ^ (slot * 83492791)) | 0;
            if (stableSpawnRank(canonicalId, config.density_seed + 1709) > acceptance) continue;
            const fieldX = chunk.centerX + (hash01(chunk.chunkX, chunk.chunkZ, config.density_seed, slot * 7 + 1) - 0.5) * chunk.size * 0.9;
            const fieldZ = chunk.centerZ + (hash01(chunk.chunkX, chunk.chunkZ, config.density_seed, slot * 7 + 2) - 0.5) * chunk.size * 0.9;
            if (Math.max(Math.abs(fieldX - centerX), Math.abs(fieldZ - centerZ)) < clearRadius) continue;
            const density = this._sampleDistributionDensity(fieldX, fieldZ, chunk.size, config, world);
            if (stableSpawnRank(canonicalId, config.density_seed + 2903) > density) continue;
            const speciesId = speciesIds[Math.floor(hash01(chunk.chunkX, chunk.chunkZ, config.density_seed, slot * 7 + 3) * speciesIds.length) % speciesIds.length];
            const preset = config.species[speciesId];
            const scale = this._getRuntimeScale(canonicalId, speciesId, preset, config);
            const rootOffset = config.root_offset + (
                config.use_species_scale && preset
                    ? preset.root_offset_m / Math.max(0.001, config.calibration.meters_per_world_unit)
                    : 0
            );
            entries.push({
                id: canonicalId,
                rank: stableSpawnRank(canonicalId, config.density_seed + 4973),
                speciesId,
                model: null,
                fullTier: null,
                fieldX,
                fieldZ,
                localHeight: world.sampleHeightField(fieldX, fieldZ),
                scale,
                rootOffset,
                yaw: hash01(chunk.chunkX, chunk.chunkZ, config.density_seed, slot * 7 + 4) * Math.PI * 2,
                color: treeColor(speciesId),
                full: null,
                fullAsset: null,
                assetFade: 0,
                retiringFull: null,
                retiringFade: 0,
            });
        }
        return entries;
    }

    private _sampleDistributionDensity(
        fieldX: number,
        fieldZ: number,
        chunkSize: number,
        config: WorldVisualLabConfig["trees"],
        world: TreesWorldContext,
    ) {
        const groundMaskMode = world.available ? config.ground_mask_mode : "off";
        const ownDensity = groundMaskMode === "replace"
            ? 1
            : this._density.sample(fieldX, fieldZ, chunkSize, config);
        const groundDensity = groundMaskMode === "off"
            ? 1
            : world.sampleGroundHeightMaskAtField(fieldX, fieldZ);
        if (groundMaskMode === "replace") return groundDensity;
        if (groundMaskMode === "multiply") return ownDensity * groundDensity;
        return ownDensity;
    }

    private _trimNewRecordsToBudget(newRecords: TreeChunkRecord[], budget: number) {
        const newSet = new Set(newRecords);
        let retainedCount = 0;
        this._records.forEach(record => {
            if (record.retained && !newSet.has(record)) retainedCount += record.entries.length;
        });
        const allowedNew = Math.max(0, Math.floor(budget) - retainedCount);
        const ranked = newRecords
            .flatMap(record => record.entries.map(entry => ({ record, entry })))
            .sort((a, b) => a.entry.rank - b.entry.rank);
        const keep = new Set(ranked.slice(0, allowedNew).map(item => item.entry));
        newRecords.forEach(record => {
            record.entries = record.entries.filter(entry => keep.has(entry));
        });
    }

    private _getRuntimeScale(
        id: number,
        speciesId: string,
        preset: TreeSpeciesCalibration | undefined,
        config: WorldVisualLabConfig["trees"],
    ) {
        return resolveTreeRuntimeScale(id, speciesId, preset, config);
    }

    private _usesFullRepresentation(band: TreeLodBand, config: WorldVisualLabConfig["trees"]) {
        return band === "near"
            || band === "mid"
            || (!config.far_proxy_enabled && (band === "far" || band === "preload"));
    }

    private _getEffectiveTier(band: TreeLodBand): TreeAssetTier {
        return resolveTreeEffectiveAssetTier(band, this._verticalLod);
    }

    private _getDebugBand(record: TreeChunkRecord): TreeLodBand {
        return record.band === "preload" ? "preload" : this._getEffectiveTier(record.band);
    }

    private _getTierAsset(model: TreeLodModel, tier: TreeAssetTier) {
        return model.lods?.[tier] ?? model.gltf;
    }

    private _syncModelAvailability(models: TreeLodModel[], config: WorldVisualLabConfig["trees"]) {
        const byName = new Map(models.map(model => [model.name, model]));
        const changed = new Set<TreeChunkRecord>();
        this._records.forEach(record => {
            record.entries.forEach(entry => {
                const model = byName.get(entry.speciesId);
                if (!model || entry.model === model) return;
                entry.model = model;
                changed.add(record);
            });
        });
        changed.forEach(record => this._syncRecordRepresentation(record, config));
    }

    private _syncRecordRepresentation(record: TreeChunkRecord, config: WorldVisualLabConfig["trees"]) {
        const fullVisible = this._usesFullRepresentation(record.band, config);
        // Preload owns stable identities and asset readiness, not scene clones.
        // The real GLTF is acquired from the pool only when the record reaches Far,
        // where record.fade is still zero and can reveal it without a pop.
        const shouldCreateFull = fullVisible && record.band !== "preload";
        const desiredTier = this._getEffectiveTier(record.band);
        record.targetDetailFade = fullVisible ? 1 : 0;
        if (shouldCreateFull) {
            record.entries.forEach(entry => {
                if (!entry.model) return;
                const desiredAsset = this._getTierAsset(entry.model, desiredTier);
                if (entry.full && entry.fullAsset !== desiredAsset) {
                    if (entry.retiringFull) this._releaseFullTree(entry.retiringFull);
                    entry.retiringFull = entry.full;
                    entry.retiringFade = 1;
                    entry.full = null;
                    entry.fullAsset = null;
                    entry.fullTier = null;
                }
                const isNewAsset = !entry.full;
                const tree = entry.full ??= this._createFullTree(entry, desiredTier, desiredAsset);
                if (!tree) return;
                entry.fullAsset = desiredAsset;
                entry.fullTier = desiredTier;
                if (isNewAsset) entry.assetFade = entry.retiringFull ? 0 : Math.min(entry.assetFade, 0);
                if (tree.parent !== record.group) record.group.add(tree);
                tree.visible = record.detailFade > 0.005;
                tree.scene.traverse(object => {
                    const mesh = object as any;
                    if (!mesh.isMesh) return;
                    mesh.castShadow = record.band === "near" && desiredTier === "near";
                    mesh.receiveShadow = record.band === "near" && desiredTier === "near";
                });
                entry.retiringFull?.scene.traverse(object => {
                    const mesh = object as any;
                    if (!mesh.isMesh) return;
                    mesh.castShadow = false;
                    mesh.receiveShadow = false;
                });
            });
        }
        if (config.far_proxy_enabled && !record.proxy && record.entries.length > 0) {
            const material = new MeshBasicMaterial({
                color: 0xffffff,
                vertexColors: false,
                transparent: false,
                depthWrite: true,
            });
            record.proxy = new InstancedMesh(this._proxyGeometry, material, record.entries.length);
            record.proxy.name = `${record.group.name}_far_proxy`;
            record.proxy.castShadow = false;
            record.proxy.receiveShadow = false;
            record.group.add(record.proxy);
        }
        if (!config.far_proxy_enabled && record.proxy) {
            record.proxy.removeFromParent();
            (record.proxy.material as MeshBasicMaterial).dispose();
            record.proxy = null;
        }
        if (record.proxy) record.proxy.visible = record.detailFade < 0.995;
        this._updateRecordVisuals(record, config);
    }

    private _createFullTree(entry: TreeEntry, tier: TreeAssetTier, asset: GLTF) {
        if (!entry.model) return null;
        const poolKey = `${entry.speciesId}@${tier}@${entry.model.revision}`;
        const pool = this._treePool.get(poolKey);
        const tree = pool?.pop() ?? new TreeObject(asset, entry.speciesId, entry.id);
        tree.userData.treePoolKey = poolKey;
        tree.id_in_arr = entry.id;
        tree.name = `tree_${entry.speciesId}_${entry.id}`;
        tree.scene.rotation.y = entry.yaw;
        tree.visible = true;
        tree.activeAction = null;
        tree.lastAction = null;
        tree.setAction();
        return tree;
    }

    private _releaseFullTree(tree: TreeObject) {
        tree.mixer?.stopAllAction();
        tree.visible = false;
        tree.removeFromParent();
        const poolKey = String(tree.userData.treePoolKey || tree.speciesId);
        const pool = this._treePool.get(poolKey) ?? [];
        pool.push(tree);
        this._treePool.set(poolKey, pool);
    }

    private _updateRecords(delta: number, config: WorldVisualLabConfig["trees"]) {
        const remove: string[] = [];
        this._records.forEach(record => {
            const previousFade = record.fade;
            const previousDetailFade = record.detailFade;
            record.fade = advanceFade(
                record.fade,
                record.targetFade,
                delta,
                record.targetFade > record.fade ? config.fade_in_s : config.fade_out_s,
            );
            record.detailFade = advanceFade(
                record.detailFade,
                record.targetDetailFade,
                delta,
                config.lod_crossfade_s,
            );
            let assetChanged = false;
            record.entries.forEach(entry => {
                if (entry.model && entry.assetFade < 1) {
                    const next = advanceFade(
                        entry.assetFade,
                        1,
                        delta,
                        entry.retiringFull ? config.lod_crossfade_s : config.fade_in_s,
                    );
                    assetChanged = assetChanged || next !== entry.assetFade;
                    entry.assetFade = next;
                }
                if (entry.retiringFull) {
                    const next = advanceFade(entry.retiringFade, 0, delta, config.lod_crossfade_s);
                    assetChanged = assetChanged || next !== entry.retiringFade;
                    entry.retiringFade = next;
                    if (next <= 0.0001) {
                        this._releaseFullTree(entry.retiringFull);
                        entry.retiringFull = null;
                    }
                }
            });
            if (!record.retained && record.fade <= 0.0001) {
                remove.push(record.id);
                return;
            }
            if (!this._usesFullRepresentation(record.band, config) && record.detailFade <= 0.0001) {
                record.entries.forEach(entry => {
                    if (entry.full) this._releaseFullTree(entry.full);
                    if (entry.retiringFull) this._releaseFullTree(entry.retiringFull);
                    entry.full = null;
                    entry.fullAsset = null;
                    entry.fullTier = null;
                    entry.retiringFull = null;
                    entry.retiringFade = 0;
                });
            }
            if (record.band === "preload" && record.fade <= 0.0001) {
                record.entries.forEach(entry => {
                    if (entry.full) this._releaseFullTree(entry.full);
                    if (entry.retiringFull) this._releaseFullTree(entry.retiringFull);
                    entry.full = null;
                    entry.fullAsset = null;
                    entry.fullTier = null;
                    entry.retiringFull = null;
                    entry.retiringFade = 0;
                });
            }
            if (Math.abs(record.fade - previousFade) > 0.0001
                || Math.abs(record.detailFade - previousDetailFade) > 0.0001
                || assetChanged) {
                this._updateRecordVisuals(record, config);
            }
            if (record.band === "near" && this._getEffectiveTier(record.band) === "near" && delta > 0) {
                record.entries.forEach(entry => entry.full?.mixer?.update(Math.min(0.05, delta)));
            }
        });
        remove.forEach(id => {
            const record = this._records.get(id);
            if (!record) return;
            this._disposeRecord(record);
            this._records.delete(id);
        });
    }

    /**
     * Пространственная кайма присутствия 0..1: полный размер до
     * `far_edge - fade_band_ch`, линейный спад к нулю на внешнем краю Far.
     * Считается от непрерывного центра окна, поэтому дерево на краю уже ≈0
     * и выход чанка из окна не даёт хлопка.
     */
    private _entryEdgeFade(fieldX: number, fieldZ: number) {
        const band = this._frameFadeBandCh;
        if (band <= 0) return 1;
        const distanceCh = Math.max(
            Math.abs(fieldX - this._frameCenterFieldX),
            Math.abs(fieldZ - this._frameCenterFieldZ),
        ) / this._frameChunkSize;
        if (distanceCh <= this._frameFarEdgeCh - band) return 1;
        return Math.max(0, Math.min(1, (this._frameFarEdgeCh - distanceCh) / band));
    }

    private _updateRecordVisuals(record: TreeChunkRecord, config: WorldVisualLabConfig["trees"]) {
        const fadeStrength = applyFadeCurve(record.fade, config.fade_curve);
        const fullStrength = applyFadeCurve(record.detailFade, config.fade_curve);
        {
            record.entries.forEach(entry => {
                const edgeStrength = applyFadeCurve(
                    this._entryEdgeFade(entry.fieldX, entry.fieldZ),
                    config.fade_curve,
                );
                const presence = fadeStrength * edgeStrength;
                const tree = entry.full;
                if (tree) {
                    const assetStrength = applyFadeCurve(entry.assetFade, config.fade_curve);
                    tree.visible = presence > 0.005 && fullStrength > 0.005 && assetStrength > 0.005;
                    tree.position.set(
                        entry.fieldX,
                        entry.localHeight - tree.oxy_three.y + entry.rootOffset,
                        entry.fieldZ,
                    );
                    const scale = Math.max(0.0001, entry.scale * presence * fullStrength * assetStrength);
                    tree.scene.scale.setScalar(scale);
                }
                const retiring = entry.retiringFull;
                if (retiring) {
                    const retireStrength = applyFadeCurve(entry.retiringFade, config.fade_curve);
                    // Grow-through: уходящая LOD-модель держит полный масштаб, пока
                    // входящая растёт, и исчезает по завершении crossfade — вместо
                    // одновременного сжатия/роста («пинч» читался как моргание).
                    retiring.visible = presence > 0.005 && fullStrength > 0.005 && retireStrength > 0.005;
                    retiring.position.set(
                        entry.fieldX,
                        entry.localHeight - retiring.oxy_three.y + entry.rootOffset,
                        entry.fieldZ,
                    );
                    const scale = Math.max(0.0001, entry.scale * presence * fullStrength);
                    retiring.scene.scale.setScalar(scale);
                }
            });
        }
        const proxy = record.proxy;
        if (!proxy) return;
        const proxyStrength = applyFadeCurve(1 - record.detailFade, config.fade_curve);
        proxy.visible = fadeStrength > 0.005 && proxyStrength > 0.005;
        record.entries.forEach((entry, index) => {
            const edgeStrength = applyFadeCurve(
                this._entryEdgeFade(entry.fieldX, entry.fieldZ),
                config.fade_curve,
            );
            const height = Math.max(0.0001, getTreeSpeciesCatalogItem(entry.speciesId).nativeHeight * entry.scale * fadeStrength * edgeStrength * proxyStrength);
            const width = Math.max(0.0001, height * 0.42);
            this._position.set(entry.fieldX, entry.localHeight + entry.rootOffset, entry.fieldZ);
            this._quaternion.setFromAxisAngle(UP, entry.yaw);
            this._scale.set(width, height, width);
            this._matrix.compose(this._position, this._quaternion, this._scale);
            proxy.setMatrixAt(index, this._matrix);
            proxy.setColorAt(index, entry.color);
        });
        proxy.instanceMatrix.needsUpdate = true;
        if (proxy.instanceColor) proxy.instanceColor.needsUpdate = true;
        proxy.computeBoundingSphere();
    }

    private _disposeRecord(record: TreeChunkRecord) {
        record.entries.forEach(entry => {
            if (entry.full) this._releaseFullTree(entry.full);
            if (entry.retiringFull) this._releaseFullTree(entry.retiringFull);
            entry.full = null;
            entry.fullAsset = null;
            entry.fullTier = null;
            entry.retiringFull = null;
            entry.retiringFade = 0;
        });
        if (record.proxy) {
            record.proxy.removeFromParent();
            (record.proxy.material as MeshBasicMaterial).dispose();
            record.proxy = null;
        }
        record.group.removeFromParent();
        record.group.clear();
    }

    private _syncDebugGeometry(config: WorldVisualLabConfig["trees"]) {
        this._debugRoot.visible = config.lod_debug;
        if (!this._debugRoot.visible) {
            this._debugGeometryKey = "off";
            return;
        }
        const key = Array.from(this._records.values())
            .map(record => {
                const assetFade = record.entries.length > 0
                    ? record.entries.reduce((sum, entry) => sum + entry.assetFade, 0) / record.entries.length
                    : 1;
                const ready = record.entries.filter(entry => entry.model != null).length;
                return `${record.id}:${this._getDebugBand(record)}:${record.entries.length}:${ready}:${Math.round(record.fade * 12)}:${Math.round(record.detailFade * 12)}:${Math.round(assetFade * 12)}`;
            })
            .sort()
            .join("|");
        if (key === this._debugGeometryKey) return;
        this._debugGeometryKey = key;

        const pointPositions: number[] = [];
        const pointColors: number[] = [];
        const pushPoint = (x: number, y: number, z: number, color: Color) => {
            pointPositions.push(x, y, z);
            pointColors.push(color.r, color.g, color.b);
        };

        this._records.forEach(record => {
            const lift = Math.max(0.03, record.size * 0.0015);
            record.entries.forEach(entry => {
                const entryStrength = applyFadeCurve(record.fade * entry.assetFade, config.fade_curve);
                const entryColor = entry.model
                    ? TREE_DEBUG_COLORS[this._getDebugBand(record)].clone().multiplyScalar(0.12 + entryStrength * 0.88)
                    : new Color(WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.waiting.solid);
                pushPoint(entry.fieldX, entry.localHeight + entry.rootOffset + lift * 2, entry.fieldZ, entryColor);
            });
        });

        const pointGeometry = createEmptyDebugGeometry("TreeChunkLodDebugPoints");
        pointGeometry.setAttribute("position", new Float32BufferAttribute(pointPositions, 3));
        pointGeometry.setAttribute("color", new Float32BufferAttribute(pointColors, 3));
        this._debugPoints.geometry.dispose();
        this._debugPoints.geometry = pointGeometry;
    }

    private _resetDebugGeometry() {
        this._debugGeometryKey = "";
        const position = this._debugPoints.geometry.getAttribute("position");
        if (!position || position.count === 0) return;
        const pointGeometry = createEmptyDebugGeometry("TreeChunkLodDebugPoints");
        this._debugPoints.geometry.dispose();
        this._debugPoints.geometry = pointGeometry;
    }

    private _syncRuntime(world: TreesWorldContext, config: WorldVisualLabConfig["trees"]) {
        this._syncRuntimeEmpty();
        this.runtime.active_chunks = this._records.size;
        const windowSize = world.getChunkWindowState(this._windowState).windowSize;
        this.runtime.data_window_limited = Math.floor((windowSize - 1) * 0.5) < config.far_chunks + config.preload_chunks;
        this.runtime.near_window = `${config.near_chunks * 2 + 1}×${config.near_chunks * 2 + 1}`;
        this.runtime.mid_window = `${config.mid_chunks * 2 + 1}×${config.mid_chunks * 2 + 1}`;
        this.runtime.far_window = `${config.far_chunks * 2 + 1}×${config.far_chunks * 2 + 1}`;
        const preloadRadius = config.far_chunks + config.preload_chunks;
        this.runtime.preload_window = `${preloadRadius * 2 + 1}×${preloadRadius * 2 + 1}`;
        const activeFadeValues: number[] = [];
        this._records.forEach(record => {
            this.runtime.instances += record.entries.length;
            if (record.band === "near") this.runtime.near_chunks++;
            if (record.band === "mid") this.runtime.mid_chunks++;
            if (record.band === "far") this.runtime.far_chunks++;
            if (record.band === "preload") this.runtime.preload_chunks++;
            const recordTransition = Math.abs(record.fade - record.targetFade) > 0.02
                || Math.abs(record.detailFade - record.targetDetailFade) > 0.02
                || record.entries.some(entry => entry.model != null && (
                    entry.assetFade < 0.98 || entry.retiringFull != null
                ));
            if (recordTransition) {
                this.runtime.transitions++;
                activeFadeValues.push(record.fade);
            }
            record.entries.forEach(entry => {
                if (entry.full) this.runtime.full_models++;
                if (entry.retiringFull) this.runtime.full_models++;
                if (entry.full && record.band === "near" && entry.fullTier === "near") {
                    this.runtime.animated_models++;
                    this.runtime.shadow_casters++;
                }
                if (!entry.model) this.runtime.waiting_assets++;
                else if (entry.assetFade < 0.98) activeFadeValues.push(entry.assetFade);
            });
            if (record.proxy?.visible) this.runtime.proxies += record.entries.length;
        });
        this.runtime.pooled_models = Array.from(this._treePool.values()).reduce((sum, pool) => sum + pool.length, 0);
        this.runtime.fade_progress = activeFadeValues.length > 0
            ? `${Math.round(Math.min(...activeFadeValues) * 100)}–${Math.round(Math.max(...activeFadeValues) * 100)}%`
            : "idle";
    }

    private _syncRuntimeEmpty() {
        this.runtime.active_chunks = 0;
        this.runtime.near_chunks = 0;
        this.runtime.mid_chunks = 0;
        this.runtime.far_chunks = 0;
        this.runtime.preload_chunks = 0;
        this.runtime.instances = 0;
        this.runtime.full_models = 0;
        this.runtime.pooled_models = 0;
        this.runtime.proxies = 0;
        this.runtime.waiting_assets = 0;
        this.runtime.transitions = 0;
        this.runtime.fade_progress = "idle";
        this.runtime.data_window_limited = false;
        this.runtime.animated_models = 0;
        this.runtime.shadow_casters = 0;
    }
}
