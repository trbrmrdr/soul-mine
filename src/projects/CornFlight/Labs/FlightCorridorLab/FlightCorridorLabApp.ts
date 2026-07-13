import BaseOptions from "../../../../base/BaseOptions";
import CornFlightApp, { CORN_FLIGHT_PLANETARY_CONFIG_KEY } from "../../CornFlightApp";
import {
    createFlightCorridorPlanetaryDefaults,
    FLIGHT_CORRIDOR_LAB_SEED_KEY,
    FLIGHT_CORRIDOR_LAB_SEED_VERSION,
} from "./FlightCorridorLabConfig";
import { FlightCorridorLabOptions } from "./FlightCorridorLabOptions";
import { FlightCorridorLabExtension } from "./FlightCorridorLabExtension";

function prepareFlightCorridorOptions() {
    const options = FlightCorridorLabOptions.init() as unknown as typeof BaseOptions;
    const seedVersion = options.Get(FLIGHT_CORRIDOR_LAB_SEED_KEY, "");
    const stored = options.Get(CORN_FLIGHT_PLANETARY_CONFIG_KEY, null);
    if (stored == null || seedVersion !== FLIGHT_CORRIDOR_LAB_SEED_VERSION) {
        options.Set(CORN_FLIGHT_PLANETARY_CONFIG_KEY, createFlightCorridorPlanetaryDefaults());
        options.Set(FLIGHT_CORRIDOR_LAB_SEED_KEY, FLIGHT_CORRIDOR_LAB_SEED_VERSION);
    }
    return options;
}

export class FlightCorridorLabApp extends CornFlightApp {
    constructor(root: HTMLElement, canvas: HTMLCanvasElement) {
        super(root, canvas, null, {
            mode: "lab",
            options: prepareFlightCorridorOptions(),
            variantClassName: "corn-flight-variant-corridor",
            projectGuiMode: "extensionOnly",
            extension: new FlightCorridorLabExtension(root),
        });
    }
}
