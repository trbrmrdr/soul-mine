import type { ConfigDescriptionItem, DebugLegendItem, MonitorListItem } from "../../../../base/tweakpane/TweakpaneTools";

export const WORLD_MAP_COLORS = {
    near: "#36d66b",
    mid: "#ffd84a",
    far: "#ff5a52",
    preload: "#9a72ff",
    hero: "#58d9ff",
    velocity: "#ff7bd5",
    heading: "#fff27a",
} as const;

export const WORLD_MAP_INFO: ConfigDescriptionItem[] = [
    {
        name: "Назначение",
        desc: "Read-only лабораторная проекция production world-layer snapshots. Карта не создаёт чанки, модели, PBR, physics или mirror config.",
        fieldHelp: false,
        bullets: [
            "Surface — low-resolution height + Ground Height Mask MorphMesh.",
            "Records — retained identities Grass, Trees и Morph scatter.",
            "Hero — bounds, heading и velocity без обязательной полной модели.",
            "Near/Mid/Far/Preload читаются у выбранного production owner.",
        ],
    },
    { name: "selected_layer", label: "Слой", desc: "Фильтрует records и выбирает owner для зон. All использует Morph surface как базовую шкалу.", showInInfo: false },
    { name: "surface_resolution", label: "Разрешение карты", desc: "Число low-resolution samples на сторону. Не меняет MorphMesh geometry или WorldField texture.", showInInfo: false },
    { name: "record_limit", label: "Лимит proxy", desc: "Жёсткий предел дешёвых box-proxy карты; production records не удаляются.", showInInfo: false },
    { name: "height_exaggeration", label: "Высотный масштаб", desc: "Только визуально усиливает рельеф карты относительно её центральной высоты.", showInInfo: false },
];

export const WORLD_MAP_LEGEND: DebugLegendItem[] = [
    { id: "map-near", label: "Near", description: "Ближняя production-зона.", color: WORLD_MAP_COLORS.near, shape: "area" },
    { id: "map-mid", label: "Mid", description: "Средняя production-зона.", color: WORLD_MAP_COLORS.mid, shape: "area" },
    { id: "map-far", label: "Far", description: "Дальняя production-зона.", color: WORLD_MAP_COLORS.far, shape: "area" },
    { id: "map-preload", label: "Preload", description: "Подготовленная невидимая production-зона.", color: WORLD_MAP_COLORS.preload, shape: "area" },
    { id: "map-hero", label: "Hero", description: "Actor bounds и направления.", color: WORLD_MAP_COLORS.hero, shape: "volume" },
];

export const WORLD_MAP_MONITORS: MonitorListItem[] = [
    { key: "providers", label: "providers" },
    { key: "available_layers", label: "available layers" },
    { key: "retained_records", label: "retained records" },
    { key: "shown_records", label: "shown proxies" },
    { key: "surface_samples", label: "surface samples" },
    { key: "meters_per_unit", label: "meters / world", format: (v: number) => Number(v || 0).toFixed(4) },
];
