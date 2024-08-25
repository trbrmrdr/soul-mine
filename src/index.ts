
import "./../styles/style.scss";


import * as THREE from 'three';
import { BaseApp } from "./base/BaseApp";
import MountainsApp from "./projects/mountains/MountainsApp";
import LetaizApp from "./projects/letaiz/LetaizApp";
import LetaizApp_2 from "./projects/letaiz_2/LetaizApp_2";
import RSpaceApp from "./projects/room_space/Application";
import S from "./helper/S_Cookies";
import SunFlyApp from "./projects/sun_fly/Sun-FlayApp";
import Octopus from "./projects/octopus/Octopus";
import { openLink } from "./helper/WebFunc";
import Work from "./projects/work/Work";
require("./projects/_shadow_fluid/script.js")
//@ts-ignore
window.THREE = THREE;


window['Mountains'] = MountainsApp;
window['Letaiz'] = LetaizApp;
// window['Letaiz'] = LetaizApp_2;
window['RSpace'] = RSpaceApp;
window['Sun-Flye'] = SunFlyApp;
window['Octopus'] = Octopus;
window['Work'] = Work;


const div_root_proj = document.querySelector(".projects")
const div_root_btns = document.querySelector(".buttons-proj")

// S.clear();

var name_ruun_proj = S.Get("name_ruun_proj", "Octopus")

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
        this.canvas = projHtmlEl.querySelectorAll(".canvas")[0] as HTMLElement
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
    start() {
        this.div_btn = document.querySelector(`.buttons-proj [data-name="${this.name}"]`)

        // console.log(this.div_btn)
        try {
            curr?.stop();
            this.projHtmlEl.style.display = "";
            this.application = new window[this.name](div_root_proj, this.canvas);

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

            curr = this

        } catch (ex) {
            console.log(ex)
            curr = null;
        }
    }
}
var project: BtnProj[] = [];
var curr: BtnProj = null

//@ts-ignore
window.initApp = (name = null) => {
    if (name) {
        //@ts-ignore
        window[name].singleInit()
        return;
    }
    document.querySelectorAll(".projects > div").forEach((projHtmlEl: HTMLElement) => {
        project.push(new BtnProj(projHtmlEl))
        // attr-name="Letaiz" attr-start="true"
        // if (start)
        // window.application = new Application();
    })

    document.querySelectorAll(".buttons-proj > div").forEach((div: HTMLElement) => {
        const name = div.dataset['name']
        var tm_single = null
        div.ondblclick = () => {
            if (window[name].singleInit) {
                openLink('assets/' + name.toLowerCase())
                // clearTimeout(tm_single);
            }
        }
        div.onclick = () => {
            clearTimeout(tm_single);
            tm_single = setTimeout(() => {
                console.log('-single cl')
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
