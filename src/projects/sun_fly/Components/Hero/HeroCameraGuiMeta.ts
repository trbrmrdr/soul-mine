import type { ConfigDescriptionItem, MonitorListItem } from "../../../../base/tweakpane/TweakpaneTools";

export const HERO_CAMERA_ROOT_INFO: ConfigDescriptionItem[] = [
    {
        name: "enable",
        desc: "Включает орбитальную камеру героя. Когда false, работа идёт через внешнюю базовую камеру проекта.",
    },
];

export const HERO_CAMERA_FOLLOW_INFO: ConfigDescriptionItem[] = [
    {
        name: "radius",
        desc: "Базовый радиус орбиты: расстояние от камеры до фокуса героя.",
    },
    {
        name: "yaw / pitch",
        desc: "Базовые углы оператора орбиты вокруг героя.",
    },
    {
        name: "focusOffset",
        desc: "Смещение фокуса относительно героя. Базовый operator всегда смотрит в эту точку.",
    },
    {
        name: "cam_follow_t",
        desc: "Время реакции базового оператора. Это основной follow, Force Follow его не заменяет, а только добавляет поверх.",
    },
    {
        name: "cam_curve / cam_curve4",
        desc: "Bezier-кривая базового follow. Пресет сразу переписывает точки графика.",
    },
];

export const HERO_CAMERA_COLLISION_INFO: ConfigDescriptionItem[] = [
    {
        name: "enable",
        desc: "Включает safety-слой камеры: не даёт провалиться под поверхность и удерживает безопасную позицию.",
    },
    {
        name: "collision_prior",
        desc: "Оператор безопасной орбиты: если базовая камера уводится под рельеф, строится safe-орбита поверх базовой.",
    },
    {
        name: "collision_prior_t",
        desc: "Время, за которое оператор Collision Prior притягивает базовую орбиту к safe-орбите. Это не жёсткий commit.",
    },
    {
        name: "surfaceOffset",
        desc: "Базовый зазор луча hero->camera над поверхностью при проверке пересечений.",
    },
    {
        name: "minGroundDistance",
        desc: "Минимальная высота самой камеры над поверхностью в world-space.",
    },
    {
        name: "obstacleMargin",
        desc: "Дополнительный запас над препятствиями. Чем больше значение, тем раньше камера поднимается над горой.",
    },
    {
        name: "raySamples",
        desc: "Количество проверок по лучу от фокуса к камере. Больше = точнее, но дороже.",
    },
    {
        name: "approachTime",
        desc: "Время плавного автоподъёма камеры по collision, когда луч режет рельеф.",
    },
    {
        name: "cam_y / ground_gap / prior_lift",
        desc: "Debug-измерения collision: текущая высота камеры, зазор до поверхности, требуемый минимум и насколько Collision Prior поднял базовую орбиту.",
    },
];

export const HERO_CAMERA_COLLISION_MONITORS: MonitorListItem[] = [
    { key: "cam_y", label: "cam_y", format: (v: number) => v.toFixed(3) },
    { key: "ground_y", label: "ground_y", format: (v: number) => v.toFixed(3) },
    { key: "ground_gap", label: "ground_gap", view: "graph", min: -0.5, max: 4 },
    { key: "required_min_y", label: "required_min_y", format: (v: number) => v.toFixed(3) },
    { key: "prior_lift", label: "prior_lift", view: "graph", min: 0, max: 4 },
    { key: "collision_lift", label: "collision_lift", view: "graph", min: 0, max: 4 },
];

export const HERO_CAMERA_FORCE_INFO: ConfigDescriptionItem[] = [
    {
        name: "enable",
        desc: "Включает дополнительный слой реакции камеры поверх базового Follow.",
    },
    {
        name: "debug",
        desc: "Показывает debug-векторы force-follow в сцене, когда раскрыта группа Camera.",
    },
    {
        name: "vector_scale",
        desc: "Масштаб debug-векторов force-follow в world-space.",
    },
    {
        name: "model",
        desc: "Base Follow остаётся главным оператором. Self и World только добавляют временное смещение поверх базовой орбиты.",
    },
];

export const HERO_CAMERA_FORCE_SELF_INFO: ConfigDescriptionItem[] = [
    {
        name: "react_k",
        desc: "Доля реакции на собственное действие героя в диапазоне -1..1. Плюс тянет по движению, минус даёт обратную фазу.",
    },
    {
        name: "follow_t",
        desc: "Время, за которое self-канал догоняет уже вычисленное смещение. На амплитуду не влияет.",
    },
    {
        name: "self_curve / self_curve4",
        desc: "Bezier-профиль добегания self-канала к целевому смещению.",
    },
];

export const HERO_CAMERA_FORCE_WORLD_INFO: ConfigDescriptionItem[] = [
    {
        name: "react_k",
        desc: "Доля реакции на изменение движения героя от мира и поверхности в диапазоне -1..1. Минус даёт задержку в противофазе.",
    },
    {
        name: "follow_t",
        desc: "Время, за которое world-канал догоняет своё смещение. На амплитуду не влияет.",
    },
    {
        name: "world_curve / world_curve4",
        desc: "Bezier-профиль добегания world-канала к целевому смещению.",
    },
];

export const HERO_CAMERA_FORCE_DEBUG_INFO: ConfigDescriptionItem[] = [
    {
        name: "self_*",
        desc: "Текущее значение входного self-вектора и его амплитуда.",
    },
    {
        name: "world_*",
        desc: "Текущее значение входного world-вектора и его амплитуда.",
    },
    {
        name: "offset_*",
        desc: "Итоговое смещение камеры после смешивания self и world каналов.",
    },
];

export const HERO_CAMERA_FORCE_SELF_MONITORS: MonitorListItem[] = [
    { key: "self_mag", label: "self_mag", view: "graph", min: 0, max: 20 },
    { key: "self_x", label: "self_x", format: (v: number) => v.toFixed(3) },
    { key: "self_y", label: "self_y", format: (v: number) => v.toFixed(3) },
    { key: "self_z", label: "self_z", format: (v: number) => v.toFixed(3) },
];

export const HERO_CAMERA_FORCE_WORLD_MONITORS: MonitorListItem[] = [
    { key: "world_mag", label: "world_mag", view: "graph", min: 0, max: 20 },
    { key: "world_x", label: "world_x", format: (v: number) => v.toFixed(3) },
    { key: "world_y", label: "world_y", format: (v: number) => v.toFixed(3) },
    { key: "world_z", label: "world_z", format: (v: number) => v.toFixed(3) },
];

export const HERO_CAMERA_FORCE_DEBUG_MONITORS: MonitorListItem[] = [
    { key: "offset_mag", label: "offset_mag", view: "graph", min: 0, max: 2 },
    { key: "offset_x", label: "offset_x", format: (v: number) => v.toFixed(3) },
    { key: "offset_y", label: "offset_y", format: (v: number) => v.toFixed(3) },
    { key: "offset_z", label: "offset_z", format: (v: number) => v.toFixed(3) },
];
