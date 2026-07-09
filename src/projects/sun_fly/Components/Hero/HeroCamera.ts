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
import { addConfigDebugToggle, addConfigDescriptionList, addConfigResetButton, addCustomBezierControl, addMonitorList, CustomBezierControl } from "../../../../base/tweakpane/TweakpaneTools";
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
    HERO_CAMERA_COLLISION_DIAG_INFO,
    HERO_CAMERA_COLLISION_DIAG_MONITORS,
    HERO_CAMERA_COLLISION_MONITORS,
    HERO_CAMERA_COLLISION_INFO,
    HERO_CAMERA_FOCUS_GRIP_INFO,
    HERO_CAMERA_FOCUS_INFO,
    HERO_CAMERA_FOCUS_MONITORS,
    HERO_CAMERA_FOCUS_POSITION_INFO,
    HERO_CAMERA_FOCUS_REACTION_INFO,
    HERO_CAMERA_FOCUS_SAFETY_INFO,
    HERO_CAMERA_FOLLOW_INFO,
    HERO_CAMERA_JUMP_INFO,
    HERO_CAMERA_ORBIT_INPUT_INFO,
    HERO_CAMERA_ROOT_INFO,
    HERO_CAMERA_ZOOM_INPUT_INFO,
} from "./HeroCameraGuiMeta";
import {
    HeroCameraDebugFactory,
    HeroCameraDebugRenderer,
    HeroCameraDebugState,
} from "./HeroCameraDebugRenderer";

type HeroCameraGuiContext = {
    getSceneCamera: () => PerspectiveCamera;
    getFocusPoint: () => Vector3;
};

type HeroCameraFocusTraceSample = {
    frame: number;
    t: number;
    dt: number;
    raw_y: number;
    anchor_y: number;
    visual_y: number;
    look_y: number;
    raw_dy: number;
    anchor_dy: number;
    visual_dy: number;
    look_dy: number;
    self_y: number;
    world_y: number;
    raw_total_y: number;
    reaction_y: number;
    motion_k: number;
    anchor_gap_y: number;
    anchor_deadzone_y: number;
    auto_deadzone_y: number;
    motion_deadband_y: number;
    motion_target_y: number;
    motion_dir: number;
    stable_gap_y: number;
    stable_sleep: number;
    explicit_k: number;
    vertical_intent: number;
    jump_k: number;
    double_jump_k: number;
    jump_motion_k: number;
    dive_k: number;
    fall_k: number;
    look_offset_y: number;
    jump_offset_y: number;
};

type HeroCameraFocusTraceApi = {
    enabled: boolean;
    size: number;
    latest: () => HeroCameraFocusTraceSample | null;
    dump: () => HeroCameraFocusTraceSample[];
    clear: () => void;
};

type HeroCameraTraceGlobal = typeof globalThis & {
    __sunFlyCameraTrace?: HeroCameraFocusTraceApi;
};

export class HeroCamera {
    conf: HeroCameraConfig = createHeroCameraConfigDefaults();

    readonly confConst = {
        rotateSpeed: 2.2,
        pitchMin: -1.25,
        pitchMax: 1.2,
        radiusMin: 0.1,
        radiusMax: 3,
        collisionSolveIterations: 14,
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
    private readonly _tmpDiagViewDir = new Vector3();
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
    private readonly _jumpRigOffset = new Vector3();
    private readonly _jumpRigCameraPos = new Vector3();
    private readonly _jumpRigLookAt = new Vector3();
    private readonly _renderLookAtFocus = new Vector3();
    private readonly _lastRenderLookAtTarget = new Vector3();
    private readonly _prevFocusDebugRaw = new Vector3();
    private readonly _prevFocusDebugAnchor = new Vector3();
    private readonly _prevFocusDebugVisual = new Vector3();
    private readonly _prevFocusDebugLook = new Vector3();
    private readonly _prevTraceCameraPos = new Vector3();
    private readonly _prevTraceLookAt = new Vector3();
    private readonly _focusTrace: HeroCameraFocusTraceSample[] = [];
    private _frameTraceBucket: Record<string, number> | null = null;
    private _focusMotionDir = 0;
    private _focusMotionDirHoldT = 0;
    private _focusMotionTargetY = Number.NaN;
    private _focusMotionTargetDir = 0;
    private _focusAnchorY = 0;
    private _hasFocusAnchorY = false;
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
        final_clamp_jump: 0,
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
    };
    private readonly _diagPrevRawCollision = new Vector3();
    private readonly _diagPrevResponseCollision = new Vector3();
    private readonly _diagPrevFinalCamera = new Vector3();
    private readonly _diagPrevViewDir = new Vector3();
    private _diagPrevRawValid = false;
    private _diagPrevResponseValid = false;
    private _diagPrevFinalValid = false;
    private _diagPrevViewDirValid = false;
    private _collisionDiagResponseReset = 0;
    private _collisionDiagAdoptReset = 0;
    private _collisionDiagLastLogAt = 0;
    private _hasLastFinalCameraTarget = false;
    private _hasRenderLookAtFocus = false;
    private _hasLastRenderLookAtTarget = false;
    private _hasPrevFocusDebug = false;
    private _hasPrevFrameTrace = false;
    private _prevTraceViewPitch = 0;
    private _focusTraceApi: HeroCameraFocusTraceApi | null = null;
    private _focusTraceFrame = 0;
    private _focusTraceEnabled = false;
    private _focusTraceLastLogAt = 0;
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
        const cameraFolder = this._cameraFolder = rootFolder.addFolder({
            title: "Camera",
            expanded: false
        }).on("fold", () => {
            this.setDebugVisible(this._rootDebugVisible);
        });

        const onCameraChange = () => {
            this._normalizeConfig();
            this.refresh({
                save: true,
                focus: context.getFocusPoint(),
                debugVisible: true,
            });
        };

        cameraFolder.addInput(this.conf, "enable").on("change", onCameraChange);
        addConfigDescriptionList({
            folder: cameraFolder,
            expanded: false,
            items: HERO_CAMERA_ROOT_INFO,
        });
        addConfigDebugToggle({
            folder: cameraFolder,
            model: this.conf.debug as unknown as Record<string, any>,
            key: "camera",
            title: "D",
            tooltip: "Camera debug preview",
            onChange: onCameraChange,
        });

        const followFolder = this._followFolder = cameraFolder.addFolder({
            title: "Follow",
            expanded: false,
        });
        followFolder.addInput(this.conf, "radius", {
            min: this.confConst.radiusMin,
            max: this.confConst.radiusMax,
            step: 0.01
        }).on("change", onCameraChange);
        followFolder.addInput(this.conf, "radius_min", {
            label: "radius_min",
            min: this.confConst.radiusMin,
            max: this.confConst.radiusMax,
            step: 0.01
        }).on("change", onCameraChange);
        followFolder.addInput(this.conf, "radius_max", {
            label: "radius_max",
            min: this.confConst.radiusMin,
            max: this.confConst.radiusMax,
            step: 0.01
        }).on("change", onCameraChange);
        followFolder.addInput(this.conf, "focus_offset", {
            label: "focus_offset",
            step: 0.01,
        }).on("change", onCameraChange);
        followFolder.addInput(this.conf.param, "yaw", {
            min: -Math.PI * 2,
            max: Math.PI * 2,
            step: 0.001
        }).on("change", onCameraChange);
        followFolder.addInput(this.conf.param, "pitch", {
            min: this.confConst.pitchMin,
            max: this.confConst.pitchMax,
            step: 0.001
        }).on("change", onCameraChange);
        followFolder.addInput(this.conf, "cam_follow_t", {
            label: "cam_follow_t",
            min: 0,
            max: 3,
            step: 0.001
        }).on("change", onCameraChange);
        followFolder.addInput(this.conf, "look_lock", {
            label: "look_lock",
        }).on("change", onCameraChange);

