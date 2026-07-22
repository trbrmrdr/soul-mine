import type {
    ConfigDescriptionItem,
    DebugLegendItem,
    MonitorListItem,
} from "../../../../base/tweakpane/TweakpaneTools";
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
): ConfigDescriptionItem => ({
    name,
    label,
    desc,
    showInInfo: false,
});

export const ISLAND_FIELD_GUI = {
    folder: "IslandField",
    accent: "#72d98b",
    generation: "Distribution / Generation (Распределение / Генерация)",
    shape: "Closed Shell Shape",
    residency: "XYZ Residency",
    quality: "Quality (Качество)",
    appearance: "Appearance",
    transition: "Edge Transition (Переход края)",
    physics: "Solid Field (experimental)",
} as const;

export const ISLAND_FIELD_FADE_MODE_OPTIONS = {
    "Scale (depth-safe)": "scale",
    "Dither + Scale": "dither_scale",
} as const;

export const ISLAND_FIELD_ISLAND_TYPE_OPTIONS = {
    Balanced: "balanced",
    Plateau: "plateau",
    Spire: "spire",
} as const;

export const ISLAND_FIELD_RESIDENCY_COLORS = {
    near: CHUNK_TIER_COLORS.near,
    mid: CHUNK_TIER_COLORS.mid,
    far: CHUNK_TIER_COLORS.far,
    preload: CHUNK_TIER_COLORS.preload,
} as const;

export const ISLAND_FIELD_RESIDENCY_LEGEND: readonly DebugLegendItem[] = [
    {
        id: "island_near",
        label: "Near",
        description: "Закрытые островные mesh максимального разрешения.",
        color: ISLAND_FIELD_RESIDENCY_COLORS.near,
        shape: "volume",
    },
    {
        id: "island_mid",
        label: "Mid",
        description: "Острова среднего разрешения внутри XYZ residency.",
        color: ISLAND_FIELD_RESIDENCY_COLORS.mid,
        shape: "volume",
    },
    {
        id: "island_far",
        label: "Far",
        description: "Дальний закрытый proxy острова.",
        color: ISLAND_FIELD_RESIDENCY_COLORS.far,
        shape: "volume",
    },
];

export const ISLAND_FIELD_ROOT_INFO: ConfigDescriptionItem[] = [
    group(
        "IslandField",
        "Opt-in владелец летающих островов: XYZ определяет размещение и residency, а каждый остров остаётся компактной закрытой surface-shell геометрией.",
        [
            "При enabled=false и debug=false records, meshes, geometry и materials полностью освобождаются.",
            "WorldField остаётся владельцем общей сетки и WORLD_SCROLL transform.",
            "CloudField, MorphMesh, Grass и WorldWind не становятся источником островных records.",
        ],
    ),
    field("enabled", "Включение IslandField", "Создаёт sparse records и закрытые mesh только после следующего update активной игровой камеры."),
];

export const ISLAND_FIELD_GENERATION_INFO: ConfigDescriptionItem[] = [
    group(
        "Sparse XYZ records",
        "Один потенциальный record проверяется на редкой глобальной решётке; seed и целые XYZ координаты дают стабильную identity при движении мира.",
    ),
    field("island_type", "Тип острова", "Balanced, Plateau и Spire меняют пропорции той же поддерживаемой закрытой shell-модели."),
    field("seed", "Seed мира", "Меняет детерминированное размещение, форму и подъярус островов."),
    field("density", "Плотность records", "Вероятность острова в потенциальной sparse-ячейке; пустые ячейки не создают JS-объекты."),
    field("spacing_cells", "Шаг sparse-сетки", "Целый шаг между потенциальными anchor cells; большее значение резко уменьшает количество кандидатов."),
    field("min_cell_y", "Нижняя XYZ-ячейка", "Нижняя глобальная высота генерации; не следует за камерой."),
    field("max_cell_y", "Верхняя XYZ-ячейка", "Верхняя глобальная высота генерации; вместе с min_cell_y задаёт воздушный слой."),
    field("horizontal_jitter_cells", "Горизонтальный jitter", "Смещает форму внутри стабильной anchor-cell без изменения её ID."),
    field("vertical_jitter_cells", "Вертикальный jitter", "Разрушает плоские ряды островов, сохраняя целочисленную identity record."),
];

