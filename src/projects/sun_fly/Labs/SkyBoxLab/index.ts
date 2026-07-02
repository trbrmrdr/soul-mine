import "../../../../../styles/style.scss";
import { SkyBoxLabApp } from "./SkyBoxLabApp";

declare global {
    interface Window {
        skyBoxLabApp?: SkyBoxLabApp;
    }
}

function initSkyBoxLab() {
    const canvas = document.getElementById("skybox-lab-canvas") as HTMLCanvasElement | null;
    const info = document.getElementById("skybox-lab-info");

    if (!canvas) {
        throw new Error("skybox-lab-canvas not found");
    }

    window.skyBoxLabApp?.dispose();
    window.skyBoxLabApp = new SkyBoxLabApp(canvas, info);
    window.skyBoxLabApp.start();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initSkyBoxLab, { once: true });
} else {
    initSkyBoxLab();
}
