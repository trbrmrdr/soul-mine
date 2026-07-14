import * as THREE from "three";

const MAX_PITCH = THREE.MathUtils.degToRad(68);

/**
 * Накладывает пользовательский orbit на готовую project-camera pose.
 * Перед следующим camera update базовая pose восстанавливается, поэтому input
 * не попадает обратно в chase damping и не накапливает ошибку кадр за кадром.
 */
export class CornFlightCameraInputRig {
    private readonly _basePosition = new THREE.Vector3();
    private readonly _baseUp = new THREE.Vector3(0, 1, 0);
    private readonly _axisUp = new THREE.Vector3(0, 1, 0);
    private readonly _offset = new THREE.Vector3();
    private readonly _view = new THREE.Vector3();
    private readonly _right = new THREE.Vector3(1, 0, 0);
    private readonly _yawRotation = new THREE.Quaternion();
    private readonly _pitchRotation = new THREE.Quaternion();
    private _yaw = 0;
    private _pitch = 0;
    private _hasAppliedPose = false;

    addInput(yawDelta: number, pitchDelta: number) {
        const yaw = Number.isFinite(yawDelta) ? yawDelta : 0;
        const pitch = Number.isFinite(pitchDelta) ? pitchDelta : 0;
        this._yaw = THREE.MathUtils.euclideanModulo(this._yaw + yaw + Math.PI, Math.PI * 2) - Math.PI;
        this._pitch = THREE.MathUtils.clamp(this._pitch + pitch, -MAX_PITCH, MAX_PITCH);
    }

    restoreBasePose(camera: THREE.Camera) {
        if (!this._hasAppliedPose) return;
        camera.position.copy(this._basePosition);
        camera.up.copy(this._baseUp);
        this._hasAppliedPose = false;
    }

    apply(camera: THREE.Camera, lookAt: THREE.Vector3, up: THREE.Vector3) {
        if (Math.abs(this._yaw) <= 0.000001 && Math.abs(this._pitch) <= 0.000001) return;
        this._basePosition.copy(camera.position);
        this._baseUp.copy(camera.up);
        this._axisUp.copy(up);
        if (this._axisUp.lengthSq() <= 0.000001) this._axisUp.copy(camera.up);
        if (this._axisUp.lengthSq() <= 0.000001) this._axisUp.set(0, 1, 0);
        else this._axisUp.normalize();

        this._offset.copy(this._basePosition).sub(lookAt);
        if (this._offset.lengthSq() <= 0.000001) return;
        this._yawRotation.setFromAxisAngle(this._axisUp, this._yaw);
        this._offset.applyQuaternion(this._yawRotation);

        this._view.copy(this._offset).multiplyScalar(-1).normalize();
        this._right.crossVectors(this._view, this._axisUp);
        if (this._right.lengthSq() <= 0.000001) this._right.set(1, 0, 0);
        else this._right.normalize();
        this._pitchRotation.setFromAxisAngle(this._right, this._pitch);
        this._offset.applyQuaternion(this._pitchRotation);

        camera.position.copy(lookAt).add(this._offset);
        camera.up.copy(this._axisUp);
        camera.lookAt(lookAt);
        this._hasAppliedPose = true;
    }

    reset(camera?: THREE.Camera) {
        if (camera) this.restoreBasePose(camera);
        this._yaw = 0;
        this._pitch = 0;
    }
}

export default CornFlightCameraInputRig;
