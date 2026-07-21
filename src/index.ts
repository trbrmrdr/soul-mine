import "./../styles/style.scss";

import * as THREE from 'three';
import type { BaseApp } from "./base/BaseApp";
import { installDevRafShimFromQuery } from "./helper/DevRafShim";
import {
    hasAgentSessionProfileRequest,
    prepareAgentSessionProfile,
} from "./base/settings/AgentSessionProfile";
import S from "./helper/S_Cookies";
import SS from "./helper/SS_localStorage";
import { createElementFromHTML, extractUppercaseLetters, openLink } from "./helper/WebFunc";
import {
    PROJECT_DEFINITIONS,
    getProjectDefinition,
    loadProjectApp,
} from "./projects/ProjectRegistry";
import { resolveSoulmineLoaderPresentation } from "./base/loader/SoulmineLoaderConfig";
import {
    LAUNCHER_RUNTIME_PORT_VERSION,
    type LauncherProjectRelaunchRequest,
    type ProjectLaunchContext,
} from "./base/launcher/LauncherRuntimePort";
import { LauncherRuntimeController } from "./launcher/LauncherRuntimeController";

//@ts-ignore
window.THREE = THREE;

installDevRafShimFromQuery();
registerLauncherAssetCache();

window['apps'] = {};

const launcherRuntime = new LauncherRuntimeController();

const div_root_proj = document.querySelector(".projects") as HTMLElement;
const div_root_btns = document.querySelector(".buttons-proj") as HTMLElement;
const appKeys = PROJECT_DEFINITIONS.map((definition) => definition.name);

let switchingProject = false;
let switchToken = 0;

function registerLauncherAssetCache() {
    if (!("serviceWorker" in navigator)) return;
    const localSecureHost = ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
    if (!window.isSecureContext && !localSecureHost) {
        console.info("[Soulmine] Service Worker cache недоступен по LAN HTTP; используется HTTP cache браузера.");
        return;
    }

    const revision = String((window as any).__SOULMINE_RELEASE__?.assetCacheRevision || "v1");
    navigator.serviceWorker.register(`/soulmine-sw.js?assets=${encodeURIComponent(revision)}`, {
        scope: "/",
        updateViaCache: "none",
    }).catch((error) => {
        console.warn("[Soulmine] Не удалось подключить Service Worker cache.", error);
    });
}

function applyAppTheme(application: BaseApp | null | undefined) {
    if (!application) return;

    document.body.style.backgroundColor = application.backColor;

    //@ts-ignore
    document.body.style.scrollbarColor = application.scrollColor;
    //@ts-ignore
    document.body.style.scrollbarFaceColor = application.scrollColor;
    //@ts-ignore
    document.body.style.scrollbarArrowColor = application.scrollColor;
    //@ts-ignore
    document.body.style.scrollbarTrackColor = application.scrollColor;
    //@ts-ignore
    document.body.style.scrollbarShadowColor = application.scrollColor;
    //@ts-ignore
    document.body.style.scrollbarHighlightColor = application.scrollColor;
    //@ts-ignore
    document.body.style.scrollbar3dlightColor = application.scrollColor;
    //@ts-ignore
    document.body.style.scrollbarDarkshadowColor = application.scrollColor;
}

function formatRuntimeError(error: unknown) {
    if (error instanceof Error) {
        return `${error.name}: ${error.message}${error.stack ? `\n${error.stack}` : ""}`;
    }
    if (error && typeof error === "object") {
        const value = error as Record<string, unknown>;
        const name = String(value.name || (error as any).constructor?.name || "Object");
        const message = String(value.message || value.code || "");
        const stack = typeof value.stack === "string" ? value.stack : "";
        if (message || stack) return `${name}: ${message}${stack ? `\n${stack}` : ""}`;
        try {
            return `${name}: ${JSON.stringify(error, Object.getOwnPropertyNames(error))}`;
        } catch (serializationError) {
            return `${name}: ${String(error)}`;
        }
    }
    return String(error);
}

