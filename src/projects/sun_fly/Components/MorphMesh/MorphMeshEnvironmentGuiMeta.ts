import type { ConfigDescriptionItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";

const groupInfo = (desc: string, bullets?: readonly string[]): ConfigDescriptionItem => ({
    name: "Назначение",
    desc,
    bullets,
    fieldHelp: false,
});

const fieldInfo = (name: string, label: string, desc: string): ConfigDescriptionItem => ({
    name,
    label,
    desc,
    showInInfo: false,
});

export const MORPH_ENV_SCALE_INFO: ConfigDescriptionItem[] = [
    groupInfo("Физический масштаб окружения и видимый эталон длины для маленького персонажа."),
    fieldInfo("show 10 cm reference", "Показать эталон 10 см", "Показывает в сцене линию физической длины колибри."),
    fieldInfo("reference length, m", "Длина эталона", "Физическая длина reference-линии в метрах."),
    fieldInfo("meters / world unit", "Метров в world unit", "Переводит физические метры в единицы сцены."),
    fieldInfo("environment object scale", "Масштаб объектов", "Общий множитель размера environment-объектов после перевода метров."),
];

export const MORPH_ENV_TERRAIN_INFO: ConfigDescriptionItem[] = [
    groupInfo("Смешивает legacy-высоту MorphMesh с крупными и мелкими слоями процедурного рельефа."),
    fieldInfo("legacy / layered", "Смешивание рельефа", "0 оставляет legacy height, 1 полностью использует layered terrain."),
    fieldInfo("warp scale", "Масштаб искажения", "Размер координатного warp-паттерна рельефа."),
    fieldInfo("warp strength", "Сила искажения", "Насколько warp деформирует координаты остальных noise-слоёв."),
    fieldInfo("macro scale", "Масштаб макроформы", "Размер самых крупных форм ландшафта."),
    fieldInfo("macro strength", "Сила макроформы", "Высотный вклад крупных форм ландшафта."),
    fieldInfo("hills scale", "Масштаб холмов", "Размер среднего слоя округлых холмов."),
    fieldInfo("hills strength", "Сила холмов", "Высотный вклад среднего слоя холмов."),
    fieldInfo("ridge scale", "Масштаб хребтов", "Размер ridged-noise слоя горных линий."),
    fieldInfo("ridge strength", "Сила хребтов", "Высотный вклад ridged-noise слоя."),
];

export const MORPH_ENV_MATERIAL_INFO: ConfigDescriptionItem[] = [
    groupInfo("Настраивает PBR-текстуры и смешивание ground, transition и rock материалов Terrain."),
    fieldInfo("theme", "Тема материала", "Выбирает согласованный набор текстур и biome-палитру."),
    fieldInfo("material view", "Режим просмотра", "Показывает финальный материал или отдельные веса ground/transition/rock."),
    fieldInfo("global texture scale", "Общий масштаб текстур", "Множитель размера всех terrain-текстур."),
    fieldInfo("material patch, m", "Размер патча", "Физический размер повторяющегося material-патча в метрах."),
    fieldInfo("transition coverage", "Покрытие перехода", "Доля transition-материала между грунтом и камнем."),
    fieldInfo("rock coverage", "Покрытие камня", "Базовая доля rock-материала до учёта наклона."),
    fieldInfo("slope influence", "Влияние наклона", "Насколько slope поверхности увеличивает вес rock-материала."),
    fieldInfo("roughness floor", "Минимальная шероховатость", "Нижняя граница roughness итогового PBR-материала."),
];

export const MORPH_ENV_MATERIAL_ADVANCED_INFO: ConfigDescriptionItem[] = [
    groupInfo("Отдельные физические масштабы слоёв и диапазон slope-перехода."),
    fieldInfo("ground ratio, m", "Масштаб грунта", "Физический размер тайла ground-текстуры."),
    fieldInfo("transition ratio, m", "Масштаб перехода", "Физический размер тайла transition-текстуры."),
    fieldInfo("rock ratio, m", "Масштаб камня", "Физический размер тайла rock-текстуры."),
    fieldInfo("slope start", "Начало склона", "Наклон, с которого начинает расти вес rock-материала."),
    fieldInfo("slope end", "Полный склон", "Наклон, на котором slope-вклад rock достигает максимума."),
];

export const MORPH_ENV_MATERIAL_ALPHA_INFO: ConfigDescriptionItem[] = [
    groupInfo("Строит прозрачность из фактической высоты MorphMesh либо из Ground/Transition/Rock весов. Grass Density и отдельная CPU-карта не используются."),
    fieldInfo("enable alpha mask", "Alpha-маска", "Включает прозрачность Terrain по весам выбранного material-слоя."),
    fieldInfo("alpha mode", "Режим alpha", "Masked создаёт отверстия с записью глубины; Soft является более дорогим полупрозрачным preview."),
    fieldInfo("alpha source", "Источник alpha", "Height использует уже вычисленную GPU-высоту отображаемого mesh; также доступны Ground, Transition и Rock."),
    fieldInfo("invert alpha", "Инвертировать alpha", "Меняет местами видимые и вырезанные области выбранного слоя."),
    fieldInfo("alpha strength", "Сила alpha", "Смешивает выбранную маску с полностью видимой поверхностью. При 0 материал полностью opaque и снова пишет глубину."),
    fieldInfo("alpha cutoff", "Порог alpha", "Задаёт границу веса материала, после которой участок остаётся видимым."),
    fieldInfo("alpha softness", "Мягкость alpha", "Сглаживает края в Soft preview; Masked сохраняет бинарную depth-safe границу."),
    fieldInfo("height min, m", "Нижняя высота", "Физическая высота MorphMesh, соответствующая нулю Height-маски."),
    fieldInfo("height max, m", "Верхняя высота", "Физическая высота MorphMesh, соответствующая единице Height-маски."),
    fieldInfo("opacity overlap", "Наложение opacity", "Smooth blend даёт гладкую альфу, но суммирует слои. Depth-safe dither пишет глубину и не уплотняет прозрачность на пересечениях."),
];

export const MORPH_ENV_SCATTER_INFO: ConfigDescriptionItem[] = [
    groupInfo(
        "Chunk-aware scatter-слой принадлежит MorphMesh: один config/lifecycle создаёт стабильные records камней, кустов и ground-cover без второй texture или отдельного owner-а.",
        [
            "Near использует полную геометрию, Mid — упрощённую; Purple/Preload сохраняет тот же LOD и добавляет scale-fade появления.",
            "CPU хранит стабильные transforms и records, GPU получает instanced batches; выключенный debug не запускает schematic sampling.",
        ],
    ),
    fieldInfo("enable surface objects", "Объекты поверхности", "Включает весь scatter-слой окружения."),
    fieldInfo("Trace Height Offset, world", "Смещение высоты trace", "Сдвигает только 3D planned-layout trace по мировой оси Y."),
    fieldInfo("rocks", "Камни", "Разрешает генерацию камней."),
    fieldInfo("desert shrubs", "Пустынные кусты", "Разрешает desert scrub независимо от текущего biome; preset только выбирает стартовый набор."),
    fieldInfo("temperate ground cover", "Умеренный ground cover", "Разрешает травяной ground-cover независимо от текущего biome; preset только выбирает стартовый набор."),
    fieldInfo("near radius chunks", "Радиус Near", "Число чанков полного качества вокруг камеры."),
    fieldInfo("mid radius chunks", "Радиус Mid", "Число чанков упрощённого качества за Near-кольцом."),
    fieldInfo("Purple spawn chunks", "Purple-зона появления", "Внешнее кольцо, где подготовленные объекты уже рисуются и растут от scale 0 до 1."),
    fieldInfo("LOD fade seconds", "Сглаживание появления", "Ограничивает скорость следования scale за пространственной Purple-маской."),
    fieldInfo("rocks / chunk", "Камней на чанк", "Максимальное число камней в одном чанке."),
    fieldInfo("shrubs / chunk", "Кустов на чанк", "Максимальное число пустынных кустов в одном чанке."),
    fieldInfo("cover / chunk", "Ground cover на чанк", "Максимальное число ground-cover instances в одном чанке."),
    fieldInfo("max slope", "Максимальный склон", "Предельный наклон поверхности для размещения scatter-объекта."),
    fieldInfo("rock size, m", "Размер камня", "Номинальный физический размер камня в метрах."),
    fieldInfo("shrub size, m", "Размер куста", "Номинальный физический размер куста в метрах."),
    fieldInfo("ground cover size, m", "Размер ground cover", "Номинальный физический размер ground-cover instance."),
    fieldInfo("cast shadows", "Отбрасывать тени", "Разрешает scatter-объектам участвовать в shadow pass."),
];

export const MORPH_ENV_SCATTER_POPULATION_INFO: ConfigDescriptionItem[] = [
    groupInfo("Задаёт максимальное число production candidates каждого типа в одном chunk record. Ground Height Mask и slope-фильтр могут уменьшить фактически принятое количество."),
    fieldInfo("rock_per_chunk", "Камней на чанк", "Число детерминированных rock-candidates до фильтра Ground Height Mask и slope."),
    fieldInfo("scrub_per_chunk", "Кустов на чанк", "Число детерминированных shrub-candidates до production-фильтров."),
    fieldInfo("cover_per_chunk", "Покрова на чанк", "Число детерминированных ground-cover candidates до production-фильтров."),
];

export const MORPH_ENV_SCATTER_VERTICAL_LOD_INFO: ConfigDescriptionItem[] = [
    groupInfo(
        "Реальная vertical visibility/detail policy Surface Objects: |Y-дистанция| героя до фактической Morph-поверхности (амендмент §3.1; камера — только frustum) меняет geometry tier и draw visibility без пересева XZ records.",
        [
            "Near оставляет owner bands, Fit понижает Near до simplified geometry, Far/Off используют самую дешёвую геометрию.",
            "Между Fit и Far production scale плавно уменьшается; в Off records остаются retained, но draw не submit-ится.",
        ],
    ),
    fieldInfo("vertical_enabled", "Vertical LOD", "Включает hero-height apply path Surface Objects (амендмент §3.1)."),
    fieldInfo("vertical_near_end", "Near end", "Верхняя граница полной детализации в базовых клетках."),
    fieldInfo("vertical_fit_end", "Fit end", "Граница simplified-качества перед плавным уменьшением detail weight."),
    fieldInfo("vertical_far_end", "Far end", "Верхняя граница видимости; выше начинается Off."),
    fieldInfo("vertical_hysteresis", "Hysteresis", "Мёртвая зона вокруг tier-границ против мигания."),
    fieldInfo("vertical_smoothing", "Smoothing", "Время экспоненциального применения detail weight."),
];

export const MORPH_ENV_SCATTER_TRANSITION_INFO: ConfigDescriptionItem[] = [
    groupInfo("Управляет существующим scale-fade входящих и уходящих records. Identity, распределение и выбранная геометрия при этом не пересеиваются."),
    fieldInfo("fade_seconds", "Время появления и ухода", "Время, за которое presence/scale record следует к целевому состоянию на границе окна."),
];

export const MORPH_ENV_SCATTER_REPRESENTATION_INFO: ConfigDescriptionItem[] = [
    groupInfo(
        "Read-only паспорт реальных представлений слоя morph_mesh/environment_scatter; отдельного selector-а нет, потому что scatter не публикует owner apply/save capability для force LOD.",
        [
            "Production — THREE.InstancedMesh rocks и shrub/cover cards; текущий carrier не использует GLTF.",
            "Simplified — Near LOD 0, общий Mid/Purple LOD 1; Purple/Preload является presence/scale-fade, а не LOD 2.",
            "Schematic — owner-owned authored source запускает общий canonical density/slope cell sampler на static WorldField; runtime retained records, geometry, materials и texture assets не читаются.",
        ],
    ),
    fieldInfo("identityEvidence", "Владелец и слой", "Стабильная пара ownerId/layerId существующего MorphMesh snapshot."),
    fieldInfo("stageEvidence", "Реальные стадии", "Перечисляет production, simplified и schematic стадии generic ChunkRepresentation."),
    fieldInfo("lodEvidence", "LOD-политика", "Показывает два реальных уровня геометрии и отдельный Purple scale-fade."),
    fieldInfo("activeLodCount", "Активные LOD", "Фиксирует две реально существующие геометрические ступени scatter без фиктивного Purple LOD."),
    fieldInfo("requestedMode", "Запрошенный режим", "Всегда auto: scatter не объявляет редактируемую force/preview capability."),
    fieldInfo("effectiveMode", "Применённый режим", "Остаётся auto; отдельные availability monitors объясняют готовность production и schematic."),
    fieldInfo("effectiveAvailable", "Production доступен", "Показывает готовность фактических retained records и принятых instances."),
    fieldInfo("effectiveUnavailableReason", "Причина недоступности production", "Объясняет выключенный Morph/environment/scatter, отсутствие WorldField data, records или принятых instances."),
    fieldInfo("schematicSource", "Источник схемы", "Owner-owned authored source использует asset-free canonical cell sampler; runtime retained records не являются fallback карты."),
    fieldInfo("schematicUnavailableReason", "Причина недоступности схемы", "Объясняет отсутствие static authored WorldField/layout или детерминированной population; Camera, active chunks и runtime records на availability не влияют."),
];

export const MORPH_ENV_SCATTER_GROUND_MASK_INFO: ConfigDescriptionItem[] = [
    groupInfo(
        "Фильтрует rocks, shrubs и ground cover общей Height-маской Morph Terrain Alpha без отдельной scatter-карты.",
        [
            "Off — сохраняет прежнее равномерное распределение по подходящему склону.",
            "Height — принимает только стабильные identities, разрешённые WorldField Ground Height Mask.",
            "Ready означает, что Morph Terrain Alpha включена и использует source = Height.",
        ],
    ),
    fieldInfo("mode", "Источник распределения", "Выбирает прежнее распределение или общую Height-маску видимой земли."),
];

export const MORPH_ENV_WIND_INFO: ConfigDescriptionItem[] = [
    groupInfo("Локальный legacy-ветер Surface Objects и Grass. Cloud и общий объёмный поток настраиваются в Visual World / Layer / 0.2 Wind."),
    fieldInfo("sync grass", "Синхронизировать траву", "Передаёт направление и силу в Grass wind."),
    fieldInfo("direction °", "Направление", "Азимут ветра в градусах."),
    fieldInfo("grass strength", "Сила для травы", "Множитель наклона травы от общего ветра."),
    fieldInfo("grass wave", "Масштаб волны травы", "Пространственный размер волны, проходящей по траве."),
];

export const MORPH_ENV_SHADOW_INFO: ConfigDescriptionItem[] = [
    groupInfo("Только параметры directional shadow camera. Направление, цвет и яркость солнца приходят из CloudField / SkyTime; старые Morph-значения остаются только fallback, если CloudField нет."),
    fieldInfo("shadow camera helper", "Объём shadow camera", "Показывает фактический frustum карты теней; траектория солнца отлаживается в CloudField."),
    fieldInfo("map size", "Разрешение теней", "Размер shadow-map; четырёхкратный рост памяти на каждый двукратный рост стороны."),
    fieldInfo("radius", "Радиус теней", "Половина ширины ортографической shadow camera в world units."),
    fieldInfo("near", "Ближняя граница", "Ближняя плоскость shadow camera."),
    fieldInfo("far", "Дальняя граница", "Дальняя плоскость shadow camera."),
    fieldInfo("bias", "Depth bias", "Постоянная поправка depth для уменьшения shadow acne."),
    fieldInfo("normal bias", "Normal bias", "Сдвиг shadow sample вдоль нормали поверхности."),
];
