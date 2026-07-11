import "../../../styles/style.scss";
import { installDevRafShimFromQuery } from "../../helper/DevRafShim";
import { SunFlyApp } from "./bundle";

installDevRafShimFromQuery();

declare global {
    interface Window {
        sunFlyStandaloneApp?: SunFlyApp;
    }
}

function startSunFlyStandalone() {
    const root = document.getElementById("sun-fly-lab-root");
    const canvas = document.getElementById("sun-fly-lab-canvas") as HTMLCanvasElement | null;
    if (!root || !canvas) return;

    window.sunFlyStandaloneApp?.dispose();
    window.sunFlyStandaloneApp = new SunFlyApp(root, canvas);
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startSunFlyStandalone, { once: true });
} else {
    startSunFlyStandalone();
}
