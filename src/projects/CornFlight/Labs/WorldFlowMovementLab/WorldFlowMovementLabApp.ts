import * as THREE from "three";

import { BaseApp } from "../../../../base/BaseApp";
import BaseOptions from "../../../../base/BaseOptions";
import { WorldFlowMotionState } from "../../../../base/world-flow";
import type { AppInputSnapshot } from "../../../../base/input/AppInputRouter";
import { TimelinePlayerUI } from "@soulmine/tp-menu/tweakpane/TimelinePlayerUI";
import {
    MOVEMENT_DOMAIN,
    MovementDomain,
    MovementRouteSample,
    type SphericalSafetyObstacle,
    WORLD_FLOW_FREE_FLIGHT_TARGET_ID,
    type WorldFlowMovementSettingsPatch,
    WorldFlowMovementSimulation,
} from "./Core";
import { WorldFlowMovementCamera, type WorldFlowMovementCameraInput } from "./WorldFlowMovementCamera";
import {
    applyWorldFlowMovementLabConfigPatchInPlace,
    createWorldFlowMovementLabDefaults,
    migrateWorldFlowMovementLabLegacyDefaultsInPlace,
    normalizeWorldFlowMovementLabConfigInPlace,
    resetWorldFlowMovementLabConfigGroupInPlace,
    WORLD_FLOW_MOVEMENT_LAB_CONFIG_KEY,
    type WorldFlowMovementLabConfig,
    type WorldFlowMovementLabConfigGroup,
    type WorldFlowMovementLabConfigPatch,
} from "./WorldFlowMovementLabConfig";
import {
    buildWorldFlowMovementLabGui,
    type WorldFlowMovementLabGuiOwner,
} from "./WorldFlowMovementLabGui";
import { WorldFlowMovementInput,
    WORLD_FLOW_ACTION_AIM,
    WORLD_FLOW_ACTION_CYCLE_TARGET,
    WORLD_FLOW_ACTION_RESET,
    WORLD_FLOW_ACTION_TOGGLE_SESSION,
} from "./WorldFlowMovementInput";
import { WorldFlowMovementLabOptions } from "./WorldFlowMovementLabOptions";
import { WorldFlowMovementRouteViewAdapter } from "./WorldFlowMovementRouteViewAdapter";
import { WorldFlowMovementTouchControls } from "./WorldFlowMovementTouchControls";
import {
    WorldFlowMovementView,
    type WorldFlowMovementChunkViewDto,
    type WorldFlowMovementWorldViewDto,
} from "./WorldFlowMovementView";

const AIM_GAMEPLAY_TIME_SCALE = 0.18;
const ACTIVE_CHUNK_RADIUS = 1;
const TARGET_ASTEROID_LIMIT = 8;
const PLANET_COLORS = ["#69b7ff", "#78d6a4", "#ffd166", "#d897ff"] as const;
const CAMERA_PLANET_CLEARANCE = 24;

const WORLD_FLOW_SESSION_MODE = Object.freeze({
    PLAY: "PLAY" as const,
    EDITOR: "EDITOR" as const,
});
type WorldFlowSessionMode = typeof WORLD_FLOW_SESSION_MODE[keyof typeof WORLD_FLOW_SESSION_MODE];

type RuntimeTimelineModel = {
    enable: boolean;
    paused: boolean;
    current_t: number;
    seek_t: number;
    time_scale: number;
    ui_enable: boolean;
    ui_seek_min: number;
    ui_seek_max: number;
    ui_scrub_step: number;
};

type WorldFlowLabDiagnostics = {
    readonly kind: "world-flow-movement-lab";
    getSnapshot(): Record<string, unknown>;
};

function cloneConfig(config: WorldFlowMovementLabConfig) {
    return JSON.parse(JSON.stringify(config));
}

function prepareWorldFlowMovementOptions() {
    return WorldFlowMovementLabOptions.init() as unknown as typeof BaseOptions;
}

/** Main owner of one loop, one input sample, one hero state and one camera spring. */
export class WorldFlowMovementLabApp extends BaseApp implements WorldFlowMovementLabGuiOwner {
    readonly config: WorldFlowMovementLabConfig;
    readonly simulation: WorldFlowMovementSimulation;

