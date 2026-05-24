import "./../styles/style.scss";

import * as THREE from 'three';
import { BaseApp } from "./base/BaseApp";
import S from "./helper/S_Cookies";
import { createElementFromHTML, extractUppercaseLetters, openLink } from "./helper/WebFunc";
// import Work from "./projects/work/Work";
import SunFlyApp from "./projects/sun_fly/Sun-FlayApp";

// // import LetaizApp_2 from "./projects/letaiz_2/LetaizApp_2";
// import RSpaceApp from "./projects/room_space/Application";
// import Models from "./projects/Models/Models";
// import Work from "./projects/work/Work";
// import WorkParticles from "./projects/work_particle/WorkParticles";

import WorkAtr from "./projects/workAtr/WorkAtr";
// import GalleryApp from "./projects/gallery/GalleyApp";
// import MountainsApp from "./projects/mountains/MountainsApp";
import LetaizApp from "./projects/letaiz/LetaizApp";
// import Octopus from "./projects/octopus/Octopus";
// import ShadowFluid from "./projects/shadow_fluid/ShadowFluid";

//@ts-ignore
window.THREE = THREE;

window['apps'] = {};
//@ts-ignore
// window['apps']['ShadowFluid'] = ShadowFluid;

window['apps']['WorkAtr'] = WorkAtr;
// window['apps']['RSpace'] = RSpaceApp;
// window['apps']['Models'] = Models;
// window['apps']['WorkParticles'] = WorkParticles;

// window['apps']['GalleryApp'] = GalleryApp;
// window['apps']['Mountains'] = MountainsApp;
window['apps']['Letaiz'] = LetaizApp;
// // window['apps']['Letaiz'] = LetaizApp_2;


// window['apps']['Octopus'] = Octopus;
window['apps']['Sun-Flye'] = SunFlyApp;

const div_root_proj = document.querySelector(".projects") as HTMLElement;
const div_root_btns = document.querySelector(".buttons-proj") as HTMLElement;
const appKeys = Object.keys(window['apps']);

const TRANSITION_HIDE_MS = 420;
let transitionCanvas: HTMLCanvasElement | null = null;
let transitionHideTm: number | null = null;
let switchingProject = false;
let switchToken = 0;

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

    overlay.classList.add('fade-out');
    transitionHideTm = window.setTimeout(() => {
        const ctx = overlay.getContext('2d');
        ctx?.clearRect(0, 0, overlay.width, overlay.height);
        overlay.classList.remove('show');
        overlay.classList.remove('fade-out');
        transitionHideTm = null;
    }, TRANSITION_HIDE_MS);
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

const START_PROJECT_NAME = "Letaiz";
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
var name_ruun_proj = urlProjectName || S.Get("name_ruun_proj", appKeys[0] || START_PROJECT_NAME);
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
            this.start();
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

    start() {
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

        showCanvasTransition(curr?.canvas || null);
        visibleLoader(true);

        try {
            curr?.stop();
            this.projHtmlEl.style.display = "";

            const click_div = this.canvas.parentElement?.parentElement || this.canvas.parentElement || this.canvas;
            this.application = new window['apps'][this.name](click_div, this.canvas, (isFinish, process, canvas) => {
                if (localSwitchToken !== switchToken) return;

                hasLoaderSignal = true;

                if (canvas && canvas !== this.canvas && canvas instanceof HTMLCanvasElement && this.canvas?.parentElement) {
                    canvas.classList.add("canvas");
                    this.canvas.parentElement.appendChild(canvas);
                    this.canvas.parentElement.removeChild(this.canvas);
                    this.canvas = canvas;
                }

                const hasProcess = isFinish !== true;
                visibleLoader(hasProcess);

                if (isFinish === true) {
                    finished = true;
                    this.proc = false;
                    switchingProject = false;
                    hideCanvasTransition();
                }
            });

            applyAppTheme(this.application);
            name_ruun_proj = S.Set("name_ruun_proj", this.name);
            this.div_btn?.classList.add("sel");
            curr = this;

            window.setTimeout(() => {
                if (localSwitchToken !== switchToken || curr !== this) return;

                if (this.proc && !hasLoaderSignal) {
                    this.proc = false;
                    switchingProject = false;
                    visibleLoader(false);
                    hideCanvasTransition();
                    return;
                }

                if (finished) {
                    this.proc = false;
                    switchingProject = false;
                }
            }, 120);
        } catch (ex) {
            visibleLoader(false, ex);
            hideCanvasTransition();
            console.log(ex);
            curr = null;
            switchingProject = false;
            this.proc = false;
            name_ruun_proj = S.Set("name_ruun_proj", this.name);
            setTimeout(() => { location.reload(); }, 500);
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

export function visibleLoader(visible = true, error_text = null) {
    const div_loader = document.getElementById("loader") as HTMLElement;

    const desc_err = document.getElementById("desc_err") as HTMLElement;
    desc_err.style.display = 'none';
    if (error_text) {
        //@ts-ignore
        desc_err.children[0].innerText = error_text;
        desc_err.style.display = 'block';
    }

    if (visible) {
        if (div_loader.classList.contains("hide")) {
            div_loader.classList.remove("hide");
        }
        if (!div_loader.classList.contains("show")) {
            div_loader.style.display = 'block';
            div_loader.classList.add("show");
        }

    } else {
        if (div_loader.classList.contains("show")) {
            div_loader.classList.remove("show");
        }
        if (!div_loader.classList.contains("hide")) {
            div_loader.classList.add("hide");
            setTimeout(() => { div_loader.style.display = 'none'; }, 800);
        }
    }
    div_loader.style.animationDuration = "800ms";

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
        if (!window['apps'][projName]) {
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
            if (window['apps'][name].singleInit) {
                openLink('assets/' + name.toLowerCase());
            }
        };

        div.onclick = () => {
            if (tm_single != null) {
                clearTimeout(tm_single);
            }
            tm_single = window.setTimeout(() => {
                tm_single = null;
                project.find(proj => proj.name == name)?.start();
            }, 220);
        };
    });
};
