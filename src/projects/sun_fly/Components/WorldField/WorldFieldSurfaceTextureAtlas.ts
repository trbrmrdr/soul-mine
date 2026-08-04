import {
    Box2,
    ClampToEdgeWrapping,
    DataTexture,
    LinearFilter,
    RGBAFormat,
    Texture,
    UnsignedByteType,
    Vector2,
} from "three";


export type WorldFieldSurfaceTextureAtlasConfig = {
    readonly dataKey: string;
    readonly centerChunkX: number;
    readonly centerChunkZ: number;
    readonly windowSize: number;
    readonly chunkResolution: number;
    readonly chunkSize: number;
    /** Высота кодируется локально относительно WorldField.origin.y. */
    readonly amplitude: number;
};

export type WorldFieldSurfaceTextureChunkInput = {
    readonly chunkX: number;
    readonly chunkZ: number;
    readonly resolution: number;
    readonly heights: Float32Array;
    readonly localMinHeight: number;
    readonly localMaxHeight: number;
    readonly revision?: number;
};

export type WorldFieldSurfaceTextureDirtyRect = Readonly<{
    x: number;
    y: number;
    width: number;
    height: number;
}>;

export type WorldFieldSurfaceTextureUploadSummary = Readonly<{
    rectCount: number;
    bytes: number;
    submitMs: number;
    fullAtlasRegion: boolean;
}>;

/**
 * Минимальная публичная часть WebGLRenderer, нужная atlas-у. Реальный renderer
 * использует штатный `copyTextureToTexture`: private `__webglTexture` и raw GL
 * намеренно не входят в контракт.
 */
export interface WorldFieldSurfaceTextureUploadRenderer {
    initTexture(texture: Texture): void;
    copyTextureToTexture(
        srcTexture: Texture,
        dstTexture: Texture,
        srcRegion?: Box2 | null,
        dstPosition?: Vector2 | null,
        level?: number,
    ): void;
}

export type WorldFieldSurfaceTextureChunkPatch = Readonly<{
    chunkX: number;
    chunkZ: number;
    resolution: number;
    tileStride: number;
    dataKey: string;
    encodingKey: string;
    localMinHeight: number;
    localMaxHeight: number;
    revision: number;
    localHeights: Float32Array;
    /** One independently allocated row keeps encoding allocation bounded. */
    encodedRows: readonly Uint8Array[];
}>;

export type WorldFieldSurfaceTexturePatchStep = Readonly<{
    rowsProcessed: number;
    rowsCompleted: number;
    rowsRemaining: number;
    complete: boolean;
}>;

export type WorldFieldSurfaceTexturePhysicalTexel = {
    chunkX: number;
    chunkZ: number;
    slotX: number;
    slotZ: number;
    localX: number;
    localZ: number;
    physicalX: number;
    physicalZ: number;
};

export type WorldFieldSurfaceTextureRelocationResult = Readonly<{
    retainedChunks: number;
    enteringChunks: number;
    leavingChunks: number;
    ringOriginSlotX: number;
    ringOriginSlotZ: number;
    upload: WorldFieldSurfaceTextureUploadSummary;
}>;

export type WorldFieldSurfaceTextureRelocationStepBudget = Readonly<{
    /** CPU copy budget. One row is the smallest resumable unit. */
    maxRows: number;
    /** GPU submit budget. Must fit at least one `(R+1)*4` byte row to progress. */
    maxUploadBytes: number;
    /** Public renderer calls per step. */
    maxUploads?: number;
}>;

export type WorldFieldSurfaceTextureRelocationStepResult = Readonly<{
    rowsCopied: number;
    chunksCompleted: number;
    chunksRemaining: number;
    patchesMissing: number;
    minimumUploadBytes: number;
    readyToCommit: boolean;
    upload: WorldFieldSurfaceTextureUploadSummary;
}>;

export type WorldFieldSurfaceTextureRelocationStatus = Readonly<{
    centerChunkX: number;
    centerChunkZ: number;
    expectedChunks: number;
    acceptedPatches: number;
    completedChunks: number;
    patchesMissing: number;
    rowsRemaining: number;
    readyToCommit: boolean;
    closed: boolean;
}>;

/**
 * Direct overlap transition uses a detached destination atlas. `upload` is
 * only new entering data; `retainedCopy` is the bounded GPU-to-GPU copy of
 * canonical tiles shared by the old and new windows. `work` is their sum and
 * is the value a frame owner must charge to its byte/time budget.
 */
export type WorldFieldSurfaceTextureOverlapStepResult = Readonly<{
    rowsCopied: number;
    retainedRowsCopied: number;
    enteringRowsCopied: number;
    retainedChunksCompleted: number;
    chunksCompleted: number;
    retainedChunksRemaining: number;
    chunksRemaining: number;
    patchesMissing: number;
    minimumUploadBytes: number;
    readyToCommit: boolean;
    retainedCopy: WorldFieldSurfaceTextureUploadSummary;
    upload: WorldFieldSurfaceTextureUploadSummary;
    work: WorldFieldSurfaceTextureUploadSummary;
}>;

export type WorldFieldSurfaceTextureOverlapStatus = Readonly<{
    centerChunkX: number;
    centerChunkZ: number;
    retainedChunks: number;
    retainedCompletedChunks: number;
    expectedChunks: number;
    acceptedPatches: number;
    completedChunks: number;
    patchesMissing: number;
    rowsRemaining: number;
    readyToCommit: boolean;
    closed: boolean;
}>;

export type WorldFieldSurfaceTextureOverlapResult = Readonly<{
    atlas: WorldFieldSurfaceTextureAtlas;
    retainedChunks: number;
    enteringChunks: number;
    leavingChunks: number;
    ringOriginSlotX: number;
    ringOriginSlotZ: number;
    retainedCopy: WorldFieldSurfaceTextureUploadSummary;
    upload: WorldFieldSurfaceTextureUploadSummary;
    work: WorldFieldSurfaceTextureUploadSummary;
}>;

export type WorldFieldSurfaceTexturePublishedSnapshot = Readonly<{
    atlas: WorldFieldSurfaceTextureAtlas;
    texture: DataTexture;
    publicationRevision: number;
    atlasRevision: number;
    dataKey: string;
    centerChunkX: number;
    centerChunkZ: number;
    minChunkX: number;
    minChunkZ: number;
    windowSize: number;
    slotCount: number;
    chunkResolution: number;
    coreResolution: number;
    tileStride: number;
    atlasWidth: number;
    chunkSize: number;
    worldSize: number;
    logicalTexturePx: number;
    atlasTexturePx: number;
    ringOriginSlotX: number;
    ringOriginSlotZ: number;
    localMinHeight: number;
    localMaxHeight: number;
}>;

type ChunkMeta = {
    readonly key: string;
    readonly chunkX: number;
    readonly chunkZ: number;
    readonly localMinHeight: number;
    readonly localMaxHeight: number;
    readonly revision: number;
};

class IndexedChunkMetaHeap {
    private readonly _entries: ChunkMeta[] = [];
    private readonly _indices = new Map<string, number>();

    constructor(
        private readonly _value: (meta: ChunkMeta) => number,
        private readonly _ascending: boolean,
    ) {}

    get size() { return this._entries.length; }
    peek() { return this._entries[0] ?? null; }

    upsert(meta: ChunkMeta) {
        this.remove(meta.key);
        const index = this._entries.length;
        this._entries.push(meta);
        this._indices.set(meta.key, index);
        this._bubbleUp(index);
    }

    remove(key: string) {
        const index = this._indices.get(key);
        if (index === undefined) return false;
        const lastIndex = this._entries.length - 1;
        this._indices.delete(key);
        if (index === lastIndex) {
            this._entries.pop();
            return true;
        }
        const tail = this._entries.pop()!;
        this._entries[index] = tail;
        this._indices.set(tail.key, index);
        if (!this._bubbleUp(index)) this._bubbleDown(index);
        return true;
    }

    clear() {
        this._entries.length = 0;
        this._indices.clear();
    }

    private _comesBefore(a: ChunkMeta, b: ChunkMeta) {
        const aValue = this._value(a);
        const bValue = this._value(b);
        if (aValue !== bValue) return this._ascending ? aValue < bValue : aValue > bValue;
        return a.key < b.key;
    }

    private _swap(a: number, b: number) {
        const entryA = this._entries[a];
        const entryB = this._entries[b];
        this._entries[a] = entryB;
        this._entries[b] = entryA;
        this._indices.set(entryA.key, b);
        this._indices.set(entryB.key, a);
    }

    private _bubbleUp(startIndex: number) {
        let index = startIndex;
        while (index > 0) {
            const parent = Math.floor((index - 1) * 0.5);
            if (!this._comesBefore(this._entries[index], this._entries[parent])) break;
            this._swap(index, parent);
            index = parent;
        }
        return index !== startIndex;
    }

    private _bubbleDown(startIndex: number) {
        let index = startIndex;
        while (true) {
            const left = index * 2 + 1;
            const right = left + 1;
            let best = index;
            if (left < this._entries.length && this._comesBefore(this._entries[left], this._entries[best])) {
                best = left;
            }
            if (right < this._entries.length && this._comesBefore(this._entries[right], this._entries[best])) {
                best = right;
            }
            if (best === index) return;
            this._swap(index, best);
            index = best;
        }
    }
}

type MutableUploadStats = {
    allocations: number;
    partialUploadCalls: number;
    partialUploadBytes: number;
    fullAtlasRegionUploads: number;
    lastRectCount: number;
    lastBytes: number;
    lastSubmitMs: number;
    maxSubmitMs: number;
};

export type WorldFieldSurfaceTextureUploadStats = Readonly<MutableUploadStats>;


const EMPTY_UPLOAD_SUMMARY: WorldFieldSurfaceTextureUploadSummary = Object.freeze({
    rectCount: 0,
    bytes: 0,
    submitMs: 0,
    fullAtlasRegion: false,
});

