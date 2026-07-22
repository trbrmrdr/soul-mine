import { FolderApi } from "tweakpane";

import { addConfigDescriptionList, addConfigResetButton } from "../../tweakpane/TweakpaneTools";
import { createSmaaConfigDefaults, SmaaConfig } from "./SmaaConfig";
import { SMAA_GUI, SMAA_INFO, SMAA_MONITORS } from "./SmaaGuiMeta";
import { SmaaRuntime } from "./SmaaPass";

export function addSmaaGui({
    parent,
    config,
    runtime,
    onChange,
}: {
    parent: FolderApi;
    config: SmaaConfig;
    runtime: SmaaRuntime;
    onChange: () => void;
}) {
    const folder = parent.addFolder({ title: SMAA_GUI.folder, expanded: false });
    const changed = () => onChange();
    // SMAA включается только header-кнопкой ⏻ (addConfigEnableToggle в PostEffectsController);
    // у эффекта нет настраиваемых параметров, поэтому тело содержит только ⓘ и ↺
    // (TWEAKPANE_INFO_RULES §6.1.4).

    addConfigDescriptionList({
        folder,
        items: SMAA_INFO,
        model: runtime,
        monitors: SMAA_MONITORS,
        lazyMonitors: true,
    });
    addConfigResetButton({
        folder,
        target: config,
        getDefaults: createSmaaConfigDefaults,
        onReset: changed,
    });
    return folder;
}
