import { POST_EFFECTS_STORAGE_KEY, normalizePostEffectsConfig } from "../../../base/Effects/PostEffectsConfig";
import type { PostEffectsController } from "../../../base/Effects/PostEffectsController";
import type { RuntimeConfigAdapter } from "@soulmine/tp-menu/transitions/RuntimeConfigRegistry";
import { CLOUD_FIELD_CONFIG_KEY, type CloudField } from "../Components/CloudField/CloudField";
import { normalizeCloudFieldConfig } from "../Components/CloudField/CloudFieldConfig";
import { DEBUG_MAP_DOCK_CONFIG_KEY, type DebugMapDock } from "../Components/DebugMap/DebugMapDock";
import type { EnergyFlow } from "../Components/EnergyFlow/EnergyFlow";
import {
    createEnergyFlowConfigDefaults,
    ENERGY_FLOW_STORAGE_KEY,
    normalizeEnergyFlowConfigInPlace,
    type EnergyFlowConfig,
} from "../Components/EnergyFlow/EnergyFlowConfig";
import type Grass from "../Components/Grass/Grass";
import { normalizeGrassConfig } from "../Components/Grass/GrassConfig";
import {
    createGrassReferenceDefaults,
    GRASS_REFERENCE_CONFIG_STORAGE_KEY,
    normalizeGrassReferenceConfigInPlace,
    type GrassReferenceConfig,
} from "../Components/Grass/GrassReferenceConfig";
import type { GrassReferenceLayer } from "../Components/Grass/GrassReferenceLayer";
import type { Roses } from "../Components/Roses/Roses";
import type { FalseEarthSky } from "../Components/FalseEarthSky/FalseEarthSky";
import {
    createFalseEarthSkyDefaults,
    FALSE_EARTH_SKY_STORAGE_KEY,
    normalizeFalseEarthSkyConfigInPlace,
    type FalseEarthSkyConfig,
} from "../Components/FalseEarthSky/FalseEarthSkyConfig";
import {
    createRosesConfigDefaults,
    normalizeRosesConfigInPlace,
    ROSES_CONFIG_STORAGE_KEY,
    type RosesConfig,
} from "../Components/Roses/RosesConfig";
import type { Hero } from "../Components/Hero/Hero";
import type { HeroSpirit } from "../Components/HeroSpirit/HeroSpirit";
import {
    HERO_SPIRIT_CONFIG_KEY,
    normalizeHeroSpiritConfig,
} from "../Components/HeroSpirit/HeroSpiritConfig";
import type { IslandField } from "../Components/IslandField/IslandField";
import { ISLAND_FIELD_CONFIG_STORAGE_KEY } from "../Components/IslandField/IslandFieldConfig";
import type { MorphMesh } from "../Components/MorphMesh/MorphMesh";
import type { FieldDebugSystem } from "../Physics/FieldDebugSystem";
import { normalizeFieldDebugConfig } from "../Physics/FieldDebugConfig";
import type { WorldVisualLab } from "../Components/WorldVisualLab/WorldVisualLab";
import type WorldWind from "../Components/WorldWind/WorldWind";
import { WORLD_WIND_CONFIG_KEY } from "../Components/WorldWind/WorldWind";
import type { WorldMapRuntime } from "../Components/WorldMap/WorldMapRuntime";
import {
    normalizeWorldMapConfig,
    WORLD_MAP_CONFIG_STORAGE_KEY,
} from "../Components/WorldMap/WorldMapConfig";
import { options } from "../options";
import {
    SUNFLY_CAMERA_PRESET_CAPABILITIES,
    SUNFLY_CLOUD_PRESET_CAPABILITIES,
    SUNFLY_DEBUG_MAP_PRESET_CAPABILITIES,
    SUNFLY_FIELD_DEBUG_PRESET_CAPABILITIES,
    SUNFLY_GRASS_PRESET_CAPABILITIES,
    SUNFLY_HERO_AUTO_MOTION_PRESET_CAPABILITIES,
    SUNFLY_HERO_MOTION_PRESET_CAPABILITIES,
    SUNFLY_HERO_SPIRIT_PRESET_CAPABILITIES,
    SUNFLY_ISLAND_FIELD_PRESET_CAPABILITIES,
    SUNFLY_MORPH_MESH_PRESET_CAPABILITIES,
    SUNFLY_POST_EFFECTS_PRESET_CAPABILITIES,
    SUNFLY_WORLD_MAP_PRESET_CAPABILITIES,
    SUNFLY_WORLD_VISUAL_PRESET_CAPABILITIES,
    SUNFLY_WORLD_WIND_PRESET_CAPABILITIES,
} from "./SunFlyPresetCapabilities";
import {
    getSunFlyCharacterStorageKey,
    SUN_FLY_STORAGE_KEYS,
} from "./SunFlyStorageKeys";
import { overlayDefinedProjectSaveConfig } from "./SunFlyProjectSaveOverlay";

