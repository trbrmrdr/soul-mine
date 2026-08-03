import { Pane } from "tweakpane";

import "./TweakpanePaneResizer.scss";

export type TweakpanePaneResizerConfig = {
    initialWidth?: number | null;
    onWidthChange?: (width: number) => void;
};

export type TweakpanePaneResizer = {
    dispose: () => void;
};

const RESIZABLE_CLASS = "tp-menu-resizable";
const RESIZING_CLASS = "tp-menu-resizing";
const HANDLE_CLASS = "tp-menu-resize-handle";
const WIDTH_VAR = "--tp-menu-width";
const LEGACY_RESIZABLE_CLASS = "soulmine-tp-resizable";
const LEGACY_RESIZING_CLASS = "soulmine-tp-resizing";
const LEGACY_HANDLE_CLASS = "soulmine-tp-resize-handle";
const LEGACY_WIDTH_VAR = "--soulmine-tp-width";
const DEFAULT_WIDTH = 420;
const MIN_WIDTH = 320;
const VIEWPORT_MARGIN = 16;

const ATTACHED_RESIZERS = new WeakMap<HTMLElement, TweakpanePaneResizer>();
let rootWidthOwner: HTMLElement | null = null;

function getPaneWrapper(pane: Pane) {
    const root = pane.element;
    const wrapper = root?.closest?.(".tp-dfwv") ?? root?.parentElement;
    return wrapper instanceof HTMLElement ? wrapper : null;
}

function getViewportMaxWidth() {
    return Math.max(MIN_WIDTH, window.innerWidth - VIEWPORT_MARGIN);
}

function clampWidth(width: number) {
    const safeWidth = Number.isFinite(width) ? width : DEFAULT_WIDTH;
    return Math.round(Math.min(getViewportMaxWidth(), Math.max(MIN_WIDTH, safeWidth)));
}

