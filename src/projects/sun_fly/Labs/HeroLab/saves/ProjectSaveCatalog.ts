import { createProjectSaveCatalog } from "../../../../../base/settings/ProjectSaveCatalog";

export const HERO_LAB_SAVE_DIRECTORY = "src/projects/sun_fly/Labs/HeroLab/saves";

const context = require.context("./", false, /\.json$/i);

export function loadHeroLabProjectSaveCatalog() {
    return createProjectSaveCatalog({
        context,
        directoryPath: HERO_LAB_SAVE_DIRECTORY,
    });
}
