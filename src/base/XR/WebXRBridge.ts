import {
    Camera,
    Color,
    Euler,
    Group,
    Matrix4,
    PerspectiveCamera,
    Quaternion,
    Scene,
    Vector2,
    Vector3,
    Vector4,
    WebGLRenderer,
} from "three";

export type WebXRCameraRigConfig = {
    enabled: boolean;
    recenter_on_session_start: boolean;
    recenter_position: boolean;
    recenter_yaw: boolean;
    position_offset: Vector3;
    yaw_offset: number;
    stick_look_speed: number;
    stick_deadzone: number;
};

export type WebXRFrameInput = {
    active: boolean;
    moveX: number;
    moveZ: number;
    downHeld: boolean;
    jumpPressed: boolean;
    lookYawDelta: number;
    lookPitchDelta: number;
};

type WebXRBridgeParams = {
    renderer: WebGLRenderer;
    scene: Scene;
    camera: PerspectiveCamera;
    buttonParent: HTMLElement;
};

const EMPTY_INPUT: WebXRFrameInput = {
    active: false,
    moveX: 0,
    moveZ: 0,
    downHeld: false,
    jumpPressed: false,
    lookYawDelta: 0,
    lookPitchDelta: 0,
};
const XR_SESSION_TIMEOUT_MS = 20000;
const OBSERVER_MAX_FPS = 30;
const Y_AXIS = new Vector3(0, 1, 0);

function isRecord(value: unknown): value is Record<string, any> {
    return !!value && typeof value === "object" && !Array.isArray(value);
}

function readNumber(value: unknown, fallback: number) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}

function readBoolean(value: unknown, fallback: boolean) {
    return typeof value === "boolean" ? value : fallback;
}

function readVector3(value: unknown, fallback: Vector3) {
    if (value instanceof Vector3) return value.clone();
    if (!isRecord(value)) return fallback.clone();
    return new Vector3(
        readNumber(value.x, fallback.x),
        readNumber(value.y, fallback.y),
        readNumber(value.z, fallback.z),
    );
}

export function createWebXRCameraRigConfigDefaults(): WebXRCameraRigConfig {
    return {
        enabled: true,
        recenter_on_session_start: true,
        recenter_position: true,
        recenter_yaw: true,
        position_offset: new Vector3(0, 0, 0),
        yaw_offset: 0,
        stick_look_speed: 1.9,
        stick_deadzone: 0.12,
    };
}

export function normalizeWebXRCameraRigConfig(source: unknown): WebXRCameraRigConfig {
    const defaults = createWebXRCameraRigConfigDefaults();
    const raw = isRecord(source) ? source : {};

    return {
        enabled: readBoolean(raw.enabled, defaults.enabled),
        recenter_on_session_start: readBoolean(raw.recenter_on_session_start, defaults.recenter_on_session_start),
        recenter_position: readBoolean(raw.recenter_position, defaults.recenter_position),
        recenter_yaw: readBoolean(raw.recenter_yaw, defaults.recenter_yaw),
        position_offset: readVector3(raw.position_offset, defaults.position_offset),
        yaw_offset: readNumber(raw.yaw_offset, defaults.yaw_offset),
        stick_look_speed: Math.max(0, Math.min(8, readNumber(raw.stick_look_speed, defaults.stick_look_speed))),
        stick_deadzone: Math.max(0, Math.min(0.95, readNumber(raw.stick_deadzone, defaults.stick_deadzone))),
    };
}

export class WebXRBridge {
    readonly rig = new Group();
    readonly headOrigin = new Group();
    readonly anchorCamera = new PerspectiveCamera();

