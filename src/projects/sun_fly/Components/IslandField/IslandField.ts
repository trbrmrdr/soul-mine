import {
    Camera,
    Frustum,
    Group,
    Matrix4,
    Mesh,
    MeshStandardMaterial,
    Sphere,
    Vector3,
} from "three";
import type { FolderApi } from "tweakpane";

import {
    addConfigDescriptionList,
    addConfigEnableBinding,
    addConfigResetButton,
    addTweakpaneCanonicalFolderToggle,
    decorateTweakpaneFolder,
} from "../../../../base/tweakpane/TweakpaneTools";
import {
    ChunkLayerControl,
    type ChunkLayerId,
} from "../WorldField/ChunkLayerControl";
import {
    classifyWorldVolumeResidencyTier,
    type WorldVolumeGridWorldField,
    type WorldVolumeResidencyTier,
    WorldVolumeGrid,
} from "../WorldWind/WorldVolumeGrid";
import {
    createIslandFieldConfig,
    ISLAND_FIELD_CONFIG_STORAGE_KEY,
    islandFieldAppearanceStateKey,
    islandFieldGenerationStateKey,
    islandFieldResidencyStateKey,
    normalizeIslandFieldConfig,
    normalizeIslandFieldConfigInPlace,
    type IslandFieldConfig,
    type IslandFieldIslandType,
} from "./IslandFieldConfig";
import {
    createIslandFieldGeometry,
    createIslandFieldRecordShape,
    getIslandFieldHorizontalExtent,
    hashIslandFieldCell,
    islandFieldRecordKey,
    shouldGenerateIslandFieldRecord,
    type IslandFieldRecordShape,
} from "./IslandFieldGenerator";
import {
    createIslandFieldSolidSample,
    sampleIslandFieldRecordSolid,
    type IslandFieldSolidSample,
    type IslandFieldSolidSource,
} from "./IslandFieldSolid";
import type { WorldLayerSnapshotProvider } from "../WorldField/WorldLayerSnapshot";
import type { ProductionFocusSnapshot } from "../WorldField/ProductionFocus";
import { IslandFieldAuthoredSchematicSource } from "./IslandFieldAuthoredSchematicSource";
import { IslandFieldWorldLayerAdapter } from "./IslandFieldWorldLayerAdapter";
import { IslandFieldChunkRepresentationAdapter } from "./IslandFieldChunkRepresentation";
import { resolveIslandFieldWorldField } from "./IslandFieldWorldContext";
import {
    ISLAND_FIELD_APPEARANCE_INFO,
    ISLAND_FIELD_FADE_MODE_OPTIONS,
    ISLAND_FIELD_GENERATION_INFO,
    ISLAND_FIELD_GUI,
    ISLAND_FIELD_ISLAND_TYPE_OPTIONS,
    ISLAND_FIELD_RESIDENCY_COLORS,
    ISLAND_FIELD_RESIDENCY_INFO,
    ISLAND_FIELD_RESIDENCY_LEGEND,
    ISLAND_FIELD_ROOT_INFO,
    ISLAND_FIELD_RUNTIME_MONITORS,
    ISLAND_FIELD_SHAPE_INFO,
    ISLAND_FIELD_TRANSITION_INFO,
    ISLAND_FIELD_PHYSICS_INFO,
    ISLAND_FIELD_REPRESENTATION_INFO,
} from "./IslandFieldGuiMeta";
import { IslandFieldVolumeTraceView } from "./IslandFieldVolumeTraceView";
import {
    CHUNK_TRACE_GRID_ANCHOR_AXES_XYZ,
    createChunkTraceEffectiveField,
    createChunkTraceFocusCellField,
    createChunkTraceGridAnchorField,
    resolveChunkTraceGridAnchor,
} from "../WorldField/ChunkTraceGridAnchor";

export const ISLAND_FIELD_CHUNK_LAYER_ID = "islands" as const;
export const ISLAND_FIELD_CONFIG_KEY = ISLAND_FIELD_CONFIG_STORAGE_KEY;

export interface IslandFieldMetrics {
    residentRecords: number;
    nearRecords: number;
    midRecords: number;
    farRecords: number;
    preloadRecords: number;
    meshCount: number;
    visibleMeshes: number;
    triangles: number;
    geometryBytes: number;
    candidateCellsScanned: number;
    focusCellX: number;
    focusCellY: number;
    focusCellZ: number;
    residencyRevision: number;
    geometryRebuilds: number;
    createdRecords: number;
    releasedRecords: number;
    transitioningRecords: number;
    retiringRecords: number;
    solidQueries: number;
    solidHits: number;
}

export interface IslandFieldRecordView {
    readonly key: string;
    readonly cellX: number;
    readonly cellY: number;
    readonly cellZ: number;
    readonly tier: WorldVolumeResidencyTier;
    readonly localX: number;
    readonly localY: number;
    readonly localZ: number;
    readonly shape: IslandFieldRecordShape;
    readonly hasMesh: boolean;
    readonly frustumVisible: boolean;
    readonly visible: boolean;
    readonly triangles: number;
    readonly geometryBytes: number;
    readonly renderFade: number;
    readonly renderScale: number;
    readonly lodProgress: number;
    readonly retained: boolean;
}

export interface IslandFieldQuickPatch {
    enabled?: boolean;
    islandType?: IslandFieldIslandType;
    seed?: number;
    density?: number;
    spacingCells?: number;
    minCellY?: number;
    maxCellY?: number;
    nearWindow?: number;
    midWindow?: number;
    farWindow?: number;
    preloadWindow?: number;
    maxRecords?: number;
    debug?: boolean;
    collisionEnabled?: boolean;
}

export interface IslandFieldConfigChange {
    reason: string;
    commit: boolean;
}

export type IslandFieldConfigListener = (
    config: IslandFieldConfig,
    change: IslandFieldConfigChange,
) => void;

export interface IslandFieldOptions {
    /** null/undefined монтирует identity-заглушку для лабораторий. */
    worldField?: WorldVolumeGridWorldField | null;
    config?: IslandFieldConfig;
}

interface IslandFieldRecord extends IslandFieldRecordView {
    tier: WorldVolumeResidencyTier;
    mesh: Mesh | null;
    resolution: number;
    hasMesh: boolean;
    frustumVisible: boolean;
    triangles: number;
    geometryBytes: number;
    visible: boolean;
    renderFade: number;
    renderScale: number;
    appearanceStarted: boolean;
    /**
     * Owner-local identity latch: становится true при первом реальном появлении
     * записи и не сбрасывается, пока живёт объект record (включая уход в preload
     * и возврат). Защищает monotone renderScale от повторного роста с min_scale.
     */
    everAppeared: boolean;
    retained: boolean;
    collisionReady: boolean;
    collisionScale: number;
    targetFade: number;
    lodMesh: Mesh | null;
    lodTriangles: number;
    lodGeometryBytes: number;
    lodProgress: number;
    lodTargetResolution: number;
}

type IslandFadeUniforms = {
    presence: { value: number };
    lodProgress: { value: number };
    lodRole: { value: number };
    seed: { value: number };
    ditherEnabled: { value: number };
};

type IslandFadeMaterial = MeshStandardMaterial & {
    userData: MeshStandardMaterial["userData"] & {
        islandFadeUniforms?: IslandFadeUniforms;
    };
};

const createMetrics = (): IslandFieldMetrics => ({
    residentRecords: 0,
    nearRecords: 0,
    midRecords: 0,
    farRecords: 0,
    preloadRecords: 0,
    meshCount: 0,
    visibleMeshes: 0,
    triangles: 0,
    geometryBytes: 0,
    candidateCellsScanned: 0,
    focusCellX: 0,
    focusCellY: 0,
    focusCellZ: 0,
    residencyRevision: 0,
    geometryRebuilds: 0,
    createdRecords: 0,
    releasedRecords: 0,
    transitioningRecords: 0,
    retiringRecords: 0,
    solidQueries: 0,
    solidHits: 0,
});

const smoothstep01 = (value: number) => {
    const t = Math.max(0, Math.min(1, value));
    return t * t * (3 - 2 * t);
};

/**
 * Experimental owner of sparse floating-island records. WorldVolumeGrid owns
 * coordinate conversion only; this class owns records, geometry and materials.
 */
export class IslandField extends Group implements IslandFieldSolidSource {
    static guiFolder: FolderApi | null = null;

    readonly config: IslandFieldConfig;
    readonly metrics: IslandFieldMetrics = createMetrics();
    readonly authoredSchematicSource: IslandFieldAuthoredSchematicSource;
    /** Read-only Representation-дескриптор (generic `WorldField/ChunkRepresentation`). */
    readonly chunkRepresentationProvider = new IslandFieldChunkRepresentationAdapter({
        isEnabled: () => this.config.enabled === true,
        isSchematicSourceAvailable: () => this.getCellSize() > 0,
        getSchematicSourceUnavailableReason: () => this.getCellSize() > 0
            ? ""
            : "Размер authored-ячейки IslandField недоступен",
        getRecordCount: () => this._records.size,
        getShellMeshCount: () => this.metrics.meshCount,
        getVisibleShellCount: () => this.metrics.visibleMeshes,
        getNearResolution: () => this.config.residency.near_resolution,
        getMidResolution: () => this.config.residency.mid_resolution,
        getFarResolution: () => this.config.residency.far_resolution,
        getTopologyRevision: () => this._generationStateKey,
    });
    guiFolder: FolderApi | null = null;
    chunkGuiFolder: FolderApi | null = null;

