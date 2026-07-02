import { Quaternion, Vector3 } from "three";
import { FolderApi } from "tweakpane";

import { options } from "../../options";
import { objV3Get } from "../../../../helper/ThreeHelper";
import { clamp01 } from "../../../../helper/Easing";
import { MorphMesh } from "../MorphMesh/MorphMesh";
import { HeroInputPulseState } from "./BaseHero";
import {
    CurvePresetName,
    CURVE_PRESETS,
    cloneCurve,
    curveFromUnknown,
    evalCurve,
} from "../../../../base/tweakpane/MotionCurve";
import { addConfigDebugToggle, addConfigDescriptionList, addCustomBezierControl, CustomBezierControl } from "../../../../base/tweakpane/TweakpaneTools";
import { createNearFieldResponseState, solveNearFieldResponse } from "../../Physics/NearFieldResponse";
import {
    clearArcadeFlowDebugState,
    createArcadeFlowResponseDebugState,
    solveArcadeFlowResponse,
} from "../../Physics/ArcadeFlowResponse";
import {
    computeFieldHeightWeight,
    createFieldSample,
    FieldCurveMode,
    FieldProfile,
    FieldSample,
} from "../../Physics/FieldSample";
import { sampleSurfaceField } from "../../Physics/SurfaceFieldAdapter";
import {
    createHeroVerticalStepResult,
    stepVerticalMotion,
    updateHorizontalMotionState,
} from "./HeroForceStage";
import {
    GrassInteractionState,
    HeroCameraMotionState,
    HeroFlightImpulse,
    HeroAnimationSpeedState,
    HeroMotionAnimationState,
    HeroMotionConfig,
    HeroMotionControlFrame,
    HeroMotionDebugVector,
    HeroMotionRange,
    FieldControllerMode,
} from "./HeroMotionTypes";

export type {
    GrassInteractionState,
    HeroCameraMotionState,
    HeroMotionAnimationState,
    HeroMotionConfig,
    HeroMotionControlFrame,
    HeroMotionDebugVector,
    FieldControllerMode,
    MotionMode,
} from "./HeroMotionTypes";

type HeroMotionPrepareArgs = {
    heroPos: Vector3;
    morphMesh: MorphMesh;
    controlFrame: HeroMotionControlFrame;
    delta: number;
    inputDir: Vector3;
    hasShift: boolean;
    inputPulse: HeroInputPulseState;
};

type HeroMotionFinishArgs = {
    heroPos: Vector3;
    morphMesh: MorphMesh;
    delta: number;
};

type HeroMotionFrameState = {
    intersection: Vector3;
    normal: Vector3;
};

type HeroLandingEstimate = {
    time: number;
    blocked: boolean;
    source: string;
    reason: string;
};

export class HeroMotion {
    conf: HeroMotionConfig = this._createDefaultConfig();

    private readonly _surfaceProbeDistance = 0.18;
    private readonly _surfaceQueryPoints = [
        new Vector3(),
        new Vector3(),
        new Vector3(),
        new Vector3(),
        new Vector3(),
    ];
    private readonly _surfaceNormal = new Vector3(0, 1, 0);
    private readonly _worldUp = new Vector3(0, 1, 0);
    private readonly _currentUp = new Vector3(0, 1, 0);
    private readonly _surfaceTiltTarget = new Quaternion();
    private readonly _surfaceTiltCurrent = new Quaternion();
    private readonly _surfaceAlignQuaternion = new Quaternion();
    private readonly _surfaceBlendNormal = new Vector3(0, 1, 0);

    private readonly _desiredMoveVelocity = new Vector3();
    private readonly _moveVelocity = new Vector3();
    private readonly _inertiaVelocity = new Vector3();
    private readonly _appliedMoveVelocity = new Vector3();
    private readonly _surfaceFlowVelocity = new Vector3();
    private readonly _environmentVelocity = new Vector3();
    private readonly _effectiveMoveVelocity = new Vector3();
    private readonly _arcadeMotionVelocity = new Vector3();
    private readonly _totalVelocity = new Vector3();

    private readonly _tmpRight = new Vector3();
    private readonly _tmpForward = new Vector3();
    private readonly _tmpMoveStep = new Vector3();
    private readonly _yawCommandVelocity = new Vector3();
    private readonly _interactionState: GrassInteractionState = {
        position: new Vector3(),
        forward: new Vector3(0, 0, 1),
        up: new Vector3(0, 1, 0),
        heightAboveSurface: 0,
    };
    private readonly _interactionRight = new Vector3();

    private readonly _debugVectors = {
        inputTarget: new Vector3(),
        flow: new Vector3(),
        input: new Vector3(),
        inertia: new Vector3(),
        applied: new Vector3(),
        effective: new Vector3(),
        jump: new Vector3(),
        lift: new Vector3(),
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
    private readonly _fieldInfoRuntime = {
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
    };

    private readonly _debugVectorList: HeroMotionDebugVector[] = [
        { key: "input_target", vector: this._debugVectors.inputTarget, color: "#35b3ff", radius: 0.0014 },
        { key: "flow", vector: this._debugVectors.flow, color: "#b744ff", radius: 0.0016 },
        { key: "input", vector: this._debugVectors.input, color: "#30e3ff", radius: 0.0018 },
        { key: "inertia", vector: this._debugVectors.inertia, color: "#3afc78", radius: 0.0018 },
        { key: "applied", vector: this._debugVectors.applied, color: "#00f5b8", radius: 0.0017 },
        { key: "effective", vector: this._debugVectors.effective, color: "#00ffd5", radius: 0.0020 },
        { key: "jump", vector: this._debugVectors.jump, color: "#ffd047", radius: 0.0019 },
        { key: "lift", vector: this._debugVectors.lift, color: "#ffe69b", radius: 0.0018 },
        { key: "gravity", vector: this._debugVectors.gravity, color: "#ff5c5c", radius: 0.0019 },
        { key: "slope", vector: this._debugVectors.slope, color: "#70e000", radius: 0.0019 },
        { key: "field_flow", vector: this._debugVectors.fieldFlow, color: "#b744ff", radius: 0.0021 },
        { key: "field_normal", vector: this._debugVectors.fieldNormal, color: "#facc15", radius: 0.0021 },
        { key: "dive", vector: this._debugVectors.dive, color: "#ff8a2b", radius: 0.0018 },
        { key: "drag", vector: this._debugVectors.drag, color: "#ff79c6", radius: 0.0016 },
        { key: "penetration", vector: this._debugVectors.penetration, color: "#ff4d6d", radius: 0.0018 },
        { key: "hold", vector: this._debugVectors.hold, color: "#facc15", radius: 0.0019 },
        { key: "boundary", vector: this._debugVectors.boundary, color: "#fbbf24", radius: 0.0020 },
        { key: "stick", vector: this._debugVectors.stick, color: "#ffd166", radius: 0.0018 },
        { key: "contact_n", vector: this._debugVectors.contactN, color: "#fff38d", radius: 0.0019 },
        { key: "contact_t", vector: this._debugVectors.contactT, color: "#ffe57a", radius: 0.0018 },
        { key: "env", vector: this._debugVectors.env, color: "#7dd3fc", radius: 0.0016 },
        { key: "total", vector: this._debugVectors.total, color: "#ffffff", radius: 0.0022 },
    ];

    private readonly _cameraMotionState: HeroCameraMotionState = {
        selfVelocity: new Vector3(),
        worldVelocity: new Vector3(),
        totalVelocity: new Vector3(),
    };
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
        y_turn_speed: 0,
        y_speed: 0,
        y_src: "none",
        z_roll_now: 0,
        z_turn_now: 0,
        z_strafe_now: 0,
        z_strafe_raw_x: 0,
        z_strafe_x: 0,
        z_strafe_k: 0,
        x_now: 0,
        x_target: 0,
        x_k: 0,
        x_ground_k: 1,
        grounded: 1,
        landed: 0,
        left_ground: 0,
    };
    private readonly _animationInputDir = new Vector3();
    private readonly _animationState: HeroMotionAnimationState = {
        speedState: "idle",
        grounded: true,
        flying: false,
        canFly: true,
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
    };
    private readonly _cameraMotionWorld = new Vector3();
    private readonly _cameraMotionSelfPrepared = new Vector3();
    private readonly _cameraMotionWorldPrepared = new Vector3();

    private _motionFolder: FolderApi | null = null;
    private _fieldRootFolder: FolderApi | null = null;
    private _interactionFolder: FolderApi | null = null;
    private _bodyFolder: FolderApi | null = null;
    private _nearFieldFolder: FolderApi | null = null;
    private _legacyMoveFolder: FolderApi | null = null;
    private _arcadeFlowFolder: FolderApi | null = null;
    private _speedFolder: FolderApi | null = null;
    private _worldModeFolder: FolderApi | null = null;

    private _fieldCurveControl: CustomBezierControl | null = null;
    private _jumpCurveControl: CustomBezierControl | null = null;
    private _diveCurveControl: CustomBezierControl | null = null;

    private _modelYaw = 0;
    private _modelYawTarget = 0;
    private _modelYawRate = 0;
    private _modelTurnAngle = 0;
    private _modelBank = 0;
    private _modelTurnBank = 0;
    private _modelStrafeBank = 0;
    private _modelStrafeHoldSign = 0;
    private _modelStrafeChangingSide = false;
    private _modelPitch = 0;
    private _modelPitchTarget = 0;
    private _modelPitchGroundFactor = 1;
    private _lastInteractionSurfaceHeight = Number.NaN;
    private _lastTakeoffPressId = 0;
    private _nextAirJumpAt = 0;
    private _jumpCount = 0;
    private _takeoffAnimTime = 0;
    private _airImpulseAnimTime = 0;
    private _airTime = 0;
    private _prevAnimationMoving = false;
    private _prevAnimationHasInput = false;
    private _prevAnimationFlightActive = false;
    private _prevAnimationVerticalFlightActive = false;
    private _animationVerticalFlightActive = false;
    private _isGrounded = true;
    private _diveHeld = false;
    private _diveHeldTime = 0;
    private _verticalVelocity = 0;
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
    private readonly _contactState = createNearFieldResponseState();
    private readonly _arcadeFlowDebug = createArcadeFlowResponseDebugState();

    private _lastJumpLiftV = 0;
    private _lastLiftAccel = 0;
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
    private readonly _surfaceTiltSmooth = 10;
    constructor() {
        const source = options.Read("confHero", this.conf, true);
        this.conf = this._createDefaultConfig();
        this._applyConfig(source);
        this.refresh(false);
    }

