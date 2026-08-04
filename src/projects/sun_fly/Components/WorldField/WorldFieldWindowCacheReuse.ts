import type { WorldFieldChunk } from "./WorldFieldChunk";
import type { WorldFieldChunkLru } from "./WorldFieldChunkLru";
import { createWorldFieldChunkCacheKey } from "./WorldFieldGenerationKey";
import {
    planWorldFieldWindow,
    type WorldFieldWindowCoord,
} from "./WorldFieldWindowReuse";


export type WorldFieldCachedWindowPlan = {
    readonly chunks: Map<string, WorldFieldChunk>;
    readonly retainedKeys: Set<string>;
    readonly missing: WorldFieldWindowCoord[];
    readonly changedCoords: WorldFieldWindowCoord[];
    readonly retained: number;
    readonly pendingReused: number;
    readonly cacheReused: number;
    readonly leaving: ReadonlyMap<string, WorldFieldChunk>;
};

export type WorldFieldPendingChunkCarry = {
    readonly generationFingerprint: string;
    readonly chunks: ReadonlyMap<string, WorldFieldChunk>;
};

/**
 * One topology + LRU lookup path shared by production and its integration
 * test. Cache timing never changes the deterministic desired coordinate set.
 */
export function planWorldFieldCachedWindow(input: {
    readonly activeChunks: ReadonlyMap<string, WorldFieldChunk>;
    readonly coords: readonly WorldFieldWindowCoord[];
    readonly canRetainPublished: boolean;
    readonly generationFingerprint: string;
    /**
     * Completed chunks from a superseded, not-yet-published request. They are
     * continuation state, not cache state, and therefore survive even when the
     * optional LRU is disabled.
     */
    readonly pendingCarry?: WorldFieldPendingChunkCarry | null;
    readonly lru: WorldFieldChunkLru;
    readonly getChunkKey: (chunkX: number, chunkZ: number) => string;
}): WorldFieldCachedWindowPlan {
    const topology = planWorldFieldWindow(
        input.activeChunks,
        input.coords,
        input.canRetainPublished,
        input.getChunkKey,
    );
    const chunks = new Map(topology.retained);
    const retainedKeys = new Set(topology.retained.keys());
    const missing: WorldFieldWindowCoord[] = [];
    const carry = input.pendingCarry?.generationFingerprint === input.generationFingerprint
        ? input.pendingCarry.chunks
        : null;
    let pendingReused = 0;
    let cacheReused = 0;

    topology.entering.forEach(coord => {
        const chunkKey = input.getChunkKey(coord.chunkX, coord.chunkZ);
        const carried = carry?.get(chunkKey) ?? null;
        if (carried) {
            chunks.set(chunkKey, carried);
            pendingReused += 1;
            return;
        }
        const cached = input.lru.take(createWorldFieldChunkCacheKey(
            input.generationFingerprint,
            coord.chunkX,
            coord.chunkZ,
        ));
        if (cached) {
            chunks.set(cached.key, cached);
            cacheReused += 1;
        } else {
            missing.push(coord);
        }
    });

    return {
        chunks,
        retainedKeys,
        missing,
        changedCoords: topology.entering.slice(),
        retained: topology.retained.size,
        pendingReused,
        cacheReused,
        leaving: topology.leaving,
    };
}

/** Stores only chunks no longer represented by the next atomic window. */
export function cacheWorldFieldDepartingChunks(input: {
    readonly source: ReadonlyMap<string, WorldFieldChunk>;
    readonly next: ReadonlyMap<string, WorldFieldChunk>;
    readonly generationFingerprint: string;
    readonly lru: WorldFieldChunkLru;
}) {
    let stored = 0;
    input.source.forEach((chunk, key) => {
        if (input.next.get(key) === chunk) return;
        if (input.lru.set(
            createWorldFieldChunkCacheKey(
                input.generationFingerprint,
                chunk.chunkX,
                chunk.chunkZ,
            ),
            input.generationFingerprint,
            chunk,
        )) stored += 1;
    });
    return stored;
}
