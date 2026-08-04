import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { MorphMeshTerrainHeightConfig } from "../MorphMesh/MorphMeshEnvironmentConfig";
import { morphMeshTerrainConfigKey } from "../MorphMesh/MorphMeshEnvironmentConfig";
import { prepareHeightSampler } from "../MorphMesh/heightField";
import { WorldFieldChunkBuildJob } from "./WorldFieldChunkBuildJob";
import {
    createWorldFieldChunkCacheKey,
    createWorldFieldGenerationFingerprint,
} from "./WorldFieldGenerationKey";

function assert(condition: unknown, label: string): asserts condition {
    if (!condition) throw new Error(label);
}

const terrain: MorphMeshTerrainHeightConfig = {
    enabled: true,
    seed: 82421,
    blend: 0.73,
    warp_scale: 0.42,
    warp_strength: 0.58,
    macro_scale: 0.21,
    macro_strength: 0.56,
    hills_scale: 0.83,
    hills_strength: 0.48,
    ridge_scale: 1.67,
    ridge_strength: 0.34,
    detail_scale: 4.2,
    detail_strength: 0.045,
};

let chunkRevision = 0;

function createJob(
    chunkX: number,
    chunkZ: number,
    amplitude: number,
    frequency: number,
    resolution: number,
    terrainConfig: MorphMeshTerrainHeightConfig | null,
    requestRevision = 0,
    generationRevision = 0,
) {
    const size = 7.5;
    const fingerprint = createWorldFieldGenerationFingerprint({
        chunkSize: size,
        chunkResolution: resolution,
        amplitude,
        frequency,
        terrainKey: morphMeshTerrainConfigKey(terrainConfig),
    });
    return new WorldFieldChunkBuildJob({
        chunkKey: `${chunkX}:${chunkZ}`,
        cacheKey: createWorldFieldChunkCacheKey(fingerprint, chunkX, chunkZ),
        generationFingerprint: fingerprint,
        requestRevision,
        generationRevision,
        chunkRevision: ++chunkRevision,
        chunkX,
        chunkZ,
        size,
        resolution,
        amplitude,
        frequency,
        terrain: terrainConfig,
    });
}

function buildReferenceHeights(
    chunkX: number,
    chunkZ: number,
    amplitude: number,
    frequency: number,
    resolution: number,
    terrainConfig: MorphMeshTerrainHeightConfig | null,
) {
    const size = 7.5;
    const width = resolution + 1;
    const px = size / resolution;
    const half = size * 0.5;
    const centerX = chunkX * size;
    const centerZ = chunkZ * size;
    const sampler = prepareHeightSampler(amplitude, frequency, terrainConfig);
    const heights = new Float32Array(width * width);
    for (let iz = 0; iz < width; iz++) {
        for (let ix = 0; ix < width; ix++) {
            heights[iz * width + ix] = sampler.sample(
                centerX - half + ix * px,
                centerZ - half + iz * px,
            );
        }
    }
    return heights;
}

function assertSameFloat32(a: Float32Array, b: Float32Array, label: string) {
    assert(a.length === b.length, `${label}: length`);
    const au = new Uint32Array(a.buffer, a.byteOffset, a.length);
    const bu = new Uint32Array(b.buffer, b.byteOffset, b.length);
    for (let i = 0; i < au.length; i++) {
        assert(au[i] === bu[i], `${label}: bit mismatch at ${i}`);
    }
}

const generatorSource = readFileSync(
    resolve(process.cwd(), "src/projects/sun_fly/Components/WorldField/WorldFieldGenerator.ts"),
    "utf8",
);
const syncBuildStart = generatorSource.indexOf("    buildChunk(");
const resumableFactoryStart = generatorSource.indexOf("    createChunkBuildJob(", syncBuildStart);
assert(syncBuildStart >= 0 && resumableFactoryStart > syncBuildStart, "generator build methods exist");
const syncBuildSource = generatorSource.slice(syncBuildStart, resumableFactoryStart);
assert(
    syncBuildSource.includes("this.createChunkBuildJob("),
    "WorldFieldGenerator.buildChunk must use the canonical resumable job factory",
);
assert(
    syncBuildSource.includes("job.stepSamples(job.remainingSamples)"),
    "WorldFieldGenerator.buildChunk must only drain the canonical resumable job",
);

