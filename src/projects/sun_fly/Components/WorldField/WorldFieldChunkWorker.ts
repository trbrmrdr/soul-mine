import type { WorldFieldChunkBuildJobSpec } from "./WorldFieldChunkBuildJob";
import {
    WORLD_FIELD_EMPTY_CHANNEL_RECIPE,
    WorldFieldChunkChannelSampler,
} from "./WorldFieldChunkChannels";
import {
    packWorldFieldChunkChannels,
    type WorldFieldChunkWorkerRequest,
    type WorldFieldChunkWorkerResponse,
} from "./WorldFieldChunkWorkerProtocol";

/**
 * Worker-entry генерации чанков (CHUNK_SYSTEM, этап 4.2).
 *
 * Здесь нет ни своей очереди приоритетов, ни публикации, ни LRU: worker
 * исполняет то же чистое ядро `WorldFieldChunkChannelSampler`, что и
 * main-thread `WorldFieldChunkBuildJob` (бит-в-бит одинаковый результат),
 * пачками по одному `build`-сообщению за macrotask. Между пачками
 * обрабатываются `drop`, поэтому stale revision не доделывается. Сам
 * `WorldFieldChunk` здесь не импортируется: он тянет three.js, а worker-бандл
 * остаётся чистым ядром. Собирается отдельным chunk-ом через
 * `createWorldFieldChunkWorker.js`.
 */

type WorkerScope = {
    postMessage(message: WorldFieldChunkWorkerResponse, transfer?: Transferable[]): void;
    onmessage: ((event: MessageEvent<WorldFieldChunkWorkerRequest>) => void) | null;
    close(): void;
};

const scope = self as unknown as WorkerScope;

type PendingBatch = {
    readonly batchId: number;
    jobs: WorldFieldChunkBuildJobSpec[];
};

const pending: PendingBatch[] = [];
let scheduled = false;

/** Та же нормализация identity/геометрии cell, что в `WorldFieldChunkBuildJob`. */
function buildOne(spec: WorldFieldChunkBuildJobSpec) {
    const chunkX = Number.isFinite(spec.chunkX) ? Math.trunc(spec.chunkX) : 0;
    const chunkZ = Number.isFinite(spec.chunkZ) ? Math.trunc(spec.chunkZ) : 0;
    const size = Math.max(1, Number(spec.size) || 1);
    const resolution = Math.max(2, Math.floor(Number(spec.resolution) || 2));
    const sampler = new WorldFieldChunkChannelSampler({
        chunkX,
        chunkZ,
        size,
        resolution,
        amplitude: Number.isFinite(spec.amplitude) ? spec.amplitude : 0,
        frequency: Number.isFinite(spec.frequency) ? spec.frequency : 1,
        terrain: spec.terrain?.enabled ? { ...spec.terrain } : null,
        recipe: spec.channels ?? WORLD_FIELD_EMPTY_CHANNEL_RECIPE,
    });
    sampler.step(sampler.totalSamples);
    if (!sampler.done) throw new Error(`chunk ${spec.chunkKey} did not finish`);
    return packWorldFieldChunkChannels({
        spec,
        chunkX,
        chunkZ,
        centerX: chunkX * size,
        centerZ: chunkZ * size,
        size,
        resolution,
        px: size / resolution,
        minHeight: sampler.minHeight,
        maxHeight: sampler.maxHeight,
        channels: sampler.channels(),
    });
}

function schedule() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(processNextBatch, 0);
}

function processNextBatch() {
    scheduled = false;
    const batch = pending.shift();
    if (!batch) return;
    const startedAt = performance.now();
    try {
        const results = [];
        const transfer: Transferable[] = [];
        for (const spec of batch.jobs) {
            const result = buildOne(spec);
            results.push(result);
            transfer.push(result.buffer);
        }
        scope.postMessage({
            type: "built",
            batchId: batch.batchId,
            results,
            workMs: performance.now() - startedAt,
        }, transfer);
    } catch (error) {
        scope.postMessage({
            type: "failed",
            batchId: batch.batchId,
            message: error instanceof Error ? error.message : String(error),
        });
    }
    if (pending.length > 0) schedule();
}

scope.onmessage = (event) => {
    const message = event.data;
    if (!message || typeof message !== "object") return;
    if (message.type === "build") {
        pending.push({ batchId: message.batchId, jobs: message.jobs.slice() });
        schedule();
        return;
    }
    if (message.type === "drop") {
        let count = 0;
        for (const batch of pending) {
            const kept = batch.jobs.filter(job => job.generationRevision === message.generationRevision);
            count += batch.jobs.length - kept.length;
            batch.jobs = kept;
        }
        scope.postMessage({ type: "dropped", count });
        return;
    }
    if (message.type === "drop_all") {
        let count = 0;
        for (const batch of pending) count += batch.jobs.length;
        pending.length = 0;
        scope.postMessage({ type: "dropped", count });
    }
};

scope.postMessage({ type: "ready" });
