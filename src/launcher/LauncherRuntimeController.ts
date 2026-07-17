import {
    LAUNCHER_RUNTIME_PORT_VERSION,
    type LauncherApplyMode,
    type LauncherGlobalConfig,
    type LauncherGlobalConfigPatch,
    type LauncherPreviewRuntime,
    type LauncherPreviewSettings,
    type LauncherProjectRelaunchRequest,
    type LauncherRuntimeListener,
    type LauncherRuntimePort,
    type LauncherRuntimeSnapshot,
    type LauncherTransitionState,
} from "../base/launcher/LauncherRuntimePort";
import {
    createLauncherGlobalConfig,
    mergeLauncherGlobalConfig,
} from "../base/launcher/LauncherRuntimeConfig";
import { applySoulmineLoaderConfigToDocument } from "../base/loader/SoulmineLoaderConfig";
import {
    getLoadedProjectBundleRevision,
    inspectProjectBundleRevision,
    shouldCheckDevBundleRevision,
} from "../projects/ProjectRegistry";
import { LauncherSceneTransition } from "./LauncherSceneTransition";
import {
    LAUNCHER_PREVIEW_SETTINGS_DEFAULTS,
    formatLauncherPreviewTimeline,
    mergeLauncherPreviewSettings,
} from "./LauncherTransitionPreview";

type DevBuildState = "connecting" | "building" | "success" | "error";

type DevBuildSnapshot = {
    state: DevBuildState;
    buildId: number;
    hash: string;
    errors: number;
    warnings: number;
};

export type LauncherFrameCapture = {
    snapshot: HTMLCanvasElement;
    release: () => void;
};

export type LauncherActiveProjectBinding = {
    projectId: string;
    projectName: string;
    bundleUrl: string | null;
    canvas: HTMLCanvasElement | null;
    captureFrameAndPause: (reason: string) => Promise<LauncherFrameCapture>;
    relaunch: (request: LauncherProjectRelaunchRequest) => Promise<boolean>;
};

type ProjectSwitchSession = LauncherFrameCapture & {
    projectName: string;
};

type PreviewCapture = {
    snapshot: HTMLCanvasElement;
    projectName: string;
    capturedAt: number;
};

const DEV_RELOAD_ENDPOINT = "/__soulmine_dev_reload/events";
const CONFIG_STORAGE_KEY = "__soulmine_launcher_global_config_v2__";
const LEGACY_CONFIG_STORAGE_KEY = "__soulmine_launcher_global_config_v1__";
const APPLY_MODE_SESSION_KEY = "__soulmine_dev_reload_gate_locked__";
const BEFORE_RELOAD_EVENT = "soulmine:dev-before-reload";
const BUNDLE_MONITOR_INTERVAL_MS = 2500;

export class LauncherRuntimeController implements LauncherRuntimePort {
    readonly version = LAUNCHER_RUNTIME_PORT_VERSION;

    private _config: LauncherGlobalConfig;
    private _applyMode: LauncherApplyMode;
    private readonly _listeners = new Set<LauncherRuntimeListener>();
    private readonly _transition: LauncherSceneTransition;
    private _activeProject: LauncherActiveProjectBinding | null = null;
    private _projectSwitch: ProjectSwitchSession | null = null;
    private _previewSource: PreviewCapture | null = null;
    private _previewTarget: PreviewCapture | null = null;
    private _previewRelease: (() => void) | null = null;
    private _previewToken = 0;
    private _previewReplayTimer: number | null = null;
    private _shellEvents: EventSource | null = null;
    private _activeShellBuildId: number | null = null;
    private _bundleMonitorTimer: number | null = null;
    private _disposed = false;
    private _snapshot: LauncherRuntimeSnapshot;

