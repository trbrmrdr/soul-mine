import { Camera, Group, MathUtils, PerspectiveCamera, Vector2, Vector3 } from "three";
import { FolderApi } from "tweakpane";

import { options } from "../../options";
import { clamp01 } from "../../../../helper/Easing";
import { MorphMesh } from "../MorphMesh/MorphMesh";
import { smoothDampVector3 } from "../../Physics/DampedVector3";
import { CustomBezierControl } from "../../../../base/tweakpane/TweakpaneTools";
import type { HeroCameraMotionState, HeroMotionControlFrame } from "./HeroMotionTypes";
import { writeHorizontalControlAxes } from "./HeroControlFrame";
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
import { HeroCameraFocusRail } from "./HeroCameraFocusRail";
import { HeroCameraSpringArm } from "./HeroCameraSpringArm";
import { HeroCameraSpringRig } from "./HeroCameraSpringRig";
import { HeroCameraVerticalRig } from "./HeroCameraVerticalRig";
import {
    applyHeroCameraPreset,
    HERO_CAMERA_PRESETS,
    HeroCameraPresetId,
} from "./HeroCameraPreset";
import {
    registerSunFlyQuickControlTarget,
    SUNFLY_QUICK_CONTROL_TARGETS,
} from "../QuickControls/SunFlyQuickControlNavigation";

export type HeroCameraRuntimeMode = "game" | "debug" | "observer";

// HeroCamera — координатор операторского подвеса. Основной v7-путь:
// raw socket -> независимые Focus/Operator bounded springs -> collision.
// Spring Arm владеет ручными yaw/pitch/radius и input smoothing. Vertical Rig
// подключается в Camera Lab только как optional Controlled/External эффект.
// FocusRail/Rider/старый final flow сохранены как rollback при spring_rig=false.

export type { HeroCameraMode } from "./HeroCameraFocusRail";
export type { HeroCameraRigMode } from "./HeroCameraVerticalRig";

type HeroCameraGuiContext = {
    getSceneCamera: () => PerspectiveCamera;
    getFocusPoint: () => Vector3;
};

