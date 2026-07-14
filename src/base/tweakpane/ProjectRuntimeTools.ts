import type { FpsGraphBladeApi } from "../../../libs-extend/plugin-essentials-main/src";
import {
    ProjectPerformanceOverlay,
    ProjectRendererStats,
} from "./ProjectPerformanceOverlay";
import DevReloadGate from "../dev/DevReloadGate";
import {
    addConfigDescriptionList,
    addConfigFieldHelpOverlay,
} from "./TweakpaneTools";
import {
    BASE_TOOLS_FIELDS,
    BASE_TOOLS_INFO,
} from "../BaseGuiMeta";

type ProjectRuntimeOptions = {
    gui: any;
    mainKey: string | null;
    projectSettingsFilePath?: string | null;
    deleteSiteData?: () => unknown;
    getProjectSettingsLabel?: () => string;
    getSaves: () => string;
};

export type ProjectRuntimeCopyPayload = {
    title: string;
    getValue: () => unknown;
};

export type ProjectRuntimeMonitor = {
    model: Record<string, any>;
    key: string;
    label?: string;
    format?: (value: any) => string;
};

export type ProjectRuntimeToolsParams = {
    parent?: any;
    title?: string;
    expanded?: boolean;
    copyPayloads?: ProjectRuntimeCopyPayload[];
    monitors?: ProjectRuntimeMonitor[];
    fullscreenTarget?: HTMLElement | null;
    showProjectActions?: boolean;
    showSiteCleanup?: boolean;
    getRendererStats?: () => ProjectRendererStats | null;
};

export type ProjectRuntimeFrameStats = {
    fps: number;
    frameMs: number;
};

export class ProjectRuntimeTools {
    readonly stats: ProjectRuntimeFrameStats = {
        fps: 60,
        frameMs: 16.67,
    };

    private _fpsGraph: FpsGraphBladeApi | null = null;
    private _performanceOverlay: ProjectPerformanceOverlay | null = null;
    private readonly _performanceUi = { enabled: false };
    private _getRendererStats: (() => ProjectRendererStats | null) | null = null;
    private _toolsFolder: any = null;
    private _toolsParent: any = null;
    private _fpsGraphFrameActive = false;
    private _frameMsSmoothed = 16.67;
    private _devReloadGate: DevReloadGate | null = null;

    constructor(private readonly _options: ProjectRuntimeOptions) { }

    initGui(params: ProjectRuntimeToolsParams = {}) {
        const parent = params.parent ?? this._options.gui;
        this._devReloadGate?.dispose();
        this._devReloadGate = null;
        if (DevReloadGate.isEnabled()) {
            this._devReloadGate = new DevReloadGate();
            this._devReloadGate.attach(parent);
        }

        this._toolsParent = parent;
        const folder = this._toolsFolder = parent.addFolder({
            title: params.title ?? "Tools",
            expanded: params.expanded ?? false,
        });

        this._performanceOverlay?.dispose();
        this._performanceOverlay = new ProjectPerformanceOverlay(this._options.mainKey);
        this._performanceUi.enabled = this._performanceOverlay.visible;
        this._getRendererStats = params.getRendererStats ?? null;
        const performanceEnabled = folder.addInput(this._performanceUi, "enabled", {
            label: "enabled",
        }).on("change", () => {
            this._performanceOverlay?.setVisible(this._performanceUi.enabled);
        });

        this._fpsGraph = folder.addBlade({
            view: "fpsgraph",
            label: "fpsgraph",
            lineCount: 2,
        }) as FpsGraphBladeApi;
        const fpsMonitor = folder.addMonitor(this.stats, "fps", {
            label: "fps",
            format: (value: number) => Number(value || 0).toFixed(0),
        });
        const frameMsMonitor = folder.addMonitor(this.stats, "frameMs", {
            label: "frameMs",
            format: (value: number) => Number(value || 0).toFixed(2),
        });

        params.monitors?.forEach((monitor) => {
            const options: Record<string, any> = { label: monitor.label ?? monitor.key };
            if (monitor.format) options.format = monitor.format;
            folder.addMonitor(monitor.model, monitor.key, options);
        });

        addConfigDescriptionList({
            folder,
            items: BASE_TOOLS_INFO,
        });
        addConfigFieldHelpOverlay({
            folder,
            title: "Показатели инструментов проекта",
            fields: [
                { api: performanceEnabled, ...BASE_TOOLS_FIELDS.enabled },
                { api: fpsMonitor, ...BASE_TOOLS_FIELDS.fps },
                { api: frameMsMonitor, ...BASE_TOOLS_FIELDS.frameMs },
            ],
        });

        if (params.showProjectActions !== false) {
            folder.addButton({ title: "Copy project JSON" }).on("click", () => {
                void this.copyProjectJson();
            });
            folder.addButton({ title: "Save project JSON" }).on("click", () => {
                void this.saveProjectJson();
            });
        }

        params.copyPayloads?.forEach((payload) => {
            folder.addButton({ title: payload.title }).on("click", () => {
                void this.copyPayload(payload.title, payload.getValue, false);
            });
        });

        const fullscreenTarget = params.fullscreenTarget ?? document.documentElement;
        folder.addButton({ title: "Fullscreen" }).on("click", () => {
            void this.toggleFullscreen(fullscreenTarget);
        });

        if (params.showSiteCleanup !== false && this._options.deleteSiteData) {
            folder.addButton({ title: "Delete all Soulmine data" }).on("click", () => {
                this._options.deleteSiteData?.();
            });
        }

        return folder;
    }

