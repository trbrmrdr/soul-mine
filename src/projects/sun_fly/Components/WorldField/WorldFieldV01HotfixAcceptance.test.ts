import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";
import {
    morphMeshTerrainConfigKey,
    type MorphMeshTerrainHeightConfig,
} from "../MorphMesh/MorphMeshEnvironmentConfig";
import { WorldFieldChunkBuildJob } from "./WorldFieldChunkBuildJob";
import { WorldFieldChunkLru } from "./WorldFieldChunkLru";
import { createWorldFieldGenerationDefaults } from "./WorldFieldGenerationConfig";
import {
    createWorldFieldChunkCacheKey,
    createWorldFieldGenerationFingerprint,
} from "./WorldFieldGenerationKey";
import { WorldFieldGenerationQueue } from "./WorldFieldGenerationQueue";
import { WorldFieldWindowPlanningJob } from "./WorldFieldWindowPlanningJob";

function assert(condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}

type SaveDocument = Record<string, string>;
type SavedWorldChunkConfig = {
    enabled?: boolean;
    ch_size?: number;
    chunkSize?: number;
    chunkResolution?: number;
};

const save = JSON.parse(readFileSync(
    resolve(process.cwd(), "src/projects/sun_fly/saves/v01.json"),
    "utf8",
)) as SaveDocument;
const savedChunks = JSON.parse(save["-world_chunk_config"] ?? "null") as SavedWorldChunkConfig | null;
const savedMorph = JSON.parse(save.morphMesh_config ?? "null") as {
    environment?: { terrain?: MorphMeshTerrainHeightConfig };
    shaderMat?: { amplitude?: number; frequency?: number };
} | null;

assert(savedChunks?.ch_size === 61, "physical v01 must exercise its 61×61 data window");
assert(savedChunks.chunkSize === 5, "physical v01 must exercise chunkSize=5");
assert(savedChunks.chunkResolution === 8, "physical v01 must exercise resolution=8");

const generation = createWorldFieldGenerationDefaults();
const chunkSize = savedChunks.chunkSize;
const chunkResolution = savedChunks.chunkResolution;
const amplitude = Number(savedMorph?.shaderMat?.amplitude) || 0;
const frequency = Number(savedMorph?.shaderMat?.frequency) || 1;
const terrain = savedMorph?.environment?.terrain?.enabled
    ? { ...savedMorph.environment.terrain }
    : null;
const fingerprint = createWorldFieldGenerationFingerprint({
    chunkSize,
    chunkResolution,
    amplitude,
    frequency,
    terrainKey: morphMeshTerrainConfigKey(terrain),
});
const lru = new WorldFieldChunkLru({ capacity: generation.lru_capacity });
const planning = new WorldFieldWindowPlanningJob({
    centerChunkX: 0,
    centerChunkZ: 0,
    windowSize: savedChunks.ch_size,
    velocityX: 1,
    velocityZ: 0,
    activeChunks: new Map(),
    activeGenerationFingerprint: null,
    canRetainPublished: false,
    generationFingerprint: fingerprint,
    lru,
    getChunkKey: (x, z) => `${x}:${z}`,
});

let planningFrames = 0;
let planningMaxMs = 0;
// This is an algorithmic 60 Hz acceptance, not a host-load benchmark. The
// browser run below the test suite owns real wall-time SLA measurements.
const planningItemsPerFrame = 1024;
while (!planning.done) {
    const startedAt = performance.now();
    planning.step(planningItemsPerFrame);
    planningMaxMs = Math.max(planningMaxMs, performance.now() - startedAt);
    planningFrames += 1;
    assert(planningFrames < 1000, "v01 bounded topology planning must converge");
}

const plan = planning.result;
assert(plan?.missing.length === 61 * 61, "cold v01 must request exactly 3721 chunks");
let chunkRevision = 0;
const createJob = (
    chunkX: number,
    chunkZ: number,
    context: {
        requestRevision: number;
        generationRevision: number;
        generationFingerprint: string;
    },
) => new WorldFieldChunkBuildJob({
    chunkKey: `${chunkX}:${chunkZ}`,
    cacheKey: createWorldFieldChunkCacheKey(context.generationFingerprint, chunkX, chunkZ),
    generationFingerprint: context.generationFingerprint,
    requestRevision: context.requestRevision,
    generationRevision: context.generationRevision,
    chunkRevision: ++chunkRevision,
    chunkX,
    chunkZ,
    size: chunkSize,
    resolution: chunkResolution,
    amplitude,
    frequency,
    terrain,
});

const synchronousStartedAt = performance.now();
plan.missing.forEach(({ chunkX, chunkZ }) => {
    const job = createJob(chunkX, chunkZ, {
        requestRevision: 0,
        generationRevision: 1,
        generationFingerprint: fingerprint,
    });
    job.stepSamples(job.remainingSamples);
    assert(job.finish() !== null, "synchronous v01 baseline job must complete");
});
const synchronousBuildWallMs = performance.now() - synchronousStartedAt;

// A deterministic clock prevents unrelated OS preemption (Unity/webpack/CI)
// from turning a bounded scheduler correctness test into a flaky wall timer.
// Queue deadline behavior itself is covered by WorldFieldGenerationQueue.test;
// the physical-v01 test proves topology, fairness and exact generation scale.
const queue = new WorldFieldGenerationQueue(() => 0);
queue.replaceRequest({
    requestRevision: 1,
    generationRevision: 1,
    generationFingerprint: fingerprint,
    centerChunkX: 0,
    centerChunkZ: 0,
    velocityX: 1,
    velocityZ: 0,
    coords: plan.missing,
    coordsArePrioritized: true,
    adoptPreparedCoords: true,
    createJob,
});

let generationFrames = 0;
let generationMaxMs = 0;
let completed = 0;
const generationStartedAt = performance.now();
while (queue.hasWork) {
    const step = queue.advance({
        budgetMs: generation.frame_budget_ms,
        sampleBatchSize: generation.sample_batch_size,
        maxCompletedChunks: generation.max_completed_chunks_per_frame,
        onComplete: () => { completed += 1; },
    });
    generationMaxMs = Math.max(generationMaxMs, step.elapsedMs);
    generationFrames += 1;
    assert(generationFrames < 1000, "v01 bounded generation queue must converge");
}
const generationWallMs = performance.now() - generationStartedAt;
const virtualPublishSeconds = (planningFrames + generationFrames) / 60;
const metrics = {
    chunks: completed,
    planningFrames,
    generationFrames,
    virtualPublishSeconds: Number(virtualPublishSeconds.toFixed(3)),
    synchronousBuildWallMs: Number(synchronousBuildWallMs.toFixed(3)),
    generationWallMs: Number(generationWallMs.toFixed(3)),
    planningMaxMs: Number(planningMaxMs.toFixed(3)),
    generationMaxMs: Number(generationMaxMs.toFixed(3)),
    frameBudgetMs: generation.frame_budget_ms,
    completedPerFrame: generation.max_completed_chunks_per_frame,
};

assert(completed === 61 * 61, "v01 queue must complete all 3721 chunks");
assert(
    virtualPublishSeconds <= 3,
    "physical v01 must converge within about three deterministic 60 Hz seconds",
);
assert(
    Math.ceil((61 * 61) / generation.max_completed_chunks_per_frame) / 60 <= 3,
    "v01 fairness cap must not impose more than three seconds independently of host load",
);

console.log("WorldField v01 hotfix acceptance passed", JSON.stringify(metrics));
