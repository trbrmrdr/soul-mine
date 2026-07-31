import { ClampToEdgeWrapping, DataTexture, LinearFilter, RGBAFormat, Texture, UnsignedByteType, Vector2, Vector3 } from "three";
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
import { addConfigDebugToggle, addConfigDescriptionList, addConfigEnableBinding, addConfigResetButton } from "../../../../base/tweakpane/TweakpaneTools";
import { addChunkLayerFieldInput } from "./ChunkLayerControl";
import {
    createChunkTraceEffectiveField,
    createChunkTraceFocusCellField,
    createChunkTraceGridAnchorField,
    CHUNK_TRACE_EFFECTIVE_INFO,
    CHUNK_TRACE_FOCUS_CELL_INFO,
    CHUNK_TRACE_GRID_ANCHOR_INFO,
} from "./ChunkTraceGridAnchor";
import {
    createHeroLatticeConfig,
    HERO_LATTICE_CONFIG_STORAGE_KEY,
    HERO_LATTICE_INFO,
    normalizeHeroLatticeConfigInPlace,
    type HeroLatticeConfig,
} from "./HeroLatticeConfig";
import type { ConfigDescriptionItem, MonitorListItem } from "../../../../base/tweakpane/TweakpaneTools";
import type { ProductionFocusSnapshot } from "./ProductionFocus";
import {
    WorldNavigationRuntime,
    type WorldTravelMode,
} from "./WorldNavigationRuntime";
import { reconcileWorldFieldWindow } from "./WorldFieldWindowReuse";


