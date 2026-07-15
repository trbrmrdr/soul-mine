import type {
    ConfigDescriptionItem,
    DebugLegendItem,
    MonitorListItem,
} from "../../../../base/tweakpane/TweakpaneTools";
import type { WorldWindConfig, WorldWindConsumerId } from "./WorldWindConfig";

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
    folder: "World Wind",
    accent: "#63c9ff",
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
    particleSpatial: "Spatial Window",
    particleAppearanceBudget: "Appearance & Budget",
    debug: "Debug Views",
    debugSampleDomain: "Debug Sampling",
    sceneVectors: "Scene Vectors",
    mapDensity: "Wind Density Map",
    mapVectors: "Wind Vectors Map",
    runtime: "Runtime",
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

export const WORLD_WIND_DEBUG_SOURCE_OPTIONS = {
    Base: "base",
    Volume: "volume",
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

/** Shared semantic palette for particles, XYZ trace and its legend. */
export const WORLD_WIND_HEIGHT_LAYER_COLORS = {
    surface: "#70e39a",
    air: "#63c9ff",
    cloud: "#c792ff",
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
    debug: WorldWindConfig["debug"],
): readonly DebugLegendItem[] {
    return WORLD_WIND_DEBUG_LEGEND_BASE.map((item) => ({
        ...item,
        visible: () => {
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
        "spatial window",
        "Ограничивает только видимый GPU pool вокруг Hero или Camera. Аналитическое поле World Wind остаётся доступным за пределами окна.",
    ),
    field("anchor", "XZ-якорь окна", "Выбирает Hero или Camera только как XZ-центр видимого particle volume."),
    field("height_reference", "Отсчёт высоты", "World Field фиксирует min/max относительно мировой плоскости поля Y=0. Anchor Legacy сохраняет прежнее вертикальное следование за Hero/Camera."),
    field("window_chunks", "Окно чанков", "Нечётная ширина XZ-окна в логических WorldField cells."),
    field("vertical_cells", "Ячейки по высоте", "Нечётное число стабильных Y-ячеек внутри диапазона min/max; оно не создаёт production-чанки."),
    field("min_height", "Нижняя высота", "Нижняя Y-граница: относительно WorldField Y=0 или anchor — согласно Height Reference."),
    field("max_height", "Верхняя высота", "Верхняя Y-граница: относительно WorldField Y=0 или anchor — согласно Height Reference."),
    field("edge_fade", "Затухание края", "Доля окна, используемая для плавного исчезновения перед wrap/recycle."),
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
        "Scene Vectors, Wind Density Map и Wind Vectors Map имеют независимые локальные D-флаги. Родительский D агрегируется TwinPeek и не хранит отдельное состояние.",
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
        "Общий source/slice используется всеми тремя debug views. Map grid задаёт только разрешение двух 2D-карт и не меняет Scene Vectors.",
    ),
    field("source", "Источник debug", "Выбирает Base, Volume, Resolved или Difference channel."),
    field("slice", "Уровень среза", "Выбирает Ground, Hero, Cloud или ручную Custom высоту."),
    field("slice_height", "Высота Custom", "World-space Y для Custom slice."),
    field("map_grid_xz", "Сетка карты XZ", "Нечётное число Canvas2D-ячеек по X и Z для Wind Density и Wind Vectors."),
];

export const WORLD_WIND_SCENE_DEBUG_INFO: readonly ConfigDescriptionItem[] = [
    group("scene vectors", "Переиспользуемая 3D LineSegments-сетка имеет собственное XZ/Y окно и не зависит от Wind Particles или Debug Map."),
    field("scene_grid_xz", "Сетка сцены XZ", "Нечётное число sample-точек по X и Z на каждом вертикальном слое."),
    field("scene_grid_y", "Слои сцены Y", "Число вертикальных sample-слоёв; 1 рисует только выбранный slice."),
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
        vertical_cells: { min: 1, max: 15, step: 2 },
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