    constructor() {
        this._config = this._readConfig();
        this._applyMode = this._readApplyMode();
        const previewSettings = { ...LAUNCHER_PREVIEW_SETTINGS_DEFAULTS };
        this._snapshot = {
            version: LAUNCHER_RUNTIME_PORT_VERSION,
            applyMode: this._applyMode,
            config: this._config,
            shell: {
                status: shouldCheckDevBundleRevision() ? "SITE CONNECTING" : "SITE OFFLINE",
                buildId: 0,
                hash: "",
                errors: 0,
                warnings: 0,
                pending: false,
            },
            project: {
                name: null,
                bundleUrl: null,
                status: "JS BUNDLE",
                loadedRevision: null,
                availableRevision: null,
                error: null,
                busy: false,
                pending: false,
            },
            transition: { state: "idle", error: null },
            preview: {
                state: "idle",
                settings: previewSettings,
                source: null,
                target: null,
                adapterStatus: "READY",
                timeline: this._formatPreviewTimeline(previewSettings),
                lastTiming: "—",
                error: null,
            },
        };
        this._transition = new LauncherSceneTransition({
            getConfig: () => this._config,
            onAdapterStatusChange: (status, reason = null) => {
                this._snapshot.preview.adapterStatus = status;
                this._snapshot.preview.error = status === "FALLBACK" && reason ? reason : null;
                this._emit();
            },
        });

        applySoulmineLoaderConfigToDocument(this._config.loader as any);
        this._syncDocumentMode();
        this._installBridge();
        this._connectShellEvents();
        this._startBundleMonitor();
    }

    getSnapshot(): LauncherRuntimeSnapshot {
        return {
            ...this._snapshot,
            config: createLauncherGlobalConfig(this._config),
            shell: { ...this._snapshot.shell },
            project: { ...this._snapshot.project },
            transition: { ...this._snapshot.transition },
            preview: {
                ...this._snapshot.preview,
                settings: { ...this._snapshot.preview.settings },
                source: this._snapshot.preview.source ? { ...this._snapshot.preview.source } : null,
                target: this._snapshot.preview.target ? { ...this._snapshot.preview.target } : null,
            },
        };
    }

    subscribe(listener: LauncherRuntimeListener) {
        this._listeners.add(listener);
        listener(this.getSnapshot());
        return () => this._listeners.delete(listener);
    }

    updateGlobalConfig(patch: LauncherGlobalConfigPatch) {
        this._config = mergeLauncherGlobalConfig(this._config, patch);
        this._snapshot.config = this._config;
        this._writeConfig();
        applySoulmineLoaderConfigToDocument(this._config.loader as any);
        this._snapshot.preview.timeline = this._formatPreviewTimeline(this._snapshot.preview.settings);
        this._emit();
        if (patch.loader?.transition || patch.sceneTransition) this._schedulePreviewReplay();
        return createLauncherGlobalConfig(this._config);
    }

    resetGlobalConfig() {
        this._config = createLauncherGlobalConfig();
        this._snapshot.config = this._config;
        this._writeConfig();
        applySoulmineLoaderConfigToDocument(this._config.loader as any);
        this._snapshot.preview.timeline = this._formatPreviewTimeline(this._snapshot.preview.settings);
        this._emit();
        this._schedulePreviewReplay();
        return createLauncherGlobalConfig(this._config);
    }

    setApplyMode(mode: LauncherApplyMode) {
        if (mode !== "auto" && mode !== "hold") return;
        const shouldApply = this._applyMode === "hold" && mode === "auto";
        this._applyMode = mode;
        this._snapshot.applyMode = mode;
        this._writeApplyMode();
        this._syncDocumentMode();
        this._emit();
        if (shouldApply) void this.applyPending();
    }

    async applyPending() {
        if (this._snapshot.shell.pending) {
            this.reloadShellNow();
            return true;
        }
        if (!this._snapshot.project.pending) return false;
        return this.requestActiveProjectRelaunch({ reason: "bundle-update" });
    }

    reloadShellNow() {
        window.dispatchEvent(new CustomEvent(BEFORE_RELOAD_EVENT, {
            detail: { reason: "launcher-runtime" },
        }));
        window.location.reload();
    }

