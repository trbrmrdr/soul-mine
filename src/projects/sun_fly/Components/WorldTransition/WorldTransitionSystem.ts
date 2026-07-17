import { Group, Vector3 } from "three";
import type { FolderApi } from "tweakpane";

import {
    addConfigDebugToggle,
    addConfigDescriptionList,
    addConfigEnableBinding,
    addConfigResetButton,
} from "../../../../base/tweakpane/TweakpaneTools";
import options from "../../options";
import { WorldField } from "../WorldField/WorldField";
import { WorldVolumeGrid } from "../WorldWind/WorldVolumeGrid";
import {
    createWorldTransitionConfig,
    normalizeWorldTransitionConfigInPlace,
    WORLD_TRANSITION_CONFIG_KEY,
} from "./WorldTransitionConfig";
import { WorldTransitionDebugView } from "./WorldTransitionDebugView";
import {
    WORLD_TRANSITION_DEBUG_LEGEND,
    WORLD_TRANSITION_GUI,
    WORLD_TRANSITION_LOD_INFO,
    WORLD_TRANSITION_MONITORS,
    WORLD_TRANSITION_PREVIEW_INFO,
    WORLD_TRANSITION_ROOT_INFO,
    WORLD_TRANSITION_TIMING_INFO,
} from "./WorldTransitionGuiMeta";
import {
    computeSurfaceRepresentationWeight,
    resolveSurfaceVerticalLod,
} from "./WorldTransitionMath";
import { WorldTransitionStateMachine } from "./WorldTransitionState";
import type {
    WorldTransitionConfig,
    WorldTransitionMetrics,
} from "./WorldTransitionTypes";
import { UpperWorldPreview } from "./UpperWorldPreview";

export class WorldTransitionSystem extends Group {
    readonly config: WorldTransitionConfig;
    readonly state = new WorldTransitionStateMachine();
    readonly metrics: WorldTransitionMetrics = {
        enabled: false,
        mode: "surface",
        direction: "none",
        progress: 0,
        upper_weight: 0,
        surface_weight: 1,
        transition_count: 0,
        last_request: "initial",
        altitude_world: 0,
        altitude_cells: 0,
        base_cell_size: 1,
        surface_lod: "near",
        lod_surface_weight: 1,
        focus_cell_x: 0,
        focus_cell_y: 0,
        focus_cell_z: 0,
    };

    private readonly _worldField: WorldField;
    private readonly _volumeGrid = new WorldVolumeGrid();
    private readonly _focusCell = new Vector3();
    private readonly _focusCellWorld = new Vector3();
    private _preview: UpperWorldPreview | null = null;
    private _debugView: WorldTransitionDebugView | null = null;
    private _guiFolder: FolderApi | null = null;
    private _disposed = false;

    constructor(worldField: WorldField) {
        super();
        this.name = "WorldTransitionSystem";
        this._worldField = worldField;
        this.config = normalizeWorldTransitionConfigInPlace(
            options.Read(WORLD_TRANSITION_CONFIG_KEY, createWorldTransitionConfig(), true),
        );
        this._volumeGrid.sync(worldField);
        this._syncMetrics();
    }

    saveConfig = () => {
        normalizeWorldTransitionConfigInPlace(this.config);
        options.Set(WORLD_TRANSITION_CONFIG_KEY, this.config);
        if (!this.config.enabled) this._deactivate("disabled");
        if (!this.config.upper_preview.enabled) this._disposePreview();
        if (!this.config.debug.enabled) this._disposeDebugView();
        (this._guiFolder as any)?.refresh?.();
    };

    applyRuntimeConfig = () => {
        normalizeWorldTransitionConfigInPlace(this.config);
        if (!this.config.enabled) this._deactivate("disabled");
        if (!this.config.upper_preview.enabled) this._disposePreview();
        if (!this.config.debug.enabled) this._disposeDebugView();
    };

    requestUpper = (source = "manual") => {
        if (this._disposed || !this.config.enabled) return false;
        return this.state.requestUpper(source);
    };

    requestSurface = (source = "manual") => {
        if (this._disposed || !this.config.enabled) return false;
        return this.state.requestSurface(source);
    };

