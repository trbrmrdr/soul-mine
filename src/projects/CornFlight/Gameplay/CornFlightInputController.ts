import * as THREE from "three";
import type { CornFlightConfig } from "../CornFlightConfig";

type PointerGesture = {
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    startedAt: number;
    moved: boolean;
};

const FLIGHT_KEYS = new Set([
    "KeyW",
    "KeyA",
    "KeyS",
    "KeyD",
    "ArrowUp",
    "ArrowLeft",
    "ArrowDown",
    "ArrowRight",
]);

export class CornFlightInputController {
    readonly axes = new THREE.Vector2();
    private readonly _keys = new Set<string>();
    private readonly _pointer = new THREE.Vector2();
    private readonly _keyboardTarget = new THREE.Vector2();
    private readonly _keyboardFiltered = new THREE.Vector2();
    private _activeSource: "pointer" | "keyboard" = "pointer";
    private _gesture: PointerGesture | null = null;
    private _lastTapAt = -Infinity;
    private readonly _lastTapPosition = new THREE.Vector2();
    private _jumpRequested = false;
    private _orbitToggleRequested = false;

    constructor(
        private readonly _root: HTMLElement,
        private readonly _config: CornFlightConfig,
    ) {
        _root.addEventListener("pointerdown", this._onPointerDown);
        _root.addEventListener("pointermove", this._onPointerMove, { passive: false });
        _root.addEventListener("pointerup", this._onPointerUp);
        _root.addEventListener("pointercancel", this._onPointerCancel);
        window.addEventListener("keydown", this._onKeyDown, { capture: true });
        window.addEventListener("keyup", this._onKeyUp, { capture: true });
        window.addEventListener("blur", this._reset);
    }

    update(delta: number) {
        const keyboardX = (this._has("KeyD", "ArrowRight") ? 1 : 0) - (this._has("KeyA", "ArrowLeft") ? 1 : 0);
        const keyboardY = (this._has("KeyW", "ArrowUp") ? 1 : 0) - (this._has("KeyS", "ArrowDown") ? 1 : 0);
        this._keyboardTarget.set(keyboardX, keyboardY);
        if (this._keyboardTarget.lengthSq() > 1) this._keyboardTarget.normalize();
        this._keyboardTarget.multiplyScalar(this._config.input.keyboardSensitivity);

        if (keyboardX !== 0 || keyboardY !== 0) this._activeSource = "keyboard";
        const duration = this._keyboardTarget.lengthSq() > 0
            ? this._config.input.keyboardPressDuration
            : this._config.input.keyboardReleaseDuration;
        const response = delta > 0
            ? 1 - Math.exp(-4.6 * delta / Math.max(0.01, duration))
            : 1;
        this._keyboardFiltered.lerp(this._keyboardTarget, response);
        if (this._keyboardTarget.lengthSq() === 0 && this._keyboardFiltered.lengthSq() < 0.000001) {
            this._keyboardFiltered.set(0, 0);
        }

        if (this._activeSource === "keyboard") {
            this.axes.copy(this._keyboardFiltered);
        } else {
            this.axes.copy(this._pointer).multiplyScalar(this._config.input.pointerSensitivity);
        }
        this.axes.x = THREE.MathUtils.clamp(this.axes.x, -1, 1);
        this.axes.y = THREE.MathUtils.clamp(this.axes.y, -1, 1);
        return this.axes;
    }

    consumeJump() {
        const requested = this._jumpRequested;
        this._jumpRequested = false;
        return requested;
    }

    requestJump() {
        this._jumpRequested = true;
    }

    consumeOrbitToggle() {
        const requested = this._orbitToggleRequested;
        this._orbitToggleRequested = false;
        return requested;
    }

    requestOrbitToggle() {
        this._orbitToggleRequested = true;
    }

