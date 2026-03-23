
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
// import LetaizApp from "./projects/letaiz/LetaizApp";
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
// window['apps']['Letaiz'] = LetaizApp;
// // window['apps']['Letaiz'] = LetaizApp_2;


// window['apps']['Octopus'] = Octopus;
window['apps']['Sun-Flye'] = SunFlyApp;

const div_root_proj = document.querySelector(".projects")
const div_root_btns = document.querySelector(".buttons-proj")

// S.clear();

var name_ruun_proj = S.Get("name_ruun_proj", "Letaiz")
if (name_ruun_proj == "ShadowFluid") {
    name_ruun_proj = "Letaiz";
}
// name_ruun_proj = "Work";

// (div_root_btns as HTMLElement).style.display = "none";
class BtnProj {
    name = ""
    hasStart = false
    application: BaseApp
    canvas: HTMLElement
    projHtmlEl: HTMLElement
    constructor(projHtmlEl: HTMLElement) {
        this.projHtmlEl = projHtmlEl;
        this.name = projHtmlEl.dataset['name']
        // this.hasStart =  projHtmlEl.dataset['start'] == 'true'
        this.hasStart = this.name == name_ruun_proj;
        this.canvas = projHtmlEl.querySelectorAll("canvas")[0] as HTMLElement
        // console.log(this.name, name_ruun_proj, projHtmlEl, this.canvas)
        // if (!this.canvas) {
        //     debugger
        // }
        if (this.hasStart) {
            this.start()
        } else {
            projHtmlEl.style.display = "none";
        }
    }
    stop() {
        this.projHtmlEl.style.display = "none";
        this.application?.dispose();
        this.div_btn?.classList.remove("sel")

    }
    div_btn: HTMLElement
    proc = false;
    start() {
        if (this.proc) return;
        this.proc = true
        this.div_btn = document.querySelector(`.buttons-proj [data-name="${this.name}"]`)

        // console.log(this.div_btn)

        // debugger
        if (this.name == "ShadowFluid") {
            window.location.href = '/shadow_fluid/';
            return;
        }
        const _tcurr = this;
        setTimeout(() => {
            try {
                curr?.stop();
                // visibleLoader(true)
                this.projHtmlEl.style.display = "";

                // var click_div = div_root_proj
                var click_div = this.canvas.parentElement?.parentElement || this.canvas.parentElement || this.canvas

                // this.canvas
                // debugger
                // console.log(this.name,this.canvas,click_div)
                this.application = new window['apps'][this.name](click_div, this.canvas, (isFinish, process, canvas) => {
                    if (canvas && this.canvas != canvas) {
                        canvas.classList.add("canvas")
                        this.canvas.parentElement.appendChild(canvas)
                        this.canvas.parentElement.removeChild(this.canvas)
                        this.canvas = canvas;
                    }
                    const hasProcess = isFinish !== true
                    visibleLoader(hasProcess)
                });

                document.body.style.backgroundColor = this.application.backColor


                //@ts-ignore
                document.body.style.scrollbarColor = this.application.scrollColor;
                //@ts-ignore
                document.body.style.scrollbarFaceColor = this.application.scrollColor;
                //@ts-ignore
                document.body.style.scrollbarArrowColor = this.application.scrollColor
                //@ts-ignore;
                document.body.style.scrollbarTrackColor = this.application.scrollColor;
                //@ts-ignore
                document.body.style.scrollbarShadowColor = this.application.scrollColor;
                //@ts-ignore
                document.body.style.scrollbarHighlightColor = this.application.scrollColor
                //@ts-ignoreor;
                document.body.style.scrollbar3dlightColor = this.application.scrollColor;
                //@ts-ignore
                document.body.style.scrollbarDarkshadowColor = this.application.scrollColor;
                name_ruun_proj = S.Set("name_ruun_proj", this.name);

                this.div_btn?.classList.add("sel")
                this.proc = false
                curr = _tcurr;
            } catch (ex) {
                visibleLoader(false, ex)
                console.log(ex)
                debugger
                curr = null;
                name_ruun_proj = S.Set("name_ruun_proj", this.name);
                setTimeout(() => { location.reload() }, 500)
            }
        }, 500)


    }
}
var project: BtnProj[] = [];
var curr: BtnProj = null

