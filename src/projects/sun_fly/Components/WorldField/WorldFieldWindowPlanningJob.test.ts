import { WorldFieldChunk } from "./WorldFieldChunk";
import { WorldFieldChunkLru } from "./WorldFieldChunkLru";
import { createWorldFieldChunkCacheKey } from "./WorldFieldGenerationKey";
import { compareWorldFieldGenerationPriority } from "./WorldFieldGenerationQueue";
import {
    WorldFieldWindowPlanningJob,
    type WorldFieldWindowPlanningDeparture,
} from "./WorldFieldWindowPlanningJob";

function assert(condition: unknown, label: string): asserts condition {
    if (!condition) throw new Error(label);
}

function chunk(chunkX: number, chunkZ: number, revision = 1) {
    return new WorldFieldChunk({
        key: `${chunkX}:${chunkZ}`,
        chunkX,
        chunkZ,
        centerX: chunkX * 5,
        centerZ: chunkZ * 5,
        size: 5,
        resolution: 2,
        px: 2.5,
        heights: new Float32Array(9).fill(chunkX * 100 + chunkZ),
        minHeight: chunkX * 100 + chunkZ,
        maxHeight: chunkX * 100 + chunkZ,
        revision,
    });
}

function chunkMap(coords: readonly { chunkX: number; chunkZ: number }[]) {
    const result = new Map<string, WorldFieldChunk>();
    coords.forEach(coord => {
        const value = chunk(coord.chunkX, coord.chunkZ);
        result.set(value.key, value);
    });
    return result;
}

function squareCoords(centerChunkX: number, centerChunkZ: number, windowSize: number) {
    const radius = Math.floor(windowSize * 0.5);
    const result: Array<{ chunkX: number; chunkZ: number }> = [];
    for (let z = -radius; z <= radius; z += 1) {
        for (let x = -radius; x <= radius; x += 1) {
            result.push({ chunkX: centerChunkX + x, chunkZ: centerChunkZ + z });
        }
    }
    return result;
}

function drain(job: WorldFieldWindowPlanningJob, maxItems = 7) {
    let calls = 0;
    while (!job.done) {
        const step = job.step(maxItems);
        assert(step.processedItems <= maxItems, "step respects maxItems");
        assert(step.processedItems > 0, "unfinished planner makes bounded progress");
        calls += 1;
    }
    assert(job.result, "completed planner publishes result");
    return { result: job.result, calls };
}

const fingerprint = "planner-fingerprint";
const getChunkKey = (x: number, z: number) => `${x}:${z}`;

// Ring heap output must be exactly equivalent to the canonical comparator.
const priorityContext = {
    centerChunkX: -3,
    centerChunkZ: 4,
    velocityX: 2.5,
    velocityZ: -7.25,
};
const parityExpected = squareCoords(-3, 4, 9).sort(
    (a, b) => compareWorldFieldGenerationPriority(a, b, priorityContext),
);
const parityJob = new WorldFieldWindowPlanningJob({
    ...priorityContext,
    windowSize: 9,
    activeChunks: new Map(),
    activeGenerationFingerprint: null,
    canRetainPublished: false,
    generationFingerprint: fingerprint,
    lru: new WorldFieldChunkLru({ capacity: 0 }),
    getChunkKey,
});
const parity = drain(parityJob, 1).result;
assert(
    parity.coords.map(coord => getChunkKey(coord.chunkX, coord.chunkZ)).join(",")
        === parityExpected.map(coord => getChunkKey(coord.chunkX, coord.chunkZ)).join(","),
    "planner order has exact compareWorldFieldGenerationPriority parity",
);
assert(
    parity.missing.map(coord => getChunkKey(coord.chunkX, coord.chunkZ)).join(",")
        === parity.coords.map(coord => getChunkKey(coord.chunkX, coord.chunkZ)).join(","),
    "generation misses preserve planner priority order",
);

// Both the item cap and an injected deadline callback can suspend continuation.
const continuationJob = new WorldFieldWindowPlanningJob({
    centerChunkX: 0,
    centerChunkZ: 0,
    velocityX: 0,
    velocityZ: 0,
    windowSize: 5,
    activeChunks: new Map(),
    activeGenerationFingerprint: null,
    canRetainPublished: false,
    generationFingerprint: fingerprint,
    lru: new WorldFieldChunkLru({ capacity: 0 }),
    getChunkKey,
});
const capped = continuationJob.step(3);
assert(capped.processedItems === 3 && !capped.done, "maxItems suspends planning continuation");
let deadlineChecks = 0;
const deadline = continuationJob.step(100, () => deadlineChecks++ >= 2);
assert(deadline.processedItems === 2 && !deadline.done, "deadline callback suspends after two operations");
assert(continuationJob.result === null, "partial plan is not published as a complete result");
const continued = drain(continuationJob, 4).result;
assert(continued.coords.length === 25, "continuation eventually emits the complete window");

