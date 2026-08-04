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

// Recipe A -> B does not globally clear A. With sufficient capacity, returning
// to the exact A content key is a real hit and requires no rebuild.
const variants = new WorldFieldChunkLru({ capacity: 4, byteCapacity: 0 });
const variantAKey = createWorldFieldChunkCacheKey(fingerprintA, 0, 0);
const variantBKey = createWorldFieldChunkCacheKey(fingerprintB, 0, 0);
variants.set(variantAKey, fingerprintA, chunkA);
variants.set(variantBKey, fingerprintB, chunkC);
assert(variants.has(variantAKey), "adding B preserves independent fingerprint A");
assert(variants.get(variantAKey) === chunkA, "A -> B -> A returns exact cached A variant");
assert(variants.metrics.hits === 1, "variant return records an LRU hit");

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

// Runtime capacity changes are drained by the frame owner instead of one
// unbounded configure() loop.
const boundedTrim = new WorldFieldChunkLru({ capacity: 8, byteCapacity: 0 });
for (let index = 0; index < 8; index += 1) {
    const chunk = makeChunk(index, index + 10);
    const key = createWorldFieldChunkCacheKey(fingerprintA, index, 0);
    assert(boundedTrim.set(key, fingerprintA, chunk), `bounded trim stores chunk ${index}`);
}
boundedTrim.configure({ capacity: 2 });
assert(boundedTrim.metrics.entries === 8, "configure shrink does not synchronously walk the cache");
assert(boundedTrim.needsTrim, "capacity shrink exposes pending bounded maintenance");
const firstTrim = boundedTrim.trimStep(2);
assert(firstTrim.evicted === 2 && firstTrim.pending, "trim step obeys entry cap");
assert(Number(boundedTrim.metrics.entries) === 6, "bounded trim removes only its requested slice");
const finalTrim = boundedTrim.trimStep(10);
assert(finalTrim.evicted === 4 && !finalTrim.pending, "later frame can finish deferred trim");
assert(Number(boundedTrim.metrics.entries) === 2, "deferred trim reaches configured capacity");

const disabledCache = new WorldFieldChunkLru({ capacity: 4, byteCapacity: 0 });
for (let index = 0; index < 4; index += 1) {
    const chunk = makeChunk(index, index + 20);
    disabledCache.set(
        createWorldFieldChunkCacheKey(fingerprintA, index, 0),
        fingerprintA,
        chunk,
    );
}
const evictionsBeforeDisable = disabledCache.metrics.evictions;
disabledCache.configure({ capacity: 0 });
assert(disabledCache.metrics.entries === 0, "capacity zero swaps the cache empty immediately");
assert(
    disabledCache.metrics.evictions === evictionsBeforeDisable + 4,
    "O(1) cache disable preserves eviction observability",
);

console.log("WorldField chunk LRU tests passed");