    private readonly _worldField: WorldVolumeGridWorldField;
    private readonly _grid = new WorldVolumeGrid();
    private readonly _records = new Map<string, IslandFieldRecord>();
    private readonly _desiredKeys = new Set<string>();
    private readonly _configListeners = new Set<IslandFieldConfigListener>();
    private readonly _focusCell = new Vector3(Number.NaN, Number.NaN, Number.NaN);
    private readonly _nextFocusCell = new Vector3();
    /** Scratch якоря trace-корня (Grid Anchor), без аллокаций на кадр. */
    private readonly _traceAnchorLayout = { x: 0, y: 0, z: 0 };
    private readonly _rootWorld = new Vector3();
    private readonly _frustum = new Frustum();
    private readonly _viewProjection = new Matrix4();
    private readonly _recordWorldCenter = new Vector3();
    private readonly _recordSphere = new Sphere();
    private readonly _solidLocalPosition = new Vector3();
    private readonly _solidRecordPosition = new Vector3();
    private readonly _solidCandidate = createIslandFieldSolidSample();

    private _debugTrace: IslandFieldVolumeTraceView | null = null;
    private _chunkLayerControl: ChunkLayerControl | null = null;
    private _localIslandLayoutGuiFolder: FolderApi | null = null;
    private _generationStateKey = "";
    private _residencyStateKey = "";
    private _appearanceStateKey = "";
    private _lastCellSize = Number.NaN;
    private _residencyDirty = true;
    private _disposed = false;
    private _hasCameraFrustum = false;

    constructor(options: IslandFieldOptions | WorldVolumeGridWorldField | null = null) {
        super();
        this.name = "IslandField";
        this.matrixAutoUpdate = true;
        // Прямой WorldField распознаётся по функции порта, а не по имени поля:
        // options-объект может не содержать worldField (лаборатория без мира).
        const isWorldFieldLike = options != null
            && typeof (options as WorldVolumeGridWorldField).worldToLayoutFieldXZ === "function";
        const resolvedOptions: IslandFieldOptions = isWorldFieldLike
            ? { worldField: options as WorldVolumeGridWorldField }
            : (options as IslandFieldOptions | null) ?? {};
        // Без внешнего мира монтируется identity-заглушка: острова генерируются
        // из того же детерминированного hash и в лаборатории без WorldField.
        this._worldField = resolveIslandFieldWorldField(resolvedOptions.worldField);
        this.config = resolvedOptions.config
            ? normalizeIslandFieldConfig(resolvedOptions.config, resolvedOptions.config)
            : createIslandFieldConfig();
        this.authoredSchematicSource = new IslandFieldAuthoredSchematicSource(this);
        this._generationStateKey = islandFieldGenerationStateKey(this.config);
        this._residencyStateKey = islandFieldResidencyStateKey(this.config);
        this._appearanceStateKey = islandFieldAppearanceStateKey(this.config);
        this.visible = this.config.enabled || this.config.debug.enabled;
    }

    subscribeConfig(listener: IslandFieldConfigListener) {
        this._configListeners.add(listener);
        return () => this._configListeners.delete(listener);
    }

    applyQuickPatch(patch: IslandFieldQuickPatch, commit = true) {
        if (patch.enabled != null) this.config.enabled = patch.enabled;
        if (patch.islandType != null) this.config.generation.island_type = patch.islandType;
        if (patch.seed != null) this.config.generation.seed = patch.seed;
        if (patch.density != null) this.config.generation.density = patch.density;
        if (patch.spacingCells != null) this.config.generation.spacing_cells = patch.spacingCells;
        if (patch.minCellY != null) this.config.generation.min_cell_y = patch.minCellY;
        if (patch.maxCellY != null) this.config.generation.max_cell_y = patch.maxCellY;
        if (patch.nearWindow != null) this.config.residency.near_window = patch.nearWindow;
        if (patch.midWindow != null) this.config.residency.mid_window = patch.midWindow;
        if (patch.farWindow != null) this.config.residency.far_window = patch.farWindow;
        if (patch.preloadWindow != null) this.config.residency.preload_window = patch.preloadWindow;
        if (patch.maxRecords != null) this.config.residency.max_records = patch.maxRecords;
        if (patch.debug != null) this.config.debug.enabled = patch.debug;
        if (patch.collisionEnabled != null) this.config.physics.enabled = patch.collisionEnabled;
        if (commit) {
            this.applyConfig(this.config);
        } else {
            normalizeIslandFieldConfigInPlace(this.config);
        }
        this._notifyConfig("quick", commit);
        this._chunkLayerControl?.refresh();
        return this.config;
    }

    applyConfig(value: unknown = this.config) {
        if (this._disposed) return this.config;
        normalizeIslandFieldConfig(value, this.config);
        const generationKey = islandFieldGenerationStateKey(this.config);
        const residencyKey = islandFieldResidencyStateKey(this.config);
        const appearanceKey = islandFieldAppearanceStateKey(this.config);

        if (generationKey !== this._generationStateKey) {
            this._generationStateKey = generationKey;
            this._releaseRecords();
            this._residencyDirty = true;
        }
        if (residencyKey !== this._residencyStateKey) {
            this._residencyStateKey = residencyKey;
            this._residencyDirty = true;
        }
        if (appearanceKey !== this._appearanceStateKey) {
            this._appearanceStateKey = appearanceKey;
            this._applyAppearance();
        }

        this.visible = this.config.enabled || this.config.debug.enabled;
        if (!this.config.enabled) {
            this._releaseProductionResources();
        } else {
            this._residencyDirty = true;
        }
        if (!this.config.debug.enabled) this._releaseDebugTrace();
        return this.config;
    }

    setEnabled(enabled: boolean, commit = true) {
        return this.applyQuickPatch({ enabled }, commit);
    }

    setDebugEnabled(enabled: boolean, commit = true) {
        return this.applyQuickPatch({ debug: enabled }, commit);
    }

    /**
     * Production Focus (canonical Hero-адрес внутри карты) выбирает XYZ residency,
     * focus cell, stable IDs, seed и shape. Отдельный `optimizationCamera` выполняет
     * только frustum/visibility: его движение и поворот при неподвижном Hero не
     * меняют focus cell, residency revision, retained records и seed — меняются лишь
     * `frustumVisible` и submitted. Камера как residency focus не используется.
     * `camera = null` допустим: тогда frustum не отсекает и все resident-меши видимы.
     */
    update(
        focus: ProductionFocusSnapshot,
        camera: Camera | null = null,
        delta = 1 / 60,
    ) {
        if (this._disposed || (!this.config.enabled && !this.config.debug.enabled)) return;

        this._grid.sync(this._worldField);
        if (this._grid.cellSize !== this._lastCellSize) {
            this._lastCellSize = this._grid.cellSize;
            this._releaseRecords();
            this._residencyDirty = true;
        }

        this._worldField.layoutFieldToWorldPosition(
            0,
            0,
            this._worldField.origin.y,
            this._rootWorld,
        );
        this.position.copy(this._rootWorld);
        // Canonical focus cell приходит из Production Focus (Hero-адрес), а не из
        // камеры: тот же center-index общей решётки WorldField обеспечивает единый
        // адрес для HERO_MOVE и WORLD_SCROLL.
        this._nextFocusCell.set(focus.focusCell.x, focus.focusCell.y, focus.focusCell.z);
        const focusChanged = this._nextFocusCell.x !== this._focusCell.x
            || this._nextFocusCell.y !== this._focusCell.y
            || this._nextFocusCell.z !== this._focusCell.z;
        if (focusChanged) {
            this._focusCell.copy(this._nextFocusCell);
            this.metrics.focusCellX = this._focusCell.x;
            this.metrics.focusCellY = this._focusCell.y;
            this.metrics.focusCellZ = this._focusCell.z;
            this._residencyDirty = true;
        }

        this._updateCameraFrustum(camera);
        this._updateDebugTrace(focus);

        if (!this.config.enabled) {
            this._chunkLayerControl?.refreshRepresentation();
            return;
        }

        if (this._residencyDirty) {
            this._rebuildResidency();
            this._residencyDirty = false;
        }

        this.updateMatrixWorld(true);
        this._syncRecordMeshesForResidency();
        this._updateTransitions(delta);
        this._refreshCurrentMetrics();
        this._chunkLayerControl?.refreshRepresentation();
    }

    forEachRecord(visitor: (record: IslandFieldRecordView) => void) {
        this._records.forEach(visitor);
    }

    private _worldLayerProviders: readonly WorldLayerSnapshotProvider[] | null = null;

