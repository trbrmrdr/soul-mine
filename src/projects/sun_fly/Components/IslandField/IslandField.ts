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

import { addConfigEnableBinding, decorateTweakpaneFolder } from "../../../../base/tweakpane/TweakpaneTools";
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
    hashIslandFieldCell,
    islandFieldRecordKey,
    shouldGenerateIslandFieldRecord,
    type IslandFieldRecordShape,
} from "./IslandFieldGenerator";
import {
    ISLAND_FIELD_APPEARANCE_INFO,
    ISLAND_FIELD_GENERATION_INFO,
    ISLAND_FIELD_GUI,
    ISLAND_FIELD_ISLAND_TYPE_OPTIONS,
    ISLAND_FIELD_RESIDENCY_COLORS,
    ISLAND_FIELD_RESIDENCY_INFO,
    ISLAND_FIELD_RESIDENCY_LEGEND,
    ISLAND_FIELD_ROOT_INFO,
    ISLAND_FIELD_RUNTIME_MONITORS,
    ISLAND_FIELD_SHAPE_INFO,
} from "./IslandFieldGuiMeta";
import { IslandFieldVolumeTraceView } from "./IslandFieldVolumeTraceView";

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
    readonly visible: boolean;
    readonly triangles: number;
    readonly geometryBytes: number;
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
    worldField: WorldVolumeGridWorldField;
    config?: IslandFieldConfig;
}

interface IslandFieldRecord extends IslandFieldRecordView {
    tier: WorldVolumeResidencyTier;
    mesh: Mesh | null;
    resolution: number;
    hasMesh: boolean;
    triangles: number;
    geometryBytes: number;
    visible: boolean;
}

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
});

const resolveFocusPosition = (
    cameraOrPosition: Camera | { x: number; y: number; z: number },
    out: Vector3,
) => {
    const possibleCamera = cameraOrPosition as Camera;
    if (possibleCamera && typeof possibleCamera.getWorldPosition === "function") {
        return possibleCamera.getWorldPosition(out);
    }
    const position = cameraOrPosition as { x: number; y: number; z: number };
    return out.set(position.x, position.y, position.z);
};

/**
 * Experimental owner of sparse floating-island records. WorldVolumeGrid owns
 * coordinate conversion only; this class owns records, geometry and materials.
 */
export class IslandField extends Group {
    static guiFolder: FolderApi | null = null;

    readonly config: IslandFieldConfig;
    readonly metrics: IslandFieldMetrics = createMetrics();
    guiFolder: FolderApi | null = null;
    chunkGuiFolder: FolderApi | null = null;

    private readonly _worldField: WorldVolumeGridWorldField;
    private readonly _grid = new WorldVolumeGrid();
    private readonly _records = new Map<string, IslandFieldRecord>();
    private readonly _desiredKeys = new Set<string>();
    private readonly _configListeners = new Set<IslandFieldConfigListener>();
    private readonly _focusWorld = new Vector3();
    private readonly _focusCell = new Vector3(Number.NaN, Number.NaN, Number.NaN);
    private readonly _nextFocusCell = new Vector3();
    private readonly _rootWorld = new Vector3();
    private readonly _frustum = new Frustum();
    private readonly _viewProjection = new Matrix4();
    private readonly _recordWorldCenter = new Vector3();
    private readonly _recordSphere = new Sphere();

    private _materials: MeshStandardMaterial[] | null = null;
    private _debugTrace: IslandFieldVolumeTraceView | null = null;
    private _chunkLayerControl: ChunkLayerControl | null = null;
    private _generationStateKey = "";
    private _residencyStateKey = "";
    private _appearanceStateKey = "";
    private _lastCellSize = Number.NaN;
    private _residencyDirty = true;
    private _disposed = false;
    private _hasCameraFrustum = false;

