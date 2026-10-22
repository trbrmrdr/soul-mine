import {
    BufferGeometry,
    Camera,
    Color,
    ConeGeometry,
    CylinderGeometry,
    Float32BufferAttribute,
    Frustum,
    Group,
    InstancedMesh,
    Matrix4,
    MeshBasicMaterial,
    Points,
    PointsMaterial,
    Quaternion,
    Sphere,
    Vector3,
} from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils";

import TreeObject from "../Three/Three";
import { ChunkLayerTraceView } from "../WorldField/ChunkLayerTraceView";
import type { ProductionFocusSnapshot } from "../WorldField/ProductionFocus";
import {
    buildTreeSurfaceTraceInput,
    classifyTreeLodBand,
    resolveTreeResidencyFocus,
} from "./TreeGroundResidency";
import { stableSpawnRank } from "../WorldGeneration/SeamlessSpawnContract";
import { getTreeSpeciesCatalogItem } from "./TreeSpeciesCatalog";
import { applyTreeFadeCurve as applyFadeCurve } from "./TreeFadeMath";
import type { TreeAssetModel, TreeAssetTier } from "./TreeAssetRegistry";
import {
    TREE_GROUND_LAYOUT_HARD_CANDIDATE_BUDGET,
    TreeGroundAuthoredLayout,
    type TreeGroundCanonicalSlot,
} from "./TreeGroundAuthoredLayout";
import {
    computeSurfaceRepresentationWeight,
    resolveSurfaceVerticalLod,
    resolveTreeEffectiveAssetTier,
    type SurfaceVerticalLod,
} from "./TreeSurfaceLodPolicy";
import {
    surfaceVerticalDistanceCells,
    surfaceVerticalLodTraceLevelId,
} from "../WorldField/SurfaceVerticalLodPolicy";
import { resolveEffectiveVerticalZoneFromWorld } from "../WorldField/ChunkTraceDebugFields";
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
    canonicalId: string;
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
    /** Record-frustum гейт submitted (`optimizationCamera`); только draw-visibility. */
    frustumVisible: boolean;
};

/**
 * Консервативный запас record-сферы frustum-гейта в клетках записи: покрывает
 * рельеф и кроны над базовой плоскостью, чтобы гейт не мигал на краю экрана.
 * Гейт минимальный: сфера центрируется на базовой плоскости записи.
 */
// Ревью Этапа 2 (вертикальный охват): сфера гейта центрирована на базовой
// плоскости слоя, поэтому slack обязан покрывать и рельеф под чанком, и высоту
// кроны над ним. 2 клетки (10wu при cell 5) не хватало высоким кронам при
// боковом/верхнем взгляде у края frustum; 3 клетки (15wu) покрывают крону до
// ~12wu поверх рельефа ±3wu. Гейт — только draw-visibility (не residency),
// цена — чуть консервативнее cull (см. runtime.frustum_culled_records).
const TREE_RECORD_FRUSTUM_SLACK_CELLS = 3;

