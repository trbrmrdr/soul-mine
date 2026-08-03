import type { Lights } from "../../../../base/Lights";
import {
    CAMERA_ACTOR_INPUT_HOTKEY_LABEL,
    type CameraActorInputControl,
    type CameraActorInputSnapshot,
} from "../../../../base/camera/CameraActorInputControl";
import { subscribeConfigEnableToggles, syncConfigEnableToggles } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import type { PostEffectsController } from "../../../../base/Effects/PostEffectsController";
import type { CloudField } from "../CloudField/CloudField";
import {
    createCloudFieldAppearanceConfig,
    createCloudFieldVolumeAppearanceConfig,
    type CloudFieldColorResponse,
    type CloudFieldVolumePalette,
} from "../CloudField/CloudFieldConfig";
import type { DebugMapDock, DebugMapDockActive, DebugMapDockConfig, DebugMapDockMode } from "../DebugMap/DebugMapDock";
import {
    isDebugMapWorldMapOverlayCompatible,
    type DebugMapCoordinateSpace,
    type DebugMapOwnerId,
} from "../DebugMap/DebugMapCatalog";
import type { DebugMapFollowTarget } from "../DebugMap/DebugMapViewport";
import type Grass from "../Grass/Grass";
import type { Hero } from "../Hero/Hero";

/**
 * Quick CAM управляет только владельцем view/input. Debug preview и world
 * camera gizmo — независимые toggles, а не четвёртый режим камеры.
 */
export type SunFlyQuickCameraMode = "game" | "observe" | "off";
import type { FieldControllerMode, HeroFlightControlMode, HeroPoseHeadingMode } from "../Hero/HeroMotionTypes";
import type { HeroSpirit } from "../HeroSpirit/HeroSpirit";
import type { IslandField } from "../IslandField/IslandField";
import type { IslandFieldIslandType } from "../IslandField/IslandFieldConfig";
import type {
    HeroSpiritAmount,
    HeroSpiritInterval,
    HeroSpiritMode,
    HeroSpiritMotionSyncMode,
    HeroSpiritQuickPatch,
    HeroSpiritTrajectoryMode,
    HeroSpiritTrailSolverMode,
} from "../HeroSpirit/HeroSpiritConfig";
import type {
    MorphMesh,
    MorphMeshQuickDisplayMode,
    MorphMeshQuickHeightMode,
    MorphMeshQuickMaterialMode,
} from "../MorphMesh/MorphMesh";
import type { MorphMeshTerrainTheme } from "../MorphMesh/MorphMeshTerrainCatalog";
import type { SkyBox, SkyBoxVolumeConfigPatch } from "../SkyBox";
import type { WorldVisualLab } from "../WorldVisualLab/WorldVisualLab";
import type { WorldWind, WorldWindQuickPatch } from "../WorldWind/WorldWind";
import type {
    WorldWindHeightReference,
    WorldWindLayoutMode,
    WorldWindParticleAnchor,
    WorldWindParticlePresentation,
    WorldWindParticleRenderStyle,
    WorldWindParticleShape,
    WorldWindParticleSizeSpace,
    WorldWindRegionId,
    WorldWindVisualizationQuality,
} from "../WorldWind/WorldWindConfig";
import type { ChunkLayerControl, ChunkLayerId, ChunkLayerSnapshot } from "../WorldField/ChunkLayerControl";
import type {
    SkyBoxColorMode,
    SkyBoxInterval,
    SkyBoxRenderType,
    SkyBoxStarSource,
    SkyBoxStarVisualMode,
    SkyBoxTrailPathMode,
} from "../SkyBoxConfig";
import {
    revealSunFlyQuickControlTarget,
    type SunFlyQuickControlRevealMode,
    type SunFlyQuickControlTargetId,
} from "./SunFlyQuickControlNavigation";

export type CloudQuickMode = "off" | "sky" | "clouds";
export type CloudQuickSkyTimeMode = "day" | "cycle" | "night";

