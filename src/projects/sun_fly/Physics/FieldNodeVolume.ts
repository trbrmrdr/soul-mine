import { Vector3 } from "three";

import { WorldField } from "../Components/WorldField/WorldField";
import { computeFieldHeightWeight, computeNearFieldWeight, createFieldSample, FieldProfile } from "./FieldSample";

export type FieldNodeVolumeConfig = {
    chunk_size: number;
    chunk_window_xz: number;
    volume_size_y: number;
    sample_resolution: number;
    target_center_field_x: number;
    target_center_local_y: number;
    target_center_field_z: number;
    stream_batch_layers: number;
    max_nodes: number;
};

export type FieldNodeLayerAxis = "x" | "y" | "z";

export type FieldNodeChunkState = {
    chunk_index_x: number;
    chunk_index_y: number;
    chunk_index_z: number;
    center_field_x: number;
    center_local_y: number;
    center_field_z: number;
    size_x: number;
    size_y: number;
    size_z: number;
    cell_size: number;
    resolution_x: number;
    resolution_y: number;
    resolution_z: number;
    stream_axis: FieldNodeLayerAxis;
    pending_layers: number;
};

export type FieldNodeVolumeDiagnostics = {
    requested_sample_resolution: number;
    effective_sample_resolution: number;
    requested_nodes: number;
    sampled_nodes: number;
    sample_node_budget: number;
    budget_overflow: number;
    budget_hits: number;
    rebuilds: number;
    samples_total: number;
};

export type FieldNodeSamplingGridRequest = {
    requested_sample_resolution: number;
    chunk_size: number;
    size_x: number;
    size_y: number;
    size_z: number;
    sample_node_budget: number;
};

export type FieldNodeSamplingGrid = {
    requested_sample_resolution: number;
    effective_sample_resolution: number;
    requested_nodes: number;
    sampled_nodes: number;
    sample_node_budget: number;
    budget_overflow: number;
    cell_size: number;
    resolution_x: number;
    resolution_y: number;
    resolution_z: number;
    effective_size_x: number;
    effective_size_y: number;
    effective_size_z: number;
};

export type FieldNodeSample = {
    position_local: Vector3;
    phi: number;
    surface_w: number;
    inside: boolean;
    gravity_v: Vector3;
    flow_v: Vector3;
    slope_v: Vector3;
    hold_v: Vector3;
    drag_v: Vector3;
    boundary_v: Vector3;
    total_v: Vector3;
    field_w: number;
    flow_w: number;
    hold_w: number;
};

const _tmpProbeWorld = new Vector3();
const _tmpSafeNormal = new Vector3();
const _tmpGravityNormal = new Vector3();
const _tmpGravityTangent = new Vector3();
const _tmpHold = new Vector3();
const _tmpDrag = new Vector3();
const _tmpBoundaryBase = new Vector3();
const _tmpBoundary = new Vector3();
const _tmpTotal = new Vector3();

function clamp01(v: number) {
    return Math.min(1, Math.max(0, v));
}

function snapToCellIndex(value: number, cellSize: number) {
    return Math.round(value / cellSize);
}

function toSignedDir(v: number): -1 | 1 {
    return v >= 0 ? 1 : -1;
}

function resolveAxisCellCount(size: number, cellSize: number) {
    return Math.max(1, Math.ceil(size / Math.max(0.000000001, cellSize) - 1e-9));
}

function safeNodeProduct(countX: number, countY: number, countZ: number) {
    const product = countX * countY * countZ;
    return Number.isSafeInteger(product) ? product : Number.MAX_SAFE_INTEGER;
}

