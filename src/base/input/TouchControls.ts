import AppInputRouter, { AppInputSourceHandle } from "./AppInputRouter";
import GameHudRoot from "./GameHudRoot";
import inputExclusionRegistry from "./InputExclusionRegistry";
import visualViewportState, { VisualViewportSnapshot } from "./VisualViewportState";

import "./TouchControls.scss";

export type TouchControlsDisplayMode = "AUTO" | "ON" | "OFF";
export type TouchControlsHandedness = "LEFT" | "RIGHT";
export type TouchActionSlot = "PRIMARY" | "SECONDARY" | "TERTIARY" | "UTILITY";

export type TouchActionDescriptor = {
    id: string;
    slot: TouchActionSlot;
    /** English primary + Russian reminder задаёт project-adapter. */
    label: string;
    icon?: string;
    pressAction?: string;
    holdAction?: string;
    value?: number;
};

export type TouchActionVisualState = {
    visible?: boolean;
    enabled?: boolean;
    active?: boolean;
    progress?: number;
    label?: string;
    hint?: string;
};

export type TouchControlsOptions = {
    hud: GameHudRoot;
    router: AppInputRouter;
    actions: TouchActionDescriptor[];
    lookTarget?: HTMLElement | null;
    sourceId?: string;
    displayMode?: TouchControlsDisplayMode;
    handedness?: TouchControlsHandedness;
    autoViewportMaxWidth?: number;
    allowMouseSimulation?: boolean;
    joystickDeadzone?: number;
    lookSensitivity?: number;
    zoomSensitivity?: number;
    invertLookY?: boolean;
    scale?: number;
    opacity?: number;
    joystickLabel?: string;
    handednessToggleLabel?: string;
};

type NormalizedActionVisualState = {
    visible: boolean;
    enabled: boolean;
    active: boolean;
    progress: number;
    label: string;
    hint: string;
};

type TouchActionNode = {
    descriptor: TouchActionDescriptor;
    button: HTMLButtonElement;
    label: HTMLSpanElement;
    state: NormalizedActionVisualState;
};

type JoystickPointerOwner = {
    kind: "joystick";
    capture: HTMLElement;
};

type ActionPointerOwner = {
    kind: "action";
    actionId: string;
    capture: HTMLElement;
};

type LookPointerOwner = {
    kind: "look";
    capture: HTMLElement;
    lastX: number;
    lastY: number;
};

type TouchPointerOwner = JoystickPointerOwner | ActionPointerOwner | LookPointerOwner;

export const TOUCH_CONTROLS_HANDEDNESS_STORAGE_KEY = "soulmine.touch-controls.handedness.v1";

const ACTION_SLOTS: TouchActionSlot[] = ["PRIMARY", "SECONDARY", "TERTIARY", "UTILITY"];
let nextTouchControlsId = 1;

function validateActionDescriptors(descriptors: TouchActionDescriptor[]) {
    const ids = new Set<string>();
    const slots = new Set<TouchActionSlot>();
    descriptors.forEach((descriptor) => {
        if (!descriptor.id) throw new Error("Touch action id is required");
        if (!descriptor.label) throw new Error(`Touch action label is required: ${descriptor.id}`);
        if (!ACTION_SLOTS.includes(descriptor.slot)) {
            throw new Error(`Unknown touch action slot: ${descriptor.slot}`);
        }
        if (ids.has(descriptor.id)) throw new Error(`Duplicate touch action id: ${descriptor.id}`);
        if (slots.has(descriptor.slot)) throw new Error(`Duplicate touch action slot: ${descriptor.slot}`);
        ids.add(descriptor.id);
        slots.add(descriptor.slot);
    });
}

function clamp(value: number, min: number, max: number) {
    const safe = Number.isFinite(value) ? value : min;
    return Math.max(min, Math.min(max, safe));
}

