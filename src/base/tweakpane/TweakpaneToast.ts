type TweakpaneToastTone = "success" | "error";

type ToastState = {
    element: HTMLDivElement;
    timer: number;
};

const STYLE_ID = "soulmine-tweakpane-toast-style";
const TOAST_CLASS = "soulmine-tweakpane-toast";
const states = new WeakMap<Document, ToastState>();

function ensureStyle(doc: Document) {
    if (doc.getElementById(STYLE_ID)) return;
    const style = doc.createElement("style");
    style.id = STYLE_ID;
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
}

function ensureState(doc: Document) {
    const existing = states.get(doc);
    if (existing) return existing;
    ensureStyle(doc);
    const element = doc.createElement("div");
    element.className = TOAST_CLASS;
    element.setAttribute("role", "status");
    element.setAttribute("aria-live", "polite");
    element.setAttribute("aria-atomic", "true");
    element.dataset.visible = "false";
    element.dataset.tone = "success";
    doc.body.appendChild(element);
    const state = { element, timer: 0 };
    states.set(doc, state);
    return state;
}

export function showTweakpaneToast(
    message: string,
    tone: TweakpaneToastTone = "success",
    durationMs = 1800,
) {
    if (typeof document === "undefined") return;
    const state = ensureState(document);
    if (state.timer !== 0) window.clearTimeout(state.timer);
    state.element.textContent = message;
    state.element.dataset.tone = tone;
    state.element.dataset.visible = "true";
    state.timer = window.setTimeout(() => {
        state.timer = 0;
        state.element.dataset.visible = "false";
    }, durationMs);
}
