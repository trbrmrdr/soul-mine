import { Group, Vector3 } from "three";
import { FolderApi } from "tweakpane";

import { addConfigDescriptionList } from "../../../base/tweakpane/TweakpaneTools";
import { WorldField } from "../Components/WorldField/WorldField";
import { FieldDebugConfig, createFieldDebugConfig, normalizeFieldDebugConfig, saveFieldDebugConfig } from "./FieldDebugConfig";
import {
    FIELD_DEBUG_CHUNK_INFO,
    FIELD_DEBUG_CHUNK_MONITORS,
    FIELD_DEBUG_ROOT_INFO,
    FIELD_DEBUG_SURFACE_INFO,
    FIELD_DEBUG_VECTOR_INFO,
} from "./FieldDebugGuiMeta";
import { options } from "../options";
import { FieldDebugLayout } from "./FieldDebugLayout";
import { FieldProfile } from "./FieldSample";
import { FieldNodeVolume } from "./FieldNodeVolume";
import { FieldSurfaceLayerRenderer } from "./FieldSurfaceLayerRenderer";
import { FieldVectorBufferRenderer } from "./FieldVectorBufferRenderer";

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
};

export class FieldDebugSystem extends Group {
    readonly worldField: WorldField;
    readonly config: FieldDebugConfig;

