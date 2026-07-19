import type {
    ConfigDescriptionItem,
    MonitorListItem,
} from "../../../../base/tweakpane/TweakpaneTools";
import { WORLD_MAP_LEGEND } from "../../Components/WorldMap/WorldMapGuiMeta";

export const WORLD_MAP_LAB_ACCENT = "#58d9ff";

export const WORLD_MAP_LAB_INFO: ConfigDescriptionItem[] = [
    {
        name: "World Map Lab",
        desc: "Read-only композиция production MorphMesh, Grass, Trees и Hero. Карта читает их snapshots и никогда не создаёт второй мир, fake chunks или mirror config.",
        bullets: [
            "Все production-владельцы сохраняют собственные config/apply/save и lifecycle.",
            "Map Off прекращает опрос map providers, но не меняет enabled владельцев.",
            "BaseApp остаётся единственным владельцем Development Camera и inspect input.",
        ],
    },
    {
        name: "Camera / Input",
        desc: "viewCamera и inputOwner независимы. development + hero допустим; hero + inspect автоматически становится none.",
    },
    {
        name: "Map legend",
        desc: "Цвета показывают реальные зоны и actor snapshot production-владельцев.",
        legend: WORLD_MAP_LEGEND,
    },
];

export const WORLD_MAP_LAB_MAP_INFO: ConfigDescriptionItem[] = [
    { name: "enabled", desc: "Включает только read-only карту. Production Morph/Grass/Trees/Hero продолжают жить по своим настройкам.", showInInfo: false },
    { name: "show_production_visuals", desc: "Показывает production Morph/Grass/Trees поверх схемы. При Off owners всё равно обновляют реальные snapshots, но их тяжёлый scene visual скрыт.", showInInfo: false },
    { name: "selected_layer", desc: "Выбирает owner для зон и фильтрует retained-record proxies.", showInInfo: false },
    { name: "show_surface", desc: "Показывает дешёвую Morph height/density проекцию без PBR.", showInInfo: false },
    { name: "show_records", desc: "Показывает ограниченный pooled proxy-набор реальных retained records.", showInInfo: false },
    { name: "show_hero", desc: "Показывает bounds, heading и velocity из HeroMapActorSnapshot.", showInInfo: false },
    { name: "surface_resolution", desc: "Low-resolution samples на сторону; production surface geometry не меняется.", showInInfo: false },
    { name: "record_limit", desc: "Общий предел proxy карты, а не предел production records каждого owner.", showInInfo: false },
];

export const WORLD_MAP_LAB_HERO_INFO: ConfigDescriptionItem[] = [
    {
        name: "representation",
        desc: "proxy скрывает production-модель, full_model_static загружает модель без simulation tick, simulated включает штатные Hero prepare/finish frame.",
        showInInfo: false,
    },
    {
        name: "world_source",
        desc: "morph использует explicit MorphMeshHeroWorldAdapter; neutral использует общий HERO_STATIC_WORLD_CONTEXT без поверхности y=0 и без движения мира.",
        showInInfo: false,
    },
    {
        name: "view_camera",
        desc: "development оставляет активной Base camera; hero передаёт текущий ракурс production HeroCamera и доступен только в simulated.",
        showInInfo: false,
    },
    {
        name: "input_owner",
        desc: "inspect управляет Development Camera, hero управляет simulated Hero, none освобождает оба input owner.",
        showInInfo: false,
    },
];

export const WORLD_MAP_LAB_RUNTIME_MONITORS: MonitorListItem[] = [
    { key: "representation", label: "representation" },
    { key: "viewCamera", label: "view camera" },
    { key: "inputOwner", label: "input owner" },
    { key: "worldSource", label: "hero world" },
    { key: "heroAsset", label: "hero asset" },
    { key: "surfaceAvailable", label: "surface" },
    { key: "reason", label: "availability" },
];
