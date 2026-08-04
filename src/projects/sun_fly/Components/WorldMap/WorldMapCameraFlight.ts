import { Camera, Matrix4, Quaternion, Vector3 } from "three";

import type { WorldMapCameraPose } from "./WorldMapConfig";
import type { WorldMapRuntime } from "./WorldMapRuntime";

export type WorldMapCameraFlightPhase = "idle" | "entering" | "exiting";

export type WorldMapCameraFlightDestination = {
    position: Readonly<Vector3>;
    target: Readonly<Vector3>;
    up?: Readonly<Vector3>;
    zoom?: number;
};

export type WorldMapCameraFlightFrame = {
    updated: boolean;
    completed: Exclude<WorldMapCameraFlightPhase, "idle"> | null;
};

type CameraReturnPose = {
    position: Vector3;
    quaternion: Quaternion;
    up: Vector3;
    target: Vector3;
    zoom: number;
};

const FALLBACK_FOCUS_DISTANCE = 60;
const MIN_FLIGHT_DURATION = 0.1;
const MAX_FLIGHT_FRAME_DELTA = 0.1;
const CAMERA_EPSILON_SQ = 0.000001;

/**
 * Узкий host-controller камеры World Map. Runtime карты остаётся чистой
 * проекцией: он сообщает layout/config, но не захватывает camera/input.
 *
 * Один и тот же transient-flight обслуживает вход и выход. Retarget всегда
 * начинает новый отрезок из уже интерполированной scene-camera, поэтому
 * быстрый MAP On/Off не создаёт одно-кадровый teleport.
 */
export class WorldMapCameraFlight {
    private _phase: WorldMapCameraFlightPhase = "idle";
    private _pending = false;
    private _mapPoseEstablished = false;
    private _time = 0;
    private readonly _duration = 0.9;
    private readonly _fromPosition = new Vector3();
    private readonly _fromQuaternion = new Quaternion();
    private readonly _fromUp = new Vector3(0, 1, 0);
    private readonly _fromTarget = new Vector3();
    private _fromZoom = 1;
    private readonly _toPosition = new Vector3();
    private readonly _toQuaternion = new Quaternion();
    private readonly _toUp = new Vector3(0, 1, 0);
    private readonly _toTarget = new Vector3();
    private _toZoom = 1;
    private readonly _lookMatrix = new Matrix4();
    private readonly _forward = new Vector3();
    private readonly _fallbackTarget = new Vector3();
    private readonly _interpolatedUp = new Vector3(0, 1, 0);
    private readonly _enterFocusTarget = new Vector3();
    private readonly _enterFocusDelta = new Vector3();
    private readonly _mapRenderOffset = new Vector3();
    private _hasEnterFocusTarget = false;
    private readonly _returnPose: CameraReturnPose = {
        position: new Vector3(),
        quaternion: new Quaternion(),
        up: new Vector3(0, 1, 0),
        target: new Vector3(),
        zoom: 1,
    };
    private _hasReturnPose = false;
    private readonly _frame: WorldMapCameraFlightFrame = {
        updated: false,
        completed: null,
    };

    get phase() { return this._phase; }
    get hasEstablishedMapPose() { return this._mapPoseEstablished; }

    /**
     * `focusTarget` сдвигает только transient camera destination, сохраняя
     * authored Map framing (offset/zoom). Document и persisted map_camera при
     * этом не меняются.
     */
    requestEnter(focusTarget: Readonly<Vector3> | null = null) {
        this._hasEnterFocusTarget = focusTarget !== null;
        if (focusTarget) this._enterFocusTarget.copy(focusTarget);
        this._request("entering");
    }

    requestExit() {
        this._hasEnterFocusTarget = false;
        this._request("exiting");
    }

