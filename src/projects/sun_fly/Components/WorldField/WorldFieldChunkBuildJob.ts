import type { MorphMeshTerrainHeightConfig } from "../MorphMesh/MorphMeshEnvironmentConfig";
import { WorldFieldChunk } from "./WorldFieldChunk";
import {
    WORLD_FIELD_EMPTY_CHANNEL_RECIPE,
    WorldFieldChunkChannelSampler,
    type WorldFieldChunkChannelRecipe,
} from "./WorldFieldChunkChannels";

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
    /** Рецепт не-height каналов; по умолчанию только height. */
    readonly channels?: WorldFieldChunkChannelRecipe;
};

export type WorldFieldChunkBuildStep = {
    done: boolean;
    cancelled: boolean;
    processedSamples: number;
    remainingSamples: number;
};

/**
 * Прерываемая row-major генерация всех каналов одного chunk. Job снапшотит все
 * параметры до первого sample и не читает mutable runtime config между кадрами.
 * Чистое ядро — `WorldFieldChunkChannelSampler`; job добавляет только identity,
 * revision/stale protocol и сборку immutable `WorldFieldChunk`.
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

    private readonly _centerX: number;
    private readonly _centerZ: number;
    private readonly _sampler: WorldFieldChunkChannelSampler;
    private readonly _step: WorldFieldChunkBuildStep;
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
        this._sampler = new WorldFieldChunkChannelSampler({
            chunkX: this.chunkX,
            chunkZ: this.chunkZ,
            size: this.size,
            resolution: this.resolution,
            amplitude: Number.isFinite(spec.amplitude) ? spec.amplitude : 0,
            frequency: Number.isFinite(spec.frequency) ? spec.frequency : 1,
            terrain: spec.terrain?.enabled ? { ...spec.terrain } : null,
            recipe: spec.channels ?? WORLD_FIELD_EMPTY_CHANNEL_RECIPE,
        });
        this._step = {
            done: false,
            cancelled: false,
            processedSamples: 0,
            remainingSamples: this._sampler.totalSamples,
        };
    }

    /** Height-канал; доступен и до завершения (частично заполнен). */
    get heights() {
        return this._sampler.heights;
    }

    get done() {
        return !this._cancelled && this._sampler.done;
    }

    get cancelled() {
        return this._cancelled;
    }

    get processedSamples() {
        return this._sampler.cursor;
    }

    get remainingSamples() {
        return this._sampler.remainingSamples;
    }

    get progress() {
        const total = this._sampler.totalSamples;
        return total > 0 ? this._sampler.cursor / total : 1;
    }

    /** Суммарный объём всех каналов результата. */
    get byteLength() {
        return this._sampler.byteLength;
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
        return this._writeStep(this._sampler.step(limit));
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
            heights: this._sampler.heights,
            channels: this._sampler.channels(),
            minHeight: this._sampler.minHeight,
            maxHeight: this._sampler.maxHeight,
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
