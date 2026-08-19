import type { ConfigDescriptionItem, DebugLegendItem, MonitorListItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";

import { CHUNK_TIER_COLORS, CHUNK_TRACE_FOCUS_COLOR } from "../WorldField/ChunkTierColors";
import type { WaterDebugChannels, WaterPresetName } from "./WaterConfig";

/** GuiMeta Water: подписи, описания, структура; runtime и config сюда не заходят. */
export const WATER_GUI = {
    folder: "Water (Вода)",
    accent: "#3fc1e6",
    groups: {
        surface: { title: "Surface (Поверхность)", accent: "#7fd6ff" },
        waves: { title: "Waves (Волны)", accent: "#5cb8ff" },
        color: { title: "Color & Light (Цвет и свет)", accent: "#ffd27a" },
        wake: { title: "Wake (След)", accent: "#a5f0ff" },
        cull: { title: "Culling & Budget (Отсечение и бюджет)", accent: "#ff9d6b" },
    },
    sections: {
        look: "Look (Вид, как в примере)",
        advanced: "Advanced (Подробно)",
        ocean: "Ocean shading (Океан, как в примере)",
        body: "Body (Тело воды, режим shallow)",
        sky: "Sky & Fresnel (Небо и френель)",
        sun: "Sun (Солнце)",
        foam: "Foam (Пена)",
        distance: "Distance (Даль)",
        micro: "Micro detail (Микроволны)",
        wind: "Wind (Ветер)",
        render: "Render (Отрисовка)",
        profiler: "Profiler (Профилировщик)",
    },
    actions: {
        measure: "Measure A/B 3 s (Замер A/B 3 с)",
        clearWake: "Clear wake (Стереть след)",
        rescan: "Rescan coverage (Пересчитать покрытие)",
    },
} as const;

export const WATER_PRESET_OPTIONS: Record<string, WaterPresetName> = {
    "custom (вручную)": "custom",
    "calm_lake (тихое озеро)": "calm_lake",
    "sea_breeze (морской бриз)": "sea_breeze",
    "crystal_shallows (хрустальное мелководье)": "crystal_shallows",
    "storm (шторм)": "storm",
    "perf_min (минимум цены)": "perf_min",
};

export const WATER_SOURCE_OPTIONS = { manual: "manual", world: "world" } as const;

/** Режим шейдинга: ocean — рецепт примера dli/waves (непрозрачно), shallow — прозрачная по глубине. */
export const WATER_SHADING_OPTIONS = {
    "ocean (как в примере)": "ocean",
    "shallow (прозрачная по глубине)": "shallow",
} as const;

/**
 * Цвета world-debug воды: видимые/скрытые тайлы — общие chunk-токены near/far,
 * якорь — общий focus-токен, след — accent воды. Локальные HEX-дубли запрещены.
 */
export const WATER_DEBUG_COLORS = {
    tiles: CHUNK_TIER_COLORS.near,
    culled: CHUNK_TIER_COLORS.far,
    wake: WATER_GUI.accent,
    anchor: CHUNK_TRACE_FOCUS_COLOR,
} as const;

/** Легенда `D`: каждый элемент — реальный channel в config.debug.channels. */
export function createWaterDebugLegend(
    channels: WaterDebugChannels,
    onChange: () => void,
): DebugLegendItem[] {
    const item = (id: keyof WaterDebugChannels, label: string, description: string, shape: DebugLegendItem["shape"]): DebugLegendItem => ({
        id: `water.${id}`,
        label,
        description,
        color: WATER_DEBUG_COLORS[id],
        shape,
        channel: {
            isEnabled: () => channels[id] !== false,
            setEnabled: (enabled) => {
                channels[id] = enabled;
                onChange();
            },
        },
    });
    return [
        item("tiles", "tiles (нарисованные тайлы)", "Контуры тайлов, прошедших coverage и frustum в текущем render pass.", "area"),
        item("culled", "culled (скрыты coverage в кадре)", "Тайлы в пирамиде камеры, полностью выше уровня воды по CPU-высотам — не рисуются; крест внутри.", "area"),
        item("wake", "wake (точки следа)", "Живые точки кольцевого буфера следа: крест радиуса пятна, вертикаль — сила.", "point"),
        item("anchor", "anchor (якорь сетки)", "Production focus (несглаженный якорь) — центр ближней сетки и затухания волн.", "point"),
    ];
}

function group(name: string, desc: string, bullets: readonly string[] = []): ConfigDescriptionItem {
    return { name, desc, bullets, fieldHelp: false };
}

function field(name: string, label: string, desc: string, bullets: readonly string[] = []): ConfigDescriptionItem {
    return { name, label, desc, bullets, showInInfo: false };
}

export const WATER_ROOT_INFO: ConfigDescriptionItem[] = [
    group(
        "Water",
        "Отдельный слой воды рядом с землёй: горизонтальная поверхность на уровне level, видимая там, где рельеф ниже уровня (низины, скрытые маской земли). Один проход, без RTT: сетка тайлов вокруг production focus + плоское дальнее кольцо, Gerstner-волны, отражение неба по Шлику, блик солнца, пена и след героя. Глубина = уровень − высота рельефа из той же height texture, что у земли (getPosInMesh), поэтому берег совпадает с MorphMesh без второй карты.",
        [
            "Порты: мир (якорь, field↔world, высота CPU, uniforms высоты), ветер, контакт actor, свет/небо. Без порта — плоскость без рельефа (вода везде), безветрие, без следа, manual свет.",
            "Отсечение обязательно: coverage (тайл целиком выше воды по CPU-высотам — не рисуется), frustum (AABB против камеры), дальнее кольцо одним draw. Итого 1–2 draw call на кадр.",
            "Стоимость: вершины = видимые тайлы × tile_quads² × 2 треугольника + кольцо; фрагмент = Gerstner count + 3 микроволны + след в bounding-круге + 1 texel рельефа. Мониторы ⓘ и D показывают реальные счётчики; профилировщик — GPU ms.",
            "Пресет переписывает Surface/Waves/Color/Wake/Culling/Render in-place; ручная правка → custom. Master ⏻ и debug пресетом не меняются, по умолчанию Off.",
            "Формулы Gerstner — GPU Gems 1 гл. 1 (собственная реализация); FFT dli/waves не переносился (см. NOTES.ru.md).",
        ],
    ),
    field("preset", "пресет", "Последний применённый набор значений блоков; выбор мгновенно переписывает блоки и сохраняет их.", [
        "custom — значения как есть; любая ручная правка возвращает сюда.",
        "perf_min — минимальная цена: 5 тайлов радиуса, 8 квадов, 2 волны, без пены и следа.",
    ]),
];

export const WATER_ROOT_MONITORS: MonitorListItem[] = [
    { key: "tiles_visible", label: "тайлов нарисовано" },
    { key: "tiles_total", label: "тайлов в сетке" },
    { key: "tiles_frustum_culled", label: "отсечено frustum" },
    { key: "tiles_coverage_culled", label: "отсечено coverage" },
    { key: "tiles_pending", label: "ждут высоты" },
    { key: "triangles", label: "треугольников" },
    { key: "draw_calls", label: "draw calls" },
    { key: "wake_points", label: "точек следа" },
    { key: "height_source", label: "источник высоты" },
    { key: "world_source", label: "мир" },
    { key: "wind_source", label: "ветер" },
    { key: "contact_source", label: "контакт" },
    { key: "light_source", label: "свет" },
];

export const WATER_PROFILER_INFO: ConfigDescriptionItem[] = [
    group(
        "Profiler",
        "Измеренная, а не предполагаемая цена воды. GPU ms — сумма timer query вокруг draw'ов воды (EXT_disjoint_timer_query_webgl2; в браузерах без расширения — «нет»), CPU — update/cull через performance.now(), p50/p95 — кольцо 120 кадров. Кнопка Measure A/B скрывает воду на 3 с, затем показывает на 3 с и пишет p50/p95 обеих фаз и разницу; config не трогается. Работает только при включённом profiler, иначе нулевая стоимость.",
    ),
];

export const WATER_PROFILER_MONITORS: MonitorListItem[] = [
    { key: "gpu_available", label: "GPU timer" },
    { key: "gpu_ms", label: "GPU ms (EMA)", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "gpu_last_ms", label: "GPU ms (кадр)", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "cpu_update_ms", label: "CPU update ms", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "cpu_cull_ms", label: "CPU cull ms", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "frame_p50_ms", label: "кадр p50 ms", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "frame_p95_ms", label: "кадр p95 ms", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "ab_phase", label: "A/B фаза" },
    { key: "ab_off_p50", label: "A/B off p50", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "ab_off_p95", label: "A/B off p95", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "ab_on_p50", label: "A/B on p50", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "ab_on_p95", label: "A/B on p95", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "ab_delta_p50", label: "A/B Δ p50 ms", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "ab_delta_p95", label: "A/B Δ p95 ms", format: (v: number) => Number(v || 0).toFixed(2) },
];

export const WATER_SURFACE_INFO: ConfigDescriptionItem[] = [
    group(
        "Surface",
        "Где лежит вода и как нарезана. Ближняя сетка (2·radius_tiles)² тайлов по tile_size вокруг снапнутого якоря — только она получает волны и след; дальше — плоское кольцо до far_extent одним draw. Волны гаснут к границе сетки полосой wave_fade, поэтому стык с кольцом бесшовный.",
        [
            "Смена tile_quads/far_quads/far_extent пересоздаёт геометрию (редко и дёшево); остальное — uniforms/раскладка.",
            "Стоимость ≈ видимые тайлы × tile_quads² × 2 треугольника. tile_size 5 = ячейка мира; radius_tiles 8 → 16×16 тайлов, 80 wu.",
        ],
    ),
    field("level", "уровень", "World Y поверхности. В v01 маска земли скрывает рельеф около 0 — вода видна ровно в этих низинах."),
    field("tile_size", "тайл", "Сторона тайла, world units. Меньше — точнее отсечение, больше тайлов на CPU."),
    field("tile_quads", "квадов на тайл", "Плотность вершин тайла; шаг = tile_size / tile_quads. Влияет на форму волн и на вершинную цену."),
    field("radius_tiles", "радиус, тайлов", "Полуширина ближней сетки в тайлах. Дальше волн нет — только кольцо."),
    field("far_enabled", "дальнее кольцо", "Плоская вода до far_extent одним draw. Выключено — за сеткой воды нет."),
    field("far_extent", "даль кольца", "Внешняя граница кольца от якоря, world units."),
    field("far_quads", "сегментов кольца", "Сегментов на сторону внутреннего края кольца (плотность к сетке)."),
    field("wave_fade", "затухание волн", "Ширина полосы, где амплитуда волн падает до нуля перед границей сетки, world units."),
];

export const WATER_WAVES_INFO: ConfigDescriptionItem[] = [
    group(
        "Waves",
        "Три ручки как в примере dli/waves (Resources/waves-master): size — масштаб всего волнового поля (длины, амплитуды, микрорябь; 1 = базовые значения ниже, 0.3 ≈ масштаб птицы), wind_speed — сила ветра (амплитуды), steepness — choppiness (крутизна гребней Gerstner). Плюс time_scale — общий множитель скорости времени (0 — вода замирает, след живёт). Под ними «Advanced»: набор Gerstner-волн (длины/амплитуды по геометрической прогрессии, направления — базовое ± spread, скорость по дисперсии глубокой воды c ∝ √L) и три микроволны только в нормали.",
        [
            "Внутренний ветер выключен по умолчанию: wind_follow берёт направление и часть амплитуды из World Wind (сглаживание 3 с); пока World Wind нестабилен, оставляйте off — направление задаёт direction_deg.",
            "Стоимость на фрагмент ≈ count синусов/косинусов + 3 микроволны; size/wind_speed/time_scale цену не меняют.",
        ],
    ),
    field("enabled", "включены", "Выключено — плоская поверхность (только микроволны и след)."),
    field("size", "size (масштаб)", "Множитель длин и амплитуд всего набора и микроволн, как «Size» в примере. Меньше — мельче и медленнее (c ∝ √L)."),
    field("wind_speed", "wind (сила ветра)", "Множитель амплитуд, как «Wind speed» в примере: 0 — гладь, 1 — базовые амплитуды, 2–3 — шторм."),
    field("steepness", "choppiness (крутизна)", "Q Gerstner, как «Choppiness» в примере: 0 — синус, 1 — острые гребни (сумма нормируется, петель нет)."),
    field("time_scale", "скорость времени", "Множитель угловых частот волн и микроряби: 0 — поле замирает; 1 — физическая дисперсия."),
    field("direction_deg", "направление", "Куда идут волны без ветра, градусы (0 = +X, 90 = +Z)."),
    field("wind_follow", "внутренний ветер", "on — направление и часть амплитуды из wind-порта World Wind (сглаживание 3 с); off — только direction_deg."),
    field("count", "число волн", "1..8 Gerstner-волн."),
    field("amplitude", "амплитуда", "Амплитуда самой длинной волны при size = 1, wind_speed = 1, world units; следующие × amplitude_ratio."),
    field("wavelength", "длина", "Длина самой длинной волны при size = 1, world units; следующие × octave_ratio."),
    field("speed", "скорость", "Фазовая скорость базовой волны при size = 1, world units/s (остальные по √L, всё × time_scale)."),
    field("spread_deg", "разброс", "±градусов разброса направлений между волнами."),
    field("octave_ratio", "отношение длин", "Множитель длины между соседними волнами."),
    field("amplitude_ratio", "отношение амплитуд", "Множитель амплитуды между соседними волнами."),
    field("wind_amp", "ветер → амплитуда", "При wind_follow: доля амплитуды, управляемая скоростью World Wind (0 — только направление)."),
    field("wind_full_speed", "полный ветер", "Скорость World Wind, при которой амплитуда полная, world units/s."),
    field("micro_strength", "микроволны", "Сила микроряби в нормали (освещение), 0..1."),
    field("micro_scale", "масштаб микроволн", "Длина микроволн при size = 1, world units."),
    field("micro_speed", "скорость микроволн", "Скорость микроряби при time_scale = 1, world units/s."),
    field("micro_fade", "гашение микроволн", "Дистанции камеры, между которыми микрорябь гаснет (против алиасинга)."),
];

export const WATER_COLOR_INFO: ConfigDescriptionItem[] = [
    group(
        "Colour & light",
        "shading = ocean — рецепт примера dli/waves: непрозрачная вода, fresnel = 0.02 + 0.98·(1−N·V)^p, отражение = fresnel·(sky_color·sky_intensity), тело = (1−fresnel)·ocean_color·небо·(N·sun), итог 1−exp(−цвет·exposure) (HDR → экран). shading = shallow — прозрачная вода по глубине: shallow → deep через exp(−depth·absorption), alpha по глубине плюс френель, небо — градиент зенит/горизонт по отражённому лучу. Общее: блик солнца по Блинну-Фонгу (гаснет вдали), мягкий берег shore_fade (+ depth_bias·дистанция против z-fighting), пена берега/гребней/следа, вдали цвет уходит к horizon. Не свет сцены и не второй pass; блик и пена питают Bloom.",
        [
            "sky_source/sun_source world — через light-порт (CloudField); без провайдера молча падает в manual (монитор «свет»). В режиме ocean при sky_source = world HDR-небо = градиент zenith/horizon порта × sky_intensity (день/ночь следуют за небом сцены), при manual — sky_color × sky_intensity как в примере.",
        ],
    ),
    field("shading", "режим", "ocean — как в примере (непрозрачно, HDR-небо, экспозиция); shallow — прозрачная по глубине."),
    field("ocean_color", "цвет океана", "Цвет тела воды режима ocean (пример: 0.004/0.016/0.047 в линейном ≈ #0d223d в sRGB)."),
    field("sky_color", "цвет неба (ocean)", "Оттенок HDR-неба режима ocean при sky_source = manual; яркость задаёт sky_intensity (пример: #88e0ff × 12.8 = (3.2, 9.6, 12.8))."),
    field("sky_intensity", "яркость неба", "HDR-множитель неба в режиме ocean: для sky_color (manual) или для градиента zenith/horizon light-порта (world). Меньше — темнее и синее под скользящим взглядом камеры птицы (6–8), 12.8 — как в примере."),
    field("exposure", "экспозиция", "Tone-map 1−exp(−цвет·exposure): меньше — темнее и насыщеннее (пример 0.35)."),
    field("shallow", "мелководье", "Цвет тела воды на нулевой глубине (shallow)."),
    field("deep", "глубина", "Цвет тела воды на большой глубине (shallow)."),
    field("absorption", "поглощение", "1/world unit: скорость ухода к deep с глубиной (shallow)."),
    field("opacity", "непрозрачность", "Максимальная alpha воды (в ocean тоже: 1 — как в примере)."),
    field("shore_fade", "мягкий берег", "Глубина, на которой alpha выходит на opacity, world units."),
    field("sky_source", "источник неба", "world — цвета из light-порта (в ocean × sky_intensity); manual — zenith/horizon ниже (в ocean — sky_color)."),
    field("zenith", "зенит", "Цвет неба вверх (manual)."),
    field("horizon", "горизонт", "Цвет неба у горизонта (manual) и цвет ухода вдали."),
    field("fresnel_power", "степень френеля", "Показатель (1−N·V)^p: больше — уже полоса отражения."),
    field("fresnel_strength", "сила отражения", "Множитель отражения неба."),
    field("fresnel_alpha", "френель → alpha", "Только shallow: насколько скользящий взгляд делает мелководье непрозрачнее."),
    field("sun_source", "источник солнца", "world — направление/цвет из light-порта; manual — азимут/возвышение ниже."),
    field("sun_azimuth_deg", "азимут", "Направление на солнце в XZ, градусы (manual)."),
    field("sun_elevation_deg", "возвышение", "Угол солнца над горизонтом, градусы (manual)."),
    field("sun_color", "цвет солнца", "Цвет блика (manual или без цвета у провайдера)."),
    field("sun_power", "резкость блика", "Показатель Блинна-Фонга: больше — меньше пятно."),
    field("sun_strength", "сила блика", "Множитель блика (питает Bloom)."),
    field("foam_enabled", "пена", "Береговая пена, пена гребней и следа."),
    field("foam_color", "цвет пены", "Цвет пены."),
    field("foam_shore_depth", "глубина береговой пены", "До этой глубины у берега пена, world units."),
    field("foam_crest", "пена гребней", "Пена по сжатию Gerstner на гребнях, 0..1."),
    field("foam_intensity", "яркость пены", "Общий множитель пены."),
    field("far_fade", "даль", "Дистанции камеры начала и конца ухода к horizon, world units."),
    field("far_color_mix", "доля дали", "Насколько вдали цвет уходит к horizon."),
];

export const WATER_WAKE_INFO: ConfigDescriptionItem[] = [
    group(
        "Wake",
        "След героя: кольцевой буфер контактов в canonical field XZ (переживает WORLD_SCROLL). Точка пишется, когда contact point героя ниже level + touch_height, рельеф под ним ниже уровня воды и скорость ≥ speed_min; не чаще interval_s и не ближе spacing. Каждая точка излучает расходящийся волновой пакет (высота + нормаль) и пятно пены, сила гаснет (1 − age/life)². Никаких текстур: ≤ 32 точек в uniform-массивах, shader считает только внутри bounding-круга.",
        [
            "История принадлежит воде, Hero лишь публикует контакт (MOVEMENT_RULES §7). Телепорт/placement сбрасывает буфер (markHeroPlacementDiscontinuity или скачок > teleport_distance).",
            "Стоимость: capacity итераций на фрагмент внутри круга следа и на вершины ближних тайлов.",
        ],
    ),
    field("enabled", "включён", "Писать и рисовать след."),
    field("capacity", "точек", "Ёмкость кольцевого буфера (4..32) = длина uniform-массивов."),
    field("spacing", "шаг", "Минимальный сдвиг между точками, world units."),
    field("interval_s", "интервал", "Минимальный интервал между точками, с."),
    field("life_s", "жизнь", "Время жизни точки, с."),
    field("radius_scale", "радиус × actor", "Радиус пятна = радиус actor × множитель."),
    field("ring_speed", "скорость кольца", "Скорость расширения волнового пакета, world units/s."),
    field("ring_wavelength", "длина кольца", "Длина кольцевой волны и ширина пакета, world units."),
    field("height", "высота кольца", "Амплитуда колец, world units."),
    field("foam", "пена следа", "Пена в пятне и на кольце, 0..1."),
    field("touch_height", "высота касания", "Контакт выше уровня воды больше этого — след не пишется, world units."),
    field("speed_min", "мин. скорость", "Ниже — следа нет, world units/s."),
    field("speed_full", "полная скорость", "Скорость полной силы следа, world units/s."),
    field("teleport_distance", "порог телепорта", "Скачок контакта дальше — буфер очищается, world units."),
];

export const WATER_CULL_INFO: ConfigDescriptionItem[] = [
    group(
        "Culling & budget",
        "Отсечение обязательно, оно и делает воду дешёвой. Coverage: CPU-выборки высоты по тайлу (coverage_samples² точек), тайл с минимумом выше level + амплитуда + margin не рисуется вовсе; кэш — плотное кольцо без аллокаций, заполняется от центра наружу в бюджете samples_per_frame, неизвестный тайл рисуется. Frustum: AABB тайла (с дрейфом Gerstner) против фактической render-камеры в onBeforeRender — свой у каждого camera pass. Render: depth write нужен screen-облакам, polygonOffset против z-fighting с пологим берегом вдали.",
        [
            "D показывает реальный результат: зелёные контуры — нарисованные тайлы, красные с крестом — скрытые coverage в кадре, точки следа, якорь.",
            "Профилировщик: GPU ms через EXT_disjoint_timer_query_webgl2 (Chrome), CPU ms update/cull, p50/p95 кадра, кнопка A/B (3 с без воды → 3 с с водой).",
        ],
    ),
    field("frustum", "frustum", "Отсекать тайлы вне пирамиды камеры."),
    field("coverage", "coverage", "Не рисовать тайлы, полностью лежащие выше уровня воды."),
    field("coverage_samples", "точек на сторону", "Сетка CPU-выборок высоты на тайл (2..5 → 4..25 точек)."),
    field("coverage_margin", "запас", "Запас над уровнем + амплитудой, world units: страхует минимум между точками."),
    field("samples_per_frame", "выборок за кадр", "CPU-бюджет проверки покрытия за кадр; 0 — не проверять (все тайлы видимы)."),
    field("refresh_s", "обновление", "Период повторной выборки тайла, с; 0 — только при смене решётки/ревизии рельефа."),
    field("shore_per_fragment", "берег на фрагмент", "Глубина по height texture на фрагмент (чёткий берег); выкл — интерполяция вершин (дешевле)."),
    field("depth_bias", "берег вдали", "Прибавка к мягкому берегу на единицу дистанции камеры: вдали мелководье растворяется раньше, чем плоскость воды начинает мерцать с пологим рельефом (z-fighting без log depth)."),
    field("depth_write", "писать depth", "Screen-облака и spirit видят воду как поверхность; выкл — вода не заслоняет их."),
    field("polygon_offset", "polygon offset", "Смещение глубины −1/−1 против z-fighting с почти горизонтальным берегом вдали."),
    field("double_sided", "двусторонняя", "Видна снизу (камера под водой)."),
    field("render_order", "порядок", "renderOrder мешей воды среди прозрачных объектов."),
    field("profiler", "профилировщик", "GPU timer query, CPU ms и p50/p95 в мониторах; выкл — нулевая стоимость."),
];
