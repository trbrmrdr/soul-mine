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
import type { WorldFieldWindowCoord } from "./WorldFieldWindowReuse";
import {
    createWorldFieldGenerationDefaults,
    ensureWorldFieldGenerationConfig,
    normalizeWorldFieldGenerationConfigInPlace,
    resolveWorldFieldLruByteCapacity,
    resolveWorldFieldLruCapacity,
    WORLD_FIELD_GENERATION_LIMITS,
    WorldFieldGenerationConfig,
} from "./WorldFieldGenerationConfig";
import { WorldFieldGenerationQueue } from "./WorldFieldGenerationQueue";
import { WorldFieldChunkWorkerPool } from "./WorldFieldChunkWorkerPool";
import { WorldFieldChunkPersistentCache } from "./WorldFieldChunkPersistentCache";
import { createWorldFieldChunkWorker } from "./createWorldFieldChunkWorker";
import { WorldFieldChunkLru } from "./WorldFieldChunkLru";
import { createWorldFieldChunkCacheKey } from "./WorldFieldGenerationKey";
import { WorldFieldWindowPlanningJob } from "./WorldFieldWindowPlanningJob";
import {
    normalizeWorldFieldChunkChannelRecipe,
    resolveWorldFieldChunkChannelLayouts,
    sampleWorldFieldGrassDensityRawAnalytic,
    sampleWorldFieldGroundMaskAnalytic,
    sampleWorldFieldTreeDensityRawAnalytic,
    WORLD_FIELD_EMPTY_CHANNEL_RECIPE,
    WORLD_FIELD_NOISE_PERIOD,
    type WorldFieldChunkChannelId,
    type WorldFieldChunkChannelRecipe,
    type WorldFieldGrassDensityChannelRecipe,
    type WorldFieldTreeDensityChannelRecipe,
} from "./WorldFieldChunkChannels";
import { shouldReplaceWorldFieldPendingWindow } from "./WorldFieldPendingWindowPolicy";
import { WorldFieldGenerationLoader } from "./WorldFieldGenerationLoader";
import { bindWorldFieldAnalyticHeightUniforms } from "./WorldFieldAnalyticHeightUniforms";
import {
    WorldFieldSurfaceTextureAtlas,
    WorldFieldSurfaceTexturePublication,
    type WorldFieldSurfaceTextureChunkPatchBuilder,
    type WorldFieldSurfaceTexturePatchCommit,
    type WorldFieldSurfaceTextureOverlapTransaction,
    type WorldFieldSurfaceTexturePublishedSnapshot,
    type WorldFieldSurfaceTextureRelocationTransaction,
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
    { name: "texture budget", desc: "Общий byte-budget кадра для partial upload и retained GPU-copy surface atlas. Внутри него разрешено несколько bounded rect." },
    { name: "completed/frame", desc: "Вторичный предел готовых чанков за кадр; временной budget остаётся главным ограничением." },
    { name: "LRU", desc: "Хранит недавно покинутые immutable чанки со всеми каналами. Возврат в клетку не вызывает повторный build при совпадении content fingerprint." },
    { name: "generation", desc: "Live Apply, дальний placement и обычный shell-crossing проходят через одну очередь; Camera jobs не создаёт." },
    { name: "worker", desc: "Этап 4.2: чистое ядро каналов считается в Web Worker тем же WorldFieldChunkBuildJob (результат бит-в-бит равен main thread). Планировщик 4.1 остаётся владельцем приоритетов, бюджета, LRU и публикации: он раздаёт spec пачками и принимает transferable буферы в том же scheduler-step. Без Worker или после его ошибки — main-thread fallback без второго runtime. in-flight ограничивает backpressure и stale-работу при teleport." },
    { name: "persistent cache", desc: "Этап 3: IndexedDB как третий уровень под LRU, opt-in. Выключено — owner не создаётся и соединение не открывается (ноль стоимости). Включено: LRU miss → запрос базы по ключу fingerprint+cell → при промахе worker; построенные чанки пишутся пачками вне кадра; бюджет вытесняет самые давно использованные; база никогда не источник правды — всё воспроизводимо worker-ом." },
    { name: "channels", desc: "Каналы чанка (матрица слоёв): height, ground mask (Morph Terrain Alpha · Height), grass density raw, tree density raw. Считаются одной чистой функцией в build job, публикуются одним окном, параметры всех каналов входят в один fingerprint. Монитор показывает байты каждого канала в активном окне." },
];

type WorldFieldPendingWindow = {
    readonly requestRevision: number;
    readonly generationRevision: number;
    readonly generationFingerprint: string;
    /** Ключ только высот (без mask/density): по нему живёт surface atlas. */
    readonly surfaceKey: string;
    readonly buildStateKey: string;
    readonly centerChunkX: number;
    readonly centerChunkZ: number;
    readonly centerFieldX: number;
    readonly centerFieldZ: number;
    readonly windowSize: number;
    readonly amplitude: number;
    readonly frequency: number;
    readonly terrain: MorphMeshTerrainHeightConfig | null;
    readonly channels: WorldFieldChunkChannelRecipe;
    readonly config: WorldChunkConfig;
    readonly coords: readonly WorldFieldWindowCoord[];
    readonly chunks: Map<string, WorldFieldChunk>;
    readonly retainedKeys: Set<string>;
    readonly changedCoords: WorldFieldWindowCoord[];
    readonly total: number;
    readonly retained: number;
    readonly pendingReused: number;
    readonly cacheReused: number;
    built: number;
    /** Чанки, пришедшие из persistent cache (этап 3): reused, не built. */
    persistentReused: number;
    localMinHeight: number;
    localMaxHeight: number;
};

type WorldFieldWindowPlanningRequest = {
    readonly requestRevision: number;
    readonly generationRevision: number;
    readonly generationFingerprint: string;
    readonly surfaceKey: string;
    readonly buildStateKey: string;
    readonly centerChunkX: number;
    readonly centerChunkZ: number;
    readonly centerFieldX: number;
    readonly centerFieldZ: number;
    readonly amplitude: number;
    readonly frequency: number;
    readonly terrain: MorphMeshTerrainHeightConfig | null;
    readonly channels: WorldFieldChunkChannelRecipe;
    readonly config: WorldChunkConfig;
    readonly previousCenterX: number;
    readonly previousCenterZ: number;
    readonly discontinuity: boolean;
    readonly carryWindow: WorldFieldPendingWindow | null;
    readonly job: WorldFieldWindowPlanningJob;
};

type WorldFieldSurfaceTarget = {
    readonly requestRevision: number;
    readonly buildStateKey: string;
    /**
     * Ключ атласа = fingerprint только высот. Смена рецепта mask/density
     * меняет fingerprint данных, но не высоты, поэтому atlas не перезаливается.
     */
    readonly surfaceKey: string;
    readonly centerChunkX: number;
    readonly centerChunkZ: number;
    readonly windowSize: number;
    readonly amplitude: number;
    readonly frequency: number;
    readonly terrain: MorphMeshTerrainHeightConfig | null;
    readonly chunkSize: number;
    readonly chunkResolution: number;
    readonly coords: readonly WorldFieldWindowCoord[];
    readonly chunks: ReadonlyMap<string, WorldFieldChunk>;
    readonly changedCoords: readonly WorldFieldWindowCoord[];
};

type WorldFieldSurfaceTransition = {
    readonly mode: "staging" | "relocation" | "overlap";
    readonly target: WorldFieldSurfaceTarget;
    readonly atlas: WorldFieldSurfaceTextureAtlas;
    readonly patchCoords: readonly WorldFieldWindowCoord[];
    readonly relocation: WorldFieldSurfaceTextureRelocationTransaction | null;
    readonly overlap: WorldFieldSurfaceTextureOverlapTransaction | null;
    readonly totalWorkChunks: number;
    patchIndex: number;
    builder: WorldFieldSurfaceTextureChunkPatchBuilder | null;
    commit: WorldFieldSurfaceTexturePatchCommit | null;
    completedChunks: number;
    uploadBytes: number;
    uploadRects: number;
    uploadMs: number;
    fullAtlasUploads: number;
};

/** Источник рецепта канала; composition root подключает owner config без импорта владельца в WorldField. */
export type WorldFieldChunkChannelRecipeSource<T> = () => Partial<T> | null | undefined;

