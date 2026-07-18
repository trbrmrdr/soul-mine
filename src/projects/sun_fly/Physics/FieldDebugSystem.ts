import { Group, Vector2, Vector3 } from "three";
import { FolderApi } from "tweakpane";

import {
    addConfigDebugToggle,
    addConfigDescriptionList,
    addConfigResetButton,
    addLabeledSectionBlade,
    type DebugLegendItem,
} from "../../../base/tweakpane/TweakpaneTools";
import { WorldField } from "../Components/WorldField/WorldField";
import { FieldDebugConfig, createFieldDebugConfig, createFieldDebugDefaults, normalizeFieldDebugConfig, saveFieldDebugConfig } from "./FieldDebugConfig";
import { computeFieldLayerOffset } from "./FieldDebugLayerMath";
import {
    FIELD_DEBUG_CAPTURE_LEGEND,
    FIELD_DEBUG_CHUNK_INFO,
    FIELD_DEBUG_CHUNK_LAYOUT_INFO,
    FIELD_DEBUG_COLLIDER_LEGEND,
    FIELD_DEBUG_CORE_LEGEND,
    FIELD_DEBUG_FOCUS_INFO,
    FIELD_DEBUG_FOCUS_LEGEND,
    FIELD_DEBUG_FOLLOW_LEGEND,
    FIELD_DEBUG_GUI,
    FIELD_DEBUG_LAYER_LEGEND,
    FIELD_DEBUG_NEAR_LEGEND,
    FIELD_DEBUG_SURFACE_INFO,
    FIELD_DEBUG_WORLD_PHYSICS_LEGEND,
    FIELD_DEBUG_VECTOR_INFO,
} from "./FieldDebugGuiMeta";
import { options } from "../options";
import { FieldDebugLayout } from "./FieldDebugLayout";
import { FieldFocusHistoryVolume } from "./FieldFocusHistoryVolume";
import { FieldProfile } from "./FieldSample";
import { FieldNodeChunkState, FieldNodeVolume } from "./FieldNodeVolume";
import { FieldSurfaceChunkSnapshot, FieldSurfaceLayerRenderer } from "./FieldSurfaceLayerRenderer";
import { FieldVectorBufferRenderer } from "./FieldVectorBufferRenderer";
import type { SpaceFieldConsumerDebugState } from "./SpaceFieldContracts";

type FieldDebugSurfaceRuntime = {
    debug_extent: number;
    debug_thickness: number;
};

type FieldDebugFocusRuntime = {
    sector_x: number;
    sector_y: number;
    sector_z: number;
    layer_a: number;
    layer_b: number;
};

type FieldDebugFocusState = {
    hero_local: Vector3;
    hero_local_y: number;
    boundary_local_y: number;
    vectors: SpaceFieldConsumerDebugState["vectors"];
    mode: SpaceFieldConsumerDebugState["mode"];
};

export type FieldDebugGuiMounts = {
    rootFolder: FolderApi;
    coreFolder: FolderApi;
    worldPhysicsFolder: FolderApi;
    nearFolder: FolderApi;
    colliderFolder: FolderApi;
    captureFolder: FolderApi;
    layerFolder: FolderApi;
    followFolder: FolderApi;
};

const _tmpHeroField = new Vector2();
const _tmpHeroLocal = new Vector3();

const FIELD_DEBUG_LEGEND_CHANNELS: Readonly<Record<string, keyof FieldDebugConfig>> = {
    chunk_bounds: "show_chunk_bounds",
    sub_chunks: "show_sub_chunks",
    surface_layers: "surface_enable",
    nodes: "vectors_enable",
    gravity: "show_gravity",
    flow: "show_flow",
    hold: "show_hold",
    drag: "show_drag",
    boundary: "show_boundary",
    slope: "show_slope",
    focus_bounds: "focus_sector_box",
    focus_surface: "focus_layer",
    focus_field_vectors: "focus_vectors",
    focus_consumer_vectors: "focus_hero_vectors",
    applied_gravity: "show_applied_gravity",
    applied_flow: "show_applied_flow",
    applied_hold: "show_applied_hold",
    applied_drag: "show_applied_drag",
    applied_boundary: "show_applied_boundary",
    applied_slope: "show_applied_slope",
};