    /** Read-only snapshot-провайдеры для общего registry; создаются лениво. */
    get worldLayerSnapshotProviders(): readonly WorldLayerSnapshotProvider[] {
        if (!this._worldLayerProviders) {
            this._worldLayerProviders = [
                new IslandFieldWorldLayerAdapter(this, this._worldField),
            ];
        }
        return this._worldLayerProviders;
    }

    getCellSize() {
        this._grid.sync(this._worldField);
        return this._grid.cellSize;
    }

    isSolidFieldActive() {
        return this.config.enabled && this.config.physics.enabled;
    }

    getCollisionSampleSpacing() {
		const cellSize = this.getCellSize();
		const edgeFeature = Math.max(0.02, this.config.shape.edge_depth_cells) * cellSize;
		return Math.max(0.05, Math.min(cellSize * 0.25, edgeFeature * 0.5));
    }

    getWorldRootPosition(out: Vector3) {
        return this._worldField.layoutFieldToWorldPosition(
            0,
            0,
            this._worldField.origin.y,
            out,
        );
    }

    /**
     * Неподвижный root authored-документа для чистых map-preview генераторов.
     * Production records продолжают использовать getWorldRootPosition(),
     * который следует за WORLD_SCROLL.
     */
    getAuthoredWorldRootPosition(out: Vector3) {
        return out.copy(this._worldField.origin);
    }

    /** Analytic gameplay query for resident production shells with established collision. */
    sampleSolidWorld(position: Vector3, out: IslandFieldSolidSample) {
        out.hit = false;
        out.phi = Number.POSITIVE_INFINITY;
        out.recordKey = null;
        this.metrics.solidQueries++;
        if (!this.config.enabled || !this.config.physics.enabled || this._records.size === 0) {
            return false;
        }

        this._grid.sync(this._worldField);
        this.getWorldRootPosition(this._rootWorld);
        this._solidLocalPosition.copy(position).sub(this._rootWorld);
        const cellSize = this._grid.cellSize;
        const queryMargin = this.config.physics.query_margin_cells * cellSize;
        const clearance = this.config.physics.collision_margin_world;
        let bestPhi = Number.POSITIVE_INFINITY;
        let bestKey = "";

        this._records.forEach((record) => {
            if (
                !record.collisionReady
                || record.tier === "preload"
                || record.tier === "outside"
                || (!record.retained && record.renderFade <= 0.0001)
            ) return;
            const localX = this._solidLocalPosition.x - record.localX;
            const localY = this._solidLocalPosition.y - record.localY;
            const localZ = this._solidLocalPosition.z - record.localZ;
            const collisionScale = Math.max(0.05, record.collisionScale || 1);
            const horizontalExtent = getIslandFieldHorizontalExtent(record.shape, cellSize)
                * collisionScale + queryMargin;
            const topExtent = record.shape.topReliefCells * cellSize * 1.2
                * collisionScale + queryMargin;
            const bottomExtent = (
                record.shape.topReliefCells * 0.2
                + record.shape.edgeDepthCells
                + record.shape.coreDepthCells * 1.5
            ) * cellSize * collisionScale + queryMargin;
            if (
                Math.abs(localX) > horizontalExtent
                || Math.abs(localZ) > horizontalExtent
                || localY > topExtent
                || localY < -bottomExtent
            ) return;

            this._solidRecordPosition.set(localX, localY, localZ).divideScalar(collisionScale);
            sampleIslandFieldRecordSolid(
                this._solidRecordPosition,
                record.shape,
                cellSize,
                clearance / collisionScale,
                this._solidCandidate,
            );
            this._solidCandidate.phi *= collisionScale;
            this._solidCandidate.boundaryPoint.multiplyScalar(collisionScale);
            if (this._solidCandidate.phi > queryMargin) return;
            const candidatePhi = this._solidCandidate.phi;
            if (
                candidatePhi > bestPhi + 0.000001
                || (Math.abs(candidatePhi - bestPhi) <= 0.000001 && record.key >= bestKey)
            ) return;
            bestPhi = candidatePhi;
            bestKey = record.key;
            out.hit = true;
            out.phi = candidatePhi;
            out.normal.copy(this._solidCandidate.normal);
            out.boundaryPoint
                .copy(this._solidCandidate.boundaryPoint)
                .add(this._rootWorld)
                .add(this._recordWorldCenter.set(record.localX, record.localY, record.localZ));
            out.region = this._solidCandidate.region;
            out.recordKey = record.key;
        });

        if (out.hit) this.metrics.solidHits++;
        return out.hit;
    }

    getChunkLayerControl() {
        if (!this._chunkLayerControl) {
            this._chunkLayerControl = this._createChunkLayerControl();
        }
        return this._chunkLayerControl;
    }

    addChunkLayoutGui(folder: FolderApi) {
        this.chunkGuiFolder = folder;
        decorateTweakpaneFolder(folder, ISLAND_FIELD_GUI.accent);
        this.getChunkLayerControl().mount(folder);
        return folder;
    }

    /** Каноническая локальная Folder `Chunks · Islands`; null до построения GUI. */
    get localIslandLayoutGuiFolder() {
        return this._localIslandLayoutGuiFolder;
    }

    addGui(folder: FolderApi) {
        this.guiFolder = IslandField.guiFolder = folder;
        decorateTweakpaneFolder(folder, ISLAND_FIELD_GUI.accent);
        addConfigEnableBinding({
            folder,
            model: this.config as unknown as Record<string, any>,
            key: "enabled",
            tooltip: "Создаёт или освобождает runtime-поверхности и выборки IslandField",
            onChange: () => {
                this.applyConfig();
                this._notifyConfig("enabled.header", true);
            },
        });
        this._localIslandLayoutGuiFolder = folder.addFolder({
            title: "Chunks · Islands",
            expanded: false,
        });
        this.addChunkLayoutGui(this._localIslandLayoutGuiFolder);
        addTweakpaneCanonicalFolderToggle({
            folder,
            target: this._localIslandLayoutGuiFolder,
            tooltip: "Показать или скрыть Chunks · Islands",
        });
        // Корневой Reset остаётся owner-wide и намеренно не совпадает с
        // локальным Reset чанков: он включает appearance и production Enable.
        addConfigDescriptionList({
            folder,
            expanded: false,
            items: ISLAND_FIELD_ROOT_INFO,
            model: this.metrics as unknown as Record<string, any>,
            monitors: ISLAND_FIELD_RUNTIME_MONITORS,
            lazyMonitors: true,
        });
        addConfigResetButton({
            folder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => createIslandFieldConfig() as unknown as Record<string, any>,
            onReset: () => {
                normalizeIslandFieldConfigInPlace(this.config);
                this.applyConfig();
                this._notifyConfig("reset.owner", true);
                this.getChunkLayerControl().refresh();
            },
            tooltip: "Reset IslandField",
        });
        // Визуальные настройки живут в корне владельца: они не пространственные
        // и по контракту Chunks-пульта в него не входят.
        const applyAppearance = (reason: string) => (ev?: { last?: boolean }) => {
            const commit = ev?.last !== false;
            if (commit) this.applyConfig();
            else {
                normalizeIslandFieldConfigInPlace(this.config);
                this._applyAppearance();
            }
            this._notifyConfig(reason, commit);
        };
        const appearanceFolder = folder.addFolder({
            title: ISLAND_FIELD_GUI.appearance,
            expanded: false,
        });
        decorateTweakpaneFolder(appearanceFolder, ISLAND_FIELD_GUI.accent);
        addConfigDescriptionList({
            folder: appearanceFolder,
            expanded: false,
            items: ISLAND_FIELD_APPEARANCE_INFO,
        });
        addConfigResetButton({
            folder: appearanceFolder,
            target: this.config.appearance as unknown as Record<string, any>,
            getDefaults: () => createIslandFieldConfig().appearance as unknown as Record<string, any>,
            onReset: () => {
                normalizeIslandFieldConfigInPlace(this.config);
                this.applyConfig();
                this._notifyConfig("reset.appearance", true);
            },
            tooltip: "Reset Island appearance",
        });
        const appearanceModel = this.config.appearance as unknown as Record<string, any>;
        appearanceFolder.addInput(appearanceModel, "top_color", { label: "Top Color" }).on("change", applyAppearance("appearance.top_color"));
        appearanceFolder.addInput(appearanceModel, "side_color", { label: "Side Color" }).on("change", applyAppearance("appearance.side_color"));
        appearanceFolder.addInput(appearanceModel, "bottom_color", { label: "Bottom Color" }).on("change", applyAppearance("appearance.bottom_color"));
        appearanceFolder.addInput(appearanceModel, "roughness", { label: "Roughness", min: 0, max: 1, step: 0.01 }).on("change", applyAppearance("appearance.roughness"));
        appearanceFolder.addInput(appearanceModel, "metalness", { label: "Metalness", min: 0, max: 1, step: 0.01 }).on("change", applyAppearance("appearance.metalness"));
        appearanceFolder.addInput(appearanceModel, "flat_shading", { label: "Flat Shading" }).on("change", applyAppearance("appearance.flat_shading"));
        appearanceFolder.addInput(appearanceModel, "cast_shadows", { label: "Cast Shadows" }).on("change", applyAppearance("appearance.cast_shadows"));
        appearanceFolder.addInput(appearanceModel, "receive_shadows", { label: "Receive Shadows" }).on("change", applyAppearance("appearance.receive_shadows"));
        return folder;
    }

