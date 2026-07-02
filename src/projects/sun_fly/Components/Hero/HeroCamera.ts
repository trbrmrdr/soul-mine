import { Camera, DoubleSide, Group, MathUtils, Mesh, MeshBasicMaterial, Object3D, PerspectiveCamera, SphereGeometry, Vector2, Vector3 } from "three";
import { FolderApi } from "tweakpane";

import { options } from "../../options";
import { clamp01 } from "../../../../helper/Easing";
import { MorphMesh } from "../MorphMesh/MorphMesh";
import { smoothDampVector3 } from "../../Physics/DampedVector3";
import {
    Curve4,
    evalCurve,
} from "../../../../base/tweakpane/MotionCurve";
import { addConfigDebugToggle, addConfigDescriptionList, addCustomBezierControl, addMonitorList, CustomBezierControl } from "../../../../base/tweakpane/TweakpaneTools";
import type { HeroCameraMotionState, HeroMotionControlFrame } from "./HeroMotionTypes";
import {
    HeroCameraCollisionDebugSample,
    HeroCameraCollisionSolver,
    HeroCameraRayResolveResult,
} from "./HeroCameraCollision";
import {
    createHeroCameraConfigDefaults,
    createHeroCameraForceChannelDefaults,
    HeroCameraConfig,
    HeroCameraDebugDrawMode,
    HeroCameraForceFollowChannelConfig,
    normalizeHeroCameraConfig,
    normalizeHeroCameraForceChannelConfig,
} from "./HeroCameraConfig";
import {
    HERO_CAMERA_COLLISION_DIAG_INFO,
    HERO_CAMERA_COLLISION_DIAG_MONITORS,
    HERO_CAMERA_COLLISION_MONITORS,
    HERO_CAMERA_COLLISION_INFO,
    HERO_CAMERA_FOLLOW_INFO,
    HERO_CAMERA_FORCE_INFO,
    HERO_CAMERA_FORCE_SELF_INFO,
    HERO_CAMERA_FORCE_SELF_MONITORS,
    HERO_CAMERA_FORCE_TOTAL_INFO,
    HERO_CAMERA_FORCE_TOTAL_MONITORS,
    HERO_CAMERA_FORCE_WORLD_INFO,
    HERO_CAMERA_FORCE_WORLD_MONITORS,
    HERO_CAMERA_ROOT_INFO,
} from "./HeroCameraGuiMeta";

type HeroCameraGuiContext = {
    getSceneCamera: () => PerspectiveCamera;
    getFocusPoint: () => Vector3;
};

type HeroCameraDebugFactory = {
    makeLine: (from: Vector3, to: Vector3, color: string, radius?: number) => Object3D;
    makeSphere: (pos: Vector3, radius: number, color: string) => Object3D;
};

type HeroCameraForceFollowDebugState = {
    orbitBase: Vector3;
    collisionOrbit: Vector3;
    self: Vector3;
    world: Vector3;
    selfOffset: Vector3;
    worldOffset: Vector3;
    totalOffset: Vector3;
    selfCamera: Vector3;
    worldCamera: Vector3;
    totalCamera: Vector3;
};

