import * as THREE from "three";
import type { CornFlightConfig } from "../CornFlightConfig";
import type { CornFlightAirplane } from "../Objects/Airplane";

export type CornFlightTransferRuntime = {
    active: boolean;
    progress: number;
    phase: "local" | "takeoff" | "cruise" | "approach" | "landing";
};

export class CornFlightTransferController {
    readonly runtime: CornFlightTransferRuntime = {
        active: false,
        progress: 0,
        phase: "local",
    };

    private _elapsed = 0;
    private _curve = new THREE.CubicBezierCurve3(
        new THREE.Vector3(),
        new THREE.Vector3(),
        new THREE.Vector3(),
        new THREE.Vector3(),
    );
    private readonly _position = new THREE.Vector3();
    private readonly _tangent = new THREE.Vector3(1, 0, 0);
    private readonly _forward = new THREE.Vector3(1, 0, 0);
    private readonly _orientation = new THREE.Quaternion();
    private readonly _bank = new THREE.Quaternion();

    constructor(private readonly _config: CornFlightConfig) {}

    start(
        airplane: CornFlightAirplane,
        sourceCenter: THREE.Vector3,
        targetCenter: THREE.Vector3,
        landingPoint: THREE.Vector3,
    ) {
        if (this.runtime.active || !this._config.transfer.enabled) return false;
        const start = airplane.getWorldPosition(new THREE.Vector3());
        const travel = landingPoint.clone().sub(start);
        const distance = Math.max(1, travel.length());
        const direction = travel.normalize();
        const sourceNormal = start.clone().sub(sourceCenter).normalize();
        const p1 = start.clone()
            .addScaledVector(direction, distance * 0.22)
            .addScaledVector(sourceNormal, this._config.transfer.arcHeight)
            .add(new THREE.Vector3(0, 0, this._config.transfer.lateralArc));
        const landingTangent = new THREE.Vector3(1, 0, 0);
        const p2 = landingPoint.clone()
            .addScaledVector(landingTangent, -distance * 0.18);
        this._curve = new THREE.CubicBezierCurve3(start, p1, p2, landingPoint.clone());
        this._elapsed = 0;
        this.runtime.active = true;
        this.runtime.progress = 0;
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
        const progress = THREE.MathUtils.smootherstep(linearProgress, 0, 1);
        this.runtime.progress = linearProgress;
        this.runtime.phase = linearProgress < 0.2
            ? "takeoff"
            : linearProgress < 0.72
                ? "cruise"
                : linearProgress < 0.92
                    ? "approach"
                    : "landing";

        this._curve.getPoint(progress, this._position);
        this._curve.getTangent(progress, this._tangent).normalize();
        airplane.position.copy(this._position);
        this._orientation.setFromUnitVectors(this._forward, this._tangent);
        const bankAmount = Math.sin(linearProgress * Math.PI) * this._config.transfer.takeoffBank;
        this._bank.setFromAxisAngle(this._forward, bankAmount);
        airplane.quaternion.copy(this._orientation).multiply(this._bank);
        airplane.updateTransfer(delta);

        if (linearProgress < 1) return false;
        this.runtime.active = false;
        this.runtime.progress = 1;
        this.runtime.phase = "landing";
        return true;
    }

    getPoint(progress: number, target = new THREE.Vector3()) {
        return this._curve.getPoint(THREE.MathUtils.clamp(progress, 0, 1), target);
    }

    reset() {
        this._elapsed = 0;
        this.runtime.active = false;
        this.runtime.progress = 0;
        this.runtime.phase = "local";
    }
}
