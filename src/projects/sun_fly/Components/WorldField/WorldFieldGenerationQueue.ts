import { WorldFieldChunk } from "./WorldFieldChunk";
import type { WorldFieldChunkBuildJobSpec, WorldFieldChunkBuildStep } from "./WorldFieldChunkBuildJob";
import { unpackWorldFieldChunk, type WorldFieldChunkWorkerPool } from "./WorldFieldChunkWorkerPool";
import type { WorldFieldChunkWorkerResult } from "./WorldFieldChunkWorkerProtocol";
import {
    WorldFieldChunkPersistentCache,
    type WorldFieldChunkPersistentLookupResult,
} from "./WorldFieldChunkPersistentCache";
import { createWorldFieldChunkCacheKey } from "./WorldFieldGenerationKey";
import type { WorldFieldWindowCoord } from "./WorldFieldWindowReuse";

export type WorldFieldGenerationPriorityContext = {
    readonly centerChunkX: number;
    readonly centerChunkZ: number;
    readonly velocityX: number;
    readonly velocityZ: number;
};

export type WorldFieldGenerationTaskContext = {
    readonly requestRevision: number;
    readonly generationRevision: number;
    readonly generationFingerprint: string;
};

export interface WorldFieldGenerationJob {
    readonly requestRevision: number;
    readonly generationRevision: number;
    readonly generationFingerprint: string;
    readonly chunkX: number;
    readonly chunkZ: number;
    readonly done: boolean;
    readonly cancelled: boolean;
    readonly remainingSamples: number;
    stepSamples(maxSamples: number): WorldFieldChunkBuildStep;
    cancel(): unknown;
    finish(): WorldFieldChunk | null;
}

export type WorldFieldGenerationRequest = WorldFieldGenerationTaskContext
    & WorldFieldGenerationPriorityContext
    & {
        readonly coords: readonly WorldFieldWindowCoord[];
        /** Caller already emitted coords in compareWorldFieldGenerationPriority order. */
        readonly coordsArePrioritized?: boolean;
        /**
         * Transfers ownership of an already unique/prioritized mutable task array.
         * The bounded topology planner uses this only after the previous queue was
         * cleared, avoiding a second O(N) materialization at handoff.
         */
        readonly adoptPreparedCoords?: boolean;
        readonly discontinuity?: boolean;
        readonly createJob: (
            chunkX: number,
            chunkZ: number,
            context: WorldFieldGenerationTaskContext,
        ) => WorldFieldGenerationJob;
        /** Plain spec для Worker (этап 4.2); без него очередь работает только на main thread. */
        readonly createJobSpec?: (
            chunkX: number,
            chunkZ: number,
            context: WorldFieldGenerationTaskContext,
        ) => WorldFieldChunkBuildJobSpec;
    };

export type WorldFieldGenerationAdvanceOptions = {
    readonly budgetMs: number;
    readonly sampleBatchSize?: number;
    readonly maxCompletedChunks?: number;
    /**
     * Worker pool этапа 4.2. При `available` очередь только раздаёт spec и
     * принимает готовые буферы; sampler на main thread не вызывается. Pool,
     * потерявший worker, отдаёт in-flight ключи обратно в main-thread задачи.
     */
    readonly workerPool?: WorldFieldChunkWorkerPool | null;
    readonly workerInFlightTarget?: number;
    /**
     * Этап 3: IndexedDB под LRU. При `available` каждая задача сначала
     * спрашивает базу (LRU miss → DB → worker/main); промах возвращает задачу
     * в обычный build-путь, попадание принимается как `"persistent"`.
     */
    readonly persistentCache?: WorldFieldChunkPersistentCache | null;
    readonly persistentInFlightTarget?: number;
    /** Revision для чанка из базы — та же монотонная последовательность генератора. */
    readonly nextChunkRevision?: () => number;
    readonly onComplete?: (
        chunk: WorldFieldChunk,
        context: WorldFieldGenerationTaskContext,
        source: WorldFieldGenerationCompletionSource,
    ) => void;
};

/** Откуда пришёл готовый chunk: построен (main/worker) или прочитан из persistent cache. */
export type WorldFieldGenerationCompletionSource = "built" | "persistent";

export type WorldFieldGenerationQueueMetrics = {
    requested: number;
    built: number;
    pending: number;
    requestedTotal: number;
    builtTotal: number;
    cancelledJobs: number;
    droppedTasks: number;
    /** Distinct canonical cells discarded by request supersession. */
    staleDropped: number;
    staleRejected: number;
    discontinuities: number;
    /** Чанки, отправленные в Worker (этап 4.2). */
    workerDispatched: number;
    /** Чанки, принятые из Worker в текущий request. */
    workerAccepted: number;
    /** Same-content результаты Worker, которые больше не desired (ушли в LRU владельца). */
    workerDetached: number;
    /** Этап 3: попадания/промахи persistent cache среди задач этой очереди. */
    persistentHits: number;
    persistentMisses: number;
    persistentDetached: number;
    lastStepMs: number;
    maxStepMs: number;
    lastStepSamples: number;
    lastStepCompleted: number;
};