export type SunFlyFeatureSnapshot = {
    cameraMode: SunFlyQuickCameraMode;
    cameraAvailability: {
        available: boolean;
        reason: string;
    };
    /** Ввод отдан герою при виде зрителя (тильда / Observe) — «управление героем». */
    cameraHeroControl: boolean;
    cameraActorInput: CameraActorInputSnapshot;
    /** World-space helper camera rig; GPU preview хранится в debugMaps.heroCamera. */
    cameraWorldDebug: boolean;
    flightControlMode: HeroFlightControlMode;
    poseHeadingMode: HeroPoseHeadingMode;
    physics: {
        enabled: boolean;
        controller: FieldControllerMode;
    };
    lights: boolean;
    sceneLights: boolean;
    ambientLight: boolean;
    heroLocalLight: boolean;
    autoMotion: {
        enabled: boolean;
        forward: boolean;
        sequence: boolean;
        vertical: boolean;
        jump: boolean;
        doubleJump: boolean;
        dive: boolean;
        horizontal: boolean;
    };
    spirit: boolean;
    spiritSettings: {
        mode: HeroSpiritMode;
        motionSyncMode: HeroSpiritMotionSyncMode;
        trailSolverMode: HeroSpiritTrailSolverMode;
        surfaceTrajectory: HeroSpiritTrajectoryMode;
        activationSpeedRange: HeroSpiritInterval;
        emissionRate: number;
        simulatorAmount: HeroSpiritAmount;
        postFxaa: boolean;
        postMotionBlur: boolean;
    };
    skyBox: boolean;
    skyBoxType: SkyBoxRenderType;
    skyBoxColor: SkyBoxColorMode;
    skyBoxStarVisualMode: SkyBoxStarVisualMode;
    skyBoxStarSource: SkyBoxStarSource;
    skyBoxCount: number;
    skyBoxWarpShare: number;
    skyBoxEffectSpeedRange: SkyBoxInterval;
    skyBoxTrailPathMode: SkyBoxTrailPathMode;
    skyBoxTrailLengthMax: number;
    skyBoxStreakWidth: number;
    skyBoxGlow: number;
    cloudMode: CloudQuickMode;
    cloudSettings: {
        openSky: number;
        coverage: number;
        height: number;
        altitude: number;
        haze: number;
        skyTimeMode: CloudQuickSkyTimeMode;
        cycleSeconds: number;
        volumeAppearance: {
            experimentalEnabled: boolean;
            colorResponse: CloudFieldColorResponse;
            day: CloudFieldVolumePalette;
            night: CloudFieldVolumePalette;
            undersideLift: number;
            undersideDensity: number;
        };
    };
    wind: {
        enabled: boolean;
        direction: number;
        speed: number;
        gustAmount: number;
        verticalProfilesEnabled: boolean;
        verticalProfileSpeed: { surface: number; air: number; cloud: number };
        visualEnabled: boolean;
        visualLayoutMode: WorldWindLayoutMode;
        visualPresentation: WorldWindParticlePresentation;
        visualRenderStyle: WorldWindParticleRenderStyle;
        visualShape: WorldWindParticleShape;
        visualQuality: WorldWindVisualizationQuality;
        visualCount: number;
        visualParticlesPerChunk: number;
        visualVerticalCells: number;
        visualSizeSpace: WorldWindParticleSizeSpace;
        visualSize: number;
        visualWorldSize: number;
        visualSizeVariation: number;
        visualOpacity: number;
        visualStreakLength: number;
        visualDensityResponse: number;
        visualIndicatorShare: number;
        visualIndicatorThreshold: number;
        visualLayerColorMix: number;
        visualOrbLight: number;
        visualOrbRim: number;
        visualOrbEmission: number;
        visualLifetime: { min: number; max: number };
        visualSpawnSpread: number;
        visualMotionScale: number;
        visualEdgeFade: number;
        visualHeightReference: WorldWindHeightReference;
        visualAnchor: WorldWindParticleAnchor;
        visualWindow: number;
        visualHeight: { min: number; max: number };
        visualColorLow: string;
        visualColorHigh: string;
        regionSelected: WorldWindRegionId;
        regionShowAll: boolean;
        regionResidency: {
            near: number;
            mid: number;
            far: number;
            preload: number;
        };
        debugScene: boolean;
        debugMapDensity: boolean;
        debugMapVectors: boolean;
        debugMapFlowEnabled: boolean;
        debugMapFlowSpeed: number;
        debugMapSurface: boolean;
        debugMapGrass: boolean;
        debugMapCloud: boolean;
        debugMapTrees: boolean;
        debugDensityPoints: number;
        debugDensitySize: number;
        debugDensityOpacity: number;
    };
    morphMesh: boolean;
    morphDisplay: MorphMeshQuickDisplayMode;
    morphMaterial: MorphMeshQuickMaterialMode;
    morphHeight: MorphMeshQuickHeightMode;
    morphMaterialDebugView: "final" | "weights" | "ground" | "transition" | "rock" | "alpha";
    morphOpacity: number;
    morphLegacyMaterial: {
        color: string;
        roughness: number;
        metalness: number;
    };
    morphBaseShape: {
        amplitude: number;
        frequency: number;
        speedX: number;
        speedZ: number;
    };
    morphEnvironment: {
        enabled: boolean;
        terrainEnabled: boolean;
        terrainBlend: number;
        theme: MorphMeshTerrainTheme;
        textureScale: number;
        alphaEnabled: boolean;
        alphaMode: "masked" | "soft";
        alphaSource: "ground" | "transition" | "rock" | "height";
        alphaInvert: boolean;
        alphaStrength: number;
        alphaCutoff: number;
        alphaSoftness: number;
        alphaHeightMinM: number;
        alphaHeightMaxM: number;
        opacityComposite: "blend" | "dither";
        scatterEnabled: boolean;
        rocks: boolean;
        scrub: boolean;
        groundCover: boolean;
        scatterGroundMaskMode: "off" | "replace";
        objectScale: number;
        scatterDebug: boolean;
        scatterMapDebug: boolean;
    };
    grass: boolean;
    grassDensityMap: boolean;
    grassGroundMaskMode: "off" | "replace" | "multiply";
    grassSettings: {
        densityQuality: number;
        densityCoverage: number;
        densitySoftness: number;
        nearWindow: number;
        midWindow: number;
        farWindow: number;
        nearPerChunk: number;
        midPerChunk: number;
        farPerChunk: number;
        bladeWidth: number;
        bladeHeight: number;
        fill: boolean;
        bottomColor: string;
        topColor: string;
        outlineEnabled: boolean;
        outlineWidth: number;
        outlineColor: string;
        outlineGlowColor: string;
        pulseEnabled: boolean;
        windGlowEnabled: boolean;
        pressurePulseEnabled: boolean;
        pressurePulseMix: number;
        islandInfluenceEnabled: boolean;
		islandSurfaceEnabled: boolean;
        islandInfluenceRadius: number;
        islandInfluenceSpeed: number;
        islandInfluenceMix: number;
        wind: {
            enabled: boolean;
            localDirection: number;
            localSpeed: number;
            phaseScale: number;
            bendGain: number;
            variation: number;
            waveScale: number;
            smoothingTime: number;
        };
    };
    debugMaps: {
        enabled: boolean;
        world: boolean;
        ground: boolean;
        surfaceObjects: boolean;
        grass: boolean;
        grassLod: boolean;
        grassContact: boolean;
        grassPulse: boolean;
        treeDensity: boolean;
        treeLod: boolean;
        cloud: boolean;
        cloudAvailable: boolean;
        heroCamera: boolean;
        size: number;
        mode: DebugMapDockMode;
        active: DebugMapDockActive;
        overlayOpacity: number;
        updateHz: number;
        worldZoom: number;
        followTarget: DebugMapFollowTarget;
        maps: Array<{
            id: DebugMapDockActive;
            owner: DebugMapOwnerId;
            title: string;
            shortTitle: string;
            coordinateSpace: DebugMapCoordinateSpace;
            worldMapOverlayCompatible: boolean;
            enabled: boolean;
            available: boolean;
            reason: string;
        }>;
    };
    trees: {
        enabled: boolean;
        islandSurfaceEnabled: boolean;
        count: number;
        scale: number;
        groundMaskMode: "off" | "replace" | "multiply";
        nearChunks: number;
        midChunks: number;
        farChunks: number;
        preloadChunks: number;
        clearRadius: number;
        farProxyEnabled: boolean;
        fadeIn: number;
        fadeOut: number;
        lodCrossfade: number;
        fadeCurve: "linear" | "smoothstep" | "smootherstep";
        lodDebug: boolean;
        densityDebug: boolean;
    };
    islands: {
        enabled: boolean;
        islandType: IslandFieldIslandType;
        density: number;
        spacingCells: number;
    };
    chunks: Record<ChunkLayerId, ChunkLayerSnapshot>;
    effects: {
        state: "off" | "mixed" | "on";
        any: boolean;
        bloom: boolean;
        bloomStrength: number;
        aqua: boolean;
        streak: boolean;
        streakIntensity: number;
        recolor: boolean;
        recolorOpacity: number;
        glitch: boolean;
        toneMapping: boolean;
        smaa: boolean;
    };
    /** Режим редактора карты мира (host-переключение с перелётом камеры). */
    mapEditor: {
        available: boolean;
        enabled: boolean;
        /** Активная dock-карта проецируется на 3D-карту (Overlay Stack). */
        overlayEnabled: boolean;
    };
    /** Runtime-only projection of the one BaseApp editable placement owner. */
    heroPlacement: {
        available: boolean;
        active: boolean;
    };
};

type SunFlyFeatureSources = {
    hero: () => Hero | null;
    /** Lab/host adapter keeps camera view/input ownership outside Hero config. */
    cameraMode?: {
        get: () => SunFlyQuickCameraMode;
        set: (mode: SunFlyQuickCameraMode) => void;
        /** Stable Quick CAM остаётся видимым и показывает точную причину disabled. */
        getAvailability?: () => { available: boolean; reason?: string };
        /** Compatibility readout; canonical runtime state is cameraActorInput. */
        heroControlActive?: () => boolean;
    };
    /** Runtime-only Base camera command; never mirrors character config. */
    cameraActorInput?: CameraActorInputControl;
    lights: () => Lights | null;
    spirit: () => HeroSpirit | null;
    skyBox: () => SkyBox | null;
    cloudField: () => CloudField | null;
    debugMapDock: () => DebugMapDock | null;
    morphMesh: () => MorphMesh | null;
    grass: () => Grass | null;
    islandField: () => IslandField | null;
    worldVisualLab: () => WorldVisualLab | null;
    worldWind: () => WorldWind | null;
    effects: () => PostEffectsController | null;
    /** Host-адаптер режима карты: перелёт камеры и позы остаются у хоста. */
    mapEditor?: {
        isEnabled: () => boolean;
        setEnabled: (enabled: boolean) => void;
        isOverlayEnabled?: () => boolean;
        setOverlayEnabled?: (enabled: boolean) => void;
        subscribeConfig?: (listener: () => void) => () => void;
    };
    heroPlacement?: {
        isActive: () => boolean;
        setActive: (active: boolean) => void;
        isAvailable?: () => boolean;
        subscribe?: (listener: () => void) => () => void;
    };
};

export class SunFlyFeatureRegistry {
    private readonly _listeners = new Set<() => void>();
    private _lightEnableSnapshot: { scene: boolean; ambient: boolean; local: boolean } | null = null;
    private readonly _unsubscribeEnableSync: () => void;
    private _subscribedHero: Hero | null = null;
    private _unsubscribeHeroControlMode: () => void = () => undefined;
    private _unsubscribePoseHeadingMode: () => void = () => undefined;
    private _unsubscribePhysicsSettings: () => void = () => undefined;
    private readonly _unsubscribeSpiritConfig: () => void;
    private readonly _unsubscribeCloudFieldConfig: () => void;
    private readonly _unsubscribeMorphMeshConfig: () => void;
    private readonly _unsubscribeIslandFieldConfig: () => void;
    private readonly _unsubscribeWorldVisualLabConfig: () => void;
    private readonly _unsubscribeWorldWindConfig: () => void;
    private readonly _unsubscribeDebugMapConfig: () => void;
    private readonly _unsubscribeMapEditorConfig: () => void;
    private readonly _unsubscribeHeroPlacement: () => void;
    private readonly _unsubscribeCameraActorInput: () => void;

