import type { FolderApi } from "tweakpane";

import { resolveConfigEnableTargetElement } from "../../../../base/tweakpane/TweakpaneTools";

export const SUNFLY_QUICK_CONTROL_TARGETS = {
    chunksRoot: "sunfly.chunks.root",
    chunksMorph: "sunfly.chunks.morph",
    chunksGrass: "sunfly.chunks.grass",
    chunksObjects: "sunfly.chunks.objects",
    chunksTrees: "sunfly.chunks.trees",
    chunksWind: "sunfly.chunks.wind",
    chunksIslands: "sunfly.chunks.islands",
    chunksGrassIslandEnabled: "sunfly.chunks.grass.island_surface.enabled",
    chunksGrassIslandDensity: "sunfly.chunks.grass.island_surface.density_scale",
    chunksGrassIslandMaxInstances: "sunfly.chunks.grass.island_surface.max_instances",
    chunksIslandType: "sunfly.chunks.islands.type",
    chunksIslandDensity: "sunfly.chunks.islands.generation.density",
    chunksIslandSpacing: "sunfly.chunks.islands.generation.spacing_cells",
    chunksIslandNearWindow: "sunfly.chunks.islands.residency.near_window",
    chunksIslandMidWindow: "sunfly.chunks.islands.residency.mid_window",
    chunksIslandFarWindow: "sunfly.chunks.islands.residency.far_window",
    chunksIslandRecordBudget: "sunfly.chunks.islands.residency.max_records",
    chunksIslandSmoothStreaming: "sunfly.chunks.islands.transition.enabled",
    chunksIslandSolid: "sunfly.chunks.islands.physics.enabled",
    chunksIslandDebug: "sunfly.chunks.islands.debug",
    islandRoot: "sunfly.island.root",
    islandEnabled: "sunfly.island.enabled",
    islandType: "sunfly.island.type",
    islandDensity: "sunfly.island.generation.density",
    islandSpacing: "sunfly.island.generation.spacing_cells",
    islandNearWindow: "sunfly.island.residency.near_window",
    islandMidWindow: "sunfly.island.residency.mid_window",
    islandFarWindow: "sunfly.island.residency.far_window",
    islandRecordBudget: "sunfly.island.residency.max_records",
    islandSmoothStreaming: "sunfly.island.transition.enabled",
    islandSolid: "sunfly.island.physics.enabled",
    islandDebug: "sunfly.island.debug",
    cameraPanel: "sunfly.camera.panel",
    flightControlMode: "sunfly.hero.motion.control.mode",
    poseHeadingMode: "sunfly.hero.animation.heading_mode",
    autoMotionEnabled: "sunfly.hero.auto_motion.enabled",
    autoMotionForward: "sunfly.hero.auto_motion.forward",
    autoMotionSequence: "sunfly.hero.auto_motion.sequence",
    autoMotionVertical: "sunfly.hero.auto_motion.vertical",
    autoMotionJump: "sunfly.hero.auto_motion.jump",
    autoMotionDoubleJump: "sunfly.hero.auto_motion.double_jump",
    autoMotionDive: "sunfly.hero.auto_motion.dive",
    autoMotionHorizontal: "sunfly.hero.auto_motion.horizontal",
    sceneLights: "sunfly.lights.scene",
    ambientLight: "sunfly.lights.ambient",
    heroLocalLight: "sunfly.hero.local_light",
    spiritEnabled: "sunfly.spirit.enabled",
    skyEnabled: "sunfly.sky.enabled",
    skyType: "sunfly.sky.type",
    skyStarProfile: "sunfly.sky.star_profile",
    skyStarSource: "sunfly.sky.star_source",
    skyColor: "sunfly.sky.color",
    skyCount: "sunfly.sky.count",
    skyWarpShare: "sunfly.sky.warp_share",
    skyEffectSpeed: "sunfly.sky.effect_speed",
    skyEffectRise: "sunfly.sky.effect_rise",
    skyEffectFall: "sunfly.sky.effect_fall",
    skyEffectCurve: "sunfly.sky.effect_curve",
    skyTrailPath: "sunfly.sky.trail_path",
    skyTrailLength: "sunfly.sky.trail_length",
    skyStreakWidth: "sunfly.sky.streak_width",
    skyGlow: "sunfly.sky.glow",
    skyHistoryTime: "sunfly.sky.history_time",
    skyWaveAmplitude: "sunfly.sky.wave_amplitude",
    cloudLayer: "sunfly.cloud.layer",
    cloudOpenSky: "sunfly.cloud.open_sky",
    cloudCoverage: "sunfly.cloud.coverage",
    cloudHeight: "sunfly.cloud.height",
    cloudAltitude: "sunfly.cloud.altitude",
    cloudHaze: "sunfly.cloud.haze",
    cloudSkyTimeMode: "sunfly.cloud.sky_time.mode",
    cloudCycleSeconds: "sunfly.cloud.sky_time.cycle_seconds",
    cloudVolumeAppearance: "sunfly.cloud.volume_appearance.experimental",
    cloudVolumeUndersideLift: "sunfly.cloud.volume_appearance.underside_lift",
    cloudVolumeUndersideDensity: "sunfly.cloud.volume_appearance.underside_density",
    cloudColorResponse: "sunfly.cloud.appearance.color_response",
    cloudVolumeDayShadow: "sunfly.cloud.appearance.day.shadow",
    cloudVolumeDayBody: "sunfly.cloud.appearance.day.body",
    cloudVolumeDayLight: "sunfly.cloud.appearance.day.light",
    cloudVolumeNightShadow: "sunfly.cloud.appearance.night.shadow",
    cloudVolumeNightBody: "sunfly.cloud.appearance.night.body",
    cloudVolumeNightLight: "sunfly.cloud.appearance.night.light",
    cloudStateMap: "sunfly.cloud.state.debug_map",
    windRoot: "sunfly.wind.root",
    windEnabled: "sunfly.wind.enabled",
    windBase: "sunfly.wind.base",
    windCloud: "sunfly.wind.cloud",
    windGrass: "sunfly.wind.grass",
    windSurface: "sunfly.wind.surface",
    windSpirit: "sunfly.wind.spirit",
    windTrees: "sunfly.wind.trees",
    windParticles: "sunfly.wind.particles",
    windDirection: "sunfly.wind.base.direction",
    windSpeed: "sunfly.wind.base.speed",
    windGustAmount: "sunfly.wind.gust.amount",
    windVerticalProfiles: "sunfly.wind.vertical_profiles",
    windVerticalProfilesEnabled: "sunfly.wind.vertical_profiles.enabled",
    windVerticalSurfaceSpeed: "sunfly.wind.vertical_profiles.surface.speed",
    windVerticalAirSpeed: "sunfly.wind.vertical_profiles.air.speed",
    windVerticalCloudSpeed: "sunfly.wind.vertical_profiles.cloud.speed",
    windVisualEnabled: "sunfly.wind.visualization.enabled",
    windVisualLayoutMode: "sunfly.wind.visualization.layout_mode",
    windVisualMode: "sunfly.wind.visualization.mode",
    windVisualPresentation: "sunfly.wind.visualization.presentation",
    windVisualRenderStyle: "sunfly.wind.visualization.render_style",
    windVisualShape: "sunfly.wind.visualization.shape",
    windVisualQuality: "sunfly.wind.visualization.quality",
    windVisualCount: "sunfly.wind.visualization.count",
    windVisualParticlesPerChunk: "sunfly.wind.visualization.particles_per_chunk",
    windVisualVerticalCells: "sunfly.wind.visualization.vertical_cells",
    windVisualSizeSpace: "sunfly.wind.visualization.size_space",
    windVisualSize: "sunfly.wind.visualization.size",
    windVisualWorldSize: "sunfly.wind.visualization.world_size",
    windVisualSizeVariation: "sunfly.wind.visualization.size_variation",
    windVisualOpacity: "sunfly.wind.visualization.opacity",
    windVisualLength: "sunfly.wind.visualization.length",
    windVisualLifetimeMin: "sunfly.wind.visualization.lifetime_min",
    windVisualLifetimeMax: "sunfly.wind.visualization.lifetime_max",
    windVisualSpawnSpread: "sunfly.wind.visualization.spawn_spread",
    windVisualMotionScale: "sunfly.wind.visualization.motion_scale",
    windVisualEdgeFade: "sunfly.wind.visualization.edge_fade",
    windVisualHeightReference: "sunfly.wind.visualization.height_reference",
    windVisualAnchor: "sunfly.wind.visualization.anchor",
    windVisualWindow: "sunfly.wind.visualization.window",
    windVisualMinHeight: "sunfly.wind.visualization.min_height",
    windVisualMaxHeight: "sunfly.wind.visualization.max_height",
    windVisualDensity: "sunfly.wind.visualization.density",
    windVisualIndicatorShare: "sunfly.wind.visualization.indicator_share",
    windVisualIndicatorThreshold: "sunfly.wind.visualization.indicator_threshold",
    windVisualLayerColorMix: "sunfly.wind.visualization.layer_color_mix",
    windVisualOrbLight: "sunfly.wind.visualization.orb_light",
    windVisualOrbRim: "sunfly.wind.visualization.orb_rim",
    windVisualOrbEmission: "sunfly.wind.visualization.orb_emission",
    windVisualColorLow: "sunfly.wind.visualization.color_low",
    windVisualColorHigh: "sunfly.wind.visualization.color_high",
    windRegionGrid: "sunfly.wind.region_grid",
    windRegionSelected: "sunfly.wind.region_grid.debug.selected_region",
    windRegionShowAll: "sunfly.wind.region_grid.debug.show_all_regions",
    windRegionNearWindow: "sunfly.wind.region_grid.residency.near_window",
    windRegionMidWindow: "sunfly.wind.region_grid.residency.mid_window",
    windRegionFarWindow: "sunfly.wind.region_grid.residency.far_window",
    windRegionPreloadWindow: "sunfly.wind.region_grid.residency.preload_window",
    windDebugScene: "sunfly.wind.debug.scene",
    windDebugSceneDepthMode: "sunfly.wind.debug.scene.depth_mode",
    windDebugMapDensity: "sunfly.wind.debug.map_density",
    windDebugMapVectors: "sunfly.wind.debug.map_vectors",
    windDebugMapFlowEnabled: "sunfly.wind.debug.map_vectors.flow_enabled",
    windDebugMapFlowSpeed: "sunfly.wind.debug.map_vectors.flow_speed",
    windDebugMapSurface: "sunfly.wind.debug.map_surface",
    windDebugMapGrass: "sunfly.wind.debug.map_grass",
    windDebugMapCloud: "sunfly.wind.debug.map_cloud",
    windDebugMapTrees: "sunfly.wind.debug.map_trees",
    windDebugDensityPoints: "sunfly.wind.debug.map_density.points",
    windDebugDensitySize: "sunfly.wind.debug.map_density.size",
    windDebugDensityOpacity: "sunfly.wind.debug.map_density.opacity",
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
    grassWindPhaseScale: "sunfly.grass.wind.phase_scale",
    grassWindBendGain: "sunfly.grass.wind.bend_gain",
    grassWindVariation: "sunfly.grass.wind.variation",
    grassWindWaveScale: "sunfly.grass.wind.wave_scale",
    grassWindSmoothingTime: "sunfly.grass.wind.smoothing_time",
    morphEnabled: "sunfly.morph.enabled",
    morphDisplay: "sunfly.morph.display",
    morphMaterial: "sunfly.morph.material.source",
    morphSurface: "sunfly.morph.surface",
    morphOpacity: "sunfly.morph.opacity",
    morphLegacyColor: "sunfly.morph.legacy.color",
    morphLegacyRoughness: "sunfly.morph.legacy.roughness",
    morphLegacyMetalness: "sunfly.morph.legacy.metalness",
    morphEnvironment: "sunfly.morph.environment",
    morphTheme: "sunfly.morph.material.theme",
    morphTextureScale: "sunfly.morph.material.texture_scale",
    morphMaterialDebugView: "sunfly.morph.material.debug_view",
    morphTerrainEnabled: "sunfly.morph.terrain.enabled",
    morphHeightLayout: "sunfly.morph.height.layout",
    morphTerrainBlend: "sunfly.morph.terrain.blend",
    morphBaseAmplitude: "sunfly.morph.base.amplitude",
    morphBaseFrequency: "sunfly.morph.base.frequency",
    morphBaseSpeed: "sunfly.morph.base.speed",
    morphAlphaEnabled: "sunfly.morph.alpha.enabled",
    morphAlphaMode: "sunfly.morph.alpha.mode",
    morphAlphaSource: "sunfly.morph.alpha.source",
    morphAlphaInvert: "sunfly.morph.alpha.invert",
    morphAlphaStrength: "sunfly.morph.alpha.strength",
    morphAlphaCutoff: "sunfly.morph.alpha.cutoff",
    morphAlphaSoftness: "sunfly.morph.alpha.softness",
    morphAlphaHeightMin: "sunfly.morph.alpha.height_min_m",
    morphAlphaHeightMax: "sunfly.morph.alpha.height_max_m",
    morphOpacityComposite: "sunfly.morph.alpha.opacity_composite",
    morphScatterEnabled: "sunfly.morph.scatter.enabled",
    morphScatterRocks: "sunfly.morph.scatter.rocks",
    morphScatterScrub: "sunfly.morph.scatter.scrub",
    morphScatterGroundCover: "sunfly.morph.scatter.ground_cover",
    morphScatterGroundMask: "sunfly.morph.scatter.ground_mask",
    morphScatterObjectScale: "sunfly.morph.scatter.object_scale",
    morphScatterMapDebug: "sunfly.morph.scatter.map_debug",
    spiritLifetime: "sunfly.spirit.lifetime",
    spiritParticleSize: "sunfly.spirit.particle_size",
    spiritColor1: "sunfly.spirit.color1",
    spiritColor2: "sunfly.spirit.color2",
    spiritMode: "sunfly.spirit.mode",
    spiritActivationMode: "sunfly.spirit.activation.mode",
    spiritActivationSpeedRange: "sunfly.spirit.activation.speed_range",
    spiritActivationSpeedMix: "sunfly.spirit.activation.speed_mix",
    spiritActivationRiseTime: "sunfly.spirit.activation.rise_time",
    spiritActivationFallTime: "sunfly.spirit.activation.fall_time",
    spiritActivationFinishMode: "sunfly.spirit.activation.finish_mode",
    spiritMotionSyncMode: "sunfly.spirit.motion_sync.mode",
    spiritWorldLock: "sunfly.spirit.motion_sync.world_lock",
    spiritMovementMix: "sunfly.spirit.motion_sync.movement_mix",
    spiritExternalMix: "sunfly.spirit.motion_sync.external_mix",
    spiritTrailSolverMode: "sunfly.spirit.trail_solver.mode",
    spiritTrailHandoffTime: "sunfly.spirit.trail_solver.handoff_time",
    spiritTrailCurlStrength: "sunfly.spirit.trail_solver.curl_strength",
    spiritTrailNoiseTimeScale: "sunfly.spirit.trail_solver.noise_time_scale",
    spiritTrailSpiritAttraction: "sunfly.spirit.trail_solver.spirit.attraction",
    spiritTrailVolumeBaseFlow: "sunfly.spirit.trail_solver.volume_flow.base_flow",
    spiritSurfaceDuration: "sunfly.spirit.surface_flow.duration",
    spiritSurfaceTrajectory: "sunfly.spirit.surface_flow.trajectory",
    spiritEmissionRate: "sunfly.spirit.generator.emission_rate",
    spiritSimulatorAmount: "sunfly.spirit.simulator.amount",
    spiritBirdMaterialMode: "sunfly.spirit.bird_material_mode",
    spiritPostFxaa: "sunfly.spirit.postprocessing.fxaa",
    spiritPostMotionBlur: "sunfly.spirit.postprocessing.motion_blur",
    treesEnabled: "sunfly.trees.enabled",
    treesIslandSurfaceEnabled: "sunfly.trees.island_surface.enabled",
    treesCount: "sunfly.trees.count",
    treesScale: "sunfly.trees.scale",
    treesGroundMask: "sunfly.trees.ground_mask",
    effectsRoot: "sunfly.effects.root",
    effectBloom: "sunfly.effects.bloom",
    effectBloomStrength: "sunfly.effects.bloom.strength",
    effectAqua: "sunfly.effects.aqua",
    effectStreak: "sunfly.effects.streak",
    effectStreakIntensity: "sunfly.effects.streak.intensity",
    effectRecolor: "sunfly.effects.recolor",
    effectRecolorOpacity: "sunfly.effects.recolor.opacity",
    effectGlitch: "sunfly.effects.glitch",
    debugDockEnabled: "sunfly.debug.dock.enabled",
    debugWorld: "sunfly.debug.world",
    debugGround: "sunfly.debug.ground",
    debugGrass: "sunfly.debug.grass",
    debugGrassLod: "sunfly.debug.grass_lod",
    debugTreeDensity: "sunfly.debug.tree_density",
    debugTreeLod: "sunfly.debug.tree_lod",
    cameraPreview: "sunfly.camera.debug.preview",
    debugMode: "sunfly.debug.mode",
    debugActive: "sunfly.debug.active",
    debugOverlayOpacity: "sunfly.debug.overlay_opacity",
    debugSize: "sunfly.debug.size",
    debugWorldZoom: "sunfly.debug.world_zoom",
    debugFollowTarget: "sunfly.debug.follow_target",
    debugUpdateHz: "sunfly.debug.update_hz",
} as const;