export function resolveFieldNodeSamplingGrid(request: FieldNodeSamplingGridRequest): FieldNodeSamplingGrid {
    const chunkSize = Math.max(0.000000001, Number(request.chunk_size) || 0.000000001);
    const sizeX = Math.max(0.000000001, Number(request.size_x) || 0.000000001);
    const sizeY = Math.max(0.000000001, Number(request.size_y) || 0.000000001);
    const sizeZ = Math.max(0.000000001, Number(request.size_z) || 0.000000001);
    const requestedSampleResolution = Math.max(1, Math.floor(Number(request.requested_sample_resolution) || 1));
    const maxNodes = Math.max(1, Math.floor(Number(request.sample_node_budget) || 1));
    const requestedCellSize = chunkSize / requestedSampleResolution;
    const requestedX = resolveAxisCellCount(sizeX, requestedCellSize);
    const requestedY = resolveAxisCellCount(sizeY, requestedCellSize);
    const requestedZ = resolveAxisCellCount(sizeZ, requestedCellSize);
    const requestedNodes = safeNodeProduct(requestedX, requestedY, requestedZ);

    let cellSize = requestedCellSize;
    let resolutionX = requestedX;
    let resolutionY = requestedY;
    let resolutionZ = requestedZ;
    if (requestedNodes > maxNodes) {
        // Integer sample resolution заканчивается на 1, но это не повод нарушать
        // hard budget. Ищем единый более крупный куб, который покрывает весь extent;
        // количество клеток по каждой оси округляется вверх, поэтому края не режутся.
        let low = requestedCellSize;
        let high = Math.max(requestedCellSize, sizeX, sizeY, sizeZ);
        for (let iteration = 0; iteration < 64; iteration++) {
            const middle = (low + high) * 0.5;
            const countX = resolveAxisCellCount(sizeX, middle);
            const countY = resolveAxisCellCount(sizeY, middle);
            const countZ = resolveAxisCellCount(sizeZ, middle);
            if (safeNodeProduct(countX, countY, countZ) <= maxNodes) {
                high = middle;
            } else {
                low = middle;
            }
        }

        // Небольшой запас переводит найденную discontinuous ceil-границу на
        // безопасную сторону и не даёт floating-point погрешности срезать край.
        cellSize = high * (1 + 1e-9);
        resolutionX = resolveAxisCellCount(sizeX, cellSize);
        resolutionY = resolveAxisCellCount(sizeY, cellSize);
        resolutionZ = resolveAxisCellCount(sizeZ, cellSize);
        if (safeNodeProduct(resolutionX, resolutionY, resolutionZ) > maxNodes) {
            cellSize = Math.max(sizeX, sizeY, sizeZ) * (1 + 1e-9);
            resolutionX = resolveAxisCellCount(sizeX, cellSize);
            resolutionY = resolveAxisCellCount(sizeY, cellSize);
            resolutionZ = resolveAxisCellCount(sizeZ, cellSize);
        }
    }

    const sampledNodes = safeNodeProduct(resolutionX, resolutionY, resolutionZ);
    return {
        requested_sample_resolution: requestedSampleResolution,
        effective_sample_resolution: chunkSize / cellSize,
        requested_nodes: requestedNodes,
        sampled_nodes: sampledNodes,
        sample_node_budget: maxNodes,
        budget_overflow: Math.max(0, requestedNodes - maxNodes),
        cell_size: cellSize,
        resolution_x: resolutionX,
        resolution_y: resolutionY,
        resolution_z: resolutionZ,
        effective_size_x: resolutionX * cellSize,
        effective_size_y: resolutionY * cellSize,
        effective_size_z: resolutionZ * cellSize,
    };
}

export class FieldNodeVolume {
    readonly worldField: WorldField;

    private readonly _diagnostics: FieldNodeVolumeDiagnostics = {
        requested_sample_resolution: 1,
        effective_sample_resolution: 1,
        requested_nodes: 0,
        sampled_nodes: 0,
        sample_node_budget: 0,
        budget_overflow: 0,
        budget_hits: 0,
        rebuilds: 0,
        samples_total: 0,
    };
    readonly diagnostics: Readonly<FieldNodeVolumeDiagnostics> = this._diagnostics;

