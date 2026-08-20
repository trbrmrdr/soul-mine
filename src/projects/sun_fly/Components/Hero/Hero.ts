import { Box3, Box3Helper, Camera, Euler, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PerspectiveCamera, Quaternion, Sphere, SphereGeometry, Vector3 } from "three";

import { options } from "../../options";
import { FolderApi } from "tweakpane";
import { addConfigDebugToggle, addConfigDescriptionList, addConfigEnableBinding, addConfigResetButton, addLabeledSectionBlade, registerTweakpaneProjectSaveOwner } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { objV3Get } from "../../../../helper/ThreeHelper";
import type { EditableTransformHost } from "../../../../base/debug/EditableTransformHost";

import type { WorldField } from "../WorldField/WorldField";
import { FieldProfile } from "../../Physics/FieldSample";
import type { ClosedSolidFieldSource } from "../../Physics/SurfaceFieldAdapter";
import { BaseHero, createHeroLightDefaults, HERO_INPUT_ACTIONS } from "./BaseHero";
import type { HeroInputMode } from "./BaseHero";
import { HeroCamera } from "./HeroCamera";
import type { HeroCameraRuntimeMode } from "./HeroCamera";
import { HeroCameraBonePicker } from "./HeroCameraBonePicker";
import {
    HeroCameraSocketEditor,
    type HeroCameraTransformEditorMode,
} from "./HeroCameraSocketEditor";
import { HeroModel } from "./HeroModel";
import { HeroMotion } from "./HeroMotion";
import type {
    HeroBoostEventSnapshot,
    HeroEnergyActionInput,
} from "./HeroEnergyActionPort";
import { HeroTerrainApproachDebugRenderer } from "./HeroTerrainApproachDebugRenderer";
import {
    HeroMotionDebugRenderer,
    type HeroMotionDebugArcState,
    type HeroMotionDebugAxesState,
    type HeroMotionDebugGaugeEntry,
    type HeroMotionDebugSectorState,
} from "./HeroMotionDebugRenderer";
import { HeroMotionDebugGizmoAdapter } from "./HeroMotionDebugGizmo";
import {
    createHeroMapActorSnapshot,
    type HeroMapActorSnapshot,
} from "./HeroMapActorSnapshot";

// Нулевая метка знака для шкал со signed-значением (accel: выше — разгон, ниже — сброс).
const HERO_MOTION_DEBUG_CENTER_TICKS: readonly number[] = [0.5];
import type { HeroMotionGuiHandles } from "./HeroMotionGui";
import { HeroMotionHud } from "./HeroMotionHud";
import { HeroAutoMotion, type HeroAutoMotionQuickPatch } from "./HeroAutoMotion";
import { CharacterProfile } from "../Characters/CharacterProfile";
import {
    GrassInteractionState,
    HeroFieldDebugFocusState,
    FieldControllerMode,
    HeroFlightControlMode,
    HeroMotionAnimationState,
    HeroMotionDebugVector,
    HeroMotionHudState,
    MotionMode,
    HeroPoseHeadingMode,
} from "./HeroMotionTypes";
import { normalizeHeroFlightControlMode } from "./HeroMotionConfig";
import {
    applyHeroActorProfileConfig,
    applyMeasuredBoundsToHeroActorProfile,
    createHeroActorProfileDefaults,
    normalizeHeroActorProfileConfig,
    type HeroActorProfileConfig,
} from "./HeroActorProfileConfig";
import {
    HERO_ACTOR_BOUNDS_INFO,
    HERO_ACTOR_CONTACT_INFO,
    HERO_ACTOR_PROFILE_INFO,
    HERO_ACTOR_PROFILE_MONITORS,
} from "./HeroActorProfileGuiMeta";
import { HERO_DEBUG_COLORS } from "./HeroDebugColors";
import {
    HERO_ACTOR_BOUNDS_DEBUG_LEGEND,
    HERO_ACTOR_CONTACT_DEBUG_LEGEND,
    HERO_ACTOR_DEBUG_LEGEND,
    HERO_ROOT_DEBUG_LEGEND,
    createHeroLightDebugLegend,
} from "./HeroDebugGuiMeta";
import {
    registerSunFlyQuickControlTarget,
    SUNFLY_QUICK_CONTROL_TARGETS,
} from "../QuickControls/SunFlyQuickControlNavigation";
import AppInputRouter from "../../../../base/input/AppInputRouter";
import GameHudRoot from "../../../../base/input/GameHudRoot";
import TouchControls from "../../../../base/input/TouchControls";
import type TouchControlsSettings from "../../../../base/input/TouchControlsConfig";
import type { Keyboard } from "../../../../base/Keyboard";
import { getSunFlyCharacterStorageKey } from "../../RuntimeConfig/SunFlyStorageKeys";
import {
    resolveHeroWorldContext,
    type HeroWorldInput,
} from "./HeroWorldContext";

export type {
    MotionMode,
    GrassInteractionState,
    HeroCameraMotionState,
    HeroDebugTravelQueueSnapshot,
} from "./HeroMotion";

export type HeroGuiLayout = {
    spaceFieldFolder?: FolderApi;
    travelModeFolder?: FolderApi;
    onResetTravel?: () => void;
    /** Lab-only projection filter; production without it keeps the full registry. */
    allowedCharacterIds?: readonly string[];
};

export type HeroCameraOwnershipCapability = {
    setViewActive(active: boolean): void;
    setInputActive(active: boolean): void;
    handoffFromDevelopment(camera: Camera, orbitTarget?: Vector3 | null): boolean;
};

export type HeroRepresentationMode = "proxy" | "full_model_static" | "simulated";

const HERO_FLIGHT_CONTROL_MODES: readonly HeroFlightControlMode[] = [
    "CAMERA_LEVEL",
    "CAMERA_3D",
    "FREE_ORBIT",
];

export class Hero extends BaseHero {

    name: string = "Hero"
    reload = false;

    canvas: HTMLElement
    camera: PerspectiveCamera

    helperBox: {
        from: Group,
        to: Mesh;
        interaction: Mesh;
    }

    private readonly _surfaceAlignRoot = new Group();
    private readonly _helperFromMarker: Mesh;
    private readonly _heroCamera: HeroCamera;
    private readonly _heroModel: HeroModel;
    private _cameraBonePicker: HeroCameraBonePicker | null = null;
    private _cameraSocketEditor: HeroCameraSocketEditor | null = null;
    private _cameraSocketPoseLocked = false;
    private _cameraSocketAnimationWasPaused = false;
    private readonly _cameraSocketVisualPosition = new Vector3();
    private readonly _cameraSocketVisualQuaternion = new Quaternion();
    private readonly _cameraSocketVisualScale = new Vector3(1, 1, 1);
    private readonly _cameraSocketVisualParentQuaternion = new Quaternion();
    private readonly _cameraSocketVisualParentScale = new Vector3(1, 1, 1);
    private readonly _heroAutoMotion: HeroAutoMotion;
    private readonly _heroMotion: HeroMotion;
    private _representationMode: HeroRepresentationMode = "simulated";
    private readonly _terrainApproachDebug = new HeroTerrainApproachDebugRenderer();
    private _motionDebugRenderer: HeroMotionDebugRenderer | null = null;
    private _motionDebugGizmo: HeroMotionDebugGizmoAdapter | null = null;
    private readonly _motionDebugVectorFrame: HeroMotionDebugVector[] = [];
    private readonly _motionDebugGaugeFrame: HeroMotionDebugGaugeEntry[] = [];
    private readonly _motionDebugPoseSector: HeroMotionDebugSectorState = {
        key: "pose_speed",
        color: HERO_DEBUG_COLORS.motionPoseGauge,
        fill: 0,
        marker: null,
        ticks: [],
        yaw: 0,
        radius: 0.5,
    };
    private readonly _motionDebugAgilitySector: HeroMotionDebugSectorState = {
        key: "agility",
        color: HERO_DEBUG_COLORS.motionAgility,
        fill: 0,
        marker: null,
        ticks: [],
        yaw: 0,
        radius: 0.62,
    };
    private readonly _motionDebugYawArcTicks: number[] = [0];
    private readonly _motionDebugYawArc: HeroMotionDebugArcState = {
        key: "turn_yaw",
        color: HERO_DEBUG_COLORS.motionTurnArc,
        plane: "yaw",
        yaw: 0,
        radius: 0.74,
        min: -Math.PI * 0.5,
        max: Math.PI * 0.5,
        value: 0,
        target: null,
        ticks: this._motionDebugYawArcTicks,
    };
    private readonly _motionDebugPitchArc: HeroMotionDebugArcState = {
        key: "pose_pitch_arc",
        color: HERO_DEBUG_COLORS.motionPitchArc,
        plane: "pitch",
        yaw: 0,
        radius: 0.55,
        min: -0.8,
        max: 0.8,
        value: 0,
        target: null,
        ticks: [],
    };
    private readonly _motionDebugBankArc: HeroMotionDebugArcState = {
        key: "pose_bank_arc",
        color: HERO_DEBUG_COLORS.motionBankArc,
        plane: "bank",
        yaw: 0,
        radius: 0.45,
        min: -1,
        max: 1,
        value: 0,
        target: null,
        ticks: [],
    };
    private readonly _motionDebugArcFrame: HeroMotionDebugArcState[] = [];
    private readonly _motionDebugAxesFrame: HeroMotionDebugAxesState = {
        yaw: 0,
        pitch: 0,
        bank: 0,
        colorForward: HERO_DEBUG_COLORS.axisZ,
        colorRight: HERO_DEBUG_COLORS.axisX,
        colorUp: HERO_DEBUG_COLORS.axisY,
    };
    private readonly _motionDebugSectorFrame: HeroMotionDebugSectorState[] = [];
    private _heroMotionHud: HeroMotionHud | null = null;
    private _touchControls: TouchControls | null = null;
    private _surfaceContactGuiFolder: FolderApi | null = null;
    private _surfaceContactGuiAncestors: FolderApi[] = [];
    private _actorProfile: HeroActorProfileConfig;
    readonly confHero: HeroMotion["conf"];
    readonly confCamera: HeroCamera["conf"];
    readonly surfaceAvailability: HeroMotion["surfaceAvailability"];
    readonly cameraSurfaceCollisionAvailability: HeroCamera["surfaceCollisionAvailability"];
    readonly posHero: Vector3;
    readonly posCamera: Vector3;
    private _surfaceDebugObj: Group | null = null;
    private _lightFolder: FolderApi | null = null;
    private _legacyContactOffsetBinding: { disabled: boolean } | null = null;
    private _disposeLightQuickControlTarget: (() => void) | null = null;
    private _grassInteractionWorldField: WorldField | null = null;
    private readonly _heroDebug = options.Read("hero_debug_config", {
        root: false,
        light: false,
    }, true);
    private readonly _actorDebugRuntime = {
        height: 0,
        width: 0,
        depth: 0,
        radius: 0,
        sphereRadius: 0,
        resolvedRadius: 0,
        resolvedHeight: 0,
        resolvedPressure: 0,
        resolvedSoftness: 0,
    };
    private readonly _actorBoundsBox = new Box3();
    private readonly _actorBoundsMin = new Vector3();
    private readonly _actorBoundsMax = new Vector3();
    private readonly _cameraFocusPoint = new Vector3();
    readonly cameraOwnershipCapability: HeroCameraOwnershipCapability = {
        setViewActive: (active) => {
            // Runtime-переключение ракурса не персистится в character config
            // (CAMERA_RUNTIME_RULES.ru.md §3): сейв хранит только тюнинг рига.
            this.setCameraRuntimeMode(active ? "game" : "observer", { save: false });
        },
        setInputActive: (active) => {
            this.setInputMode(active ? "interactive" : "disabled");
        },
        handoffFromDevelopment: (camera) => {
            if (!(camera instanceof PerspectiveCamera)) return false;
            this._heroCamera.captureSceneCamera(camera, this._getFocusPoint());
            return true;
        },
    };
    private readonly _tmpActorRight = new Vector3();
    private readonly _tmpActorVelocity = new Vector3();
    private readonly _actorBoundsCenter = new Vector3();
    private readonly _mapActorSnapshot = createHeroMapActorSnapshot();
    private readonly _mapActorEuler = new Euler(0, 0, 0, "YXZ");
    private readonly _actorBoundsSphere = new Sphere();
    private readonly _actorDebugTop = new Vector3();
    private readonly _actorDebugBottom = new Vector3();
    private readonly _actorDebugCocoonCenter = new Vector3();
    private _startWork = Date.now();
    protected _characterProfile: CharacterProfile | null = null;

