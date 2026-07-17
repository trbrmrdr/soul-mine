import type AppInputRouter from "../../../../base/input/AppInputRouter";
import type { AppInputSourceHandle } from "../../../../base/input/AppInputRouter";
import inputExclusionRegistry from "../../../../base/input/InputExclusionRegistry";

export const WORLD_FLOW_ACTION_AIM = "world-flow-aim";
export const WORLD_FLOW_ACTION_CYCLE_TARGET = "world-flow-cycle-target";
export const WORLD_FLOW_ACTION_RESET = "world-flow-reset";
export const WORLD_FLOW_ACTION_TOGGLE_SESSION = "world-flow-toggle-session";

const LEFT_KEYS = new Set(["KeyA", "ArrowLeft"]);
const RIGHT_KEYS = new Set(["KeyD", "ArrowRight"]);
const UP_KEYS = new Set(["KeyW", "ArrowUp", "Space"]);
const DOWN_KEYS = new Set(["KeyS", "ArrowDown", "ControlLeft", "ControlRight"]);

function isTypingTarget(target: EventTarget | null) {
    const element = target instanceof HTMLElement ? target : null;
    if (!element) return false;
    return element.isContentEditable
        || element instanceof HTMLTextAreaElement
        || element instanceof HTMLSelectElement
        || (element instanceof HTMLInputElement && !["button", "checkbox", "range"].includes(element.type));
}

/** Desktop-source: только собирает события и публикует intent в общий router. */
export class WorldFlowMovementInput {
    private readonly _source: AppInputSourceHandle;
    private readonly _sessionSource: AppInputSourceHandle;
    private readonly _keys = new Set<string>();
    private _enabled = true;
    private _disposed = false;

    private readonly _onKeyDown = (event: KeyboardEvent) => {
        if (isTypingTarget(event.target) || inputExclusionRegistry.containsEvent(event)) return;
        if (event.code === "KeyP") {
            if (!event.repeat) this._sessionSource.pulseAction(WORLD_FLOW_ACTION_TOGGLE_SESSION);
            event.preventDefault();
            return;
        }
        if (!this._enabled) return;
        if (event.code === "KeyQ") {
            if (!event.repeat) this._source.setActionHeld(WORLD_FLOW_ACTION_AIM, true);
            event.preventDefault();
            return;
        }
        if (event.code === "Tab") {
            if (!event.repeat) this._source.pulseAction(WORLD_FLOW_ACTION_CYCLE_TARGET);
            event.preventDefault();
            return;
        }
        if (event.code === "KeyR") {
            if (!event.repeat) this._source.pulseAction(WORLD_FLOW_ACTION_RESET);
            event.preventDefault();
            return;
        }
        if (!LEFT_KEYS.has(event.code)
            && !RIGHT_KEYS.has(event.code)
            && !UP_KEYS.has(event.code)
            && !DOWN_KEYS.has(event.code)) return;
        this._keys.add(event.code);
        this._publishMove();
        event.preventDefault();
    };

    private readonly _onKeyUp = (event: KeyboardEvent) => {
        if (event.code === "KeyQ") {
            this._source.setActionHeld(WORLD_FLOW_ACTION_AIM, false);
            return;
        }
        if (!this._keys.delete(event.code)) return;
        this._publishMove();
    };

    private readonly _reset = () => {
        this._keys.clear();
        this._source.reset();
    };

    constructor(router: AppInputRouter) {
        this._source = router.registerSource("world-flow-movement-desktop", {
            priority: 20,
            releaseGraceMs: 80,
        });
        // Session switching stays available while gameplay input is paused in
        // the editor. It still travels through the shared router and therefore
        // respects one-sample-per-frame ownership.
        this._sessionSource = router.registerSource("world-flow-session-desktop", {
            priority: 25,
            releaseGraceMs: 0,
        });
        window.addEventListener("keydown", this._onKeyDown);
        window.addEventListener("keyup", this._onKeyUp);
        window.addEventListener("blur", this._reset);
        window.addEventListener("pagehide", this._reset);
        document.addEventListener("visibilitychange", this._onVisibilityChange);
    }

    setEnabled(enabled: boolean) {
        const next = enabled === true;
        if (this._enabled === next) return;
        this._enabled = next;
        this._source.setActive(next);
        if (!next) this._reset();
    }

    dispose() {
        if (this._disposed) return;
        this._disposed = true;
        window.removeEventListener("keydown", this._onKeyDown);
        window.removeEventListener("keyup", this._onKeyUp);
        window.removeEventListener("blur", this._reset);
        window.removeEventListener("pagehide", this._reset);
        document.removeEventListener("visibilitychange", this._onVisibilityChange);
        this._source.dispose();
        this._sessionSource.dispose();
        this._keys.clear();
    }

    private readonly _onVisibilityChange = () => {
        if (document.visibilityState !== "visible") this._reset();
    };

    private _publishMove() {
        const x = Number(this._hasAny(RIGHT_KEYS)) - Number(this._hasAny(LEFT_KEYS));
        const z = Number(this._hasAny(UP_KEYS)) - Number(this._hasAny(DOWN_KEYS));
        const length = Math.hypot(x, z);
        this._source.setMove(length > 1 ? x / length : x, length > 1 ? z / length : z);
    }

    private _hasAny(codes: ReadonlySet<string>) {
        for (const code of codes) if (this._keys.has(code)) return true;
        return false;
    }
}
