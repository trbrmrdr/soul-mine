import { Vector2, Vector3 } from "three";

import { normalizeChSize } from "../../config";
import type { WorldField } from "../WorldField/WorldField";
import type { WorldFieldUniformTarget } from "../WorldField/WorldFieldTypes";

/** Базовый размер клетки мира-заглушки; совпадает с дефолтным WorldField.chunkSize. */
export const GRASS_STATIC_WORLD_CELL_SIZE = 5;

/** Значения legacy Surface Wind sync (MorphMesh Environment) для local-ветра травы. */
export type GrassSurfaceWindSyncState = {
    directionDeg: number;
    speed: number;
    bendStrength: number;
    waveScale: number;
};

/**
 * Узкий world-port травы: uniforms поля, окно чанков, якорь слоя, ground-mask
 * сэмплер и legacy surface-wind sync. Grass не знает о concrete MorphMesh;
 * эталон контракта — HeroWorldContext / ParticleWorldContext.
 */
export interface GrassWorldContext {
    readonly kind: "grass_world_context";
    readonly available: boolean;
    readonly unavailableReason: string | null;
    /**
     * Concrete carrier для chunk-подсистем травы (interaction atlas, tile
     * renderer, snapshot adapters). В заглушке null: эти подсистемы честно
     * простаивают, а трава рисуется legacy-окном над пустой плоскостью.
     */
    readonly worldField: WorldField | null;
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
    /** Мировой сдвиг потока поля. */
    getFieldShiftWorld(out: Vector3): Vector3;
    /** Перевод world-позиции в field-space XZ. */
    worldToFieldPosition(world: Vector3, out: Vector2): Vector2;
    /** Период мира для детерминированной density-карты. */
    getWorldPeriod(): number;
    /** Амплитуда рельефа; нужна только высоте planned trace. */
    getTerrainAmplitude(): number;
    /** Ground Height Mask; заглушка возвращает 1 — трава разрешена везде. */
    sampleGroundHeightMaskAtField(fieldX: number, fieldZ: number): number;
    getGroundHeightMaskKey(): string;
    /** Legacy Surface Wind sync; false = синка нет, out не заполняется. */
    getSurfaceWindSync(out: GrassSurfaceWindSyncState): boolean;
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
    getFieldShiftWorld: (out) => out.set(0, 0, 0),
    worldToFieldPosition: (world, out) => out.set(world.x, world.z),
    getWorldPeriod: () => 0,
    getTerrainAmplitude: () => 0,
    sampleGroundHeightMaskAtField: () => 1,
    getGroundHeightMaskKey: () => "static",
    getSurfaceWindSync: () => false,
};

export function resolveGrassWorldContext(input: GrassWorldInput): GrassWorldContext {
    if (!input) return GRASS_STATIC_WORLD_CONTEXT;
    return input.kind === "grass_world_context" ? input : GRASS_STATIC_WORLD_CONTEXT;
}
