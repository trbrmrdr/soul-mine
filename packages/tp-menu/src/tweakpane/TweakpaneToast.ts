export type TweakpaneToastTone = "success" | "error";

type ToastState = {
    element: HTMLDivElement;
    refCount: number;
    style: HTMLStyleElement | null;
    timer: number;
    view: Window | null;
};

const STYLE_ID = "tp-menu-toast-style";
const LEGACY_STYLE_ID = "soulmine-tweakpane-toast-style";
const TOAST_CLASS = "tp-menu-toast";
const LEGACY_TOAST_CLASS = "soulmine-tweakpane-toast";
const states = new WeakMap<Document, ToastState>();

function ensureStyle(doc: Document) {
    const existing = doc.getElementById(STYLE_ID) ?? doc.getElementById(LEGACY_STYLE_ID);
    if (existing instanceof HTMLStyleElement) return existing;
    const style = doc.createElement("style");
    style.id = STYLE_ID;
    style.dataset.legacyStyleId = LEGACY_STYLE_ID;
    style.textContent = `
.${TOAST_CLASS} {
    position: fixed;
    top: max(14px, env(safe-area-inset-top));
    left: 50%;
    z-index: 2147483000;
    max-width: min(560px, calc(100vw - 32px));
    box-sizing: border-box;
    padding: 9px 14px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    border-radius: 6px;
    background: rgba(24, 25, 29, 0.94);
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.28);
    color: #f5f7fa;
    font: 600 12px/1.35 ui-monospace, SFMono-Regular, Menlo, monospace;
    letter-spacing: 0;
    white-space: pre-line;
    opacity: 0;
    pointer-events: none;
    transform: translate(-50%, -10px);
    transition: opacity 120ms ease, transform 120ms ease;
}
.${TOAST_CLASS}[data-visible="true"] {
    opacity: 1;
    transform: translate(-50%, 0);
}
.${TOAST_CLASS}[data-tone="error"] {
    border-color: rgba(248, 113, 113, 0.52);
    background: rgba(77, 24, 29, 0.96);
}
`;
    doc.head.appendChild(style);
    return style;
}

function ensureState(doc: Document) {
    const existing = states.get(doc);
    if (existing) return existing;
    const style = ensureStyle(doc) ?? null;
    const element = doc.createElement("div");
    element.classList.add(TOAST_CLASS, LEGACY_TOAST_CLASS);
    element.setAttribute("role", "status");
    element.setAttribute("aria-live", "polite");
    element.setAttribute("aria-atomic", "true");
    element.dataset.visible = "false";
    element.dataset.tone = "success";
    doc.body.appendChild(element);
    const state: ToastState = {
        element,
        refCount: 0,
        style,
        timer: 0,
        view: doc.defaultView,
    };
    states.set(doc, state);
    return state;
}

function destroyState(doc: Document, state: ToastState) {
    if (state.timer !== 0) state.view?.clearTimeout(state.timer);
    state.timer = 0;
    state.element.remove();
    state.style?.remove();
    states.delete(doc);
}

/** Keeps one document-scoped toast owner alive while a TP-menu is mounted. */
export function retainTweakpaneToast(
    doc: Document | null = typeof document === "undefined" ? null : document,
) {
    if (!doc) return () => { };
    const state = ensureState(doc);
    state.refCount += 1;
    let released = false;
    return () => {
        if (released) return;
        released = true;
        state.refCount = Math.max(0, state.refCount - 1);
        if (state.refCount === 0 && states.get(doc) === state) destroyState(doc, state);
    };
}

export function disposeTweakpaneToast(
    doc: Document | null = typeof document === "undefined" ? null : document,
) {
    if (!doc) return;
    const state = states.get(doc);
    if (state) destroyState(doc, state);
}

export function showTweakpaneToast(
    message: string,
    tone: TweakpaneToastTone = "success",
    durationMs = 1800,
    doc: Document | null = typeof document === "undefined" ? null : document,
) {
    if (!doc) return;
    const state = ensureState(doc);
    if (state.timer !== 0) state.view?.clearTimeout(state.timer);
    state.element.textContent = message;
    state.element.dataset.tone = tone;
    state.element.dataset.visible = "true";
    state.timer = (state.view?.setTimeout(() => {
        state.timer = 0;
        state.element.dataset.visible = "false";
    }, durationMs) ?? 0) as number;
}