    constructor(options: IslandFieldOptions | WorldVolumeGridWorldField) {
        super();
        this.name = "IslandField";
        this.matrixAutoUpdate = true;
        const resolvedOptions: IslandFieldOptions = "worldField" in options
            ? options as IslandFieldOptions
            : { worldField: options as WorldVolumeGridWorldField };
        this._worldField = resolvedOptions.worldField;
        this.config = resolvedOptions.config
            ? normalizeIslandFieldConfig(resolvedOptions.config, resolvedOptions.config)
            : createIslandFieldConfig();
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
     * Camera must be the active render/optimization camera. Position selects
     * residency; its projection frustum controls actual mesh visibility.
     */
    update(camera: Camera | { x: number; y: number; z: number }) {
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
        resolveFocusPosition(camera, this._focusWorld);
        this._grid.worldToCell(this._focusWorld, this._nextFocusCell);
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
        this._updateDebugTrace();

        if (!this.config.enabled) return;

        if (this._residencyDirty) {
            this._rebuildResidency();
            this._residencyDirty = false;
        }

        this.updateMatrixWorld(true);
        this._syncRecordMeshesForFrustum();
        this._refreshCurrentMetrics();
    }

    forEachRecord(visitor: (record: IslandFieldRecordView) => void) {
        this._records.forEach(visitor);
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

    addGui(folder: FolderApi) {
        this.guiFolder = IslandField.guiFolder = folder;
        decorateTweakpaneFolder(folder, ISLAND_FIELD_GUI.accent);
        addConfigEnableBinding({
            folder,
            model: this.config as unknown as Record<string, any>,
            key: "enabled",
            tooltip: ISLAND_FIELD_GUI.folder,
            onChange: () => {
                this.applyConfig();
                this._notifyConfig("enabled.header", true);
            },
        });
        this.getChunkLayerControl().mount(folder);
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
            else normalizeIslandFieldConfigInPlace(config);
            this._notifyConfig(reason, commit);
        };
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
            info: [
                ...ISLAND_FIELD_ROOT_INFO,
                ...ISLAND_FIELD_GENERATION_INFO,
                ...ISLAND_FIELD_SHAPE_INFO,
                ...ISLAND_FIELD_RESIDENCY_INFO,
                ...ISLAND_FIELD_APPEARANCE_INFO,
            ],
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
            },
            reset: {
                target: config as unknown as Record<string, any>,
                getDefaults: () => createIslandFieldConfig() as unknown as Record<string, any>,
                onReset: () => {
                    normalizeIslandFieldConfigInPlace(config);
                    this.applyConfig();
                    this._notifyConfig("reset", true);
                },
                tooltip: "Reset IslandField",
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
            sections: [
                {
                    id: "generation",
                    title: ISLAND_FIELD_GUI.generation,
                    foldable: true,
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
                        { id: "min_cell_y", label: "Min Cell Y", model: config.generation as unknown as Record<string, any>, key: "min_cell_y", min: -256, max: 256, step: 1, onChange: apply("generation.min_cell_y") },
                        { id: "max_cell_y", label: "Max Cell Y", model: config.generation as unknown as Record<string, any>, key: "max_cell_y", min: -256, max: 256, step: 1, onChange: apply("generation.max_cell_y") },
                        { id: "horizontal_jitter", label: "Horizontal Jitter, cells", model: config.generation as unknown as Record<string, any>, key: "horizontal_jitter_cells", min: 0, max: 0.48, step: 0.01, onChange: apply("generation.horizontal_jitter_cells") },
                        { id: "vertical_jitter", label: "Vertical Jitter, cells", model: config.generation as unknown as Record<string, any>, key: "vertical_jitter_cells", min: 0, max: 0.48, step: 0.01, onChange: apply("generation.vertical_jitter_cells") },
                    ],
                },
                {
                    id: "shape",
                    title: ISLAND_FIELD_GUI.shape,
                    foldable: true,
                    fields: [
                        { id: "radius_min", label: "Radius Min, cells", model: config.shape as unknown as Record<string, any>, key: "radius_min_cells", min: 0.15, max: 8, step: 0.05, onChange: apply("shape.radius_min_cells") },
                        { id: "radius_max", label: "Radius Max, cells", model: config.shape as unknown as Record<string, any>, key: "radius_max_cells", min: 0.15, max: 12, step: 0.05, onChange: apply("shape.radius_max_cells") },
                        { id: "top_relief", label: "Top Relief, cells", model: config.shape as unknown as Record<string, any>, key: "top_relief_cells", min: 0, max: 3, step: 0.02, onChange: apply("shape.top_relief_cells") },
                        { id: "edge_depth", label: "Edge Depth, cells", model: config.shape as unknown as Record<string, any>, key: "edge_depth_cells", min: 0.02, max: 2, step: 0.02, onChange: apply("shape.edge_depth_cells") },
                        { id: "core_depth", label: "Core Depth, cells", model: config.shape as unknown as Record<string, any>, key: "core_depth_cells", min: 0.02, max: 12, step: 0.05, onChange: apply("shape.core_depth_cells") },
                        { id: "underside_power", label: "Underside Power", model: config.shape as unknown as Record<string, any>, key: "underside_power", min: 0.25, max: 5, step: 0.05, onChange: apply("shape.underside_power") },
                        { id: "boundary_irregularity", label: "Boundary Irregularity", model: config.shape as unknown as Record<string, any>, key: "boundary_irregularity", min: 0, max: 0.42, step: 0.01, onChange: apply("shape.boundary_irregularity") },
                    ],
                },
                {
                    id: "quality",
                    title: ISLAND_FIELD_GUI.quality,
                    fields: [
                        { id: "max_records", label: "Record Budget", model: config.residency as unknown as Record<string, any>, key: "max_records", min: 1, max: 2048, step: 1, onChange: apply("residency.max_records"), quick: true },
                        { id: "near_resolution", label: "Near Resolution", model: config.residency as unknown as Record<string, any>, key: "near_resolution", min: 4, max: 64, step: 1, onChange: apply("residency.near_resolution") },
                        { id: "mid_resolution", label: "Mid Resolution", model: config.residency as unknown as Record<string, any>, key: "mid_resolution", min: 4, max: 64, step: 1, onChange: apply("residency.mid_resolution") },
                        { id: "far_resolution", label: "Far Resolution", model: config.residency as unknown as Record<string, any>, key: "far_resolution", min: 3, max: 64, step: 1, onChange: apply("residency.far_resolution") },
                    ],
                },
                {
                    id: "appearance",
                    title: ISLAND_FIELD_GUI.appearance,
                    foldable: true,
                    advanced: true,
                    fields: [
                        { id: "top_color", label: "Top Color", model: config.appearance as unknown as Record<string, any>, key: "top_color", onChange: apply("appearance.top_color") },
                        { id: "side_color", label: "Side Color", model: config.appearance as unknown as Record<string, any>, key: "side_color", onChange: apply("appearance.side_color") },
                        { id: "bottom_color", label: "Bottom Color", model: config.appearance as unknown as Record<string, any>, key: "bottom_color", onChange: apply("appearance.bottom_color") },
                        { id: "roughness", label: "Roughness", model: config.appearance as unknown as Record<string, any>, key: "roughness", min: 0, max: 1, step: 0.01, onChange: apply("appearance.roughness") },
                        { id: "metalness", label: "Metalness", model: config.appearance as unknown as Record<string, any>, key: "metalness", min: 0, max: 1, step: 0.01, onChange: apply("appearance.metalness") },
                        { id: "flat_shading", label: "Flat Shading", model: config.appearance as unknown as Record<string, any>, key: "flat_shading", kind: "boolean", onChange: apply("appearance.flat_shading") },
                        { id: "cast_shadows", label: "Cast Shadows", model: config.appearance as unknown as Record<string, any>, key: "cast_shadows", kind: "boolean", onChange: apply("appearance.cast_shadows") },
                        { id: "receive_shadows", label: "Receive Shadows", model: config.appearance as unknown as Record<string, any>, key: "receive_shadows", kind: "boolean", onChange: apply("appearance.receive_shadows") },
                    ],
                },
            ],
        });
    }

    private _rebuildResidency() {
        this._desiredKeys.clear();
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
            this._applyRecordTier(record, tier);
        }

        this._records.forEach((record, key) => {
            if (this._desiredKeys.has(key)) return;
            this._releaseRecord(record);
            this._records.delete(key);
            this.metrics.releasedRecords++;
        });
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
            visible: false,
            triangles: 0,
            geometryBytes: 0,
        };
    }

    private _applyRecordTier(record: IslandFieldRecord, tier: WorldVolumeResidencyTier) {
        record.tier = tier;
        if (tier === "preload" || tier === "outside") {
            this._releaseRecordMesh(record);
            return;
        }
        const resolution = tier === "near"
            ? this.config.residency.near_resolution
            : tier === "mid"
                ? this.config.residency.mid_resolution
                : this.config.residency.far_resolution;
        if (record.mesh && record.resolution === resolution) return;
        this._releaseRecordMesh(record);
    }

    private _ensureRecordMesh(record: IslandFieldRecord) {
        if (record.tier === "preload" || record.tier === "outside") return;
        const resolution = record.tier === "near"
            ? this.config.residency.near_resolution
            : record.tier === "mid"
                ? this.config.residency.mid_resolution
                : this.config.residency.far_resolution;
        if (record.mesh && record.resolution === resolution) return;
        this._releaseRecordMesh(record);
        const result = createIslandFieldGeometry(record.shape, resolution, this._grid.cellSize);
        const mesh = new Mesh(result.geometry, this._ensureMaterials());
        mesh.name = `IslandField:${record.key}:${record.tier}`;
        mesh.position.set(record.localX, record.localY, record.localZ);
        mesh.castShadow = this.config.appearance.cast_shadows;
        mesh.receiveShadow = this.config.appearance.receive_shadows;
        mesh.frustumCulled = false;
        this.add(mesh);
        record.mesh = mesh;
        record.resolution = resolution;
        record.hasMesh = true;
        record.visible = true;
        record.triangles = result.triangles;
        record.geometryBytes = result.bytes;
        this.metrics.geometryRebuilds++;
    }

    private _ensureMaterials() {
        if (this._materials) return this._materials;
        const appearance = this.config.appearance;
        this._materials = [
            new MeshStandardMaterial({
                color: appearance.top_color,
                roughness: appearance.roughness,
                metalness: appearance.metalness,
                flatShading: appearance.flat_shading,
            }),
            new MeshStandardMaterial({
                color: appearance.side_color,
                roughness: appearance.roughness,
                metalness: appearance.metalness,
                flatShading: appearance.flat_shading,
            }),
            new MeshStandardMaterial({
                color: appearance.bottom_color,
                roughness: appearance.roughness,
                metalness: appearance.metalness,
                flatShading: appearance.flat_shading,
            }),
        ];
        this._materials[0].name = "IslandFieldTop";
        this._materials[1].name = "IslandFieldSide";
        this._materials[2].name = "IslandFieldBottom";
        return this._materials;
    }

    private _applyAppearance() {
        if (!this._materials) return;
        const appearance = this.config.appearance;
        const colors = [appearance.top_color, appearance.side_color, appearance.bottom_color];
        this._materials.forEach((material, index) => {
            material.color.set(colors[index]);
            material.roughness = appearance.roughness;
            material.metalness = appearance.metalness;
            material.flatShading = appearance.flat_shading;
            material.needsUpdate = true;
        });
        this._records.forEach((record) => {
            if (!record.mesh) return;
            record.mesh.castShadow = appearance.cast_shadows;
            record.mesh.receiveShadow = appearance.receive_shadows;
        });
    }

    private _updateCameraFrustum(cameraOrPosition: Camera | { x: number; y: number; z: number }) {
        const camera = cameraOrPosition as Camera;
        if (!camera.projectionMatrix || !camera.matrixWorldInverse) {
            this._hasCameraFrustum = false;
            return;
        }
        camera.updateMatrixWorld();
        this._viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        this._frustum.setFromProjectionMatrix(this._viewProjection);
        this._hasCameraFrustum = true;
    }

    private _syncRecordMeshesForFrustum() {
        this._records.forEach((record) => {
            if (record.tier === "preload" || record.tier === "outside") {
                this._releaseRecordMesh(record);
                return;
            }
            const shape = record.shape;
            const baseRadius = this._grid.cellSize * Math.max(
                shape.radiusXCells * 1.5,
                shape.radiusZCells * 1.5,
                shape.coreDepthCells + shape.topReliefCells + shape.edgeDepthCells,
            );
            this.localToWorld(
                this._recordWorldCenter.set(record.localX, record.localY, record.localZ),
            );
            this._recordSphere.center.copy(this._recordWorldCenter);
            this._recordSphere.radius = Math.max(this._grid.cellSize * 0.25, baseRadius);
            const visible = !this._hasCameraFrustum || this._frustum.intersectsSphere(this._recordSphere);
            this._recordSphere.radius += this._grid.cellSize * 1.5;
            const shouldKeepGeometry = !this._hasCameraFrustum
                || this._frustum.intersectsSphere(this._recordSphere);
            if (!shouldKeepGeometry) {
                this._releaseRecordMesh(record);
                return;
            }
            this._ensureRecordMesh(record);
            if (!record.mesh) return;
            record.mesh.visible = visible;
            record.visible = visible;
        });
    }

    private _updateDebugTrace() {
        if (!this.config.debug.enabled) {
            this._releaseDebugTrace();
            return;
        }
        if (!this._debugTrace) {
            this._debugTrace = new IslandFieldVolumeTraceView();
            this.add(this._debugTrace);
        }
        const residency = this.config.residency;
        this._debugTrace.updateTrace(
            this._grid.cellSize,
            this._focusCell.x,
            this._focusCell.y,
            this._focusCell.z,
            this.config.debug.trace_height_offset,
            [
                { id: "far", window: residency.far_window, color: ISLAND_FIELD_RESIDENCY_COLORS.far },
                { id: "mid", window: residency.mid_window, color: ISLAND_FIELD_RESIDENCY_COLORS.mid },
                { id: "near", window: residency.near_window, color: ISLAND_FIELD_RESIDENCY_COLORS.near },
            ],
        );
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
        this._records.forEach((record) => {
            if (record.tier === "near") near++;
            else if (record.tier === "mid") mid++;
            else if (record.tier === "far") far++;
            else if (record.tier === "preload") preload++;
            if (record.mesh) {
                meshes++;
                if (record.visible) visible++;
                triangles += record.triangles;
                bytes += record.geometryBytes;
            }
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
    }

    private _releaseRecordMesh(record: IslandFieldRecord) {
        if (!record.mesh) return;
        record.mesh.geometry.dispose();
        record.mesh.removeFromParent();
        record.mesh = null;
        record.resolution = 0;
        record.hasMesh = false;
        record.visible = false;
        record.triangles = 0;
        record.geometryBytes = 0;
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
        this._releaseRecords();
        if (this._materials) {
            this._materials.forEach(material => material.dispose());
            this._materials = null;
        }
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
    }

    private _notifyConfig(reason: string, commit: boolean) {
        const change = { reason, commit };
        this._configListeners.forEach(listener => listener(this.config, change));
    }
}

export default IslandField;
