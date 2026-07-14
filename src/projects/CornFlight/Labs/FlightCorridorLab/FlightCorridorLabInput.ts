import * as THREE from "three";
import AppInputRouter, {
    type AppInputSnapshot,
    type AppInputSourceHandle,
} from "../../../../base/input/AppInputRouter";
import {
    CORN_FLIGHT_ACTION_PRIMARY,
    CORN_FLIGHT_ACTION_SECONDARY,
} from "../../Gameplay/CornFlightTouchControls";

const CONTROL_CODES = new Set([
    "KeyW", "KeyA", "KeyS", "KeyD",
    "ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight",
    "Space", "ControlLeft", "ControlRight", "KeyQ", "KeyX", "Enter",
]);

const ANALOG_CODES = new Set([
    "KeyW", "KeyA", "KeyS", "KeyD",
    "ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight",
    "Space", "ControlLeft", "ControlRight",
]);

const SOURCE_RELEASE_GRACE_MS = 90;

type AnalogSource = "keyboard" | "mouse";

export class FlightCorridorLabInput {
    readonly axes = new THREE.Vector2();
    throttle = 0;
    mouseControlEnabled = false;

    private readonly _pointerAxes = new THREE.Vector2();
    private readonly _pointerStart = new THREE.Vector2();
    private readonly _keys = new Set<string>();
    private _routerSource: AppInputSourceHandle | null = null;
    private _aimStartRequested = false;
    private _aimCommitRequested = false;
    private _aimToggleRequested = false;
    private _launchRequested = false;
    private _quickLaunchRequested = false;
    private _mouseControlToggleRequested = false;
    private _blocked = false;
    private _aiming = false;
    private _qHeld = false;
    private _pointerId: number | null = null;
    private _analogSource: AnalogSource | null = null;
    private _sourceReleaseAt = -Infinity;
    private _lastPrimaryPressId = 0;
    private _lastSecondaryPressId = 0;

    constructor(private readonly _root: HTMLElement) {
        this._root.addEventListener("keydown", this._onKeyDown);
        this._root.addEventListener("keyup", this._onKeyUp);
        this._root.addEventListener("pointermove", this._onPointerMove);
        this._root.addEventListener("pointerup", this._onPointerUp);
        this._root.addEventListener("pointercancel", this._onPointerCancel);
        this._root.addEventListener("pointerdown", this._onPointerDown);
        this._root.addEventListener("blur", this._onRootBlur);
        window.addEventListener("blur", this._onWindowBlur);
        document.addEventListener("visibilitychange", this._onVisibilityChange);
        this._root.tabIndex = 0;
        queueMicrotask(this._focusRoot);
    }

    connect(router: AppInputRouter) {
        if (this._routerSource) return;
        this._routerSource = router.registerSource("corn-flight-corridor-desktop", {
            priority: 10,
            releaseGraceMs: SOURCE_RELEASE_GRACE_MS,
        });
        this._routerSource.setActive(!this._blocked);
    }

    focus() {
        this._focusRoot();
    }

    setBlocked(blocked: boolean) {
        if (this._blocked === blocked) return;
        this._blocked = blocked;
        this._routerSource?.setActive(!blocked);
        if (blocked) this.reset();
    }

    setAiming(aiming: boolean) {
        this._aiming = aiming;
    }

    setMouseControlEnabled(enabled: boolean) {
        const nextEnabled = enabled === true;
        if (this.mouseControlEnabled === nextEnabled) return;
        this.mouseControlEnabled = nextEnabled;
        this._clearMousePointerSource();
    }

    /** Обновляет desktop-source до единственного router.sample() кадра приложения. */
    prepare() {
        if (this._blocked) {
            this._routerSource?.setActive(false);
            return;
        }
        this._routerSource?.setActive(true);
        this._resolveAnalogSource();
        this._syncSourceMove();
    }

    update(snapshot: Readonly<AppInputSnapshot>) {
        if (this._blocked) {
            this.axes.set(0, 0);
            this.throttle = 0;
            return this.axes;
        }
        this.axes.set(snapshot.moveX, snapshot.moveZ);
        this.throttle = 0;
        this._consumeTouchActions(snapshot);
        return this.axes;
    }

    consumeAimStart() {
        const requested = this._aimStartRequested;
        this._aimStartRequested = false;
        this._aimToggleRequested = false;
        return requested;
    }

    consumeAimCommit() {
        const requested = this._aimCommitRequested;
        this._aimCommitRequested = false;
        this._launchRequested = false;
        this._quickLaunchRequested = false;
        return requested;
    }

