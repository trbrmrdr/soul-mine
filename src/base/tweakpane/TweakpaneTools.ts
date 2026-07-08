import { FolderApi } from "tweakpane";
import {
    Curve4,
    CurvePresetName,
    CURVE_PRESETS,
    cloneCurve,
    curveFromUnknown,
} from "./MotionCurve";

export type Curve4Like = Curve4;

export type CustomBezierControl = {
    sync: () => void;
};

type CustomBezierOptions = {
    folder: FolderApi;
    model: Record<string, any>;
    curveKey: string;
    presetKey: string;
    labelPreset?: string;
    labelCurve?: string;
    curveOptions?: Record<string, CurvePresetName>;
    onChange: () => void;
};

export type ConfigDescriptionItem = {
    name: string;
    desc: string;
};

export type MonitorListItem = {
    key: string;
    label?: string;
    format?: (value: any) => string;
    view?: "graph";
    min?: number;
    max?: number;
};

const DESC_MODULE_STYLE_ID = "tp-desc-module-style";
const DESC_INLINE_PARENT_CLASS = "tp-desc-parent-inline";
const DESC_INLINE_TOGGLE_CLASS = "tp-desc-inline-toggle";
const DESC_INLINE_TOGGLE_ACTIVE_CLASS = "tp-desc-inline-toggle-active";
const DESC_INLINE_FOLDER_CLASS = "tp-desc-inline-folder";
const DEBUG_INLINE_PARENT_CLASS = "tp-debug-parent-inline";
const DEBUG_INLINE_TOGGLE_CLASS = "tp-debug-inline-toggle";
const DEBUG_INLINE_TOGGLE_ACTIVE_CLASS = "tp-debug-inline-toggle-active";
const RESET_INLINE_PARENT_CLASS = "tp-reset-parent-inline";
const RESET_INLINE_TOGGLE_CLASS = "tp-reset-inline-toggle";