    constructor(private readonly _sources: SunFlyFeatureSources) {
        this._unsubscribeEnableSync = subscribeConfigEnableToggles(() => this._emit());
        this._syncHeroSubscriptions();
        this._unsubscribeSpiritConfig = this._sources.spirit()?.subscribeConfig(
            () => this._emit(),
        ) ?? (() => undefined);
        this._unsubscribeCloudFieldConfig = this._sources.cloudField()?.subscribeConfig(
            () => this._emit(),
        ) ?? (() => undefined);
        this._unsubscribeMorphMeshConfig = this._sources.morphMesh()?.subscribeConfig(
            () => this._emit(),
        ) ?? (() => undefined);
        this._unsubscribeIslandFieldConfig = this._sources.islandField()?.subscribeConfig(
            (_config, change) => {
                // Live slider input already owns its local preview. Rebuilding the
                // whole Quick DOM here would release pointer capture mid-drag.
                if (change.commit) this._emit();
            },
        ) ?? (() => undefined);
        this._unsubscribeWorldVisualLabConfig = this._sources.worldVisualLab()?.subscribeConfig(
            () => this._emit(),
        ) ?? (() => undefined);
        this._unsubscribeWorldWindConfig = this._sources.worldWind()?.subscribeConfig(
            () => this._emit(),
        ) ?? (() => undefined);
        this._unsubscribeDebugMapConfig = this._sources.debugMapDock()?.subscribeConfig(
            () => this._emit(),
        ) ?? (() => undefined);
        this._unsubscribeMapEditorConfig = this._sources.mapEditor?.subscribeConfig?.(
            () => this._emit(),
        ) ?? (() => undefined);
        this._unsubscribeHeroPlacement = this._sources.heroPlacement?.subscribe?.(
            () => this._emit(),
        ) ?? (() => undefined);
        this._unsubscribeCameraActorInput = this._sources.cameraActorInput?.subscribe?.(
            () => this._emit(),
        ) ?? (() => undefined);
    }

    subscribe(listener: () => void) {
        this._listeners.add(listener);
        return () => this._listeners.delete(listener);
    }

    dispose() {
        this._unsubscribeEnableSync();
        this._unsubscribeHeroControlMode();
        this._unsubscribePoseHeadingMode();
        this._unsubscribePhysicsSettings();
        this._unsubscribeSpiritConfig();
        this._unsubscribeCloudFieldConfig();
        this._unsubscribeMorphMeshConfig();
        this._unsubscribeIslandFieldConfig();
        this._unsubscribeWorldVisualLabConfig();
        this._unsubscribeWorldWindConfig();
        this._unsubscribeDebugMapConfig();
        this._unsubscribeMapEditorConfig();
        this._unsubscribeHeroPlacement();
        this._unsubscribeCameraActorInput();
        this._listeners.clear();
    }

