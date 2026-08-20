import { AmbientLight, Camera, Clock, Color, Euler, Group, Light, OrthographicCamera, PerspectiveCamera, Scene, SpotLight, Vector2, Vector3 } from "three";

import { EffectComposer, Pass } from "three/examples/jsm/postprocessing/EffectComposer";

// import * as THREE from './../../../libs/three.js/build/three.module';
import * as THREE from 'three';

import { FolderApi } from "tweakpane";
// import { initEditor } from "./Editor";

import { SecondView } from "./SecondView";
import { Safety } from "../helper/Safety";
import { Keyboard } from "./Keyboard";
import { Lights } from "./Lights";
import BaseOptions from "./BaseOptions";

import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass";
import DevReloadGate from "./dev/DevReloadGate";
import { ProjectRuntimeTools, type ProjectRuntimeToolsParams } from "@soulmine/tp-menu/tweakpane/ProjectRuntimeTools";
import LauncherRuntimeGui from "./tweakpane/LauncherRuntimeGui";
import {
    addConfigDebugToggle,
    addConfigDescriptionList,
    addConfigEnableBinding,
    addConfigFieldHelpOverlay,
    addConfigResetButton,
    addCustomBezierControl,
    syncConfigDebugToggles,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { addConfigSectionBlade } from "@soulmine/tp-menu/tweakpane/TweakpaneSectionTools";
import {
    BASE_ASSET_PRELOAD_FIELDS,
    BASE_ASSET_PRELOAD_INFO,
    BASE_DEBUG_DRAW_FIELDS,
    BASE_DEBUG_DRAW_INFO,
    BASE_DEBUG_DRAW_LEGEND,
    BASE_DEVELOPMENT_CAMERA_FIELDS,
    BASE_DEVELOPMENT_CAMERA_INFO,
    BASE_HAND_TRACKING_DIAGNOSTICS_INFO,
    BASE_HAND_TRACKING_FIELDS,
    BASE_HAND_TRACKING_INFO,
    BASE_HAND_TRACKING_DEBUG_LEGEND,
    BASE_HAND_TRACKING_JOYSTICK_INFO,
    BASE_HAND_TRACKING_OVERLAY_INFO,
    BASE_HAND_TRACKING_POSE_INFO,
    BASE_HAND_TRACKING_VISION_INFO,
    BASE_LOADER_FIELDS,
    BASE_LOADER_INFO,
    BASE_PROJECT_TRANSITION_FIELDS,
    BASE_PROJECT_TRANSITION_INFO,
    BASE_PRESET_TRANSITION_FIELDS,
    BASE_PRESET_TRANSITION_INFO,
    BASE_RENDER_QUALITY_FIELDS,
    BASE_RENDER_QUALITY_INFO,
    BASE_ROOT_FIELDS,
    BASE_ROOT_INFO,
    BASE_TOUCH_CONTROLS_FIELDS,
    BASE_TOUCH_CONTROLS_INFO,
    BASE_WIND_DISSOLVE_FIELDS,
    BASE_WIND_DISSOLVE_INFO,
} from "./BaseGuiMeta";
import { BASE_DEBUG_COLORS } from "./BaseDebugColors";
import {
    DevelopmentCameraActor,
    DevelopmentCameraConfig,
    DevelopmentCameraController,
} from "./camera/DevelopmentCameraController";
import {
    CAMERA_ACTOR_INPUT_HOTKEY_LABEL,
    type CameraActorInputControl,
    type CameraActorInputSnapshot,
    isCameraActorInputHotkey,
} from "./camera/CameraActorInputControl";
import { EditableTransformHost } from "./debug/EditableTransformHost";
import AppInputRouter, { type AppInputSourceHandle } from "./input/AppInputRouter";
import HandTrackingController from "./input/hand/HandTrackingController";
import {
    DEFAULT_HAND_TRACKING_OVERLAY_CONFIG,
    createHandTrackingSystemConfig,
    normalizeHandTrackingOverlayConfig,
} from "./input/hand/HandTrackingSettings";
import { createHandTrackingConfig } from "./input/hand/HandTrackingConfig";
import {
    DEFAULT_HAND_JOYSTICK_CONFIG,
    normalizeHandJoystickConfig,
} from "./input/hand/HandJoystickMapper";
import {
    DEFAULT_HAND_POSE_CAPTURE_CONFIG,
    DEFAULT_HAND_POSE_GATE_CONFIG,
    normalizeHandPoseCaptureConfig,
    normalizeHandPoseGateConfig,
} from "./input/hand/HandPoseTemplate";
import TouchControlsSettings, { TOUCH_CONTROLS_CONFIG_DEFAULTS } from "./input/TouchControlsConfig";
import visualViewportState from "./input/VisualViewportState";
import {
    applySoulmineLoaderConfigToDocument,
    createSoulmineLoaderConfig,
} from "./loader/SoulmineLoaderConfig";
import {
    getLauncherRuntimePort,
    LauncherRuntimeSourceCapability,
    type LauncherRuntimePort,
} from "./launcher";
import {
    normalizeProjectPresetTransitionConfigInPlace,
} from "@soulmine/tp-menu/transitions/PresetTransitionConfig";
import {
    ProjectPresetTransition,
} from "@soulmine/tp-menu/transitions/ProjectPresetTransition";
import {
    RuntimeConfigRegistry,
    type RuntimeConfigAdapter,
} from "@soulmine/tp-menu/transitions/RuntimeConfigRegistry";
// import { initEditor } from "./Editor";
import { TransformControls } from 'three/examples/jsm/controls/TransformControls'

const CAMERA_SAVE_IDLE_MS = 350;
const CAMERA_SAVE_MAX_INTERVAL_MS = 2000;
const CAMERA_SAVE_EPSILON = 0.000001;


export type AppParam = {
    div_click: HTMLElement;
    canvas: HTMLElement
    options: BaseOptions,

    antialias?: boolean | null,

    alpha?: boolean | null,

    disableBase?: boolean | null,

    processLoader?: Function | null,

    render?: THREE.Renderer | null
}

export type RenderPauseRelease = () => void;

export type RenderFrameCapture<T> = {
    value: T;
    release: RenderPauseRelease;
};

type AfterRenderFrameRequest = {
    callback: (canvas: HTMLCanvasElement) => void;
    onDispose?: () => void;
};

export class BaseApp {

    backColor = "#000000";
    scrollColor = "#4566BD";
    // stats = Stats();
    // document.body.appendChild(this.stats.dom)
    composer?: EffectComposer | null

    renderer: THREE.Renderer
    get webGLRenderer(): THREE.WebGLRenderer { return this.renderer as THREE.WebGLRenderer; }
    scene: Scene

    mainGroup = new Group();

    perspectCamera: PerspectiveCamera
    orthographicCamera: OrthographicCamera
    targetCamera: OrthographicCamera | PerspectiveCamera
    transformControls: TransformControls | null

    keyboard: Keyboard
    readonly inputRouter = new AppInputRouter()
    readonly editableTransformHost: EditableTransformHost
    readonly touchControlsSettings: TouchControlsSettings
    sphere: THREE.Mesh | null;
    plane: THREE.Mesh | null;

    canvas: HTMLElement;

    div_click: HTMLElement
    lights: Lights
    secondView: SecondView | null

    options = BaseOptions;
    private readonly _ownsRenderer: boolean
    private _rafId: number | null = null
    private _hasStartedDraw = false
    private _usesRendererAnimationLoop = false
    private _renderLoopPausedForInactivity = false
    private _disposed = false
    private _nextRenderPauseLeaseId = 1
    private readonly _renderPauseLeases = new Map<number, string>()
    private _nextAfterRenderFrameRequestId = 1
    private readonly _afterRenderFrameRequests = new Map<number, AfterRenderFrameRequest>()
    private _windowFocused = true
    private _documentVisible = true
    private _lastAnimationLoopElapsed: number | null = null
    private _cameraSaveDirty = false
    private _cameraSaveDirtySince = 0
    private _cameraSaveLastChangeAt = 0
    private readonly _cameraSaveQuaternion = new THREE.Quaternion()
    private readonly _cameraSaveForward = new Vector3()
    private readonly _cameraSaveSnapshot = {
        initialized: false,
        type: "",
        px: 0,
        py: 0,
        pz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        qx: 0,
        qy: 0,
        qz: 0,
        qw: 1,
        zoom: 1,
        hasOrbitTarget: false,
        tx: 0,
        ty: 0,
        tz: 0,
    }
    private readonly _renderQualityStats = {
        devicePixelRatio: 1,
        effectivePixelRatio: 1,
        canvasScale: 1,
        renderWidth: 0,
        renderHeight: 0,
    }
    private _runtimeTools: ProjectRuntimeTools | null = null
    private readonly _launcherRuntime: LauncherRuntimePort | null = getLauncherRuntimePort()
    protected readonly runtimeConfigRegistry = new RuntimeConfigRegistry()
    private readonly _presetTransition: ProjectPresetTransition
    private _presetGuiChangeBound = false
    private _presetTransitionGuiElement: HTMLElement | null = null
    private readonly _onPresetGuiChange = (event?: { presetKey?: string; target?: { element?: HTMLElement } }) => {
        const presetKey = String(event?.presetKey || "");
        if (presetKey.startsWith("__project_save_")) return;
        const targetElement = event?.target?.element;
        if (targetElement && this._presetTransitionGuiElement?.contains(targetElement)) return;
        this._presetTransition.notifyManualEdit();
    }
    private _releaseVisualViewport: (() => void) | null = null
    private _resizeObserver: ResizeObserver | null = null
    private _resizeFrame = 0
    private readonly _developmentCamera = new DevelopmentCameraController()
    private readonly _developmentCameraOwnerMonitor = { owner: "gameplay" }
    private readonly _editableTransformInputBlocker: AppInputSourceHandle
    private _editableTransformGameplayInputBlocked = false
    private _releaseEditableTransformShortcut: (() => void) | null = null
    private _cameraActorInputControl: CameraActorInputControl | null = null
    private _releaseCameraActorInputShortcut: (() => void) | null = null
    private _developmentWasEnabled = false
    private _developmentWasFollow = false
    private _handTracking: HandTrackingController | null = null
    private readonly _developmentCameraUp = new Vector3(0, 1, 0)
    private readonly _developmentCameraInitialPosition = new Vector3()
    private readonly _developmentCameraInitialTarget = new Vector3()
    private readonly _developmentCameraInitialForward = new Vector3()
    private readonly _developmentActor: DevelopmentCameraActor = {
        getAnchor: (out) => this.getDevelopmentCameraAnchor(out),
        getUp: (out) => this.getDevelopmentCameraUp(out),
        getResetDistance: () => this.getDevelopmentCameraResetDistance(),
        onInputCaptureChange: (captured) => this.onDevelopmentCameraInputCaptureChange(captured),
        handoffToGameplay: (camera, orbitTarget) => this.handoffDevelopmentCameraToGameplay(camera, orbitTarget),
    }
    private readonly _worldAxes = new THREE.AxesHelper(1)
    private readonly _worldGrid = new THREE.GridHelper(
        1,
        10,
        BASE_DEBUG_COLORS.worldGridCenter,
        BASE_DEBUG_COLORS.worldGrid,
    )
    private readonly _onResize = () => {
        if (this._resizeFrame !== 0) return;
        this._resizeFrame = window.requestAnimationFrame(() => {
            this._resizeFrame = 0;
            this.onWindowResize();
        });
    }
    private readonly _onMouseMove = (event: MouseEvent) => { this.mouseMove(event); }
    private readonly _onMouseDown = (event: MouseEvent) => { this.mouseMove(event, true); }
    private readonly _onMouseUp = (event: MouseEvent) => { this.mouseMove(event, false); }
    private readonly _onVisibilityChange = () => {
        this._documentVisible = this.readDocumentVisible();
        if (!this._documentVisible) this.resetInputState();
        this.syncRenderLoopActivity();
    }
    private readonly _onWindowFocus = () => {
        this._windowFocused = true;
        this.syncRenderLoopActivity();
    }
    private readonly _onWindowBlur = () => {
        this.flushPendingCameraSave();
        this._windowFocused = false;
        this.resetInputState();
        this.syncRenderLoopActivity();
    }
    private readonly _onPageShow = () => {
        this._documentVisible = this.readDocumentVisible();
        this._windowFocused = this.readWindowFocused();
        this.syncRenderLoopActivity();
    }
    private readonly _onPageHide = () => {
        this.flushPendingCameraSave();
        this._documentVisible = false;
        this.resetInputState();
        this.syncRenderLoopActivity();
    }
    private readonly _onAnimationLoop = (time?: number) => {
        const elapsed = Number.isFinite(time) ? Number(time) * 0.001 : undefined;
        this._draw(true, elapsed);
    }

    param: AppParam
    constructor(param: AppParam) {
        this.param = param;
        this._ownsRenderer = !param.render;
        this.div_click = param.div_click;
        //@ts-ignore
        this.options = param.options;
        if (this._launcherRuntime) {
            applySoulmineLoaderConfigToDocument(this._launcherRuntime.getSnapshot().config.loader);
        }
        // Framework loader/timing остаётся состоянием текущего инструмента, а не
        // художественной частью варианта сцены. Поэтому live load сохраняет Base.
        this.runtimeConfigRegistry.ignoreStorageKey("base");
        this._presetTransition = new ProjectPresetTransition({
            registry: this.runtimeConfigRegistry,
            getConfig: () => this.options.base.loader?.presetTransition,
            getCurrentSnapshot: () => this.options.getSaves(),
            getAppliedSnapshot: () => {
                // До первой runtime-мутации фиксируем рабочую копию активного
                // физического save, чтобы его локальные правки пережили возврат.
                this.options.captureAppliedProjectSaveWorkingCopy();
                return this.options.getProjectSaveSnapshot(
                    this.options.getAppliedProjectSaveId(),
                );
            },
            loadTargetSnapshot: (saveId) => this.options.getProjectSaveSnapshot(saveId),
            commitSnapshot: (saveId, snapshot) => {
                const committed = this.options.commitLiveProjectSave(saveId, snapshot);
                if (committed) this.onLiveProjectSaveCommitted(snapshot);
                return committed;
            },
            setWorkingCopyCaptureSuspended: (suspended) => (
                this.options.setProjectSaveWorkingCopyCaptureSuspended(suspended)
            ),
            confirmLiveLoad: (saveId, coverage) => true,
            // window.confirm(
            //     `Загрузить сохранение «${saveId}» без перезагрузки страницы?\n\n${coverage.summary}\n\n` +
            //     "Текущие live-ready настройки сцены будут заменены.",
            // ),
            onRuntimeChange: (runtime) => this._runtimeTools?.syncPresetTransitionRuntime(runtime),
        });
        this.touchControlsSettings = new TouchControlsSettings(
            this.options.base.touchControls,
            (config) => {
                this.options.base.touchControls = config;
                this.options.saveBase();
            },
        );
        this.options.base.touchControls = this.touchControlsSettings.config;
        this.canvas = param.canvas;

        //Initialise three.js
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(this.options.base.backColor);
        this._worldAxes.setColors(
            new Color(BASE_DEBUG_COLORS.worldAxisX),
            new Color(BASE_DEBUG_COLORS.worldAxisY),
            new Color(BASE_DEBUG_COLORS.worldAxisZ),
        );
        this.scene.add(this.mainGroup);
        this.scene.add(this._worldAxes)
        this.scene.add(this._worldGrid)
        this.syncWorldAxes()

        this._editableTransformInputBlocker = this.inputRouter.registerSource(
            "base.editable-transform",
            {
                active: false,
                priority: 1000000,
                exclusiveWhenActive: true,
                releaseGraceMs: 0,
            },
        );
        this.editableTransformHost = new EditableTransformHost({
            owner: this.scene,
            domElement: this.div_click,
            helperName: "app_editable_transform_controls",
            onInteractionChange: (state) => {
                const blocked = state.dragging;
                if (blocked === this._editableTransformGameplayInputBlocked) return;
                this._editableTransformGameplayInputBlocked = blocked;
                this._editableTransformInputBlocker.setActive(blocked);
                this.keyboard?.setGameplayInputBlocked(blocked);
                if (blocked) this.inputRouter.resetAll();
            },
        });

        this.renderer = param.render ?? new THREE.WebGLRenderer({
            antialias: param.antialias ?? true,
            alpha: param.alpha ?? false,
            canvas: this.canvas
        });



        //@ts-ignore
        this.applyRenderPixelRatio();

        // this.render.setSize(window.innerWidth, window.innerHeight);
        // this.render.setClearColor("#000000",1);

        // this.renderer.physicallyCorrectLights = true
        // this.renderer.outputEncoding = THREE.sRGBEncoding
        // this.renderer.toneMapping = THREE.CineonToneMapping
        // this.renderer.toneMappingExposure = 1.75
        // this.renderer.shadowMap.enabled = true
        // this.renderer.shadowMap.type = THREE.PCFSoftShadowMap

        //Camera
        this.perspectCamera = new THREE.PerspectiveCamera(this.FOV, this.width / this.height, 0.01, 20000);
        const scaleOC = 2;
        this.orthographicCamera = new THREE.OrthographicCamera(
            this.width / -scaleOC, this.width / scaleOC,
            this.height / scaleOC,
            this.height / - scaleOC,
            0.01, 1000);
        this.scene.add(this.perspectCamera);
        this.scene.add(this.orthographicCamera);

        this.orthographicCamera.position.set(0, 0, 500)
        // const helper = new THREE.CameraHelper(this.orthographicCamera);
        // this.scene.add(helper);

        this.keyboard = new Keyboard(this.div_click, this.options);
        this._releaseEditableTransformShortcut = this.keyboard.registerShortcut({
            id: "base.editable-transform-exit",
            priority: 1000000,
            allowWhenGameplayBlocked: true,
            onKeyDown: (event) => {
                // Контракт DEBUG_GIZMO_RULES: Escape завершает только активный
                // drag; видимость/attach гизмо меняются только через Tweakpane.
                if (event.code !== "Escape" || event.repeat || !this.editableTransformHost.dragging) {
                    return false;
                }
                this.editableTransformHost.finishActiveDrag(true);
                return true;
            },
        });
        this._releaseCameraActorInputShortcut = this.keyboard.registerShortcut({
            id: "base.camera.actor-input-toggle",
            priority: 1000,
            onKeyDown: (event) => {
                if (!isCameraActorInputHotkey(event)) return false;
                const snapshot = this.getCameraActorInputSnapshot();
                if (!snapshot.available || snapshot.locked) return false;
                if (!event.repeat) this.setCameraActorInputActive(!snapshot.active);
                return true;
            },
        });
        this.keyboard.configureDevelopmentCameraDoubleClick({
            surface: this.canvas,
            onResetToActor: () => this.resetDevelopmentCameraFromDoubleClick(),
            isEnabled: () => this.isDevelopmentCameraActive(),
            isBlocked: (event) => this.suppressDevelopmentCameraDoubleClick(event),
        });
        //from override initcamera()+++!!!
        this.initCamera();
        //----!!!!
        // this.scene.position.z=1000;
        // this.secondView = new SecondView(this.scene, this.orthographicCamera)        
        //_____
        this.keyboard?.setCamera(this.camera);
        //_____
        // this.lights = new Lights(this.mainGroup);

    }

    private disposeTransformControlsSafely() {
        if (!this.transformControls) return;

        const controls = this.transformControls;
        const helper = controls.getHelper?.();

        controls.detach?.();
        controls.disconnect?.();

        helper?.traverse?.((child: THREE.Object3D & {
            geometry?: { dispose?: () => void };
            material?: { dispose?: () => void } | { dispose?: () => void }[];
        }) => {
            child.geometry?.dispose?.();

            const material = child.material;
            if (Array.isArray(material)) {
                material.forEach((entry) => entry?.dispose?.());
            } else {
                material?.dispose?.();
            }
        });

        helper?.removeFromParent();
        this.transformControls = null;
    }

    dispose() {
        if (this._disposed) return;
        this._disposed = true;
        this.enableRender = false;
        this._renderPauseLeases.clear();
        const pendingFrameRequests = Array.from(this._afterRenderFrameRequests.values());
        this._afterRenderFrameRequests.clear();
        pendingFrameRequests.forEach((request) => request.onDispose?.());
        this._presetTransition.dispose();
        if (this._presetGuiChangeBound) {
            (this.options.gui as any)?.off?.("change", this._onPresetGuiChange);
            this._presetGuiChangeBound = false;
        }
        this._presetTransitionGuiElement = null;
        this.runtimeConfigRegistry.clear();
        this._runtimeTools?.dispose();
        this._runtimeTools = null;
        this.flushPendingCameraSave();
        if (this._usesRendererAnimationLoop) {
            const rendererAny = this.renderer as any;
            rendererAny?.setAnimationLoop?.(null);
            this._usesRendererAnimationLoop = false;
        }
        if (this._rafId != null) {
            cancelAnimationFrame(this._rafId);
            this._rafId = null;
        }
        if (this._hasStartedDraw) {
            this._releaseVisualViewport?.();
            this._releaseVisualViewport = null;
            this._resizeObserver?.disconnect();
            this._resizeObserver = null;
            if (this._resizeFrame !== 0) {
                window.cancelAnimationFrame(this._resizeFrame);
                this._resizeFrame = 0;
            }
            window.removeEventListener('mousemove', this._onMouseMove);
            window.removeEventListener('mousedown', this._onMouseDown);
            window.removeEventListener('mouseup', this._onMouseUp);
            document.removeEventListener('visibilitychange', this._onVisibilityChange);
            window.removeEventListener('focus', this._onWindowFocus);
            window.removeEventListener('blur', this._onWindowBlur);
            window.removeEventListener('pageshow', this._onPageShow);
            window.removeEventListener('pagehide', this._onPageHide);
            this._hasStartedDraw = false;
        }

        this.disposeTransformControlsSafely();
        this._releaseEditableTransformShortcut?.();
        this._releaseEditableTransformShortcut = null;
        this.editableTransformHost.dispose();
        this._editableTransformInputBlocker.dispose();

        if (this.outputPass && this.composer) this.composer.removePass(this.outputPass);
        this.outputPass?.dispose?.();
        this.outputPass = null;

        this.secondView?.dispose?.();
        this.secondView = null;

        this._handTracking?.dispose();
        this._handTracking = null;

        this._releaseCameraActorInputShortcut?.();
        this._releaseCameraActorInputShortcut = null;
        this._cameraActorInputControl = null;

        this.scene.clear();
        this.scene.removeFromParent();
        //@ts-ignore
        this.composer?.dispose?.();
        this.composer = null;
        const rendererAny = this.renderer as any;
        if (this._ownsRenderer && rendererAny?.dispose) rendererAny.dispose();
        this.keyboard?.dispose();
        this.inputRouter.dispose();
        // this.scene.add(new THREE.AxesHelper(5))

        this.options.disposeGui?.();
        if (Object.prototype.hasOwnProperty.call(this.options, "_inited")) {
            (this.options as any)._inited = false;
        }
    }

    canvas_editor: HTMLCanvasElement
    hasEditor = false;

    initEditor() {

        // initEditor(this.scene, this.camera);

        //@ts-ignore
        var editor: Editor = window.editor;
        editor.signals.sceneGraphChanged.active = false;
        this.scene.traverse(function (child) {

            //@ts-ignore
            if (child.geometry !== undefined) editor.addGeometry(child.geometry);
            ///@ts-ignore
            if (child.material !== undefined) editor.addMaterial(child.material);

            editor.addCamera(child);
            editor.addHelper(child);

        });
        editor.signals.objectAdded.dispatch(this.scene);
        editor.signals.sceneGraphChanged.active = true;
        editor.signals.sceneGraphChanged.dispatch();



        this.canvas_editor = editor.viewport.dom.querySelector("canvas");
        this.hasEditor = true;
        this.onWindowResize()
        editor.signals.windowResize.add(() => {
            this.onWindowResize()
        });

    }

    get camera(): OrthographicCamera | PerspectiveCamera { return this.targetCamera; }

    mousePoint = new Vector2();
    prevDown: boolean = false;
    mouseMove(event, down: boolean | null = null) {
        // if (event.toElement != this.div_click) return
        // if (event.toElement != this.canvas.parentElement) return
        // if (event.toElement != document.getElementById("projects")) return
        // console.log(event.toElement,this.div_click)
        // if (event.toElement !== this.canvas.parentElement) return;

        if (event.button !== 0) return

        const target = this.canvas || this.div_click;
        const rect = target?.getBoundingClientRect?.();
        const width = rect?.width || this.width;
        const height = rect?.height || this.height;
        const localX = event.clientX - (rect?.left || 0);
        const localY = event.clientY - (rect?.top || 0);
        const pos = new Vector2(
            (localX / Math.max(1, width)) * 2 - 1,
            -(localY / Math.max(1, height)) * 2 + 1)
        if (down == false) {
            if (this.prevDown == true && this.mousePoint.distanceTo(pos) <= 0.4 * this.camera.scale.x) {
                if (event.toElement == this.div_click) {
                    this.checkIntersect();
                }

            }
        }
        this.prevDown = down;
        this.mousePoint.set(pos.x, pos.y);

        // console.log(event.clientX,event.clientY,
        // 	this.width,this.height)
        // this.camera.modelViewMatrix
        // this.mousePoint.set(
        // 	this.mousePoint.x * width_target
        // 	,
        // 	-event.clientY)
    }

    get width(): number {
        if (this.hasEditor) return this.canvas_editor?.offsetWidth || window.innerWidth || 1;
        const target = this.canvas?.parentElement || this.div_click || this.canvas;
        return target?.getBoundingClientRect?.().width || target?.clientWidth || window.innerWidth || 1;
    }
    get height(): number {
        if (this.hasEditor) return this.canvas_editor?.offsetHeight || window.innerHeight || 1;
        const target = this.canvas?.parentElement || this.div_click || this.canvas;
        return target?.getBoundingClientRect?.().height || target?.clientHeight || window.innerHeight || 1;
    }
    get FOV(): number {
        // return 60
        // const distance = 9400;
        // const distance = 2200;
        const distance = 400;
        return 2 * Math.atan(this.height / (2 * distance)) * 90 / Math.PI;
    }

    enableRender = true;
    private readDocumentVisible() {
        return document.visibilityState !== "hidden";
    }

    private readWindowFocused() {
        return typeof document.hasFocus === "function" ? document.hasFocus() : true;
    }

    private getRenderLifecycleOptions() {
        const lifecycle = this.options?.base?.renderLifecycle ?? {};
        return {
            pauseWhenHidden: lifecycle.pauseWhenHidden !== false,
            pauseWhenBlurred: lifecycle.pauseWhenBlurred !== false,
        };
    }

    protected isExternalAnimationSessionActive() {
        return (this.renderer as any)?.xr?.isPresenting === true;
    }

    protected shouldPauseForPageInactivity() {
        if (this.hasEditor) return false;
        if (this.isExternalAnimationSessionActive()) return false;

        const lifecycle = this.getRenderLifecycleOptions();
        if (lifecycle.pauseWhenHidden && !this._documentVisible) return true;
        if (lifecycle.pauseWhenBlurred && !this._windowFocused) return true;

        return false;
    }

    private resetFrameClock() {
        this._lastAnimationLoopElapsed = null;
        this.delta = 0;
        this.timer.getDelta();
    }

    private resetInputState() {
        this.keyboard?.resetInputState?.();
        this.inputRouter.resetAll();
    }

    private shouldPauseRenderLoop() {
        return this._renderPauseLeases.size > 0 || this.shouldPauseForPageInactivity();
    }

    private startRenderLoop() {
        if (this._disposed || this.hasEditor || !this.enableRender || this.shouldPauseRenderLoop()) return;

        const rendererAny = this.renderer as any;
        if (rendererAny?.setAnimationLoop) {
            if (this._usesRendererAnimationLoop) return;
            this._usesRendererAnimationLoop = true;
            this.resetFrameClock();
            rendererAny.setAnimationLoop(this._onAnimationLoop);
            return;
        }

        if (this._rafId == null) {
            this.resetFrameClock();
            this._rafId = requestAnimationFrame(() => this._draw());
        }
    }

    private stopRenderLoopForInactivity() {
        if (this._renderLoopPausedForInactivity) return;

        this._renderLoopPausedForInactivity = true;
        this.resetInputState();
        this.resetFrameClock();

        if (this._usesRendererAnimationLoop) {
            const rendererAny = this.renderer as any;
            rendererAny?.setAnimationLoop?.(null);
            this._usesRendererAnimationLoop = false;
        }

        if (this._rafId != null) {
            cancelAnimationFrame(this._rafId);
            this._rafId = null;
        }
    }

    private syncRenderLoopActivity() {
        if (this._disposed || !this._hasStartedDraw || !this.enableRender) return;

        if (this.shouldPauseRenderLoop()) {
            this.stopRenderLoopForInactivity();
            return;
        }

        if (!this._renderLoopPausedForInactivity && (this._usesRendererAnimationLoop || this._rafId != null)) {
            return;
        }

        this._renderLoopPausedForInactivity = false;
        this.startRenderLoop();
    }

    /**
     * Останавливает simulation/render до освобождения всех выданных lease.
     * Повторный вызов release безопасен; после dispose release ничего не делает.
     */
    acquireRenderPause(reason = "manual"): RenderPauseRelease {
        if (this._disposed) return () => undefined;

        const leaseId = this._nextRenderPauseLeaseId++;
        this._renderPauseLeases.set(leaseId, reason);
        this.stopRenderLoopForInactivity();

        let released = false;
        return () => {
            if (released) return;
            released = true;
            if (this._disposed) return;

            this._renderPauseLeases.delete(leaseId);
            if (
                this._renderPauseLeases.size === 0
                && this._documentVisible
                && this._windowFocused
            ) {
                this.syncRenderLoopActivity();
            }
        };
    }

    private queueAfterNextRenderFrame(
        callback: (canvas: HTMLCanvasElement) => void,
        onDispose?: () => void,
    ) {
        if (this._disposed) {
            onDispose?.();
            return () => undefined;
        }

        const requestId = this._nextAfterRenderFrameRequestId++;
        this._afterRenderFrameRequests.set(requestId, { callback, onDispose });
        let cancelled = false;
        return () => {
            if (cancelled) return;
            cancelled = true;
            this._afterRenderFrameRequests.delete(requestId);
        };
    }

    /**
     * Выполняет callback синхронно сразу после следующего WebGL render. Это окно,
     * в котором canvas можно надёжно скопировать без preserveDrawingBuffer.
     */
    afterNextRenderFrame(callback: (canvas: HTMLCanvasElement) => void): () => void {
        return this.queueAfterNextRenderFrame(callback);
    }

    /**
     * Завершается только после полного следующего draw. Launcher регистрирует
     * ожидание до снятия pause-lease, чтобы frozen B не исчез раньше live B.
     */
    waitForNextRenderFrame(): Promise<void> {
        if (this._disposed) {
            return Promise.reject(new Error("BaseApp disposed before next render frame"));
        }

        return new Promise<void>((resolve, reject) => {
            let settled = false;
            this.queueAfterNextRenderFrame(
                () => {
                    if (settled) return;
                    settled = true;
                    resolve();
                },
                () => {
                    if (settled) return;
                    settled = true;
                    reject(new Error("BaseApp disposed before next render frame"));
                },
            );
        });
    }

    /**
     * Копирует результат следующего законченного render-кадра и только затем
     * останавливает сцену. Полученный release возобновляет её после всех lease.
     */
    captureNextRenderFrameAndPause<T>(
        reason: string,
        capture: (canvas: HTMLCanvasElement) => T,
    ): Promise<RenderFrameCapture<T>> {
        if (this._disposed) {
            return Promise.reject(new Error("BaseApp disposed before render-frame capture"));
        }

        return new Promise<RenderFrameCapture<T>>((resolve, reject) => {
            let settled = false;
            this.queueAfterNextRenderFrame(
                (canvas) => {
                    if (settled) return;
                    settled = true;
                    try {
                        const value = capture(canvas);
                        const release = this.acquireRenderPause(reason);
                        resolve({ value, release });
                    } catch (error) {
                        reject(error);
                    }
                },
                () => {
                    if (settled) return;
                    settled = true;
                    reject(new Error("BaseApp disposed before render-frame capture"));
                },
            );
        });
    }

    private flushAfterRenderFrameRequests() {
        if (this._disposed || this._afterRenderFrameRequests.size === 0) return;

        const requests = Array.from(this._afterRenderFrameRequests.values());
        this._afterRenderFrameRequests.clear();
        const canvas = this.canvas as HTMLCanvasElement;
        requests.forEach((request) => {
            try {
                request.callback(canvas);
            } catch (error) {
                console.error("[BaseApp] after-render callback failed", error);
            }
        });
    }

    onWindowResize() {
        if (this.hasEditor) {
            const rect = this.canvas_editor.getBoundingClientRect();
            this.canvas.style.position = 'absolyte';
            this.canvas.style.left = `${rect.left}px`
            this.canvas.style.top = `${rect.top}px`

        }
        // if (window.innerHeight <= 600) {
        // } else {
        // 	this.enableRender = true;
        // }

        if (this.targetCamera.type === 'PerspectiveCamera') {
            const camera = this.perspectCamera;
            camera.fov = this.FOV;
            camera.aspect = this.width / this.height;

            camera.updateProjectionMatrix();
        }
        if (true)
        // else
        {
            const camera = this.orthographicCamera;
            camera.left = this.width / -2;
            camera.right = this.width / 2;
            camera.top = this.height / 2;
            camera.bottom = this.height / -2;


            camera.updateProjectionMatrix();
        }
        // //@ts-ignore
        // this.camera.updateProjectionMatrix();


        this.renderer.setSize(this.width, this.height);
        // this.composer.reset();
        this.applyRenderPixelRatio();
        this.composer?.setSize(this.width * this.options.base.scaleResolution, this.height * this.options.base.scaleResolution);
        this.syncEffectPassScales();
        this._handTracking?.syncBounds();

    }

    startDraw() {
        if (this._hasStartedDraw) return;
        this._hasStartedDraw = true;
        this.initBaseGUI();
        this.initGUI();
        this.initGUIEnd();

        /* 		this.options.gui.expanded = false;
                this.mainGroup.add(this.groupLines);
                const lastLine = MountainsGUI.initLines(this.groupLines);
    	
                this.select(lastLine ?
                    lastLine.points[lastLine.points.length - 1].debugCircle :
                    null);
                this.select(null); */

        //вызвать надо обязательно - для интерфейса) либо select
        // MountainsGUI.initGuiTabLines();
        // this.mainGroup.scale.set(0.1,0.1,0.1);


        this._releaseVisualViewport = visualViewportState.acquire({ onChange: this._onResize });
        const resizeTarget = this.canvas?.parentElement || this.div_click;
        if (resizeTarget && typeof ResizeObserver !== "undefined") {
            this._resizeObserver = new ResizeObserver(this._onResize);
            this._resizeObserver.observe(resizeTarget);
        }
        window.addEventListener('mousemove', this._onMouseMove)
        window.addEventListener('mousedown', this._onMouseDown)
        window.addEventListener('mouseup', this._onMouseUp)
        document.addEventListener('visibilitychange', this._onVisibilityChange);
        window.addEventListener('focus', this._onWindowFocus);
        window.addEventListener('blur', this._onWindowBlur);
        window.addEventListener('pageshow', this._onPageShow);
        window.addEventListener('pagehide', this._onPageHide);
        this.onWindowResize();


        this.updateDPos();
        if (!this.hasEditor) {
            this._documentVisible = this.readDocumentVisible();
            this._windowFocused = this.readWindowFocused();
            this.syncRenderLoopActivity();
        }
    }


    baseGroup: FolderApi | null

    protected initBaseGUI() {
        if (this.hasEditor) return;
        if (!this.baseGroup) this.baseGroup = this.options?.gui.addFolder({ title: 'Base', expanded: this.options.hasDebug });
        if (!this.baseGroup) return;

        const baseBackgroundColor = this.baseGroup.addInput(this.options.base, 'backColor', {
            label: "backColor",
        }).on('change', (ev) => {
            this.scene.background = new THREE.Color(ev.value);
            this.options.saveBase();
        });
        addConfigDescriptionList({
            folder: this.baseGroup,
            items: BASE_ROOT_INFO,
        });
        addConfigFieldHelpOverlay({
            folder: this.baseGroup,
            title: "Базовые параметры приложения",
            fields: [
                { api: baseBackgroundColor, ...BASE_ROOT_FIELDS.backColor },
            ],
        });

        // Hand Tracking — input-фича, а не камера: отдельная папка, чтобы слот
        // Base → Camera остался за камерой разработки (CAMERA_RUNTIME_RULES.ru.md).
        this.initHandTrackingGUI(this.baseGroup);

        if (!this.usesExternalDevelopmentCameraControl()) {
            const developmentCamera = this.baseGroup.addFolder({
                title: "Development Camera",
                expanded: false,
            });
            developmentCamera.addMonitor(this._developmentCameraOwnerMonitor, "owner", {
                label: "owner",
                interval: 300,
            });
            // Все камерные контролы живут в одной канонической папке:
            // проекция и Reset 00 переехали сюда с корня Base.
            const developmentProjection = developmentCamera.addInput(this.options.base, "hasOrthographicCamera", {
                label: "hasOrthographicCamera",
            }).on("change", () => {
                this.initCamera();
                this.onWindowResize();
                this.saveCamera();
            });
            const developmentConfig = this.getDevelopmentCameraConfig();
            const saveDevelopmentCamera = () => {
                this.options.base.speed = developmentConfig.speed;
                this.options.saveBase();
                this.syncDevelopmentCameraMode();
            };
            const developmentEnabled = developmentCamera.addInput(developmentConfig, "enabled", { label: "enabled" }).on("change", saveDevelopmentCamera);
            const developmentFollow = developmentCamera.addInput(developmentConfig, "followActor", { label: "follow actor" }).on("change", saveDevelopmentCamera);
            const developmentCapture = developmentCamera.addInput(developmentConfig, "captureInput", { label: "camera input" }).on("change", saveDevelopmentCamera);
            const developmentSpeed = developmentCamera.addInput(developmentConfig, "speed", { label: "speed", min: 0.01, max: 5000, step: 0.01 }).on("change", saveDevelopmentCamera);
            const developmentBoost = developmentCamera.addInput(developmentConfig, "boost", { label: "shift boost", min: 1, max: 20, step: 0.1 }).on("change", saveDevelopmentCamera);
            const developmentFocus = developmentCamera.addInput(developmentConfig, "focusOnEnable", { label: "focus on enable" }).on("change", saveDevelopmentCamera);
            const developmentVerticalAxis = developmentCamera.addInput(developmentConfig, "verticalAxis", {
                label: "vertical axis",
                options: {
                    World: "world",
                    "Camera Up": "cameraUp",
                    "Actor Up": "actorUp",
                },
            }).on("change", saveDevelopmentCamera);
            addConfigEnableBinding({
                folder: developmentCamera,
                model: developmentConfig as unknown as Record<string, any>,
                key: "enabled",
                onChange: saveDevelopmentCamera,
                tooltip: "Development Camera",
            });
            addConfigDescriptionList({
                folder: developmentCamera,
                items: BASE_DEVELOPMENT_CAMERA_INFO,
            });
            addConfigFieldHelpOverlay({
                folder: developmentCamera,
                title: "Параметры камеры разработки",
                fields: [
                    { api: developmentProjection, ...BASE_ROOT_FIELDS.hasOrthographicCamera },
                    { api: developmentEnabled, ...BASE_DEVELOPMENT_CAMERA_FIELDS.enabled },
                    { api: developmentFollow, ...BASE_DEVELOPMENT_CAMERA_FIELDS.followActor },
                    { api: developmentCapture, ...BASE_DEVELOPMENT_CAMERA_FIELDS.captureInput },
                    { api: developmentSpeed, ...BASE_DEVELOPMENT_CAMERA_FIELDS.speed },
                    { api: developmentBoost, ...BASE_DEVELOPMENT_CAMERA_FIELDS.boost },
                    { api: developmentFocus, ...BASE_DEVELOPMENT_CAMERA_FIELDS.focusOnEnable },
                    { api: developmentVerticalAxis, ...BASE_DEVELOPMENT_CAMERA_FIELDS.verticalAxis },
                ],
            });
            addConfigResetButton({
                folder: developmentCamera,
                target: developmentConfig as unknown as Record<string, any>,
                getDefaults: () => ({
                    enabled: false,
                    followActor: true,
                    captureInput: true,
                    speed: 10,
                    boost: 6,
                    focusOnEnable: false,
                    verticalAxis: "world",
                }),
                onReset: saveDevelopmentCamera,
                tooltip: "Reset Development Camera",
            });
            developmentCamera.addButton({ title: "Focus actor" }).on("click", () => this.focusDevelopmentCameraActor());
            developmentCamera.addButton({ title: "Reset to actor" }).on("click", () => this.resetDevelopmentCameraToActor());
            const resetZeroButton = developmentCamera.addButton({ title: "Reset 00" }).on("click", () => {
                this.targetCamera.zoom = 1;
                this.targetCamera.setRotationFromEuler(new Euler());
                this.targetCamera.position.copy(new Vector3(0, 0, 10));
                // Orbit-target тоже в ноль, иначе на следующем кадре controls
                // вернут камеру взглядом на прежний target.
                this.keyboard?.initPos(new Vector3(0, 0, 10), new Vector3(0, 0, 0), 1);
            });
            resetZeroButton.element.title = "Камера в проектный ноль: позиция (0,0,10), взгляд на (0,0,0)";
        }

        const touchControlsFolder = this.baseGroup.addFolder({
            title: "Touch Controls",
            expanded: false,
        });
        const touchControls = this.touchControlsSettings.config;
        const saveTouchControls = () => {
            this.touchControlsSettings.publish();
            this.options.base.touchControls = touchControls;
            this.options.saveBase();
            (touchControlsFolder as any).refresh?.();
        };
        const touchDeviceMode = touchControlsFolder.addInput(touchControls, "deviceMode", {
            label: "Device",
            options: {
                Auto: "auto",
                Desktop: "desktop",
                Touch: "touch",
            },
        }).on("change", saveTouchControls);
        const touchMode = touchControlsFolder.addInput(touchControls, "mode", {
            label: "First touch",
            options: {
                "Flight (Полёт)": "FLIGHT",
                "Camera (Камера)": "CAMERA",
            },
        }).on("change", saveTouchControls);
        const touchJoystickSize = touchControlsFolder.addInput(touchControls, "joystickSize", {
            label: "Joystick size",
            min: 80,
            max: 200,
            step: 1,
        }).on("change", saveTouchControls);
        const touchActionButtonSize = touchControlsFolder.addInput(touchControls, "actionButtonSize", {
            label: "Button size",
            min: 44,
            max: 96,
            step: 1,
        }).on("change", saveTouchControls);
        addConfigDescriptionList({
            folder: touchControlsFolder,
            items: BASE_TOUCH_CONTROLS_INFO,
        });
        addConfigFieldHelpOverlay({
            folder: touchControlsFolder,
            title: "Параметры сенсорного управления",
            fields: [
                { api: touchDeviceMode, ...BASE_TOUCH_CONTROLS_FIELDS.deviceMode },
                { api: touchMode, ...BASE_TOUCH_CONTROLS_FIELDS.mode },
                { api: touchJoystickSize, ...BASE_TOUCH_CONTROLS_FIELDS.joystickSize },
                { api: touchActionButtonSize, ...BASE_TOUCH_CONTROLS_FIELDS.actionButtonSize },
            ],
        });
        addConfigResetButton({
            folder: touchControlsFolder,
            target: touchControls as unknown as Record<string, any>,
            getDefaults: () => ({ ...TOUCH_CONTROLS_CONFIG_DEFAULTS }),
            onReset: saveTouchControls,
            tooltip: "Reset Touch Controls",
        });

        const debugDrawFolder = this.baseGroup.addFolder({
            title: "DebugDraw",
            expanded: false,
        });
        const debugLineWidth = debugDrawFolder.addInput(this.options.base.debugDraw, 'line_w', { label: "line_w", min: 0.05, max: 20, step: 0.01 }).on('change', () => {
            this.options.saveBase();
        });
        const debugVectorScale = debugDrawFolder.addInput(this.options.base.debugDraw, 'vec_scale', { label: "vec_scale", min: 0, max: 20, step: 0.001 }).on('change', () => {
            this.options.saveBase();
        });
        const debugPointSize = debugDrawFolder.addInput(this.options.base.debugDraw, 'circle_s', { label: "circle_s", min: 0.05, max: 20, step: 0.01 }).on('change', () => {
            this.options.saveBase();
        });
        const debugWorldFrameSize = debugDrawFolder.addInput(this.options.base.debugDraw, 'axes_size', { label: "frame size", min: 0.01, max: 10000, step: 0.01 }).on('change', () => {
            this.syncWorldAxes();
            this.options.saveBase();
        });
        const debugDrawConfig = this.options.base.debugDraw as Record<string, any>;
        addConfigDebugToggle({
            folder: debugDrawFolder,
            model: debugDrawConfig,
            key: "show_axes",
            tooltip: "Показать мировую сетку и XYZ-оси",
            legend: BASE_DEBUG_DRAW_LEGEND.map((item) => ({
                ...item,
                channel: {
                    isEnabled: () => debugDrawConfig[item.channelKey] !== false,
                    setEnabled: (enabled: boolean) => {
                        debugDrawConfig[item.channelKey] = enabled;
                        this.syncWorldAxes();
                        this.options.saveBase();
                    },
                },
            })),
            onChange: () => {
                this.syncWorldAxes();
                this.options.saveBase();
            },
        });
        addConfigDescriptionList({
            folder: debugDrawFolder,
            items: BASE_DEBUG_DRAW_INFO,
        });
        addConfigFieldHelpOverlay({
            folder: debugDrawFolder,
            title: "Параметры отладочной геометрии",
            fields: [
                { api: debugLineWidth, ...BASE_DEBUG_DRAW_FIELDS.line_w },
                { api: debugVectorScale, ...BASE_DEBUG_DRAW_FIELDS.vec_scale },
                { api: debugPointSize, ...BASE_DEBUG_DRAW_FIELDS.circle_s },
                { api: debugWorldFrameSize, ...BASE_DEBUG_DRAW_FIELDS.axes_size },
            ],
        });
        addConfigResetButton({
            folder: debugDrawFolder,
            target: this.options.base.debugDraw,
            getDefaults: () => ({
                line_w: 1,
                vec_scale: 1,
                circle_s: 1,
                show_axes: false,
                show_grid: true,
                show_axis_lines: true,
                axes_size: 5,
            }),
            onReset: () => {
                this.syncWorldAxes();
                this.options.saveBase();
            },
            tooltip: "Reset DebugDraw",
        });

        const renderQualityFolder = this.baseGroup.addFolder({
            title: "Render quality",
            expanded: false,
        });
        const saveRenderQuality = () => {
            this.applyRenderPixelRatio();
            this.options.saveBase();
            this.onWindowResize();
            (renderQualityFolder as any).refresh?.();
        };
        const renderQuality = this.getRenderQualityConfig();
        const renderPixelRatioMode = renderQualityFolder.addInput(renderQuality, "pixelRatioMode", {
            label: "pixel ratio",
            options: {
                Автоматически: "auto",
                Вручную: "manual",
            },
        }).on("change", saveRenderQuality);
        const renderAutoMax = renderQualityFolder.addInput(renderQuality, "maxPixelRatio", { label: "auto max", min: 0.5, max: 3, step: 0.05 }).on("change", saveRenderQuality);
        const renderManualDpr = renderQualityFolder.addInput(renderQuality, "pixelRatio", { label: "manual", min: 0.5, max: 3, step: 0.05 }).on("change", saveRenderQuality);
        const renderCanvasScale = renderQualityFolder.addInput(this.options.base, 'scaleResolution', { label: 'Canvas scale', min: 0.15, max: 4.0, step: 0.01 }).on('change', saveRenderQuality);
        const renderDeviceDpr = renderQualityFolder.addMonitor(this._renderQualityStats, "devicePixelRatio", { label: "device DPR", format: (v: number) => v.toFixed(2) });
        const renderEffectiveDpr = renderQualityFolder.addMonitor(this._renderQualityStats, "effectivePixelRatio", { label: "active DPR", format: (v: number) => v.toFixed(2) });
        const renderActiveScale = renderQualityFolder.addMonitor(this._renderQualityStats, "canvasScale", { label: "active scale", format: (v: number) => v.toFixed(2) });
        const renderWidth = renderQualityFolder.addMonitor(this._renderQualityStats, "renderWidth", { label: "render W", format: (v: number) => String(Math.round(v)) });
        const renderHeight = renderQualityFolder.addMonitor(this._renderQualityStats, "renderHeight", { label: "render H", format: (v: number) => String(Math.round(v)) });
        addConfigDescriptionList({
            folder: renderQualityFolder,
            items: BASE_RENDER_QUALITY_INFO,
        });
        addConfigFieldHelpOverlay({
            folder: renderQualityFolder,
            title: "Параметры качества рендера",
            fields: [
                { api: renderPixelRatioMode, ...BASE_RENDER_QUALITY_FIELDS.pixelRatioMode },
                { api: renderAutoMax, ...BASE_RENDER_QUALITY_FIELDS.maxPixelRatio },
                { api: renderManualDpr, ...BASE_RENDER_QUALITY_FIELDS.pixelRatio },
                { api: renderCanvasScale, ...BASE_RENDER_QUALITY_FIELDS.scaleResolution },
                { api: renderDeviceDpr, ...BASE_RENDER_QUALITY_FIELDS.devicePixelRatio },
                { api: renderEffectiveDpr, ...BASE_RENDER_QUALITY_FIELDS.effectivePixelRatio },
                { api: renderActiveScale, ...BASE_RENDER_QUALITY_FIELDS.canvasScale },
                { api: renderWidth, ...BASE_RENDER_QUALITY_FIELDS.renderWidth },
                { api: renderHeight, ...BASE_RENDER_QUALITY_FIELDS.renderHeight },
            ],
        });
        addConfigResetButton({
            folder: renderQualityFolder,
            target: renderQuality,
            getDefaults: () => ({ pixelRatioMode: "auto", pixelRatio: 1, maxPixelRatio: 2 }),
            onReset: () => {
                this.options.base.scaleResolution = 1;
                saveRenderQuality();
            },
            tooltip: "Reset Render quality",
        });

        const assetPreloadFolder = this.baseGroup.addFolder({
            title: "Asset preload",
            expanded: false,
        });
        const assetPreload = this.getAssetPreloadConfig();
        const saveAssetPreload = () => {
            this.getAssetPreloadConfig();
            this.options.saveBase();
            (assetPreloadFolder as any).refresh?.();
        };
        const preloadEnabled = assetPreloadFolder.addInput(assetPreload, "enabled", { label: "background" }).on("change", saveAssetPreload);
        const preloadMobile = assetPreloadFolder.addInput(assetPreload, "mobile", { label: "mobile" }).on("change", saveAssetPreload);
        const preloadCharacters = assetPreloadFolder.addInput(assetPreload, "characters", { label: "characters" }).on("change", saveAssetPreload);
        const preloadCreatures = assetPreloadFolder.addInput(assetPreload, "creatures", { label: "creatures" }).on("change", saveAssetPreload);
        const preloadTrees = assetPreloadFolder.addInput(assetPreload, "trees", { label: "trees" }).on("change", saveAssetPreload);
        addConfigEnableBinding({
            folder: assetPreloadFolder,
            model: assetPreload,
            key: "enabled",
            onChange: saveAssetPreload,
            tooltip: "Asset preload",
        });
        addConfigDescriptionList({
            folder: assetPreloadFolder,
            items: BASE_ASSET_PRELOAD_INFO,
        });
        addConfigFieldHelpOverlay({
            folder: assetPreloadFolder,
            title: "Параметры фоновой загрузки",
            fields: [
                { api: preloadEnabled, ...BASE_ASSET_PRELOAD_FIELDS.enabled },
                { api: preloadMobile, ...BASE_ASSET_PRELOAD_FIELDS.mobile },
                { api: preloadCharacters, ...BASE_ASSET_PRELOAD_FIELDS.characters },
                { api: preloadCreatures, ...BASE_ASSET_PRELOAD_FIELDS.creatures },
                { api: preloadTrees, ...BASE_ASSET_PRELOAD_FIELDS.trees },
            ],
        });
        addConfigResetButton({
            folder: assetPreloadFolder,
            target: assetPreload,
            getDefaults: () => ({ enabled: false, mobile: false, characters: true, creatures: true, trees: true }),
            onReset: saveAssetPreload,
            tooltip: "Reset Asset preload",
        });

        const loader = this.options.base.loader = createSoulmineLoaderConfig(this.options.base.loader);
        const loaderFolder = this._launcherRuntime
            ? null
            : this.baseGroup.addFolder({
                title: "Loader & transitions",
                expanded: false,
            });
        const saveLoader = () => {
            this.options.base.loader = loader;
            if (!this._launcherRuntime) applySoulmineLoaderConfigToDocument(loader);
            this.options.saveBase();
            (loaderFolder as any)?.refresh?.();
        };
        let localTransitionMode: any = null;
        if (loaderFolder) {
        const loaderProfile = loaderFolder.addInput(loader, "profile", {
            label: "profile",
            options: {
                Auto: "auto",
                Development: "development",
                Release: "release",
            },
        }).on("change", saveLoader);
        addConfigSectionBlade({
            folder: loaderFolder,
            title: "DEVELOPMENT",
            accent: "#3ddc97",
            tooltip: "Development loader profile",
        });
        const loaderCriticalBackdrop = loaderFolder.addInput(loader, "criticalBackdropOpacity", {
            label: "criticalBackdropOpacity",
            min: 0,
            max: 1,
            step: 0.01,
        }).on("change", saveLoader);
        const loaderCriticalMinimum = loaderFolder.addInput(loader, "criticalMinimumVisibleMs", {
            label: "criticalMinimumVisibleMs",
            min: 0,
            max: 10000,
            step: 10,
        }).on("change", saveLoader);
        addConfigSectionBlade({
            folder: loaderFolder,
            title: "RELEASE",
            accent: "#f6ad55",
            tooltip: "Release loader profile",
        });
        const loaderReleaseCriticalBackdrop = loaderFolder.addInput(loader, "releaseCriticalBackdropOpacity", {
            label: "releaseCriticalBackdropOpacity",
            min: 0,
            max: 1,
            step: 0.01,
        }).on("change", saveLoader);
        const loaderReleaseCriticalMinimum = loaderFolder.addInput(loader, "releaseCriticalMinimumVisibleMs", {
            label: "releaseCriticalMinimumVisibleMs",
            min: 0,
            max: 10000,
            step: 10,
        }).on("change", saveLoader);
        addConfigSectionBlade({
            folder: loaderFolder,
            title: "BACKGROUND",
            accent: "#55d6ff",
            tooltip: "Non-blocking background phase",
        });
        const loaderBackgroundBackdrop = loaderFolder.addInput(loader, "backgroundBackdropOpacity", {
            label: "backgroundBackdropOpacity",
            min: 0,
            max: 1,
            step: 0.01,
        }).on("change", saveLoader);
        addConfigDescriptionList({
            folder: loaderFolder,
            items: BASE_LOADER_INFO,
        });
        addConfigFieldHelpOverlay({
            folder: loaderFolder,
            title: "Параметры загрузки",
            fields: [
                { api: loaderProfile, ...BASE_LOADER_FIELDS.profile },
                { api: loaderCriticalBackdrop, ...BASE_LOADER_FIELDS.criticalBackdropOpacity },
                { api: loaderReleaseCriticalBackdrop, ...BASE_LOADER_FIELDS.releaseCriticalBackdropOpacity },
                { api: loaderBackgroundBackdrop, ...BASE_LOADER_FIELDS.backgroundBackdropOpacity },
                { api: loaderCriticalMinimum, ...BASE_LOADER_FIELDS.criticalMinimumVisibleMs },
                { api: loaderReleaseCriticalMinimum, ...BASE_LOADER_FIELDS.releaseCriticalMinimumVisibleMs },
            ],
        });

        const transitionFolder = loaderFolder.addFolder({
            title: "Project transition",
            expanded: false,
        });
        const transitionMode = localTransitionMode = transitionFolder.addBlade({
            view: "list",
            label: "mode",
            value: loader.transition.mode,
            options: [
                { text: "Fade", value: "fade" },
                { text: "Wind dissolve", value: "wind-dissolve" },
            ],
        } as any) as any;
        transitionMode.on("change", (event: { value: "fade" | "wind-dissolve" }) => {
            loader.transition.mode = event.value;
            saveLoader();
        });
        const transitionDuration = transitionFolder.addInput(loader.transition, "fadeDurationMs", {
            label: "fadeDurationMs",
            min: 0,
            max: 10000,
            step: 10,
        }).on("change", saveLoader);
        const transitionEasing = transitionFolder.addInput(loader.transition, "fadeEasing", {
            label: "fadeEasing",
        }).on("change", saveLoader);
        addConfigDescriptionList({
            folder: transitionFolder,
            items: BASE_PROJECT_TRANSITION_INFO,
        });
        addConfigFieldHelpOverlay({
            folder: transitionFolder,
            title: "Параметры перехода между проектами",
            fields: [
                { api: transitionMode, ...BASE_PROJECT_TRANSITION_FIELDS.mode },
                { api: transitionDuration, ...BASE_PROJECT_TRANSITION_FIELDS.fadeDurationMs },
                { api: transitionEasing, ...BASE_PROJECT_TRANSITION_FIELDS.fadeEasing },
            ],
        });
        addConfigResetButton({
            folder: transitionFolder,
            target: loader.transition as unknown as Record<string, any>,
            getDefaults: () => createSoulmineLoaderConfig().transition,
            onReset: () => {
                transitionMode.value = loader.transition.mode;
                saveLoader();
            },
            tooltip: "Reset Project transition",
        });

        const windFolder = transitionFolder.addFolder({
            title: "Wind dissolve",
            expanded: false,
        });
        const windDissolveEnabled = windFolder.addInput(loader.transition.windDissolve, "enabled", {
            label: "enabled",
        }).on("change", saveLoader);
        const windDissolveSpeed = windFolder.addInput(loader.transition.windDissolve, "speed", {
            label: "speed",
            min: 0.01,
            max: 20,
            step: 0.01,
        }).on("change", saveLoader);
        const windDissolveDirection = windFolder.addInput(loader.transition.windDissolve, "directionDeg", {
            label: "directionDeg", min: -180, max: 180, step: 1,
        }).on("change", saveLoader);
        const windDissolveNoiseScale = windFolder.addInput(loader.transition.windDissolve, "noiseScale", {
            label: "noiseScale", min: 0.25, max: 30, step: 0.05,
        }).on("change", saveLoader);
        const windDissolveTurbulence = windFolder.addInput(loader.transition.windDissolve, "turbulence", {
            label: "turbulence", min: 0, max: 1, step: 0.01,
        }).on("change", saveLoader);
        const windDissolveSmear = windFolder.addInput(loader.transition.windDissolve, "smear", {
            label: "smear", min: 0, max: 0.45, step: 0.005,
        }).on("change", saveLoader);
        const windDissolveEdgeSoftness = windFolder.addInput(loader.transition.windDissolve, "edgeSoftness", {
            label: "edgeSoftness", min: 0.001, max: 0.25, step: 0.001,
        }).on("change", saveLoader);
        const windDissolveColor = windFolder.addInput(loader.transition.windDissolve, "color", {
            label: "color",
        }).on("change", saveLoader);
        const windDissolveLifetime = windFolder.addInput(loader.transition.windDissolve, "lifetimeMs", {
            label: "lifetimeMs",
            min: 16,
            max: 30000,
            step: 10,
        }).on("change", saveLoader);
        addConfigEnableBinding({
            folder: windFolder,
            model: loader.transition.windDissolve as unknown as Record<string, any>,
            key: "enabled",
            onChange: saveLoader,
            tooltip: "Wind dissolve shader",
        });
        addConfigDescriptionList({
            folder: windFolder,
            items: BASE_WIND_DISSOLVE_INFO,
        });
        addConfigFieldHelpOverlay({
            folder: windFolder,
            title: "Параметры Wind dissolve shader",
            fields: [
                { api: windDissolveEnabled, ...BASE_WIND_DISSOLVE_FIELDS.enabled },
                { api: windDissolveSpeed, ...BASE_WIND_DISSOLVE_FIELDS.speed },
                { api: windDissolveDirection, ...BASE_WIND_DISSOLVE_FIELDS.directionDeg },
                { api: windDissolveNoiseScale, ...BASE_WIND_DISSOLVE_FIELDS.noiseScale },
                { api: windDissolveTurbulence, ...BASE_WIND_DISSOLVE_FIELDS.turbulence },
                { api: windDissolveSmear, ...BASE_WIND_DISSOLVE_FIELDS.smear },
                { api: windDissolveEdgeSoftness, ...BASE_WIND_DISSOLVE_FIELDS.edgeSoftness },
                { api: windDissolveColor, ...BASE_WIND_DISSOLVE_FIELDS.color },
                { api: windDissolveLifetime, ...BASE_WIND_DISSOLVE_FIELDS.lifetimeMs },
            ],
        });
        addConfigResetButton({
            folder: windFolder,
            target: loader.transition.windDissolve as unknown as Record<string, any>,
            getDefaults: () => createSoulmineLoaderConfig().transition.windDissolve,
            onReset: saveLoader,
            tooltip: "Reset Wind dissolve shader",
        });
        }

        const presetTransition = loader.presetTransition;
        const presetTransitionFolder = (loaderFolder ?? this.baseGroup).addFolder({
            title: this._launcherRuntime ? "Preset transition · PROJECT" : "Preset transition",
            expanded: false,
        });
        this._presetTransitionGuiElement = presetTransitionFolder.element;
        const savePresetTransition = () => {
            normalizeProjectPresetTransitionConfigInPlace(presetTransition);
            saveLoader();
            (presetTransitionFolder as any).refresh?.();
        };
        const presetLoadMode = presetTransitionFolder.addInput(presetTransition, "loadMode", {
            label: "loadMode",
            options: {
                Auto: "auto",
                Live: "live",
            },
        }).on("change", savePresetTransition);
        const presetDuration = presetTransitionFolder.addInput(presetTransition, "durationMs", {
            label: "durationMs",
            min: 0,
            max: 30000,
            step: 10,
        }).on("change", savePresetTransition);
        addCustomBezierControl({
            folder: presetTransitionFolder,
            model: presetTransition as unknown as Record<string, any>,
            curveKey: "easing",
            presetKey: "easingPreset",
            labelPreset: "easing preset",
            labelCurve: "easing curve",
            onChange: savePresetTransition,
        });
        const presetDiscreteAt = presetTransitionFolder.addInput(
            presetTransition,
            "discreteSwitchAt",
            { label: "discreteSwitchAt", min: 0, max: 1, step: 0.01 },
        ).on("change", savePresetTransition);
        const presetRebuildAt = presetTransitionFolder.addInput(
            presetTransition,
            "rebuildSwitchAt",
            { label: "rebuildSwitchAt", min: 0, max: 1, step: 0.01 },
        ).on("change", savePresetTransition);
        const presetGuiRefresh = presetTransitionFolder.addInput(
            presetTransition,
            "guiRefreshHz",
            { label: "guiRefreshHz", min: 0, max: 30, step: 1 },
        ).on("change", savePresetTransition);
        const presetRetarget = presetTransitionFolder.addInput(presetTransition, "retargetPolicy", {
            label: "retargetPolicy",
            options: {
                "From current": "from-current",
                Rollback: "rollback",
            },
        }).on("change", savePresetTransition);
        const presetManualEdit = presetTransitionFolder.addInput(
            presetTransition,
            "manualEditPolicy",
            {
                label: "manualEditPolicy",
                options: {
                    "Accept current": "accept-current",
                    Rollback: "rollback",
                },
            },
        ).on("change", savePresetTransition);
        addConfigDescriptionList({
            folder: presetTransitionFolder,
            items: BASE_PRESET_TRANSITION_INFO,
        });
        addConfigFieldHelpOverlay({
            folder: presetTransitionFolder,
            title: "Переход между Project Save вариантами",
            fields: [
                { api: presetLoadMode, ...BASE_PRESET_TRANSITION_FIELDS.loadMode },
                { api: presetDuration, ...BASE_PRESET_TRANSITION_FIELDS.durationMs },
                { api: presetDiscreteAt, ...BASE_PRESET_TRANSITION_FIELDS.discreteSwitchAt },
                { api: presetRebuildAt, ...BASE_PRESET_TRANSITION_FIELDS.rebuildSwitchAt },
                { api: presetGuiRefresh, ...BASE_PRESET_TRANSITION_FIELDS.guiRefreshHz },
                { api: presetRetarget, ...BASE_PRESET_TRANSITION_FIELDS.retargetPolicy },
                { api: presetManualEdit, ...BASE_PRESET_TRANSITION_FIELDS.manualEditPolicy },
            ],
        });
        addConfigResetButton({
            folder: presetTransitionFolder,
            target: presetTransition as unknown as Record<string, any>,
            getDefaults: () => createSoulmineLoaderConfig().presetTransition,
            onReset: savePresetTransition,
            tooltip: "Reset Preset transition",
        });
        if (loaderFolder) {
            addConfigResetButton({
                folder: loaderFolder,
                target: loader as unknown as Record<string, any>,
                getDefaults: () => createSoulmineLoaderConfig(),
                onReset: () => {
                    if (localTransitionMode) localTransitionMode.value = loader.transition.mode;
                    saveLoader();
                },
                tooltip: "Reset Loader & transitions",
            });
        }

        // this.baseGroup.addInput(this.options.base, 'opacity').on('change', (ev) => {
        // 	this.options.saveBase();
        // 	if (exampleRect) {
        // 		//@ts-ignore
        // 		exampleRect?.material.opacity = ev.value;
        // 		exampleRect.visible = ev.value > 0.;
        // 	}
        // });

        /* this.options.gui.addInput(this.options.base, "objectColor").on('change', (ev) => {
            this.options.saveBase();
            //@ts-ignore
            this.sphere.material.color = new Color(ev.value)
        }); */


        // const foladerDPos = this.baseGroup.addFolder({ title: "dPos ", expanded: false });
        // foladerDPos.addInput(this.options.base, "dPos").on('change', (ev) => {
        //     this.options.saveBase();
        //     this.updateDPos();
        // })

        // foladerDPos.addInput(this.options.base, "dRot").on('change', (ev) => {
        //     this.options.saveBase()
        //     this.updateDPos();
        // });
        // this.updateDPos();


        this.lights?.initGUI(this.options.gui);
    }

    private ensureHandTrackingController() {
        if (this._handTracking) return this._handTracking;
        if (!this.options.base.handTracking) {
            this.options.base.handTracking = createHandTrackingSystemConfig();
        }
        this._handTracking = new HandTrackingController({
            canvas: this.canvas,
            mountTarget: this.div_click,
            inputRouter: this.inputRouter,
            config: this.options.base.handTracking,
            onConfigChanged: () => this.options.saveBase(),
        });
        return this._handTracking;
    }

    private initHandTrackingGUI(parent: FolderApi) {
        const controller = this.ensureHandTrackingController();
        const config = controller.config;
        const session = config.session;
        const tracker = config.tracker;
        const overlay = config.overlay;
        const capture = config.capture;
        const joystick = config.joystick;
        const gate = joystick.gate;
        const folder = parent.addFolder({
            title: "Hand Tracking",
            expanded: false,
        });
        const refresh = () => (folder as any).refresh?.();

        addConfigEnableBinding({
            folder,
            model: session as unknown as Record<string, any>,
            key: "trackingEnabled",
            tooltip: "Запустить / остановить распознавание рук",
            onChange: () => {
                void controller.setTrackingEnabled(session.trackingEnabled).finally(refresh);
            },
        });
        addConfigDebugToggle({
            folder,
            model: session as unknown as Record<string, any>,
            key: "debugOverlayEnabled",
            tooltip: "Показать точки, neutral и управляющие векторы поверх рендера",
            legend: BASE_HAND_TRACKING_DEBUG_LEGEND.map((item) => ({
                ...item,
                channel: {
                    isEnabled: () => (overlay as any)[item.channelKey] !== false,
                    setEnabled: (enabled: boolean) => {
                        (overlay as any)[item.channelKey] = enabled;
                        controller.applyOverlayConfig();
                        refresh();
                    },
                },
            })),
            onChange: (enabled) => controller.setDebugOverlayEnabled(enabled),
        });
        addConfigDescriptionList({ folder, items: BASE_HAND_TRACKING_INFO });

        const joystickEnabled = folder.addInput(session, "joystickEnabled", { label: "joystickEnabled" })
            .on("change", async (event) => {
                await controller.setJoystickEnabled(event.value === true);
                refresh();
            });
        const requirePose = folder.addInput(session, "requirePose", { label: "requirePose" })
            .on("change", (event) => controller.setRequirePose(event.value === true));
        const preferredHand = folder.addInput(session, "preferredHand", {
            label: "preferredHand",
            options: { "Любая": "ANY", "Левая": "LEFT", "Правая": "RIGHT" },
        }).on("change", (event) => controller.setPreferredHand(event.value as any));
        folder.addMonitor(controller.status, "guide", { label: "Подсказка", interval: 120 });
        addConfigFieldHelpOverlay({
            folder,
            title: "Управление руками",
            fields: [
            { api: joystickEnabled, ...BASE_HAND_TRACKING_FIELDS.joystickEnabled },
            { api: requirePose, ...BASE_HAND_TRACKING_FIELDS.requirePose },
            { api: preferredHand, ...BASE_HAND_TRACKING_FIELDS.preferredHand },
            ],
        });

        const runtimeFolder = folder.addFolder({ title: "Vision source", expanded: false });
        addConfigDescriptionList({ folder: runtimeFolder, items: BASE_HAND_TRACKING_VISION_INFO });
        const applyTracker = async (event?: { last?: boolean }) => {
            if (event?.last === false) return;
            await controller.applyTrackerConfig();
            refresh();
        };
        const maxHands = runtimeFolder.addInput(tracker, "maxHands", { label: "maxHands", min: 1, max: 2, step: 1 }).on("change", applyTracker);
        const inferenceHz = runtimeFolder.addInput(tracker, "inferenceHz", { label: "inferenceHz", min: 5, max: 60, step: 1 }).on("change", applyTracker);
        const detection = runtimeFolder.addInput(tracker, "minHandDetectionConfidence", { label: "minHandDetectionConfidence", min: 0, max: 1, step: 0.01 }).on("change", applyTracker);
        const presence = runtimeFolder.addInput(tracker, "minHandPresenceConfidence", { label: "minHandPresenceConfidence", min: 0, max: 1, step: 0.01 }).on("change", applyTracker);
        const tracking = runtimeFolder.addInput(tracker, "minTrackingConfidence", { label: "minTrackingConfidence", min: 0, max: 1, step: 0.01 }).on("change", applyTracker);
        const mirror = runtimeFolder.addInput(tracker, "mirror", { label: "mirror" }).on("change", applyTracker);
        const facing = runtimeFolder.addInput(tracker, "facingMode", {
            label: "facingMode",
            options: { "Фронтальная": "user", "Внешняя": "environment" },
        }).on("change", applyTracker);
        const cameraWidth = runtimeFolder.addInput(tracker, "cameraWidth", { label: "cameraWidth", min: 160, max: 1920, step: 1 }).on("change", applyTracker);
        const cameraHeight = runtimeFolder.addInput(tracker, "cameraHeight", { label: "cameraHeight", min: 120, max: 1080, step: 1 }).on("change", applyTracker);
        const cameraFrameRate = runtimeFolder.addInput(tracker, "cameraFrameRate", { label: "cameraFrameRate", min: 5, max: 60, step: 1 }).on("change", applyTracker);
        addConfigFieldHelpOverlay({
            folder: runtimeFolder,
            title: "Распознавание рук",
            fields: [
                { api: maxHands, ...BASE_HAND_TRACKING_FIELDS.maxHands },
                { api: inferenceHz, ...BASE_HAND_TRACKING_FIELDS.inferenceHz },
                { api: detection, ...BASE_HAND_TRACKING_FIELDS.minHandDetectionConfidence },
                { api: presence, ...BASE_HAND_TRACKING_FIELDS.minHandPresenceConfidence },
                { api: tracking, ...BASE_HAND_TRACKING_FIELDS.minTrackingConfidence },
                { api: mirror, ...BASE_HAND_TRACKING_FIELDS.mirror },
                { api: facing, ...BASE_HAND_TRACKING_FIELDS.facingMode },
                { api: cameraWidth, ...BASE_HAND_TRACKING_FIELDS.cameraWidth },
                { api: cameraHeight, ...BASE_HAND_TRACKING_FIELDS.cameraHeight },
                { api: cameraFrameRate, ...BASE_HAND_TRACKING_FIELDS.cameraFrameRate },
            ],
        });
        addConfigResetButton({
            folder: runtimeFolder,
            target: tracker as unknown as Record<string, any>,
            getDefaults: () => createHandTrackingConfig() as unknown as Record<string, any>,
            tooltip: "Сбросить распознавание и webcam",
            onReset: () => { void controller.applyTrackerConfig().finally(refresh); },
        });

        const overlayFolder = folder.addFolder({ title: "Overlay", expanded: false });
        addConfigDescriptionList({ folder: overlayFolder, items: BASE_HAND_TRACKING_OVERLAY_INFO });
        const applyOverlay = () => {
            controller.applyOverlayConfig();
            syncConfigDebugToggles();
        };
        const showVideo = overlayFolder.addInput(overlay, "showVideo", { label: "showVideo" }).on("change", applyOverlay);
        const showLandmarks = overlayFolder.addInput(overlay, "showLandmarks", { label: "showLandmarks" }).on("change", applyOverlay);
        const showSkeleton = overlayFolder.addInput(overlay, "showSkeleton", { label: "showSkeleton" }).on("change", applyOverlay);
        const showIds = overlayFolder.addInput(overlay, "showLandmarkIds", { label: "showLandmarkIds" }).on("change", applyOverlay);
        const showVectors = overlayFolder.addInput(overlay, "showVectors", { label: "showVectors" }).on("change", applyOverlay);
        const showDiagnostics = overlayFolder.addInput(overlay, "showDiagnostics", { label: "showDiagnostics" }).on("change", applyOverlay);
        const viewMode = overlayFolder.addInput(overlay, "viewMode", {
            label: "viewMode",
            options: { "Весь рендер": "FULL", "Preview слева": "PREVIEW" },
        }).on("change", applyOverlay);
        const fit = overlayFolder.addInput(overlay, "fit", {
            label: "fit",
            options: { "Целиком": "CONTAIN", "С обрезкой": "COVER" },
        }).on("change", applyOverlay);
        const videoOpacity = overlayFolder.addInput(overlay, "videoOpacity", { label: "videoOpacity", min: 0, max: 1, step: 0.01 }).on("change", applyOverlay);
        const previewWidth = overlayFolder.addInput(overlay, "previewWidth", { label: "previewWidth", min: 160, max: 960, step: 1 }).on("change", applyOverlay);
        addConfigFieldHelpOverlay({
            folder: overlayFolder,
            title: "Отладочное отображение",
            fields: [
                { api: showVideo, ...BASE_HAND_TRACKING_FIELDS.showVideo },
                { api: showLandmarks, ...BASE_HAND_TRACKING_FIELDS.showLandmarks },
                { api: showSkeleton, ...BASE_HAND_TRACKING_FIELDS.showSkeleton },
                { api: showIds, ...BASE_HAND_TRACKING_FIELDS.showLandmarkIds },
                { api: showVectors, ...BASE_HAND_TRACKING_FIELDS.showVectors },
                { api: showDiagnostics, ...BASE_HAND_TRACKING_FIELDS.showDiagnostics },
                { api: viewMode, ...BASE_HAND_TRACKING_FIELDS.viewMode },
                { api: fit, ...BASE_HAND_TRACKING_FIELDS.fit },
                { api: videoOpacity, ...BASE_HAND_TRACKING_FIELDS.videoOpacity },
                { api: previewWidth, ...BASE_HAND_TRACKING_FIELDS.previewWidth },
            ],
        });
        addConfigResetButton({
            folder: overlayFolder,
            target: overlay as unknown as Record<string, any>,
            getDefaults: () => normalizeHandTrackingOverlayConfig(
                DEFAULT_HAND_TRACKING_OVERLAY_CONFIG,
            ) as unknown as Record<string, any>,
            tooltip: "Сбросить отладочное отображение",
            onReset: () => {
                controller.applyOverlayConfig();
                syncConfigDebugToggles();
            },
        });

        const poseFolder = folder.addFolder({ title: "Pose snapshot", expanded: false });
        addConfigDescriptionList({ folder: poseFolder, items: BASE_HAND_TRACKING_POSE_INFO });
        poseFolder.addButton({ title: "Сохранить жест" }).on("click", async () => {
            await controller.capturePose();
            refresh();
        });
        poseFolder.addButton({ title: "Удалить жест" }).on("click", () => {
            controller.clearPose();
            refresh();
        });
        poseFolder.addButton({ title: "Новый центр" }).on("click", () => controller.recenter());
        const saveCapture = (event?: { last?: boolean }) => {
            if (event?.last === false) return;
            controller.applyCaptureConfig();
        };
        const applyGate = (event?: { last?: boolean }) => {
            if (event?.last === false) return;
            controller.applyJoystickConfig();
        };
        const captureFrames = poseFolder.addInput(capture, "minFrames", { label: "minFrames", min: 3, max: 60, step: 1 }).on("change", saveCapture);
        const captureMin = poseFolder.addInput(capture, "minDurationMs", { label: "minDurationMs", min: 100, max: 3000, step: 10 }).on("change", saveCapture);
        const captureMax = poseFolder.addInput(capture, "maxDurationMs", { label: "maxDurationMs", min: 200, max: 5000, step: 10 }).on("change", saveCapture);
        const captureNoise = poseFolder.addInput(capture, "maxMeanDeviation", { label: "maxMeanDeviation", min: 0.001, max: 0.2, step: 0.001 }).on("change", saveCapture);
        const enterScore = poseFolder.addInput(gate, "enterScore", { label: "enterScore", min: 0, max: 1, step: 0.01 }).on("change", applyGate);
        const exitScore = poseFolder.addInput(gate, "exitScore", { label: "exitScore", min: 0, max: 1, step: 0.01 }).on("change", applyGate);
        const dwell = poseFolder.addInput(gate, "dwellMs", { label: "dwellMs", min: 0, max: 2000, step: 10 }).on("change", applyGate);
        const lossGrace = poseFolder.addInput(gate, "lossGraceMs", { label: "lossGraceMs", min: 0, max: 1000, step: 10 }).on("change", applyGate);
        poseFolder.addMonitor(controller.status, "pose", { label: "Статус жеста", interval: 120 });
        poseFolder.addMonitor(controller.status, "poseProgress", { label: "Запись", interval: 120 });
        poseFolder.addMonitor(controller.status, "poseStability", { label: "Стабильность", interval: 120 });
        poseFolder.addMonitor(controller.status, "poseScore", { label: "Совпадение", interval: 120 });
        poseFolder.addMonitor(controller.status, "activationProgress", { label: "Активация", interval: 120 });
        addConfigFieldHelpOverlay({
            folder: poseFolder,
            title: "Сохранённый жест",
            fields: [
                { api: captureFrames, ...BASE_HAND_TRACKING_FIELDS.minFrames },
                { api: captureMin, ...BASE_HAND_TRACKING_FIELDS.minDurationMs },
                { api: captureMax, ...BASE_HAND_TRACKING_FIELDS.maxDurationMs },
                { api: captureNoise, ...BASE_HAND_TRACKING_FIELDS.maxMeanDeviation },
                { api: enterScore, ...BASE_HAND_TRACKING_FIELDS.enterScore },
                { api: exitScore, ...BASE_HAND_TRACKING_FIELDS.exitScore },
                { api: dwell, ...BASE_HAND_TRACKING_FIELDS.dwellMs },
                { api: lossGrace, ...BASE_HAND_TRACKING_FIELDS.lossGraceMs },
            ],
        });
        const poseResetTarget = { capture, gate } as unknown as Record<string, any>;
        addConfigResetButton({
            folder: poseFolder,
            target: poseResetTarget,
            getDefaults: () => ({
                capture: normalizeHandPoseCaptureConfig(DEFAULT_HAND_POSE_CAPTURE_CONFIG),
                gate: normalizeHandPoseGateConfig(DEFAULT_HAND_POSE_GATE_CONFIG),
            }),
            tooltip: "Удалить жест и сбросить capture/gate",
            onReset: () => {
                controller.clearPose();
                refresh();
            },
        });

        const joystickFolder = folder.addFolder({ title: "Joystick mapping", expanded: false });
        addConfigDescriptionList({ folder: joystickFolder, items: BASE_HAND_TRACKING_JOYSTICK_INFO });
        const applyJoystick = (event?: { last?: boolean }) => {
            if (event?.last === false) return;
            controller.applyJoystickConfig();
        };
        const moveRangeX = joystickFolder.addInput(joystick, "moveRangeX", { label: "moveRangeX", min: 0.02, max: 0.5, step: 0.005 }).on("change", applyJoystick);
        const moveRangeY = joystickFolder.addInput(joystick, "moveRangeY", { label: "moveRangeY", min: 0.02, max: 0.5, step: 0.005 }).on("change", applyJoystick);
        const moveDeadzone = joystickFolder.addInput(joystick, "moveDeadzone", { label: "moveDeadzone", min: 0, max: 0.8, step: 0.01 }).on("change", applyJoystick);
        const moveExponent = joystickFolder.addInput(joystick, "moveExponent", { label: "moveExponent", min: 0.2, max: 4, step: 0.05 }).on("change", applyJoystick);
        const moveResponse = joystickFolder.addInput(joystick, "moveResponse", { label: "moveResponse", min: 0, max: 40, step: 0.5 }).on("change", applyJoystick);
        const yawRange = joystickFolder.addInput(joystick, "lookYawRangeRadians", { label: "lookYawRangeRadians", min: 0.05, max: 1.5, step: 0.01 }).on("change", applyJoystick);
        const pitchRange = joystickFolder.addInput(joystick, "lookPitchRangeRadians", { label: "lookPitchRangeRadians", min: 0.05, max: 1.5, step: 0.01 }).on("change", applyJoystick);
        const lookDeadzone = joystickFolder.addInput(joystick, "lookDeadzone", { label: "lookDeadzone", min: 0, max: 0.8, step: 0.01 }).on("change", applyJoystick);
        const lookExponent = joystickFolder.addInput(joystick, "lookExponent", { label: "lookExponent", min: 0.2, max: 4, step: 0.05 }).on("change", applyJoystick);
        const lookResponse = joystickFolder.addInput(joystick, "lookResponse", { label: "lookResponse", min: 0, max: 40, step: 0.5 }).on("change", applyJoystick);
        const maxYawRate = joystickFolder.addInput(joystick, "maxYawRate", { label: "maxYawRate", min: 0, max: 8, step: 0.05 }).on("change", applyJoystick);
        const maxPitchRate = joystickFolder.addInput(joystick, "maxPitchRate", { label: "maxPitchRate", min: 0, max: 8, step: 0.05 }).on("change", applyJoystick);
        const invertMoveX = joystickFolder.addInput(joystick, "invertMoveX", { label: "invertMoveX" }).on("change", applyJoystick);
        const invertMoveZ = joystickFolder.addInput(joystick, "invertMoveZ", { label: "invertMoveZ" }).on("change", applyJoystick);
        const invertLookYaw = joystickFolder.addInput(joystick, "invertLookYaw", { label: "invertLookYaw" }).on("change", applyJoystick);
        const invertLookPitch = joystickFolder.addInput(joystick, "invertLookPitch", { label: "invertLookPitch" }).on("change", applyJoystick);
        joystickFolder.addMonitor(controller.status, "joystick", { label: "Состояние", interval: 100 });
        joystickFolder.addMonitor(controller.status, "moveX", { label: "Движение X", interval: 100 });
        joystickFolder.addMonitor(controller.status, "moveZ", { label: "Движение Z", interval: 100 });
        joystickFolder.addMonitor(controller.status, "lookYaw", { label: "Камера yaw", interval: 100 });
        joystickFolder.addMonitor(controller.status, "lookPitch", { label: "Камера pitch", interval: 100 });
        addConfigFieldHelpOverlay({
            folder: joystickFolder,
            title: "Настройка hand joystick",
            fields: [
                { api: moveRangeX, ...BASE_HAND_TRACKING_FIELDS.moveRangeX },
                { api: moveRangeY, ...BASE_HAND_TRACKING_FIELDS.moveRangeY },
                { api: moveDeadzone, ...BASE_HAND_TRACKING_FIELDS.moveDeadzone },
                { api: moveExponent, ...BASE_HAND_TRACKING_FIELDS.moveExponent },
                { api: moveResponse, ...BASE_HAND_TRACKING_FIELDS.moveResponse },
                { api: yawRange, ...BASE_HAND_TRACKING_FIELDS.lookYawRangeRadians },
                { api: pitchRange, ...BASE_HAND_TRACKING_FIELDS.lookPitchRangeRadians },
                { api: lookDeadzone, ...BASE_HAND_TRACKING_FIELDS.lookDeadzone },
                { api: lookExponent, ...BASE_HAND_TRACKING_FIELDS.lookExponent },
                { api: lookResponse, ...BASE_HAND_TRACKING_FIELDS.lookResponse },
                { api: maxYawRate, ...BASE_HAND_TRACKING_FIELDS.maxYawRate },
                { api: maxPitchRate, ...BASE_HAND_TRACKING_FIELDS.maxPitchRate },
                { api: invertMoveX, ...BASE_HAND_TRACKING_FIELDS.invertMoveX },
                { api: invertMoveZ, ...BASE_HAND_TRACKING_FIELDS.invertMoveZ },
                { api: invertLookYaw, ...BASE_HAND_TRACKING_FIELDS.invertLookYaw },
                { api: invertLookPitch, ...BASE_HAND_TRACKING_FIELDS.invertLookPitch },
            ],
        });
        addConfigResetButton({
            folder: joystickFolder,
            target: joystick as unknown as Record<string, any>,
            getDefaults: () => {
                const { gate: _gate, ...mapping } = normalizeHandJoystickConfig(
                    DEFAULT_HAND_JOYSTICK_CONFIG,
                );
                return mapping as unknown as Record<string, any>;
            },
            tooltip: "Вернуть рекомендуемый joystick preset",
            onReset: () => {
                controller.applyJoystickConfig();
                refresh();
            },
        });

        const diagnosticsFolder = folder.addFolder({ title: "Runtime diagnostics", expanded: false });
        addConfigDescriptionList({ folder: diagnosticsFolder, items: BASE_HAND_TRACKING_DIAGNOSTICS_INFO });
        diagnosticsFolder.addMonitor(controller.status, "runtime", { label: "Статус", interval: 120 });
        diagnosticsFolder.addMonitor(controller.status, "error", { label: "Ошибка", interval: 120 });
        diagnosticsFolder.addMonitor(controller.status, "hands", { label: "Руки", interval: 120 });
        diagnosticsFolder.addMonitor(controller.status, "inferenceHz", { label: "Inference Hz", interval: 120 });
        diagnosticsFolder.addMonitor(controller.status, "inferenceMs", { label: "Inference ms", interval: 120 });

        addConfigResetButton({
            folder,
            target: config as unknown as Record<string, any>,
            getDefaults: () => createHandTrackingSystemConfig() as unknown as Record<string, any>,
            tooltip: "Сбросить всё управление руками",
            onReset: () => { void controller.synchronizeConfig().finally(refresh); },
        });
    }

    initGUI() { }

    protected getProjectRuntimeToolsExtensions(): Pick<ProjectRuntimeToolsParams, "copyPayloads" | "monitors"> {
        return {};
    }

    protected registerRuntimeConfigAdapter(adapter: RuntimeConfigAdapter) {
        return this.runtimeConfigRegistry.register(adapter);
    }

    protected deferRuntimeConfigStorageKey(storageKey: string) {
        return this.runtimeConfigRegistry.deferStorageKey(storageKey);
    }

    protected deferRuntimeConfigStorageKeyPrefix(storageKeyPrefix: string) {
        return this.runtimeConfigRegistry.deferStorageKeyPrefix(storageKeyPrefix);
    }

    /** Host-hook для runtime, который зависит от уже атомарно записанного snapshot. */
    protected onLiveProjectSaveCommitted(_snapshot: Readonly<Record<string, string>>) { }

    outputPass: OutputPass | null = null;

    protected syncEffectPassScales() {
        // Shared post-processing passes receive the composer size through Pass.setSize().
    }

    protected getRenderQualityConfig() {
        const base = this.options.base as any;
        const defaultMaxPixelRatio = this.getDefaultMaxPixelRatio();
        if (!base.renderQuality || typeof base.renderQuality !== "object") {
            base.renderQuality = {
                pixelRatioMode: "auto",
                pixelRatio: 1,
                maxPixelRatio: defaultMaxPixelRatio,
            };
        }

        const config = base.renderQuality;
        config.pixelRatioMode = config.pixelRatioMode === "manual" ? "manual" : "auto";
        config.pixelRatio = Math.max(0.5, Math.min(3, Number(config.pixelRatio) || 1));
        config.maxPixelRatio = Math.max(0.5, Math.min(3, Number(config.maxPixelRatio) || defaultMaxPixelRatio));
        return config;
    }

    protected getAssetPreloadConfig() {
        const base = this.options.base as any;
        if (!base.assetPreload || typeof base.assetPreload !== "object") {
            base.assetPreload = {};
        }
        const config = base.assetPreload;
        config.enabled = config.enabled === true;
        config.mobile = config.mobile === true;
        config.characters = config.characters !== false;
        config.creatures = config.creatures !== false;
        config.trees = config.trees !== false;
        return config;
    }

    protected getDefaultMaxPixelRatio() {
        const userAgent = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
        return /iPhone|iPad|iPod|Android|Mobile/i.test(userAgent) ? 1 : 2;
    }

    protected getEffectivePixelRatio() {
        const config = this.getRenderQualityConfig();
        const devicePixelRatio = typeof window !== "undefined" ? Number(window.devicePixelRatio) || 1 : 1;
        const ratio = config.pixelRatioMode === "manual"
            ? config.pixelRatio
            : Math.min(devicePixelRatio, config.maxPixelRatio);
        return Math.max(0.5, Math.min(3, Number(ratio) || 1));
    }

    protected updateRenderQualityStats() {
        this._renderQualityStats.devicePixelRatio = typeof window !== "undefined" ? Number(window.devicePixelRatio) || 1 : 1;
        this._renderQualityStats.effectivePixelRatio = this.getEffectivePixelRatio();
        this._renderQualityStats.canvasScale = Math.max(0.15, Number(this.options.base.scaleResolution) || 1);
        this._renderQualityStats.renderWidth = Math.max(1, Math.round(this.width * this._renderQualityStats.canvasScale * this._renderQualityStats.effectivePixelRatio));
        this._renderQualityStats.renderHeight = Math.max(1, Math.round(this.height * this._renderQualityStats.canvasScale * this._renderQualityStats.effectivePixelRatio));
    }

    protected applyRenderPixelRatio() {
        const pixelRatio = this.getEffectivePixelRatio();
        (this.renderer as any)?.setPixelRatio?.(pixelRatio);
        this.composer?.setPixelRatio?.(pixelRatio);
        this.updateRenderQualityStats();
    }

    protected ensureOutputPass() {
        if (!this.composer) return null;

        if (!this.outputPass) {
            this.outputPass = new OutputPass();
        }

        const passes = this.composer.passes;
        const currentIndex = passes.indexOf(this.outputPass);
        if (currentIndex !== -1 && currentIndex !== passes.length - 1) {
            passes.splice(currentIndex, 1);
            passes.push(this.outputPass);
        } else if (currentIndex === -1) {
            this.composer.addPass(this.outputPass);
        }

        return this.outputPass;
    }

    protected addPostProcessingPass(pass: Pass) {
        if (!this.composer) return;

        const outputPass = this.ensureOutputPass();
        if (!outputPass) {
            this.composer.addPass(pass);
            return;
        }

        const outputIndex = this.composer.passes.indexOf(outputPass);
        this.composer.insertPass(pass, outputIndex >= 0 ? outputIndex : this.composer.passes.length);
    }

    initGUIEnd() {
        const extensions = this.getProjectRuntimeToolsExtensions();
        const sourceControlEnabled = DevReloadGate.isEnabled();
        const sourceCapability = sourceControlEnabled
            ? this._launcherRuntime
                ? new LauncherRuntimeSourceCapability(this._launcherRuntime)
                : new DevReloadGate()
            : null;
        const sourceUi = sourceControlEnabled && this._launcherRuntime
            ? new LauncherRuntimeGui(this._launcherRuntime)
            : null;
        this._runtimeTools = new ProjectRuntimeTools(this.options);
        this._runtimeTools.initGui({
            ...extensions,
            parent: this.baseGroup ?? this.options.gui,
            title: "Tools",
            expanded: false,
            fullscreenTarget: this.div_click,
            renderer: this.webGLRenderer,
            sourceCapability,
            sourceUi,
            presetTransition: {
                request: (saveId) => this._presetTransition.request(saveId),
                runtime: this._presetTransition.runtime,
            },
        });
        this._runtimeTools.syncPresetTransitionRuntime(this._presetTransition.runtime);
        if (!this._presetGuiChangeBound) {
            (this.options.gui as any)?.on?.("change", this._onPresetGuiChange);
            this._presetGuiChangeBound = true;
        }
    }


    saveCamera() {
        if (this.hasEditor) return;

        // Camera persistence is deliberately polled here because the free camera can
        // move through OrbitControls, keyboard input, or external camera sync. The
        // comparison is allocation-free; storage is touched only after motion stops.
        if ((!this.options.hasDebug || this.options.gui.hidden || !this.options.gui.expanded)
            && !this.isDevelopmentCameraActive()) {
            this.flushPendingCameraSave();
            return;
        }

        const changed = this.captureCameraSaveSnapshot(this.targetCamera);
        const now = performance.now();

        if (changed) {
            if (!this._cameraSaveDirty) {
                this._cameraSaveDirty = true;
                this._cameraSaveDirtySince = now;
            }
            this._cameraSaveLastChangeAt = now;
        }

        if (!this._cameraSaveDirty) return;

        const movementStopped = now - this._cameraSaveLastChangeAt >= CAMERA_SAVE_IDLE_MS;
        const maxIntervalReached = now - this._cameraSaveDirtySince >= CAMERA_SAVE_MAX_INTERVAL_MS;
        if (movementStopped || maxIntervalReached) {
            this.flushPendingCameraSave();
        }
    }

    protected flushPendingCameraSave() {
        if (!this._cameraSaveDirty || !this._cameraSaveSnapshot.initialized) return;

        const snapshot = this._cameraSaveSnapshot;
        if (snapshot.type === 'OrthographicCamera') {
            this.options.base.cameraOrto.zoom = snapshot.zoom;
        } else {
            const cameraPersp = this.options.base.cameraPersp;
            this.copyCameraOptionVector(cameraPersp, 'position', snapshot.px, snapshot.py, snapshot.pz);
            this.copyCameraOptionVector(cameraPersp, 'rotation', snapshot.rx, snapshot.ry, snapshot.rz);

            this._cameraSaveQuaternion.set(snapshot.qx, snapshot.qy, snapshot.qz, snapshot.qw);
            this._cameraSaveForward.set(0, 0, -1).applyQuaternion(this._cameraSaveQuaternion);
            this.copyCameraOptionVector(
                cameraPersp,
                'target',
                this._cameraSaveForward.x,
                this._cameraSaveForward.y,
                this._cameraSaveForward.z,
            );
            if (snapshot.hasOrbitTarget) {
                this.copyCameraOptionVector(cameraPersp, 'targetOrbit', snapshot.tx, snapshot.ty, snapshot.tz);
            }
        }

        // Camera movement must not flush Tweakpane state, save unrelated scene
        // configs, or refresh the full GUI. Persist only the base camera payload.
        this.options.Set('base', this.options.base);
        this._cameraSaveDirty = false;
        this._cameraSaveDirtySince = 0;
        this._cameraSaveLastChangeAt = 0;
    }

    private captureCameraSaveSnapshot(camera: OrthographicCamera | PerspectiveCamera) {
        const snapshot = this._cameraSaveSnapshot;
        const orbitTarget = this.keyboard?.controls?.target ?? null;
        const zoom = camera.type === 'OrthographicCamera'
            ? (camera as OrthographicCamera).zoom
            : 1;
        const initialized = snapshot.initialized;
        const changed = initialized && (
            snapshot.type !== camera.type
            || Math.abs(snapshot.px - camera.position.x) > CAMERA_SAVE_EPSILON
            || Math.abs(snapshot.py - camera.position.y) > CAMERA_SAVE_EPSILON
            || Math.abs(snapshot.pz - camera.position.z) > CAMERA_SAVE_EPSILON
            || Math.abs(snapshot.qx - camera.quaternion.x) > CAMERA_SAVE_EPSILON
            || Math.abs(snapshot.qy - camera.quaternion.y) > CAMERA_SAVE_EPSILON
            || Math.abs(snapshot.qz - camera.quaternion.z) > CAMERA_SAVE_EPSILON
            || Math.abs(snapshot.qw - camera.quaternion.w) > CAMERA_SAVE_EPSILON
            || Math.abs(snapshot.zoom - zoom) > CAMERA_SAVE_EPSILON
            || snapshot.hasOrbitTarget !== Boolean(orbitTarget)
            || Boolean(orbitTarget) && (
                Math.abs(snapshot.tx - orbitTarget.x) > CAMERA_SAVE_EPSILON
                || Math.abs(snapshot.ty - orbitTarget.y) > CAMERA_SAVE_EPSILON
                || Math.abs(snapshot.tz - orbitTarget.z) > CAMERA_SAVE_EPSILON
            )
        );

        snapshot.initialized = true;
        snapshot.type = camera.type;
        snapshot.px = camera.position.x;
        snapshot.py = camera.position.y;
        snapshot.pz = camera.position.z;
        snapshot.rx = camera.rotation.x;
        snapshot.ry = camera.rotation.y;
        snapshot.rz = camera.rotation.z;
        snapshot.qx = camera.quaternion.x;
        snapshot.qy = camera.quaternion.y;
        snapshot.qz = camera.quaternion.z;
        snapshot.qw = camera.quaternion.w;
        snapshot.zoom = zoom;
        snapshot.hasOrbitTarget = Boolean(orbitTarget);
        if (orbitTarget) {
            snapshot.tx = orbitTarget.x;
            snapshot.ty = orbitTarget.y;
            snapshot.tz = orbitTarget.z;
        }

        return changed;
    }

    private copyCameraOptionVector(target: any, key: string, x: number, y: number, z: number) {
        const value = target?.[key];
        if (value?.set) {
            value.set(x, y, z);
            return;
        }
        target[key] = new Vector3(x, y, z);
    }

    initCamera(hasOrthographicCamera: boolean = this.options.base.hasOrthographicCamera) {
        if (this.hasEditor) {
            this.options.base.hasOrthographicCamera = false;
            this.options.camera = this.perspectCamera;
            return;
        }

        this.targetCamera = hasOrthographicCamera ? this.orthographicCamera : this.perspectCamera;
        this.options.camera = this.targetCamera;


        this.orthographicCamera.zoom = this.options.base.cameraOrto.zoom;
        this.orthographicCamera.position.copy(this.options.base.cameraOrto.position);

        if (this.options.base.cameraPersp.rotation && this.options.base.cameraPersp.position) {

            this.perspectCamera.position.copy(this.options.base.cameraPersp.position);
            this.perspectCamera.setRotationFromEuler(new Euler(
                this.options.base.cameraPersp.rotation.x,
                this.options.base.cameraPersp.rotation.y,
                this.options.base.cameraPersp.rotation.z
            ));
        }

    }

    updateDPos() {
        // this.groupLines.position.copy(this.options.dPos);

        // if (this.light) {

        //     this.light.position.copy(this.options.dPos);
        //     this.light.rotation.set(this.options.dRot.x, this.options.dRot.y, this.options.dRot.z);
        //     //@ts-ignore
        //     if (this.light.helper) this.light.helper.update();
        // }


        // this.sphere?.position.copy(this.options.dPos);
        // this.plane?.rotation.setFromVector3(this.options.dRot);
    }

    protected usesExternalDevelopmentCameraControl() { return false; }

    /** Transient-подавление dev-ввода (drag гизмо, composition-pan и т.п.). */
    protected suppressDevelopmentCameraInput() { return false; }

    protected suppressDevelopmentCameraDoubleClick(_event: PointerEvent) {
        const transform = this.transformControls;
        return this.editableTransformHost.interacting
            || transform?.dragging === true
            || transform?.axis != null;
    }

    /** Gesture вызывает тот же канонический Reset to actor, что Base GUI. */
    protected resetDevelopmentCameraFromDoubleClick() {
        if (!this.isDevelopmentCameraActive()) return false;
        return this.resetDevelopmentCameraToActor();
    }

    protected getDevelopmentCameraAnchor(_out: Vector3) { return false; }

    protected getDevelopmentCameraUp(_out: Vector3) { return false; }

    protected getDevelopmentCameraResetDistance() { return 10; }

    protected onDevelopmentCameraInputCaptureChange(_captured: boolean) { }

    /** Registers the single runtime command port used by Base hotkey and HUD. */
    protected registerCameraActorInputControl(control: CameraActorInputControl) {
        if (this._cameraActorInputControl && this._cameraActorInputControl !== control) {
            throw new Error("Base camera actor-input control is already registered");
        }
        this._cameraActorInputControl = control;
        return () => {
            if (this._cameraActorInputControl === control) {
                this._cameraActorInputControl = null;
            }
        };
    }

    protected getCameraActorInputSnapshot(): CameraActorInputSnapshot {
        return this._cameraActorInputControl?.getSnapshot() ?? {
            available: false,
            active: false,
            locked: false,
            reason: "This application has no registered character input capability",
            hotkeyLabel: CAMERA_ACTOR_INPUT_HOTKEY_LABEL,
        };
    }

    protected setCameraActorInputActive(active: boolean) {
        return this._cameraActorInputControl?.setActive(active) === true;
    }

    protected subscribeCameraActorInput(listener: () => void) {
        return this._cameraActorInputControl?.subscribe?.(listener) ?? (() => undefined);
    }

    protected handoffDevelopmentCameraToGameplay(_camera: Camera, _orbitTarget: Vector3 | null) { return false; }

    protected getDevelopmentCameraConfig(): DevelopmentCameraConfig {
        return this.options.base.developmentCamera as DevelopmentCameraConfig;
    }

    protected isDevelopmentCameraActive() {
        return this.getDevelopmentCameraConfig().enabled === true;
    }

    private syncDevelopmentCameraMode() {
        if (this.usesExternalDevelopmentCameraControl()) return;
        const config = this.getDevelopmentCameraConfig();
        const transition = this._developmentCamera.setMode(
            config.enabled,
            config.captureInput,
            this._developmentActor,
            this.camera,
            this.keyboard.controls?.target ?? null,
        );
        if (config.enabled) {
            const suppressed = this.editableTransformHost.interacting
                || this.suppressDevelopmentCameraInput();
            // Observe + Shift временно отдаёт pointer/wheel игровому camera-rig.
            // Внешний OrbitControls при этом не должен принять тот же drag
            // (Shift+LMB у него является pan) и сдвинуть observer camera.
            // Follow остаётся активным ниже через DevelopmentCameraController.
            const actorGrabsCameraInput = !config.captureInput && Keyboard.hasShift;
            // Пока dev-камера владеет view, орбита и пан активны всегда
            // (Observe: мышь вращает вокруг актора); WASD-перемещение камеры —
            // только когда input у камеры (captureInput). Во время remote
            // управления героем observer orbit полностью заморожен.
            this.keyboard.controlEnabled = !suppressed && !actorGrabsCameraInput;
            this.keyboard.movementEnabled = config.captureInput && !suppressed;
            // Зум зрителя выключаем, только когда актор перехватывает ввод камеры
            // (Observe + зажатый Shift → hero remote control). Тогда колесо зумит
            // камеру героя. Без Shift зумится зритель, в свободном режиме — всегда зритель.
            this.keyboard.zoomEnabled = !suppressed && !actorGrabsCameraInput;
            // Orbit controls нужны всегда, когда dev-камера владеет ракурсом:
            // в Observe/Follow (captureInput=false) мышь тоже вращает вокруг
            // актора. Раньше блок гейтился captureInput — орбита в этих режимах
            // не создавалась, и камера смотрела в стороннюю точку.
            if (!suppressed && !this.keyboard.controls) {
                this._developmentCameraInitialPosition.copy(this.camera.position);
                if (!this.getDevelopmentCameraAnchor(this._developmentCameraInitialTarget)) {
                    this.camera.getWorldDirection(this._developmentCameraInitialForward).normalize();
                    this._developmentCameraInitialTarget.copy(this.camera.position).addScaledVector(
                        this._developmentCameraInitialForward,
                        Math.max(1, this.getDevelopmentCameraResetDistance()),
                    );
                }
                this.keyboard.setCamera(this.camera, {
                    position: this._developmentCameraInitialPosition,
                    target: this._developmentCameraInitialTarget,
                    zoom: Number((this.camera as any).zoom) || 1,
                });
            }
        }
        // Наведение орбиты на актора при входе в follow-ракурс (включение
        // dev-камеры ИЛИ переключение Off→Observe, где followActor встаёт в
        // true). Так камера сразу вращается вокруг героя, а не вокруг старой цели.
        const followGained = config.enabled && config.followActor
            && (!this._developmentWasEnabled || !this._developmentWasFollow);
        if (transition === "enabled" && config.focusOnEnable) {
            this.resetDevelopmentCameraToActor();
        } else if (followGained) {
            this.focusDevelopmentCameraActor();
        }
        this._developmentWasEnabled = config.enabled;
        this._developmentWasFollow = config.followActor;
        if (!config.enabled) this.keyboard.controlEnabled = false;
        this._developmentCameraOwnerMonitor.owner = config.enabled
            ? (config.captureInput ? "development · input" : "development · view")
            : "gameplay";
    }

    private updateDevelopmentCameraFollow() {
        if (this.usesExternalDevelopmentCameraControl()) return;
        if (this.editableTransformHost.interacting) return;
        const config = this.getDevelopmentCameraConfig();
        if (!config.enabled) return;
        this._developmentCamera.updateFollow(
            this.camera,
            this.keyboard.controls?.target ?? null,
            this._developmentActor,
            config.followActor,
        );
    }

    protected focusDevelopmentCameraActor() {
        if (this.editableTransformHost.interacting) return false;
        this.keyboard.setCamera(this.camera);
        const focused = this._developmentCamera.focusActor(
            this.keyboard.controls?.target ?? null,
            this._developmentActor,
        );
        if (focused) {
            this.keyboard.controls?.update();
            this.keyboard.controls?.rememberOrbitState(this.camera);
        }
        return focused;
    }

    /** Общий action для lab toolbar/reset без копирования camera math. */
    protected resetDevelopmentCameraToActor() {
        if (this.editableTransformHost.interacting) return false;
        this.keyboard.setCamera(this.camera);
        const reset = this._developmentCamera.resetToActor(
            this.camera,
            this.keyboard.controls?.target ?? null,
            this._developmentActor,
        );
        if (reset) {
            this.keyboard.controls?.update();
            this.keyboard.controls?.rememberOrbitState(this.camera);
        }
        return reset;
    }

    private syncWorldAxes() {
        const debugDraw = this.options.base.debugDraw;
        const visible = debugDraw.show_axes === true;
        const size = Math.max(0.01, Number(debugDraw.axes_size) || 5);
        this._worldAxes.visible = visible && debugDraw.show_axis_lines !== false;
        this._worldGrid.visible = visible && debugDraw.show_grid !== false;
        this._worldAxes.scale.setScalar(size);
        this._worldGrid.scale.setScalar(size);
    }

    checkIntersect(): boolean { return false; }

    /**
     * Последняя точка перед основным render pass, после обновления development
     * camera и keyboard controls. Проектные camera-dependent render helpers
     * переопределяют hook, не дублируя BaseApp draw pipeline.
     */
    protected beforeMainSceneRender(_camera: Camera) { }

    /** Фактическая camera основного render pass приложения. */
    protected getEditableTransformFrameCamera(camera: Camera) { return camera; }

    _checkMakeTransform() {
        try {
            if (!this.options.hasDebug || !this.options.gui.expanded) {
                this.transformControls?.getHelper()?.removeFromParent();
                this.transformControls = null;
                return false;
            }
            if (this.transformControls) {
                if (this.transformControls.camera === this.camera) return;
                this.transformControls?.getHelper()?.removeFromParent();
                this.transformControls = null;
            }
        } catch (ex) {
            console.log(ex);
        }
        return true;
    }



    timer = new Clock(true);
    delta = 0;
    draw(elapsed = 0.0, skipAnimation = false) {
        this.options.setDebugMode(this.options.gui?.expanded ?? !this.options.hasDebug);

        this.secondView?.render();
        this.syncDevelopmentCameraMode();
        const developmentConfig = this.getDevelopmentCameraConfig();
        let verticalUp: Vector3 | null = null;
        if (this.isDevelopmentCameraActive()) {
            if (developmentConfig.verticalAxis === "cameraUp") {
                verticalUp = this._developmentCameraUp.copy(this.camera.up).normalize();
            } else if (
                developmentConfig.verticalAxis === "actorUp"
                && this.getDevelopmentCameraUp(this._developmentCameraUp)
            ) {
                verticalUp = this._developmentCameraUp.normalize();
            }
        }
        this.keyboard?.update(this.camera, this.delta, verticalUp, developmentConfig.boost);
        this.syncWorldAxes();

        // Orbit/keyboard controls могли изменить transform без явного matrix update.
        // Camera-dependent helpers должны читать тот же базис, который увидит renderer.
        this.camera.updateMatrixWorld(true);
        this.beforeMainSceneRender(this.camera);
        // Follow — после beforeMainSceneRender, где проект двигает актора: дельта
        // берётся со свежего anchor, камера не отстаёт от персонажа на кадр
        // (контракт «follow actor», camera/CAMERA_RUNTIME_RULES.ru.md).
        this.updateDevelopmentCameraFollow();
        this.saveCamera();
        this.camera.updateMatrixWorld(true);
        this.editableTransformHost.prepareRender(
            this.getEditableTransformFrameCamera(this.camera),
        );
        if (this.composer) {
            this.composer.render()
        } else {
            this.renderer.render(this.scene, this.camera);
        }

        this.lights?.update()

        if (this.hasEditor) {
            // this.editor.viewport.render()
            // //@ts-ignore
            // window.editor.signals.sceneGraphChanged.active = true;
            // window.editor.signals.sceneGraphChanged.dispatch();
            // debugger
            // @ts-ignore
            window.editor.signals.render.dispatch();
        }
        // if (this.hasEditor) {
        //     this.editor.viewport.end_render()
        // }

        if (skipAnimation) return;
        if (this._usesRendererAnimationLoop) return;
        if (this.shouldPauseRenderLoop()) return;
        this._rafId = requestAnimationFrame(() => this._draw());

    }

    _draw(skipAnimation = false, animationElapsed?: number) {
        this._rafId = null;
        if (this._disposed) return;
        if (this.keyboard?.reload) return;
        if (this.shouldPauseRenderLoop()) {
            this.stopRenderLoopForInactivity();
            return;
        }
        if (Safety.check() && this.enableRender) {

            const hasAnimationElapsed = Number.isFinite(animationElapsed);
            if (hasAnimationElapsed) {
                const elapsed = animationElapsed as number;
                if (this._lastAnimationLoopElapsed === null) {
                    this.timer.getDelta();
                    this.delta = 0;
                } else {
                    this.delta = Math.min(0.1, Math.max(0, elapsed - this._lastAnimationLoopElapsed));
                }
                this._lastAnimationLoopElapsed = elapsed;
            } else {
                this.delta = this.timer.getDelta();
            }
            this._runtimeTools?.beginFrame(this.delta);
            this._presetTransition.update(this.delta);
            this._handTracking?.update(this.delta);
            this.draw(hasAnimationElapsed ? animationElapsed : this.timer.elapsedTime, skipAnimation)
            // Subclass draw может дорисовывать дополнительные viewport после
            // super.draw(), поэтому snapshot снимается только по возврате owner-а.
            this.flushAfterRenderFrameRequests();
            this._runtimeTools?.endFrame();
        }
    }
}