function ensureDescModuleStyle() {
    if (typeof document === "undefined") return;
    if (document.getElementById(DESC_MODULE_STYLE_ID)) return;

    const style = document.createElement("style");
    style.id = DESC_MODULE_STYLE_ID;
    style.textContent = `
.tp-desc-module {
    width: 100%;
    box-sizing: border-box;
}
.tp-desc-body {
    width: 100%;
    box-sizing: border-box;
    padding: 4px 6px;
    border-radius: 4px;
    background: var(--tp-monitor-background-color, rgba(0, 0, 0, 0.2));
    color: var(--tp-monitor-foreground-color, rgba(187, 188, 196, 0.85));
    line-height: 1.25;
    overflow: hidden;
}
.tp-desc-row {
    width: 100%;
    box-sizing: border-box;
    white-space: normal;
    word-break: break-word;
    overflow-wrap: anywhere;
    margin: 0 0 4px 0;
}
.tp-desc-row:last-child {
    margin-bottom: 0;
}
.tp-desc-name {
    font-weight: 800;
    color: #4a4a4a;
}
.tp-desc-sep,
.tp-desc-text {
    font-weight: 400;
}
.tp-desc-hide-label.tp-lblv {
    display: block;
}
.tp-desc-hide-label .tp-lblv_l {
    display: none !important;
}
.tp-desc-hide-label .tp-lblv_v {
    width: 100% !important;
    max-width: 100% !important;
    flex: 1 1 auto !important;
}
.tp-desc-parent-inline {
    position: relative;
}
.tp-desc-parent-inline > .tp-fldv_b > .tp-fldv_t {
    padding-right: 42px;
}
.tp-debug-parent-inline > .tp-fldv_b > .tp-fldv_t {
    padding-right: 42px;
}
.tp-reset-parent-inline > .tp-fldv_b > .tp-fldv_t {
    padding-right: 42px;
}
.tp-desc-parent-inline.tp-debug-parent-inline > .tp-fldv_b > .tp-fldv_t {
    padding-right: 66px;
}
.tp-desc-parent-inline.tp-reset-parent-inline > .tp-fldv_b > .tp-fldv_t,
.tp-debug-parent-inline.tp-reset-parent-inline > .tp-fldv_b > .tp-fldv_t {
    padding-right: 66px;
}
.tp-desc-parent-inline.tp-debug-parent-inline.tp-reset-parent-inline > .tp-fldv_b > .tp-fldv_t {
    padding-right: 90px;
}
.tp-desc-inline-toggle {
    position: absolute;
    top: 3px;
    right: 18px;
    z-index: 2;
    width: 18px;
    height: 18px;
    padding: 0;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--tp-label-foreground-color, rgba(187, 188, 196, 0.75));
    font-size: 11px;
    font-weight: 700;
    line-height: 18px;
    text-align: center;
    cursor: pointer;
    opacity: 0.78;
    transition:
        opacity 0.15s ease,
        background-color 0.15s ease,
        color 0.15s ease;
}
.tp-debug-inline-toggle {
    position: absolute;
    top: 3px;
    right: 40px;
    z-index: 2;
    width: 18px;
    height: 18px;
    padding: 0;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--tp-label-foreground-color, rgba(187, 188, 196, 0.75));
    font-size: 11px;
    font-weight: 700;
    line-height: 18px;
    text-align: center;
    cursor: pointer;
    opacity: 0.78;
    transition:
        opacity 0.15s ease,
        background-color 0.15s ease,
        color 0.15s ease;
}
.tp-reset-inline-toggle {
    position: absolute;
    top: 3px;
    right: 62px;
    z-index: 2;
    width: 18px;
    height: 18px;
    padding: 0;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--tp-label-foreground-color, rgba(187, 188, 196, 0.75));
    font-size: 12px;
    font-weight: 700;
    line-height: 18px;
    text-align: center;
    cursor: pointer;
    opacity: 0.78;
    transition:
        opacity 0.15s ease,
        background-color 0.15s ease,
        color 0.15s ease;
}
.tp-debug-parent-inline:not(.tp-desc-parent-inline) .tp-debug-inline-toggle {
    right: 18px;
}
.tp-reset-parent-inline:not(.tp-desc-parent-inline):not(.tp-debug-parent-inline) .tp-reset-inline-toggle {
    right: 18px;
}
.tp-reset-parent-inline.tp-desc-parent-inline:not(.tp-debug-parent-inline) .tp-reset-inline-toggle,
.tp-reset-parent-inline.tp-debug-parent-inline:not(.tp-desc-parent-inline) .tp-reset-inline-toggle {
    right: 40px;
}
.tp-desc-inline-toggle:hover,
.tp-desc-inline-toggle:focus-visible,
.tp-debug-inline-toggle:hover,
.tp-debug-inline-toggle:focus-visible,
.tp-reset-inline-toggle:hover,
.tp-reset-inline-toggle:focus-visible {
    background: var(--tp-button-background-color, rgba(255, 255, 255, 0.08));
    color: var(--tp-button-foreground-color, rgba(255, 255, 255, 0.95));
    opacity: 1;
    outline: none;
}
.tp-desc-inline-toggle-active {
    background: var(--tp-button-background-color, rgba(255, 255, 255, 0.08));
    color: var(--tp-button-foreground-color, rgba(255, 255, 255, 0.95));
    opacity: 1;
}
.tp-debug-inline-toggle-active {
    background: var(--tp-button-background-color, rgba(255, 255, 255, 0.08));
    color: #30e3ff;
    opacity: 1;
}
.tp-desc-inline-folder > .tp-fldv_b,
.tp-desc-inline-folder > .tp-fldv_i {
    display: none !important;
}
.tp-desc-inline-folder > .tp-fldv_c {
    padding-left: 0 !important;
}
`;
    document.head.appendChild(style);
}

function getFolderRootElement(folder: FolderApi) {
    const rootEl = folder.element;
    return rootEl instanceof HTMLElement ? rootEl : null;
}

function getFolderHeaderButton(folder: FolderApi) {
    const buttonEl = (folder as any)?.controller_?.view?.buttonElement;
    return buttonEl instanceof HTMLButtonElement ? buttonEl : null;
}

function isResettableObject(value: any) {
    return value != null
        && typeof value === "object"
        && !Array.isArray(value)
        && typeof value.clone !== "function";
}

function cloneConfigValue(value: any): any {
    if (Array.isArray(value)) {
        return value.map((item) => cloneConfigValue(item));
    }
    if (value && typeof value.clone === "function") {
        try {
            return value.clone();
        } catch (_) {
            // noop
        }
    }
    if (isResettableObject(value)) {
        const out: Record<string, any> = {};
        Object.keys(value).forEach((key) => {
            out[key] = cloneConfigValue(value[key]);
        });
        return out;
    }
    return value;
}

