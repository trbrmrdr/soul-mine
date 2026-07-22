import type {
    ConfigDescriptionItem,
    DebugLegendItem,
    MonitorListItem,
} from "../../../../base/tweakpane/TweakpaneTools";
import { HERO_CAMERA_DEBUG_COLORS } from "./HeroCameraDebugColors";

const COLORS = HERO_CAMERA_DEBUG_COLORS;

export const HERO_CAMERA_DEBUG_ROOT_LEGEND: DebugLegendItem[] = [
    { id: "camera_final", label: "Camera", description: "Финальная позиция игровой камеры.", color: COLORS.camera.final, shape: "point" },
    { id: "camera_view_arm", label: "View arm", description: "Линия от lookAt к финальной камере.", color: COLORS.camera.viewArm, shape: "line" },
    { id: "camera_frustum_near", label: "Near frame", description: "Ближняя рамка debug-frustum.", color: COLORS.frustum.near, shape: "frustum" },
    { id: "camera_frustum_far", label: "Far frame", description: "Дальняя рамка debug-frustum.", color: COLORS.frustum.far, shape: "frustum" },
    { id: "camera_axis_forward", label: "Forward", description: "Направление взгляда камеры.", color: COLORS.frustum.forward, shape: "line" },
    { id: "camera_axis_right", label: "Right", description: "Правая ось камеры.", color: COLORS.frustum.right, shape: "line" },
    { id: "camera_axis_up", label: "Up", description: "Верхняя ось камеры.", color: COLORS.frustum.up, shape: "line" },
];

export const HERO_CAMERA_DEBUG_SOCKET_LEGEND: DebugLegendItem[] = [
    { id: "socket_bone_origin", label: "Bone origin", description: "Фактический origin выбранной кости в текущей визуальной pose.", color: COLORS.socket.boneOrigin, shape: "point" },
    { id: "socket_point", label: "Socket", description: "Единая редактируемая точка крепления Focus/Operator.", color: COLORS.socket.point, shape: "point" },
    { id: "socket_offset_link", label: "Local offset", description: "Локальный сдвиг от origin кости до socket.", color: COLORS.socket.offsetLink, shape: "line" },
];

export const HERO_CAMERA_DEBUG_SPRING_ARM_LEGEND: DebugLegendItem[] = [
    { id: "spring_desired", label: "Desired", description: "Свободная позиция Spring Arm до safety-correction.", color: COLORS.camera.desired, shape: "point" },
    { id: "spring_radius_min", label: "Min radius", description: "Внутренняя граница пользовательского zoom.", color: COLORS.springArm.minRadius, shape: "volume" },
    { id: "spring_radius_max", label: "Max radius", description: "Внешняя граница пользовательского zoom.", color: COLORS.springArm.maxRadius, shape: "volume" },
];

export const HERO_CAMERA_DEBUG_FOCUS_SPRING_LEGEND: DebugLegendItem[] = [
    { id: "focus_spring_target", label: "Target", description: "Сырой socket персонажа — центр допустимой сферы.", color: COLORS.springRig.focusTarget, shape: "point" },
    { id: "focus_spring_point", label: "Focus", description: "Текущая пружинная точка взгляда.", color: COLORS.springRig.focusPoint, shape: "point" },
    { id: "focus_spring_volume", label: "Max lag", description: "Максимальное отставание focus; персонажа не ограничивает.", color: COLORS.springRig.focusVolume, shape: "volume" },
    { id: "focus_spring_link", label: "Lag", description: "Текущая ошибка пружины target → focus.", color: COLORS.springRig.focusLink, shape: "line" },
];

export const HERO_CAMERA_DEBUG_OPERATOR_SPRING_LEGEND: DebugLegendItem[] = [
    { id: "operator_spring_target", label: "Target", description: "Свободный endpoint Spring Arm до пружины и collision.", color: COLORS.springRig.operatorTarget, shape: "point" },
    { id: "operator_spring_point", label: "Operator", description: "Текущая пружинная позиция оператора.", color: COLORS.springRig.operatorPoint, shape: "point" },
    { id: "operator_spring_volume", label: "Max lag", description: "Максимальное отставание оператора от свободного endpoint.", color: COLORS.springRig.operatorVolume, shape: "volume" },
    { id: "operator_spring_link", label: "Lag", description: "Текущая ошибка пружины target → operator.", color: COLORS.springRig.operatorLink, shape: "line" },
];

