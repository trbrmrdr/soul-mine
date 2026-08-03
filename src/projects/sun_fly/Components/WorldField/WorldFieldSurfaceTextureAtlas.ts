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
    encodedRgba: Uint8Array;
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
    private readonly _localHeights: Float32Array;
    private readonly _encodedRgba: Uint8Array;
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
        this._localHeights = new Float32Array(expectedLength);
        this._encodedRgba = new Uint8Array(expectedLength * 4);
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
                const rgbaOffset = index * 4;
                this._localHeights[index] = localHeight;
                this._encodedRgba[rgbaOffset] = packed;
                this._encodedRgba[rgbaOffset + 1] = packed;
                this._encodedRgba[rgbaOffset + 2] = packed;
                this._encodedRgba[rgbaOffset + 3] = 255;
            }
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
                localHeights: this._localHeights,
                encodedRgba: this._encodedRgba,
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


/**
 * CPU/GPU tiled ring. В отличие от линейного atlas-а retained chunk никогда
 * не меняет физический tile: `(chunkX mod N, chunkZ mod N)` стабилен. Каждый
 * tile хранит полную `(R+1)^2` сетку, поэтому общая far boundary и билинейность
 * на стыке чанков не теряются.
 */
export class WorldFieldSurfaceTextureAtlas {
    readonly dataKey: string;
    readonly windowSize: number;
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
    private _localHeights: Float32Array | null;
    private _gpuAllocated = false;
    private _published = false;
    private _disposed = false;
    private readonly _dirtyRects: WorldFieldSurfaceTextureDirtyRect[] = [];
    private readonly _chunkMeta = new Map<string, ChunkMeta>();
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
    private _minMaxDirty = true;
    private _localMinHeight = 0;
    private _localMaxHeight = 0;

    constructor(config: WorldFieldSurfaceTextureAtlasConfig) {
        this.dataKey = String(config.dataKey ?? "");
        if (!this.dataKey) throw new Error("[WorldFieldSurfaceTextureAtlas] dataKey is required");
        this.windowSize = finiteInteger(config.windowSize, "windowSize", 1);
        this.chunkResolution = finiteInteger(config.chunkResolution, "chunkResolution", 1);
        this.chunkSize = finitePositive(config.chunkSize, "chunkSize");
        this._centerChunkX = finiteInteger(config.centerChunkX, "centerChunkX");
        this._centerChunkZ = finiteInteger(config.centerChunkZ, "centerChunkZ");
        this.safeAmplitude = Math.max(0.00001, Math.abs(Number(config.amplitude) || 0));
        this.tileStride = this.chunkResolution + 1;
        this.coreResolution = this.windowSize * this.chunkResolution;
        this.atlasWidth = this.windowSize * this.tileStride;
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
        this._localHeights = new Float32Array(texelCount);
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
    get ringOriginSlotX() { return positiveModulo(this.minChunkX, this.windowSize); }
    get ringOriginSlotZ() { return positiveModulo(this.minChunkZ, this.windowSize); }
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
            && !this._disposed;
    }
    get encodedData() { return this._requireEncodedData(); }
    get localHeightData() { return this._requireLocalHeightData(); }
    get localMinHeight() { this._resolveLocalMinMax(); return this._localMinHeight; }
    get localMaxHeight() { this._resolveLocalMinMax(); return this._localMaxHeight; }