export function attachTweakpanePaneResizer(
    pane: Pane,
    config: TweakpanePaneResizerConfig = {},
): TweakpanePaneResizer {
    const wrapper = getPaneWrapper(pane);
    if (!wrapper) {
        return { dispose: () => { } };
    }

    ATTACHED_RESIZERS.get(wrapper)?.dispose();

    const handle = document.createElement("div");
    handle.classList.add(HANDLE_CLASS, LEGACY_HANDLE_CLASS);
    handle.tabIndex = 0;
    handle.setAttribute("role", "separator");
    handle.setAttribute("aria-label", "Resize settings panel");
    handle.setAttribute("aria-orientation", "vertical");

    let dragPointerId: number | null = null;
    let startX = 0;
    let startWidth = 0;
    let disposed = false;
    const initialWidth = config.initialWidth ?? DEFAULT_WIDTH;
    let preferredWidth = initialWidth || DEFAULT_WIDTH;
    let currentWidth = clampWidth(preferredWidth);

    const applyWidth = (width: number, persist = false) => {
        preferredWidth = Number.isFinite(width) ? width : DEFAULT_WIDTH;
        currentWidth = clampWidth(preferredWidth);
        wrapper.style.setProperty(WIDTH_VAR, `${currentWidth}px`);
        wrapper.style.setProperty(LEGACY_WIDTH_VAR, `${currentWidth}px`);
        document.documentElement.style.setProperty(WIDTH_VAR, `${currentWidth}px`);
        document.documentElement.style.setProperty(LEGACY_WIDTH_VAR, `${currentWidth}px`);
        rootWidthOwner = wrapper;
        handle.setAttribute("aria-valuenow", String(currentWidth));
        handle.setAttribute("aria-valuemin", String(MIN_WIDTH));
        handle.setAttribute("aria-valuemax", String(getViewportMaxWidth()));
        if (persist) config.onWidthChange?.(currentWidth);
    };

    const stopDrag = (event?: PointerEvent) => {
        if (dragPointerId === null) return;

        if (event && handle.hasPointerCapture?.(dragPointerId)) {
            handle.releasePointerCapture(dragPointerId);
        }
        dragPointerId = null;
        wrapper.classList.remove(RESIZING_CLASS);
        wrapper.classList.remove(LEGACY_RESIZING_CLASS);
        document.body.classList.remove(RESIZING_CLASS);
        document.body.classList.remove(LEGACY_RESIZING_CLASS);
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        window.removeEventListener("pointercancel", onPointerUp);
        config.onWidthChange?.(currentWidth);
    };

    const onPointerDown = (event: PointerEvent) => {
        if (event.button !== 0) return;

        dragPointerId = event.pointerId;
        startX = event.clientX;
        startWidth = wrapper.getBoundingClientRect().width;
        wrapper.classList.add(RESIZING_CLASS);
        wrapper.classList.add(LEGACY_RESIZING_CLASS);
        document.body.classList.add(RESIZING_CLASS);
        document.body.classList.add(LEGACY_RESIZING_CLASS);
        handle.setPointerCapture?.(event.pointerId);
        window.addEventListener("pointermove", onPointerMove, { passive: false });
        window.addEventListener("pointerup", onPointerUp);
        window.addEventListener("pointercancel", onPointerUp);
        event.preventDefault();
        event.stopPropagation();
    };

    function onPointerMove(event: PointerEvent) {
        if (dragPointerId !== event.pointerId) return;

        applyWidth(startWidth + startX - event.clientX);
        event.preventDefault();
        event.stopPropagation();
    }

    function onPointerUp(event: PointerEvent) {
        if (dragPointerId !== event.pointerId) return;

        stopDrag(event);
        event.preventDefault();
        event.stopPropagation();
    }

    const onWindowResize = () => {
        applyWidth(preferredWidth);
    };

    const onKeyDown = (event: KeyboardEvent) => {
        const step = event.shiftKey ? 50 : 20;
        if (event.key === "ArrowLeft") {
            applyWidth(currentWidth + step, true);
        } else if (event.key === "ArrowRight") {
            applyWidth(currentWidth - step, true);
        } else if (event.key === "Home") {
            applyWidth(DEFAULT_WIDTH, true);
        } else {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
    };

    wrapper.classList.add(RESIZABLE_CLASS);
    wrapper.classList.add(LEGACY_RESIZABLE_CLASS);
    wrapper.appendChild(handle);
    applyWidth(preferredWidth);
    handle.addEventListener("pointerdown", onPointerDown);
    handle.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onWindowResize);

    const resizer = {
        dispose: () => {
            if (disposed) return;
            disposed = true;
            stopDrag();
            window.removeEventListener("resize", onWindowResize);
            handle.removeEventListener("pointerdown", onPointerDown);
            handle.removeEventListener("keydown", onKeyDown);
            handle.remove();
            wrapper.classList.remove(RESIZABLE_CLASS);
            wrapper.classList.remove(LEGACY_RESIZABLE_CLASS);
            wrapper.classList.remove(RESIZING_CLASS);
            wrapper.classList.remove(LEGACY_RESIZING_CLASS);
            document.body.classList.remove(RESIZING_CLASS);
            document.body.classList.remove(LEGACY_RESIZING_CLASS);
            wrapper.style.removeProperty(WIDTH_VAR);
            wrapper.style.removeProperty(LEGACY_WIDTH_VAR);
            if (rootWidthOwner === wrapper) {
                rootWidthOwner = null;
                document.documentElement.style.removeProperty(WIDTH_VAR);
                document.documentElement.style.removeProperty(LEGACY_WIDTH_VAR);
            }
            if (ATTACHED_RESIZERS.get(wrapper) === resizer) {
                ATTACHED_RESIZERS.delete(wrapper);
            }
        },
    };
    ATTACHED_RESIZERS.set(wrapper, resizer);
    return resizer;
}