    initGUI(parentFolder: FolderApi) {
        if (this.guiFolder) return this.guiFolder;
        return this.addGui(parentFolder.addFolder({
            title: ISLAND_FIELD_GUI.folder,
            expanded: false,
        }));
    }

    dispose() {
        if (this._disposed) return;
        const ownedGuiFolder = this.guiFolder;
        this._disposed = true;
        this.visible = false;
        this._releaseRuntimeResources();
        this._configListeners.clear();
        this._localIslandLayoutGuiFolder = null;
        this._chunkLayerControl = null;
        this.guiFolder = null;
        this.chunkGuiFolder = null;
        if (IslandField.guiFolder === ownedGuiFolder) IslandField.guiFolder = null;
        this.removeFromParent();
    }

    private _createChunkLayerControl() {
        const config = this.config;
        const apply = (reason: string) => (event?: { last?: boolean }) => {
            const commit = event?.last !== false;
            if (commit) this.applyConfig();
            else {
                normalizeIslandFieldConfigInPlace(config);
                if (reason.startsWith("appearance.")) this._applyAppearance();
            }
            this._notifyConfig(reason, commit);
        };
        const applySectionReset = (reason: string) => {
            normalizeIslandFieldConfigInPlace(config);
            this.applyConfig();
            this._notifyConfig(`reset.${reason}`, true);
        };
        const qualityResetTarget = {
            get max_records() { return config.residency.max_records; },
            set max_records(value: number) { config.residency.max_records = value; },
            get near_resolution() { return config.residency.near_resolution; },
            set near_resolution(value: number) { config.residency.near_resolution = value; },
            get mid_resolution() { return config.residency.mid_resolution; },
            set mid_resolution(value: number) { config.residency.mid_resolution = value; },
            get far_resolution() { return config.residency.far_resolution; },
            set far_resolution(value: number) { config.residency.far_resolution = value; },
        } as unknown as Record<string, any>;
        return new ChunkLayerControl({
            id: ISLAND_FIELD_CHUNK_LAYER_ID as ChunkLayerId,
            title: "Island Chunks",
            tabTitle: "Islands",
            accent: ISLAND_FIELD_GUI.accent,
            distributionSource: "Seeded sparse XYZ records",
            enabled: {
                id: "enabled",
                label: "Island Layer",
                model: config as unknown as Record<string, any>,
                key: "enabled",
                kind: "boolean",
                onChange: apply("enabled"),
                quick: true,
            },
            info: [...ISLAND_FIELD_ROOT_INFO],
            monitors: {
                model: this.metrics as unknown as Record<string, any>,
                items: ISLAND_FIELD_RUNTIME_MONITORS,
            },
            debug: {
                model: config.debug as unknown as Record<string, any>,
                key: "enabled",
                tooltip: "Island XYZ residency trace",
                legend: ISLAND_FIELD_RESIDENCY_LEGEND,
                onChange: () => {
                    this.applyConfig();
                    this._notifyConfig("debug", true);
                },
                heightOffset: {
                    id: "trace_height_offset",
                    label: "Trace Height Offset, world",
                    model: config.debug as unknown as Record<string, any>,
                    key: "trace_height_offset",
                    min: -20,
                    max: 20,
                    step: 0.05,
                    onChange: apply("debug.trace_height_offset"),
                },
                gridAnchor: createChunkTraceGridAnchorField({
                    model: config.debug as unknown as Record<string, any>,
                    key: "grid_anchor",
                    onChange: apply("debug.grid_anchor"),
                }),
                focusCell: createChunkTraceFocusCellField({
                    model: config.debug as unknown as Record<string, any>,
                    key: "show_focus_cell",
                    onChange: apply("debug.show_focus_cell"),
                }),
                effective: createChunkTraceEffectiveField({
                    model: config.debug as unknown as Record<string, any>,
                    key: "effective_zones",
                    disabled: () => true,
                    disabledReason: () => "Окна владельца уже объёмные — зонирование выполняется в residency",
                    onChange: apply("debug.effective_zones"),
                }),
                extraFields: [{
                    id: "debug_inner_lattice",
                    label: "Inner Lattice (Внутренняя решётка)",
                    model: config.debug as unknown as Record<string, any>,
                    key: "inner_lattice",
                    kind: "select",
                    options: { off: "off", near: "near", all: "all" },
                    onChange: apply("debug.inner_lattice"),
                }],
            },
            reset: {
                target: config as unknown as Record<string, any>,
                getDefaults: () => {
                    const defaults = createIslandFieldConfig();
                    return {
                        generation: defaults.generation,
                        shape: defaults.shape,
                        residency: defaults.residency,
                        transition: defaults.transition,
                        debug: defaults.debug,
                    } as unknown as Record<string, any>;
                },
                onReset: () => {
                    normalizeIslandFieldConfigInPlace(config);
                    this.applyConfig();
                    this._notifyConfig("reset.chunks", true);
                },
                tooltip: "Reset Island generation, shape, residency, transition and debug",
            },
            bands: [
                {
                    band: "near",
                    title: "Near",
                    min: 1,
                    max: 31,
                    getOuterWindow: () => config.residency.near_window,
                    setOuterWindow: value => { config.residency.near_window = value; },
                    onChange: apply("residency.near_window"),
                },
                {
                    band: "mid",
                    title: "Mid",
                    min: 1,
                    max: 31,
                    getOuterWindow: () => config.residency.mid_window,
                    setOuterWindow: value => { config.residency.mid_window = value; },
                    onChange: apply("residency.mid_window"),
                },
                {
                    band: "far",
                    title: "Far",
                    min: 1,
                    max: 31,
                    getOuterWindow: () => config.residency.far_window,
                    setOuterWindow: value => { config.residency.far_window = value; },
                    onChange: apply("residency.far_window"),
                },
            ],
            advancedBands: [
                {
                    band: "preload",
                    title: "Preload",
                    min: 1,
                    max: 31,
                    getInnerWindow: () => config.residency.far_window,
                    getOuterWindow: () => config.residency.preload_window,
                    setOuterWindow: value => { config.residency.preload_window = value; },
                    onChange: apply("residency.preload_window"),
                },
            ],
            representation: {
                getSnapshot: () => this.chunkRepresentationProvider.getChunkRepresentationSnapshot(),
                info: ISLAND_FIELD_REPRESENTATION_INFO,
            },
            sections: [
                {
                    id: "generation",
                    title: ISLAND_FIELD_GUI.generation,
                    foldable: true,
                    info: ISLAND_FIELD_GENERATION_INFO,
                    reset: {
                        target: config.generation as unknown as Record<string, any>,
                        getDefaults: () => createIslandFieldConfig().generation as unknown as Record<string, any>,
                        onReset: () => applySectionReset("generation"),
                        tooltip: "Reset Island generation",
                    },
                    fields: [
                        {
                            id: "island_type",
                            label: "Island Type",
                            model: config.generation as unknown as Record<string, any>,
                            key: "island_type",
                            kind: "select",
                            options: ISLAND_FIELD_ISLAND_TYPE_OPTIONS,
                            onChange: apply("generation.island_type"),
                            quick: true,
                        },
                        { id: "seed", label: "Seed", model: config.generation as unknown as Record<string, any>, key: "seed", min: -2147483648, max: 2147483647, step: 1, onChange: apply("generation.seed") },
                        { id: "density", label: "Density", model: config.generation as unknown as Record<string, any>, key: "density", min: 0, max: 1, step: 0.01, onChange: apply("generation.density"), quick: true },
                        { id: "spacing_cells", label: "Spacing, cells", model: config.generation as unknown as Record<string, any>, key: "spacing_cells", min: 1, max: 12, step: 1, onChange: apply("generation.spacing_cells"), quick: true },
                        { id: "min_cell_y", label: "Min Cell Y, cells", model: config.generation as unknown as Record<string, any>, key: "min_cell_y", min: -256, max: 256, step: 1, onChange: apply("generation.min_cell_y") },
                        { id: "max_cell_y", label: "Max Cell Y, cells", model: config.generation as unknown as Record<string, any>, key: "max_cell_y", min: -256, max: 256, step: 1, onChange: apply("generation.max_cell_y") },
                        { id: "horizontal_jitter", label: "Horizontal Jitter, cells", model: config.generation as unknown as Record<string, any>, key: "horizontal_jitter_cells", min: 0, max: 0.48, step: 0.01, onChange: apply("generation.horizontal_jitter_cells") },
                        { id: "vertical_jitter", label: "Vertical Jitter, cells", model: config.generation as unknown as Record<string, any>, key: "vertical_jitter_cells", min: 0, max: 0.48, step: 0.01, onChange: apply("generation.vertical_jitter_cells") },
                    ],
                },
                {
                    id: "shape",
                    title: ISLAND_FIELD_GUI.shape,
                    foldable: true,
                    info: ISLAND_FIELD_SHAPE_INFO,
                    reset: {
                        target: config.shape as unknown as Record<string, any>,
                        getDefaults: () => createIslandFieldConfig().shape as unknown as Record<string, any>,
                        onReset: () => applySectionReset("shape"),
                        tooltip: "Reset closed shell shape",
                    },
                    fields: [
                        { id: "radius_min", label: "Radius Min, cells", model: config.shape as unknown as Record<string, any>, key: "radius_min_cells", min: 0.15, max: 8, step: 0.05, onChange: apply("shape.radius_min_cells") },
                        { id: "radius_max", label: "Radius Max, cells", model: config.shape as unknown as Record<string, any>, key: "radius_max_cells", min: 0.15, max: 12, step: 0.05, onChange: apply("shape.radius_max_cells") },
                        { id: "top_relief", label: "Top Relief, cells", model: config.shape as unknown as Record<string, any>, key: "top_relief_cells", min: 0, max: 3, step: 0.02, onChange: apply("shape.top_relief_cells") },
                        { id: "edge_depth", label: "Edge Depth, cells", model: config.shape as unknown as Record<string, any>, key: "edge_depth_cells", min: 0.02, max: 2, step: 0.02, onChange: apply("shape.edge_depth_cells") },
                        { id: "core_depth", label: "Core Depth, cells", model: config.shape as unknown as Record<string, any>, key: "core_depth_cells", min: 0.02, max: 12, step: 0.05, onChange: apply("shape.core_depth_cells") },
                        { id: "underside_power", label: "Underside Power", model: config.shape as unknown as Record<string, any>, key: "underside_power", min: 0.25, max: 5, step: 0.05, onChange: apply("shape.underside_power") },
                        { id: "boundary_irregularity", label: "Boundary Irregularity", model: config.shape as unknown as Record<string, any>, key: "boundary_irregularity", min: 0, max: 0.42, step: 0.01, onChange: apply("shape.boundary_irregularity") },
                        { id: "boundary_smoothness", label: "Contour Smoothness", model: config.shape as unknown as Record<string, any>, key: "boundary_smoothness", min: 0, max: 1, step: 0.01, onChange: apply("shape.boundary_smoothness") },
                        { id: "contour_segments", label: "Contour Segments", model: config.shape as unknown as Record<string, any>, key: "contour_segments", min: 16, max: 96, step: 1, onChange: apply("shape.contour_segments") },
                    ],
                },
                {
                    id: "quality",
                    title: ISLAND_FIELD_GUI.quality,
                    info: ISLAND_FIELD_RESIDENCY_INFO,
                    reset: {
                        target: qualityResetTarget,
                        getDefaults: () => {
                            const defaults = createIslandFieldConfig().residency;
                            return {
                                max_records: defaults.max_records,
                                near_resolution: defaults.near_resolution,
                                mid_resolution: defaults.mid_resolution,
                                far_resolution: defaults.far_resolution,
                            };
                        },
                        onReset: () => applySectionReset("quality"),
                        tooltip: "Reset Island mesh quality",
                    },
                    fields: [
                        { id: "max_records", label: "Record Budget", model: config.residency as unknown as Record<string, any>, key: "max_records", min: 1, max: 2048, step: 1, onChange: apply("residency.max_records"), quick: true },
                        { id: "near_resolution", label: "Near Resolution", model: config.residency as unknown as Record<string, any>, key: "near_resolution", min: 4, max: 64, step: 1, onChange: apply("residency.near_resolution") },
                        { id: "mid_resolution", label: "Mid Resolution", model: config.residency as unknown as Record<string, any>, key: "mid_resolution", min: 4, max: 64, step: 1, onChange: apply("residency.mid_resolution") },
                        { id: "far_resolution", label: "Far Resolution", model: config.residency as unknown as Record<string, any>, key: "far_resolution", min: 3, max: 64, step: 1, onChange: apply("residency.far_resolution") },
                    ],
                },
                {
                    id: "transition",
                    title: ISLAND_FIELD_GUI.transition,
                    foldable: true,
                    info: ISLAND_FIELD_TRANSITION_INFO,
                    headerEnableFieldId: "transition_enabled",
                    reset: {
                        target: config.transition as unknown as Record<string, any>,
                        getDefaults: () => createIslandFieldConfig().transition as unknown as Record<string, any>,
                        onReset: () => applySectionReset("transition"),
                        tooltip: "Reset streaming transition",
                    },
                    fields: [
                        { id: "transition_enabled", label: "Smooth Streaming", model: config.transition as unknown as Record<string, any>, key: "enabled", kind: "boolean", onChange: apply("transition.enabled"), quick: true },
                        { id: "fade_mode", label: "Appearance Mode", model: config.transition as unknown as Record<string, any>, key: "fade_mode", kind: "select", options: ISLAND_FIELD_FADE_MODE_OPTIONS, onChange: apply("transition.fade_mode") },
                        { id: "appear_seconds", label: "Appear, seconds", model: config.transition as unknown as Record<string, any>, key: "appear_seconds", min: 0.02, max: 5, step: 0.02, onChange: apply("transition.appear_seconds") },
                        { id: "disappear_seconds", label: "Disappear, seconds", model: config.transition as unknown as Record<string, any>, key: "disappear_seconds", min: 0.02, max: 5, step: 0.02, onChange: apply("transition.disappear_seconds") },
                        { id: "lod_crossfade_seconds", label: "LOD Crossfade, seconds", model: config.transition as unknown as Record<string, any>, key: "lod_crossfade_seconds", min: 0.02, max: 3, step: 0.02, onChange: apply("transition.lod_crossfade_seconds") },
                        { id: "min_scale", label: "Minimum Scale", model: config.transition as unknown as Record<string, any>, key: "min_scale", min: 0.05, max: 1, step: 0.01, onChange: apply("transition.min_scale") },
                        { id: "frustum_margin_cells", label: "Frustum Margin, cells", model: config.transition as unknown as Record<string, any>, key: "frustum_margin_cells", min: 0, max: 8, step: 0.05, onChange: apply("transition.frustum_margin_cells") },
                    ],
                },
                {
                    id: "physics",
                    title: ISLAND_FIELD_GUI.physics,
                    advanced: true,
                    foldable: true,
                    info: ISLAND_FIELD_PHYSICS_INFO,
                    headerEnableFieldId: "physics_enabled",
                    reset: {
                        target: config.physics as unknown as Record<string, any>,
                        getDefaults: () => createIslandFieldConfig().physics as unknown as Record<string, any>,
                        onReset: () => applySectionReset("physics"),
                        tooltip: "Reset Island solid field",
                    },
                    fields: [
                        { id: "physics_enabled", label: "Solid Islands", model: config.physics as unknown as Record<string, any>, key: "enabled", kind: "boolean", onChange: apply("physics.enabled"), quick: true },
                        { id: "collision_margin_world", label: "Collision Skin, world", model: config.physics as unknown as Record<string, any>, key: "collision_margin_world", min: 0, max: 2, step: 0.01, onChange: apply("physics.collision_margin_world") },
                        { id: "query_margin_cells", label: "Query Margin, cells", model: config.physics as unknown as Record<string, any>, key: "query_margin_cells", min: 0.05, max: 4, step: 0.05, onChange: apply("physics.query_margin_cells") },
                    ],
                },
            ],
        });
    }