    private readonly _root: HTMLElement;
    private readonly _view = new WorldFlowMovementView();
    private readonly _cameraDirector = new WorldFlowMovementCamera();
    private readonly _cameraObstacles: SphericalSafetyObstacle[] = [];
    private readonly _desktopInput: WorldFlowMovementInput;
    private readonly _touchControls: WorldFlowMovementTouchControls;
    private readonly _activeRouteView = new WorldFlowMovementRouteViewAdapter();
    private readonly _candidateRouteView = new WorldFlowMovementRouteViewAdapter();
    private readonly _cameraInput: WorldFlowMovementCameraInput = {
        position: new THREE.Vector3(),
        tangent: new THREE.Vector3(0, 0, 1),
        up: new THREE.Vector3(0, 1, 0),
        right: new THREE.Vector3(1, 0, 0),
        targetPosition: null,
        aimBlend: 0,
        orbitYaw: 0,
        orbitPitch: 0,
        obstacles: [],
        collisionClearance: CAMERA_PLANET_CLEARANCE,
    };
    private readonly _targetPosition = new THREE.Vector3();
    private readonly _previewState = new WorldFlowMotionState();
    private readonly _timelineSample = new MovementRouteSample();
    private readonly _timelineModel: RuntimeTimelineModel = {
        enable: true,
        paused: false,
        current_t: 0,
        seek_t: 0,
        time_scale: 1,
        ui_enable: true,
        ui_seek_min: 0,
        ui_seek_max: 1,
        ui_scrub_step: 1 / 60,
    };
    private readonly _timeline: TimelinePlayerUI;
    private readonly _modeElement: HTMLElement | null;
    private readonly _targetElement: HTMLElement | null;
    private readonly _boostElement: HTMLElement | null;
    private readonly _sessionElement: HTMLElement | null;
    private readonly _sessionToggleButton: HTMLButtonElement | null;
    private readonly _restartButton: HTMLButtonElement | null;
    private readonly _spaceTargetButton: HTMLButtonElement | null;
    private readonly _diagnostics: WorldFlowLabDiagnostics;
    private readonly _releaseRuntimeAdapter: () => void;
    private _lastAimPressId = 0;
    private _lastAimReleaseId = 0;
    private _lastCyclePressId = 0;
    private _lastResetPressId = 0;
    private _lastSessionTogglePressId = 0;
    private _activeChunkSignature = "";
    private _worldView: WorldFlowMovementWorldViewDto | null = null;
    private _displayedState: Readonly<WorldFlowMotionState> | null = null;
    private _acceptedAimHold = false;
    private _gameplayInputEnabled = true;
    private _developmentCameraWasActive = false;
    private _cameraOrbitYaw = 0;
    private _cameraOrbitPitch = 0;
    private _labDisposed = false;
    private _sessionMode: WorldFlowSessionMode = WORLD_FLOW_SESSION_MODE.PLAY;
    private _restoreDevelopmentCameraOnEditor = false;
    private readonly _onSessionToggleClick = () => this.toggleSessionMode();
    private readonly _onRestartClick = () => this.restartGame();
    private readonly _onSpaceTargetClick = () => this.selectFreeFlight();
    private readonly _onInputNeutralize = () => {
        this._acceptedAimHold = false;
        this.simulation?.cancelAim();
    };
    private readonly _onDocumentVisibility = () => {
        if (document.visibilityState !== "visible") this._onInputNeutralize();
    };

