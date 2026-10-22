import { WorldFieldChunk } from "./WorldFieldChunk";
import type { WorldFieldChunkBuildJobSpec } from "./WorldFieldChunkBuildJob";
import type { WorldFieldChunkChannel, WorldFieldChunkChannelId } from "./WorldFieldChunkChannels";

/**
 * DTO-контракт Worker генерации чанков (CHUNK_SYSTEM, этап 4.2).
 *
 * Main thread → worker: только plain-данные spec (ключ, revisions, fingerprint,
 * рецепт). Worker → main thread: одна transferable `ArrayBuffer` на чанк со
 * всеми каналами подряд; main thread строит `WorldFieldChunk` как views без
 * копирования. Файл не импортирует three/DOM — его бандлят обе стороны.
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

/** Копирует каналы готового чанка в один transferable буфер. */
export function packWorldFieldChunk(
    chunk: WorldFieldChunk,
    spec: WorldFieldChunkBuildJobSpec,
): WorldFieldChunkWorkerResult {
    let total = 0;
    for (const channel of chunk.channels) total += channel.values.length;
    const buffer = new ArrayBuffer(total * Float32Array.BYTES_PER_ELEMENT);
    const packed = new Float32Array(buffer);
    const channels: WorldFieldChunkWorkerChannelLayout[] = [];
    let offset = 0;
    for (const channel of chunk.channels) {
        packed.set(channel.values, offset);
        channels.push({
            id: channel.id,
            resolution: channel.resolution,
            offset,
            length: channel.values.length,
        });
        offset += channel.values.length;
    }
    return {
        chunkKey: chunk.key,
        cacheKey: spec.cacheKey,
        requestRevision: spec.requestRevision,
        generationRevision: spec.generationRevision,
        generationFingerprint: spec.generationFingerprint,
        chunkRevision: chunk.revision,
        chunkX: chunk.chunkX,
        chunkZ: chunk.chunkZ,
        centerX: chunk.centerX,
        centerZ: chunk.centerZ,
        size: chunk.size,
        resolution: chunk.resolution,
        px: chunk.px,
        minHeight: chunk.minHeight,
        maxHeight: chunk.maxHeight,
        channels,
        buffer,
    };
}

/** Восстанавливает immutable chunk из буфера без копирования данных. */
export function unpackWorldFieldChunk(result: WorldFieldChunkWorkerResult): WorldFieldChunk | null {
    const packed = new Float32Array(result.buffer);
    let heights: Float32Array | null = null;
    const extra: WorldFieldChunkChannel[] = [];
    for (const layout of result.channels) {
        if (layout.offset < 0 || layout.offset + layout.length > packed.length) return null;
        const values = packed.subarray(layout.offset, layout.offset + layout.length);
        if (layout.id === "height") {
            heights = values;
        } else {
            extra.push({ id: layout.id, resolution: layout.resolution, values });
        }
    }
    if (!heights) return null;
    return new WorldFieldChunk({
        key: result.chunkKey,
        chunkX: result.chunkX,
        chunkZ: result.chunkZ,
        centerX: result.centerX,
        centerZ: result.centerZ,
        size: result.size,
        resolution: result.resolution,
        px: result.px,
        heights,
        channels: extra,
        minHeight: result.minHeight,
        maxHeight: result.maxHeight,
        revision: result.chunkRevision,
    });
}
