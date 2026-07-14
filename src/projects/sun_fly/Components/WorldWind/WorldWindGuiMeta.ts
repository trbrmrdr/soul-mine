import type {
    ConfigDescriptionItem,
    DebugLegendItem,
    MonitorListItem,
} from "../../../../base/tweakpane/TweakpaneTools";
import type { WorldWindConsumerId } from "./WorldWindConfig";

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
    consumers: "Consumers & Sync",
    visualization: "Visualization",
    debug: "Wind Map",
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

export type WorldWindBranchTabMeta = {
    id: "sky" | "ground" | "character" | "vegetation" | "particles";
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
    {
        id: "particles",
        title: "Particles",
        description: "Wind particles and vector visualization.",
        color: WORLD_WIND_BRANCH_COLORS.particles,
        consumers: ["particles"],
    },
] as const;

export const WORLD_WIND_DEBUG_LEGEND: readonly DebugLegendItem[] = [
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
        shape: "volume",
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
        "World Wind хранит один объёмный поток в logical world-space. Cloud, Grass, Surface, Spirit, Trees и Particles читают его через свои adapters, но не переписывают обратно.",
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
];

export const WORLD_WIND_CONSUMERS_INFO: readonly ConfigDescriptionItem[] = [
    group(
        "branch tabs",
        "Ветки Sky, Ground, Character, Trees и Particles показываются отдельными цветными tabs. Каждая ветка остаётся consumer общего поля и хранит только способ синхронизации/response.",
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

export const WORLD_WIND_VISUALIZATION_INFO: readonly ConfigDescriptionItem[] = [
    group(
        "wind particles",
        "Particles/Vectors визуализируют настоящее sampled wind field. Это самостоятельный выключаемый слой; частицы не являются источником физики.",
        [
            "particles — художественные motes/streaks.",
            "vectors — редкая сетка направлений.",
            "both — оба представления для сравнения.",
        ],
    ),
    field("mode", "Способ отображения", "Выбирает particles, vectors или оба представления."),
    field("quality", "Профиль качества", "Выбирает Low, Balanced, High или ручной Custom budget."),
    field("count", "Количество", "Число элементов фиксированного visualization pool."),
    field("size", "Размер", "Базовый screen/world размер визуальных частиц."),
    field("opacity", "Прозрачность", "Общая прозрачность visualization layer."),
    field("streak_length", "Длина штриха", "Длина частицы вдоль sampled wind vector."),
    field("window_chunks", "Окно чанков", "Нечётная ширина ограниченного окна визуализации вокруг активной области."),
    field("min_height", "Нижняя высота", "Нижняя Y-граница visualization volume относительно выбранного anchor."),
    field("max_height", "Верхняя высота", "Верхняя Y-граница visualization volume относительно выбранного anchor."),
    field("density_response", "Концентрация density", "0 отключает отсев; 1 следует density01; значения выше 1 сильнее концентрируют частицы в плотных полосах ветра."),
    field("speed_response", "Видимость скорости", "Определяет, насколько strength01 управляет длиной и яркостью частиц."),
    field("color_low", "Цвет слабого ветра", "Цвет областей с низким strength01."),
    field("color_high", "Цвет сильного ветра", "Цвет областей с высоким strength01."),
];

export const WORLD_WIND_DEBUG_INFO: readonly ConfigDescriptionItem[] = [
    group(
        "wind map",
        "Header D включает world-space debug, а map_enabled добавляет slice-карту. Debug читает тот же sampleWorld, что и consumers, и не создаёт альтернативную модель ветра.",
        [
            "base — постоянный Base Air.",
            "volume — Gust + Noise + Density.",
            "resolved — итоговый вектор.",
            "difference — объёмная добавка Resolved − Base (Gust + Noise + Density).",
        ],
    ),
    field("map_enabled", "Карта среза", "Показывает плотность/силу на выбранном горизонтальном или объёмном slice."),
    field("source", "Источник debug", "Выбирает Base, Volume, Resolved или Difference channel."),
    field("slice", "Уровень среза", "Выбирает Ground, Hero, Cloud или ручную Custom высоту."),
    field("slice_height", "Высота Custom", "World-space Y для Custom slice."),
    field("grid_xz", "Сетка XZ", "Нечётное число sample-точек по X и Z."),
    field("grid_y", "Слои Y", "Число вертикальных sample-слоёв для объёмного debug."),
    field("vector_scale", "Масштаб векторов", "Визуальная длина debug-векторов без изменения самого поля."),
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
        count: { min: 16, max: 4096, step: 1 },
        size: { min: 0.05, max: 20, step: 0.01 },
        opacity: { min: 0, max: 1, step: 0.01 },
        streak_length: { min: 0, max: 20, step: 0.01 },
        window_chunks: { min: 1, max: 31, step: 2 },
        min_height: { min: -100, max: 100, step: 0.1 },
        max_height: { min: -100, max: 100, step: 0.1 },
        density_response: { min: 0, max: 4, step: 0.01 },
        speed_response: { min: 0, max: 4, step: 0.01 },
    },
    debug: {
        slice_height: { min: -100, max: 100, step: 0.1 },
        grid_xz: { min: 1, max: 15, step: 2 },
        grid_y: { min: 1, max: 7, step: 2 },
        vector_scale: { min: 0, max: 10, step: 0.01 },
    },
} as const;
