import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass";
import { BaseApp } from "../../base/BaseApp";
import { PostEffectsController } from "../../base/Effects/PostEffectsController";
import { addConfigDebugToggle, addConfigDescriptionList, addConfigEnableBinding, addConfigResetButton } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import CornFlightOptions, { CornFlightLabOptions } from "./CornFlightOptions";
import {
    applyCornFlightPalettePreset,
    applyCornFlightPlanetGeneratorPreset,
    createCornFlightDefaults,
    getCornFlightPlanetGeneratorPreset,
    normalizeCornFlightConfig,
    type CornFlightConfig,
    type CornFlightPalettePreset,
    type CornFlightPlanetPreset,
} from "./CornFlightConfig";
import {
    AIRPLANE_INFO,
    BIOME_PLANET_INFO,
    CAMERA_INFO,
    CHASE_MODE_INFO,
    CURRENT_PLANET_INFO,
    DEBUG_INFO,
    GAMEPLAY_INFO,
    FLIGHT_MODES_INFO,
    LIGHT_INFO,
    NEXT_PLANET_INFO,
    INPUT_INFO,
    PALETTE_INFO,
    PLANETS_INFO,
    PROJECT_INFO,
    ROTATION_PLANET_INFO,
    SCENE_INFO,
    SURFACE_GENERATOR_INFO,
    TRANSFER_INFO,
    TRANSFER_ROUTE_INFO,
    TRANSFER_CAMERA_PATH_INFO,
    WATER_PLANET_INFO,
} from "./CornFlightGuiMeta";
import { CornFlightAirplane, type CornFlightFlightRuntime } from "./Objects/Airplane";
import { CornFlightGame } from "./Gameplay/CornFlightGame";
import { CornFlightHud, type CornFlightNavigationRuntime } from "./CornFlightHud";
import BaseOptions from "../../base/BaseOptions";
import {
    CornFlightPlanetSystem,
    createCornFlightPlanetDefinition,
} from "./Objects/Planet";
import { CornFlightInputController } from "./Gameplay/CornFlightInputController";
import CornFlightTouchControls, {
    type CornFlightTouchCorridorState,
} from "./Gameplay/CornFlightTouchControls";
import type { AppInputSnapshot } from "../../base/input/AppInputRouter";
import { CornFlightTransferController } from "./Gameplay/CornFlightTransferController";
import { CornFlightTransferCameraDirector, type CornFlightCameraPose } from "./Transfer/CornFlightTransferCameraDirector";
import { CornFlightChaseController } from "./Gameplay/CornFlightChaseController";
import { CornFlightChaseCameraRig } from "./Camera/CornFlightChaseCameraRig";
import { CornFlightCameraInputRig } from "./Camera/CornFlightCameraInputRig";
import { CornFlightChaseTrajectoryPreview } from "./Debug/CornFlightChaseTrajectoryPreview";
import {
    CORN_FLIGHT_TRANSFER_DEBUG_COLORS,
    CornFlightTransferDebugRenderer,
} from "./Debug/CornFlightTransferDebugRenderer";
import {
    loadCornFlightProjectConfig,
    type CornFlightProjectConfig,
    type CornFlightVariantChangeHandler,
} from "./CornFlightVariant";
import { addCornFlightVariantControl } from "./CornFlightVariantGui";

export const CORN_FLIGHT_PLANETARY_CONFIG_KEY = "corn_flight_planetary_config_v2";

export type CornFlightMode = "main" | "lab";

const initCornFlightOptions = (mode: CornFlightMode): typeof BaseOptions => (
    mode === "lab" ? CornFlightLabOptions.init() : CornFlightOptions.init()
) as unknown as typeof BaseOptions;

export type CornFlightAppParams = {
    mode?: CornFlightMode;
    options?: typeof BaseOptions;
    variantClassName?: string;
    onVariantChange?: CornFlightVariantChangeHandler;
    extension?: CornFlightAppExtension;
    projectGuiMode?: "default" | "extensionOnly";
};

export interface CornFlightAppExtension {
    onInit?(app: CornFlightApp): void;
    initGUI?(app: CornFlightApp, gui: any): void;
    prepareInput?(app: CornFlightApp, delta: number): void;
    update?(app: CornFlightApp, delta: number, input: Readonly<AppInputSnapshot>): boolean;
    getTouchControlState?(): CornFlightTouchCorridorState | null;
    getGameplayCameraFrame?(lookAt: THREE.Vector3, up: THREE.Vector3): boolean;
    getDevelopmentCameraAnchor?(out: THREE.Vector3): boolean;
    getDevelopmentCameraUp?(out: THREE.Vector3): boolean;
    getDevelopmentCameraResetDistance?(): number;
    onDevelopmentCameraInputCaptureChange?(captured: boolean): void;
    handoffDevelopmentCameraToGameplay?(camera: THREE.Camera, orbitTarget: THREE.Vector3 | null): boolean;
    dispose?(): void;
}

export default class CornFlightApp extends BaseApp {
    readonly config: CornFlightConfig;
    readonly projectConfig: CornFlightProjectConfig;
    readonly airplane: CornFlightAirplane;
    readonly game: CornFlightGame;
    readonly planets: CornFlightPlanetSystem;
    readonly transfer: CornFlightTransferController;
    readonly chase: CornFlightChaseController;

    private readonly _mode: CornFlightMode;
    private readonly _variantClassName: string;
    private readonly _extension: CornFlightAppExtension | null;
    private readonly _projectGuiMode: "default" | "extensionOnly";
    private readonly _onVariantChange: CornFlightVariantChangeHandler | null;
    private readonly _root: HTMLElement;
    private readonly _hud: CornFlightHud;
    private readonly _input: CornFlightInputController;
    private readonly _touchControls: CornFlightTouchControls;
    private readonly _cameraDirector: CornFlightTransferCameraDirector;
    private readonly _chaseCamera: CornFlightChaseCameraRig;
    private readonly _cameraInput = new CornFlightCameraInputRig();
    private readonly _chasePreview: CornFlightChaseTrajectoryPreview;
    private readonly _transferDebug: CornFlightTransferDebugRenderer | null;
    private readonly _transferCameraPose: CornFlightCameraPose = {
        position: new THREE.Vector3(),
        lookAt: new THREE.Vector3(),
        up: new THREE.Vector3(0, 1, 0),
        fov: 50,
    };
    private readonly _flightFrame = new THREE.Group();
    private readonly _ambient: THREE.AmbientLight;
    private readonly _hemisphere: THREE.HemisphereLight;
    private readonly _sun: THREE.DirectionalLight;
    private readonly _flightRuntime: CornFlightFlightRuntime = {
        inputX: 0,
        inputY: 0,
        targetY: 0,
        responseError: 0,
    };
    private readonly _planeWorldPosition = new THREE.Vector3();
    private readonly _cameraDesired = new THREE.Vector3();
    private readonly _cameraLookAt = new THREE.Vector3();
    private readonly _cameraInputLookAt = new THREE.Vector3();
    private readonly _cameraInputUp = new THREE.Vector3(0, 1, 0);
    private readonly _planeForward = new THREE.Vector3();
    private readonly _planetRadial = new THREE.Vector3();
    private readonly _cameraSide = new THREE.Vector3();
    private readonly _cameraUpTarget = new THREE.Vector3(0, 1, 0);
    private readonly _planeQuaternion = new THREE.Quaternion();
    private readonly _flightFrameQuaternion = new THREE.Quaternion();
    private readonly _departureForward = new THREE.Vector3(1, 0, 0);
    private readonly _departureNormal = new THREE.Vector3(0, 1, 0);
    private readonly _orbitNormal = new THREE.Vector3(0, 0, -1);
    private readonly _orbitStepQuaternion = new THREE.Quaternion();
    private readonly _orbitTiltStepQuaternion = new THREE.Quaternion();
    private readonly _transferTangent = new THREE.Vector3(1, 0, 0);
    private readonly _landingCameraPosition = new THREE.Vector3();
    private readonly _landingCameraLookAt = new THREE.Vector3();
    private readonly _landingCameraUp = new THREE.Vector3(0, 1, 0);
    private readonly _environmentA = new THREE.Color();
    private readonly _environmentB = new THREE.Color();
    private readonly _environmentMix = new THREE.Color();
    private readonly _navigationRuntime: CornFlightNavigationRuntime = {
        orbitMode: false,
        orbitInclination: 0,
        transferActive: false,
        transferProgress: 0,
        transferPhase: "local",
        currentPlanet: "Песчаная",
        nextPlanet: "Ночная",
        flightMode: "arcade",
        trajectoryPreview: false,
        chaseSpeed: 0,
        chaseAltitude: 0,
    };
    private _orbitMode = false;
    private _orbitInclination = 0;
    private _paneWrapper: HTMLElement | null = null;
    private _planetSyncTimer: number | null = null;
    private _pendingPlanetSyncCurrent = false;
    private _pendingPlanetSyncNext = false;
    private _debugTransferPreview = false;
    private _debugScrubActive = false;
    private _gameplayInputBlocked = false;
    private _chasePreviewElapsed = 0;
    private _lastFlightMode: "arcade" | "chase" = "arcade";
    private readonly _effectsRenderPass: RenderPass;
    private readonly _postEffects: PostEffectsController;

    override get FOV() { return 50; }

