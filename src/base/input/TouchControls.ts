import AppInputRouter, { AppInputSourceHandle } from "./AppInputRouter";
import GameHudRoot, { type GameHudTouchObstacleRect } from "./GameHudRoot";
import inputExclusionRegistry from "./InputExclusionRegistry";
import TouchControlsSettings, {
    type TouchControlMode,
    type TouchControlsConfig,
} from "./TouchControlsConfig";
import visualViewportState, { VisualViewportSnapshot } from "./VisualViewportState";

import "./TouchControls.scss";

export type TouchControlsDisplayMode = "AUTO" | "ON" | "OFF";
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
    /** Gameplay surface. Роль первого pointer задаёт TouchControlsConfig.mode. */
    interactionTarget: HTMLElement;
    actions: TouchActionDescriptor[];
    settings?: TouchControlsSettings | null;
    sourceId?: string;
    displayMode?: TouchControlsDisplayMode;
    autoViewportMaxWidth?: number;
    allowMouseSimulation?: boolean;
    joystickDeadzone?: number;
    cameraYawRate?: number;
    cameraPitchRate?: number;
    invertLookY?: boolean;
    opacity?: number;
    movementJoystickLabel?: string;
    cameraJoystickLabel?: string;
    onVisibilityChange?: (visible: boolean) => void;
    onCameraStickActiveChange?: (active: boolean) => void;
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

type StickKind = "movement" | "camera";

type TouchStickNode = {
    kind: StickKind;
    element: HTMLDivElement;
    thumb: HTMLDivElement;
};

type StickPointerOwner =
    | { kind: "movement"; capture: HTMLElement }
    | { kind: "camera"; capture: HTMLElement };

type ActionPointerOwner = {
    kind: "action";
    actionId: string;
    capture: HTMLElement;
    engaged: boolean;
};

type CompositionPointerOwner = {
    kind: "composition";
    capture: HTMLElement;
    lastX: number;
    lastY: number;
};

type TouchPointerOwner = StickPointerOwner | ActionPointerOwner | CompositionPointerOwner;

type SurfaceTapCandidate = {
    x: number;
    y: number;
    startedAt: number;
    moved: boolean;
};

const ACTION_SLOTS: TouchActionSlot[] = ["PRIMARY", "SECONDARY", "TERTIARY", "UTILITY"];
const ACTION_CLUSTER_WIDTH_K = 2.35;
const ACTION_CLUSTER_HEIGHT_K = 2.25;
const LAYOUT_MARGIN = 12;
const LAYOUT_STEP = 20;
const COMPOSITION_DOUBLE_TAP_MS = 340;
const COMPOSITION_TAP_SLOP_PX = 42;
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

function rectOverlapArea(
    left: number,
    top: number,
    right: number,
    bottom: number,
    obstacle: GameHudTouchObstacleRect,
) {
    const width = Math.max(0, Math.min(right, obstacle.right) - Math.max(left, obstacle.left));
    const height = Math.max(0, Math.min(bottom, obstacle.bottom) - Math.max(top, obstacle.top));
    return width * height;
}

/**
 * Переиспользуемый touch-controller. Режим выбирает роль первого свободного
 * pointer, второй получает оставшуюся роль. Action-кнопки и переключатель режима
 * являются постоянной частью HUD и не зависят от активной touch-сессии.
 */
export class TouchControls {
    readonly element: HTMLDivElement;
    readonly source: AppInputSourceHandle;

    private readonly _hud: GameHudRoot;
    private readonly _hudElement: HTMLElement;
    private readonly _interactionTarget: HTMLElement;
    private readonly _settings: TouchControlsSettings | null;
    private readonly _actions = new Map<string, TouchActionNode>();
    private readonly _pointers = new Map<number, TouchPointerOwner>();
    private readonly _surfaceTapCandidates = new Map<number, SurfaceTapCandidate>();
    private readonly _movementStick: TouchStickNode;
    private readonly _cameraStick: TouchStickNode;
    private readonly _actionCluster: HTMLDivElement;
    private readonly _modeToggle: HTMLButtonElement;
    private readonly _modeToggleIcon: HTMLSpanElement;
    private readonly _modeToggleLabel: HTMLSpanElement;
    private readonly _releaseMount: () => void;
    private readonly _releaseViewport: () => void;
    private readonly _releaseSettings: () => void;
    private readonly _coarsePointerQuery: MediaQueryList | null;
    private readonly _autoViewportMaxWidth: number;
    private readonly _allowMouseSimulation: boolean;
    private readonly _joystickDeadzone: number;
    private readonly _cameraYawRate: number;
    private readonly _cameraPitchRate: number;
    private readonly _lookYSign: number;
    private readonly _onVisibilityChange: ((visible: boolean) => void) | null;
    private readonly _onCameraStickActiveChange: ((active: boolean) => void) | null;
    private _displayMode: TouchControlsDisplayMode;
    private _controlMode: TouchControlMode = "FLIGHT";
    private _inputEnabled = true;
    private _visible: boolean | null = null;
    private _lookEnabled = true;
    private _movementPointerId: number | null = null;
    private _cameraPointerId: number | null = null;
    private _movementCenterX = 0;
    private _movementCenterY = 0;
    private _movementLastX = 0;
    private _movementLastY = 0;
    private _cameraCenterX = 0;
    private _cameraCenterY = 0;
    private _cameraLastX = 0;
    private _cameraLastY = 0;
    private _cameraAxisX = 0;
    private _cameraAxisY = 0;
    private _joystickRadius = 56;
    private _actionButtonSize = 64;
    private _actionsVisible = false;
    private _lastViewport: Readonly<VisualViewportSnapshot>;
    private _neutralizing = false;
    private _disposed = false;
    private _lastSurfaceTapAt = -Infinity;
    private _lastSurfaceTapX = 0;
    private _lastSurfaceTapY = 0;