export const ISLAND_FIELD_SHAPE_INFO: ConfigDescriptionItem[] = [
    group(
        "Closed shell",
        "Генератор строит занятые верхние quads, нижнюю поверхность и боковой contour. Пустой воздух не вокселизуется.",
    ),
    field("radius_min_cells", "Минимальный радиус", "Минимальный XZ-радиус острова в базовых клетках WorldField."),
    field("radius_max_cells", "Максимальный радиус", "Максимальный XZ-радиус острова до индивидуального aspect и type scale."),
    field("top_relief_cells", "Рельеф верха", "Высота купола и мелкой неровности верхней поверхности в долях базовой клетки."),
    field("edge_depth_cells", "Толщина края", "Минимальная толщина замкнутого корпуса на внешнем контуре."),
    field("core_depth_cells", "Глубина ядра", "Глубина нижней каменной части в центре острова."),
    field("underside_power", "Профиль низа", "Экспонента перехода от тонкого края к глубокому центру."),
    field("boundary_irregularity", "Неровность контура", "Амплитуда низкочастотных лепестков границы без появления отдельных несвязанных кусков."),
    field("boundary_smoothness", "Сглаживание контура", "Ослабляет мелкие углы аналитического контура. Это не blur текстуры и не меняет collision-истину."),
    field("contour_segments", "Сегменты контура", "Общее для Near/Mid/Far число сегментов силуэта. LOD меняет внутренние кольца, но не форму внешней границы."),
];

export const ISLAND_FIELD_RESIDENCY_INFO: ConfigDescriptionItem[] = [
    group(
        "XYZ Near / Mid / Far / Preload",
        "Tier определяется максимальным расстоянием по X, Y или Z от focus-cell активной игровой камеры.",
        [
            "Near/Mid/Far создают mesh соответствующего разрешения только возле frustum активной игровой камеры.",
            "Preload хранит только sparse record и не создаёт GPU geometry.",
            "Вне frustum geometry освобождается, но стабильный sparse record ID сохраняется до выхода из residency.",
            "Record Budget ограничивает общее число records даже при плотной карте и максимальном XYZ-окне.",
        ],
    ),
    field("max_records", "Бюджет records", "Жёсткий deterministic cap Near/Mid/Far/Preload; при переполнении сначала сохраняются ближайшие tier и клетки."),
    field("near_resolution", "Near resolution", "Количество внутренних радиальных колец Near shell; внешний contour остаётся общим для всех LOD."),
    field("mid_resolution", "Mid resolution", "Число внутренних колец средней shell; нормализация не позволяет ему превышать Near."),
    field("far_resolution", "Far resolution", "Число внутренних колец дальнего proxy; замкнутый внешний contour не упрощается до квадрата."),
];

export const ISLAND_FIELD_APPEARANCE_INFO: ConfigDescriptionItem[] = [
    group("Three materials", "Верх, боковой contour и низ используют три общих материала всех resident islands; материалы не создаются при выключенной системе."),
    field("top_color", "Цвет верхней поверхности", "Базовый цвет будущего грунта до подключения PBR/biome adapter."),
    field("side_color", "Цвет бокового корпуса", "Цвет вертикального перехода между верхом и нижней частью."),
    field("bottom_color", "Цвет нижней поверхности", "Базовый цвет каменного underside."),
    field("roughness", "Шероховатость", "Общий roughness трёх материалов."),
    field("metalness", "Металличность", "Общий metalness; для обычной земли рекомендуется ноль."),
    field("flat_shading", "Плоские нормали", "Показывает ячейки shell как фасеточную стилизацию."),
    field("cast_shadows", "Отбрасывать тени", "По умолчанию выключено: тени всех островов являются отдельным измеряемым бюджетом."),
    field("receive_shadows", "Принимать тени", "Разрешает освещению сцены затенять материалы острова."),
];

