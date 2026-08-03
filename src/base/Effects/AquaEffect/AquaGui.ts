import { FolderApi } from "tweakpane";

import { addConfigDescriptionList, addConfigResetButton } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { AquaConfig, createAquaConfigDefaults } from "./AquaConfig";
import { AQUA_INFO, AQUA_MONITORS } from "./AquaGuiMeta";

export function addAquaGui(parent: FolderApi, config: AquaConfig, runtime: Record<string, any>, onChange: () => void) {
    const folder = parent.addFolder({ title: "Aqua", expanded: false });
    folder.addInput(config, "enabled", { label: "enabled" }).on("change", onChange);
    folder.addInput(config, "sampleCount", { label: "samples", min: 1, max: 30, step: 1 }).on("change", onChange);
    folder.addInput(config, "resolutionScale", { label: "resolution", min: 0.15, max: 1, step: 0.01 }).on("change", onChange);
    folder.addInput(config, "pigment", { label: "pigment", min: 0, max: 2.5, step: 0.01 }).on("change", onChange);
    folder.addInput(config, "contrast", { label: "contrast", min: 0.5, max: 2, step: 0.01 }).on("change", onChange);
    folder.addInput(config, "edgeStrength", { label: "edges", min: 0, max: 2.5, step: 0.01 }).on("change", onChange);
    folder.addInput(config, "paperStrength", { label: "paper grain", min: 0, max: 1, step: 0.01 }).on("change", onChange);
    addConfigDescriptionList({ folder, items: AQUA_INFO, model: runtime, monitors: AQUA_MONITORS, lazyMonitors: true });
    addConfigResetButton({ folder, target: config, getDefaults: createAquaConfigDefaults, onReset: onChange });
    return folder;
}
