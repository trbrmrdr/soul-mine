import {
    Group,
    Matrix4,
    PerspectiveCamera,
    Quaternion,
    Scene,
    Vector2,
    Vector3,
    WebGLRenderer,
} from "three";
import { VRButton } from "three/examples/jsm/webxr/VRButton";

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

export class WebXRBridge {
    readonly rig = new Group();
    readonly anchorCamera = new PerspectiveCamera();

    private readonly _tmpMatrix = new Matrix4();
    private readonly _tmpQuaternion = new Quaternion();
    private readonly _tmpScale = new Vector3(1, 1, 1);
    private readonly _leftStick = new Vector2();
    private readonly _rightStick = new Vector2();
    private readonly _pressedButtons = new Map<string, boolean>();
    private readonly _lookSpeed = 1.9;
    private readonly _stickDeadzone = 0.12;
    private _button: HTMLElement | null = null;
    private _wasPresenting = false;

    constructor(private readonly _params: WebXRBridgeParams) {
        this.rig.name = "app_webxr_rig";
        this.anchorCamera.name = "app_webxr_anchor_camera";
        this.anchorCamera.matrixAutoUpdate = true;

        this._params.scene.add(this.rig);
        this.rig.add(this._params.camera);
        this._configureRenderer();
        this._installButton();
        this._bindSessionEvents();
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
            lookYawDelta: this._rightStick.x * this._lookSpeed * Math.max(0, delta),
            lookPitchDelta: this._rightStick.y * this._lookSpeed * Math.max(0, delta),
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
    }

    dispose() {
        this._unbindSessionEvents();
        this._button?.remove();
        this._button = null;
        this._restoreDesktopCamera();
        this.rig.removeFromParent();
    }

    private _configureRenderer() {
        const renderer = this._params.renderer;
        renderer.xr.enabled = true;
        renderer.xr.setReferenceSpaceType("local");
    }

    private _installButton() {
        const button = VRButton.createButton(this._params.renderer);
        button.classList.add("app-webxr-button");
        this._params.buttonParent.appendChild(button);
        this._button = button;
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
        this._params.camera.position.set(0, 0, 0);
        this._params.camera.quaternion.identity();
        this._params.camera.scale.set(1, 1, 1);
        this._params.camera.updateMatrix();
    };

    private readonly _onSessionEnd = () => {
        this._wasPresenting = false;
        this._pressedButtons.clear();
        this._restoreDesktopCamera();
    };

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
        if (abs <= this._stickDeadzone) return 0;
        return Math.sign(value) * ((abs - this._stickDeadzone) / (1 - this._stickDeadzone));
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
}