    getCanonicalSlot(chunkX: number, chunkZ: number) {
        return {
            x: positiveModulo(chunkX, this.windowSize),
            z: positiveModulo(chunkZ, this.windowSize),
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
        const data = this._requireLocalHeightData();
        const x = this._resolveLogicalAxis(logicalGridX, this.minChunkX);
        const z = this._resolveLogicalAxis(logicalGridZ, this.minChunkZ);
        const x0 = Math.max(0, Math.min(this.chunkResolution, Math.floor(x.local)));
        const z0 = Math.max(0, Math.min(this.chunkResolution, Math.floor(z.local)));
        const x1 = Math.min(this.chunkResolution, x0 + 1);
        const z1 = Math.min(this.chunkResolution, z0 + 1);
        const tx = Math.max(0, Math.min(1, x.local - x0));
        const tz = Math.max(0, Math.min(1, z.local - z0));
        const tileX = x.slot * this.tileStride;
        const tileZ = z.slot * this.tileStride;
        const h00 = data[(tileZ + z0) * this.atlasWidth + tileX + x0];
        const h10 = data[(tileZ + z0) * this.atlasWidth + tileX + x1];
        const h01 = data[(tileZ + z1) * this.atlasWidth + tileX + x0];
        const h11 = data[(tileZ + z1) * this.atlasWidth + tileX + x1];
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

    /**
     * Совместимая relocation-транзакция одного dataKey. Detached patches
     * проверяются полностью до первой мутации; затем только entering tiles
     * копируются/загружаются и metadata переключается в той же frame-owner
     * транзакции. Для distant/no-overlap и нового dataKey следует использовать
     * отдельный staging atlas + publication handoff.
     */
    relocate(
        centerChunkX: number,
        centerChunkZ: number,
        enteringPatches: readonly WorldFieldSurfaceTextureChunkPatch[],
        renderer: WorldFieldSurfaceTextureUploadRenderer,
    ): WorldFieldSurfaceTextureRelocationResult {
        this._assertAlive();
        if (!this.readyForHandoff) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] Published relocation requires a complete clean GPU atlas");
        }
        const nextCenterX = finiteInteger(centerChunkX, "relocation centerChunkX");
        const nextCenterZ = finiteInteger(centerChunkZ, "relocation centerChunkZ");
        const nextMinX = nextCenterX - Math.floor(this.windowSize * 0.5);
        const nextMinZ = nextCenterZ - Math.floor(this.windowSize * 0.5);
        const desiredKeys = this._enumerateLayoutKeys(nextMinX, nextMinZ);
        const nextMeta = new Map<string, ChunkMeta>();
        let retainedChunks = 0;
        desiredKeys.forEach(key => {
            const retained = this._chunkMeta.get(key);
            if (!retained) return;
            nextMeta.set(key, retained);
            retainedChunks += 1;
        });

        const patchByKey = new Map<string, WorldFieldSurfaceTextureChunkPatch>();
        enteringPatches.forEach(patch => {
            this._validatePatch(patch);
            const key = chunkKey(patch.chunkX, patch.chunkZ);
            if (!desiredKeys.has(key)) {
                throw new Error(`[WorldFieldSurfaceTextureAtlas] Relocation patch is outside next layout: ${key}`);
            }
            if (nextMeta.has(key)) {
                throw new Error(`[WorldFieldSurfaceTextureAtlas] Relocation patch redundantly replaces retained chunk: ${key}`);
            }
            if (patchByKey.has(key)) {
                throw new Error(`[WorldFieldSurfaceTextureAtlas] Duplicate relocation patch: ${key}`);
            }
            patchByKey.set(key, patch);
        });

        desiredKeys.forEach(key => {
            if (!nextMeta.has(key) && !patchByKey.has(key)) {
                throw new Error(`[WorldFieldSurfaceTextureAtlas] Missing relocation patch: ${key}`);
            }
        });
        if (nextMeta.size + patchByKey.size !== this.expectedChunkCount) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] Relocation does not cover the complete next window");
        }
        if (
            retainedChunks === 0
            && (nextCenterX !== this._centerChunkX || nextCenterZ !== this._centerChunkZ)
        ) {
            throw new Error(
                "[WorldFieldSurfaceTextureAtlas] No-overlap relocation requires a separate staging atlas",
            );
        }

        // До этой точки published CPU/GPU не меняется: request можно отменить.
        patchByKey.forEach(patch => {
            this._copyPatchRows(patch, 0, patch.tileStride);
            nextMeta.set(chunkKey(patch.chunkX, patch.chunkZ), this._metaFromPatch(patch));
        });
        const upload = this.flushDirty(renderer);

        const leavingChunks = this.expectedChunkCount - retainedChunks;
        this._centerChunkX = nextCenterX;
        this._centerChunkZ = nextCenterZ;
        this._chunkMeta.clear();
        nextMeta.forEach((meta, key) => this._chunkMeta.set(key, meta));
        this._layoutRevision += 1;
        this._minMaxDirty = true;
        return {
            retainedChunks,
            enteringChunks: patchByKey.size,
            leavingChunks,
            ringOriginSlotX: this.ringOriginSlotX,
            ringOriginSlotZ: this.ringOriginSlotZ,
            upload,
        };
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
        this._disposed = true;
        this.texture.dispose();
        this.texture.image.data = new Uint8Array(0);
        this._encodedData = null;
        this._localHeights = null;
        this._dirtyRects.length = 0;
        this._chunkMeta.clear();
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
            slot: positiveModulo(chunk, this.windowSize),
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
        if (patch.localHeights.length !== texelCount || patch.encodedRgba.length !== texelCount * 4) {
            throw new Error("[WorldFieldSurfaceTextureAtlas] Patch data length mismatch");
        }
    }

    private _copyPatchRows(
        patch: WorldFieldSurfaceTextureChunkPatch,
        startRow: number,
        rowCount: number,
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
        const heights = this._requireLocalHeightData();
        const rgba = this._requireEncodedData();

        for (let row = safeStart; row < endRow; row++) {
            const srcTexelOffset = row * this.tileStride;
            const dstTexelOffset = (tileZ + row) * this.atlasWidth + tileX;
            heights.set(
                patch.localHeights.subarray(srcTexelOffset, srcTexelOffset + this.tileStride),
                dstTexelOffset,
            );
            rgba.set(
                patch.encodedRgba.subarray(
                    srcTexelOffset * 4,
                    (srcTexelOffset + this.tileStride) * 4,
                ),
                dstTexelOffset * 4,
            );
        }
        this._dirtyRects.push({
            x: tileX,
            y: tileZ + safeStart,
            width: this.tileStride,
            height: endRow - safeStart,
        });
    }

    private _registerPatchMeta(patch: WorldFieldSurfaceTextureChunkPatch) {
        this._chunkMeta.set(chunkKey(patch.chunkX, patch.chunkZ), this._metaFromPatch(patch));
        this._minMaxDirty = true;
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

    private _resolveLocalMinMax() {
        if (!this._minMaxDirty) return;
        let min = Number.POSITIVE_INFINITY;
        let max = Number.NEGATIVE_INFINITY;
        this._chunkMeta.forEach(meta => {
            if (meta.localMinHeight < min) min = meta.localMinHeight;
            if (meta.localMaxHeight > max) max = meta.localMaxHeight;
        });
        this._localMinHeight = Number.isFinite(min) ? min : 0;
        this._localMaxHeight = Number.isFinite(max) ? max : 0;
        this._minMaxDirty = false;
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

    private _requireLocalHeightData() {
        this._assertAlive();
        return this._localHeights!;
    }

    private _assertAlive() {
        if (this._disposed) throw new Error("[WorldFieldSurfaceTextureAtlas] Atlas is disposed");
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