function resetConfigInPlace(target: Record<string, any>, defaults: Record<string, any>) {
    Object.keys(defaults).forEach((key) => {
        const nextValue = defaults[key];
        const currentValue = target[key];
        if (isResettableObject(nextValue) && isResettableObject(currentValue)) {
            resetConfigInPlace(currentValue, nextValue);
            return;
        }
        target[key] = cloneConfigValue(nextValue);
    });
}

function attachInlineDescriptionToggle({
    folder,
    infoFolder,
    title,
}: {
    folder: FolderApi;
    infoFolder: FolderApi;
    title: string;
}) {
    if (typeof document === "undefined") return false;

    const parentRootEl = getFolderRootElement(folder);
    const parentButtonEl = getFolderHeaderButton(folder);
    const infoRootEl = getFolderRootElement(infoFolder);
    if (!parentRootEl || !parentButtonEl || !infoRootEl) {
        return false;
    }

    parentRootEl.classList.add(DESC_INLINE_PARENT_CLASS);
    infoRootEl.classList.add(DESC_INLINE_FOLDER_CLASS);

    const existingToggle = Array.from(parentRootEl.children).find((child) => {
        return child instanceof HTMLButtonElement && child.classList.contains(DESC_INLINE_TOGGLE_CLASS);
    }) as HTMLButtonElement | undefined;
    if (existingToggle) {
        existingToggle.remove();
    }

    const toggleEl = document.createElement("button");
    toggleEl.type = "button";
    toggleEl.className = DESC_INLINE_TOGGLE_CLASS;
    toggleEl.textContent = title;
    toggleEl.title = "Description";
    toggleEl.setAttribute("aria-label", "Description");

    const syncToggleState = () => {
        const expanded = infoFolder.expanded === true;
        toggleEl.classList.toggle(DESC_INLINE_TOGGLE_ACTIVE_CLASS, expanded);
        toggleEl.setAttribute("aria-pressed", expanded ? "true" : "false");
    };

    const stopHeaderToggle = (ev: Event) => {
        ev.preventDefault();
        ev.stopPropagation();
    };

    toggleEl.addEventListener("mousedown", stopHeaderToggle);
    toggleEl.addEventListener("dblclick", stopHeaderToggle);
    toggleEl.addEventListener("click", (ev) => {
        stopHeaderToggle(ev);
        infoFolder.expanded = !infoFolder.expanded;
        syncToggleState();
    });
    toggleEl.addEventListener("keydown", (ev) => {
        if (ev.key !== "Enter" && ev.key !== " ") return;
        stopHeaderToggle(ev);
        infoFolder.expanded = !infoFolder.expanded;
        syncToggleState();
    });

    infoFolder.on("fold", () => {
        syncToggleState();
    });

    syncToggleState();
    parentRootEl.appendChild(toggleEl);
    return true;
}

export function addConfigResetButton({
    folder,
    target,
    getDefaults,
    title = "↺",
    tooltip = "Reset group to defaults",
    onReset,
}: {
    folder: FolderApi;
    target: Record<string, any>;
    getDefaults: () => Record<string, any>;
    title?: string;
    tooltip?: string;
    onReset?: (defaults: Record<string, any>) => void;
}) {
    ensureDescModuleStyle();
    if (typeof document === "undefined") {
        return false;
    }

    const parentRootEl = getFolderRootElement(folder);
    const parentButtonEl = getFolderHeaderButton(folder);
    if (!parentRootEl || !parentButtonEl) {
        return false;
    }

    parentRootEl.classList.add(RESET_INLINE_PARENT_CLASS);

    const existingToggle = Array.from(parentRootEl.children).find((child) => {
        return child instanceof HTMLButtonElement && child.classList.contains(RESET_INLINE_TOGGLE_CLASS);
    }) as HTMLButtonElement | undefined;
    if (existingToggle) {
        existingToggle.remove();
    }

    const toggleEl = document.createElement("button");
    toggleEl.type = "button";
    toggleEl.className = RESET_INLINE_TOGGLE_CLASS;
    toggleEl.textContent = title;
    toggleEl.title = tooltip;
    toggleEl.setAttribute("aria-label", tooltip);

    const refreshFolder = () => {
        try {
            (folder as any)?.refresh?.();
        } catch (_) {
            // noop
        }
    };

    const reset = () => {
        const defaults = getDefaults();
        resetConfigInPlace(target, defaults);
        onReset?.(defaults);
        refreshFolder();
    };

    const stopHeaderToggle = (ev: Event) => {
        ev.preventDefault();
        ev.stopPropagation();
    };

    toggleEl.addEventListener("mousedown", stopHeaderToggle);
    toggleEl.addEventListener("dblclick", stopHeaderToggle);
    toggleEl.addEventListener("click", (ev) => {
        stopHeaderToggle(ev);
        reset();
    });
    toggleEl.addEventListener("keydown", (ev) => {
        if (ev.key !== "Enter" && ev.key !== " ") return;
        stopHeaderToggle(ev);
        reset();
    });

    parentRootEl.appendChild(toggleEl);
    return true;
}

