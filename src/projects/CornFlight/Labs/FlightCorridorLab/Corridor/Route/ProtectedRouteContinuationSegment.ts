import * as THREE from "three";
import {
    QuinticHermiteVector3Evaluator,
    type MutableQuinticVector3Sample,
    type ReadonlyVector3Like,
} from "../../../../../../base/world-flow/Trajectory/QuinticHermite";
import type { CorridorCenterlineSampler } from "../CorridorTypes";

const EPSILON = 0.000001;
const GUARD_EPSILON = 0.001;
const DEFAULT_ARC_LENGTH_SAMPLES = 96;
const DEFAULT_MAX_ARC_LENGTH_SAMPLES = 512;

export type RouteKinematicBoundary = {
    position: ReadonlyVector3Like;
    velocity: ReadonlyVector3Like;
    acceleration: ReadonlyVector3Like;
};

export type ProtectedRouteContinuationInput = {
    /** Фактическая P/V/A активного движения в момент построения продолжения. */
    start: RouteKinematicBoundary;
    /** Желаемая P/V/A первого разрешённого join нового маршрута. */
    join: RouteKinematicBoundary;
    durationSeconds: number;
    /** Минимальная длина защищённого участка до единственного нового join. */
    joinGuardDistance: number;
    /**
     * Не сдвигать переданную join-position. Используется composite sampler,
     * когда join уже выбран на готовом route и обязан совпасть с ним точно.
     */
    preserveJoinPosition?: boolean;
    arcLengthSamples?: number;
};

export class RouteKinematicSample implements MutableQuinticVector3Sample {
    readonly position = new THREE.Vector3();
    readonly velocity = new THREE.Vector3();
    readonly acceleration = new THREE.Vector3();

    copy(source: RouteKinematicBoundary) {
        copyFiniteVector(this.position, source.position);
        copyFiniteVector(this.velocity, source.velocity);
        copyFiniteVector(this.acceleration, source.acceleration);
        return this;
    }
}

/**
 * Один C2-сегмент между фактической кинематической границей и первым join.
 * Внутренних узлов у сегмента нет: новый маршрут может присоединяться только
 * в `joinDistance`, который всегда лежит за `joinGuardDistance`.
 */
export class ProtectedRouteContinuationSegment implements CorridorCenterlineSampler {
    readonly closed = false;
    readonly start = new RouteKinematicSample();
    readonly join = new RouteKinematicSample();
    readonly knotCount = 2;
    length = 0;
    joinDistance = 0;
    joinGuardDistance = 0;
    durationSeconds = 1;
    revision = 0;

    private readonly _evaluator = new QuinticHermiteVector3Evaluator();
    private readonly _arcLengths: Float64Array;
    private readonly _arcElapsed: Float64Array;
    private _arcSampleCount = DEFAULT_ARC_LENGTH_SAMPLES;
    private readonly _previous = new RouteKinematicSample();
    private readonly _current = new RouteKinematicSample();
    private readonly _distanceSample = new RouteKinematicSample();
    private readonly _forward = new THREE.Vector3(0, 0, 1);
    private readonly _joinOffset = new THREE.Vector3();

    constructor(maxArcLengthSamples = DEFAULT_MAX_ARC_LENGTH_SAMPLES) {
        const capacity = Math.max(
            DEFAULT_ARC_LENGTH_SAMPLES,
            Math.floor(finite(maxArcLengthSamples, DEFAULT_MAX_ARC_LENGTH_SAMPLES)),
        );
        this._arcLengths = new Float64Array(capacity + 1);
        this._arcElapsed = new Float64Array(capacity + 1);
    }

    configure(input: ProtectedRouteContinuationInput) {
        this.start.copy(input.start);
        this.join.copy(input.join);
        this.durationSeconds = Math.max(EPSILON, finite(input.durationSeconds, 1));
        this.joinGuardDistance = Math.max(0, finite(input.joinGuardDistance, 0));
        this._arcSampleCount = THREE.MathUtils.clamp(
            Math.floor(finite(input.arcLengthSamples ?? DEFAULT_ARC_LENGTH_SAMPLES, DEFAULT_ARC_LENGTH_SAMPLES)),
            16,
            this._arcLengths.length - 1,
        );

        this._resolveForward();
        this._joinOffset.copy(this.join.position).sub(this.start.position);
        const forwardDistance = this._joinOffset.dot(this._forward);
        if (!input.preserveJoinPosition && forwardDistance < this.joinGuardDistance) {
            this.join.position.addScaledVector(
                this._forward,
                this.joinGuardDistance - forwardDistance + GUARD_EPSILON,
            );
        }

        this._evaluator.configure(this.start, this.join, this.durationSeconds);
        this._rebuildArcLengths();
        this.joinDistance = this.length;
        this.revision += 1;
        return this;
    }

