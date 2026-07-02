import { Vector3 } from "three";

import BaseOptions from "../../../../base/BaseOptions";
import { plugins } from "../../../../../libs-extend/plugin-essentials-main/src";

export default class SkyBoxLabOptions extends BaseOptions {
    static name_versiones = "skybox lab 0.1";
    static mainKey = "Sun-Flye-SkyBoxLab";
    static _inited = false;

    static base: any = {
        hasOrthographicCamera: false,
        secondViewScale: 0.25,
        cameraPersp: {
            position: new Vector3(0, 0, 5.8),
            rotation: new Vector3(),
            target: new Vector3(0, 0.35, 0),
            targetOrbit: new Vector3(0, 0.35, 0),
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
        backColor: "#02040b",
        dPos: new Vector3(),
        dRot: new Vector3(),
        opacity: 0,
        helperBox: false,
        bloomEffect: {
            enable: false,
            strength: 0,
            radius: 0,
            threshold: 0,
        },
        enablePencill: false,
        acvaEffect: {
            enable: false,
            acvaEffectSampl: 1,
        },
        mainEffect: false,
        scaleResolution: 0.5,
    };

    static init(): SkyBoxLabOptions {
        if (this._inited) return this;
        this._inited = true;
        super.init(false, () => {
            this.clearCache(true);
        });
        this.gui.registerPlugin({ plugins });
        return this;
    }
}

export { SkyBoxLabOptions as options };
