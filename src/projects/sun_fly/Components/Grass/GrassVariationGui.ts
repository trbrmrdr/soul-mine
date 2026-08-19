import type { FolderApi } from "tweakpane";

import {
    addConfigDescriptionList,
    addConfigEnableToggle,
    addConfigResetButton,
    decorateTweakpaneFolder,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { addConfigSectionBlade } from "@soulmine/tp-menu/tweakpane/TweakpaneSectionTools";

import {
    applyGrassVariationPreset,
    GRASS_VARIATION_LIMITS,
    type GrassVariationConfig,
    type GrassVariationPresetName,
    type GrassVariationRuntimeState,
} from "./GrassVariationConfig";
import {
    GRASS_VARIATION_CLUMPS_INFO,
    GRASS_VARIATION_COLOR_INFO,
    GRASS_VARIATION_FAR_INFO,
    GRASS_VARIATION_GUI,
    GRASS_VARIATION_MICRO_WIND_INFO,
    GRASS_VARIATION_PRESET_OPTIONS,
    GRASS_VARIATION_ROOT_INFO,
    GRASS_VARIATION_VELVET_INFO,
    GRASS_VARIATION_VELVET_MONITORS,
} from "./GrassVariationGuiMeta";
import { GRASS_GUI_TARGETS, type GrassGuiTargetId } from "./GrassGuiNavigation";

export type GrassVariationGuiCommitReason =
    | "enable"
    | "preset"
    | "field"
    | "reset.owner"
    | "reset.clumps"
    | "reset.micro_wind"
    | "reset.velvet"
    | "reset.color"
    | "reset.far";

export type AddGrassVariationGuiOptions = {
    parent: FolderApi;
    config: GrassVariationConfig;
    getDefaults: () => GrassVariationConfig;
    /** Runtime-only диагностика (источник света, активность ветра) для мониторов. */
    runtimeState: GrassVariationRuntimeState;
    /** Единственный owner save-path; builder не пишет storage сам. */
    onCommit: (reason: GrassVariationGuiCommitReason) => void;
    /** Опциональная регистрация `↗`-целей владельца (Quick Control). */
    registerTarget?: (id: GrassGuiTargetId, ancestors: FolderApi[], target: any) => void;
    expanded?: boolean;
};

export type GrassVariationGuiControl = {
    readonly folder: FolderApi;
    /** Синхронизирует disabled-состояние и значения bindings после внешнего apply. */
    refresh(): void;
};

type BlockKey = "clumps" | "micro_wind" | "velvet" | "color" | "far";

type BindingLike = { disabled: boolean; refresh?: () => void };

/**
 * Единственная GUI-проекция Grass Variation. Все изменения идут через config
 * владельца и один `onCommit`; runtime читает uniforms из того же config.
 */
export function addGrassVariationGui({
    parent,
    config,
    getDefaults,
    runtimeState,
    onCommit,
    registerTarget,
    expanded = false,
}: AddGrassVariationGuiOptions): GrassVariationGuiControl {
    const folder = parent.addFolder({ title: GRASS_VARIATION_GUI.folder, expanded });
    decorateTweakpaneFolder(folder, GRASS_VARIATION_GUI.accent);
    const blockBindings: Record<BlockKey, BindingLike[]> = {
        clumps: [],
        micro_wind: [],
        velvet: [],
        color: [],
        far: [],
    };
    let presetBinding: BindingLike | null = null;
    let applyingPreset = false;

    const syncDisabled = () => {
        const master = config.enabled;
        (Object.keys(blockBindings) as BlockKey[]).forEach((key) => {
            const enabled = master && config[key].enabled;
            blockBindings[key].forEach((binding) => { binding.disabled = !enabled; });
        });
        if (presetBinding) presetBinding.disabled = !master;
    };

    const refreshAll = () => {
        (folder as any).refresh?.();
        syncDisabled();
    };

    /** Ручная правка любого поля делает пресет custom (как curve_preset у кривых). */
    const markCustom = () => {
        if (applyingPreset) return;
        if (config.preset !== "custom") {
            config.preset = "custom";
            (presetBinding as any)?.refresh?.();
        }
    };

    const commitField = (event?: { last?: boolean }) => {
        // input — дешёвый live preview через те же uniforms; storage только на change.
        if (event?.last === false) return;
        markCustom();
        onCommit("field");
    };

    addConfigEnableToggle({
        folder,
        getEnabled: () => config.enabled,
        setEnabled: (enabled) => {
            config.enabled = enabled;
            syncDisabled();
            onCommit("enable");
        },
        tooltip: "Включает shader-слой Grass Variation (кусты, микроветер, бархатный свет, цвет, даль)",
    });
    addConfigDescriptionList({ folder, expanded: false, items: GRASS_VARIATION_ROOT_INFO });
    addConfigResetButton({
        folder,
        target: config as unknown as Record<string, any>,
        getDefaults: () => getDefaults() as unknown as Record<string, any>,
        tooltip: "Reset Grass Variation (all blocks, preset meadow)",
        onReset: () => {
            refreshAll();
            onCommit("reset.owner");
        },
    });

    const presetInput = folder.addInput(config, "preset", {
        label: "preset",
        options: GRASS_VARIATION_PRESET_OPTIONS,
    }).on("change", (event) => {
        const name = event.value as GrassVariationPresetName;
        applyingPreset = true;
        try {
            applyGrassVariationPreset(config, name);
        } finally {
            applyingPreset = false;
        }
        refreshAll();
        onCommit("preset");
    });
    presetBinding = presetInput as unknown as BindingLike;
    registerTarget?.(GRASS_GUI_TARGETS.grassVariationEnabled, [folder], folder);
    registerTarget?.(GRASS_GUI_TARGETS.grassVariationPreset, [folder], presetInput);

    const addBlockFolder = (
        key: BlockKey,
        info: typeof GRASS_VARIATION_CLUMPS_INFO,
        tooltip: string,
        reason: GrassVariationGuiCommitReason,
        extra?: {
            monitors?: typeof GRASS_VARIATION_VELVET_MONITORS;
        },
    ) => {
        const meta = GRASS_VARIATION_GUI.groups[key];
        const blockFolder = folder.addFolder({ title: meta.title, expanded: false });
        decorateTweakpaneFolder(blockFolder, meta.accent);
        addConfigEnableToggle({
            folder: blockFolder,
            getEnabled: () => config[key].enabled,
            setEnabled: (enabled) => {
                config[key].enabled = enabled;
                markCustom();
                syncDisabled();
                onCommit("enable");
            },
            tooltip,
        });
        addConfigDescriptionList({
            folder: blockFolder,
            expanded: false,
            items: info,
            ...(extra?.monitors
                ? { model: runtimeState as unknown as Record<string, any>, monitors: extra.monitors, lazyMonitors: true }
                : {}),
        });
        addConfigResetButton({
            folder: blockFolder,
            target: config[key] as unknown as Record<string, any>,
            getDefaults: () => getDefaults()[key] as unknown as Record<string, any>,
            tooltip: `Reset ${meta.title}`,
            onReset: () => {
                markCustom();
                refreshAll();
                onCommit(reason);
            },
        });
        return blockFolder;
    };

    const bind = (
        key: BlockKey,
        blockFolder: FolderApi,
        field: string,
        params: Record<string, any>,
    ) => {
        const input = blockFolder.addInput(config[key] as unknown as Record<string, any>, field, {
            label: field,
            ...params,
        }).on("change", commitField);
        blockBindings[key].push(input as unknown as BindingLike);
        return input;
    };

    // ---- Clumps ----
    const clumps = addBlockFolder(
        "clumps",
        GRASS_VARIATION_CLUMPS_INFO,
        "Включает Voronoi-кусты: связанные высота/ширина/изгиб/поворот соседних травинок",
        "reset.clumps",
    );
    const CL = GRASS_VARIATION_LIMITS.clumps;
    bind("clumps", clumps, "cell_size", CL.cell_size);
    bind("clumps", clumps, "radius", CL.radius);
    bind("clumps", clumps, "height_range", CL.height_range);
    bind("clumps", clumps, "width_range", CL.width_range);
    bind("clumps", clumps, "bend_range", CL.bend_range);
    bind("clumps", clumps, "center_yaw", CL.center_yaw);
    bind("clumps", clumps, "clump_yaw_deg", CL.clump_yaw_deg);
    bind("clumps", clumps, "edge_fade", CL.edge_fade);

    // ---- Micro Wind ----
    const microWind = addBlockFolder(
        "micro_wind",
        GRASS_VARIATION_MICRO_WIND_INFO,
        "Включает второй масштаб ветра: микрокачку кончиков и поворот плоскости к ветру",
        "reset.micro_wind",
    );
    const MW = GRASS_VARIATION_LIMITS.micro_wind;
    bind("micro_wind", microWind, "flutter", MW.flutter);
    bind("micro_wind", microWind, "sway_freq", MW.sway_freq);
    bind("micro_wind", microWind, "high_freq_mul", MW.high_freq_mul);
    bind("micro_wind", microWind, "cross_wind", MW.cross_wind);
    bind("micro_wind", microWind, "gust_breath", MW.gust_breath);
    bind("micro_wind", microWind, "travel_wave", MW.travel_wave);
    bind("micro_wind", microWind, "wind_facing", MW.wind_facing);

    // ---- Velvet Light ----
    const velvet = addBlockFolder(
        "velvet",
        GRASS_VARIATION_VELVET_INFO,
        "Включает бархатное освещение травинок внутри Grass shader (без второго Light/pass)",
        "reset.velvet",
        { monitors: GRASS_VARIATION_VELVET_MONITORS },
    );
    const VL = GRASS_VARIATION_LIMITS.velvet;
    addConfigSectionBlade({
        folder: velvet,
        title: GRASS_VARIATION_GUI.sections.light,
        accent: GRASS_VARIATION_GUI.groups.velvet.accent,
    });
    bind("velvet", velvet, "light_source", {
        options: { manual: "manual", world: "world" },
    });
    bind("velvet", velvet, "light_azimuth_deg", VL.light_azimuth_deg);
    bind("velvet", velvet, "light_elevation_deg", VL.light_elevation_deg);
    bind("velvet", velvet, "light_color", {});
    addConfigSectionBlade({
        folder: velvet,
        title: GRASS_VARIATION_GUI.sections.normal,
        accent: GRASS_VARIATION_GUI.groups.velvet.accent,
    });
    bind("velvet", velvet, "normal_mid", VL.normal_mid);
    bind("velvet", velvet, "normal_rim", VL.normal_rim);
    bind("velvet", velvet, "normal_strength", VL.normal_strength);
    bind("velvet", velvet, "clump_normal", VL.clump_normal);
    bind("velvet", velvet, "clump_normal_range", VL.clump_normal_range);
    addConfigSectionBlade({
        folder: velvet,
        title: GRASS_VARIATION_GUI.sections.response,
        accent: GRASS_VARIATION_GUI.groups.velvet.accent,
    });
    bind("velvet", velvet, "diffuse", VL.diffuse);
    bind("velvet", velvet, "sheen", VL.sheen);
    bind("velvet", velvet, "sheen_power", VL.sheen_power);
    bind("velvet", velvet, "specular", VL.specular);
    bind("velvet", velvet, "shininess", VL.shininess);
    bind("velvet", velvet, "backlight", VL.backlight);
    bind("velvet", velvet, "tint", VL.tint);
    bind("velvet", velvet, "fade_range", VL.fade_range);
    addConfigSectionBlade({
        folder: velvet,
        title: GRASS_VARIATION_GUI.sections.glow,
        accent: GRASS_VARIATION_GUI.groups.velvet.accent,
    });
    bind("velvet", velvet, "tip_glow", VL.tip_glow);
    bind("velvet", velvet, "glow_color", {});

    // ---- Color Variation ----
    const color = addBlockFolder(
        "color",
        GRASS_VARIATION_COLOR_INFO,
        "Включает трёхслойную вариацию яркости и оттенка базового цвета",
        "reset.color",
    );
    const CO = GRASS_VARIATION_LIMITS.color;
    bind("color", color, "blade_range", CO.blade_range);
    bind("color", color, "clump_range", CO.clump_range);
    bind("color", color, "inner_range", CO.inner_range);
    bind("color", color, "hue_shift", CO.hue_shift);

    // ---- Far Simplify ----
    const far = addBlockFolder(
        "far",
        GRASS_VARIATION_FAR_INFO,
        "Включает упрощение цвета вдали (обесцвечивание и подмес цвета земли)",
        "reset.far",
    );
    const FA = GRASS_VARIATION_LIMITS.far;
    bind("far", far, "distance", FA.distance);
    bind("far", far, "desaturate", FA.desaturate);
    bind("far", far, "ground_color", {});
    bind("far", far, "ground_mix", FA.ground_mix);

    syncDisabled();

    return {
        folder,
        refresh: refreshAll,
    };
}
