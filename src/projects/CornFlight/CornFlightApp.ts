import * as THREE from "three";
import { BaseApp } from "../../base/BaseApp";
import { addConfigDescriptionList, addConfigResetButton } from "../../base/tweakpane/TweakpaneTools";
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
    CURRENT_PLANET_INFO,
    DEBUG_INFO,
    GAMEPLAY_INFO,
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
import { CornFlightTransferController } from "./Gameplay/CornFlightTransferController";

const CONFIG_KEY = "corn_flight_planetary_config_v2";

export type CornFlightMode = "main" | "lab";

const initCornFlightOptions = (mode: CornFlightMode): typeof BaseOptions => (
    mode === "lab" ? CornFlightLabOptions.init() : CornFlightOptions.init()
) as unknown as typeof BaseOptions;

export type CornFlightAppParams = {
    mode?: CornFlightMode;
};

export default class CornFlightApp extends BaseApp {
    readonly config: CornFlightConfig;
    readonly airplane: CornFlightAirplane;
    readonly game: CornFlightGame;
    readonly planets: CornFlightPlanetSystem;
    readonly transfer: CornFlightTransferController;

    private readonly _mode: CornFlightMode;
    private readonly _root: HTMLElement;
    private readonly _hud: CornFlightHud;
    private readonly _input: CornFlightInputController;
    private readonly _flightFrame = new THREE.Group();
    private readonly _axes = new THREE.AxesHelper(250);
    private readonly _ambient: THREE.AmbientLight;
    private readonly _hemisphere: THREE.HemisphereLight;
    private readonly _sun: THREE.DirectionalLight;
    private readonly _flightRuntime: CornFlightFlightRuntime = {
        inputX: 0,
        inputY: 0,
        targetY: 0,
        responseError: 0,
    };
    private readonly _frameRuntime = { fps: 60, frameMs: 16.67 };
    private readonly _planeWorldPosition = new THREE.Vector3();
    private readonly _cameraDesired = new THREE.Vector3();
    private readonly _cameraCinematicDesired = new THREE.Vector3();
    private readonly _cameraLookAt = new THREE.Vector3();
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
    private readonly _transferUp = new THREE.Vector3(0, 1, 0);
    private readonly _routeMidpoint = new THREE.Vector3();
    private readonly _routeDirection = new THREE.Vector3(1, 0, 0);
    private readonly _routeSide = new THREE.Vector3(0, 0, 1);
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
    };
    private _orbitMode = false;
    private _orbitInclination = 0;
    private _smoothedFrameMs = 16.67;
    private _paneWrapper: HTMLElement | null = null;
    private _planetSyncTimer: number | null = null;
    private _pendingPlanetSyncCurrent = false;
    private _pendingPlanetSyncNext = false;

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
            options: initCornFlightOptions(params.mode ?? "main"),
            processLoader: loaderCb ?? (() => undefined),
            antialias: true,
            alpha: true,
        });
        this._mode = params.mode ?? "main";
        this._root = divRoot;
        this.keyboard.controlEnabled = false;
        this._root.classList.add("corn-flight-root", "corn-flight-variant-planetary", `corn-flight-mode-${this._mode}`);
        const paneWrapper = this.options.gui?.element?.parentElement;
        this._paneWrapper = paneWrapper instanceof HTMLElement ? paneWrapper : null;
        this._paneWrapper?.classList.add("corn-flight-pane");
        (this.canvas as HTMLElement).style.touchAction = "none";
        (this.canvas as HTMLElement).tabIndex = 0;

        this.config = normalizeCornFlightConfig(this.options.Get(CONFIG_KEY, createCornFlightDefaults()));
        this.options.Set(CONFIG_KEY, this.config);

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
        this.scene.add(this._hemisphere, this._ambient, this._sun, this._axes);

        this.airplane = new CornFlightAirplane(this.config);
        this.game = new CornFlightGame(this.config);
        this.planets = new CornFlightPlanetSystem(this.config);
        this.transfer = new CornFlightTransferController(this.config);
        this._input = new CornFlightInputController(this._root, this.config);
        this._flightFrame.name = "corn-flight-orbit-frame";
        this.airplane.setOrbitRadius(this.planets.currentRadius);
        this.airplane.resetPose();
        this._flightFrame.position.copy(this.planets.currentCenter);
        this._flightFrame.add(this.airplane);
        this.mainGroup.add(this.planets, this.game, this._flightFrame);
        this.game.bindPlanets(this.planets.currentPlanet, this.planets.nextPlanet);

        this._hud = new CornFlightHud(
            this._root,
            () => this.game.start(),
            () => {
                this.airplane.resetPose();
                this.game.reset("playing");
            },
            () => this._input.requestJump(),
            () => this._input.requestOrbitToggle(),
        );
        this.applyConfig(false);
        this.startDraw();
        loaderCb?.(true, 1, canvas);
    }

    override initGUI() {
        const gui = this.options.gui;
        const save = () => this.applyConfig(true);
        const updateCurrentPlanet = () => {
            this.options.Set(CONFIG_KEY, this.config);
            this._schedulePlanetSync(true, false);
        };
        const updateNextPlanet = () => {
            this.options.Set(CONFIG_KEY, this.config);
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

        const project = this.getProjectSettingsGroup(true);
        addConfigDescriptionList({ folder: project, items: PROJECT_INFO });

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
        resetGroup(transfer, this.config.transfer, () => createCornFlightDefaults().transfer, () => {
            this.planets.layout(this.config.transfer.distance);
        });
        transfer.addInput(this.config.transfer, "enabled").on("change", save);
        transfer.addInput(this.config.transfer, "distance", { min: 600, max: 8000, step: 25 }).on("change", () => {
            this.planets.layout(this.config.transfer.distance);
            save();
        });
        transfer.addInput(this.config.transfer, "duration", { min: 1.5, max: 12, step: 0.1 }).on("change", save);
        transfer.addInput(this.config.transfer, "arcHeight", { label: "arc height", min: 0, max: 3000, step: 10 }).on("change", save);
        transfer.addInput(this.config.transfer, "lateralArc", { label: "lateral arc", min: -2000, max: 2000, step: 10 }).on("change", save);
        transfer.addInput(this.config.transfer, "takeoffBank", { label: "bank", min: 0, max: 1.2, step: 0.01 }).on("change", save);
        transfer.addButton({ title: "Fly to next planet" }).on("click", () => this._input.requestJump());

        const input = project.addFolder({ title: "Input", expanded: false });
        addConfigDescriptionList({ folder: input, items: INPUT_INFO });
        resetGroup(input, this.config.input, () => createCornFlightDefaults().input);
        input.addInput(this.config.input, "keyboardSensitivity", { label: "keyboard", min: 0.1, max: 3, step: 0.05 }).on("change", save);
        input.addInput(this.config.input, "keyboardPressDuration", { label: "press duration", min: 0.05, max: 2.5, step: 0.01 }).on("change", save);
        input.addInput(this.config.input, "keyboardReleaseDuration", { label: "release duration", min: 0.05, max: 3, step: 0.01 }).on("change", save);
        input.addInput(this.config.input, "pointerSensitivity", { label: "pointer", min: 0.1, max: 3, step: 0.05 }).on("change", save);
        input.addInput(this.config.input, "doubleTapDelay", { label: "tap delay ms", min: 120, max: 500, step: 5 }).on("change", save);
        input.addInput(this.config.input, "doubleTapDistance", { label: "tap distance", min: 8, max: 120, step: 1 }).on("change", save);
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
        debug.addInput(this.config.debug, "showAxes", { label: "axes" }).on("change", save);
        debug.addInput(this.config.debug, "wireframe").on("change", save);
        debug.addInput(this.config.debug, "showCollisionRadii", { label: "collision radii" }).on("change", save);

        if (this._mode === "lab") {
            const runtime = gui.addFolder({ title: "Lab Tools", expanded: false });
            runtime.addButton({ title: "copy JSON" }).on("click", () => {
                const value = this.options.getSaves();
                console.log("[CornFlight Lab]", value);
                navigator.clipboard?.writeText(value);
            });
        }
    }

    applyConfig(save = true) {
        normalizeCornFlightConfig(this.config);
        if (save) this.options.Set(CONFIG_KEY, this.config);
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
        this._axes.visible = this.config.debug.showAxes;
        this.airplane.applyConfig(this.config);
        this.game.applyConfig(this.config);
        this.planets.setWireframe(this.config.debug.wireframe);
        this._navigationRuntime.currentPlanet = this.planets.currentDefinition.name;
        this._navigationRuntime.nextPlanet = this.planets.nextDefinition.name;
    }

    override draw(elapsed = 0, skipAnimation = false) {
        const delta = Math.min(0.05, Math.max(0, this.delta));
        const axes = this._input.update(delta);
        if (this._input.consumeOrbitToggle()) this._toggleOrbitMode();
        if (this._input.consumeJump()) this._tryStartTransfer();

        if (!this.config.debug.paused && delta > 0) {
            if (this.transfer.runtime.active) {
                if (this.transfer.update(delta, this.airplane)) this._finishTransfer();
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
        this._applyEnvironmentBlend(this.transfer.runtime.active ? this.transfer.runtime.progress : 0);
        this._updateCamera(delta);
        const frameMs = delta > 0 ? delta * 1000 : this._smoothedFrameMs;
        this._smoothedFrameMs += (frameMs - this._smoothedFrameMs) * 0.12;
        this._frameRuntime.frameMs = this._smoothedFrameMs;
        this._frameRuntime.fps = 1000 / Math.max(0.001, this._smoothedFrameMs);
        this._navigationRuntime.orbitMode = this._orbitMode;
        this._navigationRuntime.orbitInclination = this._orbitInclination;
        this._navigationRuntime.transferActive = this.transfer.runtime.active;
        this._navigationRuntime.transferProgress = this.transfer.runtime.progress;
        this._navigationRuntime.transferPhase = this.transfer.runtime.phase;
        this._navigationRuntime.currentPlanet = this.planets.currentDefinition.name;
        this._navigationRuntime.nextPlanet = this.planets.nextDefinition.name;
        this._hud.update(this.game.runtime, this._navigationRuntime);
        super.draw(elapsed, skipAnimation);
    }

    private _toggleOrbitMode() {
        if (this.transfer.runtime.active || this.game.runtime.status !== "playing") return;
        this._orbitMode = !this._orbitMode;
    }

    private _tryStartTransfer() {
        if (
            this.transfer.runtime.active
            || this.game.runtime.status !== "playing"
            || !this.config.transfer.enabled
        ) return;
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
        const started = this.transfer.start(
            this.airplane,
            this.planets.currentCenter,
            entryFrame,
            this._departureForward,
        );
        if (!started) return;
        this.mainGroup.attach(this.airplane);
        this._orbitMode = false;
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
        this.game.runtime.status = "playing";
        this._orbitInclination = 0;
        this.transfer.reset();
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
        this.airplane.getWorldPosition(this._planeWorldPosition);
        this.airplane.getWorldQuaternion(this._planeQuaternion);
        this._planeForward.set(1, 0, 0).applyQuaternion(this._planeQuaternion).normalize();
        const transferWave = this.transfer.runtime.active
            ? Math.sin(this.transfer.runtime.progress * Math.PI)
            : 0;
        const transferAmount = transferWave * transferWave;
        if (this.transfer.runtime.active) {
            const progress = this.transfer.runtime.progress;
            this.transfer.getTangent(progress, this._transferTangent);
            this.transfer.getUp(progress, this._transferUp);
            this._cameraUpTarget.copy(this._transferUp);
            this._cameraSide.crossVectors(this._transferTangent, this._transferUp).normalize();
            const planetDistance = this.planets.currentCenter.distanceTo(this.planets.nextCenter);
            const maxPlanetRadius = Math.max(this.planets.currentRadius, this.planets.nextRadius);
            this._routeMidpoint.copy(this.planets.currentCenter).lerp(this.planets.nextCenter, 0.5);
            this._routeDirection.copy(this.planets.nextCenter).sub(this.planets.currentCenter).normalize();
            this._routeSide.crossVectors(this._routeDirection, this._transferUp).normalize();
            if (this._routeSide.lengthSq() < 0.0001) this._routeSide.copy(this._cameraSide);
            this._cameraDesired.copy(this._planeWorldPosition)
                .addScaledVector(this._transferUp, this.config.camera.followHeight)
                .addScaledVector(this._cameraSide, this.config.camera.followDistance);
            this._cameraCinematicDesired.copy(this._routeMidpoint)
                .addScaledVector(this._transferUp, this.config.camera.followHeight + maxPlanetRadius * 0.38)
                .addScaledVector(this._routeSide, planetDistance * 0.9 + maxPlanetRadius * 1.25);
            this._cameraDesired.lerp(this._cameraCinematicDesired, transferAmount);
            this._cameraLookAt.copy(this._planeWorldPosition)
                .addScaledVector(this._transferTangent, this.config.camera.lookAhead * (1 - transferAmount * 0.72));
        } else {
            this._planetRadial.copy(this._planeWorldPosition).sub(this.planets.currentCenter).normalize();
            this._cameraUpTarget.copy(this._planetRadial);
            this._planeForward.addScaledVector(
                this._planetRadial,
                -this._planeForward.dot(this._planetRadial),
            ).normalize();
            this._cameraSide.crossVectors(this._planeForward, this._planetRadial).normalize();
            this._cameraDesired.copy(this._planeWorldPosition)
                .addScaledVector(this._planetRadial, this.config.camera.followHeight)
                .addScaledVector(this._cameraSide, this.config.camera.followDistance);
            this._cameraLookAt.copy(this._planeWorldPosition)
                .addScaledVector(this._planeForward, this.config.camera.lookAhead);
        }
        const landingSettle = this.transfer.runtime.active
            ? THREE.MathUtils.smootherstep(this.transfer.runtime.progress, 0.72, 1)
            : 0;
        const cameraDamping = this.config.camera.damping * (1 + landingSettle * 3.2);
        const response = delta > 0 ? 1 - Math.exp(-cameraDamping * delta) : 1;
        this.perspectCamera.position.lerp(this._cameraDesired, response);
        this.perspectCamera.up.lerp(this._cameraUpTarget, response).normalize();
        this.perspectCamera.lookAt(this._cameraLookAt);
        const targetFov = THREE.MathUtils.lerp(this.FOV, this.config.camera.cinematicFov, transferAmount);
        if (Math.abs(this.perspectCamera.fov - targetFov) > 0.01) {
            this.perspectCamera.fov = targetFov;
            this.perspectCamera.updateProjectionMatrix();
        }
    }

    private _applyEnvironmentBlend(progress: number) {
        const current = this.planets.currentDefinition.palette;
        const next = this.planets.nextDefinition.palette;
        const mix = THREE.MathUtils.smootherstep(THREE.MathUtils.clamp(progress, 0, 1), 0, 1);
        const color = (from: string, to: string) => {
            this._environmentA.set(from);
            this._environmentB.set(to);
            return `#${this._environmentMix.copy(this._environmentA).lerp(this._environmentB, mix).getHexString()}`;
        };
        this._root.style.setProperty("--corn-flight-sky-top", color(current.skyTop, next.skyTop));
        this._root.style.setProperty("--corn-flight-sky-bottom", color(current.skyBottom, next.skyBottom));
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
        this._input.dispose();
        this._hud.dispose();
        this.airplane.dispose();
        this.game.dispose();
        this.planets.dispose();
        this._root.classList.remove("corn-flight-root");
        this._root.classList.remove("corn-flight-variant-planetary");
        this._root.classList.remove(`corn-flight-mode-${this._mode}`);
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
