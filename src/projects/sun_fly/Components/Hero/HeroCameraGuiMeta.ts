import type { ConfigDescriptionItem, MonitorListItem } from "../../../../base/tweakpane/TweakpaneTools";

export const HERO_CAMERA_ROOT_INFO: ConfigDescriptionItem[] = [
    {
        name: "enable",
        desc: "Включает игровую орбитальную камеру героя со всеми слоями follow/collision. Когда false, работает внешняя базовая камера проекта.",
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
        name: "focus_offset",
        desc: "Статическое смещение сырой точки героя под конкретную модель. После него Focus может сглаживать visual/lookAt точки.",
    },
    {
        name: "yaw / pitch",
        desc: "Базовые углы оператора орбиты вокруг героя.",
    },
    {
        name: "cam_follow_t",
        desc: "Время реакции финального camera-flow. В обычном полёте камера идёт к safe target с этим временем, а во время collision/release не быстрее защитного минимума от response_t.",
    },
];

export const HERO_CAMERA_FOCUS_INFO: ConfigDescriptionItem[] = [
    {
        name: "enable",
        desc: "Включает отдельный visual focus: камера и lookAt идут за сглаженной точкой, а не за сырым hero.pos каждый кадр.",
    },
    {
        name: "jump_enable",
        desc: "Включает экспериментальный jump-слой. По умолчанию выключен; сломанный сохранённый ключ из прошлой версии больше не подхватывается.",
    },
    {
        name: "Reset Focus",
        desc: "Кнопка ↺ в заголовке Focus возвращает всю группу Focus к дефолтам и сразу сохраняет confCamera.",
    },
];

export const HERO_CAMERA_FOCUS_POSITION_INFO: ConfigDescriptionItem[] = [
    {
        name: "xz_t",
        desc: "Время сглаживания фокуса по XZ. Ноль почти напрямую следует за героем, большее значение даёт операторскую задержку.",
    },
    {
        name: "y_deadzone",
        desc: "Мелкие вертикальные колебания сырого фокуса игнорируются, если нет явного self Y-сигнала.",
    },
];

export const HERO_CAMERA_FOCUS_GRIP_INFO: ConfigDescriptionItem[] = [
    {
        name: "self_y_t / world_y_t / ground_y_t",
        desc: "Grip follow по Y: self fallback для ручного движения, world для потока/поверхности, ground для малого движения у земли.",
    },
    {
        name: "rise_y_t / fall_y_t",
        desc: "Отдельная скорость Y-фокуса для прыжка/подъёма и падения. Больше = меньше тряски от jump-анимации и резких вертикальных торможений.",
    },
    {
        name: "ground_h",
        desc: "Высота над поверхностью, ниже которой Y-фокус считается near-ground и использует ground_y_t.",
    },
];

export const HERO_CAMERA_FOCUS_JUMP_INFO: ConfigDescriptionItem[] = [
    {
        name: "jump_enable",
        desc: "Главный выключатель находится сразу в Focus. Jump работает только от Space/air jump и не меняет базовый orbit anchor.",
    },
    {
        name: "jump_height_full",
        desc: "Высота прыжка, на которой jump_k становится 1.0. Чем меньше значение, тем быстрее достигаются focus_y/camera_y/radius_out.",
    },
    {
        name: "jump_signal_t / jump_release_t",
        desc: "Скорость входа и выхода jump-эффекта. Выключение jump_enable сбрасывает слой сразу.",
    },
    {
        name: "focus_y / camera_y / radius_out",
        desc: "Максимальные смещения при jump_k=1: точка взгляда вверх, финальная камера вверх, финальная камера назад. Эти смещения не сохраняются в radius/pitch.",
    },
];

export const HERO_CAMERA_FOCUS_REACTION_INFO: ConfigDescriptionItem[] = [
    {
        name: "vertical_deadzone / vertical_full_v",
        desc: "Порог и полная скорость вертикальной реакции. Мелкая тряска Y не двигает lookAt/radius, сильный прыжок или падение включает полный эффект.",
    },
    {
        name: "vertical_signal_t",
        desc: "Сглаживает входную вертикальную скорость перед расчётом реакции lookAt/radius, чтобы jump-импульс не дрожал каждый кадр.",
    },
    {
        name: "vertical_t / vertical_hold_t / vertical_release_t",
        desc: "Attack, удержание и отпускание вертикальной реакции. Release не даёт камере резко остановиться, когда падение резко погасло.",
    },
    {
        name: "vertical_curve",
        desc: "Bezier-профиль входа/выхода вертикальной реакции. Это не постоянный aim, а мягкая реакция на движение героя вверх/вниз.",
    },
    {
        name: "rise_focus_y / fall_focus_y",
        desc: "Сдвиг lookAt при подъёме и падении. При нулевой вертикальной реакции сдвиг возвращается к нулю.",
    },
    {
        name: "rise_radius_in / fall_radius_in",
        desc: "Временное подтягивание камеры внутрь по радиусу при подъёме/падении. Пользовательский radius не перезаписывается.",
    },
];