    private readonly _tmpMatrix = new Matrix4();
    private readonly _tmpQuaternion = new Quaternion();
    private readonly _tmpScale = new Vector3(1, 1, 1);
    private readonly _tmpHeadOriginPosition = new Vector3();
    private readonly _tmpHeadRecenterOffset = new Vector3();
    private readonly _headCalibrationPosition = new Vector3();
    private readonly _headCalibrationQuaternion = new Quaternion();
    private readonly _headOriginQuaternion = new Quaternion();
    private readonly _tmpEuler = new Euler(0, 0, 0, "YXZ");
    private readonly _observerCamera = new PerspectiveCamera();
    private readonly _observerViewport = new Vector4();
    private readonly _observerScissor = new Vector4();
    private readonly _observerClearColor = new Color();
    private readonly _mirrorSize = new Vector2();
    private readonly _leftStick = new Vector2();
    private readonly _rightStick = new Vector2();
    private readonly _pressedButtons = new Map<string, boolean>();
    private _cameraRigConfig = createWebXRCameraRigConfigDefaults();
    private _button: HTMLElement | null = null;
    private _wasPresenting = false;
    private _buttonSession: XRSession | null = null;
    private _isStartingSession = false;
    private _isEndingSession = false;
    private _sessionStartToken = 0;
    private _observerLastRenderMs = 0;
    private _observerSavedCanvasStyle: {
        width: string;
        height: string;
        objectFit: string;
        backgroundColor: string;
    } | null = null;
    private _hasHeadCalibration = false;
    private _needsHeadRecenter = true;

    constructor(private readonly _params: WebXRBridgeParams) {
        this.rig.name = "app_webxr_rig";
        this.headOrigin.name = "app_webxr_head_origin";
        this.anchorCamera.name = "app_webxr_anchor_camera";
        this._observerCamera.name = "app_webxr_observer_camera";
        this.anchorCamera.matrixAutoUpdate = true;

        this._params.scene.add(this.rig);
        this.rig.add(this.headOrigin);
        this.headOrigin.add(this._params.camera);
        this._configureRenderer();
        this._installButton();
        this._bindSessionEvents();
        this._bindPageLifecycleEvents();
        this._bindContextEvents();
        this._log("init", this._getRendererContextInfo());
    }

    setCameraRigConfig(config: Partial<WebXRCameraRigConfig> | null | undefined) {
        this._cameraRigConfig = normalizeWebXRCameraRigConfig(config);
        this._applyHeadOriginTransform();
    }

    requestHeadRecenter() {
        this._hasHeadCalibration = false;
        this._needsHeadRecenter = true;
        this._applyHeadOriginTransform();
    }

    copyCameraRigDebugState(target: Record<string, number | string | boolean>) {
        target.active = this.isActive ? 1 : 0;
        target.calibrated = this._hasHeadCalibration ? 1 : 0;
        target.local_x = this._roundDebug(this._params.camera.position.x);
        target.local_y = this._roundDebug(this._params.camera.position.y);
        target.local_z = this._roundDebug(this._params.camera.position.z);
        target.origin_x = this._roundDebug(this.headOrigin.position.x);
        target.origin_y = this._roundDebug(this.headOrigin.position.y);
        target.origin_z = this._roundDebug(this.headOrigin.position.z);
        target.start_x = this._roundDebug(this._headCalibrationPosition.x);
        target.start_y = this._roundDebug(this._headCalibrationPosition.y);
        target.start_z = this._roundDebug(this._headCalibrationPosition.z);
        target.yaw_offset = this._roundDebug(this._cameraRigConfig.yaw_offset);
        return target;
    }

    get isActive() {
        return !!(this._params.renderer.xr as any)?.isPresenting;
    }

    getGameCamera(fallback: PerspectiveCamera) {
        return this.isActive ? this.anchorCamera : fallback;
    }