export type SunFlyQuickControlTargetId = typeof SUNFLY_QUICK_CONTROL_TARGETS[keyof typeof SUNFLY_QUICK_CONTROL_TARGETS];
export type SunFlyQuickControlRevealMode = "reveal" | "focus";

type TweakpaneElementApi = {
    readonly element: HTMLElement;
};

type SunFlyQuickControlTarget = {
    root: FolderApi;
    ancestors: readonly FolderApi[];
    pages?: ReadonlyArray<{ selected: boolean }>;
    target: TweakpaneElementApi;
};

const TARGET_FLASH_CLASS = "sunfly-quick-control-target-flash";
const targets = new Map<SunFlyQuickControlTargetId, SunFlyQuickControlTarget>();
const flashTimers = new WeakMap<HTMLElement, number>();

const asFolder = (value: unknown): FolderApi | null => {
    if (!value || typeof value !== "object") return null;
    const candidate = value as Partial<FolderApi>;
    return Array.isArray(candidate.children) && typeof candidate.expanded === "boolean"
        ? candidate as FolderApi
        : null;
};

const collapseUnrelatedFolders = (root: FolderApi, keepOpen: ReadonlySet<FolderApi>) => {
    const visit = (folder: FolderApi) => {
        folder.children.forEach((child) => {
            const childFolder = asFolder(child);
            if (!childFolder) return;
            childFolder.expanded = keepOpen.has(childFolder);
            visit(childFolder);
        });
    };
    visit(root);
};