    constructor(
        divRoot: HTMLElement,
        canvas: HTMLCanvasElement,
        loaderCb: Function | null = null,
        params: CornFlightAppParams = {},
    ) {
        super({
            canvas,
            div_click: divRoot,
            options: params.options ?? initCornFlightOptions(params.mode ?? "main"),
            processLoader: loaderCb ?? (() => undefined),
            antialias: true,
            alpha: true,
        });
        this._mode = params.mode ?? "main";
        this._variantClassName = params.variantClassName ?? "corn-flight-variant-planetary";
        this._extension = params.extension ?? null;
        this._projectGuiMode = params.projectGuiMode ?? "default";
        this._onVariantChange = params.onVariantChange ?? null;
        this._root = divRoot;
        this.keyboard.controlEnabled = false;
        this._root.classList.add("corn-flight-root", this._variantClassName, `corn-flight-mode-${this._mode}`);
        const paneWrapper = this.options.gui?.element?.parentElement;
        this._paneWrapper = paneWrapper instanceof HTMLElement ? paneWrapper : null;
        this._paneWrapper?.classList.add("corn-flight-pane");
        (this.canvas as HTMLElement).style.touchAction = "none";
        (this.canvas as HTMLElement).tabIndex = 0;

        this.projectConfig = loadCornFlightProjectConfig(this.options);

        const storedConfig = this.options.Get(CORN_FLIGHT_PLANETARY_CONFIG_KEY, createCornFlightDefaults()) as any;
        const legacyDebug = storedConfig?.debug ?? {};
        this.config = normalizeCornFlightConfig(storedConfig);
        if (legacyDebug.freeCamera === true) {
            const developmentCamera = this.options.base.developmentCamera;
            developmentCamera.enabled = true;
            developmentCamera.speed = Math.max(0.01, Number(legacyDebug.freeCameraSpeed) || developmentCamera.speed);
            this.options.base.speed = developmentCamera.speed;
            this.options.saveBase();
        }
        if (legacyDebug.showAxes === true) {
            this.options.base.debugDraw.show_axes = true;
            this.options.saveBase();
        }
        ["freeCamera", "freeCameraSpeed", "freeCameraBoost", "freeCameraVerticalSpeed", "showAxes"]
            .forEach((key) => delete (this.config.debug as any)[key]);
        this.options.Set(CORN_FLIGHT_PLANETARY_CONFIG_KEY, this.config);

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

        this._hemisphere = new THREE.HemisphereLight();
        this._ambient = new THREE.AmbientLight();
        this._sun = new THREE.DirectionalLight();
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
        this.game = new CornFlightGame(this.config);
        this.planets = new CornFlightPlanetSystem(this.config);
        this.transfer = new CornFlightTransferController(this.config);
        this.chase = new CornFlightChaseController(this.config);
        this._input = new CornFlightInputController(this._root, this.config, this.inputRouter);
        this._input.setDesktopEnabled(this._extension === null);
        this._cameraDirector = new CornFlightTransferCameraDirector(this.config);
        this._chaseCamera = new CornFlightChaseCameraRig(this.config);
        this._chasePreview = new CornFlightChaseTrajectoryPreview();
        this._lastFlightMode = this.config.flightMode;
        this.keyboard.controlEnabled = false;
        this._transferDebug = this._mode === "lab"
            ? new CornFlightTransferDebugRenderer(this.config)
            : null;
        this._flightFrame.name = "corn-flight-orbit-frame";
        this.airplane.setOrbitRadius(this.planets.currentRadius);
        this.airplane.resetPose();
        this._flightFrame.position.copy(this.planets.currentCenter);
        this._flightFrame.add(this.airplane);
        this.mainGroup.add(this.planets, this.game, this._flightFrame, this._chasePreview);
        if (this._transferDebug) this.mainGroup.add(this._transferDebug);
        this.game.bindPlanets(this.planets.currentPlanet, this.planets.nextPlanet);

        this._hud = new CornFlightHud(
            this._root,
            () => {
                this.game.start();
                if (this.config.flightMode === "chase") {
                    this.chase.syncFromAirplane(this.airplane, this.planets.currentRadius, this.game.runtime.speed);
                }
            },
            () => {
                this.airplane.resetPose();
                this.game.reset("playing");
                this.chase.resetAfterLanding(this.game.runtime.speed);
            },
            () => this._input.requestJump(),
            () => {
                if (this.config.flightMode === "chase") this._input.requestAimToggle();
                else this._input.requestOrbitToggle();
            },
        );
        const tweakpaneRoot = (this.options.gui?.element as HTMLElement | undefined)
            ?.closest?.(".tp-dfwv") as HTMLElement | null;
        this._touchControls = new CornFlightTouchControls({
            root: this._root,
            interactionTarget: this.canvas as HTMLElement,
            router: this.inputRouter,
            settings: this.touchControlsSettings,
            paneRoot: tweakpaneRoot ?? this._paneWrapper,
            legacyHud: this._hud.root,
        });
        this._syncFlightMode(true);
        this.applyConfig(false);
        this._extension?.onInit?.(this);
        this._syncTouchControls();
        this.startDraw();
        loaderCb?.(true, 1, canvas);
    }

