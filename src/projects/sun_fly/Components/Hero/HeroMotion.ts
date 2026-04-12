import { Camera, Quaternion, Vector3 } from "three";
import { FolderApi } from "tweakpane";

import { options } from "../../options";
import { objV3Get } from "../../../../helper/ThreeHelper";
import { clamp01 } from "../../../../helper/Easing";
import { MorphMesh } from "../MorphMesh/MorphMesh";
import { HeroInputPulseState } from "./BaseHero";
import {
    Curve4,
    CurvePresetName,
    CURVE_PRESETS,
    cloneCurve,
    curveFromUnknown,
    evalCurve,
} from "../../../../base/tweakpane/MotionCurve";
import { addConfigDescriptionList, addCustomBezierControl, CustomBezierControl } from "../../../../base/tweakpane/TweakpaneTools";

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
        takeoff_v: number;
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
        friction: number;
        impact_t: number;
        inertia_t: number;
        launch_k: number;
        launch_v_max: number;
    };
    debug: {
        vec_scale: number;
        line_w: number;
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

type HeroFlightImpulse = {
    amplitude: number;
    duration: number;
    elapsed: number;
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
        dive: new Vector3(),
        drag: new Vector3(),
        contactN: new Vector3(),
        contactT: new Vector3(),
        launch: new Vector3(),
        env: new Vector3(),
        total: new Vector3(),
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
        { key: "dive", vector: this._debugVectors.dive, color: "#ff8a2b", radius: 0.0018 },
        { key: "drag", vector: this._debugVectors.drag, color: "#ff79c6", radius: 0.0016 },
        { key: "contact_n", vector: this._debugVectors.contactN, color: "#fff38d", radius: 0.0019 },
        { key: "contact_t", vector: this._debugVectors.contactT, color: "#ffe57a", radius: 0.0018 },
        { key: "launch", vector: this._debugVectors.launch, color: "#fbbf24", radius: 0.0020 },
        { key: "env", vector: this._debugVectors.env, color: "#7dd3fc", radius: 0.0016 },
        { key: "total", vector: this._debugVectors.total, color: "#ffffff", radius: 0.0022 },
    ];
    private readonly _predictionSamples: HeroMotionPredictionSample[] = [];

    private readonly _cameraMotionState: HeroCameraMotionState = {
        intentVelocity: new Vector3(),
        assistVelocity: new Vector3(),
        brakeVelocity: new Vector3(),
        impactVelocity: new Vector3(),
        totalVelocity: new Vector3(),
    };
    private readonly _cameraMotionExternal = new Vector3();
    private readonly _cameraMotionRef = new Vector3();
    private readonly _cameraMotionParallel = new Vector3();

    private _motionFolder: FolderApi | null = null;
    private _interactionFolder: FolderApi | null = null;
    private _debugFolder: FolderApi | null = null;

    private _jumpCurveControl: CustomBezierControl | null = null;
    private _fallCurveControl: CustomBezierControl | null = null;

    private _modelYaw = 0;
    private _modelYawTarget = 0;
    private _lastInteractionSurfaceHeight = Number.NaN;
    private _lastTakeoffPressId = 0;
    private _nextAirJumpAt = 0;
    private _jumpCount = 0;
    private _isGrounded = true;
    private _diveHeld = false;
    private _diveHeldTime = 0;
    private _verticalVelocity = 0;

    private _lastJumpLiftV = 0;
    private _lastLiftAccel = 0;
    private _lastGravityAccel = 0;
    private _lastDiveAccel = 0;
    private _lastDragAccel = 0;
    private readonly _lastContactNormalAccel = new Vector3();
    private readonly _lastContactTangentAccel = new Vector3();
    private readonly _lastLaunchAccel = new Vector3();

    private readonly _flightImpulses: HeroFlightImpulse[] = [];
    private readonly _modelTurnSmooth = 8;
    private readonly _surfaceTiltSmooth = 10;
    private readonly _groundAttachEpsilon = 0.01;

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
        this._motionFolder.addInput(this.conf.surface, "takeoff_v", { label: "takeoff_v", min: 0, max: 20, step: 0.001 }).on("change", onChange);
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
                {
                    name: "takeoff_v",
                    desc: "Порог скорости удара/скольжения для автоматического отрыва от поверхности при контакте.",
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
        fallFolder.addInput(this.conf.fall, "gravity", { label: "gravity", min: 0, max: 30, step: 0.001 }).on("change", onChange);
        fallFolder.addInput(this.conf.fall, "air_drag", { label: "air_drag", min: 0, max: 1, step: 0.001 }).on("change", onChange);
        fallFolder.addInput(this.conf.fall, "dive_acc", { label: "dive_acc", min: 0, max: 30, step: 0.001 }).on("change", onChange);
        fallFolder.addInput(this.conf.fall, "dive_t", { label: "dive_t", min: 0.01, max: 4, step: 0.001 }).on("change", onChange);
        this._fallCurveControl = addCustomBezierControl({
            folder: fallFolder,
            model: this.conf.fall as unknown as Record<string, any>,
            curveKey: "fall_curve",
            presetKey: "fall_curve_preset",
            labelPreset: "fall_curve",
            labelCurve: "fall_curve4",
            onChange,
        });
        addConfigDescriptionList({
            folder: fallFolder,
            expanded: false,
            items: [
                {
                    name: "gravity",
                    desc: "Базовое ускорение вниз.",
                },
                {
                    name: "air_drag",
                    desc: "Воздушное торможение. Для летающих героев уменьшает фактическое падение.",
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
                    name: "fall_curve / fall_curve4",
                    desc: "Кривая набора силы пике по времени удержания.",
                },
            ],
        });

        const physicsFolder = this._motionFolder.addFolder({
            title: "Physics",
            expanded: false,
        });
        physicsFolder.addInput(this.conf.physics, "mass", { label: "mass", min: 0.01, max: 100, step: 0.001 }).on("change", onChange);
        physicsFolder.addInput(this.conf.physics, "restitution", { label: "restitution", min: 0, max: 1, step: 0.001 }).on("change", onChange);
        physicsFolder.addInput(this.conf.physics, "friction", { label: "friction", min: 0, max: 1, step: 0.001 }).on("change", onChange);
        physicsFolder.addInput(this.conf.physics, "impact_t", { label: "impact_t", min: 0.001, max: 2, step: 0.001 }).on("change", onChange);
        physicsFolder.addInput(this.conf.physics, "inertia_t", { label: "inertia_t", min: 0.001, max: 4, step: 0.001 }).on("change", onChange);
        physicsFolder.addInput(this.conf.physics, "launch_k", { label: "launch_k", min: 0, max: 4, step: 0.001 }).on("change", onChange);
        physicsFolder.addInput(this.conf.physics, "launch_v_max", { label: "launch_v_max", min: 0, max: 60, step: 0.001 }).on("change", onChange);
        addConfigDescriptionList({
            folder: physicsFolder,
            expanded: false,
            items: [
                {
                    name: "mass",
                    desc: "Масса героя. Все силы пересчитываются через a=F/m.",
                },
                {
                    name: "restitution",
                    desc: "Коэффициент отскока при ударе о поверхность.",
                },
                {
                    name: "friction",
                    desc: "Потеря скорости по касательной поверхности при контакте.",
                },
                {
                    name: "impact_t",
                    desc: "Время сглаживания контактного импульса.",
                },
                {
                    name: "inertia_t",
                    desc: "Время затухания инерционного горизонтального вектора.",
                },
                {
                    name: "launch_k",
                    desc: "Коэффициент перевода ударной скорости в касательный launch-импульс по склону.",
                },
                {
                    name: "launch_v_max",
                    desc: "Ограничитель максимальной касательной скорости после контактного launch.",
                },
            ],
        });

        this._debugFolder = this._motionFolder.addFolder({
            title: "Debug",
            expanded: false,
        });
        this._debugFolder.addInput(this.conf.debug, "vec_scale", { label: "vec_scale", min: 0, max: 20, step: 0.001 }).on("change", onChange);
        this._debugFolder.addInput(this.conf.debug, "line_w", { label: "line_w", min: 0.1, max: 20, step: 0.01 }).on("change", onChange);
        this._debugFolder.addInput(this.conf.debug, "pred_enable", { label: "pred_en" }).on("change", onChange);
        this._debugFolder.addInput(this.conf.debug, "pred_t", { label: "pred_t", min: 0.1, max: 12, step: 0.01 }).on("change", onChange);
        this._debugFolder.addInput(this.conf.debug, "pred_dt", { label: "pred_dt", min: 0.01, max: 0.5, step: 0.001 }).on("change", onChange);
        this._debugFolder.addInput(this.conf.debug, "pred_stride", { label: "pred_step", min: 1, max: 16, step: 1 }).on("change", onChange);
        this._debugFolder.addInput(this.conf.debug, "pred_force_scale", { label: "pred_force_s", min: 0, max: 20, step: 0.001 }).on("change", onChange);
        addConfigDescriptionList({
            folder: this._debugFolder,
            expanded: false,
            items: [
                {
                    name: "vec_scale",
                    desc: "Единый масштаб всех debug-векторов: скорость, силы, контакт, сумма.",
                },
                {
                    name: "line_w",
                    desc: "Глобальный множитель толщины debug-линий и маркеров, чтобы они были читаемы на любых устройствах.",
                },
                {
                    name: "pred_en",
                    desc: "Включает прогноз движения вперёд при отпущенном управлении.",
                },
                {
                    name: "pred_t",
                    desc: "Горизонт прогноза в секундах.",
                },
                {
                    name: "pred_dt",
                    desc: "Шаг симуляции прогноза.",
                },
                {
                    name: "pred_step",
                    desc: "Частота отрисовки силовых векторов вдоль прогнозной траектории.",
                },
                {
                    name: "pred_force_s",
                    desc: "Масштаб силовых векторов прогноза.",
                },
            ],
        });

        this._interactionFolder = rootFolder.addFolder({
            title: "Interaction",
            expanded: false,
        });
        this._interactionFolder.addInput(this.conf.interaction, "dpos", { label: "offset", step: 0.01 }).on("change", onChange);
    }

    refresh(save = true) {
        this._normalizeConfigInPlace();
        this._jumpCurveControl?.sync();
        this._fallCurveControl?.sync();
        if (save) {
            this._saveConfig();
        }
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

    getMotionDebugVectors() {
        return this._debugVectorList;
    }

    getPredictionSamples() {
        return this._predictionSamples;
    }

    prepareFrame({ heroPos, morphMesh, camera, delta, inputDir, hasShift, inputPulse }: HeroMotionPrepareArgs) {
        this._handleJumpInput(inputPulse);
        this._diveHeld = hasShift && inputDir.y < 0;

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
        const surfacePoints = morphMesh.worldField.queryPoint1xN(this._buildSurfaceQueryPoints(heroPos));
        const intersection = surfacePoints[0];
        const normal = this._resolveSurfaceNormal(surfacePoints, morphMesh, heroPos);
        const surfaceHeight = intersection.y;
        this._lastInteractionSurfaceHeight = surfaceHeight;

        this._resolveGroundContact(heroPos, surfaceHeight, normal, delta);

        this._updateSurfaceTilt(normal, surfaceHeight, heroPos.y, delta);
        this._updateModelYaw(morphMesh, delta);
        this._updateDebugVectors();
        this._updatePrediction(heroPos, morphMesh);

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
                takeoff_v: 0.35,
            },
            move: {
                world_motion: "WORLD_SCROLL",
                move_speed: 0.3,
                acc_time: 0.35,
                dec_time: 0.55,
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
                gravity: 3.8,
                air_drag: 0.55,
                dive_acc: 0.92,
                dive_t: 0.22,
                fall_curve: cloneCurve(CURVE_PRESETS.dive_arc),
                fall_curve_preset: "dive_arc",
            },
            physics: {
                mass: 1,
                restitution: 0.28,
                friction: 0.18,
                impact_t: 0.08,
                inertia_t: 0.65,
                launch_k: 0.9,
                launch_v_max: 2.2,
            },
            debug: {
                vec_scale: 0.4,
                line_w: 1,
                pred_enable: false,
                pred_t: 2.2,
                pred_dt: 0.05,
                pred_stride: 3,
                pred_force_scale: 0.35,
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
            if (source.surface.takeoff_v != null) {
                this.conf.surface.takeoff_v = Number(source.surface.takeoff_v);
            }
        }
        if (source?.align_h != null) {
            this.conf.surface.align_h = Number(source.align_h);
        }
        if (source?.slope_lift != null) {
            // Легаси-алиас: раньше slope_lift задавал подброс от склона.
            // Теперь это порог контактного отрыва по скорости.
            this.conf.surface.takeoff_v = Number(source.slope_lift);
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
                this.conf.fall.gravity = Number(source.fall.gravity);
            }
            if (source.fall.air_drag != null) {
                this.conf.fall.air_drag = Number(source.fall.air_drag);
            }
            if (source.fall.dive_acc != null) {
                this.conf.fall.dive_acc = Number(source.fall.dive_acc);
            }
            if (source.fall.dive_t != null) {
                this.conf.fall.dive_t = Number(source.fall.dive_t);
            }
            if (source.fall.fall_curve != null) {
                this.conf.fall.fall_curve = curveFromUnknown(source.fall.fall_curve, this.conf.fall.fall_curve);
            }
            if (source.fall.fall_curve_preset != null) {
                this.conf.fall.fall_curve_preset = String(source.fall.fall_curve_preset) as CurvePresetName;
            }
        }

        if (source?.physics && typeof source.physics === "object") {
            if (source.physics.mass != null) {
                this.conf.physics.mass = Number(source.physics.mass);
            }
            if (source.physics.restitution != null) {
                this.conf.physics.restitution = Number(source.physics.restitution);
            }
            if (source.physics.friction != null) {
                this.conf.physics.friction = Number(source.physics.friction);
            }
            if (source.physics.impact_t != null) {
                this.conf.physics.impact_t = Number(source.physics.impact_t);
            }
            if (source.physics.inertia_t != null) {
                this.conf.physics.inertia_t = Number(source.physics.inertia_t);
            }
            if (source.physics.launch_k != null) {
                this.conf.physics.launch_k = Number(source.physics.launch_k);
            }
            if (source.physics.launch_v_max != null) {
                this.conf.physics.launch_v_max = Number(source.physics.launch_v_max);
            }
        }

        if (source?.debug && typeof source.debug === "object") {
            if (source.debug.vec_scale != null) {
                this.conf.debug.vec_scale = Number(source.debug.vec_scale);
            }
            if (source.debug.line_w != null) {
                this.conf.debug.line_w = Number(source.debug.line_w);
            }
            if (source.debug.pred_enable != null) {
                this.conf.debug.pred_enable = !!source.debug.pred_enable;
            }
            if (source.debug.pred_t != null) {
                this.conf.debug.pred_t = Number(source.debug.pred_t);
            }
            if (source.debug.pred_dt != null) {
                this.conf.debug.pred_dt = Number(source.debug.pred_dt);
            }
            if (source.debug.pred_stride != null) {
                this.conf.debug.pred_stride = Number(source.debug.pred_stride);
            }
            if (source.debug.pred_force_scale != null) {
                this.conf.debug.pred_force_scale = Number(source.debug.pred_force_scale);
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
        this.conf.surface.takeoff_v = Math.max(0, this._readNumber(this.conf.surface?.takeoff_v, 0.35));

        this.conf.move.world_motion = this.conf.move.world_motion === "HERO_MOVE" ? "HERO_MOVE" : "WORLD_SCROLL";
        this.conf.move.move_speed = Math.max(0, this._readNumber(this.conf.move.move_speed, 0.3));
        this.conf.move.acc_time = Math.max(0.001, this._readNumber(this.conf.move.acc_time, 0.35));
        this.conf.move.dec_time = Math.max(0.001, this._readNumber(this.conf.move.dec_time, 0.55));

        this.conf.jump.jump_1_h = Math.max(0, this._readNumber(this.conf.jump.jump_1_h, 0.9));
        this.conf.jump.jump_2_h = Math.max(0, this._readNumber(this.conf.jump.jump_2_h, 0.78));
        this.conf.jump.jump_up_t = Math.max(0.01, this._readNumber(this.conf.jump.jump_up_t, 0.22));
        this.conf.jump.jump_2_cd = Math.max(0.01, this._readNumber(this.conf.jump.jump_2_cd, 0.42));
        this.conf.jump.jump_curve = curveFromUnknown(this.conf.jump.jump_curve, CURVE_PRESETS.jump_arc);
        this.conf.jump.jump_curve_preset = this._normalizePreset(this.conf.jump.jump_curve_preset);

        this.conf.fall.gravity = Math.max(0, this._readNumber(this.conf.fall.gravity, 3.8));
        this.conf.fall.air_drag = clamp01(this._readNumber(this.conf.fall.air_drag, 0.55));
        this.conf.fall.dive_acc = Math.max(0, this._readNumber(this.conf.fall.dive_acc, 0.92));
        this.conf.fall.dive_t = Math.max(0.01, this._readNumber(this.conf.fall.dive_t, 0.22));
        this.conf.fall.fall_curve = curveFromUnknown(this.conf.fall.fall_curve, CURVE_PRESETS.dive_arc);
        this.conf.fall.fall_curve_preset = this._normalizePreset(this.conf.fall.fall_curve_preset);

        this.conf.physics.mass = Math.max(0.01, this._readNumber(this.conf.physics?.mass, 1));
        this.conf.physics.restitution = clamp01(this._readNumber(this.conf.physics?.restitution, 0.28));
        this.conf.physics.friction = clamp01(this._readNumber(this.conf.physics?.friction, 0.18));
        this.conf.physics.impact_t = Math.max(0.001, this._readNumber(this.conf.physics?.impact_t, 0.08));
        this.conf.physics.inertia_t = Math.max(0.001, this._readNumber(this.conf.physics?.inertia_t, 0.65));
        this.conf.physics.launch_k = Math.max(0, this._readNumber(this.conf.physics?.launch_k, 0.9));
        this.conf.physics.launch_v_max = Math.max(0, this._readNumber(this.conf.physics?.launch_v_max, 2.2));

        this.conf.debug.vec_scale = Math.max(0, this._readNumber(this.conf.debug.vec_scale, 0.4));
        this.conf.debug.line_w = Math.max(0.1, this._readNumber(this.conf.debug.line_w, 1));
        this.conf.debug.pred_enable = this.conf.debug.pred_enable === true;
        this.conf.debug.pred_t = Math.max(0.1, this._readNumber(this.conf.debug.pred_t, 2.2));
        this.conf.debug.pred_dt = Math.max(0.01, this._readNumber(this.conf.debug.pred_dt, 0.05));
        this.conf.debug.pred_stride = Math.max(1, Math.floor(this._readNumber(this.conf.debug.pred_stride, 3)));
        this.conf.debug.pred_force_scale = Math.max(0, this._readNumber(this.conf.debug.pred_force_scale, 0.35));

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
            this._isGrounded = false;
            this._jumpCount = 1;
            this._nextAirJumpAt = pressTime + this.conf.jump.jump_2_cd * 1000;
            return;
        }

        if (!this.conf.can_fly) return;
        if (pressTime < this._nextAirJumpAt) return;

        this._pushJumpImpulse(this.conf.jump.jump_2_h);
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

    private _updateJumpImpulse(delta: number) {
        let deltaY = 0;

        for (let i = this._flightImpulses.length - 1; i >= 0; i--) {
            const impulse = this._flightImpulses[i];
            const prevT = Math.min(1, impulse.elapsed / impulse.duration);
            const prevValue = impulse.amplitude * evalCurve(this.conf.jump.jump_curve, prevT);
            impulse.elapsed = Math.min(impulse.duration, impulse.elapsed + delta);
            const nextT = Math.min(1, impulse.elapsed / impulse.duration);
            const nextValue = impulse.amplitude * evalCurve(this.conf.jump.jump_curve, nextT);
            deltaY += nextValue - prevValue;

            if (impulse.elapsed >= impulse.duration - 0.000001) {
                this._flightImpulses.splice(i, 1);
            }
        }

        return deltaY;
    }

    private _updateVerticalMotion(heroPos: Vector3, delta: number) {
        const safeDelta = Math.max(0.0001, delta);
        const mass = Math.max(0.01, this.conf.physics.mass);
        const impulseDeltaY = this._updateJumpImpulse(delta);
        this._lastJumpLiftV = impulseDeltaY / safeDelta;
        heroPos.y += impulseDeltaY;

        if (this._isGrounded && this._flightImpulses.length === 0 && !this._diveHeld) {
            this._verticalVelocity = 0;
            this._diveHeldTime = 0;
            this._lastJumpLiftV = 0;
            this._lastLiftAccel = 0;
            this._lastDiveAccel = 0;
            this._lastGravityAccel = this.conf.fall.gravity;
            this._lastDragAccel = 0;
            this._lastContactNormalAccel.set(0, 0, 0);
            this._lastContactTangentAccel.set(0, 0, 0);
            this._lastLaunchAccel.set(0, 0, 0);
            return;
        }

        this._diveHeldTime = this._diveHeld ? this._diveHeldTime + delta : 0;

        let diveForce = 0;
        if (this._diveHeld) {
            const diveT = clamp01(this._diveHeldTime / Math.max(0.01, this.conf.fall.dive_t));
            const diveMul = evalCurve(this.conf.fall.fall_curve, diveT);
            diveForce = -this.conf.fall.dive_acc * diveMul * mass;
        }

        let gravityForce = -this.conf.fall.gravity * mass;
        let liftForce = 0;

        if (this.conf.can_fly && !this._diveHeld) {
            // Подъёмная сила компенсирует часть g, а damping удерживает высоту плавно.
            liftForce += this.conf.fall.gravity * mass * this.conf.fall.air_drag;
            const hoverTime = 0.22;
            const dampingAcc = (0 - this._verticalVelocity) / Math.max(0.01, hoverTime);
            liftForce += dampingAcc * mass * this.conf.fall.air_drag;
            gravityForce = -this.conf.fall.gravity * mass;
        }

        const dragK = this.conf.can_fly && !this._diveHeld
            ? this.conf.fall.air_drag * 2.0
            : this.conf.fall.air_drag * 0.6;
        const dragForce = -this._verticalVelocity * dragK * mass;

        const totalForceY = gravityForce + liftForce + diveForce + dragForce;
        const accelY = totalForceY / mass;

        this._verticalVelocity += accelY * delta;
        heroPos.y += this._verticalVelocity * delta;

        this._lastLiftAccel = liftForce / mass;
        this._lastGravityAccel = Math.max(0, -gravityForce / mass);
        this._lastDiveAccel = Math.max(0, -diveForce / mass);
        this._lastDragAccel = dragForce / mass;
    }

    private _resolveGroundContact(heroPos: Vector3, surfaceHeight: number, surfaceNormal: Vector3, delta: number) {
        const gap = heroPos.y - surfaceHeight;
        if (gap <= this._groundAttachEpsilon) {
            heroPos.y = surfaceHeight;
            this._applyContactImpulse(surfaceNormal, delta);

            if (this._verticalVelocity < 0.000001) {
                this._verticalVelocity = 0;
            }
            this._isGrounded = true;
            this._jumpCount = 0;
            this._diveHeldTime = 0;
            return;
        }

        this._lastContactNormalAccel.set(0, 0, 0);
        this._lastContactTangentAccel.set(0, 0, 0);
        this._lastLaunchAccel.set(0, 0, 0);
        this._isGrounded = false;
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
        const hasDesired = desired.lengthSq() > 0.0000001;
        const time = hasDesired
            ? Math.max(0.001, this._readNumber(this.conf.move.acc_time, 0.35))
            : Math.max(0.001, this._readNumber(this.conf.move.dec_time, 0.55));
        const blend = 1 - Math.exp(-delta / time);

        this._moveVelocity.lerp(desired, blend);
        if (!hasDesired && this._moveVelocity.lengthSq() < 0.0000001) {
            this._moveVelocity.set(0, 0, 0);
        }

        const inertiaTime = Math.max(0.001, this.conf.physics.inertia_t * this.conf.physics.mass);
        const inertiaBlend = 1 - Math.exp(-delta / inertiaTime);
        this._tmpMoveStep.set(0, 0, 0);
        this._inertiaVelocity.lerp(this._tmpMoveStep, inertiaBlend);
        if (this._inertiaVelocity.lengthSq() < 0.0000001) {
            this._inertiaVelocity.set(0, 0, 0);
        }

        this._appliedMoveVelocity.copy(this._moveVelocity).add(this._inertiaVelocity);
        this._effectiveMoveVelocity
            .copy(this._appliedMoveVelocity)
            .add(this._getSurfaceFlowVelocity(morphMesh))
            .add(this._sampleEnvironmentVelocity());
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

    private _applyContactImpulse(surfaceNormal: Vector3, delta: number) {
        const normal = this._tmpForward.copy(surfaceNormal);
        if (normal.lengthSq() <= 0.000001) {
            normal.set(0, 1, 0);
        } else {
            normal.normalize();
        }

        this._tmpMoveStep.copy(this._appliedMoveVelocity);
        const velocity = this._tmpRight.set(this._tmpMoveStep.x, this._verticalVelocity, this._tmpMoveStep.z);
        const prevVelocity = velocity.clone();
        const vn = velocity.dot(normal);
        if (vn >= 0) {
            this._lastContactNormalAccel.set(0, 0, 0);
            this._lastContactTangentAccel.set(0, 0, 0);
            this._lastLaunchAccel.set(0, 0, 0);
            return;
        }

        const impactSpeed = -vn;
        const takeoffV = Math.max(0, this.conf.surface.takeoff_v);
        const restitution = impactSpeed >= takeoffV ? this.conf.physics.restitution : 0;
        const reflected = velocity.clone().addScaledVector(normal, -(1 + restitution) * vn);

        const tangent = reflected.clone().addScaledVector(
            normal,
            -reflected.dot(normal),
        );
        tangent.multiplyScalar(Math.max(0, 1 - this.conf.physics.friction));

        const launchDir = tangent.lengthSq() > 0.000001
            ? tangent.clone().normalize()
            : (() => {
                const downhill = this._worldUp.clone()
                    .negate()
                    .addScaledVector(normal, this._worldUp.dot(normal));
                if (downhill.lengthSq() <= 0.000001) {
                    return new Vector3();
                }
                return downhill.normalize();
            })();
        let launchAmount = 0;
        if (impactSpeed > takeoffV && launchDir.lengthSq() > 0.000001) {
            launchAmount = (impactSpeed - takeoffV) * Math.max(0, this.conf.physics.launch_k);
            tangent.addScaledVector(launchDir, launchAmount);
        }
        const launchVMax = Math.max(0, this.conf.physics.launch_v_max);
        if (launchVMax > 0 && tangent.length() > launchVMax) {
            tangent.normalize().multiplyScalar(launchVMax);
        }

        const normalOut = normal.clone().multiplyScalar(Math.max(0, reflected.dot(normal)));
        const targetVelocity = tangent.add(normalOut);

        const impactTime = Math.max(0.001, this.conf.physics.impact_t * this.conf.physics.mass);
        const impactBlend = 1 - Math.exp(-delta / impactTime);
        const targetInertia = new Vector3(targetVelocity.x, 0, targetVelocity.z).sub(this._moveVelocity);
        this._inertiaVelocity.lerp(targetInertia, impactBlend);

        this._verticalVelocity = targetVelocity.y;

        const nextVelocity = new Vector3(targetVelocity.x, this._verticalVelocity, targetVelocity.z);
        const accel = nextVelocity.sub(prevVelocity).multiplyScalar(1 / Math.max(0.0001, delta));
        const accelNormal = normal.clone().multiplyScalar(accel.dot(normal));
        const accelTangent = accel.clone().sub(accelNormal);

        this._lastContactNormalAccel.copy(accelNormal);
        this._lastContactTangentAccel.copy(accelTangent);
        this._lastLaunchAccel.copy(launchDir.multiplyScalar(launchAmount / Math.max(0.0001, delta)));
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
        this._tmpMoveStep
            .copy(this._appliedMoveVelocity)
            .add(this._getSurfaceFlowVelocity(morphMesh))
            .add(this._sampleEnvironmentVelocity());
        this._tmpMoveStep.y = 0;

        if (this._tmpMoveStep.lengthSq() > 0.000001) {
            this._modelYawTarget = Math.atan2(this._tmpMoveStep.x, this._tmpMoveStep.z);
        }

        let deltaYaw = this._modelYawTarget - this._modelYaw;
        while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
        while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;

        const lerpK = Math.min(1, delta * this._modelTurnSmooth);
        this._modelYaw += deltaYaw * lerpK;
    }

    private _updateDebugVectors() {
        const scale = this.conf.debug.vec_scale * 0.35;

        this._debugVectors.inputTarget.copy(this._desiredMoveVelocity).multiplyScalar(scale);
        this._debugVectors.flow.copy(this._surfaceFlowVelocity).multiplyScalar(scale);
        this._debugVectors.input.copy(this._moveVelocity).multiplyScalar(scale);
        this._debugVectors.inertia.copy(this._inertiaVelocity).multiplyScalar(scale);
        this._debugVectors.applied.copy(this._appliedMoveVelocity).multiplyScalar(scale);
        this._debugVectors.effective.copy(this._effectiveMoveVelocity).multiplyScalar(scale);

        this._debugVectors.jump.copy(this._worldUp).multiplyScalar(this._lastJumpLiftV * scale);
        this._debugVectors.lift.copy(this._worldUp).multiplyScalar(this._lastLiftAccel * scale);
        this._debugVectors.gravity.copy(this._worldUp).multiplyScalar(-this._lastGravityAccel * scale);
        this._debugVectors.dive.copy(this._worldUp).multiplyScalar(-this._lastDiveAccel * scale);
        this._debugVectors.drag.copy(this._worldUp).multiplyScalar(this._lastDragAccel * scale);
        this._debugVectors.contactN.copy(this._lastContactNormalAccel).multiplyScalar(scale);
        this._debugVectors.contactT.copy(this._lastContactTangentAccel).multiplyScalar(scale);
        this._debugVectors.launch.copy(this._lastLaunchAccel).multiplyScalar(scale);
        this._debugVectors.env.copy(this._environmentVelocity).multiplyScalar(scale);

        this._totalVelocity.copy(this._effectiveMoveVelocity);
        this._totalVelocity.y = this._verticalVelocity + this._lastJumpLiftV;
        this._updateCameraMotionState();
        this._debugVectors.total.copy(this._totalVelocity).multiplyScalar(scale);
    }

    private _updatePrediction(heroPos: Vector3, morphMesh: MorphMesh) {
        this._predictionSamples.length = 0;
        if (!this.conf.debug.pred_enable) return;

        const step = Math.max(0.01, this.conf.debug.pred_dt);
        const totalTime = Math.max(step, this.conf.debug.pred_t);
        const steps = Math.max(1, Math.floor(totalTime / step));
        const mass = Math.max(0.01, this.conf.physics.mass);
        const move = this._moveVelocity.clone();
        const inertia = this._inertiaVelocity.clone();
        const flow = this._surfaceFlowVelocity.clone().add(this._environmentVelocity);
        const zero = new Vector3();
        const pos = heroPos.clone();
        let verticalVel = this._verticalVelocity + this._lastJumpLiftV;
        let grounded = this._isGrounded;

        for (let i = 0; i < steps; i++) {
            move.lerp(zero, 1 - Math.exp(-step / Math.max(0.001, this.conf.move.dec_time)));
            if (move.lengthSq() < 0.0000001) move.set(0, 0, 0);

            const inertiaTime = Math.max(0.001, this.conf.physics.inertia_t * mass);
            inertia.lerp(zero, 1 - Math.exp(-step / inertiaTime));
            if (inertia.lengthSq() < 0.0000001) inertia.set(0, 0, 0);

            const horizVel = move.clone().add(inertia).add(flow);

            let gravityAcc = -this.conf.fall.gravity;
            let liftAcc = 0;
            let diveAcc = 0;
            if (this.conf.can_fly) {
                const hoverTime = 0.22;
                liftAcc += this.conf.fall.gravity * this.conf.fall.air_drag;
                liftAcc += ((0 - verticalVel) / Math.max(0.01, hoverTime)) * this.conf.fall.air_drag;
            } else if (!grounded) {
                diveAcc = -this.conf.fall.dive_acc * 0.15;
            }

            const dragK = this.conf.can_fly ? this.conf.fall.air_drag * 2.0 : this.conf.fall.air_drag * 0.6;
            const dragAcc = -verticalVel * dragK;
            const totalAccY = gravityAcc + liftAcc + diveAcc + dragAcc;

            verticalVel += totalAccY * step;
            pos.addScaledVector(horizVel, step);
            pos.y += verticalVel * step;

            const contactAcc = new Vector3();
            const surfaceHeight = morphMesh.worldField.sampleHeightWorld(pos);
            if (pos.y <= surfaceHeight + this._groundAttachEpsilon) {
                pos.y = surfaceHeight;
                const normal = morphMesh.worldField.sampleNormalWorld(pos);
                if (normal.lengthSq() <= 0.000001) {
                    normal.set(0, 1, 0);
                } else {
                    normal.normalize();
                }

                const prev = new Vector3(horizVel.x, verticalVel, horizVel.z);
                const vn = prev.dot(normal);
                let next = prev.clone();
                if (vn < 0) {
                    const impactSpeed = -vn;
                    const takeoffV = Math.max(0, this.conf.surface.takeoff_v);
                    const restitution = impactSpeed >= takeoffV ? this.conf.physics.restitution : 0;
                    const reflected = prev.clone().addScaledVector(normal, -(1 + restitution) * vn);
                    const tangent = reflected.clone().addScaledVector(
                        normal,
                        -reflected.dot(normal),
                    ).multiplyScalar(Math.max(0, 1 - this.conf.physics.friction));

                    if (impactSpeed > takeoffV) {
                        const downhill = this._worldUp.clone()
                            .negate()
                            .addScaledVector(normal, this._worldUp.dot(normal));
                        if (downhill.lengthSq() > 0.000001) {
                            downhill.normalize();
                            tangent.addScaledVector(
                                downhill,
                                (impactSpeed - takeoffV) * Math.max(0, this.conf.physics.launch_k),
                            );
                        }
                    }

                    const launchVMax = Math.max(0, this.conf.physics.launch_v_max);
                    if (launchVMax > 0 && tangent.length() > launchVMax) {
                        tangent.normalize().multiplyScalar(launchVMax);
                    }

                    const normalOut = normal.clone().multiplyScalar(Math.max(0, reflected.dot(normal)));
                    next = tangent.add(normalOut);
                }

                const impactTime = Math.max(0.001, this.conf.physics.impact_t * mass);
                const blend = 1 - Math.exp(-step / impactTime);
                const targetInertia = new Vector3(next.x, 0, next.z).sub(move);
                inertia.lerp(targetInertia, blend);
                verticalVel = Math.max(0, next.y);
                contactAcc.copy(next.sub(prev)).multiplyScalar(1 / Math.max(0.0001, step));
                grounded = verticalVel <= 0.0001;
            } else {
                grounded = false;
            }

            const totalVel = new Vector3(horizVel.x, verticalVel, horizVel.z);
            const totalAcc = new Vector3(0, totalAccY, 0).add(contactAcc);
            this._predictionSamples.push({
                position: pos.clone(),
                velocity: totalVel,
                forceTotal: totalAcc,
                forceGravity: new Vector3(0, gravityAcc, 0),
                forceLift: new Vector3(0, liftAcc, 0),
                forceDrag: new Vector3(0, dragAcc + diveAcc, 0),
                forceContact: contactAcc.clone(),
            });
        }
    }

    private _updateCameraMotionState() {
        const intent = this._cameraMotionState.intentVelocity;
        const assist = this._cameraMotionState.assistVelocity;
        const brake = this._cameraMotionState.brakeVelocity;
        const impact = this._cameraMotionState.impactVelocity;
        const total = this._cameraMotionState.totalVelocity;

        total.copy(this._totalVelocity);

        intent.copy(this._moveVelocity);
        if (this._flightImpulses.length > 0 || this._lastJumpLiftV > 0.0001) {
            intent.y = Math.max(intent.y, Math.max(0, this._verticalVelocity + this._lastJumpLiftV));
        } else if (this._diveHeld && this._verticalVelocity < -0.0001) {
            intent.y = Math.min(intent.y, this._verticalVelocity);
        } else {
            intent.y = 0;
        }

        this._cameraMotionExternal.copy(this._surfaceFlowVelocity).add(this._environmentVelocity);
        assist.set(0, 0, 0);
        brake.set(0, 0, 0);

        this._cameraMotionRef.copy(this._moveVelocity);
        this._cameraMotionRef.y = 0;
        if (this._cameraMotionRef.lengthSq() <= 0.000001) {
            this._cameraMotionRef.copy(this._appliedMoveVelocity);
            this._cameraMotionRef.y = 0;
        }

        if (this._cameraMotionRef.lengthSq() <= 0.000001) {
            assist.copy(this._cameraMotionExternal);
        } else {
            this._cameraMotionRef.normalize();
            const parallelAmount = this._cameraMotionExternal.dot(this._cameraMotionRef);
            this._cameraMotionParallel.copy(this._cameraMotionRef).multiplyScalar(parallelAmount);

            assist.copy(this._cameraMotionExternal).sub(this._cameraMotionParallel);
            if (parallelAmount >= 0) {
                assist.add(this._cameraMotionParallel);
            } else {
                brake.add(this._cameraMotionParallel);
            }
        }

        if (!this._diveHeld && this._verticalVelocity < -0.000001) {
            brake.y += this._verticalVelocity;
        }

        const impactScale = Math.max(0.001, this.conf.physics.impact_t);
        impact.copy(this._lastContactNormalAccel)
            .add(this._lastContactTangentAccel)
            .add(this._lastLaunchAccel)
            .multiplyScalar(impactScale);
    }
}