function readStoredHandedness(): TouchControlsHandedness | null {
    try {
        const value = window.localStorage.getItem(TOUCH_CONTROLS_HANDEDNESS_STORAGE_KEY);
        return value === "LEFT" || value === "RIGHT" ? value : null;
    } catch (_) {
        return null;
    }
}

function saveStoredHandedness(value: TouchControlsHandedness) {
    try {
        window.localStorage.setItem(TOUCH_CONTROLS_HANDEDNESS_STORAGE_KEY, value);
    } catch (_) {
        // Storage может быть закрыт в private/embedded режиме; runtime продолжает работать.
    }
}

/**
 * Переиспользуемый touch HUD: joystick, четыре фиксированных action-slot,
 * свободный look pointer и pinch zoom. Физику и доступность действий задаёт
 * project-adapter через AppInputRouter и setActionState().
 */
export class TouchControls {
    readonly element: HTMLDivElement;
    readonly source: AppInputSourceHandle;

    private readonly _lookTarget: HTMLElement | null;
    private readonly _hudElement: HTMLElement;
    private readonly _actions = new Map<string, TouchActionNode>();
    private readonly _pointers = new Map<number, TouchPointerOwner>();
    private readonly _lookPointers = new Map<number, LookPointerOwner>();
    private readonly _joystick: HTMLDivElement;
    private readonly _joystickThumb: HTMLDivElement;
    private readonly _handednessButton: HTMLButtonElement;
    private readonly _releaseMount: () => void;
    private readonly _releaseViewport: () => void;
    private readonly _coarsePointerQuery: MediaQueryList | null;
    private readonly _autoViewportMaxWidth: number;
    private readonly _allowMouseSimulation: boolean;
    private readonly _joystickDeadzone: number;
    private readonly _lookSensitivity: number;
    private readonly _zoomSensitivity: number;
    private readonly _lookYSign: number;
    private _displayMode: TouchControlsDisplayMode;
    private _handedness: TouchControlsHandedness;
    private _visible: boolean | null = null;
    private _lookEnabled = true;
    private _joystickPointerId: number | null = null;
    private _joystickCenterX = 0;
    private _joystickCenterY = 0;
    private _joystickRadius = 1;
    private _pinchDistance = 0;
    private _lastViewport: Readonly<VisualViewportSnapshot>;
    private _disposed = false;

