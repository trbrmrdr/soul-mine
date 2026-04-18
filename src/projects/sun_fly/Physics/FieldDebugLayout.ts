import { Vector3 } from "three";

import { WorldField } from "../Components/WorldField/WorldField";

export type FieldDebugLayoutState = {
    center_chunk_x: number;
    center_chunk_z: number;
    chunk_index_y: number;
    center_field_x: number;
    center_local_y: number;
    center_field_z: number;
    main_chunk_size: number;
    vector_chunk_size: number;
    vector_chunk_window: number;
    vector_chunk_window_y: number;
    vector_size_x: number;
    vector_size_y: number;
    vector_size_z: number;
};

export class FieldDebugLayout {
    readonly worldField: WorldField;

    private readonly _anchorProvider: () => Vector3 | null | undefined;
    private readonly _state: FieldDebugLayoutState = {
        center_chunk_x: 0,
        center_chunk_z: 0,
        chunk_index_y: 0,
        center_field_x: 0,
        center_local_y: 0,
        center_field_z: 0,
        main_chunk_size: 1,
        vector_chunk_size: 1,
        vector_chunk_window: 3,
        vector_chunk_window_y: 1,
        vector_size_x: 3,
        vector_size_y: 1,
        vector_size_z: 3,
    };
    private _stateKey = "";

    constructor(
        worldField: WorldField,
        anchorProvider: () => Vector3 | null | undefined = () => null,
    ) {
        this.worldField = worldField;
        this._anchorProvider = anchorProvider;
    }

    update(config: {
        center_chunk_x: number;
        center_chunk_z: number;
        vector_chunk_window: number;
        vector_debug_thickness: number;
    }) {
        const anchor = this._anchorProvider?.() ?? this.worldField.origin;
        const mainChunkSize = Math.max(0.25, Number(this.worldField.chunkConfig.chunkSize) || 1);
        const vectorChunkWindow = Math.max(1, Math.floor(Number(config.vector_chunk_window) || 1));
        const vectorDebugThickness = Math.max(0.001, Number(config.vector_debug_thickness) || 0.001);
        const vectorChunkWindowY = Math.max(1, Math.ceil(vectorDebugThickness / mainChunkSize));
        const centerChunkX = Math.round(Number(config.center_chunk_x) || 0);
        const centerChunkZ = Math.round(Number(config.center_chunk_z) || 0);
        const surfaceWorldY = this.worldField.sampleHeightWorld(anchor);
        const centerLocalY = surfaceWorldY - this.worldField.origin.y;
        const chunkIndexY = Math.round(centerLocalY / mainChunkSize);

        const nextKey = [
            mainChunkSize.toFixed(6),
            centerChunkX,
            centerChunkZ,
            chunkIndexY,
            vectorChunkWindow,
            vectorChunkWindowY,
            vectorDebugThickness.toFixed(6),
        ].join("|");

        if (nextKey === this._stateKey) return false;

        this._state.center_chunk_x = centerChunkX;
        this._state.center_chunk_z = centerChunkZ;
        this._state.chunk_index_y = chunkIndexY;
        this._state.center_field_x = centerChunkX * mainChunkSize;
        this._state.center_local_y = chunkIndexY * mainChunkSize;
        this._state.center_field_z = centerChunkZ * mainChunkSize;
        this._state.main_chunk_size = mainChunkSize;
        this._state.vector_chunk_size = mainChunkSize;
        this._state.vector_chunk_window = vectorChunkWindow;
        this._state.vector_chunk_window_y = vectorChunkWindowY;
        this._state.vector_size_x = mainChunkSize * vectorChunkWindow;
        this._state.vector_size_y = Math.max(mainChunkSize * vectorChunkWindowY, vectorDebugThickness);
        this._state.vector_size_z = mainChunkSize * vectorChunkWindow;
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