        const zoomInputFolder = followFolder.addFolder({
            title: "Zoom input",
            expanded: false,
        });
        zoomInputFolder.addInput(this.conf, "zoom_t", {
            label: "zoom_t",
            min: 0,
            max: 2,
            step: 0.001
        }).on("change", onCameraChange);
        zoomInputFolder.addInput(this.conf.zoom_input, "sensitivity", {
            label: "sensitivity",
            min: 0,
            max: 0.5,
            step: 0.001,
        }).on("change", onCameraChange);
        zoomInputFolder.addInput(this.conf.zoom_input, "pinch_k", {
            label: "pinch_k",
            min: 0,
            max: 12,
            step: 0.001,
        }).on("change", onCameraChange);
        addConfigDescriptionList({
            folder: zoomInputFolder,
            expanded: false,
            model: this._zoomInputDebug,
            monitors: [
                { key: "radius_target", label: "target", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "radius_anchor", label: "anchor", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "wheel_step", label: "wheel", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "pinch_step", label: "pinch", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "touch_device", label: "touch", format: (v: number) => Number(v || 0).toFixed(0) },
            ],
            items: HERO_CAMERA_ZOOM_INPUT_INFO,
        });
        addConfigDescriptionList({
            folder: followFolder,
            expanded: false,
            items: HERO_CAMERA_FOLLOW_INFO,
        });
        const orbitInputFolder = followFolder.addFolder({
            title: "Orbit input",
            expanded: false,
        });
        orbitInputFolder.addInput(this.conf.orbit_input, "enable", { label: "enable" }).on("change", onCameraChange);
        orbitInputFolder.addInput(this.conf.orbit_input, "mode", {
            label: "mode",
            options: {
                ALWAYS: "ALWAYS",
                TOUCH_ONLY: "TOUCH_ONLY",
                DESKTOP_ONLY: "DESKTOP_ONLY",
            },
        }).on("change", onCameraChange);
        orbitInputFolder.addInput(this.conf.orbit_input, "yaw_t", {
            label: "yaw_t",
            min: 0,
            max: 1,
            step: 0.001,
        }).on("change", onCameraChange);
        orbitInputFolder.addInput(this.conf.orbit_input, "pitch_t", {
            label: "pitch_t",
            min: 0,
            max: 1,
            step: 0.001,
        }).on("change", onCameraChange);
        orbitInputFolder.addInput(this.conf.orbit_input, "yaw_max_speed", {
            label: "yaw_max_v",
            min: 0,
            max: 30,
            step: 0.01,
        }).on("change", onCameraChange);
        orbitInputFolder.addInput(this.conf.orbit_input, "pitch_max_speed", {
            label: "pitch_max_v",
            min: 0,
            max: 30,
            step: 0.01,
        }).on("change", onCameraChange);
        addConfigDescriptionList({
            folder: orbitInputFolder,
            expanded: false,
            model: this._orbitInputDebug,
            monitors: [
                { key: "yaw_target", label: "yaw_target", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "yaw_anchor", label: "yaw_anchor", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "yaw_error", label: "yaw_error", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "pitch_target", label: "pitch_target", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "pitch_anchor", label: "pitch_anchor", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "pitch_error", label: "pitch_error", format: (v: number) => Number(v || 0).toFixed(3) },
            ],
            items: HERO_CAMERA_ORBIT_INPUT_INFO,
        });
        addConfigDebugToggle({
            folder: followFolder,
            model: this.conf.debug as unknown as Record<string, any>,
            key: "follow",
            title: "D",
            tooltip: "Camera follow debug",
            onChange: onCameraChange,
        });

        const focusFolder = cameraFolder.addFolder({
            title: "Focus",
            expanded: false,
        });
        focusFolder.addInput(this.conf.focus, "enable", { label: "enable" }).on("change", onCameraChange);
        addConfigResetButton({
            folder: focusFolder,
            target: this.conf.focus as unknown as Record<string, any>,
            getDefaults: () => createHeroCameraConfigDefaults().focus as unknown as Record<string, any>,
            tooltip: "Reset Focus to defaults",
            onReset: () => {
                this.refresh({
                    save: true,
                    focus: context.getFocusPoint(),
                    debugVisible: true,
                });
            },
        });

        const focusPositionFolder = focusFolder.addFolder({
            title: "Position",
            expanded: false,
        });
        focusPositionFolder.addInput(this.conf.focus, "xz_t", {
            label: "xz_t",
            min: 0,
            max: 1,
            step: 0.001,
        }).on("change", onCameraChange);
        focusPositionFolder.addInput(this.conf.focus, "anchor_enable", {
            label: "anchor",
        }).on("change", onCameraChange);
        focusPositionFolder.addInput(this.conf.focus, "anchor_t", {
            label: "anchor_t",
            min: 0,
            max: 1,
            step: 0.001,
        }).on("change", onCameraChange);
        focusPositionFolder.addInput(this.conf.focus, "stability_enable", {
            label: "stability",
        }).on("change", onCameraChange);
        focusPositionFolder.addInput(this.conf.focus, "stability_px", {
            label: "stability_px",
            min: 0,
            max: 240,
            step: 1,
        }).on("change", onCameraChange);
        addConfigDescriptionList({
            folder: focusPositionFolder,
            expanded: false,
            items: HERO_CAMERA_FOCUS_POSITION_INFO,
        });

        const focusYFolder = focusFolder.addFolder({
            title: "Y follow",
            expanded: false,
        });
        focusYFolder.addInput(this.conf.focus, "self_y_t", {
            label: "self_y_t",
            min: 0,
            max: 1.5,
            step: 0.001,
        }).on("change", onCameraChange);
        focusYFolder.addInput(this.conf.focus, "rise_y_t", {
            label: "rise_y_t",
            min: 0,
            max: 2,
            step: 0.001,
        }).on("change", onCameraChange);
        focusYFolder.addInput(this.conf.focus, "fall_y_t", {
            label: "fall_y_t",
            min: 0,
            max: 2,
            step: 0.001,
        }).on("change", onCameraChange);
        focusYFolder.addInput(this.conf.focus, "world_y_t", {
            label: "world_y_t",
            min: 0,
            max: 2,
            step: 0.001,
        }).on("change", onCameraChange);
        focusYFolder.addInput(this.conf.focus, "ground_y_t", {
            label: "ground_y_t",
            min: 0,
            max: 2,
            step: 0.001,
        }).on("change", onCameraChange);
        focusYFolder.addInput(this.conf.focus, "ground_h", {
            label: "ground_h",
            min: 0.001,
            max: 3,
            step: 0.001,
        }).on("change", onCameraChange);
        addConfigDescriptionList({
            folder: focusYFolder,
            expanded: false,
            items: HERO_CAMERA_FOCUS_GRIP_INFO,
        });

