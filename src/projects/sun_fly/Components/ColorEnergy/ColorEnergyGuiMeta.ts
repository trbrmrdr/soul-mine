import type {
    ConfigDescriptionItem,
    MonitorListItem,
} from "../../../../base/tweakpane/TweakpaneTools";

export const COLOR_ENERGY_GUI = {
    folder: "Color Energy",
    accent: "#72f1c5",
} as const;

export const COLOR_ENERGY_ROOT_INFO: ConfigDescriptionItem[] = [
    {
        name: "session",
        label: "Сессия",
        desc: "После загрузки мир остаётся в ambient. Begin Game включает только extraction/gameplay-события и не перезагружает сцену.",
    },
    {
        name: "resource ledger",
        label: "Ресурс",
        desc: "CPU хранит количество и цвет энергии; GPU Points отвечает только за облака и ауру.",
    },
    {
        name: "fixed renderer",
        label: "Один Points draw",
        desc: "Стабильный bounded pool: без новых render target, GPU readback и покадровых объектов частиц на CPU.",
    },
];

export const COLOR_ENERGY_EXTRACTION_INFO: ConfigDescriptionItem[] = [
    {
        name: "threshold",
        desc: "Одноразовое событие возникает при переходе ячейки grass trail через порог. Удержание контакта его не повторяет; повтор возможен после восстановления следа.",
    },
    {
        name: "yield_per_area",
        desc: "Энергия на единицу площади. Источник передаёт площадь ячейки, поэтому итог слабо зависит от resolution interaction map.",
    },
    {
        name: "cluster_merge_radius",
        desc: "Близкие события объединяются в CPU-кластер, сохраняя суммарную энергию и цвет.",
    },
];

export const COLOR_ENERGY_CLOUD_INFO: ConfigDescriptionItem[] = [
    {
        name: "burst / drift / magnet / absorb",
        desc: "Последовательность локального облака: выплеск из травы, перенос ветром, притяжение к птице и фиксация энергии в ledger.",
    },
    {
        name: "wind_response",
        desc: "Доля общего WorldWind в переносе облака. Сэмпл берётся через стабильный consumer-контракт ветра.",
    },
    {
        name: "collect_height",
        desc: "Высота появления облака над sampled surface в текущем WorldField.",
    },
];

export const COLOR_ENERGY_PRESENTATION_INFO: ConfigDescriptionItem[] = [
    {
        name: "particles / aura / HUD",
        desc: "Независимые проекции одного CPU-state. Их выключение не меняет количество энергии.",
    },
    {
        name: "points budgets",
        desc: "Меняют число видимых точек внутри заранее созданной геометрии; GPU buffer не перестраивается.",
    },
    {
        name: "max_clusters",
        desc: "Жёсткий runtime-бюджет CPU-облаков. При заполнении новые события объединяются без потери gameplay amount.",
    },
];

export const COLOR_ENERGY_INTEGRATION_INFO: ConfigDescriptionItem[] = [
    {
        name: "boost_gate_enabled",
        desc: "Optional второй этап. При Off оба существующих пути boost работают как раньше. При On общий атомарный gate проверяет и списывает boost_cost.",
    },
    {
        name: "bird_glow / world_transition",
        desc: "Зарезервированные hooks. Этот slice не меняет материал птицы, bloom и не переключает миры.",
    },
];

export const COLOR_ENERGY_MONITORS: MonitorListItem[] = [
    { key: "state", label: "state" },
    { key: "energy", label: "energy", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "capacity", label: "capacity", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "charge_k", label: "charge", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "in_flight", label: "in_flight", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "active_clusters", label: "clusters" },
    { key: "accepted_events", label: "events" },
    { key: "cluster_merges", label: "merged" },
    { key: "source_overflow_merged", label: "source_merge" },
    { key: "visible_points", label: "points" },
    { key: "draw_calls", label: "draws" },
    { key: "update_ms", label: "update_ms", format: (v: number) => Number(v || 0).toFixed(3) },
];

