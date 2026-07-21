import { Camera, Matrix4, Quaternion, Vector3 } from "three";

import type { WorldMapCameraPose } from "./WorldMapConfig";
import type { WorldMapRuntime } from "./WorldMapRuntime";

type CameraReturnPose = {
    position: Vector3;
    quaternion: Quaternion;
    up: Vector3;
    target: Vector3;
    zoom: number;
};

const FALLBACK_FOCUS_DISTANCE = 60;

/**
 * Узкий host-controller камеры World Map. Runtime карты остаётся чистой
 * проекцией: он сообщает layout/config, но не захватывает camera/input.
 */
export class WorldMapCameraFlight {
    private _pending = false;
    private _active = false;
    private _mapPoseEstablished = false;
    private _time = 0;
    private readonly _duration = 0.9;
    private readonly _fromPosition = new Vector3();
    private readonly _fromQuaternion = new Quaternion();
    private readonly _fromTarget = new Vector3();
    private _fromFocusDistance = FALLBACK_FOCUS_DISTANCE;
    private readonly _toPosition = new Vector3();
    private readonly _toQuaternion = new Quaternion();
    private readonly _toTarget = new Vector3();
    private _toFocusDistance = FALLBACK_FOCUS_DISTANCE;
    private readonly _lookMatrix = new Matrix4();
    private readonly _forward = new Vector3();
    private readonly _fallbackTarget = new Vector3();
    private readonly _returnPose: CameraReturnPose = {
        position: new Vector3(),
        quaternion: new Quaternion(),
        up: new Vector3(0, 1, 0),
        target: new Vector3(),
        zoom: 1,
    };
    private _hasReturnPose = false;

    get hasEstablishedMapPose() { return this._mapPoseEstablished; }

    requestStart() {
        this._pending = true;
        this._active = false;
        this._mapPoseEstablished = false;
        this._time = 0;
    }

    cancel() {
        this._pending = false;
        this._active = false;
    }

    captureReturnPose(camera: Camera, orbitTarget: Vector3 | null) {
        const snapshot = this._returnPose;
        snapshot.position.copy(camera.position);
        snapshot.quaternion.copy(camera.quaternion);
        snapshot.up.copy(camera.up);
        snapshot.target.copy(this._resolveTarget(camera, orbitTarget));
        snapshot.zoom = this._readZoom(camera);
        this._hasReturnPose = true;
    }

    restoreReturnPose(camera: Camera, orbitTarget: Vector3 | null) {
        if (!this._hasReturnPose) return false;
        const snapshot = this._returnPose;
        camera.position.copy(snapshot.position);
        camera.quaternion.copy(snapshot.quaternion);
        camera.up.copy(snapshot.up);
        this._writeZoom(camera, snapshot.zoom);
        orbitTarget?.copy(snapshot.target);
        camera.updateMatrixWorld(true);
        this._hasReturnPose = false;
        return true;
    }

    discardReturnPose() {
        this._hasReturnPose = false;
    }

    restoreMapPose(
        pose: Readonly<WorldMapCameraPose>,
        camera: Camera,
        orbitTarget: Vector3 | null,
    ) {
        camera.position.set(pose.x, pose.y, pose.z);
        this._toTarget.set(pose.tx, pose.ty, pose.tz);
        camera.lookAt(this._toTarget);
        orbitTarget?.copy(this._toTarget);
        camera.updateMatrixWorld(true);
        this._mapPoseEstablished = true;
    }

    captureMapPose(camera: Camera, orbitTarget: Vector3 | null): WorldMapCameraPose {
        const target = this._resolveTarget(camera, orbitTarget);
        return {
            x: camera.position.x,
            y: camera.position.y,
            z: camera.position.z,
            tx: target.x,
            ty: target.y,
            tz: target.z,
        };
    }