export type WorldFieldGenerationStepResult = {
    elapsedMs: number;
    processedSamples: number;
    completedChunks: number;
    pendingChunks: number;
};

type PendingTask = {
    readonly chunkX: number;
    readonly chunkZ: number;
};

const DEFAULT_SAMPLE_BATCH_SIZE = 32;
const UNCALIBRATED_SAMPLE_BATCH_SIZE = 8;
const ESTIMATED_BUDGET_HEADROOM = 0.65;
const MAX_DEADLINE_GUARD_MS = 0.5;
const DIRECTION_EPSILON = 1e-8;
const EMPTY_TASK_KEYS: ReadonlySet<string> = new Set<string>();

function canonicalCoord(value: number) {
    return Number.isFinite(value) ? Math.trunc(value) : 0;
}

function normalizedDirection(context: WorldFieldGenerationPriorityContext) {
    const velocityX = Number(context.velocityX) || 0;
    const velocityZ = Number(context.velocityZ) || 0;
    const length = Math.hypot(velocityX, velocityZ);
    if (length <= DIRECTION_EPSILON) return { x: 0, z: 0 };
    return { x: velocityX / length, z: velocityZ / length };
}

/**
 * Приоритет детерминирован: сначала Chebyshev-кольцо от Hero focus, затем
 * направление движения внутри кольца, расстояние и canonical XZ tie-break.
 */
export function compareWorldFieldGenerationPriority(
    a: WorldFieldWindowCoord,
    b: WorldFieldWindowCoord,
    context: WorldFieldGenerationPriorityContext,
) {
    const centerX = canonicalCoord(context.centerChunkX);
    const centerZ = canonicalCoord(context.centerChunkZ);
    const direction = normalizedDirection(context);
    const adx = canonicalCoord(a.chunkX) - centerX;
    const adz = canonicalCoord(a.chunkZ) - centerZ;
    const bdx = canonicalCoord(b.chunkX) - centerX;
    const bdz = canonicalCoord(b.chunkZ) - centerZ;
    const aRing = Math.max(Math.abs(adx), Math.abs(adz));
    const bRing = Math.max(Math.abs(bdx), Math.abs(bdz));
    if (aRing !== bRing) return aRing - bRing;

    const aAhead = adx * direction.x + adz * direction.z;
    const bAhead = bdx * direction.x + bdz * direction.z;
    if (Math.abs(aAhead - bAhead) > 1e-12) return bAhead - aAhead;

    const aDistanceSq = adx * adx + adz * adz;
    const bDistanceSq = bdx * bdx + bdz * bdz;
    if (aDistanceSq !== bDistanceSq) return aDistanceSq - bDistanceSq;
    if (a.chunkZ !== b.chunkZ) return a.chunkZ - b.chunkZ;
    return a.chunkX - b.chunkX;
}

/**
 * Bounded main-thread queue. Она владеет только порядком и временем build jobs;
 * публикация activeChunks/residency остаётся у WorldField integration owner.
 */
export class WorldFieldGenerationQueue {
    readonly metrics: WorldFieldGenerationQueueMetrics = {
        requested: 0,
        built: 0,
        pending: 0,
        requestedTotal: 0,
        builtTotal: 0,
        cancelledJobs: 0,
        droppedTasks: 0,
        staleDropped: 0,
        staleRejected: 0,
        discontinuities: 0,
        workerDispatched: 0,
        workerAccepted: 0,
        workerDetached: 0,
        persistentHits: 0,
        persistentMisses: 0,
        persistentDetached: 0,
        lastStepMs: 0,
        maxStepMs: 0,
        lastStepSamples: 0,
        lastStepCompleted: 0,
    };

