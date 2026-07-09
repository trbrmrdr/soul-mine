import { Camera, Group, MathUtils, PerspectiveCamera, Vector2, Vector3 } from "three";
import { FolderApi } from "tweakpane";

import { options } from "../../options";
import { clamp01 } from "../../../../helper/Easing";
import { MorphMesh } from "../MorphMesh/MorphMesh";
import { smoothDampVector3 } from "../../Physics/DampedVector3";
import {
    Curve4,
    evalCurve,
} from "../../../../base/tweakpane/MotionCurve";
import { CustomBezierControl } from "../../../../base/tweakpane/TweakpaneTools";
import type { HeroCameraMotionState, HeroMotionControlFrame } from "./HeroMotionTypes";
import {
    HeroCameraCollisionSolver,
    HeroCameraRayResolveResult,
} from "./HeroCameraCollision";
import {
    applyHeroCameraConfig,
    createHeroCameraConfigDefaults,
    HeroCameraConfig,
    HeroCameraDebugDrawMode,
} from "./HeroCameraConfig";
import {
    HeroCameraDebugFactory,
    HeroCameraDebugRenderer,
    HeroCameraDebugState,
} from "./HeroCameraDebugRenderer";
import { initHeroCameraGui } from "./HeroCameraGui";
import { HeroCameraTrace } from "./HeroCameraTrace";
import { HeroCameraDebugDraw } from "./HeroCameraDebugDraw";

type HeroCameraGuiContext = {
    getSceneCamera: () => PerspectiveCamera;
    getFocusPoint: () => Vector3;
};

// Режим камеры решается первым, слои focus/reaction/grip подчиняются ему.
// REST_*: focus зафиксирован, микрошум worldY игнорируется.
// ACTIVE_VERTICAL: реальное вертикальное действие (jump/dive/fall/intent/selfY).
// FLOW_DRIFT: устойчивый поток несёт птицу — focus следует медленно.
// COLLISION_PROTECTED: collision ограничивает камеру в rest — position можно, focus нет.
export type HeroCameraMode =
    | "REST_SURFACE"
    | "REST_AIR"
    | "ACTIVE_VERTICAL"
    | "FLOW_DRIFT"
    | "COLLISION_PROTECTED";

const HERO_CAMERA_MODE_NUM: Record<HeroCameraMode, number> = {
    REST_SURFACE: 0,
    REST_AIR: 1,
    ACTIVE_VERTICAL: 2,
    FLOW_DRIFT: 3,
    COLLISION_PROTECTED: 4,
};

export class HeroCamera {
    conf: HeroCameraConfig = createHeroCameraConfigDefaults();

    readonly confConst = {
        rotateSpeed: 2.2,
        pitchMin: -1.25,
        pitchMax: 1.2,
        radiusMin: 0.001,
        radiusMax: 3,
        collisionSolveIterations: 14,
        // Camera mode state machine: пороги входа/выхода ACTIVE_VERTICAL
        // (fallK шумит до ~0.1 в крейсерском полёте — enter выше этого),
        // фильтр worldY для FLOW_DRIFT и время затухания rest_k.
        modeEnterK: 0.12,
        modeExitK: 0.05,
        modeHoldT: 0.25,
        flowFilterT: 0.35,
        flowDeadzoneMin: 0.02,
        restFadeT: 0.3,
    } as const;

    readonly pos = new Vector3();
    posPhys: Vector3 | null = null;
    orbitPosPhys: Vector3 | null = null;

    private readonly _collisionSolver = new HeroCameraCollisionSolver(this.conf, this.confConst);
    private readonly _debugRenderer: HeroCameraDebugRenderer;
    private readonly _cameraDragPoint = new Vector2();
    private readonly _tmpCameraFocus = new Vector3();
    private readonly _rawCameraFocus = new Vector3();
    private readonly _anchorCameraFocus = new Vector3();
    private readonly _visualCameraFocus = new Vector3();
    private readonly _lookAtCameraFocus = new Vector3();
    private readonly _tmpOrbitTarget = new Vector3();
    private readonly _baseOrbitDesired = new Vector3();
    private readonly _tmpCollisionTarget = new Vector3();
    private readonly _tmpCollisionDesired = new Vector3();
    private readonly _tmpCollisionRawTarget = new Vector3();
    private readonly _tmpGroundCamera = new Vector3();
    private readonly _tmpRayCameraRaw = new Vector3();
    private readonly _tmpCollisionResponseProjected = new Vector3();
    private readonly _collisionResponsePos = new Vector3();
    private readonly _collisionResponseOffset = new Vector3();
    private readonly _tmpCollisionResponseTargetOffset = new Vector3();
    private readonly _tmpCollisionAdoptTarget = new Vector3();
    private readonly _tmpCollisionAdoptPos = new Vector3();
    private readonly _collisionAdoptFrom = new Vector3();
    private readonly _tmpCollisionAdoptFromWorld = new Vector3();
    private readonly _collisionResponseVelocity = new Vector3();
    private readonly _finalCameraVelocity = new Vector3();
    private readonly _lastFinalCameraTarget = new Vector3();
    private readonly _debugOrbitOffset = new Vector3();
    private readonly _debugOrbitLastCamera = new Vector3();
    private readonly _lastCameraFocus = new Vector3();
    private readonly _tmpOrbitRead = new Vector3();
    private readonly _controlForward = new Vector3(0, 0, 1);
    private readonly _controlRight = new Vector3(1, 0, 0);
    private readonly _controlViewForward = new Vector3(0, 0, 1);
    private readonly _controlFrame: HeroMotionControlFrame = {
        right: this._controlRight,
        forward: this._controlForward,
        viewForward: this._controlViewForward,
        source: "hero_camera",
    };
    private readonly _cameraMotionStateWithJumpSignal: HeroCameraMotionState = {
        selfVelocity: new Vector3(),
        worldVelocity: new Vector3(),
        totalVelocity: new Vector3(),
        jumpRawVelocity: 0,
        airLiftSignalVelocity: 0,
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
        posePitch: 0,
    };
    private readonly _jumpRigOffset = new Vector3();
    private readonly _jumpRigCameraPos = new Vector3();
    private readonly _jumpRigLookAt = new Vector3();
    private readonly _renderLookAtFocus = new Vector3();
    private readonly _lastRenderLookAtTarget = new Vector3();
    private readonly _prevFocusDebugRaw = new Vector3();
    private readonly _prevFocusDebugAnchor = new Vector3();
    private readonly _prevFocusDebugVisual = new Vector3();
    private readonly _prevFocusDebugLook = new Vector3();
    private _focusMotionDir = 0;
    private _focusMotionDirHoldT = 0;
    private _focusMotionTargetY = Number.NaN;
    private _focusMotionTargetDir = 0;
    private _focusAnchorY = 0;
    private _hasFocusAnchorY = false;
    private _cameraMode: HeroCameraMode = "REST_AIR";
    private _modeHoldT = 0;
    private _restK = 0;
    private _surfaceRestK = 0;
    private _airRestK = 0;
    private _filteredWorldY = 0;
    private _meaningfulVerticalK = 0;
    private readonly _motionVectorDrawScale = 0.08;
    private readonly _collisionDebug = {
        cam_y: 0,
        ground_y: 0,
        ground_gap: 0,
        required_min_y: 0,
        base_lift: 0,
        collision_lift: 0,
        adopt_t: 0,
        adopt_dist: 0,
        ray_hit_t: 0,
        ray_safe_t: 1,
        ray_depth: 0,
        r0: 0,
        r1: 0,
        r_lift: 0,
        r_ray: 0,
        r2: 0,
    };
    private readonly _collisionDiag = {
        view_angle: 0,
        raw_jump: 0,
        response_jump: 0,
        final_jump: 0,
        raw_to_response: 0,
        response_to_final: 0,
        reset: 0,
        response_reset: 0,
        adopt_reset: 0,
        constrained: 0,
        solver_c: 0,
        hold_t: 0,
        base_c: 0,
        ground_c: 0,
        ray_c: 0,
        final_v: 0,
        target_step: 0,
        final_dist: 0,
        look_target_step: 0,
        look_step: 0,
        look_dist: 0,
    };
    private readonly _focusDebug = {
        raw_y: 0,
        anchor_y: 0,
        visual_y: 0,
        look_y: 0,
        focus_d: 0,
        y_t: 0,
        auto_deadzone_y: 0,
        anchor_gap_y: 0,
        anchor_deadzone_y: 0,
        motion_deadband_y: 0,
        motion_target_y: 0,
        motion_dir: 0,
        stable_gap_y: 0,
        stable_sleep: 0,
        ground_k: 0,
        motion_y: 0,
        motion_raw_y: 0,
        motion_k: 0,
        motion_hold: 0,
        look_y_offset: 0,
        reaction_y: 0,
        raw_dy: 0,
        anchor_dy: 0,
        visual_dy: 0,
        look_dy: 0,
        self_y: 0,
        world_y: 0,
        explicit_k: 0,
        vertical_intent: 0,
        jump_k: 0,
        double_jump_k: 0,
        jump_motion_k: 0,
        dive_k: 0,
        fall_k: 0,
        pitch_floor: 0,
        camera_mode: 1,
        rest_k: 0,
        surface_rest_k: 0,
        air_rest_k: 0,
        meaningful_vertical_k: 0,
        filtered_world_y: 0,
    };
    private readonly _trace = new HeroCameraTrace(this.conf, this._focusDebug, this._collisionDiag);
    private readonly _debugDraw = new HeroCameraDebugDraw(this.conf, this._collisionDebug, this._collisionDiag);
    private _hasLastFinalCameraTarget = false;
    private _hasRenderLookAtFocus = false;
    private _hasLastRenderLookAtTarget = false;
    private _hasPrevFocusDebug = false;
    private _lastScenePerspective: PerspectiveCamera | null = null;
    private _cameraIsDragging = false;
    private _isWheelBound = false;
    private _rootDebugVisible = false;
    private _cameraFolder: FolderApi | null = null;
    private _followFolder: FolderApi | null = null;
    private _collisionFolder: FolderApi | null = null;
    private _collisionDiagFolder: FolderApi | null = null;
    private _focusVerticalCurveControl: CustomBezierControl | null = null;
    private _jumpReturnCurveControl: CustomBezierControl | null = null;
    private _wasCollisionConstrained = false;
    private _collisionResponseActive = false;
    private _collisionResponseIdleT = 0;
    private _collisionAdoptActive = false;
    private _collisionAdoptElapsed = 0;
    private _collisionConstraintHoldT = 0;
    private _wasCollisionTargetConstrained = false;
    private _focusMotionK = 0;
    private _focusMotionInputY = 0;
    private _focusMotionHoldT = 0;
    private _focusLookYOffset = 0;
    private _jumpSignalVelocity = 0;
    private _focusStableYSleep = false;
    private _focusAutoDeadzoneY = 0;
    private _focusStableGapY = 0;
    private _jumpRigOffsetY = 0;
    private _jumpRigEventId = 0;
    private _jumpRideActive = false;
    private _jumpRideReturnHoldT = 0;
    private readonly _jumpCameraDebug = {
        focus_gap: 0,
        target_y: 0,
        offset_y: 0,
        jump_k: 0,
        fall_k: 0,
        return_hold: 0,
    };
    private readonly _jumpSignalDebug = {
        raw_jump_v: 0,
        air_lift_signal_v: 0,
        jump_signal_v: 0,
        jump_motion_k: 0,
    };
    private readonly _orbitInputDebug = {
        yaw_target: 0,
        yaw_anchor: 0,
        yaw_error: 0,
        pitch_target: 0,
        pitch_anchor: 0,
        pitch_error: 0,
    };
    private _debugOrbitActive = false;
    private _remoteControlEnabled = false;
    private _cameraDragStartYaw = 0;
    private _cameraDragStartPitch = 0;
    private _orbitAnchorRadius = 0;
    private _orbitAnchorYaw = 0;
    private _orbitAnchorPitch = 0;
    private _zoomAnchorRadiusTarget: number | null = null;
    private _pinchZoomActive = false;
    private _pinchZoomStartDistance = 0;
    private _pinchZoomStartRadius = 0;
    private _hasOrbitAnchor = false;
    private _hasLastCameraFocus = false;
    private _hasVisualCameraFocus = false;
    private readonly _zoomInputDebug = {
        radius_target: 0,
        radius_anchor: 0,
        wheel_step: 0,
        pinch_step: 0,
        touch_device: 0,
    };

    constructor(
        owner: Group,
        debugFactory: HeroCameraDebugFactory,
    ) {
        this._debugRenderer = new HeroCameraDebugRenderer(debugFactory);
        const loadedConfig = options.Read("confCamera", createHeroCameraConfigDefaults(), true);
        this._applyNormalizedConfig(loadedConfig);
        this._debugRenderer.group.visible = false;
        owner.add(this._debugRenderer.group);
    }

    init() {
        this._bindWheel();
    }

    adoptLegacyJumpSignalConfig(source: unknown) {
        const raw = source && typeof source === "object" ? source as Record<string, unknown> : null;
        if (!raw || raw.legacy_jump_signal_enable !== true || this.conf.jump.signal_enable) {
            return;
        }

        this.conf.jump.signal_enable = true;
        const signalT = Number(raw.jump_t);
        if (Number.isFinite(signalT)) {
            this.conf.jump.signal_t = signalT;
        }
        this._normalizeConfig();
    }

