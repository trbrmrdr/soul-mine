import { FolderApi } from "tweakpane";

import { addConfigDescriptionList, addConfigResetButton } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { createStreakConfigDefaults, StreakConfig } from "./StreakConfig";
import { STREAK_BUDGET_INFO, STREAK_GUI, STREAK_INFO, STREAK_MONITORS } from "./StreakGuiMeta";
import { StreakRuntime } from "./StreakPass";

export function addStreakGui({
    parent,
    config,
    runtime,
    onChange,
}: {
    parent: FolderApi;
    config: StreakConfig;
    runtime: StreakRuntime;
    onChange: () => void;
}) {
    const folder = parent.addFolder({ title: STREAK_GUI.folder, expanded: false });
    const changed = () => onChange();
    folder.addInput(config, "enabled", { label: STREAK_GUI.labels.enabled }).on("change", changed);
    folder.addInput(config, "threshold", {
        label: STREAK_GUI.labels.threshold,
        min: 0,
        max: 5,
        step: 0.001,
    }).on("change", changed);
    folder.addInput(config, "stretch", {
        label: STREAK_GUI.labels.stretch,
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", changed);
    folder.addInput(config, "intensity", {
        label: STREAK_GUI.labels.intensity,
        min: 0,
        max: 2,
        step: 0.001,
    }).on("change", changed);
    folder.addInput(config, "tint", { label: STREAK_GUI.labels.tint }).on("change", changed);

    const budgetFolder = folder.addFolder({ title: "Render budget", expanded: false });
    budgetFolder.addInput(config.budget, "resolutionScale", {
        label: STREAK_GUI.labels.resolutionScale,
        options: { "25%": 0.25, "50%": 0.5, "75%": 0.75, "100%": 1 },
    }).on("change", changed);
    budgetFolder.addInput(config.budget, "maxLevels", {
        label: STREAK_GUI.labels.maxLevels,
        min: 3,
        max: 16,
        step: 1,
    }).on("change", changed);
    addConfigDescriptionList({
        folder: budgetFolder,
        items: STREAK_BUDGET_INFO,
        model: runtime,
        monitors: STREAK_MONITORS,
        lazyMonitors: true,
    });
    addConfigResetButton({
        folder: budgetFolder,
        target: config.budget,
        getDefaults: () => createStreakConfigDefaults().budget,
        onReset: changed,
    });

    addConfigDescriptionList({
        folder,
        items: STREAK_INFO,
        model: runtime,
        monitors: STREAK_MONITORS,
        lazyMonitors: true,
    });
    addConfigResetButton({
        folder,
        target: config,
        getDefaults: createStreakConfigDefaults,
        onReset: changed,
    });
    return folder;
}