    update(delta: number): WebXRFrameInput {
        this._syncPresentingState();
        if (!this.isActive) {
            this._pressedButtons.clear();
            return EMPTY_INPUT;
        }

        const session = (this._params.renderer.xr as any)?.getSession?.() as XRSession | null;
        if (!session) {
            return EMPTY_INPUT;
        }

        this._leftStick.set(0, 0);
        this._rightStick.set(0, 0);
        let jumpPressed = false;
        let downHeld = false;

        Array.from(session.inputSources || []).forEach((source) => {
            const gamepad = source.gamepad;
            if (!gamepad) return;

            const stick = this._readStick(gamepad);
            if (source.handedness === "left") {
                this._leftStick.copy(stick);
                jumpPressed = this._readButtonJustPressed(source, gamepad, [4]) || jumpPressed;
                downHeld = this._readButtonHeld(gamepad, [5, 1, 3]) || downHeld;
                return;
            }

            if (source.handedness === "right") {
                this._rightStick.copy(stick);
                jumpPressed = this._readButtonJustPressed(source, gamepad, [4, 0]) || jumpPressed;
                downHeld = this._readButtonHeld(gamepad, [5, 1, 3]) || downHeld;
            }
        });

        return {
            active: true,
            moveX: this._leftStick.x,
            moveZ: -this._leftStick.y,
            downHeld,
            jumpPressed,
            lookYawDelta: this._rightStick.x * this._cameraRigConfig.stick_look_speed * Math.max(0, delta),
            lookPitchDelta: this._rightStick.y * this._cameraRigConfig.stick_look_speed * Math.max(0, delta),
        };
    }

    syncAnchorProjection(source: PerspectiveCamera) {
        this.anchorCamera.near = source.near;
        this.anchorCamera.far = source.far;
        this.anchorCamera.fov = source.fov;
        this.anchorCamera.aspect = source.aspect;
        this.anchorCamera.zoom = source.zoom;
        this.anchorCamera.up.copy(source.up);
        this.anchorCamera.updateProjectionMatrix();
    }

    syncRigFromAnchor() {
        if (!this.isActive) return;

        this.anchorCamera.updateMatrixWorld(true);
        this._tmpMatrix.copy(this.anchorCamera.matrixWorld);
        this._tmpMatrix.decompose(this.rig.position, this._tmpQuaternion, this._tmpScale);
        this.rig.quaternion.copy(this._tmpQuaternion);
        this.rig.scale.set(1, 1, 1);
        this.rig.updateMatrixWorld(true);
        this._applyHeadOriginTransform();
    }

    renderObserver(scene: Scene, fallbackCamera: Camera) {
        if (!this.isActive) return;

        this._enterObserverCanvasMode();
        this._syncHeadCalibrationFromCurrentPose();
        const now = performance.now();
        if (now - this._observerLastRenderMs < 1000 / OBSERVER_MAX_FPS) return;
        this._observerLastRenderMs = now;

        const renderer = this._params.renderer;
        const sourceCamera = this._getObserverSourceCamera(fallbackCamera);
        const observerLayout = this._getObserverLayout(renderer);
        if (!observerLayout) return;

        const prevXrEnabled = renderer.xr.enabled;
        const prevRenderTarget = renderer.getRenderTarget();
        const prevAutoClear = renderer.autoClear;
        const prevScissorTest = renderer.getScissorTest();
        renderer.getViewport(this._observerViewport);
        renderer.getScissor(this._observerScissor);
        const prevClearAlpha = renderer.getClearAlpha();
        renderer.getClearColor(this._observerClearColor);
        const observerCamera = this._syncObserverCamera(sourceCamera, observerLayout.aspect);

        try {
            renderer.xr.enabled = false;
            renderer.autoClear = false;
            renderer.setRenderTarget(null);
            renderer.setScissorTest(false);
            renderer.setViewport(0, 0, observerLayout.bufferWidth, observerLayout.bufferHeight);
            renderer.setClearColor(0x000000, 1);
            renderer.clear(true, true, true);
            renderer.setClearColor(this._observerClearColor, prevClearAlpha);
            renderer.setViewport(
                observerLayout.viewportX,
                observerLayout.viewportY,
                observerLayout.viewportWidth,
                observerLayout.viewportHeight,
            );
            renderer.setScissor(
                observerLayout.viewportX,
                observerLayout.viewportY,
                observerLayout.viewportWidth,
                observerLayout.viewportHeight,
            );
            renderer.setScissorTest(true);
            renderer.render(scene, observerCamera);
        } finally {
            renderer.setViewport(this._observerViewport);
            renderer.setScissor(this._observerScissor);
            renderer.setScissorTest(prevScissorTest);
            renderer.setRenderTarget(prevRenderTarget);
            renderer.autoClear = prevAutoClear;
            renderer.xr.enabled = prevXrEnabled;
        }
    }

