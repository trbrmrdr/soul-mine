import { POST_EFFECTS_STORAGE_KEY, normalizePostEffectsConfig } from "../../../base/Effects/PostEffectsConfig";
import type { PostEffectsController } from "../../../base/Effects/PostEffectsController";
import type { RuntimeConfigAdapter } from "../../../base/settings/transitions";
import type { CloudField } from "../Components/CloudField/CloudField";
import { normalizeCloudFieldConfig } from "../Components/CloudField/CloudFieldConfig";
import type Grass from "../Components/Grass/Grass";
import { normalizeGrassConfig } from "../Components/Grass/GrassConfig";
import type { Hero } from "../Components/Hero/Hero";
import { options } from "../options";
import {
    SUNFLY_CAMERA_PRESET_CAPABILITIES,
    SUNFLY_CLOUD_PRESET_CAPABILITIES,
    SUNFLY_GRASS_PRESET_CAPABILITIES,
    SUNFLY_POST_EFFECTS_PRESET_CAPABILITIES,
} from "./SunFlyPresetCapabilities";

export type SunFlyPresetAdapterOwners = {
    grass: Grass;
    cloudField: CloudField;
    hero: Hero;
    postEffects: PostEffectsController;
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

    release.push(owners.register({
        id: "sunfly.grass",
        storageKey: "gras_config",
        target: owners.grass.config as unknown as Record<string, any>,
        priority: 10,
        capabilities: SUNFLY_GRASS_PRESET_CAPABILITIES,
        defaultCapability: UNSUPPORTED_FIELD,
        normalize: normalizeGrassConfig,
        refreshGui: refreshProjectGui,
    }));

    release.push(owners.register({
        id: "sunfly.cloud-field",
        storageKey: "cloud_field_config_v2",
        target: owners.cloudField.config as unknown as Record<string, any>,
        priority: 20,
        capabilities: SUNFLY_CLOUD_PRESET_CAPABILITIES,
        defaultCapability: UNSUPPORTED_FIELD,
        normalize: (value) => normalizeCloudFieldConfig(value as any),
        refreshGui: refreshProjectGui,
    }));

    release.push(owners.register({
        id: "sunfly.hero-camera",
        storageKey: `character-${characterId}-confCamera`,
        target: owners.hero.confCamera as unknown as Record<string, any>,
        priority: 30,
        capabilities: SUNFLY_CAMERA_PRESET_CAPABILITIES,
        defaultCapability: UNSUPPORTED_FIELD,
        apply: () => owners.hero.syncRuntimeCameraOrbitConfig(),
        commit: () => owners.hero.applyRuntimeCameraConfig(),
        rollback: () => owners.hero.applyRuntimeCameraConfig(),
        refreshGui: refreshProjectGui,
    }));

    release.push(owners.register({
        id: "sunfly.post-effects",
        storageKey: POST_EFFECTS_STORAGE_KEY,
        target: owners.postEffects.config as unknown as Record<string, any>,
        priority: 40,
        capabilities: SUNFLY_POST_EFFECTS_PRESET_CAPABILITIES,
        defaultCapability: UNSUPPORTED_FIELD,
        normalize: (value) => normalizePostEffectsConfig(value as any),
        apply: (context) => owners.postEffects.syncRuntimePaths(context.changedPaths),
        commit: () => owners.postEffects.saveAndSync(false),
        rollback: () => owners.postEffects.saveAndSync(false),
        refreshGui: refreshProjectGui,
    }));

    return () => release.splice(0).reverse().forEach((dispose) => dispose());
}