    snapshot(): SunFlyFeatureSnapshot {
        this._syncHeroSubscriptions();
        const hero = this._sources.hero();
        const lights = this._sources.lights();
        const spirit = this._sources.spirit();
        const skyBox = this._sources.skyBox();
        const cloud = this._sources.cloudField();
        const morph = this._sources.morphMesh();
        const grass = this._sources.grass();
        const islandField = this._sources.islandField();
        const effects = this._sources.effects();
        const worldVisualLab = this._sources.worldVisualLab();
        const worldWind = this._sources.worldWind();
        const debugMapDock = this._sources.debugMapDock();
        const skyVolume = skyBox?.config.sky.volume;
        const cameraMode = this._sources.cameraMode?.get()
            ?? (hero?.getCameraRuntimeMode() === "game" ? "game" : "off");
        const cameraAvailabilitySource = this._sources.cameraMode?.getAvailability?.();
        const cameraAvailability = {
            available: cameraAvailabilitySource?.available ?? hero != null,
            reason: String(
                cameraAvailabilitySource?.reason
                ?? (hero ? "" : "Hero Camera unavailable: active actor is not mounted"),
            ),
        };
        const cameraActorInput = this._sources.cameraActorInput?.getSnapshot() ?? {
            available: false,
            active: this._sources.cameraMode?.heroControlActive?.() ?? false,
            locked: cameraMode === "game",
            reason: "Camera actor-input runtime action is not registered",
            hotkeyLabel: CAMERA_ACTOR_INPUT_HOTKEY_LABEL,
        };
        const cameraHeroControl = cameraActorInput.active && cameraMode !== "game";
        const cloudMapAvailable = cloud?.config.enabled === true;
        const cloudMode: CloudQuickMode = !cloud?.config.enabled || !cloud.config.screen_enabled
            ? "off"
            : cloud.config.screen_clouds_enabled ? "clouds" : "sky";
        const cloudSkyTimeMode: CloudQuickSkyTimeMode = cloud?.config.sky.transition_mode === "timeline"
            && cloud.config.sky_time.enabled
            && cloud.config.sky_time.play
            ? "cycle"
            : (cloud?.config.sky.day_night_mix ?? 0) > 0.5 ? "night" : "day";
        const cloudVolumeAppearance = cloud?.config.volume_appearance
            ?? createCloudFieldVolumeAppearanceConfig();
        const cloudAppearance = cloud?.config.appearance ?? createCloudFieldAppearanceConfig();
        const autoMotion = hero?.getAutoMotionConfig();
        const sceneLights = lights?.isEnabled() === true;
        const ambientLight = lights?.isAmbientEnabled() === true;
        const heroLocalLight = hero?.isLocalLegacyLightEnabled() === true;
        const morphEnvironment = morph?.config.environment;
        const trees = worldVisualLab?.config.trees;
        const emptyChunk = (id: ChunkLayerId, title: string): ChunkLayerSnapshot => ({
            id,
            title,
            distributionSource: "Unavailable",
            enabled: false,
            debug: false,
            windows: {},
            values: {},
            quickFields: [],
        });
        const chunks: Record<ChunkLayerId, ChunkLayerSnapshot> = {
            morph: morph?.getSurfaceChunkLayerControl().snapshot() ?? emptyChunk("morph", "MorphMesh Surface"),
            grass: grass?.getChunkLayerControl().snapshot() ?? emptyChunk("grass", "Grass Chunks"),
            objects: morph?.getSurfaceObjectChunkLayerControl().snapshot() ?? emptyChunk("objects", "Surface Objects"),
            trees: worldVisualLab?.getTreeChunkLayerControl().snapshot() ?? emptyChunk("trees", "Tree Chunks"),
            wind: worldWind?.getParticleChunkLayerControl().snapshot() ?? emptyChunk("wind", "Wind Particles"),
            islands: islandField?.getChunkLayerControl().snapshot() ?? emptyChunk("islands", "Island Chunks"),
        };

        return {
            cameraMode,
            cameraAvailability,
            cameraHeroControl,
            cameraActorInput,
            cameraWorldDebug: hero?.confCamera.debug.camera === true,
            flightControlMode: hero?.getFlightControlMode() ?? "CAMERA_LEVEL",
            poseHeadingMode: hero?.getPoseHeadingMode() ?? "INTENT",
            physics: {
                enabled: hero?.getWorldPhysicsEnabled() ?? false,
                controller: hero?.getFieldControllerMode() ?? "COLLIDER_ONLY",
            },
            lights: sceneLights || ambientLight || heroLocalLight,
            sceneLights,
            ambientLight,
            heroLocalLight,
            autoMotion: {
                enabled: autoMotion?.enabled === true,
                forward: autoMotion?.forward.enabled !== false,
                sequence: autoMotion?.sequence.enabled === true,
                vertical: autoMotion?.sequence.vertical.enabled !== false,
                jump: autoMotion?.sequence.vertical.jump_enabled !== false,
                doubleJump: autoMotion?.sequence.vertical.double_jump_enabled !== false,
                dive: autoMotion?.sequence.vertical.dive_enabled !== false,
                horizontal: autoMotion?.sequence.horizontal.enabled !== false,
            },
            spirit: spirit?.config.enabled === true,
            spiritSettings: {
                mode: spirit?.config.mode ?? "surface_dissolve",
                motionSyncMode: spirit?.config.motion_sync.mode ?? "stylized_world",
                trailSolverMode: spirit?.config.trail_solver.mode ?? "spirit",
                surfaceTrajectory: spirit?.config.surface_flow.trajectory ?? "physical",
                activationSpeedRange: {
                    ...(spirit?.config.activation.speed_range ?? { min: 2.03, max: 3.39 }),
                },
                emissionRate: spirit?.config.generator.emission_rate ?? 0.45,
                simulatorAmount: spirit?.config.simulator.amount ?? "32k",
                postFxaa: spirit?.config.postprocessing.fxaa === true,
                postMotionBlur: spirit?.config.postprocessing.motionBlur === true,
            },
            skyBox: skyBox ? skyBox.config.sky.enabled !== false : false,
            skyBoxType: skyBox?.config.sky.type ?? "original",
            skyBoxColor: skyVolume?.colorMode ?? "mixed",
            skyBoxStarVisualMode: skyVolume?.starVisualMode ?? "classic",
            skyBoxStarSource: skyVolume?.starSource ?? "night_grid",
            skyBoxCount: skyVolume?.count ?? 6000,
            skyBoxWarpShare: skyVolume?.warpShare ?? 0.45,
            skyBoxEffectSpeedRange: { ...(skyVolume?.effectSpeedRange ?? { min: 0.08, max: 2.2 }) },
            skyBoxTrailPathMode: skyVolume?.trailPathMode ?? "straight",
            skyBoxTrailLengthMax: skyVolume?.trailLengthRange.max ?? 120,
            skyBoxStreakWidth: skyVolume?.streakWidth ?? 1,
            skyBoxGlow: skyVolume?.glow ?? 1.25,
            cloudMode,
            cloudSettings: {
                openSky: cloud?.config.screen_open_sky ?? 0.58,
                coverage: cloud?.config.coverage ?? 0.38,
                height: cloud?.config.height ?? 16,
                altitude: cloud?.config.altitude ?? 15,
                haze: cloud?.config.screen_fog ?? 0.1,
                skyTimeMode: cloudSkyTimeMode,
                cycleSeconds: cloud?.config.sky_time.cycle_seconds ?? 180,
                volumeAppearance: {
                    experimentalEnabled: cloudVolumeAppearance.experimental_enabled,
                    colorResponse: cloudAppearance.color_response,
                    day: { ...cloudAppearance.day },
                    night: { ...cloudAppearance.night },
                    undersideLift: cloudVolumeAppearance.underside_lift,
                    undersideDensity: cloudVolumeAppearance.underside_density,
                },
            },
            wind: {
                enabled: worldWind?.config.enabled === true,
                direction: worldWind?.config.base.direction_to_deg ?? 0,
                speed: worldWind?.config.base.speed ?? 0,
                gustAmount: worldWind?.config.gust.strength ?? 0,
                verticalProfilesEnabled: worldWind?.config.vertical_profiles.enabled === true,
                verticalProfileSpeed: {
                    surface: worldWind?.config.vertical_profiles.surface.speed_multiplier ?? 0.65,
                    air: worldWind?.config.vertical_profiles.air.speed_multiplier ?? 1,
                    cloud: worldWind?.config.vertical_profiles.cloud.speed_multiplier ?? 1.15,
                },
                visualEnabled: worldWind?.config.visualization.enabled === true,
                visualLayoutMode: worldWind?.config.visualization.layout_mode ?? "world_regions_v1",
                visualPresentation: worldWind?.config.visualization.presentation ?? "tracers",
                visualRenderStyle: worldWind?.config.visualization.render_style ?? "classic",
                visualShape: worldWind?.config.visualization.shape ?? "points",
                visualQuality: worldWind?.config.visualization.quality ?? "balanced",
                visualCount: worldWind?.config.visualization.count ?? 4096,
                visualParticlesPerChunk: worldWind?.config.visualization.particles_per_chunk ?? 48,
                visualVerticalCells: worldWind?.config.visualization.vertical_cells ?? 5,
                visualSizeSpace: worldWind?.config.visualization.size_space ?? "world",
                visualSize: worldWind?.config.visualization.size ?? 2.2,
                visualWorldSize: worldWind?.config.visualization.world_size ?? 0.055,
                visualSizeVariation: worldWind?.config.visualization.size_variation ?? 0,
                visualOpacity: worldWind?.config.visualization.opacity ?? 0.55,
                visualStreakLength: worldWind?.config.visualization.streak_length ?? 0.18,
                visualDensityResponse: worldWind?.config.visualization.density_response ?? 1,
                visualIndicatorShare: worldWind?.config.visualization.indicator_share ?? 0.12,
                visualIndicatorThreshold: worldWind?.config.visualization.indicator_threshold ?? 0.62,
                visualLayerColorMix: worldWind?.config.visualization.layer_color_mix ?? 1,
                visualOrbLight: worldWind?.config.visualization.orb_light ?? 0.72,
                visualOrbRim: worldWind?.config.visualization.orb_rim ?? 0.18,
                visualOrbEmission: worldWind?.config.visualization.orb_emission ?? 0.65,
                visualLifetime: {
                    min: worldWind?.config.visualization.lifetime_min ?? 1.6,
                    max: worldWind?.config.visualization.lifetime_max ?? 3.8,
                },
                visualSpawnSpread: worldWind?.config.visualization.spawn_spread ?? 1,
                visualMotionScale: worldWind?.config.visualization.motion_scale ?? 0.65,
                visualEdgeFade: worldWind?.config.visualization.edge_fade ?? 0.18,
                visualHeightReference: worldWind?.config.visualization.height_reference ?? "world_field",
                visualAnchor: worldWind?.config.visualization.anchor ?? "hero",
                visualWindow: worldWind?.config.visualization.window_chunks ?? 5,
                visualHeight: {
                    min: worldWind?.config.visualization.min_height ?? -0.2,
                    max: worldWind?.config.visualization.max_height ?? 24,
                },
                visualColorLow: worldWind?.config.visualization.color_low ?? "#63c9ff",
                visualColorHigh: worldWind?.config.visualization.color_high ?? "#fff0a6",
                regionSelected: worldWind?.config.region_grid.debug.selected_region ?? "ground",
                regionShowAll: worldWind?.config.region_grid.debug.show_all_regions !== false,
                regionResidency: {
                    near: worldWind?.config.region_grid.residency.near_window ?? 3,
                    mid: worldWind?.config.region_grid.residency.mid_window ?? 5,
                    far: worldWind?.config.region_grid.residency.far_window ?? 7,
                    preload: worldWind?.config.region_grid.residency.preload_window ?? 9,
                },
                debugScene: worldWind?.config.debug.enabled === true,
                debugMapDensity: worldWind?.config.debug.map_density_enabled === true,
                debugMapVectors: worldWind?.config.debug.map_vectors_enabled === true,
                debugMapFlowEnabled: worldWind?.config.debug.map_flow_enabled !== false,
                debugMapFlowSpeed: worldWind?.config.debug.map_flow_speed ?? 1,
                debugMapSurface: worldWind?.config.debug.map_surface_enabled === true,
                debugMapGrass: worldWind?.config.debug.map_grass_enabled === true,
                debugMapCloud: worldWind?.config.debug.map_cloud_enabled === true,
                debugMapTrees: worldWind?.config.debug.map_trees_enabled === true,
                debugDensityPoints: worldWind?.config.debug.density_points ?? 6,
                debugDensitySize: worldWind?.config.debug.density_size ?? 0.16,
                debugDensityOpacity: worldWind?.config.debug.density_opacity ?? 0.72,
            },
            morphMesh: morph?.config.enable === true,
            morphDisplay: morph?.getQuickDisplayMode() ?? "hidden",
            morphMaterial: morph?.getQuickMaterialMode() ?? "legacy",
            morphHeight: morph?.getQuickHeightMode() ?? "legacy",
            morphMaterialDebugView: morph?.config.environment.material.debug_view ?? "final",
            morphOpacity: morph?.config.shaderMat.opacity ?? 1,
            morphLegacyMaterial: {
                color: morph?.config.shaderMat.diffuse ?? "#1978d1",
                roughness: morph?.config.shaderMat.roughness ?? 0.5,
                metalness: morph?.config.shaderMat.metalness ?? 0.1,
            },
            morphBaseShape: {
                amplitude: morph?.config.shaderMat.amplitude ?? 0.4,
                frequency: morph?.config.shaderMat.frequency ?? 0.5,
                speedX: morph?.config.shaderMat.speed.x ?? 0,
                speedZ: morph?.config.shaderMat.speed.y ?? 0.5,
            },
            morphEnvironment: {
                enabled: morphEnvironment?.enabled === true,
                terrainEnabled: morphEnvironment?.terrain.enabled === true,
                terrainBlend: morphEnvironment?.terrain.blend ?? 0,
                theme: morphEnvironment?.material.theme ?? "temperate_meadow",
                textureScale: morphEnvironment?.material.texture_scale ?? 1,
                alphaEnabled: morphEnvironment?.material.alpha_enabled === true,
                alphaMode: morphEnvironment?.material.alpha_mode ?? "masked",
                alphaSource: morphEnvironment?.material.alpha_source ?? "height",
                alphaInvert: morphEnvironment?.material.alpha_invert === true,
                alphaStrength: morphEnvironment?.material.alpha_strength ?? 1,
                alphaCutoff: morphEnvironment?.material.alpha_cutoff ?? 0.5,
                alphaSoftness: morphEnvironment?.material.alpha_softness ?? 0.08,
                alphaHeightMinM: morphEnvironment?.material.alpha_height_min_m ?? -0.04,
                alphaHeightMaxM: morphEnvironment?.material.alpha_height_max_m ?? 0.04,
                opacityComposite: morphEnvironment?.material.opacity_composite ?? "blend",
                scatterEnabled: morphEnvironment?.scatter.enabled === true,
                rocks: morphEnvironment?.scatter.rocks === true,
                scrub: morphEnvironment?.scatter.scrub === true,
                groundCover: morphEnvironment?.scatter.ground_cover === true,
                scatterGroundMaskMode: morphEnvironment?.scatter.ground_mask_mode ?? "off",
                objectScale: morphEnvironment?.scale.object_scale ?? 1,
                scatterDebug: morphEnvironment?.scatter.debug_enabled === true,
                scatterMapDebug: morphEnvironment?.scatter.map_debug_enabled === true,
            },
            grass: grass?.config.tree.enabled !== false,
            grassDensityMap: grass?.config.tree.camera_tiles.density_map.enabled === true,
            grassGroundMaskMode: grass?.config.tree.camera_tiles.ground_mask.mode ?? "off",
            grassSettings: {
                densityQuality: grass?.config.tree.camera_tiles.density_map.samples_per_chunk ?? 4,
                densityCoverage: grass?.config.tree.camera_tiles.density_map.coverage ?? 0.68,
                densitySoftness: grass?.config.tree.camera_tiles.density_map.softness ?? 0.18,
                nearWindow: grass?.config.tree.ch_size_c ?? 1,
                midWindow: grass?.config.tree.camera_tiles.mid_ch_size ?? 1,
                farWindow: grass?.config.tree.ch_size ?? 1,
                nearPerChunk: grass?.config.tree.camera_tiles.near_per_chunk ?? 0,
                midPerChunk: grass?.config.tree.camera_tiles.mid_per_chunk ?? 0,
                farPerChunk: grass?.config.tree.camera_tiles.far_per_chunk ?? 0,
                bladeWidth: grass?.config.tree.w ?? 0.005,
                bladeHeight: grass?.config.tree.h ?? 0.37,
                fill: grass?.config.tree.fill !== false,
                bottomColor: grass?.config.tree.color_b ?? "#290271",
                topColor: grass?.config.tree.color_t ?? "#290271",
                outlineEnabled: grass?.config.tree.outline.enabled === true,
                outlineWidth: grass?.config.tree.outline.width ?? 0.18,
                outlineColor: grass?.config.tree.outline.color ?? "#a8f3ff",
                outlineGlowColor: grass?.config.tree.outline.glowColor ?? "#37f5ff",
                pulseEnabled: grass?.config.tree.animation.enabled === true,
                windGlowEnabled: grass?.config.tree.wind_glow.enabled === true,
                pressurePulseEnabled: grass?.config.tree.interaction.pulse.enabled === true,
                pressurePulseMix: grass?.config.tree.interaction.pulse.mix ?? 0.85,
                islandInfluenceEnabled: grass?.config.tree.interaction.pulse.island.enabled === true,
				islandSurfaceEnabled: grass?.config.tree.island_surface.enabled === true,
                islandInfluenceRadius: grass?.config.tree.interaction.pulse.island.radius ?? 8,
                islandInfluenceSpeed: grass?.config.tree.interaction.pulse.island.speed ?? 4,
                islandInfluenceMix: grass?.config.tree.interaction.pulse.island.mix ?? 0.8,
                wind: {
                    enabled: grass?.config.tree.wind.enabled === true,
                    localDirection: grass?.config.tree.wind.local_direction_deg ?? 45,
                    localSpeed: grass?.config.tree.wind.local_speed ?? 0.5,
                    phaseScale: grass?.config.tree.wind.phase_scale ?? 1,
                    bendGain: grass?.config.tree.wind.bend_gain ?? 0.44,
                    variation: grass?.config.tree.wind.variation ?? 0.65,
                    waveScale: grass?.config.tree.wind.wave_scale ?? 1,
                    smoothingTime: grass?.config.tree.wind.smoothing_time ?? 0.35,
                },
            },
            debugMaps: {
                enabled: debugMapDock?.config.enabled === true,
                world: debugMapDock?.config.world_enabled === true,
                ground: debugMapDock?.config.ground_mask_enabled === true,
                surfaceObjects: morphEnvironment?.scatter.map_debug_enabled === true,
                grass: debugMapDock?.config.grass_enabled === true,
                grassLod: debugMapDock?.config.grass_lod_enabled === true,
                grassContact: grass?.isPulseContactDebugMapEnabled() === true,
                grassPulse: grass?.isPulseSpreadDebugMapEnabled() === true,
                treeDensity: trees?.density_debug === true,
                treeLod: trees?.lod_map_debug === true,
                cloud: cloud?.config.state_field.debug_map_enabled === true,
                cloudAvailable: cloudMapAvailable,
                heroCamera: hero?.confCamera.debug.preview === true,
                size: debugMapDock?.config.size ?? 184,
                mode: debugMapDock?.config.mode ?? "stack",
                active: debugMapDock?.config.active ?? "world",
                overlayOpacity: debugMapDock?.config.overlay_opacity ?? 0.58,
                updateHz: debugMapDock?.config.update_hz ?? 5,
                worldZoom: debugMapDock?.config.world_zoom ?? 1,
                followTarget: debugMapDock?.config.follow_target ?? "hero",
                maps: debugMapDock?.getMapRuntimeStates().map(({ definition, state }) => ({
                    id: definition.id,
                    owner: definition.owner,
                    title: definition.title,
                    shortTitle: definition.shortTitle,
                    coordinateSpace: definition.coordinateSpace,
                    worldMapOverlayCompatible: isDebugMapWorldMapOverlayCompatible(definition),
                    enabled: state.enabled,
                    available: state.available,
                    reason: state.reason,
                })) ?? [],
            },
            trees: {
                enabled: trees?.enabled === true,
                islandSurfaceEnabled: trees?.island_surface.enabled === true,
                count: trees?.count ?? 0,
                scale: trees?.scale ?? 1,
                groundMaskMode: trees?.ground_mask_mode ?? "off",
                nearChunks: trees?.near_chunks ?? 1,
                midChunks: trees?.mid_chunks ?? 2,
                farChunks: trees?.far_chunks ?? 3,
                preloadChunks: trees?.preload_chunks ?? 1,
                clearRadius: trees?.clear_radius_ch ?? 0,
                farProxyEnabled: trees?.far_proxy_enabled === true,
                fadeIn: trees?.fade_in_s ?? 1.2,
                fadeOut: trees?.fade_out_s ?? 0.8,
                lodCrossfade: trees?.lod_crossfade_s ?? 0.65,
                fadeCurve: trees?.fade_curve ?? "smootherstep",
                lodDebug: trees?.lod_debug === true,
                densityDebug: trees?.density_debug === true,
            },
            islands: {
                enabled: islandField?.config.enabled === true,
                islandType: islandField?.config.generation.island_type ?? "balanced",
                density: islandField?.config.generation.density ?? 0.22,
                spacingCells: islandField?.config.generation.spacing_cells ?? 3,
            },
            chunks,
            effects: {
                state: effects?.getEnableState() ?? "off",
                any: effects ? [
                    effects.config.bloom,
                    effects.config.pencil,
                    effects.config.aqua,
                    effects.config.streak,
                    effects.config.recolor,
                    effects.config.glitch,
                    effects.config.toneMapping,
                    effects.config.smaa,
                ].some((config) => config.enabled === true) : false,
                bloom: effects?.config.bloom.enabled === true,
                bloomStrength: effects?.config.bloom.strength ?? 0,
                aqua: effects?.config.aqua.enabled === true,
                streak: effects?.config.streak.enabled === true,
                streakIntensity: effects?.config.streak.intensity ?? 0,
                recolor: effects?.config.recolor.enabled === true,
                recolorOpacity: effects?.config.recolor.fill.opacity ?? 0,
                glitch: effects?.config.glitch.enabled === true,
                toneMapping: effects?.config.toneMapping.enabled === true,
                smaa: effects?.config.smaa.enabled === true,
            },
            mapEditor: {
                available: this._sources.mapEditor != null,
                enabled: this._sources.mapEditor?.isEnabled() === true,
                overlayEnabled: this._sources.mapEditor?.isOverlayEnabled?.() === true
                    && debugMapDock?.getActiveMapOverlaySnapshot() != null,
            },
            heroPlacement: {
                available: this._sources.heroPlacement != null
                    && this._sources.heroPlacement.isAvailable?.() !== false,
                active: this._sources.heroPlacement?.isActive() === true,
            },
        };
    }