    initGUI(rootFolder: FolderApi, worldModeFolder?: FolderApi) {
        this._motionFolder = rootFolder.addFolder({
            title: "Character motion",
            expanded: false,
        });
        const fieldRootFolder = this._fieldRootFolder = rootFolder.addFolder({
            title: "Space field",
            expanded: false,
        });

        const onChange = () => {
            this.refresh(true);
        };
        const addSeparator = (target: FolderApi) => {
            (target as any).addSeparator?.();
        };

        addConfigDescriptionList({
            folder: this._motionFolder,
            expanded: false,
            items: [
                {
                    name: "D",
                    desc: "Header-кнопка debug preview. Показывает surface probe и motion-векторы героя в сцене, состояние сохраняется в confHero.debug.motion.",
                },
            ],
        });
        addConfigDebugToggle({
            folder: this._motionFolder,
            model: this.conf.debug as unknown as Record<string, any>,
            key: "motion",
            title: "D",
            tooltip: "Motion debug vectors",
            onChange,
        });

        const capabilityFolder = this._motionFolder.addFolder({
            title: "Capability",
            expanded: false,
        });
        capabilityFolder.addInput(this.conf, "can_fly", { label: "can_fly" }).on("change", onChange);
        capabilityFolder.addInput(this.conf.surface, "align_h", { label: "align_h", min: 0.001, max: 8, step: 0.001 }).on("change", onChange);
        addConfigDescriptionList({
            folder: capabilityFolder,
            expanded: false,
            items: [
                {
                    name: "can_fly",
                    desc: "Временный capability-флаг птицы: разрешает воздушный повторный подъём и hover. Позже заменим на locomotion mode для разных персонажей.",
                },
                {
                    name: "align_h",
                    desc: "Высота (h), в пределах которой наклон героя плавно смешивается: у земли 100% нормали поверхности, выше h — 0%.",
                },
            ],
        });

        const speedFolder = this._speedFolder = this._motionFolder.addFolder({
            title: "Speed",
            expanded: true,
        });
        speedFolder.addInput(this.conf.field.arcade.move, "cruise_speed", { label: "cruise_speed", min: 0, max: 2, step: 0.001 }).on("change", onChange);
        speedFolder.addInput(this.conf.field.arcade.move, "acc_time", { label: "acc_time", min: 0.001, max: 4, step: 0.001 }).on("change", onChange);
        speedFolder.addInput(this.conf.field.arcade.move, "dec_time", { label: "dec_time", min: 0.001, max: 4, step: 0.001 }).on("change", onChange);
        speedFolder.addInput(this.conf.field.arcade.move, "inertia_t", { label: "inertia_t", min: 0.001, max: 4, step: 0.001 }).on("change", onChange);
        addConfigDescriptionList({
            folder: speedFolder,
            expanded: false,
            model: this._speedInfoRuntime,
            monitors: [
                { key: "target_speed", label: "target", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "input_speed", label: "input", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "inertia_speed", label: "inertia", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "self_speed", label: "self", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "carrier_speed", label: "carrier", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "effective_speed", label: "effective", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "effective_speed", label: "effective graph", view: "graph", min: 0, max: 2 },
                { key: "speed01", label: "speed01", format: (v: number) => Number(v || 0).toFixed(3) },
            ],
            items: [
                {
                    name: "cruise_speed",
                    desc: "Целевая горизонтальная скорость собственного input-движения героя. Поле и MorphMesh только читают итоговую скорость, но не задают этот параметр.",
                },
                {
                    name: "acc_time / dec_time",
                    desc: "Время разгона к target и отпускания к нулю после снятия input. Эти значения сейчас используются основным ARCADE_FLOW движением.",
                },
                {
                    name: "inertia_t",
                    desc: "Время затухания накопленной горизонтальной инерции после реакции поля/контакта.",
                },
                {
                    name: "target/input/self/carrier/effective",
                    desc: "target — желаемая скорость от input; input — сглаженная команда; self — собственная скорость героя; carrier — скорость MorphMesh/WorldField; effective — self + carrier + environment.",
                },
            ],
        });

        const bodyFolder = this._bodyFolder = fieldRootFolder.addFolder({
            title: "Body legacy",
            expanded: false,
        });
        bodyFolder.addInput(this.conf.body, "mass", { label: "mass", min: 0.01, max: 100, step: 0.001 }).on("change", onChange);
        bodyFolder.addInput(this.conf.body, "contact_t", { label: "contact_t", min: 0.001, max: 2, step: 0.001 }).on("change", onChange);
        bodyFolder.addInput(this.conf.body, "inertia_t", { label: "inertia_t", min: 0.001, max: 4, step: 0.001 }).on("change", onChange);
        addConfigDescriptionList({
            folder: bodyFolder,
            expanded: false,
            items: [
                {
                    name: "mass",
                    desc: "Legacy-параметр тела для NEAR_FIELD. В ARCADE_FLOW почти не управляет ощущением веса птицы.",
                },
                {
                    name: "contact_t",
                    desc: "Legacy-время сглаживания контактного ответа NEAR_FIELD.",
                },
                {
                    name: "inertia_t",
                    desc: "Fallback legacy-инерция. В ARCADE_FLOW используется `Motion / Speed / inertia_t`.",
                },
            ],
        });

        this._initWorldModeGUI(worldModeFolder ?? this._motionFolder, onChange);
        
        const fieldFolder = fieldRootFolder.addFolder({
            title: "Field",
            expanded: false,
        });
        fieldFolder.addInput(this.conf.field, "controller", {
            label: "controller",
            options: {
                NEAR_FIELD: "NEAR_FIELD",
                ARCADE_FLOW: "ARCADE_FLOW",
            },
        }).on("change", onChange);
        fieldFolder.addInput(this.conf.field, "gravity", { label: "gravity", min: 0, max: 30, step: 0.001 }).on("change", onChange);
        fieldFolder.addInput(this.conf.field, "field_h", { label: "field_h", min: 0.001, max: 5, step: 0.001 }).on("change", onChange);
        fieldFolder.addInput(this.conf.field, "field_curve_mode", {
            label: "field_mode",
            options: {
                CONSTANT: "CONSTANT",
                CURVE: "CURVE",
            },
        }).on("change", onChange);
        this._fieldCurveControl = addCustomBezierControl({
            folder: fieldFolder,
            model: this.conf.field as unknown as Record<string, any>,
            curveKey: "field_curve",
            presetKey: "field_curve_preset",
            labelPreset: "field_curve",
            labelCurve: "field_curve4",
            onChange,
        });
        addConfigDescriptionList({
            folder: fieldFolder,
            expanded: false,
            model: this._fieldInfoRuntime,
            monitors: [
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
            ],
            items: [
                {
                    name: "controller",
                    desc: "Выбор runtime-ответа поля. ARCADE_FLOW — основной казуальный поток у поверхности, NEAR_FIELD — простая legacy-модель.",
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
                    desc: "CONSTANT делает field_w равным 1 внутри высоты поля и 0 за её краем. В ARCADE_FLOW поле считается от поверхности: t=1-|phi|/field_h. Runtime-слой смотри по ride_phi/ride_d.",
                },
                {
                    name: "field_curve / field_curve4",
                    desc: "График плавности по высоте поля. X — нормированная близость к поверхности внутри field_h, Y — итоговый field_w для реакции поля.",
                },
            ],
        });

        this._nearFieldFolder = fieldRootFolder.addFolder({
            title: "Near field legacy",
            expanded: false,
        });
        this._nearFieldFolder.addInput(this.conf.field, "hold_k", { label: "hold_k", min: 0, max: 1, step: 0.001 }).on("change", onChange);
        this._nearFieldFolder.addInput(this.conf.field, "hold_target_phi", { label: "hold_phi", min: -5, max: 5, step: 0.001 }).on("change", onChange);
        this._nearFieldFolder.addInput(this.conf.field, "block_k", { label: "block_k", min: 0, max: 1, step: 0.001 }).on("change", onChange);
        this._nearFieldFolder.addInput(this.conf.field, "soft_depth", { label: "soft_depth", min: 0, max: 5, step: 0.001 }).on("change", onChange);
        this._nearFieldFolder.addInput(this.conf.field, "stick_k", { label: "stick_k", min: 0, max: 1, step: 0.001 }).on("change", onChange);
        this._nearFieldFolder.addInput(this.conf.field, "drag_k", { label: "drag_k", min: 0, max: 5, step: 0.001 }).on("change", onChange);
        this._nearFieldFolder.addInput(this.conf.field, "friction_k", { label: "friction_k", min: 0, max: 1, step: 0.001 }).on("change", onChange);
        addConfigDescriptionList({
            folder: this._nearFieldFolder,
            expanded: false,
            items: [
                {
                    name: "hold_k / hold_phi",
                    desc: "Legacy-удержание NEAR_FIELD: возврат к signed-distance слою. В ARCADE_FLOW не используется.",
                },
                {
                    name: "block_k / soft_depth",
                    desc: "Legacy-барьер поверхности. В ARCADE_FLOW есть отдельные `boundary_k`, `soft_depth`, `pass_through_k`.",
                },
                {
                    name: "stick_k / drag_k / friction_k",
                    desc: "Legacy-вязкость, прилипание и трение NEAR_FIELD. В ARCADE_FLOW заменены arcade surface-параметрами.",
                },
            ],
        });

        this._arcadeFlowFolder = fieldRootFolder.addFolder({
            title: "Arcade flow",
            expanded: true,
        });
        const arcadeCaptureFolder = this._arcadeFlowFolder.addFolder({
            title: "Arcade capture",
            expanded: true,
        });
        arcadeCaptureFolder.addInput(this.conf.field.arcade.capture, "enter_speed", { label: "enter_speed", min: 0, max: 2, step: 0.001 }).on("change", onChange);
        arcadeCaptureFolder.addInput(this.conf.field.arcade.capture, "full_speed", { label: "full_speed", min: 0, max: 2, step: 0.001 }).on("change", onChange);
        addSeparator(arcadeCaptureFolder);
        arcadeCaptureFolder.addInput(this.conf.field.arcade.capture, "capture_t", { label: "capture_t", min: 0.001, max: 3, step: 0.001 }).on("change", onChange);
        arcadeCaptureFolder.addInput(this.conf.field.arcade.capture, "release_t", { label: "release_t", min: 0.001, max: 3, step: 0.001 }).on("change", onChange);
        addSeparator(arcadeCaptureFolder);
        arcadeCaptureFolder.addInput(this.conf.field.arcade.capture, "support_k", { label: "support_k", min: 0, max: 3, step: 0.001 }).on("change", onChange);
        addConfigDescriptionList({
            folder: arcadeCaptureFolder,
            expanded: true,
            model: this._fieldInfoRuntime,
            monitors: [
                { key: "field_w", label: "field_w", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "field_w", label: "field_w graph", view: "graph", min: 0, max: 1 },
                { key: "speed", label: "rel_speed", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "speed_w", label: "speed_w", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "capture_w", label: "capture_w", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "capture_w", label: "capture_w graph", view: "graph", min: 0, max: 1 },
                { key: "flow_w", label: "flow_w", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "support_acc", label: "support_acc", format: (v: number) => Number(v || 0).toFixed(3) },
            ],
            items: [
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
            ],
        });

        const arcadeLayerFolder = this._arcadeFlowFolder.addFolder({
            title: "Arcade layer",
            expanded: true,
        });
        arcadeLayerFolder.addInput(this.conf.field.arcade.layer, "capture_layer", { label: "capture_layer" }).on("change", onChange);
        addSeparator(arcadeLayerFolder);
        arcadeLayerFolder.addInput(this.conf.field.arcade.layer, "hold_k", { label: "hold_k", min: 0, max: 4, step: 0.001 }).on("change", onChange);
        arcadeLayerFolder.addInput(this.conf.field.arcade.layer, "hold_t", { label: "hold_t", min: 0.01, max: 3, step: 0.001 }).on("change", onChange);
        arcadeLayerFolder.addInput(this.conf.field.arcade.layer, "acc_max", { label: "acc_max", min: 0, max: 30, step: 0.001 }).on("change", onChange);
        addSeparator(arcadeLayerFolder);
        arcadeLayerFolder.addInput(this.conf.field.arcade.layer, "escape_up_k", { label: "escape_up", min: 0, max: 1, step: 0.001 }).on("change", onChange);
        arcadeLayerFolder.addInput(this.conf.field.arcade.layer, "escape_down_k", { label: "escape_down", min: 0, max: 1, step: 0.001 }).on("change", onChange);
        addConfigDescriptionList({
            folder: arcadeLayerFolder,
            expanded: true,
            model: this._fieldInfoRuntime,
            monitors: [
                { key: "target_phi", label: "ride_phi", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "field_d", label: "ride_d", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "field_w", label: "field_w", view: "graph", min: 0, max: 1 },
                { key: "normal_w", label: "normal_w", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "layer_acc", label: "layer_acc", format: (v: number) => Number(v || 0).toFixed(3) },
            ],
            items: [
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
            ],
        });

        const arcadeSurfaceFolder = this._arcadeFlowFolder.addFolder({
            title: "Arcade surface",
            expanded: true,
        });
        arcadeSurfaceFolder.addInput(this.conf.field.arcade.surface, "follow_k", { label: "follow_k", min: 0, max: 1, step: 0.001 }).on("change", onChange);
        arcadeSurfaceFolder.addInput(this.conf.field.arcade.surface, "follow_t", { label: "follow_t", min: 0.01, max: 3, step: 0.001 }).on("change", onChange);
        arcadeSurfaceFolder.addInput(this.conf.field.arcade.surface, "follow_acc_max", { label: "follow_acc_max", min: 0, max: 30, step: 0.001 }).on("change", onChange);
        addSeparator(arcadeSurfaceFolder);
        arcadeSurfaceFolder.addInput(this.conf.field.arcade.surface, "slope_k", { label: "slope_k", min: 0, max: 4, step: 0.001 }).on("change", onChange);
        addSeparator(arcadeSurfaceFolder);
        arcadeSurfaceFolder.addInput(this.conf.field.arcade.surface, "boundary_k", { label: "boundary_k", min: 0, max: 1, step: 0.001 }).on("change", onChange);
        arcadeSurfaceFolder.addInput(this.conf.field.arcade.surface, "soft_depth", { label: "soft_depth", min: 0, max: 5, step: 0.001 }).on("change", onChange);
        arcadeSurfaceFolder.addInput(this.conf.field.arcade.surface, "pass_through_k", { label: "pass_through", min: 0, max: 1, step: 0.001 }).on("change", onChange);
        addSeparator(arcadeSurfaceFolder);
        arcadeSurfaceFolder.addInput(this.conf.field.arcade.surface, "flow_drag_k", { label: "flow_drag", min: 0, max: 5, step: 0.001 }).on("change", onChange);
        arcadeSurfaceFolder.addInput(this.conf.field.arcade.surface, "rest_speed", { label: "rest_speed", min: 0, max: 1, step: 0.001 }).on("change", onChange);
        addConfigDescriptionList({
            folder: arcadeSurfaceFolder,
            expanded: true,
            model: this._fieldInfoRuntime,
            monitors: [
                { key: "surface_v_y", label: "surface_v_y", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "follow_acc", label: "follow_acc", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "follow_acc", label: "follow_acc graph", view: "graph", min: -30, max: 30 },
                { key: "slope_acc", label: "slope_acc", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "boundary_w", label: "boundary_w", format: (v: number) => Number(v || 0).toFixed(3) },
            ],
            items: [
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
            ],
        });

        const moveFolder = this._motionFolder.addFolder({
            title: "Move legacy",
            expanded: false,
        });
        this._legacyMoveFolder = moveFolder;
        moveFolder.addInput(this.conf.move, "move_speed", { label: "move_speed", min: 0, step: 0.001 }).on("change", onChange);
        moveFolder.addInput(this.conf.move, "acc_time", { label: "acc_time", min: 0.001, max: 6, step: 0.001 }).on("change", onChange);
        moveFolder.addInput(this.conf.move, "dec_time", { label: "dec_time", min: 0.001, max: 6, step: 0.001 }).on("change", onChange);
        addConfigDescriptionList({
            folder: moveFolder,
            expanded: false,
            items: [
                {
                    name: "move_speed",
                    desc: "Legacy-максимальная горизонтальная скорость управляющего вектора. В ARCADE_FLOW используется `Motion / Speed / cruise_speed`.",
                },
                {
                    name: "acc_time",
                    desc: "Legacy-время разгона до целевой скорости при нажатых клавишах.",
                },
                {
                    name: "dec_time",
                    desc: "Legacy-время затухания скорости после отпускания клавиш.",
                },
            ],
        });

        const jumpFolder = this._motionFolder.addFolder({
            title: "Jump",
            expanded: false,
        });
        jumpFolder.addInput(this.conf.jump, "jump_1_h", { label: "jump_1_h", min: 0, max: 10, step: 0.001 }).on("change", onChange);
        jumpFolder.addInput(this.conf.jump, "jump_2_h", { label: "jump_2_h", min: 0, max: 10, step: 0.001 }).on("change", onChange);
        jumpFolder.addInput(this.conf.jump, "jump_up_t", { label: "jump_up_t", min: 0.01, max: 2, step: 0.001 }).on("change", onChange);
        jumpFolder.addInput(this.conf.jump, "jump_2_cd", { label: "jump_2_cd", min: 0.01, max: 4, step: 0.001 }).on("change", onChange);
        this._jumpCurveControl = addCustomBezierControl({
            folder: jumpFolder,
            model: this.conf.jump as unknown as Record<string, any>,
            curveKey: "jump_curve",
            presetKey: "jump_curve_preset",
            labelPreset: "jump_curve",
            labelCurve: "jump_curve4",
            onChange,
        });
        addConfigDescriptionList({
            folder: jumpFolder,
            expanded: false,
            items: [
                {
                    name: "jump_1_h",
                    desc: "Подъём первого прыжка в world units. Это именно высота, которую jump-канал пытается набрать за jump_up_t по jump_curve, до смешивания с gravity и другими силами.",
                },
                {
                    name: "jump_2_h",
                    desc: "Подъём повторного прыжка в воздухе в world units.",
                },
                {
                    name: "jump_up_t",
                    desc: "Время, за которое jump-канал набирает свою высоту.",
                },
                {
                    name: "jump_2_cd",
                    desc: "Кулдаун между воздушными повторными прыжками.",
                },
                {
                    name: "jump_curve / jump_curve4",
                    desc: "Кривая профиля подъёма. Пресет сразу записывается в bezier-график.",
                },
            ],
        });

        const fallFolder = this._motionFolder.addFolder({
            title: "Fall",
            expanded: false,
        });
        fallFolder.addInput(this.conf.fall, "hover_k", { label: "hover_k", min: 0, max: 1, step: 0.001 }).on("change", onChange);
        fallFolder.addInput(this.conf.fall, "dive_acc", { label: "dive_acc", min: 0, max: 30, step: 0.001 }).on("change", onChange);
        fallFolder.addInput(this.conf.fall, "dive_t", { label: "dive_t", min: 0.01, max: 4, step: 0.001 }).on("change", onChange);
        this._diveCurveControl = addCustomBezierControl({
            folder: fallFolder,
            model: this.conf.fall as unknown as Record<string, any>,
            curveKey: "dive_curve",
            presetKey: "dive_curve_preset",
            labelPreset: "dive_curve",
            labelCurve: "dive_curve4",
            onChange,
        });
        addConfigDescriptionList({
            folder: fallFolder,
            expanded: false,
            items: [
                {
                    name: "hover_k",
                    desc: "Насколько герой сам удерживает себя в воздухе и компенсирует падение, когда не делает dive.",
                },
                {
                    name: "dive_acc",
                    desc: "Дополнительное ускорение вниз при удержании пике.",
                },
                {
                    name: "dive_t",
                    desc: "Время нарастания силы пике.",
                },
                {
                    name: "dive_curve / dive_curve4",
                    desc: "Кривая набора силы пике по времени удержания.",
                },
            ],
        });
        this._interactionFolder = this._motionFolder.addFolder({
            title: "Interaction",
            expanded: false,
        });
        this._interactionFolder.addInput(this.conf.interaction, "dpos", { label: "offset", step: 0.001 }).on("change", onChange);
        addConfigDescriptionList({
            folder: this._interactionFolder,
            expanded: false,
            items: [
                {
                    name: "D",
                    desc: "Header-кнопка debug preview. Показывает точку взаимодействия героя с травой/средой, состояние сохраняется в confHero.debug.interaction.",
                },
                {
                    name: "offset",
                    desc: "Локальное смещение точки взаимодействия относительно героя.",
                },
            ],
        });
        addConfigDebugToggle({
            folder: this._interactionFolder,
            model: this.conf.debug as unknown as Record<string, any>,
            key: "interaction",
            title: "D",
            tooltip: "Interaction debug point",
            onChange,
        });
        this._syncControllerGuiVisibility();
    }

