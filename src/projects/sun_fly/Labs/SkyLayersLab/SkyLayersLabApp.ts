import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls";

import { addConfigDescriptionList } from "../../../../base/tweakpane/TweakpaneTools";
import { CloudField } from "../../Components/CloudField/CloudField";
import { createCloudFieldConfig, normalizeCloudFieldConfig } from "../../Components/CloudField/CloudFieldConfig";
import { CloudScreenPass } from "../../Components/CloudField/CloudScreenPass";
import { WorldField } from "../../Components/WorldField/WorldField";
import options from "../../options";
import {
    createSkyLayersLabDefaults,
    normalizeSkyLayersLabConfig,
    normalizeSkyLayersLabConfigInPlace,
    SkyLayersLabConfig,
} from "./SkyLayersLabConfig";
import {
    SKY_LAYERS_FIELD_INFO,
    SKY_LAYERS_LAB_INFO,
    SKY_LAYERS_RUNTIME_MONITORS,
    SKY_LAYERS_SCENE_INFO,
} from "./SkyLayersLabGuiMeta";
import {
    SKY_LAYERS_LAB_SEED_VERSION,
    SUN_FLYE_BIRD_CLOUD_FIELD_CONFIG,
    SUN_FLYE_BIRD_WORLD_CHUNK_CONFIG,
} from "./SkyLayersLabSeeds";

const LAB_STORAGE_KEY = "Sun-Flye-SkyLayersLab";
const LAB_VERSION = "cloud field sky lab 0.4";
const CONFIG_KEY = "sky_layers_lab_config";
const VIEW_STATE_KEY = "sky_layers_lab_view_state";
const CLOUD_FIELD_CONFIG_KEY = "cloud_field_config_v2";
const WORLD_CHUNK_CONFIG_KEY = "-world_chunk_config";
const LAB_SEED_VERSION_KEY = "sky_layers_lab_seed_version";

type LabViewState = {
    cameraPosition: { x: number; y: number; z: number; };
    controlsTarget: { x: number; y: number; z: number; };
};

type LabRuntimeState = {
    depthOk: boolean;
    cloudMs: number;
    screenWidth: number;
    screenHeight: number;
    activeChunks: number;
};

export class SkyLayersLabApp {
    private readonly _canvas: HTMLCanvasElement;
    private readonly _info: HTMLElement | null;
    private readonly _renderer: THREE.WebGLRenderer;
    private readonly _scene = new THREE.Scene();
    private readonly _camera = new THREE.PerspectiveCamera(62, 1, 0.1, 800);
    private readonly _clock = new THREE.Clock(true);
    private readonly _controls: OrbitControls;
    private readonly _config: SkyLayersLabConfig;
    private readonly _worldField: WorldField;
    private readonly _cloudField: CloudField;
    private readonly _cloudPass = new CloudScreenPass();
    private readonly _readBuffer: THREE.WebGLRenderTarget;
    private readonly _writeBuffer: THREE.WebGLRenderTarget;
    private readonly _fieldOrigin = new THREE.Vector3(0, 0, 0);
    private readonly _fieldOffset = new THREE.Vector2(0, 0);
    private readonly _fieldSpeed = new THREE.Vector2();
    private readonly _fieldShift = new THREE.Vector3();
    private readonly _axes = new THREE.AxesHelper(22);
    private readonly _runtime: LabRuntimeState = {
        depthOk: false,
        cloudMs: 0,
        screenWidth: 0,
        screenHeight: 0,
        activeChunks: 0,
    };

    private _grid: THREE.GridHelper | null = null;
    private _rafId: number | null = null;
    private _lastStateSaveAt = -1;
    private _lastSavedStateKey = "";

