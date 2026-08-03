import { FolderApi } from "tweakpane";

import { addConfigDescriptionList, addConfigResetButton } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { BloomConfig, createBloomConfigDefaults } from "./BloomConfig";
import { BLOOM_INFO, BLOOM_MONITORS } from "./BloomGuiMeta";

export type BloomRuntime = { resolution: string };

export function addBloomGui(parent: FolderApi, config: BloomConfig, runtime: BloomRuntime, onChange: () => void) {
    const folder = parent.addFolder({ title: "Bloom", expanded: false });
    folder.addInput(config, "enabled", { label: "enabled" }).on("change", onChange);
    folder.addInput(config, "strength", { min: 0, max: 4, step: 0.001 }).on("change", onChange);
    folder.addInput(config, "radius", { min: 0, max: 2, step: 0.001 }).on("change", onChange);
    folder.addInput(config, "threshold", { min: 0, max: 5, step: 0.001 }).on("change", onChange);
    folder.addInput(config, "resolutionScale", {
        label: "resolution",
        min: 0.15,
        max: 1,
        step: 0.01,
    }).on("change", onChange);
    addConfigDescriptionList({
        folder,
        items: BLOOM_INFO,
        model: runtime,
        monitors: BLOOM_MONITORS,
        lazyMonitors: true,
    });
    addConfigResetButton({ folder, target: config, getDefaults: createBloomConfigDefaults, onReset: onChange });
    return folder;
}
