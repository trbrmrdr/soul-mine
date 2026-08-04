import { Box2, Texture, Vector2 } from "three";
import {
    mergeWorldFieldSurfaceTextureDirtyRects,
    positiveModulo,
    WorldFieldSurfaceTextureAtlas,
    WorldFieldSurfaceTextureChunkInput,
    WorldFieldSurfaceTexturePublication,
    WorldFieldSurfaceTextureUploadRenderer,
} from "./WorldFieldSurfaceTextureAtlas";


function assert(condition: boolean, label: string): asserts condition {
    if (!condition) throw new Error(label);
}

function assertClose(actual: number, expected: number, label: string, epsilon = 0.00001) {
    if (Math.abs(actual - expected) > epsilon) {
        throw new Error(`${label}: expected ${expected}, got ${actual}`);
    }
}

function assertArrayEqual(
    actual: ArrayLike<number>,
    expected: ArrayLike<number>,
    label: string,
) {
    assert(actual.length === expected.length, `${label}: length mismatch`);
    for (let index = 0; index < actual.length; index++) {
        if (actual[index] !== expected[index]) {
            throw new Error(
                `${label}: mismatch at ${index}; expected ${expected[index]}, got ${actual[index]}`,
            );
        }
    }
}

function assertThrows(run: () => unknown, pattern: RegExp, label: string) {
    let error: unknown = null;
    try {
        run();
    } catch (caught) {
        error = caught;
    }
    assert(error instanceof Error, `${label}: expected an Error`);
    assert(pattern.test(error.message), `${label}: unexpected error: ${error.message}`);
}

type UploadCall = {
    srcTexture: Texture;
    dstTexture: Texture;
    x: number;
    y: number;
    width: number;
    height: number;
    level: number;
};

class FakeRenderer implements WorldFieldSurfaceTextureUploadRenderer {
    readonly allocations: Array<{ texture: Texture; dataReadyAtInit: boolean }> = [];
    readonly uploads: UploadCall[] = [];

    initTexture(texture: Texture) {
        this.allocations.push({
            texture,
            dataReadyAtInit: texture.source.dataReady,
        });
    }

    copyTextureToTexture(
        srcTexture: Texture,
        dstTexture: Texture,
        srcRegion: Box2 | null = null,
        dstPosition: Vector2 | null = null,
        level = 0,
    ) {
        assert(srcRegion !== null, "partial upload supplies a source region");
        assert(dstPosition !== null, "partial upload supplies a destination position");
        this.uploads.push({
            srcTexture,
            dstTexture,
            x: dstPosition.x,
            y: dstPosition.y,
            width: srcRegion.max.x - srcRegion.min.x,
            height: srcRegion.max.y - srcRegion.min.y,
            level,
        });
    }
}

const localHeightAt = (globalGridX: number, globalGridZ: number, bias = 0) => (
    globalGridX + globalGridZ * 10 + bias
);

function createChunkInput(
    chunkX: number,
    chunkZ: number,
    resolution: number,
    bias = 0,
): WorldFieldSurfaceTextureChunkInput {
    const stride = resolution + 1;
    const heights = new Float32Array(stride * stride);
    let localMinHeight = Number.POSITIVE_INFINITY;
    let localMaxHeight = Number.NEGATIVE_INFINITY;
    for (let z = 0; z < stride; z++) {
        for (let x = 0; x < stride; x++) {
            const value = localHeightAt(
                chunkX * resolution + x,
                chunkZ * resolution + z,
                bias,
            );
            heights[z * stride + x] = value;
            localMinHeight = Math.min(localMinHeight, value);
            localMaxHeight = Math.max(localMaxHeight, value);
        }
    }
    return {
        chunkX,
        chunkZ,
        resolution,
        heights,
        localMinHeight,
        localMaxHeight,
        revision: 1,
    };
}

function createPatch(
    atlas: WorldFieldSurfaceTextureAtlas,
    chunkX: number,
    chunkZ: number,
    bias = 0,
) {
    return atlas.createPatchBuilder(
        createChunkInput(chunkX, chunkZ, atlas.chunkResolution, bias),
    ).finish();
}

