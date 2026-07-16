import { createProjectSaveCatalog } from "../../../../../base/settings/ProjectSaveCatalog";

export const FLIGHT_CORRIDOR_LAB_SAVE_DIRECTORY = "src/projects/CornFlight/Labs/FlightCorridorLab/saves";

const context = require.context("./", false, /\.json$/i);

export function loadFlightCorridorLabProjectSaveCatalog() {
    return createProjectSaveCatalog({
        context,
        directoryPath: FLIGHT_CORRIDOR_LAB_SAVE_DIRECTORY,
    });
}
