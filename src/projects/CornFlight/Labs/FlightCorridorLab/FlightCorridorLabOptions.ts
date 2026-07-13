import BaseOptions from "../../../../base/BaseOptions";
import { plugins } from "../../../../../libs-extend/plugin-essentials-main/src";
import { createCornFlightBaseOptions } from "../../CornFlightOptions";

export class FlightCorridorLabOptions extends BaseOptions {
    static name_versiones = "flight corridor lab 0.3";
    static display_name_versiones = "Полёт туда · Corridor Lab";
    static mainKey = "CornCorridor-Lab";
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
