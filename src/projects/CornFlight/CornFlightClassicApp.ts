import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass";
import { BaseApp } from "../../base/BaseApp";
import { PostEffectsController } from "../../base/Effects/PostEffectsController";
import { addConfigDescriptionList, addConfigResetButton } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import BaseOptions from "../../base/BaseOptions";
import CornFlightOptions, { CornFlightLabOptions } from "./CornFlightOptions";
import {
    applyCornFlightPalettePreset,
    createCornFlightDefaults,
    normalizeCornFlightConfig,
    type CornFlightConfig,
    type CornFlightPalettePreset,
} from "./CornFlightConfig";
import {
    AIRPLANE_INFO,
    CLASSIC_GAMEPLAY_INFO,
    CLASSIC_PROJECT_INFO,
    DEBUG_INFO,
    FLIGHT_MONITORS,
    GAMEPLAY_MONITORS,
    LIGHT_INFO,
    PALETTE_INFO,
    SCENE_INFO,
    SEA_INFO,
    SKY_INFO,
} from "./CornFlightGuiMeta";
import { CornFlightAirplane, type CornFlightFlightRuntime } from "./Objects/Airplane";
import { CornFlightSea } from "./Objects/Sea";
import { CornFlightSky } from "./Objects/Sky";
import { CornFlightGame } from "./Gameplay/CornFlightGame";
import { CornFlightHud } from "./CornFlightHud";
import {
    loadCornFlightProjectConfig,
    type CornFlightProjectConfig,
    type CornFlightVariantChangeHandler,
} from "./CornFlightVariant";
import { addCornFlightVariantControl } from "./CornFlightVariantGui";

const CLASSIC_CONFIG_KEY = "corn_flight_classic_config_v1";

export type CornFlightClassicAppParams = {
    mode?: "main" | "lab";
    options?: typeof BaseOptions;
    onVariantChange?: CornFlightVariantChangeHandler;
};

const initOptions = (mode: "main" | "lab"): typeof BaseOptions => (
    mode === "lab" ? CornFlightLabOptions.init() : CornFlightOptions.init()
) as unknown as typeof BaseOptions;

export default class CornFlightClassicApp extends BaseApp {
    readonly config: CornFlightConfig;
    readonly projectConfig: CornFlightProjectConfig;
    readonly airplane: CornFlightAirplane;
    readonly sea: CornFlightSea;
    readonly sky: CornFlightSky;
    readonly game: CornFlightGame;

    private readonly _mode: "main" | "lab";
    private readonly _root: HTMLElement;
    private readonly _onVariantChange: CornFlightVariantChangeHandler | null;
    private readonly _hud: CornFlightHud;
    private readonly _hemisphere = new THREE.HemisphereLight();
    private readonly _ambient = new THREE.AmbientLight();
    private readonly _sun = new THREE.DirectionalLight();
    private readonly _flightRuntime: CornFlightFlightRuntime = {
        inputX: 0,
        inputY: 0,
        targetY: 0,
        responseError: 0,
    };
    private readonly _planeWorldPosition = new THREE.Vector3();
    private _inputX = 0;
    private _inputY = 0;
    private _paneWrapper: HTMLElement | null = null;
    private _developmentInputCaptured = false;
    private readonly _effectsRenderPass: RenderPass;
    private readonly _postEffects: PostEffectsController;