    constructor(canvas: HTMLCanvasElement, info: HTMLElement | null = null) {
        this._canvas = canvas;
        this._info = info;

        this._configureOptions();
        this._seedSharedObjectDefaults();

        this._config = normalizeSkyLayersLabConfig(
            options.Read(CONFIG_KEY, createSkyLayersLabDefaults(), true)
        );
        options.Set(CONFIG_KEY, this._config);

        this._renderer = new THREE.WebGLRenderer({
            canvas,
            antialias: true,
            alpha: false,
        });
        this._renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this._renderer.outputColorSpace = THREE.SRGBColorSpace;

        const size = this._readCanvasSize();
        this._readBuffer = this._createRenderTarget(size.width, size.height, "cloud-field-lab-read");
        this._writeBuffer = this._createRenderTarget(size.width, size.height, "cloud-field-lab-write");
        this._cloudPass.renderToScreen = true;

        this._scene.add(this._axes);
        this._rebuildGrid();

        this._camera.position.set(0, 22, 42);
        this._controls = new OrbitControls(this._camera, canvas);
        this._controls.target.set(0, 14, 0);
        this._controls.enableDamping = true;
        this._controls.dampingFactor = 0.08;
        this._controls.rotateSpeed = 0.42;
        this._controls.zoomSpeed = 0.8;
        this._controls.panSpeed = 0.35;
        this._applyViewState(options.Read(VIEW_STATE_KEY, this._getDefaultViewState(), true));

        this._worldField = new WorldField({
            amplitude: this._config.field.amplitude,
            frequency: this._config.field.frequency,
            speed: this._fieldSpeed.set(this._config.field.speedX, this._config.field.speedZ),
            time: 0,
            fieldOffset: this._fieldOffset,
            origin: this._fieldOrigin,
        });
        this._cloudField = new CloudField(this._worldField);
        this._cloudField.attachPreview(canvas.parentElement);
        this._scene.add(this._cloudField);

        this._initGui();
        this._applySceneConfig();
        this._onResize();
        window.addEventListener("resize", this._onResize);
        window.addEventListener("beforeunload", this._saveLabStateNow);
        window.addEventListener("pagehide", this._saveLabStateNow);
    }

    start() {
        if (this._rafId != null) return;
        this._tick();
    }

    dispose() {
        if (this._rafId != null) {
            cancelAnimationFrame(this._rafId);
            this._rafId = null;
        }
        window.removeEventListener("resize", this._onResize);
        window.removeEventListener("beforeunload", this._saveLabStateNow);
        window.removeEventListener("pagehide", this._saveLabStateNow);
        this._saveLabStateNow();
        this._controls.dispose();
        this._cloudField.dispose();
        this._worldField.dispose();
        this._cloudPass.dispose();
        this._disposeGrid();
        this._readBuffer.dispose();
        this._writeBuffer.dispose();
        this._renderer.dispose();
        options.gui?.dispose?.();
    }

    private _configureOptions() {
        options.gui?.dispose?.();
        options.mainKey = LAB_STORAGE_KEY;
        options.name_versiones = LAB_VERSION;
        options.characterConfigId = null;
        options._inited = false;
        options.init();
        Object.assign(options.base, {
            hasOrthographicCamera: false,
            backColor: "#081525",
            enablePencill: false,
            mainEffect: false,
            scaleResolution: 0.5,
            bloomEffect: {
                enable: false,
                strength: 0,
                radius: 0,
                threshold: 0,
            },
            acvaEffect: {
                enable: false,
                acvaEffectSampl: 1,
            },
        });
        options.Set("base", options.base);
        options.setDebugMode(true, true);
        options.gui.expanded = true;
    }

    private _seedSharedObjectDefaults() {
        const seedVersion = Number(options.Get(LAB_SEED_VERSION_KEY, 0));
        if (!Number.isFinite(seedVersion) || seedVersion < SKY_LAYERS_LAB_SEED_VERSION) {
            this._applySunFlyeBirdSeed();
            return;
        }

        const worldConfig = options.Get(WORLD_CHUNK_CONFIG_KEY, null);
        if (!worldConfig || typeof worldConfig !== "object") {
            options.Set(WORLD_CHUNK_CONFIG_KEY, { ...SUN_FLYE_BIRD_WORLD_CHUNK_CONFIG });
        }

        const cloudConfig = options.Get(CLOUD_FIELD_CONFIG_KEY, null);
        if (!cloudConfig || typeof cloudConfig !== "object") {
            options.Set(CLOUD_FIELD_CONFIG_KEY, this._createSeedCloudConfig());
        }
    }

    private _createSeedCloudConfig() {
        return normalizeCloudFieldConfig({
            ...createCloudFieldConfig(),
            ...SUN_FLYE_BIRD_CLOUD_FIELD_CONFIG,
            enabled: true,
            screen_enabled: true,
            screen_mode: "source_reference",
            preview_enabled: true,
        });
    }

