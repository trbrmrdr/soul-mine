import { WorldFieldChunk } from "./WorldFieldChunk";
import type { WorldFieldChunkBuildStep } from "./WorldFieldChunkBuildJob";
import {
    WorldFieldGenerationQueue,
    type WorldFieldGenerationJob,
    type WorldFieldGenerationTaskContext,
} from "./WorldFieldGenerationQueue";

function assert(condition: unknown, label: string): asserts condition {
    if (!condition) throw new Error(label);
}

type FakeClock = { value: number };

class FakeJob implements WorldFieldGenerationJob {
    readonly requestRevision: number;
    readonly generationRevision: number;
    readonly generationFingerprint: string;
    readonly chunkX: number;
    readonly chunkZ: number;
    private readonly _clock: FakeClock;
    private readonly _costPerSample: number;
    private readonly _totalSamples: number;
    private _processed = 0;
    private _cancelled = false;

    constructor(
        chunkX: number,
        chunkZ: number,
        context: WorldFieldGenerationTaskContext,
        clock: FakeClock,
        totalSamples: number,
        costPerSample: number,
        revisionOffset = 0,
    ) {
        this.chunkX = chunkX;
        this.chunkZ = chunkZ;
        this.requestRevision = context.requestRevision + revisionOffset;
        this.generationRevision = context.generationRevision;
        this.generationFingerprint = context.generationFingerprint;
        this._clock = clock;
        this._totalSamples = totalSamples;
        this._costPerSample = costPerSample;
    }

    get done() {
        return !this._cancelled && this._processed >= this._totalSamples;
    }

    get cancelled() {
        return this._cancelled;
    }

    get remainingSamples() {
        return Math.max(0, this._totalSamples - this._processed);
    }

    stepSamples(maxSamples: number): WorldFieldChunkBuildStep {
        if (this._cancelled || this.done) {
            return {
                done: this.done,
                cancelled: this._cancelled,
                processedSamples: 0,
                remainingSamples: this.remainingSamples,
            };
        }
        const processedSamples = Math.min(this.remainingSamples, Math.max(0, Math.floor(maxSamples)));
        this._processed += processedSamples;
        this._clock.value += processedSamples * this._costPerSample;
        return {
            done: this.done,
            cancelled: false,
            processedSamples,
            remainingSamples: this.remainingSamples,
        };
    }

    cancel() {
        this._cancelled = true;
    }

    finish() {
        if (!this.done) return null;
        return new WorldFieldChunk({
            key: `${this.chunkX}:${this.chunkZ}`,
            chunkX: this.chunkX,
            chunkZ: this.chunkZ,
            centerX: this.chunkX * 5,
            centerZ: this.chunkZ * 5,
            size: 5,
            resolution: 2,
            px: 2.5,
            heights: new Float32Array(9),
            minHeight: 0,
            maxHeight: 0,
            revision: 1,
        });
    }
}

const priorityClock = { value: 0 };
const priorityQueue = new WorldFieldGenerationQueue(() => priorityClock.value);
const priorityOrder: string[] = [];
priorityQueue.replaceRequest({
    requestRevision: 1,
    generationRevision: 1,
    generationFingerprint: "priority",
    centerChunkX: 0,
    centerChunkZ: 0,
    velocityX: 10,
    velocityZ: 0,
    coords: [
        { chunkX: -1, chunkZ: 0 },
        { chunkX: 0, chunkZ: 1 },
        { chunkX: 0, chunkZ: 0 },
        { chunkX: 0, chunkZ: -1 },
        { chunkX: 1, chunkZ: 0 },
    ],
    createJob: (x, z, context) => new FakeJob(x, z, context, priorityClock, 1, 0.01),
});
priorityQueue.advance({
    budgetMs: 10,
    sampleBatchSize: 1,
    maxCompletedChunks: 10,
    onComplete: chunk => priorityOrder.push(chunk.key),
});
assert(priorityOrder[0] === "0:0", "center chunk has first priority");
assert(priorityOrder[1] === "1:0", "movement direction wins inside Chebyshev ring");
assert(priorityOrder.join(",") === "0:0,1:0,0:-1,0:1,-1:0", "priority tie-break is deterministic");

const reprioritizeClock = { value: 0 };
const reprioritizeQueue = new WorldFieldGenerationQueue(() => reprioritizeClock.value);
const reprioritizedOrder: string[] = [];
reprioritizeQueue.replaceRequest({
    requestRevision: 11,
    generationRevision: 2,
    generationFingerprint: "reprioritize",
    centerChunkX: 0,
    centerChunkZ: 0,
    velocityX: 1,
    velocityZ: 0,
    coords: [
        { chunkX: 0, chunkZ: 0 },
        { chunkX: 1, chunkZ: 0 },
        { chunkX: -1, chunkZ: 0 },
    ],
    createJob: (x, z, context) => new FakeJob(x, z, context, reprioritizeClock, 10, 0.1),
});
reprioritizeQueue.advance({ budgetMs: 0.15, sampleBatchSize: 1, maxCompletedChunks: 1 });
const requestedBeforeReprioritize = reprioritizeQueue.metrics.requested;
const cancelledBeforeReprioritize = reprioritizeQueue.metrics.cancelledJobs;
assert(
    reprioritizeQueue.reprioritize(0, 0, -1, 0),
    "pending tasks can be reprioritized after velocity reversal",
);
reprioritizeQueue.advance({
    budgetMs: 10,
    sampleBatchSize: 10,
    maxCompletedChunks: 3,
    onComplete: chunk => reprioritizedOrder.push(chunk.key),
});
assert(
    reprioritizedOrder.join(",") === "0:0,-1:0,1:0",
    "reprioritize preserves active job and reorders only untouched tasks",
);
assert(
    reprioritizeQueue.metrics.requested === requestedBeforeReprioritize,
    "reprioritize does not reset request metrics",
);
assert(
    reprioritizeQueue.metrics.cancelledJobs === cancelledBeforeReprioritize,
    "reprioritize does not cancel active job",
);

