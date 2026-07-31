import { Vector3 } from "three";
import { FolderApi } from "tweakpane";

import { options } from "../../options";
import { HeroInputPulseState } from "./BaseHero";
import {
    hasHeroSurface,
    type HeroWorldMotionContext,
} from "./HeroWorldContext";
import {
    CURVE_PRESETS,
    cloneCurve,
    evalCurve,
} from "../../../../base/tweakpane/MotionCurve";
import { CustomBezierControl } from "../../../../base/tweakpane/TweakpaneTools";
import {
    clearNearFieldResponseState,
    createNearFieldResponseState,
    solveNearFieldResponse,
} from "../../Physics/NearFieldResponse";
import {
    clearArcadeFlowDebugState,
    computeArcadeSurfaceVerticalSpeed,
    createArcadeFlowResponseDebugState,
    resolveArcadeRidePhiAfterCorrection,
    resolveArcadeSurfaceSupport,
    solveArcadeFlowResponse,
} from "../../Physics/ArcadeFlowResponse";
import type { ArcadeFlowParticipation } from "../../Physics/ArcadeFlowResponse";
import {
    createFieldSample,
    FieldProfile,
    FieldSample,
} from "../../Physics/FieldSample";
import {
    composeClosedSolidField,
    createClosedSolidSample,
    refreshSurfaceFieldDistance,
    sampleSurfaceField,
    type ClosedSolidFieldSource,
} from "../../Physics/SurfaceFieldAdapter";
import {
    createHeroVerticalForceSample,
    createHeroVerticalStepResult,
    resolveHeroVerticalAnimationSignal,
    sampleHeroVerticalForces,
    stepVerticalMotion,
    updateHorizontalMotionState,
    type HeroHorizontalMotionContext,
    type HeroHorizontalMotionState,
} from "./HeroForceStage";
import {
    getSurfaceApproachBlockReason,
    rotateVelocityTowardSurfacePath,
    SurfaceApproachPlanner,
} from "../../Physics/SurfaceApproachPlanner";
import {
    applyHeroMotionConfig,
    createHeroMotionDefaultConfig,
    getHeroArcadeFlowParticipation,
    heroCanGlide,
    heroCanPoweredFlight,
    heroMotionRangeT,
    heroUsesArcadeFieldSolver,
    heroUsesSpaceField,
    heroUsesWorldPhysics,
    normalizeHeroMotionConfigInPlace,
    normalizeHeroPoseHeadingMode,
    readNumber as readHeroMotionNumber,
} from "./HeroMotionConfig";
import {
    estimateHeroTimeToIdleSpeed,
    estimateHeroTimeToLanding,
    getHeroAutoLandingPredictRange,
} from "./HeroLandingPredictor";
import {
    composeHorizontalControlIntent,
    writeHorizontalControlAxes,
} from "./HeroControlFrame";
import {
    createHeroCamera3DSteeringSample,
    sampleHeroCamera3DSteering,
    writeHeroCamera3DDesiredVelocity,
} from "./HeroCamera3DSteering";
import { initHeroMotionGui } from "./HeroMotionGui";
import {
    registerSunFlyQuickControlTarget,
    SUNFLY_QUICK_CONTROL_TARGETS,
} from "../QuickControls/SunFlyQuickControlNavigation";
import {
    createHeroFieldDebugVectorList,
    createHeroMotionDebugPhaseGaugeState,
    createHeroMotionDebugVectorList,
    createHeroMotionDebugVectorProgress,
    createHeroMotionDebugVectors,
} from "./HeroMotionDebug";
import {
    HeroDebugTravelQueue,
    type HeroDebugTravelQueueSnapshot,
} from "./HeroDebugTravelQueue";
import { HeroWorldPlacementState } from "./HeroWorldPlacementState";
import { HeroProceduralPose } from "./HeroProceduralPose";
import { HeroSurfaceAlign } from "./HeroSurfaceAlign";
import { planHeroMotionSubsteps } from "./HeroMotionSubsteps";
import {
    shouldStartBoostFromExplicitInput,
    shouldStartBoostFromForwardDoubleTap,
} from "./HeroBoostInput";
import {
    HERO_ENERGY_ACTIONS,
    createHeroBoostEventSnapshot,
    resolveHeroEnergyActionPort,
    type HeroBoostEventSnapshot,
    type HeroEnergyActionInput,
    type HeroEnergyActionPort,
} from "./HeroEnergyActionPort";
import {
    GrassInteractionState,
    HeroCameraJumpKind,
    HeroCamera3DModel,
    HeroCameraMotionState,
    HeroFlightControlMode,
    HeroFlightImpulse,
    HeroFieldDebugFocusState,
    HeroAnimationSpeedState,
    HeroAirCapability,
    HeroMotionAnimationState,
    HeroMotionConfig,
    HeroMotionControlFrame,
    HeroMotionDebugVector,
    HeroMotionHudState,
    HeroMotionLocomotionState,
    HeroPoseHeadingMode,
    FieldControllerMode,
} from "./HeroMotionTypes";

export type {
    GrassInteractionState,
    HeroCamera3DModel,
    HeroCameraMotionState,
    HeroFlightControlMode,
    HeroMotionAnimationState,
    HeroMotionConfig,
    HeroMotionControlFrame,
    HeroMotionDebugVector,
    FieldControllerMode,
    MotionMode,
} from "./HeroMotionTypes";
export type { HeroDebugTravelQueueSnapshot } from "./HeroDebugTravelQueue";

type HeroMotionPrepareArgs = {
    heroPos: Vector3;
    world: HeroWorldMotionContext;
    controlFrame: HeroMotionControlFrame;
    delta: number;
    inputDir: Vector3;
    manualDiveHeld: boolean;
    inputSource: HeroMotionInputSource;
    hasShift: boolean;
    inputPulse: HeroInputPulseState;
};

type HeroMotionInputSource = "NONE" | "MANUAL" | "AUTO" | "MIXED";

type HeroMotionFinishArgs = {
    heroPos: Vector3;
    world: HeroWorldMotionContext;
    delta: number;
};

type HeroMotionStepArgs = Omit<HeroMotionPrepareArgs, "inputPulse" | "manualDiveHeld" | "inputSource">;

type HeroMotionFrameState = {
    intersection: Vector3;
    normal: Vector3;
};

export class HeroMotion {
    private _disposeQuickControlTarget: (() => void) | null = null;
    private _disposePoseHeadingQuickControlTarget: (() => void) | null = null;
    private _disposeFieldControllerQuickControlTarget: (() => void) | null = null;
    private _disposeWorldPhysicsQuickControlTarget: (() => void) | null = null;
    conf: HeroMotionConfig = this._createDefaultConfig();

    private readonly _surfaceAlign = new HeroSurfaceAlign();
    readonly surfaceAlignQuaternion = this._surfaceAlign.quaternion;
    readonly surfaceNormal = this._surfaceAlign.normal;
    readonly surfaceUp = this._surfaceAlign.up;
    readonly modelPose = {
        yaw: 0,
        bank: 0,
        pitch: 0,
    };

    private readonly _desiredMoveVelocity = new Vector3();
    private readonly _directionalDesiredVelocity = new Vector3();
    private readonly _directionalSteeringForward = new Vector3(0, 0, 1);
    private readonly _directionalViewForward = new Vector3(0, 0, 1);
    private readonly _directionalSteeringSample = createHeroCamera3DSteeringSample();
    private readonly _moveVelocity = new Vector3();
    private readonly _inertiaVelocity = new Vector3();
    private readonly _appliedMoveVelocity = new Vector3();
    private readonly _surfaceFlowVelocity = new Vector3();
    private readonly _surfaceSamplingVelocity = new Vector3();
    private readonly _environmentVelocity = new Vector3();
    private readonly _effectiveMoveVelocity = new Vector3();
    private readonly _arcadeMotionVelocity = new Vector3();
    private readonly _totalVelocity = new Vector3();
    private readonly _locomotionForward = new Vector3(0, 0, 1);
    private readonly _locomotionRight = new Vector3(-1, 0, 0);
    private readonly _locomotionControlFrame: HeroMotionControlFrame = {
        right: this._locomotionRight,
        forward: this._locomotionForward,
        viewForward: new Vector3(0, 0, 1),
        source: "hero_heading",
    };
    private readonly _launchControlForward = new Vector3(0, 0, 1);
    private readonly _launchControlRight = new Vector3(-1, 0, 0);
    private readonly _launchHorizontalControlFrame = {
        right: this._launchControlRight,
        forward: this._launchControlForward,
    };
    private readonly _launchHeading = new Vector3(0, 0, 1);
    private readonly _launchHeadingCandidate = new Vector3();
    private readonly _launchHeadingSignal = new Vector3();
    private readonly _tmpRight = new Vector3();
    private readonly _tmpForward = new Vector3();
    private readonly _tmpVelocity = new Vector3();
    private readonly _tmpZero = new Vector3();
    private readonly _postFieldAppliedHorizontal = new Vector3();
    private readonly _postFieldInertia = new Vector3();
    private readonly _startupNeutralInput = new Vector3();
    private readonly _horizontalControlFrame = {
        right: this._tmpRight,
        forward: this._tmpForward,
    };
    private readonly _tmpMoveStep = new Vector3();
    private readonly _preContactPosition = new Vector3();
    private readonly _contactPositionCorrection = new Vector3();
    private readonly _debugTravelQueue = new HeroDebugTravelQueue();
    // Canonical Hero Placement: physical motion is zero while the bounded
    // drag velocity remains an observation for production environment owners.
    private readonly _worldPlacement = new HeroWorldPlacementState();
    private readonly _interactionState: GrassInteractionState = {
        position: new Vector3(),
        forward: new Vector3(0, 0, 1),
        up: new Vector3(0, 1, 0),
        heroWorldPosition: new Vector3(),
        heightAboveSurface: 0,
        velocity: new Vector3(),
        placementActive: false,
    };
    private readonly _interactionRight = new Vector3();

    private readonly _debugVectors = createHeroMotionDebugVectors();
    private readonly _fieldDebugVectors = createHeroMotionDebugVectors();
    private readonly _fieldInfoRuntime = {
        surface_available: 0,
        phi: 0,
        target_phi: 0,
        field_d: 0,
        field_w: 0,
        flow_w: 0,
        normal_w: 0,
        boundary_w: 0,
        hold_acc: 0,
        flow_acc: 0,
        speed: 0,
        speed_w: 0,
        capture_w: 0,
        support_acc: 0,
        layer_acc: 0,
        follow_acc: 0,
        surface_v_y: 0,
        slope_acc: 0,
    };
    private readonly _speedInfoRuntime = {
        target_speed: 0,
        input_speed: 0,
        inertia_speed: 0,
        self_speed: 0,
        carrier_speed: 0,
        effective_speed: 0,
        speed01: 0,
        cruise_k: 0,
        agility_k: 0,
        agility_mul: 1,
        max_speed: 0,
        state: "idle",
        start_k: 0,
        start_speed: 0,
        landing_threshold_h: 0,
        glide_w: 0,
        glide_acc: 0,
        vertical_speed: 0,
        jump_window: 0,
        jump_raw_v: 0,
        jump_motion_k: 0,
        air_lift_seed: 0,
        air_lift_k: 0,
        air_lift_visual_k: 0,
        air_lift_v: 0,
        air_lift_total_v: 0,
        air_lift_cam_v: 0,
        air_lift_keepalive: 0,
        air_lift_release_k: 0,
        jump_requested: 0,
        ground_jump: 0,
        air_jump: 0,
        jump_visual_t: 0,
        takeoff_anim_t: 0,
        boost_t: 0,
        boost_ready: 1,
        boost_ready_speed: 0,
        boost_ready_k: 1,
        boost_curve_k: 0,
        boost_k: 1,
        land_assist: 0,
        land_brake_h: 0,
        anti_bounce_t: 0,
        jump_k: 0,
        double_jump_k: 0,
        dive_k: 0,
        fall_k: 0,
        control_mode: "CAMERA_LEVEL" as HeroFlightControlMode,
        control_model: "LEGACY" as HeroCamera3DModel,
        control_source: "hero_camera",
        heading_x: 0,
        heading_z: 1,
        heading_yaw: 0,
        camera_view_y: 0,
        camera_input_y: 0,
        camera_input_z: 0,
        camera_target_vertical: 0,
        camera_fall_guard: 0,
        camera_pitch: 0,
        vertical_intent: 0,
        directional_view_pitch: 0,
        directional_flight_pitch: 0,
        directional_target_speed: 0,
        directional_target_vertical: 0,
        directional_applied_vertical: 0,
        directional_active: 0,
        jump_event_id: 0,
        jump_event_age: 0,
        jump_lift_k: 0,
        reverse_brake_k: 0,
        approach_k: 0,
        approach_speed: 0,
        approach_radius: 0,
        approach_conflict_t: Infinity,
        approach_pull_t: Infinity,
        approach_free_clearance: Infinity,
        approach_planned_clearance: Infinity,
        approach_angle: 0,
        approach_target_angle: 0,
        approach_unavoidable: 0,
        approach_energy_error: 0,
        approach_forecast: 0,
        approach_eligible: 0,
        approach_active: 0,
        approach_manual_dive: 0,
        approach_input_source: "NONE",
        approach_block_reason: "disabled",
        approach_horizon_t: 0,
        approach_step_t: 0,
        approach_turn_t: 0,
        approach_lead_t: 0,
        approach_required_curve: 0,
    };

    private readonly _debugVectorList: HeroMotionDebugVector[] = createHeroMotionDebugVectorList(this._debugVectors);
    private readonly _fieldDebugVectorList: HeroMotionDebugVector[] = createHeroFieldDebugVectorList(this._fieldDebugVectors);
    private readonly _debugVectorProgress = createHeroMotionDebugVectorProgress();
    private readonly _debugGaugeState = createHeroMotionDebugPhaseGaugeState();
    private _horizontalMotionState: HeroHorizontalMotionState | null = null;
    private readonly _horizontalMotionContext: HeroHorizontalMotionContext = {
        hasCommand: false,
        grounded: false,
    };
    // Debug-only накопители плавности: направление/скорость прошлого кадра и возраст режима.
    private readonly _debugPrevAppliedDir = new Vector3();
    private _debugPrevAppliedSpeed = 0;
    private _debugTurnRateSmooth = 0;
    private _debugAccelSmooth = 0;
    private _debugStateAge = 0;
    private _debugPrevLocomotionState: HeroMotionLocomotionState = "idle";

    private readonly _cameraMotionState: HeroCameraMotionState = {
        selfVelocity: new Vector3(),
        worldVelocity: new Vector3(),
        totalVelocity: new Vector3(),
        jumpRawVelocity: 0,
        airLiftSignalVelocity: 0,
        controlledMotionK: 0,
        externalMotionK: 0,
        externalVerticalSpeed: 0,
        surfaceK: 0,
        supportK: 0,
        grounded: false,
        fieldNormal: new Vector3(0, 1, 0),
        externalVelocity: new Vector3(),
        externalLiftAcceleration: 0,
        poseYaw: 0,
        jumpK: 0,
        doubleJumpK: 0,
        jumpMotionK: 0,
        jumpEventId: 0,
        jumpEventAge: Infinity,
        jumpEventKind: "none",
        jumpLiftK: 0,
        diveK: 0,
        fallK: 0,
        cameraPitchIntent: 0,
        verticalIntent: 0,
        resolvedVelocity: new Vector3(),
        resolvedAcceleration: new Vector3(),
        intentVelocity: new Vector3(),
        intentAppliedK: 1,
        externalResolvedVelocity: new Vector3(),
        surfaceConstrained: false,
        teleported: false,
    };
    private readonly _prevResolvedVelocity = new Vector3();
    private _hasPrevResolvedVelocity = false;
    private _preContactVerticalVelocity = 0;
    private _lastFrameDelta = 0;
    private _teleportPending = false;
    private readonly _animationRuntime = {
        state: "idle" as HeroAnimationSpeedState,
        speed: 0,
        idle_speed: 0,
        land_height: 0,
        landing_predicted: 0,
        landing_blocked: 0,
        landing_source: "none",
        landing_reason: "none",
        landing_window_min: 0,
        landing_window_max: 0,
        landing_flow_w: 0,
        landing_capture_w: 0,
        time_to_land: Infinity,
        time_to_idle: Infinity,
        moving: 0,
        speed01: 0,
        horizontal_speed: 0,
        vertical_speed: 0,
        height: 0,
        y_angle: 0,
        z_turn_angle_now: 0,
        y_turn_speed: 0,
        y_speed: 0,
        y_src: "none",
        heading_mode: "INTENT" as HeroPoseHeadingMode,
        pose_velocity_src: "none",
        pose_yaw_lock: 0,
        z_roll_now: 0,
        z_turn_now: 0,
        z_roll_hold_now: 0,
        z_roll_hold_raw_x: 0,
        z_roll_hold_x: 0,
        z_roll_hold_k: 0,
        yaw_k: 1,
        yz_speed_k: 1,
        yz_height_k: 1,
        yz_takeoff_k: 1,
        yz_motion_k: 1,
        y_angle_raw: 0,
        y_angle_final: 0,
        z_roll_raw: 0,
        z_roll_final: 0,
        reverse_brake_k: 0,
        x_now: 0,
        x_target: 0,
        x_k: 0,
        x_ground_k: 1,
        pose_k: 1,
        grounded: 1,
        landed: 0,
        left_ground: 0,
    };
    private readonly _animationInputDir = new Vector3();
    private readonly _animationState: HeroMotionAnimationState = {
        speedState: "idle",
        grounded: true,
        flying: false,
        canFly: false,
        takingOff: false,
        airImpulse: false,
        rising: false,
        diving: false,
        braking: false,
        movingForward: false,
        movingBackward: false,
        strafeLeft: false,
        strafeRight: false,
        turnLeft: false,
        turnRight: false,
        landed: false,
        leftGround: false,
        moving: false,
        boosting: false,
        fastIntent: false,
        hasMoveInput: false,
        landingCommand: false,
        startedMoving: false,
        stoppedMoving: false,
        releasedMove: false,
        motionSpeed: 0,
        horizontalSpeed: 0,
        verticalSpeed: 0,
        heightAboveSurface: 0,
        idleSpeed: 0,
        speed01: 0,
        airTime: 0,
        landingPredicted: false,
        landingBlocked: false,
        landingPredictSource: "none",
        landingBlockReason: "none",
        timeToLanding: Infinity,
        timeToIdleSpeed: Infinity,
        timeToMotionStart: 0,
    };
    private readonly _cameraMotionWorld = new Vector3();
    private readonly _cameraMotionSelfPrepared = new Vector3();
    private readonly _cameraMotionWorldPrepared = new Vector3();
    private readonly _poseMoveVelocity = new Vector3();
    private readonly _poseLockedVelocity = new Vector3();
    private _poseVelocitySrc: "none" | "desired" | "self" | "effective" | "locked" = "none";
    private readonly _reverseBrakeForward = new Vector3();
    private readonly _terrainApproachPlanner = new SurfaceApproachPlanner();
    private readonly _terrainApproachRelativeVelocity = new Vector3();
    private readonly _terrainApproachRotatedVelocity = new Vector3();
    private readonly _terrainApproachForceSample = createHeroVerticalForceSample();
    private _terrainApproachPlanPending = false;
    private _terrainApproachFrameDelta = 0;
    private _terrainApproachEnergyError = 0;

    private _motionFolder: FolderApi | null = null;
    private _startFolder: FolderApi | null = null;
    private _glideFolder: FolderApi | null = null;
    private _airLiftFolder: FolderApi | null = null;
    private _diveFolder: FolderApi | null = null;
    private _landingAssistFolder: FolderApi | null = null;
    private _cameraControlLegacyFolder: FolderApi | null = null;
    private _cameraControlDirectionalFolder: FolderApi | null = null;
    private _reverseBrakeFolder: FolderApi | null = null;
    private _fieldRootFolder: FolderApi | null = null;
    private _interactionFolder: FolderApi | null = null;
    private _bodyFolder: FolderApi | null = null;
    private _nearFieldFolder: FolderApi | null = null;
    private _colliderFolder: FolderApi | null = null;
    private _legacyMoveFolder: FolderApi | null = null;
    private _arcadeFlowFolder: FolderApi | null = null;
    private _speedFolder: FolderApi | null = null;
    private _worldModeFolder: FolderApi | null = null;

    private _fieldCurveControl: CustomBezierControl | null = null;
    private _jumpCurveControl: CustomBezierControl | null = null;
    private _diveCurveControl: CustomBezierControl | null = null;
    private _proceduralPoseCurveControls: CustomBezierControl[] = [];

    private readonly _proceduralPose = new HeroProceduralPose();
    private _lastInteractionSurfaceHeight = Number.NaN;
    private _lastTakeoffPressId = 0;
    private _nextAirJumpAt = 0;
    private _lastJumpPressTime = -Infinity;
    private _jumpCount = 0;
    private _forwardTakeoffInputPrev = false;
    private _airMobilityConsumedSinceLanding = false;
    private _runtimeAirCapability: HeroAirCapability | null = null;
    private _inputContactReady = false;
    private _locomotionState: HeroMotionLocomotionState = "idle";
    private _startTime = Infinity;
    private _launchHeadingPending = false;
    private _launchHeadingActive = false;
    private _cruiseT = 0;
    private _cruiseHasInput = false;
    private _glideWeight = 0;
    private _jumpPhaseK = 0;
    private _doubleJumpPhaseK = 0;
    private _divePhaseK = 0;
    private _fallPhaseK = 0;
    private _cameraJumpEventId = 0;
    private _cameraJumpEventTime = -Infinity;
    private _cameraJumpEventKind: HeroCameraJumpKind = "none";
    private _cameraJumpEventStrength = 0;
    private _cameraControlViewY = 0;
    private _cameraControlInputY = 0;
    private _cameraControlInputZ = 0;
    private _cameraControlTargetVertical = 0;
    private _cameraControlFallGuardK = 0;
    private _cameraPitchIntent = 0;
    private _verticalIntent = 0;
    private _runtimeCamera3DModel: HeroCamera3DModel = "LEGACY";
    private _directionalControlActive = false;
    private _directionalTargetSpeed = 0;
    private _directionalTargetVerticalVelocity = 0;
    private _directionalAppliedVerticalVelocity = 0;
    private _directionalVerticalActive = false;
    private _reverseBrakeK = 0;
    private _takeoffAnimTime = 0;
    private _airImpulseAnimTime = 0;
    private _airTime = 0;
    private _prevAnimationMoving = false;
    private _prevAnimationHasInput = false;
    private _prevAnimationFlightActive = false;
    private _prevAnimationVerticalFlightActive = false;
    private _animationVerticalFlightActive = false;
    private _animationHasShift = false;
    private _isGrounded = true;
    private _launchContactLocked = false;
    private _launchSeparated = false;
    private _diveHeld = false;
    private _manualDiveHeld = false;
    private _inputSource: HeroMotionInputSource = "NONE";
    private _diveHeldTime = 0;
    private _landingCommand = false;
    private _landAssistActive = false;
    private _landAntiBounceTime = 0;
    private _groundJumpVisualTime = 0;
    private _lastJumpRequestTime = -Infinity;
    private _lastForwardPressId = 0;
    private _lastForwardPressTime = -Infinity;
    private _lastBoostPressId = 0;
    private _airLiftSeedActive = false;
    private _airLiftSeedGraceT = 0;
    private _airLiftActive = false;
    private _airLiftHeld = false;
    private _airLiftKeepAliveT = 0;
    private _airLiftElapsed = 0;
    private _airLiftCurveK = 0;
    private _airLiftVisualK = 0;
    private _airLiftReleaseElapsed = Infinity;
    private _airLiftReleaseFrom = 0;
    private _airLiftCameraHoldV = 0;
    private _airLiftBridgeV = 0;
    private _lastAirLiftV = 0;
    private _lastAirLiftTotalV = 0;
    private _boostElapsed = Infinity;
    private _boostCurveK = 0;
    private _boostCruiseHoldT = Number.NaN;
    private _boostReleaseElapsed = Infinity;
    private _boostReleaseStartK = 0;
    private _energyActionPort: HeroEnergyActionPort = resolveHeroEnergyActionPort(null);
    private readonly _boostEventSnapshot = createHeroBoostEventSnapshot();
    private _takeoffCruiseActive = false;
    private _verticalVelocity = 0;
    private _stepSurfaceVerticalSpeed = 0;
    private _surfaceSamplingTimeScale = 0;
    private _arcadeRideActive = false;
    private _arcadeRidePhi = 0;
    private readonly _surfaceFieldProfile: FieldProfile = {
        gravity_v: new Vector3(0, -1, 0),
        field_h: 0.4,
        field_curve_mode: "CURVE",
        field_curve: cloneCurve(CURVE_PRESETS.linear),
        near_h: 0.4,
        hold_k: 0.18,
        hold_target_phi: 0,
        flow_k: 0,
        block_k: 1,
        soft_depth: 0,
        stick_k: 0,
        drag_k: 0,
        friction_k: 0,
    };
    private readonly _surfaceFieldSample = createFieldSample();
    readonly surfaceAvailability = {
        available: false,
        reason: "No Hero surface provider attached" as string | null,
    };
    private readonly _fieldDebugFocusState: HeroFieldDebugFocusState = {
        field: this._surfaceFieldSample,
        vectors: this._fieldDebugVectorList,
        mode: this.conf.field.controller,
    };
    private readonly _closedSolidSample = createClosedSolidSample();
    private _closedSolidFieldSource: ClosedSolidFieldSource | null = null;
    private _surfaceFieldUsesClosedSolid = false;
    private readonly _contactState = createNearFieldResponseState();
    private readonly _arcadeFlowDebug = createArcadeFlowResponseDebugState();