export class FieldDebugSystem extends Group {
    readonly worldField: WorldField;
    readonly config: FieldDebugConfig;

    private readonly _layout: FieldDebugLayout;
    private readonly _volume: FieldNodeVolume;
    private readonly _surfaceRenderer: FieldSurfaceLayerRenderer;
    private readonly _vectorRenderer = new FieldVectorBufferRenderer();
    private readonly _focusHistory = new FieldFocusHistoryVolume();
    private readonly _tmpRootShift = new Vector3();
    private _effectiveRenderPadding = 0;
    private _debugWasVisible = false;
    private readonly _surfaceRuntime: FieldDebugSurfaceRuntime = {
        debug_extent: 0.4,
        debug_thickness: 0.8,
    };
    private readonly _focusRuntime: FieldDebugFocusRuntime = {
        sector_x: 0,
        sector_y: 0,
        sector_z: 0,
        layer_a: 0,
        layer_b: 0,
    };
    private readonly _focusState: FieldDebugFocusState = {
        hero_local: new Vector3(),
        hero_local_y: 0,
        boundary_local_y: 0,
        vectors: [],
        mode: undefined,
    };
    private _guiRoot: FolderApi | null = null;
    private _chunkLayoutGuiFolder: FolderApi | null = null;
    private readonly _profileProvider: () => FieldProfile | null | undefined;
    private readonly _focusProvider: () => SpaceFieldConsumerDebugState | null | undefined;
    private readonly _anchorProvider: () => Vector3 | null | undefined;

    constructor(
        worldField: WorldField,
        profileProvider: () => FieldProfile | null | undefined,
        anchorProvider: () => Vector3 | null | undefined = () => null,
        focusProvider: () => SpaceFieldConsumerDebugState | null | undefined = () => null,
    ) {
        super();
        this.name = "FieldDebugSystem";
        this.worldField = worldField;
        this.config = createFieldDebugConfig(worldField);
        this._profileProvider = profileProvider;
        this._focusProvider = focusProvider;
        this._anchorProvider = anchorProvider;
        this._layout = new FieldDebugLayout(worldField, anchorProvider);
        this._volume = new FieldNodeVolume(worldField, profileProvider, anchorProvider);
        this._surfaceRenderer = new FieldSurfaceLayerRenderer(worldField);

        this.add(this._surfaceRenderer, this._vectorRenderer);
    }

    applyChunkGuiConfig() {
        normalizeFieldDebugConfig(this.worldField, this.config);
        saveFieldDebugConfig(this.worldField, this.config);
        (options.gui as any)?.refresh?.();
    }

    applyRuntimeConfig() {
        normalizeFieldDebugConfig(this.worldField, this.config);
    }

    get chunkLayoutGuiFolder() {
        return this._chunkLayoutGuiFolder;
    }

    addChunkLayoutGui(folder: FolderApi) {
        this._chunkLayoutGuiFolder ??= folder;
        const onChange = () => this.applyChunkGuiConfig();
        addConfigDescriptionList({
            folder,
            expanded: false,
            items: [...FIELD_DEBUG_CHUNK_LAYOUT_INFO, ...FIELD_DEBUG_CHUNK_INFO],
        });
        addConfigDebugToggle({
            folder,
            model: this.config as unknown as Record<string, any>,
            key: "chunk_enable",
            title: "D",
            tooltip: "Field chunk carrier debug",
            legend: this._bindLegendChannels(FIELD_DEBUG_CORE_LEGEND, onChange),
            onChange,
        });
        addConfigResetButton({
            folder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => {
                const defaults = createFieldDebugDefaults(this.worldField);
                return {
                    chunk_enable: defaults.chunk_enable,
                    surface_enable: defaults.surface_enable,
                    vectors_enable: defaults.vectors_enable,
                    render_chunk_window: defaults.render_chunk_window,
                    render_chunk_resolution: defaults.render_chunk_resolution,
                    render_chunk_padding: defaults.render_chunk_padding,
                    show_chunk_bounds: defaults.show_chunk_bounds,
                    show_sub_chunks: defaults.show_sub_chunks,
                    vector_chunk_window: defaults.vector_chunk_window,
                };
            },
            tooltip: "Reset Field Debug Chunk Layout",
            onReset: onChange,
        });
        addLabeledSectionBlade({ folder, title: "Surface budget", accent: FIELD_DEBUG_GUI.accent });
        folder.addInput(this.config, "render_chunk_window", { label: "surface window", min: 1, max: 31, step: 2 }).on("change", onChange);
        folder.addInput(this.config, "render_chunk_resolution", { label: "surface resolution", min: 2, max: 256, step: 1 }).on("change", onChange);
        folder.addInput(this.config, "render_chunk_padding", { label: "debug preload", min: 0, max: 8, step: 1 }).on("change", onChange);

        addLabeledSectionBlade({ folder, title: "Vector budget", accent: FIELD_DEBUG_GUI.accent });
        folder.addInput(this.config, "vector_chunk_window", { label: "vector window", min: 1, max: 15, step: 2 }).on("change", onChange);
        return folder;
    }