const combineUploadSummaries = (
    a: WorldFieldSurfaceTextureUploadSummary,
    b: WorldFieldSurfaceTextureUploadSummary,
): WorldFieldSurfaceTextureUploadSummary => ({
    rectCount: a.rectCount + b.rectCount,
    bytes: a.bytes + b.bytes,
    submitMs: a.submitMs + b.submitMs,
    fullAtlasRegion: a.fullAtlasRegion || b.fullAtlasRegion,
});

const nowMs = () => (
    typeof performance !== "undefined" && typeof performance.now === "function"
        ? performance.now()
        : Date.now()
);

const finiteInteger = (value: number, label: string, minimum = Number.NEGATIVE_INFINITY) => {
    const normalized = Math.floor(Number(value));
    if (!Number.isFinite(normalized) || normalized < minimum) {
        throw new Error(`[WorldFieldSurfaceTextureAtlas] Invalid ${label}: ${value}`);
    }
    return normalized;
};

const finitePositive = (value: number, label: string) => {
    const normalized = Number(value);
    if (!Number.isFinite(normalized) || normalized <= 0) {
        throw new Error(`[WorldFieldSurfaceTextureAtlas] Invalid ${label}: ${value}`);
    }
    return normalized;
};

export const positiveModulo = (value: number, modulus: number) => {
    const safeModulus = finiteInteger(modulus, "modulus", 1);
    const normalized = Math.trunc(Number(value));
    if (!Number.isFinite(normalized)) {
        throw new Error(`[WorldFieldSurfaceTextureAtlas] Invalid modulo value: ${value}`);
    }
    return ((normalized % safeModulus) + safeModulus) % safeModulus;
};

const chunkKey = (chunkX: number, chunkZ: number) => `${chunkX}:${chunkZ}`;

const canMergeRects = (
    a: WorldFieldSurfaceTextureDirtyRect,
    b: WorldFieldSurfaceTextureDirtyRect,
) => {
    const sameHorizontalSpan = a.x === b.x && a.width === b.width;
    const verticalTouches = a.y <= b.y + b.height && b.y <= a.y + a.height;
    if (sameHorizontalSpan && verticalTouches) return "vertical" as const;

    const sameVerticalSpan = a.y === b.y && a.height === b.height;
    const horizontalTouches = a.x <= b.x + b.width && b.x <= a.x + a.width;
    if (sameVerticalSpan && horizontalTouches) return "horizontal" as const;
    return null;
};

export function mergeWorldFieldSurfaceTextureDirtyRects(
    source: readonly WorldFieldSurfaceTextureDirtyRect[],
) {
    const merged = source
        .filter(rect => rect.width > 0 && rect.height > 0)
        .map(rect => ({ ...rect }));

    let changed = true;
    while (changed) {
        changed = false;
        outer: for (let aIndex = 0; aIndex < merged.length; aIndex++) {
            for (let bIndex = aIndex + 1; bIndex < merged.length; bIndex++) {
                const a = merged[aIndex];
                const b = merged[bIndex];
                const axis = canMergeRects(a, b);
                if (!axis) continue;

                const minX = Math.min(a.x, b.x);
                const minY = Math.min(a.y, b.y);
                const maxX = Math.max(a.x + a.width, b.x + b.width);
                const maxY = Math.max(a.y + a.height, b.y + b.height);
                merged[aIndex] = {
                    x: minX,
                    y: minY,
                    width: maxX - minX,
                    height: maxY - minY,
                };
                merged.splice(bIndex, 1);
                changed = true;
                break outer;
            }
        }
    }

    merged.sort((a, b) => a.y - b.y || a.x - b.x || a.height - b.height || a.width - b.width);
    return merged as WorldFieldSurfaceTextureDirtyRect[];
}


/** Detached и resumable: создание/отмена builder-а не мутирует atlas. */
export class WorldFieldSurfaceTextureChunkPatchBuilder {
    readonly chunkX: number;
    readonly chunkZ: number;
    readonly resolution: number;
    readonly tileStride: number;
    readonly dataKey: string;
    readonly encodingKey: string;
    readonly localMinHeight: number;
    readonly localMaxHeight: number;
    readonly revision: number;

    private readonly _sourceHeights: Float32Array;
    private readonly _safeAmplitude: number;
    private readonly _encodedRows: Array<Uint8Array | undefined>;
    private _rowsCompleted = 0;
    private _patch: WorldFieldSurfaceTextureChunkPatch | null = null;

    constructor(
        input: WorldFieldSurfaceTextureChunkInput,
        encoding: {
            readonly dataKey: string;
            readonly encodingKey: string;
            readonly chunkResolution: number;
            readonly safeAmplitude: number;
        },
    ) {
        this.chunkX = finiteInteger(input.chunkX, "chunkX");
        this.chunkZ = finiteInteger(input.chunkZ, "chunkZ");
        this.resolution = finiteInteger(input.resolution, "chunk resolution", 1);
        if (this.resolution !== encoding.chunkResolution) {
            throw new Error(
                `[WorldFieldSurfaceTextureAtlas] Patch resolution ${this.resolution}`
                + ` does not match atlas resolution ${encoding.chunkResolution}`,
            );
        }
        this.tileStride = this.resolution + 1;
        const expectedLength = this.tileStride * this.tileStride;
        if (input.heights.length !== expectedLength) {
            throw new Error(
                `[WorldFieldSurfaceTextureAtlas] Chunk ${this.chunkX}:${this.chunkZ}`
                + ` has ${input.heights.length} heights, expected ${expectedLength}`,
            );
        }
        if (!Number.isFinite(input.localMinHeight) || !Number.isFinite(input.localMaxHeight)) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] Chunk min/max must be finite local heights");
        }
        if (input.localMinHeight > input.localMaxHeight) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] Chunk localMinHeight exceeds localMaxHeight");
        }

        this.dataKey = encoding.dataKey;
        this.encodingKey = encoding.encodingKey;
        this.localMinHeight = input.localMinHeight;
        this.localMaxHeight = input.localMaxHeight;
        this.revision = finiteInteger(input.revision ?? 0, "chunk revision", 0);
        this._sourceHeights = input.heights;
        this._safeAmplitude = encoding.safeAmplitude;
        this._encodedRows = new Array(this.tileStride);
    }

    get rowsCompleted() { return this._rowsCompleted; }
    get rowsRemaining() { return this.tileStride - this._rowsCompleted; }
    get complete() { return this._rowsCompleted >= this.tileStride; }

    stepRows(maxRows: number): WorldFieldSurfaceTexturePatchStep {
        if (this.complete) {
            return {
                rowsProcessed: 0,
                rowsCompleted: this._rowsCompleted,
                rowsRemaining: 0,
                complete: true,
            };
        }
        const rowBudget = Math.max(0, finiteInteger(maxRows, "patch row budget", 0));
        const startRow = this._rowsCompleted;
        const endRow = Math.min(this.tileStride, startRow + rowBudget);

        for (let row = startRow; row < endRow; row++) {
            const rowOffset = row * this.tileStride;
            const encodedRow = new Uint8Array(this.tileStride * 4);
            for (let x = 0; x < this.tileStride; x++) {
                const index = rowOffset + x;
                const localHeight = this._sourceHeights[index];
                if (!Number.isFinite(localHeight)) {
                    throw new Error(
                        `[WorldFieldSurfaceTextureAtlas] Non-finite height in`
                        + ` ${this.chunkX}:${this.chunkZ} at ${x}:${row}`,
                    );
                }
                const encoded = Math.max(
                    0,
                    Math.min(1, localHeight / (this._safeAmplitude * 2) + 0.5),
                );
                const packed = Math.round(encoded * 255);
                const rgbaOffset = x * 4;
                encodedRow[rgbaOffset] = packed;
                encodedRow[rgbaOffset + 1] = packed;
                encodedRow[rgbaOffset + 2] = packed;
                encodedRow[rgbaOffset + 3] = 255;
            }
            this._encodedRows[row] = encodedRow;
        }

        this._rowsCompleted = endRow;
        if (this.complete && !this._patch) {
            this._patch = Object.freeze({
                chunkX: this.chunkX,
                chunkZ: this.chunkZ,
                resolution: this.resolution,
                tileStride: this.tileStride,
                dataKey: this.dataKey,
                encodingKey: this.encodingKey,
                localMinHeight: this.localMinHeight,
                localMaxHeight: this.localMaxHeight,
                revision: this.revision,
                localHeights: this._sourceHeights,
                encodedRows: this._encodedRows as Uint8Array[],
            });
        }

        return {
            rowsProcessed: endRow - startRow,
            rowsCompleted: this._rowsCompleted,
            rowsRemaining: this.rowsRemaining,
            complete: this.complete,
        };
    }

    finish() {
        this.stepRows(this.rowsRemaining);
        return this.patch;
    }

    get patch() {
        if (!this._patch) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] Detached chunk patch is not complete");
        }
        return this._patch;
    }
}


export class WorldFieldSurfaceTexturePatchCommit {
    readonly patch: WorldFieldSurfaceTextureChunkPatch;
    private readonly _copyRows: (startRow: number, rowCount: number) => void;
    private readonly _completeCommit: () => void;
    private readonly _cancelCommit: () => void;
    private _rowsCompleted = 0;
    private _finished = false;

    constructor(
        patch: WorldFieldSurfaceTextureChunkPatch,
        callbacks: {
            copyRows: (startRow: number, rowCount: number) => void;
            complete: () => void;
            cancel: () => void;
        },
    ) {
        this.patch = patch;
        this._copyRows = callbacks.copyRows;
        this._completeCommit = callbacks.complete;
        this._cancelCommit = callbacks.cancel;
    }

    get rowsCompleted() { return this._rowsCompleted; }
    get rowsRemaining() { return this.patch.tileStride - this._rowsCompleted; }
    get complete() { return this._finished && this._rowsCompleted >= this.patch.tileStride; }