export function addConfigDebugToggle({
    folder,
    model,
    key,
    title = "D",
    tooltip = "Debug preview",
    onChange,
}: {
    folder: FolderApi;
    model: Record<string, any>;
    key: string;
    title?: string;
    tooltip?: string;
    onChange?: (enabled: boolean) => void;
}) {
    ensureDescModuleStyle();
    if (typeof document === "undefined") {
        return false;
    }

    const parentRootEl = getFolderRootElement(folder);
    const parentButtonEl = getFolderHeaderButton(folder);
    if (!parentRootEl || !parentButtonEl) {
        return false;
    }

    parentRootEl.classList.add(DEBUG_INLINE_PARENT_CLASS);

    const existingToggle = Array.from(parentRootEl.children).find((child) => {
        return child instanceof HTMLButtonElement && child.classList.contains(DEBUG_INLINE_TOGGLE_CLASS);
    }) as HTMLButtonElement | undefined;
    if (existingToggle) {
        existingToggle.remove();
    }

    const toggleEl = document.createElement("button");
    toggleEl.type = "button";
    toggleEl.className = DEBUG_INLINE_TOGGLE_CLASS;
    toggleEl.textContent = title;
    toggleEl.title = tooltip;
    toggleEl.setAttribute("aria-label", tooltip);

    const syncToggleState = () => {
        const enabled = model[key] === true;
        toggleEl.classList.toggle(DEBUG_INLINE_TOGGLE_ACTIVE_CLASS, enabled);
        toggleEl.setAttribute("aria-pressed", enabled ? "true" : "false");
    };

    const refreshFolder = () => {
        try {
            (folder as any)?.refresh?.();
        } catch (_) {
            // noop
        }
    };

    const toggle = () => {
        model[key] = model[key] !== true;
        onChange?.(model[key] === true);
        refreshFolder();
        syncToggleState();
    };

    const stopHeaderToggle = (ev: Event) => {
        ev.preventDefault();
        ev.stopPropagation();
    };

    toggleEl.addEventListener("mousedown", stopHeaderToggle);
    toggleEl.addEventListener("dblclick", stopHeaderToggle);
    toggleEl.addEventListener("click", (ev) => {
        stopHeaderToggle(ev);
        toggle();
    });
    toggleEl.addEventListener("keydown", (ev) => {
        if (ev.key !== "Enter" && ev.key !== " ") return;
        stopHeaderToggle(ev);
        toggle();
    });

    try {
        (folder as any)?.on?.("change", () => {
            syncToggleState();
        });
    } catch (_) {
        // noop
    }

    syncToggleState();
    parentRootEl.appendChild(toggleEl);
    return true;
}

function toBladeValue(curve: Curve4Like, bladeApi: any) {
    const currentValue = bladeApi?.value;
    const ctor = currentValue?.constructor;
    if (typeof ctor === "function") {
        try {
            return new ctor(curve[0], curve[1], curve[2], curve[3]);
        } catch (_) {
            // noop
        }
    }
    return cloneCurve(curve);
}

function buildDefaultCurveOptions() {
    const options: Record<string, CurvePresetName> = {};
    Object.keys(CURVE_PRESETS).forEach((name) => {
        options[name] = name as CurvePresetName;
    });
    options.custom = "custom";
    return options;
}

