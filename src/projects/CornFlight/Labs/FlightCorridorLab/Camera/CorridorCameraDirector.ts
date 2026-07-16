import * as THREE from "three";
import type { CorridorCameraPose } from "./CorridorCameraTypes";
import {
    CorridorCameraDirectorInput,
    CorridorCameraExperience,
    CorridorCameraSafetyResult,
    CorridorCameraShotSnapshot,
    createCorridorCameraPose,
} from "./CorridorCameraDirectorTypes";
import { CorridorCameraShotEvaluator } from "./CorridorCameraShotEvaluator";
import {
    CorridorCameraPoseKinematics,
    CorridorCameraPoseResidualTransition,
    CorridorCameraPoseTransitionSample,
} from "./CorridorCameraPoseTransition";

const EPSILON = 1e-8;
const DEFAULT_MODE_TRANSITION_DURATION = 0.48;

/** Критически затухающая Vector3-пружина с жёсткой границей ошибки. */
class BoundedCriticalSpring3 {
    readonly value = new THREE.Vector3();
    readonly velocity = new THREE.Vector3();
    private readonly _offset = new THREE.Vector3();
    private readonly _combined = new THREE.Vector3();
    private readonly _normal = new THREE.Vector3();
    initialized = false;

    snap(target: THREE.Vector3) {
        this.value.copy(target);
        this.velocity.set(0, 0, 0);
        this.initialized = true;
    }

    reset() {
        this.value.set(0, 0, 0);
        this.velocity.set(0, 0, 0);
        this.initialized = false;
    }

    step(target: THREE.Vector3, responseValue: number, maxLagValue: number, deltaValue: number) {
        if (!this.initialized) {
            this.snap(target);
            return this.value;
        }
        const delta = THREE.MathUtils.clamp(finite(deltaValue, 0), 0, 0.1);
        if (delta <= 0) return this.value;
        const omega = Math.max(0.001, finite(responseValue, 1));
        const decay = Math.exp(-omega * delta);

        this._offset.copy(this.value).sub(target);
        this._combined.copy(this.velocity).addScaledVector(this._offset, omega);
        this._offset.addScaledVector(this._combined, delta).multiplyScalar(decay);
        this.velocity.addScaledVector(this._combined, -omega * delta).multiplyScalar(decay);
        this.value.copy(target).add(this._offset);

        const maxLag = Math.max(0, finite(maxLagValue, 0));
        if (maxLag <= 0 || this._offset.lengthSq() <= maxLag * maxLag) return this.value;

        this._normal.copy(this._offset).normalize();
        this.value.copy(target).addScaledVector(this._normal, maxLag);
        const outwardVelocity = this.velocity.dot(this._normal);
        if (outwardVelocity > 0) this.velocity.addScaledVector(this._normal, -outwardVelocity);
        return this.value;
    }
}

/**
 * Единственный camera pipeline Corridor V3. Он всегда считает virtual gameplay
 * pose; Development Camera решает только, применять ли её к render-camera.
 */
export class CorridorCameraDirector {
    readonly snapshot = new CorridorCameraShotSnapshot();
    readonly evaluator: CorridorCameraShotEvaluator;

