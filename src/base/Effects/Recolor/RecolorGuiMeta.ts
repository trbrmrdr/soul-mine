import { ConfigDescriptionItem, MonitorListItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";

export const RECOLOR_GUI = {
    folder: "Recolor",
    accent: "#b86cff",
    labels: {
        enabled: "enabled",
        fillOpacity: "fill opacity",
        gradientMode: "mode",
        gradientCount: "key count",
        edgeSource: "source",
        edgeColor: "color",
        edgeOpacity: "opacity",
        edgeThreshold: "threshold",
        edgeContrast: "contrast",
        ditherType: "matrix",
        ditherStrength: "strength",
    },
} as const;

export const RECOLOR_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Включает false-color постобработку перед OutputPass; при нулевых fill opacity и edge opacity проход автоматически пропускается.",
    },
    {
        name: "fill opacity",
        desc: "Смешивает исходный линейный цвет с градиентом, выбранным по luminance = dot(rgb, vec3(0.2126, 0.7152, 0.0722)).",
    },
];

export const RECOLOR_GRADIENT_INFO: ConfigDescriptionItem[] = [
    {
        name: "mode",
        desc: "Blend линейно смешивает соседние ключи, Fixed переключает цвет ступенчато при пересечении позиции ключа.",
    },
    {
        name: "key count",
        desc: "4 keys использует ключи 1, 3, 5 и 8; 8 keys использует всю палитру, сохраняя единый редактируемый набор.",
    },
    {
        name: "key position",
        desc: "Порог luminance 0..1, задающий место цвета в градиенте; при сохранении ключи сортируются по позиции.",
    },
];

export const RECOLOR_EDGE_INFO: ConfigDescriptionItem[] = [
    {
        name: "source",
        desc: "Color ищет перепады итогового кадра; Depth сравнивает относительную глубину; Normal сравнивает view-space нормали дополнительного surface-pass.",
    },
    {
        name: "threshold",
        desc: "Нижняя граница Roberts Cross edge signal: значения ниже порога не получают контур.",
    },
    {
        name: "contrast",
        desc: "Сужает smoothstep(threshold, threshold + 1 - contrast): большее значение делает переход контура резче.",
    },
    {
        name: "opacity",
        desc: "Смешивает edge color поверх recolor fill; при нуле depth/normal auxiliary pass не запускается.",
    },
];

export const RECOLOR_DITHER_INFO: ConfigDescriptionItem[] = [
    {
        name: "matrix",
        desc: "Выбирает размер ordered Bayer pattern; меньшая матрица заметнее, большая даёт более мелкую структуру.",
    },
    {
        name: "strength",
        desc: "Добавляет к luminance центрированное Bayer-смещение перед выбором цвета и уменьшает полосы градиента.",
    },
];

export const RECOLOR_MONITORS: MonitorListItem[] = [
    { key: "source", label: "edge source" },
    { key: "auxiliaryPasses", label: "aux passes", format: (v) => String(Math.round(Number(v) || 0)) },
    { key: "renderMs", label: "render ms", format: (v) => Number(v || 0).toFixed(2) },
    { key: "renderMs", label: "render graph", view: "graph", min: 0, max: 8 },
];
