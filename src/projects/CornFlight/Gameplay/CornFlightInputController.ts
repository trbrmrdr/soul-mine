import * as THREE from "three";
import type { CornFlightConfig, CornFlightInputSource } from "../CornFlightConfig";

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
    private readonly _sourceTarget = new THREE.Vector2();
    private readonly _sourceBlendFrom = new THREE.Vector2();
    private _source: CornFlightInputSource;
    private _sourceBlendElapsed = 1;
    private _pointerAwaitingFirstSample: boolean;
    private _blocked = false;
    private _gesture: PointerGesture | null = null;
    private _lastTapAt = -Infinity;
    private readonly _lastTapPosition = new THREE.Vector2();
    private _jumpRequested = false;
    private _orbitToggleRequested = false;
    private _aimHeld = false;
    private _aimLatched = false;
    private _spaceHeld = false;
    private _shiftHeld = false;
    private _lastSpaceTapAt = -Infinity;

    constructor(
        private readonly _root: HTMLElement,
        private readonly _config: CornFlightConfig,
    ) {
        this._source = _config.input.source;
        this._pointerAwaitingFirstSample = this._source === "mouse" || this._source === "touch";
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

        if (this._source !== this._config.input.source) {
            this._sourceBlendFrom.copy(this.axes);
            this._sourceBlendElapsed = 0;
            this._source = this._config.input.source;
            this._pointerAwaitingFirstSample = this._source === "mouse" || this._source === "touch";
        }

        const target = this._sourceTarget;
        if (this._blocked || this._source === "disabled") {
            target.set(0, 0);
        } else if (this._source === "keyboard") {
            target.copy(this._keyboardFiltered);
        } else {
            target.copy(this._pointer).multiplyScalar(this._config.input.pointerSensitivity);
        }
        if (this._sourceBlendElapsed < 0.32) {
            this._sourceBlendElapsed += delta;
            const blend = THREE.MathUtils.smootherstep(this._sourceBlendElapsed, 0, 0.32);
            this.axes.copy(this._sourceBlendFrom).lerp(target, blend);
        } else {
            this.axes.copy(target);
        }
        this.axes.x = THREE.MathUtils.clamp(this.axes.x, -1, 1);
        this.axes.y = THREE.MathUtils.clamp(this.axes.y, -1, 1);
        return this.axes;
    }

    setBlocked(blocked: boolean) {
        if (this._blocked === blocked) return;
        this._blocked = blocked;
        this._sourceBlendFrom.copy(this.axes);
        this._sourceBlendElapsed = 0;
        if (blocked) this._keys.clear();
    }

    consumeJump() {
        const requested = this._jumpRequested;
        this._jumpRequested = false;
        if (requested && this._config.flightMode === "chase") this._aimLatched = false;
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

    requestAimToggle() {
        this._aimLatched = !this._aimLatched;
    }

    isTrajectoryPreviewActive() {
        return this._config.flightMode === "chase" && (this._aimHeld || this._aimLatched);
    }

    getChaseVerticalInput() {
        if (this._blocked || this._config.flightMode !== "chase") return 0;
        return (this._spaceHeld ? 1 : 0) - (this._shiftHeld ? 1 : 0);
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
        if (this._pointerAwaitingFirstSample) {
            this._pointerAwaitingFirstSample = false;
            this._sourceBlendFrom.copy(this.axes);
            this._sourceBlendElapsed = 0;
        }
    }

    private _acceptsPointer(event: PointerEvent) {
        return event.pointerType === "touch"
            ? this._source === "touch"
            : this._source === "mouse";
    }

    private _onPointerDown = (event: PointerEvent) => {
        if (this._isUiTarget(event.target)) return;
        if (this._acceptsPointer(event)) this._setPointer(event.clientX, event.clientY);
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
        if (this._acceptsPointer(event)) this._setPointer(event.clientX, event.clientY);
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
        if (this._blocked) return;
        const chaseMode = this._config.flightMode === "chase";
        const ownsFlightKey = this._source === "keyboard" && FLIGHT_KEYS.has(event.code);
        const ownsChaseKey = chaseMode && ["Space", "ShiftLeft", "ShiftRight", "KeyQ"].includes(event.code);
        if (ownsFlightKey || ownsChaseKey || event.code === "Space" || event.code === "KeyZ") {
            event.preventDefault();
            event.stopImmediatePropagation();
        }
        if (event.repeat) return;
        if (chaseMode) {
            if (event.code === "KeyQ") this._aimHeld = true;
            if (event.code === "Space") {
                this._spaceHeld = true;
                const now = performance.now();
                if (
                    this.isTrajectoryPreviewActive()
                    && now - this._lastSpaceTapAt <= this._config.input.doubleTapDelay
                ) {
                    this._jumpRequested = true;
                    this._lastSpaceTapAt = -Infinity;
                } else {
                    this._lastSpaceTapAt = now;
                }
            }
            if (event.code === "ShiftLeft" || event.code === "ShiftRight") this._shiftHeld = true;
        } else {
            if (event.code === "Space") this._jumpRequested = true;
            if (event.code === "KeyZ") this._orbitToggleRequested = true;
        }
        if (ownsFlightKey) {
            this._keys.add(event.code);
        }
    };

    private _onKeyUp = (event: KeyboardEvent) => {
        if (this._blocked) return;
        const chaseMode = this._config.flightMode === "chase";
        if (chaseMode && ["Space", "ShiftLeft", "ShiftRight", "KeyQ"].includes(event.code)) {
            event.preventDefault();
            event.stopImmediatePropagation();
            if (event.code === "KeyQ") this._aimHeld = false;
            if (event.code === "Space") this._spaceHeld = false;
            if (event.code === "ShiftLeft" || event.code === "ShiftRight") this._shiftHeld = false;
        }
        if (this._source !== "keyboard" || !FLIGHT_KEYS.has(event.code)) return;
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
        this._source = this._config.input.source;
        this._pointerAwaitingFirstSample = this._source === "mouse" || this._source === "touch";
        this._gesture = null;
        this._jumpRequested = false;
        this._orbitToggleRequested = false;
        this._aimHeld = false;
        this._aimLatched = false;
        this._spaceHeld = false;
        this._shiftHeld = false;
        this._lastSpaceTapAt = -Infinity;
    };
}
