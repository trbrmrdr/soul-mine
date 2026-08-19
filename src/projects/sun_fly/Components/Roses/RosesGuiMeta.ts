import type { ConfigDescriptionItem, MonitorListItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";

import type { RosesPresetName } from "./RosesConfig";

/** GuiMeta Roses: подписи, описания, структура; runtime и config сюда не заходят. */
export const ROSES_GUI = {
    folder: "Roses (Розы)",
    accent: "#ff7aa8",
    groups: {
        rose: { title: "Rose (Роза False Earth · VAT)", accent: "#ff8fb8" },
        spawn: { title: "Spawn (Появление)", accent: "#ffb3cf" },
        contactSpawn: { title: "Grass Touch Growth (Рост от касания травы)", accent: "#ff9ec6" },
        color: { title: "Color & Light (Цвет и свет)", accent: "#ffd27a" },
        motion: { title: "Wind & Contact (Ветер и контакт)", accent: "#7fd6ff" },
    },
    sections: {
        lifecycle: "Lifecycle (Жизненный цикл)",
        light: "Light (Свет)",
        glow: "Glow (Сияние)",
        wind: "Wind (Ветер)",
        contact: "Contact (Контакт)",
        wave: "Wave (По фронту закраски)",
        touch: "Touch (В точке касания)",
        roseWind: "Wind sway (Качание по полю ветра)",
        rosePush: "Hero push (Толчок героя)",
        roseColor: "Color (Цвет оригинала)",
    },
    actions: {
        burst: "Burst at anchor (Всплеск у якоря)",
        clear: "Clear all (Убрать все)",
    },
} as const;

export const ROSES_ROSE_INFO: ConfigDescriptionItem[] = [
    group(
        "Rose (False Earth)",
        "Роза оригинала False Earth (Ming-Jyun Hung, MIT): mesh Rose.glb / RoseLowPoly.glb с VAT-анимацией раскрытия (142 кадра: точка → бутон → цветок), текстуры лепестка/outline/normal map, hue-shift по seed, поворот с довортом к герою, наклон по рельефу, качание верхней части по полю ветра и плавный толчок героя — как в vatMaterial.ts оригинала. Ассеты: public/assets/roses/false-earth (LICENSE рядом). Этот блок пресеты не трогают.",
        [
            "Раскрытие идёт по нашему lifecycle: grow — кадры 0→1, hold — 1, die — назад 1→0 (как в оригинале), затухание цвета в конце.",
            "size — высота полностью раскрытой розы в метрах (масштаб world/VAT считается из меша); в оригинале scale 8–20 их единиц (0.8–2 м).",
            "Ветер: направление и режим — в Wind & Contact (wind_source): local — fbm-поле оригинала (scale/speed/strength ниже), world — сила = нагрузка World Wind.",
            "Толчок героя: в push_radius цветок отклоняется от героя и вниз (push_amount, push_down), плавно по расстоянию; сила гасится высотой птицы над травой.",
            "LOD и frustum_cull считаются owner-side по единственной optimizationCamera: видимые записи компактуются сразу в High/Low buffers до GPU submission и выборок VAT.",
        ],
    ),
    field("size", "высота, м", "Высота раскрытой розы, world units (min..max по seed)."),
    field("mesh", "меш", "auto — LOD по дистанции; high/low — один меш всегда."),
    field("lod_distance", "дистанция LOD", "До этой дистанции от камеры — Rose.glb, дальше — RoseLowPoly.glb."),
    field("frustum_cull", "cull по камере", "Owner не отправляет розы вне frustum единственной optimizationCamera; render-pass camera на submission не влияет."),
    field("look_at", "доворот к герою", "Доля поворота цветка к герою в 3 м (оригинал 0.2)."),
    field("slope_align", "наклон по рельефу", "Наклон розы по нормали рельефа (2 доп. выборки высоты)."),
    field("sway", "качание", "Сдвиг верхней части по ветру при полной силе поля, world units (оригинал 0.2)."),
    field("wind_scale", "масштаб поля", "Частота fbm-поля ветра по миру (оригинал 0.1)."),
    field("wind_speed", "скорость поля", "Скорость прокрутки поля ветра (оригинал 0.35)."),
    field("wind_strength", "сила поля", "Множитель силы поля до clamp 0..1 (оригинал 4.5)."),
    field("push_radius", "радиус толчка", "Радиус влияния героя, world units (оригинал 1)."),
    field("push_amount", "сила толчка", "Сдвиг от героя при полном факторе (оригинал 2 × heightFactor 0.2 = 0.4 м)."),
    field("push_down", "вниз", "Вертикальная составляющая толчка (оригинал -0.3)."),
    field("green", "зелёный 1", "Цвет стебля/листа (шум между green и green2)."),
    field("green2", "зелёный 2", "Второй цвет стебля/листа."),
    field("hue_shift", "сдвиг оттенка", "Глобальный hue-shift лепестков (Leva оригинала 0.5 — на png-текстуре даёт голубой; 0 — цвет текстуры)."),
    field("hue_randomness", "разброс оттенка", "Hue-разброс по seed (оригинал 0.1)."),
    field("value_randomness", "разброс яркости", "Разброс яркости лепестков по seed (оригинал 1 — до белого)."),
    field("normal_scale", "normal map", "Сила normal map лепестка (оригинал 5)."),
    field("noise_scale", "шум стебля", "Частота шума стебля/листа по uv (оригинал 1 × 100)."),
    field("emissive", "emissive", "Множитель fresnel + бегущей волны."),
];

export const ROSES_CONTACT_SPAWN_MODE_OPTIONS: Record<string, "touch" | "wave"> = {
    "wave (волной по фронту закраски)": "wave",
    "touch (в точке касания)": "touch",
};

export const ROSES_WIND_SOURCE_OPTIONS: Record<string, "world" | "local"> = {
    "local (своё качание False Earth)": "local",
    "world (World Wind порта)": "world",
};

export const ROSES_PRESET_OPTIONS: Record<string, RosesPresetName> = {
    "custom (вручную)": "custom",
    "false_earth (как в оригинале)": "false_earth",
    "meadow_roses (луговые розы)": "meadow_roses",
    "dense_bed (густая клумба)": "dense_bed",
    "night_neon (ночной неон)": "night_neon",
    "wild_white (дикие белые)": "wild_white",
    "burst_only (только всплески)": "burst_only",
};

function group(name: string, desc: string, bullets: readonly string[] = []): ConfigDescriptionItem {
    return { name, desc, bullets, fieldHelp: false };
}

function field(name: string, label: string, desc: string, bullets: readonly string[] = []): ConfigDescriptionItem {
    return { name, label, desc, bullets, showInInfo: false };
}

export const ROSES_ROOT_INFO: ConfigDescriptionItem[] = [
    group(
        "Roses",
        "Самостоятельный owner роз False Earth среди травы: mesh + VAT-анимация раскрытия оригинала (Rose.glb / RoseLowPoly.glb, два LOD-меша поверх одного пула), lifecycle delay → grow → hold → die во vertex shader. Позиции живут в canonical data-field XZ порта мира и переживают WORLD_SCROLL; высота берётся из WorldField на GPU.",
        [
            "Порты: мир (якорь, field↔world, spawn-маска, uniforms высоты), ветер, контакт actor, свет, фронт закраски травы. Без порта — плоскость y=0, безветрие, без контакта, manual свет.",
            "Рост: по фронту закраски травы (Grass Touch Growth) или постоянный ambient-посев вокруг якоря; за despawn_radius роза увядает досрочно. Burst через кнопку/API сеет пачку вокруг точки.",
            "Пресет переписывает Spawn/Touch/Lifecycle/Light/Motion in-place; блок Rose (сама роза) и master ⏻ пресетом не меняются; по умолчанию Off. Ручная правка → custom.",
            "Стоимость submission: alive records проходят active-chunk residency и frustum единственной optimizationCamera, затем компактуются сразу в High/Low buffers. auto отправляет до двух draw, high/low — до одного; render-pass camera не меняет выбор. CPU — throttled tick посева.",
            "Ассеты и материал — False Earth (Ming-Jyun Hung, MIT — LICENSE.momentchan-false-earth.txt).",
        ],
    ),
    field("preset", "пресет", "Последний применённый набор значений блоков; выбор мгновенно переписывает блоки и сохраняет их.", [
        "false_earth — как в оригинале: розы только от касания/волны закраски, lifecycle 2–5 с.",
        "custom — значения как есть; любая ручная правка возвращает сюда.",
        "burst_only — рост от касания выключен, розы появляются только всплесками.",
    ]),
];

export const ROSES_ROOT_MONITORS: MonitorListItem[] = [
    { key: "alive", label: "живых роз" },
    { key: "ambient", label: "из них ambient" },
    { key: "capacity", label: "пул · capacity" },
    { key: "resident", label: "resident · active chunks" },
    { key: "chunk_culled", label: "chunk culled" },
    { key: "frustum_culled", label: "frustum culled" },
    { key: "high_submitted", label: "high submitted" },
    { key: "low_submitted", label: "low submitted" },
    { key: "submitted_instances", label: "submitted instances" },
    { key: "draw_calls", label: "rose draw calls" },
    { key: "candidate_triangles", label: "candidate triangles · submitted" },
    { key: "world_source", label: "мир" },
    { key: "wind_source", label: "ветер" },
    { key: "contact_source", label: "контакт" },
    { key: "light_source", label: "свет" },
    { key: "last_burst", label: "последний burst" },
    { key: "grass_source", label: "трава · порт" },
    { key: "contact_bursts", label: "роз/burst-ов от касания" },
    { key: "assets", label: "ассеты розы" },
];

export const ROSES_SPAWN_INFO: ConfigDescriptionItem[] = [
    group(
        "Pool & spawn",
        "GPU-пул фиксированного размера и правила посева. Роза занимает слот от появления до конца увядания; ambient и burst делят один пул.",
        [
            "Изменение capacity пересоздаёт instance-буферы и сбрасывает живые розы; остальные поля — только числа CPU.",
            "Spawn-маска порта мира решает, где розам расти (обычно Ground Mask × плотность травы); mask_threshold — порог.",
        ],
    ),
    field("capacity", "пул", "Максимум одновременно живых роз (ambient + burst); пересоздаёт буферы."),
    field("ambient_enabled", "постоянный посев", "Поддерживать target_count живых роз вокруг якоря; выключено — только burst."),
    field("target_count", "сколько держать", "Целевое число живых ambient-роз; посев останавливается при достижении."),
    field("radius", "кольцо посева", "Мин/макс расстояние от якоря для новых роз, world units."),
    field("despawn_radius", "радиус ухода", "Дальше — роза начинает увядать досрочно (непроросшие снимаются сразу)."),
    field("spawn_interval_s", "период посева", "Секунды между попытками посева; в тот же tick идут увядание далёких и освобождение слотов."),
    field("spawn_batch", "кандидатов за tick", "Сколько случайных точек проверяется за одну попытку."),
    field("min_spacing", "мин. расстояние", "Минимальная дистанция до уже живой розы, world units (0 — без проверки)."),
    field("mask_threshold", "порог маски", "Ниже этого значения spawn-маски порта роза тут не сеется."),
    field("burst_count", "роз в burst", "Сколько роз сеет один burst (кнопка/порт) по умолчанию."),
    field("burst_radius", "радиус burst", "Радиус диска burst вокруг точки, world units."),
];

export const ROSES_CONTACT_SPAWN_INFO: ConfigDescriptionItem[] = [
    group(
        "Grass touch growth",
        "Схема False Earth «impact → закраска травы → рост роз → увядание». wave — розы рождаются по фронту закраски Island Influence травы (порт фронта Grass): волна цвета идёт — за ней вырастают розы; touch — burst-ы в точке контакта (Grass energy surface port). Дальше обычный lifecycle grow → hold → die.",
        [
            "wave требует Grass → Interaction → Pressure Pulse → Island Influence включённым; иначе монитор «трава · порт» назовёт причину.",
            "Плотность волны — wave_chance (вероятность розы на клетку фронта) и min_spacing из Spawn; pool_share ограничивает долю пула.",
            "touch: burst-ы вдоль пути контакта, не чаще cooldown и не ближе min_distance к предыдущему.",
        ],
    ),
    field("enabled", "включено", "Рост роз от касания травы."),
    field("mode", "режим", "wave — по фронту закраски; touch — в точке касания."),
    field("wave_chance", "плотность волны", "Вероятность розы на клетке фронта (0..1)."),
    field("wave_min_strength", "порог фронта", "Минимальная сила фронта (0..1) для посева."),
    field("pressure_threshold", "порог закраски", "Минимальный фактический stamp контакта (0..1); ниже — касание слишком слабое."),
    field("radius_scale", "радиус × контакт", "Радиус burst = радиус контакта × scale: розы растут только в закрашенном пятне."),
    field("count", "роз в burst", "Сколько роз рождает одно касание."),
    field("min_distance", "мин. дистанция", "Следующий burst не ближе этого расстояния к предыдущему, world units."),
    field("cooldown_s", "пауза", "Секунды между burst-ами касания."),
    field("pool_share", "доля пула", "Рост от касания останавливается, когда живых роз больше этой доли пула."),
];

export const ROSES_LIFECYCLE_INFO: ConfigDescriptionItem[] = [
    group("Lifecycle", "Абсолютные секунды фаз пишутся в instance-атрибут при посеве; shader считает рост/удержание/увядание сам. Диапазоны выбираются seed розы.", [
        "Досрочное увядание (радиус ухода) стартует из достигнутой фазы без скачка.",
    ]),
    field("delay_s", "пауза", "Пауза от появления до начала роста, с (роза ещё не видна)."),
    field("grow_s", "рост", "Длительность роста стебля, листьев и раскрытия, с."),
    field("hold_s", "цветение", "Сколько роза держится раскрытой, с."),
    field("die_s", "увядание", "Длительность увядания: поникание, потемнение, схлопывание, с."),
];

export const ROSES_COLOR_INFO: ConfigDescriptionItem[] = [
    group(
        "Light & glow",
        "Направленная half-lambert светотень, просвечивание лепестков и fresnel-сияние контура с бегущей волной (emissive оригинала: fresnelPower 4.2 × 0.2 + белая волна 0.4). Цвет лепестка и стебля — в Rose (текстура и зелёные оригинала). Не Light сцены и не второй pass; слои bounded и screen-композиция.",
        [
            "Свет: world — через light-port (солнце сцены), manual — азимут/возвышение здесь; без провайдера world молча падает в manual (монитор «свет» в ⓘ корня).",
            "Сияние питает Bloom, если он включён.",
        ],
    ),
    field("light_source", "источник света", "world — читать sun через light-port; manual — азимут/возвышение ниже."),
    field("light_azimuth_deg", "азимут", "Направление на свет в плоскости XZ, градусы; 0 = +X, 90 = +Z."),
    field("light_elevation_deg", "возвышение", "Угол света над горизонтом, градусы."),
    field("light_color", "цвет света", "Цвет просвечивания; при world с известным цветом провайдера заменяется им."),
    field("diffuse", "светотень", "Сила half-lambert по направлению света."),
    field("backlight", "просвечивание", "Свет сквозь лепесток под скользящим углом взгляда."),
    field("rim_glow", "сияние контура", "Fresnel-подсветка края лепестков (питает Bloom)."),
    field("rim_power", "степень контура", "Крутизна fresnel: больше — уже полоса у контура."),
    field("glow_color", "цвет сияния", "Цвет контура и бегущей волны."),
    field("glow_wave", "бегущая волна", "Сила световой волны, бегущей по лепестку от основания к краю."),
];

export const ROSES_MOTION_INFO: ConfigDescriptionItem[] = [
    group(
        "Wind & contact",
        "Откуда розы берут ветер и контакт героя. Само качание (сдвиг верхней части по полю ветра) и толчок (radial push от героя, как космонавт в оригинале) — во vertex shader, параметры — в Rose.",
        [
            "Ветер: world — направление и нагрузка World Wind (нагрузка = скорость / wind_full_speed), local — fbm-поле оригинала по local_direction; направление сглаживается 0.35 с.",
            "Контакт: радиус героя × contact_radius_scale задаёт радиус доворота; сила толчка — по близости героя к земле, сглажена 0.12 с.",
        ],
    ),
    field("wind_enabled", "ветер", "Включает качание от ветра."),
    field("wind_source", "источник ветра", "local — fbm-поле ветра оригинала по local_direction (сила — Rose → wind_*); world — направление и нагрузка World Wind."),
    field("wind_full_speed", "полная скорость", "Скорость World Wind, при которой нагрузка качания = 1 (режим world)."),
    field("local_direction_deg", "local · направление", "Направление ветра без провайдера, градусы (0 = +X, 90 = +Z)."),
    field("local_speed", "local · скорость", "Скорость ветра без провайдера, world units/s."),
    field("contact_enabled", "контакт", "Включает реакцию на actor через contact-порт."),
    field("contact_radius_scale", "множитель радиуса", "Радиус контакта = радиус actor × множитель."),
];
