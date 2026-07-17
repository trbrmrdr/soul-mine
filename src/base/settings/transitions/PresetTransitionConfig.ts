import {
    cloneCurve,
    curveFromUnknown,
    CURVE_PRESETS,
    type Curve4,
    type CurvePresetName,
} from "../../tweakpane/MotionCurve";

export type ProjectPresetLoadMode = "auto" | "live";
export type ProjectPresetRetargetPolicy = "from-current" | "rollback";
export type ProjectPresetManualEditPolicy = "accept-current" | "rollback";

export type ProjectPresetTransitionConfig = {
    loadMode: ProjectPresetLoadMode;
    durationMs: number;
    easingPreset: CurvePresetName;
    easing: Curve4;
    discreteSwitchAt: number;
    rebuildSwitchAt: number;
    guiRefreshHz: number;
    retargetPolicy: ProjectPresetRetargetPolicy;
    manualEditPolicy: ProjectPresetManualEditPolicy;
};

export const PROJECT_PRESET_TRANSITION_DEFAULTS: ProjectPresetTransitionConfig = {
    loadMode: "auto",
    durationMs: 1200,
    easingPreset: "ease_in_out",
    easing: cloneCurve(CURVE_PRESETS.ease_in_out),
    discreteSwitchAt: 0.5,
    rebuildSwitchAt: 0.5,
    guiRefreshHz: 12,
    retargetPolicy: "from-current",
    manualEditPolicy: "accept-current",
};

function finiteInRange(value: unknown, fallback: number, min: number, max: number) {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? Math.max(min, Math.min(max, numeric)) : fallback;
}

export function createProjectPresetTransitionConfig(
    raw: Partial<ProjectPresetTransitionConfig> | null | undefined = null,
): ProjectPresetTransitionConfig {
    const source = raw ?? {};
    const defaults = PROJECT_PRESET_TRANSITION_DEFAULTS;
    const loadMode = String(source.loadMode ?? defaults.loadMode);
    const easingPreset = String(source.easingPreset ?? defaults.easingPreset);
    const retargetPolicy = String(source.retargetPolicy ?? defaults.retargetPolicy);
    const manualEditPolicy = String(source.manualEditPolicy ?? defaults.manualEditPolicy);

    return {
        // Старое значение `reload` могло сохраниться в Project JSON. Выбор
        // варианта больше не перезагружает страницу, поэтому оно мигрирует в
        // безопасный auto: полный coverage применится live, неполный — откажет.
        loadMode: (["auto", "live"].includes(loadMode)
            ? loadMode
            : defaults.loadMode) as ProjectPresetLoadMode,
        durationMs: finiteInRange(source.durationMs, defaults.durationMs, 0, 30000),
        easingPreset: (
            [...Object.keys(CURVE_PRESETS), "custom"].includes(easingPreset)
                ? easingPreset
                : defaults.easingPreset
        ) as CurvePresetName,
        easing: curveFromUnknown(source.easing, defaults.easing),
        discreteSwitchAt: finiteInRange(
            source.discreteSwitchAt,
            defaults.discreteSwitchAt,
            0,
            1,
        ),
        rebuildSwitchAt: finiteInRange(
            source.rebuildSwitchAt,
            defaults.rebuildSwitchAt,
            0,
            1,
        ),
        guiRefreshHz: finiteInRange(source.guiRefreshHz, defaults.guiRefreshHz, 0, 30),
        retargetPolicy: (["from-current", "rollback"].includes(retargetPolicy)
            ? retargetPolicy
            : defaults.retargetPolicy) as ProjectPresetRetargetPolicy,
        manualEditPolicy: (["accept-current", "rollback"].includes(manualEditPolicy)
            ? manualEditPolicy
            : defaults.manualEditPolicy) as ProjectPresetManualEditPolicy,
    };
}

export function normalizeProjectPresetTransitionConfigInPlace(
    target: ProjectPresetTransitionConfig,
) {
    const easing = Array.isArray(target.easing) ? target.easing : null;
    const normalized = createProjectPresetTransitionConfig(target);
    Object.assign(target, normalized);
    target.easing = easing
        ? Object.assign(easing, normalized.easing) as Curve4
        : normalized.easing;
    return target;
}