    private readonly _focusSpring = new BoundedCriticalSpring3();
    private readonly _operatorSpring = new BoundedCriticalSpring3();
    private readonly _normalPose = createCorridorCameraPose();
    private readonly _preSafetyPose = createCorridorCameraPose();
    private readonly _modeTransitionFrom = createCorridorCameraPose();
    private readonly _modeTransitionFromKinematics = new CorridorCameraPoseKinematics();
    private readonly _modeTransition = new CorridorCameraPoseResidualTransition();
    private readonly _modeTransitionSample = new CorridorCameraPoseTransitionSample();
    private readonly _normalKinematics = new CorridorCameraPoseKinematics();
    private readonly _finalKinematics = new CorridorCameraPoseKinematics();
    private readonly _lastFinalPose = createCorridorCameraPose();
    private readonly _modeTransitionFromSafetyResult = new CorridorCameraSafetyResult();
    private readonly _handoffFrom = createCorridorCameraPose();
    private readonly _handoffFromKinematics = new CorridorCameraPoseKinematics();
    private readonly _handoffTransition = new CorridorCameraPoseResidualTransition();
    private readonly _handoffSample = new CorridorCameraPoseTransitionSample();
    private readonly _finalSafetyResult = new CorridorCameraSafetyResult();
    private readonly _observerForward = new THREE.Vector3();
    private readonly _up = new THREE.Vector3(0, 1, 0);
    private readonly _previousOperatorVelocity = new THREE.Vector3();
    private readonly _previousFocusVelocity = new THREE.Vector3();
    private readonly _previousNormalUp = new THREE.Vector3(0, 1, 0);
    private readonly _previousNormalUpVelocity = new THREE.Vector3();
    private readonly _nextFinalVelocity = new THREE.Vector3();
    private readonly _nextFinalAcceleration = new THREE.Vector3();
    private _fov = 55;
    private _previousNormalFov = 55;
    private _previousNormalFovVelocity = 0;
    private _initialized = false;
    private _normalKinematicsInitialized = false;
    private _finalKinematicsInitialized = false;
    private _mode: CorridorCameraExperience = "surface";
    private _hasMode = false;
    private _modeTransitionActive = false;
    private _modeTransitionElapsed = 0;
    private _modeTransitionDuration = DEFAULT_MODE_TRANSITION_DURATION;
    private _handoffActive = false;
    private _handoffNeedsConfigure = false;
    private _handoffElapsed = 0;
    private _handoffDuration = 0.45;
    private _effectiveMaxHeroRadius = 1;
    private _effectiveMaxFocusRadius = 1;
    private _modeFromMaxHeroRadius = 1;
    private _modeFromMaxFocusRadius = 1;
    private _modeToMaxHeroRadius = 1;
    private _modeToMaxFocusRadius = 1;
    private _handoffFromMaxHeroRadius = 1;
    private _handoffFromMaxFocusRadius = 1;
    private _handoffToMaxHeroRadius = 1;
    private _handoffToMaxFocusRadius = 1;
    private _boundsInitialized = false;

    constructor(evaluator = new CorridorCameraShotEvaluator()) {
        this.evaluator = evaluator;
    }