const UP = new Vector3(0, 1, 0);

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
        frustum_visible_records: 0,
        frustum_culled_records: 0,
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

    private readonly _records = new Map<string, TreeChunkRecord>();
    private _placementDiscontinuityPending = false;
    // Минимальный record-frustum гейт submitted (optimizationCamera): меняет
    // только record.group.visible и счётчики visible/submitted. Residency,
    // retained records, fade, seed и география записей не читают камеру
    // (инвариант «шесть состояний» CHUNK_SYSTEM). `camera = null` — все видимы.
    private readonly _recordFrustum = new Frustum();
    private readonly _recordFrustumViewProjection = new Matrix4();
    private readonly _recordFrustumSphere = new Sphere();
    private _hasRecordFrustum = false;
    private readonly _densityEmptyRecordIds = new Set<string>();
    private readonly _budgetDeferredRecordIds = new Set<string>();
    private readonly _budgetDeferredEntries = new Map<string, TreeEntry[]>();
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
    private _layoutSamplingWorld: TreesWorldContext | null = null;
    private readonly _layoutSampling: {
        groundMaskContextAvailable: boolean;
        sampleHeightField(fieldX: number, fieldZ: number): number;
        sampleGroundHeightMaskAtField(fieldX: number, fieldZ: number): number;
        sampleTreeDensityRawAtField(fieldX: number, fieldZ: number): number | null;
    } = {
        groundMaskContextAvailable: false,
        sampleHeightField: (fieldX, fieldZ) => (
            this._layoutSamplingWorld?.sampleHeightField(fieldX, fieldZ) ?? 0
        ),
        sampleGroundHeightMaskAtField: (fieldX, fieldZ) => (
            this._layoutSamplingWorld?.sampleGroundHeightMaskAtField(fieldX, fieldZ) ?? 1
        ),
        sampleTreeDensityRawAtField: (fieldX, fieldZ) => (
            this._layoutSamplingWorld?.sampleTreeDensityRawAtField?.(fieldX, fieldZ) ?? null
        ),
    };
    private readonly _layoutSlot: TreeGroundCanonicalSlot = {
        canonicalId: "",
        numericId: 0,
        chunkX: 0,
        chunkZ: 0,
        slot: 0,
        fieldX: 0,
        fieldZ: 0,
        localHeight: 0,
        density: 0,
        speciesId: "",
        rank: 0,
        yaw: 0,
    };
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
    // координатах (Hero-адрес из ProductionFocus, иначе центр окна) и ширина/край
    // в чанках. Не входит в layout key.
    private _frameCenterFieldX = 0;
    private readonly _frameHeroWorld = new Vector3();
    private _frameHeroValid = false;
    /** Латч Y-клетки героя для Effective-зоны (state key без дёргания). */
    private readonly _effectiveVerticalLatch = { heroCellY: Number.NaN };
    private _frameCenterFieldZ = 0;
    // Дискретная sampling-field focus cell (canonical residency-адрес). Камера в
    // неё не входит: её выбирает Hero через ProductionFocus, иначе центр окна.
    private _frameFocusCellX = 0;
    private _frameFocusCellZ = 0;
    private _frameChunkSize = 1;
    private _frameFadeBandCh = 0;
    private _frameFarEdgeCh = 0.5;
    private _frameFadeCurve: WorldVisualLabConfig["trees"]["fade_curve"] = "smootherstep";

    constructor(private readonly _groundLayout = new TreeGroundAuthoredLayout()) {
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
        productionFocus: ProductionFocusSnapshot | null = null,
    ) {
        const productionEnabled = config.chunk_lod_enabled && config.enabled && config.count > 0;
        const debugEnabled = config.lod_debug;
        const enabled = productionEnabled || debugEnabled;
        // Canonical Hero этого кадра: метрика вертикального LOD (амендмент
        // §3.1), Effective-зоны и колонна Focus Cell. Камера остаётся только
        // frustum/submitted; residency героя не пересеивает.
        this._frameHeroValid = productionFocus?.valid === true;
        if (this._frameHeroValid) {
            this._frameHeroWorld.copy(productionFocus!.heroWorldPosition as Vector3);
        }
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

        this._syncVerticalLod(world, config);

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

        // Canonical residency-адрес: Hero из ProductionFocus (без камеры) выбирает
        // focus cell и непрерывный центр; иначе fallback на центр окна WorldField.
        // worldToFieldXZ(origin) == -getFieldShiftWorld(), поэтому центр окна и есть
        // -flowOffset. Проекция Hero аффинна: heroField = centerField + (hero-origin).
        world.getChunkWindowState(this._windowState);
        this._frameChunkSize = Math.max(0.0001, this._windowState.chunkSize);
        const focus = resolveTreeResidencyFocus(
            productionFocus,
            this._windowState,
            this._worldOrigin.x,
            this._worldOrigin.z,
        );
        this._frameFocusCellX = focus.focusCellX;
        this._frameFocusCellZ = focus.focusCellZ;
        this._frameCenterFieldX = focus.centerFieldX;
        this._frameCenterFieldZ = focus.centerFieldZ;
        this._frameFarEdgeCh = config.far_chunks >= 1 ? config.far_chunks : 0.5;
        this._frameFadeBandCh = Math.min(Math.max(0, config.fade_band_ch), this._frameFarEdgeCh);
        this._frameFadeCurve = config.fade_curve;

        const desired = this._collectDesiredChunks(world, config);
        this.plannedCellCount = desired.size;
        this._syncPlannedChunkTrace(world, config);
        if (!productionEnabled) {
            if (this._records.size > 0
                || this._densityEmptyRecordIds.size > 0
                || this._budgetDeferredRecordIds.size > 0) {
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
        this._updateRecordFrustumGate(camera);
        this._syncRuntime(world, config);
        this._syncDebugGeometry(config);
    }

    /**
     * Record-frustum гейт submitted по `optimizationCamera` (та же камера, что у
     * MorphMesh/IslandField). Тест — консервативная сфера записи: центр на базовой
     * плоскости, радиус = полудиагональ клетки + `TREE_RECORD_FRUSTUM_SLACK_CELLS`
     * клеток запаса под рельеф/кроны. Переключается только `group.visible`;
     * residency, retained records, fade и identity не меняются, planned/debug
     * trace гейт не читает.
     */
    private _updateRecordFrustumGate(camera: Camera | null) {
        if (!camera || !(camera as any).projectionMatrix || !(camera as any).matrixWorldInverse) {
            this._hasRecordFrustum = false;
        } else {
            camera.updateMatrixWorld();
            this._recordFrustumViewProjection.multiplyMatrices(
                (camera as any).projectionMatrix,
                (camera as any).matrixWorldInverse,
            );
            this._recordFrustum.setFromProjectionMatrix(this._recordFrustumViewProjection);
            this._hasRecordFrustum = true;
        }
        let visibleRecords = 0;
        let culledRecords = 0;
        this._records.forEach(record => {
            let visible = true;
            if (this._hasRecordFrustum) {
                this._recordFrustumSphere.center.set(
                    this.position.x + record.centerX,
                    this.position.y,
                    this.position.z + record.centerZ,
                );
                this._recordFrustumSphere.radius = record.size
                    * (Math.SQRT1_2 + TREE_RECORD_FRUSTUM_SLACK_CELLS);
                visible = this._recordFrustum.intersectsSphere(this._recordFrustumSphere);
            }
            record.frustumVisible = visible;
            record.group.visible = visible;
            if (visible) visibleRecords++;
            else culledRecords++;
        });
        this.runtime.frustum_visible_records = visibleRecords;
        this.runtime.frustum_culled_records = culledRecords;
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
        return this._groundLayout.sampleDistributionDensityAtField(
            fieldX,
            fieldZ,
            chunkSize,
            config,
            this._bindLayoutSampling(world),
        );
    }

    sampleOwnDensityAtField(
        fieldX: number,
        fieldZ: number,
        chunkSize: number,
        config: WorldVisualLabConfig["trees"],
    ) {
        return this._groundLayout.sampleOwnDensityAtField(
            fieldX,
            fieldZ,
            chunkSize,
            config,
        );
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
            record.entries.forEach(entry => {
                const presence = applyFadeCurve(
                    this._entryLinearPresence(record, entry) * entry.assetFade,
                    this._frameFadeCurve,
                );
                visitor(
                    entry.fieldX,
                    entry.fieldZ,
                    this._getDebugBand(record),
                    presence,
                    entry.model != null,
                );
            });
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

    /**
     * Direct placement preserves overlap but drops the outgoing generation on
     * the next residency sync, bounding records across multi-window drags.
     */
    markHeroPlacementDiscontinuity() {
        this._placementDiscontinuityPending = true;
    }

    private _clearProductionRecords() {
        // Немедленное снятие ещё видимой записи - forced release (owner Off,
        // смена palette/topology, dispose); обычный выход из окна сюда не попадает.
        this._records.forEach(record => {
            if (record.fade > 0.0001) this.forcedReleaseRecords++;
        });
        this._records.forEach(record => this._disposeRecord(record));
        this._records.clear();
        this._placementDiscontinuityPending = false;
        this._densityEmptyRecordIds.clear();
        this._budgetDeferredRecordIds.clear();
        this._budgetDeferredEntries.clear();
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
    ) {
        // Амендмент §3.1: метрика вертикали — canonical ГЕРОЙ, не камера.
        if (!config.vertical_lod.enabled || !this._frameHeroValid) {
            this._verticalLod = "near";
            this.runtime.vertical_lod = config.vertical_lod.enabled ? "No hero" : "Off";
            this.runtime.altitude_world = 0;
            this.runtime.altitude_cells = 0;
            this.runtime.vertical_detail = 1;
            return;
        }
        const surfaceY = world.sampleHeightWorld(this._frameHeroWorld);
        // B.4: метрика — |дистанция по Y| (общий helper), не «высота над
        // поверхностью»: из-под мира тот же tier, что сверху.
        const chunkSize = world.getChunkWindowState(this._windowState).chunkSize;
        const altitudeWorld = Math.abs(this._frameHeroWorld.y - surfaceY);
        const altitudeCells = surfaceVerticalDistanceCells(
            this._frameHeroWorld.y,
            surfaceY,
            chunkSize,
        );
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
        this._densityEmptyRecordIds.clear();
        this._budgetDeferredRecordIds.clear();
        this._budgetDeferredEntries.clear();
        if (!uniqueIds.length) {
            this._clearProductionRecords();
            return;
        }
        this._records.forEach(record => {
            this._budgetDeferredRecordIds.add(record.id);
            record.entries.forEach(entry => {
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
            });
        });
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
        // Канонический residency-центр — focus cell (Hero через ProductionFocus),
        // а не центр окна и не камера. Реальные чанки WorldField перечисляются
        // как раньше, но классифицируются по этому Hero-адресу.
        const cx = this._frameFocusCellX;
        const cz = this._frameFocusCellZ;
        world.forEachChunk(chunk => {
            const distance = Math.max(Math.abs(chunk.chunkX - cx), Math.abs(chunk.chunkZ - cz));
            if (distance > maxRadius) return;
            const band = classifyTreeLodBand(distance, config.near_chunks, config.mid_chunks, config.far_chunks);
            desired.set(chunk.key, { chunk, band });
        });
        return desired;
    }

    private _syncPlannedChunkTrace(
        world: TreesWorldContext,
        config: WorldVisualLabConfig["trees"],
    ) {
        if (!config.lod_debug) {
            this._chunkTrace.hide();
            return;
        }
        // Surface Chunk Debug Contract v2: одна pooled сетка `ChunkLayerTraceView`
        // вокруг canonical focus cell. Непрерывный WORLD_SCROLL/полёт применяется
        // transform-ом родительской группы (записи деревьев живут в том же
        // локальном sampling field), а geometry пересобирается только при смене
        // configRevision — не покадрово и не при движении окна. Планируемая сетка
        // рисуется даже при выключенном production (Trees Off): вход зависит от
        // config и focus cell, а не от принятых records.
        const chunkSize = this._frameChunkSize;
        const lift = Math.max(0.03, chunkSize * 0.0015) + config.lod_debug_height_offset;
        const surfaceFieldY = world.sampleHeightField(this._frameCenterFieldX, this._frameCenterFieldZ);
        const baseY = surfaceFieldY + lift;
        // Y героя в локальном (field) кадре группы: worldY − origin.y.
        const heroLocalY = this._frameHeroValid
            ? this._frameHeroWorld.y - this._worldOrigin.y
            : 0;
        const effectiveEnabled = config.lod_debug_effective_zones === true;
        this._chunkTrace.updateSurface(buildTreeSurfaceTraceInput(
            {
                focusCellX: this._frameFocusCellX,
                focusCellZ: this._frameFocusCellZ,
                // Continuous Hero center drives only the additive probe.
                centerFieldX: this._frameCenterFieldX,
                centerFieldZ: this._frameCenterFieldZ,
            },
            chunkSize,
            baseY,
            {
                nearChunks: config.near_chunks,
                midChunks: config.mid_chunks,
                farChunks: config.far_chunks,
                preloadChunks: config.preload_chunks,
                verticalLod: config.vertical_lod,
                verticalDebugEnabled: config.vertical_lod_debug === true,
                heightOffset: config.lod_debug_height_offset,
                heroProbe: config.lod_debug_hero_probe,
                heroValid: this._frameHeroValid,
                showFocusCell: config.lod_debug_show_focus_cell === true,
                heroOffsetY: this._frameHeroValid ? heroLocalY - baseY : 0,
                // Фактический production-tier вертикали (не пересчёт в debug).
                activeVerticalLevelId: surfaceVerticalLodTraceLevelId(this._verticalLod),
                effective: {
                    enabled: effectiveEnabled,
                    verticalZone: effectiveEnabled && this._frameHeroValid
                        ? resolveEffectiveVerticalZoneFromWorld(
                            heroLocalY,
                            surfaceFieldY,
                            0,
                            chunkSize,
                            config.vertical_lod,
                            this._effectiveVerticalLatch,
                        )
                        : "near",
                },
            },
        ));
    }

    private _syncRecords(
        desired: Map<string, { chunk: TreesWorldChunkView; band: TreeLodBand }>,
        world: TreesWorldContext,
        config: WorldVisualLabConfig["trees"],
    ) {
        // Canonical cell key is stable identity. Generator revision only means
        // payload freshness after a real data/config rebuild.
        desired.forEach(({ chunk }, id) => {
            const record = this._records.get(id);
            if (!record || record.revision === chunk.revision) return;
            this._disposeRecord(record);
            this._records.delete(id);
            this._budgetDeferredRecordIds.delete(id);
            this._budgetDeferredEntries.delete(id);
            this._densityEmptyRecordIds.delete(id);
        });
        this._densityEmptyRecordIds.forEach(id => {
            if (!desired.has(id)) this._densityEmptyRecordIds.delete(id);
        });
        this._budgetDeferredRecordIds.forEach(id => {
            if (!desired.has(id) && !this._records.has(id)) {
                this._budgetDeferredRecordIds.delete(id);
                this._budgetDeferredEntries.delete(id);
            }
        });
        this._records.forEach(record => {
            record.retained = false;
            record.targetFade = 0;
        });

        // Сначала сохраняем пересечение старого и нового окна. Так освобождённый
        // steady-state budget известен до генерации кандидатов, а уходящие records
        // остаются только невидимой release-grace сверх этого бюджета.
        desired.forEach(({ chunk, band }, id) => {
            const record = this._records.get(id);
            if (!record) return;
            record.retained = true;
            if (record.band !== band) {
                record.band = band;
                this._syncRecordRepresentation(record, config);
            }
            if (band === "preload") {
                record.targetFade = 0;
            } else {
                // Видимая Far-оболочка входит пространственной каймой и asset fade;
                // отдельный temporal membership grow ей не нужен.
                record.fade = 1;
                record.targetFade = 1;
            }
        });
        if (this._placementDiscontinuityPending) {
            const outgoing: string[] = [];
            this._records.forEach((record, id) => {
                if (!record.retained) outgoing.push(id);
            });
            outgoing.forEach((id) => {
                const record = this._records.get(id);
                if (!record) return;
                if (record.fade > 0.0001) this.forcedReleaseRecords++;
                this._disposeRecord(record);
                this._records.delete(id);
                this._budgetDeferredRecordIds.delete(id);
                this._budgetDeferredEntries.delete(id);
                this._densityEmptyRecordIds.delete(id);
            });
            this._placementDiscontinuityPending = false;
        }

        let retainedEntryCount = 0;
        this._records.forEach(record => {
            if (record.retained) retainedEntryCount += record.entries.length;
        });
        const available = Math.max(0, Math.floor(config.count) - retainedEntryCount);
        const candidates: Array<{
            id: string;
            chunk: TreesWorldChunkView;
            band: TreeLodBand;
            entries: TreeEntry[];
            record: TreeChunkRecord | null;
        }> = [];

        desired.forEach(({ chunk, band }, id) => {
            const record = this._records.get(id) ?? null;
            if (record && !this._budgetDeferredRecordIds.has(id)) return;
            if (!record && this._densityEmptyRecordIds.has(id)) return;
            if (!record) this._budgetDeferredRecordIds.add(id);
            if (available <= 0) return;
            let entries = this._budgetDeferredEntries.get(id);
            if (!entries) {
                const existingEntryIds = record
                    ? new Set(record.entries.map(entry => entry.id))
                    : null;
                entries = this._createEntries(chunk, world, config)
                    .filter(entry => !existingEntryIds?.has(entry.id));
                if (entries.length > 0) this._budgetDeferredEntries.set(id, entries);
            }
            if (entries.length === 0) {
                this._budgetDeferredRecordIds.delete(id);
                this._budgetDeferredEntries.delete(id);
                if (!record) this._densityEmptyRecordIds.add(id);
                return;
            }
            candidates.push({ id, chunk, band, entries, record });
        });

        if (available <= 0 || candidates.length === 0) return;
        const ranked = candidates
            .flatMap(candidate => candidate.entries.map(entry => ({ candidate, entry })))
            .sort((a, b) => a.entry.rank - b.entry.rank || a.entry.id - b.entry.id);
        const keep = new Set(ranked.slice(0, available).map(item => item.entry));
        candidates.forEach(candidate => {
            const entries = candidate.entries.filter(entry => keep.has(entry));
            const deferredEntries = candidate.entries.filter(entry => !keep.has(entry));
            if (entries.length === 0) {
                this._budgetDeferredEntries.set(candidate.id, deferredEntries);
                return;
            }
            const record = candidate.record ?? this._createRecord(
                    candidate.id,
                    candidate.chunk,
                    candidate.band,
                    entries,
                    config,
                );
            if (candidate.record) {
                record.entries.push(...entries);
                // InstancedMesh имеет фиксированную capacity; при дозаполнении
                // budget-deferred записи proxy пересоздаётся ровно один раз.
                if (record.proxy) {
                    record.proxy.removeFromParent();
                    (record.proxy.material as MeshBasicMaterial).dispose();
                    record.proxy = null;
                }
            } else {
                this._records.set(record.id, record);
                this.add(record.group);
            }
            if (deferredEntries.length === 0) {
                this._budgetDeferredRecordIds.delete(record.id);
                this._budgetDeferredEntries.delete(record.id);
            } else {
                this._budgetDeferredRecordIds.add(record.id);
                this._budgetDeferredEntries.set(record.id, deferredEntries);
            }
            this._syncRecordRepresentation(record, config);
        });
    }

    private _createRecord(
        id: string,
        chunk: TreesWorldChunkView,
        band: TreeLodBand,
        entries: TreeEntry[],
        config: WorldVisualLabConfig["trees"],
    ): TreeChunkRecord {
        const group = new Group();
        group.name = `tree_chunk_${chunk.key}`;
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
            fade: band === "preload" ? 0 : 1,
            targetFade: band === "preload" ? 0 : 1,
            detailFade: fullVisible ? 1 : 0,
            targetDetailFade: fullVisible ? 1 : 0,
            retained: true,
            frustumVisible: true,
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
        const populationCellCount = Math.max(1, (effectiveRadius * 2 + 1) ** 2);
        // Center Exclusion центрируется на том же canonical focus (Hero), что и
        // residency, а не на центре окна: камера её не двигает.
        const exclusion = config.clear_radius_ch > 0
            ? {
                centerX: this._frameCenterFieldX,
                centerZ: this._frameCenterFieldZ,
                radius: config.clear_radius_ch * chunk.size,
            }
            : null;
        const entries: TreeEntry[] = [];
        this._groundLayout.forEachChunkSlot(
            chunk,
            {
                config,
                speciesIds,
                populationCellCount,
                sampling: this._bindLayoutSampling(world),
                exclusion,
            },
            TREE_GROUND_LAYOUT_HARD_CANDIDATE_BUDGET,
            this._layoutSlot,
            (slot) => {
                const speciesId = slot.speciesId;
                const preset = config.species[speciesId];
                const scale = this._getRuntimeScale(slot.numericId, speciesId, preset, config);
                const rootOffset = config.root_offset + (
                    config.use_species_scale && preset
                        ? preset.root_offset_m / Math.max(0.001, config.calibration.meters_per_world_unit)
                        : 0
                );
                entries.push({
                    id: slot.numericId,
                    canonicalId: slot.canonicalId,
                    rank: slot.rank,
                    speciesId,
                    model: null,
                    fullTier: null,
                    fieldX: slot.fieldX,
                    fieldZ: slot.fieldZ,
                    localHeight: slot.localHeight,
                    scale,
                    rootOffset,
                    yaw: slot.yaw,
                    color: treeColor(speciesId),
                    full: null,
                    fullAsset: null,
                    assetFade: 0,
                    retiringFull: null,
                    retiringFade: 0,
                });
                return true;
            },
        );
        return entries;
    }

    private _bindLayoutSampling(world: TreesWorldContext) {
        this._layoutSamplingWorld = world;
        this._layoutSampling.groundMaskContextAvailable = world.available;
        return this._layoutSampling;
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
        // При входе в Far spatial edge равен нулю, а поздняя GLTF проявляется
        // отдельным assetFade без изменения record identity.
        const shouldCreateFull = record.retained && fullVisible && record.band !== "preload";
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
        const fullRepresentationReady = fullVisible
            && record.detailFade >= 0.999
            && record.entries.every(entry => entry.full != null && entry.assetFade >= 0.999);
        const keepOutgoingProxy = record.proxy != null
            && fullVisible
            && !fullRepresentationReady;
        const shouldHaveProxy = record.retained
            && (config.far_proxy_enabled || keepOutgoingProxy)
            && record.band !== "preload"
            && record.entries.length > 0;
        if (shouldHaveProxy && !record.proxy) {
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
        if (!shouldHaveProxy && record.proxy) {
            record.proxy.removeFromParent();
            (record.proxy.material as MeshBasicMaterial).dispose();
            record.proxy = null;
        }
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

    private _entryLinearPresence(record: TreeChunkRecord, entry: TreeEntry) {
        if (!record.retained || record.band === "preload") return 0;
        return Math.max(0, Math.min(
            1,
            record.fade * this._entryEdgeFade(entry.fieldX, entry.fieldZ),
        ));
    }

    private _updateRecordVisuals(record: TreeChunkRecord, config: WorldVisualLabConfig["trees"]) {
        record.entries.forEach(entry => {
            const spatialPresence = this._entryLinearPresence(record, entry);
            const fullIncomingProgress = record.targetDetailFade > 0.5
                ? record.detailFade
                : 1;
            const tree = entry.full;
            if (tree) {
                const strength = applyFadeCurve(
                    spatialPresence * entry.assetFade * fullIncomingProgress,
                    config.fade_curve,
                );
                tree.visible = strength > 0.005;
                tree.position.set(
                    entry.fieldX,
                    entry.localHeight - tree.oxy_three.y + entry.rootOffset,
                    entry.fieldZ,
                );
                tree.scene.scale.setScalar(Math.max(0.0001, entry.scale * strength));
            }
            const retiring = entry.retiringFull;
            if (retiring) {
                const strength = applyFadeCurve(spatialPresence, config.fade_curve);
                // Уходящая GLTF держит полный пространственный scale до готовности
                // входящей; retiringFade управляет только моментом освобождения.
                retiring.visible = strength > 0.005 && entry.retiringFade > 0.0001;
                retiring.position.set(
                    entry.fieldX,
                    entry.localHeight - retiring.oxy_three.y + entry.rootOffset,
                    entry.fieldZ,
                );
                retiring.scene.scale.setScalar(Math.max(0.0001, entry.scale * strength));
            }
        });

        const proxy = record.proxy;
        if (!proxy) return;
        const proxyIsIncoming = record.targetDetailFade < 0.5;
        let proxyVisible = false;
        record.entries.forEach((entry, index) => {
            const spatialPresence = this._entryLinearPresence(record, entry);
            const incomingFullReady = entry.full != null
                && record.detailFade >= 0.999
                && entry.assetFade >= 0.999;
            const proxyLinearPresence = proxyIsIncoming
                ? spatialPresence * (1 - record.detailFade)
                : incomingFullReady ? 0 : spatialPresence;
            const proxyStrength = applyFadeCurve(proxyLinearPresence, config.fade_curve);
            proxyVisible = proxyVisible || proxyStrength > 0.005;
            const height = Math.max(
                0.0001,
                getTreeSpeciesCatalogItem(entry.speciesId).nativeHeight * entry.scale * proxyStrength,
            );
            const width = Math.max(0.0001, height * 0.42);
            this._position.set(entry.fieldX, entry.localHeight + entry.rootOffset, entry.fieldZ);
            this._quaternion.setFromAxisAngle(UP, entry.yaw);
            this._scale.set(width, height, width);
            this._matrix.compose(this._position, this._quaternion, this._scale);
            proxy.setMatrixAt(index, this._matrix);
            proxy.setColorAt(index, entry.color);
        });
        proxy.visible = proxyVisible;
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
                const presence = record.entries.length > 0
                    ? record.entries.reduce((sum, entry) => sum + applyFadeCurve(
                        this._entryLinearPresence(record, entry) * entry.assetFade,
                        config.fade_curve,
                    ), 0) / record.entries.length
                    : 0;
                const ready = record.entries.filter(entry => entry.model != null).length;
                return `${record.id}:${this._getDebugBand(record)}:${record.entries.length}:${ready}:${Math.round(presence * 12)}:${Math.round(record.detailFade * 12)}:${Math.round(assetFade * 12)}`;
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
                const entryStrength = applyFadeCurve(
                    this._entryLinearPresence(record, entry) * entry.assetFade,
                    config.fade_curve,
                );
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

    /**
     * Фактический hero-driven residency-адрес кадра для внешних snapshot
     * provider-ов (WorldLayer). Read-only копия: residency сам её не читает.
     * `heroDriven=false` — кадр шёл на window-center fallback (нет snapshot).
     */
    getResidencyFocusView(out: { focusCellX: number; focusCellZ: number; heroDriven: boolean }) {
        out.focusCellX = this._frameFocusCellX;
        out.focusCellZ = this._frameFocusCellZ;
        out.heroDriven = this._frameHeroValid;
        return out;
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
        // Ревью Этапа 2: frustum-counters прошлого кадра не должны переживать
        // выключение/очистку слоя; заодно гасим hero-флаг для snapshot view.
        this.runtime.frustum_visible_records = 0;
        this.runtime.frustum_culled_records = 0;
        this._frameHeroValid = false;
    }
}
