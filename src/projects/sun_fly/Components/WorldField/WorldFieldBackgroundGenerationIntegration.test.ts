import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function assert(condition: unknown, label: string): asserts condition {
    if (!condition) throw new Error(label);
}

function methodSource(source: string, signature: string) {
    const start = source.indexOf(signature);
    assert(start >= 0, `missing method ${signature}`);
    const open = source.indexOf("{", start);
    assert(open >= 0, `missing method body ${signature}`);
    let depth = 0;
    for (let index = open; index < source.length; index += 1) {
        if (source[index] === "{") depth += 1;
        if (source[index] !== "}") continue;
        depth -= 1;
        if (depth === 0) return source.slice(start, index + 1);
    }
    throw new Error(`unterminated method ${signature}`);
}

function assertBefore(source: string, first: string, second: string, label: string) {
    const a = source.indexOf(first);
    const b = source.indexOf(second);
    assert(a >= 0, `${label}: missing ${first}`);
    assert(b >= 0, `${label}: missing ${second}`);
    assert(a < b, `${label}: wrong order`);
}

const source = readFileSync(
    resolve(process.cwd(), "src/projects/sun_fly/Components/WorldField/WorldField.ts"),
    "utf8",
);
const advance = methodSource(source, "    advanceBackgroundGeneration(");
const request = methodSource(source, "    private _requestChunkWindow(");
const publish = methodSource(source, "    private _publishPendingWindow(");
const surface = methodSource(source, "    private _advanceSurfacePublication(");
const resolveSurface = methodSource(source, "    private _resolveSurfaceTarget(");
const createSurface = methodSource(source, "    private _createSurfaceTransition(");
const applySurface = methodSource(source, "    private _applySurfaceSnapshot(");
const bindMaterial = methodSource(source, "    bindMaterialUniforms(");
const bindField = methodSource(source, "    private _bindFieldUniforms(");
const sampleSurface = methodSource(source, "    private _sampleHeightFromSurfaceGrid(");
const syncDebug = methodSource(source, "    private _syncGenerationDebug(");
const cancelSurface = methodSource(source, "    private _cancelSurfaceTransition(");

assertBefore(
    advance,
    "this._chunkLru.trimStep(",
    "planning.job.step(",
    "bounded LRU maintenance precedes topology planning under one deadline",
);
assertBefore(
    advance,
    "planning.job.step(",
    "this._generationQueue.advance(",
    "bounded topology planning precedes sampler queue",
);
assertBefore(
    advance,
    "this._generationQueue.advance(",
    "this._publishPendingWindow();",
    "complete chunk data publishes before texture work",
);
assertBefore(
    advance,
    "this._publishPendingWindow();",
    "this._advanceSurfacePublication(",
    "data publication precedes asynchronous atlas catch-up",
);
assert(
    advance.includes("generation.frame_budget_ms - generationElapsed"),
    "queue must receive only the frame budget left by topology planning",
);
assert(
    advance.includes("generation.frame_budget_ms - elapsed"),
    "surface work must receive only the shared frame budget remainder",
);
assert(
    advance.includes("performance.now() >= workDeadline"),
    "LRU maintenance and topology planning must share one guarded deadline",
);

for (const forbidden of [
    "generator.getWindowLayout(",
    "generator.buildChunk(",
    "planWorldFieldCachedWindow(",
    ".sort(",
]) {
    assert(!request.includes(forbidden), `request path must not perform synchronous ${forbidden}`);
}
assert(
    request.includes("new WorldFieldWindowPlanningJob("),
    "request path must schedule the bounded topology planner",
);
assert(
    request.includes("clear({ countAsStale: true })"),
    "request supersession must expose cancelled unfinished jobs as stale",
);
assert(
    request.includes("canCarrySurfaceProgress")
        && request.includes("if (!canCarrySurfaceProgress) this._cancelSurfaceTransition();"),
    "same-fingerprint request replacement must carry uploaded texture progress",
);
assert(
    !request.includes(".reprioritize("),
    "request/focus hot path must not synchronously sort pending generation tasks",
);
assert(
    syncDebug.includes("const pendingCount = planningPendingCount + chunkPendingCount;"),
    "public pending chunk counter must exclude independent texture patches",
);
assert(
    !syncDebug.includes("planningPendingCount + chunkPendingCount + texturePendingCount"),
    "chunk pending counter must never exceed requested because of texture work",
);

