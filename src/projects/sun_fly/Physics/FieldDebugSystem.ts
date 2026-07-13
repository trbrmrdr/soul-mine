import { Group, Vector2, Vector3 } from "three";
import { FolderApi } from "tweakpane";

import { addConfigDebugToggle, addConfigDescriptionList, addConfigEnableBinding, addConfigResetButton, addLabeledSectionBlade } from "../../../base/tweakpane/TweakpaneTools";
import { WorldField } from "../Components/WorldField/WorldField";
import { FieldDebugConfig, createFieldDebugConfig, createFieldDebugDefaults, normalizeFieldDebugConfig, saveFieldDebugConfig } from "./FieldDebugConfig";
import { computeFieldLayerOffset, computeFieldLayerStep } from "./FieldDebugLayerMath";
import {
    FIELD_DEBUG_CHUNK_INFO,
    FIELD_DEBUG_CHUNK_LAYOUT_INFO,
    FIELD_DEBUG_CHUNK_LEGEND,
    FIELD_DEBUG_CHUNK_MONITORS,
    FIELD_DEBUG_FOCUS_INFO,
    FIELD_DEBUG_FOCUS_LEGEND,
    FIELD_DEBUG_FOCUS_MONITORS,
    FIELD_DEBUG_GUI,
    FIELD_DEBUG_ROOT_INFO,
    FIELD_DEBUG_ROOT_LEGEND,
    FIELD_DEBUG_SURFACE_INFO,
    FIELD_DEBUG_SURFACE_LEGEND,
    FIELD_DEBUG_VECTOR_INFO,
    FIELD_DEBUG_VECTOR_LEGEND,
} from "./FieldDebugGuiMeta";
import { options } from "../options";
import { FieldDebugLayout } from "./FieldDebugLayout";
import { FieldFocusHistoryVolume } from "./FieldFocusHistoryVolume";
import { FieldProfile } from "./FieldSample";
import { FieldNodeChunkState, FieldNodeVolume } from "./FieldNodeVolume";
import { FieldSurfaceChunkSnapshot, FieldSurfaceLayerRenderer } from "./FieldSurfaceLayerRenderer";
import { FieldVectorBufferRenderer } from "./FieldVectorBufferRenderer";
import { HeroFieldDebugFocusState } from "../Components/Hero/HeroMotionTypes";

type FieldDebugChunkRuntime = {
    mesh_chunk_size: number;
    world_window_size: number;
    mesh_window_size: number;
    effective_padding: number;
    visible_chunk_count: number;
};

type FieldDebugSurfaceRuntime = {
    near_h: number;
    debug_extent: number;
    debug_thickness: number;
    layer_step: number;
};

type FieldDebugFocusRuntime = {
    sector_x: number;
    sector_y: number;
    sector_z: number;
    layer_a: number;
    layer_b: number;
    phi: number;
    field_w: number;
    flow_w: number;
    normal_w: number;
    hold_w: number;
    drag_w: number;
    field_d: number;
    boundary_w: number;
    support_w: number;
};

type FieldDebugFocusState = {
    hero_local: Vector3;
    hero_local_y: number;
    boundary_local_y: number;
    vectors: HeroFieldDebugFocusState["vectors"];
};

const _tmpHeroField = new Vector2();
const _tmpHeroLocal = new Vector3();

export class FieldDebugSystem extends Group {
    readonly worldField: WorldField;
    readonly config: FieldDebugConfig;

