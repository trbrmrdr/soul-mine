import type { FolderApi } from "tweakpane";

import { registerTweakpaneSerializableValue } from "./TweakpaneFolderClipboard";
import "./TweakpaneThemeColorPair.scss";

export type TweakpaneThemeColorName = "dark" | "light";

export type TweakpaneThemeColorPairValue = Readonly<{
    dark: string;
    light: string;
}>;

export type TweakpaneThemeColorPairControl = Readonly<{
    element: HTMLElement;
    refresh(): void;
    dispose(): void;
}>;

export type TweakpaneThemeColorPairOptions = Readonly<{
    folder: FolderApi;
    label: string;
    serializationKey?: string;
    getValue: () => TweakpaneThemeColorPairValue;
    onInput?: (theme: TweakpaneThemeColorName, value: string) => void;
    onChange: (theme: TweakpaneThemeColorName, value: string) => void;
    disabled?: () => boolean;
}>;

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function normalizeHexColor(value: unknown, fallback = "#000000"): string {
    const candidate = String(value ?? "").trim();
    return HEX_COLOR.test(candidate) ? candidate.toLowerCase() : fallback;
}

/**
 * Два theme-варианта одного canonical цвета в одной строке TP-меню.
 * Package владеет DOM и lifecycle; host передаёт только чтение и общий
 * preview/commit path своего config owner-а.
 */
export function addTweakpaneThemeColorPair(
    options: TweakpaneThemeColorPairOptions,
): TweakpaneThemeColorPairControl | null {
    if (typeof document === "undefined") return null;

    const api = (options.folder as any).addBlade({
        view: "text",
        label: options.label,
        value: "",
        parse: (value: unknown) => String(value ?? ""),
    } as any);
    const root = api?.element instanceof HTMLElement ? api.element : null;
    const valueHost = root?.querySelector(":scope > .tp-lblv_v") as HTMLElement | null;
    if (root === null || valueHost === null) {
        try {
            (options.folder as any).remove(api);
        } catch (_) {
            root?.remove();
        }
        return null;
    }

    root.classList.add("tp-menu-theme-color-pair");
    valueHost.innerHTML = "";
    const ownerDocument = root.ownerDocument;
    const controls = new Map<TweakpaneThemeColorName, {
        wrapper: HTMLLabelElement;
        color: HTMLInputElement;
        text: HTMLInputElement;
    }>();
    const listeners: Array<() => void> = [];
    let disposed = false;

    const listen = <TEvent extends keyof HTMLElementEventMap>(
        element: HTMLElement,
        type: TEvent,
        listener: (event: HTMLElementEventMap[TEvent]) => void,
    ): void => {
        element.addEventListener(type, listener as EventListener);
        listeners.push(() => element.removeEventListener(type, listener as EventListener));
    };

    const readPair = (): TweakpaneThemeColorPairValue => {
        const value = options.getValue();
        return {
            dark: normalizeHexColor(value.dark),
            light: normalizeHexColor(value.light, "#ffffff"),
        };
    };
    const serializableKey = options.serializationKey?.trim() || options.label;
    const serializableModel: Record<string, TweakpaneThemeColorPairValue> = {
        [serializableKey]: readPair(),
    };
    const unregisterSerializable = registerTweakpaneSerializableValue(
        options.folder,
        serializableModel,
        serializableKey,
    );

    const emit = (
        phase: "input" | "change",
        theme: TweakpaneThemeColorName,
        rawValue: string,
    ): void => {
        if (options.disabled?.() === true) return;
        const value = normalizeHexColor(rawValue, "");
        if (!value) return;
        const control = controls.get(theme);
        if (control !== undefined) {
            control.color.value = value;
            if (control.text.value !== value) control.text.value = value;
        }
        if (phase === "input") options.onInput?.(theme, value);
        else options.onChange(theme, value);
    };

    (["dark", "light"] as const).forEach((theme) => {
        const wrapper = ownerDocument.createElement("label");
        wrapper.className = "tp-menu-theme-color-pair__variant";
        wrapper.dataset.theme = theme;
        wrapper.title = theme === "dark" ? "Dark · Тёмная тема" : "Light · Светлая тема";

        const marker = ownerDocument.createElement("span");
        marker.className = "tp-menu-theme-color-pair__marker";
        marker.textContent = theme === "dark" ? "D" : "L";
        marker.setAttribute("aria-hidden", "true");

        const color = ownerDocument.createElement("input");
        color.className = "tp-menu-theme-color-pair__swatch";
        color.type = "color";
        color.setAttribute("aria-label", wrapper.title);

        const text = ownerDocument.createElement("input");
        text.className = "tp-menu-theme-color-pair__hex";
        text.type = "text";
        text.inputMode = "text";
        text.autocomplete = "off";
        text.spellcheck = false;
        text.maxLength = 7;
        text.setAttribute("aria-label", `${wrapper.title}: HEX`);

        wrapper.append(marker, color, text);
        valueHost.append(wrapper);
        controls.set(theme, { wrapper, color, text });

        listen(color, "input", () => emit("input", theme, color.value));
        listen(color, "change", () => emit("change", theme, color.value));
        listen(text, "input", () => {
            const candidate = text.value.trim();
            text.classList.toggle("is-invalid", !HEX_COLOR.test(candidate));
            if (HEX_COLOR.test(candidate)) emit("input", theme, candidate);
        });
        listen(text, "change", () => {
            if (HEX_COLOR.test(text.value.trim())) {
                emit("change", theme, text.value);
            } else {
                refresh();
            }
        });
        listen(text, "keydown", (event) => {
            if (event.key === "Enter") {
                event.preventDefault();
                text.blur();
            } else if (event.key === "Escape") {
                event.preventDefault();
                refresh();
                text.blur();
            }
        });
    });

    function refresh(): void {
        if (disposed) return;
        const pair = readPair();
        const disabled = options.disabled?.() === true;
        serializableModel[serializableKey] = pair;
        (["dark", "light"] as const).forEach((theme) => {
            const control = controls.get(theme);
            if (control === undefined) return;
            const value = pair[theme];
            control.color.disabled = disabled;
            control.text.disabled = disabled;
            control.wrapper.classList.toggle("is-disabled", disabled);
            control.text.classList.remove("is-invalid");
            control.color.value = value;
            if (ownerDocument.activeElement !== control.text) control.text.value = value;
        });
    }

    refresh();
    return {
        element: root,
        refresh,
        dispose: () => {
            if (disposed) return;
            disposed = true;
            listeners.splice(0).forEach((dispose) => dispose());
            unregisterSerializable();
            try {
                (options.folder as any).remove(api);
            } catch (_) {
                root.remove();
            }
        },
    };
}
