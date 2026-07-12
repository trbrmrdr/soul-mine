import type { ConfigDescriptionItem, MonitorListItem } from "../../../base/tweakpane/TweakpaneTools";

export const SKY_BOX_GUI = {
    folder: "SkyBox",
    accent: "#6ee7ff",
} as const;

export const SKY_BOX_RUNTIME_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Включает выбранный render-path SkyBox. Выключенный второй path не обновляется и не рисуется.",
    },
    {
        name: "type",
        desc: "Original сохраняет прежнюю сферу и shader без визуальной миграции. Star volume включает новый бесшовный трехмерный массив стабильных звезд.",
    },
];

export const SKY_BOX_APPEARANCE_INFO: ConfigDescriptionItem[] = [
    {
        name: "glow / saturation",
        desc: "Glow масштабирует энергию старых линий, saturation регулирует цветовое разделение original shader.",
    },
    {
        name: "count / length / width",
        desc: "Параметры исходного procedural streak-поля. Они сохранены отдельно и не влияют на Star volume.",
    },
];

export const SKY_BOX_MOTION_INFO: ConfigDescriptionItem[] = [
    {
        name: "speed / angle",
        desc: "Скорость shader-time и горизонтальный поворот original streak-поля.",
    },
];

export const SKY_BOX_HERO_INFO: ConfigDescriptionItem[] = [
    {
        name: "follow hero",
        desc: "Старый способ подмешивания движения Hero/WorldField в угол, glow и shader-time original режима.",
    },
    {
        name: "glow / speed delta",
        desc: "Сила старой реакции яркости и времени на движение. На Star volume эти параметры не действуют.",
    },
];

export const SKY_BOX_VOLUME_STARS_INFO: ConfigDescriptionItem[] = [
    {
        name: "seed / count",
        desc: "Seed детерминирует позиции. Count меняет только число активных instances: уже видимые звезды не пересоздаются и не меняют места.",
    },
    {
        name: "volume",
        desc: "Размер периодического куба вокруг камеры. Пересечение границы происходит по одной дальней звезде с fade, без общего сброса поля.",
    },
    {
        name: "size / brightness",
        desc: "Interval случайного размера и яркости стабильных звезд. Ближние звезды дополнительно увеличиваются перспективой.",
    },
    {
        name: "twinkle",
        desc: "Детерминированное мерцание каждой звезды. Не использует покадровый random и не создает дрожание всего неба.",
    },
];

export const SKY_BOX_VOLUME_WARP_INFO: ConfigDescriptionItem[] = [
    {
        name: "travel speed",
        desc: "Interval визуальной скорости прохождения объема от покоя к полному effect. Позиция интегрируется вперед и не откатывается при остановке.",
    },
    {
        name: "trail length",
        desc: "Interval длины шлейфа той же instance-звезды. При нуле звезда остается точкой, а не заменяется другим procedural-слоем.",
    },
    {
        name: "width / glow",
        desc: "Ширина аналитического capsule-профиля и его мягкий ореол. Это один shader pass без render texture.",
    },
    {
        name: "rgb spread",
        desc: "Interval разделения RGB-каналов вдоль одного шлейфа. Текущее значение интерполируется по effect.",
    },
    {
        name: "color / saturation",
        desc: "Mixed добавляет небольшую долю спектральных звезд, Spectrum окрашивает все, Classic оставляет теплый белый свет. Доплер вперед/назад считается отдельно по 3D-вектору.",
    },
];

export const SKY_BOX_VOLUME_RESPONSE_INFO: ConfigDescriptionItem[] = [
    {
        name: "follow hero / manual",
        desc: "Follow hero читает итоговую XYZ-скорость Hero или Probe. В manual сила задается вручную, а направление берется от камеры с yaw/pitch поправкой.",
    },
    {
        name: "input scale / effect speed",
        desc: "Сначала скорость умножается на input scale, затем Interval переводит ее в speed_t от 0 до 1.",
    },
    {
        name: "effect time / curve",
        desc: "Interval времени реакции: min используется при остановке, max при наборе. Curve преобразует сглаженный speed_t в силу эффекта.",
    },
    {
        name: "direction time / curve",
        desc: "Дополнительная плавность полного XYZ-направления: time задает время реакции, Curve меняет усиление по угловой ошибке. Camera только проецирует поле и не становится источником движения при follow hero.",
    },
];

export const SKY_BOX_VOLUME_DEBUG_INFO: ConfigDescriptionItem[] = [
    {
        name: "debug",
        desc: "Final показывает итог, Stars только исходные точки, Trails только шлейфы, Doppler окрашивает переднюю и заднюю полусферы для проверки направления.",
    },
    {
        name: "runtime",
        desc: "Speed показывает вход, effect — фактическую силу, direction — отфильтрованный world-space вектор, travel и trail — переданные в shader значения.",
    },
];

export const SKY_BOX_VOLUME_MOTION_MONITORS: MonitorListItem[] = [
    { key: "speed_raw", label: "speed", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "speed_scaled", label: "scaled", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "speed_t", label: "speed_t", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "effect_target", label: "target", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "effect", label: "effect", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "travel_speed", label: "travel", format: (v: number) => Number(v || 0).toFixed(1) },
    { key: "trail_length", label: "trail", format: (v: number) => Number(v || 0).toFixed(1) },
    { key: "rgb_spread", label: "rgb", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "active_stars", label: "stars", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "speed_t", label: "speed graph", view: "graph", min: 0, max: 1 },
    { key: "effect", label: "effect graph", view: "graph", min: 0, max: 1 },
];

export const SKY_BOX_VOLUME_DIRECTION_MONITORS: MonitorListItem[] = [
    { key: "direction_x", label: "dir x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "direction_y", label: "dir y", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "direction_z", label: "dir z", format: (v: number) => Number(v || 0).toFixed(3) },
];
