import {
    createProjectPresetTransitionConfig,
    type ProjectPresetTransitionConfig,
} from "@soulmine/tp-menu/transitions/PresetTransitionConfig";

export type SoulmineLoaderProfile = "auto" | "development" | "release";
export type SoulmineProjectTransitionMode = "fade" | "wind-dissolve";

export type SoulmineWindDissolveConfig = {
    enabled: boolean;
    speed: number;
    directionDeg: number;
    noiseScale: number;
    turbulence: number;
    smear: number;
    edgeSoftness: number;
    color: string;
    lifetimeMs: number;
};

export type SoulmineLoaderConfig = {
    profile: SoulmineLoaderProfile;
    criticalBackdropOpacity: number;
    releaseCriticalBackdropOpacity: number;
    backgroundBackdropOpacity: number;
    criticalMinimumVisibleMs: number;
    releaseCriticalMinimumVisibleMs: number;
    transition: {
        mode: SoulmineProjectTransitionMode;
        fadeDurationMs: number;
        fadeEasing: string;
        windDissolve: SoulmineWindDissolveConfig;
    };
    presetTransition: ProjectPresetTransitionConfig;
};

export type SoulmineResolvedLoaderPresentation = {
    profile: Exclude<SoulmineLoaderProfile, "auto">;
    criticalBackdropOpacity: number;
    backgroundBackdropOpacity: number;
    criticalMinimumVisibleMs: number;
    transitionMode: SoulmineProjectTransitionMode;
    fadeDurationMs: number;
    fadeEasing: string;
};

export const SOULMINE_LOADER_CONFIG_DEFAULTS: SoulmineLoaderConfig = {
    profile: "auto",
    // В development canvas доступен сразу. В release остаётся мягкий фон,
    // пока не готовы критичные ресурсы.
    criticalBackdropOpacity: 0,
    releaseCriticalBackdropOpacity: 0.42,
    backgroundBackdropOpacity: 0.01,
    criticalMinimumVisibleMs: 0,
    releaseCriticalMinimumVisibleMs: 520,
    transition: {
        mode: "wind-dissolve",
        fadeDurationMs: 420,
        fadeEasing: "cubic-bezier(0.22, 0.82, 0.24, 1)",
        // Один SITE-owned shader обслуживает preview и реальные переходы. Fade
        // остаётся обязательным fallback для слабого/потерянного WebGL context.
        windDissolve: {
            enabled: true,
            speed: 1,
            directionDeg: 12,
            noiseScale: 3.2,
            turbulence: 0.72,
            smear: 0.18,
            edgeSoftness: 0.12,
            color: "#dff9ff",
            lifetimeMs: 1400,
        },
    },
    presetTransition: createProjectPresetTransitionConfig(),
};

function finiteInRange(value: unknown, fallback: number, min: number, max: number) {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? Math.max(min, Math.min(max, numeric)) : fallback;
}

function readRuntimeReleaseFlag() {
    const runtime = typeof globalThis !== "undefined" ? globalThis as any : null;
    const policy = runtime?.__SOULMINE_RELEASE__ ?? runtime?.__SOULMINE_RELEASE_POLICY__;
    if (policy?.release === true || policy?.isRelease === true) return true;
    if (["release", "production"].includes(String(policy?.mode ?? policy?.channel ?? "").toLowerCase())) {
        return true;
    }

    return typeof process !== "undefined" && process.env?.NODE_ENV === "production";
}

