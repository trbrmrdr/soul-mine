import { IUniform, ShaderMaterial, Texture, Vector2, Vector3 } from "three";
import { HeightParams } from "../MorphMesh/heightField";

export type WorldFieldSyncInput = HeightParams & {
    origin: Vector3;
};

export type WorldFieldState = WorldFieldSyncInput & {
    dPosMapTime: Vector2;
};

export type AnyUniformMap = Record<string, IUniform>;

export type WorldChunkWindowMode = "1x1" | "3x3" | "5x5";

export interface WorldChunkConfig {
    enabled: boolean;
    windowMode: WorldChunkWindowMode;
    chunkSize: number;
    chunkResolution: number;
    autoRebuild: boolean;
    debugShowGrid: boolean;
    debugShowCenterChunk: boolean;
    debugShowLocalBounds: boolean;
    debugShowSamples: boolean;
    debugShowStartPoints: boolean;
}

export interface WorldFieldChunkData {
    key: string;
    chunkX: number;
    chunkZ: number;
    centerX: number;
    centerZ: number;
    size: number;
    resolution: number;
    px: number;
    heights: Float32Array;
    ready: boolean;
    revision: number;
}

// Базовый набор uniform поля, который повторяется во всех клиентах WorldField.
export interface WorldFieldUniforms extends AnyUniformMap {
    time: IUniform<number>;
    amplitude: IUniform<number>;
    frequency: IUniform<number>;
    speed: IUniform<Vector2>;
    confCamera_target: IUniform<Vector3>;
    uFieldOffset: IUniform<Vector2>;
    uDPosMap_time: IUniform<Vector2 | null>;
    uDpos: IUniform<Vector3>;
}

// Общий набор uniform для чтения высоты из RT карты поверхности.
export interface WorldFieldHeightTextureUniforms extends AnyUniformMap {
    uTexture_height: IUniform<Texture | null>;
    uTexture_size: IUniform<number>;
    uTexture_px: IUniform<number>;
}

export type WorldFieldUniformTarget<T extends AnyUniformMap = WorldFieldUniforms> = ShaderMaterial | T;
