import "../../../styles/style.scss";
import { installDevRafShimFromQuery } from "../../helper/DevRafShim";
import {
    hasAgentSessionProfileRequest,
    prepareAgentSessionProfile,
} from "../../base/settings/AgentSessionProfile";
import { SunFlyApp } from "./bundle";
import { registerAssetCache } from "../../base/AssetCacheRegistration";

installDevRafShimFromQuery();
// Кэш ассетов включается до старта приложения: раньше это делал лаунчер,
// и на публикуемой странице кэша не было вовсе.
registerAssetCache();

declare global {
    interface Window {
        sunFlyStandaloneApp?: SunFlyApp;
    }
}

const STARTUP_ERROR_OVERLAY_ID = "sun-fly-standalone-startup-error";

type StandaloneLoaderApi = {
    fail?: () => void;
};

function formatStartupError(error: unknown) {
    if (!(error instanceof Error)) return String(error);
    return error.stack || `${error.name}: ${error.message}`;
}

// Один и тот же экран показывает ошибки agent-профиля, конструктора и async
// bootstrap. Это не второй loader: штатный SoulmineLoader переводится в error,
// а полноэкранный слой лишь сохраняет точную причину, когда GUI ещё не создан.
function showStandaloneStartupError(title: string, error: unknown) {
    const loader = (globalThis as { SoulmineLoader?: StandaloneLoaderApi }).SoulmineLoader;
    loader?.fail?.();

    const banner = document.getElementById(STARTUP_ERROR_OVERLAY_ID)
        ?? document.createElement("div");
    banner.id = STARTUP_ERROR_OVERLAY_ID;
    banner.setAttribute("role", "alert");
    banner.setAttribute("aria-live", "assertive");
    banner.dataset.sunFlyStartupError = "true";
    banner.style.cssText = [
        "position:fixed", "inset:0", "z-index:99999",
        "display:flex", "align-items:center", "justify-content:center",
        "background:#3d0a0a", "color:#ffd7d7",
        "font:14px/1.5 monospace", "padding:32px", "white-space:pre-wrap",
        "overflow:auto", "box-sizing:border-box", "text-align:left",
    ].join(";");
    banner.textContent = `${title}\n\n${formatStartupError(error)}`;
    if (!banner.isConnected) {
        (document.body ?? document.documentElement).appendChild(banner);
    }
}

function reportStandaloneStartupError(title: string, error: unknown) {
    console.error(`[SunFlyStandalone] ${title}`, error);
    showStandaloneStartupError(title, error);
}

async function startSunFlyStandalone() {
    const root = document.getElementById("sun-fly-lab-root");
    const canvas = document.getElementById("sun-fly-lab-canvas") as HTMLCanvasElement | null;
    if (!root || !canvas) {
        throw new Error(
            "Standalone mount is incomplete: expected #sun-fly-lab-root and #sun-fly-lab-canvas.",
        );
    }

    if (hasAgentSessionProfileRequest()) {
        try {
            await prepareAgentSessionProfile();
        } catch (error) {
            reportStandaloneStartupError("AGENT PROFILE ERROR", error);
            return;
        }
    }

    try {
        window.sunFlyStandaloneApp?.dispose();
        window.sunFlyStandaloneApp = new SunFlyApp(root, canvas);
    } catch (error) {
        reportStandaloneStartupError("SUNFLY STARTUP ERROR", error);
    }
}

function runSunFlyStandalone() {
    void startSunFlyStandalone().catch((error) => {
        reportStandaloneStartupError("SUNFLY ASYNC STARTUP ERROR", error);
    });
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", runSunFlyStandalone, { once: true });
} else {
    runSunFlyStandalone();
}