    private _bindLegendChannels(
        legend: readonly DebugLegendItem[],
        onChange: () => void,
    ): DebugLegendItem[] {
        return legend.map((item) => {
            const key = FIELD_DEBUG_LEGEND_CHANNELS[item.id];
            if (!key) return item;
            return {
                ...item,
                channel: {
                    isEnabled: () => this.config[key] !== false,
                    setEnabled: (enabled: boolean) => {
                        (this.config as unknown as Record<string, any>)[key] = enabled;
                        onChange();
                    },
                },
            };
        });
    }

    initGUI(mounts: FieldDebugGuiMounts) {
        if (this._guiRoot) return this._guiRoot;

        const folder = this._guiRoot = mounts.rootFolder;
        const onChange = () => this.applyChunkGuiConfig();
        const addReset = (targetFolder: FolderApi, keys: readonly (keyof FieldDebugConfig)[], tooltip: string) => {
            addConfigResetButton({
                folder: targetFolder,
                target: this.config as unknown as Record<string, any>,
                getDefaults: () => {
                    const defaults = createFieldDebugDefaults(this.worldField);
                    return keys.reduce<Record<string, any>>((result, key) => {
                        result[key] = defaults[key];
                        return result;
                    }, {});
                },
                tooltip,
                onReset: onChange,
            });
        };

        this._addLocalDebugToggle(mounts.coreFolder, "chunk_enable", FIELD_DEBUG_CORE_LEGEND, "Core Field diagnostics", onChange);
        this._addLocalDebugToggle(mounts.worldPhysicsFolder, "world_physics_enable", FIELD_DEBUG_WORLD_PHYSICS_LEGEND, "World Physics diagnostics", onChange);
        this._addLocalDebugToggle(mounts.nearFolder, "near_enable", FIELD_DEBUG_NEAR_LEGEND, "Near Field legacy diagnostics", onChange);
        this._addLocalDebugToggle(mounts.colliderFolder, "collider_enable", FIELD_DEBUG_COLLIDER_LEGEND, "Collider diagnostics", onChange);
        this._addLocalDebugToggle(mounts.captureFolder, "capture_enable", FIELD_DEBUG_CAPTURE_LEGEND, "Surface capture diagnostics", onChange);
        this._addLocalDebugToggle(mounts.layerFolder, "layer_enable", FIELD_DEBUG_LAYER_LEGEND, "Layer hold diagnostics", onChange);
        this._addLocalDebugToggle(mounts.followFolder, "surface_follow_enable", FIELD_DEBUG_FOLLOW_LEGEND, "Surface follow diagnostics", onChange);

        const debugFolder = folder.addFolder({
            title: "Debug rendering",
            expanded: false,
        });
        addConfigDescriptionList({
            folder: debugFolder,
            expanded: false,
            items: [
                {
                    name: "diagnostic only",
                    desc: "Этот раздел настраивает только world-debug Space Field. Он читает существующие profile/sample/consumer snapshots и не участвует в движении героя.",
                },
                ...FIELD_DEBUG_SURFACE_INFO,
                ...FIELD_DEBUG_VECTOR_INFO,
            ],
        });
        addConfigResetButton({
            folder: debugFolder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => createFieldDebugDefaults(this.worldField) as unknown as Record<string, any>,
            tooltip: "Reset Space Field diagnostics",
            onReset: onChange,
        });

        addLabeledSectionBlade({ folder: debugFolder, title: "Surface style", accent: FIELD_DEBUG_GUI.accent });
        debugFolder.addInput(this.config, "surface_wireframe", { label: "wireframe" }).on("change", onChange);
        debugFolder.addInput(this.config, "surface_layer_count", { label: "layers", min: 1, max: 12, step: 1 }).on("change", onChange);
        debugFolder.addInput(this.config, "field_extent_mul", { label: "extend", min: 0, max: 20, step: 0.01 }).on("change", onChange);
        debugFolder.addInput(this.config, "surface_opacity", { label: "surface_op", min: 0.01, max: 1, step: 0.01 }).on("change", onChange);

        addLabeledSectionBlade({ folder: debugFolder, title: "Dense data budget", accent: FIELD_DEBUG_GUI.accent });
        debugFolder.addInput(this.config, "sample_resolution", { label: "sample_res", min: 1, max: 32, step: 1 }).on("change", onChange);
        debugFolder.addInput(this.config, "sample_node_budget", { label: "node_budget", min: 4096, max: 524288, step: 4096 }).on("change", onChange);
        debugFolder.addInput(this.config, "vector_chunk_window", { label: "vector_window", min: 1, max: 15, step: 2 }).on("change", onChange);
        debugFolder.addInput(this.config, "vector_scale", { label: "vec_scale", min: 0, max: 4, step: 0.001 }).on("change", onChange);
        debugFolder.addInput(this.config, "vector_band", { label: "vec_band", min: 0, max: 10, step: 0.01 }).on("change", onChange);
        debugFolder.addInput(this.config, "point_size", { label: "point_size", min: 0.001, max: 0.2, step: 0.001 }).on("change", onChange);

        const focusFolder = debugFolder.addFolder({
            title: "Focus history",
            expanded: false,
        });
        focusFolder.addInput(this.config, "focus_dim", { label: "dim", min: 0.02, max: 1, step: 0.01 }).on("change", onChange);
        focusFolder.addInput(this.config, "focus_fade_t", { label: "fade_t", min: 0, max: 5, step: 0.01 }).on("change", onChange);
        focusFolder.addInput(this.config, "focus_surface_opacity", { label: "surf_op", min: 0.02, max: 1, step: 0.01 }).on("change", onChange);
        focusFolder.addInput(this.config, "focus_surface_radius", { label: "surface_r", min: 0, max: 8, step: 1 }).on("change", onChange);
        focusFolder.addInput(this.config, "focus_vector_radius", { label: "vector_r", min: 0, max: 8, step: 1 }).on("change", onChange);
        focusFolder.addInput(this.config, "focus_vector_thickness", { label: "vec_thick", min: 0.25, max: 8, step: 0.05 }).on("change", onChange);
        focusFolder.addInput(this.config, "focus_history_limit", { label: "history_cap", min: 1, max: 512, step: 1 }).on("change", onChange);
        focusFolder.addInput(this.config, "focus_vector_limit", { label: "vectors/cell", min: 1, max: 64, step: 1 }).on("change", onChange);
        focusFolder.addButton({ title: "arcade focus" }).on("click", () => {
            this._applyArcadeFocusPreset();
            onChange();
            options.gui?.refresh();
        });
        addConfigDescriptionList({
            folder: focusFolder,
            expanded: false,
            items: FIELD_DEBUG_FOCUS_INFO,
        });
        addConfigDebugToggle({
            folder: focusFolder,
            model: this.config as unknown as Record<string, any>,
            key: "focus_enable",
            title: "D",
            tooltip: "Field focus debug",
            legend: this._bindLegendChannels(FIELD_DEBUG_FOCUS_LEGEND, onChange),
            onChange,
        });
        addReset(
            focusFolder,
            ["focus_enable", "focus_layer", "focus_vectors", "focus_hero_vectors", "focus_sector_box", "focus_dim", "focus_fade_t", "focus_surface_opacity", "focus_surface_radius", "focus_vector_radius", "focus_vector_thickness", "focus_history_limit", "focus_vector_limit"],
            "Reset Field focus debug",
        );

        return folder;
    }

