import * as THREE from "three";

const CONTROL_CODES = new Set([
    "KeyW", "KeyA", "KeyS", "KeyD",
    "ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight",
    "Space", "ControlLeft", "ControlRight", "KeyQ", "Enter",
]);

export class FlightCorridorLabInput {
    readonly axes = new THREE.Vector2();
    throttle = 0;
    private readonly _pointerAxes = new THREE.Vector2();
    private readonly _pointerStart = new THREE.Vector2();
    private readonly _keys = new Set<string>();
    private _aimToggleRequested = false;
    private _launchRequested = false;
    private _quickLaunchRequested = false;
    private _blocked = false;
    private _aiming = false;
    private _lastTapAt = -Infinity;
    private _pointerId: number | null = null;
    private _pointerMoved = false;

    constructor(private readonly _root: HTMLElement) {
        this._root.addEventListener("keydown", this._onKeyDown);
        this._root.addEventListener("keyup", this._onKeyUp);
        this._root.addEventListener("pointermove", this._onPointerMove);
        this._root.addEventListener("pointerup", this._onPointerUp);
        this._root.addEventListener("pointercancel", this._onPointerCancel);
        this._root.addEventListener("pointerdown", this._onPointerDown);
        this._root.tabIndex = 0;
    }

    setBlocked(blocked: boolean) {
        this._blocked = blocked;
        if (blocked) this.reset();
    }

    setAiming(aiming: boolean) {
        this._aiming = aiming;
    }

    update() {
        if (this._blocked) {
            this.axes.set(0, 0);
            this.throttle = 0;
            return this.axes;
        }
        const keyboardX = Number(this._has("KeyD", "ArrowRight")) - Number(this._has("KeyA", "ArrowLeft"));
        const keyboardY = Number(this._keys.has("ArrowUp") || (this._keys.has("Space") && !this._launchRequested))
            - Number(this._has("ControlLeft", "ArrowDown") || this._keys.has("ControlRight"));
        this.axes.set(
            THREE.MathUtils.clamp(keyboardX + this._pointerAxes.x, -1, 1),
            THREE.MathUtils.clamp(keyboardY + this._pointerAxes.y, -1, 1),
        );
        this.throttle = Number(this._keys.has("KeyW")) - Number(this._keys.has("KeyS"));
        return this.axes;
    }

    consumeAimToggle() {
        const requested = this._aimToggleRequested;
        this._aimToggleRequested = false;
        return requested;
    }

    consumeLaunch() {
        const requested = this._launchRequested;
        this._launchRequested = false;
        return requested;
    }

    consumeQuickLaunch() {
        const requested = this._quickLaunchRequested;
        this._quickLaunchRequested = false;
        return requested;
    }

    requestAimToggle() { this._aimToggleRequested = true; }
    requestLaunch() { this._launchRequested = true; }

    reset() {
        this._keys.clear();
        this.axes.set(0, 0);
        this._pointerAxes.set(0, 0);
        this._pointerId = null;
        this.throttle = 0;
        this._launchRequested = false;
        this._quickLaunchRequested = false;
    }

    dispose() {
        this._root.removeEventListener("keydown", this._onKeyDown);
        this._root.removeEventListener("keyup", this._onKeyUp);
        this._root.removeEventListener("pointermove", this._onPointerMove);
        this._root.removeEventListener("pointerup", this._onPointerUp);
        this._root.removeEventListener("pointercancel", this._onPointerCancel);
        this._root.removeEventListener("pointerdown", this._onPointerDown);
        this.reset();
    }

    private _has(primary: string, alternate: string) {
        return this._keys.has(primary) || this._keys.has(alternate);
    }

    private readonly _focusRoot = () => {
        this._root.focus({ preventScroll: true });
    };

    private readonly _onPointerDown = (event: PointerEvent) => {
        this._focusRoot();
        if (this._blocked || event.pointerType === "mouse" || this._pointerId !== null) return;
        this._pointerId = event.pointerId;
        this._pointerMoved = false;
        this._pointerStart.set(event.clientX, event.clientY);
        this._pointerAxes.set(0, 0);
        this._root.setPointerCapture?.(event.pointerId);
        event.preventDefault();
    };

    private readonly _onPointerMove = (event: PointerEvent) => {
        if (this._blocked || event.pointerId !== this._pointerId) return;
        const dx = event.clientX - this._pointerStart.x;
        const dy = event.clientY - this._pointerStart.y;
        if (dx * dx + dy * dy > 64) this._pointerMoved = true;
        this._pointerAxes.set(
            THREE.MathUtils.clamp(dx / 92, -1, 1),
            THREE.MathUtils.clamp(-dy / 92, -1, 1),
        );
        event.preventDefault();
    };

    private readonly _onKeyDown = (event: KeyboardEvent) => {
        const target = event.target as HTMLElement | null;
        if (target?.matches("input, textarea, select") || target?.isContentEditable || this._blocked) return;
        if (!CONTROL_CODES.has(event.code)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.repeat) return;
        if (event.code === "KeyQ") {
            this._aimToggleRequested = true;
            return;
        }
        if (event.code === "Enter") {
            this._launchRequested = true;
            return;
        }
        if (event.code === "Space" && this._aiming) {
            this._launchRequested = true;
            return;
        }
        this._keys.add(event.code);
    };

    private readonly _onKeyUp = (event: KeyboardEvent) => {
        if (!CONTROL_CODES.has(event.code)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        this._keys.delete(event.code);
    };

    private readonly _onPointerUp = (event: PointerEvent) => {
        if (this._blocked || event.pointerId !== this._pointerId) return;
        if (!this._pointerMoved) {
            const now = performance.now();
            if (now - this._lastTapAt < 320) {
                this._quickLaunchRequested = true;
                this._lastTapAt = -Infinity;
            } else {
                this._lastTapAt = now;
            }
        }
        this._pointerAxes.set(0, 0);
        this._pointerId = null;
        event.preventDefault();
    };

    private readonly _onPointerCancel = (event: PointerEvent) => {
        if (event.pointerId !== this._pointerId) return;
        this._pointerAxes.set(0, 0);
        this._pointerId = null;
    };
}