    dispose() {
        this._unbindWheel();
        this._debugRenderer.dispose();
    }

    initRootGUI(rootFolder: FolderApi, context: HeroCameraGuiContext) {
        rootFolder.addButton({ title: "set Camera to Hero" }).on("click", () => {
            this.snapSceneCamera(context.getSceneCamera(), context.getFocusPoint());
        });
        rootFolder.addButton({ title: "set Hero to Camera" }).on("click", () => {
            this.captureSceneCamera(context.getSceneCamera(), context.getFocusPoint());
        });
    }

    initGUI(rootFolder: FolderApi, context: HeroCameraGuiContext) {
        this._normalizeConfig();
        const handles = initHeroCameraGui({
            rootFolder,
            conf: this.conf,
            confConst: this.confConst,
            zoomInputDebug: this._zoomInputDebug,
            orbitInputDebug: this._orbitInputDebug,
            focusDebug: this._focusDebug,
            jumpCameraDebug: this._jumpCameraDebug,
            jumpSignalDebug: this._jumpSignalDebug,
            collisionDebug: this._collisionDebug,
            collisionDiag: this._collisionDiag,
            onCameraChange: () => {
                // refresh сам нормализует конфиг перед сохранением
                this.refresh({
                    save: true,
                    focus: context.getFocusPoint(),
                    debugVisible: true,
                });
            },
            onCameraFold: () => {
                this.setDebugVisible(this._rootDebugVisible);
            },
        });
        this._cameraFolder = handles.cameraFolder;
        this._followFolder = handles.followFolder;
        this._collisionFolder = handles.collisionFolder;
        this._collisionDiagFolder = handles.collisionDiagFolder;
        this._focusVerticalCurveControl = handles.focusVerticalCurveControl;
        this._jumpReturnCurveControl = handles.jumpReturnCurveControl;
        this._syncDiagFolderVisibility();
    }

    // Diagnostics — служебная панель: видна только при включённом collision debug.
    private _syncDiagFolderVisibility() {
        if (this._collisionDiagFolder) {
            this._collisionDiagFolder.hidden = this.conf.debug.collision !== true;
        }
    }

    refresh({
        save = true,
        focus = null,
        debugVisible = false,
        resetCollision = true,
    }: {
        save?: boolean;
        focus?: Vector3 | null;
        debugVisible?: boolean;
        resetCollision?: boolean;
    } = {}) {
        this._normalizeConfig();
        this._focusVerticalCurveControl?.sync();
        this._jumpReturnCurveControl?.sync();
        this._syncDiagFolderVisibility();

        if (save) {
            this._saveConfig();
        }

        this._rootDebugVisible = debugVisible;
        if (resetCollision) {
            this._resetCollisionState();
        }

        if (!this.conf.enable) {
            this._cameraIsDragging = false;
        }

        const showDebug = this._isDebugVisible(debugVisible);
        if (focus) {
            const cameraFocus = this._getCameraFocus(focus);
            this._rawCameraFocus.copy(cameraFocus);
            this._visualCameraFocus.copy(cameraFocus);
            this._lookAtCameraFocus.copy(cameraFocus);
            this._hasVisualCameraFocus = true;
            this._lastCameraFocus.copy(cameraFocus);
            this._hasLastCameraFocus = true;
            const previewBaseOrbit = this._calcOrbitCameraPos(cameraFocus);
            const previewCollisionOrbit = previewBaseOrbit.clone();
            const previewOrbit = (this.orbitPosPhys ?? previewCollisionOrbit).clone();
            const previewFinal = (this.posPhys ?? previewOrbit).clone();
            this._syncDebugPreview({
                rawFocus: cameraFocus.clone(),
                visualFocus: cameraFocus.clone(),
                lookAtFocus: cameraFocus.clone(),
                focus: cameraFocus.clone(),
                camera0: previewBaseOrbit.clone(),
                camera1: previewCollisionOrbit.clone(),
                rayLiftCamera: null,
                rayRawCamera: previewCollisionOrbit.clone(),
                camera2: previewFinal.clone(),
                baseDesired: previewBaseOrbit.clone(),
                collisionOrbit: previewCollisionOrbit.clone(),
                orbitFollow: previewOrbit,
                finalCamera: previewFinal,
                groundMinY: null,
                groundClampPoint: null,
                hasGroundClamp: false,
                hasRayCollision: false,
                collisionEnabled: this.conf.collision.enable,
                samples: [],
                sceneCamera: this._debugRenderer.previewCamera,
                motionSelf: new Vector3(),
                motionWorld: new Vector3(),
                motionTotal: new Vector3(),
            }, showDebug);
        } else {
            this._debugRenderer.setVisible(showDebug);
        }
    }

    setDebugVisible(show: boolean) {
        this._rootDebugVisible = show;
        const visible = this._isDebugVisible(show);
        this._debugRenderer.setVisible(visible);
    }

    applyConfig(source: Partial<HeroCameraConfig> | null | undefined, {
        save = false,
        focus = null,
        debugVisible = false,
    }: {
        save?: boolean;
        focus?: Vector3 | null;
        debugVisible?: boolean;
    } = {}) {
        if (!source) return;
        this._applyNormalizedConfig(source);
        this.refresh({
            save,
            focus,
            debugVisible,
        });
    }

    loadConfigFromOptions({
        focus = null,
        debugVisible = false,
    }: {
        focus?: Vector3 | null;
        debugVisible?: boolean;
    } = {}) {
        const loadedConfig = options.Read("confCamera", createHeroCameraConfigDefaults(), true);
        this._applyNormalizedConfig(loadedConfig);
        this.refresh({
            save: false,
            focus,
            debugVisible,
        });
    }

    setRemoteControlEnabled(enabled: boolean, point: Vector2 | null = null, pointerDown = false) {
        const next = !!enabled && !this.conf.enable;
        const wasRemote = this._remoteControlEnabled;
        this._remoteControlEnabled = next;

        if (wasRemote && !next) {
            this._endCameraDrag(true);
            return;
        }
        if (!next) {
            return;
        }

        if (pointerDown && point && !this._cameraIsDragging) {
            this._beginCameraDrag(point);
        } else if (!pointerDown && this._cameraIsDragging) {
            this._endCameraDrag(true);
        }
    }

    onDown(point: Vector2) {
        if (!this._canUseInput()) return;
        this._beginCameraDrag(point);
    }

    onUp() {
        this._endCameraDrag(true);
    }

    onMove(point: Vector2) {
        if (!this._canUseInput()) return;
        if (!this._cameraIsDragging) {
            return;
        }

        const delta = point.clone().sub(this._cameraDragPoint);

        // Вращение считается от стартового угла drag, чтобы remote-control не терял маленькие delta при переключении Shift.
        this.conf.param.yaw = this._cameraDragStartYaw + delta.x * Math.PI * this.confConst.rotateSpeed;
        this.conf.param.pitch = this._cameraDragStartPitch + delta.y * Math.PI * this.confConst.rotateSpeed;
        this.conf.param.pitch = Math.min(
            this.confConst.pitchMax,
            Math.max(this.confConst.pitchMin, this.conf.param.pitch)
        );
        this._applyCameraConfigGuides();
        if (this._isOrbitInputSmoothingActive()) {
            this._resetCollisionAdoptState();
        } else {
            this._syncOrbitAnchorFromConfig();
        }
    }

    applyOrbitDelta(yawDelta: number, pitchDelta: number, save = false) {
        const safeYaw = Number(yawDelta);
        const safePitch = Number(pitchDelta);
        if (!Number.isFinite(safeYaw) && !Number.isFinite(safePitch)) return;

        this._syncConfigFromEffectiveCamera();
        this.conf.param.yaw += Number.isFinite(safeYaw) ? safeYaw : 0;
        this.conf.param.pitch += Number.isFinite(safePitch) ? safePitch : 0;
        this.conf.param.pitch = Math.min(
            this.confConst.pitchMax,
            Math.max(this.confConst.pitchMin, this.conf.param.pitch)
        );
        this._applyCameraConfigGuides();
        if (this._isOrbitInputSmoothingActive()) {
            this._resetCollisionAdoptState();
        } else {
            this._syncOrbitAnchorFromConfig();
        }
        this._resetCollisionAdoptState();

        if (save) {
            this.refresh({ save: true, resetCollision: false });
        }
    }

    getControlFrame(): HeroMotionControlFrame {
        this._ensureOrbitAnchor();

        const yaw = this._orbitAnchorYaw;
        const pitch = this._orbitAnchorPitch;
        const cosPitch = Math.cos(pitch);
        const sinPitch = Math.sin(pitch);
        this._controlForward.set(-Math.cos(yaw), 0, -Math.sin(yaw)).normalize();
        this._controlRight.set(Math.sin(yaw), 0, -Math.cos(yaw)).normalize();
        this._controlViewForward.set(
            -Math.cos(yaw) * cosPitch,
            -sinPitch,
            -Math.sin(yaw) * cosPitch,
        ).normalize();

        return this._controlFrame;
    }

    private _beginCameraDrag(point: Vector2) {
        this._cameraIsDragging = true;
        this._cameraDragPoint.copy(point);
        this._syncConfigFromEffectiveCamera();
        this._cameraDragStartYaw = this._orbitAnchorYaw;
        this._cameraDragStartPitch = this._orbitAnchorPitch;
        this._resetCollisionAdoptState();
    }

    private _endCameraDrag(save: boolean) {
        if (!this._cameraIsDragging) return;
        this._cameraIsDragging = false;
        if (save) {
            this.refresh({ save: true, resetCollision: false });
        }
    }

    private _canUseInput() {
        return this.conf.enable || this._remoteControlEnabled;
    }

    private _getCameraFocus(focus: Vector3) {
        return this._tmpCameraFocus.copy(focus).add(this.conf.focus_offset);
    }

    private _prepareCameraMotionState(
        motionState: HeroCameraMotionState | null,
        delta: number,
    ) {
        const signalVelocity = this._updateJumpSignalVelocity(motionState, delta);
        if (!motionState) {
            return null;
        }

        const prepared = this._cameraMotionStateWithJumpSignal;
        prepared.selfVelocity.copy(motionState.selfVelocity);
        prepared.worldVelocity.copy(motionState.worldVelocity);
        prepared.totalVelocity.copy(motionState.totalVelocity);
        prepared.jumpRawVelocity = motionState.jumpRawVelocity;
        prepared.airLiftSignalVelocity = motionState.airLiftSignalVelocity;
        prepared.jumpK = motionState.jumpK;
        prepared.doubleJumpK = motionState.doubleJumpK;
        prepared.jumpMotionK = motionState.jumpMotionK;
        prepared.jumpEventId = motionState.jumpEventId;
        prepared.jumpEventAge = motionState.jumpEventAge;
        prepared.jumpEventKind = motionState.jumpEventKind;
        prepared.jumpLiftK = motionState.jumpLiftK;
        prepared.diveK = motionState.diveK;
        prepared.fallK = motionState.fallK;
        prepared.cameraPitchIntent = motionState.cameraPitchIntent;
        prepared.verticalIntent = motionState.verticalIntent;
        prepared.posePitch = motionState.posePitch;

        if (this.conf.jump.signal_enable && signalVelocity > 0.0001) {
            const rawJumpVelocity = Math.max(0, motionState.jumpRawVelocity);
            const baseTotalY = motionState.totalVelocity.y - rawJumpVelocity;
            const signaledTotalY = baseTotalY + signalVelocity;
            prepared.totalVelocity.y = signaledTotalY;
            prepared.selfVelocity.y = Math.max(prepared.selfVelocity.y, Math.max(0, signaledTotalY));
            prepared.worldVelocity.copy(prepared.totalVelocity).sub(prepared.selfVelocity);
            const signalK = MathUtils.clamp(signalVelocity / Math.max(0.001, this.conf.focus.vertical_full_v), 0, 1);
            prepared.jumpMotionK = Math.max(prepared.jumpMotionK, signalK);
        }

        return prepared;
    }

    private _updateJumpSignalVelocity(
        motionState: HeroCameraMotionState | null,
        delta: number,
    ) {
        const rawJumpVelocity = Math.max(0, motionState?.jumpRawVelocity ?? 0);
        const airLiftVelocity = Math.max(0, motionState?.airLiftSignalVelocity ?? 0);
        const target = this.conf.jump.signal_enable
            ? Math.max(rawJumpVelocity, airLiftVelocity)
            : 0;

        if (!this.conf.jump.signal_enable) {
            this._jumpSignalVelocity = 0;
        } else {
            const blend = 1 - Math.exp(-Math.max(0, delta) / Math.max(0.001, this.conf.jump.signal_t));
            this._jumpSignalVelocity += (target - this._jumpSignalVelocity) * MathUtils.clamp(blend, 0, 1);
            if (this._jumpSignalVelocity < 0.0001 && target <= 0.0001) {
                this._jumpSignalVelocity = 0;
            }
        }

        this._jumpSignalDebug.raw_jump_v = Number(rawJumpVelocity.toFixed(4));
        this._jumpSignalDebug.air_lift_signal_v = Number(airLiftVelocity.toFixed(4));
        this._jumpSignalDebug.jump_signal_v = Number(this._jumpSignalVelocity.toFixed(4));
        this._jumpSignalDebug.jump_motion_k = Number((motionState?.jumpMotionK ?? 0).toFixed(4));
        return this._jumpSignalVelocity;
    }

