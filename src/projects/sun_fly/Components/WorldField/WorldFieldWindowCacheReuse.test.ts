import { WorldFieldChunkLru } from "./WorldFieldChunkLru";
import { WorldFieldChunk } from "./WorldFieldChunk";
import {
    cacheWorldFieldDepartingChunks,
    planWorldFieldCachedWindow,
} from "./WorldFieldWindowCacheReuse";

function assert(condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}

const fingerprint = "height-f32-v1|size=5|resolution=2|amplitude=4|frequency=0.2|terrain=legacy";
const lru = new WorldFieldChunkLru({ capacity: 16, byteCapacity: 0 });
let buildCalls = 0;
const build = (chunkX: number, chunkZ: number) => {
    buildCalls += 1;
    return new WorldFieldChunk({
        key: `${chunkX}:${chunkZ}`,
        chunkX,
        chunkZ,
        centerX: chunkX * 5,
        centerZ: chunkZ * 5,
        size: 5,
        resolution: 2,
        px: 2.5,
        heights: new Float32Array(9).fill(chunkX * 10 + chunkZ),
        minHeight: chunkX * 10 + chunkZ,
        maxHeight: chunkX * 10 + chunkZ,
        revision: buildCalls,
    });
};
const initial = new Map<string, ReturnType<typeof build>>();
[-1, 0, 1].forEach(chunkX => {
    const chunk = build(chunkX, 0);
    initial.set(chunk.key, chunk);
});

const forwardCoords = [0, 1, 2].map(chunkX => ({ chunkX, chunkZ: 0 }));
const forward = planWorldFieldCachedWindow({
    activeChunks: initial,
    coords: forwardCoords,
    canRetainPublished: true,
    generationFingerprint: fingerprint,
    lru,
    getChunkKey: (x, z) => `${x}:${z}`,
});
assert(forward.retained === 2 && forward.missing.length === 1, "forward window reuses overlap");
forward.missing.forEach(coord => {
    const chunk = build(coord.chunkX, coord.chunkZ);
    forward.chunks.set(chunk.key, chunk);
});
cacheWorldFieldDepartingChunks({
    source: initial,
    next: forward.chunks,
    generationFingerprint: fingerprint,
    lru,
});
assert(lru.metrics.entries === 1, "leaving canonical cell enters the completed LRU");

const callsBeforeReturn = buildCalls;
const returnCoords = [-1, 0, 1].map(chunkX => ({ chunkX, chunkZ: 0 }));
const returned = planWorldFieldCachedWindow({
    activeChunks: forward.chunks,
    coords: returnCoords,
    canRetainPublished: true,
    generationFingerprint: fingerprint,
    lru,
    getChunkKey: (x, z) => `${x}:${z}`,
});
assert(returned.missing.length === 0, "recently left cell returns without a generation job");
assert(returned.cacheReused === 1 && lru.metrics.hits === 1, "return records one real LRU hit");
assert(buildCalls === callsBeforeReturn, "leave-return performs zero buildChunk calls");

// A completed chunk in an unpublished window is continuation state, not LRU
// state. Rapid focus supersession must reuse it even when caching is disabled.
const disabledLru = new WorldFieldChunkLru({ capacity: 0, byteCapacity: 0 });
const published = new Map<string, ReturnType<typeof build>>();
[-1, 0, 1].forEach(chunkX => {
    const chunk = build(chunkX, 1);
    published.set(chunk.key, chunk);
});
const firstPending = planWorldFieldCachedWindow({
    activeChunks: published,
    coords: [0, 1, 2].map(chunkX => ({ chunkX, chunkZ: 1 })),
    canRetainPublished: true,
    generationFingerprint: fingerprint,
    lru: disabledLru,
    getChunkKey: (x, z) => `${x}:${z}`,
});
assert(firstPending.missing.length === 1, "first unpublished window needs one entering cell");
const completedPendingChunk = build(2, 1);
firstPending.chunks.set(completedPendingChunk.key, completedPendingChunk);

const callsBeforeSupersede = buildCalls;
const superseded = planWorldFieldCachedWindow({
    // The first pending window was never published: active remains unchanged.
    activeChunks: published,
    coords: [1, 2, 3].map(chunkX => ({ chunkX, chunkZ: 1 })),
    canRetainPublished: true,
    generationFingerprint: fingerprint,
    pendingCarry: {
        generationFingerprint: fingerprint,
        chunks: firstPending.chunks,
    },
    lru: disabledLru,
    getChunkKey: (x, z) => `${x}:${z}`,
});
assert(superseded.pendingReused === 1, "overlap reuses completed unpublished chunk directly");
assert(
    superseded.chunks.get(completedPendingChunk.key) === completedPendingChunk,
    "direct carry preserves exact immutable chunk identity",
);
assert(
    superseded.missing.length === 1
        && superseded.missing[0].chunkX === 3
        && superseded.missing[0].chunkZ === 1,
    "only the genuinely new cell remains queued",
);
assert(buildCalls === callsBeforeSupersede, "LRU=0 overlap performs zero rebuilds");
assert(disabledLru.metrics.hits === 0, "direct pending carry is independent from LRU");

console.log("WorldField window/LRU integration tests passed");
