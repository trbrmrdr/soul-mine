import * as THREE from "three";
import { TransformControls } from "three/examples/jsm/controls/TransformControls";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils";
import { FolderApi } from "tweakpane";

import { BaseApp } from "../../../../base/BaseApp";
import {
    CameraCoordinator,
    type ActorCameraCapability,
} from "../../../../base/camera/CameraCoordinator";
import { createCameraCoordinatorActorInputControl } from "../../../../base/camera/CameraActorInputControl";
import { DebugGizmoHost } from "../../../../base/debug/DebugGizmoHost";
import GameHudRoot from "../../../../base/input/GameHudRoot";
import options from "../../options";
import AssetLoader_sf from "../../AssetLoader_sf";
import { addConfigDebugToggle, addConfigDescriptionList, addConfigEnableBinding, addConfigResetButton, placeTweakpaneFoldersInOrder, registerTweakpaneProjectSaveOwner, syncConfigDebugToggles } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { createHeroByCharacter } from "../../Components/Characters/CharacterRegistry";
import { shouldLoopCharacterAnimationClip } from "../../Components/Characters/CharacterProfile";
import { Hero } from "../../Components/Hero/Hero";
import { HeroModel } from "../../Components/Hero/HeroModel";
import { DebugMapDock } from "../../Components/DebugMap/DebugMapDock";
import { SunFlyFeatureRegistry, type SunFlyQuickCameraMode } from "../../Components/QuickControls/SunFlyFeatureRegistry";
import { SunFlyQuickControls } from "../../Components/QuickControls/SunFlyQuickControls";
import { getSunFlyCharacterStorageKey } from "../../RuntimeConfig/SunFlyStorageKeys";
import { createMorphMeshEnvironmentConfig } from "../../Components/MorphMesh/MorphMeshEnvironmentConfig";
import {
    HERO_LAB_ASSETS,
    HeroLabAssetProfile,
    HeroLabConfig,
    HeroLabLightConfig,
    HeroLabInputOwner,
    HeroLabViewCamera,
    createHeroLabDefaults,
    getHeroLabAsset,
    normalizeHeroLabConfig,
} from "./HeroLabConfig";
import {
    HERO_LAB_ANIMATION_INFO,
    HERO_LAB_BOUNDS_DEBUG_LEGEND,
    HERO_LAB_LIGHT_DEBUG_LEGEND,
    HERO_LAB_MATERIAL_INFO,
    HERO_LAB_MOTION_INFO,
    HERO_LAB_REFERENCE_SURFACE_INFO,
    HERO_LAB_SCENE_INFO,
    HERO_LAB_STUDIO_INFO,
} from "./HeroLabGuiMeta";
import { HERO_LAB_DEBUG_COLORS } from "./HeroLabDebugColors";
import {
    HERO_LAB_UV2_ALPHA_OPTIONS,
    HERO_LAB_UV2_MODE_OPTIONS,
    HERO_LAB_VISUAL_CONFIG_KEY,
    HeroLabVisualConfig,
    HeroLabVisualRuntime,
    applyHeroLabVisualProfile,
    createHeroLabVisualDefaults,
    createHeroLabVisualRuntime,
    getHeroLabUv2DraftTexturePath,
    normalizeHeroLabVisualConfig,
} from "./HeroLabVisualProfiles";
import {
    HeroLabMaterialDetails,
    HeroLabMaterialDetailsRuntime,
    createHeroLabMaterialDetails,
    createHeroLabMaterialDetailsRuntime,
} from "./HeroLabMaterialDetails";
import HeroLabOptions from "./HeroLabOptions";
import {
    createHeroLabFlatWorldContext,
    HERO_LAB_FLAT_WORLD_MOTION,
} from "./HeroLabFlatWorldContext";
import {
    HeroLabScaleCalibration,
    type HeroLabScaleMeasurementSource,
} from "./HeroLabScaleCalibration";
import { downloadHeroLabFurCardDiagnostic } from "./HeroLabFurCardDiagnostic";

const CONFIG_KEY = "hero_lab_config";
const FLOOR_BASE_RADIUS = 3.2;
const GRID_BASE_SIZE = 8;
// Hero Lab keeps a wide settings pane over the render canvas. A conventional
// tight 1.18 framing margin technically fits the full canvas but crops large,
// diagonal actors (Whale) in the usable inspection area.
const HERO_LAB_CAMERA_FRAME_MARGIN = 1.55;

type MaterialSnapshot = {
    roughness?: number;
    metalness?: number;
    envMapIntensity?: number;
    emissiveIntensity?: number;
};

type LoadSelectedAssetOptions = {
    fitAfterLoad?: boolean;
};

type StudioLightId = "key" | "fill" | "rim" | "back";
type StudioLightHandleKind = "source" | "target";
type HeroLabMotionControlPreset = "inspect" | "follow" | "observe_play" | "hero_play";
type StudioLightRig = {
    id: StudioLightId;
    label: string;
    light: THREE.DirectionalLight;
    target: THREE.Object3D;
    helper: THREE.DirectionalLightHelper;
    sourceHandle: THREE.Mesh;
    targetHandle: THREE.Mesh;
    line: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
};

export type { HeroLabInputOwner, HeroLabViewCamera } from "./HeroLabConfig";

/**
 * Adapter Motion runtime. Делегирует production Hero/HeroCamera и совпадает с
 * base-контрактом координатора: второй camera/input controller в lab запрещён.
 */
export type HeroLabHeroCameraCapability = ActorCameraCapability;

export class HeroLabApp extends BaseApp {
    private readonly _canvas: HTMLCanvasElement;
    private readonly _info: HTMLElement | null;
    private readonly _loading: HTMLElement | null;
    private readonly _renderer: THREE.WebGLRenderer;
    private readonly _scene: THREE.Scene;
    private readonly _camera: THREE.PerspectiveCamera;
    private get _controls() { return this.keyboard.controls!; }
    private readonly _model = new HeroModel();
    private readonly _grid = new THREE.GridHelper(8, 16, 0x39506a, 0x223140);
    private readonly _floor = new THREE.Mesh(
        new THREE.CircleGeometry(FLOOR_BASE_RADIUS, 96),
        new THREE.MeshStandardMaterial({
            color: "#17202c",
            roughness: 0.92,
            metalness: 0,
            side: THREE.DoubleSide,
        }),
    );
    private readonly _bounds = new THREE.Box3();
    private readonly _boundsSize = new THREE.Vector3();
    private readonly _boundsCenter = new THREE.Vector3();
    private readonly _cameraDirection = new THREE.Vector3();
    private readonly _motionVisualBounds = new THREE.Box3();
    private readonly _motionVisualWorldBounds = new THREE.Box3();
    private readonly _motionVisualMeshBounds = new THREE.Box3();
    private readonly _motionVisualBoundsSize = new THREE.Vector3();
    private readonly _motionVisualAnchorOffset = new THREE.Vector3();
    private readonly _motionClipCenter = new THREE.Vector3();
    private readonly _motionVisualMeshes: THREE.Mesh[] = [];
    private _motionVisualRadius = 0;
    private _motionVisualReady = false;
    private _motionVisualObject: THREE.Object3D | null = null;
    private _motionClipNear = -1;
    private _motionClipFar = -1;
    private _motionFrameRequested = false;
    private _motionFrameWaitForVisualChange = false;
    private _motionFramePreviousVisual: THREE.Object3D | null = null;
    private _motionFrameRequestedAtMs = 0;
    private _motionDevelopmentFrameDeferred = false;
    private readonly _boundsHelper = new THREE.Box3Helper(this._bounds, HERO_LAB_DEBUG_COLORS.bounds);
    private readonly _motionBoundsHelper = new THREE.Box3Helper(this._motionVisualWorldBounds, HERO_LAB_DEBUG_COLORS.bounds);
    private readonly _ambient = new THREE.AmbientLight(0xffffff, 0.46);
    private readonly _hemi = new THREE.HemisphereLight(0xd8ecff, 0x162033, 0.82);
    private readonly _key = new THREE.DirectionalLight(0xffffff, 2.2);
    private readonly _fill = new THREE.DirectionalLight(0xb9dcff, 0.8);
    private readonly _rim = new THREE.DirectionalLight(0x76bbff, 0.7);
    private readonly _back = new THREE.DirectionalLight(0xffe2b8, 0.55);
    private readonly _keyTarget = new THREE.Object3D();
    private readonly _fillTarget = new THREE.Object3D();
    private readonly _rimTarget = new THREE.Object3D();
    private readonly _backTarget = new THREE.Object3D();
    private readonly _keyHelper = new THREE.DirectionalLightHelper(this._key, 0.35);
    private readonly _fillHelper = new THREE.DirectionalLightHelper(this._fill, 0.3);
    private readonly _rimHelper = new THREE.DirectionalLightHelper(this._rim, 0.3);
    private readonly _backHelper = new THREE.DirectionalLightHelper(this._back, 0.28);
    private readonly _lightHandleRoot = new THREE.Group();
    private readonly _lightHandleRaycaster = new THREE.Raycaster();
    private readonly _lightHandlePointer = new THREE.Vector2();
    private readonly _lightHandleTmp = new THREE.Vector3();
    private readonly _lightDragSourceStart = new THREE.Vector3();
    private readonly _lightDragTargetStart = new THREE.Vector3();
    private _lightTransform!: TransformControls;
    private _lightTransformHelper: THREE.Object3D | null = null;
    private _lightRigs: StudioLightRig[] = [];
    private _activeLightRig: StudioLightRig | null = null;
    private _activeLightHandleKind: StudioLightHandleKind | null = null;
    private _releaseLightKeyboardInput: (() => void) | null = null;
    private _isShiftDown = false;
    private readonly _config: HeroLabConfig;
    private readonly _scaleCalibration: HeroLabScaleCalibration;
    private _visualConfig: HeroLabVisualConfig;
    private _visualRuntime: HeroLabVisualRuntime = createHeroLabVisualRuntime();
    private _materialDetails: HeroLabMaterialDetails | null = null;
    private _materialRuntime: HeroLabMaterialDetailsRuntime = createHeroLabMaterialDetailsRuntime();
    private _materialDetailsAssetId = "";
    private _materialDetailsObject: THREE.Object3D | null = null;
    private readonly _runtime = {
        status: "idle",
        asset: "",
        kind: "",
        load_ms: 0,
        load_source: "",
        clip_count: 0,
        mesh_count: 0,
        material_count: 0,
        triangles: 0,
        uv0_meshes: 0,
        uv2_meshes: 0,
        uv2_generated: 0,
        uv2_targets: 0,
        visual_profile: "source",
        visual_patches: 0,
        uv2_status: "off",
        active_clip: "",
        clip_t: 0,
        clip_len: 0,
        bounds_w: 0,
        bounds_h: 0,
        bounds_d: 0,
        warning: "",
        material_profile: "source",
        material_mode: "source",
        material_targets: 0,
        material_maps: 0,
        material_shader: "",
        motion: "off",
        surface_provider: "flat Y=0.00",
        surface_field: "off",
        surface_boundary: "off",
        grounded: "no",
    };
    /**
     * Единая машина владения камерой живёт в base CameraCoordinator;
     * лаборатория поставляет только хост-хуки и persisted-предпочтения.
     */
    private readonly _cameraCoordinator = new CameraCoordinator({
        getDevelopmentConfig: () => this.getDevelopmentCameraConfig(),
        persistDevelopmentConfig: () => options.saveBase(),
        resetDevelopmentCameraToActor: () => this.resetDevelopmentCameraToActor(),
        onInspectInputReleased: () => this._resetLightKeyboardInput(),
        onOwnershipApplied: (previousView) => {
            if (
                this._motionHero
                && this._cameraCoordinator.state.viewCamera === "development"
                && (previousView !== "development" || this._motionDevelopmentFrameDeferred)
            ) {
                this._requestMotionCameraFrame(false);
                this._serviceMotionCameraFrame();
            }
        },
        onExternalActorViewChange: (actorViewActive) => {
            if (actorViewActive) {
                this._config.motion.view_camera = "hero";
                this._config.motion.input_owner = "hero";
            } else {
                this._config.motion.view_camera = "development";
                this._requestMotionCameraFrame(false);
            }
            this._saveConfig();
            options.gui?.refresh?.();
        },
    });
    private readonly _coordinatorActorInputControl = createCameraCoordinatorActorInputControl(
        this._cameraCoordinator,
    );
    private readonly _cameraOwnership = this._cameraCoordinator.state;
    private readonly _materialSnapshots = new WeakMap<THREE.Material, MaterialSnapshot>();
    private _debugHost: DebugGizmoHost | null = null;
    private readonly _gameHudRoot: GameHudRoot;
    private readonly _debugMapDock: DebugMapDock;
    private _featureRegistry: SunFlyFeatureRegistry | null = null;
    private _quickControls: SunFlyQuickControls | null = null;
    private _releaseHudTweakpaneObstacle: (() => void) | null = null;
    private _releaseHudDebugMapObstacle: (() => void) | null = null;
    private readonly _previewSize = new THREE.Vector2();
    private readonly _previewViewport = new THREE.Vector4();
    private readonly _previewScissor = new THREE.Vector4();
    private readonly _motionDebugProviderDisposers: Array<() => void> = [];
    private _motionHero: Hero | null = null;
    private readonly _motionScaleMeasurementSource: HeroLabScaleMeasurementSource = {
        label: "Motion Hero visual bounds",
        getWorldBounds: (outBounds) => {
            const hero = this._motionHero;
            if (!hero || !this._motionVisualReady) {
                outBounds.makeEmpty();
                return false;
            }
            outBounds.copy(this._motionVisualBounds).translate(hero.posHero);
            return true;
        },
    };
    private readonly _motionWorld = createHeroLabFlatWorldContext();
    private _motionSpaceFieldFolder: FolderApi | null = null;
    private _motionTravelModeFolder: FolderApi | null = null;
    private _motionAssetRequestId = 0;
    private _modeBinding: { disabled: boolean; } | null = null;

    private _sourceScene: THREE.Object3D | null = null;
    private _sourceAnimations: THREE.AnimationClip[] = [];
    private _loadToken = 0;
    private _rootFolder: FolderApi | null = null;
    private _studioFolder: FolderApi | null = null;
    private _studioToolsFolder: FolderApi | null = null;
    private _characterMaterialsFolder: FolderApi | null = null;
    private _boundsDebugFolder: FolderApi | null = null;
    private _animationFolder: FolderApi | null = null;
    private _visualFolder: FolderApi | null = null;
    private _materialDetailsFolder: FolderApi | null = null;
    private _reloadTimer: number | null = null;
    private _animationRebuildTimer: number | null = null;
    private _visualRebuildTimer: number | null = null;
    private _loadingStartedAt = 0;
    private _autoYaw = 0;
    private _elapsed = 0;
    private _started = false;
    private _fitAfterCurrentLoad = true;
    private _activeAssetId = "";
    private _loadedStudioAssetId = "";