function populateCurrentWindow(
    atlas: WorldFieldSurfaceTextureAtlas,
    renderer: FakeRenderer,
    bias = 0,
) {
    atlas.allocateGpu(renderer);
    for (let z = atlas.minChunkZ; z <= atlas.maxChunkZ; z++) {
        for (let x = atlas.minChunkX; x <= atlas.maxChunkX; x++) {
            atlas.commitPatch(createPatch(atlas, x, z, bias));
        }
    }
    const upload = atlas.flushDirty(renderer);
    assert(atlas.readyForHandoff, "populated staging atlas is ready for handoff");
    return upload;
}

function copyTile(atlas: WorldFieldSurfaceTextureAtlas, chunkX: number, chunkZ: number) {
    const heights = atlas.getChunkLocalHeights(chunkX, chunkZ);
    assert(heights !== null, `local heights exist for ${chunkX}:${chunkZ}`);
    return heights.slice();
}

function runBoundedRelocation(
    atlas: WorldFieldSurfaceTextureAtlas,
    centerChunkX: number,
    centerChunkZ: number,
    patches: readonly ReturnType<typeof createPatch>[],
    renderer: FakeRenderer,
) {
    const transaction = atlas.beginRelocationTransaction(centerChunkX, centerChunkZ);
    patches.forEach(patch => transaction.addPatch(patch));
    let totalRows = 0;
    let totalBytes = 0;
    let totalRects = 0;
    while (!transaction.readyToCommit) {
        const step = transaction.step(renderer, {
            maxRows: 1,
            maxUploadBytes: transaction.minimumUploadBytes,
            maxUploads: 1,
        });
        assert(step.rowsCopied === 1, "bounded relocation copies exactly one permitted row");
        assert(step.upload.bytes === transaction.minimumUploadBytes, "bounded relocation uploads one row only");
        assert(step.upload.rectCount === 1, "bounded relocation issues one public renderer call");
        totalRows += step.rowsCopied;
        totalBytes += step.upload.bytes;
        totalRects += step.upload.rectCount;
    }
    const result = transaction.commit();
    assert(result.upload.bytes === totalBytes, "commit reports accumulated bounded bytes without uploading");
    assert(result.upload.rectCount === totalRects, "commit reports accumulated bounded calls without uploading");
    return { result, totalRows, totalBytes, totalRects };
}

function runBoundedOverlap(
    source: WorldFieldSurfaceTextureAtlas,
    centerChunkX: number,
    centerChunkZ: number,
    renderer: FakeRenderer,
    bias = 0,
) {
    const transaction = source.beginOverlapTransition(centerChunkX, centerChunkZ, renderer);
    transaction.expectedCoordinates.forEach(coord => {
        transaction.addPatch(createPatch(transaction.atlas, coord.chunkX, coord.chunkZ, bias));
    });
    let workBytes = 0;
    let retainedBytes = 0;
    let enteringBytes = 0;
    let rowsCopied = 0;
    while (!transaction.readyToCommit) {
        const step = transaction.step(renderer, {
            maxRows: 2,
            maxUploadBytes: transaction.minimumUploadBytes * 2,
            maxUploads: 1,
        });
        assert(step.rowsCopied > 0 && step.rowsCopied <= 2, "overlap obeys its row budget");
        assert(step.work.bytes <= transaction.minimumUploadBytes * 2, "overlap obeys its byte budget");
        assert(step.work.rectCount === 1, "overlap obeys its renderer-call budget");
        assert(
            step.work.bytes === step.retainedCopy.bytes + step.upload.bytes,
            "overlap reports retained and entering work separately",
        );
        workBytes += step.work.bytes;
        retainedBytes += step.retainedCopy.bytes;
        enteringBytes += step.upload.bytes;
        rowsCopied += step.rowsCopied;
    }
    const result = transaction.commit();
    assert(result.work.bytes === workBytes, "overlap commit preserves total bounded bytes");
    assert(result.retainedCopy.bytes === retainedBytes, "overlap commit preserves retained-copy bytes");
    assert(result.upload.bytes === enteringBytes, "overlap commit preserves entering-upload bytes");
    return { transaction, result, workBytes, retainedBytes, enteringBytes, rowsCopied };
}

function copyEncodedTile(atlas: WorldFieldSurfaceTextureAtlas, chunkX: number, chunkZ: number) {
    const rect = atlas.getChunkTileRect(chunkX, chunkZ);
    const result = new Uint8Array(rect.width * rect.height * 4);
    let write = 0;
    for (let row = 0; row < rect.height; row++) {
        const start = ((rect.y + row) * atlas.atlasWidth + rect.x) * 4;
        const end = start + rect.width * 4;
        result.set(atlas.encodedData.subarray(start, end), write);
        write += rect.width * 4;
    }
    return result;
}


