import {
    ProjectPerformanceOverlay,
    ProjectRendererStats,
} from "./ProjectPerformanceOverlay";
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
} from "./ProjectRuntimeToolsMeta";
import {
    getNextProjectSaveFileName,
    getProjectSaveShortcutLabel,
} from "../settings/ProjectSaveCatalog";
import type { ProjectSaveCatalog } from "../settings/ProjectSaveCatalog";
import type { ProjectSaveSlotState } from "../settings/ProjectSettingsManager";
import type {
    ProjectPresetTransitionRequestResult,
    ProjectPresetTransitionRuntime,
} from "../transitions/ProjectPresetTransition";
import {
    createProjectRuntimeSourceUi,
    type ProjectRuntimeSourceCapability,
    type ProjectRuntimeSourceUi,
} from "./ProjectRuntimeSourceUi";
import { serializeTweakpaneJson, writeTweakpaneClipboardText } from "./TweakpaneClipboard";
import { retainTweakpaneToast, showTweakpaneToast } from "./TweakpaneToast";

type FpsGraphBladeLike = {
    begin?: () => void;
    end?: () => void;
};

export type ProjectRuntimeOptions = {
    gui: any;
    mainKey: string | null;
    getProjectSaveCatalog?: () => ProjectSaveCatalog;
    getProjectSaveDirectoryPath?: () => string;
    getAppliedProjectSaveId?: () => string;
    getProjectSaveSlotStates?: () => readonly ProjectSaveSlotState[];
    subscribeProjectSaveSlotStates?: (
        listener: (states: readonly ProjectSaveSlotState[]) => void,
    ) => (() => void);
    deleteSiteData?: () => unknown;
    siteDataDeleteTitle?: string;
    getProjectSettingsLabel?: () => string;
    /** Apply a Project Save directly when a host does not use live transitions. */
    /** May settle asynchronously when a remote authority must ACK the load. */
    loadProjectSave?: (saveId: string) => boolean | Promise<boolean>;
    getSaves: () => unknown;
    importProjectJson?: (value: unknown) => boolean | void | Promise<boolean | void>;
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
    /** Performance overlay, fpsgraph and frame/renderer monitors. */
    showPerformance?: boolean;
    /** Package-owned fullscreen action. A host may expose it elsewhere. */
    showFullscreen?: boolean;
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
    /** Prebuilt host UI (for example a larger site runtime panel). */
    sourceUi?: ProjectRuntimeSourceUi | null;
    /** Normalized host capability rendered by the package-owned source UI. */
    sourceCapability?: ProjectRuntimeSourceCapability | null;
};

export type ProjectRuntimeFrameStats = {
    fps: number;
    frameMs: number;
    rawFrameMs: number;
    peakFrameMs: number;
};

const standaloneBaseFolders = new WeakMap<object, any>();
const PROJECT_SAVE_STATUS_STYLE_ID = "tp-menu-project-save-status-style";

