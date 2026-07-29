import type { ConfigDescriptionItem, DebugLegendItem, MonitorListItem } from "../../../../base/tweakpane/TweakpaneTools";
import { CHUNK_TIER_COLORS } from "../WorldField/ChunkTierColors";
import {
    getWorldAuthoredSchematicChannelKey,
    type WorldAuthoredSchematicChannel,
} from "../WorldField/WorldAuthoredSchematicSource";
import {
    WORLD_MAP_REPRESENTATION_LAYER_KEYS,
    type WorldMapConfig,
} from "./WorldMapConfig";
import type { WorldMapOwnerGroupId } from "./WorldMapSchematicLayers";

export const WORLD_MAP_ACCENT = "#58d9ff";

export const WORLD_MAP_COLORS = {
    document: "#203849",
    pages: "#38627b",
    selectedPage: "#58d9ff",
    pageRing: CHUNK_TIER_COLORS.mid,
    baseCells: "#31556a",
    // Цвета тиров — общий токен; локальные HEX запрещены правилом единообразия.
    near: CHUNK_TIER_COLORS.near,
    mid: CHUNK_TIER_COLORS.mid,
    far: CHUNK_TIER_COLORS.far,
    preload: CHUNK_TIER_COLORS.preload,
    hero: "#58d9ff",
    velocity: "#ff7bd5",
    heading: "#fff27a",
    origin: "#d7e4ef",
    zones: "#9fb7c9",
    records: "#c8d8e8",
    // Axis tokens color Document X/Y/Z labels; normal Map has no axis planes.
    axisX: "#ff5a52",
    axisY: "#36d66b",
    axisZ: "#ffd84a",
    landmark: "#ffcf5a",
    dockOverlay: "#d9a9ff",
} as const;

export const WORLD_MAP_INFO: ConfigDescriptionItem[] = [
    {
        name: "Purpose",
        desc: "Read-only редакторская проекция существующего production world. Документ фиксирован в canonical 3D cells и не следует за Hero или Morph focus.",
        fieldHelp: false,
        bullets: [
            "Morph Height / Ground Height Mask / Combined используют весь документ и detail выбранной page/ring без PBR.",
            "Chunks · Map — скрываемая normal Folder topology документа; её D не управляет production residency.",
            "Near/Mid/Far/Preload — отдельная default-off runtime diagnostic, а не границы документа.",
            "Карта не создаёт chunks, physics, textures, models или второй owner lifecycle.",
            "Owner schematic layers читают существующие provider snapshots и реальные source descriptors.",
        ],
    },
];

export const WORLD_MAP_REPRESENTATION_INFO: ConfigDescriptionItem[] = [
    {
        name: "Representation",
        desc: "Authored-слои Map строятся из descriptor registry. Каждая collapsed owner Folder содержит собственные channels, availability и live evidence, не включая production runtime.",
        bullets: [
            "Aggregate D вычисляется из доступных owner Map D и не хранит отдельный master-флаг.",
            "Aggregate legend переиспользует metadata authored sources; unavailable sources не входят в состояние и каскад.",
            "Reset возвращает только descriptor Map D, channel masks и Map-only presentation Morph/Wind.",
        ],
        fieldHelp: false,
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
    { name: "input_owner", label: "Input owner", desc: "Пользовательский выбор содержит только Inspect или Hero. Legacy none мигрирует по выбранной камере и больше не сохраняется.", showInInfo: false },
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
            "D показывает document bounds, page grid, selected page/ring/address и base cells на реальной Y-высоте page.",
            "World Scale и base cell read-only приходят из общего WorldFrame; Hero focus документ не двигает.",
        ],
    },
    { name: "min_cell_x", label: "First cell X", desc: "Canonical индекс первой cell документа по X.", showInInfo: false },
    { name: "min_cell_y", label: "First cell Y", desc: "Canonical индекс первой cell документа по Y.", showInInfo: false },
    { name: "min_cell_z", label: "First cell Z", desc: "Canonical индекс первой cell документа по Z.", showInInfo: false },
    { name: "page_cells", label: "Page cells X / Z", desc: "Общий размер страницы по X и Z в canonical cells.", showInInfo: false },
    { name: "page_cells_y", label: "Page cells Y", desc: "Высота volume-page в canonical cells.", showInInfo: false },
    { name: "pages_x", label: "Pages X", desc: "Число страниц документа по X.", showInInfo: false },
    { name: "pages_y", label: "Pages Y", desc: "Число страниц документа по Y.", showInInfo: false },
    { name: "pages_z", label: "Pages Z", desc: "Число страниц документа по Z.", showInInfo: false },
    { name: "selected_page_x", label: "Selected X", desc: "Активная страница по X; не меняет production focus.", showInInfo: false },
    { name: "selected_page_y", label: "Selected Y", desc: "Активная volume-page и высота XZ slice.", showInInfo: false },
    { name: "selected_page_z", label: "Selected Z", desc: "Активная страница по Z; Morph proxy семплирует её XZ bounds.", showInInfo: false },
    { name: "page_ring_enabled", label: "Detail page ring", desc: "Добавляет соседние XZ pages к detail Morph overview и document trace; это не residency window.", showInInfo: false },
    { name: "page_ring", label: "Ring radius", desc: "Число соседних pages вокруг selected page для detail-проекции.", showInInfo: false },
];