    private readonly _now: () => number;
    private readonly _stepResult: WorldFieldGenerationStepResult = {
        elapsedMs: 0,
        processedSamples: 0,
        completedChunks: 0,
        pendingChunks: 0,
    };
    private _tasks: PendingTask[] = [];
    private _nextTaskIndex = 0;
    private _activeJob: WorldFieldGenerationJob | null = null;
    /**
     * Same-content jobs survive a window-request replacement while their
     * canonical cell is still desired. They stay detached from request identity:
     * publication always uses the current queue context after adoption.
     */
    private readonly _suspendedJobs = new Map<string, WorldFieldGenerationJob>();
    private _activeJobAcceptedRequestRevision = -1;
    private _context: WorldFieldGenerationTaskContext = {
        requestRevision: -1,
        generationRevision: -1,
        generationFingerprint: "",
    };
    private _priorityContext: WorldFieldGenerationPriorityContext = {
        centerChunkX: 0,
        centerChunkZ: 0,
        velocityX: 0,
        velocityZ: 0,
    };
    private _createJob: WorldFieldGenerationRequest["createJob"] | null = null;
    private _createJobSpec: WorldFieldGenerationRequest["createJobSpec"] | null = null;
    private _estimatedMsPerSample = 0;
    /**
     * Worker in-flight: cells, чей spec отправлен, результат ещё не принят.
     * Они остаются pending этого request; после same-content replacement
     * ключи, снова попавшие в `_tasks`, пропускаются при dispatch.
     */
    private readonly _inFlight = new Map<string, PendingTask>();
    private _inFlightCarried = 0;
    private _workerPool: WorldFieldChunkWorkerPool | null = null;
    /** Persistent lookups в полёте: cacheKey → task. Промахи ждут build в `_dbMissQueue`. */
    private readonly _dbInFlight = new Map<string, PendingTask>();
    private _dbInFlightCarried = 0;
    private _dbMissQueue: PendingTask[] = [];
    private _dbMissCursor = 0;
    private _persistentCache: WorldFieldChunkPersistentCache | null = null;

    constructor(now: () => number = () => performance.now()) {
        this._now = now;
    }

    get requestRevision() {
        return this._context.requestRevision;
    }

    get generationRevision() {
        return this._context.generationRevision;
    }

    get generationFingerprint() {
        return this._context.generationFingerprint;
    }

    get hasWork() {
        return this._activeJob != null
            || this._nextTaskIndex < this._tasks.length
            || this._inFlight.size > 0
            || this._dbInFlight.size > 0
            || this._dbMissCursor < this._dbMissQueue.length;
    }

    get persistentInFlight() {
        return this._dbInFlight.size;
    }

    get workerInFlight() {
        return this._inFlight.size;
    }

    replaceRequest(request: WorldFieldGenerationRequest) {
        const requestRevision = Math.max(0, Math.floor(Number(request.requestRevision) || 0));
        const generationRevision = Math.max(0, Math.floor(Number(request.generationRevision) || 0));
        const generationFingerprint = String(request.generationFingerprint || "");
        const sameRequest = !request.discontinuity
            && requestRevision === this._context.requestRevision
            && generationRevision === this._context.generationRevision
            && generationFingerprint === this._context.generationFingerprint;
        if (sameRequest) return false;

        const canAdoptPrepared = request.adoptPreparedCoords === true
            && request.coordsArePrioritized === true
            && this._activeJob === null
            && this._suspendedJobs.size === 0
            && this._inFlight.size === 0
            && this._dbInFlight.size === 0
            && this._dbMissCursor >= this._dbMissQueue.length
            && this._nextTaskIndex >= this._tasks.length;
        const unique = canAdoptPrepared ? null : new Map<string, PendingTask>();
        if (unique) {
            request.coords.forEach(coord => {
                const chunkX = canonicalCoord(coord.chunkX);
                const chunkZ = canonicalCoord(coord.chunkZ);
                const key = this._taskKey(chunkX, chunkZ);
                if (!unique.has(key)) unique.set(key, { chunkX, chunkZ });
            });
        }
        const desiredKeys = unique ? new Set(unique.keys()) : EMPTY_TASK_KEYS;
        const mayCarryContent = generationRevision === this._context.generationRevision
            && generationFingerprint === this._context.generationFingerprint;
        this._replaceCurrentWork(desiredKeys, mayCarryContent);
        if (!mayCarryContent) this._estimatedMsPerSample = 0;
        if (request.discontinuity) this.metrics.discontinuities += 1;
        this._context = {
            requestRevision,
            generationRevision,
            generationFingerprint,
        };
        this._priorityContext = {
            centerChunkX: canonicalCoord(request.centerChunkX),
            centerChunkZ: canonicalCoord(request.centerChunkZ),
            velocityX: Number(request.velocityX) || 0,
            velocityZ: Number(request.velocityZ) || 0,
        };
        this._createJob = request.createJob;
        this._createJobSpec = request.createJobSpec ?? null;
        if (!mayCarryContent) this._workerPool?.drop(generationRevision);

        this._tasks = canAdoptPrepared
            ? request.coords as PendingTask[]
            : Array.from(unique!.values());
        if (!request.coordsArePrioritized) {
            this._tasks.sort((a, b) => compareWorldFieldGenerationPriority(a, b, this._priorityContext));
        }
        this._nextTaskIndex = 0;
        this.metrics.requested = this._tasks.length;
        this.metrics.built = 0;
        this.metrics.pending = this._tasks.length;
        this.metrics.requestedTotal += this._tasks.length;
        return true;
    }

