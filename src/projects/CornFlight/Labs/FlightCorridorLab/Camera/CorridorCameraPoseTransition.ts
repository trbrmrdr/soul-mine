import * as THREE from "three";
import {
    QuinticHermiteScalarEvaluator,
    QuinticHermiteVector3Evaluator,
    type MutableQuinticScalarSample,
    type MutableQuinticVector3Sample,
} from "../../../../../base/world-flow/Trajectory/QuinticHermite";
import type { CorridorCameraPose } from "./CorridorCameraTypes";
import { createCorridorCameraPose } from "./CorridorCameraDirectorTypes";

const EPSILON = 1e-8;

export class CorridorCameraPoseKinematics {
    readonly positionVelocity = new THREE.Vector3();
    readonly positionAcceleration = new THREE.Vector3();
    readonly lookAtVelocity = new THREE.Vector3();
    readonly lookAtAcceleration = new THREE.Vector3();
    readonly upVelocity = new THREE.Vector3();
    readonly upAcceleration = new THREE.Vector3();
    fovVelocity = 0;
    fovAcceleration = 0;

    reset() {
        this.positionVelocity.set(0, 0, 0);
        this.positionAcceleration.set(0, 0, 0);
        this.lookAtVelocity.set(0, 0, 0);
        this.lookAtAcceleration.set(0, 0, 0);
        this.upVelocity.set(0, 0, 0);
        this.upAcceleration.set(0, 0, 0);
        this.fovVelocity = 0;
        this.fovAcceleration = 0;
        return this;
    }

    copy(source: CorridorCameraPoseKinematics) {
        this.positionVelocity.copy(source.positionVelocity);
        this.positionAcceleration.copy(source.positionAcceleration);
        this.lookAtVelocity.copy(source.lookAtVelocity);
        this.lookAtAcceleration.copy(source.lookAtAcceleration);
        this.upVelocity.copy(source.upVelocity);
        this.upAcceleration.copy(source.upAcceleration);
        this.fovVelocity = source.fovVelocity;
        this.fovAcceleration = source.fovAcceleration;
        return this;
    }
}

export class CorridorCameraPoseTransitionSample {
    readonly pose = createCorridorCameraPose();
    readonly kinematics = new CorridorCameraPoseKinematics();
}

/**
 * C2 residual transition around a moving camera baseline.
 *
 * The residual starts at `rendered - baseline`, including velocity and
 * acceleration, and finishes at zero. Adding it to the live baseline keeps the
 * exact rendered pose and derivative at the first sample, then rejoins the new
 * camera solver without freezing either endpoint.
 */
export class CorridorCameraPoseResidualTransition {
    private readonly _position = new QuinticHermiteVector3Evaluator();
    private readonly _lookAt = new QuinticHermiteVector3Evaluator();
    private readonly _up = new QuinticHermiteVector3Evaluator();
    private readonly _fov = new QuinticHermiteScalarEvaluator();
    private readonly _positionSample = createVectorSample();
    private readonly _lookAtSample = createVectorSample();
    private readonly _upSample = createVectorSample();
    private readonly _fovSample: MutableQuinticScalarSample = {
        position: 0,
        velocity: 0,
        acceleration: 0,
    };
    private readonly _startPosition = createVectorState();
    private readonly _startLookAt = createVectorState();
    private readonly _startUp = createVectorState();
    private readonly _zeroVector = createVectorState();
    private readonly _startFov = { position: 0, velocity: 0, acceleration: 0 };
    private readonly _zeroFov = { position: 0, velocity: 0, acceleration: 0 };
    private readonly _rawUpVelocity = new THREE.Vector3();
    private readonly _rawUpAcceleration = new THREE.Vector3();
    private _duration = 0.48;

    get duration() { return this._duration; }

    configure(
        renderedPose: CorridorCameraPose,
        renderedKinematics: CorridorCameraPoseKinematics,
        baselinePose: CorridorCameraPose,
        baselineKinematics: CorridorCameraPoseKinematics,
        durationSeconds: number,
    ) {
        this._duration = Math.max(0.001, finite(durationSeconds, 0.48));
        setResidualVectorState(
            this._startPosition,
            renderedPose.position,
            renderedKinematics.positionVelocity,
            renderedKinematics.positionAcceleration,
            baselinePose.position,
            baselineKinematics.positionVelocity,
            baselineKinematics.positionAcceleration,
        );
        setResidualVectorState(
            this._startLookAt,
            renderedPose.lookAt,
            renderedKinematics.lookAtVelocity,
            renderedKinematics.lookAtAcceleration,
            baselinePose.lookAt,
            baselineKinematics.lookAtVelocity,
            baselineKinematics.lookAtAcceleration,
        );
        setResidualVectorState(
            this._startUp,
            renderedPose.up,
            renderedKinematics.upVelocity,
            renderedKinematics.upAcceleration,
            baselinePose.up,
            baselineKinematics.upVelocity,
            baselineKinematics.upAcceleration,
        );
        this._startFov.position = finite(renderedPose.fov, 55) - finite(baselinePose.fov, 55);
        this._startFov.velocity = finite(renderedKinematics.fovVelocity, 0)
            - finite(baselineKinematics.fovVelocity, 0);
        this._startFov.acceleration = finite(renderedKinematics.fovAcceleration, 0)
            - finite(baselineKinematics.fovAcceleration, 0);

        this._position.configure(this._startPosition, this._zeroVector, this._duration);
        this._lookAt.configure(this._startLookAt, this._zeroVector, this._duration);
        this._up.configure(this._startUp, this._zeroVector, this._duration);
        this._fov.configure(this._startFov, this._zeroFov, this._duration);
        return this;
    }

