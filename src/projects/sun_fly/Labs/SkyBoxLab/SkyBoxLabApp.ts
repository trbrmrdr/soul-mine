import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls";

import options from "../../options";
import { MorphMesh } from "../../Components/MorphMesh/MorphMesh";
import { WorldField } from "../../Components/WorldField/WorldField";
import { addConfigDebugToggle, addConfigDescriptionList, addConfigResetButton, addCustomBezierControl, addLabeledSectionBlade } from "../../../../base/tweakpane/TweakpaneTools";
import { SkyBoxLabProbe, SkyBoxLabProbeConfig, SkyBoxLabProbeState, createSkyBoxLabProbeDefaults } from "./SkyBoxLabProbe";
import { SkyBoxLabSkyBox } from "./SkyBoxLabSkyBox";
import { SKY_BOX_LAB_INFO, SKY_BOX_PROBE_DEBUG_LEGEND, SKY_BOX_PROBE_INFO, SKY_BOX_PROBE_MONITORS } from "./SkyBoxLabGuiMeta";
import { LabRuntimeFooter } from "../LabRuntimeFooter";

const LAB_STORAGE_KEY = "Sun-Flye-SkyBoxLab";
const LAB_VERSION = "skybox lab 0.1";
const LAB_DEFAULTS_VERSION = "persist-debug-0.5";
const PROBE_CONFIG_KEY = "sky_box_lab_probe_config";
const PROBE_STATE_KEY = "sky_box_lab_probe_state";
const VIEW_STATE_KEY = "sky_box_lab_view_state";
const LAB_BACK_COLOR = "#02040b";

type LabRuntimeConfig = {
    showMorphMesh: boolean;
    showProbe: boolean;
    showGrid: boolean;
};

const createLabRuntimeDefaults = (): LabRuntimeConfig => ({
    showMorphMesh: true,
    showProbe: true,
    showGrid: false,
});

type LabViewState = {
    cameraPosition: { x: number; y: number; z: number; };
    controlsTarget: { x: number; y: number; z: number; };
};

export class SkyBoxLabApp {
    private readonly _canvas: HTMLCanvasElement;
    private readonly _info: HTMLElement | null;
    private readonly _renderer: THREE.WebGLRenderer;
    private readonly _scene = new THREE.Scene();
    private readonly _camera = new THREE.PerspectiveCamera(68, 1, 0.01, 20000);
    private readonly _clock = new THREE.Clock(true);
    private readonly _controls: OrbitControls;
    private readonly _worldField: WorldField;
    private readonly _morphMesh: MorphMesh;
    private readonly _skyBox: SkyBoxLabSkyBox;
    private readonly _probe: SkyBoxLabProbe;
    private readonly _grid = new THREE.GridHelper(120, 24, 0x27485f, 0x172536);
    private readonly _runtimeConfig: LabRuntimeConfig;
    private readonly _runtimeFooter = new LabRuntimeFooter(options);

    private _rafId: number | null = null;
    private _lastStateSaveAt = -1;
    private _lastSavedStateKey = "";

