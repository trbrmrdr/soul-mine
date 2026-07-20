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
    createWorldRecipeConfig,
    type WorldRecipeConfig,
} from "./WorldRecipe";
import { options } from "../../options";
import type { DevelopmentCameraConfig } from "../../../../base/camera/DevelopmentCameraController";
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
    WORLD_RECIPE_INFO,
} from "./WorldMapGuiMeta";

export type BuildWorldMapGuiOptions = {
    /** Existing owner folder: Visual World / Map. */
    folder: FolderApi;
    /** Exact runtime/save config shared by root controls and the local drawer. */
    config: WorldMapConfig;
    monitors?: Record<string, any>;
    onChange: (config: WorldMapConfig) => void;
    /**
     * Owner-опции фильтра слоёв из `WorldMapRuntime.getLayerOwnerOptions()`.
     * Ручной список owners запрещён; fallback остаётся только как compat.
     */
    layerOptions?: Record<string, string>;
};

export type AddWorldMapGuiFolderOptions = Omit<BuildWorldMapGuiOptions, "folder"> & {
    parentFolder: FolderApi;
    title?: string;
    expanded?: boolean;
    index?: number;
};

export type PlaceWorldMapGuiFolderOptions = {
    parentFolder: FolderApi;
    folder: FolderApi;
    afterFolder: FolderApi;
    followingFolders?: ReadonlyArray<FolderApi | null | undefined>;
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
    "page_ring_enabled",
    "page_ring",
] as const;

const VISUAL_ROOT_DEFAULT_KEYS = [
    "selected_layer",
    "show_zones",
    "show_records",
    "record_limit",
    ...SURFACE_DEFAULT_KEYS,
    ...DISPLAY_DEFAULT_KEYS,
] as const;

const DOCUMENT_MONITOR_KEYS = new Set([
    "meters_per_unit",
    "base_cell_size",
    "document_pages",
    "document_cells",
    "selected_page",
    "document_size_x",
    "document_size_y",
    "document_size_z",
]);