    constructor(options: TouchControlsOptions) {
        if (typeof document === "undefined") {
            throw new Error("TouchControls requires a DOM document");
        }

        this._lookTarget = options.lookTarget ?? null;
        this._hudElement = options.hud.element;
        this._displayMode = options.displayMode ?? "AUTO";
        this._handedness = readStoredHandedness() ?? options.handedness ?? "LEFT";
        this._autoViewportMaxWidth = Math.max(1, Number(options.autoViewportMaxWidth) || 1100);
        this._allowMouseSimulation = options.allowMouseSimulation !== false;
        this._joystickDeadzone = clamp(Number(options.joystickDeadzone ?? 0.12), 0, 0.95);
        this._lookSensitivity = Math.max(0, Number(options.lookSensitivity ?? 0.004));
        this._zoomSensitivity = Math.max(0, Number(options.zoomSensitivity ?? 1));
        this._lookYSign = options.invertLookY === true ? -1 : 1;
        this._lastViewport = visualViewportState.snapshot;
        this._coarsePointerQuery = typeof window.matchMedia === "function"
            ? window.matchMedia("(any-pointer: coarse)")
            : null;

        // Валидируем до регистрации source: ошибка схемы UI не должна оставлять
        // живой источник в общем router.
        validateActionDescriptors(options.actions);
        this.source = options.router.registerSource(
            options.sourceId ?? `touch-controls-${nextTouchControlsId++}`,
            { priority: 20, releaseGraceMs: 90 },
        );

        const root = document.createElement("div");
        root.className = "soulmine-touch-controls";
        root.dataset.handedness = this._handedness;
        root.setAttribute("aria-label", "Touch controls (Сенсорное управление)");
        root.style.setProperty("--touch-controls-scale", clamp(Number(options.scale ?? 1), 0.6, 1.6).toFixed(3));
        root.style.setProperty("--touch-controls-opacity", clamp(Number(options.opacity ?? 1), 0.2, 1).toFixed(3));

        const movement = document.createElement("div");
        movement.className = "soulmine-touch-controls__movement";

        const joystick = document.createElement("div");
        joystick.className = "soulmine-touch-controls__joystick";
        joystick.dataset.touchControl = "joystick";
        joystick.setAttribute("role", "group");
        joystick.setAttribute("aria-label", options.joystickLabel ?? "Move (Движение)");
        ["↑", "→", "↓", "←"].forEach((arrow, index) => {
            const mark = document.createElement("span");
            mark.className = `soulmine-touch-controls__arrow soulmine-touch-controls__arrow--${index}`;
            mark.textContent = arrow;
            mark.setAttribute("aria-hidden", "true");
            joystick.appendChild(mark);
        });
        const thumb = document.createElement("div");
        thumb.className = "soulmine-touch-controls__thumb";
        joystick.appendChild(thumb);

        const handednessButton = document.createElement("button");
        handednessButton.type = "button";
        handednessButton.className = "soulmine-touch-controls__handedness";
        handednessButton.textContent = "L/R";
        handednessButton.title = options.handednessToggleLabel ?? "Swap hand (Сменить руку)";
        handednessButton.setAttribute("aria-label", handednessButton.title);

        movement.append(joystick, handednessButton);

        const actionCluster = document.createElement("div");
        actionCluster.className = "soulmine-touch-controls__actions";
        actionCluster.setAttribute("aria-label", "Actions (Действия)");
        this._createActionNodes(options.actions, actionCluster);

        root.append(movement, actionCluster);
        this.element = root;
        this._joystick = joystick;
        this._joystickThumb = thumb;
        this._handednessButton = handednessButton;
        this._releaseMount = options.hud.mount("touch-controls", root);
        this._releaseViewport = visualViewportState.acquire({
            onChange: this._onViewportChange,
        });

        root.addEventListener("pointerdown", this._onControlPointerDown);
        root.addEventListener("pointermove", this._onControlPointerMove);
        root.addEventListener("pointerup", this._onControlPointerEnd);
        root.addEventListener("pointercancel", this._onControlPointerEnd);
        root.addEventListener("lostpointercapture", this._onControlPointerEnd);
        root.addEventListener("contextmenu", this._onContextMenu);
        handednessButton.addEventListener("click", this._onHandednessClick);

        if (this._lookTarget) {
            this._lookTarget.addEventListener("pointerdown", this._onLookPointerDown);
            this._lookTarget.addEventListener("pointermove", this._onLookPointerMove);
            this._lookTarget.addEventListener("pointerup", this._onLookPointerEnd);
            this._lookTarget.addEventListener("pointercancel", this._onLookPointerEnd);
            this._lookTarget.addEventListener("lostpointercapture", this._onLookPointerEnd);
        }
        window.addEventListener("blur", this._onNeutralize);
        window.addEventListener("pagehide", this._onNeutralize);
        document.addEventListener("visibilitychange", this._onVisibilityChange);
        this._coarsePointerQuery?.addEventListener?.("change", this._onMediaChange);

        this._syncHandedness(false);
        this._syncVisibility();
    }

    get displayMode() {
        return this._displayMode;
    }

    get handedness() {
        return this._handedness;
    }

    get visible() {
        return this._visible === true;
    }

    setDisplayMode(mode: TouchControlsDisplayMode) {
        if (!(["AUTO", "ON", "OFF"] as string[]).includes(mode)) return;
        if (this._displayMode === mode) return;
        this._displayMode = mode;
        this._syncVisibility();
    }

    setHandedness(handedness: TouchControlsHandedness, persist = true) {
        if (handedness !== "LEFT" && handedness !== "RIGHT") return;
        if (this._handedness === handedness) return;
        this._handedness = handedness;
        this._syncHandedness(persist);
    }