    private _applySunFlyeBirdSeed() {
        options.Set(WORLD_CHUNK_CONFIG_KEY, { ...SUN_FLYE_BIRD_WORLD_CHUNK_CONFIG });
        options.Set(CLOUD_FIELD_CONFIG_KEY, this._createSeedCloudConfig());
        options.Set(CONFIG_KEY, normalizeSkyLayersLabConfig({
            ...createSkyLayersLabDefaults(),
            scene: {
                ...createSkyLayersLabDefaults().scene,
                background: "#081525",
                gridSize: 120,
                gridDivisions: 24,
            },
            field: {
                ...createSkyLayersLabDefaults().field,
                animate: true,
                speedX: 0.32,
                speedZ: 0.09,
                amplitude: 0,
                frequency: 0.018,
            },
        }));
        options.Set(LAB_SEED_VERSION_KEY, SKY_LAYERS_LAB_SEED_VERSION);
    }

    private _createRenderTarget(width: number, height: number, name: string) {
        const target = new THREE.WebGLRenderTarget(width, height, {
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
            format: THREE.RGBAFormat,
            depthBuffer: true,
            stencilBuffer: false,
        });
        target.texture.name = `${name}-color`;
        target.depthTexture = new THREE.DepthTexture(width, height, THREE.UnsignedShortType);
        target.depthTexture.name = `${name}-depth`;
        return target;
    }

    private _readCanvasSize() {
        return {
            width: Math.max(1, this._canvas.clientWidth || window.innerWidth || 1),
            height: Math.max(1, this._canvas.clientHeight || window.innerHeight || 1),
        };
    }

    private _resizeRenderTarget(target: THREE.WebGLRenderTarget, width: number, height: number, name: string) {
        target.setSize(width, height);
        target.depthTexture?.dispose();
        target.depthTexture = new THREE.DepthTexture(width, height, THREE.UnsignedShortType);
        target.depthTexture.name = `${name}-depth`;
    }

    private _getDefaultViewState(): LabViewState {
        return {
            cameraPosition: { x: 0, y: 22, z: 42 },
            controlsTarget: { x: 0, y: 14, z: 0 },
        };
    }

    private _applyViewState(state: Partial<LabViewState> = {}) {
        const fallback = this._getDefaultViewState();
        this._copyVectorLike(this._camera.position, state.cameraPosition, fallback.cameraPosition);
        this._copyVectorLike(this._controls.target, state.controlsTarget, fallback.controlsTarget);
        this._camera.lookAt(this._controls.target);
        this._controls.update();
    }

    private _copyVectorLike(target: THREE.Vector3, source: any, fallback: { x: number; y: number; z: number; }) {
        const x = Number(source?.x);
        const y = Number(source?.y);
        const z = Number(source?.z);
        target.set(
            Number.isFinite(x) ? x : fallback.x,
            Number.isFinite(y) ? y : fallback.y,
            Number.isFinite(z) ? z : fallback.z,
        );
    }

    private _saveConfig = () => {
        normalizeSkyLayersLabConfigInPlace(this._config);
        options.Set(CONFIG_KEY, this._config);
        this._applySceneConfig();
    };

    private _applySceneConfig() {
        options.base.backColor = this._config.scene.background;
        options.Set("base", options.base);
        this._scene.background = new THREE.Color(this._config.scene.background);
        this._renderer.setClearColor(this._config.scene.background, 1);
        this._renderer.toneMappingExposure = this._config.scene.exposure;
        this._axes.visible = this._config.scene.showAxes;
        if (this._grid) {
            this._grid.visible = this._config.scene.showGrid;
        }
        this._controls.autoRotate = this._config.camera.autoRotate;
        this._controls.autoRotateSpeed = this._config.camera.autoRotateSpeed;
    }

    private _rebuildGrid() {
        this._disposeGrid();
        this._grid = new THREE.GridHelper(
            this._config?.scene.gridSize ?? 120,
            this._config?.scene.gridDivisions ?? 24,
            0x77b7ff,
            0x24435f,
        );
        this._grid.name = "CloudFieldLabGrid";
        this._grid.position.y = 0;
        this._grid.visible = this._config?.scene.showGrid ?? true;
        this._scene.add(this._grid);
    }

    private _disposeGrid() {
        if (!this._grid) return;
        this._scene.remove(this._grid);
        this._grid.geometry.dispose();
        const material = this._grid.material;
        if (Array.isArray(material)) {
            material.forEach((it) => it.dispose());
        } else {
            material.dispose();
        }
        this._grid = null;
    }

