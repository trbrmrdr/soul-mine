import type { ConfigDescriptionItem, DebugLegendItem, MonitorListItem } from "../../../../base/tweakpane/TweakpaneTools";
import { CHUNK_TIER_COLORS } from "../WorldField/ChunkTierColors";
import type { WorldMapConfig } from "./WorldMapConfig";

export const WORLD_MAP_ACCENT = "#58d9ff";

export const WORLD_MAP_COLORS = {
    document: "#203849",
    pages: "#38627b",
    selectedPage: "#58d9ff",
    // Цвета тиров — общий токен; локальные HEX запрещены правилом единообразия.
    near: CHUNK_TIER_COLORS.near,
    mid: CHUNK_TIER_COLORS.mid,
    far: CHUNK_TIER_COLORS.far,
    preload: CHUNK_TIER_COLORS.preload,
    hero: "#58d9ff",
    velocity: "#ff7bd5",
    heading: "#fff27a",
    origin: "#d7e4ef",
    surface: "#7fc9a2",
    zones: "#9fb7c9",
    records: "#c8d8e8",
    // Единый источник осевых цветов карты: X красный, Y зелёный, Z жёлтый.
    // Их используют панели документа (лейблы осей) и плоскости-перекрестия.
    axisX: "#ff5a52",
    axisY: "#36d66b",
    axisZ: "#ffd84a",
    // Document-driven превью слоёв (не тиры и не owner-accent GUI-групп).
    previewIsland: "#6fc4e8",
    previewTree: "#4f9e5f",
    previewGrass: "#8fce6f",
    dockOverlay: "#d9a9ff",
} as const;

export const WORLD_MAP_INFO: ConfigDescriptionItem[] = [
    {
        name: "Назначение",
        desc: "Read-only редакторская проекция существующего production world. Документ фиксирован в canonical 3D cells и не следует за Hero или Morph focus.",
        fieldHelp: false,
        bullets: [
            "Morph height/density — первая дешёвая XZ-проекция выбранной страницы без PBR.",
            "Near/Mid/Far/Preload — отдельный live overlay, а не границы документа.",
            "Карта не создаёт chunks, physics, textures, models или второй owner lifecycle.",
            "Кнопка ▦ открывает локальные Map Document / Page Chunks; центральной Chunks / Map нет.",
        ],
    },
];

export const WORLD_MAP_EDITOR_INFO: ConfigDescriptionItem[] = [
    {
        name: "Editor mode",
        desc: "Host-контракт режима карты. Компонент хранит выбор, но сам не переключает simulation, production visuals, camera или input.",
        fieldHelp: false,
    },
    { name: "simulation", label: "Simulation", desc: "Paused замораживает simulation host-а; Live оставляет production update активным.", showInInfo: false },
    { name: "view", label: "View", desc: "Schematic, Mixed или Production composition; применяется интеграционным слоем SunFly.", showInInfo: false },
    { name: "view_camera", label: "View camera", desc: "Development Camera инспектирует карту; Hero Camera принимает игровой ракурс.", showInInfo: false },
    { name: "input_owner", label: "Input owner", desc: "Единственный получатель input. Hero camera + Inspect нормализуется в None.", showInInfo: false },
    { name: "speed", label: "View speed", desc: "Скорость свободной Development Camera (units/сек) для перелётов по большой карте. Временный контрол: канонический дом — Base → Development Camera, в SunFly она скрыта external-owner контрактом.", showInInfo: false },
    { name: "boost", label: "Shift boost", desc: "Множитель скорости камеры при зажатом Shift. Работает в Map editor, потому что input отдан Inspect; вне карты Shift перехватывает Hero. Временный контрол до общего CameraCoordinator.", showInInfo: false },
];