    constructor(canvas: HTMLCanvasElement, info: HTMLElement | null = null) {
        this._canvas = canvas;
        this._info = info;

        this._configureOptions();
        this._seedLabDefaults();

        this._renderer = new THREE.WebGLRenderer({
            canvas,
            antialias: true,
        });
        this._renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this._renderer.outputColorSpace = THREE.SRGBColorSpace;

        options.base.backColor = LAB_BACK_COLOR;
        this._scene.background = new THREE.Color(options.base.backColor);

        this._camera.position.set(0.8, 2.2, 5.8);
        this._camera.lookAt(0, 0.35, 0);

        this._controls = new OrbitControls(this._camera, canvas);
        this._controls.target.set(0, 0.35, 0);
        this._controls.enableDamping = true;
        this._controls.dampingFactor = 0.08;
        this._applyViewState(this._readViewState());

        this._scene.add(new THREE.AmbientLight(0x8fa5ca, 0.58));
        this._scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x121d34, 0.95));
        const sun = new THREE.DirectionalLight(0xf8fbff, 2.45);
        sun.position.set(-3.5, 7.0, 4.2);
        this._scene.add(sun);
        const rim = new THREE.DirectionalLight(0x77bbff, 0.92);
        rim.position.set(4.0, 3.2, -5.5);
        this._scene.add(rim);

        this._worldField = new WorldField();
        this._morphMesh = new MorphMesh(this._worldField);
        this._morphMesh.position.y = -0.42;
        this._scene.add(this._morphMesh);

        this._skyBox = new SkyBoxLabSkyBox();
        this._scene.add(this._skyBox);

        this._probe = new SkyBoxLabProbe(this._readProbeConfig(), this._readProbeState());
        this._scene.add(this._probe);

        this._grid.position.y = -0.395;
        this._runtimeConfig = options.Read("sky_box_lab_runtime", createLabRuntimeDefaults(), true);
        this._scene.add(this._grid);
        this._syncRuntimeVisibility();

        this._initGui();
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
        this._probe.dispose();
        this._skyBox.dispose();
        this._morphMesh.dispose();
        this._worldField.dispose?.();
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
            backColor: LAB_BACK_COLOR,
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

    private _seedLabDefaults() {
        const storedWorldConfig = options.Get("-world_chunk_config", null);
        if (!storedWorldConfig) {
            options.Set("-world_chunk_config", {
                enabled: true,
                ch_size: 3,
                chunkSize: 80,
                chunkResolution: 96,
                debugShowGrid: false,
                debugShowCenterChunk: false,
                debugShowLocalBounds: false,
                debugShowSamples: false,
                debugShowStartPoints: false,
                debugShowTexture: false,
            });
        } else if (Number(storedWorldConfig.ch_size) < 3) {
            options.Set("-world_chunk_config", {
                ...storedWorldConfig,
                ch_size: 3,
            });
        }

        if (!options.Get("morphMesh_config", null)) {
            options.Set("morphMesh_config", {
                enable: true,
                surface: {
                    ch_size: 1,
                    ch_size_c: 1,
                    centerResolution: 140,
                    outerResolution: 48,
                },
                shaderMat: {
                    dTime: -1,
                    wirframe: false,
                    diffuse: "#2f6fa7",
                    roughness: 0.62,
                    metalness: 0.02,
                    amplitude: 0.46,
                    frequency: 0.28,
                    speed: { x: 0.0, y: 0.0 },
                    cameraDens: 1.4,
                    cameraDensDepth: 0.72,
                    cameraDensSize: 1,
                    cameraRad: 3.03,
                    uDistortionFrequency: 1.5,
                    uDistortionStrength: 0.65,
                    uDisplacementFrequency: 2.12,
                    uDisplacementStrength: 0.152,
                },
            });
        } else {
            options.Read("morphMesh_config", {
                enable: true,
                surface: {
                    ch_size: 1,
                    ch_size_c: 1,
                    centerResolution: 140,
                    outerResolution: 48,
                },
                shaderMat: {
                    dTime: -1,
                    wirframe: false,
                    diffuse: "#2f6fa7",
                    roughness: 0.62,
                    metalness: 0.02,
                    amplitude: 0.46,
                    frequency: 0.28,
                    speed: { x: 0.0, y: 0.0 },
                    cameraDens: 1.4,
                    cameraDensDepth: 0.72,
                    cameraDensSize: 1,
                    cameraRad: 3.03,
                    uDistortionFrequency: 1.5,
                    uDistortionStrength: 0.65,
                    uDisplacementFrequency: 2.12,
                    uDisplacementStrength: 0.152,
                },
            }, true);
        }

        if (!options.Get("sky_box_config", null)) {
            options.Set("sky_box_config", {
                sky: {
                    enabled: true,
                    glow: 1.55,
                    count: 740,
                    countRange: { min: 420, max: 1100 },
                    saturation: 1.08,
                    speed: 1.0,
                    flowSpeed: 1.35,
                    length: 1.15,
                    width: 1.05,
                    angle: 90,
                    followHero: true,
                    directionStrength: 1.0,
                    followGlowDelta: 0.7,
                    followSpeedDelta: 0.95,
                    motionScale: 0.65,
                    motionThreshold: 0.02,
                    motionRange: 1.2,
                    motionSpeedFrom: 0.08,
                    motionSpeedTo: 2.2,
                    motionSpeedRange: { min: 0.08, max: 2.2 },
                    motionRiseTime: 1.05,
                    motionFallTime: 0.72,
                    motionTimeRange: { min: 0.72, max: 1.05 },
                    motionCurve: [0.42, 0.0, 0.58, 1.0],
                    motionCurvePreset: "ease_in_out",
                    directionFollowTime: 0.85,
                    directionCurve: [0.42, 0.0, 0.58, 1.0],
                    directionCurvePreset: "ease_in_out",
                    rgbSpread: 1.45,
                    rgbSpreadRange: { min: 0.0, max: 1.45 },
                    idleFlow: 0.0,
                    debugMode: 0,
                },
            });
        }

        if (!options.Get(PROBE_CONFIG_KEY, null)) {
            options.Set(PROBE_CONFIG_KEY, this._getDefaultProbeConfig());
        }

        if (!options.Get(PROBE_STATE_KEY, null)) {
            options.Set(PROBE_STATE_KEY, this._getDefaultProbeState());
        }

        if (!options.Get(VIEW_STATE_KEY, null)) {
            options.Set(VIEW_STATE_KEY, this._getDefaultViewState());
        }

        if (!options.Get("sky_box_lab_runtime", null)) {
            options.Set("sky_box_lab_runtime", {
                showMorphMesh: true,
                showProbe: true,
                showGrid: true,
            });
        }

        options.Set("sky_box_lab_defaults_version", LAB_DEFAULTS_VERSION);
    }

    private _getDefaultProbeConfig(): SkyBoxLabProbeConfig {
        return {
            auto: false,
            worldScroll: false,
            speed: 1.2,
            speedRange: { min: 0.18, max: 1.2 },
            accelTime: 1.2,
            decelTime: 0.75,
            turnTimeRange: { min: 0.18, max: 0.95 },
            speedCurve: [0.42, 0.0, 0.58, 1.0],
            speedCurvePreset: "ease_in_out",
            acceleration: 10.0,
            height: 0.55,
            verticalSpeed: 0.8,
            radius: 0.18,
            showVectors: true,
            vectorScale: 3.2,
            autoStrafe: 0.0,
            autoTurnSpeed: 0.0,
        };
    }

    private _readProbeConfig(): Partial<SkyBoxLabProbeConfig> {
        return options.Read(PROBE_CONFIG_KEY, this._getDefaultProbeConfig(), true);
    }

    private _getDefaultProbeState(): SkyBoxLabProbeState {
        return {
            position: {
                x: 0,
                z: 0,
            },
        };
    }

    private _readProbeState(): Partial<SkyBoxLabProbeState> {
        return options.Read(PROBE_STATE_KEY, this._getDefaultProbeState(), true);
    }

    private _getDefaultViewState(): LabViewState {
        return {
            cameraPosition: { x: 0.8, y: 2.2, z: 5.8 },
            controlsTarget: { x: 0, y: 0.35, z: 0 },
        };
    }

    private _readViewState(): LabViewState {
        return options.Read(VIEW_STATE_KEY, this._getDefaultViewState(), true);
    }

    private _applyViewState(state: Partial<LabViewState> = {}) {
        this._copyVectorLike(this._camera.position, state.cameraPosition, this._camera.position);
        this._copyVectorLike(this._controls.target, state.controlsTarget, this._controls.target);
        this._camera.lookAt(this._controls.target);
        this._controls.update();
    }

    private _copyVectorLike(target: THREE.Vector3, source: any, fallback: THREE.Vector3) {
        const x = Number(source?.x);
        const y = Number(source?.y);
        const z = Number(source?.z);
        target.set(
            Number.isFinite(x) ? x : fallback.x,
            Number.isFinite(y) ? y : fallback.y,
            Number.isFinite(z) ? z : fallback.z,
        );
    }

    private _saveProbeConfig = () => {
        this._probe.normalizeConfigInPlace();
        options.Set(PROBE_CONFIG_KEY, this._probe.config);
    };

    private _saveMorphMeshConfig = () => {
        this._morphMesh.applyMaterialConfig(true);
    };

    private _saveRuntimeConfig = () => {
        options.Set("sky_box_lab_runtime", this._runtimeConfig);
        this._syncRuntimeVisibility();
    };

    private _getLabStateKey() {
        const probeState = this._probe.getPersistentState();
        return [
            probeState.position.x.toFixed(4),
            probeState.position.z.toFixed(4),
            this._probe.config.height.toFixed(4),
            this._camera.position.x.toFixed(4),
            this._camera.position.y.toFixed(4),
            this._camera.position.z.toFixed(4),
            this._controls.target.x.toFixed(4),
            this._controls.target.y.toFixed(4),
            this._controls.target.z.toFixed(4),
            this._probe.config.auto ? 1 : 0,
        ].join("|");
    }

    private _saveLabStateNow = () => {
        options.Set(PROBE_CONFIG_KEY, this._probe.config);
        options.Set(PROBE_STATE_KEY, this._probe.getPersistentState());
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
        if (elapsed - this._lastStateSaveAt < 0.35) return;
        const stateKey = this._getLabStateKey();
        if (stateKey === this._lastSavedStateKey) return;
        this._saveLabStateNow();
    }

    private _initGui() {
        const lab = options.gui.addFolder({ title: "SkyBox Lab", expanded: true });
        lab.addInput(this._runtimeConfig, "showMorphMesh", { label: "morph" }).on("change", this._saveRuntimeConfig);
        lab.addInput(this._runtimeConfig, "showProbe", { label: "probe" }).on("change", this._saveRuntimeConfig);
        lab.addInput(this._runtimeConfig, "showGrid", { label: "grid" }).on("change", this._saveRuntimeConfig);
        addConfigDescriptionList({
            folder: lab,
            expanded: true,
            items: SKY_BOX_LAB_INFO,
        });
        addConfigResetButton({
            folder: lab,
            target: this._runtimeConfig as unknown as Record<string, any>,
            getDefaults: () => createLabRuntimeDefaults() as unknown as Record<string, any>,
            tooltip: "Reset SkyBox Lab",
            onReset: this._saveRuntimeConfig,
        });

        const probe = options.gui.addFolder({ title: "Probe", expanded: true });
        probe.addInput(this._probe.config, "auto").on("change", this._saveProbeConfig);
        probe.addInput(this._probe.config, "worldScroll", { label: "world scroll" }).on("change", this._saveProbeConfig);
        probe.addInput(this._probe.config, "speedRange", { label: "speed_range", min: 0, max: 8, step: 0.01 }).on("change", this._saveProbeConfig);
        probe.addInput(this._probe.config, "accelTime", { label: "accel_t", min: 0.01, max: 8, step: 0.01 }).on("change", this._saveProbeConfig);
        probe.addInput(this._probe.config, "decelTime", { label: "decel_t", min: 0.01, max: 8, step: 0.01 }).on("change", this._saveProbeConfig);
        probe.addInput(this._probe.config, "turnTimeRange", { label: "turn_t", min: 0.01, max: 8, step: 0.01 }).on("change", this._saveProbeConfig);
        addCustomBezierControl({
            folder: probe,
            model: this._probe.config,
            curveKey: "speedCurve",
            presetKey: "speedCurvePreset",
            labelPreset: "speed curve",
            labelCurve: "speed ramp",
            onChange: this._saveProbeConfig,
        });
        addLabeledSectionBlade({ folder: probe, title: "Spatial debug", accent: "#36d7ff" });
        probe.addInput(this._probe.config, "height", { min: 0, max: 8, step: 0.01 }).on("change", this._saveProbeConfig);
        probe.addInput(this._probe.config, "radius", { min: 0.01, max: 0.6, step: 0.005 }).on("change", this._saveProbeConfig);
        addConfigDebugToggle({
            folder: probe,
            model: this._probe.config as unknown as Record<string, any>,
            key: "showVectors",
            tooltip: "Probe vectors debug",
            legend: SKY_BOX_PROBE_DEBUG_LEGEND,
            onChange: this._saveProbeConfig,
        });
        probe.addInput(this._probe.config, "vectorScale", { label: "vector scale", min: 0.2, max: 6, step: 0.05 }).on("change", this._saveProbeConfig);
        probe.addInput(this._morphMesh.config.shaderMat, "wirframe", { label: "morph wire" }).on("change", this._saveMorphMeshConfig);
        probe.addInput(this._probe.config, "autoStrafe", { label: "auto strafe", min: 0, max: 1.4, step: 0.01 }).on("change", this._saveProbeConfig);
        probe.addInput(this._probe.config, "autoTurnSpeed", { label: "auto turn", min: 0, max: 3, step: 0.01 }).on("change", this._saveProbeConfig);
        addConfigDescriptionList({
            folder: probe,
            expanded: true,
            items: SKY_BOX_PROBE_INFO,
            model: this._probe.debug,
            monitors: SKY_BOX_PROBE_MONITORS,
        });
        addConfigResetButton({
            folder: probe,
            target: this._probe.config as unknown as Record<string, any>,
            getDefaults: () => createSkyBoxLabProbeDefaults() as unknown as Record<string, any>,
            tooltip: "Reset Probe",
            onReset: this._saveProbeConfig,
        });

        this._skyBox.initGUI();
        this._runtimeFooter.initGui({
            title: "Lab Runtime",
            expanded: true,
            copyPayloads: [
                { title: "copy SkyBox config", getValue: () => this._skyBox.config },
                { title: "copy Probe config", getValue: () => this._probe.config },
                { title: "copy Probe state", getValue: () => this._probe.getPersistentState() },
            ],
        });
    }

    private _syncRuntimeVisibility() {
        this._morphMesh.visible = this._runtimeConfig.showMorphMesh === true;
        this._probe.visible = this._runtimeConfig.showProbe === true;
        this._grid.visible = this._runtimeConfig.showGrid === true;
    }

    private _tick = () => {
        this._rafId = requestAnimationFrame(this._tick);

        const delta = Math.min(this._clock.getDelta(), 0.1);
        const elapsed = this._clock.elapsedTime;
        this._runtimeFooter.beginFrame(delta);

        this._controls.update();
        this._probe.update(delta, elapsed, this._camera, this._morphMesh);
        this._morphMesh.tmpCameraPos.copy(this._camera.position);
        this._morphMesh.draw(this._renderer, elapsed, null as any, this._camera);
        this._skyBox.update(delta, this._probe, this._camera, this._morphMesh);
        this._saveLabStateThrottled(elapsed);

        this._renderer.render(this._scene, this._camera);

        if (this._info) {
            this._info.textContent = this._probe.getDebugText();
        }
        this._runtimeFooter.endFrame();
    };

    private _onResize = () => {
        const width = Math.max(1, this._canvas.clientWidth || window.innerWidth || 1);
        const height = Math.max(1, this._canvas.clientHeight || window.innerHeight || 1);
        this._camera.aspect = width / height;
        this._camera.updateProjectionMatrix();
        this._renderer.setSize(width, height, false);
    };
}
