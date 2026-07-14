import type { ConfigDescriptionItem, MonitorListItem } from "../../../../base/tweakpane/TweakpaneTools";
import {
    HERO_AIR_SUPPORT_DEBUG_LEGEND,
    HERO_CAPABILITY_DEBUG_LEGEND,
    HERO_CRUISE_DEBUG_LEGEND,
    HERO_DIVE_DEBUG_LEGEND,
    HERO_INTERACTION_DEBUG_LEGEND,
    HERO_JUMP_DEBUG_LEGEND,
    HERO_MOTION_DEBUG_LEGEND,
    HERO_START_DEBUG_LEGEND,
} from "./HeroDebugGuiMeta";

export const HERO_MOTION_GUI = {
    accent: "#38bdf8",
} as const;

// Статические описания (ⓘ) и monitor-списки для HeroMotionGui.
// Runtime-биндинги (model, folder, onChange) остаются в HeroMotionGui.ts.

export const HERO_MOTION_ROOT_INFO: ConfigDescriptionItem[] = [
    {
        name: "debug",
        desc: "Сценовый debug движения включается общей кнопкой `Character motion / D`; локальные кнопки категорий включают общий слой автоматически.",
        legend: HERO_MOTION_DEBUG_LEGEND,
    },
    {
        name: "colors",
        desc: "Цвета surface/capability и итоговых motion-векторов читаются из общей Hero debug legend.",
        legend: [...HERO_CAPABILITY_DEBUG_LEGEND, ...HERO_MOTION_DEBUG_LEGEND],
    },
    {
        name: "groups",
        desc: "Группы legend разделяют Start, Cruise, Air support, Jump и Dive без дублирования цветовых литералов в описании.",
        legend: HERO_MOTION_DEBUG_LEGEND,
    },
];

export const HERO_MOTION_CAPABILITY_INFO: ConfigDescriptionItem[] = [
    {
        name: "can_fly",
        desc: "Временный capability-флаг птицы: разрешает воздушный повторный подъём и hover. Позже заменим на locomotion mode для разных персонажей.",
    },
    {
        name: "align_h",
        desc: "Высота (h), в пределах которой наклон героя плавно смешивается: у земли 100% нормали поверхности, выше h — 0%.",
    },
    {
        name: "debug colors",
        desc: "Capability-маркеры показывают surface, align height, высоту героя и нормаль поверхности.",
        legend: HERO_CAPABILITY_DEBUG_LEGEND,
    },
];