    private readonly _layout: FieldDebugLayout;
    private readonly _volume: FieldNodeVolume;
    private readonly _surfaceRenderer: FieldSurfaceLayerRenderer;
    private readonly _vectorRenderer = new FieldVectorBufferRenderer();
    private readonly _focusHistory = new FieldFocusHistoryVolume();
    private readonly _tmpRootShift = new Vector3();
    private readonly _chunkRuntime: FieldDebugChunkRuntime = {
        mesh_chunk_size: 0,
        world_window_size: 0,
        mesh_window_size: 0,
        effective_padding: 0,
        visible_chunk_count: 0,
    };
    private readonly _surfaceRuntime: FieldDebugSurfaceRuntime = {
        near_h: 0.4,
        debug_extent: 0.4,
        debug_thickness: 0.8,
        layer_step: 0,
    };
    private readonly _focusRuntime: FieldDebugFocusRuntime = {
        sector_x: 0,
        sector_y: 0,
        sector_z: 0,
        layer_a: 0,
        layer_b: 0,
        phi: 0,
        field_w: 0,
        flow_w: 0,
        normal_w: 0,
        hold_w: 0,
        drag_w: 0,
        field_d: 0,
        boundary_w: 0,
        support_w: 0,
    };
    private _folder: FolderApi | null = null;
    private _chunkLayoutGuiFolder: FolderApi | null = null;
    private readonly _profileProvider: () => FieldProfile | null | undefined;
    private readonly _focusProvider: () => HeroFieldDebugFocusState | null | undefined;
    private readonly _anchorProvider: () => Vector3 | null | undefined;