export const WORLD_MAP_SURFACE_INFO: ConfigDescriptionItem[] = [
    {
        name: "Morph Overview",
        desc: "Read-only authored-проекция Morph охватывает весь фиксированный документ и добавляет detail для selected page/ring. Имена, цвета и описания channels приходят от owner source.",
        fieldHelp: false,
    },
    { name: "surface_mode", label: "Mode", desc: "Выбирает композицию Morph overview без создания второго Morph runtime.", showInInfo: false },
    { name: "surface_resolution", label: "Overview resolution", desc: "Число low-resolution samples по стороне для всего authored-документа.", showInInfo: false },
    { name: "surface_detail_resolution", label: "Detail resolution", desc: "Число samples по стороне для selected page и её detail ring.", showInInfo: false },
    { name: "surface_opacity", label: "Opacity", desc: "Прозрачность только Map-owned schematic surface.", showInInfo: false },
    { name: "height_exaggeration", label: "Height scale", desc: "Presentation-only масштаб Y относительно canonical World origin.", showInInfo: false },
];

export type WorldMapOwnerGroupMeta = {
    readonly id: WorldMapOwnerGroupId;
    readonly title: string;
    readonly schematicKey: string;
    readonly info: ConfigDescriptionItem[];
    readonly defaultDebugEnabled: boolean;
};

const ownerInfo = (
    name: string,
    desc: string,
    bullets: readonly string[] = [],
): ConfigDescriptionItem[] => [{
    name,
    desc,
    bullets: [...bullets],
    fieldHelp: false,
}];

export const WORLD_MAP_OWNER_GROUP_META: Readonly<Record<string, WorldMapOwnerGroupMeta>> = {
    morph: {
        id: "morph",
        title: "Morph",
        schematicKey: WORLD_MAP_REPRESENTATION_LAYER_KEYS.morph,
        info: WORLD_MAP_SURFACE_INFO,
        defaultDebugEnabled: true,
    },
    grass: {
        id: "grass",
        title: "Grass",
        schematicKey: WORLD_MAP_REPRESENTATION_LAYER_KEYS.grass,
        info: ownerInfo(
            "Grass · Map schematic",
            "Map читает bounded authored source владельца. Renderer, production config и owner D остаются независимыми.",
        ),
        defaultDebugEnabled: true,
    },
    objects: {
        id: "objects",
        title: "Objects",
        schematicKey: WORLD_MAP_REPRESENTATION_LAYER_KEYS.objects,
        info: ownerInfo(
            "Objects · Map schematic",
            "Map читает bounded authored channels Objects без второго record renderer.",
            ["Canonical 2D view записей Surface Objects остаётся в DebugMapDock."],
        ),
        defaultDebugEnabled: true,
    },
    trees: {
        id: "trees",
        title: "Trees",
        schematicKey: WORLD_MAP_REPRESENTATION_LAYER_KEYS.trees,
        info: ownerInfo(
            "Trees · Map schematic",
            "Map читает bounded authored source Trees без загрузки GLTF, textures и второго lifecycle.",
            ["Canonical 2D view записей Trees остаётся в DebugMapDock."],
        ),
        defaultDebugEnabled: true,
    },
    wind: {
        id: "wind",
        title: "Wind",
        schematicKey: WORLD_MAP_REPRESENTATION_LAYER_KEYS.wind,
        info: ownerInfo(
            "Wind · Map schematic",
            "Map Authored публикует фиксированные bounds Ground/Mid/Sky и отдельный optional Vectors channel. Это один из четырёх независимых каналов Wind и он не включает остальные.",
            [
                "Map Authored — текущая authored-проекция документа: 36 внешних рёбер Ground/Mid/Sky и optional bounded Vectors.",
                "Chunks D — production planned/residency trace Region Grid; Map Authored его не вызывает и не заменяет.",
                "Scene Vectors D — отдельный owner debug sampler в игровой сцене; его D не связан с Map D/Vectors.",
                "Wind Particles — production GPU pool частиц; Map D не включает, не выключает и не перенастраивает его.",
            ],
        ),
        defaultDebugEnabled: true,
    },
    islands: {
        id: "islands",
        title: "Islands",
        schematicKey: WORLD_MAP_REPRESENTATION_LAYER_KEYS.islands,
        info: ownerInfo(
            "Islands · Map schematic",
            "Map читает deterministic authored volumes Islands, не создаёт острова и не управляет их production residency.",
        ),
        defaultDebugEnabled: true,
    },
    cloud: {
        id: "cloud",
        title: "Cloud",
        schematicKey: WORLD_MAP_REPRESENTATION_LAYER_KEYS.cloud,
        info: ownerInfo(
            "Cloud · Map schematic",
            "CloudField остаётся fullscreen_field. Пока bounded authored source не опубликован, Map D disabled с точной причиной; fake geometry не создаётся.",
        ),
        defaultDebugEnabled: false,
    },
};