// Canonical modulo and logical-to-physical mapping, including negative chunks.
assert(positiveModulo(-1, 4) === 3, "negative canonical modulo wraps to the spare-ring last slot");
assert(positiveModulo(-5, 4) === 3, "negative canonical modulo remains stable over rings");
assert(positiveModulo(5, 4) === 1, "positive canonical modulo wraps");

const renderer = new FakeRenderer();
const atlas = new WorldFieldSurfaceTextureAtlas({
    dataKey: "seed-a|terrain-a",
    centerChunkX: 0,
    centerChunkZ: 0,
    windowSize: 3,
    chunkResolution: 2,
    chunkSize: 10,
    amplitude: 100,
});
assert(atlas.tileStride === 3, "tile stride includes the duplicated far edge");
assert(atlas.coreResolution === 6, "logical core resolution is N*R");
assert(atlas.slotCount === 4, "physical ring reserves one slot beyond logical N");
assert(atlas.atlasWidth === 12, "physical atlas width is (N+1)*(R+1)");
assert(atlas.ringOriginSlotX === 3 && atlas.ringOriginSlotZ === 3, "ring origin reports min canonical slot");
assertClose(atlas.atlasTexturePx, 1 / 12, "physical atlas texel size");

const logicalMin = atlas.logicalGridToPhysicalTexel(0, 0);
assert(
    logicalMin.chunkX === -1 && logicalMin.chunkZ === -1
    && logicalMin.slotX === 3 && logicalMin.slotZ === 3
    && logicalMin.physicalX === 9 && logicalMin.physicalZ === 9,
    "logical origin maps through the negative canonical tile",
);
const logicalBoundary = atlas.logicalGridToPhysicalTexel(2, 2);
assert(
    logicalBoundary.chunkX === 0 && logicalBoundary.chunkZ === 0
    && logicalBoundary.localX === 0 && logicalBoundary.localZ === 0
    && logicalBoundary.physicalX === 0 && logicalBoundary.physicalZ === 0,
    "piecewise mapping chooses the next tile at a chunk boundary",
);
const logicalFar = atlas.logicalGridToPhysicalTexel(6, 6);
assert(
    logicalFar.chunkX === 1 && logicalFar.chunkZ === 1
    && logicalFar.localX === 2 && logicalFar.localZ === 2
    && logicalFar.physicalX === 5 && logicalFar.physicalZ === 5,
    "far logical boundary caps the chunk offset and keeps local R",
);

const initialUpload = populateCurrentWindow(atlas, renderer);
assert(renderer.allocations.length === 1, "GPU storage allocated exactly once");
assert(renderer.allocations[0].dataReadyAtInit === false, "allocation skips initial full data upload");
assert(atlas.texture.source.dataReady === true, "source becomes uploadable after allocation");
assert(initialUpload.bytes === 3 * 3 * 3 * 3 * 4, "initial staging uploads logical tiles, not spare capacity");
assert(!initialUpload.fullAtlasRegion, "initial staging never performs a monolithic full-atlas upload");
assertClose(atlas.localMinHeight, -22, "local min comes from chunk metadata");
assertClose(atlas.localMaxHeight, 44, "local max comes from chunk metadata");

// Bilinear sampling never blends unrelated physical neighbours at ring wraps.
assertClose(atlas.sampleLocalHeightBilinear(1.5, 2.25), 2, "bilinear sample inside a tile");
assertClose(atlas.sampleLocalHeightBilinear(2 - 0.0001, 3.25), 12.4999, "sample immediately before X tile edge", 0.0002);
assertClose(atlas.sampleLocalHeightBilinear(2 + 0.0001, 3.25), 12.5001, "sample immediately after X tile edge", 0.0002);
assertClose(atlas.sampleLocalHeightBilinear(6, 6), 44, "far duplicated boundary is sampleable");

// Publication freezes generic row commits; relocation remains its only mutation path.
const publication = new WorldFieldSurfaceTexturePublication();
publication.handoffCompleted(atlas);
assert(atlas.published, "handoff marks the atlas as published");
assertThrows(
    () => atlas.beginPatchCommit(createPatch(atlas, 0, 0)),
    /only through relocate/,
    "published CPU storage rejects generic patch commits",
);