    private _rebuildResidency() {
        this._desiredKeys.clear();
        this._records.forEach((record) => {
            record.retained = false;
            record.targetFade = 0;
        });
        this.metrics.candidateCellsScanned = 0;
        const generation = this.config.generation;
        const residency = this.config.residency;
        const spacing = generation.spacing_cells;
        const preloadRadius = (residency.preload_window - 1) * 0.5;
        const minCellX = this._focusCell.x - preloadRadius;
        const maxCellX = this._focusCell.x + preloadRadius;
        const minCellY = Math.max(generation.min_cell_y, this._focusCell.y - preloadRadius);
        const maxCellY = Math.min(generation.max_cell_y, this._focusCell.y + preloadRadius);
        const minCellZ = this._focusCell.z - preloadRadius;
        const maxCellZ = this._focusCell.z + preloadRadius;
        const minGridX = Math.ceil(minCellX / spacing);
        const maxGridX = Math.floor(maxCellX / spacing);
        const minGridY = Math.ceil(minCellY / spacing);
        const maxGridY = Math.floor(maxCellY / spacing);
        const minGridZ = Math.ceil(minCellZ / spacing);
        const maxGridZ = Math.floor(maxCellZ / spacing);

        const candidates: Array<{
            cellX: number;
            cellY: number;
            cellZ: number;
            tier: Exclude<WorldVolumeResidencyTier, "outside">;
            distance: number;
            tie: number;
        }> = [];
        for (let gridY = minGridY; gridY <= maxGridY; gridY++) {
            const cellY = gridY * spacing;
            for (let gridZ = minGridZ; gridZ <= maxGridZ; gridZ++) {
                const cellZ = gridZ * spacing;
                for (let gridX = minGridX; gridX <= maxGridX; gridX++) {
                    const cellX = gridX * spacing;
                    this.metrics.candidateCellsScanned++;
                    if (!shouldGenerateIslandFieldRecord(cellX, cellY, cellZ, this.config)) continue;
                    const tier = classifyWorldVolumeResidencyTier(
                        cellX,
                        cellY,
                        cellZ,
                        this._focusCell,
                        {
                            near: residency.near_window,
                            mid: residency.mid_window,
                            far: residency.far_window,
                            preload: residency.preload_window,
                        },
                    );
                    if (tier === "outside") continue;
                    candidates.push({
                        cellX,
                        cellY,
                        cellZ,
                        tier,
                        distance: Math.max(
                            Math.abs(cellX - this._focusCell.x),
                            Math.abs(cellY - this._focusCell.y),
                            Math.abs(cellZ - this._focusCell.z),
                        ),
                        tie: hashIslandFieldCell(
                            cellX,
                            cellY,
                            cellZ,
                            generation.seed,
                            97,
                        ),
                    });
                }
            }
        }

        const tierOrder: Record<Exclude<WorldVolumeResidencyTier, "outside">, number> = {
            near: 0,
            mid: 1,
            far: 2,
            preload: 3,
        };
        candidates.sort((a, b) => tierOrder[a.tier] - tierOrder[b.tier]
            || a.distance - b.distance
            || a.tie - b.tie);
        const acceptedCount = Math.min(residency.max_records, candidates.length);
        for (let index = 0; index < acceptedCount; index++) {
            const candidate = candidates[index];
            const { cellX, cellY, cellZ, tier } = candidate;
            const key = islandFieldRecordKey(cellX, cellY, cellZ);
            this._desiredKeys.add(key);
            let record = this._records.get(key);
            if (!record) {
                record = this._createRecord(key, cellX, cellY, cellZ, tier);
                this._records.set(key, record);
                this.metrics.createdRecords++;
            }
            record.retained = true;
            this._applyRecordTier(record, tier);
        }

        this._records.forEach((record, key) => {
            if (this._desiredKeys.has(key)) return;
            if (!this.config.transition.enabled || record.renderFade <= 0.0001) {
                this._releaseRecord(record);
                this._records.delete(key);
                this.metrics.releasedRecords++;
            }
        });

        // A long fade combined with fast travel must not accumulate every old
        // volume window. Keep at most one additional max_records-sized outgoing
        // generation; least-visible records are released first.
        const outgoing = [...this._records.values()]
            .filter(record => !record.retained)
            .sort((a, b) => b.renderFade - a.renderFade || a.key.localeCompare(b.key));
        const outgoingLimit = Math.max(1, residency.max_records);
        for (let index = outgoingLimit; index < outgoing.length; index++) {
            const record = outgoing[index];
            this._releaseRecord(record);
            this._records.delete(record.key);
            this.metrics.releasedRecords++;
        }
        this.metrics.residencyRevision++;
        this._refreshCurrentMetrics();
    }

