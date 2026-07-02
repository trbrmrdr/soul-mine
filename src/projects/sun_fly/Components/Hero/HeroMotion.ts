import { Quaternion, Vector3 } from "three";
import { FolderApi } from "tweakpane";

import { options } from "../../options";
import { objV3Get } from "../../../../helper/ThreeHelper";
import { clamp01 } from "../../../../helper/Easing";
import { MorphMesh } from "../MorphMesh/MorphMesh";
import { HeroInputPulseState } from "./BaseHero";
import {
    CURVE_PRESETS,
    cloneCurve,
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
    createFieldSample,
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
    applyHeroMotionConfig,
    createHeroMotionDefaultConfig,
    heroMotionRangeT,
    normalizeHeroMotionConfigInPlace,
    normalizeRange as normalizeHeroMotionRange,
    readNumber as readHeroMotionNumber,
} from "./HeroMotionConfig";
import {
    estimateHeroTimeToIdleSpeed,
    estimateHeroTimeToLanding,
    getHeroAutoLandingPredictRange,
} from "./HeroLandingPredictor";
import { initHeroMotionGui } from "./HeroMotionGui";
import {
    createHeroMotionDebugVectorList,
    createHeroMotionDebugVectors,
} from "./HeroMotionDebug";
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

    private readonly _debugVectors = createHeroMotionDebugVectors();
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

    private readonly _debugVectorList: HeroMotionDebugVector[] = createHeroMotionDebugVectorList(this._debugVectors);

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
    private _modelStrafePeak = 0;
    private _modelStrafeHoldSign = 0;
    private _modelStrafeSessionActive = false;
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
        const gui = initHeroMotionGui({
            rootFolder,
            worldModeFolder,
            conf: this.conf,
            fieldInfoRuntime: this._fieldInfoRuntime,
            speedInfoRuntime: this._speedInfoRuntime,
            onChange: () => {
                this.refresh(true);
            },
        });

        this._motionFolder = gui.motionFolder;
        this._fieldRootFolder = gui.fieldRootFolder;
        this._interactionFolder = gui.interactionFolder;
        this._bodyFolder = gui.bodyFolder;
        this._nearFieldFolder = gui.nearFieldFolder;
        this._legacyMoveFolder = gui.legacyMoveFolder;
        this._arcadeFlowFolder = gui.arcadeFlowFolder;
        this._speedFolder = gui.speedFolder;
        this._worldModeFolder = gui.worldModeFolder;
        this._fieldCurveControl = gui.fieldCurveControl;
        this._jumpCurveControl = gui.jumpCurveControl;
        this._diveCurveControl = gui.diveCurveControl;
        this._syncControllerGuiVisibility();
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
        return createHeroMotionDefaultConfig();
    }

    private _applyConfig(source: any) {
        applyHeroMotionConfig(this.conf, source);
    }

    private _normalizeConfigInPlace() {
        normalizeHeroMotionConfigInPlace(this.conf);
    }

    private _rangeT(value: number, range: HeroMotionRange) {
        return heroMotionRangeT(value, range);
    }

    private _readNumber(value: unknown, fallback: number) {
        return readHeroMotionNumber(value, fallback);
    }

    private _normalizeRange(
        value: unknown,
        fallbackMin: number,
        fallbackMax: number,
        minLimit = -Infinity,
        maxLimit = Infinity,
    ): HeroMotionRange {
        return normalizeHeroMotionRange(value, fallbackMin, fallbackMax, minLimit, maxLimit);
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
            this._modelStrafePeak = 0;
            this._modelStrafeHoldSign = 0;
            this._modelStrafeSessionActive = false;
            this._modelBank = this._clampModelBank(this._modelTurnBank);
            this._yawCommandVelocity.set(0, 0, 0);
            this._animationRuntime.y_speed = 0;
            this._animationRuntime.y_src = "disabled";
            this._animationRuntime.y_angle = 0;
            this._animationRuntime.y_turn_speed = 0;
            this._animationRuntime.z_roll_now = this._modelBank;
            this._animationRuntime.z_turn_now = this._modelTurnBank;
            this._animationRuntime.z_strafe_now = this._modelStrafePeak;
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
            this._modelStrafePeak = 0;
            this._modelStrafeHoldSign = 0;
            this._modelStrafeSessionActive = false;
        } else if (strafeIntent === 0) {
            const releaseBlend = 1 - Math.exp(-safeDelta / Math.max(0.001, horizontalPose.z_strafe_release_t));
            this._modelStrafePeak += (0 - this._modelStrafePeak) * releaseBlend;
            if (Math.abs(this._modelStrafePeak) <= 0.0001) {
                this._modelStrafePeak = 0;
            }
            this._modelStrafeHoldSign = 0;
            this._modelStrafeSessionActive = false;
        } else {
            const turnAbs = Math.abs(this._modelTurnBank);
            if (!this._modelStrafeSessionActive || this._modelStrafeHoldSign !== strafeIntent) {
                this._modelStrafeSessionActive = true;
                this._modelStrafePeak = 0;
            }
            this._modelStrafeHoldSign = strafeIntent;
            const bankTargetSign = Math.sign(bankTarget);
            const canCapturePeak = bankTargetSign !== 0
                && Math.sign(this._modelTurnBank) === bankTargetSign;
            if (canCapturePeak && turnAbs >= holdMin && turnAbs > Math.abs(this._modelStrafePeak)) {
                this._modelStrafePeak = this._modelTurnBank;
            }
        }
        let nextBank = this._modelTurnBank;
        if (strafeEnabled && Math.abs(this._modelStrafePeak) >= holdMin) {
            const turnSign = Math.sign(this._modelTurnBank);
            const peakSign = Math.sign(this._modelStrafePeak);
            const sameSide = turnSign === 0 || turnSign === peakSign;
            if (sameSide && Math.abs(this._modelTurnBank) < Math.abs(this._modelStrafePeak)) {
                nextBank = this._modelStrafePeak;
            }
        }
        this._modelBank = this._clampModelBank(nextBank);

        this._animationRuntime.y_angle = this._modelTurnAngle;
        this._animationRuntime.y_turn_speed = this._modelYawRate;
        this._animationRuntime.z_roll_now = this._modelBank;
        this._animationRuntime.z_turn_now = this._modelTurnBank;
        this._animationRuntime.z_strafe_now = this._modelStrafePeak;
        this._animationRuntime.z_strafe_raw_x = strafeIntent;
        this._animationRuntime.z_strafe_x = this._modelStrafeHoldSign;
        this._animationRuntime.z_strafe_k = Math.abs(this._modelStrafePeak) >= holdMin ? 1 : 0;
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
        const timeToIdleSpeed = estimateHeroTimeToIdleSpeed(this.conf, animationSpeed, idleSpeed, hasHorizontalInput);
        const landingEstimate = estimateHeroTimeToLanding({
            conf: this.conf,
            fieldRuntime: this._fieldInfoRuntime,
            heightAboveSurface,
            landHeight,
            verticalSpeed: verticalSignal,
            verticalTakeoffSignal,
            hasHorizontalInput,
            horizontalSpeed: animationSpeed,
        });
        const timeToLanding = landingEstimate.time;
        const predictWindow = getHeroAutoLandingPredictRange(this.conf);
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
