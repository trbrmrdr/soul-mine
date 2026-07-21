import "../../../styles/style.scss";
import { installDevRafShimFromQuery } from "../../helper/DevRafShim";
import {
    hasAgentSessionProfileRequest,
    prepareAgentSessionProfile,
} from "../../base/settings/AgentSessionProfile";
import { SunFlyApp } from "./bundle";

installDevRafShimFromQuery();

declare global {
    interface Window {
        sunFlyStandaloneApp?: SunFlyApp;
    }
}

// Ошибка agent-профиля должна быть видна и человеку, и агенту на скриншоте:
// приложение не стартует, вместо него — баннер с точной причиной.
function showAgentProfileError(error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    const banner = document.createElement("div");
    banner.style.cssText = [
        "position:fixed", "inset:0", "z-index:99999",
        "display:flex", "align-items:center", "justify-content:center",
        "background:#3d0a0a", "color:#ffd7d7",
        "font:14px/1.5 monospace", "padding:32px", "white-space:pre-wrap",
    ].join(";");
    banner.textContent = `AGENT PROFILE ERROR\n\n${message}`;
    document.body.appendChild(banner);
}

async function startSunFlyStandalone() {
    const root = document.getElementById("sun-fly-lab-root");
    const canvas = document.getElementById("sun-fly-lab-canvas") as HTMLCanvasElement | null;
    if (!root || !canvas) return;

    if (hasAgentSessionProfileRequest()) {
        try {
            await prepareAgentSessionProfile();
        } catch (error) {
            console.error("[AgentProfile]", error);
            showAgentProfileError(error);
            return;
        }
    }

    window.sunFlyStandaloneApp?.dispose();
    window.sunFlyStandaloneApp = new SunFlyApp(root, canvas);
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => { void startSunFlyStandalone(); }, { once: true });
} else {
    void startSunFlyStandalone();
}