    private _initGui() {
        const lab = options.gui.addFolder({ title: "Cloud Field Sky Lab", expanded: true });
        lab.addButton({ title: "copy lab JSON" }).on("click", () => {
            const saves = options.getSaves();
            console.log(saves);
            navigator.clipboard?.writeText(saves);
        });
        lab.addButton({ title: "copy CloudField config" }).on("click", () => {
            const cloudConfig = options.Get(CLOUD_FIELD_CONFIG_KEY, null);
            const json = JSON.stringify(cloudConfig, null, 2);
            console.log(json);
            navigator.clipboard?.writeText(json);
        });
        lab.addButton({ title: "reset Sun-Flye bird seed" }).on("click", () => {
            this._applySunFlyeBirdSeed();
            window.location.reload();
        });
        addConfigDescriptionList({
            folder: lab,
            expanded: false,
            items: SKY_LAYERS_LAB_INFO,
            model: this._runtime,
            monitors: SKY_LAYERS_RUNTIME_MONITORS,
        });

        const sceneFolder = lab.addFolder({ title: "Scene helpers", expanded: true });
        sceneFolder.addInput(this._config.scene, "background", { label: "background" }).on("change", this._saveConfig);
        sceneFolder.addInput(this._config.scene, "exposure", { label: "exposure", min: 0.1, max: 3, step: 0.01 }).on("change", this._saveConfig);
        sceneFolder.addInput(this._config.scene, "showAxes", { label: "axes" }).on("change", this._saveConfig);
        sceneFolder.addInput(this._config.scene, "showGrid", { label: "grid" }).on("change", this._saveConfig);
        sceneFolder.addInput(this._config.scene, "gridSize", { label: "grid_size", min: 20, max: 800, step: 1 }).on("change", () => {
            this._saveConfig();
            this._rebuildGrid();
        });
        sceneFolder.addInput(this._config.scene, "gridDivisions", { label: "grid_divs", min: 4, max: 160, step: 1 }).on("change", () => {
            this._saveConfig();
            this._rebuildGrid();
        });
        addConfigDescriptionList({ folder: sceneFolder, expanded: false, items: SKY_LAYERS_SCENE_INFO });

        const fieldFolder = lab.addFolder({ title: "World field drive", expanded: true });
        fieldFolder.addInput(this._config.field, "animate", { label: "animate" }).on("change", this._saveConfig);
        fieldFolder.addInput(this._config.field, "speedX", { label: "speed_x", min: -12, max: 12, step: 0.01 }).on("change", this._saveConfig);
        fieldFolder.addInput(this._config.field, "speedZ", { label: "speed_z", min: -12, max: 12, step: 0.01 }).on("change", this._saveConfig);
        fieldFolder.addInput(this._config.field, "amplitude", { label: "amplitude", min: 0, max: 80, step: 0.01 }).on("change", this._saveConfig);
        fieldFolder.addInput(this._config.field, "frequency", { label: "frequency", min: 0.001, max: 0.2, step: 0.001 }).on("change", this._saveConfig);
        addConfigDescriptionList({ folder: fieldFolder, expanded: false, items: SKY_LAYERS_FIELD_INFO });

        const cameraFolder = lab.addFolder({ title: "Camera", expanded: false });
        cameraFolder.addInput(this._config.camera, "autoRotate", { label: "auto_rotate" }).on("change", this._saveConfig);
        cameraFolder.addInput(this._config.camera, "autoRotateSpeed", { label: "rotate_speed", min: -2, max: 2, step: 0.01 }).on("change", this._saveConfig);

        const debugFolder = lab.addFolder({ title: "Lab debug", expanded: false });
        debugFolder.addInput(this._config.debug, "freezeCloudTime", { label: "freeze_time" }).on("change", this._saveConfig);
        debugFolder.addInput(this._config.debug, "showStats", { label: "stats" }).on("change", this._saveConfig);

        WorldField.guiFolder = null;
        CloudField.guiFolder = null;
        this._worldField.initGUI();
        this._cloudField.initGUI();
    }

    private _syncWorldField(elapsed: number) {
        this._fieldSpeed.set(
            this._config.field.animate ? this._config.field.speedX : 0,
            this._config.field.animate ? this._config.field.speedZ : 0,
        );
        this._worldField.sync({
            amplitude: this._config.field.amplitude,
            frequency: this._config.field.frequency,
            speed: this._fieldSpeed,
            time: this._config.field.animate ? elapsed : 0,
            fieldOffset: this._fieldOffset,
            origin: this._fieldOrigin,
        });
    }

    private _renderSceneToReadBuffer() {
        this._renderer.setRenderTarget(this._readBuffer);
        this._renderer.clear(true, true, true);
        this._renderer.render(this._scene, this._camera);
    }