    stepRows(maxRows: number): WorldFieldSurfaceTexturePatchStep {
        if (this._finished) {
            return {
                rowsProcessed: 0,
                rowsCompleted: this._rowsCompleted,
                rowsRemaining: this.rowsRemaining,
                complete: this.complete,
            };
        }
        const rowBudget = Math.max(0, finiteInteger(maxRows, "commit row budget", 0));
        const count = Math.min(this.rowsRemaining, rowBudget);
        if (count > 0) {
            this._copyRows(this._rowsCompleted, count);
            this._rowsCompleted += count;
        }
        if (this._rowsCompleted >= this.patch.tileStride) {
            this._finished = true;
            this._completeCommit();
        }
        return {
            rowsProcessed: count,
            rowsCompleted: this._rowsCompleted,
            rowsRemaining: this.rowsRemaining,
            complete: this.complete,
        };
    }

    finish() {
        this.stepRows(this.rowsRemaining);
        return this.complete;
    }

    cancel() {
        if (this._finished) return false;
        this._finished = true;
        this._cancelCommit();
        return true;
    }
}


type RelocationTransactionCallbacks = {
    validatePatch: (patch: WorldFieldSurfaceTextureChunkPatch) => void;
    copyAndUploadRows: (
        patch: WorldFieldSurfaceTextureChunkPatch,
        startRow: number,
        rowCount: number,
        renderer: WorldFieldSurfaceTextureUploadRenderer,
    ) => WorldFieldSurfaceTextureUploadSummary;
    commit: (
        patches: readonly WorldFieldSurfaceTextureChunkPatch[],
        upload: WorldFieldSurfaceTextureUploadSummary,
    ) => WorldFieldSurfaceTextureRelocationResult;
    cancel: () => void;
};

type RelocationPatchProgress = {
    readonly chunkX: number;
    readonly chunkZ: number;
    patch: WorldFieldSurfaceTextureChunkPatch | null;
    rowsCopied: number;
};

/**
 * Normal relocation writes only inactive tiles of the `(N+1)²` physical ring.
 * Copy/upload work is resumable; `commit()` performs no texture work and only
 * switches logical metadata after every entering row reached the GPU.
 */
export class WorldFieldSurfaceTextureRelocationTransaction {
    readonly centerChunkX: number;
    readonly centerChunkZ: number;
    readonly expectedCoordinates: readonly Readonly<{ chunkX: number; chunkZ: number }>[];
    readonly minimumUploadBytes: number;

    private readonly _progressByKey = new Map<string, RelocationPatchProgress>();
    private readonly _readyQueue: RelocationPatchProgress[] = [];
    private readonly _completedPatches: WorldFieldSurfaceTextureChunkPatch[] = [];
    private _readyIndex = 0;
    private _acceptedPatches = 0;
    private _rowsRemaining = 0;
    private _closed = false;
    private _totalUploadBytes = 0;
    private _totalUploadRects = 0;
    private _totalUploadMs = 0;
    private _fullAtlasRegion = false;

    constructor(
        descriptor: {
            centerChunkX: number;
            centerChunkZ: number;
            tileStride: number;
            coordinates: readonly Readonly<{ chunkX: number; chunkZ: number }>[];
        },
        private readonly _callbacks: RelocationTransactionCallbacks,
    ) {
        this.centerChunkX = descriptor.centerChunkX;
        this.centerChunkZ = descriptor.centerChunkZ;
        this.expectedCoordinates = Object.freeze(descriptor.coordinates.map(coord => Object.freeze({ ...coord })));
        this.minimumUploadBytes = descriptor.tileStride * 4;
        this.expectedCoordinates.forEach(coord => {
            const key = chunkKey(coord.chunkX, coord.chunkZ);
            this._progressByKey.set(key, {
                chunkX: coord.chunkX,
                chunkZ: coord.chunkZ,
                patch: null,
                rowsCopied: 0,
            });
        });
        this._rowsRemaining = this.expectedCoordinates.length * descriptor.tileStride;
    }

    get closed() { return this._closed; }
    get readyToCommit() {
        return !this._closed
            && this._completedPatches.length === this.expectedCoordinates.length
            && this._acceptedPatches === this.expectedCoordinates.length
            && this._rowsRemaining === 0;
    }
    get status(): WorldFieldSurfaceTextureRelocationStatus {
        return {
            centerChunkX: this.centerChunkX,
            centerChunkZ: this.centerChunkZ,
            expectedChunks: this.expectedCoordinates.length,
            acceptedPatches: this._acceptedPatches,
            completedChunks: this._completedPatches.length,
            patchesMissing: this.expectedCoordinates.length - this._acceptedPatches,
            rowsRemaining: this._rowsRemaining,
            readyToCommit: this.readyToCommit,
            closed: this._closed,
        };
    }

    addPatch(patch: WorldFieldSurfaceTextureChunkPatch) {
        this._assertOpen();
        this._callbacks.validatePatch(patch);
        const key = chunkKey(patch.chunkX, patch.chunkZ);
        const progress = this._progressByKey.get(key);
        if (!progress) {
            throw new Error(`[WorldFieldSurfaceTextureAtlas] Relocation patch is outside entering set: ${key}`);
        }
        if (progress.patch) {
            throw new Error(`[WorldFieldSurfaceTextureAtlas] Duplicate relocation patch: ${key}`);
        }
        progress.patch = patch;
        this._readyQueue.push(progress);
        this._acceptedPatches += 1;
        return this.status;
    }

    step(
        renderer: WorldFieldSurfaceTextureUploadRenderer,
        budget: WorldFieldSurfaceTextureRelocationStepBudget,
    ): WorldFieldSurfaceTextureRelocationStepResult {
        this._assertOpen();
        let rowsLeft = Math.max(0, finiteInteger(budget.maxRows, "relocation maxRows", 0));
        let bytesLeft = Math.max(0, finiteInteger(budget.maxUploadBytes, "relocation maxUploadBytes", 0));
        let uploadsLeft = Math.max(
            0,
            finiteInteger(budget.maxUploads ?? Number.MAX_SAFE_INTEGER, "relocation maxUploads", 0),
        );
        let rowsCopied = 0;
        let chunksCompleted = 0;
        let uploadBytes = 0;
        let uploadRects = 0;
        let uploadMs = 0;
        let fullAtlasRegion = false;

        while (
            rowsLeft > 0
            && bytesLeft >= this.minimumUploadBytes
            && uploadsLeft > 0
            && this._readyIndex < this._readyQueue.length
        ) {
            const progress = this._readyQueue[this._readyIndex];
            const patch = progress.patch!;
            const patchRowsRemaining = patch.tileStride - progress.rowsCopied;
            const rowsByBytes = Math.floor(bytesLeft / this.minimumUploadBytes);
            const rowCount = Math.min(rowsLeft, rowsByBytes, patchRowsRemaining);
            if (rowCount <= 0) break;

            const upload = this._callbacks.copyAndUploadRows(
                patch,
                progress.rowsCopied,
                rowCount,
                renderer,
            );
            progress.rowsCopied += rowCount;
            this._rowsRemaining -= rowCount;
            rowsCopied += rowCount;
            rowsLeft -= rowCount;
            bytesLeft -= upload.bytes;
            uploadsLeft -= upload.rectCount;
            uploadBytes += upload.bytes;
            uploadRects += upload.rectCount;
            uploadMs += upload.submitMs;
            fullAtlasRegion = fullAtlasRegion || upload.fullAtlasRegion;

            if (progress.rowsCopied >= patch.tileStride) {
                this._completedPatches.push(patch);
                this._readyIndex += 1;
                chunksCompleted += 1;
            }
        }

        this._totalUploadBytes += uploadBytes;
        this._totalUploadRects += uploadRects;
        this._totalUploadMs += uploadMs;
        this._fullAtlasRegion = this._fullAtlasRegion || fullAtlasRegion;
        return {
            rowsCopied,
            chunksCompleted,
            chunksRemaining: this.expectedCoordinates.length - this._completedPatches.length,
            patchesMissing: this.expectedCoordinates.length - this._acceptedPatches,
            minimumUploadBytes: this.minimumUploadBytes,
            readyToCommit: this.readyToCommit,
            upload: {
                rectCount: uploadRects,
                bytes: uploadBytes,
                submitMs: uploadMs,
                fullAtlasRegion,
            },
        };
    }

    commit() {
        this._assertOpen();
        if (!this.readyToCommit) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] Relocation transaction is not GPU-complete");
        }
        this._closed = true;
        return this._callbacks.commit(this._completedPatches, {
            rectCount: this._totalUploadRects,
            bytes: this._totalUploadBytes,
            submitMs: this._totalUploadMs,
            fullAtlasRegion: this._fullAtlasRegion,
        });
    }

    cancel() {
        if (this._closed) return false;
        this._closed = true;
        this._callbacks.cancel();
        return true;
    }

    private _assertOpen() {
        if (this._closed) throw new Error("[WorldFieldSurfaceTextureAtlas] Relocation transaction is closed");
    }
}


type OverlapTransitionCallbacks = {
    validatePatch: (patch: WorldFieldSurfaceTextureChunkPatch) => void;
    copyRetainedRows: (
        chunkX: number,
        chunkZ: number,
        startRow: number,
        rowCount: number,
        renderer: WorldFieldSurfaceTextureUploadRenderer,
    ) => WorldFieldSurfaceTextureUploadSummary;
    completeRetainedChunk: (chunkX: number, chunkZ: number) => void;
    copyEnteringRows: (
        patch: WorldFieldSurfaceTextureChunkPatch,
        startRow: number,
        rowCount: number,
        renderer: WorldFieldSurfaceTextureUploadRenderer,
    ) => WorldFieldSurfaceTextureUploadSummary;
    commit: (
        patches: readonly WorldFieldSurfaceTextureChunkPatch[],
        retainedCopy: WorldFieldSurfaceTextureUploadSummary,
        upload: WorldFieldSurfaceTextureUploadSummary,
    ) => WorldFieldSurfaceTextureOverlapResult;
    cancel: () => void;
};

/**
 * Arbitrary same-shape overlap cannot be written atomically into the published
 * `N+1` ring once a move needs more than its single spare row/column. This
 * transaction therefore builds a detached destination atlas. Retained tiles
 * are copied canonical-slot to canonical-slot, entering tiles are uploaded
 * from patches, and the source stays byte-for-byte unchanged until the owner
 * publishes `atlas` with its usual pointer handoff.
 */
