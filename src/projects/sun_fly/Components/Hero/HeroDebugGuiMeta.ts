import type { DebugLegendItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { HERO_DEBUG_COLORS } from "./HeroDebugColors";

const line = (
    id: string,
    label: string,
    description: string,
    color: string | (() => string),
): DebugLegendItem => ({ id, label, description, color, shape: "line" });

const point = (
    id: string,
    label: string,
    description: string,
    color: string | (() => string),
): DebugLegendItem => ({ id, label, description, color, shape: "point" });

export const HERO_ROOT_DEBUG_LEGEND: DebugLegendItem[] = [
    point("root_anchor", "Hero anchor", "Корневая world-точка героя.", HERO_DEBUG_COLORS.rootAnchor),
];

export const HERO_CAPABILITY_DEBUG_LEGEND: DebugLegendItem[] = [
    point("surface_anchor", "Surface anchor", "Сохранённый surface helper героя.", HERO_DEBUG_COLORS.surfaceAnchor),
    point("surface", "Surface", "Точка sampled surface под героем.", HERO_DEBUG_COLORS.surfaceTarget),
    line("align_height", "Align height", "Высота surface-align над sampled surface.", HERO_DEBUG_COLORS.alignHeight),
    line("hero_height", "Hero height", "Положение героя относительно surface.", HERO_DEBUG_COLORS.heroHeight),
    line("surface_normal", "Normal", "Нормаль sampled surface.", HERO_DEBUG_COLORS.surfaceNormal),
];

export const HERO_START_DEBUG_LEGEND: DebugLegendItem[] = [
    line("start", "Start", "Вектор start/takeoff движения.", HERO_DEBUG_COLORS.motionStart),
    point("start_height", "Start height", "Целевая высота start/landing над surface.", HERO_DEBUG_COLORS.startHeight),
];

export const HERO_CRUISE_DEBUG_LEGEND: DebugLegendItem[] = [
    line("input_target", "Target", "Целевой input-вектор движения; в Directional Camera 3D показывает полный XYZ target до поля.", HERO_DEBUG_COLORS.motionInputTarget),
    line("camera_view", "Camera view", "Полное направление взгляда Hero Camera до преобразования pitch.", HERO_DEBUG_COLORS.motionCameraView),
    line("camera_steering", "3D steering", "Направление полёта после neutral pitch, deadzone и pitch curve.", HERO_DEBUG_COLORS.motionCameraSteering),
    line("flow", "Flow", "Скорость carrier/flow.", HERO_DEBUG_COLORS.motionFlow),
    line("input", "Input", "Сглаженный input героя.", HERO_DEBUG_COLORS.motionInput),
    line("inertia", "Inertia", "Сохранённая инерция движения.", HERO_DEBUG_COLORS.motionInertia),
    line("applied", "Applied", "Применённая собственная скорость.", HERO_DEBUG_COLORS.motionApplied),
    line("effective", "Effective", "Эффективная скорость после carrier.", HERO_DEBUG_COLORS.motionEffective),
    line("heading_forward", "Heading", "Собственное направление движения героя для Free orbit.", HERO_DEBUG_COLORS.motionHeadingForward),
    line("heading_right", "Heading right", "Правая ось управления Free orbit.", HERO_DEBUG_COLORS.motionHeadingRight),
    line("environment", "Environment", "Внешняя скорость среды.", HERO_DEBUG_COLORS.motionEnvironment),
    line("total", "Total", "Итоговый вектор движения.", HERO_DEBUG_COLORS.motionTotal),
    { id: "agility_sector", label: "Agility", description: "Сектор манёвренности: заполнение — позиция на agility curve, маркер — текущая скорость, тики — speed_range.", color: HERO_DEBUG_COLORS.motionAgility, shape: "area" },
    { id: "turn_arc", label: "Turn arc", description: "Знаковая дуга доворота (окно ±90° вокруг носа): белая игла — desired-направление, цветной тик — направление камеры, заполнение растёт от носа в сторону поворота.", color: HERO_DEBUG_COLORS.motionTurnArc, shape: "area" },
    { id: "turn_rate_gauge", label: "Turn rate", description: "Линейка скорости смены курса applied-скорости; полная ≈ 180°/с. Показывает плавность разворота.", color: HERO_DEBUG_COLORS.motionTurnRate, shape: "area" },
    { id: "accel_gauge", label: "Accel", description: "Линейка продольного ускорения: маркер выше нулевой метки — разгон, ниже — сброс; полная ≈ max_speed за секунду.", color: HERO_DEBUG_COLORS.motionAccel, shape: "area" },
    { id: "state_age_gauge", label: "State age", description: "Возраст текущего locomotion-режима (idle/start/cruise/brake/landing); заполняется за 2 с стабильного режима, сбрасывается при смене.", color: HERO_DEBUG_COLORS.motionStateAge, shape: "area" },
];

export const HERO_GLIDE_DEBUG_LEGEND: DebugLegendItem[] = [
    line("glide", "Glide", "Компенсация падения в режиме планирования.", HERO_DEBUG_COLORS.motionGlide),
    line("gravity", "Gravity", "Гравитация героя.", HERO_DEBUG_COLORS.motionGravity),
    line("drag", "Drag", "Вертикальное сопротивление.", HERO_DEBUG_COLORS.motionDrag),
];

export const HERO_TERRAIN_APPROACH_DEBUG_LEGEND: DebugLegendItem[] = [
    line("free_path", "Free path", "Прогноз без автопланирования: куда приведут текущая скорость, гравитация и Dive.", HERO_DEBUG_COLORS.terrainApproachFree),
    line("planned_path", "Planned path", "Траектория после поворота собственного вектора скорости без изменения его длины.", HERO_DEBUG_COLORS.terrainApproachPlanned),
    line("surface", "Surface", "Фактический профиль поверхности вдоль прогноза.", HERO_DEBUG_COLORS.terrainApproachSurface),
    line("clearance", "Clearance", "Безопасная линия над поверхностью, относительно которой ищется конфликт.", HERO_DEBUG_COLORS.terrainApproachClearance),
    point("conflict", "Conflict", "Первое пересечение свободной траектории с clearance-линией.", HERO_DEBUG_COLORS.terrainApproachConflict),
    point("pull_start", "Pull start", "Расчётная точка начала автоматического вывода из пике.", HERO_DEBUG_COLORS.terrainApproachPullStart),
    line("radius", "Turn radius", "Реальный радиус поворота скорости: speed² / curve_strength.", HERO_DEBUG_COLORS.terrainApproachRadius),
    point("timing", "Time marks", "Точки прогноза с шагом 0.25 секунды; четыре точки соответствуют одной секунде.", HERO_DEBUG_COLORS.terrainApproachTiming),
];

export const HERO_JUMP_DEBUG_LEGEND: DebugLegendItem[] = [
    line("jump", "Jump", "Фактический jump impulse.", HERO_DEBUG_COLORS.motionJump),
    line("jump_camera", "Jump signal", "Вертикальный jump-сигнал для внешних потребителей.", HERO_DEBUG_COLORS.motionJumpCamera),
];

export const HERO_DIVE_DEBUG_LEGEND: DebugLegendItem[] = [
    line("dive", "Dive", "Ускорение управляемого падения.", HERO_DEBUG_COLORS.motionDive),
];

const area = (
    id: string,
    label: string,
    description: string,
    color: string | (() => string),
): DebugLegendItem => ({ id, label, description, color, shape: "area" });

export const HERO_BOOST_DEBUG_LEGEND: DebugLegendItem[] = [
    area("boost_gauge", "Boost", "Шкала готовности boost; при активном boost — прогресс boost_curve.", HERO_DEBUG_COLORS.motionBoost),
];

export const HERO_LANDING_DEBUG_LEGEND: DebugLegendItem[] = [
    area("landing_gauge", "Landing", "Линейка высоты посадки: маркер — текущая высота, тики — height_range.", HERO_DEBUG_COLORS.motionLanding),
];

export const HERO_POSE_DEBUG_LEGEND: DebugLegendItem[] = [
    area("pose_speed_sector", "Pose speed", "Сектор порога скорости Bank activation: заполнение — eased speed_k, маркер — текущая скорость, тики — min/full_speed.", HERO_DEBUG_COLORS.motionPoseGauge),
    area("pose_pitch_arc", "Pitch arc", "Знаковая дуга тангажа в вертикальной плоскости по курсу: вверх — подъём носа, игла — текущий pitch, цветной маркер — target, окно — лимиты x_up/x_down.", HERO_DEBUG_COLORS.motionPitchArc),
    area("pose_bank_arc", "Bank arc", "Знаковая дуга крена во фронтальной плоскости поперёк курса: игла — текущий Z-roll, окно — лимит z_turn_roll.", HERO_DEBUG_COLORS.motionBankArc),
    line("actor_axis_forward", "Actor fwd", "Ось forward актора из базиса yaw/pitch/bank визуальной позы.", HERO_DEBUG_COLORS.axisZ),
    line("actor_axis_right", "Actor right", "Ось right актора из того же базиса.", HERO_DEBUG_COLORS.axisX),
    line("actor_axis_up", "Actor up", "Ось up актора из того же базиса.", HERO_DEBUG_COLORS.axisY),
];

export const HERO_GAUGES_DEBUG_LEGEND: DebugLegendItem[] = [
    area("phase_gauges", "Phase gauges", "Стек шкал фаз справа от героя: заполнение — прогресс фазы по её функции плавности.", HERO_DEBUG_COLORS.motionTotal),
];

export const HERO_MOTION_DEBUG_LEGEND: DebugLegendItem[] = [
    ...HERO_START_DEBUG_LEGEND,
    ...HERO_CRUISE_DEBUG_LEGEND,
    ...HERO_GLIDE_DEBUG_LEGEND,
    ...HERO_JUMP_DEBUG_LEGEND,
    ...HERO_DIVE_DEBUG_LEGEND,
    ...HERO_BOOST_DEBUG_LEGEND,
    ...HERO_LANDING_DEBUG_LEGEND,
    ...HERO_POSE_DEBUG_LEGEND,
    ...HERO_GAUGES_DEBUG_LEGEND,
];

export const HERO_INTERACTION_DEBUG_LEGEND: DebugLegendItem[] = [
    point("interaction", "Contact", "Точка взаимодействия героя с surface/grass.", HERO_DEBUG_COLORS.interaction),
];

export const HERO_ACTOR_BOUNDS_DEBUG_LEGEND: DebugLegendItem[] = [
    { id: "actor_bounds", label: "Bounds", description: "Box и sphere измеренных bounds модели.", color: HERO_DEBUG_COLORS.actorBounds, shape: "volume" },
];

export const HERO_ACTOR_CONTACT_DEBUG_LEGEND: DebugLegendItem[] = [
    { id: "contact", label: "Contact", description: "Контактная сфера Bounds & Contact.", color: HERO_DEBUG_COLORS.actorPressureMid, shape: "volume" },
    { id: "pressure_low", label: "Low", description: "Низкое давление actor contact.", color: HERO_DEBUG_COLORS.actorPressureLow, shape: "volume" },
    { id: "pressure_mid", label: "Mid", description: "Среднее давление actor contact.", color: HERO_DEBUG_COLORS.actorPressureMid, shape: "volume" },
    { id: "pressure_high", label: "High", description: "Высокое давление actor contact.", color: HERO_DEBUG_COLORS.actorPressureHigh, shape: "volume" },
];

export const HERO_ACTOR_DEBUG_LEGEND: DebugLegendItem[] = [
    ...HERO_ACTOR_BOUNDS_DEBUG_LEGEND,
    ...HERO_ACTOR_CONTACT_DEBUG_LEGEND,
];

export const HERO_MODEL_DEBUG_LEGEND: DebugLegendItem[] = [
    line("mount_line", "Mount link", "Линия от model zero к mount point.", HERO_DEBUG_COLORS.modelMountLine),
    point("zero", "Zero", "Нулевая точка model root.", HERO_DEBUG_COLORS.modelZeroPoint),
    point("mount", "Mount", "Точка model mount.", HERO_DEBUG_COLORS.modelMountPoint),
    line("axis_x", "X", "Локальная ось X debug axes.", HERO_DEBUG_COLORS.axisX),
    line("axis_y", "Y", "Локальная ось Y debug axes.", HERO_DEBUG_COLORS.axisY),
    line("axis_z", "Z", "Локальная ось Z debug axes.", HERO_DEBUG_COLORS.axisZ),
];

export const HERO_AUTO_MOTION_DEBUG_LEGEND: DebugLegendItem[] = [
    line("auto", "Auto", "Команда Auto Motion в world-space.", HERO_DEBUG_COLORS.autoInput),
    line("manual", "Manual", "Ручная команда управления.", HERO_DEBUG_COLORS.manualInput),
    line("final", "Final", "Итоговая команда после смешивания.", HERO_DEBUG_COLORS.finalInput),
];

export function createHeroLightDebugLegend(getColor: (index: number) => string): DebugLegendItem[] {
    return [0, 1, 2, 3].map((index) => point(
        `light_${index + 1}`,
        `Light ${index + 1}`,
        `PointLightHelper источника ${index + 1}.`,
        () => getColor(index),
    ));
}