    constructor(root: HTMLElement, canvas: HTMLCanvasElement) {
        super({
            canvas,
            div_click: root,
            options: prepareWorldFlowMovementOptions(),
            processLoader: () => undefined,
            antialias: true,
            alpha: false,
        });
        this._root = root;
        this._root.classList.add("world-flow-movement-lab");
        this._root.dataset.aiming = "false";
        (this.canvas as HTMLElement).style.touchAction = "none";
        (this.canvas as HTMLElement).tabIndex = 0;
        this.keyboard.controlEnabled = false;

        const stored = this.options.Get(
            WORLD_FLOW_MOVEMENT_LAB_CONFIG_KEY,
            createWorldFlowMovementLabDefaults(),
        );
        this.config = migrateWorldFlowMovementLabLegacyDefaultsInPlace(
            normalizeWorldFlowMovementLabConfigInPlace(stored),
        );
        this.options.Set(WORLD_FLOW_MOVEMENT_LAB_CONFIG_KEY, this.config);

        this.scene.background = new THREE.Color("#050914");
        this.webGLRenderer.setClearColor(0x050914, 1);
        this.webGLRenderer.outputColorSpace = THREE.SRGBColorSpace;
        this.perspectCamera.near = 0.5;
        this.perspectCamera.far = Math.max(
            30000,
            this.config.world.bounds.x + this.config.world.bounds.y + this.config.world.bounds.z,
        );
        this.perspectCamera.updateProjectionMatrix();

        this.simulation = new WorldFlowMovementSimulation(this._createSimulationSettings(true));
        this.mainGroup.add(this._view);
        this._rebuildWorldView(true);

        this._desktopInput = new WorldFlowMovementInput(this.inputRouter);
        const paneElement = this.options.gui?.element as HTMLElement | undefined;
        const paneRoot = paneElement?.closest?.(".tp-dfwv") as HTMLElement | null;
        this._touchControls = new WorldFlowMovementTouchControls({
            root: this._root,
            interactionTarget: this.canvas as HTMLElement,
            router: this.inputRouter,
            settings: this.touchControlsSettings,
            paneRoot: paneRoot ?? paneElement?.parentElement ?? null,
        });
        window.addEventListener("blur", this._onInputNeutralize);
        window.addEventListener("pagehide", this._onInputNeutralize);
        document.addEventListener("visibilitychange", this._onDocumentVisibility);

        this._modeElement = this._root.querySelector("[data-world-flow-mode]");
        this._targetElement = this._root.querySelector("[data-world-flow-target]");
        this._boostElement = this._root.querySelector("[data-world-flow-boost]");
        this._sessionElement = this._root.querySelector("[data-world-flow-session]");
        this._sessionToggleButton = this._root.querySelector("[data-world-flow-session-toggle]");
        this._restartButton = this._root.querySelector("[data-world-flow-restart]");
        this._spaceTargetButton = this._root.querySelector("[data-world-flow-space-target]");
        this._sessionToggleButton?.addEventListener("click", this._onSessionToggleClick);
        this._restartButton?.addEventListener("click", this._onRestartClick);
        this._spaceTargetButton?.addEventListener("click", this._onSpaceTargetClick);
        this._root.dataset.sessionMode = this._sessionMode;

        this._timeline = new TimelinePlayerUI(this._timelineModel, {
            onSeek: (seconds) => this._seekTimeline(seconds),
            onSeekDelta: (deltaSeconds) => this._seekTimeline(this._timelineModel.seek_t + deltaSeconds),
            onTogglePause: () => this._toggleTimelinePause(),
        });
        this._timeline.attach(this._root);

        this._releaseRuntimeAdapter = this.registerRuntimeConfigAdapter({
            id: "world-flow-movement-lab",
            storageKey: WORLD_FLOW_MOVEMENT_LAB_CONFIG_KEY,
            target: this.config as unknown as Record<string, any>,
            capabilities: {
                "world.**": { kind: "rebuild", rebuildGroup: "world" },
                "motion.**": "continuous",
                "boost.**": "continuous",
                "route.**": "continuous",
                "camera.**": "continuous",
                "debug.**": "discrete",
            },
            defaultCapability: "unsupported",
            capture: () => cloneConfig(this.config),
            normalize: (value) => normalizeWorldFlowMovementLabConfigInPlace(value),
            serialize: () => cloneConfig(this.config),
            apply: (context) => this._applyRuntimePaths(context.changedPaths, context.rebuildChanged),
            commit: () => (this.options.gui as any)?.refresh?.(),
            rollback: () => {
                normalizeWorldFlowMovementLabConfigInPlace(this.config);
                this._regenerateWorldRuntime();
                (this.options.gui as any)?.refresh?.();
            },
            refreshGui: () => (this.options.gui as any)?.refresh?.(),
        });

        this._diagnostics = {
            kind: "world-flow-movement-lab",
            getSnapshot: () => ({
                ...this.simulation.snapshot,
                cameraRadius: this._cameraDirector.snapshot.radius,
                cameraMaxRadius: this.config.camera.maxHeroRadius,
                sessionMode: this._sessionMode,
                timelinePaused: this._timelineModel.paused,
                chunkSignature: this._activeChunkSignature,
                renderer: {
                    calls: this.webGLRenderer.info.render.calls,
                    triangles: this.webGLRenderer.info.render.triangles,
                    points: this.webGLRenderer.info.render.points,
                    lines: this.webGLRenderer.info.render.lines,
                },
            }),
        };
        (window as any).__THREE_GAME_DIAGNOSTICS__ = this._diagnostics;

        this._syncCameraInput(this.simulation.state);
        this._cameraDirector.reset(
            this._cameraInput,
            this.perspectCamera,
            this.config.camera,
            !this.isDevelopmentCameraActive(),
        );
        this.enterPlayMode();
        this.startDraw();
    }

    override initGUI() {
        buildWorldFlowMovementLabGui(this, this.options.gui);
    }