export class WorldFieldSurfaceTextureOverlapTransaction {
    readonly atlas: WorldFieldSurfaceTextureAtlas;
    readonly centerChunkX: number;
    readonly centerChunkZ: number;
    readonly expectedCoordinates: readonly Readonly<{ chunkX: number; chunkZ: number }>[];
    readonly retainedChunks: number;
    readonly enteringChunks: number;
    readonly leavingChunks: number;
    readonly minimumUploadBytes: number;

    private readonly _retainedMinX: number;
    private readonly _retainedMinZ: number;
    private readonly _retainedWidth: number;
    private readonly _progressByKey = new Map<string, RelocationPatchProgress>();
    private readonly _readyQueue: RelocationPatchProgress[] = [];
    private readonly _completedPatches: WorldFieldSurfaceTextureChunkPatch[] = [];
    private _retainedIndex = 0;
    private _retainedRowsCopied = 0;
    private _readyIndex = 0;
    private _acceptedPatches = 0;
    private _enteringRowsRemaining = 0;
    private _closed = false;
    private _retainedCopyBytes = 0;
    private _retainedCopyRects = 0;
    private _retainedCopyMs = 0;
    private _retainedCopyFullAtlas = false;
    private _uploadBytes = 0;
    private _uploadRects = 0;
    private _uploadMs = 0;
    private _uploadFullAtlas = false;

    constructor(
        descriptor: {
            atlas: WorldFieldSurfaceTextureAtlas;
            centerChunkX: number;
            centerChunkZ: number;
            tileStride: number;
            enteringCoordinates: readonly Readonly<{ chunkX: number; chunkZ: number }>[];
            retainedMinX: number;
            retainedMinZ: number;
            retainedWidth: number;
            retainedHeight: number;
        },
        private readonly _callbacks: OverlapTransitionCallbacks,
    ) {
        this.atlas = descriptor.atlas;
        this.centerChunkX = descriptor.centerChunkX;
        this.centerChunkZ = descriptor.centerChunkZ;
        this.expectedCoordinates = Object.freeze(
            descriptor.enteringCoordinates.map(coord => Object.freeze({ ...coord })),
        );
        this._retainedMinX = descriptor.retainedMinX;
        this._retainedMinZ = descriptor.retainedMinZ;
        this._retainedWidth = descriptor.retainedWidth;
        this.retainedChunks = descriptor.retainedWidth * descriptor.retainedHeight;
        this.enteringChunks = this.expectedCoordinates.length;
        this.leavingChunks = this.enteringChunks;
        this.minimumUploadBytes = descriptor.tileStride * 4;
        this.expectedCoordinates.forEach(coord => {
            const key = chunkKey(coord.chunkX, coord.chunkZ);
            this._progressByKey.set(key, {
                chunkX: coord.chunkX,
                chunkZ: coord.chunkZ,
                patch: null,
                rowsCopied: 0,
            });
        });
        this._enteringRowsRemaining = this.enteringChunks * descriptor.tileStride;
    }

    get closed() { return this._closed; }
    get readyToCommit() {
        return !this._closed
            && this._retainedIndex === this.retainedChunks
            && this._completedPatches.length === this.enteringChunks
            && this._acceptedPatches === this.enteringChunks
            && this._enteringRowsRemaining === 0;
    }
    get status(): WorldFieldSurfaceTextureOverlapStatus {
        const retainedRowsRemaining = this.retainedChunks === this._retainedIndex
            ? 0
            : (this.retainedChunks - this._retainedIndex) * this.atlas.tileStride
                - this._retainedRowsCopied;
        return {
            centerChunkX: this.centerChunkX,
            centerChunkZ: this.centerChunkZ,
            retainedChunks: this.retainedChunks,
            retainedCompletedChunks: this._retainedIndex,
            expectedChunks: this.enteringChunks,
            acceptedPatches: this._acceptedPatches,
            completedChunks: this._completedPatches.length,
            patchesMissing: this.enteringChunks - this._acceptedPatches,
            rowsRemaining: retainedRowsRemaining + this._enteringRowsRemaining,
            readyToCommit: this.readyToCommit,
            closed: this._closed,
        };
    }

    addPatch(patch: WorldFieldSurfaceTextureChunkPatch) {
        this._assertOpen();
        this._callbacks.validatePatch(patch);
        const key = chunkKey(patch.chunkX, patch.chunkZ);
        const progress = this._progressByKey.get(key);
        if (!progress) {
            throw new Error(`[WorldFieldSurfaceTextureAtlas] Overlap patch is outside entering set: ${key}`);
        }
        if (progress.patch) {
            throw new Error(`[WorldFieldSurfaceTextureAtlas] Duplicate overlap patch: ${key}`);
        }
        progress.patch = patch;
        this._readyQueue.push(progress);
        this._acceptedPatches += 1;
        return this.status;
    }

    step(
        renderer: WorldFieldSurfaceTextureUploadRenderer,
        budget: WorldFieldSurfaceTextureRelocationStepBudget,
    ): WorldFieldSurfaceTextureOverlapStepResult {
        this._assertOpen();
        let rowsLeft = Math.max(0, finiteInteger(budget.maxRows, "overlap maxRows", 0));
        let bytesLeft = Math.max(0, finiteInteger(budget.maxUploadBytes, "overlap maxUploadBytes", 0));
        let uploadsLeft = Math.max(
            0,
            finiteInteger(budget.maxUploads ?? Number.MAX_SAFE_INTEGER, "overlap maxUploads", 0),
        );
        let retainedRowsCopied = 0;
        let enteringRowsCopied = 0;
        let retainedChunksCompleted = 0;
        let enteringChunksCompleted = 0;
        let retainedCopy: WorldFieldSurfaceTextureUploadSummary = EMPTY_UPLOAD_SUMMARY;
        let upload: WorldFieldSurfaceTextureUploadSummary = EMPTY_UPLOAD_SUMMARY;

        while (
            rowsLeft > 0
            && bytesLeft >= this.minimumUploadBytes
            && uploadsLeft > 0
            && this._retainedIndex < this.retainedChunks
        ) {
            const chunkX = this._retainedMinX + this._retainedIndex % this._retainedWidth;
            const chunkZ = this._retainedMinZ + Math.floor(this._retainedIndex / this._retainedWidth);
            const rowsRemaining = this.atlas.tileStride - this._retainedRowsCopied;
            const rowsByBytes = Math.floor(bytesLeft / this.minimumUploadBytes);
            const rowCount = Math.min(rowsLeft, rowsByBytes, rowsRemaining);
            if (rowCount <= 0) break;
            const copied = this._callbacks.copyRetainedRows(
                chunkX,
                chunkZ,
                this._retainedRowsCopied,
                rowCount,
                renderer,
            );
            this._retainedRowsCopied += rowCount;
            retainedRowsCopied += rowCount;
            rowsLeft -= rowCount;
            bytesLeft -= copied.bytes;
            uploadsLeft -= copied.rectCount;
            retainedCopy = combineUploadSummaries(retainedCopy, copied);
            if (this._retainedRowsCopied >= this.atlas.tileStride) {
                this._callbacks.completeRetainedChunk(chunkX, chunkZ);
                this._retainedRowsCopied = 0;
                this._retainedIndex += 1;
                retainedChunksCompleted += 1;
            }
        }

        while (
            rowsLeft > 0
            && bytesLeft >= this.minimumUploadBytes
            && uploadsLeft > 0
            && this._readyIndex < this._readyQueue.length
        ) {
            const progress = this._readyQueue[this._readyIndex];
            const patch = progress.patch!;
            const patchRowsRemaining = patch.tileStride - progress.rowsCopied;
            const rowsByBytes = Math.floor(bytesLeft / this.minimumUploadBytes);
            const rowCount = Math.min(rowsLeft, rowsByBytes, patchRowsRemaining);
            if (rowCount <= 0) break;
            const uploaded = this._callbacks.copyEnteringRows(
                patch,
                progress.rowsCopied,
                rowCount,
                renderer,
            );
            progress.rowsCopied += rowCount;
            this._enteringRowsRemaining -= rowCount;
            enteringRowsCopied += rowCount;
            rowsLeft -= rowCount;
            bytesLeft -= uploaded.bytes;
            uploadsLeft -= uploaded.rectCount;
            upload = combineUploadSummaries(upload, uploaded);
            if (progress.rowsCopied >= patch.tileStride) {
                this._completedPatches.push(patch);
                this._readyIndex += 1;
                enteringChunksCompleted += 1;
            }
        }

        this._retainedCopyBytes += retainedCopy.bytes;
        this._retainedCopyRects += retainedCopy.rectCount;
        this._retainedCopyMs += retainedCopy.submitMs;
        this._retainedCopyFullAtlas = this._retainedCopyFullAtlas || retainedCopy.fullAtlasRegion;
        this._uploadBytes += upload.bytes;
        this._uploadRects += upload.rectCount;
        this._uploadMs += upload.submitMs;
        this._uploadFullAtlas = this._uploadFullAtlas || upload.fullAtlasRegion;
        const work = combineUploadSummaries(retainedCopy, upload);
        return {
            rowsCopied: retainedRowsCopied + enteringRowsCopied,
            retainedRowsCopied,
            enteringRowsCopied,
            retainedChunksCompleted,
            chunksCompleted: enteringChunksCompleted,
            retainedChunksRemaining: this.retainedChunks - this._retainedIndex,
            chunksRemaining: this.enteringChunks - this._completedPatches.length,
            patchesMissing: this.enteringChunks - this._acceptedPatches,
            minimumUploadBytes: this.minimumUploadBytes,
            readyToCommit: this.readyToCommit,
            retainedCopy,
            upload,
            work,
        };
    }