    /** Включение/выключение режима карты; анимацию камеры выполняет host. */
    setMapEditorEnabled(enabled: boolean) {
        this._sources.mapEditor?.setEnabled(enabled === true);
        this._changed();
    }

    setHeroPlacementEnabled(enabled: boolean) {
        this._sources.heroPlacement?.setActive(enabled === true);
        this._changed();
    }

    /** Табы Overlay Stack: спроецировать dock-карту на 3D-карту или выключить. */
    setMapDockOverlay(id: DebugMapDockActive | null) {
        const mapEditor = this._sources.mapEditor;
        if (!mapEditor) return;
        if (id == null) {
            mapEditor.setOverlayEnabled?.(false);
            this._changed();
            return;
        }
        const dock = this._sources.debugMapDock();
        if (!dock?.activateWorldMapOverlay(id)) {
            this._changed();
            return;
        }
        mapEditor.setOverlayEnabled?.(true);
        this._changed();
    }

    setCameraMode(mode: SunFlyQuickCameraMode) {
        if (this._sources.cameraMode) {
            this._sources.cameraMode.set(mode);
        } else {
            // Без host-адаптера нет Development Camera ownership: Game остаётся
            // игровой камерой, Observer/Off только освобождают scene-camera.
            this._sources.hero()?.setCameraRuntimeMode(mode === "game" ? "game" : "observer");
        }
        this._changed();
    }

