import { Vector3 } from "three";

import { Curve4, CurvePresetName } from "../../../../base/tweakpane/MotionCurve";
import type { ArcadeFlowResponseConfig } from "../../Physics/ArcadeFlowResponse";
import { FieldCurveMode, FieldSample } from "../../Physics/FieldSample";
import { NearFieldResponseState } from "../../Physics/NearFieldResponse";

export type MotionMode = "HERO_MOVE" | "WORLD_SCROLL";
export type FieldControllerMode = "NEAR_FIELD" | "ARCADE_FLOW";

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

export type HeroFieldDebugFocusState = {
    field: FieldSample;
    contact: NearFieldResponseState;
    vectors: HeroMotionDebugVector[];
    runtime?: {
        field_w: number;
        flow_w: number;
        normal_w: number;
        hold_w: number;
        drag_w: number;
    };
};

export type HeroCameraMotionState = {
    selfVelocity: Vector3;
    worldVelocity: Vector3;
    totalVelocity: Vector3;
};

export type HeroAnimationSpeedState = "idle" | "takeoff" | "fly" | "land";

export type HeroMotionAnimationState = {
    speedState: HeroAnimationSpeedState;
    grounded: boolean;
    flying: boolean;
    canFly: boolean;
    takingOff: boolean;
    airImpulse: boolean;
    rising: boolean;
    diving: boolean;
    braking: boolean;
    movingForward: boolean;
    movingBackward: boolean;
    strafeLeft: boolean;
    strafeRight: boolean;
    turnLeft: boolean;
    turnRight: boolean;
    landed: boolean;
    leftGround: boolean;
    moving: boolean;
    startedMoving: boolean;
    stoppedMoving: boolean;
    releasedMove: boolean;
    motionSpeed: number;
    horizontalSpeed: number;
    verticalSpeed: number;
    heightAboveSurface: number;
    idleSpeed: number;
    speed01: number;
    airTime: number;
    landingPredicted: boolean;
    timeToLanding: number;
    timeToIdleSpeed: number;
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
        controller: FieldControllerMode;
        gravity: number;
        field_h: number;
        field_curve_mode: FieldCurveMode;
        field_curve: Curve4;
        field_curve_preset: CurvePresetName;
        near_h: number;
        hold_k: number;
        hold_target_phi: number;
        block_k: number;
        soft_depth: number;
        stick_k: number;
        drag_k: number;
        friction_k: number;
        arcade: ArcadeFlowResponseConfig;
    };
    move: {
        world_motion: MotionMode;
        move_speed: number;
        acc_time: number;
        dec_time: number;
    };
    animation: {
        idle_speed: number;
        land_height: number;
        turn_speed: number;
        turn_fast_speed: number;
        turn_fast_angle: number;
        bank_angle: number;
        bank_smooth: number;
        horizontal_pose: {
            enabled: boolean;
        };
        vertical_pose: {
            enabled: boolean;
            up_angle: number;
            down_angle: number;
            full_v: number;
            in_t: number;
            out_t: number;
            ground_h: number;
        };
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
        hover_k: number;
        dive_acc: number;
        dive_t: number;
        dive_curve: Curve4;
        dive_curve_preset: CurvePresetName;
    };
    body: {
        mass: number;
        contact_t: number;
        inertia_t: number;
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