const START_PROJECT_NAME = "Sun-Flye";
const CORN_FLIGHT_PROJECT_NAME = "Полёт туда";
const CORN_FLIGHT_PROJECT_CONFIG_STORAGE_KEY = "Corn-Flight-corn_flight_project_config_v1";
const LEGACY_CORN_FLIGHT_VARIANTS: Record<string, "classic" | "planetary"> = {
    "полёт туда · classic": "classic",
    "полёт туда · planetary": "planetary",
};

function normalizeStoredProjectName(rawName: string | null | undefined) {
    const name = String(rawName || "").trim();
    const variant = LEGACY_CORN_FLIGHT_VARIANTS[name.toLowerCase()];
    if (!variant) return name;
    SS.Set(CORN_FLIGHT_PROJECT_CONFIG_STORAGE_KEY, { variant });
    return CORN_FLIGHT_PROJECT_NAME;
}

// var name_ruun_proj = window['apps'][START_PROJECT_NAME]
//     ? START_PROJECT_NAME
//     : S.Get("name_ruun_proj", appKeys[0] || "Letaiz");
function getProjectNameFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const rawName = params.get("project") || params.get("app");
    if (!rawName) return null;

    const normalizedName = normalizeStoredProjectName(rawName).toLowerCase();
    return appKeys.find((key) => key.toLowerCase() === normalizedName) || null;
}

const urlProjectName = getProjectNameFromUrl();
var name_ruun_proj = urlProjectName
    || normalizeStoredProjectName(S.Get("name_ruun_proj", START_PROJECT_NAME));
if (name_ruun_proj === CORN_FLIGHT_PROJECT_NAME) S.Set("name_ruun_proj", name_ruun_proj);
if (urlProjectName) {
    S.Set("name_ruun_proj", urlProjectName);
}


type ProjectStartOptions = {
    relaunch?: boolean;
    forceBundleReload?: boolean;
};

class BtnProj {
    name = "";
    hasStart = false;
    application: BaseApp | null = null;
    canvas: HTMLCanvasElement | null = null;
    projHtmlEl: HTMLElement;
    div_btn: HTMLElement | null = null;
    proc = false;

    constructor(projHtmlEl: HTMLElement) {
        this.projHtmlEl = projHtmlEl;
        this.name = projHtmlEl.dataset['name'] || "";
        this.hasStart = this.name == name_ruun_proj;
        this.canvas = projHtmlEl.querySelector("canvas") as HTMLCanvasElement | null;

        if (this.hasStart) {
            void this.start();
        } else {
            projHtmlEl.style.display = "none";
        }
    }

    stop() {
        this.projHtmlEl.style.display = "none";
        this.application?.dispose();
        this.application = null;
        this.div_btn?.classList.remove("sel");
        this.proc = false;
    }

