import type { FolderApi } from "tweakpane";

import {
    addConfigDebugToggle,
    addConfigDescriptionList,
    addConfigEnableToggle,
    addConfigResetButton,
    addLabeledSectionBlade,
    addTweakpaneFolderNavigationButton,
    addTweakpaneTextRow,
    refreshTweakpaneBindings,
} from "../../../../base/tweakpane/TweakpaneTools";
import { CHUNK_GUI_COLORS } from "../WorldField/ChunkGuiCoordinator";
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
    createWorldMapDocumentLegend,
    createWorldMapRuntimeLegend,
    WORLD_MAP_ACCENT,
    WORLD_MAP_COLORS,
    WORLD_MAP_DISPLAY_INFO,
    WORLD_MAP_DOCUMENT_INFO,
    WORLD_MAP_EDITOR_INFO,
    WORLD_MAP_INFO,
    WORLD_MAP_MONITORS,
    WORLD_MAP_RUNTIME_INFO,
    WORLD_MAP_SURFACE_INFO,
    WORLD_RECIPE_INFO,
} from "./WorldMapGuiMeta";
import {
    resolveWorldMapRepresentationStage,
    type WorldMapRepresentationLayerGuiEntry,
} from "./WorldMapSchematicLayers";

export type BuildWorldMapGuiOptions = {
    /** Existing owner folder: Visual World / Map. */
    folder: FolderApi;
    /** Exact runtime/save config shared by root controls and the ordinary nested chunk Folder. */
    config: WorldMapConfig;
    monitors?: Record<string, any>;
    onChange: (config: WorldMapConfig) => void;
    /**
     * Owner-опции фильтра слоёв из `WorldMapRuntime.getLayerOwnerOptions()`.
     * Ручной список owners запрещён; fallback остаётся только как compat.
     */
    layerOptions?: Record<string, string>;
    /** Read-only owner stage descriptors; Map never applies owner modes. */
    representationLayers?: readonly WorldMapRepresentationLayerGuiEntry[];
};

export type AddWorldMapGuiFolderOptions = Omit<BuildWorldMapGuiOptions, "folder"> & {
    parentFolder: FolderApi;
    title?: string;
    expanded?: boolean;
    index?: number;
    /** Центрирует документ на hero start рецепта (стартовая точка мира). */
    onCenterOnStart?: () => void;
};

export type PlaceWorldMapGuiFolderOptions = {
    parentFolder: FolderApi;
    folder: FolderApi;
    afterFolder: FolderApi;
    followingFolders?: ReadonlyArray<FolderApi | null | undefined>;
};

const SURFACE_DEFAULT_KEYS = [
    "show_surface",
    "surface_mode",
    "surface_resolution",
    "surface_detail_resolution",
    "surface_opacity",
    "height_exaggeration",
] as const;

