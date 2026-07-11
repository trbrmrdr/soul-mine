import * as THREE from "three";
import type { CornFlightConfig } from "../CornFlightConfig";
import type { CornFlightAirplane } from "../Objects/Airplane";
import type { CornFlightPlanetEntryFrame } from "../Objects/Planet";

export type CornFlightTransferRuntime = {
    active: boolean;
    progress: number;
    routeProgress: number;
    phase: "local" | "takeoff" | "cruise" | "approach" | "landing";
};

const LOCAL_FORWARD = new THREE.Vector3(1, 0, 0);

export class CornFlightTransferController {
    readonly runtime: CornFlightTransferRuntime = {
        active: false,
        progress: 0,
        routeProgress: 0,
        phase: "local",
    };

    private _elapsed = 0;
    private _curve = new THREE.CurvePath<THREE.Vector3>();
    private readonly _position = new THREE.Vector3();
    private readonly _tangent = new THREE.Vector3(1, 0, 0);
    private readonly _up = new THREE.Vector3(0, 1, 0);
    private readonly _right = new THREE.Vector3(0, 0, 1);
    private readonly _correctedUp = new THREE.Vector3(0, 1, 0);
    private readonly _sourceUp = new THREE.Vector3(0, 1, 0);
    private readonly _targetUp = new THREE.Vector3(0, 1, 0);
    private readonly _sourceQuaternion = new THREE.Quaternion();
    private readonly _orientation = new THREE.Quaternion();
    private readonly _bank = new THREE.Quaternion();
    private readonly _basis = new THREE.Matrix4();
    private _entryFrame: CornFlightPlanetEntryFrame | null = null;
    private _curveLength = 1;
    private _departureSpeed = 1;
    private _arrivalSpeed = 1;

    constructor(private readonly _config: CornFlightConfig) {}

    prepare(
        airplane: CornFlightAirplane,
        sourceCenter: THREE.Vector3,
        entryFrame: CornFlightPlanetEntryFrame,
        departureForward?: THREE.Vector3,
        departureSpeed = 1,
        arrivalSpeed = 1,
    ) {
        if (this.runtime.active || !this._config.transfer.enabled) return false;

        const start = airplane.getWorldPosition(new THREE.Vector3());
        const startQuaternion = airplane.getWorldQuaternion(new THREE.Quaternion());
        const sourceNormal = start.clone().sub(sourceCenter).normalize();
        const startForward = departureForward?.clone()
            ?? LOCAL_FORWARD.clone().applyQuaternion(startQuaternion);
        startForward.addScaledVector(sourceNormal, -startForward.dot(sourceNormal)).normalize();
        if (startForward.lengthSq() < 0.0001) {
            startForward.copy(LOCAL_FORWARD).applyQuaternion(startQuaternion).normalize();
        }
        const travel = entryFrame.point.clone().sub(start);
        const distance = Math.max(1, travel.length());
        const lateral = startForward.clone().cross(travel).normalize();
        if (lateral.lengthSq() < 0.0001) lateral.copy(entryFrame.right);
        const routeDirection = entryFrame.point.clone().sub(start).normalize();
        const arcNormal = sourceNormal.clone().add(entryFrame.normal);
        if (arcNormal.lengthSq() < 0.0001) arcNormal.copy(sourceNormal);
        arcNormal.normalize();
        const midpoint = start.clone().lerp(entryFrame.point, 0.5)
            .addScaledVector(arcNormal, this._config.transfer.arcHeight)
            .addScaledVector(lateral, this._config.transfer.lateralArc);
        const endpointHandle = distance * this._config.transfer.endpointHandle;
        const midpointHandle = distance * this._config.transfer.midpointHandle;
        const firstControl = start.clone().addScaledVector(startForward, endpointHandle);
        const firstMidControl = midpoint.clone().addScaledVector(routeDirection, -midpointHandle);
        const secondMidControl = midpoint.clone().addScaledVector(routeDirection, midpointHandle);
        const finalControl = entryFrame.point.clone().addScaledVector(entryFrame.forward, -endpointHandle);

        this._curve = new THREE.CurvePath<THREE.Vector3>();
        this._curve.add(new THREE.CubicBezierCurve3(start, firstControl, firstMidControl, midpoint));
        this._curve.add(new THREE.CubicBezierCurve3(midpoint, secondMidControl, finalControl, entryFrame.point.clone()));
        this._curveLength = Math.max(1, this._curve.getLength());
        this._departureSpeed = Math.max(0.01, departureSpeed * this._config.transfer.departureSpeedScale);
        this._arrivalSpeed = Math.max(0.01, arrivalSpeed * this._config.transfer.arrivalSpeedScale);
        this._sourceUp.copy(sourceNormal);
        this._targetUp.copy(entryFrame.normal);
        this._sourceQuaternion.copy(startQuaternion);
        this._entryFrame = {
            point: entryFrame.point.clone(),
            normal: entryFrame.normal.clone(),
            forward: entryFrame.forward.clone(),
            right: entryFrame.right.clone(),
            quaternion: entryFrame.quaternion.clone(),
        };
        this._elapsed = 0;
        this.runtime.active = false;
        this.runtime.progress = 0;
        this.runtime.routeProgress = 0;
        this.runtime.phase = "local";
        return true;
    }