    /**
     * Меняет приоритет ещё не начатых tasks без отмены текущего job,
     * смены request revision или сброса progress/counters.
     */
    reprioritize(centerChunkX: number, centerChunkZ: number, velocityX: number, velocityZ: number) {
        this._priorityContext = {
            centerChunkX: canonicalCoord(centerChunkX),
            centerChunkZ: canonicalCoord(centerChunkZ),
            velocityX: Number(velocityX) || 0,
            velocityZ: Number(velocityZ) || 0,
        };
        const pendingCount = Math.max(0, this._tasks.length - this._nextTaskIndex);
        if (pendingCount <= 1) return false;
        const pending = this._tasks.slice(this._nextTaskIndex);
        pending.sort((a, b) => compareWorldFieldGenerationPriority(a, b, this._priorityContext));
        this._tasks.splice(this._nextTaskIndex, pending.length, ...pending);
        return true;
    }

    advance(options: WorldFieldGenerationAdvanceOptions): WorldFieldGenerationStepResult {
        const budgetMs = Number.isFinite(options.budgetMs)
            ? Math.max(0, options.budgetMs)
            : 0;
        const sampleBatchSize = Math.max(
            1,
            Math.floor(Number(options.sampleBatchSize) || DEFAULT_SAMPLE_BATCH_SIZE),
        );
        const maxCompletedChunks = options.maxCompletedChunks == null
            ? 1
            : Math.max(0, Math.floor(Number(options.maxCompletedChunks) || 0));
        const startedAt = this._now();
        const deadlineGuardMs = Math.min(MAX_DEADLINE_GUARD_MS, budgetMs * 0.25);
        const workBudgetMs = Math.max(0, budgetMs - deadlineGuardMs);
        let processedSamples = 0;
        let completedChunks = 0;

        const cache = this._syncPersistentCache(options.persistentCache ?? null);
        if (cache && maxCompletedChunks > 0) {
            // Этап 3: сначала ответы базы (hit → публикация, miss → build),
            // затем новые lookups пачкой — одна readonly-транзакция на кадр.
            cache.drain(maxCompletedChunks, (result) => {
                if (this._acceptPersistentResult(result, options)) completedChunks += 1;
            });
            if (budgetMs > 0) {
                this._dispatchToPersistentCache(
                    cache,
                    Math.max(1, Math.floor(Number(options.persistentInFlightTarget) || 256)),
                );
            }
        }

        const pool = this._syncWorkerPool(options.workerPool ?? null);
        if (pool && this._createJobSpec) {
            // Worker-режим: main thread только принимает буферы и раздаёт spec.
            // Sampler здесь не вызывается, поэтому step остаётся ≈ O(cap).
            if (maxCompletedChunks > 0) {
                pool.drain(maxCompletedChunks, (result) => {
                    if (this._acceptWorkerResult(result, options)) completedChunks += 1;
                });
            }
            if (budgetMs > 0) {
                this._dispatchToWorker(
                    pool,
                    Math.max(1, Math.floor(Number(options.workerInFlightTarget) || 256)),
                );
            }
        } else if (budgetMs > 0 && maxCompletedChunks > 0) {
            while (completedChunks < maxCompletedChunks && this.hasWork) {
                const beforeJob = this._now();
                const elapsedBefore = Math.max(0, beforeJob - startedAt);
                if (elapsedBefore >= workBudgetMs) break;
                if (!this._ensureActiveJob()) continue;
                const job = this._activeJob!;
                if (this._isJobStale(job)) {
                    this._rejectActiveJob();
                    continue;
                }

                // Job construction may allocate the output Float32Array and
                // prepare a terrain sampler. Its cost belongs to this frame's
                // budget as well; never blindly run the first sample batch
                // after an expensive construction.
                const elapsedAfterJob = Math.max(0, this._now() - startedAt);
                if (elapsedAfterJob >= workBudgetMs) break;
                const remainingMs = Math.max(0, workBudgetMs - elapsedAfterJob);
                const estimatedLimit = this._estimatedMsPerSample > 0
                    ? Math.floor(
                        remainingMs
                        * ESTIMATED_BUDGET_HEADROOM
                        / this._estimatedMsPerSample,
                    )
                    : Math.min(sampleBatchSize, UNCALIBRATED_SAMPLE_BATCH_SIZE);
                if (estimatedLimit <= 0) break;
                const batchSize = Math.max(1, Math.min(
                    sampleBatchSize,
                    estimatedLimit,
                    job.remainingSamples,
                ));
                const stepStartedAt = this._now();
                const step = job.stepSamples(batchSize);
                const stepEndedAt = this._now();
                const stepMs = Math.max(0, stepEndedAt - stepStartedAt);
                processedSamples += step.processedSamples;
                if (step.processedSamples > 0 && stepMs > 0) {
                    const measured = stepMs / step.processedSamples;
                    this._estimatedMsPerSample = this._estimatedMsPerSample > 0
                        ? this._estimatedMsPerSample * 0.8 + measured * 0.2
                        : measured;
                }

                if (step.cancelled || (step.processedSamples === 0 && !step.done)) {
                    this._rejectActiveJob();
                    continue;
                }
                if (step.done) {
                    if (this._isJobStale(job)) {
                        this._rejectActiveJob();
                        continue;
                    }
                    const chunk = job.finish();
                    this._activeJob = null;
                    this._activeJobAcceptedRequestRevision = -1;
                    if (!chunk) {
                        this.metrics.staleRejected += 1;
                        this._syncPendingMetric();
                        continue;
                    }
                    completedChunks += 1;
                    this.metrics.built += 1;
                    this.metrics.builtTotal += 1;
                    options.onComplete?.(chunk, this._context, "built");
                    this._syncPendingMetric();
                }

                if (Math.max(0, stepEndedAt - startedAt) >= workBudgetMs) break;
            }
        }

        const elapsedMs = Math.max(0, this._now() - startedAt);
        this.metrics.lastStepMs = elapsedMs;
        this.metrics.maxStepMs = Math.max(this.metrics.maxStepMs, elapsedMs);
        this.metrics.lastStepSamples = processedSamples;
        this.metrics.lastStepCompleted = completedChunks;
        this._syncPendingMetric();
        this._stepResult.elapsedMs = elapsedMs;
        this._stepResult.processedSamples = processedSamples;
        this._stepResult.completedChunks = completedChunks;
        this._stepResult.pendingChunks = this.metrics.pending;
        return this._stepResult;
    }

