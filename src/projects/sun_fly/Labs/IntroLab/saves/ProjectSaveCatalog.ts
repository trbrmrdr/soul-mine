import { createProjectSaveCatalog } from "../../../../../base/settings/ProjectSaveCatalog";

export const INTRO_LAB_SAVE_DIRECTORY = "src/projects/sun_fly/Labs/IntroLab/saves";

const context = require.context("./", false, /\.json$/i);

export function loadIntroLabProjectSaveCatalog() {
    return createProjectSaveCatalog({
        context,
        directoryPath: INTRO_LAB_SAVE_DIRECTORY,
    });
}