    override draw(elapsed = 0, skipAnimation = false) {
        const realDelta = THREE.MathUtils.clamp(this.delta, 0, 0.1);
        const playing = this._sessionMode === WORLD_FLOW_SESSION_MODE.PLAY;
        const developmentActive = this.isDevelopmentCameraActive();
        const capturesGameplayInput = developmentActive
            && this.getDevelopmentCameraConfig().captureInput;
        this._setGameplayInputEnabled(
            playing && !capturesGameplayInput && !this._timelineModel.paused,
        );

        this._touchControls.update(
            realDelta,
            this.simulation.aiming,
            this.simulation.snapshot.aimCharge,
            this._targetLabel(this.simulation.selectedTargetId),
        );
        const input = this.inputRouter.sample();
        this._root.dataset.inputMoveX = input.moveX.toFixed(3);
        this._root.dataset.inputMoveY = input.moveZ.toFixed(3);
        this._processActionEdges(input);
        this._cameraOrbitYaw = THREE.MathUtils.clamp(
            this._cameraOrbitYaw + input.lookYawDelta,
            -0.9,
            0.9,
        );
        this._cameraOrbitPitch = THREE.MathUtils.clamp(
            this._cameraOrbitPitch + input.lookPitchDelta,
            -0.5,
            0.5,
        );

        const simulationDelta = this._timelineModel.paused ? 0 : realDelta;
        this.simulation.update(simulationDelta * this._timelineModel.time_scale, {
            steerX: input.moveX,
            steerY: input.moveZ,
            boost: this.simulation.aiming,
            timeScale: this.simulation.aiming ? AIM_GAMEPLAY_TIME_SCALE : 1,
        });
        this._syncTimelineFromSimulation();

        const displayedState = this._timelineModel.paused
            ? this._updateTimelinePreview()
            : this.simulation.state;
        this._displayedState = displayedState;
        this._syncCameraInput(displayedState);
        const transferBlend = this.simulation.snapshot.domain === MOVEMENT_DOMAIN.TRANSFER_CORRIDOR
            ? Math.sin(Math.PI * THREE.MathUtils.clamp(this.simulation.snapshot.routeProgress, 0, 1)) * 0.48
            : 0;
        this._cameraInput.aimBlend = this.simulation.aiming
            ? THREE.MathUtils.lerp(0.45, 1, this.simulation.snapshot.aimCharge)
            : transferBlend;
        this._cameraDirector.update(
            this._cameraInput,
            this.perspectCamera,
            this.config.camera,
            realDelta,
            !developmentActive && !this._developmentCameraWasActive,
        );

        this._activeRouteView.setRoute(this.simulation.activeRoute);
        this._candidateRouteView.setRoute(this.simulation.candidateRoute);
        this._updateActiveChunks(displayedState.position);
        this._view.update({
            hero: displayedState,
            targetPosition: this._cameraInput.targetPosition,
            activeRoute: this.simulation.activeRoute ? this._activeRouteView : null,
            candidateRoute: this.simulation.candidateRoute ? this._candidateRouteView : null,
            boost: this.simulation.snapshot.aimCharge,
            debug: {
                activeRoute: !playing && this.config.debug.activeRoute,
                candidateRoute: playing
                    ? this.simulation.aiming
                    : this.config.debug.candidateRoute,
                corridorFrames: !playing && this.config.debug.frames,
                chunks: !playing && this.config.debug.chunks,
                bounds: !playing && this.config.debug.worldGraph,
                camera: !playing && this.config.debug.camera,
                worldGraph: !playing && this.config.debug.worldGraph,
            },
            camera: this._cameraDirector.snapshot,
        });
        this._updateHud();
        this._timeline.setVisible(
            !playing && this.options.gui?.expanded === true,
        );
        this._timeline.sync();
        super.draw(elapsed, skipAnimation);
        this._developmentCameraWasActive = developmentActive;
    }

    override saveCamera() {
        if (this.isDevelopmentCameraActive()) super.saveCamera();
    }

    applyPatch(patch: WorldFlowMovementLabConfigPatch, commit: boolean) {
        applyWorldFlowMovementLabConfigPatchInPlace(this.config, patch);
        const keys = Object.keys(patch) as WorldFlowMovementLabConfigGroup[];
        const worldChanged = keys.includes("world");
        if (worldChanged) {
            if (commit) this._regenerateWorldRuntime();
        } else if (keys.some((key) => key === "motion" || key === "boost" || key === "route")) {
            this.simulation.applySettings(this._createSimulationSettings(false));
        }
        if (commit) this.options.Set(WORLD_FLOW_MOVEMENT_LAB_CONFIG_KEY, this.config);
    }

    resetGroup(key: WorldFlowMovementLabConfigGroup) {
        resetWorldFlowMovementLabConfigGroupInPlace(this.config, key);
        if (key === "world") this._regenerateWorldRuntime();
        else if (key === "motion" || key === "boost" || key === "route") {
            this.simulation.applySettings(this._createSimulationSettings(false));
        }
        this.options.Set(WORLD_FLOW_MOVEMENT_LAB_CONFIG_KEY, this.config);
        (this.options.gui as any)?.refresh?.();
    }

    regenerateWorld() {
        this._regenerateWorldRuntime();
        this.options.Set(WORLD_FLOW_MOVEMENT_LAB_CONFIG_KEY, this.config);
        (this.options.gui as any)?.refresh?.();
    }

    resetScenario() {
        this.simulation.reset(this.config.world.seed);
        this._resetEditorCamera();
        this._rebuildWorldView(true);
    }

    get sessionMode() { return this._sessionMode; }

    enterPlayMode() {
        this._sessionMode = WORLD_FLOW_SESSION_MODE.PLAY;
        this._timelineModel.paused = false;
        const developmentConfig = this.getDevelopmentCameraConfig();
        if (developmentConfig.enabled) {
            this._restoreDevelopmentCameraOnEditor = true;
            developmentConfig.enabled = false;
        }
        this._root.dataset.sessionMode = this._sessionMode;
        (this.options.gui as any)?.refresh?.();
    }

