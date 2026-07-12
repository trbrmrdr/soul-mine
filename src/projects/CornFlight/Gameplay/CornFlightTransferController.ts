import * as THREE from "three";
import type { CornFlightConfig } from "../CornFlightConfig";
import type { CornFlightAirplane } from "../Objects/Airplane";
import type { CornFlightPlanetEntryFrame } from "../Objects/Planet";
import { CornFlightTransferRoutePlan } from "../Transfer/CornFlightTransferRoutePlan";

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
    private readonly _routePlan: CornFlightTransferRoutePlan;
    private readonly _position = new THREE.Vector3();
    private readonly _tangent = new THREE.Vector3(1, 0, 0);
    private readonly _up = new THREE.Vector3(0, 1, 0);
    private readonly _right = new THREE.Vector3(0, 0, 1);
    private readonly _correctedUp = new THREE.Vector3(0, 1, 0);
    private readonly _sourceQuaternion = new THREE.Quaternion();
    private readonly _orientation = new THREE.Quaternion();
    private readonly _bank = new THREE.Quaternion();
    private readonly _basis = new THREE.Matrix4();
    private _entryFrame: CornFlightPlanetEntryFrame | null = null;
    private _curveLength = 1;
    private _departureSpeed = 1;
    private _arrivalSpeed = 1;

    constructor(private readonly _config: CornFlightConfig) {
        this._routePlan = new CornFlightTransferRoutePlan(_config);
    }

    prepare(
        airplane: CornFlightAirplane,
        sourceCenter: THREE.Vector3,
        sourceRadius: number,
        targetCenter: THREE.Vector3,
        targetRadius: number,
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
        this._routePlan.build({
            start,
            startForward,
            sourceCenter,
            sourceRadius,
            targetCenter,
            targetRadius,
            entryFrame,
        });
        this._curveLength = this._routePlan.length;
        this._departureSpeed = Math.max(0.01, departureSpeed * this._config.transfer.departureSpeedScale);
        this._arrivalSpeed = Math.max(0.01, arrivalSpeed * this._config.transfer.arrivalSpeedScale);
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
        sourceRadius: number,
        targetCenter: THREE.Vector3,
        targetRadius: number,
        entryFrame: CornFlightPlanetEntryFrame,
        departureForward?: THREE.Vector3,
        departureSpeed = 1,
        arrivalSpeed = 1,
    ) {
        if (!this.prepare(
            airplane,
            sourceCenter,
            sourceRadius,
            targetCenter,
            targetRadius,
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

        this._routePlan.getPoint(progress, this._position);
        this._routePlan.getTangent(progress, this._tangent);
        this._routePlan.getUp(progress, this._up);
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
        return this._routePlan.getPoint(progress, target);
    }

    getTangent(progress: number, target = new THREE.Vector3()) {
        return this._routePlan.getTangent(progress, target);
    }

    getUp(progress: number, target = new THREE.Vector3()) {
        return this._routePlan.getUp(progress, target);
    }

    placeAtRouteProgress(progress: number, airplane: CornFlightAirplane) {
        const value = THREE.MathUtils.clamp(progress, 0, 1);
        this._routePlan.getPoint(value, this._position);
        this._routePlan.getTangent(value, this._tangent);
        this.getUp(value, this._up);
        this._setOrientation(this._tangent, this._up);
        airplane.position.copy(this._position);
        airplane.quaternion.copy(this._orientation);
        airplane.scale.setScalar(this._config.airplane.scale);
    }

    getEntryFrame() {
        return this._entryFrame;
    }

    getRoutePlan() {
        return this._routePlan;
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
