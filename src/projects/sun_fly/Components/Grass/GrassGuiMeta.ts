import type { ConfigDescriptionItem, MonitorListItem } from "../../../../base/tweakpane/TweakpaneTools";

export const GRASS_ROOT_INFO: ConfigDescriptionItem[] = [
    { name: "enabled", desc: "Включает или скрывает весь слой травы." },
    { name: "ch_size", desc: "Размер окна чанка травы. Чем больше значение, тем шире область инстансов вокруг героя." },
    { name: "ch_size_c", desc: "Размер центральной зоны травы. Между центром и outer-кольцом строится overlap-band для мягкого перехода плотности." },
    { name: "w / h", desc: "Ширина и базовая высота одной травинки до шейдерных изгибов." },
    { name: "fill", desc: "Если включено, трава красится градиентом bottom -> top. Если выключено, берётся исходная цветная текстура." },
    { name: "bottom / top", desc: "Нижний и верхний цвета градиентной заливки травы." },
];

export const GRASS_OUTLINE_INFO: ConfigDescriptionItem[] = [
    { name: "enable", desc: "Включает режим окантовки травы." },
    { name: "width", desc: "Толщина линии окантовки по alpha-маске травинки." },
    { name: "color", desc: "Основной цвет контура." },
    { name: "glow", desc: "Цвет свечения вдоль контура. Используется поверх обычного цвета окантовки." },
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

export const GRASS_INTERACTION_INFO = {
    root: [
        { name: "enable", desc: "Включает trail-memory и применение следа к траве." },
    ] as ConfigDescriptionItem[],
    space: [
        { name: "ch_size", desc: "Размер окна памяти trail вокруг героя. Больше окно дольше удерживает длинный хвост." },
        { name: "resolution", desc: "Разрешение debug/trail-карты. Больше значение даёт чище след, но тяжелее память и sampling." },
    ] as ConfigDescriptionItem[],
    shape: [
        { name: "radius / softness / scatter", desc: "Базовый размер, мягкость и шум контактной маски." },
        { name: "c_back", desc: "Ширина центрального канала classic-следа. Меньше значение сильнее разводит траву в стороны." },
        { name: "spread / thin", desc: "Вторая вариация формы. При росте скорости сильнее раскрывает след влево и вправо и сужает центр." },
        { name: "r_height", desc: "Линейная высота входа pressure. На высоте r_height сила 0, на земле сила 1." },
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
        { name: "preview / p_height / p_opacity / p_mode", desc: "Preview-plane стоит от поверхности мира + p_height. Это удобно для неровного рельефа." },
        { name: "dbg_h / dbg_h_k", desc: "Текущая высота героя над поверхностью и линейный коэффициент применения pressure от r_height до земли." },
        { name: "dbg_speed / dbg_spd_k / dbg_force / dbg_hold", desc: "Живые значения скорости, speed-blend, итоговой силы stamp и stationary hold-режима." },
        { name: "shape meter", desc: "При открытом Shape -> Info рядом с героем рисуется world-space meter от земли до r_height. Он показывает, какой участок высоты уже включает pressure." },
    ] as ConfigDescriptionItem[],
} as const;

export const GRASS_RESPONSE_GRAPH_MONITORS: MonitorListItem[] = [
    { key: "speed", label: "speed", view: "graph", min: 0, max: 6 },
    { key: "speed_blend", label: "speed_k", view: "graph", min: 0, max: 1 },
];

export const GRASS_SHAPE_GRAPH_MONITORS: MonitorListItem[] = [
    { key: "height_above", label: "h", view: "graph", min: 0, max: 3 },
    { key: "height_factor", label: "h_k", view: "graph", min: 0, max: 1 },
];

export const GRASS_DEBUG_INFO_MONITORS: MonitorListItem[] = [
    { key: "speed", label: "dbg_speed", view: "graph", min: 0, max: 6 },
    { key: "speed_blend", label: "dbg_spd_k", view: "graph", min: 0, max: 1 },
    { key: "height_above", label: "dbg_h", view: "graph", min: 0, max: 3 },
    { key: "height_factor", label: "dbg_h_k", view: "graph", min: 0, max: 1 },
    { key: "stamp_force", label: "dbg_force", view: "graph", min: 0, max: 1 },
    { key: "static_hold", label: "dbg_hold", view: "graph", min: 0, max: 1 },
];

export const GRASS_FIELD_INFO: ConfigDescriptionItem[] = [
    { name: "flow_follow", desc: "Множитель следования травы за движением world field. Меняет только визуальный carrier травы, не trail-memory." },
];

export const GRASS_WIND_INTERNALS_INFO: ConfigDescriptionItem[] = [
    { name: "time_scale", desc: "Множитель времени ветровой волны в vertex shader." },
    { name: "noise_bias", desc: "Смещение шума ветра перед вычислением угла изгиба." },
    { name: "wind_amp", desc: "Амплитуда ветрового изгиба после шума." },
];

export const GRASS_DENSITY_INFO: ConfigDescriptionItem[] = [
    { name: "center_count", desc: "Количество инстансов травы в центральной зоне ch_size_c." },
    { name: "outer_count", desc: "Количество инстансов травы во внешнем кольце между ch_size_c и ch_size." },
];
