import { Vector3 } from "three";

import { Curve4, CurvePresetName } from "@soulmine/tp-menu/tweakpane/MotionCurve";
import type { ArcadeFlowResponseConfig } from "../../Physics/ArcadeFlowResponse";
import { FieldCurveMode } from "../../Physics/FieldSample";
import type {
    SpaceFieldConsumerDebugState,
    SpaceFieldDebugVector,
} from "../../Physics/SpaceFieldContracts";

export type MotionMode = "HERO_MOVE" | "WORLD_SCROLL";
export type FieldControllerMode = "COLLIDER_ONLY" | "ARCADE_FLOW" | "NEAR_FIELD";
export type HeroFlightControlMode = "CAMERA_LEVEL" | "CAMERA_3D" | "FREE_ORBIT";
export type HeroCamera3DModel = "LEGACY" | "DIRECTIONAL";
export type HeroPoseHeadingMode = "INTENT" | "MOTION_SYNC";
export type HeroAirCapability = "JUMP_ONLY" | "GLIDE" | "POWERED_FLIGHT";

export type GrassInteractionState = {
    position: Vector3;
    forward: Vector3;
    up: Vector3;
    /**
     * Canonical scene-позиция Hero (`posHero`) БЕЗ contact-offset — только для
     * презентационных consumers (owner-scoped Hero Probe). Физика контакта травы
     * продолжает читать `position` (contact point) и это поле не использует.
     */
    heroWorldPosition?: Vector3;
    heightAboveSurface: number;
    bottomHeightAboveSurface?: number;
    radius?: number;
    height?: number;
    pressure?: number;
    softness?: number;
    mass?: number;
    /** Bounded environment-facing world velocity; never a physics handoff. */
    velocity?: Vector3;
    speed?: number;
    /** True only while the canonical Move Hero in World owner pins the target. */
    placementActive?: boolean;
    boundsHeight?: number;
    boundsWidth?: number;
    boundsDepth?: number;
    boundsRadius?: number;
    sphereRadius?: number;
};

export type HeroMotionDebugVector = SpaceFieldDebugVector;
export type HeroFieldDebugFocusState = SpaceFieldConsumerDebugState;

export type HeroCameraJumpKind = "none" | "start" | "ground" | "air";

export type HeroCameraMotionState = {
    selfVelocity: Vector3;
    worldVelocity: Vector3;
    totalVelocity: Vector3;
    jumpRawVelocity: number;
    airLiftSignalVelocity: number;
    // Нейтральный контракт причин движения. Character сообщает факт явного
    // управления и факт внешнего подхвата; Camera выбирает художественную
    // реакцию сама. Space Field сможет заполнять те же поля без импорта камеры.
    controlledMotionK: number;
    externalMotionK: number;
    externalVerticalSpeed: number;
    // Поверхность/контакт: вес контакта (contact_w) и вес подхвата (flowW).
    surfaceK: number;
    supportK: number;
    grounded: boolean;
    // Нормаль поля под героем (копия, без тяжёлых сэмплов).
    fieldNormal: Vector3;
    // Внешняя скорость среды (surface flow + environment), не self.
    externalVelocity: Vector3;
    // Вертикальное ускорение, которым поле сейчас поднимает героя
    // (support+layer, normal_acc.y). Contract-reserved: пока только debug.
    externalLiftAcceleration: number;
    // Yaw позы модели — локальный heading Rider Frame и его debug-оси.
    poseYaw: number;
    jumpK: number;
    doubleJumpK: number;
    jumpMotionK: number;
    jumpEventId: number;
    jumpEventAge: number;
    jumpEventKind: HeroCameraJumpKind;
    jumpLiftK: number;
    diveK: number;
    fallK: number;
    cameraPitchIntent: number;
    verticalIntent: number;
    // CameraTargetFrame: фактическое (resolved) движение сокета после решателя
    // поля — единственный легитимный источник позиции камеры.
    resolvedVelocity: Vector3;
    resolvedAcceleration: Vector3;
    // Намерение ввода: горизонталь — input-канал, вертикаль — vy до контакта.
    intentVelocity: Vector3;
    // Доля применённого вертикального интента: 1 — интент прошёл целиком,
    // 0 — поверхность/поле полностью заблокировали.
    intentAppliedK: number;
    // Применённый внешний вклад среды (effective − applied); вертикаль поля
    // уже растворена решателем в resolved vy.
    externalResolvedVelocity: Vector3;
    // Решатель поля погасил вертикальный интент (Ctrl у поверхности).
    surfaceConstrained: boolean;
    // Сокет телепортирован в этом кадре (spawn/загрузка профиля).
    teleported: boolean;
};

export type HeroMotionControlFrame = {
    right: Vector3;
    forward: Vector3;
    viewForward: Vector3;
    // Семантический pitch полного viewForward: вверх положительный. Hero Camera
    // передаёт реальные пределы orbit; остальные frame могут оставить их пустыми.
    viewPitchMin?: number;
    viewPitchMax?: number;
    source: "hero_camera" | "scene_camera" | "hero_heading";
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
    boosting: boolean;
    fastIntent: boolean;
    hasMoveInput: boolean;
    landingCommand: boolean;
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
    timeToMotionStart: number;
};

