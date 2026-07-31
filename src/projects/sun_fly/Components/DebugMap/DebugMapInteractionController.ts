import { debugMapScreenDeltaToField } from "./DebugMapViewport";

export type DebugMapInteractionTool = "map" | "travel";

export type DebugMapInteractionControllerOptions = {
    element: HTMLElement;
    getTool: () => DebugMapInteractionTool;
    getWorldSize: () => number;
    getZoom: () => number;
    setZoom: (zoom: number, commit: boolean) => void;
    panMap: (fieldX: number, fieldZ: number) => void;
    queueTravel: (fieldX: number, fieldZ: number) => void;
    setTravelActive: (active: boolean) => void;
    cancelTravelPending: () => void;
    commitView: () => void;
};

type PointerState = {
    tool: DebugMapInteractionTool;
    x: number;
    y: number;
};

export function resolveDebugMapPointerTool(
    pointerType: string,
    button: number,
    selectedTool: DebugMapInteractionTool,
): DebugMapInteractionTool | null {
    if (pointerType !== "mouse") return selectedTool;
    if (button === 2) return "map";
    return button === 0 ? selectedTool : null;
}

export class DebugMapInteractionController {
    private readonly _element: HTMLElement;
    private readonly _options: DebugMapInteractionControllerOptions;
    private readonly _pointers = new Map<number, PointerState>();
    private _enabled = true;
    private _gesturePixels = 1;
    private _pinching = false;
    private _pinchDistance = 1;
    private _pinchCenterX = 0;
    private _pinchCenterY = 0;
    private _pinchZoom = 1;
    private _travelActive = false;
    private _wheelCommitTimer = 0;

    constructor(options: DebugMapInteractionControllerOptions) {
        this._options = options;
        this._element = options.element;
        this._element.addEventListener("pointerdown", this._onPointerDown);
        this._element.addEventListener("pointermove", this._onPointerMove);
        this._element.addEventListener("pointerup", this._onPointerUp);
        this._element.addEventListener("pointercancel", this._onPointerUp);
        this._element.addEventListener("lostpointercapture", this._onLostPointerCapture);
        this._element.addEventListener("contextmenu", this._onContextMenu);
        this._element.addEventListener("wheel", this._onWheel, { passive: false });
        window.addEventListener("pointerup", this._onWindowPointerEnd);
        window.addEventListener("pointercancel", this._onWindowPointerEnd);
        window.addEventListener("blur", this._cancel);
        window.addEventListener("pagehide", this._cancel);
        document.addEventListener("visibilitychange", this._onVisibilityChange);
    }

    setEnabled(enabled: boolean) {
        this._enabled = enabled;
        if (!enabled) this.cancel();
    }

    cancel() {
        this._cancel();
    }

    dispose() {
        this.cancel();
        if (this._wheelCommitTimer) window.clearTimeout(this._wheelCommitTimer);
        this._element.removeEventListener("pointerdown", this._onPointerDown);
        this._element.removeEventListener("pointermove", this._onPointerMove);
        this._element.removeEventListener("pointerup", this._onPointerUp);
        this._element.removeEventListener("pointercancel", this._onPointerUp);
        this._element.removeEventListener("lostpointercapture", this._onLostPointerCapture);
        this._element.removeEventListener("contextmenu", this._onContextMenu);
        this._element.removeEventListener("wheel", this._onWheel);
        window.removeEventListener("pointerup", this._onWindowPointerEnd);
        window.removeEventListener("pointercancel", this._onWindowPointerEnd);
        window.removeEventListener("blur", this._cancel);
        window.removeEventListener("pagehide", this._cancel);
        document.removeEventListener("visibilitychange", this._onVisibilityChange);
    }

    private _worldMapBody(target: EventTarget | null) {
        if (!(target instanceof Element)) return null;
        const body = target.closest(".sun-fly-debug-map-body") as HTMLElement | null;
        const panel = body?.closest(".sun-fly-debug-map-panel") as HTMLElement | null;
        return panel?.dataset.coordinateSpace === "world-xz" ? body : null;
    }

    private _setTravelActive(active: boolean) {
        if (this._travelActive === active) return;
        this._travelActive = active;
        this._options.setTravelActive(active);
    }

    private _beginPinch() {
        const pointers = Array.from(this._pointers.values());
        if (pointers.length < 2) return;
        const [a, b] = pointers;
        this._pinching = true;
        this._pinchDistance = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
        this._pinchCenterX = (a.x + b.x) * 0.5;
        this._pinchCenterY = (a.y + b.y) * 0.5;
        this._pinchZoom = this._options.getZoom();
        this._setTravelActive(false);
    }

    private _applyScreenDelta(deltaX: number, deltaY: number, travel: boolean) {
        const field = debugMapScreenDeltaToField(
            deltaX,
            deltaY,
            this._gesturePixels,
            this._options.getWorldSize(),
        );
        if (travel) {
            this._options.queueTravel(field.x, field.z);
        } else {
            this._options.panMap(-field.x, -field.z);
        }
    }