    setCameraActorInput(active: boolean) {
        this._sources.cameraActorInput?.setActive(active);
        this._changed();
    }

    setCameraWorldDebug(enabled: boolean) {
        this._sources.hero()?.setCameraWorldDebugEnabled(enabled);
        this._changed();
    }

    setFlightControlMode(mode: HeroFlightControlMode) {
        this._sources.hero()?.setFlightControlMode(mode);
    }

    setPoseHeadingMode(mode: HeroPoseHeadingMode) {
        this._sources.hero()?.setPoseHeadingMode(mode);
    }

    setWorldPhysicsEnabled(enabled: boolean) {
        this._sources.hero()?.setWorldPhysicsEnabled(enabled);
        this._changed();
    }

    setFieldControllerMode(mode: Exclude<FieldControllerMode, "NEAR_FIELD">) {
        this._sources.hero()?.setFieldControllerMode(mode);
        this._changed();
    }

    setLights(enabled: boolean) {
        const lights = this._sources.lights();
        const hero = this._sources.hero();
        if (!enabled) {
            const snapshot = {
                scene: lights?.isEnabled() === true,
                ambient: lights?.isAmbientEnabled() === true,
                local: hero?.isLocalLegacyLightEnabled() === true,
            };
            if (snapshot.scene || snapshot.ambient || snapshot.local) this._lightEnableSnapshot = snapshot;
            lights?.setEnabled(false);
            lights?.setAmbientEnabled(false);
            hero?.setLocalLegacyLightEnabled(false);
        } else {
            const restore = this._lightEnableSnapshot ?? { scene: true, ambient: true, local: false };
            lights?.setEnabled(restore.scene);
            lights?.setAmbientEnabled(restore.ambient);
            hero?.setLocalLegacyLightEnabled(restore.local);
        }
        this._changed();
    }

    setSceneLights(enabled: boolean) {
        this._sources.lights()?.setEnabled(enabled);
        this._changed();
    }

    setAmbientLight(enabled: boolean) {
        this._sources.lights()?.setAmbientEnabled(enabled);
        this._changed();
    }

    setHeroLocalLight(enabled: boolean) {
        this._sources.hero()?.setLocalLegacyLightEnabled(enabled);
        this._changed();
    }

    setAutoMotion(patch: Parameters<Hero["applyAutoMotionQuickPatch"]>[0]) {
        this._sources.hero()?.applyAutoMotionQuickPatch(patch);
        this._changed();
    }

    setSpirit(enabled: boolean) {
        this._sources.spirit()?.setEnabled(enabled);
        this._changed();
    }

    setSpiritConfig(patch: HeroSpiritQuickPatch, commit = true) {
        this._sources.spirit()?.applyQuickPatch(patch, commit);
        if (commit) this._changed();
    }

    setSkyBoxEnabled(enabled: boolean) {
        this._sources.skyBox()?.setEnabled(enabled);
        this._changed();
    }

    setSkyBoxType(type: SkyBoxRenderType) {
        const skyBox = this._sources.skyBox();
        if (!skyBox) return;
        skyBox.setRenderType(type);
        this._changed();
    }

    setSkyBoxColor(colorMode: SkyBoxColorMode) {
        this._applySkyBoxVolume({ colorMode });
    }

    setSkyBoxStarVisualMode(starVisualMode: SkyBoxStarVisualMode) {
        this._applySkyBoxVolume({ starVisualMode });
    }

    setSkyBoxStarSource(starSource: SkyBoxStarSource) {
        this._applySkyBoxVolume({ starSource });
    }

    setSkyBoxCount(count: number, commit = true) {
        this._applySkyBoxVolume({ count: Math.round(count) }, commit);
    }

    setSkyBoxWarpShare(warpShare: number, commit = true) {
        this._applySkyBoxVolume({ warpShare }, commit);
    }

    setSkyBoxEffectSpeedRange(effectSpeedRange: SkyBoxInterval, commit = true) {
        this._applySkyBoxVolume({ effectSpeedRange: { ...effectSpeedRange } }, commit);
    }

    setSkyBoxTrailPathMode(trailPathMode: SkyBoxTrailPathMode) {
        this._applySkyBoxVolume({ trailPathMode });
    }

    setSkyBoxTrailLengthMax(trailLengthMax: number, commit = true) {
        const currentMin = this._sources.skyBox()?.config.sky.volume.trailLengthRange.min ?? 0;
        this._applySkyBoxVolume({
            trailLengthRange: {
                min: Math.min(currentMin, trailLengthMax),
                max: trailLengthMax,
            },
        }, commit);
    }

    setSkyBoxStreakWidth(streakWidth: number, commit = true) {
        this._applySkyBoxVolume({ streakWidth }, commit);
    }

    setSkyBoxGlow(glow: number, commit = true) {
        this._applySkyBoxVolume({ glow }, commit);
    }

    setCloudMode(mode: CloudQuickMode) {
        const cloud = this._sources.cloudField();
        if (!cloud) return;
        cloud.config.enabled = mode !== "off";
        cloud.config.screen_enabled = mode !== "off";
        cloud.config.screen_clouds_enabled = mode === "clouds";
        if (mode === "sky") {
            cloud.config.sky.experimental_enabled = true;
            cloud.config.sky.enabled = true;
        }
        cloud.applyGuiConfig();
    }

    setCloudAppearance(
        patch: Parameters<CloudField["applyQuickAppearancePatch"]>[0],
        commit = true,
    ) {
        this._sources.cloudField()?.applyQuickAppearancePatch(patch, commit);
    }