    static guiFolder: FolderApi | null = null

    init(
        group: Group,
        canvas: HTMLElement,
        camera: PerspectiveCamera,
        inputRouter: AppInputRouter | null = null,
        keyboard: Keyboard | null = null,
        gameHud: GameHudRoot | null = null,
        touchControlsSettings: TouchControlsSettings | null = null,
        inputMode: HeroInputMode = "interactive",
        editableTransformHost: EditableTransformHost | null = null,
    ) {
        this.parent = group;
        this.initInput(canvas, camera, inputRouter, keyboard, inputMode);
        if (gameHud && inputRouter) {
            this._heroMotionHud = new HeroMotionHud(gameHud);
            this._touchControls = new TouchControls({
                hud: gameHud,
                router: inputRouter,
                interactionTarget: canvas,
                settings: touchControlsSettings,
                sourceId: "sunfly-touch",
                displayMode: "AUTO",
                autoViewportMaxWidth: 1100,
                allowMouseSimulation: true,
                joystickDeadzone: 0.12,
                onVisibilityChange: (visible) => {
                    this.setNativeTouchPointerInputEnabled(!visible);
                    this._heroCamera.setTouchPinchEnabled(!visible);
                },
                onCameraStickActiveChange: (active) => {
                    if (active) this._heroCamera.beginOrbitDeltaInput();
                    else this._heroCamera.endOrbitDeltaInput(true);
                },
                actions: [
                    {
                        id: "primary",
                        slot: "PRIMARY",
                        label: "Takeoff (Взлёт)",
                        icon: "↑",
                        pressAction: HERO_INPUT_ACTIONS.primary,
                        holdAction: HERO_INPUT_ACTIONS.ascend,
                    },
                    {
                        id: "dive",
                        slot: "SECONDARY",
                        label: "Dive (Пике)",
                        icon: "↓",
                        holdAction: HERO_INPUT_ACTIONS.dive,
                    },
                    {
                        id: "boost",
                        slot: "TERTIARY",
                        label: "Boost (Ускорение)",
                        icon: "»",
                        pressAction: HERO_INPUT_ACTIONS.boost,
                    },
                ],
            });
            // Hero Lab creates the production HUD before the actor becomes the
            // active input owner. Keep the shared TouchControls mounted, but do
            // not let them emit gameplay actions until CameraCoordinator hands
            // input to this Hero.
            this._touchControls.setInputEnabled(inputMode === "interactive");
        }
        this._cameraSocketEditor?.dispose();
        this._cameraSocketEditor = null;
        this._cameraBonePicker?.dispose();
        this._cameraBonePicker = gameHud
            ? new HeroCameraBonePicker(gameHud, canvas, this._heroModel, {
                getSelectedBone: (target) => {
                    if (target === "ACTOR_START") {
                        return this.confCamera.collision.actor_exclusion.bone_volume.start_bone;
                    }
                    if (target === "ACTOR_END") {
                        return this.confCamera.collision.actor_exclusion.bone_volume.end_bone;
                    }
                    return this.confCamera.socket_bone;
                },
                onSelectBone: (target, id) => {
                    if (target === "ACTOR_START") {
                        this._heroCamera.setActorExclusionBone("start", id);
                    } else if (target === "ACTOR_END") {
                        this._heroCamera.setActorExclusionBone("end", id);
                    } else {
                        this._heroCamera.setSocketBone(id);
                    }
                },
                onStateChange: () => this._heroCamera.syncBonePickerGui(),
            })
            : null;
        this._cameraSocketEditor = editableTransformHost ? new HeroCameraSocketEditor({
            owner: group,
            host: editableTransformHost,
            getMode: () => this._getCameraTransformEditorMode(),
            getSocketOffset: () => this.confCamera.focus_offset,
            resolveSocketFrame: (outOrigin, outQuaternion) => {
                this._heroCamera.resolveSocketFrame(
                    this._getFocusPoint(),
                    this._heroMotion.modelPose.yaw,
                    outOrigin,
                    outQuaternion,
                );
            },
            onSocketOffsetInput: (offset) => this._heroCamera.setSocketOffset(offset, false),
            onSocketOffsetCommit: (offset) => this._heroCamera.setSocketOffset(offset, true),
            getActorCenterOffset: () => this.confCamera.collision.actor_exclusion.center_offset,
            getActorRotationOffset: () => this.confCamera.collision.actor_exclusion.rotation_offset,
            getActorRadius: () => this.confCamera.collision.actor_exclusion.radius,
            resolveActorFrame: (outOrigin, outQuaternion) => {
                this._heroCamera.resolveActorExclusionBaseFrame(
                    this._getFocusPoint(),
                    this._heroMotion.modelPose.yaw,
                    outOrigin,
                    outQuaternion,
                );
            },
            onActorTransformInput: (kind, value) => {
                this._heroCamera.setActorExclusionTransform(kind, value, false);
            },
            onActorTransformCommit: (kind, value) => {
                this._heroCamera.setActorExclusionTransform(kind, value, true);
            },
            onDraggingChange: (dragging) => this._setCameraSocketEditorDragging(dragging),
            onInteractionChange: (interacting) => {
                this._heroCamera.setSocketEditInteracting(interacting);
            },
            onSelectionEnd: (mode) => {
                if (mode === "SOCKET") {
                    this._heroCamera.setSocketEditorActive(false);
                } else {
                    this._heroCamera.setActorExclusionEditorMode("OFF");
                }
            },
        }) : null;
        this._heroCamera.init(inputMode);
        this._initLight();
        return this;
    }

    constructor() {
        super();
        this._applyLightParam(options.Read('hero_light_param', this.light_param, true));
        // Снимаем legacy camera-блок до HeroMotion: motion сразу сохраняет
        // каноническую схему confHero без удалённого motion.camera.
        const legacyMotionCameraConfig = (
            options.Get("confHero", {}) as { motion?: { camera?: unknown } } | null
        )?.motion?.camera;
        this._heroModel = new HeroModel();
        this._heroAutoMotion = new HeroAutoMotion();
        this._heroMotion = new HeroMotion();
        this._actorProfile = normalizeHeroActorProfileConfig(
            options.Read("hero_actor_profile", createHeroActorProfileDefaults(), true),
        );
        this._heroCamera = new HeroCamera(this, {
            makeLine: (from, to, color, radius = 0.01) => this._make_fline(from, to, color, radius),
            makeSphere: (pos, radius, color) => this._make_sphere(pos, radius, color),
        }, {
            resolveRootFrame: (outPosition, outQuaternion) => (
                this._heroModel.resolveCameraRootFrame(
                    outPosition,
                    outQuaternion,
                )
            ),
            resolveBoneFrame: (id, outPosition, outQuaternion) => (
                this._heroModel.resolveCameraBoneFrame(
                    id,
                    outPosition,
                    outQuaternion,
                )
            ),
        }, {
            center: this._actorProfile.bounds.center,
            radiusXZ: this._actorProfile.bounds.radius,
            radiusY: this._actorProfile.bounds.height * 0.5,
        });
        // Legacy jump-signal мигрирует из старых confHero-сейвов напрямую:
        // нормализованный motion-конфиг блока camera больше не содержит.
        this._heroCamera.adoptLegacyJumpSignalConfig(legacyMotionCameraConfig);
        this.confHero = this._heroMotion.conf;
        this.confCamera = this._heroCamera.conf;
        this.surfaceAvailability = this._heroMotion.surfaceAvailability;
        this.cameraSurfaceCollisionAvailability = this._heroCamera.surfaceCollisionAvailability;
        this.posCamera = this._heroCamera.pos;
        this._helperFromMarker = new Mesh(
            new SphereGeometry(0.015),
            new MeshStandardMaterial({
                color: HERO_DEBUG_COLORS.rootAnchor,
                transparent: true
            })
        );
        const fromAnchor = new Group();
        fromAnchor.add(this._helperFromMarker);

        this.helperBox = {
            from: fromAnchor,
            to: new Mesh(
                new SphereGeometry(0.05),
                new MeshStandardMaterial({
                    color: HERO_DEBUG_COLORS.surfaceAnchor,
                    transparent: true
                })
            ),
            interaction: new Mesh(
                new SphereGeometry(0.03),
                new MeshStandardMaterial({
                    color: HERO_DEBUG_COLORS.interaction,
                    transparent: true
                })
            )
        };
        this.posHero = this.helperBox.from.position;
        this._motionDebugGizmo = new HeroMotionDebugGizmoAdapter({
            motion: this._heroMotion,
            origin: this.posHero,
            config: this.confHero,
        });

        this.helperBox.from.name = "helperBox_from";
        this.helperBox.from.position.copy(this.confHero.spawn.position);
        //@ts-ignore
        this.helperBox.from.avail = true;

        this.helperBox.to.name = "helperBox_to";
        this.helperBox.to.position.copy(this.confHero.spawn.position);
        //@ts-ignore
        this.helperBox.to.avail = true;

        this.helperBox.interaction.name = "helperBox_interaction";
        //@ts-ignore
        this.helperBox.interaction.avail = true;

        this.add(
            this.helperBox.from,
            this.helperBox.to,
            this.helperBox.interaction,
            this._terrainApproachDebug,
        );

        this._surfaceAlignRoot.name = "hero_surface_align_root";
        this._surfaceAlignRoot.add(this._heroModel.root);
        this.helperBox.from.add(this._surfaceAlignRoot);

        this._heroCamera.refresh({
            save: false,
            focus: this._getFocusPoint(),
            debugVisible: true,
            snapRuntime: true,
        });
        this._syncDebugVisibility();
    }

