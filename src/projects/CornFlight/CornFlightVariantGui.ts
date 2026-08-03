import { addConfigDescriptionList } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { PROJECT_VARIANT_INFO } from "./CornFlightGuiMeta";
import {
    normalizeCornFlightVariant,
    saveCornFlightProjectConfig,
    type CornFlightProjectConfig,
    type CornFlightProjectStorage,
    type CornFlightVariant,
    type CornFlightVariantChangeHandler,
} from "./CornFlightVariant";

type CornFlightVariantGuiParams = {
    folder: any;
    storage: CornFlightProjectStorage;
    config: CornFlightProjectConfig;
    activeVariant: CornFlightVariant;
    onVariantChange: CornFlightVariantChangeHandler | null;
};

export function addCornFlightVariantControl({
    folder,
    storage,
    config,
    activeVariant,
    onVariantChange,
}: CornFlightVariantGuiParams) {
    const projectVariant = folder.addFolder({ title: "Project Variant · RELAUNCH", expanded: true });
    addConfigDescriptionList({ folder: projectVariant, items: PROJECT_VARIANT_INFO });
    projectVariant.addInput(config, "variant", {
        label: "scene variant",
        options: {
            "Classic · как было": "classic",
            "Planetary · планеты": "planetary",
        },
    }).on("change", (event) => {
        const nextVariant = normalizeCornFlightVariant(event.value);
        config.variant = nextVariant;
        saveCornFlightProjectConfig(storage, config);
        if (nextVariant !== activeVariant) void onVariantChange?.(nextVariant);
    });
    return projectVariant;
}