    async start(options: ProjectStartOptions = {}): Promise<boolean> {
        if (this.proc || (!options.relaunch && curr === this) || !this.canvas) return false;
        const localSwitchToken = ++switchToken;
        const previousProject = curr;
        let previousProjectStopped = false;

        this.div_btn = document.querySelector(`.buttons-proj [data-name="${this.name}"]`);

        if (this.name == "ShadowFluid") {
            window.location.href = '/shadow_fluid/';
            return false;
        }

        this.proc = true;
        switchingProject = true;

        let hasLoaderSignal = false;
        let finished = false;
        const definition = getProjectDefinition(this.name);
        applyProjectLoaderTheme(definition);
        await launcherRuntime.beginProjectSwitch(this.name);
        showProjectLoader({
            title: this.name,
            status: "Подготовка проекта…",
            meta: definition?.bundleUrl ? `bundle: ${definition.bundleUrl}` : "Встроенный проект",
            progress: 0.08,
        }, previousProject ? "compact" : "critical");

        try {
            let finalizeStarted = false;
            let resolveReady: (value: boolean) => void = () => undefined;
            const ready = new Promise<boolean>((resolve) => {
                resolveReady = resolve;
            });
            const finalizeReady = () => {
                if (finalizeStarted) return;
                finalizeStarted = true;
                Promise.resolve().then(async () => {
                    if (localSwitchToken !== switchToken || curr !== this || !this.application) {
                        resolveReady(false);
                        return;
                    }
                    this.proc = false;
                    updateProjectLoader({
                        status: "Проект готов",
                        meta: "Стабильный кадр подготовлен",
                        progress: 1,
                    });
                    try {
                        await launcherRuntime.completeProjectSwitch(() => hideProjectLoader(180));
                        finished = true;
                        switchingProject = false;
                        resolveReady(true);
                    } catch (error) {
                        launcherRuntime.abortProjectSwitch();
                        switchingProject = false;
                        showProjectLoaderError(this.name, error);
                        resolveReady(false);
                    }
                });
            };

            if (hasAgentSessionProfileRequest()) {
                updateProjectLoader({
                    status: "Загрузка agent-профиля…",
                    progress: 0.14,
                });
                // Ошибка попадает в общий catch и показывается на loader-экране.
                await prepareAgentSessionProfile();
            }

            updateProjectLoader({
                status: definition?.bundleUrl ? "Загрузка кода проекта…" : "Подключение встроенного проекта…",
                progress: 0.2,
            });
            const AppConstructor = await loadProjectApp(this.name, {
                forceReload: options.forceBundleReload === true,
            });
            if (localSwitchToken !== switchToken) {
                this.proc = false;
                return false;
            }
            updateProjectLoader({
                status: "Код проекта загружен",
                meta: "Создание сцены, renderer и систем проекта",
                progress: 0.48,
            });
            curr?.stop();
            previousProjectStopped = Boolean(previousProject);
            this.projHtmlEl.style.display = "";

            const click_div = this.canvas.parentElement?.parentElement || this.canvas.parentElement || this.canvas;
            updateProjectLoader({
                status: "Создание WebGL-сцены…",
                progress: 0.62,
            });
            const launchContext: ProjectLaunchContext = {
                version: LAUNCHER_RUNTIME_PORT_VERSION,
                projectId: definition?.id || this.name,
                projectName: this.name,
                bundleUrl: definition?.bundleUrl || null,
                launcherRuntime,
            };
            this.application = new AppConstructor(click_div, this.canvas, (isFinish, process, canvas) => {
                if (localSwitchToken !== switchToken) return;

                hasLoaderSignal = true;

                if (canvas && canvas !== this.canvas && canvas instanceof HTMLCanvasElement && this.canvas?.parentElement) {
                    canvas.classList.add("canvas");
                    this.canvas.parentElement.appendChild(canvas);
                    this.canvas.parentElement.removeChild(this.canvas);
                    this.canvas = canvas;
                    launcherRuntime.updateActiveProjectCanvas(this.canvas);
                }

                const numericProgress = Number(process);
                if (isFinish !== true) {
                    updateProjectLoader({
                        status: "Загрузка ресурсов и подготовка сцены…",
                        meta: Number.isFinite(numericProgress)
                            ? `Прогресс ресурсов: ${Math.round(Math.max(0, Math.min(1, numericProgress)) * 100)}%`
                            : "Ожидание сигнала готовности проекта",
                        progress: Number.isFinite(numericProgress)
                            ? 0.65 + Math.max(0, Math.min(1, numericProgress)) * 0.3
                            : 0.74,
                    });
                }

                if (isFinish === true) {
                    finalizeReady();
                }
            }, launchContext);

            applyAppTheme(this.application);
            name_ruun_proj = S.Set("name_ruun_proj", this.name);
            this.div_btn?.classList.add("sel");
            curr = this;
            launcherRuntime.setActiveProject({
                projectId: definition?.id || this.name,
                projectName: this.name,
                bundleUrl: definition?.bundleUrl || null,
                canvas: this.canvas,
                captureFrameAndPause: async (reason: string) => {
                    const application = this.application;
                    if (!application) throw new Error(`Project is not active: ${this.name}`);
                    if (typeof application.captureNextRenderFrameAndPause === "function") {
                        const capture = await application.captureNextRenderFrameAndPause(
                            reason,
                            (canvas) => launcherRuntime.captureCanvas(canvas),
                        );
                        return { snapshot: capture.value, release: capture.release };
                    }
                    // Совместимость с ещё не пересобранным project bundle: после
                    // двух paint берём canvas без pause. Следующая WATCH BUILD
                    // автоматически заменит этот путь полноценным BaseApp lease.
                    await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
                    await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
                    const canvas = this.canvas;
                    if (!canvas) throw new Error(`Project canvas is unavailable: ${this.name}`);
                    return { snapshot: launcherRuntime.captureCanvas(canvas), release: () => undefined };
                },
                waitForNextRenderFrame: async () => {
                    const application = this.application;
                    if (!application) throw new Error(`Project is not active: ${this.name}`);
                    if (typeof application.waitForNextRenderFrame === "function") {
                        await application.waitForNextRenderFrame();
                        return;
                    }
                    await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
                    await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
                },
                relaunch: (request: LauncherProjectRelaunchRequest) => this.start({
                    relaunch: true,
                    forceBundleReload: request.reason !== "variant-change",
                }),
            });
            void enterProjectLoaderCompact();

            window.setTimeout(() => {
                if (localSwitchToken !== switchToken || curr !== this) {
                    this.proc = false;
                    resolveReady(false);
                    return;
                }

                if (this.proc && !hasLoaderSignal) {
                    this.proc = false;
                    switchingProject = false;
                    updateProjectLoader({
                        status: "Проект запущен",
                        meta: "Loader callback не используется этим проектом",
                        progress: 1,
                    });
                    finalizeReady();
                    return;
                }

                if (finished) {
                    this.proc = false;
                    switchingProject = false;
                }
            }, 120);
            return await ready;
        } catch (ex) {
            launcherRuntime.abortProjectSwitch();
            showProjectLoaderError(this.name, ex);
            const errorDetails = formatRuntimeError(ex);
            console.error(`[ProjectLoader] ${this.name}: ${errorDetails}`);
            if (previousProjectStopped) {
                curr = null;
                launcherRuntime.clearActiveProject();
            } else {
                curr = previousProject;
            }
            switchingProject = false;
            this.proc = false;
            name_ruun_proj = S.Set("name_ruun_proj", this.name);
            return false;
        }
    }
}