// A one-cell boundary crossing retains the exact 5x4 shell and bounds leaving.
const previousCoords = squareCoords(0, 0, 5);
const active = chunkMap(previousCoords);
const departures: WorldFieldWindowPlanningDeparture[] = [];
const shellJob = new WorldFieldWindowPlanningJob({
    centerChunkX: 1,
    centerChunkZ: 0,
    velocityX: 1,
    velocityZ: 0,
    windowSize: 5,
    activeChunks: active,
    activeGenerationFingerprint: fingerprint,
    canRetainPublished: true,
    generationFingerprint: fingerprint,
    lru: new WorldFieldChunkLru({ capacity: 0 }),
    getChunkKey,
    onDepartingChunk: departure => departures.push(departure),
});
const shell = drain(shellJob, 3).result;
assert(shell.retained === 20, "one-cell crossing retains N*(N-1) chunks");
assert(shell.changedCoords.length === 5 && shell.missing.length === 5, "only one entering column changes");
assert(shell.leavingCount === 5 && departures.length === 5, "leaving column is traversed inside bounded steps");
assert(shell.localMinHeight === -102 && shell.localMaxHeight === 202, "reused extrema accumulate without final scan");
shell.retainedKeys.forEach(key => {
    assert(shell.chunks.get(key) === active.get(key), `retained identity stays exact for ${key}`);
});

// Pending continuation wins before LRU; undesired pending records are emitted
// by the same bounded traversal instead of a synchronous cleanup pass.
const pendingHit = chunk(1, 0, 2);
const pendingLeftover = chunk(20, 20, 3);
const cachedHit = chunk(-1, 0, 4);
const pendingChunks = new Map<string, WorldFieldChunk>([
    [pendingHit.key, pendingHit],
    [pendingLeftover.key, pendingLeftover],
]);
const lru = new WorldFieldChunkLru({ capacity: 8, byteCapacity: 0 });
lru.set(
    createWorldFieldChunkCacheKey(fingerprint, cachedHit.chunkX, cachedHit.chunkZ),
    fingerprint,
    cachedHit,
);
const reuseDepartures: WorldFieldWindowPlanningDeparture[] = [];
const reuseJob = new WorldFieldWindowPlanningJob({
    centerChunkX: 0,
    centerChunkZ: 0,
    velocityX: 1,
    velocityZ: 0,
    windowSize: 3,
    activeChunks: new Map(),
    activeGenerationFingerprint: null,
    canRetainPublished: false,
    generationFingerprint: fingerprint,
    pendingCarry: {
        generationFingerprint: fingerprint,
        chunks: pendingChunks,
    },
    lru,
    getChunkKey,
    onDepartingChunk: departure => reuseDepartures.push(departure),
});
const reuse = drain(reuseJob, 2).result;
assert(reuse.pendingReused === 1 && reuse.chunks.get("1:0") === pendingHit, "pending carry preserves identity");
assert(reuse.cacheReused === 1 && reuse.chunks.get("-1:0") === cachedHit, "LRU hit preserves identity");
assert(reuse.missing.length === 7, "only genuine cache misses enter generation queue");
assert(lru.metrics.hits === 1 && lru.metrics.entries === 1, "planner reads LRU non-destructively for cancellation safety");
assert(reuse.pendingLeavingCount === 1, "undesired pending chunk is classified as leaving");
assert(
    reuseDepartures.length === 1
        && reuseDepartures[0].source === "pending"
        && reuseDepartures[0].chunk === pendingLeftover,
    "pending leftover callback is bounded and exact",
);

// Production maximum: no call can consume more than its explicit operation cap.
const maximumJob = new WorldFieldWindowPlanningJob({
    centerChunkX: 123,
    centerChunkZ: -456,
    velocityX: -10,
    velocityZ: 3,
    windowSize: 97,
    activeChunks: new Map(),
    activeGenerationFingerprint: null,
    canRetainPublished: false,
    generationFingerprint: fingerprint,
    lru: new WorldFieldChunkLru({ capacity: 0 }),
    getChunkKey,
});
const maximum = drain(maximumJob, 17);
assert(maximum.result.coords.length === 97 * 97, "97x97 planner emits every desired coordinate");
assert(maximum.result.desiredKeys.size === 97 * 97, "97x97 canonical keys remain unique");
assert(maximum.result.coords[0].chunkX === 123 && maximum.result.coords[0].chunkZ === -456, "focus cell is first");
assert(maximum.calls > 1000, "97x97 work is visibly spread across many bounded continuations");

const cancelLru = new WorldFieldChunkLru({ capacity: 2, byteCapacity: 0 });
const cancelChunk = chunk(0, 0, 8);
const cancelCacheKey = createWorldFieldChunkCacheKey(fingerprint, 0, 0);
cancelLru.set(cancelCacheKey, fingerprint, cancelChunk);
const cancelledJob = new WorldFieldWindowPlanningJob({
    centerChunkX: 0,
    centerChunkZ: 0,
    velocityX: 0,
    velocityZ: 0,
    windowSize: 3,
    activeChunks: new Map(),
    activeGenerationFingerprint: null,
    canRetainPublished: false,
    generationFingerprint: fingerprint,
    lru: cancelLru,
    getChunkKey,
});
cancelledJob.step(2); // collect + classify focus-cell LRU hit
assert(cancelledJob.cancel(), "in-flight planner can be cancelled");
assert(cancelledJob.done && cancelledJob.cancelled && cancelledJob.result === null, "cancelled result is never published");
assert(cancelLru.peek(cancelCacheKey) === cancelChunk, "cancellation does not lose a claimed LRU chunk");

console.log("WorldField bounded window planning tests passed");
