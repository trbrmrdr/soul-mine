import "../../../../../styles/style.scss";
import { WorldMapLabApp } from "./WorldMapLabApp";

declare global {
    interface Window {
        worldMapLabApp?: WorldMapLabApp;
    }
}

function initWorldMapLab() {
    const canvas = document.getElementById("world-map-lab-canvas") as HTMLCanvasElement | null;
    const info = document.getElementById("world-map-lab-info");
    if (!canvas) throw new Error("world-map-lab-canvas not found");

    window.worldMapLabApp?.dispose();
    window.worldMapLabApp = new WorldMapLabApp(canvas, info);
    window.worldMapLabApp.start();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initWorldMapLab, { once: true });
} else {
    initWorldMapLab();
}
