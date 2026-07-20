import { Vector2, Vector3 } from "three";

import type { WorldVolumeGridWorldField } from "../WorldWind/WorldVolumeGrid";

/** Базовый размер клетки мира-заглушки; совпадает с дефолтным WorldField.chunkSize. */
const STATIC_CELL_SIZE = 5;

/**
 * Нулевой мир для лабораторий и standalone-композиций: identity-преобразования
 * layout↔world и неподвижный origin. Острова генерируются из того же
 * детерминированного hash и рисуются без WorldField; WORLD_SCROLL отсутствует.
 */
export const ISLAND_FIELD_STATIC_WORLD_FIELD: WorldVolumeGridWorldField = {
    chunkConfig: { chunkSize: STATIC_CELL_SIZE },
    origin: new Vector3(0, 0, 0),
    worldToLayoutFieldXZ: (worldX: number, worldZ: number, out: Vector2) => out.set(worldX, worldZ),
    layoutFieldToWorldPosition: (fieldX: number, fieldZ: number, y: number, out: Vector3) => (
        out.set(fieldX, y, fieldZ)
    ),
};

export type IslandFieldWorldInput = WorldVolumeGridWorldField | null | undefined;

export function resolveIslandFieldWorldField(input: IslandFieldWorldInput): WorldVolumeGridWorldField {
    return input ?? ISLAND_FIELD_STATIC_WORLD_FIELD;
}