    private _addLocalDebugToggle(
        folder: FolderApi,
        key: keyof FieldDebugConfig,
        legend: readonly DebugLegendItem[],
        tooltip: string,
        onChange: () => void,
    ) {
        addConfigDebugToggle({
            folder,
            model: this.config as unknown as Record<string, any>,
            key,
            title: "D",
            tooltip,
            legend: this._bindLegendChannels(legend, onChange),
            onChange,
        });
    }

    private _applyArcadeFocusPreset() {
        this.config.chunk_enable = false;
        this.config.surface_enable = true;
        this.config.vectors_enable = false;
        this.config.focus_enable = true;
        this.config.capture_enable = true;
        this.config.layer_enable = true;
        this.config.surface_follow_enable = true;
        this.config.focus_layer = true;
        this.config.focus_vectors = false;
        this.config.focus_hero_vectors = true;
        this.config.focus_sector_box = false;
        this.config.focus_surface_radius = 2;
        this.config.focus_vector_radius = 0;
        this.config.focus_vector_thickness = 2;
        this.config.show_gravity = false;
        this.config.show_flow = true;
        this.config.show_hold = true;
        this.config.show_drag = false;
        this.config.show_boundary = false;
        this.config.show_slope = true;
        this.config.show_applied_flow = true;
        this.config.show_applied_hold = true;
        this.config.show_applied_slope = true;
        this.config.show_total = false;
        this.config.surface_layer_count = Math.max(3, this.config.surface_layer_count);
        this.config.sample_resolution = Math.min(2, Math.max(1, this.config.sample_resolution));
        this.config.vector_chunk_window = 1;
    }