    private _lastJumpLiftV = 0;
    private _jumpMotionK = 0;
    private _lastGlideAccel = 0;
    private readonly _lastGravityVector = new Vector3(0, -1, 0);
    private _lastDiveAccel = 0;
    private _lastDragAccel = 0;
    private readonly _lastPenetrationAccel = new Vector3();
    private readonly _lastHoldAccel = new Vector3();
    private readonly _lastFieldFlowAccel = new Vector3();
    private readonly _lastFieldNormalAccel = new Vector3();
    private readonly _lastBoundaryAccel = new Vector3();
    private readonly _lastStickAccel = new Vector3();
    private readonly _lastSlopeAccel = new Vector3();
    private readonly _lastContactNormalAccel = new Vector3();
    private readonly _lastContactTangentAccel = new Vector3();
    private readonly _verticalStepResult = createHeroVerticalStepResult();

    private readonly _flightImpulses: HeroFlightImpulse[] = [];
    private readonly _controlModeListeners = new Set<(mode: HeroFlightControlMode) => void>();
    private readonly _poseHeadingModeListeners = new Set<(mode: HeroPoseHeadingMode) => void>();
    private readonly _physicsSettingsListeners = new Set<() => void>();
    private _lastControlMode: HeroFlightControlMode | null = null;
    private _lastPoseHeadingMode: HeroPoseHeadingMode | null = null;
    private _lastFieldControllerMode: FieldControllerMode | null = null;
    private _lastWorldPhysicsEnabled: boolean | null = null;

    constructor() {
        // Raw read is required for schema migration: Read() merges new defaults
        // before apply and would hide the legacy can_fly source field.
        const source = options.Get("confHero", null);
        this.conf = this._createDefaultConfig();
        this._applyConfig(source);
        this.refresh(false);
        this._saveConfig();
    }