    clear(options: { readonly countAsStale?: boolean } = {}) {
        this._dropCurrentWork(options.countAsStale === true);
        this._createJobSpec = null;
        this._context = {
            requestRevision: -1,
            generationRevision: -1,
            generationFingerprint: "",
        };
        this._priorityContext = {
            centerChunkX: 0,
            centerChunkZ: 0,
            velocityX: 0,
            velocityZ: 0,
        };
        this._createJob = null;
        this.metrics.requested = 0;
        this.metrics.built = 0;
        this.metrics.pending = 0;
    }

    /**
     * Pool меняется только через advance-options владельца. Потерянный worker
     * возвращает свои in-flight cells в main-thread задачи ровно один раз;
     * снятый pool (worker выключен в config) — то же самое.
     */
    private _syncWorkerPool(pool: WorldFieldChunkWorkerPool | null) {
        const previous = this._workerPool;
        if (previous && previous !== pool) {
            this._requeueInFlight(Array.from(this._inFlight.keys()));
            previous.dropAll();
        }
        this._workerPool = pool;
        if (!pool) return null;
        if (!pool.available) {
            const failed = pool.takeFailedKeys();
            if (failed && failed.length > 0) this._requeueInFlight(failed);
            if (this._inFlight.size > 0) this._requeueInFlight(Array.from(this._inFlight.keys()));
            return null;
        }
        return pool;
    }

    /**
     * Cache меняется только через advance-options. Снятый или отказавший cache
     * возвращает свои in-flight задачи в build-путь: их результаты (если
     * придут) игнорируются как не-in-flight.
     */
    private _syncPersistentCache(cache: WorldFieldChunkPersistentCache | null) {
        const previous = this._persistentCache;
        if (previous && previous !== cache) this._requeuePersistentInFlight();
        this._persistentCache = cache;
        if (!cache) return null;
        if (!cache.available) {
            // Lookups отказавшей базы уже резолвлены промахом в её `_results`;
            // дренируем их, чтобы задачи вернулись в build-путь, и дальше базу
            // не спрашиваем.
            if (this._dbInFlight.size > 0) this._requeuePersistentInFlight();
            return null;
        }
        return cache;
    }

    private _requeuePersistentInFlight() {
        if (this._dbInFlight.size === 0) return;
        const tasks = Array.from(this._dbInFlight.values());
        this._dbInFlight.clear();
        this._dbInFlightCarried = 0;
        for (const task of tasks) this._dbMissQueue.push(task);
        this._syncPendingMetric();
    }