const worldMapLegendColor = (color: WorldAuthoredSchematicChannel["color"]) => {
    if (typeof color === "string") return color;
    const normalized = Math.max(0, Math.min(0xffffff, Math.round(color)));
    return `#${normalized.toString(16).padStart(6, "0")}`;
};

/**
 * Builds the Map legend directly from owner source metadata. Missing mask keys
 * are seeded once in the existing config object so Tweakpane bindings never
 * point at a replacement object.
 */
export function createWorldMapOwnerLegend({
    ownerId,
    layerId,
    channels,
    config,
    onChange,
}: {
    ownerId: string;
    layerId: string;
    channels: readonly WorldAuthoredSchematicChannel[];
    config: WorldMapConfig;
    onChange?: () => void;
}): DebugLegendItem[] {
    return channels.map((sourceChannel) => {
        const key = getWorldAuthoredSchematicChannelKey(ownerId, layerId, sourceChannel.id);
        if (typeof config.schematic_channels[key] !== "boolean") {
            config.schematic_channels[key] = sourceChannel.defaultEnabled;
        }
        return {
            id: key,
            label: sourceChannel.label,
            description: sourceChannel.description,
            color: worldMapLegendColor(sourceChannel.color),
            shape: sourceChannel.shape === "vector" ? "line" : sourceChannel.shape,
            channel: {
                isEnabled: () => config.schematic_channels[key] === true,
                setEnabled: (enabled: boolean) => {
                    config.schematic_channels[key] = enabled;
                    onChange?.();
                },
            },
        };
    });
}

export const WORLD_MAP_RUNTIME_INFO: ConfigDescriptionItem[] = [
    {
        name: "Runtime overlay",
        desc: "Default-off production residency windows и retained-record markers. Они диагностируют runtime и не являются authored owner layers.",
        fieldHelp: false,
    },
    { name: "selected_layer", label: "Owner", desc: "Фильтрует record proxy и выбирает owner live-зон.", showInInfo: false },
    { name: "record_limit", label: "Marker limit", desc: "Общий предел pooled diagnostic markers; production records не меняются.", showInInfo: false },
];

export const WORLD_MAP_DISPLAY_INFO: ConfigDescriptionItem[] = [
    {
        name: "Display",
        desc: "Map-only visibility и presentation authored-слоёв. Эти controls никогда не включают и не перенастраивают production owner.",
        fieldHelp: false,
        bullets: [
            "Show disabled layers показывает доступный deterministic source в muted-виде и не обходит unavailable source.",
            "Layer stack назначает один компактный slot каждому available + включённому authored owner; все его datum kinds и channels получают один Y-offset.",
            "Layer lift поднимает всю authored-группу, Layer spacing разделяет Morph, Grass, Objects, Trees, Wind, Islands и будущих bounded owners.",
            "Layer stack Off удаляет lift/spacing offsets и возвращает точные authored XYZ.",
        ],
    },
    { name: "layer_stack_enabled", label: "Layer stack", desc: "Включает owner-level presentation slots; Off возвращает authored XYZ без lift/spacing.", showInInfo: false },
    { name: "layer_lift_cells", label: "Layer lift", desc: "Общий подъём authored-группы в canonical base cells при включённом stack.", showInInfo: false },
    { name: "layer_spacing_cells", label: "Layer spacing", desc: "Расстояние между компактными effective owner slots в canonical base cells.", showInInfo: false },
    { name: "refresh_interval_s", label: "Refresh", desc: "Интервал bounded read-only resampling; Hero proxy может обновляться отдельно.", showInInfo: false },
];