const budgetClock = { value: 0 };
const budgetQueue = new WorldFieldGenerationQueue(() => budgetClock.value);
budgetQueue.replaceRequest({
    requestRevision: 2,
    generationRevision: 1,
    generationFingerprint: "budget",
    centerChunkX: 0,
    centerChunkZ: 0,
    velocityX: 0,
    velocityZ: 0,
    coords: [{ chunkX: 0, chunkZ: 0 }],
    createJob: (x, z, context) => new FakeJob(x, z, context, budgetClock, 20, 0.25),
});
const budgetStep = budgetQueue.advance({
    budgetMs: 1,
    sampleBatchSize: 2,
    maxCompletedChunks: 1,
});
assert(budgetStep.elapsedMs <= 1.000001, "generation step stays inside injected time budget");
assert(budgetStep.processedSamples === 4, "budget slices one monolithic chunk into samples");
assert(budgetStep.completedChunks === 0 && budgetStep.pendingChunks === 1, "unfinished chunk remains pending");

const capClock = { value: 0 };
const capQueue = new WorldFieldGenerationQueue(() => capClock.value);
capQueue.replaceRequest({
    requestRevision: 3,
    generationRevision: 1,
    generationFingerprint: "cap",
    centerChunkX: 0,
    centerChunkZ: 0,
    velocityX: 0,
    velocityZ: 0,
    coords: [
        { chunkX: 0, chunkZ: 0 },
        { chunkX: 1, chunkZ: 0 },
        { chunkX: 2, chunkZ: 0 },
    ],
    createJob: (x, z, context) => new FakeJob(x, z, context, capClock, 1, 0.01),
});
const capped = capQueue.advance({ budgetMs: 10, sampleBatchSize: 4, maxCompletedChunks: 2 });
assert(capped.completedChunks === 2, "secondary completed-chunk cap enforced");
assert(capped.pendingChunks === 1, "work after completion cap remains pending");

const discontinuityClock = { value: 0 };
const discontinuityQueue = new WorldFieldGenerationQueue(() => discontinuityClock.value);
const oldJobs: FakeJob[] = [];
const accepted: string[] = [];
discontinuityQueue.replaceRequest({
    requestRevision: 4,
    generationRevision: 1,
    generationFingerprint: "same-data",
    centerChunkX: 0,
    centerChunkZ: 0,
    velocityX: 1,
    velocityZ: 0,
    coords: [{ chunkX: 1, chunkZ: 0 }],
    createJob: (x, z, context) => {
        const job = new FakeJob(x, z, context, discontinuityClock, 20, 0.1);
        oldJobs.push(job);
        return job;
    },
});
discontinuityQueue.advance({ budgetMs: 0.25, sampleBatchSize: 1, maxCompletedChunks: 1 });
assert(oldJobs.length === 1 && !oldJobs[0].done, "old request has resumable active job");
discontinuityQueue.replaceRequest({
    requestRevision: 5,
    generationRevision: 1,
    generationFingerprint: "same-data",
    centerChunkX: 100,
    centerChunkZ: -40,
    velocityX: -3,
    velocityZ: 2,
    discontinuity: true,
    coords: [{ chunkX: 100, chunkZ: -40 }],
    createJob: (x, z, context) => new FakeJob(x, z, context, discontinuityClock, 1, 0.01),
});
assert(oldJobs[0].cancelled, "discontinuity cancels partially built stale job");
discontinuityQueue.advance({
    budgetMs: 10,
    sampleBatchSize: 1,
    maxCompletedChunks: 1,
    onComplete: chunk => accepted.push(chunk.key),
});
assert(accepted.join(",") === "100:-40", "only current discontinuity request is published");
assert(discontinuityQueue.metrics.discontinuities === 1, "discontinuity metric recorded");

const staleClock = { value: 0 };
const staleQueue = new WorldFieldGenerationQueue(() => staleClock.value);
staleQueue.replaceRequest({
    requestRevision: 8,
    generationRevision: 3,
    generationFingerprint: "stale",
    centerChunkX: 0,
    centerChunkZ: 0,
    velocityX: 0,
    velocityZ: 0,
    coords: [{ chunkX: 0, chunkZ: 0 }],
    createJob: (x, z, context) => new FakeJob(x, z, context, staleClock, 1, 0.01, -1),
});
const staleStep = staleQueue.advance({ budgetMs: 1, sampleBatchSize: 1, maxCompletedChunks: 1 });
assert(staleStep.completedChunks === 0, "stale revision result is never completed");
assert(staleQueue.metrics.staleRejected === 1, "stale revision rejection counted");
assert(!staleQueue.hasWork, "stale task is discarded instead of sticking");

console.log("WorldField generation queue tests passed");