    private _takeNextTaskForLookup() {
        while (this._nextTaskIndex < this._tasks.length) {
            const candidate = this._tasks[this._nextTaskIndex++];
            const key = this._taskKey(candidate.chunkX, candidate.chunkZ);
            if (this._inFlight.has(key)) {
                this._inFlightCarried = Math.max(0, this._inFlightCarried - 1);
                continue;
            }
            const cacheKey = createWorldFieldChunkCacheKey(
                this._context.generationFingerprint,
                candidate.chunkX,
                candidate.chunkZ,
            );
            if (this._dbInFlight.has(cacheKey)) {
                this._dbInFlightCarried = Math.max(0, this._dbInFlightCarried - 1);
                continue;
            }
            return candidate;
        }
        return null;
    }

    /**
     * Следующая задача для build (worker/main). При активной базе задачи идут
     * только через её промахи; без базы — напрямую из `_tasks`.
     */
    private _takeNextTaskForBuild() {
        if (this._dbMissCursor < this._dbMissQueue.length) {
            const task = this._dbMissQueue[this._dbMissCursor++];
            if (this._dbMissCursor >= this._dbMissQueue.length) {
                this._dbMissQueue = [];
                this._dbMissCursor = 0;
            }
            return task;
        }
        // Пока база открывается, задачи ждут её (обычно 1–2 кадра), а не уходят
        // в build мимо lookup: иначе холодный старт пересчитывает уже
        // сохранённое окно. Отказ open снимает `opening` — путь снова прямой.
        const cache = this._persistentCache;
        if (cache && (cache.available || cache.opening)) return null;
        while (this._nextTaskIndex < this._tasks.length) {
            const candidate = this._tasks[this._nextTaskIndex++];
            const key = this._taskKey(candidate.chunkX, candidate.chunkZ);
            if (this._inFlight.has(key)) {
                this._inFlightCarried = Math.max(0, this._inFlightCarried - 1);
                continue;
            }
            return candidate;
        }
        return null;
    }

    private _dispatchToPersistentCache(cache: WorldFieldChunkPersistentCache, inFlightTarget: number) {
        let dispatched = 0;
        while (cache.lookupInFlight < inFlightTarget) {
            const task = this._takeNextTaskForLookup();
            if (!task) break;
            const cacheKey = createWorldFieldChunkCacheKey(
                this._context.generationFingerprint,
                task.chunkX,
                task.chunkZ,
            );
            if (!cache.lookup(cacheKey, this._context.generationFingerprint)) {
                // Отказ базы посреди dispatch: задача идёт в build напрямую.
                this._dbMissQueue.push(task);
                break;
            }
            this._dbInFlight.set(cacheKey, task);
            dispatched += 1;
        }
        if (dispatched > 0) cache.flushLookups();
        this._syncPendingMetric();
        return dispatched;
    }

    private _acceptPersistentResult(
        result: WorldFieldChunkPersistentLookupResult,
        options: WorldFieldGenerationAdvanceOptions,
    ) {
        const task = this._dbInFlight.get(result.cacheKey) ?? null;
        if (task) this._dbInFlight.delete(result.cacheKey);
        if (!result.record) {
            if (task) {
                this.metrics.persistentMisses += 1;
                this._dbMissQueue.push(task);
                this._syncPendingMetric();
            }
            return false;
        }
        const context = this._context;
        if (result.fingerprint !== context.generationFingerprint) {
            // Запись другого рецепта: не наша generation; задача (если была)
            // возвращается в build.
            if (task) {
                this._dbMissQueue.push(task);
                this._syncPendingMetric();
            }
            return false;
        }
        const chunk = WorldFieldChunkPersistentCache.unpackRecord(
            result.record,
            options.nextChunkRevision?.() ?? 0,
        );
        if (!chunk) {
            if (task) {
                this._dbMissQueue.push(task);
                this._syncPendingMetric();
            }
            return false;
        }
        if (task) {
            this.metrics.persistentHits += 1;
            options.onComplete?.(chunk, context, "persistent");
            this._syncPendingMetric();
            return true;
        }
        // Same-content, но cell больше не desired этим request: владелец кладёт
        // chunk в LRU (stale request revision), как detached результат worker-а.
        this.metrics.persistentDetached += 1;
        options.onComplete?.(chunk, {
            requestRevision: -1,
            generationRevision: context.generationRevision,
            generationFingerprint: context.generationFingerprint,
        }, "persistent");
        return false;
    }