export const HERO_CAMERA_DEBUG_ACTOR_EXCLUSION_LEGEND: DebugLegendItem[] = [
    { id: "actor_exclusion", label: "Actor volume", description: "Ориентированный XYZ-эллипсоид, его source-frame, оси и выбранные bone endpoints.", color: COLORS.springArm.actorExclusion, shape: "volume" },
];

export const HERO_CAMERA_DEBUG_RIDER_LEGEND: DebugLegendItem[] = [
    { id: "rider_socket", label: "Socket", description: "Сырая точка крепления на персонаже.", color: COLORS.focus.raw, shape: "point" },
    { id: "rider_rest", label: "Rest", description: "Anchor неподвижен внутри Dead Zone.", color: COLORS.rider.rest, shape: "point" },
    { id: "rider_controlled", label: "Controlled", description: "Anchor следует за управляемым движением.", color: COLORS.rider.controlled, shape: "point" },
    { id: "rider_external", label: "External", description: "Anchor следует за внешней силой или потоком.", color: COLORS.rider.external, shape: "point" },
    { id: "rider_hard", label: "Hard Zone", description: "Внешняя граница композиции камеры.", color: COLORS.rider.hard, shape: "volume" },
    { id: "rider_gap", label: "Gap", description: "Разрыв anchor -> raw socket внутри зоны.", color: COLORS.rider.insideGap, shape: "line" },
    { id: "rider_forward", label: "Forward", description: "Продольная ось персонажа.", color: COLORS.rider.forward, shape: "line" },
    { id: "rider_right", label: "Right", description: "Поперечная ось персонажа.", color: COLORS.rider.right, shape: "line" },
    { id: "rider_up", label: "Up", description: "Мировая вертикаль Rider Composition.", color: COLORS.rider.up, shape: "line" },
];

export const HERO_CAMERA_DEBUG_FOCUS_LEGEND: DebugLegendItem[] = [
    { id: "focus_raw", label: "Raw", description: "Сырой focus/socket персонажа.", color: COLORS.focus.raw, shape: "point" },
    { id: "focus_visual", label: "Visual", description: "Стабилизированный visual focus.", color: COLORS.focus.visual, shape: "point" },
    { id: "focus_look", label: "LookAt", description: "Итоговая точка взгляда до Motion Rig.", color: COLORS.focus.lookAt, shape: "point" },
    { id: "focus_self", label: "Self v", description: "Скорость собственного движения персонажа.", color: COLORS.focus.motionSelf, shape: "line" },
    { id: "focus_world", label: "World v", description: "Скорость от мира и внешних сил.", color: COLORS.focus.motionWorld, shape: "line" },
    { id: "focus_total", label: "Total v", description: "Итоговая скорость персонажа.", color: COLORS.focus.motionTotal, shape: "line" },
];

export const HERO_CAMERA_DEBUG_COLLISION_LEGEND: DebugLegendItem[] = [
    { id: "collision_desired", label: "Desired", description: "Позиция до collision solver.", color: COLORS.camera.desired, shape: "point" },
    { id: "collision_resolved", label: "Resolved", description: "Промежуточная позиция после базовой correction.", color: COLORS.camera.resolved, shape: "point" },
    { id: "collision_lift", label: "Lift", description: "Безопасная позиция, найденная подъёмом плеча.", color: COLORS.camera.lifted, shape: "point" },
    { id: "collision_pull", label: "Pull", description: "Безопасная позиция, найденная укорочением плеча.", color: COLORS.camera.pulled, shape: "point" },
    { id: "collision_ray", label: "Ray", description: "Сырой луч видимости socket -> camera.", color: COLORS.camera.rayRaw, shape: "line" },
    { id: "collision_safe", label: "Safe", description: "Финальная безопасная позиция solver-а.", color: COLORS.camera.safe, shape: "point" },
    { id: "collision_constrained", label: "Constraint", description: "Разница desired -> constrained orbit.", color: COLORS.camera.constrained, shape: "line" },
    { id: "collision_ground", label: "Ground", description: "Точка ограничения поверхностью.", color: COLORS.collision.groundClamp, shape: "point" },
    { id: "collision_ray_safe", label: "Ray safe", description: "Безопасный sample collision ray.", color: COLORS.collision.raySafe, shape: "point" },
    { id: "collision_ray_block", label: "Ray block", description: "Sample луча внутри поверхности.", color: COLORS.collision.rayBlocked, shape: "point" },
    { id: "collision_required", label: "Required", description: "Последняя требуемая безопасная точка плеча.", color: COLORS.collision.required, shape: "point" },
];