    loadModel(object: any) {
        this._heroModel.load(object);
        this._cameraBonePicker?.refreshBones();
        this._heroCamera.syncBonePickerGui();
        this._autoMeasureActorBoundsFromModel();
        // Загрузка визуальной модели не является телепортом героя. Камера уже
        // следует за логическим posHero и не должна повторно снапаться, когда
        // поздний GLTF или его текстуры становятся доступны.
    }

    setCharacterProfile(profile: CharacterProfile) {
        this._characterProfile = profile;
    }

    getCharacterAssetName() {
        return this._characterProfile?.assetName ?? "bird";
    }

    applyProjectSaveCharacter(id: string) {
        options.activateCommittedCharacterConfig(id);
        this.loadCharacterConfigFromOptions();
    }

    saveCharacterConfig() {
        this._heroModel.save();
        this._heroAutoMotion.refresh(true);
        this._heroMotion.refresh(true);
        this._saveActorProfile();
        this._heroCamera.refresh({
            save: true,
            focus: this._getFocusPoint(),
            debugVisible: true,
            resetCollision: false,
        });
        options.Set("hero_debug_config", this._heroDebug);
        options.Set('hero_light_param', this.light_param);
    }

    loadCharacterConfigFromOptions() {
        // Character switch меняет storage namespace. Сохраняем legacy camera
        // до канонизации confHero, затем переносим её поверх confCamera героя.
        const legacyMotionCameraConfig = (
            options.Get("confHero", {}) as { motion?: { camera?: unknown } } | null
        )?.motion?.camera;
        this._applyLightParam(options.Read('hero_light_param', this.light_param, true));
        this._heroModel.loadConfigFromOptions();
        this._heroAutoMotion.loadConfigFromOptions();
        this._heroMotion.loadConfigFromOptions();
        applyHeroActorProfileConfig(
            this._actorProfile,
            options.Read("hero_actor_profile", createHeroActorProfileDefaults(), true),
        );
        this._syncActorDebugRuntime();
        this._syncLegacyContactOffsetAvailability();
        this._heroCamera.loadConfigFromOptions({
            focus: this._getFocusPoint(),
            debugVisible: true,
        });
        this._heroCamera.adoptLegacyJumpSignalConfig(legacyMotionCameraConfig);
        this.helperBox.from.position.copy(this.confHero.spawn.position);
        this.helperBox.to.position.copy(this.confHero.spawn.position);
        // Сокет прыгнул в spawn — контракт обязан сообщить камере teleported.
        this._heroMotion.markTeleported();
        this._initLight();
        this._heroCamera.refresh({
            save: false,
            focus: this._getFocusPoint(),
            debugVisible: true,
            snapRuntime: true,
        });
        options.gui?.refresh();
    }

    dispose() {
        this._heroMotion.setEnergyActionPort(null);
        this._surfaceContactGuiFolder = null;
        this._surfaceContactGuiAncestors = [];
        this._clearSurfaceDebug();
        this._touchControls?.dispose();
        this._touchControls = null;
        this._heroMotionHud?.dispose();
        this._heroMotionHud = null;
        this._cameraSocketEditor?.dispose();
        this._cameraSocketEditor = null;
        this._cameraBonePicker?.dispose();
        this._cameraBonePicker = null;
        this._heroAutoMotion.disposeQuickControlTargets();
        this._heroMotion.disposeQuickControlTargets();
        this._disposeLightQuickControlTarget?.();
        this._disposeLightQuickControlTarget = null;
        this._heroCamera.dispose();
        this._motionDebugRenderer?.dispose();
        this._motionDebugRenderer = null;
        this._terrainApproachDebug.dispose();
        this._heroModel.dispose();
        super.dispose();
    }

    getSurfaceContactGuiHandle() {
        return this._surfaceContactGuiFolder
            ? { folder: this._surfaceContactGuiFolder, ancestors: [...this._surfaceContactGuiAncestors] }
            : null;
    }

    private _getFocusPoint() {
        // Procedural model pose is visual-only. Feeding Forward/Pitch offsets
        // back into this anchor makes the camera chase its own animation.
        return this._cameraFocusPoint.copy(this.posHero);
    }

    private _setCameraSocketEditorDragging(dragging: boolean) {
        if (dragging) {
            if (this._cameraSocketPoseLocked) return;
            this._captureCameraSocketVisualPose();
            this._cameraSocketAnimationWasPaused = this._heroModel.isAnimationPaused();
            this._cameraSocketPoseLocked = true;
            this._heroModel.setAnimationPaused(true);
            this._heroCamera.setSocketEditDragging(true);
        } else {
            this._heroCamera.setSocketEditDragging(false);
            if (!this._cameraSocketPoseLocked) return;
            this._cameraSocketPoseLocked = false;
            this._heroModel.setAnimationPaused(this._cameraSocketAnimationWasPaused);
            this._surfaceAlignRoot.position.set(0, 0, 0);
            this._surfaceAlignRoot.scale.set(1, 1, 1);
        }
        this._heroCamera.syncBonePickerGui();
    }

    private _captureCameraSocketVisualPose() {
        this._surfaceAlignRoot.updateWorldMatrix(true, true);
        this._surfaceAlignRoot.getWorldPosition(this._cameraSocketVisualPosition);
        this._surfaceAlignRoot.getWorldQuaternion(this._cameraSocketVisualQuaternion);
        this._surfaceAlignRoot.getWorldScale(this._cameraSocketVisualScale);
    }

    private _holdCameraSocketVisualPose() {
        const parent = this._surfaceAlignRoot.parent;
        if (!parent) return;
        parent.updateWorldMatrix(true, false);
        this._surfaceAlignRoot.position.copy(this._cameraSocketVisualPosition);
        parent.worldToLocal(this._surfaceAlignRoot.position);
        parent.getWorldQuaternion(this._cameraSocketVisualParentQuaternion);
        this._surfaceAlignRoot.quaternion
            .copy(this._cameraSocketVisualParentQuaternion)
            .invert()
            .multiply(this._cameraSocketVisualQuaternion)
            .normalize();
        parent.getWorldScale(this._cameraSocketVisualParentScale);
        this._surfaceAlignRoot.scale.set(
            this._cameraSocketVisualScale.x / Math.max(0.0000001, this._cameraSocketVisualParentScale.x),
            this._cameraSocketVisualScale.y / Math.max(0.0000001, this._cameraSocketVisualParentScale.y),
            this._cameraSocketVisualScale.z / Math.max(0.0000001, this._cameraSocketVisualParentScale.z),
        );
        this._surfaceAlignRoot.updateMatrixWorld(true);
    }

    private _clearSurfaceDebug() {
        this._motionDebugRenderer?.hide();
        if (!this._surfaceDebugObj) return;
        this._disposeObjectTree(this._surfaceDebugObj);
        this._surfaceDebugObj = null;
    }

    private _isDebugExpanded() {
        return this._heroDebug.root === true;
    }

    private _isInteractionDebugExpanded() {
        return this._heroMotion.isInteractionDebugExpanded(this._isDebugExpanded());
    }

    private _isMotionDebugExpanded() {
        return this._heroMotion.isMotionDebugExpanded(this._isDebugExpanded());
    }

    private _isAutoMotionDebugVisible() {
        return this._heroAutoMotion.isDebugVisible();
    }

    private _isActorDebugVisible() {
        return this._actorProfile.debug.enabled === true;
    }

    private _isLightDebugExpanded() {
        return this._heroDebug.light === true;
    }

    private _getLightDebugColor(index: number) {
        const palette = (this.lightColors[this.light_param.col] ?? this.lightColors[0]) as readonly string[];
        return palette[index] ?? HERO_DEBUG_COLORS.motionTotal;
    }

    private _syncHeroCameraRemoteControl() {
        this._heroCamera.setRemoteControlEnabled(!this.confCamera.enable && this.hasShift, this._cPoint, this.prevDown);
    }

    private _syncDebugVisibility() {
        const show = this._isDebugExpanded();
        const showMotion = this._isMotionDebugExpanded();
        const showInteraction = this._isInteractionDebugExpanded();
        const showActor = this._isActorDebugVisible();
        const showSurface = showMotion || showInteraction || showActor;
        const circleScale = Math.max(0.05, Number(options.base?.debugDraw?.circle_s) || 1);

        this.helperBox.from.visible = true;
        this._helperFromMarker.scale.setScalar(circleScale);
        this._helperFromMarker.visible = show;
        //@ts-ignore
        this._helperFromMarker.material.opacity = show ? 1 : 0;
        this.helperBox.to.visible = showSurface;
        this.helperBox.to.scale.setScalar(circleScale);
        //@ts-ignore
        this.helperBox.to.material.opacity = showSurface ? 1 : 0;
        this.helperBox.interaction.visible = showInteraction;
        this.helperBox.interaction.scale.setScalar(circleScale);
        //@ts-ignore
        this.helperBox.interaction.material.opacity = showInteraction ? 0.95 : 0;

        this._heroCamera.setDebugVisible(true);
        this._heroModel.setDebugVisible(true);

        if (!showSurface) {
            this._clearSurfaceDebug();
        }
    }

    protected getLightAnchor(): Object3D | null {
        return this.helperBox?.from ?? null;
    }

    protected isLightHelperVisible(): boolean {
        return this._isLightDebugExpanded();
    }