    private _requeueInFlight(keys: readonly string[]) {
        const requeued: PendingTask[] = [];
        for (const key of keys) {
            const task = this._inFlight.get(key);
            if (!task) continue;
            this._inFlight.delete(key);
            requeued.push(task);
        }
        this._inFlightCarried = 0;
        if (requeued.length === 0) return;
        requeued.sort((a, b) => compareWorldFieldGenerationPriority(a, b, this._priorityContext));
        // Вернувшиеся cells идут первыми: они ближе всего к focus и уже были
        // выбраны планировщиком раньше оставшихся задач. Базу они уже прошли.
        const remainingMisses = this._dbMissQueue.slice(this._dbMissCursor);
        this._dbMissQueue = requeued.concat(remainingMisses);
        this._dbMissCursor = 0;
        this._syncPendingMetric();
    }

    private _dispatchToWorker(pool: WorldFieldChunkWorkerPool, inFlightTarget: number) {
        const createSpec = this._createJobSpec;
        if (!createSpec) return 0;
        let dispatched = 0;
        while (pool.inFlight < inFlightTarget) {
            const task = this._takeNextTaskForBuild();
            if (!task) break;
            const key = this._taskKey(task.chunkX, task.chunkZ);
            const suspended = this._suspendedJobs.get(key);
            if (suspended) {
                // Main-thread continuation не переносится в Worker: cell пересчитывается
                // целиком там, а частичный job отменяется.
                this._suspendedJobs.delete(key);
                if (!suspended.cancelled) {
                    suspended.cancel();
                    this.metrics.cancelledJobs += 1;
                }
            }
            const spec = createSpec(task.chunkX, task.chunkZ, this._context);
            if (!pool.enqueue(key, spec)) break;
            this._inFlight.set(key, task);
            this.metrics.workerDispatched += 1;
            dispatched += 1;
        }
        if (dispatched > 0) pool.flush();
        this._syncPendingMetric();
        return dispatched;
    }

    private _acceptWorkerResult(
        result: WorldFieldChunkWorkerResult,
        options: WorldFieldGenerationAdvanceOptions,
    ) {
        const context = this._context;
        if (result.generationRevision !== context.generationRevision
            || result.generationFingerprint !== context.generationFingerprint) {
            this.metrics.staleRejected += 1;
            return false;
        }
        const key = this._taskKey(result.chunkX, result.chunkZ);
        const inFlight = this._inFlight.has(key);
        if (!inFlight && result.requestRevision === context.requestRevision) {
            // Дубликат уже принятого результата того же request.
            this.metrics.staleRejected += 1;
            return false;
        }
        const chunk = unpackWorldFieldChunk(result);
        if (!chunk) {
            this.metrics.staleRejected += 1;
            if (inFlight) this._inFlight.delete(key);
            this._syncPendingMetric();
            return false;
        }
        if (inFlight) {
            this._inFlight.delete(key);
            this.metrics.built += 1;
            this.metrics.builtTotal += 1;
            this.metrics.workerAccepted += 1;
            options.onComplete?.(chunk, context, "built");
            this._syncPendingMetric();
            return true;
        }
        // Тот же content, но cell больше не desired этим request: владелец
        // получает chunk со stale request revision и кладёт его в LRU.
        this.metrics.workerDetached += 1;
        options.onComplete?.(chunk, {
            requestRevision: result.requestRevision,
            generationRevision: result.generationRevision,
            generationFingerprint: result.generationFingerprint,
        }, "built");
        return false;
    }

    private _ensureActiveJob() {
        if (this._activeJob) return true;
        const task = this._takeNextTaskForBuild();
        if (!task || !this._createJob) {
            this._syncPendingMetric();
            return false;
        }
        const key = this._taskKey(task.chunkX, task.chunkZ);
        const suspended = this._suspendedJobs.get(key) ?? null;
        if (suspended) this._suspendedJobs.delete(key);
        this._activeJob = suspended
            ?? this._createJob(task.chunkX, task.chunkZ, this._context);
        this._activeJobAcceptedRequestRevision = suspended
            ? this._context.requestRevision
            : this._activeJob.requestRevision;
        if (this._isJobStale(this._activeJob)) {
            this._rejectActiveJob();
            return false;
        }
        this._syncPendingMetric();
        return true;
    }

    private _isJobStale(job: WorldFieldGenerationJob) {
        return this._activeJobAcceptedRequestRevision !== this._context.requestRevision
            || job.generationRevision !== this._context.generationRevision
            || job.generationFingerprint !== this._context.generationFingerprint;
    }

    private _rejectActiveJob() {
        if (this._activeJob && !this._activeJob.cancelled) {
            this._activeJob.cancel();
            this.metrics.cancelledJobs += 1;
        }
        this.metrics.staleRejected += 1;
        this._activeJob = null;
        this._activeJobAcceptedRequestRevision = -1;
        this._syncPendingMetric();
    }