    beginFrame(delta?: number) {
        const rootVisible = this._options.gui?.hidden !== true
            && this._options.gui?.expanded !== false;
        const parentVisible = this._toolsParent === this._options.gui
            || this._toolsParent?.expanded !== false;
        this._fpsGraphFrameActive = this._toolsFolder?.expanded === true
            && parentVisible
            && rootVisible;
        if (this._fpsGraphFrameActive) this._fpsGraph?.begin?.();
        if (typeof delta === "number") this.updateFrameDelta(delta);
        return this.stats;
    }

    updateFrameDelta(delta: number) {
        const frameMs = Math.max(0.001, Math.min(delta, 1)) * 1000;
        this._frameMsSmoothed += (frameMs - this._frameMsSmoothed) * 0.12;
        this.stats.frameMs = this._frameMsSmoothed;
        this.stats.fps = this._frameMsSmoothed > 0 ? 1000 / this._frameMsSmoothed : 0;
        this._performanceOverlay?.update(this.stats, this._getRendererStats?.() ?? null);
        return this.stats;
    }

    endFrame() {
        if (this._fpsGraphFrameActive) this._fpsGraph?.end?.();
        this._fpsGraphFrameActive = false;
        return this.stats;
    }

    dispose() {
        this._devReloadGate?.dispose();
        this._devReloadGate = null;
        this._performanceOverlay?.dispose();
        this._performanceOverlay = null;
        this._fpsGraph = null;
        this._toolsFolder = null;
        this._toolsParent = null;
        this._getRendererStats = null;
    }

    private async copyProjectJson() {
        await this.copyPayload("project JSON", () => this._options.getSaves(), true);
    }

    private async saveProjectJson() {
        const text = this.serialize(this._options.getSaves());
        const path = this.getSettingsPath();
        const fileName = path?.split(/[\\/]/).pop() || "project-settings.json";
        const picker = (window as any).showSaveFilePicker;

        try {
            if (typeof picker === "function") {
                const handle = await picker({
                    suggestedName: fileName,
                    types: [{ description: "JSON", accept: { "application/json": [".json"] } }],
                });
                const writable = await handle.createWritable();
                await writable.write(text);
                await writable.close();
            } else {
                const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
                const link = document.createElement("a");
                link.href = url;
                link.download = fileName;
                link.click();
                URL.revokeObjectURL(url);
            }
            this.showPathMessage("Настройки сохранены.", path);
        } catch (error) {
            if ((error as any)?.name !== "AbortError") {
                console.error("[Project Tools] Cannot save project JSON", error);
            }
        }
    }

    private async copyPayload(title: string, getValue: () => unknown, showPath: boolean) {
        const text = this.serialize(getValue());
        const key = this._options.mainKey ? ` ${this._options.mainKey}` : "";
        console.log(`[Project Tools${key}] ${title}`, text);
        try {
            await navigator.clipboard?.writeText(text);
            if (showPath) this.showPathMessage("Настройки скопированы.", this.getSettingsPath());
        } catch (error) {
            console.error("[Project Tools] Cannot copy JSON", error);
        }
    }

    private getSettingsPath() {
        const path = String(this._options.projectSettingsFilePath || "").trim();
        return path || null;
    }

    private showPathMessage(title: string, path: string | null) {
        const project = this._options.getProjectSettingsLabel?.() || this._options.mainKey || "Project";
        const location = path
            ? `\n\nШтатный файл проекта:\n${path}`
            : "\n\nПуть штатного JSON для этого проекта пока не настроен.";
        window.alert(`${title}\n${project}${location}`);
    }

    private async toggleFullscreen(target: HTMLElement) {
        if (document.fullscreenElement) {
            await document.exitFullscreen?.();
            return;
        }
        await target.requestFullscreen?.();
    }

    private serialize(value: unknown) {
        if (typeof value === "string") return value;
        const json = JSON.stringify(value, null, 2);
        return json ?? String(value);
    }
}