    private readonly _profileProvider: () => FieldProfile | null | undefined;
    private readonly _fallbackProfile: FieldProfile = {
        gravity_v: new Vector3(0, -1, 0),
        field_h: 0.4,
        field_curve_mode: "CURVE",
        field_curve: [0, 0, 1, 1],
        near_h: 0.4,
        hold_k: 0,
        hold_target_phi: 0,
        flow_k: 0,
        block_k: 1,
        soft_depth: 0,
        stick_k: 0,
        drag_k: 0,
        friction_k: 0,
    };
    private readonly _sample = createFieldSample();
    private readonly _nodes: FieldNodeSample[] = [];
    private readonly _grid: (FieldNodeSample | null)[] = [];
    private readonly _chunkState: FieldNodeChunkState = {
        chunk_index_x: 0,
        chunk_index_y: 0,
        chunk_index_z: 0,
        center_field_x: 0,
        center_local_y: 0,
        center_field_z: 0,
        size_x: 1,
        size_y: 1,
        size_z: 1,
        cell_size: 1,
        resolution_x: 1,
        resolution_y: 1,
        resolution_z: 1,
        stream_axis: "x",
        pending_layers: 0,
    };
    private _layoutKey = "";
    private _sampleKey = "";
    private _stateKey = "";
    private _version = 0;
    private _hasVolume = false;
    private _lastBudgetRequestedNodes = -1;
    private _lastBudgetLimit = -1;
    private _lastBudgetSampledNodes = -1;

    constructor(
        worldField: WorldField,
        profileProvider: () => FieldProfile | null | undefined,
        _anchorProvider: () => Vector3 | null | undefined = () => null,
    ) {
        this.worldField = worldField;
        this._profileProvider = profileProvider;
    }

    update(config: FieldNodeVolumeConfig) {
        const chunkSize = Math.max(0.1, Number(config.chunk_size) || 0.1);
        const chunkWindowXZ = Math.max(1, Math.floor(Number(config.chunk_window_xz) || 1));
        const sizeX = chunkSize * chunkWindowXZ;
        const sizeZ = chunkSize * chunkWindowXZ;
        const sizeY = Math.max(chunkSize, Number(config.volume_size_y) || chunkSize);
        const requestedSampleResolution = Math.max(1, Math.floor(Number(config.sample_resolution) || 1));
        const maxNodes = Math.max(4096, Math.floor(Number(config.max_nodes) || 4096));
        const samplingGrid = resolveFieldNodeSamplingGrid({
            requested_sample_resolution: requestedSampleResolution,
            chunk_size: chunkSize,
            size_x: sizeX,
            size_y: sizeY,
            size_z: sizeZ,
            sample_node_budget: maxNodes,
        });
        const cellSize = samplingGrid.cell_size;
        const resolutionX = samplingGrid.resolution_x;
        const resolutionY = samplingGrid.resolution_y;
        const resolutionZ = samplingGrid.resolution_z;
        // При дробном effective resolution крайние клетки дают только симметричный
        // padding: исходный физический extent всегда целиком остаётся внутри объёма.
        const effectiveSizeX = samplingGrid.effective_size_x;
        const effectiveSizeY = samplingGrid.effective_size_y;
        const effectiveSizeZ = samplingGrid.effective_size_z;
        const sampledNodes = samplingGrid.sampled_nodes;
        const budgetOverflow = samplingGrid.budget_overflow;
        const budgetRequestChanged = samplingGrid.requested_nodes !== this._lastBudgetRequestedNodes
            || maxNodes !== this._lastBudgetLimit
            || sampledNodes !== this._lastBudgetSampledNodes;
        if (budgetOverflow > 0 && budgetRequestChanged) {
            this._diagnostics.budget_hits++;
        }
        this._lastBudgetRequestedNodes = samplingGrid.requested_nodes;
        this._lastBudgetLimit = maxNodes;
        this._lastBudgetSampledNodes = sampledNodes;
        this._diagnostics.requested_sample_resolution = requestedSampleResolution;
        this._diagnostics.effective_sample_resolution = samplingGrid.effective_sample_resolution;
        this._diagnostics.requested_nodes = samplingGrid.requested_nodes;
        this._diagnostics.sampled_nodes = sampledNodes;
        this._diagnostics.sample_node_budget = maxNodes;
        this._diagnostics.budget_overflow = budgetOverflow;
        const targetCenterFieldX = Number(config.target_center_field_x) || 0;
        const targetCenterLocalY = Number(config.target_center_local_y) || 0;
        const targetCenterFieldZ = Number(config.target_center_field_z) || 0;
        const streamBatchLayers = Math.max(1, Math.floor(Number(config.stream_batch_layers) || 1));
        const profile = this._resolveFieldProfile();
        const nextLayoutKey = this._getLayoutKey(effectiveSizeX, effectiveSizeY, effectiveSizeZ, cellSize, resolutionX, resolutionY, resolutionZ);
        const nextSampleKey = this._getSampleKey(profile, this._getWorldChunkRevisionKey({
            targetCenterFieldX,
            targetCenterFieldZ,
            effectiveSizeX,
            effectiveSizeZ,
            cellSize,
        }));

        let changed = false;

        if (!this._hasVolume || nextLayoutKey !== this._layoutKey) {
            this._initializeVolume({
                sizeX: effectiveSizeX,
                sizeY: effectiveSizeY,
                sizeZ: effectiveSizeZ,
                cellSize,
                resolutionX,
                resolutionY,
                resolutionZ,
                targetCenterFieldX,
                targetCenterLocalY,
                targetCenterFieldZ,
                profile,
            });
            this._diagnostics.rebuilds++;
            this._layoutKey = nextLayoutKey;
            this._sampleKey = nextSampleKey;
            changed = true;
        } else {
            if (nextSampleKey !== this._sampleKey) {
                this._sampleKey = nextSampleKey;
                this._resampleAll(profile);
                this._diagnostics.rebuilds++;
                changed = true;
            }

            const changedByStreaming = this._streamTowardsTarget({
                targetCenterFieldX,
                targetCenterLocalY,
                targetCenterFieldZ,
                streamBatchLayers,
                profile,
            });
            if (changedByStreaming) {
                changed = true;
            } else {
                this._chunkState.pending_layers = 0;
            }
        }

        if (changed) {
            this._version++;
            this._stateKey = this._composeStateKey();
        }

        return changed;
    }