    private _dropCurrentWork(countAsStale = false) {
        // `metrics.pending` already counts every distinct unfinished canonical
        // task exactly once: untouched tasks plus the active task. Suspended
        // continuations still have their matching untouched task in `_tasks`,
        // so using the counter avoids an O(N) Set walk on discontinuity.
        const staleCount = countAsStale ? this.metrics.pending : 0;
        if (this._activeJob && !this._activeJob.cancelled) {
            this._activeJob.cancel();
            this.metrics.cancelledJobs += 1;
        }
        this._suspendedJobs.forEach(job => {
            if (job.cancelled) return;
            job.cancel();
            this.metrics.cancelledJobs += 1;
        });
        const pendingTasks = Math.max(0, this._tasks.length - this._nextTaskIndex);
        this.metrics.droppedTasks += pendingTasks;
        this.metrics.staleDropped += staleCount;
        this._activeJob = null;
        this._activeJobAcceptedRequestRevision = -1;
        this._suspendedJobs.clear();
        this._inFlight.clear();
        this._inFlightCarried = 0;
        this._workerPool?.dropAll();
        this._dbInFlight.clear();
        this._dbInFlightCarried = 0;
        this._dbMissQueue = [];
        this._dbMissCursor = 0;
        this._tasks = [];
        this._nextTaskIndex = 0;
        this.metrics.pending = 0;
    }

    private _replaceCurrentWork(desiredKeys: ReadonlySet<string>, mayCarryContent: boolean) {
        const carry = new Map<string, WorldFieldGenerationJob>();
        const staleKeys = new Set<string>();
        const retainOrCancel = (job: WorldFieldGenerationJob | null) => {
            if (!job) return;
            const key = this._taskKey(job.chunkX, job.chunkZ);
            if (
                mayCarryContent
                && desiredKeys.has(key)
                && !job.cancelled
                && !job.done
                && job.generationRevision === this._context.generationRevision
                && job.generationFingerprint === this._context.generationFingerprint
            ) {
                carry.set(key, job);
                return;
            }
            staleKeys.add(key);
            if (!job.cancelled) {
                job.cancel();
                this.metrics.cancelledJobs += 1;
            }
        };

        retainOrCancel(this._activeJob);
        this._suspendedJobs.forEach(retainOrCancel);

        // Worker in-flight: same-content desired cells остаются в полёте и
        // пропускаются при повторном dispatch; остальные снимаются с учёта —
        // их результат придёт как detached (LRU владельца) или stale.
        let carried = 0;
        this._inFlight.forEach((_task, key) => {
            if (mayCarryContent && desiredKeys.has(key)) {
                carried += 1;
                return;
            }
            this._inFlight.delete(key);
            staleKeys.add(key);
        });
        this._inFlightCarried = carried;

        // Persistent lookups: same-content desired остаются в полёте; промахи,
        // ещё не построенные, просто проходят базу заново из новых `_tasks`.
        let dbCarried = 0;
        this._dbInFlight.forEach((task, cacheKey) => {
            const key = this._taskKey(task.chunkX, task.chunkZ);
            if (mayCarryContent && desiredKeys.has(key)) {
                dbCarried += 1;
                return;
            }
            this._dbInFlight.delete(cacheKey);
            staleKeys.add(key);
        });
        this._dbInFlightCarried = dbCarried;
        this._dbMissQueue = [];
        this._dbMissCursor = 0;

        const pendingTasks = this._tasks.slice(this._nextTaskIndex);
        let droppedTasks = 0;
        pendingTasks.forEach(task => {
            const key = this._taskKey(task.chunkX, task.chunkZ);
            // A same-content desired task is recreated by the new request and
            // therefore is not stale. A content-revision change invalidates it
            // even when the canonical coordinate remains desired.
            if (mayCarryContent && desiredKeys.has(key)) return;
            droppedTasks += 1;
            staleKeys.add(key);
        });
        this.metrics.droppedTasks += droppedTasks;
        this.metrics.staleDropped += staleKeys.size;
        this._activeJob = null;
        this._activeJobAcceptedRequestRevision = -1;
        this._suspendedJobs.clear();
        carry.forEach((job, key) => this._suspendedJobs.set(key, job));
        this._tasks = [];
        this._nextTaskIndex = 0;
        this.metrics.pending = 0;
    }

    private _taskKey(chunkX: number, chunkZ: number) {
        return `${canonicalCoord(chunkX)}:${canonicalCoord(chunkZ)}`;
    }

    private _syncPendingMetric() {
        this.metrics.pending = Math.max(0, this._tasks.length - this._nextTaskIndex)
            + (this._activeJob ? 1 : 0)
            + Math.max(0, this._inFlight.size - this._inFlightCarried)
            + Math.max(0, this._dbInFlight.size - this._dbInFlightCarried)
            + Math.max(0, this._dbMissQueue.length - this._dbMissCursor);
    }
}