    constructor(options: TouchControlsOptions) {
        if (typeof document === "undefined") {
            throw new Error("TouchControls requires a DOM document");
        }
        if (!options.interactionTarget) {
            throw new Error("TouchControls interactionTarget is required");
        }

        this._hud = options.hud;
        this._hudElement = options.hud.element;
        this._interactionTarget = options.interactionTarget;
        this._settings = options.settings ?? null;
        this._displayMode = options.displayMode ?? "AUTO";
        this._autoViewportMaxWidth = Math.max(1, Number(options.autoViewportMaxWidth) || 1100);
        this._allowMouseSimulation = options.allowMouseSimulation !== false;
        this._joystickDeadzone = clamp(Number(options.joystickDeadzone ?? 0.12), 0, 0.95);
        this._cameraYawRate = Math.max(0, Number(options.cameraYawRate ?? 2.2));
        this._cameraPitchRate = Math.max(0, Number(options.cameraPitchRate ?? 1.65));
        this._lookYSign = options.invertLookY === true ? -1 : 1;
        this._onVisibilityChange = options.onVisibilityChange ?? null;
        this._onCameraStickActiveChange = options.onCameraStickActiveChange ?? null;
        this._lastViewport = visualViewportState.snapshot;
        this._coarsePointerQuery = typeof window.matchMedia === "function"
            ? window.matchMedia("(any-pointer: coarse)")
            : null;

        validateActionDescriptors(options.actions);
        this.source = options.router.registerSource(
            options.sourceId ?? `touch-controls-${nextTouchControlsId++}`,
            { priority: 20, releaseGraceMs: 90 },
        );

        const root = document.createElement("div");
        root.className = "soulmine-touch-controls";
        root.dataset.state = "READY";
        root.setAttribute("aria-label", "Touch controls (Сенсорное управление)");
        root.style.setProperty("--touch-controls-opacity", clamp(Number(options.opacity ?? 1), 0.2, 1).toFixed(3));

        this._movementStick = this._createStick(
            "movement",
            options.movementJoystickLabel ?? "Move (Движение)",
        );
        this._cameraStick = this._createStick(
            "camera",
            options.cameraJoystickLabel ?? "Camera (Камера)",
        );

        const actionCluster = document.createElement("div");
        actionCluster.className = "soulmine-touch-controls__actions";
        actionCluster.dataset.side = "RIGHT";
        actionCluster.setAttribute("aria-label", "Actions (Действия)");
        actionCluster.setAttribute("aria-hidden", "true");
        this._createActionNodes(options.actions, actionCluster);

        const modeToggle = document.createElement("button");
        modeToggle.type = "button";
        modeToggle.className = "soulmine-touch-controls__mode-toggle";
        modeToggle.dataset.touchModeToggle = "true";
        const modeToggleIcon = document.createElement("span");
        modeToggleIcon.className = "soulmine-touch-controls__mode-icon";
        modeToggleIcon.setAttribute("aria-hidden", "true");
        const modeToggleLabel = document.createElement("span");
        modeToggleLabel.className = "soulmine-touch-controls__mode-label";
        modeToggle.append(modeToggleIcon, modeToggleLabel);

        root.append(
            this._movementStick.element,
            this._cameraStick.element,
            actionCluster,
            modeToggle,
        );
        this.element = root;
        this._actionCluster = actionCluster;
        this._modeToggle = modeToggle;
        this._modeToggleIcon = modeToggleIcon;
        this._modeToggleLabel = modeToggleLabel;
        this._releaseMount = options.hud.mount("touch-controls", root);
        this._releaseViewport = visualViewportState.acquire({ onChange: this._onViewportChange });
        this._releaseSettings = this._settings?.subscribe(this._applyLayoutConfig) ?? (() => undefined);

        root.addEventListener("pointerdown", this._onControlPointerDown);
        root.addEventListener("pointermove", this._onControlPointerMove);
        root.addEventListener("pointerup", this._onControlPointerEnd);
        root.addEventListener("pointercancel", this._onControlPointerEnd);
        root.addEventListener("lostpointercapture", this._onControlPointerEnd);
        root.addEventListener("contextmenu", this._onContextMenu);
        modeToggle.addEventListener("click", this._onModeToggleClick);
        this._interactionTarget.addEventListener("pointerdown", this._onSurfacePointerDown);
        this._interactionTarget.addEventListener("pointermove", this._onSurfacePointerMove);
        this._interactionTarget.addEventListener("pointerup", this._onSurfacePointerEnd);
        this._interactionTarget.addEventListener("pointercancel", this._onSurfacePointerEnd);
        this._interactionTarget.addEventListener("lostpointercapture", this._onSurfacePointerEnd);
        window.addEventListener("blur", this._onNeutralize);
        window.addEventListener("pagehide", this._onNeutralize);
        document.addEventListener("visibilitychange", this._onVisibilityChangeEvent);
        this._coarsePointerQuery?.addEventListener?.("change", this._onMediaChange);

        this._syncVisibility();
    }

