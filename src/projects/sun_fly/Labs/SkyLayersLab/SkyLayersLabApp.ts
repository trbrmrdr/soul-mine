import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass";

import { BaseApp } from "../../../../base/BaseApp";
import {
    addConfigDescriptionList,
    addConfigResetButton,
    linkTweakpaneFolders,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { CLOUD_FIELD_CONFIG_KEY, CloudField } from "../../Components/CloudField/CloudField";
import { createCloudFieldConfig, normalizeCloudFieldConfig } from "../../Components/CloudField/CloudFieldConfig";
import { CloudScreenPass } from "../../Components/CloudField/CloudScreenPass";
import { WorldField } from "../../Components/WorldField/WorldField";
import { SkyBox, type SkyBoxMotionSource } from "../../Components/SkyBox";
import { createSkyBoxConfigDefaults } from "../../Components/SkyBoxConfig";
import options from "../../options";
import {
    createSkyLayersLabDefaults,
    normalizeSkyLayersLabConfig,
    normalizeSkyLayersLabConfigInPlace,
    type SkyLayersLabConfig,
} from "./SkyLayersLabConfig";
import {
    SKY_LAYERS_FIELD_INFO,
    SKY_LAYERS_LAB_INFO,
    SKY_LAYERS_PROBE_INFO,
    SKY_LAYERS_RUNTIME_MONITORS,
    SKY_LAYERS_SCENE_INFO,
} from "./SkyLayersLabGuiMeta";
import SkyLayersLabOptions from "./SkyLayersLabOptions";
import {
    SKY_LAYERS_LAB_SEED_VERSION,
    SUN_FLYE_BIRD_CLOUD_FIELD_CONFIG,
    SUN_FLYE_BIRD_WORLD_CHUNK_CONFIG,
} from "./SkyLayersLabSeeds";

const CONFIG_KEY = "sky_layers_lab_config";
const WORLD_CHUNK_CONFIG_KEY = "-world_chunk_config";
const SKY_BOX_CONFIG_KEY = "sky_box_config";
const LAB_SEED_VERSION_KEY = "sky_layers_lab_seed_version";

type LabRuntimeState = {
    depthOk: boolean;
    cloudMs: number;
    screenWidth: number;
    screenHeight: number;
    activeChunks: number;
    probeX: number;
    probeY: number;
    probeZ: number;
};

export class SkyLayersLabApp extends BaseApp {
    private readonly _info: HTMLElement | null;
    private readonly _config: SkyLayersLabConfig;
    private readonly _worldField: WorldField;
    private readonly _cloudField: CloudField;
    private readonly _skyBox: SkyBox;
    private readonly _cloudPass = new CloudScreenPass();
    private readonly _renderPass: RenderPass;
    private readonly _fieldOrigin = new THREE.Vector3();
    private readonly _fieldOffset = new THREE.Vector2();
    private readonly _fieldSpeed = new THREE.Vector2();
    private readonly _fieldShift = new THREE.Vector3();
    private readonly _skyVelocity = new THREE.Vector3();
    private readonly _lastCameraTarget = new THREE.Vector3();
    private _hasCameraTarget = false;
    private _elapsed = 0;
    private readonly _skyMotionSource: SkyBoxMotionSource = {
        getSkyMotionVelocity: (out = new THREE.Vector3()) => out.copy(this._skyVelocity),
        getSkyMotionLimits: (out = { cruiseSpeed: 0, boostSpeed: 0 }) => {
            const cameraConfig = this.getDevelopmentCameraConfig();
            const cruiseSpeed = Math.max(0, Number(cameraConfig.speed) || 0);
            out.cruiseSpeed = cruiseSpeed;
            out.boostSpeed = cruiseSpeed * Math.max(1, Number(cameraConfig.boost) || 1);
            return out;
        },
    };
    private readonly _runtime: LabRuntimeState = {
        depthOk: false,
        cloudMs: 0,
        screenWidth: 0,
        screenHeight: 0,
        activeChunks: 0,
        probeX: 0,
        probeY: 0,
        probeZ: 0,
    };

    constructor(canvas: HTMLCanvasElement, info: HTMLElement | null = null) {
        super({
            canvas,
            div_click: canvas.parentElement ?? canvas,
            options: SkyLayersLabOptions.init(),
            processLoader: () => undefined,
            antialias: true,
            alpha: false,
        });

        this._info = info;
        this._seedSharedObjectDefaults();
        this._config = normalizeSkyLayersLabConfig(
            options.Read(CONFIG_KEY, createSkyLayersLabDefaults(), true),
        );
        options.Set(CONFIG_KEY, this._config);

        this.webGLRenderer.outputColorSpace = THREE.SRGBColorSpace;
        const composerTarget = this._createComposerTarget();
        this.composer = new EffectComposer(this.webGLRenderer, composerTarget);
        this._renderPass = new RenderPass(this.scene, this.camera);
        this.composer.addPass(this._renderPass);
        this._cloudPass.renderToScreen = true;
        this.composer.addPass(this._cloudPass);
        this.applyRenderPixelRatio();

        this._worldField = new WorldField({
            amplitude: this._config.field.amplitude,
            frequency: this._config.field.frequency,
            speed: this._fieldSpeed.set(this._config.field.speedX, this._config.field.speedZ),
            time: 0,
            fieldOffset: this._fieldOffset,
            origin: this._fieldOrigin,
        });
        this._cloudField = new CloudField(this._worldField);
        this._skyBox = new SkyBox({ defaultType: "star_volume" });
        this.mainGroup.add(this._cloudField, this._skyBox);
        this._applySceneConfig();
    }

    start() {
        this.startDraw();
    }

    override dispose() {
        this._skyBox.dispose();
        this._cloudField.dispose();
        this._worldField.dispose();
        this._cloudPass.dispose();
        SkyBox.guiFolder = null;
        CloudField.guiFolder = null;
        super.dispose();
    }

    override initGUI() {
        const lab = options.gui.addFolder({ title: "Cloud Field Sky Lab", expanded: true });
        addConfigResetButton({
            folder: lab,
            target: this._config as unknown as Record<string, any>,
            getDefaults: () => createSkyLayersLabDefaults() as unknown as Record<string, any>,
            onReset: this._saveConfig,
            tooltip: "Reset Cloud Field Sky Lab",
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

        const sceneFolder = lab.addFolder({ title: "Scene", expanded: true });
        sceneFolder.addInput(this._config.scene, "background", { label: "background" }).on("change", this._saveConfig);
        sceneFolder.addInput(this._config.scene, "exposure", { label: "exposure", min: 0.1, max: 3, step: 0.01 }).on("change", this._saveConfig);
        addConfigDescriptionList({ folder: sceneFolder, expanded: false, items: SKY_LAYERS_SCENE_INFO });
        addConfigResetButton({
            folder: sceneFolder,
            target: this._config.scene as unknown as Record<string, any>,
            getDefaults: () => createSkyLayersLabDefaults().scene as unknown as Record<string, any>,
            onReset: this._saveConfig,
            tooltip: "Reset Scene",
        });

        const fieldFolder = lab.addFolder({ title: "World field drive", expanded: true });
        fieldFolder.addInput(this._config.field, "animate", { label: "animate" }).on("change", this._saveConfig);
        fieldFolder.addInput(this._config.field, "speedX", { label: "speed_x", min: -12, max: 12, step: 0.01 }).on("change", this._saveConfig);
        fieldFolder.addInput(this._config.field, "speedZ", { label: "speed_z", min: -12, max: 12, step: 0.01 }).on("change", this._saveConfig);
        fieldFolder.addInput(this._config.field, "amplitude", { label: "amplitude", min: 0, max: 80, step: 0.01 }).on("change", this._saveConfig);
        fieldFolder.addInput(this._config.field, "frequency", { label: "frequency", min: 0.001, max: 0.2, step: 0.001 }).on("change", this._saveConfig);
        addConfigDescriptionList({ folder: fieldFolder, expanded: false, items: SKY_LAYERS_FIELD_INFO });
        addConfigResetButton({
            folder: fieldFolder,
            target: this._config.field as unknown as Record<string, any>,
            getDefaults: () => createSkyLayersLabDefaults().field as unknown as Record<string, any>,
            onReset: this._saveConfig,
            tooltip: "Reset World field drive",
        });

        const probeFolder = lab.addFolder({ title: "Probe integration", expanded: true });
        probeFolder.addInput(this._config.probe, "anchorMode", {
            label: "anchor",
            options: {
                fixed_world: "fixed_world",
                follow_probe: "follow_probe",
            },
        }).on("change", this._saveConfig);
        probeFolder.addButton({ title: "reset probe view" }).on("click", this._resetProbeView);
        addConfigDescriptionList({ folder: probeFolder, expanded: false, items: SKY_LAYERS_PROBE_INFO });
        addConfigResetButton({
            folder: probeFolder,
            target: this._config.probe as unknown as Record<string, any>,
            getDefaults: () => createSkyLayersLabDefaults().probe as unknown as Record<string, any>,
            onReset: this._saveConfig,
            tooltip: "Reset Probe integration",
        });

        const debugFolder = lab.addFolder({ title: "Lab debug", expanded: false });
        debugFolder.addInput(this._config.debug, "freezeCloudTime", { label: "freeze_time" }).on("change", this._saveConfig);
        debugFolder.addInput(this._config.debug, "showStats", { label: "stats" }).on("change", this._saveConfig);
        addConfigResetButton({
            folder: debugFolder,
            target: this._config.debug as unknown as Record<string, any>,
            getDefaults: () => createSkyLayersLabDefaults().debug as unknown as Record<string, any>,
            onReset: this._saveConfig,
            tooltip: "Reset Lab debug",
        });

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

    protected override getProjectRuntimeToolsExtensions() {
        return {
            copyPayloads: [
                { title: "copy CloudField config", getValue: () => options.Get(CLOUD_FIELD_CONFIG_KEY, null) },
                { title: "copy SkyBox config", getValue: () => options.Get(SKY_BOX_CONFIG_KEY, null) },
                { title: "copy WorldChunk config", getValue: () => options.Get(WORLD_CHUNK_CONFIG_KEY, null) },
            ],
            monitors: SKY_LAYERS_RUNTIME_MONITORS.map((monitor) => ({
                ...monitor,
                model: this._runtime,
            })),
        };
    }

    protected override getDevelopmentCameraAnchor(out: THREE.Vector3) {
        const cloudConfig = this._cloudField.config;
        out.set(
            this._worldField.origin.x,
            this._worldField.origin.y + cloudConfig.altitude,
            this._worldField.origin.z,
        );
        return true;
    }

    protected override getDevelopmentCameraUp(out: THREE.Vector3) {
        out.set(0, 1, 0);
        return true;
    }

    protected override getDevelopmentCameraResetDistance() {
        return 48;
    }

    protected override beforeMainSceneRender(camera: THREE.Camera) {
        const delta = Math.min(0.1, Math.max(0, Number(this.delta) || 0));
        this._elapsed += delta;
        this._renderPass.camera = camera;
        this._syncDevelopmentCameraVelocity(delta);
        this._syncWorldField(this._elapsed, camera);
        this._worldField.advanceBackgroundGeneration(this.webGLRenderer);
        this._cloudField.setExternalStarsActive(this._skyBox.ownsStarField);
        this._cloudField.update(delta, camera.position);
        this._skyBox.setNightFactor(this._cloudField.getSkyNightFactor());
        this._skyBox.update(delta, this._skyMotionSource, camera);
        this._syncCloudPass(this._elapsed, camera);
        this._syncRuntime(camera);
        this._syncInfo(camera);
    }

    private _createComposerTarget() {
        const target = new THREE.WebGLRenderTarget(1, 1, {
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
            format: THREE.RGBAFormat,
            depthBuffer: true,
            stencilBuffer: false,
        });
        target.texture.name = "sky-layers-lab-color";
        target.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedShortType);
        target.depthTexture.name = "sky-layers-lab-depth";
        return target;
    }

    private _saveConfig = () => {
        normalizeSkyLayersLabConfigInPlace(this._config);
        options.Set(CONFIG_KEY, this._config);
        this._applySceneConfig();
    };

    private _applySceneConfig() {
        options.base.backColor = this._config.scene.background;
        options.Set("base", options.base);
        this.scene.background = new THREE.Color(this._config.scene.background);
        this.webGLRenderer.setClearColor(this._config.scene.background, 1);
        this.webGLRenderer.toneMappingExposure = this._config.scene.exposure;
    }

    private _resetProbeView = () => {
        const cloudConfig = this._cloudField.config;
        const centerY = this._worldField.origin.y + cloudConfig.altitude;
        const bottomY = centerY - cloudConfig.height * 0.5;
        const cameraY = Math.min(bottomY - 2, centerY - Math.max(4, cloudConfig.height * 0.65));
        const camera = this.camera;
        camera.position.set(this._worldField.origin.x, cameraY, this._worldField.origin.z - 28);
        this.keyboard.setCamera(camera);
        const controls = this.keyboard.controls;
        if (controls) {
            controls.target.set(this._worldField.origin.x, centerY, this._worldField.origin.z + 18);
            camera.lookAt(controls.target);
            controls.update();
            controls.rememberOrbitState(camera);
            this._lastCameraTarget.copy(controls.target);
            this._hasCameraTarget = true;
        } else {
            camera.lookAt(this._worldField.origin.x, centerY, this._worldField.origin.z + 18);
            this._hasCameraTarget = false;
        }
        camera.updateMatrixWorld(true);
    };

    private _syncDevelopmentCameraVelocity(delta: number) {
        this._skyVelocity.set(0, 0, 0);
        const target = this.keyboard.controls?.target;
        if (!target) {
            this._hasCameraTarget = false;
            return;
        }

        if (this._hasCameraTarget && this.isDevelopmentCameraActive() && delta > 0.0001) {
            this._skyVelocity.copy(target).sub(this._lastCameraTarget).multiplyScalar(1 / delta);
        }
        this._lastCameraTarget.copy(target);
        this._hasCameraTarget = true;
    }

    private _syncWorldField(elapsed: number, camera: THREE.Camera) {
        if (this._config.probe.anchorMode === "follow_probe") {
            this._fieldOrigin.set(camera.position.x, 0, camera.position.z);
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

    private _syncCloudPass(elapsed: number, camera: THREE.Camera) {
        const cloudTime = this._config.debug.freezeCloudTime ? 0 : elapsed;
        this._cloudPass.setSkyBoxEmissionComposition(this._skyBox.usesEmissionBackgroundComposition);
        this._cloudPass.syncCamera(camera);
        this._cloudPass.syncFromField(
            this._cloudField.config,
            this._worldField,
            cloudTime,
            this._config.scene.background,
            this._worldField.getFieldShiftWorld(1, this._fieldShift),
        );
    }

    private _syncRuntime(camera: THREE.Camera) {
        this._runtime.depthOk = this._cloudPass.depthOk;
        this._runtime.cloudMs = this._cloudPass.cloudMs;
        this._runtime.screenWidth = this._cloudPass.renderWidth;
        this._runtime.screenHeight = this._cloudPass.renderHeight;
        this._runtime.activeChunks = this._worldField.chunkDebug.activeChunkCount;
        this._runtime.probeX = camera.position.x;
        this._runtime.probeY = camera.position.y;
        this._runtime.probeZ = camera.position.z;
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

    private _syncInfo(camera: THREE.Camera) {
        if (!this._info) return;
        this._info.style.display = this._config.debug.showStats ? "block" : "none";
        if (!this._config.debug.showStats) return;
        this._info.textContent = [
            `CloudField ${this._cloudPass.enabled ? "screen" : "off"}`,
            `mode ${this._cloudPass.activeMode}`,
            `depth ${this._cloudPass.depthOk ? "ok" : "miss"}`,
            `rt ${this._cloudPass.renderWidth}x${this._cloudPass.renderHeight}`,
            `cloud ${this._cloudPass.cloudMs.toFixed(2)}ms`,
            `chunks ${this._worldField.chunkDebug.activeChunkCount}`,
            `probe ${camera.position.x.toFixed(1)},${camera.position.y.toFixed(1)},${camera.position.z.toFixed(1)}`,
        ].join(" | ");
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
        const defaults = createSkyLayersLabDefaults();
        options.Set(WORLD_CHUNK_CONFIG_KEY, { ...SUN_FLYE_BIRD_WORLD_CHUNK_CONFIG });
        options.Set(CLOUD_FIELD_CONFIG_KEY, this._createSeedCloudConfig());
        options.Set(SKY_BOX_CONFIG_KEY, createSkyBoxConfigDefaults("star_volume"));
        options.Set(CONFIG_KEY, normalizeSkyLayersLabConfig({
            ...defaults,
            scene: {
                ...defaults.scene,
                background: "#081525",
            },
            field: {
                ...defaults.field,
                animate: true,
                speedX: 0.32,
                speedZ: 0.09,
                amplitude: 0,
                frequency: 0.018,
            },
        }));
        options.Set(LAB_SEED_VERSION_KEY, SKY_LAYERS_LAB_SEED_VERSION);
    }
}