var project: BtnProj[] = [];
var curr: BtnProj | null = null;

var first_name: string | null = null;
var finded_name = false;
if (location.pathname == "/") {
    try {
        div_root_btns.innerHTML = "";
        appKeys.forEach(key => {
            if (!first_name) first_name = key;
            finded_name = finded_name || key == name_ruun_proj;
            var button_div = createElementFromHTML(`<div class="_btn" data-name="${key}">
            <div class="title-sm">${extractUppercaseLetters(key)}</div>
            <div class="title">${key}</div>
            <div class="stroke"></div>
            <div class="blur"></div>
        </div>`);
            div_root_btns.appendChild(button_div);
        });
        if (!finded_name && first_name) {
            name_ruun_proj = S.Set("name_ruun_proj", first_name);
        }
    } catch (ex) { console.log(ex); }
}

type ProjectLoaderView = {
    title?: string;
    status?: string;
    meta?: string;
    progress?: number;
};

type ProjectLoaderState = "critical" | "compact" | "ready" | "error";

let projectLoaderHideTimer: number | null = null;
let projectLoaderCycle = 0;
let projectLoaderCompactWait: {
    timer: number;
    promise: Promise<void>;
    resolve: () => void;
} | null = null;
let projectLoaderShownAt = document.getElementById("loader")?.classList.contains("show")
    ? Date.now()
    : 0;