    get displayMode() {
        return this._displayMode;
    }

    get visible() {
        return this._visible === true;
    }

    get controlMode() {
        return this._controlMode;
    }

    setDisplayMode(mode: TouchControlsDisplayMode) {
        if (!( ["AUTO", "ON", "OFF"] as string[]).includes(mode)) return;
        if (this._displayMode === mode) return;
        this._displayMode = mode;
        this._syncVisibility();
    }

    setControlMode(mode: TouchControlMode, persist = false) {
        const next = mode === "CAMERA" ? "CAMERA" : "FLIGHT";
        if (this._settings) {
            this._settings.setMode(next, persist);
            return;
        }
        this._applyControlMode(next);
    }

    setLookEnabled(enabled: boolean) {
        const next = enabled === true;
        if (this._lookEnabled === next) return;
        this._lookEnabled = next;
        if (!next && this._cameraPointerId != null) {
            this._releasePointer(this._cameraPointerId, true);
        }
    }

    setInputEnabled(enabled: boolean) {
        const next = enabled === true;
        if (this._inputEnabled === next) return;
        this._inputEnabled = next;
        this.element.classList.toggle("is-input-disabled", !next);
        this.element.setAttribute("aria-disabled", String(!next));
        if (!next) this.neutralize();
        this.source.setActive(this._visible === true && next);
    }

    /** Вызывается до единственного router.sample() кадра. */
    update(deltaSeconds: number) {
        if (!this._visible || !this._lookEnabled || this._cameraPointerId == null) return;
        const delta = clamp(Number(deltaSeconds) || 0, 0, 0.05);
        if (delta <= 0) return;
        this.source.addLookDelta(
            this._cameraAxisX * this._cameraYawRate * delta,
            this._cameraAxisY * this._cameraPitchRate * this._lookYSign * delta,
        );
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
            // Native disabled не используется: disabled control на iOS может
            // пропустить pointer сквозь HUD и ошибочно создать camera joystick.
            node.button.classList.toggle("is-disabled", !next.enabled);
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
        if (this._neutralizing) return;
        this._neutralizing = true;
        const ids = Array.from(this._pointers.keys());
        ids.forEach((id) => this._releasePointer(id, true));
        this._pointers.clear();
        this._surfaceTapCandidates.clear();
        this._movementPointerId = null;
        this._cameraPointerId = null;
        this._cameraAxisX = 0;
        this._cameraAxisY = 0;
        this._lastSurfaceTapAt = -Infinity;
        this._hideStick(this._movementStick);
        this._hideStick(this._cameraStick);
        this.source.reset();
        this._neutralizing = false;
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
        this._modeToggle.removeEventListener("click", this._onModeToggleClick);
        this._interactionTarget.removeEventListener("pointerdown", this._onSurfacePointerDown);
        this._interactionTarget.removeEventListener("pointermove", this._onSurfacePointerMove);
        this._interactionTarget.removeEventListener("pointerup", this._onSurfacePointerEnd);
        this._interactionTarget.removeEventListener("pointercancel", this._onSurfacePointerEnd);
        this._interactionTarget.removeEventListener("lostpointercapture", this._onSurfacePointerEnd);
        window.removeEventListener("blur", this._onNeutralize);
        window.removeEventListener("pagehide", this._onNeutralize);
        document.removeEventListener("visibilitychange", this._onVisibilityChangeEvent);
        this._coarsePointerQuery?.removeEventListener?.("change", this._onMediaChange);
        this._releaseSettings();
        this._releaseViewport();
        this._releaseMount();
        this._hudElement.classList.remove("is-touch-controls-visible");
        this._onVisibilityChange?.(false);
        this.source.dispose();
    }