export const HERO_CAMERA_ROOT_INFO: ConfigDescriptionItem[] = [
    {
        name: "enable",
        desc: "Включает игровую орбитальную камеру героя со всеми слоями follow/collision. Когда false, работает внешняя базовая камера проекта.",
    },
    {
        name: "debug_preview",
        desc: "Независимое GPU-превью рассчитанной Hero Camera. Не переключает Game/Observer, не захватывает внешнюю camera и не включает world-debug геометрию.",
    },
    {
        name: "preset",
        desc: "Per-character пресет базового подвеса (small bird / big dragon / ship). Spring Rig настраивается отдельно; custom означает текущее ручное состояние.",
    },
    {
        name: "D",
        desc: "World preview финальной камеры, её осей и frustum. Геометрия создаётся только при включённом debug.",
        legend: HERO_CAMERA_DEBUG_ROOT_LEGEND,
    },
];

export const HERO_CAMERA_SOCKET_INFO: ConfigDescriptionItem[] = [
    {
        name: "bone socket",
        desc: "Опционально привязывает единый raw socket Focus/Operator к authored-анимации одной кости. Main bones показывает центральную цепь, All bones — весь скелет; оба режима временные и работают только пока открыт экранный picker.",
        fieldHelp: false,
    },
    {
        name: "selected_bone",
        desc: "Текущая единственная выбранная кость. Object origin означает стабильный логический posHero и остаётся безопасным fallback до загрузки модели или при отсутствии кости.",
        showInInfo: false,
    },
    {
        name: "Pause animation",
        desc: "Временно останавливает только skeletal mixer модели для точного клика по кости. Мир, физика героя и камеры продолжают работать; закрытие picker автоматически возобновляет анимацию.",
        fieldHelp: false,
    },
    {
        name: "focus_offset",
        desc: "Локальное смещение единого raw socket. Для Object origin оно вращается устойчивым poseYaw; для выбранной кости постоянно следует за её фактическими осями, включая authored animation, surface-align и procedural yaw/pitch/bank. При Socket D точку можно двигать TransformControls; от одного socket независимо строятся Focus target и Operator target.",
    },
    {
        name: "D",
        desc: "Показывает origin кости, socket, offset-link и TransformControls. Во время drag камера и визуальная pose временно заморожены; значение применяется live, а сохраняется один раз при отпускании.",
        legend: HERO_CAMERA_DEBUG_SOCKET_LEGEND,
    },
];

export const HERO_CAMERA_SPRING_RIG_INFO: ConfigDescriptionItem[] = [
    {
        name: "enable",
        desc: "Новый основной pipeline: две независимые критически затухающие пружины для Focus и Operator. Старые Rider Composition, Aim, Focus Rail и Motion Rig остаются rollback-слоями и скрываются из рабочего GUI.",
    },
    {
        name: "radius",
        desc: "Радиус — только максимальная ошибка конкретной пружины. Это не Dead Zone и не коллайдер персонажа: target двигается всегда, а птица никогда не ограничивается камерой.",
    },
    {
        name: "smooth_t",
        desc: "Характерное время критически затухающего возврата. Focus обычно быстрее Operator, чтобы птица оставалась в кадре, а позиция камеры сохраняла вес.",
    },
];

export const HERO_CAMERA_FOCUS_SPRING_MONITORS: MonitorListItem[] = [
    { key: "focus_target_step", label: "target_step", format: (v: number) => Number(v || 0).toFixed(4) },
    { key: "focus_lag", label: "lag", view: "graph", min: 0, max: 0.15 },
    { key: "focus_radius_k", label: "radius_k", view: "graph", min: 0, max: 1 },
    { key: "focus_speed", label: "spring_v", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "focus_constrained", label: "limit", view: "graph", min: 0, max: 1 },
];