    private readonly _layout: FieldDebugLayout;
    private readonly _volume: FieldNodeVolume;
    private readonly _surfaceRenderer: FieldSurfaceLayerRenderer;
    private readonly _vectorRenderer = new FieldVectorBufferRenderer();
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
    };
    private _folder: FolderApi | null = null;
    private readonly _profileProvider: () => FieldProfile | null | undefined;

    constructor(
        worldField: WorldField,
        profileProvider: () => FieldProfile | null | undefined,
        anchorProvider: () => Vector3 | null | undefined = () => null,
    ) {
        super();
        this.name = "FieldDebugSystem";
        this.worldField = worldField;
        this.config = createFieldDebugConfig(worldField);
        this._profileProvider = profileProvider;
        this._layout = new FieldDebugLayout(worldField, anchorProvider);
        this._volume = new FieldNodeVolume(worldField, profileProvider, anchorProvider);
        this._surfaceRenderer = new FieldSurfaceLayerRenderer(worldField);

        this.add(this._surfaceRenderer, this._vectorRenderer);
    }

    initGUI() {
        if (this._folder) return this._folder;

        const folder = this._folder = options.gui.addFolder({
            title: "Field debug",
            expanded: false,
        });
        const onChange = () => {
            normalizeFieldDebugConfig(this.worldField, this.config);
            saveFieldDebugConfig(this.worldField, this.config);
        };

        folder.addInput(this.config, "enable", { label: "enable" }).on("change", onChange);
        addConfigDescriptionList({
            folder,
            expanded: false,
            items: FIELD_DEBUG_ROOT_INFO,
        });

        const chunkFolder = folder.addFolder({
            title: "Chunk",
            expanded: false,
        });
        chunkFolder.addMonitor(this._chunkRuntime, "mesh_chunk_size", {
            label: "mesh_size",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(3),
        });
        chunkFolder.addInput(this.config, "render_chunk_resolution", {
            label: "chunk_res",
            min: 2,
            max: 256,
            step: 1,
        }).on("change", onChange);
        chunkFolder.addInput(this.config, "render_chunk_window", {
            label: "mesh_chunks",
            min: 1,
            max: 31,
            step: 2,
        }).on("change", onChange);
        chunkFolder.addInput(this.config, "render_chunk_padding", {
            label: "preload",
            min: 0,
            max: 8,
            step: 1,
        }).on("change", onChange);
        chunkFolder.addInput(this.config, "show_chunk_bounds", { label: "chunk" }).on("change", onChange);
        chunkFolder.addInput(this.config, "show_sub_chunks", { label: "sub_chunks" }).on("change", onChange);
        addConfigDescriptionList({
            folder: chunkFolder,
            expanded: false,
            items: FIELD_DEBUG_CHUNK_INFO,
            model: this._chunkRuntime,
            monitors: FIELD_DEBUG_CHUNK_MONITORS,
        });

        const surfaceFolder = folder.addFolder({
            title: "Surface",
            expanded: false,
        });
        surfaceFolder.addInput(this.config, "show_surface_layers", { label: "surface" }).on("change", onChange);
        surfaceFolder.addInput(this.config, "surface_wireframe", { label: "wireframe" }).on("change", onChange);
        surfaceFolder.addInput(this.config, "surface_layer_count", { label: "layers", min: 1, max: 12, step: 1 }).on("change", onChange);
        surfaceFolder.addMonitor(this._surfaceRuntime, "near_h", {
            label: "near_h",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(3),
        });
        surfaceFolder.addInput(this.config, "field_extent_mul", { label: "extend", min: 0.01, max: 20, step: 0.01 }).on("change", onChange);
        surfaceFolder.addMonitor(this._surfaceRuntime, "debug_extent", {
            label: "mesh_h",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(3),
        });
        surfaceFolder.addInput(this.config, "surface_opacity", { label: "surface_op", min: 0.01, max: 1, step: 0.01 }).on("change", onChange);
        addConfigDescriptionList({
            folder: surfaceFolder,
            expanded: false,
            items: FIELD_DEBUG_SURFACE_INFO,
        });

        const vectorFolder = folder.addFolder({
            title: "Vectors",
            expanded: false,
        });
        vectorFolder.addInput(this.config, "sample_resolution", { label: "sample_res", min: 1, max: 32, step: 1 }).on("change", onChange);
        vectorFolder.addInput(this.config, "vector_scale", { label: "vec_scale", min: 0, max: 4, step: 0.001 }).on("change", onChange);
        vectorFolder.addInput(this.config, "vector_band", { label: "vec_band", min: 0, max: 10, step: 0.01 }).on("change", onChange);
        vectorFolder.addInput(this.config, "point_size", { label: "point_size", min: 0.001, max: 0.2, step: 0.001 }).on("change", onChange);
        vectorFolder.addInput(this.config, "show_gravity", { label: "gravity" }).on("change", onChange);
        vectorFolder.addInput(this.config, "show_flow", { label: "flow" }).on("change", onChange);
        vectorFolder.addInput(this.config, "show_boundary", { label: "boundary" }).on("change", onChange);
        vectorFolder.addInput(this.config, "show_slope", { label: "slope" }).on("change", onChange);
        addConfigDescriptionList({
            folder: vectorFolder,
            expanded: false,
            items: FIELD_DEBUG_VECTOR_INFO,
        });

        return folder;
    }

    update() {
        const isVisible = this.config.enable;
        this.visible = isVisible;
        if (!isVisible) return;

        this._updateRootTransform();
        this._layout.update();
        this._updateChunkRuntime();
        this._updateSurfaceRuntime();

        const layout = this._layout.getState();
        this._volume.update({
            local_chunk_size: layout.main_chunk_size,
            sample_resolution: this.config.sample_resolution,
            target_center_field_x: layout.center_field_x,
            target_center_local_y: layout.center_local_y,
            target_center_field_z: layout.center_field_z,
            stream_batch_layers: Math.max(1, (this._chunkRuntime.effective_padding + 1) * 2),
        });

        this._surfaceRenderer.updateFromWorld({
            show_surface_layers: this.config.show_surface_layers,
            render_chunk_resolution: this.config.render_chunk_resolution,
            render_chunk_window: this.config.render_chunk_window,
            render_chunk_padding: this.config.render_chunk_padding,
            surface_wireframe: this.config.surface_wireframe,
            surface_layer_count: this.config.surface_layer_count,
            field_extent: this._surfaceRuntime.debug_extent,
            surface_opacity: this.config.surface_opacity,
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
            show_boundary: this.config.show_boundary,
            show_slope: this.config.show_slope,
            show_total: this.config.show_total,
        });
    }

    dispose() {
        this._surfaceRenderer.dispose();
        this._vectorRenderer.dispose();
        this.removeFromParent();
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
    }
}
