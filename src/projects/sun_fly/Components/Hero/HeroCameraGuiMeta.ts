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
        name: "radius_min / radius_max",
        desc: "Допустимый коридор радиуса. Collision-слои не могут увести камеру ближе или дальше этих пределов.",
    },
    {
        name: "yaw / pitch",
        desc: "Базовые углы оператора орбиты вокруг героя.",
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
        name: "surface_enable",
        desc: "Включает проверку самой позиции камеры относительно поверхности без проверки луча до героя.",
    },
    {
        name: "ray_enable",
        desc: "Включает проверку луча focus->camera. Это отдельный слой видимости, не сама surface-коллизия камеры.",
    },
    {
        name: "collision_response_t",
        desc: "Время реакции collision-safe камеры на новый raw collision target. Гасит шум поверхности до применения camera2.",
    },
    {
        name: "response_curve / response_curve4",
        desc: "Bezier-кривая сглаживания collision target. Это не adopt, а реакция самой collision-камеры.",
    },
    {
        name: "collision_adopt_t",
        desc: "Время плавной адаптации внутренней орбиты к safe-орбите, пока collision давит на камеру.",
    },
    {
        name: "debug_draw_mode",
        desc: "PANEL_ONLY не рисует world debug. WORLD_WHEN_CAMERA_OFF рисует только при выключенной hero-camera. WORLD_ALWAYS рисует всегда.",
    },
    {
        name: "margin",
        desc: "Единый зазор collision: минимальная дистанция камеры и проверочного луча до поверхности.",
    },
    {
        name: "raySamples",
        desc: "Количество проверок по лучу от фокуса к камере. Больше = точнее, но дороже.",
    },
    {
        name: "ground_gap / base_lift / collision_lift",
        desc: "Короткие debug-измерения collision: зазор до поверхности и насколько surface/ray подняли камеру.",
    },
    {
        name: "ray_hit_t / ray_depth",
        desc: "Debug луча focus->camera: где найдено пересечение и насколько глубоко луч вошёл в margin.",
    },
];

export const HERO_CAMERA_COLLISION_MONITORS: MonitorListItem[] = [
    { key: "ground_gap", label: "ground_gap", view: "graph", min: -0.5, max: 4 },
    { key: "base_lift", label: "base_lift", view: "graph", min: 0, max: 4 },
    { key: "collision_lift", label: "collision_lift", view: "graph", min: 0, max: 4 },
    { key: "adopt_t", label: "adopt_t", view: "graph", min: 0, max: 1 },
    { key: "adopt_dist", label: "adopt_dist", view: "graph", min: 0, max: 4 },
    { key: "ray_hit_t", label: "ray_hit_t", view: "graph", min: 0, max: 1 },
    { key: "ray_depth", label: "ray_depth", view: "graph", min: 0, max: 1 },
];

export const HERO_CAMERA_COLLISION_DIAG_INFO: ConfigDescriptionItem[] = [
    {
        name: "diag_enable",
        desc: "Включает лёгкую числовую диагностику скачков камеры без добавления world-геометрии.",
    },
    {
        name: "diag_log",
        desc: "Пишет в console только события выше diag_threshold или reset состояния. Включать временно.",
    },
    {
        name: "diag_threshold",
        desc: "Порог скачка в world-space, после которого событие считается подозрительным.",
    },
    {
        name: "raw / response / final",
        desc: "raw - сырой collision target, response - сглаженный target, final - итоговая камера после follow/clamp.",
    },
];

export const HERO_CAMERA_COLLISION_DIAG_MONITORS: MonitorListItem[] = [
    { key: "raw_jump", label: "raw_jump", view: "graph", min: 0, max: 1 },
    { key: "response_jump", label: "response_jump", view: "graph", min: 0, max: 1 },
    { key: "final_jump", label: "final_jump", view: "graph", min: 0, max: 1 },
    { key: "raw_to_response", label: "raw_to_response", view: "graph", min: 0, max: 1 },
    { key: "response_to_final", label: "response_to_final", view: "graph", min: 0, max: 1 },
    { key: "reset", label: "reset", view: "graph", min: 0, max: 1 },
    { key: "response_reset", label: "response_reset", view: "graph", min: 0, max: 1 },
    { key: "adopt_reset", label: "adopt_reset", view: "graph", min: 0, max: 1 },
    { key: "constrained", label: "constrained", view: "graph", min: 0, max: 1 },
    { key: "solver_c", label: "solver_c", view: "graph", min: 0, max: 1 },
    { key: "hold_t", label: "hold_t", view: "graph", min: 0, max: 0.2 },
    { key: "base_c", label: "base_c", view: "graph", min: 0, max: 1 },
    { key: "ground_c", label: "ground_c", view: "graph", min: 0, max: 1 },
    { key: "ray_c", label: "ray_c", view: "graph", min: 0, max: 1 },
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