    constructor(
        worldField: WorldField,
        profileProvider: () => FieldProfile | null | undefined,
        anchorProvider: () => Vector3 | null | undefined = () => null,
        focusProvider: () => HeroFieldDebugFocusState | null | undefined = () => null,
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

    get chunkLayoutGuiFolder() {
        return this._chunkLayoutGuiFolder;
    }

    addChunkLayoutGui(folder: FolderApi) {
        const onChange = () => this.applyChunkGuiConfig();
        addConfigDescriptionList({
            folder,
            expanded: false,
            items: FIELD_DEBUG_CHUNK_LAYOUT_INFO,
        });
        addConfigResetButton({
            folder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => {
                const defaults = createFieldDebugDefaults(this.worldField);
                return {
                    render_chunk_window: defaults.render_chunk_window,
                    render_chunk_resolution: defaults.render_chunk_resolution,
                    render_chunk_padding: defaults.render_chunk_padding,
                    show_chunk_bounds: defaults.show_chunk_bounds,
                    show_sub_chunks: defaults.show_sub_chunks,
                    show_surface_layers: defaults.show_surface_layers,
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

        addLabeledSectionBlade({ folder, title: "Visibility", accent: FIELD_DEBUG_GUI.accent });
        folder.addInput(this.config, "show_chunk_bounds", { label: "chunk bounds" }).on("change", onChange);
        folder.addInput(this.config, "show_sub_chunks", { label: "sub-chunks" }).on("change", onChange);
        folder.addInput(this.config, "show_surface_layers", { label: "surface layers" }).on("change", onChange);

        addLabeledSectionBlade({ folder, title: "Vector budget", accent: FIELD_DEBUG_GUI.accent });
        folder.addInput(this.config, "vector_chunk_window", { label: "vector window", min: 1, max: 15, step: 2 }).on("change", onChange);
        return folder;
    }

    initGUI(parentFolder: FolderApi = options.gui as unknown as FolderApi) {
        if (this._folder) return this._folder;

        const folder = this._folder = parentFolder.addFolder({
            title: FIELD_DEBUG_GUI.folder,
            expanded: false,
        });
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

        folder.addInput(this.config, "enable", { label: "enable" }).on("change", onChange);
        addConfigEnableBinding({ folder, model: this.config as unknown as Record<string, any>, key: "enable", onChange, tooltip: "Field Debug" });
        addConfigDescriptionList({
            folder,
            expanded: false,
            items: FIELD_DEBUG_ROOT_INFO,
        });
        addConfigDebugToggle({
            folder,
            model: this.config as unknown as Record<string, any>,
            key: "enable",
            title: "D",
            tooltip: "Field debug root",
            legend: FIELD_DEBUG_ROOT_LEGEND,
            onChange,
        });
        addConfigResetButton({
            folder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => createFieldDebugDefaults(this.worldField) as unknown as Record<string, any>,
            tooltip: "Reset Field Debug",
            onReset: onChange,
        });

        const chunkLayoutFolder = this._chunkLayoutGuiFolder = folder.addFolder({
            title: FIELD_DEBUG_GUI.chunkLayoutFolder,
            expanded: false,
        });
        this.addChunkLayoutGui(chunkLayoutFolder);

        const focusFolder = folder.addFolder({
            title: "Focus",
            expanded: false,
        });
        focusFolder.addInput(this.config, "focus_enable", { label: "enable" }).on("change", onChange);
        addConfigEnableBinding({ folder: focusFolder, model: this.config as unknown as Record<string, any>, key: "focus_enable", onChange, tooltip: "Field Debug Focus" });
        focusFolder.addInput(this.config, "focus_layer", { label: "layer" }).on("change", onChange);
        focusFolder.addInput(this.config, "focus_vectors", { label: "vectors" }).on("change", onChange);
        focusFolder.addInput(this.config, "focus_hero_vectors", { label: "hero_vecs" }).on("change", onChange);
        focusFolder.addInput(this.config, "focus_sector_box", { label: "sector_box" }).on("change", onChange);
        focusFolder.addInput(this.config, "focus_dim", { label: "dim", min: 0.02, max: 1, step: 0.01 }).on("change", onChange);
        focusFolder.addInput(this.config, "focus_fade_t", { label: "fade_t", min: 0, max: 5, step: 0.01 }).on("change", onChange);
        focusFolder.addInput(this.config, "focus_surface_opacity", { label: "surf_op", min: 0.02, max: 1, step: 0.01 }).on("change", onChange);
        focusFolder.addInput(this.config, "focus_surface_radius", { label: "surface_r", min: 0, max: 8, step: 1 }).on("change", onChange);
        focusFolder.addInput(this.config, "focus_vector_radius", { label: "vector_r", min: 0, max: 8, step: 1 }).on("change", onChange);
        focusFolder.addInput(this.config, "focus_vector_thickness", { label: "vec_thick", min: 0.25, max: 8, step: 0.05 }).on("change", onChange);
        focusFolder.addButton({ title: "arcade focus" }).on("click", () => {
            this._applyArcadeFocusPreset();
            onChange();
            options.gui?.refresh();
        });
        addConfigDescriptionList({
            folder: focusFolder,
            expanded: false,
            items: FIELD_DEBUG_FOCUS_INFO,
            model: this._focusRuntime,
            monitors: FIELD_DEBUG_FOCUS_MONITORS,
        });
        addConfigDebugToggle({
            folder: focusFolder,
            model: this.config as unknown as Record<string, any>,
            key: "focus_enable",
            title: "D",
            tooltip: "Field focus debug",
            legend: FIELD_DEBUG_FOCUS_LEGEND,
            onChange,
        });
        addReset(
            focusFolder,
            ["focus_enable", "focus_layer", "focus_vectors", "focus_hero_vectors", "focus_sector_box", "focus_dim", "focus_fade_t", "focus_surface_opacity", "focus_surface_radius", "focus_vector_radius", "focus_vector_thickness"],
            "Reset Field focus debug",
        );

        const chunkFolder = folder.addFolder({
            title: "Chunk",
            expanded: false,
        });
        chunkFolder.addMonitor(this._chunkRuntime, "mesh_chunk_size", {
            label: "mesh_size",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(3),
        });
        addConfigDescriptionList({
            folder: chunkFolder,
            expanded: false,
            items: FIELD_DEBUG_CHUNK_INFO,
            model: this._chunkRuntime,
            monitors: FIELD_DEBUG_CHUNK_MONITORS,
        });
        addConfigDebugToggle({
            folder: chunkFolder,
            model: this.config as unknown as Record<string, any>,
            key: "show_chunk_bounds",
            title: "D",
            tooltip: "Field chunk bounds debug",
            legend: FIELD_DEBUG_CHUNK_LEGEND,
            onChange,
        });

        const surfaceFolder = folder.addFolder({
            title: "Surface",
            expanded: false,
        });
        surfaceFolder.addInput(this.config, "surface_wireframe", { label: "wireframe" }).on("change", onChange);
        surfaceFolder.addInput(this.config, "surface_layer_count", { label: "layers", min: 1, max: 12, step: 1 }).on("change", onChange);
        surfaceFolder.addMonitor(this._surfaceRuntime, "near_h", {
            label: "near_h",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(3),
        });
        surfaceFolder.addInput(this.config, "field_extent_mul", { label: "extend", min: 0, max: 20, step: 0.01 }).on("change", onChange);
        surfaceFolder.addMonitor(this._surfaceRuntime, "debug_extent", {
            label: "half_h",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(3),
        });
        surfaceFolder.addMonitor(this._surfaceRuntime, "debug_thickness", {
            label: "thickness",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(3),
        });
        surfaceFolder.addMonitor(this._surfaceRuntime, "layer_step", {
            label: "step_h",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(3),
        });
        surfaceFolder.addInput(this.config, "surface_opacity", { label: "surface_op", min: 0.01, max: 1, step: 0.01 }).on("change", onChange);
        addConfigDescriptionList({
            folder: surfaceFolder,
            expanded: false,
            items: FIELD_DEBUG_SURFACE_INFO,
        });
        addConfigDebugToggle({
            folder: surfaceFolder,
            model: this.config as unknown as Record<string, any>,
            key: "show_surface_layers",
            title: "D",
            tooltip: "Field surface layers debug",
            legend: FIELD_DEBUG_SURFACE_LEGEND,
            onChange,
        });
        addReset(
            surfaceFolder,
            ["surface_wireframe", "surface_layer_count", "field_extent_mul", "surface_opacity"],
            "Reset Field surface debug",
        );

        const vectorFolder = folder.addFolder({
            title: "Vectors",
            expanded: false,
        });
        vectorFolder.addInput(this.config, "sample_resolution", { label: "sample_res", min: 1, max: 32, step: 1 }).on("change", onChange);
        vectorFolder.addInput(this.config, "vector_scale", { label: "vec_scale", min: 0, max: 4, step: 0.001 }).on("change", onChange);
        vectorFolder.addInput(this.config, "vector_band", { label: "vec_band", min: 0, max: 10, step: 0.01 }).on("change", onChange);
        vectorFolder.addInput(this.config, "show_nodes", { label: "nodes" }).on("change", onChange);
        vectorFolder.addInput(this.config, "point_size", { label: "point_size", min: 0.001, max: 0.2, step: 0.001 }).on("change", onChange);
        vectorFolder.addInput(this.config, "show_gravity", { label: "gravity" }).on("change", onChange);
        vectorFolder.addInput(this.config, "show_flow", { label: "flow" }).on("change", onChange);
        vectorFolder.addInput(this.config, "show_hold", { label: "hold" }).on("change", onChange);
        vectorFolder.addInput(this.config, "show_drag", { label: "drag" }).on("change", onChange);
        vectorFolder.addInput(this.config, "show_boundary", { label: "boundary" }).on("change", onChange);
        vectorFolder.addInput(this.config, "show_slope", { label: "slope" }).on("change", onChange);
        addConfigDescriptionList({
            folder: vectorFolder,
            expanded: false,
            items: FIELD_DEBUG_VECTOR_INFO,
        });
        addConfigDebugToggle({
            folder: vectorFolder,
            model: this.config as unknown as Record<string, any>,
            key: "show_nodes",
            title: "D",
            tooltip: "Field vector nodes debug",
            legend: FIELD_DEBUG_VECTOR_LEGEND,
            onChange,
        });
        addReset(
            vectorFolder,
            ["sample_resolution", "vector_scale", "vector_band", "show_nodes", "point_size", "show_gravity", "show_flow", "show_hold", "show_drag", "show_boundary", "show_slope"],
            "Reset Field vectors debug",
        );

        return folder;
    }

    private _applyArcadeFocusPreset() {
        this.config.enable = true;
        this.config.focus_enable = true;
        this.config.focus_layer = true;
        this.config.focus_vectors = false;
        this.config.focus_hero_vectors = true;
        this.config.focus_sector_box = false;
        this.config.focus_surface_radius = 2;
        this.config.focus_vector_radius = 0;
        this.config.focus_vector_thickness = 2;
        this.config.show_nodes = false;
        this.config.show_gravity = false;
        this.config.show_flow = true;
        this.config.show_hold = true;
        this.config.show_drag = false;
        this.config.show_boundary = false;
        this.config.show_slope = true;
        this.config.show_total = false;
        this.config.show_surface_layers = true;
        this.config.surface_layer_count = Math.max(3, this.config.surface_layer_count);
        this.config.sample_resolution = Math.min(2, Math.max(1, this.config.sample_resolution));
        this.config.vector_chunk_window = 1;
    }

    update() {
        const isVisible = this.config.enable;
        this.visible = isVisible;
        if (!isVisible) return;

        this._updateRootTransform();
        this._updateChunkRuntime();
        this._updateSurfaceRuntime();

        this._surfaceRenderer.updateFromWorld({
            show_surface_layers: this.config.show_surface_layers,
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

        const centerChunkX = this.config.show_surface_layers
            ? this._surfaceRenderer.getRenderCenterChunkX()
            : this.worldField.chunkDebug.centerChunkX;
        const centerChunkZ = this.config.show_surface_layers
            ? this._surfaceRenderer.getRenderCenterChunkZ()
            : this.worldField.chunkDebug.centerChunkZ;

        this._layout.update({
            center_chunk_x: centerChunkX,
            center_chunk_z: centerChunkZ,
            vector_chunk_window: this.config.vector_chunk_window,
            vector_debug_thickness: this._surfaceRuntime.debug_thickness,
        });
        const layout = this._layout.getState();
        this._volume.update({
            chunk_size: layout.vector_chunk_size,
            chunk_window_xz: layout.vector_chunk_window,
            volume_size_y: layout.vector_size_y,
            sample_resolution: this.config.sample_resolution,
            target_center_field_x: layout.center_field_x,
            target_center_local_y: layout.center_local_y,
            target_center_field_z: layout.center_field_z,
            stream_batch_layers: Math.max(1, (this._chunkRuntime.effective_padding + 1) * 2),
        });

        const focus = this._updateFocusRuntime(this._volume.getChunkState());
        this._focusHistory.update({
            enabled: this.config.focus_enable,
            time: this.worldField.time,
            fade_t: this.config.focus_fade_t,
            sector_x: this._focusRuntime.sector_x,
            sector_y: this._focusRuntime.sector_y,
            sector_z: this._focusRuntime.sector_z,
            layer_a: this._focusRuntime.layer_a,
            layer_b: this._focusRuntime.layer_b,
            hero_vectors: focus?.vectors ?? [],
        });
        const surfaceHistory = this._focusHistory.getSurfaceEntries(this.worldField.time, this.config.focus_fade_t);
        const vectorHistory = this._focusHistory.getVectorEntries(this.worldField.time, this.config.focus_fade_t);
        this._surfaceRenderer.applyFocus({
            focus_enable: this.config.focus_enable,
            focus_layer: this.config.focus_layer,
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

        this._vectorRenderer.update(layout, this._volume, {
            point_size: this.config.point_size,
            vector_scale: this.config.vector_scale,
            vector_band: this.config.vector_band,
            show_chunk_bounds: this.config.show_chunk_bounds,
            show_sub_chunks: this.config.show_sub_chunks,
            show_axes: this.config.show_axes,
            show_nodes: this.config.show_nodes,
            show_gravity: this.config.show_gravity,
            show_flow: this.config.show_flow,
            show_hold: this.config.show_hold,
            show_drag: this.config.show_drag,
            show_boundary: this.config.show_boundary,
            show_slope: this.config.show_slope,
            show_total: this.config.show_total,
            focus_enable: this.config.focus_enable,
            focus_vectors: this.config.focus_vectors,
            focus_hero_vectors: this.config.focus_hero_vectors,
            focus_sector_box: this.config.focus_sector_box,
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
        let visibleChunkCount = 0;
        this.worldField.activeChunks.forEach((chunk) => {
            if (
                Math.abs(chunk.chunkX - this.worldField.chunkDebug.centerChunkX) <= meshPadding &&
                Math.abs(chunk.chunkZ - this.worldField.chunkDebug.centerChunkZ) <= meshPadding
            ) {
                visibleChunkCount++;
            }
        });

        this._chunkRuntime.mesh_chunk_size = Math.max(0.25, Number(this.worldField.chunkConfig.chunkSize) || 1);
        this._chunkRuntime.world_window_size = worldWindowSize;
        this._chunkRuntime.mesh_window_size = meshWindowSize;
        this._chunkRuntime.effective_padding = effectivePadding;
        this._chunkRuntime.visible_chunk_count = visibleChunkCount;
    }

    private _updateSurfaceRuntime() {
        const nearH = Math.max(0.001, Number(this._profileProvider?.()?.near_h) || 0.001);
        this._surfaceRuntime.near_h = nearH;
        const extend = Number(this.config.field_extent_mul) || 0;
        const extentScale = Math.abs(extend) <= 0.000001 ? 1 : Math.max(0, extend);
        this._surfaceRuntime.debug_extent = nearH * extentScale;
        this._surfaceRuntime.debug_thickness = this._surfaceRuntime.debug_extent * 2;
        this._surfaceRuntime.layer_step = computeFieldLayerStep(this.config.surface_layer_count, this._surfaceRuntime.debug_extent);
    }

    private _updateFocusRuntime(chunkState: FieldNodeChunkState): FieldDebugFocusState | null {
        const focus = this._focusProvider?.() ?? null;
        return this._computeFocusState(focus, chunkState);
    }

    private _computeFocusState(focus: HeroFieldDebugFocusState | null, chunkState: FieldNodeChunkState): FieldDebugFocusState | null {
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

        const phi = focus?.field.phi ?? 0;
        const fieldW = focus?.contact.field_w ?? focus?.field.field_w ?? 0;
        const holdK = focus?.field.hold_k ?? 0;
        const flowK = focus?.field.flow_k ?? 0;
        const dragK = focus?.field.drag_k ?? 0;
        const holdPhi = focus?.field.hold_target_phi ?? 0;
        const boundaryW = focus?.contact.boundary_w ?? focus?.field.boundary_w ?? 0;
        const supportW = focus?.contact.support_w ?? 0;
        this._focusRuntime.phi = phi;
        this._focusRuntime.field_w = fieldW;
        this._focusRuntime.flow_w = focus?.runtime?.flow_w ?? fieldW * flowK;
        this._focusRuntime.normal_w = focus?.runtime?.normal_w ?? fieldW * holdK;
        this._focusRuntime.hold_w = focus?.runtime?.hold_w ?? fieldW * holdK;
        this._focusRuntime.drag_w = focus?.runtime?.drag_w ?? fieldW * dragK;
        this._focusRuntime.field_d = phi - holdPhi;
        this._focusRuntime.boundary_w = boundaryW;
        this._focusRuntime.support_w = supportW;

        const layerInfo = this._resolveFocusedLayers(
            this.config.surface_layer_count,
            this._surfaceRuntime.debug_extent,
            _tmpHeroLocal.y,
            (focus?.field.boundary_point.y ?? anchor.y) - this.worldField.origin.y,
        );
        this._focusRuntime.layer_a = layerInfo.layer_a;
        this._focusRuntime.layer_b = layerInfo.layer_b;

        return {
            hero_local: _tmpHeroLocal.clone(),
            hero_local_y: _tmpHeroLocal.y,
            boundary_local_y: (focus?.field.boundary_point.y ?? anchor.y) - this.worldField.origin.y,
            vectors: focus?.vectors ?? [],
        };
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