    update(input: CorridorCameraDirectorInput, realDelta: number) {
        const explicitSnap = input.snap === true;
        const profileMaxHeroRadius = this.evaluator.resolveMaxHeroRadius(input);
        const profileMaxFocusRadius = this.evaluator.resolveMaxFocusRadius(input);
        if (!this._boundsInitialized) {
            this._setEffectiveBounds(profileMaxHeroRadius, profileMaxFocusRadius);
            this._boundsInitialized = true;
        }
        const previousMode = this._mode;
        const modeChanged = this._hasMode && previousMode !== input.mode;
        let modeTransitionStarted = false;

        if (explicitSnap) {
            this.cancelObserverHandoff();
            this._cancelModeTransition(input.mode);
            this._setEffectiveBounds(profileMaxHeroRadius, profileMaxFocusRadius);
        } else if (modeChanged) {
            if (this._initialized && !this._handoffActive) {
                this._startModeTransition(
                    previousMode,
                    input.mode,
                    input.transitionDuration,
                    profileMaxHeroRadius,
                    profileMaxFocusRadius,
                );
                modeTransitionStarted = true;
            } else {
                // Observer handoff already owns final pose and becomes the only
                // transition into the newly evaluated gameplay mode.
                this._cancelModeTransition(input.mode);
            }
        } else if (!this._hasMode && !this._modeTransitionActive) {
            this._setModeTransitionSnapshot(input.mode, input.mode, false, 1);
        }

        this._mode = input.mode;
        this._hasMode = true;
        this.snapshot.mode = input.mode;
        this.snapshot.heroPosition.copy(input.frame.position);
        this.snapshot.framingWeight = this._resolveFramingWeight(input);
        this.evaluator.evaluate(
            input,
            this.snapshot.raw,
            this.snapshot.safety,
            this.snapshot.safetyResult,
        );

        const profile = input.profile;
        const shouldSnap = explicitSnap || !this._initialized;
        if (shouldSnap) {
            this._focusSpring.snap(this.snapshot.raw.lookAt);
            this._operatorSpring.snap(this.snapshot.safety.position);
            this._up.copy(this.snapshot.safety.up);
            this._fov = this.snapshot.safety.fov;
            this._initialized = true;
        } else {
            const damping = Math.max(0.1, finite(profile.damping, 5));
            this._focusSpring.step(
                this.snapshot.raw.lookAt,
                finite(profile.focusResponse, damping * 1.35),
                Math.max(0, finite(profile.focusMaxLag, Math.abs(profile.distance) * 0.22)),
                realDelta,
            );
            this._operatorSpring.step(
                this.snapshot.safety.position,
                finite(profile.operatorResponse, damping),
                Math.max(0, finite(profile.operatorMaxLag, Math.abs(profile.distance) * 0.36)),
                realDelta,
            );
            const response = 1 - Math.exp(-damping * THREE.MathUtils.clamp(realDelta, 0, 0.1));
            this._up.lerp(this.snapshot.safety.up, response);
            if (this._up.lengthSq() < EPSILON) this._up.copy(this.snapshot.safety.up);
            if (this._up.lengthSq() < EPSILON) this._up.set(0, 1, 0);
            else this._up.normalize();
            this._fov = THREE.MathUtils.lerp(this._fov, this.snapshot.safety.fov, response);
        }

        this._preSafetyPose.position.copy(this._operatorSpring.value);
        this._preSafetyPose.lookAt.copy(this._focusSpring.value);
        this._preSafetyPose.up.copy(this._up);
        this._preSafetyPose.fov = this._fov;
        this.evaluator.enforceSafety(input, this._preSafetyPose, this._normalPose, this._finalSafetyResult);
        this._updateNormalKinematics(realDelta, shouldSnap);
        this.evaluator.enforceHeroBounds(input, this._normalPose, this._normalKinematics);
        if (modeTransitionStarted) {
            this._modeTransition.configure(
                this._modeTransitionFrom,
                this._modeTransitionFromKinematics,
                this._normalPose,
                this._normalKinematics,
                this._modeTransitionDuration,
            );
        }
        if (this._handoffActive && this._handoffNeedsConfigure) {
            this._handoffTransition.configure(
                this._handoffFrom,
                this._handoffFromKinematics,
                this._normalPose,
                this._normalKinematics,
                this._handoffDuration,
            );
            this._handoffToMaxHeroRadius = profileMaxHeroRadius;
            this._handoffToMaxFocusRadius = profileMaxFocusRadius;
            this._handoffNeedsConfigure = false;
        }

        if (this._handoffActive) {
            this._handoffElapsed += Math.max(0, finite(realDelta, 0));
            const weight = THREE.MathUtils.clamp(
                this._handoffElapsed / Math.max(0.001, this._handoffDuration),
                0,
                1,
            );
            this._updateHandoffBounds(weight);
            this._handoffTransition.sampleElapsed(
                this._handoffElapsed,
                this._normalPose,
                this._normalKinematics,
                this._handoffSample,
            );
            this.evaluator.enforceSafety(
                input,
                this._handoffSample.pose,
                this.snapshot.final,
                this._finalSafetyResult,
                this._effectiveMaxHeroRadius,
                this._effectiveMaxFocusRadius,
            );
            this.snapshot.handoffWeight = weight;
            if (weight >= 1 - 1e-6) this._handoffActive = false;
        } else if (this._modeTransitionActive) {
            if (!modeTransitionStarted) {
                this._modeTransitionElapsed += Math.max(0, finite(realDelta, 0));
            }
            const weight = modeTransitionStarted ? 0 : THREE.MathUtils.clamp(
                this._modeTransitionElapsed / Math.max(0.001, this._modeTransitionDuration),
                0,
                1,
            );
            this._updateModeTransitionBounds(weight);
            if (weight <= 1e-8) {
                // The previous rendered pose and its derivatives are the exact
                // first sample. The residual quintic then rejoins the moving
                // baseline without inserting a hidden stop.
                this._copyPose(this._modeTransitionFrom, this.snapshot.final);
                this._finalSafetyResult.copy(this._modeTransitionFromSafetyResult);
            } else {
                this._modeTransition.sampleElapsed(
                    this._modeTransitionElapsed,
                    this._normalPose,
                    this._normalKinematics,
                    this._modeTransitionSample,
                );
                this.evaluator.enforceSafety(
                    input,
                    this._modeTransitionSample.pose,
                    this.snapshot.final,
                    this._finalSafetyResult,
                    this._effectiveMaxHeroRadius,
                    this._effectiveMaxFocusRadius,
                );
            }
            this.snapshot.modeTransitionWeight = weight;
            if (weight >= 1 - 1e-6) this._modeTransitionActive = false;
        } else {
            this._setEffectiveBounds(profileMaxHeroRadius, profileMaxFocusRadius);
            this._copyPose(this._normalPose, this.snapshot.final);
            this.snapshot.handoffWeight = 1;
        }

        // Residual/handoff и planet safety не могут вывести итоговую pose за
        // hero-relative границы текущего live-профиля.
        this.evaluator.enforceHeroBounds(
            input,
            this.snapshot.final,
            undefined,
            this._effectiveMaxHeroRadius,
            this._effectiveMaxFocusRadius,
        );
        this._updateFinalKinematics(realDelta, shouldSnap, modeTransitionStarted);
        this.evaluator.enforceHeroBounds(
            input,
            this.snapshot.final,
            this._finalKinematics,
            this._effectiveMaxHeroRadius,
            this._effectiveMaxFocusRadius,
        );

        this.snapshot.safetyResult.copy(this._finalSafetyResult);
        this.snapshot.focusTarget.copy(this._focusSpring.value);
        this.snapshot.operatorTarget.copy(this._operatorSpring.value);
        this.snapshot.handoffActive = this._handoffActive;
        this.snapshot.modeTransitionActive = this._modeTransitionActive;
        this.snapshot.maxHeroRadius = this._effectiveMaxHeroRadius;
        this.snapshot.maxFocusRadius = this._effectiveMaxFocusRadius;
        if (!this._modeTransitionActive && this.snapshot.modeTransitionWeight < 1) {
            this.snapshot.modeTransitionWeight = 1;
        }
        this.snapshot.revision += 1;
        return this.snapshot;
    }

