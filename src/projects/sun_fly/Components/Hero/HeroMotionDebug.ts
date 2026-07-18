import { Vector3 } from "three";

import { HeroMotionDebugVector } from "./HeroMotionTypes";
import { HERO_DEBUG_COLORS } from "./HeroDebugColors";

export type HeroMotionDebugVectors = ReturnType<typeof createHeroMotionDebugVectors>;

export function createHeroMotionDebugVectors() {
    return {
        inputTarget: new Vector3(),
        cameraView: new Vector3(),
        cameraSteering: new Vector3(),
        flow: new Vector3(),
        input: new Vector3(),
        inertia: new Vector3(),
        applied: new Vector3(),
        effective: new Vector3(),
        headingForward: new Vector3(),
        headingRight: new Vector3(),
        start: new Vector3(),
        jump: new Vector3(),
        jumpCamera: new Vector3(),
        glide: new Vector3(),
        gravity: new Vector3(),
        slope: new Vector3(),
        fieldFlow: new Vector3(),
        fieldNormal: new Vector3(),
        dive: new Vector3(),
        drag: new Vector3(),
        penetration: new Vector3(),
        hold: new Vector3(),
        boundary: new Vector3(),
        stick: new Vector3(),
        contactN: new Vector3(),
        contactT: new Vector3(),
        env: new Vector3(),
        total: new Vector3(),
    };
}

export function createHeroMotionDebugVectorList(vectors: HeroMotionDebugVectors): HeroMotionDebugVector[] {
    return [
        { key: "input_target", vector: vectors.inputTarget, color: HERO_DEBUG_COLORS.motionInputTarget, radius: 0.0014, group: "cruise" },
        { key: "camera_view", vector: vectors.cameraView, color: HERO_DEBUG_COLORS.motionCameraView, radius: 0.0014, group: "cruise" },
        { key: "camera_steering", vector: vectors.cameraSteering, color: HERO_DEBUG_COLORS.motionCameraSteering, radius: 0.0017, group: "cruise" },
        { key: "flow", vector: vectors.flow, color: HERO_DEBUG_COLORS.motionFlow, radius: 0.0016, group: "cruise" },
        { key: "input", vector: vectors.input, color: HERO_DEBUG_COLORS.motionInput, radius: 0.0018, group: "cruise" },
        { key: "inertia", vector: vectors.inertia, color: HERO_DEBUG_COLORS.motionInertia, radius: 0.0018, group: "cruise" },
        { key: "applied", vector: vectors.applied, color: HERO_DEBUG_COLORS.motionApplied, radius: 0.0017, group: "cruise" },
        { key: "effective", vector: vectors.effective, color: HERO_DEBUG_COLORS.motionEffective, radius: 0.0020, group: "cruise" },
        { key: "heading_forward", vector: vectors.headingForward, color: HERO_DEBUG_COLORS.motionHeadingForward, radius: 0.0018, group: "cruise" },
        { key: "heading_right", vector: vectors.headingRight, color: HERO_DEBUG_COLORS.motionHeadingRight, radius: 0.0018, group: "cruise" },
        { key: "start", vector: vectors.start, color: HERO_DEBUG_COLORS.motionStart, radius: 0.0020, group: "start" },
        { key: "jump", vector: vectors.jump, color: HERO_DEBUG_COLORS.motionJump, radius: 0.0019, group: "jump" },
        { key: "jump_camera", vector: vectors.jumpCamera, color: HERO_DEBUG_COLORS.motionJumpCamera, radius: 0.0018, group: "jump" },
        { key: "glide", vector: vectors.glide, color: HERO_DEBUG_COLORS.motionGlide, radius: 0.0020, group: "glide" },
        { key: "gravity", vector: vectors.gravity, color: HERO_DEBUG_COLORS.motionGravity, radius: 0.0019, group: "glide" },
        { key: "dive", vector: vectors.dive, color: HERO_DEBUG_COLORS.motionDive, radius: 0.0018, group: "dive" },
        { key: "drag", vector: vectors.drag, color: HERO_DEBUG_COLORS.motionDrag, radius: 0.0016, group: "glide" },
        { key: "env", vector: vectors.env, color: HERO_DEBUG_COLORS.motionEnvironment, radius: 0.0016, group: "cruise" },
        { key: "total", vector: vectors.total, color: HERO_DEBUG_COLORS.motionTotal, radius: 0.0022, group: "cruise" },
    ];
}

// Прогресс заполнения debug-стрелок по key вектора: показывает фазу силы по её функции плавности.
export type HeroMotionDebugVectorProgress = {
    start: number;
    jump: number;
    jump_camera: number;
    glide: number;
    dive: number;
};