    constructor(canvas: HTMLCanvasElement, info: HTMLElement | null = null) {
        super({
            canvas,
            div_click: canvas.parentElement ?? canvas,
            options: HeroLabOptions.init(),
            processLoader: () => undefined,
            antialias: true,
            alpha: false,
        });

        this.registerCameraActorInputControl(this._coordinatorActorInputControl);

        this._canvas = canvas;
        this._info = info;
        this._loading = document.getElementById("hero-lab-loading");
        this._renderer = this.webGLRenderer;
        this._scene = this.scene;
        this._camera = this.camera as THREE.PerspectiveCamera;

        this._gameHudRoot = new GameHudRoot({
            className: "sunfly-game-hud hero-lab-game-hud",
            ariaLabel: "Hero Lab controls (Управление Hero Lab)",
        });
        const tweakpaneRoot = (options.gui?.element as HTMLElement | undefined)
            ?.closest?.(".tp-dfwv") as HTMLElement | null;
        if (tweakpaneRoot) {
            this._releaseHudTweakpaneObstacle = this._gameHudRoot.trackRightObstacle(tweakpaneRoot, {
                minViewportWidth: 900,
                maxViewportWidth: 1100,
                bottomBandHeight: 260,
                gap: 12,
            });
        }
        this._debugMapDock = new DebugMapDock();
        this._debugMapDock.attach(canvas.parentElement, { maps: ["camera"] });
        this._debugMapDock.applyConfig({
            enabled: true,
            mode: "stack",
            active: "camera",
            world_enabled: false,
            ground_mask_enabled: false,
            grass_enabled: false,
            grass_lod_enabled: false,
        }, false);
        this._debugMapDock.syncHeroCameraPreview(false, false);
        if (this._debugMapDock.element) {
            this._releaseHudDebugMapObstacle = this._gameHudRoot.trackTouchObstacle(
                this._debugMapDock.element,
                { gap: 10, blocksInput: true },
            );
        }

        this._config = normalizeHeroLabConfig(
            options.Read(CONFIG_KEY, createHeroLabDefaults(), true),
        );
        this._ensureAnimationAutoRun();
        this._activeAssetId = this._config.selectedAssetId;
        options.Set(CONFIG_KEY, this._config);
        this._visualConfig = normalizeHeroLabVisualConfig(
            createHeroLabVisualDefaults(this._config.selectedAssetId),
            this._config.selectedAssetId,
        );
        this._scaleCalibration = new HeroLabScaleCalibration({
            model: this._model,
            config: this._config.scaleCalibration,
            referenceParent: this._scene,
            getMetersPerWorldUnit: () => this._readWorldMetersPerUnit(),
            onConfigChange: () => this._saveConfig(),
            onMountScaleApplied: () => {
                this._syncBounds(true);
                this._fitCameraToModel();
                this._saveConfig();
            },
        });
        this._cameraCoordinator.applyRequest({ persist: false });

        this._renderer.outputColorSpace = THREE.SRGBColorSpace;
        this._renderer.toneMapping = THREE.ACESFilmicToneMapping;

        this._initStudioLightEditor();

        this._key.target = this._keyTarget;
        this._fill.target = this._fillTarget;
        this._rim.target = this._rimTarget;
        this._back.target = this._backTarget;
        this._scene.add(
            this._ambient,
            this._hemi,
            this._key,
            this._fill,
            this._rim,
            this._back,
            this._keyTarget,
            this._fillTarget,
            this._rimTarget,
            this._backTarget,
            this._keyHelper,
            this._fillHelper,
            this._rimHelper,
            this._backHelper,
        );

        this._floor.rotation.x = -Math.PI * 0.5;
        this._floor.position.y = -0.01;
        this._grid.position.y = 0;
        this._boundsHelper.visible = false;
        this._motionBoundsHelper.visible = false;
        this._scene.add(this._floor, this._grid, this._boundsHelper, this._motionBoundsHelper, this._model.root);

        this._debugHost = new DebugGizmoHost(this._scene, {
            getDebugDrawStyle: () => options.base.debugDraw,
        });

        // The toolbar is an app-level projection. It stays mounted in Studio
        // and Motion; availability changes with the production Hero lifecycle.
        this._mountQuickControls();
        this._applySceneConfig();
    }

    start() {
        if (this._started) return;
        this._started = true;
        this.startDraw();
        if (this._config.mode === "motion") {
            this._enterMotion();
        } else {
            this._loadSelectedAsset();
        }
    }

    /** Вызывается Motion/Play owner после создания production Hero. */
    attachHeroCameraCapability(capability: HeroLabHeroCameraCapability | null) {
        return this._cameraCoordinator.registerActor(capability);
    }

    /** Единственная точка смены camera view и владельца input в Hero Lab. */
    setCameraOwnership(viewCamera: HeroLabViewCamera, inputOwner: HeroLabInputOwner) {
        this._cameraCoordinator.requestOwnership(viewCamera, inputOwner);
    }

    getCameraOwnership() {
        return { ...this._cameraOwnership };
    }

    override dispose() {
        if (this._reloadTimer != null) {
            window.clearTimeout(this._reloadTimer);
            this._reloadTimer = null;
        }
        if (this._animationRebuildTimer != null) {
            window.clearTimeout(this._animationRebuildTimer);
            this._animationRebuildTimer = null;
        }
        if (this._visualRebuildTimer != null) {
            window.clearTimeout(this._visualRebuildTimer);
            this._visualRebuildTimer = null;
        }
        this._loadToken++;
        this._disposeMotionHero();
        this._cameraCoordinator.releaseActor();
        this._debugHost?.dispose();
        this._debugHost = null;
        this._disposeQuickControls();
        this._releaseHudDebugMapObstacle?.();
        this._releaseHudDebugMapObstacle = null;
        this._releaseHudTweakpaneObstacle?.();
        this._releaseHudTweakpaneObstacle = null;
        this._debugMapDock.dispose();
        this._gameHudRoot.dispose();
        this._disposeStudioLightEditor();
        this._model.save();
        this._saveConfig();
        this._disposeMaterialDetails();
        this._scaleCalibration.dispose();
        this._model.dispose();
        super.dispose();
    }

    private _initStudioLightEditor() {
        this._lightHandleRoot.name = "hero_lab_studio_light_handles";
        this._lightTransform = new TransformControls(this._camera, this._canvas);
        this._lightTransform.setMode("translate");
        this._lightTransform.setSpace("world");
        this._lightTransform.setSize(0.72);
        this._lightTransformHelper = this._lightTransform.getHelper?.() ?? this._lightTransform as unknown as THREE.Object3D;
        this._lightTransformHelper.visible = false;
        this._lightTransform.addEventListener("dragging-changed", this._onLightTransformDraggingChanged as any);
        this._lightTransform.addEventListener("objectChange", this._onLightTransformObjectChange as any);

        this._lightRigs = [
            this._createStudioLightRig("key", "Key", this._key, this._keyTarget, this._keyHelper, HERO_LAB_DEBUG_COLORS.lightKey, HERO_LAB_DEBUG_COLORS.lightTarget),
            this._createStudioLightRig("fill", "Fill", this._fill, this._fillTarget, this._fillHelper, HERO_LAB_DEBUG_COLORS.lightFill, HERO_LAB_DEBUG_COLORS.lightTarget),
            this._createStudioLightRig("rim", "Rim", this._rim, this._rimTarget, this._rimHelper, HERO_LAB_DEBUG_COLORS.lightRim, HERO_LAB_DEBUG_COLORS.lightTarget),
            this._createStudioLightRig("back", "Back", this._back, this._backTarget, this._backHelper, HERO_LAB_DEBUG_COLORS.lightBack, HERO_LAB_DEBUG_COLORS.lightTarget),
        ];

        this._scene.add(this._lightHandleRoot, this._lightTransformHelper);
        this._canvas.addEventListener("pointerdown", this._onLightHandlePointerDown, true);
        this._releaseLightKeyboardInput = this.keyboard.subscribeInput({
            onKeyDown: this._onLightKeyDown,
            onKeyUp: this._onLightKeyUp,
            onReset: this._resetLightKeyboardInput,
        });
    }

    private _disposeStudioLightEditor() {
        this._canvas.removeEventListener("pointerdown", this._onLightHandlePointerDown, true);
        this._releaseLightKeyboardInput?.();
        this._releaseLightKeyboardInput = null;
        this._resetLightKeyboardInput();
        this._lightTransform?.detach?.();
        this._lightTransform?.removeEventListener?.("dragging-changed", this._onLightTransformDraggingChanged as any);
        this._lightTransform?.removeEventListener?.("objectChange", this._onLightTransformObjectChange as any);
        this._lightTransform?.dispose?.();
        this._lightTransformHelper?.removeFromParent();
        this._lightTransformHelper = null;
        this._lightHandleRoot.removeFromParent();
        this._lightHandleRoot.traverse((child: any) => {
            child.geometry?.dispose?.();
            if (Array.isArray(child.material)) {
                child.material.forEach((material: THREE.Material) => material.dispose?.());
            } else {
                child.material?.dispose?.();
            }
        });
        this._lightRigs = [];
        this._activeLightRig = null;
        this._activeLightHandleKind = null;
    }