    async checkActiveProjectBundle() {
        const active = this._activeProject;
        if (!active || !active.bundleUrl || this._snapshot.project.busy) return false;
        const projectName = active.projectName;
        this._snapshot.project.status = "JS CHECKING";
        this._snapshot.project.error = null;
        this._emit();

        const check = await inspectProjectBundleRevision(projectName);
        if (this._activeProject?.projectName !== projectName) return false;
        if (!check.ok) {
            this._snapshot.project.status = "JS ERROR";
            this._snapshot.project.error = check.error || "Не удалось проверить JS bundle";
            this._emit();
            return false;
        }

        let loadedRevision = getLoadedProjectBundleRevision(projectName)
            ?? this._snapshot.project.loadedRevision;
        if (!loadedRevision && check.revision) loadedRevision = check.revision;
        this._snapshot.project.loadedRevision = loadedRevision;
        this._snapshot.project.availableRevision = check.revision;
        const changed = Boolean(check.revision && loadedRevision && check.revision !== loadedRevision);
        this._snapshot.project.pending = changed;
        this._snapshot.project.status = changed ? "JS NEW" : "JS BUNDLE";
        this._snapshot.project.error = null;
        this._emit();

        if (changed && this._applyMode === "auto") {
            await this.requestActiveProjectRelaunch({ projectName, reason: "bundle-update" });
        }
        return changed;
    }

    async requestActiveProjectRelaunch(request: LauncherProjectRelaunchRequest) {
        const active = this._activeProject;
        if (!active || this._snapshot.project.busy) return false;
        if (request.projectName && request.projectName !== active.projectName) return false;

        this._snapshot.project.busy = true;
        this._snapshot.project.error = null;
        this._emit();
        try {
            const applied = await active.relaunch(request);
            if (!applied) {
                this._snapshot.project.status = "JS ERROR";
                this._snapshot.project.error = "Активная сцена не была перезапущена";
                return false;
            }
            const loadedRevision = getLoadedProjectBundleRevision(active.projectName)
                ?? this._snapshot.project.availableRevision;
            this._snapshot.project.loadedRevision = loadedRevision;
            this._snapshot.project.availableRevision = loadedRevision;
            this._snapshot.project.pending = false;
            this._snapshot.project.status = "JS BUNDLE";
            return true;
        } catch (error) {
            this._snapshot.project.status = "JS ERROR";
            this._snapshot.project.error = this._errorMessage(error);
            return false;
        } finally {
            this._snapshot.project.busy = false;
            this._emit();
        }
    }

    /** Capture and hold A before the old BaseApp is disposed. First load returns false. */
    async beginProjectSwitch() {
        this._cancelPreviewPlayback(false);
        this.abortProjectSwitch(false);
        const active = this._activeProject;
        if (!active || !this._config.sceneTransition.enabled) {
            this._setTransitionState("loading");
            return false;
        }
        this._setTransitionState("capturing-old");
        try {
            const capture = await active.captureFrameAndPause("launcher:project-switch-old");
            this._projectSwitch = { ...capture, projectName: active.projectName };
            this._transition.hold(capture.snapshot);
            this._setTransitionState("loading");
            return true;
        } catch (error) {
            this._setTransitionState("loading", this._errorMessage(error));
            return false;
        }
    }

    /** Capture stable B, keep it paused, render A→B, fade to live B, then resume. */
    async completeProjectSwitch(beforePlayback?: () => Promise<void>) {
        const session = this._projectSwitch;
        if (!session) {
            await this.waitForActiveStableFrame();
            await beforePlayback?.();
            this._setTransitionState("idle");
            return false;
        }
        const active = this._activeProject;
        if (!active) {
            this.abortProjectSwitch();
            return false;
        }
        this._setTransitionState("capturing-new");
        let nextCapture: LauncherFrameCapture | null = null;
        try {
            nextCapture = await active.captureFrameAndPause("launcher:project-switch-new");
            await beforePlayback?.();
            this._setTransitionState("playing");
            await this._transition.play(session.snapshot, nextCapture.snapshot, "old-to-new");
            this._setTransitionState("idle");
            return true;
        } catch (error) {
            this._setTransitionState("error", this._errorMessage(error));
            await this._transition.revealHeld();
            return false;
        } finally {
            nextCapture?.release();
            session.release();
            if (this._projectSwitch === session) this._projectSwitch = null;
        }
    }

