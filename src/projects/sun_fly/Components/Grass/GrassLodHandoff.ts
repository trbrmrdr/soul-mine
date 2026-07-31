export type GrassLodBand = "near" | "mid" | "far";

export type GrassTileLodHandoffInput = {
    band: GrassLodBand;
    chunkX: number;
    chunkZ: number;
    fieldCenterX: number;
    fieldCenterZ: number;
    tileSize: number;
    nearTiles: number;
    midTiles: number;
    blendWorld: number;
};

export type GrassLocalRootLodInput = {
    rootLocalX: number;
    rootLocalZ: number;
    localTileCenterX: number;
    localTileCenterZ: number;
    nearHalf: number;
    midHalf: number;
    grassWindowSize: number;
    outerEdgeFade: number;
    transitionCurve?: (value: number) => number;
};

export type GrassLocalRootLodSample = {
    rootRadius: number;
    band: GrassLodBand;
    edgeAlpha: number;
};

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

/**
 * CPU regression mirror of the ground shader's local LOD frame.
 * Absolute field coordinates deliberately do not enter this calculation.
 */
export function getGrassLocalRootLodSample(
    input: GrassLocalRootLodInput,
): GrassLocalRootLodSample {
    const rootX = (Number(input.rootLocalX) || 0) + (Number(input.localTileCenterX) || 0);
    const rootZ = (Number(input.rootLocalZ) || 0) + (Number(input.localTileCenterZ) || 0);
    const rootRadius = Math.max(Math.abs(rootX), Math.abs(rootZ));
    const nearHalf = Math.max(0, Number(input.nearHalf) || 0);
    const midHalf = Math.max(nearHalf, Number(input.midHalf) || 0);
    const band: GrassLodBand = rootRadius < nearHalf
        ? "near"
        : rootRadius >= midHalf ? "far" : "mid";
    const outerEdgeFade = Math.max(0, Number(input.outerEdgeFade) || 0);
    if (outerEdgeFade <= 0.0001) return { rootRadius, band, edgeAlpha: 1 };

    const windowHalf = Math.max(0, Number(input.grassWindowSize) || 0) * 0.5;
    const edgeK = clamp01((rootRadius - (windowHalf - outerEdgeFade)) / outerEdgeFade);
    const curvedEdgeK = clamp01(input.transitionCurve?.(edgeK) ?? edgeK);
    return {
        rootRadius,
        band,
        edgeAlpha: 1 - curvedEdgeK,
    };
}

/**
 * Continuous internal LOD weight for one retained tile.
 *
 * Residency still changes only on a focus-cell crossing. The dense buffer is
 * already at the sparse population at that crossing, so replacing Mid/Near or
 * Far/Mid geometry cannot expose a whole chunk in one frame.
 */
export function getGrassTileLodHandoff(input: GrassTileLodHandoffInput) {
    if (input.band === "far") return 1;
    const tileSize = Math.max(0.0001, Number(input.tileSize) || 1);
    const blendChunks = Math.max(0, Number(input.blendWorld) || 0) / tileSize;
    if (blendChunks <= 0.0001) return 1;

    const centerChunkX = (Number(input.fieldCenterX) || 0) / tileSize;
    const centerChunkZ = (Number(input.fieldCenterZ) || 0) / tileSize;
    const tileRadius = Math.max(
        Math.abs(input.chunkX - centerChunkX),
        Math.abs(input.chunkZ - centerChunkZ),
    );
    const boundary = input.band === "near"
        ? Math.max(1, Number(input.nearTiles) || 1) * 0.5
        : Math.max(1, Number(input.midTiles) || 1) * 0.5;
    return clamp01((boundary - tileRadius) / blendChunks);
}
