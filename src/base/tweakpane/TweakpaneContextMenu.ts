export type TweakpaneContextMenuAction = {
    description?: string;
    disabled?: boolean;
    id: string;
    label: string;
    onSelect: () => void | Promise<void>;
    tone?: "default" | "project-save";
};

type ContextMenuState = {
    element: HTMLDivElement;
    previousFocus: HTMLElement | null;
};

const STYLE_ID = "soulmine-tweakpane-context-menu-style";
const MENU_CLASS = "soulmine-tweakpane-context-menu";
const MENU_ITEM_LABEL_CLASS = `${MENU_CLASS}__label`;
const MENU_ITEM_DESCRIPTION_CLASS = `${MENU_CLASS}__description`;
const states = new WeakMap<Document, ContextMenuState>();
let descriptionId = 0;

function ensureStyle(doc: Document) {
    if (doc.getElementById(STYLE_ID)) return;
    const style = doc.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
.${MENU_CLASS} {
    position: fixed;
    z-index: 2147482990;
    width: max-content;
    min-width: min(226px, calc(100vw - 16px));
    max-width: min(310px, calc(100vw - 16px));
    box-sizing: border-box;
    padding: 4px;
    border: 1px solid color-mix(in srgb, var(--tp-label-foreground-color) 22%, transparent);
    border-radius: 5px;
    background: color-mix(in srgb, var(--tp-base-background-color) 97%, transparent);
    box-shadow: 0 10px 30px hsla(0, 0%, 0%, 0.34);
}
.${MENU_CLASS}[hidden] {
    display: none;
}
.${MENU_CLASS} button {
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: 100%;
    min-height: 28px;
    box-sizing: border-box;
    padding: 5px 8px;
    border: 0;
    border-radius: 3px;
    background: transparent;
    color: var(--soulmine-tp-help-foreground-color, var(--tp-container-foreground-color));
    font: 600 11px/1.25 ui-monospace, SFMono-Regular, Menlo, monospace;
    letter-spacing: 0;
    text-align: left;
    cursor: pointer;
}
.${MENU_CLASS} button + button {
    margin-top: 2px;
    border-top: 1px solid color-mix(in srgb, var(--tp-label-foreground-color) 14%, transparent);
}
.${MENU_CLASS} button:not(:disabled):hover,
.${MENU_CLASS} button:not(:disabled):focus-visible {
    outline: none;
    background: color-mix(in srgb, var(--tp-label-foreground-color) 13%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--tp-label-foreground-color) 28%, transparent);
}
.${MENU_CLASS} button:disabled {
    cursor: default;
    opacity: 0.52;
}
.${MENU_CLASS} .${MENU_ITEM_LABEL_CLASS} {
    display: block;
}
.${MENU_CLASS} button[data-tone="project-save"]:not(:disabled) .${MENU_ITEM_LABEL_CLASS} {
    color: var(--soulmine-tp-project-save-accent);
}
.${MENU_CLASS} .${MENU_ITEM_DESCRIPTION_CLASS} {
    display: block;
    max-width: 286px;
    color: var(--tp-label-foreground-color);
    font-size: 9px;
    font-weight: 500;
    line-height: 1.25;
    overflow-wrap: anywhere;
}
`;
    doc.head.appendChild(style);
}

function hide(state: ContextMenuState, restoreFocus = false) {
    const previousFocus = state.previousFocus;
    state.element.hidden = true;
    state.element.replaceChildren();
    state.previousFocus = null;
    if (!restoreFocus || !previousFocus?.isConnected) return;
    try {
        previousFocus.focus({ preventScroll: true });
    } catch (_) {
        previousFocus.focus();
    }
}

function getEnabledItems(state: ContextMenuState) {
    return Array.from(
        state.element.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not(:disabled)'),
    );
}

function focusRelativeItem(state: ContextMenuState, offset: number) {
    const items = getEnabledItems(state);
    if (items.length === 0) return;
    const currentIndex = items.indexOf(state.element.ownerDocument.activeElement as HTMLButtonElement);
    const nextIndex = currentIndex < 0
        ? (offset > 0 ? 0 : items.length - 1)
        : (currentIndex + offset + items.length) % items.length;
    items[nextIndex].focus({ preventScroll: true });
}

function ensureState(doc: Document) {
    const existing = states.get(doc);
    if (existing) return existing;
    ensureStyle(doc);
    const element = doc.createElement("div");
    element.className = MENU_CLASS;
    element.hidden = true;
    element.setAttribute("role", "menu");
    element.setAttribute("aria-label", "Действия с группой");
    doc.body.appendChild(element);
    const state: ContextMenuState = { element, previousFocus: null };
    states.set(doc, state);

    doc.addEventListener("pointerdown", (event) => {
        if (!state.element.hidden && event.target instanceof Node && !state.element.contains(event.target)) {
            hide(state);
        }
    }, true);
    doc.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || state.element.hidden) return;
        event.preventDefault();
        event.stopPropagation();
        hide(state, true);
    });
    element.addEventListener("keydown", (event) => {
        if (event.key === "ArrowDown") {
            event.preventDefault();
            event.stopPropagation();
            focusRelativeItem(state, 1);
        } else if (event.key === "ArrowUp") {
            event.preventDefault();
            event.stopPropagation();
            focusRelativeItem(state, -1);
        } else if (event.key === "Home" || event.key === "End") {
            event.preventDefault();
            event.stopPropagation();
            const items = getEnabledItems(state);
            const item = event.key === "Home" ? items[0] : items[items.length - 1];
            item?.focus({ preventScroll: true });
        }
    });
    const view = doc.defaultView;
    view?.addEventListener("blur", () => hide(state));
    view?.addEventListener("resize", () => hide(state));
    return state;
}

export function showTweakpaneContextMenu(
    x: number,
    y: number,
    actions: readonly TweakpaneContextMenuAction[],
) {
    if (typeof document === "undefined" || actions.length === 0) return;
    const state = ensureState(document);
    hide(state);
    state.previousFocus = document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    actions.forEach((action) => {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.actionId = action.id;
        button.dataset.tone = action.tone ?? "default";
        button.setAttribute("role", "menuitem");
        button.disabled = action.disabled === true;
        button.setAttribute("aria-disabled", button.disabled ? "true" : "false");

        const label = document.createElement("span");
        label.className = MENU_ITEM_LABEL_CLASS;
        label.textContent = action.label;
        button.appendChild(label);
        if (action.description) {
            const description = document.createElement("span");
            description.className = MENU_ITEM_DESCRIPTION_CLASS;
            description.id = `${MENU_ITEM_DESCRIPTION_CLASS}-${++descriptionId}`;
            description.textContent = action.description;
            button.setAttribute("aria-describedby", description.id);
            button.appendChild(description);
        }
        button.addEventListener("pointerdown", (event) => event.stopPropagation());
        button.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            if (button.disabled) return;
            hide(state, true);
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
    getEnabledItems(state)[0]?.focus({ preventScroll: true });
}