    enterEditorMode() {
        this._sessionMode = WORLD_FLOW_SESSION_MODE.EDITOR;
        this._timelineModel.paused = true;
        this._acceptedAimHold = false;
        this.simulation.cancelAim();
        if (this._restoreDevelopmentCameraOnEditor) {
            this.getDevelopmentCameraConfig().enabled = true;
            this._restoreDevelopmentCameraOnEditor = false;
        }
        this._root.dataset.sessionMode = this._sessionMode;
        this._setGameplayInputEnabled(false);
        this._syncTimelineFromSimulation();
        (this.options.gui as any)?.refresh?.();
    }

    toggleSessionMode() {
        if (this._sessionMode === WORLD_FLOW_SESSION_MODE.PLAY) this.enterEditorMode();
        else this.enterPlayMode();
    }

    restartGame() {
        this.simulation.reset(this.config.world.seed);
        this._rebuildWorldView(true);
        this._resetEditorCamera();
        this.enterPlayMode();
    }

    selectFreeFlight() {
        this.simulation.selectTarget(WORLD_FLOW_FREE_FLIGHT_TARGET_ID);
        this.enterPlayMode();
    }

    startSurface() { this._startScenario(MOVEMENT_DOMAIN.PLANET_SURFACE); }

    startTransfer() { this._startScenario(MOVEMENT_DOMAIN.TRANSFER_CORRIDOR); }

    startSpace() { this._startScenario(MOVEMENT_DOMAIN.OPEN_SPACE); }

    cycleTarget() {
        const currentPosition = this.simulation.state.position;
        const planets = this.simulation.world.planets
            .filter((planet) => planet.id !== this.simulation.state.regionId)
            .slice()
            .sort((left, right) => left.center.distanceToSquared(currentPosition)
                - right.center.distanceToSquared(currentPosition));
        const asteroids = this.simulation.world.asteroids
            .slice()
            .sort((left, right) => left.center.distanceToSquared(currentPosition)
                - right.center.distanceToSquared(currentPosition))
            .slice(0, TARGET_ASTEROID_LIMIT);
        const targets: string[] = [];
        const count = Math.max(planets.length, asteroids.length);
        for (let index = 0; index < count; index += 1) {
            if (planets[index]) targets.push(planets[index].id);
            if (asteroids[index]) targets.push(asteroids[index].id);
        }
        targets.push(WORLD_FLOW_FREE_FLIGHT_TARGET_ID);
        if (targets.length === 0) return;
        const currentIndex = targets.indexOf(this.simulation.selectedTargetId);
        this.simulation.selectTarget(targets[(currentIndex + 1) % targets.length]);
    }

    protected override getDevelopmentCameraAnchor(out: THREE.Vector3) {
        out.copy((this._displayedState ?? this.simulation.state).position);
        return true;
    }

    protected override getDevelopmentCameraUp(out: THREE.Vector3) {
        out.copy((this._displayedState ?? this.simulation.state).up);
        return true;
    }

    protected override getDevelopmentCameraResetDistance() {
        return this.config.camera.distance;
    }

    protected override onDevelopmentCameraInputCaptureChange(captured: boolean) {
        this._setGameplayInputEnabled(!captured && !this._timelineModel.paused);
    }

    protected override handoffDevelopmentCameraToGameplay(camera: THREE.Camera, orbitTarget: THREE.Vector3 | null) {
        this.flushPendingCameraSave();
        this._cameraDirector.adopt(camera, orbitTarget ?? this.simulation.state.position);
        return true;
    }

    override dispose() {
        if (this._labDisposed) return;
        this._labDisposed = true;
        if ((window as any).__THREE_GAME_DIAGNOSTICS__ === this._diagnostics) {
            delete (window as any).__THREE_GAME_DIAGNOSTICS__;
        }
        this._releaseRuntimeAdapter();
        this._timeline.dispose();
        this._sessionToggleButton?.removeEventListener("click", this._onSessionToggleClick);
        this._restartButton?.removeEventListener("click", this._onRestartClick);
        this._spaceTargetButton?.removeEventListener("click", this._onSpaceTargetClick);
        window.removeEventListener("blur", this._onInputNeutralize);
        window.removeEventListener("pagehide", this._onInputNeutralize);
        document.removeEventListener("visibilitychange", this._onDocumentVisibility);
        this._touchControls.dispose();
        this._desktopInput.dispose();
        this._view.dispose();
        this._root.classList.remove("world-flow-movement-lab", "world-flow-touch-visible");
        delete this._root.dataset.aiming;
        super.dispose();
    }

