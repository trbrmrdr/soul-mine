import * as THREE from "three";
import {
    resolveCameraPointAlongHeroLine,
    SphericalCameraResolveResult,
    type SphericalSafetyObstacle,
    SphericalSafetyScratch,
    SphericalSweepResult,
    sweepSegmentAgainstExpandedSphere,
} from "./Core";
import type { WorldFlowMovementLabConfig } from "./WorldFlowMovementLabConfig";

export type WorldFlowMovementCameraInput = {
    position: THREE.Vector3;
    tangent: THREE.Vector3;
    up: THREE.Vector3;
    right: THREE.Vector3;
    targetPosition: THREE.Vector3 | null;
    aimBlend: number;
    orbitYaw: number;
    orbitPitch: number;
    obstacles?: ReadonlyArray<SphericalSafetyObstacle>;
    collisionClearance?: number;
};

export type WorldFlowMovementCameraSnapshot = {
    readonly desiredPosition: THREE.Vector3;
    readonly finalPosition: THREE.Vector3;
    readonly focus: THREE.Vector3;
    readonly velocity: THREE.Vector3;
    radius: number;
};

/** Одна непрерывная camera spring; режимы меняют только живую desired pose. */
export class WorldFlowMovementCamera {
    readonly snapshot: WorldFlowMovementCameraSnapshot = {
        desiredPosition: new THREE.Vector3(),
        finalPosition: new THREE.Vector3(),
        focus: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        radius: 0,
    };

    private readonly _desiredFocus = new THREE.Vector3();
    private readonly _focusVelocity = new THREE.Vector3();
    private readonly _overviewSide = new THREE.Vector3();
    private readonly _toTarget = new THREE.Vector3();
    private readonly _radial = new THREE.Vector3();
    private readonly _targetFocus = new THREE.Vector3();
    private readonly _previousFinal = new THREE.Vector3();
    private readonly _cameraResolve = new SphericalCameraResolveResult();
    private readonly _safetyScratch = new SphericalSafetyScratch();
    private readonly _sweep = new SphericalSweepResult();
    private readonly _sweepPoint = new THREE.Vector3();
    private readonly _sweepNormal = new THREE.Vector3(0, 1, 0);
    private _initialized = false;

    /** Starts the gameplay spring from the actual development-camera pose. */
    adopt(camera: THREE.Camera, focus: THREE.Vector3) {
        this.snapshot.finalPosition.copy(camera.position);
        this.snapshot.desiredPosition.copy(camera.position);
        this.snapshot.focus.copy(focus);
        this._desiredFocus.copy(focus);
        this.snapshot.velocity.set(0, 0, 0);
        this._focusVelocity.set(0, 0, 0);
        this._initialized = true;
        return this;
    }

    reset(
        input: WorldFlowMovementCameraInput,
        camera: THREE.PerspectiveCamera,
        config: WorldFlowMovementLabConfig["camera"],
        applyToCamera = true,
    ) {
        this._buildDesired(input, config);
        this.snapshot.finalPosition.copy(this.snapshot.desiredPosition);
        this.snapshot.focus.copy(this._desiredFocus);
        this.snapshot.velocity.set(0, 0, 0);
        this._focusVelocity.set(0, 0, 0);
        this._applyRadiusGuard(input.position, config.maxHeroRadius);
        if (applyToCamera) {
            camera.position.copy(this.snapshot.finalPosition);
            camera.up.copy(input.up);
            camera.lookAt(this.snapshot.focus);
        }
        this._initialized = true;
    }

    update(
        input: WorldFlowMovementCameraInput,
        camera: THREE.PerspectiveCamera,
        config: WorldFlowMovementLabConfig["camera"],
        deltaSeconds: number,
        applyToCamera: boolean,
    ) {
        if (!this._initialized) this.reset(input, camera, config, applyToCamera);
        this._buildDesired(input, config);
        this._previousFinal.copy(this.snapshot.finalPosition);
        const delta = THREE.MathUtils.clamp(deltaSeconds, 0, 0.05);
        const omega = Math.max(0.1, config.response) * Math.PI * 2;
        this._stepSpring(
            this.snapshot.finalPosition,
            this.snapshot.velocity,
            this.snapshot.desiredPosition,
            omega,
            delta,
        );
        this._stepSpring(this.snapshot.focus, this._focusVelocity, this._desiredFocus, omega * 1.15, delta);
        resolveCameraPointAlongHeroLine(
            input.position,
            this.snapshot.finalPosition,
            input.obstacles ?? [],
            input.collisionClearance ?? 0,
            config.maxHeroRadius,
            this._cameraResolve,
            this._safetyScratch,
        );
        this.snapshot.finalPosition.copy(this._cameraResolve.position);
        this._applySweptObstacleGuard(input);
        this._applyRadiusGuard(input.position, config.maxHeroRadius);
        this.snapshot.radius = this.snapshot.finalPosition.distanceTo(input.position);
        if (!applyToCamera) return;
        camera.position.copy(this.snapshot.finalPosition);
        camera.up.lerp(input.up, 1 - Math.exp(-delta * omega)).normalize();
        camera.lookAt(this.snapshot.focus);
    }

