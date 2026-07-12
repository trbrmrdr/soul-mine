import * as THREE from "three";
import type { CornFlightConfig } from "../CornFlightConfig";

export type CornFlightChaseLandingPose = {
    position: THREE.Vector3;
    lookAt: THREE.Vector3;
    up: THREE.Vector3;
    fov: number;
};

export class CornFlightChaseCameraRig {
    private readonly _desired = new THREE.Vector3();
    private readonly _lookAt = new THREE.Vector3();

    constructor(private readonly _config: CornFlightConfig) {}

    update(
        delta: number,
        camera: THREE.PerspectiveCamera,
        airplanePosition: THREE.Vector3,
        forward: THREE.Vector3,
        up: THREE.Vector3,
    ) {
        this.getLandingPose(airplanePosition, forward, up, {
            position: this._desired,
            lookAt: this._lookAt,
            up,
            fov: this._config.chase.cameraFov,
        });
        const response = delta > 0
            ? 1 - Math.exp(-this._config.chase.cameraDamping * delta)
            : 1;
        camera.position.lerp(this._desired, response);
        camera.up.lerp(up, response).normalize();
        camera.lookAt(this._lookAt);
        if (Math.abs(camera.fov - this._config.chase.cameraFov) > 0.001) {
            camera.fov = THREE.MathUtils.lerp(camera.fov, this._config.chase.cameraFov, response);
            camera.updateProjectionMatrix();
        }
        return this._lookAt;
    }

    getLandingPose(
        airplanePosition: THREE.Vector3,
        forward: THREE.Vector3,
        up: THREE.Vector3,
        target: CornFlightChaseLandingPose,
    ) {
        target.position.copy(airplanePosition)
            .addScaledVector(forward, -this._config.chase.cameraDistance)
            .addScaledVector(up, this._config.chase.cameraHeight);
        target.lookAt.copy(airplanePosition)
            .addScaledVector(forward, this._config.chase.cameraLookAhead);
        target.up.copy(up).normalize();
        target.fov = this._config.chase.cameraFov;
        return target;
    }
}