    private _processActionEdges(input: Readonly<AppInputSnapshot>) {
        const sessionPressId = input.getAction(WORLD_FLOW_ACTION_TOGGLE_SESSION).pressId;
        if (sessionPressId > this._lastSessionTogglePressId) {
            this._lastSessionTogglePressId = sessionPressId;
            this.toggleSessionMode();
        }
        const aim = input.getAction(WORLD_FLOW_ACTION_AIM);
        if (aim.pressId > this._lastAimPressId) {
            this._lastAimPressId = aim.pressId;
            this._acceptedAimHold = this.simulation.beginAim(this.simulation.selectedTargetId);
        }
        const acceptedRelease = aim.releaseId > this._lastAimReleaseId && this._acceptedAimHold;
        if ((aim.held || acceptedRelease) && this.simulation.aiming) {
            this.simulation.updateAim(input.moveX, input.moveZ);
        }
        if (aim.releaseId > this._lastAimReleaseId) {
            this._lastAimReleaseId = aim.releaseId;
            if (acceptedRelease) this.simulation.commitAim(this.config.route.protectedDistance);
            this._acceptedAimHold = false;
        }
        const cyclePressId = input.getAction(WORLD_FLOW_ACTION_CYCLE_TARGET).pressId;
        if (cyclePressId > this._lastCyclePressId) {
            this._lastCyclePressId = cyclePressId;
            this.cycleTarget();
        }
        const resetPressId = input.getAction(WORLD_FLOW_ACTION_RESET).pressId;
        if (resetPressId > this._lastResetPressId) {
            this._lastResetPressId = resetPressId;
            this.resetScenario();
        }
    }

    private _createSimulationSettings(includeWorld: boolean): WorldFlowMovementSettingsPatch {
        const maximumSpeed = Math.max(
            this.config.motion.surfaceSpeed,
            this.config.motion.transferSpeed,
            this.config.motion.spaceSpeed,
        );
        const route: WorldFlowMovementSettingsPatch["route"] = {
            cruiseSpeed: this.config.motion.transferSpeed,
            surfaceSpeed: this.config.motion.surfaceSpeed,
            transferSpeed: this.config.motion.transferSpeed,
            spaceSpeed: this.config.motion.spaceSpeed,
            arrivalSpeed: this.config.motion.surfaceSpeed,
            departureDistance: Math.max(80, this.config.route.lookAhead * 0.16),
            departureLift: Math.max(30, this.config.route.lookAhead * 0.08),
            routeBend: this.config.route.curvature,
            aimDistance: this.config.route.lookAhead,
            aimLateralRange: this.config.route.lookAhead
                * Math.max(0.08, this.config.route.curvature)
                * Math.max(0.05, this.config.boost.aimBend),
            aimVerticalRange: this.config.route.lookAhead
                * Math.max(0.06, this.config.route.curvature * 0.65)
                * Math.max(0.05, this.config.boost.aimBend),
            protectedDistance: this.config.route.protectedDistance,
            slingshotClearance: Math.max(24, this.config.world.chunkSize * 0.06),
            slingshotArcRadians: Math.max(0.05, this.config.boost.asteroidOrbitTurns * Math.PI * 2),
            aimChargeSeconds: this.config.boost.charge,
            boostReleaseMultiplier: this.config.boost.release,
        };
        const controller: WorldFlowMovementSettingsPatch["controller"] = {
            cruiseSpeed: this.config.motion.surfaceSpeed,
            minimumSpeed: Math.max(8, Math.min(
                this.config.motion.surfaceSpeed,
                this.config.motion.transferSpeed,
                this.config.motion.spaceSpeed,
            ) * 0.25),
            maximumSpeed: maximumSpeed * Math.max(1.2, this.config.boost.release * 1.25),
            speedResponse: Math.max(0.5, this.config.motion.steerResponse * 0.45),
            routePositionResponse: Math.max(1, this.config.motion.steerResponse),
            routeVelocityResponse: Math.max(1, this.config.motion.steerResponse * 0.85),
            steerAcceleration: Math.max(24, maximumSpeed * this.config.motion.steerResponse * 0.12),
            steerReleaseResponse: Math.max(0.5, this.config.motion.steerResponse * 0.7),
            maximumSteerOffset: Math.max(30, Math.min(360, this.config.world.chunkSize * 0.16)),
            lookAheadDistance: Math.max(16, Math.min(240, this.config.route.lookAhead * 0.035)),
        };
        if (!includeWorld) return { route, controller };
        const radiusMin = Math.max(100, Math.min(360, this.config.world.chunkSize * 0.18));
        const radiusMax = Math.max(radiusMin + 30, Math.min(620, this.config.world.chunkSize * 0.35));
        return {
            route,
            controller,
            world: {
                seed: this.config.world.seed,
                planetCount: this.config.world.planetCount,
                asteroidCount: Math.max(36, Math.min(128, this.config.world.planetCount * 8)),
                chunkSize: this.config.world.chunkSize,
                boundsHalfExtentX: this.config.world.bounds.x,
                boundsHalfExtentY: this.config.world.bounds.y,
                boundsHalfExtentZ: this.config.world.bounds.z,
                planetRadiusMin: radiusMin,
                planetRadiusMax: radiusMax,
                asteroidRadiusMin: 10,
                asteroidRadiusMax: Math.max(36, this.config.world.chunkSize * 0.07),
                minPlanetSpacing: radiusMax * 2.1,
                surfaceAltitude: Math.max(28, radiusMin * 0.18),
            },
        };
    }