    /**
     * DevelopmentCameraController может передать этот метод как handoff callback.
     * Возвращаем true: восстановление старой pose Base больше не требуется.
     */
    beginObserverHandoff(
        observerCamera: THREE.Camera,
        orbitTarget: THREE.Vector3 | null,
        duration = 0.45,
    ) {
        // Observer return is already a complete pose transition, therefore it
        // replaces (and has priority over) any in-flight mode blend.
        this._cancelModeTransition(this._mode);
        this._handoffFrom.position.copy(observerCamera.position);
        this._handoffFrom.up.copy(observerCamera.up);
        if (this._handoffFrom.up.lengthSq() < EPSILON) this._handoffFrom.up.set(0, 1, 0);
        else this._handoffFrom.up.normalize();
        if (orbitTarget) {
            this._handoffFrom.lookAt.copy(orbitTarget);
        } else if (this._initialized) {
            this._handoffFrom.lookAt.copy(this.snapshot.final.lookAt);
        } else {
            observerCamera.getWorldDirection(this._observerForward);
            this._handoffFrom.lookAt.copy(observerCamera.position).add(this._observerForward);
        }
        const observerFov = Number((observerCamera as THREE.PerspectiveCamera).fov);
        this._handoffFrom.fov = Number.isFinite(observerFov) ? observerFov : this.snapshot.final.fov;
        const observerRadius = this._handoffFrom.position.distanceTo(this.snapshot.heroPosition);
        const observerFocusRadius = this._handoffFrom.lookAt.distanceTo(this.snapshot.heroPosition);
        this._handoffFromMaxHeroRadius = Math.max(this._effectiveMaxHeroRadius, observerRadius);
        this._handoffFromMaxFocusRadius = Math.max(this._effectiveMaxFocusRadius, observerFocusRadius);
        this._handoffToMaxHeroRadius = this._effectiveMaxHeroRadius;
        this._handoffToMaxFocusRadius = this._effectiveMaxFocusRadius;
        this._handoffElapsed = 0;
        this._handoffDuration = Math.max(0.001, finite(duration, 0.45));
        this._handoffFromKinematics.reset();
        this._handoffNeedsConfigure = true;
        this._handoffActive = true;
        return true;
    }

    cancelObserverHandoff() {
        this._handoffActive = false;
        this._handoffNeedsConfigure = false;
        this._handoffElapsed = 0;
        this.snapshot.handoffActive = false;
        this.snapshot.handoffWeight = 1;
    }

    resetDynamics() {
        this._focusSpring.reset();
        this._operatorSpring.reset();
        this._up.set(0, 1, 0);
        this._fov = 55;
        this._normalKinematics.reset();
        this._finalKinematics.reset();
        this._previousOperatorVelocity.set(0, 0, 0);
        this._previousFocusVelocity.set(0, 0, 0);
        this._previousNormalUp.set(0, 1, 0);
        this._previousNormalUpVelocity.set(0, 0, 0);
        this._previousNormalFov = 55;
        this._previousNormalFovVelocity = 0;
        this._normalKinematicsInitialized = false;
        this._finalKinematicsInitialized = false;
        this._initialized = false;
        this._mode = "surface";
        this._hasMode = false;
        this._boundsInitialized = false;
        this._setEffectiveBounds(1, 1);
        this.snapshot.mode = "surface";
        this.snapshot.framingWeight = 0;
        this.snapshot.maxHeroRadius = 1;
        this.snapshot.maxFocusRadius = 1;
        this.evaluator.resetContinuity();
        this._cancelModeTransition("surface");
        this.cancelObserverHandoff();
    }