const retainedBefore = new Map<string, Float32Array>();
const retainedEncodedBefore = new Map<string, Uint8Array>();
for (let z = -1; z <= 1; z++) {
    for (let x = 0; x <= 1; x++) {
        retainedBefore.set(`${x}:${z}`, copyTile(atlas, x, z));
        retainedEncodedBefore.set(`${x}:${z}`, copyEncodedTile(atlas, x, z));
    }
}
const enteringX2 = [-1, 0, 1].map(z => createPatch(atlas, 2, z));
const uploadsBeforeFirstRelocation = renderer.uploads.length;
const firstTransaction = atlas.beginRelocationTransaction(1, 0);
assert(firstTransaction.expectedCoordinates.length === 3, "one-cell X move expects one entering stripe");
enteringX2.forEach(patch => firstTransaction.addPatch(patch));
while (!firstTransaction.readyToCommit) {
    const step = firstTransaction.step(renderer, {
        maxRows: 1,
        maxUploadBytes: firstTransaction.minimumUploadBytes,
        maxUploads: 1,
    });
    assert(step.rowsCopied === 1, "published relocation respects one-row CPU budget");
    assert(step.upload.bytes === 3 * 4, "published relocation respects one-row byte budget");
    assert(atlas.centerChunkX === 0, "logical metadata remains old during bounded uploads");
    assert(publication.current?.centerChunkX === 0, "published snapshot remains old during bounded uploads");
}
const firstRelocation = firstTransaction.commit();
assert(firstRelocation.retainedChunks === 6, "one-cell relocation retains N*(N-1) chunks");
assert(firstRelocation.enteringChunks === 3, "one-cell relocation uploads one entering stripe");
assert(firstRelocation.leavingChunks === 3, "one-cell relocation retires one stripe");
assert(firstRelocation.upload.rectCount === 9, "entering stripe is split into bounded one-row uploads");
assert(firstRelocation.upload.bytes === 3 * 3 * 3 * 4, "only the entering stripe bytes upload");
assert(!firstRelocation.upload.fullAtlasRegion, "normal relocation never uploads the full atlas");
assert(firstRelocation.ringOriginSlotX === 0, "ring origin advances without moving retained tiles");
assertClose(atlas.localMinHeight, -20, "leaving minimum is removed incrementally");
assertClose(atlas.localMaxHeight, 46, "entering maximum is added incrementally");
retainedBefore.forEach((expected, key) => {
    const [x, z] = key.split(":").map(Number);
    assertArrayEqual(copyTile(atlas, x, z), expected, `retained tile ${key} bytes stay unchanged`);
    assertArrayEqual(
        copyEncodedTile(atlas, x, z),
        retainedEncodedBefore.get(key)!,
        `retained encoded tile ${key} bytes stay unchanged`,
    );
});
renderer.uploads.slice(uploadsBeforeFirstRelocation).forEach(call => {
    assert(call.x === 6 && call.width === 3 && call.height === 1, "entering X uses only inactive spare column");
});
assert(publication.current?.centerChunkX === 0, "commit alone does not mutate publication pointer");
publication.handoffCompleted(atlas);
assert(Number(publication.current?.centerChunkX) === 1, "metadata handoff is one explicit pointer swap");

const secondRelocation = runBoundedRelocation(
    atlas,
    2,
    0,
    [-1, 0, 1].map(z => createPatch(atlas, 3, z)),
    renderer,
);
assert(secondRelocation.result.upload.bytes === 3 * 3 * 3 * 4, "next spare column remains stripe-bounded");
assertClose(atlas.localMinHeight, -18, "indexed extrema replaces next leaving minimum");
assertClose(atlas.localMaxHeight, 48, "indexed extrema replaces next entering maximum");
publication.handoffCompleted(atlas);

const uploadsBeforeWrappedRelocation = renderer.uploads.length;
const wrappedRelocation = runBoundedRelocation(
    atlas,
    3,
    0,
    [-1, 0, 1].map(z => createPatch(atlas, 4, z)),
    renderer,
);
assert(wrappedRelocation.result.upload.bytes === 3 * 3 * 3 * 4, "slot wrap remains stripe-bounded");
renderer.uploads.slice(uploadsBeforeWrappedRelocation).forEach(call => {
    assert(call.x === 0 && call.width === 3 && call.height === 1, "slot wrap uploads physical column zero");
});
publication.handoffCompleted(atlas);

