import { ConfigDescriptionItem, MonitorListItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";

export const SMAA_GUI = {
    folder: "SMAA",
    accent: "#4fd0ff",
    labels: {
        enabled: "enabled",
    },
} as const;

export const SMAA_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Включает subpixel morphological antialiasing (штатный three SMAAPass) последним эффектом перед OutputPass. Убирает мерцание и рваные края тонкой геометрии (травинки, ветки, контуры), которые composer не сглаживает, потому что при активном EffectComposer нативный MSAA рендерера отключён.",
    },
    {
        name: "cost",
        desc: "Три дешёвых fullscreen прохода (edge detect → weights → neighborhood blend). Цена почти не зависит от сцены; на слабом GPU это первый кандидат на отключение.",
    },
    {
        name: "order",
        desc: "Работает в рабочем пространстве composer до OutputPass. Для идеального результата SMAA считается по уже-sRGB картинке; при необходимости это отдельная одна строка в BaseApp (порядок после OutputPass), не входящая в этот эффект.",
    },
];

export const SMAA_MONITORS: MonitorListItem[] = [
    { key: "renderMs", label: "render ms", format: (v) => Number(v || 0).toFixed(2) },
];