    setLookEnabled(enabled: boolean) {
        const next = enabled === true;
        if (this._lookEnabled === next) return;
        this._lookEnabled = next;
        if (!next) this._releaseLookPointers();
    }

    setActionState(id: string, patch: TouchActionVisualState) {
        const node = this._actions.get(id);
        if (!node) return false;

        const previous = node.state;
        const next: NormalizedActionVisualState = {
            visible: patch.visible ?? previous.visible,
            enabled: patch.enabled ?? previous.enabled,
            active: patch.active ?? previous.active,
            progress: patch.progress == null
                ? previous.progress
                : Math.round(clamp(Number(patch.progress), 0, 1) * 100) / 100,
            label: patch.label ?? previous.label,
            hint: patch.hint ?? previous.hint,
        };

        if ((!next.enabled && previous.enabled) || (!next.visible && previous.visible)) {
            this._releaseActionPointers(id);
        }
        if (next.visible !== previous.visible) node.button.hidden = !next.visible;
        if (next.enabled !== previous.enabled) {
            node.button.disabled = !next.enabled;
            node.button.setAttribute("aria-disabled", String(!next.enabled));
        }
        if (next.active !== previous.active) {
            node.button.classList.toggle("is-active", next.active);
            node.button.setAttribute("aria-pressed", String(next.active));
        }
        if (next.progress !== previous.progress) {
            node.button.style.setProperty("--touch-action-progress", `${Math.round(next.progress * 100)}%`);
        }
        if (next.label !== previous.label) node.label.textContent = next.label;
        if (next.hint !== previous.hint || next.label !== previous.label) {
            const accessibleLabel = next.hint || next.label;
            node.button.title = accessibleLabel;
            node.button.setAttribute("aria-label", accessibleLabel);
        }

        node.state = next;
        return true;
    }

    setActionStates(states: Record<string, TouchActionVisualState>) {
        Object.keys(states).forEach((id) => this.setActionState(id, states[id]));
    }

    neutralize() {
        const ids = Array.from(this._pointers.keys());
        ids.forEach((id) => this._releasePointer(id, true));
        this._pointers.clear();
        this._lookPointers.clear();
        this._joystickPointerId = null;
        this._pinchDistance = 0;
        this._setJoystickVisual(0, 0);
        this.source.reset();
    }

    dispose() {
        if (this._disposed) return;
        this._disposed = true;
        this.neutralize();

        this.element.removeEventListener("pointerdown", this._onControlPointerDown);
        this.element.removeEventListener("pointermove", this._onControlPointerMove);
        this.element.removeEventListener("pointerup", this._onControlPointerEnd);
        this.element.removeEventListener("pointercancel", this._onControlPointerEnd);
        this.element.removeEventListener("lostpointercapture", this._onControlPointerEnd);
        this.element.removeEventListener("contextmenu", this._onContextMenu);
        this._handednessButton.removeEventListener("click", this._onHandednessClick);
        if (this._lookTarget) {
            this._lookTarget.removeEventListener("pointerdown", this._onLookPointerDown);
            this._lookTarget.removeEventListener("pointermove", this._onLookPointerMove);
            this._lookTarget.removeEventListener("pointerup", this._onLookPointerEnd);
            this._lookTarget.removeEventListener("pointercancel", this._onLookPointerEnd);
            this._lookTarget.removeEventListener("lostpointercapture", this._onLookPointerEnd);
        }
        window.removeEventListener("blur", this._onNeutralize);
        window.removeEventListener("pagehide", this._onNeutralize);
        document.removeEventListener("visibilitychange", this._onVisibilityChange);
        this._coarsePointerQuery?.removeEventListener?.("change", this._onMediaChange);
        this._releaseViewport();
        this._releaseMount();
        this._hudElement.classList.remove("is-touch-controls-visible");
        this.source.dispose();
    }

