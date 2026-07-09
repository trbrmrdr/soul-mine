import type { ConfigDescriptionItem, MonitorListItem } from "../../../../base/tweakpane/TweakpaneTools";

export const HERO_CAMERA_ROOT_INFO: ConfigDescriptionItem[] = [
    {
        name: "enable",
        desc: "Включает игровую орбитальную камеру героя со всеми слоями follow/collision. Когда false, работает внешняя базовая камера проекта.",
    },
    {
        name: "preset",
        desc: "Per-character пресет подвеса (small bird / big dragon / ship): заполняет focus_offset, радиусы, жёсткость focus, camera lag, силу Vertical Rig и collision margin в текущем конфиге. Сохраняется как обычный character-scoped confCamera; custom — текущее ручное состояние.",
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

export const HERO_CAMERA_ZOOM_INPUT_INFO: ConfigDescriptionItem[] = [
    {
        name: "zoom_t",
        desc: "Время сглаживания zoom: radius меняется как цель, а фактическая орбита мягко догоняет её.",
    },
    {
        name: "sensitivity",
        desc: "Чувствительность zoom input. Меньше = точнее trackpad/wheel и меньше скачок радиуса на Mac.",
    },
    {
        name: "pinch_k",
        desc: "Множитель pinch-жеста на touch/iPhone поверх общей sensitivity.",
    },
];

export const HERO_CAMERA_ORBIT_INPUT_INFO: ConfigDescriptionItem[] = [
    {
        name: "enable",
        desc: "Сглаживает любой ручной yaw/pitch input: drag, touch и applyOrbitDelta задают цель, а runtime orbit anchor догоняет её плавно. Если выключено, поведение старое.",
    },
    {
        name: "mode",
        desc: "ALWAYS включает слой везде. TOUCH_ONLY включает только на iPhone/touch-устройствах. DESKTOP_ONLY включает только на desktop.",
    },
    {
        name: "yaw_t / pitch_t",
        desc: "Время догоняния углов орбиты. Больше = мягче поворот, особенно на touch/iPhone.",
    },
    {
        name: "yaw_max_speed / pitch_max_speed",
        desc: "Лимит скорости поворота в радианах/сек. 0 = без лимита, только time smoothing.",
    },
];

export const HERO_CAMERA_JUMP_INFO: ConfigDescriptionItem[] = [
    {
        name: "enable",
        desc: "Включает дополнительный jump-слой. Если выключено, камера работает полностью как раньше.",
    },
    {
        name: "follow_k",
        desc: "Lift: доля focus_gap по Y, которую камера забирает в jump-offset. focus_gap = raw focus птицы минус сглаженный camera focus.",
    },
    {
        name: "y_max",
        desc: "Lift: верхний предел Y-offset, чтобы камера не улетала за высоким или двойным прыжком.",
    },
    {
        name: "in_t",
        desc: "Lift: скорость входа в jump-offset, когда jump-фаза активна. Сглаживание монотонное, без spring velocity.",
    },
    {
        name: "fall_enable",
        desc: "Fall: включает симметричный grip вниз для fall/dive. Камера и lookAt сдвигаются вместе, поэтому падение не должно заканчиваться резким кивком. Выключено = fall-ветка не работает совсем, включая gap-follow при обычном снижении.",
    },
    {
        name: "fall_follow_k / fall_y_max",
        desc: "Fall: сила сдвига от фактического движения героя вниз и предел offset вниз. Ctrl/dive сам по себе не уводит камеру, если физика удержала птицу.",
    },
    {
        name: "fall_in_t / fall_return_t",
        desc: "Fall: скорость входа в падение и отдельная скорость возврата. При фактическом падении fall имеет приоритет над остаточным jump-offset.",
    },
    {
        name: "strength",
        desc: "Глобальный множитель амплитуды всех каналов Vertical Rig (jump/fall/ride). 0 = риг не двигает камеру, 1 = номинал.",
    },
    {
        name: "ride_k / ride_y_max / ride_t",
        desc: "Ride: внешний подъём/спуск двигает весь подвес (position+lookAt). Сигнал — фактическая внешняя вертикаль worldY × rideK поля; offset = скорость × ride_k (секунды компенсации отставания), НЕ доля гэпа focus — rig не усиливает ошибку самого focus. ride_t — сглаживание входа. ride_k=0 выключает.",
    },
    {
        name: "return_t",
        desc: "Return: базовое время возврата offset к нулю после окончания jump-фазы. Возврат не зависит от старой event-height.",
    },
    {
        name: "return_curve",
        desc: "Return: отдельный Bezier-профиль возврата jump-offset. Позволяет менять ощущение посадки без изменения обычной vertical_curve фокуса.",
    },
    {
        name: "return_hold_t",
        desc: "Return: короткая задержка перед возвратом. Полезна для двойного прыжка, чтобы камера не проседала между двумя jump-событиями.",
    },
];

export const HERO_CAMERA_JUMP_SIGNAL_MONITORS: MonitorListItem[] = [
    { key: "raw_jump_v", label: "raw_jump_v", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "air_lift_signal_v", label: "air_lift_v", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "jump_signal_v", label: "signal_v", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "jump_motion_k", label: "jump_motion", format: (v: number) => Number(v || 0).toFixed(3) },
];

export const HERO_CAMERA_JUMP_SIGNAL_INFO: ConfigDescriptionItem[] = [
    {
        name: "enable",
        desc: "Включает камерный сглаженный jump/air-lift сигнал. Motion отдаёт raw velocity, а камера сама решает, как мягко подмешать его в Focus Reaction и jumpMotion.",
    },
    {
        name: "signal_t",
        desc: "Время сглаживания jump-сигнала перед расчётом камерной реакции. Больше = мягче, но камера позже понимает резкий подлёт.",
    },
    {
        name: "debug values",
        desc: "raw_jump_v и air_lift_v приходят из Character motion, signal_v — уже сглаженный сигнал камеры. При выключенном enable signal_v должен быть 0.",
    },
];

export const HERO_CAMERA_FOCUS_INFO: ConfigDescriptionItem[] = [
    {
        name: "enable",
        desc: "Включает отдельный visual focus: камера и lookAt идут за сглаженной точкой, а не за сырым hero.pos каждый кадр.",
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
        name: "anchor",
        desc: "Включает отдельный camera-anchor по Y: камера следует за трендом движения героя, но не повторяет мелкую физическую пульсацию raw focus.",
    },
    {
        name: "anchor_t",
        desc: "Скорость коррекции camera-anchor к реальной Y птицы после adaptive deadzone. Больше - мягче, меньше - ближе к raw focus.",
    },
    {
        name: "stability",
        desc: "Включает adaptive stable anchor по Y: пассивная микрокачка не двигает камеру, а затяжной jump/dive/fall идёт через сглаженную focus-rail без raw-дрожи.",
    },
    {
        name: "stability_px",
        desc: "Экранный бюджет микрошумa. Камера сама переводит это значение в world Y от текущего radius/FOV, поэтому настройка не зависит от персонажа и zoom.",
    },
];

export const HERO_CAMERA_FOCUS_GRIP_INFO: ConfigDescriptionItem[] = [
    {
        name: "world_y_t / ground_y_t",
        desc: "Y follow для visualFocus по режимам камеры: world_y_t — FLOW_DRIFT (медленное следование за потоком/полем), ground_y_t — REST_SURFACE/settle у земли.",
    },
    {
        name: "rise_y_t / fall_y_t",
        desc: "Отдельная скорость Y-фокуса для явного прыжка/подъёма и падения. При fallK/diveK используется fall_y_t, даже если скорость пришла через world/field.",
    },
    {
        name: "ground_h",
        desc: "Высота над поверхностью, ниже которой Y-фокус считается near-ground и использует ground_y_t.",
    },
];

export const HERO_CAMERA_FOCUS_REACTION_INFO: ConfigDescriptionItem[] = [
    {
        name: "vertical_deadzone / vertical_full_v",
        desc: "Signal: порог и полная скорость вертикальной реакции. Мелкая тряска Y не двигает lookAt/radius, сильный прыжок или падение включает полный эффект.",
    },
    {
        name: "vertical_signal_t",
        desc: "Signal: сглаживает входную вертикальную скорость перед расчётом реакции lookAt/radius, чтобы jump-импульс не дрожал каждый кадр.",
    },
    {
        name: "vertical_t / vertical_hold_t / vertical_release_t",
        desc: "Flow: attack, удержание и отпускание вертикальной реакции. Release не даёт камере резко остановиться, когда падение резко погасло.",
    },
    {
        name: "vertical_curve",
        desc: "Flow: Bezier-профиль входа/выхода вертикальной реакции. Это не постоянный aim, а мягкая реакция на движение героя вверх/вниз.",
    },
    {
        name: "rise_focus_y / fall_focus_y",
        desc: "Aim: сдвиг lookAt при подъёме и падении. При нулевой вертикальной реакции сдвиг возвращается к нулю.",
    },
];

export const HERO_CAMERA_FOCUS_SAFETY_INFO: ConfigDescriptionItem[] = [
    {
        name: "auto_pitch_floor",
        desc: "Legacy/advisory флаг для расчёта pitch_floor в диагностике. Пользовательский pitch больше не зажимается: surface/ray collision защищают финальную позицию камеры.",
    },
    {
        name: "pitch_clearance",
        desc: "Дополнительный зазор для диагностического pitch_floor: floor = asin((margin + clearance - focus_offset.y) / radius).",
    },
];

export const HERO_CAMERA_FOCUS_MONITORS: MonitorListItem[] = [
    // 0=REST_SURFACE 1=REST_AIR 2=ACTIVE_VERTICAL 3=FLOW_DRIFT 4=COLLISION_PROTECTED
    { key: "camera_mode", label: "mode", view: "graph", min: 0, max: 4 },
    { key: "rest_k", label: "rest_k", view: "graph", min: 0, max: 1 },
    { key: "meaningful_vertical_k", label: "meaningful_k", view: "graph", min: 0, max: 1 },
    { key: "filtered_world_y", label: "flow_y", view: "graph", min: -1, max: 1 },
    { key: "raw_y", label: "raw_y", view: "graph", min: -2, max: 4 },
    { key: "anchor_y", label: "anchor_y", view: "graph", min: -2, max: 4 },
    { key: "visual_y", label: "visual_y", view: "graph", min: -2, max: 4 },
    { key: "look_y", label: "look_y", view: "graph", min: -2, max: 4 },
    { key: "focus_d", label: "focus_d", view: "graph", min: 0, max: 1 },
    { key: "y_t", label: "y_t", view: "graph", min: 0, max: 1 },
    { key: "auto_deadzone_y", label: "auto_dz", view: "graph", min: 0, max: 0.2 },
    { key: "anchor_deadzone_y", label: "anchor_dz", view: "graph", min: 0, max: 0.05 },
    { key: "anchor_gap_y", label: "anchor_gap", view: "graph", min: -0.1, max: 0.1 },
    { key: "stable_gap_y", label: "stable_gap", view: "graph", min: -0.2, max: 0.2 },
    { key: "stable_sleep", label: "sleep", view: "graph", min: 0, max: 1 },
    { key: "ground_k", label: "ground_k", view: "graph", min: 0, max: 1 },
    { key: "motion_y", label: "motion_y", view: "graph", min: -2, max: 2 },
    { key: "motion_raw_y", label: "raw_motion", view: "graph", min: -2, max: 2 },
    { key: "reaction_y", label: "reaction_y", view: "graph", min: -1, max: 1 },
    { key: "motion_k", label: "motion_k", view: "graph", min: -1, max: 1 },
    { key: "motion_hold", label: "hold", view: "graph", min: 0, max: 0.5 },
    { key: "look_y_offset", label: "look_y", view: "graph", min: -0.5, max: 0.5 },
    { key: "raw_dy", label: "raw_dy", view: "graph", min: -0.03, max: 0.03 },
    { key: "anchor_dy", label: "anchor_dy", view: "graph", min: -0.03, max: 0.03 },
    { key: "visual_dy", label: "visual_dy", view: "graph", min: -0.03, max: 0.03 },
    { key: "look_dy", label: "look_dy", view: "graph", min: -0.03, max: 0.03 },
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
    {
        name: "final_v / target_step / final_dist",
        desc: "Диагностика final camera flow: сохранённая velocity, движение target за кадр и расстояние камеры до target.",
    },
    {
        name: "look_target_step / look_step / look_dist",
        desc: "Диагностика render lookAt: движение сырой точки взгляда, фактический шаг сглаженной точки и остаточная дистанция до target.",
    },
];

export const HERO_CAMERA_COLLISION_DIAG_MONITORS: MonitorListItem[] = [
    { key: "view_angle", label: "view_angle", view: "graph", min: 0, max: 8 },
    { key: "raw_jump", label: "raw_jump", view: "graph", min: 0, max: 1 },
    { key: "response_jump", label: "response_jump", view: "graph", min: 0, max: 1 },
    { key: "final_jump", label: "final_jump", view: "graph", min: 0, max: 1 },
    { key: "raw_to_response", label: "raw_to_response", view: "graph", min: 0, max: 1 },
    { key: "response_to_final", label: "response_to_final", view: "graph", min: 0, max: 1 },
    { key: "final_v", label: "final_v", view: "graph", min: 0, max: 1 },
    { key: "target_step", label: "target_step", view: "graph", min: 0, max: 0.2 },
    { key: "final_dist", label: "final_dist", view: "graph", min: 0, max: 0.5 },
    { key: "look_target_step", label: "look_target", view: "graph", min: 0, max: 0.2 },
    { key: "look_step", label: "look_step", view: "graph", min: 0, max: 0.2 },
    { key: "look_dist", label: "look_dist", view: "graph", min: 0, max: 0.5 },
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
