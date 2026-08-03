import {
    AdditiveBlending,
    AnimationMixer,
    BackSide,
    Box3,
    Box3Helper,
    BufferGeometry,
    Camera,
    CanvasTexture,
    DataTexture,
    DoubleSide,
    Float32BufferAttribute,
    FrontSide,
    Group,
    LinearFilter,
    Material,
    Mesh,
    MeshPhysicalMaterial,
    Object3D,
    Points,
    PointsMaterial,
    RepeatWrapping,
    RGBAFormat,
    ShaderMaterial,
    Texture,
    UnsignedByteType,
    Vector2,
    Vector3,
} from "three";
import { FolderApi } from "tweakpane";
import { GLTF } from "three/examples/jsm/loaders/GLTFLoader";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils";

import {
    addConfigDebugToggle,
    addConfigDescriptionList,
    addConfigEnableBinding,
    addConfigResetButton,
    addLabeledSectionBlade,
    addTweakpaneCanonicalFolderToggle,
    syncConfigDebugToggles,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import options from "../../options";
import AssetLoader_sf from "../../AssetLoader_sf";
import { normalizeChSize } from "../../config";
import { CreatureProfile } from "../Creatures/CreatureProfile";
import { CreatureProfiles } from "../Creatures/CreatureProfiles";
import {
    resolveIslandSurfaceContext,
    type IslandSurfaceContext,
    type IslandSurfaceInput,
} from "../IslandField/IslandFieldSurfaceContext";
import TreeObject from "../Three/Three";
import {
    createWorldVisualLabConfig,
    normalizeWorldVisualLabConfig,
    WorldVisualLabConfig,
} from "./WorldVisualLabConfig";
import { TreeCalibrationLab } from "./TreeCalibrationLab";
import { TreeChunkLodRenderer, TreeLodBand } from "./TreeChunkLodRenderer";
import { TreeGroundAuthoredLayout } from "./TreeGroundAuthoredLayout";
import { TreeAuthoredSchematicSource } from "./TreeAuthoredSchematicSource";
import { IslandTreeRenderer } from "./IslandTreeRenderer";
import { TreeAssetRegistry } from "./TreeAssetRegistry";
import { addSeedThreeResourceCatalogView } from "./SeedThreeTrees/SeedThreeResourceCatalogView";
import {
    getTreeSpeciesCatalogItem,
    getTreeSpeciesIndex,
    getTreeSpeciesOptions,
    isTreeSpeciesAvailable,
    TREE_SPECIES_CATALOG,
} from "./TreeSpeciesCatalog";
import {
    WORLD_VISUAL_LAB_CLOUD_INFO,
    WORLD_VISUAL_LAB_CALIBRATION_INFO,
    WORLD_VISUAL_LAB_DUST_INFO,
    WORLD_VISUAL_LAB_JELLYFISH_INFO,
    WORLD_VISUAL_LAB_LEGACY_EFFECTS_INFO,
    WORLD_VISUAL_LAB_PLACEMENT_INFO,
    WORLD_VISUAL_LAB_REFERENCE_INFO,
    WORLD_VISUAL_LAB_ROOT_INFO,
    WORLD_VISUAL_LAB_SELECTED_TREE_INFO,
    WORLD_VISUAL_LAB_SPACE_INFO,
    WORLD_VISUAL_LAB_TREE_INFO,
    WORLD_VISUAL_LAB_TREE_POPULATION_INFO,
    WORLD_VISUAL_LAB_TREE_SPECIAL_INFO,
    WORLD_VISUAL_LAB_TREE_ISLAND_INFO,
    WORLD_VISUAL_LAB_TREE_ISLAND_MONITORS,
    WORLD_VISUAL_LAB_TREE_SOURCE_INFO,
    WORLD_VISUAL_LAB_TREE_VERTICAL_LOD_INFO,
    WORLD_VISUAL_LAB_DEBUG_LEGEND,
    WORLD_VISUAL_LAB_TREE_DENSITY_DEBUG_LEGEND,
    WORLD_VISUAL_LAB_TREE_DENSITY_INFO,
    WORLD_VISUAL_LAB_TREE_FADE_INFO,
    WORLD_VISUAL_LAB_TREE_GROUND_MASK_INFO,
    WORLD_VISUAL_LAB_TREE_LOD_DEBUG_LEGEND,
    WORLD_VISUAL_LAB_TREE_VERTICAL_LOD_DEBUG_LEGEND,
    WORLD_VISUAL_LAB_TREE_CHUNK_INFO,
    WORLD_VISUAL_LAB_TREE_REPRESENTATION_INFO,
    WORLD_VISUAL_LAB_TREE_GUI,
} from "./WorldVisualLabGuiMeta";
import { WORLD_VISUAL_LAB_DEBUG_COLORS } from "./WorldVisualLabDebugColors";
import {
    chunkOuterWindowToRadius,
    chunkRadiusToOuterWindow,
} from "../WorldField/ChunkWindowGui";
import { ChunkLayerControl } from "../WorldField/ChunkLayerControl";
import {
    createChunkTraceEffectiveField,
    createChunkTraceFocusCellField,
} from "../WorldField/ChunkTraceDebugFields";
import { createChunkTraceHeroProbeField } from "../WorldField/ChunkTraceHeroProbe";
import { createSurfaceVerticalLodSection } from "../WorldField/SurfaceVerticalLodGui";
import { ProductionFocus, type ProductionFocusSnapshot } from "../WorldField/ProductionFocus";
import { TreeWorldLayerAdapter } from "./TreeWorldLayerAdapter";
import {
    TREES_STATIC_WORLD_CONTEXT,
    resolveTreesWorldContext,
    type TreesChunkWindowState,
    type TreesWorldContext,
    type TreesWorldInput,
} from "./TreesWorldContext";
import {
    resolveTreesWindContext,
    type TreesWindContext,
    type TreesWindInput,
} from "./TreesWindContext";
import { TreeChunkRepresentationAdapter } from "./TreeChunkRepresentation";

const CONFIG_KEY = "world_visual_lab_config";

function hash01(index: number, salt: number) {
    const x = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453123;
    return x - Math.floor(x);
}

function softNoise2(x: number, z: number) {
    const a = Math.sin(x * 0.071 + z * 0.043);
    const b = Math.sin(x * 0.151 - z * 0.097 + 1.7) * 0.5;
    const c = Math.cos(x * 0.031 + z * 0.179 + 4.1) * 0.25;
    return (a + b + c) / 1.75;
}

function smoothstep(edge0: number, edge1: number, x: number) {
    const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(0.00001, edge1 - edge0)));
    return t * t * (3 - 2 * t);
}

type JellyfishInstance = {
    root: Object3D;
    mixer: AnimationMixer | null;
    baseX: number;
    baseZ: number;
    heightOffset: number;
    bottomOffset: number;
    baseScale: number;
    seed: number;
};

type JellyfishModel = {
    name: string;
    profile: CreatureProfile;
    gltf: GLTF;
};

type VisualLayerWindow = {
    innerWidth: number;
    outerWidth: number;
    fadeWidth: number;
};

export type WorldVisualLabTreeGuiTarget = {
    readonly ancestors: readonly FolderApi[];
    readonly target: { readonly element: HTMLElement };
};

export type WorldVisualLabTreeFolderGuiTarget = {
    readonly ancestors: readonly FolderApi[];
    readonly target: FolderApi;
};

export type WorldVisualLabTreeGuiTargets = Readonly<{
    enabled: WorldVisualLabTreeGuiTarget;
    count: WorldVisualLabTreeGuiTarget;
    scale: WorldVisualLabTreeGuiTarget;
    density: WorldVisualLabTreeGuiTarget;
    lod: WorldVisualLabTreeGuiTarget | null;
    groundMask: WorldVisualLabTreeGuiTarget;
    islandSurface: WorldVisualLabTreeFolderGuiTarget;
}>;

export class WorldVisualLab extends Group {
    static guiFolder: FolderApi | null = null;
    private static _softPointTexture: Texture | null = null;
    private static _cloudNoiseTexture: Texture | null = null;
    private static _cloudDitherTexture: Texture | null = null;

    readonly world: TreesWorldContext;
    config: WorldVisualLabConfig;

    private _cloudPoints: Points | null = null;
    private _cloudSurface: Mesh | null = null;
    private _dustPoints: Points | null = null;
    private readonly _jellyfishRoot = new Group();
    private _jellyfish: JellyfishInstance[] = [];
    private readonly _treeGroundLayout = new TreeGroundAuthoredLayout();
    private readonly _treeChunkLod = new TreeChunkLodRenderer(this._treeGroundLayout);
    // Canonical residency-адрес наземных деревьев. Если Sun-FlayApp передаёт свой
    // единый ProductionFocus (integration hook), он имеет приоритет; иначе строим
    // идентичный snapshot из heroPos и того же WorldField — тоже без камеры.
    private readonly _treeProductionFocus = new ProductionFocus();
    private readonly _treeProductionFocusVelocity = new Vector3();
    private readonly _islandTrees = new IslandTreeRenderer();
    private readonly _treeWorldLayers = new TreeWorldLayerAdapter();
    /** Read-only ground/island providers; registry ownership stays in scene integration. */
    readonly worldLayerSnapshotProviders = this._treeWorldLayers.providers;
    /** Neutral owner capability; Map registration remains an integration decision. */
    readonly authoredSchematicSource: TreeAuthoredSchematicSource;
    readonly chunkRepresentationProvider: TreeChunkRepresentationAdapter;
    private readonly _treeAssets = new TreeAssetRegistry();
    private readonly _treeCalibrationLab: TreeCalibrationLab;
    private readonly _preparedTreeModels = new Set<string>();
    private _boundsHelper: Box3Helper | null = null;
    private _legacyEffectsGuiFolder: FolderApi | null = null;
    private _treeGuiFolder: FolderApi | null = null;
    private _treeChunkGuiFolder: FolderApi | null = null;
    private _treeChunkLayerControl: ChunkLayerControl | null = null;
    private _cloudLayoutKey = "";
    private _dustLayoutKey = "";
    private _jellyfishLayoutKey = "";
    private _treeLodApplyTimer: ReturnType<typeof setTimeout> | null = null;
    private _islandTreeApplyTimer: ReturnType<typeof setTimeout> | null = null;
    private _appliedIslandTreeConfig!: WorldVisualLabConfig["trees"]["island_surface"];
    private readonly _jellyfishLoadRequested = new Set<string>();
    private readonly _treeLoadRequested = new Set<string>();
    private _treeProviderKey = "";
    private _seedThreeCatalogView: { refresh(): void; dispose(): void } | null = null;
    private _treeGuiTargets: WorldVisualLabTreeGuiTargets | null = null;
    private readonly _configListeners = new Set<() => void>();
    private readonly _tmpFlow = new Vector3();
    private readonly _tmpPos = new Vector3();
    private readonly _tmpHeroLocal = new Vector3();
    private readonly _treeWindPosition = new Vector3();
    private readonly _treeLayerOrigin = new Vector3();
    private readonly _treeLayerOffset = new Vector3();
    private readonly _treeLayerFocus = new Vector3();
    private readonly _treeFocusView = { focusCellX: 0, focusCellZ: 0, heroDriven: false };
    private readonly _treeIslandOrigin = new Vector3();
    private readonly _treeIslandOffset = new Vector3();
    private readonly _treeWindVelocity = new Vector3();
    private readonly _worldAnchor = new Vector3();
    private readonly _treeWindowState: TreesChunkWindowState = {
        chunkSize: 5,
        windowSize: 1,
        centerChunkX: 0,
        centerChunkZ: 0,
        centerFieldX: 0,
        centerFieldZ: 0,
    };
    private readonly _tmpAway = new Vector3();
    private readonly _tmpColorA = new Vector3();
    private readonly _tmpColorB = new Vector3();
    private readonly _tmpColorC = new Vector3();
    private readonly _tmpColorHot = new Vector3();
    private readonly _prevHeroPos = new Vector3();
    private readonly _heroVelocity = new Vector3();
    private _hasPrevHeroPos = false;
    private readonly _treeCalibrationEditor = {
        enabled: true,
        calibrated: false,
        target_height_m: 1,
        individual_scale: 1,
        generation_scale_min: 0.9,
        generation_scale_max: 1.1,
        root_offset_m: 0,
        native_height_m: 0,
        result_height_m: 0,
        runtime_scale: 0,
    };
    private readonly _treeCalibrationRuntime = {
        status: "disabled",
        loaded: 0,
    };

    constructor(world: TreesWorldInput = TREES_STATIC_WORLD_CONTEXT) {
        super();
        this.name = "WorldVisualLab";
        this.world = resolveTreesWorldContext(world);
        this.config = normalizeWorldVisualLabConfig(options.Read(CONFIG_KEY, createWorldVisualLabConfig(), true));
        this.authoredSchematicSource = new TreeAuthoredSchematicSource({
            layout: this._treeGroundLayout,
            world: this.world.authored,
            getConfig: () => this.config.trees,
            getSpeciesIds: () => this._resolveTreeSpeciesIds(),
        });
        this.chunkRepresentationProvider = new TreeChunkRepresentationAdapter({
            isEnabled: () => this.config.trees.enabled,
            isChunkLodEnabled: () => this.config.trees.chunk_lod_enabled,
            getTreeBudget: () => this.config.trees.count,
            isLegacyFarProxyEnabled: () => this.config.trees.far_proxy_enabled,
            getRetainedRecordCount: () => this._treeWorldLayers.ground
                .getWorldLayerSnapshot().counts.retainedRecords,
            getRetainedInstanceCount: () => this._treeChunkLod.runtime.instances,
            getWaitingAssetInstanceCount: () => this._treeChunkLod.runtime.waiting_assets,
            getGltfCloneCount: () => this._treeChunkLod.runtime.full_models,
            getVisibleLegacyProxyInstanceCount: () => this._treeChunkLod.runtime.proxies,
            getVerticalDetailWeight: () => this._treeChunkLod.runtime.vertical_detail,
            getTopologyRevision: () => this._treeChunkLod.getTopologyRevision(),
            getAuthoredSchematicSnapshot: () => (
                this.authoredSchematicSource.getWorldAuthoredSchematicSnapshot()
            ),
        });
        this._appliedIslandTreeConfig = { ...this.config.trees.island_surface };
        this._treeCalibrationLab = new TreeCalibrationLab(this.world, this.config.trees, this._treeAssets);
        this._syncTreeCalibrationEditor();
        this.visible = this._isRuntimeVisible();
        this._jellyfishRoot.name = "world_visual_lab_jellyfish";
        this.add(this._treeChunkLod);
        this.add(this._islandTrees);
        this.add(this._jellyfishRoot);
        this.add(this._treeCalibrationLab);
    }

    saveConfig() {
        this._normalizeConfigInPlace();
        options.Set(CONFIG_KEY, this.config);
        this._configListeners.forEach((listener) => listener());
    }

    subscribeConfig(listener: () => void) {
        this._configListeners.add(listener);
        return () => this._configListeners.delete(listener);
    }

