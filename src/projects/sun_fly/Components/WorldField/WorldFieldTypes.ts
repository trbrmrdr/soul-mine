import { IUniform, ShaderMaterial, Texture, Vector2, Vector3 } from "three";
import { HeightParams } from "../MorphMesh/heightField";

export type WorldFieldSyncInput = HeightParams & {
    origin: Vector3;
};

export type WorldFieldState = WorldFieldSyncInput & {
    dPosMapTime: Vector2;
};

export type AnyUniformMap = Record<string, IUniform>;

// Базовый набор uniform поля, который повторяется во всех клиентах WorldField.
export interface WorldFieldUniforms extends AnyUniformMap {
    time: IUniform<number>;
    amplitude: IUniform<number>;
    frequency: IUniform<number>;
    speed: IUniform<Vector2>;
    uFieldOffset: IUniform<Vector2>;
    uDPosMap_time: IUniform<Vector2 | null>;
    uDpos: IUniform<Vector3>;
}

// Общий набор uniform для чтения высоты из RT карты поверхности.
export interface WorldFieldHeightTextureUniforms extends AnyUniformMap {
    uTexture_height: IUniform<Texture | null>;
    uTexture_size: IUniform<number>;
    uTexture_px: IUniform<number>;
    uTexture_offset: IUniform<Vector2>;
    /** Physical tile of the logical minimum chunk in the ring atlas. */
    uTexture_ring_offset: IUniform<Vector2>;
    /** Number of canonical chunks along one side of the published window. */
    uTexture_window_chunks: IUniform<number>;
    /** Height intervals inside one canonical chunk (tile side is +1). */
    uTexture_chunk_resolution: IUniform<number>;
    // Смещение локального сектора относительно центра surface texture.
    // Для grass/particle остаётся нулевым.
    uMeshFieldOffset: IUniform<Vector2>;
}

export type WorldFieldUniformTarget<T extends AnyUniformMap = WorldFieldUniforms> = ShaderMaterial | T;