    private _createRecord(
        key: string,
        cellX: number,
        cellY: number,
        cellZ: number,
        tier: WorldVolumeResidencyTier,
    ): IslandFieldRecord {
        const shape = createIslandFieldRecordShape(cellX, cellY, cellZ, this.config);
        return {
            key,
            cellX,
            cellY,
            cellZ,
            tier,
            localX: (cellX + shape.offsetXCells) * this._grid.cellSize,
            localY: (cellY + shape.offsetYCells) * this._grid.cellSize,
            localZ: (cellZ + shape.offsetZCells) * this._grid.cellSize,
            shape,
            mesh: null,
            resolution: 0,
            hasMesh: false,
            frustumVisible: false,
            visible: false,
            triangles: 0,
            geometryBytes: 0,
            renderFade: 0,
            renderScale: this.config.transition.min_scale,
            appearanceStarted: false,
            everAppeared: false,
            retained: true,
            collisionReady: false,
            collisionScale: this.config.transition.enabled
                ? this.config.transition.min_scale
                : 1,
            targetFade: tier === "preload" ? 0 : 1,
            lodMesh: null,
            lodTriangles: 0,
            lodGeometryBytes: 0,
            lodProgress: 1,
            lodTargetResolution: 0,
        };
    }

    private _applyRecordTier(record: IslandFieldRecord, tier: WorldVolumeResidencyTier) {
        record.tier = tier;
        record.targetFade = record.retained
            && record.appearanceStarted
            && tier !== "preload"
            && tier !== "outside"
            ? 1
            : 0;
        record.lodTargetResolution = this._resolutionForTier(tier);
    }

    private _ensureRecordMesh(record: IslandFieldRecord) {
        if (record.tier === "preload" || record.tier === "outside") return;
        const resolution = this._resolutionForTier(record.tier);
        if (record.mesh && record.resolution === resolution) return;
		const firstVisibleMesh = record.mesh == null;
		// Только запись, которая ещё ни разу не появлялась, стартует с min_scale и
		// нулевого fade. Запись, вернувшаяся из preload, сохраняет latched полный
		// масштаб и не вырастает заново — её присутствие лишь снова проявляется
		// dither/opacity.
		if (firstVisibleMesh && !record.everAppeared) {
			record.renderFade = this.config.transition.enabled ? 0 : 1;
			record.renderScale = this.config.transition.enabled
				? this.config.transition.min_scale
				: 1;
		}
        const result = createIslandFieldGeometry(record.shape, resolution, this._grid.cellSize);
        // Каждый mesh несёт СВОЙ трио-набор материалов: three сортирует opaque по
        // material.id и загружает material-uniforms только при смене материала
        // (WebGLRenderer refreshMaterial), поэтому общие материалы с per-mesh
        // onBeforeRender-значениями рисуют весь батч состоянием одного острова —
        // dither одного края «штамповался» на все острова. Compiled program при
        // этом остаётся одна на весь слой через общий customProgramCacheKey.
        const mesh = new Mesh(result.geometry, this._createIslandFadeMaterialTrio());
        mesh.name = `IslandField:${record.key}:${record.tier}`;
        mesh.position.set(record.localX, record.localY, record.localZ);
        mesh.castShadow = this.config.appearance.cast_shadows;
        mesh.receiveShadow = this.config.appearance.receive_shadows;
        mesh.frustumCulled = false;
        const fadeSeed = hashIslandFieldCell(
            record.cellX,
            record.cellY,
            record.cellZ,
            this.config.generation.seed,
            149,
        ) * 4096;
        this._writeMeshFadeUniforms(mesh, {
            seed: fadeSeed,
            presence: record.renderFade,
            lodProgress: record.mesh ? 0 : 1,
            lodRole: record.mesh ? 1 : 0,
        });
        this.add(mesh);
        if (record.lodMesh) this._disposeMesh(record.lodMesh);
        if (record.mesh) {
            record.lodMesh = record.mesh;
            record.lodTriangles = record.triangles;
            record.lodGeometryBytes = record.geometryBytes;
            this._writeMeshFadeUniforms(record.lodMesh, { lodRole: -1 });
            record.lodProgress = 0;
        } else {
            record.lodTriangles = 0;
            record.lodGeometryBytes = 0;
            record.lodProgress = 1;
        }
        record.mesh = mesh;
        record.resolution = resolution;
        record.hasMesh = true;
        record.visible = false;
        record.triangles = result.triangles;
        record.geometryBytes = result.bytes;
        this.metrics.geometryRebuilds++;
    }

    private _resolutionForTier(tier: WorldVolumeResidencyTier) {
        if (tier === "near") return this.config.residency.near_resolution;
        if (tier === "mid") return this.config.residency.mid_resolution;
        if (tier === "far") return this.config.residency.far_resolution;
        return 0;
    }

    /**
     * Per-mesh материалы верх/бок/низ. Материалы НЕ общие: three r169 сортирует
     * opaque по material.id и перезаливает material-uniforms в GPU только при
     * смене материала, поэтому общий материал показывал per-mesh dither одного
     * острова на всех остальных. Скомпилированный shader program при этом один
     * на весь слой: одинаковый customProgramCacheKey у всех трио.
     */
    private _createIslandFadeMaterialTrio(): IslandFadeMaterial[] {
        const appearance = this.config.appearance;
        const names = ["IslandFieldTop", "IslandFieldSide", "IslandFieldBottom"] as const;
        const colors = [appearance.top_color, appearance.side_color, appearance.bottom_color];
        return names.map((name, index) => {
            const material = new MeshStandardMaterial({
                color: colors[index],
                roughness: appearance.roughness,
                metalness: appearance.metalness,
                flatShading: appearance.flat_shading,
            }) as IslandFadeMaterial;
            material.name = name;
            this._patchFadeMaterial(material);
            return material;
        });
    }

