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

export type HeroMotionConfig = {
    spawn: {
        position: Vector3;
    };
    can_fly: boolean;
    slope_lift: number;
    surface: {
        align_h: number;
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
        fall_curve: Curve4;
        fall_curve_preset: CurvePresetName;
    };
    debug: {
        vec_scale: number;
        force_scale: number;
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
    private readonly _surfaceFlowVelocity = new Vector3();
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
        flowMax: new Vector3(),
        flowCur: new Vector3(),
        inputMax: new Vector3(),
        inputCur: new Vector3(),
        jumpMax: new Vector3(),
        jump: new Vector3(),
        gravity: new Vector3(),
        dive: new Vector3(),
        total: new Vector3(),
        takeoff: new Vector3(),
    };

    private readonly _debugVectorList: HeroMotionDebugVector[] = [
        { key: "flow_max", vector: this._debugVectors.flowMax, color: "#b744ff", radius: 0.0014 },
        { key: "flow_cur", vector: this._debugVectors.flowCur, color: "#d487ff", radius: 0.0016 },
        { key: "input_max", vector: this._debugVectors.inputMax, color: "#30e3ff", radius: 0.0014 },
        { key: "input_cur", vector: this._debugVectors.inputCur, color: "#3afc78", radius: 0.0018 },
        { key: "jump_max", vector: this._debugVectors.jumpMax, color: "#ffe69b", radius: 0.0014 },
        { key: "jump", vector: this._debugVectors.jump, color: "#ffd047", radius: 0.0019 },
        { key: "gravity", vector: this._debugVectors.gravity, color: "#ff5c5c", radius: 0.0018 },
        { key: "dive", vector: this._debugVectors.dive, color: "#ff8a2b", radius: 0.0016 },
        { key: "takeoff", vector: this._debugVectors.takeoff, color: "#fff38d", radius: 0.0014 },
        { key: "total", vector: this._debugVectors.total, color: "#ffffff", radius: 0.0022 },
    ];

    private _motionFolder: FolderApi | null = null;
    private _interactionFolder: FolderApi | null = null;
    private _debugFolder: FolderApi | null = null;

    private _jumpCurveControl: CustomBezierControl | null = null;
    private _fallCurveControl: CustomBezierControl | null = null;

    private _modelYaw = 0;
    private _modelYawTarget = 0;
    private _surfaceCarryVelocity = 0;
    private _lastSurfaceHeight = Number.NaN;
    private _lastInteractionSurfaceHeight = Number.NaN;
    private _lastTakeoffPressId = 0;
    private _nextAirJumpAt = 0;
    private _jumpCount = 0;
    private _isGrounded = true;
    private _diveHeld = false;
    private _diveHeldTime = 0;
    private _verticalVelocity = 0;

    private _lastLiftAccel = 0;
    private _lastGravityAccel = 0;
    private _lastDiveAccel = 0;
    private _lastTakeoffForce = 0;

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
        this._motionFolder.addInput(this.conf, "slope_lift", { label: "slope_lift", min: 0, max: 4, step: 0.001 }).on("change", onChange);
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
                    name: "slope_lift",
                    desc: "Коэффициент автоматического подброса при сходе с восходящего склона.",
                },
                {
                    name: "align_h",
                    desc: "Высота (h), в пределах которой наклон героя плавно смешивается: у земли 100% нормали поверхности, выше h — 0%.",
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
                    desc: "HERO_MOVE двигает героя, WORLD_SCROLL двигает поверхность мира.",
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
                    desc: "Высота первого прыжка/подлёта.",
                },
                {
                    name: "jump_2_h",
                    desc: "Высота повторного прыжка в воздухе.",
                },
                {
                    name: "jump_up_t",
                    desc: "Длительность прыжкового импульса в секундах.",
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
                    name: "fall_curve / fall_curve4",
                    desc: "Кривая набора силы пике по времени удержания.",
                },
            ],
        });

        this._debugFolder = this._motionFolder.addFolder({
            title: "Debug",
            expanded: false,
        });
        this._debugFolder.addInput(this.conf.debug, "vec_scale", { label: "vec_scale", min: 0, max: 20, step: 0.001 }).on("change", onChange);
        this._debugFolder.addInput(this.conf.debug, "force_scale", { label: "force_scale", min: 0, max: 20, step: 0.001 }).on("change", onChange);
        addConfigDescriptionList({
            folder: this._debugFolder,
            expanded: false,
            items: [
                {
                    name: "vec_scale",
                    desc: "Масштаб векторов скорости (flow/input/total).",
                },
                {
                    name: "force_scale",
                    desc: "Масштаб векторов сил (jump/gravity/dive/takeoff).",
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

    getMotionDebugVectors() {
        return this._debugVectorList;
    }

    prepareFrame({ heroPos, morphMesh, camera, delta, inputDir, hasShift, inputPulse }: HeroMotionPrepareArgs) {
        this._handleJumpInput(inputPulse);
        this._diveHeld = hasShift && inputDir.y < 0;

        this._updateMovementVelocity(morphMesh, camera, inputDir, hasShift, delta);

        this._tmpMoveStep.copy(this._moveVelocity).multiplyScalar(delta);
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

        this._updateSurfaceCarry(surfaceHeight, delta);

        const wasGrounded = this._isGrounded;
        this._resolveGroundContact(heroPos, surfaceHeight);

        this._lastTakeoffForce = 0;
        if (wasGrounded && !this._isGrounded && this._surfaceCarryVelocity > this._getSlopeMinVelocity()) {
            // Автономный flow поверхности не должен разгонять героя как катапульта.
            // В slope-lift допускаем только управляемое движение игрока,
            // а сам импульс ограничиваем масштабом обычного прыжка.
            const takeoff = Math.min(
                this._surfaceCarryVelocity * Math.max(0, this.conf.slope_lift),
                this._getMaxSlopeTakeoffVelocity(),
            );
            this._verticalVelocity = Math.max(this._verticalVelocity, takeoff);
            this._lastTakeoffForce = takeoff;
        }

        this._updateSurfaceTilt(normal, surfaceHeight, heroPos.y, delta);
        this._updateModelYaw(morphMesh, delta);
        this._updateDebugVectors();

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
            slope_lift: 0.9,
            surface: {
                align_h: 0.7,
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
                fall_curve: cloneCurve(CURVE_PRESETS.dive_arc),
                fall_curve_preset: "dive_arc",
            },
            debug: {
                vec_scale: 0.4,
                force_scale: 0.08,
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
        if (source?.slope_lift != null) {
            this.conf.slope_lift = Number(source.slope_lift);
        }
        if (source?.surface && typeof source.surface === "object") {
            if (source.surface.align_h != null) {
                this.conf.surface.align_h = Number(source.surface.align_h);
            }
        }
        if (source?.align_h != null) {
            this.conf.surface.align_h = Number(source.align_h);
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
            if (source.fall.fall_curve != null) {
                this.conf.fall.fall_curve = curveFromUnknown(source.fall.fall_curve, this.conf.fall.fall_curve);
            }
            if (source.fall.fall_curve_preset != null) {
                this.conf.fall.fall_curve_preset = String(source.fall.fall_curve_preset) as CurvePresetName;
            }
        }

        if (source?.debug && typeof source.debug === "object") {
            if (source.debug.vec_scale != null) {
                this.conf.debug.vec_scale = Number(source.debug.vec_scale);
            }
            if (source.debug.force_scale != null) {
                this.conf.debug.force_scale = Number(source.debug.force_scale);
            }
        }

        if (source?.interaction && typeof source.interaction === "object") {
            this.conf.interaction.dpos.copy(objV3Get(source.interaction.dpos ?? this.conf.interaction.dpos));
        }
    }

    private _normalizeConfigInPlace() {
        this.conf.spawn.position.copy(objV3Get(this.conf.spawn.position));
        this.conf.can_fly = !!this.conf.can_fly;
        this.conf.slope_lift = Math.max(0, this._readNumber(this.conf.slope_lift, 0.9));
        this.conf.surface.align_h = Math.max(0.001, this._readNumber(this.conf.surface?.align_h, 0.7));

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
        this.conf.fall.fall_curve = curveFromUnknown(this.conf.fall.fall_curve, CURVE_PRESETS.dive_arc);
        this.conf.fall.fall_curve_preset = this._normalizePreset(this.conf.fall.fall_curve_preset);

        this.conf.debug.vec_scale = Math.max(0, this._readNumber(this.conf.debug.vec_scale, 0.4));
        this.conf.debug.force_scale = Math.max(0, this._readNumber(this.conf.debug.force_scale, 0.08));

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
            this._verticalVelocity = Math.max(
                this._verticalVelocity,
                this.conf.jump.jump_1_h / Math.max(0.01, this.conf.jump.jump_up_t) * 0.35,
            );
            this._isGrounded = false;
            this._jumpCount = 1;
            this._nextAirJumpAt = pressTime + this.conf.jump.jump_2_cd * 1000;
            return;
        }

        if (!this.conf.can_fly) return;
        if (pressTime < this._nextAirJumpAt) return;

        this._pushJumpImpulse(this.conf.jump.jump_2_h);
        this._verticalVelocity = Math.max(
            this._verticalVelocity,
            this.conf.jump.jump_2_h / Math.max(0.01, this.conf.jump.jump_up_t) * 0.3,
        );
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
        const impulseDeltaY = this._updateJumpImpulse(delta);

        if (this._isGrounded && this._flightImpulses.length === 0 && !this._diveHeld) {
            this._verticalVelocity = 0;
            this._diveHeldTime = 0;
            this._lastLiftAccel = 0;
            this._lastDiveAccel = 0;
            this._lastGravityAccel = this.conf.fall.gravity;
            return;
        }

        this._diveHeldTime = this._diveHeld ? this._diveHeldTime + delta : 0;

        let diveAcc = 0;
        if (this._diveHeld) {
            const diveT = clamp01(this._diveHeldTime / Math.max(0.01, this.conf.jump.jump_up_t));
            const diveMul = evalCurve(this.conf.fall.fall_curve, diveT);
            diveAcc = this.conf.fall.dive_acc * diveMul;
            this._verticalVelocity -= diveAcc * delta;
        }

        let gravity = this.conf.fall.gravity;
        let liftAcc = 0;

        if (this.conf.can_fly && !this._diveHeld) {
            gravity *= (1 - this.conf.fall.air_drag);
            liftAcc = this.conf.fall.gravity - gravity;

            const flyDamp = 1 - Math.exp(-delta / 0.22);
            this._verticalVelocity += (0 - this._verticalVelocity) * flyDamp * this.conf.fall.air_drag;
        } else {
            const dragMul = Math.max(0, 1 - this.conf.fall.air_drag * delta * 0.35);
            this._verticalVelocity *= dragMul;
        }

        this._verticalVelocity -= gravity * delta;
        heroPos.y += impulseDeltaY + this._verticalVelocity * delta;

        this._lastLiftAccel = liftAcc + impulseDeltaY / Math.max(0.0001, delta);
        this._lastGravityAccel = gravity;
        this._lastDiveAccel = diveAcc;
    }

    private _resolveGroundContact(heroPos: Vector3, surfaceHeight: number) {
        const gap = heroPos.y - surfaceHeight;
        if (gap <= this._groundAttachEpsilon) {
            heroPos.y = surfaceHeight;
            if (this._verticalVelocity < 0) {
                this._verticalVelocity = 0;
            }
            this._isGrounded = true;
            this._jumpCount = 0;
            this._diveHeldTime = 0;
            return;
        }

        this._isGrounded = false;
    }

    private _getSlopeMinVelocity() {
        return Math.max(0.18, this.conf.slope_lift * 0.32);
    }

    private _getMaxSlopeTakeoffVelocity() {
        return Math.max(
            0,
            this.conf.jump.jump_1_h / Math.max(0.01, this.conf.jump.jump_up_t) * 0.35,
        );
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

        this._effectiveMoveVelocity.copy(this._moveVelocity).add(this._getSurfaceFlowVelocity(morphMesh));
        return this._moveVelocity;
    }

    private _getSurfaceFlowVelocity(morphMesh: MorphMesh) {
        const speed = morphMesh.worldField?.speed ?? morphMesh.config.shaderMat.speed;
        const x = Number(speed?.x) || 0;
        const z = Number(speed?.y) || 0;
        this._surfaceFlowVelocity.set(x, 0, z);
        return this._surfaceFlowVelocity;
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

    private _updateSurfaceCarry(surfaceHeight: number, delta: number) {
        if (!Number.isFinite(this._lastSurfaceHeight)) {
            this._lastSurfaceHeight = surfaceHeight;
            return;
        }

        if (!this._hasActivePlayerGroundMotion()) {
            this._surfaceCarryVelocity = 0;
            this._lastSurfaceHeight = surfaceHeight;
            return;
        }

        const surfaceDelta = surfaceHeight - this._lastSurfaceHeight;
        const surfaceVelocity = surfaceDelta / Math.max(0.000001, delta);
        if (surfaceVelocity > 0) {
            this._surfaceCarryVelocity = surfaceVelocity;
        } else {
            this._surfaceCarryVelocity *= Math.exp(-delta / 0.18);
        }

        this._lastSurfaceHeight = surfaceHeight;
    }

    private _hasActivePlayerGroundMotion() {
        return this._desiredMoveVelocity.lengthSq() > 0.0000001
            || this._moveVelocity.lengthSq() > 0.0000001;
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
        this._tmpMoveStep.copy(this._moveVelocity).add(this._getSurfaceFlowVelocity(morphMesh));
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
        const moveScale = this.conf.debug.vec_scale * 0.35;
        const forceScale = this.conf.debug.force_scale * 0.35;

        const flowLen = this._surfaceFlowVelocity.length();
        if (flowLen > 0.000001) {
            this._debugVectors.flowMax.copy(this._surfaceFlowVelocity).normalize().multiplyScalar(flowLen * moveScale);
        } else {
            this._debugVectors.flowMax.set(0, 0, 0);
        }
        this._debugVectors.flowCur.copy(this._surfaceFlowVelocity).multiplyScalar(moveScale);

        this._debugVectors.inputMax.copy(this._desiredMoveVelocity).multiplyScalar(moveScale);
        this._debugVectors.inputCur.copy(this._moveVelocity).multiplyScalar(moveScale);

        const jumpMaxAcc = Math.max(
            this.conf.jump.jump_1_h / Math.max(0.01, this.conf.jump.jump_up_t),
            this.conf.can_fly ? this.conf.fall.gravity * (1 - this.conf.fall.air_drag) : 0,
        );
        this._debugVectors.jumpMax.copy(this._worldUp).multiplyScalar(jumpMaxAcc * forceScale);
        this._debugVectors.jump.copy(this._worldUp).multiplyScalar(this._lastLiftAccel * forceScale);
        this._debugVectors.gravity.copy(this._worldUp).multiplyScalar(-this._lastGravityAccel * forceScale);
        this._debugVectors.dive.copy(this._worldUp).multiplyScalar(-this._lastDiveAccel * forceScale);
        this._debugVectors.takeoff.copy(this._surfaceNormal).multiplyScalar(this._lastTakeoffForce * forceScale);

        this._totalVelocity.copy(this._effectiveMoveVelocity);
        this._totalVelocity.y = this._verticalVelocity;
        this._debugVectors.total.copy(this._totalVelocity).multiplyScalar(moveScale);
    }
}