export class HeroCamera {
    private _disposeQuickControlTarget: (() => void) | null = null;
    private _disposeCameraPreviewTarget: (() => void) | null = null;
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
    private readonly _compositionDragPoint = new Vector2();
    private readonly _lastCameraTapPoint = new Vector2();
    private readonly _compositionPan = new Vector2();
    private readonly _compositionRight = new Vector3();
    private readonly _compositionUp = new Vector3();
    private readonly _compositionForward = new Vector3();
    private readonly _compositionOrbitPos = new Vector3();
    private readonly _compositionWorldOffset = new Vector3();
    private readonly _worldUp = new Vector3(0, 1, 0);
    private readonly _tmpCameraFocus = new Vector3();
    private readonly _springRigSocket = new Vector3();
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
    private readonly _pullInSafeTarget = new Vector3();
    private readonly _pullInDirection = new Vector3();
    private readonly _pullInRigFocus = new Vector3();
    private readonly _pullInRigDesired = new Vector3();
    private readonly _pullInRigSafeTarget = new Vector3();
    private readonly _lastCameraFocus = new Vector3();
    private readonly _actorBoundsCenter = new Vector3();
    private _actorBoundsRadiusXZ = 0;
    private _actorBoundsRadiusY = 0;
    private readonly _actorExclusionDebug = {
        center_x: 0,
        center_y: 0,
        center_z: 0,
        radius_xz: 0,
        radius_y: 0,
        enabled: 0,
        constrained: 0,
    };
    private readonly _controlForward = new Vector3(0, 0, 1);
    private readonly _controlRight = new Vector3(-1, 0, 0);
    private readonly _controlViewForward = new Vector3(0, 0, 1);
    private readonly _controlFrame: HeroMotionControlFrame = {
        right: this._controlRight,
        forward: this._controlForward,
        viewForward: this._controlViewForward,
        source: "hero_camera",
    };
    private readonly _jumpRigCameraPos = new Vector3();
    private readonly _jumpRigLookAt = new Vector3();
    private readonly _renderLookAtFocus = new Vector3();
    private readonly _lastRenderLookAtTarget = new Vector3();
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
        lift_c: 0,
        pull_c: 0,
        actor_c: 0,
        ground_clearance: 9,
        adopt_c: 0,
        final_v: 0,
        target_step: 0,
        final_dist: 0,
        look_target_step: 0,
        look_step: 0,
        look_dist: 0,
    };
    private readonly _springArm = new HeroCameraSpringArm(
        this.conf,
        this.confConst,
        this._collisionSolver,
        this._collisionDiag,
        {
            canUseInput: () => this._canUseInput(),
            cancelDrag: () => {
                this._cameraIsDragging = false;
            },
            onZoomRadiusApplied: () => {
                try {
                    (this._followFolder as any)?.refresh?.();
                } catch (_) {
                    // noop
                }
            },
        },
    );
    private readonly _springRig = new HeroCameraSpringRig(this.conf);
    private readonly _focusRail = new HeroCameraFocusRail(this.conf, this.confConst, {
        getSurfaceY: (mesh, point) => this._collisionSolver.getSurfaceY(mesh, point),
        getDeadzoneRadius: () => this._clampRadiusValue(this._springArm.anchorRadius || this.conf.radius),
        getScenePerspective: () => this._lastScenePerspective,
        getPitchFloor: () => this._getPitchFloor(),
        getRigOffsetY: () => this._verticalRig.offsetY,
        isCollisionTargetConstrained: () => this._wasCollisionTargetConstrained,
        getTrace: () => this._trace,
    });
    private readonly _verticalRig = new HeroCameraVerticalRig(this.conf, this._focusRail.debug);
    private readonly _trace = new HeroCameraTrace(
        this.conf,
        this._focusRail.debug,
        this._collisionDiag,
        this._springRig.debug,
    );
    private readonly _debugDraw = new HeroCameraDebugDraw(this.conf, this._collisionDebug, this._collisionDiag);
    private _hasRenderLookAtFocus = false;
    private _hasLastRenderLookAtTarget = false;
    private _lastScenePerspective: PerspectiveCamera | null = null;
    private _cameraIsDragging = false;
    private _compositionIsDragging = false;
    private _orbitDeltaInputActive = false;
    private _rootDebugVisible = false;
    private _cameraFolder: FolderApi | null = null;
    private _followFolder: FolderApi | null = null;
    private _collisionFolder: FolderApi | null = null;
    private _collisionDiagFolder: FolderApi | null = null;
    private _riderSoftCurveControl: CustomBezierControl | null = null;
    private _focusVerticalCurveControl: CustomBezierControl | null = null;
    private _jumpReturnCurveControl: CustomBezierControl | null = null;
    private _syncRadiusRange: (() => void) | null = null;
    private _syncLegacyVisibility: (() => void) | null = null;
    private _wasCollisionConstrained = false;
    private _collisionResponseActive = false;
    private _collisionResponseIdleT = 0;
    private _collisionAdoptActive = false;
    private _collisionAdoptElapsed = 0;
    private _collisionConstraintHoldT = 0;
    private _wasCollisionTargetConstrained = false;
    private _pullInCollisionActive = false;
    private _pullInArmLength = 0;
    private _remoteControlEnabled = false;
    private _cameraDragStartYaw = 0;
    private _cameraDragStartPitch = 0;
    private _cameraDragStartedAt = -Infinity;
    private _cameraDragTravelSq = 0;
    private _lastCameraTapAt = -Infinity;
    private _hasLastCameraFocus = false;
    private _runtimeSnapPending = false;
    private _springRigWasEnabled = true;

    constructor(
        owner: Group,
        debugFactory: HeroCameraDebugFactory,
    ) {
        this._debugRenderer = new HeroCameraDebugRenderer(debugFactory);
        // Камера сама мигрирует сырой save. SS.Read(..., true) подмешивал
        // defaults до normalize и навсегда сохранял legacy-поля рядом с новыми.
        const loadedConfig = options.Get("confCamera", createHeroCameraConfigDefaults());
        this._applyNormalizedConfig(loadedConfig);
        this._saveConfig();
        this._debugRenderer.group.visible = false;
        owner.add(this._debugRenderer.group);
    }

    init() {
        this._springArm.bindInput();
    }

    setTouchPinchEnabled(enabled: boolean) {
        this._springArm.setTouchPinchEnabled(enabled);
    }

    setActorBounds(center: Vector3, radiusXZ: number, radiusY: number) {
        this._actorBoundsCenter.copy(center);
        this._actorBoundsRadiusXZ = Math.max(0, Number(radiusXZ) || 0);
        this._actorBoundsRadiusY = Math.max(0, Number(radiusY) || 0);
        this._syncActorExclusionDebug();
    }

    private _syncActorExclusionDebug() {
        const actor = this.conf.collision.actor_exclusion;
        const center = this._actorBoundsCenter;
        this._actorExclusionDebug.center_x = Number(center.x.toFixed(4));
        this._actorExclusionDebug.center_y = Number(center.y.toFixed(4));
        this._actorExclusionDebug.center_z = Number(center.z.toFixed(4));
        this._actorExclusionDebug.radius_xz = Number((
            this._actorBoundsRadiusXZ * actor.radius_xz_k + actor.padding_xz
        ).toFixed(4));
        this._actorExclusionDebug.radius_y = Number((
            this._actorBoundsRadiusY * actor.radius_y_k + actor.padding_y
        ).toFixed(4));
        this._actorExclusionDebug.enabled = actor.enable ? 1 : 0;
    }

    private _getActorExclusionRadiusXZ() {
        const actor = this.conf.collision.actor_exclusion;
        if (!actor.enable) return 0;
        return Math.max(0.001, this._actorBoundsRadiusXZ * actor.radius_xz_k + actor.padding_xz);
    }

    private _getActorExclusionRadiusY() {
        const actor = this.conf.collision.actor_exclusion;
        if (!actor.enable) return 0;
        return Math.max(0.001, this._actorBoundsRadiusY * actor.radius_y_k + actor.padding_y);
    }

    adoptLegacyJumpSignalConfig(source: unknown) {
        const raw = source && typeof source === "object" ? source as Record<string, unknown> : null;
        if (!raw || raw.legacy_jump_signal_enable !== true || this.conf.vertical_rig.signal_enable) {
            return;
        }

        this.conf.vertical_rig.signal_enable = true;
        const signalT = Number(raw.jump_t);
        if (Number.isFinite(signalT)) {
            this.conf.vertical_rig.signal_t = signalT;
        }
        this._normalizeConfig();
        this._saveConfig();
    }

    dispose() {
        this._disposeQuickControlTarget?.();
        this._disposeQuickControlTarget = null;
        this._disposeCameraPreviewTarget?.();
        this._disposeCameraPreviewTarget = null;
        this._springArm.unbindInput();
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
            zoomInputDebug: this._springArm.zoomInputDebug,
            orbitInputDebug: this._springArm.orbitInputDebug,
            springRigDebug: this._springRig.debug,
            focusDebug: this._focusRail.debug,
            jumpCameraDebug: this._verticalRig.jumpCameraDebug,
            jumpSignalDebug: this._verticalRig.jumpSignalDebug,
            collisionDebug: this._collisionDebug,
            collisionDiag: this._collisionDiag,
            actorExclusionDebug: this._actorExclusionDebug,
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
            onPresetSelect: (id) => {
                this.applyPreset(id, context.getFocusPoint());
            },
        });
        this._cameraFolder = handles.cameraFolder;
        this._followFolder = handles.followFolder;
        this._collisionFolder = handles.collisionFolder;
        this._collisionDiagFolder = handles.collisionDiagFolder;
        this._riderSoftCurveControl = handles.riderSoftCurveControl;
        this._focusVerticalCurveControl = handles.focusVerticalCurveControl;
        this._jumpReturnCurveControl = handles.jumpReturnCurveControl;
        this._syncRadiusRange = handles.syncRadiusRange;
        this._syncLegacyVisibility = handles.syncLegacyVisibility;
        this._disposeQuickControlTarget?.();
        this._disposeQuickControlTarget = registerSunFlyQuickControlTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.cameraPanel,
            {
                root: options.gui as unknown as FolderApi,
                ancestors: [rootFolder, handles.cameraFolder],
                target: handles.cameraFolder,
            },
        );
        this._disposeCameraPreviewTarget?.();
        this._disposeCameraPreviewTarget = registerSunFlyQuickControlTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.cameraPreview,
            {
                root: options.gui as unknown as FolderApi,
                ancestors: [rootFolder, handles.cameraFolder],
                target: handles.previewBinding,
            },
        );
        this._syncDiagFolderVisibility();
    }

    // Пресет заполняет существующий конфиг и сохраняется обычным путём в
    // character-scoped confCamera. Enable-флаги/yaw/pitch/debug не трогаются.
    applyPreset(id: HeroCameraPresetId, focus: Vector3 | null = null) {
        const preset = HERO_CAMERA_PRESETS[id];
        if (!preset) return;

        applyHeroCameraPreset(this.conf, preset);
        this.refresh({
            save: true,
            focus,
            debugVisible: this._rootDebugVisible,
        });
        try {
            (this._cameraFolder as any)?.refresh?.();
        } catch (_) {
            // noop
        }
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
        snapRuntime = false,
    }: {
        save?: boolean;
        focus?: Vector3 | null;
        debugVisible?: boolean;
        resetCollision?: boolean;
        snapRuntime?: boolean;
    } = {}) {
        this._normalizeConfig();
        this._riderSoftCurveControl?.sync();
        this._focusVerticalCurveControl?.sync();
        this._jumpReturnCurveControl?.sync();
        this._syncRadiusRange?.();
        this._syncLegacyVisibility?.();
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
            this._focusRail.snapTo(cameraFocus);
            this._lastCameraFocus.copy(cameraFocus);
            this._hasLastCameraFocus = true;
            if (snapRuntime) {
                this._snapRuntimeCamera(cameraFocus);
                // Surface contact can resolve the spawn height in the first
                // physics frame. Snap once more there so this initialization
                // correction is not interpreted as cinematic camera motion.
                this._runtimeSnapPending = true;
            }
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
                riderAnchor: null,
                riderGap: null,
                riderVolume: null,
                riderMode: 0,
                riderInside: true,
                heroYaw: 0,
                actorCenter: this._getActorExclusionRadiusXZ() > 0
                    ? this._actorBoundsCenter.clone()
                    : null,
                actorRadiusXZ: this._getActorExclusionRadiusXZ(),
                actorRadiusY: this._getActorExclusionRadiusY(),
                springRig: null,
            }, showDebug);
        } else {
            this._debugRenderer.setVisible(showDebug);
        }
    }

    /** Лёгкий frame-sync только orbit-полей live preset transition. */
    syncRuntimeOrbitConfig() {
        this._applyCameraConfigGuides();
        this._springArm.syncAnchorFromConfig();
    }

    // GPU preview независим от scene-camera и world-debug. Когда он выключен,
    // приложение не делает дополнительный render-pass.
    getDebugPreviewCamera() {
        if (this.conf.debug.preview !== true) return null;
        return this._debugRenderer.previewCamera;
    }

    isDevelopmentObserverRequested() {
        if (this.conf.enable) return false;
        return this.conf.debug.preview === true || this._isDebugVisible();
    }

    getRuntimeMode(): HeroCameraRuntimeMode {
        if (this.conf.enable) return "game";
        return this.isDevelopmentObserverRequested() ? "debug" : "observer";
    }

    setRuntimeMode(mode: HeroCameraRuntimeMode, focus: Vector3 | null = null) {
        this.resetCompositionOffset();
        this.conf.enable = mode === "game";
        if (mode === "debug") {
            this.conf.debug.camera = true;
            this.conf.debug.preview = true;
        } else {
            this.conf.debug.camera = false;
            this.conf.debug.preview = false;
        }
        this.refresh({
            save: true,
            focus,
            debugVisible: mode === "debug" || this._rootDebugVisible,
            resetCollision: true,
            snapRuntime: mode === "game",
        });
    }

    getDevelopmentObserverAnchor(focus: Vector3, out: Vector3) {
        return out.copy(this._getCameraFocus(focus));
    }

    setDebugPreviewEnabled(enabled: boolean) {
        const next = enabled === true;
        if (this.conf.debug.preview === next) return;
        this.conf.debug.preview = next;
        this.refresh({
            save: true,
            debugVisible: this._rootDebugVisible,
            resetCollision: false,
        });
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
        this.resetCompositionOffset();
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
        // Read the raw character-scoped save. Read(..., true) merges defaults
        // before normalization and can preserve removed legacy keys.
        const loadedConfig = options.Get("confCamera", createHeroCameraConfigDefaults());
        this.resetCompositionOffset();
        this._applyNormalizedConfig(loadedConfig);
        this._saveConfig();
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
        const now = performance.now();
        const tapDistanceSq = point.distanceToSquared(this._lastCameraTapPoint);
        if (
            this.conf.enable
            && now - this._lastCameraTapAt <= 340
            && tapDistanceSq <= 0.0025
        ) {
            this._lastCameraTapAt = -Infinity;
            this._compositionIsDragging = true;
            this._compositionDragPoint.copy(point);
            return;
        }
        this._beginCameraDrag(point);
    }

    onUp() {
        if (this._compositionIsDragging) {
            this._compositionIsDragging = false;
            return;
        }
        const wasTap = this._cameraIsDragging
            && performance.now() - this._cameraDragStartedAt <= 340
            && this._cameraDragTravelSq <= 0.0004;
        const tapPoint = this._cameraDragPoint.clone();
        this._endCameraDrag(true);
        if (wasTap && this.conf.enable) {
            this._lastCameraTapAt = performance.now();
            this._lastCameraTapPoint.copy(tapPoint);
        }
    }

    onMove(point: Vector2) {
        if (!this._canUseInput()) return;
        if (this._compositionIsDragging) {
            const delta = point.clone().sub(this._compositionDragPoint);
            this.applyCompositionPanDelta(delta.x, -delta.y);
            this._compositionDragPoint.copy(point);
            return;
        }
        if (!this._cameraIsDragging) {
            return;
        }

        const delta = point.clone().sub(this._cameraDragPoint);
        this._cameraDragTravelSq = Math.max(this._cameraDragTravelSq, delta.lengthSq());

        // Вращение считается от стартового угла drag, чтобы remote-control не терял маленькие delta при переключении Shift.
        this.conf.param.yaw = this._cameraDragStartYaw + delta.x * Math.PI * this.confConst.rotateSpeed;
        this.conf.param.pitch = this._cameraDragStartPitch + delta.y * Math.PI * this.confConst.rotateSpeed;
        this.conf.param.pitch = Math.min(
            this.confConst.pitchMax,
            Math.max(this.confConst.pitchMin, this.conf.param.pitch)
        );
        this._applyCameraConfigGuides();
        if (this._springArm.isOrbitInputSmoothingActive()) {
            this._resetCollisionAdoptState();
        } else {
            this._springArm.syncAnchorFromConfig();
        }
    }

    applyOrbitDelta(yawDelta: number, pitchDelta: number, save = false) {
        const safeYaw = Number(yawDelta);
        const safePitch = Number(pitchDelta);
        if (!Number.isFinite(safeYaw) && !Number.isFinite(safePitch)) return;

        if (!this._orbitDeltaInputActive) this._syncConfigFromEffectiveCamera();
        this.conf.param.yaw += Number.isFinite(safeYaw) ? safeYaw : 0;
        this.conf.param.pitch += Number.isFinite(safePitch) ? safePitch : 0;
        this.conf.param.pitch = Math.min(
            this.confConst.pitchMax,
            Math.max(this.confConst.pitchMin, this.conf.param.pitch)
        );
        this._applyCameraConfigGuides();
        if (this._springArm.isOrbitInputSmoothingActive()) {
            this._resetCollisionAdoptState();
        } else {
            this._springArm.syncAnchorFromConfig();
        }
        this._resetCollisionAdoptState();

        if (save) {
            this.refresh({ save: true, resetCollision: false });
        }
    }

    applyCompositionPanDelta(xDelta: number, yDelta: number) {
        if (!this.conf.enable) return;
        const x = Number(xDelta);
        const y = Number(yDelta);
        if (!Number.isFinite(x) && !Number.isFinite(y)) return;
        this._compositionPan.x = MathUtils.clamp(
            this._compositionPan.x + (Number.isFinite(x) ? x : 0),
            -0.32,
            0.32,
        );
        this._compositionPan.y = MathUtils.clamp(
            this._compositionPan.y + (Number.isFinite(y) ? y : 0),
            -0.28,
            0.28,
        );
    }

    resetCompositionOffset() {
        this._compositionPan.set(0, 0);
        this._compositionIsDragging = false;
        this._lastCameraTapAt = -Infinity;
    }

    beginOrbitDeltaInput() {
        if (this._orbitDeltaInputActive) return;
        this._syncConfigFromEffectiveCamera();
        this._orbitDeltaInputActive = true;
        this._resetCollisionAdoptState();
    }

    endOrbitDeltaInput(save = true) {
        if (!this._orbitDeltaInputActive) return;
        this._orbitDeltaInputActive = false;
        if (save) this.refresh({ save: true, resetCollision: false });
    }

    getControlFrame(): HeroMotionControlFrame {
        this._springArm.ensureAnchor();

        const yaw = this._springArm.anchorYaw;
        const pitch = this._springArm.anchorPitch;
        const cosPitch = Math.cos(pitch);
        const sinPitch = Math.sin(pitch);
        this._controlForward.set(-Math.cos(yaw), 0, -Math.sin(yaw));
        writeHorizontalControlAxes(this._controlForward, this._controlForward, this._controlRight);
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
        this._cameraDragStartedAt = performance.now();
        this._cameraDragTravelSq = 0;
        this._syncConfigFromEffectiveCamera();
        this._cameraDragStartYaw = this._springArm.anchorYaw;
        this._cameraDragStartPitch = this._springArm.anchorPitch;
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

    private _getSpringRigSocket(focus: Vector3, poseYaw: number) {
        const offset = this.conf.focus_offset;
        const sin = Math.sin(poseYaw);
        const cos = Math.cos(poseYaw);
        return this._springRigSocket.set(
            focus.x + offset.x * cos + offset.z * sin,
            focus.y + offset.y,
            focus.z - offset.x * sin + offset.z * cos,
        );
    }

    private _applyCompositionOffset(focus: Vector3, camera: Camera) {
        if (this._compositionPan.lengthSq() <= 0.0000001) return focus;

        this._calcOrbitCameraPos(
            focus,
            this.conf.param.pitch,
            this.conf.param.yaw,
            this.conf.radius,
            this._compositionOrbitPos,
        );
        this._compositionForward.copy(focus).sub(this._compositionOrbitPos);
        if (this._compositionForward.lengthSq() <= 0.000001) return focus;
        this._compositionForward.normalize();
        this._compositionRight.crossVectors(this._compositionForward, this._worldUp);
        if (this._compositionRight.lengthSq() <= 0.000001) {
            this._compositionRight.set(1, 0, 0);
        } else {
            this._compositionRight.normalize();
        }
        this._compositionUp.crossVectors(this._compositionRight, this._compositionForward).normalize();

        const lens = camera instanceof PerspectiveCamera ? camera : this._lastScenePerspective;
        const fov = MathUtils.degToRad(lens?.getEffectiveFOV?.() ?? lens?.fov ?? 50);
        const aspect = Math.max(0.1, lens?.aspect ?? 1);
        const distance = Math.max(0.05, this._clampRadiusValue(this.conf.radius));
        const visibleHeight = 2 * Math.tan(fov * 0.5) * distance;
        const visibleWidth = visibleHeight * aspect;
        this._compositionWorldOffset
            .copy(this._compositionRight)
            .multiplyScalar(this._compositionPan.x * visibleWidth)
            .addScaledVector(this._compositionUp, this._compositionPan.y * visibleHeight);
        return focus.add(this._compositionWorldOffset);
    }

    private _applyCameraConfigGuides() {
        const pitchFloor = this._getPitchFloor();
        this._focusRail.debug.pitch_floor = Number(pitchFloor.toFixed(4));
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

    // Conf синхронизируется с runtime anchor только перед явным ручным вводом.
    private _syncConfigFromEffectiveCamera() {
        if (this._hasLastCameraFocus) {
            const cameraPos = this.orbitPosPhys ?? this.posPhys ?? null;
            if (cameraPos) {
                // Orientation-only: ручной ввод стартует от видимой safe-камеры
                // по углам, но радиус пользователя не перезаписывается хордой
                // mid-response позиции (баг схлопывания 1.2→0.35).
                this._springArm.setAnchorOrientationFromPosition(this._lastCameraFocus, cameraPos);
            } else {
                this._springArm.ensureAnchor();
            }
        } else {
            this._springArm.ensureAnchor();
        }
        this._springArm.syncConfigFromAnchor();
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
        // teleported из контракта: spawn/загрузка профиля — смена системы
        // координат, а не движение; вся цепочка снапается, не интерполирует.
        const snapRuntime = this._runtimeSnapPending || motionState?.teleported === true;
        if (snapRuntime) {
            if (motionState?.teleported === true) this.resetCompositionOffset();
            this._runtimeSnapPending = false;
            const resolvedCameraFocus = this._getCameraFocus(focus);
            this._focusRail.snapTo(resolvedCameraFocus);
            this._lastCameraFocus.copy(resolvedCameraFocus);
            this._hasLastCameraFocus = true;
            this._snapRuntimeCamera(resolvedCameraFocus);
        }
        const cameraMotionState = this._verticalRig.prepareMotionState(motionState, delta);
        const useSpringRig = this.conf.spring_rig.enable === true;
        const springRigModeChanged = useSpringRig !== this._springRigWasEnabled;
        this._springRigWasEnabled = useSpringRig;
        if (springRigModeChanged && !useSpringRig) {
            this._focusRail.snapTo(this._getCameraFocus(focus));
        }
        if (!useSpringRig) {
            this._focusRail.update(mesh, focus, cameraMotionState, delta);
        }
        const cameraLabActive = useSpringRig && this.conf.camera_lab.enable === true;
        const inputSmoothingEnabled = !cameraLabActive || this.conf.camera_lab.input_smoothing;
        const rawCameraFocus = useSpringRig
            ? this._getSpringRigSocket(focus, cameraMotionState?.poseYaw ?? 0)
            : this._focusRail.rawFocus;
        if (useSpringRig) this._applyCompositionOffset(rawCameraFocus, camera);

        this._springArm.updateZoomRadius(delta, inputSmoothingEnabled);
        this._springArm.updateOrbitInputSmoothing(delta, inputSmoothingEnabled);

        let cameraFocus: Vector3;
        let lookAtFocus: Vector3;
        let baseOrbitDesired: Vector3;
        if (useSpringRig) {
            const operatorTarget = this._springArm.calcAnchorCameraPos(
                rawCameraFocus,
                this._baseOrbitDesired,
            );
            this._springRig.update(
                rawCameraFocus,
                operatorTarget,
                delta,
                !cameraLabActive || this.conf.camera_lab.focus_spring,
                !cameraLabActive || this.conf.camera_lab.operator_spring,
                snapRuntime || springRigModeChanged,
            );
            cameraFocus = this._springRig.focusPoint;
            lookAtFocus = this._springRig.focusPoint;
            baseOrbitDesired = this._springRig.operatorPoint;
        } else {
            cameraFocus = this._focusRail.visualFocus;
            lookAtFocus = this._focusRail.lookAtFocus;
            baseOrbitDesired = this._springArm.calcAnchorCameraPos(
                cameraFocus,
                this._baseOrbitDesired,
            );
        }

        this._verticalRig.update(
            cameraMotionState,
            delta,
            rawCameraFocus.y,
            cameraFocus.y,
            useSpringRig ? "REST_AIR" : this._focusRail.cameraMode,
            {
                controlled: !cameraLabActive || this.conf.camera_lab.controlled_motion,
                external: !cameraLabActive || this.conf.camera_lab.external_motion,
            },
        );
        this._lastCameraFocus.copy(cameraFocus);
        this._hasLastCameraFocus = true;
        const collisionLayerEnabled = this.conf.collision.enable
            && (!cameraLabActive || this.conf.camera_lab.collision);
        const pullInCollision = collisionLayerEnabled
            && (useSpringRig || this.conf.collision.strategy === "PULL_IN");
        const riderHybridCollision = collisionLayerEnabled
            && !useSpringRig
            && this.conf.collision.strategy === "RIDER_HYBRID";
        const collisionDebugExpanded = this._isCollisionDebugVisible();
        const actorRadiusXZ = this._getActorExclusionRadiusXZ();
        const actorRadiusY = this._getActorExclusionRadiusY();
        const actorCenter = actorRadiusXZ > 0 && actorRadiusY > 0
            ? this._actorBoundsCenter
            : null;
        let baseOrbitTarget: Vector3 = baseOrbitDesired;
        let baseOrbitConstrained = false;
        let hybridGroundClamp = false;
        let hybridRayCollision = false;
        let hybridLift = false;
        let hybridPull = false;
        let hybridActorConstraint = false;
        if (pullInCollision) {
            // Body Follower: rider-геометрия шейпит цель (dead/soft/hard),
            // поверх — явный позиционный damping с лимитом отставания
            // (damping_t=0 возвращает прежнюю жёсткую привязку). Для legacy
            // focus-пути остаётся cam_follow_t.
            const riderBody = !useSpringRig && this.conf.rider_anchor.enable;
            const baseFollowTime = riderBody
                ? this._getBodyFollowTime()
                : (useSpringRig ? 0 : this._getBaseCameraFollowTime());
            this.orbitPosPhys = this._springArm.applyFinalCameraFlow(
                this.orbitPosPhys,
                baseOrbitDesired,
                baseFollowTime,
                delta,
                riderBody ? this._getBodyMaxLag() : 0,
            );
            this._resetCollisionRayDebug();
            const rigOffset = this._verticalRig.offset;
            // Origin проверок — свежий socket этого кадра (rawFocus): солвер
            // охраняет фактическую линию взгляда на птицу, а не точку, где она
            // была несколько кадров назад (запаздывающий anchor).
            const collisionFocus = this._pullInRigFocus.copy(rawCameraFocus).add(rigOffset);
            const collisionDesired = this._pullInRigDesired.copy(this.orbitPosPhys).add(rigOffset);
            const result = this._collisionSolver.resolvePullInTarget(
                mesh,
                collisionFocus,
                collisionDesired,
                this._pullInRigSafeTarget,
                collisionDebugExpanded,
                actorCenter,
                actorRadiusXZ,
                actorRadiusY,
            );
            this._syncCollisionSolverMetrics();
            hybridActorConstraint = result.actorConstrained;
            baseOrbitConstrained = result.constrained;
            baseOrbitTarget = result.constrained
                ? this._pullInSafeTarget.copy(this._pullInRigSafeTarget).sub(rigOffset)
                : this.orbitPosPhys;
        } else if (riderHybridCollision) {
            // Rider Composition уже владеет поступательной вязкостью. Spring
            // Arm остаётся жёстким относительно anchor; collision — последний
            // stateless projection и не создаёт отдельного recovery-таймера.
            if (!this.orbitPosPhys) {
                this.orbitPosPhys = baseOrbitDesired.clone();
            } else {
                this.orbitPosPhys.copy(baseOrbitDesired);
            }
            const rigOffset = this._verticalRig.offset;
            const collisionOrbitFocus = this._pullInRigFocus.copy(cameraFocus).add(rigOffset);
            // Visibility проверяется от фактического socket птицы. Motion Rig
            // художественно сдвигает композицию, но не перемещает саму модель.
            const visibilityFocus = this._tmpCollisionDesired.copy(rawCameraFocus);
            const collisionDesired = this._pullInRigDesired.copy(baseOrbitDesired).add(rigOffset);
            const result = this._collisionSolver.resolveRiderHybridTarget(
                mesh,
                collisionOrbitFocus,
                visibilityFocus,
                collisionDesired,
                actorCenter,
                actorRadiusXZ,
                actorRadiusY,
                this._pullInRigSafeTarget,
                collisionDebugExpanded,
            );
            this._syncCollisionSolverMetrics();
            hybridGroundClamp = result.hasGroundClamp;
            hybridRayCollision = result.hasRayCollision;
            hybridLift = result.hasLift;
            hybridPull = result.hasPull;
            hybridActorConstraint = result.actorConstrained;
            baseOrbitConstrained = result.constrained;
            baseOrbitTarget = result.constrained
                ? this._pullInSafeTarget.copy(this._pullInRigSafeTarget).sub(rigOffset)
                : baseOrbitDesired;
        } else if (collisionLayerEnabled) {
            baseOrbitTarget = this._applyCollisionToOrbit(mesh, cameraFocus, baseOrbitDesired, focus);
            baseOrbitConstrained = baseOrbitTarget.distanceToSquared(baseOrbitDesired) > 0.000001;
            if (!this.orbitPosPhys) {
                this.orbitPosPhys = baseOrbitTarget.clone();
            }
            this.orbitPosPhys.copy(baseOrbitTarget);
            this._applyCollisionToOrbitState(mesh, cameraFocus, this.orbitPosPhys, focus);
        } else {
            baseOrbitTarget = baseOrbitDesired;
            if (!this.orbitPosPhys) {
                this.orbitPosPhys = baseOrbitDesired.clone();
            } else {
                this.orbitPosPhys.copy(baseOrbitDesired);
            }
        }
        if (!this.posPhys) {
            this.posPhys = baseOrbitTarget.clone();
        }
        const orbitTarget = this._tmpOrbitTarget.copy(
            pullInCollision || riderHybridCollision ? baseOrbitTarget : this.orbitPosPhys,
        );

        let groundMinY: number | null = null;
        let hasGroundClamp = false;
        let hasRayCollision = false;
        let collisionConstrained = false;
        let collisionLift = 0;
        let camera1 = orbitTarget;
        let rayLiftCamera: Vector3 | null = null;
        let rayRawCamera = orbitTarget;
        let rawCollisionTarget = orbitTarget;
        let camera2 = orbitTarget;

        if (pullInCollision) {
            hasRayCollision = baseOrbitConstrained;
            collisionConstrained = baseOrbitConstrained;
            camera1 = baseOrbitTarget;
            rayRawCamera = this.orbitPosPhys;
            rawCollisionTarget = baseOrbitTarget;
            camera2 = baseOrbitTarget;
            orbitTarget.copy(baseOrbitTarget);
            this._updatePullInCamera(
                rawCameraFocus,
                baseOrbitTarget,
                baseOrbitConstrained,
                hybridActorConstraint,
                delta,
            );
            groundMinY = this._getGroundMinY(
                mesh,
                this._pullInRigSafeTarget.copy(this.posPhys).add(this._verticalRig.offset),
            );
            this._resetCollisionResponseState();
            this._resetCollisionAdoptState();
            this._collisionConstraintHoldT = 0;
            this._wasCollisionConstrained = this._pullInCollisionActive;
            this._wasCollisionTargetConstrained = baseOrbitConstrained;
        } else if (riderHybridCollision) {
            this._resetPullInCollisionState();
            hasGroundClamp = hybridGroundClamp;
            hasRayCollision = hybridRayCollision;
            collisionConstrained = baseOrbitConstrained || hybridActorConstraint;
            camera1 = baseOrbitTarget;
            rayRawCamera = baseOrbitDesired;
            rayLiftCamera = hybridLift ? baseOrbitTarget : null;
            rawCollisionTarget = baseOrbitTarget;
            camera2 = baseOrbitTarget;
            orbitTarget.copy(baseOrbitTarget);
            if (!this.posPhys) {
                this.posPhys = baseOrbitTarget.clone();
            } else {
                this.posPhys.copy(baseOrbitTarget);
            }
            groundMinY = this._getGroundMinY(
                mesh,
                this._pullInRigSafeTarget.copy(this.posPhys).add(this._verticalRig.offset),
            );
            collisionLift = Math.max(0, baseOrbitTarget.y - baseOrbitDesired.y);
            this._resetCollisionResponseState();
            this._resetCollisionAdoptState();
            this._collisionConstraintHoldT = 0;
            this._wasCollisionConstrained = collisionConstrained;
            this._wasCollisionTargetConstrained = collisionConstrained;
        } else if (collisionLayerEnabled) {
            this._resetPullInCollisionState();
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
            // Adopt по умолчанию OFF: collision не переписывает orbit anchor
            // вовсе (raw→safe→final). ORIENTATION — Legacy-режим, адоптирует
            // только yaw/pitch (радиус штанги неприкосновенен).
            if (constrained && this.conf.collision.adopt_mode === "ORIENTATION") {
                const adoptFrom = baseOrbitConstrained ? baseOrbitDesired : this.orbitPosPhys;
                const adoptTarget = baseOrbitConstrained
                    ? baseOrbitTarget
                    : this._tmpCollisionAdoptTarget.copy(collisionTarget);
                this._adoptCollisionOrbitState(mesh, cameraFocus, adoptFrom, adoptTarget, delta, focus);
            } else {
                this._resetCollisionAdoptState();
            }
            this._stabilizeFinalCameraVelocityOnCollisionRelease(collisionTarget, constrained);
            this.posPhys = this._springArm.applyFinalCameraFlow(this.posPhys, collisionTarget, this._getFinalCameraFollowTime(), delta);
            groundMinY = this._getGroundMinY(mesh, collisionTarget);
            this._wasCollisionConstrained = constrained || this.posPhys.distanceToSquared(collisionTarget) > 0.000001;
            this._wasCollisionTargetConstrained = constrained;
        } else {
            this._collisionSolver.samples.length = 0;
            this._resetCollisionRayDebug();
            this._resetCollisionResponseState();
            this._resetCollisionAdoptState();
            this._resetPullInCollisionState();
            const riderBody = !useSpringRig && this.conf.rider_anchor.enable;
            const followTime = useSpringRig
                ? 0
                : riderBody
                ? this._getBodyFollowTime()
                : this._getFinalCameraFollowTime();
            this.posPhys = this._springArm.applyFinalCameraFlow(
                this.posPhys,
                orbitTarget,
                followTime,
                delta,
                riderBody ? this._getBodyMaxLag() : 0,
            );
            this._wasCollisionConstrained = false;
            this._wasCollisionTargetConstrained = false;
        }

        const renderCameraPos = this._jumpRigCameraPos.copy(this.posPhys).add(this._verticalRig.offset);
        // Последний safety post-process: рендер-позиция (после сглаживаний и
        // rig-offset) не может оказаться под поверхностью или внутри объёма
        // персонажа. Правится только рендер-точка кадра — posPhys, орбита,
        // focus и character-state не корректируются.
        let renderGroundMinY: number | null = null;
        if (collisionLayerEnabled && this.conf.collision.surface_enable) {
            renderGroundMinY = this._getGroundMinY(mesh, renderCameraPos);
            renderCameraPos.y = Math.max(renderCameraPos.y, renderGroundMinY);
            if (actorCenter && this._collisionSolver.projectActorExclusionPoint(
                renderCameraPos,
                actorCenter,
                actorRadiusXZ,
                actorRadiusY,
            )) {
                // Вынос из объёма персонажа мог сменить XZ — ground повторно.
                renderGroundMinY = this._getGroundMinY(mesh, renderCameraPos);
                renderCameraPos.y = Math.max(renderCameraPos.y, renderGroundMinY);
            }
        }
        this._collisionDiag.ground_clearance = renderGroundMinY === null
            ? 9
            : this._roundDiag(renderCameraPos.y - renderGroundMinY);
        const renderLookAtBase = this._updateRenderLookAtFocus(lookAtFocus, delta);
        // lookAt идёт с focus напрямую, без компенсации flow-lag (бывший
        // look_lock удалён): перенос лага position на цель взгляда подмешивал
        // высокочастотный шум damping'а в точку, которую глаз держит в кадре.
        // Естественный наклон к птице при манёврах — ощущение веса подвеса.
        const renderLookAt = this._jumpRigLookAt.copy(renderLookAtBase).add(this._verticalRig.offset);
        // High-signal collision state is always available to the lightweight
        // trace. Detailed diagnostics remain opt-in and may reset their own
        // histories after this frame.
        this._collisionDiag.constrained = collisionConstrained ? 1 : 0;
        this._collisionDiag.ground_c = hasGroundClamp ? 1 : 0;
        this._collisionDiag.ray_c = hasRayCollision ? 1 : 0;
        this._collisionDiag.lift_c = hybridLift ? 1 : 0;
        this._collisionDiag.pull_c = hybridPull ? 1 : 0;
        this._collisionDiag.actor_c = hybridActorConstraint ? 1 : 0;
        this._actorExclusionDebug.constrained = hybridActorConstraint ? 1 : 0;
        this._trace.updateFrameTrace(renderCameraPos, renderLookAt, delta, this._verticalRig.offsetY);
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
            hasHybridLift: hybridLift,
            hasHybridPull: hybridPull,
            hasActorConstraint: hybridActorConstraint,
            constraintHoldT: this._collisionConstraintHoldT,
            adoptActive: this._collisionAdoptActive,
        });

        // Debug-preview state с клонами строится только при видимом debug:
        // в обычном runtime это убирает ~20 аллокаций Vector3 каждый кадр.
        if (this._isDebugVisible(debugVisible) || this.conf.debug.preview === true) {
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
                collisionEnabled: collisionLayerEnabled,
                samples: this._collisionSolver.samples,
                sceneCamera: camera,
                motionSelf: (cameraMotionState?.selfVelocity ?? new Vector3()).clone(),
                motionWorld: (cameraMotionState?.worldVelocity ?? new Vector3()).clone(),
                motionTotal: (cameraMotionState?.totalVelocity ?? new Vector3()).clone(),
                riderAnchor: !useSpringRig && this.conf.rider_anchor.enable && this.conf.rider_anchor.debug
                    ? this._focusRail.riderAnchor.clone()
                    : null,
                riderGap: !useSpringRig && this.conf.rider_anchor.enable && this.conf.rider_anchor.debug
                    ? this._focusRail.riderGap.clone()
                    : null,
                riderVolume: !useSpringRig && this.conf.rider_anchor.enable && this.conf.rider_anchor.debug
                    ? {
                        forward: this.conf.rider_anchor.forward,
                        back: this.conf.rider_anchor.back,
                        side: this.conf.rider_anchor.side,
                        up: this.conf.rider_anchor.up,
                        down: this.conf.rider_anchor.down,
                        hardScale: this.conf.rider_anchor.hard_scale,
                    }
                    : null,
                riderMode: this._focusRail.riderModeNum,
                riderInside: this._focusRail.riderInside,
                heroYaw: cameraMotionState?.poseYaw ?? 0,
                actorCenter: actorCenter
                    ? this._actorBoundsCenter.clone()
                    : null,
                actorRadiusXZ,
                actorRadiusY,
                springRig: useSpringRig && (
                    this.conf.spring_rig.focus.debug
                    || this.conf.spring_rig.operator.debug
                ) ? {
                    focusTarget: this._springRig.focusTarget.clone(),
                    focusPoint: this._springRig.focusPoint.clone(),
                    focusRadius: this.conf.spring_rig.focus.radius,
                    operatorTarget: this._springRig.operatorTarget.clone(),
                    operatorPoint: this._springRig.operatorPoint.clone(),
                    operatorRadius: this.conf.spring_rig.operator.radius,
                } : null,
            }, this._isDebugVisible(debugVisible));
        } else {
            this._debugRenderer.setVisible(false);
        }

        if (!this.conf.enable) {
            // Observer mode: HeroCamera продолжает считать свой preview/debug,
            // но никогда не пишет transform внешней scene-camera.
            this._resetRenderLookAtFocus();
            return;
        }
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
        this._springArm.syncAnchorFromConfig();
    }

    private _snapRuntimeCamera(cameraFocus: Vector3) {
        const target = this._springArm.calcAnchorCameraPos(cameraFocus, this._baseOrbitDesired);
        this._springRig.snap(cameraFocus, target);
        if (this.orbitPosPhys) {
            this.orbitPosPhys.copy(target);
        } else {
            this.orbitPosPhys = target.clone();
        }
        if (this.posPhys) {
            this.posPhys.copy(target);
        } else {
            this.posPhys = target.clone();
        }
        this.pos.copy(target);
        this._springArm.snapFinalCameraFlow(target);
        this._renderLookAtFocus.copy(cameraFocus);
        this._lastRenderLookAtTarget.copy(cameraFocus);
        this._hasRenderLookAtFocus = true;
        this._hasLastRenderLookAtTarget = true;
        this._resetCollisionState();
    }

    private _readNumber(value: unknown, fallback: number) {
        const n = Number(value);
        return Number.isFinite(n) ? n : fallback;
    }

    private _syncDebugPreview(state: HeroCameraDebugState, show: boolean) {
        this._debugRenderer.sync(state, {
            show,
            preview: this.conf.debug.preview === true,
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
            || (!this.conf.spring_rig.enable && this.conf.debug.focus === true)
            || (this.conf.spring_rig.enable && this.conf.spring_rig.focus.debug === true)
            || (this.conf.spring_rig.enable && this.conf.spring_rig.operator.debug === true)
            || (!this.conf.spring_rig.enable && this.conf.rider_anchor.enable && this.conf.rider_anchor.debug === true)
            || this.conf.collision.actor_exclusion.debug === true
            || this._isCollisionDebugVisible();
    }

    private _isCollisionDebugVisible() {
        if (this.conf.debug.collision !== true) {
            return false;
        }
        if (
            this.conf.spring_rig.enable
            && this.conf.camera_lab.enable
            && !this.conf.camera_lab.collision
        ) {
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
        out?: Vector3,
    ) {
        return this._collisionSolver.calcOrbitCameraPos(focus, pitch, yaw, radius, out);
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
        this._springArm.syncAnchorFromConfig();
        this.orbitPosPhys = camera.position.clone();
        this.posPhys = camera.position.clone();
        this.pos.copy(camera.position);
    }

    private _getGroundMinY(mesh: MorphMesh, cameraPos: Vector3) {
        return this._collisionSolver.getGroundMinY(mesh, cameraPos);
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

    // Отдельного сглаживания lookAt здесь нет: exp-lerp с собственным
    // таймингом рассинхронизировал lookAt с позицией камеры (у неё свой
    // smoothDamp в camera lag SpringArm'а) и давал pitch-дрожь. lookAt идёт
    // с focus напрямую; вертикальные события двигают весь подвес через
    // Vertical Rig (jump/fall/ride offset применяется к обоим концам).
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

    private _resetRenderLookAtFocus() {
        this._hasRenderLookAtFocus = false;
        this._hasLastRenderLookAtTarget = false;
        this._collisionDiag.look_target_step = 0;
        this._collisionDiag.look_step = 0;
        this._collisionDiag.look_dist = 0;
    }

    private _getFinalCameraFollowTime() {
        let followTime = this._getBaseCameraFollowTime();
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

    private _getBaseCameraFollowTime() {
        return Math.max(0, this._readNumber(this.conf.cam_follow_t, 0));
    }

    // Body Follower (rider-путь): позиционный damping камеры за anchor.
    private _getBodyFollowTime() {
        return Math.max(0, this._readNumber(this.conf.rider_anchor.damping_t, 0));
    }

    private _getBodyMaxLag() {
        return Math.max(0, this._readNumber(this.conf.rider_anchor.max_lag, 0));
    }

    private _updatePullInCamera(
        focus: Vector3,
        safeTarget: Vector3,
        constrained: boolean,
        actorConstrained: boolean,
        delta: number,
    ) {
        if (!this.posPhys) {
            this.posPhys = safeTarget.clone();
        }

        const targetLength = this._pullInDirection.copy(safeTarget).sub(focus).length();
        if (targetLength <= 0.000001) {
            this.posPhys.copy(focus);
            this._pullInArmLength = 0;
            this._pullInCollisionActive = constrained;
            return;
        }
        this._pullInDirection.multiplyScalar(1 / targetLength);

        // Actor Exclusion is a hard safety volume. Unlike terrain pull-out it
        // must apply immediately even when escaping the actor increases the
        // arm length; smoothing here would render frames from inside the mesh.
        if (actorConstrained) {
            this._pullInArmLength = targetLength;
            this.posPhys.copy(safeTarget);
            this._pullInCollisionActive = constrained;
            return;
        }

        if (!this._pullInCollisionActive && !constrained) {
            this._pullInArmLength = targetLength;
            this.posPhys.copy(safeTarget);
            return;
        }

        if (!this._pullInCollisionActive) {
            this._pullInArmLength = Math.max(0, this.posPhys.distanceTo(focus));
        }
        this._pullInCollisionActive = true;

        if (targetLength < this._pullInArmLength) {
            // Hard safety: вход в препятствие не сглаживается сквозь terrain.
            this._pullInArmLength = targetLength;
        } else {
            const pullOutTime = Math.max(0, this._readNumber(this.conf.collision.pull_out_t, 0));
            const blend = pullOutTime <= 0.000001
                ? 1
                : 1 - Math.exp(-Math.max(0, delta) / Math.max(0.001, pullOutTime));
            this._pullInArmLength += (targetLength - this._pullInArmLength) * MathUtils.clamp(blend, 0, 1);
        }

        this.posPhys.copy(focus).addScaledVector(this._pullInDirection, this._pullInArmLength);
        if (!constrained && Math.abs(targetLength - this._pullInArmLength) <= 0.0005) {
            this._pullInArmLength = targetLength;
            this.posPhys.copy(safeTarget);
            this._pullInCollisionActive = false;
        }
    }

    private _resetPullInCollisionState() {
        this._pullInCollisionActive = false;
        this._pullInArmLength = 0;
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
        const velocityY = this._springArm.finalCameraVelocity.y;
        if (Math.abs(targetDeltaY) <= 0.000001 || Math.abs(velocityY) <= 0.000001) return;

        if (Math.sign(targetDeltaY) === Math.sign(velocityY)) {
            this._springArm.finalCameraVelocity.y = 0;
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
        this._springArm.setAnchorOrientationFromPosition(focus, this.orbitPosPhys);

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
        this._resetPullInCollisionState();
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
}