    private _patchFadeMaterial(material: IslandFadeMaterial) {
        const uniforms: IslandFadeUniforms = {
            presence: { value: 1 },
            lodProgress: { value: 1 },
            lodRole: { value: 0 },
            seed: { value: 0 },
            ditherEnabled: { value: 0 },
        };
        material.userData.islandFadeUniforms = uniforms;
        material.onBeforeCompile = shader => {
            shader.uniforms.uIslandPresence = uniforms.presence;
            shader.uniforms.uIslandLodProgress = uniforms.lodProgress;
            shader.uniforms.uIslandLodRole = uniforms.lodRole;
            shader.uniforms.uIslandFadeSeed = uniforms.seed;
            shader.uniforms.uIslandDitherEnabled = uniforms.ditherEnabled;
            shader.vertexShader = shader.vertexShader
                .replace(
                    "#include <common>",
                    "#include <common>\nvarying vec3 vIslandFadePosition;",
                )
                .replace(
                    "#include <begin_vertex>",
                    "#include <begin_vertex>\nvIslandFadePosition = transformed;",
                );
            shader.fragmentShader = shader.fragmentShader
                .replace(
                    "#include <common>",
                    "#include <common>\nvarying vec3 vIslandFadePosition;\nuniform float uIslandPresence;\nuniform float uIslandLodProgress;\nuniform float uIslandLodRole;\nuniform float uIslandFadeSeed;\nuniform float uIslandDitherEnabled;",
                )
                .replace(
                    "#include <clipping_planes_fragment>",
                    `#include <clipping_planes_fragment>
                    if (uIslandDitherEnabled > 0.5) {
                        vec3 islandFadeCell = floor(vIslandFadePosition * 1.73 + uIslandFadeSeed);
                        float islandFadeRank = fract(sin(dot(islandFadeCell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
                        if (islandFadeRank > uIslandPresence) discard;
                        if (uIslandLodRole > 0.5 && islandFadeRank > uIslandLodProgress) discard;
                        if (uIslandLodRole < -0.5 && islandFadeRank <= uIslandLodProgress) discard;
                    }`,
                );
        };
        material.customProgramCacheKey = () => "island-field-fade-v1";
    }