    dispose() {
        this.endActiveSession();
        this._restoreObserverCanvasMode();
        this._unbindContextEvents();
        this._unbindPageLifecycleEvents();
        this._unbindSessionEvents();
        this._button?.remove();
        this._button = null;
        this._buttonSession = null;
        this._restoreDesktopCamera();
        this.rig.removeFromParent();
    }

    private _configureRenderer() {
        const renderer = this._params.renderer;
        renderer.xr.enabled = true;
        renderer.xr.setReferenceSpaceType("local-floor");
    }

    private _installButton() {
        const button = document.createElement("button");
        button.id = "VRButton";
        button.classList.add("app-webxr-button");
        this._stylizeButton(button);
        this._params.buttonParent.appendChild(button);
        this._button = button;

        if (!("xr" in navigator)) {
            button.textContent = window.isSecureContext ? "WEBXR NOT AVAILABLE" : "WEBXR NEEDS HTTPS";
            button.style.display = "";
            button.style.cursor = "auto";
            return;
        }

        button.style.display = "none";
        button.textContent = "ENTER VR";
        button.onclick = () => {
            if (this._buttonSession) {
                this.endActiveSession();
            } else {
                this._requestSession();
            }
        };

        navigator.xr?.isSessionSupported("immersive-vr")
            .then((supported) => {
                if (!this._button) return;
                this._button.style.display = "";
                if (supported) {
                    this._setButtonState("enter");
                } else {
                    this._button.textContent = "VR NOT SUPPORTED";
                    this._button.style.cursor = "auto";
                    this._button.onclick = null;
                }
            })
            .catch((ex) => {
                console.warn("[WebXRBridge] xr.isSessionSupported failed", ex);
                if (!this._button) return;
                this._button.style.display = "";
                this._button.textContent = "VR NOT ALLOWED";
                this._button.style.cursor = "auto";
                this._button.onclick = null;
            });
    }

    private _bindSessionEvents() {
        const xr = this._params.renderer.xr as any;
        xr?.addEventListener?.("sessionstart", this._onSessionStart);
        xr?.addEventListener?.("sessionend", this._onSessionEnd);
    }

    private _unbindSessionEvents() {
        const xr = this._params.renderer.xr as any;
        xr?.removeEventListener?.("sessionstart", this._onSessionStart);
        xr?.removeEventListener?.("sessionend", this._onSessionEnd);
    }

    private readonly _onSessionStart = () => {
        this._wasPresenting = true;
        this._pressedButtons.clear();
        this._resetHeadCalibration(this._cameraRigConfig.recenter_on_session_start);
        this._enterObserverCanvasMode();
        this._params.camera.position.set(0, 0, 0);
        this._params.camera.quaternion.identity();
        this._params.camera.scale.set(1, 1, 1);
        this._params.camera.updateMatrix();
    };

    private readonly _onSessionEnd = () => {
        this._wasPresenting = false;
        this._isEndingSession = false;
        this._pressedButtons.clear();
        this._resetHeadCalibration(false);
        this._restoreObserverCanvasMode();
        this._restoreDesktopCamera();
        this._setButtonState("enter");
    };