    /** Применять только когда Base Development Camera не владеет render-camera. */
    applyToCamera(camera: THREE.PerspectiveCamera) {
        const pose = this.snapshot.final;
        camera.position.copy(pose.position);
        camera.up.copy(pose.up);
        camera.lookAt(pose.lookAt);
        if (Math.abs(camera.fov - pose.fov) > 1e-5) {
            camera.fov = pose.fov;
            camera.updateProjectionMatrix();
        }
    }

    private _updateNormalKinematics(deltaValue: number, snap: boolean) {
        const delta = THREE.MathUtils.clamp(finite(deltaValue, 0), 0, 0.1);
        const kinematics = this._normalKinematics;
        if (snap || !this._normalKinematicsInitialized || delta <= 1e-8) {
            kinematics.reset();
            kinematics.positionVelocity.copy(this._operatorSpring.velocity);
            kinematics.lookAtVelocity.copy(this._focusSpring.velocity);
            this._normalKinematicsInitialized = true;
        } else {
            kinematics.positionVelocity.copy(this._operatorSpring.velocity);
            kinematics.positionAcceleration.copy(kinematics.positionVelocity)
                .sub(this._previousOperatorVelocity)
                .multiplyScalar(1 / delta);
            kinematics.lookAtVelocity.copy(this._focusSpring.velocity);
            kinematics.lookAtAcceleration.copy(kinematics.lookAtVelocity)
                .sub(this._previousFocusVelocity)
                .multiplyScalar(1 / delta);
            kinematics.upVelocity.copy(this._normalPose.up)
                .sub(this._previousNormalUp)
                .multiplyScalar(1 / delta);
            kinematics.upAcceleration.copy(kinematics.upVelocity)
                .sub(this._previousNormalUpVelocity)
                .multiplyScalar(1 / delta);
            kinematics.fovVelocity = (this._normalPose.fov - this._previousNormalFov) / delta;
            kinematics.fovAcceleration = (
                kinematics.fovVelocity - this._previousNormalFovVelocity
            ) / delta;
        }
        this._previousOperatorVelocity.copy(kinematics.positionVelocity);
        this._previousFocusVelocity.copy(kinematics.lookAtVelocity);
        this._previousNormalUp.copy(this._normalPose.up);
        this._previousNormalUpVelocity.copy(kinematics.upVelocity);
        this._previousNormalFov = this._normalPose.fov;
        this._previousNormalFovVelocity = kinematics.fovVelocity;
    }

    private _updateFinalKinematics(
        deltaValue: number,
        snap: boolean,
        preservePreviousDerivatives: boolean,
    ) {
        const pose = this.snapshot.final;
        const delta = THREE.MathUtils.clamp(finite(deltaValue, 0), 0, 0.1);
        if (snap || !this._finalKinematicsInitialized) {
            this._finalKinematics.reset();
            this._finalKinematicsInitialized = true;
        } else if (!preservePreviousDerivatives && delta > 1e-8) {
            this._updateVectorDerivative(
                pose.position,
                this._lastFinalPose.position,
                this._finalKinematics.positionVelocity,
                this._finalKinematics.positionAcceleration,
                delta,
            );
            this._updateVectorDerivative(
                pose.lookAt,
                this._lastFinalPose.lookAt,
                this._finalKinematics.lookAtVelocity,
                this._finalKinematics.lookAtAcceleration,
                delta,
            );
            this._updateVectorDerivative(
                pose.up,
                this._lastFinalPose.up,
                this._finalKinematics.upVelocity,
                this._finalKinematics.upAcceleration,
                delta,
            );
            const previousFovVelocity = this._finalKinematics.fovVelocity;
            this._finalKinematics.fovVelocity = (pose.fov - this._lastFinalPose.fov) / delta;
            this._finalKinematics.fovAcceleration = (
                this._finalKinematics.fovVelocity - previousFovVelocity
            ) / delta;
        }
        this._copyPose(pose, this._lastFinalPose);
    }

