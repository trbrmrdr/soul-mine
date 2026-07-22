import { Camera, Vector3 } from "three";
import { OrbitControls } from "../helper/OrbitControls";
import { objV3Get } from "../helper/ThreeHelper";

type OrbitCameraMode = "PerspectiveCamera" | "OrthographicCamera";
export type ControlCameraState = {
    position: Vector3;
    target: Vector3;
    zoom: number;
};
type OrbitSnapshot = ControlCameraState & {
    forward: Vector3;
};

export type ControlCameraStateCache = Partial<Record<OrbitCameraMode, ControlCameraState>>;

const CONTROL_CAMERA_ZOOM_SPEED = 0.1;

export class ControlCamera extends OrbitControls {
    private options: any;
    private _stateByMode: ControlCameraStateCache = {};
    private _lastOrbitSnapshot: OrbitSnapshot | null = null;
    private _tmpForward = new Vector3();
    private _tmpToOrigin = new Vector3();
    private _tmpClosestPoint = new Vector3();

    constructor(
        camera: Camera,
        domElement: HTMLElement,
        options: any,
        stateCache: ControlCameraStateCache = {},
        initialState: ControlCameraState | null = null,
    ) {
        super(camera, domElement);
        this.options = options;
        this.zoomSpeed = CONTROL_CAMERA_ZOOM_SPEED;
        this.importStateCache(stateCache);
        this.applyOrbitState(initialState ?? this.getInitialOrbitState(camera));
    }

    setZoomSpeedMultiplier(multiplier: number) {
        this.zoomSpeed = CONTROL_CAMERA_ZOOM_SPEED * Math.max(1, Number(multiplier) || 1);
    }

    exportStateCache(): ControlCameraStateCache {
        const ret: ControlCameraStateCache = {};
        Object.entries(this._stateByMode).forEach(([mode, state]) => {
            if (!state) return;
            ret[mode as OrbitCameraMode] = this.cloneOrbitState(state);
        });
        return ret;
    }

    importStateCache(cache: ControlCameraStateCache | null | undefined) {
        this._stateByMode = {};
        Object.entries(cache ?? {}).forEach(([mode, state]) => {
            if (!state) return;
            this._stateByMode[mode as OrbitCameraMode] = this.cloneOrbitState(state);
        });
    }

    initPos(position: Vector3 | null = null, target: Vector3 | null = null, zoom: number | null = null) {
        this.zoomSpeed = CONTROL_CAMERA_ZOOM_SPEED;

        const baseState = this.getInitialOrbitState(this.object as Camera);
        if (position) baseState.position.copy(position);
        if (target) baseState.target.copy(target);
        if (zoom != null) baseState.zoom = zoom;

        this.applyOrbitState(baseState);
    }

    focusOrigin(distance: number | null = null) {
        const camera = this.object as Camera;
        const focusDistance = distance ?? this.getFallbackFocusDistance(camera);
        const forward = this.getCameraForward(camera, this._tmpForward);
        const target = new Vector3();
        const position = target.clone().addScaledVector(forward, -focusDistance);

        this.applyOrbitState({
            position,
            target,
            zoom: this.getCameraZoom(camera),
        });
    }

    rememberOrbitState(camera: Camera = this.object as Camera) {
        const state = this.captureOrbitState(camera);
        if (!state) return null;

        const mode = this.getCameraMode(camera);
        this._stateByMode[mode] = this.cloneOrbitState(state);
        this._lastOrbitSnapshot = {
            ...this.cloneOrbitState(state),
            forward: this.getCameraForward(camera, new Vector3()),
        };
        return state;
    }

    syncToExternalCamera(camera: Camera) {
        if (this.object !== camera) return;
        if (!this._lastOrbitSnapshot) {
            this.rememberOrbitState(camera);
            return;
        }

        const posChanged = camera.position.distanceTo(this._lastOrbitSnapshot.position) > 0.000001;
        const zoomChanged = Math.abs(this.getCameraZoom(camera) - this._lastOrbitSnapshot.zoom) > 0.000001;
        const forwardChanged = this.getCameraForward(camera, this._tmpForward)
            .distanceTo(this._lastOrbitSnapshot.forward) > 0.000001;

        if (!posChanged && !zoomChanged && !forwardChanged) return;

        const viewDir = this.getCameraForward(camera, this._tmpForward);
        const currentDistance = camera.position.distanceTo(this.target);

        const toOrigin = this._tmpToOrigin.copy(camera.position).multiplyScalar(-1);
        const distToOriginOnView = toOrigin.dot(viewDir);
        const originOffset = this._tmpClosestPoint.copy(toOrigin)
            .addScaledVector(viewDir, -distToOriginOnView)
            .length();

        let nextTarget: Vector3;
        if (distToOriginOnView > 0 && originOffset <= Math.max(0.001, distToOriginOnView * 0.01)) {
            nextTarget = new Vector3();
        } else {
            const fallbackDistance = this.getFallbackFocusDistance(camera);
            const focusDistance = (
                Number.isFinite(currentDistance) &&
                currentDistance > 0.0001 &&
                currentDistance < Math.max(1000, fallbackDistance * 8)
            ) ? currentDistance : fallbackDistance;
            nextTarget = camera.position.clone().addScaledVector(viewDir, focusDistance);
        }

        this.target.copy(nextTarget);
        this.updateProjection(camera);
        this.update();
        this.rememberOrbitState(camera);
    }

