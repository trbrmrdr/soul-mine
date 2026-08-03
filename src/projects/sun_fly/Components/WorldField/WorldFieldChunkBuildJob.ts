import { prepareHeightSampler, StaticHeightSampler } from "../MorphMesh/heightField";
import type { MorphMeshTerrainHeightConfig } from "../MorphMesh/MorphMeshEnvironmentConfig";
import { WorldFieldChunk } from "./WorldFieldChunk";

export type WorldFieldChunkBuildJobSpec = {
    readonly chunkKey: string;
    readonly cacheKey: string;
    readonly generationFingerprint: string;
    readonly requestRevision: number;
    readonly generationRevision: number;
    readonly chunkRevision: number;
    readonly chunkX: number;
    readonly chunkZ: number;
    readonly size: number;
    readonly resolution: number;
    readonly amplitude: number;
    readonly frequency: number;
    readonly terrain: MorphMeshTerrainHeightConfig | null;
};

export type WorldFieldChunkBuildStep = {
    done: boolean;
    cancelled: boolean;
    processedSamples: number;
    remainingSamples: number;
};

/**
 * Прерываемая row-major генерация одного height chunk. Job снапшотит все
 * параметры до первого sample и не читает mutable runtime config между кадрами.
 */
export class WorldFieldChunkBuildJob {
    readonly chunkKey: string;
    readonly cacheKey: string;
    readonly generationFingerprint: string;
    readonly requestRevision: number;
    readonly generationRevision: number;
    readonly chunkRevision: number;
    readonly chunkX: number;
    readonly chunkZ: number;
    readonly size: number;
    readonly resolution: number;
    readonly px: number;
    readonly heights: Float32Array;

    private readonly _centerX: number;
    private readonly _centerZ: number;
    private readonly _half: number;
    private readonly _width: number;
    private readonly _sampleCount: number;
    private readonly _sampler: StaticHeightSampler;
    private readonly _step: WorldFieldChunkBuildStep;
    private _cursor = 0;
    private _minHeight = Number.POSITIVE_INFINITY;
    private _maxHeight = Number.NEGATIVE_INFINITY;
    private _cancelled = false;
    private _result: WorldFieldChunk | null = null;

    constructor(spec: WorldFieldChunkBuildJobSpec) {
        this.chunkKey = spec.chunkKey;
        this.cacheKey = spec.cacheKey;
        this.generationFingerprint = spec.generationFingerprint;
        this.requestRevision = Math.max(0, Math.floor(Number(spec.requestRevision) || 0));
        this.generationRevision = Math.max(0, Math.floor(Number(spec.generationRevision) || 0));
        this.chunkRevision = Math.max(0, Math.floor(Number(spec.chunkRevision) || 0));
        this.chunkX = Number.isFinite(spec.chunkX) ? Math.trunc(spec.chunkX) : 0;
        this.chunkZ = Number.isFinite(spec.chunkZ) ? Math.trunc(spec.chunkZ) : 0;
        this.size = Math.max(1, Number(spec.size) || 1);
        this.resolution = Math.max(2, Math.floor(Number(spec.resolution) || 2));
        this.px = this.size / this.resolution;
        this._centerX = this.chunkX * this.size;
        this._centerZ = this.chunkZ * this.size;
        this._half = this.size * 0.5;
        this._width = this.resolution + 1;
        this._sampleCount = this._width * this._width;
        this.heights = new Float32Array(this._sampleCount);

        const amplitude = Number.isFinite(spec.amplitude) ? spec.amplitude : 0;
        const frequency = Number.isFinite(spec.frequency) ? spec.frequency : 1;
        const terrain = spec.terrain?.enabled ? { ...spec.terrain } : null;
        this._sampler = prepareHeightSampler(amplitude, frequency, terrain);
        this._step = {
            done: false,
            cancelled: false,
            processedSamples: 0,
            remainingSamples: this._sampleCount,
        };
    }

    get done() {
        return !this._cancelled && this._cursor >= this._sampleCount;
    }

    get cancelled() {
        return this._cancelled;
    }

    get processedSamples() {
        return this._cursor;
    }

    get remainingSamples() {
        return Math.max(0, this._sampleCount - this._cursor);
    }

    get progress() {
        return this._sampleCount > 0 ? this._cursor / this._sampleCount : 1;
    }

    get byteLength() {
        return this.heights.byteLength;
    }

    isStale(requestRevision: number, generationRevision: number) {
        return this.requestRevision !== requestRevision
            || this.generationRevision !== generationRevision;
    }

    stepSamples(maxSamples: number): WorldFieldChunkBuildStep {
        const limit = Math.max(0, Math.floor(Number(maxSamples) || 0));
        if (this._cancelled || this.done || limit === 0) {
            return this._writeStep(0);
        }

        const start = this._cursor;
        const end = Math.min(this._sampleCount, start + limit);
        for (let index = start; index < end; index++) {
            const iz = Math.floor(index / this._width);
            const ix = index - iz * this._width;
            const fieldX = this._centerX - this._half + ix * this.px;
            const fieldZ = this._centerZ - this._half + iz * this.px;
            this.heights[index] = this._sampler.sample(fieldX, fieldZ);
            const storedHeight = this.heights[index];
            if (storedHeight < this._minHeight) this._minHeight = storedHeight;
            if (storedHeight > this._maxHeight) this._maxHeight = storedHeight;
        }
        this._cursor = end;
        return this._writeStep(end - start);
    }

    cancel() {
        this._cancelled = true;
        return this;
    }

    finish() {
        if (!this.done) return null;
        if (this._result) return this._result;
        this._result = new WorldFieldChunk({
            key: this.chunkKey,
            chunkX: this.chunkX,
            chunkZ: this.chunkZ,
            centerX: this._centerX,
            centerZ: this._centerZ,
            size: this.size,
            resolution: this.resolution,
            px: this.px,
            heights: this.heights,
            minHeight: Number.isFinite(this._minHeight) ? this._minHeight : 0,
            maxHeight: Number.isFinite(this._maxHeight) ? this._maxHeight : 0,
            revision: this.chunkRevision,
        });
        return this._result;
    }

    private _writeStep(processedSamples: number) {
        this._step.done = this.done;
        this._step.cancelled = this._cancelled;
        this._step.processedSamples = processedSamples;
        this._step.remainingSamples = this.remainingSamples;
        return this._step;
    }
}
