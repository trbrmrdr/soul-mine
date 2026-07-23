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

export type KeyboardShortcut = {
    id: string;
    priority?: number;
    /** Например Escape общего editor-а должен работать во время drag gate. */
    allowWhenGameplayBlocked?: boolean;
    onKeyDown: (event: KeyboardEvent) => boolean;
};

type KeyboardPressState = {
    pressId: number;
    pressedAt: number;
    shiftKey: boolean;
};

type DevelopmentCameraDoubleClickConfig = {
    surface: HTMLElement;
    onResetToActor: () => boolean;
    isEnabled?: () => boolean;
    isBlocked?: (event: PointerEvent) => boolean;
};

const DOUBLE_CLICK_WINDOW_MS = 340;
const DOUBLE_CLICK_TAP_SLOP_PX = 12;
const DOUBLE_CLICK_PAN_SLOP_PX = 6;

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

        // Чистый double-click делегирует Reset to actor, а движение на втором
        // удержании панорамирует камеру одним пальцем (аналог two-finger pan).
        // Capture-фаза разделяет жесты раньше OrbitControls.
        this.domElement.addEventListener("pointerdown", this._onPanPointerDown, { capture: true });
        this.domElement.addEventListener("pointermove", this._onPanPointerMove, { capture: true });
        this.domElement.addEventListener("pointerup", this._onPanPointerEnd, { capture: true });
        this.domElement.addEventListener("pointercancel", this._onPanPointerEnd, { capture: true });
    }

    dispose() {
        this.configureDevelopmentCameraDoubleClick(null);
        document.removeEventListener('keydown', this.onKeyDown);
        document.removeEventListener('keyup', this.onKeyUp);
        document.removeEventListener("mousemove", this.mouseMove);
        this.domElement.removeEventListener("pointerdown", this._onPanPointerDown, { capture: true });
        this.domElement.removeEventListener("pointermove", this._onPanPointerMove, { capture: true });
        this.domElement.removeEventListener("pointerup", this._onPanPointerEnd, { capture: true });
        this.domElement.removeEventListener("pointercancel", this._onPanPointerEnd, { capture: true });
        this.resetInputState();
        this._inputListeners.clear();
        this._shortcuts.clear();
        this._consumedShortcutCodes.clear();
        this.controls?.dispose();
    }

    _keys = new Set<string>();
    private readonly _pressState = new Map<string, KeyboardPressState>();
    private readonly _inputListeners = new Set<KeyboardInputListener>();
    private readonly _shortcuts = new Map<string, KeyboardShortcut>();
    private readonly _consumedShortcutCodes = new Set<string>();
    private _controlStateCache: ControlCameraStateCache = {};
    private _gameplayInputBlocked = false;
    static hasShift = false;

    subscribeInput(listener: KeyboardInputListener) {
        this._inputListeners.add(listener);
        return () => this._inputListeners.delete(listener);
    }

    registerShortcut(shortcut: KeyboardShortcut) {
        if (this._shortcuts.has(shortcut.id)) {
            throw new Error(`Keyboard shortcut already registered: ${shortcut.id}`);
        }
        this._shortcuts.set(shortcut.id, shortcut);
        return () => {
            if (this._shortcuts.get(shortcut.id) === shortcut) {
                this._shortcuts.delete(shortcut.id);
            }
        };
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
        this._consumedShortcutCodes.clear();
        Keyboard.hasShift = false;
        this.stopMove();
        this.forceUpdate = true;
        this._inputListeners.forEach((listener) => listener.onReset?.());
    }

    setGameplayInputBlocked(blocked: boolean) {
        const next = blocked === true;
        if (this._gameplayInputBlocked === next) return;
        this._gameplayInputBlocked = next;
        if (next) this.resetInputState();
    }

    onKeyDown = (event: KeyboardEvent) => {
        if (this._shouldIgnoreKeyEvent(event.target)) return;
        const shortcuts = Array.from(this._shortcuts.values())
            .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
        if (this._gameplayInputBlocked) {
            for (const shortcut of shortcuts) {
                if (!shortcut.allowWhenGameplayBlocked || !shortcut.onKeyDown(event)) continue;
                this._consumedShortcutCodes.add(event.code);
                if (event.cancelable) event.preventDefault();
                event.stopImmediatePropagation();
                return;
            }
            if (event.code === "Space" && event.cancelable) event.preventDefault();
            return;
        }
        for (const shortcut of shortcuts) {
            if (!shortcut.onKeyDown(event)) continue;
            this._consumedShortcutCodes.add(event.code);
            if (event.cancelable) event.preventDefault();
            event.stopImmediatePropagation();
            return;
        }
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
        if (this._gameplayInputBlocked) return;
        if (this._consumedShortcutCodes.delete(event.code)) {
            this._keys.delete(event.code);
            this._pressState.delete(event.code);
            if (event.cancelable) event.preventDefault();
            event.stopImmediatePropagation();
            return;
        }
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


    /** false — орбита/пан активны, но WASD-полёт камеры выключен (Observe). */
    movementEnabled = true;
    /** false — зум зрителя выключен, колесо уходит камере актора (Observe). */
    zoomEnabled = true;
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

    private _panPointerId: number | null = null;
    private _panStartX = 0;
    private _panStartY = 0;
    private _panLastX = 0;
    private _panLastY = 0;
    private _panControlsAvailable = false;
    private _panMoved = false;
    private _lastTapAt = -Infinity;
    private _lastTapX = 0;
    private _lastTapY = 0;
    private _tapCandidateId: number | null = null;
    private _tapStartX = 0;
    private _tapStartY = 0;
    private _tapMoved = false;
    private _developmentCameraDoubleClick: DevelopmentCameraDoubleClickConfig | null = null;
    private readonly _panRight = new Vector3();
    private readonly _panUp = new Vector3();

    configureDevelopmentCameraDoubleClick(config: DevelopmentCameraDoubleClickConfig | null) {
        this._developmentCameraDoubleClick = config;
        this._resetDoubleClickGesture();
    }

    private _resetDoubleClickGesture() {
        if (this._panPointerId !== null) {
            try {
                (this.domElement as any).releasePointerCapture?.(this._panPointerId);
            } catch (_e) { /* capture мог не установиться */ }
        }
        this._panPointerId = null;
        this._panControlsAvailable = false;
        this._panMoved = false;
        this._lastTapAt = -Infinity;
        this._tapCandidateId = null;
        this._tapMoved = false;
    }

    private _isDevelopmentCameraDoubleClickBlocked(event: PointerEvent) {
        const config = this._developmentCameraDoubleClick;
        if (!config || event.target !== config.surface) return true;
        if (config.isEnabled?.() === false) return true;
        return config.isBlocked?.(event) === true;
    }

    private _canResetDevelopmentCamera(event: PointerEvent) {
        const config = this._developmentCameraDoubleClick;
        return config !== null
            && config.isEnabled?.() !== false
            && config.isBlocked?.(event) !== true;
    }

    private readonly _onPanPointerDown = (event: PointerEvent) => {
        if ((event.pointerType === "mouse" && event.button !== 0)
            || this._isDevelopmentCameraDoubleClickBlocked(event)) {
            this._lastTapAt = -Infinity;
            this._tapCandidateId = null;
            return;
        }
        const now = performance.now();
        const isSecondTap = now - this._lastTapAt <= DOUBLE_CLICK_WINDOW_MS
            && Math.abs(event.clientX - this._lastTapX) <= DOUBLE_CLICK_TAP_SLOP_PX
            && Math.abs(event.clientY - this._lastTapY) <= DOUBLE_CLICK_TAP_SLOP_PX;
        this._lastTapAt = -Infinity;
        if (isSecondTap && this._panPointerId === null) {
            this._panPointerId = event.pointerId;
            this._panStartX = event.clientX;
            this._panStartY = event.clientY;
            this._panLastX = event.clientX;
            this._panLastY = event.clientY;
            this._panControlsAvailable = this.controlEnabled && this.controls !== null;
            this._panMoved = false;
            try {
                (this.domElement as any).setPointerCapture?.(event.pointerId);
            } catch (_e) { /* synthetic/exotic pointerId — capture необязателен */ }
            event.preventDefault();
            event.stopImmediatePropagation();
            return;
        }
        this._tapCandidateId = event.pointerId;
        this._tapStartX = event.clientX;
        this._tapStartY = event.clientY;
        this._tapMoved = false;
    };

    private readonly _onPanPointerMove = (event: PointerEvent) => {
        if (this._panPointerId === event.pointerId) {
            const dx = event.clientX - this._panLastX;
            const dy = event.clientY - this._panLastY;
            if (!this._panMoved) {
                const totalX = event.clientX - this._panStartX;
                const totalY = event.clientY - this._panStartY;
                if (totalX * totalX + totalY * totalY
                    <= DOUBLE_CLICK_PAN_SLOP_PX * DOUBLE_CLICK_PAN_SLOP_PX) {
                    event.preventDefault();
                    event.stopImmediatePropagation();
                    return;
                }
                this._panMoved = true;
                if (this._panControlsAvailable) this._applyPanDelta(totalX, totalY);
            } else {
                if (this._panControlsAvailable) this._applyPanDelta(dx, dy);
            }
            this._panLastX = event.clientX;
            this._panLastY = event.clientY;
            event.preventDefault();
            event.stopImmediatePropagation();
            return;
        }
        if (this._tapCandidateId === event.pointerId
            && (Math.abs(event.clientX - this._tapStartX) > DOUBLE_CLICK_TAP_SLOP_PX
                || Math.abs(event.clientY - this._tapStartY) > DOUBLE_CLICK_TAP_SLOP_PX)) {
            this._tapMoved = true;
        }
    };

    private readonly _onPanPointerEnd = (event: PointerEvent) => {
        if (this._panPointerId === event.pointerId) {
            if (event.type === "pointerup") {
                if (this._panMoved) {
                    if (this._panControlsAvailable) {
                        this._applyPanDelta(
                            event.clientX - this._panLastX,
                            event.clientY - this._panLastY,
                        );
                    }
                } else {
                    const totalX = event.clientX - this._panStartX;
                    const totalY = event.clientY - this._panStartY;
                    if (totalX * totalX + totalY * totalY
                        > DOUBLE_CLICK_PAN_SLOP_PX * DOUBLE_CLICK_PAN_SLOP_PX) {
                        this._panMoved = true;
                        if (this._panControlsAvailable) this._applyPanDelta(totalX, totalY);
                    }
                }
            }
            const shouldReset = event.type === "pointerup"
                && !this._panMoved
                && this._canResetDevelopmentCamera(event);
            this._panPointerId = null;
            this._panControlsAvailable = false;
            this._panMoved = false;
            try {
                (this.domElement as any).releasePointerCapture?.(event.pointerId);
            } catch (_e) { /* capture мог не установиться */ }
            if (shouldReset) this._developmentCameraDoubleClick?.onResetToActor();
            event.preventDefault();
            event.stopImmediatePropagation();
            return;
        }
        if (this._tapCandidateId === event.pointerId) {
            this._tapCandidateId = null;
            if (!this._tapMoved
                && event.type === "pointerup"
                // Orbit/ControlCamera может захватить pointer на контейнер после
                // валидного pointerdown по canvas. Поэтому pointerup завершаем по
                // уже принятому candidate, не требуя повторно target === canvas.
                && this._canResetDevelopmentCamera(event)) {
                this._lastTapAt = performance.now();
                this._lastTapX = event.clientX;
                this._lastTapY = event.clientY;
            }
        }
    };

    /** Экранная дельта → world-сдвиг camera+target на дистанции orbit-target. */
    private _applyPanDelta(dx: number, dy: number) {
        const controls = this.controls;
        if (!controls || (dx === 0 && dy === 0)) return;
        const camera = controls.object as any;
        const height = Math.max(1, this.domElement.clientHeight || 0);
        let worldPerPixel: number;
        if (camera.isOrthographicCamera) {
            worldPerPixel = (camera.top - camera.bottom) / Math.max(0.0001, camera.zoom) / height;
        } else {
            const dist = camera.position.distanceTo(controls.target);
            const fov = (Number(camera.fov) || 60) * Math.PI / 180;
            worldPerPixel = 2 * Math.max(0.01, dist) * Math.tan(fov * 0.5) / height;
        }
        this._panRight.setFromMatrixColumn(camera.matrix, 0).normalize();
        this._panUp.setFromMatrixColumn(camera.matrix, 1).normalize();
        // Контент следует за курсором, как в two-finger pan OrbitControls.
        const moveX = -dx * worldPerPixel;
        const moveY = dy * worldPerPixel;
        camera.position.addScaledVector(this._panRight, moveX).addScaledVector(this._panUp, moveY);
        controls.target.addScaledVector(this._panRight, moveX).addScaledVector(this._panUp, moveY);
        controls.update();
        controls.rememberOrbitState(camera);
        this._controlStateCache = controls.exportStateCache();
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
        // Зум зрителя выключаем, когда ввод отдан актору (Observe): OrbitControls
        // не глотает wheel-событие, и колесо доходит до камеры героя.
        this.controls.enableZoom = this.zoomEnabled;
        this.controls.setZoomSpeedMultiplier(Keyboard.hasShift ? boost : 1);
        this.controls.update();

        const configuredSpeed = this.options.base.developmentCamera?.speed ?? this.options.base.speed;
        var distance = Math.max(0, Number(configuredSpeed) || 0) * delta;
        // Observe-режим: орбита/пан живут, а WASD-перемещение отдано актору.
        if (!this.movementEnabled) distance = 0;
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
