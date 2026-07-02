import type { ConfigDescriptionItem, MonitorListItem } from "../../../../base/tweakpane/TweakpaneTools";

export const SKY_BOX_LOOK_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Включает или скрывает весь SkyBox.",
    },
    {
        name: "glow",
        desc: "Общая яркость звезд и streak-эффекта.",
    },
    {
        name: "count_range",
        desc: "Interval статичной плотности звезд: max задает постоянную сетку, min задает видимую долю этой сетки. Не зависит от скорости эффекта.",
    },
    {
        name: "saturation",
        desc: "Насыщенность итогового цвета. 0 превращает skybox в серый debug-вид.",
    },
    {
        name: "length / width",
        desc: "Форма простого tunnel-streak: length вытягивает ячейку по оси front -> rear, width расширяет ее по углу трубы.",
    },
    {
        name: "rgb_spread",
        desc: "Interval-диапазон расхождения RGB-каналов: текущее значение идет от min к max по motion. Старый одиночный rgbSpread используется как max.",
    },
    {
        name: "debug",
        desc: "final рисует итог, direction показывает rear/side/front маски, stars показывает статичные точки, streaks показывает движущийся tunnel-слой.",
    },
];

export const SKY_BOX_MOTION_INFO: ConfigDescriptionItem[] = [
    {
        name: "speed",
        desc: "manual effect — ручная сила эффекта только когда follow hero выключен. При follow hero движение приходит от Probe/героя.",
    },
    {
        name: "trail gain",
        desc: "Множитель скорости tunnel-слоя. Сам motion берется из effect_speed interval и effect curve.",
    },
    {
        name: "follow hero",
        desc: "Берет направление и силу эффекта из общей скорости героя: input + MorphMesh / WorldField speed.",
    },
    {
        name: "input scale",
        desc: "Множитель скорости перед motion-функцией. Считается speed_scaled = speed_raw * motion_scale.",
    },
    {
        name: "effect_speed",
        desc: "Interval-диапазон скорости: speed_t = clamp01((speed_scaled - min) / (max - min)).",
    },
    {
        name: "effect curve",
        desc: "График плавности speed_t -> motion_target. Default ease_in_out заменяет прежний жесткий smoothstep, но остается наглядным и редактируемым.",
    },
    {
        name: "motion graph",
        desc: "speed_raw показывает входную скорость, speed_t — положение внутри interval, target — выход curve, motion — значение для shader, flow_rate — скорость прокрутки tunnel.",
    },
];

export const SKY_BOX_RESPONSE_INFO: ConfigDescriptionItem[] = [
    {
        name: "effect_t",
        desc: "Interval времени реакции эффекта: min — спад motion, max — набор motion. Больше значение делает реакцию мягче.",
    },
    {
        name: "direction_t / direction curve",
        desc: "Время и кривая сглаживания разворота skybox по направлению движения. Убирает резкий скачок звезд при смене input.",
    },
    {
        name: "angle",
        desc: "Базовый поворот направления skybox в градусах до добавления направления от движения.",
    },
    {
        name: "direction",
        desc: "Насколько сильно tunnel разворачивается по горизонтальной проекции скорости героя относительно камеры.",
    },
    {
        name: "idle speed",
        desc: "Минимальная прокрутка tunnel без движения героя. 0 = skybox стоит; 1 = shader-время идет как при полном motion, поэтому звезды едут даже без input.",
    },
];

export const SKY_BOX_MOTION_MONITORS: MonitorListItem[] = [
    {
        key: "speed_raw",
        label: "speed_raw",
        format: (v: number) => Number(v || 0).toFixed(3),
    },
    {
        key: "speed_scaled",
        label: "scaled",
        format: (v: number) => Number(v || 0).toFixed(3),
    },
    {
        key: "speed_t",
        label: "speed_t",
        format: (v: number) => Number(v || 0).toFixed(3),
    },
    {
        key: "motion_target",
        label: "target",
        format: (v: number) => Number(v || 0).toFixed(3),
    },
    {
        key: "motion",
        label: "motion",
        format: (v: number) => Number(v || 0).toFixed(3),
    },
    {
        key: "manual",
        label: "manual",
        format: (v: number) => Number(v || 0).toFixed(3),
    },
    {
        key: "star_count",
        label: "stars",
        format: (v: number) => Number(v || 0).toFixed(0),
    },
    {
        key: "rgb_spread",
        label: "rgb",
        format: (v: number) => Number(v || 0).toFixed(3),
    },
    {
        key: "flow_rate",
        label: "flow",
        format: (v: number) => Number(v || 0).toFixed(3),
    },
    {
        key: "speed_t",
        label: "speed_t graph",
        view: "graph",
        min: 0,
        max: 1,
    },
    {
        key: "motion_target",
        label: "target graph",
        view: "graph",
        min: 0,
        max: 1,
    },
    {
        key: "motion",
        label: "motion graph",
        view: "graph",
        min: 0,
        max: 1,
    },
];

export const SKY_BOX_RESPONSE_MONITORS: MonitorListItem[] = [
    {
        key: "direction_angle_deg",
        label: "dir_deg",
        format: (v: number) => Number(v || 0).toFixed(1),
    },
    {
        key: "time_mul",
        label: "time_mul",
        format: (v: number) => Number(v || 0).toFixed(3),
    },
    {
        key: "direction_angle_deg",
        label: "dir graph",
        view: "graph",
        min: -180,
        max: 180,
    },
    {
        key: "time_mul",
        label: "time graph",
        view: "graph",
        min: 0,
        max: 8,
    },
];
