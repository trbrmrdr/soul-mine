import type {
    ConfigDescriptionItem,
    DebugLegendItem,
    MonitorListItem,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import type { WorldWindConfig, WorldWindConsumerId } from "./WorldWindConfig";
import { CHUNK_TIER_COLORS } from "../WorldField/ChunkTierColors";

const group = (
    name: string,
    desc: string,
    bullets?: readonly string[],
): ConfigDescriptionItem => ({
    name,
    desc,
    bullets,
    fieldHelp: false,
});

const field = (
    name: string,
    label: string,
    desc: string,
    bullets?: readonly string[],
): ConfigDescriptionItem => ({
    name,
    label,
    desc,
    bullets,
    showInInfo: false,
});

export const WORLD_WIND_GUI = {
    folder: "0.2 Wind",
    accent: "#006b78",
    base: "Base Air",
    gust: "Gusts",
    noise: "Volume Noise",
    density: "Density",
    verticalProfiles: "Height Layers",
    surfaceProfile: "Ground / Surface",
    airProfile: "Free Air",
    cloudProfile: "Cloud Slab",
    consumers: "Consumers & Sync",
    visualization: "Wind Particles",
    particleFieldResponse: "Field Response",
    particleRendering: "Rendering",
    particleIndicators: "Flow Indicators",
    particleLifecycle: "Lifecycle",
    particleSpatial: "Legacy Slab · Migration",
    particleAppearanceBudget: "Appearance & Budget",
    regionGrid: "Region Grid",
    regionWorldGrid: "World Grid",
    regionResidency: "Residency",
    regionDebug: "Debug Display",
    regionGround: "Ground Region",
    regionMid: "Mid Region",
    regionSky: "Sky Region",
    debug: "Debug Views",
    debugSampleDomain: "Debug Sampling",
    sceneVectors: "Scene Vectors",
    mapDensity: "Wind Density Map",
    mapVectors: "Wind Vectors Map",
    runtime: "Runtime",
} as const;

export const WORLD_WIND_LAYOUT_MODE_OPTIONS = {
    "Region Grid": "world_regions_v1",
    "Legacy Slab": "legacy_slab",
} as const;

export const WORLD_WIND_REGION_COVERAGE_OPTIONS = {
    "World Stratum": "world_stratum",
    Bounded: "bounded",
} as const;

export const WORLD_WIND_REGION_OPTIONS = {
    Ground: "ground",
    Mid: "mid",
    Sky: "sky",
} as const;

export const WORLD_WIND_REGION_PROFILE_OPTIONS = {
    Ground: "ground",
    Mid: "mid",
    Sky: "sky",
} as const;

export const WORLD_WIND_REGION_COLOR_BY_OPTIONS = {
    Region: "region",
    Profile: "profile",
    Residency: "residency",
} as const;

export const WORLD_WIND_REGION_SAMPLE_COLOR_BY_OPTIONS = {
    Appearance: "appearance",
    Region: "region",
    "Physical Domain": "physical_domain",
    Residency: "residency",
    Strength: "strength",
    Density: "density",
} as const;

export const WORLD_WIND_REGION_DEPTH_MODE_OPTIONS = {
    Scene: "scene",
    "X-Ray": "xray",
    "Depth Aware": "depth_aware",
} as const;

export const WORLD_WIND_CONSUMER_MODE_OPTIONS = {
    Off: "off",
    Local: "local",
    World: "world",
    Blend: "blend",
} as const;

export const WORLD_WIND_DENSITY_MODE_OPTIONS = {
    Ignore: "ignore",
    Blend: "blend",
    Multiply: "multiply",
} as const;

export const WORLD_WIND_VISUALIZATION_MODE_OPTIONS = {
    Particles: "particles",
    Vectors: "vectors",
    Both: "both",
} as const;

export const WORLD_WIND_VISUALIZATION_QUALITY_OPTIONS = {
    Low: "low",
    Balanced: "balanced",
    High: "high",
    Custom: "custom",
} as const;

export const WORLD_WIND_PARTICLE_SHAPE_OPTIONS = {
    Points: "points",
    Triangles: "triangles",
    Streaks: "streaks",
} as const;

export const WORLD_WIND_PARTICLE_PRESENTATION_OPTIONS = {
    Tracers: "tracers",
    Density: "density",
    Hybrid: "hybrid",
} as const;

export const WORLD_WIND_PARTICLE_RENDER_STYLE_OPTIONS = {
    Classic: "classic",
    "Lit Orbs": "lit_orbs",
} as const;

export const WORLD_WIND_PARTICLE_ANCHOR_OPTIONS = {
    Hero: "hero",
    Camera: "camera",
} as const;

export const WORLD_WIND_HEIGHT_REFERENCE_OPTIONS = {
    "World Field Y=0": "world_field",
    "Anchor Y (Legacy)": "anchor_legacy",
} as const;

export const WORLD_WIND_PARTICLE_SIZE_SPACE_OPTIONS = {
    "World (Perspective)": "world",
    "Screen (Legacy)": "screen",
} as const;

export const WORLD_WIND_SCENE_DEPTH_MODE_OPTIONS = {
    Scene: "scene",
    "X-Ray": "xray",
} as const;

export const WORLD_WIND_SCENE_SCOPE_OPTIONS = {
    Slice: "slice",
    "All Regions": "all_regions",
    "Resident Cells": "resident_cells",
} as const;

export const WORLD_WIND_DEBUG_SOURCE_OPTIONS = {
    Base: "base",
    "Components · Gust / Noise / Density": "volume",
    Resolved: "resolved",
    Difference: "difference",
} as const;

export const WORLD_WIND_DEBUG_SLICE_OPTIONS = {
    Ground: "ground",
    Hero: "hero",
    Cloud: "cloud",
    Custom: "custom",
} as const;

export const WORLD_WIND_DEBUG_COLORS = {
    base: "#63c9ff",
    gust: "#ffd166",
    noise: "#c792ff",
    density: "#70e39a",
    resolved: "#fff0a6",
    difference: "#ff7b72",
} as const;

export const WORLD_WIND_BRANCH_COLORS = {
    sky: "#8bd7ff",
    ground: "#76d275",
    character: "#ff9b73",
    vegetation: "#b8db68",
    particles: "#c99cff",
} as const;

/** Палитра семплируемых физических доменов Surface / Free Air / Cloud. */
export const WORLD_WIND_HEIGHT_LAYER_COLORS = {
    surface: "#70e39a",
    air: "#63c9ff",
    cloud: "#c792ff",
} as const;

/** Палитра назначенных профилей Ground / Mid / Sky, независимая от Region и Domain. */
export const WORLD_WIND_REGION_PROFILE_COLORS = {
    ground: "#f5a742",
    mid: "#34d1bf",
    sky: "#b58cff",
} as const;

/** Shared Region Grid palette for the world trace, legends and owner GUI. */
export const WORLD_WIND_REGION_COLORS = {
    ground: "#ff5c7a",
    mid: "#4f6fff",
    sky: "#ff6fd8",
    near: CHUNK_TIER_COLORS.near,
    midResidency: CHUNK_TIER_COLORS.mid,
    far: CHUNK_TIER_COLORS.far,
    preload: CHUNK_TIER_COLORS.preload,
    planned: "#5f6b7a",
    focus: "#ffffff",
    origin: "#ffffff",
} as const;

/** Отдельные scalar-палитры: цвет не выдаётся за идентификатор Region или Domain. */
export const WORLD_WIND_SAMPLE_STRENGTH_COLORS = {
    low: WORLD_WIND_DEBUG_COLORS.base,
    high: WORLD_WIND_DEBUG_COLORS.resolved,
} as const;

export const WORLD_WIND_SAMPLE_DENSITY_COLORS = {
    sparse: WORLD_WIND_REGION_COLORS.preload,
    dense: WORLD_WIND_DEBUG_COLORS.density,
} as const;

export type WorldWindBranchTabMeta = {
    id: "sky" | "ground" | "character" | "vegetation";
    title: string;
    description: string;
    color: string;
    consumers: readonly WorldWindConsumerId[];
};

/** Stable order for a LOD-like tab projection in Consumers & Sync. */
export const WORLD_WIND_BRANCH_TABS: readonly WorldWindBranchTabMeta[] = [
    {
        id: "sky",
        title: "Sky",
        description: "Cloud advection and high-altitude response.",
        color: WORLD_WIND_BRANCH_COLORS.sky,
        consumers: ["cloud"],
    },
    {
        id: "ground",
        title: "Ground",
        description: "Grass and WorldMesh surface response.",
        color: WORLD_WIND_BRANCH_COLORS.ground,
        consumers: ["grass", "surface"],
    },
    {
        id: "character",
        title: "Character",
        description: "Spirit and character-attached visual response.",
        color: WORLD_WIND_BRANCH_COLORS.character,
        consumers: ["spirit"],
    },
    {
        id: "vegetation",
        title: "Trees",
        description: "Reserved adapter; current tree rendering remains unchanged.",
        color: WORLD_WIND_BRANCH_COLORS.vegetation,
        consumers: ["trees"],
    },
] as const;

const WORLD_WIND_DEBUG_LEGEND_BASE: readonly DebugLegendItem[] = [
    {
        id: "wind_base",
        label: "Base",
        description: "Постоянный направленный поток Base Air.",
        color: WORLD_WIND_DEBUG_COLORS.base,
        shape: "line",
    },
    {
        id: "wind_gust",
        label: "Gust",
        description: "Крупномасштабное усиление или ослабление базового потока.",
        color: WORLD_WIND_DEBUG_COLORS.gust,
        shape: "line",
    },
    {
        id: "wind_noise",
        label: "Volume noise",
        description: "Трёхмерное боковое и вертикальное отклонение потока.",
        color: WORLD_WIND_DEBUG_COLORS.noise,
        shape: "line",
    },
    {
        id: "wind_density",
        label: "Density",
        description: "Изменение вектора после procedural/WorldMesh density mask.",
        color: WORLD_WIND_DEBUG_COLORS.density,
        shape: "line",
    },
    {
        id: "wind_resolved",
        label: "Resolved",
        description: "Итоговая сумма Base + Gust + Noise + Density.",
        color: WORLD_WIND_DEBUG_COLORS.resolved,
        shape: "line",
    },
    {
        id: "wind_difference",
        label: "Difference",
        description: "Объёмная добавка Resolved − Base: Gust + Noise + Density.",
        color: WORLD_WIND_DEBUG_COLORS.difference,
        shape: "line",
    },
] as const;

/** Scene legend follows the source selector instead of advertising inactive colors. */
export function createWorldWindSceneDebugLegend(
    config: WorldWindConfig,
): readonly DebugLegendItem[] {
    const debug = config.debug;
    const sourceLegend = WORLD_WIND_DEBUG_LEGEND_BASE.map((item) => ({
        ...item,
        visible: () => {
            if (config.region_grid.debug.sample_color_by !== "appearance") return false;
            if (debug.source === "volume") {
                return item.id === "wind_gust"
                    || item.id === "wind_noise"
                    || item.id === "wind_density";
            }
            if (debug.source === "base") return item.id === "wind_base";
            if (debug.source === "difference") return item.id === "wind_difference";
            return item.id === "wind_resolved";
        },
    }));
    const semanticLegend = createWorldWindSampleColorLegend(config)
        .filter((item) => !item.id.startsWith("wind_sample_appearance_"))
        .map((item) => ({
            ...item,
            id: `scene_${item.id}`,
            shape: "line" as const,
        }));
    return [...sourceLegend, ...semanticLegend];
}

export const WORLD_WIND_MAP_DENSITY_LEGEND: readonly DebugLegendItem[] = [{
    id: "wind_map_density_particles",
    label: "Wind density",
    description: "Детерминированные точки показывают реальную density01 выбранного среза World Wind.",
    color: WORLD_WIND_DEBUG_COLORS.density,
    shape: "point",
}];

function getWorldWindDebugSourceColor(source: WorldWindConfig["debug"]["source"]) {
    if (source === "base") return WORLD_WIND_DEBUG_COLORS.base;
    if (source === "volume") return WORLD_WIND_DEBUG_COLORS.noise;
    if (source === "difference") return WORLD_WIND_DEBUG_COLORS.difference;
    return WORLD_WIND_DEBUG_COLORS.resolved;
}

/** Map renderer and legend read the same source-dependent color token. */
export function createWorldWindMapVectorLegend(
    debug: WorldWindConfig["debug"],
): readonly DebugLegendItem[] {
    return [{
        id: "wind_map_vectors",
        label: "Wind vectors",
        description: "Направление и сила выбранного Base/Volume/Resolved/Difference channel на карте.",
        color: () => getWorldWindDebugSourceColor(debug.source),
        shape: "line",
    }];
}

export const WORLD_WIND_BRANCH_LEGEND: readonly DebugLegendItem[] = WORLD_WIND_BRANCH_TABS.map((tab) => ({
    id: `wind_branch_${tab.id}`,
    label: tab.title,
    description: tab.description,
    color: tab.color,
    shape: "line" as const,
}));

/**
 * Цвета samples отделены от planned bounds и residency boxes.
 * Легенда одновременно показывает только палитру, выбранную sample_color_by.
 */
export function createWorldWindSampleColorLegend(
    config: WorldWindConfig,
): readonly DebugLegendItem[] {
    const debug = config.region_grid.debug;
    const visible = (mode: WorldWindConfig["region_grid"]["debug"]["sample_color_by"]) => (
        () => debug.sample_color_by === mode
    );
    return [
        {
            id: "wind_sample_appearance_low",
            label: "Appearance low",
            description: "Нижний художественный цвет Wind Particles; не обозначает слой или residency.",
            color: () => config.visualization.color_low,
            shape: "point",
            visible: visible("appearance"),
        },
        {
            id: "wind_sample_appearance_high",
            label: "Appearance high",
            description: "Верхний художественный цвет Wind Particles; не обозначает слой или residency.",
            color: () => config.visualization.color_high,
            shape: "point",
            visible: visible("appearance"),
        },
        {
            id: "wind_sample_region_ground",
            label: "Sample Ground",
            description: "Sample принадлежит Ground Region по stable region owner.",
            color: WORLD_WIND_REGION_COLORS.ground,
            shape: "point",
            visible: visible("region"),
        },
        {
            id: "wind_sample_region_mid",
            label: "Sample Mid",
            description: "Sample принадлежит Mid Region по stable region owner.",
            color: WORLD_WIND_REGION_COLORS.mid,
            shape: "point",
            visible: visible("region"),
        },
        {
            id: "wind_sample_region_sky",
            label: "Sample Sky",
            description: "Sample принадлежит Sky Region по stable region owner.",
            color: WORLD_WIND_REGION_COLORS.sky,
            shape: "point",
            visible: visible("region"),
        },
        {
            id: "wind_sample_domain_surface",
            label: "Physical Surface",
            description: "Фактический Surface weight из terrain-relative height sampling.",
            color: WORLD_WIND_HEIGHT_LAYER_COLORS.surface,
            shape: "point",
            visible: visible("physical_domain"),
        },
        {
            id: "wind_sample_domain_air",
            label: "Physical Air",
            description: "Фактический свободный Air weight в точке sample.",
            color: WORLD_WIND_HEIGHT_LAYER_COLORS.air,
            shape: "point",
            visible: visible("physical_domain"),
        },
        {
            id: "wind_sample_domain_cloud",
            label: "Physical Cloud",
            description: "Фактический Cloud weight относительно реальных границ CloudField.",
            color: WORLD_WIND_HEIGHT_LAYER_COLORS.cloud,
            shape: "point",
            visible: visible("physical_domain"),
        },
        {
            id: "wind_sample_residency_near",
            label: "Sample Near",
            description: "Sample находится в ближайшей XYZ residency-зоне.",
            color: WORLD_WIND_REGION_COLORS.near,
            shape: "point",
            visible: visible("residency"),
        },
        {
            id: "wind_sample_residency_mid",
            label: "Sample Mid LOD",
            description: "Sample находится в средней XYZ residency-зоне.",
            color: WORLD_WIND_REGION_COLORS.midResidency,
            shape: "point",
            visible: visible("residency"),
        },
        {
            id: "wind_sample_residency_far",
            label: "Sample Far",
            description: "Sample находится в дальней видимой XYZ residency-зоне.",
            color: WORLD_WIND_REGION_COLORS.far,
            shape: "point",
            visible: visible("residency"),
        },
        {
            id: "wind_sample_residency_preload",
            label: "Sample Preload",
            description: "Resident/prepared Preload-клетка; она ещё не входит в видимый Far draw.",
            color: WORLD_WIND_REGION_COLORS.preload,
            shape: "point",
            visible: visible("residency"),
        },
        {
            id: "wind_sample_strength_low",
            label: "Strength low",
            description: "Низкий strength01 выбранного wind sample.",
            color: WORLD_WIND_SAMPLE_STRENGTH_COLORS.low,
            shape: "point",
            visible: visible("strength"),
        },
        {
            id: "wind_sample_strength_high",
            label: "Strength high",
            description: "Высокий strength01 выбранного wind sample.",
            color: WORLD_WIND_SAMPLE_STRENGTH_COLORS.high,
            shape: "point",
            visible: visible("strength"),
        },
        {
            id: "wind_sample_density_sparse",
            label: "Density sparse",
            description: "Низкий density01; размер точки при этом не кодирует плотность.",
            color: WORLD_WIND_SAMPLE_DENSITY_COLORS.sparse,
            shape: "point",
            visible: visible("density"),
        },
        {
            id: "wind_sample_density_dense",
            label: "Density dense",
            description: "Высокий density01; в Density presentation он дополнительно читается по числу точек.",
            color: WORLD_WIND_SAMPLE_DENSITY_COLORS.dense,
            shape: "point",
            visible: visible("density"),
        },
    ];
}

/**
 * Region trace legend reads the same saved channel flags as the renderer.
 * Color modes are mutually exclusive views of one trace, not independent physics.
 */
export function createWorldWindRegionGridLegend(
    config: WorldWindConfig,
    onChannelChange?: () => void,
): readonly DebugLegendItem[] {
    const debug = config.region_grid.debug;
    const plannedChannel = {
        isEnabled: () => debug.show_planned,
        setEnabled: (enabled: boolean) => {
            if (debug.show_planned === enabled) return;
            debug.show_planned = enabled;
            onChannelChange?.();
        },
    };
    const residencyChannel = {
        isEnabled: () => debug.show_residency_cells,
        setEnabled: (enabled: boolean) => {
            if (debug.show_residency_cells === enabled && debug.show_residency === enabled) return;
            debug.show_residency_cells = enabled;
            debug.show_residency = enabled;
            onChannelChange?.();
        },
    };
    const focusChannel = {
        isEnabled: () => debug.show_focus_cell,
        setEnabled: (enabled: boolean) => {
            if (debug.show_focus_cell === enabled) return;
            debug.show_focus_cell = enabled;
            onChannelChange?.();
        },
    };
    const originChannel = {
        isEnabled: () => debug.show_origin,
        setEnabled: (enabled: boolean) => {
            if (debug.show_origin === enabled) return;
            debug.show_origin = enabled;
            onChannelChange?.();
        },
    };
    const traceLegend: DebugLegendItem[] = [
        {
            id: "wind_region_ground",
            label: "Ground",
            description: "Фиксированные planned bounds Ground Region в мировой кубической решётке.",
            color: WORLD_WIND_REGION_COLORS.ground,
            shape: "volume",
            visible: () => debug.color_by === "region",
            channel: plannedChannel,
        },
        {
            id: "wind_region_mid",
            label: "Mid",
            description: "Фиксированные planned bounds Mid Region в мировой кубической решётке.",
            color: WORLD_WIND_REGION_COLORS.mid,
            shape: "volume",
            visible: () => debug.color_by === "region",
            channel: plannedChannel,
        },
        {
            id: "wind_region_sky",
            label: "Sky",
            description: "Фиксированные planned bounds Sky Region в мировой кубической решётке.",
            color: WORLD_WIND_REGION_COLORS.sky,
            shape: "volume",
            visible: () => debug.color_by === "region",
            channel: plannedChannel,
        },
        {
            id: "wind_region_ground_profile",
            label: "Ground profile",
            description: "Назначенный профиль Ground; один профиль может использоваться несколькими Region records.",
            color: WORLD_WIND_REGION_PROFILE_COLORS.ground,
            shape: "volume",
            visible: () => debug.color_by === "profile",
            channel: plannedChannel,
        },
        {
            id: "wind_region_mid_profile",
            label: "Mid profile",
            description: "Назначенный профиль Mid; это metadata региона, а не физическая карта высоты.",
            color: WORLD_WIND_REGION_PROFILE_COLORS.mid,
            shape: "volume",
            visible: () => debug.color_by === "profile",
            channel: plannedChannel,
        },
        {
            id: "wind_region_sky_profile",
            label: "Sky profile",
            description: "Назначенный профиль Sky; реальные CloudField bounds остаются отдельным Physical Domain.",
            color: WORLD_WIND_REGION_PROFILE_COLORS.sky,
            shape: "volume",
            visible: () => debug.color_by === "profile",
            channel: plannedChannel,
        },
        {
            id: "wind_region_planned_bounds",
            label: "Planned bounds",
            description: "Нейтральные fixed planned bounds; не обозначают фактическую resident/prepared Preload-зону.",
            color: WORLD_WIND_REGION_COLORS.planned,
            shape: "volume",
            visible: () => debug.color_by === "residency",
            channel: plannedChannel,
        },
        {
            id: "wind_region_near",
            label: "Near",
            description: "Ближайшие к focus XYZ-клетки активной residency.",
            color: WORLD_WIND_REGION_COLORS.near,
            shape: "volume",
            visible: () => debug.color_by === "residency",
            channel: residencyChannel,
        },
        {
            id: "wind_region_mid_residency",
            label: "Mid",
            description: "Средняя XYZ-зона активной residency.",
            color: WORLD_WIND_REGION_COLORS.midResidency,
            shape: "volume",
            visible: () => debug.color_by === "residency",
            channel: residencyChannel,
        },
        {
            id: "wind_region_far",
            label: "Far",
            description: "Дальняя видимая XYZ-зона resident particle pool.",
            color: WORLD_WIND_REGION_COLORS.far,
            shape: "volume",
            visible: () => debug.color_by === "residency",
            channel: residencyChannel,
        },
        {
            id: "wind_region_preload",
            label: "Preload",
            description: "Resident/prepared XYZ-зона перед Far, включая swept path быстрого пролёта.",
            color: WORLD_WIND_REGION_COLORS.preload,
            shape: "volume",
            visible: () => debug.color_by === "residency",
            channel: residencyChannel,
        },
        {
            id: "wind_region_focus_cell",
            label: "Focus cell",
            description: "Текущая global XYZ-клетка Hero/Camera, относительно которой считаются residency-окна.",
            color: WORLD_WIND_REGION_COLORS.focus,
            shape: "volume",
            channel: focusChannel,
        },
        {
            id: "wind_region_origin",
            label: "World origin",
            description: "Неподвижный origin общей WorldVolumeGrid; он не следует за Hero или Camera.",
            color: WORLD_WIND_REGION_COLORS.origin,
            shape: "point",
            channel: originChannel,
        },
    ];
    return [...traceLegend, ...createWorldWindSampleColorLegend(config)];
}

export const WORLD_WIND_ROOT_INFO: readonly ConfigDescriptionItem[] = [
    group(
        "canonical owner",
        "World Wind хранит один объёмный поток в logical world-space. Cloud, Grass, Surface, Spirit и Particles читают его через свои adapters, но не переписывают обратно. Для Trees consumer настроен, но Tree renderer ещё не подключён.",
    ),
    group(
        "units",
        "Base speed хранится в world units per second; художественная фаза, изгиб и advection scale остаются локальной ответственностью каждого consumer.",
    ),
    field(
        "enabled",
        "Общий ветер",
        "Включает canonical World Wind sampling. При выключении procedural sampling не выполняется; Local-ветки могут продолжать использовать собственные настройки.",
    ),
];

export const WORLD_WIND_BASE_INFO: readonly ConfigDescriptionItem[] = [
    group(
        "base flow",
        "Постоянный вектор воздуха. 0° направлен в +X, 90° — в +Z; direction_to_deg означает, куда движется воздух.",
    ),
    field(
        "direction_to_deg",
        "Направление движения",
        "Азимут направления воздуха в градусах; runtime интегрирует displacement и не умножает новое значение на абсолютное время.",
    ),
    field(
        "speed",
        "Горизонтальная скорость",
        "Физическая горизонтальная скорость общего воздуха в world units per second.",
    ),
    field(
        "vertical_speed",
        "Вертикальный поток",
        "Добавляет постоянный updraft по +Y или downdraft по -Y.",
    ),
];

export const WORLD_WIND_GUST_INFO: readonly ConfigDescriptionItem[] = [
    group(
        "gust field",
        "Крупная 3D-волна усиливает и ослабляет Base Air. Её фаза общая для всех consumers, поэтому трава, облака и частицы видят согласованный порыв.",
    ),
    field("seed", "Seed порывов", "Меняет детерминированное расположение крупных порывов."),
    field("strength", "Сила порывов", "Задаёт максимальную долю Base Air, которую gust добавляет или вычитает."),
    field("scale", "Размер порыва", "Пространственный размер крупных зон порыва в world units."),
    field("vertical_scale", "Вертикальный масштаб", "Сжимает или растягивает поле порывов вдоль Y."),
    field("speed", "Скорость эволюции", "Скорость непрерывной эволюции gust-фазы; изменение не телепортирует существующий pattern."),
    field("sharpness", "Контраст порывов", "Повышает локальность сильных порывов без изменения общей spatial scale."),
];

export const WORLD_WIND_NOISE_INFO: readonly ConfigDescriptionItem[] = [
    group(
        "volumetric noise",
        "Трёхмерный deterministic noise отклоняет поток вбок, вперёд и по вертикали. Это дешёвое аналитическое поле, а не fluid simulation или texture volume.",
    ),
    field("seed", "Seed объёма", "Меняет детерминированную форму 3D noise-поля."),
    field("strength", "Горизонтальная неоднородность", "Масштабирует боковое и небольшое продольное отклонение воздуха."),
    field("vertical_strength", "Вертикальная неоднородность", "Масштабирует локальные подъёмы и провалы внутри объёма."),
    field("scale", "Размер волны", "Размер основной 3D noise-волны в world units."),
    field("vertical_scale", "Высота волны", "Управляет частотой noise по Y независимо от XZ."),
    field("speed", "Скорость волны", "Скорость собственной эволюции объёма поверх переноса общим ветром."),
    field("octaves", "Детализация", "Число FBM-октав CPU sampler; 1–2 подходит runtime, 3–4 — только для малого debug grid."),
    field("advection", "Перенос объёма", "Определяет, насколько noise-pattern переносится интегрированным Base Air offset."),
];

export const WORLD_WIND_DENSITY_INFO: readonly ConfigDescriptionItem[] = [
    group(
        "density modulation",
        "Density не создаёт отдельный ветер: она модулирует уже собранный вектор и отдаёт density01 частицам/debug. Optional surfaceDensity01 связывает поле с WorldMesh density map.",
        [
            "ignore — только собственная 3D density.",
            "blend — переход между procedural и WorldMesh density.",
            "multiply — WorldMesh вырезает участки procedural density.",
        ],
    ),
    field("seed", "Seed плотности", "Меняет детерминированное распределение плотных и разреженных областей."),
    field("scale", "Размер областей", "Размер density-областей в world units."),
    field("vertical_scale", "Вертикальный масштаб", "Управляет изменением density по высоте."),
    field("speed", "Скорость density", "Скорость самостоятельной эволюции density pattern."),
    field("octaves", "Детализация density", "Число FBM-октав поля плотности."),
    field("coverage", "Покрытие", "Доля объёма, в которой density остаётся высокой."),
    field("softness", "Мягкость границы", "Ширина плавного перехода между плотными и разреженными зонами."),
    field("influence", "Влияние на скорость", "Смешивает равномерную скорость с модуляцией по density01."),
    field("floor", "Минимум потока", "Минимальная доля ветра в самой разреженной области."),
    field("external_mode", "Связь с WorldMesh", "Выбирает способ объединения procedural density и optional surfaceDensity01."),
    field("external_mix", "Доля WorldMesh", "Управляет силой внешней WorldMesh density в blend/multiply режиме."),
    field("external_surface_full_height", "Полная высота маски", "До этой высоты над поверхностью WorldMesh density действует полностью."),
    field("external_surface_fade_height", "Конец высотного fade", "На этой высоте влияние surface density плавно становится нулевым, поэтому облака не наследуют ground mask."),
];

export const WORLD_WIND_VERTICAL_PROFILES_INFO: readonly ConfigDescriptionItem[] = [
    group(
        "ground / air / cloud",
        "Опционально смешивает три высотных профиля одного canonical World Wind. Ground считается от реального рельефа, Cloud — от фактического CloudScreenPass slab, Air заполняет пространство между ними.",
        [
            "speed — скорость слоя относительно Base Air.",
            "direction offset — поворот направления только этого слоя.",
            "variation — реакция Gust/Noise.",
            "vertical — вертикальная составляющая.",
            "density — концентрация поля и частиц.",
        ],
    ),
    field("surface_full_height", "Полный Ground", "Высота над рельефом, до которой Surface profile имеет полный вес."),
    field("surface_fade_height", "Конец Ground fade", "Высота, на которой Surface profile полностью переходит в Free Air."),
    field("cloud_fade_height", "Cloud fade", "Мягкая зона вокруг реальных нижней и верхней границ cloud slab."),
];

export const WORLD_WIND_VERTICAL_PROFILE_INFO: readonly ConfigDescriptionItem[] = [
    group(
        "layer response",
        "Настраивает отклик одного высотного слоя внутри общего World Wind. Профиль смешивается с соседними плавно и не создаёт отдельный owner или вторую фазу.",
    ),
    field("speed_multiplier", "Множитель скорости", "Множитель горизонтальной скорости выбранного высотного слоя."),
    field("direction_offset_deg", "Смещение направления", "Поворот направления выбранного слоя относительно Base Air по кратчайшей угловой дуге."),
    field("variation_multiplier", "Множитель вариативности", "Множитель Gust и Volume Noise выбранного слоя."),
    field("vertical_multiplier", "Вертикальный множитель", "Множитель вертикального движения выбранного слоя."),
    field("density_multiplier", "Множитель плотности", "Множитель density01 выбранного слоя до финального clamp."),
];

export const WORLD_WIND_CONSUMERS_INFO: readonly ConfigDescriptionItem[] = [
    group(
        "branch tabs",
        "Ветки Sky, Ground и Character показывают подключённые adapters владельцев сцены. Trees пока хранит контракт будущего adapter; Wind Particles вынесены отдельно как самостоятельный renderer.",
        [
            "Off — ветка получает нулевой вектор.",
            "Local — ветка использует собственный сохранённый ветер.",
            "World — ветка следует только World Wind.",
            "Blend — смешивает local и World векторы.",
        ],
    ),
    field("mode", "Режим синхронизации", "Выбирает Off, Local, World или Blend для активной ветки."),
    field("mix", "Доля общего ветра", "Вес World Wind в режиме Blend; 0 = Local, 1 = World."),
    field("response", "Общая реакция", "Масштабирует горизонтальный итог World Wind только для выбранного consumer."),
    field("gust_response", "Реакция на порывы", "Масштабирует Gust contribution выбранного consumer."),
    field("noise_response", "Реакция на объём", "Масштабирует 3D Noise contribution выбранного consumer."),
    field("density_response", "Реакция на density", "Масштабирует изменение вектора после density modulation."),
    field("vertical_response", "Вертикальная реакция", "Дополнительно масштабирует только Y-составляющую consumer wind."),
];

export const WORLD_WIND_PARTICLE_ROOT_INFO: readonly ConfigDescriptionItem[] = [
    group(
        "wind particles",
        "GPU Wind Particles визуализируют настоящее sampled wind field в ограниченном chunk-окне. Они не создают ветер и не заменяют Scene Vectors или Debug Map.",
    ),
    field("enabled", "Частицы ветра", "Включает production particle renderer; debug-вектора управляются отдельными D-флагами."),
    field(
        "layout_mode",
        "Пространственная раскладка",
        "Region Grid использует фиксированные мировые кубы Ground/Mid/Sky; Legacy Slab сохраняет старый растягиваемый диапазон min/max для сравнения старых сохранений.",
    ),
    field(
        "anchor",
        "Источник focus",
        "Выбирает Hero или Camera как focus для видимого particle pool и Region Grid residency; мировой origin и fixed bounds регионов от этого не перемещаются.",
    ),
];

export const WORLD_WIND_PARTICLE_RESPONSE_INFO: readonly ConfigDescriptionItem[] = [
    group(
        "particle field response",
        "Настраивает только то, как Wind Particles читают общий поток. Local-источника у renderer нет, поэтому доступны Off, World и Blend.",
    ),
    ...WORLD_WIND_CONSUMERS_INFO.filter((item) => item.name !== "branch tabs"),
];

export const WORLD_WIND_PARTICLE_RENDERING_INFO: readonly ConfigDescriptionItem[] = [
    group(
        "presentation and shape",
        "Tracers сохраняет движущийся legacy-цикл. Density оставляет стабильные XYZ-точки и показывает плотность их количеством. Hybrid добавляет редкие направленные streak-индикаторы. Один instanced pool рисуется additive color-pass и невидимым depth-proxy pass, чтобы точки не закрывали друг друга, а облака сохраняли корректную глубину.",
    ),
    field("presentation", "Представление", "Выбирает Tracers, статичный Density volume или Hybrid без удаления настроек других режимов."),
    field("render_style", "Стиль рендера", "Classic сохраняет прежние точки/треугольники/линии. Lit Orbs восстанавливает сферический свет и HDR-ядро в том же instanced pool, без отдельной симуляции или draw call."),
    field("shape", "Форма", "Выбирает points, triangles или streaks без изменения самого поля ветра."),
    field("streak_length", "Длина streak", "World-space длина формы Streaks и направленных индикаторов Hybrid."),
];

export const WORLD_WIND_PARTICLE_INDICATOR_INFO: readonly ConfigDescriptionItem[] = [
    group("hybrid indicators", "Hybrid превращает только отобранную GPU-долю статичных probes в направленные streaks; точное число зависит от density/hash и не требует GPU readback."),
    field("indicator_share", "Максимальная доля", "Верхний предел доли кандидатов, которые могут стать индикаторами направления."),
    field("indicator_threshold", "Порог силы", "Минимальная совместная density/strength важность для появления индикатора."),
];

export const WORLD_WIND_PARTICLE_LIFECYCLE_INFO: readonly ConfigDescriptionItem[] = [
    group(
        "particle lifecycle",
        "GPU-цикл рождения распределяет частицы во времени в режиме Tracers. Density и Hybrid используют стабильные world-space probes, поэтому Lifecycle там отключён, но сохранён.",
    ),
    field("lifetime_min", "Минимальная жизнь", "Нижняя граница времени жизни одной частицы в секундах."),
    field("lifetime_max", "Максимальная жизнь", "Верхняя граница времени жизни одной частицы в секундах."),
    field("spawn_spread", "Разнос рождения", "Распределяет фазы рождения внутри lifetime; 0 синхронизирует, 1 заполняет весь цикл."),
    field("motion_scale", "Ход по потоку", "Масштабирует перемещение частицы по sampled wind за её жизнь."),
];

export const WORLD_WIND_PARTICLE_SPATIAL_INFO: readonly ConfigDescriptionItem[] = [
    group(
        "legacy slab migration",
        "Migration-only группа старого single-slab layout. Она делит произвольный диапазон min/max на Y Cells и сохранена только для сравнения и перевода прежних сохранений.",
    ),
    field("layout_mode", "Режим миграции", "Переключает старый Legacy Slab и canonical Region Grid. Legacy-поля скрыты и заблокированы, пока выбран Region Grid."),
    field("height_reference", "Отсчёт высоты", "World Field фиксирует min/max относительно мировой плоскости поля Y=0. Anchor Legacy сохраняет прежнее вертикальное следование за Hero/Camera."),
    field("window_chunks", "Окно чанков", "Нечётная ширина XZ-окна в логических WorldField cells."),
    field("vertical_cells", "Ячейки по высоте", "Нечётное число стабильных Y-ячеек внутри диапазона min/max; оно не создаёт production-чанки."),
    field("min_height", "Нижняя высота", "Нижняя Y-граница: относительно WorldField Y=0 или anchor — согласно Height Reference."),
    field("max_height", "Верхняя высота", "Верхняя Y-граница: относительно WorldField Y=0 или anchor — согласно Height Reference."),
    field("edge_fade", "Затухание края", "Доля окна, используемая для плавного исчезновения перед wrap/recycle."),
];

export const WORLD_WIND_REGION_GRID_INFO: readonly ConfigDescriptionItem[] = [
    group(
        "region registry",
        "Region Grid хранит Ground, Mid и Sky как независимые фиксированные области общей WorldVolumeGrid. Области не следуют за Hero по Y: при полёте меняются только focus cell и residency.",
        [
            "World Grid задаёт одну неизменную кубическую метрику из WorldField.chunkSize.",
            "Region задаёт положение и охват целым числом кубов.",
            "Residency задаёт Near/Mid/Far/Preload вокруг focus и не меняет физический ветер.",
        ],
    ),
];

export const WORLD_WIND_WORLD_GRID_INFO: readonly ConfigDescriptionItem[] = [
    group(
        "canonical world grid",
        "Размер базового куба и origin принадлежат WorldField. Здесь они намеренно не копируются в сохранённый Wind config: runtime trace должен показать реальные read-only значения владельца мира.",
        [
            "Каждая XYZ-клетка имеет стабильный целочисленный id.",
            "Число клеток увеличивает охват и никогда не растягивает размер куба.",
            "Поля Base Y и Height хранятся в целых чанках, а не в свободных world-space min/max.",
        ],
    ),
];

export const WORLD_WIND_REGION_INFO: readonly ConfigDescriptionItem[] = [
    group(
        "fixed wind region",
        "Один record реестра задаёт неподвижную область ветра в global cell coordinates. Coverage определяет, ограничена ли область по XZ или продолжается как мировая атмосферная страта.",
    ),
    field("enabled", "Регион активен", "Включает этот record без изменения настроек двух остальных регионов."),
    field("profile", "Профиль", "Назначает региону Ground, Mid или Sky profile. Это metadata региона и отдельная классификация от Physical Domain и Residency."),
    field("coverage", "Охват региона", "World Stratum фиксирует только Y-диапазон и использует текущее XZ residency-окно; Bounded дополнительно использует Center/Size XZ."),
    field("center_cell_x", "Центр X, чанки", "Целочисленная X-координата центра ограниченного региона в общей мировой решётке."),
    field("center_cell_z", "Центр Z, чанки", "Целочисленная Z-координата центра ограниченного региона в общей мировой решётке."),
    field("size_cells_x", "Размер X, чанки", "Нечётное число базовых кубов ограниченного региона по X; размер одного куба не меняется."),
    field("size_cells_z", "Размер Z, чанки", "Нечётное число базовых кубов ограниченного региона по Z; размер одного куба не меняется."),
    field("base_cell_y", "Начало Y, чанки", "Индекс первой вертикальной клетки региона относительно неподвижного world origin."),
    field("height_cells", "Высота, чанки", "Количество целых базовых кубов вверх от Base Y; изменение добавляет или удаляет клетки, но не растягивает их."),
    field("edge_fade_cells", "Fade границы, чанки", "Ширина мягкого смешивания внутри границы региона в единицах базовой клетки."),
    field("priority", "Приоритет overlap", "Детерминированно выбирает владельца particle/debug cell при overlap; draw order не влияет. Canonical physics wind пока остаётся общим аналитическим полем."),
];

export const WORLD_WIND_REGION_RESIDENCY_INFO: readonly ConfigDescriptionItem[] = [
    group(
        "xyz residency",
        "Полные нечётные XYZ-окна вокруг Hero/Camera focus cell. Каждое следующее окно не меньше предыдущего; меняется только пересечение с фиксированными регионами.",
        [
            "Near — ближайшие клетки максимальной важности.",
            "Mid и Far — последовательно более дальние видимые оболочки.",
            "Preload — resident/prepared оболочка; swept preload покрывает быстрый пролёт до заданного лимита.",
            "Hysteresis удерживает переход около границы и подавляет ping-pong при остановке или реверсе.",
        ],
    ),
    field("near_window", "Окно Near", "Полная нечётная ширина кубического Near-окна в базовых клетках."),
    field("mid_window", "Окно Mid", "Полная нечётная ширина Mid-окна; начало зоны вычисляется из Near."),
    field("far_window", "Окно Far", "Полная нечётная ширина видимого Far-окна; начало зоны вычисляется из Mid."),
    field("preload_window", "Окно Preload", "Полная нечётная ширина resident/prepared оболочки вокруг Far."),
    field("hysteresis_cells", "Hysteresis, клетки", "Доля базовой клетки 0…0.49, удерживающая focus на прежней стороне границы до уверенного пересечения."),
    field("swept_preload_max_cells", "Swept preload, клетки", "Максимальная длина подготовленного пути между предыдущим и новым focus cell. 0 отключает swept extension; teleport остаётся bounded reset."),
];

export const WORLD_WIND_REGION_DEBUG_INFO: readonly ConfigDescriptionItem[] = [
    group(
        "all-region world trace",
        "Показывает в сцене fixed bounds всех регионов, focus cell, мировой origin и samples плановых residency-shells отдельно от 2D Slice и Scene Vectors. Selected Region только подчёркивает область и не переносит её к Hero.",
        [
            "Color by относится только к линиям planned/residency trace.",
            "Sample color by относится только к точкам/частицам выборки и использует отдельную легенду.",
            "Profile у trace является назначением Region; Physical Domain у samples читается из реального terrain/CloudField sampling.",
        ],
    ),
    field("selected_region", "Выбранный регион", "Выбирает регион для усиленной линии и локальной проверки; при Show All Regions остальные области остаются видимыми."),
    field("show_all_regions", "Показывать все регионы", "Оставляет одновременно Ground/Mid/Sky; выключение изолирует выбранный record только для debug."),
    field("show_planned", "Planned bounds", "Показывает фиксированные запланированные границы region records независимо от particle density и frustum."),
    field("show_focus_cell", "Focus cell", "Показывает одну текущую global XYZ-клетку Hero/Camera, вокруг которой строятся Near/Mid/Far/Preload."),
    field("show_residency_cells", "Residency shell samples", "Показывает XYZ-samples фактических Near/Mid/Far/Preload ranges: Far видим, Preload resident/prepared."),
    field("show_origin", "World origin", "Показывает неподвижный origin и базовую мировую cell-метрику."),
    field("color_by", "Раскраска trace", "Переключает независимые легенды Region, назначенного Profile и Residency. Profile не выдаётся за Physical Domain terrain/CloudField sampling."),
    field("sample_color_by", "Раскраска samples", "Выбирает отдельную семантику цвета точек: художественный вид, Region owner, реальный Physical Domain, Residency, Strength или Density."),
    field("depth_mode", "Глубина Region Debug", "Scene учитывает непрозрачную геометрию; X-Ray показывает debug сквозь мир; Depth Aware включает специальный debug depth-path без постоянного загрязнения scene depth."),
];

export const WORLD_WIND_PARTICLE_APPEARANCE_BUDGET_INFO: readonly ConfigDescriptionItem[] = [
    group(
        "appearance and budget",
        "Quality задаёт профиль GPU budget; Custom разрешает ручной hard cap. Per chunk определяет желаемую плотность до ограничения общим cap.",
    ),
    field("quality", "Профиль качества", "Выбирает Low, Balanced, High или ручной Custom budget."),
    field("count", "Общий лимит", "Жёсткий максимум элементов фиксированного instanced pool в режиме Custom."),
    field("particles_per_chunk", "Частиц на чанк", "Желаемое число частиц на одну логическую XZ-ячейку до общего hard cap."),
    field("size_space", "Пространство размера", "World даёт перспективно правильный физический размер; Screen сохраняет старый постоянный размер в пикселях."),
    field("size", "Ширина, px", "Толщина billboard в режиме Screen (Legacy)."),
    field("world_size", "Размер в мире", "Физическая ширина billboard в world units; дальние точки естественно уменьшаются перспективой."),
    field("size_variation", "Разброс размера", "Меняет размер только legacy Tracers; Density и Hybrid всегда используют одинаковые точки."),
    field("opacity", "Прозрачность", "Общая прозрачность particle layer."),
    field("layer_color_mix", "Цвет высотных слоёв", "Смешивает strength-градиент с общей палитрой Surface / Free Air / Cloud. Это отображение домена и не включает физические профили автоматически."),
    field("orb_light", "Свет орбов", "Сила направленного света Lit Orbs; не добавляет источник света в сцену."),
    field("orb_rim", "Контур орбов", "Мягкая подсветка края сферического billboard в Lit Orbs."),
    field("orb_emission", "Эмиссия орбов", "HDR-яркость ядра Lit Orbs для существующего общего bloom; отдельный bloom-pass не создаётся."),
    field("density_response", "Концентрация density", "0 отключает отсев; 1 следует density01; значения выше 1 сильнее концентрируют частицы в плотных полосах ветра."),
    field("speed_response", "Видимость скорости", "Определяет, насколько strength01 управляет длиной и яркостью частиц."),
    field("indicator_share", "Доля индикаторов", "Максимальная доля Hybrid-кандидатов; это не readback фактически видимых элементов."),
    field("indicator_threshold", "Порог индикаторов", "Оставляет directional streaks только в достаточно плотных и сильных участках."),
    field("color_low", "Цвет слабого ветра", "Цвет областей с низким strength01."),
    field("color_high", "Цвет сильного ветра", "Цвет областей с высоким strength01."),
];

export const WORLD_WIND_CHUNK_REPRESENTATION_INFO: readonly ConfigDescriptionItem[] = [
    group(
        "Representation contract",
        "Read-only evidence from the existing Wind Region Grid runtime. Production is the single packed XYZ particle pool; Schematic is the existing Region Grid trace.",
        [
            "Ground/Mid/Sky and Near/Mid/Far are records and residency bands, not separate renderers.",
            "Tracers, Density and Hybrid are Presentation policies of the same production carrier.",
            "Legacy Slab is migration-only and is not reported as Region Grid production.",
        ],
    ),
];

/** Compatibility export for callers that still expect one combined metadata list. */
export const WORLD_WIND_VISUALIZATION_INFO: readonly ConfigDescriptionItem[] = [
    ...WORLD_WIND_PARTICLE_ROOT_INFO,
    ...WORLD_WIND_PARTICLE_RENDERING_INFO,
    ...WORLD_WIND_PARTICLE_LIFECYCLE_INFO,
    ...WORLD_WIND_PARTICLE_SPATIAL_INFO,
    ...WORLD_WIND_PARTICLE_APPEARANCE_BUDGET_INFO,
];

export const WORLD_WIND_DEBUG_INFO: readonly ConfigDescriptionItem[] = [
    group(
        "debug views",
        "Scene Vectors, Wind Density Map и Wind Vectors Map имеют независимые локальные D-флаги. Родительский D агрегируется TP-меню и не хранит отдельное состояние.",
        [
            "base — постоянный Base Air.",
            "volume — Gust + Noise + Density.",
            "resolved — итоговый вектор.",
            "difference — объёмная добавка Resolved − Base (Gust + Noise + Density).",
        ],
    ),
];

export const WORLD_WIND_SAMPLE_DOMAIN_INFO: readonly ConfigDescriptionItem[] = [
    group(
        "sample domain",
        "Source используется debug views как компонент поля. Slice всегда задаёт Y для 2D-карт и используется Scene Vectors только при Scene Scope = Slice; он не означает «показать весь объём».",
    ),
    field("source", "Источник debug", "Выбирает Base, Volume, Resolved или Difference channel."),
    field("slice", "Уровень среза", "Выбирает Ground, Hero, Cloud или ручную Custom высоту для 2D-карт и Scene Scope = Slice."),
    field("slice_height", "Высота Custom", "World-space Y для Custom slice."),
    field("map_grid_xz", "Сетка карты XZ", "Нечётное число Canvas2D-ячеек по X и Z для Wind Density и Wind Vectors."),
];

export const WORLD_WIND_SCENE_DEBUG_INFO: readonly ConfigDescriptionItem[] = [
    group(
        "scene vectors",
        "Переиспользуемая 3D LineSegments-сетка выбирает пространственный источник через Scene Scope и не зависит от Wind Particles или Debug Map.",
        [
            "Source выбирает компонент вектора: Base, Volume, Resolved или Difference.",
            "Scene Scope выбирает пространственный охват и не меняет выбранный Source.",
            "Slice влияет на Scene Vectors только при Scene Scope = Slice; 2D-карты продолжают читать Slice всегда.",
            "Slice — существующее локальное XZ/Y sample-окно вокруг выбранного среза.",
            "All Regions — canonical Ground/Mid/Sky cells независимо от положения камеры.",
            "Resident Cells — только пересечение регионов с текущими XYZ residency-окнами.",
            "В Legacy Slab Region registry отсутствует: effective scope остаётся Slice, а selector блокируется с пояснением.",
            "При sample color Residency клетки outside текущего Preload не рисуются и не маскируются под Preload.",
        ],
    ),
    field("scene_scope", "Охват Scene Vectors", "Выбирает локальный Slice, все fixed Regions или только текущие Resident Cells; это не меняет физическое поле."),
    field("scene_grid_xz", "Сетка сцены XZ", "Нечётный верхний предел sample-точек по X и Z: для Region scope применяется отдельно к каждому региону."),
    field("scene_grid_y", "Слои сцены Y", "Верхний предел вертикальных sample-слоёв; при Slice значение 1 рисует только выбранную высоту."),
    field("scene_depth_mode", "Режим глубины", "Scene учитывает глубину геометрии; X-Ray намеренно показывает вектора сквозь объекты."),
    field("scene_window_chunks", "Окно сцены", "Нечётная ширина scene debug volume в логических WorldField cells."),
    field("scene_min_height", "Нижняя высота сцены", "Нижняя Y-граница объёмного scene sampling относительно выбранного slice/anchor."),
    field("scene_max_height", "Верхняя высота сцены", "Верхняя Y-граница объёмного scene sampling относительно выбранного slice/anchor."),
    field("vector_scale", "Масштаб векторов", "Визуальная длина 3D-векторов без изменения поля."),
];

export const WORLD_WIND_MAP_DENSITY_INFO: readonly ConfigDescriptionItem[] = [
    group("density particles", "Canvas2D-слой рисует одинаковые детерминированные точки по реальному density01: плотность кодируется только их количеством. Он обновляется с частотой Debug Map."),
    field("density_points", "Точек на ячейку", "Budget density-точек внутри одной ячейки."),
    field("density_size", "Размер точек", "Размер видимой точки относительно ячейки."),
    field("density_opacity", "Прозрачность", "Максимальная прозрачность плотных областей."),
    field("density_jitter", "Разброс", "Пространственный разброс точек внутри ячейки."),
];

export const WORLD_WIND_MAP_VECTORS_INFO: readonly ConfigDescriptionItem[] = [
    group("map vectors", "Canvas2D-вектора показывают направление и силу выбранного wind channel. Движущийся marker использует уже интегрированную advection-фазу того же поля, а не вторую симуляцию."),
    field("map_vector_scale", "Масштаб", "Меняет только длину стрелок карты."),
    field("map_flow_enabled", "Маркеры потока", "Показывает движущуюся точку вдоль каждого вектора без дополнительных wind samples."),
    field("map_flow_speed", "Скорость маркера", "Масштабирует только скорость debug-маркера; физическую скорость ветра не меняет."),
];

export const WORLD_WIND_RUNTIME_MONITORS: readonly MonitorListItem[] = [
    { key: "directionToDeg", label: "direction to", format: (value: number) => `${Number(value || 0).toFixed(1)}°` },
    { key: "baseSpeed", label: "base speed", format: (value: number) => Number(value || 0).toFixed(3) },
    { key: "referenceSpeed", label: "reference speed", format: (value: number) => Number(value || 0).toFixed(3) },
    { key: "sampleCount", label: "samples / frame" },
    { key: "gustPhase", label: "gust phase", format: (value: number) => Number(value || 0).toFixed(3) },
    { key: "noisePhase", label: "noise phase", format: (value: number) => Number(value || 0).toFixed(3) },
    { key: "densityPhase", label: "density phase", format: (value: number) => Number(value || 0).toFixed(3) },
];

export const WORLD_WIND_REGION_RUNTIME_MONITORS: readonly MonitorListItem[] = [
    { key: "layout_mode", label: "layout" },
    { key: "cell_size", label: "cell size", format: (value: number) => Number(value || 0).toFixed(2) },
    { key: "focus_cell_x", label: "focus X" },
    { key: "focus_cell_y", label: "focus Y" },
    { key: "focus_cell_z", label: "focus Z" },
    { key: "residency_focus_cell_x", label: "residency focus X" },
    { key: "residency_focus_cell_y", label: "residency focus Y" },
    { key: "residency_focus_cell_z", label: "residency focus Z" },
    { key: "surface_full_delta_y", label: "Surface full ΔY", format: (value: number) => Number(value || 0).toFixed(2) },
    { key: "surface_fade_delta_y", label: "Surface fade ΔY", format: (value: number) => Number(value || 0).toFixed(2) },
    { key: "cloud_core_bottom_y", label: "Cloud core bottom Y", format: (value: number) => Number(value || 0).toFixed(2) },
    { key: "cloud_core_top_y", label: "Cloud core top Y", format: (value: number) => Number(value || 0).toFixed(2) },
    { key: "cloud_fade_bottom_y", label: "Cloud fade bottom Y", format: (value: number) => Number(value || 0).toFixed(2) },
    { key: "cloud_fade_top_y", label: "Cloud fade top Y", format: (value: number) => Number(value || 0).toFixed(2) },
    { key: "ground_min_y", label: "Ground min Y", format: (value: number) => Number(value || 0).toFixed(2) },
    { key: "ground_max_y", label: "Ground max Y", format: (value: number) => Number(value || 0).toFixed(2) },
    { key: "mid_min_y", label: "Mid min Y", format: (value: number) => Number(value || 0).toFixed(2) },
    { key: "mid_max_y", label: "Mid max Y", format: (value: number) => Number(value || 0).toFixed(2) },
    { key: "sky_min_y", label: "Sky min Y", format: (value: number) => Number(value || 0).toFixed(2) },
    { key: "sky_max_y", label: "Sky max Y", format: (value: number) => Number(value || 0).toFixed(2) },
    { key: "planned_region_cells", label: "planned cells" },
    { key: "resident_region_cells", label: "resident cells" },
    { key: "preload_region_cells", label: "Preload prepared cells" },
    { key: "visible_region_cells", label: "visible Far cells" },
    { key: "sampled_resident_cells", label: "sampled resident cells" },
    { key: "packed_resident_ranges", label: "packed resident ranges" },
    { key: "retained_region_cells", label: "retained cells" },
    { key: "incoming_region_cells", label: "incoming cells" },
    { key: "outgoing_region_cells", label: "outgoing cells" },
    { key: "plane_delta_stable", label: "plane delta stable", format: (value: any) => value ? "yes" : "no" },
    { key: "swept_preload", label: "swept preload", format: (value: any) => value ? "yes" : "no" },
    { key: "hysteresis_cells", label: "hysteresis, cells", format: (value: number) => Number(value || 0).toFixed(2) },
    { key: "teleport_reset", label: "teleport reset", format: (value: any) => value ? "yes" : "no" },
    { key: "frustum_culled_cells", label: "frustum culled" },
    { key: "altitude_policy_culled_cells", label: "altitude-policy culled" },
    { key: "residency_culled_cells", label: "residency culled" },
    { key: "stable_particles_per_cell", label: "stable slots / cell" },
    { key: "sparse_pool", label: "sparse cap fallback" },
    { key: "sparse_step_x", label: "sparse step X" },
    { key: "sparse_step_y", label: "sparse step Y" },
    { key: "sparse_step_z", label: "sparse step Z" },
];

export const WORLD_WIND_SAMPLE_MONITORS: readonly MonitorListItem[] = [
    { key: "density01", label: "density", format: (value: number) => Number(value || 0).toFixed(3) },
    { key: "strength01", label: "strength", format: (value: number) => Number(value || 0).toFixed(3) },
    { key: "gust01", label: "gust", format: (value: number) => Number(value || 0).toFixed(3) },
    { key: "noise01", label: "noise", format: (value: number) => Number(value || 0).toFixed(3) },
];

export const WORLD_WIND_CONTROL_LIMITS = {
    base: {
        direction_to_deg: { min: -180, max: 180, step: 1 },
        speed: { min: 0, max: 20, step: 0.01 },
        vertical_speed: { min: -10, max: 10, step: 0.01 },
    },
    gust: {
        seed: { min: 0, max: 2147483647, step: 1 },
        strength: { min: 0, max: 3, step: 0.01 },
        scale: { min: 0.05, max: 200, step: 0.05 },
        vertical_scale: { min: 0.01, max: 4, step: 0.01 },
        speed: { min: -4, max: 4, step: 0.01 },
        sharpness: { min: 0.1, max: 8, step: 0.01 },
    },
    noise: {
        seed: { min: 0, max: 2147483647, step: 1 },
        strength: { min: 0, max: 4, step: 0.01 },
        vertical_strength: { min: 0, max: 4, step: 0.01 },
        scale: { min: 0.05, max: 200, step: 0.05 },
        vertical_scale: { min: 0.01, max: 4, step: 0.01 },
        speed: { min: -4, max: 4, step: 0.01 },
        octaves: { min: 1, max: 4, step: 1 },
        advection: { min: 0, max: 2, step: 0.01 },
    },
    density: {
        seed: { min: 0, max: 2147483647, step: 1 },
        scale: { min: 0.05, max: 200, step: 0.05 },
        vertical_scale: { min: 0.01, max: 4, step: 0.01 },
        speed: { min: -4, max: 4, step: 0.01 },
        octaves: { min: 1, max: 4, step: 1 },
        coverage: { min: 0, max: 1, step: 0.01 },
        softness: { min: 0.001, max: 0.5, step: 0.001 },
        influence: { min: 0, max: 1, step: 0.01 },
        floor: { min: 0, max: 1, step: 0.01 },
        external_mix: { min: 0, max: 1, step: 0.01 },
        external_surface_full_height: { min: 0, max: 100, step: 0.05 },
        external_surface_fade_height: { min: 0.001, max: 500, step: 0.05 },
    },
    vertical_profiles: {
        surface_full_height: { min: 0, max: 100, step: 0.05 },
        surface_fade_height: { min: 0.001, max: 500, step: 0.05 },
        cloud_fade_height: { min: 0.01, max: 500, step: 0.05 },
        speed_multiplier: { min: 0, max: 4, step: 0.01 },
        direction_offset_deg: { min: -180, max: 180, step: 1 },
        variation_multiplier: { min: 0, max: 4, step: 0.01 },
        vertical_multiplier: { min: 0, max: 4, step: 0.01 },
        density_multiplier: { min: 0, max: 4, step: 0.01 },
    },
    consumer: {
        mix: { min: 0, max: 1, step: 0.01 },
        response: { min: 0, max: 4, step: 0.01 },
        gust_response: { min: 0, max: 4, step: 0.01 },
        noise_response: { min: 0, max: 4, step: 0.01 },
        density_response: { min: 0, max: 4, step: 0.01 },
        vertical_response: { min: 0, max: 4, step: 0.01 },
    },
    visualization: {
        count: { min: 16, max: 16384, step: 1 },
        particles_per_chunk: { min: 1, max: 512, step: 1 },
        vertical_cells: { min: 1, max: 15, step: 1 },
        size: { min: 0.05, max: 20, step: 0.01 },
        world_size: { min: 0.001, max: 5, step: 0.001 },
        size_variation: { min: 0, max: 1, step: 0.01 },
        opacity: { min: 0, max: 1, step: 0.01 },
        streak_length: { min: 0, max: 20, step: 0.01 },
        lifetime_min: { min: 0.1, max: 30, step: 0.05 },
        lifetime_max: { min: 0.1, max: 30, step: 0.05 },
        spawn_spread: { min: 0, max: 1, step: 0.01 },
        motion_scale: { min: 0, max: 4, step: 0.01 },
        edge_fade: { min: 0.01, max: 0.49, step: 0.01 },
        window_chunks: { min: 1, max: 31, step: 2 },
        min_height: { min: -300, max: 300, step: 0.1 },
        max_height: { min: -300, max: 300, step: 0.1 },
        density_response: { min: 0, max: 4, step: 0.01 },
        speed_response: { min: 0, max: 4, step: 0.01 },
        indicator_share: { min: 0, max: 1, step: 0.01 },
        indicator_threshold: { min: 0, max: 0.99, step: 0.01 },
        layer_color_mix: { min: 0, max: 1, step: 0.01 },
        orb_light: { min: 0, max: 2, step: 0.01 },
        orb_rim: { min: 0, max: 1, step: 0.01 },
        orb_emission: { min: 0, max: 3, step: 0.01 },
    },
    region_grid: {
        region: {
            center_cell_x: { min: -1000000, max: 1000000, step: 1 },
            center_cell_z: { min: -1000000, max: 1000000, step: 1 },
            size_cells_x: { min: 1, max: 255, step: 2 },
            size_cells_z: { min: 1, max: 255, step: 2 },
            base_cell_y: { min: -4096, max: 4096, step: 1 },
            height_cells: { min: 1, max: 4096, step: 1 },
            edge_fade_cells: { min: 0, max: 2048, step: 0.25 },
            priority: { min: -1024, max: 1024, step: 1 },
        },
        residency: {
            near_window: { min: 1, max: 31, step: 2 },
            mid_window: { min: 1, max: 31, step: 2 },
            far_window: { min: 1, max: 31, step: 2 },
            preload_window: { min: 1, max: 31, step: 2 },
            hysteresis_cells: { min: 0, max: 0.49, step: 0.01 },
            swept_preload_max_cells: { min: 0, max: 31, step: 1 },
        },
    },
    debug: {
        slice_height: { min: -500, max: 500, step: 0.1 },
        scene_grid_xz: { min: 1, max: 15, step: 2 },
        scene_grid_y: { min: 1, max: 7, step: 2 },
        scene_window_chunks: { min: 1, max: 31, step: 2 },
        scene_min_height: { min: -300, max: 300, step: 0.1 },
        scene_max_height: { min: -300, max: 300, step: 0.1 },
        map_grid_xz: { min: 1, max: 31, step: 2 },
        vector_scale: { min: 0, max: 10, step: 0.01 },
        map_vector_scale: { min: 0, max: 10, step: 0.01 },
        map_flow_speed: { min: 0, max: 4, step: 0.01 },
        density_points: { min: 1, max: 16, step: 1 },
        density_size: { min: 0.02, max: 0.8, step: 0.01 },
        density_opacity: { min: 0, max: 1, step: 0.01 },
        density_jitter: { min: 0, max: 1, step: 0.01 },
    },
} as const;