export function createHeroMotionDebugVectorProgress(): HeroMotionDebugVectorProgress {
    return {
        start: 1,
        jump: 1,
        jump_camera: 1,
        glide: 1,
        dive: 1,
    };
}

// Скаляры для стека фазовых шкал и сектора порога скорости; заполняются только при debug.motion.
export type HeroMotionDebugPhaseGaugeState = {
    start_k: number;
    jump_k: number;
    air_lift_k: number;
    dive_k: number;
    dive_active: boolean;
    glide_w: number;
    boost_fill: number;
    boost_active: boolean;
    land_assist_active: boolean;
    land_fill: number;
    land_marker: number;
    land_ticks: [number, number];
    pose_speed_k: number;
    pose_speed_marker: number;
    pose_ticks: [number, number];
    pose_yaw: number;
    pose_pitch: number;
    pose_pitch_target: number;
    pose_bank: number;
    agility_k: number;
    agility_marker: number;
    agility_ticks: [number, number];
    /** Дуга доворота: signed-ошибка курса desired vs heading, 0.5 = нос, окно ±90°. */
    turn_valid: boolean;
    turn_target_t: number;
    turn_error_k: number;
    /** Та же ошибка курса в радианах со знаком (для угловой дуги). */
    turn_error_rad: number;
    /** Сглаженная угловая скорость смены направления applied-скорости; 1 ≈ 180°/с. */
    turn_rate_k: number;
    /** Сглаженное продольное ускорение; 1 ≈ набор max_speed за секунду, маркер со знаком. */
    accel_k: number;
    accel_marker: number;
    /** Возраст текущего locomotion-режима, нормированный к 2 секундам. */
    state_age_t: number;
};

export function createHeroMotionDebugPhaseGaugeState(): HeroMotionDebugPhaseGaugeState {
    return {
        start_k: 0,
        jump_k: 0,
        air_lift_k: 0,
        dive_k: 0,
        dive_active: false,
        glide_w: 0,
        boost_fill: 0,
        boost_active: false,
        land_assist_active: false,
        land_fill: 0,
        land_marker: 0,
        land_ticks: [0, 1],
        pose_speed_k: 0,
        pose_speed_marker: 0,
        pose_ticks: [0, 1],
        pose_yaw: 0,
        pose_pitch: 0,
        pose_pitch_target: 0,
        pose_bank: 0,
        agility_k: 0,
        agility_marker: 0,
        agility_ticks: [0, 1],
        turn_valid: false,
        turn_target_t: 0.5,
        turn_error_k: 0,
        turn_error_rad: 0,
        turn_rate_k: 0,
        accel_k: 0,
        accel_marker: 0.5,
        state_age_t: 0,
    };
}

export function createHeroFieldDebugVectorList(vectors: HeroMotionDebugVectors): HeroMotionDebugVector[] {
    return [
        { key: "gravity", vector: vectors.gravity, color: HERO_DEBUG_COLORS.motionGravity, radius: 0.0019, group: "field", owner: "world_physics" },
        { key: "flow", vector: vectors.flow, color: HERO_DEBUG_COLORS.motionFlow, radius: 0.0016, group: "field", owner: "capture" },
        { key: "field_flow", vector: vectors.fieldFlow, color: HERO_DEBUG_COLORS.motionFlow, radius: 0.0021, group: "field", owner: "follow" },
        { key: "field_normal", vector: vectors.fieldNormal, color: HERO_DEBUG_COLORS.fieldNormal, radius: 0.0021, group: "field", owner: "layer" },
        { key: "slope", vector: vectors.slope, color: HERO_DEBUG_COLORS.fieldSlope, radius: 0.0019, group: "field", owner: "follow" },
        { key: "drag", vector: vectors.drag, color: HERO_DEBUG_COLORS.motionDrag, radius: 0.0016, group: "field", owner: "follow" },
        { key: "penetration", vector: vectors.penetration, color: HERO_DEBUG_COLORS.fieldPenetration, radius: 0.0018, group: "field", owner: "collider" },
        { key: "hold", vector: vectors.hold, color: HERO_DEBUG_COLORS.fieldNormal, radius: 0.0019, group: "field", owner: "near" },
        { key: "boundary", vector: vectors.boundary, color: HERO_DEBUG_COLORS.fieldBoundary, radius: 0.0020, group: "field", owner: "collider" },
        { key: "stick", vector: vectors.stick, color: HERO_DEBUG_COLORS.fieldStick, radius: 0.0018, group: "field", owner: "collider" },
        { key: "contact_n", vector: vectors.contactN, color: HERO_DEBUG_COLORS.fieldContactNormal, radius: 0.0019, group: "field", owner: "collider" },
        { key: "contact_t", vector: vectors.contactT, color: HERO_DEBUG_COLORS.fieldContactTangent, radius: 0.0018, group: "field", owner: "collider" },
    ];
}
