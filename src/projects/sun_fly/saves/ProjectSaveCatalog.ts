import {
    createProjectSaveCatalog,
    ProjectSaveSnapshot,
} from "../../../base/settings/ProjectSaveCatalog";
import {
    createIslandFieldConfig,
    ISLAND_FIELD_CONFIG_STORAGE_KEY,
} from "../Components/IslandField/IslandFieldConfig";
import {
    createHeroSpiritConfig,
    HERO_SPIRIT_CONFIG_KEY,
} from "../Components/HeroSpirit/HeroSpiritConfig";
import {
    createWorldMapConfig,
    WORLD_MAP_CONFIG_STORAGE_KEY,
} from "../Components/WorldMap/WorldMapConfig";

export const SUN_FLY_SAVE_DIRECTORY = "src/projects/sun_fly/saves";

const REMOVED_GAMEPLAY_STORAGE_KEYS = new Set([
    "color_energy_config_v1",
    "world_transition_config_v1",
]);

export function prepareSunFlyProjectSaveSnapshot(snapshot: ProjectSaveSnapshot) {
    const prepared = { ...snapshot };
    // Layout/debug-pane metadata не является игровой настройкой и не должно
    // участвовать в runtime coverage Project Save. Оно остаётся в browser
    // storage текущего устройства, но не переключается вместе с 01/02/03.
    Object.keys(prepared).forEach((key) => {
        if (REMOVED_GAMEPLAY_STORAGE_KEYS.has(key)
            || key.endsWith("__tweakpane_ui_state__")
            || key.endsWith("__tweakpane_pane_width__")
            || key.endsWith("__release_settings_revision__")) {
            delete prepared[key];
        }
    });
    // Старые варианты получают defaults новых opt-in систем.
    prepared[HERO_SPIRIT_CONFIG_KEY] ??= JSON.stringify(createHeroSpiritConfig());
    prepared[ISLAND_FIELD_CONFIG_STORAGE_KEY] ??= JSON.stringify(createIslandFieldConfig());
    prepared[WORLD_MAP_CONFIG_STORAGE_KEY] ??= JSON.stringify(createWorldMapConfig());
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