    dispose() {
        this._root.removeEventListener("pointerdown", this._onPointerDown);
        this._root.removeEventListener("pointermove", this._onPointerMove);
        this._root.removeEventListener("pointerup", this._onPointerUp);
        this._root.removeEventListener("pointercancel", this._onPointerCancel);
        window.removeEventListener("keydown", this._onKeyDown, { capture: true });
        window.removeEventListener("keyup", this._onKeyUp, { capture: true });
        window.removeEventListener("blur", this._reset);
        this._reset();
    }

    private _isUiTarget(target: EventTarget | null) {
        const element = target instanceof HTMLElement ? target : null;
        return Boolean(element?.closest(".tp-dfwv, .corn-flight-intro, .corn-flight-replay, .corn-flight-action"));
    }

    private _setPointer(clientX: number, clientY: number) {
        const rect = this._root.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        this._pointer.set(
            THREE.MathUtils.clamp(((clientX - rect.left) / rect.width) * 2 - 1, -1, 1),
            THREE.MathUtils.clamp(1 - ((clientY - rect.top) / rect.height) * 2, -1, 1),
        );
        this._activeSource = "pointer";
    }

    private _onPointerDown = (event: PointerEvent) => {
        if (this._isUiTarget(event.target)) return;
        this._setPointer(event.clientX, event.clientY);
        if (event.pointerType !== "touch") return;
        this._gesture = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            lastX: event.clientX,
            lastY: event.clientY,
            startedAt: performance.now(),
            moved: false,
        };
    };

    private _onPointerMove = (event: PointerEvent) => {
        if (this._isUiTarget(event.target)) return;
        this._setPointer(event.clientX, event.clientY);
        if (!this._gesture || this._gesture.pointerId !== event.pointerId) return;
        this._gesture.lastX = event.clientX;
        this._gesture.lastY = event.clientY;
        const moved = Math.hypot(
            event.clientX - this._gesture.startX,
            event.clientY - this._gesture.startY,
        );
        if (moved > 12) this._gesture.moved = true;
        if (event.pointerType === "touch") event.preventDefault();
    };

    private _onPointerUp = (event: PointerEvent) => {
        const gesture = this._gesture;
        if (!gesture || gesture.pointerId !== event.pointerId) return;
        this._gesture = null;
        if (gesture.moved || performance.now() - gesture.startedAt > 240) return;

        const now = performance.now();
        const interval = now - this._lastTapAt;
        const distance = this._lastTapPosition.distanceTo(new THREE.Vector2(event.clientX, event.clientY));
        if (interval <= this._config.input.doubleTapDelay && distance <= this._config.input.doubleTapDistance) {
            this._jumpRequested = true;
            this._lastTapAt = -Infinity;
            return;
        }
        this._lastTapAt = now;
        this._lastTapPosition.set(event.clientX, event.clientY);
    };

    private _onPointerCancel = (event: PointerEvent) => {
        if (this._gesture?.pointerId === event.pointerId) this._gesture = null;
    };

    private _onKeyDown = (event: KeyboardEvent) => {
        const target = event.target as HTMLElement | null;
        if (target?.matches("input, textarea, select") || target?.isContentEditable) return;
        if (FLIGHT_KEYS.has(event.code) || event.code === "Space" || event.code === "KeyZ") {
            event.preventDefault();
            event.stopImmediatePropagation();
        }
        if (event.repeat) return;
        if (event.code === "Space") this._jumpRequested = true;
        if (event.code === "KeyZ") this._orbitToggleRequested = true;
        if (FLIGHT_KEYS.has(event.code)) {
            this._keys.add(event.code);
            this._activeSource = "keyboard";
        }
    };

    private _onKeyUp = (event: KeyboardEvent) => {
        if (!FLIGHT_KEYS.has(event.code)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        this._keys.delete(event.code);
    };

    private _has(primary: string, alternate: string) {
        return this._keys.has(primary) || this._keys.has(alternate);
    }

    private _reset = () => {
        this._keys.clear();
        this.axes.set(0, 0);
        this._keyboardTarget.set(0, 0);
        this._keyboardFiltered.set(0, 0);
        this._activeSource = "pointer";
        this._gesture = null;
        this._jumpRequested = false;
        this._orbitToggleRequested = false;
    };
}
