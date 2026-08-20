import {
    createProjectSaveCatalog,
    ProjectSaveSnapshot,
} from "@soulmine/tp-menu/settings/ProjectSaveCatalog";
import {
    createIslandFieldConfig,
    ISLAND_FIELD_CONFIG_STORAGE_KEY,
} from "../Components/IslandField/IslandFieldConfig";
import {
    createHeroSpiritConfig,
    HERO_SPIRIT_CONFIG_KEY,
} from "../Components/HeroSpirit/HeroSpiritConfig";
import {
    createEnergyFlowConfigDefaults,
    ENERGY_FLOW_STORAGE_KEY,
} from "../Components/EnergyFlow/EnergyFlowConfig";
import {
    createWorldMapConfig,
    WORLD_MAP_CONFIG_STORAGE_KEY,
} from "../Components/WorldMap/WorldMapConfig";
import {
    createWorldRecipeConfig,
    WORLD_RECIPE_STORAGE_KEY,
} from "../Components/WorldMap/WorldRecipe";
import {
    createGrassReferenceDefaults,
    GRASS_REFERENCE_CONFIG_STORAGE_KEY,
} from "../Components/Grass/GrassReferenceConfig";
import {
    createRosesConfigDefaults,
    ROSES_CONFIG_STORAGE_KEY,
} from "../Components/Roses/RosesConfig";
import {
    createFalseEarthSkyDefaults,
    FALSE_EARTH_SKY_STORAGE_KEY,
} from "../Components/FalseEarthSky/FalseEarthSkyConfig";
import { normalizeSunFlyStorageKeys } from "../RuntimeConfig/SunFlyStorageKeys";
import { CharacterProfiles } from "../Components/Characters/CharacterProfiles";
import { getSunFlyCharacterStorageKey } from "../RuntimeConfig/SunFlyStorageKeys";

export const SUN_FLY_SAVE_DIRECTORY = "src/projects/sun_fly/saves";

export function prepareSunFlyProjectSaveSnapshot(snapshot: ProjectSaveSnapshot) {
    const prepared = normalizeSunFlyStorageKeys(snapshot);
    const characterId = String(prepared.character_skin || "bird").trim();
    if (!Object.prototype.hasOwnProperty.call(CharacterProfiles, characterId)) {
        throw new Error(`Неизвестный character_skin в Project Save: ${characterId}`);
    }
    prepared.character_skin = characterId;
    const legacyAutoMotion = prepared.hero_auto_motion;
    const scopedAutoMotionKey = getSunFlyCharacterStorageKey(characterId, "hero_auto_motion");
    if (legacyAutoMotion !== undefined && prepared[scopedAutoMotionKey] === undefined) {
        prepared[scopedAutoMotionKey] = legacyAutoMotion;
    }
    delete prepared.hero_auto_motion;
    // Layout/debug-pane metadata не является игровой настройкой и не должно
    // участвовать в runtime coverage Project Save. Оно остаётся в browser
    // storage текущего устройства, но не переключается вместе с 00/01/02.
    Object.keys(prepared).forEach((key) => {
        if (key.endsWith("__tweakpane_ui_state__")
            || key.endsWith("__tweakpane_pane_width__")
            || key.endsWith("__release_settings_revision__")) {
            delete prepared[key];
        }
    });
    // Старые варианты получают defaults новых opt-in систем.
    prepared[HERO_SPIRIT_CONFIG_KEY] ??= JSON.stringify(createHeroSpiritConfig());
    prepared[ENERGY_FLOW_STORAGE_KEY] ??= JSON.stringify(createEnergyFlowConfigDefaults());
    prepared[ISLAND_FIELD_CONFIG_STORAGE_KEY] ??= JSON.stringify(createIslandFieldConfig());
    prepared[WORLD_MAP_CONFIG_STORAGE_KEY] ??= JSON.stringify(createWorldMapConfig());
    prepared[WORLD_RECIPE_STORAGE_KEY] ??= JSON.stringify(createWorldRecipeConfig());
    prepared[GRASS_REFERENCE_CONFIG_STORAGE_KEY] ??= JSON.stringify(createGrassReferenceDefaults());
    prepared[ROSES_CONFIG_STORAGE_KEY] ??= JSON.stringify(createRosesConfigDefaults());
    prepared[FALSE_EARTH_SKY_STORAGE_KEY] ??= JSON.stringify(createFalseEarthSkyDefaults());
    return prepared;
}

export function loadSunFlyProjectSaveCatalog() {
    const context = require.context("./", false, /\.json$/i);
    return createProjectSaveCatalog({
        context,
        directoryPath: SUN_FLY_SAVE_DIRECTORY,
        defaultFile: "v01.json",
    });
}