    update() {
        const coreActive = this.config.chunk_enable;
        const anyOwnerActive = this.config.world_physics_enable
            || this.config.near_enable
            || this.config.collider_enable
            || this.config.capture_enable
            || this.config.layer_enable
            || this.config.surface_follow_enable;
        const isVisible = coreActive || anyOwnerActive || this.config.focus_enable;
        this.visible = isVisible;
        if (!isVisible) {
            this._surfaceRenderer.visible = false;
            this._vectorRenderer.visible = false;
            if (this._debugWasVisible) this._focusHistory.clear();
            this._debugWasVisible = false;
            return;
        }
        this._debugWasVisible = true;

        const plannedSurfaceActive = coreActive && this.config.surface_enable;
        const plannedNodesActive = coreActive && this.config.vectors_enable;
        const plannedBoundsActive = coreActive
            && (this.config.show_chunk_bounds || this.config.show_sub_chunks);
        const activeGravity = this.config.world_physics_enable && this.config.show_gravity;
        const activeFlow = (this.config.capture_enable || this.config.surface_follow_enable) && this.config.show_flow;
        const activeHold = (this.config.near_enable || this.config.layer_enable) && this.config.show_hold;
        const activeDrag = (this.config.near_enable || this.config.surface_follow_enable) && this.config.show_drag;
        const activeBoundary = this.config.collider_enable && this.config.show_boundary;
        const activeSlope = this.config.surface_follow_enable && this.config.show_slope;
        const activeVectors = activeGravity || activeFlow || activeHold || activeDrag || activeBoundary || activeSlope;
        const appliedActive = (this.config.world_physics_enable && this.config.show_applied_gravity)
            || ((this.config.capture_enable || this.config.surface_follow_enable) && this.config.show_applied_flow)
            || ((this.config.near_enable || this.config.layer_enable) && this.config.show_applied_hold)
            || ((this.config.near_enable || this.config.surface_follow_enable) && this.config.show_applied_drag)
            || (this.config.collider_enable && this.config.show_applied_boundary)
            || (this.config.surface_follow_enable && this.config.show_applied_slope);
        const focusActive = this.config.focus_enable;
        const focusSurfaceActive = focusActive && this.config.focus_layer;
        const focusVectorActive = focusActive
            && (this.config.focus_vectors || this.config.focus_hero_vectors || this.config.focus_sector_box);
        const focusRenderActive = focusSurfaceActive || focusVectorActive;
        const surfaceRendererActive = plannedSurfaceActive || focusSurfaceActive;
        const vectorRendererActive = plannedBoundsActive
            || plannedNodesActive
            || activeVectors
            || appliedActive
            || focusVectorActive;
        if (!surfaceRendererActive && !vectorRendererActive) {
            this._surfaceRenderer.visible = false;
            this._vectorRenderer.visible = false;
            this._focusHistory.clear();
            return;
        }

        this._updateRootTransform();
        this._updateChunkRuntime();
        this._updateSurfaceRuntime();

        if (surfaceRendererActive) {
            this._surfaceRenderer.updateFromWorld({
                show_surface_layers: true,
                render_chunk_resolution: this.config.render_chunk_resolution,
                render_chunk_window: this.config.render_chunk_window,
                render_chunk_padding: this.config.render_chunk_padding,
                surface_wireframe: this.config.surface_wireframe,
                surface_layer_count: this.config.surface_layer_count,
                field_extent: this._surfaceRuntime.debug_extent,
                surface_opacity: this.config.surface_opacity,
                focus_enable: false,
                focus_layer: false,
                focus_dim: this.config.focus_dim,
                focus_surface_opacity: this.config.focus_surface_opacity,
                focus_surface_radius: 0,
                focus_chunk_x: 0,
                focus_chunk_z: 0,
                focus_sector_size: 0,
                focus_sector_x: 0,
                focus_sector_z: 0,
                focus_sector_min_x: 0,
                focus_sector_min_z: 0,
                focus_hero_local_y: 0,
                focus_boundary_local_y: 0,
                focus_layer_a: 0,
                focus_layer_b: 0,
                focus_sector_resolution: 2,
            });
        } else {
            this._surfaceRenderer.visible = false;
        }

        const centerChunkX = surfaceRendererActive
            ? this._surfaceRenderer.getRenderCenterChunkX()
            : this.worldField.chunkDebug.centerChunkX;
        const centerChunkZ = surfaceRendererActive
            ? this._surfaceRenderer.getRenderCenterChunkZ()
            : this.worldField.chunkDebug.centerChunkZ;

        this._layout.update({
            center_chunk_x: centerChunkX,
            center_chunk_z: centerChunkZ,
            vector_chunk_window: this.config.vector_chunk_window,
            vector_debug_thickness: this._surfaceRuntime.debug_thickness,
        });
        const layout = this._layout.getState();
        const volumeActive = plannedNodesActive || activeVectors || focusRenderActive;
        if (volumeActive) {
            this._volume.update({
                chunk_size: layout.vector_chunk_size,
                chunk_window_xz: layout.vector_chunk_window,
                volume_size_y: layout.vector_size_y,
                sample_resolution: this.config.sample_resolution,
                target_center_field_x: layout.center_field_x,
                target_center_local_y: layout.center_local_y,
                target_center_field_z: layout.center_field_z,
                stream_batch_layers: Math.max(1, (this._effectiveRenderPadding + 1) * 2),
                max_nodes: this.config.sample_node_budget,
            });
        }

        const consumerStateActive = appliedActive || focusRenderActive;
        const focus = consumerStateActive
            ? this._updateFocusRuntime(this._volume.getChunkState())
            : null;
        this._focusHistory.update({
            enabled: focusRenderActive,
            time: this.worldField.time,
            fade_t: this.config.focus_fade_t,
            sector_x: this._focusRuntime.sector_x,
            sector_y: this._focusRuntime.sector_y,
            sector_z: this._focusRuntime.sector_z,
            layer_a: this._focusRuntime.layer_a,
            layer_b: this._focusRuntime.layer_b,
            hero_vectors: this.config.focus_hero_vectors ? (focus?.vectors ?? []) : [],
            max_entries: this.config.focus_history_limit,
            max_vectors: this.config.focus_vector_limit,
        });
        const surfaceHistory = focusSurfaceActive
            ? this._focusHistory.getSurfaceEntries(this.worldField.time, this.config.focus_fade_t)
            : [];
        const vectorHistory = focusVectorActive
            ? this._focusHistory.getVectorEntries(this.worldField.time, this.config.focus_fade_t)
            : [];
        if (surfaceRendererActive) {
            this._surfaceRenderer.applyFocus({
                focus_enable: focusSurfaceActive,
                focus_layer: focusSurfaceActive,
                focus_dim: this.config.focus_dim,
                focus_surface_opacity: this.config.focus_surface_opacity,
                focus_surface_radius: this.config.focus_surface_radius,
                focus_chunk_x: centerChunkX,
                focus_chunk_z: centerChunkZ,
                focus_sector_size: this._volume.getChunkState().cell_size,
                focus_sector_x: this._focusRuntime.sector_x,
                focus_sector_z: this._focusRuntime.sector_z,
                focus_sector_min_x: this._volume.getChunkState().center_field_x - this._volume.getChunkState().size_x * 0.5,
                focus_sector_min_z: this._volume.getChunkState().center_field_z - this._volume.getChunkState().size_z * 0.5,
                focus_hero_local_y: focus?.hero_local_y ?? 0,
                focus_boundary_local_y: focus?.boundary_local_y ?? 0,
                surface_layer_count: this.config.surface_layer_count,
                field_extent: this._surfaceRuntime.debug_extent,
                focus_layer_a: this._focusRuntime.layer_a,
                focus_layer_b: this._focusRuntime.layer_b,
                focus_sector_resolution: Math.max(2, Math.ceil(this.config.render_chunk_resolution / Math.max(1, this.config.sample_resolution))),
                focus_sector_history: surfaceHistory,
            });
        }

        this._vectorRenderer.visible = vectorRendererActive;
        if (!vectorRendererActive) return;

        this._vectorRenderer.update(layout, this._volume, {
            point_size: this.config.point_size,
            vector_scale: this.config.vector_scale,
            vector_band: this.config.vector_band,
            show_chunk_bounds: coreActive && this.config.show_chunk_bounds,
            show_sub_chunks: coreActive && this.config.show_sub_chunks,
            show_axes: this.config.show_axes,
            show_nodes: plannedNodesActive,
            show_gravity: activeGravity,
            show_flow: activeFlow,
            show_hold: activeHold,
            show_drag: activeDrag,
            show_boundary: activeBoundary,
            show_slope: activeSlope,
            show_total: false,
            show_applied_gravity: this.config.show_applied_gravity,
            show_applied_flow: this.config.show_applied_flow,
            show_applied_hold: this.config.show_applied_hold,
            show_applied_drag: this.config.show_applied_drag,
            show_applied_boundary: this.config.show_applied_boundary,
            show_applied_slope: this.config.show_applied_slope,
            world_physics_enable: this.config.world_physics_enable,
            near_enable: this.config.near_enable,
            collider_enable: this.config.collider_enable,
            capture_enable: this.config.capture_enable,
            layer_enable: this.config.layer_enable,
            surface_follow_enable: this.config.surface_follow_enable,
            applied_enable: appliedActive,
            consumer_mode: focus?.mode,
            focus_enable: focusVectorActive,
            focus_vectors: focusActive && this.config.focus_vectors,
            focus_hero_vectors: focusActive && this.config.focus_hero_vectors,
            focus_sector_box: focusActive && this.config.focus_sector_box,
            focus_dim: this.config.focus_dim,
            focus_vector_radius: this.config.focus_vector_radius,
            focus_vector_thickness: this.config.focus_vector_thickness,
            focus_position_local: focus?.hero_local ?? null,
            focus_sector_size: this._volume.getChunkState().cell_size,
            focus_sector_x: this._focusRuntime.sector_x,
            focus_sector_y: this._focusRuntime.sector_y,
            focus_sector_z: this._focusRuntime.sector_z,
            focus_sector_history: vectorHistory,
            hero_vectors: focus?.vectors ?? [],
        });
    }

