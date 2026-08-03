import type {
    ConfigDescriptionItem,
    DebugLegendItem,
    MonitorListItem,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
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
            "Geometry residency = tier: Near/Mid/Far держат mesh соответствующего разрешения, Preload/outside GPU geometry не аллоцируют.",
            "Frustum переключает только видимость draw; поворот и движение камеры не пересоздают geometry resident-острова.",
            "Geometry освобождается лишь при выходе записи из near/mid/far tier (в preload/outside) после завершения fade.",
            "Record Budget ограничивает общее число records даже при плотной карте и максимальном XYZ-окне.",
        ],
    ),
    field("max_records", "Бюджет records", "Жёсткий deterministic cap Near/Mid/Far/Preload; при переполнении сначала сохраняются ближайшие tier и клетки."),
    field("near_resolution", "Near resolution", "Количество внутренних радиальных колец Near shell; внешний contour остаётся общим для всех LOD."),
    field("mid_resolution", "Mid resolution", "Число внутренних колец средней shell; нормализация не позволяет ему превышать Near."),
    field("far_resolution", "Far resolution", "Число внутренних колец дальнего proxy; замкнутый внешний contour не упрощается до квадрата."),
];

export const ISLAND_FIELD_APPEARANCE_INFO: ConfigDescriptionItem[] = [
    group("Island materials", "Верх, боковой contour и низ — трио материалов на каждый mesh (иначе per-остров dither утекает на весь батч), но все делят одну compiled shader-программу; при выключенной системе материалы не создаются."),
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
            "production — закрытые shell-меши записей; геометрия существует для всех resident Near/Mid/Far (residency, не camera-frustum), камера лишь отсекает draw.",
            "simplified — те же records с пониженным Mid/Far shell-разрешением; canonical LOD-политика остаётся в per-tier resolution.",
            "schematic — эллипсоид из getIslandFieldSurfaceBounds без геометрии и PBR; хост отображения подключает карта.",
            "Force/preview LOD не является capability IslandField: maximumSupportedLodCount сам по себе не создаёт control.",
        ],
    ),
];

export const ISLAND_FIELD_TRANSITION_INFO: ConfigDescriptionItem[] = [
    group(
        "Stable record transition",
        "Incoming и outgoing records сохраняют один global XYZ key. Presence (fade) отделён от authored scale: остров не пересеивается и не вырастает заново на границе окна.",
        [
            "Preload хранит record без GPU geometry.",
            "renderScale — однократный monotone settle-in, latched по identity: ушедшая и вернувшаяся запись проявляется dither-ом в полном масштабе, а не растёт заново.",
            "Outgoing record удаляется только после завершения fade-out.",
            "Frustum переключает только visibility; поворот и движение камеры не пересоздают geometry и не перезапускают появление.",
        ],
    ),
    field("transition_enabled", "Плавное появление", "Выключение оставляет мгновенный legacy-переход (полный масштаб сразу) для сравнения."),
    field("fade_mode", "Режим появления", "Scale — только однократный monotone settle-in без transparency. Dither + Scale добавляет обратимое depth-safe растворение присутствия при полном масштабе."),
    field("appear_seconds", "Время появления", "Время dither-проявления и однократного settle-in нового Far/Mid/Near record."),
    field("disappear_seconds", "Время ухода", "Сколько outgoing record растворяется (dither при полном масштабе) перед освобождением geometry."),
    field("lod_crossfade_seconds", "Переход LOD", "Скорость замены внутренней детализации при неизменном аналитическом контуре; появление не перезапускается."),
    field("min_scale", "Начальный масштаб", "Нижняя граница однократного settle-in при первом появлении; значение около 0.8 скрывает pop. 1.0 = сразу полный масштаб (только dither). Повторно не применяется."),
    field("frustum_margin_cells", "Frustum visibility margin", "Небольшой запас теста видимости, чтобы остров у кромки frustum не мигал в кадр пересечения; на lifecycle geometry не влияет."),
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
    { key: "meshCount", label: "shell meshes" },
    { key: "visibleMeshes", label: "frustum visible" },
    { key: "triangles", label: "triangles" },
    { key: "geometryBytes", label: "geometry bytes" },
    { key: "residencyRevision", label: "residency revision" },
    { key: "transitioningRecords", label: "transitions" },
    { key: "retiringRecords", label: "retiring" },
    { key: "solidQueries", label: "solid queries" },
    { key: "solidHits", label: "solid hits" },
];