    private _resetHeadCalibration(needsRecenter: boolean) {
        this._hasHeadCalibration = false;
        this._needsHeadRecenter = needsRecenter;
        this._headCalibrationPosition.set(0, 0, 0);
        this._headCalibrationQuaternion.identity();
        this._applyHeadOriginTransform();
    }

    private _syncHeadCalibrationFromCurrentPose() {
        if (!this.isActive) return;

        const config = this._cameraRigConfig;
        if (!config.enabled) {
            this._applyHeadOriginTransform();
            return;
        }

        if (this._needsHeadRecenter && !this._hasHeadCalibration && this._isFiniteCameraPose()) {
            this._headCalibrationPosition.copy(this._params.camera.position);
            this._headCalibrationQuaternion.copy(this._params.camera.quaternion);
            this._hasHeadCalibration = true;
            this._needsHeadRecenter = false;
            this._log("head_recenter:ok", this.copyCameraRigDebugState({}));
        }

        this._applyHeadOriginTransform();
    }

    private _applyHeadOriginTransform() {
        const config = this._cameraRigConfig;
        if (!config.enabled) {
            this.headOrigin.position.set(0, 0, 0);
            this.headOrigin.quaternion.identity();
            this.headOrigin.scale.set(1, 1, 1);
            this.headOrigin.updateMatrixWorld(true);
            return;
        }

        let yaw = config.yaw_offset;
        if (config.recenter_yaw && this._hasHeadCalibration) {
            yaw -= this._getYawFromQuaternion(this._headCalibrationQuaternion);
        }

        this._headOriginQuaternion.setFromAxisAngle(Y_AXIS, yaw);
        this._tmpHeadOriginPosition.copy(config.position_offset);

        if (config.recenter_position && this._hasHeadCalibration) {
            this._tmpHeadRecenterOffset
                .copy(this._headCalibrationPosition)
                .applyQuaternion(this._headOriginQuaternion)
                .multiplyScalar(-1);
            this._tmpHeadOriginPosition.add(this._tmpHeadRecenterOffset);
        }

        this.headOrigin.position.copy(this._tmpHeadOriginPosition);
        this.headOrigin.quaternion.copy(this._headOriginQuaternion);
        this.headOrigin.scale.set(1, 1, 1);
        this.headOrigin.updateMatrixWorld(true);
    }

    private _getYawFromQuaternion(quaternion: Quaternion) {
        this._tmpEuler.setFromQuaternion(quaternion, "YXZ");
        return this._tmpEuler.y;
    }

    private _isFiniteCameraPose() {
        const p = this._params.camera.position;
        const q = this._params.camera.quaternion;
        return Number.isFinite(p.x)
            && Number.isFinite(p.y)
            && Number.isFinite(p.z)
            && Number.isFinite(q.x)
            && Number.isFinite(q.y)
            && Number.isFinite(q.z)
            && Number.isFinite(q.w);
    }

    private _enterObserverCanvasMode() {
        const canvas = this._params.renderer.domElement;

        if (!this._observerSavedCanvasStyle) {
            this._observerSavedCanvasStyle = {
                width: canvas.style.width,
                height: canvas.style.height,
                objectFit: canvas.style.objectFit,
                backgroundColor: canvas.style.backgroundColor,
            };
        }

        canvas.style.width = "100%";
        canvas.style.height = "100%";
        canvas.style.objectFit = "fill";
        canvas.style.backgroundColor = "#000000";
    }

    private _restoreObserverCanvasMode() {
        const canvas = this._params.renderer.domElement;
        const savedStyle = this._observerSavedCanvasStyle;
        if (savedStyle) {
            canvas.style.width = savedStyle.width;
            canvas.style.height = savedStyle.height;
            canvas.style.objectFit = savedStyle.objectFit;
            canvas.style.backgroundColor = savedStyle.backgroundColor;
        }

        this._observerSavedCanvasStyle = null;
        this._observerLastRenderMs = 0;
    }