    private _initWorldModeGUI(folder: FolderApi, onChange: () => void) {
        this._worldModeFolder = folder;
        folder.addInput(this.conf.move, "world_motion", {
            label: "world_mode",
            options: {
                WORLD_SCROLL: "WORLD_SCROLL",
                HERO_MOVE: "HERO_MOVE",
            },
        }).on("change", onChange);
        addConfigDescriptionList({
            folder,
            expanded: false,
            items: [
                {
                    name: "world_mode",
                    desc: "WORLD_SCROLL двигает поверхность/пространство вокруг героя и подходит для MorphMesh speed тестов. HERO_MOVE двигает самого героя внутри мира.",
                },
                {
                    name: "camera buttons",
                    desc: "Кнопки Set Camera/Hero синхронизируют позицию камеры и героя после смены режима или ручного debug-перемещения.",
                },
            ],
        });
    }

    refresh(save = true) {
        this._normalizeConfigInPlace();
        this._fieldCurveControl?.sync();
        this._jumpCurveControl?.sync();
        this._diveCurveControl?.sync();
        this._syncControllerGuiVisibility();
        if (save) {
            this._saveConfig();
        }
    }

    private _syncControllerGuiVisibility() {
        if (this._speedFolder) {
            this._speedFolder.hidden = this.conf.field.controller !== "ARCADE_FLOW";
            this._speedFolder.disabled = this.conf.field.controller !== "ARCADE_FLOW";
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
            this._legacyMoveFolder.hidden = this.conf.field.controller === "ARCADE_FLOW";
            this._legacyMoveFolder.disabled = this.conf.field.controller === "ARCADE_FLOW";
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
        const source = options.Read("confHero", this._createDefaultConfig(), true);
        this._applyConfig(this._createDefaultConfig());
        this._applyConfig(source);
        this.refresh(false);
    }

    isMotionDebugExpanded(_rootExpanded: boolean) {
        return this.conf.debug.motion === true;
    }

    isInteractionDebugExpanded(_rootExpanded: boolean) {
        return this.conf.debug.interaction === true;
    }

    get spawnPosition() {
        return this.conf.spawn.position;
    }

    get modelYaw() {
        return this._modelYaw;
    }

    get modelBank() {
        return this._modelBank;
    }

    get modelPitch() {
        return this._modelPitch;
    }

    get surfaceAlignQuaternion() {
        return this._surfaceAlignQuaternion;
    }

    get surfaceNormal() {
        return this._surfaceNormal;
    }

    get surfaceUp() {
        return this._currentUp;
    }

    getTotalVelocity(out: Vector3 = new Vector3()) {
        return out.copy(this._totalVelocity);
    }

    getCameraMotionState() {
        return this._cameraMotionState;
    }

    getAnimationState() {
        return this._animationState;
    }

    getAnimationRuntime() {
        return this._animationRuntime;
    }

    getMotionDebugVectors() {
        return this._debugVectorList;
    }

    getFieldDebugFocusState() {
        return {
            field: this._surfaceFieldSample,
            contact: this._contactState,
            vectors: this._debugVectorList,
            runtime: this.conf.field.controller === "ARCADE_FLOW" ? {
                field_w: this._fieldInfoRuntime.field_w,
                flow_w: this._fieldInfoRuntime.flow_w,
                normal_w: this._fieldInfoRuntime.normal_w,
                hold_w: this._fieldInfoRuntime.normal_w,
                drag_w: this._fieldInfoRuntime.flow_w * this.conf.field.arcade.surface.flow_drag_k,
            } : undefined,
        };
    }

    prepareFrame({ heroPos, morphMesh, controlFrame, delta, inputDir, hasShift, inputPulse }: HeroMotionPrepareArgs) {
        this._handleJumpInput(inputPulse);
        this._diveHeld = hasShift && inputDir.y < 0;
        this._animationInputDir.copy(inputDir);
        this._takeoffAnimTime = Math.max(0, this._takeoffAnimTime - Math.max(0, delta));
        this._airImpulseAnimTime = Math.max(0, this._airImpulseAnimTime - Math.max(0, delta));

        this._updateMovementVelocity(morphMesh, controlFrame, inputDir, hasShift, delta);

        this._tmpMoveStep.copy(this._appliedMoveVelocity).multiplyScalar(delta);
        if (this._tmpMoveStep.lengthSq() > 0.0000001) {
            if (this.conf.move.world_motion === "WORLD_SCROLL") {
                morphMesh.applyScroll(this._tmpMoveStep);
            } else {
                heroPos.add(this._tmpMoveStep);
            }
        }

        this._updateVerticalMotion(heroPos, delta);
    }

    finishFrame({ heroPos, morphMesh, delta }: HeroMotionFinishArgs): HeroMotionFrameState {
        const fieldSample = sampleSurfaceField(
            morphMesh.worldField,
            heroPos,
            this._getSurfaceFieldProfile(),
            this._surfaceFieldSample,
        );
        const intersection = fieldSample.boundary_point;
        const normal = this._resolveSurfaceNormal(
            morphMesh.worldField.queryPoint1xN(this._buildSurfaceQueryPoints(heroPos)),
            morphMesh,
            heroPos,
        );
        fieldSample.normal.copy(normal);
        this._surfaceFlowVelocity.copy(fieldSample.flow_v);
        this._lastGravityVector.copy(fieldSample.gravity_v);
        const surfaceHeight = intersection.y;
        this._lastInteractionSurfaceHeight = surfaceHeight;

        this._resolveFieldContact(heroPos, fieldSample, delta);

        this._updateSurfaceTilt(normal, surfaceHeight, heroPos.y, delta);
        this._updateModelYaw(delta);
        this._updateModelPitch(delta);
        this._updateDebugVectors();
        this._updateAnimationState(delta);

        return {
            intersection,
            normal,
        };
    }

    getMoveVector(delta: number) {
        return this._effectiveMoveVelocity.clone().multiplyScalar(delta);
    }

    getGrassInteractionState(heroPos: Vector3) {
        const dpos = objV3Get(this.conf.interaction.dpos);
        this._interactionState.forward.set(
            Math.sin(this._modelYaw),
            0,
            Math.cos(this._modelYaw),
        );

        if (this._interactionState.forward.lengthSq() <= 0.000001) {
            this._interactionState.forward.set(0, 0, 1);
        } else {
            this._interactionState.forward.normalize();
        }

        this._interactionState.up.copy(this._currentUp);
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

        this._interactionState.position.copy(heroPos)
            .addScaledVector(this._interactionRight, dpos.x)
            .addScaledVector(this._interactionState.up, dpos.y)
            .addScaledVector(this._interactionState.forward, dpos.z);
        this._interactionState.heightAboveSurface = Number.isFinite(this._lastInteractionSurfaceHeight)
            ? Math.max(0, this._interactionState.position.y - this._lastInteractionSurfaceHeight)
            : 0;

        return this._interactionState;
    }

    private _createDefaultConfig(): HeroMotionConfig {
        return {
            spawn: {
                position: new Vector3(),
            },
            debug: {
                motion: false,
                interaction: false,
            },
            can_fly: true,
            surface: {
                align_h: 0.7,
            },
            field: {
                controller: "NEAR_FIELD",
                gravity: 3.8,
                field_h: 0.4,
                field_curve_mode: "CURVE",
                field_curve: cloneCurve(CURVE_PRESETS.ease_in_out),
                field_curve_preset: "ease_in_out",
                near_h: 0.4,
                hold_k: 0.18,
                hold_target_phi: 0,
                block_k: 1,
                soft_depth: 0,
                stick_k: 0.18,
                drag_k: 0.08,
                friction_k: 0.18,
                arcade: {
                    move: {
                        cruise_speed: 0.34,
                        acc_time: 0.28,
                        dec_time: 0.42,
                        inertia_t: 0.72,
                    },
                    capture: {
                        enter_speed: 0.12,
                        full_speed: 0.32,
                        capture_t: 0.16,
                        release_t: 0.38,
                        support_k: 0.92,
                    },
                    layer: {
                        capture_layer: true,
                        target_phi: 0,
                        hold_k: 0.42,
                        hold_t: 0.24,
                        acc_max: 3.2,
                        escape_up_k: 0.72,
                        escape_down_k: 0.45,
                    },
                    surface: {
                        follow_k: 0.7,
                        follow_t: 0.16,
                        follow_acc_max: 4.8,
                        slope_k: 0.26,
                        boundary_k: 1,
                        soft_depth: 0,
                        pass_through_k: 0,
                        flow_drag_k: 0.05,
                        rest_speed: 0.035,
                    },
                },
            },
            move: {
                world_motion: "WORLD_SCROLL",
                move_speed: 0.3,
                acc_time: 0.35,
                dec_time: 0.55,
            },
            animation: {
                idle_speed: 0.18,
                land_height: 0.12,
                auto_landing: {
                    predict_t: { min: 0, max: 2.4 },
                },
                y_angle_range: { min: 0.08, max: 1.2 },
                y_speed_range: { min: 2.63, max: 5.54 },
                y_curve: cloneCurve(CURVE_PRESETS.ease_in_out),
                y_curve_preset: "ease_in_out",
                z_turn_angle_range: { min: 0.05, max: 1.2 },
                z_turn_roll: 1.2,
                z_turn_t: 0.084,
                z_turn_curve: cloneCurve(CURVE_PRESETS.jump_arc),
                z_turn_curve_preset: "jump_arc",
                horizontal_pose: {
                    enabled: true,
                    z_strafe: true,
                    z_strafe_hold_min: 0.05,
                    z_strafe_release_t: 0.35,
                },
                vertical_pose: {
                    enabled: true,
                    x_up: -0.95,
                    x_down: 0.76,
                    x_speed_range: { min: 0.08, max: 0.905 },
                    x_in: 0.031,
                    x_out: 0.3,
                    x_ground_h: 0.42,
                    x_curve: cloneCurve(CURVE_PRESETS.linear),
                    x_curve_preset: "linear",
                },
            },
            jump: {
                jump_1_h: 0.9,
                jump_2_h: 0.78,
                jump_up_t: 0.22,
                jump_2_cd: 0.42,
                jump_curve: cloneCurve(CURVE_PRESETS.jump_arc),
                jump_curve_preset: "jump_arc",
            },
            fall: {
                hover_k: 0.55,
                dive_acc: 0.92,
                dive_t: 0.22,
                dive_curve: cloneCurve(CURVE_PRESETS.dive_arc),
                dive_curve_preset: "dive_arc",
            },
            body: {
                mass: 1,
                contact_t: 0.08,
                inertia_t: 0.65,
            },
            interaction: {
                dpos: new Vector3(0, -0.02, 0.16),
            },
        };
    }

    private _applyConfig(source: any) {
        if (!source || typeof source !== "object") return;

        this.conf.spawn.position.copy(objV3Get(source?.spawn?.position ?? this.conf.spawn.position));
        if (source?.can_fly != null) {
            this.conf.can_fly = !!source.can_fly;
        }
        if (source?.debug && typeof source.debug === "object") {
            if (source.debug.motion != null) {
                this.conf.debug.motion = source.debug.motion === true;
            }
            if (source.debug.interaction != null) {
                this.conf.debug.interaction = source.debug.interaction === true;
            }
        }
        if (source?.surface && typeof source.surface === "object") {
            if (source.surface.align_h != null) {
                this.conf.surface.align_h = Number(source.surface.align_h);
            }
        }
        if (source?.align_h != null) {
            this.conf.surface.align_h = Number(source.align_h);
        }

        if (source?.field && typeof source.field === "object") {
            if (source.field.controller != null) {
                this.conf.field.controller = this._normalizeFieldControllerMode(source.field.controller);
            }
            if (source.field.gravity != null) {
                this.conf.field.gravity = Number(source.field.gravity);
            }
            if (source.field.field_h != null) {
                this.conf.field.field_h = Number(source.field.field_h);
                this.conf.field.near_h = Number(source.field.field_h);
            }
            if (source.field.field_curve_mode != null) {
                this.conf.field.field_curve_mode = this._normalizeFieldCurveMode(source.field.field_curve_mode);
            }
            if (source.field.field_mode != null) {
                this.conf.field.field_curve_mode = this._normalizeFieldCurveMode(source.field.field_mode);
            }
            if (source.field.field_curve != null) {
                this._applyFieldCurveSource(source.field.field_curve);
            }
            if (source.field.field_curve_preset != null) {
                this.conf.field.field_curve_preset = this._normalizePreset(source.field.field_curve_preset);
                if (this.conf.field.field_curve_preset !== "custom") {
                    this.conf.field.field_curve = cloneCurve(CURVE_PRESETS[this.conf.field.field_curve_preset]);
                }
            }
            if (source.field.near_h != null) {
                this.conf.field.near_h = Number(source.field.near_h);
                if (source.field.field_h == null) {
                    this.conf.field.field_h = Number(source.field.near_h);
                }
            }
            if (source.field.boundary_h != null) {
                this.conf.field.near_h = Number(source.field.boundary_h);
                if (source.field.field_h == null) {
                    this.conf.field.field_h = Number(source.field.boundary_h);
                }
            }
            if (source.field.hold_k != null) {
                this.conf.field.hold_k = Number(source.field.hold_k);
            }
            if (source.field.hold_target_phi != null) {
                this.conf.field.hold_target_phi = Number(source.field.hold_target_phi);
            }
            if (source.field.block_k != null) {
                this.conf.field.block_k = Number(source.field.block_k);
            }
            if (source.field.soft_depth != null) {
                this.conf.field.soft_depth = Number(source.field.soft_depth);
            }
            if (source.field.stick_k != null) {
                this.conf.field.stick_k = Number(source.field.stick_k);
            }
            if (source.field.drag_k != null) {
                this.conf.field.drag_k = Number(source.field.drag_k);
            }
            if (source.field.friction_k != null) {
                this.conf.field.friction_k = Number(source.field.friction_k);
            }
            if (source.field.arcade && typeof source.field.arcade === "object") {
                this._applyArcadeFlowConfig(source.field.arcade);
            }
        }

        if (source?.move && typeof source.move === "object") {
            if (source.move.world_motion != null) {
                this.conf.move.world_motion = source.move.world_motion === "HERO_MOVE" ? "HERO_MOVE" : "WORLD_SCROLL";
            }
            if (source.move.world_mode != null) {
                this.conf.move.world_motion = source.move.world_mode === "HERO_MOVE" ? "HERO_MOVE" : "WORLD_SCROLL";
            }
            if (source.move.move_speed != null) {
                this.conf.move.move_speed = Number(source.move.move_speed);
            }
            if (source.move.acc_time != null) {
                this.conf.move.acc_time = Number(source.move.acc_time);
            }
            if (source.move.acc_t != null) {
                this.conf.move.acc_time = Number(source.move.acc_t);
            }
            if (source.move.dec_time != null) {
                this.conf.move.dec_time = Number(source.move.dec_time);
            }
            if (source.move.dec_t != null) {
                this.conf.move.dec_time = Number(source.move.dec_t);
            }
        }

        if (source?.animation && typeof source.animation === "object") {
            if (source.animation.idle_speed != null) {
                this.conf.animation.idle_speed = Number(source.animation.idle_speed);
            }
            if (source.animation.land_height != null) {
                this.conf.animation.land_height = Number(source.animation.land_height);
            }
            if (source.animation.auto_landing && typeof source.animation.auto_landing === "object") {
                const autoLanding = source.animation.auto_landing;
                if (autoLanding.predict_t != null) {
                    this._applyRangeSource(this.conf.animation.auto_landing.predict_t, autoLanding.predict_t);
                }
            }
            if (source.animation.y_angle_range != null) {
                this._applyRangeSource(this.conf.animation.y_angle_range, source.animation.y_angle_range);
            }
            if (source.animation.y_speed_range != null) {
                this._applyRangeSource(this.conf.animation.y_speed_range, source.animation.y_speed_range);
            }
            if (source.animation.y_curve != null) {
                this.conf.animation.y_curve = curveFromUnknown(source.animation.y_curve, this.conf.animation.y_curve);
            }
            if (source.animation.y_curve_preset != null) {
                this.conf.animation.y_curve_preset = this._normalizePreset(source.animation.y_curve_preset);
                if (this.conf.animation.y_curve_preset !== "custom") {
                    this.conf.animation.y_curve = cloneCurve(CURVE_PRESETS[this.conf.animation.y_curve_preset]);
                }
            }
            if (source.animation.z_turn_angle_range != null) {
                this._applyRangeSource(this.conf.animation.z_turn_angle_range, source.animation.z_turn_angle_range);
            }
            if (source.animation.z_turn_roll != null) {
                this.conf.animation.z_turn_roll = Number(source.animation.z_turn_roll);
            }
            if (source.animation.z_turn_t != null) {
                this.conf.animation.z_turn_t = Number(source.animation.z_turn_t);
            }
            if (source.animation.z_turn_curve != null) {
                this.conf.animation.z_turn_curve = curveFromUnknown(source.animation.z_turn_curve, this.conf.animation.z_turn_curve);
            }
            if (source.animation.z_turn_curve_preset != null) {
                this.conf.animation.z_turn_curve_preset = this._normalizePreset(source.animation.z_turn_curve_preset);
                if (this.conf.animation.z_turn_curve_preset !== "custom") {
                    this.conf.animation.z_turn_curve = cloneCurve(CURVE_PRESETS[this.conf.animation.z_turn_curve_preset]);
                }
            }
            if (source.animation.horizontal_pose && typeof source.animation.horizontal_pose === "object") {
                const horizontalPose = source.animation.horizontal_pose;
                if (horizontalPose.enabled != null) {
                    this.conf.animation.horizontal_pose.enabled = horizontalPose.enabled !== false;
                }
                if (horizontalPose.z_strafe != null) {
                    this.conf.animation.horizontal_pose.z_strafe = horizontalPose.z_strafe !== false;
                }
                if (horizontalPose.z_strafe_hold_min != null) {
                    this.conf.animation.horizontal_pose.z_strafe_hold_min = Number(horizontalPose.z_strafe_hold_min);
                }
                if (horizontalPose.z_strafe_release_t != null) {
                    this.conf.animation.horizontal_pose.z_strafe_release_t = Number(horizontalPose.z_strafe_release_t);
                }
            }
            if (source.animation.vertical_pose && typeof source.animation.vertical_pose === "object") {
                const verticalPose = source.animation.vertical_pose;
                if (verticalPose.enabled != null) {
                    this.conf.animation.vertical_pose.enabled = verticalPose.enabled !== false;
                }
                if (verticalPose.x_up != null) {
                    this.conf.animation.vertical_pose.x_up = Number(verticalPose.x_up);
                }
                if (verticalPose.x_down != null) {
                    this.conf.animation.vertical_pose.x_down = Number(verticalPose.x_down);
                }
                if (verticalPose.x_speed_range != null) {
                    this._applyRangeSource(this.conf.animation.vertical_pose.x_speed_range, verticalPose.x_speed_range);
                }
                if (verticalPose.x_in != null) {
                    this.conf.animation.vertical_pose.x_in = Number(verticalPose.x_in);
                }
                if (verticalPose.x_out != null) {
                    this.conf.animation.vertical_pose.x_out = Number(verticalPose.x_out);
                }
                if (verticalPose.x_ground_h != null) {
                    this.conf.animation.vertical_pose.x_ground_h = Number(verticalPose.x_ground_h);
                }
                if (verticalPose.x_curve != null) {
                    this.conf.animation.vertical_pose.x_curve = curveFromUnknown(
                        verticalPose.x_curve,
                        this.conf.animation.vertical_pose.x_curve,
                    );
                }
                if (verticalPose.x_curve_preset != null) {
                    this.conf.animation.vertical_pose.x_curve_preset = this._normalizePreset(verticalPose.x_curve_preset);
                    if (this.conf.animation.vertical_pose.x_curve_preset !== "custom") {
                        this.conf.animation.vertical_pose.x_curve = cloneCurve(CURVE_PRESETS[this.conf.animation.vertical_pose.x_curve_preset]);
                    }
                }
            }
        }

        if (source?.jump && typeof source.jump === "object") {
            if (source.jump.jump_1_h != null) {
                this.conf.jump.jump_1_h = Number(source.jump.jump_1_h);
            }
            if (source.jump.jump_2_h != null) {
                this.conf.jump.jump_2_h = Number(source.jump.jump_2_h);
            }
            if (source.jump.jump_up_t != null) {
                this.conf.jump.jump_up_t = Number(source.jump.jump_up_t);
            }
            if (source.jump.jump_t != null) {
                this.conf.jump.jump_up_t = Number(source.jump.jump_t);
            }
            if (source.jump.jump_2_cd != null) {
                this.conf.jump.jump_2_cd = Number(source.jump.jump_2_cd);
            }
            if (source.jump.jump_cd != null) {
                this.conf.jump.jump_2_cd = Number(source.jump.jump_cd);
            }
            if (source.jump.jump_curve != null) {
                this.conf.jump.jump_curve = curveFromUnknown(source.jump.jump_curve, this.conf.jump.jump_curve);
            }
            if (source.jump.jump_curve_preset != null) {
                this.conf.jump.jump_curve_preset = String(source.jump.jump_curve_preset) as CurvePresetName;
            }
        }

        if (source?.fall && typeof source.fall === "object") {
            if (source.fall.gravity != null) {
                this.conf.field.gravity = Number(source.fall.gravity);
            }
            if (source.fall.hover_k != null) {
                this.conf.fall.hover_k = Number(source.fall.hover_k);
            }
            if (source.fall.air_drag != null) {
                this.conf.fall.hover_k = Number(source.fall.air_drag);
            }
            if (source.fall.dive_acc != null) {
                this.conf.fall.dive_acc = Number(source.fall.dive_acc);
            }
            if (source.fall.dive_t != null) {
                this.conf.fall.dive_t = Number(source.fall.dive_t);
            }
            if (source.fall.dive_curve != null) {
                this.conf.fall.dive_curve = curveFromUnknown(source.fall.dive_curve, this.conf.fall.dive_curve);
            }
            if (source.fall.fall_curve != null) {
                this.conf.fall.dive_curve = curveFromUnknown(source.fall.fall_curve, this.conf.fall.dive_curve);
            }
            if (source.fall.dive_curve_preset != null) {
                this.conf.fall.dive_curve_preset = String(source.fall.dive_curve_preset) as CurvePresetName;
            }
            if (source.fall.fall_curve_preset != null) {
                this.conf.fall.dive_curve_preset = String(source.fall.fall_curve_preset) as CurvePresetName;
            }
        }

        if (source?.body && typeof source.body === "object") {
            if (source.body.mass != null) {
                this.conf.body.mass = Number(source.body.mass);
            }
            if (source.body.contact_t != null) {
                this.conf.body.contact_t = Number(source.body.contact_t);
            }
            if (source.body.inertia_t != null) {
                this.conf.body.inertia_t = Number(source.body.inertia_t);
            }
        }

        if (source?.physics && typeof source.physics === "object") {
            if (source.physics.mass != null) {
                this.conf.body.mass = Number(source.physics.mass);
            }
            if (source.physics.impact_t != null) {
                this.conf.body.contact_t = Number(source.physics.impact_t);
            }
            if (source.physics.contact_t != null) {
                this.conf.body.contact_t = Number(source.physics.contact_t);
            }
            if (source.physics.inertia_t != null) {
                this.conf.body.inertia_t = Number(source.physics.inertia_t);
            }
            if (source.physics.friction != null) {
                this.conf.field.friction_k = Number(source.physics.friction);
            }
        }

        if (source?.interaction && typeof source.interaction === "object") {
            this.conf.interaction.dpos.copy(objV3Get(source.interaction.dpos ?? this.conf.interaction.dpos));
        }
    }

    private _normalizeConfigInPlace() {
        this.conf.spawn.position.copy(objV3Get(this.conf.spawn.position));
        this.conf.debug = this.conf.debug ?? { motion: false, interaction: false };
        this.conf.debug.motion = this.conf.debug.motion === true;
        this.conf.debug.interaction = this.conf.debug.interaction === true;
        this.conf.can_fly = !!this.conf.can_fly;
        this.conf.surface.align_h = Math.max(0.001, this._readNumber(this.conf.surface?.align_h, 0.7));
        this.conf.field.controller = this._normalizeFieldControllerMode(this.conf.field?.controller);
        this.conf.field.gravity = Math.max(0, this._readNumber(this.conf.field?.gravity, 3.8));
        this.conf.field.field_h = Math.max(0.001, this._readNumber(this.conf.field?.field_h ?? this.conf.field?.near_h, 0.4));
        this.conf.field.field_curve_mode = this._normalizeFieldCurveMode(this.conf.field?.field_curve_mode);
        if (typeof (this.conf.field as any)?.field_curve === "string") {
            this._applyFieldCurveSource((this.conf.field as any).field_curve);
        } else {
            this.conf.field.field_curve = curveFromUnknown(this.conf.field?.field_curve, CURVE_PRESETS.ease_in_out);
        }
        this.conf.field.field_curve_preset = this._normalizePreset(this.conf.field?.field_curve_preset);
        if (this.conf.field.field_curve_preset !== "custom") {
            this.conf.field.field_curve = cloneCurve(CURVE_PRESETS[this.conf.field.field_curve_preset]);
        }
        this.conf.field.near_h = this.conf.field.field_h;
        this.conf.field.hold_k = clamp01(this._readNumber(this.conf.field?.hold_k, 0.18));
        this.conf.field.hold_target_phi = this._readNumber(this.conf.field?.hold_target_phi, 0);
        this.conf.field.block_k = clamp01(this._readNumber(this.conf.field?.block_k, 1));
        this.conf.field.soft_depth = Math.max(0, this._readNumber(this.conf.field?.soft_depth, 0));
        this.conf.field.stick_k = clamp01(this._readNumber(this.conf.field?.stick_k, 0.18));
        this.conf.field.drag_k = Math.max(0, this._readNumber(this.conf.field?.drag_k, 0.08));
        this.conf.field.friction_k = clamp01(this._readNumber(this.conf.field?.friction_k, 0.18));
        this._normalizeArcadeFlowConfigInPlace();

        this.conf.move.world_motion = this.conf.move.world_motion === "HERO_MOVE" ? "HERO_MOVE" : "WORLD_SCROLL";
        this.conf.move.move_speed = Math.max(0, this._readNumber(this.conf.move.move_speed, 0.3));
        this.conf.move.acc_time = Math.max(0.001, this._readNumber(this.conf.move.acc_time, 0.35));
        this.conf.move.dec_time = Math.max(0.001, this._readNumber(this.conf.move.dec_time, 0.55));
        this.conf.animation.idle_speed = Math.max(0, this._readNumber(this.conf.animation?.idle_speed, 0.18));
        this.conf.animation.land_height = Math.max(0, this._readNumber(this.conf.animation?.land_height, 0.12));
        this.conf.animation.auto_landing = this.conf.animation.auto_landing ?? {
            predict_t: { min: 0, max: 2.4 },
        };
        this.conf.animation.auto_landing.predict_t = this._normalizeRange(
            this.conf.animation.auto_landing.predict_t,
            0,
            2.4,
            0,
            10,
        );
        this.conf.animation.y_angle_range = this._normalizeRange(this.conf.animation?.y_angle_range, 0.08, 1.2, 0, Math.PI);
        this.conf.animation.y_speed_range = this._normalizeRange(this.conf.animation?.y_speed_range, 2.63, 5.54, 0.01, 30);
        this._normalizeCurveConfig(this.conf.animation as unknown as Record<string, any>, "y_curve", "y_curve_preset", CURVE_PRESETS.ease_in_out);
        this.conf.animation.z_turn_angle_range = this._normalizeRange(this.conf.animation?.z_turn_angle_range, 0.05, 1.2, 0, Math.PI);
        this.conf.animation.z_turn_roll = Math.max(-1.2, Math.min(1.2, this._readNumber(this.conf.animation?.z_turn_roll, 1.2)));
        this.conf.animation.z_turn_t = Math.max(0.001, this._readNumber(this.conf.animation?.z_turn_t, 0.084));
        this._normalizeCurveConfig(this.conf.animation as unknown as Record<string, any>, "z_turn_curve", "z_turn_curve_preset", CURVE_PRESETS.jump_arc);
        this.conf.animation.horizontal_pose = this.conf.animation.horizontal_pose ?? {
            enabled: true,
            z_strafe: true,
            z_strafe_hold_min: 0.05,
            z_strafe_release_t: 0.35,
        };
        this.conf.animation.horizontal_pose.enabled = this.conf.animation.horizontal_pose.enabled !== false;
        this.conf.animation.horizontal_pose.z_strafe = this.conf.animation.horizontal_pose.z_strafe !== false;
        this.conf.animation.horizontal_pose.z_strafe_hold_min = Math.max(0, Math.min(1.2, this._readNumber(this.conf.animation.horizontal_pose.z_strafe_hold_min, 0.05)));
        this.conf.animation.horizontal_pose.z_strafe_release_t = Math.max(0.001, this._readNumber(this.conf.animation.horizontal_pose.z_strafe_release_t, 0.35));
        this.conf.animation.vertical_pose = this.conf.animation.vertical_pose ?? {
            enabled: true,
            x_up: -0.95,
            x_down: 0.76,
            x_speed_range: { min: 0.08, max: 0.905 },
            x_in: 0.031,
            x_out: 0.3,
            x_ground_h: 0.42,
            x_curve: cloneCurve(CURVE_PRESETS.linear),
            x_curve_preset: "linear",
        };
        this.conf.animation.vertical_pose.enabled = this.conf.animation.vertical_pose.enabled !== false;
        this.conf.animation.vertical_pose.x_up = Math.max(-1.2, Math.min(1.2, this._readNumber(this.conf.animation.vertical_pose.x_up, -0.95)));
        this.conf.animation.vertical_pose.x_down = Math.max(-1.2, Math.min(1.2, this._readNumber(this.conf.animation.vertical_pose.x_down, 0.76)));
        this.conf.animation.vertical_pose.x_speed_range = this._normalizeRange(this.conf.animation.vertical_pose.x_speed_range, 0.08, 0.905, 0, 8);
        this.conf.animation.vertical_pose.x_in = Math.max(0.001, this._readNumber(this.conf.animation.vertical_pose.x_in, 0.031));
        this.conf.animation.vertical_pose.x_out = Math.max(0.001, this._readNumber(this.conf.animation.vertical_pose.x_out, 0.3));
        this.conf.animation.vertical_pose.x_ground_h = Math.max(
            this.conf.animation.land_height,
            this._readNumber(this.conf.animation.vertical_pose.x_ground_h, 0.42),
        );
        this._normalizeCurveConfig(this.conf.animation.vertical_pose as unknown as Record<string, any>, "x_curve", "x_curve_preset", CURVE_PRESETS.linear);

        this.conf.jump.jump_1_h = Math.max(0, this._readNumber(this.conf.jump.jump_1_h, 0.9));
        this.conf.jump.jump_2_h = Math.max(0, this._readNumber(this.conf.jump.jump_2_h, 0.78));
        this.conf.jump.jump_up_t = Math.max(0.01, this._readNumber(this.conf.jump.jump_up_t, 0.22));
        this.conf.jump.jump_2_cd = Math.max(0.01, this._readNumber(this.conf.jump.jump_2_cd, 0.42));
        this.conf.jump.jump_curve = curveFromUnknown(this.conf.jump.jump_curve, CURVE_PRESETS.jump_arc);
        this.conf.jump.jump_curve_preset = this._normalizePreset(this.conf.jump.jump_curve_preset);

        this.conf.fall.hover_k = clamp01(this._readNumber(this.conf.fall.hover_k, 0.55));
        this.conf.fall.dive_acc = Math.max(0, this._readNumber(this.conf.fall.dive_acc, 0.92));
        this.conf.fall.dive_t = Math.max(0.01, this._readNumber(this.conf.fall.dive_t, 0.22));
        this.conf.fall.dive_curve = curveFromUnknown(this.conf.fall.dive_curve, CURVE_PRESETS.dive_arc);
        this.conf.fall.dive_curve_preset = this._normalizePreset(this.conf.fall.dive_curve_preset);

        this.conf.body.mass = Math.max(0.01, this._readNumber(this.conf.body?.mass, 1));
        this.conf.body.contact_t = Math.max(0.001, this._readNumber(this.conf.body?.contact_t, 0.08));
        this.conf.body.inertia_t = Math.max(0.001, this._readNumber(this.conf.body?.inertia_t, 0.65));

        this.conf.interaction.dpos.copy(objV3Get(this.conf.interaction.dpos));
    }

    private _readNumber(value: unknown, fallback: number) {
        const n = Number(value);
        return Number.isFinite(n) ? n : fallback;
    }

    private _applyRangeSource(target: HeroMotionRange, source: unknown) {
        if (!source || typeof source !== "object") return;
        const src = source as Partial<HeroMotionRange>;
        if (src.min != null) target.min = Number(src.min);
        if (src.max != null) target.max = Number(src.max);
    }

    private _normalizeRange(
        value: unknown,
        fallbackMin: number,
        fallbackMax: number,
        minLimit = -Infinity,
        maxLimit = Infinity,
    ): HeroMotionRange {
        const src = value && typeof value === "object" ? value as Partial<HeroMotionRange> : {};
        const rawMin = this._readNumber(src.min, fallbackMin);
        const rawMax = this._readNumber(src.max, fallbackMax);
        const a = Math.max(minLimit, Math.min(maxLimit, rawMin));
        const b = Math.max(minLimit, Math.min(maxLimit, rawMax));
        return a <= b ? { min: a, max: b } : { min: b, max: a };
    }

    private _rangeT(value: number, range: HeroMotionRange) {
        const min = this._readNumber(range?.min, 0);
        const max = this._readNumber(range?.max, min + 1);
        const span = Math.max(0.000001, max - min);
        return clamp01((value - min) / span);
    }

    private _normalizeCurveConfig(
        model: Record<string, any>,
        curveKey: string,
        presetKey: string,
        fallback: [number, number, number, number],
    ) {
        model[curveKey] = curveFromUnknown(model[curveKey], fallback);
        model[presetKey] = this._normalizePreset(model[presetKey]);
        if (model[presetKey] !== "custom") {
            const preset = model[presetKey] as keyof typeof CURVE_PRESETS;
            const presetCurve = CURVE_PRESETS[preset];
            if (presetCurve) {
                model[curveKey] = cloneCurve(presetCurve);
            }
        }
    }

    private _normalizeFieldControllerMode(value: unknown): FieldControllerMode {
        if (value === "ARCADE_FLOW") return "ARCADE_FLOW";
        return "NEAR_FIELD";
    }

    private _applyArcadeFlowConfig(source: any) {
        if (!source || typeof source !== "object") return;
        const target = this.conf.field.arcade;
        if (source.move && typeof source.move === "object") {
            if (source.move.cruise_speed != null) target.move.cruise_speed = Number(source.move.cruise_speed);
            if (source.move.acc_time != null) target.move.acc_time = Number(source.move.acc_time);
            if (source.move.acc_t != null) target.move.acc_time = Number(source.move.acc_t);
            if (source.move.dec_time != null) target.move.dec_time = Number(source.move.dec_time);
            if (source.move.dec_t != null) target.move.dec_time = Number(source.move.dec_t);
            if (source.move.inertia_t != null) target.move.inertia_t = Number(source.move.inertia_t);
        }
        if (source.capture && typeof source.capture === "object") {
            if (source.capture.enter_speed != null) target.capture.enter_speed = Number(source.capture.enter_speed);
            if (source.capture.full_speed != null) target.capture.full_speed = Number(source.capture.full_speed);
            if (source.capture.capture_t != null) target.capture.capture_t = Number(source.capture.capture_t);
            if (source.capture.release_t != null) target.capture.release_t = Number(source.capture.release_t);
            if (source.capture.support_k != null) target.capture.support_k = Number(source.capture.support_k);
        }
        if (source.layer && typeof source.layer === "object") {
            if (source.layer.capture_layer != null) target.layer.capture_layer = source.layer.capture_layer === true;
            if (source.layer.target_phi != null) target.layer.target_phi = Number(source.layer.target_phi);
            if (source.layer.hold_k != null) target.layer.hold_k = Number(source.layer.hold_k);
            if (source.layer.hold_t != null) target.layer.hold_t = Number(source.layer.hold_t);
            if (source.layer.acc_max != null) target.layer.acc_max = Number(source.layer.acc_max);
            if (source.layer.escape_up_k != null) target.layer.escape_up_k = Number(source.layer.escape_up_k);
            if (source.layer.escape_down_k != null) target.layer.escape_down_k = Number(source.layer.escape_down_k);
        }
        if (source.surface && typeof source.surface === "object") {
            if (source.surface.follow_k != null) target.surface.follow_k = Number(source.surface.follow_k);
            if (source.surface.follow_t != null) target.surface.follow_t = Number(source.surface.follow_t);
            if (source.surface.follow_acc_max != null) target.surface.follow_acc_max = Number(source.surface.follow_acc_max);
            if (source.surface.slope_k != null) target.surface.slope_k = Number(source.surface.slope_k);
            if (source.surface.boundary_k != null) target.surface.boundary_k = Number(source.surface.boundary_k);
            if (source.surface.soft_depth != null) target.surface.soft_depth = Number(source.surface.soft_depth);
            if (source.surface.pass_through_k != null) target.surface.pass_through_k = Number(source.surface.pass_through_k);
            if (source.surface.flow_drag_k != null) target.surface.flow_drag_k = Number(source.surface.flow_drag_k);
            if (source.surface.rest_speed != null) target.surface.rest_speed = Number(source.surface.rest_speed);
        }
    }

    private _normalizeArcadeFlowConfigInPlace() {
        const arcade = this.conf.field.arcade ?? (this.conf.field.arcade = {
            move: {
                cruise_speed: 0.34,
                acc_time: 0.28,
                dec_time: 0.42,
                inertia_t: 0.72,
            },
            capture: {
                enter_speed: 0.12,
                full_speed: 0.32,
                capture_t: 0.16,
                release_t: 0.38,
                support_k: 0.92,
            },
            layer: {
                capture_layer: true,
                target_phi: 0,
                hold_k: 0.42,
                hold_t: 0.24,
                acc_max: 3.2,
                escape_up_k: 0.72,
                escape_down_k: 0.45,
            },
            surface: {
                follow_k: 0.7,
                follow_t: 0.16,
                follow_acc_max: 4.8,
                slope_k: 0.26,
                boundary_k: 1,
                soft_depth: 0,
                pass_through_k: 0,
                flow_drag_k: 0.05,
                rest_speed: 0.035,
            },
        });
        arcade.move ??= {} as any;
        arcade.move.cruise_speed = Math.max(0, this._readNumber(arcade.move.cruise_speed, 0.34));
        arcade.move.acc_time = Math.max(0.001, this._readNumber(arcade.move.acc_time, 0.28));
        arcade.move.dec_time = Math.max(0.001, this._readNumber(arcade.move.dec_time, 0.42));
        arcade.move.inertia_t = Math.max(0.001, this._readNumber(arcade.move.inertia_t, 0.72));

        arcade.capture ??= {} as any;
        arcade.capture.enter_speed = Math.max(0, this._readNumber(arcade.capture.enter_speed, 0.12));
        arcade.capture.full_speed = Math.max(arcade.capture.enter_speed, this._readNumber(arcade.capture.full_speed, 0.32));
        arcade.capture.capture_t = Math.max(0.001, this._readNumber(arcade.capture.capture_t, 0.16));
        arcade.capture.release_t = Math.max(0.001, this._readNumber(arcade.capture.release_t, 0.38));
        arcade.capture.support_k = Math.max(0, this._readNumber(arcade.capture.support_k, 0.92));

        arcade.layer ??= {} as any;
        arcade.layer.capture_layer = arcade.layer.capture_layer !== false;
        arcade.layer.target_phi = this._readNumber(arcade.layer.target_phi, 0);
        arcade.layer.hold_k = Math.max(0, this._readNumber(arcade.layer.hold_k, 0.42));
        arcade.layer.hold_t = Math.max(0.01, this._readNumber(arcade.layer.hold_t, 0.24));
        arcade.layer.acc_max = Math.max(0, this._readNumber(arcade.layer.acc_max, 3.2));
        arcade.layer.escape_up_k = clamp01(this._readNumber(arcade.layer.escape_up_k, 0.72));
        arcade.layer.escape_down_k = clamp01(this._readNumber(arcade.layer.escape_down_k, 0.45));

        arcade.surface ??= {} as any;
        arcade.surface.follow_k = clamp01(this._readNumber(arcade.surface.follow_k, 0.7));
        arcade.surface.follow_t = Math.max(0.01, this._readNumber(arcade.surface.follow_t, 0.16));
        arcade.surface.follow_acc_max = Math.max(0, this._readNumber(arcade.surface.follow_acc_max, 4.8));
        arcade.surface.slope_k = Math.max(0, this._readNumber(arcade.surface.slope_k, 0.26));
        arcade.surface.boundary_k = clamp01(this._readNumber(arcade.surface.boundary_k, 1));
        arcade.surface.soft_depth = Math.max(0, this._readNumber(arcade.surface.soft_depth, 0));
        arcade.surface.pass_through_k = clamp01(this._readNumber(arcade.surface.pass_through_k, 0));
        arcade.surface.flow_drag_k = Math.max(0, this._readNumber(arcade.surface.flow_drag_k, 0.05));
        arcade.surface.rest_speed = Math.max(0, this._readNumber(arcade.surface.rest_speed, 0.035));
    }

    private _normalizePreset(value: unknown): CurvePresetName {
        const key = String(value || "custom") as CurvePresetName;
        if (key === "custom") return key;
        if (Object.prototype.hasOwnProperty.call(CURVE_PRESETS, key)) {
            return key;
        }
        return "custom";
    }

    private _normalizeFieldCurveMode(value: unknown): FieldCurveMode {
        return value === "CONSTANT" ? "CONSTANT" : "CURVE";
    }

    private _applyFieldCurveSource(value: unknown) {
        const legacyKey = typeof value === "string" ? value.toUpperCase() : "";

        if (legacyKey === "CONSTANT") {
            this.conf.field.field_curve_mode = "CONSTANT";
            this.conf.field.field_curve = cloneCurve(CURVE_PRESETS.linear);
            this.conf.field.field_curve_preset = "linear";
            return;
        }

        if (legacyKey === "LINEAR") {
            this.conf.field.field_curve_mode = "CURVE";
            this.conf.field.field_curve = cloneCurve(CURVE_PRESETS.linear);
            this.conf.field.field_curve_preset = "linear";
            return;
        }

        if (legacyKey === "SMOOTH") {
            this.conf.field.field_curve_mode = "CURVE";
            this.conf.field.field_curve = cloneCurve(CURVE_PRESETS.ease_in_out);
            this.conf.field.field_curve_preset = "ease_in_out";
            return;
        }

        this.conf.field.field_curve_mode = this._normalizeFieldCurveMode(this.conf.field.field_curve_mode);
        this.conf.field.field_curve = curveFromUnknown(value, this.conf.field.field_curve ?? CURVE_PRESETS.ease_in_out);
        this.conf.field.field_curve_preset = "custom";
    }

    private _saveConfig() {
        options.Set("confHero", this.conf);
    }

    private _handleJumpInput(inputPulse: HeroInputPulseState) {
        if (inputPulse.takeoffPressId === this._lastTakeoffPressId) return;
        this._lastTakeoffPressId = inputPulse.takeoffPressId;

        if (!inputPulse.takeoffPressWithShift) return;

        const pressTime = Number(inputPulse.takeoffPressTime) || Date.now();

        if (this._isGrounded) {
            this._pushJumpImpulse(this.conf.jump.jump_1_h);
            this._takeoffAnimTime = Math.max(this._takeoffAnimTime, 0.65);
            this._isGrounded = false;
            this._jumpCount = 1;
            this._nextAirJumpAt = pressTime + this.conf.jump.jump_2_cd * 1000;
            return;
        }

        if (!this.conf.can_fly) return;
        if (pressTime < this._nextAirJumpAt) return;

        this._pushJumpImpulse(this.conf.jump.jump_2_h);
        this._airImpulseAnimTime = Math.max(this._airImpulseAnimTime, 0.55);
        this._jumpCount += 1;
        this._nextAirJumpAt = pressTime + this.conf.jump.jump_2_cd * 1000;
    }

    private _pushJumpImpulse(amplitude: number) {
        this._flightImpulses.push({
            amplitude,
            duration: Math.max(0.01, this.conf.jump.jump_up_t),
            elapsed: 0,
        });
    }

    private _updateVerticalMotion(heroPos: Vector3, delta: number) {
        const result = stepVerticalMotion(
            this.conf,
            this._flightImpulses,
            delta,
            this._isGrounded,
            this._diveHeld,
            this._effectiveMoveVelocity.length(),
            this._verticalVelocity,
            this._diveHeldTime,
            this._verticalStepResult,
        );

        heroPos.y += result.positionDeltaY;
        this._verticalVelocity = result.verticalVelocity;
        this._diveHeldTime = result.diveHeldTime;
        this._lastJumpLiftV = result.jumpLiftVelocity;
        this._lastLiftAccel = result.liftAccel;
        this._lastDiveAccel = result.diveAccel;
        this._lastDragAccel = result.dragAccel;

        if (result.groundedIdle) {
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

    private _resolveFieldContact(heroPos: Vector3, fieldSample: FieldSample, delta: number) {
        const velocity = this._tmpRight.set(this._appliedMoveVelocity.x, this._verticalVelocity, this._appliedMoveVelocity.z);
        if (this.conf.field.controller === "ARCADE_FLOW") {
            this._updateArcadeRideLayer(fieldSample, delta);
            solveArcadeFlowResponse(
                heroPos,
                velocity,
                fieldSample,
                delta,
                this.conf.field.arcade,
                this._contactState,
                this._arcadeFlowDebug,
                this._getArcadeFieldMotionVelocity(velocity),
            );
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

        this._verticalVelocity = velocity.y;
        this._inertiaVelocity.set(
            velocity.x - this._moveVelocity.x,
            0,
            velocity.z - this._moveVelocity.z,
        );
        this._appliedMoveVelocity.set(velocity.x, 0, velocity.z);
        this._effectiveMoveVelocity
            .copy(this._appliedMoveVelocity)
            .add(this._surfaceFlowVelocity)
            .add(this._environmentVelocity);

        this._lastPenetrationAccel.copy(this._contactState.penetration_acc);
        this._lastHoldAccel.copy(this._contactState.hold_acc);
        if (this.conf.field.controller === "ARCADE_FLOW") {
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
        this._fieldInfoRuntime.phi = fieldSample.phi;
        this._fieldInfoRuntime.target_phi = fieldSample.hold_target_phi;
        this._fieldInfoRuntime.field_d = fieldSample.phi - fieldSample.hold_target_phi;
        this._fieldInfoRuntime.field_w = this._contactState.field_w;
        this._fieldInfoRuntime.flow_w = this.conf.field.controller === "ARCADE_FLOW"
            ? this._arcadeFlowDebug.flow_w
            : 0;
        this._fieldInfoRuntime.normal_w = this.conf.field.controller === "ARCADE_FLOW"
            ? this._arcadeFlowDebug.normal_w
            : this._contactState.field_w * this.conf.field.hold_k;
        this._fieldInfoRuntime.boundary_w = this._contactState.boundary_w;
        this._fieldInfoRuntime.hold_acc = this._contactState.hold_acc.length();
        this._fieldInfoRuntime.flow_acc = this.conf.field.controller === "ARCADE_FLOW"
            ? this._arcadeFlowDebug.flow_acc.length()
            : 0;
        this._fieldInfoRuntime.speed = this._arcadeFlowDebug.speed;
        this._fieldInfoRuntime.speed_w = this._arcadeFlowDebug.speed_w;
        this._fieldInfoRuntime.capture_w = this._arcadeFlowDebug.capture_w;
        this._fieldInfoRuntime.support_acc = this._arcadeFlowDebug.support_acc;
        this._fieldInfoRuntime.layer_acc = this._arcadeFlowDebug.layer_acc;
        this._fieldInfoRuntime.follow_acc = this._arcadeFlowDebug.follow_acc;
        this._fieldInfoRuntime.surface_v_y = this.conf.field.controller === "ARCADE_FLOW"
            ? this._arcadeFlowDebug.flow_v.y
            : 0;
        this._fieldInfoRuntime.slope_acc = this._arcadeFlowDebug.slope_acc.length();
        this._syncSpeedInfoRuntime();

        this._isGrounded = this._contactState.grounded;
        if (this._isGrounded) {
            if (this._verticalVelocity < 0.000001) {
                this._verticalVelocity = 0;
            }
            this._jumpCount = 0;
            this._diveHeldTime = 0;
            return;
        }
    }

    private _getControlRight(controlFrame: HeroMotionControlFrame) {
        this._tmpRight.copy(controlFrame.right);
        this._tmpRight.y = 0;
        if (this._tmpRight.lengthSq() <= 0.000001) {
            this._tmpRight.set(1, 0, 0);
        } else {
            this._tmpRight.normalize();
        }
        return this._tmpRight;
    }

    private _getControlForward(controlFrame: HeroMotionControlFrame) {
        this._tmpForward.copy(controlFrame.forward);
        this._tmpForward.y = 0;
        if (this._tmpForward.lengthSq() <= 0.000001) {
            this._tmpForward.set(0, 0, 1);
        } else {
            this._tmpForward.normalize();
        }
        return this._tmpForward;
    }

    private _calcDesiredMoveVelocity(controlFrame: HeroMotionControlFrame, inputDir: Vector3, hasShift: boolean) {
        this._desiredMoveVelocity.set(0, 0, 0);
        if (!hasShift) return this._desiredMoveVelocity;

        const speed = Math.max(0, this.conf.field.controller === "ARCADE_FLOW"
            ? this.conf.field.arcade.move.cruise_speed
            : this.conf.move.move_speed);
        if (inputDir.x !== 0) {
            this._desiredMoveVelocity.addScaledVector(this._getControlRight(controlFrame), inputDir.x * speed);
        }
        if (inputDir.z !== 0) {
            this._desiredMoveVelocity.addScaledVector(this._getControlForward(controlFrame), inputDir.z * speed);
        }

        return this._desiredMoveVelocity;
    }

    private _updateMovementVelocity(
        morphMesh: MorphMesh,
        controlFrame: HeroMotionControlFrame,
        inputDir: Vector3,
        hasShift: boolean,
        delta: number
    ) {
        const desired = this._calcDesiredMoveVelocity(controlFrame, inputDir, hasShift);
        updateHorizontalMotionState(
            this.conf,
            desired,
            this._getSurfaceFlowVelocity(morphMesh),
            this._sampleEnvironmentVelocity(),
            delta,
            {
                moveVelocity: this._moveVelocity,
                inertiaVelocity: this._inertiaVelocity,
                appliedMoveVelocity: this._appliedMoveVelocity,
                effectiveMoveVelocity: this._effectiveMoveVelocity,
            },
        );
        this._syncSpeedInfoRuntime();
        return this._moveVelocity;
    }

    private _syncSpeedInfoRuntime() {
        this._speedInfoRuntime.target_speed = this._desiredMoveVelocity.length();
        this._speedInfoRuntime.input_speed = this._moveVelocity.length();
        this._speedInfoRuntime.inertia_speed = this._inertiaVelocity.length();
        this._speedInfoRuntime.self_speed = this._appliedMoveVelocity.length();
        this._speedInfoRuntime.carrier_speed = this._surfaceFlowVelocity.length();
        this._speedInfoRuntime.effective_speed = this._effectiveMoveVelocity.length();
        this._speedInfoRuntime.speed01 = this._animationRuntime.speed01;
    }

    private _getSurfaceFlowVelocity(morphMesh: MorphMesh) {
        const speed = morphMesh.worldField?.speed ?? morphMesh.config.shaderMat.speed;
        const x = Number(speed?.x) || 0;
        const z = Number(speed?.y) || 0;
        this._surfaceFlowVelocity.set(x, 0, z);
        return this._surfaceFlowVelocity;
    }

    private _sampleEnvironmentVelocity() {
        // Заглушка внешней среды: здесь позже подключится 3D поле ветра/гравитации.
        this._environmentVelocity.set(0, 0, 0);
        return this._environmentVelocity;
    }

    private _updateArcadeRideLayer(fieldSample: FieldSample, delta: number) {
        const layer = this.conf.field.arcade.layer;
        if (this.conf.field.controller !== "ARCADE_FLOW" || !layer.capture_layer) {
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
            && Math.abs(this._verticalVelocity) <= Math.max(0.001, restSpeed)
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

        if (this._arcadeRideActive && inFieldBand && this._hasArcadeRideInput()) {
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
            || this._lastJumpLiftV > 0.0001
            || Math.abs(this._animationInputDir.y) > 0.001;
    }

    private _applyArcadeRidePhiToSample(fieldSample: FieldSample, ridePhi: number) {
        fieldSample.hold_target_phi = ridePhi;
    }

    private _getSurfaceFieldProfile() {
        this._surfaceFieldProfile.gravity_v.set(0, -Math.max(0, this.conf.field.gravity), 0);
        this._surfaceFieldProfile.field_h = this.conf.field.field_h;
        this._surfaceFieldProfile.field_curve_mode = this.conf.field.field_curve_mode;
        this._surfaceFieldProfile.field_curve = this.conf.field.field_curve;
        this._surfaceFieldProfile.near_h = this.conf.field.field_h;
        if (this.conf.field.controller === "ARCADE_FLOW") {
            this._surfaceFieldProfile.hold_k = this.conf.field.arcade.layer.hold_k;
            this._surfaceFieldProfile.hold_target_phi = 0;
            this._surfaceFieldProfile.flow_k = 1;
            this._surfaceFieldProfile.block_k = this.conf.field.arcade.surface.boundary_k;
            this._surfaceFieldProfile.soft_depth = this.conf.field.arcade.surface.soft_depth;
            this._surfaceFieldProfile.stick_k = 0;
            this._surfaceFieldProfile.drag_k = this.conf.field.arcade.surface.flow_drag_k;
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
            this._arcadeMotionVelocity.x += this._surfaceFlowVelocity.x + this._environmentVelocity.x;
            this._arcadeMotionVelocity.z += this._surfaceFlowVelocity.z + this._environmentVelocity.z;
        } else {
            this._arcadeMotionVelocity
                .copy(this._appliedMoveVelocity)
                .add(this._surfaceFlowVelocity)
                .add(this._environmentVelocity);
        }
        this._arcadeMotionVelocity.y = baseVelocity?.y ?? this._verticalVelocity;
        return this._arcadeMotionVelocity;
    }

    private _buildSurfaceQueryPoints(heroPos: Vector3) {
        const d = this._surfaceProbeDistance;
        this._surfaceQueryPoints[0].copy(heroPos);
        this._surfaceQueryPoints[1].copy(heroPos).add(new Vector3(d, 0, 0));
        this._surfaceQueryPoints[2].copy(heroPos).add(new Vector3(-d, 0, 0));
        this._surfaceQueryPoints[3].copy(heroPos).add(new Vector3(0, 0, d));
        this._surfaceQueryPoints[4].copy(heroPos).add(new Vector3(0, 0, -d));
        return this._surfaceQueryPoints;
    }

    private _resolveSurfaceNormal(points: Vector3[] | null, morphMesh: MorphMesh, heroPos: Vector3) {
        if (!points || points.length < 5) {
            this._surfaceNormal.copy(morphMesh.sampleNormal(heroPos));
            return this._surfaceNormal;
        }

        const d = Math.max(0.0001, this._surfaceProbeDistance * 2);
        const dhdx = (points[1].y - points[2].y) / d;
        const dhdz = (points[3].y - points[4].y) / d;

        this._surfaceNormal.set(-dhdx, 1, -dhdz).normalize();
        return this._surfaceNormal;
    }

    private _updateSurfaceTilt(normal: Vector3, surfaceHeight: number, heroY: number, delta: number) {
        if (this._isGrounded) {
            this._surfaceBlendNormal.copy(normal);
        } else {
            const alignH = Math.max(0.001, this._readNumber(this.conf.surface?.align_h, 0.7));
            const t = 1 - Math.min(1, Math.max(0, (heroY - surfaceHeight) / alignH));
            this._surfaceBlendNormal.copy(this._worldUp).lerp(normal, t);
            if (this._surfaceBlendNormal.lengthSq() <= 0.000001) {
                this._surfaceBlendNormal.copy(this._worldUp);
            } else {
                this._surfaceBlendNormal.normalize();
            }
        }

        this._surfaceTiltTarget.setFromUnitVectors(this._worldUp, this._surfaceBlendNormal);
        const lerpK = Math.min(1, delta * this._surfaceTiltSmooth);
        this._surfaceTiltCurrent.slerpQuaternions(
            this._surfaceAlignQuaternion,
            this._surfaceTiltTarget,
            lerpK,
        );
        this._surfaceAlignQuaternion.copy(this._surfaceTiltCurrent);
        this._currentUp.copy(this._worldUp).applyQuaternion(this._surfaceAlignQuaternion).normalize();
    }

    private _updateModelYaw(delta: number) {
        const safeDelta = Math.max(0.0001, delta);
        if (this.conf.animation.horizontal_pose?.enabled === false) {
            const bankBlend = 1 - Math.exp(-safeDelta / this.conf.animation.z_turn_t);
            this._modelYawTarget = this._modelYaw;
            this._modelYawRate = 0;
            this._modelTurnAngle = 0;
            this._modelTurnBank += (0 - this._modelTurnBank) * bankBlend;
            this._modelStrafeBank += (0 - this._modelStrafeBank) * bankBlend;
            this._modelStrafeHoldSign = 0;
            this._modelStrafeChangingSide = false;
            this._modelBank = this._clampModelBank(this._modelTurnBank);
            this._yawCommandVelocity.set(0, 0, 0);
            this._animationRuntime.y_speed = 0;
            this._animationRuntime.y_src = "disabled";
            this._animationRuntime.y_angle = 0;
            this._animationRuntime.y_turn_speed = 0;
            this._animationRuntime.z_roll_now = this._modelBank;
            this._animationRuntime.z_turn_now = this._modelTurnBank;
            this._animationRuntime.z_strafe_now = this._modelStrafeBank;
            this._animationRuntime.z_strafe_raw_x = 0;
            this._animationRuntime.z_strafe_x = 0;
            this._animationRuntime.z_strafe_k = 0;
            return;
        }

        const source = this._resolveModelYawCommand();
        if (source !== "none") {
            this._modelYawTarget = Math.atan2(this._yawCommandVelocity.x, this._yawCommandVelocity.z);
        }

        let deltaYaw = this._modelYawTarget - this._modelYaw;
        while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
        while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;

        const absYaw = Math.abs(deltaYaw);
        const turnT = evalCurve(this.conf.animation.y_curve, this._rangeT(absYaw, this.conf.animation.y_angle_range));
        const turnSpeed = this.conf.animation.y_speed_range.min
            + (this.conf.animation.y_speed_range.max - this.conf.animation.y_speed_range.min) * turnT;
        const maxStep = Math.max(0.0001, turnSpeed) * safeDelta;
        const yawStep = Math.max(-maxStep, Math.min(maxStep, deltaYaw));
        this._modelYaw += yawStep;
        this._modelYawRate = yawStep / safeDelta;
        this._modelTurnAngle = deltaYaw;

        const turnRollT = evalCurve(this.conf.animation.z_turn_curve, this._rangeT(absYaw, this.conf.animation.z_turn_angle_range));
        const bankTarget = source === "none" || absYaw <= 0.0001
            ? 0
            : -Math.sign(deltaYaw) * this.conf.animation.z_turn_roll * turnRollT;
        const bankBlend = 1 - Math.exp(-safeDelta / this.conf.animation.z_turn_t);
        this._modelTurnBank += (bankTarget - this._modelTurnBank) * bankBlend;

        const horizontalPose = this.conf.animation.horizontal_pose;
        const horizontalSpeed = Math.sqrt(
            this._effectiveMoveVelocity.x * this._effectiveMoveVelocity.x
            + this._effectiveMoveVelocity.z * this._effectiveMoveVelocity.z,
        );
        const inputX = Math.max(-1, Math.min(1, this._animationInputDir.x));
        const strafeEnabled = horizontalPose.z_strafe !== false;
        const strafeIntent = strafeEnabled
            && horizontalSpeed > Math.max(0.0001, this._getAnimationIdleSpeed())
            && Math.abs(inputX) > 0.0001
            ? Math.sign(inputX)
            : 0;
        const holdMin = Math.max(0, horizontalPose.z_strafe_hold_min);
        if (!strafeEnabled) {
            this._modelStrafeBank = 0;
            this._modelStrafeHoldSign = 0;
            this._modelStrafeChangingSide = false;
        } else if (strafeIntent === 0) {
            const releaseBlend = 1 - Math.exp(-safeDelta / Math.max(0.001, horizontalPose.z_strafe_release_t));
            this._modelStrafeBank += (0 - this._modelStrafeBank) * releaseBlend;
            if (Math.abs(this._modelStrafeBank) <= 0.0001) {
                this._modelStrafeBank = 0;
            }
            this._modelStrafeHoldSign = 0;
            this._modelStrafeChangingSide = false;
        } else {
            const turnAbs = Math.abs(this._modelTurnBank);
            const turnSign = Math.sign(this._modelTurnBank);
            const holdAbs = Math.abs(this._modelStrafeBank);
            const holdSign = Math.sign(this._modelStrafeBank);
            this._modelStrafeHoldSign = strafeIntent;
            if (turnAbs >= holdMin) {
                if (holdAbs <= 0.0001) {
                    this._modelStrafeBank = this._modelTurnBank;
                    this._modelStrafeChangingSide = false;
                } else if (this._modelStrafeChangingSide || turnSign !== holdSign) {
                    this._modelStrafeChangingSide = true;
                    const turnBlend = 1 - Math.exp(-safeDelta / Math.max(0.001, this.conf.animation.z_turn_t));
                    this._modelStrafeBank += (this._modelTurnBank - this._modelStrafeBank) * turnBlend;
                    if (Math.abs(this._modelStrafeBank - this._modelTurnBank) <= 0.0001) {
                        this._modelStrafeBank = this._modelTurnBank;
                        this._modelStrafeChangingSide = false;
                    }
                } else {
                    if (turnAbs > holdAbs) {
                        this._modelStrafeBank = this._modelTurnBank;
                    }
                }
            }
        }
        this._modelBank = strafeEnabled && Math.abs(this._modelStrafeBank) > 0.000001
            ? this._clampModelBank(this._modelStrafeBank)
            : this._clampModelBank(this._modelTurnBank);

        this._animationRuntime.y_angle = this._modelTurnAngle;
        this._animationRuntime.y_turn_speed = this._modelYawRate;
        this._animationRuntime.z_roll_now = this._modelBank;
        this._animationRuntime.z_turn_now = this._modelTurnBank;
        this._animationRuntime.z_strafe_now = this._modelStrafeBank;
        this._animationRuntime.z_strafe_raw_x = strafeIntent;
        this._animationRuntime.z_strafe_x = this._modelStrafeHoldSign;
        this._animationRuntime.z_strafe_k = Math.abs(this._modelStrafeBank) >= holdMin ? 1 : 0;
    }

    private _clampModelBank(bank: number) {
        return Math.max(-1.2, Math.min(1.2, bank));
    }

    private _updateModelPitch(delta: number) {
        const conf = this.conf.animation.vertical_pose;
        const safeDelta = Math.max(0.0001, delta);
        const verticalSignal = this._verticalVelocity + this._lastJumpLiftV;
        const speedT = this._rangeT(Math.abs(verticalSignal), conf.x_speed_range);
        const v01 = evalCurve(conf.x_curve, speedT);
        let target = 0;
        let groundFactor = 1;

        if (conf.enabled && v01 > 0.0001) {
            target = verticalSignal > 0
                ? conf.x_up * v01
                : conf.x_down * v01;

            if (verticalSignal < 0) {
                const landHeight = this._getAnimationLandHeight();
                const groundH = Math.max(landHeight + 0.0001, conf.x_ground_h);
                groundFactor = this._smooth01((Math.max(0, Number(this._fieldInfoRuntime.phi) || 0) - landHeight) / (groundH - landHeight));
                target *= groundFactor;
            }
        }

        this._modelPitchTarget = target;

        const targetAbs = Math.abs(target);
        const currentAbs = Math.abs(this._modelPitch);
        const signFlip = target !== 0
            && this._modelPitch !== 0
            && Math.sign(target) !== Math.sign(this._modelPitch);
        const entering = targetAbs > currentAbs && !signFlip;
        const responseTime = entering ? conf.x_in : conf.x_out;
        const blend = 1 - Math.exp(-safeDelta / Math.max(0.001, responseTime));
        this._modelPitch += (this._modelPitchTarget - this._modelPitch) * blend;
        if (Math.abs(this._modelPitch) < 0.000001 && Math.abs(this._modelPitchTarget) < 0.000001) {
            this._modelPitch = 0;
        }

        this._modelPitchGroundFactor = groundFactor;
        this._animationRuntime.x_now = this._modelPitch;
        this._animationRuntime.x_target = this._modelPitchTarget;
        this._animationRuntime.x_k = v01;
        this._animationRuntime.x_ground_k = this._modelPitchGroundFactor;
    }

    private _resolveModelYawCommand() {
        const minSpeed = this._getAnimationIdleSpeed();
        this._yawCommandVelocity.copy(this._effectiveMoveVelocity);
        this._yawCommandVelocity.y = 0;
        if (this._yawCommandVelocity.length() > minSpeed) {
            this._animationRuntime.y_speed = this._yawCommandVelocity.length();
            this._animationRuntime.y_src = "velocity";
            return "velocity";
        }

        this._yawCommandVelocity.set(0, 0, 0);
        this._animationRuntime.y_speed = 0;
        this._animationRuntime.y_src = "none";
        return "none";
    }

    private _smooth01(value: number) {
        const t = clamp01(value);
        return t * t * (3 - 2 * t);
    }

    private _smoothstep(edge0: number, edge1: number, value: number) {
        if (edge1 <= edge0) return value >= edge1 ? 1 : 0;
        return this._smooth01((value - edge0) / (edge1 - edge0));
    }

    private _updateDebugVectors() {
        const scale = Math.max(0, Number(options.base?.debugDraw?.vec_scale) || 1) * 0.35;

        this._debugVectors.inputTarget.copy(this._desiredMoveVelocity).multiplyScalar(scale);
        this._debugVectors.flow.copy(this._surfaceFlowVelocity).multiplyScalar(scale);
        this._debugVectors.input.copy(this._moveVelocity).multiplyScalar(scale);
        this._debugVectors.inertia.copy(this._inertiaVelocity).multiplyScalar(scale);
        this._debugVectors.applied.copy(this._appliedMoveVelocity).multiplyScalar(scale);
        this._debugVectors.effective.copy(this._effectiveMoveVelocity).multiplyScalar(scale);

        this._debugVectors.jump.copy(this._worldUp).multiplyScalar(this._lastJumpLiftV * scale);
        this._debugVectors.lift.copy(this._worldUp).multiplyScalar(this._lastLiftAccel * scale);
        this._debugVectors.gravity.copy(this._lastGravityVector).multiplyScalar(scale);
        this._debugVectors.slope.copy(this._lastSlopeAccel).multiplyScalar(scale);
        this._debugVectors.fieldFlow.copy(this._lastFieldFlowAccel).multiplyScalar(scale);
        this._debugVectors.fieldNormal.copy(this._lastFieldNormalAccel).multiplyScalar(scale);
        this._debugVectors.dive.copy(this._worldUp).multiplyScalar(-this._lastDiveAccel * scale);
        this._debugVectors.drag.copy(this._worldUp).multiplyScalar(this._lastDragAccel * scale);
        this._debugVectors.penetration.copy(this._lastPenetrationAccel).multiplyScalar(scale);
        this._debugVectors.hold.copy(this._lastHoldAccel).multiplyScalar(scale);
        this._debugVectors.boundary.copy(this._lastBoundaryAccel).multiplyScalar(scale);
        this._debugVectors.stick.copy(this._lastStickAccel).multiplyScalar(scale);
        this._debugVectors.contactN.copy(this._lastContactNormalAccel).multiplyScalar(scale);
        this._debugVectors.contactT.copy(this._lastContactTangentAccel).multiplyScalar(scale);
        this._debugVectors.env.copy(this._environmentVelocity).multiplyScalar(scale);

        this._totalVelocity.copy(this._effectiveMoveVelocity);
        this._totalVelocity.y = this._verticalVelocity + this._lastJumpLiftV;
        this._updateCameraMotionState();
        this._debugVectors.total.copy(this._totalVelocity).multiplyScalar(scale);
    }

    private _updateAnimationState(delta: number) {
        const maxSpeed = Math.max(0.001, this.conf.field.controller === "ARCADE_FLOW"
            ? this.conf.field.arcade.move.cruise_speed
            : this.conf.move.move_speed);
        const appliedHorizontalSpeed = Math.max(0, this._appliedMoveVelocity.length());
        const horizontalSpeed = Math.max(0, this._effectiveMoveVelocity.length());
        const heightAboveSurface = Math.max(0, Number(this._fieldInfoRuntime.phi) || 0);
        const animationSpeed = horizontalSpeed;
        const idleSpeed = this._getAnimationIdleSpeed();
        const landHeight = this._getAnimationLandHeight();
        const withinLandingHeight = heightAboveSurface <= landHeight;
        const verticalSignal = this._verticalVelocity + this._lastJumpLiftV;
        const hasHorizontalInput = Math.abs(this._animationInputDir.x) > 0.001 || Math.abs(this._animationInputDir.z) > 0.001;
        const moving = animationSpeed > idleSpeed;
        const speed01 = Math.min(1, animationSpeed / maxSpeed);
        const groundTakeoffSignal = this._takeoffAnimTime > 0;
        const airImpulseSignal = this._airImpulseAnimTime > 0;
        const verticalTakeoffSignal = groundTakeoffSignal || airImpulseSignal;

        if (verticalTakeoffSignal) {
            this._animationVerticalFlightActive = true;
        }

        const startedMoving = moving && !this._prevAnimationMoving;
        const stoppedMoving = !moving && this._prevAnimationMoving;
        const verticalStarted = this._animationVerticalFlightActive && !this._prevAnimationVerticalFlightActive;
        const airborneFlightHold = this._prevAnimationFlightActive && !moving && !withinLandingHeight;
        const flightActive = moving || this._animationVerticalFlightActive || airborneFlightHold;
        const timeToIdleSpeed = this._estimateTimeToIdleSpeed(animationSpeed, idleSpeed, hasHorizontalInput);
        const landingEstimate = this._estimateTimeToLanding(
            heightAboveSurface,
            landHeight,
            verticalSignal,
            verticalTakeoffSignal,
            hasHorizontalInput,
            animationSpeed,
        );
        const timeToLanding = landingEstimate.time;
        const predictWindow = this._getAutoLandingPredictRange();
        const timeInsideLandingWindow = Number.isFinite(timeToLanding)
            && timeToLanding >= predictWindow.min
            && timeToLanding <= predictWindow.max;
        const commandLandingBlocked = hasHorizontalInput && moving && !withinLandingHeight;
        const landingBlocked = verticalTakeoffSignal || commandLandingBlocked || landingEstimate.blocked;
        const landingBlockReason = verticalTakeoffSignal
            ? "takeoff"
            : commandLandingBlocked
                ? "input"
                : landingEstimate.reason;
        const landingPredicted = flightActive
            && !withinLandingHeight
            && !landingBlocked
            && timeInsideLandingWindow;
        const canFinishLanding = withinLandingHeight
            && !verticalTakeoffSignal
            && (!hasHorizontalInput || !moving);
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
        this._animationState.canFly = !!this.conf.can_fly;
        this._animationState.takingOff = startedFlight;
        this._animationState.airImpulse = animationFlying && this._airImpulseAnimTime > 0;
        this._animationState.rising = animationFlying && verticalSignal > 0.08;
        this._animationState.diving = animationFlying && (this._diveHeld || verticalSignal < -0.16);
        this._animationState.braking = animationFlying && !hasHorizontalInput && appliedHorizontalSpeed > maxSpeed * 0.22;
        this._animationState.movingForward = this._animationInputDir.z > 0.001;
        this._animationState.movingBackward = this._animationInputDir.z < -0.001;
        this._animationState.strafeLeft = this._animationInputDir.x < -0.001;
        this._animationState.strafeRight = this._animationInputDir.x > 0.001;
        const turnRoleSpeed = Math.max(0.15, this.conf.animation.y_speed_range.min * 0.35);
        this._animationState.turnLeft = animationFlying && this._modelYawRate < -turnRoleSpeed;
        this._animationState.turnRight = animationFlying && this._modelYawRate > turnRoleSpeed;
        this._animationState.landed = stoppedFlight;
        this._animationState.leftGround = startedFlight;
        this._animationState.moving = moving;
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
        this._animationState.landingPredictSource = landingEstimate.source;
        this._animationState.landingBlockReason = landingBlockReason;
        this._animationState.timeToLanding = timeToLanding;
        this._animationState.timeToIdleSpeed = timeToIdleSpeed;
        this._animationRuntime.state = speedState;
        this._animationRuntime.speed = animationSpeed;
        this._animationRuntime.land_height = landHeight;
        this._animationRuntime.landing_predicted = landingPredicted ? 1 : 0;
        this._animationRuntime.landing_blocked = landingBlocked ? 1 : 0;
        this._animationRuntime.landing_source = landingEstimate.source;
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
        return Math.max(0, this._readNumber(this.conf.animation?.land_height, 0.12));
    }

    private _getAutoLandingPredictRange() {
        return this._normalizeRange(this.conf.animation?.auto_landing?.predict_t, 0, 2.4, 0, 10);
    }

    private _estimateTimeToIdleSpeed(speed: number, idleSpeed: number, hasHorizontalInput: boolean) {
        if (speed <= idleSpeed) return 0;
        if (hasHorizontalInput) return Infinity;

        const responseTime = this.conf.field.controller === "ARCADE_FLOW"
            ? this.conf.field.arcade.move.dec_time
            : this.conf.move.dec_time;
        const targetSpeed = Math.max(0.001, idleSpeed);
        return Math.max(0, Math.max(0.001, responseTime) * Math.log(Math.max(targetSpeed, speed) / targetSpeed));
    }

    private _estimateTimeToLanding(
        heightAboveSurface: number,
        landHeight: number,
        verticalSpeed: number,
        verticalTakeoffSignal: boolean,
        hasHorizontalInput: boolean,
        horizontalSpeed: number,
    ): HeroLandingEstimate {
        const distance = Math.max(0, heightAboveSurface - landHeight);
        if (distance <= 0) {
            return { time: 0, blocked: false, source: "contact", reason: "within_land_h" };
        }
        if (verticalTakeoffSignal) {
            return { time: Infinity, blocked: true, source: "takeoff", reason: "takeoff" };
        }

        if (this.conf.field.controller === "ARCADE_FLOW") {
            return this._estimateArcadeFlowTimeToLanding(
                heightAboveSurface,
                landHeight,
                verticalSpeed,
                hasHorizontalInput,
                horizontalSpeed,
            );
        }

        const gravity = Math.max(0.001, this.conf.field.gravity);
        const speed = Number.isFinite(verticalSpeed) ? verticalSpeed : 0;
        return {
            time: Math.max(0, (speed + Math.sqrt(speed * speed + 2 * gravity * distance)) / gravity),
            blocked: false,
            source: "gravity",
            reason: "falling",
        };
    }

    private _estimateArcadeFlowTimeToLanding(
        heightAboveSurface: number,
        landHeight: number,
        verticalSpeed: number,
        hasHorizontalInput: boolean,
        horizontalSpeed: number,
    ): HeroLandingEstimate {
        const window = this._getAutoLandingPredictRange();
        const horizon = Math.max(0, window.max);
        if (horizon <= 0) {
            return { time: Infinity, blocked: false, source: "arcade_flow", reason: "window_zero" };
        }

        const arcade = this.conf.field.arcade;
        const gravity = Math.max(0.001, this.conf.field.gravity);
        const fieldH = Math.max(0.001, this.conf.field.field_h);
        const restSpeed = Math.max(0.001, arcade.surface.rest_speed);
        const targetPhi = Number.isFinite(this._fieldInfoRuntime.target_phi)
            ? this._fieldInfoRuntime.target_phi
            : arcade.layer.target_phi;

        let height = Math.max(0, heightAboveSurface);
        let velocityY = Number.isFinite(verticalSpeed) ? verticalSpeed : 0;
        let captureW = clamp01(this._fieldInfoRuntime.capture_w);
        let speed = Math.max(0, Number.isFinite(horizontalSpeed) ? horizontalSpeed : this._fieldInfoRuntime.speed);
        const heldSpeed = speed;
        const dt = Math.min(1 / 30, Math.max(1 / 120, horizon / 90));
        let time = 0;
        let supportObserved = false;
        let descendingObserved = velocityY < -restSpeed;

        while (time < horizon) {
            if (height <= landHeight) {
                return { time, blocked: false, source: "arcade_flow", reason: "predicted" };
            }

            const fieldW = computeFieldHeightWeight(
                height,
                fieldH,
                this.conf.field.field_curve,
                this.conf.field.field_curve_mode,
            );
            if (!hasHorizontalInput) {
                speed += (0 - speed) * this._expBlend(dt, arcade.move.dec_time);
            } else {
                speed = heldSpeed;
            }
            const speedW = this._smoothstep(
                Math.max(0, arcade.capture.enter_speed),
                Math.max(arcade.capture.enter_speed, arcade.capture.full_speed),
                speed,
            );
            const captureTarget = fieldW * speedW;
            const captureTime = captureTarget >= captureW
                ? arcade.capture.capture_t
                : arcade.capture.release_t;
            captureW += (captureTarget - captureW) * this._expBlend(dt, captureTime);
            captureW = clamp01(captureW);

            const flowW = captureW;
            const normalW = clamp01(flowW * Math.min(1, Math.max(0, arcade.layer.hold_k)));
            let nextVelocityY = velocityY - gravity * dt;

            if (flowW > 0.000001) {
                const followDelta = this._estimateArcadeFollowDelta(nextVelocityY, flowW, dt);
                nextVelocityY += followDelta;

                if (arcade.capture.support_k > 0 && nextVelocityY < 0) {
                    const upwardAcc = gravity * Math.max(0, arcade.capture.support_k) * flowW;
                    nextVelocityY += Math.min(upwardAcc * dt, -nextVelocityY);
                }

                if (normalW > 0.000001 && arcade.layer.capture_layer) {
                    const holdTime = Math.max(0.01, arcade.layer.hold_t);
                    const holdK = Math.max(0.001, arcade.layer.hold_k);
                    const accMax = Math.max(0.001, arcade.layer.acc_max);
                    const rideDistance = height - targetPhi;
                    const desiredNormalSpeed = this._clamp((-rideDistance * holdK) / holdTime, -accMax, accMax);
                    let layerDelta = (desiredNormalSpeed - nextVelocityY) * this._expBlend(dt, holdTime, normalW);
                    layerDelta = this._clamp(layerDelta, -accMax * dt, accMax * dt);
                    if (layerDelta < 0 && nextVelocityY > 0) {
                        layerDelta *= 1 - clamp01(arcade.layer.escape_up_k);
                    } else if (layerDelta > 0 && nextVelocityY < 0) {
                        layerDelta *= 1 - clamp01(arcade.layer.escape_down_k);
                    }
                    nextVelocityY += layerDelta;
                }
            }

            const boundaryK = clamp01(arcade.surface.boundary_k) * (1 - clamp01(arcade.surface.pass_through_k));
            const dynamicSoftDepth = Math.max(0, arcade.surface.soft_depth)
                + clamp01(arcade.surface.pass_through_k) * fieldH;
            if (boundaryK > 0 && height <= dynamicSoftDepth && nextVelocityY < 0) {
                nextVelocityY += -nextVelocityY * boundaryK;
            }

            if (nextVelocityY < -restSpeed) {
                descendingObserved = true;
            }
            if (flowW > 0.12 && Math.abs(nextVelocityY) <= restSpeed && height > landHeight + 0.02) {
                supportObserved = true;
            }

            height += nextVelocityY * dt;
            velocityY = nextVelocityY;
            time += dt;
        }

        if (supportObserved && !descendingObserved) {
            return { time: Infinity, blocked: true, source: "arcade_flow", reason: "flow_support" };
        }
        return { time: Infinity, blocked: false, source: "arcade_flow", reason: "horizon" };
    }

    private _estimateArcadeFollowDelta(velocityY: number, flowW: number, delta: number) {
        const arcade = this.conf.field.arcade;
        if (arcade.surface.follow_k <= 0 || flowW <= 0) return 0;

        const followAcc = this._readNumber(this._fieldInfoRuntime.follow_acc, 0);
        if (Math.abs(followAcc) <= 0.000001) return 0;

        const maxFollowDelta = Math.max(0, arcade.surface.follow_acc_max) * delta;
        let followDelta = this._clamp(followAcc * delta * flowW, -maxFollowDelta, maxFollowDelta);
        if (followDelta < 0 && velocityY > 0) {
            followDelta *= 1 - clamp01(arcade.layer.escape_up_k);
        } else if (followDelta > 0 && velocityY < 0) {
            followDelta *= 1 - clamp01(arcade.layer.escape_down_k);
        }
        return followDelta;
    }

    private _expBlend(delta: number, responseTime: number, weight = 1) {
        return clamp01((1 - Math.exp(-Math.max(0, delta) / Math.max(0.001, responseTime))) * clamp01(weight));
    }

    private _clamp(value: number, min: number, max: number) {
        return Math.min(max, Math.max(min, value));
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
        if (this._flightImpulses.length > 0 || this._lastJumpLiftV > 0.0001) {
            self.y = Math.max(self.y, Math.max(0, this._verticalVelocity + this._lastJumpLiftV));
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
    }

    private _getCameraSelfSignalLimit() {
        const moveLimit = Math.max(0.25, this.conf.move.move_speed);
        const jumpLimit = Math.max(0.25, this.conf.jump.jump_1_h / Math.max(0.05, this.conf.jump.jump_up_t));
        const diveLimit = Math.max(0.25, this.conf.fall.dive_acc * Math.max(0.1, this.conf.fall.dive_t));
        return Math.max(moveLimit, jumpLimit, diveLimit);
    }

    private _getCameraWorldSignalLimit() {
        const base = this._getCameraSelfSignalLimit();
        const gravityLimit = Math.max(0.25, this.conf.field.gravity * 0.35);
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
