export type TweakpaneContextMenuAction = {
    id: string;
    label: string;
    onSelect: () => void | Promise<void>;
};

type ContextMenuState = {
    element: HTMLDivElement;
};

const STYLE_ID = "soulmine-tweakpane-context-menu-style";
const MENU_CLASS = "soulmine-tweakpane-context-menu";
const states = new WeakMap<Document, ContextMenuState>();

function ensureStyle(doc: Document) {
    if (doc.getElementById(STYLE_ID)) return;
    const style = doc.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
.${MENU_CLASS} {
    position: fixed;
    z-index: 2147482990;
    min-width: 190px;
    box-sizing: border-box;
    padding: 4px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    border-radius: 5px;
    background: rgba(24, 25, 29, 0.97);
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.34);
}
.${MENU_CLASS}[hidden] {
    display: none;
}
.${MENU_CLASS} button {
    display: block;
    width: 100%;
    min-height: 28px;
    box-sizing: border-box;
    padding: 5px 8px;
    border: 0;
    border-radius: 3px;
    background: transparent;
    color: #f5f7fa;
    font: 600 11px/1.3 ui-monospace, SFMono-Regular, Menlo, monospace;
    letter-spacing: 0;
    text-align: left;
    cursor: pointer;
}
.${MENU_CLASS} button:hover,
.${MENU_CLASS} button:focus-visible {
    outline: none;
    background: rgba(255, 255, 255, 0.12);
}
`;
    doc.head.appendChild(style);
}

function hide(state: ContextMenuState) {
    state.element.hidden = true;
    state.element.replaceChildren();
}

function ensureState(doc: Document) {
    const existing = states.get(doc);
    if (existing) return existing;
    ensureStyle(doc);
    const element = doc.createElement("div");
    element.className = MENU_CLASS;
    element.hidden = true;
    element.setAttribute("role", "menu");
    doc.body.appendChild(element);
    const state = { element };
    states.set(doc, state);

    doc.addEventListener("pointerdown", (event) => {
        if (!state.element.hidden && event.target instanceof Node && !state.element.contains(event.target)) {
            hide(state);
        }
    }, true);
    doc.addEventListener("keydown", (event) => {
        if (event.key === "Escape") hide(state);
    });
    window.addEventListener("blur", () => hide(state));
    window.addEventListener("resize", () => hide(state));
    return state;
}

export function showTweakpaneContextMenu(
    x: number,
    y: number,
    actions: readonly TweakpaneContextMenuAction[],
) {
    if (typeof document === "undefined" || actions.length === 0) return;
    if (actions.length === 1) {
        void actions[0].onSelect();
        return;
    }
    const state = ensureState(document);
    hide(state);

    actions.forEach((action) => {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.actionId = action.id;
        button.setAttribute("role", "menuitem");
        button.textContent = action.label;
        button.addEventListener("pointerdown", (event) => event.stopPropagation());
        button.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            hide(state);
            void action.onSelect();
        });
        state.element.appendChild(button);
    });

    state.element.hidden = false;
    state.element.style.left = "0px";
    state.element.style.top = "0px";
    const bounds = state.element.getBoundingClientRect();
    const margin = 8;
    const left = Math.min(
        Math.max(margin, x),
        Math.max(margin, window.innerWidth - bounds.width - margin),
    );
    const top = Math.min(
        Math.max(margin, y),
        Math.max(margin, window.innerHeight - bounds.height - margin),
    );
    state.element.style.left = `${Math.round(left)}px`;
    state.element.style.top = `${Math.round(top)}px`;
    state.element.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
}