export const WORLD_MAP_DOCUMENT_TRACE_LEGEND: DebugLegendItem[] = [
    { id: "map-document-bounds", label: "Document bounds", description: "Неподвижный authored XYZ AABB всего документа.", color: WORLD_MAP_COLORS.document, shape: "volume" },
    { id: "map-page-grid", label: "Page grid", description: "XYZ-разбиение документа на pages с реальной page-height/Y.", color: WORLD_MAP_COLORS.pages, shape: "line" },
    { id: "map-selected-page", label: "Selected page", description: "Точный AABB и клеточные грани выбранной XYZ page.", color: WORLD_MAP_COLORS.selectedPage, shape: "volume" },
    { id: "map-page-ring", label: "Page ring", description: "XZ-кольцо detail вокруг selected page; не residency window.", color: WORLD_MAP_COLORS.pageRing, shape: "line" },
    { id: "map-page-address", label: "Page address", description: "XYZ page address и canonical first-cell address в monitor.", color: WORLD_MAP_COLORS.selectedPage, shape: "point" },
    { id: "map-base-cells", label: "Base cells", description: "Canonical base-cell XZ grid на фактической высоте выбранной page.", color: WORLD_MAP_COLORS.baseCells, shape: "line" },
    { id: "map-world-cells", label: "World cells", description: "Мировая клеточная сетка внутри страниц: бледные линии клеток, canonical клетка героя и модуляция линий по близости героя. Default-off.", color: WORLD_MAP_COLORS.baseCells, shape: "line" },
    { id: "map-origin", label: "World origin", description: "Canonical World origin; axis planes в обычной Map отсутствуют.", color: WORLD_MAP_COLORS.origin, shape: "line" },
];

export const WORLD_MAP_RUNTIME_LEGEND: DebugLegendItem[] = [
    { id: "map-near", label: "Near", description: "Ближняя production-зона.", color: WORLD_MAP_COLORS.near, shape: "volume" },
    { id: "map-mid", label: "Mid", description: "Средняя production-зона.", color: WORLD_MAP_COLORS.mid, shape: "volume" },
    { id: "map-far", label: "Far", description: "Дальняя production-зона.", color: WORLD_MAP_COLORS.far, shape: "volume" },
    { id: "map-preload", label: "Preload", description: "Подготовленная невидимая production-зона.", color: WORLD_MAP_COLORS.preload, shape: "volume" },
    { id: "map-zones", label: "Zones", description: "Контуры live-зон выбранного owner (красятся тирами).", color: WORLD_MAP_COLORS.zones, shape: "line" },
    { id: "map-records", label: "Records", description: "Отдельные diagnostic markers retained records; не authored preview. Яркость маркера кодирует стадию record: retained (тусклый) → prepared (средний) → submitted (полный).", color: WORLD_MAP_COLORS.records, shape: "point" },
];

export const WORLD_MAP_LEGEND: DebugLegendItem[] = [
    ...WORLD_MAP_DOCUMENT_TRACE_LEGEND,
    ...WORLD_MAP_RUNTIME_LEGEND,
    { id: "map-hero", label: "Hero", description: "Отдельный actor marker по canonical/unwrapped Hero-адресу (ProductionFocus): в WORLD_SCROLL маркер движется по неподвижной карте при неподвижном scene-Hero.", color: WORLD_MAP_COLORS.hero, shape: "volume" },
    { id: "map-landmark", label: "Landmark", description: "Canonical authored AABB и page membership одного shared descriptor.", color: WORLD_MAP_COLORS.landmark, shape: "volume" },
    { id: "map-dock", label: "Dock overlay", description: "Активная Debug-карта Dock проецируется полупрозрачным слоем на 3D-карту; выбор карты — табы Overlay Stack в Quick Panel.", color: WORLD_MAP_COLORS.dockOverlay, shape: "area" },
];

