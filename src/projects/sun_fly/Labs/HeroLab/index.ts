import "../../../../../styles/style.scss";
import { installDevRafShimFromQuery } from "../../../../helper/DevRafShim";
import { HeroLabApp } from "./HeroLabApp";

installDevRafShimFromQuery();

declare global {
    interface Window {
        heroLabApp?: HeroLabApp;
    }
}

function initHeroLab() {
    const canvas = document.getElementById("hero-lab-canvas") as HTMLCanvasElement | null;

    if (!canvas) {
        throw new Error("hero-lab-canvas not found");
    }

    window.heroLabApp?.dispose();
    window.heroLabApp = new HeroLabApp(canvas);
    window.heroLabApp.start();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initHeroLab, { once: true });
} else {
    initHeroLab();
}
