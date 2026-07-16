import "./corn-flight.scss";
import {
    getLauncherRuntimePort,
    type ProjectLaunchContext,
} from "../../base/launcher/LauncherRuntimePort";
import type BaseOptions from "../../base/BaseOptions";
import CornFlightApp from "./CornFlightApp";
import CornFlightClassicApp from "./CornFlightClassicApp";
import CornFlightOptions, { CornFlightLabOptions } from "./CornFlightOptions";
import {
    CORN_FLIGHT_PROJECT_NAME,
    loadCornFlightProjectConfig,
    readCornFlightVariantFromSearch,
    saveCornFlightProjectConfig,
    type CornFlightProjectConfig,
    type CornFlightVariant,
    type CornFlightVariantChangeHandler,
} from "./CornFlightVariant";

type CornFlightVariantApp = CornFlightClassicApp | CornFlightApp;
type CornFlightProjectAppConstructor = new (
    root: HTMLElement,
    canvas: HTMLCanvasElement,
    loaderCb?: Function | null,
    context?: ProjectLaunchContext,
) => CornFlightVariantApp;

declare global {
    interface Window {
        apps?: Record<string, any>;
        cornFlightLabApp?: CornFlightVariantApp;
    }
}

window.apps = window.apps ?? {};

function createVariantApp(
    root: HTMLElement,
    canvas: HTMLCanvasElement,
    loaderCb: Function | null,
    options: typeof BaseOptions,
    mode: "main" | "lab",
    config: CornFlightProjectConfig,
    onVariantChange: CornFlightVariantChangeHandler,
): CornFlightVariantApp {
    return config.variant === "planetary"
        ? new CornFlightApp(root, canvas, loaderCb, { mode, options, onVariantChange })
        : new CornFlightClassicApp(root, canvas, loaderCb, { mode, options, onVariantChange });
}

function getLauncherRuntime(context?: ProjectLaunchContext) {
    return context?.launcherRuntime ?? getLauncherRuntimePort();
}

function createLauncherVariantChangeHandler(context?: ProjectLaunchContext): CornFlightVariantChangeHandler {
    return async () => {
        const runtime = getLauncherRuntime(context);
        if (runtime) {
            try {
                const accepted = await runtime.requestActiveProjectRelaunch({
                    projectName: CORN_FLIGHT_PROJECT_NAME,
                    reason: "variant-change",
                });
                if (accepted) return;
            } catch (error) {
                console.warn("[CornFlight] Launcher не смог применить новый вариант; выполняется reload.", error);
            }
        }
        window.location.reload();
    };
}

function createStandaloneVariantChangeHandler(): CornFlightVariantChangeHandler {
    return (variant: CornFlightVariant) => {
        const url = new URL(window.location.href);
        url.searchParams.set("variant", variant);
        window.location.assign(url.toString());
    };
}

const CornFlightProjectApp = function (
    this: unknown,
    root: HTMLElement,
    canvas: HTMLCanvasElement,
    loaderCb: Function | null = null,
    context?: ProjectLaunchContext,
) {
    const options = CornFlightOptions.init() as unknown as typeof BaseOptions;
    const config = loadCornFlightProjectConfig(options);
    return createVariantApp(
        root,
        canvas,
        loaderCb,
        options,
        "main",
        config,
        createLauncherVariantChangeHandler(context),
    );
} as unknown as CornFlightProjectAppConstructor;

window.apps[CORN_FLIGHT_PROJECT_NAME] = CornFlightProjectApp;

function startStandaloneLab() {
    const root = document.getElementById("corn-flight-lab-root");
    const canvas = document.getElementById("corn-flight-lab-canvas") as HTMLCanvasElement | null;
    if (!root || !canvas) return;
    const options = CornFlightLabOptions.init() as unknown as typeof BaseOptions;
    const config = loadCornFlightProjectConfig(options);
    const deepLinkVariant = readCornFlightVariantFromSearch(window.location.search);
    if (deepLinkVariant) {
        config.variant = deepLinkVariant;
        saveCornFlightProjectConfig(options, config);
    }
    window.cornFlightLabApp?.dispose();
    window.cornFlightLabApp = createVariantApp(
        root,
        canvas,
        null,
        options,
        "lab",
        config,
        createStandaloneVariantChangeHandler(),
    );
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startStandaloneLab, { once: true });
} else {
    startStandaloneLab();
}

export { CornFlightApp, CornFlightClassicApp };