    /**
     * Пишет per-mesh fade-состояние в собственные материалы этого mesh.
     * Вызывается CPU-side раз в кадр из _updateTransitions (и при создании);
     * per-draw onBeforeRender-транспорт не нужен и запрещён: он совместим
     * только с материалом на каждый mesh, а не с общими uniform-объектами.
     */
    private _writeMeshFadeUniforms(
        mesh: Mesh,
        values: {
            presence?: number;
            lodProgress?: number;
            lodRole?: number;
            seed?: number;
            ditherEnabled?: boolean;
        },
    ) {
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const material of materials as IslandFadeMaterial[]) {
            const uniforms = material.userData.islandFadeUniforms;
            if (!uniforms) continue;
            if (values.presence != null) uniforms.presence.value = values.presence;
            if (values.lodProgress != null) uniforms.lodProgress.value = values.lodProgress;
            if (values.lodRole != null) uniforms.lodRole.value = values.lodRole;
            if (values.seed != null) uniforms.seed.value = values.seed;
            if (values.ditherEnabled != null) {
                uniforms.ditherEnabled.value = values.ditherEnabled ? 1 : 0;
            }
        }
    }

    private _applyAppearance() {
        const appearance = this.config.appearance;
        const colors = [appearance.top_color, appearance.side_color, appearance.bottom_color];
        this._records.forEach((record) => {
            [record.mesh, record.lodMesh].forEach((mesh) => {
                if (!mesh) return;
                mesh.castShadow = appearance.cast_shadows;
                mesh.receiveShadow = appearance.receive_shadows;
                const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
                (materials as IslandFadeMaterial[]).forEach((material, index) => {
                    material.color.set(colors[index]);
                    material.roughness = appearance.roughness;
                    material.metalness = appearance.metalness;
                    const flatShadingChanged = material.flatShading !== appearance.flat_shading;
                    material.flatShading = appearance.flat_shading;
                    if (flatShadingChanged) material.needsUpdate = true;
                });
            });
        });
    }

    private _updateCameraFrustum(camera: Camera | null) {
        // Камера — только зависимость frustum/visibility. Отсутствие камеры или её
        // проекции означает «показывать все resident-меши», но не влияет на focus,
        // residency или identity records.
        if (!camera || !camera.projectionMatrix || !camera.matrixWorldInverse) {
            this._hasCameraFrustum = false;
            return;
        }
        camera.updateMatrixWorld();
        this._viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        this._frustum.setFromProjectionMatrix(this._viewProjection);
        this._hasCameraFrustum = true;
    }

    private _syncRecordMeshesForResidency() {
        const cellSize = this._grid.cellSize;
        // Margin расширяет только тест видимости, чтобы остров у самой кромки
        // frustum не мигал в кадр пересечения; на lifecycle геометрии он не влияет.
        const visibilityMargin = cellSize * this.config.transition.frustum_margin_cells;
        this._records.forEach((record) => {
            // Geometry residency следует за residency TIER, а не за покадровым
            // frustum: движение/поворот камеры меняет только draw-visibility и не
            // имеет права пересоздавать или удалять геометрию resident-острова.
            // Preload/outside меши освобождает _updateTransitions после fade-out,
            // поэтому уходящий остров успевает раствориться, а не исчезает мгновенно.
            const wantsGeometry = record.tier !== "preload" && record.tier !== "outside";
            if (wantsGeometry) this._ensureRecordMesh(record);

            const shape = record.shape;
            const horizontalRadius = getIslandFieldHorizontalExtent(shape, cellSize);
            const verticalRadius = cellSize * (
                shape.topReliefCells * 1.2
                + shape.edgeDepthCells
                + shape.coreDepthCells * 1.5
            );
            const baseRadius = Math.hypot(horizontalRadius, verticalRadius);
            this.localToWorld(
                this._recordWorldCenter.set(record.localX, record.localY, record.localZ),
            );
            this._recordSphere.center.copy(this._recordWorldCenter);
            this._recordSphere.radius = Math.max(cellSize * 0.25, baseRadius) + visibilityMargin;
            const visible = !this._hasCameraFrustum
                || this._frustum.intersectsSphere(this._recordSphere);
            [record.mesh, record.lodMesh].forEach((mesh) => {
                if (mesh) mesh.visible = visible && record.renderFade > 0.0001;
            });
            record.frustumVisible = visible && record.mesh != null;
            record.visible = record.frustumVisible && record.renderFade > 0.0001;
        });
    }

    private _updateTransitions(delta: number) {
        const transition = this.config.transition;
        const dt = Math.max(0, Math.min(0.25, Number(delta) || 0));
        const remove: string[] = [];
        this._records.forEach((record, key) => {
            const productionResident = record.retained
                && record.tier !== "preload"
                && record.tier !== "outside";
            // Появление следует за RESIDENCY (Hero-адрес Production Focus), а не за
            // frustum камеры: остров — это Hero-центричное пространственное присутствие,
            // поэтому поворот камеры никогда не заставляет resident-острова появляться
            // или исчезать. Камера остаётся только draw-cull (mesh.visible), поэтому
            // острова, мимо которых Hero уже пролетел рядом, стоят готовыми, а не
            // «регенерируются», когда взгляд наконец на них попадает. Исчезает только
            // тот край, что реально выходит из residency (см. requirement 1-2 правил).
            if (productionResident) {
                record.appearanceStarted = true;
                record.everAppeared = true;
            }
            const target = productionResident && record.appearanceStarted ? 1 : 0;
            record.targetFade = target;
            if (!transition.enabled) {
                record.renderFade = target;
            } else if (record.renderFade < target) {
                record.renderFade = Math.min(
                    target,
                    record.renderFade + dt / Math.max(0.02, transition.appear_seconds),
                );
            } else if (record.renderFade > target) {
                record.renderFade = Math.max(
                    target,
                    record.renderFade - dt / Math.max(0.02, transition.disappear_seconds),
                );
            }

            // Presence (renderFade) — обратимая величина: она управляет depth-safe
            // dither/opacity-растворением, поэтому запись, ушедшая в preload и
            // вернувшаяся, снова проявляется в полном authored-масштабе. Authored
            // SCALE — однократный monotone settle-in, latched по identity записи:
            // он не уменьшается, поэтому streaming никогда не «выращивает» остров
            // заново с min_scale (см. requirement 3 профильных правил).
            const easedFade = smoothstep01(record.renderFade);
            const settleScale = transition.enabled
                ? transition.min_scale + (1 - transition.min_scale) * easedFade
                : 1;
            record.renderScale = Math.max(record.renderScale, settleScale);
            // Rendering may later leave the frustum, but an already established
            // production island remains a canonical full-size gameplay solid.
            // This prevents a landed hero from falling merely by turning camera.
            if (
                record.retained
                && record.tier !== "preload"
                && record.tier !== "outside"
                && record.appearanceStarted
                && record.renderFade > 0.0001
            ) {
                record.collisionReady = true;
                record.collisionScale = Math.max(record.collisionScale, record.renderScale);
                if (record.renderFade >= 0.9) record.collisionScale = 1;
            }

            if (record.lodMesh) {
                record.lodProgress = transition.enabled
                    ? Math.min(
                        1,
                        record.lodProgress + dt / Math.max(0.02, transition.lod_crossfade_seconds),
                    )
                    : 1;
            } else {
                record.lodProgress = 1;
            }

            const ditherLod = transition.enabled && transition.fade_mode === "dither_scale";
			record.visible = record.frustumVisible
				&& record.mesh != null
				&& record.renderFade > 0.0001;
            if (record.mesh) {
                record.mesh.scale.setScalar(record.renderScale);
                this._writeMeshFadeUniforms(record.mesh, {
                    presence: record.renderFade,
                    lodProgress: record.lodProgress,
                    lodRole: record.lodMesh ? 1 : 0,
                    ditherEnabled: ditherLod,
                });
                record.mesh.visible = record.visible
                    && record.renderFade > 0.0001
                    && (ditherLod || !record.lodMesh || record.lodProgress >= 0.5);
            }
            if (record.lodMesh) {
                record.lodMesh.scale.setScalar(record.renderScale);
                this._writeMeshFadeUniforms(record.lodMesh, {
                    presence: record.renderFade,
                    lodProgress: record.lodProgress,
                    lodRole: -1,
                    ditherEnabled: ditherLod,
                });
                record.lodMesh.visible = record.visible
                    && record.renderFade > 0.0001
                    && (ditherLod || record.lodProgress < 0.5);
                if (record.lodProgress >= 1) {
                    this._disposeMesh(record.lodMesh);
                    record.lodMesh = null;
                    record.lodTriangles = 0;
                    record.lodGeometryBytes = 0;
                    if (record.mesh) this._writeMeshFadeUniforms(record.mesh, { lodRole: 0 });
                }
            }

            if (record.renderFade <= 0.0001) {
                if (!record.retained) {
                    remove.push(key);
                } else if (record.tier === "preload" || record.tier === "outside") {
                    this._releaseRecordMesh(record);
                    record.appearanceStarted = false;
                    record.collisionReady = false;
                    record.collisionScale = transition.enabled
                        ? transition.min_scale
                        : 1;
                }
            }
        });
        remove.forEach((key) => {
            const record = this._records.get(key);
            if (!record) return;
            this._releaseRecord(record);
            this._records.delete(key);
            this.metrics.releasedRecords++;
        });
    }

    private _updateDebugTrace(focus: ProductionFocusSnapshot | null = null) {
        if (!this.config.debug.enabled) {
            this._releaseDebugTrace();
            return;
        }
        if (!this._debugTrace) {
            this._debugTrace = new IslandFieldVolumeTraceView();
            this.add(this._debugTrace);
        }
        const residency = this.config.residency;
        // Grid Anchor — только transform корня trace: world — центр canonical
        // focus cell, hero — canonical layout-позиция Hero без квантования
        // (местный space родителя уже layout). Residency режим не читает.
        const anchor = resolveChunkTraceGridAnchor(
            this.config.debug.grid_anchor,
            {
                focusCellX: this._focusCell.x,
                focusCellY: this._focusCell.y,
                focusCellZ: this._focusCell.z,
                cellSize: this._grid.cellSize,
                heroLayoutX: focus?.canonicalLayoutPosition.x ?? 0,
                heroLayoutY: focus?.canonicalLayoutPosition.y ?? 0,
                heroLayoutZ: focus?.canonicalLayoutPosition.z ?? 0,
                heroValid: focus?.valid === true,
            },
            CHUNK_TRACE_GRID_ANCHOR_AXES_XYZ,
            this._traceAnchorLayout,
        );
        // inner_lattice — читаемость кубов: off = 4 рамки; near/all — клеточная
        // разлиновка ГРАНЕЙ окон (верх/низ XZ + вертикали боков, без внутренних
        // сечений; общий cap делений в writer-е).
        const lattice = this.config.debug.inner_lattice;
        this._debugTrace.updateVolume({
            enabled: true,
            cellSize: this._grid.cellSize,
            bands: [
                { id: "preload", window: residency.preload_window, color: ISLAND_FIELD_RESIDENCY_COLORS.preload, lattice: lattice === "all" },
                { id: "far", window: residency.far_window, color: ISLAND_FIELD_RESIDENCY_COLORS.far, lattice: lattice === "all" },
                { id: "mid", window: residency.mid_window, color: ISLAND_FIELD_RESIDENCY_COLORS.mid, lattice: lattice === "all" },
                { id: "near", window: residency.near_window, color: ISLAND_FIELD_RESIDENCY_COLORS.near, lattice: lattice !== "off" },
            ],
            focusCellX: this._focusCell.x,
            focusCellY: this._focusCell.y,
            focusCellZ: this._focusCell.z,
            configRevision: islandFieldGenerationStateKey(this.config),
            centerX: anchor.x,
            centerY: anchor.y,
            centerZ: anchor.z,
            heightOffset: this.config.debug.trace_height_offset,
            focusCellHighlightEnabled: this.config.debug.show_focus_cell,
            gridAnchorMode: this.config.debug.grid_anchor,
        });
    }

    private _releaseDebugTrace() {
        this._debugTrace?.dispose();
        this._debugTrace = null;
    }

    private _refreshCurrentMetrics() {
        let near = 0;
        let mid = 0;
        let far = 0;
        let preload = 0;
        let meshes = 0;
        let visible = 0;
        let triangles = 0;
        let bytes = 0;
        let transitions = 0;
        let retiring = 0;
        this._records.forEach((record) => {
            if (record.tier === "near") near++;
            else if (record.tier === "mid") mid++;
            else if (record.tier === "far") far++;
            else if (record.tier === "preload") preload++;
            if (record.mesh) {
                meshes++;
                if (record.mesh.visible) visible++;
                triangles += record.triangles;
                bytes += record.geometryBytes;
            }
            if (record.lodMesh) {
                meshes++;
                if (record.lodMesh.visible) visible++;
                triangles += record.lodTriangles;
                bytes += record.lodGeometryBytes;
            }
            if (Math.abs(record.renderFade - record.targetFade) > 0.0001 || record.lodMesh) transitions++;
            if (!record.retained) retiring++;
        });
        this.metrics.residentRecords = this._records.size;
        this.metrics.nearRecords = near;
        this.metrics.midRecords = mid;
        this.metrics.farRecords = far;
        this.metrics.preloadRecords = preload;
        this.metrics.meshCount = meshes;
        this.metrics.visibleMeshes = visible;
        this.metrics.triangles = triangles;
        this.metrics.geometryBytes = bytes;
        this.metrics.transitioningRecords = transitions;
        this.metrics.retiringRecords = retiring;
    }

    private _releaseRecordMesh(record: IslandFieldRecord) {
        if (record.mesh) this._disposeMesh(record.mesh);
        if (record.lodMesh) this._disposeMesh(record.lodMesh);
        record.mesh = null;
        record.lodMesh = null;
        record.lodTriangles = 0;
        record.lodGeometryBytes = 0;
        record.resolution = 0;
        record.hasMesh = false;
        record.frustumVisible = false;
        record.visible = false;
        record.triangles = 0;
        record.geometryBytes = 0;
        record.lodProgress = 1;
    }

    private _disposeMesh(mesh: Mesh) {
        mesh.geometry.dispose();
        // Материалы принадлежат mesh (per-mesh трио); compiled program общая и
        // остаётся в renderer-кэше для остальных островов.
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        materials.forEach(material => material.dispose());
        mesh.removeFromParent();
    }

    private _releaseRecord(record: IslandFieldRecord) {
        this._releaseRecordMesh(record);
    }

    private _releaseRecords() {
        this._records.forEach((record) => {
            this._releaseRecord(record);
            this.metrics.releasedRecords++;
        });
        this._records.clear();
        this._desiredKeys.clear();
        this._clearCurrentMetrics();
    }

    private _releaseProductionResources() {
        // Материалы освобождаются вместе со своими mesh в _releaseRecords.
        this._releaseRecords();
        this._residencyDirty = true;
    }

    private _releaseRuntimeResources() {
        this._releaseProductionResources();
        this._releaseDebugTrace();
        this.clear();
    }

    private _clearCurrentMetrics() {
        this.metrics.residentRecords = 0;
        this.metrics.nearRecords = 0;
        this.metrics.midRecords = 0;
        this.metrics.farRecords = 0;
        this.metrics.preloadRecords = 0;
        this.metrics.meshCount = 0;
        this.metrics.visibleMeshes = 0;
        this.metrics.triangles = 0;
        this.metrics.geometryBytes = 0;
        this.metrics.candidateCellsScanned = 0;
        this.metrics.transitioningRecords = 0;
        this.metrics.retiringRecords = 0;
    }

    private _notifyConfig(reason: string, commit: boolean) {
        const change = { reason, commit };
        this._configListeners.forEach(listener => listener(this.config, change));
    }
}

export default IslandField;
