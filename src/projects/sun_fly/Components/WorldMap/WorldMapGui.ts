import type { FolderApi } from "tweakpane";

import {
    addConfigDebugToggle,
    addConfigDescriptionList,
    addConfigEnableToggle,
    addConfigResetButton,
    refreshTweakpaneBindings,
} from "../../../../base/tweakpane/TweakpaneTools";
import { addConfigSectionBlade } from "../../../../base/tweakpane/TweakpaneSectionTools";
import {
    applyWorldMapConfigInPlace,
    createWorldMapConfig,
    type WorldMapConfig,
} from "./WorldMapConfig";
import {
    createWorldMapRuntimeLegend,
    WORLD_MAP_ACCENT,
    WORLD_MAP_DISPLAY_INFO,
    WORLD_MAP_DOCUMENT_INFO,
    WORLD_MAP_EDITOR_INFO,
    WORLD_MAP_INFO,
    WORLD_MAP_MONITORS,
    WORLD_MAP_RUNTIME_INFO,
    WORLD_MAP_SURFACE_INFO,
} from "./WorldMapGuiMeta";

export type WorldMapGuiProjection = "visual_world" | "chunks";

export type BuildWorldMapGuiOptions = {
    /** Existing owner folder: Visual World / Map or Chunks / Map. */
    folder: FolderApi;
    /** The exact runtime/save config; a projection is never a mirror config. */
    config: WorldMapConfig;
    monitors?: Record<string, any>;
    projection: WorldMapGuiProjection;
    onChange: (config: WorldMapConfig) => void;
};

export type AddWorldMapGuiFolderOptions = Omit<BuildWorldMapGuiOptions, "folder"> & {
    parentFolder: FolderApi;
    title?: string;
    expanded?: boolean;
};

const SURFACE_DEFAULT_KEYS = [
    "show_surface",
    "surface_resolution",
    "surface_opacity",
    "height_exaggeration",
] as const;

const DISPLAY_DEFAULT_KEYS = [
    "show_grid",
    "show_origin",
    "show_hero",
    "show_disabled_layers",
    "refresh_interval_s",
] as const;

const RUNTIME_OVERLAY_DEFAULT_KEYS = [
    "selected_layer",
    "show_zones",
    "show_records",
    "record_limit",
] as const;

const VISUAL_ROOT_DEFAULT_KEYS = [
    "selected_layer",
    "show_zones",
    "show_records",
    "record_limit",
    ...SURFACE_DEFAULT_KEYS,
    ...DISPLAY_DEFAULT_KEYS,
] as const;

function pickDefaults(keys: readonly (keyof WorldMapConfig)[]) {
    const defaults = createWorldMapConfig();
    const result: Record<string, any> = {};
    keys.forEach(key => { result[key] = defaults[key]; });
    return result;
}

function getVisualRootDefaults() {
    const defaults = createWorldMapConfig();
    return {
        ...pickDefaults(VISUAL_ROOT_DEFAULT_KEYS),
        editor: defaults.editor,
        runtime_overlay: defaults.runtime_overlay,
    };
}

/**
 * Canonical component builder. It can be mounted twice against the same config:
 * Visual World owns editor/presentation controls, Chunks / Map owns only document
 * topology and live chunk overlays.
 */