export type SunFlyPresetAdapterOwners = {
    grass: Grass;
    cloudField: CloudField;
    hero: Hero;
    heroSpirit: HeroSpirit;
    postEffects: PostEffectsController;
    debugMapDock: DebugMapDock;
    fieldDebug: FieldDebugSystem | null;
    islandField: IslandField | null;
    morphMesh: MorphMesh | null;
    worldVisualLab: WorldVisualLab | null;
    worldWind: WorldWind | null;
    worldMap: WorldMapRuntime | null;
    energyFlow: EnergyFlow | null;
    grassReference?: GrassReferenceLayer | null;
    roses?: Roses | null;
    falseEarthSky?: FalseEarthSky | null;
    register: (adapter: RuntimeConfigAdapter) => () => void;
};

const UNSUPPORTED_FIELD = {
    kind: "unsupported" as const,
    reason: "Поле SunFly не объявлено в runtime capability map",
};

function refreshProjectGui() {
    (options.gui as any)?.refresh?.();
}

export function registerSunFlyPresetAdapters(owners: SunFlyPresetAdapterOwners) {
    const characterId = options.getCharacterConfigId("bird");
    const release: Array<() => void> = [];
    const grassTarget = owners.grass.config as unknown as Record<string, any>;
    const cloudTarget = owners.cloudField.config as unknown as Record<string, any>;
    const cameraTarget = owners.hero.confCamera as unknown as Record<string, any>;
    const postEffectsTarget = owners.postEffects.config as unknown as Record<string, any>;
    const heroMotionTarget = owners.hero.confHero as unknown as Record<string, any>;
    const heroAutoMotionTarget = owners.hero.getAutoMotionConfig() as unknown as Record<string, any>;

    release.push(owners.register({
        id: "sunfly.grass",
        storageKey: SUN_FLY_STORAGE_KEYS.grass,
        target: grassTarget,
        priority: 10,
        capabilities: SUNFLY_GRASS_PRESET_CAPABILITIES,
        defaultCapability: "discrete",
        normalize: (value) => normalizeGrassConfig(
            overlayDefinedProjectSaveConfig(grassTarget, value),
        ),
        apply: (context) => owners.grass.applyRuntimePresetConfig(context.changedPaths),
        rollback: (context) => owners.grass.applyRuntimePresetConfig(context.changedPaths),
        refreshGui: refreshProjectGui,
    }));

    release.push(owners.register({
        id: "sunfly.cloud-field",
        storageKey: CLOUD_FIELD_CONFIG_KEY,
        target: cloudTarget,
        priority: 20,
        capabilities: SUNFLY_CLOUD_PRESET_CAPABILITIES,
        defaultCapability: "discrete",
        normalize: (value) => normalizeCloudFieldConfig(
            overlayDefinedProjectSaveConfig(cloudTarget, value) as any,
        ),
        apply: () => owners.cloudField.applyRuntimeConfig(),
        rollback: () => owners.cloudField.applyRuntimeConfig(),
        refreshGui: refreshProjectGui,
    }));

    release.push(owners.register({
        id: "sunfly.hero-camera",
        storageKey: getSunFlyCharacterStorageKey(characterId, "confCamera"),
        target: cameraTarget,
        priority: 30,
        capabilities: SUNFLY_CAMERA_PRESET_CAPABILITIES,
        defaultCapability: "discrete",
        normalize: (value) => overlayDefinedProjectSaveConfig(cameraTarget, value),
        apply: (context) => {
            if (context.discreteChanged || context.rebuildChanged) {
                owners.hero.applyRuntimeCameraConfig();
            } else {
                owners.hero.syncRuntimeCameraOrbitConfig();
            }
        },
        commit: () => owners.hero.applyRuntimeCameraConfig(),
        rollback: () => owners.hero.applyRuntimeCameraConfig(),
        refreshGui: refreshProjectGui,
    }));

    release.push(owners.register({
        id: "sunfly.post-effects",
        storageKey: POST_EFFECTS_STORAGE_KEY,
        target: postEffectsTarget,
        priority: 40,
        capabilities: SUNFLY_POST_EFFECTS_PRESET_CAPABILITIES,
        defaultCapability: UNSUPPORTED_FIELD,
        normalize: (value) => normalizePostEffectsConfig(
            overlayDefinedProjectSaveConfig(postEffectsTarget, value) as any,
        ),
        apply: (context) => owners.postEffects.syncRuntimePaths(context.changedPaths),
        commit: () => owners.postEffects.saveAndSync(false),
        rollback: () => owners.postEffects.saveAndSync(false),
        refreshGui: refreshProjectGui,
    }));

    const heroSpiritTarget = owners.heroSpirit.config as unknown as Record<string, any>;
    release.push(owners.register({
        id: "sunfly.hero-spirit",
        storageKey: HERO_SPIRIT_CONFIG_KEY,
        target: heroSpiritTarget,
        priority: 45,
        capabilities: SUNFLY_HERO_SPIRIT_PRESET_CAPABILITIES,
        defaultCapability: { kind: "rebuild", rebuildGroup: "hero-spirit.runtime" },
        // HeroSpiritConfig is the canonical schema/default owner. Sparse or
        // older saves therefore receive today's code defaults, not stale
        // values from whichever slot happened to be active before the switch.
        normalize: (value) => normalizeHeroSpiritConfig(value),
        apply: () => owners.heroSpirit.applyRuntimeConfig(),
        rollback: () => owners.heroSpirit.applyRuntimeConfig(),
        refreshGui: refreshProjectGui,
    }));

    if (owners.energyFlow) {
        const energyFlow = owners.energyFlow;
        const target = energyFlow.config as unknown as Record<string, any>;
        release.push(owners.register({
            id: "sunfly.energy-flow",
            storageKey: ENERGY_FLOW_STORAGE_KEY,
            target,
            priority: 47,
            capabilities: {},
            defaultCapability: "discrete",
            normalize: (value) => normalizeEnergyFlowConfigInPlace(
                overlayDefinedProjectSaveConfig(
                    createEnergyFlowConfigDefaults() as unknown as Record<string, any>,
                    value,
                ) as EnergyFlowConfig,
            ) as unknown as Record<string, any>,
            apply: () => energyFlow.applyConfig(),
            rollback: () => energyFlow.applyConfig(),
            refreshGui: refreshProjectGui,
        }));
    }

    if (owners.grassReference) {
        const layer = owners.grassReference;
        const target = layer.config as unknown as Record<string, any>;
        release.push(owners.register({
            id: "sunfly.grass-reference",
            storageKey: GRASS_REFERENCE_CONFIG_STORAGE_KEY,
            target,
            priority: 46,
            capabilities: {},
            defaultCapability: "discrete",
            normalize: (value) => normalizeGrassReferenceConfigInPlace(
                overlayDefinedProjectSaveConfig(
                    createGrassReferenceDefaults() as unknown as Record<string, any>,
                    value,
                ) as GrassReferenceConfig,
            ) as unknown as Record<string, any>,
            apply: () => layer.applyConfig(),
            rollback: () => layer.applyConfig(),
            refreshGui: refreshProjectGui,
        }));
    }

    if (owners.roses) {
        const roses = owners.roses;
        const target = roses.config as unknown as Record<string, any>;
        release.push(owners.register({
            id: "sunfly.roses",
            storageKey: ROSES_CONFIG_STORAGE_KEY,
            target,
            priority: 45,
            capabilities: {},
            defaultCapability: "discrete",
            normalize: (value) => normalizeRosesConfigInPlace(
                overlayDefinedProjectSaveConfig(
                    createRosesConfigDefaults() as unknown as Record<string, any>,
                    value,
                ) as RosesConfig,
            ) as unknown as Record<string, any>,
            apply: () => roses.applyConfig(),
            rollback: () => roses.applyConfig(),
            refreshGui: refreshProjectGui,
        }));
    }

    if (owners.falseEarthSky) {
        const sky = owners.falseEarthSky;
        const target = sky.config as unknown as Record<string, any>;
        release.push(owners.register({
            id: "sunfly.false-earth-sky",
            storageKey: FALSE_EARTH_SKY_STORAGE_KEY,
            target,
            priority: 44,
            capabilities: {},
            defaultCapability: "discrete",
            normalize: (value) => normalizeFalseEarthSkyConfigInPlace(
                overlayDefinedProjectSaveConfig(
                    createFalseEarthSkyDefaults() as unknown as Record<string, any>,
                    value,
                ) as FalseEarthSkyConfig,
            ) as unknown as Record<string, any>,
            apply: () => sky.applyConfig(),
            rollback: () => sky.applyConfig(),
            refreshGui: refreshProjectGui,
        }));
    }

    release.push(owners.register({
        id: "sunfly.hero-motion",
        storageKey: `character-${characterId}-confHero`,
        target: heroMotionTarget,
        priority: 35,
        capabilities: SUNFLY_HERO_MOTION_PRESET_CAPABILITIES,
        defaultCapability: "discrete",
        normalize: (value) => overlayDefinedProjectSaveConfig(heroMotionTarget, value),
        apply: () => owners.hero.applyRuntimeMotionConfig(),
        rollback: () => owners.hero.applyRuntimeMotionConfig(),
        refreshGui: refreshProjectGui,
    }));

    release.push(owners.register({
        id: "sunfly.hero-auto-motion",
        storageKey: "hero_auto_motion",
        target: heroAutoMotionTarget,
        priority: 36,
        capabilities: SUNFLY_HERO_AUTO_MOTION_PRESET_CAPABILITIES,
        defaultCapability: "discrete",
        normalize: (value) => overlayDefinedProjectSaveConfig(heroAutoMotionTarget, value),
        apply: () => owners.hero.applyRuntimeAutoMotionConfig(),
        rollback: () => owners.hero.applyRuntimeAutoMotionConfig(),
        refreshGui: refreshProjectGui,
    }));

    const debugMapTarget = owners.debugMapDock.config as unknown as Record<string, any>;

    release.push(owners.register({
        id: "sunfly.debug-map",
        storageKey: DEBUG_MAP_DOCK_CONFIG_KEY,
        target: debugMapTarget,
        priority: 60,
        capabilities: SUNFLY_DEBUG_MAP_PRESET_CAPABILITIES,
        defaultCapability: "discrete",
        normalize: (value) => overlayDefinedProjectSaveConfig(debugMapTarget, value),
        apply: () => owners.debugMapDock.applyConfig({}, false),
        rollback: () => owners.debugMapDock.applyConfig({}, false),
        refreshGui: refreshProjectGui,
    }));

    if (owners.fieldDebug) {
        const fieldDebug = owners.fieldDebug;
        const target = fieldDebug.config as unknown as Record<string, any>;
        release.push(owners.register({
            id: "sunfly.field-debug",
            storageKey: "-field_debug_config",
            target,
            priority: 65,
            capabilities: SUNFLY_FIELD_DEBUG_PRESET_CAPABILITIES,
            defaultCapability: "discrete",
            normalize: (value) => normalizeFieldDebugConfig(
                fieldDebug.worldField,
                overlayDefinedProjectSaveConfig(target, value) as any,
            ),
            apply: () => fieldDebug.applyRuntimeConfig(),
            rollback: () => fieldDebug.applyRuntimeConfig(),
            refreshGui: refreshProjectGui,
        }));
    }

    if (owners.islandField) {
        const target = owners.islandField.config as unknown as Record<string, any>;
        release.push(owners.register({
            id: "sunfly.island-field",
            storageKey: ISLAND_FIELD_CONFIG_STORAGE_KEY,
            target,
            priority: 70,
            capabilities: SUNFLY_ISLAND_FIELD_PRESET_CAPABILITIES,
            defaultCapability: "discrete",
            normalize: (value) => overlayDefinedProjectSaveConfig(target, value),
            apply: () => owners.islandField?.applyConfig(),
            rollback: () => owners.islandField?.applyConfig(),
            refreshGui: refreshProjectGui,
        }));
    }

    if (owners.morphMesh) {
        const target = owners.morphMesh.config as unknown as Record<string, any>;
        release.push(owners.register({
            id: "sunfly.morph-mesh",
            storageKey: "morphMesh_config",
            target,
            priority: 80,
            capabilities: SUNFLY_MORPH_MESH_PRESET_CAPABILITIES,
            defaultCapability: UNSUPPORTED_FIELD,
            normalize: (value) => overlayDefinedProjectSaveConfig(target, value),
            apply: () => owners.morphMesh?.applyRuntimeMaterialConfig(),
            rollback: () => owners.morphMesh?.applyRuntimeMaterialConfig(),
            refreshGui: refreshProjectGui,
        }));
    }

    if (owners.worldVisualLab) {
        const target = owners.worldVisualLab.config as unknown as Record<string, any>;
        release.push(owners.register({
            id: "sunfly.world-visual",
            storageKey: "world_visual_lab_config",
            target,
            priority: 100,
            capabilities: SUNFLY_WORLD_VISUAL_PRESET_CAPABILITIES,
            defaultCapability: "discrete",
            normalize: (value) => overlayDefinedProjectSaveConfig(target, value),
            apply: (context) => owners.worldVisualLab?.applyRuntimePresetConfig(context.changedPaths),
            rollback: (context) => owners.worldVisualLab?.applyRuntimePresetConfig(context.changedPaths),
            refreshGui: refreshProjectGui,
        }));
    }

    if (owners.worldWind) {
        const target = owners.worldWind.config as unknown as Record<string, any>;
        release.push(owners.register({
            id: "sunfly.world-wind",
            storageKey: WORLD_WIND_CONFIG_KEY,
            target,
            priority: 110,
            capabilities: SUNFLY_WORLD_WIND_PRESET_CAPABILITIES,
            defaultCapability: "discrete",
            normalize: (value) => overlayDefinedProjectSaveConfig(target, value),
            apply: () => owners.worldWind?.commitConfig(false),
            rollback: () => owners.worldWind?.commitConfig(false),
            refreshGui: refreshProjectGui,
        }));
    }

    if (owners.worldMap) {
        const target = owners.worldMap.config as unknown as Record<string, any>;
        release.push(owners.register({
            id: "sunfly.world-map",
            storageKey: WORLD_MAP_CONFIG_STORAGE_KEY,
            target,
            priority: 120,
            capabilities: SUNFLY_WORLD_MAP_PRESET_CAPABILITIES,
            defaultCapability: "discrete",
            normalize: (value) => normalizeWorldMapConfig(
                overlayDefinedProjectSaveConfig(target, value) as any,
            ),
            apply: () => owners.worldMap?.applyConfig(owners.worldMap.config),
            rollback: () => owners.worldMap?.applyConfig(owners.worldMap.config),
            refreshGui: refreshProjectGui,
        }));
    }

    return () => release.splice(0).reverse().forEach((dispose) => dispose());
}
