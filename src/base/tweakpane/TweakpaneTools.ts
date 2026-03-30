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

const DESC_MODULE_STYLE_ID = "tp-desc-module-style";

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
`;
    document.head.appendChild(style);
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
    title = "ⓘ",
    expanded = false,
}: {
    folder: FolderApi;
    items: ConfigDescriptionItem[];
    title?: string;
    expanded?: boolean;
}) {
    const infoFolder = folder.addFolder({
        // Компактный сворачиваемый модуль описания.
        title,
        expanded,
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

    return infoFolder;
}