export const HERO_CAMERA_OPERATOR_SPRING_MONITORS: MonitorListItem[] = [
    { key: "operator_target_step", label: "target_step", format: (v: number) => Number(v || 0).toFixed(4) },
    { key: "operator_lag", label: "lag", view: "graph", min: 0, max: 0.3 },
    { key: "operator_radius_k", label: "radius_k", view: "graph", min: 0, max: 1 },
    { key: "operator_speed", label: "spring_v", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "operator_constrained", label: "limit", view: "graph", min: 0, max: 1 },
];

export const HERO_CAMERA_LAB_INFO: ConfigDescriptionItem[] = [
    {
        name: "enable",
        desc: "Изолирует стадии камеры для настройки. Выключенный слой не сохраняет скрытую скорость: его runtime-state синхронизируется со входом, поэтому повторное включение не даёт скачка.",
    },
    {
        name: "input / focus / operator",
        desc: "Базовая цепочка теста: сглаживание ручного ввода → Focus Spring → Operator Spring. Сначала настраиваются эти три слоя без художественных реакций.",
    },
    {
        name: "controlled / external / collision",
        desc: "Controlled включает Lift/Dive от команд героя, External — Ride от внешнего поля, Collision — последний safety post-process. Они включаются по одному после проверки базовых пружин.",
    },
];

export const HERO_CAMERA_RIDER_ANCHOR_INFO: ConfigDescriptionItem[] = [
    {
        name: "enable",
        desc: "Rider Composition управляет только операторским центром камеры. Dead Zone отсекает микрокачку, Soft Zone даёт вязкий follow, Hard Zone ускоряет догон. Позиция и физика героя здесь никогда не меняются.",
        legend: HERO_CAMERA_DEBUG_RIDER_LEGEND,
    },
    {
        name: "hard_scale / soft_curve",
        desc: "Hard Zone строится масштабированием Dead Zone. Между ними soft_curve увеличивает силу follow; при пересечении внешней границы camera anchor немедленно компенсирует только остаточный overflow. Герой ничем не ограничивается.",
    },
    {
        name: "forward / back / side / up / down",
        desc: "Размер ориентированной трубы вокруг anchor. Forward/back идут вдоль направления птицы, side поперёк, up/down по мировой вертикали.",
    },
    {
        name: "controlled_follow_t",
        desc: "Время догона anchor при ЯВНОМ действии героя (jump/dive/input — режим ACTIVE_VERTICAL): follow быстрее, камера ухватывает птицу.",
    },
    {
        name: "external_follow_t",
        desc: "Время догона при ВНЕШНЕМ движении (поле/поток/поверхность/rest): follow вязче, полевой шум не дёргает кадр.",
    },
    {
        name: "max_step",
        desc: "Лимит скорости только в Soft Zone, world-units/сек. За Hard boundary speed clamp снимается и камера быстро догоняет свободно движущегося героя.",
    },
    {
        name: "edge-follow",
        desc: "Внутри Dead Zone anchor стоит. В Soft Zone плавно догоняет. Hard Zone является жёсткой границей композиции: за ней корректируется только camera anchor, поэтому герой не покидает кадр и его физика не меняется.",
    },
    {
        name: "rider_mode",
        desc: "Монитор: 0 rest/frozen (в зоне или collision), 1 controlled, 2 external. В debug-отрисовке режим кодируется цветом anchor: зелёный/жёлтый/голубой.",
    },
    {
        name: "damping_t / max_lag (Body)",
        desc: "Body Follower: позиционный damping камеры ЗА anchor (0 = жёсткая привязка, прежнее followTime=0) и предел отставания от цели (Unreal max lag distance, 0 = без лимита).",
    },
];

export const HERO_CAMERA_AIM_INFO: ConfigDescriptionItem[] = [
    {
        name: "damping_t / damping_y_t",
        desc: "Aim Composer: взгляд держит raw socket (саму птицу) со своим per-axis сглаживанием, независимо от body-anchor. Держите aim-тайминги ≤ body damping_t: взгляд быстрее позиции.",
    },
    {
        name: "anticipation_k / anticipation_max",
        desc: "Упреждение по намерению: вклад = intentVelocity × k × intentAppliedK, длина ≤ max. При заблокированном поверхностью Ctrl intentAppliedK=0 — упреждение честно отключается.",
    },
    {
        name: "aim_lag / resolved_vy / surf_constr",
        desc: "Мониторы контракта: отставание взгляда от цели, фактическая вертикальная скорость сокета и флаг «спуск заблокирован полем» (питает dive-гейт рига).",
    },
];

