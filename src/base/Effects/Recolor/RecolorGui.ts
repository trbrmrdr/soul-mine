import { FolderApi } from "tweakpane";

import { addConfigSectionBlade } from "@soulmine/tp-menu/tweakpane/TweakpaneSectionTools";
import { addConfigDescriptionList, addConfigResetButton } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { createRecolorConfigDefaults, RecolorConfig } from "./RecolorConfig";
import {
    RECOLOR_DITHER_INFO,
    RECOLOR_EDGE_INFO,
    RECOLOR_GRADIENT_INFO,
    RECOLOR_GUI,
    RECOLOR_INFO,
    RECOLOR_MONITORS,
} from "./RecolorGuiMeta";
import { RecolorRuntime } from "./RecolorPass";

export function addRecolorGui({
    parent,
    config,
    runtime,
    onChange,
}: {
    parent: FolderApi;
    config: RecolorConfig;
    runtime: RecolorRuntime;
    onChange: () => void;
}) {
    const folder = parent.addFolder({ title: RECOLOR_GUI.folder, expanded: false });
    const changed = () => onChange();

    folder.addInput(config, "enabled", { label: RECOLOR_GUI.labels.enabled }).on("change", changed);

    addConfigSectionBlade({
        folder,
        title: "Fill",
        accent: RECOLOR_GUI.accent,
        info: {
            items: [RECOLOR_INFO[1]],
        },
        reset: {
            target: config.fill,
            getDefaults: () => createRecolorConfigDefaults().fill,
            onReset: changed,
        },
    });
    folder.addInput(config.fill, "opacity", {
        label: RECOLOR_GUI.labels.fillOpacity,
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", changed);

    const gradientFolder = folder.addFolder({ title: "Gradient", expanded: false });
    gradientFolder.addInput(config.gradient, "mode", {
        label: RECOLOR_GUI.labels.gradientMode,
        options: { Blend: "blend", Fixed: "fixed" },
    }).on("change", changed);
    gradientFolder.addInput(config.gradient, "count", {
        label: RECOLOR_GUI.labels.gradientCount,
        options: { "4 keys (1/3/5/8)": 4, "8 keys": 8 },
    }).on("change", changed);
    config.gradient.keys.forEach((key, index) => {
        gradientFolder.addInput(key, "color", { label: `key ${index + 1} color` }).on("change", changed);
        gradientFolder.addInput(key, "position", {
            label: `key ${index + 1} position`,
            min: 0,
            max: 1,
            step: 0.001,
        }).on("change", changed);
    });
    addConfigDescriptionList({ folder: gradientFolder, items: RECOLOR_GRADIENT_INFO });
    addConfigResetButton({
        folder: gradientFolder,
        target: config.gradient,
        getDefaults: () => createRecolorConfigDefaults().gradient,
        onReset: changed,
    });

    const edgeFolder = folder.addFolder({ title: "Edges", expanded: false });
    edgeFolder.addInput(config.edge, "source", {
        label: RECOLOR_GUI.labels.edgeSource,
        options: { Color: "color", Depth: "depth", Normal: "normal" },
    }).on("change", changed);
    edgeFolder.addInput(config.edge, "color", { label: RECOLOR_GUI.labels.edgeColor }).on("change", changed);
    edgeFolder.addInput(config.edge, "opacity", {
        label: RECOLOR_GUI.labels.edgeOpacity,
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", changed);
    edgeFolder.addInput(config.edge, "threshold", {
        label: RECOLOR_GUI.labels.edgeThreshold,
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", changed);
    edgeFolder.addInput(config.edge, "contrast", {
        label: RECOLOR_GUI.labels.edgeContrast,
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", changed);
    addConfigDescriptionList({
        folder: edgeFolder,
        items: RECOLOR_EDGE_INFO,
        model: runtime,
        monitors: RECOLOR_MONITORS,
        lazyMonitors: true,
    });
    addConfigResetButton({
        folder: edgeFolder,
        target: config.edge,
        getDefaults: () => createRecolorConfigDefaults().edge,
        onReset: changed,
    });

    addConfigSectionBlade({
        folder,
        title: "Dither",
        accent: RECOLOR_GUI.accent,
        info: { items: RECOLOR_DITHER_INFO },
        reset: {
            target: config.dither,
            getDefaults: () => createRecolorConfigDefaults().dither,
            onReset: changed,
        },
    });
    folder.addInput(config.dither, "type", {
        label: RECOLOR_GUI.labels.ditherType,
        options: { "Bayer 2×2": "2x2", "Bayer 3×3": "3x3", "Bayer 4×4": "4x4", "Bayer 8×8": "8x8" },
    }).on("change", changed);
    folder.addInput(config.dither, "strength", {
        label: RECOLOR_GUI.labels.ditherStrength,
        min: 0,
        max: 0.5,
        step: 0.001,
    }).on("change", changed);

    addConfigDescriptionList({
        folder,
        items: [RECOLOR_INFO[0]],
        model: runtime,
        monitors: RECOLOR_MONITORS,
        lazyMonitors: true,
    });
    addConfigResetButton({
        folder,
        target: config,
        getDefaults: createRecolorConfigDefaults,
        onReset: changed,
    });
    return folder;
}