    dispose() {
        this._surfaceRenderer.dispose();
        this._vectorRenderer.dispose();
        this.removeFromParent();
    }

    getVisibleSurfaceChunks(): FieldSurfaceChunkSnapshot[] {
        return this._surfaceRenderer.getVisibleChunkSnapshots();
    }

    private _updateRootTransform() {
        const shift = this.worldField.getFieldShiftWorld(1, this._tmpRootShift);
        this.position.set(
            this.worldField.origin.x + shift.x,
            this.worldField.origin.y,
            this.worldField.origin.z + shift.z,
        );
    }

    private _updateChunkRuntime() {
        const worldWindowSize = Math.max(1, Number(this.worldField.chunkDebug.windowSize) || 1);
        const worldPadding = Math.max(0, Math.floor((worldWindowSize - 1) * 0.5));
        const meshWindowSize = Math.max(1, Number(this.config.render_chunk_window) || 1);
        const meshPadding = Math.max(0, Math.floor((meshWindowSize - 1) * 0.5));
        const effectivePadding = Math.min(worldPadding, meshPadding, Math.max(0, this.config.render_chunk_padding));
        this._effectiveRenderPadding = effectivePadding;
    }

    private _updateSurfaceRuntime() {
        const nearH = Math.max(0.001, Number(this._profileProvider?.()?.near_h) || 0.001);
        const extend = Number(this.config.field_extent_mul) || 0;
        const extentScale = Math.abs(extend) <= 0.000001 ? 1 : Math.max(0, extend);
        this._surfaceRuntime.debug_extent = nearH * extentScale;
        this._surfaceRuntime.debug_thickness = this._surfaceRuntime.debug_extent * 2;
    }

