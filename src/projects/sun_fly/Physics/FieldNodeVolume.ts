import { Vector2, Vector3 } from "three";

import { WorldField } from "../Components/WorldField/WorldField";
import { createFieldSample, FieldProfile } from "./FieldSample";
import { sampleSurfaceField } from "./SurfaceFieldAdapter";

export type FieldNodeVolumeConfig = {
    local_chunk_size: number;
    cube_resolution: number;
};

export type FieldNodeLayerAxis = "x" | "y" | "z";

export type FieldNodeChunkState = {
    chunk_index_x: number;
    chunk_index_y: number;
    chunk_index_z: number;
    center_field_x: number;
    center_local_y: number;
    center_field_z: number;
    size: number;
    cell_size: number;
    stream_axis: FieldNodeLayerAxis;
    pending_layers: number;
};

export type FieldNodeSample = {
    position_local: Vector3;
    boundary_point_local: Vector3;
    phi: number;
    surface_w: number;
    inside: boolean;
    on_surface: boolean;
    normal: Vector3;
    gravity_v: Vector3;
    flow_v: Vector3;
    slope_v: Vector3;
    boundary_v: Vector3;
    total_v: Vector3;
};

type LayerShift = {
    axis: FieldNodeLayerAxis;
    dir: -1 | 1;
};

const _tmpAnchorField = new Vector2();
const _tmpProbeWorld = new Vector3();
const _tmpSafeNormal = new Vector3();
const _tmpGravityNormal = new Vector3();
const _tmpGravityTangent = new Vector3();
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

export class FieldNodeVolume {
    readonly worldField: WorldField;

    private readonly _profileProvider: () => FieldProfile | null | undefined;
    private readonly _anchorProvider: () => Vector3 | null | undefined;
    private readonly _fallbackProfile: FieldProfile = {
        gravity_v: new Vector3(0, -1, 0),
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
        size: 1,
        cell_size: 1,
        stream_axis: "x",
        pending_layers: 0,
    };
    private _resolution = 0;
    private _layoutKey = "";
    private _sampleKey = "";
    private _stateKey = "";
    private _version = 0;
    private _hasVolume = false;

    constructor(
        worldField: WorldField,
        profileProvider: () => FieldProfile | null | undefined,
        anchorProvider: () => Vector3 | null | undefined = () => null,
    ) {
        this.worldField = worldField;
        this._profileProvider = profileProvider;
        this._anchorProvider = anchorProvider;
    }

