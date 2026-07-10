import type { ConfigDescriptionItem, MonitorListItem } from "../../../../base/tweakpane/TweakpaneTools";

export const GRASS_ROOT_INFO: ConfigDescriptionItem[] = [
    { name: "enabled", desc: "Включает или скрывает весь слой травы." },
];

export const GRASS_SHAPE_INFO: ConfigDescriptionItem[] = [
    { name: "ch_size", desc: "Размер окна чанка травы. Чем больше значение, тем шире область инстансов вокруг героя." },
    { name: "ch_size_c", desc: "Размер центральной зоны травы. Между центром и outer-кольцом строится overlap-band для мягкого перехода плотности." },
    { name: "w / h", desc: "Ширина и базовая высота одной травинки до шейдерных изгибов." },
];

export const GRASS_APPEARANCE_INFO: ConfigDescriptionItem[] = [
    { name: "fill", desc: "Если включено, трава красится градиентом bottom -> top. Если выключено, берётся исходная цветная текстура." },
    { name: "bottom / top", desc: "Нижний и верхний цвета градиентной заливки травы." },
];

export const GRASS_OUTLINE_INFO: ConfigDescriptionItem[] = [
    { name: "enable", desc: "Включает режим окантовки травы." },
    { name: "width", desc: "Толщина линии окантовки по alpha-маске травинки." },
    { name: "color", desc: "Основной цвет контура." },
    { name: "glow", desc: "Цвет свечения вдоль контура. Используется поверх обычного цвета окантовки." },
];

export const GRASS_RENDER_MODES_INFO: ConfigDescriptionItem[] = [
    { name: "Outline", desc: "Альтернативный режим рендера травинки: вместо полной заливки виден контур по alpha-маске." },
    { name: "Color Pulse", desc: "Цветовая волна поверх текущего вида травы. Если Outline включен, pulse применяется к контуру; иначе к обычной заливке." },
    { name: "Wind Glow", desc: "Подсветка, привязанная к фазе ветрового изгиба: усиление давления красит кончики в down_color, отпускание — в up_color." },
];

export const GRASS_ANIMATION_INFO: ConfigDescriptionItem[] = [
    { name: "enable", desc: "Включает отдельную световую анимацию поверх травы или окантовки." },
    { name: "color", desc: "Цвет анимируемого свечения." },
    { name: "mix", desc: "Сила подмешивания анимационного цвета к текущему виду травы." },
    { name: "dur", desc: "Длительность одной волны анимации." },
    { name: "pause", desc: "Пауза между волнами анимации." },
    { name: "soft", desc: "Мягкость фронта анимационной волны." },
    { name: "scatter", desc: "Неровность и шумность распространения анимации по полю." },
];

export const GRASS_WIND_GLOW_INFO: ConfigDescriptionItem[] = [
    { name: "enable", desc: "Включает подсветку от ветровой волны. Это отдельный режим и не заменяет Color Pulse." },
    { name: "down / up", desc: "down_color используется когда ветровое давление на травинку растёт; up_color — когда давление отпускает травинку обратно." },
    { name: "mix", desc: "Сила подмешивания подсветки к текущему рендеру травы или outline." },
    { name: "threshold", desc: "Порог активности. Больше значение оставляет подсветку только на сильных фазах ветра; меньше — зажигает чаще." },
    { name: "soft", desc: "Мягкость входа подсветки вокруг threshold. Больше значение делает реакцию более плавной." },
    { name: "echo", desc: "Временной лаг сравнения wind wave. Больше значение даёт более длинное цветовое эхо фазы, меньше — более сухую реакцию." },
    { name: "tip", desc: "С какой высоты травинки начинается подсветка. 0 красит почти всю травинку, 0.7-0.9 оставляет только кончики." },
];

