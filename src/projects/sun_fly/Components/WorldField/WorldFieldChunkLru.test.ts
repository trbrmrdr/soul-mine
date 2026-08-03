import { WorldFieldChunkLru } from "./WorldFieldChunkLru";
import { WorldFieldChunk } from "./WorldFieldChunk";
import { createWorldFieldChunkCacheKey } from "./WorldFieldGenerationKey";
import { createWorldFieldGenerationFingerprint } from "./WorldFieldGenerationKey";

function assert(condition: unknown, label: string): asserts condition {
    if (!condition) throw new Error(label);
}

const fingerprintFor = (frequency: number) => createWorldFieldGenerationFingerprint({
    chunkSize: 5,
    chunkResolution: 2,
    amplitude: 2,
    frequency,
    terrainKey: "legacy",
});
const makeChunk = (chunkX: number, revision: number) => new WorldFieldChunk({
    key: `${chunkX}:0`,
    chunkX,
    chunkZ: 0,
    centerX: chunkX * 5,
    centerZ: 0,
    size: 5,
    resolution: 2,
    px: 2.5,
    heights: new Float32Array(9).fill(chunkX),
    minHeight: chunkX,
    maxHeight: chunkX,
    revision,
});
const fingerprintA = fingerprintFor(0.03);
const fingerprintB = fingerprintFor(0.04);
const chunkA = makeChunk(0, 1);
const chunkB = makeChunk(1, 2);
const chunkC = makeChunk(2, 3);
const keyA = createWorldFieldChunkCacheKey(fingerprintA, 0, 0);
const keyB = createWorldFieldChunkCacheKey(fingerprintA, 1, 0);
const keyC = createWorldFieldChunkCacheKey(fingerprintA, 2, 0);

const lru = new WorldFieldChunkLru({ capacity: 2, byteCapacity: 0 });
assert(lru.set(keyA, fingerprintA, chunkA), "stores first chunk");
assert(lru.set(keyB, fingerprintA, chunkB), "stores second chunk");
assert(lru.get(keyA) === chunkA, "cache hit returns exact immutable chunk");
assert(lru.set(keyC, fingerprintA, chunkC), "stores third chunk");
assert(!lru.has(keyB), "least-recently-used chunk evicted");
assert(lru.has(keyA) && lru.has(keyC), "recent chunks retained");
assert(lru.metrics.evictions === 1, "count eviction recorded");

const byteBound = new WorldFieldChunkLru({
    capacity: 8,
    byteCapacity: chunkA.byteLength,
});
assert(byteBound.set(keyA, fingerprintA, chunkA), "byte cache stores one chunk");
assert(byteBound.set(keyB, fingerprintA, chunkB), "byte cache accepts replacement-sized chunk");
assert(!byteBound.has(keyA) && byteBound.has(keyB), "byte capacity evicts oldest chunk");
const tooSmall = new WorldFieldChunkLru({ capacity: 8, byteCapacity: chunkA.byteLength - 1 });
assert(!tooSmall.set(keyA, fingerprintA, chunkA), "oversized chunk rejected without overflow");
assert(tooSmall.metrics.entries === 0 && tooSmall.metrics.rejected === 1, "rejection metrics recorded");

const selective = new WorldFieldChunkLru({ capacity: 8, byteCapacity: 0 });
const keyOtherFingerprint = createWorldFieldChunkCacheKey(fingerprintB, 0, 0);
selective.set(keyA, fingerprintA, chunkA);
selective.set(keyB, fingerprintA, chunkB);
selective.set(keyOtherFingerprint, fingerprintB, chunkC);
assert(selective.invalidateFingerprint(fingerprintA) === 2, "selective fingerprint invalidation count");
assert(!selective.has(keyA) && !selective.has(keyB), "invalidated fingerprint removed");
assert(selective.has(keyOtherFingerprint), "unrelated fingerprint remains cached");

let buildCalls = 0;
const travelCache = new WorldFieldChunkLru({ capacity: 4, byteCapacity: 0 });
const resolveChunk = () => {
    const cached = travelCache.take(keyA);
    if (cached) return cached;
    buildCalls += 1;
    return makeChunk(0, buildCalls);
};
const firstVisit = resolveChunk();
assert(buildCalls === 1, "first visit builds chunk");
travelCache.set(keyA, fingerprintA, firstVisit);
const returnVisit = resolveChunk();
assert(returnVisit === firstVisit, "return visit restores exact cached identity");
assert(buildCalls === 1, "leave and return performs zero additional buildChunk calls");
assert(travelCache.metrics.hits === 1, "return visit increments LRU hit");

console.log("WorldField chunk LRU tests passed");