    initGUI(layout: HeroGuiLayout = {}) {
        const spaceFieldFolder = layout.spaceFieldFolder ?? options.gui.addFolder({
            title: "Space Field",
            expanded: false,
        });
        const worldModeFolder = layout.travelModeFolder ?? options.gui.addFolder({
            title: "Travel Mode",
            expanded: false,
        });
        Hero.guiFolder = options.gui.addFolder({
            title: "Hero",
            expanded: false
        }).on("fold", () => {
            this._initLight();
            this._syncDebugVisibility();
        });
        registerTweakpaneProjectSaveOwner(Hero.guiFolder, {
            storageKeys: () => {
                const characterId = options.getCharacterConfigId("bird");
                const keys = [
                    "confHero",
                    "confCamera",
                    "hero_confModel",
                    "hero_actor_profile",
                    "hero_light_param",
                    "character_animation_config",
                ];
                if (characterId === "bird") keys.push("bird_performance_details_config");
                return [
                    options.characterConfigStorageKey,
                    ...keys.map((key) => getSunFlyCharacterStorageKey(characterId, key)),
                ];
            },
        });
        const resolveHeroMotionStorageKey = () => getSunFlyCharacterStorageKey(
            options.getCharacterConfigId("bird"),
            "confHero",
        );
        registerTweakpaneProjectSaveOwner(spaceFieldFolder, {
            storageKeys: resolveHeroMotionStorageKey,
        });
        registerTweakpaneProjectSaveOwner(worldModeFolder, {
            storageKeys: resolveHeroMotionStorageKey,
        });

        const cameraGuiContext = {
            getSceneCamera: () => this.camera,
            getFocusPoint: () => this._getFocusPoint(),
            bonePicker: this._cameraBonePicker,
        };

        addConfigDescriptionList({
            folder: Hero.guiFolder,
            expanded: false,
            items: [
                {
                    name: "debug colors",
                    desc: "Root helper показывает базовые helper-объекты героя; motion/interaction/auto-motion имеют свои отдельные цветовые описания в своих группах.",
                    legend: HERO_ROOT_DEBUG_LEGEND,
                },
            ],
        });
        addConfigDebugToggle({
            folder: Hero.guiFolder,
            model: this._heroDebug,
            key: "root",
            title: "D",
            tooltip: "Hero root debug",
            legend: HERO_ROOT_DEBUG_LEGEND,
            onChange: () => {
                options.Set("hero_debug_config", this._heroDebug);
                this._syncDebugVisibility();
            },
        });
        addConfigResetButton({
            folder: Hero.guiFolder,
            target: this._heroDebug,
            getDefaults: () => ({ root: false }),
            tooltip: "Reset Hero root debug",
            onReset: () => {
                options.Set("hero_debug_config", this._heroDebug);
                this._syncDebugVisibility();
            },
        });

        addLabeledSectionBlade({
            folder: Hero.guiFolder,
            title: "Управление",
            accent: "#38bdf8",
        });
        const characterFolder = this.initCharacterGUI(
            Hero.guiFolder,
            layout.allowedCharacterIds,
        ) ?? Hero.guiFolder;
        this._heroModel.initGUI(characterFolder, {
            onMountChange: this._changeModelMount,
        });
        const actorGui = this._initActorProfileGUI(characterFolder);
        this._surfaceContactGuiFolder = actorGui.surfaceContactFolder;
        this._surfaceContactGuiAncestors = [Hero.guiFolder, actorGui.folder];
        this.initCharacterDetailsGUI(characterFolder);
        // Порядок групп Hero: Character → Camera (съёмка) → Camera control → Abilities.
        this._heroCamera.initGUI(Hero.guiFolder, cameraGuiContext);
        const cameraControlFolder = Hero.guiFolder.addFolder({
            title: "Camera control",
            expanded: false,
        });
        const characterMotionFolder = Hero.guiFolder.addFolder({
            title: "Abilities",
            expanded: false,
        });
        const motionGui = this._heroMotion.initGUI(
            Hero.guiFolder,
            worldModeFolder,
            spaceFieldFolder,
            characterMotionFolder,
            actorGui.surfaceContactFolder,
            cameraControlFolder,
        );
        this._legacyContactOffsetBinding = motionGui.interactionOffsetBinding;
        this._syncLegacyContactOffsetAvailability();
        this.initCharacterMotionGUI(motionGui);
        if (layout.onResetTravel) {
            motionGui.legacyTravelFolder.addButton({
                title: "Reset position (Сбросить позицию)",
            }).on("click", layout.onResetTravel);
        }
        this._heroCamera.initRootGUI(worldModeFolder, cameraGuiContext);
        this._heroAutoMotion.initGUI(Hero.guiFolder);

        addLabeledSectionBlade({
            folder: Hero.guiFolder,
            title: "Эффекты",
            accent: "#76dfff",
        });
        this._lightFolder = Hero.guiFolder.addFolder({
            title: "Local Light · Legacy",
            expanded: false
        });
        const onLightChange = () => {
            options.Set('hero_light_param', this.light_param);
            this._initLight();
        };
        const lightEnabledBinding = this._lightFolder.addInput(this.light_param, 'enable').on('change', onLightChange);
		addConfigEnableBinding({
			folder: this._lightFolder,
			model: this.light_param as unknown as Record<string, any>,
			key: "enable",
			onChange: onLightChange,
			tooltip: "Включает legacy-источник света, привязанный к Hero",
			sourceBinding: lightEnabledBinding,
		});
        this._disposeLightQuickControlTarget?.();
        this._disposeLightQuickControlTarget = registerSunFlyQuickControlTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.heroLocalLight,
            {
                root: options.gui as unknown as FolderApi,
                ancestors: [Hero.guiFolder, this._lightFolder],
                target: lightEnabledBinding,
            },
        );
        this._lightFolder.addInput(this.light_param, 'plane', { min: 0, step: 0.01 }).on('change', onLightChange);
        this._lightFolder.addInput(this.light_param, 'colI', { min: 0, step: 0.01 }).on('change', onLightChange);
        this._lightFolder.addInput(this.light_param, 'colD', { min: 0, step: 1 }).on('change', onLightChange);
        addConfigDescriptionList({
            folder: this._lightFolder,
            expanded: false,
            items: [
                {
                    name: "enable",
                    desc: "Legacy-точечные источники вокруг героя. По умолчанию выключены, потому что основной свет должен жить в мире/сцене.",
                    legend: createHeroLightDebugLegend((index) => this._getLightDebugColor(index)),
                },
                { name: "plane", label: "Плоскость источников", desc: "XYZ-размер локальной раскладки точечных источников вокруг героя.", showInInfo: false },
                { name: "colI", label: "Интенсивность", desc: "Интенсивность каждого legacy PointLight.", showInInfo: false },
                { name: "colD", label: "Дальность", desc: "Максимальная дальность каждого legacy PointLight.", showInInfo: false },
            ],
        });
        addConfigDebugToggle({
            folder: this._lightFolder,
            model: this._heroDebug,
            key: "light",
            title: "D",
            tooltip: "Light helpers debug",
            legend: createHeroLightDebugLegend((index) => this._getLightDebugColor(index)),
            onChange: () => {
                options.Set("hero_debug_config", this._heroDebug);
                this._initLight();
                this._syncDebugVisibility();
            },
        });
        addConfigResetButton({
            folder: this._lightFolder,
            target: this.light_param as unknown as Record<string, any>,
            getDefaults: () => createHeroLightDefaults() as unknown as Record<string, any>,
            tooltip: "Reset Local Light legacy",
            onReset: onLightChange,
        });

