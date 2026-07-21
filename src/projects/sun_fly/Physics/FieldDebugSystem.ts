import { Group, Vector2, Vector3 } from "three";
import { FolderApi } from "tweakpane";

import {
    addConfigDebugToggle,
    addConfigDescriptionList,
    addConfigResetButton,
    addLabeledSectionBlade,
    addTweakpaneInlineFolderDrawer,
    type DebugLegendItem,
    type TweakpaneInlineFolderDrawerControl,
} from "../../../base/tweakpane/TweakpaneTools";
import { WorldField } from "../Components/WorldField/WorldField";
import { FieldDebugConfig, createFieldDebugConfig, createFieldDebugDefaults, normalizeFieldDebugConfig, saveFieldDebugConfig } from "./FieldDebugConfig";
import { computeFieldLayerOffset } from "./FieldDebugLayerMath";
import {
    FIELD_DEBUG_CAPTURE_LEGEND,
    FIELD_DEBUG_COLLIDER_LEGEND,
    FIELD_DEBUG_CORE_LEGEND,
    FIELD_DEBUG_DIAGNOSTIC_MONITORS,
    FIELD_DEBUG_DISPLAY_LEGEND,
    FIELD_DEBUG_FOCUS_INFO,
    FIELD_DEBUG_FOLLOW_LEGEND,
    FIELD_DEBUG_GUI,
    FIELD_DEBUG_LAYER_LEGEND,
    FIELD_DEBUG_LAYOUT_INFO,
    FIELD_DEBUG_NEAR_LEGEND,
    FIELD_DEBUG_WORLD_PHYSICS_LEGEND,
} from "./FieldDebugGuiMeta";
import { options } from "../options";
import { FieldDebugLayout } from "./FieldDebugLayout";
import { FieldFocusHistoryVolume } from "./FieldFocusHistoryVolume";
import { FieldProfile } from "./FieldSample";
import { FieldNodeChunkState, FieldNodeVolume } from "./FieldNodeVolume";
import { FieldSurfaceChunkSnapshot, FieldSurfaceLayerRenderer } from "./FieldSurfaceLayerRenderer";
import { FieldVectorBufferRenderer } from "./FieldVectorBufferRenderer";
import type { SpaceFieldConsumerDebugState, SpaceFieldDebugVector } from "./SpaceFieldContracts";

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
const EMPTY_FIELD_DEBUG_VECTORS: SpaceFieldDebugVector[] = [];
const EMPTY_FIELD_DEBUG_HISTORY: any[] = [];

const FIELD_DEBUG_DISPLAY_KEYS: readonly (keyof FieldDebugConfig)[] = [
    "chunk_enable",
    "world_physics_enable",
    "near_enable",
    "collider_enable",
    "capture_enable",
    "layer_enable",
    "surface_follow_enable",
];

const FIELD_DEBUG_LEGEND_CHANNELS: Readonly<Record<string, keyof FieldDebugConfig>> = {
    core: "chunk_enable",
    world_physics: "world_physics_enable",
    near: "near_enable",
    collider: "collider_enable",
    capture: "capture_enable",
    layer: "layer_enable",
    follow: "surface_follow_enable",
    core_chunk_bounds: "core_chunk_bounds",
    core_planned_surface: "surface_enable",
    core_active_samples: "vectors_enable",
    world_physics_active_gravity: "world_physics_active_gravity",
    world_physics_applied_gravity: "world_physics_applied_gravity",
    near_active_hold: "near_active_hold",
    near_active_drag: "near_active_drag",
    near_applied_hold: "near_applied_hold",
    collider_active_boundary: "collider_active_boundary",
    collider_applied_boundary: "collider_applied_boundary",
    capture_active_flow: "capture_active_flow",
    capture_applied_flow: "capture_applied_flow",
    layer_applied_hold: "layer_applied_hold",
    surface_follow_active_flow: "surface_follow_active_flow",
    surface_follow_active_slope: "surface_follow_active_slope",
    surface_follow_applied_flow: "surface_follow_applied_flow",
    surface_follow_applied_slope: "surface_follow_applied_slope",
    focus_bounds: "focus_sector_box",
    focus_surface: "focus_layer",
    focus_field_vectors: "focus_vectors",
    focus_consumer_vectors: "focus_hero_vectors",
};

