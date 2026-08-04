import { Vector2, Vector3 } from "three";

import { normalizeChSize } from "../../config";
import type { WorldFieldUniformTarget } from "../WorldField/WorldFieldTypes";

/** Базовый размер клетки мира-заглушки; совпадает с дефолтным WorldField.chunkSize. */
export const GRASS_STATIC_WORLD_CELL_SIZE = 5;

/**
 * Структурный carrier-порт production-подсистем Grass. Он содержит только
 * операции, которые реально нужны roots/interaction/snapshot, и не раскрывает
 * concrete WorldField классу Grass.
 */
export interface GrassWorldFieldPort {
    readonly origin: Vector3;
    readonly amplitude: number;
    readonly chunkConfig: { readonly chunkSize: number };
    readonly generator: {
        getChunkIndex(value: number, chunkSize: number): number;
    };
    bindMaterialUniforms(material: WorldFieldUniformTarget): void;
    getFieldShiftWorld(scale: number, out?: Vector3): Vector3;
    getDataFieldShiftWorld(scale: number, out?: Vector3): Vector3;
    worldToFieldPosition(world: Vector3, out: Vector2): Vector2;
    worldToDataFieldPosition(world: Vector3, out: Vector2): Vector2;
    fieldToWorldPosition(fieldX: number, fieldZ: number, y: number, out: Vector3): Vector3;
    dataFieldToWorldPosition(fieldX: number, fieldZ: number, y: number, out: Vector3): Vector3;
    worldToLayoutFieldXZ(worldX: number, worldZ: number, out: Vector2): Vector2;
    layoutFieldToWorldPosition(fieldX: number, fieldZ: number, y: number, out: Vector3): Vector3;
    getWorldPeriod(): number;
    getAuthoredWorldPeriod?(): number;
    sampleHeightWorld(position: Vector3): number;
    sampleGroundHeightMaskAtField(fieldX: number, fieldZ: number): number;
    sampleAuthoredGroundHeightMaskAtField?(fieldX: number, fieldZ: number): number;
    getGroundHeightMaskKey(): string;
    /** Desired authored recipe key; absent only on legacy/test contexts. */
    getAuthoredGroundHeightMaskKey?(): string;
}

/**
 * Узкий world-port травы: uniforms поля, окно чанков, якорь слоя и ground-mask
 * сэмплер. Ветер передаётся отдельным GrassWindContext; Grass не знает о
 * concrete MorphMesh. Эталон контракта — HeroWorldContext / ParticleWorldContext.
 */
export interface GrassWorldContext {
    readonly kind: "grass_world_context";
    readonly available: boolean;
    readonly unavailableReason: string | null;
    /**
     * Concrete carrier для chunk-подсистем травы (interaction atlas, tile
     * renderer, snapshot adapters). В заглушке null: эти подсистемы честно
     * простаивают; production ground renderer без world-port не создаётся.
     */
    readonly worldField: GrassWorldFieldPort | null;
    /** Мировая позиция якоря слоя травы. */
    getAnchorPosition(out: Vector3): Vector3;
    /** Полная ширина окна травы в world units для ch_size владельца. */
    getWindowWidth(chSize: number): number;
    /** Эффективное число чанков окна с учётом data-window мира. */
    getWindowChSize(chSize: number, minimum?: number): number;
    /** Размер базовой клетки мира в world units. */
    getChunkWorldSize(): number;
    /** Публикует общие uniforms поля в материал травы. */
    bindMaterialUniforms(material: WorldFieldUniformTarget): void;
    /** Регистрирует lifecycle-demand общей surface height texture. */
    setSurfaceTextureDemand(consumerId: string, enabled: boolean): void;
    /** Локальный render-сдвиг unwrapped production data-field (`-B`). */
    getFieldShiftWorld(out: Vector3): Vector3;
    /** Перевод world-позиции в unwrapped production data-field XZ. */
    worldToFieldPosition(world: Vector3, out: Vector2): Vector2;
    /** Период мира для детерминированной density-карты. */
    getWorldPeriod(): number;
    getAuthoredWorldPeriod?(): number;
    /** Амплитуда рельефа; нужна только высоте planned trace. */
    getTerrainAmplitude(): number;
    /** Ground Height Mask; заглушка возвращает 1 — трава разрешена везде. */
    sampleGroundHeightMaskAtField(fieldX: number, fieldZ: number): number;
    sampleAuthoredGroundHeightMaskAtField?(fieldX: number, fieldZ: number): number;
    getGroundHeightMaskKey(): string;
    /** Desired authored recipe key; absent only on legacy/test contexts. */
    getAuthoredGroundHeightMaskKey?(): string;
}

export type GrassWorldInput = GrassWorldContext | null | undefined;

export function getStaticGrassWindowWidth(chSize: number, minimum = 1) {
    return normalizeChSize(chSize, minimum) * GRASS_STATIC_WORLD_CELL_SIZE;
}

/** Нулевой контекст: трава рисуется над неподвижной пустой плоскостью, маски = 1. */
export const GRASS_STATIC_WORLD_CONTEXT: GrassWorldContext = {
    kind: "grass_world_context",
    available: false,
    unavailableReason: "No grass world provider attached",
    worldField: null,
    getAnchorPosition: (out) => out.set(0, 0, 0),
    getWindowWidth: (chSize) => getStaticGrassWindowWidth(chSize),
    getWindowChSize: (chSize, minimum = 1) => normalizeChSize(chSize, minimum),
    getChunkWorldSize: () => GRASS_STATIC_WORLD_CELL_SIZE,
    bindMaterialUniforms: () => undefined,
    setSurfaceTextureDemand: () => undefined,
    getFieldShiftWorld: (out) => out.set(0, 0, 0),
    worldToFieldPosition: (world, out) => out.set(world.x, world.z),
    getWorldPeriod: () => 0,
    getAuthoredWorldPeriod: () => 0,
    getTerrainAmplitude: () => 0,
    sampleGroundHeightMaskAtField: () => 1,
    sampleAuthoredGroundHeightMaskAtField: () => 1,
    getGroundHeightMaskKey: () => "static",
    getAuthoredGroundHeightMaskKey: () => "static",
};

export function resolveGrassWorldContext(input: GrassWorldInput): GrassWorldContext {
    if (!input) return GRASS_STATIC_WORLD_CONTEXT;
    return input.kind === "grass_world_context" ? input : GRASS_STATIC_WORLD_CONTEXT;
}