    sampleElapsed(elapsedSeconds: number, target: MutableQuinticVector3Sample) {
        return this._evaluator.sampleElapsed(elapsedSeconds, target);
    }

    sampleNormalized(normalizedTime: number, target: MutableQuinticVector3Sample) {
        return this._evaluator.sampleNormalized(normalizedTime, target);
    }

    /** Distance-based adapter для Corridor motion без создания временных state. */
    sampleDistance(distance: number, target: MutableQuinticVector3Sample) {
        if (!Number.isFinite(distance) || distance <= 0) {
            return this._evaluator.sampleElapsed(0, target);
        }
        if (distance >= this.length) {
            return this._evaluator.sampleElapsed(this.durationSeconds, target);
        }

        let low = 0;
        let high = this._arcSampleCount;
        while (low < high) {
            const middle = (low + high) >>> 1;
            if (this._arcLengths[middle] < distance) low = middle + 1;
            else high = middle;
        }
        const upper = Math.min(this._arcSampleCount, low);
        const lower = Math.max(0, upper - 1);
        const lowerDistance = this._arcLengths[lower];
        const distanceRange = Math.max(EPSILON, this._arcLengths[upper] - lowerDistance);
        const mix = (distance - lowerDistance) / distanceRange;
        const elapsed = THREE.MathUtils.lerp(this._arcElapsed[lower], this._arcElapsed[upper], mix);
        return this._evaluator.sampleElapsed(elapsed, target);
    }

    sampleCenterline(distance: number, position: THREE.Vector3, tangent: THREE.Vector3) {
        this.sampleDistance(distance, this._distanceSample);
        position.copy(this._distanceSample.position);
        tangent.copy(this._distanceSample.velocity);
        if (tangent.lengthSq() < EPSILON) tangent.copy(this._forward);
        else tangent.normalize();
    }

    /** Пишет только start и join; внутренних knot/anchor у сегмента нет. */
    copyKnotDistancesTo(target: ArrayLike<number> & { [index: number]: number }, offset = 0) {
        if (target.length < offset + this.knotCount) {
            throw new Error("ProtectedRouteContinuationSegment.copyKnotDistancesTo: буфер слишком мал");
        }
        target[offset] = 0;
        target[offset + 1] = this.joinDistance;
        return this.knotCount;
    }

    private _resolveForward() {
        this._forward.copy(this.start.velocity);
        if (this._forward.lengthSq() < EPSILON) {
            this._forward.copy(this.join.position).sub(this.start.position);
        }
        if (this._forward.lengthSq() < EPSILON) this._forward.copy(this.join.velocity);
        if (this._forward.lengthSq() < EPSILON) this._forward.set(0, 0, 1);
        this._forward.normalize();
    }

    private _rebuildArcLengths() {
        this._arcLengths[0] = 0;
        this._arcElapsed[0] = 0;
        this._evaluator.sampleElapsed(0, this._previous);
        let total = 0;
        for (let index = 1; index <= this._arcSampleCount; index += 1) {
            const elapsed = this.durationSeconds * index / this._arcSampleCount;
            this._evaluator.sampleElapsed(elapsed, this._current);
            total += this._current.position.distanceTo(this._previous.position);
            this._arcLengths[index] = total;
            this._arcElapsed[index] = elapsed;
            this._previous.position.copy(this._current.position);
        }
        this.length = Math.max(EPSILON, total);
    }
}

function finite(value: number, fallback: number) {
    return Number.isFinite(value) ? value : fallback;
}

function copyFiniteVector(target: THREE.Vector3, source: ReadonlyVector3Like) {
    target.set(
        finite(source.x, 0),
        finite(source.y, 0),
        finite(source.z, 0),
    );
    return target;
}