export class FieldDebugSystem extends Group {
    readonly worldField: WorldField;
    readonly config: FieldDebugConfig;

    private readonly _layout: FieldDebugLayout;
    private readonly _volume: FieldNodeVolume;
    private readonly _surfaceRenderer: FieldSurfaceLayerRenderer;
    private readonly _vectorRenderer = new FieldVectorBufferRenderer();
    private readonly _focusHistory = new FieldFocusHistoryVolume();
    private readonly _appliedVectors: SpaceFieldDebugVector[] = [];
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
    private _localChunkLayoutGuiFolder: FolderApi | null = null;
    private _chunkDrawer: TweakpaneInlineFolderDrawerControl | null = null;
    private readonly _displayDebugProjection: Record<string, boolean>;
    private readonly _diagnosticMonitors: Record<string, number> = {
        sampling_requested: 0,
        sampling_effective: 0,
        nodes_requested: 0,
        nodes_sampled: 0,
        node_budget: 0,
        node_overflow: 0,
        node_budget_hits: 0,
        volume_rebuilds: 0,
        samples_total: 0,
        history_entries: 0,
        history_vectors: 0,
        history_entry_overflow: 0,
        history_vector_overflow: 0,
        history_dropped_entries: 0,
        history_dropped_vectors: 0,
        history_visited_entries: 0,
        history_visited_vectors: 0,
        history_updates: 0,
        surface_pool_rebuilds: 0,
        surface_pool_grows: 0,
        surface_geometry_updates: 0,
        focus_pool_rebuilds: 0,
        focus_pool_grows: 0,
        focus_geometry_updates: 0,
        vector_buffer_rebuilds: 0,
        vector_buffer_updates: 0,
        vector_topology_updates: 0,
        vector_dynamic_updates: 0,
        d_off_frames: 0,
        d_off_samples_delta: 0,
        d_off_volume_rebuilds_delta: 0,
        d_off_history_updates_delta: 0,
        d_off_history_entries_delta: 0,
        d_off_history_vectors_delta: 0,
        d_off_surface_geometry_delta: 0,
        d_off_vector_updates_delta: 0,
        d_off_pool_rebuild_delta: 0,
    };
    private readonly _dOffBaseline = {
        samples_total: 0,
        volume_rebuilds: 0,
        history_updates: 0,
        history_visited_entries_total: 0,
        history_visited_vectors_total: 0,
        surface_geometry_updates: 0,
        vector_buffer_updates: 0,
        pool_rebuilds: 0,
    };
    private _dOffBaselineReady = false;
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
        this._displayDebugProjection = {};
        Object.defineProperty(this._displayDebugProjection, "enabled", {
            enumerable: true,
            get: () => FIELD_DEBUG_DISPLAY_KEYS.some((key) => this.config[key] === true),
            set: (enabled: boolean) => this._setAllDisplaysEnabled(enabled === true),
        });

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

    get chunkLayoutGuiFolder(): FolderApi | null {
        return this._chunkLayoutGuiFolder;
    }

    /** Service-root локального drawer; App передаёт его chunk coordinator-у для `↗ Чанк · Field`. */
    get localChunkLayoutGuiFolder(): FolderApi | null {
        return this._localChunkLayoutGuiFolder;
    }