export const HERO_CAMERA_FOCUS_RAIL_INFO: ConfigDescriptionItem[] = [
    {
        name: "enable",
        desc: "Focus Rail: цепочка rawFocus → anchor → visualFocus → lookAtFocus и mode-машина (REST/ACTIVE/FLOW/COLLISION). Выключено = камера смотрит в сырую точку героя.",
        legend: HERO_CAMERA_DEBUG_FOCUS_LEGEND,
    },
    {
        name: "xz_t",
        desc: "Горизонтальное сглаживание visualFocus в legacy-пути (при включённом Rider Frame горизонталь держит comfort volume).",
    },
    {
        name: "ground_h",
        desc: "Высота над поверхностью, ниже которой ground-режим фокуса набирает вес (REST_SURFACE).",
    },
    {
        name: "vertical_deadzone / vertical_full_v",
        desc: "Общий вертикальный сигнал: мёртвая зона и скорость полной реакции. Питают mode-машину, deadzone каналов рига и lookAt-реакцию — живут здесь, не в Legacy.",
    },
    {
        name: "vertical_signal_t",
        desc: "Сглаживание сырого вертикального сигнала перед реакцией (jump-импульс не дёргает камеру каждый кадр).",
    },
];

export const HERO_CAMERA_LEGACY_INFO: ConfigDescriptionItem[] = [
    {
        name: "Focus stability (anchor/stability/y_deadzone)",
        desc: "Legacy-стабилизация фокуса: Y-anchor, stable sleep и пиксельный deadband. Работает только при ВЫКЛЮЧЕННОМ Rider Frame; comfort volume заменяет весь этот блок.",
    },
    {
        name: "rise/fall/world/ground_y_t",
        desc: "Legacy-тайминги Y-догона по режимам. При включённом Rider Frame вместо них работают controlled/external_follow_t.",
    },
    {
        name: "Reaction / Aim / Safety",
        desc: "Художественная lookAt-реакция (vertical_t/hold/release/curve), aim-offsets (rise/fall_focus_y) и advisory pitch_floor. По умолчанию нейтральны.",
    },
    {
        name: "Rig Fall",
        desc: "Legacy-канал рига от fallK: fallK растёт на ЛЮБОМ спуске (включая обычный после прыжка), что давало «клевок». Оставлен за флагом fall_enable; Dive-канал заменяет его для явного пике.",
    },
    {
        name: "return_curve / return_hold_t",
        desc: "Return curve перенесена в основной Motion Rig: она активна для Lift/Dive и не является Legacy.",
    },
    {
        name: "collision response / adopt",
        desc: "Работают только при strategy=LEGACY_LIFT. RIDER_HYBRID использует stateless safety projection без adopt/recovery state.",
    },
];

export const HERO_CAMERA_FOLLOW_INFO: ConfigDescriptionItem[] = [
    {
        name: "radius",
        desc: "Базовый радиус орбиты: расстояние от камеры до фокуса героя.",
    },
    {
        name: "radius_min / radius_max",
        desc: "Интервал пользовательского zoom до collision. Actor Exclusion отдельно запрещает endpoint камеры внутри модели.",
        legend: HERO_CAMERA_DEBUG_SPRING_ARM_LEGEND,
    },
    {
        name: "yaw / pitch",
        desc: "Базовые углы оператора орбиты вокруг героя. Принадлежат только пользователю: collision их не переписывает (adopt по умолчанию OFF).",
    },
];

