export type AppInputSourceId = string;
export type AppInputActionId = string;

export type AppInputSourceOptions = {
    active?: boolean;
    priority?: number;
    exclusiveWhenActive?: boolean;
    releaseGraceMs?: number;
};

export type AppInputActionState = {
    held: boolean;
    value: number;
    pressId: number;
    releaseId: number;
    pressedAt: number;
    releasedAt: number;
    sourceId: AppInputSourceId | null;
};

export type AppInputSnapshot = {
    moveX: number;
    moveZ: number;
    lookYawDelta: number;
    lookPitchDelta: number;
    compositionPanXDelta: number;
    compositionPanYDelta: number;
    zoomDelta: number;
    moveSourceId: AppInputSourceId | null;
    lookSourceId: AppInputSourceId | null;
    compositionPanSourceId: AppInputSourceId | null;
    zoomSourceId: AppInputSourceId | null;
    revision: number;
    readonly actions: ReadonlyMap<AppInputActionId, AppInputActionState>;
    getAction(id: AppInputActionId): Readonly<AppInputActionState>;
};

export interface AppInputSourceHandle {
    readonly id: AppInputSourceId;
    setActive(active: boolean): void;
    setMove(x: number, z: number): void;
    addLookDelta(yawDelta: number, pitchDelta: number): void;
    addCompositionPanDelta(xDelta: number, yDelta: number): void;
    addZoomDelta(delta: number): void;
    setActionHeld(id: AppInputActionId, held: boolean, value?: number): void;
    pulseAction(id: AppInputActionId, value?: number): void;
    reset(): void;
    dispose(): void;
}

type SourceActionState = {
    held: boolean;
    value: number;
};

type InputSourceState = {
    id: AppInputSourceId;
    active: boolean;
    priority: number;
    exclusiveWhenActive: boolean;
    releaseGraceMs: number;
    moveX: number;
    moveZ: number;
    moveActivityAt: number;
    lookYawDelta: number;
    lookPitchDelta: number;
    lookActivityAt: number;
    compositionPanXDelta: number;
    compositionPanYDelta: number;
    compositionPanActivityAt: number;
    zoomDelta: number;
    zoomActivityAt: number;
    actions: Map<AppInputActionId, SourceActionState>;
};

const EMPTY_ACTION: Readonly<AppInputActionState> = Object.freeze({
    held: false,
    value: 0,
    pressId: 0,
    releaseId: 0,
    pressedAt: -Infinity,
    releasedAt: -Infinity,
    sourceId: null,
});

