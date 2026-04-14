import { Vector3 } from "three";

import { Curve4, CurvePresetName } from "../../../../base/tweakpane/MotionCurve";

export type MotionMode = "HERO_MOVE" | "WORLD_SCROLL";

export type GrassInteractionState = {
    position: Vector3;
    forward: Vector3;
    up: Vector3;
    heightAboveSurface: number;
};

export type HeroMotionDebugVector = {
    key: string;
    vector: Vector3;
    color: string;
    radius: number;
};

export type HeroMotionPredictionSample = {
    position: Vector3;
    velocity: Vector3;
    forceTotal: Vector3;
    forceGravity: Vector3;
    forceLift: Vector3;
    forceDrag: Vector3;
    forceContact: Vector3;
    forceBoundary: Vector3;
    forceStick: Vector3;
};

export type HeroCameraMotionState = {
    intentVelocity: Vector3;
    assistVelocity: Vector3;
    brakeVelocity: Vector3;
    impactVelocity: Vector3;
    totalVelocity: Vector3;
};

export type HeroMotionConfig = {
    spawn: {
        position: Vector3;
    };
    can_fly: boolean;
    surface: {
        align_h: number;
    };
    field: {
        block_k: number;
        soft_depth: number;
        stick_k: number;
        drag_k: number;
        friction_k: number;
    };
    move: {
        world_motion: MotionMode;
        move_speed: number;
        acc_time: number;
        dec_time: number;
    };
    jump: {
        jump_1_h: number;
        jump_2_h: number;
        jump_up_t: number;
        jump_2_cd: number;
        jump_curve: Curve4;
        jump_curve_preset: CurvePresetName;
    };
    fall: {
        gravity: number;
        air_drag: number;
        dive_acc: number;
        dive_t: number;
        fall_curve: Curve4;
        fall_curve_preset: CurvePresetName;
    };
    physics: {
        mass: number;
        restitution: number;
        impact_t: number;
        inertia_t: number;
    };
    debug: {
        pred_enable: boolean;
        pred_t: number;
        pred_dt: number;
        pred_stride: number;
        pred_force_scale: number;
    };
    interaction: {
        dpos: Vector3;
    };
};

export type HeroFlightImpulse = {
    amplitude: number;
    duration: number;
    elapsed: number;
};