    private readonly _onPointerDown = (event: PointerEvent) => {
        if (!this._enabled) return;
        const body = this._worldMapBody(event.target);
        if (!body) return;
        const tool = resolveDebugMapPointerTool(event.pointerType, event.button, this._options.getTool());
        if (!tool) return;
        event.preventDefault();
        event.stopPropagation();
        const rect = body.getBoundingClientRect();
        this._gesturePixels = Math.max(1, Math.min(rect.width, rect.height));
        this._pointers.set(event.pointerId, { tool, x: event.clientX, y: event.clientY });
        this._element.setPointerCapture?.(event.pointerId);
        if (this._pointers.size >= 2) {
            this._beginPinch();
        } else if (tool === "travel") {
            this._setTravelActive(true);
        }
    };

    private readonly _onPointerMove = (event: PointerEvent) => {
        const previous = this._pointers.get(event.pointerId);
        if (!previous) return;
        event.preventDefault();
        event.stopPropagation();
        const next = { tool: previous.tool, x: event.clientX, y: event.clientY };
        this._pointers.set(event.pointerId, next);

        if (this._pointers.size >= 2) {
            if (!this._pinching) this._beginPinch();
            const pointers = Array.from(this._pointers.values());
            const [a, b] = pointers;
            const centerX = (a.x + b.x) * 0.5;
            const centerY = (a.y + b.y) * 0.5;
            const distance = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
            this._applyScreenDelta(centerX - this._pinchCenterX, centerY - this._pinchCenterY, false);
            this._pinchCenterX = centerX;
            this._pinchCenterY = centerY;
            this._options.setZoom(this._pinchZoom * distance / this._pinchDistance, false);
            return;
        }

        const travel = previous.tool === "travel";
        this._setTravelActive(travel);
        this._applyScreenDelta(next.x - previous.x, next.y - previous.y, travel);
    };

    private _finishPointer(event: PointerEvent, consumeEvent: boolean) {
        if (!this._pointers.has(event.pointerId)) return;
        if (consumeEvent) {
            event.preventDefault();
            event.stopPropagation();
        }
        this._options.cancelTravelPending();
        this._pointers.delete(event.pointerId);
        if (this._element.hasPointerCapture?.(event.pointerId)) {
            this._element.releasePointerCapture?.(event.pointerId);
        }
        this._setTravelActive(false);
        if (this._pointers.size >= 2) {
            this._beginPinch();
            return;
        }
        this._pinching = false;
        const remaining = this._pointers.values().next().value as PointerState | undefined;
        this._setTravelActive(this._pointers.size === 1 && remaining?.tool === "travel");
        this._options.setZoom(this._options.getZoom(), false);
        this._options.commitView();
    }

    private readonly _onPointerUp = (event: PointerEvent) => {
        this._finishPointer(event, true);
    };

    /**
     * Pointer capture is an optimization, not the owner of terminal cleanup.
     * A release delivered outside the stack still cancels both travel stages.
     */
    private readonly _onWindowPointerEnd = (event: PointerEvent) => {
        this._finishPointer(event, false);
    };

    private readonly _onContextMenu = (event: MouseEvent) => {
        if (!this._enabled || !this._worldMapBody(event.target)) return;
        event.preventDefault();
        event.stopPropagation();
    };

    private readonly _onLostPointerCapture = (event: PointerEvent) => {
        if (!this._pointers.has(event.pointerId)) return;
        this._options.cancelTravelPending();
        this._pointers.delete(event.pointerId);
        this._setTravelActive(false);
        this._pinching = false;
        this._options.commitView();
    };

    private readonly _onWheel = (event: WheelEvent) => {
        if (!this._enabled || !this._worldMapBody(event.target)) return;
        event.preventDefault();
        event.stopPropagation();
        const factor = Math.exp(-Math.max(-240, Math.min(240, event.deltaY)) * 0.0025);
        this._options.setZoom(this._options.getZoom() * factor, false);
        if (this._wheelCommitTimer) window.clearTimeout(this._wheelCommitTimer);
        this._wheelCommitTimer = window.setTimeout(() => {
            this._wheelCommitTimer = 0;
            this._options.commitView();
        }, 120);
    };

    private readonly _onVisibilityChange = () => {
        if (document.hidden) this._cancel();
    };

    private readonly _cancel = () => {
        this._options.cancelTravelPending();
        const hadGesture = this._pointers.size > 0 || this._pinching || this._travelActive;
        this._pointers.forEach((_pointer, pointerId) => {
            if (this._element.hasPointerCapture?.(pointerId)) {
                this._element.releasePointerCapture?.(pointerId);
            }
        });
        this._pointers.clear();
        this._pinching = false;
        this._setTravelActive(false);
        if (hadGesture) this._options.commitView();
    };
}
