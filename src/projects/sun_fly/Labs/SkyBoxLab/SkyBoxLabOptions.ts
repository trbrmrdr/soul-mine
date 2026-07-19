import { Vector3 } from "three";

import BaseOptions from "../../../../base/BaseOptions";
import { plugins } from "../../../../../libs-extend/plugin-essentials-main/src";
import {
    loadSkyBoxLabProjectSaveCatalog,
    SKY_BOX_LAB_SAVE_DIRECTORY,
} from "./saves/ProjectSaveCatalog";

const VIEW_STATE_KEY = "sky_box_lab_view_state";
const CAMERA_MIGRATION_KEY = "sky_box_lab_base_camera_migration";

const copyVector = (target: Vector3, source: any, fallback: Vector3) => {
    const x = Number(source?.x);
    const y = Number(source?.y);
    const z = Number(source?.z);
    target.set(
        Number.isFinite(x) ? x : fallback.x,
        Number.isFinite(y) ? y : fallback.y,
        Number.isFinite(z) ? z : fallback.z,
    );
};

export default class SkyBoxLabOptions extends BaseOptions {
    static name_versiones = "skybox lab 0.1";
    static mainKey = "Sun-Flye-SkyBoxLab";
    static projectSaveCatalogLoader = loadSkyBoxLabProjectSaveCatalog;
    static projectSaveDirectoryPath = SKY_BOX_LAB_SAVE_DIRECTORY;
    static _inited = false;

    static base: any = {
        hasOrthographicCamera: false,
        secondViewScale: 0.25,
        cameraPersp: {
            position: new Vector3(0.8, 2.2, 5.8),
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
        developmentCamera: {
            enabled: true,
            followActor: true,
            captureInput: false,
            speed: 2,
            boost: 3,
            focusOnEnable: false,
            verticalAxis: "world",
        },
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
        scaleResolution: 0.5,
    };

    static init(): SkyBoxLabOptions {
        if (this._inited) return this;
        this._inited = true;
        this.characterConfigId = null;
        super.init(false, () => {
            this.clearCache(true);
        });
        this.gui.registerPlugin({ plugins });

        if (Number(this.Get(CAMERA_MIGRATION_KEY, 0)) < 1) {
            const legacyView = this.Get(VIEW_STATE_KEY, null) as any;
            const developmentCamera = this.base.developmentCamera;
            developmentCamera.enabled = true;
            developmentCamera.followActor = true;
            developmentCamera.captureInput = false;
            developmentCamera.speed = Math.max(0.05, Number(developmentCamera.speed) || 2);
            developmentCamera.boost = Math.max(1, Number(developmentCamera.boost) || 3);
            developmentCamera.focusOnEnable = false;
            developmentCamera.verticalAxis = "world";
            this.base.speed = developmentCamera.speed;

            copyVector(
                this.base.cameraPersp.position,
                legacyView?.cameraPosition,
                new Vector3(0.8, 2.2, 5.8),
            );
            copyVector(
                this.base.cameraPersp.target,
                legacyView?.controlsTarget,
                new Vector3(0, 0.35, 0),
            );
            copyVector(
                this.base.cameraPersp.targetOrbit,
                legacyView?.controlsTarget,
                new Vector3(0, 0.35, 0),
            );
            this.Set("base", this.base);
            this.Set(CAMERA_MIGRATION_KEY, 1);
        }

        this.setDebugMode(true, true);
        this.gui.expanded = true;
        return this;
    }
}

export { SkyBoxLabOptions as options };