    private _getObserverLayout(renderer: WebGLRenderer) {
        const canvas = renderer.domElement;
        const host = canvas.parentElement || canvas;
        const cssWidth = Math.max(1, host.clientWidth || window.innerWidth || 1);
        const cssHeight = Math.max(1, host.clientHeight || window.innerHeight || 1);
        const aspect = cssWidth / cssHeight;

        renderer.getSize(this._mirrorSize);
        const bufferWidth = Math.max(2, Math.floor(this._mirrorSize.x));
        const bufferHeight = Math.max(2, Math.floor(this._mirrorSize.y));

        return {
            bufferWidth,
            bufferHeight,
            viewportX: 0,
            viewportY: 0,
            viewportWidth: bufferWidth,
            viewportHeight: bufferHeight,
            aspect,
        };
    }

    private _getObserverSourceCamera(fallbackCamera: Camera) {
        return (this._params.camera ?? fallbackCamera) as Camera;
    }

    private _syncObserverCamera(source: Camera, aspect: number) {
        source.updateMatrixWorld(true);

        if (source instanceof PerspectiveCamera) {
            this._observerCamera.near = source.near;
            this._observerCamera.far = source.far;
            this._observerCamera.fov = source.fov;
            this._observerCamera.zoom = source.zoom;
            this._observerCamera.focus = source.focus;
            this._observerCamera.aspect = aspect;
            this._observerCamera.filmGauge = source.filmGauge;
            this._observerCamera.filmOffset = source.filmOffset;
            this._observerCamera.up.copy(source.up);
            this._observerCamera.layers.mask = source.layers.mask;
            source.matrixWorld.decompose(
                this._observerCamera.position,
                this._observerCamera.quaternion,
                this._observerCamera.scale,
            );
            this._observerCamera.updateProjectionMatrix();
            this._observerCamera.updateMatrixWorld(true);
            return this._observerCamera;
        }

        return source;
    }

    private readonly _onButtonSessionEnd = (event: Event) => {
        const endedSession = event.target as XRSession | null;
        endedSession?.removeEventListener?.("end", this._onButtonSessionEnd);
        if (!endedSession || endedSession === this._buttonSession) {
            this._buttonSession = null;
        }
        this._isStartingSession = false;
        this._isEndingSession = false;
        this._setButtonState("enter");
    };

    private readonly _onPageLifecycleEnd = () => {
        this.endActiveSession();
    };

    private _bindPageLifecycleEvents() {
        window.addEventListener("pagehide", this._onPageLifecycleEnd);
        window.addEventListener("beforeunload", this._onPageLifecycleEnd);
    }

    private _unbindPageLifecycleEvents() {
        window.removeEventListener("pagehide", this._onPageLifecycleEnd);
        window.removeEventListener("beforeunload", this._onPageLifecycleEnd);
    }

    private _setButtonState(state: "enter" | "starting" | "exit", phase = "") {
        if (!this._button) return;

        if (state === "starting") {
            this._button.textContent = phase ? `STARTING VR: ${phase}` : "STARTING VR";
            this._button.style.cursor = "wait";
            return;
        }

        this._button.textContent = state === "exit" ? "EXIT VR" : "ENTER VR";
        this._button.style.cursor = "pointer";
    }

