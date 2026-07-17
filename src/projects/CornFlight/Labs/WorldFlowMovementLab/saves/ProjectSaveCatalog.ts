import { createProjectSaveCatalog } from "../../../../../base/settings/ProjectSaveCatalog";

export const WORLD_FLOW_MOVEMENT_LAB_SAVE_DIRECTORY = "src/projects/CornFlight/Labs/WorldFlowMovementLab/saves";

const context = require.context("./", false, /\.json$/i);

export function loadWorldFlowMovementLabProjectSaveCatalog() {
    return createProjectSaveCatalog({
        context,
        directoryPath: WORLD_FLOW_MOVEMENT_LAB_SAVE_DIRECTORY,
    });
}
