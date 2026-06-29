import { Camera, Quaternion, Vector3 } from "three";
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
} from "../../../../base/tweakpane/MotionCurve";
import { addConfigDescriptionList, addCustomBezierControl, CustomBezierControl } from "../../../../base/tweakpane/TweakpaneTools";
import { createNearFieldResponseState, solveNearFieldResponse } from "../../Physics/NearFieldResponse";
import { createFieldSample, FieldCurveMode, FieldProfile, FieldSample } from "../../Physics/FieldSample";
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
    HeroMotionDebugVector,
} from "./HeroMotionTypes";

export type {
    GrassInteractionState,
    HeroCameraMotionState,
    HeroMotionAnimationState,
    HeroMotionConfig,
    HeroMotionDebugVector,
    MotionMode,
} from "./HeroMotionTypes";

type HeroMotionPrepareArgs = {
    heroPos: Vector3;
    morphMesh: MorphMesh;
    camera: Camera;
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
        field_w: 0,
        boundary_w: 0,
        hold_acc: 0,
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
        moving: 0,
        speed01: 0,
        horizontal_speed: 0,
        vertical_speed: 0,
        height: 0,
        yaw_speed: 0,
        yaw_source: "none",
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
    };
    private readonly _cameraMotionWorld = new Vector3();
    private readonly _cameraMotionSelfPrepared = new Vector3();
    private readonly _cameraMotionWorldPrepared = new Vector3();

    private _motionFolder: FolderApi | null = null;
    private _interactionFolder: FolderApi | null = null;

    private _fieldCurveControl: CustomBezierControl | null = null;
    private _jumpCurveControl: CustomBezierControl | null = null;
    private _diveCurveControl: CustomBezierControl | null = null;

    private _modelYaw = 0;
    private _modelYawTarget = 0;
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
    private readonly _surfaceFieldProfile: FieldProfile = {
        gravity_v: new Vector3(0, -1, 0),
        field_h: 0.4,
        field_curve_mode: "CURVE",
        field_curve: cloneCurve(CURVE_PRESETS.linear),
        near_h: 0.4,
        hold_k: 0.18,
        hold_target_phi: 0,
        block_k: 1,
        soft_depth: 0,
        stick_k: 0,
        drag_k: 0,
        friction_k: 0,
    };
    private readonly _surfaceFieldSample = createFieldSample();
    private readonly _contactState = createNearFieldResponseState();

    private _lastJumpLiftV = 0;
    private _lastLiftAccel = 0;
    private readonly _lastGravityVector = new Vector3(0, -1, 0);
    private _lastDiveAccel = 0;
    private _lastDragAccel = 0;
    private readonly _lastPenetrationAccel = new Vector3();
    private readonly _lastHoldAccel = new Vector3();
    private readonly _lastBoundaryAccel = new Vector3();
    private readonly _lastStickAccel = new Vector3();
    private readonly _lastSlopeAccel = new Vector3();
    private readonly _lastContactNormalAccel = new Vector3();
    private readonly _lastContactTangentAccel = new Vector3();
    private readonly _verticalStepResult = createHeroVerticalStepResult();

    private readonly _flightImpulses: HeroFlightImpulse[] = [];
    private readonly _modelTurnSmooth = 8;
    private readonly _surfaceTiltSmooth = 10;
    constructor() {
        const source = options.Read("confHero", this.conf, true);
        this.conf = this._createDefaultConfig();
        this._applyConfig(source);
        this.refresh(false);
    }

    initGUI(rootFolder: FolderApi) {
        this._motionFolder = rootFolder.addFolder({
            title: "Motion",
            expanded: false,
        });

        const onChange = () => {
            this.refresh(true);
        };

        this._motionFolder.addInput(this.conf, "can_fly", { label: "can_fly" }).on("change", onChange);
        this._motionFolder.addInput(this.conf.surface, "align_h", { label: "align_h", min: 0.001, max: 8, step: 0.001 }).on("change", onChange);
        addConfigDescriptionList({
            folder: this._motionFolder,
            expanded: false,
            items: [
                {
                    name: "can_fly",
                    desc: "Если true, герой в воздухе падает мягче и может делать повторный подъём.",
                },
                {
                    name: "align_h",
                    desc: "Высота (h), в пределах которой наклон героя плавно смешивается: у земли 100% нормали поверхности, выше h — 0%.",
                },
            ],
        });

          const bodyFolder = this._motionFolder.addFolder({
            title: "Body",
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
                    desc: "Масса героя. Все силы пересчитываются через a=F/m.",
                },
                {
                    name: "contact_t",
                    desc: "Время сглаживания контактного ответа тела при входе в границу поля.",
                },
                {
                    name: "inertia_t",
                    desc: "Время затухания инерционного горизонтального вектора.",
                },
            ],
        });
        
        const fieldFolder = this._motionFolder.addFolder({
            title: "Field",
            expanded: false,
        });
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
        fieldFolder.addInput(this.conf.field, "hold_k", { label: "hold_k", min: 0, max: 1, step: 0.001 }).on("change", onChange);
        fieldFolder.addInput(this.conf.field, "hold_target_phi", { label: "hold_phi", min: -5, max: 5, step: 0.001 }).on("change", onChange);
        fieldFolder.addInput(this.conf.field, "block_k", { label: "block_k", min: 0, max: 1, step: 0.001 }).on("change", onChange);
        fieldFolder.addInput(this.conf.field, "soft_depth", { label: "soft_depth", min: 0, max: 5, step: 0.001 }).on("change", onChange);
        fieldFolder.addInput(this.conf.field, "stick_k", { label: "stick_k", min: 0, max: 1, step: 0.001 }).on("change", onChange);
        fieldFolder.addInput(this.conf.field, "drag_k", { label: "drag_k", min: 0, max: 5, step: 0.001 }).on("change", onChange);
        fieldFolder.addInput(this.conf.field, "friction_k", { label: "friction_k", min: 0, max: 1, step: 0.001 }).on("change", onChange);
        addConfigDescriptionList({
            folder: fieldFolder,
            expanded: false,
            model: this._fieldInfoRuntime,
            monitors: [
                { key: "phi", label: "phi", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "field_w", label: "field_w", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "field_w", label: "field_w graph", view: "graph", min: 0, max: 1 },
                { key: "boundary_w", label: "boundary_w", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "hold_acc", label: "hold_acc", format: (v: number) => Number(v || 0).toFixed(3) },
            ],
            items: [
                {
                    name: "gravity",
                    desc: "Сила гравитации текущего поля. Для земли сейчас направлена вниз, позже будет приходить из sampler-а пространства.",
                },
                {
                    name: "field_h",
                    desc: "Высота/толщина активного поля вокруг границы. Этот размер управляет тем, на каком расстоянии поле ещё действует.",
                },
                {
                    name: "field_mode",
                    desc: "CONSTANT делает field_w равным 1 внутри высоты поля и 0 за её краем. CURVE включает график field_curve4: вход t=1-|phi-hold_target_phi|/field_h, выход field_w.",
                },
                {
                    name: "field_curve / field_curve4",
                    desc: "График плавности по высоте поля. X — нормированная близость к целевому слою, Y — итоговый field_w для hold/drag реакции.",
                },
                {
                    name: "hold_k",
                    desc: "Коэффициент удержания в слое поля. Работает через field_h и field_curve, отдельно от жёсткости границы.",
                },
                {
                    name: "hold_phi",
                    desc: "Центр слоя удержания в signed-distance. 0 = поверхность, положительное значение = слой выше поверхности по нормали, отрицательное = слой внутри поля.",
                },
                {
                    name: "block_k",
                    desc: "Жесткость барьера поля. 1 = поверхность почти не пропускает внутрь, 0 = барьер выключен.",
                },
                {
                    name: "soft_depth",
                    desc: "Допустимая глубина мягкого входа внутрь границы поля до жесткого выталкивания.",
                },
                {
                    name: "stick_k",
                    desc: "Legacy-гашение скорости отрыва от границы. Основное удержание слоя теперь задаёт hold_k.",
                },
                {
                    name: "drag_k",
                    desc: "Сопротивление среды для накопленной инерции и вертикальной скорости относительно поля.",
                },
                {
                    name: "friction_k",
                    desc: "Контактное трение по касательной поверхности во время соприкосновения.",
                },
            ],
        });

        const moveFolder = this._motionFolder.addFolder({
            title: "Move",
            expanded: false,
        });
        moveFolder.addInput(this.conf.move, "world_motion", {
            label: "world_mode",
            options: {
                HERO_MOVE: "HERO_MOVE",
                WORLD_SCROLL: "WORLD_SCROLL",
            }
        }).on("change", onChange);
        moveFolder.addInput(this.conf.move, "move_speed", { label: "move_speed", min: 0, step: 0.001 }).on("change", onChange);
        moveFolder.addInput(this.conf.move, "acc_time", { label: "acc_time", min: 0.001, max: 6, step: 0.001 }).on("change", onChange);
        moveFolder.addInput(this.conf.move, "dec_time", { label: "dec_time", min: 0.001, max: 6, step: 0.001 }).on("change", onChange);
        addConfigDescriptionList({
            folder: moveFolder,
            expanded: false,
            items: [
                {
                    name: "world_mode",
                    desc: "Checkpoint режима: HERO_MOVE двигает героя, WORLD_SCROLL двигает поверхность как единый базовый поток.",
                },
                {
                    name: "move_speed",
                    desc: "Максимальная горизонтальная скорость управляющего вектора.",
                },
                {
                    name: "acc_time",
                    desc: "Время разгона до целевой скорости при нажатых клавишах.",
                },
                {
                    name: "dec_time",
                    desc: "Время затухания скорости после отпускания клавиш.",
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
        this._interactionFolder = rootFolder.addFolder({
            title: "Interaction",
            expanded: false,
        });
        this._interactionFolder.addInput(this.conf.interaction, "dpos", { label: "offset", step: 0.001 }).on("change", onChange);
    }

    refresh(save = true) {
        this._normalizeConfigInPlace();
        this._fieldCurveControl?.sync();
        this._jumpCurveControl?.sync();
        this._diveCurveControl?.sync();
        if (save) {
            this._saveConfig();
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

    isMotionDebugExpanded(rootExpanded: boolean) {
        return rootExpanded && !!this._motionFolder?.expanded;
    }

    isInteractionDebugExpanded(rootExpanded: boolean) {
        return rootExpanded && !!this._interactionFolder?.expanded;
    }

    get spawnPosition() {
        return this.conf.spawn.position;
    }

    get modelYaw() {
        return this._modelYaw;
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
        };
    }

    prepareFrame({ heroPos, morphMesh, camera, delta, inputDir, hasShift, inputPulse }: HeroMotionPrepareArgs) {
        this._handleJumpInput(inputPulse);
        this._diveHeld = hasShift && inputDir.y < 0;
        this._animationInputDir.copy(inputDir);
        this._takeoffAnimTime = Math.max(0, this._takeoffAnimTime - Math.max(0, delta));
        this._airImpulseAnimTime = Math.max(0, this._airImpulseAnimTime - Math.max(0, delta));

        this._updateMovementVelocity(morphMesh, camera, inputDir, hasShift, delta);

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
        this._updateModelYaw(morphMesh, delta);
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
            can_fly: true,
            surface: {
                align_h: 0.7,
            },
            field: {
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
            },
            move: {
                world_motion: "WORLD_SCROLL",
                move_speed: 0.3,
                acc_time: 0.35,
                dec_time: 0.55,
            },
            animation: {
                idle_speed: 0.18,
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
        if (source?.surface && typeof source.surface === "object") {
            if (source.surface.align_h != null) {
                this.conf.surface.align_h = Number(source.surface.align_h);
            }
        }
        if (source?.align_h != null) {
            this.conf.surface.align_h = Number(source.align_h);
        }

        if (source?.field && typeof source.field === "object") {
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
        this.conf.can_fly = !!this.conf.can_fly;
        this.conf.surface.align_h = Math.max(0.001, this._readNumber(this.conf.surface?.align_h, 0.7));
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

        this.conf.move.world_motion = this.conf.move.world_motion === "HERO_MOVE" ? "HERO_MOVE" : "WORLD_SCROLL";
        this.conf.move.move_speed = Math.max(0, this._readNumber(this.conf.move.move_speed, 0.3));
        this.conf.move.acc_time = Math.max(0.001, this._readNumber(this.conf.move.acc_time, 0.35));
        this.conf.move.dec_time = Math.max(0.001, this._readNumber(this.conf.move.dec_time, 0.55));
        this.conf.animation.idle_speed = Math.max(0, this._readNumber(this.conf.animation?.idle_speed, 0.18));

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

        this._verticalVelocity = velocity.y;
        this._inertiaVelocity.set(
            velocity.x - this._moveVelocity.x,
            0,
            velocity.z - this._moveVelocity.z,
        );

        this._lastPenetrationAccel.copy(this._contactState.penetration_acc);
        this._lastHoldAccel.copy(this._contactState.hold_acc);
        this._lastBoundaryAccel.copy(this._contactState.boundary_acc);
        this._lastStickAccel.copy(this._contactState.stick_acc);
        this._lastSlopeAccel.copy(this._contactState.slope_acc);
        this._lastContactNormalAccel.copy(this._contactState.contact_normal_acc);
        this._lastContactTangentAccel.copy(this._contactState.contact_tangent_acc);
        this._fieldInfoRuntime.phi = fieldSample.phi;
        this._fieldInfoRuntime.field_w = this._contactState.field_w;
        this._fieldInfoRuntime.boundary_w = this._contactState.boundary_w;
        this._fieldInfoRuntime.hold_acc = this._contactState.hold_acc.length();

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

    private _getCameraRight(camera: Camera) {
        this._tmpRight.setFromMatrixColumn(camera.matrix, 0);
        this._tmpRight.y = 0;
        if (this._tmpRight.lengthSq() <= 0.000001) {
            this._tmpRight.set(1, 0, 0);
        } else {
            this._tmpRight.normalize();
        }
        return this._tmpRight;
    }

    private _getCameraForward(camera: Camera) {
        this._tmpForward.crossVectors(camera.up, this._getCameraRight(camera));
        this._tmpForward.y = 0;
        if (this._tmpForward.lengthSq() <= 0.000001) {
            this._tmpForward.set(0, 0, 1);
        } else {
            this._tmpForward.normalize();
        }
        return this._tmpForward;
    }

    private _calcDesiredMoveVelocity(camera: Camera, inputDir: Vector3, hasShift: boolean) {
        this._desiredMoveVelocity.set(0, 0, 0);
        if (!hasShift) return this._desiredMoveVelocity;

        const speed = Math.max(0, this.conf.move.move_speed);
        if (inputDir.x !== 0) {
            this._desiredMoveVelocity.addScaledVector(this._getCameraRight(camera), inputDir.x * speed);
        }
        if (inputDir.z !== 0) {
            this._desiredMoveVelocity.addScaledVector(this._getCameraForward(camera), inputDir.z * speed);
        }

        return this._desiredMoveVelocity;
    }

    private _updateMovementVelocity(
        morphMesh: MorphMesh,
        camera: Camera,
        inputDir: Vector3,
        hasShift: boolean,
        delta: number
    ) {
        const desired = this._calcDesiredMoveVelocity(camera, inputDir, hasShift);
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
        return this._moveVelocity;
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

    private _getSurfaceFieldProfile() {
        this._surfaceFieldProfile.gravity_v.set(0, -Math.max(0, this.conf.field.gravity), 0);
        this._surfaceFieldProfile.field_h = this.conf.field.field_h;
        this._surfaceFieldProfile.field_curve_mode = this.conf.field.field_curve_mode;
        this._surfaceFieldProfile.field_curve = this.conf.field.field_curve;
        this._surfaceFieldProfile.near_h = this.conf.field.field_h;
        this._surfaceFieldProfile.hold_k = this._diveHeld && !this._isGrounded
            ? 0
            : this.conf.field.hold_k;
        this._surfaceFieldProfile.hold_target_phi = this.conf.field.hold_target_phi;
        this._surfaceFieldProfile.block_k = this.conf.field.block_k;
        this._surfaceFieldProfile.soft_depth = this.conf.field.soft_depth;
        this._surfaceFieldProfile.stick_k = this.conf.field.stick_k;
        this._surfaceFieldProfile.drag_k = this.conf.field.drag_k;
        this._surfaceFieldProfile.friction_k = this.conf.field.friction_k;
        return this._surfaceFieldProfile;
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

    private _updateModelYaw(morphMesh: MorphMesh, delta: number) {
        const source = this._resolveModelYawCommand(morphMesh);
        if (source !== "none") {
            this._modelYawTarget = Math.atan2(this._yawCommandVelocity.x, this._yawCommandVelocity.z);
        }

        let deltaYaw = this._modelYawTarget - this._modelYaw;
        while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
        while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;

        const lerpK = Math.min(1, delta * this._modelTurnSmooth);
        this._modelYaw += deltaYaw * lerpK;
    }

    private _resolveModelYawCommand(morphMesh: MorphMesh) {
        const minSpeed = this._getAnimationIdleSpeed();
        this._yawCommandVelocity.copy(this._desiredMoveVelocity);
        this._yawCommandVelocity.y = 0;
        if (this._yawCommandVelocity.length() > minSpeed) {
            this._animationRuntime.yaw_speed = this._yawCommandVelocity.length();
            this._animationRuntime.yaw_source = "input";
            return "input";
        }

        this._yawCommandVelocity
            .copy(this._getSurfaceFlowVelocity(morphMesh))
            .add(this._sampleEnvironmentVelocity());
        this._yawCommandVelocity.y = 0;
        if (this._yawCommandVelocity.length() > minSpeed) {
            this._animationRuntime.yaw_speed = this._yawCommandVelocity.length();
            this._animationRuntime.yaw_source = "flow";
            return "flow";
        }

        this._yawCommandVelocity.set(0, 0, 0);
        this._animationRuntime.yaw_speed = 0;
        this._animationRuntime.yaw_source = "none";
        return "none";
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
        const maxSpeed = Math.max(0.001, this.conf.move.move_speed);
        const appliedHorizontalSpeed = Math.max(0, this._appliedMoveVelocity.length());
        const horizontalSpeed = Math.max(0, this._effectiveMoveVelocity.length());
        const heightAboveSurface = Math.max(0, Number(this._fieldInfoRuntime.phi) || 0);
        const animationSpeed = horizontalSpeed;
        const idleSpeed = this._getAnimationIdleSpeed();
        const verticalSignal = this._verticalVelocity + this._lastJumpLiftV;
        const hasHorizontalInput = Math.abs(this._animationInputDir.x) > 0.001 || Math.abs(this._animationInputDir.z) > 0.001;
        const moving = animationSpeed > idleSpeed;
        const speed01 = Math.min(1, animationSpeed / maxSpeed);
        const verticalTakeoffSignal = this._takeoffAnimTime > 0 || this._airImpulseAnimTime > 0;

        if (verticalTakeoffSignal) {
            this._animationVerticalFlightActive = true;
        }

        const verticalLanded = this._prevAnimationVerticalFlightActive
            && this._animationVerticalFlightActive
            && this._isGrounded
            && !moving
            && !verticalTakeoffSignal;
        if (verticalLanded) {
            this._animationVerticalFlightActive = false;
        }

        const startedMoving = moving && !this._prevAnimationMoving;
        const stoppedMoving = !moving && this._prevAnimationMoving;
        const verticalStarted = this._animationVerticalFlightActive && !this._prevAnimationVerticalFlightActive;
        const airborneFlightHold = this._prevAnimationFlightActive && !moving && !this._isGrounded;
        const flightActive = moving || this._animationVerticalFlightActive || airborneFlightHold;
        const startedFlight = startedMoving || verticalStarted;
        const speedStoppedFlight = stoppedMoving
            && this._prevAnimationFlightActive
            && this._isGrounded
            && !verticalTakeoffSignal;
        const groundedSpeedStop = this._prevAnimationFlightActive
            && !moving
            && this._isGrounded
            && !verticalTakeoffSignal;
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
        this._animationState.turnLeft = this._animationState.strafeLeft;
        this._animationState.turnRight = this._animationState.strafeRight;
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
        this._animationRuntime.state = speedState;
        this._animationRuntime.speed = animationSpeed;
        this._animationRuntime.horizontal_speed = horizontalSpeed;
        this._animationRuntime.vertical_speed = verticalSignal;
        this._animationRuntime.height = heightAboveSurface;
        this._animationRuntime.idle_speed = idleSpeed;
        this._animationRuntime.moving = moving ? 1 : 0;
        this._animationRuntime.speed01 = speed01;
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