const activeBeforeDiagonal = new Map<string, Uint8Array>();
for (let z = atlas.minChunkZ; z <= atlas.maxChunkZ; z++) {
    for (let x = atlas.minChunkX; x <= atlas.maxChunkX; x++) {
        activeBeforeDiagonal.set(`${x}:${z}`, copyEncodedTile(atlas, x, z));
    }
}
const diagonal = atlas.beginRelocationTransaction(4, 1);
assert(diagonal.expectedCoordinates.length === 5, "diagonal crossing enters 2N-1 chunks");
diagonal.expectedCoordinates.forEach(coord => {
    diagonal.addPatch(createPatch(atlas, coord.chunkX, coord.chunkZ));
});
let diagonalUploadBytes = 0;
while (!diagonal.readyToCommit) {
    const step = diagonal.step(renderer, {
        maxRows: 2,
        maxUploadBytes: diagonal.minimumUploadBytes * 2,
        maxUploads: 1,
    });
    assert(step.rowsCopied <= 2, "diagonal CPU work stays inside row budget");
    assert(step.upload.bytes <= diagonal.minimumUploadBytes * 2, "diagonal GPU work stays inside byte budget");
    diagonalUploadBytes += step.upload.bytes;
    activeBeforeDiagonal.forEach((expected, key) => {
        const [x, z] = key.split(":").map(Number);
        assertArrayEqual(
            copyEncodedTile(atlas, x, z),
            expected,
            `pre-commit diagonal keeps old active tile ${key}`,
        );
    });
}
const diagonalResult = diagonal.commit();
assert(diagonalResult.enteringChunks === 5, "diagonal commit switches exactly 2N-1 chunks");
assert(diagonalUploadBytes === 5 * 3 * 3 * 4, "diagonal uploads only entering tiles");
publication.handoffCompleted(atlas);

const cancelledRelocation = atlas.beginRelocationTransaction(5, 1);
const firstCancelledCoord = cancelledRelocation.expectedCoordinates[0];
cancelledRelocation.addPatch(createPatch(atlas, firstCancelledCoord.chunkX, firstCancelledCoord.chunkZ));
const cancelledStep = cancelledRelocation.step(renderer, {
    maxRows: 1,
    maxUploadBytes: cancelledRelocation.minimumUploadBytes,
    maxUploads: 1,
});
assert(cancelledStep.rowsCopied === 1, "cancellable relocation may upload an inactive row");
assert(cancelledRelocation.cancel(), "relocation cancellation releases transaction ownership");
assert(atlas.centerChunkX === 4 && atlas.centerChunkZ === 1, "cancel leaves logical metadata unchanged");
assert(atlas.readyForHandoff, "inactive-slot cancellation leaves published atlas GPU-clean");

const beforeRejectedDistantMove = new Map<string, Float32Array>();
for (let z = atlas.minChunkZ; z <= atlas.maxChunkZ; z++) {
    for (let x = atlas.minChunkX; x <= atlas.maxChunkX; x++) {
        beforeRejectedDistantMove.set(`${x}:${z}`, copyTile(atlas, x, z));
    }
}
const encodedBeforeRejectedDistantMove = atlas.encodedData.slice();
assertThrows(
    () => atlas.beginRelocationTransaction(20, 20),
    /separate staging atlas/,
    "no-overlap discontinuity cannot mutate the published atlas",
);
beforeRejectedDistantMove.forEach((expected, key) => {
    const [x, z] = key.split(":").map(Number);
    assertArrayEqual(copyTile(atlas, x, z), expected, `rejected distant move retains ${key}`);
});
assertArrayEqual(atlas.encodedData, encodedBeforeRejectedDistantMove, "rejected distant move leaves encoded bytes untouched");

