import BaseOptions from "../../../../base/BaseOptions";
import { plugins } from "../../../../../libs-extend/plugin-essentials-main/src";
import { createCornFlightBaseOptions } from "../../CornFlightOptions";
import {
    FLIGHT_CORRIDOR_LAB_SAVE_DIRECTORY,
    loadFlightCorridorLabProjectSaveCatalog,
} from "./saves/ProjectSaveCatalog";

export class FlightCorridorLabOptions extends BaseOptions {
    static name_versiones = "flight corridor lab 0.3";
    static display_name_versiones = "Полёт туда · Corridor Lab";
    static mainKey = "CornCorridor-Lab";
    static projectSaveCatalogLoader = loadFlightCorridorLabProjectSaveCatalog;
    static projectSaveDirectoryPath = FLIGHT_CORRIDOR_LAB_SAVE_DIRECTORY;
    static _inited = false;
    static base: any = createCornFlightBaseOptions();

    static init(): FlightCorridorLabOptions {
        if (this._inited) return this;
        this._inited = true;
        super.init(false, () => this.clearCache(true));
        this.gui.registerPlugin({ plugins });
        return this;
    }
}
