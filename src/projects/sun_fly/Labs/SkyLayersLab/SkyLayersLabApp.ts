import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls";

import { PageRenderLifecycleController } from "../../../../base/render/PageRenderLifecycleController";
import { addConfigDescriptionList, addConfigEnableBinding, addConfigResetButton, linkTweakpaneFolders } from "../../../../base/tweakpane/TweakpaneTools";
import { CloudField } from "../../Components/CloudField/CloudField";
import { createCloudFieldConfig, normalizeCloudFieldConfig } from "../../Components/CloudField/CloudFieldConfig";
import { CloudScreenPass } from "../../Components/CloudField/CloudScreenPass";
import { WorldField } from "../../Components/WorldField/WorldField";
import { SkyBox, type SkyBoxMotionSource } from "../../Components/SkyBox";
import { createSkyBoxConfigDefaults } from "../../Components/SkyBoxConfig";
import options from "../../options";
import { LabRuntimeFooter } from "../LabRuntimeFooter";
import {
    createSkyLayersLabDefaults,
    normalizeSkyLayersLabConfig,
    normalizeSkyLayersLabConfigInPlace,
    SkyLayersLabConfig,
} from "./SkyLayersLabConfig";
import {
    SKY_LAYERS_FIELD_INFO,
    SKY_LAYERS_FLIGHT_INFO,
    SKY_LAYERS_LAB_INFO,
    SKY_LAYERS_RUNTIME_MONITORS,
    SKY_LAYERS_SCENE_INFO,
} from "./SkyLayersLabGuiMeta";
import {
    SKY_LAYERS_LAB_SEED_VERSION,
    SUN_FLYE_BIRD_CLOUD_FIELD_CONFIG,
    SUN_FLYE_BIRD_WORLD_CHUNK_CONFIG,
} from "./SkyLayersLabSeeds";
import {
    loadSkyLayersLabProjectSaveCatalog,
    SKY_LAYERS_LAB_SAVE_DIRECTORY,
} from "./saves/ProjectSaveCatalog";

const LAB_STORAGE_KEY = "Sun-Flye-SkyLayersLab";
const LAB_VERSION = "cloud field sky lab 0.4";
const CONFIG_KEY = "sky_layers_lab_config";
const VIEW_STATE_KEY = "sky_layers_lab_view_state";
const CLOUD_FIELD_CONFIG_KEY = "cloud_field_config_v2";
const WORLD_CHUNK_CONFIG_KEY = "-world_chunk_config";
const SKY_BOX_CONFIG_KEY = "sky_box_config";
const LAB_SEED_VERSION_KEY = "sky_layers_lab_seed_version";

type LabViewState = {
    cameraPosition: { x: number; y: number; z: number; };
    controlsTarget: { x: number; y: number; z: number; };
};

