import { FolderApi } from "tweakpane";

import { addConfigDescriptionList, addConfigResetButton } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { createToneMappingConfigDefaults, ToneMappingConfig } from "./ToneMappingConfig";
import { TONE_MAPPING_GUI, TONE_MAPPING_INFO, TONE_MAPPING_MONITORS } from "./ToneMappingGuiMeta";
import { ToneMappingRuntime } from "./ToneMappingPass";

export function addToneMappingGui({
    parent,
    config,
    runtime,
    onChange,
}: {
    parent: FolderApi;
    config: ToneMappingConfig;
    runtime: ToneMappingRuntime;
    onChange: () => void;
}) {
    const folder = parent.addFolder({ title: TONE_MAPPING_GUI.folder, expanded: false });
    const changed = () => onChange();
    // enabled — только через header ⏻ (addConfigEnableToggle в PostEffectsController),
    // без дублирующего checkbox в теле (packages/tp-menu/docs/GUI_META_RULES.ru.md).
    folder.addInput(config, "mode", {
        label: TONE_MAPPING_GUI.labels.mode,
        options: TONE_MAPPING_GUI.modeOptions,
    }).on("change", changed);
    folder.addInput(config, "exposure", {
        label: TONE_MAPPING_GUI.labels.exposure,
        min: 0,
        max: 4,
        step: 0.01,
    }).on("change", changed);

    addConfigDescriptionList({
        folder,
        items: TONE_MAPPING_INFO,
        model: runtime,
        monitors: TONE_MAPPING_MONITORS,
        lazyMonitors: true,
    });
    addConfigResetButton({
        folder,
        target: config,
        getDefaults: createToneMappingConfigDefaults,
        onReset: changed,
    });
    return folder;
}