export function addCustomBezierControl({
    folder,
    model,
    curveKey,
    presetKey,
    labelPreset = "curve_preset",
    labelCurve = "curve",
    curveOptions,
    onChange,
}: CustomBezierOptions): CustomBezierControl {
    const fallbackCurve = cloneCurve(CURVE_PRESETS.linear);
    const presetInput = folder.addInput(model, presetKey, {
        label: labelPreset,
        options: curveOptions ?? buildDefaultCurveOptions(),
    });

    const bladeApi = (folder as any).addBlade({
        view: "cubicbezier",
        value: cloneCurve(curveFromUnknown(model[curveKey], fallbackCurve)),
        expanded: false,
        label: labelCurve,
        picker: "inline",
    });

    const refreshPresetInput = () => {
        try {
            (presetInput as any)?.refresh?.();
        } catch (_) {
            // noop
        }
    };

    let muted = false;
    const runMuted = (cb: () => void) => {
        muted = true;
        try {
            cb();
        } finally {
            muted = false;
        }
    };

    const syncBlade = () => {
        const curve = curveFromUnknown(model[curveKey], fallbackCurve);
        model[curveKey] = curve;
        try {
            bladeApi.value = toBladeValue(curve, bladeApi);
        } catch (_) {
            // noop
        }
    };

    presetInput.on("change", (ev: any) => {
        const preset = String(ev?.value || "custom") as CurvePresetName;
        model[presetKey] = preset;

        if (preset !== "custom") {
            const presetCurve = CURVE_PRESETS[preset];
            if (presetCurve) {
                model[curveKey] = cloneCurve(presetCurve);
                runMuted(syncBlade);
            }
        }

        onChange();
    });

    bladeApi.on("change", (ev: any) => {
        if (muted) return;
        model[curveKey] = curveFromUnknown(ev?.value, model[curveKey] ?? fallbackCurve);
        model[presetKey] = "custom";
        refreshPresetInput();
        onChange();
    });

    return {
        sync() {
            runMuted(syncBlade);
            refreshPresetInput();
        },
    };
}

export function addConfigDescriptionList({
    folder,
    items,
    model,
    monitors,
    title = "ⓘ",
    expanded = false,
}: {
    folder: FolderApi;
    items: ConfigDescriptionItem[];
    model?: Record<string, any>;
    monitors?: MonitorListItem[];
    title?: string;
    expanded?: boolean;
}) {
    const infoFolder = folder.addFolder({
        // Компактный сворачиваемый модуль описания.
        title,
        expanded,
        index: 0,
    });

    ensureDescModuleStyle();

    const api = infoFolder.addBlade({
        view: "text",
        label: "",
        value: "",
        parse: (v: any) => String(v ?? ""),
    } as any);

    const rootEl = (api as any)?.element as HTMLElement | undefined;
    if (!rootEl || typeof document === "undefined") {
        return infoFolder;
    }

    rootEl.classList.add("tp-desc-hide-label");
    const valueHost = rootEl.querySelector(".tp-lblv_v") as HTMLElement | null;
    if (!valueHost) {
        return infoFolder;
    }
    valueHost.innerHTML = "";

    const body = document.createElement("div");
    body.className = "tp-desc-module tp-desc-body";

    items.forEach((item) => {
        const row = document.createElement("div");
        row.className = "tp-desc-row";

        const name = document.createElement("span");
        name.className = "tp-desc-name";
        name.textContent = item.name;

        const sep = document.createElement("span");
        sep.className = "tp-desc-sep";
        sep.textContent = " - ";

        const text = document.createElement("span");
        text.className = "tp-desc-text";
        text.textContent = item.desc;

        row.appendChild(name);
        row.appendChild(sep);
        row.appendChild(text);
        body.appendChild(row);
    });

    valueHost.appendChild(body);

    if (model && monitors && monitors.length > 0) {
        addMonitorList({
            folder: infoFolder,
            model,
            items: monitors,
        });
    }

    attachInlineDescriptionToggle({
        folder,
        infoFolder,
        title,
    });

    return infoFolder;
}

export function addMonitorList({
    folder,
    model,
    items,
}: {
    folder: FolderApi;
    model: Record<string, any>;
    items: MonitorListItem[];
}) {
    items.forEach((item) => {
        const params: Record<string, any> = {
            label: item.label ?? item.key,
        };
        if (item.view === "graph") {
            params.view = "graph";
            if (typeof item.min === "number") params.min = item.min;
            if (typeof item.max === "number") params.max = item.max;
        } else {
            params.readonly = true;
            if (typeof item.format === "function") {
                params.format = item.format;
            }
        }
        folder.addMonitor(model, item.key as any, params as any);
    });
}