    private _createStudioLightRig(
        id: StudioLightId,
        label: string,
        light: THREE.DirectionalLight,
        target: THREE.Object3D,
        helper: THREE.DirectionalLightHelper,
        sourceColor: string,
        targetColor: string,
    ): StudioLightRig {
        const sourceHandle = this._createLightHandle(id, "source", sourceColor);
        const targetHandle = this._createLightHandle(id, "target", targetColor);
        const line = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
            new THREE.LineBasicMaterial({
                color: new THREE.Color(sourceColor),
                depthTest: false,
                transparent: true,
                opacity: 0.55,
            }),
        );
        line.name = `hero_lab_${id}_light_line`;
        line.renderOrder = 1000;
        this._lightHandleRoot.add(line, sourceHandle, targetHandle);
        return { id, label, light, target, helper, sourceHandle, targetHandle, line };
    }

    private _createLightHandle(id: StudioLightId, kind: StudioLightHandleKind, color: string) {
        const handle = new THREE.Mesh(
            new THREE.SphereGeometry(1, 16, 10),
            new THREE.MeshBasicMaterial({
                color,
                depthTest: false,
                transparent: true,
                opacity: kind === "source" ? 0.95 : 0.85,
            }),
        );
        handle.name = `hero_lab_${id}_light_${kind}_handle`;
        handle.renderOrder = 1001;
        handle.userData.heroLabLightHandle = { id, kind };
        (handle as any).avail = true;
        return handle;
    }

    private _onLightHandlePointerDown = (event: PointerEvent) => {
        if (this._cameraOwnership.inputOwner !== "inspect") return;
        if (!this._config.lights.helpers) return;
        const rect = this._canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        this._lightHandlePointer.set(
            ((event.clientX - rect.left) / rect.width) * 2 - 1,
            -((event.clientY - rect.top) / rect.height) * 2 + 1,
        );
        this._lightHandleRaycaster.setFromCamera(this._lightHandlePointer, this._camera);
        const handles = this._lightRigs
            .flatMap((rig) => [rig.sourceHandle, rig.targetHandle])
            .filter((handle) => handle.visible);
        const hit = this._lightHandleRaycaster.intersectObjects(handles, false)[0];
        if (!hit) return;

        const handle = hit.object as THREE.Mesh;
        const meta = handle.userData.heroLabLightHandle as { id: StudioLightId; kind: StudioLightHandleKind; } | undefined;
        const rig = meta ? this._lightRigs.find((item) => item.id === meta.id) ?? null : null;
        if (!rig || !meta) return;

        this._selectLightHandle(rig, meta.kind, handle);
        event.preventDefault();
        event.stopPropagation();
    };

    private _selectLightHandle(rig: StudioLightRig, kind: StudioLightHandleKind, handle: THREE.Object3D) {
        this._activeLightRig = rig;
        this._activeLightHandleKind = kind;
        this._lightDragSourceStart.copy(rig.sourceHandle.position);
        this._lightDragTargetStart.copy(rig.targetHandle.position);
        this._lightTransform.attach(handle);
        if (this._lightTransformHelper) {
            this._lightTransformHelper.visible = this._config.lights.helpers;
        }
    }

    private _onLightTransformDraggingChanged = (event: any) => {
        const dragging = event?.value === true;
        this._controls.enabled = !dragging && this._cameraOwnership.inputOwner === "inspect";
        if (dragging && this._activeLightRig) {
            this._lightDragSourceStart.copy(this._activeLightRig.sourceHandle.position);
            this._lightDragTargetStart.copy(this._activeLightRig.targetHandle.position);
            return;
        }
        if (!dragging) {
            this._saveConfig();
            options.gui?.refresh?.();
        }
    };

    private _onLightTransformObjectChange = () => {
        const rig = this._activeLightRig;
        if (!rig || !this._activeLightHandleKind) return;

        if (this._activeLightHandleKind === "source" && this._isShiftDown) {
            const delta = rig.sourceHandle.position.clone().sub(this._lightDragSourceStart);
            rig.targetHandle.position.copy(this._lightDragTargetStart).add(delta);
        }

        this._writeLightConfigFromHandles(rig);
        this._syncStudioLightRig(rig);
        this._syncInfo();
    };

    private _writeLightConfigFromHandles(rig: StudioLightRig) {
        const config = this._getLightConfig(rig.id);
        copyVectorToConfig(config.position, rig.sourceHandle.position);
        copyVectorToConfig(config.target, rig.targetHandle.position);
    }

    private _onLightKeyDown = (event: KeyboardEvent) => {
        if (this._cameraOwnership.inputOwner !== "inspect") return;
        if (event.key === "Shift") this._isShiftDown = true;
    };

    private _onLightKeyUp = (event: KeyboardEvent) => {
        if (event.key === "Shift") this._isShiftDown = false;
    };

    private _resetLightKeyboardInput = () => {
        this._isShiftDown = false;
    };

    private _addHeroLabConfigReset(
        folder: FolderApi,
        keys: readonly (keyof HeroLabConfig)[],
        tooltip: string,
        afterReset?: () => void,
    ) {
        addConfigResetButton({
            folder,
            target: this._config as unknown as Record<string, any>,
            getDefaults: () => {
                const defaults = createHeroLabDefaults();
                return keys.reduce<Record<string, any>>((result, key) => {
                    result[key] = defaults[key];
                    return result;
                }, {});
            },
            tooltip,
            onReset: () => {
                this._saveConfig();
                this._applySceneConfig();
                afterReset?.();
                options.gui?.refresh?.();
            },
        });
    }

    override initGUI() {
        this._rootFolder = options.gui.addFolder({
            title: "Hero Lab",
            expanded: true,
        });
        registerTweakpaneProjectSaveOwner(this._rootFolder, {
            storageKeys: CONFIG_KEY,
        });
        const onConfigChange = () => {
            this._saveConfig();
            this._applySceneConfig();
        };
        this._rootFolder.addInput(this._config, "selectedAssetId", {
            label: "character",
            options: this._makeAssetOptions(),
        }).on("change", () => {
            // Studio Model и production Hero — разные владельцы одного
            // character-scoped mount. Скрытая Studio-модель не имеет права
            // сохраняться поверх активного Motion-персонажа: именно так mount
            // Bird/Cheetah раньше попадал в namespace Whale, пока camera/bounds
            // оставались китовыми.
            if (this._config.mode === "motion") {
                this._motionHero?.saveCharacterConfig();
            } else {
                this._model.save();
            }
            this._activeAssetId = this._config.selectedAssetId;
            this._saveConfig();
            this._syncMotionAvailability();
            if (this._config.mode === "motion") {
                // Сохраняем выбранный способ наблюдения/управления: смена
                // character не должна молча отнимать input или менять камеру.
                this._applyMode(true);
            } else {
                this._loadSelectedAsset({ fitAfterLoad: this._config.fitOnLoad });
            }
        });
        this._modeBinding = this._rootFolder.addInput(this._config, "mode", {
            label: "mode",
            options: {
                Studio: "studio",
                Motion: "motion",
            },
        }).on("change", () => {
            // Вход в Motion — это явный Play action. Старый независимый выбор
            // view=Hero + input=Inspect оставлял оба контроллера выключенными.
            if (this._config.mode === "motion") {
                this._applyMotionControlPreset("hero_play", false);
            }
            this._applyMode(true);
        }) as unknown as { disabled: boolean; };
        this._syncMotionAvailability();
        addConfigDescriptionList({
            folder: this._rootFolder,
            expanded: false,
            model: this._runtime,
            monitors: [
                { key: "status", label: "status" },
                { key: "asset", label: "asset" },
                { key: "kind", label: "kind" },
                { key: "load_source", label: "source" },
                { key: "load_ms", label: "load_ms", format: (v: number) => `${Math.round(Number(v || 0))}` },
                { key: "motion", label: "motion" },
                { key: "warning", label: "warning" },
            ],
            items: [...HERO_LAB_SCENE_INFO, ...HERO_LAB_MOTION_INFO],
        });
        addConfigResetButton({
            folder: this._rootFolder,
            target: this._config as unknown as Record<string, any>,
            getDefaults: () => createHeroLabDefaults() as unknown as Record<string, any>,
            tooltip: "Reset Hero Lab",
            onReset: () => {
                // Reset меняет и mode: применяем полный lifecycle, чтобы
                // Motion Hero не остался жить под уже сброшенным Studio GUI.
                this._applyMode(false);
                this._saveConfig();
                options.gui?.refresh?.();
            },
        });
        this._rootFolder.addButton({
            title: "Reset actor & view (Сбросить героя и камеру)",
        }).on("click", () => this._resetActorAndView());
        this._rootFolder.addButton({
            title: "Apply character code defaults (Применить дефолт героя)",
        }).on("click", () => this._applySelectedCharacterCodeDefaults());
        this._scaleCalibration.initGUI(this._rootFolder);

        this._studioFolder = this._rootFolder.addFolder({
            title: "Studio / Asset Inspector",
            expanded: true,
        });
        this._studioFolder.addButton({ title: "Frame selected" }).on("click", () => this._fitCameraToModel());
        this._studioFolder.addInput(this._config, "fitOnLoad", { label: "frame after load" }).on("change", onConfigChange);
        this._studioFolder.addInput(this._config, "autoRotate", { label: "auto rotate" }).on("change", onConfigChange);
        this._studioFolder.addInput(this._config, "autoRotateSpeed", {
            label: "rotate speed",
            min: -2,
            max: 2,
            step: 0.01,
        }).on("change", onConfigChange);
        addConfigDescriptionList({
            folder: this._studioFolder,
            expanded: false,
            items: HERO_LAB_STUDIO_INFO,
        });

        this._model.initGUI(this._studioFolder, {
            onMountChange: () => {
                this._model.refresh(true);
                this._syncBounds(true);
                this._scaleCalibration.refresh();
                this._saveConfig();
            },
        });
        this._initDisplayGui();
        this._characterMaterialsFolder = this._rootFolder.addFolder({
            title: "Character Materials",
            expanded: false,
        });
        this._characterMaterialsFolder.hidden = true;
        this._characterMaterialsFolder.disabled = true;
        this._studioToolsFolder = this._rootFolder.addFolder({
            title: "Studio Tools / Animation & Look",
            expanded: false,
        });
        this._rebuildAnimationGui();
        this._initMaterialGui();
        this._rebuildVisualGui();
        this._rebuildMaterialDetailsGui();
        this._initLightGui();
        this._syncModePresentation();
    }

    private _applyMotionControlPreset(preset: HeroLabMotionControlPreset, save: boolean) {
        const development = this.getDevelopmentCameraConfig();
        let followActor = development.followActor;
        if (preset === "inspect") {
            this._config.motion.view_camera = "development";
            this._config.motion.input_owner = "inspect";
            followActor = false;
        } else if (preset === "follow") {
            // Developer Follow: клавиши остаются у камеры, камера едет за актором.
            this._config.motion.view_camera = "development";
            this._config.motion.input_owner = "inspect";
            followActor = true;
        } else if (preset === "observe_play") {
            this._config.motion.view_camera = "development";
            this._config.motion.input_owner = "hero";
            followActor = true;
        } else {
            this._config.motion.view_camera = "hero";
            this._config.motion.input_owner = "hero";
        }

        // В Studio кнопки задают предпочтение для следующего входа в Motion,
        // но не имеют права отключить текущий input Development Camera.
        if (this._config.mode === "motion") {
            development.followActor = followActor;
            this._cameraCoordinator.requestOwnership(
                this._config.motion.view_camera,
                this._config.motion.input_owner,
                { persist: save },
            );
        }
        if (save) {
            this._saveConfig();
            options.gui?.refresh?.();
        }
    }

    private _applyQuickCameraMode(mode: SunFlyQuickCameraMode) {
        if (!this._motionHero || this._config.mode !== "motion") return;
        if (mode === "observe") {
            // Observer меняет только camera/input ownership. GPU preview и
            // world debug включаются отдельными controls в Quick CAM.
            this._applyMotionControlPreset("observe_play", true);
        } else if (mode === "game") {
            this._applyMotionControlPreset("hero_play", true);
        } else {
            this._applyMotionControlPreset("inspect", true);
        }
        this._syncHeroCameraPreviewState();
        syncConfigDebugToggles();
        options.gui?.refresh?.();
    }

    private _mountQuickControls() {
        this._disposeQuickControls();
        const registry = this._featureRegistry = new SunFlyFeatureRegistry({
            hero: () => this._motionHero,
            cameraMode: {
                get: () => {
                    if (!this._motionHero || this._config.mode !== "motion") return "off";
                    if (this._cameraCoordinator.state.viewCamera === "hero") return "game";
                    return this.getDevelopmentCameraConfig().followActor ? "observe" : "off";
                },
                set: (mode) => this._applyQuickCameraMode(mode),
                getAvailability: () => {
                    const asset = getHeroLabAsset(this._config.selectedAssetId);
                    if (asset.kind !== "character") {
                        return {
                            available: false,
                            reason: "CAM недоступна: выбранный asset не имеет production Hero.",
                        };
                    }
                    if (this._config.mode !== "motion") {
                        return {
                            available: false,
                            reason: "CAM доступна в Motion; в Studio работает Base Development Camera.",
                        };
                    }
                    return this._motionHero
                        ? { available: true, reason: "" }
                        : { available: false, reason: "CAM ожидает загрузку Motion Hero." };
                },
                heroControlActive: () => this._cameraCoordinator.state.inputOwner === "hero"
                    && this._cameraCoordinator.state.viewCamera === "development",
            },
            cameraActorInput: {
                getSnapshot: () => this.getCameraActorInputSnapshot(),
                setActive: (active) => this.setCameraActorInputActive(active),
                subscribe: (listener) => this.subscribeCameraActorInput(listener),
            },
            lights: () => null,
            spirit: () => null,
            skyBox: () => null,
            cloudField: () => null,
            debugMapDock: () => this._debugMapDock,
            morphMesh: () => null,
            grass: () => null,
            islandField: () => null,
            worldVisualLab: () => null,
            worldWind: () => null,
            effects: () => null,
        });
        this._quickControls = new SunFlyQuickControls(
            registry,
            this._gameHudRoot,
            { panels: ["camera", "physics"] },
        );
    }

    private _disposeQuickControls() {
        this._quickControls?.dispose();
        this._quickControls = null;
        this._featureRegistry?.dispose();
        this._featureRegistry = null;
        this._debugMapDock.syncHeroCameraPreview(false, false);
    }

    private _resetActorAndView() {
        const hero = this._motionHero;
        if (hero) {
            hero.setWorldMotionMode(HERO_LAB_FLAT_WORLD_MOTION, false);
            hero.resetToSpawn();
            this._requestMotionCameraFrame(false);
            this._serviceMotionCameraFrame();
            this._syncMotionSurfaceRuntime(hero);
        } else {
            this._fitCameraToModel();
        }
        options.gui?.refresh?.();
    }

    private _applySelectedCharacterCodeDefaults() {
        const asset = getHeroLabAsset(this._config.selectedAssetId);
        if (asset.kind !== "character") return;
        const applied = this._writeCharacterCodeDefaults(asset);
        this._runtime.warning = `${asset.label}: ${applied} character defaults applied`;
        if (this._config.mode === "motion") {
            this._disposeMotionHero();
            this._createMotionHero(asset);
            this.setCameraOwnership(
                this._config.motion.view_camera,
                this._config.motion.input_owner,
            );
        } else {
            this._loadVisualConfig(asset);
            this._scheduleLoadSelectedAsset({ fitAfterLoad: false });
        }
        this._saveConfig();
        options.gui?.refresh?.();
    }

    private _writeCharacterCodeDefaults(asset: HeroLabAssetProfile) {
        options.useCharacterConfig(asset.id, asset.configSeed ?? {});
        let applied = 0;
        Object.entries(asset.configSeed ?? {}).forEach(([key, value]) => {
            if (value == null) return;
            // Storage owns the resulting value; cloning prevents live GUI
            // mutation of the code preset used by later lab instances.
            options.Set(key, JSON.parse(JSON.stringify(value)));
            applied++;
        });
        return applied;
    }

    private _writeCharacterMotionSeed(asset: HeroLabAssetProfile) {
        options.useCharacterConfig(asset.id, asset.configSeed ?? {});
        const seed = asset.configSeed?.confHero;
        if (!seed || typeof seed !== "object") return false;
        // Storage owns the resulting value; cloning prevents a live GUI from
        // mutating the profile constant used by the next laboratory instance.
        options.Set("confHero", JSON.parse(JSON.stringify(seed)));
        return true;
    }

    private _upgradeLegacyCharacterMotionSeed(asset: HeroLabAssetProfile) {
        options.useCharacterConfig(asset.id, asset.configSeed ?? {});
        const current = options.Get("confHero", null) as any;
        if (!current || typeof current !== "object") return;
        const oldLabPreset = current.can_fly === false
            && (current.air_capability == null || current.air_capability === "JUMP_ONLY")
            && current.move?.world_motion === "WORLD_SCROLL"
            && Math.abs((Number(current.move?.move_speed) || 0) - 2.2) < 0.0001
            && Math.abs((Number(current.jump?.jump_1_h) || 0) - 0.34) < 0.0001
            && Math.abs((Number(current.body?.mass) || 0) - 5.2) < 0.0001
            && Math.abs((Number(current.surface?.align_h) || 0) - 0.72) < 0.0001;
        if (!oldLabPreset) return;
        if (this._writeCharacterMotionSeed(asset)) {
            this._runtime.warning = `${asset.label}: legacy lab motion upgraded`;
        }
    }

    private _upgradeLegacyCharacterMountSeed(asset: HeroLabAssetProfile) {
        options.useCharacterConfig(asset.id, asset.configSeed ?? {});
        const current = options.Get("hero_confModel", null) as any;
        const mount = current?.mount;
        const isSharedLegacyMount = Math.abs((Number(mount?.position?.x) || 0)) < 0.0001
            && Math.abs((Number(mount?.position?.y) || 0) - 0.5) < 0.0001
            && Math.abs((Number(mount?.position?.z) || 0)) < 0.0001
            && Math.abs((Number(mount?.rotation?.x) || 0)) < 0.0001
            && Math.abs((Number(mount?.rotation?.y) || 0) - Math.PI * 0.5) < 0.0001
            && Math.abs((Number(mount?.rotation?.z) || 0)) < 0.0001
            && Math.abs((Number(mount?.scale) || 0) - 4) < 0.0001;
        if (!isSharedLegacyMount) return false;
        const seed = asset.configSeed?.hero_confModel;
        if (!seed || typeof seed !== "object") return false;
        options.Set("hero_confModel", JSON.parse(JSON.stringify(seed)));
        this._runtime.warning = `${asset.label}: legacy shared mount upgraded`;
        return true;
    }

    private _initDisplayGui() {
        if (!this._rootFolder) return;
        const folder = this._rootFolder.addFolder({
            title: "Scene / Reference Surface",
            expanded: true,
        });
        const onChange = () => {
            this._saveConfig();
            this._applySceneConfig();
        };
        folder.addInput(this._config, "background", { label: "back" }).on("change", onChange);
        folder.addInput(this._config, "floorColor", { label: "floor" }).on("change", onChange);
        folder.addInput(this._config, "exposure", { label: "exposure", min: 0.1, max: 3, step: 0.01 }).on("change", onChange);
        folder.addInput(this._config, "floorMode", {
            label: "floor_mode",
            options: {
                "below model": "below_model",
                "zero": "manual_zero",
                "manual y": "manual",
            },
        }).on("change", onChange);
        folder.addInput(this._config, "floorY", { label: "floor_y", min: -20, max: 20, step: 0.01 }).on("change", onChange);
        folder.addInput(this._config, "floorOffset", { label: "floor_gap", min: -2, max: 2, step: 0.01 }).on("change", onChange);
        folder.addInput(this._config, "floorRadius", { label: "floor_size", min: 0.2, max: 80, step: 0.1 }).on("change", onChange);
        folder.addInput(this._config, "gridSize", { label: "grid_size", min: 0.2, max: 120, step: 0.1 }).on("change", onChange);
        folder.addInput(this._config, "showGrid", { label: "grid" }).on("change", onChange);
        folder.addInput(this._config, "showFloor", { label: "floor" }).on("change", onChange);
        addConfigDescriptionList({
            folder,
            expanded: false,
            items: HERO_LAB_REFERENCE_SURFACE_INFO,
        });
        const boundsDebugFolder = this._boundsDebugFolder = folder.addFolder({ title: "Bounds debug", expanded: false });
        addConfigDescriptionList({
            folder: boundsDebugFolder,
            expanded: false,
            items: [{ name: "bounds", desc: "Показывает world-space bounds текущей Studio-модели или реального render mesh Motion Hero." }],
        });
        addConfigDebugToggle({
            folder: boundsDebugFolder,
            model: this._config as unknown as Record<string, any>,
            key: "showBounds",
            tooltip: "Model bounds debug",
            legend: HERO_LAB_BOUNDS_DEBUG_LEGEND,
            onChange,
        });
        this._addHeroLabConfigReset(boundsDebugFolder, ["showBounds"], "Reset Bounds debug");

        this._addHeroLabConfigReset(
            folder,
            ["background", "floorColor", "exposure", "floorMode", "floorY", "floorOffset", "floorRadius", "gridSize", "showGrid", "showFloor", "showBounds"],
            "Reset Display",
        );
    }

    private _initMaterialGui() {
        if (!this._studioToolsFolder) return;
        const folder = this._studioToolsFolder.addFolder({
            title: "Material Preview",
            expanded: false,
        });
        const onChange = () => {
            this._saveConfig();
            this._applyMaterialSettings();
        };
        folder.addInput(this._config.material, "doubleSide", { label: "double_side" }).on("change", onChange);
        folder.addInput(this._config.material, "wireframe", { label: "wireframe" }).on("change", onChange);
        folder.addInput(this._config.material, "envIntensity", { label: "env", min: 0, max: 3, step: 0.01 }).on("change", onChange);
        folder.addInput(this._config.material, "roughnessMul", { label: "rough_mul", min: 0, max: 3, step: 0.01 }).on("change", onChange);
        folder.addInput(this._config.material, "metalnessAdd", { label: "metal_add", min: -1, max: 1, step: 0.01 }).on("change", onChange);
        folder.addInput(this._config.material, "emissiveIntensity", { label: "emissive", min: 0, max: 5, step: 0.01 }).on("change", onChange);
        addConfigDescriptionList({
            folder,
            expanded: false,
            items: HERO_LAB_MATERIAL_INFO,
        });
        addConfigResetButton({
            folder,
            target: this._config.material as unknown as Record<string, any>,
            getDefaults: () => createHeroLabDefaults().material as unknown as Record<string, any>,
            tooltip: "Reset Material Preview",
            onReset: onChange,
        });
    }

    private _rebuildVisualGui() {
        if (this._visualRebuildTimer != null) {
            window.clearTimeout(this._visualRebuildTimer);
            this._visualRebuildTimer = null;
        }
        this._visualFolder?.dispose?.();
        if (!this._studioToolsFolder) return;
        const uv2Texture = getHeroLabUv2DraftTexturePath(this._visualConfig.assetId);

        const folder = this._visualFolder = this._studioToolsFolder.addFolder({
            title: "Source Maps / UV Draft",
            expanded: false,
        });
        registerTweakpaneProjectSaveOwner(folder, {
            storageKeys: () => getSunFlyCharacterStorageKey(
                this._visualConfig.assetId,
                HERO_LAB_VISUAL_CONFIG_KEY,
            ),
        });
        const applyVisualLive = () => {
            this._saveVisualConfig();
            this._applyVisualProfile();
            this._collectSceneStats(this._sourceScene);
            this._syncInfo();
        };
        const onTopologyChange = () => {
            this._saveVisualConfig();
            this._scheduleLoadSelectedAsset({ fitAfterLoad: false });
        };
        const onVisualChange = applyVisualLive;

        if (uv2Texture) {
            folder.addInput(this._visualConfig, "enabled", { label: "uv debug" }).on("change", applyVisualLive);
            addConfigEnableBinding({ folder, model: this._visualConfig as unknown as Record<string, any>, key: "enabled", onChange: applyVisualLive, tooltip: "Source Maps / UV Draft" });
            const uv2 = folder.addFolder({
                title: "UV2 / Fur Draft",
                expanded: true,
            });
            const directionDebug = this._visualConfig.uv2Draft.mode === "direction_debug";
            const furNoise = this._visualConfig.uv2Draft.mode === "fur_noise";
            uv2.addInput(this._visualConfig.uv2Draft, "enabled", { label: "enabled" }).on("change", onTopologyChange);
            addConfigEnableBinding({ folder: uv2, model: this._visualConfig.uv2Draft as unknown as Record<string, any>, key: "enabled", onChange: onTopologyChange, tooltip: "UV2 / Fur Draft" });
            uv2.addInput(this._visualConfig.uv2Draft, "target", { label: "target" }).on("change", onTopologyChange);
            uv2.addInput(this._visualConfig.uv2Draft, "mode", {
                label: "mode",
                options: HERO_LAB_UV2_MODE_OPTIONS,
            }).on("change", () => {
                this._visualConfig.uv2Draft.manualMode = true;
                onTopologyChange();
                this._scheduleRebuildVisualGui();
            });
            uv2.addInput(this._visualConfig.uv2Draft, "overwrite", { label: "overwrite" }).on("change", onTopologyChange);
            uv2.addInput(this._visualConfig.uv2Draft, "textureRotation", { label: "direction_rot", min: -180, max: 180, step: 1 }).on("change", onVisualChange);
            if (furNoise) {
                uv2.addInput(this._visualConfig.uv2Draft, "opacity", { label: "fur_alpha", min: 0, max: 1, step: 0.01 }).on("change", onVisualChange);
                uv2.addInput(this._visualConfig.uv2Draft, "strength", { label: "fur_mix", min: 0, max: 1, step: 0.01 }).on("change", onVisualChange);
            } else if (!directionDebug) {
                uv2.addInput(this._visualConfig.uv2Draft, "textureRepeatX", { label: "repeat_x", min: 0.05, max: 64, step: 0.05 }).on("change", onVisualChange);
                uv2.addInput(this._visualConfig.uv2Draft, "textureRepeatY", { label: "repeat_y", min: 0.05, max: 64, step: 0.05 }).on("change", onVisualChange);
                uv2.addInput(this._visualConfig.uv2Draft, "textureOffsetX", { label: "offset_x", min: -10, max: 10, step: 0.01 }).on("change", onVisualChange);
                uv2.addInput(this._visualConfig.uv2Draft, "textureOffsetY", { label: "offset_y", min: -10, max: 10, step: 0.01 }).on("change", onVisualChange);
                uv2.addInput(this._visualConfig.uv2Draft, "alphaSource", {
                    label: "alpha",
                    options: HERO_LAB_UV2_ALPHA_OPTIONS,
                }).on("change", onTopologyChange);
                uv2.addInput(this._visualConfig.uv2Draft, "invert", { label: "invert" }).on("change", onVisualChange);
                uv2.addInput(this._visualConfig.uv2Draft, "opacity", { label: "opacity", min: 0, max: 1, step: 0.01 }).on("change", onVisualChange);
                uv2.addInput(this._visualConfig.uv2Draft, "alphaTest", { label: "alpha_test", min: 0, max: 1, step: 0.01 }).on("change", onVisualChange);
                uv2.addInput(this._visualConfig.uv2Draft, "strength", { label: "detail", min: 0, max: 1, step: 0.01 }).on("change", onVisualChange);
                uv2.addInput(this._visualConfig.uv2Draft, "alphaStrength", { label: "alpha_mix", min: 0, max: 1, step: 0.01 }).on("change", onVisualChange);
                uv2.addInput(this._visualConfig.uv2Draft, "darken", { label: "darken", min: 0, max: 1, step: 0.01 }).on("change", onVisualChange);
                uv2.addInput(this._visualConfig.uv2Draft, "brighten", { label: "brighten", min: 0, max: 1, step: 0.01 }).on("change", onVisualChange);
            }
            uv2.addButton({ title: "reload draft" }).on("click", () => this._scheduleLoadSelectedAsset({ fitAfterLoad: false }));
            if (this._visualConfig.assetId === "cheetah") {
                uv2.addButton({
                    title: "export fur atlas by body (PNG)",
                }).on("click", () => void this._exportFurCardDiagnostic());
            }
        } else {
            this._visualConfig.uv2Draft.enabled = false;
        }

        addConfigDescriptionList({
            folder,
            expanded: false,
            model: this._runtime,
            monitors: [
                { key: "visual_profile", label: "profile" },
                { key: "visual_patches", label: "patches" },
                { key: "uv0_meshes", label: "uv0 meshes" },
                { key: "uv2_meshes", label: "uv2 meshes" },
                { key: "uv2_generated", label: "uv2 generated" },
                { key: "uv2_targets", label: "uv2 targets" },
                { key: "uv2_status", label: "uv2 status" },
            ],
            items: [
                {
                    name: "source maps",
                    desc: "Этот блок больше не меняет production-материалы. Он показывает UV/source stats и оставляет место для draft UV2 на будущих неполных моделях.",
                },
                {
                    name: "uv2 draft",
                    desc: uv2Texture
                        ? "fur noise дает дешевый полупрозрачный procedural мех для прототипа. direction debug показывает направление от красного body/root к синему outer/tip."
                        : "Для выбранных production-моделей этот блок скрыт: bird использует authored UV1/UV2 внутри Bird Performance Details, whale/jellyfish используют UV0.",
                },
                {
                    name: "texture",
                    desc: uv2Texture || "У текущего asset нет draft-текстуры для UV2.",
                },
            ],
        });
        addConfigResetButton({
            folder,
            target: this._visualConfig as unknown as Record<string, any>,
            getDefaults: () => createHeroLabVisualDefaults(this._visualConfig.assetId) as unknown as Record<string, any>,
            tooltip: "Reset Source Maps / UV Draft",
            onReset: () => {
                this._saveVisualConfig();
                this._applyVisualProfile();
                this._scheduleLoadSelectedAsset({ fitAfterLoad: false });
                options.gui?.refresh?.();
            },
        });
    }

    private async _exportFurCardDiagnostic() {
        const scene = this._sourceScene;
        if (!scene) {
            this._runtime.warning = "fur diagnostic: Studio asset is not ready";
            options.gui?.refresh?.();
            return;
        }
        try {
            const diagnostic = await downloadHeroLabFurCardDiagnostic(scene, {
                assetId: this._visualConfig.assetId,
                target: this._visualConfig.uv2Draft.target,
            });
            this._runtime.warning = [
                `fur PNG: ${diagnostic.cardCount} cards`,
                `L ${diagnostic.leftCards}`,
                `R ${diagnostic.rightCards}`,
                `${diagnostic.nonCardComponents} non-card components`,
            ].join(" · ");
            console.info(`[HeroLab] fur card diagnostic ${JSON.stringify({
                target: diagnostic.target,
                meshes: diagnostic.targetMeshes,
                topology: diagnostic.targetTopology,
                triangles: diagnostic.triangles,
                components: diagnostic.components,
                cardCount: diagnostic.cardCount,
                leftCards: diagnostic.leftCards,
                rightCards: diagnostic.rightCards,
                regionCounts: diagnostic.regionCounts,
                nonCardComponents: diagnostic.nonCardComponents,
            })}`);
        } catch (error: any) {
            this._runtime.warning = `fur diagnostic error: ${String(error?.message ?? error)}`;
            console.error("[HeroLab] fur card diagnostic failed", error);
        }
        options.gui?.refresh?.();
    }

    private _rebuildMaterialDetailsGui() {
        this._materialDetailsFolder?.dispose?.();
        this._materialDetailsFolder = null;
        if (!this._characterMaterialsFolder || !this._materialDetails) return;

        const folder = this._materialDetailsFolder = this._characterMaterialsFolder.addFolder({
            title: "Material Details",
            expanded: true,
        });
        this._materialDetails.initGUI(folder);
    }

    private _initLightGui() {
        if (!this._studioToolsFolder) return;
        const folder = this._studioToolsFolder.addFolder({
            title: "Studio Lights",
            expanded: false,
        });
        const onChange = () => {
            this._saveConfig();
            this._applySceneConfig();
        };
        addConfigResetButton({
            folder,
            target: this._config.lights as unknown as Record<string, any>,
            getDefaults: () => createHeroLabDefaults().lights as unknown as Record<string, any>,
            tooltip: "Reset all Studio Lights",
            onReset: () => this._afterLightConfigReset(),
        });
        folder.addInput(this._config.lights, "ambient", { label: "ambient", min: 0, max: 4, step: 0.01 }).on("change", onChange);
        folder.addInput(this._config.lights, "hemi", { label: "hemi", min: 0, max: 4, step: 0.01 }).on("change", onChange);
        addConfigDebugToggle({
            folder,
            model: this._config.lights as unknown as Record<string, any>,
            key: "helpers",
            tooltip: "Studio Lights helpers",
            legend: HERO_LAB_LIGHT_DEBUG_LEGEND,
            onChange,
        });
        folder.addButton({ title: "detach light handle" }).on("click", () => {
            this._lightTransform.detach();
            if (this._lightTransformHelper) this._lightTransformHelper.visible = false;
            this._activeLightRig = null;
            this._activeLightHandleKind = null;
        });
        this._initDirectionalLightGui(folder, "Key", "key", this._config.lights.key, onChange);
        this._initDirectionalLightGui(folder, "Fill", "fill", this._config.lights.fill, onChange);
        this._initDirectionalLightGui(folder, "Rim", "rim", this._config.lights.rim, onChange);
        this._initDirectionalLightGui(folder, "Back", "back", this._config.lights.back, onChange);
        addConfigDescriptionList({
            folder,
            expanded: false,
            items: [
                {
                    name: "studio rig",
                    desc: "Четыре направленных источника вокруг модели: key/fill/rim/back. Позиция и target нужны для проверки глаз, стекла, bump и мокрого блика.",
                },
                {
                    name: "helpers",
                    desc: "Включает DirectionalLightHelper и draggable handles: зелёный источник, синий target. Клик по сфере выделяет её TransformControls.",
                },
                {
                    name: "shift drag",
                    desc: "Если двигать зелёный source handle с Shift, синий target едет вместе, сохраняя направление света относительно модели.",
                },
            ],
        });
    }

    private _initDirectionalLightGui(parent: FolderApi, title: string, id: StudioLightId, config: HeroLabLightConfig, onChange: () => void) {
        const folder = parent.addFolder({
            title,
            expanded: false,
        });
        addConfigResetButton({
            folder,
            target: config as unknown as Record<string, any>,
            getDefaults: () => createHeroLabDefaults().lights[id] as unknown as Record<string, any>,
            tooltip: `Reset ${title} light`,
            onReset: () => this._afterLightConfigReset(),
        });
        folder.addInput(config, "enabled", { label: "on" }).on("change", onChange);
        addConfigEnableBinding({ folder, model: config as unknown as Record<string, any>, key: "enabled", onChange, tooltip: `${title} light` });
        folder.addInput(config, "color", { label: "color" }).on("change", onChange);
        folder.addInput(config, "intensity", { label: "intensity", min: 0, max: 8, step: 0.01 }).on("change", onChange);
        folder.addInput(config, "position", { label: "pos", step: 0.01 }).on("change", onChange);
        folder.addInput(config, "target", { label: "target", step: 0.01 }).on("change", onChange);
    }

    private _afterLightConfigReset() {
        normalizeHeroLabConfig(this._config);
        this._lightTransform.detach();
        if (this._lightTransformHelper) this._lightTransformHelper.visible = false;
        this._activeLightRig = null;
        this._activeLightHandleKind = null;
        this._saveConfig();
        this._applySceneConfig();
        options.gui?.refresh?.();
    }

    private _rebuildAnimationGui() {
        if (this._animationRebuildTimer != null) {
            window.clearTimeout(this._animationRebuildTimer);
            this._animationRebuildTimer = null;
        }
        this._animationFolder?.dispose();
        if (!this._studioToolsFolder) return;
        const asset = getHeroLabAsset(this._config.selectedAssetId);

        const folder = this._animationFolder = this._studioToolsFolder.addFolder({
            title: "Animation",
            expanded: true,
        });
        const onConfigChange = () => {
            this._saveConfig();
            this._playCurrentClip(false);
        };
        if (asset.profile) {
            folder.addInput(this._config, "role", {
                label: "role",
                options: this._makeRoleOptions(),
            }).on("change", () => {
                const clip = this._resolveClipForRole(this._config.role);
                if (clip) this._config.clip = clip;
                this._config.loop = this._shouldLoopStudioClip(this._config.clip);
                this._saveConfig();
                this._playCurrentClip(true);
                this._scheduleRebuildAnimationGui();
            });
        } else {
            this._config.role = "raw";
        }
        folder.addInput(this._config, "clip", {
            label: "clip",
            options: this._makeClipOptions(),
        }).on("change", () => {
            if (asset.profile) {
                this._config.role = this._resolveRoleForClip(asset, this._config.clip);
            }
            this._config.loop = this._shouldLoopStudioClip(this._config.clip);
            this._saveConfig();
            this._playCurrentClip(true);
            if (asset.profile) this._scheduleRebuildAnimationGui();
        });
        folder.addInput(this._config, "loop", { label: "loop" }).on("change", () => {
            this._saveConfig();
            this._playCurrentClip(true);
        });
        folder.addInput(this._config, "resetOnPlay", { label: "reset" }).on("change", onConfigChange);
        folder.addInput(this._config, "paused", { label: "paused" }).on("change", () => {
            this._saveConfig();
            if (this._config.paused) {
                this._seekClip(this._config.scrub01);
            } else {
                this._playCurrentClip(false);
            }
        });
        folder.addInput(this._config, "fade", { label: "fade", min: 0.01, max: 3, step: 0.01 }).on("change", onConfigChange);
        folder.addInput(this._config, "timeScale", { label: "time_scale", min: 0.01, max: 4, step: 0.01 }).on("change", () => {
            this._model.setActionTimeScale(this._config.timeScale);
            this._saveConfig();
        });
        folder.addInput(this._config, "scrub01", { label: "scrub", min: 0, max: 1, step: 0.001 }).on("change", () => {
            this._config.paused = true;
            this._seekClip(this._config.scrub01);
            this._saveConfig();
        });
        folder.addButton({ title: "play" }).on("click", () => {
            this._config.paused = false;
            this._playCurrentClip(true);
            this._saveConfig();
        });
        folder.addButton({ title: "restart" }).on("click", () => {
            this._config.scrub01 = 0;
            this._config.paused = false;
            this._playCurrentClip(true);
            this._saveConfig();
        });
        addConfigDescriptionList({
            folder,
            expanded: false,
            model: this._runtime,
            monitors: [
                { key: "active_clip", label: "clip" },
                { key: "clip_t", label: "clip_t", format: (v: number) => Number(v || 0).toFixed(2) },
                { key: "clip_len", label: "clip_len", format: (v: number) => Number(v || 0).toFixed(2) },
            ],
            items: HERO_LAB_ANIMATION_INFO,
        });
        this._addHeroLabConfigReset(
            folder,
            ["role", "clip", "loop", "resetOnPlay", "paused", "fade", "timeScale", "scrub01"],
            "Reset Animation",
            () => {
                this._playCurrentClip(true);
                this._scheduleRebuildAnimationGui();
            },
        );
    }

    private _loadSelectedAsset(loadOptions: LoadSelectedAssetOptions = {}) {
        if (this._config.mode !== "studio") return;
        const asset = getHeroLabAsset(this._config.selectedAssetId);
        const token = ++this._loadToken;
        const cached = !!(AssetLoader_sf.assets as any)[asset.assetName];
        const hasVisibleFallback = !!this._loadedStudioAssetId;
        if (!hasVisibleFallback) this._disposeMaterialDetails();
        this._fitAfterCurrentLoad = loadOptions.fitAfterLoad ?? this._config.fitOnLoad;
        this._loadingStartedAt = performance.now();
        if (!hasVisibleFallback) {
            this._sourceScene = null;
            this._sourceAnimations = [];
        }
        this._ensureAnimationAutoRun();
        this._runtime.status = `loading ${asset.id}`;
        this._runtime.asset = asset.id;
        this._runtime.kind = asset.kind;
        this._runtime.load_ms = 0;
        this._runtime.load_source = cached ? "cached" : "network";
        this._runtime.clip_count = 0;
        this._runtime.mesh_count = 0;
        this._runtime.material_count = 0;
        this._runtime.triangles = 0;
        this._runtime.active_clip = "";
        this._runtime.clip_t = 0;
        this._runtime.clip_len = 0;
        this._runtime.bounds_w = 0;
        this._runtime.bounds_h = 0;
        this._runtime.bounds_d = 0;
        this._runtime.warning = "";
        this._bounds.makeEmpty();
        this._boundsHelper.visible = false;
        // Старая Studio-модель остаётся видимой до атомарной замены новой.
        // Так network load или ошибка asset-а не оставляют пустую сцену.
        this._model.root.visible = hasVisibleFallback;
        if (this._studioFolder) this._studioFolder.disabled = true;
        if (this._studioToolsFolder) this._studioToolsFolder.disabled = true;
        this._setLoadingOverlay(true);
        this._syncInfo();

        this._activeAssetId = asset.id;
        options.useCharacterConfig(asset.id, asset.configSeed ?? {});
        this._upgradeLegacyCharacterMountSeed(asset);
        this._loadVisualConfig(asset);
        this._rebuildVisualGui();
        options.gui?.refresh?.();

        const promise = asset.kind === "creature"
            ? AssetLoader_sf.loadCreatureModel(asset.assetName)
            : AssetLoader_sf.loadCharacter(asset.id);

        promise
            .then((gltf: any) => {
                if (token !== this._loadToken) return;
                this._runtime.load_ms = performance.now() - this._loadingStartedAt;
                this._attachLoadedAsset(asset, gltf);
            })
            .catch((error) => {
                if (token !== this._loadToken) return;
                this._runtime.status = "load failed";
                this._runtime.warning = `${error?.message ?? error}`;
                this._setLoadingOverlay(false);
                this._restoreStudioFallbackAfterLoadFailure();
                console.error(`[HeroLab] failed to load ${asset.id}`, error);
                this._syncInfo();
            });
    }

    private _scheduleLoadSelectedAsset(loadOptions: LoadSelectedAssetOptions = {}) {
        if (this._reloadTimer != null) {
            window.clearTimeout(this._reloadTimer);
        }
        this._reloadTimer = window.setTimeout(() => {
            this._reloadTimer = null;
            this._loadSelectedAsset(loadOptions);
        }, 0);
    }

    private _scheduleRebuildAnimationGui() {
        if (this._animationRebuildTimer != null) {
            window.clearTimeout(this._animationRebuildTimer);
        }
        this._animationRebuildTimer = window.setTimeout(() => {
            this._animationRebuildTimer = null;
            this._rebuildAnimationGui();
        }, 0);
    }

    private _scheduleRebuildVisualGui() {
        if (this._visualRebuildTimer != null) {
            window.clearTimeout(this._visualRebuildTimer);
        }
        this._visualRebuildTimer = window.setTimeout(() => {
            this._visualRebuildTimer = null;
            this._rebuildVisualGui();
        }, 0);
    }

    private _attachLoadedAsset(asset: HeroLabAssetProfile, gltf: any) {
        if (this._config.mode !== "studio" || this._config.selectedAssetId !== asset.id) return;
        const scene = gltf?.scene;
        if (!scene) {
            this._runtime.status = "missing scene";
            this._runtime.warning = "gltf.scene is empty";
            this._setLoadingOverlay(false);
            this._restoreStudioFallbackAfterLoadFailure();
            return;
        }

        const clonedScene = this._cloneScene(scene);
        this._sourceScene = clonedScene;
        this._sourceAnimations = Array.isArray(gltf?.animations) ? gltf.animations : [];
        this._applyVisualProfile(asset);

        const modelObject = {
            ...gltf,
            scene: clonedScene,
            animations: this._sourceAnimations,
            userData: gltf.userData,
        };
        // Character-scoped mount применяется атомарно вместе с новой scene.
        this._model.loadConfigFromOptions();
        this._model.load(modelObject);
        this._loadedStudioAssetId = asset.id;
        this._model.root.visible = true;
        this._attachMaterialDetails(asset, modelObject);
        this._applyMaterialSettings();
        this._collectSceneStats(clonedScene);

        const clip = this._resolveClipForCurrentState(asset);
        this._config.clip = clip;
        this._config.role = this._resolveRoleForClip(asset, clip);
        this._ensureAnimationAutoRun();
        this._runtime.status = "ready";
        this._runtime.clip_count = this._sourceAnimations.length;
        this._setLoadingOverlay(false);
        this._saveConfig();
        this._rebuildAnimationGui();
        this._playCurrentClip(true);
        this._syncBounds(true);
        this._scaleCalibration.refresh();
        if (this._fitAfterCurrentLoad) {
            window.setTimeout(() => {
                if (this._config.mode === "studio" && this._loadedStudioAssetId === asset.id) {
                    this._fitCameraToModel();
                }
            }, 0);
        }
        this._syncModePresentation();
        this._syncInfo();
    }

    private _restoreStudioFallbackAfterLoadFailure() {
        const fallbackId = this._loadedStudioAssetId;
        if (!fallbackId) {
            this._model.root.visible = false;
            if (this._studioFolder) this._studioFolder.disabled = false;
            if (this._studioToolsFolder) this._studioToolsFolder.disabled = false;
            return;
        }
        const warning = this._runtime.warning;
        const fallback = getHeroLabAsset(fallbackId);
        this._config.selectedAssetId = fallback.id;
        this._activeAssetId = fallback.id;
        options.useCharacterConfig(fallback.id, fallback.configSeed ?? {});
        this._loadVisualConfig(fallback);
        this._runtime.status = "ready · previous asset restored";
        this._runtime.asset = fallback.id;
        this._runtime.kind = fallback.kind;
        this._runtime.warning = warning;
        this._model.root.visible = true;
        this._collectSceneStats(this._sourceScene);
        this._syncBounds(true);
        this._scaleCalibration.refresh();
        this._rebuildVisualGui();
        this._syncModePresentation();
        this._saveConfig();
        options.gui?.refresh?.();
    }

    private _cloneScene(source: THREE.Object3D) {
        try {
            const cloned = cloneSkeleton(source);
            this._cloneSceneResources(cloned);
            return cloned;
        } catch (error) {
            console.warn("[HeroLab] SkeletonUtils.clone failed, fallback to Object3D.clone", error);
            this._runtime.warning = "Skeleton clone fallback";
            const cloned = source.clone(true);
            this._cloneSceneResources(cloned);
            return cloned;
        }
    }

    private _cloneSceneResources(root: THREE.Object3D) {
        root.traverse((child: any) => {
            if (child.geometry?.clone) {
                child.geometry = child.geometry.clone();
                child.geometry.userData = {
                    ...(child.geometry.userData || {}),
                    heroLabCloned: true,
                };
            }
            if (Array.isArray(child.material)) {
                child.material = child.material.map((material: THREE.Material) => material?.clone ? material.clone() : material);
            } else if (child.material?.clone) {
                child.material = child.material.clone();
            }
        });
    }

    private _loadVisualConfig(asset: HeroLabAssetProfile) {
        this._visualConfig = normalizeHeroLabVisualConfig(
            options.Read(HERO_LAB_VISUAL_CONFIG_KEY, createHeroLabVisualDefaults(asset.id), true),
            asset.id,
        );
        options.Set(HERO_LAB_VISUAL_CONFIG_KEY, this._visualConfig);
    }

    private _saveVisualConfig() {
        this._visualConfig = normalizeHeroLabVisualConfig(this._visualConfig, this._visualConfig.assetId);
        options.Set(HERO_LAB_VISUAL_CONFIG_KEY, this._visualConfig);
    }

    private _applyVisualProfile(asset = getHeroLabAsset(this._config.selectedAssetId)) {
        if (!this._sourceScene) {
            this._visualRuntime = createHeroLabVisualRuntime();
        } else {
            this._visualRuntime = applyHeroLabVisualProfile(asset, this._sourceScene, this._visualConfig);
        }
        this._runtime.visual_profile = this._visualRuntime.profile;
        this._runtime.visual_patches = this._visualRuntime.material_patches;
        this._runtime.uv0_meshes = this._visualRuntime.uv0_meshes;
        this._runtime.uv2_meshes = this._visualRuntime.uv2_meshes;
        this._runtime.uv2_generated = this._visualRuntime.uv2_generated;
        this._runtime.uv2_targets = this._visualRuntime.uv2_targets;
        this._runtime.uv2_status = this._visualRuntime.uv2_status;
    }

    private _attachMaterialDetails(asset: HeroLabAssetProfile, object: any) {
        this._disposeMaterialDetails();
        this._materialDetails = createHeroLabMaterialDetails(asset);
        this._materialDetailsAssetId = asset.id;
        this._materialDetailsObject = (object?.scene ?? object) as THREE.Object3D | null;
        this._materialDetails.setRenderer?.(this._renderer);
        this._materialDetails.setAfterRefresh?.(() => this._afterMaterialDetailsRefresh());
        this._materialDetails.attach(asset, object);
        this._syncMaterialRuntime();
        this._rebuildMaterialDetailsGui();
        if (this._characterMaterialsFolder) {
            this._characterMaterialsFolder.hidden = false;
            this._characterMaterialsFolder.disabled = false;
        }
    }

    private _disposeMaterialDetails() {
        this._materialDetails?.dispose();
        this._materialDetails = null;
        this._materialDetailsAssetId = "";
        this._materialDetailsObject = null;
        this._materialRuntime = createHeroLabMaterialDetailsRuntime();
        this._syncMaterialRuntime();
        this._rebuildMaterialDetailsGui();
        if (this._characterMaterialsFolder) {
            this._characterMaterialsFolder.hidden = true;
            this._characterMaterialsFolder.disabled = true;
        }
    }

    private _afterMaterialDetailsRefresh() {
        this._syncMaterialRuntime();
        // Material refresh in Motion belongs only to the published production
        // visual root. Do not touch the hidden Studio mixer/runtime: Hero keeps
        // owning its active action and camera without a synthetic resume.
        if (this._config.mode === "studio" && !this._config.paused) {
            this._model.resumeActiveAction(this._config.loop, this._config.timeScale, this._config.clip);
            this._syncActionRuntime();
        }
        this._syncInfo();
    }

    private _ensureAnimationAutoRun() {
        this._config.loop = this._shouldLoopStudioClip(this._config.clip);
        this._config.paused = false;
    }

    private _shouldLoopStudioClip(clip: string) {
        const profile = getHeroLabAsset(this._config.selectedAssetId).profile?.animations;
        return profile
            ? shouldLoopCharacterAnimationClip(profile, clip, true)
            : true;
    }

    private _syncMaterialRuntime() {
        this._materialRuntime = this._materialDetails?.runtime ?? createHeroLabMaterialDetailsRuntime();
        this._runtime.material_profile = this._materialRuntime.profile;
        this._runtime.material_mode = this._materialRuntime.mode;
        this._runtime.material_targets = this._materialRuntime.targets;
        this._runtime.material_maps = this._materialRuntime.maps;
        this._runtime.material_shader = this._materialRuntime.shader_key;
        if (this._materialRuntime.warning) {
            this._runtime.warning = this._materialRuntime.warning;
        }
    }

    private _playCurrentClip(reset: boolean) {
        const clip = this._config.clip || this._sourceAnimations[0]?.name || "";
        this._config.clip = clip;
        if (!clip) return;
        this._model.setAction(
            clip,
            this._config.fade,
            reset || this._config.resetOnPlay,
            this._config.loop,
        );
        this._model.setActionTimeScale(this._config.timeScale);
        if (this._config.paused) {
            this._seekClip(this._config.scrub01);
        }
        this._syncActionRuntime();
    }

    private _seekClip(t01: number) {
        const state = this._model.getActionState();
        if (!state || !this._model.mixer) return;
        this._model.mixer.setTime(Math.max(0, Math.min(1, t01)) * Math.max(0.0001, state.duration));
        this._syncActionRuntime();
    }

    private _applySceneConfig() {
        normalizeHeroLabConfig(this._config);
        const motion = this._config.mode === "motion";
        this._scene.background = new THREE.Color(this._config.background);
        (this._floor.material as THREE.MeshStandardMaterial).color.set(this._config.floorColor);
        this._floor.visible = this._config.showFloor;
        this._grid.visible = this._config.showGrid;
        this._floor.scale.setScalar(this._config.floorRadius / FLOOR_BASE_RADIUS);
        this._grid.scale.setScalar(this._config.gridSize / GRID_BASE_SIZE);
        this._syncLabFloorPlacement();
        this._boundsHelper.visible = !motion && this._config.showBounds && !this._bounds.isEmpty();
        this._motionBoundsHelper.visible = motion && this._config.showBounds && this._motionVisualReady;
        if (this._boundsDebugFolder) {
            this._boundsDebugFolder.hidden = false;
            this._boundsDebugFolder.disabled = false;
        }
        this._renderer.toneMappingExposure = this._config.exposure;
        this._ambient.intensity = this._config.lights.ambient;
        this._hemi.intensity = this._config.lights.hemi;
        this._lightRigs.forEach((rig) => this._syncStudioLightRig(rig));
        this._syncInfo();
    }

    private _syncStudioLightRig(rig: StudioLightRig) {
        const config = this._getLightConfig(rig.id);
        rig.light.visible = config.enabled;
        rig.light.color.set(config.color);
        rig.light.intensity = config.intensity;
        rig.light.position.set(config.position.x, config.position.y, config.position.z);
        rig.target.position.set(config.target.x, config.target.y, config.target.z);
        rig.target.updateMatrixWorld(true);
        rig.light.target = rig.target;
        rig.light.updateMatrixWorld(true);

        const visible = this._config.mode === "studio" && this._config.lights.helpers && config.enabled;
        rig.helper.visible = visible;
        rig.helper.update();
        rig.sourceHandle.visible = visible;
        rig.targetHandle.visible = visible;
        rig.line.visible = visible;
        rig.sourceHandle.position.copy(rig.light.position);
        rig.targetHandle.position.copy(rig.target.position);
        this._syncStudioLightLine(rig);
        this._syncStudioLightHandleScale(rig);
        if (this._activeLightRig === rig && this._lightTransformHelper) {
            this._lightTransformHelper.visible = visible;
            if (!visible) {
                this._lightTransform.detach();
                this._activeLightRig = null;
                this._activeLightHandleKind = null;
            }
        }
    }

    private _getLightConfig(id: StudioLightId): HeroLabLightConfig {
        return this._config.lights[id];
    }

    private _syncStudioLightLine(rig: StudioLightRig) {
        const position = rig.line.geometry.getAttribute("position") as THREE.BufferAttribute;
        position.setXYZ(0, rig.sourceHandle.position.x, rig.sourceHandle.position.y, rig.sourceHandle.position.z);
        position.setXYZ(1, rig.targetHandle.position.x, rig.targetHandle.position.y, rig.targetHandle.position.z);
        position.needsUpdate = true;
        rig.line.geometry.computeBoundingSphere();
    }

    private _syncStudioLightHandleScale(rig: StudioLightRig) {
        [rig.sourceHandle, rig.targetHandle].forEach((handle) => {
            handle.getWorldPosition(this._lightHandleTmp);
            const distance = this._lightHandleTmp.distanceTo(this._camera.position);
            const scale = Math.max(0.035, Math.min(0.18, distance * 0.018));
            handle.scale.setScalar(scale);
        });
        this._lightTransform.setSize(Math.max(0.55, Math.min(0.95, this._camera.position.length() * 0.08)));
    }

    private _applyMaterialSettings() {
        const root = this._sourceScene;
        if (!root) return;
        const conf = this._config.material;
        const productionDetailsActive = this._materialRuntime.profile !== "source";
        root.traverse((child: any) => {
            if (!child?.material) return;
            const materials = Array.isArray(child.material) ? child.material : [child.material];
            materials.forEach((material: THREE.Material) => {
                const m = material as any;
                if (productionDetailsActive) {
                    // Cheetah owns separate Body/Fur wireframe switches in its
                    // character-scoped material profile. The legacy global
                    // preview switch remains the fallback for older profiles.
                    if (this._materialRuntime.profile !== "cheetah" && "wireframe" in m) {
                        m.wireframe = conf.wireframe;
                    }
                    material.needsUpdate = true;
                    return;
                }
                if (!this._materialSnapshots.has(material)) {
                    this._materialSnapshots.set(material, {
                        roughness: m.roughness,
                        metalness: m.metalness,
                        envMapIntensity: m.envMapIntensity,
                        emissiveIntensity: m.emissiveIntensity,
                    });
                }
                const snapshot = this._materialSnapshots.get(material) ?? {};
                if ((material as any).userData?.heroLabPreserveSide) {
                    material.side = (material as any).userData.heroLabProfileSide ?? material.side;
                } else {
                    material.side = conf.doubleSide ? THREE.DoubleSide : THREE.FrontSide;
                }
                if ("wireframe" in m) m.wireframe = conf.wireframe;
                if (typeof snapshot.roughness === "number") {
                    m.roughness = Math.max(0, Math.min(1, snapshot.roughness * conf.roughnessMul));
                }
                if (typeof snapshot.metalness === "number") {
                    m.metalness = Math.max(0, Math.min(1, snapshot.metalness + conf.metalnessAdd));
                }
                if (typeof snapshot.envMapIntensity === "number") {
                    m.envMapIntensity = snapshot.envMapIntensity * conf.envIntensity;
                } else if ("envMapIntensity" in m) {
                    m.envMapIntensity = conf.envIntensity;
                }
                if (typeof snapshot.emissiveIntensity === "number") {
                    m.emissiveIntensity = snapshot.emissiveIntensity * conf.emissiveIntensity;
                }
                material.needsUpdate = true;
            });
        });
    }

    private _collectSceneStats(scene: THREE.Object3D | null) {
        const materials = new Set<THREE.Material>();
        let meshes = 0;
        let triangles = 0;
        scene?.traverse((child: any) => {
            if (child?.isMesh || child?.isSkinnedMesh) {
                meshes++;
                const geometry = child.geometry as THREE.BufferGeometry | undefined;
                if (geometry?.index) {
                    triangles += Math.floor(geometry.index.count / 3);
                } else if (geometry?.attributes?.position) {
                    triangles += Math.floor(geometry.attributes.position.count / 3);
                }
            }
            if (child?.material) {
                const list = Array.isArray(child.material) ? child.material : [child.material];
                list.forEach((material: THREE.Material) => materials.add(material));
            }
        });
        this._runtime.mesh_count = meshes;
        this._runtime.material_count = materials.size;
        this._runtime.triangles = triangles;
    }

    private _syncBounds(force = false) {
        const ok = this._model.getMountedWorldBounds(this._bounds);
        if (!ok) {
            this._boundsHelper.visible = false;
            return;
        }
        this._bounds.getSize(this._boundsSize);
        this._runtime.bounds_w = this._boundsSize.x;
        this._runtime.bounds_h = this._boundsSize.y;
        this._runtime.bounds_d = this._boundsSize.z;
        this._syncLabFloorPlacement();
        this._boundsHelper.visible = this._config.mode === "studio" && this._config.showBounds;
        if (force) {
            this._boundsHelper.updateMatrixWorld(true);
        }
    }

    private _syncLabFloorPlacement() {
        const y = this._resolveLabSurfaceY();
        this._floor.position.y = y;
        this._grid.position.y = y;
        this._motionWorld.setSurfaceY(y);
        this._runtime.surface_provider = `flat Y=${y.toFixed(2)}`;
    }

    private _resolveLabSurfaceY() {
        if (this._config.floorMode === "manual_zero") return 0;
        if (
            this._config.mode === "studio"
            && this._config.floorMode === "below_model"
            && !this._bounds.isEmpty()
        ) {
            return this._bounds.min.y - this._config.floorOffset;
        }
        // `below_model` не имеет устойчивого смысла для движущегося actor:
        // в Motion он безопасно совпадает с world zero, а `manual` использует floorY.
        if (this._config.floorMode === "below_model") return 0;
        return this._config.floorY;
    }

    private _fitCameraToModel() {
        this._syncBounds(true);
        if (this._bounds.isEmpty()) return;

        this._bounds.getSize(this._boundsSize);
        this._bounds.getCenter(this._boundsCenter);
        const radius = Math.max(0.25, this._boundsSize.length() * 0.5);
        const distance = radius / Math.sin(THREE.MathUtils.degToRad(this._camera.fov * 0.5));
        this._cameraDirection.copy(this._camera.position).sub(this._controls.target);
        if (this._cameraDirection.lengthSq() < 1e-8) {
            this._cameraDirection.set(0.35, 0.22, 1);
        }
        this._cameraDirection.normalize();
        this._camera.position.copy(this._boundsCenter).addScaledVector(
            this._cameraDirection,
            distance * HERO_LAB_CAMERA_FRAME_MARGIN,
        );
        this._camera.near = Math.max(0.001, distance / 200);
        this._camera.far = Math.max(50, distance * 8);
        this._camera.updateProjectionMatrix();
        this._controls.target.copy(this._boundsCenter);
        this._controls.update();
        this._controls.rememberOrbitState(this._camera);
    }

    private _makeAssetOptions() {
        const options: Record<string, string> = {};
        Object.values(HERO_LAB_ASSETS).forEach((asset) => {
            const prefix = asset.kind === "creature" ? "creature" : "hero";
            options[`${prefix}: ${asset.label}`] = asset.id;
        });
        return options;
    }

    private _makeRoleOptions() {
        const asset = getHeroLabAsset(this._config.selectedAssetId);
        const roles = asset.profile ? Object.keys(asset.profile.animations.roleMap) : [];
        const out: Record<string, string> = {};
        if (roles.length) {
            roles.forEach((role) => {
                out[role] = role;
            });
        } else {
            out.raw = "raw";
        }
        return out;
    }

    private _makeClipOptions() {
        const out: Record<string, string> = {};
        this._sourceAnimations.forEach((clip) => {
            out[`${clip.name} · ${clip.duration.toFixed(2)}s`] = clip.name;
        });
        if (!Object.keys(out).length) {
            out["no clips"] = "";
        }
        return out;
    }

    private _resolveClipForCurrentState(asset: HeroLabAssetProfile) {
        if (this._config.clip && this._sourceAnimations.some((clip) => clip.name === this._config.clip)) {
            return this._config.clip;
        }
        const byRole = this._resolveClipForRole(this._config.role || asset.profile?.animations.defaultRole || "idle");
        if (byRole) return byRole;
        return this._sourceAnimations[0]?.name ?? "";
    }

    private _resolveClipForRole(role: string) {
        const asset = getHeroLabAsset(this._config.selectedAssetId);
        const roleMap = asset.profile?.animations.roleMap as Record<string, string[] | undefined> | undefined;
        const byRole = roleMap?.[role]?.find((name) => this._sourceAnimations.some((clip) => clip.name === name));
        if (byRole) return byRole;
        const defaultRole = asset.profile?.animations.defaultRole;
        const byDefault = defaultRole
            ? roleMap?.[defaultRole]?.find((name) => this._sourceAnimations.some((clip) => clip.name === name))
            : "";
        if (byDefault) return byDefault;
        return this._sourceAnimations[0]?.name ?? "";
    }

    private _resolveRoleForClip(asset: HeroLabAssetProfile, clipName: string) {
        const animations = asset.profile?.animations;
        const roleMap = animations?.roleMap as Record<string, string[] | undefined> | undefined;
        if (!roleMap) return "raw";
        const found = Object.entries(roleMap).find(([, clips]) => clips?.includes(clipName));
        if (found) return found[0];
        const transition = animations?.transitions?.find((item) => item.clips.includes(clipName));
        if (transition) {
            return Array.isArray(transition.to)
                ? transition.to[0] ?? animations.defaultRole
                : transition.to;
        }
        return animations?.defaultRole ?? "raw";
    }

    private _syncActionRuntime() {
        const state = this._model.getActionState();
        this._runtime.active_clip = state?.name ?? "";
        this._runtime.clip_t = state?.time ?? 0;
        this._runtime.clip_len = state?.duration ?? 0;
        if (state?.duration) {
            this._config.scrub01 = Math.max(0, Math.min(1, state.time / state.duration));
        }
    }

    /**
     * Lab-only visual adapter. Hero остаётся production-owner, а лаборатория
     * измеряет только опубликованные render meshes без записи в model scale.
     */
    private _captureMotionVisualBounds(
        hero: Hero,
        waitForVisualChange = false,
        previousVisual: THREE.Object3D | null = null,
    ) {
        const meshes = hero.getSpiritSurfaceMeshes(this._motionVisualMeshes);
        const visualObject = meshes[0] ?? null;
        if (!visualObject || (waitForVisualChange && visualObject === previousVisual)) {
            return false;
        }

        hero.updateWorldMatrix(true, true);
        this._motionVisualWorldBounds.makeEmpty();
        meshes.forEach((mesh) => {
            this._motionVisualMeshBounds.setFromObject(mesh);
            if (!this._motionVisualMeshBounds.isEmpty()) {
                this._motionVisualWorldBounds.union(this._motionVisualMeshBounds);
            }
        });
        if (this._motionVisualWorldBounds.isEmpty()) return false;

        this._motionVisualWorldBounds.getSize(this._motionVisualBoundsSize);
        if (
            !(this._motionVisualBoundsSize.x > 0)
            || !(this._motionVisualBoundsSize.y > 0)
            || !(this._motionVisualBoundsSize.z > 0)
        ) {
            return false;
        }

        this._motionVisualBounds.copy(this._motionVisualWorldBounds);
        this._motionVisualBounds.min.sub(hero.posHero);
        this._motionVisualBounds.max.sub(hero.posHero);
        this._motionVisualBounds.getCenter(this._motionVisualAnchorOffset);
        this._motionVisualRadius = Math.max(0.001, this._motionVisualBoundsSize.length() * 0.5);
        this._motionVisualObject = visualObject;
        this._motionVisualReady = true;
        this._syncMotionCameraClipPlanes(hero);
        return true;
    }

    /**
     * Hero Lab одновременно обслуживает Bird и 60-unit Whale. Фиксированные
     * near/far Base camera режут либо нос большой модели, либо её хвост. Это
     * только projection-композиция лаборатории: scale героя и gameplay-физика
     * остаются в канонических world units.
     */
    private _syncMotionCameraClipPlanes(hero: Hero) {
        if (!this._motionVisualReady) return;
        this._motionClipCenter.copy(hero.posHero).add(this._motionVisualAnchorOffset);
        const distance = this._camera.position.distanceTo(this._motionClipCenter);
        const radius = Math.max(0.001, this._motionVisualRadius);
        const nearestSurface = Math.max(0.001, distance - radius);
        const near = Math.max(0.001, Math.min(0.05, nearestSurface / 100));
        const far = Math.max(100, distance + radius * 3);
        if (
            Math.abs(near - this._motionClipNear) <= 0.0001
            && Math.abs(far - this._motionClipFar) <= Math.max(0.01, far * 0.002)
        ) {
            return;
        }
        this._motionClipNear = near;
        this._motionClipFar = far;
        this._camera.near = near;
        this._camera.far = far;
        this._camera.updateProjectionMatrix();
    }

    private _syncMotionMaterialDetails(hero: Hero) {
        const asset = getHeroLabAsset(this._config.selectedAssetId);
        const visualRoot = hero.getVisualRoot();
        if (!visualRoot) return;
        if (
            this._materialDetailsAssetId === asset.id
            && this._materialDetailsObject === visualRoot
        ) return;
        this._attachMaterialDetails(asset, visualRoot);
    }

    private _requestMotionCameraFrame(waitForVisualChange: boolean) {
        this._motionFrameRequested = true;
        this._motionFrameWaitForVisualChange = waitForVisualChange;
        this._motionFramePreviousVisual = waitForVisualChange ? this._motionVisualObject : null;
        this._motionFrameRequestedAtMs = performance.now();
    }

    private _serviceMotionCameraFrame() {
        if (!this._motionFrameRequested) return false;
        const hero = this._motionHero;
        if (!hero || !this._captureMotionVisualBounds(
            hero,
            this._motionFrameWaitForVisualChange,
            this._motionFramePreviousVisual,
        )) {
            // Тяжёлый GLTF не должен проигрывать камере только из-за
            // низкого FPS: timeout измеряется wall-clock, а не кадрами.
            if (performance.now() - this._motionFrameRequestedAtMs > 60_000) {
                this._motionFrameRequested = false;
                this._motionFrameWaitForVisualChange = false;
                this._motionFramePreviousVisual = null;
                this._runtime.motion = `hero ${this._config.selectedAssetId} · visual unavailable`;
                this._runtime.warning = "Character visual bounds are unavailable; camera kept its previous frame";
            }
            return false;
        }

        this._motionFrameRequested = false;
        this._motionFrameWaitForVisualChange = false;
        this._motionFramePreviousVisual = null;
        this._motionFrameRequestedAtMs = 0;
        this._syncMotionMaterialDetails(hero);
        this._runtime.motion = `hero ${this._config.selectedAssetId} · ready`;
        this._scaleCalibration.refresh();
        if (this._cameraOwnership.viewCamera !== "development") {
            this._motionDevelopmentFrameDeferred = true;
            return true;
        }
        return this._frameDevelopmentCameraToMotionHero(false);
    }

    private _frameDevelopmentCameraToMotionHero(refreshBounds = true) {
        const hero = this._motionHero;
        if (!hero) return false;
        if (refreshBounds && !this._captureMotionVisualBounds(hero)) return false;
        if (!this._motionVisualReady) return false;
        if (this._cameraOwnership.viewCamera !== "development") {
            this._motionDevelopmentFrameDeferred = true;
            return false;
        }

        const framed = this.resetDevelopmentCameraToActor();
        if (!framed) return false;
        const distance = this.getDevelopmentCameraResetDistance();
        this._camera.near = Math.max(0.001, distance / 500);
        this._camera.far = Math.max(50, distance * 20);
        this._camera.updateProjectionMatrix();
        this._motionDevelopmentFrameDeferred = false;
        return true;
    }

    protected override suppressDevelopmentCameraDoubleClick(event: PointerEvent) {
        const lightTransform = this._lightTransform;
        return super.suppressDevelopmentCameraDoubleClick(event)
            || lightTransform?.dragging === true
            || lightTransform?.axis != null;
    }

    protected override resetDevelopmentCameraFromDoubleClick() {
        if (this._motionHero) this._captureMotionVisualBounds(this._motionHero);
        else this._syncBounds(true);
        return this._cameraCoordinator.resetDevelopmentCameraToActor();
    }

    protected override getDevelopmentCameraAnchor(out: THREE.Vector3) {
        if (this._motionHero) {
            // Production Observer follows the stable logical actor anchor.
            // Render AABB center changes with animation and can be far from the
            // authored pivot (especially Whale), so it must never become the
            // orbit/follow target in the laboratory either.
            this._motionHero.getCameraDevelopmentObserverAnchor(out);
            return true;
        }
        if (!this._bounds.isEmpty()) {
            this._bounds.getCenter(out);
        } else {
            out.set(0, 0.45, 0);
        }
        return true;
    }

    protected override getDevelopmentCameraUp(out: THREE.Vector3) {
        out.set(0, 1, 0);
        return true;
    }

    protected override getDevelopmentCameraResetDistance() {
        if (this._motionHero && this._motionVisualReady) {
            const verticalHalfFov = THREE.MathUtils.degToRad(this._camera.fov * 0.5);
            const horizontalHalfFov = Math.atan(Math.tan(verticalHalfFov) * Math.max(0.1, this._camera.aspect));
            const limitingHalfFov = Math.max(0.08, Math.min(verticalHalfFov, horizontalHalfFov));
            // Anchor stays at posHero, while the visual sphere may be offset
            // because of an authored model pivot. Inflate only the framing
            // radius; never move the logical Observer target to that AABB.
            const framingRadius = Math.max(
                0.25,
                this._motionVisualRadius + this._motionVisualAnchorOffset.length(),
            );
            return Math.max(
                0.04,
                framingRadius / Math.sin(limitingHalfFov) * HERO_LAB_CAMERA_FRAME_MARGIN,
            );
        }
        if (this._motionHero) {
            const snapshot = this._motionHero.getMapActorSnapshot();
            const radius = Math.max(
                0.25,
                Number(snapshot.boundsRadius) || 0,
                snapshot.boundsExtents.length(),
            );
            const halfFov = THREE.MathUtils.degToRad(this._camera.fov * 0.5);
            return Math.max(0.04, radius / Math.max(0.15, Math.sin(halfFov)) * 1.18);
        }
        if (this._bounds.isEmpty()) return 3.2;
        this._bounds.getSize(this._boundsSize);
        return Math.max(1, this._boundsSize.length() * 1.1);
    }

    protected override onDevelopmentCameraInputCaptureChange(_captured: boolean) {
        this._cameraCoordinator.syncResolved();
    }

    protected override handoffDevelopmentCameraToGameplay(
        camera: THREE.Camera,
        orbitTarget: THREE.Vector3 | null,
    ) {
        return this._cameraCoordinator.handoffToActor(camera, orbitTarget);
    }

    override draw(elapsed = 0, skipAnimation = false) {
        super.draw(elapsed, skipAnimation);
        this._renderHeroCameraPreview();
    }

    protected override beforeMainSceneRender(camera: THREE.Camera) {
        this._reconcileExternalHeroCameraMode();
        this._cameraCoordinator.syncResolved();
        const delta = Math.min(0.1, Math.max(0, Number(this.delta) || 0));
        this._elapsed += delta;

        const hero = this._motionHero;
        if (hero) {
            this._syncMotionCharacterFollow();
            hero.prepareFrame(this._motionWorld, camera, delta);
            // Guard использует ту же высоту, что sampler/mesh/grid, но только
            // при активной solid-surface физике. Field Off остаётся честным
            // pass-through режимом для лабораторного эксперимента.
            if (this._isLabFloorCollisionEnabled(hero)) {
                hero.applyExternalGroundPlane(this._motionWorld.getSurfaceY());
            }
            hero.finishFrame(this._motionWorld, camera, delta);
            this._serviceMotionCameraFrame();
            this._syncMotionBoundsDebug(hero);
            this._scaleCalibration.refresh();
            this._syncMotionSurfaceRuntime(hero);
            camera.updateMatrixWorld(true);
            this._syncMotionCameraClipPlanes(hero);
        } else {
            if (this._config.autoRotate) {
                this._autoYaw += delta * this._config.autoRotateSpeed;
                this._model.setMotionYaw(this._autoYaw);
            }
            if (!this._config.paused) {
                this._model.update(delta);
            }
            this._syncBounds();
            this._syncActionRuntime();
            this._runtime.surface_field = "off";
            this._runtime.surface_boundary = "off";
            this._runtime.grounded = "no actor";
        }
        this._syncHeroCameraPreviewState();
        if (this._runtime.status.startsWith("loading")) {
            this._runtime.load_ms = performance.now() - this._loadingStartedAt;
            this._setLoadingOverlay(true);
        }
        this._lightRigs.forEach((rig) => this._syncStudioLightHandleScale(rig));
        this._syncMaterialRuntime();
        this._materialDetails?.update?.(delta, this._elapsed);
        this._debugHost?.beginFrame();
        this._debugHost?.prepareRender(camera);
        this._syncInfo();
    }

    private _syncMotionSurfaceRuntime(hero: Hero) {
        const field = hero.confHero.field;
        const surface = field.arcade?.surface;
        const fieldEnabled = field.enabled !== false;
        const surfaceEnabled = surface?.enabled !== false;
        const boundaryK = Math.max(0, Number(surface?.boundary_k) || 0);
        const passThroughK = Math.max(0, Number(surface?.pass_through_k) || 0);
        this._runtime.surface_provider = `flat Y=${this._motionWorld.getSurfaceY().toFixed(2)}`;
        this._runtime.surface_field = fieldEnabled
            ? field.world_physics_enabled === false ? "on · world physics off" : "on"
            : "off";
        this._runtime.surface_boundary = fieldEnabled && surfaceEnabled && boundaryK > 0 && passThroughK < 0.999
            ? `on · k ${boundaryK.toFixed(2)}`
            : fieldEnabled && surfaceEnabled
                ? `pass-through · ${passThroughK.toFixed(2)}`
                : "off · pass-through";
        this._runtime.grounded = hero.getMapActorSnapshot().grounded ? "yes" : "no";
    }

    private _isLabFloorCollisionEnabled(hero: Hero) {
        const field = hero.confHero.field;
        const surface = field.arcade?.surface;
        return field.enabled !== false
            && surface?.enabled !== false
            && Math.max(0, Number(surface?.boundary_k) || 0) > 0
            && Math.max(0, Number(surface?.pass_through_k) || 0) < 0.999;
    }

    private _syncMotionBoundsDebug(hero: Hero) {
        if (!this._config.showBounds || !this._motionVisualReady) {
            this._motionBoundsHelper.visible = false;
            return;
        }
        // Bounds D — явно включённый diagnostic mode, поэтому в нём
        // можно пересчитать точный animated world AABB. При D Off обхода
        // render meshes нет.
        this._motionBoundsHelper.visible = this._captureMotionVisualBounds(hero);
        if (!this._motionBoundsHelper.visible) return;
        this._motionBoundsHelper.updateMatrixWorld(true);
    }

    private _syncHeroCameraPreviewState() {
        const hero = this._motionHero;
        const available = hero?.getCameraDebugPreviewCamera() != null;
        this._debugMapDock.syncHeroCameraPreview(
            available,
            available,
            hero ? "Hero Camera preview camera is not ready" : "Motion Hero is not attached",
        );
    }

    private _renderHeroCameraPreview() {
        const previewCamera = this._motionHero?.getCameraDebugPreviewCamera() ?? null;
        if (!previewCamera) return;

        const renderer = this._renderer;
        renderer.getSize(this._previewSize);
        const dockRect = this._debugMapDock.getHeroCameraRect(renderer.domElement);
        if (!dockRect) return;
        const w = Math.max(64, Math.floor(dockRect.width));
        const h = Math.max(48, Math.floor(dockRect.height));
        const x = Math.floor(dockRect.x);
        const y = Math.floor(dockRect.bottom);

        if (Math.abs(previewCamera.aspect - w / h) > 0.001) {
            previewCamera.aspect = w / h;
            previewCamera.updateProjectionMatrix();
        }
        this._debugHost?.prepareRender(previewCamera);

        const prevAutoClear = renderer.autoClear;
        const prevScissorTest = renderer.getScissorTest();
        const prevRenderTarget = renderer.getRenderTarget();
        const prevCubeFace = renderer.getActiveCubeFace();
        const prevMipmapLevel = renderer.getActiveMipmapLevel();
        renderer.getViewport(this._previewViewport);
        renderer.getScissor(this._previewScissor);
        try {
            renderer.autoClear = true;
            renderer.setScissorTest(true);
            renderer.setViewport(x, y, w, h);
            renderer.setScissor(x, y, w, h);
            renderer.render(this._scene, previewCamera);
        } finally {
            renderer.setRenderTarget(prevRenderTarget, prevCubeFace, prevMipmapLevel);
            renderer.setViewport(
                this._previewViewport.x,
                this._previewViewport.y,
                this._previewViewport.z,
                this._previewViewport.w,
            );
            renderer.setScissor(
                this._previewScissor.x,
                this._previewScissor.y,
                this._previewScissor.z,
                this._previewScissor.w,
            );
            renderer.setScissorTest(prevScissorTest);
            renderer.autoClear = prevAutoClear;
        }
    }

    /**
     * Hero Camera GUI остаётся production GUI и может поменять `enable`
     * напрямую. Координатор принимает это изменение и возвращает Base
     * Development Camera вместо зависшего кадра (config-эффекты лаборатории —
     * в onExternalActorViewChange).
     */
    private _reconcileExternalHeroCameraMode() {
        const hero = this._motionHero;
        if (!hero) return;
        this._cameraCoordinator.reconcileExternalActorView(hero.getCameraRuntimeMode() === "game");
    }

    private _applyMode(save: boolean) {
        normalizeHeroLabConfig(this._config);
        this._syncMotionAvailability();
        if (this._config.mode === "motion") {
            const asset = getHeroLabAsset(this._config.selectedAssetId);
            if (!this._motionHero) {
                this._enterMotion();
            } else if (options.getCharacterConfigId(asset.id) !== asset.id) {
                // Смена персонажа внутри Motion: production Hero пересоздаётся
                // с character-scoped конфигом нового персонажа.
                this._disposeMotionHero();
                this._createMotionHero(asset);
            }
        } else if (this._motionHero) {
            this._exitMotion();
        } else if (this._loadedStudioAssetId !== this._config.selectedAssetId) {
            this._loadSelectedAsset({ fitAfterLoad: this._config.fitOnLoad });
        }
        this._syncModePresentation();
        this._applySceneConfig();
        if (save) {
            this._saveConfig();
            options.gui?.refresh?.();
        }
    }

    private _syncMotionAvailability() {
        const isCharacter = getHeroLabAsset(this._config.selectedAssetId).kind === "character";
        if (this._modeBinding) this._modeBinding.disabled = !isCharacter;
        if (!isCharacter) this._runtime.motion = "creature: Motion unavailable";
        else if (!this._motionHero) this._runtime.motion = "off";
        this._featureRegistry?.refresh();
    }

    private _enterMotion() {
        const asset = getHeroLabAsset(this._config.selectedAssetId);
        if (asset.kind !== "character") {
            this._config.mode = "studio";
            this._syncMotionAvailability();
            return;
        }
        if (this._reloadTimer != null) {
            window.clearTimeout(this._reloadTimer);
            this._reloadTimer = null;
        }
        this._loadToken++;
        this._setLoadingOverlay(false);
        this._model.save();
        this._model.root.visible = false;
        this._boundsHelper.visible = false;
        this._disposeMaterialDetails();
        this._createMotionHero(asset);
        this.setCameraOwnership(this._config.motion.view_camera, this._config.motion.input_owner);
        this._syncModePresentation();
        this._applySceneConfig();
    }

    private _exitMotion() {
        this._disposeMotionHero();
        this.setCameraOwnership("development", "inspect");
        const asset = getHeroLabAsset(this._config.selectedAssetId);
        if (this._loadedStudioAssetId === asset.id && this._sourceScene) {
            options.useCharacterConfig(asset.id, asset.configSeed ?? {});
            this._model.loadConfigFromOptions();
            this._model.refresh(true);
            this._model.root.visible = true;
            this._attachMaterialDetails(asset, this._sourceScene);
            this._applyMaterialSettings();
            this._runtime.status = "ready";
            this._runtime.asset = asset.id;
            this._runtime.kind = asset.kind;
            this._syncBounds(true);
            this._scaleCalibration.refresh();
            this._setLoadingOverlay(false);
            this._fitCameraToModel();
        } else {
            this._loadSelectedAsset({ fitAfterLoad: this._config.fitOnLoad });
        }
        this._syncModePresentation();
        this._applySceneConfig();
    }

    private _syncModePresentation() {
        const studio = this._config.mode === "studio";
        if (this._studioFolder) {
            this._studioFolder.hidden = !studio;
            this._studioFolder.disabled = !studio;
        }
        if (this._studioToolsFolder) {
            this._studioToolsFolder.hidden = !studio;
            this._studioToolsFolder.disabled = !studio;
        }
        this._scaleCalibration.setExternalMeasurementSource(
            studio ? null : this._motionScaleMeasurementSource,
        );
        this._scaleCalibration.setPresentationEnabled(true);
        this._model.root.visible = studio && !!this._loadedStudioAssetId;
        this._boundsHelper.visible = studio && this._config.showBounds && !this._bounds.isEmpty();
        if (!studio) {
            this._lightTransform.detach();
            if (this._lightTransformHelper) this._lightTransformHelper.visible = false;
            this._activeLightRig = null;
            this._activeLightHandleKind = null;
        }
        this._lightRigs.forEach((rig) => this._syncStudioLightRig(rig));
        this._featureRegistry?.refresh();
    }

    private _createMotionHero(asset: HeroLabAssetProfile) {
        Hero.guiFolder = null;
        this._upgradeLegacyCharacterMotionSeed(asset);
        this._upgradeLegacyCharacterMountSeed(asset);
        const hero = createHeroByCharacter(asset.id);
        this._motionHero = hero;
        (hero as Hero & { setRenderer?: (renderer: THREE.WebGLRenderer | null) => void; })
            .setRenderer?.(this.webGLRenderer);
        this.mainGroup.add(hero.init(
            this.mainGroup,
            this._canvas,
            this.perspectCamera,
            this.inputRouter,
            this.keyboard,
            this._gameHudRoot,
            this.touchControlsSettings,
            "disabled",
            this.editableTransformHost,
        ));
        // Hero Lab двигает actor над единой настраиваемой аналитической плоскостью.
        // Production world config и чанки лаборатория не меняет.
        hero.setWorldMotionMode(HERO_LAB_FLAT_WORLD_MOTION, false);
        this._mountMotionHeroGui(hero);
        this._registerMotionDebugProviders(hero);
        this.attachHeroCameraCapability(hero.cameraOwnershipCapability);
        this._featureRegistry?.refresh();
        this._loadMotionHeroAsset(asset, hero);
    }

    private _disposeMotionHero() {
        this._disposeMaterialDetails();
        this._motionAssetRequestId++;
        this._motionFrameRequested = false;
        this._motionFrameWaitForVisualChange = false;
        this._motionFramePreviousVisual = null;
        this._motionFrameRequestedAtMs = 0;
        this._motionDevelopmentFrameDeferred = false;
        this._motionVisualReady = false;
        this._motionVisualObject = null;
        this._motionClipNear = -1;
        this._motionClipFar = -1;
        this._motionVisualBounds.makeEmpty();
        this._motionVisualMeshes.length = 0;
        this._motionBoundsHelper.visible = false;
        this._debugMapDock.syncHeroCameraPreview(false, false);
        this._motionDebugProviderDisposers.splice(0).forEach((dispose) => dispose());
        this.attachHeroCameraCapability(null);
        const hero = this._motionHero;
        this._motionHero = null;
        if (!hero) return;
        this.mainGroup.remove(hero);
        hero.dispose();
        Hero.guiFolder?.dispose?.();
        Hero.guiFolder = null;
        this._motionSpaceFieldFolder?.dispose?.();
        this._motionSpaceFieldFolder = null;
        this._motionTravelModeFolder?.dispose?.();
        this._motionTravelModeFolder = null;
        this._runtime.motion = "off";
        this._featureRegistry?.refresh();
    }

    private _mountMotionHeroGui(hero: Hero) {
        this._motionTravelModeFolder = options.gui.addFolder({ title: "Travel Mode", expanded: false });
        this._motionSpaceFieldFolder = options.gui.addFolder({ title: "Space Field", expanded: false });
        hero.initGUI({
            spaceFieldFolder: this._motionSpaceFieldFolder,
            travelModeFolder: this._motionTravelModeFolder,
            allowedCharacterIds: Object.values(HERO_LAB_ASSETS)
                .filter((candidate) => candidate.kind === "character")
                .map((candidate) => candidate.id),
            onResetTravel: () => this._resetActorAndView(),
        });
        placeTweakpaneFoldersInOrder(
            options.gui as unknown as FolderApi,
            [
                this.baseGroup,
                this._motionTravelModeFolder,
                this._motionSpaceFieldFolder,
                this._rootFolder,
                Hero.guiFolder,
            ],
        );
    }

    private _registerMotionDebugProviders(hero: Hero) {
        const host = this._debugHost;
        if (!host) return;
        const provider = hero.getMotionDebugGizmoProvider();
        if (!provider) return;
        const ownerId = provider.setMeta.ownerId;
        host.registerProvider(provider);
        hero.setMotionDebugGizmoHostAttached(true);
        this._motionDebugProviderDisposers.push(() => {
            host.unregisterProvider(ownerId);
            hero.setMotionDebugGizmoHostAttached(false);
        });
    }

    private _loadMotionHeroAsset(asset: HeroLabAssetProfile, hero: Hero) {
        const requestId = ++this._motionAssetRequestId;
        const cached = AssetLoader_sf.assets[asset.assetName];
        if (cached) {
            hero.loadModel(cached);
            this._onMotionHeroReady(asset, hero);
            return;
        }
        this._runtime.motion = `hero ${asset.id} · loading`;
        AssetLoader_sf.loadCharacter(asset.id)
            .then((gltf: any) => {
                if (requestId !== this._motionAssetRequestId || this._motionHero !== hero) return;
                const resolved = gltf ?? AssetLoader_sf.assets[asset.assetName];
                if (!resolved) throw new Error(`Hero asset is unavailable: ${asset.assetName}`);
                hero.loadModel(resolved);
                this._onMotionHeroReady(asset, hero);
            })
            .catch((error: any) => {
                if (requestId !== this._motionAssetRequestId) return;
                this._runtime.motion = `error: ${String(error?.message ?? error)}`;
                console.error(`[HeroLab] motion hero asset failed: ${asset.id}`, error);
            });
    }

    private _onMotionHeroReady(asset: HeroLabAssetProfile, hero: Hero) {
        if (this._motionHero !== hero) return;
        // Один и тот же character-scoped material profile теперь работает
        // в Studio clone и на production Hero внутри Motion.
        this._syncMotionMaterialDetails(hero);
        this._runtime.status = "ready";
        this._runtime.asset = asset.id;
        this._runtime.kind = asset.kind;
        this._runtime.motion = `hero ${asset.id} · ready`;
        this._resetActorAndView();
        this._syncInfo();
    }

    private _syncMotionCharacterFollow() {
        const hero = this._motionHero;
        if (!hero) return;
        const activeId = options.getCharacterConfigId(this._config.selectedAssetId);
        if (activeId === this._config.selectedAssetId) return;
        const asset = HERO_LAB_ASSETS[activeId];
        if (!asset || asset.kind !== "character") return;
        // Внутренний селект Hero → Character сменил персонажа сам:
        // селект лаборатории следует за ним без пересоздания героя.
        this._config.selectedAssetId = activeId;
        this._activeAssetId = activeId;
        this._runtime.asset = activeId;
        this._runtime.kind = asset.kind;
        this._runtime.motion = `hero ${activeId} · loading visual`;
        // Character GUI меняет scoped config внутри живого Hero. Возвращаем
        // lab travel contract: actor движется над resolved surface, мир не скроллится.
        hero.setWorldMotionMode(HERO_LAB_FLAT_WORLD_MOTION, false);
        hero.resetToSpawn();
        this._requestMotionCameraFrame(true);
        this._saveConfig();
        options.gui?.refresh?.();
    }

    private _syncInfo() {
        if (!this._info) return;
        const loading = this._runtime.status.startsWith("loading");
        const state = loading
            ? null
            : this._motionHero?.getActionState() ?? this._model.getActionState();
        this._info.textContent = [
            `Hero Lab · ${this._motionHero ? "motion" : "studio"} · ${this._runtime.status}`,
            `${this._runtime.asset} · ${this._runtime.kind}`,
            this._motionHero ? `${this._runtime.motion} · view ${this._cameraOwnership.viewCamera} · input ${this._cameraOwnership.inputOwner}` : "",
            loading ? `${this._runtime.load_source} · ${(this._runtime.load_ms / 1000).toFixed(1)}s` : "",
            `clip: ${state?.name ?? "none"} ${state ? `${state.time.toFixed(2)}/${state.duration.toFixed(2)}s` : ""}`,
            `mesh ${this._runtime.mesh_count} · materials ${this._runtime.material_count} · tris ${this._runtime.triangles}`,
            `visual ${this._runtime.visual_profile} · ${this._runtime.uv2_status}`,
            `materials ${this._runtime.material_profile} · ${this._runtime.material_mode} · targets ${this._runtime.material_targets}`,
            this._runtime.material_shader ? `shader: ${this._runtime.material_shader}` : "",
            this._runtime.warning ? `warning: ${this._runtime.warning}` : "",
        ].filter(Boolean).join("\n");
    }

    private _setLoadingOverlay(visible: boolean) {
        if (!this._loading) return;
        if (!visible) {
            this._loading.hidden = true;
            this._loading.textContent = "";
            return;
        }
        this._loading.hidden = false;
        this._loading.textContent = [
            `Loading ${this._runtime.asset}`,
            `${this._runtime.load_source || "asset"} · ${(this._runtime.load_ms / 1000).toFixed(1)}s`,
            this._loadedStudioAssetId
                ? "previous Studio model remains visible until replacement is ready"
                : "selected model is not ready yet",
        ].join("\n");
    }

    private _readWorldMetersPerUnit() {
        const fallback = createMorphMeshEnvironmentConfig().scale.meters_per_unit;
        const stored = options.Get("morphMesh_config", null) as any;
        let config = stored;
        if (typeof stored === "string") {
            try {
                config = JSON.parse(stored);
            } catch {
                config = null;
            }
        }
        const value = Number(config?.environment?.scale?.meters_per_unit);
        return Number.isFinite(value) && value > 0 ? value : fallback;
    }

    private _saveConfig() {
        normalizeHeroLabConfig(this._config);
        options.Set(CONFIG_KEY, this._config);
    }
}

function copyVectorToConfig(target: { x: number; y: number; z: number; }, source: THREE.Vector3) {
    target.x = Number(source.x.toFixed(6));
    target.y = Number(source.y.toFixed(6));
    target.z = Number(source.z.toFixed(6));
}

function numberOr(value: unknown, fallback: number) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}