    setCloudSkyTimeMode(mode: CloudQuickSkyTimeMode) {
        this._sources.cloudField()?.setQuickSkyTimeMode(mode);
    }

    setCloudCycleSeconds(cycleSeconds: number, commit = true) {
        this._sources.cloudField()?.setQuickSkyCycleSeconds(cycleSeconds, commit);
    }

    setCloudVolumeAppearance(
        patch: Parameters<CloudField["applyQuickVolumeAppearancePatch"]>[0],
        commit = true,
    ) {
        this._sources.cloudField()?.applyQuickVolumeAppearancePatch(patch, commit);
    }

    setCloudColorAppearance(
        patch: Parameters<CloudField["applyQuickCloudAppearancePatch"]>[0],
        commit = true,
    ) {
        this._sources.cloudField()?.applyQuickCloudAppearancePatch(patch, commit);
    }

    setWindEnabled(enabled: boolean) {
        this._sources.worldWind()?.applyQuickPatch({ enabled });
        this._changed();
    }

    setWindConfig(patch: WorldWindQuickPatch, commit = true) {
        this._sources.worldWind()?.applyQuickPatch(patch, commit);
        if (commit) this._changed();
    }

    setWindDebugScene(enabled: boolean) {
        this._sources.worldWind()?.applyQuickPatch({ debugEnabled: enabled });
        this._changed();
    }

    setWindDebugMapDensity(enabled: boolean) {
        this._sources.worldWind()?.applyQuickPatch({ debugMapDensity: enabled });
        if (enabled) {
            this._sources.debugMapDock()?.applyConfig({ enabled: true, active: "wind-density" });
        }
        this._changed();
    }

    setWindDebugMapVectors(enabled: boolean) {
        this._sources.worldWind()?.applyQuickPatch({ debugMapVectors: enabled });
        if (enabled) {
            this._sources.debugMapDock()?.applyConfig({ enabled: true, active: "wind-vectors" });
        }
        this._changed();
    }

    setWindConsumerDebugMap(
        consumer: "surface" | "grass" | "cloud" | "trees",
        enabled: boolean,
    ) {
        const patch = consumer === "surface" ? { debugMapSurface: enabled }
            : consumer === "grass" ? { debugMapGrass: enabled }
                : consumer === "cloud" ? { debugMapCloud: enabled }
                    : { debugMapTrees: enabled };
        this._sources.worldWind()?.applyQuickPatch(patch);
        if (enabled) {
            const active = consumer === "surface" ? "wind-surface"
                : consumer === "grass" ? "wind-grass"
                    : consumer === "cloud" ? "wind-cloud"
                        : "wind-trees";
            this._sources.debugMapDock()?.applyConfig({ enabled: true, active });
        }
        this._changed();
    }

    setMorphEnabled(enabled: boolean) {
        const morph = this._sources.morphMesh();
        if (!morph) return;
        morph.config.enable = enabled;
        morph.applyEnabledChange();
        this._changed();
    }

    setMorphDisplay(mode: MorphMeshQuickDisplayMode) {
        const morph = this._sources.morphMesh();
        if (!morph) return;
        if (!morph.config.enable) {
            morph.config.enable = true;
            morph.applyEnabledChange();
        }
        morph.setQuickDisplayMode(mode);
        this._changed();
    }

    setMorphMaterial(mode: MorphMeshQuickMaterialMode) {
        const morph = this._sources.morphMesh();
        if (!morph) return;
        morph.setQuickMaterialMode(mode);
        this._changed();
    }

    setMorphHeight(mode: MorphMeshQuickHeightMode) {
        const morph = this._sources.morphMesh();
        if (!morph) return;
        morph.setQuickHeightMode(mode);
        this._changed();
    }

    setMorphMaterialDebugView(
        view: SunFlyFeatureSnapshot["morphMaterialDebugView"],
    ) {
        this._sources.morphMesh()?.applyQuickEnvironmentPatch({ materialDebugView: view }, false, true);
        this._changed();
    }

    setMorphLegacyMaterial(
        patch: Parameters<MorphMesh["applyQuickLegacyMaterialPatch"]>[0],
        commit = true,
    ) {
        this._sources.morphMesh()?.applyQuickLegacyMaterialPatch(patch, commit);
        if (commit) this._changed();
    }

    setMorphBaseShape(
        patch: Parameters<MorphMesh["applyQuickWorldFieldMotionPatch"]>[0],
        commit = true,
    ) {
        this._sources.morphMesh()?.applyQuickWorldFieldMotionPatch(patch, commit);
        if (commit) this._changed();
    }

    setMorphOpacity(opacity: number, commit = true) {
        this._sources.morphMesh()?.setQuickSurfaceOpacity(opacity, commit);
        if (commit) this._changed();
    }

    setMorphEnvironment(
        patch: Parameters<MorphMesh["applyQuickEnvironmentPatch"]>[0],
        rebuildMaterialVariant = false,
        commit = true,
    ) {
        this._sources.morphMesh()?.applyQuickEnvironmentPatch(patch, rebuildMaterialVariant, commit);
        if (commit) this._changed();
    }

    setGrass(enabled: boolean) {
        this._sources.grass()?.setEnabled(enabled);
        this._changed();
    }

    setGrassDensityMap(enabled: boolean) {
        this._sources.grass()?.setDensityMapEnabled(enabled);
        this._changed();
    }

    setGrassGroundMaskMode(mode: "off" | "replace" | "multiply") {
        this._sources.grass()?.setGroundMaskMode(mode);
        this._changed();
    }

	setGrassIslandSurface(enabled: boolean) {
		this._sources.grass()?.setIslandSurfaceEnabled(enabled);
		this._changed();
	}

    setGrassLayout(patch: Parameters<Grass["applyQuickLayoutPatch"]>[0]) {
        this._sources.grass()?.applyQuickLayoutPatch(patch);
        this._changed();
    }

    setGrassVisual(
        patch: Parameters<Grass["applyQuickVisualPatch"]>[0],
        commit = true,
    ) {
        this._sources.grass()?.applyQuickVisualPatch(patch, commit);
        if (commit) this._changed();
    }

    setGrassWind(
        patch: Parameters<Grass["applyWindPatch"]>[0],
        commit = true,
    ) {
        this._sources.grass()?.applyWindPatch(patch, commit);
        if (commit) this._changed();
    }

    setGrassInteraction(
        patch: Parameters<Grass["applyQuickInteractionPatch"]>[0],
        commit = true,
    ) {
        this._sources.grass()?.applyQuickInteractionPatch(patch, commit);
        if (commit) this._changed();
    }

    revealQuickControlTarget(
        target: SunFlyQuickControlTargetId,
        mode: SunFlyQuickControlRevealMode = "reveal",
    ) {
        return revealSunFlyQuickControlTarget(target, mode);
    }

    setDebugMapsEnabled(enabled: boolean) {
        const dock = this._sources.debugMapDock();
        if (!dock) return;
        const hasAvailableMap = dock.getMapRuntimeStates().some(({ state }) => state.enabled && state.available);
        dock.applyConfig(enabled && !hasAvailableMap
            ? { enabled: true, world_enabled: true, active: "world" }
            : { enabled });
        this._changed();
    }

    setDebugWorldMap(enabled: boolean) {
        this._applyDebugMapConfig({
            world_enabled: enabled,
            ...(enabled ? { enabled: true, active: "world" as const } : {}),
        });
    }

    setDebugGroundMap(enabled: boolean) {
        this._applyDebugMapConfig({
            ground_mask_enabled: enabled,
            ...(enabled ? { enabled: true, active: "ground" as const } : {}),
        });
    }

    setDebugSurfaceObjectsMap(enabled: boolean) {
        this._sources.morphMesh()?.applyQuickEnvironmentPatch({ scatterMapDebug: enabled }, false, true);
        if (enabled) this._sources.debugMapDock()?.applyConfig({ enabled: true, active: "surface-objects" });
        this._changed();
    }

    setDebugGrassMap(enabled: boolean) {
        this._applyDebugMapConfig({
            grass_enabled: enabled,
            ...(enabled ? { enabled: true, active: "grass" as const } : {}),
        });
    }

    setDebugGrassLodMap(enabled: boolean) {
        this._applyDebugMapConfig({
            grass_lod_enabled: enabled,
            ...(enabled ? { enabled: true, active: "grass-lod" as const } : {}),
        });
    }