type HeroCameraDebugState = {
    focus: Vector3;
    camera0: Vector3;
    camera1: Vector3;
    rayLiftCamera: Vector3 | null;
    rayRawCamera: Vector3;
    camera2: Vector3;
    baseDesired: Vector3;
    collisionOrbit: Vector3;
    orbitFollow: Vector3;
    finalCamera: Vector3;
    groundMinY: number | null;
    groundClampPoint: Vector3 | null;
    occlusionMinY: number | null;
    occlusionCameraPoint: Vector3 | null;
    hasGroundClamp: boolean;
    hasRayCollision: boolean;
    collisionEnabled: boolean;
    samples: HeroCameraCollisionDebugSample[];
    sceneCamera: Camera;
    forceFollow: HeroCameraForceFollowDebugState | null;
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
    private readonly _debugGroup = new Group();
    private readonly _debugPreviewCamera = new PerspectiveCamera(50, 1, 0.01, 200);
    private readonly _cameraDragPoint = new Vector2();
    private readonly _tmpCameraFocus = new Vector3();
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
    private readonly _tmpSelfCamera = new Vector3();
    private readonly _tmpWorldCamera = new Vector3();
    private readonly _tmpTotalCamera = new Vector3();
    private readonly _tmpForceOrbit = new Vector3();
    private readonly _tmpForceTarget = new Vector3();
    private readonly _debugForward = new Vector3();
    private readonly _debugRight = new Vector3();
    private readonly _debugUp = new Vector3();
    private readonly _controlForward = new Vector3(0, 0, 1);
    private readonly _controlRight = new Vector3(1, 0, 0);
    private readonly _controlFrame: HeroMotionControlFrame = {
        right: this._controlRight,
        forward: this._controlForward,
        source: "hero_camera",
    };
    private readonly _forceVectorDrawScale = 0.08;
    private readonly _forceReactionWindow = 0.32;
    private readonly _forceFollowRuntimeEnabled = false;
    private readonly _forceSelfOffset = new Vector3();
    private readonly _forceWorldOffset = new Vector3();
    private readonly _forceTotalOffset = new Vector3();
    private readonly _forceSelfSource = new Vector3();
    private readonly _forceWorldSource = new Vector3();
    private readonly _forceSelfPrevSource = new Vector3();
    private readonly _forceWorldPrevSource = new Vector3();
    private readonly _tmpForceDelta = new Vector3();
    private readonly _tmpForcePrevDir = new Vector3();
    private readonly _tmpForceSourceDir = new Vector3();
    private readonly _forceFollowDebug = {
        self_mag: 0,
        world_mag: 0,
        offset_mag: 0,
        self_x: 0,
        self_y: 0,
        self_z: 0,
        world_x: 0,
        world_y: 0,
        world_z: 0,
        offset_x: 0,
        offset_y: 0,
        offset_z: 0,
    };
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
    private _forceFolder: FolderApi | null = null;
    private _forceSelfFolder: FolderApi | null = null;
    private _forceWorldFolder: FolderApi | null = null;
    private _forceSelfCurveControl: CustomBezierControl | null = null;
    private _forceWorldCurveControl: CustomBezierControl | null = null;
    private _wasCollisionConstrained = false;
    private _collisionResponseActive = false;
    private _collisionResponseIdleT = 0;
    private _collisionAdoptActive = false;
    private _collisionAdoptElapsed = 0;
    private _collisionConstraintHoldT = 0;
    private _wasCollisionTargetConstrained = false;
    private _forceSelfHasPrevSource = false;
    private _forceWorldHasPrevSource = false;
    private _debugOrbitActive = false;
    private _remoteControlEnabled = false;
    private _cameraDragStartYaw = 0;
    private _cameraDragStartPitch = 0;
    private _orbitAnchorRadius = 0;
    private _orbitAnchorYaw = 0;
    private _orbitAnchorPitch = 0;
    private _hasOrbitAnchor = false;
    private _hasLastCameraFocus = false;

    constructor(
        owner: Group,
        private readonly _debugFactory: HeroCameraDebugFactory,
    ) {
        const loadedConfig = options.Read("confCamera", createHeroCameraConfigDefaults(), true);
        this._applyNormalizedConfig(loadedConfig);
        this._debugGroup.visible = false;
        owner.add(this._debugGroup);
    }

    init() {
        this._bindWheel();
    }

    dispose() {
        this._unbindWheel();
        this._clearDebugGroup();
        this._debugGroup.removeFromParent();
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
        cameraFolder.addInput(this.conf, "debug_orbit", {
            label: "debug_orbit",
        }).on("change", onCameraChange);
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
        addConfigDescriptionList({
            folder: followFolder,
            expanded: false,
            items: HERO_CAMERA_FOLLOW_INFO,
        });
        addConfigDebugToggle({
            folder: followFolder,
            model: this.conf.debug as unknown as Record<string, any>,
            key: "follow",
            title: "D",
            tooltip: "Camera follow debug",
            onChange: onCameraChange,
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

        this._initForceFollowGUI(cameraFolder, onCameraChange);
    }

    private _initForceFollowGUI(cameraFolder: FolderApi, onCameraChange: () => void) {
        const selfChannel = this.conf.force_follow.self = this._normalizeForceChannel(
            this.conf.force_follow.self,
            createHeroCameraForceChannelDefaults(1, 0.06, "ease_out"),
        );
        const worldChannel = this.conf.force_follow.world = this._normalizeForceChannel(
            this.conf.force_follow.world,
            createHeroCameraForceChannelDefaults(0.5, 0.18, "ease_in_out"),
        );
        const forceFolder = this._forceFolder = cameraFolder.addFolder({
            title: "Force follow (disabled)",
            expanded: false,
        });
        forceFolder.disabled = true;

        forceFolder.addInput(this.conf.force_follow, "enable", { label: "enable" }).on("change", onCameraChange);

        addConfigDescriptionList({
            folder: forceFolder,
            expanded: false,
            items: [
                ...HERO_CAMERA_FORCE_INFO,
                ...HERO_CAMERA_FORCE_TOTAL_INFO,
            ],
            model: this._forceFollowDebug,
            monitors: HERO_CAMERA_FORCE_TOTAL_MONITORS,
        });
        addConfigDebugToggle({
            folder: forceFolder,
            model: this.conf.debug as unknown as Record<string, any>,
            key: "force",
            title: "D",
            tooltip: "Camera force total debug",
            onChange: onCameraChange,
        });

        const selfFolder = this._initForceChannelGUI(
            forceFolder,
            "Self",
            selfChannel,
            "self",
            onCameraChange,
            HERO_CAMERA_FORCE_SELF_INFO,
            this._forceFollowDebug,
            HERO_CAMERA_FORCE_SELF_MONITORS,
        );
        const worldFolder = this._initForceChannelGUI(
            forceFolder,
            "World",
            worldChannel,
            "world",
            onCameraChange,
            HERO_CAMERA_FORCE_WORLD_INFO,
            this._forceFollowDebug,
            HERO_CAMERA_FORCE_WORLD_MONITORS,
        );
        this._forceSelfFolder = selfFolder.folder;
        this._forceSelfCurveControl = selfFolder.curveControl;
        this._forceWorldFolder = worldFolder.folder;
        this._forceWorldCurveControl = worldFolder.curveControl;
    }

    private _initForceChannelGUI(
        parent: FolderApi,
        title: string,
        channel: HeroCameraForceFollowChannelConfig,
        key: string,
        onCameraChange: () => void,
        descItems: Array<{ name: string; desc: string; }>,
        descModel?: Record<string, any>,
        descMonitors?: Array<{ key: string; label?: string; format?: (value: any) => string; view?: "graph"; min?: number; max?: number; }>,
    ) {
        const folder = parent.addFolder({
            title,
            expanded: false,
        });

        folder.addInput(channel, "react_k", {
            label: "react_k",
            min: -3,
            max: 3,
            step: 0.01,
        }).on("change", onCameraChange);
        folder.addInput(channel, "follow_t", {
            label: "follow_t",
            min: 0,
            max: 2,
            step: 0.001,
        }).on("change", onCameraChange);

        const curveControl = addCustomBezierControl({
            folder,
            model: channel as unknown as Record<string, any>,
            curveKey: "curve",
            presetKey: "curve_preset",
            labelPreset: `${key}_curve`,
            labelCurve: `${key}_curve4`,
            onChange: onCameraChange,
        });

        addConfigDescriptionList({
            folder,
            expanded: false,
            items: descItems,
            model: descModel,
            monitors: descMonitors,
        });
        addConfigDebugToggle({
            folder,
            model: this.conf.debug as unknown as Record<string, any>,
            key: key === "self" ? "force_self" : "force_world",
            title: "D",
            tooltip: `Camera ${key} force debug`,
            onChange: onCameraChange,
        });

        return {
            folder,
            curveControl,
        };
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
        this._forceSelfCurveControl?.sync();
        this._forceWorldCurveControl?.sync();
        if (!this.conf.force_follow.enable) {
            this._resetForceFollowOffsets();
            this._updateForceFollowDebug(null);
        }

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
            this._lastCameraFocus.copy(cameraFocus);
            this._hasLastCameraFocus = true;
            const previewBaseOrbit = this._calcOrbitCameraPos(cameraFocus);
            const previewCollisionOrbit = previewBaseOrbit.clone();
            const previewOrbit = (this.orbitPosPhys ?? previewCollisionOrbit).clone();
            const previewFinal = (this.posPhys ?? previewOrbit).clone();
            this._syncDebugPreview({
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
                sceneCamera: this._debugPreviewCamera,
                forceFollow: this._buildForceFollowDebugState(previewOrbit.clone(), previewCollisionOrbit.clone()),
            }, showDebug);
        } else {
            this._debugGroup.visible = showDebug;
            if (!showDebug) {
                this._clearDebugGroup();
            }
        }
    }

    setDebugVisible(show: boolean) {
        this._rootDebugVisible = show;
        const visible = this._isDebugVisible(show);
        this._debugGroup.visible = visible;
        if (!visible) {
            this._clearDebugGroup();
        }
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
        this._syncOrbitAnchorFromConfig();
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
        this._syncOrbitAnchorFromConfig();
        this._resetCollisionAdoptState();

        if (save) {
            this.refresh({ save: true, resetCollision: false });
        }
    }

    getControlFrame(): HeroMotionControlFrame {
        this._ensureOrbitAnchor();

        const yaw = this._orbitAnchorYaw;
        this._controlForward.set(-Math.cos(yaw), 0, -Math.sin(yaw)).normalize();
        this._controlRight.set(Math.sin(yaw), 0, -Math.cos(yaw)).normalize();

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
            const cameraPos = this.posPhys ?? this.orbitPosPhys ?? null;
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
        return this._collisionSolver.calcOrbitCameraPos(
            focus,
            this._orbitAnchorPitch,
            this._orbitAnchorYaw,
            this._orbitAnchorRadius,
        );
    }

    private _applyDebugOrbit(camera: Camera, focus: Vector3) {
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
        camera.lookAt(focus);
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
        const cameraFocus = this._getCameraFocus(focus);
        this._lastCameraFocus.copy(cameraFocus);
        this._hasLastCameraFocus = true;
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
        const forceOffset = this._applyForceFollow(motionState, delta);
        const orbitTarget = this._tmpForceOrbit.copy(this.orbitPosPhys).add(forceOffset);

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

            groundMinY = this._getGroundMinY(mesh, focus);
            if (this._forceFollowRuntimeEnabled && hasGroundClamp && groundMinY != null) {
                const minForceOffsetY = groundMinY - this.orbitPosPhys.y;
                if (forceOffset.y < minForceOffsetY) {
                    forceOffset.y = minForceOffsetY;
                }
            }
            orbitTarget.copy(collisionTarget);
            collisionLift = hasGroundClamp ? Math.max(0, groundTarget.y - this.orbitPosPhys.y) : 0;
            groundClampPoint = hasGroundClamp
                ? groundTarget.clone()
                : new Vector3(groundTarget.x, groundMinY, groundTarget.z);
            occlusionMinY = null;
            occlusionCameraPoint = null;
            if (constrained) {
                const adoptFrom = baseOrbitConstrained ? baseOrbitDesired : this.orbitPosPhys;
                const adoptTarget = baseOrbitConstrained
                    ? baseOrbitTarget
                    : this._tmpCollisionAdoptTarget.copy(collisionTarget).sub(forceOffset);
                this._adoptCollisionOrbitState(mesh, cameraFocus, adoptFrom, adoptTarget, delta, focus);
            } else {
                this._resetCollisionAdoptState();
            }
            this._stabilizeFinalCameraVelocityOnCollisionRelease(collisionTarget, constrained);
            this._applyFinalCameraFlow(collisionTarget, delta);
            groundMinY = this._getGroundMinY(mesh, focus);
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
            focus: cameraFocus,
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
            forceFollow: this._buildForceFollowDebugState(this.orbitPosPhys.clone(), baseOrbitTarget.clone()),
        }, this._isDebugVisible(debugVisible));

        if (!this.conf.enable) {
            if (this.conf.debug_orbit) {
                this._applyDebugOrbit(camera, cameraFocus);
            } else {
                this._resetDebugOrbitState();
            }
            return;
        }
        this._resetDebugOrbitState();
        camera.position.copy(this.posPhys);
        camera.lookAt(cameraFocus);
    }

    private _normalizeConfig() {
        this._applyNormalizedConfig(this.conf);
    }

    private _applyNormalizedConfig(source: unknown) {
        const normalized = normalizeHeroCameraConfig(source, {
            radiusMin: this.confConst.radiusMin,
            radiusMax: this.confConst.radiusMax,
            pitchMin: this.confConst.pitchMin,
            pitchMax: this.confConst.pitchMax,
        });

        const conf = this.conf;
        conf.enable = normalized.enable;
        conf.debug_orbit = normalized.debug_orbit;
        conf.debug.camera = normalized.debug.camera;
        conf.debug.follow = normalized.debug.follow;
        conf.debug.collision = normalized.debug.collision;
        conf.debug.force = normalized.debug.force;
        conf.debug.force_self = normalized.debug.force_self;
        conf.debug.force_world = normalized.debug.force_world;
        conf.radius = normalized.radius;
        conf.radius_min = normalized.radius_min;
        conf.radius_max = normalized.radius_max;
        conf.focus_offset.copy(normalized.focus_offset);
        conf.param.yaw = normalized.param.yaw;
        conf.param.pitch = normalized.param.pitch;
        conf.cam_follow_t = normalized.cam_follow_t;
        this._copyCurve(conf.cam_follow_curve, normalized.cam_follow_curve);
        conf.cam_follow_curve_preset = normalized.cam_follow_curve_preset;

        conf.force_follow.enable = normalized.force_follow.enable;
        this._applyNormalizedForceChannel(conf.force_follow.self, normalized.force_follow.self);
        this._applyNormalizedForceChannel(conf.force_follow.world, normalized.force_follow.world);

        conf.collision.enable = normalized.collision.enable;
        conf.collision.surface_enable = normalized.collision.surface_enable;
        conf.collision.ray_enable = normalized.collision.ray_enable;
        conf.collision.collision_response_t = normalized.collision.collision_response_t;
        this._copyCurve(conf.collision.collision_response_curve, normalized.collision.collision_response_curve);
        conf.collision.collision_response_curve_preset = normalized.collision.collision_response_curve_preset;
        conf.collision.collision_adopt_t = normalized.collision.collision_adopt_t;
        conf.collision.debug_draw_mode = normalized.collision.debug_draw_mode;
        conf.collision.margin = normalized.collision.margin;
        conf.collision.raySamples = normalized.collision.raySamples;
        conf.collision.diag_enable = normalized.collision.diag_enable;
        conf.collision.diag_log = normalized.collision.diag_log;
        conf.collision.diag_threshold = normalized.collision.diag_threshold;

        this._syncOrbitAnchorFromConfig();
    }

    private _applyNormalizedForceChannel(
        target: HeroCameraForceFollowChannelConfig,
        source: HeroCameraForceFollowChannelConfig,
    ) {
        target.react_k = source.react_k;
        target.follow_t = source.follow_t;
        this._copyCurve(target.curve, source.curve);
        target.curve_preset = source.curve_preset;
    }

    private _copyCurve(target: Curve4, source: Curve4) {
        target[0] = source[0];
        target[1] = source[1];
        target[2] = source[2];
        target[3] = source[3];
    }

    private _readNumber(value: unknown, fallback: number) {
        const n = Number(value);
        return Number.isFinite(n) ? n : fallback;
    }

    private _normalizeForceChannel(channel: HeroCameraForceFollowChannelConfig | null | undefined, fallback: HeroCameraForceFollowChannelConfig) {
        return normalizeHeroCameraForceChannelConfig(channel, fallback);
    }

    private _applyForceFollow(motionState: HeroCameraMotionState | null, delta: number) {
        if (!this._forceFollowRuntimeEnabled || !this.conf.force_follow.enable || !motionState) {
            this._resetForceFollowOffsets();
            this._updateForceFollowDebug(null);
            return this._forceTotalOffset;
        }

        this._forceSelfSource.copy(motionState.selfVelocity);
        this._forceWorldSource.copy(motionState.worldVelocity);

        const allowImpulse = !this._cameraIsDragging;
        this._forceSelfHasPrevSource = this._updateForceChannel(
            this._forceSelfOffset,
            this._forceSelfSource,
            this._forceSelfPrevSource,
            this.conf.force_follow.self,
            delta,
            this._forceSelfHasPrevSource,
            allowImpulse,
        );
        this._forceWorldHasPrevSource = this._updateForceChannel(
            this._forceWorldOffset,
            this._forceWorldSource,
            this._forceWorldPrevSource,
            this.conf.force_follow.world,
            delta,
            this._forceWorldHasPrevSource,
            allowImpulse,
        );

        this._forceTotalOffset
            .copy(this._forceSelfOffset)
            .add(this._forceWorldOffset);
        this._limitForceOffset(this._forceTotalOffset);

        this._updateForceFollowDebug(motionState);
        return this._forceTotalOffset;
    }

    private _updateForceChannel(
        current: Vector3,
        source: Vector3,
        prevSource: Vector3,
        channel: HeroCameraForceFollowChannelConfig,
        delta: number,
        hasPrevSource: boolean,
        allowImpulse: boolean,
    ) {
        if (!hasPrevSource) {
            prevSource.copy(source);
            hasPrevSource = true;
        }

        if (allowImpulse && Math.abs(channel.react_k) > 0.000001) {
            this._applyForceImpulse(current, source, prevSource, channel);
        }
        prevSource.copy(source);

        const decayTime = allowImpulse
            ? channel.follow_t
            : Math.min(channel.follow_t, 0.05);
        const followT = this._getCurveFollowT(delta, decayTime, channel.curve);
        current.lerp(this._tmpForceTarget.set(0, 0, 0), followT);
        if (current.lengthSq() <= 0.0000001) {
            current.set(0, 0, 0);
        }
        return hasPrevSource;
    }

    private _applyForceImpulse(
        current: Vector3,
        source: Vector3,
        prevSource: Vector3,
        channel: HeroCameraForceFollowChannelConfig,
    ) {
        const threshold = this._getForceImpulseThreshold();
        const sourceLen = source.length();
        if (sourceLen <= threshold) {
            return;
        }

        const prevLen = prevSource.length();
        const becameActive = prevLen <= threshold;
        const deltaLen = this._tmpForceDelta.copy(source).sub(prevSource).length();
        const sourceGrew = sourceLen > prevLen + threshold * 0.35;
        const directionChanged = this._hasForceDirectionChanged(source, prevSource, sourceLen, prevLen, threshold);

        if (!becameActive && !(deltaLen > threshold && (sourceGrew || directionChanged))) {
            return;
        }

        if (becameActive || directionChanged) {
            this._tmpForceTarget.copy(source);
        } else {
            this._tmpForceTarget.copy(this._tmpForceDelta);
        }
        this._tmpForceTarget.multiplyScalar(channel.react_k * this._forceReactionWindow);
        this._limitForceOffset(this._tmpForceTarget);
        current.add(this._tmpForceTarget);
        this._limitForceOffset(current);
    }

    private _hasForceDirectionChanged(
        source: Vector3,
        prevSource: Vector3,
        sourceLen: number,
        prevLen: number,
        threshold: number,
    ) {
        if (sourceLen <= threshold || prevLen <= threshold) {
            return false;
        }

        const dot = this._tmpForceSourceDir.copy(source).normalize()
            .dot(this._tmpForcePrevDir.copy(prevSource).normalize());
        return dot < 0.55;
    }

    private _getForceImpulseThreshold() {
        return 0.08;
    }

    private _limitForceOffset(vector: Vector3) {
        const maxLen = Math.max(0.12, this.conf.radius * 0.42);
        const len = vector.length();
        if (len <= maxLen || len <= 0.0000001) {
            return vector;
        }

        vector.multiplyScalar(maxLen / len);
        return vector;
    }

    private _resetForceFollowOffsets() {
        this._forceSelfOffset.set(0, 0, 0);
        this._forceWorldOffset.set(0, 0, 0);
        this._forceTotalOffset.set(0, 0, 0);
        this._forceSelfSource.set(0, 0, 0);
        this._forceWorldSource.set(0, 0, 0);
        this._forceSelfPrevSource.set(0, 0, 0);
        this._forceWorldPrevSource.set(0, 0, 0);
        this._forceSelfHasPrevSource = false;
        this._forceWorldHasPrevSource = false;
    }

    private _updateForceFollowDebug(motionState: HeroCameraMotionState | null) {
        this._copyVectorToDebug("self", motionState?.selfVelocity ?? null);
        this._copyVectorToDebug("world", motionState?.worldVelocity ?? null);
        this._copyVectorToDebug("offset", this._forceTotalOffset);
    }

    private _copyVectorToDebug(prefix: "self" | "world" | "offset", value: Vector3 | null) {
        const x = value?.x ?? 0;
        const y = value?.y ?? 0;
        const z = value?.z ?? 0;
        (this._forceFollowDebug as any)[`${prefix}_x`] = Number(x.toFixed(4));
        (this._forceFollowDebug as any)[`${prefix}_y`] = Number(y.toFixed(4));
        (this._forceFollowDebug as any)[`${prefix}_z`] = Number(z.toFixed(4));
        (this._forceFollowDebug as any)[`${prefix}_mag`] = Number((value ? value.length() : 0).toFixed(4));
    }

    private _buildForceFollowDebugState(orbitBase: Vector3, collisionOrbit: Vector3) {
        if (!this._forceFollowRuntimeEnabled || !this.conf.force_follow.enable) {
            return null;
        }

        const selfCamera = this._tmpSelfCamera.copy(orbitBase).add(this._forceSelfOffset).clone();
        const worldCamera = this._tmpWorldCamera.copy(orbitBase).add(this._forceWorldOffset).clone();
        const totalCamera = this._tmpTotalCamera.copy(orbitBase).add(this._forceTotalOffset).clone();

        return {
            orbitBase: orbitBase.clone(),
            collisionOrbit: collisionOrbit.clone(),
            self: this._forceSelfSource.clone(),
            world: this._forceWorldSource.clone(),
            selfOffset: this._forceSelfOffset.clone(),
            worldOffset: this._forceWorldOffset.clone(),
            totalOffset: this._forceTotalOffset.clone(),
            selfCamera,
            worldCamera,
            totalCamera,
        };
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

        this._syncConfigFromEffectiveCamera();
        const next = this.conf.radius + delta * this.confConst.radiusStep;
        this.conf.radius = Math.min(this._getRadiusMax(), Math.max(this._getRadiusMin(), next));
        this._syncOrbitAnchorFromConfig();
        this._resetCollisionState();
        this.refresh({ save: true });
        event.preventDefault();
    };

    private _syncDebugPreview(state: HeroCameraDebugState, show: boolean) {
        this._debugGroup.visible = show;
        if (!show) {
            this._clearDebugGroup();
            return;
        }

        const focus = state.focus;
        const cameraPos = state.finalCamera;
        const camera0 = state.camera0;
        const camera1 = state.camera1;
        const rayLiftCamera = state.rayLiftCamera;
        const rayRawCamera = state.rayRawCamera;
        const camera2 = state.camera2;
        const baseDesired = state.baseDesired;
        const collisionOrbit = state.collisionOrbit;
        const orbitFollow = state.orbitFollow;
        const showCamera = this.conf.debug.camera === true;
        const showFollow = this.conf.debug.follow === true;
        const showCollision = this._isCollisionDebugVisible();
        const showForce = this.conf.debug.force === true;
        const showSelf = this.conf.debug.force_self === true;
        const showWorld = this.conf.debug.force_world === true;
        const showFinal = showCamera || showFollow || showCollision || showForce || showSelf || showWorld;

        this._clearDebugGroup();

        this._debugGroup.add(this._debugFactory.makeSphere(focus, 0.016, "#3afc78"));
        if (showFinal) {
            this._debugGroup.add(this._debugFactory.makeSphere(cameraPos, 0.02, "#b744ff"));
            this._debugGroup.add(this._debugFactory.makeLine(focus, cameraPos, "#55ff44", 0.01));
        }

        if (showFollow) {
            this._debugGroup.add(this._debugFactory.makeSphere(camera0, 0.014, "#ffd047"));
            this._debugGroup.add(this._debugFactory.makeLine(focus, camera0, "#ffd047", 0.006));
            this._drawRadiusBounds(focus, camera0);
        }

        if (showCollision) {
            if (!showFollow) {
                this._debugGroup.add(this._debugFactory.makeSphere(camera0, 0.012, "#ffd047"));
                this._debugGroup.add(this._debugFactory.makeLine(focus, camera0, "#ffd047", 0.0045));
            }
            this._debugGroup.add(this._debugFactory.makeSphere(camera1, 0.013, "#ff9a2f"));
            this._debugGroup.add(this._debugFactory.makeLine(camera0, camera1, "#ff9a2f", 0.0045));
            if (rayLiftCamera) {
                this._debugGroup.add(this._debugFactory.makeSphere(rayLiftCamera, 0.0115, "#2df7a3"));
                this._debugGroup.add(this._debugFactory.makeLine(camera1, rayLiftCamera, "#2df7a3", 0.0035));
            }
            if (rayRawCamera.distanceToSquared(camera1) > 0.000001 || state.hasRayCollision) {
                this._debugGroup.add(this._debugFactory.makeSphere(rayRawCamera, 0.012, "#ffffff"));
                this._debugGroup.add(this._debugFactory.makeLine(camera1, rayRawCamera, "#ffffff", 0.004));
            }
            this._debugGroup.add(this._debugFactory.makeSphere(camera2, 0.014, "#7dd3fc"));
            this._debugGroup.add(this._debugFactory.makeLine(rayRawCamera, camera2, "#7dd3fc", 0.004));
        }

        if (showCollision && collisionOrbit.distanceToSquared(baseDesired) > 0.000001) {
            this._debugGroup.add(this._debugFactory.makeSphere(collisionOrbit, 0.0105, "#ff69d4"));
            this._debugGroup.add(this._debugFactory.makeLine(baseDesired, collisionOrbit, "#ff69d4", 0.0035));
        }

        if ((showFollow || showCollision) && orbitFollow.distanceToSquared(collisionOrbit) > 0.000001) {
            this._debugGroup.add(this._debugFactory.makeSphere(orbitFollow, 0.012, "#ff9a2f"));
            this._debugGroup.add(this._debugFactory.makeLine(orbitFollow, collisionOrbit, "#ff9a2f", 0.004));
        }

        if (state.forceFollow) {
            const vectorScale = this._forceVectorDrawScale;
            const forceFollow = state.forceFollow;
            if (showCollision && forceFollow.orbitBase.distanceToSquared(forceFollow.collisionOrbit) > 0.000001) {
                this._debugGroup.add(this._debugFactory.makeSphere(forceFollow.collisionOrbit, 0.0105, "#ff69d4"));
                this._debugGroup.add(this._debugFactory.makeLine(forceFollow.orbitBase, forceFollow.collisionOrbit, "#ff69d4", 0.0035));
            }

            if (showSelf && vectorScale > 0) {
                this._drawDebugVector(focus, forceFollow.self, "#30e3ff", vectorScale, 0.0042);
            }
            if (showWorld && vectorScale > 0) {
                this._drawDebugVector(focus, forceFollow.world, "#7dd3fc", vectorScale, 0.0042);
            }

            if (showSelf) {
                this._debugGroup.add(this._debugFactory.makeSphere(forceFollow.selfCamera, 0.0105, "#30e3ff"));
                this._debugGroup.add(this._debugFactory.makeLine(forceFollow.orbitBase, forceFollow.selfCamera, "#30e3ff", 0.0035));
                this._drawDebugVector(forceFollow.orbitBase, forceFollow.selfOffset, "#30e3ff", 1, 0.0042);
            }
            if (showWorld) {
                this._debugGroup.add(this._debugFactory.makeSphere(forceFollow.worldCamera, 0.0105, "#7dd3fc"));
                this._debugGroup.add(this._debugFactory.makeLine(forceFollow.orbitBase, forceFollow.worldCamera, "#7dd3fc", 0.0035));
                this._drawDebugVector(forceFollow.orbitBase, forceFollow.worldOffset, "#7dd3fc", 1, 0.0042);
            }
            if (showForce) {
                this._debugGroup.add(this._debugFactory.makeSphere(forceFollow.totalCamera, 0.011, "#ffffff"));
                this._debugGroup.add(this._debugFactory.makeLine(forceFollow.orbitBase, forceFollow.totalCamera, "#ffffff", 0.004));
                this._drawDebugVector(forceFollow.orbitBase, forceFollow.totalOffset, "#ffffff", 1, 0.005);
            }
        }

        if (showFinal) {
            const lensSource = state.sceneCamera instanceof PerspectiveCamera
                ? state.sceneCamera
                : this._lastScenePerspective;
            if (lensSource instanceof PerspectiveCamera) {
                this._debugPreviewCamera.fov = lensSource.fov;
                this._debugPreviewCamera.aspect = lensSource.aspect;
                this._debugPreviewCamera.near = lensSource.near;
                this._debugPreviewCamera.far = lensSource.far;
                this._debugPreviewCamera.zoom = lensSource.zoom;
            }
            this._debugPreviewCamera.position.copy(cameraPos);
            this._debugPreviewCamera.up.set(0, 1, 0);
            this._debugPreviewCamera.lookAt(focus);
            this._debugPreviewCamera.updateProjectionMatrix();
            this._debugPreviewCamera.updateMatrixWorld(true);

            const viewDir = focus.clone().sub(cameraPos);
            const viewLen = Math.max(0.2, viewDir.length() * 0.25);
            if (viewDir.lengthSq() > 0.000001) {
                this._debugPreviewCamera.getWorldDirection(this._debugForward).normalize();
                this._debugRight.setFromMatrixColumn(this._debugPreviewCamera.matrixWorld, 0).normalize();
                this._debugUp.setFromMatrixColumn(this._debugPreviewCamera.matrixWorld, 1).normalize();

                this._drawDebugFrustum(cameraPos, focus);

                this._debugGroup.add(this._debugFactory.makeLine(cameraPos, cameraPos.clone().add(this._debugForward.clone().multiplyScalar(viewLen)), "#ff6bf2", 0.006));
                this._debugGroup.add(this._debugFactory.makeLine(cameraPos, cameraPos.clone().add(this._debugRight.clone().multiplyScalar(viewLen * 0.5)), "#30e3ff", 0.004));
                this._debugGroup.add(this._debugFactory.makeLine(cameraPos, cameraPos.clone().add(this._debugUp.clone().multiplyScalar(viewLen * 0.5)), "#3afc78", 0.004));
            }
        }

        if (!state.collisionEnabled || !showCollision) {
            return;
        }

        if (state.groundClampPoint) {
            this._debugGroup.add(this._debugFactory.makeSphere(state.groundClampPoint, 0.012, state.hasGroundClamp ? "#ff8a2b" : "#8c6b52"));
            this._debugGroup.add(this._debugFactory.makeLine(orbitFollow, state.groundClampPoint, "#ff8a2b", 0.0035));
        }

        if (state.occlusionCameraPoint) {
            this._debugGroup.add(this._debugFactory.makeSphere(state.occlusionCameraPoint, 0.013, state.hasRayCollision ? "#ff3b30" : "#8a8a8a"));
            this._debugGroup.add(this._debugFactory.makeLine(orbitFollow, state.occlusionCameraPoint, "#ff3b30", 0.0045));
        }

        state.samples.forEach((sample) => {
            const color = sample.blocksRay ? "#ff5c5c" : "#2ad4ff";
            const rayColor = sample.blocksRay ? "#ffffff" : "#8894aa";
            this._debugGroup.add(this._debugFactory.makeSphere(sample.rayPoint, sample.blocksRay ? 0.008 : 0.0055, rayColor));
            this._debugGroup.add(this._debugFactory.makeSphere(sample.groundPoint, sample.blocksRay ? 0.009 : 0.006, color));
            this._debugGroup.add(this._debugFactory.makeLine(sample.rayPoint, sample.groundPoint, color, sample.blocksRay ? 0.0028 : 0.0018));

            if (sample.blocksRay) {
                this._debugGroup.add(this._debugFactory.makeSphere(sample.requiredCameraPoint, 0.0075, "#ffb347"));
                this._debugGroup.add(this._debugFactory.makeLine(sample.groundPoint, sample.requiredCameraPoint, "#ffb347", 0.0018));
            }
        });
    }

    private _isDebugVisible(_rootVisible = this._rootDebugVisible) {
        return this.conf.debug.camera === true
            || this.conf.debug.follow === true
            || this._isCollisionDebugVisible()
            || this.conf.debug.force === true
            || this.conf.debug.force_self === true
            || this.conf.debug.force_world === true;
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

    private _drawDebugVector(origin: Vector3, vector: Vector3, color: string, scale: number, radius = 0.004) {
        if (scale <= 0 || vector.lengthSq() <= 0.0000001) {
            return;
        }

        const target = origin.clone().add(vector.clone().multiplyScalar(scale));
        if (target.distanceToSquared(origin) <= 0.0000001) {
            return;
        }

        this._debugGroup.add(this._debugFactory.makeLine(origin, target, color, radius));
        this._debugGroup.add(this._debugFactory.makeSphere(target, Math.max(0.008, radius * 1.8), color));
    }

    private _drawRadiusBounds(focus: Vector3, camera0: Vector3) {
        const dir = camera0.clone().sub(focus);
        if (dir.lengthSq() <= 0.000001) {
            return;
        }

        dir.normalize();
        const minPoint = focus.clone().add(dir.clone().multiplyScalar(this._getRadiusMin()));
        const maxPoint = focus.clone().add(dir.clone().multiplyScalar(this._getRadiusMax()));

        this._debugGroup.add(this._makeRadiusShell(focus, this._getRadiusMin(), "#30e3ff", 0.055));
        this._debugGroup.add(this._makeRadiusShell(focus, this._getRadiusMax(), "#ffd047", 0.035));
        this._debugGroup.add(this._debugFactory.makeSphere(minPoint, 0.009, "#8c6b52"));
        this._debugGroup.add(this._debugFactory.makeSphere(maxPoint, 0.011, "#ffd047"));
        this._debugGroup.add(this._debugFactory.makeLine(minPoint, maxPoint, "#ffd047", 0.0022));
    }

    private _makeRadiusShell(focus: Vector3, radius: number, color: string, opacity: number) {
        const shell = new Mesh(
            new SphereGeometry(Math.max(0.001, radius), 32, 16),
            new MeshBasicMaterial({
                color,
                transparent: true,
                opacity,
                depthWrite: false,
                side: DoubleSide,
            }),
        );
        shell.position.copy(focus);
        shell.renderOrder = -10;
        return shell;
    }

    private _clearDebugGroup() {
        while (this._debugGroup.children.length) {
            const child = this._debugGroup.children[this._debugGroup.children.length - 1];
            this._debugGroup.remove(child);
            this._disposeDebugObject(child);
        }
    }

    private _disposeDebugObject(obj: Object3D | null) {
        if (!obj) return;

        obj.traverse((it: Object3D) => {
            //@ts-ignore
            it.geometry?.dispose?.();

            //@ts-ignore
            const mat = it.material;
            if (!mat) return;

            if (Array.isArray(mat)) {
                mat.forEach((material) => material?.dispose?.());
                return;
            }

            mat.dispose?.();
        });

        obj.clear();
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

    private _drawDebugFrustum(cameraPos: Vector3, focus: Vector3) {
        const aspect = Math.max(0.0001, this._debugPreviewCamera.aspect || 1);
        const effectiveFov = MathUtils.degToRad(
            typeof this._debugPreviewCamera.getEffectiveFOV === "function"
                ? this._debugPreviewCamera.getEffectiveFOV()
                : this._debugPreviewCamera.fov
        );
        const tanHalfFov = Math.tan(effectiveFov * 0.5);
        const focusDistance = Math.max(0.08, cameraPos.distanceTo(focus));
        const previewNear = Math.max(0.05, Math.min(0.18, focusDistance * 0.18));
        const previewFar = Math.max(
            previewNear + 0.18,
            Math.min(focusDistance, Math.max(this.conf.radius * 0.9, 1.25))
        );

        const makeCorners = (distance: number) => {
            const halfHeight = tanHalfFov * distance;
            const halfWidth = halfHeight * aspect;
            const center = cameraPos.clone().add(this._debugForward.clone().multiplyScalar(distance));

            return {
                center,
                rt: center.clone().add(this._debugUp.clone().multiplyScalar(halfHeight)).add(this._debugRight.clone().multiplyScalar(halfWidth)),
                lt: center.clone().add(this._debugUp.clone().multiplyScalar(halfHeight)).add(this._debugRight.clone().multiplyScalar(-halfWidth)),
                rb: center.clone().add(this._debugUp.clone().multiplyScalar(-halfHeight)).add(this._debugRight.clone().multiplyScalar(halfWidth)),
                lb: center.clone().add(this._debugUp.clone().multiplyScalar(-halfHeight)).add(this._debugRight.clone().multiplyScalar(-halfWidth)),
            };
        };

        const near = makeCorners(previewNear);
        const far = makeCorners(previewFar);

        this._debugGroup.add(this._debugFactory.makeLine(near.lt, near.rt, "#7cf7ff", 0.0028));
        this._debugGroup.add(this._debugFactory.makeLine(near.rt, near.rb, "#7cf7ff", 0.0028));
        this._debugGroup.add(this._debugFactory.makeLine(near.rb, near.lb, "#7cf7ff", 0.0028));
        this._debugGroup.add(this._debugFactory.makeLine(near.lb, near.lt, "#7cf7ff", 0.0028));

        this._debugGroup.add(this._debugFactory.makeLine(far.lt, far.rt, "#3b7bff", 0.0022));
        this._debugGroup.add(this._debugFactory.makeLine(far.rt, far.rb, "#3b7bff", 0.0022));
        this._debugGroup.add(this._debugFactory.makeLine(far.rb, far.lb, "#3b7bff", 0.0022));
        this._debugGroup.add(this._debugFactory.makeLine(far.lb, far.lt, "#3b7bff", 0.0022));

        this._debugGroup.add(this._debugFactory.makeLine(cameraPos, far.lt, "#b0c7ff", 0.0022));
        this._debugGroup.add(this._debugFactory.makeLine(cameraPos, far.rt, "#b0c7ff", 0.0022));
        this._debugGroup.add(this._debugFactory.makeLine(cameraPos, far.rb, "#b0c7ff", 0.0022));
        this._debugGroup.add(this._debugFactory.makeLine(cameraPos, far.lb, "#b0c7ff", 0.0022));
        this._debugGroup.add(this._debugFactory.makeLine(near.center, far.center, "#4da9ff", 0.0024));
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
        const followTime = Math.max(0, this._readNumber(this.conf.cam_follow_t, 0));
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