        const focusReactionFolder = focusFolder.addFolder({
            title: "Reaction",
            expanded: false,
        });
        const focusReactionSignalFolder = focusReactionFolder.addFolder({
            title: "Signal",
            expanded: true,
        });
        focusReactionSignalFolder.addInput(this.conf.focus, "vertical_deadzone", {
            label: "vertical_deadzone",
            min: 0,
            max: 1,
            step: 0.001,
        }).on("change", onCameraChange);
        focusReactionSignalFolder.addInput(this.conf.focus, "vertical_full_v", {
            label: "vertical_full_v",
            min: 0.001,
            max: 8,
            step: 0.001,
        }).on("change", onCameraChange);
        focusReactionSignalFolder.addInput(this.conf.focus, "vertical_signal_t", {
            label: "vertical_signal_t",
            min: 0,
            max: 1,
            step: 0.001,
        }).on("change", onCameraChange);

        const focusReactionFlowFolder = focusReactionFolder.addFolder({
            title: "Flow",
            expanded: true,
        });
        focusReactionFlowFolder.addInput(this.conf.focus, "vertical_t", {
            label: "vertical_t",
            min: 0,
            max: 2,
            step: 0.001,
        }).on("change", onCameraChange);
        focusReactionFlowFolder.addInput(this.conf.focus, "vertical_hold_t", {
            label: "vertical_hold_t",
            min: 0,
            max: 1,
            step: 0.001,
        }).on("change", onCameraChange);
        focusReactionFlowFolder.addInput(this.conf.focus, "vertical_release_t", {
            label: "vertical_release_t",
            min: 0,
            max: 2,
            step: 0.001,
        }).on("change", onCameraChange);
        this._focusVerticalCurveControl = addCustomBezierControl({
            folder: focusReactionFlowFolder,
            model: this.conf.focus as unknown as Record<string, any>,
            curveKey: "vertical_curve",
            presetKey: "vertical_curve_preset",
            labelPreset: "vertical_curve",
            labelCurve: "vertical_curve4",
            onChange: onCameraChange,
        });

        const focusReactionAimFolder = focusReactionFolder.addFolder({
            title: "Aim",
            expanded: true,
        });
        focusReactionAimFolder.addInput(this.conf.focus, "rise_focus_y", {
            label: "rise_focus_y",
            min: -1,
            max: 1,
            step: 0.001,
        }).on("change", onCameraChange);
        focusReactionAimFolder.addInput(this.conf.focus, "fall_focus_y", {
            label: "fall_focus_y",
            min: -1,
            max: 1,
            step: 0.001,
        }).on("change", onCameraChange);
        addConfigDescriptionList({
            folder: focusReactionFolder,
            expanded: false,
            items: HERO_CAMERA_FOCUS_REACTION_INFO,
        });

        const focusSafetyFolder = focusFolder.addFolder({
            title: "Safety",
            expanded: false,
        });
        focusSafetyFolder.addInput(this.conf.focus, "auto_pitch_floor", {
            label: "auto_pitch_floor",
        }).on("change", onCameraChange);
        focusSafetyFolder.addInput(this.conf.focus, "pitch_clearance", {
            label: "pitch_clearance",
            min: 0,
            max: 0.5,
            step: 0.001,
        }).on("change", onCameraChange);
        addConfigDescriptionList({
            folder: focusSafetyFolder,
            expanded: false,
            items: HERO_CAMERA_FOCUS_SAFETY_INFO,
        });
        addConfigDescriptionList({
            folder: focusFolder,
            expanded: false,
            items: HERO_CAMERA_FOCUS_INFO,
            model: this._focusDebug,
            monitors: HERO_CAMERA_FOCUS_MONITORS,
        });
        addConfigDebugToggle({
            folder: focusFolder,
            model: this.conf.debug as unknown as Record<string, any>,
            key: "focus",
            title: "D",
            tooltip: "Camera focus debug",
            onChange: onCameraChange,
        });

        const jumpFolder = cameraFolder.addFolder({
            title: "Jump grip",
            expanded: false,
        });
        jumpFolder.addInput(this.conf.jump, "enable", { label: "enable" }).on("change", onCameraChange);
        const jumpLiftFolder = jumpFolder.addFolder({
            title: "Lift",
            expanded: true,
        });
        jumpLiftFolder.addInput(this.conf.jump, "follow_k", {
            label: "follow_k",
            min: 0,
            max: 2,
            step: 0.001,
        }).on("change", onCameraChange);
        jumpLiftFolder.addInput(this.conf.jump, "y_max", {
            label: "y_max",
            min: 0,
            max: 1,
            step: 0.001,
        }).on("change", onCameraChange);
        jumpLiftFolder.addInput(this.conf.jump, "in_t", {
            label: "in_t",
            min: 0,
            max: 1,
            step: 0.001,
        }).on("change", onCameraChange);
        const jumpFallFolder = jumpFolder.addFolder({
            title: "Fall",
            expanded: true,
        });
        jumpFallFolder.addInput(this.conf.jump, "fall_enable", {
            label: "enable",
        }).on("change", onCameraChange);
        jumpFallFolder.addInput(this.conf.jump, "fall_follow_k", {
            label: "follow_k",
            min: 0,
            max: 2,
            step: 0.001,
        }).on("change", onCameraChange);
        jumpFallFolder.addInput(this.conf.jump, "fall_y_max", {
            label: "y_max",
            min: 0,
            max: 1,
            step: 0.001,
        }).on("change", onCameraChange);
        jumpFallFolder.addInput(this.conf.jump, "fall_in_t", {
            label: "in_t",
            min: 0,
            max: 1,
            step: 0.001,
        }).on("change", onCameraChange);
        jumpFallFolder.addInput(this.conf.jump, "fall_return_t", {
            label: "return_t",
            min: 0,
            max: 2,
            step: 0.001,
        }).on("change", onCameraChange);
        const jumpReturnFolder = jumpFolder.addFolder({
            title: "Return",
            expanded: true,
        });
        jumpReturnFolder.addInput(this.conf.jump, "return_t", {
            label: "return_t",
            min: 0,
            max: 2,
            step: 0.001,
        }).on("change", onCameraChange);
        this._jumpReturnCurveControl = addCustomBezierControl({
            folder: jumpReturnFolder,
            model: this.conf.jump as unknown as Record<string, any>,
            curveKey: "return_curve",
            presetKey: "return_curve_preset",
            labelPreset: "return_curve",
            labelCurve: "return_curve4",
            onChange: onCameraChange,
        });
        jumpReturnFolder.addInput(this.conf.jump, "return_hold_t", {
            label: "hold_t",
            min: 0,
            max: 0.5,
            step: 0.001,
        }).on("change", onCameraChange);
        addConfigDescriptionList({
            folder: jumpFolder,
            expanded: false,
            model: this._jumpCameraDebug,
            monitors: [
                { key: "focus_gap", label: "focus_gap", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "target_y", label: "target_y", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "offset_y", label: "offset_y", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "jump_k", label: "jump_k", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "fall_k", label: "fall_k", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "return_hold", label: "return_hold", format: (v: number) => Number(v || 0).toFixed(3) },
            ],
            items: HERO_CAMERA_JUMP_INFO,
        });