    private _createStick(kind: StickKind, label: string): TouchStickNode {
        const stick = document.createElement("div");
        stick.className = `soulmine-touch-controls__joystick soulmine-touch-controls__joystick--${kind}`;
        stick.dataset.touchStick = kind;
        stick.setAttribute("role", "presentation");
        stick.setAttribute("aria-label", label);
        stick.setAttribute("aria-hidden", "true");
        ["↑", "→", "↓", "←"].forEach((arrow, index) => {
            const mark = document.createElement("span");
            mark.className = `soulmine-touch-controls__arrow soulmine-touch-controls__arrow--${index}`;
            mark.textContent = arrow;
            mark.setAttribute("aria-hidden", "true");
            stick.appendChild(mark);
        });
        const thumb = document.createElement("div");
        thumb.className = "soulmine-touch-controls__thumb";
        stick.appendChild(thumb);
        return { kind, element: stick, thumb };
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
            button.setAttribute("aria-disabled", "false");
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

    private readonly _applyLayoutConfig = (config: Readonly<TouchControlsConfig>) => {
        this._applyControlMode(config.mode);
        this._joystickRadius = Math.max(1, config.joystickSize * 0.5);
        this._actionButtonSize = Math.max(1, config.actionButtonSize);
        this.element.style.setProperty("--touch-joystick-size", `${config.joystickSize}px`);
        this.element.style.setProperty("--touch-action-button-size", `${config.actionButtonSize}px`);
        this.element.style.setProperty("--touch-action-secondary-size", `${Math.round(config.actionButtonSize * 0.78)}px`);
        this.element.style.setProperty("--touch-action-tertiary-size", `${Math.round(config.actionButtonSize * 0.72)}px`);
        this.element.style.setProperty("--touch-action-utility-size", `${Math.round(config.actionButtonSize * 0.67)}px`);
        this.element.style.setProperty("--touch-action-cluster-width", `${Math.round(config.actionButtonSize * ACTION_CLUSTER_WIDTH_K)}px`);
        this.element.style.setProperty("--touch-action-cluster-height", `${Math.round(config.actionButtonSize * ACTION_CLUSTER_HEIGHT_K)}px`);
        if (this._movementPointerId != null) {
            this._positionStick(this._movementStick, this._movementCenterX, this._movementCenterY);
            this._updateMovement(this._movementLastX, this._movementLastY);
        }
        if (this._cameraPointerId != null) {
            this._positionStick(this._cameraStick, this._cameraCenterX, this._cameraCenterY);
            this._updateCamera(this._cameraLastX, this._cameraLastY);
        }
        if (this._actionsVisible) this._positionPersistentControls();
    };

    private readonly _onViewportChange = (snapshot: Readonly<VisualViewportSnapshot>) => {
        this._lastViewport = snapshot;
        this._syncVisibility();
        if (this._movementPointerId != null) {
            this._positionStick(this._movementStick, this._movementCenterX, this._movementCenterY);
        }
        if (this._cameraPointerId != null) {
            this._positionStick(this._cameraStick, this._cameraCenterX, this._cameraCenterY);
        }
        if (this._actionsVisible) this._positionPersistentControls();
    };

    private readonly _onMediaChange = () => this._syncVisibility();
    private readonly _onNeutralize = () => this.neutralize();
    private readonly _onVisibilityChangeEvent = () => {
        if (document.hidden) this.neutralize();
    };
    private readonly _onContextMenu = (event: Event) => {
        event.preventDefault();
        event.stopPropagation();
    };
    private readonly _onModeToggleClick = (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
        this.setControlMode(this._controlMode === "FLIGHT" ? "CAMERA" : "FLIGHT", true);
    };

    private _syncVisibility() {
        const autoVisible = this._detectTouchLayout();
        const visible = this._displayMode === "ON"
            || (this._displayMode === "AUTO" && autoVisible);
        if (visible === this._visible) return;

        this._visible = visible;
        this._hudElement.classList.toggle("is-touch-controls-visible", visible);
        if (!visible) this.neutralize();
        this.source.setActive(visible && this._inputEnabled);
        this.element.hidden = !visible;
        this.element.setAttribute("aria-hidden", String(!visible));
        this._setActionsVisible(visible);
        if (visible) this._positionPersistentControls();
        this._onVisibilityChange?.(visible);
        this._syncStateName();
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
        if (!this._visible || !this._inputEnabled) return false;
        if (event.pointerType === "mouse") {
            return this._allowMouseSimulation && event.button === 0;
        }
        return event.pointerType === "touch" || event.pointerType === "pen";
    }

    private readonly _onSurfacePointerDown = (event: PointerEvent) => {
        if (!this._acceptPointer(event)) return;
        if (inputExclusionRegistry.containsEvent(event)) return;
        if (this._hud.isTouchInputBlocked(event.clientX, event.clientY)) return;
        if (this._pointers.has(event.pointerId)) return;

        if (this._canClaimCompositionPointer(event)) {
            this._claimCompositionPointer(event);
            event.preventDefault();
            event.stopPropagation();
            return;
        }
        const kind = this._getNextStickKind();
        if (!kind) return;
        this._claimStickPointer(event, kind);
        this._surfaceTapCandidates.set(event.pointerId, {
            x: event.clientX,
            y: event.clientY,
            startedAt: performance.now(),
            moved: false,
        });
        event.preventDefault();
        event.stopPropagation();
    };

    private _getNextStickKind(): StickKind | null {
        const order: StickKind[] = this._controlMode === "CAMERA"
            ? ["camera", "movement"]
            : ["movement", "camera"];
        for (const kind of order) {
            if (kind === "movement" && this._movementPointerId == null) return kind;
            if (kind === "camera" && this._lookEnabled && this._cameraPointerId == null) return kind;
        }
        return null;
    }

    private readonly _onSurfacePointerMove = (event: PointerEvent) => {
        const owner = this._pointers.get(event.pointerId);
        if (!owner || owner.kind === "action") return;
        if (owner.kind === "composition") {
            const rect = this._interactionTarget.getBoundingClientRect();
            const width = Math.max(1, rect.width);
            const height = Math.max(1, rect.height);
            this.source.addCompositionPanDelta(
                (event.clientX - owner.lastX) / width,
                -(event.clientY - owner.lastY) / height,
            );
            owner.lastX = event.clientX;
            owner.lastY = event.clientY;
            event.preventDefault();
            event.stopPropagation();
            return;
        }
        const tap = this._surfaceTapCandidates.get(event.pointerId);
        if (tap && !tap.moved) {
            const dx = event.clientX - tap.x;
            const dy = event.clientY - tap.y;
            tap.moved = dx * dx + dy * dy > COMPOSITION_TAP_SLOP_PX * COMPOSITION_TAP_SLOP_PX;
        }
        if (owner.kind === "movement") {
            this._movementLastX = event.clientX;
            this._movementLastY = event.clientY;
            this._updateMovement(event.clientX, event.clientY);
        } else {
            this._cameraLastX = event.clientX;
            this._cameraLastY = event.clientY;
            this._updateCamera(event.clientX, event.clientY);
        }
        event.preventDefault();
        event.stopPropagation();
    };

    private readonly _onSurfacePointerEnd = (event: PointerEvent) => {
        const owner = this._pointers.get(event.pointerId);
        if (!owner || owner.kind === "action") return;
        if (event.type !== "lostpointercapture" && owner.kind !== "composition") {
            this._rememberSurfaceTap(event.pointerId, event.clientX, event.clientY);
        }
        this._releasePointer(event.pointerId, event.type !== "lostpointercapture");
        event.preventDefault();
        event.stopPropagation();
    };

    private readonly _onControlPointerDown = (event: PointerEvent) => {
        const target = event.target instanceof Element ? event.target : null;
        if (target?.closest("[data-touch-mode-toggle]")) {
            event.stopPropagation();
            return;
        }
        if (!this._acceptPointer(event) || !this._actionsVisible) return;
        const actionButton = target?.closest<HTMLButtonElement>("[data-touch-action-id]") ?? null;
        if (!actionButton || this._pointers.has(event.pointerId)) return;
        const actionId = actionButton.dataset.touchActionId ?? "";
        const action = this._actions.get(actionId);
        if (!action || !action.state.visible) return;
        this._claimActionPointer(event, action, actionButton);
        event.preventDefault();
        event.stopPropagation();
    };

    private readonly _onControlPointerMove = (event: PointerEvent) => {
        const owner = this._pointers.get(event.pointerId);
        if (!owner || owner.kind !== "action") return;
        event.preventDefault();
        event.stopPropagation();
    };

    private readonly _onControlPointerEnd = (event: PointerEvent) => {
        const owner = this._pointers.get(event.pointerId);
        if (!owner || owner.kind !== "action") return;
        this._releasePointer(event.pointerId, event.type !== "lostpointercapture");
        event.preventDefault();
        event.stopPropagation();
    };

    private _claimStickPointer(event: PointerEvent, kind: StickKind) {
        const centerX = event.clientX;
        const centerY = event.clientY;
        const stick = kind === "movement" ? this._movementStick : this._cameraStick;
        this._pointers.set(event.pointerId, { kind, capture: this._interactionTarget });
        this._interactionTarget.setPointerCapture?.(event.pointerId);

        if (kind === "movement") {
            this._movementPointerId = event.pointerId;
            this._movementCenterX = this._movementLastX = centerX;
            this._movementCenterY = this._movementLastY = centerY;
            this._showStick(stick, centerX, centerY);
            this._updateMovement(centerX, centerY);
        } else {
            this._cameraPointerId = event.pointerId;
            this._cameraCenterX = this._cameraLastX = centerX;
            this._cameraCenterY = this._cameraLastY = centerY;
            this._showStick(stick, centerX, centerY);
            this._updateCamera(centerX, centerY);
            this._onCameraStickActiveChange?.(true);
        }
        this._syncStateName();
    }

    private _canClaimCompositionPointer(event: PointerEvent) {
        if (!this._lookEnabled || event.pointerType === "mouse") return false;
        const now = performance.now();
        if (now - this._lastSurfaceTapAt > COMPOSITION_DOUBLE_TAP_MS) return false;
        const dx = event.clientX - this._lastSurfaceTapX;
        const dy = event.clientY - this._lastSurfaceTapY;
        return dx * dx + dy * dy <= COMPOSITION_TAP_SLOP_PX * COMPOSITION_TAP_SLOP_PX;
    }

    private _claimCompositionPointer(event: PointerEvent) {
        this._lastSurfaceTapAt = -Infinity;
        this._pointers.set(event.pointerId, {
            kind: "composition",
            capture: this._interactionTarget,
            lastX: event.clientX,
            lastY: event.clientY,
        });
        this._interactionTarget.setPointerCapture?.(event.pointerId);
        this._syncStateName();
    }

    private _rememberSurfaceTap(pointerId: number, clientX: number, clientY: number) {
        const tap = this._surfaceTapCandidates.get(pointerId);
        if (!tap || tap.moved || performance.now() - tap.startedAt > COMPOSITION_DOUBLE_TAP_MS) return;
        this._lastSurfaceTapAt = performance.now();
        this._lastSurfaceTapX = clientX;
        this._lastSurfaceTapY = clientY;
    }

    private _claimActionPointer(
        event: PointerEvent,
        action: TouchActionNode,
        button: HTMLButtonElement,
    ) {
        const engaged = action.state.enabled;
        this._pointers.set(event.pointerId, {
            kind: "action",
            actionId: action.descriptor.id,
            capture: button,
            engaged,
        });
        button.classList.toggle("is-pressed", engaged);
        button.setPointerCapture?.(event.pointerId);
        if (!engaged) return;

        const value = clamp(Number(action.descriptor.value ?? 1), 0, 1);
        if (action.descriptor.pressAction) {
            this.source.pulseAction(action.descriptor.pressAction, value);
        }
        if (action.descriptor.holdAction) {
            this.source.setActionHeld(action.descriptor.holdAction, true, value);
        }
    }

    private _updateMovement(clientX: number, clientY: number) {
        const axis = this._resolveStickAxis(
            clientX - this._movementCenterX,
            clientY - this._movementCenterY,
        );
        this.source.setMove(axis.outputX, -axis.outputY);
        this._setStickVisual(this._movementStick, axis.visualX, axis.visualY);
    }

    private _updateCamera(clientX: number, clientY: number) {
        const axis = this._resolveStickAxis(
            clientX - this._cameraCenterX,
            clientY - this._cameraCenterY,
        );
        this._cameraAxisX = axis.outputX;
        this._cameraAxisY = axis.outputY;
        this._setStickVisual(this._cameraStick, axis.visualX, axis.visualY);
    }

    private _resolveStickAxis(dx: number, dy: number) {
        let x = dx / this._joystickRadius;
        let y = dy / this._joystickRadius;
        const length = Math.hypot(x, y);
        if (length > 1) {
            x /= length;
            y /= length;
        }
        const clampedLength = Math.min(1, length);
        if (clampedLength <= this._joystickDeadzone) {
            return { outputX: 0, outputY: 0, visualX: 0, visualY: 0 };
        }
        const magnitude = (clampedLength - this._joystickDeadzone) / (1 - this._joystickDeadzone);
        const directionLength = Math.max(0.0001, Math.hypot(x, y));
        return {
            outputX: x / directionLength * magnitude,
            outputY: y / directionLength * magnitude,
            visualX: x,
            visualY: y,
        };
    }

    private _showStick(stick: TouchStickNode, clientX: number, clientY: number) {
        this._positionStick(stick, clientX, clientY);
        stick.element.classList.add("is-visible", "is-pressed");
        stick.element.setAttribute("aria-hidden", "false");
    }

    private _hideStick(stick: TouchStickNode) {
        stick.element.classList.remove("is-visible", "is-pressed");
        stick.element.setAttribute("aria-hidden", "true");
        this._setStickVisual(stick, 0, 0);
    }

    private _positionStick(stick: TouchStickNode, clientX: number, clientY: number) {
        const hudRect = this._hudElement.getBoundingClientRect();
        stick.element.style.setProperty("--touch-stick-origin-x", `${(clientX - hudRect.left).toFixed(2)}px`);
        stick.element.style.setProperty("--touch-stick-origin-y", `${(clientY - hudRect.top).toFixed(2)}px`);
    }

    private _setStickVisual(stick: TouchStickNode, x: number, y: number) {
        const visualRadius = this._joystickRadius * 0.43;
        stick.thumb.style.setProperty("--touch-stick-x", `${(x * visualRadius).toFixed(2)}px`);
        stick.thumb.style.setProperty("--touch-stick-y", `${(y * visualRadius).toFixed(2)}px`);
    }

    private _setActionsVisible(visible: boolean) {
        if (this._actionsVisible === visible) return;
        this._actionsVisible = visible;
        this._actionCluster.classList.toggle("is-visible", visible);
        this._actionCluster.setAttribute("aria-hidden", String(!visible));
        if (!visible) this._actionCluster.classList.remove("is-obstructed");
    }

    private _positionPersistentControls() {
        this._positionActionCluster();
        this._positionModeToggle();
    }

    private _positionActionCluster() {
        if (!this._actionsVisible) return;
        const hudRect = this._hudElement.getBoundingClientRect();
        const width = this._actionButtonSize * ACTION_CLUSTER_WIDTH_K;
        const height = this._actionButtonSize * ACTION_CLUSTER_HEIGHT_K;
        const minLeft = hudRect.left + LAYOUT_MARGIN;
        const maxLeft = Math.max(minLeft, hudRect.right - LAYOUT_MARGIN - width);
        const minTop = hudRect.top + LAYOUT_MARGIN;
        const maxTop = Math.max(minTop, hudRect.bottom - LAYOUT_MARGIN - height);
        const desiredLeft = clamp(hudRect.left + (hudRect.width - width) * 0.5, minLeft, maxLeft);
        const desiredTop = minTop;
        const obstacles = this._hud.getTouchObstacleRects();

        const xCandidates: number[] = [];
        const yCandidates: number[] = [];
        for (let x = minLeft; x <= maxLeft + 0.1; x += LAYOUT_STEP) xCandidates.push(x);
        if (!xCandidates.some((x) => Math.abs(x - maxLeft) < 0.1)) xCandidates.push(maxLeft);
        xCandidates.sort((a, b) => Math.abs(a - desiredLeft) - Math.abs(b - desiredLeft));
        for (let y = minTop; y <= maxTop + 0.1; y += LAYOUT_STEP) yCandidates.push(y);
        if (!yCandidates.some((y) => Math.abs(y - maxTop) < 0.1)) yCandidates.push(maxTop);
        yCandidates.sort((a, b) => Math.abs(a - desiredTop) - Math.abs(b - desiredTop));

        let bestLeft = desiredLeft;
        let bestTop = desiredTop;
        let bestOverlap = Number.POSITIVE_INFINITY;
        let bestDistance = Number.POSITIVE_INFINITY;
        for (const left of xCandidates) {
            for (const top of yCandidates) {
                const overlap = obstacles.reduce((sum, obstacle) => sum + rectOverlapArea(
                    left,
                    top,
                    left + width,
                    top + height,
                    obstacle,
                ), 0);
                const distance = Math.abs(left - desiredLeft) * 0.35 + Math.abs(top - desiredTop);
                if (overlap < bestOverlap || (overlap === bestOverlap && distance < bestDistance)) {
                    bestOverlap = overlap;
                    bestDistance = distance;
                    bestLeft = left;
                    bestTop = top;
                }
                if (bestOverlap <= 0 && bestDistance <= 0) break;
            }
        }

        this._actionCluster.style.left = `${(bestLeft - hudRect.left).toFixed(2)}px`;
        this._actionCluster.style.top = `${(bestTop - hudRect.top).toFixed(2)}px`;
        this._actionCluster.classList.toggle("is-obstructed", bestOverlap > 0.5);
    }

    private _positionModeToggle() {
        if (!this._visible) return;
        const hudRect = this._hudElement.getBoundingClientRect();
        const toggleRect = this._modeToggle.getBoundingClientRect();
        const width = Math.max(48, toggleRect.width);
        const height = Math.max(64, toggleRect.height);
        const minLeft = hudRect.left + LAYOUT_MARGIN;
        const maxLeft = Math.max(minLeft, hudRect.right - LAYOUT_MARGIN - width);
        const minTop = hudRect.top + LAYOUT_MARGIN;
        const maxTop = Math.max(minTop, hudRect.bottom - LAYOUT_MARGIN - height);
        const desiredLeft = maxLeft;
        const desiredTop = clamp(hudRect.top + (hudRect.height - height) * 0.5, minTop, maxTop);
        const actionRect = this._actionCluster.getBoundingClientRect();
        const obstacles: GameHudTouchObstacleRect[] = [
            ...this._hud.getTouchObstacleRects(),
            {
                left: actionRect.left - 6,
                top: actionRect.top - 6,
                right: actionRect.right + 6,
                bottom: actionRect.bottom + 6,
                width: actionRect.width + 12,
                height: actionRect.height + 12,
                blocksInput: true,
            },
        ];

        let bestLeft = desiredLeft;
        let bestTop = desiredTop;
        let bestOverlap = Number.POSITIVE_INFINITY;
        let bestDistance = Number.POSITIVE_INFINITY;
        for (let left = maxLeft; left >= minLeft - 0.1; left -= LAYOUT_STEP) {
            for (let top = minTop; top <= maxTop + 0.1; top += LAYOUT_STEP) {
                const overlap = obstacles.reduce((sum, obstacle) => sum + rectOverlapArea(
                    left,
                    top,
                    left + width,
                    top + height,
                    obstacle,
                ), 0);
                const distance = Math.abs(left - desiredLeft) + Math.abs(top - desiredTop) * 0.3;
                if (overlap < bestOverlap || (overlap === bestOverlap && distance < bestDistance)) {
                    bestOverlap = overlap;
                    bestDistance = distance;
                    bestLeft = left;
                    bestTop = top;
                }
            }
        }
        this._modeToggle.style.left = `${(bestLeft - hudRect.left).toFixed(2)}px`;
        this._modeToggle.style.top = `${(bestTop - hudRect.top).toFixed(2)}px`;
        this._modeToggle.classList.toggle("is-obstructed", bestOverlap > 0.5);
    }

    private _releasePointer(pointerId: number, releaseCapture: boolean) {
        const owner = this._pointers.get(pointerId);
        if (!owner) return;
        // Сначала удаляем owner: releasePointerCapture может синхронно вызвать
        // lostpointercapture, который теперь безопасно увидит пустую запись.
        this._pointers.delete(pointerId);
        this._surfaceTapCandidates.delete(pointerId);

        if (owner.kind === "movement") {
            this._movementPointerId = null;
            this.source.setMove(0, 0);
            this._hideStick(this._movementStick);
        } else if (owner.kind === "camera") {
            this._cameraPointerId = null;
            this._cameraAxisX = 0;
            this._cameraAxisY = 0;
            this._hideStick(this._cameraStick);
            this._onCameraStickActiveChange?.(false);
        } else if (owner.kind === "action") {
            const action = this._actions.get(owner.actionId);
            action?.button.classList.remove("is-pressed");
            if (
                owner.engaged
                && action?.descriptor.holdAction
                && !this._hasOtherEngagedActionPointer(owner.actionId)
            ) {
                this.source.setActionHeld(action.descriptor.holdAction, false, 0);
            }
        }

        if (releaseCapture && owner.capture.hasPointerCapture?.(pointerId)) {
            owner.capture.releasePointerCapture?.(pointerId);
        }
        this._syncStateName();
    }

    private _hasOtherEngagedActionPointer(actionId: string) {
        for (const owner of this._pointers.values()) {
            if (owner.kind === "action" && owner.actionId === actionId && owner.engaged) return true;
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

    private _applyControlMode(mode: TouchControlMode) {
        const next = mode === "CAMERA" ? "CAMERA" : "FLIGHT";
        if (this._controlMode !== next) {
            this.neutralize();
            this._controlMode = next;
        }
        this.element.dataset.controlMode = next;
        this._syncModeToggle();
        this._syncStateName();
    }

    private _syncModeToggle() {
        const cameraFirst = this._controlMode === "CAMERA";
        const label = cameraFirst ? "КАМЕРА" : "ПОЛЁТ";
        const hint = cameraFirst
            ? "Первое касание управляет камерой. Нажмите для режима полёта."
            : "Первое касание управляет полётом. Нажмите для режима камеры.";
        this._modeToggleIcon.textContent = cameraFirst ? "◎" : "➤";
        this._modeToggleLabel.textContent = label;
        this._modeToggle.dataset.mode = this._controlMode;
        this._modeToggle.title = hint;
        this._modeToggle.setAttribute("aria-label", hint);
        this._modeToggle.setAttribute("aria-pressed", String(cameraFirst));
    }

    private _syncStateName() {
        let state = "READY";
        if (!this._visible) state = "OFF";
        else if (Array.from(this._pointers.values()).some((owner) => owner.kind === "composition")) state = "COMPOSITION";
        else if (this._movementPointerId != null && this._cameraPointerId != null) state = "MOVE_CAMERA";
        else if (this._movementPointerId != null) state = "MOVE";
        else if (this._cameraPointerId != null) state = "CAMERA_ONLY";
        this.element.dataset.state = state;
        this.element.dataset.controlMode = this._controlMode;
    }
}

export default TouchControls;