    update(config: FieldNodeVolumeConfig) {
        const size = Math.max(0.1, Number(config.local_chunk_size) || 0.1);
        const resolution = Math.max(1, Math.floor(Number(config.cube_resolution) || 1));
        const cellSize = size / resolution;
        const anchor = this._resolveAnchor();
        const profile = this._resolveFieldProfile();
        const nextLayoutKey = this._getLayoutKey(size, resolution);
        const nextSampleKey = this._getSampleKey(profile);

        let changed = false;

        if (!this._hasVolume || nextLayoutKey !== this._layoutKey) {
            this._initializeVolume(size, resolution, cellSize, anchor, profile);
            this._layoutKey = nextLayoutKey;
            this._sampleKey = nextSampleKey;
            changed = true;
        } else {
            if (nextSampleKey !== this._sampleKey) {
                this._sampleKey = nextSampleKey;
                this._resampleAll(profile);
                changed = true;
            }

            const shift = this._resolveLayerShift(anchor);
            if (shift) {
                this._applyLayerShift(shift, profile);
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

    private _resolveAnchor() {
        const anchor = this._anchorProvider?.();
        return anchor ?? this.worldField.origin;
    }

    private _resolveFieldProfile() {
        return this._profileProvider?.() ?? this._fallbackProfile;
    }

    private _getLayoutKey(size: number, resolution: number) {
        return [size.toFixed(6), resolution].join("|");
    }

    private _getSampleKey(profile: FieldProfile) {
        return [
            this.worldField.amplitude.toFixed(6),
            this.worldField.speed.x.toFixed(6),
            this.worldField.speed.y.toFixed(6),
            profile.gravity_v.x.toFixed(6),
            profile.gravity_v.y.toFixed(6),
            profile.gravity_v.z.toFixed(6),
            profile.block_k.toFixed(6),
            profile.soft_depth.toFixed(6),
            profile.stick_k.toFixed(6),
            profile.drag_k.toFixed(6),
            profile.friction_k.toFixed(6),
        ].join("|");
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

    private _initializeVolume(
        size: number,
        resolution: number,
        cellSize: number,
        anchor: Vector3,
        profile: FieldProfile,
    ) {
        this.worldField.worldToFieldXZ(anchor.x, anchor.z, _tmpAnchorField);

        this._resolution = resolution;
        this._hasVolume = true;
        this._grid.length = resolution * resolution * resolution;
        this._grid.fill(null);

        this._chunkState.size = size;
        this._chunkState.cell_size = cellSize;
        this._chunkState.chunk_index_x = snapToCellIndex(_tmpAnchorField.x, cellSize);
        this._chunkState.chunk_index_y = snapToCellIndex(anchor.y - this.worldField.origin.y, cellSize);
        this._chunkState.chunk_index_z = snapToCellIndex(_tmpAnchorField.y, cellSize);
        this._chunkState.center_field_x = this._chunkState.chunk_index_x * cellSize;
        this._chunkState.center_local_y = this._chunkState.chunk_index_y * cellSize;
        this._chunkState.center_field_z = this._chunkState.chunk_index_z * cellSize;
        this._chunkState.stream_axis = "x";
        this._chunkState.pending_layers = 0;

        for (let iy = 0; iy < resolution; iy++) {
            for (let iz = 0; iz < resolution; iz++) {
                for (let ix = 0; ix < resolution; ix++) {
                    this._grid[this._getNodeIndex(ix, iy, iz)] = this._buildNode(ix, iy, iz, profile);
                }
            }
        }
        this._syncNodeListFromGrid();
    }

    private _resampleAll(profile: FieldProfile) {
        for (let iy = 0; iy < this._resolution; iy++) {
            for (let iz = 0; iz < this._resolution; iz++) {
                for (let ix = 0; ix < this._resolution; ix++) {
                    this._grid[this._getNodeIndex(ix, iy, iz)] = this._buildNode(ix, iy, iz, profile);
                }
            }
        }
        this._syncNodeListFromGrid();
    }

    private _resolveLayerShift(anchor: Vector3): LayerShift | null {
        const half = this._chunkState.size * 0.5;
        this.worldField.worldToFieldXZ(anchor.x, anchor.z, _tmpAnchorField);

        const overflowX = this._getAxisOverflow(_tmpAnchorField.x - this._chunkState.center_field_x, half);
        const overflowY = this._getAxisOverflow((anchor.y - this.worldField.origin.y) - this._chunkState.center_local_y, half);
        const overflowZ = this._getAxisOverflow(_tmpAnchorField.y - this._chunkState.center_field_z, half);

        const absX = Math.abs(overflowX);
        const absY = Math.abs(overflowY);
        const absZ = Math.abs(overflowZ);

        this._chunkState.pending_layers =
            this._getPendingAxisLayers(absX) +
            this._getPendingAxisLayers(absY) +
            this._getPendingAxisLayers(absZ);

        if (absX <= 0 && absY <= 0 && absZ <= 0) {
            return null;
        }

        if (absX >= absZ && absX >= absY) {
            this._chunkState.stream_axis = "x";
            return { axis: "x", dir: toSignedDir(overflowX) };
        }
        if (absZ >= absX && absZ >= absY) {
            this._chunkState.stream_axis = "z";
            return { axis: "z", dir: toSignedDir(overflowZ) };
        }
        this._chunkState.stream_axis = "y";
        return { axis: "y", dir: toSignedDir(overflowY) };
    }

    private _getAxisOverflow(offsetFromCenter: number, half: number) {
        if (offsetFromCenter > half) return offsetFromCenter - half;
        if (offsetFromCenter < -half) return offsetFromCenter + half;
        return 0;
    }

    private _getPendingAxisLayers(overflow: number) {
        if (overflow <= 0) return 0;
        return Math.ceil(overflow / this._chunkState.cell_size);
    }

    private _applyLayerShift(shift: LayerShift, profile: FieldProfile) {
        this._shiftGrid(shift.axis, shift.dir);
        this._moveWindow(shift.axis, shift.dir);
        this._fillIncomingLayer(shift.axis, shift.dir, profile);
        this._syncNodeListFromGrid();
    }

    private _shiftGrid(axis: FieldNodeLayerAxis, dir: -1 | 1) {
        const last = this._resolution - 1;

        if (axis === "x") {
            for (let iy = 0; iy < this._resolution; iy++) {
                for (let iz = 0; iz < this._resolution; iz++) {
                    if (dir > 0) {
                        for (let ix = 0; ix < last; ix++) {
                            this._grid[this._getNodeIndex(ix, iy, iz)] = this._grid[this._getNodeIndex(ix + 1, iy, iz)];
                        }
                        this._grid[this._getNodeIndex(last, iy, iz)] = null;
                    } else {
                        for (let ix = last; ix > 0; ix--) {
                            this._grid[this._getNodeIndex(ix, iy, iz)] = this._grid[this._getNodeIndex(ix - 1, iy, iz)];
                        }
                        this._grid[this._getNodeIndex(0, iy, iz)] = null;
                    }
                }
            }
            return;
        }

        if (axis === "y") {
            for (let iz = 0; iz < this._resolution; iz++) {
                for (let ix = 0; ix < this._resolution; ix++) {
                    if (dir > 0) {
                        for (let iy = 0; iy < last; iy++) {
                            this._grid[this._getNodeIndex(ix, iy, iz)] = this._grid[this._getNodeIndex(ix, iy + 1, iz)];
                        }
                        this._grid[this._getNodeIndex(ix, last, iz)] = null;
                    } else {
                        for (let iy = last; iy > 0; iy--) {
                            this._grid[this._getNodeIndex(ix, iy, iz)] = this._grid[this._getNodeIndex(ix, iy - 1, iz)];
                        }
                        this._grid[this._getNodeIndex(ix, 0, iz)] = null;
                    }
                }
            }
            return;
        }

        for (let iy = 0; iy < this._resolution; iy++) {
            for (let ix = 0; ix < this._resolution; ix++) {
                if (dir > 0) {
                    for (let iz = 0; iz < last; iz++) {
                        this._grid[this._getNodeIndex(ix, iy, iz)] = this._grid[this._getNodeIndex(ix, iy, iz + 1)];
                    }
                    this._grid[this._getNodeIndex(ix, iy, last)] = null;
                } else {
                    for (let iz = last; iz > 0; iz--) {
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
        const incomingIndex = dir > 0 ? this._resolution - 1 : 0;

        if (axis === "x") {
            for (let iy = 0; iy < this._resolution; iy++) {
                for (let iz = 0; iz < this._resolution; iz++) {
                    this._grid[this._getNodeIndex(incomingIndex, iy, iz)] = this._buildNode(incomingIndex, iy, iz, profile);
                }
            }
            return;
        }

        if (axis === "y") {
            for (let iz = 0; iz < this._resolution; iz++) {
                for (let ix = 0; ix < this._resolution; ix++) {
                    this._grid[this._getNodeIndex(ix, incomingIndex, iz)] = this._buildNode(ix, incomingIndex, iz, profile);
                }
            }
            return;
        }

        for (let iy = 0; iy < this._resolution; iy++) {
            for (let ix = 0; ix < this._resolution; ix++) {
                this._grid[this._getNodeIndex(ix, iy, incomingIndex)] = this._buildNode(ix, iy, incomingIndex, profile);
            }
        }
    }

    private _buildNode(ix: number, iy: number, iz: number, profile: FieldProfile) {
        const size = this._chunkState.size;
        const half = size * 0.5;
        const cellSize = this._chunkState.cell_size;
        const surfaceBand = Math.max(cellSize * 0.75, 0.0001);

        const fieldX = this._chunkState.center_field_x - half + (ix + 0.5) * cellSize;
        const localY = this._chunkState.center_local_y - half + (iy + 0.5) * cellSize;
        const fieldZ = this._chunkState.center_field_z - half + (iz + 0.5) * cellSize;
        const worldY = this.worldField.origin.y + localY;
        const probeWorld = this.worldField.fieldToWorldPosition(fieldX, fieldZ, worldY, _tmpProbeWorld);
        const sample = sampleSurfaceField(this.worldField, probeWorld, profile, this._sample);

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

        _tmpTotal.copy(sample.gravity_v)
            .add(sample.flow_v)
            .add(_tmpBoundary);

        const surfaceW = clamp01(1 - Math.abs(sample.phi) / surfaceBand);
        return {
            position_local: new Vector3(fieldX, localY, fieldZ),
            boundary_point_local: new Vector3(fieldX, sample.boundary_point.y - this.worldField.origin.y, fieldZ),
            phi: sample.phi,
            surface_w: surfaceW,
            inside: sample.phi < 0,
            on_surface: surfaceW > 0.001,
            normal: _tmpSafeNormal.clone(),
            gravity_v: sample.gravity_v.clone(),
            flow_v: sample.flow_v.clone(),
            slope_v: _tmpGravityTangent.clone(),
            boundary_v: _tmpBoundary.clone(),
            total_v: _tmpTotal.clone(),
        };
    }

    private _getNodeIndex(ix: number, iy: number, iz: number) {
        return iy * this._resolution * this._resolution + iz * this._resolution + ix;
    }

    private _syncNodeListFromGrid() {
        this._nodes.length = 0;
        this._grid.forEach((node) => {
            if (node) this._nodes.push(node);
        });
    }
}