assert(
    publish.includes("this.activeChunks = pending.chunks;"),
    "completed window must publish with one atomic Map swap",
);
assert(
    !publish.includes("this.activeChunks.clear()")
        && !publish.includes("pending.coords.forEach"),
    "publication must not synchronously clear/refill the complete window",
);
assert(
    !publish.includes("activeChunks.forEach"),
    "publication must use incrementally accumulated extrema",
);
assert(
    !publish.includes("this._surfaceTextureFieldCenter.set("),
    "data publication must not move the still-published texture frame",
);
assert(
    !resolveSurface.includes("this._pendingWindow")
        && !resolveSurface.includes("publishesPendingWindow"),
    "surface target must resolve only independently published chunk data",
);
assert(
    surface.includes("frameUploadBudget")
        && surface.includes("frameUploadBytes +=")
        && advance.includes("generation.surface_upload_budget_bytes_per_frame"),
    "surface publication must consume a caller-provided per-frame byte budget",
);
assert(
    !surface.includes("if (upload.rectCount > 0) return false")
        && !surface.includes("if (relocationStep.upload.rectCount > 0) return false"),
    "a frame may flush multiple bounded upload rects within its byte budget",
);
assert(
    createSurface.includes("axisAlignedCarry")
        && createSurface.includes("<= target.windowSize")
        && createSurface.includes("centerChunkX: published!.centerChunkX + Math.sign(centerDeltaX)"),
    "safe far same-content axis moves must reuse the atlas through bounded one-cell shells",
);
assert(
    createSurface.includes("compatibleOverlap")
        && createSurface.includes("beginOverlapTransition(")
        && createSurface.includes('mode = "overlap"')
        && createSurface.includes("overlap.retainedChunks + overlap.enteringChunks"),
    "far diagonal moves with real overlap must copy retained tiles into a destination atlas",
);
assert(
    cancelSurface.includes("transition.overlap?.cancel();"),
    "superseded overlap destinations must be cancelled without touching the published source atlas",
);
assert(
    syncDebug.includes("transition?.totalWorkChunks"),
    "texture progress must include retained overlap copies as well as entering tiles",
);
assert(
    bindField.includes("hasTextureMetadata")
        && bindField.includes("this._surfaceTextureAmplitude")
        && bindField.includes("this._surfaceTextureFrequency")
        && bindField.includes("this._surfaceTextureTerrainConfig")
        && bindField.includes("bindWorldFieldAnalyticHeightUniforms(uniforms"),
    "material decode metadata must belong to the actually bound atlas",
);
assert(
    bindMaterial.includes('"uTexture_amplitude"')
        && bindMaterial.includes("this._surfaceTextureAmplitude"),
    "texture decoding must receive an explicit atlas-owned amplitude",
);
assert(
    sampleSurface.includes("snapshot.dataKey !== this._chunkDataStateKey"),
    "CPU atlas sampling must reject a lagging content fingerprint",
);
assert(
    !applySurface.includes("this.chunkDebug.surfaceMin")
        && !applySurface.includes("this.chunkDebug.surfaceMax")
        && publish.includes("this.chunkDebug.surfaceMin")
        && publish.includes("this.chunkDebug.surfaceMax"),
    "active data extrema must not be overwritten by a lagging atlas handoff",
);
assert(
    syncDebug.includes("hasPublishedDataAwaitingTexture")
        && syncDebug.includes("this._lastCompletedRequestedChunks")
        && syncDebug.includes("generation ${complete}/${total} · texture"),
    "visible generation progress must retain completed data while texture catches up",
);
assert(
    syncDebug.includes("revision: planning?.generationRevision"),
    "same-content input requests must keep one monotonic loader revision",
);

console.log("WorldField background-generation integration contract tests passed");