    start(
        airplane: CornFlightAirplane,
        sourceCenter: THREE.Vector3,
        entryFrame: CornFlightPlanetEntryFrame,
        departureForward?: THREE.Vector3,
        departureSpeed = 1,
        arrivalSpeed = 1,
    ) {
        if (!this.prepare(
            airplane,
            sourceCenter,
            entryFrame,
            departureForward,
            departureSpeed,
            arrivalSpeed,
        )) return false;
        this.runtime.active = true;
        this.runtime.phase = "takeoff";
        return true;
    }

    update(delta: number, airplane: CornFlightAirplane) {
        if (!this.runtime.active) return false;
        this._elapsed += delta;
        const linearProgress = THREE.MathUtils.clamp(
            this._elapsed / Math.max(0.01, this._config.transfer.duration),
            0,
            1,
        );
        const progress = this._motionProgress(linearProgress);
        this.runtime.progress = linearProgress;
        this.runtime.routeProgress = progress;
        this.runtime.phase = linearProgress < 0.2
            ? "takeoff"
            : linearProgress < 0.72
                ? "cruise"
                : linearProgress < 0.92
                    ? "approach"
                    : "landing";

        this._curve.getPointAt(progress, this._position);
        this._curve.getTangentAt(progress, this._tangent).normalize();
        this._up.copy(this._sourceUp).lerp(this._targetUp, progress).normalize();
        this._setOrientation(this._tangent, this._up);

        airplane.position.copy(this._position);
        const bankAmount = Math.sin(linearProgress * Math.PI) * this._config.transfer.takeoffBank;
        this._bank.setFromAxisAngle(LOCAL_FORWARD, bankAmount);
        const departureBlend = THREE.MathUtils.smoothstep(progress, 0, 0.16);
        airplane.quaternion.copy(this._sourceQuaternion)
            .slerp(this._orientation, departureBlend)
            .multiply(this._bank);
        airplane.scale.setScalar(
            this._config.airplane.scale * (1 + Math.sin(linearProgress * Math.PI) * 0.7),
        );
        airplane.updateTransfer(delta);

        if (linearProgress < 1) return false;
        if (this._entryFrame) {
            airplane.position.copy(this._entryFrame.point);
            airplane.quaternion.copy(this._entryFrame.quaternion);
        }
        airplane.scale.setScalar(this._config.airplane.scale);
        this.runtime.active = false;
        this.runtime.progress = 1;
        this.runtime.routeProgress = 1;
        this.runtime.phase = "landing";
        return true;
    }

    getPoint(progress: number, target = new THREE.Vector3()) {
        return this._curve.getPointAt(THREE.MathUtils.clamp(progress, 0, 1), target);
    }

    getTangent(progress: number, target = new THREE.Vector3()) {
        return this._curve.getTangentAt(THREE.MathUtils.clamp(progress, 0, 1), target).normalize();
    }

    getUp(progress: number, target = new THREE.Vector3()) {
        return target.copy(this._sourceUp)
            .lerp(this._targetUp, THREE.MathUtils.clamp(progress, 0, 1))
            .normalize();
    }

    placeAtRouteProgress(progress: number, airplane: CornFlightAirplane) {
        const value = THREE.MathUtils.clamp(progress, 0, 1);
        this._curve.getPointAt(value, this._position);
        this._curve.getTangentAt(value, this._tangent).normalize();
        this.getUp(value, this._up);
        this._setOrientation(this._tangent, this._up);
        airplane.position.copy(this._position);
        airplane.quaternion.copy(this._orientation);
        airplane.scale.setScalar(this._config.airplane.scale);
    }

    getEntryFrame() {
        return this._entryFrame;
    }

    reset() {
        this._elapsed = 0;
        this.runtime.active = false;
        this.runtime.progress = 0;
        this.runtime.routeProgress = 0;
        this.runtime.phase = "local";
        this._entryFrame = null;
    }

    private _setOrientation(forward: THREE.Vector3, up: THREE.Vector3) {
        this._right.crossVectors(forward, up).normalize();
        if (this._right.lengthSq() < 0.0001) this._right.set(0, 0, 1);
        this._correctedUp.crossVectors(this._right, forward).normalize();
        this._basis.makeBasis(forward, this._correctedUp, this._right);
        this._orientation.setFromRotationMatrix(this._basis);
    }

    private _motionProgress(time: number) {
        const t = THREE.MathUtils.clamp(time, 0, 1);
        const duration = Math.max(0.01, this._config.transfer.duration);
        const m0 = THREE.MathUtils.clamp(this._departureSpeed * duration / this._curveLength, 0.02, 2.5);
        const m1 = THREE.MathUtils.clamp(this._arrivalSpeed * duration / this._curveLength, 0.02, 2.5);
        const t2 = t * t;
        const t3 = t2 * t;
        const h10 = t3 - 2 * t2 + t;
        const h01 = -2 * t3 + 3 * t2;
        const h11 = t3 - t2;
        return THREE.MathUtils.clamp(h10 * m0 + h01 + h11 * m1, 0, 1);
    }
}
