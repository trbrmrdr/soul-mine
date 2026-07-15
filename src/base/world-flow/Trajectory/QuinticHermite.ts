export const MIN_QUINTIC_DURATION_SECONDS = 0.000001;

export type QuinticScalarState = {
    position: number;
    velocity: number;
    acceleration: number;
};

export type MutableQuinticScalarSample = QuinticScalarState;

export type ReadonlyVector3Like = {
    readonly x: number;
    readonly y: number;
    readonly z: number;
};

export type MutableVector3Like = {
    x: number;
    y: number;
    z: number;
};

export type QuinticVector3State = {
    position: ReadonlyVector3Like;
    velocity: ReadonlyVector3Like;
    acceleration: ReadonlyVector3Like;
};

export type MutableQuinticVector3Sample = {
    position: MutableVector3Like;
    velocity: MutableVector3Like;
    acceleration: MutableVector3Like;
};

function finiteOrZero(value: number) {
    return Number.isFinite(value) ? value : 0;
}

function clamp01(value: number) {
    if (!Number.isFinite(value) || value <= 0) return 0;
    if (value >= 1) return 1;
    return value;
}

function normalizeDuration(durationSeconds: number) {
    if (!Number.isFinite(durationSeconds)) return MIN_QUINTIC_DURATION_SECONDS;
    return Math.max(MIN_QUINTIC_DURATION_SECONDS, durationSeconds);
}

/** Quintic Hermite с граничными скоростями и ускорениями в физических единицах. */
export class QuinticHermiteScalarEvaluator {
    private _durationSeconds = 1;
    private _startPosition = 0;
    private _startVelocity = 0;
    private _startAcceleration = 0;
    private _endPosition = 0;
    private _endVelocity = 0;
    private _endAcceleration = 0;
    private _c0 = 0;
    private _c1 = 0;
    private _c2 = 0;
    private _c3 = 0;
    private _c4 = 0;
    private _c5 = 0;

    get durationSeconds() { return this._durationSeconds; }

    configure(
        start: QuinticScalarState,
        end: QuinticScalarState,
        durationSeconds: number,
    ) {
        return this.configureValues(
            start.position,
            start.velocity,
            start.acceleration,
            end.position,
            end.velocity,
            end.acceleration,
            durationSeconds,
        );
    }

    configureValues(
        startPositionValue: number,
        startVelocityValue: number,
        startAccelerationValue: number,
        endPositionValue: number,
        endVelocityValue: number,
        endAccelerationValue: number,
        durationSeconds: number,
    ) {
        const duration = normalizeDuration(durationSeconds);
        const startPosition = finiteOrZero(startPositionValue);
        const startVelocity = finiteOrZero(startVelocityValue);
        const startAcceleration = finiteOrZero(startAccelerationValue);
        const endPosition = finiteOrZero(endPositionValue);
        const endVelocity = finiteOrZero(endVelocityValue);
        const endAcceleration = finiteOrZero(endAccelerationValue);
        const duration2 = duration * duration;
        const duration3 = duration2 * duration;
        const duration4 = duration3 * duration;
        const duration5 = duration4 * duration;

        const positionResidual = endPosition
            - startPosition
            - startVelocity * duration
            - startAcceleration * duration2 * 0.5;
        const velocityResidual = endVelocity
            - startVelocity
            - startAcceleration * duration;
        const accelerationResidual = endAcceleration - startAcceleration;

        this._durationSeconds = duration;
        this._startPosition = startPosition;
        this._startVelocity = startVelocity;
        this._startAcceleration = startAcceleration;
        this._endPosition = endPosition;
        this._endVelocity = endVelocity;
        this._endAcceleration = endAcceleration;
        this._c0 = startPosition;
        this._c1 = startVelocity;
        this._c2 = startAcceleration * 0.5;
        this._c3 = (10 * positionResidual / duration3)
            - (4 * velocityResidual / duration2)
            + (accelerationResidual / (2 * duration));
        this._c4 = (-15 * positionResidual / duration4)
            + (7 * velocityResidual / duration3)
            - (accelerationResidual / duration2);
        this._c5 = (6 * positionResidual / duration5)
            - (3 * velocityResidual / duration4)
            + (accelerationResidual / (2 * duration3));
        return this;
    }

    sampleNormalized(normalizedTime: number, target: MutableQuinticScalarSample) {
        return this.sampleElapsed(clamp01(normalizedTime) * this._durationSeconds, target);
    }

    sampleElapsed(elapsedSeconds: number, target: MutableQuinticScalarSample) {
        if (!Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0) {
            target.position = this._startPosition;
            target.velocity = this._startVelocity;
            target.acceleration = this._startAcceleration;
            return target;
        }
        if (elapsedSeconds >= this._durationSeconds) {
            target.position = this._endPosition;
            target.velocity = this._endVelocity;
            target.acceleration = this._endAcceleration;
            return target;
        }

        const time = elapsedSeconds;
        target.position = (((((this._c5 * time + this._c4) * time + this._c3)
            * time + this._c2) * time + this._c1) * time + this._c0);
        target.velocity = ((((5 * this._c5 * time + 4 * this._c4) * time
            + 3 * this._c3) * time + 2 * this._c2) * time + this._c1);
        target.acceleration = (((20 * this._c5 * time + 12 * this._c4) * time
            + 6 * this._c3) * time + 2 * this._c2);
        return target;
    }
}

/** Структурный Vector3 API совместим с THREE.Vector3, но не зависит от сцены. */
export class QuinticHermiteVector3Evaluator {
    private readonly _x = new QuinticHermiteScalarEvaluator();
    private readonly _y = new QuinticHermiteScalarEvaluator();
    private readonly _z = new QuinticHermiteScalarEvaluator();
    private readonly _componentSample: MutableQuinticScalarSample = {
        position: 0,
        velocity: 0,
        acceleration: 0,
    };

    get durationSeconds() { return this._x.durationSeconds; }

    configure(
        start: QuinticVector3State,
        end: QuinticVector3State,
        durationSeconds: number,
    ) {
        this._x.configureValues(
            start.position.x,
            start.velocity.x,
            start.acceleration.x,
            end.position.x,
            end.velocity.x,
            end.acceleration.x,
            durationSeconds,
        );
        this._y.configureValues(
            start.position.y,
            start.velocity.y,
            start.acceleration.y,
            end.position.y,
            end.velocity.y,
            end.acceleration.y,
            durationSeconds,
        );
        this._z.configureValues(
            start.position.z,
            start.velocity.z,
            start.acceleration.z,
            end.position.z,
            end.velocity.z,
            end.acceleration.z,
            durationSeconds,
        );
        return this;
    }

    sampleNormalized(normalizedTime: number, target: MutableQuinticVector3Sample) {
        const time = clamp01(normalizedTime) * this._x.durationSeconds;
        return this.sampleElapsed(time, target);
    }

    sampleElapsed(elapsedSeconds: number, target: MutableQuinticVector3Sample) {
        this._x.sampleElapsed(elapsedSeconds, this._componentSample);
        target.position.x = this._componentSample.position;
        target.velocity.x = this._componentSample.velocity;
        target.acceleration.x = this._componentSample.acceleration;

        this._y.sampleElapsed(elapsedSeconds, this._componentSample);
        target.position.y = this._componentSample.position;
        target.velocity.y = this._componentSample.velocity;
        target.acceleration.y = this._componentSample.acceleration;

        this._z.sampleElapsed(elapsedSeconds, this._componentSample);
        target.position.z = this._componentSample.position;
        target.velocity.z = this._componentSample.velocity;
        target.acceleration.z = this._componentSample.acceleration;
        return target;
    }
}
