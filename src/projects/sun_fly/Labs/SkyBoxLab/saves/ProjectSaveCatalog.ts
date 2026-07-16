import { createProjectSaveCatalog } from "../../../../../base/settings/ProjectSaveCatalog";

export const SKY_BOX_LAB_SAVE_DIRECTORY = "src/projects/sun_fly/Labs/SkyBoxLab/saves";

const context = require.context("./", false, /\.json$/i);

export function loadSkyBoxLabProjectSaveCatalog() {
    return createProjectSaveCatalog({
        context,
        directoryPath: SKY_BOX_LAB_SAVE_DIRECTORY,
    });
}