    private _buildDesired(input: WorldFlowMovementCameraInput, config: WorldFlowMovementLabConfig["camera"]) {
        const aim = THREE.MathUtils.clamp(input.aimBlend, 0, 1);
        const yaw = THREE.MathUtils.clamp(input.orbitYaw, -0.9, 0.9);
        const pitch = THREE.MathUtils.clamp(input.orbitPitch, -0.5, 0.5);
        this.snapshot.desiredPosition.copy(input.position)
            .addScaledVector(input.tangent, -Math.cos(yaw) * config.distance)
            .addScaledVector(input.right, Math.sin(yaw) * config.distance)
            .addScaledVector(input.up, config.height + Math.sin(pitch) * config.distance * 0.55);
        this._desiredFocus.copy(input.position).addScaledVector(input.tangent, config.lookAhead);
        if (!input.targetPosition || aim <= 0.0001) {
            this._resolveDesiredPosition(input, config);
            return;
        }

        this._toTarget.copy(input.targetPosition).sub(input.position);
        const targetDistance = this._toTarget.length();
        if (targetDistance <= 0.001) return;
        this._toTarget.multiplyScalar(1 / targetDistance);
        this._overviewSide.crossVectors(input.up, this._toTarget);
        if (this._overviewSide.lengthSq() <= 0.000001) this._overviewSide.copy(input.right);
        else this._overviewSide.normalize();
        if (this._overviewSide.dot(input.right) < 0) this._overviewSide.negate();

        const overviewRadius = Math.min(
            config.maxHeroRadius * 0.92,
            Math.max(config.distance, targetDistance * 0.42),
        );
        this._radial.copy(this._overviewSide).multiplyScalar(overviewRadius * 0.78)
            .addScaledVector(input.up, Math.min(config.maxHeroRadius * 0.38, config.height + targetDistance * 0.1));
        const radialLength = this._radial.length();
        if (radialLength > config.maxHeroRadius * 0.96) {
            this._radial.multiplyScalar(config.maxHeroRadius * 0.96 / radialLength);
        }
        this._radial.add(input.position);
        this.snapshot.desiredPosition.lerp(this._radial, aim);
        const targetLead = Math.min(
            targetDistance * 0.16,
            Math.max(config.lookAhead, config.distance * 0.4),
        );
        this._targetFocus.copy(input.position).addScaledVector(this._toTarget, targetLead);
        this._desiredFocus.lerp(this._targetFocus, aim);
        this._resolveDesiredPosition(input, config);
    }

    private _resolveDesiredPosition(
        input: WorldFlowMovementCameraInput,
        config: WorldFlowMovementLabConfig["camera"],
    ) {
        resolveCameraPointAlongHeroLine(
            input.position,
            this.snapshot.desiredPosition,
            input.obstacles ?? [],
            input.collisionClearance ?? 0,
            config.maxHeroRadius,
            this._cameraResolve,
            this._safetyScratch,
        );
        this.snapshot.desiredPosition.copy(this._cameraResolve.position);
    }

    private _applySweptObstacleGuard(input: WorldFlowMovementCameraInput) {
        let bestFraction = Number.POSITIVE_INFINITY;
        let hit = false;
        const obstacles = input.obstacles ?? [];
        const clearance = input.collisionClearance ?? 0;
        for (let index = 0; index < obstacles.length; index += 1) {
            const obstacle = obstacles[index];
            if (!sweepSegmentAgainstExpandedSphere(
                this._previousFinal,
                this.snapshot.finalPosition,
                obstacle.center,
                obstacle.radius,
                clearance,
                this._sweep,
            )) continue;
            if (this._sweep.startsInside || this._sweep.fraction >= bestFraction) continue;
            bestFraction = this._sweep.fraction;
            this._sweepPoint.copy(this._sweep.point);
            this._sweepNormal.copy(this._sweep.normal);
            hit = true;
        }
        if (!hit) return;
        this.snapshot.finalPosition.copy(this._sweepPoint)
            .addScaledVector(this._sweepNormal, 0.02);
        const inwardSpeed = this.snapshot.velocity.dot(this._sweepNormal);
        if (inwardSpeed < 0) {
            this.snapshot.velocity.addScaledVector(this._sweepNormal, -inwardSpeed);
        }
    }

    private _stepSpring(
        value: THREE.Vector3,
        velocity: THREE.Vector3,
        target: THREE.Vector3,
        omega: number,
        delta: number,
    ) {
        if (delta <= 0) return;
        // Stable implicit critically-damped step. Unlike explicit Euler this
        // remains bounded at 20–30 fps for the editable response range.
        const frequency = Math.max(0.0001, omega);
        const f = 1 + 2 * delta * frequency;
        const oo = frequency * frequency;
        const hoo = delta * oo;
        const hhoo = delta * hoo;
        const inverse = 1 / (f + hhoo);
        const px = value.x;
        const py = value.y;
        const pz = value.z;
        const vx = velocity.x;
        const vy = velocity.y;
        const vz = velocity.z;
        value.set(
            (f * px + delta * vx + hhoo * target.x) * inverse,
            (f * py + delta * vy + hhoo * target.y) * inverse,
            (f * pz + delta * vz + hhoo * target.z) * inverse,
        );
        velocity.set(
            (vx + hoo * (target.x - px)) * inverse,
            (vy + hoo * (target.y - py)) * inverse,
            (vz + hoo * (target.z - pz)) * inverse,
        );
    }

    private _applyRadiusGuard(heroPosition: THREE.Vector3, maxRadiusValue: number) {
        const maxRadius = Math.max(1, maxRadiusValue);
        this._radial.copy(this.snapshot.finalPosition).sub(heroPosition);
        const radius = this._radial.length();
        if (radius <= maxRadius || radius <= 0.000001) return;
        this._radial.multiplyScalar(1 / radius);
        this.snapshot.finalPosition.copy(heroPosition).addScaledVector(this._radial, maxRadius);
        const outwardSpeed = this.snapshot.velocity.dot(this._radial);
        if (outwardSpeed > 0) this.snapshot.velocity.addScaledVector(this._radial, -outwardSpeed);
    }
}
