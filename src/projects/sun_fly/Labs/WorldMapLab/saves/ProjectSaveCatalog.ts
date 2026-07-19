import { createProjectSaveCatalog } from "../../../../../base/settings/ProjectSaveCatalog";

export const WORLD_MAP_LAB_SAVE_DIRECTORY = "src/projects/sun_fly/Labs/WorldMapLab/saves";

const context = require.context("./", false, /\.json$/i);

export function loadWorldMapLabProjectSaveCatalog() {
    return createProjectSaveCatalog({
        context,
        directoryPath: WORLD_MAP_LAB_SAVE_DIRECTORY,
    });
}
