import "./corn-flight.scss";
import CornFlightApp from "./CornFlightApp";
import CornFlightClassicApp from "./CornFlightClassicApp";

type CornFlightVariant = "classic" | "planetary";
type CornFlightVariantApp = CornFlightClassicApp | CornFlightApp;

declare global {
    interface Window {
        apps?: Record<string, any>;
        cornFlightLabApp?: CornFlightVariantApp;
    }
}

window.apps = window.apps ?? {};
// window.apps["Полёт туда"] = CornFlightClassicApp;
// window.apps["Полёт туда · Classic"] = CornFlightClassicApp;
window.apps["Полёт туда · Planetary"] = CornFlightApp;
window.apps["Corn-Flight"] = CornFlightClassicApp;

function readStandaloneVariant(): CornFlightVariant {
    const value = new URLSearchParams(window.location.search).get("variant");
    return value === "planetary" ? "planetary" : "classic";
}

function createVariantSwitcher(root: HTMLElement, variant: CornFlightVariant) {
    root.querySelector(".corn-flight-variant-switcher")?.remove();
    const switcher = document.createElement("nav");
    switcher.className = "corn-flight-variant-switcher";
    switcher.setAttribute("aria-label", "Вариант CornFlight");
    switcher.innerHTML = `
        <a href="/labs/corn-flight/?variant=classic" ${variant === "classic" ? 'aria-current="page"' : ""}>CLASSIC · КАК БЫЛО</a>
        <a href="/labs/corn-flight/?variant=planetary" ${variant === "planetary" ? 'aria-current="page"' : ""}>PLANETARY · НОВАЯ</a>
    `;
    root.appendChild(switcher);
}

function startStandaloneLab() {
    const root = document.getElementById("corn-flight-lab-root");
    const canvas = document.getElementById("corn-flight-lab-canvas") as HTMLCanvasElement | null;
    if (!root || !canvas) return;
    const variant = readStandaloneVariant();
    window.cornFlightLabApp?.dispose();
    window.cornFlightLabApp = variant === "planetary"
        ? new CornFlightApp(root, canvas, null, { mode: "lab" })
        : new CornFlightClassicApp(root, canvas, null, { mode: "lab" });
    createVariantSwitcher(root, variant);
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startStandaloneLab, { once: true });
} else {
    startStandaloneLab();
}

export { CornFlightApp, CornFlightClassicApp };