export const HERO_CAMERA_ACTOR_EXCLUSION_INFO: ConfigDescriptionItem[] = [
    {
        name: "enable",
        desc: "Camera-only защита модели для PULL_IN и RIDER_HYBRID. Она корректирует только безопасную позицию камеры и никогда не ограничивает transform или физику героя.",
        legend: HERO_CAMERA_DEBUG_ACTOR_EXCLUSION_LEGEND,
    },
    {
        name: "center_offset",
        desc: "Локальная позиция центра единого объёма. В Root-режиме считается от модели; в Bone Volume — от midpoint между start/end bones.",
    },
    {
        name: "rotation_offset",
        desc: "Локальный XYZ-поворот объёма в радианах поверх source-frame. Две кости задают продольную Z-ось, authored start-bone сохраняет roll.",
    },
    {
        name: "radius_xyz",
        desc: "Три независимых радиуса в world/model units: X — ширина, Y — высота, Z — длина. Старые scale/padding мигрируют сюда один раз и больше не сохраняются.",
    },
    {
        name: "scene editor",
        desc: "Off/Move/Rotate/Scale переключают один общий TransformControls. Редактор доступен только при D; camera/input и visual pose заморожены на время drag, save выполняется один раз на отпускании.",
    },
    {
        name: "Bone Volume",
        desc: "bone follow меняет только frame той же формы. Start/End выбираются экранным Main/All picker; если выбор пуст или кость недоступна, форма остаётся на Root без второго fallback-конфига.",
        fieldHelp: false,
    },
    {
        name: "D",
        desc: "World debug рисует фактический ориентированный объём, его локальные оси и bone endpoints. Объём никогда не изменяет transform/skin или физику персонажа.",
    },
];

export const HERO_CAMERA_ACTOR_BONE_VOLUME_INFO: ConfigDescriptionItem[] = [
    {
        name: "bone follow",
        desc: "Переключает source-frame единого Actor Volume с Root на midpoint и направление Start→End. Если пара неполна или кости временно недоступны, остаётся тот же Root-frame и тот же authored transform — отдельной fallback-формы нет.",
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
        desc: "Включает Motion Rig целиком. Один вертикальный offset двигает camera position И lookAt согласованно (операторский подвес). Выключено = камера работает как чистый spring arm.",
    },
    {
        name: "strength",
        desc: "Глобальный множитель амплитуды всех каналов (lift/dive/ride). 0 = риг не двигает камеру, 1 = номинал.",
    },
    {
        name: "return_t",
        desc: "Return начинается один раз после события и не идёт против текущего движения героя: Lift ждёт вершину подъёма, Dive — окончание быстрого спуска. return_curve управляет только этим участком.",
    },
    {
        name: "rig_mode",
        desc: "Монитор активного канала: 0 return, 1 lift, 2 dive, 3 fall(legacy), 4 ride.",
    },
];

export const HERO_CAMERA_RIG_LIFT_INFO: ConfigDescriptionItem[] = [
    { name: "lag_t", label: "Компенсация отставания", desc: "Секунды прогноза: offset учитывает текущую скорость подъёма.", showInInfo: false },
    { name: "y_max", label: "Максимальный подъём", desc: "Предельное смещение всего camera rig вверх.", showInInfo: false },
    { name: "in_t", label: "Время входа", desc: "Время набора Lift offset после команды подъёма.", showInInfo: false },
    {
        name: "lift_k",
        desc: "Сила канала Lift. Канал активен ТОЛЬКО от явных подъёмных фактов контракта: jump / double jump / air lift (jumpMotionK, jumpRawVelocity, airLiftSignalVelocity, selfY).",
    },
    {
        name: "lift_lag_t",
        desc: "Секунды компенсации отставания: offset = скорость подъёма × lag_t. Собственный параметр рига — НЕ привязан к focus.rise_y_t.",
    },
    {
        name: "lift_y_max / lift_in_t",
        desc: "Предел offset вверх и скорость входа в канал.",
    },
];

export const HERO_CAMERA_RIG_DIVE_INFO: ConfigDescriptionItem[] = [
    { name: "lag_t", label: "Компенсация отставания", desc: "Секунды прогноза: offset учитывает текущую скорость пике.", showInInfo: false },
    { name: "y_max", label: "Максимальное снижение", desc: "Предельное смещение всего camera rig вниз.", showInInfo: false },
    { name: "in_t", label: "Время входа", desc: "Время набора Dive offset после команды пике.", showInInfo: false },
    {
        name: "dive_k",
        desc: "Сила канала Dive. Канал активен ТОЛЬКО при явном пике: diveK (Ctrl/dive) или verticalIntent вниз. Обычный спуск после прыжка канал НЕ включает — «клевка» после jump/airlift release нет.",
    },
    {
        name: "dive_lag_t",
        desc: "Секунды компенсации отставания при пике: offset = скорость снижения × lag_t. Не привязан к focus.fall_y_t.",
    },
    {
        name: "dive_y_max / dive_in_t",
        desc: "Предел offset вниз и скорость входа в пике.",
    },
];