const PROJECT_LOADER_PROGRESS_SETTLE_MS = 360;

function applyProjectLoaderTheme(definition: ReturnType<typeof getProjectDefinition>) {
    const start = definition?.loaderAccent || "#bfe9e7";
    const end = definition?.loaderAccentEnd || start;
    document.documentElement.style.setProperty("--soulmine-loader-accent", start);
    document.documentElement.style.setProperty("--soulmine-loader-accent-end", end);
    document.getElementById("loader-gradient-start")?.setAttribute("stop-color", start);
    document.getElementById("loader-gradient-middle")?.setAttribute("stop-color", start);
    document.getElementById("loader-gradient-end")?.setAttribute("stop-color", end);
}

function getProjectLoaderElements() {
    return {
        root: document.getElementById("loader") as HTMLElement | null,
        title: document.getElementById("loader-title") as HTMLElement | null,
        status: document.getElementById("loader-status") as HTMLElement | null,
        meta: document.getElementById("loader-meta") as HTMLElement | null,
        progress: document.querySelector<SVGPathElement>("#loader-progress"),
        retry: document.getElementById("loader-retry") as HTMLButtonElement | null,
    };
}

function updateProjectLoader(view: ProjectLoaderView) {
    const elements = getProjectLoaderElements();
    if (view.title != null && elements.title) elements.title.textContent = view.title;
    if (view.status != null && elements.status) elements.status.textContent = view.status;
    if (view.meta != null && elements.meta) elements.meta.textContent = view.meta;
    if (view.progress != null && elements.progress) {
        const progress = Math.max(0, Math.min(1, Number(view.progress) || 0));
        const percent = Math.round(progress * 1000) / 10;
        elements.progress.style.strokeDasharray = `${percent} ${Math.max(0.01, 100 - percent)}`;
        elements.progress.style.strokeDashoffset = progress >= 0.999
            ? "0"
            : String(-percent * 0.35);
        elements.progress.ownerSVGElement?.setAttribute("aria-valuenow", String(Math.round(percent)));
        elements.root?.classList.toggle("loader-complete", progress >= 0.999);
    }
}

function setProjectLoaderState(state: ProjectLoaderState) {
    const root = getProjectLoaderElements().root;
    if (!root) return;
    root.dataset.state = state;
    root.dataset.phase = state === "critical" || state === "error"
        ? "critical"
        : "background";
    if (state !== "critical") delete root.dataset.initial;
}

function revealProjectLoader() {
    const elements = getProjectLoaderElements();
    if (!elements.root) return;
    elements.root.classList.add("show");
    elements.root.style.display = "flex";
    projectLoaderShownAt = Date.now();
}

function cancelProjectLoaderCompactWait() {
    const wait = projectLoaderCompactWait;
    if (!wait) return;
    projectLoaderCompactWait = null;
    clearTimeout(wait.timer);
    wait.resolve();
}

function showProjectLoader(
    view: ProjectLoaderView,
    initialState: Extract<ProjectLoaderState, "critical" | "compact"> = "critical",
) {
    const elements = getProjectLoaderElements();
    if (!elements.root) return;
    projectLoaderCycle += 1;
    if (projectLoaderHideTimer != null) {
        clearTimeout(projectLoaderHideTimer);
        projectLoaderHideTimer = null;
    }
    cancelProjectLoaderCompactWait();
    elements.root.classList.remove("loader-error");
    elements.root.classList.remove("loader-complete");
    if (initialState === "critical") elements.root.dataset.initial = "true";
    else delete elements.root.dataset.initial;
    setProjectLoaderState(initialState);
    if (elements.retry) elements.retry.onclick = null;
    updateProjectLoader(view);
    revealProjectLoader();
}

