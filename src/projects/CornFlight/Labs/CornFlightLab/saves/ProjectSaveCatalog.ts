import { createProjectSaveCatalog } from "../../../../../base/settings/ProjectSaveCatalog";

export const CORN_FLIGHT_LAB_SAVE_DIRECTORY = "src/projects/CornFlight/Labs/CornFlightLab/saves";

const context = require.context("./", false, /\.json$/i);

export function loadCornFlightLabProjectSaveCatalog() {
    return createProjectSaveCatalog({
        context,
        directoryPath: CORN_FLIGHT_LAB_SAVE_DIRECTORY,
    });
}
