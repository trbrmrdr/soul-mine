import type { SoulmineLoaderConfig } from "../loader/SoulmineLoaderConfig";

export const LAUNCHER_RUNTIME_PORT_VERSION = 1 as const;

export type LauncherLoaderConfig = Omit<SoulmineLoaderConfig, "presetTransition">;

export type LauncherSceneTransitionConfig = {
    enabled: boolean;
    outboundMs: number;
    minimumCoverMs: number;
    inboundMs: number;
    handoffFadeMs: number;
    snapshotScale: number;
    maxDpr: number;
};

export type LauncherGlobalConfig = {
    loader: LauncherLoaderConfig;
    sceneTransition: LauncherSceneTransitionConfig;
};

export type LauncherGlobalConfigPatch = {
    loader?: Omit<Partial<LauncherLoaderConfig>, "transition"> & {
        transition?: Omit<Partial<LauncherLoaderConfig["transition"]>, "windDissolve"> & {
            windDissolve?: Partial<LauncherLoaderConfig["transition"]["windDissolve"]>;
        };
    };
    sceneTransition?: Partial<LauncherSceneTransitionConfig>;
};

export type LauncherApplyMode = "auto" | "hold";
export type LauncherShellStatus =
    | "SITE CONNECTING"
    | "SITE LIVE"
    | "SITE BUILDING"
    | "SITE NEW"
    | "SITE ERROR"
    | "SITE OFFLINE";
export type LauncherProjectBundleStatus =
    | "JS BUNDLE"
    | "JS CHECKING"
    | "JS NEW"
    | "JS ERROR";
export type LauncherTransitionState =
    | "idle"
    | "capturing-old"
    | "outbound"
    | "loading"
    | "holding"
    | "capturing-new"
    | "inbound"
    | "handoff"
    | "preview"
    | "tuning"
    | "error";
export type LauncherRelaunchReason = "manual" | "bundle-update" | "variant-change";

export type LauncherPreviewLoadPreset = "fast" | "normal" | "slow" | "custom";
export type LauncherPreviewSettings = {
    loadPreset: LauncherPreviewLoadPreset;
    simulatedLoadMs: number;
    pauseScene: boolean;
    autoReplay: boolean;
};
export type LauncherPreviewSlot = {
    projectName: string;
    capturedAt: number;
} | null;
export type LauncherPreviewRuntime = {
    state: "idle" | "captured-a" | "captured-b" | "playing" | "tuning" | "error";
    settings: LauncherPreviewSettings;
    source: LauncherPreviewSlot;
    target: LauncherPreviewSlot;
    adapterStatus: "READY" | "FALLBACK";
    timeline: string;
    lastTiming: string;
    error: string | null;
};

export type LauncherProjectRelaunchRequest = {
    projectName?: string;
    reason: LauncherRelaunchReason;
};

export type LauncherRuntimeSnapshot = {
    version: typeof LAUNCHER_RUNTIME_PORT_VERSION;
    applyMode: LauncherApplyMode;
    config: LauncherGlobalConfig;
    shell: {
        status: LauncherShellStatus;
        buildId: number;
        hash: string;
        errors: number;
        warnings: number;
        pending: boolean;
    };
    project: {
        name: string | null;
        bundleUrl: string | null;
        status: LauncherProjectBundleStatus;
        loadedRevision: string | null;
        availableRevision: string | null;
        error: string | null;
        busy: boolean;
        pending: boolean;
    };
    transition: {
        state: LauncherTransitionState;
        error: string | null;
        route: string;
        lastTiming: string;
    };
    preview: LauncherPreviewRuntime;
};

export type LauncherRuntimeListener = (snapshot: LauncherRuntimeSnapshot) => void;

export interface LauncherRuntimePort {
    readonly version: typeof LAUNCHER_RUNTIME_PORT_VERSION;
    getSnapshot(): LauncherRuntimeSnapshot;
    subscribe(listener: LauncherRuntimeListener): () => void;
    updateGlobalConfig(patch: LauncherGlobalConfigPatch): LauncherGlobalConfig;
    resetGlobalConfig(): LauncherGlobalConfig;
    setApplyMode(mode: LauncherApplyMode): void;
    applyPending(): Promise<boolean>;
    reloadShellNow(): void;
    checkActiveProjectBundle(): Promise<boolean>;
    requestActiveProjectRelaunch(request: LauncherProjectRelaunchRequest): Promise<boolean>;
    updatePreviewSettings(patch: Partial<LauncherPreviewSettings>): LauncherPreviewRuntime;
    previewCurrentDissolve(): Promise<boolean>;
    capturePreviewSource(): Promise<boolean>;
    capturePreviewTargetAndPlay(): Promise<boolean>;
    replayTransitionPreview(): Promise<boolean>;
    closeTransitionPreview(): void;
    /** @deprecated Использовать Preview Studio actions. */
    previewTransition(): Promise<boolean>;
}

export type ProjectLaunchContext = {
    version: typeof LAUNCHER_RUNTIME_PORT_VERSION;
    projectId: string;
    projectName: string;
    bundleUrl: string | null;
    launcherRuntime: LauncherRuntimePort;
};

declare global {
    interface Window {
        __SOULMINE_LAUNCHER_RUNTIME_V1__?: LauncherRuntimePort;
    }
}

export function getLauncherRuntimePort(): LauncherRuntimePort | null {
    if (typeof window === "undefined") return null;
    const port = window.__SOULMINE_LAUNCHER_RUNTIME_V1__;
    return port?.version === LAUNCHER_RUNTIME_PORT_VERSION ? port : null;
}