export const GRASS_INTERACTION_INFO = {
    root: [
        { name: "enable", desc: "Включает trail-memory и применение следа к траве." },
        { name: "mode", desc: "legacy включает Manual Legacy и выключает Actor Auto. actor включает Actor Auto и блокирует ручную legacy-папку." },
    ] as ConfigDescriptionItem[],
    space: [
        { name: "ch_size", desc: "Размер окна памяти trail вокруг героя. Больше окно дольше удерживает длинный хвост." },
        { name: "resolution", desc: "Разрешение debug/trail-карты. Больше значение даёт чище след, но тяжелее память и sampling." },
    ] as ConfigDescriptionItem[],
    shape: [
        { name: "Manual Legacy", desc: "Ручная настройка контакта. Доступна только в mode = legacy; пока оставляем её как рабочую базовую систему." },
        { name: "radius / softness / scatter", desc: "Размер, мягкость и шум контактной маски." },
        { name: "c_back", desc: "Ширина центрального канала classic-следа. Меньше значение сильнее разводит траву в стороны." },
        { name: "spread / thin", desc: "Вторая вариация формы. При росте скорости сильнее раскрывает след влево и вправо и сужает центр." },
        { name: "r_height", desc: "Линейная высота входа pressure. На высоте r_height сила 0, на земле сила 1." },
    ] as ConfigDescriptionItem[],
    actor: [
        { name: "Actor Auto", desc: "Автонастройка от actor-profile. Доступна только в mode = actor; legacy-параметры остаются художественной базой." },
        { name: "radius_k / height_k", desc: "Глобально масштабирует ширину и высотный порог actor-contact поверх legacy-базы." },
        { name: "pressure_k / edge_k", desc: "Глобальный gain силы и мягкости края записи. Обычно достаточно трогать только эти четыре actor-поля." },
        { name: "resolved", desc: "resolved_* и overlap ниже показывают реальные значения, которыми этот кадр пишет trail." },
    ] as ConfigDescriptionItem[],
    response: [
        { name: "pressure", desc: "Сила записи trail в память. Работает вместе с линейным height-factor и повторным проходом." },
        { name: "open / turn / close", desc: "Скорость входа силы, мягкость разворота направления и время отпускания trail." },
        { name: "spd_from / spd_to", desc: "Порог скорости, по которому считается speed_k = smoothstep(spd_from, spd_to, speed). Именно speed_k смешивает classic и split-вариации." },
    ] as ConfigDescriptionItem[],
    application: [
        { name: "tilt", desc: "Максимальный угол отклонения травы от trail-поля. Не пишет след, только применяет его к траве." },
        { name: "mix_dbg / mix / trail_only", desc: "Позволяет вручную смотреть pure trail-pose и процент применения без ветровой анимации." },
    ] as ConfigDescriptionItem[],
    debug: [
        { name: "D", desc: "Debug включается кнопкой D на папке Interaction. Внутри этой папки нет отдельного boolean, чтобы не путать режимы." },
        { name: "plane_h", desc: "Высота debug-plane над поверхностью. Увеличивай, если плоскость пересекается с рельефом." },
        { name: "opacity", desc: "Прозрачность debug-plane." },
        { name: "view", desc: "applied показывает реальную силу влияния на траву; direction — направление; stored/age/time_left/raw нужны для диагностики trail-memory." },
        { name: "dbg_h / dbg_h_k", desc: "Текущая высота героя над поверхностью и линейный коэффициент применения pressure от r_height до земли." },
        { name: "dbg_speed / dbg_spd_k / dbg_force / dbg_hold", desc: "Живые значения скорости, speed-blend, итоговой силы stamp и stationary hold-режима." },
        { name: "field/carry logs", desc: "Числа ниже показывают две конкурирующие системы координат. field_* — запись trail, carrier_* — применение к траве. Если local_* уплывают при стоянии на месте, найден доменный сдвиг." },
        { name: "root/center drift", desc: "root_delta_* = разница между visual flow и trail root shift. center_delta_* = разница между старой и новой формулой центра окна. Если одна из длин растёт вместе с движением, найден источник scale-сдвига." },
        { name: "window ratio", desc: "grass_win / trail_win показывает, не возникает ли скрытый scale из-за разных размеров окна травы и trail-окна." },
        { name: "height meter", desc: "При включенном Interaction Debug рядом с героем рисуется world-space meter от земли до активной высоты реакции. Он показывает, какой участок высоты уже включает pressure." },
    ] as ConfigDescriptionItem[],
} as const;