    initGUI(
        rootFolder: FolderApi,
        worldModeFolder?: FolderApi,
        fieldRootFolder?: FolderApi,
        motionFolder?: FolderApi,
        interactionRootFolder?: FolderApi,
        cameraControlFolder?: FolderApi,
    ) {
        const gui = initHeroMotionGui({
            rootFolder,
            motionFolder,
            worldModeFolder,
            fieldRootFolder,
            interactionRootFolder,
            cameraControlFolder,
            conf: this.conf,
            fieldInfoRuntime: this._fieldInfoRuntime,
            speedInfoRuntime: this._speedInfoRuntime,
            animationRuntime: this._animationRuntime,
            onChange: () => {
                this.refresh(true);
            },
        });

        this._motionFolder = gui.motionFolder;
        this._startFolder = gui.startFolder;
        this._glideFolder = gui.glideFolder;
        this._airLiftFolder = gui.airLiftFolder;
        this._diveFolder = gui.diveFolder;
        this._landingAssistFolder = gui.landingAssistFolder;
        this._reverseBrakeFolder = gui.reverseBrakeFolder;
        this._fieldRootFolder = gui.fieldRootFolder;
        this._interactionFolder = gui.interactionFolder;
        this._bodyFolder = gui.bodyFolder;
        this._nearFieldFolder = gui.nearFieldFolder;
        this._colliderFolder = gui.colliderFolder;
        this._legacyMoveFolder = gui.legacyMoveFolder;
        this._arcadeFlowFolder = gui.arcadeFlowFolder;
        this._speedFolder = gui.speedFolder;
        this._worldModeFolder = gui.worldModeFolder;
        this._fieldCurveControl = gui.fieldCurveControl;
        this._jumpCurveControl = gui.jumpCurveControl;
        this._diveCurveControl = gui.diveCurveControl;
        this._proceduralPoseCurveControls = gui.proceduralPoseCurveControls;
        this._disposeQuickControlTarget?.();
        this._disposeQuickControlTarget = registerSunFlyQuickControlTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.flightControlMode,
            {
                root: options.gui as unknown as FolderApi,
                ancestors: [rootFolder, ...gui.cameraControlAncestors],
                target: gui.cameraControlModeBinding,
            },
        );
        this._disposePoseHeadingQuickControlTarget?.();
        this._disposePoseHeadingQuickControlTarget = registerSunFlyQuickControlTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.poseHeadingMode,
            {
                root: options.gui as unknown as FolderApi,
                ancestors: [rootFolder, gui.motionFolder, gui.proceduralPoseFolder, gui.headingBankFolder],
                target: gui.poseHeadingModeBinding,
            },
        );
        this._disposeFieldControllerQuickControlTarget?.();
        this._disposeFieldControllerQuickControlTarget = registerSunFlyQuickControlTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.fieldController,
            {
                root: options.gui as unknown as FolderApi,
                ancestors: [gui.fieldRootFolder, gui.fieldFolder],
                target: gui.fieldControllerBinding,
            },
        );
        this._disposeWorldPhysicsQuickControlTarget?.();
        this._disposeWorldPhysicsQuickControlTarget = gui.worldPhysicsBinding
            ? registerSunFlyQuickControlTarget(
                SUNFLY_QUICK_CONTROL_TARGETS.worldPhysicsEnabled,
                {
                    root: options.gui as unknown as FolderApi,
                    ancestors: [gui.fieldRootFolder, gui.gravityFolder],
                    target: gui.worldPhysicsBinding,
                },
            )
            : null;
        this._syncControllerGuiVisibility();
        return gui;
    }

    disposeQuickControlTargets() {
        this._disposeQuickControlTarget?.();
        this._disposeQuickControlTarget = null;
        this._disposePoseHeadingQuickControlTarget?.();
        this._disposePoseHeadingQuickControlTarget = null;
        this._disposeFieldControllerQuickControlTarget?.();
        this._disposeFieldControllerQuickControlTarget = null;
        this._disposeWorldPhysicsQuickControlTarget?.();
        this._disposeWorldPhysicsQuickControlTarget = null;
    }

    applyRuntimeConfig() {
        this._normalizeConfigInPlace();
        this._syncAirCapabilityRuntime();
        this._emitControlModeChangeIfNeeded();
        this._emitPoseHeadingModeChangeIfNeeded();
        this._emitPhysicsSettingsChangeIfNeeded();
    }

    refresh(save = true) {
        this.applyRuntimeConfig();
        this._fieldCurveControl?.sync();
        this._jumpCurveControl?.sync();
        this._diveCurveControl?.sync();
        this._proceduralPoseCurveControls.forEach((control) => control.sync());
        this._syncControllerGuiVisibility();
        if (save) {
            this._saveConfig();
        }
    }

    getFlightControlMode() {
        return this.conf.motion.control.mode;
    }

    getLocomotionControlFrame() {
        return this._locomotionControlFrame;
    }

    getWorldMotionMode(): HeroMotionConfig["move"]["world_motion"] {
        return this.conf.move.world_motion;
    }

    setWorldMotionMode(mode: HeroMotionConfig["move"]["world_motion"], save = true) {
        const next = mode === "HERO_MOVE" ? "HERO_MOVE" : "WORLD_SCROLL";
        if (this.conf.move.world_motion === next) return;
        this.conf.move.world_motion = next;
        (this._worldModeFolder as any)?.refresh?.();
        if (save) this._saveConfig();
    }

    getWorldPhysicsEnabled() {
        return this.conf.field.world_physics_enabled === true;
    }

    setWorldPhysicsEnabled(enabled: boolean, save = true) {
        if (this.conf.field.world_physics_enabled === enabled) return;
        this.conf.field.world_physics_enabled = enabled;
        this.refresh(save);
    }

    getFieldControllerMode(): FieldControllerMode {
        return this.conf.field.controller;
    }

    setFieldControllerMode(mode: FieldControllerMode, save = true) {
        if (this.conf.field.controller === mode) return;
        this.conf.field.controller = mode;
        this.refresh(save);
    }

    subscribePhysicsSettings(listener: () => void) {
        this._physicsSettingsListeners.add(listener);
        return () => this._physicsSettingsListeners.delete(listener);
    }

    setClosedSolidFieldSource(source: ClosedSolidFieldSource | null) {
        this._closedSolidFieldSource = source;
        this._surfaceFieldUsesClosedSolid = false;
    }

    setDebugTravelFrame(delta: Vector3, pointerActive: boolean) {
        if (this._worldPlacement.pinActive) {
            // Release keeps one terminal exact-target frame. Legacy input is
            // rejected for that whole constraint lifetime, otherwise it can
            // refill a remainder that starts moving Hero on the next frame.
            this._debugTravelQueue.cancel();
            return;
        }
        this._debugTravelQueue.setFrame(delta, pointerActive);
    }

    cancelDebugTravelPending() {
        this._debugTravelQueue.cancel();
    }

    flushDebugTravelPending(out: Vector3) {
        return this._debugTravelQueue.flush(out);
    }

    getDebugTravelSnapshot(): HeroDebugTravelQueueSnapshot {
        return this._debugTravelQueue.getSnapshot();
    }

    /**
     * Direct placement target in the current local/render frame. This is not a
     * travel command: queue/remainder, cruise limiter and WORLD_SCROLL are
     * bypassed. `sampleVelocity=false` is the paused/editor hold tick; it keeps
     * the exact target and decays only the environment-facing observation.
     */
    setWorldPlacementTarget(
        target: Readonly<Vector3>,
        editorDelta: number,
        sampleVelocity: boolean,
    ) {
        this._debugTravelQueue.cancel();
        const began = this._worldPlacement.update({
            target,
            editorDelta,
            sampleVelocity,
            cruiseSpeed: this.conf.motion.cruise.max_speed,
            boostMultiplier: this.conf.boost.speed_mul,
        });
        if (began) {
            this._stopPhysicalMotionForPlacement();
        }
        this._zeroPlacementPhysicalVelocities();
    }

    /**
     * Release is a hard placement stop, not a handoff to physics inertia.
     * Contact state is preserved; the next normal frame may apply gravity.
     */
    finishWorldPlacement() {
        this._debugTravelQueue.cancel();
        if (!this._worldPlacement.finish()) {
            this._totalVelocity.set(0, 0, 0);
            return;
        }
        this._stopPhysicalMotionForPlacement();
        this._hasPrevResolvedVelocity = false;
        this._prevResolvedVelocity.set(0, 0, 0);
        this._cameraMotionState.resolvedVelocity.set(0, 0, 0);
        this._cameraMotionState.resolvedAcceleration.set(0, 0, 0);
        this._totalVelocity.set(0, 0, 0);
    }

    get placementConstraintActive() {
        return this._worldPlacement.pinActive;
    }

    getPlacementDragVelocity(out: Vector3 = new Vector3()) {
        return out.copy(this._worldPlacement.dragVelocity);
    }

    subscribeFlightControlMode(listener: (mode: HeroFlightControlMode) => void) {
        this._controlModeListeners.add(listener);
        return () => this._controlModeListeners.delete(listener);
    }

    getPoseHeadingMode() {
        return this.conf.animation.horizontal_pose.heading_mode;
    }

    setPoseHeadingMode(mode: HeroPoseHeadingMode, save = true) {
        const next = normalizeHeroPoseHeadingMode(mode);
        if (this.conf.animation.horizontal_pose.heading_mode === next) return;
        this.conf.animation.horizontal_pose.heading_mode = next;
        this.refresh(save);
    }

    subscribePoseHeadingMode(listener: (mode: HeroPoseHeadingMode) => void) {
        this._poseHeadingModeListeners.add(listener);
        return () => this._poseHeadingModeListeners.delete(listener);
    }

    private _emitControlModeChangeIfNeeded() {
        const mode = this.conf.motion.control.mode;
        if (mode === this._lastControlMode) return;
        this._lastControlMode = mode;
        this._controlModeListeners.forEach((listener) => listener(mode));
    }

    private _emitPoseHeadingModeChangeIfNeeded() {
        const mode = this.conf.animation.horizontal_pose.heading_mode;
        if (mode === this._lastPoseHeadingMode) return;
        this._lastPoseHeadingMode = mode;
        this._poseHeadingModeListeners.forEach((listener) => listener(mode));
    }

    private _emitPhysicsSettingsChangeIfNeeded() {
        const controller = this.conf.field.controller;
        const worldPhysicsEnabled = this.conf.field.world_physics_enabled === true;
        if (
            controller === this._lastFieldControllerMode
            && worldPhysicsEnabled === this._lastWorldPhysicsEnabled
        ) return;
        this._lastFieldControllerMode = controller;
        this._lastWorldPhysicsEnabled = worldPhysicsEnabled;
        this._physicsSettingsListeners.forEach((listener) => listener());
    }

    private _usesVerticalFlightControl() {
        return this._canPoweredFlight() && this.conf.motion.control.mode === "CAMERA_3D";
    }

    private _usesDirectionalCamera3D() {
        return this._usesVerticalFlightControl()
            && this.conf.motion.control.camera_3d_model === "DIRECTIONAL";
    }

    private _getResolvedVerticalMotionSignal() {
        const directional = this.conf.motion.control.camera_3d_model === "DIRECTIONAL";
        const cameraControlActive = this._usesVerticalFlightControl()
            && (directional
                ? this._directionalControlActive
                : Math.abs(this._verticalIntent) > 0.0001);
        const cameraVelocity = directional
            ? this._directionalTargetVerticalVelocity
            : this._verticalIntent * Math.max(0, this.conf.motion.control.vertical_power);
        const diveSignalFloor = Math.max(
            0.25,
            Math.max(0, this.conf.fall.dive_acc) * Math.max(0.1, this.conf.fall.dive_t),
        );

        return resolveHeroVerticalAnimationSignal({
            diveHeld: this._diveHeld,
            physicalVelocity: this._verticalVelocity,
            diveSignalFloor,
            jumpVelocity: this._lastJumpLiftV,
            airLiftVelocity: Math.max(
                this._lastAirLiftV,
                this._lastAirLiftTotalV,
                this._getAirLiftSignalVelocity(),
            ),
            cameraControlActive,
            cameraVelocity,
        });
    }

    private _canGlide() {
        return heroCanGlide(this.conf);
    }

    private _canPoweredFlight() {
        return heroCanPoweredFlight(this.conf);
    }

    private _canResetAirLiftStateNow() {
        if (this._diveHeld) return false;
        if (
            this._airLiftActive
            || this._airLiftSeedActive
            || this._airLiftHeld
            || this._airLiftKeepAliveT > 0.001
            || this._airImpulseAnimTime > 0.001
            || this._jumpMotionK > 0.001
            || this._doubleJumpPhaseK > 0.001
            || this._takeoffAnimTime > 0.001
            || this._groundJumpVisualTime > 0.001
            || this._airLiftReleaseElapsed < Infinity
            || this._flightImpulses.length > 0
        ) {
            return false;
        }
        const activeLiftSignal = Math.max(
            this._lastJumpLiftV,
            this._lastAirLiftV,
            this._lastAirLiftTotalV,
            this._getAirLiftSignalVelocity(),
        );
        if (activeLiftSignal > 0.0001) return false;
        if (this._verticalVelocity > 0.0001) return false;

        return true;
    }

    private _syncAirCapabilityRuntime() {
        const next = this.conf.air_capability;
        const previous = this._runtimeAirCapability;
        if (previous === next) return;

        if (next !== "POWERED_FLIGHT") {
            this._clearPoweredFlightCapabilityRuntime();
        }
        if (next === "JUMP_ONLY") {
            this._glideWeight = 0;
            this._lastGlideAccel = 0;
            this._verticalStepResult.glideWeight = 0;
            this._verticalStepResult.glideAccel = 0;
            this._terrainApproachPlanner.reset();
        }

        this._runtimeAirCapability = next;
    }

    private _clearPoweredFlightCapabilityRuntime() {
        this._takeoffCruiseActive = false;
        this._startTime = Infinity;
        this._clearLaunchHeading();
        if (this._locomotionState === "start") {
            this._locomotionState = this._moveVelocity.lengthSq() > 0.000001
                ? "cruise"
                : "idle";
        }
        this._clearAirLiftJump();
        // Dive/input source — общие состояния всех capability; смена режима
        // не должна обрывать удерживаемый Ctrl или его procedural phase.
        this._landAssistActive = false;
        this._reverseBrakeK = 0;
        this._nextAirJumpAt = 0;
        this._cameraControlViewY = 0;
        this._cameraControlInputY = 0;
        this._cameraControlInputZ = 0;
        this._cameraControlTargetVertical = 0;
        this._cameraControlFallGuardK = 0;
        this._cameraPitchIntent = 0;
        this._verticalIntent = 0;
        this._resetDirectionalCamera3DRuntime();
        this._animationVerticalFlightActive = false;
        this._prevAnimationVerticalFlightActive = false;
    }

    private _syncControllerGuiVisibility() {
        const poweredFlight = this._canPoweredFlight();
        if (this._startFolder) {
            this._startFolder.disabled = !poweredFlight;
        }
        if (this._glideFolder) {
            this._glideFolder.disabled = !this._canGlide();
        }
        if (this._airLiftFolder) {
            this._airLiftFolder.disabled = !poweredFlight;
        }
        if (this._diveFolder) {
            // Управляемое быстрое падение — общая airborne-возможность.
            // Air Lift и Landing Assist остаются powered-only.
            this._diveFolder.disabled = false;
        }
        if (this._landingAssistFolder) {
            this._landingAssistFolder.disabled = !poweredFlight;
        }
        const camera3DActive = poweredFlight && this.conf.motion.control.mode === "CAMERA_3D";
        if (this._cameraControlLegacyFolder) {
            this._cameraControlLegacyFolder.disabled = !camera3DActive
                || this.conf.motion.control.camera_3d_model !== "LEGACY";
        }
        if (this._cameraControlDirectionalFolder) {
            this._cameraControlDirectionalFolder.disabled = !camera3DActive
                || this.conf.motion.control.camera_3d_model !== "DIRECTIONAL";
        }
        if (this._reverseBrakeFolder) {
            this._reverseBrakeFolder.disabled = !poweredFlight;
        }
        if (this._bodyFolder) {
            this._bodyFolder.hidden = this.conf.field.controller !== "NEAR_FIELD";
            this._bodyFolder.disabled = this.conf.field.controller !== "NEAR_FIELD";
        }
        if (this._nearFieldFolder) {
            this._nearFieldFolder.hidden = this.conf.field.controller !== "NEAR_FIELD";
            this._nearFieldFolder.disabled = this.conf.field.controller !== "NEAR_FIELD";
        }
        if (this._legacyMoveFolder) {
            this._legacyMoveFolder.hidden = this.conf.field.controller !== "NEAR_FIELD";
            this._legacyMoveFolder.disabled = this.conf.field.controller !== "NEAR_FIELD";
        }
        if (this._colliderFolder) {
            this._colliderFolder.hidden = this.conf.field.controller === "NEAR_FIELD";
            this._colliderFolder.disabled = this.conf.field.controller === "NEAR_FIELD";
        }
        if (this._arcadeFlowFolder) {
            this._arcadeFlowFolder.hidden = this.conf.field.controller !== "ARCADE_FLOW";
            this._arcadeFlowFolder.disabled = this.conf.field.controller !== "ARCADE_FLOW";
        }
    }

    applyConfig(source: Partial<HeroMotionConfig> | null | undefined, save = false) {
        this._applyConfig(source);
        this.refresh(save);
    }

    loadConfigFromOptions() {
        const source = options.Get("confHero", null);
        this._applyConfig(this._createDefaultConfig());
        this._applyConfig(source);
        this.refresh(false);
        this._saveConfig();
    }

    isMotionDebugExpanded(_rootExpanded: boolean) {
        return this.conf.debug.motion === true;
    }

    isInteractionDebugExpanded(_rootExpanded: boolean) {
        return this.conf.debug.interaction === true;
    }

    getTotalVelocity(out: Vector3 = new Vector3()) {
        return out.copy(this._totalVelocity);
    }

    getSelfVelocity(out: Vector3 = new Vector3()) {
        if (this._worldPlacement.pinActive) {
            // Placement velocity is an environment observation only. It must
            // never leak back into self/physics, including the editable Y axis.
            return out.set(0, 0, 0);
        }
        out.copy(this._appliedMoveVelocity);
        out.y = this._totalVelocity.y;
        return out;
    }

    getCameraMotionState() {
        return this._cameraMotionState;
    }

    /** Стабильная read-only проекция направлений для World Map actor proxy. */
    fillMapActorDirections(heading: Vector3, control: Vector3, camera: Vector3) {
        heading.copy(this._locomotionForward);
        if (this._usesDirectionalCamera3D()) {
            control.copy(this._directionalSteeringForward);
            camera.copy(this._directionalViewForward);
        } else {
            control.copy(this._locomotionForward);
            camera.copy(this._locomotionControlFrame.viewForward);
        }
    }

    getAnimationState() {
        return this._animationState;
    }

    getAnimationRuntime() {
        return this._animationRuntime;
    }

    setEnergyActionPort(input: HeroEnergyActionInput) {
        this._energyActionPort = resolveHeroEnergyActionPort(input);
    }

    getBoostEventSnapshot(): HeroBoostEventSnapshot {
        return this._boostEventSnapshot;
    }

    getMotionSignalRuntime() {
        return this._speedInfoRuntime;
    }

    getHudState(): HeroMotionHudState {
        const now = Date.now();
        const poweredFlight = this._canPoweredFlight();
        const diveEnabled = this.conf.fall.dive_enabled !== false;
        const boostSpeed = Math.max(0, this._appliedMoveVelocity.length());
        const boostReadyK = this._getBoostReadyK();
        const boostActive = this._isBoostActive();
        const boostLaunchAllowed = this._isBoostReady();
        const readyThreshold = Math.max(0, Math.min(1, this.conf.boost.ready_k));
        const jumpWindowMs = Math.max(0.01, this.conf.jump.jump_2_window_t) * 1000;
        const inJumpWindow = now >= this._lastJumpPressTime
            && now - this._lastJumpPressTime <= jumpWindowMs;
        const airRepeatMs = Math.max(0.01, this.conf.jump.air_repeat_t) * 1000;
        const primaryAvailable = this._isGrounded
            || (poweredFlight
                ? this._airLiftActive || inJumpWindow || now >= this._nextAirJumpAt
                : !this._airMobilityConsumedSinceLanding);
        const primaryProgress = primaryAvailable
            ? 1
            : poweredFlight
                ? Math.max(0, Math.min(1, 1 - (this._nextAirJumpAt - now) / airRepeatMs))
                : 0;
        const primaryKind = this._isGrounded
            ? poweredFlight ? "takeoff" as const : "jump" as const
            : this._airLiftActive || this._airLiftHeld
                ? "ascend" as const
                : "double_jump" as const;

        return {
            boostVisible: boostActive || boostReadyK > 0.05,
            boostReady: boostReadyK >= readyThreshold,
            boostLaunchAllowed,
            boostReadyK,
            boostActive,
            boostCurveK: Math.max(0, Math.min(1, this._boostCurveK)),
            boostMultiplier: this._getBoostK(),
            boostSpeed,
            actions: {
                primary: {
                    kind: primaryKind,
                    supported: true,
                    available: primaryAvailable,
                    active: this._airLiftHeld || this._airLiftActive,
                    progress: primaryProgress,
                },
                dive: {
                    supported: true,
                    available: diveEnabled && !this._isGrounded,
                    active: this._diveHeld,
                    progress: Math.max(0, Math.min(1, this._divePhaseK)),
                },
                boost: {
                    supported: true,
                    available: boostLaunchAllowed && !boostActive,
                    active: boostActive,
                    progress: boostReadyK,
                },
            },
        };
    }

    getMotionDebugVectors() {
        return this._debugVectorList.filter((item) => this._isMotionDebugVectorVisible(item));
    }

    /**
     * Стабильный полный список физических motion-векторов для общего debug host.
     * Канальную видимость применяет provider/stage; список и Vector3 не аллоцируются
     * на кадр и не содержат display `vec_scale`.
     */
    getMotionDebugVectorList() {
        return this._debugVectorList;
    }

    getMotionDebugVectorProgress() {
        return this._debugVectorProgress;
    }

    getMotionDebugGaugeState() {
        return this._debugGaugeState;
    }

    getTerrainApproachDebugState() {
        return this._terrainApproachPlanner.state;
    }

    private _isMotionDebugVectorVisible(item: HeroMotionDebugVector) {
        switch (item.group) {
            case "start":
                return this.conf.debug.motion_start !== false;
            case "cruise":
                return this.conf.debug.motion_cruise !== false;
            case "jump":
                if (this.conf.debug.motion_jump === false) return false;
                if (item.key === "jump") {
                    return this.conf.debug.motion_jump_channels.jump !== false;
                }
                if (item.key === "jump_camera") {
                    return this.conf.debug.motion_jump_channels.jump_camera !== false;
                }
                return true;
            case "dive":
                return this.conf.debug.motion_dive !== false;
            case "glide":
                return this.conf.debug.motion_glide !== false;
            default:
                return true;
        }
    }

    getFieldDebugFocusState() {
        if (!this.surfaceAvailability.available) return null;
        this._updateFieldDebugVectors();
        this._fieldDebugFocusState.mode = this.conf.field.controller;
        return this._fieldDebugFocusState;
    }

    prepareFrame({
        heroPos,
        world,
        controlFrame,
        delta,
        inputDir,
        manualDiveHeld,
        inputSource,
        hasShift,
        inputPulse,
    }: HeroMotionPrepareArgs) {
        // До первого surface/contact solve grounded ещё неизвестен. Не потребляем
        // edge-команды в этом кадре: Keyboard хранит pulse id, поэтому на следующем
        // кадре тот же Space корректно станет наземным Start, а не Air Lift.
        const inputReady = this._inputContactReady;
        const placementActive = this._worldPlacement.pinActive;
        const frameInputDir = inputReady && !placementActive
            ? inputDir
            : this._startupNeutralInput.set(0, 0, 0);
        const frameHasShift = inputReady && !placementActive && hasShift;
        this.surfaceAvailability.available = hasHeroSurface(world);
        this.surfaceAvailability.reason = this.surfaceAvailability.available
            ? null
            : world.surface.unavailableReason;
        this._fieldInfoRuntime.surface_available = this.surfaceAvailability.available ? 1 : 0;
        this._prepareDebugTravelFrame(delta, world);
        this._manualDiveHeld = inputReady && !placementActive && manualDiveHeld;
        this._inputSource = inputReady && !placementActive ? inputSource : "NONE";
        const reverseBrakeInput = this._isFlightReverseBrakeInput(frameInputDir, frameHasShift);
        // Ctrl/down — общий airborne Dive без обязательного Shift. Только
        // Landing Assist и остальные landing/capture-системы powered-only.
        this._landingCommand = frameInputDir.y < -0.001;
        // Dive и Landing Assist — независимые функции: каждая гейтится своим enable.
        this._diveHeld = !this._isGrounded
            && this._landingCommand
            && this.conf.fall.dive_enabled !== false;
        this._landAssistActive = this._landingCommand
            && this._canPoweredFlight()
            && this.surfaceAvailability.available
            && heroUsesSpaceField(this.conf)
            && this.conf.landing.assist_enabled !== false
            && Math.max(0, Number(this._fieldInfoRuntime.phi) || 0) <= this.conf.landing.height_range.max;
        this._airLiftHeld = this._canPoweredFlight() && frameInputDir.y > 0.001;
        if (inputReady && !placementActive) {
            this._handleJumpInput(inputPulse);
            this._consumeBoostInput(inputPulse, heroPos, reverseBrakeInput);
            this._prepareMovementFrame(frameInputDir, frameHasShift);
        }
        this._animationInputDir.copy(frameInputDir);
        this._animationHasShift = frameHasShift;
        const editorVelocity = placementActive
            ? this._worldPlacement.dragVelocity
            : this._debugTravelQueue.frameActive
                ? this._debugTravelQueue.frameVelocity
                : null;
        if (editorVelocity) {
            const localX = editorVelocity.dot(controlFrame.right);
            const localZ = editorVelocity.dot(controlFrame.forward);
            const inputScale = Math.max(0.000001, Math.abs(localX), Math.abs(localZ));
            this._animationInputDir.set(localX / inputScale, 0, localZ / inputScale);
            this._animationHasShift = editorVelocity.lengthSq() > 0.000001;
        }
        this._updateCameraControlIntent(controlFrame, frameInputDir, frameHasShift, delta);
        this._takeoffAnimTime = Math.max(0, this._takeoffAnimTime - Math.max(0, delta));
        this._airImpulseAnimTime = Math.max(0, this._airImpulseAnimTime - Math.max(0, delta));
        this._groundJumpVisualTime = Math.max(0, this._groundJumpVisualTime - Math.max(0, delta));

        const substeps = this._planPhysicsSubsteps(
            world,
            controlFrame,
            frameInputDir,
            frameHasShift,
            delta,
        );
        this._terrainApproachPlanPending = true;
        this._terrainApproachFrameDelta = substeps.simulatedDelta;
        world.beginSamplingFrame(substeps.simulatedDelta);
        try {
            for (let step = 0; step < substeps.steps; step++) {
                world.setSamplingProgress((step + 1) / substeps.steps);
                this._stepSimulation({
                    heroPos,
                    world,
                    controlFrame,
                    inputDir: frameInputDir,
                    hasShift: frameHasShift,
                    delta: substeps.stepDelta,
                });
            }
        } finally {
            // Render and every later CPU client must observe the exact final
            // frame phase even if a physics step throws during development.
            world.endSamplingFrame();
        }

        this._inputContactReady = true;
    }

    finishFrame({ heroPos, delta }: HeroMotionFinishArgs): HeroMotionFrameState {
        this._lastFrameDelta = Math.max(0, delta);
        const fieldSample = this._surfaceFieldSample;
        const intersection = fieldSample.boundary_point;
        const normal = fieldSample.normal;
        const surfaceHeight = intersection.y;

        const fieldEnabled = this.surfaceAvailability.available && heroUsesSpaceField(this.conf);
        this._surfaceAlign.updateTilt({
            normal: fieldEnabled ? normal : this._surfaceAlign.worldUp,
            surfaceHeight,
            heroY: heroPos.y,
            delta,
            isGrounded: this._isGrounded,
            alignH: this._readNumber(this.conf.surface?.align_h, 0.7),
        });
        this._syncSpeedInfoRuntime();
        this._updateProceduralPose(delta);
        this._updateDebugVectors();
        this._updateAnimationState(delta);
        this._worldPlacement.completeFrame(delta);

        return {
            intersection,
            normal,
        };
    }

    private _stepSimulation({ heroPos, world, controlFrame, inputDir, hasShift, delta }: HeroMotionStepArgs) {
        if (this._worldPlacement.pinActive) {
            // Placement owns XYZ absolutely. Solvers still sample the target so
            // contact/pressure stay current, but no physical/world-scroll step
            // can be derived from the placement delta.
            this._zeroPlacementPhysicalVelocities();
            heroPos.copy(this._worldPlacement.target);
            if (!this.surfaceAvailability.available) {
                this._stepUnavailableSurface(heroPos, delta);
                this._applyPlacementPin(heroPos);
                return;
            }
            let placementFieldSample = this._sampleSurfaceField(heroPos, world);
            const placementGrounded = this._resolveCurrentStepGrounded(
                placementFieldSample,
                delta,
            );
            this._isGrounded = placementGrounded;
            this._updateVerticalMotion(
                heroPos,
                delta,
                placementGrounded,
                this._stepSurfaceVerticalSpeed,
            );
            if (
                this._closedSolidFieldSource
                && this._closedSolidFieldSource.isSolidFieldActive?.() !== false
            ) {
                placementFieldSample = this._sampleSurfaceField(heroPos, world);
            } else {
                refreshSurfaceFieldDistance(placementFieldSample, heroPos.y);
            }
            this._resolveFieldContact(heroPos, world, placementFieldSample, delta);
            this._applyPlacementPin(heroPos);
            return;
        }

        this._advanceBoost(delta);
        this._updateMovementVelocity(world, controlFrame, inputDir, hasShift, delta);
        this._composeRuntimeMovement(world);
        if (this._terrainApproachPlanPending) {
            this._updateTerrainApproachPlan(heroPos, world);
            this._terrainApproachPlanPending = false;
        }
        this._applyTerrainApproachGuidance(delta);

        this._tmpMoveStep.copy(this._appliedMoveVelocity).multiplyScalar(delta);
        if (this._tmpMoveStep.lengthSq() > 0.0000001) {
            if (this.conf.move.world_motion === "WORLD_SCROLL") {
                world.applyWorldScroll(this._tmpMoveStep);
            } else {
                heroPos.add(this._tmpMoveStep);
            }
        }

        if (!this.surfaceAvailability.available) {
            this._stepUnavailableSurface(heroPos, delta);
            this._applyPlacementPin(heroPos);
            return;
        }

        let fieldSample = this._sampleSurfaceField(heroPos, world);
        const stepGrounded = this._resolveCurrentStepGrounded(fieldSample, delta);
        this._isGrounded = stepGrounded;
        this._updateVerticalMotion(heroPos, delta, stepGrounded, this._stepSurfaceVerticalSpeed);
        if (
            this._closedSolidFieldSource
            && this._closedSolidFieldSource.isSolidFieldActive?.() !== false
        ) {
            fieldSample = this._sampleSurfaceField(heroPos, world);
        } else {
            refreshSurfaceFieldDistance(fieldSample, heroPos.y);
        }
        this._resolveFieldContact(heroPos, world, fieldSample, delta);
        this._applyPlacementPin(heroPos);
    }

    /** XYZ pin after every solver substep; placement never accumulates motion. */
    private _applyPlacementPin(heroPos: Vector3) {
        if (!this._worldPlacement.pin(heroPos)) return;
        this._zeroPlacementPhysicalVelocities();
    }

    private _zeroPlacementPhysicalVelocities() {
        this._desiredMoveVelocity.set(0, 0, 0);
        this._directionalDesiredVelocity.set(0, 0, 0);
        this._moveVelocity.set(0, 0, 0);
        this._inertiaVelocity.set(0, 0, 0);
        this._appliedMoveVelocity.set(0, 0, 0);
        this._effectiveMoveVelocity.set(0, 0, 0);
        this._verticalVelocity = 0;
        this._preContactVerticalVelocity = 0;
        this._lastJumpLiftV = 0;
    }

    private _stopPhysicalMotionForPlacement() {
        this._zeroPlacementPhysicalVelocities();
        this._flightImpulses.length = 0;
        this._clearAirLiftJump();
        this._lastAirLiftV = 0;
        this._lastAirLiftTotalV = 0;
        this._jumpMotionK = 0;
        this._jumpPhaseK = 0;
        this._doubleJumpPhaseK = 0;
        this._divePhaseK = 0;
        this._fallPhaseK = 0;
        this._diveHeld = false;
        this._manualDiveHeld = false;
        this._landingCommand = false;
        this._landAssistActive = false;
        this._cameraControlViewY = 0;
        this._cameraControlInputY = 0;
        this._cameraControlInputZ = 0;
        this._cameraControlTargetVertical = 0;
        this._cameraControlFallGuardK = 0;
        this._cameraPitchIntent = 0;
        this._verticalIntent = 0;
        this._resetDirectionalCamera3DRuntime();
        this._takeoffCruiseActive = false;
        this._startTime = Infinity;
        this._cruiseT = 0;
        this._cruiseHasInput = false;
        this._boostElapsed = Infinity;
        this._boostCurveK = 0;
        this._boostReleaseElapsed = Infinity;
        this._boostReleaseStartK = 0;
        this._terrainApproachPlanner.reset();
        this._terrainApproachPlanPending = false;
        this._terrainApproachFrameDelta = 0;
        this._terrainApproachEnergyError = 0;
    }

    private _sampleSurfaceField(heroPos: Vector3, world: HeroWorldMotionContext) {
        const worldField = world.surface.worldField!;
        const boundaryY = this._surfaceAlign.sampleWorldField(worldField, heroPos);
        const profile = this._getSurfaceFieldProfile();
        const fieldSample = sampleSurfaceField(
            worldField,
            heroPos,
            profile,
            this._surfaceFieldSample,
            boundaryY,
            this._surfaceAlign.normal,
        );
		const groundBoundaryY = fieldSample.boundary_point.y;
        this._surfaceFieldUsesClosedSolid = composeClosedSolidField(
            this._closedSolidFieldSource,
            heroPos,
            profile,
            fieldSample,
            this._closedSolidSample,
        );
        fieldSample.flow_v.multiplyScalar(this._surfaceSamplingTimeScale);
        this._surfaceFlowVelocity.copy(fieldSample.flow_v);
        this._getSurfaceSamplingVelocity(world);
        this._lastGravityVector.copy(fieldSample.gravity_v);
        this._lastInteractionSurfaceHeight = this._surfaceFieldUsesClosedSolid
			&& fieldSample.boundary_kind !== "solid_top"
			? groundBoundaryY
			: fieldSample.boundary_point.y;
        const supportsVerticalRide = fieldSample.boundary_kind === "height"
            || fieldSample.boundary_kind === "solid_top";
        this._stepSurfaceVerticalSpeed = heroUsesArcadeFieldSolver(this.conf)
            && supportsVerticalRide
            ? computeArcadeSurfaceVerticalSpeed(
                fieldSample.normal,
                this._getArcadeFieldMotionVelocity(),
            )
            : 0;
        return fieldSample;
    }

    private _stepUnavailableSurface(heroPos: Vector3, delta: number) {
        const profile = this._getSurfaceFieldProfile();
        const sample = this._surfaceFieldSample;
        sample.phi = 0;
        sample.distance_mode = "height";
        sample.boundary_kind = "height";
        sample.boundary_point.copy(heroPos);
        sample.normal.copy(this._surfaceAlign.worldUp);
        sample.flow_v.set(0, 0, 0);
        sample.gravity_v.set(0, 0, 0);
        sample.field_h = Math.max(0.0001, profile.field_h);
        sample.field_curve_mode = profile.field_curve_mode;
        sample.field_curve = profile.field_curve;
        sample.field_w = 0;
        sample.near_h = Math.max(0.0001, profile.near_h);
        sample.boundary_w = 0;
        sample.hold_k = 0;
        sample.hold_target_phi = 0;
        sample.flow_k = 0;
        sample.block_k = 0;
        sample.soft_depth = 0;
        sample.stick_k = 0;
        sample.drag_k = 0;
        sample.friction_k = 0;

        this._surfaceFieldUsesClosedSolid = false;
        this._lastInteractionSurfaceHeight = Number.NaN;
        this._surfaceAlign.normal.copy(this._surfaceAlign.worldUp);
        this._surfaceFlowVelocity.set(0, 0, 0);
        this._surfaceSamplingVelocity.set(0, 0, 0);
        this._stepSurfaceVerticalSpeed = 0;
        this._isGrounded = false;
        this._updateVerticalMotion(heroPos, delta, false, 0);
        clearNearFieldResponseState(this._contactState, 0);
        clearArcadeFlowDebugState(this._arcadeFlowDebug);
        this._arcadeRideActive = false;
        this._lastGravityVector.copy(profile.gravity_v);
        this._lastPenetrationAccel.set(0, 0, 0);
        this._lastHoldAccel.set(0, 0, 0);
        this._lastFieldFlowAccel.set(0, 0, 0);
        this._lastFieldNormalAccel.set(0, 0, 0);
        this._lastBoundaryAccel.set(0, 0, 0);
        this._lastStickAccel.set(0, 0, 0);
        this._lastSlopeAccel.set(0, 0, 0);
        this._lastContactNormalAccel.set(0, 0, 0);
        this._lastContactTangentAccel.set(0, 0, 0);
        this._fieldInfoRuntime.phi = 0;
        this._fieldInfoRuntime.target_phi = 0;
        this._fieldInfoRuntime.field_d = 0;
        this._fieldInfoRuntime.field_w = 0;
        this._fieldInfoRuntime.flow_w = 0;
        this._fieldInfoRuntime.normal_w = 0;
        this._fieldInfoRuntime.boundary_w = 0;
        this._fieldInfoRuntime.hold_acc = 0;
        this._fieldInfoRuntime.flow_acc = 0;
        this._fieldInfoRuntime.speed = 0;
        this._fieldInfoRuntime.speed_w = 0;
        this._fieldInfoRuntime.capture_w = 0;
        this._fieldInfoRuntime.support_acc = 0;
        this._fieldInfoRuntime.layer_acc = 0;
        this._fieldInfoRuntime.follow_acc = 0;
        this._fieldInfoRuntime.surface_v_y = 0;
        this._fieldInfoRuntime.slope_acc = 0;
    }

    private _resolveCurrentStepGrounded(fieldSample: FieldSample, delta: number) {
        if (!heroUsesSpaceField(this.conf)) return false;
        if (!heroUsesArcadeFieldSolver(this.conf)) return this._isGrounded;
        if (
            fieldSample.boundary_kind === "solid_side"
            || fieldSample.boundary_kind === "solid_bottom"
        ) return false;

        const arcade = this.conf.field.arcade;
        return resolveArcadeSurfaceSupport({
            previousGrounded: this._isGrounded,
            supportLocked: this._launchContactLocked,
            field: fieldSample,
            surface: arcade.surface,
            verticalVelocity: this._verticalVelocity,
            surfaceVerticalSpeed: this._stepSurfaceVerticalSpeed,
            delta,
        });
    }

    private _planPhysicsSubsteps(
        world: HeroWorldMotionContext,
        controlFrame: HeroMotionControlFrame,
        inputDir: Vector3,
        hasShift: boolean,
        delta: number,
    ) {
        this._surfaceSamplingTimeScale = world.getSamplingTimeScale(delta);
        const surfaceFlow = this._getSurfaceSamplingVelocity(world);
        const environment = this._sampleEnvironmentVelocity();
        const fieldResponseK = heroUsesSpaceField(this.conf) ? 1 : 0;
        const currentRelativeSpeed = Math.hypot(
            this._appliedMoveVelocity.x + (surfaceFlow.x + environment.x) * fieldResponseK,
            this._verticalVelocity + environment.y * fieldResponseK,
            this._appliedMoveVelocity.z + (surfaceFlow.z + environment.z) * fieldResponseK,
        );
        const activeBoostPeak = Number.isFinite(this._boostElapsed)
            ? Math.max(1, this.conf.boost.speed_mul)
            : Math.max(1, this._getBoostK());
        const desired = this._calcDesiredMoveVelocity(controlFrame, inputDir, hasShift);
        const desiredLength = Math.hypot(desired.x, desired.z);
        const targetSelfSpeed = desiredLength > 0.000001
            ? Math.max(0, this.conf.motion.cruise.max_speed) * activeBoostPeak
            : 0;
        const targetScale = targetSelfSpeed / Math.max(0.000001, desiredLength);
        const targetVerticalSpeed = this._usesVerticalFlightControl()
            ? Math.max(Math.abs(this._verticalVelocity), Math.max(0, this.conf.motion.control.vertical_power))
            : Math.abs(this._verticalVelocity);
        const targetRelativeSpeed = this._debugTravelQueue.frameActive
            ? Math.hypot(
                this._debugTravelQueue.frameVelocity.x
                    + (surfaceFlow.x + environment.x) * fieldResponseK,
                targetVerticalSpeed + environment.y * fieldResponseK,
                this._debugTravelQueue.frameVelocity.z
                    + (surfaceFlow.z + environment.z) * fieldResponseK,
            )
            : Math.hypot(
                desired.x * targetScale + (surfaceFlow.x + environment.x) * fieldResponseK,
                targetVerticalSpeed + environment.y * fieldResponseK,
                desired.z * targetScale + (surfaceFlow.z + environment.z) * fieldResponseK,
            );
        const relativeSpeed = Math.max(currentRelativeSpeed, targetRelativeSpeed);
        const terrainSampleSpacing = world.surface.getSampleSpacing();
        const islandSampleSpacing = this._closedSolidFieldSource?.isSolidFieldActive?.() !== false
            ? this._closedSolidFieldSource?.getCollisionSampleSpacing?.()
            : undefined;
        const sampleSpacing = Number.isFinite(islandSampleSpacing)
            ? Math.min(terrainSampleSpacing, Math.max(0.0001, islandSampleSpacing as number))
            : terrainSampleSpacing;
        return planHeroMotionSubsteps({
            delta,
            relativeSpeed,
            sampleSpacing,
        });
    }

    private _updateTerrainApproachPlan(heroPos: Vector3, world: HeroWorldMotionContext) {
        const worldField = world.surface.worldField;
        if (!this.surfaceAvailability.available || !worldField || !heroUsesSpaceField(this.conf)) {
            this._terrainApproachPlanner.reset();
            this._terrainApproachEnergyError = 0;
            return;
        }
        const approach = this.conf.motion.glide.terrain_approach;
        const horizontalSpeed = Math.hypot(
            this._appliedMoveVelocity.x,
            this._appliedMoveVelocity.z,
        );
        const flightSpeed = Math.hypot(horizontalSpeed, this._verticalVelocity);
        const blockReason = getSurfaceApproachBlockReason({
            enabled: approach.enable,
            canGlide: this._canGlide(),
            landingAssistActive: this._landAssistActive,
            grounded: this._isGrounded,
            hasFlightImpulse: this._flightImpulses.length > 0,
            airLiftActive: this._airLiftActive || this._airLiftSeedActive,
            manualDiveHeld: this._manualDiveHeld,
            diveHeld: this._diveHeld,
            verticalVelocity: this._verticalVelocity,
            speed: flightSpeed,
            minSpeed: Math.max(0.05, this.conf.motion.cruise.base_speed),
        });
        const guidanceEnabled = blockReason === "none";
        const debugForecastEnabled = this.conf.debug.motion === true
            && this.conf.debug.motion_terrain_approach === true;
        const forceSample = sampleHeroVerticalForces(this.conf, {
            delta: this._terrainApproachFrameDelta,
            grounded: false,
            diveHeld: this._diveHeld,
            flightMotionSpeed: horizontalSpeed,
            verticalVelocity: this._verticalVelocity,
            diveHeldTime: this._diveHeldTime,
            terrainApproachK: guidanceEnabled
                ? this._terrainApproachPlanner.state.approachK
                : 0,
        }, this._terrainApproachForceSample);
        const sampleSpacing = world.surface.getSampleSpacing();
        this._terrainApproachRelativeVelocity
            .copy(this._appliedMoveVelocity)
            .add(this._surfaceSamplingVelocity)
            .add(this._environmentVelocity);
        this._terrainApproachRelativeVelocity.y = 0;

        this._terrainApproachPlanner.update({
            forecastEnabled: debugForecastEnabled || guidanceEnabled,
            guidanceEnabled,
            guidanceBlockReason: blockReason,
            position: heroPos,
            selfHorizontalVelocity: this._appliedMoveVelocity,
            relativeHorizontalVelocity: this._terrainApproachRelativeVelocity,
            fallbackForward: this._locomotionForward,
            verticalVelocity: this._verticalVelocity,
            verticalBaseAcceleration: forceSample.forecastBaseAcceleration,
            verticalDragK: forceSample.forecastDragK,
            clearance: approach.clearance_h,
            curveStrength: approach.curve_strength,
            sampleSpacing,
            // A dive can exchange downward speed for an uphill trajectory in
            // every Glide-capable profile. This is steering, not powered lift.
            allowClimb: true,
            delta: this._terrainApproachFrameDelta,
            sampler: worldField,
        });
    }

    private _applyTerrainApproachGuidance(delta: number) {
        const state = this._terrainApproachPlanner.state;
        if (!state.active || state.approachK <= 0.0001) {
            this._terrainApproachEnergyError = 0;
            return;
        }

        const speedBefore = Math.hypot(
            this._appliedMoveVelocity.x,
            this._verticalVelocity,
            this._appliedMoveVelocity.z,
        );
        rotateVelocityTowardSurfacePath(
            this._appliedMoveVelocity,
            this._verticalVelocity,
            state.forward,
            state.targetAngle,
            this.conf.motion.glide.terrain_approach.curve_strength,
            state.approachK,
            delta,
            this._terrainApproachRotatedVelocity,
        );
        this._appliedMoveVelocity.set(
            this._terrainApproachRotatedVelocity.x,
            0,
            this._terrainApproachRotatedVelocity.z,
        );
        this._verticalVelocity = this._terrainApproachRotatedVelocity.y;
        this._inertiaVelocity.set(
            this._appliedMoveVelocity.x - this._moveVelocity.x,
            0,
            this._appliedMoveVelocity.z - this._moveVelocity.z,
        );
        this._rebuildEffectiveVelocity(
            this._appliedMoveVelocity,
            this._effectiveMoveVelocity,
            this._surfaceFlowVelocity,
            this._environmentVelocity,
        );

        const speedAfter = Math.hypot(
            this._appliedMoveVelocity.x,
            this._verticalVelocity,
            this._appliedMoveVelocity.z,
        );
        this._terrainApproachEnergyError = speedBefore > 0.000001
            ? (speedAfter - speedBefore) / speedBefore
            : 0;
    }

    getGrassInteractionState(heroPos: Vector3) {
        // dpos в конфиге — уже нормализованный Vector3, читаем без копии
        const dpos = this.conf.interaction.dpos;
        this._interactionState.forward.set(
            Math.sin(this._proceduralPose.yaw),
            0,
            Math.cos(this._proceduralPose.yaw),
        );

        if (this._interactionState.forward.lengthSq() <= 0.000001) {
            this._interactionState.forward.set(0, 0, 1);
        } else {
            this._interactionState.forward.normalize();
        }

        this._interactionState.up.copy(this.surfaceUp);
        if (this._interactionState.up.lengthSq() <= 0.000001) {
            this._interactionState.up.set(0, 1, 0);
        } else {
            this._interactionState.up.normalize();
        }

        this._interactionRight.crossVectors(
            this._interactionState.up,
            this._interactionState.forward,
        );
        if (this._interactionRight.lengthSq() <= 0.000001) {
            this._interactionRight.set(1, 0, 0);
        } else {
            this._interactionRight.normalize();
        }

        // Canonical позиция — до наложения contact-offset (dpos/contactOffset):
        // презентационный Grid Anchor не должен вращаться вместе с yaw героя.
        this._interactionState.heroWorldPosition?.copy(heroPos);
        this._interactionState.position.copy(heroPos)
            .addScaledVector(this._interactionRight, dpos.x)
            .addScaledVector(this._interactionState.up, dpos.y)
            .addScaledVector(this._interactionState.forward, dpos.z);
        this._interactionState.heightAboveSurface = Number.isFinite(this._lastInteractionSurfaceHeight)
            ? Math.max(0, this._interactionState.position.y - this._lastInteractionSurfaceHeight)
            : Number.POSITIVE_INFINITY;

        return this._interactionState;
    }

    private _createDefaultConfig(): HeroMotionConfig {
        return createHeroMotionDefaultConfig();
    }

    private _applyConfig(source: any) {
        applyHeroMotionConfig(this.conf, source);
    }

    private _normalizeConfigInPlace() {
        normalizeHeroMotionConfigInPlace(this.conf);
    }

    private _readNumber(value: unknown, fallback: number) {
        return readHeroMotionNumber(value, fallback);
    }

    private _saveConfig() {
        options.Set("confHero", this.conf);
    }

    private _handleJumpInput(inputPulse: HeroInputPulseState) {
        if (inputPulse.takeoffPressId === this._lastTakeoffPressId) return;
        this._lastTakeoffPressId = inputPulse.takeoffPressId;
        this._lastJumpRequestTime = Number(inputPulse.takeoffPressTime) || Date.now();

        // Space по умолчанию работает без Shift; совместимость через jump.requires_shift.
        if (this.conf.jump.requires_shift && !inputPulse.takeoffPressWithShift) return;

        // Enable-гейты фаз: выключенный Jump не даёт воздушных импульсов;
        // с земли команда идёт дальше, только если включён Jump или Start/Takeoff.
        if (!this._isGrounded && this.conf.jump.enabled === false) return;
        if (
            this._isGrounded
            && this.conf.jump.enabled === false
            && this.conf.motion.start.enabled === false
        ) return;

        const pressTime = Number(inputPulse.takeoffPressTime) || Date.now();
        const jumpWindowMs = Math.max(0.01, this.conf.jump.jump_2_window_t) * 1000;
        const inJumpWindow = pressTime > this._lastJumpPressTime
            && pressTime - this._lastJumpPressTime <= jumpWindowMs;
        this._lastJumpPressTime = pressTime;

        if (this._isGrounded) {
            this._startTakeoff(pressTime);
            return;
        }

        if (!this._canPoweredFlight()) {
            if (this._airMobilityConsumedSinceLanding) return;
            this._pushJumpImpulse(
                this.conf.jump.jump_2_h,
                "air",
                this.conf.jump.jump_2_curve,
            );
            this._airImpulseAnimTime = Math.max(this._airImpulseAnimTime, 0.55);
            this._jumpCount += 1;
            this._airMobilityConsumedSinceLanding = true;
            return;
        }

        if (this.conf.jump.air_lift_enable) {
            this._handleAirLiftJumpPress(pressTime, inJumpWindow);
            return;
        }

        if (pressTime < this._nextAirJumpAt) return;

        this._pushJumpImpulse(
            this.conf.jump.jump_2_h,
            "air",
            this.conf.jump.jump_2_curve,
        );
        this._airImpulseAnimTime = Math.max(this._airImpulseAnimTime, 0.55);
        this._jumpCount += 1;
        this._airMobilityConsumedSinceLanding = true;
        this._nextAirJumpAt = pressTime + this.conf.jump.air_repeat_t * 1000;
    }

    private _handleAirLiftJumpPress(pressTime: number, inJumpWindow: boolean) {
        if (this._airLiftActive) {
            this._bumpAirLiftKeepAlive();
            return;
        }

        const firstImpulseActive = this._flightImpulses.length > 0 || this._lastJumpLiftV > 0.0001;
        const canArmLift = this._airLiftSeedActive || firstImpulseActive;
        if (canArmLift) {
            this._activateAirLiftJump();
            this._bumpAirLiftKeepAlive();
            this._nextAirJumpAt = pressTime + this.conf.jump.air_repeat_t * 1000;
            return;
        }

        if (pressTime < this._nextAirJumpAt && !inJumpWindow) return;

        this._startAirLiftSeedImpulse(pressTime);
    }

    private _startAirLiftSeedImpulse(pressTime: number) {
        this._pushJumpImpulse(
            this.conf.jump.jump_2_h,
            "air",
            this.conf.jump.jump_2_curve,
        );
        this._airImpulseAnimTime = Math.max(this._airImpulseAnimTime, 0.55);
        this._jumpCount += 1;
        this._airMobilityConsumedSinceLanding = true;
        this._airLiftSeedActive = true;
        this._airLiftSeedGraceT = 0;
        this._airLiftKeepAliveT = 0;
        this._nextAirJumpAt = pressTime + this.conf.jump.air_repeat_t * 1000;
    }

    private _bumpAirLiftKeepAlive() {
        this._airLiftKeepAliveT = Math.max(
            this._airLiftKeepAliveT,
            Math.max(0.06, Math.min(0.22, this.conf.jump.air_repeat_t * 0.6)),
        );
    }

    // Двойное нажатие вперёд (KeyW/ArrowUp) включает boost как процедурный импульс:
    // множитель набирается и отдаётся по boost_curve, а не ступенькой.
    private _consumeBoostInput(inputPulse: HeroInputPulseState, heroPos: Vector3, releaseForBrake = false) {
        const explicitInputChanged = inputPulse.boostPressId !== this._lastBoostPressId;
        if (explicitInputChanged) {
            this._lastBoostPressId = inputPulse.boostPressId;
        }
        if (shouldStartBoostFromExplicitInput(explicitInputChanged, releaseForBrake)) {
            this._tryStartBoost(heroPos);
        }

        const forwardInputChanged = inputPulse.forwardPressId !== this._lastForwardPressId;
        if (forwardInputChanged) {
            this._lastForwardPressId = inputPulse.forwardPressId;
            const pressTime = Number(inputPulse.forwardPressTime) || Date.now();
            const doubleTapMs = Math.max(0.01, this.conf.boost.double_tap_t) * 1000;
            if (shouldStartBoostFromForwardDoubleTap(
                true,
                pressTime,
                this._lastForwardPressTime,
                doubleTapMs,
                releaseForBrake,
            )) {
                this._tryStartBoost(heroPos);
            }
            this._lastForwardPressTime = pressTime;
        }

        if (releaseForBrake) {
            // Явная остановка Shift+назад завершает активную фазу; остаточный множитель уходит мягко.
            const hasActiveBoost = this._boostCurveK > 0.001
                || Number.isFinite(this._boostElapsed)
                || Number.isFinite(this._boostCruiseHoldT);
            if (hasActiveBoost) {
                this._boostReleaseStartK = Math.max(0, Math.min(1, this._boostCurveK));
                this._boostReleaseElapsed = 0;
            } else {
                this._boostReleaseElapsed = Infinity;
                this._boostReleaseStartK = 0;
            }
            this._boostElapsed = Infinity;
            this._boostCruiseHoldT = Number.NaN;
        }
    }

    private _advanceBoost(delta: number) {
        const dt = Math.max(0, delta);
        const activeT = Math.max(0.01, this.conf.boost.active_t);
        this._advanceBoostEvent(dt);

        if (Number.isFinite(this._boostReleaseElapsed)) {
            const releaseT = Math.max(0.01, activeT * 0.4);
            this._boostReleaseElapsed = Math.min(releaseT, this._boostReleaseElapsed + dt);
            const releasePhase = Math.max(0, Math.min(1, this._boostReleaseElapsed / releaseT));
            this._boostCurveK = Math.max(0, this._boostReleaseStartK * (1 - releasePhase));
            if (this._boostCurveK < 0.001) {
                this._boostCurveK = 0;
            }
            if (this._boostReleaseElapsed >= releaseT) {
                this._boostReleaseElapsed = Infinity;
                this._boostReleaseStartK = 0;
            }
            return;
        }

        if (this._boostElapsed < activeT) {
            this._boostElapsed = Math.min(activeT, this._boostElapsed + dt);
            const phaseT = Math.max(0, Math.min(1, this._boostElapsed / activeT));
            const pulseT = phaseT <= 0.5
                ? phaseT * 2
                : (1 - phaseT) * 2;
            this._boostCurveK = Math.max(0, Math.min(1, evalCurve(this.conf.boost.boost_curve, pulseT)));
            if (this._boostElapsed >= activeT) {
                this._boostElapsed = Infinity;
            }
        } else {
            // Мягкий release остаточного множителя, если кривая закончилась не на нуле.
            const blend = 1 - Math.exp(-dt / 0.3);
            this._boostCurveK += (0 - this._boostCurveK) * blend;
            if (this._boostCurveK < 0.001) {
                this._boostCurveK = 0;
                this._boostCruiseHoldT = Number.NaN;
            }
        }
    }

    private _updateCameraControlIntent(controlFrame: HeroMotionControlFrame, inputDir: Vector3, hasShift: boolean, delta: number) {
        const control = this.conf.motion.control;
        this._syncCamera3DModelRuntime(control.camera_3d_model);
        this._speedInfoRuntime.control_mode = control.mode;
        this._speedInfoRuntime.control_model = control.camera_3d_model;
        this._speedInfoRuntime.control_source = controlFrame.source;
        if (control.camera_3d_model === "DIRECTIONAL") {
            this._updateDirectionalCamera3DIntent(controlFrame, inputDir, hasShift);
            return;
        }
        this._directionalViewForward.set(0, 0, 0);
        this._directionalSteeringForward.set(0, 0, 0);
        this._directionalDesiredVelocity.set(0, 0, 0);
        this._directionalControlActive = false;
        this._directionalTargetSpeed = 0;
        this._directionalTargetVerticalVelocity = 0;
        if (!this._usesVerticalFlightControl()) {
            this._cameraControlViewY = 0;
            this._cameraControlInputY = 0;
            this._cameraControlInputZ = 0;
            this._cameraControlTargetVertical = 0;
            this._cameraControlFallGuardK = 0;
            this._cameraPitchIntent = 0;
            this._verticalIntent = 0;
            return;
        }

        const viewY = Math.max(-1, Math.min(1, Number(controlFrame.viewForward?.y) || 0));
        const deadzone = Math.max(0, Math.min(0.95, control.vertical_deadzone));
        const pitchAmount = Math.max(0, (Math.abs(viewY) - deadzone) / Math.max(0.001, 1 - deadzone));
        const viewPitchIntent = Math.sign(viewY) * pitchAmount;
        const inputZ = Math.max(-1, Math.min(1, Number(inputDir.z) || 0));
        const inputY = Math.max(-1, Math.min(1, Number(inputDir.y) || 0));
        const forwardInput = Math.max(0, inputZ);
        const explicitVerticalCommand = Math.abs(inputY) > 0.001;
        let target = 0;
        const viewForwardAllowed = forwardInput > 0.001
            && !explicitVerticalCommand
            && (hasShift || this._takeoffCruiseActive);
        this._updateCameraControlFallGuard(delta);
        if (viewForwardAllowed) {
            let forwardVertical = forwardInput * viewPitchIntent * Math.max(0, control.view_forward_k);
            if (control.fall_guard_enable && forwardVertical > 0) {
                forwardVertical *= 1 - this._cameraControlFallGuardK * Math.max(0, Math.min(1, control.fall_guard_k));
            }
            target += forwardVertical;
        }
        target = Math.max(-1, Math.min(1, target));
        this._cameraControlViewY = viewY;
        this._cameraControlInputY = inputY;
        this._cameraControlInputZ = viewForwardAllowed ? inputZ : 0;
        this._cameraControlTargetVertical = target;
        const blend = 1 - Math.exp(-Math.max(0, delta) / Math.max(0.001, control.vertical_t));

        this._cameraPitchIntent += (target - this._cameraPitchIntent) * Math.max(0, Math.min(1, blend));
        this._verticalIntent = this._cameraPitchIntent;

        // Camera control не запускает Start/Takeoff сам: с земли стартует forward/Space,
        // в воздухе pitch камеры только задаёт вертикальную скорость.
    }

    private _syncCamera3DModelRuntime(model: HeroCamera3DModel) {
        if (this._runtimeCamera3DModel === model) return;
        this._runtimeCamera3DModel = model;
        this._cameraControlViewY = 0;
        this._cameraControlInputY = 0;
        this._cameraControlInputZ = 0;
        this._cameraControlTargetVertical = 0;
        this._cameraControlFallGuardK = 0;
        this._cameraPitchIntent = 0;
        this._verticalIntent = 0;
        this._resetDirectionalCamera3DRuntime();
    }

    private _resetDirectionalCamera3DRuntime() {
        this._directionalControlActive = false;
        this._directionalTargetSpeed = 0;
        this._directionalTargetVerticalVelocity = 0;
        this._directionalAppliedVerticalVelocity = 0;
        this._directionalVerticalActive = false;
        this._directionalDesiredVelocity.set(0, 0, 0);
        this._directionalSteeringForward.set(0, 0, 0);
        this._directionalViewForward.set(0, 0, 0);
        this._directionalSteeringSample.viewPitch = 0;
        this._directionalSteeringSample.inputK = 0;
        this._directionalSteeringSample.flightPitch = 0;
    }

    private _updateDirectionalCamera3DIntent(
        controlFrame: HeroMotionControlFrame,
        inputDir: Vector3,
        hasShift: boolean,
    ) {
        const control = this.conf.motion.control;
        const inputZ = Math.max(-1, Math.min(1, Number(inputDir.z) || 0));
        const inputY = Math.max(-1, Math.min(1, Number(inputDir.y) || 0));
        const forwardInput = Math.max(0, inputZ);
        const explicitVerticalCommand = Math.abs(inputY) > 0.001;
        const ownedVerticalAction = this._isGrounded
            || this._diveHeld
            || this._airLiftActive
            || this._airLiftSeedActive
            || this._flightImpulses.length > 0;
        const viewForwardAllowed = this._usesDirectionalCamera3D()
            && forwardInput > 0.001
            && !explicitVerticalCommand
            && !ownedVerticalAction
            && (hasShift || this._takeoffCruiseActive);

        sampleHeroCamera3DSteering(
            controlFrame.viewForward?.y,
            controlFrame.viewPitchMin,
            controlFrame.viewPitchMax,
            control.directional,
            this._directionalSteeringSample,
        );
        this._directionalViewForward.copy(controlFrame.viewForward);
        if (this._directionalViewForward.lengthSq() > 0.000001) {
            this._directionalViewForward.normalize();
        }
        this._directionalControlActive = viewForwardAllowed;
        this._cameraControlViewY = Math.max(-1, Math.min(1, Number(controlFrame.viewForward?.y) || 0));
        this._cameraControlInputY = inputY;
        this._cameraControlInputZ = viewForwardAllowed ? inputZ : 0;
        this._cameraControlTargetVertical = 0;
        this._cameraControlFallGuardK = 0;
        this._cameraPitchIntent = viewForwardAllowed
            ? this._directionalSteeringSample.inputK * forwardInput
            : 0;
        this._verticalIntent = 0;
    }

    private _updateCameraControlFallGuard(delta: number) {
        const control = this.conf.motion.control;
        const fallLimit = this._getCameraSelfSignalLimit();
        const relativeVerticalVelocity = this._getSurfaceRelativeVerticalVelocity();
        const fallVelocityK = !this._diveHeld && relativeVerticalVelocity < -0.0001
            ? Math.max(0, Math.min(1, -relativeVerticalVelocity / Math.max(0.001, fallLimit)))
            : 0;
        const target = control.fall_guard_enable
            ? Math.max(Math.max(0, Math.min(1, this._fallPhaseK)), fallVelocityK)
            : 0;
        const followTime = target > this._cameraControlFallGuardK
            ? Math.max(0.001, Math.min(control.vertical_t, control.fall_recover_t))
            : Math.max(0.001, control.fall_recover_t);
        const blend = 1 - Math.exp(-Math.max(0, delta) / followTime);
        this._cameraControlFallGuardK += (target - this._cameraControlFallGuardK) * Math.max(0, Math.min(1, blend));
        if (this._cameraControlFallGuardK <= 0.0001 && target <= 0.0001) {
            this._cameraControlFallGuardK = 0;
        }
    }

    // Итоговый множитель скорости: 1 + (speed_mul - 1) * curveK.
    private _getBoostK() {
        return 1 + (Math.max(1, this.conf.boost.speed_mul) - 1) * Math.max(0, Math.min(1, this._boostCurveK));
    }

    private _isBoostActive() {
        return Number.isFinite(this._boostElapsed) || this._boostCurveK > 0.02;
    }

    private _getBoostReadyK() {
        const speedK = heroMotionRangeT(Math.max(0, this._appliedMoveVelocity.length()), this.conf.boost.ready_speed);
        return Math.max(0, Math.min(1, Math.min(this._getCruiseK(), speedK)));
    }

    private _isMotionBoostReady() {
        if (this.conf.boost.requires_cruise_ready !== true) return true;
        return this._getBoostReadyK() >= Math.max(0, Math.min(1, this.conf.boost.ready_k));
    }

    private _isBoostReady() {
        return this._isMotionBoostReady()
            && this._energyActionPort.canPerform(HERO_ENERGY_ACTIONS.boost);
    }

    private _tryStartBoost(heroPos: Vector3) {
        if (this.conf.boost.enabled === false) return false;
        if (!this._isMotionBoostReady()) return false;
        // Два input pulse могут совпасть в одном проходе. Если запуск уже в t=0,
        // второй канал считается тем же стартом.
        if (this._boostElapsed === 0) return true;
        if (!this._energyActionPort.canPerform(HERO_ENERGY_ACTIONS.boost)) return false;
        if (!this._energyActionPort.tryConsume(HERO_ENERGY_ACTIONS.boost)) return false;
        this._boostElapsed = 0;
        this._boostReleaseElapsed = Infinity;
        this._boostReleaseStartK = 0;
        this._boostCruiseHoldT = this._cruiseT;
        this._beginBoostEvent(heroPos);
        return true;
    }

    private _beginBoostEvent(heroPos: Vector3) {
        const event = this._boostEventSnapshot;
        event.eventId = event.eventId >= Number.MAX_SAFE_INTEGER ? 1 : event.eventId + 1;
        event.active = true;
        event.origin.copy(heroPos);
        event.direction.copy(this._totalVelocity);
        if (event.direction.lengthSq() <= 0.0000001) {
            event.direction.copy(this._appliedMoveVelocity);
        }
        if (event.direction.lengthSq() <= 0.0000001) {
            event.direction.copy(this._locomotionForward);
        }
        event.direction.normalize();
        event.durationSeconds = Math.max(0.01, this.conf.boost.active_t);
        event.progress = 0;
        event.strength = Math.max(0, Math.min(4, Math.max(1, this.conf.boost.speed_mul) - 1));
    }

    private _advanceBoostEvent(delta: number) {
        const event = this._boostEventSnapshot;
        if (!event.active) return;
        event.progress = Math.max(0, Math.min(
            1,
            event.progress + Math.max(0, delta) / Math.max(0.01, event.durationSeconds),
        ));
        if (event.progress >= 1) event.active = false;
    }

    // Landing Assist больше не гасит горизонтальную скорость: Ctrl/down — это снижение.
    // Ручная остановка Bird живёт в reverse brake (Shift+назад).
    private _isLandAssistDescent() {
        return this._landAssistActive && this._isLandingBrakeZone();
    }

    private _isLandingBrakeZone() {
        if (!this.surfaceAvailability.available || !this._landAssistActive) return false;
        const height = Math.max(0, Number(this._fieldInfoRuntime.phi) || 0);
        return height <= this._getLandingBrakeHeight();
    }

    private _getLandingBrakeHeight() {
        return Math.max(0, this.conf.landing.height_range.max);
    }

    private _beginStartPhase() {
        this._locomotionState = "start";
        this._startTime = 0;
        this._cruiseT = 0;
        this._cruiseHasInput = false;
    }

    private _startTakeoff(pressTime: number) {
        const poweredFlight = this._canPoweredFlight();
        if (poweredFlight) {
            this._armLaunchHeading();
        }
        const horizontalSpeed = Math.hypot(this._appliedMoveVelocity.x, this._appliedMoveVelocity.z);
        const startsForwardCruise = poweredFlight
            && this.conf.motion.start.enabled !== false
            && horizontalSpeed <= 0.001;
        if (startsForwardCruise) {
            this._beginStartPhase();
        }
        if (this.conf.jump.enabled !== false) {
            this._pushJumpImpulse(
                this.conf.jump.jump_1_h,
                "start",
                this.conf.jump.jump_1_curve,
                this.conf.jump.jump_up_t,
            );
        }
        // ground_jump_visual_t держит takeoff-сигнал, чтобы jump/takeoff клип был виден от поверхности
        const takeoffSignalDuration = Math.max(
            this.conf.jump.ground_jump_visual_t,
            startsForwardCruise ? this.conf.motion.start.duration : 0,
        );
        this._takeoffAnimTime = Math.max(this._takeoffAnimTime, takeoffSignalDuration);
        this._groundJumpVisualTime = Math.max(this._groundJumpVisualTime, this.conf.jump.ground_jump_visual_t);
        this._isGrounded = false;
        this._launchContactLocked = true;
        this._launchSeparated = false;
        this._takeoffCruiseActive = startsForwardCruise;
        this._jumpCount = 1;
        this._airMobilityConsumedSinceLanding = false;
        if (poweredFlight && this.conf.jump.air_lift_enable) {
            this._airLiftSeedActive = true;
            this._airLiftSeedGraceT = 0;
            this._airLiftKeepAliveT = 0;
        }
        this._lastJumpPressTime = pressTime;
        this._nextAirJumpAt = pressTime + this.conf.jump.air_repeat_t * 1000;
    }

    private _armLaunchHeading() {
        this._launchHeadingActive = true;
        this._launchHeadingPending = true;
        this._launchHeading.copy(this._locomotionForward);
        this._launchHeadingSignal.set(0, 0, 0);
    }

    private _clearLaunchHeading() {
        this._launchHeadingActive = false;
        this._launchHeadingPending = false;
        this._launchHeadingSignal.set(0, 0, 0);
    }

    private _captureLaunchControlFrame(controlFrame: HeroMotionControlFrame) {
        if (!this._launchHeadingActive || !this._launchHeadingPending) return false;

        writeHorizontalControlAxes(
            controlFrame.forward,
            this._launchControlForward,
            this._launchControlRight,
        );
        this._launchHeading.copy(this._launchControlForward);
        this._launchHeadingPending = false;
        return true;
    }

    private _prepareLaunchHeading(
        controlFrame: HeroMotionControlFrame,
        inputDir: Vector3,
        hasShift: boolean,
        reverseBrakeInput: boolean,
    ) {
        const capturedNow = this._captureLaunchControlFrame(controlFrame);
        if (!this._launchHeadingActive || this._launchHeadingPending || reverseBrakeInput) return;
        if (!capturedNow && !this._isStartActive()) return;

        composeHorizontalControlIntent(
            this._launchHeadingCandidate,
            this._launchHorizontalControlFrame,
            {
                inputEnabled: hasShift,
                forwardInput: inputDir.z,
                sideInput: inputDir.x,
                preserveForwardOnSideOnly: this.conf.motion.control.mode === "FREE_ORBIT"
                    && this._moveVelocity.lengthSq() > 0.000001,
                isMoving: this._moveVelocity.lengthSq() > 0.000001,
            },
        );
        if (this._launchHeadingCandidate.lengthSq() <= 0.000001 && this._takeoffCruiseActive) {
            this._launchHeadingCandidate.copy(this._launchControlForward);
        }
        if (this._launchHeadingCandidate.lengthSq() > 0.000001) {
            this._launchHeading.copy(this._launchHeadingCandidate).normalize();
        }
    }

    private _getLaunchMotionForward(controlFrame: HeroMotionControlFrame) {
        return this._launchHeadingActive && !this._launchHeadingPending && this._isStartActive()
            ? this._launchControlForward
            : controlFrame.forward;
    }

    private _getLaunchHeadingSignal() {
        const yawEnterSpeed = Math.max(0.01, this._getAnimationIdleSpeed() * 0.25);
        const horizontalSpeed = Math.hypot(this._moveVelocity.x, this._moveVelocity.z);
        return this._launchHeadingSignal
            .copy(this._launchHeading)
            .multiplyScalar(Math.max(yawEnterSpeed + 0.001, horizontalSpeed));
    }

    private _updateLaunchHeadingRuntime() {
        if (!this._launchHeadingActive || this._launchHeadingPending || this._isStartActive()) return;

        const horizontalSpeed = Math.hypot(this._moveVelocity.x, this._moveVelocity.z);
        const yawEnterSpeed = Math.max(0.01, this._getAnimationIdleSpeed() * 0.25);
        if (horizontalSpeed > yawEnterSpeed) {
            const alignment = (
                this._moveVelocity.x * this._launchHeading.x
                + this._moveVelocity.z * this._launchHeading.z
            ) / horizontalSpeed;
            if (alignment >= Math.cos(0.2)) {
                this._clearLaunchHeading();
                return;
            }
        }

        if (this._takeoffAnimTime <= 0.0001) {
            this._clearLaunchHeading();
        }
    }

    private _pushJumpImpulse(
        amplitude: number,
        kind: HeroFlightImpulse["kind"] = "ground",
        curve: HeroFlightImpulse["curve"] = undefined,
        duration = this.conf.jump.jump_up_t,
    ) {
        this._emitCameraJumpEvent(kind ?? "ground", amplitude);
        this._flightImpulses.push({
            amplitude,
            duration: Math.max(0.01, duration),
            elapsed: 0,
            curve,
            kind,
        });
    }

    private _emitCameraJumpEvent(kind: HeroCameraJumpKind, amplitude: number) {
        const strengthBase = Math.max(0.001, this.conf.jump.jump_1_h, this.conf.jump.jump_2_h);
        this._cameraJumpEventId += 1;
        this._cameraJumpEventTime = Date.now();
        this._cameraJumpEventKind = kind;
        this._cameraJumpEventStrength = Math.max(0, Math.min(1, Math.abs(amplitude) / strengthBase));
    }

    private _activateAirLiftJump() {
        this._emitCameraJumpEvent("air", this.conf.jump.jump_2_h);
        const jumpLimit = Math.max(0.25, this.conf.jump.jump_2_h / Math.max(0.05, this.conf.jump.jump_up_t));
        const liftSpeed = Math.max(0, this.conf.jump.air_lift_speed);
        const liftT = Math.max(0.01, this.conf.jump.air_lift_t);
        const continuityV = Math.max(
            this._lastJumpLiftV,
            this._estimateActiveJumpImpulseVelocity(),
        );
        const continuityK = liftSpeed > 0.0001
            ? Math.max(0, Math.min(0.95, continuityV / liftSpeed))
            : 0;
        this._airLiftSeedActive = false;
        this._airLiftSeedGraceT = 0;
        this._airLiftActive = true;
        this._airLiftElapsed = liftT * continuityK;
        this._airLiftCurveK = evalCurve(this.conf.jump.air_lift_curve, continuityK);
        this._airLiftVisualK = 1;
        this._airLiftReleaseElapsed = Infinity;
        this._airLiftReleaseFrom = 1;
        this._airLiftBridgeV = Math.max(0, continuityV);
        this._airLiftCameraHoldV = Math.max(
            jumpLimit,
            liftSpeed,
            this._lastJumpLiftV,
        );
        this._airImpulseAnimTime = Math.max(this._airImpulseAnimTime, 0.55);
        this._jumpCount += 1;
        this._airMobilityConsumedSinceLanding = true;
    }

    private _estimateActiveJumpImpulseVelocity() {
        let velocity = 0;
        for (const impulse of this._flightImpulses) {
            const duration = Math.max(0.01, impulse.duration);
            const sampleDt = Math.min(1 / 60, Math.max(0.0001, duration - impulse.elapsed));
            const curve = impulse.curve ?? this.conf.jump.jump_curve;
            const prevT = Math.max(0, Math.min(1, impulse.elapsed / duration));
            const nextT = Math.max(0, Math.min(1, (impulse.elapsed + sampleDt) / duration));
            const prevValue = impulse.amplitude * evalCurve(curve, prevT);
            const nextValue = impulse.amplitude * evalCurve(curve, nextT);
            velocity = Math.max(velocity, Math.max(0, nextValue - prevValue) / sampleDt);
        }
        return velocity;
    }

    private _stopAirLiftJump() {
        if (!this._airLiftActive) return;

        this._airLiftActive = false;
        this._airLiftReleaseElapsed = 0;
        this._airLiftReleaseFrom = Math.max(this._airLiftReleaseFrom, this._airLiftVisualK);
    }

    private _clearAirLiftJump() {
        this._airLiftSeedActive = false;
        this._airLiftSeedGraceT = 0;
        this._airLiftActive = false;
        this._airLiftHeld = false;
        this._airLiftKeepAliveT = 0;
        this._airLiftElapsed = 0;
        this._airLiftCurveK = 0;
        this._airLiftVisualK = 0;
        this._airLiftReleaseElapsed = Infinity;
        this._airLiftReleaseFrom = 0;
        this._airLiftCameraHoldV = 0;
        this._airLiftBridgeV = 0;
        this._lastAirLiftV = 0;
        this._lastAirLiftTotalV = 0;
    }

    private _abortStartCruiseForBrake() {
        if (!this._isStartActive() && !this._takeoffCruiseActive) return;

        // Reverse brake owns only horizontal self-speed. It must not remove the
        // vertical takeoff impulse or its animation signal from the same frame.
        this._startTime = Infinity;
        this._takeoffCruiseActive = false;
    }

    private _updateVerticalMotion(
        heroPos: Vector3,
        delta: number,
        grounded = this._isGrounded,
        groundedSurfaceVerticalSpeed = 0,
    ) {
        if (this._diveHeld) {
            this._cancelLiftPhaseForDive();
        }
        const horizontalSpeed = Math.hypot(this._appliedMoveVelocity.x, this._appliedMoveVelocity.z);
        const result = stepVerticalMotion(
            this.conf,
            this._flightImpulses,
            delta,
            grounded,
            this._diveHeld,
            horizontalSpeed,
            this._verticalVelocity,
            this._diveHeldTime,
            this._verticalStepResult,
            this._terrainApproachPlanner.state.approachK,
        );

        if (result.groundedIdle) {
            // Grounded is a constraint relative to the surface, not world Y.
            // Carry the kinematic slope velocity instead of resetting it every
            // substep and forcing Arcade Follow to reconstruct it afterwards.
            result.verticalVelocity = groundedSurfaceVerticalSpeed;
            result.positionDeltaY = groundedSurfaceVerticalSpeed * Math.max(0, delta);
        }

        let nextVerticalVelocity = result.verticalVelocity;
        if (!this._isGrounded && this._isLandAssistDescent()) {
            // Дополнительное мягкое снижение у земли без гашения горизонтальной скорости.
            nextVerticalVelocity -= Math.max(0, this.conf.landing.down_acc)
                * Math.max(0, delta);
        }
        nextVerticalVelocity = this._applyAirLiftVerticalVelocity(nextVerticalVelocity, delta, result.jumpLiftVelocity);
        nextVerticalVelocity = this._applyCameraVerticalVelocity(nextVerticalVelocity, delta);
        heroPos.y += result.positionDeltaY + (nextVerticalVelocity - result.verticalVelocity) * Math.max(0, delta);
        this._verticalVelocity = nextVerticalVelocity;
        this._diveHeldTime = result.diveHeldTime;
        this._lastJumpLiftV = result.jumpLiftVelocity;
        this._glideWeight = result.glideWeight;
        this._lastGlideAccel = result.glideAccel;
        this._lastDiveAccel = result.diveAccel;
        this._lastDragAccel = result.dragAccel;

        if (result.groundedIdle) {
            this._locomotionState = "idle";
            this._startTime = Infinity;
            this._takeoffCruiseActive = false;
            this._glideWeight = 0;
            this._lastGlideAccel = 0;
            this._jumpMotionK = 0;
            if (this._canResetAirLiftStateNow()) {
                this._clearAirLiftJump();
            }
            this._lastPenetrationAccel.set(0, 0, 0);
            this._lastHoldAccel.set(0, 0, 0);
            this._lastFieldFlowAccel.set(0, 0, 0);
            this._lastFieldNormalAccel.set(0, 0, 0);
            this._lastBoundaryAccel.set(0, 0, 0);
            this._lastStickAccel.set(0, 0, 0);
            this._lastSlopeAccel.set(0, 0, 0);
            this._lastContactNormalAccel.set(0, 0, 0);
            this._lastContactTangentAccel.set(0, 0, 0);
            return;
        }
    }

    private _applyAirLiftVerticalVelocity(verticalVelocity: number, delta: number, jumpLiftVelocity = 0) {
        const dt = Math.max(0, delta);
        this._lastAirLiftV = 0;
        this._lastAirLiftTotalV = 0;

        if (this._diveHeld) {
            this._clearAirLiftJump();
            return verticalVelocity;
        }

        if (!this._canPoweredFlight() || !this.conf.jump.air_lift_enable || this._isGrounded) {
            this._airLiftSeedActive = false;
            this._airLiftSeedGraceT = 0;
            this._stopAirLiftJump();
            this._updateAirLiftVisualRelease(dt);
            return verticalVelocity;
        }

        const firstImpulseSettled = this._flightImpulses.length === 0 && this._lastJumpLiftV <= 0.0001;
        if (this._airLiftSeedActive && firstImpulseSettled) {
            this._airLiftSeedGraceT += dt;
            if (this._airLiftSeedGraceT >= Math.max(0.01, this.conf.jump.jump_2_window_t)) {
                this._airLiftSeedActive = false;
                this._airLiftSeedGraceT = 0;
            }
        } else if (this._airLiftSeedActive) {
            this._airLiftSeedGraceT = 0;
        }

        if (this._airLiftActive && this._airLiftHeld) {
            this._bumpAirLiftKeepAlive();
        } else if (this._airLiftActive) {
            this._airLiftKeepAliveT = Math.max(0, this._airLiftKeepAliveT - dt);
        }

        const canLift = this._airLiftActive
            && (this._airLiftHeld || this._airLiftKeepAliveT > 0.0001);

        if (!canLift) {
            this._stopAirLiftJump();
            this._updateAirLiftVisualRelease(dt);
            return verticalVelocity;
        }

        const liftT = Math.max(0.01, this.conf.jump.air_lift_t);
        this._airLiftElapsed = Math.max(0, this._airLiftElapsed + dt);
        const t = Math.max(0, Math.min(1, this._airLiftElapsed / liftT));
        const liftK = evalCurve(this.conf.jump.air_lift_curve, t);
        const curveTargetV = Math.max(0, this.conf.jump.air_lift_speed) * liftK;
        const bridgeTargetV = Math.max(0, this._airLiftBridgeV * (1 - liftK));
        const targetTotalV = Math.max(curveTargetV, bridgeTargetV);
        const targetVelocity = Math.max(0, targetTotalV - Math.max(0, jumpLiftVelocity));
        const nextVelocity = Math.max(verticalVelocity, targetVelocity);

        this._airLiftCurveK = liftK;
        this._airLiftVisualK = Math.max(this._airLiftVisualK, 1);
        this._airLiftReleaseElapsed = Infinity;
        this._airLiftReleaseFrom = this._airLiftVisualK;
        this._airLiftCameraHoldV = Math.max(this._airLiftCameraHoldV, this._lastJumpLiftV, targetTotalV);
        this._lastAirLiftV = targetVelocity;
        this._lastAirLiftTotalV = targetTotalV;

        return nextVelocity;
    }

    private _cancelLiftPhaseForDive() {
        if (
            this._flightImpulses.length === 0
            && !this._airLiftActive
            && !this._airLiftSeedActive
            && this._airLiftVisualK <= 0.0001
            && this._lastJumpLiftV <= 0.0001
            && this._takeoffAnimTime <= 0.0001
            && this._groundJumpVisualTime <= 0.0001
            && this._airImpulseAnimTime <= 0.0001
        ) {
            return;
        }

        this._flightImpulses.length = 0;
        this._lastJumpLiftV = 0;
        this._takeoffAnimTime = 0;
        this._groundJumpVisualTime = 0;
        this._airImpulseAnimTime = 0;
        this._clearAirLiftJump();
    }

    private _updateAirLiftVisualRelease(delta: number) {
        if (this._airLiftActive) return;

        if (!Number.isFinite(this._airLiftReleaseElapsed)) {
            this._airLiftCurveK = 0;
            return;
        }

        const releaseT = Math.max(0.01, this.conf.jump.air_lift_release_t);
        this._airLiftReleaseElapsed = Math.min(releaseT, this._airLiftReleaseElapsed + Math.max(0, delta));
        const t = Math.max(0, Math.min(1, this._airLiftReleaseElapsed / releaseT));
        const releaseK = evalCurve(this.conf.jump.air_lift_release_curve, t);
        this._airLiftVisualK = Math.max(0, this._airLiftReleaseFrom * (1 - releaseK));
        this._airLiftCurveK = 0;

        if (t >= 1) {
            this._airLiftReleaseElapsed = Infinity;
            this._airLiftReleaseFrom = 0;
            this._airLiftVisualK = 0;
            this._airLiftCameraHoldV = 0;
            this._airLiftBridgeV = 0;
        }
    }

    private _getAirLiftSignalVelocity() {
        if (
            !this._canPoweredFlight()
            || !this.conf.jump.air_lift_enable
            || this._airLiftVisualK <= 0.0001
        ) {
            return 0;
        }

        const jumpLimit = Math.max(0.25, this.conf.jump.jump_2_h / Math.max(0.05, this.conf.jump.jump_up_t));
        return Math.max(jumpLimit, this._airLiftCameraHoldV) * this._airLiftVisualK;
    }

    private _applyCameraVerticalVelocity(verticalVelocity: number, delta: number) {
        if (this.conf.motion.control.camera_3d_model === "DIRECTIONAL") {
            return this._applyDirectionalCamera3DVerticalVelocity(verticalVelocity, delta);
        }
        const control = this.conf.motion.control;
        if (
            !this._usesVerticalFlightControl()
            || this._isGrounded
            || this._diveHeld
            || this._airLiftActive
            || this._flightImpulses.length > 0
            || Math.abs(this._verticalIntent) <= 0.0001
        ) {
            return verticalVelocity;
        }

        const targetVelocity = this._verticalIntent * Math.max(0, control.vertical_power);
        const blend = 1 - Math.exp(-Math.max(0, delta) / Math.max(0.001, control.vertical_t));
        if (this._verticalIntent > 0.001 && targetVelocity > verticalVelocity + 0.0001) {
            this._airMobilityConsumedSinceLanding = true;
        }
        return verticalVelocity + (targetVelocity - verticalVelocity) * Math.max(0, Math.min(1, blend));
    }

    private _applyDirectionalCamera3DVerticalVelocity(verticalVelocity: number, delta: number) {
        const canApply = this._usesDirectionalCamera3D()
            && this._directionalControlActive
            && !this._isGrounded
            && !this._diveHeld
            && !this._airLiftActive
            && !this._airLiftSeedActive
            && this._flightImpulses.length === 0;
        if (!canApply) {
            this._directionalVerticalActive = false;
            this._directionalAppliedVerticalVelocity = verticalVelocity;
            return verticalVelocity;
        }

        if (!this._directionalVerticalActive) {
            this._directionalAppliedVerticalVelocity = verticalVelocity;
            this._directionalVerticalActive = true;
        }
        const responseTime = Math.max(0.001, this.conf.motion.control.directional.response_t);
        const blend = 1 - Math.exp(-Math.max(0, delta) / responseTime);
        this._directionalAppliedVerticalVelocity += (
            this._directionalTargetVerticalVelocity - this._directionalAppliedVerticalVelocity
        ) * Math.max(0, Math.min(1, blend));
        if (
            this._directionalTargetVerticalVelocity > 0.001
            && this._directionalAppliedVerticalVelocity > verticalVelocity + 0.0001
        ) {
            this._airMobilityConsumedSinceLanding = true;
        }
        return this._directionalAppliedVerticalVelocity;
    }

    private _resolveFieldContact(
        heroPos: Vector3,
        world: HeroWorldMotionContext,
        fieldSample: FieldSample,
        delta: number,
    ) {
        this._preContactPosition.copy(heroPos);
        const preContactApplied = this._tmpVelocity.copy(this._appliedMoveVelocity);
        const preContactInertia = this._tmpZero.copy(this._inertiaVelocity);
        const velocity = this._tmpRight.set(this._appliedMoveVelocity.x, this._verticalVelocity, this._appliedMoveVelocity.z);
        // CameraTargetFrame: вертикальный интент до решателя поля — чтобы камера
        // отличала заблокированный поверхностью спуск от фактического.
        this._preContactVerticalVelocity = velocity.y;
        if (!heroUsesSpaceField(this.conf)) {
            clearNearFieldResponseState(this._contactState, fieldSample.phi);
            clearArcadeFlowDebugState(this._arcadeFlowDebug);
            this._arcadeRideActive = false;
            this._arcadeRidePhi = this.conf.field.arcade.layer.target_phi;
        } else if (heroUsesArcadeFieldSolver(this.conf)) {
            const participation = getHeroArcadeFlowParticipation(this.conf);
            this._updateArcadeRideLayer(fieldSample, delta, participation);
            solveArcadeFlowResponse(
                heroPos,
                velocity,
                fieldSample,
                delta,
                this.conf.field.arcade,
                this._contactState,
                this._arcadeFlowDebug,
                this._getArcadeFieldMotionVelocity(velocity),
                participation,
            );
            if (this._arcadeRideActive && this._contactState.correction_depth > 0) {
                const correctedRidePhi = resolveArcadeRidePhiAfterCorrection({
                    ridePhi: this._arcadeRidePhi,
                    correctionDepth: this._contactState.correction_depth,
                    boundaryK: this.conf.field.arcade.surface.boundary_k,
                    passThroughK: this.conf.field.arcade.surface.pass_through_k,
                    softDepth: this.conf.field.arcade.surface.soft_depth,
                    fieldH: fieldSample.field_h,
                });
                if (correctedRidePhi !== this._arcadeRidePhi) {
                    this._arcadeRidePhi = correctedRidePhi;
                    this._applyArcadeRidePhiToSample(fieldSample, correctedRidePhi);
                    this._arcadeFlowDebug.target_phi = correctedRidePhi;
                    this._arcadeFlowDebug.field_d = this._contactState.resolved_phi - correctedRidePhi;
                }
            }
        } else {
            solveNearFieldResponse(
                heroPos,
                velocity,
                fieldSample,
                delta,
                {
                    mass: this.conf.body.mass,
                    contact_t: this.conf.body.contact_t,
                },
                this._contactState,
            );
            clearArcadeFlowDebugState(this._arcadeFlowDebug);
        }

        if (
            fieldSample.distance_mode === "euclidean"
            && this.conf.move.world_motion === "WORLD_SCROLL"
            && !this._worldPlacement.pinActive
        ) {
            this._contactPositionCorrection.copy(heroPos).sub(this._preContactPosition);
            if (
                Math.abs(this._contactPositionCorrection.x) > 0.0000001
                || Math.abs(this._contactPositionCorrection.z) > 0.0000001
            ) {
                heroPos.x = this._preContactPosition.x;
                heroPos.z = this._preContactPosition.z;
                this._contactPositionCorrection.y = 0;
                world.applyWorldScroll(this._contactPositionCorrection);
            }
        }

        if (this._lastJumpLiftV > 0.0001 && velocity.y < 0) {
            velocity.y = 0;
        }

        this._verticalVelocity = velocity.y;

        this._postFieldAppliedHorizontal.set(velocity.x, 0, velocity.z);
        this._postFieldInertia
            .copy(this._postFieldAppliedHorizontal)
            .sub(this._moveVelocity)
            .setY(0);

        // Применяем влияние поля только как коррекцию текущего вектора, а не как полный перезапуск.
        // Это убирает «дубляж» HeroMotion/FieldSolver и сохраняет накопленную инерцию
        // на кадре инициализации/переключения мира.
        const hardContact = this._contactState.emergency_correction
            || this._contactState.penetrating
            || this._contactState.correction_depth > 0.001;
        const contactBlendRaw = hardContact
            ? 1
            : this._contactState.contact_w + this._contactState.boundary_w + this._contactState.hold_acc.length() * 0.08;
        const contactBlend = Math.max(0, Math.min(1, contactBlendRaw));
        if (contactBlend > 0) {
            this._appliedMoveVelocity.lerpVectors(
                preContactApplied,
                this._postFieldAppliedHorizontal,
                contactBlend,
            );
            this._inertiaVelocity.lerpVectors(
                preContactInertia,
                this._postFieldInertia,
                contactBlend,
            );
        }

        this._appliedMoveVelocity.set(this._appliedMoveVelocity.x, 0, this._appliedMoveVelocity.z);
        this._rebuildEffectiveVelocity(
            this._appliedMoveVelocity,
            this._effectiveMoveVelocity,
            this._surfaceFlowVelocity,
            this._environmentVelocity,
        );

        this._lastPenetrationAccel.copy(this._contactState.penetration_acc);
        this._lastHoldAccel.copy(this._contactState.hold_acc);
        if (heroUsesArcadeFieldSolver(this.conf)) {
            this._lastFieldFlowAccel.copy(this._arcadeFlowDebug.flow_v);
            this._lastFieldNormalAccel.copy(this._arcadeFlowDebug.normal_acc);
        } else {
            this._lastFieldFlowAccel.set(0, 0, 0);
            this._lastFieldNormalAccel.copy(this._contactState.hold_acc);
        }
        this._lastBoundaryAccel.copy(this._contactState.boundary_acc);
        this._lastStickAccel.copy(this._contactState.stick_acc);
        this._lastSlopeAccel.copy(this._contactState.slope_acc);
        this._lastContactNormalAccel.copy(this._contactState.contact_normal_acc);
        this._lastContactTangentAccel.copy(this._contactState.contact_tangent_acc);
        // The response may have resolved penetration without mutating the
        // sampled field weights. Runtime/gameplay contact must use the actual
        // post-response distance.
        const resolvedPhi = Number.isFinite(this._contactState.resolved_phi)
            ? this._contactState.resolved_phi
            : fieldSample.phi;
        this._fieldInfoRuntime.phi = resolvedPhi;
        this._fieldInfoRuntime.target_phi = fieldSample.hold_target_phi;
        this._fieldInfoRuntime.field_d = resolvedPhi - fieldSample.hold_target_phi;
        this._fieldInfoRuntime.field_w = this._contactState.field_w;
        this._fieldInfoRuntime.flow_w = heroUsesArcadeFieldSolver(this.conf)
            ? this._arcadeFlowDebug.flow_w
            : 0;
        this._fieldInfoRuntime.normal_w = heroUsesArcadeFieldSolver(this.conf)
            ? this._arcadeFlowDebug.normal_w
            : this._contactState.field_w * this.conf.field.hold_k;
        this._fieldInfoRuntime.boundary_w = this._contactState.boundary_w;
        this._fieldInfoRuntime.hold_acc = this._contactState.hold_acc.length();
        this._fieldInfoRuntime.flow_acc = heroUsesArcadeFieldSolver(this.conf)
            ? this._arcadeFlowDebug.flow_acc.length()
            : 0;
        this._fieldInfoRuntime.speed = this._arcadeFlowDebug.speed;
        this._fieldInfoRuntime.speed_w = this._arcadeFlowDebug.speed_w;
        this._fieldInfoRuntime.capture_w = this._arcadeFlowDebug.capture_w;
        this._fieldInfoRuntime.support_acc = this._arcadeFlowDebug.support_acc;
        this._fieldInfoRuntime.layer_acc = this._arcadeFlowDebug.layer_acc;
        this._fieldInfoRuntime.follow_acc = this._arcadeFlowDebug.follow_acc;
        this._fieldInfoRuntime.surface_v_y = heroUsesArcadeFieldSolver(this.conf)
            ? this._arcadeFlowDebug.flow_v.y
            : 0;
        this._fieldInfoRuntime.slope_acc = this._arcadeFlowDebug.slope_acc.length();
        let gameplayGrounded = this._contactState.grounded;
        const relativeVerticalVelocity = this._getSurfaceRelativeVerticalVelocity();
        if (this._launchContactLocked) {
            const detachHeight = Math.max(
                0.01,
                Math.min(0.05, this._getAnimationLandHeight() * 0.25),
            );
            if (!this._contactState.grounded || resolvedPhi > detachHeight) {
                this._launchSeparated = true;
            }
            const upwardMotionActive = this._flightImpulses.length > 0
                || this._lastJumpLiftV > 0.0001
                || this._lastAirLiftV > 0.0001
                || this._airLiftActive
                || relativeVerticalVelocity > 0.0001;
            const stableLanding = gameplayGrounded
                && !upwardMotionActive
                && (this._launchSeparated || relativeVerticalVelocity <= 0);
            if (stableLanding) {
                this._launchContactLocked = false;
                this._launchSeparated = false;
            } else {
                gameplayGrounded = false;
            }
        }

        this._isGrounded = gameplayGrounded;
        if (this._isGrounded) {
            this._verticalVelocity = heroUsesArcadeFieldSolver(this.conf)
                ? this._arcadeFlowDebug.flow_v.y
                : 0;
            this._jumpCount = 0;
            this._airMobilityConsumedSinceLanding = false;
            this._diveHeldTime = 0;
            this._startTime = Infinity;
            if (this._canResetAirLiftStateNow()) {
                this._clearAirLiftJump();
            }
            return;
        }
    }

    private _isFlightReverseBrakeInput(inputDir: Vector3, hasShift: boolean) {
        return this._canPoweredFlight() && hasShift && inputDir.z < -0.001;
    }

    private _hasHorizontalMoveInput(inputDir: Vector3, hasShift: boolean) {
        if (!hasShift) return false;
        const hasSideInput = Math.abs(inputDir.x) > 0.001;
        const hasForwardInput = inputDir.z > 0.001;
        const hasBackwardInput = inputDir.z < -0.001;
        if (this._canPoweredFlight()) {
            return hasSideInput || hasForwardInput;
        }
        return hasSideInput || hasForwardInput || hasBackwardInput;
    }

    private _calcDesiredMoveVelocity(controlFrame: HeroMotionControlFrame, inputDir: Vector3, hasShift: boolean) {
        this._desiredMoveVelocity.set(0, 0, 0);
        this._directionalDesiredVelocity.set(0, 0, 0);
        this._directionalTargetSpeed = 0;
        this._directionalTargetVerticalVelocity = 0;
        const reverseBrakeInput = this._isFlightReverseBrakeInput(inputDir, hasShift);
        this._prepareLaunchHeading(controlFrame, inputDir, hasShift, reverseBrakeInput);
        // POWERED_FLIGHT does not fly tail-first. Backward is a brake command:
        // the force stage receives an exact zero target and retains the last
        // valid heading while self-speed decays through dec_time.
        if (reverseBrakeInput) {
            return this._desiredMoveVelocity;
        }
        const targetSpeed = this._isStartActive()
            ? this._getStartTargetSpeed()
            : this._getCruiseSpeed() * this._getBoostK();
        const directionalCamera3D = this._usesDirectionalCamera3D();
        const motionForward = this._getLaunchMotionForward(controlFrame);
        if (directionalCamera3D) {
            return this._calcDirectionalCamera3DDesiredVelocity(
                controlFrame,
                inputDir,
                hasShift,
                targetSpeed,
                motionForward,
            );
        }
        const hasManualHorizontalInput = this._hasHorizontalMoveInput(inputDir, hasShift);
        const forwardInput = inputDir.z;
        const sideInput = inputDir.x;
        writeHorizontalControlAxes(
            motionForward,
            this._horizontalControlFrame.forward,
            this._horizontalControlFrame.right,
        );
        composeHorizontalControlIntent(
            this._desiredMoveVelocity,
            this._horizontalControlFrame,
            {
                inputEnabled: hasShift,
                forwardInput,
                sideInput,
                preserveForwardOnSideOnly: this.conf.motion.control.mode === "FREE_ORBIT"
                    && !reverseBrakeInput,
                isMoving: this._moveVelocity.lengthSq() > 0.000001,
            },
        );
        if (!hasManualHorizontalInput && !reverseBrakeInput && this._takeoffCruiseActive) {
            this._desiredMoveVelocity.copy(this._horizontalControlFrame.forward);
        }

        const inputLen = this._desiredMoveVelocity.length();
        if (inputLen > 0.0001) {
            this._desiredMoveVelocity
                .multiplyScalar(1 / inputLen)
                .multiplyScalar(targetSpeed * Math.min(1, inputLen));
        }

        return this._desiredMoveVelocity;
    }

    private _calcDirectionalCamera3DDesiredVelocity(
        controlFrame: HeroMotionControlFrame,
        inputDir: Vector3,
        hasShift: boolean,
        targetSpeed: number,
        motionForward: Vector3 = controlFrame.forward,
    ) {
        const reverseBrakeInput = this._isFlightReverseBrakeInput(inputDir, hasShift);
        const hasManualHorizontalInput = this._hasHorizontalMoveInput(inputDir, hasShift);
        const forwardInput = Number(inputDir.z) || 0;
        const sideInput = Number(inputDir.x) || 0;
        writeHorizontalControlAxes(
            motionForward,
            this._horizontalControlFrame.forward,
            this._horizontalControlFrame.right,
        );
        writeHeroCamera3DDesiredVelocity(
            this._directionalDesiredVelocity,
            this._directionalSteeringForward,
            this._horizontalControlFrame.forward,
            this._horizontalControlFrame.right,
            this._directionalControlActive ? this._directionalSteeringSample.flightPitch : 0,
            forwardInput,
            sideInput,
            targetSpeed,
            hasShift,
        );
        if (!hasManualHorizontalInput && !reverseBrakeInput && this._takeoffCruiseActive) {
            this._directionalDesiredVelocity
                .copy(this._horizontalControlFrame.forward)
                .multiplyScalar(targetSpeed);
            this._directionalSteeringForward.copy(this._horizontalControlFrame.forward);
        }

        this._desiredMoveVelocity.set(
            this._directionalDesiredVelocity.x,
            0,
            this._directionalDesiredVelocity.z,
        );
        this._directionalTargetSpeed = this._directionalDesiredVelocity.length();
        this._directionalTargetVerticalVelocity = this._directionalControlActive
            ? this._directionalDesiredVelocity.y
            : 0;
        const targetSpeedSafe = Math.max(0.000001, this._directionalTargetSpeed);
        this._cameraControlTargetVertical = this._directionalTargetVerticalVelocity / targetSpeedSafe;
        this._verticalIntent = this._cameraControlTargetVertical;
        return this._desiredMoveVelocity;
    }

    private _updateMovementVelocity(
        world: HeroWorldMotionContext,
        controlFrame: HeroMotionControlFrame,
        inputDir: Vector3,
        hasShift: boolean,
        delta: number
    ) {
        const reverseBrakeInput = this._isFlightReverseBrakeInput(inputDir, hasShift);
        const hasHorizontalInput = this._hasHorizontalMoveInput(inputDir, hasShift);
        const hasHorizontalCommand = hasHorizontalInput || reverseBrakeInput;
        const startActive = this._isStartActive();
        const hasPropulsiveInput = hasHorizontalInput && !reverseBrakeInput;
        this._updateCruiseRuntime(delta, !startActive && (hasPropulsiveInput || this._takeoffCruiseActive));
        const desired = this._calcDesiredMoveVelocity(controlFrame, inputDir, hasShift);
        const surfaceFlow = this._getSurfaceFlowVelocity(world);
        const environment = this._sampleEnvironmentVelocity();
        if (startActive) {
            // Start speed_curve уже является временным откликом скорости, поэтому
            // поверх неё не применяется второй Cruise acc_time.
            this._moveVelocity.copy(desired);
        }
        if (!this._horizontalMotionState) {
            this._horizontalMotionState = {
                moveVelocity: this._moveVelocity,
                inertiaVelocity: this._inertiaVelocity,
                appliedMoveVelocity: this._appliedMoveVelocity,
                effectiveMoveVelocity: this._effectiveMoveVelocity,
                agilityK: 0,
                agilityMul: 1,
            };
        }
        // Start/Takeoff сам генерирует forward intent и является такой же
        // командой, как Shift+input. Иначе в vacuum режиме он ошибочно
        // классифицируется как свободный coast и не разгоняется к cruise.
        this._horizontalMotionContext.hasCommand = hasHorizontalCommand
            || startActive
            || this._takeoffCruiseActive;
        this._horizontalMotionContext.grounded = this._isGrounded;
        updateHorizontalMotionState(
            this.conf,
            desired,
            surfaceFlow,
            environment,
            delta,
            this._horizontalMotionState,
            this._horizontalMotionContext,
            false,
        );
        if (this._debugTravelQueue.frameActive) {
            this._appliedMoveVelocity.copy(this._debugTravelQueue.frameVelocity);
            this._rebuildEffectiveVelocity(
                this._debugTravelQueue.frameVelocity,
                this._effectiveMoveVelocity,
                surfaceFlow,
                environment,
            );
        }
        this._updateLocomotionHeading();
        this._updateLocomotionRuntime(
            delta,
            this._debugTravelQueue.frameActive
                ? this._debugTravelQueue.frameVelocity.lengthSq() > 0.000001
                : desired.lengthSq() > 0.000001,
        );
        this._updateLaunchHeadingRuntime();
        return this._moveVelocity;
    }

    private _rebuildEffectiveVelocity(
        source: Vector3,
        target: Vector3,
        surfaceFlow: Vector3,
        environment: Vector3,
    ) {
        // Effective velocity is an observation contract. Carrier/environment
        // belong here only while Space Field participates, never in self/applied.
        target.copy(source);
        if (heroUsesSpaceField(this.conf)) {
            target.add(surfaceFlow).add(environment);
        }
    }

    private _prepareDebugTravelFrame(delta: number, world: HeroWorldMotionContext) {
        this._debugTravelQueue.prepareFrame({
            delta,
            cruiseSpeed: this.conf.motion.cruise.max_speed,
            boostMultiplier: this.conf.boost.speed_mul,
            sampleSpacing: world.surface.getSampleSpacing(),
        });
    }

    private _prepareMovementFrame(inputDir: Vector3, hasShift: boolean) {
        const reverseBrakeInput = this._isFlightReverseBrakeInput(inputDir, hasShift);
        const forwardTakeoffInput = hasShift && inputDir.z > 0.001;
        const forwardTakeoffPressed = forwardTakeoffInput && !this._forwardTakeoffInputPrev;
        this._forwardTakeoffInputPrev = forwardTakeoffInput;
        if (reverseBrakeInput) {
            this._abortStartCruiseForBrake();
            this._takeoffCruiseActive = false;
        }
        if (
            forwardTakeoffPressed
            && this._canStartTakeoffFromForward()
        ) {
            this._startTakeoff(Date.now());
            return;
        }
    }

    private _updateLocomotionHeading() {
        const headingVelocity = this._debugTravelQueue.frameActive
            ? this._debugTravelQueue.frameVelocity
            : this._moveVelocity;
        const x = headingVelocity.x;
        const z = headingVelocity.z;
        const horizontalSpeedSq = x * x + z * z;
        if (horizontalSpeedSq <= 0.000001) return;

        writeHorizontalControlAxes(
            headingVelocity,
            this._locomotionForward,
            this._locomotionRight,
        );
        this._locomotionControlFrame.viewForward.copy(this._locomotionForward);
    }

    private _canStartTakeoffFromForward() {
        if (!this.surfaceAvailability.available) return false;
        if (this.conf.motion.start.enabled === false) return false;
        if (!this._canPoweredFlight() || !this._isGrounded || this._landingCommand) return false;
        if (this._flightImpulses.length > 0 || this._isStartActive()) return false;
        if (this._prevAnimationFlightActive || this._animationState.speedState !== "idle") return false;
        if (this._landAntiBounceTime > 0.0001) return false;

        const height = Math.max(0, Number(this._fieldInfoRuntime.phi) || 0);
        const takeoffHeight = Math.max(this._getAnimationLandHeight() + 0.04, this._getAnimationLandHeight() * 1.25);
        return height <= takeoffHeight;
    }

    private _getStartK() {
        if (!Number.isFinite(this._startTime)) return 0;
        const duration = Math.max(0.01, this.conf.motion.start.duration);
        if (this._startTime >= duration) return 0;
        return Math.max(0, Math.min(1, this._startTime / duration));
    }

    private _isStartActive() {
        return Number.isFinite(this._startTime) && this._startTime < this.conf.motion.start.duration;
    }

    private _updateCruiseRuntime(delta: number, hasInput: boolean) {
        this._cruiseHasInput = hasInput;
        if (hasInput && this._isBoostActive() && Number.isFinite(this._boostCruiseHoldT)) {
            this._cruiseT = Math.min(this._cruiseT, this._boostCruiseHoldT);
            return;
        }
        if (!this._isBoostActive()) {
            this._boostCruiseHoldT = Number.NaN;
        }
        const motion = this.conf.motion.cruise;
        const t = hasInput
            ? Math.max(0.001, motion.acc_time)
            : Math.max(0.001, motion.dec_time);
        const dir = hasInput ? 1 : -1;
        this._cruiseT = Math.max(0, Math.min(1, this._cruiseT + dir * Math.max(0, delta) / t));
    }

    private _getCruiseK() {
        const motion = this.conf.motion.cruise;
        return evalCurve(this._cruiseHasInput ? motion.acc_curve : motion.dec_curve, this._cruiseT);
    }

    private _getCruiseSpeed() {
        const motion = this.conf.motion.cruise;
        const k = this._getCruiseK();
        return motion.base_speed + (motion.max_speed - motion.base_speed) * k;
    }

    private _updateLocomotionRuntime(delta: number, hasDesired: boolean) {
        if (this._isStartActive()) {
            this._locomotionState = "start";
            this._startTime += Math.max(0, delta);
            return;
        }
        if (Number.isFinite(this._startTime)) {
            this._startTime = Infinity;
        }

        const speed = this._effectiveMoveVelocity.length();
        if (this._isGrounded && speed <= this._getAnimationIdleSpeed()) {
            this._locomotionState = "idle";
        } else if (!hasDesired && speed <= this._getAnimationIdleSpeed()) {
            this._locomotionState = "landing";
        } else if (!hasDesired) {
            this._locomotionState = "brake";
        } else {
            this._locomotionState = "cruise";
        }
    }

    private _syncSpeedInfoRuntime() {
        // Модель читают только Tweakpane-мониторы: при свёрнутой панели
        // ~70 записей каждый кадр не нужны.
        if (options.gui?.expanded !== true) return;
        const jumpWindowT = Math.max(0.01, this.conf.jump.jump_2_window_t);
        const jumpWindowAge = (Date.now() - this._lastJumpPressTime) / 1000;
        this._speedInfoRuntime.target_speed = this._desiredMoveVelocity.length();
        this._speedInfoRuntime.input_speed = this._moveVelocity.length();
        this._speedInfoRuntime.inertia_speed = this._inertiaVelocity.length();
        this._speedInfoRuntime.self_speed = this._appliedMoveVelocity.length();
        this._speedInfoRuntime.carrier_speed = this._surfaceFlowVelocity.length();
        this._speedInfoRuntime.effective_speed = this._effectiveMoveVelocity.length();
        this._speedInfoRuntime.speed01 = this._animationRuntime.speed01;
        this._speedInfoRuntime.cruise_k = this._getCruiseK();
        this._speedInfoRuntime.agility_k = this._horizontalMotionState?.agilityK ?? 0;
        this._speedInfoRuntime.agility_mul = this._horizontalMotionState?.agilityMul ?? 1;
        this._speedInfoRuntime.max_speed = this.conf.motion.cruise.max_speed;
        this._speedInfoRuntime.state = this._locomotionState;
        this._speedInfoRuntime.start_k = this._getStartK();
        this._speedInfoRuntime.start_speed = this._getStartTargetSpeed();
        this._speedInfoRuntime.landing_threshold_h = this._getLandingThresholdHeight();
        this._speedInfoRuntime.glide_w = this._glideWeight;
        this._speedInfoRuntime.glide_acc = this._lastGlideAccel;
        this._speedInfoRuntime.vertical_speed = this._verticalVelocity;
        this._speedInfoRuntime.jump_window = Number.isFinite(jumpWindowAge) && jumpWindowAge >= 0 && jumpWindowAge <= jumpWindowT
            ? 1 - jumpWindowAge / jumpWindowT
            : 0;
        this._speedInfoRuntime.jump_raw_v = this._lastJumpLiftV;
        this._speedInfoRuntime.jump_motion_k = this._jumpMotionK;
        this._speedInfoRuntime.air_lift_seed = this._airLiftSeedActive ? 1 : 0;
        this._speedInfoRuntime.air_lift_k = this._airLiftCurveK;
        this._speedInfoRuntime.air_lift_visual_k = this._airLiftVisualK;
        this._speedInfoRuntime.air_lift_v = this._lastAirLiftV;
        this._speedInfoRuntime.air_lift_total_v = this._lastAirLiftTotalV;
        this._speedInfoRuntime.air_lift_cam_v = this._getAirLiftSignalVelocity();
        this._speedInfoRuntime.air_lift_keepalive = this._airLiftKeepAliveT;
        this._speedInfoRuntime.air_lift_release_k = Number.isFinite(this._airLiftReleaseElapsed)
            ? Math.max(0, Math.min(1, this._airLiftReleaseElapsed / Math.max(0.01, this.conf.jump.air_lift_release_t)))
            : 0;
        this._speedInfoRuntime.jump_requested = Date.now() - this._lastJumpRequestTime <= 350 ? 1 : 0;
        this._speedInfoRuntime.ground_jump = this._groundJumpVisualTime > 0 ? 1 : 0;
        this._speedInfoRuntime.air_jump = this._airImpulseAnimTime > 0 ? 1 : 0;
        this._speedInfoRuntime.jump_visual_t = this._groundJumpVisualTime;
        this._speedInfoRuntime.takeoff_anim_t = this._takeoffAnimTime;
        this._speedInfoRuntime.boost_t = Number.isFinite(this._boostElapsed)
            ? Math.max(0, Math.min(1, this._boostElapsed / Math.max(0.01, this.conf.boost.active_t)))
            : 0;
        this._speedInfoRuntime.boost_ready = this._isBoostReady() ? 1 : 0;
        this._speedInfoRuntime.boost_ready_speed = Math.max(0, this._appliedMoveVelocity.length());
        this._speedInfoRuntime.boost_ready_k = this._getBoostReadyK();
        this._speedInfoRuntime.boost_curve_k = this._boostCurveK;
        this._speedInfoRuntime.boost_k = this._getBoostK();
        this._speedInfoRuntime.land_assist = this._landAssistActive ? 1 : 0;
        this._speedInfoRuntime.land_brake_h = this._getLandingBrakeHeight();
        this._speedInfoRuntime.anti_bounce_t = this._landAntiBounceTime;
        this._speedInfoRuntime.jump_k = this._jumpPhaseK;
        this._speedInfoRuntime.double_jump_k = this._doubleJumpPhaseK;
        this._speedInfoRuntime.dive_k = this._divePhaseK;
        this._speedInfoRuntime.fall_k = this._fallPhaseK;
        this._speedInfoRuntime.heading_x = this._locomotionForward.x;
        this._speedInfoRuntime.heading_z = this._locomotionForward.z;
        this._speedInfoRuntime.heading_yaw = Math.atan2(
            this._locomotionForward.x,
            this._locomotionForward.z,
        );
        this._speedInfoRuntime.camera_view_y = this._cameraControlViewY;
        this._speedInfoRuntime.camera_input_y = this._cameraControlInputY;
        this._speedInfoRuntime.camera_input_z = this._cameraControlInputZ;
        this._speedInfoRuntime.camera_target_vertical = this._cameraControlTargetVertical;
        this._speedInfoRuntime.camera_fall_guard = this._cameraControlFallGuardK;
        this._speedInfoRuntime.camera_pitch = this._cameraPitchIntent;
        this._speedInfoRuntime.vertical_intent = this._verticalIntent;
        this._speedInfoRuntime.directional_view_pitch = this._directionalSteeringSample.viewPitch;
        this._speedInfoRuntime.directional_flight_pitch = this._directionalControlActive
            ? this._directionalSteeringSample.flightPitch
            : 0;
        this._speedInfoRuntime.directional_target_speed = this._directionalTargetSpeed;
        this._speedInfoRuntime.directional_target_vertical = this._directionalTargetVerticalVelocity;
        this._speedInfoRuntime.directional_applied_vertical = this._directionalVerticalActive
            ? this._directionalAppliedVerticalVelocity
            : this._verticalVelocity;
        this._speedInfoRuntime.directional_active = this._directionalControlActive ? 1 : 0;
        this._speedInfoRuntime.jump_event_id = this._cameraJumpEventId;
        this._speedInfoRuntime.jump_event_age = this._getCameraJumpEventAge();
        this._speedInfoRuntime.jump_lift_k = this._cameraJumpEventStrength;
        this._speedInfoRuntime.reverse_brake_k = this._reverseBrakeK;
        const approach = this._terrainApproachPlanner.state;
        this._speedInfoRuntime.approach_k = approach.approachK;
        this._speedInfoRuntime.approach_speed = approach.speed;
        this._speedInfoRuntime.approach_radius = approach.turnRadius;
        this._speedInfoRuntime.approach_conflict_t = approach.conflictTime;
        this._speedInfoRuntime.approach_pull_t = approach.pullStartTime;
        this._speedInfoRuntime.approach_free_clearance = approach.minFreeClearance;
        this._speedInfoRuntime.approach_planned_clearance = approach.minPlannedClearance;
        this._speedInfoRuntime.approach_angle = approach.currentAngle;
        this._speedInfoRuntime.approach_target_angle = approach.targetAngle;
        this._speedInfoRuntime.approach_unavoidable = approach.unavoidable ? 1 : 0;
        this._speedInfoRuntime.approach_energy_error = this._terrainApproachEnergyError;
        this._speedInfoRuntime.approach_forecast = approach.forecastActive ? 1 : 0;
        this._speedInfoRuntime.approach_eligible = approach.guidanceEligible ? 1 : 0;
        this._speedInfoRuntime.approach_active = approach.active ? 1 : 0;
        this._speedInfoRuntime.approach_manual_dive = this._manualDiveHeld ? 1 : 0;
        this._speedInfoRuntime.approach_input_source = this._inputSource;
        this._speedInfoRuntime.approach_block_reason = approach.blockReason;
        this._speedInfoRuntime.approach_horizon_t = approach.horizonTime;
        this._speedInfoRuntime.approach_step_t = approach.sampleTimeStep;
        this._speedInfoRuntime.approach_turn_t = approach.turnTime;
        this._speedInfoRuntime.approach_lead_t = approach.leadTime;
        this._speedInfoRuntime.approach_required_curve = approach.requiredCurveStrength;
    }

    private _smoothstep(edge0: number, edge1: number, value: number) {
        const span = Math.max(0.000001, edge1 - edge0);
        const t = Math.max(0, Math.min(1, (value - edge0) / span));
        return t * t * (3 - 2 * t);
    }

    private _getSurfaceFlowVelocity(world: HeroWorldMotionContext) {
        world.surface.getFlowVelocity(this._surfaceFlowVelocity);
        this._surfaceFlowVelocity.multiplyScalar(this._surfaceSamplingTimeScale);
        return this._surfaceFlowVelocity;
    }

    private _getSurfaceSamplingVelocity(world: HeroWorldMotionContext) {
        world.surface.getSamplingVelocity(this._surfaceSamplingVelocity);
        this._surfaceSamplingVelocity.y = 0;
        this._surfaceSamplingVelocity.multiplyScalar(this._surfaceSamplingTimeScale);
        return this._surfaceSamplingVelocity;
    }

    private _getSurfaceRelativeVerticalVelocity() {
        const surfaceVerticalSpeed = heroUsesArcadeFieldSolver(this.conf)
            ? this._arcadeFlowDebug.flow_v.y
            : 0;
        return this._verticalVelocity - surfaceVerticalSpeed;
    }

    private _sampleEnvironmentVelocity() {
        // Заглушка внешней среды: здесь позже подключится 3D поле ветра/гравитации.
        this._environmentVelocity.set(0, 0, 0);
        return this._environmentVelocity;
    }

    private _composeRuntimeMovement(world: HeroWorldMotionContext) {
        this._appliedMoveVelocity.y = 0;
        const surfaceFlow = this._getSurfaceFlowVelocity(world);
        const environment = this._sampleEnvironmentVelocity();
        this._rebuildEffectiveVelocity(
            this._appliedMoveVelocity,
            this._effectiveMoveVelocity,
            surfaceFlow,
            environment,
        );
    }

    private _updateArcadeRideLayer(
        fieldSample: FieldSample,
        delta: number,
        participation: ArcadeFlowParticipation,
    ) {
        const layer = this.conf.field.arcade.layer;
        if (
            this.conf.field.controller !== "ARCADE_FLOW"
            || participation === "BOUNDARY_ONLY"
            || !layer.capture_layer
        ) {
            this._arcadeRideActive = false;
            this._arcadeRidePhi = layer.target_phi;
            this._applyArcadeRidePhiToSample(fieldSample, this._arcadeRidePhi);
            return;
        }

        const motionVelocity = this._getArcadeFieldMotionVelocity();
        const speed = Math.sqrt(
            motionVelocity.x * motionVelocity.x
            + motionVelocity.z * motionVelocity.z,
        );
        const speedReady = speed >= Math.max(0, this.conf.field.arcade.capture.enter_speed) * 0.75;
        const fieldH = Math.max(0.0001, this.conf.field.field_h);
        const inFieldBand = Math.abs(fieldSample.phi) <= fieldH || fieldSample.field_w > 0.000001;
        const currentRidePhi = Math.max(-fieldH, Math.min(fieldH, fieldSample.phi));
        const restSpeed = Math.max(
            this.conf.field.arcade.surface.rest_speed,
            this.conf.field.arcade.capture.enter_speed * 0.25,
        );
        const restBand = Math.max(0.01, Math.min(fieldH * 0.04, 0.08));
        if (
            this._arcadeRideActive
            && Math.abs(fieldSample.phi) <= restBand
            && speed <= restSpeed
            && Math.abs(this._getSurfaceRelativeVerticalVelocity()) <= Math.max(0.001, restSpeed)
        ) {
            this._arcadeRidePhi = currentRidePhi;
            this._arcadeRideActive = false;
            this._applyArcadeRidePhiToSample(fieldSample, this._arcadeRidePhi);
            return;
        }

        if (!this._arcadeRideActive && speedReady && inFieldBand) {
            this._arcadeRidePhi = currentRidePhi;
            this._arcadeRideActive = true;
        }

        if (this._arcadeRideActive && inFieldBand && this._diveHeld) {
            this._arcadeRidePhi = currentRidePhi;
        } else if (this._arcadeRideActive && inFieldBand && this._hasArcadeRideInput()) {
            const blend = 1 - Math.exp(-Math.max(0, delta) / 0.08);
            this._arcadeRidePhi += (currentRidePhi - this._arcadeRidePhi) * Math.min(1, Math.max(0, blend));
        }

        this._applyArcadeRidePhiToSample(fieldSample, this._arcadeRidePhi);

        if (
            this._arcadeRideActive
            && this._arcadeFlowDebug.capture_w <= 0.000001
            && !inFieldBand
        ) {
            this._arcadeRideActive = false;
            this._arcadeRidePhi = layer.target_phi;
            this._applyArcadeRidePhiToSample(fieldSample, this._arcadeRidePhi);
        }
    }

    private _hasArcadeRideInput() {
        return this._diveHeld
            || this._airLiftHeld
            || this._lastJumpLiftV > 0.0001
            || this._lastAirLiftV > 0.0001;
    }

    private _applyArcadeRidePhiToSample(fieldSample: FieldSample, ridePhi: number) {
        fieldSample.hold_target_phi = ridePhi;
    }

    private _getSurfaceFieldProfile() {
        const fieldEnabled = this.surfaceAvailability.available && heroUsesSpaceField(this.conf);
        const gravity = heroUsesWorldPhysics(this.conf)
            ? Math.max(0, this.conf.field.gravity)
            : 0;
        this._surfaceFieldProfile.gravity_v.set(0, -gravity, 0);
        this._surfaceFieldProfile.field_h = this.conf.field.field_h;
        this._surfaceFieldProfile.field_curve_mode = this.conf.field.field_curve_mode;
        this._surfaceFieldProfile.field_curve = this.conf.field.field_curve;
        this._surfaceFieldProfile.near_h = this.conf.field.field_h;
        if (!fieldEnabled) {
            this._surfaceFieldProfile.hold_k = 0;
            this._surfaceFieldProfile.hold_target_phi = 0;
            this._surfaceFieldProfile.flow_k = 0;
            this._surfaceFieldProfile.block_k = 0;
            this._surfaceFieldProfile.soft_depth = 0;
            this._surfaceFieldProfile.stick_k = 0;
            this._surfaceFieldProfile.drag_k = 0;
            this._surfaceFieldProfile.friction_k = 0;
            return this._surfaceFieldProfile;
        }
        if (heroUsesArcadeFieldSolver(this.conf)) {
            const capturedFlow = getHeroArcadeFlowParticipation(this.conf) === "CAPTURED_FLOW";
            this._surfaceFieldProfile.hold_k = capturedFlow && this.conf.field.arcade.layer.capture_layer
                ? this.conf.field.arcade.layer.hold_k
                : 0;
            this._surfaceFieldProfile.hold_target_phi = 0;
            this._surfaceFieldProfile.flow_k = capturedFlow ? 1 : 0;
            this._surfaceFieldProfile.block_k = this.conf.field.arcade.surface.boundary_k;
            this._surfaceFieldProfile.soft_depth = this.conf.field.arcade.surface.soft_depth;
            this._surfaceFieldProfile.stick_k = 0;
            this._surfaceFieldProfile.drag_k = capturedFlow && this.conf.field.arcade.surface.enabled !== false
                ? this.conf.field.arcade.surface.flow_drag_k
                : 0;
            this._surfaceFieldProfile.friction_k = 0;
        } else {
            this._surfaceFieldProfile.hold_k = this._diveHeld && !this._isGrounded
                ? 0
                : this.conf.field.hold_k;
            this._surfaceFieldProfile.hold_target_phi = this.conf.field.hold_target_phi;
            this._surfaceFieldProfile.flow_k = 0;
            this._surfaceFieldProfile.block_k = this.conf.field.block_k;
            this._surfaceFieldProfile.soft_depth = this.conf.field.soft_depth;
            this._surfaceFieldProfile.stick_k = this.conf.field.stick_k;
            this._surfaceFieldProfile.drag_k = this.conf.field.drag_k;
            this._surfaceFieldProfile.friction_k = this.conf.field.friction_k;
        }
        return this._surfaceFieldProfile;
    }

    private _getArcadeFieldMotionVelocity(baseVelocity?: Vector3) {
        if (baseVelocity) {
            this._arcadeMotionVelocity.copy(baseVelocity);
            this._arcadeMotionVelocity.x += this._surfaceSamplingVelocity.x + this._environmentVelocity.x;
            this._arcadeMotionVelocity.z += this._surfaceSamplingVelocity.z + this._environmentVelocity.z;
        } else {
            this._arcadeMotionVelocity
                .copy(this._appliedMoveVelocity)
                .add(this._surfaceSamplingVelocity)
                .add(this._environmentVelocity);
        }
        this._arcadeMotionVelocity.y = baseVelocity?.y ?? this._verticalVelocity;
        return this._arcadeMotionVelocity;
    }

    private _updateProceduralPose(delta: number) {
        const poseMoveVelocity = this._getProceduralPoseMoveVelocity();
        const motionSyncedHeading = this.conf.animation.horizontal_pose.heading_mode === "MOTION_SYNC";
        const launchHeadingVelocity = this._launchHeadingActive && !this._launchHeadingPending
            ? this._getLaunchHeadingSignal()
            : null;
        const verticalPoseSignal = this._getResolvedVerticalMotionSignal();
        const frame = this._proceduralPose.update({
            conf: this.conf,
            delta,
            effectiveMoveVelocity: poseMoveVelocity,
            headingVelocity: motionSyncedHeading
                ? launchHeadingVelocity ?? this._moveVelocity
                : undefined,
            turnIntentVelocity: motionSyncedHeading ? poseMoveVelocity : undefined,
            inputDir: this._animationInputDir,
            idleSpeed: this._getAnimationIdleSpeed(),
            verticalSignal: verticalPoseSignal,
            phi: this.surfaceAvailability.available
                ? Number(this._fieldInfoRuntime.phi) || 0
                : Number.POSITIVE_INFINITY,
            landHeight: this._getAnimationLandHeight(),
            flightAirTime: this._airTime,
        });

        this._animationRuntime.y_angle = frame.yawAngle;
        this._animationRuntime.z_turn_angle_now = frame.bankAngle;
        this._animationRuntime.y_turn_speed = frame.yawRate;
        this._animationRuntime.y_speed = frame.yawSpeed;
        this._animationRuntime.y_src = frame.yawSource;
        this._animationRuntime.heading_mode = this.conf.animation.horizontal_pose.heading_mode;
        this._animationRuntime.pose_velocity_src = this._poseVelocitySrc;
        this._animationRuntime.pose_yaw_lock = this._poseVelocitySrc === "locked" ? 1 : 0;
        this._animationRuntime.yaw_k = frame.yawK;
        this._animationRuntime.z_roll_now = frame.bank;
        this._animationRuntime.z_turn_now = frame.turnBank;
        this._animationRuntime.z_roll_hold_now = frame.rollHoldNow;
        this._animationRuntime.z_roll_hold_raw_x = frame.rollHoldRawX;
        this._animationRuntime.z_roll_hold_x = frame.rollHoldSign;
        this._animationRuntime.z_roll_hold_k = frame.rollHoldOn;
        this._animationRuntime.x_now = frame.verticalPitch;
        this._animationRuntime.x_target = frame.pitchTarget;
        this._animationRuntime.x_k = frame.pitchK;
        this._animationRuntime.x_ground_k = frame.pitchGroundK;
        this._animationRuntime.pose_k = frame.poseK;
        this._animationRuntime.yz_speed_k = frame.yzSpeedK;
        this._animationRuntime.yz_height_k = frame.yzHeightK;
        this._animationRuntime.yz_takeoff_k = frame.yzTakeoffK;
        this._animationRuntime.yz_motion_k = frame.yzMotionK;
        this._animationRuntime.y_angle_raw = frame.yawAngleRaw;
        this._animationRuntime.y_angle_final = frame.yawStepFinal;
        this._animationRuntime.z_roll_raw = frame.zRollRaw;
        this._animationRuntime.z_roll_final = frame.zRollFinal;
        this._animationRuntime.reverse_brake_k = this._reverseBrakeK;
        this.modelPose.yaw = frame.yaw;
        this.modelPose.bank = frame.bank;
        this.modelPose.pitch = frame.pitch;
    }

    // Быстрый turn-intent для procedural pose: desired input → собственная applied-скорость →
    // effective/carrier только в свободном полёте. В INTENT он ведёт Yaw и Bank, а в
    // MOTION_SYNC только Bank; Yaw там читает сглаженную собственную скорость. На
    // brake/landing/near-ground источник удерживает последнее направление, чтобы
    // residual self/field не доворачивали птицу на финале посадки.
    private _resolvePoseVelocitySource() {
        if (this._launchHeadingActive && !this._launchHeadingPending) {
            this._poseVelocitySrc = "desired";
            return this._getLaunchHeadingSignal();
        }

        if (this._desiredMoveVelocity.lengthSq() > 0.000001) {
            this._poseVelocitySrc = "desired";
            return this._desiredMoveVelocity;
        }

        if (this._isPoseLandingYawContext()) {
            this._poseVelocitySrc = "locked";
            return this._getPoseLockedVelocity();
        }

        const selfSpeedSq = this._appliedMoveVelocity.x * this._appliedMoveVelocity.x
            + this._appliedMoveVelocity.z * this._appliedMoveVelocity.z;
        const selfEnterSpeed = Math.max(0.01, this._getAnimationIdleSpeed() * 0.25);
        if (selfSpeedSq > selfEnterSpeed * selfEnterSpeed) {
            this._poseVelocitySrc = "self";
            return this._appliedMoveVelocity;
        }

        this._poseVelocitySrc = "effective";
        return this._effectiveMoveVelocity;
    }

    private _getPoseLockedVelocity() {
        const yaw = Number.isFinite(this._proceduralPose.yaw) ? this._proceduralPose.yaw : 0;
        const speed = Math.max(0.02, this._getAnimationIdleSpeed());
        return this._poseLockedVelocity.set(
            Math.sin(yaw) * speed,
            0,
            Math.cos(yaw) * speed,
        );
    }

    private _isPoseLandingYawContext() {
        if (!this.surfaceAvailability.available) return false;
        if (this._landingCommand) return true;
        if (this._locomotionState === "brake" || this._locomotionState === "landing") return true;
        const height = Math.max(0, Number(this._fieldInfoRuntime.phi) || 0);
        return height <= this._getLandingBrakeHeight();
    }

    private _getProceduralPoseMoveVelocity() {
        const source = this._resolvePoseVelocitySource();
        if (!this._canPoweredFlight()) {
            this._reverseBrakeK = 0;
            return source;
        }
        const reverse = this.conf.animation.reverse_brake;
        if (!reverse.enable) {
            this._reverseBrakeK = 0;
            return source;
        }

        const speed = source.length();
        if (speed <= Math.max(0, reverse.release_speed)) {
            this._reverseBrakeK = 0;
            return source;
        }

        this._poseMoveVelocity.copy(source);
        this._poseMoveVelocity.y = 0;
        if (this._poseMoveVelocity.lengthSq() <= 0.000001) {
            this._reverseBrakeK = 0;
            return source;
        }

        this._poseMoveVelocity.normalize();
        this._reverseBrakeForward
            .set(Math.sin(this._proceduralPose.yaw), 0, Math.cos(this._proceduralPose.yaw))
            .normalize();
        const dot = Math.max(-1, Math.min(1, this._poseMoveVelocity.dot(this._reverseBrakeForward)));
        const angle = Math.acos(dot);
        const reverseK = angle <= reverse.angle
            ? 0
            : Math.min(1, (angle - reverse.angle) / Math.max(0.001, Math.PI - reverse.angle)) * reverse.hold_k;
        this._reverseBrakeK = reverseK;
        if (reverseK <= 0.0001) {
            return source;
        }

        this._poseMoveVelocity
            .copy(source)
            .lerp(this._reverseBrakeForward.multiplyScalar(speed), reverseK);
        return this._poseMoveVelocity;
    }

    private _updateDebugVectors() {
        // Рабочая часть: totalVelocity и camera/phase state нужны камере всегда.
        if (this._worldPlacement.pinActive) {
            // Environment owners observe bounded editor motion, while
            // getSelfVelocity/physics remain exactly zero.
            this._totalVelocity.copy(this._worldPlacement.dragVelocity);
        } else {
            this._totalVelocity.copy(this._effectiveMoveVelocity);
            this._totalVelocity.y = this._verticalVelocity + this._lastJumpLiftV;
        }
        this._updateMotionPhaseState();
        this._updateCameraMotionState();

        // Debug-векторы читаются только при включённом Abilities / D.
        if (this.conf.debug.motion !== true) return;
        this._debugVectors.inputTarget
            .copy(this._usesDirectionalCamera3D()
                ? this._directionalDesiredVelocity
                : this._desiredMoveVelocity);
        if (this._usesDirectionalCamera3D()) {
            this._debugVectors.cameraView.copy(this._directionalViewForward);
            this._debugVectors.cameraSteering.copy(this._directionalSteeringForward);
        } else {
            this._debugVectors.cameraView.set(0, 0, 0);
            this._debugVectors.cameraSteering.set(0, 0, 0);
        }
        this._debugVectors.flow.copy(this._surfaceFlowVelocity);
        this._debugVectors.input.copy(this._moveVelocity);
        this._debugVectors.inertia.copy(this._inertiaVelocity);
        this._debugVectors.applied.copy(this._appliedMoveVelocity);
        this._debugVectors.effective.copy(this._effectiveMoveVelocity);
        this._debugVectors.headingForward.copy(this._locomotionForward);
        this._debugVectors.headingRight.copy(this._locomotionRight);

        this._debugVectors.start.copy(this._desiredMoveVelocity);
        this._debugVectors.jump.copy(this._surfaceAlign.worldUp).multiplyScalar(Math.max(this._lastJumpLiftV, this._lastAirLiftV));
        this._debugVectors.jumpCamera.copy(this._surfaceAlign.worldUp).multiplyScalar(this._getAirLiftSignalVelocity());
        this._debugVectors.glide.copy(this._surfaceAlign.worldUp).multiplyScalar(this._lastGlideAccel);
        this._debugVectors.gravity.copy(this._lastGravityVector);
        this._debugVectors.slope.copy(this._lastSlopeAccel);
        this._debugVectors.fieldFlow.copy(this._lastFieldFlowAccel);
        this._debugVectors.fieldNormal.copy(this._lastFieldNormalAccel);
        this._debugVectors.dive.copy(this._surfaceAlign.worldUp).multiplyScalar(-this._lastDiveAccel);
        this._debugVectors.drag.copy(this._surfaceAlign.worldUp).multiplyScalar(this._lastDragAccel);
        this._debugVectors.penetration.copy(this._lastPenetrationAccel);
        this._debugVectors.hold.copy(this._lastHoldAccel);
        this._debugVectors.boundary.copy(this._lastBoundaryAccel);
        this._debugVectors.stick.copy(this._lastStickAccel);
        this._debugVectors.contactN.copy(this._lastContactNormalAccel);
        this._debugVectors.contactT.copy(this._lastContactTangentAccel);
        this._debugVectors.env.copy(this._environmentVelocity);
        this._debugVectors.total.copy(this._totalVelocity);

        this._updateDebugGaugeState();
    }

    private _updateFieldDebugVectors() {
        const configuredScale = Number(options.base?.debugDraw?.vec_scale);
        const scale = (Number.isFinite(configuredScale) ? Math.max(0, configuredScale) : 1) * 0.35;
        const vectors = this._fieldDebugVectors;
        vectors.gravity.copy(this._lastGravityVector).multiplyScalar(scale);
        vectors.flow.copy(this._surfaceFlowVelocity).multiplyScalar(scale);
        vectors.fieldFlow.copy(this._lastFieldFlowAccel).multiplyScalar(scale);
        vectors.fieldNormal.copy(this._lastFieldNormalAccel).multiplyScalar(scale);
        vectors.slope.copy(this._lastSlopeAccel).multiplyScalar(scale);
        vectors.drag.copy(this._surfaceAlign.worldUp).multiplyScalar(this._lastDragAccel * scale);
        vectors.penetration.copy(this._lastPenetrationAccel).multiplyScalar(scale);
        vectors.hold.copy(this._lastHoldAccel).multiplyScalar(scale);
        vectors.boundary.copy(this._lastBoundaryAccel).multiplyScalar(scale);
        vectors.stick.copy(this._lastStickAccel).multiplyScalar(scale);
        vectors.contactN.copy(this._lastContactNormalAccel).multiplyScalar(scale);
        vectors.contactT.copy(this._lastContactTangentAccel).multiplyScalar(scale);
    }

    // Фазовые скаляры для debug-шкал: заполнение стрелок и стека линеек читает эти же значения.
    private _updateDebugGaugeState() {
        const startK = this._getStartK();
        this._debugVectorProgress.start = startK;
        this._debugVectorProgress.jump = this._jumpPhaseK;
        this._debugVectorProgress.jump_camera = this._airLiftVisualK;
        this._debugVectorProgress.glide = this._glideWeight;
        this._debugVectorProgress.dive = this._divePhaseK;

        const gauge = this._debugGaugeState;
        gauge.start_k = startK;
        gauge.jump_k = this._jumpPhaseK;
        gauge.air_lift_k = this._airLiftVisualK;
        gauge.dive_k = this._divePhaseK;
        gauge.dive_active = this._diveHeld;
        gauge.glide_w = this._glideWeight;
        const boostActive = this._isBoostActive();
        gauge.boost_active = boostActive;
        gauge.boost_fill = boostActive ? this._boostCurveK : this._getBoostReadyK();

        // Линейка посадки: шкала высоты 0..landMax*1.5, тики на границах height_range.
        const landMax = Math.max(0.001, this.conf.landing.height_range.max);
        const landScale = landMax * 1.5;
        const phi = this.surfaceAvailability.available
            ? Math.max(0, Number(this._fieldInfoRuntime.phi) || 0)
            : Number.POSITIVE_INFINITY;
        gauge.land_assist_active = this._landAssistActive;
        gauge.land_marker = Math.min(1, phi / landScale);
        gauge.land_fill = Math.max(0, Math.min(1, 1 - phi / landMax));
        gauge.land_ticks[0] = Math.min(1, Math.max(0, this.conf.landing.height_range.min / landScale));
        gauge.land_ticks[1] = Math.min(1, landMax / landScale);

        // Сектор порога скорости Bank activation: шкала 0..full_speed*1.3.
        const yz = this.conf.animation.yz_pose;
        const speed = Math.sqrt(
            this._effectiveMoveVelocity.x * this._effectiveMoveVelocity.x
            + this._effectiveMoveVelocity.z * this._effectiveMoveVelocity.z,
        );
        const speedScale = Math.max(0.001, yz.full_speed * 1.3);
        gauge.pose_speed_k = Math.max(0, Math.min(1, Number(this._animationRuntime.yz_speed_k) || 0));
        gauge.pose_speed_marker = Math.min(1, speed / speedScale);
        gauge.pose_ticks[0] = Math.min(1, Math.max(0, yz.min_speed / speedScale));
        gauge.pose_ticks[1] = Math.min(1, Math.max(0, yz.full_speed / speedScale));
        gauge.pose_yaw = this._proceduralPose.yaw;

        // Сектор agility: заполнение — позиция на кривой манёвренности, шкала 0..speed_range.max*1.3.
        const agility = this.conf.motion.agility;
        const agilityScale = Math.max(0.001, agility.speed_range.max * 1.3);
        gauge.agility_k = this._horizontalMotionState?.agilityK ?? 0;
        gauge.agility_marker = Math.min(1, speed / agilityScale);
        gauge.agility_ticks[0] = Math.min(1, Math.max(0, agility.speed_range.min / agilityScale));
        gauge.agility_ticks[1] = Math.min(1, Math.max(0, agility.speed_range.max / agilityScale));

        gauge.pose_pitch = Number(this._animationRuntime.x_now) || 0;
        gauge.pose_pitch_target = Number(this._animationRuntime.x_target) || 0;
        gauge.pose_bank = Number(this._animationRuntime.z_roll_now) || 0;

        this._updateDebugSmoothnessState(gauge, speed);
    }

    // Debug-плавность: дуга доворота (desired vs heading), угловая скорость смены курса,
    // продольное ускорение и возраст locomotion-режима. Только чтение runtime, физику не меняет.
    private _updateDebugSmoothnessState(
        gauge: ReturnType<typeof createHeroMotionDebugPhaseGaugeState>,
        speed: number,
    ) {
        const dt = Math.max(0.0001, this._lastFrameDelta);
        const smoothBlend = 1 - Math.exp(-dt / 0.12);

        // Дуга доворота: ошибка курса между desired-направлением и yaw позы, окно ±90°.
        const desired = this._desiredMoveVelocity;
        const desiredLenSq = desired.x * desired.x + desired.z * desired.z;
        gauge.turn_valid = desiredLenSq > 0.000001;
        if (gauge.turn_valid) {
            const desiredYaw = Math.atan2(desired.x, desired.z);
            let yawError = desiredYaw - gauge.pose_yaw;
            while (yawError > Math.PI) yawError -= Math.PI * 2;
            while (yawError < -Math.PI) yawError += Math.PI * 2;
            const halfWindow = Math.PI * 0.5;
            gauge.turn_target_t = 0.5 + Math.max(-1, Math.min(1, yawError / halfWindow)) * 0.5;
            gauge.turn_error_k = Math.min(1, Math.abs(yawError) / halfWindow);
            gauge.turn_error_rad = Math.max(-halfWindow, Math.min(halfWindow, yawError));
        } else {
            gauge.turn_target_t = 0.5;
            gauge.turn_error_k = 0;
            gauge.turn_error_rad = 0;
        }

        // Угловая скорость смены направления applied-скорости; 1 ≈ 180°/с.
        let turnRate = 0;
        if (speed > 0.02 && this._debugPrevAppliedSpeed > 0.02) {
            const dirYawNow = Math.atan2(this._appliedMoveVelocity.x, this._appliedMoveVelocity.z);
            const dirYawPrev = Math.atan2(this._debugPrevAppliedDir.x, this._debugPrevAppliedDir.z);
            let yawStep = dirYawNow - dirYawPrev;
            while (yawStep > Math.PI) yawStep -= Math.PI * 2;
            while (yawStep < -Math.PI) yawStep += Math.PI * 2;
            turnRate = Math.abs(yawStep) / dt / Math.PI;
        }
        this._debugTurnRateSmooth += (Math.min(1, turnRate) - this._debugTurnRateSmooth) * smoothBlend;
        gauge.turn_rate_k = this._debugTurnRateSmooth;

        // Продольное ускорение: 1 ≈ набор max_speed за секунду; маркер хранит знак.
        const appliedSpeed = Math.sqrt(
            this._appliedMoveVelocity.x * this._appliedMoveVelocity.x
            + this._appliedMoveVelocity.z * this._appliedMoveVelocity.z,
        );
        const accelNorm = Math.max(0.001, this.conf.motion.cruise.max_speed);
        const accelSigned = (appliedSpeed - this._debugPrevAppliedSpeed) / dt / accelNorm;
        this._debugAccelSmooth += (Math.max(-1, Math.min(1, accelSigned)) - this._debugAccelSmooth) * smoothBlend;
        gauge.accel_k = Math.abs(this._debugAccelSmooth);
        gauge.accel_marker = 0.5 + this._debugAccelSmooth * 0.5;

        // Возраст locomotion-режима: заполнение к 1 за 2 секунды стабильного режима.
        if (this._locomotionState !== this._debugPrevLocomotionState) {
            this._debugPrevLocomotionState = this._locomotionState;
            this._debugStateAge = 0;
        }
        this._debugStateAge += dt;
        gauge.state_age_t = Math.min(1, this._debugStateAge / 2);

        this._debugPrevAppliedDir.copy(this._appliedMoveVelocity);
        this._debugPrevAppliedSpeed = appliedSpeed;
    }

    private _updateMotionPhaseState() {
        const groundJumpT = Math.max(0.001, this.conf.jump.ground_jump_visual_t);
        const takeoffSignalT = this._takeoffCruiseActive
            ? Math.max(groundJumpT, this.conf.motion.start.duration)
            : groundJumpT;
        const airJumpT = 0.55;
        const jumpLimit = Math.max(0.25, this.conf.jump.jump_1_h / Math.max(0.05, this.conf.jump.jump_up_t));
        const fallLimit = Math.max(0.25, this.conf.fall.dive_acc * Math.max(0.1, this.conf.fall.dive_t));
        const jumpLiftK = Math.max(0, Math.min(1, this._lastJumpLiftV / jumpLimit));
        const airLiftK = Math.max(0, Math.min(1, Math.max(this._lastAirLiftV, this._lastAirLiftTotalV) / jumpLimit));
        this._jumpPhaseK = Math.max(
            Math.max(0, Math.min(1, this._groundJumpVisualTime / groundJumpT)),
            Math.max(0, Math.min(1, this._takeoffAnimTime / takeoffSignalT)),
            jumpLiftK,
        );
        this._doubleJumpPhaseK = Math.max(
            Math.max(0, Math.min(1, this._airImpulseAnimTime / airJumpT)),
            this._airLiftVisualK,
            this._jumpCount > 1 ? jumpLiftK : 0,
        );
        this._jumpMotionK = Math.max(
            jumpLiftK,
            airLiftK,
            this._jumpPhaseK,
            this._doubleJumpPhaseK,
        );
        this._divePhaseK = this._diveHeld
            ? Math.max(this._divePhaseK, Math.max(0, Math.min(1, this._diveHeldTime / Math.max(0.001, this.conf.fall.dive_t))))
            : 0;
        const relativeVerticalVelocity = this._getSurfaceRelativeVerticalVelocity();
        this._fallPhaseK = !this._diveHeld && relativeVerticalVelocity < -0.0001
            ? Math.max(0, Math.min(1, -relativeVerticalVelocity / fallLimit))
            : 0;
    }

    private _getCameraJumpEventAge() {
        if (!Number.isFinite(this._cameraJumpEventTime)) {
            return Infinity;
        }
        return Math.max(0, (Date.now() - this._cameraJumpEventTime) / 1000);
    }

    private _updateAnimationState(delta: number) {
        const maxSpeed = Math.max(0.001, this.conf.motion.cruise.max_speed);
        const appliedHorizontalSpeed = Math.max(0, this._appliedMoveVelocity.length());
        const horizontalSpeed = Math.max(0, this._effectiveMoveVelocity.length());
        const heightAboveSurface = this.surfaceAvailability.available
            ? Math.max(0, Number(this._fieldInfoRuntime.phi) || 0)
            : Number.POSITIVE_INFINITY;
        const animationSpeed = horizontalSpeed;
        const idleSpeed = this._getAnimationIdleSpeed();
        const landHeight = this._getAnimationLandHeight();
        const withinLandingHeight = this.surfaceAvailability.available
            && heroUsesSpaceField(this.conf)
            && heightAboveSurface <= landHeight;
        const verticalSignal = this._getResolvedVerticalMotionSignal();
        const reverseBrakeInput = this._isFlightReverseBrakeInput(this._animationInputDir, this._animationHasShift);
        const hasManualMoveInput = this._hasHorizontalMoveInput(this._animationInputDir, this._animationHasShift);
        const hasHorizontalInput = hasManualMoveInput || this._takeoffCruiseActive;
        const forwardHeld = (this._animationHasShift && this._animationInputDir.z > 0.001) || this._takeoffCruiseActive;
        const boosting = this._isBoostActive();
        const speed01 = Math.min(1, animationSpeed / maxSpeed);
        const groundTakeoffSignal = this._takeoffAnimTime > 0;
        const airImpulseSignal = this._airImpulseAnimTime > 0;
        const verticalTakeoffSignal = groundTakeoffSignal || airImpulseSignal;

        // Anti-bounce: после касания горизонтальный input не должен сразу перезапускать takeoff.
        // Явный Space/air impulse/boost остаются командами немедленной отмены.
        if (verticalTakeoffSignal || boosting) {
            this._landAntiBounceTime = 0;
        } else {
            this._landAntiBounceTime = Math.max(0, this._landAntiBounceTime - Math.max(0, delta));
        }
        const moving = animationSpeed > idleSpeed && this._landAntiBounceTime <= 0;

        if (verticalTakeoffSignal) {
            this._animationVerticalFlightActive = true;
        }

        const startedMoving = moving && !this._prevAnimationMoving;
        const stoppedMoving = !moving && this._prevAnimationMoving;
        const verticalStarted = this._animationVerticalFlightActive && !this._prevAnimationVerticalFlightActive;
        const airborneFlightHold = this._prevAnimationFlightActive && !moving && !withinLandingHeight;
        const flightActive = moving || this._animationVerticalFlightActive || airborneFlightHold;
        // Left/Right при команде посадки не считаются удерживающим полёт input-ом;
        // только forward остаётся явным намерением лететь дальше.
        const landingHoldInput = hasHorizontalInput && (!this._landingCommand || forwardHeld);
        const timeToIdleSpeed = estimateHeroTimeToIdleSpeed(this.conf, animationSpeed, idleSpeed, landingHoldInput);
        const landingEstimate = this.surfaceAvailability.available
            ? estimateHeroTimeToLanding({
                conf: this.conf,
                fieldRuntime: this._fieldInfoRuntime,
                heightAboveSurface,
                landHeight,
                verticalSpeed: verticalSignal,
                verticalTakeoffSignal,
                hasHorizontalInput: landingHoldInput,
                horizontalSpeed: animationSpeed,
            })
            : null;
        const timeToContact = landingEstimate?.time ?? Number.POSITIVE_INFINITY;
        const timeToLanding = Math.max(timeToContact, timeToIdleSpeed);
        const predictWindow = getHeroAutoLandingPredictRange(this.conf);
        const timeInsideLandingWindow = Number.isFinite(timeToLanding)
            && timeToLanding >= predictWindow.min
            && timeToLanding <= predictWindow.max;
        const commandLandingBlocked = landingHoldInput && moving && !withinLandingHeight;
        const landingBlocked = verticalTakeoffSignal || commandLandingBlocked || landingEstimate?.blocked !== false;
        const landingBlockReason = verticalTakeoffSignal
            ? "takeoff"
            : commandLandingBlocked
                ? "input"
                : landingEstimate?.reason ?? "surface_unavailable";
        const landingPredicted = flightActive
            && this.conf.animation.auto_landing.enabled !== false
            && !withinLandingHeight
            && !landingBlocked
            && timeInsideLandingWindow;
        const speedReadyToLand = animationSpeed <= idleSpeed;
        const canFinishLanding = withinLandingHeight
            && !verticalTakeoffSignal
            && speedReadyToLand
            && (!landingHoldInput || !moving);
        const verticalLanded = this._prevAnimationVerticalFlightActive
            && this._animationVerticalFlightActive
            && canFinishLanding;
        if (verticalLanded) {
            this._animationVerticalFlightActive = false;
        }
        const speedStartedFlight = startedMoving && (!this._prevAnimationFlightActive || withinLandingHeight);
        const groundVerticalStarted = verticalStarted && groundTakeoffSignal && withinLandingHeight;
        const startedFlight = speedStartedFlight || groundVerticalStarted;
        const speedStoppedFlight = stoppedMoving
            && this._prevAnimationFlightActive
            && canFinishLanding;
        const groundedSpeedStop = this._prevAnimationFlightActive
            && !moving
            && canFinishLanding;
        const stoppedFlight = speedStoppedFlight || groundedSpeedStop || verticalLanded;
        if (stoppedFlight) {
            this._landAntiBounceTime = Math.max(this._landAntiBounceTime, this.conf.landing.anti_bounce_t);
            this._takeoffCruiseActive = false;
        }
        const animationFlying = flightActive && !stoppedFlight;
        const animationGrounded = !animationFlying;
        const speedState: HeroAnimationSpeedState = stoppedFlight
            ? "land"
            : startedFlight
                ? "takeoff"
                : animationFlying
                    ? "fly"
                    : "idle";

        if (!animationFlying) {
            this._airTime = 0;
        } else {
            this._airTime += Math.max(0, delta);
        }

        this._animationState.speedState = speedState;
        this._animationState.grounded = animationGrounded;
        this._animationState.flying = animationFlying;
        // GLIDE uses the full airborne animation resolver too; only JUMP_ONLY
        // stays on the ground-character fallback with its jump clips.
        this._animationState.canFly = this._canGlide();
        // takingOff является коротким состоянием, а leftGround — однокадровым
        // событием. Это сохраняет стартовый клип при раннем Space, когда GLTF
        // становится готов через несколько кадров после физического старта.
        this._animationState.takingOff = startedFlight
            || (groundTakeoffSignal && animationFlying);
        this._animationState.airImpulse = animationFlying && this._airImpulseAnimTime > 0;
        this._animationState.rising = animationFlying && verticalSignal > 0.08;
        this._animationState.diving = animationFlying && (this._diveHeld || verticalSignal < -0.16);
        this._animationState.braking = animationFlying
            && ((!hasHorizontalInput && appliedHorizontalSpeed > maxSpeed * 0.22)
                || (reverseBrakeInput && appliedHorizontalSpeed > idleSpeed));
        this._animationState.movingForward = this._animationHasShift && this._animationInputDir.z > 0.001;
        this._animationState.movingBackward = !this._canPoweredFlight()
            && this._animationHasShift
            && this._animationInputDir.z < -0.001;
        this._animationState.strafeLeft = this._animationHasShift && this._animationInputDir.x < -0.001;
        this._animationState.strafeRight = this._animationHasShift && this._animationInputDir.x > 0.001;
        const turnRoleSpeed = Math.max(0.15, this.conf.animation.y_speed_range.min * 0.35);
        this._animationState.turnLeft = animationFlying && this._proceduralPose.yawRate < -turnRoleSpeed;
        this._animationState.turnRight = animationFlying && this._proceduralPose.yawRate > turnRoleSpeed;
        this._animationState.landed = stoppedFlight;
        this._animationState.leftGround = startedFlight;
        this._animationState.moving = moving;
        this._animationState.boosting = boosting;
        this._animationState.fastIntent = boosting;
        this._animationState.hasMoveInput = hasHorizontalInput;
        this._animationState.landingCommand = this._landingCommand;
        this._animationState.startedMoving = startedMoving;
        this._animationState.stoppedMoving = stoppedMoving;
        this._animationState.releasedMove = !hasHorizontalInput && this._prevAnimationHasInput;
        this._animationState.motionSpeed = animationSpeed;
        this._animationState.horizontalSpeed = horizontalSpeed;
        this._animationState.verticalSpeed = verticalSignal;
        this._animationState.heightAboveSurface = heightAboveSurface;
        this._animationState.idleSpeed = idleSpeed;
        this._animationState.speed01 = speed01;
        this._animationState.airTime = this._airTime;
        this._animationState.landingPredicted = landingPredicted;
        this._animationState.landingBlocked = landingBlocked;
        this._animationState.landingPredictSource = landingEstimate?.source ?? "surface_unavailable";
        this._animationState.landingBlockReason = landingBlockReason;
        this._animationState.timeToLanding = timeToLanding;
        this._animationState.timeToIdleSpeed = timeToIdleSpeed;
        this._animationState.timeToMotionStart = this._isStartActive()
            ? Math.max(0, this.conf.motion.start.duration - this._startTime)
            : 0;
        this._animationRuntime.state = speedState;
        this._animationRuntime.speed = animationSpeed;
        this._animationRuntime.land_height = landHeight;
        this._animationRuntime.landing_predicted = landingPredicted ? 1 : 0;
        this._animationRuntime.landing_blocked = landingBlocked ? 1 : 0;
        this._animationRuntime.landing_source = landingEstimate?.source ?? "surface_unavailable";
        this._animationRuntime.landing_reason = landingBlockReason;
        this._animationRuntime.landing_window_min = predictWindow.min;
        this._animationRuntime.landing_window_max = predictWindow.max;
        this._animationRuntime.landing_flow_w = this._fieldInfoRuntime.flow_w;
        this._animationRuntime.landing_capture_w = this._fieldInfoRuntime.capture_w;
        this._animationRuntime.time_to_land = timeToLanding;
        this._animationRuntime.time_to_idle = timeToIdleSpeed;
        this._animationRuntime.horizontal_speed = horizontalSpeed;
        this._animationRuntime.vertical_speed = verticalSignal;
        this._animationRuntime.height = heightAboveSurface;
        this._animationRuntime.idle_speed = idleSpeed;
        this._animationRuntime.moving = moving ? 1 : 0;
        this._animationRuntime.speed01 = speed01;
        this._syncSpeedInfoRuntime();
        this._animationRuntime.grounded = animationGrounded ? 1 : 0;
        this._animationRuntime.landed = stoppedFlight ? 1 : 0;
        this._animationRuntime.left_ground = startedFlight ? 1 : 0;

        this._prevAnimationMoving = moving;
        this._prevAnimationHasInput = hasHorizontalInput;
        this._prevAnimationFlightActive = animationFlying;
        this._prevAnimationVerticalFlightActive = this._animationVerticalFlightActive;
    }

    private _getAnimationIdleSpeed() {
        return Math.max(0, this._readNumber(this.conf.animation?.idle_speed, 0.18));
    }

    private _getAnimationLandHeight() {
        return Math.max(0, this._readNumber(this.conf.landing?.height_range?.min, 0.12));
    }

    private _getStartTargetSpeed() {
        if (!this._isStartActive()) return 0;
        const curveK = evalCurve(this.conf.motion.start.speed_curve, this._getStartK());
        return this.conf.motion.cruise.base_speed * curveK;
    }

    private _getLandingThresholdHeight() {
        return this._getAnimationLandHeight();
    }

    getFieldProfile() {
        return this._getSurfaceFieldProfile();
    }

    private _updateCameraMotionState() {
        const self = this._cameraMotionState.selfVelocity;
        const world = this._cameraMotionState.worldVelocity;
        const total = this._cameraMotionState.totalVelocity;

        total.copy(this._totalVelocity);

        self.copy(this._moveVelocity);
        if (this._flightImpulses.length > 0 || this._lastJumpLiftV > 0.0001 || this._lastAirLiftV > 0.0001) {
            self.y = Math.max(self.y, Math.max(0, this._totalVelocity.y));
        } else if (this._diveHeld && this._verticalVelocity < -0.0001) {
            self.y = Math.min(self.y, this._verticalVelocity);
        } else {
            self.y = 0;
        }

        this._cameraMotionWorld.copy(total).sub(self);
        if (this._cameraMotionWorld.lengthSq() <= 0.0000001) {
            this._cameraMotionWorld.set(0, 0, 0);
        }

        this._prepareCameraReactionSignal(this._cameraMotionSelfPrepared, self, this._getCameraSelfSignalLimit());
        self.copy(this._cameraMotionSelfPrepared);
        this._prepareCameraReactionSignal(this._cameraMotionWorldPrepared, this._cameraMotionWorld, this._getCameraWorldSignalLimit());
        world.copy(this._cameraMotionWorldPrepared);
        const fieldEnabled = this.surfaceAvailability.available && heroUsesSpaceField(this.conf);
        this._cameraMotionState.jumpRawVelocity = Math.max(0, this._lastJumpLiftV);
        this._cameraMotionState.airLiftSignalVelocity = Math.max(0, this._getAirLiftSignalVelocity());
        // Полевые факты для камеры: сейчас источник — ArcadeFlow, при переходе
        // на Space Field заполняются те же поля из нового поля.
        if (fieldEnabled && this.conf.field.controller === "ARCADE_FLOW") {
            this._cameraMotionState.externalMotionK = Math.min(1, Math.max(0, this._arcadeFlowDebug.flow_w));
            // Вертикаль поля = slope-follow + желаемый layer-подхват: обе —
            // target-скорости поля; при overshoot в ride-канале менять на max().
            this._cameraMotionState.externalVerticalSpeed = this._arcadeFlowDebug.flow_v.y + this._arcadeFlowDebug.layer_v;
            this._cameraMotionState.surfaceK = Math.min(1, Math.max(0, this._contactState.contact_w));
            this._cameraMotionState.supportK = Math.min(1, Math.max(0, this._contactState.support_w));
            this._cameraMotionState.externalLiftAcceleration = this._arcadeFlowDebug.normal_acc.y;
        } else {
            this._cameraMotionState.externalMotionK = 0;
            this._cameraMotionState.externalVerticalSpeed = 0;
            this._cameraMotionState.surfaceK = Math.min(1, Math.max(0, this._contactState.contact_w));
            this._cameraMotionState.supportK = 0;
            this._cameraMotionState.externalLiftAcceleration = 0;
        }
        this._cameraMotionState.grounded = this._isGrounded;
        this._cameraMotionState.fieldNormal.copy(
            fieldEnabled ? this._surfaceFieldSample.normal : this._surfaceAlign.worldUp,
        );
        if (fieldEnabled) {
            this._cameraMotionState.externalVelocity
                .copy(this._surfaceFlowVelocity)
                .add(this._environmentVelocity);
        } else {
            this._cameraMotionState.externalVelocity.set(0, 0, 0);
        }
        this._cameraMotionState.poseYaw = this.modelPose.yaw;
        this._cameraMotionState.jumpK = this._jumpPhaseK;
        this._cameraMotionState.doubleJumpK = this._doubleJumpPhaseK;
        this._cameraMotionState.jumpMotionK = this._jumpMotionK;
        this._cameraMotionState.jumpEventId = this._cameraJumpEventId;
        this._cameraMotionState.jumpEventAge = this._getCameraJumpEventAge();
        this._cameraMotionState.jumpEventKind = this._cameraJumpEventKind;
        this._cameraMotionState.jumpLiftK = this._cameraJumpEventStrength;
        this._cameraMotionState.diveK = this._divePhaseK;
        this._cameraMotionState.fallK = this._fallPhaseK;
        this._cameraMotionState.cameraPitchIntent = this._cameraPitchIntent;
        this._cameraMotionState.verticalIntent = this._verticalIntent;
        this._cameraMotionState.controlledMotionK = Math.min(1, Math.max(
            this._jumpPhaseK,
            this._doubleJumpPhaseK,
            this._jumpMotionK,
            this._divePhaseK,
            Math.abs(this._verticalIntent),
        ));
        this._updateCameraTargetFrame();
    }

    // Телепорт сокета (spawn/загрузка профиля): камера обязана снапнуться, а не
    // интерполировать. Флаг живёт один кадр — до ближайшего экспорта контракта.
    markTeleported() {
        this._teleportPending = true;
        this._inputContactReady = false;
    }

    resetAfterTeleport() {
        this._desiredMoveVelocity.set(0, 0, 0);
        this._resetDirectionalCamera3DRuntime();
        this._moveVelocity.set(0, 0, 0);
        this._inertiaVelocity.set(0, 0, 0);
        this._appliedMoveVelocity.set(0, 0, 0);
        this._effectiveMoveVelocity.set(0, 0, 0);
        this._totalVelocity.set(0, 0, 0);
        this._debugTravelQueue.clear();
        this._worldPlacement.reset();
        this._terrainApproachPlanner.reset();
        this._terrainApproachPlanPending = false;
        this._terrainApproachFrameDelta = 0;
        this._terrainApproachEnergyError = 0;
        this._flightImpulses.length = 0;
        this._clearAirLiftJump();
        this._verticalVelocity = 0;
        this._preContactVerticalVelocity = 0;
        this._lastJumpLiftV = 0;
        this._jumpMotionK = 0;
        this._jumpPhaseK = 0;
        this._doubleJumpPhaseK = 0;
        this._divePhaseK = 0;
        this._fallPhaseK = 0;
        this._diveHeld = false;
        this._manualDiveHeld = false;
        this._inputSource = "NONE";
        this._diveHeldTime = 0;
        this._landingCommand = false;
        this._landAssistActive = false;
        this._landAntiBounceTime = 0;
        this._forwardTakeoffInputPrev = false;
        this._launchContactLocked = false;
        this._launchSeparated = false;
        this._clearLaunchHeading();
        this._takeoffCruiseActive = false;
        this._startTime = Infinity;
        this._cruiseT = 0;
        this._cruiseHasInput = false;
        this._locomotionState = "idle";
        this._boostElapsed = Infinity;
        this._boostCurveK = 0;
        this._boostReleaseElapsed = Infinity;
        this._boostReleaseStartK = 0;
        this._boostCruiseHoldT = Number.NaN;
        this._boostEventSnapshot.active = false;
        this._boostEventSnapshot.progress = 1;
        this._isGrounded = false;
        this._arcadeRideActive = false;
        this._arcadeRidePhi = 0;
        this._lastInteractionSurfaceHeight = Number.NaN;
        this._hasPrevResolvedVelocity = false;
        this._prevResolvedVelocity.set(0, 0, 0);
        this._cameraMotionState.resolvedVelocity.set(0, 0, 0);
        this._cameraMotionState.resolvedAcceleration.set(0, 0, 0);
        this._prevAnimationMoving = false;
        this._prevAnimationHasInput = false;
        this._prevAnimationFlightActive = false;
        this._prevAnimationVerticalFlightActive = false;
        this._animationVerticalFlightActive = false;
        this.markTeleported();
    }

    /**
     * Последняя host-owned защита аналитической плоскости.
     *
     * Это не часть Space Field solver: production ничего не вызывает здесь
     * автоматически. Лаборатория может сохранить самостоятельный пол даже
     * когда пользователь намеренно выключил field/collider для эксперимента.
     */
    applyExternalGroundPlane(heroPos: Vector3, surfaceY: number) {
        const safeY = Number.isFinite(surfaceY) ? surfaceY : 0;
        if (heroPos.y >= safeY) return false;

        heroPos.y = safeY;
        if (this._verticalVelocity < 0) this._verticalVelocity = 0;
        if (this._lastJumpLiftV < 0) this._lastJumpLiftV = 0;
        this._isGrounded = true;
        this._contactState.grounded = true;
        this._contactState.resolved_phi = 0;
        this._lastInteractionSurfaceHeight = safeY;
        this._fieldInfoRuntime.phi = 0;
        this._launchContactLocked = false;
        this._launchSeparated = false;
        this._jumpCount = 0;
        this._airMobilityConsumedSinceLanding = false;
        this._totalVelocity.y = 0;
        this._inputContactReady = true;
        return true;
    }

    // CameraTargetFrame: resolved-факты для камеры. Только экспорт уже
    // вычисленных решателем величин — физику не меняет.
    private _updateCameraTargetFrame() {
        const state = this._cameraMotionState;
        const resolved = state.resolvedVelocity;
        resolved.copy(this._appliedMoveVelocity);
        resolved.y = this._verticalVelocity + this._lastJumpLiftV;

        const delta = this._lastFrameDelta;
        if (this._hasPrevResolvedVelocity && delta > 0.000001) {
            state.resolvedAcceleration
                .copy(resolved)
                .sub(this._prevResolvedVelocity)
                .divideScalar(delta);
        } else {
            state.resolvedAcceleration.set(0, 0, 0);
        }
        this._prevResolvedVelocity.copy(resolved);
        this._hasPrevResolvedVelocity = true;

        state.externalResolvedVelocity
            .copy(this._effectiveMoveVelocity)
            .sub(this._appliedMoveVelocity);
        // Вертикальный вклад поля уже растворён решателем в resolved vy.
        state.externalResolvedVelocity.y = 0;

        state.intentVelocity.copy(
            this._debugTravelQueue.frameActive
                ? this._debugTravelQueue.frameVelocity
                : this._moveVelocity,
        );
        state.intentVelocity.y = this._preContactVerticalVelocity;

        const intendedY = this._preContactVerticalVelocity;
        const resolvedY = this._verticalVelocity;
        if (Math.abs(intendedY) <= 0.0001) {
            state.intentAppliedK = 1;
        } else if (intendedY * resolvedY <= 0) {
            state.intentAppliedK = 0;
        } else {
            state.intentAppliedK = Math.max(0, Math.min(1, resolvedY / intendedY));
        }

        const surfaceActive = this._isGrounded
            || this._contactState.contact_w > 0.05
            || this._contactState.support_w > 0.05;
        state.surfaceConstrained = surfaceActive
            && intendedY < -0.02
            && state.intentAppliedK < 0.5;

        state.teleported = this._teleportPending;
        this._teleportPending = false;
    }

    private _getCameraSelfSignalLimit() {
        const moveLimit = Math.max(0.25, this.conf.motion.cruise.max_speed);
        const jumpLimit = Math.max(0.25, this.conf.jump.jump_1_h / Math.max(0.05, this.conf.jump.jump_up_t));
        const diveLimit = Math.max(0.25, this.conf.fall.dive_acc * Math.max(0.1, this.conf.fall.dive_t));
        return Math.max(moveLimit, jumpLimit, diveLimit);
    }

    private _getCameraWorldSignalLimit() {
        const base = this._getCameraSelfSignalLimit();
        const gravityLimit = heroUsesWorldPhysics(this.conf)
            ? Math.max(0.25, this.conf.field.gravity * 0.35)
            : 0.25;
        return Math.max(base * 1.15, gravityLimit);
    }

    private _prepareCameraReactionSignal(target: Vector3, source: Vector3, limit: number) {
        target.copy(source);

        const safeLimit = Math.max(0.001, limit);
        const len = target.length();
        if (len <= 0.0000001) {
            target.set(0, 0, 0);
            return target;
        }

        const limitedLen = safeLimit * Math.tanh(len / safeLimit);
        if (limitedLen <= 0.0000001) {
            target.set(0, 0, 0);
            return target;
        }

        target.multiplyScalar(limitedLen / len);
        return target;
    }
}