    getStateKey() {
        return this._stateKey;
    }

    getNodes() {
        return this._nodes;
    }

    getChunkState() {
        return this._chunkState;
    }

    private _resolveFieldProfile() {
        return this._profileProvider?.() ?? this._fallbackProfile;
    }

    private _getLayoutKey(
        sizeX: number,
        sizeY: number,
        sizeZ: number,
        cellSize: number,
        resolutionX: number,
        resolutionY: number,
        resolutionZ: number,
    ) {
        return [
            sizeX.toFixed(6),
            sizeY.toFixed(6),
            sizeZ.toFixed(6),
            cellSize.toFixed(6),
            resolutionX,
            resolutionY,
            resolutionZ,
        ].join("|");
    }

    private _getSampleKey(profile: FieldProfile, worldChunkRevisionKey: string) {
        return [
            worldChunkRevisionKey,
            this.worldField.amplitude.toFixed(6),
            this.worldField.speed.x.toFixed(6),
            this.worldField.speed.y.toFixed(6),
            profile.gravity_v.x.toFixed(6),
            profile.gravity_v.y.toFixed(6),
            profile.gravity_v.z.toFixed(6),
            profile.field_h.toFixed(6),
            profile.field_curve_mode,
            profile.field_curve.map(v => v.toFixed(6)).join(","),
            profile.near_h.toFixed(6),
            profile.hold_k.toFixed(6),
            profile.hold_target_phi.toFixed(6),
            profile.flow_k.toFixed(6),
            profile.block_k.toFixed(6),
            profile.soft_depth.toFixed(6),
            profile.stick_k.toFixed(6),
            profile.drag_k.toFixed(6),
            profile.friction_k.toFixed(6),
        ].join("|");
    }

