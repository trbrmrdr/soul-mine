import { Vector3 } from "three";

import BaseOptions from "../../../../base/BaseOptions";
import { plugins } from "../../../../../libs-extend/plugin-essentials-main/src";

export default class IntroLabOptions extends BaseOptions {
    static name_versiones = "intro lab 0.1";
    static mainKey = "Sun-Flye-IntroLab";
    static projectSettingsFilePath = "src/projects/sun_fly/saves/lab_intro.json";
    static _inited = false;

    static base: any = {
        hasOrthographicCamera: false,
        secondViewScale: 0.25,
        cameraPersp: {
            position: new Vector3(0, 1.1, 7.2),
            rotation: new Vector3(),
            target: new Vector3(0, 0.2, 0),
            targetOrbit: new Vector3(0, 0.2, 0),
        },
        cameraOrto: {
            zoom: 5,
            position: new Vector3(0, 0, 5),
            rotation: new Vector3(),
        },
        speed: 2,
        debugDraw: {
            line_w: 1,
            vec_scale: 1,
            circle_s: 1,
        },
        objectColor: "#93deea",
        backColor: "#000000",
        dPos: new Vector3(),
        dRot: new Vector3(),
        opacity: 0,
        helperBox: false,
        scaleResolution: 0.5,
    };

    static init(): IntroLabOptions {
        if (this._inited) return this;
        this._inited = true;
        super.init(false, () => {
            this.clearCache(true);
        });
        this.gui.registerPlugin({ plugins });
        return this;
    }
}

export { IntroLabOptions as options };