        this._syncDebugVisibility();
        return motionGui;
    }

    protected initCharacterGUI(
        _rootFolder: FolderApi,
        _allowedCharacterIds?: readonly string[],
    ): FolderApi | null {
        return null;
    }

    protected initCharacterDetailsGUI(_rootFolder: FolderApi) {}

    protected initCharacterMotionGUI(_gui: HeroMotionGuiHandles) {}

    private _changeModelMount = () => {
        this._heroModel.refresh(true);
    }

    private _applyLightParam(input: unknown) {
        const defaults = createHeroLightDefaults();
        const source = input && typeof input === "object"
            ? input as Partial<typeof defaults>
            : defaults;
        this.light_param.enable = source.enable === true;
        this.light_param.plane.copy(objV3Get(source.plane ?? defaults.plane));
        this.light_param.col = Number.isFinite(Number(source.col)) ? Number(source.col) : defaults.col;
        this.light_param.colI = Number.isFinite(Number(source.colI)) ? Number(source.colI) : defaults.colI;
        this.light_param.colD = Number.isFinite(Number(source.colD)) ? Number(source.colD) : defaults.colD;
    }

    private _saveActorProfile() {
        applyHeroActorProfileConfig(this._actorProfile, this._actorProfile);
        options.Set("hero_actor_profile", this._actorProfile);
        this._syncActorDebugRuntime();
        this._syncLegacyContactOffsetAvailability();
    }

    private _syncLegacyContactOffsetAvailability() {
        if (!this._legacyContactOffsetBinding) return;
        this._legacyContactOffsetBinding.disabled = this._actorProfile.interaction.auto === true;
    }

    private _syncActorDebugRuntime() {
        const bounds = this._actorProfile.bounds;
        this._actorDebugRuntime.height = bounds.height;
        this._actorDebugRuntime.width = bounds.width;
        this._actorDebugRuntime.depth = bounds.depth;
        this._actorDebugRuntime.radius = bounds.radius;
        this._actorDebugRuntime.sphereRadius = bounds.sphereRadius;
        this._actorDebugRuntime.resolvedRadius = this._getActorResolvedRadius();
        this._actorDebugRuntime.resolvedHeight = this._getActorResolvedHeight();
        this._actorDebugRuntime.resolvedPressure = this._getActorResolvedPressure();
        this._actorDebugRuntime.resolvedSoftness = this._getActorResolvedSoftness();
    }

    private _initActorProfileGUI(rootFolder: FolderApi) {
        this._syncActorDebugRuntime();
        const folder = rootFolder.addFolder({
            title: "Bounds & Contact",
            expanded: false,
        });
        const onChange = () => {
            this._saveActorProfile();
            this._syncDebugVisibility();
        };

        addConfigDebugToggle({
            folder,
            model: this._actorProfile.debug as unknown as Record<string, any>,
            key: "enabled",
            title: "D",
            tooltip: "Bounds & Contact world debug",
            legend: HERO_ACTOR_DEBUG_LEGEND,
            onChange,
        });
        addConfigResetButton({
            folder,
            target: this._actorProfile as unknown as Record<string, any>,
            getDefaults: () => createHeroActorProfileDefaults() as unknown as Record<string, any>,
            tooltip: "Reset Bounds & Contact",
            onReset: onChange,
        });

        const boundsFolder = folder.addFolder({ title: "Bounds", expanded: false });
        boundsFolder.addButton({ title: "measure model" }).on("click", () => {
            const measured = this._heroModel.measureMountedBounds();
            if (!measured) {
                console.warn("[HeroActorProfile] model bounds are not available yet");
                return;
            }
            applyMeasuredBoundsToHeroActorProfile(this._actorProfile, measured);
            this._saveActorProfile();
            options.gui?.refresh();
        });

        addConfigDebugToggle({
            folder: boundsFolder,
            model: this._actorProfile.debug as unknown as Record<string, any>,
            key: "bounds",
            title: "D",
            tooltip: "Character bounds world debug",
            legend: HERO_ACTOR_BOUNDS_DEBUG_LEGEND,
            onChange: (enabled) => {
                if (enabled) this._actorProfile.debug.enabled = true;
                if (!enabled && !this._actorProfile.debug.interaction) this._actorProfile.debug.enabled = false;
                onChange();
            },
        });
        boundsFolder.addInput(this._actorProfile.bounds, "height", { label: "height", min: 0.001, max: 100, step: 0.001 }).on("change", onChange);
        boundsFolder.addInput(this._actorProfile.bounds, "width", { label: "width", min: 0.001, max: 100, step: 0.001 }).on("change", onChange);
        boundsFolder.addInput(this._actorProfile.bounds, "depth", { label: "depth", min: 0.001, max: 100, step: 0.001 }).on("change", onChange);
        boundsFolder.addInput(this._actorProfile.bounds, "radius", { label: "radius", min: 0.001, max: 100, step: 0.001 }).on("change", onChange);
        boundsFolder.addInput(this._actorProfile.bounds, "sphereRadius", { label: "sphere_r", min: 0.001, max: 100, step: 0.001 }).on("change", onChange);
        boundsFolder.addInput(this._actorProfile.bounds, "center", { label: "center", step: 0.001 }).on("change", onChange);
        addConfigResetButton({
            folder: boundsFolder,
            target: this._actorProfile.bounds as unknown as Record<string, any>,
            getDefaults: () => createHeroActorProfileDefaults().bounds as unknown as Record<string, any>,
            tooltip: "Reset Bounds",
            onReset: onChange,
        });
        addConfigDescriptionList({
            folder: boundsFolder,
            expanded: false,
            items: HERO_ACTOR_BOUNDS_INFO,
        });

        const interactionFolder = folder.addFolder({ title: "Surface contact", expanded: true });
        interactionFolder.addInput(this._actorProfile.interaction, "auto", { label: "auto" }).on("change", onChange);
        addConfigDebugToggle({
            folder: interactionFolder,
            model: this._actorProfile.debug as unknown as Record<string, any>,
            key: "interaction",
            title: "D",
            tooltip: "Surface contact world debug",
            legend: HERO_ACTOR_CONTACT_DEBUG_LEGEND,
            onChange: (enabled) => {
                if (enabled) this._actorProfile.debug.enabled = true;
                if (!enabled && !this._actorProfile.debug.bounds) this._actorProfile.debug.enabled = false;
                onChange();
            },
        });
        interactionFolder.addInput(this._actorProfile.interaction, "contactOffset", { label: "offset", step: 0.001 }).on("change", onChange);
        interactionFolder.addInput(this._actorProfile.interaction, "radiusScale", { label: "radius_k", min: 0.01, max: 10, step: 0.001 }).on("change", onChange);
        interactionFolder.addInput(this._actorProfile.interaction, "heightScale", { label: "height_k", min: 0.01, max: 10, step: 0.001 }).on("change", onChange);
        interactionFolder.addInput(this._actorProfile.interaction, "pressureScale", { label: "pressure_k", min: 0, max: 10, step: 0.001 }).on("change", onChange);
        interactionFolder.addInput(this._actorProfile.interaction, "softnessScale", { label: "softness_k", min: 0, max: 10, step: 0.001 }).on("change", onChange);
        addConfigResetButton({
            folder: interactionFolder,
            target: this._actorProfile.interaction as unknown as Record<string, any>,
            getDefaults: () => createHeroActorProfileDefaults().interaction as unknown as Record<string, any>,
            tooltip: "Reset Surface contact",
            onReset: onChange,
        });
        addConfigDescriptionList({
            folder: interactionFolder,
            expanded: false,
            items: HERO_ACTOR_CONTACT_INFO,
        });

        addConfigDescriptionList({
            folder,
            expanded: false,
            items: HERO_ACTOR_PROFILE_INFO,
            model: this._actorDebugRuntime,
            monitors: HERO_ACTOR_PROFILE_MONITORS,
        });
        return {
            folder,
            surfaceContactFolder: interactionFolder,
        };
    }

    private _updateSurfaceDebug(delta: number, intersection: Vector3, normal: Vector3, camera: Camera) {
        const showInteraction = this._isInteractionDebugExpanded();
        const showMotion = this._isMotionDebugExpanded();
        const showAutoMotion = this._isAutoMotionDebugVisible();
        const showActor = this._isActorDebugVisible();
        if (!showInteraction && !showMotion && !showAutoMotion && !showActor) {
            this._clearSurfaceDebug();
            return;
        }

        this._clearSurfaceDebug();
        this._surfaceDebugObj = new Group();

        const heroPos = this.posHero.clone();
        const heroTop = heroPos.clone().add(new Vector3(0, 0.18, 0));
        const lineRadius = (radius: number, min = 0.0012) => Math.max(min, radius);

        if (showMotion && this.surfaceAvailability.available) {
            const showCapabilityDebug = this.confHero.debug.motion_capability !== false;
            const showStartDebug = this.confHero.debug.motion_start !== false;
            const alignH = Math.max(0, Number(this.confHero.surface?.align_h) || 0);
            const liftH = Math.max(0, Number(this.confHero.landing?.height_range?.min) || 0);
            const alignTop = intersection.clone().add(new Vector3(0, alignH, 0));
            const liftTop = intersection.clone().add(new Vector3(0, liftH, 0));

            if (showCapabilityDebug || showStartDebug) {
                this.helperBox.to.position.copy(intersection);
                //@ts-ignore
                this.helperBox.to.material.opacity = 0.45;
                this._surfaceDebugObj.add(this._forceVisible(this._make_sphere(intersection, 0.018, HERO_DEBUG_COLORS.surfaceTarget)));
            }

            if (showCapabilityDebug) {
                this._surfaceDebugObj.add(this._forceVisible(this._make_fline(intersection, alignTop, HERO_DEBUG_COLORS.alignHeight, lineRadius(0.0022))));
                this._surfaceDebugObj.add(this._forceVisible(this._make_sphere(alignTop, 0.009, HERO_DEBUG_COLORS.alignHeight)));
                this._surfaceDebugObj.add(this._forceVisible(this._make_fline(intersection, heroTop, HERO_DEBUG_COLORS.heroHeight, lineRadius(0.0028))));
                this._surfaceDebugObj.add(this._forceVisible(this._make_sphere(heroTop, 0.012, HERO_DEBUG_COLORS.heroHeight)));

                const surfaceNormal = normal.clone().multiplyScalar(0.4);
                this._surfaceDebugObj.add(this._forceVisible(
                    this._make_line(intersection, intersection.clone().add(surfaceNormal), HERO_DEBUG_COLORS.surfaceNormal)
                ));
            }

            if (showStartDebug) {
                this._surfaceDebugObj.add(this._forceVisible(this._make_fline(intersection, liftTop, HERO_DEBUG_COLORS.startHeight, lineRadius(0.0028))));
                this._surfaceDebugObj.add(this._forceVisible(this._make_sphere(liftTop, 0.011, HERO_DEBUG_COLORS.startHeight)));
            }

            }

        this._syncMotionDebugRenderer(heroTop, camera, showMotion, showAutoMotion);

        if (showInteraction) {
            const interactionPoint = this.getGrassInteractionPoint();
            this.helperBox.interaction.position.copy(interactionPoint);
            this._surfaceDebugObj.add(this._forceVisible(this._make_fline(heroPos, interactionPoint, HERO_DEBUG_COLORS.interaction, lineRadius(0.007))));
            this._surfaceDebugObj.add(this._forceVisible(this._make_sphere(interactionPoint, 0.028, HERO_DEBUG_COLORS.interaction)));
        }

        if (showActor) {
            this._drawActorDebug(lineRadius);
        }

        this.add(this._surfaceDebugObj);
    }

    // Пул-рендерер motion-debug: стрелки сил с заполнением фазы, стек шкал и сектор скорости позы.
    private _syncMotionDebugRenderer(origin: Vector3, camera: Camera, showMotion: boolean, showAutoMotion: boolean) {
        const showLegacyMotion = showMotion && this._motionDebugGizmo?.isHostAttached() !== true;
        if (!showLegacyMotion && !showAutoMotion) {
            this._motionDebugRenderer?.hide();
            return;
        }
        if (!this._motionDebugRenderer) {
            this._motionDebugRenderer = new HeroMotionDebugRenderer();
            this.add(this._motionDebugRenderer);
        }

        const vectors = this._motionDebugVectorFrame;
        vectors.length = 0;
        if (showLegacyMotion) {
            this._heroMotion.getMotionDebugVectors().forEach((item) => vectors.push(item));
        }
        if (showAutoMotion) {
            this._heroAutoMotion.getDebugVectors(camera).forEach((item) => vectors.push(item));
        }

        const debugConf = this.confHero.debug;
        const gaugeState = this._heroMotion.getMotionDebugGaugeState();
        const gauges = this._motionDebugGaugeFrame;
        gauges.length = 0;
        if (showLegacyMotion && debugConf.motion_gauges !== false) {
            if (debugConf.motion_start !== false) {
                gauges.push({ key: "start", color: HERO_DEBUG_COLORS.motionStart, fill: gaugeState.start_k, active: gaugeState.start_k > 0.001 });
            }
            if (debugConf.motion_jump !== false) {
                gauges.push({ key: "jump", color: HERO_DEBUG_COLORS.motionJump, fill: gaugeState.jump_k, active: gaugeState.jump_k > 0.001 });
                gauges.push({ key: "air_lift", color: HERO_DEBUG_COLORS.motionJumpCamera, fill: gaugeState.air_lift_k, active: gaugeState.air_lift_k > 0.001 });
            }
            if (debugConf.motion_dive !== false) {
                gauges.push({ key: "dive", color: HERO_DEBUG_COLORS.motionDive, fill: gaugeState.dive_k, active: gaugeState.dive_active });
            }
            if (debugConf.motion_glide !== false) {
                gauges.push({ key: "glide", color: HERO_DEBUG_COLORS.motionGlide, fill: gaugeState.glide_w, active: gaugeState.glide_w > 0.001 });
            }
            if (debugConf.motion_boost !== false) {
                gauges.push({ key: "boost", color: HERO_DEBUG_COLORS.motionBoost, fill: gaugeState.boost_fill, active: gaugeState.boost_active });
            }
            if (debugConf.motion_landing !== false) {
                gauges.push({
                    key: "landing",
                    color: HERO_DEBUG_COLORS.motionLanding,
                    fill: gaugeState.land_fill,
                    marker: gaugeState.land_marker,
                    ticks: gaugeState.land_ticks,
                    active: gaugeState.land_assist_active,
                });
            }
            if (debugConf.motion_cruise !== false) {
                // Шкалы плавности: скорость смены курса, продольное ускорение, возраст режима.
                gauges.push({ key: "turn_rate", color: HERO_DEBUG_COLORS.motionTurnRate, fill: gaugeState.turn_rate_k, active: gaugeState.turn_rate_k > 0.02 });
                gauges.push({
                    key: "accel",
                    color: HERO_DEBUG_COLORS.motionAccel,
                    fill: gaugeState.accel_k,
                    marker: gaugeState.accel_marker,
                    ticks: HERO_MOTION_DEBUG_CENTER_TICKS,
                    active: gaugeState.accel_k > 0.02,
                });
                gauges.push({ key: "state_age", color: HERO_DEBUG_COLORS.motionStateAge, fill: gaugeState.state_age_t, active: true });
            }
        }

        const sectors = this._motionDebugSectorFrame;
        sectors.length = 0;
        if (showLegacyMotion && debugConf.motion_pose !== false) {
            const sector = this._motionDebugPoseSector;
            sector.fill = gaugeState.pose_speed_k;
            sector.marker = gaugeState.pose_speed_marker;
            sector.ticks = gaugeState.pose_ticks;
            sector.yaw = gaugeState.pose_yaw;
            sectors.push(sector);
        }
        if (showLegacyMotion && debugConf.motion_cruise !== false) {
            const sector = this._motionDebugAgilitySector;
            sector.fill = gaugeState.agility_k;
            sector.marker = gaugeState.agility_marker;
            sector.ticks = gaugeState.agility_ticks;
            sector.yaw = gaugeState.pose_yaw;
            sectors.push(sector);
        }

        const arcs = this._motionDebugArcFrame;
        arcs.length = 0;
        if (showLegacyMotion && debugConf.motion_cruise !== false && gaugeState.turn_valid) {
            // Дуга доворота: игла — desired-направление, тик — направление камеры (окно ±90°).
            const arc = this._motionDebugYawArc;
            arc.yaw = gaugeState.pose_yaw;
            arc.value = gaugeState.turn_error_rad;
            const e = camera.matrixWorld.elements;
            let cameraRelYaw = Math.atan2(-e[8], -e[10]) - gaugeState.pose_yaw;
            while (cameraRelYaw > Math.PI) cameraRelYaw -= Math.PI * 2;
            while (cameraRelYaw < -Math.PI) cameraRelYaw += Math.PI * 2;
            this._motionDebugYawArcTicks[0] = Math.max(-Math.PI * 0.5, Math.min(Math.PI * 0.5, cameraRelYaw));
            arcs.push(arc);
        }

        let axes: HeroMotionDebugAxesState | null = null;
        if (showLegacyMotion && debugConf.motion_pose !== false) {
            axes = this._motionDebugAxesFrame;
            axes.yaw = gaugeState.pose_yaw;
            axes.pitch = gaugeState.pose_pitch;
            axes.bank = gaugeState.pose_bank;

            // Дуга тангажа: вертикальная плоскость по курсу, вверх — положительные углы.
            const vertical = this.confHero.animation.vertical_pose;
            const pitchArc = this._motionDebugPitchArc;
            pitchArc.yaw = gaugeState.pose_yaw;
            pitchArc.min = -Math.max(0.05, Number(vertical.x_down) || 0);
            pitchArc.max = Math.max(0.05, -(Number(vertical.x_up) || 0));
            pitchArc.value = -gaugeState.pose_pitch;
            pitchArc.target = -gaugeState.pose_pitch_target;
            arcs.push(pitchArc);

            // Дуга крена: фронтальная плоскость, лимит z_turn_roll.
            const bankArc = this._motionDebugBankArc;
            const bankLimit = Math.max(0.2, Number(this.confHero.animation.z_turn_roll) || 0);
            bankArc.yaw = gaugeState.pose_yaw;
            bankArc.min = -bankLimit;
            bankArc.max = bankLimit;
            bankArc.value = gaugeState.pose_bank;
            arcs.push(bankArc);
        }

        const lineScale = Math.max(0.05, Number(options.base?.debugDraw?.line_w) || 1);
        const debugVectorScale = Number(options.base?.debugDraw?.vec_scale);
        this._motionDebugRenderer.update({
            origin,
            vectors,
            vectorProgress: showLegacyMotion ? this._heroMotion.getMotionDebugVectorProgress() : null,
            gauges: gauges.length > 0 ? gauges : null,
            sectors: sectors.length > 0 ? sectors : null,
            arcs: arcs.length > 0 ? arcs : null,
            axes,
            camera,
            lineScale,
            vectorScale: (Number.isFinite(debugVectorScale) ? Math.max(0, debugVectorScale) : 1) * 0.35,
        });
    }

    getGrassInteractionState(worldField?: WorldField | null): GrassInteractionState {
        if (worldField) this._grassInteractionWorldField = worldField;
        const state = this._heroMotion.getGrassInteractionState(this.posHero);
        return this._applyActorInteractionState(state, worldField ?? this._grassInteractionWorldField);
    }

    private _getActorResolvedRadius() {
        return Math.max(0.001, this._actorProfile.bounds.radius * this._actorProfile.interaction.radiusScale);
    }

    private _getActorResolvedHeight() {
        return Math.max(0.001, this._actorProfile.bounds.height * this._actorProfile.interaction.heightScale);
    }

    private _getActorResolvedPressure() {
        const mass = Math.max(0.01, Number(this.confHero.body?.mass) || 1);
        const massK = Math.max(0.5, Math.min(1.75, Math.sqrt(mass / 4.0)));
        return Math.max(0, this._actorProfile.interaction.pressureScale * massK);
    }

    private _getActorResolvedSoftness() {
        return Math.max(0.0001, this._getActorResolvedRadius() * this._actorProfile.interaction.softnessScale);
    }

    // Авто-вывод размера актёра из смонтированной модели. Единый источник истины о
    // размере персонажа для травы/частиц/прочих consumer — hero_actor_profile.bounds.
    // Если профиль не несёт запечённые (measured) bounds, берём их из фактической
    // геометрии после mount.scale, чтобы взаимодействие масштабировалось под реальный
    // размер модели, а не под code-дефолт 0.16. Запечённые в пресете bounds
    // (measured=true, экспорт HeroLab) имеют приоритет и не перетираются. Результат не
    // пишется в storage: это вывод из модели, а не пользовательская правка; явное
    // сохранение в профиль выполняет HeroLab.
    private _autoMeasureActorBoundsFromModel() {
        if (this._actorProfile.bounds.measured === true) return;
        const measured = this._heroModel.measureMountedBounds();
        if (!measured) return;
        applyMeasuredBoundsToHeroActorProfile(this._actorProfile, measured);
        this._syncActorDebugRuntime();
    }

    private _applyActorInteractionState(state: GrassInteractionState, worldField: WorldField | null) {
        this._syncActorDebugRuntime();

        const offset = this._actorProfile.interaction.contactOffset;
        if (this._actorProfile.interaction.auto === true) {
            this._tmpActorRight.copy(state.up).cross(state.forward);
            if (this._tmpActorRight.lengthSq() <= 0.0000001) {
                this._tmpActorRight.set(1, 0, 0);
            } else {
                this._tmpActorRight.normalize();
            }
            state.position.copy(this.posHero)
                .addScaledVector(this._tmpActorRight, offset.x)
                .addScaledVector(state.up, offset.y)
                .addScaledVector(state.forward, offset.z);
        }

        if (worldField) {
            state.heightAboveSurface = Math.max(
                0,
                state.position.y - worldField.sampleHeightWorld(state.position),
            );
        }

        state.bottomHeightAboveSurface = state.heightAboveSurface;
        state.radius = this._actorDebugRuntime.resolvedRadius;
        state.height = this._actorDebugRuntime.resolvedHeight;
        state.pressure = this._actorDebugRuntime.resolvedPressure;
        state.softness = this._actorDebugRuntime.resolvedSoftness;
        state.mass = Math.max(0.01, Number(this.confHero.body?.mass) || 1);
        this._heroMotion.getTotalVelocity(this._tmpActorVelocity);
        state.velocity?.copy(this._tmpActorVelocity);
        state.speed = this._tmpActorVelocity.length();
        state.placementActive = this._heroMotion.placementConstraintActive;
        state.boundsHeight = this._actorProfile.bounds.height;
        state.boundsWidth = this._actorProfile.bounds.width;
        state.boundsDepth = this._actorProfile.bounds.depth;
        state.boundsRadius = this._actorProfile.bounds.radius;
        state.sphereRadius = this._actorProfile.bounds.sphereRadius;
        return state;
    }

    private _makeActorWireSphere(
        center: Vector3,
        radius: number,
        color: string,
        opacity = 0.32,
        yScale = 1,
    ) {
        const mesh = new Mesh(
            new SphereGeometry(1, 18, 10),
            new MeshBasicMaterial({
                color,
                transparent: true,
                opacity,
                wireframe: true,
                depthWrite: false,
            }),
        );
        mesh.position.copy(center);
        mesh.scale.set(
            Math.max(0.001, radius),
            Math.max(0.001, radius * yScale),
            Math.max(0.001, radius),
        );
        return mesh;
    }

    private _drawActorDebug(lineRadius: (radius: number, min?: number) => number) {
        if (!this._surfaceDebugObj) return;

        const state = this.getGrassInteractionState();
        const bounds = this._actorProfile.bounds;
        const showBounds = this._actorProfile.debug.bounds !== false;
        const showInteraction = this._actorProfile.debug.interaction !== false;

        if (showBounds) {
            const hasWorldBounds = this._heroModel.getMountedWorldBounds(this._actorBoundsBox, this._actorBoundsSphere);
            if (!hasWorldBounds) {
                this._actorBoundsCenter.copy(this.posHero).add(bounds.center);
                this._actorBoundsMin.set(
                    this._actorBoundsCenter.x - bounds.width * 0.5,
                    this._actorBoundsCenter.y - bounds.height * 0.5,
                    this._actorBoundsCenter.z - bounds.depth * 0.5,
                );
                this._actorBoundsMax.set(
                    this._actorBoundsCenter.x + bounds.width * 0.5,
                    this._actorBoundsCenter.y + bounds.height * 0.5,
                    this._actorBoundsCenter.z + bounds.depth * 0.5,
                );
                this._actorBoundsBox.set(this._actorBoundsMin, this._actorBoundsMax);
                this._actorBoundsBox.getBoundingSphere(this._actorBoundsSphere);
            }
            const box = new Box3Helper(this._actorBoundsBox, HERO_DEBUG_COLORS.actorBounds);
            this._surfaceDebugObj.add(this._forceVisible(box));
            this._surfaceDebugObj.add(this._forceVisible(
                this._makeActorWireSphere(this._actorBoundsSphere.center, this._actorBoundsSphere.radius, HERO_DEBUG_COLORS.actorBounds, 0.18),
            ));
        }

        if (!showInteraction) return;

        const radius = Math.max(0.001, state.radius ?? this._getActorResolvedRadius());
        const height = Math.max(0.001, state.height ?? this._getActorResolvedHeight());
        const pressure = Math.max(0, Math.min(1, (state.pressure ?? this._getActorResolvedPressure()) / 2.5));
        const color = pressure > 0.66
            ? HERO_DEBUG_COLORS.actorPressureHigh
            : pressure > 0.33
                ? HERO_DEBUG_COLORS.actorPressureMid
                : HERO_DEBUG_COLORS.actorPressureLow;
        this._actorDebugBottom.copy(state.position);
        this._actorDebugTop.copy(state.position).addScaledVector(state.up, height);
        this._actorDebugCocoonCenter.copy(state.position).addScaledVector(state.up, height * 0.5);

        this._surfaceDebugObj.add(this._forceVisible(this._make_fline(this._actorDebugBottom, this._actorDebugTop, color, lineRadius(0.0032))));
        this._surfaceDebugObj.add(this._forceVisible(this._make_sphere(this._actorDebugBottom, 0.016, HERO_DEBUG_COLORS.actorPressureMid)));
        this._surfaceDebugObj.add(this._forceVisible(this._make_sphere(this._actorDebugTop, 0.012, color)));
        this._surfaceDebugObj.add(this._forceVisible(
            this._makeActorWireSphere(this._actorDebugBottom, radius, HERO_DEBUG_COLORS.actorPressureMid, 0.28),
        ));
        this._surfaceDebugObj.add(this._forceVisible(
            this._makeActorWireSphere(this._actorDebugCocoonCenter, radius, color, 0.22, height / Math.max(radius * 2, 0.001)),
        ));
    }

    // Радиус визуального взаимодействия с облачным слоем: реальный габарит модели героя.
    // Только чтение, физику не трогает; 0 = модель ещё не загружена (слой возьмёт fallback).
    getCloudInteractionRadius(): number {
        return this._actorProfile.bounds.measured
            ? this._actorProfile.bounds.sphereRadius
            : this._heroModel.getBoundingRadius();
    }

    getSkyMotionVelocity(out = new Vector3()) {
        return this._heroMotion.getTotalVelocity(out);
    }

    getSelfMotionVelocity(out = new Vector3()) {
        return this._heroMotion.getSelfVelocity(out);
    }

    setEnergyActionPort(input: HeroEnergyActionInput) {
        this._heroMotion.setEnergyActionPort(input);
    }

    getBoostEventSnapshot(): HeroBoostEventSnapshot {
        return this._heroMotion.getBoostEventSnapshot();
    }

    getSkyMotionLimits(out = { cruiseSpeed: 0, boostSpeed: 0 }) {
        const cruiseSpeed = Math.max(0, Number(this.confHero.motion?.cruise?.max_speed) || 0);
        const boostMultiplier = Math.max(1, Number(this.confHero.boost?.speed_mul) || 1);
        out.cruiseSpeed = cruiseSpeed;
        out.boostSpeed = cruiseSpeed * boostMultiplier;
        return out;
    }

    getWorldMotionMode(): MotionMode {
        return this._heroMotion.getWorldMotionMode();
    }

    setWorldMotionMode(mode: MotionMode, save = true) {
        this._heroMotion.setWorldMotionMode(mode, save);
    }

    setDebugTravelFrame(delta: Vector3, pointerActive: boolean) {
        this._heroMotion.setDebugTravelFrame(delta, pointerActive);
    }

    cancelDebugTravelPending() {
        this._heroMotion.cancelDebugTravelPending();
    }

    flushDebugTravelPending(out: Vector3) {
        return this._heroMotion.flushDebugTravelPending(out);
    }

    getDebugTravelSnapshot() {
        return this._heroMotion.getDebugTravelSnapshot();
    }

    /**
     * Direct app-owned placement in the current local/render frame. Position is
     * updated synchronously for TransformControls and then pinned by HeroMotion
     * through every Live/Paused solver tick.
     */
    applyWorldPlacementTarget(
        target: Readonly<Vector3>,
        editorDelta: number,
        sampleVelocity: boolean,
    ) {
        this.posHero.set(target.x, target.y, target.z);
        this.helperBox.to.position.copy(this.posHero);
        this._heroMotion.setWorldPlacementTarget(
            this.posHero,
            editorDelta,
            sampleVelocity,
        );
    }

    finishWorldPlacement() {
        this._heroMotion.finishWorldPlacement();
    }

    get worldPlacementActive() {
        return this._heroMotion.placementConstraintActive;
    }

    getWorldPlacementDragVelocity(out = new Vector3()) {
        return this._heroMotion.getPlacementDragVelocity(out);
    }

    resetToSpawn() {
        this.posHero.copy(this.confHero.spawn.position);
        this.helperBox.to.position.copy(this.posHero);
        this._heroMotion.resetAfterTeleport();
    }

    /**
     * Atomically applies an app-owned local/render teleport before resetting
     * motion. Canonical/rebase state remains the navigation owner's concern.
     */
    teleportRenderPosition(position: Readonly<Vector3>): void {
        this.posHero.set(position.x, position.y, position.z);
        this.helperBox.to.position.copy(this.posHero);
        this._heroMotion.resetAfterTeleport();
    }

    /**
     * App-level teleport hook. The canonical navigation owner positions Hero
     * atomically, then resets motion without changing `posHero` here.
     */
    resetMotionAfterTeleport() {
        this._heroMotion.resetAfterTeleport();
    }

    /** Opt-in host guard; обычный SunFly runtime его не вызывает. */
    applyExternalGroundPlane(surfaceY = 0) {
        return this._heroMotion.applyExternalGroundPlane(this.posHero, surfaceY);
    }

    getDebugMapMinimumWorldSize() {
        return Math.max(
            0.25,
            this._getActorResolvedRadius() * 4,
            this._getActorResolvedHeight() * 2,
        );
    }

    getFlightVisualState() {
        return this._heroMotion.getAnimationState();
    }

    getSpiritSurfaceMeshes(out: Mesh[] = []) {
        return this._heroModel.getSpiritSurfaceMeshes(out);
    }

    /** Visual root for host-side look/material adapters (Hero Lab). */
    getVisualRoot() {
        return this._heroModel.getVisualRoot();
    }

    protected getMotionAnimationRuntime() {
        return this._heroMotion.getAnimationRuntime();
    }

    protected refreshHeroMotionConfig(save = true) {
        this._heroMotion.refresh(save);
    }

    getGrassInteractionPoint() {
        return this.getGrassInteractionState().position;
    }

    getFieldProfile(): FieldProfile {
        return this._heroMotion.getFieldProfile();
    }

    getFieldDebugFocusState(): HeroFieldDebugFocusState | null {
        return this._heroMotion.getFieldDebugFocusState();
    }

    /**
     * Меняет только визуальное представление Hero.
     *
     * Integration layer отдельно владеет загрузкой ассета, simulation tick и
     * input ownership. Поэтому этот API не вызывает loadModel/prepareFrame,
     * не останавливает физику и не меняет Hero.visible. В `proxy` логический
     * actor и HeroMapActorSnapshot остаются активными; два full-model режима
     * отличаются только lifecycle-решением вызывающего слоя.
     */
    setRepresentationMode(mode: HeroRepresentationMode) {
        if (this._representationMode === mode) return;
        this._representationMode = mode;
        this._heroModel.setRepresentationVisible(mode !== "proxy");
    }

    getRepresentationMode(): HeroRepresentationMode {
        return this._representationMode;
    }

    /** Provider регистрируется только централизованным integration owner. */
    getMotionDebugGizmoProvider() {
        return this._motionDebugGizmo?.provider ?? null;
    }

    /** Не меняет config: только исключает двойной sparse-render при подключённом host. */
    setMotionDebugGizmoHostAttached(attached: boolean) {
        this._motionDebugGizmo?.setHostAttached(attached);
        if (attached) this._motionDebugRenderer?.hide();
    }

    /**
     * Стабильный дешёвый actor snapshot для World Map. Карта читает его, но
     * никогда не пишет transform или input обратно в Hero.
     */
    getMapActorSnapshot(): Readonly<HeroMapActorSnapshot> {
        const snapshot = this._mapActorSnapshot;
        const bounds = this._actorProfile.bounds;
        const pose = this._heroMotion.modelPose;
        snapshot.active = this.visible;
        snapshot.position.copy(this.posHero);
        this._mapActorEuler.set(pose.pitch, pose.yaw, pose.bank, "YXZ");
        snapshot.orientation.setFromEuler(this._mapActorEuler);
        snapshot.boundsCenter.copy(this.posHero).add(bounds.center);
        snapshot.boundsExtents.set(bounds.width * 0.5, bounds.height * 0.5, bounds.depth * 0.5);
        snapshot.boundsRadius = bounds.sphereRadius;
        this._heroMotion.getTotalVelocity(snapshot.velocity);
        this._heroMotion.getSelfVelocity(snapshot.selfVelocity);
        this._heroMotion.fillMapActorDirections(
            snapshot.heading,
            snapshot.controlDirection,
            snapshot.cameraDirection,
        );
        snapshot.grounded = this._heroMotion.getCameraMotionState().grounded;
        return snapshot;
    }

    getCameraDebugPreviewCamera() {
        return this._heroCamera.getDebugPreviewCamera();
    }

    applyRuntimeCameraConfig() {
        this._heroCamera.applyRuntimeConfig({
            resetCollision: false,
        });
    }

    applyRuntimeMotionConfig() {
        this._heroMotion.applyRuntimeConfig();
    }

    applyRuntimeAutoMotionConfig() {
        this._heroAutoMotion.applyRuntimeConfig();
    }

    syncRuntimeCameraOrbitConfig() {
        this._heroCamera.syncRuntimeOrbitConfig();
    }

    getCameraRuntimeMode(): HeroCameraRuntimeMode {
        return this._heroCamera.getRuntimeMode();
    }

    isCameraSocketEditorInteracting() {
        return this._cameraSocketEditor?.interacting === true;
    }

    isCameraSocketEditorVisible() {
        return this._getCameraTransformEditorMode() !== "OFF";
    }

    private _getCameraTransformEditorMode(): HeroCameraTransformEditorMode {
        const actor = this.confCamera.collision.actor_exclusion;
        const actorMode = this._heroCamera.actorExclusionEditor.mode;
        if (actor.enable && actor.debug && actorMode !== "OFF") {
            if (actorMode === "ROTATE") return "ACTOR_ROTATE";
            if (actorMode === "SCALE") return "ACTOR_SCALE";
            return "ACTOR_MOVE";
        }
        return this.confCamera.debug.socket === true
            && this._heroCamera.socketEditor.active
            ? "SOCKET"
            : "OFF";
    }

    holdCameraSocketEditorCamera(camera: Camera) {
        return this._cameraSocketEditor?.holdCamera(camera) === true;
    }

    getCameraDevelopmentObserverAnchor(out: Vector3) {
        // Development Observer follows the logical actor, not the animated
        // camera socket. Bone pose and socket offset belong only to HeroCamera;
        // otherwise the external observer inherits every wing/head motion.
        return out.copy(this.posHero);
    }

    setCameraRuntimeMode(mode: HeroCameraRuntimeMode, { save = true }: { save?: boolean } = {}) {
        this._heroCamera.setRuntimeMode(mode, this._getFocusPoint(), { save });
    }

    override setInputMode(mode: HeroInputMode) {
        super.setInputMode(mode);
        this._heroCamera.setInputMode(mode);
        this._touchControls?.setInputEnabled(mode === "interactive");
    }

    setCameraDebugPreviewEnabled(enabled: boolean) {
        this._heroCamera.setDebugPreviewEnabled(enabled);
    }

    setCameraWorldDebugEnabled(enabled: boolean) {
        this._heroCamera.setWorldDebugEnabled(enabled);
    }

    setClosedSolidFieldSource(source: ClosedSolidFieldSource | null) {
        this._heroMotion.setClosedSolidFieldSource(source);
    }

    prepareFrame(worldInput: HeroWorldInput, _camera: Camera, delta: number) {
        const world = resolveHeroWorldContext(worldInput);
        if (this._cameraSocketPoseLocked) this._heroModel.setAnimationPaused(true);
        this._heroModel.update(delta);
        this._touchControls?.update(delta);
        this.light_group?.rotation.set(0, ((Date.now() - this._startWork) * 0.0005), 0);
        this._syncDebugVisibility();
        this._syncHeroCameraRemoteControl();

        const manualInputDir = this.getFrameInputDir();
        const manualHasShift = this.getFrameHasShift();
        const autoMotionFrame = this._heroAutoMotion.update({
            delta,
            manualInputDir,
            manualHasShift,
            heroMotionConfig: this.confHero,
            heightAboveSurface: this._heroMotion.getAnimationRuntime().height,
        });
        if (autoMotionFrame.takeoffPressed) {
            this._emitAutoTakeoffPulse();
        }

        const inputDir = autoMotionFrame.active ? autoMotionFrame.inputDir : manualInputDir;
        const hasShift = autoMotionFrame.active ? autoMotionFrame.hasShift : manualHasShift;
        const manualInputActive = manualInputDir.lengthSq() > 0.0000001;
        const manualInputApplied = !autoMotionFrame.active || this._heroAutoMotion.conf.mix_manual === true;
        const inputSource = autoMotionFrame.active
            ? manualInputApplied && manualInputActive ? "MIXED" : "AUTO"
            : manualInputActive ? "MANUAL" : "NONE";
        this._heroMotion.prepareFrame({
            heroPos: this.posHero,
            world,
            controlFrame: this._getFlightControlFrame(),
            delta,
            inputDir,
            manualDiveHeld: manualInputApplied && manualInputDir.y < -0.001,
            inputSource,
            hasShift,
            inputPulse: this.getInputPulseState(),
        });
    }

    private _emitAutoTakeoffPulse() {
        this._inputPulseState.takeoffPressId += 1;
        this._inputPulseState.takeoffPressTime = Date.now();
        this._inputPulseState.takeoffPressWithShift = true;
    }

    finishFrame(worldInput: HeroWorldInput, camera: Camera, delta: number) {
        const world = resolveHeroWorldContext(worldInput);
        const frame = this._heroMotion.finishFrame({
            heroPos: this.posHero,
            world,
            delta,
        });
        this._terrainApproachDebug.update(
            this._heroMotion.getTerrainApproachDebugState(),
            this.confHero.debug,
        );

        const modelPose = this._heroMotion.modelPose;
        if (this._cameraSocketPoseLocked) {
            this._holdCameraSocketVisualPose();
        } else {
            this._surfaceAlignRoot.quaternion.copy(this._heroMotion.surfaceAlignQuaternion);
            this._heroModel.setMotionYaw(modelPose.yaw);
            this._heroModel.setMotionBank(modelPose.bank);
            this._heroModel.setMotionPitch(modelPose.pitch);
        }
        const focus = this._getFocusPoint();
        const cameraMotionState = this._heroMotion.getCameraMotionState();
        this._heroCamera.setSocketEditInteracting(
            this._cameraSocketEditor?.interacting === true,
        );
        this._heroCamera.update(
            world,
            camera,
            delta,
            focus,
            cameraMotionState,
            true,
        );
        this._cameraBonePicker?.update(camera);
        if (
            this._cameraSocketEditor
            && (
                this._cameraSocketEditor.visible
                || this._getCameraTransformEditorMode() !== "OFF"
            )
        ) {
            this._cameraSocketEditor.update(camera);
        }

        const cameraPhys = this._heroCamera.posPhys;
        if (cameraPhys) {
            world.syncCameraPosition(cameraPhys, this.position);
        }

        this._updateSurfaceDebug(delta, frame.intersection, frame.normal, camera);
        this._updateHeroMotionHud();
        this.updateCharacterAnimation(this._heroMotion.getAnimationState(), delta);
    }

    protected updateCharacterAnimation(_state: HeroMotionAnimationState, _delta: number) { }

    protected override onKeyShortcut(event: KeyboardEvent) {
        if (event.code !== "KeyQ") return false;
        this.cycleFlightControlMode();
        return true;
    }

    getFlightControlMode() {
        return this._heroMotion.getFlightControlMode();
    }

    getWorldPhysicsEnabled() {
        return this._heroMotion.getWorldPhysicsEnabled();
    }

    setWorldPhysicsEnabled(enabled: boolean, save = true) {
        this._heroMotion.setWorldPhysicsEnabled(enabled, save);
        options.gui?.refresh?.();
    }

    getFieldControllerMode() {
        return this._heroMotion.getFieldControllerMode();
    }

    setFieldControllerMode(mode: FieldControllerMode, save = true) {
        this._heroMotion.setFieldControllerMode(mode, save);
        options.gui?.refresh?.();
    }

    getAutoMotionConfig() {
        return this._heroAutoMotion.conf;
    }

    applyAutoMotionQuickPatch(patch: HeroAutoMotionQuickPatch) {
        this._heroAutoMotion.applyQuickPatch(patch);
        (options.gui as any)?.refresh?.();
    }

    isLocalLegacyLightEnabled() {
        return this.light_param.enable === true;
    }

    setLocalLegacyLightEnabled(enabled: boolean) {
        this.light_param.enable = enabled;
        options.Set('hero_light_param', this.light_param);
        this._initLight();
        (this._lightFolder as any)?.refresh?.();
    }

    setFlightControlMode(mode: HeroFlightControlMode, save = true) {
        const next = normalizeHeroFlightControlMode(mode);
        const control = this.confHero.motion.control;
        if (control.mode === next) return;
        control.mode = next;
        this.refreshHeroMotionConfig(save);
        options.gui?.refresh?.();
    }

    subscribeFlightControlMode(listener: (mode: HeroFlightControlMode) => void) {
        return this._heroMotion.subscribeFlightControlMode(listener);
    }

    getPoseHeadingMode() {
        return this._heroMotion.getPoseHeadingMode();
    }

    setPoseHeadingMode(mode: HeroPoseHeadingMode, save = true) {
        this._heroMotion.setPoseHeadingMode(mode, save);
        options.gui?.refresh?.();
    }

    subscribePoseHeadingMode(listener: (mode: HeroPoseHeadingMode) => void) {
        return this._heroMotion.subscribePoseHeadingMode(listener);
    }

    subscribePhysicsSettings(listener: () => void) {
        return this._heroMotion.subscribePhysicsSettings(listener);
    }

    setCameraFlightControlEnabled(enabled: boolean, save = true) {
        this.setFlightControlMode(enabled ? "CAMERA_3D" : "CAMERA_LEVEL", save);
    }

    toggleCameraFlightControl() {
        this.cycleFlightControlMode();
    }

    cycleFlightControlMode() {
        const currentIndex = HERO_FLIGHT_CONTROL_MODES.indexOf(this.getFlightControlMode());
        const nextIndex = (Math.max(0, currentIndex) + 1) % HERO_FLIGHT_CONTROL_MODES.length;
        this.setFlightControlMode(HERO_FLIGHT_CONTROL_MODES[nextIndex]);
    }

    private _updateHeroMotionHud() {
        const state = this._heroMotion.getHudState();
        this._heroMotionHud?.update(state);
        this._updateTouchControls(state);
    }

    private _updateTouchControls(state: HeroMotionHudState) {
        const touch = this._touchControls;
        if (!touch) return;

        const primary = state.actions.primary;
        const primaryPresentation = {
            takeoff: {
                label: "Takeoff (Взлёт)",
                hint: "Tap: Takeoff (Нажать: взлёт) · Hold: Ascend (Удерживать: подъём)",
            },
            jump: {
                label: "Jump (Прыжок)",
                hint: "Tap: Jump (Нажать: прыжок) · Hold: Ascend (Удерживать: подъём)",
            },
            double_jump: {
                label: "Double Jump (Двойной прыжок)",
                hint: "Tap: Double Jump (Нажать: двойной прыжок) · Hold: Ascend (Удерживать: подъём)",
            },
            ascend: {
                label: "Ascend (Подъём)",
                hint: "Hold: Ascend (Удерживать: подъём)",
            },
        }[primary.kind];

        touch.setActionStates({
            primary: {
                visible: true,
                enabled: primary.supported && primary.available,
                active: primary.active,
                progress: primary.progress,
                ...primaryPresentation,
            },
            dive: {
                visible: true,
                enabled: state.actions.dive.supported && state.actions.dive.available,
                active: state.actions.dive.active,
                progress: state.actions.dive.progress,
                label: "Dive (Пике)",
                hint: "Hold: Dive / Descend (Удерживать: пике / снижение)",
            },
            boost: {
                visible: true,
                enabled: state.actions.boost.supported && state.actions.boost.available,
                active: state.actions.boost.active,
                progress: state.actions.boost.progress,
                label: "Boost (Ускорение)",
                hint: state.actions.boost.active
                    ? "Boost active (Ускорение активно)"
                    : state.actions.boost.available
                        ? "Boost ready (Ускорение готово)"
                        : `Boost readiness ${Math.round(state.actions.boost.progress * 100)}% (Готовность ускорения)`,
            },
        });
    }

    protected onDown() {
        if (this._cameraSocketEditor?.interacting) return;
        this._syncHeroCameraRemoteControl();
        this._heroCamera.onDown(this._cPoint);
    }

    protected onUp() {
        if (this._cameraSocketEditor?.interacting) return;
        this._syncHeroCameraRemoteControl();
        this._heroCamera.onUp();
    }

    protected onMove() {
        if (this._cameraSocketEditor?.interacting) return;
        this._syncHeroCameraRemoteControl();
        this._heroCamera.onMove(this._cPoint);
    }

    applyCameraLookDelta(yawDelta: number, pitchDelta: number) {
        this._heroCamera.applyOrbitDelta(yawDelta, pitchDelta);
    }

    protected override onFrameLookInput(yawDelta: number, pitchDelta: number, _zoomDelta: number) {
        if (this._cameraSocketEditor?.interacting) return;
        if (Math.abs(yawDelta) <= 0.0000001 && Math.abs(pitchDelta) <= 0.0000001) return;
        this.applyCameraLookDelta(yawDelta, pitchDelta);
    }

    protected override onFrameCompositionPanInput(xDelta: number, yDelta: number) {
        if (this._cameraSocketEditor?.interacting) return;
        if (Math.abs(xDelta) <= 0.0000001 && Math.abs(yDelta) <= 0.0000001) return;
        if (this.confCamera.enable) this._heroCamera.applyCompositionPanDelta(xDelta, yDelta);
    }

    private _getFlightControlFrame() {
        if (this.getFlightControlMode() === "FREE_ORBIT") {
            return this._heroMotion.getLocomotionControlFrame();
        }
        return this._heroCamera.getControlFrame();
    }

    setAction(name = "", fade?: number, reset?: boolean, loop?: boolean) {
        this._heroModel.setAction(name, fade, reset, loop);
    }

    setActionTimeScale(scale: number) {
        this._heroModel.setActionTimeScale(scale);
    }

    getActionState() {
        return this._heroModel.getActionState();
    }

    getActionDuration(name: string) {
        return this._heroModel.getActionDuration(name);
    }

    protected onTurnLeft() { }

    protected onTurnRight() { }
}