export function buildWorldMapGui({
    folder,
    config,
    monitors,
    projection,
    onChange,
}: BuildWorldMapGuiOptions) {
    const commit = () => {
        applyWorldMapConfigInPlace(config, {});
        onChange(config);
        refreshTweakpaneBindings(folder);
    };
    const isVisual = projection === "visual_world";
    const addInput = (
        model: Record<string, any>,
        key: string,
        params: Record<string, any> = {},
    ) => (folder as any).addInput(model, key, params).on("change", commit);

    addConfigDescriptionList({
        folder,
        expanded: false,
        items: WORLD_MAP_INFO,
        model: monitors,
        monitors: monitors ? WORLD_MAP_MONITORS : undefined,
    });
    addConfigResetButton({
        folder,
        target: (isVisual ? config : config.document) as unknown as Record<string, any>,
        getDefaults: () => (isVisual ? getVisualRootDefaults() : createWorldMapConfig().document) as unknown as Record<string, any>,
        tooltip: isVisual ? "Reset World Map editor" : "Reset World Map document",
        onReset: commit,
    });
    addConfigEnableToggle({
        folder,
        getEnabled: () => isVisual ? config.editor.enabled : config.enabled,
        setEnabled: (enabled) => {
            if (isVisual) config.editor.enabled = enabled;
            else config.enabled = enabled;
            commit();
        },
        tooltip: isVisual
            ? "Включает World Map editor mode; runtime camera/input переключает host"
            : "Включает read-only Map projection",
    });
    addConfigDebugToggle({
        folder,
        model: config.runtime_overlay as unknown as Record<string, any>,
        key: "enabled",
        title: "D",
        tooltip: "Runtime Near / Mid / Far overlay",
        legend: createWorldMapRuntimeLegend(config, commit),
        onChange: commit,
    });

    if (isVisual) {
        addConfigSectionBlade({
            folder,
            title: "Editor mode",
            accent: WORLD_MAP_ACCENT,
            info: { items: WORLD_MAP_EDITOR_INFO },
            reset: {
                target: config.editor as unknown as Record<string, any>,
                getDefaults: () => createWorldMapConfig().editor as unknown as Record<string, any>,
                tooltip: "Reset editor mode and ownership",
                onReset: commit,
            },
        });
        addInput(config.editor as unknown as Record<string, any>, "simulation", {
            label: "simulation",
            options: { Paused: "paused", Live: "live" },
        });
        addInput(config.editor as unknown as Record<string, any>, "view", {
            label: "view",
            options: { Schematic: "schematic", Mixed: "mixed", Production: "production" },
        });
        addInput(config.editor as unknown as Record<string, any>, "view_camera", {
            label: "view camera",
            options: { Development: "development", Hero: "hero" },
        });
        addInput(config.editor as unknown as Record<string, any>, "input_owner", {
            label: "input owner",
            options: { Inspect: "inspect", Hero: "hero", None: "none" },
        });
    }

    if (!isVisual) {
        addConfigSectionBlade({
            folder,
            title: "Document volume",
            accent: WORLD_MAP_ACCENT,
            info: { items: WORLD_MAP_DOCUMENT_INFO },
            reset: {
                target: config.document as unknown as Record<string, any>,
                getDefaults: () => createWorldMapConfig().document as unknown as Record<string, any>,
                tooltip: "Reset fixed World Map document",
                onReset: commit,
            },
        });
        addInput(config.document as unknown as Record<string, any>, "min_cell_x", { label: "first cell X", min: -1048576, max: 1048576, step: 1 });
        addInput(config.document as unknown as Record<string, any>, "min_cell_y", { label: "first cell Y", min: -1048576, max: 1048576, step: 1 });
        addInput(config.document as unknown as Record<string, any>, "min_cell_z", { label: "first cell Z", min: -1048576, max: 1048576, step: 1 });
        addInput(config.document as unknown as Record<string, any>, "page_cells", { label: "page cells XZ", min: 1, max: 64, step: 1 });
        addInput(config.document as unknown as Record<string, any>, "page_cells_y", { label: "page cells Y", min: 1, max: 64, step: 1 });
        addInput(config.document as unknown as Record<string, any>, "pages_x", { label: "pages X", min: 1, max: 32, step: 1 });
        addInput(config.document as unknown as Record<string, any>, "pages_y", { label: "pages Y", min: 1, max: 32, step: 1 });
        addInput(config.document as unknown as Record<string, any>, "pages_z", { label: "pages Z", min: 1, max: 32, step: 1 });
        addInput(config.document as unknown as Record<string, any>, "selected_page_x", { label: "selected X", min: 0, max: 31, step: 1 });
        addInput(config.document as unknown as Record<string, any>, "selected_page_y", { label: "selected Y", min: 0, max: 31, step: 1 });
        addInput(config.document as unknown as Record<string, any>, "selected_page_z", { label: "selected Z", min: 0, max: 31, step: 1 });
    }

    addConfigSectionBlade({
        folder,
        title: "Runtime chunk overlay",
        accent: WORLD_MAP_ACCENT,
        info: { items: WORLD_MAP_RUNTIME_INFO },
        reset: {
            target: config as unknown as Record<string, any>,
            getDefaults: () => {
                const defaults = createWorldMapConfig();
                return {
                    ...pickDefaults(RUNTIME_OVERLAY_DEFAULT_KEYS),
                    runtime_overlay: defaults.runtime_overlay,
                } as unknown as Record<string, any>;
            },
            tooltip: "Reset runtime overlay channels",
            onReset: commit,
        },
    });
    addInput(config as unknown as Record<string, any>, "selected_layer", {
        label: "owner",
        options: {
            All: "all",
            MorphMesh: "morph_mesh",
            Grass: "grass",
            Trees: "world_visual_lab_trees",
        },
    });
    addInput(config as unknown as Record<string, any>, "show_zones", { label: "zone outlines" });
    addInput(config as unknown as Record<string, any>, "show_records", { label: "record proxies" });
    addInput(config.runtime_overlay as unknown as Record<string, any>, "near", { label: "Near" });
    addInput(config.runtime_overlay as unknown as Record<string, any>, "mid", { label: "Mid" });
    addInput(config.runtime_overlay as unknown as Record<string, any>, "far", { label: "Far" });
    addInput(config.runtime_overlay as unknown as Record<string, any>, "preload", { label: "Preload" });
    addInput(config as unknown as Record<string, any>, "record_limit", { label: "proxy limit", min: 0, max: 8192, step: 32 });

    if (isVisual) {
        addConfigSectionBlade({
            folder,
            title: "Morph surface projection",
            accent: WORLD_MAP_ACCENT,
            info: { items: WORLD_MAP_SURFACE_INFO },
            reset: {
                target: config as unknown as Record<string, any>,
                getDefaults: () => pickDefaults(SURFACE_DEFAULT_KEYS),
                tooltip: "Reset Morph surface projection",
                onReset: commit,
            },
        });
        addInput(config as unknown as Record<string, any>, "show_surface", { label: "surface proxy" });
        addInput(config as unknown as Record<string, any>, "surface_resolution", { label: "resolution", min: 3, max: 65, step: 2 });
        addInput(config as unknown as Record<string, any>, "surface_opacity", { label: "opacity", min: 0, max: 1, step: 0.01 });
        addInput(config as unknown as Record<string, any>, "height_exaggeration", { label: "height scale", min: 0, max: 8, step: 0.05 });

        addConfigSectionBlade({
            folder,
            title: "Map display",
            accent: WORLD_MAP_ACCENT,
            info: { items: WORLD_MAP_DISPLAY_INFO },
            reset: {
                target: config as unknown as Record<string, any>,
                getDefaults: () => pickDefaults(DISPLAY_DEFAULT_KEYS),
                tooltip: "Reset Map display",
                onReset: commit,
            },
        });
        addInput(config as unknown as Record<string, any>, "show_grid", { label: "document grid" });
        addInput(config as unknown as Record<string, any>, "show_origin", { label: "world origin" });
        addInput(config as unknown as Record<string, any>, "show_hero", { label: "Hero proxy" });
        addInput(config as unknown as Record<string, any>, "show_disabled_layers", { label: "disabled layers" });
        addInput(config as unknown as Record<string, any>, "refresh_interval_s", { label: "refresh, sec", min: 0.05, max: 2, step: 0.05 });
    }

    return {
        folder,
        refresh: () => refreshTweakpaneBindings(folder),
    };
}

export function addWorldMapGuiFolder({
    parentFolder,
    title = "Map",
    expanded = false,
    ...options
}: AddWorldMapGuiFolderOptions) {
    const folder = parentFolder.addFolder({ title, expanded });
    return buildWorldMapGui({ folder, ...options });
}