    cancel() {
        this._phase = "idle";
        this._pending = false;
        this._time = 0;
        this._hasEnterFocusTarget = false;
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

    discardReturnPose() {
        this._hasReturnPose = false;
    }

    restoreMapPose(
        pose: Readonly<WorldMapCameraPose>,
        map: WorldMapRuntime,
        camera: Camera,
        orbitTarget: Vector3 | null,
    ) {
        this.cancel();
        const renderOffset = map.getDocumentRenderOffset(this._mapRenderOffset);
        camera.position.set(pose.x, pose.y, pose.z).add(renderOffset);
        this._toTarget.set(pose.tx, pose.ty, pose.tz).add(renderOffset);
        camera.lookAt(this._toTarget);
        orbitTarget?.copy(this._toTarget);
        camera.updateMatrixWorld(true);
        this._mapPoseEstablished = true;
    }

    captureMapPose(
        map: WorldMapRuntime,
        camera: Camera,
        orbitTarget: Vector3 | null,
    ): WorldMapCameraPose {
        const target = this._resolveTarget(camera, orbitTarget);
        const renderOffset = map.getDocumentRenderOffset(this._mapRenderOffset);
        return {
            x: camera.position.x - renderOffset.x,
            y: camera.position.y - renderOffset.y,
            z: camera.position.z - renderOffset.z,
            tx: target.x - renderOffset.x,
            ty: target.y - renderOffset.y,
            tz: target.z - renderOffset.z,
        };
    }

    /**
     * Вызывается после keyboard/orbit update, но до follow/save/render BaseApp.
     * `dynamicReturn` нужен только для живого Hero rig: его destination может
     * двигаться во время обратного полёта. Development/Observer/Free используют
     * сохранённый snapshot вместе с настоящим Orbit target.
     */
    prepareFrame(
        map: WorldMapRuntime,
        camera: Camera,
        orbitTarget: Vector3 | null,
        delta: number,
        dynamicReturn: WorldMapCameraFlightDestination | null = null,
    ): WorldMapCameraFlightFrame {
        const frame = this._frame;
        frame.updated = false;
        frame.completed = null;
        if (this._phase === "idle") return frame;

        if (this._pending && !this._begin(map, camera, orbitTarget, dynamicReturn)) {
            return frame;
        }
        if (this._phase === "exiting" && dynamicReturn) {
            this._applyDynamicDestination(dynamicReturn, camera);
        }

        this._time = Math.min(
            1,
            this._time
                + Math.min(MAX_FLIGHT_FRAME_DELTA, Math.max(0, delta))
                    / Math.max(MIN_FLIGHT_DURATION, this._duration),
        );
        const eased = this._time * this._time * (3 - 2 * this._time);
        camera.position.lerpVectors(this._fromPosition, this._toPosition, eased);
        camera.quaternion.slerpQuaternions(
            this._fromQuaternion,
            this._toQuaternion,
            eased,
        );
        camera.up.copy(this._interpolatedUp.lerpVectors(
            this._fromUp,
            this._toUp,
            eased,
        ));
        if (camera.up.lengthSq() > CAMERA_EPSILON_SQ) camera.up.normalize();
        else camera.up.set(0, 1, 0);
        (orbitTarget ?? this._fallbackTarget).lerpVectors(
            this._fromTarget,
            this._toTarget,
            eased,
        );
        this._writeZoom(
            camera,
            this._fromZoom + (this._toZoom - this._fromZoom) * eased,
        );
        camera.updateMatrixWorld(true);
        frame.updated = true;

        if (this._time < 1) return frame;

        const completed = this._phase;
        this._applyDestination(camera, orbitTarget);
        this._phase = "idle";
        this._pending = false;
        this._time = 0;
        this._mapPoseEstablished = completed === "entering";
        if (completed === "entering") this._hasEnterFocusTarget = false;
        frame.completed = completed;
        return frame;
    }

    private _request(phase: Exclude<WorldMapCameraFlightPhase, "idle">) {
        this._phase = phase;
        this._pending = true;
        this._time = 0;
        this._mapPoseEstablished = false;
    }

    private _begin(
        map: WorldMapRuntime,
        camera: Camera,
        orbitTarget: Vector3 | null,
        dynamicReturn: WorldMapCameraFlightDestination | null,
    ) {
        this._captureFrom(camera, orbitTarget);
        const destinationReady = this._phase === "entering"
            ? this._resolveMapDestination(map, camera)
            : this._resolveReturnDestination(dynamicReturn, camera);
        if (!destinationReady) return false;

        this._pending = false;
        this._time = 0;
        return true;
    }

    private _captureFrom(camera: Camera, orbitTarget: Vector3 | null) {
        this._fromPosition.copy(camera.position);
        this._fromQuaternion.copy(camera.quaternion);
        this._fromUp.copy(camera.up);
        this._fromTarget.copy(this._resolveTarget(camera, orbitTarget));
        this._fromZoom = this._readZoom(camera);
    }

    private _resolveMapDestination(map: WorldMapRuntime, camera: Camera) {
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

        const renderOffset = map.getDocumentRenderOffset(this._mapRenderOffset);
        this._toPosition.add(renderOffset);
        this._toTarget.add(renderOffset);

        if (this._hasEnterFocusTarget) {
            this._toPosition.add(this._enterFocusDelta
                .copy(this._enterFocusTarget)
                .sub(this._toTarget));
            this._toTarget.copy(this._enterFocusTarget);
        }
        this._toUp.copy(camera.up);
        this._toZoom = this._readZoom(camera);
        this._resolveLookQuaternion(camera);
        return true;
    }

    private _resolveReturnDestination(
        dynamicReturn: WorldMapCameraFlightDestination | null,
        camera: Camera,
    ) {
        if (dynamicReturn) {
            this._applyDynamicDestination(dynamicReturn, camera);
            return true;
        }
        if (!this._hasReturnPose) return false;
        const snapshot = this._returnPose;
        this._toPosition.copy(snapshot.position);
        this._toQuaternion.copy(snapshot.quaternion);
        this._toUp.copy(snapshot.up);
        this._toTarget.copy(snapshot.target);
        this._toZoom = snapshot.zoom;
        return true;
    }

    private _applyDynamicDestination(
        destination: WorldMapCameraFlightDestination,
        camera: Camera,
    ) {
        this._toPosition.copy(destination.position);
        this._toTarget.copy(destination.target);
        this._toUp.copy(destination.up ?? camera.up);
        this._toZoom = Number.isFinite(destination.zoom)
            ? Number(destination.zoom)
            : this._readZoom(camera);
        this._resolveLookQuaternion(camera);
    }

    private _resolveLookQuaternion(camera: Camera) {
        if (this._toPosition.distanceToSquared(this._toTarget) <= CAMERA_EPSILON_SQ) {
            this._toQuaternion.copy(camera.quaternion);
            return;
        }
        this._lookMatrix.lookAt(this._toPosition, this._toTarget, this._toUp);
        this._toQuaternion.setFromRotationMatrix(this._lookMatrix);
    }

    private _applyDestination(camera: Camera, orbitTarget: Vector3 | null) {
        camera.position.copy(this._toPosition);
        camera.quaternion.copy(this._toQuaternion);
        camera.up.copy(this._toUp);
        if (camera.up.lengthSq() > CAMERA_EPSILON_SQ) camera.up.normalize();
        else camera.up.set(0, 1, 0);
        orbitTarget?.copy(this._toTarget);
        this._writeZoom(camera, this._toZoom);
        camera.updateMatrixWorld(true);
    }

    private _resolveTarget(camera: Camera, orbitTarget: Vector3 | null) {
        if (
            orbitTarget
            && Number.isFinite(orbitTarget.x)
            && Number.isFinite(orbitTarget.y)
            && Number.isFinite(orbitTarget.z)
            && orbitTarget.distanceToSquared(camera.position) > CAMERA_EPSILON_SQ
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
