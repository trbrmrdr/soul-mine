import { Vector3 } from "three";
import BaseOptions from "../../base/BaseOptions";
import { plugins } from "../../../libs-extend/plugin-essentials-main/src";
import {
    CORN_FLIGHT_SAVE_DIRECTORY,
    loadCornFlightProjectSaveCatalog,
} from "./saves/ProjectSaveCatalog";
import {
    CORN_FLIGHT_LAB_SAVE_DIRECTORY,
    loadCornFlightLabProjectSaveCatalog,
} from "./Labs/CornFlightLab/saves/ProjectSaveCatalog";

export const createCornFlightBaseOptions = () => ({
    hasOrthographicCamera: false,
    secondViewScale: 0.25,
    scaleResolution: 1,
    renderQuality: {
        pixelRatioMode: "auto",
        pixelRatio: 1,
        maxPixelRatio: 2,
    },
    renderLifecycle: {
        pauseWhenHidden: true,
        pauseWhenBlurred: true,
    },
    cameraPersp: {
        position: new Vector3(0, 100, 200),
        rotation: new Vector3(),
        target: new Vector3(0, 100, 0),
        targetOrbit: new Vector3(0, 100, 0),
    },
    cameraOrto: {
        zoom: 4,
        position: new Vector3(0, 0, 100),
        rotation: new Vector3(),
    },
    speed: 0,
    developmentCamera: {
        enabled: false,
        followActor: true,
        captureInput: true,
        speed: 10,
        boost: 4,
        focusOnEnable: true,
        verticalAxis: "actorUp",
    },
    debugDraw: {
        line_w: 1,
        vec_scale: 1,
        circle_s: 1,
        show_axes: false,
        axes_size: 250,
    },
    objectColor: "#f25346",
    backColor: "#f7d9aa",
    helperBox: false,
});

export default class CornFlightOptions extends BaseOptions {
    static name_versiones = "flight there 0.1";
    static display_name_versiones = "Полёт туда";
    static mainKey = "Corn-Flight";
    static projectSaveCatalogLoader = loadCornFlightProjectSaveCatalog;
    static projectSaveDirectoryPath = CORN_FLIGHT_SAVE_DIRECTORY;
    static _inited = false;
    static base: any = createCornFlightBaseOptions();

    static init(): CornFlightOptions {
        if (this._inited) return this;
        this._inited = true;
        super.init(false, () => this.clearCache(true));
        this.gui.registerPlugin({ plugins });
        return this;
    }
}

export class CornFlightLabOptions extends BaseOptions {
    static name_versiones = CornFlightOptions.name_versiones;
    static display_name_versiones = "Полёт туда · Lab";
    // Lab storage must not be a child prefix of the production namespace.
    static mainKey = "CornFlight-Lab";
    static projectSaveCatalogLoader = loadCornFlightLabProjectSaveCatalog;
    static projectSaveDirectoryPath = CORN_FLIGHT_LAB_SAVE_DIRECTORY;
    static projectStorageNamespaces = ["Corn-Flight-Lab"];
    static _inited = false;
    static base: any = createCornFlightBaseOptions();

    static init(): CornFlightLabOptions {
        if (this._inited) return this;
        this.migrateLegacyLabStorage();
        this._inited = true;
        super.init(false, () => this.clearCache(true));
        this.gui.registerPlugin({ plugins });
        return this;
    }

    private static migrateLegacyLabStorage() {
        if (typeof localStorage === "undefined") return;
        const legacyPrefix = "Corn-Flight-Lab-";
        const targetPrefix = `${this.mainKey}-`;
        const keys: string[] = [];
        for (let index = 0; index < localStorage.length; index += 1) {
            const key = localStorage.key(index);
            if (key?.startsWith(legacyPrefix)) keys.push(key);
        }
        keys.forEach((legacyKey) => {
            const targetKey = `${targetPrefix}${legacyKey.slice(legacyPrefix.length)}`;
            const value = localStorage.getItem(legacyKey);
            if (localStorage.getItem(targetKey) == null && value != null) {
                localStorage.setItem(targetKey, value);
            }
            if (localStorage.getItem(targetKey) != null) {
                localStorage.removeItem(legacyKey);
            }
        });
    }
}
