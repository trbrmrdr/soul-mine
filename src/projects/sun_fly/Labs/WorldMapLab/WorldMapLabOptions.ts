import { Vector3 } from "three";

import BaseOptions from "../../../../base/BaseOptions";
import { plugins } from "../../../../../libs-extend/plugin-essentials-main/src";
import {
    loadWorldMapLabProjectSaveCatalog,
    WORLD_MAP_LAB_SAVE_DIRECTORY,
} from "./saves/ProjectSaveCatalog";

/**
 * Webpack лаборатории заменяет `sun_fly/options` этим классом для всего entry.
 * Поэтому production owners и App получают один namespace/Pane, а не копию
 * config или второй options lifecycle.
 */
export default class WorldMapLabOptions extends BaseOptions {
    static name_versiones = "world map lab 0.1";
    static display_name_versiones = "World Map Lab";
    static mainKey = "Sun-Flye-WorldMapLab";
    static projectSaveCatalogLoader = loadWorldMapLabProjectSaveCatalog;
    static projectSaveDirectoryPath = WORLD_MAP_LAB_SAVE_DIRECTORY;
    static _inited = false;
    static preferCharacterSeedForNewKeys = true;

    static base: any = {
        hasOrthographicCamera: false,
        secondViewScale: 0.25,
        renderQuality: {
            pixelRatioMode: "auto",
            pixelRatio: 1,
            maxPixelRatio: 2,
        },
        assetPreload: {
            enabled: false,
            mobile: false,
            characters: true,
            creatures: false,
            trees: false,
        },
        cameraPersp: {
            position: new Vector3(180, 130, 180),
            rotation: new Vector3(),
            target: new Vector3(0, 0, 0),
            targetOrbit: new Vector3(0, 0, 0),
        },
        cameraOrto: {
            zoom: 5,
            position: new Vector3(0, 0, 5),
            rotation: new Vector3(),
        },
        speed: 28,
        developmentCamera: {
            enabled: true,
            followActor: false,
            captureInput: true,
            speed: 28,
            boost: 3,
            focusOnEnable: false,
            verticalAxis: "world",
        },
        debugDraw: {
            show_axes: true,
            show_grid: true,
            show_axis_lines: true,
            axes_size: 120,
            line_w: 1,
            vec_scale: 1,
            circle_s: 1,
        },
        objectColor: "#93deea",
        backColor: "#07111d",
        dPos: new Vector3(),
        dRot: new Vector3(),
        opacity: 0,
        helperBox: false,
        scaleResolution: 0.75,
    };

    static init(): typeof WorldMapLabOptions {
        if (this._inited) return this;
        this._inited = true;
        this.characterConfigId = null;
        super.init(false, () => this.clearCache(true));
        this.gui.registerPlugin({ plugins });
        this.setDebugMode(true, true);
        this.gui.expanded = true;
        return this;
    }
}

export { WorldMapLabOptions as options };
