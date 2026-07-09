import { Vector3 } from "three";

import BaseOptions from "../../../../base/BaseOptions";
import { plugins } from "../../../../../libs-extend/plugin-essentials-main/src";
import { HERO_LAB_VISUAL_CONFIG_KEY } from "./HeroLabVisualProfiles";

export default class HeroLabOptions extends BaseOptions {
    static name_versiones = "hero lab 0.1";
    static display_name_versiones = "Hero Lab";
    static mainKey = "Sun-Flye-HeroLab";
    static _inited = false;
    static preferCharacterSeedForNewKeys = true;
    static readonly isolatedCharacterScopedStorageKeys = new Set<string>([
        "hero_confModel",
        HERO_LAB_VISUAL_CONFIG_KEY,
        "hero_lab_whale_material_details_config",
        "hero_lab_jellyfish_material_details_config",
    ]);
    static readonly characterScopedStorageKeys = new Set<string>([
        ...Array.from(BaseOptions.characterScopedStorageKeys),
        HERO_LAB_VISUAL_CONFIG_KEY,
        "hero_lab_whale_material_details_config",
        "hero_lab_jellyfish_material_details_config",
    ]);

    static base: any = {
        hasOrthographicCamera: false,
        secondViewScale: 0.25,
        renderQuality: {
            pixelRatioMode: "auto",
            pixelRatio: 1,
            maxPixelRatio: 2,
        },
        cameraPersp: {
            position: new Vector3(0.8, 1.0, 3.2),
            rotation: new Vector3(),
            target: new Vector3(0, 0.45, 0),
            targetOrbit: new Vector3(0, 0.45, 0),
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
        backColor: "#10151f",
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
        scaleResolution: 0.75,
    };

    static init(): HeroLabOptions {
        if (this._inited) return this;
        this._inited = true;
        super.init(false, () => {
            this.clearCache(true);
        });
        this.gui.registerPlugin({ plugins });
        return this;
    }
}

export { HeroLabOptions as options };