        const cameraCollisionFolder = this._collisionFolder = cameraFolder.addFolder({
            title: "Collision",
            expanded: false
        });
        cameraCollisionFolder.addInput(this.conf.collision, "enable", { label: "enable" }).on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "surface_enable", { label: "surface" }).on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "ray_enable", { label: "ray" }).on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "collision_response_t", {
            label: "response_t",
            min: 0,
            max: 3,
            step: 0.001,
        }).on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "collision_adopt_t", {
            label: "adopt_t",
            min: 0,
            max: 5,
            step: 0.001,
        }).on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "debug_draw_mode", {
            label: "debug_draw",
            options: {
                PANEL_ONLY: "PANEL_ONLY",
                WORLD_WHEN_CAMERA_OFF: "WORLD_WHEN_CAMERA_OFF",
                WORLD_ALWAYS: "WORLD_ALWAYS",
            },
        }).on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "margin", {
            label: "margin",
            min: 0.001, max: 2, step: 0.001
        }).on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "raySamples", {
            label: "raySamples",
            min: 2, max: 64, step: 1
        }).on("change", onCameraChange);
        addConfigDescriptionList({
            folder: cameraCollisionFolder,
            expanded: false,
            items: HERO_CAMERA_COLLISION_INFO,
            model: this._collisionDebug,
            monitors: HERO_CAMERA_COLLISION_MONITORS,
        });
        addConfigDebugToggle({
            folder: cameraCollisionFolder,
            model: this.conf.debug as unknown as Record<string, any>,
            key: "collision",
            title: "D",
            tooltip: "Camera collision debug",
            onChange: onCameraChange,
        });

        const collisionDiagFolder = this._collisionDiagFolder = cameraCollisionFolder.addFolder({
            title: "Diagnostics",
            expanded: false,
        });
        collisionDiagFolder.addInput(this.conf.collision, "diag_enable", { label: "enable" }).on("change", onCameraChange);
        collisionDiagFolder.addInput(this.conf.collision, "diag_log", { label: "log" }).on("change", onCameraChange);
        collisionDiagFolder.addInput(this.conf.collision, "diag_threshold", {
            label: "threshold",
            min: 0.001,
            max: 1,
            step: 0.001,
        }).on("change", onCameraChange);
        addConfigDescriptionList({
            folder: collisionDiagFolder,
            expanded: false,
            items: HERO_CAMERA_COLLISION_DIAG_INFO,
        });
        addMonitorList({
            folder: collisionDiagFolder,
            model: this._collisionDiag,
            items: HERO_CAMERA_COLLISION_DIAG_MONITORS,
        });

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
                occlusionMinY: null,
                occlusionCameraPoint: null,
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
        const reactionY = this._getFocusReactionY(selfY, worldY, rawTotalY, motionState);
        const groundK = this._getFocusGroundK(mesh, heroFocus);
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

        const explicitK = this._getFocusAnchorExplicitK(selfY, worldY, motionState);
        if (explicitK > 0.02) {
            this._focusStableYSleep = false;
            return this._getMotionDeadbandFocusYTarget(rawY, selfY, worldY, motionState, explicitK, delta);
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

        return this._focusStableYSleep ? this._visualCameraFocus.y : rawY;
    }

    private _getFocusAnchorExplicitK(
        selfY: number,
        worldY: number,
        motionState: HeroCameraMotionState | null,
    ) {
        return Math.max(
            this._getSelfYExplicitK(selfY),
            this._getWorldYExplicitK(worldY),
            Math.abs(motionState?.verticalIntent ?? 0),
            motionState?.jumpK ?? 0,
            motionState?.doubleJumpK ?? 0,
            motionState?.jumpMotionK ?? 0,
            motionState?.diveK ?? 0,
            motionState?.fallK ?? 0,
        );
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
        rawTotalY: number,
        motionState: HeroCameraMotionState | null,
    ) {
        const preparedY = selfY + worldY;
        const explicitPhaseK = this._getFocusExplicitPhaseK(motionState);

        if (this._getSelfYExplicitK(selfY) > 0.02 || explicitPhaseK > 0.02) {
            return preparedY;
        }

        const deadzone = Math.max(0, this.conf.focus.vertical_deadzone);
        if (Math.abs(preparedY) <= deadzone || Math.abs(rawTotalY) <= deadzone) {
            return 0;
        }

        return 0;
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
        const explicitK = this._getFocusAnchorExplicitK(selfY, worldY, motionState);
        if (explicitK > 0.02) {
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
        if (groundK > 0.0001) {
            return this.conf.focus.ground_y_t;
        }
        if (Math.abs(worldY) > 0.0001) {
            return this.conf.focus.world_y_t;
        }
        return Math.max(this.conf.focus.self_y_t, Math.min(this.conf.focus.world_y_t, this.conf.focus.ground_y_t));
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
        this._updateFocusTrace(delta, rawDy, anchorDy, visualDy, lookDy, rawTotalY, reactionY);
    }

    private _updateFocusTrace(
        delta: number,
        rawDy: number,
        anchorDy: number,
        visualDy: number,
        lookDy: number,
        rawTotalY: number,
        reactionY: number,
    ) {
        const enabled = this._isCameraTraceEnabled();
        if (!enabled) {
            this._disableFocusTrace();
            return;
        }

        this._installFocusTraceApi();
        const limit = 600;
        const t = typeof performance !== "undefined" ? performance.now() : Date.now();
        const sample: HeroCameraFocusTraceSample = {
            frame: this._focusTraceFrame,
            t: Number(t.toFixed(2)),
            dt: Number(Math.max(0, delta).toFixed(5)),
            raw_y: this._focusDebug.raw_y,
            anchor_y: this._focusDebug.anchor_y,
            visual_y: this._focusDebug.visual_y,
            look_y: this._focusDebug.look_y,
            raw_dy: Number(rawDy.toFixed(5)),
            anchor_dy: Number(anchorDy.toFixed(5)),
            visual_dy: Number(visualDy.toFixed(5)),
            look_dy: Number(lookDy.toFixed(5)),
            self_y: this._focusDebug.self_y,
            world_y: this._focusDebug.world_y,
            raw_total_y: Number(rawTotalY.toFixed(4)),
            reaction_y: Number(reactionY.toFixed(4)),
            motion_k: this._focusDebug.motion_k,
            anchor_gap_y: this._focusDebug.anchor_gap_y,
            anchor_deadzone_y: this._focusDebug.anchor_deadzone_y,
            auto_deadzone_y: this._focusDebug.auto_deadzone_y,
            motion_deadband_y: this._focusDebug.motion_deadband_y,
            motion_target_y: this._focusDebug.motion_target_y,
            motion_dir: this._focusDebug.motion_dir,
            stable_gap_y: this._focusDebug.stable_gap_y,
            stable_sleep: this._focusDebug.stable_sleep,
            explicit_k: this._focusDebug.explicit_k,
            vertical_intent: this._focusDebug.vertical_intent,
            jump_k: this._focusDebug.jump_k,
            double_jump_k: this._focusDebug.double_jump_k,
            jump_motion_k: this._focusDebug.jump_motion_k,
            dive_k: this._focusDebug.dive_k,
            fall_k: this._focusDebug.fall_k,
            look_offset_y: this._focusDebug.look_y_offset,
            jump_offset_y: Number(this._jumpRigOffsetY.toFixed(4)),
        };

        if (this._focusTrace.length < limit) {
            this._focusTrace.push(sample);
        } else {
            this._focusTrace[this._focusTraceFrame % limit] = sample;
        }
        this._focusTraceFrame += 1;
        this._focusTraceEnabled = true;
        if (this._focusTraceApi) {
            this._focusTraceApi.enabled = true;
            this._focusTraceApi.size = this._focusTrace.length;
        }
    }

    private _isCameraTraceEnabled() {
        return this._isCameraTraceUrlEnabled()
            || this.conf.debug.camera === true
            || this.conf.debug.follow === true
            || this.conf.debug.focus === true
            || this.conf.collision.diag_enable === true;
    }

    private _isCameraTraceUrlEnabled() {
        if (typeof window === "undefined") return false;
        const query = window.location?.search ?? "";
        return query.includes("cameraTrace=1") || query.includes("camera_trace=1");
    }

    private _installFocusTraceApi() {
        if (this._focusTraceApi) return;

        this._focusTraceApi = {
            enabled: false,
            size: 0,
            latest: () => this._getFocusTraceDump().at(-1) ?? null,
            dump: () => this._getFocusTraceDump(),
            clear: () => this._clearFocusTrace(),
        };
        (globalThis as HeroCameraTraceGlobal).__sunFlyCameraTrace = this._focusTraceApi;
    }

    private _getFocusTraceDump() {
        const limit = this._focusTrace.length;
        if (limit <= 0 || this._focusTraceFrame <= limit) {
            return this._focusTrace.slice();
        }
        const start = this._focusTraceFrame % limit;
        return this._focusTrace.slice(start).concat(this._focusTrace.slice(0, start));
    }

    private _clearFocusTrace() {
        this._focusTrace.length = 0;
        this._focusTraceFrame = 0;
        if (this._focusTraceApi) {
            this._focusTraceApi.size = 0;
        }
    }

    private _disableFocusTrace() {
        if (!this._focusTraceEnabled) return;
        this._clearFocusTrace();
        this._focusTraceEnabled = false;
        if (this._focusTraceApi) {
            this._focusTraceApi.enabled = false;
        }
    }

    private _updateCameraFrameTrace(renderCameraPos: Vector3, renderLookAt: Vector3, delta: number) {
        if (!this._isCameraTraceEnabled()) {
            this._hasPrevFrameTrace = false;
            this._focusTraceLastLogAt = 0;
            this._frameTraceBucket = null;
            return;
        }

        const cameraDy = this._hasPrevFrameTrace ? renderCameraPos.y - this._prevTraceCameraPos.y : 0;
        const renderLookDy = this._hasPrevFrameTrace ? renderLookAt.y - this._prevTraceLookAt.y : 0;
        const viewDir = this._tmpDiagViewDir.copy(renderLookAt).sub(renderCameraPos);
        const viewLen = Math.max(0.000001, viewDir.length());
        const viewPitch = MathUtils.radToDeg(Math.asin(MathUtils.clamp(viewDir.y / viewLen, -1, 1)));
        const viewPitchDy = this._hasPrevFrameTrace ? viewPitch - this._prevTraceViewPitch : 0;
        const now = typeof performance !== "undefined" ? performance.now() : Date.now();
        const sample: Record<string, number> = {
            dt: Math.max(0, delta),
            raw_y: this._focusDebug.raw_y,
            anchor_y: this._focusDebug.anchor_y,
            visual_y: this._focusDebug.visual_y,
            look_y: this._focusDebug.look_y,
            render_look_y: renderLookAt.y,
            camera_y: renderCameraPos.y,
            raw_dy: this._focusDebug.raw_dy,
            anchor_dy: this._focusDebug.anchor_dy,
            visual_dy: this._focusDebug.visual_dy,
            look_dy: this._focusDebug.look_dy,
            render_look_dy: renderLookDy,
            camera_dy: cameraDy,
            view_pitch: viewPitch,
            view_pitch_dy: viewPitchDy,
            radius: renderCameraPos.distanceTo(renderLookAt),
            self_y: this._focusDebug.self_y,
            world_y: this._focusDebug.world_y,
            raw_motion_y: this._focusDebug.motion_raw_y,
            reaction_y: this._focusDebug.reaction_y,
            motion_k: this._focusDebug.motion_k,
            anchor_gap_y: this._focusDebug.anchor_gap_y,
            anchor_deadzone_y: this._focusDebug.anchor_deadzone_y,
            auto_deadzone_y: this._focusDebug.auto_deadzone_y,
            motion_deadband_y: this._focusDebug.motion_deadband_y,
            motion_target_y: this._focusDebug.motion_target_y,
            motion_dir: this._focusDebug.motion_dir,
            stable_gap_y: this._focusDebug.stable_gap_y,
            stable_sleep: this._focusDebug.stable_sleep,
            explicit_k: this._focusDebug.explicit_k,
            vertical_intent: this._focusDebug.vertical_intent,
            jump_k: this._focusDebug.jump_k,
            double_jump_k: this._focusDebug.double_jump_k,
            jump_motion_k: this._focusDebug.jump_motion_k,
            dive_k: this._focusDebug.dive_k,
            fall_k: this._focusDebug.fall_k,
            look_offset_y: this._focusDebug.look_y_offset,
            jump_offset_y: this._jumpRigOffsetY,
            final_v: this._collisionDiag.final_v,
            target_step: this._collisionDiag.target_step,
            final_dist: this._collisionDiag.final_dist,
            look_target_step: this._collisionDiag.look_target_step,
            look_step: this._collisionDiag.look_step,
            look_dist: this._collisionDiag.look_dist,
            constrained: this._collisionDiag.constrained,
            ground_c: this._collisionDiag.ground_c,
            ray_c: this._collisionDiag.ray_c,
        };

        this._accumulateCameraFrameTrace(now, sample);

        this._prevTraceCameraPos.copy(renderCameraPos);
        this._prevTraceLookAt.copy(renderLookAt);
        this._prevTraceViewPitch = viewPitch;
        this._hasPrevFrameTrace = true;
    }

    private _accumulateCameraFrameTrace(now: number, sample: Record<string, number>) {
        const rangeKeys = [
            "raw_y",
            "anchor_y",
            "visual_y",
            "look_y",
            "motion_target_y",
            "render_look_y",
            "camera_y",
            "view_pitch",
            "radius",
            "final_v",
            "target_step",
            "final_dist",
            "look_target_step",
            "look_step",
            "look_dist",
        ];
        const absKeys = [
            "raw_dy",
            "anchor_dy",
            "visual_dy",
            "look_dy",
            "render_look_dy",
            "camera_dy",
            "view_pitch_dy",
            "self_y",
            "world_y",
            "raw_motion_y",
            "reaction_y",
            "anchor_gap_y",
            "anchor_deadzone_y",
            "auto_deadzone_y",
            "motion_deadband_y",
            "motion_dir",
            "stable_gap_y",
            "stable_sleep",
            "explicit_k",
            "vertical_intent",
            "jump_k",
            "double_jump_k",
            "jump_motion_k",
            "dive_k",
            "fall_k",
        ];
        const flipKeys = [
            "raw_dy",
            "anchor_dy",
            "visual_dy",
            "look_dy",
            "render_look_dy",
            "camera_dy",
            "view_pitch_dy",
        ];
        const flipEpsilon: Record<string, number> = {
            raw_dy: 0.00004,
            anchor_dy: 0.00004,
            visual_dy: 0.00004,
            look_dy: 0.00004,
            render_look_dy: 0.00004,
            camera_dy: 0.00004,
            view_pitch_dy: 0.003,
        };

        if (!this._frameTraceBucket) {
            const bucket: Record<string, number> = {
                started_at: now,
                count: 0,
                constrained_frames: 0,
                ground_frames: 0,
                ray_frames: 0,
            };
            for (const key of rangeKeys) {
                bucket[`${key}_min`] = sample[key];
                bucket[`${key}_max`] = sample[key];
            }
            for (const key of absKeys) {
                bucket[`${key}_abs_max`] = 0;
            }
            for (const key of flipKeys) {
                bucket[`${key}_sign`] = 0;
                bucket[`${key}_flips`] = 0;
            }
            this._frameTraceBucket = bucket;
            this._focusTraceLastLogAt = now;
        }

        const bucket = this._frameTraceBucket;
        bucket.count += 1;
        bucket.constrained_frames += sample.constrained > 0 ? 1 : 0;
        bucket.ground_frames += sample.ground_c > 0 ? 1 : 0;
        bucket.ray_frames += sample.ray_c > 0 ? 1 : 0;
        for (const key of rangeKeys) {
            bucket[`${key}_min`] = Math.min(bucket[`${key}_min`], sample[key]);
            bucket[`${key}_max`] = Math.max(bucket[`${key}_max`], sample[key]);
        }
        for (const key of absKeys) {
            bucket[`${key}_abs_max`] = Math.max(bucket[`${key}_abs_max`], Math.abs(sample[key]));
        }
        for (const key of flipKeys) {
            const absValue = Math.abs(sample[key]);
            const sign = absValue > (flipEpsilon[key] ?? 0.00004) ? Math.sign(sample[key]) : 0;
            if (sign !== 0) {
                const lastSign = bucket[`${key}_sign`];
                if (lastSign !== 0 && lastSign !== sign) {
                    bucket[`${key}_flips`] += 1;
                }
                bucket[`${key}_sign`] = sign;
            }
        }

        const elapsed = now - bucket.started_at;
        if (elapsed >= 500) {
            this._focusTraceLastLogAt = now;
            const tracePayload = {
                period_ms: Number(elapsed.toFixed(1)),
                frames: bucket.count,
                dt: Number(sample.dt.toFixed(5)),
                raw_y: this._focusDebug.raw_y,
                anchor_y: this._focusDebug.anchor_y,
                visual_y: this._focusDebug.visual_y,
                look_y: this._focusDebug.look_y,
                render_look_y: Number(sample.render_look_y.toFixed(4)),
                camera_y: Number(sample.camera_y.toFixed(4)),
                raw_dy: this._focusDebug.raw_dy,
                anchor_dy: this._focusDebug.anchor_dy,
                visual_dy: this._focusDebug.visual_dy,
                look_dy: this._focusDebug.look_dy,
                render_look_dy: Number(sample.render_look_dy.toFixed(5)),
                camera_dy: Number(sample.camera_dy.toFixed(5)),
                focus_d: this._focusDebug.focus_d,
                view_pitch: Number(sample.view_pitch.toFixed(3)),
                radius: Number(sample.radius.toFixed(4)),
                ranges: {
                    raw_y: this._traceRange(bucket, "raw_y", 5),
                    anchor_y: this._traceRange(bucket, "anchor_y", 5),
                    visual_y: this._traceRange(bucket, "visual_y", 5),
                    look_y: this._traceRange(bucket, "look_y", 5),
                    motion_target_y: this._traceRange(bucket, "motion_target_y", 5),
                    render_look_y: this._traceRange(bucket, "render_look_y", 5),
                    camera_y: this._traceRange(bucket, "camera_y", 5),
                    view_pitch: this._traceRange(bucket, "view_pitch", 4),
                    radius: this._traceRange(bucket, "radius", 5),
                },
                peaks: {
                    raw_dy: this._traceRound(bucket.raw_dy_abs_max, 5),
                    anchor_dy: this._traceRound(bucket.anchor_dy_abs_max, 5),
                    visual_dy: this._traceRound(bucket.visual_dy_abs_max, 5),
                    look_dy: this._traceRound(bucket.look_dy_abs_max, 5),
                    render_look_dy: this._traceRound(bucket.render_look_dy_abs_max, 5),
                    camera_dy: this._traceRound(bucket.camera_dy_abs_max, 5),
                    view_pitch_dy: this._traceRound(bucket.view_pitch_dy_abs_max, 4),
                    final_v: this._traceRound(bucket.final_v_max, 4),
                    target_step: this._traceRound(bucket.target_step_max, 5),
                    final_dist: this._traceRound(bucket.final_dist_max, 5),
                    look_step: this._traceRound(bucket.look_step_max, 5),
                    look_target_step: this._traceRound(bucket.look_target_step_max, 5),
                    look_dist: this._traceRound(bucket.look_dist_max, 5),
                    self_y: this._traceRound(bucket.self_y_abs_max, 4),
                    world_y: this._traceRound(bucket.world_y_abs_max, 4),
                    raw_motion_y: this._traceRound(bucket.raw_motion_y_abs_max, 4),
                    reaction_y: this._traceRound(bucket.reaction_y_abs_max, 4),
                    anchor_gap_y: this._traceRound(bucket.anchor_gap_y_abs_max, 5),
                    anchor_deadzone_y: this._traceRound(bucket.anchor_deadzone_y_abs_max, 5),
                    auto_deadzone_y: this._traceRound(bucket.auto_deadzone_y_abs_max, 5),
                    motion_deadband_y: this._traceRound(bucket.motion_deadband_y_abs_max, 5),
                    motion_dir: this._traceRound(bucket.motion_dir_abs_max, 0),
                    stable_gap_y: this._traceRound(bucket.stable_gap_y_abs_max, 5),
                    stable_sleep: this._traceRound(bucket.stable_sleep_abs_max, 0),
                    explicit_k: this._traceRound(bucket.explicit_k_abs_max, 4),
                    vertical_intent: this._traceRound(bucket.vertical_intent_abs_max, 4),
                    jump_k: this._traceRound(bucket.jump_k_abs_max, 4),
                    double_jump_k: this._traceRound(bucket.double_jump_k_abs_max, 4),
                    jump_motion_k: this._traceRound(bucket.jump_motion_k_abs_max, 4),
                    dive_k: this._traceRound(bucket.dive_k_abs_max, 4),
                    fall_k: this._traceRound(bucket.fall_k_abs_max, 4),
                },
                flips: {
                    raw_dy: bucket.raw_dy_flips,
                    anchor_dy: bucket.anchor_dy_flips,
                    visual_dy: bucket.visual_dy_flips,
                    look_dy: bucket.look_dy_flips,
                    render_look_dy: bucket.render_look_dy_flips,
                    camera_dy: bucket.camera_dy_flips,
                    view_pitch_dy: bucket.view_pitch_dy_flips,
                },
                self_y: this._focusDebug.self_y,
                world_y: this._focusDebug.world_y,
                raw_motion_y: this._focusDebug.motion_raw_y,
                reaction_y: this._focusDebug.reaction_y,
                motion_k: this._focusDebug.motion_k,
                anchor_gap_y: this._focusDebug.anchor_gap_y,
                anchor_deadzone_y: this._focusDebug.anchor_deadzone_y,
                auto_deadzone_y: this._focusDebug.auto_deadzone_y,
                stable_gap_y: this._focusDebug.stable_gap_y,
                stable_sleep: this._focusDebug.stable_sleep,
                explicit_k: this._focusDebug.explicit_k,
                vertical_intent: this._focusDebug.vertical_intent,
                jump_k: this._focusDebug.jump_k,
                double_jump_k: this._focusDebug.double_jump_k,
                jump_motion_k: this._focusDebug.jump_motion_k,
                dive_k: this._focusDebug.dive_k,
                fall_k: this._focusDebug.fall_k,
                y_t: this._focusDebug.y_t,
                ground_k: this._focusDebug.ground_k,
                look_offset_y: this._focusDebug.look_y_offset,
                jump_offset_y: Number(sample.jump_offset_y.toFixed(4)),
                final_v: this._collisionDiag.final_v,
                target_step: this._collisionDiag.target_step,
                final_dist: this._collisionDiag.final_dist,
                look_target_step: this._collisionDiag.look_target_step,
                look_step: this._collisionDiag.look_step,
                look_dist: this._collisionDiag.look_dist,
                constrained: this._collisionDiag.constrained,
                ground_c: this._collisionDiag.ground_c,
                ray_c: this._collisionDiag.ray_c,
                constrained_frames: bucket.constrained_frames,
                ground_frames: bucket.ground_frames,
                ray_frames: bucket.ray_frames,
            };
            const traceJson = JSON.stringify(tracePayload);
            if (typeof document !== "undefined") {
                document.documentElement.dataset.sunFlyCameraTrace = traceJson;
            }
            console.info("[HeroCamera][focus_trace]", traceJson);
            this._frameTraceBucket = null;
        }
    }

    private _traceRange(bucket: Record<string, number>, key: string, digits: number) {
        return this._traceRound(bucket[`${key}_max`] - bucket[`${key}_min`], digits);
    }

    private _traceRound(value: number, digits: number) {
        return Number(value.toFixed(digits));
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
        return this._collisionSolver.calcOrbitCameraPos(
            focus,
            this._orbitAnchorPitch,
            this._orbitAnchorYaw,
            radius,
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
        const actualFallActive = actualFallK > 0.0001;
        const jumpPhaseActive = !actualFallActive
            && (jumpK > 0.0001 || (motionState?.jumpEventAge ?? Infinity) <= 0.05);
        // fall-grip целиком гейтится на fall_enable: раньше ветка по
        // fallFocusGapY работала даже с выключенным fall и качала rig вниз
        // при любом снижении.
        const fallPhaseActive = fallGripEnabled
            && !jumpPhaseActive
            && (actualFallActive || fallFocusGapY > 0.0001);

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
        this._updateCameraFocus(mesh, focus, motionState, delta);
        this._updateJumpRigOffset(motionState, delta);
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
        let groundClampPoint: Vector3 | null = null;
        let occlusionMinY: number | null = null;
        let occlusionCameraPoint: Vector3 | null = null;
        let hasGroundClamp = false;
        let hasRayCollision = false;
        let collisionConstrained = false;
        let collisionLift = 0;
        let finalClampJump = 0;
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
            groundClampPoint = new Vector3(collisionTarget.x, groundMinY, collisionTarget.z);
            occlusionMinY = null;
            occlusionCameraPoint = null;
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
        this._updateCameraFrameTrace(renderCameraPos, renderLookAt, delta);
        this.pos.copy(renderCameraPos);
        this._updateCollisionDebug({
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
        });
        this._updateCollisionDiag({
            focus: renderLookAt,
            rawTarget: rawCollisionTarget,
            responseTarget: camera2,
            finalCamera: renderCameraPos,
            finalClampJump,
            constrained: collisionConstrained,
            solverConstrained: baseOrbitConstrained || hasGroundClamp || hasRayCollision,
            baseOrbitConstrained,
            hasGroundClamp,
            hasRayCollision,
        });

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
            groundClampPoint,
            occlusionMinY,
            occlusionCameraPoint,
            hasGroundClamp,
            hasRayCollision,
            collisionEnabled: this.conf.collision.enable,
            samples: this._collisionSolver.samples,
            sceneCamera: camera,
            motionSelf: (motionState?.selfVelocity ?? new Vector3()).clone(),
            motionWorld: (motionState?.worldVelocity ?? new Vector3()).clone(),
            motionTotal: (motionState?.totalVelocity ?? new Vector3()).clone(),
        }, this._isDebugVisible(debugVisible));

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
        return MathUtils.clamp(lagY, -maxLag, maxLag);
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
            this._collisionDiagResponseReset = 1;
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
            this._collisionDiagAdoptReset = 1;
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

    private _updateCollisionDebug({
        focus,
        camera0,
        camera1,
        rayLiftCamera,
        rayRawCamera,
        camera2,
        cameraPos,
        groundMinY,
        requiredMinY,
        collisionOrbit,
        baseDesired,
        collisionLift,
    }: {
        focus: Vector3;
        camera0: Vector3;
        camera1: Vector3;
        rayLiftCamera: Vector3 | null;
        rayRawCamera: Vector3;
        camera2: Vector3;
        cameraPos: Vector3;
        groundMinY: number | null;
        requiredMinY: number | null;
        collisionOrbit: Vector3;
        baseDesired: Vector3;
        collisionLift: number;
    }) {
        const camY = cameraPos.y;
        const safeGroundY = groundMinY != null
            ? groundMinY - this._getCollisionMargin()
            : camY;
        this._collisionDebug.cam_y = Number(camY.toFixed(4));
        this._collisionDebug.ground_y = Number(safeGroundY.toFixed(4));
        this._collisionDebug.ground_gap = Number((camY - safeGroundY).toFixed(4));
        this._collisionDebug.required_min_y = Number((requiredMinY ?? camY).toFixed(4));
        this._collisionDebug.base_lift = Number(Math.max(0, collisionOrbit.y - baseDesired.y).toFixed(4));
        this._collisionDebug.collision_lift = Number(Math.max(0, collisionLift).toFixed(4));
        this._collisionDebug.r0 = Number(camera0.distanceTo(focus).toFixed(4));
        this._collisionDebug.r1 = Number(camera1.distanceTo(focus).toFixed(4));
        this._collisionDebug.r_lift = Number((rayLiftCamera?.distanceTo(focus) ?? 0).toFixed(4));
        this._collisionDebug.r_ray = Number(rayRawCamera.distanceTo(focus).toFixed(4));
        this._collisionDebug.r2 = Number(camera2.distanceTo(focus).toFixed(4));
    }

    private _updateCollisionDiag({
        focus,
        rawTarget,
        responseTarget,
        finalCamera,
        finalClampJump,
        constrained,
        solverConstrained,
        baseOrbitConstrained,
        hasGroundClamp,
        hasRayCollision,
    }: {
        focus: Vector3;
        rawTarget: Vector3;
        responseTarget: Vector3;
        finalCamera: Vector3;
        finalClampJump: number;
        constrained: boolean;
        solverConstrained: boolean;
        baseOrbitConstrained: boolean;
        hasGroundClamp: boolean;
        hasRayCollision: boolean;
    }) {
        if (!this.conf.collision.diag_enable) {
            if (
                this._diagPrevRawValid ||
                this._diagPrevResponseValid ||
                this._diagPrevFinalValid ||
                this._diagPrevViewDirValid ||
                this._collisionDiag.reset !== 0 ||
                this._collisionDiag.view_angle !== 0 ||
                this._collisionDiag.raw_jump !== 0 ||
                this._collisionDiag.response_jump !== 0 ||
                this._collisionDiag.final_jump !== 0 ||
                this._collisionDiag.final_clamp_jump !== 0 ||
                this._collisionDiag.final_v !== 0 ||
                this._collisionDiag.target_step !== 0 ||
                this._collisionDiag.final_dist !== 0 ||
                this._collisionDiag.look_target_step !== 0 ||
                this._collisionDiag.look_step !== 0 ||
                this._collisionDiag.look_dist !== 0
            ) {
                this._resetCollisionDiagState();
            }
            return;
        }

        const rawJump = this._diagPrevRawValid
            ? rawTarget.distanceTo(this._diagPrevRawCollision)
            : 0;
        const responseJump = this._diagPrevResponseValid
            ? responseTarget.distanceTo(this._diagPrevResponseCollision)
            : 0;
        const finalJump = this._diagPrevFinalValid
            ? finalCamera.distanceTo(this._diagPrevFinalCamera)
            : 0;
        const viewDir = this._tmpDiagViewDir.copy(focus).sub(finalCamera);
        const viewAngle = this._diagPrevViewDirValid && viewDir.lengthSq() > 0.000001
            ? MathUtils.radToDeg(this._diagPrevViewDir.angleTo(viewDir))
            : 0;
        const reset = Math.max(this._collisionDiagResponseReset, this._collisionDiagAdoptReset);

        this._collisionDiag.view_angle = this._roundDiag(viewAngle);
        this._collisionDiag.raw_jump = this._roundDiag(rawJump);
        this._collisionDiag.response_jump = this._roundDiag(responseJump);
        this._collisionDiag.final_jump = this._roundDiag(finalJump);
        this._collisionDiag.raw_to_response = this._roundDiag(rawTarget.distanceTo(responseTarget));
        this._collisionDiag.response_to_final = this._roundDiag(responseTarget.distanceTo(finalCamera));
        this._collisionDiag.final_clamp_jump = this._roundDiag(finalClampJump);
        this._collisionDiag.reset = reset;
        this._collisionDiag.response_reset = this._collisionDiagResponseReset;
        this._collisionDiag.adopt_reset = this._collisionDiagAdoptReset;
        this._collisionDiag.constrained = constrained ? 1 : 0;
        this._collisionDiag.solver_c = solverConstrained ? 1 : 0;
        this._collisionDiag.hold_t = this._roundDiag(this._collisionConstraintHoldT);
        this._collisionDiag.base_c = baseOrbitConstrained ? 1 : 0;
        this._collisionDiag.ground_c = hasGroundClamp ? 1 : 0;
        this._collisionDiag.ray_c = hasRayCollision ? 1 : 0;

        this._logCollisionDiagIfNeeded(rawJump, responseJump, finalJump, viewAngle, reset);

        this._diagPrevRawCollision.copy(rawTarget);
        this._diagPrevResponseCollision.copy(responseTarget);
        this._diagPrevFinalCamera.copy(finalCamera);
        if (viewDir.lengthSq() > 0.000001) {
            this._diagPrevViewDir.copy(viewDir.normalize());
            this._diagPrevViewDirValid = true;
        } else {
            this._diagPrevViewDirValid = false;
        }
        this._diagPrevRawValid = true;
        this._diagPrevResponseValid = true;
        this._diagPrevFinalValid = true;
        this._collisionDiagResponseReset = 0;
        this._collisionDiagAdoptReset = 0;
    }

    private _resetCollisionDiagState() {
        this._diagPrevRawValid = false;
        this._diagPrevResponseValid = false;
        this._diagPrevFinalValid = false;
        this._diagPrevViewDirValid = false;
        this._collisionDiagResponseReset = 0;
        this._collisionDiagAdoptReset = 0;
        this._collisionDiag.view_angle = 0;
        this._collisionDiag.raw_jump = 0;
        this._collisionDiag.response_jump = 0;
        this._collisionDiag.final_jump = 0;
        this._collisionDiag.raw_to_response = 0;
        this._collisionDiag.response_to_final = 0;
        this._collisionDiag.final_clamp_jump = 0;
        this._collisionDiag.reset = 0;
        this._collisionDiag.response_reset = 0;
        this._collisionDiag.adopt_reset = 0;
        this._collisionDiag.constrained = 0;
        this._collisionDiag.solver_c = 0;
        this._collisionDiag.hold_t = 0;
        this._collisionDiag.base_c = 0;
        this._collisionDiag.ground_c = 0;
        this._collisionDiag.ray_c = 0;
        this._collisionDiag.final_v = 0;
        this._collisionDiag.target_step = 0;
        this._collisionDiag.final_dist = 0;
        this._collisionDiag.look_target_step = 0;
        this._collisionDiag.look_step = 0;
        this._collisionDiag.look_dist = 0;
    }

    private _logCollisionDiagIfNeeded(rawJump: number, responseJump: number, finalJump: number, viewAngle: number, reset: number) {
        if (!this.conf.collision.diag_log) {
            return;
        }

        const threshold = Math.max(0.02, this._readNumber(this.conf.collision.diag_threshold, 0.08));
        const maxJump = Math.max(rawJump, responseJump, finalJump);
        const hasSpike = maxJump >= threshold || (reset > 0 && maxJump >= threshold * 0.5);
        const hasAngleSpike = viewAngle >= MathUtils.clamp(threshold * 35, 0.5, 8);
        if (!hasSpike && !hasAngleSpike) {
            return;
        }

        const now = typeof performance !== "undefined" ? performance.now() : Date.now();
        if (now - this._collisionDiagLastLogAt < 500) {
            return;
        }
        this._collisionDiagLastLogAt = now;

        console.info("[HeroCamera][collision_diag]", {
            view_angle: this._collisionDiag.view_angle,
            raw_jump: this._collisionDiag.raw_jump,
            response_jump: this._collisionDiag.response_jump,
            final_jump: this._collisionDiag.final_jump,
            raw_to_response: this._collisionDiag.raw_to_response,
            response_to_final: this._collisionDiag.response_to_final,
            final_clamp_jump: this._collisionDiag.final_clamp_jump,
            final_v: this._collisionDiag.final_v,
            target_step: this._collisionDiag.target_step,
            final_dist: this._collisionDiag.final_dist,
            look_target_step: this._collisionDiag.look_target_step,
            look_step: this._collisionDiag.look_step,
            look_dist: this._collisionDiag.look_dist,
            reset: this._collisionDiag.reset,
            response_reset: this._collisionDiag.response_reset,
            adopt_reset: this._collisionDiag.adopt_reset,
            constrained: this._collisionDiag.constrained,
            solver_c: this._collisionDiag.solver_c,
            hold_t: this._collisionDiag.hold_t,
            base_c: this._collisionDiag.base_c,
            ground_c: this._collisionDiag.ground_c,
            ray_c: this._collisionDiag.ray_c,
        });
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