    update(delta: number, heroWorldPosition: Vector3) {
        if (this._disposed) return;
        if (!this.config.enabled) {
            if (this.metrics.enabled || this._preview || this._debugView) {
                this._deactivate("disabled");
            }
            return;
        }

        this._volumeGrid.sync(this._worldField);
        const baseCellSize = this._volumeGrid.cellSize;
        const surfaceY = this._worldField.sampleHeightWorld(heroWorldPosition);
        const altitudeWorld = Math.max(0, heroWorldPosition.y - surfaceY);
        const altitudeCells = altitudeWorld / baseCellSize;
        this._volumeGrid.worldToCell(heroWorldPosition, this._focusCell);
        this._volumeGrid.cellToWorld(this._focusCell, this._focusCellWorld);

        this.metrics.enabled = true;
        this.metrics.altitude_world = altitudeWorld;
        this.metrics.altitude_cells = altitudeCells;
        this.metrics.base_cell_size = baseCellSize;
        this.metrics.surface_lod = resolveSurfaceVerticalLod(
            altitudeCells,
            this.metrics.surface_lod,
            this.config.surface_lod,
        );
        this.metrics.lod_surface_weight = computeSurfaceRepresentationWeight(
            altitudeCells,
            this.config.surface_lod,
        );
        this.metrics.focus_cell_x = this._focusCell.x;
        this.metrics.focus_cell_y = this._focusCell.y;
        this.metrics.focus_cell_z = this._focusCell.z;

        if (this.config.automatic_mode_enabled) {
            this.state.syncAutomatic(altitudeCells, this.config.transition);
        }
        this.state.update(delta, this.config.transition.duration_s);
        this._syncMetrics();
        this._syncPreview(surfaceY, baseCellSize);
        this._syncDebugView(surfaceY, baseCellSize);
    }

    initGUI(parent: FolderApi) {
        if (this._guiFolder) return this._guiFolder;
        const folder = parent.addFolder({ title: WORLD_TRANSITION_GUI.folder, expanded: false });
        this._guiFolder = folder;
        const apply = () => this.saveConfig();
        addConfigDescriptionList({
            folder,
            items: WORLD_TRANSITION_ROOT_INFO,
            model: this.metrics as unknown as Record<string, any>,
            monitors: WORLD_TRANSITION_MONITORS,
            lazyMonitors: true,
        });
        const enabledBinding = folder.addInput(this.config, "enabled", { label: "enabled" }).on("change", apply);
        addConfigEnableBinding({
            folder,
            model: this.config as unknown as Record<string, any>,
            key: "enabled",
            onChange: apply,
            tooltip: "Включает переход между поверхностным и верхним состояниями мира",
            sourceBinding: enabledBinding,
        });
        addConfigDebugToggle({
            folder,
            model: this.config.debug as unknown as Record<string, any>,
            key: "enabled",
            tooltip: "World transition 3D volume",
            legend: WORLD_TRANSITION_DEBUG_LEGEND,
            onChange: apply,
        });
        addConfigResetButton({
            folder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => createWorldTransitionConfig() as unknown as Record<string, any>,
            onReset: apply,
            tooltip: "Reset World Transition",
        });
        folder.addInput(this.config, "automatic_mode_enabled", { label: "automatic" }).on("change", apply);
        folder.addButton({ title: "Request Upper" }).on("click", () => this.requestUpper("tweakpane"));
        folder.addButton({ title: "Request Surface" }).on("click", () => this.requestSurface("tweakpane"));

        const timing = folder.addFolder({ title: "Transition", expanded: false });
        addConfigDescriptionList({ folder: timing, items: WORLD_TRANSITION_TIMING_INFO });
        addConfigResetButton({
            folder: timing,
            target: this.config.transition as unknown as Record<string, any>,
            getDefaults: () => createWorldTransitionConfig().transition as unknown as Record<string, any>,
            onReset: apply,
            tooltip: "Reset transition timing",
        });
        timing.addInput(this.config.transition, "duration_s", { min: 0.05, max: 20, step: 0.05 }).on("change", apply);
        timing.addInput(this.config.transition, "enter_upper_cells", { min: 0.1, max: 64, step: 0.1 }).on("change", apply);
        timing.addInput(this.config.transition, "return_surface_cells", { min: 0, max: 64, step: 0.1 }).on("change", apply);

        const lod = folder.addFolder({ title: "Surface Vertical LOD", expanded: false });
        addConfigDescriptionList({ folder: lod, items: WORLD_TRANSITION_LOD_INFO });
        addConfigResetButton({
            folder: lod,
            target: this.config.surface_lod as unknown as Record<string, any>,
            getDefaults: () => createWorldTransitionConfig().surface_lod as unknown as Record<string, any>,
            onReset: apply,
            tooltip: "Reset vertical LOD",
        });
        lod.addInput(this.config.surface_lod, "near_end_cells", { min: 0.05, max: 64, step: 0.05 }).on("change", apply);
        lod.addInput(this.config.surface_lod, "fit_end_cells", { min: 0.1, max: 128, step: 0.1 }).on("change", apply);
        lod.addInput(this.config.surface_lod, "far_end_cells", { min: 0.2, max: 256, step: 0.1 }).on("change", apply);
        lod.addInput(this.config.surface_lod, "hysteresis_cells", { min: 0, max: 8, step: 0.01 }).on("change", apply);

        const preview = folder.addFolder({ title: "Upper Preview", expanded: false });
        addConfigDescriptionList({ folder: preview, items: WORLD_TRANSITION_PREVIEW_INFO });
        const previewEnabledBinding = preview.addInput(this.config.upper_preview, "enabled").on("change", apply);
        addConfigEnableBinding({
            folder: preview,
            model: this.config.upper_preview as unknown as Record<string, any>,
            key: "enabled",
            onChange: apply,
            tooltip: "Включает отдельное preview верхнего слоя мира одним draw-call",
            sourceBinding: previewEnabledBinding,
        });
        addConfigResetButton({
            folder: preview,
            target: this.config.upper_preview as unknown as Record<string, any>,
            getDefaults: () => createWorldTransitionConfig().upper_preview as unknown as Record<string, any>,
            onReset: apply,
            tooltip: "Reset upper preview",
        });
        preview.addInput(this.config.upper_preview, "height_cells", { min: 0.25, max: 64, step: 0.25 }).on("change", apply);
        preview.addInput(this.config.upper_preview, "size_cells", { min: 1, max: 51, step: 2 }).on("change", apply);
        preview.addInput(this.config.upper_preview, "opacity", { min: 0, max: 1, step: 0.01 }).on("change", apply);
        preview.addInput(this.config.upper_preview, "color", { view: "color" }).on("change", apply);
        return folder;
    }