export const WORLD_MAP_DOCUMENT_INFO: ConfigDescriptionItem[] = [
    {
        name: "Document",
        desc: "Фиксированный 3D volume из страниц и canonical cells. Числа задают topology, а World Scale приходит от единого grid source.",
        fieldHelp: false,
        bullets: [
            "X/Z используются surface owners; Y заранее резервирует Islands, Clouds, Wind и Space.",
            "Dense grid рисуется только одним XZ slice; page volumes — дешёвыми линиями.",
            "World Scale и base cell read-only приходят из общего WorldFrame; Hero focus документ не двигает.",
        ],
    },
    { name: "min_cell_x", label: "First cell X", desc: "Canonical индекс первой cell документа по X.", showInInfo: false },
    { name: "min_cell_y", label: "First cell Y", desc: "Canonical индекс первой cell документа по Y.", showInInfo: false },
    { name: "min_cell_z", label: "First cell Z", desc: "Canonical индекс первой cell документа по Z.", showInInfo: false },
    { name: "page_cells", label: "Page cells XZ", desc: "Размер страницы по X/Z в canonical cells.", showInInfo: false },
    { name: "page_cells_y", label: "Page cells Y", desc: "Высота volume-page в canonical cells.", showInInfo: false },
    { name: "pages_x", label: "Pages X", desc: "Число страниц документа по X.", showInInfo: false },
    { name: "pages_y", label: "Pages Y", desc: "Число страниц документа по Y.", showInInfo: false },
    { name: "pages_z", label: "Pages Z", desc: "Число страниц документа по Z.", showInInfo: false },
    { name: "selected_page_x", label: "Selected X", desc: "Активная страница по X; не меняет production focus.", showInInfo: false },
    { name: "selected_page_y", label: "Selected Y", desc: "Активная volume-page и высота XZ slice.", showInInfo: false },
    { name: "selected_page_z", label: "Selected Z", desc: "Активная страница по Z; Morph proxy семплирует её XZ bounds.", showInInfo: false },
];

export const WORLD_MAP_SURFACE_INFO: ConfigDescriptionItem[] = [
    {
        name: "Morph surface",
        desc: "Read-only height + Ground Height Mask выбранной XZ-страницы. PBR, production geometry и density texture не копируются.",
        fieldHelp: false,
    },
    { name: "surface_resolution", label: "Resolution", desc: "Low-resolution samples на сторону, не production mesh resolution.", showInInfo: false },
    { name: "surface_opacity", label: "Opacity", desc: "Прозрачность только schematic surface proxy.", showInInfo: false },
    { name: "height_exaggeration", label: "Height scale", desc: "Визуальный Y-scale относительно canonical World origin.", showInInfo: false },
];

export const WORLD_MAP_RUNTIME_INFO: ConfigDescriptionItem[] = [
    {
        name: "Runtime overlay",
        desc: "Подвижные production residency windows и retained record proxy. Они диагностируют runtime и не определяют документ.",
        fieldHelp: false,
    },
    { name: "selected_layer", label: "Owner", desc: "Фильтрует record proxy и выбирает owner live-зон.", showInInfo: false },
    { name: "page_ring_enabled", label: "Кольцо страниц", desc: "Внутри документа записи выбранной страницы и кольца соседей рисуются в полную яркость, дальние страницы ПРИГЛУШАЮТСЯ (но не прячутся — карта всегда показывает все слои). Поверхностные слои (трава, деревья) кольцо режет только по XZ. Записи ВНЕ документа кольцо не трогает. Приглушённое считает монитор ring dimmed.", showInInfo: false },
    { name: "page_ring", label: "Радиус кольца", desc: "Сколько страниц-соседей вокруг выбранной входят в полную детализацию; 0 — только выбранная страница.", showInInfo: false },
    { name: "record_limit", label: "Proxy limit", desc: "Общий предел pooled box-proxy; production records не меняются.", showInInfo: false },
];

export const WORLD_MAP_DISPLAY_INFO: ConfigDescriptionItem[] = [
    {
        name: "Display",
        desc: "Локальная видимость grid, origin, Hero и недоступных production layers.",
        fieldHelp: false,
    },
    { name: "refresh_interval_s", label: "Refresh", desc: "Интервал тяжёлого read-only resample. Hero proxy обновляется каждый кадр.", showInInfo: false },
];

export const WORLD_MAP_LEGEND: DebugLegendItem[] = [
    { id: "map-near", label: "Near", description: "Ближняя production-зона.", color: WORLD_MAP_COLORS.near, shape: "volume" },
    { id: "map-mid", label: "Mid", description: "Средняя production-зона.", color: WORLD_MAP_COLORS.mid, shape: "volume" },
    { id: "map-far", label: "Far", description: "Дальняя production-зона.", color: WORLD_MAP_COLORS.far, shape: "volume" },
    { id: "map-preload", label: "Preload", description: "Подготовленная невидимая production-зона.", color: WORLD_MAP_COLORS.preload, shape: "volume" },
    { id: "map-hero", label: "Hero", description: "Actor bounds и направления.", color: WORLD_MAP_COLORS.hero, shape: "volume" },
    { id: "map-grid", label: "Grid", description: "Сетка cells, рамки страниц и кольцо полной детализации.", color: WORLD_MAP_COLORS.pages, shape: "line" },
    { id: "map-origin", label: "Origin", description: "Оси canonical World origin.", color: WORLD_MAP_COLORS.origin, shape: "line" },
    { id: "map-surface", label: "Surface", description: "Morph height-проекция выбранной страницы.", color: WORLD_MAP_COLORS.surface, shape: "area" },
    { id: "map-zones", label: "Zones", description: "Контуры live-зон выбранного owner (красятся тирами).", color: WORLD_MAP_COLORS.zones, shape: "line" },
    { id: "map-records", label: "Records", description: "Box/schematic-прокси retained records (красятся тирами).", color: WORLD_MAP_COLORS.records, shape: "volume" },
    { id: "map-axis", label: "Axis planes", description: "Полупрозрачные плоскости-перекрестия XYZ через выбранную страницу: видно разбиение документа по трём осям.", color: WORLD_MAP_COLORS.axisY, shape: "area" },
    { id: "map-dock", label: "Dock overlay", description: "Активная Debug-карта Dock проецируется полупрозрачным слоем на 3D-карту; выбор карты — табы Overlay Stack в Quick Panel.", color: WORLD_MAP_COLORS.dockOverlay, shape: "area" },
];