export const HERO_CAMERA_RIG_RIDE_INFO: ConfigDescriptionItem[] = [
    {
        name: "enable",
        desc: "Legacy-only. По умолчанию выключен: внешним follow владеет Rider Composition, а поле двигает только героя.",
    },
    {
        name: "ride_k",
        desc: "Ride: внешний подъём/спуск поля двигает весь подвес (position+lookAt). Сигнал — нейтральный контракт externalVerticalSpeed, взвешенный externalMotionK; Camera не читает настройки ArcadeFlow/SpaceField напрямую. ride_k=0 выключает.",
    },
    {
        name: "ride_y_max / ride_t",
        desc: "Предел offset и сглаживание входа канала Ride.",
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
        desc: "raw_jump_v и air_lift_v приходят из Abilities (движение персонажа), signal_v — уже сглаженный сигнал камеры. При выключенном enable signal_v должен быть 0.",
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
    { key: "raw_y", label: "raw_y", view: "graph", min: -2, max: 4 },
    { key: "visual_y", label: "visual_y", view: "graph", min: -2, max: 4 },
    { key: "look_y", label: "look_y", view: "graph", min: -2, max: 4 },
    { key: "reaction_y", label: "reaction_y", view: "graph", min: -1, max: 1 },
    { key: "raw_dy", label: "raw_dy", view: "graph", min: -0.03, max: 0.03 },
    { key: "visual_dy", label: "visual_dy", view: "graph", min: -0.03, max: 0.03 },
    { key: "look_dy", label: "look_dy", view: "graph", min: -0.03, max: 0.03 },
    { key: "self_y", label: "self_y", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "world_y", label: "world_y", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "pitch_floor", label: "pitch_floor", format: (v: number) => Number(v || 0).toFixed(3) },
];

export const HERO_CAMERA_COLLISION_INFO: ConfigDescriptionItem[] = [
    { name: "surface", label: "Проверка поверхности", desc: "Проверяет endpoint камеры относительно sampled surface.", showInInfo: false },
    { name: "arm sweep", label: "Проверка плеча", desc: "Проверяет весь отрезок socket → camera на пересечение поверхности.", showInInfo: false },
    { name: "arm samples", label: "Samples плеча", desc: "Количество проб вдоль collision arm sweep.", showInInfo: false },
    {
        name: "enable",
        desc: "Включает safety-слой камеры: не даёт провалиться под поверхность и удерживает безопасную позицию. Runtime-monitor surface_available отдельно показывает, подключён ли настоящий surface provider; при 0 сохранённый enable не изменяется, а solver_active равен false.",
        legend: HERO_CAMERA_DEBUG_COLLISION_LEGEND,
    },
    {
        name: "strategy",
        desc: "Выбирает camera-only solver после Operator Spring. Rider Hybrid сначала сохраняет длину плеча подъёмом, затем сокращает его; Pull In только сокращает; Legacy Lift оставлен для сравнения.",
    },
    {
        name: "surface_enable",
        desc: "Включает проверку самой позиции камеры относительно поверхности без проверки луча до героя.",
    },
    {
        name: "ray_enable / raySamples",
        desc: "Проверка всего плеча focus->camera. Samples задаёт точность поиска первого пересечения; расчёт выполняется только при включённой collision.",
    },
    {
        name: "debug_draw_mode",
        desc: "Off не рисует world debug. Camera off рисует только при выключенной hero-camera. Always рисует всегда. Availability-monitor-ы показывают наличие поверхности и фактическую активность solver-а.",
    },
    {
        name: "margin",
        desc: "Радиус probe относительно локальной нормали heightfield. RIDER_HYBRID применяет его к endpoint и лучу фактический socket→camera.",
    },
    {
        name: "pull_out_t",
        desc: "Время восстановления исходной длины после Pull In. Вход в препятствие остаётся мгновенным; параметр не переписывает пользовательский radius.",
    },
    {
        name: "world debug",
        desc: "Desired, Lift, Pull, Safe, ground и ray samples отображаются только геометрией сцены через D и переключатели легенды TwinPeak.",
    },
];
