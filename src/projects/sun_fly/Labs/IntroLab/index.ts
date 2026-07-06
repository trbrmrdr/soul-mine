import "../../../../../styles/style.scss";
import { IntroLabApp } from "./IntroLabApp";

declare global {
    interface Window {
        introLabApp?: IntroLabApp;
    }
}

function initIntroLab() {
    const canvas = document.getElementById("intro-lab-canvas") as HTMLCanvasElement | null;
    const info = document.getElementById("intro-lab-info");

    if (!canvas) {
        throw new Error("intro-lab-canvas not found");
    }

    window.introLabApp?.dispose();
    window.introLabApp = new IntroLabApp(canvas, info);
    window.introLabApp.start();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initIntroLab, { once: true });
} else {
    initIntroLab();
}