// A direct multi-cell overlap builds a detached destination. The published
// source never exposes overwritten leaving slots, while retained canonical
// data is copied without rebuilding or re-encoding its chunks.
const overlapRenderer = new FakeRenderer();
const overlapSource = new WorldFieldSurfaceTextureAtlas({
    dataKey: "overlap-delta-2",
    centerChunkX: 0,
    centerChunkZ: 0,
    windowSize: 5,
    chunkResolution: 2,
    chunkSize: 10,
    amplitude: 100,
});
populateCurrentWindow(overlapSource, overlapRenderer);
const overlapPublication = new WorldFieldSurfaceTexturePublication();
overlapPublication.handoffCompleted(overlapSource);
const overlapSourceBytes = overlapSource.encodedData.slice();
const overlapUploadsStart = overlapRenderer.uploads.length;
const overlap22 = runBoundedOverlap(overlapSource, 2, 2, overlapRenderer);
const overlapTileBytes = overlapSource.tileStride * overlapSource.tileStride * 4;
assert(overlap22.result.atlas === overlap22.transaction.atlas, "overlap commit returns its destination atlas");
assert(overlap22.result.retainedChunks === 9, "delta (2,2) retains the exact 3x3 intersection");
assert(overlap22.result.enteringChunks === 16, "delta (2,2) uploads N²-overlap entering chunks");
assert(overlap22.result.leavingChunks === 16, "delta (2,2) leaves the matching non-overlap count");
assert(overlap22.retainedBytes === 9 * overlapTileBytes, "retained GPU copy accounts exact overlap bytes");
assert(overlap22.enteringBytes === 16 * overlapTileBytes, "entering upload excludes retained tiles");
assert(overlap22.workBytes === 25 * overlapTileBytes, "combined destination work accounts every final tile once");
assert(overlap22.result.atlas.readyForHandoff, "direct-overlap destination is GPU-clean and publishable");
assert(overlapSource.centerChunkX === 0 && overlapSource.centerChunkZ === 0, "source metadata stays published until handoff");
assertArrayEqual(overlapSource.encodedData, overlapSourceBytes, "source bytes stay unchanged through direct overlap");
const overlapCalls = overlapRenderer.uploads.slice(overlapUploadsStart);
const overlapCallsPerTile = Math.ceil(overlapSource.tileStride / 2);
assert(
    overlapCalls.filter(call => call.srcTexture === overlapSource.texture).length
        === 9 * overlapCallsPerTile,
    "retained row batches are copied source-to-destination only",
);
assert(
    overlapCalls.filter(call => call.srcTexture === call.dstTexture).length
        === 16 * overlapCallsPerTile,
    "only final entering row batches use destination uploads",
);

// Output parity: direct overlap must be byte/sample-identical to a clean full
// staging atlas for the same final canonical window.
const overlapReferenceRenderer = new FakeRenderer();
const overlapReference = new WorldFieldSurfaceTextureAtlas({
    dataKey: "overlap-delta-2",
    centerChunkX: 2,
    centerChunkZ: 2,
    windowSize: 5,
    chunkResolution: 2,
    chunkSize: 10,
    amplitude: 100,
});
populateCurrentWindow(overlapReference, overlapReferenceRenderer);
for (let z = overlapReference.minChunkZ; z <= overlapReference.maxChunkZ; z++) {
    for (let x = overlapReference.minChunkX; x <= overlapReference.maxChunkX; x++) {
        assertArrayEqual(
            copyTile(overlap22.result.atlas, x, z),
            copyTile(overlapReference, x, z),
            `direct overlap local-height parity ${x}:${z}`,
        );
        assertArrayEqual(
            copyEncodedTile(overlap22.result.atlas, x, z),
            copyEncodedTile(overlapReference, x, z),
            `direct overlap encoded parity ${x}:${z}`,
        );
    }
}
const overlapHandoff = overlapPublication.handoffCompleted(overlap22.result.atlas);
assert(overlapHandoff.previous?.atlas === overlapSource, "overlap uses the ordinary atomic publication handoff");
assert(overlapPublication.current?.centerChunkX === 2, "overlap handoff publishes the final center directly");

