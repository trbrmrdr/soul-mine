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

export class HeroCamera {
    conf: HeroCameraConfig = createHeroCameraConfigDefaults();

    readonly confConst = {
        rotateSpeed: 2.2,
        pitchMin: -1.25,
        pitchMax: 1.2,
        radiusStep: 0.15,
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
    private readonly _visualCameraFocus = new Vector3();
    private readonly _lookAtCameraFocus = new Vector3();
    private readonly _tmpOrbitTarget = new Vector3();
    private readonly _tmpCollisionTarget = new Vector3();
    private readonly _tmpCollisionDesired = new Vector3();
    private readonly _tmpCollisionRawTarget = new Vector3();
    private readonly _tmpGroundCamera = new Vector3();
    private readonly _tmpRayCameraRaw = new Vector3();
    private readonly _collisionResponsePos = new Vector3();
    private readonly _collisionResponseOffset = new Vector3();
    private readonly _tmpCollisionResponseTargetOffset = new Vector3();
    private readonly _tmpCollisionAdoptTarget = new Vector3();
    private readonly _tmpCollisionAdoptPos = new Vector3();
    private readonly _collisionAdoptFrom = new Vector3();
    private readonly _tmpCollisionAdoptFromWorld = new Vector3();
    private readonly _collisionResponseVelocity = new Vector3();
    private readonly _finalCameraVelocity = new Vector3();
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
    private readonly _jumpGripCameraFocus = new Vector3();
    private readonly _jumpGripLookAtFocus = new Vector3();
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
    };
    private readonly _focusDebug = {
        raw_y: 0,
        visual_y: 0,
        look_y: 0,
        focus_d: 0,
        y_t: 0,
        ground_k: 0,
        motion_y: 0,
        motion_raw_y: 0,
        motion_k: 0,
        motion_hold: 0,
        look_y_offset: 0,
        self_y: 0,
        world_y: 0,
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
    private _lastScenePerspective: PerspectiveCamera | null = null;
    private _cameraIsDragging = false;
    private _isWheelBound = false;
    private _rootDebugVisible = false;
    private _cameraFolder: FolderApi | null = null;
    private _followFolder: FolderApi | null = null;
    private _collisionFolder: FolderApi | null = null;
    private _collisionDiagFolder: FolderApi | null = null;
    private _focusVerticalCurveControl: CustomBezierControl | null = null;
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
    private _jumpGripOffsetY = 0;
    private readonly _jumpCameraDebug = {
        raw_gap_y: 0,
        target_y: 0,
        offset_y: 0,
        jump_k: 0,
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
    private _hasOrbitAnchor = false;
    private _hasLastCameraFocus = false;
    private _hasVisualCameraFocus = false;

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
        followFolder.addInput(this.conf, "zoom_t", {
            label: "zoom_t",
            min: 0,
            max: 2,
            step: 0.001
        }).on("change", onCameraChange);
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
        focusPositionFolder.addInput(this.conf.focus, "y_deadzone", {
            label: "y_deadzone",
            min: 0,
            max: 0.25,
            step: 0.001,
        }).on("change", onCameraChange);
        addConfigDescriptionList({
            folder: focusPositionFolder,
            expanded: false,
            items: HERO_CAMERA_FOCUS_POSITION_INFO,
        });

        const focusYFolder = focusFolder.addFolder({
            title: "Grip follow",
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
        focusReactionFolder.addInput(this.conf.focus, "vertical_deadzone", {
            label: "vertical_deadzone",
            min: 0,
            max: 1,
            step: 0.001,
        }).on("change", onCameraChange);
        focusReactionFolder.addInput(this.conf.focus, "vertical_full_v", {
            label: "vertical_full_v",
            min: 0.001,
            max: 8,
            step: 0.001,
        }).on("change", onCameraChange);
        focusReactionFolder.addInput(this.conf.focus, "vertical_signal_t", {
            label: "vertical_signal_t",
            min: 0,
            max: 1,
            step: 0.001,
        }).on("change", onCameraChange);
        focusReactionFolder.addInput(this.conf.focus, "vertical_t", {
            label: "vertical_t",
            min: 0,
            max: 2,
            step: 0.001,
        }).on("change", onCameraChange);
        focusReactionFolder.addInput(this.conf.focus, "vertical_hold_t", {
            label: "vertical_hold_t",
            min: 0,
            max: 1,
            step: 0.001,
        }).on("change", onCameraChange);
        focusReactionFolder.addInput(this.conf.focus, "vertical_release_t", {
            label: "vertical_release_t",
            min: 0,
            max: 2,
            step: 0.001,
        }).on("change", onCameraChange);
        this._focusVerticalCurveControl = addCustomBezierControl({
            folder: focusReactionFolder,
            model: this.conf.focus as unknown as Record<string, any>,
            curveKey: "vertical_curve",
            presetKey: "vertical_curve_preset",
            labelPreset: "vertical_curve",
            labelCurve: "vertical_curve4",
            onChange: onCameraChange,
        });
        focusReactionFolder.addInput(this.conf.focus, "rise_focus_y", {
            label: "rise_focus_y",
            min: -1,
            max: 1,
            step: 0.001,
        }).on("change", onCameraChange);
        focusReactionFolder.addInput(this.conf.focus, "fall_focus_y", {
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
        jumpFolder.addInput(this.conf.jump, "y_k", {
            label: "y_k",
            min: 0,
            max: 2,
            step: 0.001,
        }).on("change", onCameraChange);
        jumpFolder.addInput(this.conf.jump, "y_max", {
            label: "y_max",
            min: 0,
            max: 1,
            step: 0.001,
        }).on("change", onCameraChange);
        jumpFolder.addInput(this.conf.jump, "in_t", {
            label: "in_t",
            min: 0,
            max: 1,
            step: 0.001,
        }).on("change", onCameraChange);
        jumpFolder.addInput(this.conf.jump, "out_t", {
            label: "out_t",
            min: 0,
            max: 2,
            step: 0.001,
        }).on("change", onCameraChange);
        addConfigDescriptionList({
            folder: jumpFolder,
            expanded: false,
            model: this._jumpCameraDebug,
            monitors: [
                { key: "raw_gap_y", label: "raw_gap_y", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "target_y", label: "target_y", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "offset_y", label: "offset_y", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "jump_k", label: "jump_k", format: (v: number) => Number(v || 0).toFixed(3) },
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
        if (this.conf.orbit_input.enable) {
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
        if (this.conf.orbit_input.enable) {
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
        const totalY = motionState?.totalVelocity.y ?? (selfY + worldY);
        const groundK = this._getFocusGroundK(mesh, heroFocus);
        const yFollowTime = this._getFocusYFollowTime(selfY, worldY, groundK);

        if (!this.conf.focus.enable || !this._hasVisualCameraFocus) {
            this._visualCameraFocus.copy(rawFocus);
            this._hasVisualCameraFocus = true;
        } else {
            this._smoothFocusAxis("x", rawFocus.x, this.conf.focus.xz_t, delta);
            this._smoothFocusAxis("z", rawFocus.z, this.conf.focus.xz_t, delta);

            const deadzone = Math.max(0, this.conf.focus.y_deadzone);
            const targetY = Math.abs(selfY) <= 0.0001
                && Math.abs(rawFocus.y - this._visualCameraFocus.y) <= deadzone
                ? this._visualCameraFocus.y
                : rawFocus.y;
            this._smoothFocusAxis("y", targetY, yFollowTime, delta);
        }

        this._buildLookAtFocus(totalY, delta);
        this._updateFocusDebug(rawFocus, this._visualCameraFocus, this._lookAtCameraFocus, selfY, worldY, totalY, yFollowTime, groundK);
        return this._visualCameraFocus;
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

    private _getFocusYFollowTime(selfY: number, worldY: number, groundK: number) {
        if (Math.abs(selfY) > 0.0001) {
            return selfY >= 0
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
        visualFocus: Vector3,
        lookAtFocus: Vector3,
        selfY: number,
        worldY: number,
        totalY: number,
        yFollowTime: number,
        groundK: number,
    ) {
        this._focusDebug.raw_y = Number(rawFocus.y.toFixed(4));
        this._focusDebug.visual_y = Number(visualFocus.y.toFixed(4));
        this._focusDebug.look_y = Number(lookAtFocus.y.toFixed(4));
        this._focusDebug.focus_d = Number(rawFocus.distanceTo(visualFocus).toFixed(4));
        this._focusDebug.y_t = Number(yFollowTime.toFixed(4));
        this._focusDebug.ground_k = Number(groundK.toFixed(4));
        this._focusDebug.motion_y = Number(this._focusMotionInputY.toFixed(4));
        this._focusDebug.motion_raw_y = Number(totalY.toFixed(4));
        this._focusDebug.motion_k = Number(this._focusMotionK.toFixed(4));
        this._focusDebug.motion_hold = Number(this._focusMotionHoldT.toFixed(4));
        this._focusDebug.look_y_offset = Number(this._focusLookYOffset.toFixed(4));
        this._focusDebug.self_y = Number(selfY.toFixed(4));
        this._focusDebug.world_y = Number(worldY.toFixed(4));
        this._focusDebug.pitch_floor = Number(this._getPitchFloor().toFixed(4));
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
        if (!this.conf.orbit_input.enable) {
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

    private _updateJumpGripFocus(motionState: HeroCameraMotionState | null, delta: number) {
        this._jumpGripCameraFocus.copy(this._visualCameraFocus);
        this._jumpGripLookAtFocus.copy(this._lookAtCameraFocus);

        if (!this.conf.jump.enable) {
            this._jumpGripOffsetY = 0;
            this._jumpCameraDebug.raw_gap_y = Math.max(0, this._rawCameraFocus.y - this._visualCameraFocus.y);
            this._jumpCameraDebug.target_y = 0;
            this._jumpCameraDebug.offset_y = 0;
            this._jumpCameraDebug.jump_k = 0;
            return;
        }

        const jumpK = MathUtils.clamp(
            Math.max(motionState?.jumpK ?? 0, motionState?.doubleJumpK ?? 0),
            0,
            1,
        );
        const rawGapY = Math.max(0, this._rawCameraFocus.y - this._visualCameraFocus.y);
        const targetY = Math.min(Math.max(0, this.conf.jump.y_max), rawGapY * Math.max(0, this.conf.jump.y_k) * jumpK);
        const followTime = targetY > this._jumpGripOffsetY
            ? this.conf.jump.in_t
            : this.conf.jump.out_t;
        const blend = followTime <= 0.000001
            ? 1
            : 1 - Math.exp(-Math.max(0, delta) / Math.max(0.001, followTime));

        this._jumpGripOffsetY += (targetY - this._jumpGripOffsetY) * MathUtils.clamp(blend, 0, 1);
        if (this._jumpGripOffsetY <= 0.0001 && targetY <= 0.0001) {
            this._jumpGripOffsetY = 0;
        }

        this._jumpGripCameraFocus.y += this._jumpGripOffsetY;
        this._jumpGripLookAtFocus.y += this._jumpGripOffsetY;
        this._jumpCameraDebug.raw_gap_y = rawGapY;
        this._jumpCameraDebug.target_y = targetY;
        this._jumpCameraDebug.offset_y = this._jumpGripOffsetY;
        this._jumpCameraDebug.jump_k = jumpK;
    }

    private _updateOrbitAnchorRadius(delta: number) {
        this._ensureOrbitAnchor();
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
        this._updateJumpGripFocus(motionState, delta);
        const rawCameraFocus = this._rawCameraFocus;
        const cameraFocus = this._jumpGripCameraFocus;
        const lookAtFocus = this._jumpGripLookAtFocus;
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

        this.pos.copy(this.posPhys);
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
            focus: lookAtFocus,
            rawTarget: rawCollisionTarget,
            responseTarget: camera2,
            finalCamera: this.posPhys,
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
            lookAtFocus: lookAtFocus.clone(),
            focus: cameraFocus.clone(),
            camera0: baseOrbitDesired.clone(),
            camera1: camera1.clone(),
            rayLiftCamera: rayLiftCamera?.clone() ?? null,
            rayRawCamera: rayRawCamera.clone(),
            camera2: camera2.clone(),
            baseDesired: baseOrbitDesired.clone(),
            collisionOrbit: baseOrbitTarget.clone(),
            orbitFollow: this.orbitPosPhys.clone(),
            finalCamera: this.posPhys.clone(),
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
                this._applyDebugOrbit(camera, cameraFocus, lookAtFocus);
            } else {
                this._resetDebugOrbitState();
            }
            return;
        }
        this._resetDebugOrbitState();
        camera.position.copy(this.posPhys);
        camera.lookAt(lookAtFocus);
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
    }

    private _unbindWheel() {
        if (!this._isWheelBound) return;
        this._isWheelBound = false;
        window.removeEventListener("wheel", this._onWheelCamera);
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
        const delta = Math.sign(rawDelta);
        if (delta === 0) return;

        this._ensureOrbitAnchor();
        const radiusTarget = this._zoomAnchorRadiusTarget ?? this.conf.radius;
        const next = radiusTarget + delta * this.confConst.radiusStep;
        this.conf.radius = Math.min(this._getRadiusMax(), Math.max(this._getRadiusMin(), next));
        this._zoomAnchorRadiusTarget = this.conf.radius;
        this._saveConfig();
        try {
            (this._followFolder as any)?.refresh?.();
        } catch (_) {
            // noop
        }
        event.preventDefault();
    };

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
        this._clampCameraRadius(focus, this._collisionResponsePos);
        if (this.conf.collision.surface_enable) {
            this._resolveGroundCollisionTarget(mesh, focus, this._collisionResponsePos, this._collisionResponsePos, heightReference);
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
            return;
        }

        const followTime = this._getFinalCameraFollowTime();
        if (followTime <= 0.000001) {
            this.posPhys.copy(target);
            this._finalCameraVelocity.set(0, 0, 0);
            return;
        }

        smoothDampVector3(this.posPhys, target, this._finalCameraVelocity, followTime, delta);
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
                this._collisionDiag.final_clamp_jump !== 0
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
