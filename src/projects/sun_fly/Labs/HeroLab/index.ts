import "../../../../../styles/style.scss";
import { HeroLabApp } from "./HeroLabApp";

declare global {
    interface Window {
        heroLabApp?: HeroLabApp;
    }
}

function initHeroLab() {
    const canvas = document.getElementById("hero-lab-canvas") as HTMLCanvasElement | null;
    const info = document.getElementById("hero-lab-info");

    if (!canvas) {
        throw new Error("hero-lab-canvas not found");
    }

    window.heroLabApp?.dispose();
    window.heroLabApp = new HeroLabApp(canvas, info);
    window.heroLabApp.start();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initHeroLab, { once: true });
} else {
    initHeroLab();
}