// Near-window overlap keeps the final shared corner; a delta at or beyond N
// has no canonical overlap and must fall back to normal staging without any
// destination allocation or source mutation.
const nearRenderer = new FakeRenderer();
const nearSource = new WorldFieldSurfaceTextureAtlas({
    dataKey: "overlap-near-window",
    centerChunkX: 0,
    centerChunkZ: 0,
    windowSize: 5,
    chunkResolution: 2,
    chunkSize: 10,
    amplitude: 100,
});
populateCurrentWindow(nearSource, nearRenderer);
const nearSourceBytes = nearSource.encodedData.slice();
const near = runBoundedOverlap(nearSource, 4, -4, nearRenderer);
assert(near.result.retainedChunks === 1, "near-window diagonal retains its one shared canonical corner");
assert(near.result.enteringChunks === 24, "near-window diagonal uploads all but the shared corner");
assert(near.retainedBytes === overlapTileBytes, "near-window retained-copy bytes equal one tile");
assert(near.enteringBytes === 24 * overlapTileBytes, "near-window entering bytes exclude the shared tile");
assertArrayEqual(nearSource.encodedData, nearSourceBytes, "near-window transition leaves source unchanged");
const allocationsBeforeNoOverlap = nearRenderer.allocations.length;
assertThrows(
    () => nearSource.beginOverlapTransition(5, 0, nearRenderer),
    /no overlapping chunks.*staging/,
    "delta >= N selects the separate staging fallback",
);
assert(
    nearRenderer.allocations.length === allocationsBeforeNoOverlap,
    "no-overlap fallback does not allocate a discarded destination",
);

// Abort after bounded retained work disposes only the detached destination and
// releases source ownership for a new transaction.
const abortRenderer = new FakeRenderer();
const abortSource = new WorldFieldSurfaceTextureAtlas({
    dataKey: "overlap-abort",
    centerChunkX: 0,
    centerChunkZ: 0,
    windowSize: 5,
    chunkResolution: 2,
    chunkSize: 10,
    amplitude: 100,
});
populateCurrentWindow(abortSource, abortRenderer);
const abortSourceBytes = abortSource.encodedData.slice();
const aborted = abortSource.beginOverlapTransition(2, 0, abortRenderer);
const abortStep = aborted.step(abortRenderer, {
    maxRows: 1,
    maxUploadBytes: aborted.minimumUploadBytes,
    maxUploads: 1,
});
assert(abortStep.retainedRowsCopied === 1, "abort scenario performs one bounded retained row");
assert(aborted.cancel(), "overlap abort closes the transaction");
assert(aborted.atlas.disposed, "overlap abort disposes the detached destination");
assertArrayEqual(abortSource.encodedData, abortSourceBytes, "overlap abort never mutates source bytes");
const replacementOverlap = abortSource.beginOverlapTransition(-2, 0, abortRenderer);
assert(replacementOverlap.cancel(), "source accepts a replacement overlap after abort");

overlapPublication.clear();
overlapSource.dispose();
overlap22.result.atlas.dispose();
overlapReference.dispose();
nearSource.dispose();
near.result.atlas.dispose();
abortSource.dispose();

// Detached encoding and staging commits are independently resumable.
const resumableRenderer = new FakeRenderer();
const resumableAtlas = new WorldFieldSurfaceTextureAtlas({
    dataKey: "resumable",
    centerChunkX: 0,
    centerChunkZ: 0,
    windowSize: 1,
    chunkResolution: 3,
    chunkSize: 10,
    amplitude: 100,
});
resumableAtlas.allocateGpu(resumableRenderer);
const untouchedCpu = resumableAtlas.encodedData.slice();
const builder = resumableAtlas.createPatchBuilder(createChunkInput(0, 0, 3));
const encodeStepA = builder.stepRows(1);
assert(encodeStepA.rowsProcessed === 1 && encodeStepA.rowsRemaining === 3, "encoding yields after one row");
builder.stepRows(2);
assertArrayEqual(resumableAtlas.encodedData, untouchedCpu, "detached encoding never mutates staging CPU data");
const resumablePatch = builder.finish();

const cancelledCommit = resumableAtlas.beginPatchCommit(resumablePatch);
cancelledCommit.stepRows(1);
assert(cancelledCommit.cancel(), "partial staging commit can be cancelled");
assert(resumableAtlas.completeChunkCount === 0, "cancelled commit never publishes chunk metadata");
const replacementCommit = resumableAtlas.beginPatchCommit(resumablePatch);
replacementCommit.stepRows(2);
replacementCommit.stepRows(1);
assert(!replacementCommit.complete, "row-batched commit remains incomplete before its final row");
replacementCommit.stepRows(1);
assert(replacementCommit.complete, "row-batched commit completes on its final row");
const mergedRows = resumableAtlas.peekDirtyRects();
assert(
    mergedRows.length === 1
    && mergedRows[0].x === 0 && mergedRows[0].y === 0
    && mergedRows[0].width === 4 && mergedRows[0].height === 4,
    "overlapping and adjacent row batches merge into one tile rectangle",
);
resumableAtlas.flushDirty(resumableRenderer);
assert(resumableAtlas.readyForHandoff, "resumable staging atlas becomes atomically publishable");