    private _updateVectorDerivative(
        value: THREE.Vector3,
        previousValue: THREE.Vector3,
        velocity: THREE.Vector3,
        acceleration: THREE.Vector3,
        delta: number,
    ) {
        this._nextFinalVelocity.copy(value).sub(previousValue).multiplyScalar(1 / delta);
        this._nextFinalAcceleration.copy(this._nextFinalVelocity)
            .sub(velocity)
            .multiplyScalar(1 / delta);
        velocity.copy(this._nextFinalVelocity);
        acceleration.copy(this._nextFinalAcceleration);
    }

    private _resolveFramingWeight(input: CorridorCameraDirectorInput) {
        const fallback = input.mode === "aim" ? 1 : input.mode === "transfer" ? 0.68 : 0;
        return THREE.MathUtils.clamp(finite(input.framingWeight, fallback), 0, 1);
    }

    private _startModeTransition(
        from: CorridorCameraExperience,
        to: CorridorCameraExperience,
        durationValue?: number,
        targetMaxHeroRadius = this._effectiveMaxHeroRadius,
        targetMaxFocusRadius = this._effectiveMaxFocusRadius,
    ) {
        this._copyPose(this.snapshot.final, this._modeTransitionFrom);
        this._modeTransitionFromKinematics.copy(this._finalKinematics);
        this._modeTransitionFromSafetyResult.copy(this.snapshot.safetyResult);
        this._modeTransitionElapsed = 0;
        this._modeFromMaxHeroRadius = this._effectiveMaxHeroRadius;
        this._modeFromMaxFocusRadius = this._effectiveMaxFocusRadius;
        this._modeToMaxHeroRadius = Math.max(0.001, finite(targetMaxHeroRadius, 1));
        this._modeToMaxFocusRadius = Math.max(0.001, finite(targetMaxFocusRadius, 1));
        this._modeTransitionDuration = Math.max(
            0.001,
            finite(durationValue, DEFAULT_MODE_TRANSITION_DURATION),
        );
        this._modeTransitionActive = true;
        this._setModeTransitionSnapshot(from, to, true, 0);
    }

    private _updateModeTransitionBounds(weightValue: number) {
        const weight = smootherstep01(weightValue);
        this._setEffectiveBounds(
            THREE.MathUtils.lerp(this._modeFromMaxHeroRadius, this._modeToMaxHeroRadius, weight),
            THREE.MathUtils.lerp(this._modeFromMaxFocusRadius, this._modeToMaxFocusRadius, weight),
        );
    }

    private _updateHandoffBounds(weightValue: number) {
        const weight = smootherstep01(weightValue);
        this._setEffectiveBounds(
            THREE.MathUtils.lerp(this._handoffFromMaxHeroRadius, this._handoffToMaxHeroRadius, weight),
            THREE.MathUtils.lerp(this._handoffFromMaxFocusRadius, this._handoffToMaxFocusRadius, weight),
        );
    }

    private _setEffectiveBounds(maxHeroRadius: number, maxFocusRadius: number) {
        this._effectiveMaxHeroRadius = Math.max(0.001, finite(maxHeroRadius, 1));
        this._effectiveMaxFocusRadius = Math.max(0.001, finite(maxFocusRadius, 1));
    }

    private _cancelModeTransition(mode: CorridorCameraExperience) {
        this._modeTransitionActive = false;
        this._modeTransitionElapsed = 0;
        this._modeTransitionDuration = DEFAULT_MODE_TRANSITION_DURATION;
        this._setModeTransitionSnapshot(mode, mode, false, 1);
    }

    private _setModeTransitionSnapshot(
        from: CorridorCameraExperience,
        to: CorridorCameraExperience,
        active: boolean,
        weight: number,
    ) {
        this.snapshot.modeTransitionFrom = from;
        this.snapshot.modeTransitionTo = to;
        this.snapshot.modeTransitionActive = active;
        this.snapshot.modeTransitionWeight = THREE.MathUtils.clamp(weight, 0, 1);
    }

    private _copyPose(source: CorridorCameraPose, target: CorridorCameraPose) {
        target.position.copy(source.position);
        target.lookAt.copy(source.lookAt);
        target.up.copy(source.up);
        target.fov = source.fov;
    }

}

function finite(value: unknown, fallback: number) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}

function smootherstep01(value: number) {
    const t = THREE.MathUtils.clamp(finite(value, 0), 0, 1);
    return t * t * t * (t * (t * 6 - 15) + 10);
}