export const ISLAND_FIELD_REPRESENTATION_INFO: ConfigDescriptionItem[] = [
    group(
        "Representation (Стадии вида)",
        "Read-only декларация реально существующих представлений IslandField для Chunks · Islands и карты мира; runtime она не переключает и planned trace за production не выдаёт.",
        [
            "production — закрытые shell-меши записей; геометрия существует только в camera-frustum.",
            "simplified — те же records с пониженным Mid/Far shell-разрешением; canonical LOD-политика остаётся в per-tier resolution.",
            "schematic — эллипсоид из getIslandFieldSurfaceBounds без геометрии и PBR; хост отображения подключает карта.",
            "Force/preview LOD не является capability IslandField: maximumSupportedLodCount сам по себе не создаёт control.",
        ],
    ),
];

export const ISLAND_FIELD_TRANSITION_INFO: ConfigDescriptionItem[] = [
    group(
        "Stable record transition",
        "Incoming и outgoing records сохраняют один global XYZ key; меняется только render-scale/fade, поэтому остров не пересеивается на границе окна.",
        [
            "Preload хранит record без GPU geometry.",
            "Outgoing record удаляется только после завершения fade-out.",
            "Frustum margin заранее создаёт GPU geometry, но appearance остаётся на нуле до первого реального попадания в кадр.",
            "После первого появления поворот камеры меняет только visibility: стабильный resident record не проигрывает рост повторно.",
        ],
    ),
    field("transition_enabled", "Плавное появление", "Выключение оставляет мгновенный legacy-переход для сравнения."),
    field("fade_mode", "Режим появления", "Scale не использует transparency. Dither + Scale добавляет depth-safe пространственное растворение."),
    field("appear_seconds", "Время появления", "Время перехода нового Far/Mid/Near record от минимального к полному масштабу."),
    field("disappear_seconds", "Время ухода", "Сколько outgoing record остаётся живым перед освобождением geometry."),
    field("lod_crossfade_seconds", "Переход LOD", "Скорость замены внутренней детализации при неизменном аналитическом контуре."),
    field("min_scale", "Начальный масштаб", "Нижняя граница scale во время появления; значение около 0.8 скрывает pop без схлопывания острова в точку."),
    field("frustum_margin_cells", "Frustum preload margin", "Geometry подготавливается за пределами реального frustum; fade запускается только в самом кадре, поэтому предварительная загрузка не вызывает pop."),
];

export const ISLAND_FIELD_PHYSICS_INFO: ConfigDescriptionItem[] = [
    group(
        "Closed solid field",
        "Опциональный analytic collider читает ту же непрерывную top/side/bottom форму, но не зависит от mesh, LOD или frustum.",
        [
            "Верх может поддерживать посадку.",
            "Бок и низ только отталкивают и не включают grounded.",
            "Перевёрнутое цепляние ногами в этот прототип не входит.",
        ],
    ),
    field("physics_enabled", "Твёрдые острова", "Подключает острова к единственному Hero field-response; при выключении старый ground-path остаётся точным baseline."),
    field("collision_margin_world", "Collision skin", "Небольшой внешний отступ от analytic shell для устойчивого контакта."),
    field("query_margin_cells", "Physics query band", "CPU broadphase вокруг корпуса в базовых клетках; не создаёт render geometry."),
];

export const ISLAND_FIELD_RUNTIME_MONITORS: MonitorListItem[] = [
    { key: "residentRecords", label: "resident records" },
    { key: "nearRecords", label: "near" },
    { key: "midRecords", label: "mid" },
    { key: "farRecords", label: "far" },
    { key: "preloadRecords", label: "preload" },
    { key: "meshCount", label: "frustum meshes" },
    { key: "visibleMeshes", label: "frustum visible" },
    { key: "triangles", label: "triangles" },
    { key: "geometryBytes", label: "geometry bytes" },
    { key: "residencyRevision", label: "residency revision" },
    { key: "transitioningRecords", label: "transitions" },
    { key: "retiringRecords", label: "retiring" },
    { key: "solidQueries", label: "solid queries" },
    { key: "solidHits", label: "solid hits" },
];
