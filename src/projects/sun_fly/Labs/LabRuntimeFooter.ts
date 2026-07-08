import type { FpsGraphBladeApi } from "../../../../libs-extend/plugin-essentials-main/src";

type LabOptionsLike = {
    gui: any;
    mainKey: string | null;
    getSaves: () => string;
};

export type LabRuntimeCopyPayload = {
    title: string;
    getValue: () => unknown;
};

export type LabRuntimeMonitor = {
    model: Record<string, any>;
    key: string;
    label?: string;
    format?: (value: any) => string;
};

type LabRuntimeFooterParams = {
    title?: string;
    expanded?: boolean;
    copyPayloads?: LabRuntimeCopyPayload[];
    monitors?: LabRuntimeMonitor[];
};

export type LabRuntimeFrameStats = {
    fps: number;
    frameMs: number;
};

export class LabRuntimeFooter {
    readonly stats: LabRuntimeFrameStats = {
        fps: 60,
        frameMs: 16.67,
    };

    private readonly _options: LabOptionsLike;
    private _fpsGraph: FpsGraphBladeApi | null = null;
    private _frameMsSmoothed = 16.67;

    constructor(options: LabOptionsLike) {
        this._options = options;
    }

    initGui(params: LabRuntimeFooterParams = {}) {
        const folder = this._options.gui.addFolder({
            title: params.title ?? "Lab Runtime",
            expanded: params.expanded ?? true,
        });

        this._fpsGraph = folder.addBlade({
            view: "fpsgraph",
            label: "fpsgraph",
            lineCount: 2,
        }) as FpsGraphBladeApi;

        folder.addMonitor(this.stats, "fps", {
            label: "fps",
            format: (value: number) => Number(value || 0).toFixed(0),
        });
        folder.addMonitor(this.stats, "frameMs", {
            label: "frame_ms",
            format: (value: number) => Number(value || 0).toFixed(2),
        });

        params.monitors?.forEach((monitor) => {
            const monitorOptions: Record<string, any> = {
                label: monitor.label ?? monitor.key,
            };
            if (monitor.format) monitorOptions.format = monitor.format;
            folder.addMonitor(monitor.model, monitor.key, monitorOptions);
        });

        folder.addButton({ title: "console.log" }).on("click", () => {
            this._copyPayload("lab JSON", () => this._options.getSaves());
        });

        params.copyPayloads?.forEach((payload) => {
            folder.addButton({ title: payload.title }).on("click", () => {
                this._copyPayload(payload.title, payload.getValue);
            });
        });

        return folder;
    }

    beginFrame(delta?: number) {
        this._fpsGraph?.begin?.();
        if (typeof delta === "number") {
            this.updateFrameDelta(delta);
        }
        return this.stats;
    }

    updateFrameDelta(delta: number) {
        const frameMs = Math.max(0.001, Math.min(delta, 1)) * 1000;
        this._frameMsSmoothed += (frameMs - this._frameMsSmoothed) * 0.12;
        this.stats.frameMs = this._frameMsSmoothed;
        this.stats.fps = this._frameMsSmoothed > 0 ? 1000 / this._frameMsSmoothed : 0;
        return this.stats;
    }

    endFrame() {
        this._fpsGraph?.end?.();
        return this.stats;
    }

    private _copyPayload(title: string, getValue: () => unknown) {
        const value = getValue();
        const text = this._serialize(value);
        const key = this._options.mainKey ? ` ${this._options.mainKey}` : "";
        console.log(`[Lab Runtime${key}] ${title}`, text);
        navigator.clipboard?.writeText(text);
    }

    private _serialize(value: unknown) {
        if (typeof value === "string") return value;
        const json = JSON.stringify(value, null, 2);
        return json ?? String(value);
    }
}