function nowMs() {
    return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function finite(value: number, fallback = 0) {
    return Number.isFinite(value) ? value : fallback;
}

function clampUnit(value: number) {
    return Math.max(-1, Math.min(1, finite(value)));
}

function clampActionValue(value: number) {
    return Math.max(0, Math.min(1, finite(value, 1)));
}

/**
 * Объединяет событийные источники ввода в один стабильный frame snapshot.
 * Router не создаёт DOM и не создаёт новые frame/action-объекты в sample().
 */
export class AppInputRouter {
    private readonly _sources = new Map<AppInputSourceId, InputSourceState>();
    private readonly _actions = new Map<AppInputActionId, AppInputActionState>();
    private readonly _resetListeners = new Set<() => void>();
    private readonly _snapshot: AppInputSnapshot;
    private _disposed = false;

    constructor() {
        const owner = this;
        this._snapshot = {
            moveX: 0,
            moveZ: 0,
            lookYawDelta: 0,
            lookPitchDelta: 0,
            compositionPanXDelta: 0,
            compositionPanYDelta: 0,
            zoomDelta: 0,
            moveSourceId: null,
            lookSourceId: null,
            compositionPanSourceId: null,
            zoomSourceId: null,
            revision: 0,
            actions: this._actions,
            getAction(id: AppInputActionId) {
                return owner._actions.get(id) ?? EMPTY_ACTION;
            },
        };
    }

    registerSource(id: AppInputSourceId, options: AppInputSourceOptions = {}): AppInputSourceHandle {
        if (this._disposed) throw new Error("AppInputRouter is disposed");
        if (!id) throw new Error("AppInputRouter source id is required");
        if (this._sources.has(id)) throw new Error(`AppInputRouter source already exists: ${id}`);

        const source: InputSourceState = {
            id,
            active: options.active !== false,
            priority: finite(options.priority ?? 0),
            exclusiveWhenActive: options.exclusiveWhenActive === true,
            releaseGraceMs: Math.max(0, finite(options.releaseGraceMs ?? 90)),
            moveX: 0,
            moveZ: 0,
            moveActivityAt: -Infinity,
            lookYawDelta: 0,
            lookPitchDelta: 0,
            lookActivityAt: -Infinity,
            compositionPanXDelta: 0,
            compositionPanYDelta: 0,
            compositionPanActivityAt: -Infinity,
            zoomDelta: 0,
            zoomActivityAt: -Infinity,
            actions: new Map<AppInputActionId, SourceActionState>(),
        };
        this._sources.set(id, source);
        return new RouterSourceHandle(this, id);
    }

    sample(time = nowMs()): Readonly<AppInputSnapshot> {
        const frame = this._snapshot;
        if (this._disposed) return frame;

        const now = finite(time, nowMs());
        const moveOwner = this._pickMoveOwner(now);
        const lookOwner = this._pickDeltaOwner("look");
        const compositionPanOwner = this._pickDeltaOwner("compositionPan");
        const zoomOwner = this._pickDeltaOwner("zoom");

        frame.moveX = moveOwner?.moveX ?? 0;
        frame.moveZ = moveOwner?.moveZ ?? 0;
        frame.moveSourceId = moveOwner?.id ?? null;
        frame.lookYawDelta = lookOwner?.lookYawDelta ?? 0;
        frame.lookPitchDelta = lookOwner?.lookPitchDelta ?? 0;
        frame.lookSourceId = lookOwner?.id ?? null;
        frame.compositionPanXDelta = compositionPanOwner?.compositionPanXDelta ?? 0;
        frame.compositionPanYDelta = compositionPanOwner?.compositionPanYDelta ?? 0;
        frame.compositionPanSourceId = compositionPanOwner?.id ?? null;
        frame.zoomDelta = zoomOwner?.zoomDelta ?? 0;
        frame.zoomSourceId = zoomOwner?.id ?? null;
        frame.revision += 1;

        this._resolveActions();
        this._consumeDeltas();
        return frame;
    }

    get snapshot(): Readonly<AppInputSnapshot> {
        return this._snapshot;
    }

    getAction(id: AppInputActionId) {
        return this._actions.get(id) ?? EMPTY_ACTION;
    }

    resetAll() {
        this._sources.forEach((source) => this._resetSource(source));
        this._neutralizeSnapshot();
        this._resolveActions();
        this._resetListeners.forEach((listener) => listener());
    }

    subscribeReset(listener: () => void) {
        if (this._disposed) return () => {};
        this._resetListeners.add(listener);
        return () => this._resetListeners.delete(listener);
    }

    dispose() {
        if (this._disposed) return;
        this.resetAll();
        this._disposed = true;
        this._resetListeners.clear();
        this._sources.clear();
    }

    /** @internal */
    _setSourceActive(id: AppInputSourceId, active: boolean) {
        const source = this._sources.get(id);
        if (!source || source.active === active) return;
        if (!active) this._resetSource(source);
        source.active = active;
    }

    /** @internal */
    _setMove(id: AppInputSourceId, x: number, z: number) {
        const source = this._sources.get(id);
        if (!source) return;
        const nextX = clampUnit(x);
        const nextZ = clampUnit(z);
        if (source.moveX === nextX && source.moveZ === nextZ) return;
        source.moveX = nextX;
        source.moveZ = nextZ;
        source.moveActivityAt = nowMs();
    }

    /** @internal */
    _addLookDelta(id: AppInputSourceId, yawDelta: number, pitchDelta: number) {
        const source = this._sources.get(id);
        if (!source || !source.active) return;
        const yaw = finite(yawDelta);
        const pitch = finite(pitchDelta);
        if (Math.abs(yaw) <= 0.0000001 && Math.abs(pitch) <= 0.0000001) return;
        source.lookYawDelta += yaw;
        source.lookPitchDelta += pitch;
        source.lookActivityAt = nowMs();
    }

    /** @internal */
    _addCompositionPanDelta(id: AppInputSourceId, xDelta: number, yDelta: number) {
        const source = this._sources.get(id);
        if (!source || !source.active) return;
        const x = finite(xDelta);
        const y = finite(yDelta);
        if (Math.abs(x) <= 0.0000001 && Math.abs(y) <= 0.0000001) return;
        source.compositionPanXDelta += x;
        source.compositionPanYDelta += y;
        source.compositionPanActivityAt = nowMs();
    }

    /** @internal */
    _addZoomDelta(id: AppInputSourceId, delta: number) {
        const source = this._sources.get(id);
        if (!source || !source.active) return;
        const safeDelta = finite(delta);
        if (Math.abs(safeDelta) <= 0.0000001) return;
        source.zoomDelta += safeDelta;
        source.zoomActivityAt = nowMs();
    }

    /** @internal */
    _setActionHeld(id: AppInputSourceId, actionId: AppInputActionId, held: boolean, value = 1) {
        const source = this._sources.get(id);
        if (!source || !actionId) return;
        const state = this._ensureSourceAction(source, actionId);
        const nextHeld = held === true;
        const nextValue = nextHeld ? clampActionValue(value) : 0;
        if (state.held === nextHeld && state.value === nextValue) return;

        const changedEdge = state.held !== nextHeld;
        state.held = nextHeld;
        state.value = nextValue;
        if (!changedEdge || !this._isSourceEventEligible(source)) return;

        const resolved = this._ensureResolvedAction(actionId);
        if (nextHeld) {
            resolved.pressId += 1;
            resolved.pressedAt = nowMs();
        } else {
            resolved.releaseId += 1;
            resolved.releasedAt = nowMs();
        }
        resolved.sourceId = source.id;
    }

    /** @internal */
    _pulseAction(id: AppInputSourceId, actionId: AppInputActionId, value = 1) {
        const source = this._sources.get(id);
        if (!source || !actionId || !this._isSourceEventEligible(source)) return;
        this._ensureSourceAction(source, actionId);
        const resolved = this._ensureResolvedAction(actionId);
        resolved.pressId += 1;
        resolved.pressedAt = nowMs();
        resolved.value = Math.max(resolved.value, clampActionValue(value));
        resolved.sourceId = source.id;
    }

    /** @internal */
    _resetSourceById(id: AppInputSourceId) {
        const source = this._sources.get(id);
        if (source) this._resetSource(source);
    }

    /** @internal */
    _disposeSource(id: AppInputSourceId) {
        const source = this._sources.get(id);
        if (!source) return;
        this._resetSource(source);
        this._sources.delete(id);
        this._resolveActions();
    }

    private _pickMoveOwner(now: number) {
        let owner: InputSourceState | null = null;
        for (const source of this._sources.values()) {
            if (!this._isSourceEligible(source)) continue;
            const moving = Math.abs(source.moveX) > 0.0001 || Math.abs(source.moveZ) > 0.0001;
            if (!moving && now - source.moveActivityAt > source.releaseGraceMs) continue;
            if (this._isBetterOwner(source, owner, source.moveActivityAt, owner?.moveActivityAt ?? -Infinity)) {
                owner = source;
            }
        }
        return owner;
    }

    private _pickDeltaOwner(channel: "look" | "compositionPan" | "zoom") {
        let owner: InputSourceState | null = null;
        for (const source of this._sources.values()) {
            if (!this._isSourceEligible(source)) continue;
            const hasDelta = channel === "look"
                ? Math.abs(source.lookYawDelta) > 0.0000001 || Math.abs(source.lookPitchDelta) > 0.0000001
                : channel === "compositionPan"
                    ? Math.abs(source.compositionPanXDelta) > 0.0000001
                        || Math.abs(source.compositionPanYDelta) > 0.0000001
                    : Math.abs(source.zoomDelta) > 0.0000001;
            if (!hasDelta) continue;
            const sourceTime = channel === "look"
                ? source.lookActivityAt
                : channel === "compositionPan"
                    ? source.compositionPanActivityAt
                    : source.zoomActivityAt;
            const ownerTime = owner
                ? channel === "look"
                    ? owner.lookActivityAt
                    : channel === "compositionPan"
                        ? owner.compositionPanActivityAt
                        : owner.zoomActivityAt
                : -Infinity;
            if (this._isBetterOwner(source, owner, sourceTime, ownerTime)) owner = source;
        }
        return owner;
    }

    private _isBetterOwner(
        source: InputSourceState,
        owner: InputSourceState | null,
        sourceActivityAt: number,
        ownerActivityAt: number,
    ) {
        if (!owner) return true;
        if (source.priority !== owner.priority) return source.priority > owner.priority;
        return sourceActivityAt > ownerActivityAt;
    }

    private _resolveActions() {
        this._actions.forEach((action) => {
            action.held = false;
            action.value = 0;
            if (action.pressId === 0 && action.releaseId === 0) action.sourceId = null;
        });

        for (const source of this._sources.values()) {
            if (!this._isSourceEligible(source)) continue;
            source.actions.forEach((sourceAction, actionId) => {
                if (!sourceAction.held) return;
                const resolved = this._ensureResolvedAction(actionId);
                if (!resolved.held || sourceAction.value >= resolved.value) {
                    resolved.held = true;
                    resolved.value = sourceAction.value;
                    resolved.sourceId = source.id;
                }
            });
        }
    }

    private _consumeDeltas() {
        this._sources.forEach((source) => {
            source.lookYawDelta = 0;
            source.lookPitchDelta = 0;
            source.compositionPanXDelta = 0;
            source.compositionPanYDelta = 0;
            source.zoomDelta = 0;
        });
    }

    private _resetSource(source: InputSourceState) {
        source.moveX = 0;
        source.moveZ = 0;
        source.moveActivityAt = -Infinity;
        source.lookYawDelta = 0;
        source.lookPitchDelta = 0;
        source.lookActivityAt = -Infinity;
        source.compositionPanXDelta = 0;
        source.compositionPanYDelta = 0;
        source.compositionPanActivityAt = -Infinity;
        source.zoomDelta = 0;
        source.zoomActivityAt = -Infinity;
        source.actions.forEach((state, actionId) => {
            if (!state.held) {
                state.value = 0;
                return;
            }
            state.held = false;
            state.value = 0;
            if (!this._isSourceEventEligible(source)) return;
            const resolved = this._ensureResolvedAction(actionId);
            resolved.releaseId += 1;
            resolved.releasedAt = nowMs();
            resolved.sourceId = source.id;
        });
    }

    private _neutralizeSnapshot() {
        this._snapshot.moveX = 0;
        this._snapshot.moveZ = 0;
        this._snapshot.lookYawDelta = 0;
        this._snapshot.lookPitchDelta = 0;
        this._snapshot.compositionPanXDelta = 0;
        this._snapshot.compositionPanYDelta = 0;
        this._snapshot.zoomDelta = 0;
        this._snapshot.moveSourceId = null;
        this._snapshot.lookSourceId = null;
        this._snapshot.compositionPanSourceId = null;
        this._snapshot.zoomSourceId = null;
    }

    private _ensureSourceAction(source: InputSourceState, id: AppInputActionId) {
        let state = source.actions.get(id);
        if (!state) {
            state = { held: false, value: 0 };
            source.actions.set(id, state);
        }
        this._ensureResolvedAction(id);
        return state;
    }

    private _ensureResolvedAction(id: AppInputActionId) {
        let state = this._actions.get(id);
        if (!state) {
            state = {
                held: false,
                value: 0,
                pressId: 0,
                releaseId: 0,
                pressedAt: -Infinity,
                releasedAt: -Infinity,
                sourceId: null,
            };
            this._actions.set(id, state);
        }
        return state;
    }

    private _isSourceEligible(source: InputSourceState) {
        if (!source.active) return false;
        let hasExclusive = false;
        for (const candidate of this._sources.values()) {
            if (candidate.active && candidate.exclusiveWhenActive) {
                hasExclusive = true;
                break;
            }
        }
        return !hasExclusive || source.exclusiveWhenActive;
    }

    private _isSourceEventEligible(source: InputSourceState) {
        return this._isSourceEligible(source);
    }
}

class RouterSourceHandle implements AppInputSourceHandle {
    private _disposed = false;

    constructor(
        private readonly _router: AppInputRouter,
        readonly id: AppInputSourceId,
    ) {}

    setActive(active: boolean) {
        if (!this._disposed) this._router._setSourceActive(this.id, active === true);
    }

    setMove(x: number, z: number) {
        if (!this._disposed) this._router._setMove(this.id, x, z);
    }

    addLookDelta(yawDelta: number, pitchDelta: number) {
        if (!this._disposed) this._router._addLookDelta(this.id, yawDelta, pitchDelta);
    }

    addCompositionPanDelta(xDelta: number, yDelta: number) {
        if (!this._disposed) this._router._addCompositionPanDelta(this.id, xDelta, yDelta);
    }

    addZoomDelta(delta: number) {
        if (!this._disposed) this._router._addZoomDelta(this.id, delta);
    }

    setActionHeld(id: AppInputActionId, held: boolean, value = 1) {
        if (!this._disposed) this._router._setActionHeld(this.id, id, held, value);
    }

    pulseAction(id: AppInputActionId, value = 1) {
        if (!this._disposed) this._router._pulseAction(this.id, id, value);
    }

    reset() {
        if (!this._disposed) this._router._resetSourceById(this.id);
    }

    dispose() {
        if (this._disposed) return;
        this._disposed = true;
        this._router._disposeSource(this.id);
    }
}

export default AppInputRouter;