    private _applyCameraConfigGuides() {
        const pitchFloor = this._getPitchFloor();
        this._focusDebug.pitch_floor = Number(pitchFloor.toFixed(4));
    }

    private _getPitchFloor() {
        if (!this.conf.collision.enable || !this.conf.collision.surface_enable) {
            return this.confConst.pitchMin;
        }

        const radius = Math.max(0.001, this._clampRadiusValue(this.conf.radius));
        const requiredY = this.conf.collision.margin
            + this.conf.focus.pitch_clearance
            - this.conf.focus_offset.y;
        const safeRatio = MathUtils.clamp(requiredY / radius, -1, 1);
        return MathUtils.clamp(
            Math.asin(safeRatio),
            this.confConst.pitchMin,
            this.confConst.pitchMax,
        );
    }

    private _updateCameraFocus(
        mesh: MorphMesh,
        heroFocus: Vector3,
        motionState: HeroCameraMotionState | null,
        delta: number,
    ) {
        const rawFocus = this._rawCameraFocus.copy(heroFocus).add(this.conf.focus_offset);
        const selfY = motionState?.selfVelocity.y ?? 0;
        const worldY = motionState?.worldVelocity.y ?? 0;
        const rawTotalY = motionState?.totalVelocity.y ?? (selfY + worldY);
        const groundK = this._getFocusGroundK(mesh, heroFocus);
        // Режим решается ПЕРЕД слоями focus: слои читают готовый _cameraMode.
        this._updateCameraMode(selfY, worldY, groundK, motionState, delta);
        const reactionY = this._getFocusReactionY(selfY, worldY, rawTotalY, motionState);
        const yFollowTime = this._getFocusYFollowTime(selfY, worldY, groundK, motionState);
        const anchorFocus = this._anchorCameraFocus.copy(rawFocus);
        anchorFocus.y = this._getCameraAnchorY(rawFocus.y, rawTotalY, delta);

        if (!this.conf.focus.enable || !this._hasVisualCameraFocus) {
            this._resetCameraAnchorY(rawFocus.y);
            anchorFocus.y = rawFocus.y;
            this._visualCameraFocus.copy(anchorFocus);
            this._hasVisualCameraFocus = true;
            this._resetFocusYStability();
            this._resetFocusMotionDeadband();
            this._focusDebug.motion_deadband_y = 0;
            this._focusDebug.motion_target_y = Number(anchorFocus.y.toFixed(4));
            this._focusDebug.motion_dir = 0;
        } else {
            this._smoothFocusAxis("x", anchorFocus.x, this.conf.focus.xz_t, delta);
            this._smoothFocusAxis("z", anchorFocus.z, this.conf.focus.xz_t, delta);

            const targetY = this._getStableFocusYTarget(anchorFocus.y, selfY, worldY, motionState, delta);
            this._smoothFocusAxis("y", targetY, yFollowTime, delta);
        }

        this._buildLookAtFocus(reactionY, delta);
        this._updateFocusDebug(rawFocus, anchorFocus, this._visualCameraFocus, this._lookAtCameraFocus, selfY, worldY, reactionY, rawTotalY, yFollowTime, groundK, delta);
        return this._visualCameraFocus;
    }

    // worldY (поток/поверхность/скролл) сам по себе НЕ действие: он входит в
    // режим только через медленный фильтр (FLOW_DRIFT). Действие камеры — это
    // фазы jump/dive/fall, verticalIntent и собственная вертикаль selfY.
    private _updateCameraMode(
        selfY: number,
        worldY: number,
        groundK: number,
        motionState: HeroCameraMotionState | null,
        delta: number,
    ) {
        const dt = Math.max(0, delta);
        const explicitPhaseK = Math.max(
            motionState?.jumpK ?? 0,
            motionState?.doubleJumpK ?? 0,
            motionState?.jumpMotionK ?? 0,
            motionState?.diveK ?? 0,
            motionState?.fallK ?? 0,
            Math.abs(motionState?.verticalIntent ?? 0),
        );
        this._meaningfulVerticalK = Math.max(explicitPhaseK, this._getSelfYExplicitK(selfY));

        const flowBlend = 1 - Math.exp(-dt / Math.max(0.001, this.confConst.flowFilterT));
        this._filteredWorldY += (worldY - this._filteredWorldY) * MathUtils.clamp(flowBlend, 0, 1);
        const flowDeadzone = Math.max(this.confConst.flowDeadzoneMin, this.conf.focus.vertical_deadzone * 0.5);
        const flowActive = Math.abs(this._filteredWorldY) > flowDeadzone;

        const wasActive = this._cameraMode === "ACTIVE_VERTICAL";
        const activeNow = wasActive
            ? this._meaningfulVerticalK > this.confConst.modeExitK
            : this._meaningfulVerticalK > this.confConst.modeEnterK;

        let next: HeroCameraMode;
        if (activeNow) {
            next = "ACTIVE_VERTICAL";
        } else if (flowActive) {
            next = "FLOW_DRIFT";
        } else if (this._wasCollisionTargetConstrained) {
            next = "COLLISION_PROTECTED";
        } else if (groundK > 0.5) {
            next = "REST_SURFACE";
        } else {
            next = "REST_AIR";
        }

        // Hold: не дёргать режим чаще, чем раз в modeHoldT; вход в ACTIVE мгновенный.
        if (next !== this._cameraMode) {
            if (next === "ACTIVE_VERTICAL" || this._modeHoldT <= 0) {
                this._cameraMode = next;
                this._modeHoldT = this.confConst.modeHoldT;
            }
        }
        this._modeHoldT = Math.max(0, this._modeHoldT - dt);

        const isRest = this._cameraMode === "REST_SURFACE"
            || this._cameraMode === "REST_AIR"
            || this._cameraMode === "COLLISION_PROTECTED";
        const restBlend = 1 - Math.exp(-dt / Math.max(0.001, this.confConst.restFadeT));
        this._restK += ((isRest ? 1 : 0) - this._restK) * MathUtils.clamp(restBlend, 0, 1);
        this._surfaceRestK += ((this._cameraMode === "REST_SURFACE" ? 1 : 0) - this._surfaceRestK) * MathUtils.clamp(restBlend, 0, 1);
        this._airRestK += ((this._cameraMode === "REST_AIR" ? 1 : 0) - this._airRestK) * MathUtils.clamp(restBlend, 0, 1);

        this._focusDebug.camera_mode = HERO_CAMERA_MODE_NUM[this._cameraMode];
        this._focusDebug.rest_k = Number(this._restK.toFixed(4));
        this._focusDebug.surface_rest_k = Number(this._surfaceRestK.toFixed(4));
        this._focusDebug.air_rest_k = Number(this._airRestK.toFixed(4));
        this._focusDebug.meaningful_vertical_k = Number(this._meaningfulVerticalK.toFixed(4));
        this._focusDebug.filtered_world_y = Number(this._filteredWorldY.toFixed(4));
    }

    private _isRestMode() {
        return this._cameraMode === "REST_SURFACE"
            || this._cameraMode === "REST_AIR"
            || this._cameraMode === "COLLISION_PROTECTED";
    }

    private _getCameraAnchorY(rawY: number, rawTotalY: number, delta: number) {
        const deadzoneY = this._getCameraAnchorDeadzoneY();
        this._focusDebug.anchor_deadzone_y = Number(deadzoneY.toFixed(5));

        if (!this.conf.focus.anchor_enable || !this.conf.focus.stability_enable) {
            this._resetCameraAnchorY(rawY);
            return rawY;
        }

        const dt = Math.max(0, delta);
        if (!this._hasFocusAnchorY || !Number.isFinite(this._focusAnchorY) || dt <= 0) {
            this._resetCameraAnchorY(rawY);
            return rawY;
        }

        const gapY = rawY - this._focusAnchorY;
        if (Math.abs(gapY) > Math.max(0.75, deadzoneY * 24)) {
            this._resetCameraAnchorY(rawY);
            return rawY;
        }

        let nextY = this._focusAnchorY;

        if (Math.abs(gapY) > deadzoneY) {
            const sign = Math.sign(gapY);
            const targetY = rawY - sign * deadzoneY;
            const speedK = MathUtils.clamp(
                Math.abs(rawTotalY) / Math.max(0.001, this.conf.focus.vertical_full_v),
                0,
                1,
            );
            const followT = Math.max(0.018, this.conf.focus.anchor_t * (1 - speedK * 0.55));
            const baseBlend = 1 - Math.exp(-dt / followT);
            nextY += (targetY - this._focusAnchorY) * MathUtils.clamp(baseBlend, 0, 1);
        }

        this._focusAnchorY = nextY;
        this._focusDebug.anchor_gap_y = Number((rawY - this._focusAnchorY).toFixed(5));
        return this._focusAnchorY;
    }

    private _getCameraAnchorDeadzoneY() {
        const adaptiveY = this._getAdaptiveFocusYDeadzone();
        return MathUtils.clamp(adaptiveY * 0.22, 0.0015, 0.025);
    }

    private _resetCameraAnchorY(rawY: number) {
        this._focusAnchorY = rawY;
        this._hasFocusAnchorY = true;
        this._focusDebug.anchor_y = Number(rawY.toFixed(4));
        this._focusDebug.anchor_gap_y = 0;
    }

    private _getStableFocusYTarget(
        rawY: number,
        selfY: number,
        worldY: number,
        motionState: HeroCameraMotionState | null,
        delta: number,
    ) {
        this._focusAutoDeadzoneY = this._getAdaptiveFocusYDeadzone();
        this._focusStableGapY = rawY - this._visualCameraFocus.y;
        this._focusDebug.motion_deadband_y = 0;
        this._focusDebug.motion_target_y = Number(rawY.toFixed(4));
        this._focusDebug.motion_dir = 0;

        if (!this.conf.focus.stability_enable) {
            this._focusStableYSleep = false;
            this._resetFocusMotionDeadband();
            return rawY;
        }

        // Deadband-follow разрешён только режимом: в ACTIVE — от реального
        // действия (+worldY, т.к. падение с потоком реально), в FLOW — от
        // фильтрованного worldY. В REST любые мгновенные K игнорируются.
        let followK = 0;
        if (this._cameraMode === "ACTIVE_VERTICAL") {
            followK = Math.max(this._meaningfulVerticalK, this._getWorldYExplicitK(worldY));
        } else if (this._cameraMode === "FLOW_DRIFT") {
            followK = this._getWorldYExplicitK(this._filteredWorldY);
        }

        if (followK > 0.02) {
            this._focusStableYSleep = false;
            const dirWorldY = this._cameraMode === "FLOW_DRIFT" ? this._filteredWorldY : worldY;
            return this._getMotionDeadbandFocusYTarget(rawY, selfY, dirWorldY, motionState, followK, delta);
        }

        this._resetFocusMotionDeadband();

        const gapAbs = Math.abs(this._focusStableGapY);
        const sleepDeadzone = this._focusAutoDeadzoneY;
        const wakeDeadzone = sleepDeadzone * Math.max(1, this.conf.focus.stability_hysteresis_k);

        if (gapAbs <= sleepDeadzone) {
            this._focusStableYSleep = true;
        } else if (this._focusStableYSleep && gapAbs > wakeDeadzone) {
            this._focusStableYSleep = false;
        }

        // Rest-settle: накопленный после действия gap не замораживается на
        // весь deadzone (до ~7см у земли) — медленно доезжаем к raw, пока gap
        // не станет визуально нулевым, дальше полная фиксация.
        if (this._focusStableYSleep) {
            const settleGap = sleepDeadzone * 0.25;
            return gapAbs > settleGap ? rawY : this._visualCameraFocus.y;
        }

        return rawY;
    }

    private _getSelfYExplicitK(selfY: number) {
        const absY = Math.abs(selfY);
        const deadzone = Math.max(0.002, this.conf.focus.vertical_deadzone * 0.25);
        if (absY <= deadzone) return 0;

        const fullY = Math.max(deadzone + 0.001, this.conf.focus.vertical_full_v);
        return MathUtils.clamp((absY - deadzone) / (fullY - deadzone), 0, 1);
    }

    private _getWorldYExplicitK(worldY: number) {
        const absY = Math.abs(worldY);
        const deadzone = Math.max(0.004, this.conf.focus.vertical_deadzone * 0.35);
        if (absY <= deadzone) return 0;

        const fullY = Math.max(deadzone + 0.001, this.conf.focus.vertical_full_v);
        return MathUtils.clamp((absY - deadzone) / (fullY - deadzone), 0, 1);
    }