    /**
     * Read-only fingerprint только production-чанков текущего debug-окна:
     * terrain rebuild обязан инвалидировать samples, но для этого нельзя
     * обходить весь WorldField window или создавать mirror-карту.
     */
    private _getWorldChunkRevisionKey({
        targetCenterFieldX,
        targetCenterFieldZ,
        effectiveSizeX,
        effectiveSizeZ,
        cellSize,
    }: {
        targetCenterFieldX: number;
        targetCenterFieldZ: number;
        effectiveSizeX: number;
        effectiveSizeZ: number;
        cellSize: number;
    }) {
        const chunkSize = Math.max(0.000000001, Number(this.worldField.chunkConfig.chunkSize) || 0.000000001);
        const centerFieldX = this._hasVolume ? this._chunkState.center_field_x : targetCenterFieldX;
        const centerFieldZ = this._hasVolume ? this._chunkState.center_field_z : targetCenterFieldZ;
        const halfCell = cellSize * 0.5;
        const minChunkX = this.worldField.generator.getChunkIndex(centerFieldX - effectiveSizeX * 0.5 + halfCell, chunkSize);
        const maxChunkX = this.worldField.generator.getChunkIndex(centerFieldX + effectiveSizeX * 0.5 - halfCell, chunkSize);
        const minChunkZ = this.worldField.generator.getChunkIndex(centerFieldZ - effectiveSizeZ * 0.5 + halfCell, chunkSize);
        const maxChunkZ = this.worldField.generator.getChunkIndex(centerFieldZ + effectiveSizeZ * 0.5 - halfCell, chunkSize);
        let hash = 2166136261;
        let count = 0;
        for (let chunkZ = minChunkZ; chunkZ <= maxChunkZ; chunkZ++) {
            for (let chunkX = minChunkX; chunkX <= maxChunkX; chunkX++) {
                const chunk = this.worldField.activeChunks.get(this.worldField.generator.getChunkKey(chunkX, chunkZ));
                hash = Math.imul(hash ^ (chunkX | 0), 16777619) >>> 0;
                hash = Math.imul(hash ^ (chunkZ | 0), 16777619) >>> 0;
                hash = Math.imul(hash ^ (chunk?.revision ?? 0), 16777619) >>> 0;
                count++;
            }
        }
        return `${count}:${hash}`;
    }

    private _composeStateKey() {
        return [
            this._layoutKey,
            this._sampleKey,
            this._chunkState.chunk_index_x,
            this._chunkState.chunk_index_y,
            this._chunkState.chunk_index_z,
            this._version,
        ].join("|");
    }

    private _initializeVolume(args: {
        sizeX: number;
        sizeY: number;
        sizeZ: number;
        cellSize: number;
        resolutionX: number;
        resolutionY: number;
        resolutionZ: number;
        targetCenterFieldX: number;
        targetCenterLocalY: number;
        targetCenterFieldZ: number;
        profile: FieldProfile;
    }) {
        this._hasVolume = true;
        this._chunkState.size_x = args.sizeX;
        this._chunkState.size_y = args.sizeY;
        this._chunkState.size_z = args.sizeZ;
        this._chunkState.cell_size = args.cellSize;
        this._chunkState.resolution_x = args.resolutionX;
        this._chunkState.resolution_y = args.resolutionY;
        this._chunkState.resolution_z = args.resolutionZ;
        this._chunkState.chunk_index_x = snapToCellIndex(args.targetCenterFieldX, args.cellSize);
        this._chunkState.chunk_index_y = snapToCellIndex(args.targetCenterLocalY, args.cellSize);
        this._chunkState.chunk_index_z = snapToCellIndex(args.targetCenterFieldZ, args.cellSize);
        this._chunkState.center_field_x = this._chunkState.chunk_index_x * args.cellSize;
        this._chunkState.center_local_y = this._chunkState.chunk_index_y * args.cellSize;
        this._chunkState.center_field_z = this._chunkState.chunk_index_z * args.cellSize;
        this._chunkState.stream_axis = "x";
        this._chunkState.pending_layers = 0;

        this._grid.length = args.resolutionX * args.resolutionY * args.resolutionZ;
        this._grid.fill(null);

        for (let iy = 0; iy < args.resolutionY; iy++) {
            for (let iz = 0; iz < args.resolutionZ; iz++) {
                for (let ix = 0; ix < args.resolutionX; ix++) {
                    this._grid[this._getNodeIndex(ix, iy, iz)] = this._buildNode(ix, iy, iz, args.profile);
                }
            }
        }
        this._syncNodeListFromGrid();
    }

    private _resampleAll(profile: FieldProfile) {
        for (let iy = 0; iy < this._chunkState.resolution_y; iy++) {
            for (let iz = 0; iz < this._chunkState.resolution_z; iz++) {
                for (let ix = 0; ix < this._chunkState.resolution_x; ix++) {
                    this._grid[this._getNodeIndex(ix, iy, iz)] = this._buildNode(ix, iy, iz, profile);
                }
            }
        }
        this._syncNodeListFromGrid();
    }

