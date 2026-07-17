import BaseOptions from "../../../../base/BaseOptions";
import { plugins } from "../../../../../libs-extend/plugin-essentials-main/src";
import { createCornFlightBaseOptions } from "../../CornFlightOptions";
import {
    loadWorldFlowMovementLabProjectSaveCatalog,
    WORLD_FLOW_MOVEMENT_LAB_SAVE_DIRECTORY,
} from "./saves/ProjectSaveCatalog";

function createWorldFlowMovementBaseOptions() {
    const base = createCornFlightBaseOptions();
    base.backColor = "#07101f";
    base.speed = 260;
    base.cameraPersp.position.set(0, 180, 520);
    base.cameraPersp.target.set(0, 0, 0);
    base.cameraPersp.targetOrbit.set(0, 0, 0);
    base.developmentCamera = {
        enabled: false,
        followActor: true,
        captureInput: true,
        speed: 260,
        boost: 5,
        focusOnEnable: true,
        verticalAxis: "actorUp",
    };
    base.debugDraw.axes_size = 500;
    return base;
}

/** Независимый storage/runtime новой безграфической лаборатории движения. */
export class WorldFlowMovementLabOptions extends BaseOptions {
    static name_versiones = "world flow movement lab 0.1";
    static display_name_versiones = "Полёт туда · World Flow Movement Lab";
    static mainKey = "WorldFlow-Movement-Lab";
    static projectSaveCatalogLoader = loadWorldFlowMovementLabProjectSaveCatalog;
    static projectSaveDirectoryPath = WORLD_FLOW_MOVEMENT_LAB_SAVE_DIRECTORY;
    static _inited = false;
    static base: any = createWorldFlowMovementBaseOptions();

    static init(): WorldFlowMovementLabOptions {
        if (this._inited) return this;
        this._inited = true;
        super.init(false, () => this.clearCache(true));
        this.gui.registerPlugin({ plugins });
        return this;
    }
}