    private _getMotionDeadbandFocusYTarget(
        rawY: number,
        selfY: number,
        worldY: number,
        motionState: HeroCameraMotionState | null,
        explicitK: number,
        delta: number,
    ) {
        const deadbandY = this._getMotionDeadbandY(explicitK);
        const gapY = rawY - this._visualCameraFocus.y;
        const dir = this._getMotionDeadbandDirection(gapY, selfY, worldY, motionState, deadbandY, delta);
        let targetY = this._visualCameraFocus.y;

        if (dir !== 0) {
            const desiredEdgeY = rawY - dir * deadbandY;
            if (!Number.isFinite(this._focusMotionTargetY) || this._focusMotionTargetDir !== dir) {
                this._focusMotionTargetY = this._visualCameraFocus.y;
                this._focusMotionTargetDir = dir;
            }

            if (dir > 0) {
                this._focusMotionTargetY = Math.max(this._focusMotionTargetY, desiredEdgeY);
                if (rawY < this._focusMotionTargetY - deadbandY * 2.5) {
                    this._focusMotionTargetY = rawY + deadbandY;
                }
            } else {
                this._focusMotionTargetY = Math.min(this._focusMotionTargetY, desiredEdgeY);
                if (rawY > this._focusMotionTargetY + deadbandY * 2.5) {
                    this._focusMotionTargetY = rawY - deadbandY;
                }
            }
            targetY = this._focusMotionTargetY;
        } else {
            this._focusMotionTargetY = Number.NaN;
            this._focusMotionTargetDir = 0;
        }

        this._focusDebug.motion_deadband_y = Number(deadbandY.toFixed(5));
        this._focusDebug.motion_target_y = Number(targetY.toFixed(4));
        this._focusDebug.motion_dir = dir;
        return targetY;
    }

    private _getMotionDeadbandY(explicitK: number) {
        const phaseK = MathUtils.clamp(explicitK, 0, 1);
        const k = 0.42 - 0.14 * phaseK;
        return MathUtils.clamp(this._focusAutoDeadzoneY * k, 0.0015, 0.035);
    }

    private _getMotionDeadbandDirection(
        gapY: number,
        selfY: number,
        worldY: number,
        motionState: HeroCameraMotionState | null,
        deadbandY: number,
        delta: number,
    ) {
        const phaseDir = this._getExplicitFocusPhaseDirection(selfY, worldY, motionState);
        const holdT = Math.max(0.015, Math.min(0.16, this.conf.focus.vertical_signal_t + this.conf.focus.vertical_hold_t));

        if (phaseDir !== 0) {
            this._focusMotionDir = phaseDir;
            this._focusMotionDirHoldT = holdT;
            return this._focusMotionDir;
        }

        const gapDir = Math.abs(gapY) > deadbandY ? Math.sign(gapY) : 0;
        if (gapDir !== 0) {
            if (this._focusMotionDir === 0 || this._focusMotionDir === gapDir || this._focusMotionDirHoldT <= 0) {
                this._focusMotionDir = gapDir;
                this._focusMotionDirHoldT = holdT;
            } else {
                this._focusMotionDirHoldT = Math.max(0, this._focusMotionDirHoldT - Math.max(0, delta));
            }
            return this._focusMotionDir;
        }

        this._focusMotionDirHoldT = Math.max(0, this._focusMotionDirHoldT - Math.max(0, delta));
        if (this._focusMotionDirHoldT <= 0) {
            this._focusMotionDir = 0;
        }
        return this._focusMotionDir;
    }

    private _getExplicitFocusPhaseDirection(
        selfY: number,
        worldY: number,
        motionState: HeroCameraMotionState | null,
    ) {
        const verticalIntent = motionState?.verticalIntent ?? 0;
        const totalY = selfY + worldY;
        const deadzone = Math.max(0.002, this.conf.focus.vertical_deadzone * 0.25);
        if (totalY > deadzone) return 1;
        if (totalY < -deadzone) return -1;

        const riseK = Math.max(
            motionState?.jumpK ?? 0,
            motionState?.doubleJumpK ?? 0,
            motionState?.jumpMotionK ?? 0,
            Math.max(0, verticalIntent),
        );
        const fallK = Math.max(
            motionState?.diveK ?? 0,
            motionState?.fallK ?? 0,
            Math.max(0, -verticalIntent),
        );

        if (riseK > fallK + 0.03) return 1;
        if (fallK > riseK + 0.03) return -1;
        return 0;
    }

    private _resetFocusMotionDeadband() {
        this._focusMotionDir = 0;
        this._focusMotionDirHoldT = 0;
        this._focusMotionTargetY = Number.NaN;
        this._focusMotionTargetDir = 0;
    }

    private _getAdaptiveFocusYDeadzone() {
        const legacyMin = Math.max(0, this.conf.focus.y_deadzone);
        if (!this.conf.focus.stability_enable) {
            return legacyMin;
        }

        const radius = Math.max(0.001, this._clampRadiusValue(this._orbitAnchorRadius || this.conf.radius));
        const camera = this._lastScenePerspective;
        const fovDeg = camera
            ? (typeof camera.getEffectiveFOV === "function" ? camera.getEffectiveFOV() : camera.fov)
            : 50;
        const documentHeight = typeof document !== "undefined"
            ? document.documentElement?.clientHeight || 0
            : 0;
        const viewportH = typeof window !== "undefined"
            ? Math.max(1, window.innerHeight || documentHeight || 720)
            : Math.max(1, documentHeight || 720);
        const px = Math.max(0, this.conf.focus.stability_px);
        const fovRad = MathUtils.degToRad(Math.max(1, Math.min(175, fovDeg)));
        const worldPerPixel = (2 * Math.tan(fovRad * 0.5) * radius) / viewportH;

        return Math.max(legacyMin, worldPerPixel * px);
    }

    private _resetFocusYStability() {
        this._focusStableYSleep = false;
        this._focusAutoDeadzoneY = 0;
        this._focusStableGapY = 0;
    }

    private _getFocusReactionY(
        selfY: number,
        worldY: number,
        _rawTotalY: number,
        motionState: HeroCameraMotionState | null,
    ) {
        // Debug-поля фаз обновляются всегда, но lookAt-реакция живёт только в
        // ACTIVE_VERTICAL: rest/flow не должны наклонять взгляд от шума.
        this._getFocusExplicitPhaseK(motionState);

        if (this._cameraMode !== "ACTIVE_VERTICAL") {
            return 0;
        }

        return selfY + worldY;
    }

    private _getFocusExplicitPhaseK(motionState: HeroCameraMotionState | null) {
        const verticalIntent = Math.abs(motionState?.verticalIntent ?? 0);
        const jumpK = motionState?.jumpK ?? 0;
        const doubleJumpK = motionState?.doubleJumpK ?? 0;
        const jumpMotionK = motionState?.jumpMotionK ?? 0;
        const diveK = motionState?.diveK ?? 0;
        const fallK = motionState?.fallK ?? 0;
        const explicitK = Math.max(
            verticalIntent,
            jumpK,
            doubleJumpK,
            jumpMotionK,
            diveK,
            fallK,
        );

        this._focusDebug.explicit_k = Number(explicitK.toFixed(4));
        this._focusDebug.vertical_intent = Number(verticalIntent.toFixed(4));
        this._focusDebug.jump_k = Number(jumpK.toFixed(4));
        this._focusDebug.double_jump_k = Number(doubleJumpK.toFixed(4));
        this._focusDebug.jump_motion_k = Number(jumpMotionK.toFixed(4));
        this._focusDebug.dive_k = Number(diveK.toFixed(4));
        this._focusDebug.fall_k = Number(fallK.toFixed(4));

        return explicitK;
    }

    private _smoothFocusAxis(axis: "x" | "y" | "z", target: number, followTime: number, delta: number) {
        const safeTime = Math.max(0, followTime);
        if (safeTime <= 0.000001) {
            this._setFocusAxis(axis, target);
            return;
        }

        const blend = 1 - Math.exp(-Math.max(0, delta) / Math.max(0.001, safeTime));
        const current = this._getFocusAxis(axis);
        this._setFocusAxis(axis, current + (target - current) * MathUtils.clamp(blend, 0, 1));
    }

    private _getFocusAxis(axis: "x" | "y" | "z") {
        if (axis === "x") return this._visualCameraFocus.x;
        if (axis === "y") return this._visualCameraFocus.y;
        return this._visualCameraFocus.z;
    }

    private _setFocusAxis(axis: "x" | "y" | "z", value: number) {
        if (axis === "x") {
            this._visualCameraFocus.x = value;
        } else if (axis === "y") {
            this._visualCameraFocus.y = value;
        } else {
            this._visualCameraFocus.z = value;
        }
    }

    private _getFocusYFollowTime(
        selfY: number,
        worldY: number,
        groundK: number,
        motionState: HeroCameraMotionState | null,
    ) {
        // Тайминг выбирается режимом камеры, а не мгновенными сигналами.
        if (this._cameraMode === "ACTIVE_VERTICAL") {
            const totalY = selfY + worldY;
            const riseK = Math.max(
                motionState?.jumpK ?? 0,
                motionState?.doubleJumpK ?? 0,
                motionState?.jumpMotionK ?? 0,
                Math.max(0, motionState?.verticalIntent ?? 0),
            );
            const fallK = Math.max(
                motionState?.diveK ?? 0,
                motionState?.fallK ?? 0,
                Math.max(0, -(motionState?.verticalIntent ?? 0)),
            );
            const rising = Math.abs(totalY) > 0.0001
                ? totalY >= 0
                : riseK >= fallK;
            return rising
                ? this.conf.focus.rise_y_t
                : this.conf.focus.fall_y_t;
        }
        if (this._cameraMode === "FLOW_DRIFT") {
            return this.conf.focus.world_y_t;
        }
        if (this._cameraMode === "REST_SURFACE" || groundK > 0.5) {
            return this.conf.focus.ground_y_t;
        }
        // REST_AIR / COLLISION_PROTECTED: rest-settle идёт самым медленным таймингом
        return Math.max(this.conf.focus.world_y_t, this.conf.focus.ground_y_t);
    }

    private _getFocusGroundK(mesh: MorphMesh, heroFocus: Vector3) {
        if (!this.conf.collision.enable || !this.conf.collision.surface_enable) {
            return 0;
        }

        const groundH = Math.max(0.001, this.conf.focus.ground_h);
        const surfaceY = this._getSurfaceY(mesh, heroFocus);
        const height = Math.max(0, heroFocus.y - surfaceY);
        return 1 - MathUtils.clamp(height / groundH, 0, 1);
    }

    private _buildLookAtFocus(totalY: number, delta: number) {
        this._lookAtCameraFocus.copy(this._visualCameraFocus);
        if (!this.conf.focus.enable) {
            this._focusMotionK = 0;
            this._focusMotionInputY = 0;
            this._focusMotionHoldT = 0;
            this._focusLookYOffset = 0;
            return;
        }
        this._updateFocusVerticalReaction(totalY, delta);
        this._lookAtCameraFocus.y += this._focusLookYOffset;
    }

    private _updateFocusVerticalReaction(totalY: number, delta: number) {
        const signalT = Math.max(0, this.conf.focus.vertical_signal_t);
        if (signalT <= 0.000001) {
            this._focusMotionInputY = totalY;
        } else {
            const signalBlend = 1 - Math.exp(-Math.max(0, delta) / Math.max(0.001, signalT));
            this._focusMotionInputY += (totalY - this._focusMotionInputY) * MathUtils.clamp(signalBlend, 0, 1);
        }

        const deadzone = Math.max(0, this.conf.focus.vertical_deadzone);
        const fullV = Math.max(deadzone + 0.001, this.conf.focus.vertical_full_v);
        const absY = Math.abs(this._focusMotionInputY);
        const rawTargetK = absY <= deadzone
            ? 0
            : Math.sign(this._focusMotionInputY) * MathUtils.clamp((absY - deadzone) / (fullV - deadzone), 0, 1);
        const rawActive = Math.abs(rawTargetK) > 0.000001;
        const holdTime = Math.max(0, this.conf.focus.vertical_hold_t);
        let targetK = rawTargetK;

        if (rawActive) {
            this._focusMotionHoldT = holdTime;
        } else if (this._focusMotionHoldT > 0.000001) {
            this._focusMotionHoldT = Math.max(0, this._focusMotionHoldT - Math.max(0, delta));
            targetK = this._focusMotionK;
        }

        const isRelease = !rawActive && this._focusMotionHoldT <= 0.000001;
        const followTime = isRelease
            ? this.conf.focus.vertical_release_t
            : this.conf.focus.vertical_t;
        const followT = this._getCurveFollowT(delta, followTime, this.conf.focus.vertical_curve);

        this._focusMotionK += (targetK - this._focusMotionK) * followT;
        if (Math.abs(this._focusMotionK) <= 0.0001) {
            this._focusMotionK = 0;
        }

        const kAbs = Math.abs(this._focusMotionK);
        const rising = this._focusMotionK >= 0;
        this._focusLookYOffset = (rising ? this.conf.focus.rise_focus_y : this.conf.focus.fall_focus_y)
            * kAbs;
    }

