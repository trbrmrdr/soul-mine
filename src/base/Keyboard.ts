import { Camera, Vector3 } from "three";
import { ControlCamera, ControlCameraState, ControlCameraStateCache } from "./ControlCamera";
import BaseOptions from "./BaseOptions";

function hasKeys(keys: Set<string>, keysCode: string[]) {
    return keysCode.every(key => keys.has(key));
}

export type KeyboardKeySnapshot = {
    held: boolean;
    pressId: number;
    pressedAt: number;
    shiftKey: boolean;
};

export type KeyboardInputListener = {
    onKeyDown?: (event: KeyboardEvent) => void;
    onKeyUp?: (event: KeyboardEvent) => void;
    onReset?: () => void;
};

type KeyboardPressState = {
    pressId: number;
    pressedAt: number;
    shiftKey: boolean;
};

export class Keyboard {

    reload = false;
    forceUpdate: boolean = false

    controls: ControlCamera | null
    domElement: HTMLElement
    options = BaseOptions
    constructor(domElement: HTMLElement, options: any) {
        this.options = options;
        this.domElement = domElement;

        document.addEventListener('keydown', this.onKeyDown);
        document.addEventListener('keyup', this.onKeyUp);
        document.addEventListener("mousemove", this.mouseMove);

    }

    dispose() {
        document.removeEventListener('keydown', this.onKeyDown);
        document.removeEventListener('keyup', this.onKeyUp);
        document.removeEventListener("mousemove", this.mouseMove);
        this.resetInputState();
        this._inputListeners.clear();
        this.controls?.dispose();
    }

    _keys = new Set<string>();
    private readonly _pressState = new Map<string, KeyboardPressState>();
    private readonly _inputListeners = new Set<KeyboardInputListener>();
    private _controlStateCache: ControlCameraStateCache = {};
    static hasShift = false;

    subscribeInput(listener: KeyboardInputListener) {
        this._inputListeners.add(listener);
        return () => this._inputListeners.delete(listener);
    }

    getKeySnapshot(code: string): KeyboardKeySnapshot {
        const press = this._pressState.get(code);
        return {
            held: this._keys.has(code),
            pressId: press?.pressId ?? 0,
            pressedAt: press?.pressedAt ?? -Infinity,
            shiftKey: press?.shiftKey ?? false,
        };
    }

    private _shouldIgnoreKeyEvent(target: EventTarget | null) {
        const el = target instanceof HTMLElement ? target : null;
        if (!el) return false;

        if (el.isContentEditable) return true;
        if (el instanceof HTMLTextAreaElement) return true;
        if (el instanceof HTMLSelectElement) return true;
        if (el instanceof HTMLInputElement) {
            const type = (el.type || "text").toLowerCase();
            return !["button", "checkbox", "color", "file", "hidden", "image", "radio", "range", "reset", "submit"].includes(type);
        }

        return false;
    }

    resetInputState = () => {
        this._keys.clear();
        this._pressState.clear();
        Keyboard.hasShift = false;
        this.stopMove();
        this.forceUpdate = true;
        this._inputListeners.forEach((listener) => listener.onReset?.());
    }

    onKeyDown = (event: KeyboardEvent) => {
        if (this._shouldIgnoreKeyEvent(event.target)) return;
        if (event.code === 'Space' && event.cancelable) event.preventDefault();
        if (!event.repeat) {
            const previous = this._pressState.get(event.code);
            this._pressState.set(event.code, {
                pressId: (previous?.pressId ?? 0) + 1,
                pressedAt: Date.now(),
                shiftKey: event.shiftKey || Keyboard.hasShift,
            });
        }
        // console.log(event.code)

        switch (event.code) {
            case 'ArrowUp':
            case 'KeyW':
                this._direction.z = 1;
                break;

            case 'ArrowLeft':
            case 'KeyA':
                this._direction.x = -1;
                break;

            case 'ArrowDown':
            case 'KeyS':
                this._direction.z = -1;
                break;

            case 'ArrowRight':
            case 'KeyD':
                this._direction.x = 1;
                break;
            case 'Space':
                this._direction.y = 1;
                break;

            case 'ControlLeft':
            case 'ControlRight':
                this._direction.y = -1;
                break;

            case 'ShiftLeft':
            case 'ShiftRight':
                Keyboard.hasShift = true;
                break;

        }

        this._keys.add(event.code);
        this._inputListeners.forEach((listener) => listener.onKeyDown?.(event));

        if (!event.repeat && event.code === 'KeyC' && (event.ctrlKey /* || event.metaKey */)) {
            event.preventDefault();
            this.resetInputState();
            if (this.options.clearCache()) {
                this.reload = true
                location.reload();
            }
            return;
        }

        // console.log(this._keys)
        if (
            !event.repeat && (
                hasKeys(this._keys, ['KeyD', 'KeyE', 'KeyB', 'KeyU', 'KeyG'])
                || event.code === 'KeyI'
            )
        ) {
            this.options.setDebugMode(!this.options.hasDebug);
        }
    }

    _direction = new Vector3();

