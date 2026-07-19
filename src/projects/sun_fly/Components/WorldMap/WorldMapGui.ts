import type { FolderApi } from "tweakpane";

import {
    addConfigDebugToggle,
    addConfigDescriptionList,
    addConfigEnableToggle,
    addConfigResetButton,
    addTweakpaneInlineFolderDrawer,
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

export type WorldMapGuiProjection = "visual_world";

export type BuildWorldMapGuiOptions = {
    /** Existing owner folder: Visual World / Map. */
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
 * Canonical Map owner builder. Map Document topology is mounted into its own
 * inline chunk drawer by addWorldMapGuiFolder(), never into production Chunks.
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
    void projection;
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
        target: config as unknown as Record<string, any>,
        getDefaults: () => getVisualRootDefaults() as unknown as Record<string, any>,
        tooltip: "Reset Map editor",
        onReset: commit,
    });
    addConfigEnableToggle({
        folder,
        getEnabled: () => config.editor.enabled,
        setEnabled: (enabled) => {
            config.editor.enabled = enabled;
            commit();
        },
        tooltip: "Включает Map editor mode; runtime camera/input переключает host",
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

    return {
        folder,
        refresh: () => refreshTweakpaneBindings(folder),
    };
}

export function buildWorldMapDocumentChunkPanel({
    folder,
    config,
    onChange,
}: Pick<BuildWorldMapGuiOptions, "folder" | "config" | "onChange">) {
    const commit = () => {
        applyWorldMapConfigInPlace(config, {});
        onChange(config);
        refreshTweakpaneBindings(folder);
    };
    const addInput = (key: string, params: Record<string, any>) => (
        (folder as any).addInput(config.document as unknown as Record<string, any>, key, params)
            .on("change", commit)
    );
    addConfigSectionBlade({
        folder,
        title: "Map Document / Page Chunks",
        accent: WORLD_MAP_ACCENT,
        info: { items: WORLD_MAP_DOCUMENT_INFO },
        reset: {
            target: config.document as unknown as Record<string, any>,
            getDefaults: () => createWorldMapConfig().document as unknown as Record<string, any>,
            tooltip: "Reset fixed Map document",
            onReset: commit,
        },
    });
    addInput("min_cell_x", { label: "first cell X", min: -1048576, max: 1048576, step: 1 });
    addInput("min_cell_y", { label: "first cell Y", min: -1048576, max: 1048576, step: 1 });
    addInput("min_cell_z", { label: "first cell Z", min: -1048576, max: 1048576, step: 1 });
    addInput("page_cells", { label: "page cells XZ", min: 1, max: 64, step: 1 });
    addInput("page_cells_y", { label: "page cells Y", min: 1, max: 64, step: 1 });
    addInput("pages_x", { label: "pages X", min: 1, max: 32, step: 1 });
    addInput("pages_y", { label: "pages Y", min: 1, max: 32, step: 1 });
    addInput("pages_z", { label: "pages Z", min: 1, max: 32, step: 1 });
    addInput("selected_page_x", { label: "selected X", min: 0, max: 31, step: 1 });
    addInput("selected_page_y", { label: "selected Y", min: 0, max: 31, step: 1 });
    addInput("selected_page_z", { label: "selected Z", min: 0, max: 31, step: 1 });
    return folder;
}

export function addWorldMapGuiFolder({
    parentFolder,
    title = "Map",
    expanded = false,
    ...options
}: AddWorldMapGuiFolderOptions) {
    const folder = parentFolder.addFolder({ title, expanded });
    const root = buildWorldMapGui({ folder, ...options });
    const chunkDrawer = addTweakpaneInlineFolderDrawer({
        folder,
        panelTitle: "Map Document Chunks",
        label: "▦",
        tooltip: "Показать Map Document / Page Chunks",
        buildPanel: (panel) => buildWorldMapDocumentChunkPanel({
            folder: panel,
            config: options.config,
            onChange: options.onChange,
        }),
    });
    return { ...root, chunkDrawer };
}
