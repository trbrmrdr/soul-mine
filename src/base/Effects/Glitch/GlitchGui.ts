import { FolderApi } from "tweakpane";

import { addConfigDescriptionList, addConfigResetButton } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { createGlitchConfigDefaults, GlitchConfig } from "./GlitchConfig";
import { GLITCH_GUI, GLITCH_INFO, GLITCH_MONITORS } from "./GlitchGuiMeta";
import { GlitchRuntime } from "./GlitchPass";

export function addGlitchGui({
    parent,
    config,
    runtime,
    onChange,
}: {
    parent: FolderApi;
    config: GlitchConfig;
    runtime: GlitchRuntime;
    onChange: () => void;
}) {
    const folder = parent.addFolder({ title: GLITCH_GUI.folder, expanded: false });
    const changed = () => onChange();
    folder.addInput(config, "enabled", { label: GLITCH_GUI.labels.enabled }).on("change", changed);
    folder.addInput(config, "block", { label: GLITCH_GUI.labels.block, min: 0, max: 1, step: 0.001 }).on("change", changed);
    folder.addInput(config, "drift", { label: GLITCH_GUI.labels.drift, min: 0, max: 1, step: 0.001 }).on("change", changed);
    folder.addInput(config, "jitter", { label: GLITCH_GUI.labels.jitter, min: 0, max: 1, step: 0.001 }).on("change", changed);
    folder.addInput(config, "jump", { label: GLITCH_GUI.labels.jump, min: 0, max: 1, step: 0.001 }).on("change", changed);
    folder.addInput(config, "shake", { label: GLITCH_GUI.labels.shake, min: 0, max: 1, step: 0.001 }).on("change", changed);

    addConfigDescriptionList({
        folder,
        items: GLITCH_INFO,
        model: runtime,
        monitors: GLITCH_MONITORS,
        lazyMonitors: true,
    });
    addConfigResetButton({
        folder,
        target: config,
        getDefaults: createGlitchConfigDefaults,
        onReset: changed,
    });
    return folder;
}
