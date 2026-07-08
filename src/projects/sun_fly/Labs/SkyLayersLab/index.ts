import "../../../../../styles/style.scss";
import { SkyLayersLabApp } from "./SkyLayersLabApp";

declare global {
    interface Window {
        skyLayersLabApp?: SkyLayersLabApp;
    }
}

function initSkyLayersLab() {
    const canvas = document.getElementById("sky-layers-lab-canvas") as HTMLCanvasElement | null;
    const info = document.getElementById("sky-layers-lab-info");

    if (!canvas) {
        throw new Error("sky-layers-lab-canvas not found");
    }

    window.skyLayersLabApp?.dispose();
    window.skyLayersLabApp = new SkyLayersLabApp(canvas, info);
    window.skyLayersLabApp.start();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initSkyLayersLab, { once: true });
} else {
    initSkyLayersLab();
}
