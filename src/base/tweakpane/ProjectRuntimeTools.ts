import type { FpsGraphBladeApi } from "../../../libs-extend/plugin-essentials-main/src";
import {
    ProjectPerformanceOverlay,
    ProjectRendererStats,
} from "./ProjectPerformanceOverlay";
import DevReloadGate from "../dev/DevReloadGate";
import {
    addTweakpanePaneHeaderAction,
    addConfigDescriptionList,
    addConfigFieldHelpOverlay,
} from "./TweakpaneTools";
import type { TweakpanePaneHeaderActionHandle } from "./TweakpaneTools";
import {
    BASE_TOOLS_FIELDS,
    BASE_TOOLS_INFO,
    PROJECT_SAVES_FIELDS,
    PROJECT_SAVES_INFO,
} from "../BaseGuiMeta";
import type { ProjectSaveCatalog } from "../settings/ProjectSaveCatalog";
import type {
    ProjectPresetTransitionRequestResult,
    ProjectPresetTransitionRuntime,
} from "../settings/transitions/ProjectPresetTransition";

type ProjectRuntimeOptions = {
    gui: any;
    mainKey: string | null;
    projectSettingsFilePath?: string | null;
    getProjectSaveCatalog?: () => ProjectSaveCatalog;
    getProjectSaveDirectoryPath?: () => string;
    getAppliedProjectSaveId?: () => string;
    loadProjectSave?: (saveId: string) => unknown;
    deleteSiteData?: () => unknown;
    getProjectSettingsLabel?: () => string;
    getSaves: () => unknown;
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
    renderer?: {
        info?: {
            render?: { calls?: number; triangles?: number; };
            memory?: { textures?: number; geometries?: number; };
        };
    } | null;
    getRendererStats?: () => ProjectRendererStats | null;
    presetTransition?: {
        request: (saveId: string) => ProjectPresetTransitionRequestResult;
        runtime: ProjectPresetTransitionRuntime;
    } | null;
};

export type ProjectRuntimeFrameStats = {
    fps: number;
    frameMs: number;
};

const standaloneBaseFolders = new WeakMap<object, any>();

function resolveRuntimeToolsParent(gui: any, requestedParent?: any) {
    if (requestedParent) return requestedParent;
    if (!gui?.addFolder || (typeof gui !== "object" && typeof gui !== "function")) return gui;

    const cached = standaloneBaseFolders.get(gui);
    if (cached) return cached;

    const folder = gui.addFolder({
        title: "Base",
        expanded: false,
    });
    standaloneBaseFolders.set(gui, folder);
    return folder;
}