    private _applyRuntimePaths(paths: readonly string[], rebuildWorld: boolean) {
        normalizeWorldFlowMovementLabConfigInPlace(this.config);
        const routeChanged = paths.some((path) => path.startsWith("motion.")
            || path.startsWith("boost.")
            || path.startsWith("route."));
        if (rebuildWorld || paths.some((path) => path.startsWith("world."))) {
            if (rebuildWorld) this._regenerateWorldRuntime();
        } else if (routeChanged) {
            this.simulation.applySettings(this._createSimulationSettings(false));
        }
        (this.options.gui as any)?.refresh?.();
    }

    private _regenerateWorldRuntime() {
        this.simulation.applySettings(this._createSimulationSettings(true));
        const bounds = this.config.world.bounds;
        this.perspectCamera.far = Math.max(
            30000,
            Math.hypot(bounds.x * 2, bounds.y * 2, bounds.z * 2)
                + this.config.camera.maxHeroRadius * 2,
        );
        this.perspectCamera.updateProjectionMatrix();
        this._activeChunkSignature = "";
        this._rebuildWorldView(true);
        this._resetEditorCamera();
    }

    private _startScenario(domain: MovementDomain) {
        this.enterEditorMode();
        if (!this.simulation.startScenario(domain)) return;
        this._timelineModel.paused = false;
        this._resetEditorCamera();
    }

    private _resetEditorCamera() {
        this._syncCameraInput(this.simulation.state);
        this._cameraDirector.reset(
            this._cameraInput,
            this.perspectCamera,
            this.config.camera,
            !this.isDevelopmentCameraActive(),
        );
        this._timelineModel.paused = false;
        this._syncTimelineFromSimulation();
    }

    private _setGameplayInputEnabled(enabled: boolean) {
        if (this._gameplayInputEnabled === enabled) return;
        this._gameplayInputEnabled = enabled;
        if (!enabled) {
            this._acceptedAimHold = false;
            this.simulation.cancelAim();
        }
        this._desktopInput.setEnabled(enabled);
        this._touchControls.setInputEnabled(enabled);
    }

    private _syncCameraInput(state: Readonly<WorldFlowMotionState>) {
        this._cameraInput.position.copy(state.position);
        this._cameraInput.tangent.copy(state.tangent);
        this._cameraInput.up.copy(state.up);
        this._cameraInput.right.copy(state.right);
        this._cameraInput.targetPosition = this._resolveTargetPosition(this.simulation.selectedTargetId);
        this._cameraInput.obstacles = this._cameraObstacles;
        this._cameraInput.orbitYaw = this._cameraOrbitYaw;
        this._cameraInput.orbitPitch = this._cameraOrbitPitch;
    }

    private _resolveTargetPosition(regionId: string) {
        const planet = this.simulation.world.getPlanet(regionId);
        if (planet) return this._targetPosition.copy(planet.center);
        const asteroid = this.simulation.world.getAsteroid(regionId);
        if (asteroid) return this._targetPosition.copy(asteroid.center);
        return null;
    }

    private _rebuildWorldView(force: boolean, hero = this.simulation.state.position) {
        const size = this.simulation.world.settings.chunkSize;
        const chunkX = Math.floor(hero.x / size);
        const chunkY = Math.floor(hero.y / size);
        const chunkZ = Math.floor(hero.z / size);
        const signature = `${chunkX}:${chunkY}:${chunkZ}`;
        if (!force && signature === this._activeChunkSignature && this._worldView) return;
        this._cameraObstacles.length = 0;
        for (let index = 0; index < this.simulation.world.planets.length; index += 1) {
            this._cameraObstacles.push(this.simulation.world.planets[index]);
        }
        for (let index = 0; index < this.simulation.world.asteroids.length; index += 1) {
            this._cameraObstacles.push(this.simulation.world.asteroids[index]);
        }
        this._activeChunkSignature = signature;
        const chunks: WorldFlowMovementChunkViewDto[] = this.simulation.world.chunks.map((chunk) => ({
            id: chunk.id,
            center: chunk.center,
            size,
            active: Math.abs(chunk.x - chunkX) <= ACTIVE_CHUNK_RADIUS
                && Math.abs(chunk.y - chunkY) <= ACTIVE_CHUNK_RADIUS
                && Math.abs(chunk.z - chunkZ) <= ACTIVE_CHUNK_RADIUS,
        }));
        const boundsSize = new THREE.Vector3().copy(this.simulation.world.boundsMax)
            .sub(this.simulation.world.boundsMin);
        const boundsCenter = new THREE.Vector3().copy(this.simulation.world.boundsMax)
            .add(this.simulation.world.boundsMin)
            .multiplyScalar(0.5);
        const linkIds = new Set<string>();
        const links = this.simulation.world.planets.flatMap((planet) => (
            planet.neighborIds.flatMap((neighborId) => {
                const neighbor = this.simulation.world.getPlanet(neighborId);
                if (!neighbor) return [];
                const pair = [planet.id, neighbor.id].sort();
                const id = `${pair[0]}:${pair[1]}`;
                if (linkIds.has(id)) return [];
                linkIds.add(id);
                return [{ id, from: planet.center, to: neighbor.center }];
            })
        ));
        this._worldView = {
            planets: this.simulation.world.planets.map((planet) => ({
                id: planet.id,
                position: planet.center,
                radius: planet.radius,
                color: PLANET_COLORS[planet.paletteIndex % PLANET_COLORS.length],
            })),
            asteroids: this.simulation.world.asteroids.map((asteroid) => ({
                id: asteroid.id,
                position: asteroid.center,
                radius: asteroid.radius,
            })),
            chunks,
            links,
            bounds: { center: boundsCenter, size: boundsSize },
        };
        this._view.setWorld(this._worldView);
    }

