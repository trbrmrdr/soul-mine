import * as THREE from "three";

import { BaseApp } from "../../../../base/BaseApp";
import options from "../../options";
import { MorphMesh } from "../../Components/MorphMesh/MorphMesh";
import { WorldField } from "../../Components/WorldField/WorldField";
import { SkyBox } from "../../Components/SkyBox";
import { createSkyBoxConfigDefaults } from "../../Components/SkyBoxConfig";
import {
    addConfigDebugToggle,
    addConfigDescriptionList,
    addConfigResetButton,
    addCustomBezierControl,
    addLabeledSectionBlade,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import {
    SkyBoxLabProbe,
    SkyBoxLabProbeConfig,
    SkyBoxLabProbeInput,
    SkyBoxLabProbeState,
    createSkyBoxLabProbeDefaults,
} from "./SkyBoxLabProbe";
import {
    SKY_BOX_LAB_INFO,
    SKY_BOX_PROBE_DEBUG_LEGEND,
    SKY_BOX_PROBE_INFO,
    SKY_BOX_PROBE_MONITORS,
} from "./SkyBoxLabGuiMeta";
import SkyBoxLabOptions from "./SkyBoxLabOptions";

const LAB_DEFAULTS_VERSION = "base-development-camera-0.7";
const PROBE_CONFIG_KEY = "sky_box_lab_probe_config";
const PROBE_STATE_KEY = "sky_box_lab_probe_state";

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

export class SkyBoxLabApp extends BaseApp {
    private readonly _info: HTMLElement | null;
    private readonly _renderer: THREE.WebGLRenderer;
    private readonly _scene: THREE.Scene;
    private readonly _camera: THREE.PerspectiveCamera;
    private readonly _worldField: WorldField;
    private readonly _morphMesh: MorphMesh;
    private readonly _skyBox: SkyBox;
    private readonly _probe: SkyBoxLabProbe;
    private readonly _grid = new THREE.GridHelper(120, 24, 0x27485f, 0x172536);
    private readonly _runtimeConfig: LabRuntimeConfig;
    private readonly _probeInput: SkyBoxLabProbeInput = {
        moveX: 0,
        moveZ: 0,
        heightAxis: 0,
        toggleAuto: false,
    };

    private _probeInputEnabled = true;
    private _lastSpacePressId = 0;
    private _frameElapsed = 0;
    private _lastStateSaveAt = -1;
    private _lastSavedStateKey = "";

    constructor(canvas: HTMLCanvasElement, info: HTMLElement | null = null) {
        super({
            canvas,
            div_click: canvas.parentElement ?? canvas,
            options: SkyBoxLabOptions.init(),
            processLoader: () => undefined,
            antialias: true,
            alpha: false,
        });

        this._info = info;
        this._renderer = this.webGLRenderer;
        this._scene = this.scene;
        this._camera = this.camera as THREE.PerspectiveCamera;
        this._seedLabDefaults();

        this._renderer.outputColorSpace = THREE.SRGBColorSpace;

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

        this._skyBox = new SkyBox({ defaultType: "star_volume" });
        this._scene.add(this._skyBox);

        this._probe = new SkyBoxLabProbe(this._readProbeConfig(), this._readProbeState());
        this._scene.add(this._probe);

        this._grid.position.y = -0.395;
        this._runtimeConfig = options.Read("sky_box_lab_runtime", createLabRuntimeDefaults(), true);
        this._scene.add(this._grid);
        this._syncRuntimeVisibility();

        this._probeInputEnabled = this.getDevelopmentCameraConfig().captureInput !== true;
        this._lastSpacePressId = this.keyboard.getKeySnapshot("Space").pressId;
    }

    start() {
        this.startDraw();
    }

    override dispose() {
        this._saveLabStateNow();
        this._probe.dispose();
        this._skyBox.dispose();
        this._morphMesh.dispose();
        this._worldField.dispose?.();
        super.dispose();
    }

    override initGUI() {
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
    }

    protected override getProjectRuntimeToolsExtensions() {
        return {
            copyPayloads: [
                { title: "copy SkyBox config", getValue: () => this._skyBox.config },
                { title: "copy Probe config", getValue: () => this._probe.config },
                { title: "copy Probe state", getValue: () => this._probe.getPersistentState() },
            ],
        };
    }

    protected override getDevelopmentCameraAnchor(out: THREE.Vector3) {
        out.copy(this._probe.position);
        return true;
    }

    protected override getDevelopmentCameraUp(out: THREE.Vector3) {
        out.set(0, 1, 0);
        return true;
    }

    protected override getDevelopmentCameraResetDistance() {
        return 5.8;
    }

    protected override onDevelopmentCameraInputCaptureChange(captured: boolean) {
        this._probeInputEnabled = !captured;
    }

    override draw(elapsed = 0.0, skipAnimation = false) {
        const delta = Math.min(0.1, Math.max(0, Number(this.delta) || 0));
        this._frameElapsed = elapsed;
        this._probe.update(
            delta,
            elapsed,
            this._camera,
            this._morphMesh,
            this._readProbeInput(),
        );
        super.draw(elapsed, skipAnimation);
    }

    protected override beforeMainSceneRender(camera: THREE.Camera) {
        const delta = Math.min(0.1, Math.max(0, Number(this.delta) || 0));
        this._morphMesh.tmpCameraPos.copy(camera.position);
        this._worldField.advanceBackgroundGeneration(this._renderer);
        this._morphMesh.draw(this._renderer, this._frameElapsed, null as any, this._camera);
        this._skyBox.update(delta, this._probe, this._camera, this._morphMesh);
        this._saveLabStateThrottled(this._frameElapsed);

        if (this._info) {
            this._info.textContent = this._probe.getDebugText();
        }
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
            options.Set("sky_box_config", createSkyBoxConfigDefaults("star_volume"));
        }

        if (!options.Get(PROBE_CONFIG_KEY, null)) {
            options.Set(PROBE_CONFIG_KEY, this._getDefaultProbeConfig());
        }

        if (!options.Get(PROBE_STATE_KEY, null)) {
            options.Set(PROBE_STATE_KEY, this._getDefaultProbeState());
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
        return createSkyBoxLabProbeDefaults();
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

    private _readProbeInput(): SkyBoxLabProbeInput | null {
        const space = this.keyboard.getKeySnapshot("Space");
        const toggleAuto = this._probeInputEnabled && space.pressId > this._lastSpacePressId;
        this._lastSpacePressId = space.pressId;

        if (!this._probeInputEnabled) return null;

        const held = (...codes: string[]) => codes.some((code) => this.keyboard.getKeySnapshot(code).held);
        this._probeInput.moveX = Number(held("KeyD", "ArrowRight")) - Number(held("KeyA", "ArrowLeft"));
        this._probeInput.moveZ = Number(held("KeyW", "ArrowUp")) - Number(held("KeyS", "ArrowDown"));
        this._probeInput.heightAxis = Number(held("KeyE")) - Number(held("KeyQ"));
        this._probeInput.toggleAuto = toggleAuto;
        return this._probeInput;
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
            this._probe.config.auto ? 1 : 0,
        ].join("|");
    }

    private _saveLabStateNow = () => {
        options.Set(PROBE_CONFIG_KEY, this._probe.config);
        options.Set(PROBE_STATE_KEY, this._probe.getPersistentState());
        options.tweakpaneStateManager?.flush?.();
        this._lastSavedStateKey = this._getLabStateKey();
        this._lastStateSaveAt = this._frameElapsed;
    };

    private _saveLabStateThrottled(elapsed: number) {
        if (elapsed - this._lastStateSaveAt < 0.35) return;
        const stateKey = this._getLabStateKey();
        if (stateKey === this._lastSavedStateKey) return;
        this._saveLabStateNow();
    }

    private _syncRuntimeVisibility() {
        this._morphMesh.visible = this._runtimeConfig.showMorphMesh === true;
        this._probe.visible = this._runtimeConfig.showProbe === true;
        this._grid.visible = this._runtimeConfig.showGrid === true;
    }
}