    private _streamTowardsTarget({
        targetCenterFieldX,
        targetCenterLocalY,
        targetCenterFieldZ,
        streamBatchLayers,
        profile,
    }: {
        targetCenterFieldX: number;
        targetCenterLocalY: number;
        targetCenterFieldZ: number;
        streamBatchLayers: number;
        profile: FieldProfile;
    }) {
        const targetIndexX = snapToCellIndex(targetCenterFieldX, this._chunkState.cell_size);
        const targetIndexY = snapToCellIndex(targetCenterLocalY, this._chunkState.cell_size);
        const targetIndexZ = snapToCellIndex(targetCenterFieldZ, this._chunkState.cell_size);

        const deltaX = targetIndexX - this._chunkState.chunk_index_x;
        const deltaY = targetIndexY - this._chunkState.chunk_index_y;
        const deltaZ = targetIndexZ - this._chunkState.chunk_index_z;

        this._chunkState.pending_layers = Math.abs(deltaX) + Math.abs(deltaY) + Math.abs(deltaZ);
        if (this._chunkState.pending_layers <= 0) {
            return false;
        }

        let changed = false;
        changed = this._applyAxisShiftBatch("x", deltaX, streamBatchLayers, profile) || changed;
        changed = this._applyAxisShiftBatch("y", deltaY, streamBatchLayers, profile) || changed;
        changed = this._applyAxisShiftBatch("z", deltaZ, streamBatchLayers, profile) || changed;

        if (changed) {
            this._syncNodeListFromGrid();
        }
        return changed;
    }

    private _applyAxisShiftBatch(
        axis: FieldNodeLayerAxis,
        delta: number,
        streamBatchLayers: number,
        profile: FieldProfile,
    ) {
        if (delta === 0) return false;
        const dir = toSignedDir(delta);
        const steps = Math.min(Math.abs(delta), streamBatchLayers);
        this._chunkState.stream_axis = axis;
        for (let i = 0; i < steps; i++) {
            this._shiftGrid(axis, dir);
            this._moveWindow(axis, dir);
            this._fillIncomingLayer(axis, dir, profile);
        }
        return steps > 0;
    }

    private _shiftGrid(axis: FieldNodeLayerAxis, dir: -1 | 1) {
        const lastX = this._chunkState.resolution_x - 1;
        const lastY = this._chunkState.resolution_y - 1;
        const lastZ = this._chunkState.resolution_z - 1;

        if (axis === "x") {
            for (let iy = 0; iy < this._chunkState.resolution_y; iy++) {
                for (let iz = 0; iz < this._chunkState.resolution_z; iz++) {
                    if (dir > 0) {
                        for (let ix = 0; ix < lastX; ix++) {
                            this._grid[this._getNodeIndex(ix, iy, iz)] = this._grid[this._getNodeIndex(ix + 1, iy, iz)];
                        }
                        this._grid[this._getNodeIndex(lastX, iy, iz)] = null;
                    } else {
                        for (let ix = lastX; ix > 0; ix--) {
                            this._grid[this._getNodeIndex(ix, iy, iz)] = this._grid[this._getNodeIndex(ix - 1, iy, iz)];
                        }
                        this._grid[this._getNodeIndex(0, iy, iz)] = null;
                    }
                }
            }
            return;
        }

        if (axis === "y") {
            for (let iz = 0; iz < this._chunkState.resolution_z; iz++) {
                for (let ix = 0; ix < this._chunkState.resolution_x; ix++) {
                    if (dir > 0) {
                        for (let iy = 0; iy < lastY; iy++) {
                            this._grid[this._getNodeIndex(ix, iy, iz)] = this._grid[this._getNodeIndex(ix, iy + 1, iz)];
                        }
                        this._grid[this._getNodeIndex(ix, lastY, iz)] = null;
                    } else {
                        for (let iy = lastY; iy > 0; iy--) {
                            this._grid[this._getNodeIndex(ix, iy, iz)] = this._grid[this._getNodeIndex(ix, iy - 1, iz)];
                        }
                        this._grid[this._getNodeIndex(ix, 0, iz)] = null;
                    }
                }
            }
            return;
        }

        for (let iy = 0; iy < this._chunkState.resolution_y; iy++) {
            for (let ix = 0; ix < this._chunkState.resolution_x; ix++) {
                if (dir > 0) {
                    for (let iz = 0; iz < lastZ; iz++) {
                        this._grid[this._getNodeIndex(ix, iy, iz)] = this._grid[this._getNodeIndex(ix, iy, iz + 1)];
                    }
                    this._grid[this._getNodeIndex(ix, iy, lastZ)] = null;
                } else {
                    for (let iz = lastZ; iz > 0; iz--) {
                        this._grid[this._getNodeIndex(ix, iy, iz)] = this._grid[this._getNodeIndex(ix, iy, iz - 1)];
                    }
                    this._grid[this._getNodeIndex(ix, iy, 0)] = null;
                }
            }
        }
    }

