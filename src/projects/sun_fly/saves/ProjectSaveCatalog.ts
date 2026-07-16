import {
    createProjectSaveCatalog,
    ProjectSaveSnapshot,
} from "../../../base/settings/ProjectSaveCatalog";
import {
    COLOR_ENERGY_CONFIG_KEY,
    createColorEnergyConfig,
} from "../Components/ColorEnergy/ColorEnergyConfig";
import {
    createWorldTransitionConfig,
    WORLD_TRANSITION_CONFIG_KEY,
} from "../Components/WorldTransition/WorldTransitionConfig";
import {
    createIslandFieldConfig,
    ISLAND_FIELD_CONFIG_STORAGE_KEY,
} from "../Components/IslandField/IslandFieldConfig";

export const SUN_FLY_SAVE_DIRECTORY = "src/projects/sun_fly/saves";

export function prepareSunFlyProjectSaveSnapshot(snapshot: ProjectSaveSnapshot) {
    const prepared = { ...snapshot };
    // Свежим/reset-состоянием HeroSpirit владеет HeroSpiritConfig. Варианты
    // проекта не переносят захваченную пользовательскую сессию этой системы.
    delete prepared.hero_spirit_config_v5;
    // Старые варианты получают defaults новых opt-in систем. Это сохраняет
    // полноту effective snapshot, не включая gameplay session/progress.
    prepared[COLOR_ENERGY_CONFIG_KEY] ??= JSON.stringify(createColorEnergyConfig());
    prepared[WORLD_TRANSITION_CONFIG_KEY] ??= JSON.stringify(createWorldTransitionConfig());
    prepared[ISLAND_FIELD_CONFIG_STORAGE_KEY] ??= JSON.stringify(createIslandFieldConfig());
    return prepared;
}

export function loadSunFlyProjectSaveCatalog() {
    const context = require.context("./", false, /\.json$/i);
    return createProjectSaveCatalog({
        context,
        directoryPath: SUN_FLY_SAVE_DIRECTORY,
        defaultFile: "last.json",
    });
}