export function createSoulmineLoaderConfig(
    raw: Partial<SoulmineLoaderConfig> | null | undefined = null,
): SoulmineLoaderConfig {
    const source = raw ?? {};
    const sourceTransition = source.transition ?? {} as SoulmineLoaderConfig["transition"];
    const sourceWind = sourceTransition.windDissolve ?? {} as SoulmineWindDissolveConfig;
    const defaults = SOULMINE_LOADER_CONFIG_DEFAULTS;
    const requestedProfile = String(source.profile ?? defaults.profile);
    const requestedMode = String(sourceTransition.mode ?? defaults.transition.mode);

    return {
        profile: (["auto", "development", "release"].includes(requestedProfile)
            ? requestedProfile
            : defaults.profile) as SoulmineLoaderProfile,
        criticalBackdropOpacity: finiteInRange(
            source.criticalBackdropOpacity,
            defaults.criticalBackdropOpacity,
            0,
            1,
        ),
        releaseCriticalBackdropOpacity: finiteInRange(
            source.releaseCriticalBackdropOpacity,
            defaults.releaseCriticalBackdropOpacity,
            0,
            1,
        ),
        backgroundBackdropOpacity: finiteInRange(
            source.backgroundBackdropOpacity,
            defaults.backgroundBackdropOpacity,
            0,
            1,
        ),
        criticalMinimumVisibleMs: finiteInRange(
            source.criticalMinimumVisibleMs,
            defaults.criticalMinimumVisibleMs,
            0,
            10000,
        ),
        releaseCriticalMinimumVisibleMs: finiteInRange(
            source.releaseCriticalMinimumVisibleMs,
            defaults.releaseCriticalMinimumVisibleMs,
            0,
            10000,
        ),
        transition: {
            mode: (["fade", "wind-dissolve"].includes(requestedMode)
                ? requestedMode
                : defaults.transition.mode) as SoulmineProjectTransitionMode,
            fadeDurationMs: finiteInRange(
                sourceTransition.fadeDurationMs,
                defaults.transition.fadeDurationMs,
                0,
                10000,
            ),
            fadeEasing: String(sourceTransition.fadeEasing || defaults.transition.fadeEasing),
            windDissolve: {
                enabled: sourceWind.enabled == null
                    ? defaults.transition.windDissolve.enabled
                    : sourceWind.enabled === true,
                speed: finiteInRange(sourceWind.speed, defaults.transition.windDissolve.speed, 0.01, 20),
                directionDeg: finiteInRange(
                    sourceWind.directionDeg,
                    defaults.transition.windDissolve.directionDeg,
                    -180,
                    180,
                ),
                noiseScale: finiteInRange(
                    sourceWind.noiseScale,
                    defaults.transition.windDissolve.noiseScale,
                    0.25,
                    30,
                ),
                turbulence: finiteInRange(
                    sourceWind.turbulence,
                    defaults.transition.windDissolve.turbulence,
                    0,
                    1,
                ),
                smear: finiteInRange(
                    sourceWind.smear,
                    defaults.transition.windDissolve.smear,
                    0,
                    0.45,
                ),
                edgeSoftness: finiteInRange(
                    sourceWind.edgeSoftness,
                    defaults.transition.windDissolve.edgeSoftness,
                    0.001,
                    0.25,
                ),
                color: String(sourceWind.color || defaults.transition.windDissolve.color),
                lifetimeMs: finiteInRange(
                    sourceWind.lifetimeMs,
                    defaults.transition.windDissolve.lifetimeMs,
                    16,
                    30000,
                ),
            },
        },
        presetTransition: createProjectPresetTransitionConfig(source.presetTransition),
    };
}

export function resolveSoulmineLoaderPresentation(
    raw: Partial<SoulmineLoaderConfig> | null | undefined = null,
): SoulmineResolvedLoaderPresentation {
    const config = createSoulmineLoaderConfig(raw);
    const profile = config.profile === "auto"
        ? (readRuntimeReleaseFlag() ? "release" : "development")
        : config.profile;

    return {
        profile,
        criticalBackdropOpacity: profile === "release"
            ? config.releaseCriticalBackdropOpacity
            : config.criticalBackdropOpacity,
        backgroundBackdropOpacity: config.backgroundBackdropOpacity,
        criticalMinimumVisibleMs: profile === "release"
            ? config.releaseCriticalMinimumVisibleMs
            : config.criticalMinimumVisibleMs,
        transitionMode: config.transition.mode,
        fadeDurationMs: config.transition.fadeDurationMs,
        fadeEasing: config.transition.fadeEasing,
    };
}

export function applySoulmineLoaderConfigToDocument(
    raw: Partial<SoulmineLoaderConfig> | null | undefined = null,
) {
    if (typeof document === "undefined") return resolveSoulmineLoaderPresentation(raw);
    const resolved = resolveSoulmineLoaderPresentation(raw);
    const style = document.documentElement.style;
    style.setProperty("--soulmine-loader-critical-backdrop-alpha", String(resolved.criticalBackdropOpacity));
    style.setProperty("--soulmine-loader-background-backdrop-alpha", String(resolved.backgroundBackdropOpacity));
    style.setProperty("--soulmine-transition-duration", `${resolved.fadeDurationMs}ms`);
    style.setProperty("--soulmine-transition-easing", resolved.fadeEasing);
    document.documentElement.dataset.soulmineLoaderProfile = resolved.profile;
    return resolved;
}