    commit() {
        this._assertOpen();
        if (!this.readyToCommit) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] Overlap transaction is not GPU-complete");
        }
        this._closed = true;
        const retainedCopy: WorldFieldSurfaceTextureUploadSummary = {
            rectCount: this._retainedCopyRects,
            bytes: this._retainedCopyBytes,
            submitMs: this._retainedCopyMs,
            fullAtlasRegion: this._retainedCopyFullAtlas,
        };
        const upload: WorldFieldSurfaceTextureUploadSummary = {
            rectCount: this._uploadRects,
            bytes: this._uploadBytes,
            submitMs: this._uploadMs,
            fullAtlasRegion: this._uploadFullAtlas,
        };
        return this._callbacks.commit(this._completedPatches, retainedCopy, upload);
    }

    cancel() {
        if (this._closed) return false;
        this._closed = true;
        this._callbacks.cancel();
        return true;
    }

    private _assertOpen() {
        if (this._closed) throw new Error("[WorldFieldSurfaceTextureAtlas] Overlap transaction is closed");
    }
}


/**
 * CPU/GPU tiled ring. Retained chunk не меняет физический tile:
 * `(chunkX mod (N+1), chunkZ mod (N+1))` стабилен. Дополнительные row/column
 * дают неактивные tiles для bounded upload до атомарного metadata-switch.
 * Каждый tile хранит полную `(R+1)^2` сетку, сохраняя far boundary/seams.
 */
export class WorldFieldSurfaceTextureAtlas {
    readonly dataKey: string;
    readonly windowSize: number;
    /** `N+1` leaves one inactive physical row/column for atomic relocation. */
    readonly slotCount: number;
    readonly chunkResolution: number;
    readonly coreResolution: number;
    readonly tileStride: number;
    readonly atlasWidth: number;
    readonly chunkSize: number;
    readonly worldSize: number;
    readonly logicalTexturePx: number;
    readonly atlasTexturePx: number;
    readonly safeAmplitude: number;
    readonly encodingKey: string;
    readonly texture: DataTexture;

    readonly uploadStats: WorldFieldSurfaceTextureUploadStats;

    private _centerChunkX: number;
    private _centerChunkZ: number;
    private _layoutRevision = 0;
    private _encodedData: Uint8Array | null;
    private _gpuAllocated = false;
    private _published = false;
    private _disposed = false;
    private _activeRelocationToken: symbol | null = null;
    private _activeOverlapDestination: WorldFieldSurfaceTextureAtlas | null = null;
    private readonly _dirtyRects: WorldFieldSurfaceTextureDirtyRect[] = [];
    private readonly _chunkMeta = new Map<string, ChunkMeta>();
    private readonly _chunkLocalHeights = new Map<string, Float32Array>();
    private readonly _minExtrema = new IndexedChunkMetaHeap(meta => meta.localMinHeight, true);
    private readonly _maxExtrema = new IndexedChunkMetaHeap(meta => meta.localMaxHeight, false);
    private readonly _activeCommitKeys = new Set<string>();
    private readonly _uploadBox = new Box2();
    private readonly _uploadPosition = new Vector2();
    private readonly _stats: MutableUploadStats = {
        allocations: 0,
        partialUploadCalls: 0,
        partialUploadBytes: 0,
        fullAtlasRegionUploads: 0,
        lastRectCount: 0,
        lastBytes: 0,
        lastSubmitMs: 0,
        maxSubmitMs: 0,
    };
    constructor(config: WorldFieldSurfaceTextureAtlasConfig) {
        this.dataKey = String(config.dataKey ?? "");
        if (!this.dataKey) throw new Error("[WorldFieldSurfaceTextureAtlas] dataKey is required");
        this.windowSize = finiteInteger(config.windowSize, "windowSize", 1);
        this.chunkResolution = finiteInteger(config.chunkResolution, "chunkResolution", 1);
        this.chunkSize = finitePositive(config.chunkSize, "chunkSize");
        this._centerChunkX = finiteInteger(config.centerChunkX, "centerChunkX");
        this._centerChunkZ = finiteInteger(config.centerChunkZ, "centerChunkZ");
        this.safeAmplitude = Math.max(0.00001, Math.abs(Number(config.amplitude) || 0));
        this.slotCount = this.windowSize + 1;
        this.tileStride = this.chunkResolution + 1;
        this.coreResolution = this.windowSize * this.chunkResolution;
        this.atlasWidth = this.slotCount * this.tileStride;
        this.worldSize = this.windowSize * this.chunkSize;
        this.logicalTexturePx = 1 / this.coreResolution;
        this.atlasTexturePx = 1 / this.atlasWidth;
        this.encodingKey = [
            this.dataKey,
            `n=${this.windowSize}`,
            `r=${this.chunkResolution}`,
            `a=${this.safeAmplitude}`,
        ].join("|");

        const texelCount = this.atlasWidth * this.atlasWidth;
        this._encodedData = new Uint8Array(texelCount * 4);
        this.texture = new DataTexture(
            this._encodedData,
            this.atlasWidth,
            this.atlasWidth,
            RGBAFormat,
            UnsignedByteType,
        );
        this.texture.wrapS = ClampToEdgeWrapping;
        this.texture.wrapT = ClampToEdgeWrapping;
        this.texture.magFilter = LinearFilter;
        this.texture.minFilter = LinearFilter;
        this.texture.flipY = false;
        this.texture.generateMipmaps = false;
        this.uploadStats = this._stats;
    }

    get centerChunkX() { return this._centerChunkX; }
    get centerChunkZ() { return this._centerChunkZ; }
    get minChunkX() { return this._centerChunkX - Math.floor(this.windowSize * 0.5); }
    get minChunkZ() { return this._centerChunkZ - Math.floor(this.windowSize * 0.5); }
    get maxChunkX() { return this.minChunkX + this.windowSize - 1; }
    get maxChunkZ() { return this.minChunkZ + this.windowSize - 1; }
    get ringOriginSlotX() { return positiveModulo(this.minChunkX, this.slotCount); }
    get ringOriginSlotZ() { return positiveModulo(this.minChunkZ, this.slotCount); }
    get layoutRevision() { return this._layoutRevision; }
    get expectedChunkCount() { return this.windowSize * this.windowSize; }
    get completeChunkCount() { return this._chunkMeta.size; }
    get isComplete() { return this._chunkMeta.size === this.expectedChunkCount; }
    get gpuAllocated() { return this._gpuAllocated; }
    get dirtyRectCount() { return this._dirtyRects.length; }
    get disposed() { return this._disposed; }
    get published() { return this._published; }
    get readyForHandoff() {
        return this.isComplete
            && this._gpuAllocated
            && this._dirtyRects.length === 0
            && this._activeCommitKeys.size === 0
            && this._activeRelocationToken === null
            && !this._disposed;
    }
    get encodedData() { return this._requireEncodedData(); }
    get localMinHeight() { return this._minExtrema.peek()?.localMinHeight ?? 0; }
    get localMaxHeight() { return this._maxExtrema.peek()?.localMaxHeight ?? 0; }

    getCanonicalSlot(chunkX: number, chunkZ: number) {
        return {
            x: positiveModulo(chunkX, this.slotCount),
            z: positiveModulo(chunkZ, this.slotCount),
        };
    }

    getChunkTileRect(chunkX: number, chunkZ: number): WorldFieldSurfaceTextureDirtyRect {
        const slot = this.getCanonicalSlot(chunkX, chunkZ);
        return {
            x: slot.x * this.tileStride,
            y: slot.z * this.tileStride,
            width: this.tileStride,
            height: this.tileStride,
        };
    }

    getChunkLocalHeights(chunkX: number, chunkZ: number) {
        this._assertAlive();
        return this._chunkLocalHeights.get(chunkKey(chunkX, chunkZ)) ?? null;
    }

    logicalGridToPhysicalTexel(
        logicalGridX: number,
        logicalGridZ: number,
        out: WorldFieldSurfaceTexturePhysicalTexel = {
            chunkX: 0,
            chunkZ: 0,
            slotX: 0,
            slotZ: 0,
            localX: 0,
            localZ: 0,
            physicalX: 0,
            physicalZ: 0,
        },
    ) {
        this._assertAlive();
        const x = this._resolveLogicalAxis(logicalGridX, this.minChunkX);
        const z = this._resolveLogicalAxis(logicalGridZ, this.minChunkZ);
        out.chunkX = x.chunk;
        out.chunkZ = z.chunk;
        out.slotX = x.slot;
        out.slotZ = z.slot;
        out.localX = x.local;
        out.localZ = z.local;
        out.physicalX = x.slot * this.tileStride + x.local;
        out.physicalZ = z.slot * this.tileStride + z.local;
        return out;
    }