    private readonly _onPointerMove = (event: PointerEvent) => {
        if (this._developmentInputCaptured) return;
        const rect = this._root.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        this._inputX = THREE.MathUtils.clamp(((event.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
        this._inputY = THREE.MathUtils.clamp(1 - ((event.clientY - rect.top) / rect.height) * 2, -1, 1);
    };

    override get FOV() { return 50; }

    constructor(
        divRoot: HTMLElement,
        canvas: HTMLCanvasElement,
        loaderCb: Function | null = null,
        params: CornFlightClassicAppParams = {},
    ) {
        super({
            canvas,
            div_click: divRoot,
            options: params.options ?? initOptions(params.mode ?? "main"),
            processLoader: loaderCb ?? (() => undefined),
            antialias: true,
            alpha: true,
        });
        this._mode = params.mode ?? "main";
        this._onVariantChange = params.onVariantChange ?? null;
        this._root = divRoot;
        this.keyboard.controlEnabled = false;
        this._root.classList.add("corn-flight-root", "corn-flight-variant-classic", `corn-flight-mode-${this._mode}`);
        const paneWrapper = this.options.gui?.element?.parentElement;
        this._paneWrapper = paneWrapper instanceof HTMLElement ? paneWrapper : null;
        this._paneWrapper?.classList.add("corn-flight-pane");
        (this.canvas as HTMLElement).style.touchAction = "none";

        this.projectConfig = loadCornFlightProjectConfig(this.options);

        const storedConfig = this.options.Get(CLASSIC_CONFIG_KEY, createCornFlightDefaults()) as any;
        const legacyDebug = storedConfig?.debug ?? {};
        this.config = normalizeCornFlightConfig(storedConfig);
        if (legacyDebug.showAxes === true) {
            this.options.base.debugDraw.show_axes = true;
            this.options.saveBase();
        }
        ["freeCamera", "freeCameraSpeed", "freeCameraBoost", "freeCameraVerticalSpeed", "showAxes"]
            .forEach((key) => delete (this.config.debug as any)[key]);
        this.options.Set(CLASSIC_CONFIG_KEY, this.config);

        this.webGLRenderer.setClearColor(0x000000, 0);
        this.webGLRenderer.outputColorSpace = THREE.SRGBColorSpace;
        this.webGLRenderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.webGLRenderer.shadowMap.enabled = true;
        this.webGLRenderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.scene.background = null;
        this.scene.fog = new THREE.Fog(this.config.palette.fog, this.config.scene.fogNear, this.config.scene.fogFar);

        this.perspectCamera.position.set(0, 100, 200);
        this.perspectCamera.lookAt(0, 100, 0);
        this.perspectCamera.near = 0.1;
        this.perspectCamera.far = 10000;
        this.perspectCamera.updateProjectionMatrix();

        this.composer = new EffectComposer(this.webGLRenderer);
        this._effectsRenderPass = new RenderPass(this.scene, this.targetCamera);
        this.composer.addPass(this._effectsRenderPass);
        const outputPass = this.ensureOutputPass();
        this._postEffects = new PostEffectsController(this.scene, () => this.targetCamera, this.options);
        if (outputPass) this._postEffects.attach(this.composer, this._effectsRenderPass, outputPass);

        this._sun.castShadow = true;
        this._sun.shadow.camera.left = -400;
        this._sun.shadow.camera.right = 400;
        this._sun.shadow.camera.top = 400;
        this._sun.shadow.camera.bottom = -400;
        this._sun.shadow.camera.near = 1;
        this._sun.shadow.camera.far = 1200;
        this._sun.shadow.mapSize.set(2048, 2048);
        this.scene.add(this._hemisphere, this._ambient, this._sun);

        this.airplane = new CornFlightAirplane(this.config);
        this.airplane.setOrbitRadius(0);
        this.sea = new CornFlightSea(this.config);
        this.sky = new CornFlightSky(this.config);
        this.game = new CornFlightGame(this.config, "classic");
        this.mainGroup.add(this.sea, this.sky, this.game, this.airplane);

        this._hud = new CornFlightHud(
            this._root,
            () => this.game.start(),
            () => {
                this.airplane.resetPose();
                this.game.reset("playing");
            },
            () => undefined,
            () => undefined,
            "classic",
        );
        this._root.addEventListener("pointermove", this._onPointerMove, { passive: true });
        this.applyConfig(false);
        this.startDraw();
        loaderCb?.(true, 1, canvas);
    }

    override initGUI() {
        const gui = this.options.gui;
        const save = () => this.applyConfig(true);
        const resetGroup = (
            folder: Parameters<typeof addConfigResetButton>[0]["folder"],
            target: Record<string, any>,
            getDefaults: () => Record<string, any>,
        ) => addConfigResetButton({
            folder,
            target,
            getDefaults,
            onReset: () => {
                save();
                gui.refresh();
            },
        });

        const project = gui as any;
        addConfigDescriptionList({ folder: project, items: CLASSIC_PROJECT_INFO });

        addCornFlightVariantControl({
            folder: project,
            storage: this.options,
            config: this.projectConfig,
            activeVariant: "classic",
            onVariantChange: this._onVariantChange,
        });

        const palette = project.addFolder({ title: "Palette", expanded: true });
        addConfigDescriptionList({ folder: palette, items: PALETTE_INFO });
        resetGroup(palette, this.config.palette, () => createCornFlightDefaults().palette);
        palette.addInput(this.config, "palettePreset", {
            label: "preset",
            options: { Default: "default", Neon: "neon", Night: "night", Vintage: "vintage", Custom: "custom" },
        }).on("change", (event) => {
            const preset = event.value as CornFlightPalettePreset;
            if (preset !== "custom") applyCornFlightPalettePreset(this.config, preset);
            save();
            gui.refresh();
        });
        Object.keys(this.config.palette).forEach((key) => {
            palette.addInput(this.config.palette, key as any, { label: key }).on("change", () => {
                this.config.palettePreset = "custom";
                save();
            });
        });

        const scene = project.addFolder({ title: "Scene", expanded: false });
        addConfigDescriptionList({ folder: scene, items: SCENE_INFO });
        resetGroup(scene, this.config.scene, () => createCornFlightDefaults().scene);
        scene.addInput(this.config.scene, "fogNear", { label: "fog near", min: 0, max: 2000, step: 1 }).on("change", save);
        scene.addInput(this.config.scene, "fogFar", { label: "fog far", min: 1, max: 5000, step: 1 }).on("change", save);
        scene.addInput(this.config.scene, "exposure", { min: 0.1, max: 4, step: 0.01 }).on("change", save);

        const lights = project.addFolder({ title: "Lighting", expanded: false });
        addConfigDescriptionList({ folder: lights, items: LIGHT_INFO });
        resetGroup(lights, this.config.lights, () => createCornFlightDefaults().lights);
        lights.addInput(this.config.lights, "hemisphereIntensity", { label: "hemisphere", min: 0, max: 5, step: 0.01 }).on("change", save);
        lights.addInput(this.config.lights, "ambientIntensity", { label: "ambient", min: 0, max: 5, step: 0.01 }).on("change", save);
        lights.addInput(this.config.lights, "sunIntensity", { label: "sun", min: 0, max: 8, step: 0.01 }).on("change", save);
        lights.addInput(this.config.lights, "shadows").on("change", save);

        const airplane = project.addFolder({ title: "Airplane", expanded: true });
        addConfigDescriptionList({ folder: airplane, items: AIRPLANE_INFO, model: this._flightRuntime, monitors: FLIGHT_MONITORS });
        resetGroup(airplane, this.config.airplane, () => createCornFlightDefaults().airplane);
        airplane.addInput(this.config.airplane, "scale", { min: 0.03, max: 1, step: 0.01 }).on("change", save);
        airplane.addInput(this.config.airplane, "defaultHeight", { label: "height", min: -100, max: 500, step: 1 }).on("change", save);
        airplane.addInput(this.config.airplane, "rangeX", { label: "range x", min: 1, max: 400, step: 1 }).on("change", save);
        airplane.addInput(this.config.airplane, "rangeY", { label: "range y", min: 1, max: 400, step: 1 }).on("change", save);
        airplane.addInput(this.config.airplane, "response", { min: 0.1, max: 30, step: 0.1 }).on("change", save);

        const sea = project.addFolder({ title: "Sea · Classic", expanded: true });
        addConfigDescriptionList({ folder: sea, items: SEA_INFO });
        resetGroup(sea, this.config.sea, () => createCornFlightDefaults().sea);
        sea.addInput(this.config.sea, "radius", { min: 100, max: 2000, step: 1 }).on("change", save);
        sea.addInput(this.config.sea, "length", { min: 100, max: 2000, step: 1 }).on("change", save);
        sea.addInput(this.config.sea, "opacity", { min: 0, max: 1, step: 0.01 }).on("change", save);
        sea.addInput(this.config.sea, "rotationSpeed", { label: "rotation", min: -3, max: 3, step: 0.01 }).on("change", save);
        sea.addInput(this.config.sea, "wavesMinAmplitude", { label: "wave min", min: 0, max: 100, step: 0.5 }).on("change", save);
        sea.addInput(this.config.sea, "wavesMaxAmplitude", { label: "wave max", min: 0, max: 150, step: 0.5 }).on("change", save);

        const sky = project.addFolder({ title: "Sky · Classic", expanded: true });
        addConfigDescriptionList({ folder: sky, items: SKY_INFO });
        resetGroup(sky, this.config.sky, () => createCornFlightDefaults().sky);
        sky.addInput(this.config.sky, "cloudCount", { label: "clouds", min: 1, max: 60, step: 1 }).on("change", save);
        sky.addInput(this.config.sky, "minHeight", { label: "height", min: 100, max: 2000, step: 1 }).on("change", save);
        sky.addInput(this.config.sky, "heightSpread", { label: "spread", min: 0, max: 1000, step: 1 }).on("change", save);
        sky.addInput(this.config.sky, "rotationSpeed", { label: "rotation", min: -3, max: 3, step: 0.01 }).on("change", save);

        const gameplay = project.addFolder({ title: "Gameplay · Classic", expanded: false });
        addConfigDescriptionList({ folder: gameplay, items: CLASSIC_GAMEPLAY_INFO, model: this.game.runtime, monitors: GAMEPLAY_MONITORS });
        resetGroup(gameplay, this.config.gameplay, () => createCornFlightDefaults().gameplay);
        gameplay.addInput(this.config.gameplay, "baseSpeed", { label: "base speed", min: 0.01, max: 3, step: 0.01 }).on("change", save);
        gameplay.addInput(this.config.gameplay, "energyDrain", { label: "energy drain", min: 0, max: 10, step: 0.01 }).on("change", save);
        gameplay.addInput(this.config.gameplay, "coinSpawnDistance", { label: "ring spawn", min: 10, max: 500, step: 1 }).on("change", save);
        gameplay.addInput(this.config.gameplay, "obstacleSpawnDistance", { label: "obstacle spawn", min: 10, max: 500, step: 1 }).on("change", save);

        const debug = project.addFolder({ title: "Debug", expanded: false });
        addConfigDescriptionList({ folder: debug, items: DEBUG_INFO });
        resetGroup(debug, this.config.debug, () => createCornFlightDefaults().debug);
        debug.addInput(this.config.debug, "paused").on("change", save);
        debug.addInput(this.config.debug, "wireframe").on("change", save);

        this._postEffects.initGUI();

    }

    applyConfig(save = true) {
        normalizeCornFlightConfig(this.config);
        if (save) this.options.Set(CLASSIC_CONFIG_KEY, this.config);
        this._root.style.setProperty("--corn-flight-sky-top", this.config.palette.skyTop);
        this._root.style.setProperty("--corn-flight-sky-bottom", this.config.palette.skyBottom);
        this._root.style.setProperty("--corn-flight-ui-main", this.config.palette.brown);
        this._root.style.setProperty("--corn-flight-ui-accent", this.config.palette.red);
        this._root.style.setProperty("--corn-flight-ui-energy", this.config.palette.blue);
        this._root.style.setProperty("--corn-flight-ui-soft", this.config.palette.yellow);
        const fog = this.scene.fog as THREE.Fog;
        fog.color.set(this.config.palette.fog);
        fog.near = this.config.scene.fogNear;
        fog.far = this.config.scene.fogFar;
        this.webGLRenderer.toneMappingExposure = this.config.scene.exposure;
        this.webGLRenderer.shadowMap.enabled = this.config.lights.shadows;
        this._hemisphere.color.set(this.config.lights.hemisphereSky);
        this._hemisphere.groundColor.set(this.config.lights.hemisphereGround);
        this._hemisphere.intensity = this.config.lights.hemisphereIntensity;
        this._ambient.color.set(this.config.lights.ambientColor);
        this._ambient.intensity = this.config.lights.ambientIntensity;
        this._sun.color.set(this.config.lights.sunColor);
        this._sun.intensity = this.config.lights.sunIntensity;
        this._sun.position.set(this.config.lights.sunX, this.config.lights.sunY, this.config.lights.sunZ);
        this._sun.castShadow = this.config.lights.shadows;
        this.airplane.setOrbitRadius(0);
        this.airplane.applyConfig(this.config);
        this.sea.applyConfig(this.config);
        this.sky.applyConfig(this.config);
        this.game.applyConfig(this.config);
    }

    override draw(elapsed = 0, skipAnimation = false) {
        const delta = Math.min(0.05, Math.max(0, this.delta));
        if (!this.config.debug.paused && delta > 0) {
            if (this.game.runtime.status === "gameover") {
                this.airplane.updateCrash(delta);
            } else if (this.game.runtime.status !== "waitingReplay") {
                this.airplane.update(
                    delta,
                    this._inputX,
                    this._inputY,
                    this.game.collisionX,
                    this.game.collisionY,
                    this._flightRuntime,
                );
            }
            this.airplane.getWorldPosition(this._planeWorldPosition);
            this.game.update(delta, this._planeWorldPosition);
            this.sea.update(delta);
            this.sky.update(delta, this.game.runtime.speed);
        }
        this._hud.update(this.game.runtime);
        this._effectsRenderPass.camera = this.targetCamera;
        super.draw(elapsed, skipAnimation);
    }

    protected override getDevelopmentCameraAnchor(out: THREE.Vector3) {
        this.airplane.getWorldPosition(out);
        return true;
    }

    protected override getDevelopmentCameraResetDistance() { return 200; }

    protected override onDevelopmentCameraInputCaptureChange(captured: boolean) {
        this._developmentInputCaptured = captured;
    }

    override dispose() {
        this._root.removeEventListener("pointermove", this._onPointerMove);
        this._postEffects.dispose();
        this._hud.dispose();
        this.airplane.dispose();
        this.sea.dispose();
        this.sky.dispose();
        this.game.dispose();
        this._root.classList.remove("corn-flight-root", "corn-flight-variant-classic", `corn-flight-mode-${this._mode}`);
        ["sky-top", "sky-bottom", "ui-main", "ui-accent", "ui-energy", "ui-soft"].forEach((name) => {
            this._root.style.removeProperty(`--corn-flight-${name}`);
        });
        this._paneWrapper?.classList.remove("corn-flight-pane");
        this._paneWrapper = null;
        super.dispose();
    }
}