var first_name = null
var finded_name = false
if (location.pathname == "/") {
    try {
        //INIT BTN APPS
        Object.keys(window['apps']).forEach(key => {
            if (!first_name) first_name = key;
            finded_name = finded_name || key == name_ruun_proj;
            var button_div = createElementFromHTML(`<div class="_btn" data-name="${key}">
            <div class="title-sm">${extractUppercaseLetters(key)}</div>
            <div class="title">${key}</div>
            <div class="stroke"></div>
            <div class="blur"></div>
        </div>`);
            div_root_btns.appendChild(button_div)
        })
        if (!finded_name) {
            name_ruun_proj = S.Set("name_ruun_proj", first_name)
        }
    } catch (ex) { console.log(ex) }
}

export function visibleLoader(visible = true, error_text = null) {
    const div_loader = document.getElementById("loader") as HTMLElement;

    const desc_err = document.getElementById("desc_err") as HTMLElement;
    desc_err.style.display = 'none'
    if (error_text) {
        //@ts-ignore
        desc_err.children[0].innerText = error_text;
        desc_err.style.display = 'block'
    }

    if (visible) {
        if (div_loader.classList.contains("hide")) {
            div_loader.classList.remove("hide")
        }
        if (div_loader.classList.contains("show")) { } else {
            div_loader.style.display = 'block'
            div_loader.classList.add("show")
        }

    } else {
        if (div_loader.classList.contains("show")) {
            div_loader.classList.remove("show")
        }
        if (div_loader.classList.contains("hide")) {
        } else {
            div_loader.classList.add("hide")
            if (!visible) setTimeout(() => { div_loader.style.display = 'none' }, 800)
        }
    }
    div_loader.style.animationDuration = "800ms"

}
//INIT Loader View

//@ts-ignore
window.initApp = (name = null) => {
    // debugger
    if (name) {
        //@ts-ignore
        window['apps'][name].singleInit()
        return;
    }
    document.querySelectorAll(".projects > div").forEach((projHtmlEl: HTMLElement) => {
        // console.log(projHtmlEl)
        project.push(new BtnProj(projHtmlEl))
        // attr-name="Letaiz" attr-start="true"
        // if (start)
        // window.application = new Application();
    })

    document.querySelectorAll(".buttons-proj > div").forEach((div: HTMLElement) => {
        const name = div.dataset['name']
        var tm_single = null
        div.ondblclick = () => {
            if (window['apps'][name].singleInit) {
                openLink('assets/' + name.toLowerCase())
                // clearTimeout(tm_single);
            }
        }
        div.onclick = () => {
            clearTimeout(tm_single);
            tm_single = setTimeout(() => {
                console.log('-single cl ', name)
                project.filter(proj => proj.name == name)[0]?.start()
            }, 1000)
        }
    })
}

//@ts-ignore
// window.initApp();

// import { initializeApp } from "firebase/app";
// import { getAnalytics } from "firebase/analytics";
// const firebaseConfig = {
//   apiKey: "AIzaSyB9B-SabOBbhLxxOc04koWQXdPw9mJas-I",
//   authDomain: "mountains-sun.firebaseapp.com",
//   projectId: "mountains-sun",
//   storageBucket: "mountains-sun.appspot.com",
//   messagingSenderId: "496573136324",
//   appId: "1:496573136324:web:2cd6b62fa5a3ae47a23891",
//   measurementId: "G-JXE63P2TPR"
// };
// const app = initializeApp(firebaseConfig);


// // Initialize Analytics and get a reference to the service
// const analytics = getAnalytics(app);