    consumeAimToggle() {
        const requested = this._aimToggleRequested;
        this._aimToggleRequested = false;
        this._aimStartRequested = false;
        return requested;
    }

    consumeLaunch() {
        const requested = this._launchRequested;
        this._launchRequested = false;
        this._aimCommitRequested = false;
        return requested;
    }

    consumeQuickLaunch() {
        const requested = this._quickLaunchRequested;
        this._quickLaunchRequested = false;
        if (requested) {
            this._aimStartRequested = false;
            this._aimCommitRequested = false;
            this._aimToggleRequested = false;
            this._launchRequested = false;
        }
        return requested;
    }

    consumeMouseControlToggle() {
        const requested = this._mouseControlToggleRequested;
        this._mouseControlToggleRequested = false;
        return requested;
    }

    requestAimToggle() {
        if (this._aiming) this._requestAimCommit();
        else this._requestAimStart();
    }

    requestLaunch() { this._requestAimCommit(); }

    reset() {
        this._keys.clear();
        this.axes.set(0, 0);
        this._pointerAxes.set(0, 0);
        this._releasePointerCapture();
        this._pointerId = null;
        this._analogSource = null;
        this._sourceReleaseAt = -Infinity;
        this.throttle = 0;
        this._qHeld = false;
        this._aimStartRequested = false;
        this._aimCommitRequested = false;
        this._aimToggleRequested = false;
        this._launchRequested = false;
        this._quickLaunchRequested = false;
        this._mouseControlToggleRequested = false;
        this._routerSource?.reset();
    }

    dispose() {
        this._root.removeEventListener("keydown", this._onKeyDown);
        this._root.removeEventListener("keyup", this._onKeyUp);
        this._root.removeEventListener("pointermove", this._onPointerMove);
        this._root.removeEventListener("pointerup", this._onPointerUp);
        this._root.removeEventListener("pointercancel", this._onPointerCancel);
        this._root.removeEventListener("pointerdown", this._onPointerDown);
        this._root.removeEventListener("blur", this._onRootBlur);
        window.removeEventListener("blur", this._onWindowBlur);
        document.removeEventListener("visibilitychange", this._onVisibilityChange);
        this.reset();
        this._routerSource?.dispose();
        this._routerSource = null;
    }

    private _consumeTouchActions(snapshot: Readonly<AppInputSnapshot>) {
        const primaryPressId = snapshot.getAction(CORN_FLIGHT_ACTION_PRIMARY).pressId;
        if (primaryPressId !== this._lastPrimaryPressId) {
            if (primaryPressId > this._lastPrimaryPressId) this._requestQuickAimCommit();
            this._lastPrimaryPressId = primaryPressId;
        }
        const secondaryPressId = snapshot.getAction(CORN_FLIGHT_ACTION_SECONDARY).pressId;
        if (secondaryPressId !== this._lastSecondaryPressId) {
            if (secondaryPressId > this._lastSecondaryPressId) this.requestAimToggle();
            this._lastSecondaryPressId = secondaryPressId;
        }
    }

    private _has(primary: string, alternate: string) {
        return this._keys.has(primary) || this._keys.has(alternate);
    }

    private _isAnalogSourceActive(source: AnalogSource) {
        if (source === "keyboard") {
            for (const code of this._keys) {
                if (ANALOG_CODES.has(code)) return true;
            }
            return false;
        }
        return this._pointerId !== null;
    }

    private _claimAnalogSource(source: AnalogSource) {
        this._analogSource = source;
        this._sourceReleaseAt = Infinity;
        this._syncSourceMove();
    }

    private _releaseAnalogSource(source: AnalogSource) {
        if (this._analogSource !== source || this._isAnalogSourceActive(source)) return;
        this._sourceReleaseAt = performance.now() + SOURCE_RELEASE_GRACE_MS;
        this._syncSourceMove();
    }

    private _resolveAnalogSource() {
        if (this._analogSource === null || this._isAnalogSourceActive(this._analogSource)) return;
        if (performance.now() < this._sourceReleaseAt) return;
        if (this._isAnalogSourceActive("keyboard")) {
            this._claimAnalogSource("keyboard");
            return;
        }
        if (this._isAnalogSourceActive("mouse")) {
            this._claimAnalogSource("mouse");
            return;
        }
        this._analogSource = null;
        this._sourceReleaseAt = -Infinity;
    }