export const HERO_CAMERA_FOCUS_SAFETY_INFO: ConfigDescriptionItem[] = [
    {
        name: "auto_pitch_floor",
        desc: "Автоматически поднимает слишком низкий pitch при включённом collision, чтобы камера не жила прямо на margin поверхности.",
    },
    {
        name: "pitch_clearance",
        desc: "Дополнительный зазор для расчёта минимального pitch: floor = asin((margin + clearance - focus_offset.y) / radius).",
    },
];

export const HERO_CAMERA_FOCUS_MONITORS: MonitorListItem[] = [
    { key: "raw_y", label: "raw_y", view: "graph", min: -2, max: 4 },
    { key: "visual_y", label: "visual_y", view: "graph", min: -2, max: 4 },
    { key: "look_y", label: "look_y", view: "graph", min: -2, max: 4 },
    { key: "focus_d", label: "focus_d", view: "graph", min: 0, max: 1 },
    { key: "y_t", label: "y_t", view: "graph", min: 0, max: 1 },
    { key: "ground_k", label: "ground_k", view: "graph", min: 0, max: 1 },
    { key: "motion_y", label: "motion_y", view: "graph", min: -2, max: 2 },
    { key: "motion_raw_y", label: "raw_motion", view: "graph", min: -2, max: 2 },
    { key: "motion_k", label: "motion_k", view: "graph", min: -1, max: 1 },
    { key: "motion_hold", label: "hold", view: "graph", min: 0, max: 0.5 },
    { key: "height_h", label: "height_h", view: "graph", min: 0, max: 4 },
    { key: "jump_active", label: "jump_on", view: "graph", min: 0, max: 1 },
    { key: "jump_h", label: "jump_h", view: "graph", min: 0, max: 4 },
    { key: "jump_grip_h", label: "grip_h", view: "graph", min: 0, max: 4 },
    { key: "jump_k", label: "jump_k", view: "graph", min: 0, max: 1 },
    { key: "jump_focus_y", label: "jump_look", view: "graph", min: 0, max: 1 },
    { key: "jump_camera_y", label: "jump_cam", view: "graph", min: 0, max: 1 },
    { key: "jump_radius_out", label: "jump_rad", view: "graph", min: 0, max: 1 },
    { key: "look_y_offset", label: "look_y", view: "graph", min: -0.5, max: 0.5 },
    { key: "radius_in", label: "radius_in", view: "graph", min: 0, max: 0.5 },
    { key: "self_y", label: "self_y", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "world_y", label: "world_y", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "pitch_floor", label: "pitch_floor", format: (v: number) => Number(v || 0).toFixed(3) },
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
        desc: "Включает проверку луча focus->camera. Луч ищет прямое пересечение с terrain без margin-отступа.",
    },
    {
        name: "collision_response_t",
        desc: "Время реакции collision-safe камеры на новый raw collision target. Гасит шум поверхности до применения camera2; при release final follow не идёт быстрее защитного минимума от response_t.",
    },
    {
        name: "collision_adopt_t",
        desc: "Время плавной адаптации внутренней орбиты к safe-орбите, пока collision давит на камеру. Меньше = быстрее принять ограничение горы, больше = дольше сохранять пользовательскую орбиту.",
    },
    {
        name: "debug_draw_mode",
        desc: "PANEL_ONLY не рисует world debug. WORLD_WHEN_CAMERA_OFF рисует только при выключенной hero-camera. WORLD_ALWAYS рисует всегда.",
    },
    {
        name: "margin",
        desc: "Зазор только для позиции камеры. Если pitch ниже auto_pitch_floor, камера будет часто упираться в этот margin у земли.",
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
        desc: "Debug луча focus->camera: где найдено пересечение и насколько ray sample оказался ниже поверхности.",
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
        desc: "Пишет в console только крупные события выше diag_threshold. Графики продолжают обновляться каждый кадр.",
    },
    {
        name: "diag_threshold",
        desc: "Порог скачка в world-space для console-log. Для защиты FPS console не пишет события ниже 0.02.",
    },
    {
        name: "raw / response / final",
        desc: "raw - сырой collision target, response - сглаженный target, final - итоговая камера после follow/clamp.",
    },
    {
        name: "view_angle",
        desc: "Угловой рывок кадра относительно финальной позиции камеры. Помогает отличить видимый рывок от обычного движения позиции.",
    },
];

export const HERO_CAMERA_COLLISION_DIAG_MONITORS: MonitorListItem[] = [
    { key: "view_angle", label: "view_angle", view: "graph", min: 0, max: 8 },
    { key: "raw_jump", label: "raw_jump", view: "graph", min: 0, max: 1 },
    { key: "response_jump", label: "response_jump", view: "graph", min: 0, max: 1 },
    { key: "final_jump", label: "final_jump", view: "graph", min: 0, max: 1 },
    { key: "final_clamp_jump", label: "final_clamp", view: "graph", min: 0, max: 1 },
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