const flashTarget = (element: HTMLElement) => {
    const previousTimer = flashTimers.get(element);
    if (previousTimer !== undefined) window.clearTimeout(previousTimer);
    element.classList.remove(TARGET_FLASH_CLASS);
    void element.offsetWidth;
    element.classList.add(TARGET_FLASH_CLASS);
    const timer = window.setTimeout(() => {
        element.classList.remove(TARGET_FLASH_CLASS);
        flashTimers.delete(element);
    }, 1050);
    flashTimers.set(element, timer);
};

export function registerSunFlyQuickControlTarget(
    id: SunFlyQuickControlTargetId,
    target: SunFlyQuickControlTarget,
) {
    targets.set(id, target);
    return () => {
        if (targets.get(id) === target) targets.delete(id);
    };
}

export function revealSunFlyQuickControlTarget(
    id: SunFlyQuickControlTargetId,
    mode: SunFlyQuickControlRevealMode = "reveal",
) {
    if (typeof document === "undefined") return false;
    const entry = targets.get(id);
    const sourceElement = entry?.target.element;
    const targetElement = sourceElement ? resolveConfigEnableTargetElement(sourceElement) : null;
    if (!entry || !targetElement?.isConnected || !entry.root.element?.isConnected) return false;

    if (mode === "focus") {
        collapseUnrelatedFolders(entry.root, new Set(entry.ancestors));
    }
    entry.pages?.forEach((page) => {
        page.selected = true;
    });
    entry.ancestors.forEach((folder) => {
        folder.expanded = true;
    });

    const reveal = () => {
        const scrollRoot = targetElement.closest(".tp-rotv") as HTMLElement | null;
        if (scrollRoot) {
            const targetRect = targetElement.getBoundingClientRect();
            const rootRect = scrollRoot.getBoundingClientRect();
            const wanted = scrollRoot.scrollTop
                + targetRect.top - rootRect.top
                - Math.max(0, (scrollRoot.clientHeight - targetRect.height) * 0.5);
            scrollRoot.scrollTo({ top: Math.max(0, wanted), behavior: "smooth" });
        } else {
            targetElement.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
        }
        flashTarget(targetElement);
    };
    if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(() => requestAnimationFrame(reveal));
    } else {
        reveal();
    }
    return true;
}