function readRendererStats(renderer: ProjectRuntimeToolsParams["renderer"]): ProjectRendererStats | null {
    if (!renderer?.info) return null;
    return {
        calls: Number(renderer.info.render?.calls) || 0,
        triangles: Number(renderer.info.render?.triangles) || 0,
        textures: Number(renderer.info.memory?.textures) || 0,
        geometries: Number(renderer.info.memory?.geometries) || 0,
    };
}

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
    private _performanceBinding: any = null;
    private _performanceHeaderAction: TweakpanePaneHeaderActionHandle | null = null;
    private _copyHeaderAction: TweakpanePaneHeaderActionHandle | null = null;
    private _copyHeaderFeedback: "idle" | "success" | "error" = "idle";
    private _copyHeaderFeedbackTimer = 0;
    private readonly _saveUi = {
        selected: "",
        current: "",
        transitionState: "reload only",
        transitionCoverage: "Not inspected",
        transitionFallback: "",
        transitionProgress: 0,
    };
    private _saveCatalog: ProjectSaveCatalog | null = null;
    private _presetTransitionController: ProjectRuntimeToolsParams["presetTransition"] = null;

    constructor(private readonly _options: ProjectRuntimeOptions) { }

    initGui(params: ProjectRuntimeToolsParams = {}) {
        const parent = resolveRuntimeToolsParent(this._options.gui, params.parent);
        this._performanceHeaderAction?.dispose();
        this._performanceHeaderAction = null;
        this._performanceBinding = null;
        this._copyHeaderAction?.dispose();
        this._copyHeaderAction = null;
        this._clearCopyHeaderFeedback();
        this._devReloadGate?.dispose();
        this._devReloadGate = null;
        if (DevReloadGate.isEnabled()) {
            this._devReloadGate = new DevReloadGate();
            this._devReloadGate.attach(parent, this._options.gui);
        }

        this._toolsParent = parent;
        const folder = this._toolsFolder = parent.addFolder({
            title: params.title ?? "Tools",
            expanded: params.expanded ?? false,
        });

        this._performanceOverlay?.dispose();
        this._performanceOverlay = new ProjectPerformanceOverlay(this._options.mainKey);
        this._performanceUi.enabled = this._performanceOverlay.visible;
        this._getRendererStats = params.getRendererStats
            ?? (params.renderer ? () => readRendererStats(params.renderer) : null);
        const performanceEnabled = this._performanceBinding = folder.addInput(this._performanceUi, "enabled", {
            label: "enabled",
        }).on("change", () => {
            this.setPerformanceOverlayVisible(this._performanceUi.enabled);
        });

        this._performanceHeaderAction = addTweakpanePaneHeaderAction({
            pane: this._options.gui,
            id: "performance-overlay",
            label: "FPS",
            tooltip: () => this._performanceUi.enabled
                ? "Скрыть FPS и монитор производительности"
                : "Показать FPS и монитор производительности",
            tone: () => this._performanceUi.enabled ? "active" : "default",
            pressed: () => this._performanceUi.enabled,
            order: 15,
            onClick: () => {
                this.setPerformanceOverlayVisible(!this._performanceUi.enabled);
            },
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
            this._presetTransitionController = params.presetTransition ?? null;
            this.initProjectSaveGui(folder);

            this._copyHeaderAction = addTweakpanePaneHeaderAction({
                pane: this._options.gui,
                id: "copy-project-json",
                label: () => this._copyHeaderFeedback === "success"
                    ? "✓"
                    : this._copyHeaderFeedback === "error"
                        ? "!"
                        : "⧉",
                tooltip: () => this._copyHeaderFeedback === "success"
                    ? "Настройки проекта скопированы в буфер обмена"
                    : this._copyHeaderFeedback === "error"
                        ? "Не удалось скопировать настройки проекта"
                        : "Скопировать текущий Project JSON в буфер обмена",
                tone: () => this._copyHeaderFeedback === "success"
                    ? "success"
                    : this._copyHeaderFeedback === "error"
                        ? "danger"
                        : "default",
                order: 20,
                wide: false,
                onClick: async () => {
                    const copied = await this.copyProjectJson(false);
                    this._showCopyHeaderFeedback(copied ? "success" : "error");
                },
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

    syncPresetTransitionRuntime(runtime: ProjectPresetTransitionRuntime) {
        this._saveUi.transitionState = runtime.state;
        this._saveUi.transitionCoverage = runtime.coverage;
        this._saveUi.transitionFallback = runtime.fallbackReason || runtime.error || "—";
        this._saveUi.transitionProgress = runtime.progress;
        if (runtime.state === "completed" && runtime.activeTarget) {
            const entry = this._saveCatalog?.entries.find((candidate) => (
                candidate.id === runtime.activeTarget
            ));
            this._saveUi.current = entry?.label ?? runtime.activeTarget;
            this._saveUi.selected = runtime.activeTarget;
        }
    }

    dispose() {
        this._performanceHeaderAction?.dispose();
        this._performanceHeaderAction = null;
        this._performanceBinding = null;
        this._copyHeaderAction?.dispose();
        this._copyHeaderAction = null;
        this._clearCopyHeaderFeedback();
        this._devReloadGate?.dispose();
        this._devReloadGate = null;
        this._performanceOverlay?.dispose();
        this._performanceOverlay = null;
        this._fpsGraph = null;
        this._toolsFolder = null;
        this._toolsParent = null;
        this._getRendererStats = null;
    }

    setPerformanceOverlayVisible(visible: boolean) {
        const nextVisible = visible === true;
        this._performanceUi.enabled = nextVisible;
        this._performanceOverlay?.setVisible(nextVisible);
        this._performanceBinding?.refresh?.();
        this._performanceHeaderAction?.refresh();
    }

    async copyProjectJson(showPathMessage = true) {
        return this.copyPayload(
            "project JSON",
            () => this._options.getSaves(),
            showPathMessage || this.hasOnlyVirtualProjectSaves(),
        );
    }

    private initProjectSaveGui(parent: any) {
        const folder = parent.addFolder({
            title: "Saves",
            expanded: false,
        });
        this._saveCatalog = null;
        let catalog: ProjectSaveCatalog;
        try {
            catalog = this._options.getProjectSaveCatalog?.() ?? {
                directoryPath: this.getSettingsDirectoryPath() || "",
                defaultId: "00-code-defaults",
                entries: [{
                    id: "00-code-defaults",
                    fileName: null,
                    label: "00 · Code defaults",
                    isDefault: true,
                    isVirtual: true,
                    load: () => null,
                }],
            };
        } catch (error) {
            console.error("[Project Tools] Cannot open Project Save catalog", error);
            this._saveUi.selected = "catalog-error";
            this._saveUi.current = "Catalog error";
            folder.addMonitor(this._saveUi, "current", { label: "current" });
            this.addProjectSaveFileActions(folder, true);
            return folder;
        }

        this._saveCatalog = catalog;
        const appliedId = this._options.getAppliedProjectSaveId?.() || catalog.defaultId;
        const appliedEntry = catalog.entries.find((entry) => entry.id === appliedId)
            ?? catalog.entries.find((entry) => entry.id === catalog.defaultId)
            ?? catalog.entries[0];
        this._saveUi.selected = appliedEntry?.id || catalog.defaultId;
        this._saveUi.current = appliedEntry?.label || "Working state";

        const selectOptions: Record<string, string> = {};
        catalog.entries.forEach((entry) => {
            selectOptions[entry.label] = entry.id;
        });
        const selected = folder.addInput(this._saveUi, "selected", {
            label: "selected",
            options: selectOptions,
            presetKey: "__project_save_selection__",
        });
        const current = folder.addMonitor(this._saveUi, "current", {
            label: "current",
        });
        folder.addButton({ title: "Load selected" }).on("click", () => {
            if (!this._presetTransitionController) {
                this._options.loadProjectSave?.(this._saveUi.selected);
                return;
            }
            const result = this._presetTransitionController.request(this._saveUi.selected);
            if (result.action === "refused" && typeof window !== "undefined") {
                const details = result.coverage?.items
                    .filter((item) => item.capability === "unsupported")
                    .map((item) => `${item.storageKey}:${item.path} — ${item.reason}`)
                    .join("\n");
                window.alert(
                    `Live-загрузка сохранения отклонена.\n\n${result.reason}`
                    + (details ? `\n\n${details}` : ""),
                );
            }
        });
        this.addProjectSaveFileActions(folder, false);
        if (this._presetTransitionController) {
            this.syncPresetTransitionRuntime(this._presetTransitionController.runtime);
            folder.addMonitor(this._saveUi, "transitionState", {
                label: "transition",
                interval: 100,
            });
            folder.addMonitor(this._saveUi, "transitionProgress", {
                label: "progress",
                interval: 100,
                format: (value: number) => `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`,
            });
            folder.addMonitor(this._saveUi, "transitionCoverage", {
                label: "coverage",
                interval: 150,
            });
            folder.addMonitor(this._saveUi, "transitionFallback", {
                label: "fallback",
                interval: 150,
            });
        }

        addConfigDescriptionList({
            folder,
            items: PROJECT_SAVES_INFO,
        });
        addConfigFieldHelpOverlay({
            folder,
            title: "Каталог сохранений проекта",
            fields: [
                { api: selected, ...PROJECT_SAVES_FIELDS.selected },
                { api: current, ...PROJECT_SAVES_FIELDS.current },
            ],
        });
        return folder;
    }

    private addProjectSaveFileActions(folder: any, includePathRecovery: boolean) {
        folder.addButton({ title: "Copy current" }).on("click", () => {
            void this.copyProjectJson();
        });
        folder.addButton({ title: "Save project JSON" }).on("click", () => {
            void this.saveProjectJson();
        });
        if (includePathRecovery) {
            folder.addButton({ title: "Show saves path" }).on("click", () => {
                this.showPathMessage(
                    "Каталог сохранений не загрузился. Проверьте папку или создайте default-файл.",
                    this.getSettingsDirectoryPath(),
                    "00-default.json",
                );
            });
        }
    }

    private async saveProjectJson() {
        const text = this.serialize(this._options.getSaves());
        const directoryPath = this.getSettingsDirectoryPath();
        const fileName = this.getSuggestedSaveFileName();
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
            this.showPathMessage("Настройки сохранены.", directoryPath, fileName);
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
            await this.writeClipboardText(text);
            if (showPath) {
                const virtualNotice = this.hasOnlyVirtualProjectSaves()
                    ? "Физических Project Save пока нет. Создайте JSON по указанному пути; после успешной пересборки он появится в списке."
                    : "";
                this.showPathMessage(
                    "Настройки скопированы.",
                    this.getSettingsDirectoryPath(),
                    this.getSuggestedSaveFileName(),
                    virtualNotice,
                );
            }
            return true;
        } catch (error) {
            console.error("[Project Tools] Cannot copy JSON", error);
            return false;
        }
    }

    private async writeClipboardText(text: string) {
        if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
            return;
        }
        if (typeof document === "undefined") throw new Error("Clipboard API is unavailable");

        const textarea = document.createElement("textarea");
        textarea.value = text;
        textarea.readOnly = true;
        textarea.style.position = "fixed";
        textarea.style.left = "-10000px";
        textarea.style.top = "0";
        document.body.appendChild(textarea);
        textarea.select();
        textarea.setSelectionRange(0, text.length);
        const copied = document.execCommand("copy");
        textarea.remove();
        if (!copied) throw new Error("Browser rejected clipboard copy");
    }

    private _showCopyHeaderFeedback(state: "success" | "error") {
        this._clearCopyHeaderFeedback();
        this._copyHeaderFeedback = state;
        this._copyHeaderAction?.refresh();
        this._copyHeaderFeedbackTimer = window.setTimeout(() => {
            this._copyHeaderFeedbackTimer = 0;
            this._copyHeaderFeedback = "idle";
            this._copyHeaderAction?.refresh();
        }, 1200);
    }

    private _clearCopyHeaderFeedback() {
        if (this._copyHeaderFeedbackTimer !== 0) {
            window.clearTimeout(this._copyHeaderFeedbackTimer);
            this._copyHeaderFeedbackTimer = 0;
        }
        this._copyHeaderFeedback = "idle";
    }

    private getSettingsDirectoryPath() {
        const fromCatalog = String(this._options.getProjectSaveDirectoryPath?.() || "").trim();
        if (fromCatalog) return fromCatalog;
        const legacyPath = String(this._options.projectSettingsFilePath || "").trim();
        if (!legacyPath) return null;
        return legacyPath.replace(/[\\/][^\\/]+$/, "") || null;
    }

    private getSuggestedSaveFileName() {
        try {
            const catalog = this._saveCatalog ?? this._options.getProjectSaveCatalog?.();
            const selected = catalog?.entries.find((entry) => entry.id === this._saveUi.selected);
            if (selected?.fileName) return selected.fileName;
        } catch (_) {
            // Видимая ошибка каталога уже объясняет, почему файл не выбран.
        }
        return "00-default.json";
    }

    private hasOnlyVirtualProjectSaves() {
        return !!this._saveCatalog?.entries.length
            && this._saveCatalog.entries.every((entry) => entry.isVirtual);
    }

    private showPathMessage(
        title: string,
        path: string | null,
        fileName: string,
        detail = "",
    ) {
        const project = this._options.getProjectSettingsLabel?.() || this._options.mainKey || "Project";
        const detailText = detail ? `\n\n${detail}` : "";
        const location = path
            ? `\n\nПапка сохранений:\n${path}\n\nИмя файла:\n${fileName}`
            : "\n\nПуть папки saves для этого проекта пока не настроен.";
        window.alert(`${title}\n${project}${detailText}${location}`);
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