    private _createActionNodes(descriptors: TouchActionDescriptor[], parent: HTMLElement) {
        descriptors.forEach((descriptor) => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "soulmine-touch-controls__action";
            button.dataset.touchActionId = descriptor.id;
            button.dataset.slot = descriptor.slot;
            button.title = descriptor.label;
            button.setAttribute("aria-label", descriptor.label);
            button.setAttribute("aria-pressed", "false");
            button.style.setProperty("--touch-action-progress", "0%");

            if (descriptor.icon) {
                const icon = document.createElement("span");
                icon.className = "soulmine-touch-controls__action-icon";
                icon.textContent = descriptor.icon;
                icon.setAttribute("aria-hidden", "true");
                button.appendChild(icon);
            }
            const label = document.createElement("span");
            label.className = "soulmine-touch-controls__action-label";
            label.textContent = descriptor.label;
            button.appendChild(label);
            parent.appendChild(button);

            this._actions.set(descriptor.id, {
                descriptor,
                button,
                label,
                state: {
                    visible: true,
                    enabled: true,
                    active: false,
                    progress: 0,
                    label: descriptor.label,
                    hint: descriptor.label,
                },
            });
        });
    }

    private readonly _onViewportChange = (snapshot: Readonly<VisualViewportSnapshot>) => {
        this._lastViewport = snapshot;
        this._syncVisibility();
    };

    private readonly _onMediaChange = () => {
        this._syncVisibility();
    };

    private readonly _onHandednessClick = (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
        this.setHandedness(this._handedness === "LEFT" ? "RIGHT" : "LEFT");
    };

    private readonly _onContextMenu = (event: Event) => {
        event.preventDefault();
        event.stopPropagation();
    };

    private readonly _onNeutralize = () => {
        this.neutralize();
    };

    private readonly _onVisibilityChange = () => {
        if (document.hidden) this.neutralize();
    };

    private _syncHandedness(persist: boolean) {
        this.element.dataset.handedness = this._handedness;
        this._handednessButton.dataset.handedness = this._handedness;
        this._handednessButton.textContent = this._handedness === "LEFT" ? "L→R" : "R→L";
        if (persist) saveStoredHandedness(this._handedness);
    }

    private _syncVisibility() {
        const autoVisible = this._detectTouchLayout();
        const visible = this._displayMode === "ON"
            || (this._displayMode === "AUTO" && autoVisible);
        if (visible === this._visible) return;

        this._visible = visible;
        this._hudElement.classList.toggle("is-touch-controls-visible", visible);
        if (!visible) this.neutralize();
        this.source.setActive(visible);
        this.element.hidden = !visible;
        this.element.setAttribute("aria-hidden", String(!visible));
    }

    private _detectTouchLayout() {
        const maxTouchPoints = typeof navigator !== "undefined"
            ? Math.max(0, Number(navigator.maxTouchPoints) || 0)
            : 0;
        const coarsePointer = this._coarsePointerQuery?.matches === true;
        return maxTouchPoints > 0
            || coarsePointer
            || this._lastViewport.width <= this._autoViewportMaxWidth;
    }

    private _acceptPointer(event: PointerEvent) {
        if (!this._visible) return false;
        if (event.pointerType === "mouse") {
            return this._allowMouseSimulation && event.button === 0;
        }
        return event.pointerType === "touch" || event.pointerType === "pen";
    }

    private readonly _onControlPointerDown = (event: PointerEvent) => {
        if (!this._acceptPointer(event)) return;
        // Любой pointer реального control принадлежит HUD, даже если action
        // временно disabled. Иначе legacy window-listener может украсть tap.
        event.preventDefault();
        event.stopPropagation();
        if (this._pointers.has(event.pointerId)) return;
        const target = event.target instanceof Element ? event.target : null;
        const actionButton = target?.closest<HTMLButtonElement>("[data-touch-action-id]") ?? null;
        if (actionButton) {
            const actionId = actionButton.dataset.touchActionId ?? "";
            const action = this._actions.get(actionId);
            if (!action || !action.state.visible || !action.state.enabled) return;
            this._claimActionPointer(event, action, actionButton);
            return;
        }

        const joystick = target?.closest<HTMLElement>("[data-touch-control='joystick']") ?? null;
        if (joystick && this._joystickPointerId === null) {
            this._claimJoystickPointer(event, joystick);
        }
    };

    private readonly _onControlPointerMove = (event: PointerEvent) => {
        event.preventDefault();
        event.stopPropagation();
        const owner = this._pointers.get(event.pointerId);
        if (!owner || owner.kind !== "joystick") return;
        this._updateJoystick(event.clientX, event.clientY);
    };

    private readonly _onControlPointerEnd = (event: PointerEvent) => {
        event.preventDefault();
        event.stopPropagation();
        const owner = this._pointers.get(event.pointerId);
        if (!owner || owner.kind === "look") return;
        this._releasePointer(event.pointerId, event.type !== "lostpointercapture");
    };

    private _claimJoystickPointer(event: PointerEvent, joystick: HTMLElement) {
        const rect = joystick.getBoundingClientRect();
        this._joystickCenterX = rect.left + rect.width * 0.5;
        this._joystickCenterY = rect.top + rect.height * 0.5;
        this._joystickRadius = Math.max(1, Math.min(rect.width, rect.height) * 0.5);
        this._joystickPointerId = event.pointerId;
        this._pointers.set(event.pointerId, { kind: "joystick", capture: joystick });
        joystick.classList.add("is-pressed");
        joystick.setPointerCapture?.(event.pointerId);
        this._updateJoystick(event.clientX, event.clientY);
        event.preventDefault();
        event.stopPropagation();
    }

    private _claimActionPointer(
        event: PointerEvent,
        action: TouchActionNode,
        button: HTMLButtonElement,
    ) {
        this._pointers.set(event.pointerId, {
            kind: "action",
            actionId: action.descriptor.id,
            capture: button,
        });
        button.classList.add("is-pressed");
        button.setPointerCapture?.(event.pointerId);

        const value = clamp(Number(action.descriptor.value ?? 1), 0, 1);
        if (action.descriptor.pressAction) {
            this.source.pulseAction(action.descriptor.pressAction, value);
        }
        if (action.descriptor.holdAction) {
            this.source.setActionHeld(action.descriptor.holdAction, true, value);
        }
        event.preventDefault();
        event.stopPropagation();
    }

    private _updateJoystick(clientX: number, clientY: number) {
        let x = (clientX - this._joystickCenterX) / this._joystickRadius;
        let y = (clientY - this._joystickCenterY) / this._joystickRadius;
        const length = Math.hypot(x, y);
        if (length > 1) {
            x /= length;
            y /= length;
        }

        const clampedLength = Math.min(1, length);
        if (clampedLength <= this._joystickDeadzone) {
            this.source.setMove(0, 0);
            this._setJoystickVisual(0, 0);
            return;
        }

        const magnitude = (clampedLength - this._joystickDeadzone) / (1 - this._joystickDeadzone);
        const directionLength = Math.max(0.0001, Math.hypot(x, y));
        const moveX = (x / directionLength) * magnitude;
        const moveZ = (-y / directionLength) * magnitude;
        this.source.setMove(moveX, moveZ);
        this._setJoystickVisual(x, y);
    }

    private _setJoystickVisual(x: number, y: number) {
        const visualRadius = this._joystickRadius > 1 ? this._joystickRadius * 0.43 : 0;
        this._joystickThumb.style.setProperty("--touch-stick-x", `${(x * visualRadius).toFixed(2)}px`);
        this._joystickThumb.style.setProperty("--touch-stick-y", `${(y * visualRadius).toFixed(2)}px`);
    }

    private readonly _onLookPointerDown = (event: PointerEvent) => {
        if (!this._lookEnabled || !this._acceptPointer(event)) return;
        if (inputExclusionRegistry.containsEvent(event)) return;
        if (this._pointers.has(event.pointerId) || this._lookPointers.size >= 2) return;
        if (!this._lookTarget) return;

        const owner: LookPointerOwner = {
            kind: "look",
            capture: this._lookTarget,
            lastX: event.clientX,
            lastY: event.clientY,
        };
        this._pointers.set(event.pointerId, owner);
        this._lookPointers.set(event.pointerId, owner);
        this._lookTarget.setPointerCapture?.(event.pointerId);
        this._syncPinchDistance();
        event.preventDefault();
    };

    private readonly _onLookPointerMove = (event: PointerEvent) => {
        const owner = this._pointers.get(event.pointerId);
        if (!owner || owner.kind !== "look") return;
        const dx = event.clientX - owner.lastX;
        const dy = event.clientY - owner.lastY;
        owner.lastX = event.clientX;
        owner.lastY = event.clientY;

        if (this._lookPointers.size >= 2) {
            const nextDistance = this._getLookPointerDistance();
            if (this._pinchDistance > 1 && nextDistance > 1) {
                const zoomDelta = -Math.log(nextDistance / this._pinchDistance) * this._zoomSensitivity;
                this.source.addZoomDelta(zoomDelta);
            }
            this._pinchDistance = nextDistance;
        } else {
            this.source.addLookDelta(
                dx * this._lookSensitivity,
                dy * this._lookSensitivity * this._lookYSign,
            );
        }
        event.preventDefault();
    };

    private readonly _onLookPointerEnd = (event: PointerEvent) => {
        const owner = this._pointers.get(event.pointerId);
        if (!owner || owner.kind !== "look") return;
        this._releasePointer(event.pointerId, event.type !== "lostpointercapture");
        event.preventDefault();
    };

    private _releasePointer(pointerId: number, releaseCapture: boolean) {
        const owner = this._pointers.get(pointerId);
        if (!owner) return;
        this._pointers.delete(pointerId);

        if (owner.kind === "joystick") {
            this._joystickPointerId = null;
            this.source.setMove(0, 0);
            this._setJoystickVisual(0, 0);
            this._joystick.classList.remove("is-pressed");
        } else if (owner.kind === "action") {
            const action = this._actions.get(owner.actionId);
            action?.button.classList.remove("is-pressed");
            if (action?.descriptor.holdAction && !this._hasOtherActionPointer(owner.actionId)) {
                this.source.setActionHeld(action.descriptor.holdAction, false, 0);
            }
        } else {
            this._lookPointers.delete(pointerId);
            this._syncPinchDistance();
        }

        if (
            releaseCapture
            && owner.capture.hasPointerCapture?.(pointerId)
        ) {
            owner.capture.releasePointerCapture?.(pointerId);
        }
    }

    private _hasOtherActionPointer(actionId: string) {
        for (const owner of this._pointers.values()) {
            if (owner.kind === "action" && owner.actionId === actionId) return true;
        }
        return false;
    }

    private _releaseActionPointers(actionId: string) {
        const ids: number[] = [];
        this._pointers.forEach((owner, pointerId) => {
            if (owner.kind === "action" && owner.actionId === actionId) ids.push(pointerId);
        });
        ids.forEach((id) => this._releasePointer(id, true));
    }

    private _releaseLookPointers() {
        const ids = Array.from(this._lookPointers.keys());
        ids.forEach((id) => this._releasePointer(id, true));
    }

    private _syncPinchDistance() {
        this._pinchDistance = this._lookPointers.size >= 2
            ? this._getLookPointerDistance()
            : 0;
    }

    private _getLookPointerDistance() {
        let first: LookPointerOwner | null = null;
        let second: LookPointerOwner | null = null;
        for (const pointer of this._lookPointers.values()) {
            if (!first) first = pointer;
            else {
                second = pointer;
                break;
            }
        }
        if (!first || !second) return 0;
        return Math.hypot(second.lastX - first.lastX, second.lastY - first.lastY);
    }
}

export default TouchControls;