export type HeroMotionHudState = {
    boostVisible: boolean;
    boostReady: boolean;
    boostLaunchAllowed: boolean;
    boostReadyK: number;
    boostActive: boolean;
    boostCurveK: number;
    boostMultiplier: number;
    boostSpeed: number;
    actions: {
        primary: {
            kind: "takeoff" | "jump" | "double_jump" | "ascend";
            supported: boolean;
            available: boolean;
            active: boolean;
            progress: number;
        };
        dive: {
            supported: boolean;
            available: boolean;
            active: boolean;
            progress: number;
        };
        boost: {
            supported: boolean;
            available: boolean;
            active: boolean;
            progress: number;
        };
    };
};

export type HeroMotionRange = {
    min: number;
    max: number;
};

export type HeroMotionLocomotionState = "idle" | "start" | "cruise" | "brake" | "landing";

export type HeroMotionConfig = {
    spawn: {
        position: Vector3;
    };
    debug: {
        motion: boolean;
        motion_capability: boolean;
        motion_start: boolean;
        motion_cruise: boolean;
        motion_jump: boolean;
        motion_jump_channels: {
            jump: boolean;
            jump_camera: boolean;
        };
        motion_dive: boolean;
        motion_glide: boolean;
        motion_boost: boolean;
        motion_landing: boolean;
        motion_pose: boolean;
        motion_gauges: boolean;
        motion_terrain_approach: boolean;
        motion_terrain_approach_channels: {
            free_path: boolean;
            planned_path: boolean;
            surface: boolean;
            clearance: boolean;
            radius: boolean;
            timing: boolean;
        };
        interaction: boolean;
    };
    air_capability: HeroAirCapability;
    surface: {
        align_h: number;
    };
    motion: {
        start: {
            enabled: boolean;
            duration: number;
            sync_jump_t: boolean;
            speed_curve: Curve4;
            speed_curve_preset: CurvePresetName;
        };
        cruise: {
            base_speed: number;
            max_speed: number;
            acc_time: number;
            dec_time: number;
            acc_curve: Curve4;
            acc_curve_preset: CurvePresetName;
            dec_curve: Curve4;
            dec_curve_preset: CurvePresetName;
        };
        // Манёвренность от скорости: множитель времени отклика направления по текущей self-speed.
        agility: {
            enabled: boolean;
            speed_range: HeroMotionRange;
            response_mul: HeroMotionRange;
            curve: Curve4;
            curve_preset: CurvePresetName;
        };
        glide: {
            enabled: boolean;
            support_k: number;
            speed_range: HeroMotionRange;
            vertical_damping_t: number;
            terrain_approach: {
                enable: boolean;
                clearance_h: number;
                curve_strength: number;
            };
        };
        control: {
            mode: HeroFlightControlMode;
            camera_3d_model: HeroCamera3DModel;
            directional: {
                neutral_pitch: number;
                pitch_deadzone: number;
                flight_pitch_range: HeroMotionRange;
                response_t: number;
                pitch_curve: Curve4;
                pitch_curve_preset: CurvePresetName;
            };
            // Legacy Camera 3D channel. These fields intentionally stay flat so
            // old saves and the rollback path retain their exact runtime contract.
            vertical_deadzone: number;
            vertical_power: number;
            view_forward_k: number;
            fall_guard_enable: boolean;
            fall_guard_k: number;
            fall_recover_t: number;
            vertical_t: number;
        };
    };
    field: {
        enabled: boolean;
        controller: FieldControllerMode;
        world_physics_enabled: boolean;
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
        auto_landing: {
            enabled: boolean;
            predict_t: HeroMotionRange;
        };
        yz_pose: {
            min_speed: number;
            full_speed: number;
            min_height: number;
            full_height: number;
            takeoff_delay: number;
            in_t: number;
            out_t: number;
            curve: Curve4;
            curve_preset: CurvePresetName;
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
            heading_mode: HeroPoseHeadingMode;
            z_roll_hold: boolean;
            z_roll_hold_min: number;
            z_roll_release_t: number;
        };
        reverse_brake: {
            enable: boolean;
            angle: number;
            release_speed: number;
            hold_k: number;
        };
        vertical_pose: {
            enabled: boolean;
            x_up: number;
            x_down: number;
            x_speed_range: HeroMotionRange;
            x_in: number;
            x_out: number;
            x_curve: Curve4;
            x_curve_preset: CurvePresetName;
        };
    };
    jump: {
        enabled: boolean;
        jump_1_h: number;
        jump_2_h: number;
        jump_up_t: number;
        jump_2_window_t: number;
        air_repeat_t: number;
        requires_shift: boolean;
        ground_jump_visual_t: number;
        air_lift_enable: boolean;
        air_lift_speed: number;
        air_lift_t: number;
        air_lift_release_t: number;
        jump_curve: Curve4;
        jump_curve_preset: CurvePresetName;
        jump_1_curve: Curve4;
        jump_1_curve_preset: CurvePresetName;
        jump_2_curve: Curve4;
        jump_2_curve_preset: CurvePresetName;
        air_lift_curve: Curve4;
        air_lift_curve_preset: CurvePresetName;
        air_lift_release_curve: Curve4;
        air_lift_release_curve_preset: CurvePresetName;
    };
    landing: {
        assist_enabled: boolean;
        height_range: HeroMotionRange;
        down_acc: number;
        anti_bounce_t: number;
    };
    boost: {
        enabled: boolean;
        double_tap_t: number;
        active_t: number;
        speed_mul: number;
        requires_cruise_ready: boolean;
        ready_speed: HeroMotionRange;
        ready_k: number;
        boost_curve: Curve4;
        boost_curve_preset: CurvePresetName;
    };
    fall: {
        dive_enabled: boolean;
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
    curve?: Curve4;
    kind?: "start" | "ground" | "air";
};