    dispose() {
        if (this._disposed) return;
        this._disposed = true;
        this._deactivate("dispose");
        this._guiFolder = null;
        this.removeFromParent();
    }

    private _syncMetrics() {
        const runtime = this.state.runtime;
        this.metrics.mode = runtime.mode;
        this.metrics.direction = runtime.direction;
        this.metrics.progress = runtime.progress;
        this.metrics.upper_weight = runtime.upper_weight;
        this.metrics.surface_weight = runtime.surface_weight;
        this.metrics.transition_count = runtime.transition_count;
        this.metrics.last_request = runtime.last_request;
    }

    private _syncPreview(surfaceY: number, baseCellSize: number) {
        const shouldShow = this.config.upper_preview.enabled
            && this.state.runtime.upper_weight > 0.0001
            && this.config.upper_preview.opacity > 0;
        if (!shouldShow) {
            if (this._preview) this._preview.visible = false;
            return;
        }
        if (!this._preview) {
            this._preview = new UpperWorldPreview();
            this.add(this._preview);
        }
        this._preview.sync(
            this._focusCellWorld,
            surfaceY,
            baseCellSize,
            this.state.runtime.upper_weight,
            this.config.upper_preview,
        );
    }

    private _syncDebugView(surfaceY: number, baseCellSize: number) {
        if (!this.config.debug.enabled) {
            this._disposeDebugView();
            return;
        }
        if (!this._debugView) {
            this._debugView = new WorldTransitionDebugView();
            this.add(this._debugView);
        }
        this._debugView.sync(
            this._focusCellWorld,
            surfaceY,
            this.config.upper_preview.size_cells * baseCellSize,
            this.config.upper_preview.height_cells * baseCellSize,
        );
    }

    private _deactivate(source: string) {
        this.state.reset(source);
        this.metrics.enabled = false;
        this.metrics.altitude_world = 0;
        this.metrics.altitude_cells = 0;
        this.metrics.surface_lod = "near";
        this.metrics.lod_surface_weight = 1;
        this.metrics.focus_cell_x = 0;
        this.metrics.focus_cell_y = 0;
        this.metrics.focus_cell_z = 0;
        this._syncMetrics();
        this._disposePreview();
        this._disposeDebugView();
    }

    private _disposePreview() {
        this._preview?.dispose();
        this._preview = null;
    }

    private _disposeDebugView() {
        this._debugView?.dispose();
        this._debugView = null;
    }
}

export default WorldTransitionSystem;