    sampleElapsed(
        elapsedSeconds: number,
        baselinePose: CorridorCameraPose,
        baselineKinematics: CorridorCameraPoseKinematics,
        target: CorridorCameraPoseTransitionSample,
    ) {
        const elapsed = THREE.MathUtils.clamp(finite(elapsedSeconds, 0), 0, this._duration);
        this._position.sampleElapsed(elapsed, this._positionSample);
        this._lookAt.sampleElapsed(elapsed, this._lookAtSample);
        this._up.sampleElapsed(elapsed, this._upSample);
        this._fov.sampleElapsed(elapsed, this._fovSample);

        addVectorSample(
            baselinePose.position,
            baselineKinematics.positionVelocity,
            baselineKinematics.positionAcceleration,
            this._positionSample,
            target.pose.position,
            target.kinematics.positionVelocity,
            target.kinematics.positionAcceleration,
        );
        addVectorSample(
            baselinePose.lookAt,
            baselineKinematics.lookAtVelocity,
            baselineKinematics.lookAtAcceleration,
            this._lookAtSample,
            target.pose.lookAt,
            target.kinematics.lookAtVelocity,
            target.kinematics.lookAtAcceleration,
        );
        addVectorSample(
            baselinePose.up,
            baselineKinematics.upVelocity,
            baselineKinematics.upAcceleration,
            this._upSample,
            target.pose.up,
            target.kinematics.upVelocity,
            target.kinematics.upAcceleration,
        );
        this._normalizeUpKinematics(target);
        target.pose.fov = baselinePose.fov + this._fovSample.position;
        target.kinematics.fovVelocity = baselineKinematics.fovVelocity + this._fovSample.velocity;
        target.kinematics.fovAcceleration = baselineKinematics.fovAcceleration + this._fovSample.acceleration;
        return target;
    }

    private _normalizeUpKinematics(target: CorridorCameraPoseTransitionSample) {
        const length = target.pose.up.length();
        if (!Number.isFinite(length) || length < EPSILON) {
            target.pose.up.set(0, 1, 0);
            target.kinematics.upVelocity.set(0, 0, 0);
            target.kinematics.upAcceleration.set(0, 0, 0);
            return;
        }
        this._rawUpVelocity.copy(target.kinematics.upVelocity);
        this._rawUpAcceleration.copy(target.kinematics.upAcceleration);
        target.pose.up.multiplyScalar(1 / length);
        const radialVelocity = target.pose.up.dot(this._rawUpVelocity);
        target.kinematics.upVelocity.copy(this._rawUpVelocity)
            .addScaledVector(target.pose.up, -radialVelocity)
            .multiplyScalar(1 / length);
        const projectedAcceleration = target.pose.up.dot(this._rawUpAcceleration) / length;
        target.kinematics.upAcceleration.copy(this._rawUpAcceleration)
            .multiplyScalar(1 / length)
            .addScaledVector(
                target.pose.up,
                -projectedAcceleration - target.kinematics.upVelocity.lengthSq(),
            )
            .addScaledVector(
                target.kinematics.upVelocity,
                -2 * radialVelocity / length,
            );
    }
}

function createVectorState() {
    return {
        position: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        acceleration: new THREE.Vector3(),
    };
}

function createVectorSample(): MutableQuinticVector3Sample {
    return createVectorState();
}

function setResidualVectorState(
    target: ReturnType<typeof createVectorState>,
    renderedPosition: THREE.Vector3,
    renderedVelocity: THREE.Vector3,
    renderedAcceleration: THREE.Vector3,
    baselinePosition: THREE.Vector3,
    baselineVelocity: THREE.Vector3,
    baselineAcceleration: THREE.Vector3,
) {
    target.position.copy(renderedPosition).sub(baselinePosition);
    target.velocity.copy(renderedVelocity).sub(baselineVelocity);
    target.acceleration.copy(renderedAcceleration).sub(baselineAcceleration);
}

function addVectorSample(
    baselinePosition: THREE.Vector3,
    baselineVelocity: THREE.Vector3,
    baselineAcceleration: THREE.Vector3,
    residual: MutableQuinticVector3Sample,
    targetPosition: THREE.Vector3,
    targetVelocity: THREE.Vector3,
    targetAcceleration: THREE.Vector3,
) {
    targetPosition.copy(baselinePosition).add(residual.position as THREE.Vector3);
    targetVelocity.copy(baselineVelocity).add(residual.velocity as THREE.Vector3);
    targetAcceleration.copy(baselineAcceleration).add(residual.acceleration as THREE.Vector3);
}

function finite(value: unknown, fallback: number) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}
