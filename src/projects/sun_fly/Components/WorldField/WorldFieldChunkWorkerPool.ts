import { WorldFieldChunk } from "./WorldFieldChunk";
import type { WorldFieldChunkBuildJobSpec } from "./WorldFieldChunkBuildJob";
import type { WorldFieldChunkChannel } from "./WorldFieldChunkChannels";
import type {
    WorldFieldChunkWorkerRequest,
    WorldFieldChunkWorkerResponse,
    WorldFieldChunkWorkerResult,
} from "./WorldFieldChunkWorkerProtocol";

/** Восстанавливает immutable chunk из transferable буфера без копирования. */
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

export type WorldFieldChunkWorkerPoolMetrics = {
    dispatched: number;
    completed: number;
    dropped: number;
    failed: number;
    batches: number;
    /** Сколько jobs ещё в worker-е (отправлены, результат не получен). */
    inFlight: number;
    /** Сколько готовых результатов ждут drain на main thread. */
    ready: number;
    lastBatchWorkMs: number;
    maxBatchWorkMs: number;
    lastRoundTripMs: number;
};

/**
 * Main-thread клиент одного Worker-а генерации (CHUNK_SYSTEM, этап 4.2).
 *
 * Pool не знает о приоритетах, revisions и публикации: он только отправляет
 * пачки spec, принимает transferable результаты и держит их до bounded drain
 * внутри scheduler-step владельца. Любая ошибка worker-а переводит pool в
 * `available = false`; очередь забирает in-flight ключи и достраивает их на
 * main thread (fallback без второго runtime).
 */
export class WorldFieldChunkWorkerPool {
    readonly metrics: WorldFieldChunkWorkerPoolMetrics = {
        dispatched: 0,
        completed: 0,
        dropped: 0,
        failed: 0,
        batches: 0,
        inFlight: 0,
        ready: 0,
        lastBatchWorkMs: 0,
        maxBatchWorkMs: 0,
        lastRoundTripMs: 0,
    };

    private _worker: Worker | null = null;
    private _available = false;
    private _unavailableReason: string | null = null;
    private _ready = false;
    private _batch: WorldFieldChunkBuildJobSpec[] = [];
    private _nextBatchId = 1;
    private readonly _batchSentAt = new Map<number, number>();
    private readonly _results: WorldFieldChunkWorkerResult[] = [];
    private _resultCursor = 0;
    /** chunkKey → generationRevision отправленного job. */
    private readonly _inFlight = new Map<string, number>();
    private _failedKeys: string[] | null = null;

    constructor(factory: () => Worker) {
        try {
            const worker = factory();
            worker.onmessage = (event: MessageEvent<WorldFieldChunkWorkerResponse>) => this._onMessage(event.data);
            worker.onerror = (event: ErrorEvent) => this._fail(
                `worker error: ${event.message || "unknown"}`,
            );
            // messageerror: структурированное клонирование не удалось — fallback.
            worker.onmessageerror = () => this._fail("worker messageerror");
            this._worker = worker;
            this._available = true;
        } catch (error) {
            this._worker = null;
            this._available = false;
            this._unavailableReason = error instanceof Error ? error.message : String(error);
        }
    }

    get available() {
        return this._available;
    }

    get ready() {
        return this._ready;
    }

    get unavailableReason() {
        return this._unavailableReason;
    }

    get inFlight() {
        return this._inFlight.size;
    }

    get readyResults() {
        return this._results.length - this._resultCursor;
    }

    hasInFlight(chunkKey: string) {
        return this._inFlight.has(chunkKey);
    }

    /** Добавляет job в текущую пачку; отправка — `flush()`. */
    enqueue(chunkKey: string, spec: WorldFieldChunkBuildJobSpec) {
        if (!this._available || !this._worker) return false;
        this._batch.push(spec);
        this._inFlight.set(chunkKey, spec.generationRevision);
        this.metrics.dispatched += 1;
        this.metrics.inFlight = this._inFlight.size;
        return true;
    }

