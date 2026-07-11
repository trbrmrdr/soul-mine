import { ConfigDescriptionItem, MonitorListItem } from "../../tweakpane/TweakpaneTools";

export const AQUA_INFO: ConfigDescriptionItem[] = [
    { name: "enabled", desc: "Включает watercolor wash pass с градиентным растеканием цвета и шумовой фактурой." },
    { name: "samples", desc: "Число итераций переноса цвета вдоль градиента; напрямую увеличивает качество и стоимость shader loop." },
    { name: "resolution", desc: "Масштаб внутреннего target; 0.5 обычно даёт заметную экономию при естественно мягком результате." },
    { name: "license", desc: "Текущий исходный shader сохраняет лицензию CC BY-NC-SA 3.0 и требует отдельного решения для коммерческого релиза." },
];

export const AQUA_MONITORS: MonitorListItem[] = [
    { key: "resolution", label: "internal size" },
    { key: "renderMs", label: "render ms", format: (v) => Number(v || 0).toFixed(2) },
    { key: "renderMs", label: "render graph", view: "graph", min: 0, max: 16 },
];