export const GRASS_RESPONSE_GRAPH_MONITORS: MonitorListItem[] = [
    { key: "speed", label: "speed", view: "graph", min: 0, max: 6 },
    { key: "speed_blend", label: "speed_k", view: "graph", min: 0, max: 1 },
];

export const GRASS_SHAPE_GRAPH_MONITORS: MonitorListItem[] = [
    { key: "height_above", label: "h", view: "graph", min: 0, max: 3 },
    { key: "height_factor", label: "h_k", view: "graph", min: 0, max: 1 },
    { key: "height_overlap", label: "overlap", view: "graph", min: -1, max: 3 },
    { key: "grass_react_h", label: "grass_h", view: "graph", min: 0, max: 3 },
    { key: "resolved_radius", label: "radius", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "resolved_softness", label: "soft", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "resolved_pressure", label: "press", format: (v: number) => Number(v || 0).toFixed(3) },
];

export const GRASS_DEBUG_INFO_MONITORS: MonitorListItem[] = [
    { key: "speed", label: "dbg_speed", view: "graph", min: 0, max: 6 },
    { key: "speed_blend", label: "dbg_spd_k", view: "graph", min: 0, max: 1 },
    { key: "height_above", label: "dbg_h", view: "graph", min: 0, max: 3 },
    { key: "height_factor", label: "dbg_h_k", view: "graph", min: 0, max: 1 },
    { key: "actor_bottom_h", label: "actor_bottom", view: "graph", min: 0, max: 3 },
    { key: "actor_height", label: "actor_h", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "actor_radius", label: "actor_r", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "actor_pressure", label: "actor_p", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "resolved_radius", label: "res_r", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "resolved_softness", label: "res_soft", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "resolved_pressure", label: "res_p", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "grass_react_h", label: "grass_h", view: "graph", min: 0, max: 3 },
    { key: "height_overlap", label: "overlap", view: "graph", min: -1, max: 3 },
    { key: "stamp_force", label: "dbg_force", view: "graph", min: 0, max: 1 },
    { key: "static_hold", label: "dbg_hold", view: "graph", min: 0, max: 1 },
    { key: "contact_field_x", label: "field_x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "contact_field_z", label: "field_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "mesh_field_x", label: "mesh_x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "mesh_field_z", label: "mesh_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "window_field_x", label: "win_x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "window_field_z", label: "win_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "flow_x", label: "flow_x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "flow_z", label: "flow_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "carrier_contact_x", label: "carry_x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "carrier_contact_z", label: "carry_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "center_legacy_x", label: "ctr_old_x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "center_legacy_z", label: "ctr_old_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "center_carrier_x", label: "ctr_new_x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "center_carrier_z", label: "ctr_new_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "local_legacy_x", label: "loc_old_x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "local_legacy_z", label: "loc_old_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "local_carrier_x", label: "loc_new_x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "local_carrier_z", label: "loc_new_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "interaction_root_x", label: "trail_root_x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "interaction_root_z", label: "trail_root_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "root_delta_x", label: "root_dx", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "root_delta_z", label: "root_dz", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "root_delta_len", label: "root_d", view: "graph", min: 0, max: 20 },
    { key: "center_delta_x", label: "ctr_dx", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "center_delta_z", label: "ctr_dz", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "center_delta_len", label: "ctr_d", view: "graph", min: 0, max: 20 },
    { key: "grass_window", label: "grass_win", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "trail_window", label: "trail_win", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "window_ratio", label: "win_k", format: (v: number) => Number(v || 0).toFixed(4) },
];

