import * as THREE from "three";
import type { CornFlightConfig } from "../CornFlightConfig";
import type { CornFlightFlightRuntime, CornFlightAirplane } from "../Objects/Airplane";

export type CornFlightChaseRuntime = {
    speed: number;
    altitude: number;
    verticalSpeed: number;
    turnInput: number;
};

const LOCAL_UP = new THREE.Vector3(0, 1, 0);
const LOCAL_ORBIT_AXIS = new THREE.Vector3(0, 0, 1);

export class CornFlightChaseController {
    readonly runtime: CornFlightChaseRuntime;
    private readonly _yaw = new THREE.Quaternion();
    private readonly _step = new THREE.Quaternion();

    constructor(private readonly _config: CornFlightConfig) {
        this.runtime = {
            speed: _config.chase.minSpeed,
            altitude: 0,
            verticalSpeed: 0,
            turnInput: 0,
        };
    }

    syncFromAirplane(airplane: CornFlightAirplane, radius: number, speed: number) {
        this.runtime.speed = THREE.MathUtils.clamp(
            Number(speed) || this._config.chase.minSpeed,
            this._config.chase.minSpeed,
            this._config.chase.maxSpeed,
        );
        this.runtime.altitude = THREE.MathUtils.clamp(
            airplane.position.y - radius - this._config.airplane.defaultHeight,
            this._config.chase.minAltitude,
            this._config.chase.maxAltitude,
        );
        this.runtime.verticalSpeed = 0;
    }

    resetAfterLanding(speed: number) {
        this.runtime.speed = THREE.MathUtils.clamp(
            Number(speed) || this._config.chase.minSpeed,
            this._config.chase.minSpeed,
            this._config.chase.maxSpeed,
        );
        this.runtime.altitude = 0;
        this.runtime.verticalSpeed = 0;
        this.runtime.turnInput = 0;
    }

    update(
        delta: number,
        axes: THREE.Vector2,
        verticalInput: number,
        frame: THREE.Group,
        airplane: CornFlightAirplane,
        radius: number,
        flightRuntime: CornFlightFlightRuntime,
    ) {
        const config = this._config.chase;
        if (axes.y > 0) {
            this.runtime.speed += axes.y * config.acceleration * delta;
        } else if (axes.y < 0) {
            this.runtime.speed += axes.y * config.brake * delta;
        }
        this.runtime.speed = THREE.MathUtils.clamp(this.runtime.speed, config.minSpeed, config.maxSpeed);
        this.runtime.turnInput = axes.x;

        const yawAngle = -axes.x * config.turnRate * delta;
        if (Math.abs(yawAngle) > 0.000001) {
            this._yaw.setFromAxisAngle(LOCAL_UP, yawAngle);
            frame.quaternion.multiply(this._yaw).normalize();
        }
        const orbitStep = this.runtime.speed * config.orbitSpeedScale * delta;
        this._step.setFromAxisAngle(LOCAL_ORBIT_AXIS, -orbitStep);
        frame.quaternion.multiply(this._step).normalize();

        const targetVerticalSpeed = verticalInput * config.climbSpeed;
        const response = 1 - Math.exp(-config.climbResponse * delta);
        this.runtime.verticalSpeed = THREE.MathUtils.lerp(
            this.runtime.verticalSpeed,
            targetVerticalSpeed,
            response,
        );
        this.runtime.altitude = THREE.MathUtils.clamp(
            this.runtime.altitude + this.runtime.verticalSpeed * delta,
            config.minAltitude,
            config.maxAltitude,
        );
        if (
            this.runtime.altitude === config.minAltitude
            || this.runtime.altitude === config.maxAltitude
        ) {
            this.runtime.verticalSpeed *= 0.35;
        }

        airplane.updateChase(
            delta,
            axes.x,
            verticalInput,
            this.runtime.altitude,
            flightRuntime,
        );
        return this.runtime;
    }
}
