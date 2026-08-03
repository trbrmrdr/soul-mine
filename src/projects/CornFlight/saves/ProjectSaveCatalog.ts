import { createProjectSaveCatalog } from "@soulmine/tp-menu/settings/ProjectSaveCatalog";

export const CORN_FLIGHT_SAVE_DIRECTORY = "src/projects/CornFlight/saves";

const context = require.context("./", false, /\.json$/i);

export function loadCornFlightProjectSaveCatalog() {
    return createProjectSaveCatalog({
        context,
        directoryPath: CORN_FLIGHT_SAVE_DIRECTORY,
    });
}