export const GRASS_FIELD_INFO: ConfigDescriptionItem[] = [
    { name: "flow_follow", desc: "Множитель следования визуального carrier-поля травы за world field. Это не ветер и не trail-memory." },
];

export const GRASS_WIND_INTERNALS_INFO: ConfigDescriptionItem[] = [
    { name: "wind_speed", desc: "Скорость движения ветровой волны. Если трава дергается слишком быстро, уменьшай это значение." },
    { name: "wind_wave", desc: "Масштаб шумового домена ветра. 1 сохраняет старое поведение; 0.1 делает движение чаще и шумнее; 2-3 делает волну шире и спокойнее." },
    { name: "wind_noise", desc: "Смещение шумового поля перед изгибом. Меняет характер и неоднородность покачивания." },
    { name: "wind_strength", desc: "Сила ветрового изгиба. Если травинки слишком резко качаются, уменьшай это значение." },
];

export const GRASS_DENSITY_INFO: ConfigDescriptionItem[] = [
    { name: "center_count", desc: "Количество инстансов травы в центральной зоне ch_size_c." },
    { name: "outer_count", desc: "Количество инстансов травы во внешнем кольце между ch_size_c и ch_size." },
    { name: "border_blend", desc: "Ширина переходной полосы высоты на границе центра, в долях ширины ch_size_c. Прячет ступень плотности между зонами. 0 выключает сглаживание." },
    { name: "density_c / density_out / density_k", desc: "Живые плотности зон (инстансов на кв. единицу) и их отношение. Чем ближе density_k к 1, тем незаметнее граница зон." },
];

export const GRASS_DENSITY_MONITORS: MonitorListItem[] = [
    { key: "density_c", label: "density_c", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "density_out", label: "density_out", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "density_k", label: "density_k", format: (v: number) => Number(v || 0).toFixed(3) },
];

export const GRASS_PER_CHUNK_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Переключает траву на per-chunk рендер. Работает только при Chunks -> Visual Runtime -> enabled: тогда используются chunk-меши, seed чанка и LOD/fade; без Visual Runtime остаётся legacy-трава.",
    },
    {
        name: "center/chunk / outer/chunk",
        desc: "Плотность: лезвий на один чанк в центральной зоне (внутри ch_size_c) и во внешнем кольце. При загрузке старого сейва выводятся из legacy center_count/outer_count делением на число чанков зоны — густота не меняется. Смена ch_size больше НЕ меняет плотность молча.",
    },
    {
        name: "fade_ch",
        desc: "Полоса появления в чанках за окном травы: чанк в полосе рождается с укороченными лезвиями (высота = mix(0.12, 1, fade)) и дорастает к границе окна — вместо мигания на краю.",
    },
    {
        name: "mid density / far density",
        desc: "Множители плотности LOD-колец (границы колец — Visual runtime: near_ch/mid_ch). Mid дополнительно теряет прогиб от героя, far — ещё и пульс/свечение/обводку + лезвие из 2 сегментов вместо 10.",
    },
    {
        name: "max chunks",
        desc: "Предохранитель числа одновременно живых chunk-мешей. При превышении дальние чанки отбрасываются (monitor truncated + warn в консоли) — увеличить, если окно травы больше бюджета.",
    },
    {
        name: "мониторы",
        desc: "chunks — живые chunk-меши; instances — суммарные лезвия per-chunk режима; pooled — свободные меши в пуле; auto center/outer/total — расчётные тоталы (плотность x чанков зоны) для сравнения с legacy center_count/outer_count.",
    },
];

export const GRASS_PER_CHUNK_MONITORS: MonitorListItem[] = [
    { key: "chunks", label: "chunks", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "instances", label: "instances", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "pooled", label: "pooled", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "auto_center", label: "auto center", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "auto_outer", label: "auto outer", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "auto_total", label: "auto total", format: (v: number) => Number(v || 0).toFixed(0) },
];
