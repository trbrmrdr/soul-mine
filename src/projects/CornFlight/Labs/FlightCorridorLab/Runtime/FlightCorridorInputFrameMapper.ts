import * as THREE from "three";

/**
 * Переводит экранный analog-вектор в локальные right/up оси героя.
 *
 * AppInputRouter гарантирует одинаковые знаки устройств: вправо/вверх —
 * положительные значения. Этот mapper сохраняет такой экранный смысл даже
 * тогда, когда camera rig смотрит на героя с противоположной стороны или
 * пользователь довернул камеру общим camera-stick.
 */
export class FlightCorridorInputFrameMapper {
    readonly axes = new THREE.Vector2();

    private readonly _cameraQuaternion = new THREE.Quaternion();
    private readonly _screenRight = new THREE.Vector3();
    private readonly _screenUp = new THREE.Vector3();
    private readonly _worldIntent = new THREE.Vector3();

    map(
        inputX: number,
        inputY: number,
        camera: THREE.Camera,
        localRight: THREE.Vector3,
        localUp: THREE.Vector3,
    ) {
        const x = THREE.MathUtils.clamp(Number(inputX) || 0, -1, 1);
        const y = THREE.MathUtils.clamp(Number(inputY) || 0, -1, 1);
        const magnitude = Math.min(1, Math.hypot(x, y));
        if (magnitude <= 0.000001) return this.axes.set(0, 0);

        camera.getWorldQuaternion(this._cameraQuaternion);
        this._screenRight.set(1, 0, 0).applyQuaternion(this._cameraQuaternion).normalize();
        this._screenUp.set(0, 1, 0).applyQuaternion(this._cameraQuaternion).normalize();
        this._worldIntent.copy(this._screenRight).multiplyScalar(x)
            .addScaledVector(this._screenUp, y);

        const mappedX = this._worldIntent.dot(localRight);
        const mappedY = this._worldIntent.dot(localUp);
        const mappedLength = Math.hypot(mappedX, mappedY);
        if (mappedLength <= 0.000001) return this.axes.set(x, y);

        return this.axes.set(
            mappedX / mappedLength * magnitude,
            mappedY / mappedLength * magnitude,
        );
    }
}

export default FlightCorridorInputFrameMapper;
