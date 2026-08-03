import type { FolderApi, Pane } from "tweakpane";

import "./LauncherRuntimeGui.scss";

import {
    createLauncherGlobalConfig,
    type LauncherApplyMode,
    type LauncherGlobalConfig,
    type LauncherPreviewLoadPreset,
    type LauncherRuntimePort,
    type LauncherRuntimeSnapshot,
} from "../launcher";
import {
    BASE_LAUNCHER_RELAUNCHER_INFO,
    BASE_LAUNCHER_RUNTIME_FIELDS,
    BASE_LAUNCHER_RUNTIME_INFO,
    BASE_LOADER_FIELDS,
    BASE_LOADER_INFO,
    BASE_PROJECT_TRANSITION_FIELDS,
    BASE_PROJECT_TRANSITION_INFO,
    BASE_SITE_TRANSITION_FIELDS,
    BASE_SITE_TRANSITION_INFO,
    BASE_WIND_DISSOLVE_FIELDS,
    BASE_WIND_DISSOLVE_INFO,
    BASE_TRANSITION_PREVIEW_FIELDS,
    BASE_TRANSITION_PREVIEW_INFO,
    LAUNCHER_RUNTIME_SITE_ACCENT,
} from "../BaseGuiMeta";
import {
    addConfigDescriptionList,
    addConfigFieldHelpOverlay,
    addConfigResetButton,
    addTweakpanePaneHeaderAction,
    decorateTweakpaneFolder,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { addConfigSectionBlade } from "@soulmine/tp-menu/tweakpane/TweakpaneSectionTools";
import type { TweakpanePaneHeaderActionHandle } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";

type ListOption<T> = { text: string; value: T };

type ExplicitListHandle<T> = {
    api: any;
    sync: (value: T) => void;
};

type SiteTransitionTiming = {
    outboundMs: number;
    inboundMs: number;
    handoffFadeMs: number;
};

type SiteTransitionTelemetry = {
    route?: string;
    lastTiming?: string;
};

function addExplicitListBlade<T>({
    folder,
    label,
    value,
    options,
    onChange,
}: {
    folder: any;
    label: string;
    value: T;
    options: ListOption<T>[];
    onChange: (value: T) => void;
}): ExplicitListHandle<T> {
    const api = folder.addBlade({
        view: "list",
        label,
        value,
        options,
    } as any) as any;
    api.on?.("change", (event: { value: T }) => onChange(event.value));
    return {
        api,
        sync: (nextValue) => {
            if (api.value !== nextValue) api.value = nextValue;
        },
    };
}

function shortRevision(value: string | null | undefined) {
    const normalized = String(value || "").trim();
    if (!normalized) return "—";
    return normalized.length <= 30
        ? normalized
        : `${normalized.slice(0, 13)}…${normalized.slice(-12)}`;
}

function formatPreviewSlot(slot: LauncherRuntimeSnapshot["preview"]["source"]) {
    if (!slot) return "—";
    const captured = new Date(slot.capturedAt);
    const timestamp = Number.isFinite(captured.getTime())
        ? captured.toLocaleTimeString("ru-RU", {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            fractionalSecondDigits: 3,
            hour12: false,
        } as Intl.DateTimeFormatOptions)
        : "time unavailable";
    return `${slot.projectName} · ${timestamp}`;
}

function getProjectSourceDataset(snapshot: LauncherRuntimeSnapshot) {
    if (snapshot.project.status === "JS NEW") return "new";
    if (snapshot.project.status === "JS ERROR") return "error";
    if (snapshot.project.status === "JS CHECKING") return "checking";
    return "bundle";
}

function getRuntimeState(snapshot: LauncherRuntimeSnapshot) {
    if (snapshot.project.error) return snapshot.project.error;
    if (snapshot.transition.error) return snapshot.transition.error;
    if (snapshot.project.busy) return "PROJECT BUSY";
    if (snapshot.transition.state !== "idle") return snapshot.transition.state.toUpperCase();
    return snapshot.project.pending ? "NEW BUILD WAITING" : "READY";
}

function headerProjectLabel(snapshot: LauncherRuntimeSnapshot) {
    if (snapshot.project.status === "JS NEW") return "JS NEW";
    if (snapshot.project.status === "JS ERROR") return "JS ERR";
    if (snapshot.project.status === "JS CHECKING") return "JS…";
    return "BUNDLE";
}

function resolveSiteTransitionTiming(config: LauncherGlobalConfig): SiteTransitionTiming {
    const sceneTransition = config.sceneTransition as LauncherGlobalConfig["sceneTransition"]
        & Partial<SiteTransitionTiming>;
    const legacyLifetime = config.loader.transition.windDissolve.lifetimeMs;
    return {
        outboundMs: Number.isFinite(sceneTransition.outboundMs)
            ? Number(sceneTransition.outboundMs)
            : legacyLifetime,
        inboundMs: Number.isFinite(sceneTransition.inboundMs)
            ? Number(sceneTransition.inboundMs)
            : legacyLifetime,
        handoffFadeMs: Number.isFinite(sceneTransition.handoffFadeMs)
            ? Number(sceneTransition.handoffFadeMs)
            : config.loader.transition.fadeDurationMs,
    };
}

export default class LauncherRuntimeGui {
    private readonly _loaderUi = {
        profile: "auto",
        criticalBackdropOpacity: 0,
        releaseCriticalBackdropOpacity: 0.42,
        backgroundBackdropOpacity: 0.01,
        criticalMinimumVisibleMs: 0,
        releaseCriticalMinimumVisibleMs: 520,
        fadeDurationMs: 420,
        fadeEasing: "cubic-bezier(0.22, 0.82, 0.24, 1)",
    };
    private readonly _transitionUi = {
        enabled: true,
        mode: "wind-dissolve",
        outboundMs: 1400,
        minimumCoverMs: 140,
        inboundMs: 1400,
        handoffFadeMs: 420,
        snapshotScale: 0.75,
        maxDpr: 1.25,
    };
    private readonly _transitionTelemetryUi = {
        phase: "IDLE",
        route: "—",
        lastTiming: "—",
    };
    private readonly _windUi = {
        enabled: true,
        speed: 1,
        directionDeg: 12,
        noiseScale: 3.2,
        turbulence: 0.72,
        smear: 0.18,
        edgeSoftness: 0.12,
        color: "#dff9ff",
        lifetimeMs: 1400,
    };
    private readonly _previewUi = {
        loadPreset: "normal" as LauncherPreviewLoadPreset,
        simulatedLoadMs: 3000,
        pauseScene: true,
        autoReplay: true,
        state: "idle",
        adapterStatus: "READY",
        source: "—",
        target: "—",
        timeline: "—",
        lastTiming: "—",
        error: "—",
    };
    private readonly _statusUi = {
        shellSource: "SITE CONNECTING",
        projectSource: "JS BUNDLE",
        activeProject: "—",
        revision: "—",
        applyMode: "Apply automatically",
        runtimeState: "READY",
    };

    private _snapshot: LauncherRuntimeSnapshot;
    private _folder: FolderApi | null = null;
    private _unsubscribe: (() => void) | null = null;
    private _sourceHeaderAction: TweakpanePaneHeaderActionHandle | null = null;
    private _applyHeaderAction: TweakpanePaneHeaderActionHandle | null = null;
    private _applyModeList: ExplicitListHandle<LauncherApplyMode> | null = null;
    private _profileList: ExplicitListHandle<string> | null = null;
    private _transitionModeList: ExplicitListHandle<string> | null = null;
    private _previewPresetList: ExplicitListHandle<LauncherPreviewLoadPreset> | null = null;
    private _refreshables: any[] = [];
    private _applyPendingButton: any = null;

    constructor(private readonly _port: LauncherRuntimePort) {
        this._snapshot = _port.getSnapshot();
        this.syncConfigUi(this._snapshot.config);
        this.syncStatusUi(this._snapshot);
    }

    attach(parent: FolderApi, pane: Pane) {
        this.dispose();
        this._snapshot = this._port.getSnapshot();
        this.syncConfigUi(this._snapshot.config);
        this.syncStatusUi(this._snapshot);

        const folder = this._folder = parent.addFolder({
            title: "Launcher Runtime · SITE",
            expanded: false,
        });
        folder.element.classList.add("soulmine-launcher-runtime-site");
        decorateTweakpaneFolder(folder, LAUNCHER_RUNTIME_SITE_ACCENT);

        const shellSource = folder.addInput(this._statusUi, "shellSource", { label: "shell" });
        const projectSource = folder.addInput(this._statusUi, "projectSource", { label: "scene code" });
        shellSource.disabled = true;
        projectSource.disabled = true;
        this._refreshables.push(shellSource, projectSource);

        addConfigDescriptionList({ folder, items: BASE_LAUNCHER_RUNTIME_INFO });
        addConfigFieldHelpOverlay({
            folder,
            title: "Статус общего runtime сайта",
            fields: [
                { api: shellSource, ...BASE_LAUNCHER_RUNTIME_FIELDS.shellSource },
                { api: projectSource, ...BASE_LAUNCHER_RUNTIME_FIELDS.projectSource },
            ],
        });

        this.initLoaderGui(folder);
        this.initTransitionGui(folder);
        this.initRelauncherGui(folder);

        addConfigResetButton({
            folder,
            target: this._loaderUi as unknown as Record<string, any>,
            getDefaults: () => {
                const defaults = createLauncherGlobalConfig();
                return {
                    profile: defaults.loader.profile,
                    criticalBackdropOpacity: defaults.loader.criticalBackdropOpacity,
                    releaseCriticalBackdropOpacity: defaults.loader.releaseCriticalBackdropOpacity,
                    backgroundBackdropOpacity: defaults.loader.backgroundBackdropOpacity,
                    criticalMinimumVisibleMs: defaults.loader.criticalMinimumVisibleMs,
                    releaseCriticalMinimumVisibleMs: defaults.loader.releaseCriticalMinimumVisibleMs,
                    fadeDurationMs: defaults.loader.transition.fadeDurationMs,
                    fadeEasing: defaults.loader.transition.fadeEasing,
                };
            },
            tooltip: "Reset all Launcher Runtime · SITE settings",
            onReset: () => {
                const config = this._port.resetGlobalConfig();
                this.syncConfigUi(config);
                this.refresh();
            },
        });

        this._sourceHeaderAction = addTweakpanePaneHeaderAction({
            pane,
            id: "launcher-project-source",
            label: () => headerProjectLabel(this._snapshot),
            tooltip: () => `${this._snapshot.project.status}: сцена использует заранее собранный JS bundle. `
                + "Изменения исходников нужно сначала собрать через Dev Control.",
            tone: () => this._snapshot.project.status === "JS ERROR"
                ? "danger"
                : this._snapshot.project.status === "JS NEW"
                    ? "active"
                    : "default",
            pending: () => this._snapshot.project.pending || this._snapshot.project.busy,
            order: 7,
            onClick: () => this.runAction("check bundle", () => this._port.checkActiveProjectBundle()),
        });
        this._applyHeaderAction = addTweakpanePaneHeaderAction({
            pane,
            id: "launcher-apply-mode",
            label: () => this._snapshot.applyMode === "auto" ? "APPLY" : "HOLD",
            tooltip: () => this._snapshot.applyMode === "auto"
                ? "Apply automatically: применять уже собранную новую ревизию. Webpack-сборку эта кнопка не запускает."
                : "Hold new build: оставить новую ревизию до ручного Apply. Webpack-сборку эта кнопка не останавливает.",
            tone: () => this._snapshot.applyMode === "auto" ? "active" : "danger",
            pressed: () => this._snapshot.applyMode === "hold",
            pending: () => this._snapshot.project.pending || this._snapshot.shell.pending,
            order: 8,
            onClick: () => this._port.setApplyMode(
                this._snapshot.applyMode === "auto" ? "hold" : "auto",
            ),
        });

        this._unsubscribe = this._port.subscribe((snapshot) => this.syncSnapshot(snapshot));
        this.syncSnapshot(this._snapshot);
        return true;
    }

    dispose() {
        this._unsubscribe?.();
        this._unsubscribe = null;
        this._sourceHeaderAction?.dispose();
        this._sourceHeaderAction = null;
        this._applyHeaderAction?.dispose();
        this._applyHeaderAction = null;
        this._folder?.dispose?.();
        this._folder = null;
        this._applyModeList = null;
        this._profileList = null;
        this._transitionModeList = null;
        this._previewPresetList = null;
        this._refreshables = [];
        this._applyPendingButton = null;
    }

    private initLoaderGui(parent: FolderApi) {
        const folder = parent.addFolder({ title: "Loader · SITE", expanded: false });
        folder.element.classList.add("soulmine-site-scope");
        decorateTweakpaneFolder(folder, LAUNCHER_RUNTIME_SITE_ACCENT);

        this._profileList = addExplicitListBlade({
            folder,
            label: "profile",
            value: this._loaderUi.profile,
            options: [
                { text: "Auto", value: "auto" },
                { text: "Development", value: "development" },
                { text: "Release", value: "release" },
            ],
            onChange: (value) => {
                this._loaderUi.profile = value;
                this.saveLoaderConfig();
            },
        });

        addConfigSectionBlade({
            folder,
            title: "DEVELOPMENT · SITE",
            accent: "#3ddc97",
            tooltip: "Параметры первого доступного кадра во время разработки.",
        });
        const criticalBackdrop = folder.addInput(this._loaderUi, "criticalBackdropOpacity", {
            label: "criticalBackdropOpacity", min: 0, max: 1, step: 0.01,
        }).on("change", () => this.saveLoaderConfig());
        const criticalMinimum = folder.addInput(this._loaderUi, "criticalMinimumVisibleMs", {
            label: "criticalMinimumVisibleMs", min: 0, max: 10000, step: 10,
        }).on("change", () => this.saveLoaderConfig());

        addConfigSectionBlade({
            folder,
            title: "RELEASE · SITE",
            accent: "#f6ad55",
            tooltip: "Параметры критичной заставки опубликованной версии.",
        });
        const releaseBackdrop = folder.addInput(this._loaderUi, "releaseCriticalBackdropOpacity", {
            label: "releaseCriticalBackdropOpacity", min: 0, max: 1, step: 0.01,
        }).on("change", () => this.saveLoaderConfig());
        const releaseMinimum = folder.addInput(this._loaderUi, "releaseCriticalMinimumVisibleMs", {
            label: "releaseCriticalMinimumVisibleMs", min: 0, max: 10000, step: 10,
        }).on("change", () => this.saveLoaderConfig());

        addConfigSectionBlade({
            folder,
            title: "BACKGROUND · SITE",
            accent: "#55d6ff",
            tooltip: "Неблокирующая фаза после готовности критичных ресурсов.",
        });
        const backgroundBackdrop = folder.addInput(this._loaderUi, "backgroundBackdropOpacity", {
            label: "backgroundBackdropOpacity", min: 0, max: 1, step: 0.01,
        }).on("change", () => this.saveLoaderConfig());

        addConfigSectionBlade({
            folder,
            title: "LOADER FADE · SITE",
            accent: LAUNCHER_RUNTIME_SITE_ACCENT,
            tooltip: "Duration относится к loader-overlay; easing остаётся общей CSS-кривой Fade и handoff.",
        });
        const loaderFadeDuration = folder.addInput(this._loaderUi, "fadeDurationMs", {
            label: "fadeDurationMs", min: 0, max: 10000, step: 10,
        }).on("change", () => this.saveLoaderConfig());
        const loaderFadeEasing = folder.addInput(this._loaderUi, "fadeEasing", {
            label: "fadeEasing",
        }).on("change", () => this.saveLoaderConfig());
        this._refreshables.push(
            criticalBackdrop,
            releaseBackdrop,
            backgroundBackdrop,
            criticalMinimum,
            releaseMinimum,
            loaderFadeDuration,
            loaderFadeEasing,
        );

        addConfigDescriptionList({ folder, items: BASE_LOADER_INFO });
        addConfigFieldHelpOverlay({
            folder,
            title: "Глобальные параметры загрузки сайта",
            fields: [
                { api: this._profileList.api, ...BASE_LOADER_FIELDS.profile },
                { api: criticalBackdrop, ...BASE_LOADER_FIELDS.criticalBackdropOpacity },
                { api: releaseBackdrop, ...BASE_LOADER_FIELDS.releaseCriticalBackdropOpacity },
                { api: backgroundBackdrop, ...BASE_LOADER_FIELDS.backgroundBackdropOpacity },
                { api: criticalMinimum, ...BASE_LOADER_FIELDS.criticalMinimumVisibleMs },
                { api: releaseMinimum, ...BASE_LOADER_FIELDS.releaseCriticalMinimumVisibleMs },
                { api: loaderFadeDuration, ...BASE_LOADER_FIELDS.fadeDurationMs },
                { api: loaderFadeEasing, ...BASE_LOADER_FIELDS.fadeEasing },
            ],
        });
        addConfigResetButton({
            folder,
            target: this._loaderUi as unknown as Record<string, any>,
            getDefaults: () => {
                const loader = createLauncherGlobalConfig().loader;
                return {
                    profile: loader.profile,
                    criticalBackdropOpacity: loader.criticalBackdropOpacity,
                    releaseCriticalBackdropOpacity: loader.releaseCriticalBackdropOpacity,
                    backgroundBackdropOpacity: loader.backgroundBackdropOpacity,
                    criticalMinimumVisibleMs: loader.criticalMinimumVisibleMs,
                    releaseCriticalMinimumVisibleMs: loader.releaseCriticalMinimumVisibleMs,
                    fadeDurationMs: loader.transition.fadeDurationMs,
                    fadeEasing: loader.transition.fadeEasing,
                };
            },
            tooltip: "Reset Loader · SITE",
            onReset: () => this.saveLoaderConfig(),
        });
    }

    private initTransitionGui(parent: FolderApi) {
        const folder = parent.addFolder({ title: "Scene transition · SITE", expanded: false });
        folder.element.classList.add("soulmine-site-scope");
        decorateTweakpaneFolder(folder, LAUNCHER_RUNTIME_SITE_ACCENT);

        const enabled = folder.addInput(this._transitionUi, "enabled", { label: "enabled" })
            .on("change", () => this.saveTransitionConfig());
        this._transitionModeList = addExplicitListBlade({
            folder,
            label: "mode",
            value: this._transitionUi.mode,
            options: [
                { text: "Fade", value: "fade" },
                { text: "Wind dissolve", value: "wind-dissolve" },
            ],
            onChange: (value) => {
                this._transitionUi.mode = value;
                this.saveTransitionConfig();
            },
        });
        const timingFolder = folder.addFolder({ title: "Timing · SITE", expanded: true });
        timingFolder.element.classList.add("soulmine-site-scope");
        decorateTweakpaneFolder(timingFolder, LAUNCHER_RUNTIME_SITE_ACCENT);
        const outbound = timingFolder.addInput(this._transitionUi, "outboundMs", {
            label: "outboundMs", min: 16, max: 30000, step: 10,
        }).on("change", () => this.saveTransitionConfig());
        const minimumCover = timingFolder.addInput(this._transitionUi, "minimumCoverMs", {
            label: "minimumCoverMs", min: 0, max: 10000, step: 10,
        }).on("change", () => this.saveTransitionConfig());
        const inbound = timingFolder.addInput(this._transitionUi, "inboundMs", {
            label: "inboundMs", min: 16, max: 30000, step: 10,
        }).on("change", () => this.saveTransitionConfig());
        const handoffFade = timingFolder.addInput(this._transitionUi, "handoffFadeMs", {
            label: "handoffFadeMs", min: 0, max: 10000, step: 10,
        }).on("change", () => this.saveTransitionConfig());

        addConfigSectionBlade({
            folder: timingFolder,
            title: "REAL RUN · TELEMETRY",
            accent: "#3ddc97",
            tooltip: "Фактический маршрут последней реальной смены проекта.",
        });
        const phase = timingFolder.addInput(this._transitionTelemetryUi, "phase", { label: "phase" });
        const route = timingFolder.addInput(this._transitionTelemetryUi, "route", { label: "route" });
        const lastTiming = timingFolder.addInput(this._transitionTelemetryUi, "lastTiming", {
            label: "last real",
        });
        [phase, route, lastTiming].forEach((input) => {
            input.disabled = true;
        });
        this._refreshables.push(outbound, minimumCover, inbound, handoffFade, phase, route, lastTiming);

        addConfigDescriptionList({ folder: timingFolder, items: BASE_SITE_TRANSITION_INFO });
        addConfigFieldHelpOverlay({
            folder: timingFolder,
            title: "Фазовый тайминг SITE-перехода",
            fields: [
                { api: outbound, ...BASE_SITE_TRANSITION_FIELDS.outboundMs },
                { api: minimumCover, ...BASE_SITE_TRANSITION_FIELDS.minimumCoverMs },
                { api: inbound, ...BASE_SITE_TRANSITION_FIELDS.inboundMs },
                { api: handoffFade, ...BASE_SITE_TRANSITION_FIELDS.handoffFadeMs },
                { api: phase, ...BASE_SITE_TRANSITION_FIELDS.phase },
                { api: route, ...BASE_SITE_TRANSITION_FIELDS.route },
                { api: lastTiming, ...BASE_SITE_TRANSITION_FIELDS.lastTiming },
            ],
        });
        addConfigResetButton({
            folder: timingFolder,
            target: this._transitionUi as unknown as Record<string, any>,
            getDefaults: () => {
                const defaults = createLauncherGlobalConfig();
                const timing = resolveSiteTransitionTiming(defaults);
                return {
                    outboundMs: timing.outboundMs,
                    minimumCoverMs: defaults.sceneTransition.minimumCoverMs,
                    inboundMs: timing.inboundMs,
                    handoffFadeMs: timing.handoffFadeMs,
                };
            },
            tooltip: "Reset Timing · SITE",
            onReset: () => this.saveTransitionConfig(),
        });

        addConfigSectionBlade({
            folder,
            title: "CAPTURE · SITE",
            accent: LAUNCHER_RUNTIME_SITE_ACCENT,
            tooltip: "Стоимость переходных snapshot; выбор содержания кадра настраивается отдельно.",
        });
        const snapshotScale = folder.addInput(this._transitionUi, "snapshotScale", {
            label: "snapshotScale", min: 0.25, max: 1, step: 0.05,
        }).on("change", () => this.saveTransitionConfig());
        const maxDpr = folder.addInput(this._transitionUi, "maxDpr", {
            label: "maxDpr", min: 0.5, max: 3, step: 0.05,
        }).on("change", () => this.saveTransitionConfig());
        this._refreshables.push(enabled, snapshotScale, maxDpr);

        addConfigDescriptionList({ folder, items: BASE_PROJECT_TRANSITION_INFO });
        addConfigFieldHelpOverlay({
            folder,
            title: "Глобальный переход между проектами",
            fields: [
                { api: enabled, ...BASE_PROJECT_TRANSITION_FIELDS.enabled },
                { api: this._transitionModeList.api, ...BASE_PROJECT_TRANSITION_FIELDS.mode },
                { api: snapshotScale, ...BASE_PROJECT_TRANSITION_FIELDS.snapshotScale },
                { api: maxDpr, ...BASE_PROJECT_TRANSITION_FIELDS.maxDpr },
            ],
        });
        addConfigResetButton({
            folder,
            target: this._transitionUi as unknown as Record<string, any>,
            getDefaults: () => {
                const defaults = createLauncherGlobalConfig();
                const timing = resolveSiteTransitionTiming(defaults);
                return {
                    enabled: defaults.sceneTransition.enabled,
                    mode: defaults.loader.transition.mode,
                    outboundMs: timing.outboundMs,
                    minimumCoverMs: defaults.sceneTransition.minimumCoverMs,
                    inboundMs: timing.inboundMs,
                    handoffFadeMs: timing.handoffFadeMs,
                    snapshotScale: defaults.sceneTransition.snapshotScale,
                    maxDpr: defaults.sceneTransition.maxDpr,
                };
            },
            tooltip: "Reset Scene transition · SITE",
            onReset: () => this.saveTransitionConfig(),
        });

        this.initWindGui(folder);
        this.initPreviewStudio(folder);
    }

    private initWindGui(parent: FolderApi) {
        const folder = parent.addFolder({ title: "Wind dissolve · SITE", expanded: false });
        folder.element.classList.add("soulmine-site-scope");
        decorateTweakpaneFolder(folder, LAUNCHER_RUNTIME_SITE_ACCENT);
        const enabled = folder.addInput(this._windUi, "enabled", { label: "enabled" })
            .on("change", () => this.saveTransitionConfig());
        const speed = folder.addInput(this._windUi, "speed", {
            label: "speed", min: 0.01, max: 20, step: 0.01,
        }).on("change", () => this.saveTransitionConfig());
        const direction = folder.addInput(this._windUi, "directionDeg", {
            label: "directionDeg", min: -180, max: 180, step: 1,
        }).on("change", () => this.saveTransitionConfig());
        const noiseScale = folder.addInput(this._windUi, "noiseScale", {
            label: "noiseScale", min: 0.25, max: 30, step: 0.05,
        }).on("change", () => this.saveTransitionConfig());
        const turbulence = folder.addInput(this._windUi, "turbulence", {
            label: "turbulence", min: 0, max: 1, step: 0.01,
        }).on("change", () => this.saveTransitionConfig());
        const smear = folder.addInput(this._windUi, "smear", {
            label: "smear", min: 0, max: 0.45, step: 0.005,
        }).on("change", () => this.saveTransitionConfig());
        const edgeSoftness = folder.addInput(this._windUi, "edgeSoftness", {
            label: "edgeSoftness", min: 0.001, max: 0.25, step: 0.001,
        }).on("change", () => this.saveTransitionConfig());
        const color = folder.addInput(this._windUi, "color", { label: "color" })
            .on("change", () => this.saveTransitionConfig());
        this._refreshables.push(
            enabled,
            speed,
            direction,
            noiseScale,
            turbulence,
            smear,
            edgeSoftness,
            color,
        );
        addConfigDescriptionList({ folder, items: BASE_WIND_DISSOLVE_INFO });
        addConfigFieldHelpOverlay({
            folder,
            title: "Встроенный глобальный Wind dissolve",
            fields: [
                { api: enabled, ...BASE_WIND_DISSOLVE_FIELDS.enabled },
                { api: speed, ...BASE_WIND_DISSOLVE_FIELDS.speed },
                { api: direction, ...BASE_WIND_DISSOLVE_FIELDS.directionDeg },
                { api: noiseScale, ...BASE_WIND_DISSOLVE_FIELDS.noiseScale },
                { api: turbulence, ...BASE_WIND_DISSOLVE_FIELDS.turbulence },
                { api: smear, ...BASE_WIND_DISSOLVE_FIELDS.smear },
                { api: edgeSoftness, ...BASE_WIND_DISSOLVE_FIELDS.edgeSoftness },
                { api: color, ...BASE_WIND_DISSOLVE_FIELDS.color },
            ],
        });
        addConfigResetButton({
            folder,
            target: this._windUi as unknown as Record<string, any>,
            getDefaults: () => ({ ...createLauncherGlobalConfig().loader.transition.windDissolve }),
            tooltip: "Reset Wind dissolve · SITE",
            onReset: () => this.saveTransitionConfig(),
        });
    }

    private initPreviewStudio(parent: FolderApi) {
        const folder = parent.addFolder({ title: "Preview Studio · SESSION", expanded: true });
        folder.element.classList.add("soulmine-site-scope");
        decorateTweakpaneFolder(folder, "#b778ff");

        this._previewPresetList = addExplicitListBlade({
            folder,
            label: "preview load",
            value: this._previewUi.loadPreset,
            options: [
                { text: "Fast · 1 s", value: "fast" },
                { text: "Normal · 3 s", value: "normal" },
                { text: "Slow · 5 s", value: "slow" },
                { text: "Custom", value: "custom" },
            ],
            onChange: (value) => {
                this._previewUi.loadPreset = value;
                this._port.updatePreviewSettings({ loadPreset: value });
            },
        });
        const customTiming = folder.addInput(this._previewUi, "simulatedLoadMs", {
            label: "preview load ms", min: 0, max: 15000, step: 100,
        }).on("change", () => {
            this._previewUi.loadPreset = "custom";
            this._port.updatePreviewSettings({
                loadPreset: "custom",
                simulatedLoadMs: this._previewUi.simulatedLoadMs,
            });
        });
        const pauseScene = folder.addInput(this._previewUi, "pauseScene", { label: "pause live scene" })
            .on("change", () => this._port.updatePreviewSettings({ pauseScene: this._previewUi.pauseScene }));
        const autoReplay = folder.addInput(this._previewUi, "autoReplay", { label: "auto replay tuning" })
            .on("change", () => this._port.updatePreviewSettings({ autoReplay: this._previewUi.autoReplay }));

        addConfigSectionBlade({
            folder,
            title: "ONE FRAME · DISSOLVE",
            accent: "#55d6ff",
            tooltip: "Растворить текущий стабильный кадр в тёмный фон и вернуться к live-сцене.",
        });
        const previewCurrent = folder.addButton({ title: "Preview current dissolve" });
        previewCurrent.element.title = "Захватить текущий кадр, остановить render и проверить растворение одной картинки.";
        previewCurrent.on("click", () => this.runAction(
            "preview current dissolve",
            () => this._port.previewCurrentDissolve(),
        ));

        addConfigSectionBlade({
            folder,
            title: "TWO FRAMES · A → B",
            accent: "#b778ff",
            tooltip: "Кадры A/B хранятся только в памяти этой вкладки.",
        });
        const captureA = folder.addButton({ title: "1 · Capture source A" });
        captureA.element.title = "Сохранить стабильный кадр текущего проекта как A в памяти сессии.";
        captureA.on("click", () => this.runAction("capture source A", () => this._port.capturePreviewSource()));
        const captureB = folder.addButton({ title: "2 · Refresh B and play A → B" });
        captureB.element.title = "Обновить B текущим стабильным кадром и сразу проиграть переход из сохранённого A.";
        captureB.on("click", () => this.runAction(
            "capture B and play",
            () => this._port.capturePreviewTargetAndPlay(),
        ));
        const replay = folder.addButton({ title: "Replay saved A → B" });
        replay.element.title = "Повторить сохранённую пару без повторного переключения проекта.";
        replay.on("click", () => this.runAction("replay A to B", () => this._port.replayTransitionPreview()));
        const resume = folder.addButton({ title: "Stop preview · Resume live" });
        resume.element.title = "Остановить preview-overlay и гарантированно возобновить render активной сцены.";
        resume.on("click", () => this._port.closeTransitionPreview());

        const state = folder.addInput(this._previewUi, "state", { label: "state" });
        const adapter = folder.addInput(this._previewUi, "adapterStatus", { label: "shader" });
        const source = folder.addInput(this._previewUi, "source", { label: "source A" });
        const target = folder.addInput(this._previewUi, "target", { label: "target B" });
        const timeline = folder.addInput(this._previewUi, "timeline", { label: "timeline" });
        const lastTiming = folder.addInput(this._previewUi, "lastTiming", { label: "last run" });
        const error = folder.addInput(this._previewUi, "error", { label: "fallback / error" });
        [state, adapter, source, target, timeline, lastTiming, error].forEach((input) => {
            input.disabled = true;
        });
        this._refreshables.push(
            customTiming,
            pauseScene,
            autoReplay,
            state,
            adapter,
            source,
            target,
            timeline,
            lastTiming,
            error,
        );

        addConfigDescriptionList({ folder, items: BASE_TRANSITION_PREVIEW_INFO });
        addConfigFieldHelpOverlay({
            folder,
            title: "Тестирование перехода без сборки",
            fields: [
                { api: this._previewPresetList.api, ...BASE_TRANSITION_PREVIEW_FIELDS.loadPreset },
                { api: customTiming, ...BASE_TRANSITION_PREVIEW_FIELDS.simulatedLoadMs },
                { api: pauseScene, ...BASE_TRANSITION_PREVIEW_FIELDS.pauseScene },
                { api: autoReplay, ...BASE_TRANSITION_PREVIEW_FIELDS.autoReplay },
                { api: state, ...BASE_TRANSITION_PREVIEW_FIELDS.state },
                { api: adapter, ...BASE_TRANSITION_PREVIEW_FIELDS.adapterStatus },
                { api: source, ...BASE_TRANSITION_PREVIEW_FIELDS.source },
                { api: target, ...BASE_TRANSITION_PREVIEW_FIELDS.target },
                { api: timeline, ...BASE_TRANSITION_PREVIEW_FIELDS.timeline },
                { api: lastTiming, ...BASE_TRANSITION_PREVIEW_FIELDS.lastTiming },
                { api: error, ...BASE_TRANSITION_PREVIEW_FIELDS.error },
            ],
        });
    }

    private initRelauncherGui(parent: FolderApi) {
        const folder = parent.addFolder({ title: "Scene relauncher · SITE", expanded: false });
        folder.element.classList.add("soulmine-site-scope");
        decorateTweakpaneFolder(folder, LAUNCHER_RUNTIME_SITE_ACCENT);

        const activeProject = folder.addInput(this._statusUi, "activeProject", { label: "project" });
        const revision = folder.addInput(this._statusUi, "revision", { label: "revision" });
        const runtimeState = folder.addInput(this._statusUi, "runtimeState", { label: "state" });
        activeProject.disabled = true;
        revision.disabled = true;
        runtimeState.disabled = true;
        this._refreshables.push(activeProject, revision, runtimeState);

        this._applyModeList = addExplicitListBlade({
            folder,
            label: "new build",
            value: this._snapshot.applyMode,
            options: [
                { text: "Apply automatically", value: "auto" },
                { text: "Hold new build", value: "hold" },
            ],
            onChange: (value) => this._port.setApplyMode(value),
        });

        const checkButton = folder.addButton({ title: "Check bundle" });
        checkButton.element.title = "Проверить ревизию JS-файла. Эта команда не запускает webpack-сборку.";
        checkButton.on("click", () => this.runAction(
            "check bundle",
            () => this._port.checkActiveProjectBundle(),
        ));
        this._applyPendingButton = folder.addButton({ title: "Apply pending build" });
        this._applyPendingButton.element.title = "Применить уже обнаруженную сборку. Исходники эта команда не собирает.";
        this._applyPendingButton.on("click", () => this.runAction(
            "apply pending build",
            () => this._port.applyPending(),
        ));
        const relaunchButton = folder.addButton({ title: "Relaunch active" });
        relaunchButton.element.title = "Принудительно перечитать bundle и пересоздать только активную сцену под общей заставкой.";
        relaunchButton.on("click", () => this.runAction(
            "relaunch active project",
            () => this._port.requestActiveProjectRelaunch({ reason: "manual" }),
        ));
        const shellReloadButton = folder.addButton({ title: "Reload launcher shell" });
        shellReloadButton.element.title = "Полностью обновить текущую вкладку и применить новую сборку оболочки launcher.";
        shellReloadButton.on("click", () => this._port.reloadShellNow());

        addConfigDescriptionList({ folder, items: BASE_LAUNCHER_RELAUNCHER_INFO });
        addConfigFieldHelpOverlay({
            folder,
            title: "Состояние Scene relauncher",
            fields: [
                { api: activeProject, ...BASE_LAUNCHER_RUNTIME_FIELDS.activeProject },
                { api: revision, ...BASE_LAUNCHER_RUNTIME_FIELDS.revision },
                { api: this._applyModeList.api, ...BASE_LAUNCHER_RUNTIME_FIELDS.applyMode },
                { api: runtimeState, ...BASE_LAUNCHER_RUNTIME_FIELDS.runtimeState },
            ],
        });
    }

    private saveLoaderConfig() {
        this._port.updateGlobalConfig({
            loader: {
                profile: this._loaderUi.profile as any,
                criticalBackdropOpacity: this._loaderUi.criticalBackdropOpacity,
                releaseCriticalBackdropOpacity: this._loaderUi.releaseCriticalBackdropOpacity,
                backgroundBackdropOpacity: this._loaderUi.backgroundBackdropOpacity,
                criticalMinimumVisibleMs: this._loaderUi.criticalMinimumVisibleMs,
                releaseCriticalMinimumVisibleMs: this._loaderUi.releaseCriticalMinimumVisibleMs,
                transition: {
                    fadeDurationMs: this._loaderUi.fadeDurationMs,
                    fadeEasing: this._loaderUi.fadeEasing,
                },
            },
        });
    }

    private saveTransitionConfig() {
        this._port.updateGlobalConfig({
            loader: {
                transition: {
                    mode: this._transitionUi.mode as any,
                    windDissolve: { ...this._windUi },
                },
            },
            sceneTransition: {
                enabled: this._transitionUi.enabled,
                outboundMs: this._transitionUi.outboundMs,
                minimumCoverMs: this._transitionUi.minimumCoverMs,
                inboundMs: this._transitionUi.inboundMs,
                handoffFadeMs: this._transitionUi.handoffFadeMs,
                snapshotScale: this._transitionUi.snapshotScale,
                maxDpr: this._transitionUi.maxDpr,
            },
        });
    }

    private syncSnapshot(snapshot: LauncherRuntimeSnapshot) {
        this._snapshot = snapshot;
        this.syncConfigUi(snapshot.config);
        this.syncStatusUi(snapshot);
        this.refresh();
    }

    private syncConfigUi(config: LauncherGlobalConfig) {
        const loader = config.loader;
        this._loaderUi.profile = loader.profile;
        this._loaderUi.criticalBackdropOpacity = loader.criticalBackdropOpacity;
        this._loaderUi.releaseCriticalBackdropOpacity = loader.releaseCriticalBackdropOpacity;
        this._loaderUi.backgroundBackdropOpacity = loader.backgroundBackdropOpacity;
        this._loaderUi.criticalMinimumVisibleMs = loader.criticalMinimumVisibleMs;
        this._loaderUi.releaseCriticalMinimumVisibleMs = loader.releaseCriticalMinimumVisibleMs;
        this._loaderUi.fadeDurationMs = loader.transition.fadeDurationMs;
        this._loaderUi.fadeEasing = loader.transition.fadeEasing;
        const timing = resolveSiteTransitionTiming(config);
        this._transitionUi.enabled = config.sceneTransition.enabled;
        this._transitionUi.mode = loader.transition.mode;
        this._transitionUi.outboundMs = timing.outboundMs;
        this._transitionUi.minimumCoverMs = config.sceneTransition.minimumCoverMs;
        this._transitionUi.inboundMs = timing.inboundMs;
        this._transitionUi.handoffFadeMs = timing.handoffFadeMs;
        this._transitionUi.snapshotScale = config.sceneTransition.snapshotScale;
        this._transitionUi.maxDpr = config.sceneTransition.maxDpr;
        Object.assign(this._windUi, loader.transition.windDissolve);
    }

    private syncStatusUi(snapshot: LauncherRuntimeSnapshot) {
        this._statusUi.shellSource = snapshot.shell.status;
        this._statusUi.projectSource = snapshot.project.status;
        this._statusUi.activeProject = snapshot.project.name || "—";
        this._statusUi.revision = shortRevision(
            snapshot.project.availableRevision || snapshot.project.loadedRevision,
        );
        this._statusUi.applyMode = snapshot.applyMode === "auto"
            ? "Apply automatically"
            : "Hold new build";
        this._statusUi.runtimeState = getRuntimeState(snapshot);
        this._previewUi.loadPreset = snapshot.preview.settings.loadPreset;
        this._previewUi.simulatedLoadMs = snapshot.preview.settings.simulatedLoadMs;
        this._previewUi.pauseScene = snapshot.preview.settings.pauseScene;
        this._previewUi.autoReplay = snapshot.preview.settings.autoReplay;
        this._previewUi.state = snapshot.preview.state.toUpperCase();
        this._previewUi.adapterStatus = snapshot.preview.adapterStatus;
        this._previewUi.source = formatPreviewSlot(snapshot.preview.source);
        this._previewUi.target = formatPreviewSlot(snapshot.preview.target);
        this._previewUi.timeline = snapshot.preview.timeline || "—";
        this._previewUi.lastTiming = snapshot.preview.lastTiming || "—";
        this._previewUi.error = snapshot.preview.error || "—";
        const telemetry = snapshot.transition as LauncherRuntimeSnapshot["transition"]
            & SiteTransitionTelemetry;
        this._transitionTelemetryUi.phase = snapshot.transition.state.toUpperCase();
        this._transitionTelemetryUi.route = telemetry.route || "—";
        this._transitionTelemetryUi.lastTiming = telemetry.lastTiming || "—";
    }

    private refresh() {
        if (this._folder) {
            this._folder.title = `Launcher Runtime · ${this._snapshot.shell.status} · ${this._snapshot.project.status}`;
            this._folder.element.dataset.projectSource = getProjectSourceDataset(this._snapshot);
        }
        this._profileList?.sync(this._loaderUi.profile);
        this._transitionModeList?.sync(this._transitionUi.mode);
        this._previewPresetList?.sync(this._previewUi.loadPreset);
        this._applyModeList?.sync(this._snapshot.applyMode);
        this._refreshables.forEach((binding) => binding?.refresh?.());
        if (this._applyPendingButton) {
            this._applyPendingButton.disabled = !(
                this._snapshot.project.pending || this._snapshot.shell.pending
            );
        }
        this._sourceHeaderAction?.refresh();
        this._applyHeaderAction?.refresh();
    }

    private runAction(label: string, action: () => Promise<unknown>) {
        void action().catch((error) => {
            console.error(`[Launcher Runtime] Cannot ${label}`, error);
        });
    }
}
