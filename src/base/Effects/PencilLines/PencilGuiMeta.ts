import { ConfigDescriptionItem, MonitorListItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";

export const PENCIL_INFO: ConfigDescriptionItem[] = [
    { name: "enabled", desc: "Включает Sobel-контуры, рассчитанные по итоговому цвету и отдельному normal surface pass." },
    { name: "line color / opacity", desc: "Задают цвет и максимальное смешивание линии поверх исходного кадра." },
    { name: "edge low / high", desc: "Диапазон smoothstep для Sobel signal: low начинает линию, high доводит её до полной силы." },
    { name: "diffuse / normal", desc: "Вес цветового и normal-сигнала в функции getValue, из которой строится Sobel edge." },
    { name: "noise", desc: "Амплитуда процедурного изменения normal-сигнала, придающая линии карандашную неоднородность." },
    { name: "resolution", desc: "Масштаб normal target и расчёта линий относительно composer." },
];

export const PENCIL_MONITORS: MonitorListItem[] = [
    { key: "resolution", label: "surface size" },
    { key: "renderMs", label: "render ms", format: (v) => Number(v || 0).toFixed(2) },
    { key: "renderMs", label: "render graph", view: "graph", min: 0, max: 12 },
];