function enterProjectLoaderCompact(delay = 0) {
    const elements = getProjectLoaderElements();
    if (!elements.root || elements.root.classList.contains("loader-error")) {
        return Promise.resolve();
    }
    if (elements.root.dataset.state === "compact" || elements.root.dataset.state === "ready") {
        return Promise.resolve();
    }
    if (projectLoaderCompactWait) return projectLoaderCompactWait.promise;

    const activeLoaderPresentation = resolveSoulmineLoaderPresentation(
        launcherRuntime.getSnapshot().config.loader as any,
    );
    const visibleFor = Math.max(0, Date.now() - projectLoaderShownAt);
    const minimumDelay = Math.max(
        0,
        activeLoaderPresentation.criticalMinimumVisibleMs - visibleFor,
    );
    let resolveWait: () => void = () => undefined;
    const promise = new Promise<void>((resolve) => {
        resolveWait = resolve;
    });
    const timer = window.setTimeout(() => {
        projectLoaderCompactWait = null;
        const current = getProjectLoaderElements().root;
        if (current && !current.classList.contains("loader-error")) {
            setProjectLoaderState("compact");
        }
        resolveWait();
    }, Math.max(0, delay, minimumDelay));
    projectLoaderCompactWait = { timer, promise, resolve: resolveWait };
    return promise;
}

async function hideProjectLoader(delay = 0) {
    const elements = getProjectLoaderElements();
    if (!elements.root || elements.root.classList.contains("loader-error")) return;
    const cycle = projectLoaderCycle;
    updateProjectLoader({ progress: 1 });
    await enterProjectLoaderCompact();
    if (cycle !== projectLoaderCycle || elements.root.classList.contains("loader-error")) return;

    if (projectLoaderHideTimer != null) clearTimeout(projectLoaderHideTimer);
    projectLoaderHideTimer = window.setTimeout(() => {
        projectLoaderHideTimer = null;
        const current = getProjectLoaderElements().root;
        if (cycle !== projectLoaderCycle || !current || current.classList.contains("loader-error")) return;
        setProjectLoaderState("ready");
        projectLoaderShownAt = 0;
    }, Math.max(delay, PROJECT_LOADER_PROGRESS_SETTLE_MS));
}

function showProjectLoaderError(projectName: string, error: unknown) {
    const message = error instanceof Error ? error.message : String(error ?? "Неизвестная ошибка");
    showProjectLoader({
        title: projectName,
        status: "Не удалось запустить проект",
        meta: message,
        progress: 1,
    });
    const elements = getProjectLoaderElements();
    elements.root?.classList.add("loader-error");
    setProjectLoaderState("error");
    revealProjectLoader();
    if (elements.retry) {
        elements.retry.onclick = () => window.location.reload();
    }
}

//@ts-ignore
window.initApp = (name = null) => {
    if (name) {
        //@ts-ignore
        window['apps'][name].singleInit();
        return;
    }

    project = [];
    document.querySelectorAll(".projects > div").forEach((projHtmlEl: HTMLElement) => {
        const projName = projHtmlEl.dataset['name'] || "";
        if (!getProjectDefinition(projName)) {
            projHtmlEl.style.display = 'none';
            return;
        }
        project.push(new BtnProj(projHtmlEl));
    });

    document.querySelectorAll(".buttons-proj > div").forEach((div: HTMLElement) => {
        const name = div.dataset['name'];
        let tm_single: number | null = null;

        div.ondblclick = () => {
            if (tm_single != null) {
                clearTimeout(tm_single);
                tm_single = null;
            }
            const definition = getProjectDefinition(name);
            if (definition?.labUrl) openLink(definition.labUrl);
        };

        div.onclick = () => {
            if (tm_single != null) {
                clearTimeout(tm_single);
            }
            tm_single = window.setTimeout(() => {
                tm_single = null;
                void project.find(proj => proj.name == name)?.start();
            }, 220);
        };
    });
};
