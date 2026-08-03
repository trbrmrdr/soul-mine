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
        _srcTexture: Texture,
        _dstTexture: Texture,
        srcRegion: Box2 | null = null,
        dstPosition: Vector2 | null = null,
        level = 0,
    ) {
        assert(srcRegion !== null, "partial upload supplies a source region");
        assert(dstPosition !== null, "partial upload supplies a destination position");
        this.uploads.push({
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
    const rect = atlas.getChunkTileRect(chunkX, chunkZ);
    const result = new Float32Array(rect.width * rect.height);
    let write = 0;
    for (let row = 0; row < rect.height; row++) {
        const start = (rect.y + row) * atlas.atlasWidth + rect.x;
        result.set(atlas.localHeightData.subarray(start, start + rect.width), write);
        write += rect.width;
    }
    return result;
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
assert(positiveModulo(-1, 3) === 2, "negative canonical modulo wraps to the last slot");
assert(positiveModulo(-4, 3) === 2, "negative canonical modulo remains stable over rings");
assert(positiveModulo(4, 3) === 1, "positive canonical modulo wraps");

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
assert(atlas.atlasWidth === 9, "physical atlas width is N*(R+1)");
assert(atlas.ringOriginSlotX === 2 && atlas.ringOriginSlotZ === 2, "ring origin reports min canonical slot");
assertClose(atlas.atlasTexturePx, 1 / 9, "physical atlas texel size");

const logicalMin = atlas.logicalGridToPhysicalTexel(0, 0);
assert(
    logicalMin.chunkX === -1 && logicalMin.chunkZ === -1
    && logicalMin.slotX === 2 && logicalMin.slotZ === 2
    && logicalMin.physicalX === 6 && logicalMin.physicalZ === 6,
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
assert(initialUpload.bytes === atlas.atlasWidth * atlas.atlasWidth * 4, "initial staging uploads its complete atlas");
assert(atlas.localMinHeight === -22, "local min comes from chunk metadata");
assert(atlas.localMaxHeight === 44, "local max comes from chunk metadata");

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
const firstRelocation = atlas.relocate(1, 0, enteringX2, renderer);
assert(firstRelocation.retainedChunks === 6, "one-cell relocation retains N*(N-1) chunks");
assert(firstRelocation.enteringChunks === 3, "one-cell relocation uploads one entering stripe");
assert(firstRelocation.leavingChunks === 3, "one-cell relocation retires one stripe");
assert(firstRelocation.upload.rectCount === 1, "adjacent entering tiles merge to one dirty rectangle");
assert(firstRelocation.upload.bytes === 3 * 3 * 3 * 4, "only the entering stripe bytes upload");
assert(!firstRelocation.upload.fullAtlasRegion, "normal relocation never uploads the full atlas");
assert(firstRelocation.ringOriginSlotX === 0, "ring origin advances without moving retained tiles");
retainedBefore.forEach((expected, key) => {
    const [x, z] = key.split(":").map(Number);
    assertArrayEqual(copyTile(atlas, x, z), expected, `retained tile ${key} bytes stay unchanged`);
    assertArrayEqual(
        copyEncodedTile(atlas, x, z),
        retainedEncodedBefore.get(key)!,
        `retained encoded tile ${key} bytes stay unchanged`,
    );
});
const firstStripeCall = renderer.uploads[renderer.uploads.length - 1];
assert(
    firstStripeCall.x === 6 && firstStripeCall.y === 0
    && firstStripeCall.width === 3 && firstStripeCall.height === 9,
    "first entering stripe uploads its wrapped physical slot",
);

const secondRelocation = atlas.relocate(
    2,
    0,
    [-1, 0, 1].map(z => createPatch(atlas, 3, z)),
    renderer,
);
assert(secondRelocation.upload.bytes === 3 * 3 * 3 * 4, "next slot wrap remains stripe-bounded");
const wrappedStripeCall = renderer.uploads[renderer.uploads.length - 1];
assert(
    wrappedStripeCall.x === 0 && wrappedStripeCall.y === 0
    && wrappedStripeCall.width === 3 && wrappedStripeCall.height === 9,
    "slot wrap uploads physical column zero",
);

const beforeRejectedDistantMove = atlas.localHeightData.slice();
const encodedBeforeRejectedDistantMove = atlas.encodedData.slice();
assertThrows(
    () => atlas.relocate(
        20,
        20,
        Array.from({ length: 9 }, (_, index) => {
            const x = 19 + index % 3;
            const z = 19 + Math.floor(index / 3);
            return createPatch(atlas, x, z);
        }),
        renderer,
    ),
    /separate staging atlas/,
    "no-overlap discontinuity cannot mutate the published atlas",
);
assertArrayEqual(atlas.localHeightData, beforeRejectedDistantMove, "rejected distant move leaves CPU bytes untouched");
assertArrayEqual(atlas.encodedData, encodedBeforeRejectedDistantMove, "rejected distant move leaves encoded bytes untouched");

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
const untouchedCpu = resumableAtlas.localHeightData.slice();
const builder = resumableAtlas.createPatchBuilder(createChunkInput(0, 0, 3));
const encodeStepA = builder.stepRows(1);
assert(encodeStepA.rowsProcessed === 1 && encodeStepA.rowsRemaining === 3, "encoding yields after one row");
builder.stepRows(2);
assertArrayEqual(resumableAtlas.localHeightData, untouchedCpu, "detached encoding never mutates staging CPU data");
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

console.log("WorldField surface texture atlas tests passed");