    private _updateFocusDebug(
        rawFocus: Vector3,
        anchorFocus: Vector3,
        visualFocus: Vector3,
        lookAtFocus: Vector3,
        selfY: number,
        worldY: number,
        reactionY: number,
        rawTotalY: number,
        yFollowTime: number,
        groundK: number,
        delta: number,
    ) {
        const rawDy = this._hasPrevFocusDebug ? rawFocus.y - this._prevFocusDebugRaw.y : 0;
        const anchorDy = this._hasPrevFocusDebug ? anchorFocus.y - this._prevFocusDebugAnchor.y : 0;
        const visualDy = this._hasPrevFocusDebug ? visualFocus.y - this._prevFocusDebugVisual.y : 0;
        const lookDy = this._hasPrevFocusDebug ? lookAtFocus.y - this._prevFocusDebugLook.y : 0;

        this._focusDebug.raw_y = Number(rawFocus.y.toFixed(4));
        this._focusDebug.anchor_y = Number(anchorFocus.y.toFixed(4));
        this._focusDebug.visual_y = Number(visualFocus.y.toFixed(4));
        this._focusDebug.look_y = Number(lookAtFocus.y.toFixed(4));
        this._focusDebug.focus_d = Number(rawFocus.distanceTo(visualFocus).toFixed(4));
        this._focusDebug.y_t = Number(yFollowTime.toFixed(4));
        this._focusDebug.auto_deadzone_y = Number(this._focusAutoDeadzoneY.toFixed(5));
        this._focusDebug.stable_gap_y = Number(this._focusStableGapY.toFixed(5));
        this._focusDebug.stable_sleep = this._focusStableYSleep ? 1 : 0;
        this._focusDebug.ground_k = Number(groundK.toFixed(4));
        this._focusDebug.motion_y = Number(this._focusMotionInputY.toFixed(4));
        this._focusDebug.motion_raw_y = Number(rawTotalY.toFixed(4));
        this._focusDebug.motion_k = Number(this._focusMotionK.toFixed(4));
        this._focusDebug.motion_hold = Number(this._focusMotionHoldT.toFixed(4));
        this._focusDebug.look_y_offset = Number(this._focusLookYOffset.toFixed(4));
        this._focusDebug.reaction_y = Number(reactionY.toFixed(4));
        this._focusDebug.raw_dy = Number(rawDy.toFixed(5));
        this._focusDebug.anchor_dy = Number(anchorDy.toFixed(5));
        this._focusDebug.visual_dy = Number(visualDy.toFixed(5));
        this._focusDebug.look_dy = Number(lookDy.toFixed(5));
        this._focusDebug.self_y = Number(selfY.toFixed(4));
        this._focusDebug.world_y = Number(worldY.toFixed(4));
        this._focusDebug.pitch_floor = Number(this._getPitchFloor().toFixed(4));

        this._prevFocusDebugRaw.copy(rawFocus);
        this._prevFocusDebugAnchor.copy(anchorFocus);
        this._prevFocusDebugVisual.copy(visualFocus);
        this._prevFocusDebugLook.copy(lookAtFocus);
        this._hasPrevFocusDebug = true;
        this._trace.updateFocusTrace(delta, rawDy, anchorDy, visualDy, lookDy, rawTotalY, reactionY, this._jumpRigOffsetY);
    }

    // Collision/adopt меняет runtime anchor, а не пользовательский conf.
    // Conf синхронизируется с anchor только перед явным ручным вводом камеры.
    private _syncOrbitAnchorFromConfig() {
        this._orbitAnchorRadius = this._clampRadiusValue(this.conf.radius);
        this._orbitAnchorYaw = this.conf.param.yaw;
        this._orbitAnchorPitch = MathUtils.clamp(
            this.conf.param.pitch,
            this.confConst.pitchMin,
            this.confConst.pitchMax,
        );
        this._zoomAnchorRadiusTarget = null;
        this._hasOrbitAnchor = true;
    }

    private _ensureOrbitAnchor() {
        if (!this._hasOrbitAnchor) {
            this._syncOrbitAnchorFromConfig();
        }
    }

    private _syncConfigFromOrbitAnchor() {
        this._ensureOrbitAnchor();
        this.conf.radius = this._orbitAnchorRadius;
        this.conf.param.yaw = this._orbitAnchorYaw;
        this.conf.param.pitch = this._orbitAnchorPitch;
    }

    private _setOrbitAnchorFromPosition(focus: Vector3, cameraPos: Vector3) {
        const toCamera = this._tmpOrbitRead.copy(cameraPos).sub(focus);
        const radius = this._clampRadiusValue(toCamera.length());
        if (radius <= 0.000001) {
            return;
        }

        const horizontal = Math.hypot(toCamera.x, toCamera.z);
        this._orbitAnchorRadius = radius;
        this._orbitAnchorYaw = Math.atan2(toCamera.z, toCamera.x);
        this._orbitAnchorPitch = MathUtils.clamp(
            Math.atan2(toCamera.y, Math.max(0.000001, horizontal)),
            this.confConst.pitchMin,
            this.confConst.pitchMax,
        );
        this._hasOrbitAnchor = true;
    }

    private _syncConfigFromEffectiveCamera() {
        if (this._hasLastCameraFocus) {
            const cameraPos = this.orbitPosPhys ?? this.posPhys ?? null;
            if (cameraPos) {
                this._setOrbitAnchorFromPosition(this._lastCameraFocus, cameraPos);
            } else {
                this._ensureOrbitAnchor();
            }
        } else {
            this._ensureOrbitAnchor();
        }
        this._syncConfigFromOrbitAnchor();
    }

    private _calcOrbitAnchorCameraPos(focus: Vector3) {
        this._ensureOrbitAnchor();
        const radius = this._clampRadiusValue(this._orbitAnchorRadius);
        // Результат живёт весь update() как baseOrbitDesired — свой буфер, не скратч солвера
        return this._collisionSolver.calcOrbitCameraPos(
            focus,
            this._orbitAnchorPitch,
            this._orbitAnchorYaw,
            radius,
            this._baseOrbitDesired,
        );
    }

    private _updateOrbitInputSmoothing(delta: number) {
        this._ensureOrbitAnchor();
        if (!this._isOrbitInputSmoothingActive()) {
            this._updateOrbitInputDebug();
            return;
        }

        this._orbitAnchorYaw = this._smoothAngle(
            this._orbitAnchorYaw,
            this.conf.param.yaw,
            Math.max(0, delta),
            this.conf.orbit_input.yaw_t,
            this.conf.orbit_input.yaw_max_speed,
        );
        this._orbitAnchorPitch = this._smoothScalar(
            this._orbitAnchorPitch,
            MathUtils.clamp(this.conf.param.pitch, this.confConst.pitchMin, this.confConst.pitchMax),
            Math.max(0, delta),
            this.conf.orbit_input.pitch_t,
            this.conf.orbit_input.pitch_max_speed,
        );
        this._updateOrbitInputDebug();
    }

    private _isOrbitInputSmoothingActive() {
        if (!this.conf.orbit_input.enable) {
            return false;
        }

        const touchDevice = this._isTouchDevice();
        const mode = this.conf.orbit_input.mode;
        if (mode === "TOUCH_ONLY") return touchDevice;
        if (mode === "DESKTOP_ONLY") return !touchDevice;
        return true;
    }