    private getCameraMode(camera: Camera): OrbitCameraMode {
        return camera.type === "OrthographicCamera" ? "OrthographicCamera" : "PerspectiveCamera";
    }

    private cloneOrbitState(state: ControlCameraState): ControlCameraState {
        return {
            position: state.position.clone(),
            target: state.target.clone(),
            zoom: state.zoom,
        };
    }

    private getCameraForward(camera: Camera, out = new Vector3()) {
        return out.set(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
    }

    private getCameraZoom(camera: Camera) {
        const zoom = Number((camera as any).zoom);
        return Number.isFinite(zoom) ? zoom : 1;
    }

    private updateProjection(camera: Camera) {
        const maybeCamera = camera as any;
        if (typeof maybeCamera.updateProjectionMatrix === "function") {
            maybeCamera.updateProjectionMatrix();
        }
    }

    private captureOrbitState(camera: Camera = this.object as Camera) {
        if (!camera) return null;
        return {
            position: camera.position.clone(),
            target: this.target.clone(),
            zoom: this.getCameraZoom(camera),
        } as ControlCameraState;
    }

    private getFallbackFocusDistance(camera: Camera) {
        const mode = this.getCameraMode(camera);
        const saved = this._stateByMode[mode];
        const savedDistance = saved ? saved.position.distanceTo(saved.target) : 0;
        const optionDistance = (() => {
            if (mode === "OrthographicCamera") {
                const conf = (this.options.base.cameraOrto ?? {}) as any;
                const target = conf.targetOrbit
                    ? objV3Get(conf.targetOrbit)
                    : conf.target
                        ? objV3Get(conf.target)
                        : new Vector3();
                return objV3Get(conf.position ?? new Vector3(0, 0, 10)).distanceTo(target);
            }

            const conf = (this.options.base.cameraPersp ?? {}) as any;
            if (conf.targetOrbit) {
                return objV3Get(conf.position ?? new Vector3(0, 0, 10))
                    .distanceTo(objV3Get(conf.targetOrbit));
            }

            return 0;
        })();

        if (optionDistance > 0.0001) return optionDistance;
        if (savedDistance > 0.0001) return savedDistance;
        if (camera.position.length() > 0.0001) return camera.position.length();
        return 10;
    }

    private getOptionOrbitState(camera: Camera): ControlCameraState {
        const mode = this.getCameraMode(camera);

        if (mode === "OrthographicCamera") {
            const conf = (this.options.base.cameraOrto ?? {}) as any;
            const position = objV3Get(conf.position ?? new Vector3(0, 0, 10));
            const target = conf.targetOrbit
                ? objV3Get(conf.targetOrbit)
                : conf.target
                    ? objV3Get(conf.target)
                    : new Vector3();

            return {
                position,
                target,
                zoom: Number.isFinite(conf.zoom) ? conf.zoom : this.getCameraZoom(camera),
            };
        }

        const conf = (this.options.base.cameraPersp ?? {}) as any;
        const position = objV3Get(conf.position ?? new Vector3(0, 0, 10));
        let target = new Vector3();

        if (conf.targetOrbit) {
            target = objV3Get(conf.targetOrbit);
        } else if (conf.target) {
            const direction = objV3Get(conf.target).normalize();
            target = position.clone().addScaledVector(direction, Math.max(1, position.length()));
        }

        return {
            position,
            target,
            zoom: this.getCameraZoom(camera),
        };
    }

    private getInitialOrbitState(camera: Camera) {
        const mode = this.getCameraMode(camera);
        return this.cloneOrbitState(this._stateByMode[mode] ?? this.getOptionOrbitState(camera));
    }

    private applyOrbitState(state: ControlCameraState, saveAsReset = true) {
        const camera = this.object as Camera;
        camera.position.copy(state.position);
        this.target.copy(state.target);

        const maybeCamera = camera as any;
        if (Number.isFinite(state.zoom) && "zoom" in maybeCamera) {
            maybeCamera.zoom = state.zoom;
        }

        this.updateProjection(camera);
        this.update();

        if (saveAsReset) {
            this.saveState();
        }

        this.rememberOrbitState(camera);
    }
}
