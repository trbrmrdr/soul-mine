import { WorldFieldChunk } from "./WorldFieldChunk";
import type { WorldFieldChunkBuildStep } from "./WorldFieldChunkBuildJob";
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
        readonly discontinuity?: boolean;
        readonly createJob: (
            chunkX: number,
            chunkZ: number,
            context: WorldFieldGenerationTaskContext,
        ) => WorldFieldGenerationJob;
    };

export type WorldFieldGenerationAdvanceOptions = {
    readonly budgetMs: number;
    readonly sampleBatchSize?: number;
    readonly maxCompletedChunks?: number;
    readonly onComplete?: (
        chunk: WorldFieldChunk,
        context: WorldFieldGenerationTaskContext,
    ) => void;
};

export type WorldFieldGenerationQueueMetrics = {
    requested: number;
    built: number;
    pending: number;
    requestedTotal: number;
    builtTotal: number;
    cancelledJobs: number;
    droppedTasks: number;
    staleRejected: number;
    discontinuities: number;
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
const DIRECTION_EPSILON = 1e-8;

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
        staleRejected: 0,
        discontinuities: 0,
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
    private _estimatedMsPerSample = 0;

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
        return this._activeJob != null || this._nextTaskIndex < this._tasks.length;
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

        this._dropCurrentWork();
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

        const unique = new Map<string, PendingTask>();
        request.coords.forEach(coord => {
            const chunkX = canonicalCoord(coord.chunkX);
            const chunkZ = canonicalCoord(coord.chunkZ);
            const key = `${chunkX}:${chunkZ}`;
            if (!unique.has(key)) unique.set(key, { chunkX, chunkZ });
        });
        this._tasks = Array.from(unique.values());
        this._tasks.sort((a, b) => compareWorldFieldGenerationPriority(a, b, this._priorityContext));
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
        let processedSamples = 0;
        let completedChunks = 0;

        if (budgetMs > 0 && maxCompletedChunks > 0) {
            while (completedChunks < maxCompletedChunks && this.hasWork) {
                const beforeJob = this._now();
                const elapsedBefore = Math.max(0, beforeJob - startedAt);
                if (elapsedBefore >= budgetMs) break;
                if (!this._ensureActiveJob()) continue;
                const job = this._activeJob!;
                if (this._isJobStale(job)) {
                    this._rejectActiveJob();
                    continue;
                }

                const remainingMs = Math.max(0, budgetMs - elapsedBefore);
                const estimatedLimit = this._estimatedMsPerSample > 0
                    ? Math.max(1, Math.floor(remainingMs / this._estimatedMsPerSample))
                    : sampleBatchSize;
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
                    if (!chunk) {
                        this.metrics.staleRejected += 1;
                        this._syncPendingMetric();
                        continue;
                    }
                    completedChunks += 1;
                    this.metrics.built += 1;
                    this.metrics.builtTotal += 1;
                    options.onComplete?.(chunk, this._context);
                    this._syncPendingMetric();
                }

                if (Math.max(0, stepEndedAt - startedAt) >= budgetMs) break;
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

    clear() {
        this._dropCurrentWork();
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

    private _ensureActiveJob() {
        if (this._activeJob) return true;
        const task = this._tasks[this._nextTaskIndex++] ?? null;
        if (!task || !this._createJob) {
            this._syncPendingMetric();
            return false;
        }
        this._activeJob = this._createJob(task.chunkX, task.chunkZ, this._context);
        if (this._isJobStale(this._activeJob)) {
            this._rejectActiveJob();
            return false;
        }
        this._syncPendingMetric();
        return true;
    }

    private _isJobStale(job: WorldFieldGenerationJob) {
        return job.requestRevision !== this._context.requestRevision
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
        this._syncPendingMetric();
    }

    private _dropCurrentWork() {
        if (this._activeJob && !this._activeJob.cancelled) {
            this._activeJob.cancel();
            this.metrics.cancelledJobs += 1;
        }
        const pendingTasks = Math.max(0, this._tasks.length - this._nextTaskIndex);
        this.metrics.droppedTasks += pendingTasks;
        this._activeJob = null;
        this._tasks = [];
        this._nextTaskIndex = 0;
        this.metrics.pending = 0;
    }

    private _syncPendingMetric() {
        this.metrics.pending = Math.max(0, this._tasks.length - this._nextTaskIndex)
            + (this._activeJob ? 1 : 0);
    }
}
