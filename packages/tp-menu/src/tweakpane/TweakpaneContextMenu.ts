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
    onElementKeyDown: (event: KeyboardEvent) => void;
    onKeyDown: (event: KeyboardEvent) => void;
    onPointerDown: (event: PointerEvent) => void;
    onViewBlur: () => void;
    onViewResize: () => void;
    previousFocus: HTMLElement | null;
    refCount: number;
    style: HTMLStyleElement | null;
    view: Window | null;
};

const STYLE_ID = "tp-menu-context-menu-style";
const LEGACY_STYLE_ID = "soulmine-tweakpane-context-menu-style";
const MENU_CLASS = "tp-menu-context-menu";
const LEGACY_MENU_CLASS = "soulmine-tweakpane-context-menu";
const MENU_ITEM_LABEL_CLASS = `${MENU_CLASS}__label`;
const LEGACY_MENU_ITEM_LABEL_CLASS = `${LEGACY_MENU_CLASS}__label`;
const MENU_ITEM_DESCRIPTION_CLASS = `${MENU_CLASS}__description`;
const LEGACY_MENU_ITEM_DESCRIPTION_CLASS = `${LEGACY_MENU_CLASS}__description`;
const states = new WeakMap<Document, ContextMenuState>();
let descriptionId = 0;

function ensureStyle(doc: Document) {
    const existing = doc.getElementById(STYLE_ID) ?? doc.getElementById(LEGACY_STYLE_ID);
    if (existing instanceof HTMLStyleElement) return existing;
    const style = doc.createElement("style");
    style.id = STYLE_ID;
    style.dataset.legacyStyleId = LEGACY_STYLE_ID;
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
    color: var(--tp-menu-help-foreground-color, var(--tp-container-foreground-color));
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
    color: var(--tp-menu-project-save-accent);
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
    return style;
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
    const style = ensureStyle(doc) ?? null;
    const element = doc.createElement("div");
    element.classList.add(MENU_CLASS, LEGACY_MENU_CLASS);
    element.hidden = true;
    element.setAttribute("role", "menu");
    element.setAttribute("aria-label", "Действия с группой");
    doc.body.appendChild(element);
    const view = doc.defaultView;
    const state = {} as ContextMenuState;
    state.element = element;
    state.previousFocus = null;
    state.refCount = 0;
    state.style = style;
    state.view = view;
    state.onPointerDown = (event) => {
        if (!state.element.hidden && event.target instanceof Node && !state.element.contains(event.target)) {
            hide(state);
        }
    };
    state.onKeyDown = (event) => {
        if (event.key !== "Escape" || state.element.hidden) return;
        event.preventDefault();
        event.stopPropagation();
        hide(state, true);
    };
    state.onElementKeyDown = (event) => {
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
    };
    state.onViewBlur = () => hide(state);
    state.onViewResize = () => hide(state);
    states.set(doc, state);

    doc.addEventListener("pointerdown", state.onPointerDown, true);
    doc.addEventListener("keydown", state.onKeyDown);
    element.addEventListener("keydown", state.onElementKeyDown);
    view?.addEventListener("blur", state.onViewBlur);
    view?.addEventListener("resize", state.onViewResize);
    return state;
}

function destroyState(doc: Document, state: ContextMenuState) {
    hide(state);
    doc.removeEventListener("pointerdown", state.onPointerDown, true);
    doc.removeEventListener("keydown", state.onKeyDown);
    state.element.removeEventListener("keydown", state.onElementKeyDown);
    state.view?.removeEventListener("blur", state.onViewBlur);
    state.view?.removeEventListener("resize", state.onViewResize);
    state.element.remove();
    state.style?.remove();
    states.delete(doc);
}

/** Keeps one document-scoped menu alive while a TP-menu instance is mounted. */
export function retainTweakpaneContextMenu(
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

/** Test/host escape hatch for a document that is being torn down completely. */
export function disposeTweakpaneContextMenu(
    doc: Document | null = typeof document === "undefined" ? null : document,
) {
    if (!doc) return;
    const state = states.get(doc);
    if (state) destroyState(doc, state);
}

export function showTweakpaneContextMenu(
    x: number,
    y: number,
    actions: readonly TweakpaneContextMenuAction[],
    doc: Document | null = typeof document === "undefined" ? null : document,
) {
    if (!doc || actions.length === 0) return;
    const state = ensureState(doc);
    hide(state);
    state.previousFocus = doc.activeElement instanceof HTMLElement
        ? doc.activeElement
        : null;

    actions.forEach((action) => {
        const button = doc.createElement("button");
        button.type = "button";
        button.dataset.actionId = action.id;
        button.dataset.tone = action.tone ?? "default";
        button.setAttribute("role", "menuitem");
        button.disabled = action.disabled === true;
        button.setAttribute("aria-disabled", button.disabled ? "true" : "false");

        const label = doc.createElement("span");
        label.classList.add(MENU_ITEM_LABEL_CLASS, LEGACY_MENU_ITEM_LABEL_CLASS);
        label.textContent = action.label;
        button.appendChild(label);
        if (action.description) {
            const description = doc.createElement("span");
            description.classList.add(
                MENU_ITEM_DESCRIPTION_CLASS,
                LEGACY_MENU_ITEM_DESCRIPTION_CLASS,
            );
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
    const view = doc.defaultView;
    const viewportWidth = view?.innerWidth ?? 0;
    const viewportHeight = view?.innerHeight ?? 0;
    const left = Math.min(
        Math.max(margin, x),
        Math.max(margin, viewportWidth - bounds.width - margin),
    );
    const top = Math.min(
        Math.max(margin, y),
        Math.max(margin, viewportHeight - bounds.height - margin),
    );
    state.element.style.left = `${Math.round(left)}px`;
    state.element.style.top = `${Math.round(top)}px`;
    getEnabledItems(state)[0]?.focus({ preventScroll: true });
}