export const HERO_MOTION_CAMERA_CONTROL_MONITORS: MonitorListItem[] = [
    { key: "control_mode", label: "mode" },
    { key: "control_source", label: "source" },
    { key: "heading_x", label: "heading_x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "heading_z", label: "heading_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "heading_yaw", label: "heading_yaw", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "camera_view_y", label: "view_y", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "camera_input_y", label: "input_y", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "camera_input_z", label: "input_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "camera_target_vertical", label: "target_v", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "camera_fall_guard", label: "fall_guard", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "camera_pitch", label: "camera_pitch", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "vertical_intent", label: "vertical_intent", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "vertical_intent", label: "vertical graph", view: "graph", min: -1, max: 1 },
];

export const HERO_MOTION_CAMERA_CONTROL_INFO: ConfigDescriptionItem[] = [
    {
        name: "mode",
        desc: "Level использует только yaw камеры, Camera 3D использует yaw и pitch, Free orbit вращает камеру независимо и управляет птицей относительно её собственного heading. Во всех режимах работает одна Hero Camera со Spring Rig и collision.",
    },
    {
        name: "deadzone",
        desc: "Мёртвая зона pitch камеры. Убирает микродрожь камеры, чтобы птица не набирала и не теряла высоту от почти горизонтального взгляда.",
    },
    {
        name: "vertical_speed",
        desc: "Целевая вертикальная скорость от pitch камеры. Это не jump impulse: Space/Start/Takeoff остаются отдельными подъёмами, а camera pitch мягко ведёт высоту в полёте.",
    },
    {
        name: "response_t",
        desc: "Время догоняния target vertical speed. Меньше — резче реагирует на камеру, больше — плавнее и спокойнее для казуального полёта.",
    },
    {
        name: "QuickControls / Q",
        desc: "Сегменты `CAM / Управление` в нижнем QuickControls и hotkey Q меняют этот же mode. Q циклически переключает Level → Camera 3D → Free orbit.",
    },
];

export const HERO_MOTION_FLIGHT_CYCLE_INFO: ConfigDescriptionItem[] = [
    {
        name: "groups",
        desc: "Start, Jump, Air Lift, Dive, Flight Support, Landing Assist и Automatic Landing показаны напрямую. Вложенной папки Vertical commands нет.",
    },
    {
        name: "ownership",
        desc: "Character motion владеет движением героя. Space field может добавить внешнюю скорость/силу, но не меняет настройки Jump, Landing или animation sync.",
    },
];

export const HERO_MOTION_FLIGHT_THRESHOLDS_INFO: ConfigDescriptionItem[] = [
    {
        name: "idle_speed",
        desc: "Порог скорости для перехода между idle/landing и flight animation states. Не задаёт скорость или высоту прыжка.",
    },
    {
        name: "land_h",
        desc: "Порог высоты над поверхностью для определения посадки и её prediction. Не используется как амплитуда ground jump.",
    },
];

export const HERO_MOTION_START_MONITORS: MonitorListItem[] = [
    { key: "state", label: "state" },
    { key: "start_k", label: "start_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "start_speed", label: "start_target", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "landing_threshold_h", label: "landing_h", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "target_speed", label: "target", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "jump_raw_v", label: "jump_v", format: (v: number) => Number(v || 0).toFixed(3) },
];

export const HERO_MOTION_START_INFO: ConfigDescriptionItem[] = [
    {
        name: "takeoff_h / start_speed",
        desc: "Ссылочные поля без копий в config: takeoff_h редактирует `Jump / jump_1_h`, start_speed — `Cruise Speed / base_speed`. Стрелка ↗ открывает каноническое поле.",
    },
    {
        name: "duration",
        desc: "Длительность стартовой/анимационной фазы и горизонтального speed_curve. По умолчанию явно синхронизирована с `Jump / jump_up_t`: ручная правка отключает связь, ↺ восстанавливает её, ↗ открывает источник. Физическую высоту и время прыжка Start не задаёт.",
    },
    {
        name: "speed_curve / jump_1_curve",
        desc: "speed_curve напрямую ведёт собственную горизонтальную скорость от 0 до Cruise/base_speed. Cruise acc_curve начинает накапливаться только после Start. Вертикальный подъём отдельно задаёт `Jump / jump_1_curve`.",
    },
    {
        name: "debug colors",
        desc: "Start vector виден во время start-фазы; start height показывает высоту старта/посадки над поверхностью.",
        legend: HERO_START_DEBUG_LEGEND,
    },
];

export const HERO_MOTION_CRUISE_MONITORS: MonitorListItem[] = [
    { key: "state", label: "state" },
    { key: "cruise_k", label: "cruise_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "target_speed", label: "target", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "input_speed", label: "input", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "inertia_speed", label: "inertia", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "self_speed", label: "self", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "carrier_speed", label: "carrier", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "effective_speed", label: "effective", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "effective_speed", label: "effective graph", view: "graph", min: 0, max: 2 },
    { key: "speed01", label: "speed01", format: (v: number) => Number(v || 0).toFixed(3) },
];

export const HERO_MOTION_CRUISE_INFO: ConfigDescriptionItem[] = [
    {
        name: "base_speed / max_speed",
        desc: "Диапазон собственной скорости героя. Start приходит к base_speed по своей кривой; после него Cruise разгоняется от base_speed до max_speed без boost.",
    },
    {
        name: "acc_time / dec_time",
        desc: "Интервалы накопления и сброса cruise_k. Графики acc_curve/dec_curve управляют плавностью, а не реакция поля.",
    },
    {
        name: "inertia_t",
        desc: "Затухание горизонтальной инерции после контакта/потока. Временно живёт в `Space field / Surface arcade response`, но отображается здесь как часть ощущения героя.",
    },
    {
        name: "target/input/self/carrier/effective",
        desc: "target — желаемая скорость от input/start; input — сглаженная команда; self — собственная скорость героя; carrier — MorphMesh/WorldField; effective — self + carrier + environment.",
    },
    {
        name: "debug colors",
        desc: "Cruise legend различает target, flow, input, inertia, applied, effective, environment и total.",
        legend: HERO_CRUISE_DEBUG_LEGEND,
    },
];

export const HERO_MOTION_BOOST_MONITORS: MonitorListItem[] = [
    { key: "boost_ready", label: "ready", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "boost_ready_speed", label: "ready_speed_now", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "boost_ready_k", label: "ready_k_now", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "boost_t", label: "boost_t", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "boost_curve_k", label: "curve_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "boost_curve_k", label: "curve graph", view: "graph", min: 0, max: 1 },
    { key: "boost_k", label: "boost_k", format: (v: number) => Number(v || 0).toFixed(3) },
];

export const HERO_MOTION_BOOST_INFO: ConfigDescriptionItem[] = [
    {
        name: "double_tap_t",
        desc: "Окно двойного нажатия вперёд (KeyW/ArrowUp). Второй тап внутри окна запускает boost, если ready gate разрешает или require_ready выключен.",
    },
    {
        name: "active_t",
        desc: "Длительность всего boost-импульса после двойного тапа. Вход к пику и спад обратно к обычному cruise укладываются в это время.",
    },
    {
        name: "speed_mul",
        desc: "Пиковый множитель cruise-скорости. Runtime формула: boost_k = 1 + (speed_mul - 1) * boost_curve_k; это множит cruise target, а не teleport speed.",
    },
    {
        name: "require_ready / ready_speed / ready_k",
        desc: "Ready gate для аркады: если require_ready включён, boost разрешён только когда cruise_k и self-speed вошли в ready_speed и набрали ready_k. Если выключен, double tap работает сразу, но HUD всё равно показывает реальную готовность/заполнение.",
    },
    {
        name: "boost_curve / boost_curve4",
        desc: "Кривая формы импульса. Runtime применяет её к pulse-фазе: быстрый вход к пику, затем мягкий спад; boost не накручивает cruise_k сам по себе. При активном boost Bird просит роль fly_forward_fast.",
    },
];

export const HERO_MOTION_AIR_SUPPORT_MONITORS: MonitorListItem[] = [
    { key: "support_speed_k", label: "speed_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "air_support_w", label: "support_w", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "air_support_w", label: "support graph", view: "graph", min: 0, max: 1 },
    { key: "air_hold_h", label: "hold_y", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "air_hold_gap", label: "hold_gap", view: "graph", min: -0.5, max: 0.5 },
];

export const HERO_MOTION_AIR_SUPPORT_INFO: ConfigDescriptionItem[] = [
    {
        name: "altitude_hold",
        desc: "Включает старую память мировой Y: слой запоминает высоту и возвращает птицу к ней через hold_t. При выключении память высоты, grace/decay и post-jump settle действительно не работают.",
    },
    {
        name: "speed_lift",
        desc: "Базовая компенсация гравитации по фактической effective-speed остаётся активной для can_fly даже при altitude_hold=false. Она читает support_k и vertical_damping_t; support_k также входит в fallback вертикального drag. Effective-speed уже включает self, surface flow и environment.",
    },
    {
        name: "speed_range",
        desc: "Interval для legacy altitude-hold. При altitude_hold=false базовый speed lift использует другой диапазон: idle_speed..cruise.max_speed, поэтому этот interval на него не влияет.",
    },
    {
        name: "vertical_damping_t",
        desc: "Время вертикального демпфирования к нулевой скорости. При включённом altitude-hold то же число ещё задаёт скорость возврата к запомненной высоте.",
    },
    {
        name: "hold_y / hold_gap",
        desc: "Debug удерживаемой высоты. Большой положительный hold_gap после самопадения означает, что air-support ещё помнит старую высоту и может подтолкнуть героя вверх при новом разгоне.",
    },
    {
        name: "grace_t / decay_t",
        desc: "Работают только при altitude_hold=true: после потери активности память высоты держится grace_t и затем уходит за decay_t. Нелинейная decay_curve вынесена в Legacy decay curve.",
    },
    {
        name: "debug colors",
        desc: "Air support legend показывает support, lift, gravity и drag как отдельные силы.",
        legend: HERO_AIR_SUPPORT_DEBUG_LEGEND,
    },
];

export const HERO_MOTION_AIR_SUPPORT_LEGACY_RELEASE_MONITORS: MonitorListItem[] = [
    { key: "post_jump_settle", label: "post_jump", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "air_hold_gap", label: "hold_gap", view: "graph", min: -0.5, max: 0.5 },
    { key: "air_lift_release_k", label: "lift_release", format: (v: number) => Number(v || 0).toFixed(3) },
];

export const HERO_MOTION_AIR_SUPPORT_LEGACY_RELEASE_INFO: ConfigDescriptionItem[] = [
    {
        name: "enable",
        desc: "Старый post-jump settle для памяти высоты Air support. По умолчанию выключен: Jump/air_lift и камера теперь имеют собственные release-настройки.",
    },
    {
        name: "settle_t / settle_k / settle_gap",
        desc: "Если включить, Air support после jump отпускает удерживаемую высоту к текущей Y героя по `Jump / lift_release_curve`. Это старый фикс возвратной пружины.",
    },
];

export const HERO_MOTION_AIR_SUPPORT_LEGACY_DECAY_INFO: ConfigDescriptionItem[] = [
    {
        name: "enable",
        desc: "Включает старую нелинейную decay_curve для спада Air support. Если выключено, спад идёт линейно по grace_t/decay_t.",
    },
    {
        name: "decay_curve / decay_curve4",
        desc: "Legacy-кривая затухания поддержки после grace_t. Оставлена для A/B проверки старых пресетов.",
    },
];

export const HERO_FIELD_BODY_LEGACY_INFO: ConfigDescriptionItem[] = [
    {
        name: "mass",
        desc: "Legacy-параметр тела для Near response. В Surface arcade response почти не управляет ощущением веса птицы.",
    },
    {
        name: "contact_t",
        desc: "Legacy-время сглаживания контактного ответа Near response.",
    },
    {
        name: "inertia_t",
        desc: "Fallback legacy-инерция. В Surface arcade response используется `Character motion / Speed / Cruise / inertia_t`.",
    },
];

export const HERO_FIELD_MONITORS: MonitorListItem[] = [
    { key: "phi", label: "phi", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "target_phi", label: "ride_phi", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "field_d", label: "ride_d", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "field_w", label: "field_w", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "field_w", label: "field_w graph", view: "graph", min: 0, max: 1 },
    { key: "flow_w", label: "flow_w", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "normal_w", label: "normal_w", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "boundary_w", label: "boundary_w", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "hold_acc", label: "hold_acc", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "flow_acc", label: "flow_acc", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "speed", label: "arcade_rel_speed", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "speed_w", label: "speed_w", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "capture_w", label: "capture_w", format: (v: number) => Number(v || 0).toFixed(3) },
];

export const HERO_FIELD_INFO: ConfigDescriptionItem[] = [
    {
        name: "controller",
        desc: "Выбор runtime-ответа поля. Surface arcade response — основной казуальный поток у поверхности, Near response legacy — простая legacy-модель.",
    },
    {
        name: "gravity",
        desc: "Сила гравитации текущего поля. Для земли сейчас направлена вниз, позже будет приходить из sampler-а пространства.",
    },
    {
        name: "field_h",
        desc: "Высота/толщина активного поля вокруг границы. Если на подъезде к горе поток ловит поздно, первым проверяй `field_h`: вне этой высоты `field_w=0` и Arcade не ведёт по поверхности.",
    },
    {
        name: "field_mode",
        desc: "CONSTANT делает field_w равным 1 внутри высоты поля и 0 за её краем. В Surface arcade response поле считается от поверхности: t=1-|phi|/field_h. Runtime-слой смотри по ride_phi/ride_d.",
    },
    {
        name: "field_curve / field_curve4",
        desc: "График плавности по высоте поля. X — нормированная близость к поверхности внутри field_h, Y — итоговый field_w для реакции поля.",
    },
];

export const HERO_FIELD_NEAR_FIELD_LEGACY_INFO: ConfigDescriptionItem[] = [
    {
        name: "hold_k / hold_phi",
        desc: "Legacy-удержание Near response: возврат к signed-distance слою. В Surface arcade response не используется.",
    },
    {
        name: "block_k / soft_depth",
        desc: "Legacy-барьер поверхности. В Surface arcade response есть отдельные `boundary_k`, `soft_depth`, `pass_through_k`.",
    },
    {
        name: "stick_k / drag_k / friction_k",
        desc: "Legacy-вязкость, прилипание и трение Near response. В Surface arcade response заменены surface-параметрами.",
    },
];

export const HERO_FIELD_ARCADE_CAPTURE_MONITORS: MonitorListItem[] = [
    { key: "field_w", label: "field_w", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "field_w", label: "field_w graph", view: "graph", min: 0, max: 1 },
    { key: "speed", label: "rel_speed", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "speed_w", label: "speed_w", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "capture_w", label: "capture_w", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "capture_w", label: "capture_w graph", view: "graph", min: 0, max: 1 },
    { key: "flow_w", label: "flow_w", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "support_acc", label: "support_acc", format: (v: number) => Number(v || 0).toFixed(3) },
];

export const HERO_FIELD_ARCADE_CAPTURE_INFO: ConfigDescriptionItem[] = [
    {
        name: "enter_speed / full_speed",
        desc: "`speed_w = smoothstep(enter_speed, full_speed, rel_speed)`. Считается не только input птицы, но и `MorphMesh / WorldField speed`.",
    },
    {
        name: "capture_t / release_t",
        desc: "`capture_w` сглаженно идёт к `field_w * speed_w`. Больше release_t — птицу дольше несёт после выхода из скорости или слоя.",
    },
    {
        name: "support_k",
        desc: "Поддержка против падения внутри потока. Гасит текущую отрицательную vertical velocity, но сама не создаёт подъём из нулевой скорости.",
    },
];

export const HERO_FIELD_ARCADE_LAYER_MONITORS: MonitorListItem[] = [
    { key: "target_phi", label: "ride_phi", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "field_d", label: "ride_d", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "field_w", label: "field_w", view: "graph", min: 0, max: 1 },
    { key: "normal_w", label: "normal_w", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "layer_acc", label: "layer_acc", format: (v: number) => Number(v || 0).toFixed(3) },
];

export const HERO_FIELD_ARCADE_LAYER_INFO: ConfigDescriptionItem[] = [
    {
        name: "capture_layer",
        desc: "Если включено, поток запоминает текущую высоту входа `ride_phi`. Прыжок/нырок сдвигают этот runtime-слой; это не ручная настройка желаемой высоты.",
    },
    {
        name: "hold_k / hold_t / acc_max",
        desc: "Мягкий возврат к набранному runtime-слою `ride_phi`. Это не барьер и не потолок: `acc_max` ограничивает силу, чтобы не было пружины.",
    },
    {
        name: "escape_up / escape_down",
        desc: "Насколько легко вырываться вверх или вниз из слоя. 1 = почти не мешать выходу, 0 = слой сильно возвращает.",
    },
];

export const HERO_FIELD_ARCADE_SURFACE_MONITORS: MonitorListItem[] = [
    { key: "surface_v_y", label: "surface_v_y", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "follow_acc", label: "follow_acc", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "follow_acc", label: "follow_acc graph", view: "graph", min: -30, max: 30 },
    { key: "slope_acc", label: "slope_acc", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "boundary_w", label: "boundary_w", format: (v: number) => Number(v || 0).toFixed(3) },
];

export const HERO_FIELD_ARCADE_SURFACE_INFO: ConfigDescriptionItem[] = [
    {
        name: "follow_k / follow_t",
        desc: "Главная аркадная часть: скорость по XZ превращается в вертикальное следование форме горы. `surface_v_y` показывает, какую вертикальную скорость просит текущая форма.",
    },
    {
        name: "follow_acc_max",
        desc: "Лимит ускорения follow-части. Если `surface_v_y` просит вверх, но `follow_acc` упирается в лимит и птица врезается, увеличивай это значение или field_h.",
    },
    {
        name: "slope_k",
        desc: "Касательный разгон от гравитации вдоль склона. В Arcade применяется только при активном `flow_w`, чтобы остановившийся герой не сползал сам.",
    },
    {
        name: "boundary_k / soft_depth / pass_through",
        desc: "Граница поля для Arcade. boundary_k=1 и pass_through=0 делают землю жёсткой; pass_through=1 готовит облака/планеты, через которые можно проходить.",
    },
    {
        name: "flow_drag / rest_speed",
        desc: "Вязкость потока и порог покоя у границы. Слишком большой flow_drag будет останавливать птицу.",
    },
];

export const HERO_MOTION_MOVE_LEGACY_INFO: ConfigDescriptionItem[] = [
    {
        name: "move_speed",
        desc: "Legacy-максимальная горизонтальная скорость управляющего вектора. В Surface arcade response используется `Character motion / Speed / Cruise`.",
    },
    {
        name: "acc_time",
        desc: "Legacy-время разгона до целевой скорости при нажатых клавишах.",
    },
    {
        name: "dec_time",
        desc: "Legacy-время затухания скорости после отпускания клавиш.",
    },
];

export const HERO_MOTION_JUMP_MONITORS: MonitorListItem[] = [
    { key: "jump_window", label: "jump_window", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "jump_raw_v", label: "jump_v", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "jump_requested", label: "jump_requested", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "ground_jump", label: "ground_jump", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "air_jump", label: "air_jump", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "jump_event_id", label: "event_id", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "jump_event_age", label: "event_age", format: (v: number) => Number.isFinite(v) ? Number(v).toFixed(2) : "inf" },
    { key: "jump_lift_k", label: "lift_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "jump_k", label: "jump_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "jump_k", label: "jump graph", view: "graph", min: 0, max: 1 },
    { key: "double_jump_k", label: "double_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "jump_visual_t", label: "jump_visual_t", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "takeoff_anim_t", label: "takeoff_anim_t", format: (v: number) => Number(v || 0).toFixed(2) },
];

export const HERO_MOTION_JUMP_INFO: ConfigDescriptionItem[] = [
    {
        name: "requires_shift",
        desc: "Compatibility gate для старых пресетов: если включено, Space считается jump только вместе с Shift. Для Bird обычно выключено, чтобы Space у земли запускал takeoff, а в воздухе — air jump/air lift.",
    },
    {
        name: "jump_visual_t",
        desc: "Минимальное время удержания takeoff-сигнала после ground jump, чтобы jump/takeoff клип был виден от самой поверхности.",
    },
    {
        name: "jump_requested / ground_jump / air_jump",
        desc: "Debug: свежий запрос Space, активное визуальное окно наземного прыжка и активный воздушный импульс.",
    },
    {
        name: "jump_1_h",
        desc: "Высота первого ground jump. Это единственная амплитуда стартового вертикального impulse; land_h и Auto Landing на неё не влияют.",
    },
    {
        name: "jump_2_h",
        desc: "Высота старого повторного air impulse. У нелетающего героя это double jump в окне jump_window. У `can_fly` используется только когда выключен air_lift.",
    },
    {
        name: "jump_up_t",
        desc: "Время ground jump по jump_1_curve и старого air impulse по jump_2_curve. Start/duration по умолчанию явно синхронизирован с этим числом, но физика прыжка всегда читает jump_up_t напрямую. Air lift использует своё air_lift_t.",
    },
    {
        name: "jump_window",
        desc: "Окно для второго нажатия у нелетающих персонажей. Если не попал в окно, double jump не сработает.",
    },
    {
        name: "air_repeat",
        desc: "Минимальный интервал между повторными воздушными подлётами у летающего героя.",
    },
    {
        name: "jump_1_curve / jump_2_curve",
        desc: "jump_1_curve целиком задаёт профиль ground jump без дополнительной передачи конечной скорости в скрытый подъём. jump_2_curve остаётся для старого воздушного impulse; при включенном air_lift это A/B-ветка.",
    },
    {
        name: "debug colors",
        desc: "Jump legend разделяет фактический impulse и внешний jump signal. Камерное сглаживание сигнала находится в Camera.",
        legend: HERO_JUMP_DEBUG_LEGEND,
    },
];

export const HERO_MOTION_AIR_LIFT_MONITORS: MonitorListItem[] = [
    { key: "air_lift_seed", label: "lift_seed", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "air_lift_k", label: "air_lift_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "air_lift_visual_k", label: "lift_visual", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "air_lift_visual_k", label: "lift graph", view: "graph", min: 0, max: 1 },
    { key: "air_lift_v", label: "air_lift_v", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "air_lift_total_v", label: "lift_total_v", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "air_lift_cam_v", label: "lift_signal_v", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "air_lift_keepalive", label: "lift_keep", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "air_lift_release_k", label: "lift_release", format: (v: number) => Number(v || 0).toFixed(3) },
];

export const HERO_MOTION_AIR_LIFT_INFO: ConfigDescriptionItem[] = [
    {
        name: "air_lift",
        desc: "Продление подъёма для can_fly: первый Space запускает Jump, второй Space внутри окна включает управляемый Air Lift поверх текущего импульса.",
    },
    {
        name: "air_lift_v / air_lift_t",
        desc: "Целевая вертикальная скорость и время разгона до неё. После разгона скорость держится, пока Space удерживается или продолжаются разрешённые повторы.",
    },
    {
        name: "air_lift_curve",
        desc: "Кривая набора скорости Air Lift. Linear даёт ровный подъём без второго позиционного толчка.",
    },
    {
        name: "lift_release_t / lift_release_curve",
        desc: "Мягкое отпускание Air Lift. Дальнейшее снижение решают gravity, Flight Support и Space Field.",
    },
    {
        name: "lift_seed / air_lift_k",
        desc: "Runtime: lift_seed показывает доступность второго Space, air_lift_k — активный разгон, lift_total_v — итоговую целевую вертикальную скорость.",
    },
];

export const HERO_MOTION_DIVE_MONITORS: MonitorListItem[] = [
    { key: "dive_k", label: "dive_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "fall_k", label: "fall_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "fall_k", label: "fall graph", view: "graph", min: 0, max: 1 },
];

export const HERO_MOTION_DIVE_INFO: ConfigDescriptionItem[] = [
    {
        name: "dive_acc",
        desc: "Дополнительное ускорение вниз при удержании пике. Ввод сейчас: Ctrl/down без обязательного Shift.",
    },
    {
        name: "dive_t",
        desc: "Время нарастания силы пике.",
    },
    {
        name: "dive_curve / dive_curve4",
        desc: "Кривая набора силы пике по времени удержания.",
    },
    {
        name: "debug colors",
        desc: "Dive vector показывает применяемое ускорение управляемого падения.",
        legend: HERO_DIVE_DEBUG_LEGEND,
    },
];

export const HERO_MOTION_LANDING_ASSIST_MONITORS: MonitorListItem[] = [
    { key: "land_assist", label: "land_assist", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "land_brake_h", label: "assist_h_now", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "anti_bounce_t", label: "anti_bounce_t", format: (v: number) => Number(v || 0).toFixed(2) },
];

export const HERO_MOTION_LANDING_ASSIST_INFO: ConfigDescriptionItem[] = [
    {
        name: "assist_h",
        desc: "Высота над поверхностью, где Ctrl/down становится near-ground landing assist. Это prediction/vertical assist, не Start/Takeoff и не горизонтальный brake.",
    },
    {
        name: "down_acc",
        desc: "Дополнительное мягкое ускорение вниз у земли при Ctrl/down. Forward/cruise/boost скорость при этом сохраняется.",
    },
    {
        name: "land_assist / assist_h_now",
        desc: "Debug: land_assist — Ctrl/down уже в посадочной зоне; assist_h_now — текущий near-ground порог ассиста. Горизонтальное торможение здесь не применяется.",
    },
];

export const HERO_MOTION_AUTOMATIC_LANDING_INFO: ConfigDescriptionItem[] = [
    {
        name: "idle_speed / land_h",
        desc: "Пороги завершения полёта: допустимая горизонтальная скорость и высота над поверхностью. Они не задают силу посадки и не меняют Jump.",
    },
    {
        name: "predict_t",
        desc: "Interval времени до ожидаемой посадки, в котором разрешается заранее подготовить land-клип. Прогноз учитывает остановку, поверхность и Arcade Flow.",
    },
    {
        name: "anti_bounce_t",
        desc: "После завершённой посадки остаточное движение не может само перезапустить takeoff в течение этого времени. Явная команда полёта снимает блокировку.",
    },
    {
        name: "Landing Assist",
        desc: "Landing Assist — отдельная физическая помощь по Ctrl/down около земли. Automatic Landing только определяет состояние и синхронизирует анимацию.",
    },
];

export const HERO_MOTION_INTERACTION_INFO: ConfigDescriptionItem[] = [
    {
        name: "offset",
        desc: "Локальное смещение точки взаимодействия относительно героя.",
    },
    {
        name: "debug colors",
        desc: "Interaction point и линия показывают точку контакта героя с поверхностью.",
        legend: HERO_INTERACTION_DEBUG_LEGEND,
    },
];

export const HERO_MOTION_WORLD_MODE_INFO: ConfigDescriptionItem[] = [
    {
        name: "world_mode",
        desc: "WORLD_SCROLL двигает поверхность/пространство вокруг героя и подходит для MorphMesh speed тестов. HERO_MOVE двигает самого героя внутри мира.",
    },
    {
        name: "camera buttons",
        desc: "Кнопки Set Camera/Hero синхронизируют позицию камеры и героя после смены режима или ручного debug-перемещения.",
    },
];

export const HERO_POSE_YZ_DAMPING_MONITORS: MonitorListItem[] = [
    { key: "yz_speed_k", label: "yz_speed_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "yz_height_k", label: "yz_height_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "yz_takeoff_k", label: "yz_takeoff_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "yz_motion_k", label: "yz_motion_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "yz_motion_k", label: "yz_motion graph", view: "graph", min: 0, max: 1 },
    { key: "y_angle_raw", label: "y_angle_raw", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "y_angle_final", label: "y_angle_final", format: (v: number) => Number(v || 0).toFixed(4) },
    { key: "z_roll_raw", label: "z_roll_raw", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "z_roll_final", label: "z_roll_final", format: (v: number) => Number(v || 0).toFixed(3) },
];

export const HERO_POSE_YZ_DAMPING_INFO: ConfigDescriptionItem[] = [
    {
        name: "yz_motion_k",
        desc: "Итоговый gate для горизонтальной позы: Z-roll/крен включается только при скорости, высоте и после takeoff_delay. Yaw/Y-разворот этим gate не блокируется, чтобы птица сразу смотрела в desired direction.",
    },
    {
        name: "min_speed / full_speed",
        desc: "Диапазон горизонтальной скорости для Z-roll: ниже min крен выключен, к full работает полностью. Нужен, чтобы птица у земли и на малой скорости не качалась от микродвижений.",
    },
    {
        name: "min_height / full_height",
        desc: "Диапазон высоты над поверхностью для Z-roll: у земли крен гасится, к full_height включается полностью. Это защита от визуального прилипания/клевков при старте и посадке.",
    },
    {
        name: "takeoff_delay",
        desc: "Задержка после начала полёта: первые takeoff_delay секунд Z-roll не вмешивается в start/takeoff клип, затем входит через in_t. Yaw при этом уже разворачивается по input/camera.",
    },
    {
        name: "in_t / out_t",
        desc: "Время включения и выключения Z-roll gate. Увеличивай in_t/out_t, если на стыках start/land видны щелчки крена.",
    },
    {
        name: "y_angle_raw / final, z_roll_raw / final",
        desc: "Debug: Y — yaw/поворот вокруг вертикали, Z — bank/roll крылами. raw показывает запрос до gate, final — фактический yaw step и итоговый крен модели.",
    },
];

export const HERO_POSE_HORIZONTAL_MONITORS: MonitorListItem[] = [
    { key: "yaw_k", label: "yaw_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "pose_k", label: "pose_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "y_src", label: "y_src" },
    { key: "pose_velocity_src", label: "pose_src" },
    { key: "pose_yaw_lock", label: "pose_lock", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "y_speed", label: "y_speed", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "y_angle", label: "y_angle", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "y_turn_speed", label: "y_turn_speed", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "z_turn_now", label: "z_turn_now", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "z_roll_hold_now", label: "z_hold_now", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "z_roll_hold_raw_x", label: "z_hold_raw", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "z_roll_hold_x", label: "z_hold_sign", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "z_roll_hold_k", label: "z_hold_on", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "z_roll_now", label: "z_roll_now", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "z_roll_now", label: "z_roll graph", view: "graph", min: -0.6, max: 0.6 },
];

export const HERO_POSE_HORIZONTAL_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Включает процедурный горизонтальный слой: Yaw разворачивает модель к desired/effective velocity, Z-roll наклоняет крылья на повороте. Это не камера и не физика скорости.",
    },
    {
        name: "pose_k",
        desc: "Общий множитель X/Z позы для летающих героев. У `land_h` он 0, к `align_h` становится 1, чтобы pitch/roll не конфликтовали с normal-align у поверхности.",
    },
    {
        name: "yaw_k",
        desc: "Отдельный gate для Y-разворота. Сейчас держится 1 для Bird takeoff, чтобы модель могла поворачиваться по camera/input даже до набора физической скорости.",
    },
    {
        name: "pose_src / pose_lock",
        desc: "Источник velocity для Yaw: desired — input/camera ещё до набора скорости, self — собственная скорость, effective — self + carrier/flow, locked — удержание последнего направления при brake/near-ground. Это защищает птицу от разворота потоком.",
    },
    {
        name: "y_speed",
        desc: "Interval-диапазон скорости Y-разворота. min — медленный поворот при малом угле, max — быстрый поворот при полном угле. Если поворот медленный, первым увеличивай y_speed.max.",
    },
    {
        name: "y_angle",
        desc: "Interval-диапазон угла между текущим направлением и velocity-вектором. Ниже min скорость остаётся минимальной, на max достигается y_speed.max.",
    },
    {
        name: "y_curve / y_curve4",
        desc: "Форма реакции Y-разворота внутри y_angle: X — нормированный угол, Y — доля скорости между y_speed.min и y_speed.max.",
    },
    {
        name: "z_turn_angle / z_turn_roll",
        desc: "Z-крен от фактического Y-разворота к velocity-вектору: чем больше угол поворота, тем сильнее наклон крыла. Умножается на pose_k и yz_motion_k, поэтому может быть выключен у земли.",
    },
    {
        name: "z_turn_t / z_turn_curve",
        desc: "z_turn_t — время реакции live Z-крена от Y-разворота, z_turn_curve — форма набора крена внутри z_turn_angle.",
    },
    {
        name: "z_roll_hold",
        desc: "Hold-режим Z-крена. Он не создаёт новый крен и не дотягивает модель к peak: пока A/D удерживается, блокирует спад уже набранного roll к нулю.",
    },
    {
        name: "z_hold_min",
        desc: "Минимальный модуль z_turn_now, который можно захолдить. Это deadzone против микродрожи вокруг нуля.",
    },
    {
        name: "z_release_t",
        desc: "Время мягкого снятия удержанного Z-roll после отпускания A/D или пропажи бокового input. При смене A/D внутренний live-roll подхватывает текущий видимый угол, чтобы не стартовать из скрытого нуля.",
    },
    {
        name: "z_hold_raw / z_hold_sign / z_hold_on",
        desc: "Debug: raw/sign — удерживаемое боковое направление (-1/0/1), on — сейчас итоговый z_roll_now ограничен сохранённым peak.",
    },
];

export const HERO_POSE_REVERSE_BRAKE_MONITORS: MonitorListItem[] = [
    { key: "reverse_brake_k", label: "reverse_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "reverse_brake_k", label: "reverse graph", view: "graph", min: 0, max: 1 },
];

export const HERO_POSE_REVERSE_BRAKE_INFO: ConfigDescriptionItem[] = [
    {
        name: "enable",
        desc: "Оставить включённым для Bird: при `Shift+назад` физика гасит скорость до нуля, а reverse-brake удерживает старый yaw, чтобы модель не разворачивалась на 180 градусов во время остановки.",
    },
    {
        name: "angle",
        desc: "Угол между текущим yaw птицы и новым desired/velocity направлением, после которого включается визуальное удержание. Ниже угла модель поворачивается обычным Horizontal слоем.",
    },
    {
        name: "release_speed",
        desc: "Self-speed, ниже которого reverse-brake отпускает yaw. Это точка, где птица уже почти остановилась и может спокойно сменить направление без рывка.",
    },
    {
        name: "hold_k",
        desc: "Сила удержания старого визуального направления. Блок не переписывает скорость и не заменяет brake: у can_fly backward отдельно ограничен до торможения без полёта назад.",
    },
];

export const HERO_POSE_VERTICAL_MONITORS: MonitorListItem[] = [
    { key: "pose_k", label: "pose_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "vertical_speed", label: "x_vertical_v", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "x_k", label: "x_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "x_target", label: "x_target", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "x_now", label: "x_now", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "x_now", label: "x graph", view: "graph", min: -1.2, max: 1.2 },
    { key: "x_ground_k", label: "x_ground_k", format: (v: number) => Number(v || 0).toFixed(3) },
];

export const HERO_POSE_VERTICAL_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Включает процедурный X-pitch от фактической вертикальной скорости: нос вверх при подъёме и нос вниз при снижении. Это pose overlay поверх текущего clip, не выбор анимации.",
    },
    {
        name: "pose_k",
        desc: "Множитель X/Z позы для летающих героев. У `land_h` он 0, к `align_h` становится 1, поэтому X-наклон не должен ломать старт у поверхности.",
    },
    {
        name: "x_up / x_down",
        desc: "Максимальные углы вокруг оси X: x_up — насколько Bird задирает нос при подъёме, x_down — насколько клюёт носом при снижении/dive. Знак зависит от модели Bird.",
    },
    {
        name: "x_speed / x_k",
        desc: "Interval вертикальной скорости для X-pitch. Ниже min поза почти не включается, на max достигает x_up/x_down; x_k показывает итог после x_curve.",
    },
    {
        name: "x_curve / x_curve4",
        desc: "Форма реакции X-pitch: вертикальная скорость превращается в силу наклона между 0 и x_up/x_down. Используй, если подъём/снижение должно выглядеть мягче без смены физики.",
    },
    {
        name: "x_in / x_out",
        desc: "Время входа в усиление наклона и время мягкого выхода/смены знака. При вверх-вниз модель идёт напрямую от текущего X к новому target через x_out.",
    },
    {
        name: "x_ground_h / x_ground_k",
        desc: "Защита у поверхности: при снижении X-наклон вниз гасится от land_h до x_ground_h, чтобы нормаль земли оставалась приоритетом.",
    },
    {
        name: "x_vertical_v / x_target / x_now",
        desc: "Debug: вертикальная скорость, целевой процедурный X-угол и фактический сглаженный X-угол модели.",
    },
];
