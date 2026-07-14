import * as THREE from "three";
import AppInputRouter, {
    type AppInputSnapshot,
    type AppInputSourceHandle,
} from "../../../base/input/AppInputRouter";
import type { CornFlightConfig, CornFlightInputSource } from "../CornFlightConfig";
import {
    CORN_FLIGHT_ACTION_PRIMARY,
    CORN_FLIGHT_ACTION_SECONDARY,
} from "./CornFlightTouchControls";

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

/**
 * Desktop-adapter CornFlight. Keyboard/mouse пишут в общий AppInputRouter,
 * а touch полностью принадлежит общему TouchControls.
 */
export class CornFlightInputController {
    readonly axes = new THREE.Vector2();

    private readonly _desktopSource: AppInputSourceHandle;
    private readonly _keys = new Set<string>();
    private readonly _pointer = new THREE.Vector2();
    private readonly _keyboardTarget = new THREE.Vector2();
    private readonly _keyboardFiltered = new THREE.Vector2();
    private readonly _sourceTarget = new THREE.Vector2();
    private readonly _sourceBlendFrom = new THREE.Vector2();
    private readonly _desktopAxes = new THREE.Vector2();
    private _source: CornFlightInputSource;
    private _sourceBlendElapsed = 1;
    private _pointerAwaitingFirstSample: boolean;
    private _desktopEnabled = true;
    private _blocked = false;
    private _jumpRequested = false;
    private _orbitToggleRequested = false;
    private _aimHeld = false;
    private _aimLatched = false;
    private _spaceHeld = false;
    private _shiftHeld = false;
    private _lastSpaceTapAt = -Infinity;
    private _lastPrimaryPressId = 0;
    private _lastSecondaryPressId = 0;

    constructor(
        private readonly _root: HTMLElement,
        private readonly _config: CornFlightConfig,
        router: AppInputRouter,
    ) {
        this._source = _config.input.source;
        this._pointerAwaitingFirstSample = this._source === "mouse";
        this._desktopSource = router.registerSource("corn-flight-desktop", {
            priority: 10,
            releaseGraceMs: 90,
        });
        _root.addEventListener("pointermove", this._onPointerMove, { passive: true });
        window.addEventListener("keydown", this._onKeyDown, { capture: true });
        window.addEventListener("keyup", this._onKeyUp, { capture: true });
        window.addEventListener("blur", this._reset);
    }

    /** Обновляет desktop-source до единственного router.sample() игрового кадра. */
    prepare(delta: number) {
        const keyboardX = (this._has("KeyD", "ArrowRight") ? 1 : 0)
            - (this._has("KeyA", "ArrowLeft") ? 1 : 0);
        const keyboardY = (this._has("KeyW", "ArrowUp") ? 1 : 0)
            - (this._has("KeyS", "ArrowDown") ? 1 : 0);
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
            const previousSource = this._source;
            this._sourceBlendFrom.copy(this._desktopAxes);
            this._sourceBlendElapsed = 0;
            this._source = this._config.input.source;
            this._pointerAwaitingFirstSample = this._source === "mouse";
            if (
                (previousSource === "keyboard" || previousSource === "mouse")
                && (this._source === "touch" || this._source === "disabled")
            ) {
                this._clearHeldDesktopInput();
            }
        }

        const sourceEnabled = this._desktopEnabled
            && !this._blocked
            && (this._source === "keyboard" || this._source === "mouse");
        this._desktopSource.setActive(sourceEnabled);
        if (!sourceEnabled) {
            this._desktopAxes.set(0, 0);
            return;
        }

