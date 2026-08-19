import type { ConfigDescriptionItem, MonitorListItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";

import type { GrassVariationPresetName } from "./GrassVariationConfig";

/**
 * GuiMeta блока Grass Variation: подписи, описания и структура Folder/Section.
 * Runtime и config сюда не заходят (GUI_META_RULES §3).
 */
export const GRASS_VARIATION_GUI = {
    folder: "Variation (Вариативность)",
    accent: "#9ad86f",
    groups: {
        clumps: { title: "Clumps (Кусты)", accent: "#b6e08a" },
        micro_wind: { title: "Micro Wind (Микроветер)", accent: "#7fd6ff" },
        velvet: { title: "Velvet Light (Бархатный свет)", accent: "#ffd27a" },
        color: { title: "Color Variation (Вариация цвета)", accent: "#e39cff" },
        far: { title: "Far Simplify (Упрощение вдали)", accent: "#a9b6c8" },
    },
    sections: {
        light: "Light (Свет)",
        normal: "Normal (Нормаль)",
        response: "Response (Отклик)",
        glow: "Glow (Сияние)",
    },
} as const;

/** Подписи пресетов для dropdown: technical id первым, русский смысл в скобках. */
export const GRASS_VARIATION_PRESET_OPTIONS: Record<string, GrassVariationPresetName> = {
    "custom (вручную)": "custom",
    "off (всё выключено)": "off",
    "meadow (луг)": "meadow",
    "velvet_wind (бархатный ветер)": "velvet_wind",
    "wild_clumps (дикие кусты)": "wild_clumps",
    "night_glow (ночное сияние)": "night_glow",
    "dry_steppe (сухая степь)": "dry_steppe",
};

function group(name: string, desc: string, bullets: readonly string[] = []): ConfigDescriptionItem {
    return { name, desc, bullets, fieldHelp: false };
}

function field(
    name: string,
    label: string,
    desc: string,
    bullets: readonly string[] = [],
): ConfigDescriptionItem {
    return { name, label, desc, bullets, showInInfo: false };
}

export const GRASS_VARIATION_ROOT_INFO: ConfigDescriptionItem[] = [
    group(
        "Grass Variation",
        "Material-only слой поверх уже размещённой травы: кусты, второй масштаб ветра, бархатный свет, вариация цвета и упрощение вдали. Всё меняет только uniforms общего Grass material.",
        [
            "Roots, Density/Ground Mask, LOD, chunk lifecycle и trail-память не участвуют: включение/выключение любого блока не пересобирает траву.",
            "Пресет — художественный набор значений пяти блоков; ручная правка любого поля переводит пресет в custom. Master ⏻ пресетом не меняется.",
            "Стоимость: vertex — Voronoi 3×3 (только Clumps), несколько sin (Micro Wind), два поворота нормали (Velvet); fragment — одна direction-light модель без второго pass, света или shadow map.",
            "Выключенный master даёт нулевую дополнительную работу shader-а: ветки завершаются до noise и sampling.",
            "Источники формул: r3f-procedural-grass и False Earth (Ming-Jyun Hung, MIT) — LICENSE.momentchan-*.txt рядом.",
        ],
    ),
    field("preset", "пресет", "Последний применённый набор значений блоков; выбор мгновенно переписывает Clumps/Micro Wind/Velvet/Color/Far in-place и сохраняет их.", [
        "custom — значения как есть; любая ручная правка возвращает сюда.",
        "off — все пять блоков выключены (значения meadow сохраняются для быстрого возврата).",
    ]),
];

export const GRASS_VARIATION_CLUMPS_INFO: ConfigDescriptionItem[] = [
    group(
        "Voronoi clumps",
        "Соседние травинки получают связанные высоту, ширину, изгиб и поворот по ближайшей клетке Voronoi над canonical root XZ. Именно кусты делают поле несимметричным, а не «ковром».",
        [
            "Клетки вычисляются в shader из стабильной canonical позиции root: без нового instance attribute, детерминированно при WORLD_SCROLL.",
            "edge_fade опускает травинки у края куста — появляются прогалины между кустами.",
            "Три уровня поворота: к центру куста (center_yaw), общий поворот куста (clump_yaw), индивидуальный угол root остаётся как есть.",
        ],
    ),
    field("cell_size", "клетка", "Размер клетки Voronoi в world units; примерно диаметр одного куста."),
    field("radius", "радиус куста", "Радиус полного присутствия куста в долях клетки; дальше presence гаснет до края."),
    field("height_range", "разброс высоты", "Множитель высоты, общий для всех травинок куста."),
    field("width_range", "разброс ширины", "Множитель ширины куста."),
    field("bend_range", "разброс изгиба", "Множитель ветрового изгиба куста: жёсткие и податливые кусты рядом.", [
        "Умножает windBendAngle до применения; в Loaded Wind Pose предел max_lean_deg сохраняется.",
    ]),
    field("center_yaw", "к центру", "Доля разворота плоскости травинки к центру куста (ближайшей гранью)."),
    field("clump_yaw_deg", "поворот куста", "Полный разброс случайного поворота всего куста, градусы."),
    field("edge_fade", "спад к краю", "Насколько травинки у границы куста теряют высоту (0 — ровное поле, 1 — прогалины)."),
];

export const GRASS_VARIATION_MICRO_WIND_INFO: ConfigDescriptionItem[] = [
    group(
        "Second wind scale",
        "Микрокачка кончиков и поворот плоскости к ветру поверх крупного порыва Grass Wind / World Wind. Читает тот же windNoise01 и общую активность ветра, второго wind owner не создаёт.",
        [
            "Амплитуда = flutter × высота × активность ветра × (0.35..1 по крупному порыву): без ветра микроветер молчит и не считает sin.",
            "Индивидуальная частота каждой травинки, низкая + высокая гармоника, поперечная составляющая и медленное «дыхание» — источник «живого» мерцания поля.",
            "wind_facing — Ghost-of-Tsushima приём: сильный поток разворачивает плоскость травинки поперёк себя, поэтому блик и силуэт меняются волнами.",
        ],
    ),
    field("flutter", "качка", "Амплитуда микрокачки кончика в долях высоты травинки."),
    field("sway_freq", "частота", "Диапазон индивидуальной базовой частоты качки, Гц; выбирается seed травинки."),
    field("high_freq_mul", "множитель гармоники", "Во сколько раз высокая гармоника (мелкое дрожание) быстрее базовой."),
    field("cross_wind", "поперечно", "Доля движения поперёк ветра, ведомого высокой гармоникой."),
    field("gust_breath", "дыхание", "Медленная модуляция амплитуды (период ~18 с) с фазой seed травинки."),
    field("travel_wave", "бегущая волна", "Пространственная фаза вдоль ветра, рад на world unit: соседние травинки качаются с задержкой."),
    field("wind_facing", "поворот к ветру", "Сила разворота плоскости травинки поперёк потока по активности ветра и крупному порыву."),
];

export const GRASS_VARIATION_VELVET_INFO: ConfigDescriptionItem[] = [
    group(
        "Velvet lighting",
        "Одна direction-light модель внутри Grass fragment: псевдообъёмная нормаль (жилка/края), нормаль «холма» куста, half-lambert, блик, бархатный rim под углом взгляда, просвечивание и сияние кончиков. Не Light сцены, не shadow map, не второй pass.",
        [
            "Нормаль травинки проходит те же повороты, что позиция (кусты, поворот к ветру, ветер, контакт) — блик бежит вслед за ветром.",
            "Свет: world — направление из light-port (солнце сцены), manual — азимут/возвышение здесь. Без провайдера world молча падает в manual; состояние видно в мониторе ниже.",
            "Все слои ограничены 0..1 и накладываются screen-композицией; при включённом Bloom сияние подхватывается им без отдельного pass.",
            "Слой применяется к базовому Texture/Gradient до Ambient, Wind Glow, Pressure и Island; Outline его не получает.",
        ],
    ),
    field("light_source", "источник света", "world — читать sun через light-port (адаптер регистрирует интегратор); manual — азимут/возвышение ниже."),
    field("light_azimuth_deg", "азимут", "Горизонтальное направление на свет, градусы; 0 = +X, 90 = +Z (как side_light_direction_deg)."),
    field("light_elevation_deg", "возвышение", "Угол света над горизонтом, градусы."),
    field("light_color", "цвет света", "Цвет блика/rim/просвечивания; при world с известным цветом провайдера заменяется им."),
    field("normal_mid", "жилка", "Мягкость перехода нормали в центре травинки: меньше — резче жилка."),
    field("normal_rim", "край", "Позиция загиба краёв по ширине (0 центр … 0.5 самый край)."),
    field("normal_strength", "сила нормали", "Насколько нормаль отклоняется по ширине; 0 — плоская лента."),
    field("clump_normal", "нормаль куста", "Доля перехода к конусной нормали куста у корня и вдали; поле читается мягкими объёмами. Требует включённых Clumps."),
    field("clump_normal_range", "дальность нормали куста", "View depth, world units, где clump normal набирает силу от 0 до полной."),
    field("diffuse", "светотень", "Сила half-lambert по направлению света: 0 — без направленной светотени."),
    field("sheen", "бархат", "Сила rim-подсветки под скользящим углом взгляда — бархатная волна на поле."),
    field("sheen_power", "степень бархата", "Крутизна rim: больше — уже полоса у контура."),
    field("specular", "блик", "Сила Blinn-Phong блика от направленного света."),
    field("shininess", "резкость блика", "Показатель степени блика: больше — мельче и ярче."),
    field("backlight", "просвечивание", "Свет из-за травинки под скользящим углом, сильнее у толстого корня."),
    field("tint", "оттенок травы в блике", "Доля оттенка самой травинки в световом слое: 0 — чистый цвет света (белёсый бархат), 1 — блик полностью в цвете травы."),
    field("fade_range", "затухание вдали", "View depth, world units, где блик, бархат, просвечивание и сияние гаснут от полной силы до нуля: вдали скользящие углы иначе дают белёсую пелену.", [
        "Светотень (diffuse), нормаль и вариация цвета этим интервалом не гасятся.",
    ]),
    field("tip_glow", "сияние кончиков", "Bounded свечение кончиков, ведомое активностью микроветра и бликом; питает Bloom."),
    field("glow_color", "цвет сияния", "Цвет сияния кончиков."),
];

export const GRASS_VARIATION_VELVET_MONITORS: MonitorListItem[] = [
    { key: "light_source", label: "источник света · факт" },
    { key: "wind_activity", label: "активность ветра" },
];

export const GRASS_VARIATION_COLOR_INFO: ConfigDescriptionItem[] = [
    group(
        "Three colour layers",
        "Яркость базового цвета варьируется на трёх уровнях: травинка, куст, центр→край куста; плюс небольшой разброс оттенка между кустами. Все множители применяются к Texture/Gradient до цветовых эффектов.",
        [
            "Seed травинки выводится из существующих root-данных (offset, stretch, угол): нового attribute и random нет.",
            "Слои куста читают тот же Voronoi, что Clumps; при выключенных Clumps clump/inner множители работают от нейтрального seed.",
        ],
    ),
    field("blade_range", "по травинке", "Множитель яркости отдельной травинки."),
    field("clump_range", "по кусту", "Множитель яркости всего куста."),
    field("inner_range", "центр→край", "Множитель яркости от центра куста к краю."),
    field("hue_shift", "оттенок", "Разброс оттенка между кустами, доля цветового круга (0.02 ≈ ±7°)."),
];

export const GRASS_VARIATION_FAR_INFO: ConfigDescriptionItem[] = [
    group(
        "Distance simplification",
        "Вдали трава теряет контраст, цветовой шум и подмешивает цвет земли: поле сливается с поверхностью, а не рябит. Читает view depth вершины; N/M/F бюджеты не меняет.",
    ),
    field("distance", "дистанция", "View depth начала и конца упрощения, world units."),
    field("desaturate", "обесцветить", "Доля перехода к серому на дальней границе."),
    field("ground_color", "цвет земли", "Цвет, к которому стремится дальняя трава."),
    field("ground_mix", "к земле", "Доля подмеса цвета земли на дальней границе."),
];