    mouseMove = event => {
        // if (this.controls.isLocked) {
        this.forceUpdate = true
        // }

    }
    onKeyUp = (event: KeyboardEvent) => {
        switch (event.code) {
            case 'ArrowUp':
            case 'KeyW':
                this._direction.z = 0;
                break;

            case 'ArrowLeft':
            case 'KeyA':
                this._direction.x = 0;
                break;

            case 'ArrowDown':
            case 'KeyS':
                this._direction.z = 0;
                break;

            case 'ArrowRight':
            case 'KeyD':
                this._direction.x = 0;
                break;
            case 'ShiftLeft':
            case 'ShiftRight':
                Keyboard.hasShift = false;
                break;
        }

        // if (this.options.hasDebug) {
        switch (event.code) {
            case 'Space':
                this._direction.y = 0;
                break;

            case 'ControlLeft':
            case 'ControlRight':
                this._direction.y = 0;
                break;
        }
        // }

        this._keys.delete(event.code);
        this._inputListeners.forEach((listener) => listener.onKeyUp?.(event));
        // console.log(this._keys, "up")
    };


    public stopMove() {
        this._direction.set(0, 0, 0);
        // this.isMoving = false;
    }


    _cEnable = true;
    get controlEnabled() { return this._cEnable }
    set controlEnabled(value) {
        if (this._cEnable === value) {
            return;
        }
        this._cEnable = value
        if (!value) {
            // Camera ownership may switch on the same frame as a gameplay
            // keydown. Stop only the development camera; physical key state
            // remains available to the project-level consumer.
            this.stopMove();
            this.forceUpdate = true;
        }
        if (this.controls)
            this.controls.enabled = value;
    }

    setCamera(camera: Camera, initialState: ControlCameraState | null = null) {
        // this.controls = new OrbitControls(this.camera, this.asciEfeffect.domElement);
        // this.controls = new OrbitControls(this.camera, document.getElementById("orbitControl"));
        // this.controls.zoomO=10
        // this.controls.autoRotateSpeed = 0.5;


        // this.controls = new PointerLockControls(this.camera, document.body);

        if (this.controls) {
            if (this.controls.object === camera) return;
            this.controls.rememberOrbitState(this.controls.object as Camera);
            this._controlStateCache = this.controls.exportStateCache();
            this.controls.dispose();
            this.controls = null;
        }
        if (!this.controlEnabled) return;
        this.controls = new ControlCamera(camera, this.domElement, this.options, this._controlStateCache, initialState);

        //this.controls.enableDamping = true;
        //this.controls.minDistance = 0.1;
        //this.controls.maxDistance = 50;

        // this.orbitControl.target.copy(options.base.cameraPersp.target)
        // camera.position.copy(objV3Get(options.base.cameraPersp.position))
    }

    initPos(position: Vector3 | null = null, target: Vector3 | null = null, zoom: number | null = null) {
        this.controls?.initPos(position, target, zoom);
    }

    focusOrigin(distance: number | null = null) {
        this.controls?.focusOrigin(distance);
    }
    _vector = new Vector3();
    private readonly _worldUp = new Vector3(0, 1, 0);
    update(camera: Camera, delta: number, verticalUp: Vector3 | null = null, boost = 1) {
        if (!this.controlEnabled) return;
        this.setCamera(camera);
        this.controls?.syncToExternalCamera(camera);


        if (camera.type === "OrthographicCamera") {
            this.controls.enableRotate = false;
        } else if (this.controls) {
            this.controls.enableRotate = true;
        }
        this.controls.update();

        const configuredSpeed = this.options.base.developmentCamera?.speed ?? this.options.base.speed;
        var distance = Math.max(0, Number(configuredSpeed) || 0) * delta;
        if (Keyboard.hasShift) distance *= Math.max(1, Number(boost) || 1);

        // смореть THREE.PointerLockControls - там управление камерой

        const _addScaledVector = (vector, dist) => {
            camera.position.addScaledVector(vector, dist);
            this.controls.target.addScaledVector(vector, dist);
        };
        if (this._direction.x != 0) {
            const _dist = distance * this._direction.x;

            this._vector.setFromMatrixColumn(camera.matrix, 0);
            _addScaledVector(this._vector, _dist);
        }

        if (camera.type === 'OrthographicCamera') {
            if (this._direction.z != 0) {
                const _dist = distance * this._direction.z;

                _addScaledVector(new Vector3(0, 1, 0), _dist);
            }
        } else {
            if (this._direction.z != 0) {
                const _dist = distance * this._direction.z;

                this._vector.setFromMatrixColumn(camera.matrix, 0);

                this._vector.crossVectors(camera.up, this._vector);

                _addScaledVector(this._vector, _dist);
            }

            if (this._direction.y != 0) {
                const _dist = distance * this._direction.y;
                this._vector.copy(verticalUp ?? this._worldUp).normalize();
                _addScaledVector(this._vector, _dist);
            }
        }

        // camera.getWorldDirection(tmp);
        // console.log(tmp)

        this.controls?.rememberOrbitState(camera);
        if (this.controls) {
            this._controlStateCache = this.controls.exportStateCache();
        }
    }
}