    async waitForActiveStableFrame() {
        const active = this._activeProject;
        if (!active) return false;
        try {
            const capture = await active.captureFrameAndPause("launcher:first-stable-frame");
            capture.release();
            return true;
        } catch (error) {
            console.warn("[LauncherRuntime] Stable frame was not captured.", error);
            return false;
        }
    }

    abortProjectSwitch(reveal = true) {
        const session = this._projectSwitch;
        this._projectSwitch = null;
        session?.release();
        if (reveal) void this._transition.revealHeld();
        else this._transition.cancel();
        this._setTransitionState("idle");
    }

    updatePreviewSettings(patch: Partial<LauncherPreviewSettings>): LauncherPreviewRuntime {
        const settings = mergeLauncherPreviewSettings(this._snapshot.preview.settings, patch);
        this._snapshot.preview.settings = settings;
        this._snapshot.preview.timeline = this._formatPreviewTimeline(settings);
        this._emit();
        this._schedulePreviewReplay();
        return this.getSnapshot().preview;
    }

    async previewCurrentDissolve() {
        this._cancelPreviewPlayback(false);
        const capture = await this._captureActive("launcher:preview-current");
        if (!capture) return false;
        this._previewSource = capture.preview;
        this._previewTarget = null;
        this._syncPreviewSlots();
        return this._playPreview(capture.preview, null, capture.release);
    }

    async capturePreviewSource() {
        this._cancelPreviewPlayback(false);
        const capture = await this._captureActive("launcher:preview-source");
        if (!capture) return false;
        capture.release();
        this._previewSource = capture.preview;
        this._previewTarget = null;
        this._snapshot.preview.state = "captured-a";
        this._snapshot.preview.error = null;
        this._syncPreviewSlots();
        this._emit();
        return true;
    }

    async capturePreviewTargetAndPlay() {
        if (!this._previewSource) {
            this._setPreviewError("Сначала сохраните кадр A");
            return false;
        }
        this._cancelPreviewPlayback(false);
        const capture = await this._captureActive("launcher:preview-target");
        if (!capture) return false;
        this._previewTarget = capture.preview;
        this._syncPreviewSlots();
        return this._playPreview(this._previewSource, this._previewTarget, capture.release);
    }

    async replayTransitionPreview() {
        if (!this._previewSource) {
            this._setPreviewError("Нет сохранённого кадра A");
            return false;
        }
        if (
            this._previewTarget
            && this._activeProject?.projectName !== this._previewTarget.projectName
        ) {
            this._setPreviewError(`Откройте target B: ${this._previewTarget.projectName}`);
            return false;
        }
        this._cancelPreviewPlayback(false);
        const capture = await this._captureActive("launcher:preview-replay");
        if (!capture) return false;
        const target = this._previewTarget;
        return this._playPreview(this._previewSource, target, capture.release);
    }

    closeTransitionPreview() {
        this._cancelPreviewPlayback(true);
    }

    previewTransition() {
        return this.previewCurrentDissolve();
    }

    setActiveProject(binding: LauncherActiveProjectBinding) {
        this._activeProject = binding;
        const loadedRevision = getLoadedProjectBundleRevision(binding.projectName);
        this._snapshot.project = {
            name: binding.projectName,
            bundleUrl: binding.bundleUrl,
            status: "JS BUNDLE",
            loadedRevision,
            availableRevision: loadedRevision,
            error: null,
            busy: false,
            pending: false,
        };
        this._emit();
        if (shouldCheckDevBundleRevision() && !document.hidden) void this.checkActiveProjectBundle();
    }

