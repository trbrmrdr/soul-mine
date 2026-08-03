import { ConfigDescriptionItem, MonitorListItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";

export const STREAK_GUI = {
    folder: "Streak",
    accent: "#668dff",
    labels: {
        enabled: "enabled",
        threshold: "threshold",
        stretch: "stretch",
        intensity: "intensity",
        tint: "tint",
        resolutionScale: "resolution",
        maxLevels: "max levels",
    },
} as const;

export const STREAK_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Включает горизонтальный anamorphic bloom сразу после RenderPass/CloudScreenPass и до остальных цветовых эффектов.",
    },
    {
        name: "threshold",
        desc: "Prefilter сохраняет только яркость выше threshold по формуле color *= max(0, max(rgb) - threshold) / max(max(rgb), eps).",
    },
    {
        name: "stretch",
        desc: "Управляет вкладом размытого нижнего mip при обратной сборке горизонтальной пирамиды.",
    },
    {
        name: "intensity / tint",
        desc: "Масштабируют собранную световую полосу перед аддитивным сложением с исходным HDR-кадром.",
    },
];

export const STREAK_BUDGET_INFO: ConfigDescriptionItem[] = [
    {
        name: "resolution",
        desc: "Масштабирует ширину и высоту внутренних RGBA16F target; базовая высота Streak дополнительно равна половине кадра.",
    },
    {
        name: "max levels",
        desc: "Ограничивает число горизонтальных mip-уровней; фактическое число также ограничено минимальной шириной 4 px.",
    },
];

export const STREAK_MONITORS: MonitorListItem[] = [
    { key: "passes", label: "draw passes", format: (v) => String(Math.round(Number(v) || 0)) },
    { key: "resolution", label: "internal size" },
    { key: "renderMs", label: "render ms", format: (v) => Number(v || 0).toFixed(2) },
    { key: "renderMs", label: "render graph", view: "graph", min: 0, max: 12 },
];
