import type { ConfigDescriptionItem, MonitorListItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import type { HeroMotionConfig } from "./HeroMotionTypes";
import {
    HERO_GLIDE_DEBUG_LEGEND,
    HERO_CAPABILITY_DEBUG_LEGEND,
    HERO_CRUISE_DEBUG_LEGEND,
    HERO_DIVE_DEBUG_LEGEND,
    HERO_INTERACTION_DEBUG_LEGEND,
    HERO_JUMP_DEBUG_LEGEND,
    HERO_MOTION_DEBUG_LEGEND,
    HERO_START_DEBUG_LEGEND,
    HERO_TERRAIN_APPROACH_DEBUG_LEGEND,
} from "./HeroDebugGuiMeta";

export const HERO_MOTION_GUI = {
    accent: "#38bdf8",
} as const;

// Статические описания (ⓘ) и monitor-списки для HeroMotionGui.
// Runtime-биндинги (model, folder, onChange) остаются в HeroMotionGui.ts.

export const HERO_MOTION_ROOT_INFO: ConfigDescriptionItem[] = [
    {
        name: "debug",
        desc: "Сценовый debug движения включается общей кнопкой `Abilities / D`; локальные кнопки категорий включают общий слой автоматически.",
        legend: HERO_MOTION_DEBUG_LEGEND,
    },
    {
        name: "colors",
        desc: "Цвета surface/capability и итоговых motion-векторов читаются из общей Hero debug legend.",
        legend: [...HERO_CAPABILITY_DEBUG_LEGEND, ...HERO_MOTION_DEBUG_LEGEND],
    },
    {
        name: "groups",
        desc: "Группы legend разделяют Start, Cruise, Glide, Jump и Dive без дублирования цветовых литералов в описании.",
        legend: HERO_MOTION_DEBUG_LEGEND,
    },
];

export const HERO_MOTION_CAPABILITY_INFO: ConfigDescriptionItem[] = [
    {
        name: "air_capability",
        label: "Воздушная возможность",
        desc: "Единый режим воздушного движения героя. Переключение не меняет настройки остальных режимов, а делает недоступные блоки неактивными.",
        bullets: [
            "JUMP_ONLY — наземный прыжок, один double jump до следующей устойчивой посадки и управляемое быстрое падение; Surface Arcade оставляет только контакт/границу.",
            "GLIDE — то же управление прыжком и Dive плюс Character Glide по скорости без набора высоты; Surface Arcade не удерживает слой.",
            "POWERED_FLIGHT — полный Arcade capture, планирование, Air Lift, управление высотой камерой, Landing Assist и полётная логика движения вперёд.",
        ],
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
    { key: "control_model", label: "camera_3d_model" },
    { key: "control_source", label: "source" },
    { key: "heading_x", label: "heading_x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "heading_z", label: "heading_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "heading_yaw", label: "heading_yaw", format: (v: number) => Number(v || 0).toFixed(3) },
];

export const HERO_MOTION_CAMERA_LEGACY_MONITORS: MonitorListItem[] = [
    { key: "camera_view_y", label: "view_y", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "camera_input_y", label: "input_y", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "camera_input_z", label: "input_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "camera_target_vertical", label: "target_v", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "camera_fall_guard", label: "fall_guard", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "camera_pitch", label: "camera_pitch", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "vertical_intent", label: "vertical_intent", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "vertical_intent", label: "vertical graph", view: "graph", min: -1, max: 1 },
];

export const HERO_MOTION_CAMERA_DIRECTIONAL_MONITORS: MonitorListItem[] = [
    { key: "directional_active", label: "directional_active", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "directional_view_pitch", label: "view_pitch", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "directional_flight_pitch", label: "flight_pitch", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "directional_target_speed", label: "target_xyz", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "directional_target_vertical", label: "target_y", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "directional_applied_vertical", label: "applied_y", format: (v: number) => Number(v || 0).toFixed(3) },
];

export const HERO_MOTION_CAMERA_CONTROL_INFO: ConfigDescriptionItem[] = [
    {
        name: "mode",
        label: "Система координат управления",
        desc: "Выбирает, откуда Abilities (движение персонажа) берёт направление движения. Level использует yaw камеры, Camera 3D — выбранную модель yaw/pitch, Free orbit — собственный heading героя. Вертикальное управление Camera 3D доступно только в POWERED_FLIGHT.",
        bullets: [
            "CAMERA_LEVEL — W/D строятся в горизонтальной системе координат камеры.",
            "CAMERA_3D — горизонталь и, в POWERED_FLIGHT, pitch обрабатывает выбранная Legacy или Directional модель.",
            "FREE_ORBIT — камера вращается независимо, а герой управляется относительно собственного heading.",
        ],
    },
    {
        name: "camera_3d_model",
        label: "Модель Camera 3D",
        desc: "Выбирает только алгоритм режима CAMERA_3D. LEGACY сохраняет прежний кодовый путь, DIRECTIONAL включает новый единый XYZ target; настройки моделей не копируются друг в друга.",
        bullets: [
            "LEGACY — полная горизонтальная скорость плюс отдельный вертикальный канал.",
            "DIRECTIONAL — одна целевая скорость распределяется между horizontal и Y по flight pitch.",
            "Возврат в LEGACY является штатным rollback и не изменяет Directional config.",
        ],
    },
    {
        name: "QuickControls / Q",
        desc: "Сегменты `CAM / Управление` в нижнем QuickControls и hotkey Q меняют этот же mode. Q циклически переключает Level → Camera 3D → Free orbit.",
        fieldHelp: false,
    },
];

export const HERO_MOTION_CAMERA_LEGACY_INFO: ConfigDescriptionItem[] = [
    {
        name: "deadzone",
        label: "Мёртвая зона Legacy",
        desc: "Нормализованный порог abs(viewForward.y) в диапазоне 0..1. Пока pitch камеры находится внутри порога, старый вертикальный канал не создаёт подъём или снижение.",
    },
    {
        name: "vertical_speed",
        label: "Вертикальная скорость Legacy",
        desc: "Максимальная собственная скорость по Y старого канала. Она умножается на сглаженный vertical_intent и не уменьшает горизонтальную Cruise/Boost speed.",
    },
    {
        name: "response_t",
        label: "Время реакции Legacy",
        desc: "Экспоненциальное время реакции старого vertical_intent и вертикальной скорости на pitch камеры. Меньше — быстрее и жёстче, больше — мягче и с большей задержкой.",
    },
    {
        name: "action priority",
        desc: "Legacy Camera 3D не запускает взлёт с земли. Ground, Space/Jump/Air Lift и Ctrl/Dive временно блокируют вертикальный канал, чтобы две системы не управляли Y одновременно.",
        fieldHelp: false,
    },
];

export const HERO_MOTION_CAMERA_DIRECTIONAL_INFO: ConfigDescriptionItem[] = [
    {
        name: "neutral_pitch",
        label: "Нейтральный угол взгляда",
        desc: "Pitch камеры в радианах, который означает ровный полёт. Он позволяет смотреть немного вниз на спину героя, не задавая снижение.",
    },
    {
        name: "pitch_deadzone",
        label: "Мёртвая зона pitch",
        desc: "Спокойная зона в радианах вокруг neutral_pitch. Микродвижения камеры внутри неё не меняют траекторию героя.",
    },
    {
        name: "flight_pitch",
        label: "Диапазон угла траектории",
        desc: "Минимальный и максимальный угол траектории в радианах. Orbit-pitch камеры преобразуется в этот независимый диапазон, поэтому безопасный обзор может давать почти вертикальный полёт.",
    },
    {
        name: "response_t",
        label: "Время реакции Directional",
        desc: "Время, за которое вертикальная часть единого XYZ target догоняет команду. Нейтраль удерживает level flight; поле и collision после этого всё ещё могут ограничить итоговое движение.",
    },
    {
        name: "pitch_curve",
        label: "Профиль чувствительности pitch",
        desc: "Preset функции плавности, которая преобразует нормализованное отклонение камеры за deadzone в flight pitch. Она меняет чувствительность, но не Cruise/Boost speed.",
    },
    {
        name: "pitch_curve4",
        label: "Кривая чувствительности pitch",
        desc: "Редактируемая cubic-bezier форма pitch_curve. Ручная правка переводит preset в custom; кривая применяется один раз ко всему нормализованному отклонению.",
    },
    {
        name: "action priority",
        desc: "Directional Camera 3D не запускает взлёт с земли. Ground, Space/Jump/Air Lift и Ctrl/Dive временно блокируют pitch-канал, чтобы действие героя сохраняло приоритет.",
        fieldHelp: false,
    },
];

type HeroMotionCameraControlDefaults = HeroMotionConfig["motion"]["control"];

function formatCameraDefault(value: number) {
    const rounded = Math.round(Number(value) * 1000) / 1000;
    return Number.isFinite(rounded) ? String(rounded) : "0";
}

export function createHeroMotionCameraDefaultInfo(defaults: HeroMotionCameraControlDefaults) {
    return {
        control: {
            name: "code defaults",
            label: "Дефолтные значения",
            desc: "Локальный ↺ группы Camera control возвращает только выбор режима и модели, не меняя настройки Legacy и Directional.",
            bullets: [
                `mode = ${defaults.mode}`,
                `camera_3d_model = ${defaults.camera_3d_model}`,
            ],
            fieldHelp: false,
        } as ConfigDescriptionItem,
        legacy: {
            name: "code defaults",
            label: "Дефолтные значения",
            desc: "Локальный ↺ Legacy Camera 3D возвращает только параметры старого вертикального канала.",
            bullets: [
                `deadzone = ${formatCameraDefault(defaults.vertical_deadzone)}`,
                `vertical_speed = ${formatCameraDefault(defaults.vertical_power)}`,
                `response_t = ${formatCameraDefault(defaults.vertical_t)} s`,
            ],
            fieldHelp: false,
        } as ConfigDescriptionItem,
        directional: {
            name: "code defaults",
            label: "Дефолтные значения",
            desc: "Локальный ↺ Directional Camera 3D возвращает только новый XYZ steering config и его curve.",
            bullets: [
                `neutral_pitch = ${formatCameraDefault(defaults.directional.neutral_pitch)} rad`,
                `pitch_deadzone = ${formatCameraDefault(defaults.directional.pitch_deadzone)} rad`,
                `flight_pitch = ${formatCameraDefault(defaults.directional.flight_pitch_range.min)}..${formatCameraDefault(defaults.directional.flight_pitch_range.max)} rad`,
                `response_t = ${formatCameraDefault(defaults.directional.response_t)} s`,
                `pitch_curve = ${defaults.directional.pitch_curve_preset}`,
            ],
            fieldHelp: false,
        } as ConfigDescriptionItem,
    };
}

export const HERO_MOTION_AIR_MOVEMENT_PHASES_INFO: ConfigDescriptionItem[] = [
    {
        name: "groups",
        desc: "Air movement phases собирает физические этапы движения: Takeoff & Jump, Air Lift, Dive, Glide и Landing (Assist + Prediction). Недоступные выбранному air_capability блоки остаются видимыми, но выключаются.",
    },
    {
        name: "ownership",
        desc: "Abilities (движение персонажа) владеет движением героя, а Model pose · Visual только накладывает Yaw/Bank/Pitch на модель. В JUMP_ONLY/GLIDE Space field даёт только контакт и границу; Capture support, Layer Hold, Surface Follow и flow drag применяются только в POWERED_FLIGHT.",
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
        desc: "Длительность стартовой/анимационной фазы и горизонтального speed_curve только для POWERED_FLIGHT при старте из покоя. По умолчанию явно синхронизирована с `Jump / jump_up_t`: ручная правка отключает связь, ↺ восстанавливает её, ↗ открывает источник. Физическую высоту и время прыжка Start не задаёт.",
    },
    {
        name: "speed_curve / jump_1_curve",
        desc: "В POWERED_FLIGHT speed_curve ведёт собственную горизонтальную скорость от покоя до Cruise/base_speed; если герой уже двигался, прыжок не сбрасывает его горизонтальный импульс. В JUMP_ONLY/GLIDE горизонтальный auto-start не запускается. Вертикальный подъём отдельно задаёт `Jump / jump_1_curve`.",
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

export const HERO_MOTION_AGILITY_MONITORS: MonitorListItem[] = [
    { key: "agility_k", label: "agility_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "agility_k", label: "agility graph", view: "graph", min: 0, max: 1 },
    { key: "agility_mul", label: "agility_mul", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "self_speed", label: "self", format: (v: number) => Number(v || 0).toFixed(3) },
];

export const HERO_MOTION_AGILITY_INFO: ConfigDescriptionItem[] = [
    {
        name: "Agility (Манёвренность от скорости)",
        desc: "Масштабирует время отклика ТОЛЬКО поворотной (поперечной курсу) составляющей: agility_k = curve(smoothstep(speed_range, speed)), время поворота = acc/dec_time × lerp(response_mul.min, response_mul.max, agility_k). Прямолинейный разгон и торможение остаются на базовых acc/dec_time.",
        bullets: [
            "медленная птица (speed ≤ speed_range.min) доворачивает временем × response_mul.min — вертлявая;",
            "быстрая (speed ≥ speed_range.max) доворачивает временем × response_mul.max — инертная, радиус разворота растёт;",
            "выключенный ⏻ возвращает единый отклик по всем направлениям.",
        ],
    },
    {
        name: "speed_range",
        desc: "Окно скорости, в котором манёвренность переходит от response_mul.min к response_mul.max. Настраивается под реальные cruise-скорости персонажа; непромасштабированный старый дефолт {0.18, 0.34} при крупном cruise мигрирует в base..max автоматически.",
    },
    {
        name: "response_mul",
        desc: "Множители времени отклика на краях окна: min — на малой скорости (<1 = резче базы), max — на большой (>1 = тяжелее базы).",
    },
    {
        name: "agility_curve",
        desc: "Функция плавности перехода между краями окна скорости; в мире она же заполняет сектор Agility у героя.",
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

export const HERO_MOTION_GLIDE_MONITORS: MonitorListItem[] = [
    { key: "self_speed", label: "speed", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "glide_w", label: "glide_w", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "glide_w", label: "glide graph", view: "graph", min: 0, max: 1 },
    { key: "vertical_speed", label: "vertical_v", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "glide_acc", label: "glide_acc", format: (v: number) => Number(v || 0).toFixed(3) },
];

export const HERO_MOTION_GLIDE_INFO: ConfigDescriptionItem[] = [
    {
        name: "support_k",
        label: "Сила планирования",
        desc: "Максимальная доля гравитации, которую планирование компенсирует на полной скорости. Планирование только замедляет падение и само не создаёт подъём.",
    },
    {
        name: "speed_range",
        label: "Диапазон скорости",
        desc: "Interval в единицах скорости мира: собственная XZ-скорость героя ниже min не даёт поддержки, между min и max плавно увеличивает glide_w, от max используется полная support_k. Carrier мира и камера в этот вес не входят.",
    },
    {
        name: "vertical_damping_t",
        label: "Демпфирование падения",
        desc: "Время мягкого гашения нисходящей вертикальной скорости при активном Glide. Меньше — быстрее выравнивает падение; память мировой высоты не используется.",
    },
    {
        name: "runtime",
        desc: "speed — собственная XZ-скорость героя, glide_w — вес планирования, vertical_v — текущая вертикальная скорость, glide_acc — применённое ускорение планирования.",
        fieldHelp: false,
    },
    {
        name: "debug colors",
        desc: "Glide legend показывает фактическое ускорение планирования, gravity и drag как отдельные силы.",
        legend: HERO_GLIDE_DEBUG_LEGEND,
        fieldHelp: false,
    },
];

export const HERO_MOTION_TERRAIN_APPROACH_MONITORS: MonitorListItem[] = [
    { key: "approach_input_source", label: "input_source" },
    { key: "approach_manual_dive", label: "manual_dive", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "approach_block_reason", label: "block_reason" },
    { key: "approach_forecast", label: "forecast", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "approach_eligible", label: "eligible", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "approach_active", label: "active", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "approach_k", label: "approach_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "approach_k", label: "approach graph", view: "graph", min: 0, max: 1 },
    { key: "approach_speed", label: "flight_speed", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "approach_radius", label: "turn_radius", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "approach_conflict_t", label: "conflict_t", format: (v: number) => Number.isFinite(v) ? Number(v).toFixed(3) : "inf" },
    { key: "approach_pull_t", label: "pull_start_t", format: (v: number) => Number.isFinite(v) ? Number(v).toFixed(3) : "inf" },
    { key: "approach_horizon_t", label: "horizon_t", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "approach_step_t", label: "sample_t", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "approach_turn_t", label: "turn_t", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "approach_lead_t", label: "lead_t", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "approach_required_curve", label: "required_curve", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "approach_free_clearance", label: "free_clearance", format: (v: number) => Number.isFinite(v) ? Number(v).toFixed(3) : "inf" },
    { key: "approach_planned_clearance", label: "planned_clearance", format: (v: number) => Number.isFinite(v) ? Number(v).toFixed(3) : "inf" },
    { key: "approach_angle", label: "angle", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "approach_target_angle", label: "target_angle", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "approach_unavoidable", label: "unavoidable", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "approach_energy_error", label: "speed_error", format: (v: number) => Number(v || 0).toExponential(2) },
];

export const HERO_MOTION_TERRAIN_APPROACH_INFO: ConfigDescriptionItem[] = [
    {
        name: "enable",
        label: "Помощь при ручном пике",
        desc: "Разрешает менять направление self-velocity только при ручном удержании Dive/Ctrl, уже начавшемся снижении, достаточной скорости и будущем конфликте. AutoMotion, естественное падение и Landing Assist этот guidance не включают.",
    },
    {
        name: "clearance_h",
        label: "Безопасная высота",
        desc: "Вертикальный зазор над WorldField, относительно которого ищется первое будущее пересечение. Финальная граница и контакт по-прежнему принадлежат Surface arcade response.",
    },
    {
        name: "curve_strength",
        label: "Сила искривления пути",
        desc: "Максимальное нормальное ускорение поворота траектории. Оно меняет направление, но сохраняет длину собственного speed-вектора; фактический радиус равен speed² / curve_strength.",
    },
    {
        name: "debug exercise",
        label: "Упражнение для проверки",
        desc: "Локальный D всегда строит Free path по текущему движению, даже когда guidance выключен или заблокирован. При ручном Dive зелёная candidate-линия показывает вывод вдоль поверхности; белые точки идут через 0.25 секунды, speed_error остаётся около нуля.",
        legend: HERO_TERRAIN_APPROACH_DEBUG_LEGEND,
    },
    {
        name: "runtime contract",
        label: "Прогноз и применение",
        desc: "forecast означает только расчёт и debug. eligible означает, что ручной Dive прошёл capability/landing/descent/speed guards. active означает фактический поворот скорости; block_reason объясняет, почему он не применяется.",
        fieldHelp: false,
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
        desc: "Fallback legacy-инерция. В Surface arcade response используется `Abilities / Cruise Speed / inertia_t`.",
    },
];

export const HERO_FIELD_MONITORS: MonitorListItem[] = [
    { key: "surface_available", label: "surface", format: (v: number) => Number(v || 0).toFixed(0) },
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

export const HERO_SPACE_FIELD_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Главный runtime-gate воздействия Space Field на героя. Off оставляет HeroMotion самостоятельным и не изменяет выбранный response или дочерние настройки.",
        bullets: [
            "Off отключает World Physics, Collider, Surface Arcade, surface guidance и carrier-вклад для героя; скорость, инерция, Jump, Air Lift, Dive и Boost не очищаются.",
            "Sampling и Field Debug остаются доступными: геометрию поля можно видеть, но applied response-векторы равны нулю.",
            "Camera Collision является отдельной camera-only системой и этим переключателем не управляется.",
        ],
    },
];

export const HERO_FIELD_INFO: ConfigDescriptionItem[] = [
    {
        name: "controller",
        desc: "Collider only оставляет только одностороннюю границу поверхности. Surface arcade добавляет захват, удержание слоя и follow. Near field legacy сохранён только для сравнения старых сохранений.",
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

export const HERO_FIELD_GRAVITY_INFO: ConfigDescriptionItem[] = [
    {
        name: "enable",
        desc: "Включает мировую вертикальную физику героя: гравитацию и пассивное gravity-derived демпфирование. Коллайдер выбранного response-режима продолжает работать отдельно.",
        bullets: [
            "при выключенной физике действует «космос»-скольжение: в воздухе без какой-либо команды собственная горизонтальная скорость и инерция не гасятся;",
            "любая нажатая команда (движение, торможение назад) и контакт с землёй гасят скорость обычными acc/dec_time даже в космосе;",
            "тормоза среды (drag, glide, инерционный распад) возвращаются вместе с включением физики.",
        ],
    },
    {
        name: "gravity",
        desc: "Ускорение вниз текущего поля. При выключенном header Enable в sampling/debug передаётся нулевой вектор, а Jump, Air Lift и Dive продолжают работать по собственным кривым.",
    },
];

export const HERO_FIELD_COLLIDER_INFO: ConfigDescriptionItem[] = [
    {
        name: "boundary_k / pass_through",
        desc: "Односторонняя граница поверхности. boundary_k=1 и pass_through=0 не дают герою пройти сквозь поверхность; этот блок работает и в Collider only, и в Surface arcade.",
    },
    {
        name: "soft_depth",
        desc: "Разрешённая мягкая глубина до коррекции позиции. Это параметр коллайдера, а не захвата потока.",
    },
    {
        name: "rest_speed",
        desc: "Порог относительной скорости, при котором контакт считается устойчивой опорой.",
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
        name: "enable",
        desc: "Главный runtime-gate захвата Surface arcade. При выключении остаётся только Collider без release-tail и скрытой поддержки.",
    },
    {
        name: "enter_speed / full_speed",
        desc: "`speed_w = smoothstep(enter_speed, full_speed, rel_speed)`. Считается не только input птицы, но и `MorphMesh / WorldField speed`.",
    },
    {
        name: "capture_t / release_t",
        desc: "Только в POWERED_FLIGHT `capture_w` сглаженно идёт к `field_w * speed_w`. В JUMP_ONLY/GLIDE capture_w сразу равен 0 без release-tail; больше release_t дольше несёт только полноценно летящего героя.",
    },
    {
        name: "support_k",
        desc: "Поддержка против падения внутри потока только в POWERED_FLIGHT. Гасит текущую отрицательную vertical velocity, но сама не создаёт подъём из нулевой скорости; JUMP_ONLY/GLIDE её не получают.",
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
        desc: "Только в POWERED_FLIGHT поток запоминает текущую высоту входа `ride_phi`. Air Lift/нырок могут сдвигать runtime-слой; Space/Ctrl в JUMP_ONLY/GLIDE его не двигают.",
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
        name: "enable",
        desc: "Включает follow формы, slope и flow damping после захвата. Collider находится в соседнем независимом блоке и этим переключателем не выключается.",
    },
    {
        name: "follow_k / follow_t",
        desc: "В POWERED_FLIGHT скорость по XZ превращается в вертикальное следование форме горы. В JUMP_ONLY/GLIDE эта часть выключена, а контакт/граница поверхности продолжают работать. `surface_v_y` показывает запрос формы.",
    },
    {
        name: "follow_acc_max",
        desc: "Лимит ускорения follow-части. Если `surface_v_y` просит вверх, но `follow_acc` упирается в лимит и птица врезается, увеличивай это значение или field_h.",
    },
    {
        name: "slope_k",
        desc: "Касательный разгон от гравитации вдоль склона. Применяется только при активном `flow_w` в POWERED_FLIGHT, чтобы Jump/Glide и остановившийся герой не сползали скрытой силой.",
    },
    {
        name: "flow_drag",
        desc: "Вязкость захваченного потока только для POWERED_FLIGHT. Слишком большой flow_drag будет останавливать летящую птицу; JUMP_ONLY/GLIDE его не получают.",
    },
];

export const HERO_MOTION_MOVE_LEGACY_INFO: ConfigDescriptionItem[] = [
    {
        name: "move_speed",
        desc: "Legacy-максимальная горизонтальная скорость управляющего вектора. В Surface arcade response используется `Abilities / Cruise Speed`.",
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
        desc: "Высота второго воздушного impulse. В JUMP_ONLY и GLIDE это один double jump до следующей устойчивой посадки; в POWERED_FLIGHT — fallback, когда Air Lift выключен.",
    },
    {
        name: "jump_up_t",
        desc: "Время ground jump по jump_1_curve и старого air impulse по jump_2_curve. Start/duration по умолчанию явно синхронизирован с этим числом, но физика прыжка всегда читает jump_up_t напрямую. Air lift использует своё air_lift_t.",
    },
    {
        name: "jump_window",
        desc: "Окно раннего повторного Space для POWERED_FLIGHT/Air Lift. JUMP_ONLY и GLIDE не теряют единственный double jump по таймеру: он доступен до устойчивой посадки.",
    },
    {
        name: "air_repeat",
        desc: "Минимальный интервал между повторными воздушными подъёмами в POWERED_FLIGHT. На JUMP_ONLY и GLIDE не влияет.",
    },
    {
        name: "jump_1_curve / jump_2_curve",
        desc: "jump_1_curve задаёт профиль ground jump, jump_2_curve — единственного double jump в JUMP_ONLY/GLIDE и fallback-impulse в POWERED_FLIGHT. Горизонтальная скорость прыжком не сбрасывается.",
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
        desc: "Продление подъёма только для POWERED_FLIGHT: первый Space запускает Jump, второй Space внутри окна включает управляемый Air Lift поверх текущего импульса.",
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
        desc: "Мягкое отпускание Air Lift. Дальнейшее снижение решают gravity, Glide и Space Field.",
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
        desc: "Дополнительное ускорение вниз во всех air capability. Ввод: Ctrl/down без обязательного Shift; Air Lift и Landing Assist от Dive не включаются.",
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
    { key: "land_brake_h", label: "height_max_now", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "anti_bounce_t", label: "anti_bounce_t", format: (v: number) => Number(v || 0).toFixed(2) },
];

export const HERO_MOTION_LANDING_ASSIST_INFO: ConfigDescriptionItem[] = [
    {
        name: "height_range",
        label: "Единое окно высоты посадки",
        desc: "Interval над поверхностью. Левая граница min — порог завершения и prediction посадки. Правая max — начало Ctrl/down Landing Assist и гашения X-pitch у поверхности. Это один canonical config без скрытых ограничителей; ссылки min↗ и max↗ в Animation редактируют эти же границы.",
    },
    {
        name: "down_acc",
        desc: "Дополнительное мягкое ускорение вниз у земли при Ctrl/down. Forward/cruise/boost скорость при этом сохраняется.",
    },
    {
        name: "mesh contact",
        label: "Контакт с мешем",
        desc: "height_range не двигает модель к мешу. Физический контакт принадлежит Arcade Flow при phi = 0; постоянный визуальный зазор конкретного персонажа должен настраиваться отдельным стабильным Actor contact anchor, а не порогом анимации.",
        fieldHelp: false,
    },
    {
        name: "land_assist / height_max_now",
        desc: "Debug: land_assist — Ctrl/down уже в посадочной зоне; height_max_now — фактическая правая граница canonical interval. Горизонтальное торможение здесь не применяется.",
    },
];

export const HERO_MOTION_AUTOMATIC_LANDING_INFO: ConfigDescriptionItem[] = [
    {
        name: "idle_speed / land_h",
        desc: "Пороги завершения полёта: допустимая горизонтальная скорость и левая граница Landing Assist / height_range. min↗ — ссылка на canonical interval, а не копия. Они не задают силу посадки и не меняют Jump.",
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
        desc: "Landing Assist — отдельная физическая помощь по Ctrl/down около земли. Landing Prediction только определяет состояние и синхронизирует анимацию.",
    },
];

export const HERO_MOTION_INTERACTION_INFO: ConfigDescriptionItem[] = [
    {
        name: "offset",
        desc: "Legacy-смещение точки surface/grass относительно героя. Пока Surface contact / auto выключен (текущий default), именно это поле двигает точку контакта травы; при auto поле отключается, а источником становится contact offset профиля с тем же дефолтом.",
        bullets: [
            "план миграции: после live-проверки травы default переключается на auto=true, и эта legacy-группа удаляется;",
            "дефолты legacy dpos и профильного contact offset выровнены (0, −0.02, 0.16), поэтому включение auto не сдвигает контакт.",
        ],
    },
    {
        name: "debug colors",
        desc: "D показывает фактическую итоговую точку контакта после выбора legacy offset или Bounds & Contact profile.",
        legend: HERO_INTERACTION_DEBUG_LEGEND,
    },
];

export const HERO_MOTION_WORLD_MODE_INFO: ConfigDescriptionItem[] = [
    {
        name: "world_mode",
        desc: "Legacy Travel Modes: WORLD_SCROLL двигает layout мира относительно Hero, HERO_MOVE двигает Hero local/render. Эти raw режимы остаются только для compatibility-сравнений и не являются основной командой placement.",
    },
    {
        name: "Debug Map tools",
        desc: "Основная команда ⌖ HERO включает общий Move Hero in World и не меняет world_mode. Raw HERO_MOVE/WORLD_SCROLL доступны только в collapsed Legacy Travel Modes; отдельной копии их состояния у карты нет.",
    },
    {
        name: "Reset position",
        desc: "Legacy reset сбрасывает накопленный travel-offset мира и возвращает Hero в config spawn. Конфигурация Space Field и автономная фаза среды не сбрасываются.",
    },
];

export const HERO_POSE_ROOT_INFO: ConfigDescriptionItem[] = [
    {
        name: "visual overlay",
        desc: "Procedural Pose накладывается поверх выбранного animation clip. Он меняет только визуальные yaw/pitch/bank модели; camera socket, физическую скорость, высоту и состояние полёта не задаёт.",
        fieldHelp: false,
    },
    {
        name: "axes",
        desc: "Yaw вокруг мировой Y разворачивает героя в горизонтальной плоскости XZ, Bank вокруг Z наклоняет крылья, Pitch вокруг X поднимает или опускает нос.",
        fieldHelp: false,
    },
];

export const HERO_POSE_SURFACE_GUARDS_MONITORS: MonitorListItem[] = [
    { key: "height", label: "surface_height", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "pose_k", label: "pose_k", format: (v: number) => Number(v || 0).toFixed(3) },
];

export const HERO_POSE_SURFACE_GUARDS_INFO: ConfigDescriptionItem[] = [
    {
        name: "land_h",
        label: "Порог завершения посадки",
        desc: "Левая граница canonical Landing Assist / height_range. Здесь показана та же настройка без копии; min↗ открывает interval владельца.",
    },
    {
        name: "align_h",
        label: "Высота полной позы",
        desc: "Каноническая высота из Capability, на которой защита модели у поверхности полностью отпускает процедурные Pitch и Bank. Здесь показана та же настройка без копии; ↗ открывает владельца.",
    },
    {
        name: "surface_height / pose_k",
        desc: "surface_height — текущая высота над World Field. pose_k = smoothstep(land_h, align_h, surface_height): у land_h Pitch/Bank погашены, у align_h доступны полностью; Yaw этим коэффициентом не блокируется.",
        fieldHelp: false,
    },
];

export const HERO_POSE_BANK_ACTIVATION_MONITORS: MonitorListItem[] = [
    { key: "height", label: "surface_height", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "y_speed", label: "pose_speed", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "yz_speed_k", label: "speed_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "yz_height_k", label: "height_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "yz_takeoff_k", label: "takeoff_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "yz_motion_k", label: "bank_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "yz_motion_k", label: "bank_k graph", view: "graph", min: 0, max: 1 },
    { key: "z_roll_raw", label: "z_roll_raw", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "z_roll_final", label: "z_roll_final", format: (v: number) => Number(v || 0).toFixed(3) },
];

export const HERO_POSE_BANK_ACTIVATION_INFO: ConfigDescriptionItem[] = [
    {
        name: "bank_k",
        desc: "Итоговый коэффициент Z-bank: curve(speed_k × height_k × takeoff_k), затем плавный вход/выход. Он не управляет Yaw или Pitch.",
        fieldHelp: false,
    },
    {
        name: "min_speed",
        desc: "Ниже этой горизонтальной pose_speed дополнительный Z-bank выключен, чтобы модель не качалась от микродвижений.",
    },
    {
        name: "full_speed",
        desc: "Скорость, на которой speed_k и дополнительный Z-bank достигают полной силы.",
    },
    {
        name: "min_height",
        desc: "Ниже этой высоты над World Field дополнительный Z-bank выключен.",
    },
    {
        name: "full_height",
        desc: "Высота, на которой height_k и дополнительный Z-bank достигают полной силы. Она не меняет Yaw и не управляет наклоном носа.",
    },
    {
        name: "takeoff_delay",
        desc: "Задержка после начала воздушной фазы: в это время Z-bank не вмешивается в Start/Takeoff clip, затем входит через in_t. Yaw может работать сразу.",
    },
    {
        name: "in_t",
        desc: "Время плавного включения bank_k после выполнения условий скорости, высоты и takeoff_delay.",
    },
    {
        name: "out_t",
        desc: "Время плавного выключения bank_k. Увеличивай его, если на посадке или остановке виден резкий сброс крена.",
    },
    {
        name: "z_roll_raw / z_roll_final",
        desc: "Debug: raw — запрос крена до bank_k, final — итоговый Z-bank после коэффициента активации.",
        fieldHelp: false,
    },
];

export const HERO_POSE_HEADING_BANK_MONITORS: MonitorListItem[] = [
    { key: "heading_mode", label: "heading_mode" },
    { key: "yaw_k", label: "yaw_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "pose_k", label: "pose_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "y_src", label: "heading_src" },
    { key: "pose_velocity_src", label: "pose_src" },
    { key: "pose_yaw_lock", label: "pose_lock", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "y_speed", label: "pose_speed", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "y_angle", label: "yaw_error", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "z_turn_angle_now", label: "bank_error", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "y_turn_speed", label: "yaw_rate_now", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "z_turn_now", label: "turn_bank", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "z_roll_hold_now", label: "z_hold_now", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "z_roll_hold_raw_x", label: "z_hold_raw", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "z_roll_hold_x", label: "z_hold_sign", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "z_roll_hold_k", label: "z_hold_on", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "z_roll_now", label: "bank_now", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "z_roll_now", label: "bank graph", view: "graph", min: -0.6, max: 0.6 },
];

export const HERO_POSE_HEADING_MODE_CONTROL = {
    label: "heading_mode",
    quickLabel: "Motion Sync",
    title: "Синхронизировать Yaw с фактическим сглаженным движением; Z-bank продолжает быстро читать направление управления.",
    options: {
        Intent: "INTENT",
        "Motion Sync": "MOTION_SYNC",
    },
} as const;

export const HERO_POSE_HEADING_BANK_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Включает визуальный Heading & Bank: Yaw разворачивает модель к desired/effective velocity, Z-bank наклоняет крылья на повороте. Это не камера и не физика скорости.",
    },
    {
        name: "heading_mode",
        desc: "INTENT сохраняет прежний быстрый Yaw по направлению управления. MOTION_SYNC ведёт Yaw по собственной сглаженной скорости персонажа, а Z-bank отдельно продолжает читать быстрый turn intent. Режим меняет только визуальную позу, не физику и не камеру.",
    },
    {
        name: "pose_k",
        desc: "Общий множитель X/Z позы во всех air capability. У `land_h` он 0, к `align_h` становится 1, чтобы Pitch/Bank не конфликтовали с normal-align у поверхности; Yaw остаётся свободным.",
    },
    {
        name: "yaw_k",
        desc: "Отдельный gate для Y-разворота. Сейчас держится 1 для Bird takeoff, чтобы модель могла поворачиваться по camera/input даже до набора физической скорости.",
    },
    {
        name: "pose_src / pose_lock",
        desc: "Быстрый turn-intent: desired — input/camera ещё до набора скорости, self — собственная скорость, effective — self + carrier/flow, locked — удержание последнего направления при brake/near-ground. В INTENT он ведёт Yaw и Bank; в MOTION_SYNC — только Bank, пока Yaw следует сглаженному собственному движению.",
    },
    {
        name: "y_speed",
        label: "Угловая скорость Yaw",
        desc: "Interval угловой скорости Yaw в радианах в секунду. min используется при небольшой ошибке направления, max — при полной; это не линейная скорость героя. Live pose_speed отдельно показывает линейную скорость источника позы.",
    },
    {
        name: "y_angle",
        label: "Ошибка направления Yaw",
        desc: "Interval угла между текущим heading модели и целевым velocity-направлением. Ниже min применяется y_speed.min, на max достигается y_speed.max.",
    },
    {
        name: "y_curve / y_curve4",
        desc: "Форма реакции Y-разворота внутри y_angle: X — нормированный угол, Y — доля скорости между y_speed.min и y_speed.max.",
    },
    {
        name: "z_turn_angle",
        desc: "Interval ошибки Yaw, по которому рассчитывается сила Z-bank: от отсутствия дополнительного крена до полного z_turn_roll.",
    },
    {
        name: "z_turn_roll",
        desc: "Максимальный визуальный Z-bank крыльями при повороте. Итог дополнительно умножается на pose_k и bank_k, поэтому может быть погашен у поверхности.",
    },
    {
        name: "z_turn_t",
        desc: "Время реакции live Z-bank на изменение направления; z_turn_curve задаёт форму набора крена внутри z_turn_angle.",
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
        desc: "Включает только визуальную позу торможения. При `Shift+назад` физическую скорость гасит Cruise / dec_time, а этот слой удерживает старый yaw, чтобы модель не разворачивалась на 180 градусов.",
    },
    {
        name: "angle",
        desc: "Угол между текущим yaw птицы и новым desired/velocity направлением, после которого включается визуальное удержание. Ниже угла модель поворачивается обычным Heading & Bank слоем.",
    },
    {
        name: "release_speed",
        desc: "Self-speed, ниже которого визуальная поза отпускает yaw. Параметр не ускоряет остановку; её длительность меняется в Cruise / dec_time.",
    },
    {
        name: "hold_k",
        desc: "Сила удержания старого визуального направления только в POWERED_FLIGHT. Блок не переписывает скорость и не заменяет brake: backward ограничен торможением без полёта назад; в JUMP_ONLY и GLIDE весь Reverse brake выключен и движение назад разрешено.",
    },
];

export const HERO_POSE_VERTICAL_PITCH_MONITORS: MonitorListItem[] = [
    { key: "height", label: "surface_height", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "pose_k", label: "pose_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "vertical_speed", label: "vertical_speed", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "x_k", label: "pitch_k", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "x_target", label: "pitch_target", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "x_now", label: "pitch_now", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "x_now", label: "pitch graph", view: "graph", min: -1.2, max: 1.2 },
    { key: "x_ground_k", label: "pitch_ground_k", format: (v: number) => Number(v || 0).toFixed(3) },
];

export const HERO_POSE_VERTICAL_PITCH_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Включает процедурный X-pitch от фактической вертикальной скорости: нос вверх при подъёме и нос вниз при снижении. Это pose overlay поверх текущего clip, не выбор анимации.",
    },
    {
        name: "pose_k",
        desc: "Множитель X/Z позы во всех air capability. У `land_h` он 0, к `align_h` становится 1, поэтому X-Pitch не ломает старт у поверхности даже в JUMP_ONLY.",
    },
    {
        name: "x_up",
        desc: "Максимальный Pitch вокруг X при положительной вертикальной скорости — насколько модель задирает нос во время подъёма. Знак зависит от ориентации модели.",
    },
    {
        name: "x_down",
        desc: "Максимальный Pitch вокруг X при снижении — насколько модель опускает нос. Возле поверхности дополнительно ограничивается правой границей Landing height_range.",
    },
    {
        name: "x_speed",
        label: "Диапазон вертикальной скорости",
        desc: "Interval модуля вертикальной скорости для Pitch. Ниже min наклон почти не включается, на max достигает x_up/x_down; live pitch_k показывает итог после x_curve.",
    },
    {
        name: "x_curve / x_curve4",
        desc: "Форма реакции X-pitch: вертикальная скорость превращается в силу наклона между 0 и x_up/x_down. Используй, если подъём/снижение должно выглядеть мягче без смены физики.",
    },
    {
        name: "x_in",
        desc: "Время входа в усиливающийся Pitch при сохранении направления вертикального движения.",
    },
    {
        name: "x_out",
        desc: "Время мягкого выхода из Pitch или смены его знака между подъёмом и снижением.",
    },
    {
        name: "height_max",
        label: "Защита носа у поверхности",
        desc: "Правая граница canonical Landing Assist / height_range. При снижении Pitch носом вниз гасится между min и max этого interval. max↗ открывает единственного владельца; отдельной копии x_ground_h больше нет.",
    },
    {
        name: "vertical_speed / pitch_target / pitch_now",
        desc: "Debug: фактическая вертикальная скорость, целевой процедурный X-Pitch и сглаженный видимый Pitch модели.",
        fieldHelp: false,
    },
];

// Фасад `Hero / Simple Physics`: десять игровых ползунков над существующими
// ключами confHero. Нового решателя и второго config нет: каждый ползунок —
// ссылка на канонический input (↗ ведёт к нему), а вторичные ключи
// пересчитываются по формулам HeroSimplePhysicsGui.ts от code defaults.
export const HERO_SIMPLE_PHYSICS_INFO: ConfigDescriptionItem[] = [
    {
        name: "facade",
        desc: "Короткий игровой срез физики героя. Ползунки пишут прямо в те же поля confHero, что и подробные папки Abilities / Space Field; отдельного решателя и второго сохранения нет, Project Save хранит только канонические ключи активного персонажа.",
        bullets: [
            "Главный ключ ползунка редактируется в обеих папках: изменение здесь сразу видно в Advanced и наоборот; ↗ на строке ведёт к каноническому полю.",
            "Вторичные ключи (base_speed, dec_time, jump_up_t, field.drag_k, inertia_t, hold_t, pass_through_k, soft_depth) пересчитываются детерминированно от code defaults при каждом движении ползунка и перезаписывают ручную настройку Advanced.",
            "Каждое изменение применяется немедленно (heroMotion.refresh) и сохраняется в confHero активного персонажа; ↺ возвращает только поля фасада к code defaults.",
            "slope, drag и magnet действуют только в POWERED_FLIGHT при захваченном потоке (ARCADE_FLOW · Capture); в JUMP_ONLY/GLIDE они сохраняются, но не влияют на движение.",
        ],
        fieldHelp: false,
    },
    {
        name: "speed",
        label: "Скорость",
        desc: "Крейсерская max_speed героя (Abilities / Cruise Speed). base_speed следует за ней с фиксированным коэффициентом code defaults (≈0.53·max), поэтому один ползунок масштабирует весь диапазон собственной скорости.",
        fieldHelp: true,
    },
    {
        name: "accel",
        label: "Разгон",
        desc: "Время acc_time набора cruise-скорости в секундах: меньше — резче. dec_time (торможение) следует с коэффициентом code defaults (≈1.5·acc_time).",
        fieldHelp: true,
    },
    {
        name: "jump",
        label: "Прыжок",
        desc: "Высота первого прыжка jump_1_h. Время подъёма jump_up_t пересчитывается как t₀·√(h/h₀) от code defaults, чтобы высокий прыжок длился дольше, а не становился резче; Forward Takeoff / duration синхронизируется штатной связью.",
        fieldHelp: true,
    },
    {
        name: "double_jump",
        label: "Двойной прыжок",
        desc: "Высота второго воздушного импульса jump_2_h. В JUMP_ONLY/GLIDE это единственный double jump до посадки, в POWERED_FLIGHT — fallback при выключенном Air Lift.",
        fieldHelp: true,
    },
    {
        name: "boost",
        label: "Множитель boost",
        desc: "Пиковый множитель cruise-скорости speed_mul при double-tap вперёд (Abilities / Boost). 1 означает отсутствие ускорения.",
        fieldHelp: true,
    },
    {
        name: "boost_t",
        label: "Длительность boost",
        desc: "Длительность active_t всего boost-импульса в секундах: вход к пику и спад обратно к cruise укладываются в это время.",
        fieldHelp: true,
    },
    {
        name: "gravity",
        label: "Гравитация",
        desc: "Ускорение вниз field.gravity (Space Field / World Physics). При выключенном World Physics в сцену уходит ноль, а Jump/Dive продолжают работать по своим кривым.",
        fieldHelp: true,
    },
    {
        name: "drag",
        label: "Сопротивление",
        desc: "Вязкость среды при mass = 1. Главный ключ — surface.flow_drag_k (поток Surface arcade); следом field.drag_k = 1.6·drag для legacy Near response и inertia_t = 0.864/(1+4·drag): больше drag — быстрее гаснет внешняя инерция. Ползунок также фиксирует body.mass = 1.",
        bullets: [
            "0 — поток не тормозит, инерция живёт ≈0.86 с.",
            "0.05 (default) — flow_drag 0.05, inertia_t 0.72.",
            "1 — вязкий поток, инерция гаснет за ≈0.17 с.",
        ],
        fieldHelp: true,
    },
    {
        name: "slope",
        label: "Уклон",
        desc: "Касательный разгон от гравитации вдоль склона surface.slope_k. Действует только при захваченном потоке в POWERED_FLIGHT; пока уклон уходит в затухающую инерцию (задача B3), поэтому под горку разгон не накапливается.",
        fieldHelp: true,
    },
    {
        name: "magnet",
        label: "Магнит поверхности",
        desc: "Сила удержания слоя layer.hold_k. hold_t = t₀·√(k₀/magnet): сильный магнит возвращает быстрее. Ниже default (0.42) граница смягчается: pass_through_k = 0.3·(1−magnet/0.42), soft_depth = 0.15·(1−magnet/0.42); при magnet ≥ 0.42 оба равны нулю, как в code defaults.",
        bullets: [
            "Работает только в POWERED_FLIGHT при захваченном потоке (Capture · Layer hold); двусторонний магнит — отдельная задача B4.",
            "pass_through_k ограничен 0.3, чтобы контакт и прыжок у поверхности сохранялись.",
        ],
        fieldHelp: true,
    },
    {
        name: "mass",
        label: "Масса",
        desc: "Legacy body.mass из Space Field / Body response legacy. Фасад рассчитан на 1: ползунок drag записывает 1, а Surface arcade response массу не читает вовсе. Значение показано, чтобы скрытая масса ≠ 1 не искажала Near response незаметно; ↗ ведёт к каноническому полю.",
        fieldHelp: true,
    },
];
