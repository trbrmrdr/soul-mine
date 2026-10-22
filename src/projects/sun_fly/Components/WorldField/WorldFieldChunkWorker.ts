import { WorldFieldChunkBuildJob } from "./WorldFieldChunkBuildJob";
import type { WorldFieldChunkBuildJobSpec } from "./WorldFieldChunkBuildJob";
import {
    packWorldFieldChunk,
    type WorldFieldChunkWorkerRequest,
    type WorldFieldChunkWorkerResponse,
} from "./WorldFieldChunkWorkerProtocol";

/**
 * Worker-entry генерации чанков (CHUNK_SYSTEM, этап 4.2).
 *
 * Здесь нет ни своей очереди приоритетов, ни публикации, ни LRU: worker
 * исполняет тот же `WorldFieldChunkBuildJob`, что и main thread (бит-в-бит
 * одинаковый результат), пачками по одному `build`-сообщению за macrotask.
 * Между пачками обрабатываются `drop`, поэтому stale revision не доделывается.
 * Этот файл собирается отдельным chunk-ом через `createWorldFieldChunkWorker.js`.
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
            const job = new WorldFieldChunkBuildJob(spec);
            job.stepSamples(job.remainingSamples);
            const chunk = job.finish();
            if (!chunk) throw new Error(`chunk ${spec.chunkKey} did not finish`);
            const result = packWorldFieldChunk(chunk, spec);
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
