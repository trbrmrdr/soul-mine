import { Vector3 } from "three";

import BaseOptions from "../../../../base/BaseOptions";
import { plugins } from "../../../../../libs-extend/plugin-essentials-main/src";

export default class SkyLayersLabOptions extends BaseOptions {
    static name_versiones = "cloud field sky lab 0.2";
    static mainKey = "Sun-Flye-SkyLayersLab";
    static projectDefaultsLoader = () => require('./../../saves/lab_sky.json');
    static _inited = false;

    static base: any = {
        hasOrthographicCamera: false,
        secondViewScale: 0.25,
        cameraPersp: {
            position: new Vector3(0, 22, 42),
            rotation: new Vector3(),
            target: new Vector3(0, 14, 0),
            targetOrbit: new Vector3(0, 14, 0),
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
        backColor: "#081525",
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

    static init(): SkyLayersLabOptions {
        if (this._inited) return this;
        this._inited = true;
        super.init(false, () => {
            this.clearCache(true);
            this.seedBundledProjectDefaults();
        });
        this.gui.registerPlugin({ plugins });
        return this;
    }
}

export { SkyLayersLabOptions as options };
