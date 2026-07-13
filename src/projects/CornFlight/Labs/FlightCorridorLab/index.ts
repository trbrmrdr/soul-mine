import "../../corn-flight.scss";
import { FlightCorridorLabApp } from "./FlightCorridorLabApp";

declare global {
    interface Window {
        cornFlightCorridorLabApp?: FlightCorridorLabApp;
    }
}

function startFlightCorridorLab() {
    const root = document.getElementById("corn-flight-corridor-root");
    const canvas = document.getElementById("corn-flight-corridor-canvas") as HTMLCanvasElement | null;
    if (!root || !canvas) throw new Error("CornFlight Corridor Lab root or canvas not found");
    window.cornFlightCorridorLabApp?.dispose();
    window.cornFlightCorridorLabApp = new FlightCorridorLabApp(root, canvas);
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startFlightCorridorLab, { once: true });
} else {
    startFlightCorridorLab();
}

export { FlightCorridorLabApp };
