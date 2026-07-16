import { createProjectSaveCatalog } from "../../../../../base/settings/ProjectSaveCatalog";

export const SKY_LAYERS_LAB_SAVE_DIRECTORY = "src/projects/sun_fly/Labs/SkyLayersLab/saves";

const context = require.context("./", false, /\.json$/i);

export function loadSkyLayersLabProjectSaveCatalog() {
    return createProjectSaveCatalog({
        context,
        directoryPath: SKY_LAYERS_LAB_SAVE_DIRECTORY,
    });
}