    private _updateFocusRuntime(chunkState: FieldNodeChunkState): FieldDebugFocusState | null {
        const focus = this._focusProvider?.() ?? null;
        return this._computeFocusState(focus, chunkState);
    }

    private _computeFocusState(focus: SpaceFieldConsumerDebugState | null, chunkState: FieldNodeChunkState): FieldDebugFocusState | null {
        const anchor = this._anchorProvider?.() ?? this.worldField.origin;
        this.worldField.worldToFieldXZ(anchor.x, anchor.z, _tmpHeroField);
        _tmpHeroLocal.set(
            _tmpHeroField.x,
            anchor.y - this.worldField.origin.y,
            _tmpHeroField.y,
        );

        const step = chunkState.cell_size;
        this._focusRuntime.sector_x = Math.floor(_tmpHeroLocal.x / Math.max(0.0001, step));
        this._focusRuntime.sector_y = Math.floor(_tmpHeroLocal.y / Math.max(0.0001, step));
        this._focusRuntime.sector_z = Math.floor(_tmpHeroLocal.z / Math.max(0.0001, step));

        const layerInfo = this._resolveFocusedLayers(
            this.config.surface_layer_count,
            this._surfaceRuntime.debug_extent,
            _tmpHeroLocal.y,
            (focus?.field.boundary_point.y ?? anchor.y) - this.worldField.origin.y,
        );
        this._focusRuntime.layer_a = layerInfo.layer_a;
        this._focusRuntime.layer_b = layerInfo.layer_b;

        this._focusState.hero_local.copy(_tmpHeroLocal);
        this._focusState.hero_local_y = _tmpHeroLocal.y;
        this._focusState.boundary_local_y = (focus?.field.boundary_point.y ?? anchor.y) - this.worldField.origin.y;
        this._focusState.vectors = focus?.vectors ?? [];
        this._focusState.mode = focus?.mode;
        return this._focusState;
    }

    private _resolveFocusedLayers(layerCount: number, extent: number, heroLocalY: number, boundaryLocalY: number) {
        const safeCount = Math.max(1, Math.floor(layerCount));
        const offsets: number[] = [];
        for (let layerIndex = 0; layerIndex < safeCount; layerIndex++) {
            offsets.push(computeFieldLayerOffset(layerIndex, safeCount, extent));
        }
        const relativeY = heroLocalY - boundaryLocalY;

        let nearestA = 0;
        let nearestB = 0;
        let bestDistA = Number.POSITIVE_INFINITY;
        let bestDistB = Number.POSITIVE_INFINITY;

        offsets.forEach((offset, index) => {
            const dist = Math.abs(relativeY - offset);
            if (dist < bestDistA) {
                bestDistB = bestDistA;
                nearestB = nearestA;
                bestDistA = dist;
                nearestA = index;
                return;
            }
            if (dist < bestDistB) {
                bestDistB = dist;
                nearestB = index;
            }
        });

        return {
            layer_a: nearestA,
            layer_b: safeCount <= 1 ? nearestA : nearestB,
        };
    }
}
