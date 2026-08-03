import { Texture, Vector2, Vector3 } from "three";
import type { WebGLRenderer } from "three";
import { FolderApi } from "tweakpane";
import options from "../../options";

import { HeightParams, heightAtWorld, heightValueStatic } from "../MorphMesh/heightField";
import type { MorphMeshTerrainHeightConfig } from "../MorphMesh/MorphMeshEnvironmentConfig";
import { morphMeshTerrainConfigKey } from "../MorphMesh/MorphMeshEnvironmentConfig";
import { WorldFieldChunk } from "./WorldFieldChunk";
import { WorldChunkConfig, WorldFieldGenerator } from "./WorldFieldGenerator";
import { AnyUniformMap, WorldFieldState, WorldFieldSyncInput, WorldFieldUniformTarget } from "./WorldFieldTypes";
import {
    createDisabledGroundHeightMask,
    groundHeightMaskConfigKey,
    normalizeGroundHeightMaskConfig,
    sampleGroundHeightMask,
    type GroundHeightMaskConfig,
} from "./GroundHeightMask";
import {
    getChunkMainSize,
    normalizeWorldDataWindowSize,
    WORLD_DATA_WINDOW_LIMITS,
} from "../../config";
import { addConfigDebugToggle, addConfigDescriptionList, addConfigEnableBinding, addConfigResetButton } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import type { ConfigDescriptionItem, MonitorListItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import type { ProductionFocusSnapshot } from "./ProductionFocus";
import {
    WorldNavigationRuntime,
    type WorldTravelMode,
} from "./WorldNavigationRuntime";
import { planWorldFieldWindow, type WorldFieldWindowCoord } from "./WorldFieldWindowReuse";
import {
    createWorldFieldGenerationDefaults,
    ensureWorldFieldGenerationConfig,
    normalizeWorldFieldGenerationConfigInPlace,
    WORLD_FIELD_GENERATION_LIMITS,
} from "./WorldFieldGenerationConfig";
import { WorldFieldGenerationQueue } from "./WorldFieldGenerationQueue";
import { WorldFieldChunkLru } from "./WorldFieldChunkLru";
import { createWorldFieldChunkCacheKey } from "./WorldFieldGenerationKey";
import { WorldFieldGenerationLoader } from "./WorldFieldGenerationLoader";
import {
    WorldFieldSurfaceTextureAtlas,
    WorldFieldSurfaceTexturePublication,
    type WorldFieldSurfaceTextureChunkPatch,
    type WorldFieldSurfaceTextureChunkPatchBuilder,
    type WorldFieldSurfaceTexturePatchCommit,
    type WorldFieldSurfaceTexturePublishedSnapshot,
    type WorldFieldSurfaceTextureUploadSummary,
} from "./WorldFieldSurfaceTextureAtlas";


const createWorldChunkDefaults = (): WorldChunkConfig => ({
    enabled: true,
    ch_size: 1,
    chunkSize: getChunkMainSize(),
    chunkResolution: 128,
    generation: createWorldFieldGenerationDefaults(),
    debugShowGrid: false,
    debugShowCenterChunk: false,
    debugShowLocalBounds: false,
    debugShowSamples: false,
    debugShowStartPoints: false,
    debugShowTexture: false,
});
let world_chunk_config: WorldChunkConfig = createWorldChunkDefaults();

const WORLD_CHUNK_INFO: ConfigDescriptionItem[] = [
    { name: "world data", desc: "Включает единственную базовую CPU/GPU-сетку мира: активные клетки, height sampler и surface texture для всех потребителей." },
    { name: "base cell size", desc: "Размер одной базовой клетки в world units. Локальные Morph/Grass/Cloud клетки позже задаются целым множителем этой величины." },
    { name: "data window", desc: "Нечётная ширина активного окна WorldField в базовых клетках. Например 23 означает 23x23. Диапазон до 97 нужен для Tree radius 40 + Preload; texture budget автоматически снижает чрезмерное height samples/cell." },
    { name: "height samples/cell", desc: "Количество делений высоты вдоль ребра одной базовой клетки. Фактический шаг равен base cell size / samples." },
    { name: "rebuild world data", desc: "Ручная пересборка базового окна после правок. Обычный runtime сам перестраивается при изменении ключевых параметров." },
];

const WORLD_CHUNK_MONITORS: MonitorListItem[] = [
    { key: "activeChunkCount", label: "active cells", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "windowSize", label: "window cells", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "windowWorldSize", label: "world span", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "centerChunkX", label: "center x", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "centerChunkZ", label: "center z", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "px", label: "height step", format: (v: number) => Number(v || 0).toFixed(4) },
    { key: "surfaceMin", label: "surface min", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "surfaceMax", label: "surface max", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "retainedChunkCount", label: "retained cells", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "enteringChunkCount", label: "entering cells", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "leavingChunkCount", label: "leaving cells", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "topologyRevision", label: "topology rev", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "travelRevision", label: "travel rev", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "canonicalX", label: "C canonical X", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "canonicalY", label: "C canonical Y", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "canonicalZ", label: "C canonical Z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "localRenderX", label: "L local/render X", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "localRenderY", label: "L local/render Y", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "localRenderZ", label: "L local/render Z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "renderRebaseX", label: "R render rebase X", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "renderRebaseY", label: "R render rebase Y", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "renderRebaseZ", label: "R render rebase Z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "frameInvariantError", label: "C/L/R error", format: (v: number) => Number(v || 0).toExponential(2) },
];

const WORLD_CHUNK_DEBUG_INFO: ConfigDescriptionItem[] = [
    { name: "D", desc: "Header-кнопка включает или выключает только лёгкие layout traces. Texture Preview управляется отдельно и никогда не включается этой кнопкой." },
    { name: "grid / center / local", desc: "Grid показывает все активные чанки, center — центральный чанк окна, local — локальные bounds текущего окна." },
    { name: "samples / starts", desc: "Samples показывает точки высот, starts — стартовые углы чанков. Тяжёлая и перекрывающая сцену texture preview вынесена в отдельную группу." },
];

const WORLD_GENERATION_INFO: ConfigDescriptionItem[] = [
    { name: "frame budget", desc: "Максимальное main-thread время генерации WorldField за кадр. Один чанк продолжает строиться малыми sample-batch между кадрами." },
    { name: "completed/frame", desc: "Вторичный предел готовых чанков за кадр; временной budget остаётся главным ограничением." },
    { name: "LRU", desc: "Хранит недавно покинутые immutable height-чанки. Возврат в клетку не вызывает повторный build при совпадении content fingerprint." },
    { name: "generation", desc: "Live Apply, дальний placement и обычный shell-crossing проходят через одну очередь; Camera jobs не создаёт." },
];

type WorldFieldPendingWindow = {
    readonly requestRevision: number;
    readonly generationRevision: number;
    readonly generationFingerprint: string;
    readonly buildStateKey: string;
    readonly centerChunkX: number;
    readonly centerChunkZ: number;
    readonly centerFieldX: number;
    readonly centerFieldZ: number;
    readonly windowSize: number;
    readonly amplitude: number;
    readonly frequency: number;
    readonly terrain: MorphMeshTerrainHeightConfig | null;
    readonly config: WorldChunkConfig;
    readonly coords: readonly WorldFieldWindowCoord[];
    readonly chunks: Map<string, WorldFieldChunk>;
    readonly retainedKeys: Set<string>;
    readonly changedCoords: WorldFieldWindowCoord[];
    readonly total: number;
    readonly retained: number;
    readonly cacheReused: number;
    built: number;
};

type WorldFieldSurfaceTarget = {
    readonly requestRevision: number;
    readonly buildStateKey: string;
    readonly generationFingerprint: string;
    readonly centerChunkX: number;
    readonly centerChunkZ: number;
    readonly windowSize: number;
    readonly amplitude: number;
    readonly chunkSize: number;
    readonly chunkResolution: number;
    readonly coords: readonly WorldFieldWindowCoord[];
    readonly chunks: ReadonlyMap<string, WorldFieldChunk>;
    readonly changedCoords: readonly WorldFieldWindowCoord[];
    readonly publishesPendingWindow: boolean;
};

type WorldFieldSurfaceTransition = {
    readonly mode: "staging" | "relocation";
    readonly target: WorldFieldSurfaceTarget;
    readonly atlas: WorldFieldSurfaceTextureAtlas;
    readonly patchCoords: readonly WorldFieldWindowCoord[];
    readonly patches: WorldFieldSurfaceTextureChunkPatch[];
    patchIndex: number;
    builder: WorldFieldSurfaceTextureChunkPatchBuilder | null;
    commit: WorldFieldSurfaceTexturePatchCommit | null;
    completedChunks: number;
    uploadBytes: number;
    uploadRects: number;
    uploadMs: number;
    fullAtlasUploads: number;
};

export class WorldField {
    readonly noisePeriod = 289;
    static guiFolder: FolderApi | null = null;
    readonly chunkConfig: WorldChunkConfig

    origin = new Vector3();
    fieldOffset = new Vector2();
    speed = new Vector2();
    dPosMapTime = new Vector2();
    private readonly _worldPhase = new Vector2();
    /**
     * Единственный runtime frame навигации. Legacy layout offset остаётся
     * alias-ом его transform, а не второй копией состояния.
     */
    readonly navigation = new WorldNavigationRuntime();
    private readonly _layoutScrollOffset = this.navigation.layoutScrollOffset;
    private readonly _travelResetStep = new Vector3();
    heightTexture: Texture | null = null;
    heightTextureSize = 0;
    heightTexturePx = 0;
    private readonly _surfaceTexturePublication = new WorldFieldSurfaceTexturePublication();
    private _surfaceTransition: WorldFieldSurfaceTransition | null = null;
    private readonly _surfaceTextureRingOffset = new Vector2();
    private _surfaceTextureWindowChunks = 1;
    private _surfaceTextureChunkResolution = 1;
    private _surfaceTextureStateKey = "";
    private _surfaceUploadBytesTotal = 0;
    private _surfaceUploadRectsTotal = 0;
    private _surfaceUploadMsTotal = 0;
    private _surfaceFullUploadCountTotal = 0;
    private _surfaceTextureAllocationMsMax = 0;
    /** Shared GPU height texture owners; visual MorphMesh is only one consumer. */
    private readonly _surfaceTextureConsumers = new Set<string>();
    private readonly _surfaceTextureFieldCenter = new Vector2();
    private readonly _surfaceTextureOffset = new Vector2();
    private readonly _tmpFieldShiftWorld = new Vector3();
    private readonly _tmpHeightTextureCenterField = new Vector2();
    private readonly _tmpSampleFieldPosition = new Vector2();
    private readonly _tmpProductionFocusWorld = new Vector3();
    private readonly _productionFocusCanonicalLayout = new Vector3();
    private readonly _productionFocusDataCenter = new Vector2();
    private readonly _productionFocusVelocity = new Vector2();
    private readonly _generationPriorityDirection = new Vector2(Number.NaN, Number.NaN);
    private _productionFocusTravelRevision = 0;
    private _productionFocusValid = false;

    time = 0;
    amplitude = 0;
    frequency = 1;
    private _publishedAmplitude = 0;
    private _publishedFrequency = 1;
    private _publishedTerrainConfig: MorphMeshTerrainHeightConfig | null = null;
    private _terrainConfig: MorphMeshTerrainHeightConfig | null = null;
    private _terrainConfigKey = "legacy";
    private _groundHeightMask = createDisabledGroundHeightMask();
    private _groundHeightMaskKey = "off";
    readonly generator = new WorldFieldGenerator();
    readonly activeChunks = new Map<string, WorldFieldChunk>();
    private readonly _generationQueue = new WorldFieldGenerationQueue();
    private readonly _chunkLru = new WorldFieldChunkLru();
    private readonly _generationLoader = new WorldFieldGenerationLoader();
    private _pendingWindow: WorldFieldPendingWindow | null = null;
    private _requestRevision = 0;
    private _generationRevision = 0;
    private _latestGenerationFingerprint = "";
    private _requestedChunkBuildStateKey = "";
    private _lastRequestedTravelRevision = 0;
    private _generationLastFrameStepMs = 0;
    private _generationMaxFrameStepMs = 0;
    private _lastCompletedRequestedChunks = 0;
    private _lastCompletedBuiltChunks = 0;
    private _lastCompletedReusedChunks = 0;
    chunkDebug = {
        activeChunkCount: 0,
        windowSize: 1,
        windowWorldSize: 0,
        centerChunkX: 0,
        centerChunkZ: 0,
        centerFieldX: 0,
        centerFieldZ: 0,
        chunkSize: 0,
        chunkResolution: 0,
        px: 0,
        samplePointCount: 0,
        surfaceMin: 0,
        surfaceMax: 0,
        hasCenterChunk: false,
        retainedChunkCount: 0,
        enteringChunkCount: 0,
        leavingChunkCount: 0,
        enteringShellCount: 0,
        leavingShellCount: 0,
        topologyRevision: 0,
        dataWindowRelocationCount: 0,
        travelRevision: 0,
        canonicalX: 0,
        canonicalY: 0,
        canonicalZ: 0,
        localRenderX: 0,
        localRenderY: 0,
        localRenderZ: 0,
        renderRebaseX: 0,
        renderRebaseY: 0,
        renderRebaseZ: 0,
        frameInvariantError: 0,
        requestedChunkCount: 0,
        builtChunkCount: 0,
        reusedChunkCount: 0,
        pendingChunkCount: 0,
        generationLastStepMs: 0,
        generationMaxStepMs: 0,
        generationStaleRejected: 0,
        generationStatus: "ready",
        lruHits: 0,
        lruMisses: 0,
        lruStatus: "0 chunks / 0 B",
        surfacePartialUploadBytes: 0,
        surfacePartialUploadRects: 0,
        surfaceUploadMs: 0,
        surfaceFullUploadCount: 0,
        surfaceFullFillCount: 0,
        surfaceUploadStatus: "idle",
    }
    private _chunkBuildStateKey = "";
    private _chunkDataStateKey = "";
    private _hasBuiltChunkWindow = false;
    private _publishedWindowSize = 0;
    private _publishedChunkSize = 0;
    private _publishedChunkResolution = 0;
    constructor(input: Partial<WorldFieldSyncInput> | null = null) {
        this.chunkConfig = options.Read("-world_chunk_config", world_chunk_config, true);
        this.chunkConfig.ch_size = normalizeWorldDataWindowSize(this.chunkConfig.ch_size, world_chunk_config.ch_size);
        const generation = ensureWorldFieldGenerationConfig(this.chunkConfig);
        this._chunkLru.configure({
            capacity: generation.lru_capacity,
            byteCapacity: generation.lru_capacity_bytes,
        });

        if (input) {
            this.sync({
                amplitude: input.amplitude ?? this.amplitude,
                frequency: input.frequency ?? this.frequency,
                speed: input.speed ?? this.speed,
                time: input.time ?? this.time,
                fieldOffset: input.fieldOffset ?? this.fieldOffset,
                origin: input.origin ?? this.origin,
            });
        }
        this.rebuildChunkWindow();
    }

    sync(input: WorldFieldSyncInput) {
        this.time = input.time;
        this.amplitude = input.amplitude;
        this.frequency = input.frequency;

        this.speed.copy(input.speed);
        this.fieldOffset.copy(input.fieldOffset);
        this.origin.copy(input.origin);

        this.updatePhase();
        this._rebuildChunksIfNeeded();
        return this;
    }

    /**
     * Единственный Hero-driven адрес production data window. Snapshot
     * копируется: WorldField не удерживает mutable ProductionFocus владельца.
     * Camera намеренно отсутствует.
     */
    setProductionFocus(focus: ProductionFocusSnapshot | null | undefined) {
        if (focus && focus.valid) {
            this._productionFocusCanonicalLayout.copy(focus.canonicalLayoutPosition);
            this._productionFocusVelocity.set(focus.heroVelocity.x, focus.heroVelocity.z);
            this._productionFocusTravelRevision = Number(focus.travelRevision) || 0;
            this._productionFocusValid = true;
            this.navigation.setFramePositions(
                focus.canonicalWorldPosition
                    ?? this._tmpProductionFocusWorld
                        .copy(focus.origin)
                        .add(focus.canonicalLayoutPosition),
                focus.localRenderPosition ?? focus.heroWorldPosition,
            );
        } else {
            this._productionFocusValid = false;
            this._productionFocusVelocity.set(0, 0);
        }

        const revisionBefore = this.navigation.travelRevision;
        this._rebuildChunksIfNeeded();
        this._syncChunkDebug();
        return this.navigation.travelRevision !== revisionBefore;
    }

    /**
     * Advances only the procedural sampling phase. Physics substeps use this
     * between two already-synchronised frame times; it intentionally performs
     * no chunk rebuild, texture upload or material work.
     */
    setSamplingTime(time: number) {
        if (!Number.isFinite(time)) return this.time;
        this.time = time;
        this.updatePhase();
        return this.time;
    }

    updatePhase(out: Vector2 = this.dPosMapTime) {
        const phaseWorld = this._getPhaseWorld(this._worldPhase);
        out.set(
            phaseWorld.x * this.frequency,
            phaseWorld.y * this.frequency
        );
        this.navigation.updateAutonomousSamplingOffset(
            phaseWorld.x,
            -phaseWorld.y,
            this.getWorldPeriod(),
        );
        return out;
    }

    getHeightParams(): HeightParams {
        const hasPublishedData = this._hasBuiltChunkWindow;
        return {
            amplitude: hasPublishedData ? this._publishedAmplitude : this.amplitude,
            frequency: hasPublishedData ? this._publishedFrequency : this.frequency,
            speed: this.speed.clone(),
            time: this.time,
            fieldOffset: this.fieldOffset.clone(),
            terrain: hasPublishedData ? this._publishedTerrainConfig : this._terrainConfig,
        };
    }

    setTerrainConfig(config: MorphMeshTerrainHeightConfig | null | undefined) {
        const next = config?.enabled ? { ...config } : null;
        const nextKey = morphMeshTerrainConfigKey(next);
        if (nextKey === this._terrainConfigKey) return false;
        this._terrainConfig = next;
        this._terrainConfigKey = nextKey;
        this._requestedChunkBuildStateKey = "";
        return true;
    }

    setGroundHeightMaskConfig(config: Partial<GroundHeightMaskConfig> | null | undefined) {
        const next = normalizeGroundHeightMaskConfig(config);
        const nextKey = groundHeightMaskConfigKey(next);
        if (nextKey === this._groundHeightMaskKey) return false;
        this._groundHeightMask = next;
        this._groundHeightMaskKey = nextKey;
        return true;
    }

    getGroundHeightMaskKey() {
        if (!this._groundHeightMask.enabled) return "off";
        // CPU-компактизация roots зависит и от параметров mask, и от самих
        // height-data. Центр streaming-окна намеренно не входит в data key:
        // полёт обслуживается edge-stream, без полного layout rebuild.
        return `${this._groundHeightMaskKey}|${this._chunkDataStateKey || this._getChunkDataStateKey()}`;
    }

    isGroundHeightMaskEnabled() {
        return this._groundHeightMask.enabled;
    }

    sampleGroundHeightMaskAtField(fieldX: number, fieldZ: number) {
        const period = this.getWorldPeriod();
        if (period > 0.0001) {
            fieldX -= Math.round((fieldX - this.chunkDebug.centerFieldX) / period) * period;
            fieldZ -= Math.round((fieldZ - this.chunkDebug.centerFieldZ) / period) * period;
        }
        return sampleGroundHeightMask(
            this.sampleHeightField(fieldX, fieldZ),
            this._groundHeightMask,
        );
    }

    getState(): WorldFieldState {
        return {
            ...this.getHeightParams(),
            origin: this.origin.clone(),
            dPosMapTime: this.dPosMapTime.clone(),
        };
    }

    initGUI(parentFolder: FolderApi | null = null) {
        if (WorldField.guiFolder) return WorldField.guiFolder;

        const folder = WorldField.guiFolder = parentFolder ?? options.gui.addFolder({
            title: "Chunks",
            expanded: false,
        });

        const _save = (rebuild = false) => {
            this.saveWorldChunkConfig();
            if (rebuild) {
                this.rebuildChunkWindow();
            }
        };

        addConfigDescriptionList({
            folder,
            expanded: false,
            items: WORLD_CHUNK_INFO,
            model: this.chunkDebug,
            monitors: WORLD_CHUNK_MONITORS,
        });
		const worldDataEnabledBinding = folder.addInput(this.chunkConfig, "enabled", { label: "world data" }).on("change", () => _save(true));
		addConfigEnableBinding({
			folder,
			model: this.chunkConfig as unknown as Record<string, any>,
			key: "enabled",
			onChange: () => _save(true),
			tooltip: "Включает общие чанковые данные высоты и выборки WorldField",
			sourceBinding: worldDataEnabledBinding,
		});
        addConfigResetButton({
            folder,
            target: this.chunkConfig as unknown as Record<string, any>,
            getDefaults: () => createWorldChunkDefaults() as unknown as Record<string, any>,
            onReset: () => _save(true),
            tooltip: "Reset World data",
        });
        folder.addInput(this.chunkConfig, "chunkSize", { label: "base cell size", min: 5, max: 1000, step: 1 }).on("change", () => _save(true));
        folder.addInput(this.chunkConfig, "ch_size", { label: "data window", min: 1, max: WORLD_DATA_WINDOW_LIMITS.max, step: 2 }).on("change", () => _save(true));
        folder.addInput(this.chunkConfig, "chunkResolution", { label: "height samples/cell", min: 8, max: 512, step: 1 }).on("change", () => _save(true));
        folder.addButton({ title: "rebuild world data" }).on("click", () => { this.rebuildChunkWindow(); });

        const generationFolder = folder.addFolder({ title: "Background Generation", expanded: false });
        addConfigDescriptionList({
            folder: generationFolder,
            expanded: false,
            items: WORLD_GENERATION_INFO,
        });
        const generation = ensureWorldFieldGenerationConfig(this.chunkConfig);
        const saveGeneration = () => {
            normalizeWorldFieldGenerationConfigInPlace(generation);
            this.saveWorldChunkConfig();
        };
        addConfigResetButton({
            folder: generationFolder,
            target: generation as unknown as Record<string, any>,
            getDefaults: () => createWorldFieldGenerationDefaults() as unknown as Record<string, any>,
            onReset: saveGeneration,
            tooltip: "Reset background generation budget and LRU",
        });
        generationFolder.addInput(generation, "frame_budget_ms", {
            label: "budget, ms",
            ...WORLD_FIELD_GENERATION_LIMITS.frame_budget_ms,
            step: 0.1,
        }).on("change", saveGeneration);
        generationFolder.addInput(generation, "sample_batch_size", {
            label: "samples/batch",
            ...WORLD_FIELD_GENERATION_LIMITS.sample_batch_size,
            step: 16,
        }).on("change", saveGeneration);
        generationFolder.addInput(generation, "max_completed_chunks_per_frame", {
            label: "completed/frame",
            ...WORLD_FIELD_GENERATION_LIMITS.max_completed_chunks_per_frame,
            step: 1,
        }).on("change", saveGeneration);
        generationFolder.addInput(generation, "lru_capacity", {
            label: "LRU chunks",
            ...WORLD_FIELD_GENERATION_LIMITS.lru_capacity,
            step: 1,
        }).on("change", saveGeneration);
        generationFolder.addInput(generation, "lru_capacity_bytes", {
            label: "LRU bytes (0=off)",
            ...WORLD_FIELD_GENERATION_LIMITS.lru_capacity_bytes,
            step: 1024 * 1024,
        }).on("change", saveGeneration);
        generationFolder.addMonitor(this.chunkDebug, "generationStatus", { label: "generation" });
        generationFolder.addMonitor(this.chunkDebug, "generationLastStepMs", {
            label: "last step, ms",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(3),
        });
        generationFolder.addMonitor(this.chunkDebug, "generationMaxStepMs", {
            label: "max step, ms",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(3),
        });
        generationFolder.addMonitor(this.chunkDebug, "lruStatus", { label: "LRU" });
        generationFolder.addMonitor(this.chunkDebug, "surfaceUploadStatus", { label: "surface upload" });

        const debugFolder = folder.addFolder({ title: "Layout Trace (Трассировка)", expanded: false });
        const debugTraceState = { enabled: false };
        const debugTraceKeys: Array<keyof WorldChunkConfig> = [
            "debugShowGrid",
            "debugShowCenterChunk",
            "debugShowLocalBounds",
            "debugShowSamples",
            "debugShowStartPoints",
        ];
        const syncDebugTraceState = () => {
            debugTraceState.enabled = debugTraceKeys.some(key => this.chunkConfig[key] === true);
        };
        const saveDebug = () => {
            this.saveWorldChunkConfig();
            syncDebugTraceState();
        };
        syncDebugTraceState();
        addConfigDescriptionList({
            folder: debugFolder,
            expanded: false,
            items: WORLD_CHUNK_DEBUG_INFO,
        });
        addConfigDebugToggle({
            folder: debugFolder,
            model: debugTraceState,
            key: "enabled",
            tooltip: "Toggle lightweight world chunk traces (Лёгкая трассировка чанков)",
            onChange: (enabled) => {
                debugTraceKeys.forEach(key => {
                    (this.chunkConfig as any)[key] = enabled;
                });
                saveDebug();
                (debugFolder as any)?.refresh?.();
            },
        });
        debugFolder.addInput(this.chunkConfig, "debugShowGrid", { label: "Grid (Сетка)" }).on("change", saveDebug);
        debugFolder.addInput(this.chunkConfig, "debugShowCenterChunk", { label: "Center (Центр)" }).on("change", saveDebug);
        debugFolder.addInput(this.chunkConfig, "debugShowLocalBounds", { label: "Local Bounds (Границы)" }).on("change", saveDebug);
        debugFolder.addInput(this.chunkConfig, "debugShowSamples", { label: "Height Samples (Точки)" }).on("change", saveDebug);
        debugFolder.addInput(this.chunkConfig, "debugShowStartPoints", { label: "Start Points (Начала)" }).on("change", saveDebug);

        const textureFolder = debugFolder.addFolder({ title: "Texture Preview (Текстура)", expanded: false });
        addConfigDescriptionList({
            folder: textureFolder,
            expanded: false,
            items: [{ name: "D", desc: "Отдельно показывает surface texture. По умолчанию выключено; Layout Trace эту плоскость не включает." }],
        });
        addConfigDebugToggle({
            folder: textureFolder,
            model: this.chunkConfig as unknown as Record<string, any>,
            key: "debugShowTexture",
            tooltip: "Surface texture preview (Предпросмотр текстуры)",
            propagateToAncestors: false,
            onChange: () => this.saveWorldChunkConfig(),
        });

        // folder.addMonitor(this.chunkDebug, "activeChunkCount", { label: "active", readonly: true });
        // folder.addMonitor(this.chunkDebug, "windowSize", { label: "window n", readonly: true });
        // folder.addMonitor(this.chunkDebug, "windowWorldSize", { label: "window size", readonly: true, format: (v: number) => v.toFixed(2) });
        // folder.addMonitor(this.chunkDebug, "centerChunkX", { label: "center x", readonly: true });
        // folder.addMonitor(this.chunkDebug, "centerChunkZ", { label: "center z", readonly: true });
        // folder.addMonitor(this.chunkDebug, "centerFieldX", { label: "field x", readonly: true, format: (v: number) => v.toFixed(4) });
        // folder.addMonitor(this.chunkDebug, "centerFieldZ", { label: "field z", readonly: true, format: (v: number) => v.toFixed(4) });
        // folder.addMonitor(this.chunkDebug, "chunkSize", { label: "size", readonly: true });
        // folder.addMonitor(this.chunkDebug, "chunkResolution", { label: "res", readonly: true });
        // folder.addMonitor(this.chunkDebug, "px", { label: "sample step", readonly: true, format: (v: number) => v.toFixed(4) });
        // folder.addMonitor(this.chunkDebug, "samplePointCount", { label: "points/edge", readonly: true });
        // folder.addMonitor(this.chunkDebug, "surfaceMin", { label: "surface min", readonly: true, format: (v: number) => v.toFixed(4) });
        // folder.addMonitor(this.chunkDebug, "surfaceMax", { label: "surface max", readonly: true, format: (v: number) => v.toFixed(4) });
        // folder.addMonitor(this.chunkDebug, "hasCenterChunk", { label: "has center", readonly: true });

        this._syncChunkDebug();
        return folder;
    }

    rebuildChunkWindow() {
        this._requestChunkWindow(true);
        return this.activeChunks;
    }

    /**
     * Единственный Stage 4.1 frame-owner. Scheduling requests are cheap and may
     * happen from sync/focus, but only this method advances samples, publishes a
     * coherent window and submits partial texture uploads.
     */
    advanceBackgroundGeneration(renderer: WebGLRenderer) {
        if (!this.chunkConfig.enabled) {
            this._disableBackgroundGeneration();
            return this.chunkDebug;
        }

        this._requestChunkWindow(false);
        const generation = ensureWorldFieldGenerationConfig(this.chunkConfig);
        this._chunkLru.configure({
            capacity: generation.lru_capacity,
            byteCapacity: generation.lru_capacity_bytes,
        });

        const stepStartedAt = performance.now();
        if (this._pendingWindow && this._generationQueue.hasWork) {
            this._generationQueue.advance({
                budgetMs: generation.frame_budget_ms,
                sampleBatchSize: generation.sample_batch_size,
                maxCompletedChunks: generation.max_completed_chunks_per_frame,
                onComplete: (chunk, context) => {
                    const pending = this._pendingWindow;
                    if (!pending
                        || pending.requestRevision !== context.requestRevision
                        || pending.generationRevision !== context.generationRevision
                        || pending.generationFingerprint !== context.generationFingerprint) {
                        this._chunkLru.set(
                            createWorldFieldChunkCacheKey(context.generationFingerprint, chunk.chunkX, chunk.chunkZ),
                            context.generationFingerprint,
                            chunk,
                        );
                        return;
                    }
                    pending.chunks.set(chunk.key, chunk);
                    pending.built += 1;
                },
            });
        } else {
            this._generationQueue.advance({
                budgetMs: 0,
                sampleBatchSize: generation.sample_batch_size,
                maxCompletedChunks: generation.max_completed_chunks_per_frame,
            });
        }

        const elapsed = Math.max(0, performance.now() - stepStartedAt);
        const remainingBudget = Math.max(0, generation.frame_budget_ms - elapsed);
        this._advanceSurfacePublication(renderer, remainingBudget);
        this._generationLastFrameStepMs = Math.max(0, performance.now() - stepStartedAt);
        this._generationMaxFrameStepMs = Math.max(
            this._generationMaxFrameStepMs,
            this._generationLastFrameStepMs,
        );
        this._syncGenerationDebug();
        return this.chunkDebug;
    }

    updateSurfaceTexture() {
        // Compatibility/read-only accessor. Stage 4.1 generation and upload are
        // advanced only by `advanceBackgroundGeneration(renderer)`.
        this._getSurfaceTextureOffset(this._surfaceTextureOffset);
        return this.heightTexture;
    }

    // Phase 2e: размер surface texture раньше не был ограничен — GUI-max
    // (ch_size=31, chunkResolution=512) давал текстуру ~15873² ≈ 1 GB.
    // Tiled ring хранит каждый chunk как (resolution + 1)², поэтому сторона
    // atlas равна windowSize * (chunkResolution + 1). Кламп выполняется ДО
    // generation fingerprint/job scheduling, а не внутри texture upload.
    private static readonly MAX_SURFACE_TEXTURE_RESOLUTION = 2048;
    private _surfaceBudgetWarnedKey = "";
    private _guardSurfaceTextureBudget(windowSize: number) {
        const requested = Math.max(8, Math.floor(this.chunkConfig.chunkResolution));
        const maxChunkResolution = Math.max(
            8,
            Math.floor(WorldField.MAX_SURFACE_TEXTURE_RESOLUTION / Math.max(1, windowSize)) - 1,
        );
        if (requested <= maxChunkResolution) return;

        const warnKey = `${windowSize}|${requested}`;
        if (this._surfaceBudgetWarnedKey !== warnKey) {
            this._surfaceBudgetWarnedKey = warnKey;
            console.warn("[WorldField][surface_texture_budget]", {
                requestedChunkResolution: requested,
                clampedChunkResolution: maxChunkResolution,
                windowSize,
                maxTextureResolution: WorldField.MAX_SURFACE_TEXTURE_RESOLUTION,
                reason: "windowSize * (chunkResolution + 1) exceeds tiled surface texture budget; chunkResolution clamped",
            });
        }
        this.chunkConfig.chunkResolution = maxChunkResolution;
    }

    getChunkAtField(fieldX: number, fieldZ: number) {
        const chunkSize = this._publishedChunkSize > 0
            ? this._publishedChunkSize
            : this.chunkConfig.chunkSize;
        const chunkX = this.generator.getChunkIndex(fieldX, chunkSize);
        const chunkZ = this.generator.getChunkIndex(fieldZ, chunkSize);
        const chunk = this.activeChunks.get(this.generator.getChunkKey(chunkX, chunkZ)) ?? null;
        if (chunk?.containsWorld(fieldX, fieldZ)) return chunk;
        return null;
    }

    getChunkAtWorld(x: number, z: number) {
        const fieldPos = this._getDataFieldPosition(x, z);
        return this.getChunkAtField(fieldPos.x, fieldPos.y);
    }

    getCenterChunk() {
        return this.activeChunks.get(
            this.generator.getChunkKey(this.chunkDebug.centerChunkX, this.chunkDebug.centerChunkZ)
        ) ?? null;
    }

    fieldToWorldPosition(fieldX: number, fieldZ: number, y = this.origin.y, out: Vector3 = new Vector3()) {
        const shift = this.getFieldShiftWorld(1, this._tmpFieldShiftWorld);
        return out.set(
            this.origin.x + fieldX + shift.x,
            y,
            this.origin.z + fieldZ + shift.z,
        );
    }

    dataFieldToWorldPosition(
        fieldX: number,
        fieldZ: number,
        y = this.origin.y,
        out: Vector3 = new Vector3(),
    ) {
        return this.navigation.dataFieldToWorldPosition(fieldX, fieldZ, y, this.origin, out);
    }

    getHeightTextureCenterField(out: Vector2 = new Vector2()) {
        return out.copy(this._surfaceTextureFieldCenter);
    }

    getHeightTextureCenterWorld(y = this.origin.y, out: Vector3 = new Vector3()) {
        const centerField = this.getHeightTextureCenterField(this._tmpHeightTextureCenterField);
        return this.dataFieldToWorldPosition(centerField.x, centerField.y, y, out);
    }

    getDataWindowCenterField(out: Vector2 = new Vector2()) {
        return out.copy(this._getFieldCenterPosition());
    }

    getProductionFocusLocalRenderPosition(out: Vector3 = new Vector3()) {
        if (!this._productionFocusValid) return null;
        return out.copy(this.navigation.localRenderPosition);
    }

    worldToFieldPosition(posWorld: Vector3, out: Vector2 = new Vector2()) {
        return this.worldToFieldXZ(posWorld.x, posWorld.z, out);
    }

    worldToFieldXZ(worldX: number, worldZ: number, out: Vector2 = new Vector2()) {
        const phaseWorld = this._getPhaseWorld(this._worldPhase);
        const localX = worldX - this.origin.x;
        const localZ = worldZ - this.origin.z;
        return out.set(
            localX + phaseWorld.x,
            localZ - phaseWorld.y,
        );
    }

    /**
     * Unwrapped active-data field. Unlike raw shader phase, this transform
     * removes WORLD_SCROLL and periodic wrapping, so chunk keys/records stay
     * identical for HERO_MOVE and WORLD_SCROLL at one canonical address.
     */
    worldToDataFieldXZ(worldX: number, worldZ: number, out: Vector2 = new Vector2()) {
        return this.navigation.worldToDataFieldXZ(worldX, worldZ, this.origin, out);
    }

    worldToDataFieldPosition(posWorld: Vector3, out: Vector2 = new Vector2()) {
        return this.worldToDataFieldXZ(posWorld.x, posWorld.z, out);
    }

    /**
     * Канонические координаты authored-документа. В отличие от runtime/layout
     * преобразований они не наследуют ни procedural phase, ни WORLD_SCROLL:
     * редакторская карта остаётся закреплена за сохранёнными клетками мира.
     */
    worldToAuthoredFieldXZ(worldX: number, worldZ: number, out: Vector2 = new Vector2()) {
        return out.set(
            worldX - this.origin.x,
            worldZ - this.origin.z,
        );
    }

    /**
     * Stable chunk-layout coordinates. Unlike sampling field-space this omits
     * autonomous `time * speed`, but preserves the unwrapped WORLD_SCROLL
     * displacement so debug cells stay attached to the world rather than to
     * the moving procedural pattern.
     */
    worldToLayoutFieldXZ(worldX: number, worldZ: number, out: Vector2 = new Vector2()) {
        return out.set(
            worldX - this.origin.x - this._layoutScrollOffset.x,
            worldZ - this.origin.z - this._layoutScrollOffset.y,
        );
    }

    layoutFieldToWorldPosition(
        fieldX: number,
        fieldZ: number,
        y = this.origin.y,
        out: Vector3 = new Vector3(),
    ) {
        return out.set(
            this.origin.x + fieldX + this._layoutScrollOffset.x,
            y,
            this.origin.z + fieldZ + this._layoutScrollOffset.y,
        );
    }

    sampleHeightWorld(posWorld: Vector3) {
        const surfaceHeight = this._sampleHeightFromSurfaceGrid(posWorld);
        if (surfaceHeight != null) return surfaceHeight;
        return this._sampleHeightFromChunksOrFallback(posWorld);
    }

    sampleHeightField(fieldX: number, fieldZ: number) {
        const chunk = this.getChunkAtField(fieldX, fieldZ);
        if (chunk) return chunk.sampleHeightWorld(fieldX, fieldZ);
        const worldPos = this.dataFieldToWorldPosition(fieldX, fieldZ, this.origin.y, this._tmpFieldShiftWorld);
        return this.sampleHeight(worldPos, this.origin) - this.origin.y;
    }

    /**
     * Canonical authored/layout sample without camera focus, runtime time phase
     * or WORLD_SCROLL presentation offset. World Map uses this path so a fixed
     * document address always resolves to the same terrain value.
     */
    sampleStaticHeightField(fieldX: number, fieldZ: number) {
        return heightValueStatic(
            fieldX,
            fieldZ,
            this.amplitude,
            this.frequency,
            this._terrainConfig,
        );
    }

    sampleStaticGroundHeightMaskAtField(fieldX: number, fieldZ: number) {
        return sampleGroundHeightMask(
            this.sampleStaticHeightField(fieldX, fieldZ),
            this._groundHeightMask,
        );
    }

    samplePointWorld(posWorld: Vector3) {
        return new Vector3(posWorld.x, this.sampleHeightWorld(posWorld), posWorld.z);
    }

    samplePointField(fieldX: number, fieldZ: number, out: Vector3 = new Vector3()) {
        const world = this.dataFieldToWorldPosition(fieldX, fieldZ, this.origin.y, this._tmpFieldShiftWorld);
        const localY = this.sampleHeightField(fieldX, fieldZ);
        return out.set(world.x, this.origin.y + localY, world.z);
    }

    sampleNormalWorld(posWorld: Vector3, eps = 0.5) {
        const safeEps = Math.max(0.0001, eps);
        const h = this.sampleHeightWorld(posWorld);
        const hx = this.sampleHeightWorld(posWorld.clone().add(new Vector3(safeEps, 0, 0)));
        const hz = this.sampleHeightWorld(posWorld.clone().add(new Vector3(0, 0, safeEps)));
        return new Vector3(-(hx - h), safeEps, -(hz - h)).normalize();
    }

    sampleNormalField(fieldX: number, fieldZ: number, eps = 0.5, out: Vector3 = new Vector3()) {
        const safeEps = Math.max(0.0001, eps);
        const h = this.sampleHeightField(fieldX, fieldZ);
        const hx = this.sampleHeightField(fieldX + safeEps, fieldZ);
        const hz = this.sampleHeightField(fieldX, fieldZ + safeEps);
        return out.set(-(hx - h), safeEps, -(hz - h)).normalize();
    }

    setHeightTextureSource(texture: Texture | null, size: number, px: number) {
        this.disposeSurfaceTexture();
        this.heightTexture = texture;
        this.heightTextureSize = Math.max(0, Number(size) || 0);
        this.heightTexturePx = Math.max(0, Number(px) || 0);
        this._surfaceTextureRingOffset.set(0, 0);
        this._surfaceTextureWindowChunks = 1;
        this._surfaceTextureChunkResolution = this.heightTexturePx > 0
            ? Math.max(1, Math.round(1 / this.heightTexturePx))
            : 1;
    }

    /**
     * Keeps the shared surface texture alive while at least one production
     * consumer needs it. This prevents Morph display modes from disposing data
     * used independently by CloudField Island.
     */
    setSurfaceTextureDemand(consumer: string, enabled: boolean) {
        const key = String(consumer || "").trim();
        if (!key) return this._surfaceTextureConsumers.size;
        if (enabled) {
            this._surfaceTextureConsumers.add(key);
        } else {
            const released = this._surfaceTextureConsumers.delete(key);
            if (released && this._surfaceTextureConsumers.size === 0) this.disposeSurfaceTexture();
        }
        return this._surfaceTextureConsumers.size;
    }

    disposeSurfaceTexture() {
        this._cancelSurfaceTransition();
        const published = this._surfaceTexturePublication.clear();
        published?.atlas.dispose();
        this.heightTexture = null;
        this.heightTextureSize = 0;
        this.heightTexturePx = 0;
        this._surfaceTextureRingOffset.set(0, 0);
        this._surfaceTextureWindowChunks = 1;
        this._surfaceTextureChunkResolution = 1;
        this._surfaceTextureStateKey = "";
        this._surfaceTextureFieldCenter.set(0, 0);
        this._surfaceTextureOffset.set(0, 0);
        this.chunkDebug.surfaceUploadStatus = "idle";
    }

    queryHeight1xN(points: Vector3[]) {
        if (!points.length) return [];
        return this._queryHeightCpu(points);
    }

    queryPoint1xN(points: Vector3[]) {
        const heights = this.queryHeight1xN(points);
        return points.map((point, index) => new Vector3(point.x, heights[index], point.z));
    }

    queryNormal1xN(points: Vector3[], eps = 0.5) {
        return points.map(point => this.sampleNormalWorld(point, eps));
    }

    sampleHeight(posWorld: Vector3, origin: Vector3 = this.origin): number {
        return heightAtWorld(posWorld, origin, this.getHeightParams()).y;
    }

    samplePoint(posWorld: Vector3, origin: Vector3 = this.origin): Vector3 {
        return heightAtWorld(posWorld, origin, this.getHeightParams());
    }

    sampleNormal(posWorld: Vector3, origin: Vector3 = this.origin, eps = 0.5): Vector3 {
        const p = posWorld.clone();
        const h = this.sampleHeight(p, origin);
        const hx = this.sampleHeight(p.clone().add(new Vector3(eps, 0, 0)), origin);
        const hz = this.sampleHeight(p.clone().add(new Vector3(0, 0, eps)), origin);
        return new Vector3(-(hx - h), 1, -(hz - h)).normalize();
    }

    wrapFieldOffset() {
        const half = this._fieldWrapHalf();
        this.fieldOffset.set(
            this._wrapField(this.fieldOffset.x, half),
            this._wrapField(this.fieldOffset.y, half),
        );
        this.updatePhase();
        return this.fieldOffset;
    }

    applyScroll(move: Vector3) {
        // WORLD_SCROLL advances the virtual world even though the procedural
        // sampling phase is wrapped. Keep the layout displacement exact and
        // unwrapped so large steps and frequency changes cannot move cell IDs.
        this.navigation.applyWorldScroll(move);
        this.fieldOffset.x -= move.x;
        this.fieldOffset.y -= move.z;
        this.wrapFieldOffset();
        return this.fieldOffset;
    }

    resetTravelOffset() {
        this._travelResetStep.set(
            this._layoutScrollOffset.x,
            0,
            this._layoutScrollOffset.y,
        );
        // Компенсируем presentation phase до очистки frame offsets. Это одна
        // reset-транзакция, не обычный WORLD_SCROLL шаг.
        this.fieldOffset.x -= this._travelResetStep.x;
        this.fieldOffset.y -= this._travelResetStep.z;
        this.navigation.resetFrame();
        this.wrapFieldOffset();
        return this.fieldOffset;
    }

    convertTravelMode(previous: WorldTravelMode, next: WorldTravelMode) {
        return this.navigation.convertMode(previous, next);
    }

    markTeleported() {
        this.navigation.markTeleport();
        return this.navigation.travelRevision;
    }

    get travelRevision() {
        return this.navigation.travelRevision;
    }

    get navigationDiagnostics(): Readonly<WorldNavigationRuntime> {
        return this.navigation;
    }

    getFieldShiftWorld(mult = 1, out: Vector3 = new Vector3()): Vector3 {
        const phaseWorld = this._getPhaseWorld(this._worldPhase);

        return out.set(
            (-phaseWorld.x) * mult,
            0,
            (+phaseWorld.y) * mult
        );
    }

    /** Unwrapped production data-field → local render shift (`-B`). */
    getDataFieldShiftWorld(mult = 1, out: Vector3 = new Vector3()): Vector3 {
        return out.set(
            -this.navigation.dataFieldOrigin.x * mult,
            0,
            -this.navigation.dataFieldOrigin.y * mult,
        );
    }

    getEnvironmentShiftWorld(mult = 1, out: Vector3 = new Vector3()): Vector3 {
        // For history/trail layers we need real environment motion only:
        // autonomous world flow + scroll from hero movement.
        // Camera target anchoring is a rendering concern and must not advect history maps.
        const phaseX = this.time * this.speed.x - this.fieldOffset.x;
        const phaseY = this.time * this.speed.y + this.fieldOffset.y;

        return out.set(
            (-phaseX) * mult,
            0,
            (+phaseY) * mult
        );
    }

    getWorldPeriod() {
        return this._fieldWrapHalf() * 2;
    }

    bindMaterialUniforms(target: WorldFieldUniformTarget) {
        const uniforms = this._resolveUniforms(target);
        this._bindFieldUniforms(uniforms);
        this._setVector3(uniforms, "uDpos", this.origin);
        this._setTexture(uniforms, "uTexture_height", this.heightTexture);
        this._setNumber(uniforms, "uTexture_size", this.heightTextureSize);
        this._setNumber(uniforms, "uTexture_px", this.heightTexturePx);
        this._setVector2(uniforms, "uTexture_offset", this._getSurfaceTextureOffset(this._surfaceTextureOffset));
        this._setVector2(uniforms, "uTexture_ring_offset", this._surfaceTextureRingOffset);
        this._setNumber(uniforms, "uTexture_window_chunks", this._surfaceTextureWindowChunks);
        this._setNumber(uniforms, "uTexture_chunk_resolution", this._surfaceTextureChunkResolution);
        this._bindGroundHeightMaskUniforms(uniforms);
    }

    private _bindGroundHeightMaskUniforms(uniforms: AnyUniformMap) {
        const config = this._groundHeightMask;
        this._setNumber(uniforms, "uGroundHeightMaskEnabled", config.enabled ? 1 : 0);
        this._setNumber(uniforms, "uGroundHeightMaskMode", config.mode === "masked" ? 0 : 1);
        this._setNumber(uniforms, "uGroundHeightMaskMin", config.heightMin);
        this._setNumber(uniforms, "uGroundHeightMaskMax", config.heightMax);
        this._setNumber(uniforms, "uGroundHeightMaskInvert", config.invert ? 1 : 0);
        this._setNumber(uniforms, "uGroundHeightMaskStrength", config.strength);
        this._setNumber(uniforms, "uGroundHeightMaskCutoff", config.cutoff);
        this._setNumber(uniforms, "uGroundHeightMaskSoftness", config.softness);
    }

    private _resolveUniforms(target: WorldFieldUniformTarget | AnyUniformMap): AnyUniformMap {
        // Явно сужаем тип, чтобы TypeScript не тащил union дальше по коду.
        if ("uniforms" in target) {
            return target.uniforms as AnyUniformMap;
        }
        return target;
    }

    private _bindFieldUniforms(uniforms: AnyUniformMap) {
        // Держим единый набор базовых uniform, чтобы постепенно перевести клиентов на WorldField.
        this.updatePhase();

        this._setNumber(uniforms, "time", this.time);
        this._setNumber(
            uniforms,
            "amplitude",
            this.heightTexture ? this._publishedAmplitude : this.amplitude,
        );
        this._setNumber(
            uniforms,
            "frequency",
            this._hasBuiltChunkWindow ? this._publishedFrequency : this.frequency,
        );
        this._setVector2(uniforms, "speed", this.speed);
        this._setVector2(uniforms, "uFieldOffset", this.fieldOffset);
        this._setVector2(uniforms, "uDPosMap_time", this.dPosMapTime);
    }

    private _queryHeightCpu(points: Vector3[]) {
        return points.map(point => this.sampleHeightWorld(point));
    }

    private _sampleHeightFromChunksOrFallback(posWorld: Vector3) {
        const chunk = this.getChunkAtWorld(posWorld.x, posWorld.z);
        const fallbackHeight = this._sampleFallbackHeightWorld(posWorld);
        if (!chunk) return fallbackHeight;
        const fieldPos = this._getDataFieldPosition(posWorld.x, posWorld.z);
        const chunkHeight = chunk.sampleHeightWorld(fieldPos.x, fieldPos.y) + this.origin.y;
        return Number.isFinite(chunkHeight) ? chunkHeight : fallbackHeight;
    }

    private _sampleFallbackHeightWorld(posWorld: Vector3) {
        const point = this.samplePoint(posWorld, this.origin);
        return Number.isFinite(point.y) ? point.y : this.origin.y;
    }

    private _sampleHeightFromSurfaceGrid(posWorld: Vector3) {
        const snapshot = this._surfaceTexturePublication.current;
        if (!snapshot || this.heightTextureSize <= 0) return null;

        const fieldPos = this._getDataFieldPosition(posWorld.x, posWorld.z);
        const half = this.heightTextureSize * 0.5;
        const localX = fieldPos.x - this._surfaceTextureFieldCenter.x;
        const localZ = fieldPos.y - this._surfaceTextureFieldCenter.y;

        if (localX < -half || localX > half || localZ < -half || localZ > half) return null;

        const resolution = Math.max(1, snapshot.coreResolution);
        const gridX = ((localX + half) / this.heightTextureSize) * resolution;
        const gridZ = ((localZ + half) / this.heightTextureSize) * resolution;
        return this.origin.y + snapshot.atlas.sampleLocalHeightBilinear(gridX, gridZ);
    }

    private _requestChunkWindow(force: boolean) {
        if (!this.chunkConfig.enabled) {
            this._disableBackgroundGeneration();
            return false;
        }

        const windowSize = normalizeWorldDataWindowSize(this.chunkConfig.ch_size);
        this._guardSurfaceTextureBudget(windowSize);
        const centerField = this._getFieldCenterPosition();
        const layout = this.generator.getWindowLayout(centerField, this.chunkConfig);
        const buildStateKey = this._getChunkBuildStateKey();
        if (!force && buildStateKey === this._requestedChunkBuildStateKey) {
            this._reprioritizeGeneration(layout.centerChunkX, layout.centerChunkZ);
            // DATA_WINDOW_RELOCATION itself increments navigation revision at
            // atomic publish. It is not a second placement discontinuity.
            this._lastRequestedTravelRevision = this._productionFocusTravelRevision;
            return false;
        }

        const terrain = this._terrainConfig?.enabled ? { ...this._terrainConfig } : null;
        const generationFingerprint = this.generator.getGenerationFingerprint(
            this.amplitude,
            this.frequency,
            this.chunkConfig,
            terrain,
        );
        const previousRequestedFingerprint = this._latestGenerationFingerprint;
        if (previousRequestedFingerprint !== generationFingerprint) {
            this._generationRevision += 1;
            this._latestGenerationFingerprint = generationFingerprint;
        } else if (this._generationRevision === 0) {
            this._generationRevision = 1;
        }

        this._cacheSupersededPendingWindow();
        const canRetainPublished = this._chunkDataStateKey === generationFingerprint;
        const topology = planWorldFieldWindow(
            this.activeChunks,
            layout.coords,
            canRetainPublished,
            (chunkX, chunkZ) => this.generator.getChunkKey(chunkX, chunkZ),
        );
        const chunks = new Map(topology.retained);
        const retainedKeys = new Set(topology.retained.keys());
        const missing: WorldFieldWindowCoord[] = [];
        let cacheReused = 0;
        topology.entering.forEach(coord => {
            const cacheKey = createWorldFieldChunkCacheKey(
                generationFingerprint,
                coord.chunkX,
                coord.chunkZ,
            );
            const cached = this._chunkLru.take(cacheKey);
            if (cached) {
                chunks.set(cached.key, cached);
                cacheReused += 1;
            } else {
                missing.push(coord);
            }
        });

        const previousCenterX = this._pendingWindow?.centerChunkX ?? this.chunkDebug.centerChunkX;
        const previousCenterZ = this._pendingWindow?.centerChunkZ ?? this.chunkDebug.centerChunkZ;
        const centerDelta = Math.max(
            Math.abs(layout.centerChunkX - previousCenterX),
            Math.abs(layout.centerChunkZ - previousCenterZ),
        );
        const travelChanged = this._hasBuiltChunkWindow
            && this._productionFocusTravelRevision !== this._lastRequestedTravelRevision;
        const discontinuity = centerDelta > 1 || travelChanged;
        this._lastRequestedTravelRevision = this._productionFocusTravelRevision;
        const requestRevision = ++this._requestRevision;
        const pending: WorldFieldPendingWindow = {
            requestRevision,
            generationRevision: this._generationRevision,
            generationFingerprint,
            buildStateKey,
            centerChunkX: layout.centerChunkX,
            centerChunkZ: layout.centerChunkZ,
            centerFieldX: centerField.x,
            centerFieldZ: centerField.y,
            windowSize: layout.windowSize,
            amplitude: this.amplitude,
            frequency: this.frequency,
            terrain,
            config: {
                ...this.chunkConfig,
                generation: { ...ensureWorldFieldGenerationConfig(this.chunkConfig) },
            },
            coords: layout.coords,
            chunks,
            retainedKeys,
            changedCoords: topology.entering.slice(),
            total: layout.coords.length,
            retained: topology.retained.size,
            cacheReused,
            built: 0,
        };
        this._pendingWindow = pending;
        this._requestedChunkBuildStateKey = buildStateKey;
        this._generationQueue.replaceRequest({
            requestRevision,
            generationRevision: this._generationRevision,
            generationFingerprint,
            centerChunkX: layout.centerChunkX,
            centerChunkZ: layout.centerChunkZ,
            velocityX: this._productionFocusVelocity.x,
            velocityZ: this._productionFocusVelocity.y,
            coords: missing,
            discontinuity,
            createJob: (chunkX, chunkZ, context) => this.generator.createChunkBuildJob(
                chunkX,
                chunkZ,
                pending.amplitude,
                pending.frequency,
                pending.config,
                pending.terrain,
                context,
            ),
        });
        const priorityLength = this._productionFocusVelocity.length();
        this._generationPriorityDirection.set(
            priorityLength > 0.0001 ? this._productionFocusVelocity.x / priorityLength : 0,
            priorityLength > 0.0001 ? this._productionFocusVelocity.y / priorityLength : 0,
        );

        this.chunkDebug.retainedChunkCount = pending.retained;
        this.chunkDebug.enteringChunkCount = topology.entering.length;
        this.chunkDebug.leavingChunkCount = topology.leaving.size;
        this.chunkDebug.enteringShellCount = centerDelta > 0 && topology.entering.length > 0 ? 1 : 0;
        this.chunkDebug.leavingShellCount = centerDelta > 0 && topology.leaving.size > 0 ? 1 : 0;
        this._syncGenerationDebug();
        return true;
    }

    private _reprioritizeGeneration(centerChunkX: number, centerChunkZ: number) {
        const length = this._productionFocusVelocity.length();
        const directionX = length > 0.0001 ? this._productionFocusVelocity.x / length : 0;
        const directionZ = length > 0.0001 ? this._productionFocusVelocity.y / length : 0;
        if (Number.isFinite(this._generationPriorityDirection.x)
            && Math.abs(directionX - this._generationPriorityDirection.x) <= 0.05
            && Math.abs(directionZ - this._generationPriorityDirection.y) <= 0.05) {
            return false;
        }
        this._generationPriorityDirection.set(directionX, directionZ);
        return this._generationQueue.reprioritize(
            centerChunkX,
            centerChunkZ,
            directionX,
            directionZ,
        );
    }

    private _cacheSupersededPendingWindow() {
        const pending = this._pendingWindow;
        if (!pending) return;
        pending.chunks.forEach((chunk, key) => {
            if (pending.retainedKeys.has(key) || this.activeChunks.get(key) === chunk) return;
            this._chunkLru.set(
                createWorldFieldChunkCacheKey(
                    pending.generationFingerprint,
                    chunk.chunkX,
                    chunk.chunkZ,
                ),
                pending.generationFingerprint,
                chunk,
            );
        });
        this._pendingWindow = null;
    }

    private _advanceSurfacePublication(renderer: WebGLRenderer, remainingBudgetMs: number) {
        if (this._surfaceTextureConsumers.size === 0) {
            this._cancelSurfaceTransition();
            const pending = this._pendingWindow;
            if (pending && pending.chunks.size === pending.total) {
                return this._publishPendingWindow();
            }
            return false;
        }

        const target = this._resolveSurfaceTarget();
        if (!target) {
            this._cancelSurfaceTransition();
            return false;
        }

        const published = this._surfaceTexturePublication.current;
        if (published && this._surfaceSnapshotMatchesTarget(published, target)) {
            this._cancelSurfaceTransition();
            this._applySurfaceSnapshot(published);
            if (target.publishesPendingWindow) return this._publishPendingWindow();
            return false;
        }

        if (!this._surfaceTransition
            || !this._surfaceTransitionMatchesTarget(this._surfaceTransition, target)) {
            this._cancelSurfaceTransition();
            if (remainingBudgetMs <= 0) return false;
            this._surfaceTransition = this._createSurfaceTransition(target, renderer);
        }

        const transition = this._surfaceTransition;
        if (!transition || remainingBudgetMs <= 0) return false;
        const startedAt = performance.now();
        const rowBatch = Math.max(
            1,
            Math.min(8, Math.floor(512 / Math.max(1, transition.atlas.tileStride))),
        );

        while (
            transition.patchIndex < transition.patchCoords.length
            && performance.now() - startedAt < remainingBudgetMs
        ) {
            const coord = transition.patchCoords[transition.patchIndex];
            const chunk = transition.target.chunks.get(
                this.generator.getChunkKey(coord.chunkX, coord.chunkZ),
            );
            if (!chunk) {
                this._cancelSurfaceTransition();
                return false;
            }

            if (!transition.builder) {
                transition.builder = transition.atlas.createPatchBuilder({
                    chunkX: chunk.chunkX,
                    chunkZ: chunk.chunkZ,
                    resolution: chunk.resolution,
                    heights: chunk.heights,
                    localMinHeight: chunk.minHeight,
                    localMaxHeight: chunk.maxHeight,
                    revision: chunk.revision,
                });
            }

            if (!transition.builder.complete) {
                transition.builder.stepRows(rowBatch);
                continue;
            }

            const patch = transition.builder.patch;
            if (transition.mode === "relocation") {
                transition.patches.push(patch);
                transition.builder = null;
                transition.patchIndex += 1;
                transition.completedChunks += 1;
                continue;
            }

            if (!transition.commit) {
                transition.commit = transition.atlas.beginPatchCommit(patch);
            }
            if (!transition.commit.complete) {
                transition.commit.stepRows(rowBatch);
                continue;
            }

            this._recordSurfaceUpload(transition, transition.atlas.flushDirty(renderer));
            transition.builder = null;
            transition.commit = null;
            transition.patchIndex += 1;
            transition.completedChunks += 1;
        }

        if (transition.patchIndex < transition.patchCoords.length) return false;
        if (!this._surfaceTransitionMatchesCurrentTarget(transition)) {
            this._cancelSurfaceTransition();
            return false;
        }

        if (transition.mode === "relocation") {
            const relocation = transition.atlas.relocate(
                transition.target.centerChunkX,
                transition.target.centerChunkZ,
                transition.patches,
                renderer,
            );
            this._recordSurfaceUpload(transition, relocation.upload);
        } else if (!transition.atlas.readyForHandoff) {
            return false;
        }

        const handoff = this._surfaceTexturePublication.handoffCompleted(transition.atlas);
        this._surfaceTransition = null;
        this._applySurfaceSnapshot(handoff.current);
        if (handoff.previous && handoff.previous.atlas !== handoff.current.atlas) {
            handoff.previous.atlas.dispose();
        }
        if (target.publishesPendingWindow) this._publishPendingWindow();
        return true;
    }

    private _resolveSurfaceTarget(): WorldFieldSurfaceTarget | null {
        const pending = this._pendingWindow;
        if (pending && pending.chunks.size === pending.total) {
            return {
                requestRevision: pending.requestRevision,
                buildStateKey: pending.buildStateKey,
                generationFingerprint: pending.generationFingerprint,
                centerChunkX: pending.centerChunkX,
                centerChunkZ: pending.centerChunkZ,
                windowSize: pending.windowSize,
                amplitude: pending.amplitude,
                chunkSize: pending.config.chunkSize,
                chunkResolution: pending.config.chunkResolution,
                coords: pending.coords,
                chunks: pending.chunks,
                changedCoords: pending.changedCoords,
                publishesPendingWindow: true,
            };
        }
        if (this.activeChunks.size === 0 || !this._chunkDataStateKey) return null;
        const coords = Array.from(this.activeChunks.values())
            .map(chunk => ({ chunkX: chunk.chunkX, chunkZ: chunk.chunkZ }))
            .sort((a, b) => a.chunkZ - b.chunkZ || a.chunkX - b.chunkX);
        return {
            requestRevision: 0,
            buildStateKey: this._chunkBuildStateKey,
            generationFingerprint: this._chunkDataStateKey,
            centerChunkX: this.chunkDebug.centerChunkX,
            centerChunkZ: this.chunkDebug.centerChunkZ,
            windowSize: this._publishedWindowSize,
            amplitude: this._publishedAmplitude,
            chunkSize: this._publishedChunkSize,
            chunkResolution: this._publishedChunkResolution,
            coords,
            chunks: this.activeChunks,
            changedCoords: coords,
            publishesPendingWindow: false,
        };
    }

    private _createSurfaceTransition(
        target: WorldFieldSurfaceTarget,
        renderer: WebGLRenderer,
    ): WorldFieldSurfaceTransition {
        const published = this._surfaceTexturePublication.current;
        const compatibleRelocation = !!published
            && published.dataKey === target.generationFingerprint
            && published.windowSize === target.windowSize
            && published.chunkResolution === target.chunkResolution
            && published.chunkSize === target.chunkSize
            && Math.abs(published.centerChunkX - target.centerChunkX) < target.windowSize
            && Math.abs(published.centerChunkZ - target.centerChunkZ) < target.windowSize;
        let atlas: WorldFieldSurfaceTextureAtlas;
        let mode: WorldFieldSurfaceTransition["mode"];
        let patchCoords: readonly WorldFieldWindowCoord[];

        if (compatibleRelocation) {
            atlas = published!.atlas;
            mode = "relocation";
            const minX = published!.minChunkX;
            const minZ = published!.minChunkZ;
            const maxX = minX + published!.windowSize - 1;
            const maxZ = minZ + published!.windowSize - 1;
            patchCoords = target.coords.filter(coord => (
                coord.chunkX < minX
                || coord.chunkX > maxX
                || coord.chunkZ < minZ
                || coord.chunkZ > maxZ
            ));
        } else {
            atlas = new WorldFieldSurfaceTextureAtlas({
                dataKey: target.generationFingerprint,
                centerChunkX: target.centerChunkX,
                centerChunkZ: target.centerChunkZ,
                windowSize: target.windowSize,
                chunkResolution: target.chunkResolution,
                chunkSize: target.chunkSize,
                amplitude: target.amplitude,
            });
            mode = "staging";
            patchCoords = target.coords;
            const allocationStartedAt = performance.now();
            atlas.allocateGpu(renderer);
            this._surfaceTextureAllocationMsMax = Math.max(
                this._surfaceTextureAllocationMsMax,
                performance.now() - allocationStartedAt,
            );
        }

        this.chunkDebug.surfaceUploadStatus = `texture 0/${patchCoords.length}`;
        return {
            mode,
            target,
            atlas,
            patchCoords,
            patches: [],
            patchIndex: 0,
            builder: null,
            commit: null,
            completedChunks: 0,
            uploadBytes: 0,
            uploadRects: 0,
            uploadMs: 0,
            fullAtlasUploads: 0,
        };
    }

    private _surfaceTargetKey(target: WorldFieldSurfaceTarget) {
        return [
            target.publishesPendingWindow ? target.requestRevision : "published",
            target.buildStateKey,
            target.generationFingerprint,
            target.centerChunkX,
            target.centerChunkZ,
            target.windowSize,
            target.chunkSize,
            target.chunkResolution,
        ].join("|");
    }

    private _surfaceTransitionMatchesTarget(
        transition: WorldFieldSurfaceTransition,
        target: WorldFieldSurfaceTarget,
    ) {
        return this._surfaceTargetKey(transition.target) === this._surfaceTargetKey(target);
    }

    private _surfaceTransitionMatchesCurrentTarget(transition: WorldFieldSurfaceTransition) {
        const current = this._resolveSurfaceTarget();
        return !!current && this._surfaceTransitionMatchesTarget(transition, current);
    }

    private _surfaceSnapshotMatchesTarget(
        snapshot: WorldFieldSurfaceTexturePublishedSnapshot,
        target: WorldFieldSurfaceTarget,
    ) {
        return snapshot.dataKey === target.generationFingerprint
            && snapshot.centerChunkX === target.centerChunkX
            && snapshot.centerChunkZ === target.centerChunkZ
            && snapshot.windowSize === target.windowSize
            && snapshot.chunkResolution === target.chunkResolution
            && snapshot.chunkSize === target.chunkSize;
    }

    private _recordSurfaceUpload(
        transition: WorldFieldSurfaceTransition,
        summary: WorldFieldSurfaceTextureUploadSummary,
    ) {
        transition.uploadBytes += summary.bytes;
        transition.uploadRects += summary.rectCount;
        transition.uploadMs += summary.submitMs;
        if (summary.fullAtlasRegion) transition.fullAtlasUploads += 1;
        this._surfaceUploadBytesTotal += summary.bytes;
        this._surfaceUploadRectsTotal += summary.rectCount;
        this._surfaceUploadMsTotal += summary.submitMs;
        if (summary.fullAtlasRegion) this._surfaceFullUploadCountTotal += 1;
        this.chunkDebug.surfacePartialUploadBytes = this._surfaceUploadBytesTotal;
        this.chunkDebug.surfacePartialUploadRects = this._surfaceUploadRectsTotal;
        this.chunkDebug.surfaceUploadMs = this._surfaceUploadMsTotal;
        this.chunkDebug.surfaceFullUploadCount = this._surfaceFullUploadCountTotal;
    }

    private _applySurfaceSnapshot(snapshot: WorldFieldSurfaceTexturePublishedSnapshot) {
        this.heightTexture = snapshot.texture;
        this.heightTextureSize = snapshot.worldSize;
        this.heightTexturePx = snapshot.logicalTexturePx;
        this._surfaceTextureFieldCenter.set(
            snapshot.centerChunkX * snapshot.chunkSize,
            snapshot.centerChunkZ * snapshot.chunkSize,
        );
        this._surfaceTextureRingOffset.set(
            snapshot.ringOriginSlotX,
            snapshot.ringOriginSlotZ,
        );
        this._surfaceTextureWindowChunks = snapshot.windowSize;
        this._surfaceTextureChunkResolution = snapshot.chunkResolution;
        this._surfaceTextureStateKey = [
            snapshot.dataKey,
            snapshot.centerChunkX,
            snapshot.centerChunkZ,
            snapshot.atlasRevision,
        ].join("|");
        this.chunkDebug.surfaceMin = this.origin.y + snapshot.localMinHeight;
        this.chunkDebug.surfaceMax = this.origin.y + snapshot.localMaxHeight;
        this.chunkDebug.surfaceFullFillCount = 0;
        this.chunkDebug.surfaceUploadStatus = [
            `partial ${this._surfaceUploadRectsTotal} rects`,
            `${this._surfaceUploadBytesTotal} B`,
            `${this._surfaceUploadMsTotal.toFixed(3)} ms`,
            `alloc max ${this._surfaceTextureAllocationMsMax.toFixed(3)} ms`,
        ].join(" · ");
    }

    private _cancelSurfaceTransition() {
        const transition = this._surfaceTransition;
        if (!transition) return false;
        transition.commit?.cancel();
        if (transition.mode === "staging" && !transition.atlas.published) {
            transition.atlas.dispose();
        }
        this._surfaceTransition = null;
        return true;
    }

    private _publishPendingWindow() {
        const pending = this._pendingWindow;
        if (!pending || pending.chunks.size !== pending.total) return false;
        const previousCenterX = this.chunkDebug.centerChunkX;
        const previousCenterZ = this.chunkDebug.centerChunkZ;
        const centerChanged = this._hasBuiltChunkWindow
            && (previousCenterX !== pending.centerChunkX || previousCenterZ !== pending.centerChunkZ);

        const outgoingFingerprint = this._chunkDataStateKey;
        if (outgoingFingerprint) {
            this.activeChunks.forEach((chunk, key) => {
                if (pending.chunks.get(key) === chunk) return;
                this._chunkLru.set(
                    createWorldFieldChunkCacheKey(outgoingFingerprint, chunk.chunkX, chunk.chunkZ),
                    outgoingFingerprint,
                    chunk,
                );
            });
        }

        this.activeChunks.clear();
        pending.coords.forEach(coord => {
            const key = this.generator.getChunkKey(coord.chunkX, coord.chunkZ);
            const chunk = pending.chunks.get(key);
            if (chunk) this.activeChunks.set(key, chunk);
        });
        this.chunkDebug.centerChunkX = pending.centerChunkX;
        this.chunkDebug.centerChunkZ = pending.centerChunkZ;
        this.chunkDebug.centerFieldX = pending.centerFieldX;
        this.chunkDebug.centerFieldZ = pending.centerFieldZ;
        this._surfaceTextureFieldCenter.set(
            pending.centerChunkX * pending.config.chunkSize,
            pending.centerChunkZ * pending.config.chunkSize,
        );
        this._publishedAmplitude = pending.amplitude;
        this._publishedFrequency = pending.frequency;
        this._publishedTerrainConfig = pending.terrain ? { ...pending.terrain } : null;
        this._publishedWindowSize = pending.windowSize;
        this._publishedChunkSize = pending.config.chunkSize;
        this._publishedChunkResolution = pending.config.chunkResolution;
        this._chunkDataStateKey = pending.generationFingerprint;
        this._chunkBuildStateKey = pending.buildStateKey;
        this._lastCompletedRequestedChunks = pending.total;
        this._lastCompletedBuiltChunks = pending.built;
        this._lastCompletedReusedChunks = pending.retained + pending.cacheReused;
        this.chunkDebug.topologyRevision += 1;
        if (centerChanged) {
            this.chunkDebug.dataWindowRelocationCount += 1;
            if (this._productionFocusValid) this.navigation.markDataWindowRelocation();
        }
        this._lastRequestedTravelRevision = this.navigation.travelRevision;
        this._hasBuiltChunkWindow = true;
        this._pendingWindow = null;
        this._syncSurfaceBoundsFromChunks();
        this._syncChunkDebug();
        return true;
    }

    private _syncSurfaceBoundsFromChunks() {
        let minHeight = Number.POSITIVE_INFINITY;
        let maxHeight = Number.NEGATIVE_INFINITY;
        this.activeChunks.forEach(chunk => {
            minHeight = Math.min(minHeight, this.origin.y + chunk.minHeight);
            maxHeight = Math.max(maxHeight, this.origin.y + chunk.maxHeight);
        });
        this.chunkDebug.surfaceMin = Number.isFinite(minHeight) ? minHeight : this.origin.y;
        this.chunkDebug.surfaceMax = Number.isFinite(maxHeight) ? maxHeight : this.origin.y;
    }

    private _disableBackgroundGeneration() {
        const previousCount = this.activeChunks.size;
        this._generationQueue.clear();
        this._pendingWindow = null;
        this._requestedChunkBuildStateKey = "";
        this.activeChunks.clear();
        this._chunkBuildStateKey = "";
        this._chunkDataStateKey = "";
        this._publishedWindowSize = 0;
        this._publishedChunkSize = 0;
        this._publishedChunkResolution = 0;
        this._hasBuiltChunkWindow = false;
        this._publishedAmplitude = this.amplitude;
        this._publishedFrequency = this.frequency;
        this._publishedTerrainConfig = this._terrainConfig ? { ...this._terrainConfig } : null;
        this.disposeSurfaceTexture();
        this._generationLoader.disable();
        if (previousCount > 0) this.chunkDebug.topologyRevision += 1;
        this.chunkDebug.retainedChunkCount = 0;
        this.chunkDebug.enteringChunkCount = 0;
        this.chunkDebug.leavingChunkCount = previousCount;
        this.chunkDebug.enteringShellCount = 0;
        this.chunkDebug.leavingShellCount = previousCount > 0 ? 1 : 0;
        this._lastCompletedRequestedChunks = 0;
        this._lastCompletedBuiltChunks = 0;
        this._lastCompletedReusedChunks = 0;
        this._syncGenerationDebug();
        this._syncChunkDebug();
    }

    private _syncGenerationDebug() {
        const pending = this._pendingWindow;
        const complete = pending?.chunks.size ?? 0;
        const total = pending?.total ?? 0;
        const transition = this._surfaceTransition;
        const textureComplete = transition?.completedChunks ?? 0;
        const unresolvedSurfaceTarget = !transition && this._surfaceTextureConsumers.size > 0
            ? this._resolveSurfaceTarget()
            : null;
        const unresolvedSurface = unresolvedSurfaceTarget
            && !this._surfaceTexturePublication.current
                ? unresolvedSurfaceTarget
                : unresolvedSurfaceTarget
                    && !this._surfaceSnapshotMatchesTarget(
                        this._surfaceTexturePublication.current!,
                        unresolvedSurfaceTarget,
                    )
                        ? unresolvedSurfaceTarget
                        : null;
        const textureTotal = transition?.patchCoords.length
            ?? (unresolvedSurface ? this._estimateSurfacePatchCount(unresolvedSurface) : 0);
        const chunkPendingCount = Math.max(0, total - complete);
        const texturePendingCount = Math.max(0, textureTotal - textureComplete);
        const pendingCount = chunkPendingCount + texturePendingCount;
        const queueMetrics = this._generationQueue.metrics;
        const lruMetrics = this._chunkLru.metrics;
        this.chunkDebug.requestedChunkCount = pending
            ? total
            : this._lastCompletedRequestedChunks;
        this.chunkDebug.builtChunkCount = pending?.built ?? this._lastCompletedBuiltChunks;
        this.chunkDebug.reusedChunkCount = pending
            ? pending.retained + pending.cacheReused
            : this._lastCompletedReusedChunks;
        this.chunkDebug.pendingChunkCount = pendingCount;
        this.chunkDebug.generationLastStepMs = this._generationLastFrameStepMs;
        this.chunkDebug.generationMaxStepMs = Math.max(
            this._generationMaxFrameStepMs,
            queueMetrics.maxStepMs,
        );
        this.chunkDebug.generationStaleRejected = queueMetrics.staleRejected;
        const hasSurfaceWork = !!transition || textureTotal > 0;
        this.chunkDebug.generationStatus = pending
            ? hasSurfaceWork
                ? `generation ${complete}/${total} · texture ${textureComplete}/${textureTotal}`
                : `generation ${complete}/${total}`
            : hasSurfaceWork
                ? `texture ${textureComplete}/${textureTotal}`
                : "ready";
        if (hasSurfaceWork) {
            this.chunkDebug.surfaceUploadStatus = `texture ${textureComplete}/${textureTotal}`;
        }
        this.chunkDebug.lruHits = lruMetrics.hits;
        this.chunkDebug.lruMisses = lruMetrics.misses;
        this.chunkDebug.lruStatus = `${lruMetrics.entries} chunks / ${lruMetrics.bytes} B · hit ${lruMetrics.hits} / miss ${lruMetrics.misses}`;
        this._generationLoader.update({
            revision: pending?.requestRevision ?? this._requestRevision,
            pending: pendingCount,
            completed: complete + textureComplete,
            total: total + textureTotal,
            enabled: this.chunkConfig.enabled,
            label: pending || hasSurfaceWork
                ? `World generation ${complete + textureComplete}/${total + textureTotal}`
                : "World generation",
        });
    }

    private _estimateSurfacePatchCount(target: WorldFieldSurfaceTarget) {
        const published = this._surfaceTexturePublication.current;
        if (!published
            || published.dataKey !== target.generationFingerprint
            || published.windowSize !== target.windowSize
            || published.chunkResolution !== target.chunkResolution
            || published.chunkSize !== target.chunkSize
            || Math.abs(published.centerChunkX - target.centerChunkX) >= target.windowSize
            || Math.abs(published.centerChunkZ - target.centerChunkZ) >= target.windowSize) {
            return target.coords.length;
        }
        const minX = published.minChunkX;
        const minZ = published.minChunkZ;
        const maxX = minX + published.windowSize - 1;
        const maxZ = minZ + published.windowSize - 1;
        return target.coords.reduce((count, coord) => count + (
            coord.chunkX < minX
            || coord.chunkX > maxX
            || coord.chunkZ < minZ
            || coord.chunkZ > maxZ
                ? 1
                : 0
        ), 0);
    }

    private _rebuildChunksIfNeeded(force = false) {
        if (!this.chunkConfig.enabled) {
            this._disableBackgroundGeneration();
            return;
        }

        const nextKey = this._getChunkBuildStateKey();
        if (!force && this._requestedChunkBuildStateKey === nextKey) {
            const centerX = this._pendingWindow?.centerChunkX ?? this.chunkDebug.centerChunkX;
            const centerZ = this._pendingWindow?.centerChunkZ ?? this.chunkDebug.centerChunkZ;
            this._reprioritizeGeneration(centerX, centerZ);
            return;
        }
        this._requestChunkWindow(force);
    }

    private _getChunkBuildStateKey() {
        const centerField = this._getFieldCenterPosition();
        const centerChunkX = this.generator.getChunkIndex(centerField.x, this.chunkConfig.chunkSize);
        const centerChunkZ = this.generator.getChunkIndex(centerField.y, this.chunkConfig.chunkSize);
        const key = [
            String(this.chunkConfig.ch_size),
            String(this.chunkConfig.chunkSize),
            String(this.chunkConfig.chunkResolution),
            String(centerChunkX),
            String(centerChunkZ),
        ];

        // Параметры генератора земли всегда должны пересобирать активное окно,
        // иначе поверхность и runtime-слой начинают жить на разных данных.
        key.push(
            this.amplitude.toFixed(6),
            this.frequency.toFixed(6),
            this._terrainConfigKey,
        );

        return key.join("|");
    }

    private _getChunkDataStateKey() {
        return this.generator.getGenerationFingerprint(
            this.amplitude,
            this.frequency,
            this.chunkConfig,
            this._terrainConfig,
        );
    }

    private _syncChunkDebug() {
        const publishedWindowSize = this._publishedWindowSize > 0
            ? this._publishedWindowSize
            : normalizeWorldDataWindowSize(this.chunkConfig.ch_size);
        const publishedChunkSize = this._publishedChunkSize > 0
            ? this._publishedChunkSize
            : this.chunkConfig.chunkSize;
        const publishedChunkResolution = this._publishedChunkResolution > 0
            ? this._publishedChunkResolution
            : this.chunkConfig.chunkResolution;
        this.chunkDebug.activeChunkCount = this.activeChunks.size;
        this.chunkDebug.windowSize = publishedWindowSize;
        this.chunkDebug.windowWorldSize = publishedWindowSize * publishedChunkSize;
        this.chunkDebug.chunkSize = publishedChunkSize;
        this.chunkDebug.chunkResolution = publishedChunkResolution;
        this.chunkDebug.px = publishedChunkSize / Math.max(1, publishedChunkResolution);
        this.chunkDebug.samplePointCount = Math.max(2, Math.floor(publishedChunkResolution) + 1);
        this.chunkDebug.hasCenterChunk = this.activeChunks.has(this.generator.getChunkKey(this.chunkDebug.centerChunkX, this.chunkDebug.centerChunkZ));
        this.chunkDebug.travelRevision = this.navigation.travelRevision;
        this.chunkDebug.canonicalX = this.navigation.canonicalWorldPosition.x;
        this.chunkDebug.canonicalY = this.navigation.canonicalWorldPosition.y;
        this.chunkDebug.canonicalZ = this.navigation.canonicalWorldPosition.z;
        this.chunkDebug.localRenderX = this.navigation.localRenderPosition.x;
        this.chunkDebug.localRenderY = this.navigation.localRenderPosition.y;
        this.chunkDebug.localRenderZ = this.navigation.localRenderPosition.z;
        this.chunkDebug.renderRebaseX = this.navigation.renderRebaseOffset.x;
        this.chunkDebug.renderRebaseY = this.navigation.renderRebaseOffset.y;
        this.chunkDebug.renderRebaseZ = this.navigation.renderRebaseOffset.z;
        this.chunkDebug.frameInvariantError = this.navigation.invariantError.length();
    }

    private _getDataFieldPosition(worldX: number, worldZ: number) {
        return this.worldToDataFieldXZ(worldX, worldZ, this._tmpSampleFieldPosition);
    }

    private _getPhaseWorld(out: Vector2 = new Vector2()) {
        // Runtime-поле должно зависеть только от flow мира и scroll,
        // а не от follow-target камеры.
        out.set(
            this.time * this.speed.x - this.fieldOffset.x,
            this.time * this.speed.y + this.fieldOffset.y
        );
        return out;
    }

    private _getSurfaceTextureOffset(out: Vector2 = new Vector2()) {
        out.set(
            this.navigation.dataFieldOrigin.x - this._surfaceTextureFieldCenter.x,
            this.navigation.dataFieldOrigin.y - this._surfaceTextureFieldCenter.y,
        );
        return out;
    }

    private _getFieldCenterPosition() {
        if (!this._productionFocusValid) {
            return this.navigation.projectLayoutToDataField(
                0,
                0,
                this._productionFocusDataCenter,
            );
        }
        return this.navigation.projectLayoutToDataField(
            this._productionFocusCanonicalLayout.x,
            this._productionFocusCanonicalLayout.z,
            this._productionFocusDataCenter,
        );
    }

    private _wrapField(v: number, half: number): number {
        const size = half * 2;
        if (size <= 0) return 0;
        return ((((v + half) % size) + size) % size) - half;
    }

    private _fieldWrapHalf(): number {
        // Период шума в домене perlin3d равен 289.
        // В мировых координатах период = 289 / frequency.
        const freq = Math.max(0.00001, Number.isFinite(this.frequency) ? this.frequency : 1);
        return (this.noisePeriod / freq) * 0.5;
    }

    private _setNumber(uniforms: AnyUniformMap, key: string, value: number) {
        if (!uniforms[key]) return;
        uniforms[key].value = value;
    }

    private _setVector2(uniforms: AnyUniformMap, key: string, value: Vector2) {
        if (!uniforms[key]) return;
        if (uniforms[key].value?.copy) {
            uniforms[key].value.copy(value);
            return;
        }
        uniforms[key].value = value.clone();
    }

    private _setVector3(uniforms: AnyUniformMap, key: string, value: Vector3) {
        if (!uniforms[key]) return;
        if (uniforms[key].value?.copy) {
            uniforms[key].value.copy(value);
            return;
        }
        uniforms[key].value = value.clone();
    }

    private _setTexture(uniforms: AnyUniformMap, key: string, value: Texture | null) {
        if (!uniforms[key]) return;
        uniforms[key].value = value;
    }

    saveWorldChunkConfig() {
        this.chunkConfig.ch_size = normalizeWorldDataWindowSize(this.chunkConfig.ch_size, world_chunk_config.ch_size);
        ensureWorldFieldGenerationConfig(this.chunkConfig);
        world_chunk_config = options.Set("-world_chunk_config", this.chunkConfig);
        return world_chunk_config;
    }

    dispose() {
        this._generationLoader.dispose();
        this._generationQueue.clear();
        this._chunkLru.clear();
        this._pendingWindow = null;
        this._surfaceTextureConsumers.clear();
        this.disposeSurfaceTexture();
        this._chunkBuildStateKey = "";
        this._chunkDataStateKey = "";
        this.activeChunks.clear();
    }

}