export class WorldField {
    readonly noisePeriod = WORLD_FIELD_NOISE_PERIOD;
    /**
     * Один неделимый вызов Three ограничен 128 KiB. За кадр разрешено несколько
     * таких submit, пока они помещаются в общий byte/time budget.
     */
    private static readonly SURFACE_UPLOAD_MAX_BYTES_PER_CALL = 128 * 1024;
    /**
     * Вызов Three неделим: перед каждым submit резервируется остаток кадра.
     * Неизбежное backend-превышение публикуется отдельно как submit max.
     */
    private static readonly SURFACE_UPLOAD_START_GUARD_MS = 1.5;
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
    private _surfaceUploadMsMax = 0;
    private _surfaceStepMsMax = 0;
    private _surfaceTransitionCreateMsMax = 0;
    private _surfaceFullUploadCountTotal = 0;
    private _surfaceTextureAllocationMsMax = 0;
    /** Shared GPU height texture owners; visual MorphMesh is only one consumer. */
    private readonly _surfaceTextureConsumers = new Set<string>();
    private readonly _surfaceTextureFieldCenter = new Vector2();
    private readonly _surfaceTextureOffset = new Vector2();
    private readonly _surfaceMaterialPhase = new Vector2();
    /** Metadata именно опубликованного atlas, а не нового active data-window. */
    private _surfaceTextureDataKey = "";
    private _surfaceTextureAmplitude = 0;
    private _surfaceTextureFrequency = 1;
    private _surfaceTextureTerrainConfig: MorphMeshTerrainHeightConfig | null = null;
    private readonly _tmpFieldShiftWorld = new Vector3();
    private readonly _tmpHeightTextureCenterField = new Vector2();
    private readonly _tmpSampleFieldPosition = new Vector2();
    private readonly _tmpProductionFocusWorld = new Vector3();
    private readonly _productionFocusCanonicalLayout = new Vector3();
    private readonly _productionFocusDataCenter = new Vector2();
    private readonly _productionFocusVelocity = new Vector2();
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
    private _grassDensityChannelSource: WorldFieldChunkChannelRecipeSource<WorldFieldGrassDensityChannelRecipe> | null = null;
    private _treeDensityChannelSource: WorldFieldChunkChannelRecipeSource<WorldFieldTreeDensityChannelRecipe> | null = null;
    /** Рецепт каналов опубликованного data snapshot; читатели и fallback используют его. */
    private _publishedChannelRecipe: WorldFieldChunkChannelRecipe = WORLD_FIELD_EMPTY_CHANNEL_RECIPE;
    readonly generator = new WorldFieldGenerator();
    activeChunks = new Map<string, WorldFieldChunk>();
    private readonly _generationQueue = new WorldFieldGenerationQueue();
    private _chunkWorkerPool: WorldFieldChunkWorkerPool | null = null;
    private _chunkWorkerUnavailableReason: string | null = null;
    private _chunkPersistentCache: WorldFieldChunkPersistentCache | null = null;
    private readonly _chunkLru = new WorldFieldChunkLru();
    private readonly _generationLoader = new WorldFieldGenerationLoader();
    private _windowPlanningRequest: WorldFieldWindowPlanningRequest | null = null;
    private _pendingWindow: WorldFieldPendingWindow | null = null;
    private _requestRevision = 0;
    private _generationRevision = 0;
    private _latestGenerationFingerprint = "";
    private _requestedChunkBuildStateKey = "";
    private _lastRequestedTravelRevision = 0;
    private _generationLastFrameStepMs = 0;
    private _generationMaxFrameStepMs = 0;
    private _generationRequestMaxFrameStepMs = 0;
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
        generationRequestMaxStepMs: 0,
        generationStaleDropped: 0,
        generationStaleRejected: 0,
        generationStatus: "ready",
        lruHits: 0,
        lruMisses: 0,
        lruEvictions: 0,
        lruStatus: "0 chunks / 0 B",
        channelCount: 1,
        channelBytes: 0,
        channelStatus: "height only · 0 B",
        workerStatus: "worker off",
        persistentStatus: "db off",
        surfacePartialUploadBytes: 0,
        surfacePartialUploadRects: 0,
        surfaceUploadMs: 0,
        surfaceFullUploadCount: 0,
        surfaceFullFillCount: 0,
        surfaceUploadStatus: "idle",
    }
    private _chunkBuildStateKey = "";
    private _chunkDataStateKey = "";
    /** Height-only ключ опубликованного data snapshot (см. WorldFieldSurfaceTarget.surfaceKey). */
    private _publishedSurfaceKey = "";
    private _hasBuiltChunkWindow = false;
    private _publishedWindowSize = 0;
    private _publishedChunkSize = 0;
    private _publishedChunkResolution = 0;
    private _publishedWindowCoords: readonly WorldFieldWindowCoord[] = [];
    /**
     * Последний data-shell, который ещё должен догнать GPU atlas. Data-window
     * публикуется независимо и не ждёт эту texture-фазу.
     */
    private _publishedSurfaceChangedCoords: readonly WorldFieldWindowCoord[] = [];
    private _publishedWindowRequestRevision = 0;
    constructor(input: Partial<WorldFieldSyncInput> | null = null) {
        this.chunkConfig = options.Read("-world_chunk_config", world_chunk_config, true);
        this.chunkConfig.ch_size = normalizeWorldDataWindowSize(this.chunkConfig.ch_size, world_chunk_config.ch_size);
        this._configureChunkLru(ensureWorldFieldGenerationConfig(this.chunkConfig));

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
        const effectiveFrequency = this._hasBuiltChunkWindow
            ? this._publishedFrequency
            : this.frequency;
        out.set(
            phaseWorld.x * effectiveFrequency,
            phaseWorld.y * effectiveFrequency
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

    /**
     * Desired authored recipe, independent from the asynchronously published
     * production snapshot. World Map sources use this pair with the static
     * samplers so their revision can never describe different terrain data.
     */
    getAuthoredHeightParams(): HeightParams {
        return {
            amplitude: this.amplitude,
            frequency: this.frequency,
            speed: this.speed.clone(),
            time: this.time,
            fieldOffset: this.fieldOffset.clone(),
            terrain: this._terrainConfig,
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

    getAuthoredGroundHeightMaskKey() {
        if (!this._groundHeightMask.enabled) return "off";
        return `${this._groundHeightMaskKey}|${this._getChunkDataStateKey()}`;
    }

    isGroundHeightMaskEnabled() {
        return this._groundHeightMask.enabled;
    }

    /**
     * Подключает рецепт owner-канала. Источник читается при каждом вычислении
     * content fingerprint (дёшево: три поля); владелец не импортируется и не
     * получает второй config. `null` отключает канал: ноль памяти и времени.
     */
    setChunkChannelRecipeSource(
        channel: "grass_density",
        source: WorldFieldChunkChannelRecipeSource<WorldFieldGrassDensityChannelRecipe> | null,
    ): void;
    setChunkChannelRecipeSource(
        channel: "tree_density",
        source: WorldFieldChunkChannelRecipeSource<WorldFieldTreeDensityChannelRecipe> | null,
    ): void;
    setChunkChannelRecipeSource(
        channel: "grass_density" | "tree_density",
        source: WorldFieldChunkChannelRecipeSource<any> | null,
    ) {
        if (channel === "grass_density") {
            this._grassDensityChannelSource = source;
        } else {
            this._treeDensityChannelSource = source;
        }
        this._requestedChunkBuildStateKey = "";
    }

    /** Desired (authored) рецепт каналов текущего кадра — detached и нормализованный. */
    getAuthoredChunkChannelRecipe(): WorldFieldChunkChannelRecipe {
        return normalizeWorldFieldChunkChannelRecipe({
            groundMask: this._groundHeightMask,
            grassDensity: this._grassDensityChannelSource?.() ?? null,
            treeDensity: this._treeDensityChannelSource?.() ?? null,
        });
    }

    /** Рецепт каналов опубликованного data snapshot (как `getHeightParams` для высоты). */
    getPublishedChunkChannelRecipe(): WorldFieldChunkChannelRecipe {
        return this._hasBuiltChunkWindow
            ? this._publishedChannelRecipe
            : this.getAuthoredChunkChannelRecipe();
    }

    /**
     * Чтение любого канала в data-field координатах: bilinear из активного чанка,
     * вне окна — точечная аналитика того же опубликованного рецепта. `null` —
     * канал выключен в рецепте. `height` идёт через `sampleHeightField`.
     */
    sampleChunkChannelAtField(id: WorldFieldChunkChannelId, fieldX: number, fieldZ: number): number | null {
        if (id === "height") return this.sampleHeightField(fieldX, fieldZ);
        const recipe = this.getPublishedChunkChannelRecipe();
        if (id === "ground_mask" && !recipe.groundMask) return null;
        if (id === "grass_density" && !recipe.grassDensity) return null;
        if (id === "tree_density" && !recipe.treeDensity) return null;

        const chunk = this.getChunkAtField(fieldX, fieldZ);
        const stored = chunk?.sampleChannelAt(id, fieldX, fieldZ) ?? null;
        if (stored != null) {
            // Binary mask хранится как 0/1; bilinear между ними снова порогуется,
            // чтобы semantics `masked` оставались двоичными, как у GPU-маски.
            return id === "ground_mask" && recipe.groundMask?.mode === "masked"
                ? (stored >= 0.5 ? 1 : 0)
                : stored;
        }

        const chunkSize = this._publishedChunkSize > 0
            ? this._publishedChunkSize
            : this.chunkConfig.chunkSize;
        if (id === "ground_mask") {
            return sampleWorldFieldGroundMaskAnalytic(this.sampleHeightField(fieldX, fieldZ), recipe);
        }
        if (id === "grass_density") {
            const frequency = this._hasBuiltChunkWindow ? this._publishedFrequency : this.frequency;
            return sampleWorldFieldGrassDensityRawAnalytic(fieldX, fieldZ, chunkSize, frequency, recipe);
        }
        return sampleWorldFieldTreeDensityRawAnalytic(fieldX, fieldZ, chunkSize, recipe);
    }

    /** Ground mask из канала; `1`, если Terrain Alpha · Height выключен. */
    sampleGroundMaskChannelAtField(fieldX: number, fieldZ: number) {
        return this.sampleChunkChannelAtField("ground_mask", fieldX, fieldZ) ?? 1;
    }

    /** Raw tree density (до coverage/softness) из канала; `null` — канал выключен. */
    sampleTreeDensityRawChannelAtField(fieldX: number, fieldZ: number) {
        return this.sampleChunkChannelAtField("tree_density", fieldX, fieldZ);
    }

    /** Raw grass density (до coverage/softness) из канала; `null` — канал выключен. */
    sampleGrassDensityRawChannelAtField(fieldX: number, fieldZ: number) {
        return this.sampleChunkChannelAtField("grass_density", fieldX, fieldZ);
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
        generationFolder.addInput(generation, "surface_upload_budget_bytes_per_frame", {
            label: "texture B/frame",
            ...WORLD_FIELD_GENERATION_LIMITS.surface_upload_budget_bytes_per_frame,
            step: 4 * 1024,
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
            label: "LRU chunks (min; eff ≥ 2·window²)",
            ...WORLD_FIELD_GENERATION_LIMITS.lru_capacity,
            step: 1,
        }).on("change", saveGeneration);
        generationFolder.addInput(generation, "lru_capacity_bytes", {
            label: "LRU bytes (0=off)",
            ...WORLD_FIELD_GENERATION_LIMITS.lru_capacity_bytes,
            step: 1024 * 1024,
        }).on("change", saveGeneration);
        generationFolder.addInput(generation, "worker_enabled", {
            label: "worker (Воркер)",
        }).on("change", saveGeneration);
        generationFolder.addInput(generation, "worker_inflight_chunks", {
            label: "worker in-flight (В полёте)",
            ...WORLD_FIELD_GENERATION_LIMITS.worker_inflight_chunks,
            step: 16,
        }).on("change", saveGeneration);
        generationFolder.addInput(generation.persistent_cache, "enabled", {
            label: "persistent cache (База)",
        }).on("change", saveGeneration);
        generationFolder.addInput(generation.persistent_cache, "max_bytes", {
            label: "db budget, bytes (Бюджет)",
            ...WORLD_FIELD_GENERATION_LIMITS.persistent_cache_max_bytes,
            step: 16 * 1024 * 1024,
        }).on("change", saveGeneration);
        generationFolder.addButton({ title: "clear persistent cache (Очистить базу)" }).on("click", () => {
            this._chunkPersistentCache?.clear();
        });
        generationFolder.addMonitor(this.chunkDebug, "requestedChunkCount", {
            label: "requested",
            readonly: true,
        });
        generationFolder.addMonitor(this.chunkDebug, "builtChunkCount", {
            label: "built",
            readonly: true,
        });
        generationFolder.addMonitor(this.chunkDebug, "reusedChunkCount", {
            label: "reused",
            readonly: true,
        });
        generationFolder.addMonitor(this.chunkDebug, "pendingChunkCount", {
            label: "pending",
            readonly: true,
        });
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
        generationFolder.addMonitor(this.chunkDebug, "generationRequestMaxStepMs", {
            label: "request max, ms",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(3),
        });
        generationFolder.addMonitor(this.chunkDebug, "generationStaleDropped", {
            label: "stale dropped",
            readonly: true,
        });
        generationFolder.addMonitor(this.chunkDebug, "lruStatus", { label: "LRU" });
        generationFolder.addMonitor(this.chunkDebug, "channelStatus", { label: "channels (каналы)" });
        generationFolder.addMonitor(this.chunkDebug, "workerStatus", { label: "worker" });
        generationFolder.addMonitor(this.chunkDebug, "persistentStatus", { label: "persistent (база)" });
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

        const stepStartedAt = performance.now();
        this._rebuildChunksIfNeeded(false);
        const generation = ensureWorldFieldGenerationConfig(this.chunkConfig);
        this._configureChunkLru(generation);

        const deadlineGuardMs = Math.min(0.5, generation.frame_budget_ms * 0.25);
        const workDeadline = stepStartedAt
            + Math.max(0, generation.frame_budget_ms - deadlineGuardMs);
        // A runtime capacity reduction must not synchronously evict an
        // arbitrary number of entries. LRU maintenance is part of the same
        // Stage 4.1 deadline as planning, sampling and texture publication.
        this._chunkLru.trimStep(
            Number.MAX_SAFE_INTEGER,
            () => performance.now() >= workDeadline,
        );

        const planning = this._windowPlanningRequest;
        if (planning && !planning.job.done) {
            planning.job.step(
                Number.MAX_SAFE_INTEGER,
                () => performance.now() >= workDeadline,
            );
            if (planning.job.done) this._finalizeWindowPlanningRequest();
        }

        const generationElapsed = Math.max(0, performance.now() - stepStartedAt);
        const queueBudgetMs = Math.max(0, generation.frame_budget_ms - generationElapsed);
        const workerPool = this._resolveChunkWorkerPool(generation);
        const persistentCache = this._resolveChunkPersistentCache(generation);
        if (this._pendingWindow && this._generationQueue.hasWork) {
            this._generationQueue.advance({
                budgetMs: queueBudgetMs,
                sampleBatchSize: generation.sample_batch_size,
                maxCompletedChunks: generation.max_completed_chunks_per_frame,
                workerPool,
                workerInFlightTarget: generation.worker_inflight_chunks,
                persistentCache,
                persistentInFlightTarget: generation.worker_inflight_chunks,
                nextChunkRevision: () => this.generator.allocateChunkRevision(),
                onComplete: (chunk, context, source) => {
                    const cacheKey = createWorldFieldChunkCacheKey(
                        context.generationFingerprint,
                        chunk.chunkX,
                        chunk.chunkZ,
                    );
                    // Построенный чанк уходит в базу пачками вне кадра; чанк из
                    // базы обратно не пишется.
                    if (source === "built") {
                        this._chunkPersistentCache?.put(cacheKey, context.generationFingerprint, chunk);
                    }
                    const pending = this._pendingWindow;
                    if (!pending
                        || pending.requestRevision !== context.requestRevision
                        || pending.generationRevision !== context.generationRevision
                        || pending.generationFingerprint !== context.generationFingerprint) {
                        this._chunkLru.set(cacheKey, context.generationFingerprint, chunk);
                        return;
                    }
                    pending.chunks.set(chunk.key, chunk);
                    if (source === "persistent") pending.persistentReused += 1;
                    else pending.built += 1;
                    pending.localMinHeight = Math.min(pending.localMinHeight, chunk.minHeight);
                    pending.localMaxHeight = Math.max(pending.localMaxHeight, chunk.maxHeight);
                },
            });
        } else {
            this._generationQueue.advance({
                budgetMs: 0,
                sampleBatchSize: generation.sample_batch_size,
                maxCompletedChunks: generation.max_completed_chunks_per_frame,
                workerPool,
                workerInFlightTarget: generation.worker_inflight_chunks,
                persistentCache,
                persistentInFlightTarget: generation.worker_inflight_chunks,
                nextChunkRevision: () => this.generator.allocateChunkRevision(),
            });
        }

        // Data residency and GPU presentation are separate publications. A
        // complete deterministic chunk window becomes authoritative now; the
        // previous atlas remains bound until its own bounded handoff catches
        // up. This is the critical v01 path: 3721 chunks must not wait for
        // another 3721 texture commits before the world can publish.
        const completedPending = this._pendingWindow;
        if (completedPending && completedPending.chunks.size === completedPending.total) {
            this._publishPendingWindow();
        }

        const elapsed = Math.max(0, performance.now() - stepStartedAt);
        const remainingBudget = Math.max(0, generation.frame_budget_ms - elapsed);
        const surfaceStepStartedAt = performance.now();
        this._advanceSurfacePublication(
            renderer,
            remainingBudget,
            generation.frame_budget_ms,
            generation.surface_upload_budget_bytes_per_frame,
        );
        this._surfaceStepMsMax = Math.max(
            this._surfaceStepMsMax,
            performance.now() - surfaceStepStartedAt,
        );
        if (this._surfaceTexturePublication.current && !this._surfaceTransition) {
            this._syncSurfaceUploadStatus();
        }
        this._generationLastFrameStepMs = Math.max(0, performance.now() - stepStartedAt);
        this._generationMaxFrameStepMs = Math.max(
            this._generationMaxFrameStepMs,
            this._generationLastFrameStepMs,
        );
        this._generationRequestMaxFrameStepMs = Math.max(
            this._generationRequestMaxFrameStepMs,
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
    // atlas равна (windowSize + 1) * (chunkResolution + 1):
    // дополнительные row/column нужны для атомарной relocation. Кламп выполняется ДО
    // generation fingerprint/job scheduling, а не внутри texture upload.
    private static readonly MAX_SURFACE_TEXTURE_RESOLUTION = 2048;
    private _surfaceBudgetWarnedKey = "";
    private _guardSurfaceTextureBudget(windowSize: number) {
        const requested = Math.max(8, Math.floor(this.chunkConfig.chunkResolution));
        const maxChunkResolution = Math.max(
            8,
            Math.floor(WorldField.MAX_SURFACE_TEXTURE_RESOLUTION / Math.max(1, windowSize + 1)) - 1,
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
                reason: "(windowSize + 1) * (chunkResolution + 1) exceeds tiled surface texture budget; chunkResolution clamped",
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
        this._surfaceTextureDataKey = texture
            ? this._publishedSurfaceKey || "external"
            : "";
        this._surfaceTextureAmplitude = this._hasBuiltChunkWindow
            ? this._publishedAmplitude
            : this.amplitude;
        this._surfaceTextureFrequency = this._hasBuiltChunkWindow
            ? this._publishedFrequency
            : this.frequency;
        this._surfaceTextureTerrainConfig = this._hasBuiltChunkWindow
            ? this._publishedTerrainConfig
                ? { ...this._publishedTerrainConfig }
                : null
            : this._terrainConfig
                ? { ...this._terrainConfig }
                : null;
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
        this._surfaceTextureDataKey = "";
        this._surfaceTextureAmplitude = this.amplitude;
        this._surfaceTextureFrequency = this.frequency;
        this._surfaceTextureTerrainConfig = this._terrainConfig
            ? { ...this._terrainConfig }
            : null;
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

    getAuthoredWorldPeriod() {
        const frequency = Math.max(
            0.00001,
            Number.isFinite(this.frequency) ? this.frequency : 1,
        );
        return this.noisePeriod / frequency;
    }

    bindMaterialUniforms(target: WorldFieldUniformTarget) {
        const uniforms = this._resolveUniforms(target);
        this._bindFieldUniforms(uniforms);
        this._setVector3(uniforms, "uDpos", this.origin);
        this._setTexture(uniforms, "uTexture_height", this.heightTexture);
        this._setNumber(
            uniforms,
            "uTexture_amplitude",
            this.heightTexture && this.heightTextureSize > 0
                ? this._surfaceTextureAmplitude
                : this._hasBuiltChunkWindow
                    ? this._publishedAmplitude
                    : this.amplitude,
        );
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

        // Data-window уже может быть новой revision, пока GPU atlas ещё
        // догоняет её. Texture decode и её аналитический fallback обязаны
        // использовать metadata реально привязанного atlas, а не новых chunks.
        const hasTextureMetadata = this.heightTexture !== null
            && this.heightTextureSize > 0
            && this._surfaceTextureDataKey.length > 0;
        const activeAmplitude = this._hasBuiltChunkWindow
            ? this._publishedAmplitude
            : this.amplitude;
        const activeFrequency = this._hasBuiltChunkWindow
            ? this._publishedFrequency
            : this.frequency;
        const activeTerrain = this._hasBuiltChunkWindow
            ? this._publishedTerrainConfig
            : this._terrainConfig;
        const materialAmplitude = hasTextureMetadata
            ? this._surfaceTextureAmplitude
            : activeAmplitude;
        const materialFrequency = hasTextureMetadata
            ? this._surfaceTextureFrequency
            : activeFrequency;
        const materialTerrain = hasTextureMetadata
            ? this._surfaceTextureTerrainConfig
            : activeTerrain;
        const phaseWorld = this._getPhaseWorld(this._surfaceMaterialPhase);
        const phaseX = phaseWorld.x;
        const phaseZ = phaseWorld.y;
        this._surfaceMaterialPhase.set(
            phaseX * materialFrequency,
            phaseZ * materialFrequency,
        );
        bindWorldFieldAnalyticHeightUniforms(uniforms, {
            dataOffsetX: this.navigation.dataFieldOrigin.x,
            dataOffsetZ: this.navigation.dataFieldOrigin.y,
            amplitude: materialAmplitude,
            terrain: materialTerrain,
        });

        this._setNumber(uniforms, "time", this.time);
        this._setNumber(uniforms, "amplitude", materialAmplitude);
        this._setNumber(uniforms, "frequency", materialFrequency);
        this._setVector2(uniforms, "speed", this.speed);
        this._setVector2(uniforms, "uFieldOffset", this.fieldOffset);
        this._setVector2(uniforms, "uDPosMap_time", this._surfaceMaterialPhase);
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

    /**
     * Worker создаётся лениво и один раз; `worker_enabled = false` или
     * отсутствие `Worker` в платформе оставляют main-thread путь. После
     * ошибки pool остаётся `unavailable` до следующего включения флага.
     */
    private _resolveChunkWorkerPool(generation: WorldFieldGenerationConfig) {
        if (!generation.worker_enabled) {
            if (this._chunkWorkerPool) {
                this._chunkWorkerPool.dispose();
                this._chunkWorkerPool = null;
            }
            this._chunkWorkerUnavailableReason = null;
            return null;
        }
        if (!this._chunkWorkerPool) {
            if (typeof Worker !== "function") {
                this._chunkWorkerUnavailableReason = "Worker API недоступен";
                return null;
            }
            const pool = new WorldFieldChunkWorkerPool(() => createWorldFieldChunkWorker());
            this._chunkWorkerPool = pool;
            if (!pool.available) this._chunkWorkerUnavailableReason = pool.unavailableReason;
        }
        const pool = this._chunkWorkerPool;
        if (!pool.available) this._chunkWorkerUnavailableReason = pool.unavailableReason;
        return pool;
    }

    /**
     * Owner базы создаётся только при включённом флаге; выключение закрывает
     * соединение. Отказ базы оставляет owner `unavailable` до переключения флага.
     */
    private _resolveChunkPersistentCache(generation: WorldFieldGenerationConfig) {
        const config = generation.persistent_cache;
        if (!config.enabled) {
            if (this._chunkPersistentCache) {
                this._chunkPersistentCache.dispose();
                this._chunkPersistentCache = null;
            }
            return null;
        }
        if (!this._chunkPersistentCache) {
            this._chunkPersistentCache = new WorldFieldChunkPersistentCache({ maxBytes: config.max_bytes });
        } else {
            this._chunkPersistentCache.configure({ maxBytes: config.max_bytes });
        }
        return this._chunkPersistentCache;
    }

    private _syncPersistentDebug(generation: WorldFieldGenerationConfig) {
        const cache = this._chunkPersistentCache;
        if (!generation.persistent_cache.enabled || !cache) {
            this.chunkDebug.persistentStatus = "db off";
            return;
        }
        const m = cache.metrics;
        const q = this._generationQueue.metrics;
        if (!cache.available) {
            this.chunkDebug.persistentStatus = cache.opening
                ? "db opening"
                : `db unavailable: ${cache.unavailableReason ?? "unknown"}`;
            return;
        }
        const recent = cache.recentLookupCount > 0
            ? ` · hit-rate ${Math.round(cache.recentHitRate * 100)}% (last ${cache.recentLookupCount})`
            : "";
        this.chunkDebug.persistentStatus = [
            `db on · ${m.count} chunks / ${this._formatBytes(m.bytes)} of ${this._formatBytes(cache.maxBytes)}`,
            `hit ${m.hits} / miss ${m.misses}${recent}`,
            `queue hit ${q.persistentHits} / miss ${q.persistentMisses} / detached ${q.persistentDetached}`,
            `puts ${m.puts} (pending ${m.pendingPuts})`,
            `evict ${m.evictions} · inval ${m.invalidations} · err ${m.errors}`,
            `lookup ${m.lastLookupMs.toFixed(1)} ms · put ${m.lastPutMs.toFixed(1)} ms`,
        ].join(" · ");
    }

    private _syncWorkerDebug(generation: WorldFieldGenerationConfig) {
        const pool = this._chunkWorkerPool;
        const queue = this._generationQueue.metrics;
        if (!generation.worker_enabled) {
            this.chunkDebug.workerStatus = "worker off (main thread)";
            return;
        }
        if (!pool || !pool.available) {
            this.chunkDebug.workerStatus = `worker fallback: ${this._chunkWorkerUnavailableReason ?? "not created"} · main thread`;
            return;
        }
        const m = pool.metrics;
        this.chunkDebug.workerStatus = [
            pool.ready ? "worker on" : "worker starting",
            `inflight ${m.inFlight}`,
            `ready ${m.ready}`,
            `dispatched ${queue.workerDispatched}`,
            `accepted ${queue.workerAccepted}`,
            `detached ${queue.workerDetached}`,
            `dropped ${m.dropped}`,
            `batches ${m.batches}`,
            `batch ${m.lastBatchWorkMs.toFixed(1)} ms (max ${m.maxBatchWorkMs.toFixed(1)})`,
            `rtt ${m.lastRoundTripMs.toFixed(1)} ms`,
        ].join(" · ");
    }

    /**
     * Ёмкость LRU выводится из текущего data-окна: настроенное значение — нижняя
     * граница, фактическая — минимум два окна. Подробности в
     * `resolveWorldFieldLruCapacity`.
     */
    private _configureChunkLru(generation: WorldFieldGenerationConfig) {
        const windowSize = normalizeWorldDataWindowSize(this.chunkConfig.ch_size);
        const capacity = resolveWorldFieldLruCapacity(generation.lru_capacity, windowSize);
        this._chunkLru.configure({
            capacity,
            byteCapacity: resolveWorldFieldLruByteCapacity(
                generation.lru_capacity_bytes,
                generation.lru_capacity,
                capacity,
            ),
        });
    }

    /**
     * Нормализованная высота `0..1` из опубликованного height-atlas в field-
     * координатах — то же значение, что канал R texture. Декодирует tiled ring
     * через atlas-владельца, поэтому совпадает с `displace_text.glsl`.
     * `null` — atlas не опубликован, неполон или точка вне его окна.
     */
    sampleSurfaceTextureNormalizedAtField(fieldX: number, fieldZ: number) {
        const snapshot = this._surfaceTexturePublication.current;
        if (!snapshot
            || snapshot.texture !== this.heightTexture
            || this.heightTextureSize <= 0
            || !snapshot.atlas.isComplete) return null;

        const half = this.heightTextureSize * 0.5;
        const localX = fieldX - this._surfaceTextureFieldCenter.x;
        const localZ = fieldZ - this._surfaceTextureFieldCenter.y;
        if (localX < -half || localX > half || localZ < -half || localZ > half) return null;

        const resolution = Math.max(1, snapshot.coreResolution);
        const gridX = ((localX + half) / this.heightTextureSize) * resolution;
        const gridZ = ((localZ + half) / this.heightTextureSize) * resolution;
        const height = snapshot.atlas.sampleLocalHeightBilinear(gridX, gridZ);
        const encoded = height / (snapshot.atlas.safeAmplitude * 2) + 0.5;
        return Math.max(0, Math.min(1, encoded));
    }

    private _sampleHeightFromSurfaceGrid(posWorld: Vector3) {
        const snapshot = this._surfaceTexturePublication.current;
        if (!snapshot
            || snapshot.dataKey !== this._publishedSurfaceKey
            || snapshot.dataKey !== this._surfaceTextureDataKey
            || snapshot.texture !== this.heightTexture
            || this.heightTextureSize <= 0) return null;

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
        const centerChunkX = this.generator.getChunkIndex(centerField.x, this.chunkConfig.chunkSize);
        const centerChunkZ = this.generator.getChunkIndex(centerField.y, this.chunkConfig.chunkSize);
        const buildStateKey = this._getChunkBuildStateKey();
        if (!force && buildStateKey === this._requestedChunkBuildStateKey) {
            // DATA_WINDOW_RELOCATION itself increments navigation revision at
            // atomic publish. It is not a second placement discontinuity.
            this._lastRequestedTravelRevision = this._productionFocusTravelRevision;
            return false;
        }

        const terrain = this._terrainConfig?.enabled ? { ...this._terrainConfig } : null;
        const channels = this.getAuthoredChunkChannelRecipe();
        const generationFingerprint = this.generator.getGenerationFingerprint(
            this.amplitude,
            this.frequency,
            this.chunkConfig,
            terrain,
            channels,
        );
        // Ключ атласа: тот же fingerprint без рецептов mask/density.
        const surfaceKey = this.generator.getGenerationFingerprint(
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

        // Generation samples and stale surface work stop immediately. Completed
        // chunks of an unpublished same-content request remain direct planner
        // carry and therefore do not depend on optional LRU capacity.
        const previousPlanning = this._windowPlanningRequest;
        const supersededPending = this._pendingWindow ?? previousPlanning?.carryWindow ?? null;
        previousPlanning?.job.cancel();
        this._windowPlanningRequest = null;
        this._pendingWindow = null;
        const inFlightSurface = this._surfaceTransition;
        const canCarrySurfaceProgress = !!inFlightSurface
            && inFlightSurface.target.surfaceKey === surfaceKey
            && inFlightSurface.target.windowSize === windowSize
            && inFlightSurface.target.chunkSize === this.chunkConfig.chunkSize
            && inFlightSurface.target.chunkResolution === this.chunkConfig.chunkResolution;
        // Same-content placement/input supersession carries already encoded
        // and uploaded tiles, exactly like `pendingCarry` carries chunks. Only
        // a real content/shape revision invalidates texture work.
        if (!canCarrySurfaceProgress) this._cancelSurfaceTransition();
        this._generationQueue.clear({ countAsStale: true });
        const canRetainPublished = this._chunkDataStateKey === generationFingerprint;
        const previousCenterX = supersededPending?.centerChunkX
            ?? previousPlanning?.centerChunkX
            ?? this.chunkDebug.centerChunkX;
        const previousCenterZ = supersededPending?.centerChunkZ
            ?? previousPlanning?.centerChunkZ
            ?? this.chunkDebug.centerChunkZ;
        const centerDelta = Math.max(
            Math.abs(centerChunkX - previousCenterX),
            Math.abs(centerChunkZ - previousCenterZ),
        );
        const travelChanged = this._hasBuiltChunkWindow
            && this._productionFocusTravelRevision !== this._lastRequestedTravelRevision;
        const discontinuity = centerDelta > 1 || travelChanged;
        this._lastRequestedTravelRevision = this._productionFocusTravelRevision;
        const requestRevision = ++this._requestRevision;
        this._generationRequestMaxFrameStepMs = 0;
        const config: WorldChunkConfig = {
            ...this.chunkConfig,
            generation: { ...ensureWorldFieldGenerationConfig(this.chunkConfig) },
        };
        const planningJob = new WorldFieldWindowPlanningJob({
            centerChunkX,
            centerChunkZ,
            windowSize,
            velocityX: this._productionFocusVelocity.x,
            velocityZ: this._productionFocusVelocity.y,
            activeChunks: this.activeChunks,
            activeGenerationFingerprint: this._chunkDataStateKey || null,
            canRetainPublished,
            generationFingerprint,
            pendingCarry: supersededPending,
            lru: this._chunkLru,
            getChunkKey: (chunkX, chunkZ) => this.generator.getChunkKey(chunkX, chunkZ),
            onDepartingChunk: ({ chunk, generationFingerprint: departingFingerprint }) => {
                if (!departingFingerprint) return;
                this._chunkLru.set(
                    createWorldFieldChunkCacheKey(
                        departingFingerprint,
                        chunk.chunkX,
                        chunk.chunkZ,
                    ),
                    departingFingerprint,
                    chunk,
                );
            },
        });
        this._windowPlanningRequest = {
            requestRevision,
            generationRevision: this._generationRevision,
            generationFingerprint,
            surfaceKey,
            buildStateKey,
            centerChunkX,
            centerChunkZ,
            centerFieldX: centerField.x,
            centerFieldZ: centerField.y,
            amplitude: this.amplitude,
            frequency: this.frequency,
            terrain,
            channels,
            config,
            previousCenterX,
            previousCenterZ,
            discontinuity,
            carryWindow: supersededPending,
            job: planningJob,
        };
        this._requestedChunkBuildStateKey = buildStateKey;
        this._syncGenerationDebug();
        return true;
    }

    private _finalizeWindowPlanningRequest() {
        const planning = this._windowPlanningRequest;
        const result = planning?.job.result ?? null;
        if (!planning || !planning.job.done || !result) return false;

        const pending: WorldFieldPendingWindow = {
            requestRevision: planning.requestRevision,
            generationRevision: planning.generationRevision,
            generationFingerprint: planning.generationFingerprint,
            surfaceKey: planning.surfaceKey,
            buildStateKey: planning.buildStateKey,
            centerChunkX: planning.centerChunkX,
            centerChunkZ: planning.centerChunkZ,
            centerFieldX: planning.centerFieldX,
            centerFieldZ: planning.centerFieldZ,
            windowSize: result.windowSize,
            amplitude: planning.amplitude,
            frequency: planning.frequency,
            terrain: planning.terrain,
            channels: planning.channels,
            config: planning.config,
            coords: result.coords,
            chunks: result.chunks,
            retainedKeys: result.retainedKeys,
            changedCoords: result.changedCoords as WorldFieldWindowCoord[],
            total: result.coords.length,
            retained: result.retained,
            pendingReused: result.pendingReused,
            cacheReused: result.cacheReused,
            built: 0,
            persistentReused: 0,
            localMinHeight: result.localMinHeight,
            localMaxHeight: result.localMaxHeight,
        };
        this._windowPlanningRequest = null;
        this._pendingWindow = pending;
        this._generationQueue.replaceRequest({
            requestRevision: planning.requestRevision,
            generationRevision: planning.generationRevision,
            generationFingerprint: planning.generationFingerprint,
            centerChunkX: planning.centerChunkX,
            centerChunkZ: planning.centerChunkZ,
            velocityX: this._productionFocusVelocity.x,
            velocityZ: this._productionFocusVelocity.y,
            coords: result.missing,
            coordsArePrioritized: true,
            adoptPreparedCoords: true,
            discontinuity: planning.discontinuity,
            createJob: (chunkX, chunkZ, context) => this.generator.createChunkBuildJob(
                chunkX,
                chunkZ,
                pending.amplitude,
                pending.frequency,
                pending.config,
                pending.terrain,
                context,
                pending.channels,
            ),
            createJobSpec: (chunkX, chunkZ, context) => this.generator.createChunkBuildSpec(
                chunkX,
                chunkZ,
                pending.amplitude,
                pending.frequency,
                pending.config,
                pending.terrain,
                context,
                pending.channels,
            ),
        });
        const centerDelta = Math.max(
            Math.abs(planning.centerChunkX - planning.previousCenterX),
            Math.abs(planning.centerChunkZ - planning.previousCenterZ),
        );
        this.chunkDebug.retainedChunkCount = pending.retained;
        this.chunkDebug.enteringChunkCount = result.changedCoords.length;
        this.chunkDebug.leavingChunkCount = result.leavingCount;
        this.chunkDebug.enteringShellCount = centerDelta > 0 && result.changedCoords.length > 0 ? 1 : 0;
        this.chunkDebug.leavingShellCount = centerDelta > 0 && result.leavingCount > 0 ? 1 : 0;
        this._syncGenerationDebug();
        return true;
    }

    private _advanceSurfacePublication(
        renderer: WebGLRenderer,
        remainingBudgetMs: number,
        frameBudgetMs: number,
        uploadBudgetBytes: number,
    ) {
        const surfaceStartedAt = performance.now();
        if (this._surfaceTextureConsumers.size === 0) {
            this._cancelSurfaceTransition();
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
            return false;
        }

        if (!this._surfaceTransition
            || !this._surfaceTransitionCompatibleWithTarget(this._surfaceTransition, target)) {
            this._cancelSurfaceTransition();
            const setupStartGuardMs = Math.min(
                Math.max(
                    0,
                    frameBudgetMs - Math.min(0.2, frameBudgetMs * 0.1),
                ),
                WorldField.SURFACE_UPLOAD_START_GUARD_MS,
            );
            if (remainingBudgetMs < setupStartGuardMs) return false;
            const createStartedAt = performance.now();
            this._surfaceTransition = this._createSurfaceTransition(target, renderer);
            this._surfaceTransitionCreateMsMax = Math.max(
                this._surfaceTransitionCreateMsMax,
                performance.now() - createStartedAt,
            );
            // Atlas allocation / relocation topology is an indivisible setup
            // step. Never combine it with the first GPU submit in the same
            // frame: the next frame receives the full configured budget.
            return false;
        }

        const transition = this._surfaceTransition;
        const workBudgetMs = Math.max(
            0,
            remainingBudgetMs - (performance.now() - surfaceStartedAt),
        );
        if (!transition || workBudgetMs <= 0) return false;
        const workStartedAt = performance.now();
        const bytesPerRow = Math.max(4, transition.atlas.tileStride * 4);
        const frameUploadBudget = Math.max(bytesPerRow, Math.floor(uploadBudgetBytes));
        let frameUploadBytes = 0;
        // Encoding performs per-sample normalization/packing and must remain a
        // genuinely small resumable CPU step. GPU copy/submit uses the larger
        // bounded rectangle above so Three's state-query overhead is not paid
        // once per handful of rows.
        const encodeRowBatch = Math.max(1, Math.min(8, transition.atlas.tileStride));
        const uploadStartGuardCap = Math.max(
            0,
            frameBudgetMs - Math.min(0.2, frameBudgetMs * 0.1),
        );
        const minimumUploadStartBudgetMs = Math.min(
            uploadStartGuardCap,
            WorldField.SURFACE_UPLOAD_START_GUARD_MS,
        );
        const canStartUpload = () => (
            remainingBudgetMs - (performance.now() - surfaceStartedAt)
            >= minimumUploadStartBudgetMs
        );

        while (performance.now() - workStartedAt < workBudgetMs) {
            if (transition.overlap) {
                const uploadBytesLeft = frameUploadBudget - frameUploadBytes;
                if (uploadBytesLeft < transition.overlap.minimumUploadBytes
                    || !canStartUpload()) return false;
                const maxUploadBytes = Math.min(
                    uploadBytesLeft,
                    WorldField.SURFACE_UPLOAD_MAX_BYTES_PER_CALL,
                );
                const overlapStep = transition.overlap.step(renderer, {
                    maxRows: Math.max(1, Math.floor(
                        maxUploadBytes / transition.overlap.minimumUploadBytes,
                    )),
                    maxUploadBytes,
                    maxUploads: 1,
                });
                this._recordSurfaceUpload(transition, overlapStep.work);
                frameUploadBytes += overlapStep.work.bytes;
                transition.completedChunks += overlapStep.retainedChunksCompleted
                    + overlapStep.chunksCompleted;
                if (overlapStep.rowsCopied > 0) continue;
            }

            if (transition.relocation) {
                const relocationStatus = transition.relocation.status;
                if (relocationStatus.acceptedPatches > relocationStatus.completedChunks) {
                    const uploadBytesLeft = frameUploadBudget - frameUploadBytes;
                    if (uploadBytesLeft < transition.relocation.minimumUploadBytes
                        || !canStartUpload()) return false;
                    const maxUploadBytes = Math.min(
                        uploadBytesLeft,
                        WorldField.SURFACE_UPLOAD_MAX_BYTES_PER_CALL,
                    );
                    const relocationStep = transition.relocation.step(renderer, {
                        maxRows: Math.max(1, Math.floor(
                            maxUploadBytes / transition.relocation.minimumUploadBytes,
                        )),
                        maxUploadBytes,
                        maxUploads: 1,
                    });
                    this._recordSurfaceUpload(transition, relocationStep.upload);
                    frameUploadBytes += relocationStep.upload.bytes;
                    transition.completedChunks += relocationStep.chunksCompleted;
                    // More than one bounded rect may be submitted in this
                    // frame, but never beyond the configured byte/time budget.
                    if (relocationStep.rowsCopied > 0) continue;
                }
            }

            if (transition.patchIndex >= transition.patchCoords.length) break;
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
                transition.builder.stepRows(encodeRowBatch);
                continue;
            }

            const patch = transition.builder.patch;
            if (transition.relocation || transition.overlap) {
                transition.relocation?.addPatch(patch);
                transition.overlap?.addPatch(patch);
                transition.builder = null;
                transition.patchIndex += 1;
                continue;
            }

            if (!transition.commit) {
                transition.commit = transition.atlas.beginPatchCommit(patch);
            }
            if (!transition.commit.complete) {
                const uploadBytesLeft = frameUploadBudget - frameUploadBytes;
                if (uploadBytesLeft < bytesPerRow || !canStartUpload()) return false;
                const maxUploadBytes = Math.min(
                    uploadBytesLeft,
                    WorldField.SURFACE_UPLOAD_MAX_BYTES_PER_CALL,
                );
                const uploadRows = Math.max(1, Math.min(
                    transition.atlas.tileStride,
                    Math.floor(maxUploadBytes / bytesPerRow),
                ));
                transition.commit.stepRows(uploadRows);
                // Staging/live_apply copies and submits the same bounded rows;
                // a complete tile is never accumulated for one large upload.
                const upload = transition.atlas.flushDirty(renderer);
                this._recordSurfaceUpload(transition, upload);
                frameUploadBytes += upload.bytes;
                continue;
            }

            transition.builder = null;
            transition.commit = null;
            transition.patchIndex += 1;
            transition.completedChunks += 1;
        }

        if (transition.patchIndex < transition.patchCoords.length) return false;
        if (performance.now() - surfaceStartedAt >= remainingBudgetMs) return false;
        if (!this._surfaceTransitionCompatibleWithCurrentTarget(transition)) {
            this._cancelSurfaceTransition();
            return false;
        }

        if (transition.overlap) {
            if (!transition.overlap.readyToCommit) return false;
            const overlapResult = transition.overlap.commit();
            if (overlapResult.atlas !== transition.atlas) {
                throw new Error("[WorldField] Overlap transition committed an unexpected atlas");
            }
        } else if (transition.relocation) {
            if (!transition.relocation.readyToCommit) return false;
            // GPU/CPU row work was already completed in bounded steps. Commit
            // switches only logical metadata and extrema before publication.
            transition.relocation.commit();
        } else if (!transition.atlas.readyForHandoff) {
            return false;
        }

        const handoff = this._surfaceTexturePublication.handoffCompleted(transition.atlas);
        this._surfaceTransition = null;
        this._applySurfaceSnapshot(handoff.current, transition.target);
        if (handoff.previous && handoff.previous.atlas !== handoff.current.atlas) {
            handoff.previous.atlas.dispose();
        }
        return true;
    }

    private _resolveSurfaceTarget(): WorldFieldSurfaceTarget | null {
        if (this.activeChunks.size === 0 || !this._publishedSurfaceKey) return null;
        return {
            requestRevision: this._publishedWindowRequestRevision,
            buildStateKey: this._chunkBuildStateKey,
            surfaceKey: this._publishedSurfaceKey,
            centerChunkX: this.chunkDebug.centerChunkX,
            centerChunkZ: this.chunkDebug.centerChunkZ,
            windowSize: this._publishedWindowSize,
            amplitude: this._publishedAmplitude,
            frequency: this._publishedFrequency,
            terrain: this._publishedTerrainConfig,
            chunkSize: this._publishedChunkSize,
            chunkResolution: this._publishedChunkResolution,
            coords: this._publishedWindowCoords,
            chunks: this.activeChunks,
            changedCoords: this._publishedSurfaceChangedCoords,
        };
    }

    private _createSurfaceTransition(
        target: WorldFieldSurfaceTarget,
        renderer: WebGLRenderer,
    ): WorldFieldSurfaceTransition {
        const published = this._surfaceTexturePublication.current;
        const centerDeltaX = target.centerChunkX - (published?.centerChunkX ?? target.centerChunkX);
        const centerDeltaZ = target.centerChunkZ - (published?.centerChunkZ ?? target.centerChunkZ);
        const oneCellRelocation = Math.abs(centerDeltaX) <= 1
            && Math.abs(centerDeltaZ) <= 1;
        // При дальнем движении строго по одной оси final data-window содержит
        // каждую промежуточную entering shell. Atlas может безопасно догонять
        // цель последовательными one-cell relocation, сохраняя overlap.
        // Для диагонали промежуточная shell частично отсутствует в final Map,
        // поэтому она остаётся на отдельном staging atlas.
        const axisAlignedCarry = (centerDeltaX === 0) !== (centerDeltaZ === 0)
            && Math.max(Math.abs(centerDeltaX), Math.abs(centerDeltaZ)) <= target.windowSize;
        const sameAtlasShape = !!published
            && published.dataKey === target.surfaceKey
            && published.windowSize === target.windowSize
            && published.chunkResolution === target.chunkResolution
            && published.chunkSize === target.chunkSize;
        const compatibleRelocation = sameAtlasShape
            && (oneCellRelocation || axisAlignedCarry)
            && (centerDeltaX !== 0 || centerDeltaZ !== 0);
        // Дальний диагональный drag нельзя разложить на промежуточные shells:
        // часть их чанков отсутствует в уже опубликованном final data-window.
        // Копируем только реальный overlap в отдельный destination atlas.
        const compatibleOverlap = sameAtlasShape
            && !compatibleRelocation
            && (centerDeltaX !== 0 || centerDeltaZ !== 0)
            && Math.abs(centerDeltaX) < target.windowSize
            && Math.abs(centerDeltaZ) < target.windowSize;
        const transitionTarget: WorldFieldSurfaceTarget = compatibleRelocation
            ? {
                ...target,
                centerChunkX: published!.centerChunkX + Math.sign(centerDeltaX),
                centerChunkZ: published!.centerChunkZ + Math.sign(centerDeltaZ),
            }
            : target;
        let atlas: WorldFieldSurfaceTextureAtlas;
        let mode: WorldFieldSurfaceTransition["mode"];
        let patchCoords: readonly WorldFieldWindowCoord[];
        let relocation: WorldFieldSurfaceTextureRelocationTransaction | null = null;
        let overlap: WorldFieldSurfaceTextureOverlapTransaction | null = null;

        if (compatibleRelocation) {
            atlas = published!.atlas;
            mode = "relocation";
            relocation = atlas.beginRelocationTransaction(
                transitionTarget.centerChunkX,
                transitionTarget.centerChunkZ,
            );
            patchCoords = relocation.expectedCoordinates;
        } else if (compatibleOverlap) {
            const allocationStartedAt = performance.now();
            overlap = published!.atlas.beginOverlapTransition(
                target.centerChunkX,
                target.centerChunkZ,
                renderer,
            );
            atlas = overlap.atlas;
            mode = "overlap";
            patchCoords = overlap.expectedCoordinates;
            this._surfaceTextureAllocationMsMax = Math.max(
                this._surfaceTextureAllocationMsMax,
                performance.now() - allocationStartedAt,
            );
        } else {
            atlas = new WorldFieldSurfaceTextureAtlas({
                dataKey: target.surfaceKey,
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

        const totalWorkChunks = overlap
            ? overlap.retainedChunks + overlap.enteringChunks
            : patchCoords.length;
        this.chunkDebug.surfaceUploadStatus = `texture 0/${totalWorkChunks}`;
        return {
            mode,
            target: transitionTarget,
            atlas,
            patchCoords,
            relocation,
            overlap,
            totalWorkChunks,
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

    private _surfaceTransitionCompatibleWithTarget(
        transition: WorldFieldSurfaceTransition,
        target: WorldFieldSurfaceTarget,
    ) {
        return transition.target.surfaceKey === target.surfaceKey
            && transition.target.windowSize === target.windowSize
            && transition.target.chunkResolution === target.chunkResolution
            && transition.target.chunkSize === target.chunkSize;
    }

    private _surfaceTransitionCompatibleWithCurrentTarget(transition: WorldFieldSurfaceTransition) {
        const current = this._resolveSurfaceTarget();
        return !!current && this._surfaceTransitionCompatibleWithTarget(transition, current);
    }

    private _surfaceSnapshotMatchesTarget(
        snapshot: WorldFieldSurfaceTexturePublishedSnapshot,
        target: WorldFieldSurfaceTarget,
    ) {
        return snapshot.dataKey === target.surfaceKey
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
        this._surfaceUploadMsMax = Math.max(this._surfaceUploadMsMax, summary.submitMs);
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

    private _applySurfaceSnapshot(
        snapshot: WorldFieldSurfaceTexturePublishedSnapshot,
        target: WorldFieldSurfaceTarget | null = null,
    ) {
        if (target && snapshot.dataKey !== target.surfaceKey) {
            throw new Error("[WorldField] Surface snapshot metadata does not match its target");
        }
        this.heightTexture = snapshot.texture;
        this.heightTextureSize = snapshot.worldSize;
        this.heightTexturePx = snapshot.logicalTexturePx;
        if (target) {
            this._surfaceTextureDataKey = snapshot.dataKey;
            this._surfaceTextureAmplitude = target.amplitude;
            this._surfaceTextureFrequency = target.frequency;
            this._surfaceTextureTerrainConfig = target.terrain
                ? { ...target.terrain }
                : null;
        }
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
        // surfaceMin/surfaceMax описывают active chunk-data и обновляются
        // только в _publishPendingWindow(). Lagging atlas хранит собственные
        // extrema в immutable snapshot и не перезаписывает data diagnostics.
        this.chunkDebug.surfaceFullFillCount = 0;
        this._syncSurfaceUploadStatus();
    }

    private _syncSurfaceUploadStatus() {
        this.chunkDebug.surfaceUploadStatus = [
            `partial ${this._surfaceUploadRectsTotal} rects`,
            `${this._surfaceUploadBytesTotal} B`,
            `${this._surfaceUploadMsTotal.toFixed(3)} ms`,
            `full ${this._surfaceFullUploadCountTotal}`,
            `submit max ${this._surfaceUploadMsMax.toFixed(3)} ms`,
            `surface max ${this._surfaceStepMsMax.toFixed(3)} ms`,
            `create max ${this._surfaceTransitionCreateMsMax.toFixed(3)} ms`,
            `alloc max ${this._surfaceTextureAllocationMsMax.toFixed(3)} ms`,
        ].join(" · ");
    }

    private _cancelSurfaceTransition() {
        const transition = this._surfaceTransition;
        if (!transition) return false;
        transition.commit?.cancel();
        transition.relocation?.cancel();
        transition.overlap?.cancel();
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

        // Planning already cached departing immutable chunks in bounded steps.
        // The completed future window owns a fully populated Map, so publish by
        // swapping one reference instead of clearing/refilling O(window^2).
        this.activeChunks = pending.chunks;
        this._publishedWindowCoords = pending.coords;
        this._publishedSurfaceChangedCoords = pending.changedCoords;
        this._publishedWindowRequestRevision = pending.requestRevision;
        this.chunkDebug.centerChunkX = pending.centerChunkX;
        this.chunkDebug.centerChunkZ = pending.centerChunkZ;
        this.chunkDebug.centerFieldX = pending.centerFieldX;
        this.chunkDebug.centerFieldZ = pending.centerFieldZ;
        // Do not move texture uniforms here. Until the bounded atlas handoff,
        // consumers either sample the previous texture in its previous field
        // frame or take their analytical out-of-coverage fallback.
        this._publishedAmplitude = pending.amplitude;
        this._publishedFrequency = pending.frequency;
        this._publishedTerrainConfig = pending.terrain ? { ...pending.terrain } : null;
        this._publishedChannelRecipe = pending.channels;
        this._publishedWindowSize = pending.windowSize;
        this._publishedChunkSize = pending.config.chunkSize;
        this._publishedChunkResolution = pending.config.chunkResolution;
        this._chunkDataStateKey = pending.generationFingerprint;
        this._publishedSurfaceKey = pending.surfaceKey;
        this._chunkBuildStateKey = pending.buildStateKey;
        this._lastCompletedRequestedChunks = pending.total;
        this._lastCompletedBuiltChunks = pending.built;
        this._lastCompletedReusedChunks = pending.retained
            + pending.pendingReused
            + pending.cacheReused
            + pending.persistentReused;
        this.chunkDebug.topologyRevision += 1;
        if (centerChanged) {
            this.chunkDebug.dataWindowRelocationCount += 1;
            if (this._productionFocusValid) this.navigation.markDataWindowRelocation();
        }
        this._lastRequestedTravelRevision = this.navigation.travelRevision;
        this._hasBuiltChunkWindow = true;
        this._pendingWindow = null;
        this.chunkDebug.surfaceMin = Number.isFinite(pending.localMinHeight)
            ? this.origin.y + pending.localMinHeight
            : this.origin.y;
        this.chunkDebug.surfaceMax = Number.isFinite(pending.localMaxHeight)
            ? this.origin.y + pending.localMaxHeight
            : this.origin.y;
        this._syncChunkDebug();
        return true;
    }

    private _disableBackgroundGeneration() {
        const previousCount = this.activeChunks.size;
        this._windowPlanningRequest?.job.cancel();
        this._windowPlanningRequest = null;
        this._generationQueue.clear();
        this._pendingWindow = null;
        this._requestedChunkBuildStateKey = "";
        this.activeChunks.clear();
        this._chunkBuildStateKey = "";
        this._chunkDataStateKey = "";
        this._publishedSurfaceKey = "";
        this._publishedWindowSize = 0;
        this._publishedChunkSize = 0;
        this._publishedChunkResolution = 0;
        this._publishedWindowCoords = [];
        this._publishedSurfaceChangedCoords = [];
        this._publishedWindowRequestRevision = 0;
        this._hasBuiltChunkWindow = false;
        this._publishedAmplitude = this.amplitude;
        this._publishedFrequency = this.frequency;
        this._publishedTerrainConfig = this._terrainConfig ? { ...this._terrainConfig } : null;
        this._publishedChannelRecipe = WORLD_FIELD_EMPTY_CHANNEL_RECIPE;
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
        this._generationRequestMaxFrameStepMs = 0;
        this._syncGenerationDebug();
        this._syncChunkDebug();
    }

    private _syncGenerationDebug() {
        const planning = this._windowPlanningRequest;
        const pending = this._pendingWindow;
        const transition = this._surfaceTransition;
        const textureComplete = transition?.completedChunks ?? 0;
        const unresolvedSurfaceTarget = !transition && this._surfaceTextureConsumers.size > 0
            ? this._resolveSurfaceTarget()
            : null;
        const publishedSurface = this._surfaceTexturePublication.current;
        const unresolvedSurface = unresolvedSurfaceTarget
            && (!publishedSurface
                || !this._surfaceSnapshotMatchesTarget(publishedSurface, unresolvedSurfaceTarget))
            ? unresolvedSurfaceTarget
            : null;
        const hasPublishedDataAwaitingTexture = !pending
            && !planning
            && (!!transition || !!unresolvedSurface);
        // После атомарной data-публикации chunks уже завершены, а texture только
        // догоняет. Сохраняем N/N как первую половину той же операции, чтобы
        // видимый generation progress не откатывался обратно к 0/M.
        const complete = pending?.chunks.size
            ?? (hasPublishedDataAwaitingTexture ? this._lastCompletedRequestedChunks : 0);
        const total = pending?.total
            ?? (hasPublishedDataAwaitingTexture ? this._lastCompletedRequestedChunks : 0);
        // Reserve texture work in the denominator from the first request
        // frame. Otherwise chunk progress can reach ~99%, then the monotonic
        // loader cannot visibly represent the subsequent texture phase.
        const textureTotal = transition?.totalWorkChunks
            ?? (unresolvedSurface
                ? this._estimateSurfacePatchCount(unresolvedSurface)
                : pending && this._surfaceTextureConsumers.size > 0
                    ? this._estimatePendingSurfacePatchCount(pending)
                    : 0);
        const chunkPendingCount = Math.max(0, total - complete);
        const texturePendingCount = Math.max(0, textureTotal - textureComplete);
        const planningComplete = planning?.job.processedCoords ?? 0;
        const planningTotal = planning?.job.totalCoords ?? 0;
        // Coordinate emission can finish one bounded step before the leaving
        // iterators. Keep the loader alive while the planning job itself is
        // still open even when its visible coordinate count is already N/N.
        const planningPendingCount = planning
            ? Math.max(1, planningTotal - planningComplete)
            : 0;
        // Public chunk counters describe generation jobs only. Texture patches
        // have their own status/counters and remain part of loader progress,
        // but must not produce impossible values such as 50 pending / 25
        // requested during live_apply.
        const pendingCount = planningPendingCount + chunkPendingCount;
        const queueMetrics = this._generationQueue.metrics;
        const lruMetrics = this._chunkLru.metrics;
        this.chunkDebug.requestedChunkCount = planning
            ? planningTotal
            : pending
            ? total
            : this._lastCompletedRequestedChunks;
        this.chunkDebug.builtChunkCount = planning
            ? 0
            : pending?.built ?? this._lastCompletedBuiltChunks;
        this.chunkDebug.reusedChunkCount = planning
            ? 0
            : pending
            ? pending.retained + pending.pendingReused + pending.cacheReused + pending.persistentReused
            : this._lastCompletedReusedChunks;
        this.chunkDebug.pendingChunkCount = pendingCount;
        this.chunkDebug.generationLastStepMs = this._generationLastFrameStepMs;
        this.chunkDebug.generationMaxStepMs = Math.max(
            this._generationMaxFrameStepMs,
            queueMetrics.maxStepMs,
        );
        this.chunkDebug.generationRequestMaxStepMs = this._generationRequestMaxFrameStepMs;
        this.chunkDebug.generationStaleDropped = queueMetrics.staleDropped;
        this.chunkDebug.generationStaleRejected = queueMetrics.staleRejected;
        const hasSurfaceWork = !!transition || textureTotal > 0;
        this.chunkDebug.generationStatus = planning
            ? `planning ${planningComplete}/${planningTotal}`
            : pending
            ? hasSurfaceWork
                ? `generation ${complete}/${total} · texture ${textureComplete}/${textureTotal}`
                : `generation ${complete}/${total}`
            : hasPublishedDataAwaitingTexture
                ? `generation ${complete}/${total} · texture ${textureComplete}/${textureTotal}`
            : hasSurfaceWork
                ? `texture ${textureComplete}/${textureTotal}`
                : "ready";
        if (hasSurfaceWork) {
            this.chunkDebug.surfaceUploadStatus = `texture ${textureComplete}/${textureTotal}`;
        }
        this._syncWorkerDebug(ensureWorldFieldGenerationConfig(this.chunkConfig));
        this._syncPersistentDebug(ensureWorldFieldGenerationConfig(this.chunkConfig));
        this.chunkDebug.lruHits = lruMetrics.hits;
        this.chunkDebug.lruMisses = lruMetrics.misses;
        this.chunkDebug.lruEvictions = lruMetrics.evictions;
        const recentLookups = this._chunkLru.recentLookupCount;
        const recentHitRate = recentLookups > 0
            ? ` · hit-rate ${Math.round(this._chunkLru.recentHitRate * 100)}% (last ${recentLookups})`
            : "";
        this.chunkDebug.lruStatus = `${lruMetrics.entries}/${this._chunkLru.capacity} chunks / ${lruMetrics.bytes} B · hit ${lruMetrics.hits} / miss ${lruMetrics.misses} / evict ${lruMetrics.evictions}${recentHitRate}`;
        // Метка бейджа показывает работу публикации, а не окно: при сдвиге на
        // чанк строится кольцо (десятки чанков), остальное переиспользуется.
        // Прогресс-бар ниже по-прежнему считает всё окно (монотонность).
        const chunkWork = Math.max(0, total - this.chunkDebug.reusedChunkCount);
        const chunkDone = Math.min(chunkWork, this.chunkDebug.builtChunkCount);
        const textureWorkLabel = textureTotal > 0
            ? `texture ${textureComplete}/${textureTotal}`
            : "";
        const generationWorkLabel = chunkWork > 0
            ? textureWorkLabel
                ? `World generation ${chunkDone}/${chunkWork} · ${textureWorkLabel}`
                : `World generation ${chunkDone}/${chunkWork}`
            : textureWorkLabel
                ? `World ${textureWorkLabel}`
                : "World generation";
        const loaderPlanningReserve = planningTotal;
        const loaderGenerationReserve = planning ? planningTotal : total;
        const loaderTextureReserve = planning && this._surfaceTextureConsumers.size > 0
            ? planningTotal
            : textureTotal;
        const loaderCompleted = planning
            ? planningComplete
            : loaderPlanningReserve + complete + textureComplete;
        const loaderTotal = loaderPlanningReserve
            + loaderGenerationReserve
            + loaderTextureReserve;
        this._generationLoader.update({
            // A focus/input replacement with identical content is one visible
            // generation run. Keep loader progress monotonic across request
            // revisions; only a real generation fingerprint revision resets it.
            revision: planning?.generationRevision
                ?? pending?.generationRevision
                ?? this._generationRevision,
            pending: Math.max(0, loaderTotal - loaderCompleted),
            completed: loaderCompleted,
            total: loaderTotal,
            enabled: this.chunkConfig.enabled,
            label: planning
                ? `World planning ${planningComplete}/${planningTotal}`
                : pending || hasSurfaceWork
                ? generationWorkLabel
                : "World generation",
        });
    }

    private _estimateSurfacePatchCount(target: WorldFieldSurfaceTarget) {
        const published = this._surfaceTexturePublication.current;
        if (!published
            || published.dataKey !== target.surfaceKey
            || published.windowSize !== target.windowSize
            || published.chunkResolution !== target.chunkResolution
            || published.chunkSize !== target.chunkSize
            || Math.abs(published.centerChunkX - target.centerChunkX) > 1
            || Math.abs(published.centerChunkZ - target.centerChunkZ) > 1) {
            return target.coords.length;
        }
        // Тот же surface key и тот же центр: atlas уже покрывает окно, даже
        // если data fingerprint сменился (правка mask/density) — заливать нечего.
        if (published.centerChunkX === target.centerChunkX
            && published.centerChunkZ === target.centerChunkZ) return 0;
        // For a compatible one-cell relocation the bounded planner already
        // classified the exact non-retained shell. Reuse that O(1) count; do
        // not rescan the whole desired window merely to update a monitor.
        return target.changedCoords.length;
    }

    private _estimatePendingSurfacePatchCount(pending: WorldFieldPendingWindow) {
        const published = this._surfaceTexturePublication.current;
        if (!published
            || published.dataKey !== pending.surfaceKey
            || published.windowSize !== pending.windowSize
            || published.chunkResolution !== pending.config.chunkResolution
            || published.chunkSize !== pending.config.chunkSize
            || Math.abs(published.centerChunkX - pending.centerChunkX) > 1
            || Math.abs(published.centerChunkZ - pending.centerChunkZ) > 1) {
            return pending.total;
        }
        if (published.centerChunkX === pending.centerChunkX
            && published.centerChunkZ === pending.centerChunkZ) return 0;
        return pending.changedCoords.length;
    }

    private _rebuildChunksIfNeeded(force = false) {
        if (!this.chunkConfig.enabled) {
            this._disableBackgroundGeneration();
            return;
        }

        const nextKey = this._getChunkBuildStateKey();
        if (!force && this._requestedChunkBuildStateKey === nextKey) {
            return;
        }

        const pending = this._pendingWindow;
        const planning = this._windowPlanningRequest;
        const inFlightFingerprint = pending?.generationFingerprint
            ?? planning?.generationFingerprint
            ?? "";
        const nextGenerationFingerprint = this._getChunkDataStateKey();
        const replacePending = shouldReplaceWorldFieldPendingWindow({
            hasPendingWindow: pending !== null || planning !== null,
            force,
            pendingGenerationFingerprint: inFlightFingerprint,
            nextGenerationFingerprint,
            requestedTravelRevision: this._lastRequestedTravelRevision,
            focusTravelRevision: this._productionFocusTravelRevision,
        });
        if (!replacePending && (pending || planning)) {
            // Keep one bounded atomic request making progress. The current
            // ProductionFocus remains the latest desired target; immediately
            // after publication the next frame requests that target directly.
            return;
        }
        this._requestChunkWindow(force);
    }

    private _getChunkBuildStateKey() {
        const centerField = this._getFieldCenterPosition();
        const centerChunkX = this.generator.getChunkIndex(centerField.x, this.chunkConfig.chunkSize);
        const centerChunkZ = this.generator.getChunkIndex(centerField.y, this.chunkConfig.chunkSize);
        return [
            String(this.chunkConfig.ch_size),
            String(centerChunkX),
            String(centerChunkZ),
            // Exact content fingerprint: no decimal rounding may suppress a
            // valid live_apply revision. It already owns chunk size,
            // resolution, amplitude, frequency and the complete terrain key.
            this._getChunkDataStateKey(),
        ].join("|");
    }

    private _getChunkDataStateKey() {
        return this.generator.getGenerationFingerprint(
            this.amplitude,
            this.frequency,
            this.chunkConfig,
            this._terrainConfig,
            this.getAuthoredChunkChannelRecipe(),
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
        this._syncChannelDebug(publishedChunkResolution);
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

    /**
     * O(1): все чанки окна имеют одинаковую форму каналов, поэтому байты
     * считаются из layouts рецепта × число активных чанков, без обхода Map.
     */
    private _syncChannelDebug(chunkResolution: number) {
        const recipe = this.getPublishedChunkChannelRecipe();
        const layouts = resolveWorldFieldChunkChannelLayouts(chunkResolution, recipe);
        const count = this.activeChunks.size;
        let total = 0;
        const parts: string[] = [];
        for (const layout of layouts) {
            const bytes = layout.byteLength * count;
            total += bytes;
            parts.push(`${layout.id} ${this._formatBytes(bytes)}`);
        }
        this.chunkDebug.channelCount = layouts.length;
        this.chunkDebug.channelBytes = total;
        this.chunkDebug.channelStatus = `${layouts.length} ch · ${parts.join(" · ")} · total ${this._formatBytes(total)}`;
    }

    private _formatBytes(bytes: number) {
        if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
        if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
        return `${Math.round(bytes)} B`;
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
        const activeFrequency = this._hasBuiltChunkWindow
            ? this._publishedFrequency
            : this.frequency;
        const freq = Math.max(0.00001, Number.isFinite(activeFrequency) ? activeFrequency : 1);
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
        this._windowPlanningRequest?.job.cancel();
        this._windowPlanningRequest = null;
        this._generationQueue.clear();
        this._chunkWorkerPool?.dispose();
        this._chunkWorkerPool = null;
        this._chunkPersistentCache?.dispose();
        this._chunkPersistentCache = null;
        this._chunkLru.clear();
        this._pendingWindow = null;
        this._surfaceTextureConsumers.clear();
        this.disposeSurfaceTexture();
        this._chunkBuildStateKey = "";
        this._chunkDataStateKey = "";
        this._publishedSurfaceKey = "";
        this.activeChunks.clear();
        this._publishedWindowCoords = [];
        this._publishedSurfaceChangedCoords = [];
        this._publishedWindowRequestRevision = 0;
    }

}
