import type { ConfigDescriptionItem, MonitorListItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";

import type { GrassReferencePresetName } from "./GrassReferenceConfig";

/** GuiMeta Grass Reference Layer: подписи и описания; runtime/config сюда не заходят. */
export const GRASS_REFERENCE_GUI = {
    folder: "Reference Grass (Эталонная трава)",
    accent: "#ffb457",
    groups: {
        placement: { title: "Placement (Размещение)", accent: "#ffd08a" },
        rings: { title: "Rings N/M/F (Кольца)", accent: "#ffe3a8" },
        shape: { title: "Shape & Clump (Форма и кусты)", accent: "#b6e08a" },
        color: { title: "Color & Normal (Цвет и нормаль)", accent: "#e39cff" },
        lighting: { title: "Lighting (Освещение)", accent: "#ffd27a" },
        contact: { title: "Hero Contact (Изгиб от героя)", accent: "#ff9ec6" },
        impact: { title: "Impact Waves (Волны удара)", accent: "#7ff5e6" },
        wind: { title: "Wind (Ветер)", accent: "#7fd6ff" },
        performance: { title: "Performance (Производительность)", accent: "#a9b6c8" },
    },
    rings: {
        near: "Near (Ближнее)",
        mid: "Mid (Среднее)",
        far: "Far (Дальнее)",
    },
    sections: {
        blade: "Blade (Травинка)",
        clump: "Clump (Куст)",
        angle: "Angle (Поворот)",
        color: "Color (Цвет)",
        normal: "Normal (Нормаль)",
        light: "Light (Свет)",
        own: "Own lighting (Собственное освещение)",
        material: "Material (Материал · режим scene)",
    },
    actions: {
        syncFromGrass: "Sync rings from Grass (кольца как у нашей травы)",
        impactAtAnchor: "Impact wave at anchor (Волна у героя)",
    },
} as const;

export const GRASS_REFERENCE_PRESET_OPTIONS: Record<string, GrassReferencePresetName> = {
    "custom (вручную)": "custom",
    "false_earth (как в False Earth)": "false_earth",
    "r3f_default (как в r3f-procedural-grass)": "r3f_default",
    "three_rings (три кольца N/M/F)": "three_rings",
    "dense_low (густая низкая)": "dense_low",
    "tall_sparse (высокая редкая)": "tall_sparse",
    "night_soft (ночная мягкая)": "night_soft",
};

function group(name: string, desc: string, bullets: readonly string[] = []): ConfigDescriptionItem {
    return { name, desc, bullets, fieldHelp: false };
}

function field(name: string, label: string, desc: string, bullets: readonly string[] = []): ConfigDescriptionItem {
    return { name, label, desc, bullets, showInInfo: false };
}

export const GRASS_REFERENCE_ROOT_INFO: ConfigDescriptionItem[] = [
    group(
        "Grass Reference Layer",
        "Эталонная трава r3f-procedural-grass отдельным слоем для сравнения с нашей: Bezier-травинки, Voronoi-кусты, поворот к ветру, псевдотолщина, LOD-складывание и освещение реальным MeshStandardMaterial сцены. Самостоятельный owner: Grass ⏻ и этот ⏻ независимы — выключите Grass и смотрите эталон вместо неё.",
        [
            "Три кольца near/mid/far — аналог наших N/M/F: радиус, плотность (травинок/м²) и сегменты травинки на кольцо; узор кустов непрерывен между кольцами.",
            "Compute-pass как в оригинале: per-blade Voronoi/ветер/высота рельефа считаются один раз на травинку в MRT-текстуры кольца, vertex shader читает их и считает только геометрию.",
            "Слой закреплён в data-field: следует за якорем snap-шагом сетки кольца, узор не ползёт при WORLD_SCROLL; высота и наклон — из WorldField.",
            "Стоимость: сумма grid² по кольцам × сегменты × 2 треугольника; сетка кольца ≤ 512² (262k травинок), выше — плотность режется (монитор capped).",
            "Пресет переписывает все блоки, кроме ⏻, offset и follow_anchor; ручная правка → custom.",
            "Порт: r3f-procedural-grass (Ming-Jyun Hung, MIT) — LICENSE.momentchan-r3f-procedural-grass.txt.",
        ],
    ),
    field("preset", "пресет", "Набор значений всех блоков эталона; r3f_default — Leva-дефолты оригинала, three_rings — три кольца."),
];

export const GRASS_REFERENCE_ROOT_MONITORS: MonitorListItem[] = [
    { key: "blades", label: "травинок · всего" },
    { key: "triangles", label: "треугольников" },
    { key: "draw_calls", label: "draw calls" },
    { key: "world_source", label: "мир · факт" },
    { key: "wind_source", label: "ветер · факт" },
    { key: "light_source", label: "свет · факт" },
    { key: "contact_source", label: "контакт · факт" },
    { key: "env_source", label: "окружение · факт" },
    { key: "waves", label: "волн активно" },
    { key: "origin_field", label: "origin near (field)" },
];

export const GRASS_REFERENCE_PLACEMENT_INFO: ConfigDescriptionItem[] = [
    group("Placement", "Где стоит слой и как он следует за героем."),
    field("offset", "смещение", "Смещение центра колец от якоря мира (герой/production focus), world units: x/z — в сторону, y — над/под рельефом."),
    field("follow_anchor", "следовать за якорем", "Кольца переезжают за героем шагом своей сетки; выключено — остаются там, где были включены."),
    field("slope_align", "наклон по рельефу", "Травинка наклоняется по нормали рельефа (две доп. выборки высоты в compute-pass)."),
];

export const GRASS_REFERENCE_RINGS_INFO: ConfigDescriptionItem[] = [
    group("Rings N/M/F", "Три вложенных кольца вокруг якоря — аналог наших зон N/M/F. Радиус кольца — его внешняя граница; внутренняя — радиус предыдущего кольца.", [
        "Sync rings from Grass: радиусы = половина окна ch_size_c / mid_ch_size / ch_size в чанках, плотность = per_chunk / площадь чанка; cull, LOD и растворение раздвигаются под дальнее кольцо.",
        "Сегменты: 14 вблизи, 8 в середине, 4 вдали — как LOD-профили False Earth; меняют геометрию кольца.",
    ]),
    field("enabled", "включено", "Кольцо рисуется."),
    field("radius", "радиус", "Внешний радиус кольца, world units."),
    field("density", "плотность", "Травинок на м²; шаг сетки = 1/√density."),
    field("segments", "сегментов", "Сегментов травинки по высоте (2·segments треугольников)."),
    field("ring_fade", "растворение", "Ширина растворения на границах колец, world units."),
];

export const GRASS_REFERENCE_RING_MONITORS: MonitorListItem[] = [
    { key: "grid", label: "сетка" },
    { key: "blades", label: "травинок" },
    { key: "triangles", label: "треугольников" },
    { key: "spacing", label: "шаг, м" },
    { key: "capped", label: "cap 512²" },
];

export const GRASS_REFERENCE_SHAPE_INFO: ConfigDescriptionItem[] = [
    group("Shape & clump", "Параметры compute-pass оригинала: диапазоны кустов, разброс травинки, форма Bezier и три уровня поворота."),
    field("height", "высота", "Диапазон высоты куста, world units."),
    field("width", "ширина", "Диапазон ширины куста, world units."),
    field("bend", "изгиб", "Диапазон изгиба Bezier куста."),
    field("randomness", "разброс травинки", "Множитель разброса внутри куста: x — высота, y — ширина, z — изгиб."),
    field("base_width", "ширина основания", "Доля ширины у основания травинки."),
    field("tip_thin", "заострение", "Степень сужения к кончику."),
    field("thickness", "псевдотолщина", "View-dependent наклон краёв: травинка кажется объёмной сбоку."),
    field("size", "клетка куста", "Размер клетки Voronoi, world units."),
    field("radius", "радиус куста", "Радиус присутствия куста в долях клетки."),
    field("type_trend_scale", "тренд типа", "Масштаб шума, выбирающего тип Bezier-профиля по кустам."),
    field("center_yaw", "к центру", "Множитель поворота травинки к центру куста."),
    field("blade_yaw", "поворот травинки", "Разброс индивидуального поворота, рад."),
    field("clump_yaw", "поворот куста", "Разброс общего поворота куста, рад."),
];

export const GRASS_REFERENCE_COLOR_INFO: ConfigDescriptionItem[] = [
    group("Colour & normal", "Три слоя вариации, height AO, упрощение вдали, шум лепестка и нормаль жилка/края + нормаль куста — как в grassFragment.glsl оригинала."),
    field("tip", "кончик", "Цвет кончика (градиент по высоте)."),
    field("base", "основание", "Цвет основания."),
    field("blade_seed_range", "по травинке", "Множитель яркости отдельной травинки."),
    field("clump_internal_range", "центр→край куста", "Множитель яркости от центра куста к краю."),
    field("clump_seed_range", "по кусту", "Множитель яркости куста."),
    field("ao_power", "степень AO", "Показатель height AO: больше — темнее низ."),
    field("ground", "цвет земли", "Цвет, к которому уходит дальняя трава."),
    field("noise_freq", "частота шума", "Частота шума по uv травинки."),
    field("noise_remap", "диапазон шума", "Во что переводится шум (множитель цвета)."),
    field("dist_fade", "упрощение вдали", "Дистанция обесцвечивания вдали."),
    field("mid_soft", "жилка", "Мягкость жилки нормали."),
    field("rim_pos", "край", "Позиция загиба краёв."),
    field("rim_soft", "мягкость края", "Ширина перехода на краю."),
    field("clump_normal_dist", "нормаль куста", "Дистанция, где нормаль уходит к «холму» куста."),
];

export const GRASS_REFERENCE_LIGHTING_INFO: ConfigDescriptionItem[] = [
    group("Lighting", "Режим own — собственное освещение шейдера, не зависящее от ламп сцены: небо/земля (hemisphere) + солнце (wrap-diffuse) + Blinn-Phong блик; так эталон выглядит как в оригинале (HDR + DirectionalLight) при любом нашем свете. Режим scene — MeshStandardMaterial и реальные Scene Lights/AmbLight/environment.", [
        "Направление солнца в обоих режимах — light_source (manual азимут/возвышение или first Scene Light); backlight — просвечивание против света.",
        "В режиме own roughness/metalness/env_map_intensity не участвуют.",
    ]),
    field("mode", "режим", "fe_env — MeshStandardMaterial с HDR-окружением False Earth (PBR как в оригинале: roughness/metalness/env_map_intensity) + лампы сцены; own — своё освещение шейдера; scene — только лампы сцены."),
    field("light_source", "источник света", "world — light-port (первый включённый Scene Light); manual — азимут/возвышение."),
    field("light_azimuth_deg", "азимут", "Направление на свет, градусы (0 = +X, 90 = +Z)."),
    field("light_elevation_deg", "возвышение", "Угол над горизонтом, градусы."),
    field("light_color", "цвет света", "Цвет backlight."),
    field("back_light", "просвечивание", "Сила fake translucency против света."),
    field("own_sky", "небо", "own: цвет подсветки сверху."),
    field("own_ground", "земля", "own: цвет подсветки снизу."),
    field("own_ambient", "рассеянный", "own: сила hemisphere-подсветки."),
    field("own_sun", "солнце", "own: сила направленного света."),
    field("own_specular", "блик", "own: сила Blinn-Phong блика."),
    field("own_shininess", "резкость блика", "own: показатель блика."),
    field("roughness", "шероховатость", "scene: MeshStandardMaterial roughness."),
    field("metalness", "металличность", "MeshStandardMaterial metalness (в оригинале 0.5 с HDR)."),
    field("env_map_intensity", "окружение", "envMapIntensity, если у сцены есть environment."),
    field("emissive", "свечение", "Emissive материала."),
];

export const GRASS_REFERENCE_CONTACT_INFO: ConfigDescriptionItem[] = [
    group("Hero contact", "Изгиб травинок от актёра, как космонавт в оригинале: в радиусе контакта травинки отклоняются от героя и приминаются; сила — pressure контакта или высота над поверхностью."),
    field("enabled", "включено", "Изгиб от героя."),
    field("radius_scale", "радиус × актёр", "Множитель радиуса контакта актёра."),
    field("push", "отклонение", "Сдвиг кончика от героя, доли высоты травинки."),
    field("flatten", "приминание", "Уменьшение высоты в центре контакта, 0..1."),
];

export const GRASS_REFERENCE_IMPACT_INFO: ConfigDescriptionItem[] = [
    group("Impact waves", "Волны удара False Earth (там их рождают космические лучи): расходящееся кольцо толкает травинки наружу и зажигает кончики (emissive × «электрический треск», boost для Bloom). У нас волну рождает касание героя (сила контакта ≥ порога, cooldown, минимальный сдвиг) или кнопка.", [
        "До 8 волн одновременно; центр волны закреплён в data-field, поэтому не ползёт при движении мира.",
    ]),
    field("enabled", "включено", "Волны толкают и светят."),
    field("from_contact", "от касания героя", "Рождать волну при касании травы героем."),
    field("contact_threshold", "порог касания", "Минимальная сила контакта (0..1) для рождения волны."),
    field("cooldown_s", "пауза", "Секунды между волнами."),
    field("min_distance", "мин. сдвиг", "Новая волна не ближе этого расстояния к предыдущей, world units."),
    field("radius", "радиус", "Максимальный радиус кольца, world units."),
    field("lifetime_s", "время жизни", "Секунды до полного радиуса."),
    field("push", "толчок", "Сила отклонения травинок наружу от кольца."),
    field("glow", "свечение", "Множитель emissive кончиков (оригинал 5 — под Bloom)."),
    field("glow_color", "цвет свечения", "Цвет свечения (оригинал #61ffef)."),
];

export const GRASS_REFERENCE_WIND_INFO: ConfigDescriptionItem[] = [
    group("Wind", "fbm-поле силы ветра, push+sway Bezier-точек и поворот к ветру — как в оригинале; направление может брать из сглаженного ветра Grass."),
    field("follow_grass_wind", "направление от Grass", "Направление ветра брать у Grass Wind (если Grass жив); сила/скорость шума — из полей ниже."),
    field("direction_deg", "направление", "Собственное направление, если не следовать Grass или Grass выключен."),
    field("speed", "скорость поля", "Скорость прокрутки шума ветра."),
    field("strength", "сила", "Множитель силы ветра 0..1 после fbm."),
    field("scale", "масштаб поля", "Частота fbm по миру."),
    field("facing", "поворот к ветру", "Сила разворота травинки поперёк ветра."),
    field("sway_freq", "частота качки", "Диапазон базовой частоты качки."),
    field("sway_strength", "качка", "Амплитуда качки."),
    field("distance", "затухание ветра", "Дистанция, где ветер гаснет."),
];

export const GRASS_REFERENCE_PERFORMANCE_INFO: ConfigDescriptionItem[] = [
    group("Performance", "LOD-складывание вершин и случайное прореживание с компенсацией ширины — как в оригинале. Для дальних колец раздвигайте cull, иначе трава дальше cull.max исчезнет."),
    field("lod", "LOD", "Дистанция складывания нечётных рядов вершин."),
    field("cull", "прореживание", "Дистанция случайного отключения травинок."),
    field("compensation", "компенсация", "Утолщение оставшихся травинок вдали."),
    field("distance_from", "дистанции от", "anchor — cull/растворение/затухание ветра считаются от героя (плотность симметрична вокруг него при любой камере); camera — как в оригинале, от камеры (с дальней dev-камерой трава редеет с одной стороны). LOD-складывание всегда от камеры."),
];