    captureCanvas(canvas: HTMLCanvasElement) {
        return this._transition.capture(canvas);
    }

    updateActiveProjectCanvas(canvas: HTMLCanvasElement | null) {
        if (this._activeProject) this._activeProject.canvas = canvas;
    }

    clearActiveProject(projectName?: string) {
        if (projectName && this._activeProject?.projectName !== projectName) return;
        this._activeProject = null;
        this._snapshot.project = {
            name: null,
            bundleUrl: null,
            status: "JS BUNDLE",
            loadedRevision: null,
            availableRevision: null,
            error: null,
            busy: false,
            pending: false,
        };
        this._emit();
    }

    coverScene(canvas: HTMLCanvasElement | null | undefined) {
        if (!canvas) return false;
        try {
            return this._transition.hold(this._transition.capture(canvas));
        } catch (error) {
            return false;
        }
    }

    revealScene() {
        return this._transition.revealHeld();
    }

    cancelSceneTransition() {
        this._transition.cancel();
    }

    dispose() {
        if (this._disposed) return;
        this._disposed = true;
        document.documentElement.dataset.soulmineLauncherRuntime = "disposed";
        this._shellEvents?.close();
        this._shellEvents = null;
        if (this._bundleMonitorTimer != null) window.clearInterval(this._bundleMonitorTimer);
        if (this._previewReplayTimer != null) window.clearTimeout(this._previewReplayTimer);
        this._bundleMonitorTimer = null;
        this._previewReplayTimer = null;
        document.removeEventListener("visibilitychange", this._onVisibilityChange);
        this._cancelPreviewPlayback(false);
        this.abortProjectSwitch(false);
        this._transition.dispose();
        this._listeners.clear();
        if (window.__SOULMINE_LAUNCHER_RUNTIME_V1__ === this) {
            delete window.__SOULMINE_LAUNCHER_RUNTIME_V1__;
        }
    }

    private async _captureActive(reason: string) {
        const active = this._activeProject;
        if (!active) {
            this._setPreviewError("Активный проект ещё не готов");
            return null;
        }
        try {
            const capture = await active.captureFrameAndPause(reason);
            return {
                release: capture.release,
                preview: {
                    snapshot: capture.snapshot,
                    projectName: active.projectName,
                    capturedAt: Date.now(),
                },
            };
        } catch (error) {
            this._setPreviewError(this._errorMessage(error));
            return null;
        }
    }

    private async _playPreview(
        source: PreviewCapture,
        target: PreviewCapture | null,
        pauseRelease: () => void,
    ) {
        const token = ++this._previewToken;
        this._transition.cancel();
        this._previewRelease?.();
        this._previewRelease = this._snapshot.preview.settings.pauseScene ? pauseRelease : null;
        if (!this._previewRelease) pauseRelease();
        this._snapshot.preview.state = "playing";
        this._snapshot.preview.error = null;
        this._setTransitionState("preview");
        this._transition.hold(source.snapshot);
        this._emit();
        const startedAt = this._now();
        try {
            await this._wait(this._snapshot.preview.settings.simulatedLoadMs);
            if (token !== this._previewToken) return false;
            const result = await this._transition.play(
                source.snapshot,
                target?.snapshot ?? null,
                target ? "old-to-new" : "out",
            );
            if (token !== this._previewToken) return false;
            this._snapshot.preview.adapterStatus = this._transition.adapterStatus;
            this._snapshot.preview.lastTiming = `${Math.round(this._now() - startedAt)} ms · ${result.effect}`;
            this._snapshot.preview.state = "tuning";
            this._setTransitionState("tuning");
            return true;
        } catch (error) {
            if (token === this._previewToken) this._setPreviewError(this._errorMessage(error));
            return false;
        } finally {
            if (token === this._previewToken) {
                this._previewRelease?.();
                this._previewRelease = null;
            }
        }
    }