    addChunkLayoutGui(folder: FolderApi, inlineOwnerDrawer = false) {
        if (inlineOwnerDrawer) this._localChunkLayoutGuiFolder = folder;
        else this._chunkLayoutGuiFolder = folder;
        const onChange = () => this.applyChunkGuiConfig();
        const displayLegend = this._bindLegendChannels(FIELD_DEBUG_DISPLAY_LEGEND, onChange);
        if (inlineOwnerDrawer) {
            // Header service-root скрыт framework-ом, поэтому первая строка
            // повторяет только stateless D-проекцию и реальные channel masks.
            this._addInlineDrawerDebugRows(folder, displayLegend);
        }
        const statusFolder = folder.addFolder({ title: "Layer Status", expanded: false });
        addConfigDescriptionList({
            folder: statusFolder,
            expanded: false,
            items: [...FIELD_DEBUG_LAYOUT_INFO, ...FIELD_DEBUG_FOCUS_INFO],
            model: this._diagnosticMonitors,
            monitors: FIELD_DEBUG_DIAGNOSTIC_MONITORS,
            lazyMonitors: true,
        });
        if (!inlineOwnerDrawer) {
            addConfigDebugToggle({
                folder,
                model: this._displayDebugProjection,
                key: "enabled",
                title: "D",
                tooltip: "Все отображения Space Field diagnostics",
                legend: displayLegend,
            });
            addConfigResetButton({
                folder,
                target: this.config as unknown as Record<string, any>,
                getDefaults: () => createFieldDebugDefaults(this.worldField) as unknown as Record<string, any>,
                tooltip: "Reset Space Field diagnostics",
                onReset: onChange,
            });
        }

        addLabeledSectionBlade({ folder, title: "Debug Display", accent: FIELD_DEBUG_GUI.accent });
        folder.addInput(this.config, "surface_opacity", { label: "Surface Opacity", min: 0.01, max: 1, step: 0.01 }).on("change", onChange);
        folder.addInput(this.config, "vector_scale", { label: "Vector Scale", min: 0, max: 4, step: 0.001 }).on("change", onChange);
        folder.addInput(this.config, "focus_enable", { label: "Focus History" }).on("change", onChange);

        addLabeledSectionBlade({ folder, title: "Window Bands", accent: FIELD_DEBUG_GUI.accent });
        folder.addInput(this.config, "render_chunk_window", { label: "Surface Window, cells", min: 1, max: 31, step: 1 }).on("change", onChange);
        folder.addInput(this.config, "render_chunk_padding", { label: "Surface Padding, cells", min: 0, max: 8, step: 1 }).on("change", onChange);
        folder.addInput(this.config, "vector_chunk_window", { label: "Vector Window, cells", min: 1, max: 15, step: 1 }).on("change", onChange);
        folder.addInput(this.config, "focus_surface_radius", { label: "Surface Radius, cells", min: 0, max: 8, step: 1 }).on("change", onChange);
        folder.addInput(this.config, "focus_vector_radius", { label: "Vector Radius, cells", min: 0, max: 8, step: 1 }).on("change", onChange);

        addLabeledSectionBlade({ folder, title: "Quality", accent: FIELD_DEBUG_GUI.accent });
        folder.addInput(this.config, "render_chunk_resolution", { label: "Surface Resolution, samples/cell", min: 2, max: 256, step: 1 }).on("change", onChange);
        folder.addInput(this.config, "sample_resolution", { label: "Sample Resolution, samples/cell", min: 1, max: 32, step: 1 }).on("change", onChange);
        folder.addInput(this.config, "surface_layer_count", { label: "Surface Layers", min: 1, max: 12, step: 1 }).on("change", onChange);
        folder.addInput(this.config, "sample_node_budget", { label: "Sample Node Budget", min: 4096, max: 524288, step: 4096 }).on("change", onChange);

        addLabeledSectionBlade({ folder, title: "Advanced", accent: FIELD_DEBUG_GUI.accent });
        folder.addInput(this.config, "focus_layer", { label: "Focus Surface" }).on("change", onChange);
        folder.addInput(this.config, "focus_vectors", { label: "Focus Field Vectors" }).on("change", onChange);
        folder.addInput(this.config, "focus_hero_vectors", { label: "Focus Consumer Vectors" }).on("change", onChange);
        folder.addInput(this.config, "focus_sector_box", { label: "Focus Sector Bounds" }).on("change", onChange);
        folder.addInput(this.config, "focus_dim", { label: "Focus Dim", min: 0.02, max: 1, step: 0.01 }).on("change", onChange);
        folder.addInput(this.config, "focus_fade_t", { label: "Focus Fade, s", min: 0, max: 5, step: 0.01 }).on("change", onChange);
        folder.addInput(this.config, "focus_surface_opacity", { label: "Focus Surface Opacity", min: 0.02, max: 1, step: 0.01 }).on("change", onChange);
        folder.addInput(this.config, "focus_history_limit", { label: "Focus History Limit", min: 1, max: 512, step: 1 }).on("change", onChange);
        folder.addInput(this.config, "focus_vector_limit", { label: "Focus Vectors / cell", min: 1, max: 64, step: 1 }).on("change", onChange);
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

    private _setAllDisplaysEnabled(enabled: boolean) {
        FIELD_DEBUG_DISPLAY_KEYS.forEach((key) => {
            (this.config as unknown as Record<string, any>)[key] = enabled;
        });
        this.applyChunkGuiConfig();
    }

    /** Первая строка drawer: stateless D-агрегат и семь реальных display-масок. */
    private _addInlineDrawerDebugRows(folder: FolderApi, legend: readonly DebugLegendItem[]) {
        folder.addInput(this._displayDebugProjection as any, "enabled", { label: "D · all" });
        legend.forEach((item) => {
            const channel = item.channel;
            if (!channel) return;
            const proxy = {} as Record<string, boolean>;
            Object.defineProperty(proxy, "on", {
                enumerable: true,
                get: () => channel.isEnabled() === true,
                set: (enabled: boolean) => channel.setEnabled(enabled === true),
            });
            const binding = folder.addInput(proxy as any, "on", { label: item.label });
            const labelEl = binding.element?.querySelector?.(".tp-lblv_l") as HTMLElement | null;
            if (labelEl) {
                labelEl.style.color = typeof item.color === "function" ? item.color() : item.color;
            }
        });
    }

    initGUI(mounts: FieldDebugGuiMounts) {
        if (this._guiRoot) return this._guiRoot;

        const folder = this._guiRoot = mounts.rootFolder;
        const onChange = () => this.applyChunkGuiConfig();

        this._addLocalDebugToggle(mounts.coreFolder, "chunk_enable", FIELD_DEBUG_CORE_LEGEND, "Core diagnostics", onChange);
        this._addLocalDebugToggle(mounts.worldPhysicsFolder, "world_physics_enable", FIELD_DEBUG_WORLD_PHYSICS_LEGEND, "World Physics diagnostics", onChange);
        this._addLocalDebugToggle(mounts.nearFolder, "near_enable", FIELD_DEBUG_NEAR_LEGEND, "Near diagnostics", onChange);
        this._addLocalDebugToggle(mounts.colliderFolder, "collider_enable", FIELD_DEBUG_COLLIDER_LEGEND, "Collider diagnostics", onChange);
        this._addLocalDebugToggle(mounts.captureFolder, "capture_enable", FIELD_DEBUG_CAPTURE_LEGEND, "Surface capture diagnostics", onChange);
        this._addLocalDebugToggle(mounts.layerFolder, "layer_enable", FIELD_DEBUG_LAYER_LEGEND, "Layer hold diagnostics", onChange);
        this._addLocalDebugToggle(mounts.followFolder, "surface_follow_enable", FIELD_DEBUG_FOLLOW_LEGEND, "Surface follow diagnostics", onChange);

        this._chunkDrawer?.dispose();
        this._chunkDrawer = addTweakpaneInlineFolderDrawer({
            folder,
            panelTitle: "Debug rendering",
            label: "▦",
            tooltip: "Показать настройки диагностических окон Space Field",
            buildPanel: (panel) => {
                this.addChunkLayoutGui(panel, true);
            },
        });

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

    update() {
        const coreActive = this.config.chunk_enable;
        const anyOwnerActive = this.config.world_physics_enable
            || this.config.near_enable
            || this.config.collider_enable
            || this.config.capture_enable
            || this.config.layer_enable
            || this.config.surface_follow_enable;
        // Focus — overlay активного display, а не восьмой скрытый master.
        const isVisible = coreActive || anyOwnerActive;
        this.visible = isVisible;
        if (!isVisible) {
            this._surfaceRenderer.visible = false;
            this._vectorRenderer.visible = false;
            if (this._debugWasVisible) {
                this._focusHistory.clear();
                this._appliedVectors.length = 0;
            }
            this._debugWasVisible = false;
            this._syncDiagnosticMonitors(false);
            return;
        }
        this._debugWasVisible = true;

        const plannedSurfaceActive = coreActive && this.config.surface_enable;
        const plannedNodesActive = coreActive && this.config.vectors_enable;
        const plannedBoundsActive = coreActive && this.config.core_chunk_bounds;
        const activeGravity = this.config.world_physics_enable && this.config.world_physics_active_gravity;
        const activeFlow = (this.config.capture_enable && this.config.capture_active_flow)
            || (this.config.surface_follow_enable && this.config.surface_follow_active_flow);
        const activeHold = this.config.near_enable && this.config.near_active_hold;
        const activeDrag = this.config.near_enable && this.config.near_active_drag;
        const activeBoundary = this.config.collider_enable && this.config.collider_active_boundary;
        const activeSlope = this.config.surface_follow_enable && this.config.surface_follow_active_slope;
        const activeVectors = activeGravity || activeFlow || activeHold || activeDrag || activeBoundary || activeSlope;
        const appliedGravity = this.config.world_physics_enable && this.config.world_physics_applied_gravity;
        const appliedFlow = (this.config.capture_enable && this.config.capture_applied_flow)
            || (this.config.surface_follow_enable && this.config.surface_follow_applied_flow);
        const appliedHold = (this.config.near_enable && this.config.near_applied_hold)
            || (this.config.layer_enable && this.config.layer_applied_hold);
        const appliedBoundary = this.config.collider_enable && this.config.collider_applied_boundary;
        const appliedSlope = this.config.surface_follow_enable && this.config.surface_follow_applied_slope;
        const appliedActive = appliedGravity
            || appliedFlow
            || appliedHold
            || appliedBoundary
            || appliedSlope;
        const focusActive = isVisible && this.config.focus_enable;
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
            this._appliedVectors.length = 0;
            this._syncDiagnosticMonitors(true);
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
        const needsAppliedVectors = appliedActive
            || (focusVectorActive && this.config.focus_hero_vectors);
        const appliedVectors = focus && needsAppliedVectors
            ? this._filterAppliedVectors(focus.vectors)
            : EMPTY_FIELD_DEBUG_VECTORS;
        if (!needsAppliedVectors) this._appliedVectors.length = 0;
        this._focusHistory.update({
            enabled: focusRenderActive,
            time: this.worldField.time,
            fade_t: this.config.focus_fade_t,
            sector_x: this._focusRuntime.sector_x,
            sector_y: this._focusRuntime.sector_y,
            sector_z: this._focusRuntime.sector_z,
            layer_a: this._focusRuntime.layer_a,
            layer_b: this._focusRuntime.layer_b,
            hero_vectors: this.config.focus_hero_vectors ? appliedVectors : EMPTY_FIELD_DEBUG_VECTORS,
            max_entries: this.config.focus_history_limit,
            max_vectors: this.config.focus_vector_limit,
        });
        const surfaceHistory = focusSurfaceActive
            ? this._focusHistory.getSurfaceEntries(this.worldField.time, this.config.focus_fade_t)
            : EMPTY_FIELD_DEBUG_HISTORY;
        const vectorHistory = focusVectorActive
            ? this._focusHistory.getVectorEntries(this.worldField.time, this.config.focus_fade_t)
            : EMPTY_FIELD_DEBUG_HISTORY;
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
        if (!vectorRendererActive) {
            this._syncDiagnosticMonitors(true);
            return;
        }

        this._vectorRenderer.update(layout, this._volume, {
            point_size: this.config.point_size,
            vector_scale: this.config.vector_scale,
            vector_band: this.config.vector_band,
            show_chunk_bounds: plannedBoundsActive,
            show_axes: false,
            show_nodes: plannedNodesActive,
            show_gravity: activeGravity,
            show_flow: activeFlow,
            show_hold: activeHold,
            show_drag: activeDrag,
            show_boundary: activeBoundary,
            show_slope: activeSlope,
            show_total: false,
            show_applied_gravity: appliedGravity,
            show_applied_flow: appliedFlow,
            show_applied_hold: appliedHold,
            show_applied_boundary: appliedBoundary,
            show_applied_slope: appliedSlope,
            world_physics_applied_gravity: this.config.world_physics_applied_gravity,
            near_applied_hold: this.config.near_applied_hold,
            collider_applied_boundary: this.config.collider_applied_boundary,
            capture_applied_flow: this.config.capture_applied_flow,
            layer_applied_hold: this.config.layer_applied_hold,
            surface_follow_applied_flow: this.config.surface_follow_applied_flow,
            surface_follow_applied_slope: this.config.surface_follow_applied_slope,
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
            focus_position_local: focus?.hero_local ?? null,
            focus_sector_size: this._volume.getChunkState().cell_size,
            focus_sector_x: this._focusRuntime.sector_x,
            focus_sector_y: this._focusRuntime.sector_y,
            focus_sector_z: this._focusRuntime.sector_z,
            focus_sector_history: vectorHistory,
            hero_vectors: appliedVectors,
        });
        this._syncDiagnosticMonitors(true);
    }

    dispose() {
        this._chunkDrawer?.dispose();
        this._chunkDrawer = null;
        this._localChunkLayoutGuiFolder = null;
        this._chunkLayoutGuiFolder = null;
        this._guiRoot = null;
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

    /** Стабильная primitive-only модель: Tweakpane читает её без snapshot allocation. */
    private _syncDiagnosticMonitors(displayActive: boolean) {
        const node = this._volume.diagnostics;
        const history = this._focusHistory.diagnostics;
        const surface = this._surfaceRenderer.diagnostics;
        const vector = this._vectorRenderer.getDiagnostics();
        const monitor = this._diagnosticMonitors;

        monitor.sampling_requested = node.requested_sample_resolution;
        monitor.sampling_effective = node.effective_sample_resolution;
        monitor.nodes_requested = node.requested_nodes;
        monitor.nodes_sampled = node.sampled_nodes;
        monitor.node_budget = node.sample_node_budget;
        monitor.node_overflow = node.budget_overflow;
        monitor.node_budget_hits = node.budget_hits;
        monitor.volume_rebuilds = node.rebuilds;
        monitor.samples_total = node.samples_total;
        monitor.history_entries = history.entries;
        monitor.history_vectors = history.vectors;
        monitor.history_entry_overflow = history.entry_overflow;
        monitor.history_vector_overflow = history.vector_overflow;
        monitor.history_dropped_entries = history.dropped_entries;
        monitor.history_dropped_vectors = history.dropped_vectors;
        monitor.history_visited_entries = history.visited_entries;
        monitor.history_visited_vectors = history.visited_vectors;
        monitor.history_updates = history.updates;
        monitor.surface_pool_rebuilds = surface.pool_rebuilds;
        monitor.surface_pool_grows = surface.pool_grows;
        monitor.surface_geometry_updates = surface.geometry_updates;
        monitor.focus_pool_rebuilds = surface.focus_pool_rebuilds;
        monitor.focus_pool_grows = surface.focus_pool_grows;
        monitor.focus_geometry_updates = surface.focus_geometry_updates;
        monitor.vector_buffer_rebuilds = vector.buffer_rebuilds;
        monitor.vector_buffer_updates = vector.buffer_updates;
        monitor.vector_topology_updates = vector.topology_updates;
        monitor.vector_dynamic_updates = vector.dynamic_updates;

        if (displayActive) {
            this._dOffBaselineReady = false;
            monitor.d_off_frames = 0;
            monitor.d_off_samples_delta = 0;
            monitor.d_off_volume_rebuilds_delta = 0;
            monitor.d_off_history_updates_delta = 0;
            monitor.d_off_history_entries_delta = 0;
            monitor.d_off_history_vectors_delta = 0;
            monitor.d_off_surface_geometry_delta = 0;
            monitor.d_off_vector_updates_delta = 0;
            monitor.d_off_pool_rebuild_delta = 0;
            return;
        }

        const poolRebuilds = node.rebuilds
            + surface.pool_rebuilds
            + surface.pool_grows
            + surface.focus_pool_rebuilds
            + surface.focus_pool_grows
            + vector.buffer_rebuilds;
        if (!this._dOffBaselineReady) {
            this._dOffBaseline.samples_total = node.samples_total;
            this._dOffBaseline.volume_rebuilds = node.rebuilds;
            this._dOffBaseline.history_updates = history.updates;
            this._dOffBaseline.history_visited_entries_total = history.visited_entries_total;
            this._dOffBaseline.history_visited_vectors_total = history.visited_vectors_total;
            this._dOffBaseline.surface_geometry_updates = surface.geometry_updates + surface.focus_geometry_updates;
            this._dOffBaseline.vector_buffer_updates = vector.buffer_updates + vector.dynamic_updates + vector.topology_updates;
            this._dOffBaseline.pool_rebuilds = poolRebuilds;
            this._dOffBaselineReady = true;
            monitor.d_off_frames = 0;
        }

        monitor.d_off_frames++;
        monitor.d_off_samples_delta = node.samples_total - this._dOffBaseline.samples_total;
        monitor.d_off_volume_rebuilds_delta = node.rebuilds - this._dOffBaseline.volume_rebuilds;
        monitor.d_off_history_updates_delta = history.updates - this._dOffBaseline.history_updates;
        monitor.d_off_history_entries_delta = history.visited_entries_total - this._dOffBaseline.history_visited_entries_total;
        monitor.d_off_history_vectors_delta = history.visited_vectors_total - this._dOffBaseline.history_visited_vectors_total;
        monitor.d_off_surface_geometry_delta = surface.geometry_updates
            + surface.focus_geometry_updates
            - this._dOffBaseline.surface_geometry_updates;
        monitor.d_off_vector_updates_delta = vector.buffer_updates
            + vector.dynamic_updates
            + vector.topology_updates
            - this._dOffBaseline.vector_buffer_updates;
        monitor.d_off_pool_rebuild_delta = poolRebuilds - this._dOffBaseline.pool_rebuilds;
    }

    /**
     * Consumer snapshot остаётся runtime-owned. Debug adapter переиспользует
     * один массив ссылок и только отбрасывает каналы, выключенные у владельца.
     */
    private _filterAppliedVectors(source: readonly SpaceFieldDebugVector[]) {
        const target = this._appliedVectors;
        target.length = 0;
        for (const entry of source) {
            if (this._isAppliedVectorEnabled(entry)) target.push(entry);
        }
        return target;
    }

    private _isAppliedVectorEnabled(entry: SpaceFieldDebugVector) {
        const key = entry.key;
        if (entry.owner === "world_physics") {
            return this.config.world_physics_enable
                && this.config.world_physics_applied_gravity
                && key === "gravity";
        }
        if (entry.owner === "near") {
            if (!this.config.near_enable) return false;
            if (key === "hold") return this.config.near_applied_hold;
            return false;
        }
        if (entry.owner === "collider") {
            return this.config.collider_enable
                && this.config.collider_applied_boundary
                && (key === "penetration"
                    || key === "boundary"
                    || key === "stick"
                    || key === "contact_n"
                    || key === "contact_t");
        }
        if (entry.owner === "capture") {
            return this.config.capture_enable
                && this.config.capture_applied_flow
                && (key === "flow" || key === "field_flow");
        }
        if (entry.owner === "layer") {
            return this.config.layer_enable
                && this.config.layer_applied_hold
                && (key === "field_normal" || key === "hold");
        }
        if (entry.owner === "follow") {
            if (!this.config.surface_follow_enable) return false;
            if (key === "field_flow" || key === "flow") return this.config.surface_follow_applied_flow;
            if (key === "slope") return this.config.surface_follow_applied_slope;
        }
        return false;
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
        this._focusState.vectors = focus?.vectors ?? EMPTY_FIELD_DEBUG_VECTORS;
        this._focusState.mode = focus?.mode;
        return this._focusState;
    }

    private _resolveFocusedLayers(layerCount: number, extent: number, heroLocalY: number, boundaryLocalY: number) {
        const safeCount = Math.max(1, Math.floor(layerCount));
        const relativeY = heroLocalY - boundaryLocalY;

        let nearestA = 0;
        let nearestB = 0;
        let bestDistA = Number.POSITIVE_INFINITY;
        let bestDistB = Number.POSITIVE_INFINITY;

        // Offset вычисляется на месте: applied-only trace не создаёт временный
        // массив слоёв каждый кадр.
        for (let index = 0; index < safeCount; index++) {
            const offset = computeFieldLayerOffset(index, safeCount, extent);
            const dist = Math.abs(relativeY - offset);
            if (dist < bestDistA) {
                bestDistB = bestDistA;
                nearestB = nearestA;
                bestDistA = dist;
                nearestA = index;
                continue;
            }
            if (dist < bestDistB) {
                bestDistB = dist;
                nearestB = index;
            }
        }

        return {
            layer_a: nearestA,
            layer_b: safeCount <= 1 ? nearestA : nearestB,
        };
    }
}
