import SunFlyApp from "./Sun-FlayApp";

declare global {
    interface Window {
        apps?: Record<string, any>;
    }
}

window.apps = window.apps ?? {};
window.apps["Sun-Flye"] = SunFlyApp;

export { SunFlyApp };
