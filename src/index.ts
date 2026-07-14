import "./../styles/style.scss";

import * as THREE from 'three';
import type { BaseApp } from "./base/BaseApp";
import { installDevRafShimFromQuery } from "./helper/DevRafShim";
import S from "./helper/S_Cookies";
import { createElementFromHTML, extractUppercaseLetters, openLink } from "./helper/WebFunc";
import {
    PROJECT_DEFINITIONS,
    getProjectDefinition,
    loadProjectApp,
} from "./projects/ProjectRegistry";
import {
    applySoulmineLoaderConfigToDocument,
    createSoulmineLoaderConfig,
    type SoulmineLoaderConfig,
} from "./base/loader/SoulmineLoaderConfig";

//@ts-ignore
window.THREE = THREE;

installDevRafShimFromQuery();
registerLauncherAssetCache();

window['apps'] = {};

const div_root_proj = document.querySelector(".projects") as HTMLElement;
const div_root_btns = document.querySelector(".buttons-proj") as HTMLElement;
const appKeys = PROJECT_DEFINITIONS.map((definition) => definition.name);

let transitionCanvas: HTMLCanvasElement | null = null;
let transitionHideTm: number | null = null;
let switchingProject = false;
let switchToken = 0;
let activeLoaderConfig = createSoulmineLoaderConfig();
let activeLoaderPresentation = applySoulmineLoaderConfigToDocument(activeLoaderConfig);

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

function applyProjectLoaderConfig(application: BaseApp | null | undefined) {
    const projectConfig = application?.options?.base?.loader as Partial<SoulmineLoaderConfig> | undefined;
    activeLoaderConfig = createSoulmineLoaderConfig(projectConfig ?? activeLoaderConfig);
    activeLoaderPresentation = applySoulmineLoaderConfigToDocument(activeLoaderConfig);
}

function getTransitionCanvas() {
    if (transitionCanvas) return transitionCanvas;

    transitionCanvas = document.createElement('canvas');
    transitionCanvas.className = 'project-switch-overlay';
    document.body.appendChild(transitionCanvas);
    return transitionCanvas;
}