    private _syncSourceMove() {
        if (!this._routerSource || this._blocked) return;
        if (this._analogSource === "keyboard") {
            const x = Number(this._has("KeyD", "ArrowRight")) - Number(this._has("KeyA", "ArrowLeft"));
            const y = Number(this._has("KeyW", "ArrowUp") || (this._keys.has("Space") && !this._qHeld))
                - Number(this._has("KeyS", "ArrowDown") || this._keys.has("ControlLeft") || this._keys.has("ControlRight"));
            const length = Math.hypot(x, y);
            this._routerSource.setMove(length > 1 ? x / length : x, length > 1 ? y / length : y);
            return;
        }
        if (this._analogSource === "mouse") {
            this._routerSource.setMove(this._pointerAxes.x, this._pointerAxes.y);
            return;
        }
        this._routerSource.setMove(0, 0);
    }

    private _requestAimStart() {
        this._aimStartRequested = true;
        this._aimToggleRequested = true;
    }

    private _requestAimCommit() {
        this._aimCommitRequested = true;
        this._launchRequested = true;
    }

    private _requestQuickAimCommit() {
        this._requestAimStart();
        this._requestAimCommit();
        this._quickLaunchRequested = true;
    }

    private _releasePointerCapture() {
        if (this._pointerId === null || !this._root.hasPointerCapture?.(this._pointerId)) return;
        this._root.releasePointerCapture?.(this._pointerId);
    }

    private _clearMousePointerSource() {
        this._pointerAxes.set(0, 0);
        this._releasePointerCapture();
        this._pointerId = null;
        if (this._analogSource === "mouse") {
            this._analogSource = null;
            this._sourceReleaseAt = -Infinity;
        }
        this._syncSourceMove();
    }

    private readonly _focusRoot = () => {
        this._root.focus({ preventScroll: true });
    };

    private readonly _onRootBlur = () => {
        this.reset();
    };

    private readonly _onPointerDown = (event: PointerEvent) => {
        if (event.pointerType !== "mouse" || this._blocked || !event.isPrimary || this._pointerId !== null) return;
        if (event.button !== 0) return;
        const target = event.target instanceof Element ? event.target : null;
        if (target?.closest(
            '.tp-dfwv, .corn-flight-corridor-help, .soulmine-game-hud, button, input, textarea, select, [contenteditable="true"]',
        )) return;
        this._focusRoot();
        if (!this.mouseControlEnabled) return;
        this._pointerId = event.pointerId;
        this._pointerStart.set(event.clientX, event.clientY);
        this._pointerAxes.set(0, 0);
        this._claimAnalogSource("mouse");
        this._root.setPointerCapture?.(event.pointerId);
        event.preventDefault();
    };

    private readonly _onPointerMove = (event: PointerEvent) => {
        if (this._blocked || event.pointerId !== this._pointerId) return;
        const dx = event.clientX - this._pointerStart.x;
        const dy = event.clientY - this._pointerStart.y;
        this._pointerAxes.set(
            THREE.MathUtils.clamp(dx / 92, -1, 1),
            THREE.MathUtils.clamp(-dy / 92, -1, 1),
        );
        this._claimAnalogSource("mouse");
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
            this._qHeld = true;
            this._requestAimStart();
            return;
        }
        if (event.code === "KeyX") {
            this.setMouseControlEnabled(!this.mouseControlEnabled);
            this._mouseControlToggleRequested = true;
            return;
        }
        if (event.code === "Enter") {
            this._requestAimCommit();
            return;
        }
        if (event.code === "Space" && this._qHeld) return;
        this._keys.add(event.code);
        if (ANALOG_CODES.has(event.code)) this._claimAnalogSource("keyboard");
    };

    private readonly _onKeyUp = (event: KeyboardEvent) => {
        if (!CONTROL_CODES.has(event.code)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.code === "KeyQ") {
            if (this._qHeld) {
                this._qHeld = false;
                this._requestAimCommit();
            }
            return;
        }
        this._keys.delete(event.code);
        if (ANALOG_CODES.has(event.code)) this._releaseAnalogSource("keyboard");
    };

    private readonly _onPointerUp = (event: PointerEvent) => {
        if (event.pointerId !== this._pointerId) return;
        this._pointerAxes.set(0, 0);
        this._releasePointerCapture();
        this._pointerId = null;
        this._releaseAnalogSource("mouse");
        event.preventDefault();
    };

    private readonly _onPointerCancel = (event: PointerEvent) => {
        if (event.pointerId !== this._pointerId) return;
        this._pointerAxes.set(0, 0);
        this._releasePointerCapture();
        this._pointerId = null;
        this._releaseAnalogSource("mouse");
    };

    private readonly _onWindowBlur = () => {
        this.reset();
    };

    private readonly _onVisibilityChange = () => {
        if (document.hidden) this.reset();
    };
}
