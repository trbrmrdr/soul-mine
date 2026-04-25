import { Camera, Group, MathUtils, Object3D, PerspectiveCamera, Vector2, Vector3 } from "three";
import { FolderApi } from "tweakpane";

import { options } from "../../options";
import { clamp01, easeInOutSine } from "../../../../helper/Easing";
import { MorphMesh } from "../MorphMesh/MorphMesh";
import {
    Curve4,
    evalCurve,
} from "../../../../base/tweakpane/MotionCurve";
import { addConfigDescriptionList, addCustomBezierControl, CustomBezierControl } from "../../../../base/tweakpane/TweakpaneTools";
import type { HeroCameraMotionState } from "./HeroMotion";
import {
    createHeroCameraConfigDefaults,
    createHeroCameraForceChannelDefaults,
    HeroCameraConfig,
    HeroCameraForceFollowChannelConfig,
    normalizeHeroCameraConfig,
    normalizeHeroCameraForceChannelConfig,
} from "./HeroCameraConfig";
import {
    HERO_CAMERA_COLLISION_MONITORS,
    HERO_CAMERA_COLLISION_INFO,
    HERO_CAMERA_FOLLOW_INFO,
    HERO_CAMERA_FORCE_DEBUG_INFO,
    HERO_CAMERA_FORCE_DEBUG_MONITORS,
    HERO_CAMERA_FORCE_INFO,
    HERO_CAMERA_FORCE_SELF_INFO,
    HERO_CAMERA_FORCE_SELF_MONITORS,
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

type HeroCameraCollisionDebugSample = {
    t: number;
    rayPoint: Vector3;
    surfacePoint: Vector3;
    requiredCameraPoint: Vector3;
    blocksRay: boolean;
};

type HeroCameraForceFollowDebugState = {
    orbitBase: Vector3;
    priorOrbit: Vector3;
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
    baseDesired: Vector3;
    priorTarget: Vector3;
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
        radiusMax: 24,
        collisionSolveIterations: 14,
    } as const;

    readonly pos = new Vector3();
    posPhys: Vector3 | null = null;
    orbitPosPhys: Vector3 | null = null;

    private readonly _debugGroup = new Group();
    private readonly _debugPreviewCamera = new PerspectiveCamera(50, 1, 0.01, 200);
    private readonly _cameraDragPoint = new Vector2();
    private readonly _tmpFollowCamera = new Vector3();
    private readonly _tmpCollisionTarget = new Vector3();
    private readonly _tmpSelfCamera = new Vector3();
    private readonly _tmpWorldCamera = new Vector3();
    private readonly _tmpTotalCamera = new Vector3();
    private readonly _tmpForceOrbit = new Vector3();
    private readonly _tmpForceTarget = new Vector3();
    private readonly _collisionDebugSamples: HeroCameraCollisionDebugSample[] = [];
    private readonly _debugForward = new Vector3();
    private readonly _debugRight = new Vector3();
    private readonly _debugUp = new Vector3();
    private readonly _forceSelfOffset = new Vector3();
    private readonly _forceWorldOffset = new Vector3();
    private readonly _forceTotalOffset = new Vector3();
    private readonly _forceSelfSource = new Vector3();
    private readonly _forceWorldSource = new Vector3();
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
        prior_lift: 0,
        collision_lift: 0,
    };
    private _lastScenePerspective: PerspectiveCamera | null = null;
    private _cameraIsDragging = false;
    private _isWheelBound = false;
    private _rootDebugVisible = false;
    private _cameraFolder: FolderApi | null = null;
    private _followFolder: FolderApi | null = null;
    private _collisionFolder: FolderApi | null = null;
    private _forceFolder: FolderApi | null = null;
    private _forceSelfFolder: FolderApi | null = null;
    private _forceWorldFolder: FolderApi | null = null;
    private _forceDebugFolder: FolderApi | null = null;
    private _followCurveControl: CustomBezierControl | null = null;
    private _forceSelfCurveControl: CustomBezierControl | null = null;
    private _forceWorldCurveControl: CustomBezierControl | null = null;
    private _liftTween = {
        active: false,
        fromY: 0,
        toY: 0,
        elapsed: 0,
    };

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
        rootFolder.addButton({ title: "setCamero to Hero" }).on("click", () => {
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
            this.refresh({
                save: true,
                focus: context.getFocusPoint(),
                debugVisible: rootFolder.expanded,
            });
        };

        cameraFolder.addInput(this.conf, "enable").on("change", onCameraChange);
        addConfigDescriptionList({
            folder: cameraFolder,
            expanded: false,
            items: HERO_CAMERA_ROOT_INFO,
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
        followFolder.addInput(this.conf, "focusOffset", {
            step: 0.01,
        }).on("change", onCameraChange);
        followFolder.addInput(this.conf, "cam_follow_t", {
            label: "cam_follow_t",
            min: 0,
            max: 3,
            step: 0.001
        }).on("change", onCameraChange);
        this._followCurveControl = addCustomBezierControl({
            folder: followFolder,
            model: this.conf as unknown as Record<string, any>,
            curveKey: "cam_follow_curve",
            presetKey: "cam_follow_curve_preset",
            labelPreset: "cam_curve",
            labelCurve: "cam_curve4",
            curveOptions: {
                linear: "linear",
                ease_in_out: "ease_in_out",
                ease_out: "ease_out",
                ease_in: "ease_in",
                custom: "custom",
            },
            onChange: onCameraChange,
        });
        addConfigDescriptionList({
            folder: followFolder,
            expanded: false,
            items: HERO_CAMERA_FOLLOW_INFO,
        });

        const cameraCollisionFolder = this._collisionFolder = cameraFolder.addFolder({
            title: "Collision",
            expanded: false
        });
        cameraCollisionFolder.addInput(this.conf.collision, "enable", { label: "enable" }).on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "collision_prior", { label: "collision_prior" }).on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "collision_prior_t", {
            label: "collision_prior_t",
            min: 0.001, max: 1.5, step: 0.001
        }).on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "surfaceOffset", {
            label: "surfaceOffset",
            min: 0.001, max: 1, step: 0.001
        }).on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "minGroundDistance", {
            label: "minGroundDistance",
            min: 0.001, max: 2, step: 0.001
        }).on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "obstacleMargin", {
            label: "obstacleMargin",
            min: 0, max: 1, step: 0.001
        }).on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "raySamples", {
            label: "raySamples",
            min: 2, max: 64, step: 1
        }).on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "approachTime", {
            label: "approachTime",
            min: 0.001, max: 1, step: 0.001
        }).on("change", onCameraChange);
        addConfigDescriptionList({
            folder: cameraCollisionFolder,
            expanded: false,
            items: HERO_CAMERA_COLLISION_INFO,
            model: this._collisionDebug,
            monitors: HERO_CAMERA_COLLISION_MONITORS,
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
            title: "Force follow",
            expanded: false,
        });

        forceFolder.addInput(this.conf.force_follow, "enable", { label: "enable" }).on("change", onCameraChange);

        addConfigDescriptionList({
            folder: forceFolder,
            expanded: false,
            items: HERO_CAMERA_FORCE_INFO,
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

        this._initForceFollowDebugGUI(forceFolder, onCameraChange);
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
            min: -1,
            max: 1,
            step: 0.001,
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

        return {
            folder,
            curveControl,
        };
    }

    private _initForceFollowDebugGUI(forceFolder: FolderApi, onCameraChange: () => void) {
        const debugFolder = this._forceDebugFolder = forceFolder.addFolder({
            title: "Debug",
            expanded: false,
        });
        debugFolder.addInput(this.conf.force_follow, "debug", { label: "debug" }).on("change", onCameraChange);
        debugFolder.addInput(this.conf.force_follow, "vector_scale", {
            label: "vector_scale",
            min: 0,
            max: 0.4,
            step: 0.001,
        }).on("change", onCameraChange);
        addConfigDescriptionList({
            folder: debugFolder,
            expanded: false,
            items: HERO_CAMERA_FORCE_DEBUG_INFO,
            model: this._forceFollowDebug,
            monitors: HERO_CAMERA_FORCE_DEBUG_MONITORS,
        });
    }

    refresh({
        save = true,
        focus = null,
        debugVisible = false,
    }: {
        save?: boolean;
        focus?: Vector3 | null;
        debugVisible?: boolean;
    } = {}) {
        this._normalizeConfig();
        this._followCurveControl?.sync();
        this._forceSelfCurveControl?.sync();
        this._forceWorldCurveControl?.sync();
        this.conf.target.copy(this.conf.focusOffset);
        if (!this.conf.force_follow.enable) {
            this._resetForceFollowOffsets();
            this._updateForceFollowDebug(null);
        }

        if (save) {
            this._saveConfig();
        }

        this._rootDebugVisible = debugVisible;
        this._resetCollisionPriorState();
        this._resetLiftTween();

        if (!this.conf.enable) {
            this._cameraIsDragging = false;
        }

        const showDebug = this._isDebugVisible(debugVisible);
        if (focus) {
            const previewBaseOrbit = this._calcOrbitCameraPos(focus);
            const previewPrior = previewBaseOrbit.clone();
            const previewOrbit = (this.orbitPosPhys ?? previewPrior).clone();
            const previewFinal = (this.posPhys ?? previewOrbit).clone();
            this._syncDebugPreview({
                focus: focus.clone(),
                baseDesired: previewBaseOrbit.clone(),
                priorTarget: previewPrior.clone(),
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
                forceFollow: this._buildForceFollowDebugState(previewOrbit.clone(), previewPrior.clone()),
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

    onDown(point: Vector2) {
        if (!this.conf.enable) return;
        this._cameraIsDragging = true;
        this._cameraDragPoint.copy(point);
    }

    onUp() {
        if (!this._cameraIsDragging) return;
        this._cameraIsDragging = false;
        this.refresh({ save: true });
    }

    onMove(point: Vector2) {
        if (!this.conf.enable || !this._cameraIsDragging) return;

        const delta = point.clone().sub(this._cameraDragPoint);
        this._cameraDragPoint.copy(point);
        this._resetCollisionPriorState();

        // Вращение камеры по орбите вокруг героя при зажатой ЛКМ.
        this.conf.param.yaw += delta.x * Math.PI * this.confConst.rotateSpeed;
        this.conf.param.pitch += delta.y * Math.PI * this.confConst.rotateSpeed;
        this.conf.param.pitch = Math.min(
            this.confConst.pitchMax,
            Math.max(this.confConst.pitchMin, this.conf.param.pitch)
        );
    }

    snapSceneCamera(camera: PerspectiveCamera, focus: Vector3) {
        camera.zoom = 1;
        const posCamera = this.posPhys ?? this.pos ?? this._calcOrbitCameraPos(focus);
        camera.position.copy(posCamera);
        camera.lookAt(focus);
    }

    captureSceneCamera(camera: PerspectiveCamera, focus: Vector3) {
        this._adoptSceneCamera(camera, focus);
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
        this.conf.target.copy(this.conf.focusOffset);

        const baseOrbitDesired = this._calcOrbitCameraPos(focus);
        const baseOrbitTarget = this._applyCollisionPrior(mesh, focus, baseOrbitDesired);
        if (!this.orbitPosPhys) {
            this.orbitPosPhys = baseOrbitTarget.clone();
        }
        if (!this.posPhys) {
            this.posPhys = baseOrbitTarget.clone();
        }

        const followT = this._getFollowT(delta);
        this._tmpFollowCamera.copy(this.orbitPosPhys).lerp(baseOrbitTarget, followT);
        this.orbitPosPhys.copy(this._tmpFollowCamera);
        this._applyCollisionPriorToOrbitState(mesh, focus, this.orbitPosPhys);
        const forceOffset = this._applyForceFollow(motionState, delta);
        const orbitTarget = this._tmpForceOrbit.copy(this.orbitPosPhys).add(forceOffset);

        let groundMinY: number | null = null;
        let groundClampPoint: Vector3 | null = null;
        let occlusionMinY: number | null = null;
        let occlusionCameraPoint: Vector3 | null = null;
        let hasGroundClamp = false;
        let hasRayCollision = false;
        let collisionLift = 0;

        if (this.conf.collision.enable) {
            const collisionTarget = this._tmpCollisionTarget.copy(orbitTarget);
            groundMinY = this._getGroundMinY(mesh, collisionTarget);
            if (collisionTarget.y < groundMinY) {
                const minForceOffsetY = groundMinY - this.orbitPosPhys.y;
                if (forceOffset.y < minForceOffsetY) {
                    forceOffset.y = minForceOffsetY;
                }
                collisionTarget.y = groundMinY;
                orbitTarget.y = groundMinY;
                hasGroundClamp = true;
            }
            collisionLift = hasGroundClamp ? Math.max(0, collisionTarget.y - this.orbitPosPhys.y) : 0;
            groundClampPoint = hasGroundClamp
                ? collisionTarget.clone()
                : new Vector3(orbitTarget.x, groundMinY, orbitTarget.z);
            occlusionMinY = null;
            occlusionCameraPoint = null;
            hasRayCollision = false;
            this._collisionDebugSamples.length = 0;
            const collisionFollowT = hasGroundClamp ? Math.max(followT, 0.35) : 1;
            this.posPhys.lerp(collisionTarget, collisionFollowT);
            this._resetLiftTween();
        } else {
            this._collisionDebugSamples.length = 0;
            this._resetLiftTween();
            this.posPhys.copy(orbitTarget);
        }

        this.pos.copy(this.posPhys);
        this._updateCollisionDebug({
            cameraPos: this.posPhys,
            groundMinY,
            requiredMinY: groundMinY,
            priorOrbit: baseOrbitTarget,
            baseDesired: baseOrbitDesired,
            collisionLift,
        });

        this._syncDebugPreview({
            focus: focus.clone(),
            baseDesired: baseOrbitDesired.clone(),
            priorTarget: baseOrbitTarget.clone(),
            orbitFollow: this.orbitPosPhys.clone(),
            finalCamera: this.posPhys.clone(),
            groundMinY,
            groundClampPoint,
            occlusionMinY,
            occlusionCameraPoint,
            hasGroundClamp,
            hasRayCollision,
            collisionEnabled: this.conf.collision.enable,
            samples: this._collisionDebugSamples,
            sceneCamera: camera,
            forceFollow: this._buildForceFollowDebugState(this.orbitPosPhys.clone(), baseOrbitTarget.clone()),
        }, this._isDebugVisible(debugVisible));

        if (!this.conf.enable) return;
        camera.position.copy(this.posPhys);
        camera.lookAt(focus);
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
        conf.radius = normalized.radius;
        conf.focusOffset.copy(normalized.focusOffset);
        conf.target.copy(normalized.target);
        conf.param.yaw = normalized.param.yaw;
        conf.param.pitch = normalized.param.pitch;
        conf.cam_follow_t = normalized.cam_follow_t;
        this._copyCurve(conf.cam_follow_curve, normalized.cam_follow_curve);
        conf.cam_follow_curve_preset = normalized.cam_follow_curve_preset;

        conf.force_follow.enable = normalized.force_follow.enable;
        conf.force_follow.debug = normalized.force_follow.debug;
        conf.force_follow.vector_scale = normalized.force_follow.vector_scale;
        this._applyNormalizedForceChannel(conf.force_follow.self, normalized.force_follow.self);
        this._applyNormalizedForceChannel(conf.force_follow.world, normalized.force_follow.world);

        conf.collision.enable = normalized.collision.enable;
        conf.collision.collision_prior = normalized.collision.collision_prior;
        conf.collision.collision_prior_t = normalized.collision.collision_prior_t;
        conf.collision.surfaceOffset = normalized.collision.surfaceOffset;
        conf.collision.minGroundDistance = normalized.collision.minGroundDistance;
        conf.collision.obstacleMargin = normalized.collision.obstacleMargin;
        conf.collision.raySamples = normalized.collision.raySamples;
        conf.collision.approachTime = normalized.collision.approachTime;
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
        if (!this.conf.force_follow.enable || !motionState) {
            this._resetForceFollowOffsets();
            this._updateForceFollowDebug(null);
            return this._forceTotalOffset;
        }

        this._forceSelfSource.copy(motionState.selfVelocity);
        this._forceWorldSource.copy(motionState.worldVelocity);

        this._updateForceChannel(this._forceSelfOffset, this._forceSelfSource, this.conf.force_follow.self, delta);
        this._updateForceChannel(this._forceWorldOffset, this._forceWorldSource, this.conf.force_follow.world, delta);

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
        channel: HeroCameraForceFollowChannelConfig,
        delta: number,
    ) {
        const reactionHorizon = Math.max(0, this.conf.cam_follow_t);
        this._tmpForceTarget.copy(source).multiplyScalar(channel.react_k * reactionHorizon);
        this._limitForceOffset(this._tmpForceTarget);

        const followT = this._getCurveFollowT(delta, channel.follow_t, channel.curve);
        current.lerp(this._tmpForceTarget, followT);
        if (current.lengthSq() <= 0.0000001 && this._tmpForceTarget.lengthSq() <= 0.0000001) {
            current.set(0, 0, 0);
        }
        return current;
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

    private _buildForceFollowDebugState(orbitBase: Vector3, priorOrbit: Vector3) {
        if (!this.conf.force_follow.enable && !this.conf.force_follow.debug) {
            return null;
        }

        const selfCamera = this._tmpSelfCamera.copy(orbitBase).add(this._forceSelfOffset).clone();
        const worldCamera = this._tmpWorldCamera.copy(orbitBase).add(this._forceWorldOffset).clone();
        const totalCamera = this._tmpTotalCamera.copy(orbitBase).add(this._forceTotalOffset).clone();

        return {
            orbitBase: orbitBase.clone(),
            priorOrbit: priorOrbit.clone(),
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
        if (!this.conf.enable) return;
        if (options.isGuiTarget(event.target)) return;

        // Во время движения герой удерживает Shift, и часть браузеров
        // перекидывает wheel из deltaY в deltaX. Берём доминирующую ось,
        // чтобы zoom камеры продолжал работать в движении.
        const rawDelta = Math.abs(event.deltaY) >= Math.abs(event.deltaX)
            ? event.deltaY
            : event.deltaX;
        const delta = Math.sign(rawDelta);
        if (delta === 0) return;

        const next = this.conf.radius + delta * this.confConst.radiusStep;
        this.conf.radius = Math.min(this.confConst.radiusMax, Math.max(this.confConst.radiusMin, next));
        this._resetCollisionPriorState();
        this._resetLiftTween();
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
        const baseDesired = state.baseDesired;
        const priorTarget = state.priorTarget;
        const orbitFollow = state.orbitFollow;
        const showFollow = !!this._followFolder?.expanded;
        const showCollision = !!this._collisionFolder?.expanded;
        const showSelf = !!this._forceSelfFolder?.expanded;
        const showWorld = !!this._forceWorldFolder?.expanded;
        const showForceDebug = !!this._forceDebugFolder?.expanded && this.conf.force_follow.debug;
        const showFinal = !this.conf.enable || showFollow || showCollision || showSelf || showWorld || showForceDebug;

        this._clearDebugGroup();

        this._debugGroup.add(this._debugFactory.makeSphere(focus, 0.016, "#3afc78"));
        if (showFinal) {
            this._debugGroup.add(this._debugFactory.makeSphere(cameraPos, 0.02, "#b744ff"));
            this._debugGroup.add(this._debugFactory.makeLine(focus, cameraPos, "#55ff44", 0.01));
        }

        if (showFollow) {
            this._debugGroup.add(this._debugFactory.makeSphere(baseDesired, 0.014, "#ffd047"));
            this._debugGroup.add(this._debugFactory.makeLine(focus, baseDesired, "#ffd047", 0.006));
        }

        if (showCollision && priorTarget.distanceToSquared(baseDesired) > 0.000001) {
            this._debugGroup.add(this._debugFactory.makeSphere(priorTarget, 0.013, "#ff69d4"));
            this._debugGroup.add(this._debugFactory.makeLine(baseDesired, priorTarget, "#ff69d4", 0.0045));
        }

        if ((showFollow || showCollision) && orbitFollow.distanceToSquared(priorTarget) > 0.000001) {
            this._debugGroup.add(this._debugFactory.makeSphere(orbitFollow, 0.012, "#ff9a2f"));
            this._debugGroup.add(this._debugFactory.makeLine(orbitFollow, priorTarget, "#ff9a2f", 0.004));
        }

        if (state.forceFollow) {
            const vectorScale = this.conf.force_follow.vector_scale;
            const forceFollow = state.forceFollow;
            if (showCollision && forceFollow.orbitBase.distanceToSquared(forceFollow.priorOrbit) > 0.000001) {
                this._debugGroup.add(this._debugFactory.makeSphere(forceFollow.priorOrbit, 0.0105, "#ff69d4"));
                this._debugGroup.add(this._debugFactory.makeLine(forceFollow.orbitBase, forceFollow.priorOrbit, "#ff69d4", 0.0035));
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
            if (showForceDebug) {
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
            this._debugGroup.add(this._debugFactory.makeSphere(sample.surfacePoint, sample.blocksRay ? 0.009 : 0.006, color));
            this._debugGroup.add(this._debugFactory.makeLine(sample.rayPoint, sample.surfacePoint, color, sample.blocksRay ? 0.0028 : 0.0018));

            if (sample.blocksRay) {
                this._debugGroup.add(this._debugFactory.makeSphere(sample.requiredCameraPoint, 0.0075, "#ffb347"));
                this._debugGroup.add(this._debugFactory.makeLine(sample.surfacePoint, sample.requiredCameraPoint, "#ffb347", 0.0018));
            }
        });
    }

    private _isDebugVisible(rootVisible = this._rootDebugVisible) {
        if (!rootVisible || !this._cameraFolder?.expanded) {
            return false;
        }
        return (
            !this.conf.enable ||
            !!this._followFolder?.expanded ||
            !!this._collisionFolder?.expanded ||
            !!this._forceSelfFolder?.expanded ||
            !!this._forceWorldFolder?.expanded ||
            (!!this._forceDebugFolder?.expanded && this.conf.force_follow.debug)
        );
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
        const safeRadius = Math.max(this.confConst.radiusMin, radius);
        const cosPitch = Math.cos(pitch);
        const sinPitch = Math.sin(pitch);
        const cosYaw = Math.cos(yaw);
        const sinYaw = Math.sin(yaw);

        return focus.clone().add(
            new Vector3(
                cosYaw * cosPitch * safeRadius,
                sinPitch * safeRadius,
                sinYaw * cosPitch * safeRadius
            )
        );
    }

    private _applyCollisionPrior(mesh: MorphMesh, focus: Vector3, desiredCameraPos: Vector3) {
        if (!this.conf.collision.enable || !this.conf.collision.collision_prior) {
            return desiredCameraPos;
        }

        const desiredPitch = this.conf.param.pitch;
        const desiredLimits = this._getCollisionLimits(mesh, focus, desiredCameraPos, false);
        if (desiredLimits.requiredMinY <= desiredCameraPos.y + 0.00001) {
            return desiredCameraPos;
        }

        let low: number = desiredPitch;
        let high: number = this.confConst.pitchMax;
        let safePos = this._calcOrbitCameraPos(focus, high);
        const highLimits = this._getCollisionLimits(mesh, focus, safePos, false);

        if (highLimits.requiredMinY > safePos.y + 0.00001) {
            safePos.y = Math.max(safePos.y, highLimits.requiredMinY);
            return safePos;
        }

        for (let i = 0; i < 14; i++) {
            const mid = (low + high) * 0.5;
            const midPos = this._calcOrbitCameraPos(focus, mid);
            const midLimits = this._getCollisionLimits(mesh, focus, midPos, false);

            if (midLimits.requiredMinY <= midPos.y + 0.00001) {
                high = mid;
                safePos = midPos;
            } else {
                low = mid;
            }
        }

        return safePos;
    }

    private _applyCollisionPriorToOrbitState(mesh: MorphMesh, focus: Vector3, orbitPos: Vector3) {
        if (!this.conf.collision.enable) {
            return;
        }

        const limits = this._getCollisionLimits(mesh, focus, orbitPos, false);
        if (limits.requiredMinY <= orbitPos.y + 0.00001) {
            return;
        }

        const toCamera = orbitPos.clone().sub(focus);
        const radius = Math.max(this.confConst.radiusMin, toCamera.length());
        if (radius <= 0.000001) return;

        const currentYaw = Math.atan2(toCamera.z, toCamera.x);
        const safeRatio = MathUtils.clamp((limits.requiredMinY - focus.y) / radius, -1, 1);
        const safePitch = Math.asin(safeRatio);

        orbitPos.copy(this._calcOrbitCameraPos(focus, safePitch, currentYaw, radius));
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
        const radius = Math.max(this.confConst.radiusMin, Math.min(this.confConst.radiusMax, toCamera.length()));
        if (radius <= 0.000001) return;

        const horizontal = Math.hypot(toCamera.x, toCamera.z);
        this.conf.radius = radius;
        this.conf.param.yaw = Math.atan2(toCamera.z, toCamera.x);
        this.conf.param.pitch = Math.atan2(toCamera.y, Math.max(0.000001, horizontal));
        this.conf.param.pitch = Math.min(
            this.confConst.pitchMax,
            Math.max(this.confConst.pitchMin, this.conf.param.pitch)
        );

        this._resetCollisionPriorState();
        this.orbitPosPhys = camera.position.clone();
        this.posPhys = camera.position.clone();
        this.pos.copy(camera.position);
        this._resetLiftTween();
    }

    private _getCollisionLimits(
        mesh: MorphMesh,
        focus: Vector3,
        cameraPos: Vector3,
        _captureSamples = true,
    ) {
        const groundMinY = this._getGroundMinY(mesh, cameraPos);
        const baseY = Math.max(cameraPos.y, groundMinY);

        return {
            groundMinY,
            baseY,
            occlusionMinY: null,
            requiredMinY: groundMinY,
        };
    }

    private _getGroundMinY(mesh: MorphMesh, cameraPos: Vector3) {
        const minGroundDistance = Math.max(
            0.001,
            this._readNumber(this.conf.collision.minGroundDistance, 0.18),
        );
        return mesh.sampleHeight(cameraPos) + minGroundDistance;
    }

    private _resetCollisionPriorState() {
        // Runtime collision-prior state was reverted to geometric orbit correction.
    }

    private _updateCollisionDebug({
        cameraPos,
        groundMinY,
        requiredMinY,
        priorOrbit,
        baseDesired,
        collisionLift,
    }: {
        cameraPos: Vector3;
        groundMinY: number | null;
        requiredMinY: number | null;
        priorOrbit: Vector3;
        baseDesired: Vector3;
        collisionLift: number;
    }) {
        const camY = cameraPos.y;
        const safeGroundY = groundMinY != null
            ? groundMinY - Math.max(0.001, this.conf.collision.minGroundDistance)
            : camY;
        this._collisionDebug.cam_y = Number(camY.toFixed(4));
        this._collisionDebug.ground_y = Number(safeGroundY.toFixed(4));
        this._collisionDebug.ground_gap = Number((camY - safeGroundY).toFixed(4));
        this._collisionDebug.required_min_y = Number((requiredMinY ?? camY).toFixed(4));
        this._collisionDebug.prior_lift = Number(Math.max(0, priorOrbit.y - baseDesired.y).toFixed(4));
        this._collisionDebug.collision_lift = Number(Math.max(0, collisionLift).toFixed(4));
    }

    private _updateLiftTween(currentY: number, targetY: number, delta: number) {
        if (targetY <= currentY + 0.00001) {
            this._resetLiftTween();
            return currentY;
        }

        const needRestart =
            !this._liftTween.active ||
            targetY > this._liftTween.toY + 0.00001 ||
            currentY < this._liftTween.fromY - 0.00001;

        if (needRestart) {
            this._liftTween.active = true;
            this._liftTween.fromY = currentY;
            this._liftTween.toY = targetY;
            this._liftTween.elapsed = 0;
        }

        const duration = Math.max(0.001, this._readNumber(this.conf.collision.approachTime, 0.12));
        this._liftTween.elapsed = Math.min(duration, this._liftTween.elapsed + delta);
        const t = easeInOutSine(this._liftTween.elapsed / duration);
        const y = this._liftTween.fromY + (this._liftTween.toY - this._liftTween.fromY) * t;

        if (this._liftTween.elapsed >= duration - 0.000001) {
            this._liftTween.active = false;
        }

        return y;
    }

    private _resetLiftTween() {
        this._liftTween.active = false;
        this._liftTween.elapsed = 0;
    }

    private _saveConfig() {
        options.Set("confCamera", this.conf);
    }

    private _getFollowT(delta: number) {
        return this._getCurveFollowT(delta, this.conf.cam_follow_t, this.conf.cam_follow_curve);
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