    private _cancelPreviewPlayback(emit: boolean) {
        this._previewToken += 1;
        this._transition.cancel();
        this._previewRelease?.();
        this._previewRelease = null;
        this._snapshot.preview.state = this._previewTarget
            ? "captured-b"
            : this._previewSource
                ? "captured-a"
                : "idle";
        this._snapshot.transition.state = "idle";
        this._snapshot.transition.error = null;
        if (emit) this._emit();
    }

    private _schedulePreviewReplay() {
        if (!this._snapshot.preview.settings.autoReplay || !this._previewSource) return;
        if (this._previewReplayTimer != null) window.clearTimeout(this._previewReplayTimer);
        this._previewReplayTimer = window.setTimeout(() => {
            this._previewReplayTimer = null;
            void this.replayTransitionPreview();
        }, 220);
    }

    private _syncPreviewSlots() {
        this._snapshot.preview.source = this._previewSource ? {
            projectName: this._previewSource.projectName,
            capturedAt: this._previewSource.capturedAt,
        } : null;
        this._snapshot.preview.target = this._previewTarget ? {
            projectName: this._previewTarget.projectName,
            capturedAt: this._previewTarget.capturedAt,
        } : null;
    }

    private _setPreviewError(message: string) {
        this._snapshot.preview.state = "error";
        this._snapshot.preview.error = message;
        this._snapshot.transition.state = "error";
        this._snapshot.transition.error = message;
        this._emit();
    }

    private _setTransitionState(state: LauncherTransitionState, error: string | null = null) {
        this._snapshot.transition.state = state;
        this._snapshot.transition.error = error;
        this._emit();
    }

    private _formatPreviewTimeline(settings: LauncherPreviewSettings) {
        return formatLauncherPreviewTimeline(
            settings,
            this._config.loader.transition.windDissolve.lifetimeMs,
            this._config.loader.transition.fadeDurationMs,
        );
    }

    private _connectShellEvents() {
        if (!shouldCheckDevBundleRevision() || typeof window.EventSource !== "function") return;
        const events = this._shellEvents = new EventSource(DEV_RELOAD_ENDPOINT);
        const onSnapshot = (event: Event) => {
            const snapshot = this._parseBuildSnapshot(event);
            if (snapshot) this._applyBuildSnapshot(snapshot);
        };
        events.addEventListener("snapshot", onSnapshot);
        events.addEventListener("status", onSnapshot);
        events.onerror = () => {
            if (this._disposed) return;
            this._snapshot.shell.status = "SITE OFFLINE";
            this._emit();
        };
    }

    private _parseBuildSnapshot(event: Event): DevBuildSnapshot | null {
        try {
            const value = JSON.parse(String((event as MessageEvent).data || ""));
            if (!value || !["connecting", "building", "success", "error"].includes(value.state)) {
                return null;
            }
            return {
                state: value.state,
                buildId: Number(value.buildId) || 0,
                hash: String(value.hash || ""),
                errors: Math.max(0, Number(value.errors) || 0),
                warnings: Math.max(0, Number(value.warnings) || 0),
            };
        } catch (error) {
            return null;
        }
    }

    private _applyBuildSnapshot(snapshot: DevBuildSnapshot) {
        this._snapshot.shell.buildId = snapshot.buildId;
        this._snapshot.shell.hash = snapshot.hash;
        this._snapshot.shell.errors = snapshot.errors;
        this._snapshot.shell.warnings = snapshot.warnings;
        if (snapshot.state === "building") {
            this._activeShellBuildId = snapshot.buildId;
            this._snapshot.shell.pending = false;
            this._snapshot.shell.status = "SITE BUILDING";
            this._emit();
            return;
        }
        if (snapshot.state === "error") {
            this._activeShellBuildId = null;
            this._snapshot.shell.pending = false;
            this._snapshot.shell.status = "SITE ERROR";
            this._emit();
            return;
        }
        if (snapshot.state === "success") {
            const observedBuild = this._activeShellBuildId === snapshot.buildId;
            this._activeShellBuildId = null;
            if (observedBuild && this._applyMode === "auto") {
                this.reloadShellNow();
                return;
            }
            this._snapshot.shell.pending = observedBuild && this._applyMode === "hold";
            this._snapshot.shell.status = this._snapshot.shell.pending ? "SITE NEW" : "SITE LIVE";
            this._emit();
            return;
        }
        this._snapshot.shell.status = "SITE CONNECTING";
        this._emit();
    }