    flush() {
        if (!this._available || !this._worker || this._batch.length === 0) return 0;
        const batchId = this._nextBatchId++;
        const jobs = this._batch;
        this._batch = [];
        this._batchSentAt.set(batchId, performance.now());
        this.metrics.batches += 1;
        this._post({ type: "build", batchId, jobs });
        return jobs.length;
    }

    /** Отдаёт до `max` готовых результатов в порядке поступления. */
    drain(max: number, visitor: (result: WorldFieldChunkWorkerResult) => void) {
        const limit = Math.max(0, Math.floor(Number(max) || 0));
        let drained = 0;
        while (drained < limit && this._resultCursor < this._results.length) {
            const result = this._results[this._resultCursor++];
            drained += 1;
            visitor(result);
        }
        if (this._resultCursor >= this._results.length) {
            this._results.length = 0;
            this._resultCursor = 0;
        } else if (this._resultCursor > 1024) {
            this._results.splice(0, this._resultCursor);
            this._resultCursor = 0;
        }
        this.metrics.ready = this.readyResults;
        return drained;
    }

    /** Снимает с worker-а все ещё не начатые jobs другой generation revision. */
    drop(generationRevision: number) {
        if (!this._worker) return;
        this._inFlight.forEach((revision, key) => {
            if (revision !== generationRevision) this._inFlight.delete(key);
        });
        this._batch = this._batch.filter(spec => spec.generationRevision === generationRevision);
        this.metrics.inFlight = this._inFlight.size;
        if (this._available) this._post({ type: "drop", generationRevision });
    }

    dropAll() {
        if (!this._worker) return;
        this._inFlight.clear();
        this._batch = [];
        this.metrics.inFlight = 0;
        if (this._available) this._post({ type: "drop_all" });
    }

    /**
     * После отказа worker-а возвращает (ровно один раз) ключи, которые были в
     * полёте: очередь ставит их обратно в main-thread задачи.
     */
    takeFailedKeys() {
        const keys = this._failedKeys;
        this._failedKeys = null;
        return keys;
    }

    dispose() {
        const worker = this._worker;
        this._worker = null;
        this._available = false;
        this._ready = false;
        this._batch = [];
        this._inFlight.clear();
        this._results.length = 0;
        this._resultCursor = 0;
        this.metrics.inFlight = 0;
        this.metrics.ready = 0;
        worker?.terminate();
    }

    private _post(message: WorldFieldChunkWorkerRequest) {
        try {
            this._worker?.postMessage(message);
        } catch (error) {
            this._fail(error instanceof Error ? error.message : String(error));
        }
    }

    private _onMessage(message: WorldFieldChunkWorkerResponse) {
        if (!message || typeof message !== "object") return;
        if (message.type === "ready") {
            this._ready = true;
            return;
        }
        if (message.type === "built") {
            const sentAt = this._batchSentAt.get(message.batchId);
            if (sentAt != null) {
                this.metrics.lastRoundTripMs = performance.now() - sentAt;
                this._batchSentAt.delete(message.batchId);
            }
            this.metrics.lastBatchWorkMs = message.workMs;
            this.metrics.maxBatchWorkMs = Math.max(this.metrics.maxBatchWorkMs, message.workMs);
            for (const result of message.results) {
                this._inFlight.delete(result.chunkKey);
                this._results.push(result);
                this.metrics.completed += 1;
            }
            this.metrics.inFlight = this._inFlight.size;
            this.metrics.ready = this.readyResults;
            return;
        }
        if (message.type === "dropped") {
            this.metrics.dropped += message.count;
            return;
        }
        if (message.type === "failed") {
            this._fail(`worker build failed: ${message.message}`);
        }
    }

    private _fail(reason: string) {
        if (!this._available && this._worker === null) return;
        this.metrics.failed += 1;
        this._available = false;
        this._unavailableReason = reason;
        this._failedKeys = Array.from(this._inFlight.keys());
        this._inFlight.clear();
        this._batch = [];
        this.metrics.inFlight = 0;
        const worker = this._worker;
        this._worker = null;
        worker?.terminate();
    }
}