    private _isTouchDevice() {
        if (typeof navigator !== "undefined" && Number(navigator.maxTouchPoints) > 0) {
            return true;
        }
        if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
            return window.matchMedia("(pointer: coarse)").matches;
        }
        return false;
    }

    private _updateOrbitInputDebug() {
        this._orbitInputDebug.yaw_target = this.conf.param.yaw;
        this._orbitInputDebug.yaw_anchor = this._orbitAnchorYaw;
        this._orbitInputDebug.yaw_error = this._angleDiff(this.conf.param.yaw, this._orbitAnchorYaw);
        this._orbitInputDebug.pitch_target = this.conf.param.pitch;
        this._orbitInputDebug.pitch_anchor = this._orbitAnchorPitch;
        this._orbitInputDebug.pitch_error = this.conf.param.pitch - this._orbitAnchorPitch;
    }

    private _smoothAngle(current: number, target: number, delta: number, followTime: number, maxSpeed: number) {
        const diff = this._angleDiff(target, current);
        return current + this._smoothDelta(diff, delta, followTime, maxSpeed);
    }

    private _angleDiff(target: number, current: number) {
        let diff = target - current;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        return diff;
    }

    private _smoothScalar(current: number, target: number, delta: number, followTime: number, maxSpeed: number) {
        return current + this._smoothDelta(target - current, delta, followTime, maxSpeed);
    }

    private _smoothDelta(diff: number, delta: number, followTime: number, maxSpeed: number) {
        if (Math.abs(diff) <= 0.000001) {
            return 0;
        }

        const safeDelta = Math.max(0, delta);
        const t = Math.max(0, this._readNumber(followTime, 0));
        let step = t <= 0.000001
            ? diff
            : diff * (1 - Math.exp(-safeDelta / Math.max(0.001, t)));
        const speed = Math.max(0, this._readNumber(maxSpeed, 0));
        if (speed > 0 && safeDelta > 0) {
            const maxStep = speed * safeDelta;
            step = MathUtils.clamp(step, -maxStep, maxStep);
        }
        return step;
    }

    // Jump grip rides the real focus lag caused by a jump. It does not keep an
    // event baseline, so double jumps cannot reuse a stale start height.
    private _updateJumpRigOffset(motionState: HeroCameraMotionState | null, delta: number) {
        this._jumpRigOffset.set(0, 0, 0);

        if (!this.conf.jump.enable) {
            this._resetJumpRig();
            return;
        }

        const rawY = this._rawCameraFocus.y;
        const eventId = motionState?.jumpEventId ?? 0;
        const visualJumpK = MathUtils.clamp(
            Math.max(motionState?.jumpK ?? 0, motionState?.doubleJumpK ?? 0),
            0,
            1,
        );
        const jumpK = MathUtils.clamp(motionState?.jumpMotionK ?? visualJumpK, 0, 1);
        const fallGripEnabled = this.conf.jump.fall_enable === true;
        const actualFallK = fallGripEnabled
            ? this._getActualFallGripK(motionState)
            : 0;
        const newJumpEvent = eventId > 0 && eventId !== this._jumpRigEventId;
        const rawFocusGapY = rawY - this._visualCameraFocus.y;
        const focusGapY = Math.max(0, rawFocusGapY);
        const fallFocusGapY = Math.max(0, -rawFocusGapY);
        const actualFallActive = actualFallK > 0.05;
        const jumpPhaseActive = !actualFallActive
            && (jumpK > 0.0001 || (motionState?.jumpEventAge ?? Infinity) <= 0.05);
        // fall-grip включается только от реальной fall-фазы в ACTIVE_VERTICAL.
        // Раньше триггером был любой gap raw↔visual (>0.0001) — stable sleep
        // легитимно держит gap до deadzone (~7см у земли), и grip тянул камеру
        // вниз у стоящей птицы. Gap остаётся только в амплитуде.
        const fallPhaseActive = fallGripEnabled
            && !jumpPhaseActive
            && actualFallActive
            && this._cameraMode === "ACTIVE_VERTICAL";

        if (newJumpEvent || (jumpPhaseActive && focusGapY > 0.0001)) {
            this._jumpRigEventId = eventId;
            this._jumpRideActive = true;
            this._jumpRideReturnHoldT = 0;
        } else if (fallPhaseActive) {
            this._jumpRideActive = true;
            this._jumpRideReturnHoldT = 0;
        } else if (this._jumpRideActive || Math.abs(this._jumpRigOffsetY) > 0.0001) {
            this._jumpRideReturnHoldT += Math.max(0, delta);
        }

        const returnHoldT = Math.max(0, this.conf.jump.return_hold_t);
        const holdingReturn = !jumpPhaseActive
            && !fallPhaseActive
            && this._jumpRideActive
            && this._jumpRigOffsetY > 0.0001
            && this._jumpRideReturnHoldT < returnHoldT;
        let gripMode: "jump" | "fall" | "return" = "return";
        let targetY = holdingReturn ? this._jumpRigOffsetY : 0;
        if (jumpPhaseActive) {
            gripMode = "jump";
            targetY = this._limitJumpRigY(focusGapY * Math.max(0, this.conf.jump.follow_k) * jumpK);
        } else if (fallPhaseActive) {
            gripMode = "fall";
            const fallFollowK = Math.max(0, this.conf.jump.fall_follow_k);
            const fallGapTargetY = fallFocusGapY * fallFollowK;
            const fallPhaseTargetY = this.conf.jump.fall_y_max * MathUtils.clamp(actualFallK * fallFollowK, 0, 1);
            targetY = -this._limitFallRigY(Math.max(fallGapTargetY, fallPhaseTargetY));
        }

        this._smoothJumpRideOffset(targetY, delta, gripMode);

        if (!jumpPhaseActive && !fallPhaseActive && !holdingReturn && Math.abs(targetY) <= 0.0001 && Math.abs(this._jumpRigOffsetY) <= 0.0001) {
            this._jumpRideActive = false;
            this._jumpRigOffsetY = 0;
            this._jumpRideReturnHoldT = 0;
        }

        this._jumpRigOffset.set(0, this._jumpRigOffsetY, 0);
        this._jumpCameraDebug.focus_gap = focusGapY;
        this._jumpCameraDebug.target_y = targetY;
        this._jumpCameraDebug.offset_y = this._jumpRigOffsetY;
        this._jumpCameraDebug.jump_k = jumpK;
        this._jumpCameraDebug.fall_k = actualFallK;
        this._jumpCameraDebug.return_hold = this._jumpRideReturnHoldT;
    }

    private _getActualFallGripK(motionState: HeroCameraMotionState | null) {
        const velocityY = motionState?.totalVelocity.y
            ?? ((motionState?.selfVelocity.y ?? 0) + (motionState?.worldVelocity.y ?? 0));
        const fallVelocity = Math.max(0, -velocityY);
        const deadzone = Math.min(Math.max(0, this.conf.focus.vertical_deadzone), 0.02);
        const fullV = Math.max(deadzone + 0.001, this.conf.focus.vertical_full_v);
        const velocityK = fallVelocity <= deadzone
            ? 0
            : MathUtils.clamp((fallVelocity - deadzone) / (fullV - deadzone), 0, 1);
        return MathUtils.clamp(Math.max(motionState?.fallK ?? 0, velocityK), 0, 1);
    }

    private _smoothJumpRideOffset(targetY: number, delta: number, gripMode: "jump" | "fall" | "return") {
        const signSwitchToFall = gripMode === "fall"
            && targetY < -0.0001
            && this._jumpRigOffsetY > 0.0001;
        const signSwitchToJump = gripMode === "jump"
            && targetY > 0.0001
            && this._jumpRigOffsetY < -0.0001;
        const movingAwayFromRest = Math.abs(targetY) > Math.abs(this._jumpRigOffsetY)
            || signSwitchToFall
            || signSwitchToJump;
        const smoothTime = this._getJumpRideSmoothTime(targetY, movingAwayFromRest, gripMode);
        const blend = movingAwayFromRest
            ? (smoothTime <= 0.000001
                ? 1
                : 1 - Math.exp(-Math.max(0, delta) / Math.max(0.001, smoothTime)))
            : this._getCurveFollowT(delta, smoothTime, this.conf.jump.return_curve);
        this._jumpRigOffsetY += (targetY - this._jumpRigOffsetY) * MathUtils.clamp(blend, 0, 1);
        if (Math.abs(this._jumpRigOffsetY) <= 0.0001 && Math.abs(targetY) <= 0.0001) {
            this._jumpRigOffsetY = 0;
        }
    }

    private _getJumpRideSmoothTime(targetY: number, movingAwayFromRest: boolean, gripMode: "jump" | "fall" | "return") {
        if (movingAwayFromRest) {
            return gripMode === "fall"
                ? this.conf.jump.fall_in_t
                : this.conf.jump.in_t;
        }
        return (targetY < -0.0001 || this._jumpRigOffsetY < -0.0001)
            ? this.conf.jump.fall_return_t
            : this.conf.jump.return_t;
    }

    private _limitJumpRigY(value: number) {
        const yMax = Math.max(0, this.conf.jump.y_max);
        if (yMax <= 0.000001) return 0;
        return Math.min(yMax, Math.max(0, value));
    }

    private _limitFallRigY(value: number) {
        const yMax = Math.max(0, this.conf.jump.fall_y_max);
        if (yMax <= 0.000001) return 0;
        return Math.min(yMax, Math.max(0, value));
    }

    private _resetJumpRig() {
        this._jumpRigOffsetY = 0;
        this._jumpRigEventId = 0;
        this._jumpRideActive = false;
        this._jumpRideReturnHoldT = 0;
        this._jumpCameraDebug.focus_gap = 0;
        this._jumpCameraDebug.target_y = 0;
        this._jumpCameraDebug.offset_y = 0;
        this._jumpCameraDebug.jump_k = 0;
        this._jumpCameraDebug.fall_k = 0;
        this._jumpCameraDebug.return_hold = 0;
    }

    private _updateOrbitAnchorRadius(delta: number) {
        this._ensureOrbitAnchor();
        this._updateZoomInputDebug();
        if (this._zoomAnchorRadiusTarget == null) {
            return;
        }

        const targetRadius = this._clampRadiusValue(this._zoomAnchorRadiusTarget);
        const zoomTime = Math.max(0, this._readNumber(this.conf.zoom_t, 0));
        if (zoomTime <= 0.000001) {
            this._orbitAnchorRadius = targetRadius;
            this._zoomAnchorRadiusTarget = null;
            return;
        }

        const blend = 1 - Math.exp(-Math.max(0, delta) / Math.max(0.001, zoomTime));
        this._orbitAnchorRadius += (targetRadius - this._orbitAnchorRadius) * MathUtils.clamp(blend, 0, 1);
        if (Math.abs(targetRadius - this._orbitAnchorRadius) <= 0.0001) {
            this._orbitAnchorRadius = targetRadius;
            this._zoomAnchorRadiusTarget = null;
        }
        this._updateZoomInputDebug();
    }

    private _setZoomRadiusTarget(radius: number) {
        this._ensureOrbitAnchor();
        const target = Math.min(this._getRadiusMax(), Math.max(this._getRadiusMin(), radius));
        this.conf.radius = target;
        this._zoomAnchorRadiusTarget = target;
        this._updateZoomInputDebug();
        try {
            (this._followFolder as any)?.refresh?.();
        } catch (_) {
            // noop
        }
    }

    private _getZoomRadiusTarget() {
        return this._zoomAnchorRadiusTarget ?? this.conf.radius;
    }

    private _updateZoomInputDebug() {
        this._zoomInputDebug.radius_target = this._getZoomRadiusTarget();
        this._zoomInputDebug.radius_anchor = this._orbitAnchorRadius;
        this._zoomInputDebug.touch_device = this._isTouchDevice() ? 1 : 0;
    }

    private _applyDebugOrbit(camera: Camera, focus: Vector3, lookAtFocus = focus) {
        if (!this._debugOrbitActive) {
            this._debugOrbitActive = true;
            this._debugOrbitOffset.copy(camera.position).sub(focus);
        } else {
            const cameraWasMovedExternally = camera.position.distanceToSquared(this._debugOrbitLastCamera) > 0.000001;
            if (cameraWasMovedExternally) {
                this._debugOrbitOffset.copy(camera.position).sub(focus);
            }
        }

        if (this._debugOrbitOffset.lengthSq() <= 0.000001) {
            this._debugOrbitOffset.copy(this._calcOrbitCameraPos(focus)).sub(focus);
        }
        camera.position.copy(focus).add(this._debugOrbitOffset);
        camera.lookAt(lookAtFocus);
        this._debugOrbitLastCamera.copy(camera.position);
    }

    private _resetDebugOrbitState() {
        this._debugOrbitActive = false;
    }

    snapSceneCamera(camera: PerspectiveCamera, focus: Vector3) {
        camera.zoom = 1;
        const cameraFocus = this._getCameraFocus(focus);
        const posCamera = this.posPhys ?? this.pos ?? this._calcOrbitCameraPos(cameraFocus);
        camera.position.copy(posCamera);
        camera.lookAt(cameraFocus);
    }

    captureSceneCamera(camera: PerspectiveCamera, focus: Vector3) {
        const cameraFocus = this._getCameraFocus(focus);
        this._adoptSceneCamera(camera, cameraFocus);
        this.refresh({
            save: true,
            focus,
            debugVisible: this._rootDebugVisible,
        });
    }

    update(
        mesh: MorphMesh,
        camera: Camera,
        delta: number,
        focus: Vector3,
        motionState: HeroCameraMotionState | null,
        debugVisible: boolean
    ) {
        if (camera instanceof PerspectiveCamera) {
            this._lastScenePerspective = camera;
        }
        const cameraMotionState = this._prepareCameraMotionState(motionState, delta);
        this._updateCameraFocus(mesh, focus, cameraMotionState, delta);
        this._updateJumpRigOffset(cameraMotionState, delta);
        const rawCameraFocus = this._rawCameraFocus;
        const cameraFocus = this._visualCameraFocus;
        const lookAtFocus = this._lookAtCameraFocus;
        this._lastCameraFocus.copy(cameraFocus);
        this._hasLastCameraFocus = true;
        this._updateOrbitAnchorRadius(delta);
        this._updateOrbitInputSmoothing(delta);
        const baseOrbitDesired = this._calcOrbitAnchorCameraPos(cameraFocus);
        const baseOrbitTarget = this._applyCollisionToOrbit(mesh, cameraFocus, baseOrbitDesired, focus);
        const baseOrbitConstrained = baseOrbitTarget.distanceToSquared(baseOrbitDesired) > 0.000001;
        if (!this.orbitPosPhys) {
            this.orbitPosPhys = baseOrbitTarget.clone();
        }
        if (!this.posPhys) {
            this.posPhys = baseOrbitTarget.clone();
        }

        this.orbitPosPhys.copy(baseOrbitTarget);
        this._applyCollisionToOrbitState(mesh, cameraFocus, this.orbitPosPhys, focus);
        const orbitTarget = this._tmpOrbitTarget.copy(this.orbitPosPhys);

        let groundMinY: number | null = null;
        let hasGroundClamp = false;
        let hasRayCollision = false;
        let collisionConstrained = false;
        let collisionLift = 0;
        const collisionDebugExpanded = this._isCollisionDebugVisible();
        let camera1 = orbitTarget;
        let rayLiftCamera: Vector3 | null = null;
        let rayRawCamera = orbitTarget;
        let rawCollisionTarget = orbitTarget;
        let camera2 = orbitTarget;

        if (this.conf.collision.enable) {
            this._resetCollisionRayDebug();
            const groundTarget = this._tmpGroundCamera.copy(orbitTarget);
            if (this.conf.collision.surface_enable) {
                hasGroundClamp = this._resolveGroundCollisionTarget(mesh, cameraFocus, orbitTarget, groundTarget, focus);
            }
            camera1 = groundTarget;

            const desiredCollisionTarget = this._tmpCollisionDesired.copy(groundTarget);
            const collisionTarget = this._tmpCollisionTarget.copy(groundTarget);
            if (this.conf.collision.ray_enable) {
                const rayResult = this._resolveRayCollisionTarget(
                    mesh,
                    cameraFocus,
                    desiredCollisionTarget,
                    collisionTarget,
                    collisionDebugExpanded,
                    focus,
                );
                hasRayCollision = rayResult.hasCollision;
                rayLiftCamera = rayResult.hasLift ? this._collisionSolver.getRayLiftCamera() : null;
            }
            this._tmpRayCameraRaw.copy(collisionTarget);
            rayRawCamera = this._tmpRayCameraRaw;
            this._clampCameraRadius(cameraFocus, collisionTarget);
            if (this.conf.collision.surface_enable) {
                hasGroundClamp = this._resolveGroundCollisionTarget(mesh, cameraFocus, collisionTarget, collisionTarget, focus) || hasGroundClamp;
            }
            rawCollisionTarget = this._tmpCollisionRawTarget.copy(collisionTarget);
            const solverConstrained = baseOrbitConstrained || hasGroundClamp || hasRayCollision;
            const constrained = this._applyCollisionConstraintHold(solverConstrained, delta);
            collisionConstrained = constrained;
            this._smoothCollisionTarget(mesh, cameraFocus, collisionTarget, constrained, delta, focus);
            camera2 = collisionTarget;

            groundMinY = this._getGroundMinY(mesh, collisionTarget);
            orbitTarget.copy(collisionTarget);
            collisionLift = hasGroundClamp ? Math.max(0, groundTarget.y - this.orbitPosPhys.y) : 0;
            if (constrained) {
                const adoptFrom = baseOrbitConstrained ? baseOrbitDesired : this.orbitPosPhys;
                const adoptTarget = baseOrbitConstrained
                    ? baseOrbitTarget
                    : this._tmpCollisionAdoptTarget.copy(collisionTarget);
                this._adoptCollisionOrbitState(mesh, cameraFocus, adoptFrom, adoptTarget, delta, focus);
            } else {
                this._resetCollisionAdoptState();
            }
            this._stabilizeFinalCameraVelocityOnCollisionRelease(collisionTarget, constrained);
            this._applyFinalCameraFlow(collisionTarget, delta);
            groundMinY = this._getGroundMinY(mesh, collisionTarget);
            this._wasCollisionConstrained = constrained || this.posPhys.distanceToSquared(collisionTarget) > 0.000001;
            this._wasCollisionTargetConstrained = constrained;
        } else {
            this._collisionSolver.samples.length = 0;
            this._resetCollisionRayDebug();
            this._resetCollisionResponseState();
            this._resetCollisionAdoptState();
            this._applyFinalCameraFlow(orbitTarget, delta);
            this._wasCollisionConstrained = false;
            this._wasCollisionTargetConstrained = false;
        }

        const renderCameraPos = this._jumpRigCameraPos.copy(this.posPhys).add(this._jumpRigOffset);
        const renderLookAtBase = this._updateRenderLookAtFocus(lookAtFocus, delta);
        const renderLookAt = this._jumpRigLookAt.copy(renderLookAtBase).add(this._jumpRigOffset);
        // look_lock: вертикальный flow-lag позиции камеры переносится на lookAt,
        // чтобы оба конца view-вектора двигались одним таймингом и вертикальное
        // движение героя не превращалось в pitch-клевок.
        renderLookAt.y += this._getLookFlowLagY();
        this._trace.updateFrameTrace(renderCameraPos, renderLookAt, delta, this._jumpRigOffsetY);
        this.pos.copy(renderCameraPos);
        this._debugDraw.updateCollisionDebug({
            focus: cameraFocus,
            camera0: baseOrbitDesired,
            camera1,
            rayLiftCamera,
            rayRawCamera,
            camera2,
            cameraPos: this.posPhys,
            groundMinY,
            requiredMinY: groundMinY,
            collisionOrbit: baseOrbitTarget,
            baseDesired: baseOrbitDesired,
            collisionLift,
            collisionMargin: this._getCollisionMargin(),
        });
        this._debugDraw.updateCollisionDiag({
            focus: renderLookAt,
            rawTarget: rawCollisionTarget,
            responseTarget: camera2,
            finalCamera: renderCameraPos,
            constrained: collisionConstrained,
            solverConstrained: baseOrbitConstrained || hasGroundClamp || hasRayCollision,
            baseOrbitConstrained,
            hasGroundClamp,
            hasRayCollision,
            constraintHoldT: this._collisionConstraintHoldT,
        });

        // Debug-preview state с клонами строится только при видимом debug:
        // в обычном runtime это убирает ~20 аллокаций Vector3 каждый кадр.
        if (this._isDebugVisible(debugVisible)) {
            this._syncDebugPreview({
                rawFocus: rawCameraFocus.clone(),
                visualFocus: cameraFocus.clone(),
                lookAtFocus: renderLookAt.clone(),
                focus: cameraFocus.clone(),
                camera0: baseOrbitDesired.clone(),
                camera1: camera1.clone(),
                rayLiftCamera: rayLiftCamera?.clone() ?? null,
                rayRawCamera: rayRawCamera.clone(),
                camera2: camera2.clone(),
                baseDesired: baseOrbitDesired.clone(),
                collisionOrbit: baseOrbitTarget.clone(),
                orbitFollow: this.orbitPosPhys.clone(),
                finalCamera: renderCameraPos.clone(),
                groundMinY,
                groundClampPoint: groundMinY !== null
                    ? new Vector3(camera2.x, groundMinY, camera2.z)
                    : null,
                hasGroundClamp,
                hasRayCollision,
                collisionEnabled: this.conf.collision.enable,
                samples: this._collisionSolver.samples,
                sceneCamera: camera,
                motionSelf: (cameraMotionState?.selfVelocity ?? new Vector3()).clone(),
                motionWorld: (cameraMotionState?.worldVelocity ?? new Vector3()).clone(),
                motionTotal: (cameraMotionState?.totalVelocity ?? new Vector3()).clone(),
            }, true);
        } else {
            this._debugRenderer.setVisible(false);
        }

        if (!this.conf.enable) {
            if (this._isDebugVisible(debugVisible)) {
                this._applyDebugOrbit(camera, cameraFocus, renderLookAt);
            } else {
                this._resetRenderLookAtFocus();
                this._resetDebugOrbitState();
            }
            return;
        }
        this._resetDebugOrbitState();
        camera.position.copy(renderCameraPos);
        camera.lookAt(renderLookAt);
    }

    private _normalizeConfig() {
        this._applyNormalizedConfig(this.conf);
    }

    private _applyNormalizedConfig(source: unknown) {
        applyHeroCameraConfig(this.conf, source, {
            radiusMin: this.confConst.radiusMin,
            radiusMax: this.confConst.radiusMax,
            pitchMin: this.confConst.pitchMin,
            pitchMax: this.confConst.pitchMax,
        });

        this._applyCameraConfigGuides();
        this._syncOrbitAnchorFromConfig();
    }

    private _readNumber(value: unknown, fallback: number) {
        const n = Number(value);
        return Number.isFinite(n) ? n : fallback;
    }

    private _bindWheel() {
        if (this._isWheelBound) return;
        this._isWheelBound = true;
        window.addEventListener("wheel", this._onWheelCamera, { passive: false });
        window.addEventListener("touchstart", this._onTouchStartCamera, { passive: false, capture: true });
        window.addEventListener("touchmove", this._onTouchMoveCamera, { passive: false, capture: true });
        window.addEventListener("touchend", this._onTouchEndCamera, true);
        window.addEventListener("touchcancel", this._onTouchEndCamera, true);
    }

    private _unbindWheel() {
        if (!this._isWheelBound) return;
        this._isWheelBound = false;
        window.removeEventListener("wheel", this._onWheelCamera);
        window.removeEventListener("touchstart", this._onTouchStartCamera, true);
        window.removeEventListener("touchmove", this._onTouchMoveCamera, true);
        window.removeEventListener("touchend", this._onTouchEndCamera, true);
        window.removeEventListener("touchcancel", this._onTouchEndCamera, true);
    }

    private readonly _onWheelCamera = (event: WheelEvent) => {
        if (!this._canUseInput()) return;
        if (options.isGuiTarget(event.target)) return;

        // Во время движения герой удерживает Shift, и часть браузеров
        // перекидывает wheel из deltaY в deltaX. Берём доминирующую ось,
        // чтобы zoom камеры продолжал работать в движении.
        const rawDelta = Math.abs(event.deltaY) >= Math.abs(event.deltaX)
            ? event.deltaY
            : event.deltaX;
        const rawPixelDelta = rawDelta * this._getWheelDeltaPixelScale(event);
        const wheelStep = MathUtils.clamp(rawPixelDelta / 100, -1, 1);
        if (Math.abs(wheelStep) <= 0.000001) return;

        this._ensureOrbitAnchor();
        const next = this._getZoomRadiusTarget() + wheelStep * Math.max(0, this.conf.zoom_input.sensitivity);
        this._zoomInputDebug.wheel_step = Number(wheelStep.toFixed(4));
        this._zoomInputDebug.pinch_step = 0;
        this._setZoomRadiusTarget(next);
        event.preventDefault();
    };

    private readonly _onTouchStartCamera = (event: TouchEvent) => {
        if (!this._canUseInput()) return;
        if (options.isGuiTarget(event.target)) return;
        if (event.touches.length < 2) return;

        const distance = this._getTouchDistance(event);
        if (distance <= 1) return;
        this._beginPinchZoom(distance);
        this._consumeTouchZoomEvent(event);
    };

    private readonly _onTouchMoveCamera = (event: TouchEvent) => {
        if (!this._canUseInput()) return;
        if (options.isGuiTarget(event.target)) return;
        if (event.touches.length < 2) {
            this._endPinchZoom();
            return;
        }

        const distance = this._getTouchDistance(event);
        if (distance <= 1) return;
        if (!this._pinchZoomActive) {
            this._beginPinchZoom(distance);
        }

        const ratio = distance / Math.max(1, this._pinchZoomStartDistance);
        const pinchStep = -Math.log(Math.max(0.001, ratio));
        const next = this._pinchZoomStartRadius
            + pinchStep
            * Math.max(0, this.conf.zoom_input.sensitivity)
            * Math.max(0, this.conf.zoom_input.pinch_k);
        this._zoomInputDebug.wheel_step = 0;
        this._zoomInputDebug.pinch_step = Number(pinchStep.toFixed(4));
        this._setZoomRadiusTarget(next);
        this._consumeTouchZoomEvent(event);
    };

    private readonly _onTouchEndCamera = (event: TouchEvent) => {
        if (event.touches.length < 2) {
            this._endPinchZoom();
        }
    };

    private _beginPinchZoom(distance: number) {
        this._ensureOrbitAnchor();
        this._pinchZoomActive = true;
        this._pinchZoomStartDistance = distance;
        this._pinchZoomStartRadius = this._getZoomRadiusTarget();
        this._cameraIsDragging = false;
        this._zoomInputDebug.pinch_step = 0;
    }

    private _endPinchZoom() {
        this._pinchZoomActive = false;
        this._pinchZoomStartDistance = 0;
        this._pinchZoomStartRadius = 0;
    }

    private _getTouchDistance(event: TouchEvent) {
        const a = event.touches[0];
        const b = event.touches[1];
        if (!a || !b) return 0;
        return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    }

    private _consumeTouchZoomEvent(event: TouchEvent) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation?.();
    }

    private _getWheelDeltaPixelScale(event: WheelEvent) {
        if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) return 16;
        if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) {
            return typeof window !== "undefined" ? Math.max(1, window.innerHeight) : 800;
        }
        return 1;
    }

    private _syncDebugPreview(state: HeroCameraDebugState, show: boolean) {
        this._debugRenderer.sync(state, {
            show,
            conf: this.conf,
            collisionDebugVisible: this._isCollisionDebugVisible(),
            radiusMin: this._getRadiusMin(),
            radiusMax: this._getRadiusMax(),
            motionVectorDrawScale: this._motionVectorDrawScale,
            lastScenePerspective: this._lastScenePerspective,
        });
    }

    private _isDebugVisible(_rootVisible = this._rootDebugVisible) {
        return this.conf.debug.camera === true
            || this.conf.debug.follow === true
            || this.conf.debug.focus === true
            || this._isCollisionDebugVisible();
    }

    private _isCollisionDebugVisible() {
        if (this.conf.debug.collision !== true) {
            return false;
        }

        const debugDrawMode = this.conf.collision.debug_draw_mode as HeroCameraDebugDrawMode;
        if (debugDrawMode === "PANEL_ONLY") {
            return false;
        }
        if (debugDrawMode === "WORLD_WHEN_CAMERA_OFF" && this.conf.enable) {
            return false;
        }
        return true;
    }

    private _calcOrbitCameraPos(
        focus: Vector3,
        pitch = this.conf.param.pitch,
        yaw = this.conf.param.yaw,
        radius = this.conf.radius,
    ) {
        return this._collisionSolver.calcOrbitCameraPos(focus, pitch, yaw, radius);
    }

    private _clampRadiusValue(radius: number) {
        return this._collisionSolver.clampRadiusValue(radius);
    }

    private _getRadiusMin() {
        return this._collisionSolver.getRadiusMin();
    }

    private _getRadiusMax() {
        return this._collisionSolver.getRadiusMax();
    }

    private _clampCameraRadius(focus: Vector3, cameraPos: Vector3) {
        return this._collisionSolver.clampCameraRadius(focus, cameraPos);
    }

    private _applyCollisionToOrbit(mesh: MorphMesh, focus: Vector3, desiredCameraPos: Vector3, heightReference: Vector3) {
        return this._collisionSolver.applyCollisionToOrbit(mesh, focus, desiredCameraPos, heightReference);
    }

    private _applyCollisionToOrbitState(mesh: MorphMesh, focus: Vector3, orbitPos: Vector3, heightReference: Vector3) {
        this._collisionSolver.applyCollisionToOrbitState(mesh, focus, orbitPos, heightReference);
    }

    private _adoptSceneCamera(camera: PerspectiveCamera, focus: Vector3) {
        const toCamera = camera.position.clone().sub(focus);
        const radius = this._clampRadiusValue(toCamera.length());
        if (radius <= 0.000001) return;

        const horizontal = Math.hypot(toCamera.x, toCamera.z);
        this.conf.radius = radius;
        this.conf.param.yaw = Math.atan2(toCamera.z, toCamera.x);
        this.conf.param.pitch = Math.atan2(toCamera.y, Math.max(0.000001, horizontal));
        this.conf.param.pitch = Math.min(
            this.confConst.pitchMax,
            Math.max(this.confConst.pitchMin, this.conf.param.pitch)
        );

        this._resetCollisionState();
        this._syncOrbitAnchorFromConfig();
        this.orbitPosPhys = camera.position.clone();
        this.posPhys = camera.position.clone();
        this.pos.copy(camera.position);
    }

    private _getGroundMinY(mesh: MorphMesh, cameraPos: Vector3) {
        return this._collisionSolver.getGroundMinY(mesh, cameraPos);
    }

    private _getSurfaceY(mesh: MorphMesh, cameraPos: Vector3) {
        return this._collisionSolver.getSurfaceY(mesh, cameraPos);
    }

    private _getCollisionMargin() {
        return this._collisionSolver.getCollisionMargin();
    }

    private _smoothCollisionTarget(
        mesh: MorphMesh,
        focus: Vector3,
        collisionTarget: Vector3,
        constrained: boolean,
        delta: number,
        heightReference: Vector3,
    ) {
        if (!constrained && !this._collisionResponseActive) {
            return collisionTarget;
        }

        if (!this._collisionResponseActive) {
            this._collisionResponseActive = true;
            this._collisionResponseIdleT = this._getCollisionResponseIdleDuration();
            this._collisionResponseOffset
                .copy(this.posPhys ?? collisionTarget)
                .sub(focus);
        }

        this._tmpCollisionResponseTargetOffset
            .copy(collisionTarget)
            .sub(focus);
        this._stabilizeCollisionResponseVelocityOnCollisionRelease(
            this._tmpCollisionResponseTargetOffset,
            constrained,
        );
        const responseTime = this._getCollisionResponseTime();
        if (responseTime <= 0.000001) {
            this._collisionResponseOffset.copy(this._tmpCollisionResponseTargetOffset);
            this._collisionResponseVelocity.set(0, 0, 0);
        } else {
            smoothDampVector3(
                this._collisionResponseOffset,
                this._tmpCollisionResponseTargetOffset,
                this._collisionResponseVelocity,
                responseTime,
                delta,
            );
        }
        this._collisionResponsePos.copy(focus).add(this._collisionResponseOffset);
        this._tmpCollisionResponseProjected.copy(this._collisionResponsePos);
        this._clampCameraRadius(focus, this._collisionResponsePos);
        if (this.conf.collision.surface_enable) {
            this._resolveGroundCollisionTarget(mesh, focus, this._collisionResponsePos, this._collisionResponsePos, heightReference);
        }
        if (this._collisionResponsePos.distanceToSquared(this._tmpCollisionResponseProjected) > 0.00000001) {
            this._collisionResponseVelocity.set(0, 0, 0);
        }
        this._collisionResponseOffset.copy(this._collisionResponsePos).sub(focus);
        const responseDone = !constrained && this._collisionResponsePos.distanceToSquared(collisionTarget) <= 0.000001;

        collisionTarget.copy(this._collisionResponsePos);
        if (constrained || !responseDone) {
            this._collisionResponseIdleT = this._getCollisionResponseIdleDuration();
        } else {
            this._collisionResponseIdleT = Math.max(0, this._collisionResponseIdleT - Math.max(0, delta));
        }
        if (responseDone && this._collisionResponseIdleT <= 0.000001) {
            this._resetCollisionResponseState();
        }
        return collisionTarget;
    }

    private _applyFinalCameraFlow(target: Vector3, delta: number) {
        if (!this.posPhys) {
            this.posPhys = target.clone();
            this._finalCameraVelocity.set(0, 0, 0);
            this._lastFinalCameraTarget.copy(target);
            this._hasLastFinalCameraTarget = true;
            this._updateFinalCameraFlowDebug(target, 0);
            return;
        }

        const targetStep = this._hasLastFinalCameraTarget
            ? target.distanceTo(this._lastFinalCameraTarget)
            : 0;
        const followTime = this._getFinalCameraFollowTime();
        if (followTime <= 0.000001) {
            this.posPhys.copy(target);
            this._finalCameraVelocity.set(0, 0, 0);
            this._lastFinalCameraTarget.copy(target);
            this._hasLastFinalCameraTarget = true;
            this._updateFinalCameraFlowDebug(target, targetStep);
            return;
        }

        smoothDampVector3(this.posPhys, target, this._finalCameraVelocity, followTime, delta, Infinity, true);
        this._settleFinalCameraFlow(target, targetStep);
        this._lastFinalCameraTarget.copy(target);
        this._hasLastFinalCameraTarget = true;
        this._updateFinalCameraFlowDebug(target, targetStep);
    }

    private _settleFinalCameraFlow(target: Vector3, targetStep: number) {
        if (!this.posPhys) return;

        const finalDist = this.posPhys.distanceTo(target);
        const finalVelocity = this._finalCameraVelocity.length();
        const targetStable = targetStep <= 0.0006;
        const almostAtTarget = finalDist <= 0.0015;
        const lowVelocity = finalVelocity <= 0.035;

        if (targetStable && almostAtTarget && lowVelocity) {
            this.posPhys.copy(target);
            this._finalCameraVelocity.set(0, 0, 0);
        }
    }

    private _updateFinalCameraFlowDebug(target: Vector3, targetStep: number) {
        if (!this.posPhys) {
            this._collisionDiag.final_v = 0;
            this._collisionDiag.target_step = this._roundDiag(targetStep);
            this._collisionDiag.final_dist = 0;
            return;
        }
        this._collisionDiag.final_v = this._roundDiag(this._finalCameraVelocity.length());
        this._collisionDiag.target_step = this._roundDiag(targetStep);
        this._collisionDiag.final_dist = this._roundDiag(this.posPhys.distanceTo(target));
    }

    // Отдельного сглаживания lookAt здесь больше нет: exp-lerp с собственным
    // таймингом рассинхронизировал lookAt с позицией камеры (у неё свой
    // smoothDamp в _applyFinalCameraFlow) и давал pitch-дрожь в затяжном
    // подъёме/падении. lookAt идёт с focus напрямую, а общий flow-lag камеры
    // компенсируется по Y через look_lock в update().
    private _updateRenderLookAtFocus(target: Vector3, _delta: number) {
        const targetStep = this._hasLastRenderLookAtTarget
            ? target.distanceTo(this._lastRenderLookAtTarget)
            : 0;
        const lookStep = this._hasRenderLookAtFocus
            ? target.distanceTo(this._renderLookAtFocus)
            : 0;

        this._renderLookAtFocus.copy(target);
        this._hasRenderLookAtFocus = true;
        this._lastRenderLookAtTarget.copy(target);
        this._hasLastRenderLookAtTarget = true;
        this._collisionDiag.look_target_step = this._roundDiag(targetStep);
        this._collisionDiag.look_step = this._roundDiag(lookStep);
        this._collisionDiag.look_dist = 0;
        return this._renderLookAtFocus;
    }

    // Вертикальный лаг финального camera-flow (posPhys догоняет target с
    // cam_follow_t). Прибавляя его к lookAt, держим view-вектор параллельным:
    // лаг остаётся как мягкое запаздывание всего rig, а не как кивок по pitch.
    // Clamp по доле радиуса защищает кадр в жёстких collision-эпизодах, где
    // лаг может быть большим и вертикальный наклон к птице важнее.
    private _getLookFlowLagY() {
        if (this.conf.look_lock !== true) return 0;
        if (!this.posPhys || !this._hasLastFinalCameraTarget) return 0;

        const lagY = this.posPhys.y - this._lastFinalCameraTarget.y;
        const radius = Math.max(0.05, this._clampRadiusValue(this._orbitAnchorRadius || this.conf.radius));
        const maxLag = radius * 0.3;
        // Soft-knee: микролаг collision/final-flow в idle не переносится на
        // lookAt (иначе он дышит pitch'ем); meaningful лаг проходит как раньше.
        const knee = MathUtils.clamp(this._focusAutoDeadzoneY * 0.5, 0.002, 0.02);
        const softLag = Math.sign(lagY) * Math.max(0, Math.abs(lagY) - knee);
        return MathUtils.clamp(softLag, -maxLag, maxLag);
    }

    private _resetRenderLookAtFocus() {
        this._hasRenderLookAtFocus = false;
        this._hasLastRenderLookAtTarget = false;
        this._collisionDiag.look_target_step = 0;
        this._collisionDiag.look_step = 0;
        this._collisionDiag.look_dist = 0;
    }

    private _getFinalCameraFollowTime() {
        let followTime = Math.max(0, this._readNumber(this.conf.cam_follow_t, 0));
        if (!this.conf.collision.enable || (!this._collisionResponseActive && !this._wasCollisionTargetConstrained)) {
            return followTime;
        }

        const responseTime = this._getCollisionResponseTime();
        if (responseTime <= 0.000001) {
            return followTime;
        }

        const collisionFollowFloor = MathUtils.clamp(responseTime * 0.5, 0.08, 0.24);
        return Math.max(followTime, collisionFollowFloor);
    }

    private _stabilizeCollisionResponseVelocityOnCollisionRelease(targetOffset: Vector3, constrained: boolean) {
        if (!this._collisionResponseActive || !this._wasCollisionTargetConstrained || constrained) return;

        const targetDeltaY = targetOffset.y - this._collisionResponseOffset.y;
        const velocityY = this._collisionResponseVelocity.y;
        if (Math.abs(targetDeltaY) <= 0.000001 || Math.abs(velocityY) <= 0.000001) return;

        if (Math.sign(targetDeltaY) === Math.sign(velocityY)) {
            this._collisionResponseVelocity.y = 0;
        }
    }

    private _stabilizeFinalCameraVelocityOnCollisionRelease(target: Vector3, constrained: boolean) {
        if (!this.posPhys || !this._wasCollisionTargetConstrained || constrained) return;

        const targetDeltaY = target.y - this.posPhys.y;
        const velocityY = this._finalCameraVelocity.y;
        if (Math.abs(targetDeltaY) <= 0.000001 || Math.abs(velocityY) <= 0.000001) return;

        if (Math.sign(targetDeltaY) === Math.sign(velocityY)) {
            this._finalCameraVelocity.y = 0;
        }
    }

    private _getCollisionResponseTime() {
        return Math.max(0, this._readNumber(this.conf.collision.collision_response_t, 0));
    }

    private _getCollisionResponseIdleDuration() {
        const responseTime = this._getCollisionResponseTime();
        return MathUtils.clamp(Math.max(0.05, responseTime * 0.75), 0.05, 0.35);
    }

    private _resetCollisionResponseState() {
        if (this._collisionResponseActive) {
            this._debugDraw.markResponseReset();
        }
        this._collisionResponseActive = false;
        this._collisionResponseIdleT = 0;
        this._collisionResponseVelocity.set(0, 0, 0);
    }

    private _adoptCollisionOrbitState(
        mesh: MorphMesh,
        focus: Vector3,
        adoptFromSource: Vector3,
        adoptTargetSource: Vector3,
        delta: number,
        heightReference: Vector3,
    ) {
        if (!this.orbitPosPhys) {
            return;
        }

        const adoptTarget = this._tmpCollisionAdoptTarget
            .copy(adoptTargetSource);
        this._clampCameraRadius(focus, adoptTarget);
        if (this.conf.collision.surface_enable) {
            this._resolveGroundCollisionTarget(mesh, focus, adoptTarget, adoptTarget, heightReference);
        }

        const adoptPhase = this._getCollisionAdoptPhase(delta, focus, adoptFromSource);
        const adoptFromWorld = this._tmpCollisionAdoptFromWorld
            .copy(focus)
            .add(this._collisionAdoptFrom);
        const adoptDist = adoptFromWorld.distanceTo(adoptTarget);
        this._tmpCollisionAdoptPos
            .copy(adoptFromWorld)
            .lerp(adoptTarget, adoptPhase);
        this.orbitPosPhys.copy(this._tmpCollisionAdoptPos);
        this._clampCameraRadius(focus, this.orbitPosPhys);
        this._setOrbitAnchorFromPosition(focus, this.orbitPosPhys);

        this._collisionDebug.adopt_t = Number(adoptPhase.toFixed(4));
        this._collisionDebug.adopt_dist = Number(adoptDist.toFixed(4));
    }

    private _getCollisionAdoptPhase(delta: number, focus: Vector3, adoptFromSource: Vector3) {
        const adoptTime = Math.max(0, this._readNumber(this.conf.collision.collision_adopt_t, 0));
        if (adoptTime <= 0.000001) {
            if (!this._collisionAdoptActive) {
                this._collisionAdoptFrom.copy(adoptFromSource).sub(focus);
            }
            this._collisionAdoptActive = true;
            this._collisionAdoptElapsed = adoptTime;
            return 1;
        }

        if (!this._collisionAdoptActive) {
            this._collisionAdoptActive = true;
            this._collisionAdoptElapsed = 0;
            this._collisionAdoptFrom.copy(adoptFromSource).sub(focus);
        }

        this._collisionAdoptElapsed = Math.min(adoptTime, this._collisionAdoptElapsed + Math.max(0, delta));
        return clamp01(this._collisionAdoptElapsed / adoptTime);
    }

    private _resetCollisionAdoptState() {
        if (this._collisionAdoptActive) {
            this._debugDraw.markAdoptReset();
        }
        this._collisionAdoptActive = false;
        this._collisionAdoptElapsed = 0;
    }

    private _resolveGroundCollisionTarget(
        mesh: MorphMesh,
        focus: Vector3,
        desiredCameraPos: Vector3,
        out: Vector3,
        heightReference: Vector3,
    ) {
        return this._collisionSolver.resolveGroundCollisionTarget(mesh, focus, desiredCameraPos, out, heightReference);
    }

    private _resolveRayCollisionTarget(
        mesh: MorphMesh,
        focus: Vector3,
        desiredCameraPos: Vector3,
        out: Vector3,
        captureSamples: boolean,
        cameraHeightReference: Vector3,
    ): HeroCameraRayResolveResult {
        const result = this._collisionSolver.resolveRayCollisionTarget(
            mesh,
            focus,
            desiredCameraPos,
            out,
            captureSamples,
            cameraHeightReference,
        );
        this._syncCollisionSolverMetrics();
        return result;
    }

    private _syncCollisionSolverMetrics() {
        this._collisionDebug.ray_hit_t = this._collisionSolver.metrics.ray_hit_t;
        this._collisionDebug.ray_safe_t = this._collisionSolver.metrics.ray_safe_t;
        this._collisionDebug.ray_depth = this._collisionSolver.metrics.ray_depth;
    }

    private _resetCollisionRayDebug() {
        this._collisionSolver.resetRayDebug();
        this._collisionDebug.adopt_t = 0;
        this._collisionDebug.adopt_dist = 0;
        this._syncCollisionSolverMetrics();
        this._collisionDebug.r_lift = 0;
    }

    private _resetCollisionState() {
        this._resetCollisionResponseState();
        this._resetCollisionAdoptState();
        this._collisionConstraintHoldT = 0;
        this._wasCollisionTargetConstrained = false;
    }

    private _applyCollisionConstraintHold(solverConstrained: boolean, delta: number) {
        if (solverConstrained) {
            this._collisionConstraintHoldT = this._getCollisionConstraintHoldDuration();
            return true;
        }

        this._collisionConstraintHoldT = Math.max(0, this._collisionConstraintHoldT - Math.max(0, delta));
        return this._collisionConstraintHoldT > 0.000001;
    }

    private _getCollisionConstraintHoldDuration() {
        const responseTime = Math.max(0, this._readNumber(this.conf.collision.collision_response_t, 0.18));
        return MathUtils.clamp(Math.max(0.06, responseTime * 0.5), 0.06, 0.18);
    }

    private _roundDiag(value: number) {
        return Number(value.toFixed(4));
    }

    private _saveConfig() {
        options.Set("confCamera", this.conf);
    }

    private _getCurveFollowT(delta: number, followTime: number, curve: Curve4) {
        const safeFollowTime = Math.max(0, this._readNumber(followTime, 0));
        if (safeFollowTime <= 0.000001) {
            return 1;
        }

        // Время задаётся в секундах как "инерция подтягивания" камеры к целевой точке.
        const linearT = clamp01(1 - Math.exp(-delta / safeFollowTime));
        return evalCurve(curve, linearT);
    }
}