const WORLD_MAP_DOCUMENT_TRACE_CHANNELS = {
    "map-document-bounds": "bounds",
    "map-page-grid": "page_grid",
    "map-selected-page": "selected_page",
    "map-page-ring": "page_ring",
    "map-page-address": "page_address",
    "map-base-cells": "base_cells",
    "map-world-cells": "world_cells",
    "map-origin": "origin",
} as const;

export function createWorldMapDocumentLegend(
    config: WorldMapConfig,
    onChange?: () => void,
): DebugLegendItem[] {
    return WORLD_MAP_DOCUMENT_TRACE_LEGEND.map((item) => {
        const key = WORLD_MAP_DOCUMENT_TRACE_CHANNELS[item.id as keyof typeof WORLD_MAP_DOCUMENT_TRACE_CHANNELS];
        return {
            ...item,
            channel: {
                isEnabled: () => config.document_trace[key] === true,
                setEnabled: (enabled: boolean) => {
                    config.document_trace[key] = enabled;
                    onChange?.();
                },
            },
        };
    });
}

const WORLD_MAP_RUNTIME_CHANNELS = {
    "map-zones": "show_zones",
    "map-records": "show_records",
} as const;

export function createWorldMapRuntimeLegend(
    config: WorldMapConfig,
    onChange?: () => void,
): DebugLegendItem[] {
    return WORLD_MAP_RUNTIME_LEGEND.map(item => {
        const displayKey = WORLD_MAP_RUNTIME_CHANNELS[item.id as keyof typeof WORLD_MAP_RUNTIME_CHANNELS];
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
            "Рецепт сохраняется (world_recipe) и входит в Project Save.",
        ],
        fieldHelp: false,
    },
    { name: "name", label: "Recipe name", desc: "Человеческое имя документа мира; в identity генерации не участвует.", showInInfo: false },
    { name: "terrain", label: "Seed рельефа", desc: "Seed terrain-слоёв MorphMesh (environment.terrain.seed).", showInInfo: false },
    { name: "grass_density", label: "Seed травы", desc: "Seed карты плотности травы (density_map.seed).", showInInfo: false },
    { name: "tree_density", label: "Seed деревьев", desc: "Seed карты плотности деревьев (trees.density_seed).", showInInfo: false },
    { name: "island", label: "Seed островов", desc: "Seed детерминированного hash-размещения IslandField.", showInInfo: false },
    { name: "yaw_deg", label: "Hero heading", desc: "Начальное направление героя/камеры в градусах.", showInInfo: false },
];

export const WORLD_MAP_MONITORS: MonitorListItem[] = [
    { key: "providers", label: "providers" },
    { key: "available_layers", label: "available layers" },
    { key: "retained_records", label: "retained records" },
    { key: "prepared_records", label: "prepared records" },
    { key: "submitted_records", label: "submitted records" },
    { key: "shown_records", label: "shown proxies" },
    { key: "ring_culled", label: "ring dimmed" },
    { key: "representation_layers", label: "representation layers" },
    { key: "schematic_available", label: "schematic available" },
    { key: "schematic_shown", label: "schematic shown" },
    { key: "schematic_edges", label: "schematic edge instances" },
    { key: "schematic_vectors", label: "schematic vector instances" },
    { key: "surface_samples", label: "surface samples" },
    { key: "surface_status", label: "Morph overview" },
    { key: "base_cell_size", label: "base cell", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "document_pages", label: "document pages" },
    { key: "document_cells", label: "document cells" },
    { key: "selected_page", label: "selected page" },
    { key: "selected_page_address", label: "page address" },
    { key: "selected_page_height", label: "page Y / height" },
    { key: "landmark_id", label: "landmark id" },
    { key: "landmark_archetype", label: "archetype id" },
    { key: "landmark_position", label: "authored XYZ" },
    { key: "landmark_aabb", label: "authored AABB" },
    { key: "landmark_page", label: "landmark page" },
    { key: "landmark_membership", label: "AABB membership" },
    { key: "document_size_x", label: "document X", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "document_size_y", label: "document Y", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "document_size_z", label: "document Z", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "meters_per_unit", label: "meters / world", format: (v: number) => Number(v || 0).toFixed(4) },
];