    setDebugGrassPulseMap(enabled: boolean) {
        const grass = this._sources.grass();
        if (!grass) return;
        grass.config.tree.interaction.pulse.island.debug_map_enabled = enabled;
        grass.saveConfig();
        if (enabled) {
            this._sources.debugMapDock()?.applyConfig({ enabled: true, active: "grass-pulse" });
        }
        this._changed();
    }

    setDebugGrassContactMap(enabled: boolean) {
        const grass = this._sources.grass();
        if (!grass) return;
        grass.config.tree.interaction.pulse.debug_map_enabled = enabled;
        grass.saveConfig();
        if (enabled) {
            this._sources.debugMapDock()?.applyConfig({ enabled: true, active: "grass-contact" });
        }
        this._changed();
    }

    setDebugTreeDensityMap(enabled: boolean) {
        this._sources.worldVisualLab()?.applyQuickTreePatch({ density_debug: enabled });
        if (enabled) this._sources.debugMapDock()?.applyConfig({ enabled: true, active: "tree-density" });
        this._changed();
    }

    setDebugTreeLodMap(enabled: boolean) {
        this._sources.worldVisualLab()?.applyQuickTreePatch({ lod_map_debug: enabled });
        if (enabled) this._sources.debugMapDock()?.applyConfig({ enabled: true, active: "tree-lod" });
        this._changed();
    }

    setDebugCloudMap(enabled: boolean) {
        const cloud = this._sources.cloudField();
        if (!cloud) return;
        cloud.config.state_field.debug_map_enabled = enabled;
        if (enabled) cloud.config.state_field.enabled = true;
        cloud.saveConfig();
        if (enabled) this._sources.debugMapDock()?.applyConfig({ enabled: true, active: "cloud" });
        this._changed();
    }

    setDebugHeroCameraMap(enabled: boolean) {
        const hero = this._sources.hero();
        hero?.setCameraDebugPreviewEnabled(enabled);
        if (enabled) this._sources.debugMapDock()?.applyConfig({ enabled: true, active: "camera" });
        this._changed();
    }

    setDebugMapSize(size: number, commit = true) {
        this._applyDebugMapConfig({ size }, commit);
    }

    setDebugMapMode(mode: DebugMapDockMode) {
        this._applyDebugMapConfig({ mode });
    }

    setDebugMapActive(active: DebugMapDockActive) {
        const dock = this._sources.debugMapDock();
        if (!dock?.activateMap(active)) return;
        this._changed();
    }

    setDebugMapWorldZoom(worldZoom: number, commit = true) {
        this._applyDebugMapConfig({ world_zoom: worldZoom }, commit);
    }

    setDebugMapFollowTarget(followTarget: DebugMapFollowTarget) {
        this._applyDebugMapConfig({ follow_target: followTarget });
    }

    setDebugMapOverlayOpacity(overlayOpacity: number, commit = true) {
        this._applyDebugMapConfig({ overlay_opacity: overlayOpacity }, commit);
    }

    setDebugMapUpdateHz(updateHz: number, commit = true) {
        this._applyDebugMapConfig({ update_hz: updateHz }, commit);
    }

    setIslandEnabled(enabled: boolean) {
        this._sources.islandField()?.applyQuickPatch({ enabled });
    }

    setIslandType(islandType: IslandFieldIslandType) {
        this._sources.islandField()?.applyQuickPatch({ islandType });
    }

    setIslandGeneration(
        patch: Pick<Parameters<IslandField["applyQuickPatch"]>[0], "density" | "spacingCells">,
        commit = true,
    ) {
        this._sources.islandField()?.applyQuickPatch(patch, commit);
    }

    setTrees(patch: Parameters<WorldVisualLab["applyQuickTreePatch"]>[0], commit = true) {
        this._sources.worldVisualLab()?.applyQuickTreePatch(patch, commit);
        if (commit) this._changed();
    }

    setIslandTrees(
        patch: Parameters<WorldVisualLab["applyIslandTreePatch"]>[0],
        commit = true,
    ) {
        this._sources.worldVisualLab()?.applyIslandTreePatch(patch, commit);
        if (commit) this._changed();
    }

    private _getChunkLayerControl(id: ChunkLayerId): ChunkLayerControl | null {
        if (id === "morph") return this._sources.morphMesh()?.getSurfaceChunkLayerControl() ?? null;
        if (id === "grass") return this._sources.grass()?.getChunkLayerControl() ?? null;
        if (id === "objects") return this._sources.morphMesh()?.getSurfaceObjectChunkLayerControl() ?? null;
        if (id === "wind") return this._sources.worldWind()?.getParticleChunkLayerControl() ?? null;
        if (id === "islands") return this._sources.islandField()?.getChunkLayerControl() ?? null;
        return this._sources.worldVisualLab()?.getTreeChunkLayerControl() ?? null;
    }

    setChunkLayerEnabled(id: ChunkLayerId, enabled: boolean) {
        this._getChunkLayerControl(id)?.setEnabled(enabled);
        if (id !== "islands") this._changed();
    }

    setChunkLayerDebug(id: ChunkLayerId, enabled: boolean) {
        this._getChunkLayerControl(id)?.setDebug(enabled);
        if (id !== "islands") this._changed();
    }

    setChunkLayerWindow(id: ChunkLayerId, band: string, outerWindow: number, commit = true) {
        this._getChunkLayerControl(id)?.setWindow(band, outerWindow, commit);
        if (commit && id !== "islands") this._changed();
    }

    setChunkLayerValue(
        id: ChunkLayerId,
        fieldId: string,
        value: string | number | boolean,
        commit = true,
    ) {
        this._getChunkLayerControl(id)?.setValue(fieldId, value, commit);
        if (commit && id !== "islands") this._changed();
    }

    setEffectEnabled(name: "bloom" | "aqua" | "streak" | "recolor" | "glitch" | "toneMapping" | "smaa", enabled: boolean) {
        const effects = this._sources.effects();
        if (!effects) return;
        effects.config[name].enabled = enabled;
        effects.saveAndSync();
        this._changed();
    }

    setEffectsEnabled(enabled: boolean) {
        const effects = this._sources.effects();
        if (!effects) return;
        effects.setEnabled(enabled);
        this._changed();
    }

    setEffectValue(name: "bloomStrength" | "streakIntensity" | "recolorOpacity", value: number, commit = true) {
        const effects = this._sources.effects();
        if (!effects) return;
        if (name === "bloomStrength") effects.config.bloom.strength = value;
        if (name === "streakIntensity") effects.config.streak.intensity = value;
        if (name === "recolorOpacity") effects.config.recolor.fill.opacity = value;
        effects.saveAndSync(commit);
        if (commit) this._changed();
    }

    private _applySkyBoxVolume(patch: SkyBoxVolumeConfigPatch, commit = true) {
        const skyBox = this._sources.skyBox();
        if (!skyBox) return;
        skyBox.applyVolumeConfigPatch(patch, commit);
        if (commit) this._changed();
    }

    private _applyDebugMapConfig(patch: Partial<DebugMapDockConfig>, commit = true) {
        this._sources.debugMapDock()?.applyConfig(patch, commit);
        if (commit) this._changed();
    }

    private _changed() {
        syncConfigEnableToggles();
    }

    private _emit() {
        this._listeners.forEach((listener) => listener());
    }

    /** Принудительный ре-рендер QuickControls (например после тильды-тоггла). */
    refresh() {
        this._syncHeroSubscriptions();
        this._emit();
    }

    private _syncHeroSubscriptions() {
        const hero = this._sources.hero();
        if (hero === this._subscribedHero) return;
        this._unsubscribeHeroControlMode();
        this._unsubscribePoseHeadingMode();
        this._unsubscribePhysicsSettings();
        this._subscribedHero = hero;
        this._unsubscribeHeroControlMode = hero?.subscribeFlightControlMode(
            () => this._emit(),
        ) ?? (() => undefined);
        this._unsubscribePoseHeadingMode = hero?.subscribePoseHeadingMode(
            () => this._emit(),
        ) ?? (() => undefined);
        this._unsubscribePhysicsSettings = hero?.subscribePhysicsSettings(
            () => this._emit(),
        ) ?? (() => undefined);
    }
}
