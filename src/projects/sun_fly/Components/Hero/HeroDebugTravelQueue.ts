import { Vector3 } from "three";

import { resolveHeroDebugTravelStep } from "./HeroMotionSubsteps";

export type HeroDebugTravelPrepareInput = {
    delta: number;
    cruiseSpeed: number;
    boostMultiplier: number;
    sampleSpacing: number;
};

export type HeroDebugTravelVectorSnapshot = Readonly<{
    x: number;
    y: number;
    z: number;
}>;

export type HeroDebugTravelQueueSnapshot = Readonly<{
    pendingDelta: HeroDebugTravelVectorSnapshot;
    frameVelocity: HeroDebugTravelVectorSnapshot;
    pendingDistance: number;
    pointerActive: boolean;
    frameActive: boolean;
}>;

const PENDING_DISTANCE_EPSILON = 0.00001;
const PENDING_SNAP_EPSILON_SQ = 0.0000000001;

/**
 * Runtime-only queue for speed-limited Debug Map travel.
 *
 * This class owns no config and never applies movement. The Hero simulation
 * consumes `frameVelocity`; canonical navigation may instead atomically flush
 * the still-pending remainder and decide how to apply it.
 */
export class HeroDebugTravelQueue {
    private readonly _pendingDelta = new Vector3();
    private readonly _frameVelocity = new Vector3();
    private _pointerActive = false;
    private _frameActive = false;

    /**
     * Compatibility input used by the existing Debug Map bridge. Horizontal
     * deltas accumulate; pointer activity is the state of the latest frame.
     */
    setFrame(delta: Vector3, pointerActive: boolean) {
        this._pendingDelta.add(delta);
        this._pendingDelta.y = 0;
        this._pointerActive = pointerActive;
    }

    /**
     * Advances at the existing bounded travel rate and exposes this frame's
     * simulation velocity. A released pointer may intentionally drain pending
     * travel until an owner explicitly cancels or flushes the queue.
     */
    prepareFrame(input: HeroDebugTravelPrepareInput) {
        const pendingDistance = this._pendingDelta.length();
        const hasDelta = pendingDistance > PENDING_DISTANCE_EPSILON;
        this._frameActive = this._pointerActive || hasDelta;

        if (hasDelta) {
            const simulatedDelta = Math.max(
                0.0001,
                Math.min(0.1, Number(input.delta) || 0),
            );
            const stepDistance = resolveHeroDebugTravelStep({
                pendingDistance,
                delta: simulatedDelta,
                cruiseSpeed: input.cruiseSpeed,
                boostMultiplier: input.boostMultiplier,
                sampleSpacing: input.sampleSpacing,
            });
            this._frameVelocity
                .copy(this._pendingDelta)
                .multiplyScalar(stepDistance / pendingDistance / simulatedDelta);
            this._pendingDelta.addScaledVector(
                this._frameVelocity,
                -simulatedDelta,
            );
            if (this._pendingDelta.lengthSq() <= PENDING_SNAP_EPSILON_SQ) {
                this._pendingDelta.set(0, 0, 0);
            }
        } else {
            this._frameVelocity.set(0, 0, 0);
            this._pendingDelta.set(0, 0, 0);
        }

        return this._frameActive;
    }

    /**
     * Cancels all queued and current-frame Debug Map travel immediately.
     */
    cancel() {
        this.clear();
    }

    /**
     * Atomically transfers the unconsumed pending remainder to `out`, then
     * clears pending, velocity, pointer, and frame state. It never moves Hero.
     */
    flush(out: Vector3) {
        out.copy(this._pendingDelta);
        const hadPending = out.x !== 0 || out.y !== 0 || out.z !== 0;
        this.clear();
        return hadPending;
    }

    /**
     * Neutral reset primitive used by teleport/reset transactions.
     */
    clear() {
        this._pendingDelta.set(0, 0, 0);
        this._frameVelocity.set(0, 0, 0);
        this._pointerActive = false;
        this._frameActive = false;
    }

    get frameActive() {
        return this._frameActive;
    }

    /**
     * Simulation-only view. Callers must treat the queue-owned vector as
     * read-only; external diagnostics use `getSnapshot()` instead.
     */
    get frameVelocity() {
        return this._frameVelocity;
    }

    getSnapshot(): HeroDebugTravelQueueSnapshot {
        return Object.freeze({
            pendingDelta: Object.freeze({
                x: this._pendingDelta.x,
                y: this._pendingDelta.y,
                z: this._pendingDelta.z,
            }),
            frameVelocity: Object.freeze({
                x: this._frameVelocity.x,
                y: this._frameVelocity.y,
                z: this._frameVelocity.z,
            }),
            pendingDistance: this._pendingDelta.length(),
            pointerActive: this._pointerActive,
            frameActive: this._frameActive,
        });
    }
}