    private _moveWindow(axis: FieldNodeLayerAxis, dir: -1 | 1) {
        const delta = this._chunkState.cell_size * dir;

        if (axis === "x") {
            this._chunkState.chunk_index_x += dir;
            this._chunkState.center_field_x += delta;
            return;
        }
        if (axis === "y") {
            this._chunkState.chunk_index_y += dir;
            this._chunkState.center_local_y += delta;
            return;
        }

        this._chunkState.chunk_index_z += dir;
        this._chunkState.center_field_z += delta;
    }

    private _fillIncomingLayer(axis: FieldNodeLayerAxis, dir: -1 | 1, profile: FieldProfile) {
        if (axis === "x") {
            const incomingIndex = dir > 0 ? this._chunkState.resolution_x - 1 : 0;
            for (let iy = 0; iy < this._chunkState.resolution_y; iy++) {
                for (let iz = 0; iz < this._chunkState.resolution_z; iz++) {
                    this._grid[this._getNodeIndex(incomingIndex, iy, iz)] = this._buildNode(incomingIndex, iy, iz, profile);
                }
            }
            return;
        }

        if (axis === "y") {
            const incomingIndex = dir > 0 ? this._chunkState.resolution_y - 1 : 0;
            for (let iz = 0; iz < this._chunkState.resolution_z; iz++) {
                for (let ix = 0; ix < this._chunkState.resolution_x; ix++) {
                    this._grid[this._getNodeIndex(ix, incomingIndex, iz)] = this._buildNode(ix, incomingIndex, iz, profile);
                }
            }
            return;
        }

        const incomingIndex = dir > 0 ? this._chunkState.resolution_z - 1 : 0;
        for (let iy = 0; iy < this._chunkState.resolution_y; iy++) {
            for (let ix = 0; ix < this._chunkState.resolution_x; ix++) {
                this._grid[this._getNodeIndex(ix, iy, incomingIndex)] = this._buildNode(ix, iy, incomingIndex, profile);
            }
        }
    }

