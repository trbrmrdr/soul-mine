import type { Pane } from "tweakpane";

export type TweakpanePaneHeaderActionTone = "default" | "active" | "danger" | "success";

type DynamicValue<T> = T | (() => T);

export type TweakpanePaneHeaderActionHandle = {
    element: HTMLButtonElement;
    refresh: () => void;
    dispose: () => void;
};

export type TweakpanePaneHeaderActionOptions = {
    pane: Pane;
    id: string;
    label: DynamicValue<string>;
    tooltip: DynamicValue<string>;
    onClick: () => void | Promise<void>;
    tone?: DynamicValue<TweakpanePaneHeaderActionTone>;
    pressed?: () => boolean | null;
    pending?: () => boolean;
    order?: number;
    wide?: boolean;
};

type HeaderActionRecord = {
    options: TweakpanePaneHeaderActionOptions;
    button: HTMLButtonElement;
};

type PaneHeaderState = {
    root: HTMLElement;
    container: HTMLDivElement;
    actions: Map<string, HeaderActionRecord>;
    resizeObserver: ResizeObserver | null;
    layoutFrame: number;
};

const STYLE_ID = "tp-pane-header-actions-style";
const ROOT_CLASS = "tp-pane-header-actions-parent";
const CONTAINER_CLASS = "tp-pane-header-actions";
const BUTTON_CLASS = "tp-pane-header-action";
const states = new WeakMap<Pane, PaneHeaderState>();

function ensureStyle() {
    if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
.${ROOT_CLASS} {
    position: relative;
    --tp-pane-header-actions-width: 0px;
}
.${ROOT_CLASS} > .tp-rotv_b {
    min-width: 0;
    padding-right: calc(34px + var(--tp-pane-header-actions-width));
}
.${CONTAINER_CLASS} {
    position: absolute;
    top: 3px;
    right: 28px;
    z-index: 4;
    display: flex;
    align-items: center;
    gap: 3px;
    height: 18px;
}
.${BUTTON_CLASS} {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 18px;
    height: 18px;
    box-sizing: border-box;
    padding: 0 4px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--tp-label-foreground-color, rgba(187, 188, 196, 0.82));
    font: 700 10px/18px ui-monospace, SFMono-Regular, Menlo, monospace;
    cursor: pointer;
    opacity: 0.8;
    transition: opacity 0.15s ease, color 0.15s ease, background-color 0.15s ease, box-shadow 0.15s ease;
}
.${BUTTON_CLASS}[data-wide="false"] {
    width: 18px;
    padding: 0;
    font-size: 12px;
}
.${BUTTON_CLASS}:hover,
.${BUTTON_CLASS}:focus-visible {
    opacity: 1;
    outline: none;
    background: color-mix(in srgb, var(--tp-label-foreground-color, #ffffff) 12%, transparent);
}
.${BUTTON_CLASS}[data-tone="active"] {
    color: #d8fff4;
    background: color-mix(in srgb, #2dd4a7 24%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, #2dd4a7 44%, transparent);
}
.${BUTTON_CLASS}[data-tone="danger"] {
    color: #fff2f2;
    background: color-mix(in srgb, #ef4444 68%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, #fecaca 58%, transparent);
}
.${BUTTON_CLASS}[data-tone="success"] {
    color: #ecfdf5;
    background: color-mix(in srgb, #22c55e 58%, transparent);
}
.${BUTTON_CLASS}[data-pending="true"]::after {
    content: "";
    position: absolute;
    top: -1px;
    right: -1px;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: #facc15;
    box-shadow: 0 0 0 1px var(--tp-base-background-color, #202020);
}
`;
    document.head.appendChild(style);
}

function readDynamic<T>(value: DynamicValue<T>): T {
    return typeof value === "function" ? (value as () => T)() : value;
}

function scheduleLayout(state: PaneHeaderState) {
    if (state.layoutFrame !== 0) return;
    const apply = () => {
        state.layoutFrame = 0;
        const width = Math.ceil(state.container.getBoundingClientRect().width);
        state.root.style.setProperty("--tp-pane-header-actions-width", `${width}px`);
    };
    if (typeof requestAnimationFrame === "function") {
        state.layoutFrame = requestAnimationFrame(apply);
    } else {
        apply();
    }
}

function sortActions(state: PaneHeaderState) {
    [...state.actions.values()]
        .sort((a, b) => (a.options.order ?? 0) - (b.options.order ?? 0))
        .forEach((record) => state.container.appendChild(record.button));
    scheduleLayout(state);
}

function ensureState(pane: Pane): PaneHeaderState | null {
    const existing = states.get(pane);
    if (existing) return existing;
    if (typeof document === "undefined") return null;
    const root = pane.element instanceof HTMLElement ? pane.element : null;
    if (!root) return null;

    ensureStyle();
    root.classList.add(ROOT_CLASS);
    const container = document.createElement("div");
    container.className = CONTAINER_CLASS;
    root.appendChild(container);

    const state: PaneHeaderState = {
        root,
        container,
        actions: new Map(),
        resizeObserver: null,
        layoutFrame: 0,
    };
    if (typeof ResizeObserver !== "undefined") {
        state.resizeObserver = new ResizeObserver(() => scheduleLayout(state));
        state.resizeObserver.observe(container);
    }
    states.set(pane, state);
    scheduleLayout(state);
    return state;
}

export function addTweakpanePaneHeaderAction(
    options: TweakpanePaneHeaderActionOptions,
): TweakpanePaneHeaderActionHandle | null {
    const state = ensureState(options.pane);
    if (!state) return null;

    state.actions.get(options.id)?.button.remove();
    state.actions.delete(options.id);

    const button = document.createElement("button");
    button.type = "button";
    button.className = BUTTON_CLASS;
    button.dataset.actionId = options.id;
    button.dataset.wide = options.wide === false ? "false" : "true";

    const stopHeaderToggle = (event: Event) => {
        event.preventDefault();
        event.stopPropagation();
    };
    button.addEventListener("pointerdown", stopHeaderToggle);
    button.addEventListener("mousedown", stopHeaderToggle);
    button.addEventListener("dblclick", stopHeaderToggle);
    button.addEventListener("click", (event) => {
        stopHeaderToggle(event);
        void options.onClick();
    });

    const record: HeaderActionRecord = { options, button };
    state.actions.set(options.id, record);

    const refresh = () => {
        const label = readDynamic(options.label);
        const tooltip = readDynamic(options.tooltip);
        const tone = options.tone ? readDynamic(options.tone) : "default";
        const pressed = options.pressed?.();
        button.textContent = label;
        button.title = tooltip;
        button.setAttribute("aria-label", tooltip);
        button.dataset.tone = tone;
        button.dataset.pending = options.pending?.() === true ? "true" : "false";
        if (typeof pressed === "boolean") button.setAttribute("aria-pressed", String(pressed));
        else button.removeAttribute("aria-pressed");
        scheduleLayout(state);
    };

    const dispose = () => {
        if (state.actions.get(options.id)?.button !== button) return;
        state.actions.delete(options.id);
        button.remove();
        sortActions(state);
    };

    refresh();
    sortActions(state);
    return { element: button, refresh, dispose };
}

export function disposeTweakpanePaneHeaderActions(pane: Pane | null | undefined) {
    if (!pane) return;
    const state = states.get(pane);
    if (!state) return;
    if (state.layoutFrame !== 0 && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(state.layoutFrame);
    }
    state.resizeObserver?.disconnect();
    state.container.remove();
    state.root.classList.remove(ROOT_CLASS);
    state.root.style.removeProperty("--tp-pane-header-actions-width");
    states.delete(pane);
}