    applyRuntimePresetConfig(changedPaths: string[]) {
        const applyAll = changedPaths.length === 0;
        const touches = (...prefixes: string[]) => applyAll || changedPaths.some((path) => (
            prefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}.`))
        ));

        if (this._treeLodApplyTimer !== null) {
            clearTimeout(this._treeLodApplyTimer);
            this._treeLodApplyTimer = null;
        }
        if (this._islandTreeApplyTimer !== null) {
            clearTimeout(this._islandTreeApplyTimer);
            this._islandTreeApplyTimer = null;
        }

        this._normalizeConfigInPlace();
        if (touches("trees.island_surface")) {
            Object.assign(this._appliedIslandTreeConfig, this.config.trees.island_surface);
        }
        if (touches("trees.providers")) {
            this._treeProviderKey = "";
            this._syncTreeAssetProviders();
        }
        if (touches("trees.calibration", "trees.species")) {
            this._syncTreeCalibrationEditor();
            this._treeCalibrationLab.markDirty();
        }
        if (touches("trees")) this._markLayoutDirty();

        this.visible = this._isRuntimeVisible();
        this._releaseDisabledLayers();
        this._syncVisible();
    }

    applyQuickTreePatch(patch: Partial<Pick<WorldVisualLabConfig["trees"],
        "enabled" | "count" | "ch_size" | "fade_ch_size" | "spread" | "scale"
        | "near_chunks" | "mid_chunks" | "far_chunks" | "preload_chunks" | "clear_radius_ch"
        | "far_proxy_enabled" | "fade_in_s" | "fade_out_s" | "lod_crossfade_s" | "fade_curve"
        | "density_debug" | "lod_map_debug" | "lod_debug" | "ground_mask_mode"
    >>, commit = true) {
        const lodWindowChanged = patch.near_chunks != null
            || patch.mid_chunks != null
            || patch.far_chunks != null
            || patch.preload_chunks != null;
        const layoutChanged = patch.count != null
            || patch.ch_size != null
            || patch.fade_ch_size != null
            || patch.spread != null
            || lodWindowChanged
            || patch.clear_radius_ch != null
            || patch.far_proxy_enabled != null
            || patch.ground_mask_mode != null
            || patch.enabled != null;
        Object.assign(this.config.trees, patch);
        if (commit) this.saveConfig();
        if (commit && lodWindowChanged) this._fitWorldWindowToTreeLod();
        this.visible = this._isRuntimeVisible();
        if (layoutChanged) this._markLayoutDirty();
        this._releaseDisabledLayers();
        this._syncVisible();
        if (commit) (WorldVisualLab.guiFolder as any)?.refresh?.();
        syncConfigDebugToggles();
    }

    applyIslandTreePatch(
        patch: Partial<WorldVisualLabConfig["trees"]["island_surface"]>,
        commit = true,
    ) {
        if (commit && this._islandTreeApplyTimer !== null) {
            clearTimeout(this._islandTreeApplyTimer);
            this._islandTreeApplyTimer = null;
        }
        Object.assign(this.config.trees.island_surface, patch);
        if (commit) {
            this.saveConfig();
            Object.assign(this._appliedIslandTreeConfig, this.config.trees.island_surface);
        }
        this.visible = this._isRuntimeVisible();
        if (!this.config.trees.island_surface.enabled) this._islandTrees.clearRuntime(true);
        if (commit) (WorldVisualLab.guiFolder as any)?.refresh?.();
        syncConfigDebugToggles();
    }

    private _scheduleIslandTreeChange(event?: { last?: boolean }) {
        if (this._islandTreeApplyTimer !== null) {
            clearTimeout(this._islandTreeApplyTimer);
            this._islandTreeApplyTimer = null;
        }
        if (event?.last !== false) {
            this.applyIslandTreePatch({});
            return;
        }
        // Tweakpane keeps the draft visible in the canonical config while the
        // renderer continues using the last applied placement snapshot. Commit
        // normalization/storage and one retained-record rebuild after the drag.
        this._islandTreeApplyTimer = setTimeout(() => {
            this._islandTreeApplyTimer = null;
            this.applyIslandTreePatch({});
        }, 220);
    }

    forEachTreeDebugPoint(visitor: (x: number, z: number) => void) {
        if (!this.config.trees.enabled) return;
        this._treeChunkLod.forEachDebugPoint((fieldX, fieldZ) => {
            const point = this.world.fieldToWorldPosition(fieldX, fieldZ, 0, this._tmpPos);
            visitor(point.x, point.z);
        });
    }

    forEachTreeLodDebugPoint(visitor: (fieldX: number, fieldZ: number, band: TreeLodBand, fade: number, ready: boolean) => void) {
        if (!this.config.trees.chunk_lod_enabled) return;
        this._treeChunkLod.forEachDebugPoint(visitor);
    }

    getTreeLodDebugChunks() {
        return this._treeChunkLod.getDebugChunks();
    }

    sampleTreeDensityAtField(fieldX: number, fieldZ: number) {
        const chunkSize = this.world.getChunkWindowState(this._treeWindowState).chunkSize;
        return this._treeChunkLod.sampleDensityAtField(
            fieldX,
            fieldZ,
            chunkSize,
            this.config.trees,
            this.world,
        );
    }

    private _normalizeConfigInPlace() {
        const next = normalizeWorldVisualLabConfig(this.config);
        this.config.enabled = next.enabled;
        this.config.debug = next.debug;
        if (!this.config.space) this.config.space = next.space;
        if (!this.config.clouds) this.config.clouds = next.clouds;
        if (!this.config.dust) this.config.dust = next.dust;
        if (!this.config.jellyfish) this.config.jellyfish = next.jellyfish;
        if (!this.config.trees) this.config.trees = next.trees;
        Object.assign(this.config.space, next.space);
        Object.assign(this.config.clouds, next.clouds);
        Object.assign(this.config.dust, next.dust);
        Object.assign(this.config.jellyfish, next.jellyfish);
        // Keep nested object identities stable because Tweakpane bindings point at
        // these exact objects. Replacing them on every save makes the GUI edit a
        // stale calibration object after the first change.
        const currentSpecies = this.config.trees.species;
        const currentCalibration = this.config.trees.calibration;
        const currentProviders = this.config.trees.providers;
        const currentVerticalLod = this.config.trees.vertical_lod;
        const currentIslandSurface = this.config.trees.island_surface;
        Object.assign(this.config.trees, next.trees, {
            species: currentSpecies,
            calibration: currentCalibration,
            providers: currentProviders,
            vertical_lod: currentVerticalLod,
            island_surface: currentIslandSurface,
        });
        Object.keys(next.trees.species).forEach((id) => {
            if (!currentSpecies[id]) currentSpecies[id] = next.trees.species[id];
            else Object.assign(currentSpecies[id], next.trees.species[id]);
        });
        Object.assign(currentCalibration, next.trees.calibration);
        Object.assign(currentProviders, next.trees.providers);
        Object.assign(currentVerticalLod, next.trees.vertical_lod);
        Object.assign(currentIslandSurface, next.trees.island_surface);
        this._dropLegacyConfigKeys();
    }

    private _dropLegacyConfigKeys() {
        delete (this.config.space as any).width;
        delete (this.config.clouds as any).width;
        delete (this.config.clouds as any).height;
        delete (this.config.clouds as any).height_variation;
        delete (this.config.dust as any).width;
        delete (this.config.dust as any).height;
        delete (this.config.dust as any).height_variation;
        delete (this.config.jellyfish as any).width;
        delete (this.config.jellyfish as any).double_side;
        delete (this.config.jellyfish as any).scale;
        delete (this.config.trees as any).width;
    }

    get treeGuiFolder() {
        return this._treeGuiFolder;
    }

    get treeChunkGuiFolder() {
        return this._treeChunkGuiFolder;
    }

    get treeGuiTargets() {
        return this._treeGuiTargets;
    }

    getTreeChunkRepresentationSnapshot() {
        return this.chunkRepresentationProvider.getTreeChunkRepresentationSnapshot();
    }

    setTreeSchematicHostAvailability(available: boolean, unavailableReason = "") {
        this.chunkRepresentationProvider.setSchematicHostAvailability(available, unavailableReason);
    }

    setTreeChunkHostAvailability(available: boolean, unavailableReason = "") {
        // Compatibility hook for the central coordinator. The canonical local
        // chunk Folder is always usable; only its optional navigation link
        // depends on the central Chunks host.
        void available;
        void unavailableReason;
    }

    private _applyGuiChange(rebuild = false) {
        this.saveConfig();
        this.visible = this._isRuntimeVisible();
        if (rebuild) this._markLayoutDirty();
        this._releaseDisabledLayers();
        this._syncVisible();
        this._treeChunkLayerControl?.refresh();
    }

    private _applyTreeLodNow() {
        this._applyGuiChange(true);
        this._fitWorldWindowToTreeLod();
    }

    private _scheduleTreeLodChange(event?: { last?: boolean }, afterApply?: () => void) {
        if (this._treeLodApplyTimer !== null) clearTimeout(this._treeLodApplyTimer);
        this._treeLodApplyTimer = setTimeout(() => {
            this._treeLodApplyTimer = null;
            this._applyTreeLodNow();
            afterApply?.();
        }, event?.last === false ? 220 : 140);
    }

    getTreeChunkLayerControl() {
        if (this._treeChunkLayerControl) return this._treeChunkLayerControl;
        const trees = this.config.trees;
        const schedule = (event?: { last?: boolean }) => this._scheduleTreeLodChange(event, () => this._treeChunkLayerControl?.refresh());
        const apply = () => this._applyGuiChange();
        this._treeChunkLayerControl = new ChunkLayerControl({
            id: "trees",
            title: "Tree Chunks",
            tabTitle: "Trees",
            accent: WORLD_VISUAL_LAB_TREE_GUI.accent,
            distributionSource: "TreeDensityField · Ground Mask via TreesWorldContext (Off/Replace/Multiply)",
            enabled: {
                id: "enabled", label: "Tree Layer (Слой деревьев)",
                model: trees as unknown as Record<string, any>, key: "enabled", kind: "boolean",
                onChange: () => this._applyGuiChange(true), quick: true,
            },
            info: WORLD_VISUAL_LAB_TREE_CHUNK_INFO,
            statusRows: [
                { label: "Vertical LOD · read-only", getValue: () => String(this._treeChunkLod.runtime.vertical_lod) },
                { label: "Altitude, cells · read-only", getValue: () => Number(this._treeChunkLod.runtime.altitude_cells || 0).toFixed(1) },
            ],
            debug: {
                model: trees as unknown as Record<string, any>, key: "lod_debug",
                tooltip: "Tree chunk traces and retained candidates; models may remain disabled",
                legend: WORLD_VISUAL_LAB_TREE_LOD_DEBUG_LEGEND,
                onChange: apply,
                heightOffset: {
                    id: "debug_height_offset",
                    label: "Trace Height Offset, world (Смещение высоты)",
                    model: trees as unknown as Record<string, any>,
                    key: "lod_debug_height_offset",
                    min: -20,
                    max: 20,
                    step: 0.05,
                    onChange: apply,
                },
                heroProbe: createChunkTraceHeroProbeField({
                    model: trees as unknown as Record<string, any>,
                    key: "lod_debug_hero_probe",
                    onChange: apply,
                }),
                focusCell: createChunkTraceFocusCellField({
                    model: trees as unknown as Record<string, any>,
                    key: "lod_debug_show_focus_cell",
                    onChange: apply,
                }),
                effective: createChunkTraceEffectiveField({
                    model: trees as unknown as Record<string, any>,
                    key: "lod_debug_effective_zones",
                    onChange: apply,
                }),
            },
            reset: {
                target: trees as unknown as Record<string, any>,
                getDefaults: () => {
                    const defaults = createWorldVisualLabConfig().trees;
                    return {
                        near_chunks: defaults.near_chunks,
                        mid_chunks: defaults.mid_chunks,
                        far_chunks: defaults.far_chunks,
                        preload_chunks: defaults.preload_chunks,
                        clear_radius_ch: defaults.clear_radius_ch,
                        far_proxy_enabled: defaults.far_proxy_enabled,
                        fade_curve: defaults.fade_curve,
                        fade_in_s: defaults.fade_in_s,
                        fade_out_s: defaults.fade_out_s,
                        lod_crossfade_s: defaults.lod_crossfade_s,
                        fade_band_ch: defaults.fade_band_ch,
                        vertical_lod: { ...defaults.vertical_lod },
                        lod_debug: defaults.lod_debug,
                        lod_debug_height_offset: defaults.lod_debug_height_offset,
                        lod_debug_hero_probe: defaults.lod_debug_hero_probe,
                        lod_debug_show_focus_cell: defaults.lod_debug_show_focus_cell,
                        lod_debug_effective_zones: defaults.lod_debug_effective_zones,
                        count: defaults.count,
                    };
                },
                tooltip: "Reset Tree chunks and transitions (Сбросить чанки деревьев)",
                onReset: () => this._applyTreeLodNow(),
            },
            bands: [
                { band: "near", title: "Near (Ближняя)", min: 1, max: 81, getOuterWindow: () => chunkRadiusToOuterWindow(trees.near_chunks), setOuterWindow: value => { trees.near_chunks = chunkOuterWindowToRadius(value); }, onChange: schedule },
                { band: "mid", title: "Mid (Средняя)", min: 1, max: 81, getOuterWindow: () => chunkRadiusToOuterWindow(trees.mid_chunks), setOuterWindow: value => { trees.mid_chunks = chunkOuterWindowToRadius(value); }, onChange: schedule },
                { band: "far", title: "Far (Дальняя)", min: 3, max: 81, getOuterWindow: () => chunkRadiusToOuterWindow(trees.far_chunks), setOuterWindow: value => { trees.far_chunks = chunkOuterWindowToRadius(value); }, onChange: schedule },
            ],
            advancedBands: [
                { band: "preload", title: "Preload (Предзагрузка)", min: 1, max: 97, getInnerWindow: () => chunkRadiusToOuterWindow(trees.far_chunks), getOuterWindow: () => chunkRadiusToOuterWindow(trees.far_chunks + trees.preload_chunks), setOuterWindow: value => { trees.preload_chunks = Math.max(0, chunkOuterWindowToRadius(value) - trees.far_chunks); }, onChange: schedule },
            ],
            representation: {
                getSnapshot: () => this.chunkRepresentationProvider.getChunkRepresentationSnapshot(),
                info: WORLD_VISUAL_LAB_TREE_REPRESENTATION_INFO,
            },
            sections: [
                // Каноническая секция Vertical LOD строится общим helper-ом: header
                // [⏻][legend][D][↺][ⓘ], единый SurfaceVerticalLodConfig, один
                // apply/save. Owner-owned дочерний Vertical `D` = trees.vertical_lod_debug
                // (родитель — root Chunks `D`). Smoothing честно disabled: деревья
                // переключают asset tier дискретно и непрерывный detail-вес не применяют.
                createSurfaceVerticalLodSection({
                    config: trees.vertical_lod,
                    debug: {
                        model: trees as unknown as Record<string, any>,
                        key: "vertical_lod_debug",
                        tooltip: "Surface XY/ZY sections and tier policy bounds (вертикальные пороги)",
                        legend: WORLD_VISUAL_LAB_TREE_VERTICAL_LOD_DEBUG_LEGEND,
                        onChange: apply,
                    },
                    info: WORLD_VISUAL_LAB_TREE_VERTICAL_LOD_INFO,
                    getDefaults: () => ({ ...createWorldVisualLabConfig().trees.vertical_lod }),
                    onChange: apply,
                    onReset: apply,
                    resetTooltip: "Reset Tree vertical LOD",
                    smoothing: {
                        applied: false,
                        unavailableReason: "Деревья переключают asset tier дискретно; непрерывный detail-вес (smoothing_s) не применяется",
                    },
                    quickEnable: true,
                }),
                {
                    id: "population", title: "Quality (Качество)",
                    info: WORLD_VISUAL_LAB_TREE_POPULATION_INFO,
                    reset: {
                        target: trees as unknown as Record<string, any>,
                        getDefaults: () => ({ count: createWorldVisualLabConfig().trees.count }),
                        onReset: () => this._applyTreeLodNow(),
                        tooltip: "Reset Tree population budget",
                    },
                    fields: [
                        { id: "count", label: "Tree Budget", model: trees as unknown as Record<string, any>, key: "count", min: 0, max: 1000, step: 1, onChange: schedule, quick: true },
                    ],
                },
                {
                    id: "transition", title: "Edge Transition (Переход края)", foldable: true,
                    info: WORLD_VISUAL_LAB_TREE_FADE_INFO,
                    reset: {
                        target: trees as unknown as Record<string, any>,
                        getDefaults: () => {
                            const defaults = createWorldVisualLabConfig().trees;
                            return {
                                fade_curve: defaults.fade_curve,
                                fade_in_s: defaults.fade_in_s,
                                fade_out_s: defaults.fade_out_s,
                                lod_crossfade_s: defaults.lod_crossfade_s,
                                fade_band_ch: defaults.fade_band_ch,
                            };
                        },
                        onReset: apply,
                        tooltip: "Reset Tree edge transition",
                    },
                    fields: [
                        { id: "fade_curve", label: "Fade Curve", model: trees as unknown as Record<string, any>, key: "fade_curve", kind: "select", options: { Linear: "linear", Smoothstep: "smoothstep", Smootherstep: "smootherstep" }, onChange: apply },
                        { id: "fade_band", label: "Edge Band, chunks", model: trees as unknown as Record<string, any>, key: "fade_band_ch", min: 0, max: 8, step: 0.25, onChange: apply, quick: true },
                        { id: "fade_in", label: "Asset Reveal, sec", model: trees as unknown as Record<string, any>, key: "fade_in_s", min: 0.05, max: 10, step: 0.05, onChange: apply, quick: true },
                        { id: "fade_out", label: "Release Grace, sec", model: trees as unknown as Record<string, any>, key: "fade_out_s", min: 0.05, max: 10, step: 0.05, onChange: apply, quick: true },
                        { id: "lod_crossfade", label: "LOD Blend, sec", model: trees as unknown as Record<string, any>, key: "lod_crossfade_s", min: 0.05, max: 10, step: 0.05, onChange: apply },
                    ],
                },
                {
                    id: "legacy", title: "Special Cases (Особые случаи)", advanced: true,
                    info: WORLD_VISUAL_LAB_TREE_SPECIAL_INFO,
                    reset: {
                        target: trees as unknown as Record<string, any>,
                        getDefaults: () => {
                            const defaults = createWorldVisualLabConfig().trees;
                            return {
                                clear_radius_ch: defaults.clear_radius_ch,
                                far_proxy_enabled: defaults.far_proxy_enabled,
                            };
                        },
                        onReset: () => this._applyTreeLodNow(),
                        tooltip: "Reset Tree special cases",
                    },
                    fields: [
                        { id: "center_exclusion", label: "Center Exclusion, ch (Пустой центр)", model: trees as unknown as Record<string, any>, key: "clear_radius_ch", min: 0, max: 8, step: 0.05, onChange: schedule },
                        { id: "legacy_proxy", label: "Legacy Far Proxy (Старый proxy)", model: trees as unknown as Record<string, any>, key: "far_proxy_enabled", kind: "boolean", onChange: () => this._applyGuiChange(true) },
                    ],
                },
            ],
        });
        return this._treeChunkLayerControl;
    }

    addTreeChunkLayoutGui(
        folder: FolderApi,
        registerLocal = false,
    ) {
        if (registerLocal) this._treeChunkGuiFolder = folder;
        this.getTreeChunkLayerControl().mount(folder);
        return folder;
    }

    initGUI(
        parentFolder: FolderApi = options.gui as unknown as FolderApi,
        ancestors: FolderApi[] = [],
        treeParentFolder: FolderApi | null = null,
        treeAncestors: FolderApi[] = [],
        layout: { treeTitle?: string; lodRecordsMapConnected?: boolean } = {},
    ) {
        if (WorldVisualLab.guiFolder) return WorldVisualLab.guiFolder;

        this._treeGuiTargets = null;
        const folder = WorldVisualLab.guiFolder = parentFolder.addFolder({
            title: "Experimental Layers",
            expanded: false,
        });
        const onChange = (rebuild = false) => this._applyGuiChange(rebuild);

        const enabledBinding = folder.addInput(this.config, "enabled", { label: "enable" }).on("change", () => onChange());
        addConfigEnableBinding({
            folder,
            model: this.config as unknown as Record<string, any>,
            key: "enabled",
            onChange: () => onChange(),
            tooltip: "Включает все экспериментальные визуальные слои World Visual Lab",
            sourceBinding: enabledBinding,
        });
        folder.addInput(this.config, "debug", { label: "debug" }).on("change", () => onChange());
        addConfigDescriptionList({ folder, expanded: false, items: WORLD_VISUAL_LAB_ROOT_INFO });
        addConfigDebugToggle({
            folder,
            model: this.config as unknown as Record<string, any>,
            key: "debug",
            title: "D",
            tooltip: "Показать общую world-space границу активных experimental layers",
            legend: WORLD_VISUAL_LAB_DEBUG_LEGEND,
            onChange: () => onChange(),
        });
        addConfigResetButton({
            folder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => createWorldVisualLabConfig() as unknown as Record<string, any>,
            tooltip: "Сбросить все настройки Experimental Layers",
            onReset: () => onChange(true),
        });

        const spaceFolder = folder.addFolder({ title: "World Flow", expanded: false });
        spaceFolder.addInput(this.config.space, "follow_flow", { label: "follow_flow" }).on("change", () => onChange());
        addConfigDescriptionList({ folder: spaceFolder, expanded: false, items: WORLD_VISUAL_LAB_SPACE_INFO });
        addConfigResetButton({
            folder: spaceFolder,
            target: this.config.space as unknown as Record<string, any>,
            getDefaults: () => createWorldVisualLabConfig().space as unknown as Record<string, any>,
            tooltip: "Сбросить связь experimental layers с World Flow",
            onReset: () => onChange(),
        });

        // Legacy visual lab: активный игровой слой неба — Cloud field Screen pass.
        const cloudFolder = folder.addFolder({ title: "Cloud Anchors (Legacy)", expanded: false });
        const cloudEnabledBinding = cloudFolder.addInput(this.config.clouds, "enabled", { label: "enable" }).on("change", () => onChange(true));
        addConfigEnableBinding({
            folder: cloudFolder,
            model: this.config.clouds as unknown as Record<string, any>,
            key: "enabled",
            onChange: () => onChange(true),
            tooltip: "Включает сохранённый legacy-слой облачных anchors",
            sourceBinding: cloudEnabledBinding,
        });
        cloudFolder.addInput(this.config.clouds, "surface_enabled", { label: "surface" }).on("change", () => onChange(true));
        cloudFolder.addInput(this.config.clouds, "ch_size", { label: "inner_ch", min: 1, max: 31, step: 2 }).on("change", () => onChange(true));
        cloudFolder.addInput(this.config.clouds, "fade_ch_size", { label: "fade_ch", min: 0, max: 31, step: 1 }).on("change", () => onChange(true));
        cloudFolder.addInput(this.config.clouds, "count", { min: 1, max: 5000, step: 1 }).on("change", () => onChange(true));
        cloudFolder.addInput(this.config.clouds, "surface_resolution", { label: "surface_res", min: 2, max: 160, step: 1 }).on("change", () => onChange(true));
        cloudFolder.addInput(this.config.clouds, "min_height", { label: "min_h", min: 0, max: 300, step: 0.1 }).on("change", () => onChange(true));
        cloudFolder.addInput(this.config.clouds, "max_height", { label: "max_h", min: 0, max: 300, step: 0.1 }).on("change", () => onChange(true));
        cloudFolder.addInput(this.config.clouds, "spread", { label: "compact", min: 0.05, max: 1, step: 0.01 }).on("change", () => onChange(true));
        cloudFolder.addInput(this.config.clouds, "size", { min: 0.01, max: 100, step: 0.01 }).on("change", () => onChange());
        cloudFolder.addInput(this.config.clouds, "opacity", { min: 0, max: 1, step: 0.01 }).on("change", () => onChange());
        cloudFolder.addInput(this.config.clouds, "surface_opacity", { label: "surf_op", min: 0, max: 1, step: 0.01 }).on("change", () => onChange());
        cloudFolder.addInput(this.config.clouds, "noise_scale", { label: "noise_s", min: 1, max: 500, step: 0.1 }).on("change", () => onChange());
        cloudFolder.addInput(this.config.clouds, "speed", { min: 0, max: 3, step: 0.001 }).on("change", () => onChange());
        cloudFolder.addInput(this.config.clouds, "cover", { min: 0, max: 1, step: 0.001 }).on("change", () => onChange());
        cloudFolder.addInput(this.config.clouds, "softness", { label: "soft", min: 0.001, max: 1, step: 0.001 }).on("change", () => onChange());
        cloudFolder.addInput(this.config.clouds, "detail", { min: 0, max: 2, step: 0.001 }).on("change", () => onChange());
        cloudFolder.addInput(this.config.clouds, "warp", { min: 0, max: 5, step: 0.001 }).on("change", () => onChange());
        cloudFolder.addInput(this.config.clouds, "volume_steps", { label: "steps", min: 1, max: 7, step: 1 }).on("change", () => onChange());
        cloudFolder.addInput(this.config.clouds, "light", { min: 0, max: 3, step: 0.01 }).on("change", () => onChange());
        cloudFolder.addInput(this.config.clouds, "shadow", { min: 0, max: 2, step: 0.01 }).on("change", () => onChange());
        cloudFolder.addInput(this.config.clouds, "edge_softness", { label: "edge", min: 0.001, max: 1, step: 0.001 }).on("change", () => onChange());
        addConfigDescriptionList({ folder: cloudFolder, expanded: false, items: WORLD_VISUAL_LAB_CLOUD_INFO });
        addConfigResetButton({
            folder: cloudFolder,
            target: this.config.clouds as unknown as Record<string, any>,
            getDefaults: () => createWorldVisualLabConfig().clouds as unknown as Record<string, any>,
            tooltip: "Сбросить настройки legacy Cloud Anchors",
            onReset: () => onChange(true),
        });

        const dustFolder = folder.addFolder({ title: "Floating Dust", expanded: false });
        const dustEnabledBinding = dustFolder.addInput(this.config.dust, "enabled", { label: "enable" }).on("change", () => onChange(true));
        addConfigEnableBinding({
            folder: dustFolder,
            model: this.config.dust as unknown as Record<string, any>,
            key: "enabled",
            onChange: () => onChange(true),
            tooltip: "Создаёт или освобождает слой парящей пыли",
            sourceBinding: dustEnabledBinding,
        });
        dustFolder.addInput(this.config.dust, "ch_size", { label: "inner_ch", min: 1, max: 31, step: 2 }).on("change", () => onChange(true));
        dustFolder.addInput(this.config.dust, "fade_ch_size", { label: "fade_ch", min: 0, max: 31, step: 1 }).on("change", () => onChange(true));
        dustFolder.addInput(this.config.dust, "count", { min: 1, max: 20000, step: 1 }).on("change", () => onChange(true));
        dustFolder.addInput(this.config.dust, "min_height", { label: "min_h", min: 0, max: 300, step: 0.1 }).on("change", () => onChange(true));
        dustFolder.addInput(this.config.dust, "max_height", { label: "max_h", min: 0, max: 300, step: 0.1 }).on("change", () => onChange(true));
        dustFolder.addInput(this.config.dust, "spread", { label: "compact", min: 0.05, max: 1, step: 0.01 }).on("change", () => onChange(true));
        dustFolder.addInput(this.config.dust, "size", { min: 0.01, max: 20, step: 0.01 }).on("change", () => onChange());
        dustFolder.addInput(this.config.dust, "opacity", { min: 0, max: 1, step: 0.01 }).on("change", () => onChange());
        dustFolder.addInput(this.config.dust, "drift", { min: 0, max: 5, step: 0.01 }).on("change", () => onChange());
        dustFolder.addInput(this.config.dust, "react_radius", { label: "react_r", min: 0, max: 200, step: 0.1 }).on("change", () => onChange());
        dustFolder.addInput(this.config.dust, "react_strength", { label: "react", min: 0, max: 10, step: 0.01 }).on("change", () => onChange());
        dustFolder.addInput(this.config.dust, "burst_strength", { label: "burst", min: 0, max: 10, step: 0.01 }).on("change", () => onChange());
        dustFolder.addInput(this.config.dust, "rise", { min: 0, max: 10, step: 0.01 }).on("change", () => onChange());
        dustFolder.addInput(this.config.dust, "color_mix", { label: "color", min: 0, max: 1, step: 0.01 }).on("change", () => onChange());
        dustFolder.addInput(this.config.dust, "near_light", { label: "near_l", min: 0, max: 3, step: 0.01 }).on("change", () => onChange());
        dustFolder.addInput(this.config.dust, "near_size", { label: "near_sz", min: 0, max: 10, step: 0.01 }).on("change", () => onChange());
        dustFolder.addInput(this.config.dust, "ion_size", { label: "ion_sz", min: 0, max: 10, step: 0.01 }).on("change", () => onChange());
        addConfigDescriptionList({ folder: dustFolder, expanded: false, items: WORLD_VISUAL_LAB_DUST_INFO });
        addConfigResetButton({
            folder: dustFolder,
            target: this.config.dust as unknown as Record<string, any>,
            getDefaults: () => createWorldVisualLabConfig().dust as unknown as Record<string, any>,
            tooltip: "Сбросить настройки Floating Dust",
            onReset: () => onChange(true),
        });

        const jellyfishFolder = folder.addFolder({ title: "Jellyfish", expanded: false });
        const jellyfishEnabledBinding = jellyfishFolder.addInput(this.config.jellyfish, "enabled", { label: "enable" }).on("change", () => onChange(true));
        addConfigEnableBinding({
            folder: jellyfishFolder,
            model: this.config.jellyfish as unknown as Record<string, any>,
            key: "enabled",
            onChange: () => onChange(true),
            tooltip: "Создаёт или освобождает экспериментальный слой медуз",
            sourceBinding: jellyfishEnabledBinding,
        });
        jellyfishFolder.addInput(this.config.jellyfish, "purple", { label: "purple" }).on("change", () => onChange(true));
        jellyfishFolder.addInput(this.config.jellyfish, "moon", { label: "moon" }).on("change", () => onChange(true));
        jellyfishFolder.addInput(this.config.jellyfish, "count", { min: 0, max: 64, step: 1 }).on("change", () => onChange(true));
        jellyfishFolder.addInput(this.config.jellyfish, "ch_size", { label: "inner_ch", min: 1, max: 31, step: 2 }).on("change", () => onChange(true));
        jellyfishFolder.addInput(this.config.jellyfish, "fade_ch_size", { label: "fade_ch", min: 0, max: 31, step: 1 }).on("change", () => onChange(true));
        jellyfishFolder.addInput(this.config.jellyfish, "min_height", { label: "min_h", min: -3, max: 3, step: 0.1 }).on("change", () => onChange(true));
        jellyfishFolder.addInput(this.config.jellyfish, "max_height", { label: "max_h", min: -3, max: 3, step: 0.1 }).on("change", () => onChange(true));
        jellyfishFolder.addInput(this.config.jellyfish, "spread", { label: "compact", min: 0.05, max: 1, step: 0.01 }).on("change", () => onChange(true));
        jellyfishFolder.addInput(this.config.jellyfish, "min_scale", { label: "min_size", min: 0.001, max: 100, step: 0.01 }).on("change", () => onChange(true));
        jellyfishFolder.addInput(this.config.jellyfish, "max_scale", { label: "max_size", min: 0.001, max: 100, step: 0.01 }).on("change", () => onChange(true));
        jellyfishFolder.addInput(this.config.jellyfish, "speed", { min: 0, max: 10, step: 0.01 }).on("change", () => onChange());
        jellyfishFolder.addInput(this.config.jellyfish, "bob", { min: 0, max: 20, step: 0.01 }).on("change", () => onChange());
        jellyfishFolder.addInput(this.config.jellyfish, "flow_follow", { label: "flow", min: 0, max: 5, step: 0.01 }).on("change", () => onChange());
        jellyfishFolder.addInput(this.config.jellyfish, "opacity", { min: 0, max: 1, step: 0.01 }).on("change", () => onChange());
        jellyfishFolder.addInput(this.config.jellyfish, "alpha_test", { label: "alpha", min: 0, max: 1, step: 0.001 }).on("change", () => onChange());
        jellyfishFolder.addInput(this.config.jellyfish, "depth_write", { label: "depth_w" }).on("change", () => onChange());
        jellyfishFolder.addInput(this.config.jellyfish, "physical_glass", { label: "glass" }).on("change", () => onChange(true));
        addConfigDescriptionList({ folder: jellyfishFolder, expanded: false, items: WORLD_VISUAL_LAB_JELLYFISH_INFO });
        addConfigResetButton({
            folder: jellyfishFolder,
            target: this.config.jellyfish as unknown as Record<string, any>,
            getDefaults: () => createWorldVisualLabConfig().jellyfish as unknown as Record<string, any>,
            tooltip: "Сбросить настройки Jellyfish",
            onReset: () => onChange(true),
        });

        const treeHost = treeParentFolder ?? folder;
        const treeFolder = this._treeGuiFolder = treeHost.addFolder({
            title: layout.treeTitle ?? "Trees",
            expanded: false,
        });
        const treeNavigationAncestors = treeParentFolder
            ? [...treeAncestors, treeFolder]
            : [...ancestors, folder, treeFolder];
        const treeEnabledBinding = treeFolder.addInput(this.config.trees, "enabled", { label: "enable" }).on("change", () => onChange(true));
        addConfigEnableBinding({
            folder: treeFolder,
            model: this.config.trees as unknown as Record<string, any>,
            key: "enabled",
            onChange: () => onChange(true),
            tooltip: "Создаёт или освобождает runtime-слой деревьев",
            sourceBinding: treeEnabledBinding,
        });
        const treeChunkFolder = treeFolder.addFolder({
            title: "Chunks · Trees",
            expanded: false,
        });
        this.addTreeChunkLayoutGui(treeChunkFolder, true);
        addTweakpaneCanonicalFolderToggle({
            folder: treeFolder,
            target: treeChunkFolder,
            tooltip: "Показать или скрыть Chunks · Trees",
        });
        addConfigDescriptionList({ folder: treeFolder, expanded: false, items: WORLD_VISUAL_LAB_TREE_INFO });
        addConfigResetButton({
            folder: treeFolder,
            target: this.config.trees as unknown as Record<string, any>,
            getDefaults: () => {
                const defaults = createWorldVisualLabConfig().trees;
                return {
                    enabled: defaults.enabled,
                    density_enabled: defaults.density_enabled,
                    ground_mask_mode: defaults.ground_mask_mode,
                    density_seed: defaults.density_seed,
                    density_scale_ch: defaults.density_scale_ch,
                    density_coverage: defaults.density_coverage,
                    density_softness: defaults.density_softness,
                    density_debug: defaults.density_debug,
                    lod_map_debug: defaults.lod_map_debug,
                    lod_debug: defaults.lod_debug,
                    lod_debug_height_offset: defaults.lod_debug_height_offset,
                    near_chunks: defaults.near_chunks,
                    mid_chunks: defaults.mid_chunks,
                    far_chunks: defaults.far_chunks,
                    preload_chunks: defaults.preload_chunks,
                    clear_radius_ch: defaults.clear_radius_ch,
                    far_proxy_enabled: defaults.far_proxy_enabled,
                    fade_curve: defaults.fade_curve,
                    fade_in_s: defaults.fade_in_s,
                    fade_out_s: defaults.fade_out_s,
                    lod_crossfade_s: defaults.lod_crossfade_s,
                    fade_band_ch: defaults.fade_band_ch,
                    vertical_lod: { ...defaults.vertical_lod },
                    count: defaults.count,
                    scale: defaults.scale,
                    scale_soulmine: defaults.scale_soulmine,
                    scale_seedthree: defaults.scale_seedthree,
                    root_offset: defaults.root_offset,
                    use_species_scale: defaults.use_species_scale,
                    species: defaults.species,
                    calibration: defaults.calibration,
                } as unknown as Record<string, any>;
            },
            tooltip: "Reset Tree visual, distribution and chunk settings",
            onReset: () => {
                this._applyTreeLodNow();
                this._syncTreeCalibrationEditor();
                this._treeCalibrationLab.markDirty();
            },
        });
        const treeCountTarget = this.getTreeChunkLayerControl().getMountedFieldTarget("count", treeChunkFolder);
        const treeScaleBinding = treeFolder.addInput(this.config.trees, "scale", { min: 0, max: 5.0, step: 0.0001 }).on("change", () => onChange());
        treeFolder.addInput(this.config.trees, "scale_soulmine", { label: "scale soulmine", min: 0, max: 5.0, step: 0.0001 }).on("change", () => onChange());
        treeFolder.addInput(this.config.trees, "scale_seedthree", { label: "scale seedthree", min: 0, max: 5.0, step: 0.0001 }).on("change", () => onChange());
        treeFolder.addInput(this.config.trees, "root_offset", { label: "root_y", min: -2, max: 2, step: 0.001 }).on("change", () => onChange());
        treeFolder.addInput(this.config.trees, "use_species_scale", { label: "species scale" }).on("change", () => onChange(true));

        const treeSourcesFolder = treeFolder.addFolder({ title: "Tree Sources & Biome", expanded: true });
        const sourceChanged = () => {
            this._treeProviderKey = "";
            onChange(true);
            this._syncTreeAssetProviders();
            this._treeCalibrationLab.markDirty();
        };
        treeSourcesFolder.addInput(this.config.trees.providers, "soulmine", { label: "Soulmine trees" }).on("change", sourceChanged);
        treeSourcesFolder.addInput(this.config.trees.providers, "seedthree", { label: "SeedThree trees" }).on("change", sourceChanged);
        treeSourcesFolder.addInput(this.config.trees.providers, "biome_link_enabled", { label: "link Morph biome" }).on("change", sourceChanged);
        treeSourcesFolder.addInput(this.config.trees.providers, "biome_filter", {
            label: "biome filter",
            options: {
                "Auto · Morph": "auto",
                All: "all",
                Temperate: "temperate",
                Desert: "desert",
            },
        }).on("change", sourceChanged);
        treeSourcesFolder.addMonitor(this._treeAssets.runtime, "status", { label: "SeedThree", interval: 200 });
        treeSourcesFolder.addMonitor(this._treeAssets.runtime, "loaded", { label: "loaded species", interval: 200 });
        treeSourcesFolder.addMonitor(this._treeAssets.runtime, "pending", { label: "load queue", interval: 200 });
        treeSourcesFolder.addMonitor(this._treeAssets.runtime, "resources", { label: "GPU resources", interval: 200 });
        treeSourcesFolder.addMonitor(this._treeAssets.runtime, "catalog_files", { label: "catalog files", interval: 200 });
        treeSourcesFolder.addMonitor(this._treeAssets.runtime, "catalog_megabytes", { label: "catalog MiB", interval: 200 });
        treeSourcesFolder.addMonitor(this._treeAssets.runtime, "catalog_groups", { label: "catalog groups", interval: 200 });
        treeSourcesFolder.addMonitor(this._treeAssets.runtime, "wind_speed", { label: "WorldWind speed", interval: 100 });
        treeSourcesFolder.addMonitor(this._treeAssets.runtime, "error", { label: "last error", interval: 200 });
        this._seedThreeCatalogView?.dispose();
        this._seedThreeCatalogView = addSeedThreeResourceCatalogView(treeSourcesFolder, this._treeAssets);
        addConfigDescriptionList({ folder: treeSourcesFolder, expanded: false, items: WORLD_VISUAL_LAB_TREE_SOURCE_INFO });
        addConfigResetButton({
            folder: treeSourcesFolder,
            target: this.config.trees.providers as unknown as Record<string, any>,
            getDefaults: () => createWorldVisualLabConfig().trees.providers as unknown as Record<string, any>,
            tooltip: "Reset tree sources and biome link",
            onReset: sourceChanged,
        });

        const islandTreeFolder = treeFolder.addFolder({
            title: "Island Surface (Острова)",
            expanded: false,
        });
        const islandTreeConfig = this.config.trees.island_surface;
        const islandTreeChanged = () => this.applyIslandTreePatch({});
        const islandTreeNumericChanged = (event?: { last?: boolean }) => {
            this._scheduleIslandTreeChange(event);
        };
        addConfigEnableBinding({
            folder: islandTreeFolder,
            model: islandTreeConfig as unknown as Record<string, any>,
            key: "enabled",
            onChange: islandTreeChanged,
            tooltip: "Размещает деревья на верхних поверхностях IslandField",
        });
        islandTreeFolder.addInput(islandTreeConfig, "use_density_map", {
            label: "density map",
        }).on("change", islandTreeChanged);
        islandTreeFolder.addInput(islandTreeConfig, "density_scale", {
            label: "density / cell",
            min: 0,
            max: 8,
            step: 0.01,
        }).on("change", islandTreeNumericChanged);
        islandTreeFolder.addInput(islandTreeConfig, "edge_inset", {
            label: "edge inset",
            min: 0,
            max: 0.45,
            step: 0.01,
        }).on("change", islandTreeNumericChanged);
        islandTreeFolder.addInput(islandTreeConfig, "max_instances", {
            label: "max roots",
            min: 0,
            max: 512,
            step: 1,
        }).on("change", islandTreeNumericChanged);
        addConfigDescriptionList({
            folder: islandTreeFolder,
            expanded: false,
            items: WORLD_VISUAL_LAB_TREE_ISLAND_INFO,
            model: this._islandTrees.runtime as unknown as Record<string, any>,
            monitors: WORLD_VISUAL_LAB_TREE_ISLAND_MONITORS,
            lazyMonitors: true,
        });
        addConfigResetButton({
            folder: islandTreeFolder,
            target: islandTreeConfig as unknown as Record<string, any>,
            getDefaults: () => createWorldVisualLabConfig().trees.island_surface as unknown as Record<string, any>,
            tooltip: "Reset Island Trees",
            onReset: islandTreeChanged,
        });

        const treeDensityFolder = treeFolder.addFolder({ title: "Density Map", expanded: false });
        const treeDensityEnabledBinding = treeDensityFolder.addInput(this.config.trees, "density_enabled", { label: "mask enabled" }).on("change", () => onChange(true));
        addConfigEnableBinding({
            folder: treeDensityFolder,
            model: this.config.trees as unknown as Record<string, any>,
            key: "density_enabled",
            onChange: () => onChange(true),
            tooltip: "Включает production-маску плотности размещения деревьев",
            sourceBinding: treeDensityEnabledBinding,
        });
        addConfigDebugToggle({
            folder: treeDensityFolder,
            model: this.config.trees as unknown as Record<string, any>,
            key: "density_debug",
            title: "D",
            tooltip: "Tree density mask: Debug Maps",
            legend: WORLD_VISUAL_LAB_TREE_DENSITY_DEBUG_LEGEND,
            propagateToAncestors: false,
            onChange: () => onChange(),
        });
        treeDensityFolder.addInput(this.config.trees, "density_seed", { label: "seed", min: 0, max: 2147483647, step: 1 }).on("change", () => onChange(true));
        treeDensityFolder.addInput(this.config.trees, "density_scale_ch", { label: "patch size, chunks", min: 0.25, max: 64, step: 0.25 }).on("change", () => onChange(true));
        treeDensityFolder.addInput(this.config.trees, "density_coverage", { label: "forest coverage", min: 0, max: 1, step: 0.01 }).on("change", () => onChange(true));
        treeDensityFolder.addInput(this.config.trees, "density_softness", { label: "edge softness", min: 0.001, max: 0.5, step: 0.001 }).on("change", () => onChange(true));
        addConfigDescriptionList({ folder: treeDensityFolder, expanded: false, items: WORLD_VISUAL_LAB_TREE_DENSITY_INFO });
        addConfigResetButton({
            folder: treeDensityFolder,
            target: this.config.trees as unknown as Record<string, any>,
            getDefaults: () => {
                const defaults = createWorldVisualLabConfig().trees;
                return {
                    density_enabled: defaults.density_enabled,
                    density_seed: defaults.density_seed,
                    density_scale_ch: defaults.density_scale_ch,
                    density_coverage: defaults.density_coverage,
                    density_softness: defaults.density_softness,
                    density_debug: defaults.density_debug,
                };
            },
            tooltip: "Reset Tree density mask",
            onReset: () => onChange(true),
        });

        const treeGroundMaskFolder = treeFolder.addFolder({ title: "Ground Height Mask", expanded: false });
        const treeGroundMaskBinding = treeGroundMaskFolder.addInput(this.config.trees, "ground_mask_mode", {
            label: "mode",
            options: {
                Off: "off",
                Height: "replace",
                "Height × Density": "multiply",
            },
        }).on("change", () => onChange(true));
        treeGroundMaskFolder.addMonitor(this._treeChunkLod.runtime, "ground_mask_source", { label: "source", interval: 200 });
        addConfigDescriptionList({ folder: treeGroundMaskFolder, expanded: false, items: WORLD_VISUAL_LAB_TREE_GROUND_MASK_INFO });
        addConfigResetButton({
            folder: treeGroundMaskFolder,
            target: this.config.trees as unknown as Record<string, any>,
            getDefaults: () => ({ ground_mask_mode: createWorldVisualLabConfig().trees.ground_mask_mode }),
            tooltip: "Reset Tree Ground Height Mask",
            onReset: () => onChange(true),
        });

        const calibrationFolder = treeFolder.addFolder({ title: "Scale Calibration", expanded: false });
        const calibrationChanged = () => {
            this.saveConfig();
            this._syncTreeCalibrationEditor();
            this._treeCalibrationLab.markDirty();
            this._markLayoutDirty();
            this.visible = this._isRuntimeVisible();
        };
        const calibrationEnabledBinding = calibrationFolder.addInput(this.config.trees.calibration, "enabled", { label: "enable lab" }).on("change", calibrationChanged);
        addConfigEnableBinding({
            folder: calibrationFolder,
            model: this.config.trees.calibration as unknown as Record<string, any>,
            key: "enabled",
            onChange: calibrationChanged,
            tooltip: "Включает лабораторную сцену калибровки масштаба деревьев",
            sourceBinding: calibrationEnabledBinding,
        });
        calibrationFolder.addInput(this.config.trees.calibration, "layout", {
            label: "layout",
            options: {
                "Selected + neighbors": "selected_neighbors",
                "Calibrated grid": "calibrated_grid",
                "All species grid": "all_grid",
            },
        }).on("change", calibrationChanged);
        calibrationFolder.addInput(this.config.trees.calibration, "selected_species", {
            label: "species",
            options: getTreeSpeciesOptions(),
        }).on("change", () => {
            this.saveConfig();
            this._syncTreeCalibrationEditor();
            this._treeCalibrationLab.markDirty();
            options.gui?.refresh();
        });
        calibrationFolder.addButton({ title: "Previous Tree (Предыдущее)" }).on("click", () => this._selectTreeSpeciesRelative(-1));
        calibrationFolder.addButton({ title: "Next Tree (Следующее)" }).on("click", () => this._selectTreeSpeciesRelative(1));
        calibrationFolder.addInput(this.config.trees.calibration, "neighbor_count", { label: "neighbors", min: 0, max: 2, step: 1 }).on("change", calibrationChanged);
        addConfigDescriptionList({ folder: calibrationFolder, expanded: false, items: WORLD_VISUAL_LAB_CALIBRATION_INFO });

        const selectedTreeFolder = calibrationFolder.addFolder({ title: "Selected Tree", expanded: true });
        const selectedTreeChanged = () => this._commitTreeCalibrationEditor();
        selectedTreeFolder.addInput(this._treeCalibrationEditor, "enabled", { label: "use species" }).on("change", selectedTreeChanged);
        selectedTreeFolder.addInput(this._treeCalibrationEditor, "calibrated", { label: "calibrated" }).on("change", selectedTreeChanged);
        selectedTreeFolder.addInput(this._treeCalibrationEditor, "target_height_m", { label: "height m", min: 0.05, max: 300, step: 0.01 }).on("change", selectedTreeChanged);
        selectedTreeFolder.addInput(this._treeCalibrationEditor, "individual_scale", { label: "individual", min: 0.01, max: 20, step: 0.001 }).on("change", selectedTreeChanged);
        selectedTreeFolder.addInput(this._treeCalibrationEditor, "generation_scale_min", { label: "gen min", min: 0.01, max: 10, step: 0.01 }).on("change", selectedTreeChanged);
        selectedTreeFolder.addInput(this._treeCalibrationEditor, "generation_scale_max", { label: "gen max", min: 0.01, max: 20, step: 0.01 }).on("change", selectedTreeChanged);
        selectedTreeFolder.addInput(this._treeCalibrationEditor, "root_offset_m", { label: "root m", min: -20, max: 20, step: 0.01 }).on("change", selectedTreeChanged);
        selectedTreeFolder.addMonitor(this._treeCalibrationEditor, "native_height_m", { label: "native h" });
        selectedTreeFolder.addMonitor(this._treeCalibrationEditor, "result_height_m", { label: "result h" });
        selectedTreeFolder.addMonitor(this._treeCalibrationEditor, "runtime_scale", { label: "world scale" });
        selectedTreeFolder.addButton({ title: "Reset Selected Tree (Сбросить)" }).on("click", () => this._resetSelectedTreeCalibration());
        addConfigDescriptionList({ folder: selectedTreeFolder, expanded: false, items: WORLD_VISUAL_LAB_SELECTED_TREE_INFO });

        const referenceFolder = calibrationFolder.addFolder({ title: "Reference Cells", expanded: false });
        referenceFolder.addInput(this.config.trees.calibration, "meters_per_world_unit", { label: "m / unit", min: 0.001, max: 100, step: 0.001 }).on("change", calibrationChanged);
        referenceFolder.addInput(this.config.trees.calibration, "reference_width_m", { label: "box width m", min: 0.1, max: 300, step: 0.1 }).on("change", calibrationChanged);
        referenceFolder.addInput(this.config.trees.calibration, "reference_height_m", { label: "box height m", min: 0.1, max: 300, step: 0.1 }).on("change", calibrationChanged);
        referenceFolder.addInput(this.config.trees.calibration, "reference_depth_m", { label: "box depth m", min: 0.1, max: 300, step: 0.1 }).on("change", calibrationChanged);
        referenceFolder.addInput(this.config.trees.calibration, "cell_gap_m", { label: "cell gap m", min: 0, max: 100, step: 0.1 }).on("change", calibrationChanged);
        referenceFolder.addInput(this.config.trees.calibration, "columns", { min: 1, max: 5, step: 1 }).on("change", calibrationChanged);
        referenceFolder.addInput(this.config.trees.calibration, "show_grid", { label: "grid" }).on("change", calibrationChanged);
        referenceFolder.addInput(this.config.trees.calibration, "show_reference_bounds", { label: "reference box" }).on("change", calibrationChanged);
        referenceFolder.addInput(this.config.trees.calibration, "show_model_bounds", { label: "model bounds" }).on("change", calibrationChanged);
        referenceFolder.addInput(this.config.trees.calibration, "show_labels", { label: "labels" }).on("change", calibrationChanged);
        addConfigDescriptionList({ folder: referenceFolder, expanded: false, items: WORLD_VISUAL_LAB_REFERENCE_INFO });

        const placementFolder = calibrationFolder.addFolder({ title: "Placement & Animation", expanded: false });
        placementFolder.addInput(this.config.trees.calibration, "anchor", { options: { "Morph center": "morph", Hero: "hero" } }).on("change", calibrationChanged);
        placementFolder.addInput(this.config.trees.calibration, "offset_x_m", { label: "offset x m", min: -1000, max: 1000, step: 0.1 }).on("change", calibrationChanged);
        placementFolder.addInput(this.config.trees.calibration, "offset_y_m", { label: "offset y m", min: -1000, max: 1000, step: 0.1 }).on("change", calibrationChanged);
        placementFolder.addInput(this.config.trees.calibration, "offset_z_m", { label: "offset z m", min: -1000, max: 1000, step: 0.1 }).on("change", calibrationChanged);
        placementFolder.addInput(this.config.trees.calibration, "animation", { label: "animate" }).on("change", calibrationChanged);
        placementFolder.addInput(this.config.trees.calibration, "animation_speed", { label: "anim speed", min: 0, max: 5, step: 0.01 }).on("change", calibrationChanged);
        placementFolder.addMonitor(this._treeCalibrationRuntime, "status", { label: "status", interval: 200 });
        placementFolder.addMonitor(this._treeCalibrationRuntime, "loaded", { label: "loaded", interval: 200 });
        placementFolder.addButton({ title: "Rebuild Preview (Перестроить)" }).on("click", () => this._treeCalibrationLab.markDirty());
        addConfigDescriptionList({ folder: placementFolder, expanded: false, items: WORLD_VISUAL_LAB_PLACEMENT_INFO });
        addConfigResetButton({
            folder: calibrationFolder,
            target: this.config.trees.calibration as unknown as Record<string, any>,
            getDefaults: () => createWorldVisualLabConfig().trees.calibration as unknown as Record<string, any>,
            tooltip: "Reset Tree calibration lab",
            onReset: () => calibrationChanged(),
        });
        this._treeGuiTargets = {
            enabled: { ancestors: treeNavigationAncestors, target: treeEnabledBinding },
            count: treeCountTarget
                ? {
                    ancestors: [...treeNavigationAncestors, treeChunkFolder, ...treeCountTarget.ancestors],
                    target: treeCountTarget.binding,
                }
                : {
                    ancestors: [...treeNavigationAncestors, treeChunkFolder],
                    target: treeChunkFolder,
                },
            scale: { ancestors: treeNavigationAncestors, target: treeScaleBinding },
            density: { ancestors: [...treeNavigationAncestors, treeDensityFolder], target: treeDensityFolder },
            lod: null,
            groundMask: { ancestors: [...treeNavigationAncestors, treeGroundMaskFolder], target: treeGroundMaskBinding },
            islandSurface: { ancestors: [...treeNavigationAncestors, islandTreeFolder], target: islandTreeFolder },
        };

        return folder;
    }

    getLegacyEffectsGuiFolder(parentFolder: FolderApi | null = null, useParentFolder = false) {
        if (this._legacyEffectsGuiFolder) return this._legacyEffectsGuiFolder;
        const root = parentFolder ?? this.initGUI();
        const folder = this._legacyEffectsGuiFolder = useParentFolder
            ? root
            : root.addFolder({
                title: "Legacy",
                expanded: false,
            });
        addConfigDescriptionList({
            folder,
            expanded: false,
            items: WORLD_VISUAL_LAB_LEGACY_EFFECTS_INFO,
        });
        return folder;
    }

    /** Bounds outgoing ground-tree generations during direct Hero placement. */
    markHeroPlacementDiscontinuity() {
        this._treeChunkLod.markHeroPlacementDiscontinuity();
    }

    /**
     * Разрешает canonical ProductionFocus наземных деревьев. Единый внешний snapshot
     * (ProductionFocus Sun-FlayApp) имеет приоритет и объединяет их residency с
     * IslandField. Без него строим идентичный snapshot из heroPos и того же
     * WorldField через узкий WorldVolumeGrid-порт adapter-а — тоже детерминированно
     * и без камеры. Если ни snapshot, ни world-field недоступны (neutral/lab world),
     * возвращаем null: рендерер использует fallback на центр окна WorldField.
     */
    private _resolveTreeProductionFocus(
        external: ProductionFocusSnapshot | null,
        heroPos: Vector3 | null,
        heroVelocity: Vector3 | null,
    ): ProductionFocusSnapshot | null {
        if (external?.valid) return external;
        if (!heroPos) return null;
        const worldField = this.world.getProductionFocusWorldField?.();
        if (!worldField) return null;
        return this._treeProductionFocus.sample(worldField, {
            worldPosition: heroPos,
            velocity: heroVelocity
                ? this._treeProductionFocusVelocity.copy(heroVelocity)
                : null,
        });
    }

    update(
        delta: number,
        elapsed: number,
        heroPos: Vector3 | null = null,
        heroVelocity: Vector3 | null = null,
        camera: Camera | null = null,
        windInput: TreesWindInput = null,
        islandInput: IslandSurfaceInput = null,
        productionFocus: ProductionFocusSnapshot | null = null,
    ) {
        const wind = resolveTreesWindContext(windInput);
        const islandField = resolveIslandSurfaceContext(islandInput);
        // Canonical residency-адрес наземных деревьев. Внешний ProductionFocus
        // (единый snapshot Sun-FlayApp) имеет приоритет; иначе строим идентичный из
        // heroPos + того же WorldField. Камера сюда не входит ни на одном пути.
        const treeFocus = this._resolveTreeProductionFocus(productionFocus, heroPos, heroVelocity);
        this.world.getAnchorPosition(this._worldAnchor);
        this._syncTreeAssetProviders();
        this._updateTreeWorldWind(elapsed, camera, heroPos, wind);
        this._releaseDisabledLayers();
        // The lab updates before the root visibility guard so disabling its last
        // visible layer also releases preview clones immediately.
        this._treeCalibrationLab.update(delta, heroPos);
        this._treeCalibrationRuntime.status = this._treeCalibrationLab.status;
        this._treeCalibrationRuntime.loaded = this._treeCalibrationLab.loadedCount;
        this.visible = this._isRuntimeVisible();
        const speciesIds = this._resolveTreeSpeciesIds();
        if (!this.visible) {
            this._syncTreeWorldLayers(speciesIds, islandField);
            this.chunkRepresentationProvider.refresh();
            this._treeChunkLayerControl?.refreshRepresentation();
            this._syncVisible();
            return;
        }

        const islandTreesActive = this.config.trees.enabled
            && this._appliedIslandTreeConfig.enabled
            && this._appliedIslandTreeConfig.max_instances > 0
            && this._appliedIslandTreeConfig.density_scale > 0
            && islandField?.config.enabled === true;
        const models = this.config.trees.enabled
            && (this.config.trees.count > 0 || islandTreesActive)
            ? this._getTreeModels()
            : [];
        this._treeChunkLod.update(
            delta,
            this.world,
            this.config.trees,
            models,
            speciesIds,
            camera,
            treeFocus,
        );
        if (this.config.trees.enabled) {
            this._treeChunkLod.getDemandedSpeciesIds().forEach(id => this._requestTreeModel(id));
        }

        if (islandTreesActive) {
            this._islandTrees.update(delta, {
                islandField,
                camera,
                config: this.config.trees,
                islandConfig: this._appliedIslandTreeConfig,
                models,
                speciesIds,
                densityKey: [
                    this.config.trees.density_enabled ? 1 : 0,
                    this.config.trees.density_seed,
                    this.config.trees.density_scale_ch,
                    this.config.trees.density_coverage,
                    this.config.trees.density_softness,
                    this._getChunkSize(),
                ].join("|"),
                sampleDensityAtField: this._appliedIslandTreeConfig.use_density_map
                    ? (fieldX, fieldZ) => this._treeChunkLod.sampleOwnDensityAtField(
                        fieldX,
                        fieldZ,
                        this._getChunkSize(),
                        this.config.trees,
                    )
                    : null,
            });
            this._islandTrees.getDemandedSpeciesIds().forEach(id => this._requestTreeModel(id));
        } else {
            // Edge-triggered in clearRuntime(): the disabled baseline must not
            // allocate density keys/callbacks or walk empty Maps every frame.
            this._islandTrees.clearRuntime(true);
        }

        this._syncTreeWorldLayers(speciesIds, islandField);
        this.chunkRepresentationProvider.refresh();
        this._treeChunkLayerControl?.refreshRepresentation();

        if (!this.config.enabled && !this._isJellyfishRuntimeEnabled()) {
            this._syncVisible();
            return;
        }

        const resolvedHeroVelocity = this._resolveHeroVelocity(delta, heroPos, heroVelocity);

        if (this.config.enabled) {
            this._ensureClouds();
            this._ensureDust();
            this._updateCloudHeights();
        }
        this._ensureJellyfish();
        this._applyRuntimeVisuals(elapsed);
        this._syncBounds();
        this._syncVisible();

        const flow = this.config.space.follow_flow
            ? this.world.getFlowOffset(this._tmpFlow)
            : this._tmpFlow.set(0, 0, 0);
        if (this.config.enabled && this._dustPoints) {
            this._dustPoints.position.copy(this._worldAnchor);
            this._updateDustPositions(elapsed, flow, heroPos, resolvedHeroVelocity);
        }
        if (this.config.enabled && this._cloudPoints) {
            this._cloudPoints.position.copy(this._worldAnchor);
        }
        if (this.config.enabled && this._cloudSurface) {
            this._cloudSurface.position.copy(this._worldAnchor);
            const mat = this._cloudSurface.material as ShaderMaterial;
            (mat.uniforms.uFlowOffset.value as Vector2).set(flow.x, flow.z);
        }
        this._updateJellyfish(delta, elapsed, flow);
    }

    /**
     * Публикует уже завершённый production tree-frame. Никаких records или
     * fade здесь не создаётся: оба provider-а только читают renderer owners.
     */
    private _syncTreeWorldLayers(
        speciesIds: readonly string[],
        islandField: IslandSurfaceContext,
    ) {
        const windowState = this.world.getChunkWindowState(this._treeWindowState);
        const chunkSize = Math.max(0.0001, windowState.chunkSize);
        const centerX = windowState.centerChunkX;
        const centerZ = windowState.centerChunkZ;
        const metersPerWorldUnit = this.world.getMetersPerWorldUnit();

        this.world.getOriginPosition(this._treeLayerOrigin);
        this.world.fieldToWorldPosition(0, 0, this._treeLayerOrigin.y, this._treeLayerOffset);
        this._treeLayerOffset.sub(this._treeLayerOrigin);
        // Ревью Этапа 2: snapshot публикует ФАКТИЧЕСКИЙ residency-адрес кадра
        // (hero-driven из renderer-а), а не window-center; "custom" остаётся
        // только честным fallback-ом, когда кадр шёл без ProductionFocus.
        const focusView = this._treeChunkLod.getResidencyFocusView(this._treeFocusView);
        const focusCellX = focusView.heroDriven ? focusView.focusCellX : centerX;
        const focusCellZ = focusView.heroDriven ? focusView.focusCellZ : centerZ;
        this.world.fieldToWorldPosition(
            focusCellX * chunkSize,
            focusCellZ * chunkSize,
            this._treeLayerOrigin.y,
            this._treeLayerFocus,
        );
        this._treeWorldLayers.ground.sync({
            source: this._treeChunkLod,
            trees: this.config.trees,
            metersPerWorldUnit,
            chunkSize,
            origin: this._treeLayerOrigin,
            layoutToWorldOffset: this._treeLayerOffset,
            focusSource: focusView.heroDriven ? "hero" : "custom",
            focusCellX,
            focusCellZ,
            focusWorld: this._treeLayerFocus,
            activeSpeciesCount: speciesIds.length,
        });

        this._treeIslandOrigin.copy(this._treeLayerOrigin);
        if (islandField) {
            islandField.getWorldRootPosition(this._treeIslandOffset);
            this._treeIslandOffset.sub(this._treeIslandOrigin);
        } else {
            this._treeIslandOffset.set(0, 0, 0);
        }
        this._treeWorldLayers.island.sync({
            source: this._islandTrees,
            trees: this.config.trees,
            metersPerWorldUnit,
            islandActive: islandField?.config.enabled === true,
            cellSize: islandField?.getCellSize() ?? chunkSize,
            origin: this._treeIslandOrigin,
            layoutToWorldOffset: this._treeIslandOffset,
            topologyRevision: islandField?.metrics.residencyRevision ?? 0,
        });
    }

    dispose() {
        if (this._treeLodApplyTimer !== null) {
            clearTimeout(this._treeLodApplyTimer);
            this._treeLodApplyTimer = null;
        }
        if (this._islandTreeApplyTimer !== null) {
            clearTimeout(this._islandTreeApplyTimer);
            this._islandTreeApplyTimer = null;
        }
        this._treeGuiTargets = null;
        this._configListeners.clear();
        this._disposeClouds();
        this._disposeDust();
        this._disposeJellyfish();
        this._treeChunkLod.dispose();
        this._islandTrees.dispose();
        this._treeCalibrationLab.dispose();
        this._treeAssets.dispose();
        this._seedThreeCatalogView?.dispose();
        this._seedThreeCatalogView = null;
        this._boundsHelper?.removeFromParent();
        this._boundsHelper?.dispose?.();
        this._boundsHelper = null;
        this._legacyEffectsGuiFolder = null;
        this._treeGuiFolder = null;
        this._treeChunkGuiFolder = null;
        this.removeFromParent();
    }

    public releaseHeavyResources() {
        this._disposeClouds();
        this._disposeDust();
        this._disposeJellyfish();
        this._treeChunkLod.clearRecords(true);
        this._islandTrees.clearRuntime(true);
        this._treeChunkLod.releaseProvider("seedthree");
        this._treeAssets.configure(false);
        this._treeProviderKey = "";
        this.visible = false;
    }

    private _releaseDisabledLayers() {
        if (!this.config.enabled || !this.config.clouds.enabled) {
            this._disposeClouds();
        }
        if (!this.config.enabled || !this.config.dust.enabled) {
            this._disposeDust();
        }
        if (!this._isJellyfishRuntimeEnabled()) {
            this._disposeJellyfish();
        }
        if (!this.config.trees.enabled && !this.config.trees.lod_debug) {
            this._treeChunkLod.clearRecords(true);
        }
        if (!this.config.trees.enabled || !this.config.trees.island_surface.enabled) {
            this._islandTrees.clearRuntime(true);
        }
    }

    private _getCloudLayoutKey() {
        const window = this._getCloudWindow();
        return [
            this.config.clouds.enabled ? 1 : 0,
            this.config.clouds.surface_enabled ? 1 : 0,
            this.config.clouds.count,
            this.config.clouds.surface_resolution,
            window.innerWidth.toFixed(4),
            window.outerWidth.toFixed(4),
            this.config.clouds.min_height.toFixed(4),
            this.config.clouds.max_height.toFixed(4),
            this.config.clouds.spread.toFixed(4),
        ].join("|");
    }

    private _getDustLayoutKey() {
        const window = this._getDustWindow();
        return [
            this.config.dust.enabled ? 1 : 0,
            this.config.dust.count,
            window.innerWidth.toFixed(4),
            window.outerWidth.toFixed(4),
            this.config.dust.min_height.toFixed(4),
            this.config.dust.max_height.toFixed(4),
        ].join("|");
    }

    private _ensureClouds() {
        const key = this._getCloudLayoutKey();
        if (this._cloudPoints && this._cloudLayoutKey === key) return;

        this._disposeClouds();
        if (!this.config.clouds.enabled) {
            this._cloudLayoutKey = key;
            return;
        }

        const window = this._getCloudWindow();
        const width = window.outerWidth;
        const half = width * 0.5;
        const positions: number[] = [];
        const colors: number[] = [];

        for (let i = 0; i < this.config.clouds.count; i++) {
            const x = hash01(i, 1) * width - half;
            const z = hash01(i, 2) * width - half;
            const fade = this._getWindowFade(x, z, window);
            const heightK = hash01(i, 3);
            this._tmpPos.set(x + this._worldAnchor.x, 0, z + this._worldAnchor.z);
            const surfaceY = this.world.sampleHeightWorld(this._tmpPos);
            const y = surfaceY + this._range(this.config.clouds.min_height, this.config.clouds.max_height, heightK);
            positions.push(x, y - this._worldAnchor.y, z);

            const cool = 0.7 + hash01(i, 4) * 0.3;
            colors.push(cool * 0.68 * fade, cool * 0.82 * fade, cool * fade);
        }

        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
        geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));

        const material = new PointsMaterial({
            size: this.config.clouds.size,
            transparent: true,
            opacity: this.config.clouds.opacity,
            vertexColors: true,
            depthWrite: false,
            map: this._getSoftPointTexture(),
            blending: AdditiveBlending,
        });

        this._cloudPoints = new Points(geometry, material);
        this._cloudPoints.name = "world_visual_lab_cloud_anchors";
        this._cloudPoints.frustumCulled = false;
        this.add(this._cloudPoints);
        this._cloudSurface = this._createCloudSurface(window);
        if (this._cloudSurface) {
            this.add(this._cloudSurface);
        }
        this._cloudLayoutKey = key;
    }

    private _createCloudSurface(window: VisualLayerWindow) {
        if (!this.config.clouds.surface_enabled) return null;

        const resolution = Math.max(2, Math.floor(this.config.clouds.surface_resolution));
        const width = window.outerWidth;
        const half = width * 0.5;
        const positions: number[] = [];
        const colors: number[] = [];
        const indices: number[] = [];
        // Плоская подложка на центре высотного диапазона: форма облака идёт из fragment shader,
        // а не из горбатой terrain-геометрии; per-frame пересборка высот не нужна.
        const cloudCenter = (this.config.clouds.min_height + this.config.clouds.max_height) * 0.5;

        for (let z = 0; z <= resolution; z++) {
            const nz = z / resolution;
            const localZ = nz * width - half;
            for (let x = 0; x <= resolution; x++) {
                const nx = x / resolution;
                const localX = nx * width - half;
                const edgeFade = this._getWindowFade(localX, localZ, window);
                positions.push(localX, cloudCenter, localZ);

                const cool = 0.75 + edgeFade * 0.25;
                colors.push(0.42 + cool * 0.20, 0.58 + cool * 0.22, 0.78 + cool * 0.18);
            }
        }

        for (let z = 0; z < resolution; z++) {
            for (let x = 0; x < resolution; x++) {
                const a = z * (resolution + 1) + x;
                const b = a + 1;
                const c = a + resolution + 1;
                const d = c + 1;
                indices.push(a, c, b, b, c, d);
            }
        }

        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
        geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
        geometry.setIndex(indices);

        const material = new ShaderMaterial({
            transparent: true,
            vertexColors: true,
            side: DoubleSide,
            depthWrite: false,
            blending: AdditiveBlending,
            uniforms: {
                uOpacity: { value: this.config.clouds.surface_opacity },
                uTime: { value: 0 },
                uFlowOffset: { value: new Vector2() },
                uWidth: { value: width },
                uInnerWidth: { value: window.innerWidth },
                uNoiseScale: { value: this.config.clouds.noise_scale },
                uSpeed: { value: this.config.clouds.speed },
                uCover: { value: this.config.clouds.cover },
                uSoftness: { value: this.config.clouds.softness },
                uDetail: { value: this.config.clouds.detail },
                uWarp: { value: this.config.clouds.warp },
                uVolumeSteps: { value: this.config.clouds.volume_steps },
                uLight: { value: this.config.clouds.light },
                uShadow: { value: this.config.clouds.shadow },
                uEdgeSoftness: { value: this.config.clouds.edge_softness },
                uCloudNoise: { value: this._getCloudNoiseTexture() },
                uCloudDither: { value: this._getCloudDitherTexture() },
            },
            vertexShader: `
                varying vec3 vColor;
                varying vec2 vCloudUv;
                varying vec2 vCloudPos;
                varying float vWindowFade;
                uniform float uWidth;
                uniform float uInnerWidth;
                void main() {
                    vColor = color;
                    vCloudPos = position.xz;
                    vCloudUv = position.xz / max(0.0001, uWidth) + 0.5;
                    float edgeDistance = max(abs(position.x), abs(position.z));
                    float fadeSpan = max(0.0001, (uWidth - uInnerWidth) * 0.5);
                    vWindowFade = smoothstep(0.0, 1.0, (uWidth * 0.5 - edgeDistance) / fadeSpan);
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform float uOpacity;
                uniform float uTime;
                uniform vec2 uFlowOffset;
                uniform float uNoiseScale;
                uniform float uSpeed;
                uniform float uCover;
                uniform float uSoftness;
                uniform float uDetail;
                uniform float uWarp;
                uniform float uVolumeSteps;
                uniform float uLight;
                uniform float uShadow;
                uniform float uEdgeSoftness;
                uniform sampler2D uCloudNoise;
                uniform sampler2D uCloudDither;
                varying vec3 vColor;
                varying vec2 vCloudUv;
                varying vec2 vCloudPos;
                varying float vWindowFade;

                float channelNoise(vec3 p) {
                    vec3 ip = floor(p);
                    vec3 fp = fract(p);
                    fp = fp * fp * (3.0 - 2.0 * fp);
                    vec2 uv = (ip.xy + vec2(37.0, 239.0) * ip.z) + fp.xy;
                    vec2 rg = texture2D(uCloudNoise, (uv + 0.5) / 256.0).yx;
                    return mix(rg.x, rg.y, fp.z) * 2.0 - 1.0;
                }

                float fbm3(vec3 p, float octaves) {
                    float f = 0.0;
                    float amp = 0.5;
                    for (int i = 0; i < 5; i++) {
                        if (float(i) >= octaves) break;
                        f += amp * channelNoise(p);
                        p = p * vec3(2.02, 2.07, 2.13) + vec3(17.17, 31.73, 11.31);
                        amp *= 0.52;
                    }
                    return f * 0.5 + 0.5;
                }

                float cloudDensity(vec3 p) {
                    vec3 q = p;
                    vec3 wind = vec3(0.22, 0.06, -0.31) * uTime * uSpeed;
                    float warpA = fbm3(q * 0.72 + wind, 3.0);
                    float warpB = fbm3(q * 1.08 - wind.yzx * 0.7 + 4.2, 3.0);
                    q += (vec3(warpA, warpB, warpA - warpB) - 0.5) * uWarp;
                    float body = fbm3(q + wind, 5.0);
                    float detail = fbm3(q * 3.15 - wind * 1.8, 4.0);
                    float vertical = smoothstep(0.0, 0.22, p.y) * smoothstep(1.0, 0.64, p.y);
                    return (body + (detail - 0.5) * uDetail) * vertical;
                }

                void main() {
                    vec2 edge = min(vCloudUv, 1.0 - vCloudUv) * 2.0;
                    float edgeFade = smoothstep(0.0, uEdgeSoftness, min(edge.x, edge.y)) * vWindowFade;

                    vec2 ditherUv = fract(vCloudUv * 61.0 + vec2(uTime * 0.013, -uTime * 0.017));
                    float dither = texture2D(uCloudDither, ditherUv).x - 0.5;

                    // Паттерн прибит к field-space: окно едет через облако, а не облако рисуется в окне.
                    vec2 base = (vCloudPos - uFlowOffset) / max(1.0, uNoiseScale);
                    vec4 sum = vec4(0.0);
                    float steps = clamp(uVolumeSteps, 1.0, 7.0);
                    for (int i = 0; i < 7; i++) {
                        if (float(i) >= steps || sum.a > 0.96) break;
                        float layer = (float(i) + 0.5 + dither * 0.35) / steps;
                        vec3 p = vec3(base, layer * 2.2 + dither * 0.12);
                        float den = cloudDensity(p);
                        float litDen = cloudDensity(p + normalize(vec3(-0.45, 0.28, 0.72)) * 0.32);
                        float lightK = clamp((den - litDen) * 2.8 + 0.52, 0.0, 1.0);
                        den = smoothstep(uCover, uCover + uSoftness, den);
                        den *= edgeFade;
                        float alpha = den * uOpacity * (0.36 + 0.12 * layer);
                        vec3 shade = mix(vec3(0.20, 0.30, 0.48), vec3(0.88, 0.94, 1.0), lightK * uLight);
                        shade = mix(shade, vec3(0.08, 0.11, 0.18), den * uShadow * (1.0 - layer));
                        vec4 col = vec4(shade * vColor, alpha);
                        col.rgb *= col.a;
                        sum += col * (1.0 - sum.a);
                    }
                    if (sum.a <= 0.01) discard;
                    gl_FragColor = vec4(sum.rgb, sum.a);
                }
            `,
        });

        const mesh = new Mesh(geometry, material);
        mesh.name = "world_visual_lab_cloud_surface";
        mesh.renderOrder = 2;
        mesh.frustumCulled = false;
        return mesh;
    }

    private _ensureDust() {
        const key = this._getDustLayoutKey();
        if (this._dustPoints && this._dustLayoutKey === key) return;

        this._disposeDust();
        if (!this.config.dust.enabled) {
            this._dustLayoutKey = key;
            return;
        }

        const window = this._getDustWindow();
        const width = window.outerWidth;
        const half = width * 0.5;
        const positions: number[] = [];
        const seeds: number[] = [];
        const colors: number[] = [];
        const sizes: number[] = [];
        const energies: number[] = [];
        const nearValues: number[] = [];
        const fadeValues: number[] = [];

        for (let i = 0; i < this.config.dust.count; i++) {
            const x = hash01(i, 11) * width - half;
            const z = hash01(i, 12) * width - half;
            const fade = this._getWindowFade(x, z, window);
            this._tmpPos.set(x + this._worldAnchor.x, 0, z + this._worldAnchor.z);
            const surfaceY = this.world.sampleHeightWorld(this._tmpPos);
            const y = surfaceY + this._range(this.config.dust.min_height, this.config.dust.max_height, hash01(i, 13));
            positions.push(x, y - this._worldAnchor.y, z);
            const seed = hash01(i, 14);
            seeds.push(seed);
            sizes.push(0.55 + hash01(i, 15) * 1.45);
            energies.push(0);
            nearValues.push(0);
            fadeValues.push(fade);
            this._pushDustColor(colors, seed, 0, 0);
        }

        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
        geometry.setAttribute("aSeed", new Float32BufferAttribute(seeds, 1));
        geometry.setAttribute("aSize", new Float32BufferAttribute(sizes, 1));
        geometry.setAttribute("aEnergy", new Float32BufferAttribute(energies, 1));
        geometry.setAttribute("aNear", new Float32BufferAttribute(nearValues, 1));
        geometry.setAttribute("aWindowFade", new Float32BufferAttribute(fadeValues, 1));
        geometry.setAttribute("aColor", new Float32BufferAttribute(colors, 3));
        geometry.computeBoundingSphere();
        const material = new ShaderMaterial({
            transparent: true,
            depthWrite: false,
            blending: AdditiveBlending,
            uniforms: {
                uTime: { value: 0 },
                uSize: { value: this.config.dust.size },
                uOpacity: { value: this.config.dust.opacity },
                uWidth: { value: width },
                uDrift: { value: this.config.dust.drift },
                uNearSize: { value: this.config.dust.near_size },
                uIonSize: { value: this.config.dust.ion_size },
            },
            vertexShader: `
                attribute float aSeed;
                uniform float uTime;
                uniform float uSize;
                uniform float uWidth;
                uniform float uDrift;
                uniform float uNearSize;
                uniform float uIonSize;
                attribute float aSize;
                attribute float aEnergy;
                attribute float aNear;
                attribute float aWindowFade;
                attribute vec3 aColor;
                varying float vSeed;
                varying float vEnergy;
                varying float vNear;
                varying float vWindowFade;
                varying vec3 vColor;
                void main() {
                    vSeed = aSeed;
                    vEnergy = aEnergy;
                    vNear = aNear;
                    vWindowFade = aWindowFade;
                    vColor = aColor;
                    vec3 p = position;
                    float t = uTime * (0.18 + aSeed * 0.24);
                    p.x += sin(t + aSeed * 19.17) * uWidth * 0.025 * uDrift;
                    p.z += cos(t * 0.73 + aSeed * 31.41) * uWidth * 0.025 * uDrift;
                    p.x = mod(p.x + uWidth * 0.5, uWidth) - uWidth * 0.5;
                    p.z = mod(p.z + uWidth * 0.5, uWidth) - uWidth * 0.5;
                    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
                    float energySize = 1.0 + aNear * uNearSize + aEnergy * uIonSize;
                    gl_PointSize = max(0.1, uSize * aSize * energySize * max(0.02, aWindowFade) * 64.0 * (110.0 / max(20.0, -mvPosition.z)));
                    gl_Position = projectionMatrix * mvPosition;
                }
            `,
            fragmentShader: `
                uniform float uOpacity;
                varying float vSeed;
                varying float vEnergy;
                varying float vNear;
                varying float vWindowFade;
                varying vec3 vColor;
                void main() {
                    vec2 p = gl_PointCoord * 2.0 - 1.0;
                    float r = dot(p, p);
                    float core = smoothstep(0.34, 0.0, r);
                    float halo = smoothstep(1.0, 0.04, r);
                    float alpha = (halo * (0.58 + vNear * 0.46) + core * (0.8 + vEnergy * 1.8)) * uOpacity * (0.45 + vSeed * 0.55) * vWindowFade;
                    if (alpha <= 0.01) discard;
                    vec3 hot = mix(vec3(0.28, 0.78, 1.0), vec3(1.0, 0.72, 0.26), smoothstep(0.08, 1.0, vEnergy));
                    vec3 nearLight = vec3(0.86, 0.96, 1.0);
                    vec3 color = mix(vColor, nearLight, vNear * 0.42);
                    color = mix(color, hot, vEnergy * 0.86);
                    gl_FragColor = vec4(color, alpha);
                }
            `,
        });

        this._dustPoints = new Points(geometry, material);
        this._dustPoints.name = "world_visual_lab_float_dust";
        this._dustPoints.frustumCulled = false;
        this.add(this._dustPoints);
        this._dustLayoutKey = key;
    }

    private _applyRuntimeVisuals(elapsed: number) {
        if (this._cloudPoints) {
            const mat = this._cloudPoints.material as PointsMaterial;
            mat.size = this.config.clouds.size * (1 + Math.sin(elapsed * 0.35) * 0.06);
            mat.opacity = this.config.clouds.opacity;
            this._cloudPoints.rotation.y = Math.sin(elapsed * 0.08) * 0.015;
        }
        if (this._cloudSurface) {
            const mat = this._cloudSurface.material as ShaderMaterial;
            mat.uniforms.uOpacity.value = this.config.clouds.surface_opacity * (0.92 + Math.sin(elapsed * 0.18) * 0.08);
            mat.uniforms.uTime.value = elapsed;
            mat.uniforms.uNoiseScale.value = this.config.clouds.noise_scale;
            mat.uniforms.uSpeed.value = this.config.clouds.speed;
            mat.uniforms.uCover.value = this.config.clouds.cover;
            mat.uniforms.uSoftness.value = this.config.clouds.softness;
            mat.uniforms.uDetail.value = this.config.clouds.detail;
            mat.uniforms.uWarp.value = this.config.clouds.warp;
            mat.uniforms.uVolumeSteps.value = this.config.clouds.volume_steps;
            mat.uniforms.uLight.value = this.config.clouds.light;
            mat.uniforms.uShadow.value = this.config.clouds.shadow;
            mat.uniforms.uEdgeSoftness.value = this.config.clouds.edge_softness;
        }
        if (this._dustPoints) {
            const mat = this._dustPoints.material as ShaderMaterial;
            mat.uniforms.uTime.value = elapsed;
            mat.uniforms.uSize.value = this.config.dust.size;
            mat.uniforms.uOpacity.value = this.config.dust.opacity;
            mat.uniforms.uDrift.value = this.config.dust.drift;
            mat.uniforms.uNearSize.value = this.config.dust.near_size;
            mat.uniforms.uIonSize.value = this.config.dust.ion_size;
            this._dustPoints.rotation.y = 0;
        }
        this._applyJellyfishMaterialRuntime();
    }

    private _updateDustPositions(
        elapsed: number,
        flow: Vector3,
        heroPos: Vector3 | null,
        heroVelocity: Vector3,
    ) {
        if (!this._dustPoints) return;

        const attr = this._dustPoints.geometry.getAttribute("position") as Float32BufferAttribute | undefined;
        const energyAttr = this._dustPoints.geometry.getAttribute("aEnergy") as Float32BufferAttribute | undefined;
        const nearAttr = this._dustPoints.geometry.getAttribute("aNear") as Float32BufferAttribute | undefined;
        const fadeAttr = this._dustPoints.geometry.getAttribute("aWindowFade") as Float32BufferAttribute | undefined;
        const colorAttr = this._dustPoints.geometry.getAttribute("aColor") as Float32BufferAttribute | undefined;
        if (!attr) return;

        const array = attr.array as Float32Array;
        const energyArray = energyAttr?.array as Float32Array | undefined;
        const nearArray = nearAttr?.array as Float32Array | undefined;
        const fadeArray = fadeAttr?.array as Float32Array | undefined;
        const colorArray = colorAttr?.array as Float32Array | undefined;
        const count = Math.min(this.config.dust.count, Math.floor(array.length / 3));
        const window = this._getDustWindow();
        const width = window.outerWidth;
        const half = width * 0.5;
        const flowX = flow.x * this.config.dust.drift;
        const flowZ = flow.z * this.config.dust.drift;
        const timeX = elapsed * 0.11;
        const timeZ = elapsed * 0.07;
        const heroLocal = heroPos
            ? this._tmpHeroLocal.copy(heroPos).sub(this._worldAnchor)
            : null;
        const heroSpeed = Math.min(1, (heroVelocity?.length?.() ?? 0) / 12);
        const speedIon = smoothstep(0.08, 0.55, heroSpeed);
        const reactRadius = Math.max(0.0001, this.config.dust.react_radius);

        for (let i = 0; i < count; i++) {
            const baseX = hash01(i, 11) * width - half;
            const baseZ = hash01(i, 12) * width - half;
            const x = this._wrapCentered(baseX + flowX + Math.sin(elapsed * 0.13 + i * 0.17) * width * 0.01 * this.config.dust.drift, width);
            const z = this._wrapCentered(baseZ + flowZ + Math.cos(elapsed * 0.09 + i * 0.11) * width * 0.01 * this.config.dust.drift, width);
            const density = softNoise2(x + timeX * 12 + i * 0.013, z - timeZ * 12);
            const heightK = Math.max(0, Math.min(1, hash01(i, 13) + density * 0.16));

            this._tmpPos.set(x + this._worldAnchor.x, 0, z + this._worldAnchor.z);
            const surfaceY = this.world.sampleHeightWorld(this._tmpPos);
            let near = 0;
            let energy = 0;
            let pushX = 0;
            let pushZ = 0;
            if (heroLocal) {
                const dx = x - heroLocal.x;
                const dz = z - heroLocal.z;
                const dist = Math.hypot(dx, dz);
                const proximity = 1 - Math.min(1, dist / reactRadius);
                near = smoothstep(0, 1, proximity) * this.config.dust.near_light;
                near = Math.min(1, near);
                const wave = Math.max(0, Math.sin(elapsed * (1.3 + hash01(i, 20) * 2.2) + hash01(i, 21) * Math.PI * 2));
                energy = smoothstep(0, 1, proximity) * speedIon * (0.74 + wave * 0.26) * this.config.dust.react_strength;
                energy = Math.min(1, energy);
                if (dist > 0.0001) {
                    const push = energy * this.config.dust.burst_strength;
                    pushX = (dx / dist) * push;
                    pushZ = (dz / dist) * push;
                }
            }
            const risePulse = Math.max(0, Math.sin(elapsed * (0.9 + hash01(i, 16) * 1.7) + hash01(i, 17) * Math.PI * 2));
            const lift = energy * this.config.dust.rise * (1.2 + risePulse);
            const y = surfaceY + this._range(this.config.dust.min_height, this.config.dust.max_height, heightK) + lift;

            const stride = i * 3;
            const finalX = this._wrapCentered(x + pushX, width);
            const finalZ = this._wrapCentered(z + pushZ, width);
            array[stride] = finalX;
            array[stride + 1] = y - this._worldAnchor.y;
            array[stride + 2] = finalZ;
            if (energyArray) {
                energyArray[i] = energy;
            }
            if (nearArray) {
                nearArray[i] = near;
            }
            if (fadeArray) {
                fadeArray[i] = this._getWindowFade(finalX, finalZ, window);
            }
            if (colorArray) {
                this._setDustColor(colorArray, i, hash01(i, 14), near, energy);
            }
        }

        attr.needsUpdate = true;
        if (energyAttr) energyAttr.needsUpdate = true;
        if (nearAttr) nearAttr.needsUpdate = true;
        if (fadeAttr) fadeAttr.needsUpdate = true;
        if (colorAttr) colorAttr.needsUpdate = true;
    }

    private _updateCloudHeights() {
        // Только debug-anchors следуют за surface; cloud surface остаётся плоской shader-подложкой
        // и не пересобирает геометрию каждый кадр.
        if (!this._cloudPoints) return;
        const attr = this._cloudPoints.geometry.getAttribute("position") as Float32BufferAttribute | undefined;
        if (!attr) return;
        const array = attr.array as Float32Array;
        const count = Math.min(this.config.clouds.count, Math.floor(array.length / 3));
        for (let i = 0; i < count; i++) {
            const stride = i * 3;
            const x = array[stride];
            const z = array[stride + 2];
            this._tmpPos.set(x + this._worldAnchor.x, 0, z + this._worldAnchor.z);
            const surfaceY = this.world.sampleHeightWorld(this._tmpPos);
            const y = surfaceY + this._range(this.config.clouds.min_height, this.config.clouds.max_height, hash01(i, 3));
            array[stride + 1] = y - this._worldAnchor.y;
        }
        attr.needsUpdate = true;
    }

    private _syncBounds() {
        if (!this.config.debug) {
            this._boundsHelper?.removeFromParent();
            return;
        }

        const width = Math.max(
            this.config.enabled && this.config.clouds.enabled ? this._getCloudWidth() : 0,
            this.config.enabled && this.config.dust.enabled ? this._getDustWidth() : 0,
            this._isJellyfishRuntimeEnabled() ? this._getJellyfishWidth() : 0,
            this.config.trees.enabled ? this._getTreeWidth() : 0,
            1,
        );
        const height = Math.max(
            this.config.enabled && this.config.clouds.enabled ? this.config.clouds.max_height : 0,
            this.config.enabled && this.config.dust.enabled ? this.config.dust.max_height : 0,
            this._isJellyfishRuntimeEnabled() ? this.config.jellyfish.max_height : 0,
            this.config.trees.enabled ? 8 * this.config.trees.scale : 0,
        );
        const box = new Box3(
            new Vector3(this._worldAnchor.x - width * 0.5, this._worldAnchor.y, this._worldAnchor.z - width * 0.5),
            new Vector3(this._worldAnchor.x + width * 0.5, this._worldAnchor.y + height, this._worldAnchor.z + width * 0.5)
        );

        if (!this._boundsHelper) {
            this._boundsHelper = new Box3Helper(box, WORLD_VISUAL_LAB_DEBUG_COLORS.bounds);
            this._boundsHelper.name = "world_visual_lab_bounds";
            this.add(this._boundsHelper);
        } else {
            this._boundsHelper.box.copy(box);
        }
    }

    private _syncVisible() {
        if (this._cloudPoints) this._cloudPoints.visible = this.config.enabled && this.config.clouds.enabled;
        if (this._cloudSurface) this._cloudSurface.visible = this.config.enabled && this.config.clouds.enabled && this.config.clouds.surface_enabled;
        if (this._dustPoints) this._dustPoints.visible = this.config.enabled && this.config.dust.enabled;
        this._jellyfishRoot.visible = this._isJellyfishRuntimeEnabled();
        this._treeChunkLod.visible = this.config.trees.lod_debug
            || this.config.trees.enabled;
        this._islandTrees.visible = this.config.trees.enabled
            && this.config.trees.island_surface.enabled
            && this._islandTrees.runtime.records > 0;
        if (this._boundsHelper) this._boundsHelper.visible = (this.config.enabled || this._isJellyfishRuntimeEnabled()) && this.config.debug;
    }

    private _disposeClouds() {
        if (this._cloudPoints) {
            this._cloudPoints.removeFromParent();
            this._cloudPoints.geometry.dispose();
            (this._cloudPoints.material as PointsMaterial).dispose();
            this._cloudPoints = null;
        }
        if (this._cloudSurface) {
            this._cloudSurface.removeFromParent();
            this._cloudSurface.geometry.dispose();
            (this._cloudSurface.material as ShaderMaterial).dispose();
            this._cloudSurface = null;
        }
    }

    private _disposeDust() {
        if (!this._dustPoints) return;
        this._dustPoints.removeFromParent();
        this._dustPoints.geometry.dispose();
        (this._dustPoints.material as ShaderMaterial).dispose();
        this._dustPoints = null;
    }

    private _getTreeModels() {
        const models = this._treeAssets.getModels();
        models.forEach(model => {
            const key = `${model.name}@${model.revision}`;
            if (this._preparedTreeModels.has(key)) return;
            const uniqueLods = new Set(Object.values(model.lods));
            uniqueLods.forEach(gltf => gltf?.scene.traverse(obj => {
                TreeObject.CheckObject(model.name, obj);
            }));
            this._preparedTreeModels.add(key);
        });
        return models;
    }

    private _requestTreeModel(name: string) {
        if (this._treeLoadRequested.has(name)) return;

        this._treeLoadRequested.add(name);
        this._treeAssets.requestSpecies(name)
            .catch((err) => {
                console.warn(`[WorldVisualLab] tree asset failed: ${name}`, err);
            })
            .finally(() => {
                this._treeLoadRequested.delete(name);
            });
    }

    private _resolveTreeSpeciesIds() {
        const providers = this.config.trees.providers;
        const configuredFilter = providers.biome_filter;
        const biome = configuredFilter === "auto"
            ? providers.biome_link_enabled
                ? this.world.getBiome() ?? "all"
                : "all"
            : configuredFilter;
        return TREE_SPECIES_CATALOG
            .filter(item => !this.config.trees.use_species_scale
                || this.config.trees.species[item.id]?.enabled !== false)
            .filter(item => isTreeSpeciesAvailable(item, providers, biome))
            .map(item => item.id);
    }

    private _syncTreeAssetProviders() {
        const seedThreeEnabled = this.config.trees.providers.seedthree
            && (this.config.trees.enabled || this.config.trees.calibration.enabled);
        const key = seedThreeEnabled ? "seedthree:on" : "seedthree:off";
        if (key === this._treeProviderKey) return;
        if (!seedThreeEnabled) {
            // Explicit provider Off is a hard lifecycle boundary: the registry
            // disposes GLTF geometry/materials immediately, so island clones
            // must be released before those shared resources disappear.
            this._treeCalibrationLab.releaseProvider("seedthree");
            this._treeChunkLod.releaseProvider("seedthree");
            this._islandTrees.clearRuntime(true);
        }
        this._treeAssets.configure({ seedThreeEnabled });
        this._treeProviderKey = key;
        this._treeCalibrationLab.markDirty();
        this._seedThreeCatalogView?.refresh();
    }

    private _updateTreeWorldWind(
        elapsed: number,
        camera: Camera | null,
        heroPos: Vector3 | null,
        wind: TreesWindContext,
    ) {
        if (!this.config.trees.providers.seedthree) return;
        if (camera) camera.getWorldPosition(this._treeWindPosition);
        else if (heroPos) this._treeWindPosition.copy(heroPos);
        else this.world.getOriginPosition(this._treeWindPosition);
        const velocity = wind.getVelocity(this._treeWindPosition, this._treeWindVelocity);
        this._treeAssets.updateSeedThreeWorldWind(
            elapsed,
            velocity.x,
            velocity.z,
        );
    }

    private _getJellyfishLayoutKey() {
        const window = this._getJellyfishWindow();
        return [
            this.config.jellyfish.enabled ? 1 : 0,
            this.config.jellyfish.count,
            this.config.jellyfish.purple ? 1 : 0,
            this.config.jellyfish.moon ? 1 : 0,
            this.config.jellyfish.physical_glass ? 1 : 0,
            window.innerWidth.toFixed(4),
            window.outerWidth.toFixed(4),
            this.config.jellyfish.min_height.toFixed(4),
            this.config.jellyfish.max_height.toFixed(4),
            this.config.jellyfish.min_scale.toFixed(4),
            this.config.jellyfish.max_scale.toFixed(4),
        ].join("|");
    }

    private _getEnabledJellyfishProfiles() {
        return Object.values(CreatureProfiles).filter((profile) => {
            if (profile.kind !== "jellyfish") return false;
            if (profile.id === "purple_jellyfish") return this.config.jellyfish.purple;
            if (profile.id === "moon_jellyfish") return this.config.jellyfish.moon;
            return false;
        });
    }

    private _getJellyfishModels() {
        const models: JellyfishModel[] = [];
        this._getEnabledJellyfishProfiles().forEach((profile) => {
            const gltf = AssetLoader_sf.assets[profile.assetName] as GLTF | undefined;
            if (gltf) {
                models.push({ name: profile.assetName, profile, gltf });
                return;
            }
            this._requestJellyfishModel(profile.assetName);
        });
        return models;
    }

    private _requestJellyfishModel(name: string) {
        if (this._jellyfishLoadRequested.has(name)) return;

        this._jellyfishLoadRequested.add(name);
        AssetLoader_sf.loadCreatureModel(name)
            .then(() => {
                this._jellyfishLayoutKey = "";
            })
            .catch((err) => {
                this._jellyfishLoadRequested.delete(name);
                console.warn(`[WorldVisualLab] jellyfish asset failed: ${name}`, err);
            });
    }

    private _createJellyfishMaterial(source: Material): Material {
        const src = source as any;
        const policy = this._getJellyfishMaterialPolicy(source);
        if (!this.config.jellyfish.physical_glass) {
            const material = source.clone?.() ?? source;
            this._applyJellyfishSourceFixes(material, policy);
            this._configureJellyfishMaterial(material);
            return material;
        }

        const material = new MeshPhysicalMaterial({
            name: `${source.name || "jellyfish"}_glass`,
            color: src.color?.clone?.() ?? 0xffffff,
            map: src.map ?? null,
            alphaMap: src.alphaMap ?? null,
            normalMap: policy.stripPbrMaps ? null : src.normalMap ?? null,
            roughnessMap: policy.stripPbrMaps ? null : src.roughnessMap ?? null,
            metalnessMap: policy.stripPbrMaps ? null : src.metalnessMap ?? null,
            emissiveMap: src.emissiveMap ?? null,
            aoMap: src.aoMap ?? null,
            emissive: src.emissive?.clone?.() ?? 0x101833,
            emissiveIntensity: policy.emissiveIntensity,
            roughness: policy.roughness,
            metalness: Math.max(0, Math.min(0.12, Number(src.metalness ?? 0))),
            transmission: 0.54,
            thickness: 0.28,
            ior: 1.12,
            specularIntensity: 0.42,
            transparent: true,
        } as any);

        if (src.normalScale?.clone) {
            (material as any).normalScale = src.normalScale.clone();
        }
        this._configureJellyfishMaterial(material);
        return material;
    }

    private _getJellyfishMaterialPolicy(material: Material) {
        const name = (material.name || "").toLowerCase();
        const isSkin = name.includes("jf_skin");
        const isInside = name.includes("skin_in");
        const isOuter = name.includes("skin_out");
        const isArm = name.includes("arms");
        const isTentacle = name.includes("tentacles");
        const isHeart = name.includes("heart");

        return {
            alphaTest: isHeart ? 0 : this.config.jellyfish.alpha_test,
            emissiveIntensity: isSkin ? 0.34 : 0.08,
            forceSinglePass: isArm || isTentacle,
            opacityScale: isHeart ? 0.58 : isTentacle ? 0.78 : 1,
            roughness: isSkin ? 0.74 : 0.42,
            side: isInside ? BackSide : isArm || isTentacle ? DoubleSide : FrontSide,
            stripPbrMaps: isSkin || isOuter || isInside || isArm || isTentacle,
        };
    }

    private _applyJellyfishSourceFixes(material: Material, policy: ReturnType<WorldVisualLab["_getJellyfishMaterialPolicy"]>) {
        const mat = material as any;
        if (policy.stripPbrMaps) {
            mat.normalMap = null;
            mat.roughnessMap = null;
            mat.metalnessMap = null;
            mat.metalness = 0;
            mat.roughness = policy.roughness;
        }
        if (mat.emissiveIntensity !== undefined) {
            mat.emissiveIntensity = policy.emissiveIntensity;
        }
    }

    private _configureJellyfishMaterial(material: Material) {
        const mat = material as any;
        const policy = this._getJellyfishMaterialPolicy(material);
        mat.transparent = true;
        mat.opacity = this.config.jellyfish.opacity * policy.opacityScale;
        mat.alphaTest = policy.alphaTest;
        mat.depthWrite = this.config.jellyfish.depth_write;
        mat.depthTest = true;
        mat.side = policy.side;
        mat.forceSinglePass = policy.forceSinglePass;
        mat.premultipliedAlpha = false;
        mat.needsUpdate = true;
    }

    private _getJellyfishRenderOrder(material: Material | Material[]) {
        const materials = Array.isArray(material) ? material : [material];
        return Math.min(...materials.map(item => {
            const name = (item.name || "").toLowerCase();
            if (name.includes("skin_in")) return 0;
            if (name.includes("heart")) return 1;
            if (name.includes("arms") || name.includes("tentacles")) return 2;
            if (name.includes("skin_out")) return 3;
            return 2;
        }));
    }

    private _getJellyfishSurfaceLocalY(item: JellyfishInstance, localX: number, localZ: number, waveY: number, scaleFade: number) {
        this._tmpPos.set(
            this._jellyfishRoot.position.x + localX,
            0,
            this._jellyfishRoot.position.z + localZ,
        );
        const surfaceY = this.world.sampleHeightWorld(this._tmpPos);
        const groupY = this._jellyfishRoot.position.y;
        const bottomOffset = item.bottomOffset * scaleFade;
        const minLocalY = surfaceY + this.config.jellyfish.min_height - groupY - bottomOffset;
        const targetLocalY = surfaceY + item.heightOffset + waveY - groupY - bottomOffset;
        return Math.max(minLocalY, targetLocalY);
    }

    private _applyJellyfishMaterialRuntime() {
        if (!this._jellyfish.length) return;
        this._jellyfish.forEach(item => {
            item.root.traverse((obj: any) => {
                if (!obj.material) return;
                if (Array.isArray(obj.material)) {
                    obj.material.forEach((material: Material) => this._configureJellyfishMaterial(material));
                } else {
                    this._configureJellyfishMaterial(obj.material);
                }
            });
        });
    }

    private _ensureJellyfish() {
        const key = this._getJellyfishLayoutKey();
        if (this._jellyfishLayoutKey === key && this._jellyfish.length === this.config.jellyfish.count) return;

        this._disposeJellyfish();
        this._jellyfishLayoutKey = key;
        if (!this._isJellyfishRuntimeEnabled()) return;

        const models = this._getJellyfishModels();
        if (!models.length) {
            this._jellyfishLayoutKey = "";
            return;
        }

        const window = this._getJellyfishWindow();
        const width = window.outerWidth;
        const half = width * 0.5;
        for (let i = 0; i < this.config.jellyfish.count; i++) {
            const model = models[i % models.length];
            const root = cloneSkeleton(model.gltf.scene);
            root.name = `world_visual_lab_${model.profile.id}_${i}`;
            root.traverse((obj: any) => {
                if (!obj.material) return;
                obj.material = Array.isArray(obj.material)
                    ? obj.material.map((material: Material) => this._createJellyfishMaterial(material))
                    : this._createJellyfishMaterial(obj.material);
                obj.renderOrder = 30 + this._getJellyfishRenderOrder(obj.material) + i * 0.001;
            });

            const box = new Box3().setFromObject(root);
            const size = box.getSize(new Vector3());
            const maxSize = Math.max(0.0001, size.x, size.y, size.z);
            const targetSize = this._range(this.config.jellyfish.min_scale, this.config.jellyfish.max_scale, hash01(i, 42));
            const baseScale = targetSize / maxSize;
            root.scale.setScalar(baseScale);
            const scaledBox = new Box3().setFromObject(root);
            const bottomOffset = scaledBox.min.y;

            const baseX = hash01(i, 31) * width - half;
            const baseZ = hash01(i, 32) * width - half;
            this._tmpPos.set(baseX + this._worldAnchor.x, 0, baseZ + this._worldAnchor.z);
            const surfaceY = this.world.sampleHeightWorld(this._tmpPos);
            const heightOffset = this._range(this.config.jellyfish.min_height, this.config.jellyfish.max_height, hash01(i, 33));
            const baseY = surfaceY + heightOffset - this._worldAnchor.y - bottomOffset;
            root.position.set(baseX, baseY, baseZ);
            root.rotation.y = hash01(i, 34) * Math.PI * 2;
            this._jellyfishRoot.add(root);

            const mixer = model.gltf.animations?.length ? new AnimationMixer(root) : null;
            if (mixer) {
                const clip = model.gltf.animations[i % model.gltf.animations.length];
                mixer.clipAction(clip).reset().play();
            }

            this._jellyfish.push({
                root,
                mixer,
                baseX,
                baseZ,
                heightOffset,
                bottomOffset,
                baseScale: root.scale.x,
                seed: hash01(i, 35),
            });
        }
    }

    private _updateJellyfish(delta: number, elapsed: number, flow: Vector3) {
        this._jellyfishRoot.visible = this._isJellyfishRuntimeEnabled();
        if (!this._jellyfishRoot.visible) return;

        const flowK = this.config.jellyfish.flow_follow;
        this._jellyfishRoot.position.set(
            this._worldAnchor.x + flow.x * flowK,
            this._worldAnchor.y,
            this._worldAnchor.z + flow.z * flowK,
        );
        const window = this._getJellyfishWindow();
        const width = Math.max(1, window.outerWidth);

        this._jellyfish.forEach((item, index) => {
            item.mixer?.update(delta * this.config.jellyfish.speed);
            const phase = elapsed * (0.22 + item.seed * 0.31) + item.seed * Math.PI * 2;
            const swimX = Math.sin(phase * 0.61 + index) * width * 0.018;
            const swimZ = Math.cos(phase * 0.47 + index * 0.37) * width * 0.018;
            const localX = this._wrapCentered(item.baseX + swimX, width);
            const localZ = this._wrapCentered(item.baseZ + swimZ, width);
            const waveY = Math.sin(phase) * this.config.jellyfish.bob;
            const scaleFade = this._getWindowFade(localX, localZ, window);
            item.root.position.x = localX;
            item.root.position.z = localZ;
            item.root.position.y = this._getJellyfishSurfaceLocalY(item, localX, localZ, waveY, scaleFade);
            item.root.visible = scaleFade > 0.002;
            item.root.scale.setScalar(item.baseScale * Math.max(0.001, scaleFade));
            item.root.rotation.y += delta * (0.018 + item.seed * 0.035);
        });
    }

    private _disposeJellyfish() {
        this._jellyfish.forEach(item => {
            item.mixer?.stopAllAction();
            item.root.traverse((obj: any) => {
                if (!obj.material) return;
                const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
                materials.forEach((material: Material) => material.dispose?.());
            });
            item.root.removeFromParent();
        });
        this._jellyfish = [];
        this._jellyfishRoot.clear();
        this._jellyfishRoot.visible = false;
    }

    private _getSoftPointTexture() {
        if (WorldVisualLab._softPointTexture) return WorldVisualLab._softPointTexture;
        if (typeof document === "undefined") return null;

        const canvas = document.createElement("canvas");
        canvas.width = 64;
        canvas.height = 64;
        const ctx = canvas.getContext("2d");
        if (!ctx) return null;

        const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 31);
        gradient.addColorStop(0, "rgba(255,255,255,1)");
        gradient.addColorStop(0.32, "rgba(255,255,255,0.75)");
        gradient.addColorStop(0.72, "rgba(255,255,255,0.16)");
        gradient.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, 64, 64);

        WorldVisualLab._softPointTexture = new CanvasTexture(canvas);
        return WorldVisualLab._softPointTexture;
    }

    private _getCloudNoiseTexture() {
        if (WorldVisualLab._cloudNoiseTexture) return WorldVisualLab._cloudNoiseTexture;

        const size = 256;
        const data = new Uint8Array(size * size * 4);
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const index = (y * size + x) * 4;
                const base = x + y * size;
                const n0 = hash01(base, 101);
                const n1 = hash01(base, 211);
                const n2 = hash01(base, 307);
                const n3 = hash01(base, 419);
                data[index] = Math.floor(n0 * 255);
                data[index + 1] = Math.floor(n1 * 255);
                data[index + 2] = Math.floor(n2 * 255);
                data[index + 3] = Math.floor(n3 * 255);
            }
        }

        const texture = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
        texture.wrapS = RepeatWrapping;
        texture.wrapT = RepeatWrapping;
        texture.minFilter = LinearFilter;
        texture.magFilter = LinearFilter;
        texture.needsUpdate = true;
        WorldVisualLab._cloudNoiseTexture = texture;
        return texture;
    }

    private _getCloudDitherTexture() {
        if (WorldVisualLab._cloudDitherTexture) return WorldVisualLab._cloudDitherTexture;

        const size = 64;
        const data = new Uint8Array(size * size * 4);
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const index = (y * size + x) * 4;
                const checker = ((x & 1) ^ (y & 1)) * 0.21;
                const n = Math.max(0, Math.min(1, hash01(x + y * size, 733) * 0.79 + checker));
                const v = Math.floor(n * 255);
                data[index] = v;
                data[index + 1] = v;
                data[index + 2] = v;
                data[index + 3] = 255;
            }
        }

        const texture = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
        texture.wrapS = RepeatWrapping;
        texture.wrapT = RepeatWrapping;
        texture.minFilter = LinearFilter;
        texture.magFilter = LinearFilter;
        texture.needsUpdate = true;
        WorldVisualLab._cloudDitherTexture = texture;
        return texture;
    }

    private _markLayoutDirty() {
        this._cloudLayoutKey = "";
        this._dustLayoutKey = "";
        this._jellyfishLayoutKey = "";
        this._treeCalibrationLab?.markDirty();
    }

    private _isJellyfishRuntimeEnabled() {
        return this.config.enabled
            && this.config.jellyfish.enabled
            && this.config.jellyfish.count > 0
            && (this.config.jellyfish.purple || this.config.jellyfish.moon);
    }

    private _isRuntimeVisible() {
        return this.config.enabled
            || this.config.trees.enabled
            || this.config.trees.lod_debug
            || this.config.trees.calibration.enabled
            || this._isJellyfishRuntimeEnabled();
    }

    private _syncTreeCalibrationEditor() {
        const selected = getTreeSpeciesCatalogItem(this.config.trees.calibration.selected_species);
        const preset = this.config.trees.species[selected.id];
        if (!preset) return;
        Object.assign(this._treeCalibrationEditor, preset);
        this._treeCalibrationEditor.native_height_m = selected.nativeHeight;
        this._treeCalibrationEditor.result_height_m = preset.target_height_m * preset.individual_scale;
        const metersPerUnit = Math.max(0.001, this.config.trees.calibration.meters_per_world_unit);
        this._treeCalibrationEditor.runtime_scale = (
            preset.target_height_m / metersPerUnit / Math.max(0.0001, selected.nativeHeight) * preset.individual_scale
        );
    }

    private _commitTreeCalibrationEditor() {
        const id = getTreeSpeciesCatalogItem(this.config.trees.calibration.selected_species).id;
        const preset = this.config.trees.species[id];
        if (!preset) return;
        Object.assign(preset, {
            enabled: this._treeCalibrationEditor.enabled,
            calibrated: this._treeCalibrationEditor.calibrated,
            target_height_m: this._treeCalibrationEditor.target_height_m,
            individual_scale: this._treeCalibrationEditor.individual_scale,
            generation_scale_min: this._treeCalibrationEditor.generation_scale_min,
            generation_scale_max: this._treeCalibrationEditor.generation_scale_max,
            root_offset_m: this._treeCalibrationEditor.root_offset_m,
        });
        this.saveConfig();
        this._syncTreeCalibrationEditor();
        this._treeCalibrationLab.markDirty();
    }

    private _selectTreeSpeciesRelative(direction: number) {
        const current = getTreeSpeciesIndex(this.config.trees.calibration.selected_species);
        const next = (current + direction + TREE_SPECIES_CATALOG.length) % TREE_SPECIES_CATALOG.length;
        this.config.trees.calibration.selected_species = TREE_SPECIES_CATALOG[next].id;
        this.saveConfig();
        this._syncTreeCalibrationEditor();
        this._treeCalibrationLab.markDirty();
        options.gui?.refresh();
    }

    private _resetSelectedTreeCalibration() {
        const id = getTreeSpeciesCatalogItem(this.config.trees.calibration.selected_species).id;
        Object.assign(this.config.trees.species[id], createWorldVisualLabConfig().trees.species[id]);
        this.saveConfig();
        this._syncTreeCalibrationEditor();
        this._treeCalibrationLab.markDirty();
        options.gui?.refresh();
    }

    private _getChunkSize() {
        return Math.max(
            1,
            Number(this.world.getChunkWindowState(this._treeWindowState).chunkSize) || 1,
        );
    }

    private _fitWorldWindowToTreeLod() {
        const requiredRadius = Math.max(0, this.config.trees.far_chunks + this.config.trees.preload_chunks);
        return this.world.ensureMinimumChunkRadius(requiredRadius);
    }

    private _getFadeChSize(value: unknown) {
        const n = Number(value);
        if (!Number.isFinite(n)) return 0;
        return Math.max(0, Math.min(31, Math.floor(n)));
    }

    private _getLayerWindow(chSize: number, fadeChSize: number, spread: number): VisualLayerWindow {
        const spreadK = Math.max(0.01, Math.min(1, Number(spread) || 1));
        const innerChSize = normalizeChSize(chSize, 1);
        const fadeCh = this._getFadeChSize(fadeChSize);
        const chunkSize = this._getChunkSize();
        const innerWidth = Math.max(1, this.world.getWindowWidth(innerChSize) * spreadK);
        const effectiveInnerChSize = Math.max(1, innerWidth / Math.max(0.0001, chunkSize * spreadK));
        const outerWidth = Math.max(innerWidth, chunkSize * (effectiveInnerChSize + fadeCh) * spreadK);
        return {
            innerWidth,
            outerWidth,
            fadeWidth: Math.max(0.0001, (outerWidth - innerWidth) * 0.5),
        };
    }

    private _getWindowFade(localX: number, localZ: number, window: VisualLayerWindow) {
        const edgeDistance = Math.max(Math.abs(localX), Math.abs(localZ));
        const innerHalf = window.innerWidth * 0.5;
        const outerHalf = window.outerWidth * 0.5;
        if (edgeDistance <= innerHalf) return 1;
        if (edgeDistance >= outerHalf) return 0;
        return smoothstep(0, 1, (outerHalf - edgeDistance) / window.fadeWidth);
    }

    private _getCloudWidth() {
        return this._getCloudWindow().outerWidth;
    }

    private _getDustWidth() {
        return this._getDustWindow().outerWidth;
    }

    private _getJellyfishWidth() {
        return this._getJellyfishWindow().outerWidth;
    }

    private _getTreeWidth() {
        return (this.config.trees.far_chunks + this.config.trees.preload_chunks) * 2 * this._getChunkSize()
            + this._getChunkSize();
    }

    private _getCloudWindow() {
        return this._getLayerWindow(this.config.clouds.ch_size, this.config.clouds.fade_ch_size, this.config.clouds.spread);
    }

    private _getDustWindow() {
        return this._getLayerWindow(this.config.dust.ch_size, this.config.dust.fade_ch_size, this.config.dust.spread);
    }

    private _getJellyfishWindow() {
        return this._getLayerWindow(this.config.jellyfish.ch_size, this.config.jellyfish.fade_ch_size, this.config.jellyfish.spread);
    }

    private _range(min: number, max: number, k: number) {
        const lo = Math.min(min, max);
        const hi = Math.max(min, max);
        return lo + (hi - lo) * Math.max(0, Math.min(1, k));
    }

    private _wrapCentered(value: number, size: number) {
        const safeSize = Math.max(0.0001, size);
        return ((value + safeSize * 0.5) % safeSize + safeSize) % safeSize - safeSize * 0.5;
    }

    private _resolveHeroVelocity(delta: number, heroPos: Vector3 | null, heroVelocity: Vector3 | null) {
        if (heroVelocity) {
            this._heroVelocity.copy(heroVelocity);
        } else if (heroPos && this._hasPrevHeroPos && delta > 0.000001) {
            this._heroVelocity.copy(heroPos).sub(this._prevHeroPos).multiplyScalar(1 / delta);
        } else {
            this._heroVelocity.set(0, 0, 0);
        }

        if (heroPos) {
            this._prevHeroPos.copy(heroPos);
            this._hasPrevHeroPos = true;
        } else {
            this._hasPrevHeroPos = false;
        }

        return this._heroVelocity;
    }

    private _pushDustColor(target: number[], seed: number, near: number, energy: number) {
        const color = this._dustColor(seed, near, energy);
        target.push(color.x, color.y, color.z);
    }

    private _setDustColor(target: Float32Array, index: number, seed: number, near: number, energy: number) {
        const color = this._dustColor(seed, near, energy);
        const stride = index * 3;
        target[stride] = color.x;
        target[stride + 1] = color.y;
        target[stride + 2] = color.z;
    }

    private _dustColor(seed: number, near: number, energy: number) {
        const colorMix = this.config.dust.color_mix;
        const paletteA = this._tmpColorA.set(0.35, 0.88, 1.0);
        const paletteB = this._tmpColorB.set(0.98, 0.72, 0.32);
        const paletteC = this._tmpColorC.set(0.72, 0.48, 1.0);
        const k1 = smoothstep(0.05, 0.62, seed);
        const k2 = smoothstep(0.45, 1.0, seed);
        paletteA.lerp(paletteB, k1 * colorMix).lerp(paletteC, k2 * 0.55 * colorMix);
        paletteA.lerp(this._tmpColorHot.set(0.88, 0.97, 1.0), Math.min(1, near) * 0.42);
        paletteA.lerp(this._tmpColorHot.set(1.0, 0.72, 0.28), Math.min(1, energy) * 0.52);
        return paletteA;
    }
}