    private _renderSceneToScreen() {
        this._renderer.setRenderTarget(null);
        this._renderer.clear(true, true, true);
        this._renderer.render(this._scene, this._camera);
    }

    private _syncCloudPass(elapsed: number) {
        const cloudTime = this._config.debug.freezeCloudTime ? 0 : elapsed;
        this._cloudPass.syncCamera(this._camera);
        this._cloudPass.syncFromField(
            this._cloudField.config,
            this._worldField,
            cloudTime,
            this._config.scene.background,
            this._worldField.getFieldShiftWorld(1, this._fieldShift),
        );
    }

    private _syncRuntime() {
        this._runtime.depthOk = this._cloudPass.depthOk;
        this._runtime.cloudMs = this._cloudPass.cloudMs;
        this._runtime.screenWidth = this._cloudPass.renderWidth;
        this._runtime.screenHeight = this._cloudPass.renderHeight;
        this._runtime.activeChunks = this._worldField.chunkDebug.activeChunkCount;
        this._cloudField.syncScreenRuntime({
            enabled: this._cloudPass.enabled,
            mode: this._cloudPass.activeMode,
            scale: this._cloudPass.activeScale,
            steps: this._cloudPass.activeSteps,
            renderWidth: this._cloudPass.renderWidth,
            renderHeight: this._cloudPass.renderHeight,
            depthOk: this._cloudPass.depthOk,
            cloudMs: this._cloudPass.cloudMs,
        });
    }

    private _getLabStateKey() {
        return [
            this._camera.position.x.toFixed(4),
            this._camera.position.y.toFixed(4),
            this._camera.position.z.toFixed(4),
            this._controls.target.x.toFixed(4),
            this._controls.target.y.toFixed(4),
            this._controls.target.z.toFixed(4),
            JSON.stringify(this._config),
        ].join("|");
    }

    private _saveLabStateNow = () => {
        const viewState: LabViewState = {
            cameraPosition: {
                x: this._camera.position.x,
                y: this._camera.position.y,
                z: this._camera.position.z,
            },
            controlsTarget: {
                x: this._controls.target.x,
                y: this._controls.target.y,
                z: this._controls.target.z,
            },
        };
        options.Set(VIEW_STATE_KEY, viewState);
        options.tweakpaneStateManager?.flush?.();
        this._lastSavedStateKey = this._getLabStateKey();
        this._lastStateSaveAt = this._clock.elapsedTime;
    };

    private _saveLabStateThrottled(elapsed: number) {
        if (elapsed - this._lastStateSaveAt < 0.5) return;
        const stateKey = this._getLabStateKey();
        if (stateKey === this._lastSavedStateKey) return;
        this._saveLabStateNow();
    }

    private _tick = () => {
        this._rafId = requestAnimationFrame(this._tick);

        const delta = Math.min(this._clock.getDelta(), 0.1);
        const elapsed = this._clock.elapsedTime;

        this._controls.update();
        this._syncWorldField(elapsed);
        this._cloudField.update(delta, null, null);
        this._syncCloudPass(elapsed);

        if (this._cloudPass.enabled) {
            this._renderSceneToReadBuffer();
            this._cloudPass.render(this._renderer, this._writeBuffer, this._readBuffer);
        } else {
            this._renderSceneToScreen();
        }

        this._syncRuntime();
        this._saveLabStateThrottled(elapsed);

        if (this._info) {
            this._info.style.display = this._config.debug.showStats ? "block" : "none";
            this._info.textContent = [
                `CloudField ${this._cloudPass.enabled ? "screen" : "off"}`,
                `mode ${this._cloudPass.activeMode}`,
                `depth ${this._cloudPass.depthOk ? "ok" : "miss"}`,
                `rt ${this._cloudPass.renderWidth}x${this._cloudPass.renderHeight}`,
                `cloud ${this._cloudPass.cloudMs.toFixed(2)}ms`,
                `chunks ${this._worldField.chunkDebug.activeChunkCount}`,
            ].join(" | ");
        }
    };

    private _onResize = () => {
        const { width, height } = this._readCanvasSize();
        this._camera.aspect = width / height;
        this._camera.updateProjectionMatrix();
        this._renderer.setSize(width, height, false);
        this._resizeRenderTarget(this._readBuffer, width, height, "cloud-field-lab-read");
        this._resizeRenderTarget(this._writeBuffer, width, height, "cloud-field-lab-write");
        this._cloudPass.setSize(width, height);
    };
}