    private _updateActiveChunks(position: THREE.Vector3) {
        const size = this.simulation.world.settings.chunkSize;
        const signature = `${Math.floor(position.x / size)}:${Math.floor(position.y / size)}:${Math.floor(position.z / size)}`;
        if (signature !== this._activeChunkSignature) this._rebuildWorldView(true, position);
    }

    private _syncTimelineFromSimulation() {
        const route = this.simulation.activeRoute;
        const duration = Math.max(0.01, route?.durationSeconds ?? 1);
        this._timelineModel.ui_seek_max = duration;
        if (this._timelineModel.paused) return;
        this._timelineModel.current_t = duration * THREE.MathUtils.clamp(
            this.simulation.snapshot.routeProgress,
            0,
            1,
        );
        this._timelineModel.seek_t = this._timelineModel.current_t;
    }

    private _seekTimeline(seconds: number) {
        this._timelineModel.paused = true;
        const clamped = THREE.MathUtils.clamp(
            Number.isFinite(seconds) ? seconds : 0,
            this._timelineModel.ui_seek_min,
            this._timelineModel.ui_seek_max,
        );
        this._timelineModel.current_t = clamped;
        this._timelineModel.seek_t = clamped;
        this._setGameplayInputEnabled(false);
    }

    private _toggleTimelinePause() {
        this._timelineModel.paused = !this._timelineModel.paused;
        if (!this._timelineModel.paused) this._syncTimelineFromSimulation();
    }

    private _updateTimelinePreview() {
        const route = this.simulation.activeRoute;
        if (!route || route.empty) return this.simulation.state;
        const duration = Math.max(0.01, route.durationSeconds);
        route.sampleElapsed(this._timelineModel.seek_t, this._timelineSample);
        this._previewState.copyFrom(this.simulation.state);
        this._previewState.position.copy(this._timelineSample.position);
        this._previewState.velocity.copy(this._timelineSample.velocity);
        this._previewState.acceleration.copy(this._timelineSample.acceleration);
        this._previewState.tangent.copy(this._timelineSample.tangent);
        this._previewState.up.copy(this._timelineSample.up);
        this._previewState.right.copy(this._timelineSample.right);
        this._previewState.routeDistance = this._timelineSample.distance;
        this._previewState.speed = this._timelineSample.velocity.length();
        this._previewState.orthonormalizeFrame(true);
        return this._previewState;
    }

    private _targetLabel(regionId: string) {
        if (regionId === WORLD_FLOW_FREE_FLIGHT_TARGET_ID) return "OPEN SPACE · FREE FLIGHT";
        if (this.simulation.world.getAsteroid(regionId)) return `${regionId} · SLINGSHOT`;
        if (this.simulation.world.getPlanet(regionId)) return regionId;
        return "—";
    }

    private _updateHud() {
        this._root.dataset.aiming = String(this.simulation.aiming);
        this._root.dataset.domain = this.simulation.snapshot.domain;
        this._root.dataset.cameraDistance = String(this.config.camera.distance);
        this._root.dataset.cameraRadius = this._cameraDirector.snapshot.radius.toFixed(3);
        this._root.dataset.cameraMaxRadius = String(this.config.camera.maxHeroRadius);
        this._root.dataset.routeProgress = this.simulation.snapshot.routeProgress.toFixed(6);
        this._root.dataset.localOffsetX = this.simulation.state.localOffset.x.toFixed(3);
        this._root.dataset.localOffsetY = this.simulation.state.localOffset.y.toFixed(3);
        this._root.dataset.sessionMode = this._sessionMode;
        if (this._modeElement) this._modeElement.textContent = this.simulation.snapshot.domain;
        if (this._sessionElement) this._sessionElement.textContent = this._sessionMode;
        if (this._targetElement) this._targetElement.textContent = this._targetLabel(this.simulation.selectedTargetId);
        if (this._boostElement) {
            this._boostElement.textContent = `${Math.round(this.simulation.snapshot.aimCharge * 100)}%`;
        }
        if (this._sessionToggleButton) {
            const playing = this._sessionMode === WORLD_FLOW_SESSION_MODE.PLAY;
            this._sessionToggleButton.textContent = playing ? "Редактор" : "В игру";
            this._sessionToggleButton.setAttribute("aria-pressed", String(!playing));
        }
    }
}