    private _buildNode(ix: number, iy: number, iz: number, profile: FieldProfile) {
        this._diagnostics.samples_total++;
        const halfX = this._chunkState.size_x * 0.5;
        const halfY = this._chunkState.size_y * 0.5;
        const halfZ = this._chunkState.size_z * 0.5;
        const cellSize = this._chunkState.cell_size;
        const surfaceBand = Math.max(cellSize * 0.75, 0.0001);

        const fieldX = this._chunkState.center_field_x - halfX + (ix + 0.5) * cellSize;
        const localY = this._chunkState.center_local_y - halfY + (iy + 0.5) * cellSize;
        const fieldZ = this._chunkState.center_field_z - halfZ + (iz + 0.5) * cellSize;
        const worldY = this.worldField.origin.y + localY;
        const probeWorld = this.worldField.fieldToWorldPosition(fieldX, fieldZ, worldY, _tmpProbeWorld);
        const sample = this._sampleCarrierField(fieldX, fieldZ, probeWorld, profile);

        _tmpSafeNormal.copy(sample.normal);
        if (_tmpSafeNormal.lengthSq() <= 0.000001) {
            _tmpSafeNormal.set(0, 1, 0);
        } else {
            _tmpSafeNormal.normalize();
        }

        const gravityDotNormal = sample.gravity_v.dot(_tmpSafeNormal);
        _tmpGravityNormal.copy(_tmpSafeNormal).multiplyScalar(gravityDotNormal);
        _tmpGravityTangent.copy(sample.gravity_v).sub(_tmpGravityNormal);

        _tmpBoundaryBase.set(fieldX, localY, fieldZ);
        _tmpBoundary.set(
            fieldX,
            sample.boundary_point.y - this.worldField.origin.y,
            fieldZ,
        ).sub(_tmpBoundaryBase);

        const fieldW = clamp01(sample.field_w);
        const flowW = clamp01(fieldW * sample.flow_k);
        const holdW = clamp01(fieldW * sample.hold_k);
        const dragW = clamp01(fieldW * sample.drag_k);
        const fieldDistance = sample.phi - sample.hold_target_phi;
        _tmpHold.set(0, 0, 0);
        if (holdW > 0.000001 && Math.abs(fieldDistance) > 0.000001) {
            _tmpHold.copy(_tmpSafeNormal).multiplyScalar(-toSignedDir(fieldDistance) * holdW);
        }

        _tmpDrag.set(0, 0, 0);
        if (dragW > 0.000001 && sample.flow_v.lengthSq() > 0.000001) {
            _tmpDrag.copy(sample.flow_v).normalize().multiplyScalar(dragW);
        }

        _tmpTotal.copy(sample.gravity_v)
            .add(sample.flow_v)
            .add(_tmpHold)
            .add(_tmpDrag)
            .add(_tmpBoundary);

        const surfaceW = clamp01(1 - Math.abs(sample.phi) / surfaceBand);
        return {
            position_local: new Vector3(fieldX, localY, fieldZ),
            phi: sample.phi,
            surface_w: surfaceW,
            inside: sample.phi < 0,
            gravity_v: sample.gravity_v.clone(),
            flow_v: sample.flow_v.clone(),
            slope_v: _tmpGravityTangent.clone(),
            hold_v: _tmpHold.clone(),
            drag_v: _tmpDrag.clone(),
            boundary_v: _tmpBoundary.clone(),
            total_v: _tmpTotal.clone(),
            field_w: fieldW,
            flow_w: flowW,
            hold_w: holdW,
        };
    }

    private _sampleCarrierField(fieldX: number, fieldZ: number, probeWorld: Vector3, profile: FieldProfile) {
        const sample = this._sample;
        const boundaryLocalY = this.worldField.sampleHeightField(fieldX, fieldZ);
        const boundaryWorldY = this.worldField.origin.y + boundaryLocalY;

        sample.phi = probeWorld.y - boundaryWorldY;
        sample.boundary_point.set(probeWorld.x, boundaryWorldY, probeWorld.z);
        sample.normal.copy(this._sampleCarrierNormal(fieldX, fieldZ));
        sample.flow_v.set(this.worldField.speed.x, 0, this.worldField.speed.y);
        sample.gravity_v.copy(profile.gravity_v);
        sample.field_h = profile.field_h;
        sample.field_curve_mode = profile.field_curve_mode;
        sample.field_curve = profile.field_curve;
        sample.field_w = computeFieldHeightWeight(
            sample.phi - profile.hold_target_phi,
            sample.field_h,
            sample.field_curve,
            sample.field_curve_mode,
        );
        sample.near_h = profile.near_h;
        sample.boundary_w = computeNearFieldWeight(sample.phi, sample.near_h);
        sample.hold_k = profile.hold_k;
        sample.hold_target_phi = profile.hold_target_phi;
        sample.flow_k = profile.flow_k;
        sample.block_k = profile.block_k;
        sample.soft_depth = profile.soft_depth;
        sample.stick_k = profile.stick_k;
        sample.drag_k = profile.drag_k;
        sample.friction_k = profile.friction_k;
        return sample;
    }

    private _sampleCarrierNormal(fieldX: number, fieldZ: number) {
        return this.worldField.sampleNormalField(fieldX, fieldZ);
    }

    private _getNodeIndex(ix: number, iy: number, iz: number) {
        return iy * this._chunkState.resolution_z * this._chunkState.resolution_x
            + iz * this._chunkState.resolution_x
            + ix;
    }

    private _syncNodeListFromGrid() {
        this._nodes.length = 0;
        this._grid.forEach((node) => {
            if (node) this._nodes.push(node);
        });
    }
}
