import type { WorldFieldChunkBuildJobSpec } from "./WorldFieldChunkBuildJob";
import type { WorldFieldChunkChannel, WorldFieldChunkChannelId } from "./WorldFieldChunkChannels";

/**
 * DTO-контракт Worker генерации чанков (CHUNK_SYSTEM, этап 4.2).
 *
 * Main thread → worker: только plain-данные spec (ключ, revisions, fingerprint,
 * рецепт). Worker → main thread: одна transferable `ArrayBuffer` на чанк со
 * всеми каналами подряд; main thread строит `WorldFieldChunk` как views без
 * копирования (`unpackWorldFieldChunk` в `WorldFieldChunkWorkerPool.ts`).
 * Файл намеренно не импортирует `WorldFieldChunk` (он тянет three.js):
 * worker-бандл остаётся чистым ядром без three/DOM.
 */

export type WorldFieldChunkWorkerRequest =
    | { readonly type: "build"; readonly batchId: number; readonly jobs: readonly WorldFieldChunkBuildJobSpec[] }
    /** Сбросить ещё не начатые jobs, чья generation revision отличается. */
    | { readonly type: "drop"; readonly generationRevision: number }
    | { readonly type: "drop_all" };

export type WorldFieldChunkWorkerChannelLayout = {
    readonly id: WorldFieldChunkChannelId;
    readonly resolution: number;
    /** Смещение в элементах Float32 внутри общего буфера чанка. */
    readonly offset: number;
    readonly length: number;
};

export type WorldFieldChunkWorkerResult = {
    readonly chunkKey: string;
    readonly cacheKey: string;
    readonly requestRevision: number;
    readonly generationRevision: number;
    readonly generationFingerprint: string;
    readonly chunkRevision: number;
    readonly chunkX: number;
    readonly chunkZ: number;
    readonly centerX: number;
    readonly centerZ: number;
    readonly size: number;
    readonly resolution: number;
    readonly px: number;
    readonly minHeight: number;
    readonly maxHeight: number;
    readonly channels: readonly WorldFieldChunkWorkerChannelLayout[];
    readonly buffer: ArrayBuffer;
};

export type WorldFieldChunkWorkerResponse =
    | { readonly type: "ready" }
    | { readonly type: "built"; readonly batchId: number; readonly results: readonly WorldFieldChunkWorkerResult[]; readonly workMs: number }
    | { readonly type: "dropped"; readonly count: number }
    | { readonly type: "failed"; readonly message: string; readonly batchId: number | null };

export type WorldFieldChunkWorkerPackInput = {
    readonly spec: WorldFieldChunkBuildJobSpec;
    readonly chunkX: number;
    readonly chunkZ: number;
    readonly centerX: number;
    readonly centerZ: number;
    readonly size: number;
    readonly resolution: number;
    readonly px: number;
    readonly minHeight: number;
    readonly maxHeight: number;
    readonly channels: readonly WorldFieldChunkChannel[];
};

/** Копирует каналы в один буфер; общий для Worker и persistent cache. */
export function packWorldFieldChunkChannelBuffer(channels: readonly WorldFieldChunkChannel[]) {
    let total = 0;
    for (const channel of channels) total += channel.values.length;
    const buffer = new ArrayBuffer(total * Float32Array.BYTES_PER_ELEMENT);
    const packed = new Float32Array(buffer);
    const layouts: WorldFieldChunkWorkerChannelLayout[] = [];
    let offset = 0;
    for (const channel of channels) {
        packed.set(channel.values, offset);
        layouts.push({
            id: channel.id,
            resolution: channel.resolution,
            offset,
            length: channel.values.length,
        });
        offset += channel.values.length;
    }
    return { buffer, layouts };
}

/** Копирует каналы готового чанка в один transferable буфер. */
export function packWorldFieldChunkChannels(input: WorldFieldChunkWorkerPackInput): WorldFieldChunkWorkerResult {
    const { buffer, layouts: channels } = packWorldFieldChunkChannelBuffer(input.channels);
    const spec = input.spec;
    return {
        chunkKey: spec.chunkKey,
        cacheKey: spec.cacheKey,
        requestRevision: spec.requestRevision,
        generationRevision: spec.generationRevision,
        generationFingerprint: spec.generationFingerprint,
        chunkRevision: spec.chunkRevision,
        chunkX: input.chunkX,
        chunkZ: input.chunkZ,
        centerX: input.centerX,
        centerZ: input.centerZ,
        size: input.size,
        resolution: input.resolution,
        px: input.px,
        minHeight: input.minHeight,
        maxHeight: input.maxHeight,
        channels,
        buffer,
    };
}