    private async _requestSession() {
        if (this._isStartingSession || this._buttonSession) return;

        const token = ++this._sessionStartToken;
        this._isStartingSession = true;
        this._setButtonState("starting", "request");

        const sessionOptions: XRSessionInit = {
            optionalFeatures: [
                "local-floor",
                "bounded-floor",
            ],
        };

        try {
            this._log("requestSession:start", {
                sessionOptions,
                context: this._getRendererContextInfo(),
            });
            const session = await this._withTimeout(
                navigator.xr.requestSession("immersive-vr", sessionOptions),
                XR_SESSION_TIMEOUT_MS,
                "navigator.xr.requestSession",
            );
            this._log("requestSession:ok", {
                environmentBlendMode: session.environmentBlendMode,
                enabledFeatures: (session as any).enabledFeatures ?? null,
                hasRenderStateLayers: session.renderState.layers !== undefined,
            });

            if (token !== this._sessionStartToken) {
                await session.end().catch(() => undefined);
                return;
            }

            this._buttonSession = session;
            session.addEventListener("end", this._onButtonSessionEnd, { once: true });

            this._setButtonState("starting", "setup");
            this._log("setSession:start", this._getRendererContextInfo());
            await this._withTimeout(
                this._params.renderer.xr.setSession(session),
                XR_SESSION_TIMEOUT_MS,
                "renderer.xr.setSession",
            );
            this._log("setSession:ok", {
                isPresenting: this.isActive,
                context: this._getRendererContextInfo(),
            });

            if (this._buttonSession === session) {
                this._setButtonState("exit");
            }
        } catch (ex) {
            console.warn("[WebXRBridge] immersive-vr session failed", ex);
            const session = this._buttonSession;
            session?.removeEventListener?.("end", this._onButtonSessionEnd);
            this._buttonSession = null;
            if (session) {
                await session.end().catch(() => undefined);
            }
            this._setButtonState("enter");
        } finally {
            this._isStartingSession = false;
        }
    }

    endActiveSession() {
        if (this._isEndingSession) return;

        const session = this._buttonSession
            ?? ((this._params.renderer.xr as any)?.getSession?.() as XRSession | null);

        if (!session) return;

        this._isEndingSession = true;
        this._setButtonState("starting", "ending");
        try {
            this._log("session.end:start", {
                isPresenting: this.isActive,
            });
            void session.end().catch((ex) => {
                this._isEndingSession = false;
                console.warn("[WebXRBridge] XR session end failed", ex);
            });
        } catch (ex) {
            this._isEndingSession = false;
            console.warn("[WebXRBridge] XR session end failed", ex);
        }
    }

    private _stylizeButton(button: HTMLElement) {
        button.style.position = "absolute";
        button.style.bottom = "20px";
        button.style.left = "calc(50% - 50px)";
        button.style.width = "100px";
        button.style.padding = "12px 6px";
        button.style.border = "1px solid #fff";
        button.style.borderRadius = "4px";
        button.style.background = "rgba(0,0,0,0.1)";
        button.style.color = "#fff";
        button.style.font = "normal 13px sans-serif";
        button.style.textAlign = "center";
        button.style.opacity = "0.5";
        button.style.outline = "none";
        button.style.zIndex = "999";

        button.onmouseenter = () => {
            button.style.opacity = "1.0";
        };
        button.onmouseleave = () => {
            button.style.opacity = "0.5";
        };
    }

    private readonly _onContextLost = (event: WebGLContextEvent) => {
        this._log("webglcontextlost", {
            statusMessage: event.statusMessage,
            context: this._getRendererContextInfo(),
        });
    };

    private readonly _onContextRestored = () => {
        this._log("webglcontextrestored", this._getRendererContextInfo());
    };

    private _bindContextEvents() {
        const canvas = this._params.renderer.domElement;
        canvas.addEventListener("webglcontextlost", this._onContextLost);
        canvas.addEventListener("webglcontextrestored", this._onContextRestored);
    }

    private _unbindContextEvents() {
        const canvas = this._params.renderer.domElement;
        canvas.removeEventListener("webglcontextlost", this._onContextLost);
        canvas.removeEventListener("webglcontextrestored", this._onContextRestored);
    }

    private _getRendererContextInfo() {
        const rendererAny = this._params.renderer as any;
        const gl = rendererAny.getContext?.() as WebGL2RenderingContext | null;
        const attributes = gl?.getContextAttributes?.() ?? null;
        return {
            isContextLost: gl?.isContextLost?.() ?? null,
            attributes,
            xrEnabled: this._params.renderer.xr.enabled,
            xrPresenting: this.isActive,
        };
    }