function showCanvasTransition(sourceCanvas: HTMLCanvasElement | null) {
    if (!(sourceCanvas instanceof HTMLCanvasElement)) return;

    try {
        const overlay = getTransitionCanvas();
        const ctx = overlay.getContext('2d', { alpha: true });
        if (!ctx) return;

        const width = Math.max(window.innerWidth, 1);
        const height = Math.max(window.innerHeight, 1);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        overlay.width = Math.max(1, Math.floor(width * dpr));
        overlay.height = Math.max(1, Math.floor(height * dpr));
        overlay.style.width = `${width}px`;
        overlay.style.height = `${height}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(sourceCanvas, 0, 0, width, height);

        if (transitionHideTm != null) {
            clearTimeout(transitionHideTm);
            transitionHideTm = null;
        }

        overlay.classList.remove('fade-out');
        overlay.classList.add('show');
        overlay.dataset.effect = resolveProjectTransitionEffect();
    } catch (ex) {
        console.log(ex);
    }
}

function hideCanvasTransition() {
    if (!transitionCanvas) return;

    const overlay = transitionCanvas;
    if (transitionHideTm != null) {
        clearTimeout(transitionHideTm);
    }

    const adapterResult = runProjectTransitionAdapter(overlay);
    if (!adapterResult.handled) overlay.classList.add('fade-out');
    const hideDurationMs = adapterResult.durationMs;
    transitionHideTm = window.setTimeout(() => {
        const ctx = overlay.getContext('2d');
        ctx?.clearRect(0, 0, overlay.width, overlay.height);
        overlay.classList.remove('show');
        overlay.classList.remove('fade-out');
        transitionHideTm = null;
    }, hideDurationMs);
}

function runProjectTransitionAdapter(overlay: HTMLCanvasElement) {
    const fallback = {
        handled: false,
        durationMs: activeLoaderPresentation.fadeDurationMs,
    };
    if (overlay.dataset.effect !== "wind-dissolve") return fallback;

    const adapter = (window as any).SoulmineProjectTransitionEffects?.windDissolve;
    if (typeof adapter !== "function") return fallback;
    try {
        const result = adapter({
            snapshotCanvas: overlay,
            durationMs: activeLoaderConfig.transition.windDissolve.lifetimeMs,
            speed: activeLoaderConfig.transition.windDissolve.speed,
            color: activeLoaderConfig.transition.windDissolve.color,
            fadeEasing: activeLoaderPresentation.fadeEasing,
        });
        const handled = result === true || (result && result.handled === true);
        const requestedDuration = Number(result?.durationMs);
        return {
            handled,
            durationMs: handled && Number.isFinite(requestedDuration)
                ? Math.max(16, requestedDuration)
                : handled
                    ? activeLoaderConfig.transition.windDissolve.lifetimeMs
                    : fallback.durationMs,
        };
    } catch (error) {
        console.warn("[ProjectLoader] Wind dissolve adapter завершился с ошибкой; используется fade.", error);
        return fallback;
    }
}

function resolveProjectTransitionEffect() {
    const requested = activeLoaderPresentation.transitionMode;
    const windConfig = activeLoaderConfig.transition.windDissolve;
    const adapter = (window as any).SoulmineProjectTransitionEffects?.windDissolve;
    if (requested === "wind-dissolve" && windConfig.enabled && typeof adapter === "function") {
        return "wind-dissolve";
    }
    return "fade";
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

const START_PROJECT_NAME = "Sun-Flye";
// var name_ruun_proj = window['apps'][START_PROJECT_NAME]
//     ? START_PROJECT_NAME
//     : S.Get("name_ruun_proj", appKeys[0] || "Letaiz");
function getProjectNameFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const rawName = params.get("project") || params.get("app");
    if (!rawName) return null;

    const normalizedName = rawName.trim().toLowerCase();
    return appKeys.find((key) => key.toLowerCase() === normalizedName) || null;
}

const urlProjectName = getProjectNameFromUrl();
var name_ruun_proj = urlProjectName || S.Get("name_ruun_proj", START_PROJECT_NAME);
if (urlProjectName) {
    S.Set("name_ruun_proj", urlProjectName);
}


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

    async start() {
        if (this.proc || curr === this || !this.canvas) return;
        const localSwitchToken = ++switchToken;

        this.div_btn = document.querySelector(`.buttons-proj [data-name="${this.name}"]`);

        if (this.name == "ShadowFluid") {
            window.location.href = '/shadow_fluid/';
            return;
        }

        this.proc = true;
        switchingProject = true;

        let hasLoaderSignal = false;
        let finished = false;

        applyProjectLoaderConfig(curr?.application);
        showCanvasTransition(curr?.canvas || null);
        const definition = getProjectDefinition(this.name);
        showProjectLoader({
            title: this.name,
            status: "Подготовка проекта…",
            meta: definition?.bundleUrl ? `bundle: ${definition.bundleUrl}` : "Встроенный проект",
            progress: 0.08,
        });

        try {
            updateProjectLoader({
                status: definition?.bundleUrl ? "Загрузка кода проекта…" : "Подключение встроенного проекта…",
                progress: 0.2,
            });
            const AppConstructor = await loadProjectApp(this.name);
            if (localSwitchToken !== switchToken) {
                this.proc = false;
                return;
            }
            updateProjectLoader({
                status: "Код проекта загружен",
                meta: "Создание сцены, renderer и систем проекта",
                progress: 0.48,
            });
            curr?.stop();
            this.projHtmlEl.style.display = "";

            const click_div = this.canvas.parentElement?.parentElement || this.canvas.parentElement || this.canvas;
            updateProjectLoader({
                status: "Создание WebGL-сцены…",
                progress: 0.62,
            });
            this.application = new AppConstructor(click_div, this.canvas, (isFinish, process, canvas) => {
                if (localSwitchToken !== switchToken) return;

                hasLoaderSignal = true;

                if (canvas && canvas !== this.canvas && canvas instanceof HTMLCanvasElement && this.canvas?.parentElement) {
                    canvas.classList.add("canvas");
                    this.canvas.parentElement.appendChild(canvas);
                    this.canvas.parentElement.removeChild(this.canvas);
                    this.canvas = canvas;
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
                    finished = true;
                    this.proc = false;
                    switchingProject = false;
                    updateProjectLoader({
                        status: "Проект готов",
                        meta: "Запуск render loop",
                        progress: 1,
                    });
                    setProjectLoaderPhase("background");
                    hideProjectLoader(180);
                    hideCanvasTransition();
                }
            });

            applyProjectLoaderConfig(this.application);
            applyAppTheme(this.application);
            name_ruun_proj = S.Set("name_ruun_proj", this.name);
            this.div_btn?.classList.add("sel");
            curr = this;

            window.setTimeout(() => {
                if (localSwitchToken !== switchToken || curr !== this) return;

                if (this.proc && !hasLoaderSignal) {
                    this.proc = false;
                    switchingProject = false;
                    updateProjectLoader({
                        status: "Проект запущен",
                        meta: "Loader callback не используется этим проектом",
                        progress: 1,
                    });
                    setProjectLoaderPhase("background");
                    hideProjectLoader(220);
                    hideCanvasTransition();
                    return;
                }

                if (finished) {
                    this.proc = false;
                    switchingProject = false;
                }
            }, 120);
        } catch (ex) {
            hideCanvasTransition();
            showProjectLoaderError(this.name, ex);
            console.error(`[ProjectLoader] ${this.name}`, ex);
            curr = null;
            switchingProject = false;
            this.proc = false;
            name_ruun_proj = S.Set("name_ruun_proj", this.name);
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

let projectLoaderHideTimer: number | null = null;
let projectLoaderShowTimer: number | null = null;
let projectLoaderShownAt = 0;
const PROJECT_LOADER_SHOW_DELAY_MS = 180;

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
        elements.progress.ownerSVGElement?.setAttribute("aria-valuenow", String(Math.round(percent)));
        elements.root?.classList.toggle("loader-complete", progress >= 0.999);
    }
}

function setProjectLoaderPhase(phase: "critical" | "background") {
    const root = getProjectLoaderElements().root;
    if (root) root.dataset.phase = phase;
}

function revealProjectLoader() {
    const elements = getProjectLoaderElements();
    if (!elements.root) return;
    if (projectLoaderShowTimer != null) {
        clearTimeout(projectLoaderShowTimer);
        projectLoaderShowTimer = null;
    }
    elements.root.classList.remove("hide");
    elements.root.classList.add("show");
    elements.root.style.display = "flex";
    projectLoaderShownAt = Date.now();
}

function showProjectLoader(view: ProjectLoaderView) {
    const elements = getProjectLoaderElements();
    if (!elements.root) return;
    if (projectLoaderHideTimer != null) {
        clearTimeout(projectLoaderHideTimer);
        projectLoaderHideTimer = null;
    }
    elements.root.classList.remove("hide", "loader-error");
    elements.root.classList.remove("loader-complete");
    setProjectLoaderPhase("critical");
    if (elements.retry) elements.retry.onclick = null;
    updateProjectLoader(view);
    if (elements.root.classList.contains("show") || projectLoaderShowTimer != null) return;
    elements.root.style.display = "none";
    projectLoaderShowTimer = window.setTimeout(revealProjectLoader, PROJECT_LOADER_SHOW_DELAY_MS);
}

function hideProjectLoader(delay = 0) {
    if (projectLoaderHideTimer != null) clearTimeout(projectLoaderHideTimer);
    if (projectLoaderShowTimer != null) {
        clearTimeout(projectLoaderShowTimer);
        projectLoaderShowTimer = null;
        const elements = getProjectLoaderElements();
        if (elements.root) {
            elements.root.style.display = "none";
            elements.root.classList.remove("show", "hide", "loader-complete");
        }
        projectLoaderShownAt = 0;
        return;
    }
    if (projectLoaderShownAt <= 0) return;
    const visibleFor = Math.max(0, Date.now() - projectLoaderShownAt);
    const minimumDelay = Math.max(0, activeLoaderPresentation.criticalMinimumVisibleMs - visibleFor);
    projectLoaderHideTimer = window.setTimeout(() => {
        const elements = getProjectLoaderElements();
        if (!elements.root || elements.root.classList.contains("loader-error")) return;
        elements.root.classList.remove("show");
        elements.root.classList.add("hide");
        window.setTimeout(() => {
            if (!elements.root?.classList.contains("show")) elements.root.style.display = "none";
            projectLoaderShownAt = 0;
        }, activeLoaderPresentation.fadeDurationMs);
        projectLoaderHideTimer = null;
    }, Math.max(0, delay, minimumDelay));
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
