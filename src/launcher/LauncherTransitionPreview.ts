import type {
    LauncherPreviewLoadPreset,
    LauncherPreviewSettings,
} from "../base/launcher/LauncherRuntimePort";

export const LAUNCHER_PREVIEW_LOAD_MS: Record<Exclude<LauncherPreviewLoadPreset, "custom">, number> = {
    fast: 1000,
    normal: 3000,
    slow: 5000,
};

export const LAUNCHER_PREVIEW_SETTINGS_DEFAULTS: LauncherPreviewSettings = {
    loadPreset: "normal",
    simulatedLoadMs: LAUNCHER_PREVIEW_LOAD_MS.normal,
    pauseScene: true,
    autoReplay: true,
};

function finiteInRange(value: unknown, fallback: number, min: number, max: number) {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? Math.max(min, Math.min(max, numeric)) : fallback;
}

export function normalizeLauncherPreviewSettings(
    raw?: Partial<LauncherPreviewSettings> | null,
): LauncherPreviewSettings {
    const source = raw ?? {};
    const requestedPreset = String(source.loadPreset || LAUNCHER_PREVIEW_SETTINGS_DEFAULTS.loadPreset);
    const loadPreset = (["fast", "normal", "slow", "custom"].includes(requestedPreset)
        ? requestedPreset
        : LAUNCHER_PREVIEW_SETTINGS_DEFAULTS.loadPreset) as LauncherPreviewLoadPreset;
    const presetMs = loadPreset === "custom"
        ? null
        : LAUNCHER_PREVIEW_LOAD_MS[loadPreset];
    return {
        loadPreset,
        simulatedLoadMs: presetMs ?? finiteInRange(
            source.simulatedLoadMs,
            LAUNCHER_PREVIEW_SETTINGS_DEFAULTS.simulatedLoadMs,
            0,
            15000,
        ),
        pauseScene: source.pauseScene !== false,
        autoReplay: source.autoReplay !== false,
    };
}

export function mergeLauncherPreviewSettings(
    current: LauncherPreviewSettings,
    patch: Partial<LauncherPreviewSettings>,
) {
    return normalizeLauncherPreviewSettings({ ...current, ...patch });
}

function seconds(milliseconds: number) {
    const value = Math.max(0, Number(milliseconds) || 0) / 1000;
    return `${value.toFixed(value >= 10 ? 0 : 1)} s`;
}

export function formatLauncherPreviewTimeline(
    settings: LauncherPreviewSettings,
    outboundMs: number,
    minimumCoverMs: number,
    inboundMs: number,
    handoffFadeMs: number,
) {
    return `out ${seconds(outboundMs)} ∥ load ${seconds(settings.simulatedLoadMs)}`
        + ` → hold ≥${seconds(minimumCoverMs)}`
        + ` → in ${seconds(inboundMs)} → live fade ${seconds(handoffFadeMs)}`;
}