    /**
     * Вызывается после keyboard/orbit update, но до follow/save/render BaseApp.
     * Возвращает true, когда transform/Orbit target были синхронизированы.
     */
    prepareFrame(
        map: WorldMapRuntime,
        camera: Camera,
        orbitTarget: Vector3 | null,
        delta: number,
    ) {
        const editor = map.config.editor;
        if (!editor.enabled || editor.view_camera === "hero") {
            this.cancel();
            return false;
        }
        if (this._pending && !this._begin(map, camera, orbitTarget)) return false;
        if (!this._active) return false;

        this._time = Math.min(
            1,
            this._time + Math.max(0, delta) / Math.max(0.1, this._duration),
        );
        const eased = this._time * this._time * (3 - 2 * this._time);
        camera.position.lerpVectors(this._fromPosition, this._toPosition, eased);
        camera.quaternion.slerpQuaternions(
            this._fromQuaternion,
            this._toQuaternion,
            eased,
        );

        const focusDistance = this._fromFocusDistance
            + (this._toFocusDistance - this._fromFocusDistance) * eased;
        const target = orbitTarget ?? this._fallbackTarget;
        target.copy(camera.position).addScaledVector(
            this._cameraForward(camera),
            focusDistance,
        );
        if (this._time >= 1) {
            target.copy(this._toTarget);
            this._active = false;
        }
        camera.updateMatrixWorld(true);
        return true;
    }

    private _begin(
        map: WorldMapRuntime,
        camera: Camera,
        orbitTarget: Vector3 | null,
    ) {
        const pose = map.config.editor.map_camera;
        if (pose) {
            this._toPosition.set(pose.x, pose.y, pose.z);
            this._toTarget.set(pose.tx, pose.ty, pose.tz);
        } else {
            const layout = map.getDocumentLayout();
            if (!layout) return false;
            const page = layout.selectedPage.bounds;
            const span = Math.max(1, layout.bounds.sizeX, layout.bounds.sizeZ);
            this._toPosition.set(
                page.centerX,
                layout.bounds.maxY + span * 0.35,
                page.centerZ + Math.max(page.sizeZ, span * 0.18),
            );
            this._toTarget.set(page.centerX, page.centerY, page.centerZ);
        }

        this._fromPosition.copy(camera.position);
        this._fromQuaternion.copy(camera.quaternion);
        this._fromTarget.copy(this._resolveTarget(camera, orbitTarget));
        this._fromFocusDistance = Math.max(
            0.001,
            this._fromPosition.distanceTo(this._fromTarget),
        );
        this._toFocusDistance = Math.max(
            0.001,
            this._toPosition.distanceTo(this._toTarget),
        );
        this._lookMatrix.lookAt(this._toPosition, this._toTarget, camera.up);
        this._toQuaternion.setFromRotationMatrix(this._lookMatrix);
        this._time = 0;
        this._pending = false;
        this._active = true;
        this._mapPoseEstablished = true;
        return true;
    }

    private _resolveTarget(camera: Camera, orbitTarget: Vector3 | null) {
        if (
            orbitTarget
            && Number.isFinite(orbitTarget.x)
            && Number.isFinite(orbitTarget.y)
            && Number.isFinite(orbitTarget.z)
            && orbitTarget.distanceToSquared(camera.position) > 0.000001
        ) {
            return orbitTarget;
        }
        return this._fallbackTarget.copy(camera.position).addScaledVector(
            this._cameraForward(camera),
            FALLBACK_FOCUS_DISTANCE,
        );
    }

    private _cameraForward(camera: Camera) {
        return this._forward.set(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
    }

    private _readZoom(camera: Camera) {
        const zoom = Number((camera as Camera & { zoom?: number }).zoom);
        return Number.isFinite(zoom) ? zoom : 1;
    }

    private _writeZoom(camera: Camera, zoom: number) {
        const projectionCamera = camera as Camera & {
            zoom?: number;
            updateProjectionMatrix?: () => void;
        };
        if (typeof projectionCamera.zoom === "number") projectionCamera.zoom = zoom;
        projectionCamera.updateProjectionMatrix?.();
    }
}