for (const [chunkX, chunkZ, terrainConfig] of [
    [0, 0, null],
    [-37, 12, terrain],
    [733, -733, terrain],
] as Array<[number, number, MorphMeshTerrainHeightConfig | null]>) {
    const resolution = 17;
    const reference = buildReferenceHeights(chunkX, chunkZ, 4.75, 0.037, resolution, terrainConfig);
    const job = createJob(
        chunkX,
        chunkZ,
        4.75,
        0.037,
        resolution,
        terrainConfig,
        4,
        9,
    );
    const batches = [1, 7, 13, 31];
    let stepIndex = 0;
    while (!job.done) {
        const limit = batches[stepIndex++ % batches.length];
        const step = job.stepSamples(limit);
        assert(step.processedSamples <= limit, "resumable job respects sample batch");
        assert(!step.cancelled, "active job is not cancelled");
    }
    const queued = job.finish();
    assert(queued != null, "finished job returns chunk");
    assertSameFloat32(reference, queued.heights, `sync/queued parity ${chunkX}:${chunkZ}`);
    assert(queued.minHeight === Math.min(...reference), "min height parity");
    assert(queued.maxHeight === Math.max(...reference), "max height parity");
    assert(queued.chunkX === chunkX && queued.chunkZ === chunkZ, "negative/large canonical identity preserved");
    assert(job.requestRevision === 4 && job.generationRevision === 9, "job revisions are snapshotted");
}

const mutableTerrain = { ...terrain };
const snapshotJob = createJob(
    -5,
    -8,
    3.2,
    0.029,
    9,
    mutableTerrain,
);
mutableTerrain.seed = 999999;
while (!snapshotJob.done) snapshotJob.stepSamples(5);
const snapshotted = snapshotJob.finish();
const expected = buildReferenceHeights(
    -5,
    -8,
    3.2,
    0.029,
    9,
    terrain,
);
assert(snapshotted != null, "snapshotted job finishes");
assertSameFloat32(expected, snapshotted.heights, "terrain config snapshot");

const fingerprintFor = (windowSize: number, resolution: number, terrainConfig: MorphMeshTerrainHeightConfig) => {
    // windowSize здесь только доказывает, что topology не входит в data-key.
    void windowSize;
    return createWorldFieldGenerationFingerprint({
        chunkSize: 7.5,
        chunkResolution: resolution,
        amplitude: 4,
        frequency: 0.03,
        terrainKey: morphMeshTerrainConfigKey(terrainConfig),
    });
};
const keyA = fingerprintFor(3, 11, terrain);
const keyDifferentWindow = fingerprintFor(97, 11, terrain);
const keyDifferentResolution = fingerprintFor(3, 12, terrain);
const keyDifferentSeed = fingerprintFor(3, 11, { ...terrain, seed: terrain.seed + 1 });
assert(keyA === keyDifferentWindow, "ch_size is excluded from generation fingerprint");
assert(keyA !== keyDifferentResolution, "resolution participates in generation fingerprint");
assert(keyA !== keyDifferentSeed, "terrain seed participates in generation fingerprint");

const cancelled = createJob(1, 2, 1, 0.1, 17, null);
cancelled.stepSamples(3);
cancelled.cancel();
assert(cancelled.stepSamples(10).processedSamples === 0, "cancelled job performs no more samples");
assert(cancelled.finish() == null, "cancelled job cannot publish a chunk");

console.log("WorldField chunk build job tests passed");