/** Каналы отображения карты: id легенды → boolean-флаг WorldMapConfig. */
const WORLD_MAP_DISPLAY_CHANNELS = {
    "map-hero": "show_hero",
    "map-grid": "show_grid",
    "map-origin": "show_origin",
    "map-surface": "show_surface",
    "map-zones": "show_zones",
    "map-records": "show_records",
    "map-axis": "show_axis_planes",
    "map-dock": "show_dock_overlay",
} as const;

export function createWorldMapRuntimeLegend(
    config: WorldMapConfig,
    onChange?: () => void,
): DebugLegendItem[] {
    return WORLD_MAP_LEGEND.map(item => {
        const displayKey = WORLD_MAP_DISPLAY_CHANNELS[item.id as keyof typeof WORLD_MAP_DISPLAY_CHANNELS];
        if (displayKey) {
            return {
                ...item,
                channel: {
                    isEnabled: () => config[displayKey] === true,
                    setEnabled: (enabled: boolean) => {
                        config[displayKey] = enabled;
                        onChange?.();
                    },
                },
            };
        }
        const tier = item.id.slice("map-".length) as keyof WorldMapConfig["runtime_overlay"];
        return {
            ...item,
            channel: {
                isEnabled: () => config.runtime_overlay[tier] === true,
                setEnabled: (enabled: boolean) => {
                    config.runtime_overlay[tier] = enabled;
                    onChange?.();
                },
            },
        };
    });
}

export const WORLD_RECIPE_INFO: ConfigDescriptionItem[] = [
    {
        name: "Recipe (Рецепт мира)",
        desc: "Документ-рецепт: seeds и параметры детерминированных функций мира плюс старт героя. Хранит параметры, а не пиксели; применяется только через публичные патчи владельцев.",
        bullets: [
            "Capture from world — считывает текущие значения владельцев в рецепт.",
            "Apply to world — v1 применяет IslandField (seed/density/spacing/type); seeds Morph/Grass/Trees подключаются owner-патчами их паспортов, hero start применит live-режим (W2.5).",
            "Рецепт сохраняется (world_recipe_v1) и входит в Project Save.",
        ],
        fieldHelp: false,
    },
    { name: "name", label: "Имя рецепта", desc: "Человеческое имя документа мира; в identity генерации не участвует.", showInInfo: false },
    { name: "terrain", label: "Seed рельефа", desc: "Seed terrain-слоёв MorphMesh (environment.terrain.seed).", showInInfo: false },
    { name: "grass_density", label: "Seed травы", desc: "Seed карты плотности травы (density_map.seed).", showInInfo: false },
    { name: "tree_density", label: "Seed деревьев", desc: "Seed карты плотности деревьев (trees.density_seed).", showInInfo: false },
    { name: "island", label: "Seed островов", desc: "Seed детерминированного hash-размещения IslandField.", showInInfo: false },
    { name: "yaw_deg", label: "Курс героя", desc: "Начальное направление героя/камеры в градусах.", showInInfo: false },
];

export const WORLD_MAP_MONITORS: MonitorListItem[] = [
    { key: "providers", label: "providers" },
    { key: "available_layers", label: "available layers" },
    { key: "retained_records", label: "retained records" },
    { key: "shown_records", label: "shown proxies" },
    { key: "ring_culled", label: "ring dimmed" },
    { key: "preview_proxies", label: "preview proxies" },
    { key: "surface_samples", label: "surface samples" },
    { key: "base_cell_size", label: "base cell", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "document_pages", label: "document pages" },
    { key: "document_cells", label: "document cells" },
    { key: "selected_page", label: "selected page" },
    { key: "document_size_x", label: "document X", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "document_size_y", label: "document Y", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "document_size_z", label: "document Z", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "meters_per_unit", label: "meters / world", format: (v: number) => Number(v || 0).toFixed(4) },
];