        const target = this._sourceTarget;
        if (this._source === "keyboard") target.copy(this._keyboardFiltered);
        else target.copy(this._pointer).multiplyScalar(this._config.input.pointerSensitivity);
        if (this._sourceBlendElapsed < 0.32) {
            this._sourceBlendElapsed += delta;
            const blend = THREE.MathUtils.smootherstep(this._sourceBlendElapsed, 0, 0.32);
            this._desktopAxes.copy(this._sourceBlendFrom).lerp(target, blend);
        } else {
            this._desktopAxes.copy(target);
        }
        this._desktopAxes.x = THREE.MathUtils.clamp(this._desktopAxes.x, -1, 1);
        this._desktopAxes.y = THREE.MathUtils.clamp(this._desktopAxes.y, -1, 1);
        this._desktopSource.setMove(this._desktopAxes.x, this._desktopAxes.y);
    }

    /** Применяет стабильный snapshot после единственного router.sample(). */
    applySnapshot(snapshot: Readonly<AppInputSnapshot>, consumeTouchActions = true) {
        if (this._blocked) this.axes.set(0, 0);
        else this.axes.set(snapshot.moveX, snapshot.moveZ);
        if (consumeTouchActions) this._consumeTouchActions(snapshot);
        return this.axes;
    }

    setDesktopEnabled(enabled: boolean) {
        const next = enabled === true;
        if (this._desktopEnabled === next) return;
        this._desktopEnabled = next;
        if (!next) {
            this._clearHeldDesktopInput();
            this._desktopSource.setActive(false);
        }
    }

    setBlocked(blocked: boolean) {
        if (this._blocked === blocked) return;
        this._blocked = blocked;
        if (blocked) {
            this._clearHeldDesktopInput();
            this._desktopSource.setActive(false);
        }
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
        if (
            this._blocked
            || this._config.flightMode !== "chase"
            || this._source === "touch"
            || this._source === "disabled"
        ) return 0;
        return (this._spaceHeld ? 1 : 0) - (this._shiftHeld ? 1 : 0);
    }

    dispose() {
        this._root.removeEventListener("pointermove", this._onPointerMove);
        window.removeEventListener("keydown", this._onKeyDown, { capture: true });
        window.removeEventListener("keyup", this._onKeyUp, { capture: true });
        window.removeEventListener("blur", this._reset);
        this._reset();
        this._desktopSource.dispose();
    }

    private _consumeTouchActions(snapshot: Readonly<AppInputSnapshot>) {
        const primaryPressId = snapshot.getAction(CORN_FLIGHT_ACTION_PRIMARY).pressId;
        if (primaryPressId !== this._lastPrimaryPressId) {
            if (primaryPressId > this._lastPrimaryPressId) this.requestJump();
            this._lastPrimaryPressId = primaryPressId;
        }

        const secondaryPressId = snapshot.getAction(CORN_FLIGHT_ACTION_SECONDARY).pressId;
        if (secondaryPressId !== this._lastSecondaryPressId) {
            if (secondaryPressId > this._lastSecondaryPressId) {
                if (this._config.flightMode === "chase") this.requestAimToggle();
                else this.requestOrbitToggle();
            }
            this._lastSecondaryPressId = secondaryPressId;
        }
    }

    private _isUiTarget(target: EventTarget | null) {
        const element = target instanceof HTMLElement ? target : null;
        return Boolean(element?.closest(
            ".tp-dfwv, .corn-flight-intro, .corn-flight-replay, .corn-flight-action, .soulmine-game-hud",
        ));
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
            this._sourceBlendFrom.copy(this._desktopAxes);
            this._sourceBlendElapsed = 0;
        }
    }

    private readonly _onPointerMove = (event: PointerEvent) => {
        if (event.pointerType === "touch" || this._source !== "mouse") return;
        if (this._isUiTarget(event.target)) return;
        this._setPointer(event.clientX, event.clientY);
    };

    private readonly _onKeyDown = (event: KeyboardEvent) => {
        const target = event.target as HTMLElement | null;
        if (target?.matches("input, textarea, select") || target?.isContentEditable) return;
        if (this._blocked || !this._desktopEnabled) return;
        if (this._source === "touch" || this._source === "disabled") return;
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
        if (ownsFlightKey) this._keys.add(event.code);
    };

    private readonly _onKeyUp = (event: KeyboardEvent) => {
        if (this._blocked || !this._desktopEnabled) return;
        if (this._source === "touch" || this._source === "disabled") return;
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

    private _clearHeldDesktopInput() {
        this._keys.clear();
        this.axes.set(0, 0);
        this._keyboardTarget.set(0, 0);
        this._keyboardFiltered.set(0, 0);
        this._desktopAxes.set(0, 0);
        this._desktopSource.reset();
        this._aimHeld = false;
        this._spaceHeld = false;
        this._shiftHeld = false;
        this._lastSpaceTapAt = -Infinity;
    }

    private readonly _reset = () => {
        this._clearHeldDesktopInput();
        this._pointer.set(0, 0);
        this._source = this._config.input.source;
        this._pointerAwaitingFirstSample = this._source === "mouse";
        this._jumpRequested = false;
        this._orbitToggleRequested = false;
        this._aimLatched = false;
    };
}