    private _startBundleMonitor() {
        if (!shouldCheckDevBundleRevision()) return;
        this._bundleMonitorTimer = window.setInterval(() => {
            if (document.hidden || !this._activeProject || this._snapshot.project.busy) return;
            void this.checkActiveProjectBundle();
        }, BUNDLE_MONITOR_INTERVAL_MS);
        document.addEventListener("visibilitychange", this._onVisibilityChange);
    }

    private readonly _onVisibilityChange = () => {
        if (!document.hidden && this._activeProject) void this.checkActiveProjectBundle();
    };

    private _installBridge() {
        const previous = window.__SOULMINE_LAUNCHER_RUNTIME_V1__;
        if (previous && previous !== this) {
            console.warn("[LauncherRuntime] Найден второй runtime port; используется новый owner оболочки.");
        }
        window.__SOULMINE_LAUNCHER_RUNTIME_V1__ = this;
        document.documentElement.dataset.soulmineLauncherRuntime = "ready-v2";
    }

    private _emit() {
        if (this._disposed) return;
        const snapshot = this.getSnapshot();
        this._listeners.forEach((listener) => {
            try {
                listener(snapshot);
            } catch (error) {
                console.warn("[LauncherRuntime] Listener завершился с ошибкой.", error);
            }
        });
    }

    private _readConfig() {
        try {
            const value = localStorage.getItem(CONFIG_STORAGE_KEY);
            if (value) return createLauncherGlobalConfig(JSON.parse(value));
            const legacy = localStorage.getItem(LEGACY_CONFIG_STORAGE_KEY);
            if (!legacy) return createLauncherGlobalConfig();
            const defaults = createLauncherGlobalConfig();
            const migrated = createLauncherGlobalConfig(JSON.parse(legacy));
            migrated.loader.transition = {
                ...migrated.loader.transition,
                mode: "wind-dissolve",
                windDissolve: {
                    ...defaults.loader.transition.windDissolve,
                    ...migrated.loader.transition.windDissolve,
                    enabled: true,
                },
            };
            localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(migrated));
            return migrated;
        } catch (error) {
            return createLauncherGlobalConfig();
        }
    }

    private _writeConfig() {
        try {
            localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(this._config));
        } catch (error) {
            console.warn("[LauncherRuntime] Глобальные настройки работают без сохранения.", error);
        }
    }

    private _readApplyMode(): LauncherApplyMode {
        try {
            return sessionStorage.getItem(APPLY_MODE_SESSION_KEY) === "true" ? "hold" : "auto";
        } catch (error) {
            return "auto";
        }
    }

    private _writeApplyMode() {
        try {
            sessionStorage.setItem(APPLY_MODE_SESSION_KEY, this._applyMode === "hold" ? "true" : "false");
        } catch (error) {
            // Session-only режим продолжает работать до закрытия страницы.
        }
    }

    private _syncDocumentMode() {
        document.documentElement.dataset.soulmineLauncherApplyMode = this._applyMode;
    }

    private _wait(durationMs: number) {
        return new Promise<void>((resolve) => window.setTimeout(resolve, Math.max(0, durationMs)));
    }

    private _now() {
        return typeof performance !== "undefined" ? performance.now() : Date.now();
    }

    private _errorMessage(error: unknown) {
        return error instanceof Error ? error.message : String(error);
    }
}
