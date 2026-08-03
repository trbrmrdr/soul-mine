export const WORLD_FIELD_GENERATION_LOADER_TASK_ID = "sunfly.world-field-generation";
export const WORLD_FIELD_GENERATION_LOADER_LABEL = "World generation";

export type WorldFieldGenerationLoaderApi = {
    backgroundStart?: (id: string, label?: string) => unknown;
    backgroundProgress?: (id: string, label: string | undefined, progress: number) => unknown;
    backgroundDone?: (id: string) => unknown;
};

export type WorldFieldGenerationLoaderState = {
    /** Generation/request revision. Progress is monotonic only within one revision. */
    revision: number | string;
    pending: number;
    completed: number;
    total: number;
    enabled?: boolean;
    label?: string;
};

export type WorldFieldGenerationLoaderOptions = {
    taskId?: string;
    label?: string;
    getApi?: () => WorldFieldGenerationLoaderApi | null | undefined;
};

const getGlobalLoaderApi = (): WorldFieldGenerationLoaderApi | undefined => (
    (globalThis as { SoulmineLoader?: WorldFieldGenerationLoaderApi }).SoulmineLoader
);

const finiteCount = (value: unknown) => {
    const count = Number(value);
    return Number.isFinite(count) ? Math.max(0, count) : 0;
};

const progressFromState = (state: WorldFieldGenerationLoaderState) => {
    const total = finiteCount(state.total);
    if (total <= 0) return 0;
    return Math.max(0, Math.min(1, finiteCount(state.completed) / total));
};

const safelyCall = (callback: (() => unknown) | null | undefined) => {
    if (!callback) return false;
    try {
        callback();
        return true;
    } catch {
        // Loader observability must never stop deterministic world generation.
        return false;
    }
};

/**
 * Stable lifecycle bridge between the WorldField queue and optional
 * `globalThis.SoulmineLoader`. The bridge owns no scheduling state and creates no
 * overlay. Call `update` with the queue's already-published metrics snapshot.
 */
export class WorldFieldGenerationLoader {
    readonly taskId: string;
    readonly defaultLabel: string;

    private readonly _getApi: () => WorldFieldGenerationLoaderApi | null | undefined;
    private _active = false;
    private _disposed = false;
    private _revision: number | string | null = null;
    private _lastProgress = 0;
    private _label: string;
    private _api: WorldFieldGenerationLoaderApi | null = null;
    private _registered = false;

    constructor(options: WorldFieldGenerationLoaderOptions = {}) {
        this.taskId = options.taskId ?? WORLD_FIELD_GENERATION_LOADER_TASK_ID;
        this.defaultLabel = options.label ?? WORLD_FIELD_GENERATION_LOADER_LABEL;
        this._label = this.defaultLabel;
        this._getApi = options.getApi ?? getGlobalLoaderApi;
    }

    get active() {
        return this._active;
    }

    get revision() {
        return this._revision;
    }

    get progress() {
        return this._lastProgress;
    }

    update(state: WorldFieldGenerationLoaderState) {
        if (this._disposed) return;
        const shouldRun = state.enabled !== false && finiteCount(state.pending) > 0;
        if (!shouldRun) {
            this._finish();
            return;
        }

        const revisionChanged = this._active && !Object.is(this._revision, state.revision);
        if (revisionChanged) this._finish();
        if (!this._active) this._begin(state);

        const nextProgress = Math.max(this._lastProgress, progressFromState(state));
        const label = state.label ?? this.defaultLabel;
        const labelChanged = label !== this._label;
        this._label = label;

        // SoulmineLoader may be installed after WorldField construction. Attach
        // lazily without creating a second task id or resetting queue progress.
        if (!this._registered) this._attachApi();
        if (nextProgress > this._lastProgress || labelChanged) {
            this._lastProgress = nextProgress;
            this._publishProgress();
        }
    }

    disable() {
        if (this._disposed) return;
        this._finish();
    }

    dispose() {
        if (this._disposed) return;
        this._finish();
        this._disposed = true;
    }

    private _begin(state: WorldFieldGenerationLoaderState) {
        this._active = true;
        this._revision = state.revision;
        this._lastProgress = progressFromState(state);
        this._label = state.label ?? this.defaultLabel;
        this._attachApi();
    }

    private _attachApi() {
        if (!this._active || this._registered) return;
        const api = this._getApi() ?? null;
        // Never open a manual task that this adapter cannot close again.
        if (!api?.backgroundDone) return;
        this._api = api;

        const started = safelyCall(api.backgroundStart
            ? () => api.backgroundStart?.(this.taskId, this._label)
            : null);
        const progressed = safelyCall(api.backgroundProgress
            ? () => api.backgroundProgress?.(this.taskId, this._label, this._lastProgress)
            : null);
        // In the canonical loader `backgroundProgress` also registers the task,
        // so either successful method requires a matching backgroundDone.
        this._registered = started || progressed;
    }

    private _publishProgress() {
        const api = this._api;
        if (!this._registered || !api?.backgroundProgress) return;
        safelyCall(() => api.backgroundProgress?.(
            this.taskId,
            this._label,
            this._lastProgress,
        ));
    }

    private _finish() {
        if (!this._active) return;
        const api = this._api;
        if (this._registered && api?.backgroundDone) {
            safelyCall(() => api.backgroundDone?.(this.taskId));
        }
        this._active = false;
        this._revision = null;
        this._lastProgress = 0;
        this._label = this.defaultLabel;
        this._api = null;
        this._registered = false;
    }
}
