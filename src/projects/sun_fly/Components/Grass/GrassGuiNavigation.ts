import type { FolderApi } from "tweakpane";

/**
 * Стабильные navigation-id принадлежат Grass. Проектный Quick registry может
 * импортировать их, но production owner не зависит от конкретного registry.
 */
export const GRASS_GUI_TARGETS = {
    grassEnabled: "sunfly.grass.enabled",
    grassDensity: "sunfly.grass.density",
    grassDensityQuality: "sunfly.grass.density.quality",
    grassDensityCoverage: "sunfly.grass.density.coverage",
    grassDensitySoftness: "sunfly.grass.density.softness",
    grassGroundMask: "sunfly.grass.ground_mask",
    grassIslandSurfaceEnabled: "sunfly.grass.island_surface.enabled",
    grassBladeWidth: "sunfly.grass.blade.width",
    grassBladeHeight: "sunfly.grass.blade.height",
    grassFill: "sunfly.grass.blade.fill",
    grassBottomColor: "sunfly.grass.blade.bottom_color",
    grassTopColor: "sunfly.grass.blade.top_color",
    grassVariationEnabled: "sunfly.grass.variation.enabled",
    grassVariationPreset: "sunfly.grass.variation.preset",
    grassEnergyTransferRoot: "sunfly.grass.energy_transfer.root",
    grassEnergyTransferDuration: "sunfly.grass.energy_transfer.duration",
    grassEnergyTransferFlow: "sunfly.grass.energy_transfer.flow",
    grassEnergyTransferMeetAt: "sunfly.grass.energy_transfer.meet_at",
    grassOutlineEnabled: "sunfly.grass.outline.enabled",
    grassOutlineWidth: "sunfly.grass.outline.width",
    grassOutlineColor: "sunfly.grass.outline.color",
    grassOutlineGlowColor: "sunfly.grass.outline.glow_color",
    grassPulseEnabled: "sunfly.grass.pulse.enabled",
    grassWindGlowEnabled: "sunfly.grass.wind_glow.enabled",
    grassPressurePulseEnabled: "sunfly.grass.interaction.pressure_pulse.enabled",
    grassPressurePulseDebugMap: "sunfly.grass.interaction.pressure_pulse.debug_map",
    grassPressurePulseMix: "sunfly.grass.interaction.pressure_pulse.mix",
    grassIslandInfluenceEnabled: "sunfly.grass.interaction.pressure_pulse.island.enabled",
    grassIslandInfluenceDebugMap: "sunfly.grass.interaction.pressure_pulse.island.debug_map",
    grassIslandInfluenceRadius: "sunfly.grass.interaction.pressure_pulse.island.radius",
    grassIslandInfluenceSpeed: "sunfly.grass.interaction.pressure_pulse.island.speed",
    grassIslandInfluenceMix: "sunfly.grass.interaction.pressure_pulse.island.mix",
    grassWindRoot: "sunfly.grass.wind.root",
    grassWindEnabled: "sunfly.grass.wind.enabled",
    grassWindLocalDirection: "sunfly.grass.wind.local_direction",
    grassWindLocalSpeed: "sunfly.grass.wind.local_speed",
    grassWindLoadedPoseEnabled: "sunfly.grass.wind.loaded_pose.enabled",
    grassWindLoadedPoseMaxLean: "sunfly.grass.wind.loaded_pose.max_lean",
    grassWindLoadedPoseFullSpeed: "sunfly.grass.wind.loaded_pose.full_speed",
    grassWindLoadedPoseGustMotion: "sunfly.grass.wind.loaded_pose.gust_motion",
    grassWindLoadedPoseSpring: "sunfly.grass.wind.loaded_pose.spring",
    grassWindPhaseScale: "sunfly.grass.wind.phase_scale",
    grassWindBendGain: "sunfly.grass.wind.bend_gain",
    grassWindVariation: "sunfly.grass.wind.variation",
    grassWindWaveScale: "sunfly.grass.wind.wave_scale",
    grassWindSmoothingTime: "sunfly.grass.wind.smoothing_time",
} as const;

export type GrassGuiTargetId = typeof GRASS_GUI_TARGETS[keyof typeof GRASS_GUI_TARGETS];

export type GrassGuiTargetRegistration = {
    ancestors: readonly FolderApi[];
    pages?: ReadonlyArray<{ selected: boolean }>;
    target: { readonly element: HTMLElement };
};

/** Опциональная composition-точка; без registrar GUI владельца остаётся рабочим. */
export type GrassGuiTargetRegistrar = (
    id: GrassGuiTargetId,
    registration: GrassGuiTargetRegistration,
) => (() => void) | void;

export type GrassGuiFolderHandle = {
    readonly folder: FolderApi;
    readonly ancestors: readonly FolderApi[];
    readonly beforeReveal: () => void;
};
