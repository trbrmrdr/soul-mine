import { AmbientLight, Camera, Clock, Color, Euler, Group, Light, OrthographicCamera, PerspectiveCamera, Scene, SpotLight, Vector2, Vector3 } from "three";

import { EffectComposer, Pass } from "three/examples/jsm/postprocessing/EffectComposer";

// import * as THREE from './../../../libs/three.js/build/three.module';
import * as THREE from 'three';

import { BladeApi, FolderApi } from "tweakpane";
import { FpsGraphBladeApi } from "../../libs-extend/plugin-essentials-main/src";
// import { initEditor } from "./Editor";

import { SecondView } from "./SecondView";
import { Safety } from "../helper/Safety";
import { Keyboard } from "./Keyboard";
import { Lights } from "./Lights";
import BaseOptions from "./BaseOptions";
import { fullScreen } from "../helper/WebFunc";

import { EffectPass } from "./Effects/AquaEffect/EffectPass";
import { MainEffectPass } from "./Effects/MainEffect/MainEffectPass";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass";
import { PencilLinesPass } from "./Effects/PencilLines/PencilLinesPass";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass";
// import { initEditor } from "./Editor";
import { TransformControls } from 'three/examples/jsm/controls/TransformControls'
import { addConfigResetButton } from "./tweakpane/TweakpaneTools";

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
    private readonly _onResize = () => { this.onWindowResize(); }
    private readonly _onMouseMove = (event: MouseEvent) => { this.mouseMove(event); }
    private readonly _onMouseDown = (event: MouseEvent) => { this.mouseMove(event, true); }
    private readonly _onMouseUp = (event: MouseEvent) => { this.mouseMove(event, false); }
    private readonly _onVisibilityChange = () => {
        this._documentVisible = this.readDocumentVisible();
        this.syncRenderLoopActivity();
    }
    private readonly _onWindowFocus = () => {
        this._windowFocused = true;
        this.syncRenderLoopActivity();
    }
    private readonly _onWindowBlur = () => {
        this.flushPendingCameraSave();
        this._windowFocused = false;
        this.keyboard?.resetInputState?.();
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
        this.canvas = param.canvas;

        //Initialise three.js
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(this.options.base.backColor);
        this.scene.add(this.mainGroup);
        // this.scene.add(new THREE.AxesHelper(5))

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
        //from override initcamera()+++!!!
        this.initCamera();
        //----!!!!
        // this.scene.position.z=1000;
        // this.secondView = new SecondView(this.scene, this.orthographicCamera)        
        //_____
        this.keyboard?.setCamera(this.camera);
        //_____
        // this.lights = new Lights(this.mainGroup);

        // this.openFullscreen();
    }

    openFullscreen() {
        // var elem = document.getElementById("id-webglcanvas");
        var elem = this.div_click;

        if (elem.requestFullscreen) {
            elem.requestFullscreen();
            //@ts-ignore
        } else if (elem.mozRequestFullScreen) { /* Firefox */
            //@ts-ignore
            elem.mozRequestFullScreen();
            //@ts-ignore
        } else if (elem.webkitRequestFullscreen) { /* Chrome, Safari & Opera */
            //@ts-ignore
            elem.webkitRequestFullscreen();
            //@ts-ignore
        } else if (elem.msRequestFullscreen) { /* IE/Edge */
            //@ts-ignore
            elem.msRequestFullscreen();
        }
        elem.style.width = '100%';
        elem.style.height = '100%';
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
        this.enableRender = false;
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
            window.removeEventListener('resize', this._onResize, false);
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

        if (this.passPencil && this.composer) this.composer.removePass(this.passPencil);
        this.passPencil?.dispose?.();
        this.passPencil = null;

        if (this.acvaEffect && this.composer) this.composer.removePass(this.acvaEffect);
        this.acvaEffect?.dispose?.();
        this.acvaEffect = null;

        if (this.mainEffect && this.composer) this.composer.removePass(this.mainEffect);
        this.mainEffect?.dispose?.();
        this.mainEffect = null;

        if (this.bloomPass && this.composer) this.composer.removePass(this.bloomPass);
        this.bloomPass?.dispose?.();
        this.bloomPass = null;

        if (this.outputPass && this.composer) this.composer.removePass(this.outputPass);
        this.outputPass?.dispose?.();
        this.outputPass = null;

        this.secondView?.dispose?.();
        this.secondView = null;

        this.scene.clear();
        this.scene.removeFromParent();
        //@ts-ignore
        this.composer?.dispose?.();
        this.composer = null;
        const rendererAny = this.renderer as any;
        if (this._ownsRenderer && rendererAny?.dispose) rendererAny.dispose();
        this.keyboard?.dispose();
        // this.scene.add(new THREE.AxesHelper(5))

        this.options.tweakpaneStateManager?.dispose?.();
        this.options.tweakpaneStateManager = null;
        this.options.gui?.dispose();
        (this.options as any).gui = null;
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

        const pos = new Vector2(
            (event.clientX / this.width) * 2 - 1,
            -(event.clientY / this.height) * 2 + 1)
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
        return target?.clientWidth || window.innerWidth || 1;
    }
    get height(): number {
        if (this.hasEditor) return this.canvas_editor?.offsetHeight || window.innerHeight || 1;
        const target = this.canvas?.parentElement || this.div_click || this.canvas;
        return target?.clientHeight || window.innerHeight || 1;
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

    private startRenderLoop() {
        if (this.hasEditor || !this.enableRender) return;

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
        this.keyboard?.resetInputState?.();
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
        if (!this._hasStartedDraw || !this.enableRender) return;

        if (this.shouldPauseForPageInactivity()) {
            this.stopRenderLoopForInactivity();
            return;
        }

        if (!this._renderLoopPausedForInactivity && (this._usesRendererAnimationLoop || this._rafId != null)) {
            return;
        }

        this._renderLoopPausedForInactivity = false;
        this.startRenderLoop();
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

    }

    startDraw() {
        if (this._hasStartedDraw) return;
        this._hasStartedDraw = true;
        this.initGUI();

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


        window.addEventListener('resize', this._onResize, false);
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
    projectSettingsGroup: FolderApi | null
    private readonly _projectResetHeaderTarget: Record<string, any> = {}

    protected getProjectSettingsGroup(expanded = false) {
        if (this.projectSettingsGroup) {
            if (expanded) this.projectSettingsGroup.expanded = true;
            return this.projectSettingsGroup;
        }

        const folder = this.options.gui.addFolder({
            title: "Project Settings",
            expanded,
        });
        this.projectSettingsGroup = folder;

        addConfigResetButton({
            folder,
            target: this._projectResetHeaderTarget,
            getDefaults: () => ({}),
            tooltip: "Сбросить настройки проекта к дефолту",
            onReset: () => this.options.restoreProjectDefaults(),
        });

        const dataFolder = folder.addFolder({
            title: "Data",
            expanded: false,
        });
        dataFolder.addButton({ title: "Удалить данные проекта" }).on("click", () => {
            this.options.deleteProjectData();
        });
        dataFolder.addButton({ title: "Удалить все данные Soulmine" }).on("click", () => {
            this.options.deleteSiteData();
        });

        return folder;
    }

    initGUI() {
        if (this.hasEditor) return;
        this.getProjectSettingsGroup(false);
        if (!this.baseGroup) this.baseGroup = this.options?.gui.addFolder({ title: 'Base', expanded: this.options.hasDebug });
        if (!this.baseGroup) return;

        this.baseGroup.addButton({ title: 'resetCamera' }).on('click', (ev) => {
            this.targetCamera.zoom = 1;
            this.targetCamera.setRotationFromEuler(new Euler());

            if (this.targetCamera instanceof OrthographicCamera/*  === "OrthographicCamera" */) {
                this.targetCamera.position.copy(new Vector3(0, 0, 10));
            } else {
                this.targetCamera.position.copy(new Vector3(0, 0, 10));
            }
            // this.initCamera();
            // this.updateCamera();
        })


        this.baseGroup.addInput(this.options.base, 'hasOrthographicCamera', { label: "camear ortho" }).on('change', (ev) => {
            this.initCamera();
            this.onWindowResize();
            this.saveCamera();
        })

        this.baseGroup.addInput(this.options.base, 'backColor').on('change', (ev) => {
            this.scene.background = new THREE.Color(ev.value);
            this.options.saveBase();
        });

        this.baseGroup.addInput(this.options.base, 'speed', { label: "s_key_move", min: 0 }).on('change', (ev) => {
            this.options.saveBase();
        });

        const debugDrawFolder = this.baseGroup.addFolder({
            title: "DebugDraw",
            expanded: false,
        });
        debugDrawFolder.addInput(this.options.base.debugDraw, 'line_w', { label: "line_w", min: 0.05, max: 20, step: 0.01 }).on('change', () => {
            this.options.saveBase();
        });
        debugDrawFolder.addInput(this.options.base.debugDraw, 'vec_scale', { label: "vec_scale", min: 0, max: 20, step: 0.001 }).on('change', () => {
            this.options.saveBase();
        });
        debugDrawFolder.addInput(this.options.base.debugDraw, 'circle_s', { label: "circle_s", min: 0.05, max: 20, step: 0.01 }).on('change', () => {
            this.options.saveBase();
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
        renderQualityFolder.addInput(renderQuality, "pixelRatioMode", {
            label: "pixel ratio",
            options: {
                auto: "auto",
                manual: "manual",
            },
        }).on("change", saveRenderQuality);
        renderQualityFolder.addInput(renderQuality, "maxPixelRatio", { label: "auto max", min: 0.5, max: 3, step: 0.05 }).on("change", saveRenderQuality);
        renderQualityFolder.addInput(renderQuality, "pixelRatio", { label: "manual", min: 0.5, max: 3, step: 0.05 }).on("change", saveRenderQuality);
        renderQualityFolder.addInput(this.options.base, 'scaleResolution', { label: 'Canvas scale', min: 0.15, max: 4.0, step: 0.01 }).on('change', saveRenderQuality);
        renderQualityFolder.addMonitor(this._renderQualityStats, "devicePixelRatio", { label: "device DPR", format: (v: number) => v.toFixed(2) });
        renderQualityFolder.addMonitor(this._renderQualityStats, "effectivePixelRatio", { label: "active DPR", format: (v: number) => v.toFixed(2) });
        renderQualityFolder.addMonitor(this._renderQualityStats, "canvasScale", { label: "active scale", format: (v: number) => v.toFixed(2) });
        renderQualityFolder.addMonitor(this._renderQualityStats, "renderWidth", { label: "render W", format: (v: number) => String(Math.round(v)) });
        renderQualityFolder.addMonitor(this._renderQualityStats, "renderHeight", { label: "render H", format: (v: number) => String(Math.round(v)) });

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
        assetPreloadFolder.addInput(assetPreload, "enabled", { label: "background" }).on("change", saveAssetPreload);
        assetPreloadFolder.addInput(assetPreload, "mobile", { label: "mobile" }).on("change", saveAssetPreload);
        assetPreloadFolder.addInput(assetPreload, "characters", { label: "characters" }).on("change", saveAssetPreload);
        assetPreloadFolder.addInput(assetPreload, "creatures", { label: "creatures" }).on("change", saveAssetPreload);
        assetPreloadFolder.addInput(assetPreload, "trees", { label: "trees" }).on("change", saveAssetPreload);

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

    passPencil: Pass | null = null;
    acvaEffect: Pass | null = null;
    mainEffect: Pass | null = null;
    bloomPass: Pass | null = null;
    outputPass: OutputPass | null = null;

    fpsGraph: FpsGraphBladeApi
    effectGroup: FolderApi

    protected syncEffectPassScales() {
        if (!this.composer) return;

        const baseWidth = Math.max(1, this.composer.renderTarget1?.width || this.width);
        const baseHeight = Math.max(1, this.composer.renderTarget1?.height || this.height);
        const effectOptions = this.options.base as any;
        const readScale = (value: unknown, fallback = 1) => {
            const scale = Number(value);
            return Number.isFinite(scale) ? Math.max(0.15, Math.min(1, scale)) : fallback;
        };

        const bloomScale = readScale(effectOptions.bloomEffect?.scaleResolution, 0.5);
        (this.bloomPass as any)?.setSize?.(
            Math.max(1, Math.floor(baseWidth * bloomScale)),
            Math.max(1, Math.floor(baseHeight * bloomScale)),
        );
        (this.passPencil as any)?.setScaleResolution?.(readScale(effectOptions.pencilEffect?.scaleResolution, 1));
        (this.acvaEffect as any)?.setScaleResolution?.(readScale(effectOptions.acvaEffect?.scaleResolution, 1));
        (this.mainEffect as any)?.setScaleResolution?.(readScale(effectOptions.mainEffectScaleResolution, 1));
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

    addEffect(options = {
        bloomEffect: {
            enable: false,
            strength: 0.5,
            radius: 0.,
            threshold: 0,
            scaleResolution: 0.5,
        },

        enablePencill: false,
        pencilEffect: {
            scaleResolution: 1,
        },
        acvaEffect: {
            enable: false,
            acvaEffectSampl: 2,
            scaleResolution: 1,
        },
        mainEffect: false,
        mainEffectScaleResolution: 1,
    },): FolderApi {

        if (!this.composer) return null
        this.ensureOutputPass();
        const effectOptions = options as any;
        if (!effectOptions.bloomEffect) effectOptions.bloomEffect = {};
        if (!effectOptions.pencilEffect) effectOptions.pencilEffect = {};
        if (!effectOptions.acvaEffect) effectOptions.acvaEffect = {};
        if (!Number.isFinite(Number(effectOptions.bloomEffect.scaleResolution))) effectOptions.bloomEffect.scaleResolution = 0.5;
        if (!Number.isFinite(Number(effectOptions.pencilEffect.scaleResolution))) effectOptions.pencilEffect.scaleResolution = 1;
        if (!Number.isFinite(Number(effectOptions.acvaEffect.scaleResolution))) effectOptions.acvaEffect.scaleResolution = 1;
        if (!Number.isFinite(Number(effectOptions.mainEffectScaleResolution))) effectOptions.mainEffectScaleResolution = 1;

        const applyPencil = (enable) => {
            if (enable) {
                this.passPencil = new PencilLinesPass(this.scene, this.width, this.height);
                //@ts-ignore
                this.passPencil.camera = this.camera
                this.addPostProcessingPass(this.passPencil);
                this.syncEffectPassScales();
            } else {
                if (this.passPencil)
                    this.composer.removePass(this.passPencil)
                this.passPencil?.dispose();
                this.passPencil = null;
            }
        }
        const applyAqua = (enable) => {
            if (enable) {
                this.acvaEffect = new EffectPass({
                    sampleCount: options.acvaEffect.acvaEffectSampl,
                });
                this.addPostProcessingPass(this.acvaEffect);
                this.syncEffectPassScales();
            } else {
                if (this.acvaEffect)
                    this.composer.removePass(this.acvaEffect)
                this.acvaEffect?.dispose();
                this.acvaEffect = null;
            }
        }
        const applyMain = (enable) => {
            if (enable) {
                this.mainEffect = new MainEffectPass();
                this.addPostProcessingPass(this.mainEffect);
                this.syncEffectPassScales();
            } else {
                if (this.mainEffect)
                    this.composer.removePass(this.mainEffect)
                this.mainEffect?.dispose();
                this.mainEffect = null;
            }
        }
        const applyBloom = (enable) => {
            if (enable) {
                if (this.bloomPass) {
                    //@ts-ignore
                    this.bloomPass.strength = options.bloomEffect.strength;
                    //@ts-ignore
                    this.bloomPass.radius = options.bloomEffect.radius;
                    //@ts-ignore
                    this.bloomPass.threshold = options.bloomEffect.threshold;
                    return
                }
                const bloomPass = this.bloomPass = new UnrealBloomPass(new THREE.Vector2(this.width, this.height), 0.5, 0.4, 0.85);
                bloomPass.strength = options.bloomEffect.strength;
                bloomPass.radius = options.bloomEffect.radius
                bloomPass.threshold = options.bloomEffect.threshold;
                this.addPostProcessingPass(bloomPass);
                this.syncEffectPassScales();
            } else {
                if (this.bloomPass)
                    this.composer.removePass(this.bloomPass)
                this.bloomPass?.dispose();
                this.bloomPass = null;
            }
        }

        const effectGroup = this.options.gui.addFolder({ title: 'Effects', expanded: false });
        const saveAndSync = () => {
            this.options.saveBase();
            this.syncEffectPassScales();
        };

        const bloomFolder = effectGroup.addFolder({ title: "Bloom", expanded: false });
        bloomFolder.addInput(options.bloomEffect, 'enable', { label: 'enabled' }).on('change', (ev) => {
            this.options.saveBase();
            applyBloom(ev.value)
        });
        bloomFolder.addInput(options.bloomEffect, 'scaleResolution', { label: 'scale', min: 0.15, max: 1, step: 0.01 }).on('change', saveAndSync);
        bloomFolder.addInput(options.bloomEffect, 'radius', { min: 0, max: 2, step: 0.0001 }).on('change', () => {
            saveAndSync();
            applyBloom(options.bloomEffect.enable)
        });
        bloomFolder.addInput(options.bloomEffect, 'strength', { min: 0, max: 2, step: 0.0001 }).on('change', () => {
            saveAndSync();
            applyBloom(options.bloomEffect.enable)
        });
        bloomFolder.addInput(options.bloomEffect, 'threshold', { min: 0, max: 0.5, step: 0.0001 }).on('change', () => {
            saveAndSync();
            applyBloom(options.bloomEffect.enable)
        });

        effectGroup.addSeparator();
        const pencilFolder = effectGroup.addFolder({ title: "Pencil", expanded: false });
        pencilFolder.addInput(options, 'enablePencill', { label: 'enabled' }).on('change', (ev) => {
            this.options.saveBase();
            applyPencil(ev.value)
        });
        pencilFolder.addInput(effectOptions.pencilEffect, 'scaleResolution', { label: 'scale', min: 0.15, max: 1, step: 0.01 }).on('change', saveAndSync);

        effectGroup.addSeparator();
        const aquaFolder = effectGroup.addFolder({ title: "Aqua", expanded: false });
        aquaFolder.addInput(options.acvaEffect, 'enable', { label: "enabled" }).on('change', (ev) => {
            this.options.saveBase();
            applyAqua(ev.value);
        });
        aquaFolder.addInput(options.acvaEffect, 'scaleResolution', { label: 'scale', min: 0.15, max: 1, step: 0.01 }).on('change', saveAndSync);
        aquaFolder.addInput(options.acvaEffect, 'acvaEffectSampl', { min: 1, max: 30, step: 1 }).on('change', (ev) => {
            (this.acvaEffect as EffectPass | null)?.setSampleCount(ev.value);
            saveAndSync();
        })

        effectGroup.addSeparator();
        const mainFolder = effectGroup.addFolder({ title: "Main", expanded: false });
        mainFolder.addInput(options, 'mainEffect', { label: 'enabled' }).on('change', (ev) => {
            this.options.saveBase();
            applyMain(ev.value);
        });
        mainFolder.addInput(effectOptions, 'mainEffectScaleResolution', { label: 'scale', min: 0.15, max: 1, step: 0.01 }).on('change', saveAndSync);




        applyBloom(options.bloomEffect.enable);
        applyAqua(options.acvaEffect.enable);
        applyPencil(options.enablePencill);
        applyMain(options.mainEffect);
        return effectGroup;
    }
    initGUIEnd() {

        //@ts-ignore
        this.fpsGraph = this.options.gui.addBlade({
            view: 'fpsgraph',
            label: 'fpsgraph',
            lineCount: 2,
        });

        // this.options.cubicbezier = this.options.gui.addBlade({
        //     view: 'cubicbezier',
        //     value: [0.50, 0.5, 0.5, 0.5],
        //     // cubic-bezier()

        //     expanded: false,
        //     label: 'cubicbezier',
        //     // picker: 'inline',
        // });


        this.options.gui.addButton({ title: "console.log" }).on("click", () => {
            console.log(this.options.getSaves());
            navigator.clipboard.writeText(this.options.getSaves())
        })
        this.options.gui.addButton({ title: "full_screen" }).on('click', (ev) => {
            fullScreen();
            this.onWindowResize();
        });

    }


    saveCamera() {
        if (this.hasEditor) return;

        // Camera persistence is deliberately polled here because the free camera can
        // move through OrbitControls, keyboard input, or external camera sync. The
        // comparison is allocation-free; storage is touched only after motion stops.
        if (!this.options.hasDebug || this.options.gui.hidden || !this.options.gui.expanded) {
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

    checkIntersect(): boolean { return false; }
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
        this.keyboard?.update(this.camera, this.delta);

        this.saveCamera();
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
        this._rafId = requestAnimationFrame(() => this._draw());

    }

    _draw(skipAnimation = false, animationElapsed?: number) {
        this._rafId = null;
        if (this.keyboard?.reload) return;
        if (this.shouldPauseForPageInactivity()) {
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
            this.fpsGraph?.begin?.();
            this.draw(hasAnimationElapsed ? animationElapsed : this.timer.elapsedTime, skipAnimation)
            this.fpsGraph?.end?.();
        }
    }
}
