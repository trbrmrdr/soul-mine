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
        name: "surface_enable",
        desc: "Включает проверку самой позиции камеры относительно поверхности без проверки луча до героя.",
    },
    {
        name: "ray_enable",
        desc: "Включает проверку луча focus->camera. Это отдельный слой видимости, не сама surface-коллизия камеры.",
    },
    {
        name: "ray_mode",
        desc: "ORBIT_CLEAR очищает луч поворотом орбиты в том же радиусе. PULL_TO_FOCUS подтягивает камеру по лучу к герою только как диагностический fallback.",
    },
    {
        name: "ray_fallback_pull",
        desc: "Если ORBIT_CLEAR не нашёл безопасную позицию, разрешает запасной pull-to-focus.",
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
        name: "cam_y / ground_gap / base_lift",
        desc: "Debug-измерения collision: текущая высота камеры, зазор до поверхности, требуемый минимум и насколько collision поднял базовую орбиту.",
    },
    {
        name: "r0 / r1 / r_lift / r_pull / r_ray / r2",
        desc: "Радиусы Camera 0, Camera 1, вспомогательных ray-кандидатов, выбранной raw ray-камеры и Camera 2.",
    },
    {
        name: "ray_hit_t / ray_pull / ray_depth",
        desc: "Debug луча focus->camera: где найдено пересечение, насколько pull-кандидат подтянулся к фокусу и насколько глубоко луч вошёл в margin.",
    },
];

export const HERO_CAMERA_COLLISION_MONITORS: MonitorListItem[] = [
    { key: "cam_y", label: "cam_y", format: (v: number) => v.toFixed(3) },
    { key: "ground_y", label: "ground_y", format: (v: number) => v.toFixed(3) },
    { key: "ground_gap", label: "ground_gap", view: "graph", min: -0.5, max: 4 },
    { key: "required_min_y", label: "required_min_y", format: (v: number) => v.toFixed(3) },
    { key: "base_lift", label: "base_lift", view: "graph", min: 0, max: 4 },
    { key: "collision_lift", label: "collision_lift", view: "graph", min: 0, max: 4 },
    { key: "adopt_t", label: "adopt_t", view: "graph", min: 0, max: 1 },
    { key: "adopt_dist", label: "adopt_dist", view: "graph", min: 0, max: 4 },
    { key: "r0", label: "r0", format: (v: number) => v.toFixed(3) },
    { key: "r1", label: "r1", format: (v: number) => v.toFixed(3) },
    { key: "r_lift", label: "r_lift", format: (v: number) => v.toFixed(3) },
    { key: "r_pull", label: "r_pull", format: (v: number) => v.toFixed(3) },
    { key: "r_ray", label: "r_ray", format: (v: number) => v.toFixed(3) },
    { key: "r2", label: "r2", format: (v: number) => v.toFixed(3) },
    { key: "ray_hit_t", label: "ray_hit_t", view: "graph", min: 0, max: 1 },
    { key: "ray_safe_t", label: "ray_safe_t", format: (v: number) => v.toFixed(3) },
    { key: "ray_pull", label: "ray_pull", view: "graph", min: 0, max: 4 },
    { key: "ray_depth", label: "ray_depth", view: "graph", min: 0, max: 1 },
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
