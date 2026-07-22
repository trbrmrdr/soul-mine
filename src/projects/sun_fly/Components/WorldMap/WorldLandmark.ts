import type { WorldMapAabb, WorldMapPoint3 } from "./WorldMapDocument";

/**
 * Authored landmark не является Hero start, teleport target или runtime record.
 * Его координаты принадлежат неподвижному authored-домену до WORLD_SCROLL.
 */
export type WorldLandmarkDescriptor = {
    readonly id: string;
    readonly archetypeId: string;
    readonly authoredPosition: WorldMapPoint3;
    readonly authoredAabb: WorldMapAabb;
};

const CENTRAL_SPIRE_LANDMARK: WorldLandmarkDescriptor = Object.freeze({
    id: "sun_fly.landmark.central_spire",
    archetypeId: "sun_fly.landmark.spire",
    authoredPosition: Object.freeze({
        x: 0,
        y: 0,
        z: 0,
    }),
    authoredAabb: Object.freeze({
        minX: -4,
        maxX: 4,
        minY: -1,
        maxY: 15,
        minZ: -4,
        maxZ: 4,
    }),
});

/**
 * Единственный канонический каталог landmark-ов SunFly. Map и scene consumers
 * читают эти же readonly descriptor-ы и не создают локальные копии координат.
 */
export const SUN_FLY_WORLD_LANDMARKS: ReadonlyArray<WorldLandmarkDescriptor> = Object.freeze([
    CENTRAL_SPIRE_LANDMARK,
]);