const WORLD_MAP_DOCUMENT_MONITORS = WORLD_MAP_MONITORS.filter((monitor) => (
    DOCUMENT_MONITOR_KEYS.has(monitor.key)
));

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
    onChange,
    layerOptions,
}: BuildWorldMapGuiOptions) {
    const commit = () => {
        applyWorldMapConfigInPlace(config, {});
        onChange(config);
        refreshTweakpaneBindings(folder);
    };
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

    // Travel-контролы Development Camera для больших карт. Временно живут здесь:
    // канонический дом — Base → Development Camera, но в SunFly она скрыта
    // external-owner контрактом (Sun-FlayApp.usesExternalDevelopmentCameraControl).
    // Убрать при переезде SunFly на общий CameraCoordinator (фаза 3a).
    // options.base типизирован SunFly-литералом без developmentCamera;
    // поле гарантирует нормализация BaseOptions.
    const developmentCameraTravel = (options.base as Record<string, any>)
        .developmentCamera as DevelopmentCameraConfig;
    const saveDevelopmentCameraTravel = () => {
        options.base.speed = developmentCameraTravel.speed;
        options.saveBase();
    };
    (folder as any).addInput(developmentCameraTravel, "speed", {
        label: "view speed",
        min: 0.01,
        max: 5000,
        step: 0.01,
    }).on("change", saveDevelopmentCameraTravel);
    (folder as any).addInput(developmentCameraTravel, "boost", {
        label: "shift boost",
        min: 1,
        max: 20,
        step: 0.1,
    }).on("change", saveDevelopmentCameraTravel);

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
    const resolvedLayerOptions: Record<string, string> = layerOptions
        ? { ...layerOptions }
        : {
            All: "all",
            MorphMesh: "morph_mesh",
            Grass: "grass",
            Trees: "world_visual_lab_trees",
        };
    // Сохранённый фильтр незарегистрированного owner-а остаётся выбираемым,
    // чтобы options-контрол не переписал save молча.
    if (!Object.values(resolvedLayerOptions).includes(config.selected_layer)) {
        resolvedLayerOptions[`Saved: ${config.selected_layer}`] = config.selected_layer;
    }
    addInput(config as unknown as Record<string, any>, "selected_layer", {
        label: "owner",
        options: resolvedLayerOptions,
    });
    addInput(config as unknown as Record<string, any>, "show_zones", { label: "zone outlines" });
    addInput(config as unknown as Record<string, any>, "show_records", { label: "record proxies" });
    addInput(config.runtime_overlay as unknown as Record<string, any>, "near", { label: "Near" });
    addInput(config.runtime_overlay as unknown as Record<string, any>, "mid", { label: "Mid" });
    addInput(config.runtime_overlay as unknown as Record<string, any>, "far", { label: "Far" });
    addInput(config.runtime_overlay as unknown as Record<string, any>, "preload", { label: "Preload" });
    addInput(config as unknown as Record<string, any>, "record_limit", { label: "proxy limit", min: 0, max: 8192, step: 32 });
    addInput(config as unknown as Record<string, any>, "page_ring_enabled", { label: "page ring (кольцо страниц)" });
    addInput(config as unknown as Record<string, any>, "page_ring", { label: "ring, pages", min: 0, max: 3, step: 1 });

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
    monitors,
    onChange,
}: Pick<BuildWorldMapGuiOptions, "folder" | "config" | "monitors" | "onChange">) {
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
        info: {
            items: WORLD_MAP_DOCUMENT_INFO,
            model: monitors,
            monitors: monitors ? WORLD_MAP_DOCUMENT_MONITORS : undefined,
        },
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

export type AddWorldRecipeFolderOptions = {
    parentFolder: FolderApi;
    recipe: WorldRecipeConfig;
    status: { last_action: string };
    onCommit: () => void;
    onCapture: () => void;
    onApply: () => void;
};

/** Папка рецепта мира внутри Map: поля документа + Capture/Apply (W2.4). */
export function addWorldRecipeFolder({
    parentFolder,
    recipe,
    status,
    onCommit,
    onCapture,
    onApply,
}: AddWorldRecipeFolderOptions) {
    const folder = parentFolder.addFolder({ title: "Recipe (Рецепт мира)", expanded: false });
    addConfigDescriptionList({ folder, expanded: false, items: WORLD_RECIPE_INFO });
    addConfigResetButton({
        folder,
        target: recipe as unknown as Record<string, any>,
        getDefaults: () => createWorldRecipeConfig() as unknown as Record<string, any>,
        onReset: onCommit,
        tooltip: "Reset world recipe",
    });
    const commit = () => {
        onCommit();
        refreshTweakpaneBindings(folder);
    };
    const add = (
        model: Record<string, any>,
        key: string,
        params: Record<string, any> = {},
    ) => (folder as any).addInput(model, key, params).on("change", commit);
    add(recipe as unknown as Record<string, any>, "name", { label: "name" });
    add(recipe.seeds, "terrain", { label: "terrain seed", min: 0, max: 999999, step: 1 });
    add(recipe.seeds, "grass_density", { label: "grass seed", min: 0, max: 9999, step: 1 });
    add(recipe.seeds, "tree_density", { label: "tree seed", min: 0, max: 999999, step: 1 });
    add(recipe.seeds, "island", { label: "island seed", min: -2147483648, max: 2147483647, step: 1 });
    add(recipe.island, "density", { label: "island density", min: 0, max: 1, step: 0.01 });
    add(recipe.island, "spacing_cells", { label: "island spacing", min: 1, max: 12, step: 1 });
    add(recipe.island, "island_type", {
        label: "island type",
        options: { Balanced: "balanced", Plateau: "plateau", Spire: "spire" },
    });
    add(recipe.hero_start, "x", { label: "hero x", step: 0.5 });
    add(recipe.hero_start, "y", { label: "hero y", step: 0.5 });
    add(recipe.hero_start, "z", { label: "hero z", step: 0.5 });
    add(recipe.hero_start, "yaw_deg", { label: "hero yaw°", min: -180, max: 180, step: 1 });
    (folder as any).addButton({ title: "Capture from world" }).on("click", () => {
        onCapture();
        refreshTweakpaneBindings(folder);
    });
    (folder as any).addButton({ title: "Apply to world" }).on("click", onApply);
    (folder as any).addMonitor(status, "last_action", { label: "last action" });
    return folder;
}

export function addWorldMapGuiFolder({
    parentFolder,
    title = "Map",
    expanded = false,
    index,
    ...options
}: AddWorldMapGuiFolderOptions) {
    const folder = parentFolder.addFolder({ title, expanded, index });
    const root = buildWorldMapGui({ folder, ...options });
    const chunkDrawer = addTweakpaneInlineFolderDrawer({
        folder,
        panelTitle: "Map Document Chunks",
        label: "▦",
        tooltip: "Показать Map Document / Page Chunks",
        buildPanel: (panel) => buildWorldMapDocumentChunkPanel({
            folder: panel,
            config: options.config,
            monitors: options.monitors,
            onChange: options.onChange,
        }),
    });
    return { ...root, chunkDrawer };
}

/**
 * Закрепляет канонический префикс Visual World после завершения сборки GUI.
 * Переставляет уже созданные FolderApi только через публичный rack API.
 * Tweakpane сам синхронизирует DOM с порядком `children`.
 */
export function placeWorldMapGuiFolder({
    parentFolder,
    folder,
    afterFolder,
    followingFolders = [],
}: PlaceWorldMapGuiFolderOptions) {
    const orderedFolders = [folder, ...followingFolders].filter(
        (candidate, index, items): candidate is FolderApi => (
            !!candidate
            && candidate !== afterFolder
            && items.indexOf(candidate) === index
            && parentFolder.children.indexOf(candidate) >= 0
        ),
    );
    if (parentFolder.children.indexOf(afterFolder) < 0 || orderedFolders[0] !== folder) {
        return false;
    }

    // Повторно монтируем весь префикс даже когда `children` уже сообщает нужный
    // порядок: это принудительно синхронизирует rack model и DOM после того, как
    // владельцы закончили добавлять собственные service-area элементы.
    for (const currentFolder of orderedFolders) {
        parentFolder.remove(currentFolder);
    }
    let insertionIndex = parentFolder.children.indexOf(afterFolder) + 1;
    for (const currentFolder of orderedFolders) {
        parentFolder.add(currentFolder, insertionIndex);
        insertionIndex += 1;
    }

    const finalChildren = parentFolder.children;
    let previousIndex = finalChildren.indexOf(afterFolder);
    return orderedFolders.every((currentFolder) => {
        const currentIndex = finalChildren.indexOf(currentFolder);
        const placedCorrectly = currentIndex === previousIndex + 1;
        previousIndex = currentIndex;
        return placedCorrectly;
    });
}