const DISPLAY_DEFAULT_KEYS = [
    "show_hero",
    "show_landmarks",
    "show_dock_overlay",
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

const DOCUMENT_MONITOR_KEYS = new Set([
    "meters_per_unit",
    "base_cell_size",
    "document_pages",
    "document_cells",
    "selected_page",
    "selected_page_address",
    "selected_page_height",
    "landmark_id",
    "landmark_archetype",
    "landmark_position",
    "landmark_aabb",
    "landmark_page",
    "landmark_membership",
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

function buildWorldMapRepresentationPanel({
    folder,
    config,
    entries,
    commit,
}: {
    folder: FolderApi;
    config: WorldMapConfig;
    entries: readonly WorldMapRepresentationLayerGuiEntry[];
    commit: () => void;
}) {
    const host = folder.addFolder({ title: "Owner Representation", expanded: false });
    addConfigDescriptionList({
        folder: host,
        expanded: false,
        items: [{
            name: "Owner Representation",
            fieldHelp: false,
            desc: "Read-only existing provider snapshots. Map toggles only its schematic consumer; it never applies or saves an owner mode.",
        }],
    });
    entries.forEach((entry) => {
        if (typeof config.schematic_layers[entry.key] !== "boolean") {
            config.schematic_layers[entry.key] = true;
        }
        const layer = host.addFolder({ title: entry.label, expanded: false });
        const visibility = (layer as any).addInput(
            config.schematic_layers,
            entry.key,
            { label: "Map schematic" },
        ).on("change", commit);
        const rows = [
            addTweakpaneTextRow({
                folder: layer,
                label: "Owner / Layer",
                color: typeof entry.color === "string" ? entry.color : undefined,
                getValue: () => {
                    const snapshot = entry.getSnapshot();
                    return `${snapshot.ownerId} / ${snapshot.layerId}`;
                },
            }),
            addTweakpaneTextRow({
                folder: layer,
                label: "Spatial Type",
                getValue: () => {
                    const snapshot = entry.getSnapshot() as ReturnType<typeof entry.getSnapshot> & { runtimeKind?: string };
                    return snapshot.runtimeKind
                        ? `${snapshot.spatialType} · ${snapshot.runtimeKind}`
                        : snapshot.spatialType;
                },
            }),
            addTweakpaneTextRow({
                folder: layer,
                label: "Maximum / Active LOD",
                getValue: () => {
                    const snapshot = entry.getSnapshot();
                    return `max ${snapshot.maximumSupportedLodCount} levels / index ${snapshot.maximumSupportedLodIndex} · active ${snapshot.activeLodCount} / index ${snapshot.activeMaximumLodIndex}`;
                },
            }),
            ...(["production", "simplified", "schematic"] as const).map((stageId) => (
                addTweakpaneTextRow({
                    folder: layer,
                    label: stageId[0].toUpperCase() + stageId.slice(1),
                    getValue: () => {
                        const snapshot = entry.getSnapshot();
                        const stage = resolveWorldMapRepresentationStage(snapshot, stageId);
                        const mapAvailability = stageId === "schematic"
                            ? entry.getSchematicMapAvailability()
                            : null;
                        const available = mapAvailability ? mapAvailability.available : stage.available;
                        const reason = mapAvailability && !mapAvailability.available
                            ? mapAvailability.reason
                            : stage.reason;
                        return available
                            ? `available${stage.active ? " · active" : ""} · ${stage.evidence}`
                            : `unavailable · ${reason || "No runtime evidence"}`;
                    },
                })
            )),
            addTweakpaneTextRow({
                folder: layer,
                label: "Runtime Evidence",
                getValue: () => {
                    const snapshot = entry.getSnapshot();
                    const effective = snapshot.effectiveAvailable
                        ? snapshot.effectiveMode
                        : `${snapshot.effectiveMode} unavailable: ${snapshot.effectiveUnavailableReason}`;
                    return `requested ${snapshot.requestedMode} · effective ${effective} · topology ${snapshot.topologyRevision}`;
                },
            }),
        ].filter((row): row is NonNullable<typeof row> => row != null);
        const refresh = () => {
            const availability = entry.getSchematicMapAvailability();
            visibility.disabled = !availability.available;
            visibility.element.title = availability.available
                ? "Show/hide this existing schematic source on Map"
                : availability.reason;
            rows.forEach((row) => row.refresh());
        };
        layer.on("fold", () => { if (layer.expanded) refresh(); });
        refresh();
    });
    return host;
}

/**
 * Canonical Map owner builder. Map Document topology is an ordinary nested
 * Folder created by addWorldMapGuiFolder(), never a production Chunks owner.
 */
export function buildWorldMapGui({
    folder,
    config,
    monitors,
    onChange,
    layerOptions,
    representationLayers,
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

    const runtimeFolder = folder.addFolder({ title: "Runtime Diagnostics", expanded: false });
    addConfigDescriptionList({ folder: runtimeFolder, expanded: false, items: WORLD_MAP_RUNTIME_INFO });
    addConfigResetButton({
        folder: runtimeFolder,
        target: config as unknown as Record<string, any>,
        getDefaults: () => {
            const defaults = createWorldMapConfig();
            return {
                ...pickDefaults(RUNTIME_OVERLAY_DEFAULT_KEYS),
                runtime_overlay: defaults.runtime_overlay,
            } as unknown as Record<string, any>;
        },
        tooltip: "Reset Map runtime diagnostics only",
        onReset: commit,
    });
    addConfigDebugToggle({
        folder: runtimeFolder,
        model: config.runtime_overlay as unknown as Record<string, any>,
        key: "enabled",
        title: "D",
        tooltip: "Production residency diagnostics (default Off)",
        legend: createWorldMapRuntimeLegend(config, commit),
        onChange: commit,
    });
    const addRuntimeInput = (
        model: Record<string, any>,
        key: string,
        params: Record<string, any> = {},
    ) => (runtimeFolder as any).addInput(model, key, params).on("change", commit);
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
    addRuntimeInput(config as unknown as Record<string, any>, "selected_layer", {
        label: "owner",
        options: resolvedLayerOptions,
    });
    addRuntimeInput(config as unknown as Record<string, any>, "show_zones", { label: "zone outlines" });
    addRuntimeInput(config as unknown as Record<string, any>, "show_records", { label: "record markers" });
    addRuntimeInput(config.runtime_overlay as unknown as Record<string, any>, "near", { label: "Near" });
    addRuntimeInput(config.runtime_overlay as unknown as Record<string, any>, "mid", { label: "Mid" });
    addRuntimeInput(config.runtime_overlay as unknown as Record<string, any>, "far", { label: "Far" });
    addRuntimeInput(config.runtime_overlay as unknown as Record<string, any>, "preload", { label: "Preload" });
    addRuntimeInput(config as unknown as Record<string, any>, "record_limit", { label: "marker limit", min: 0, max: 8192, step: 32 });

    const morphFolder = folder.addFolder({ title: "Morph Overview", expanded: false });
    addConfigDescriptionList({ folder: morphFolder, expanded: false, items: WORLD_MAP_SURFACE_INFO });
    addConfigResetButton({
        folder: morphFolder,
        target: config as unknown as Record<string, any>,
        getDefaults: () => pickDefaults(SURFACE_DEFAULT_KEYS),
        tooltip: "Reset Map-only Morph overview",
        onReset: commit,
    });
    const addMorphInput = (key: string, params: Record<string, any>) => (
        (morphFolder as any).addInput(config as unknown as Record<string, any>, key, params)
            .on("change", commit)
    );
    addMorphInput("show_surface", { label: "visible" });
    addMorphInput("surface_mode", {
        label: "layer",
        options: { Height: "height", "Noise / Mask": "noise_mask", Combined: "combined" },
    });
    addMorphInput("surface_resolution", { label: "document resolution", min: 3, max: 65, step: 2 });
    addMorphInput("surface_detail_resolution", { label: "page detail resolution", min: 3, max: 129, step: 2 });
    addMorphInput("surface_opacity", { label: "opacity", min: 0, max: 1, step: 0.01 });
    addMorphInput("height_exaggeration", { label: "height scale", min: 0, max: 8, step: 0.05 });

    if (representationLayers && representationLayers.length > 0) {
        buildWorldMapRepresentationPanel({
            folder,
            config,
            entries: representationLayers,
            commit,
        });
    }

    // Остальные Map-only каналы остаются в Display. Dock overlay выбирается
    // через единственный Overlay Stack в Quick Panel и не получает второй state.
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
    addInput(config as unknown as Record<string, any>, "show_hero", { label: "Hero proxy" });
    addInput(config as unknown as Record<string, any>, "show_landmarks", { label: "canonical landmarks" });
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
    onCenterOnStart,
}: Pick<BuildWorldMapGuiOptions, "folder" | "config" | "monitors" | "onChange"> & {
    onCenterOnStart?: () => void;
}) {
    const commit = () => {
        applyWorldMapConfigInPlace(config, {});
        onChange(config);
        refreshTweakpaneBindings(folder);
    };
    const addInput = (key: string, params: Record<string, any>) => (
        (folder as any).addInput(config.document as unknown as Record<string, any>, key, params)
            .on("change", commit)
    );
    addConfigDescriptionList({
        folder,
        expanded: false,
        items: WORLD_MAP_DOCUMENT_INFO,
        model: monitors,
        monitors: monitors ? WORLD_MAP_DOCUMENT_MONITORS : undefined,
    });
    addConfigResetButton({
        folder,
        target: config as unknown as Record<string, any>,
        getDefaults: () => {
            const defaults = createWorldMapConfig();
            return {
                document: defaults.document,
                document_trace: defaults.document_trace,
                page_ring_enabled: defaults.page_ring_enabled,
                page_ring: defaults.page_ring,
            } as unknown as Record<string, any>;
        },
        tooltip: "Reset Map document/page topology and its trace only",
        onReset: commit,
    });
    addConfigDebugToggle({
        folder,
        model: config.document_trace as unknown as Record<string, any>,
        key: "enabled",
        title: "D",
        tooltip: "Fixed document/page trace (not WorldField residency)",
        legend: createWorldMapDocumentLegend(config, commit),
        onChange: commit,
    });
    // 2D-пад сдвига документа по миру (вперёд/вправо-влево; высота — first cell Y).
    const originPad = { xz: { x: config.document.min_cell_x, y: config.document.min_cell_z } };
    (folder as any).addInput(originPad, "xz", {
        label: "document origin XZ, cells (пад)",
        x: { step: 1 },
        y: { step: 1 },
    }).on("change", () => {
        config.document.min_cell_x = Math.round(originPad.xz.x);
        config.document.min_cell_z = Math.round(originPad.xz.y);
        commit();
        originPad.xz.x = config.document.min_cell_x;
        originPad.xz.y = config.document.min_cell_z;
    });
    if (onCenterOnStart) {
        // Стартовая точка мира = hero start рецепта: документ центрируется
        // на ней, выбранной становится страница старта.
        (folder as any).addButton({ title: "Center document on start" }).on("click", () => {
            onCenterOnStart();
            originPad.xz.x = config.document.min_cell_x;
            originPad.xz.y = config.document.min_cell_z;
            refreshTweakpaneBindings(folder);
        });
    }
    // Осевые строки покрашены по осям: X красный, Y зелёный, Z жёлтый —
    // одна схема на first cell / pages / selected.
    const AXIS_COLORS = {
        x: WORLD_MAP_COLORS.axisX,
        y: WORLD_MAP_COLORS.axisY,
        z: WORLD_MAP_COLORS.axisZ,
    } as const;
    const paintAxisLabel = (binding: any, axis: keyof typeof AXIS_COLORS) => {
        const labelEl = binding?.element?.querySelector?.(".tp-lblv_l") as HTMLElement | null;
        if (labelEl) labelEl.style.color = AXIS_COLORS[axis];
    };
    paintAxisLabel(addInput("min_cell_x", { label: "first cell X", min: -1048576, max: 1048576, step: 1 }), "x");
    paintAxisLabel(addInput("min_cell_y", { label: "first cell Y", min: -1048576, max: 1048576, step: 1 }), "y");
    paintAxisLabel(addInput("min_cell_z", { label: "first cell Z", min: -1048576, max: 1048576, step: 1 }), "z");
    addInput("page_cells", { label: "page cells XZ", min: 1, max: 64, step: 1 });
    addInput("page_cells_y", { label: "page cells Y", min: 1, max: 64, step: 1 });
    paintAxisLabel(addInput("pages_x", { label: "pages X", min: 1, max: 32, step: 1 }), "x");
    paintAxisLabel(addInput("pages_y", { label: "pages Y", min: 1, max: 32, step: 1 }), "y");
    paintAxisLabel(addInput("pages_z", { label: "pages Z", min: 1, max: 32, step: 1 }), "z");
    paintAxisLabel(addInput("selected_page_x", { label: "selected X", min: 0, max: 31, step: 1 }), "x");
    paintAxisLabel(addInput("selected_page_y", { label: "selected Y", min: 0, max: 31, step: 1 }), "y");
    paintAxisLabel(addInput("selected_page_z", { label: "selected Z", min: 0, max: 31, step: 1 }), "z");
    (folder as any).addInput(config as unknown as Record<string, any>, "page_ring_enabled", {
        label: "detail page ring",
    }).on("change", commit);
    (folder as any).addInput(config as unknown as Record<string, any>, "page_ring", {
        label: "ring, pages",
        min: 0,
        max: 3,
        step: 1,
    }).on("change", commit);
    return folder;
}

export type WorldRecipeOwnerLink = {
    target: FolderApi;
    ancestors?: FolderApi[];
    label: string;
};

export type AddWorldRecipeFolderOptions = {
    parentFolder: FolderApi;
    recipe: WorldRecipeConfig;
    status: { last_action: string };
    onCommit: () => void;
    onCapture: () => void;
    onApply: () => void;
    /** Разовый телепорт мира к hero_start тем же travel-каналом, что Dock. */
    onTeleport?: () => void;
    /** Ссылки `↗` секций рецепта на канонические папки владельцев. */
    ownerLinks?: {
        morph?: WorldRecipeOwnerLink;
        islands?: WorldRecipeOwnerLink;
        grass?: WorldRecipeOwnerLink;
        trees?: WorldRecipeOwnerLink;
    };
};

/** Папка рецепта мира внутри Map: поля документа + Capture/Apply (W2.4). */
export function addWorldRecipeFolder({
    parentFolder,
    recipe,
    status,
    onCommit,
    onCapture,
    onApply,
    onTeleport,
    ownerLinks,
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
    const commit = (ev?: { last?: boolean }) => {
        onCommit();
        // Live-режим применяет рецепт к миру сразу, но только на финальном
        // значении слайдера (event.last) — без пересборки окна на каждом тике.
        if (recipe.live_apply && ev?.last !== false) onApply();
        refreshTweakpaneBindings(folder);
    };
    const add = (
        model: Record<string, any>,
        key: string,
        params: Record<string, any> = {},
    ) => (folder as any).addInput(model, key, params).on("change", commit);
    // Пад пишет в тот же hero_start (x → x, y пада → z мира), второй state нет.
    const heroPad = { start: { x: recipe.hero_start.x, y: recipe.hero_start.z } };

    add(recipe as unknown as Record<string, any>, "name", { label: "name" });
    add(recipe as unknown as Record<string, any>, "live_apply", { label: "apply live (сразу в мир)" });
    (folder as any).addButton({ title: "Capture from world" }).on("click", () => {
        onCapture();
        heroPad.start.x = recipe.hero_start.x;
        heroPad.start.y = recipe.hero_start.z;
        refreshTweakpaneBindings(folder);
    });
    (folder as any).addButton({ title: "Apply to world" }).on("click", onApply);
    (folder as any).addMonitor(status, "last_action", { label: "last action" });

    // Секции по владельцам: цвет секции = accent владельца, ссылка `↗` ведёт к
    // его канонической папке — видно по цвету, чьё поле и где его дом.
    const ownerSection = (title: string, accent: string, link?: WorldRecipeOwnerLink) => {
        addLabeledSectionBlade({ folder, title, accent });
        if (link) {
            addTweakpaneFolderNavigationButton({
                folder,
                target: link.target,
                targetAncestors: link.ancestors ?? [],
                title: `↗ ${link.label}`,
                compact: true,
            });
        }
    };

    ownerSection("Terrain · MorphMesh", CHUNK_GUI_COLORS.morph, ownerLinks?.morph);
    add(recipe.seeds, "terrain", { label: "terrain seed", min: 1, max: 999999, step: 1 });

    ownerSection("Islands · IslandField", CHUNK_GUI_COLORS.islands, ownerLinks?.islands);
    add(recipe.seeds, "island", { label: "island seed", min: -2147483648, max: 2147483647, step: 1 });
    add(recipe.island, "density", { label: "island density", min: 0, max: 1, step: 0.01 });
    add(recipe.island, "spacing_cells", { label: "island spacing", min: 1, max: 12, step: 1 });
    add(recipe.island, "island_type", {
        label: "island type",
        options: { Balanced: "balanced", Plateau: "plateau", Spire: "spire" },
    });

    ownerSection("Grass (seed)", CHUNK_GUI_COLORS.grass, ownerLinks?.grass);
    add(recipe.seeds, "grass_density", { label: "grass seed", min: 0, max: 9999, step: 1 });

    ownerSection("Trees (seed)", CHUNK_GUI_COLORS.trees, ownerLinks?.trees);
    add(recipe.seeds, "tree_density", { label: "tree seed", min: 0, max: 999999, step: 1 });

    ownerSection("Hero start", WORLD_MAP_COLORS.hero);
    // 2D-пад старта героя: интерактивная точка Tweakpane.
    (folder as any).addInput(heroPad, "start", {
        label: "hero start XZ (пад)",
        x: { step: 0.5 },
        y: { step: 0.5 },
    }).on("change", (ev: { last?: boolean }) => {
        recipe.hero_start.x = heroPad.start.x;
        recipe.hero_start.z = heroPad.start.y;
        commit(ev);
    });
    add(recipe.hero_start, "y", { label: "hero y", step: 0.5 });
    add(recipe.hero_start, "yaw_deg", { label: "hero yaw°", min: -180, max: 180, step: 1 });
    if (onTeleport) {
        (folder as any).addButton({ title: "Teleport world to start" }).on("click", onTeleport);
    }
    return folder;
}

export function addWorldMapGuiFolder({
    parentFolder,
    title = "Map",
    expanded = false,
    index,
    onCenterOnStart,
    ...options
}: AddWorldMapGuiFolderOptions) {
    const folder = parentFolder.addFolder({ title, expanded, index });
    const documentFolder = folder.addFolder({
        title: "Map Document / Page Chunks",
        expanded: false,
    });
    buildWorldMapDocumentChunkPanel({
        folder: documentFolder,
        config: options.config,
        monitors: options.monitors,
        onChange: options.onChange,
        onCenterOnStart,
    });
    const root = buildWorldMapGui({ folder, ...options });
    return { ...root, documentFolder };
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
