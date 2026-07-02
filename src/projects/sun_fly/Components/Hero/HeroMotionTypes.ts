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

export type HeroMotionControlFrame = {
    right: Vector3;
    forward: Vector3;
    source: "hero_camera" | "scene_camera";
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
    landingBlocked: boolean;
    landingPredictSource: string;
    landingBlockReason: string;
    timeToLanding: number;
    timeToIdleSpeed: number;
};

export type HeroMotionRange = {
    min: number;
    max: number;
};

export type HeroMotionConfig = {
    spawn: {
        position: Vector3;
    };
    debug: {
        motion: boolean;
        interaction: boolean;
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
        auto_landing: {
            predict_t: HeroMotionRange;
        };
        y_angle_range: HeroMotionRange;
        y_speed_range: HeroMotionRange;
        y_curve: Curve4;
        y_curve_preset: CurvePresetName;
        z_turn_angle_range: HeroMotionRange;
        z_turn_roll: number;
        z_turn_t: number;
        z_turn_curve: Curve4;
        z_turn_curve_preset: CurvePresetName;
        horizontal_pose: {
            enabled: boolean;
            z_strafe: boolean;
            z_strafe_range: HeroMotionRange;
            z_strafe_roll: number;
            z_strafe_t: number;
            z_strafe_curve: Curve4;
            z_strafe_curve_preset: CurvePresetName;
        };
        vertical_pose: {
            enabled: boolean;
            x_up: number;
            x_down: number;
            x_speed_range: HeroMotionRange;
            x_in: number;
            x_out: number;
            x_ground_h: number;
            x_curve: Curve4;
            x_curve_preset: CurvePresetName;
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
