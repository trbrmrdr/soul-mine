import type { FolderApi } from "tweakpane";

import { addConfigDescriptionList, decorateTweakpaneFolder } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import type { ConfigDescriptionItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";

import { createGrassConfigDefaults, type GrassConfigRoot } from "./GrassConfig";
import { applyGrassVariationPreset } from "./GrassVariationConfig";

/**
 * Look presets («образы») — макро-пресеты production-травы: одна кнопка
 * переписывает небольшой набор полей `tree.*` (форма травинки, цвета, ветер,
 * Wind Glow, Variation), чтобы быстро увидеть «траву как в False Earth» или
 * «как в r3f/Ghost of Tsushima» на нашей травинке и потом донастраивать.
 * Явные действия-кнопки (а не сохраняемый select): образ применяется один раз,
 * дальше все поля живут своей жизнью; сохранённого состояния у образа нет.
 * Что именно меняется — перечислено в ⓘ и в `GRASS_LOOK_PRESETS[*].paths`.
 */

export type GrassLookPresetId = "sunfly_default" | "false_earth" | "tsushima_r3f";

export type GrassLookPreset = {
    id: GrassLookPresetId;
    title: string;
    desc: string;
    /** Пути, которые переписывает образ (для applyRuntimePresetConfig и ⓘ). */
    paths: readonly string[];
    apply: (config: GrassConfigRoot) => void;
};

const setRange = (target: { min: number; max: number }, min: number, max: number) => {
    target.min = min;
    target.max = max;
};

const LOOK_PATHS_BASE = [
    "tree.w",
    "tree.h",
    "tree.color_b",
    "tree.color_t",
    "tree.visual_depth",
    "tree.wind",
    "tree.wind_glow",
    "tree.variation",
] as const;

export const GRASS_LOOK_PRESETS: readonly GrassLookPreset[] = [
    {
        id: "sunfly_default",
        title: "Look: SunFly default (наша трава по умолчанию)",
        desc: "Возвращает форму, цвета, ветер, Wind Glow, Visual Depth и Variation к дефолтам SunFly (Variation off).",
        paths: LOOK_PATHS_BASE,
        apply: (config) => {
            const d = createGrassConfigDefaults().tree;
            const tree = config.tree;
            tree.w = d.w;
            tree.h = d.h;
            tree.color_b = d.color_b;
            tree.color_t = d.color_t;
            setRange(tree.visual_depth.height_scale, d.visual_depth.height_scale.min, d.visual_depth.height_scale.max);
            setRange(tree.visual_depth.width_scale, d.visual_depth.width_scale.min, d.visual_depth.width_scale.max);
            tree.wind.bend_gain = d.wind.bend_gain;
            tree.wind.variation = d.wind.variation;
            tree.wind.wave_scale = d.wind.wave_scale;
            tree.wind.phase_scale = d.wind.phase_scale;
            Object.assign(tree.wind.loaded_pose, d.wind.loaded_pose);
            Object.assign(tree.wind_glow, d.wind_glow);
            tree.variation.enabled = false;
            applyGrassVariationPreset(tree.variation, "meadow");
        },
    },
    {
        id: "false_earth",
        title: "Look: False Earth (бархат, кусты, тяжёлый ветер)",
        desc: "Тонкие травинки с тёмным основанием и зелёным кончиком, сильный наклон от ветра с Loaded Pose, без Wind Glow; Variation on: velvet_wind (блик уходит, когда травинка гнётся), кусты, спокойный микроветер, вариация цвета.",
        paths: LOOK_PATHS_BASE,
        apply: (config) => {
            const tree = config.tree;
            tree.w = 0.022;
            tree.h = 0.55;
            tree.color_b = "#0b1a08";
            tree.color_t = "#3e8d2f";
            setRange(tree.visual_depth.height_scale, 0.6, 1.5);
            setRange(tree.visual_depth.width_scale, 0.8, 1.3);
            tree.wind.bend_gain = 0.7;
            tree.wind.variation = 0.85;
            tree.wind.wave_scale = 1.4;
            tree.wind.phase_scale = 1;
            tree.wind.loaded_pose.enabled = true;
            tree.wind.loaded_pose.max_lean_deg = 60;
            tree.wind.loaded_pose.full_lean_speed = 1.5;
            tree.wind.loaded_pose.gust_motion = 0.6;
            tree.wind.loaded_pose.spring = 0.5;
            tree.wind_glow.enabled = false;
            const variation = tree.variation;
            variation.enabled = true;
            applyGrassVariationPreset(variation, "velvet_wind");
            variation.clumps.enabled = true;
            variation.clumps.center_yaw = 0.7;
            variation.micro_wind.enabled = true;
            variation.micro_wind.flutter = Math.min(variation.micro_wind.flutter, 0.04);
            variation.micro_wind.high_freq_mul = Math.min(variation.micro_wind.high_freq_mul, 2.2);
            variation.velvet.enabled = true;
            variation.velvet.specular = Math.max(variation.velvet.specular, 0.28);
            variation.velvet.shininess = Math.max(variation.velvet.shininess, 28);
            variation.velvet.sheen = Math.max(variation.velvet.sheen, 0.3);
            variation.velvet.backlight = Math.max(variation.velvet.backlight, 0.25);
            variation.color.enabled = true;
            variation.far.enabled = true;
            variation.preset = "custom";
        },
    },
    {
        id: "tsushima_r3f",
        title: "Look: Ghost of Tsushima / r3f (высокая, кустами, жёлто-зелёная)",
        desc: "Выше и шире травинки, тёплый жёлто-зелёный кончик, умеренный ветер с гребнем Wind Glow; Variation on: wild_clumps (плотные кусты с прогалинами) + velvet.",
        paths: LOOK_PATHS_BASE,
        apply: (config) => {
            const tree = config.tree;
            tree.w = 0.03;
            tree.h = 0.75;
            tree.color_b = "#1a2a10";
            tree.color_t = "#7fb24a";
            setRange(tree.visual_depth.height_scale, 0.7, 1.6);
            setRange(tree.visual_depth.width_scale, 0.9, 1.4);
            tree.wind.bend_gain = 0.55;
            tree.wind.variation = 0.75;
            tree.wind.wave_scale = 1.8;
            tree.wind.phase_scale = 1;
            tree.wind.loaded_pose.enabled = true;
            tree.wind.loaded_pose.max_lean_deg = 45;
            tree.wind.loaded_pose.gust_motion = 0.5;
            tree.wind.loaded_pose.spring = 0.6;
            tree.wind_glow.enabled = true;
            tree.wind_glow.mix = Math.min(tree.wind_glow.mix, 0.35);
            const variation = tree.variation;
            variation.enabled = true;
            applyGrassVariationPreset(variation, "wild_clumps");
            variation.velvet.enabled = true;
            variation.micro_wind.enabled = true;
            variation.micro_wind.flutter = Math.min(variation.micro_wind.flutter, 0.05);
            variation.micro_wind.high_freq_mul = Math.min(variation.micro_wind.high_freq_mul, 2.5);
            variation.preset = "custom";
        },
    },
];

export const GRASS_LOOK_GUI = {
    title: "Look presets (Образы)",
    accent: "#ffcf7a",
} as const;

export const GRASS_LOOK_INFO: ConfigDescriptionItem[] = [
    {
        name: "Look presets",
        desc: "Макро-пресеты production-травы: кнопка один раз переписывает форму травинки (w/h), цвета, Visual Depth, ветер (bend/variation/wave/Loaded Pose), Wind Glow и блок Variation — чтобы быстро увидеть образ «как False Earth» или «как r3f/Tsushima» и донастраивать дальше. Сохранённого состояния у образа нет: после применения все поля живут своей жизнью.",
        bullets: [
            "SunFly default — назад к дефолтам этих полей (Variation off).",
            "False Earth — velvet (блик гаснет, когда травинка гнётся), кусты, тяжёлый наклон, без Wind Glow.",
            "Ghost of Tsushima / r3f — выше и кустами, жёлто-зелёная, Wind Glow гребнем.",
            "Плотность (near/mid/far per chunk) и Interaction образы не трогают.",
        ],
        fieldHelp: false,
    },
];

export type AddGrassLookPresetsOptions = {
    parent: FolderApi;
    config: GrassConfigRoot;
    /** Owner-путь применения: assign уже сделан, нужно применить runtime и сохранить. */
    onApplied: (preset: GrassLookPreset) => void;
};

/** Секция кнопок-образов в корне Grass; сами значения — в GRASS_LOOK_PRESETS. */
export function addGrassLookPresetsGui({ parent, config, onApplied }: AddGrassLookPresetsOptions) {
    const folder = parent.addFolder({ title: GRASS_LOOK_GUI.title, expanded: false });
    decorateTweakpaneFolder(folder, GRASS_LOOK_GUI.accent);
    addConfigDescriptionList({ folder, expanded: false, items: GRASS_LOOK_INFO });
    for (const preset of GRASS_LOOK_PRESETS) {
        folder.addButton({ title: preset.title }).on("click", () => {
            preset.apply(config);
            onApplied(preset);
        });
    }
    return folder;
}