const mergedIndependent = mergeWorldFieldSurfaceTextureDirtyRects([
    { x: 4, y: 0, width: 2, height: 2 },
    { x: 4, y: 2, width: 2, height: 3 },
    { x: 6, y: 0, width: 1, height: 5 },
]);
assert(
    mergedIndependent.length === 1
    && mergedIndependent[0].x === 4 && mergedIndependent[0].y === 0
    && mergedIndependent[0].width === 3 && mergedIndependent[0].height === 5,
    "dirty merge combines a tiled rectangle in both axes",
);

// A new data-key is built off-screen and becomes visible through one pointer swap.
const stagingRenderer = new FakeRenderer();
const staging = new WorldFieldSurfaceTextureAtlas({
    dataKey: "seed-b|terrain-b",
    centerChunkX: 10,
    centerChunkZ: -10,
    windowSize: 3,
    chunkResolution: 2,
    chunkSize: 10,
    amplitude: 100,
});
staging.allocateGpu(stagingRenderer);
staging.commitPatch(createPatch(staging, staging.minChunkX, staging.minChunkZ, 500));
staging.flushDirty(stagingRenderer);
assertThrows(
    () => publication.handoffCompleted(staging),
    /incomplete or dirty/,
    "incomplete staging atlas cannot replace the published texture",
);
for (let z = staging.minChunkZ; z <= staging.maxChunkZ; z++) {
    for (let x = staging.minChunkX; x <= staging.maxChunkX; x++) {
        if (x === staging.minChunkX && z === staging.minChunkZ) continue;
        staging.commitPatch(createPatch(staging, x, z, 500));
    }
}
assertThrows(
    () => publication.handoffCompleted(staging),
    /incomplete or dirty/,
    "complete but GPU-dirty staging atlas cannot be published",
);
staging.flushDirty(stagingRenderer);
const handoff = publication.handoffCompleted(staging);
assert(handoff.previous?.atlas === atlas, "atomic handoff returns the previous atlas");
assert(handoff.current.atlas === staging, "atomic handoff publishes only the completed staging atlas");
assert(!atlas.published && staging.published, "publication ownership moves with the pointer swap");
assert(!atlas.disposed, "handoff leaves disposal timing to the frame owner");

publication.clear();
assert(!staging.published, "clear releases publication ownership");
atlas.dispose();
staging.dispose();
resumableAtlas.dispose();

// Production-sized acceptance: a 5x5 / R128 axial crossing uploads exactly
// five entering tiles. With the integration's <=128 KiB rectangle budget each
// complete 66,564-byte tile is one public Three/texSubImage2D call.
const productionRenderer = new FakeRenderer();
const productionAtlas = new WorldFieldSurfaceTextureAtlas({
    dataKey: "production-r128",
    centerChunkX: 0,
    centerChunkZ: 0,
    windowSize: 5,
    chunkResolution: 128,
    chunkSize: 5,
    amplitude: 4,
});
populateCurrentWindow(productionAtlas, productionRenderer);
const productionRelocation = productionAtlas.beginRelocationTransaction(1, 0);
for (let z = -2; z <= 2; z++) {
    productionRelocation.addPatch(createPatch(productionAtlas, 3, z, 1000));
}
let productionRects = 0;
let productionBytes = 0;
while (!productionRelocation.readyToCommit) {
    const step = productionRelocation.step(productionRenderer, {
        maxRows: productionAtlas.tileStride,
        maxUploadBytes: productionAtlas.tileStride * productionAtlas.tileStride * 4,
        maxUploads: 1,
    });
    productionRects += step.upload.rectCount;
    productionBytes += step.upload.bytes;
}
const productionResult = productionRelocation.commit();
assert(productionResult.enteringChunks === 5, "R128 axial crossing publishes exactly five entering chunks");
assert(productionRects === 5, "R128 axial crossing submits five partial rectangles");
assert(
    productionBytes === 5 * 129 * 129 * 4,
    "R128 axial crossing uploads exactly 332,820 bytes",
);
assert(productionResult.upload.rectCount === productionRects, "R128 commit preserves rectangle metrics");
assert(productionResult.upload.bytes === productionBytes, "R128 commit preserves byte metrics");
productionAtlas.dispose();

console.log("WorldField surface texture atlas tests passed");
