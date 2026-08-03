import { FolderApi } from "tweakpane";

import { addConfigDescriptionList, addConfigResetButton } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { createPencilConfigDefaults, PencilConfig } from "./PencilConfig";
import { PENCIL_INFO, PENCIL_MONITORS } from "./PencilGuiMeta";

export function addPencilGui(parent: FolderApi, config: PencilConfig, runtime: Record<string, any>, onChange: () => void) {
    const folder = parent.addFolder({ title: "Pencil", expanded: false });
    folder.addInput(config, "enabled", { label: "enabled" }).on("change", onChange);
    folder.addInput(config, "lineColor", { label: "line color" }).on("change", onChange);
    folder.addInput(config, "lineOpacity", { label: "line opacity", min: 0, max: 1, step: 0.001 }).on("change", onChange);
    folder.addInput(config, "edgeLow", { label: "edge low", min: 0, max: 1, step: 0.001 }).on("change", onChange);
    folder.addInput(config, "edgeHigh", { label: "edge high", min: 0, max: 1, step: 0.001 }).on("change", onChange);
    folder.addInput(config, "diffuseWeight", { label: "diffuse", min: 0, max: 2, step: 0.001 }).on("change", onChange);
    folder.addInput(config, "normalWeight", { label: "normal", min: 0, max: 2, step: 0.001 }).on("change", onChange);
    folder.addInput(config, "noiseStrength", { label: "noise", min: 0, max: 40, step: 0.01 }).on("change", onChange);
    folder.addInput(config, "resolutionScale", { label: "resolution", min: 0.15, max: 1, step: 0.01 }).on("change", onChange);
    addConfigDescriptionList({ folder, items: PENCIL_INFO, model: runtime, monitors: PENCIL_MONITORS, lazyMonitors: true });
    addConfigResetButton({ folder, target: config, getDefaults: createPencilConfigDefaults, onReset: onChange });
    return folder;
}