    override initGUI() {
        const gui = this.options.gui;
        const save = () => this.applyConfig(true);
        const updateCurrentPlanet = () => {
            this.options.Set(CORN_FLIGHT_PLANETARY_CONFIG_KEY, this.config);
            this._schedulePlanetSync(true, false);
        };
        const updateNextPlanet = () => {
            this.options.Set(CORN_FLIGHT_PLANETARY_CONFIG_KEY, this.config);
            this._schedulePlanetSync(false, true);
        };
        const resetGroup = (
            folder: Parameters<typeof addConfigResetButton>[0]["folder"],
            target: Record<string, any>,
            getDefaults: () => Record<string, any>,
            onReset?: () => void,
        ) => addConfigResetButton({
            folder,
            target,
            getDefaults,
            onReset: () => {
                onReset?.();
                save();
                gui.refresh();
            },
        });

        const project = gui as any;
        addConfigDescriptionList({ folder: project, items: PROJECT_INFO });
        if (this._projectGuiMode === "extensionOnly") {
            this._extension?.initGUI?.(this, gui);
            return;
        }

        addCornFlightVariantControl({
            folder: project,
            storage: this.options,
            config: this.projectConfig,
            activeVariant: "planetary",
            onVariantChange: this._onVariantChange,
        });

        const flightModes = project.addFolder({ title: "Flight Modes", expanded: true });
        addConfigDescriptionList({ folder: flightModes, items: FLIGHT_MODES_INFO });
        resetGroup(flightModes, this.config, () => ({
            flightMode: createCornFlightDefaults().flightMode,
        }), () => this._syncFlightMode(true));
        flightModes.addInput(this.config, "flightMode", {
            label: "game mode",
            options: {
                "Arcade Surface": "arcade",
                "Chase Prototype": "chase",
            },
        }).on("change", () => {
            this._syncFlightMode(true);
            save();
            gui.refresh();
        });

        const chaseMode = flightModes.addFolder({ title: "Chase Prototype", expanded: true });
        addConfigDescriptionList({ folder: chaseMode, items: CHASE_MODE_INFO });
        resetGroup(chaseMode, this.config.chase, () => createCornFlightDefaults().chase, () => {
            this.chase.syncFromAirplane(this.airplane, this.planets.currentRadius, this.game.runtime.speed);
        });
        chaseMode.addInput(this.config.chase, "minSpeed", { label: "min speed", min: 0.02, max: 4, step: 0.01 }).on("change", save);
        chaseMode.addInput(this.config.chase, "maxSpeed", { label: "max speed", min: 0.02, max: 8, step: 0.01 }).on("change", save);
        chaseMode.addInput(this.config.chase, "acceleration", { min: 0.01, max: 8, step: 0.01 }).on("change", save);
        chaseMode.addInput(this.config.chase, "brake", { min: 0.01, max: 12, step: 0.01 }).on("change", save);
        chaseMode.addInput(this.config.chase, "turnRate", { label: "turn rate", min: 0.05, max: 5, step: 0.01 }).on("change", save);
        chaseMode.addInput(this.config.chase, "orbitSpeedScale", { label: "orbit scale", min: 0.02, max: 1, step: 0.01 }).on("change", save);
        chaseMode.addInput(this.config.chase, "minAltitude", { label: "min altitude", min: -300, max: 0, step: 5 }).on("change", save);
        chaseMode.addInput(this.config.chase, "maxAltitude", { label: "max altitude", min: 0, max: 1200, step: 5 }).on("change", save);
        chaseMode.addInput(this.config.chase, "climbSpeed", { label: "climb speed", min: 1, max: 600, step: 1 }).on("change", save);
        chaseMode.addInput(this.config.chase, "climbResponse", { label: "climb response", min: 0.1, max: 20, step: 0.1 }).on("change", save);
        chaseMode.addInput(this.config.chase, "cameraDistance", { label: "camera distance", min: 40, max: 1600, step: 5 }).on("change", save);
        chaseMode.addInput(this.config.chase, "cameraHeight", { label: "camera height", min: -200, max: 800, step: 5 }).on("change", save);
        chaseMode.addInput(this.config.chase, "cameraLookAhead", { label: "camera look", min: 0, max: 800, step: 5 }).on("change", save);
        chaseMode.addInput(this.config.chase, "cameraDamping", { label: "camera damping", min: 0.1, max: 20, step: 0.1 }).on("change", save);
        chaseMode.addInput(this.config.chase, "cameraFov", { label: "camera FOV", min: 30, max: 100, step: 1 }).on("change", save);
        chaseMode.addInput(this.config.chase, "previewRefresh", { label: "preview refresh", min: 0.02, max: 0.5, step: 0.01 }).on("change", save);

        const palette = project.addFolder({ title: "Palette", expanded: true });
        addConfigDescriptionList({ folder: palette, items: PALETTE_INFO });
        resetGroup(
            palette,
            this.config.palette,
            () => createCornFlightDefaults().palette,
            () => { this.config.palettePreset = "custom"; },
        );
        palette.addInput(this.config, "palettePreset", {
            label: "preset",
            options: {
                Default: "default",
                Neon: "neon",
                Night: "night",
                Vintage: "vintage",
                Custom: "custom",
            },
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
                gui.refresh();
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
        lights.addInput(this.config.lights, "hemisphereSky", { label: "hemi sky" }).on("change", save);
        lights.addInput(this.config.lights, "hemisphereGround", { label: "hemi ground" }).on("change", save);
        lights.addInput(this.config.lights, "hemisphereIntensity", { label: "hemi", min: 0, max: 5, step: 0.01 }).on("change", save);
        lights.addInput(this.config.lights, "ambientColor", { label: "ambient color" }).on("change", save);
        lights.addInput(this.config.lights, "ambientIntensity", { label: "ambient", min: 0, max: 5, step: 0.01 }).on("change", save);
        lights.addInput(this.config.lights, "sunColor", { label: "sun color" }).on("change", save);
        lights.addInput(this.config.lights, "sunIntensity", { label: "sun", min: 0, max: 8, step: 0.01 }).on("change", save);
        lights.addInput(this.config.lights, "sunX", { label: "sun x", min: -1000, max: 1000, step: 1 }).on("change", save);
        lights.addInput(this.config.lights, "sunY", { label: "sun y", min: -1000, max: 1000, step: 1 }).on("change", save);
        lights.addInput(this.config.lights, "sunZ", { label: "sun z", min: -1000, max: 1000, step: 1 }).on("change", save);
        lights.addInput(this.config.lights, "shadows", { label: "shadows" }).on("change", save);

        const airplane = project.addFolder({ title: "Airplane", expanded: true });
        addConfigDescriptionList({ folder: airplane, items: AIRPLANE_INFO });
        resetGroup(airplane, this.config.airplane, () => createCornFlightDefaults().airplane);
        airplane.addInput(this.config.airplane, "scale", { min: 0.03, max: 1, step: 0.01 }).on("change", save);
        airplane.addInput(this.config.airplane, "defaultHeight", { label: "height", min: -100, max: 500, step: 1 }).on("change", save);
        airplane.addInput(this.config.airplane, "rangeX", { label: "range x", min: 1, max: 400, step: 1 }).on("change", save);
        airplane.addInput(this.config.airplane, "rangeY", { label: "range y", min: 1, max: 400, step: 1 }).on("change", save);
        airplane.addInput(this.config.airplane, "response", { min: 0.1, max: 30, step: 0.1 }).on("change", save);
        airplane.addInput(this.config.airplane, "rollFactor", { label: "roll", min: 0, max: 0.05, step: 0.0001 }).on("change", save);
        airplane.addInput(this.config.airplane, "pitchFactor", { label: "pitch", min: 0, max: 0.05, step: 0.0001 }).on("change", save);
        airplane.addInput(this.config.airplane, "propellerSpeed", { label: "propeller", min: 0, max: 60, step: 0.1 }).on("change", save);
        airplane.addInput(this.config.airplane, "hairSpeed", { label: "hair", min: 0, max: 30, step: 0.1 }).on("change", save);

        const planets = project.addFolder({ title: "Planets", expanded: true });
        addConfigDescriptionList({ folder: planets, items: PLANETS_INFO });
        const planetPresetOptions = {
            Reference: "reference",
            Sand: "sand",
            Earth: "earth",
            Night: "night",
            Neon: "neon",
            Ice: "ice",
        };
        const resetPlanetKeys = (
            folder: Parameters<typeof addConfigResetButton>[0]["folder"],
            keys: Array<keyof ReturnType<typeof getCornFlightPlanetGeneratorPreset>>,
            rebuild = true,
        ) => resetGroup(
            folder,
            this.config.planets,
            () => {
                const preset = getCornFlightPlanetGeneratorPreset(this.config.planets.currentPreset);
                return Object.fromEntries(keys.map((key) => [key, preset[key]]));
            },
            () => { if (rebuild) this._syncPlanetObjects(true, false, false); },
        );

        const currentPlanet = planets.addFolder({ title: "Current Planet", expanded: true });
        addConfigDescriptionList({ folder: currentPlanet, items: CURRENT_PLANET_INFO });
        resetGroup(
            currentPlanet,
            this.config.planets,
            () => {
                const defaults = createCornFlightDefaults().planets;
                return {
                    currentPreset: defaults.currentPreset,
                    currentRadius: defaults.currentRadius,
                    currentSeed: defaults.currentSeed,
                };
            },
            () => {
                applyCornFlightPlanetGeneratorPreset(this.config, this.config.planets.currentPreset);
                this._syncPlanetObjects(true, false, false);
            },
        );
        currentPlanet.addInput(this.config.planets, "currentPreset", { label: "preset", options: planetPresetOptions })
            .on("change", (event) => {
                applyCornFlightPlanetGeneratorPreset(this.config, event.value as CornFlightPlanetPreset);
                this._syncPlanetObjects(true, false, false);
                gui.refresh();
            });
        currentPlanet.addInput(this.config.planets, "currentRadius", { label: "radius", min: 220, max: 1600, step: 10 }).on("change", updateCurrentPlanet);
        currentPlanet.addInput(this.config.planets, "currentSeed", { label: "seed", min: 1, max: 99999999, step: 1 }).on("change", updateCurrentPlanet);
        currentPlanet.addButton({ title: "Regenerate current" }).on("click", () => {
            this.config.planets.currentSeed = this._nextSeed(this.config.planets.currentSeed);
            this._syncPlanetObjects(true, false, false);
            gui.refresh();
        });

        const surface = planets.addFolder({ title: "Surface Generator", expanded: true });
        addConfigDescriptionList({ folder: surface, items: SURFACE_GENERATOR_INFO });
        resetPlanetKeys(surface, ["roughness", "segments", "continentScale", "continentOctaves", "seaLevel", "coastWidth", "sandWidth", "terrainHeight"]);
        surface.addInput(this.config.planets, "roughness", { min: 0, max: 120, step: 1 }).on("change", updateCurrentPlanet);
        surface.addInput(this.config.planets, "segments", { min: 12, max: 96, step: 1 }).on("change", updateCurrentPlanet);
        surface.addInput(this.config.planets, "continentScale", { label: "continent scale", min: 0.5, max: 8, step: 0.05 }).on("change", updateCurrentPlanet);
        surface.addInput(this.config.planets, "continentOctaves", { label: "octaves", min: 1, max: 7, step: 1 }).on("change", updateCurrentPlanet);
        surface.addInput(this.config.planets, "seaLevel", { label: "sea level", min: -0.8, max: 0.8, step: 0.01 }).on("change", updateCurrentPlanet);
        surface.addInput(this.config.planets, "coastWidth", { label: "coast", min: 0.01, max: 0.6, step: 0.01 }).on("change", updateCurrentPlanet);
        surface.addInput(this.config.planets, "sandWidth", { label: "sand", min: 0.01, max: 0.8, step: 0.01 }).on("change", updateCurrentPlanet);
        surface.addInput(this.config.planets, "terrainHeight", { label: "terrain height", min: 0, max: 120, step: 1 }).on("change", updateCurrentPlanet);

        const water = planets.addFolder({ title: "Water", expanded: false });
        addConfigDescriptionList({ folder: water, items: WATER_PLANET_INFO });
        resetPlanetKeys(water, ["waterWaveAmplitude", "waterWaveFrequency", "waterWaveSpeed", "waterRotationSpeed"]);
        water.addInput(this.config.planets, "waterWaveAmplitude", { label: "wave amplitude", min: 0, max: 20, step: 0.1 }).on("change", updateCurrentPlanet);
        water.addInput(this.config.planets, "waterWaveFrequency", { label: "wave frequency", min: 0.1, max: 10, step: 0.05 }).on("change", updateCurrentPlanet);
        water.addInput(this.config.planets, "waterWaveSpeed", { label: "wave speed", min: 0, max: 8, step: 0.05 }).on("change", updateCurrentPlanet);
        water.addInput(this.config.planets, "waterRotationSpeed", { label: "water rotation", min: -1, max: 1, step: 0.01 }).on("change", updateCurrentPlanet);

        const biomes = planets.addFolder({ title: "Biomes", expanded: false });
        addConfigDescriptionList({ folder: biomes, items: BIOME_PLANET_INFO });
        resetPlanetKeys(biomes, ["biomeDensity"]);
        biomes.addInput(this.config.planets, "biomeDensity", { label: "density", min: 0, max: 1, step: 0.01 }).on("change", updateCurrentPlanet);

        const rotation = planets.addFolder({ title: "Rotation", expanded: false });
        addConfigDescriptionList({ folder: rotation, items: ROTATION_PLANET_INFO });
        resetPlanetKeys(rotation, ["rotationSpeed"]);
        rotation.addInput(this.config.planets, "rotationSpeed", { label: "planet", min: -1, max: 1, step: 0.01 }).on("change", updateCurrentPlanet);

        const nextPlanet = planets.addFolder({ title: "Next Planet", expanded: true });
        addConfigDescriptionList({ folder: nextPlanet, items: NEXT_PLANET_INFO });
        resetGroup(nextPlanet, this.config.planets, () => {
            const defaults = createCornFlightDefaults().planets;
            return {
                nextPreset: defaults.nextPreset,
                nextRadius: defaults.nextRadius,
                nextSeed: defaults.nextSeed,
                autoGenerateNext: defaults.autoGenerateNext,
                randomRadiusMin: defaults.randomRadiusMin,
                randomRadiusMax: defaults.randomRadiusMax,
            };
        }, () => this._syncPlanetObjects(false, true, false));
        nextPlanet.addInput(this.config.planets, "nextPreset", { label: "preset", options: planetPresetOptions }).on("change", updateNextPlanet);
        nextPlanet.addInput(this.config.planets, "nextRadius", { label: "radius", min: 220, max: 1600, step: 10 }).on("change", updateNextPlanet);
        nextPlanet.addInput(this.config.planets, "nextSeed", { label: "seed", min: 1, max: 99999999, step: 1 }).on("change", updateNextPlanet);
        nextPlanet.addButton({ title: "Generate next" }).on("click", () => {
            this._generateNextPlanetSettings();
            this._syncPlanetObjects(false, true, false);
            gui.refresh();
        });
        nextPlanet.addInput(this.config.planets, "autoGenerateNext", { label: "auto generate" }).on("change", save);
        nextPlanet.addInput(this.config.planets, "randomRadiusMin", { label: "radius min", min: 220, max: 1600, step: 10 }).on("change", save);
        nextPlanet.addInput(this.config.planets, "randomRadiusMax", { label: "radius max", min: 220, max: 1600, step: 10 }).on("change", save);

        const transfer = project.addFolder({ title: "Interplanetary Transfer", expanded: true });
        addConfigDescriptionList({ folder: transfer, items: TRANSFER_INFO });
        const updateTransfer = () => {
            save();
            if (this.config.debug.transferDevelopment) this._prepareTransferDebugRoute();
        };
        resetGroup(transfer, this.config.transfer, () => createCornFlightDefaults().transfer, () => {
            this.planets.layout(this.config.transfer.distance);
            if (this.config.debug.transferDevelopment) this._prepareTransferDebugRoute();
        });
        transfer.addInput(this.config.transfer, "enabled").on("change", save);
        addConfigEnableBinding({ folder: transfer, model: this.config.transfer as unknown as Record<string, any>, key: "enabled", onChange: save, tooltip: "Interplanetary Transfer" });
        transfer.addInput(this.config.transfer, "distance", { min: 600, max: 8000, step: 25 }).on("change", () => {
            this.planets.layout(this.config.transfer.distance);
            updateTransfer();
        });
        transfer.addInput(this.config.transfer, "duration", { min: 1.5, max: 12, step: 0.1 }).on("change", updateTransfer);
        transfer.addInput(this.config.transfer, "takeoffBank", { label: "bank", min: 0, max: 1.2, step: 0.01 }).on("change", updateTransfer);
        transfer.addInput(this.config.transfer, "departureSpeedScale", { label: "departure speed", min: 0.05, max: 5, step: 0.05 }).on("change", updateTransfer);
        transfer.addInput(this.config.transfer, "arrivalSpeedScale", { label: "arrival speed", min: 0.05, max: 5, step: 0.05 }).on("change", updateTransfer);
        transfer.addButton({ title: "Fly to next planet" }).on("click", () => this._input.requestJump());

        const routeGeneration = transfer.addFolder({ title: "Route Generation", expanded: true });
        addConfigDescriptionList({ folder: routeGeneration, items: TRANSFER_ROUTE_INFO });
        resetGroup(routeGeneration, this.config.transfer, () => {
            const defaults = createCornFlightDefaults().transfer;
            return {
                departureArcAngle: defaults.departureArcAngle,
                departureLift: defaults.departureLift,
                arrivalArcAngle: defaults.arrivalArcAngle,
                arrivalClearance: defaults.arrivalClearance,
                arcHeight: defaults.arcHeight,
                lateralArc: defaults.lateralArc,
                endpointHandle: defaults.endpointHandle,
                midpointHandle: defaults.midpointHandle,
            };
        }, updateTransfer);
        routeGeneration.addInput(this.config.transfer, "departureArcAngle", { label: "departure arc °", min: 5, max: 120, step: 1 }).on("change", updateTransfer);
        routeGeneration.addInput(this.config.transfer, "departureLift", { label: "departure lift", min: 0, max: 1600, step: 10 }).on("change", updateTransfer);
        routeGeneration.addInput(this.config.transfer, "arrivalArcAngle", { label: "arrival arc °", min: 5, max: 120, step: 1 }).on("change", updateTransfer);
        routeGeneration.addInput(this.config.transfer, "arrivalClearance", { label: "arrival clearance", min: 0, max: 1600, step: 10 }).on("change", updateTransfer);
        routeGeneration.addInput(this.config.transfer, "arcHeight", { label: "bridge height", min: 0, max: 3000, step: 10 }).on("change", updateTransfer);
        routeGeneration.addInput(this.config.transfer, "lateralArc", { label: "bridge lateral", min: -2000, max: 2000, step: 10 }).on("change", updateTransfer);
        routeGeneration.addInput(this.config.transfer, "endpointHandle", { label: "endpoint handle", min: 0.02, max: 0.8, step: 0.01 }).on("change", updateTransfer);
        routeGeneration.addInput(this.config.transfer, "midpointHandle", { label: "mid handle", min: 0.02, max: 0.6, step: 0.01 }).on("change", updateTransfer);

        if (this._mode === "lab") {
            const development = transfer.addFolder({ title: "Transfer Development", expanded: false });
            addConfigDescriptionList({
                folder: development,
                items: [
                    { name: "Development Mode", desc: "Работает до Start Flight: строит обе траектории и разрешает preview/scrub. Общая свободная камера находится в Base / Development Camera." },
                    { name: "Preview", desc: "Build пересчитывает путь без запуска игры; Play выполняет реальный перелёт с теми же граничными позициями, скоростями и camera pose." },
                ],
            });
            resetGroup(development, this.config.debug, () => {
                const defaults = createCornFlightDefaults().debug;
                return {
                    transferDevelopment: defaults.transferDevelopment,
                    transferPreviewProgress: defaults.transferPreviewProgress,
                    showTransferPath: defaults.showTransferPath,
                    showCameraPath: defaults.showCameraPath,
                    showTransferFrames: defaults.showTransferFrames,
                };
            }, () => {
                this._transferDebug?.applyVisibility();
            });
            development.addInput(this.config.debug, "transferDevelopment", { label: "development mode" }).on("change", () => {
                save();
                this._transferDebug?.applyVisibility();
                if (this.config.debug.transferDevelopment) this._prepareTransferDebugRoute();
                gui.refresh();
            });
            development.addButton({ title: "Generate Planet A" }).on("click", () => {
                this.config.planets.currentSeed = this._nextSeed(this.config.planets.currentSeed);
                this._syncPlanetObjects(true, false, false);
                this._prepareTransferDebugRoute();
                gui.refresh();
            });
            development.addButton({ title: "Generate Planet B" }).on("click", () => {
                this._generateNextPlanetSettings();
                this._syncPlanetObjects(false, true, false);
                this._prepareTransferDebugRoute();
                gui.refresh();
            });
            development.addButton({ title: "Build routes" }).on("click", () => this._prepareTransferDebugRoute());
            development.addButton({ title: "Play preview" }).on("click", () => this._tryStartTransfer(true));
            development.addInput(this.config.debug, "transferPreviewProgress", { label: "scrub route", min: 0, max: 1, step: 0.001 })
                .on("change", () => this._scrubTransferDebug());

            const airplanePath = development.addFolder({ title: "Airplane Path", expanded: false });
            addConfigDescriptionList({ folder: airplanePath, items: [{ name: "Red spline", desc: "Путь состоит из departure arc, связанного bridge и arrival arc; точки показывают огибающие обеих планет." }] });
            addConfigDebugToggle({
                folder: airplanePath,
                model: this.config.debug,
                key: "showTransferPath",
                tooltip: "Airplane spline debug",
                legend: [
                    { id: "airplane-path", label: "Airplane path", description: "Связанный маршрут самолёта.", color: CORN_FLIGHT_TRANSFER_DEBUG_COLORS.airplanePath, shape: "line" },
                    { id: "route-guides", label: "Guide points", description: "Опорные точки планетарных дуг и bridge.", color: CORN_FLIGHT_TRANSFER_DEBUG_COLORS.guidePoints, shape: "point" },
                    { id: "route-handles", label: "Bridge handles", description: "Управляющие handles межпланетных Bézier-сегментов.", color: CORN_FLIGHT_TRANSFER_DEBUG_COLORS.handles, shape: "line" },
                ],
                onChange: () => { save(); this._transferDebug?.applyVisibility(); },
            });
            resetGroup(airplanePath, this.config.debug, () => ({
                showTransferPath: createCornFlightDefaults().debug.showTransferPath,
            }), () => this._transferDebug?.applyVisibility());

            const cameraPath = development.addFolder({ title: "Camera Path", expanded: false });
            addConfigDescriptionList({ folder: cameraPath, items: TRANSFER_CAMERA_PATH_INFO });
            addConfigDebugToggle({
                folder: cameraPath,
                model: this.config.debug,
                key: "showCameraPath",
                tooltip: "Camera spline debug",
                legend: [{ id: "camera-path", label: "Camera path", description: "Путь cinematic camera director.", color: CORN_FLIGHT_TRANSFER_DEBUG_COLORS.cameraPath, shape: "line" }],
                onChange: () => { save(); this._transferDebug?.applyVisibility(); },
            });
            const cameraDefaults = createCornFlightDefaults().camera;
            cameraPath.addInput(this.config.camera, "transferFitPadding", { label: "fit padding", min: 1, max: 3, step: 0.01 }).on("change", updateTransfer);
            cameraPath.addInput(this.config.camera, "transferOverviewHeight", { label: "overview height", min: -1, max: 2, step: 0.01 }).on("change", updateTransfer);
            cameraPath.addInput(this.config.camera, "transferLookAheadScale", { label: "look ahead weight", min: 0, max: 1, step: 0.01 }).on("change", updateTransfer);
            cameraPath.addInput(this.config.camera, "transferPlaneFramingWeight", { label: "plane framing", min: 0, max: 1, step: 0.01 }).on("change", updateTransfer);
            cameraPath.addInput(this.config.camera, "transferMinDistance", { label: "min distance", min: 20, max: 4000, step: 10 }).on("change", updateTransfer);
            cameraPath.addInput(this.config.camera, "transferMaxDistance", { label: "max distance", min: 20, max: 8000, step: 10 }).on("change", updateTransfer);
            cameraPath.addInput(this.config.camera, "transferOverviewStart", { label: "overview start", min: 0.02, max: 0.48, step: 0.01 }).on("change", updateTransfer);
            cameraPath.addInput(this.config.camera, "transferOverviewEnd", { label: "overview end", min: 0.52, max: 0.98, step: 0.01 }).on("change", updateTransfer);
            cameraPath.addInput(this.config.camera, "transferPathTension", { label: "path tension", min: 0, max: 1, step: 0.01 }).on("change", updateTransfer);
            resetGroup(cameraPath, this.config.camera, () => ({
                transferFitPadding: cameraDefaults.transferFitPadding,
                transferOverviewHeight: cameraDefaults.transferOverviewHeight,
                transferLookAheadScale: cameraDefaults.transferLookAheadScale,
                transferPlaneFramingWeight: cameraDefaults.transferPlaneFramingWeight,
                transferMinDistance: cameraDefaults.transferMinDistance,
                transferMaxDistance: cameraDefaults.transferMaxDistance,
                transferOverviewStart: cameraDefaults.transferOverviewStart,
                transferOverviewEnd: cameraDefaults.transferOverviewEnd,
                transferPathTension: cameraDefaults.transferPathTension,
            }), updateTransfer);
            addConfigDebugToggle({
                folder: development,
                model: this.config.debug,
                key: "showTransferFrames",
                tooltip: "Transfer frames debug",
                legend: [
                    { id: "planet-bounds", label: "Frames / bounds", description: "Entry frames и границы обеих планет.", color: CORN_FLIGHT_TRANSFER_DEBUG_COLORS.planetBounds, shape: "volume" },
                    { id: "route-clearance", label: "Clearance", description: "Высоты схода и захвата относительно сфер планет.", color: CORN_FLIGHT_TRANSFER_DEBUG_COLORS.clearance, shape: "volume" },
                ],
                onChange: () => { save(); this._transferDebug?.applyVisibility(); },
            });

        }

        const input = project.addFolder({ title: "Input", expanded: false });
        addConfigDescriptionList({ folder: input, items: INPUT_INFO });
        resetGroup(input, this.config.input, () => createCornFlightDefaults().input);
        input.addInput(this.config.input, "source", { label: "desktop source", options: {
            Keyboard: "keyboard",
            Mouse: "mouse",
            "Touch only": "touch",
            Off: "disabled",
        } }).on("change", save);
        input.addInput(this.config.input, "keyboardSensitivity", { label: "keyboard", min: 0.1, max: 3, step: 0.05 }).on("change", save);
        input.addInput(this.config.input, "keyboardPressDuration", { label: "press duration", min: 0.05, max: 2.5, step: 0.01 }).on("change", save);
        input.addInput(this.config.input, "keyboardReleaseDuration", { label: "release duration", min: 0.05, max: 3, step: 0.01 }).on("change", save);
        input.addInput(this.config.input, "pointerSensitivity", { label: "pointer", min: 0.1, max: 3, step: 0.05 }).on("change", save);
        input.addInput(this.config.input, "doubleTapDelay", { label: "double Space ms", min: 120, max: 500, step: 5 }).on("change", save);
        input.addInput(this.config.input, "orbitInclinationSpeed", { label: "orbit speed", min: 0.05, max: 3, step: 0.05 }).on("change", save);
        input.addInput(this.config.input, "maxOrbitInclination", { label: "orbit limit", min: 0.1, max: 1.45, step: 0.01 }).on("change", save);

        const camera = project.addFolder({ title: "Camera", expanded: false });
        addConfigDescriptionList({ folder: camera, items: CAMERA_INFO });
        resetGroup(camera, this.config.camera, () => createCornFlightDefaults().camera);
        camera.addInput(this.config.camera, "followDistance", { label: "distance", min: 80, max: 900, step: 5 }).on("change", save);
        camera.addInput(this.config.camera, "followHeight", { label: "height", min: -200, max: 500, step: 5 }).on("change", save);
        camera.addInput(this.config.camera, "lookAhead", { label: "look ahead", min: 0, max: 400, step: 5 }).on("change", save);
        camera.addInput(this.config.camera, "damping", { min: 0.1, max: 20, step: 0.1 }).on("change", save);
        camera.addInput(this.config.camera, "cinematicFov", { label: "cinematic FOV", min: 35, max: 100, step: 1 }).on("change", save);

        const gameplay = project.addFolder({ title: "Gameplay", expanded: false });
        addConfigDescriptionList({ folder: gameplay, items: GAMEPLAY_INFO });
        resetGroup(gameplay, this.config.gameplay, () => createCornFlightDefaults().gameplay);
        gameplay.addInput(this.config.gameplay, "enabled").on("change", save);
        addConfigEnableBinding({ folder: gameplay, model: this.config.gameplay as unknown as Record<string, any>, key: "enabled", onChange: save, tooltip: "CornFlight Gameplay" });
        gameplay.addInput(this.config.gameplay, "baseSpeed", { label: "base speed", min: 0.01, max: 3, step: 0.01 }).on("change", save);
        gameplay.addInput(this.config.gameplay, "maxSpeed", { label: "max speed", min: 0.01, max: 5, step: 0.01 }).on("change", save);
        gameplay.addInput(this.config.gameplay, "acceleration", { min: 0, max: 0.5, step: 0.001 }).on("change", save);
        gameplay.addInput(this.config.gameplay, "energyDrain", { label: "energy drain", min: 0, max: 10, step: 0.01 }).on("change", save);
        gameplay.addInput(this.config.gameplay, "coinEnergy", { label: "coin energy", min: 0, max: 50, step: 0.5 }).on("change", save);
        gameplay.addInput(this.config.gameplay, "planetRingCount", { label: "planet rings", min: 4, max: 240, step: 1 })
            .on("change", () => this._schedulePlanetSync(true, true));
        gameplay.addInput(this.config.gameplay, "planetObstacleCount", { label: "planet obstacles", min: 0, max: 160, step: 1 })
            .on("change", () => this._schedulePlanetSync(true, true));
        gameplay.addButton({ title: "Restart flight" }).on("click", () => {
            this.airplane.resetPose();
            this.game.reset("playing");
        });

        const debug = project.addFolder({ title: "Debug", expanded: false });
        addConfigDescriptionList({ folder: debug, items: DEBUG_INFO });
        resetGroup(debug, this.config.debug, () => createCornFlightDefaults().debug);
        debug.addInput(this.config.debug, "paused").on("change", save);
        debug.addInput(this.config.debug, "wireframe").on("change", save);
        debug.addInput(this.config.debug, "showCollisionRadii", { label: "collision radii" }).on("change", save);

        this._postEffects.initGUI();
        this._extension?.initGUI?.(this, gui);

    }

    applyConfig(save = true) {
        normalizeCornFlightConfig(this.config);
        if (save) this.options.Set(CORN_FLIGHT_PLANETARY_CONFIG_KEY, this.config);
        const planetPalette = this.planets.currentDefinition.palette;
        const darkPlanet = this.planets.currentDefinition.preset === "night"
            || this.planets.currentDefinition.preset === "neon";
        this._applyEnvironmentBlend(0);
        this._root.style.setProperty("--corn-flight-ui-main", darkPlanet ? this.config.palette.white : this.config.palette.brown);
        this._root.style.setProperty("--corn-flight-ui-accent", this.config.palette.red);
        this._root.style.setProperty("--corn-flight-ui-energy", darkPlanet ? planetPalette.atmosphere : this.config.palette.blue);
        this._root.style.setProperty("--corn-flight-ui-soft", darkPlanet ? planetPalette.surface : this.config.palette.yellow);
        const fog = this.scene.fog as THREE.Fog;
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
        this.airplane.applyConfig(this.config);
        this.game.applyConfig(this.config);
        this.planets.setWireframe(this.config.debug.wireframe);
        this._navigationRuntime.currentPlanet = this.planets.currentDefinition.name;
        this._navigationRuntime.nextPlanet = this.planets.nextDefinition.name;
    }

    override draw(elapsed = 0, skipAnimation = false) {
        const delta = Math.min(0.05, Math.max(0, this.delta));
        this._cameraInput.restoreBasePose(this.perspectCamera);
        const inputBlocked = this.isGameplayInputBlocked();
        this._input.setBlocked(inputBlocked);
        this._touchControls.setInputEnabled(!inputBlocked);
        this._touchControls.update(delta);
        this._input.prepare(delta);
        this._extension?.prepareInput?.(this, delta);
        const input = this.inputRouter.sample();
        this._cameraInput.addInput(input.lookYawDelta, input.lookPitchDelta);
        if (this._extension?.update?.(this, delta, input)) {
            this._applyCameraInput();
            this._syncTouchControls();
            this._effectsRenderPass.camera = this.targetCamera;
            super.draw(elapsed, skipAnimation);
            return;
        }
        this._syncFlightMode(false);
        const axes = this._input.applySnapshot(input);
        if (this._input.consumeOrbitToggle()) this._toggleOrbitMode();
        if (this._input.consumeJump()) this._tryStartTransfer();

        if (!this.config.debug.paused && delta > 0) {
            if (this.transfer.runtime.active) {
                if (this.transfer.update(delta, this.airplane)) {
                    this.airplane.getWorldPosition(this._planeWorldPosition);
                    this.transfer.getTangent(1, this._transferTangent);
                    if (this._cameraDirector.built && !this.isDevelopmentCameraActive()) {
                        this._cameraDirector.sample(1, 1, this._planeWorldPosition, this._transferTangent, this._transferCameraPose);
                        this._applyTransferCameraPose();
                    }
                    this._finishTransfer();
                }
            } else if (this.config.flightMode === "chase") {
                if (this.game.runtime.status === "gameover") {
                    this.airplane.updateCrash(delta);
                } else if (this.game.runtime.status !== "waitingReplay") {
                    if (this.game.runtime.status === "playing") {
                        this.chase.update(
                            delta,
                            axes,
                            this._input.getChaseVerticalInput(),
                            this._flightFrame,
                            this.airplane,
                            this.planets.currentRadius,
                            this._flightRuntime,
                        );
                    } else {
                        this.airplane.updateChase(
                            delta,
                            0,
                            0,
                            this.chase.runtime.altitude,
                            this._flightRuntime,
                        );
                    }
                }
                this.airplane.getWorldPosition(this._planeWorldPosition);
                this.game.update(delta, this._planeWorldPosition, this.chase.runtime.speed);
            } else {
                if (this._orbitMode && this.game.runtime.status === "playing") {
                    const nextInclination = THREE.MathUtils.clamp(
                        this._orbitInclination + axes.y * this.config.input.orbitInclinationSpeed * delta,
                        -this.config.input.maxOrbitInclination,
                        this.config.input.maxOrbitInclination,
                    );
                    const inclinationStep = nextInclination - this._orbitInclination;
                    this._orbitInclination = nextInclination;
                    this._orbitTiltStepQuaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), inclinationStep);
                    this._flightFrame.quaternion.multiply(this._orbitTiltStepQuaternion);
                }
                if (this.game.runtime.status === "playing") {
                    const orbitStep = this.game.runtime.speed * 0.22 * delta;
                    this._orbitStepQuaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -orbitStep);
                    this._flightFrame.quaternion.multiply(this._orbitStepQuaternion);
                }
                if (this.game.runtime.status === "gameover") {
                    this.airplane.updateCrash(delta);
                } else if (this.game.runtime.status !== "waitingReplay") {
                    this.airplane.update(
                        delta,
                        axes.x,
                        this._orbitMode ? 0 : axes.y,
                        this.game.collisionX,
                        this.game.collisionY,
                        this._flightRuntime,
                    );
                }
                this.airplane.getWorldPosition(this._planeWorldPosition);
                this.game.update(delta, this._planeWorldPosition);
            }
            this.planets.update(delta);
        }
        this._updateChaseTrajectoryPreview(delta);
        const environmentProgress = this.transfer.runtime.active
            ? this.transfer.runtime.routeProgress
            : this._debugScrubActive
                ? this.config.debug.transferPreviewProgress
                : 0;
        this._applyEnvironmentBlend(environmentProgress);
        this._updateCamera(delta);
        this._applyCameraInput();
        this._navigationRuntime.orbitMode = this._orbitMode;
        this._navigationRuntime.orbitInclination = this._orbitInclination;
        this._navigationRuntime.transferActive = this.transfer.runtime.active;
        this._navigationRuntime.transferProgress = this.transfer.runtime.progress;
        this._navigationRuntime.transferPhase = this.transfer.runtime.phase;
        this._navigationRuntime.currentPlanet = this.planets.currentDefinition.name;
        this._navigationRuntime.nextPlanet = this.planets.nextDefinition.name;
        this._navigationRuntime.flightMode = this.config.flightMode;
        this._navigationRuntime.trajectoryPreview = this._input.isTrajectoryPreviewActive();
        this._navigationRuntime.chaseSpeed = this.chase.runtime.speed;
        this._navigationRuntime.chaseAltitude = this.chase.runtime.altitude;
        this._hud.update(this.game.runtime, this._navigationRuntime);
        this._syncTouchControls();
        this._effectsRenderPass.camera = this.targetCamera;
        super.draw(elapsed, skipAnimation);
    }

    private _syncTouchControls() {
        const extensionState = this._extension?.getTouchControlState?.();
        if (extensionState) {
            this._touchControls.syncCorridor(extensionState);
            return;
        }
        this._touchControls.syncPlanetary({
            status: this.game.runtime.status,
            transferActive: this.transfer.runtime.active,
            flightMode: this.config.flightMode,
            trajectoryPreview: this._input.isTrajectoryPreviewActive(),
            orbitMode: this._orbitMode,
        });
    }

    private _applyCameraInput() {
        if (this.isDevelopmentCameraActive()) return;
        const hasExtensionFrame = this._extension?.getGameplayCameraFrame?.(
            this._cameraInputLookAt,
            this._cameraInputUp,
        ) === true;
        if (!hasExtensionFrame) {
            this._cameraInputLookAt.copy(this._cameraLookAt);
            this._cameraInputUp.copy(this.perspectCamera.up);
        }
        this._cameraInput.apply(this.perspectCamera, this._cameraInputLookAt, this._cameraInputUp);
    }

    private _toggleOrbitMode() {
        if (this.transfer.runtime.active || this.game.runtime.status !== "playing") return;
        this._orbitMode = !this._orbitMode;
    }

    private _syncFlightMode(force: boolean) {
        if (!force && this._lastFlightMode === this.config.flightMode) return;
        this._lastFlightMode = this.config.flightMode;
        this._orbitMode = false;
        this._chasePreview.visible = false;
        this._chasePreviewElapsed = 0;
        this._root.classList.toggle("corn-flight-game-mode-chase", this.config.flightMode === "chase");
        if (
            this.config.flightMode === "chase"
            && !this.transfer.runtime.active
            && this.airplane.parent === this._flightFrame
        ) {
            this.chase.syncFromAirplane(this.airplane, this.planets.currentRadius, this.game.runtime.speed);
        }
    }

    private _updateChaseTrajectoryPreview(delta: number) {
        const visible = this.config.flightMode === "chase"
            && this._input.isTrajectoryPreviewActive()
            && this.game.runtime.status === "playing"
            && !this.transfer.runtime.active;
        this._chasePreview.visible = visible;
        if (this._transferDebug) {
            if (visible) this._transferDebug.visible = false;
            else this._transferDebug.applyVisibility();
        }
        if (!visible) {
            this._chasePreviewElapsed = 0;
            return;
        }
        this._chasePreviewElapsed += delta;
        if (this._chasePreviewElapsed < this.config.chase.previewRefresh) return;
        this._chasePreviewElapsed = 0;
        if (this._buildTransferRoute(false, false)) this._chasePreview.rebuild(this.transfer);
    }

    private _tryStartTransfer(debugPreview = false) {
        const developmentPreview = debugPreview && this.game.runtime.status !== "playing";
        if (
            this.transfer.runtime.active
            || (this.game.runtime.status !== "playing" && !developmentPreview)
            || (developmentPreview && !this.config.debug.transferDevelopment)
            || !this.config.transfer.enabled
        ) return;
        if (developmentPreview) this._resetDebugAirplaneToCurrent();
        this._debugScrubActive = false;
        const started = this._buildTransferRoute(true);
        if (!started) return;
        this._debugTransferPreview = developmentPreview;
        this.mainGroup.attach(this.airplane);
        this._orbitMode = false;
        this._chasePreview.visible = false;
    }

    private _buildTransferRoute(activate: boolean, rebuildDevelopmentDebug = true) {
        this.mainGroup.updateMatrixWorld(true);
        this.airplane.getWorldPosition(this._planeWorldPosition);
        this._departureNormal.copy(this._planeWorldPosition).sub(this.planets.currentCenter).normalize();
        this._flightFrame.getWorldQuaternion(this._flightFrameQuaternion);
        this._orbitNormal.set(0, 0, -1).applyQuaternion(this._flightFrameQuaternion).normalize();
        this._departureForward.crossVectors(this._orbitNormal, this._departureNormal).normalize();
        this.airplane.getWorldQuaternion(this._planeQuaternion);
        this._planeForward.set(1, 0, 0).applyQuaternion(this._planeQuaternion).normalize();
        if (this._departureForward.dot(this._planeForward) < 0) this._departureForward.negate();
        const entryFrame = this.planets.getEntryFrame(this.config.airplane.defaultHeight);
        const orbitScale = this.config.flightMode === "chase"
            ? this.config.chase.orbitSpeedScale
            : 0.22;
        const angularSpeed = Math.max(
            this.config.flightMode === "chase" ? this.config.chase.minSpeed : this.config.gameplay.baseSpeed,
            this.config.flightMode === "chase" ? this.chase.runtime.speed : this.game.runtime.speed,
        ) * orbitScale;
        const departureSpeed = angularSpeed * this._planeWorldPosition.distanceTo(this.planets.currentCenter);
        const arrivalSpeed = angularSpeed * (this.planets.nextRadius + this.config.airplane.defaultHeight);
        const build = activate ? this.transfer.start.bind(this.transfer) : this.transfer.prepare.bind(this.transfer);
        const built = build(
            this.airplane,
            this.planets.currentCenter,
            this.planets.currentRadius,
            this.planets.nextCenter,
            this.planets.nextRadius,
            entryFrame,
            this._departureForward,
            departureSpeed,
            arrivalSpeed,
        );
        if (!built) return false;

        if (this.config.flightMode === "chase") {
            this._chaseCamera.getLandingPose(
                entryFrame.point,
                entryFrame.forward,
                entryFrame.normal,
                {
                    position: this._landingCameraPosition,
                    lookAt: this._landingCameraLookAt,
                    up: this._landingCameraUp,
                    fov: this.config.chase.cameraFov,
                },
            );
        } else {
            this._landingCameraPosition.copy(entryFrame.point)
                .addScaledVector(entryFrame.normal, this.config.camera.followHeight)
                .addScaledVector(entryFrame.right, this.config.camera.followDistance);
            this._landingCameraLookAt.copy(entryFrame.point)
                .addScaledVector(entryFrame.forward, this.config.camera.lookAhead);
            this._landingCameraUp.copy(entryFrame.normal);
        }

        this._cameraDirector.build({
            startPosition: this.perspectCamera.position.clone(),
            startLookAt: this._cameraLookAt.clone(),
            startUp: this.perspectCamera.up.clone(),
            startFov: this.perspectCamera.fov,
            currentCenter: this.planets.currentCenter,
            nextCenter: this.planets.nextCenter,
            currentRadius: this.planets.currentRadius,
            nextRadius: this.planets.nextRadius,
            entryFrame,
            route: this.transfer.getRoutePlan(),
            landingPosition: this._landingCameraPosition,
            landingLookAt: this._landingCameraLookAt,
            landingUp: this._landingCameraUp,
            gameplayFov: this.config.flightMode === "chase" ? this.config.chase.cameraFov : this.FOV,
        });
        if (rebuildDevelopmentDebug) {
            this._transferDebug?.rebuild(
                this.transfer,
                this._cameraDirector,
                this.planets.currentCenter,
                this.planets.nextCenter,
                this.planets.currentRadius,
                this.planets.nextRadius,
            );
        }
        return true;
    }

    private _prepareTransferDebugRoute() {
        if (!this.config.debug.transferDevelopment || this.transfer.runtime.active) return;
        this._debugScrubActive = false;
        if (this.game.runtime.status !== "playing") this._resetDebugAirplaneToCurrent();
        this._buildTransferRoute(false);
        this._transferDebug?.applyVisibility();
    }

    private _scrubTransferDebug() {
        if (!this.config.debug.transferDevelopment || this.transfer.runtime.active) return;
        this._prepareTransferDebugRoute();
        this.mainGroup.updateMatrixWorld(true);
        if (this.airplane.parent !== this.mainGroup) this.mainGroup.attach(this.airplane);
        const progress = this.config.debug.transferPreviewProgress;
        this.transfer.placeAtRouteProgress(progress, this.airplane);
        this._debugScrubActive = true;
        this.airplane.getWorldPosition(this._planeWorldPosition);
        this.transfer.getTangent(progress, this._transferTangent);
        if (!this.isDevelopmentCameraActive() && this._cameraDirector.built) {
            this._cameraDirector.sample(progress, progress, this._planeWorldPosition, this._transferTangent, this._transferCameraPose);
            this._applyTransferCameraPose();
        }
        this.options.Set(CORN_FLIGHT_PLANETARY_CONFIG_KEY, this.config);
    }

    private _resetDebugAirplaneToCurrent() {
        this._debugScrubActive = false;
        if (this.airplane.parent !== this._flightFrame) this._flightFrame.attach(this.airplane);
        this._flightFrame.position.copy(this.planets.currentCenter);
        this.airplane.setOrbitRadius(this.planets.currentRadius);
        this.airplane.resetPose();
    }

    private _finishTransfer() {
        const entryFrame = this.transfer.getEntryFrame();
        if (!entryFrame) return;
        const previousCurrent = {
            preset: this.config.planets.currentPreset,
            radius: this.config.planets.currentRadius,
            seed: this.config.planets.currentSeed,
        };
        this.config.planets.currentPreset = this.config.planets.nextPreset;
        this.config.planets.currentRadius = this.config.planets.nextRadius;
        this.config.planets.currentSeed = this.config.planets.nextSeed;
        applyCornFlightPlanetGeneratorPreset(this.config, this.config.planets.currentPreset);
        if (this.config.planets.autoGenerateNext) {
            this._generateNextPlanetSettings();
        } else {
            this.config.planets.nextPreset = previousCurrent.preset;
            this.config.planets.nextRadius = previousCurrent.radius;
            this.config.planets.nextSeed = previousCurrent.seed;
        }

        const newNextDefinition = createCornFlightPlanetDefinition(
            this.config.planets.nextPreset,
            this.config.planets.nextRadius,
            this.config.planets.nextSeed,
            this.config.planets.roughness,
            this.config.planets.segments,
            this.config.planets,
            true,
        );
        this.planets.promoteNext(newNextDefinition);
        this._flightFrame.position.copy(this.planets.currentCenter);
        this._flightFrame.quaternion.copy(entryFrame.quaternion);
        this._flightFrame.updateMatrixWorld(true);
        this._flightFrame.attach(this.airplane);
        this.airplane.setOrbitRadius(this.planets.currentRadius);
        this.game.promoteNextPlanet(this.planets.nextPlanet);
        this.game.runtime.status = this._debugTransferPreview ? "ready" : "playing";
        this._orbitInclination = 0;
        this._debugTransferPreview = false;
        this.transfer.reset();
        if (this.config.flightMode === "chase") {
            this.chase.resetAfterLanding(this.game.runtime.speed);
        }
        this.applyConfig(true);
    }

    private _syncPlanetObjects(current: boolean, next: boolean, resetFlight: boolean) {
        const previousRadius = this.planets.currentRadius;
        normalizeCornFlightConfig(this.config);
        this.planets.sync(this.config, current, next);
        this.game.bindPlanets(this.planets.currentPlanet, this.planets.nextPlanet);
        if (current && resetFlight) {
            this.transfer.reset();
            if (this.airplane.parent !== this._flightFrame) this._flightFrame.attach(this.airplane);
            this._flightFrame.position.copy(this.planets.currentCenter);
            this._flightFrame.quaternion.identity();
            this._orbitInclination = 0;
            this._orbitMode = false;
            this.airplane.setOrbitRadius(this.planets.currentRadius);
            this.airplane.resetPose();
            this.chase.resetAfterLanding(this.game.runtime.speed);
            const status = this.game.runtime.status === "ready" ? "ready" : "playing";
            this.game.reset(status);
        } else if (current) {
            this._flightFrame.position.copy(this.planets.currentCenter);
            this.airplane.setOrbitRadius(this.planets.currentRadius);
            if (this.airplane.parent === this._flightFrame && !this.transfer.runtime.active) {
                this.airplane.position.y += this.planets.currentRadius - previousRadius;
            }
        }
        this.applyConfig(true);
        if (this.config.debug.transferDevelopment && !this.transfer.runtime.active) {
            this._prepareTransferDebugRoute();
        }
    }

    private _schedulePlanetSync(current: boolean, next: boolean) {
        this._pendingPlanetSyncCurrent ||= current;
        this._pendingPlanetSyncNext ||= next;
        if (this._planetSyncTimer !== null) window.clearTimeout(this._planetSyncTimer);
        this._planetSyncTimer = window.setTimeout(() => {
            const syncCurrent = this._pendingPlanetSyncCurrent;
            const syncNext = this._pendingPlanetSyncNext;
            this._pendingPlanetSyncCurrent = false;
            this._pendingPlanetSyncNext = false;
            this._planetSyncTimer = null;
            this._syncPlanetObjects(syncCurrent, syncNext, false);
        }, 80);
    }

    private _generateNextPlanetSettings() {
        const presets: CornFlightPlanetPreset[] = ["reference", "sand", "earth", "night", "neon", "ice"];
        const currentIndex = presets.indexOf(this.config.planets.currentPreset);
        this.config.planets.nextPreset = presets[(currentIndex + 1) % presets.length];
        this.config.planets.nextSeed = this._nextSeed(this.config.planets.nextSeed);
        const unit = this.config.planets.nextSeed / 99999999;
        const min = this.config.planets.randomRadiusMin;
        const max = Math.max(min, this.config.planets.randomRadiusMax);
        this.config.planets.nextRadius = Math.round((min + (max - min) * unit) / 10) * 10;
    }

    private _nextSeed(seed: number) {
        return ((Math.round(seed) * 1664525 + 1013904223) >>> 0) % 99999998 + 1;
    }

    private _updateCamera(delta: number) {
        if (this.isDevelopmentCameraActive()) return;
        this.airplane.getWorldPosition(this._planeWorldPosition);
        this.airplane.getWorldQuaternion(this._planeQuaternion);
        this._planeForward.set(1, 0, 0).applyQuaternion(this._planeQuaternion).normalize();
        if (this.transfer.runtime.active && this._cameraDirector.built) {
            this.transfer.getTangent(this.transfer.runtime.routeProgress, this._transferTangent);
            this._cameraDirector.sample(
                this.transfer.runtime.progress,
                this.transfer.runtime.routeProgress,
                this._planeWorldPosition,
                this._transferTangent,
                this._transferCameraPose,
            );
            this._applyTransferCameraPose();
            return;
        }

        this._planetRadial.copy(this._planeWorldPosition).sub(this.planets.currentCenter).normalize();
        this._cameraUpTarget.copy(this._planetRadial);
        this._planeForward.addScaledVector(
            this._planetRadial,
            -this._planeForward.dot(this._planetRadial),
        ).normalize();
        if (this.config.flightMode === "chase") {
            this._chaseCamera.update(
                delta,
                this.perspectCamera,
                this._planeWorldPosition,
                this._planeForward,
                this._planetRadial,
            );
            this._cameraLookAt.copy(this._planeWorldPosition)
                .addScaledVector(this._planeForward, this.config.chase.cameraLookAhead);
            return;
        }
        this._cameraSide.crossVectors(this._planeForward, this._planetRadial).normalize();
        this._cameraDesired.copy(this._planeWorldPosition)
            .addScaledVector(this._planetRadial, this.config.camera.followHeight)
            .addScaledVector(this._cameraSide, this.config.camera.followDistance);
        this._cameraLookAt.copy(this._planeWorldPosition)
            .addScaledVector(this._planeForward, this.config.camera.lookAhead);
        const response = delta > 0 ? 1 - Math.exp(-this.config.camera.damping * delta) : 1;
        this.perspectCamera.position.lerp(this._cameraDesired, response);
        this.perspectCamera.up.lerp(this._cameraUpTarget, response).normalize();
        this.perspectCamera.lookAt(this._cameraLookAt);
        if (Math.abs(this.perspectCamera.fov - this.FOV) > 0.01) {
            this.perspectCamera.fov = THREE.MathUtils.lerp(this.perspectCamera.fov, this.FOV, response);
            this.perspectCamera.updateProjectionMatrix();
        }
    }

    private _applyTransferCameraPose() {
        const pose = this._transferCameraPose;
        this.perspectCamera.position.copy(pose.position);
        this.perspectCamera.up.copy(pose.up);
        this._cameraLookAt.copy(pose.lookAt);
        this.perspectCamera.lookAt(pose.lookAt);
        if (Math.abs(this.perspectCamera.fov - pose.fov) > 0.001) {
            this.perspectCamera.fov = pose.fov;
            this.perspectCamera.updateProjectionMatrix();
        }
    }

    protected override getDevelopmentCameraAnchor(out: THREE.Vector3) {
        if (this._extension?.getDevelopmentCameraAnchor?.(out)) return true;
        this.airplane.getWorldPosition(out);
        return true;
    }

    protected override getDevelopmentCameraUp(out: THREE.Vector3) {
        if (this._extension?.getDevelopmentCameraUp?.(out)) return true;
        if (this.transfer.runtime.active || this._debugScrubActive) {
            const progress = this.transfer.runtime.active
                ? this.transfer.runtime.routeProgress
                : this.config.debug.transferPreviewProgress;
            this.transfer.getUp(progress, out);
            return true;
        }
        this.airplane.getWorldPosition(out).sub(this.planets.currentCenter);
        if (out.lengthSq() < 0.0001) return false;
        out.normalize();
        return true;
    }

    protected override getDevelopmentCameraResetDistance() {
        const extensionDistance = Number(this._extension?.getDevelopmentCameraResetDistance?.());
        if (extensionDistance > 0) return extensionDistance;
        const distance = this.config.flightMode === "chase"
            ? this.config.chase.cameraDistance
            : this.config.camera.followDistance;
        return Math.max(1, Number(distance) || 1);
    }

    protected override onDevelopmentCameraInputCaptureChange(captured: boolean) {
        const blocked = captured || this.isGameplayInputBlocked();
        this._input.setBlocked(blocked);
        this._touchControls.setInputEnabled(!blocked);
        this._extension?.onDevelopmentCameraInputCaptureChange?.(captured);
    }

    protected override handoffDevelopmentCameraToGameplay(camera: THREE.Camera, orbitTarget: THREE.Vector3 | null) {
        return this._extension?.handoffDevelopmentCameraToGameplay?.(camera, orbitTarget) === true;
    }

    setGameplayInputBlocked(blocked: boolean) {
        this._gameplayInputBlocked = blocked === true;
        const inputBlocked = this.isGameplayInputBlocked();
        this._input.setBlocked(inputBlocked);
        this._touchControls.setInputEnabled(!inputBlocked);
    }

    isGameplayInputBlocked() {
        return this._gameplayInputBlocked
            || this.isEditorDevelopmentCameraInputCaptured()
            || (this._extension === null && this.config.input.source === "disabled");
    }

    isEditorDevelopmentCameraActive() {
        return this.isDevelopmentCameraActive();
    }

    isEditorDevelopmentCameraInputCaptured() {
        const config = this.options.base.developmentCamera;
        return config.enabled === true && config.captureInput === true;
    }

    setEditorHudVisible(visible: boolean) {
        this._hud.root.hidden = !visible;
        this._hud.root.setAttribute("aria-hidden", visible ? "false" : "true");
    }

    syncEditorPlanets(current: boolean, next: boolean, resetFlight = false) {
        this._syncPlanetObjects(current, next, resetFlight);
    }

    scheduleEditorPlanetSync(current: boolean, next: boolean) {
        this._schedulePlanetSync(current, next);
    }

    applyEditorEnvironmentBlend(progress: number) {
        this._applyEnvironmentBlend(progress);
    }

    promoteEditorPlanetCluster(generateNext = true) {
        const previousCurrent = {
            preset: this.config.planets.currentPreset,
            radius: this.config.planets.currentRadius,
            seed: this.config.planets.currentSeed,
        };
        this.config.planets.currentPreset = this.config.planets.nextPreset;
        this.config.planets.currentRadius = this.config.planets.nextRadius;
        this.config.planets.currentSeed = this.config.planets.nextSeed;
        applyCornFlightPlanetGeneratorPreset(this.config, this.config.planets.currentPreset);
        if (generateNext || this.config.planets.autoGenerateNext) {
            this._generateNextPlanetSettings();
        } else {
            this.config.planets.nextPreset = previousCurrent.preset;
            this.config.planets.nextRadius = previousCurrent.radius;
            this.config.planets.nextSeed = previousCurrent.seed;
        }
        const newNextDefinition = createCornFlightPlanetDefinition(
            this.config.planets.nextPreset,
            this.config.planets.nextRadius,
            this.config.planets.nextSeed,
            this.config.planets.roughness,
            this.config.planets.segments,
            this.config.planets,
            true,
        );
        this.planets.promoteNext(newNextDefinition);
        this.game.promoteNextPlanet(this.planets.nextPlanet);
        this._navigationRuntime.currentPlanet = this.planets.currentDefinition.name;
        this._navigationRuntime.nextPlanet = this.planets.nextDefinition.name;
        this.applyConfig(true);
    }

    private _applyEnvironmentBlend(progress: number) {
        const current = this.planets.currentDefinition.palette;
        const next = this.planets.nextDefinition.palette;
        const currentDark = ["night", "neon"].includes(this.planets.currentDefinition.preset);
        const nextDark = ["night", "neon"].includes(this.planets.nextDefinition.preset);
        const mix = THREE.MathUtils.clamp(progress, 0, 1);
        const color = (from: string, to: string) => {
            this._environmentA.set(from);
            this._environmentB.set(to);
            return `#${this._environmentMix.copy(this._environmentA).lerp(this._environmentB, mix).getHexString()}`;
        };
        this._root.style.setProperty("--corn-flight-sky-top", color(current.skyTop, next.skyTop));
        this._root.style.setProperty("--corn-flight-sky-bottom", color(current.skyBottom, next.skyBottom));
        this._root.style.setProperty("--corn-flight-ui-main", color(
            currentDark ? this.config.palette.white : this.config.palette.brown,
            nextDark ? this.config.palette.white : this.config.palette.brown,
        ));
        this._root.style.setProperty("--corn-flight-ui-accent", this.config.palette.red);
        this._root.style.setProperty("--corn-flight-ui-energy", color(
            currentDark ? current.atmosphere : this.config.palette.blue,
            nextDark ? next.atmosphere : this.config.palette.blue,
        ));
        this._root.style.setProperty("--corn-flight-ui-soft", color(
            currentDark ? current.surface : this.config.palette.yellow,
            nextDark ? next.surface : this.config.palette.yellow,
        ));
        this._hemisphere.color.set(color(current.skyTop, next.skyTop));
        this._hemisphere.groundColor.set(color(current.surfaceDark, next.surfaceDark));
        const fog = this.scene.fog as THREE.Fog;
        fog.color.set(color(current.fog, next.fog));
        const cinematicAmount = this.transfer.runtime.active ? Math.sin(progress * Math.PI) : 0;
        const planetDistance = this.planets.currentCenter.distanceTo(this.planets.nextCenter);
        fog.near = THREE.MathUtils.lerp(this.config.scene.fogNear, Math.min(this.config.scene.fogNear, 80), cinematicAmount);
        fog.far = THREE.MathUtils.lerp(
            this.config.scene.fogFar,
            Math.max(this.config.scene.fogFar, planetDistance * 2.35),
            cinematicAmount,
        );
    }

    override dispose() {
        if (this._planetSyncTimer !== null) window.clearTimeout(this._planetSyncTimer);
        this._extension?.dispose?.();
        this._postEffects.dispose();
        this._cameraInput.reset(this.perspectCamera);
        this._touchControls.dispose();
        this._input.dispose();
        this._transferDebug?.dispose();
        this._chasePreview.dispose();
        this._hud.dispose();
        this.airplane.dispose();
        this.game.dispose();
        this.planets.dispose();
        this._root.classList.remove("corn-flight-root");
        this._root.classList.remove(this._variantClassName);
        this._root.classList.remove(`corn-flight-mode-${this._mode}`);
        this._root.classList.remove("corn-flight-game-mode-chase");
        this._root.style.removeProperty("--corn-flight-sky-top");
        this._root.style.removeProperty("--corn-flight-sky-bottom");
        this._root.style.removeProperty("--corn-flight-ui-main");
        this._root.style.removeProperty("--corn-flight-ui-accent");
        this._root.style.removeProperty("--corn-flight-ui-energy");
        this._root.style.removeProperty("--corn-flight-ui-soft");
        this._paneWrapper?.classList.remove("corn-flight-pane");
        this._paneWrapper = null;
        super.dispose();
    }
}
