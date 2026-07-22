import { Vector3 } from "three";

import BaseOptions from "../../../../base/BaseOptions";
import { plugins } from "../../../../../libs-extend/plugin-essentials-main/src";
import {
    loadSkyLayersLabProjectSaveCatalog,
    SKY_LAYERS_LAB_SAVE_DIRECTORY,
} from "./saves/ProjectSaveCatalog";
import { migrateSunFlyLocalStorageNamespace } from "../../RuntimeConfig/SunFlyStorageKeys";

const CONFIG_KEY = "sky_layers_lab_config";
const VIEW_STATE_KEY = "sky_layers_lab_view_state";
const CAMERA_MIGRATION_KEY = "sky_layers_lab_base_camera_migrated";

function copyVector(target: Vector3, source: any, fallback: Vector3) {
    const x = Number(source?.x);
    const y = Number(source?.y);
    const z = Number(source?.z);
    target.set(
        Number.isFinite(x) ? x : fallback.x,
        Number.isFinite(y) ? y : fallback.y,
        Number.isFinite(z) ? z : fallback.z,
    );
}

export default class SkyLayersLabOptions extends BaseOptions {
    static name_versiones = "cloud field sky lab 0.5";
    static display_name_versiones = "Cloud Field · Sky Layers Lab";
    static mainKey = "Sun-Flye-SkyLayersLab";
    static projectSaveCatalogLoader = loadSkyLayersLabProjectSaveCatalog;
    static projectSaveDirectoryPath = SKY_LAYERS_LAB_SAVE_DIRECTORY;
    static _inited = false;

    static base: any = {
        hasOrthographicCamera: false,
        secondViewScale: 0.25,
        renderQuality: {
            pixelRatioMode: "auto",
            pixelRatio: 1,
            maxPixelRatio: 2,
        },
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
        speed: 18,
        developmentCamera: {
            enabled: true,
            followActor: false,
            captureInput: true,
            speed: 18,
            boost: 3,
            focusOnEnable: false,
            verticalAxis: "world",
        },
        debugDraw: {
            show_axes: true,
            show_grid: true,
            axes_size: 120,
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
        scaleResolution: 0.5,
    };

    static init(): typeof SkyLayersLabOptions {
        if (this._inited) return this;
        this._inited = true;
        migrateSunFlyLocalStorageNamespace(this.mainKey);
        this.characterConfigId = null;
        super.init(false, () => {
            this.clearCache(true);
        });
        this.gui.registerPlugin({ plugins });

        if (Number(this.Get(CAMERA_MIGRATION_KEY, 0)) < 1) {
            const legacyConfig = this.Get(CONFIG_KEY, null) as any;
            const legacyFlight = legacyConfig?.flight;
            const developmentCamera = this.base.developmentCamera;
            developmentCamera.enabled = legacyFlight?.enabled !== false;
            developmentCamera.followActor = false;
            developmentCamera.captureInput = true;
            developmentCamera.speed = Math.max(0.1, Number(legacyFlight?.speed) || 18);
            developmentCamera.boost = Math.max(1, Number(legacyFlight?.boost) || 3);
            developmentCamera.focusOnEnable = false;
            developmentCamera.verticalAxis = "world";
            this.base.speed = developmentCamera.speed;

            const legacyView = this.Get(VIEW_STATE_KEY, null) as any;
            copyVector(this.base.cameraPersp.position, legacyView?.cameraPosition, new Vector3(0, 22, 42));
            copyVector(this.base.cameraPersp.target, legacyView?.controlsTarget, new Vector3(0, 14, 0));
            copyVector(this.base.cameraPersp.targetOrbit, legacyView?.controlsTarget, new Vector3(0, 14, 0));

            const legacyScene = legacyConfig?.scene;
            this.base.debugDraw.show_axes = legacyScene?.showAxes !== false;
            this.base.debugDraw.show_grid = legacyScene?.showGrid !== false;
            this.base.debugDraw.axes_size = Math.max(1, Number(legacyScene?.gridSize) || 120);
            this.Set("base", this.base);
            this.Set(CAMERA_MIGRATION_KEY, 1);
        }

        this.setDebugMode(true, true);
        this.gui.expanded = true;
        return this;
    }
}

export { SkyLayersLabOptions as options };