function ensureProjectSaveStatusStyle() {
    if (typeof document === "undefined" || document.getElementById(PROJECT_SAVE_STATUS_STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = PROJECT_SAVE_STATUS_STYLE_ID;
    style.textContent = `
.tp-menu-project-save-status {
    border-radius: 4px;
    transition: background-color 0.15s ease, box-shadow 0.15s ease;
}
.soulmine-project-save-status {
    border-radius: 4px;
    transition: background-color 0.15s ease, box-shadow 0.15s ease;
}
.tp-menu-project-save-status[data-save-state="pending"] {
    background: color-mix(in srgb, #facc15 12%, transparent);
    box-shadow: inset 2px 0 0 color-mix(in srgb, #facc15 76%, transparent);
}
.tp-menu-project-save-status[data-save-state="success"] {
    background: color-mix(in srgb, #22c55e 11%, transparent);
    box-shadow: inset 2px 0 0 color-mix(in srgb, #22c55e 70%, transparent);
}
.tp-menu-project-save-status[data-save-state="warning"] {
    background: color-mix(in srgb, #f59e0b 16%, transparent);
    box-shadow: inset 2px 0 0 color-mix(in srgb, #f59e0b 78%, transparent);
}
.tp-menu-project-save-status[data-save-state="danger"] {
    background: color-mix(in srgb, #ef4444 24%, transparent);
    box-shadow: inset 3px 0 0 #ef4444, inset 0 0 0 1px color-mix(in srgb, #fecaca 34%, transparent);
}
.tp-menu-project-save-status[data-save-state="danger"] .tp-lblv_l,
.tp-menu-project-save-status[data-save-state="danger"] .tp-mllv_i {
    color: #fff2f2 !important;
    font-weight: 800;
}
.tp-menu-project-save-status[data-save-state="danger"] .tp-mllv_i {
    height: auto;
    min-height: 34px;
    padding: 4px;
    line-height: 1.25;
    overflow-wrap: anywhere;
    white-space: normal;
}
`;
    document.head.appendChild(style);
}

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
        rawFrameMs: 16.67,
        peakFrameMs: 16.67,
    };

    private _fpsGraph: FpsGraphBladeLike | null = null;
    private _performanceOverlay: ProjectPerformanceOverlay | null = null;
    private readonly _performanceUi = { enabled: false };
    private _getRendererStats: (() => ProjectRendererStats | null) | null = null;
    private _toolsFolder: any = null;
    private _toolsParent: any = null;
    private _fpsGraphFrameActive = false;
    private _frameMsSmoothed = 16.67;
    private _framePeakHoldMs = 0;
    private _sourceUis: ProjectRuntimeSourceUi[] = [];
    private _performanceBinding: any = null;
    private _performanceHeaderAction: TweakpanePaneHeaderActionHandle | null = null;
    private _copyHeaderAction: TweakpanePaneHeaderActionHandle | null = null;
    private _saveHeaderActions: TweakpanePaneHeaderActionHandle[] = [];
    private _saveSelectionBinding: any = null;
    private _saveStatusBinding: any = null;
    private _unsubscribeProjectSaveSlotStates: (() => void) | null = null;
    private readonly _projectSaveSlotsWithLocalChanges = new Set<string>();
    private _appliedProjectSaveId = "";
    private _pendingProjectSaveId = "";
    private _failedProjectSaveId = "";
    private _failedProjectSaveReason = "";
    private _lastSaveHeaderVisualKey = "";
    private _transitionSlowBase = "—";
    private _copyHeaderFeedback: "idle" | "success" | "error" = "idle";
    private _copyHeaderFeedbackTimer = 0;
    private readonly _saveUi = {
        selected: "",
        current: "",
        status: "READY",
        transitionState: "live only",
        transitionRoute: "idle",
        transitionCoverage: "Not inspected",
        transitionFallback: "",
        transitionProgress: 0,
        transitionChanges: "—",
        transitionTiming: "—",
        transitionSlow: "—",
    };
    private _saveCatalog: ProjectSaveCatalog | null = null;
    private _presetTransitionController: ProjectRuntimeToolsParams["presetTransition"] = null;
    private _toastCleanup: (() => void) | null = null;

    constructor(private readonly _options: ProjectRuntimeOptions) { }

    initGui(params: ProjectRuntimeToolsParams = {}) {
        const parent = resolveRuntimeToolsParent(this._options.gui, params.parent);
        this.dispose();
        const paneDocument = this._options.gui?.element?.ownerDocument
            ?? (typeof document === "undefined" ? null : document);
        this._toastCleanup = retainTweakpaneToast(paneDocument);
        if (params.sourceCapability) {
            this._sourceUis.push(createProjectRuntimeSourceUi(params.sourceCapability));
        }
        if (params.sourceUi) this._sourceUis.push(params.sourceUi);
        this._sourceUis.forEach((sourceUi) => sourceUi.attach(parent, this._options.gui));

        this._toolsParent = parent;
        const folder = this._toolsFolder = parent.addFolder({
            title: params.title ?? "Tools",
            expanded: params.expanded ?? false,
        });

        if (params.showPerformance !== false) {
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
            }) as FpsGraphBladeLike;
            const fpsMonitor = folder.addMonitor(this.stats, "fps", {
                label: "fps",
                format: (value: number) => Number(value || 0).toFixed(0),
            });
            const frameMsMonitor = folder.addMonitor(this.stats, "frameMs", {
                label: "frameMs",
                format: (value: number) => Number(value || 0).toFixed(2),
            });
            folder.addMonitor(this.stats, "rawFrameMs", {
                label: "raw frame",
                format: (value: number) => Number(value || 0).toFixed(2),
            });
            folder.addMonitor(this.stats, "peakFrameMs", {
                label: "peak frame",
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
        } else {
            this._performanceOverlay?.dispose();
            this._performanceOverlay = null;
            this._getRendererStats = null;
        }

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
                        : "Скопировать Project JSON и показать путь нового сохранения",
                tone: () => this._copyHeaderFeedback === "success"
                    ? "success"
                    : this._copyHeaderFeedback === "error"
                        ? "danger"
                        : "default",
                placement: "left",
                order: 20,
                wide: false,
                onClick: async () => {
                    const copied = await this.copyProjectJson();
                    this._showCopyHeaderFeedback(copied ? "success" : "error");
                },
            });
        }

        params.copyPayloads?.forEach((payload) => {
            folder.addButton({ title: payload.title }).on("click", () => {
                void this.copyPayload(payload.title, payload.getValue, false);
            });
        });

        if (params.showFullscreen !== false) {
            const fullscreenTarget = params.fullscreenTarget ?? document.documentElement;
            folder.addButton({ title: "Fullscreen" }).on("click", () => {
                void this.toggleFullscreen(fullscreenTarget);
            });
        }

        if (params.showSiteCleanup !== false && this._options.deleteSiteData) {
            folder.addButton({
                title: this._options.siteDataDeleteTitle || "Delete site data",
            }).on("click", () => {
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
        this.stats.rawFrameMs = frameMs;
        if (frameMs >= this.stats.peakFrameMs) {
            this.stats.peakFrameMs = frameMs;
            this._framePeakHoldMs = 3000;
        } else if (this._framePeakHoldMs > 0) {
            this._framePeakHoldMs = Math.max(0, this._framePeakHoldMs - frameMs);
        } else {
            this.stats.peakFrameMs += (frameMs - this.stats.peakFrameMs) * 0.02;
        }
        this._frameMsSmoothed += (frameMs - this._frameMsSmoothed) * 0.12;
        this.stats.frameMs = this._frameMsSmoothed;
        this.stats.fps = this._frameMsSmoothed > 0 ? 1000 / this._frameMsSmoothed : 0;
        this._saveUi.transitionSlow = `${this._transitionSlowBase} · render peak ${this.stats.peakFrameMs.toFixed(1)}ms`;
        this._performanceOverlay?.update(this.stats, this._getRendererStats?.() ?? null);
        return this.stats;
    }

    endFrame() {
        if (this._fpsGraphFrameActive) this._fpsGraph?.end?.();
        this._fpsGraphFrameActive = false;
        return this.stats;
    }

    /**
     * Перечитывает read-only Project Save projection из option getters после
     * принятой host-owned storage-мутации, не перестраивая Pane и не вызывая change.
     */
    resyncProjectSaveProjection() {
        const catalog = this._saveCatalog;
        if (!catalog) return;

        const appliedId = this._options.getAppliedProjectSaveId
            ? this._options.getAppliedProjectSaveId() || catalog.defaultId
            : this._appliedProjectSaveId || catalog.defaultId;
        const appliedEntry = catalog.entries.find((entry) => entry.id === appliedId)
            ?? catalog.entries.find((entry) => entry.id === catalog.defaultId)
            ?? catalog.entries[0];
        this._appliedProjectSaveId = appliedEntry?.id || appliedId;
        this._saveUi.selected = this._appliedProjectSaveId;
        this._saveUi.current = appliedEntry?.label ?? this._appliedProjectSaveId;
        this._pendingProjectSaveId = "";
        this._failedProjectSaveId = "";
        this._failedProjectSaveReason = "";

        const slotStates = this._options.getProjectSaveSlotStates?.();
        if (slotStates) this.syncProjectSaveSlotStates(slotStates);
        this._saveSelectionBinding?.refresh?.();
        this.refreshProjectSaveStatus();
        this._lastSaveHeaderVisualKey = "";
        this.refreshProjectSaveHeaderActions();
    }

    syncPresetTransitionRuntime(runtime: ProjectPresetTransitionRuntime) {
        this._saveUi.transitionState = runtime.state;
        this._saveUi.transitionRoute = runtime.route;
        this._saveUi.transitionCoverage = runtime.coverage;
        this._saveUi.transitionFallback = runtime.fallbackReason || runtime.error || "—";
        this._saveUi.transitionProgress = runtime.progress;
        const diagnostics = runtime.diagnostics;
        this._saveUi.transitionChanges = `${diagnostics.changedKeys} keys · ${diagnostics.changedPaths} paths · `
            + `${diagnostics.continuous + diagnostics.color} smooth · ${diagnostics.discrete} switch · `
            + `${diagnostics.rebuild} rebuild / ${diagnostics.rebuildGroups} groups`;
        this._saveUi.transitionTiming = `plan ${diagnostics.planningMs.toFixed(1)} · `
            + `prepare ${diagnostics.prepareMs.toFixed(1)} · apply ${diagnostics.applyMs.toFixed(1)} · `
            + `gui ${diagnostics.guiMs.toFixed(1)} · commit ${diagnostics.commitMs.toFixed(1)} · `
            + `total ${diagnostics.totalMs.toFixed(1)} ms`;
        this._transitionSlowBase = `${diagnostics.slowestOwner} ${diagnostics.slowestOwnerMs.toFixed(1)}ms · `
            + `transition peak ${diagnostics.maxFrameMs.toFixed(1)}ms`;
        this._saveUi.transitionSlow = `${this._transitionSlowBase} · render peak ${this.stats.peakFrameMs.toFixed(1)}ms`;

        if (
            (runtime.state === "preparing" || runtime.state === "running" || runtime.state === "committing")
            && runtime.activeTarget
        ) {
            this._pendingProjectSaveId = runtime.activeTarget;
            this._failedProjectSaveId = "";
            this._failedProjectSaveReason = "";
        } else if (runtime.state === "completed" && runtime.activeTarget) {
            const entry = this._saveCatalog?.entries.find((candidate) => (
                candidate.id === runtime.activeTarget
            ));
            const committedId = this._options.getAppliedProjectSaveId?.() || runtime.activeTarget;
            const committedEntry = this._saveCatalog?.entries.find((candidate) => (
                candidate.id === committedId
            )) ?? entry;
            this._appliedProjectSaveId = committedEntry?.id ?? committedId;
            this._saveUi.current = committedEntry?.label ?? committedId;
            this._saveUi.selected = this._appliedProjectSaveId;
            this._pendingProjectSaveId = "";
            this._failedProjectSaveId = "";
            this._failedProjectSaveReason = "";
            this._saveSelectionBinding?.refresh?.();
        } else if (runtime.state === "failed") {
            this._failedProjectSaveId = this._pendingProjectSaveId || runtime.activeTarget;
            this._failedProjectSaveReason = runtime.error || runtime.fallbackReason;
            this._pendingProjectSaveId = "";
        }
        this.refreshProjectSaveStatus();
        this.refreshProjectSaveHeaderActions();
    }

    dispose() {
        this._performanceHeaderAction?.dispose();
        this._performanceHeaderAction = null;
        this._performanceBinding = null;
        this._copyHeaderAction?.dispose();
        this._copyHeaderAction = null;
        this._unsubscribeProjectSaveSlotStates?.();
        this._unsubscribeProjectSaveSlotStates = null;
        this._projectSaveSlotsWithLocalChanges.clear();
        this.clearProjectSaveHeaderActions();
        this._saveSelectionBinding = null;
        this._saveStatusBinding = null;
        this._appliedProjectSaveId = "";
        this._pendingProjectSaveId = "";
        this._failedProjectSaveId = "";
        this._failedProjectSaveReason = "";
        this._lastSaveHeaderVisualKey = "";
        this._transitionSlowBase = "—";
        this._saveCatalog = null;
        this._presetTransitionController = null;
        this._clearCopyHeaderFeedback();
        this._sourceUis.forEach((sourceUi) => sourceUi.dispose());
        this._sourceUis = [];
        this._performanceOverlay?.dispose();
        this._performanceOverlay = null;
        const toolsFolder = this._toolsFolder;
        this._fpsGraph = null;
        this._toolsFolder = null;
        this._toolsParent = null;
        this._getRendererStats = null;
        toolsFolder?.dispose?.();
        this._toastCleanup?.();
        this._toastCleanup = null;
    }

    setPerformanceOverlayVisible(visible: boolean) {
        const nextVisible = visible === true;
        this._performanceUi.enabled = nextVisible;
        this._performanceOverlay?.setVisible(nextVisible);
        this._performanceBinding?.refresh?.();
        this._performanceHeaderAction?.refresh();
    }

    async copyProjectJson() {
        return this.copyPayload(
            "project JSON",
            () => this._options.getSaves(),
            true,
        );
    }

    private initProjectSaveGui(parent: any) {
        ensureProjectSaveStatusStyle();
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
            this._failedProjectSaveId = "catalog";
            this._failedProjectSaveReason = error instanceof Error
                ? error.message
                : String(error || "каталог недоступен");
            folder.addMonitor(this._saveUi, "current", { label: "current" });
            this._saveStatusBinding = folder.addMonitor(this._saveUi, "status", {
                label: "SAVE STATUS",
            });
            this._saveStatusBinding?.element?.classList?.add(
                "tp-menu-project-save-status",
                "soulmine-project-save-status",
            );
            this.refreshProjectSaveStatus();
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
        this._appliedProjectSaveId = appliedEntry?.id || catalog.defaultId;
        this.bindProjectSaveSlotStates();
        this.initProjectSaveHeaderActions(catalog);

        const selectOptions: Record<string, string> = {};
        catalog.entries.forEach((entry) => {
            selectOptions[entry.label] = entry.id;
        });
        const selected = this._saveSelectionBinding = folder.addInput(this._saveUi, "selected", {
            label: "selected",
            options: selectOptions,
            presetKey: "__project_save_selection__",
        });
        const current = folder.addMonitor(this._saveUi, "current", {
            label: "current",
        });
        this._saveStatusBinding = folder.addMonitor(this._saveUi, "status", {
            label: "SAVE STATUS",
        });
        this._saveStatusBinding?.element?.classList?.add(
            "tp-menu-project-save-status",
            "soulmine-project-save-status",
        );
        this.refreshProjectSaveStatus();
        folder.addButton({ title: "Load selected" }).on("click", () => {
            void this.requestProjectSaveLoad(this._saveUi.selected);
        });
        this.addProjectSaveFileActions(folder, false);
        if (this._presetTransitionController) {
            this.syncPresetTransitionRuntime(this._presetTransitionController.runtime);
            folder.addMonitor(this._saveUi, "transitionState", {
                label: "transition",
                interval: 100,
            });
            folder.addMonitor(this._saveUi, "transitionRoute", {
                label: "route",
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
            folder.addMonitor(this._saveUi, "transitionChanges", {
                label: "changes",
                interval: 150,
            });
            folder.addMonitor(this._saveUi, "transitionTiming", {
                label: "timing",
                interval: 150,
            });
            folder.addMonitor(this._saveUi, "transitionSlow", {
                label: "slow / peak",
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

    private initProjectSaveHeaderActions(catalog: ProjectSaveCatalog) {
        this.clearProjectSaveHeaderActions();
        const entries = catalog.entries.filter((entry) => !entry.isVirtual);
        entries.forEach((entry, index) => {
            const label = getProjectSaveShortcutLabel(entry, index);
            if (!label) return;
            const handle = addTweakpanePaneHeaderAction({
                pane: this._options.gui,
                id: `project-save:${entry.id}`,
                label,
                tooltip: () => entry.id === this._failedProjectSaveId
                    ? `Сохранение ${label} не применено: ${this._failedProjectSaveReason || "ошибка live-перехода"}`
                        + this.getProjectSaveLocalCopyTooltip(entry.id)
                    : entry.id === this._pendingProjectSaveId
                        ? `Сохранение ${label} применяется: ${entry.fileName || entry.id}`
                            + this.getProjectSaveLocalCopyTooltip(entry.id)
                        : entry.id === this._appliedProjectSaveId
                            ? `Текущее сохранение ${label}: ${entry.fileName || entry.id}`
                                + this.getProjectSaveLocalCopyTooltip(entry.id)
                            : `Загрузить сохранение ${label}: ${entry.fileName || entry.id}`
                                + this.getProjectSaveLocalCopyTooltip(entry.id),
                tone: () => entry.id === this._failedProjectSaveId
                    ? "danger"
                    : entry.id === this._appliedProjectSaveId
                        ? "active"
                        : "default",
                pressed: () => entry.id === this._appliedProjectSaveId,
                pending: () => entry.id === this._pendingProjectSaveId,
                marker: () => this._projectSaveSlotsWithLocalChanges.has(entry.id)
                    ? "local"
                    : "none",
                placement: "left",
                order: 16 + index / Math.max(entries.length, 1),
                wide: false,
                onClick: () => { void this.requestProjectSaveLoad(entry.id); },
            });
            if (handle) this._saveHeaderActions.push(handle);
        });
    }

    private async requestProjectSaveLoad(saveId: string) {
        const targetId = String(saveId || "").trim();
        if (!targetId) return;
        // One visual pending owner at a time. Remote-backed hosts keep this
        // state until their authority ACK/reject Promise settles.
        if (this._pendingProjectSaveId && !this._presetTransitionController) {
            showTweakpaneToast(
                `Дождитесь подтверждения пресета ${this._pendingProjectSaveId} управляемым экраном`,
                "error",
                2400,
                this.getPaneDocument(),
            );
            return;
        }
        this._saveUi.selected = targetId;
        this._pendingProjectSaveId = targetId;
        this._failedProjectSaveId = "";
        this._failedProjectSaveReason = "";
        this._saveSelectionBinding?.refresh?.();
        this.refreshProjectSaveStatus();
        this.refreshProjectSaveHeaderActions();

        if (!this._presetTransitionController) {
            let loaded = false;
            try {
                loaded = await this._options.loadProjectSave?.(targetId) === true;
            } catch (error) {
                this._failedProjectSaveReason = error instanceof Error
                    ? error.message
                    : String(error || "Project Save не применён");
            }
            this._pendingProjectSaveId = "";
            if (loaded) {
                const appliedId = this._options.getAppliedProjectSaveId?.() || targetId;
                const appliedEntry = this._saveCatalog?.entries.find((entry) => entry.id === appliedId);
                this._appliedProjectSaveId = appliedId;
                this._saveUi.selected = appliedId;
                this._saveUi.current = appliedEntry?.label ?? appliedId;
                this._failedProjectSaveId = "";
                this._failedProjectSaveReason = "";
                this._saveSelectionBinding?.refresh?.();
            } else {
                this._failedProjectSaveId = targetId;
                this._failedProjectSaveReason ||= this._options.loadProjectSave
                    ? "Project Save пуст или не применён"
                    : "Runtime live-transition не подключён";
                showTweakpaneToast(
                    `Project Save ${targetId} не применён.\n${this._failedProjectSaveReason}`,
                    "error",
                    4200,
                    this.getPaneDocument(),
                );
            }
            this.refreshProjectSaveStatus();
            this.refreshProjectSaveHeaderActions();
            return;
        }
        const result = this._presetTransitionController.request(targetId);
        if (result.action === "refused" || result.action === "cancelled") {
            this._pendingProjectSaveId = "";
            this._failedProjectSaveId = targetId;
            this._failedProjectSaveReason = result.reason;
            this._saveUi.transitionFallback = result.reason || "Live-переход не выполнен";
            this.refreshProjectSaveStatus();
            this.refreshProjectSaveHeaderActions();
        }
    }

    private bindProjectSaveSlotStates() {
        this._unsubscribeProjectSaveSlotStates?.();
        this._unsubscribeProjectSaveSlotStates = null;

        const refresh = (states: readonly ProjectSaveSlotState[]) => {
            this.syncProjectSaveSlotStates(states);
        };

        if (this._options.subscribeProjectSaveSlotStates) {
            this._unsubscribeProjectSaveSlotStates = this._options.subscribeProjectSaveSlotStates(refresh);
        } else {
            refresh(this._options.getProjectSaveSlotStates?.() ?? []);
        }
    }

    private syncProjectSaveSlotStates(states: readonly ProjectSaveSlotState[]) {
        this._projectSaveSlotsWithLocalChanges.clear();
        states.forEach((state) => {
            if (state.hasLocalChanges) this._projectSaveSlotsWithLocalChanges.add(state.saveId);
        });
        this._lastSaveHeaderVisualKey = "";
        this.refreshProjectSaveHeaderActions();
    }

    private getProjectSaveLocalCopyTooltip(saveId: string) {
        return this._projectSaveSlotsWithLocalChanges.has(saveId)
            ? "\nЛокальная рабочая копия изменена; при выборе используются данные из Local Storage."
            : "\nЛокальной рабочей копии нет; при выборе используется штатный Project Save.";
    }

    private refreshProjectSaveStatus() {
        const element = this._saveStatusBinding?.element as HTMLElement | undefined;
        let state = "idle";
        let status = this._appliedProjectSaveId
            ? `READY · ${this._appliedProjectSaveId}`
            : "READY";

        if (this._failedProjectSaveId) {
            state = "danger";
            status = `ERROR · ${this._failedProjectSaveId} · `
                + (this._failedProjectSaveReason || "live-переход не выполнен");
        } else if (this._pendingProjectSaveId) {
            state = "pending";
            status = `APPLYING · ${this._pendingProjectSaveId}`;
        } else if (this._presetTransitionController?.runtime.state === "completed") {
            const ignored = this._presetTransitionController.runtime.diagnostics.ignored;
            state = ignored > 0 ? "warning" : "success";
            status = `APPLIED · ${this._appliedProjectSaveId || this._saveUi.current}`;
            if (ignored > 0) status += ` · ${ignored} старых полей пропущены`;
        }

        this._saveUi.status = status;
        this._saveStatusBinding?.refresh?.();
        if (element) {
            element.dataset.saveState = state;
            element.title = status;
        }
    }

    private refreshProjectSaveHeaderActions() {
        const visualKey = [
            this._appliedProjectSaveId,
            this._pendingProjectSaveId,
            this._failedProjectSaveId,
            this._failedProjectSaveReason,
        ].join("\u0000");
        if (visualKey === this._lastSaveHeaderVisualKey) return;
        this._lastSaveHeaderVisualKey = visualKey;
        this._saveHeaderActions.forEach((action) => action.refresh());
    }

    private clearProjectSaveHeaderActions() {
        this._saveHeaderActions.forEach((action) => action.dispose());
        this._saveHeaderActions = [];
    }

    private addProjectSaveFileActions(folder: any, includePathRecovery: boolean) {
        folder.addButton({ title: "Copy current" }).on("click", () => {
            void this.copyProjectJson();
        });
        folder.addButton({ title: "Save project JSON" }).on("click", () => {
            void this.saveProjectJson();
        });
        if (this._options.importProjectJson) {
            folder.addButton({ title: "Import project JSON" }).on("click", () => {
                void this.importProjectJson();
            });
        }
        folder.addButton({ title: "Export project JSON" }).on("click", () => {
            void this.exportProjectJson();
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

    async saveProjectJson() {
        const text = serializeTweakpaneJson(this._options.getSaves());
        const directoryPath = this.getSettingsDirectoryPath();
        const fileName = this.getSuggestedNewSaveFileName();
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
                this.downloadProjectJson(text, fileName);
            }
            this.showPathMessage("Настройки сохранены.", directoryPath, fileName);
        } catch (error) {
            if ((error as any)?.name !== "AbortError") {
                console.error("[Project Tools] Cannot save project JSON", error);
            }
        }
    }

    async exportProjectJson() {
        try {
            const text = serializeTweakpaneJson(this._options.getSaves());
            this.downloadProjectJson(text, this.getSuggestedNewSaveFileName());
            return true;
        } catch (error) {
            console.error("[Project Tools] Cannot export project JSON", error);
            return false;
        }
    }

    async importProjectJson() {
        if (!this._options.importProjectJson) return false;

        try {
            const text = await this.selectProjectJsonText();
            if (text == null) return false;
            const value: unknown = JSON.parse(text);
            if (value == null || typeof value !== "object" || Array.isArray(value)) {
                throw new Error("Project JSON root must be an object");
            }
            const imported = await this._options.importProjectJson(value);
            if (imported === false) return false;
            return true;
        } catch (error) {
            if ((error as any)?.name === "AbortError") return false;
            console.error("[Project Tools] Cannot import project JSON", error);
            showTweakpaneToast(
                `Project JSON не импортирован.\n${error instanceof Error ? error.message : String(error)}`,
                "error",
                4200,
                this.getPaneDocument(),
            );
            return false;
        }
    }

    private async selectProjectJsonText(): Promise<string | null> {
        const picker = (window as any).showOpenFilePicker;
        if (typeof picker === "function") {
            const handles = await picker({
                multiple: false,
                types: [{ description: "JSON", accept: { "application/json": [".json"] } }],
            });
            const handle = handles?.[0];
            if (!handle) return null;
            const file = await handle.getFile();
            return file.text();
        }

        return new Promise<string | null>((resolve, reject) => {
            const input = document.createElement("input");
            input.type = "file";
            input.accept = ".json,application/json";
            input.hidden = true;
            const finish = (text: string | null, error?: unknown) => {
                input.remove();
                if (error) reject(error);
                else resolve(text);
            };
            input.addEventListener("change", () => {
                const file = input.files?.[0];
                if (!file) {
                    finish(null);
                    return;
                }
                file.text().then((text) => finish(text), (error) => finish(null, error));
            }, { once: true });
            input.addEventListener("cancel", () => finish(null), { once: true });
            document.body.appendChild(input);
            input.click();
        });
    }

    private downloadProjectJson(text: string, fileName: string) {
        const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = fileName;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 0);
    }

    private async copyPayload(title: string, getValue: () => unknown, showPath: boolean) {
        const text = serializeTweakpaneJson(getValue());
        const key = this._options.mainKey ? ` ${this._options.mainKey}` : "";
        console.log(`[Project Tools${key}] ${title}`, text);
        try {
            await writeTweakpaneClipboardText(text);
            if (showPath) {
                this.showNewProjectSavePathMessage();
            }
            return true;
        } catch (error) {
            console.error("[Project Tools] Cannot copy JSON", error);
            showTweakpaneToast(
                "Не удалось скопировать Project JSON",
                "error",
                2600,
                this.getPaneDocument(),
            );
            return false;
        }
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
        return String(this._options.getProjectSaveDirectoryPath?.() || "").trim() || null;
    }

    private getSuggestedNewSaveFileName() {
        try {
            const catalog = this._saveCatalog ?? this._options.getProjectSaveCatalog?.();
            return getNextProjectSaveFileName(catalog);
        } catch (_) {
            // Recovery остаётся на первом обязательном default-файле.
        }
        return "00-default.json";
    }

    private showPathMessage(
        title: string,
        path: string | null,
        fileName: string,
        detail = "",
    ) {
        const project = this._options.getProjectSettingsLabel?.() || this._options.mainKey || "Project";
        const detailText = detail ? `\n${detail}` : "";
        const location = path
            ? `\n${path.replace(/[\\/]$/, "")}/${fileName}`
            : "\nПуть папки saves для этого проекта пока не настроен.";
        showTweakpaneToast(
            `${title}\n${project}${detailText}${location}`,
            "success",
            5200,
            this.getPaneDocument(),
        );
    }

    private showNewProjectSavePathMessage() {
        const project = this._options.getProjectSettingsLabel?.() || this._options.mainKey || "Project";
        const directoryPath = this.getSettingsDirectoryPath();
        const fileName = this.getSuggestedNewSaveFileName();
        const fullPath = directoryPath
            ? `${directoryPath.replace(/[\\/]$/, "")}/${fileName}`
            : null;
        const location = fullPath
            ? `\nНовый Project Save: ${fullPath}`
            : "\nПуть папки saves для этого проекта пока не настроен.";
        const rebuild = fullPath
            ? "\nПосле создания файла дождитесь обновления host-каталога."
            : "";
        showTweakpaneToast(
            `Настройки скопированы.\n${project}${location}${rebuild}`,
            "success",
            5600,
            this.getPaneDocument(),
        );
    }

    private getPaneDocument() {
        return this._options.gui?.element?.ownerDocument
            ?? (typeof document === "undefined" ? null : document);
    }

    private async toggleFullscreen(target: HTMLElement) {
        if (document.fullscreenElement) {
            await document.exitFullscreen?.();
            return;
        }
        await target.requestFullscreen?.();
    }

}