    private _log(phase: string, data?: unknown) {
        const entry = {
            time: new Date().toISOString(),
            phase,
            data: data ?? null,
        };
        const win = window as any;
        if (!Array.isArray(win.__soulMineXrDiagnostics)) {
            win.__soulMineXrDiagnostics = [];
        }
        win.__soulMineXrDiagnostics.push(entry);
        win.__soulMineXrLastDiagnostic = entry;
        this._syncDiagnosticsElement(win.__soulMineXrDiagnostics);
        console.info(`[WebXRBridge] ${phase}`, data ?? "");
    }

    private _syncDiagnosticsElement(entries: unknown[]) {
        let el = document.getElementById("soulmine-xr-diagnostics");
        if (!el) {
            el = document.createElement("pre");
            el.id = "soulmine-xr-diagnostics";
            el.hidden = true;
            document.body.appendChild(el);
        }
        el.textContent = JSON.stringify(entries, null, 2);
    }

    private _withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
        let timeoutId: number | null = null;
        const timeout = new Promise<never>((_, reject) => {
            timeoutId = window.setTimeout(() => {
                reject(new Error(`${label} timed out after ${timeoutMs}ms`));
            }, timeoutMs);
        });

        return Promise.race([promise, timeout]).finally(() => {
            if (timeoutId !== null) {
                window.clearTimeout(timeoutId);
            }
        });
    }

    private _syncPresentingState() {
        const active = this.isActive;
        if (active === this._wasPresenting) return;

        if (active) {
            this._onSessionStart();
        } else {
            this._onSessionEnd();
        }
    }

    private _restoreDesktopCamera() {
        this.rig.position.set(0, 0, 0);
        this.rig.quaternion.identity();
        this.rig.scale.set(1, 1, 1);
        this.headOrigin.position.set(0, 0, 0);
        this.headOrigin.quaternion.identity();
        this.headOrigin.scale.set(1, 1, 1);
        this.rig.updateMatrixWorld(true);

        const camera = this._params.camera;
        camera.position.copy(this.anchorCamera.position);
        camera.quaternion.copy(this.anchorCamera.quaternion);
        camera.scale.set(1, 1, 1);
        camera.updateMatrix();
        camera.updateMatrixWorld(true);
    }

    private _readStick(gamepad: Gamepad) {
        const axes = gamepad.axes || [];
        const first = this._readAxesPair(axes, 0, 1);
        const second = this._readAxesPair(axes, 2, 3);
        return second.lengthSq() > first.lengthSq() ? second : first;
    }

    private _readAxesPair(axes: readonly number[], xIndex: number, yIndex: number) {
        return new Vector2(
            this._applyDeadzone(Number(axes[xIndex]) || 0),
            this._applyDeadzone(Number(axes[yIndex]) || 0),
        );
    }

    private _applyDeadzone(value: number) {
        const abs = Math.abs(value);
        const deadzone = this._cameraRigConfig.stick_deadzone;
        if (abs <= deadzone) return 0;
        return Math.sign(value) * ((abs - deadzone) / (1 - deadzone));
    }

    private _readButtonHeld(gamepad: Gamepad, indices: number[]) {
        return indices.some((index) => {
            const button = gamepad.buttons?.[index];
            return !!button && (button.pressed || button.value > 0.75);
        });
    }

    private _readButtonJustPressed(source: XRInputSource, gamepad: Gamepad, indices: number[]) {
        return indices.some((index) => {
            const button = gamepad.buttons?.[index];
            const pressed = !!button && (button.pressed || button.value > 0.75);
            const key = `${source.handedness}:${index}`;
            const wasPressed = this._pressedButtons.get(key) === true;
            this._pressedButtons.set(key, pressed);
            return pressed && !wasPressed;
        });
    }

    private _roundDebug(value: number) {
        return Number.isFinite(value) ? Number(value.toFixed(4)) : 0;
    }
}