type LabRuntimeState = {
    fps: number;
    frameMs: number;
    depthOk: boolean;
    cloudMs: number;
    screenWidth: number;
    screenHeight: number;
    activeChunks: number;
    probeX: number;
    probeY: number;
    probeZ: number;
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
    private readonly _skyBox: SkyBox;
    private readonly _cloudPass = new CloudScreenPass();
    private readonly _readBuffer: THREE.WebGLRenderTarget;
    private readonly _writeBuffer: THREE.WebGLRenderTarget;
    private readonly _fieldOrigin = new THREE.Vector3(0, 0, 0);
    private readonly _fieldOffset = new THREE.Vector2(0, 0);
    private readonly _fieldSpeed = new THREE.Vector2();
    private readonly _fieldShift = new THREE.Vector3();
    private readonly _pressedKeys = new Set<string>();
    private readonly _flightMove = new THREE.Vector3();
    private readonly _flightForward = new THREE.Vector3();
    private readonly _flightRight = new THREE.Vector3();
    private readonly _flightHorizontal = new THREE.Vector3();
    private readonly _skyVelocity = new THREE.Vector3();
    private readonly _skyMotionSource: SkyBoxMotionSource = {
        getSkyMotionVelocity: (out = new THREE.Vector3()) => out.copy(this._skyVelocity),
        getSkyMotionLimits: (out = { cruiseSpeed: 0, boostSpeed: 0 }) => {
            const cruiseSpeed = Math.max(0, Number(this._config.flight.speed) || 0);
            out.cruiseSpeed = cruiseSpeed;
            out.boostSpeed = cruiseSpeed * Math.max(1, Number(this._config.flight.boost) || 1);
            return out;
        },
    };
    private readonly _axes = new THREE.AxesHelper(22);
    private readonly _runtimeFooter = new LabRuntimeFooter(options);
    private readonly _runtime: LabRuntimeState = {
        fps: 60,
        frameMs: 16.67,
        depthOk: false,
        cloudMs: 0,
        screenWidth: 0,
        screenHeight: 0,
        activeChunks: 0,
        probeX: 0,
        probeY: 0,
        probeZ: 0,
    };

    private _grid: THREE.GridHelper | null = null;
    private _rafId: number | null = null;
    private readonly _renderLifecycle = new PageRenderLifecycleController({
        pause: () => this._pauseRenderLoop(),
        resume: () => this._resumeRenderLoop(),
    });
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
        this._scene.add(this._cloudField);
        this._skyBox = new SkyBox({ defaultType: "star_volume" });
        this._scene.add(this._skyBox);

        this._initGui();
        this._applySceneConfig();
        this._onResize();
        window.addEventListener("resize", this._onResize);
        window.addEventListener("beforeunload", this._saveLabStateNow);
        window.addEventListener("pagehide", this._saveLabStateNow);
        window.addEventListener("keydown", this._onKeyDown);
        window.addEventListener("keyup", this._onKeyUp);
    }

    start() {
        this._renderLifecycle.start();
    }

    dispose() {
        this._renderLifecycle.dispose();
        if (this._rafId != null) {
            cancelAnimationFrame(this._rafId);
            this._rafId = null;
        }
        window.removeEventListener("resize", this._onResize);
        window.removeEventListener("beforeunload", this._saveLabStateNow);
        window.removeEventListener("pagehide", this._saveLabStateNow);
        window.removeEventListener("keydown", this._onKeyDown);
        window.removeEventListener("keyup", this._onKeyUp);
        this._saveLabStateNow();
        this._controls.dispose();
        this._skyBox.dispose();
        this._cloudField.dispose();
        this._worldField.dispose();
        this._cloudPass.dispose();
        this._disposeGrid();
        this._readBuffer.dispose();
        this._writeBuffer.dispose();
        this._renderer.dispose();
        SkyBox.guiFolder = null;
        CloudField.guiFolder = null;
        options.disposeGui();
    }

    private _configureOptions() {
        options.disposeGui();
        options.configureProjectSaveTarget({
            catalogLoader: loadSkyLayersLabProjectSaveCatalog,
            directoryPath: SKY_LAYERS_LAB_SAVE_DIRECTORY,
        });
        options.mainKey = LAB_STORAGE_KEY;
        options.name_versiones = LAB_VERSION;
        options.characterConfigId = null;
        options._inited = false;
        options.init();
        Object.assign(options.base, {
            hasOrthographicCamera: false,
            backColor: "#081525",
            scaleResolution: 0.5,
        });
        options.Set("base", options.base);
        options.setDebugMode(true, true);
        options.gui.expanded = true;
    }

    private _seedSharedObjectDefaults() {
        const seedVersion = Number(options.Get(LAB_SEED_VERSION_KEY, 0));
        if (!Number.isFinite(seedVersion) || seedVersion < SKY_LAYERS_LAB_SEED_VERSION) {
            this._applySunFlyeBirdSeed();
        } else {
            const worldConfig = options.Get(WORLD_CHUNK_CONFIG_KEY, null);
            if (!worldConfig || typeof worldConfig !== "object") {
                options.Set(WORLD_CHUNK_CONFIG_KEY, { ...SUN_FLYE_BIRD_WORLD_CHUNK_CONFIG });
            }

            const cloudConfig = options.Get(CLOUD_FIELD_CONFIG_KEY, null);
            if (!cloudConfig || typeof cloudConfig !== "object") {
                options.Set(CLOUD_FIELD_CONFIG_KEY, this._createSeedCloudConfig());
            }
        }

        const skyBoxConfig = options.Get(SKY_BOX_CONFIG_KEY, null);
        if (!skyBoxConfig || typeof skyBoxConfig !== "object") {
            options.Set(SKY_BOX_CONFIG_KEY, createSkyBoxConfigDefaults("star_volume"));
        }
    }

    private _createSeedCloudConfig() {
        const defaults = createCloudFieldConfig();
        return normalizeCloudFieldConfig({
            ...defaults,
            ...SUN_FLYE_BIRD_CLOUD_FIELD_CONFIG,
            enabled: true,
            screen_enabled: true,
            screen_mode: "source_world",
            sky: {
                ...defaults.sky,
                experimental_enabled: true,
                enabled: true,
                transition_mode: "manual",
                day_night_mix: 1,
                stars_enabled: false,
            },
        });
    }

    private _applySunFlyeBirdSeed() {
        options.Set(WORLD_CHUNK_CONFIG_KEY, { ...SUN_FLYE_BIRD_WORLD_CHUNK_CONFIG });
        options.Set(CLOUD_FIELD_CONFIG_KEY, this._createSeedCloudConfig());
        options.Set(SKY_BOX_CONFIG_KEY, createSkyBoxConfigDefaults("star_volume"));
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
        this._runtimeFooter.initGui({
            expanded: true,
            renderer: this._renderer,
            copyPayloads: [
                { title: "copy CloudField config", getValue: () => options.Get(CLOUD_FIELD_CONFIG_KEY, null) },
                { title: "copy SkyBox config", getValue: () => options.Get(SKY_BOX_CONFIG_KEY, null) },
                { title: "copy WorldChunk config", getValue: () => options.Get(WORLD_CHUNK_CONFIG_KEY, null) },
            ],
            monitors: [
                { model: this._runtime, key: "cloudMs", label: "cloud_ms", format: (v: number) => Number(v || 0).toFixed(2) },
                { model: this._runtime, key: "screenWidth", label: "screen_w", format: (v: number) => Number(v || 0).toFixed(0) },
                { model: this._runtime, key: "screenHeight", label: "screen_h", format: (v: number) => Number(v || 0).toFixed(0) },
            ],
        });
        const lab = options.gui.addFolder({ title: "Cloud Field Sky Lab", expanded: true });
        addConfigResetButton({ folder: lab, target: this._config as unknown as Record<string, any>, getDefaults: () => createSkyLayersLabDefaults() as unknown as Record<string, any>, onReset: this._saveConfig, tooltip: "Reset Cloud Field Sky Lab" });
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
        addConfigResetButton({ folder: sceneFolder, target: this._config.scene as unknown as Record<string, any>, getDefaults: () => createSkyLayersLabDefaults().scene as unknown as Record<string, any>, onReset: () => { this._saveConfig(); this._rebuildGrid(); }, tooltip: "Reset Scene helpers" });

        const fieldFolder = lab.addFolder({ title: "World field drive", expanded: true });
        fieldFolder.addInput(this._config.field, "animate", { label: "animate" }).on("change", this._saveConfig);
        fieldFolder.addInput(this._config.field, "speedX", { label: "speed_x", min: -12, max: 12, step: 0.01 }).on("change", this._saveConfig);
        fieldFolder.addInput(this._config.field, "speedZ", { label: "speed_z", min: -12, max: 12, step: 0.01 }).on("change", this._saveConfig);
        fieldFolder.addInput(this._config.field, "amplitude", { label: "amplitude", min: 0, max: 80, step: 0.01 }).on("change", this._saveConfig);
        fieldFolder.addInput(this._config.field, "frequency", { label: "frequency", min: 0.001, max: 0.2, step: 0.001 }).on("change", this._saveConfig);
        addConfigDescriptionList({ folder: fieldFolder, expanded: false, items: SKY_LAYERS_FIELD_INFO });
        addConfigResetButton({ folder: fieldFolder, target: this._config.field as unknown as Record<string, any>, getDefaults: () => createSkyLayersLabDefaults().field as unknown as Record<string, any>, onReset: this._saveConfig, tooltip: "Reset World field drive" });

        const cameraFolder = lab.addFolder({ title: "Camera", expanded: false });
        cameraFolder.addInput(this._config.camera, "autoRotate", { label: "auto_rotate" }).on("change", this._saveConfig);
        cameraFolder.addInput(this._config.camera, "autoRotateSpeed", { label: "rotate_speed", min: -2, max: 2, step: 0.01 }).on("change", this._saveConfig);
        addConfigResetButton({ folder: cameraFolder, target: this._config.camera as unknown as Record<string, any>, getDefaults: () => createSkyLayersLabDefaults().camera as unknown as Record<string, any>, onReset: this._saveConfig, tooltip: "Reset Camera" });

        const flightFolder = lab.addFolder({ title: "Flight probe", expanded: true });
        flightFolder.addInput(this._config.flight, "enabled", { label: "enabled" }).on("change", this._saveConfig);
        addConfigEnableBinding({ folder: flightFolder, model: this._config.flight as unknown as Record<string, any>, key: "enabled", onChange: this._saveConfig, tooltip: "Flight probe" });
        flightFolder.addInput(this._config.flight, "anchorMode", {
            label: "anchor",
            options: {
                fixed_world: "fixed_world",
                follow_probe: "follow_probe",
            },
        }).on("change", this._saveConfig);
        flightFolder.addInput(this._config.flight, "speed", { label: "speed", min: 0.1, max: 120, step: 0.1 }).on("change", this._saveConfig);
        flightFolder.addInput(this._config.flight, "verticalSpeed", { label: "vertical", min: 0.1, max: 120, step: 0.1 }).on("change", this._saveConfig);
        flightFolder.addInput(this._config.flight, "boost", { label: "boost", min: 1, max: 12, step: 0.1 }).on("change", this._saveConfig);
        flightFolder.addButton({ title: "reset flight view" }).on("click", () => {
            this._resetFlightView();
            this._saveLabStateNow();
        });
        addConfigDescriptionList({ folder: flightFolder, expanded: false, items: SKY_LAYERS_FLIGHT_INFO });
        addConfigResetButton({ folder: flightFolder, target: this._config.flight as unknown as Record<string, any>, getDefaults: () => createSkyLayersLabDefaults().flight as unknown as Record<string, any>, onReset: this._saveConfig, tooltip: "Reset Flight probe" });

        const debugFolder = lab.addFolder({ title: "Lab debug", expanded: false });
        debugFolder.addInput(this._config.debug, "freezeCloudTime", { label: "freeze_time" }).on("change", this._saveConfig);
        debugFolder.addInput(this._config.debug, "showStats", { label: "stats" }).on("change", this._saveConfig);
        addConfigResetButton({ folder: debugFolder, target: this._config.debug as unknown as Record<string, any>, getDefaults: () => createSkyLayersLabDefaults().debug as unknown as Record<string, any>, onReset: this._saveConfig, tooltip: "Reset Lab debug" });

        WorldField.guiFolder = null;
        SkyBox.guiFolder = null;
        CloudField.guiFolder = null;
        this._worldField.initGUI();
        this._skyBox.initGUI();
        this._cloudField.initGUI();
        const skyBoxFolder = this._skyBox.guiFolder;
        const cloudFolder = this._cloudField.guiFolder;
        const cloudSkyFolder = this._cloudField.skyGuiFolder;
        const cloudNightFolder = this._cloudField.nightSkyGuiFolder;
        if (skyBoxFolder && cloudFolder && cloudSkyFolder && cloudNightFolder) {
            linkTweakpaneFolders({
                canonical: skyBoxFolder,
                mirror: cloudNightFolder,
                mirrorAncestors: [cloudFolder, cloudSkyFolder],
                accent: "#6ee7ff",
                canonicalTooltip: "Open CloudField night sky and alternative stars",
                mirrorTooltip: "Open SkyBox star renderer",
            });
        }
    }

    private _resetFlightView() {
        const cloudConfig = this._cloudField.config;
        const bottom = this._worldField.origin.y + cloudConfig.altitude - cloudConfig.height * 0.5;
        const center = this._worldField.origin.y + cloudConfig.altitude;
        const cameraY = Math.min(bottom - 2, center - Math.max(4, cloudConfig.height * 0.65));
        this._camera.position.set(this._worldField.origin.x, cameraY, this._worldField.origin.z - 28);
        this._controls.target.set(this._worldField.origin.x, center, this._worldField.origin.z + 18);
        this._camera.lookAt(this._controls.target);
        this._controls.update();
    }

    private _isFlightKeyDown(...codes: string[]) {
        return codes.some((code) => this._pressedKeys.has(code));
    }

    private _isEditableTarget(target: EventTarget | null) {
        if (!(target instanceof HTMLElement)) return false;
        const tag = target.tagName.toLowerCase();
        return target.isContentEditable || tag === "input" || tag === "textarea" || tag === "select";
    }

    private _shouldCaptureFlightKey(code: string) {
        return code === "KeyW"
            || code === "KeyA"
            || code === "KeyS"
            || code === "KeyD"
            || code === "KeyQ"
            || code === "KeyE"
            || code === "Space"
            || code === "ControlLeft"
            || code === "ControlRight"
            || code === "ShiftLeft"
            || code === "ShiftRight";
    }

    private _onKeyDown = (event: KeyboardEvent) => {
        if (this._isEditableTarget(event.target)) return;
        if (this._config.flight.enabled && this._shouldCaptureFlightKey(event.code)) {
            event.preventDefault();
        }
        this._pressedKeys.add(event.code);
    };

    private _onKeyUp = (event: KeyboardEvent) => {
        this._pressedKeys.delete(event.code);
    };

    private _updateFlight(delta: number) {
        this._skyVelocity.set(0, 0, 0);
        if (!this._config.flight.enabled) return;

        this._flightHorizontal.set(0, 0, 0);
        this._flightMove.set(0, 0, 0);
        this._camera.getWorldDirection(this._flightForward).normalize();
        this._flightRight.setFromMatrixColumn(this._camera.matrixWorld, 0).normalize();

        if (this._isFlightKeyDown("KeyW")) this._flightHorizontal.add(this._flightForward);
        if (this._isFlightKeyDown("KeyS")) this._flightHorizontal.addScaledVector(this._flightForward, -1);
        if (this._isFlightKeyDown("KeyD")) this._flightHorizontal.add(this._flightRight);
        if (this._isFlightKeyDown("KeyA")) this._flightHorizontal.addScaledVector(this._flightRight, -1);
        if (this._flightHorizontal.lengthSq() > 0.000001) {
            const speed = this._config.flight.speed * delta;
            this._flightMove.add(this._flightHorizontal.normalize().multiplyScalar(speed));
        }

        const up = this._isFlightKeyDown("KeyE", "Space") ? 1 : 0;
        const down = this._isFlightKeyDown("KeyQ", "ControlLeft", "ControlRight") ? 1 : 0;
        const vertical = up - down;
        if (vertical !== 0) {
            this._flightMove.y += vertical * this._config.flight.verticalSpeed * delta;
        }

        if (this._flightMove.lengthSq() <= 0.000001) return;
        if (this._isFlightKeyDown("ShiftLeft", "ShiftRight")) {
            this._flightMove.multiplyScalar(this._config.flight.boost);
        }
        this._skyVelocity.copy(this._flightMove).multiplyScalar(1 / Math.max(0.0001, delta));
        this._camera.position.add(this._flightMove);
        this._controls.target.add(this._flightMove);
    }

    private _syncWorldField(elapsed: number) {
        if (this._config.flight.anchorMode === "follow_probe") {
            this._fieldOrigin.set(this._camera.position.x, 0, this._camera.position.z);
        } else {
            this._fieldOrigin.set(0, 0, 0);
        }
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
        this._cloudPass.setSkyBoxEmissionComposition(this._skyBox.usesEmissionBackgroundComposition);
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
        this._runtime.probeX = this._camera.position.x;
        this._runtime.probeY = this._camera.position.y;
        this._runtime.probeZ = this._camera.position.z;
        this._cloudField.syncScreenRuntime({
            enabled: this._cloudPass.enabled,
            mode: this._cloudPass.activeMode,
            scale: this._cloudPass.activeScale,
            steps: this._cloudPass.activeSteps,
            renderWidth: this._cloudPass.renderWidth,
            renderHeight: this._cloudPass.renderHeight,
            depthOk: this._cloudPass.depthOk,
            cloudMs: this._cloudPass.cloudMs,
            islandRequested: this._cloudPass.islandRequested,
            islandMaskAvailable: this._cloudPass.islandMaskAvailable,
            islandDepthCapSafe: this._cloudPass.islandDepthCapSafe,
            islandAvailable: this._cloudPass.islandAvailable,
            islandActive: this._cloudPass.islandActive,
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

    private _pauseRenderLoop() {
        if (this._rafId == null) return;
        cancelAnimationFrame(this._rafId);
        this._rafId = null;
        this._pressedKeys.clear();
    }

    private _resumeRenderLoop() {
        if (this._rafId != null) return;
        this._clock.oldTime = performance.now();
        this._tick();
    }

    private _tick = () => {
        this._rafId = requestAnimationFrame(this._tick);

        const delta = Math.min(this._clock.getDelta(), 0.1);
        const elapsed = this._clock.elapsedTime;
        const frameStats = this._runtimeFooter.beginFrame(delta);
        this._runtime.frameMs = frameStats.frameMs;
        this._runtime.fps = frameStats.fps;

        this._updateFlight(delta);
        this._controls.update();
        this._syncWorldField(elapsed);
        this._cloudField.setExternalStarsActive(this._skyBox.ownsStarField);
        this._cloudField.update(delta, this._camera.position);
        this._skyBox.setNightFactor(this._cloudField.getSkyNightFactor());
        this._skyBox.update(delta, this._skyMotionSource, this._camera);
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
                `fps ${this._runtime.fps.toFixed(0)}`,
                `frame ${this._runtime.frameMs.toFixed(2)}ms`,
                `depth ${this._cloudPass.depthOk ? "ok" : "miss"}`,
                `rt ${this._cloudPass.renderWidth}x${this._cloudPass.renderHeight}`,
                `cloud ${this._cloudPass.cloudMs.toFixed(2)}ms`,
                `chunks ${this._worldField.chunkDebug.activeChunkCount}`,
                `probe ${this._camera.position.x.toFixed(1)},${this._camera.position.y.toFixed(1)},${this._camera.position.z.toFixed(1)}`,
            ].join(" | ");
        }
        this._runtimeFooter.endFrame();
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