    sampleLocalHeightBilinear(logicalGridX: number, logicalGridZ: number) {
        this._assertAlive();
        if (!this.isComplete) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] Cannot sample incomplete atlas");
        }
        const x = this._resolveLogicalAxis(logicalGridX, this.minChunkX);
        const z = this._resolveLogicalAxis(logicalGridZ, this.minChunkZ);
        const x0 = Math.max(0, Math.min(this.chunkResolution, Math.floor(x.local)));
        const z0 = Math.max(0, Math.min(this.chunkResolution, Math.floor(z.local)));
        const x1 = Math.min(this.chunkResolution, x0 + 1);
        const z1 = Math.min(this.chunkResolution, z0 + 1);
        const tx = Math.max(0, Math.min(1, x.local - x0));
        const tz = Math.max(0, Math.min(1, z.local - z0));
        const data = this._chunkLocalHeights.get(chunkKey(x.chunk, z.chunk));
        if (!data) {
            throw new Error(`[WorldFieldSurfaceTextureAtlas] Missing local heights for ${x.chunk}:${z.chunk}`);
        }
        const h00 = data[z0 * this.tileStride + x0];
        const h10 = data[z0 * this.tileStride + x1];
        const h01 = data[z1 * this.tileStride + x0];
        const h11 = data[z1 * this.tileStride + x1];
        const hx0 = h00 + (h10 - h00) * tx;
        const hx1 = h01 + (h11 - h01) * tx;
        return hx0 + (hx1 - hx0) * tz;
    }

    createPatchBuilder(input: WorldFieldSurfaceTextureChunkInput) {
        this._assertAlive();
        return new WorldFieldSurfaceTextureChunkPatchBuilder(input, {
            dataKey: this.dataKey,
            encodingKey: this.encodingKey,
            chunkResolution: this.chunkResolution,
            safeAmplitude: this.safeAmplitude,
        });
    }

    beginPatchCommit(patch: WorldFieldSurfaceTextureChunkPatch) {
        this._assertAlive();
        if (this._published) {
            throw new Error(
                "[WorldFieldSurfaceTextureAtlas] Published atlas accepts changes only through relocate()",
            );
        }
        this._validatePatch(patch);
        if (!this._containsChunk(patch.chunkX, patch.chunkZ)) {
            throw new Error(
                `[WorldFieldSurfaceTextureAtlas] Chunk ${patch.chunkX}:${patch.chunkZ}`
                + " is outside current atlas layout",
            );
        }
        const key = chunkKey(patch.chunkX, patch.chunkZ);
        if (this._activeCommitKeys.has(key)) {
            throw new Error(`[WorldFieldSurfaceTextureAtlas] Chunk commit already active: ${key}`);
        }
        this._activeCommitKeys.add(key);
        return new WorldFieldSurfaceTexturePatchCommit(patch, {
            copyRows: (startRow, rowCount) => this._copyPatchRows(patch, startRow, rowCount),
            complete: () => {
                this._activeCommitKeys.delete(key);
                this._registerPatchMeta(patch);
            },
            cancel: () => {
                this._activeCommitKeys.delete(key);
            },
        });
    }

    commitPatch(patch: WorldFieldSurfaceTextureChunkPatch) {
        const commit = this.beginPatchCommit(patch);
        commit.finish();
        return commit;
    }

    allocateGpu(renderer: WorldFieldSurfaceTextureUploadRenderer) {
        this._assertAlive();
        if (this._gpuAllocated) return false;
        // Three r169 выделяет texStorage2D, но не вызывает полноразмерный
        // texSubImage2D, пока Source.dataReady=false.
        this.texture.source.dataReady = false;
        this.texture.needsUpdate = true;
        try {
            renderer.initTexture(this.texture);
            this._gpuAllocated = true;
            this._stats.allocations += 1;
        } finally {
            this.texture.source.dataReady = true;
        }
        return true;
    }

    peekDirtyRects() {
        return mergeWorldFieldSurfaceTextureDirtyRects(this._dirtyRects);
    }

    flushDirty(renderer: WorldFieldSurfaceTextureUploadRenderer): WorldFieldSurfaceTextureUploadSummary {
        this._assertAlive();
        if (!this._gpuAllocated) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] GPU texture must be allocated before partial upload");
        }
        const rects = this.peekDirtyRects();
        if (rects.length === 0) {
            this._recordUploadSummary(EMPTY_UPLOAD_SUMMARY);
            return EMPTY_UPLOAD_SUMMARY;
        }

        let bytes = 0;
        let fullAtlasRegion = false;
        const startedAt = nowMs();
        rects.forEach(rect => {
            this._uploadBox.min.set(rect.x, rect.y);
            this._uploadBox.max.set(rect.x + rect.width, rect.y + rect.height);
            this._uploadPosition.set(rect.x, rect.y);
            renderer.copyTextureToTexture(
                this.texture,
                this.texture,
                this._uploadBox,
                this._uploadPosition,
                0,
            );
            const rectBytes = rect.width * rect.height * 4;
            bytes += rectBytes;
            fullAtlasRegion = fullAtlasRegion
                || (rect.x === 0
                    && rect.y === 0
                    && rect.width === this.atlasWidth
                    && rect.height === this.atlasWidth);
        });
        const summary: WorldFieldSurfaceTextureUploadSummary = {
            rectCount: rects.length,
            bytes,
            submitMs: Math.max(0, nowMs() - startedAt),
            fullAtlasRegion,
        };
        this._dirtyRects.length = 0;
        this._recordUploadSummary(summary);
        return summary;
    }

    beginOverlapTransition(
        centerChunkX: number,
        centerChunkZ: number,
        renderer: WorldFieldSurfaceTextureUploadRenderer,
    ): WorldFieldSurfaceTextureOverlapTransaction {
        this._assertAlive();
        if (!this.readyForHandoff) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] Overlap transition requires a complete clean GPU atlas");
        }
        if (this._activeRelocationToken) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] Another relocation transaction is active");
        }
        const nextCenterX = finiteInteger(centerChunkX, "overlap centerChunkX");
        const nextCenterZ = finiteInteger(centerChunkZ, "overlap centerChunkZ");
        const deltaX = nextCenterX - this._centerChunkX;
        const deltaZ = nextCenterZ - this._centerChunkZ;
        if (deltaX === 0 && deltaZ === 0) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] Overlap target equals current center");
        }
        if (Math.abs(deltaX) >= this.windowSize || Math.abs(deltaZ) >= this.windowSize) {
            throw new Error(
                "[WorldFieldSurfaceTextureAtlas] Target has no overlapping chunks; use a separate staging atlas",
            );
        }

        const radius = Math.floor(this.windowSize * 0.5);
        const oldMinX = this._centerChunkX - radius;
        const oldMinZ = this._centerChunkZ - radius;
        const oldMaxX = oldMinX + this.windowSize - 1;
        const oldMaxZ = oldMinZ + this.windowSize - 1;
        const nextMinX = nextCenterX - radius;
        const nextMinZ = nextCenterZ - radius;
        const nextMaxX = nextMinX + this.windowSize - 1;
        const nextMaxZ = nextMinZ + this.windowSize - 1;
        const retainedMinX = Math.max(oldMinX, nextMinX);
        const retainedMinZ = Math.max(oldMinZ, nextMinZ);
        const retainedMaxX = Math.min(oldMaxX, nextMaxX);
        const retainedMaxZ = Math.min(oldMaxZ, nextMaxZ);
        const retainedWidth = retainedMaxX - retainedMinX + 1;
        const retainedHeight = retainedMaxZ - retainedMinZ + 1;
        const retainedChunks = retainedWidth * retainedHeight;
        const enteringCoordinates: Array<{ chunkX: number; chunkZ: number }> = [];

        // Enumerate only final entering strips. The much larger retained
        // rectangle is traversed lazily by the bounded transaction step.
        for (let chunkZ = nextMinZ; chunkZ <= nextMaxZ; chunkZ += 1) {
            if (chunkZ < retainedMinZ || chunkZ > retainedMaxZ) {
                for (let chunkX = nextMinX; chunkX <= nextMaxX; chunkX += 1) {
                    enteringCoordinates.push({ chunkX, chunkZ });
                }
                continue;
            }
            for (let chunkX = nextMinX; chunkX < retainedMinX; chunkX += 1) {
                enteringCoordinates.push({ chunkX, chunkZ });
            }
            for (let chunkX = retainedMaxX + 1; chunkX <= nextMaxX; chunkX += 1) {
                enteringCoordinates.push({ chunkX, chunkZ });
            }
        }
        const expectedEntering = this.expectedChunkCount - retainedChunks;
        if (retainedChunks <= 0 || enteringCoordinates.length !== expectedEntering) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] Invalid overlap transition topology");
        }

        const destination = new WorldFieldSurfaceTextureAtlas({
            dataKey: this.dataKey,
            centerChunkX: nextCenterX,
            centerChunkZ: nextCenterZ,
            windowSize: this.windowSize,
            chunkResolution: this.chunkResolution,
            chunkSize: this.chunkSize,
            amplitude: this.safeAmplitude,
        });
        destination.allocateGpu(renderer);
        const token = Symbol("WorldFieldSurfaceTextureOverlap");
        this._activeRelocationToken = token;
        this._activeOverlapDestination = destination;

        return new WorldFieldSurfaceTextureOverlapTransaction({
            atlas: destination,
            centerChunkX: nextCenterX,
            centerChunkZ: nextCenterZ,
            tileStride: this.tileStride,
            enteringCoordinates,
            retainedMinX,
            retainedMinZ,
            retainedWidth,
            retainedHeight,
        }, {
            validatePatch: patch => {
                this._assertRelocationToken(token);
                destination._validatePatch(patch);
            },
            copyRetainedRows: (chunkX, chunkZ, startRow, rowCount, uploadRenderer) => {
                this._assertRelocationToken(token);
                return destination._copyRetainedRowsFrom(
                    this,
                    chunkX,
                    chunkZ,
                    startRow,
                    rowCount,
                    uploadRenderer,
                );
            },
            completeRetainedChunk: (chunkX, chunkZ) => {
                this._assertRelocationToken(token);
                destination._registerRetainedChunkFrom(this, chunkX, chunkZ);
            },
            copyEnteringRows: (patch, startRow, rowCount, uploadRenderer) => {
                this._assertRelocationToken(token);
                return destination._copyAndUploadPatchRows(
                    patch,
                    startRow,
                    rowCount,
                    uploadRenderer,
                );
            },
            commit: (patches, retainedCopy, upload) => {
                this._assertRelocationToken(token);
                patches.forEach(patch => destination._registerPatchMeta(patch));
                if (!destination.readyForHandoff) {
                    throw new Error("[WorldFieldSurfaceTextureAtlas] Overlap destination is incomplete");
                }
                this._activeRelocationToken = null;
                this._activeOverlapDestination = null;
                return {
                    atlas: destination,
                    retainedChunks,
                    enteringChunks: patches.length,
                    leavingChunks: expectedEntering,
                    ringOriginSlotX: destination.ringOriginSlotX,
                    ringOriginSlotZ: destination.ringOriginSlotZ,
                    retainedCopy,
                    upload,
                    work: combineUploadSummaries(retainedCopy, upload),
                };
            },
            cancel: () => {
                if (this._activeRelocationToken === token) {
                    this._activeRelocationToken = null;
                }
                if (this._activeOverlapDestination === destination) {
                    this._activeOverlapDestination = null;
                }
                destination.dispose();
            },
        });
    }

    beginRelocationTransaction(
        centerChunkX: number,
        centerChunkZ: number,
    ): WorldFieldSurfaceTextureRelocationTransaction {
        this._assertAlive();
        if (!this.readyForHandoff) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] Relocation requires a complete clean GPU atlas");
        }
        if (this._activeRelocationToken) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] Another relocation transaction is active");
        }
        const nextCenterX = finiteInteger(centerChunkX, "relocation centerChunkX");
        const nextCenterZ = finiteInteger(centerChunkZ, "relocation centerChunkZ");
        const deltaX = nextCenterX - this._centerChunkX;
        const deltaZ = nextCenterZ - this._centerChunkZ;
        if (deltaX === 0 && deltaZ === 0) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] Relocation target equals current center");
        }
        if (Math.abs(deltaX) > 1 || Math.abs(deltaZ) > 1) {
            throw new Error(
                "[WorldFieldSurfaceTextureAtlas] Relocation beyond one cell requires a separate staging atlas",
            );
        }

        const radius = Math.floor(this.windowSize * 0.5);
        const oldMinX = this._centerChunkX - radius;
        const oldMinZ = this._centerChunkZ - radius;
        const oldMaxX = oldMinX + this.windowSize - 1;
        const oldMaxZ = oldMinZ + this.windowSize - 1;
        const nextMinX = nextCenterX - radius;
        const nextMinZ = nextCenterZ - radius;
        const nextMaxX = nextMinX + this.windowSize - 1;
        const nextMaxZ = nextMinZ + this.windowSize - 1;
        const enteringCoordinates: Array<{ chunkX: number; chunkZ: number }> = [];
        const leavingKeys: string[] = [];
        const pushRow = (
            target: Array<{ chunkX: number; chunkZ: number }> | null,
            keys: string[] | null,
            minX: number,
            maxX: number,
            chunkZ: number,
        ) => {
            for (let chunkX = minX; chunkX <= maxX; chunkX += 1) {
                if (target) target.push({ chunkX, chunkZ });
                if (keys) keys.push(chunkKey(chunkX, chunkZ));
            }
        };
        const pushColumn = (
            target: Array<{ chunkX: number; chunkZ: number }> | null,
            keys: string[] | null,
            chunkX: number,
            minZ: number,
            maxZ: number,
        ) => {
            for (let chunkZ = minZ; chunkZ <= maxZ; chunkZ += 1) {
                if (target) target.push({ chunkX, chunkZ });
                if (keys) keys.push(chunkKey(chunkX, chunkZ));
            }
        };

        // A one-cell move changes only one row/column (or their diagonal union).
        // Enumerating the complete N² window here used to create a 2–6 ms spike
        // at N=97. The analytical shell is O(N), deterministic and matches the
        // previous row-major entering order.
        if (deltaZ < 0) {
            pushRow(enteringCoordinates, null, nextMinX, nextMaxX, nextMinZ);
            pushRow(null, leavingKeys, oldMinX, oldMaxX, oldMaxZ);
        }
        if (deltaX !== 0) {
            const enteringX = deltaX > 0 ? nextMaxX : nextMinX;
            const leavingX = deltaX > 0 ? oldMinX : oldMaxX;
            const enteringMinZ = deltaZ < 0 ? nextMinZ + 1 : nextMinZ;
            const enteringMaxZ = deltaZ > 0 ? nextMaxZ - 1 : nextMaxZ;
            const leavingMinZ = deltaZ > 0 ? oldMinZ + 1 : oldMinZ;
            const leavingMaxZ = deltaZ < 0 ? oldMaxZ - 1 : oldMaxZ;
            pushColumn(enteringCoordinates, null, enteringX, enteringMinZ, enteringMaxZ);
            pushColumn(null, leavingKeys, leavingX, leavingMinZ, leavingMaxZ);
        }
        if (deltaZ > 0) {
            pushRow(enteringCoordinates, null, nextMinX, nextMaxX, nextMaxZ);
            pushRow(null, leavingKeys, oldMinX, oldMaxX, oldMinZ);
        }
        const expectedShellSize = this.windowSize * (Math.abs(deltaX) + Math.abs(deltaZ))
            - Math.abs(deltaX * deltaZ);
        if (enteringCoordinates.length !== expectedShellSize
            || leavingKeys.length !== expectedShellSize
            || leavingKeys.some(key => !this._chunkMeta.has(key))) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] Invalid one-cell relocation topology");
        }

        const token = Symbol("WorldFieldSurfaceTextureRelocation");
        this._activeRelocationToken = token;
        const retainedChunks = this.expectedChunkCount - enteringCoordinates.length;
        return new WorldFieldSurfaceTextureRelocationTransaction({
            centerChunkX: nextCenterX,
            centerChunkZ: nextCenterZ,
            tileStride: this.tileStride,
            coordinates: enteringCoordinates,
        }, {
            validatePatch: patch => {
                this._assertRelocationToken(token);
                this._validatePatch(patch);
            },
            copyAndUploadRows: (patch, startRow, rowCount, renderer) => {
                this._assertRelocationToken(token);
                return this._copyAndUploadPatchRows(patch, startRow, rowCount, renderer);
            },
            commit: (patches, upload) => {
                this._assertRelocationToken(token);
                leavingKeys.forEach(key => this._removeChunkMeta(key));
                patches.forEach(patch => this._registerPatchMeta(patch));
                this._centerChunkX = nextCenterX;
                this._centerChunkZ = nextCenterZ;
                this._layoutRevision += 1;
                this._activeRelocationToken = null;
                return {
                    retainedChunks,
                    enteringChunks: patches.length,
                    leavingChunks: leavingKeys.length,
                    ringOriginSlotX: this.ringOriginSlotX,
                    ringOriginSlotZ: this.ringOriginSlotZ,
                    upload,
                };
            },
            cancel: () => {
                this._assertRelocationToken(token);
                this._activeRelocationToken = null;
            },
        });
    }

    /**
     * @deprecated Только compatibility helper для тестов/миграции. Frame owner
     * обязан использовать beginRelocationTransaction()+bounded step()+commit().
     */
    relocate(
        centerChunkX: number,
        centerChunkZ: number,
        enteringPatches: readonly WorldFieldSurfaceTextureChunkPatch[],
        renderer: WorldFieldSurfaceTextureUploadRenderer,
    ): WorldFieldSurfaceTextureRelocationResult {
        const transaction = this.beginRelocationTransaction(centerChunkX, centerChunkZ);
        enteringPatches.forEach(patch => transaction.addPatch(patch));
        transaction.step(renderer, {
            maxRows: Math.max(1, enteringPatches.length * this.tileStride),
            maxUploadBytes: Number.MAX_SAFE_INTEGER,
            maxUploads: Math.max(1, enteringPatches.length),
        });
        return transaction.commit();
    }

    createPublishedSnapshot(publicationRevision: number): WorldFieldSurfaceTexturePublishedSnapshot {
        this._assertAlive();
        if (!this.readyForHandoff) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] Atlas is not complete and GPU-clean");
        }
        return Object.freeze({
            atlas: this,
            texture: this.texture,
            publicationRevision: finiteInteger(publicationRevision, "publicationRevision", 0),
            atlasRevision: this._layoutRevision,
            dataKey: this.dataKey,
            centerChunkX: this.centerChunkX,
            centerChunkZ: this.centerChunkZ,
            minChunkX: this.minChunkX,
            minChunkZ: this.minChunkZ,
            windowSize: this.windowSize,
            slotCount: this.slotCount,
            chunkResolution: this.chunkResolution,
            coreResolution: this.coreResolution,
            tileStride: this.tileStride,
            atlasWidth: this.atlasWidth,
            chunkSize: this.chunkSize,
            worldSize: this.worldSize,
            logicalTexturePx: this.logicalTexturePx,
            atlasTexturePx: this.atlasTexturePx,
            ringOriginSlotX: this.ringOriginSlotX,
            ringOriginSlotZ: this.ringOriginSlotZ,
            localMinHeight: this.localMinHeight,
            localMaxHeight: this.localMaxHeight,
        });
    }

    dispose() {
        if (this._disposed) return;
        if (this._published) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] Clear publication before disposing atlas");
        }
        const overlapDestination = this._activeOverlapDestination;
        this._activeOverlapDestination = null;
        this._activeRelocationToken = null;
        overlapDestination?.dispose();
        this._disposed = true;
        this.texture.dispose();
        this.texture.image.data = new Uint8Array(0);
        this._encodedData = null;
        this._dirtyRects.length = 0;
        this._chunkMeta.clear();
        this._chunkLocalHeights.clear();
        this._minExtrema.clear();
        this._maxExtrema.clear();
        this._activeCommitKeys.clear();
    }

    private _resolveLogicalAxis(logicalGrid: number, minChunk: number) {
        const clamped = Math.max(0, Math.min(this.coreResolution, Number(logicalGrid) || 0));
        const chunkOffset = Math.min(
            this.windowSize - 1,
            Math.floor(clamped / this.chunkResolution),
        );
        const local = clamped - chunkOffset * this.chunkResolution;
        const chunk = minChunk + chunkOffset;
        return {
            chunk,
            slot: positiveModulo(chunk, this.slotCount),
            local,
        };
    }

    private _containsChunk(chunkX: number, chunkZ: number) {
        return chunkX >= this.minChunkX
            && chunkX <= this.maxChunkX
            && chunkZ >= this.minChunkZ
            && chunkZ <= this.maxChunkZ;
    }

    private _enumerateLayoutKeys(minChunkX = this.minChunkX, minChunkZ = this.minChunkZ) {
        const keys = new Set<string>();
        for (let z = 0; z < this.windowSize; z++) {
            for (let x = 0; x < this.windowSize; x++) {
                keys.add(chunkKey(minChunkX + x, minChunkZ + z));
            }
        }
        return keys;
    }

    private _validatePatch(patch: WorldFieldSurfaceTextureChunkPatch) {
        if (patch.dataKey !== this.dataKey || patch.encodingKey !== this.encodingKey) {
            throw new Error(
                `[WorldFieldSurfaceTextureAtlas] Stale/incompatible patch ${patch.chunkX}:${patch.chunkZ}`,
            );
        }
        if (patch.resolution !== this.chunkResolution || patch.tileStride !== this.tileStride) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] Patch texture shape mismatch");
        }
        const texelCount = this.tileStride * this.tileStride;
        if (
            patch.localHeights.length !== texelCount
            || patch.encodedRows.length !== this.tileStride
            || patch.encodedRows.some(row => row.length !== this.tileStride * 4)
        ) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] Patch data length mismatch");
        }
    }

    private _copyPatchRows(
        patch: WorldFieldSurfaceTextureChunkPatch,
        startRow: number,
        rowCount: number,
        markDirty = true,
    ) {
        this._assertAlive();
        this._validatePatch(patch);
        const safeStart = Math.max(0, finiteInteger(startRow, "patch start row", 0));
        const safeCount = Math.max(0, finiteInteger(rowCount, "patch row count", 0));
        const endRow = Math.min(this.tileStride, safeStart + safeCount);
        if (endRow <= safeStart) return;
        const slot = this.getCanonicalSlot(patch.chunkX, patch.chunkZ);
        const tileX = slot.x * this.tileStride;
        const tileZ = slot.z * this.tileStride;
        const rgba = this._requireEncodedData();

        for (let row = safeStart; row < endRow; row++) {
            const dstTexelOffset = (tileZ + row) * this.atlasWidth + tileX;
            rgba.set(
                patch.encodedRows[row],
                dstTexelOffset * 4,
            );
        }
        if (markDirty) {
            this._dirtyRects.push({
                x: tileX,
                y: tileZ + safeStart,
                width: this.tileStride,
                height: endRow - safeStart,
            });
        }
    }

    private _copyAndUploadPatchRows(
        patch: WorldFieldSurfaceTextureChunkPatch,
        startRow: number,
        rowCount: number,
        renderer: WorldFieldSurfaceTextureUploadRenderer,
    ) {
        if (!this._gpuAllocated) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] GPU texture must be allocated before relocation");
        }
        const safeStart = Math.max(0, finiteInteger(startRow, "relocation start row", 0));
        const safeCount = Math.min(
            this.tileStride - safeStart,
            Math.max(0, finiteInteger(rowCount, "relocation row count", 0)),
        );
        if (safeCount <= 0) return EMPTY_UPLOAD_SUMMARY;
        this._copyPatchRows(patch, safeStart, safeCount, false);
        const tile = this.getChunkTileRect(patch.chunkX, patch.chunkZ);
        const rect = {
            x: tile.x,
            y: tile.y + safeStart,
            width: tile.width,
            height: safeCount,
        };
        this._uploadBox.min.set(rect.x, rect.y);
        this._uploadBox.max.set(rect.x + rect.width, rect.y + rect.height);
        this._uploadPosition.set(rect.x, rect.y);
        const startedAt = nowMs();
        renderer.copyTextureToTexture(
            this.texture,
            this.texture,
            this._uploadBox,
            this._uploadPosition,
            0,
        );
        const summary: WorldFieldSurfaceTextureUploadSummary = {
            rectCount: 1,
            bytes: rect.width * rect.height * 4,
            submitMs: Math.max(0, nowMs() - startedAt),
            fullAtlasRegion: rect.x === 0
                && rect.y === 0
                && rect.width === this.atlasWidth
                && rect.height === this.atlasWidth,
        };
        this._recordUploadSummary(summary);
        return summary;
    }

    private _copyRetainedRowsFrom(
        source: WorldFieldSurfaceTextureAtlas,
        chunkX: number,
        chunkZ: number,
        startRow: number,
        rowCount: number,
        renderer: WorldFieldSurfaceTextureUploadRenderer,
    ) {
        this._assertAlive();
        source._assertAlive();
        if (!this._gpuAllocated || !source._gpuAllocated) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] GPU textures must be allocated before overlap copy");
        }
        if (
            this.dataKey !== source.dataKey
            || this.encodingKey !== source.encodingKey
            || this.atlasWidth !== source.atlasWidth
        ) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] Overlap source texture shape mismatch");
        }
        const key = chunkKey(chunkX, chunkZ);
        if (!source._chunkMeta.has(key) || !source._chunkLocalHeights.has(key)) {
            throw new Error(`[WorldFieldSurfaceTextureAtlas] Missing retained source chunk ${key}`);
        }
        if (!source._containsChunk(chunkX, chunkZ) || !this._containsChunk(chunkX, chunkZ)) {
            throw new Error(`[WorldFieldSurfaceTextureAtlas] Retained chunk is outside overlap: ${key}`);
        }
        const safeStart = Math.max(0, finiteInteger(startRow, "overlap retained start row", 0));
        const safeCount = Math.min(
            this.tileStride - safeStart,
            Math.max(0, finiteInteger(rowCount, "overlap retained row count", 0)),
        );
        if (safeCount <= 0) return EMPTY_UPLOAD_SUMMARY;
        const sourceTile = source.getChunkTileRect(chunkX, chunkZ);
        const destinationTile = this.getChunkTileRect(chunkX, chunkZ);
        if (sourceTile.x !== destinationTile.x || sourceTile.y !== destinationTile.y) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] Canonical retained slot changed across overlap");
        }
        const sourceBytes = source._requireEncodedData();
        const destinationBytes = this._requireEncodedData();
        for (let row = safeStart; row < safeStart + safeCount; row += 1) {
            const texelOffset = (sourceTile.y + row) * this.atlasWidth + sourceTile.x;
            const byteOffset = texelOffset * 4;
            destinationBytes.set(
                sourceBytes.subarray(byteOffset, byteOffset + this.tileStride * 4),
                byteOffset,
            );
        }
        this._uploadBox.min.set(sourceTile.x, sourceTile.y + safeStart);
        this._uploadBox.max.set(
            sourceTile.x + sourceTile.width,
            sourceTile.y + safeStart + safeCount,
        );
        this._uploadPosition.set(destinationTile.x, destinationTile.y + safeStart);
        const startedAt = nowMs();
        renderer.copyTextureToTexture(
            source.texture,
            this.texture,
            this._uploadBox,
            this._uploadPosition,
            0,
        );
        const summary: WorldFieldSurfaceTextureUploadSummary = {
            rectCount: 1,
            bytes: this.tileStride * safeCount * 4,
            submitMs: Math.max(0, nowMs() - startedAt),
            fullAtlasRegion: false,
        };
        this._recordUploadSummary(summary);
        return summary;
    }

    private _registerRetainedChunkFrom(
        source: WorldFieldSurfaceTextureAtlas,
        chunkX: number,
        chunkZ: number,
    ) {
        const key = chunkKey(chunkX, chunkZ);
        const meta = source._chunkMeta.get(key);
        const localHeights = source._chunkLocalHeights.get(key);
        if (!meta || !localHeights) {
            throw new Error(`[WorldFieldSurfaceTextureAtlas] Missing retained metadata ${key}`);
        }
        this._chunkMeta.set(key, meta);
        this._chunkLocalHeights.set(key, localHeights);
        this._minExtrema.upsert(meta);
        this._maxExtrema.upsert(meta);
    }

    private _registerPatchMeta(patch: WorldFieldSurfaceTextureChunkPatch) {
        const meta = this._metaFromPatch(patch);
        this._chunkMeta.set(meta.key, meta);
        this._chunkLocalHeights.set(meta.key, patch.localHeights);
        this._minExtrema.upsert(meta);
        this._maxExtrema.upsert(meta);
    }

    private _removeChunkMeta(key: string) {
        const removed = this._chunkMeta.delete(key);
        if (!removed) return false;
        this._chunkLocalHeights.delete(key);
        this._minExtrema.remove(key);
        this._maxExtrema.remove(key);
        return true;
    }

    private _metaFromPatch(patch: WorldFieldSurfaceTextureChunkPatch): ChunkMeta {
        return {
            key: chunkKey(patch.chunkX, patch.chunkZ),
            chunkX: patch.chunkX,
            chunkZ: patch.chunkZ,
            localMinHeight: patch.localMinHeight,
            localMaxHeight: patch.localMaxHeight,
            revision: patch.revision,
        };
    }

    private _recordUploadSummary(summary: WorldFieldSurfaceTextureUploadSummary) {
        this._stats.lastRectCount = summary.rectCount;
        this._stats.lastBytes = summary.bytes;
        this._stats.lastSubmitMs = summary.submitMs;
        this._stats.maxSubmitMs = Math.max(this._stats.maxSubmitMs, summary.submitMs);
        this._stats.partialUploadCalls += summary.rectCount;
        this._stats.partialUploadBytes += summary.bytes;
        if (summary.fullAtlasRegion) this._stats.fullAtlasRegionUploads += 1;
    }

    private _requireEncodedData() {
        this._assertAlive();
        return this._encodedData!;
    }

    private _assertAlive() {
        if (this._disposed) throw new Error("[WorldFieldSurfaceTextureAtlas] Atlas is disposed");
    }

    private _assertRelocationToken(token: symbol) {
        this._assertAlive();
        if (this._activeRelocationToken !== token) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] Relocation transaction is stale");
        }
    }

    /** @internal Только WorldFieldSurfaceTexturePublication меняет этот флаг. */
    _setPublishedFromOwner(published: boolean) {
        this._assertAlive();
        this._published = published;
    }
}


/** Один pointer-swap; старый atlas не dispose-ится автоматически. */
export class WorldFieldSurfaceTexturePublication {
    private _current: WorldFieldSurfaceTexturePublishedSnapshot | null = null;
    private _revision = 0;

    get current() { return this._current; }
    get revision() { return this._revision; }

    handoffCompleted(atlas: WorldFieldSurfaceTextureAtlas) {
        if (!atlas.readyForHandoff) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] Cannot publish incomplete or dirty staging atlas");
        }
        const previous = this._current;
        this._revision += 1;
        if (previous && previous.atlas !== atlas) {
            previous.atlas._setPublishedFromOwner(false);
        }
        atlas._setPublishedFromOwner(true);
        const current = atlas.createPublishedSnapshot(this._revision);
        this._current = current;
        return { previous, current };
    }

    clear() {
        const previous = this._current;
        previous?.atlas._setPublishedFromOwner(false);
        this._current = null;
        this._revision += 1;
        return previous;
    }
}
