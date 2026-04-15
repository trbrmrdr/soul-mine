import { Vector2, Vector3 } from "three";

import { WorldField } from "../Components/WorldField/WorldField";

export type FieldDebugLayoutState = {
    chunk_index_x: number;
    chunk_index_y: number;
    chunk_index_z: number;
    center_field_x: number;
    center_local_y: number;
    center_field_z: number;
    main_chunk_size: number;
    sub_chunk_size: number;
    sub_chunks_per_axis: number;
};

const _tmpAnchorField = new Vector2();

export class FieldDebugLayout {
    readonly worldField: WorldField;

    private readonly _anchorProvider: () => Vector3 | null | undefined;
    private readonly _state: FieldDebugLayoutState = {
        chunk_index_x: 0,
        chunk_index_y: 0,
        chunk_index_z: 0,
        center_field_x: 0,
        center_local_y: 0,
        center_field_z: 0,
        main_chunk_size: 1,
        sub_chunk_size: 0.5,
        sub_chunks_per_axis: 2,
    };
    private _stateKey = "";

    constructor(
        worldField: WorldField,
        anchorProvider: () => Vector3 | null | undefined = () => null,
    ) {
        this.worldField = worldField;
        this._anchorProvider = anchorProvider;
    }

    update() {
        const anchor = this._anchorProvider?.() ?? this.worldField.origin;
        const mainChunkSize = Math.max(0.25, Number(this.worldField.chunkConfig.chunkSize) || 1);
        const subChunkSize = mainChunkSize * 0.5;
        const cellSize = subChunkSize;

        this.worldField.worldToFieldXZ(anchor.x, anchor.z, _tmpAnchorField);
        const chunkIndexX = Math.round(_tmpAnchorField.x / cellSize);
        const chunkIndexY = Math.round((anchor.y - this.worldField.origin.y) / cellSize);
        const chunkIndexZ = Math.round(_tmpAnchorField.y / cellSize);

        const nextKey = [
            mainChunkSize.toFixed(6),
            subChunkSize.toFixed(6),
            cellSize.toFixed(6),
            chunkIndexX,
            chunkIndexY,
            chunkIndexZ,
        ].join("|");

        if (nextKey === this._stateKey) return false;

        this._state.chunk_index_x = chunkIndexX;
        this._state.chunk_index_y = chunkIndexY;
        this._state.chunk_index_z = chunkIndexZ;
        this._state.center_field_x = chunkIndexX * cellSize;
        this._state.center_local_y = chunkIndexY * cellSize;
        this._state.center_field_z = chunkIndexZ * cellSize;
        this._state.main_chunk_size = mainChunkSize;
        this._state.sub_chunk_size = subChunkSize;
        this._state.sub_chunks_per_axis = Math.max(1, Math.round(mainChunkSize / Math.max(0.0001, subChunkSize)));
        this._stateKey = nextKey;
        return true;
    }

    getState() {
        return this._state;
    }

    getStateKey() {
        return this._stateKey;
    }
}