const createWorldChunkDefaults = (): WorldChunkConfig => ({
    enabled: true,
    ch_size: 1,
    chunkSize: getChunkMainSize(),
    chunkResolution: 128,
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
    private _surfaceTextureData: Uint8Array | null = null;
    private _surfaceHeightValues: Float32Array | null = null;
    private _surfaceTextureResolution = 0;
    private _surfaceTextureWidth = 0;
    private _surfaceTextureStateKey = "";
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
    private _productionFocusValid = false;

    time = 0;
    amplitude = 0;
    frequency = 1;
    private _terrainConfig: MorphMeshTerrainHeightConfig | null = null;
    private _terrainConfigKey = "legacy";
    private _groundHeightMask = createDisabledGroundHeightMask();
    private _groundHeightMaskKey = "off";
    readonly generator = new WorldFieldGenerator();
    readonly activeChunks = new Map<string, WorldFieldChunk>();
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
    }
    /** Config общей решётки героя (Hero Lattice) — хранится у WorldField. */
    readonly heroLatticeConfig: HeroLatticeConfig;
    private _chunkBuildStateKey = "";
    private _chunkDataStateKey = "";
    private _hasBuiltChunkWindow = false;
    constructor(input: Partial<WorldFieldSyncInput> | null = null) {
        this.chunkConfig = options.Read("-world_chunk_config", world_chunk_config, true);
        this.heroLatticeConfig = normalizeHeroLatticeConfigInPlace(
            options.Read("-" + HERO_LATTICE_CONFIG_STORAGE_KEY, createHeroLatticeConfig(), true),
        );
        this.chunkConfig.ch_size = normalizeWorldDataWindowSize(this.chunkConfig.ch_size, world_chunk_config.ch_size);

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
        this._chunkBuildStateKey = "";
        this._chunkDataStateKey = "";
        this._surfaceTextureStateKey = "";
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
        return `${this._groundHeightMaskKey}|${this._getChunkDataStateKey()}`;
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

        // «Единая презентация чанков»: общая бледная решётка героя. Config и
        // GUI живут у WorldField (корневой Chunks), сам вью — сосед
        // WorldFieldDebugView; residency-полей здесь нет.
        const latticeFolder = folder.addFolder({ title: "Hero Lattice (Решётка героя)", expanded: false });
        const lattice = this.heroLatticeConfig;
        const saveLattice = () => {
            this.saveHeroLatticeConfig();
            (latticeFolder as any)?.refresh?.();
        };
        addConfigDescriptionList({
            folder: latticeFolder,
            expanded: false,
            items: [
                ...HERO_LATTICE_INFO,
                CHUNK_TRACE_GRID_ANCHOR_INFO,
                CHUNK_TRACE_FOCUS_CELL_INFO,
                CHUNK_TRACE_EFFECTIVE_INFO,
            ],
        });
        addConfigDebugToggle({
            folder: latticeFolder,
            model: lattice,
            key: "enabled",
            tooltip: "Hero Lattice: бледная подложка единой презентации чанков (D Off — нулевая стоимость)",
            propagateToAncestors: false,
            onChange: saveLattice,
        });
        ([
            { id: "hero_lattice_near", label: "Near Window (Ближнее окно)", key: "near", tierColor: "near" as const },
            { id: "hero_lattice_mid", label: "Mid Window (Среднее окно)", key: "mid", tierColor: "mid" as const },
            { id: "hero_lattice_far", label: "Far Window (Дальнее окно)", key: "far", tierColor: "far" as const },
            { id: "hero_lattice_preload", label: "Preload Window (Прогрев)", key: "preload", tierColor: "preload" as const },
        ]).forEach((band) => {
            addChunkLayerFieldInput(latticeFolder, {
                id: band.id,
                label: band.label,
                model: lattice.windows,
                key: band.key,
                kind: "number",
                min: 1,
                max: 129,
                step: 2,
                tierColor: band.tierColor,
                onChange: saveLattice,
            });
        });
        // Канонический порядок полей Debug Display (§6.4):
        // heightOffset → Grid Anchor → Focus Cell → Effective.
        addChunkLayerFieldInput(latticeFolder, {
            id: "hero_lattice_height_offset",
            label: "Trace Height Offset (Смещение)",
            model: lattice.debug,
            key: "height_offset",
            kind: "number",
            min: -50,
            max: 50,
            step: 0.5,
            onChange: saveLattice,
        });
        addChunkLayerFieldInput(latticeFolder, createChunkTraceGridAnchorField({
            model: lattice.debug,
            key: "grid_anchor",
            onChange: saveLattice,
        }));
        addChunkLayerFieldInput(latticeFolder, createChunkTraceFocusCellField({
            model: lattice.debug,
            key: "show_focus_cell",
            onChange: saveLattice,
        }));
        addChunkLayerFieldInput(latticeFolder, createChunkTraceEffectiveField({
            model: lattice.debug,
            key: "effective_zones",
            onChange: saveLattice,
            disabled: () => true,
            disabledReason: () => "Окна решётки уже объёмные и строятся от героя — Effective тождественен её полосам",
        }));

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
        const prevChunkMap = new Map(this.activeChunks);
        const previousCenterX = this.chunkDebug.centerChunkX;
        const previousCenterZ = this.chunkDebug.centerChunkZ;

        if (!this.chunkConfig.enabled) {
            this.activeChunks.clear();
            this.disposeSurfaceTexture();
            this.chunkDebug.retainedChunkCount = 0;
            this.chunkDebug.enteringChunkCount = 0;
            this.chunkDebug.leavingChunkCount = prevChunkMap.size;
            this.chunkDebug.enteringShellCount = 0;
            this.chunkDebug.leavingShellCount = prevChunkMap.size > 0 ? 1 : 0;
            this.chunkDebug.topologyRevision += 1;
            this._hasBuiltChunkWindow = true;
            this._syncChunkDebug();
            return this.activeChunks;
        }

        const centerField = this._getFieldCenterPosition();
        const layout = this.generator.getWindowLayout(centerField, this.chunkConfig);
        const nextChunkDataKey = this._getChunkDataStateKey();
        const canReuseChunks = this._chunkDataStateKey === nextChunkDataKey;
        const reuse = reconcileWorldFieldWindow(
            prevChunkMap,
            layout.coords,
            canReuseChunks,
            (chunkX, chunkZ) => this.generator.getChunkKey(chunkX, chunkZ),
            (chunkX, chunkZ) => this.generator.buildChunk(
                chunkX,
                chunkZ,
                this.amplitude,
                this.frequency,
                this.chunkConfig,
                this._terrainConfig,
            ),
        );
        this.activeChunks.clear();
        reuse.active.forEach((chunk, key) => this.activeChunks.set(key, chunk));

        this.chunkDebug.centerChunkX = layout.centerChunkX;
        this.chunkDebug.centerChunkZ = layout.centerChunkZ;
        this.chunkDebug.centerFieldX = centerField.x;
        this.chunkDebug.centerFieldZ = centerField.y;
        this._surfaceTextureFieldCenter.set(
            layout.centerChunkX * this.chunkConfig.chunkSize,
            layout.centerChunkZ * this.chunkConfig.chunkSize,
        );
        this._chunkDataStateKey = nextChunkDataKey;
        this._chunkBuildStateKey = this._getChunkBuildStateKey();
        const centerChanged = this._hasBuiltChunkWindow
            && (previousCenterX !== layout.centerChunkX || previousCenterZ !== layout.centerChunkZ);
        this.chunkDebug.retainedChunkCount = reuse.retainedCount;
        this.chunkDebug.enteringChunkCount = reuse.enteringCount;
        this.chunkDebug.leavingChunkCount = reuse.leavingCount;
        this.chunkDebug.enteringShellCount = centerChanged && reuse.enteringCount > 0 ? 1 : 0;
        this.chunkDebug.leavingShellCount = centerChanged && reuse.leavingCount > 0 ? 1 : 0;
        this.chunkDebug.topologyRevision += 1;
        if (centerChanged) {
            this.chunkDebug.dataWindowRelocationCount += 1;
            if (this._productionFocusValid) {
                this.navigation.markDataWindowRelocation();
            }
        }
        this._hasBuiltChunkWindow = true;
        this._syncChunkDebug();
        return this.activeChunks;
    }

    updateSurfaceTexture() {
        const windowSize = normalizeWorldDataWindowSize(this.chunkConfig.ch_size);
        this._guardSurfaceTextureBudget(windowSize);
        const chunkResolution = Math.max(8, Math.floor(this.chunkConfig.chunkResolution));
        const resolution = Math.max(1, windowSize * chunkResolution);
        const size = Math.max(1, windowSize * this.chunkConfig.chunkSize);
        const stateKey = this._getSurfaceTextureStateKey(size, resolution);

        if (this._surfaceTextureStateKey === stateKey && this.heightTexture) {
            this._getSurfaceTextureOffset(this._surfaceTextureOffset);
            return this.heightTexture;
        }

        const width = resolution + 1;
        const dataLength = width * width * 4;
        if (!this._surfaceTextureData || this._surfaceTextureData.length !== dataLength) {
            this._surfaceTextureData = new Uint8Array(dataLength);
        }
        if (!this._surfaceHeightValues || this._surfaceHeightValues.length !== width * width) {
            this._surfaceHeightValues = new Float32Array(width * width);
        }

        const safeAmplitude = Math.max(0.00001, Math.abs(this.amplitude));
        let minHeight = Number.POSITIVE_INFINITY;
        let maxHeight = Number.NEGATIVE_INFINITY;
        const zeroHeight = this.origin.y;
        const zeroEncoded = Math.round(0.5 * 255.0);
        this._surfaceHeightValues.fill(zeroHeight);
        for (let i = 0; i < width * width; i++) {
            const stride = i * 4;
            this._surfaceTextureData[stride] = zeroEncoded;
            this._surfaceTextureData[stride + 1] = zeroEncoded;
            this._surfaceTextureData[stride + 2] = zeroEncoded;
            this._surfaceTextureData[stride + 3] = 255;
        }

        const gridRadius = Math.floor(windowSize * 0.5);
        this.activeChunks.forEach(chunk => {
            const gridX = chunk.chunkX - (this.chunkDebug.centerChunkX - gridRadius);
            const gridZ = chunk.chunkZ - (this.chunkDebug.centerChunkZ - gridRadius);
            const isLastX = gridX === windowSize - 1;
            const isLastZ = gridZ === windowSize - 1;
            this._copyChunkIntoSurfaceTexture(
                chunk,
                gridX,
                gridZ,
                width,
                chunkResolution,
                isLastX,
                isLastZ,
                safeAmplitude,
            );

            for (let iz = 0; iz <= chunk.resolution; iz++) {
                const copyHeight = isLastZ ? chunk.resolution + 1 : chunk.resolution;
                if (iz >= copyHeight) break;
                for (let ix = 0; ix <= chunk.resolution; ix++) {
                    const copyWidth = isLastX ? chunk.resolution + 1 : chunk.resolution;
                    if (ix >= copyWidth) break;
                    const worldHeight = this.origin.y + chunk.heights[iz * (chunk.resolution + 1) + ix];
                    if (worldHeight < minHeight) minHeight = worldHeight;
                    if (worldHeight > maxHeight) maxHeight = worldHeight;
                }
            }
        });

        if (!(this.heightTexture instanceof DataTexture) || this._surfaceTextureResolution !== resolution) {
            if (this.heightTexture instanceof DataTexture) {
                this.heightTexture.dispose();
            }

            const texture = new DataTexture(
                this._surfaceTextureData,
                width,
                width,
                RGBAFormat,
                UnsignedByteType,
            );
            texture.wrapS = ClampToEdgeWrapping;
            texture.wrapT = ClampToEdgeWrapping;
            texture.magFilter = LinearFilter;
            texture.minFilter = LinearFilter;
            texture.flipY = false;
            texture.generateMipmaps = false;
            texture.needsUpdate = true;

            this.heightTexture = texture;
            this._surfaceTextureResolution = resolution;
        } else {
            this.heightTexture.image.data = this._surfaceTextureData;
            this.heightTexture.needsUpdate = true;
        }

        this.heightTextureSize = size;
        this.heightTexturePx = 1 / resolution;
        this._surfaceTextureWidth = width;
        this._surfaceTextureStateKey = stateKey;
        this._getSurfaceTextureOffset(this._surfaceTextureOffset);
        this.chunkDebug.surfaceMin = Number.isFinite(minHeight) ? minHeight : this.origin.y;
        this.chunkDebug.surfaceMax = Number.isFinite(maxHeight) ? maxHeight : this.origin.y;
        return this.heightTexture;
    }

    // Phase 2e: размер surface texture раньше не был ограничен — GUI-max
    // (ch_size=31, chunkResolution=512) давал текстуру ~15873² ≈ 1 GB.
    // Клампим chunkResolution так, чтобы сторона текстуры не превышала бюджет;
    // мутация конфига консистентна с normalizeChSize при загрузке.
    private static readonly MAX_SURFACE_TEXTURE_RESOLUTION = 2048;
    private _surfaceBudgetWarnedKey = "";
    private _guardSurfaceTextureBudget(windowSize: number) {
        const requested = Math.max(8, Math.floor(this.chunkConfig.chunkResolution));
        const maxChunkResolution = Math.max(8, Math.floor(WorldField.MAX_SURFACE_TEXTURE_RESOLUTION / Math.max(1, windowSize)));
        if (requested <= maxChunkResolution) return;

        const warnKey = `${windowSize}|${requested}`;
        if (this._surfaceBudgetWarnedKey !== warnKey) {
            this._surfaceBudgetWarnedKey = warnKey;
            console.warn("[WorldField][surface_texture_budget]", {
                requestedChunkResolution: requested,
                clampedChunkResolution: maxChunkResolution,
                windowSize,
                maxTextureResolution: WorldField.MAX_SURFACE_TEXTURE_RESOLUTION,
                reason: "windowSize * chunkResolution exceeds surface texture budget; chunkResolution clamped",
            });
        }
        this.chunkConfig.chunkResolution = maxChunkResolution;
    }

    getChunkAtField(fieldX: number, fieldZ: number) {
        const chunkX = this.generator.getChunkIndex(fieldX, this.chunkConfig.chunkSize);
        const chunkZ = this.generator.getChunkIndex(fieldZ, this.chunkConfig.chunkSize);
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
        this.heightTexture = texture;
        this.heightTextureSize = size;
        this.heightTexturePx = px;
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
        if (this.heightTexture instanceof DataTexture) {
            this.heightTexture.dispose();
        }

        this.heightTexture = null;
        this.heightTextureSize = 0;
        this.heightTexturePx = 0;
        this._surfaceTextureData = null;
        this._surfaceHeightValues = null;
        this._surfaceTextureResolution = 0;
        this._surfaceTextureWidth = 0;
        this._surfaceTextureStateKey = "";
        this._surfaceTextureFieldCenter.set(0, 0);
        this._surfaceTextureOffset.set(0, 0);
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
        this._setNumber(uniforms, "amplitude", this.amplitude);
        this._setNumber(uniforms, "frequency", this.frequency);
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
        if (!this._surfaceHeightValues || !this._surfaceTextureWidth || this.heightTextureSize <= 0) return null;

        const fieldPos = this._getDataFieldPosition(posWorld.x, posWorld.z);
        const half = this.heightTextureSize * 0.5;
        const localX = fieldPos.x - this._surfaceTextureFieldCenter.x;
        const localZ = fieldPos.y - this._surfaceTextureFieldCenter.y;

        if (localX < -half || localX > half || localZ < -half || localZ > half) return null;

        const resolution = Math.max(1, this._surfaceTextureResolution);
        const gridX = ((localX + half) / this.heightTextureSize) * resolution;
        const gridZ = ((localZ + half) / this.heightTextureSize) * resolution;

        const x0 = Math.max(0, Math.min(resolution, Math.floor(gridX)));
        const z0 = Math.max(0, Math.min(resolution, Math.floor(gridZ)));
        const x1 = Math.max(0, Math.min(resolution, x0 + 1));
        const z1 = Math.max(0, Math.min(resolution, z0 + 1));

        const tx = Math.max(0, Math.min(1, gridX - x0));
        const tz = Math.max(0, Math.min(1, gridZ - z0));

        const h00 = this._surfaceHeightValues[z0 * this._surfaceTextureWidth + x0] ?? this.origin.y;
        const h10 = this._surfaceHeightValues[z0 * this._surfaceTextureWidth + x1] ?? h00;
        const h01 = this._surfaceHeightValues[z1 * this._surfaceTextureWidth + x0] ?? h00;
        const h11 = this._surfaceHeightValues[z1 * this._surfaceTextureWidth + x1] ?? h00;

        const hx0 = h00 + (h10 - h00) * tx;
        const hx1 = h01 + (h11 - h01) * tx;
        return hx0 + (hx1 - hx0) * tz;
    }

    private _rebuildChunksIfNeeded(force = false) {
        if (!this.chunkConfig.enabled) {
            this.activeChunks.clear();
            this.disposeSurfaceTexture();
            this._syncChunkDebug();
            return;
        }

        const nextKey = this._getChunkBuildStateKey();
        if (!force && this._chunkBuildStateKey === nextKey) return;
        this.rebuildChunkWindow();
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
        return [
            String(this.chunkConfig.ch_size),
            String(this.chunkConfig.chunkSize),
            String(this.chunkConfig.chunkResolution),
            this.amplitude.toFixed(6),
            this.frequency.toFixed(6),
            this._terrainConfigKey,
        ].join("|");
    }

    private _syncChunkDebug() {
        this.chunkDebug.activeChunkCount = this.activeChunks.size;
        this.chunkDebug.windowSize = normalizeWorldDataWindowSize(this.chunkConfig.ch_size);
        this.chunkDebug.windowWorldSize = this.chunkDebug.windowSize * this.chunkConfig.chunkSize;
        this.chunkDebug.chunkSize = this.chunkConfig.chunkSize;
        this.chunkDebug.chunkResolution = this.chunkConfig.chunkResolution;
        this.chunkDebug.px = this.chunkConfig.chunkSize / Math.max(1, this.chunkConfig.chunkResolution);
        this.chunkDebug.samplePointCount = Math.max(2, Math.floor(this.chunkConfig.chunkResolution) + 1);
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

    private _getSurfaceTextureStateKey(size: number, resolution: number) {
        return [
            this._chunkBuildStateKey,
            size.toFixed(4),
            resolution,
        ].join("|");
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

    private _copyChunkIntoSurfaceTexture(
        chunk: WorldFieldChunk,
        gridX: number,
        gridZ: number,
        textureWidth: number,
        chunkResolution: number,
        copyLastColumn: boolean,
        copyLastRow: boolean,
        safeAmplitude: number,
    ) {
        const dstStartX = gridX * chunkResolution;
        const dstStartZ = gridZ * chunkResolution;
        const copyWidth = copyLastColumn ? chunk.resolution + 1 : chunk.resolution;
        const copyHeight = copyLastRow ? chunk.resolution + 1 : chunk.resolution;

        for (let iz = 0; iz < copyHeight; iz++) {
            for (let ix = 0; ix < copyWidth; ix++) {
                const srcIndex = iz * (chunk.resolution + 1) + ix;
                const dstIndex = (dstStartZ + iz) * textureWidth + (dstStartX + ix);
                const worldHeight = this.origin.y + chunk.heights[srcIndex];
                const localHeight = worldHeight - this.origin.y;
                const encoded = Math.max(0, Math.min(1, localHeight / (safeAmplitude * 2.0) + 0.5));
                const packed = Math.round(encoded * 255.0);
                const stride = dstIndex * 4;

                this._surfaceHeightValues![dstIndex] = worldHeight;
                this._surfaceTextureData![stride] = packed;
                this._surfaceTextureData![stride + 1] = packed;
                this._surfaceTextureData![stride + 2] = packed;
                this._surfaceTextureData![stride + 3] = 255;
            }
        }
    }

    saveWorldChunkConfig() {
        this.chunkConfig.ch_size = normalizeWorldDataWindowSize(this.chunkConfig.ch_size, world_chunk_config.ch_size);
        world_chunk_config = options.Set("-world_chunk_config", this.chunkConfig);
        return world_chunk_config;
    }

    saveHeroLatticeConfig() {
        normalizeHeroLatticeConfigInPlace(this.heroLatticeConfig);
        options.Set("-" + HERO_LATTICE_CONFIG_STORAGE_KEY, this.heroLatticeConfig);
        return this.heroLatticeConfig;
    }

    dispose() {
        this._surfaceTextureConsumers.clear();
        this.disposeSurfaceTexture();
        this._chunkBuildStateKey = "";
        this._chunkDataStateKey = "";
        this.activeChunks.clear();
    }

}
