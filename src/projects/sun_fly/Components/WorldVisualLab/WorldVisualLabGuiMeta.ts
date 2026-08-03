import {
    ConfigDescriptionItem,
    DebugLegendItem,
    MonitorListItem,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import {
    WORLD_VISUAL_LAB_DEBUG_COLORS,
    WORLD_VISUAL_LAB_TREE_DENSITY_DEBUG_COLORS,
    WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS,
} from "./WorldVisualLabDebugColors";

const groupInfo = (name: string, desc: string, bullets?: readonly string[]): ConfigDescriptionItem => ({
    name,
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

export const WORLD_VISUAL_LAB_TREE_GUI = {
    accent: "#79d78d",
} as const;

export const WORLD_VISUAL_LAB_DEBUG_LEGEND: DebugLegendItem[] = [
    { id: "bounds", label: "Bounds", description: "Общий world-space box активных visual layers.", color: WORLD_VISUAL_LAB_DEBUG_COLORS.bounds, shape: "volume" },
];

export const WORLD_VISUAL_LAB_TREE_LOD_DEBUG_LEGEND: DebugLegendItem[] = [
    { id: "tree-lod-near", label: "Near", description: "Полная planned-зона Near; принятые точки используют анимированную GLTF-модель.", color: WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.near.solid, shape: "area" },
    { id: "tree-lod-mid", label: "Mid", description: "Полная planned-зона Mid; принятые точки используют статичную полную модель.", color: WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.mid.solid, shape: "area" },
    { id: "tree-lod-far", label: "Far", description: "Полная planned-зона Far, включая клетки без деревьев; legacy cone proxy включается отдельно.", color: WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.far.solid, shape: "area" },
    { id: "tree-lod-preload", label: "Preload", description: "Полная невидимая внешняя зона подготовки identities и ассетов без production-заглушки.", color: WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.preload.solid, shape: "area" },
    { id: "tree-lod-clear", label: "Clear", description: "Чистая центральная зона без деревьев.", color: WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.clear.solid, shape: "area" },
    { id: "tree-lod-waiting", label: "Waiting asset", description: "Серый candidate уже имеет постоянное место, но его GLTF ещё не готова. Яркость цветных точек показывает текущий fade.", color: WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.waiting.solid, shape: "point" },
];

export const WORLD_VISUAL_LAB_TREE_VERTICAL_LOD_DEBUG_LEGEND: DebugLegendItem[] = [
    { id: "tree-vertical-near", label: "Near end", description: "Высотный порог полного качества над поверхностью: XY/ZY сечение и 12-рёберная призма с Near XZ footprint.", color: WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.near.solid, shape: "volume" },
    { id: "tree-vertical-fit", label: "Fit end", description: "Порог среднего качества; призма с Mid XZ footprint.", color: WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.mid.solid, shape: "volume" },
    { id: "tree-vertical-far", label: "Far end", description: "Порог видимости: выше tier переходит в Off; призма с Far XZ footprint.", color: WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.far.solid, shape: "volume" },
];

export const WORLD_VISUAL_LAB_TREE_DENSITY_DEBUG_LEGEND: DebugLegendItem[] = [
    { id: "tree-density-empty", label: "Density 0", description: "Тёмная зона: production-маска не разрешает генерацию деревьев.", color: WORLD_VISUAL_LAB_TREE_DENSITY_DEBUG_COLORS.empty.solid, shape: "area" },
    { id: "tree-density-full", label: "Density 1", description: "Зелёная зона: высокая вероятность принять candidate дерева.", color: WORLD_VISUAL_LAB_TREE_DENSITY_DEBUG_COLORS.full.solid, shape: "area" },
];

export const WORLD_VISUAL_LAB_ROOT_INFO: ConfigDescriptionItem[] = [
    groupInfo(
        "Purpose",
        "Экспериментальные visual-only слои мира. Каждый дочерний слой включается отдельно и не меняет физику героя.",
        [
            "Cloud anchors — legacy-сравнение с активным CloudField.",
            "Floating Dust и Jellyfish — независимые дочерние слои общего master Enable.",
            "D показывает общую world-space границу активных слоёв.",
        ],
    ),
    fieldInfo("debug", "Отладка", "Показывает технические границы активных visual layers."),
];

export const WORLD_VISUAL_LAB_LEGACY_EFFECTS_INFO: ConfigDescriptionItem[] = [
    groupInfo(
        "Purpose",
        "Старые визуальные эффекты частиц. Они сохранены для сравнения, но не являются частью новой системы World Visual Lab.",
        [
            "Частицы — исходный слой над поверхностью.",
            "Нижние частицы — второй слой с нижним вариантом shader-профиля.",
            "Обе системы сохраняют собственные старые config keys и могут быть выключены независимо.",
        ],
    ),
];

export const WORLD_VISUAL_LAB_SPACE_INFO: ConfigDescriptionItem[] = [
    groupInfo("Purpose", "Общая связь visual layers с движением WorldField."),
    fieldInfo("follow_flow", "Следовать потоку", "Передаёт смещение WorldField всем поддерживающим его visual layers."),
];

export const WORLD_VISUAL_LAB_CLOUD_INFO: ConfigDescriptionItem[] = [
    groupInfo(
        "Purpose",
        "Legacy-слой облачных anchors для сравнения и отладки. Активное игровое небо рисует CloudField Screen pass.",
    ),
    fieldInfo("surface", "Облачная поверхность", "Включает плоскую shader-подложку с FBM-формой облака."),
    fieldInfo("inner_ch", "Внутреннее окно", "Размер chunk-окна, внутри которого слой показывается в полном масштабе."),
    fieldInfo("fade_ch", "Граница затухания", "Дополнительная chunk-граница плавного появления и ухода слоя."),
    fieldInfo("surface_res", "Разрешение поверхности", "Плотность сетки cloud surface; rebuild выполняется только при изменении layout."),
    fieldInfo("min_h", "Минимальная высота", "Нижняя граница облачного слоя над sampled surface."),
    fieldInfo("max_h", "Максимальная высота", "Верхняя граница облачного слоя над sampled surface."),
    fieldInfo("compact", "Сжатие окна", "Сжимает распределение внутри chunk-окна: 1 использует весь размер."),
    fieldInfo("surf_op", "Прозрачность поверхности", "Отдельная прозрачность shader-подложки облака."),
    fieldInfo("noise_s", "Масштаб шума", "Размер FBM-паттерна в field-space."),
    fieldInfo("cover", "Покрытие", "Порог заполнения FBM-поля облаком."),
    fieldInfo("soft", "Мягкость", "Ширина мягкой границы плотности облака."),
    fieldInfo("detail", "Детализация", "Вклад мелких частот FBM в форму облака."),
    fieldInfo("warp", "Искажение", "Сила деформации координат шума."),
    fieldInfo("steps", "Шаги объёма", "Количество shader-выборок для объёмного профиля."),
    fieldInfo("light", "Освещение", "Сила светлой части cloud-профиля."),
    fieldInfo("shadow", "Тень", "Сила затемнения плотных областей облака."),
    fieldInfo("edge", "Мягкость края", "Сглаживает внешнюю границу cloud surface."),
];

export const WORLD_VISUAL_LAB_DUST_INFO: ConfigDescriptionItem[] = [
    groupInfo("Purpose", "Лёгкие объёмные частицы, которые следуют полю и отдельно реагируют на быстрое движение героя."),
    fieldInfo("inner_ch", "Внутреннее окно", "Chunk-окно полного размера dust volume."),
    fieldInfo("fade_ch", "Граница затухания", "Внешняя chunk-граница плавного alpha/size перехода."),
    fieldInfo("min_h", "Минимальная высота", "Нижняя граница dust volume над sampled surface."),
    fieldInfo("max_h", "Максимальная высота", "Верхняя граница dust volume над sampled surface."),
    fieldInfo("compact", "Сжатие окна", "Сжимает particle volume внутри chunk-окна."),
    fieldInfo("drift", "Дрейф", "Сила мягкого CPU-смещения частиц относительно flow field."),
    fieldInfo("react_r", "Радиус реакции", "Расстояние, на котором быстрое движение героя начинает ионизировать пыль."),
    fieldInfo("react", "Сила реакции", "Интенсивность ионизации внутри радиуса реакции."),
    fieldInfo("burst", "Разлёт", "Горизонтальный импульс частиц от ионизации."),
    fieldInfo("rise", "Подъём", "Вертикальный импульс частиц от ионизации."),
    fieldInfo("color", "Цветовая насыщенность", "Смешивает базовый цвет с индивидуальной палитрой частиц."),
    fieldInfo("near_l", "Ближняя подсветка", "Мягко подсвечивает частицы рядом с героем без горячей вспышки."),
    fieldInfo("near_sz", "Ближний размер", "Увеличение размера только от близости героя."),
    fieldInfo("ion_sz", "Размер ионизации", "Дополнительное увеличение размера от быстрой ионизации."),
];

export const WORLD_VISUAL_LAB_JELLYFISH_INFO: ConfigDescriptionItem[] = [
    groupInfo("Purpose", "Visual-only слой GLTF-медуз с legacy window-раскладкой и собственной анимацией; общий master Enable принадлежит Experimental Layers."),
    fieldInfo("purple", "Purple Jellyfish", "Добавляет модель Purple Striped Jellyfish в генератор."),
    fieldInfo("moon", "Moon Jellyfish", "Добавляет модель Moon Jellyfish в генератор."),
    fieldInfo("inner_ch", "Внутреннее окно", "Chunk-окно полного размера и видимости медуз."),
    fieldInfo("fade_ch", "Граница затухания", "Внешняя chunk-граница, где медузы плавно масштабируются к нулю."),
    fieldInfo("min_h", "Минимальная высота", "Нижняя высота корня медузы относительно sampled surface."),
    fieldInfo("max_h", "Максимальная высота", "Верхняя высота корня медузы относительно sampled surface."),
    fieldInfo("compact", "Сжатие окна", "Сжимает распределение медуз внутри chunk-окна."),
    fieldInfo("min_size", "Минимальный размер", "Нижняя граница случайного масштаба GLTF-медузы."),
    fieldInfo("max_size", "Максимальный размер", "Верхняя граница случайного масштаба GLTF-медузы."),
    fieldInfo("bob", "Вертикальное плавание", "Амплитуда мягкого вертикального покачивания."),
    fieldInfo("flow", "Следование потоку", "Сила переноса медуз движением WorldField."),
    fieldInfo("alpha", "Alpha cutoff", "Порог отсечения прозрачных пикселей материалов."),
    fieldInfo("depth_w", "Запись глубины", "Разрешает прозрачным материалам записывать depth buffer."),
    fieldInfo("glass", "Физическое стекло", "Включает дорогой MeshPhysicalMaterial-режим для проверки стеклянного вида."),
];

export const WORLD_VISUAL_LAB_TREE_INFO: ConfigDescriptionItem[] = [
    groupInfo(
        "Назначение",
        "Детерминированный лес поверх chunk views из TreesWorldContext с единым бюджетом, картой плотности и Near/Mid/Far/Preload представлениями.",
        [
            "Near — полная GLTF и анимация; динамические тени разрешены только здесь.",
            "Mid — статичная полная модель как совместимый fallback до появления отдельной упрощённой геометрии вида.",
            "Far — статичная настоящая GLTF без анимации и динамической тени; cone proxy оставлен только как явный legacy diagnostic toggle.",
            "Preload невидим: заранее фиксирует candidate identities и готовность ассетов, но не рисует заглушку и не держит скрытые GLTF clones.",
            "Радиус считается на одну сторону. Дефолты Near/Mid/Far = 3/7/10 дают окна 7×7/15×15/21×21; Preload добавляется поверх Far.",
            "Production Morph adapter только расширяет data window после commit; neutral world оставляет одну стабильную cell на плоскости y=0 и продолжает использовать TreeDensityField.",
        ],
    ),
    fieldInfo("Near +cells/side", "Радиус Near", "Число ячеек от центра на каждую сторону: дефолт 3 показывает Near-окно 7×7."),
    fieldInfo("Mid +cells/side", "Радиус Mid", "Внешний радиус статичных моделей: дефолт 7 показывает полное окно 15×15."),
    fieldInfo("Far +cells/side", "Радиус Far", "Внешний радиус статичных настоящих деревьев: минимум 1 сохраняет нулевой spatial handoff, дефолт 10 показывает окно 21×21, максимум 40 — окно 81×81. World data автоматически расширяется до требуемой нечётной ширины."),
    fieldInfo("Preload", "Предзагрузка", "Дополнительная полностью невидимая кромка: раскладка уже стабильна, а модель берётся из pool при входе в Far."),
    fieldInfo("legacy cone proxy", "Legacy-заглушка", "Диагностический старый cone proxy. По умолчанию выключен, потому что его силуэт заметно подменяет настоящее дерево."),
    fieldInfo("Clear radius", "Чистая центральная зона", "Исключает деревья вокруг центра активного WorldField-окна; задаётся в долях чанка."),
    groupInfo("LOD debug", "Кнопка D в корневом Trees и центральном Chunks → Trees показывает 3D-трассировку реальных Tree chunk records и candidate points цветными квадратами на поверхности. Карта Tree LOD Records в DebugMapDock имеет отдельный флаг."),
    fieldInfo("root_y", "Сдвиг корня", "Вертикальная поправка корня дерева относительно sampled surface."),
    fieldInfo("scale soulmine", "Масштаб своих GLTF", "Прямой множитель группы Soulmine поверх общего scale. Модели рисуются в нативных юнитах ассета."),
    fieldInfo("scale seedthree", "Масштаб SeedThree", "Прямой множитель группы SeedThree поверх общего scale. Модели запечены в метрах и нативно крупнее Soulmine-GLTF, поэтому дефолт меньше единицы."),
    fieldInfo("species scale", "Масштаб видов", "Opt-in режим лаборатории калибровки: индивидуальная физическая высота и generation range вида. При выключении production использует только прямые scale-множители."),
];

export const WORLD_VISUAL_LAB_TREE_ISLAND_INFO: ConfigDescriptionItem[] = [
    groupInfo(
        "Назначение",
        "Опциональный Trees-owned adapter размещает те же виды деревьев на аналитическом верху IslandField без второй XYZ-сетки.",
        [
            "Near/Mid/Far, frustum, preload, fade и scale наследуются от IslandField.",
            "GLTF, PBR-материалы, палитра, Tree Density Map и WorldWind остаются общими с наземными Trees.",
            "При выключении island records, clones и локальный pool полностью освобождаются; наземные деревья не пересобираются.",
        ],
    ),
    fieldInfo("enable", "Деревья на островах", "Включает только island placement. Общий Trees Enable остаётся мастер-переключателем всех деревьев."),
    fieldInfo("density map", "Tree Density Map", "Использует тот же canonical XZ sampler, но не Ground Height Mask поверхности: высокий остров не зависит от visibility MorphMesh."),
    fieldInfo("density / cell", "Деревьев на ячейку", "Candidate budget умножается на площадь shell в IslandField cells. Stable XYZ identity не меняется при LOD и frustum."),
    fieldInfo("edge inset", "Отступ от края", "Не ставит корни у боковой оболочки, чтобы стволы и кроны не проходили сквозь силуэт снизу."),
    fieldInfo("max roots", "Лимит корней", "Жёсткий cap постоянных island-tree roots. При LOD/asset crossfade один root временно держит старую и новую GLTF, поэтому submitted clones ограничены 2× cap; preload только запрашивает assets."),
];

export const WORLD_VISUAL_LAB_TREE_ISLAND_MONITORS: MonitorListItem[] = [
    { key: "records", label: "records" },
    { key: "visible_records", label: "visible records" },
    { key: "instances", label: "canonical roots" },
    { key: "visible_instances", label: "submitted clones" },
    { key: "waiting_assets", label: "waiting assets" },
    { key: "pooled_models", label: "pool" },
    { key: "transitions", label: "LOD / asset overlap" },
    { key: "budget_limited", label: "cap active" },
];

export const WORLD_VISUAL_LAB_TREE_SOURCE_INFO: ConfigDescriptionItem[] = [
    groupInfo(
        "Источники деревьев",
        "Оба источника используют один TreeChunkLodRenderer, одну density-карту и одну retained identity. SeedThree является opt-in baked asset provider.",
        [
            "SeedThree Off: нет manifest, GLB и texture запросов; его clones/pools и provider GPU-ресурсы освобождаются сразу, поэтому это явный hard source switch, а не visual crossfade.",
            "Auto связывает palette с biome из world-port; production adapter читает Morph biome, neutral world использует All.",
            "Каталог показывает все upstream-файлы постранично и загружает миниатюры только открытой страницы.",
            "WorldWind speed приходит из канонического consumer Trees; отдельного локального wind owner здесь нет.",
        ],
    ),
    fieldInfo("Soulmine trees", "Деревья Soulmine", "Включает встроенный production-набор GLTF. Источник использует общий Trees lifecycle, density field и LOD-бюджет."),
    fieldInfo("SeedThree trees", "Деревья SeedThree", "Подключает внешний baked-набор видов. При выключении manifest, GLB и textures не загружаются, а ресурсы провайдера освобождаются."),
    fieldInfo("link Morph biome", "Связь с биомом Morph", "В режиме Auto выбирает palette по biome из world-port; neutral world остаётся в режиме All."),
    fieldInfo("biome filter", "Фильтр биома", "Ограничивает production palette выбранным биомом или оставляет автоматический выбор через world-port."),
];

export const WORLD_VISUAL_LAB_TREE_VERTICAL_LOD_INFO: ConfigDescriptionItem[] = [
    groupInfo(
        "Вертикальный LOD",
        "Качество surface-shell деревьев понижается при подъёме render-camera над sampled terrain, не создавая Y-чанки и не меняя XZ identity.",
        [
            "Near/Fit/Far/Off используют локальную политику деревьев со Schmitt hysteresis.",
            "Owner-default 4/8/16 cells, hysteresis 1 cell и smoothing 0.9 s применяются без изменения общей политики других surface-владельцев.",
            "Effective tier всегда выбирает более дешёвый из горизонтального и вертикального LOD.",
            "Полёт по Y меняет GLTF tier, mixer и shadows, но не layout key и не density placement.",
        ],
    ),
    fieldInfo("near end, cells", "Конец полного качества", "До этой высоты над sampled surface деревья используют полный разрешённый горизонтальным LOD GLTF-tier."),
    fieldInfo("fit end, cells", "Конец среднего", "До этой высоты действует средний вертикальный tier; XZ identity и placement не меняются."),
    fieldInfo("far end, cells", "Конец видимости", "Выше этой высоты вертикальная политика переводит surface trees в tier Off."),
    fieldInfo("hysteresis, cells", "Мёртвая зона", "Запас у высотных границ против частого переключения tier при полёте рядом с порогом."),
];

export const WORLD_VISUAL_LAB_TREE_FADE_INFO: ConfigDescriptionItem[] = [
    groupInfo(
        "Появление дерева",
        "Видимое присутствие дерева = пространственная кайма края × готовность ассета. Выбранная curve преобразует прогресс в реальный scale; переход не перестраивает чанк и не меняет identity дерева.",
        [
            "edge band — кайма в чанках у внешнего края Far: дерево полноразмерно внутри, плавно уходит к нулю на краю и не хлопает при входе/выходе чанка из окна.",
            "asset reveal — время роста поздно готовой GLTF от scale 0; на границе окна вход уже задаёт spatial edge.",
            "release grace — невидимая задержка возврата вышедшего clone в pool; дерево к моменту handoff уже имеет scale 0 из-за spatial edge.",
            "LOD blend — время смены представления одного record: уходящая модель держит полный масштаб, пока входящая растёт (grow-through, без сжатия обеих).",
            "active fade показывает незавершённый asset/LOD/release переход; idle означает, что records стабилизировались.",
        ],
    ),
    fieldInfo("Fade Curve", "Функция плавности", "Linear равномерна; Smoothstep мягче на концах; Smootherstep имеет самый спокойный старт и остановку."),
    fieldInfo("Edge Band, chunks", "Кайма края", "Ширина пространственного спада у внешнего края Far, в чанках. 0 отключает защиту от pop на handoff."),
    fieldInfo("Asset Reveal, sec", "Появление ассета", "Длительность увеличения поздно загруженной GLTF без изменения retained identity."),
    fieldInfo("Release Grace, sec", "Задержка освобождения", "Сколько невидимый вышедший record сохраняет clones до возврата в pool."),
    fieldInfo("LOD blend, sec", "Переход LOD", "Время grow-through между разными представлениями одного record."),
];

export const WORLD_VISUAL_LAB_TREE_LAYOUT_MODE_INFO: ConfigDescriptionItem[] = [
    groupInfo(
        "Режим раскладки",
        "Chunk LOD использует реальные retained records TreeChunkLodRenderer. Выключение режима не создаёт второй map-runtime и сохраняет config для сравнения.",
    ),
    fieldInfo("chunk_lod", "Chunk LOD", "Включает production Near/Mid/Far/Preload раскладку деревьев."),
];

export const WORLD_VISUAL_LAB_TREE_POPULATION_INFO: ConfigDescriptionItem[] = [
    groupInfo(
        "Бюджет",
        "Tree Budget ограничивает число стабильных ground roots после density-фильтра. Map показывает те же records дешёвыми proxy, а не загружает GLTF.",
    ),
    fieldInfo("Tree Budget", "Количество деревьев", "Общий предел наземных tree identities во всех активных чанках."),
];

export const WORLD_VISUAL_LAB_TREE_CHUNK_INFO: ConfigDescriptionItem[] = [
    groupInfo(
        "Tree Chunks (Чанки деревьев)",
        "Единственная production-раскладка Trees: retained records проходят Near/Mid/Far и невидимый Preload без второго lifecycle или mirror-config.",
        [
            "Near/Mid/Far задают радиусы на одну сторону; Preload только готовит identities и assets.",
            "Кнопка D показывает существующие production records и candidates, не создавая отдельную debug-геометрию при выключенном debug.",
            "Reset изменяет canonical trees config in-place, сохраняет identity объекта и применяет новое окно через world-port.",
        ],
    ),
];

export const WORLD_VISUAL_LAB_TREE_REPRESENTATION_INFO: ConfigDescriptionItem[] = [
    groupInfo(
        "Representation contract (Паспорт представлений)",
        "Read-only декларация реальных стадий Trees. Отдельного selector-а нет: owner не публикует force/preview apply/save capability, поэтому requestedMode и effectiveMode остаются auto.",
        [
            "production — три логических GLTF-ступени Near/Mid/Far; legacy asset может честно ссылаться на одну GLTF во всех трёх слотах.",
            "simplified — существующий Legacy Far Proxy; при far_proxy_enabled=false строка показывает unavailable с причиной.",
            "schematic — retained record points/boxes из TreeDensityField без загрузки GLTF, textures или mixers; это не четвёртый LOD.",
            "maximumSupportedLodCount=3; существующие representation-weight и Vertical LOD продолжают выбирать детализацию внутри production renderer.",
            "Snapshot обновляется in-place и сам не создаёт mesh, texture, lifecycle или покадровые коллекции.",
        ],
    ),
    fieldInfo("productionStatus", "Production status", "Показывает готовность трёх GLTF LOD и точную причину недоступности production records/assets."),
    fieldInfo("simplifiedStatus", "Simplified status", "Показывает состояние существующего Legacy Far Proxy и причину disabled/unavailable."),
    fieldInfo("schematicStatus", "Schematic status", "Показывает готовность retained records + TreeDensityField и подключение внешнего schematic host."),
];

export const WORLD_VISUAL_LAB_TREE_SPECIAL_INFO: ConfigDescriptionItem[] = [
    groupInfo(
        "Особые случаи",
        "Пустой центр и legacy proxy дополняют основной LOD, но не являются отдельными слоями или владельцами lifecycle.",
    ),
    fieldInfo("center_exclusion", "Пустой центр", "Исключает candidates рядом с focus в долях базового чанка."),
    fieldInfo("legacy_proxy", "Legacy Far Proxy", "Диагностическое упрощённое представление; по умолчанию выключено."),
];

export const WORLD_VISUAL_LAB_TREE_DENSITY_INFO: ConfigDescriptionItem[] = [
    groupInfo(
        "Назначение",
        "Production-маска вероятности появления деревьев. Генератор и Debug Maps читают один TreeDensityField; отдельной debug-текстуры нет.",
        [
            "count в корне Trees задаёт общий бюджет деревьев, а эта группа определяет, в каких местах кандидаты могут пройти.",
            "D накладывает маску на нижнюю World-карту: тёмное = density 0, зелёное = density 1.",
            "Независимый D у Chunk LOD можно включить одновременно: 3D LOD-зоны и candidate points не меняют флаг 2D density-карты.",
            "Если mask enabled выключен, production density равна 1 по всей карте — это видно как сплошное зелёное поле.",
        ],
    ),
    fieldInfo("mask enabled", "Маска плотности", "Разрешает production sampler ограничивать принятие кандидатов деревьев."),
    fieldInfo("patch size, chunks", "Размер пятен", "Размер крупных лесных пятен в единицах WorldField-чанков."),
    fieldInfo("forest coverage", "Покрытие лесом", "Сдвигает порог маски и меняет долю пространства, доступную деревьям."),
    fieldInfo("edge softness", "Мягкость границы", "Задаёт ширину перехода вероятности между открытым пространством и лесом."),
];

export const WORLD_VISUAL_LAB_TREE_GROUND_MASK_INFO: ConfigDescriptionItem[] = [
    groupInfo(
        "Назначение",
        "Подключает лес к общей Morph Terrain Alpha Height-маске и позволяет заменить прежнюю Tree Density либо перемножить оба поля.",
        [
            "Off — используется прежняя Tree Density Map.",
            "Height — Tree Density обходится, дерево принимается общей маской видимой земли.",
            "Height × Density — сначала формируются лесные пятна, затем они ограничиваются видимой Height-землёй.",
            "Ready означает, что Morph Terrain Alpha включена и использует source = Height.",
            "В neutral world режим эффективно становится Off с явной причиной, а TreeDensityField продолжает работать на плоскости y=0.",
        ],
    ),
    fieldInfo("mode", "Источник распределения", "Выбирает собственную Tree Density, общую Height-маску или их произведение."),
];

export const WORLD_VISUAL_LAB_CALIBRATION_INFO: ConfigDescriptionItem[] = [
    groupInfo(
        "Назначение",
        "Лаборатория сравнивает физические размеры видов деревьев в одинаковых эталонных ячейках.",
        [
            "Selected + neighbors — выбранный вид и соседние виды.",
            "Calibrated grid — только уже откалиброванные виды.",
            "All species grid — все доступные виды.",
            "Поля вида влияют на production только при opt-in species scale; без него production использует прямые scale soulmine/seedthree.",
        ],
    ),
    fieldInfo("enable lab", "Включить лабораторию", "Показывает calibration preview в сцене."),
    fieldInfo("species", "Выбранный вид", "Вид дерева, параметры которого редактируются сейчас."),
    fieldInfo("neighbors", "Соседние виды", "Количество соседних видов по обе стороны выбранного дерева."),
];

export const WORLD_VISUAL_LAB_SELECTED_TREE_INFO: ConfigDescriptionItem[] = [
    groupInfo("Назначение", "Физический размер и диапазон генерации выбранного вида дерева."),
    fieldInfo("use species", "Использовать вид", "Фильтрует автоматические сравнения preview. В production поле применяется только при включённом species scale."),
    fieldInfo("calibrated", "Калибровка завершена", "Помечает размер вида как проверенный в эталонной ячейке."),
    fieldInfo("height m", "Целевая высота", "Физическая высота для preview и opt-in species scale; прямой production-scale её не читает."),
    fieldInfo("individual", "Индивидуальный масштаб", "Поправка конкретной GLTF для preview и opt-in species scale."),
    fieldInfo("gen min", "Минимум генерации", "Нижняя граница случайного масштаба только в opt-in species scale режиме."),
    fieldInfo("gen max", "Максимум генерации", "Верхняя граница случайного масштаба только в opt-in species scale режиме."),
    fieldInfo("root m", "Сдвиг корня", "Метрическая поправка корня только для preview и opt-in species scale."),
];

export const WORLD_VISUAL_LAB_REFERENCE_INFO: ConfigDescriptionItem[] = [
    groupInfo("Назначение", "Размер и оформление эталонных ячеек, в которых сравниваются разные виды деревьев."),
    fieldInfo("m / unit", "Метров в world unit", "Метрическая шкала calibration preview и opt-in species scale: 0.1 означает 10 сантиметров на world unit. Прямой production-scale её не читает."),
    fieldInfo("box width m", "Ширина ячейки", "Физическая ширина эталонной ячейки в метрах."),
    fieldInfo("box height m", "Высота ячейки", "Физическая высота эталонной ячейки в метрах."),
    fieldInfo("box depth m", "Глубина ячейки", "Физическая глубина эталонной ячейки в метрах."),
    fieldInfo("cell gap m", "Отступ ячеек", "Расстояние между соседними эталонными ячейками."),
    fieldInfo("grid", "Сетка", "Показывает координатную сетку calibration preview."),
    fieldInfo("reference box", "Эталонный box", "Показывает границы эталонного физического размера."),
    fieldInfo("model bounds", "Границы модели", "Показывает фактический bounds загруженной GLTF-модели."),
    fieldInfo("labels", "Подписи", "Показывает названия и размеры видов в preview."),
];

export const WORLD_VISUAL_LAB_PLACEMENT_INFO: ConfigDescriptionItem[] = [
    groupInfo("Назначение", "Позиционирование всей calibration-сцены и тест встроенных анимаций моделей."),
    fieldInfo("anchor", "Опорная точка", "Выбирает центр MorphMesh или текущего героя как anchor preview."),
    fieldInfo("offset x m", "Сдвиг X", "Смещение calibration preview по X в метрах."),
    fieldInfo("offset y m", "Сдвиг Y", "Смещение calibration preview по Y в метрах."),
    fieldInfo("offset z m", "Сдвиг Z", "Смещение calibration preview по Z в метрах."),
    fieldInfo("animate", "Анимация", "Запускает встроенную GLTF-анимацию выбранных моделей."),
    fieldInfo("anim speed", "Скорость анимации", "Множитель времени встроенной GLTF-анимации."),
];
