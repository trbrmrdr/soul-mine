import * as THREE from "three";
import type { AppInputSnapshot } from "../../../../base/input/AppInputRouter";
import type CornFlightApp from "../../CornFlightApp";
import type { CornFlightAppExtension } from "../../CornFlightApp";
import {
    CorridorMotionController,
    CorridorSample,
    type CorridorMotionSettings,
    type CorridorSampler,
    InterplanetRoutePlan,
    type InterplanetRouteSettings,
    PlanetSurfaceNavigator,
    type PlanetSurfaceNavigationSettings,
} from "./Corridor";
import {
    CorridorChaseCameraRig,
    CorridorVisibilityCameraPlanner,
    createCorridorCameraPlannerSettings,
    type CorridorCameraMode,
    type CorridorCameraPose,
    type CorridorCameraRouteSampler,
} from "./Camera";
import {
    FlightCorridorDebugRenderer,
    PlanetSurfaceGridDebug,
    RoutePreviewMesh,
    type FlightCorridorDebugFrameMarker,
    type FlightCorridorDebugSample,
    type FlightCorridorOcclusionRay,
} from "./Debug";
import {
    createFlightCorridorLabDefaults,
    FLIGHT_CORRIDOR_LAB_CONFIG_KEY,
    normalizeFlightCorridorLabConfig,
    type FlightCorridorCameraProfileConfig,
    type FlightCorridorLabConfig,
    type FlightCorridorLabState,
} from "./FlightCorridorLabConfig";
import { FlightCorridorLabInput } from "./FlightCorridorLabInput";
import { FlightCorridorBackdrop } from "./FlightCorridorBackdrop";
import { buildFlightCorridorLabGui } from "./FlightCorridorLabGui";
import { FlightCorridorCaptureResolver } from "./Runtime";
import { CorridorSectorTunnelRender, SpaceCentrifugeRender } from "./Visuals";

const X_AXIS = new THREE.Vector3(1, 0, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const TAKEOFF_TRANSITION_DURATION = 0.72;
const SECTOR_ANGLE = Math.PI / 4;
const EMPTY_DEBUG_SAMPLES: FlightCorridorDebugSample[] = [];
const FRUSTUM_NDC = [
    [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
    [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
] as const;

export type FlightCorridorConfigScope = "all" | "motion" | "camera" | "route" | "visual" | "debug";

class CorridorCameraRouteAdapter implements CorridorCameraRouteSampler {
    readonly sample = new CorridorSample();
    sampler: CorridorSampler | null = null;

    getPoint(progress: number, target: THREE.Vector3) {
        if (!this.sampler) return target.set(0, 0, 0);
        this.sampler.sample(progress * this.sampler.length, this.sample);
        return target.copy(this.sample.position);
    }

    getTangent(progress: number, target: THREE.Vector3) {
        if (!this.sampler) return target.set(1, 0, 0);
        this.sampler.sample(progress * this.sampler.length, this.sample);
        return target.copy(this.sample.tangent);
    }

    getUp(progress: number, target: THREE.Vector3) {
        if (!this.sampler) return target.set(0, 1, 0);
        this.sampler.sample(progress * this.sampler.length, this.sample);
        return target.copy(this.sample.up);
    }
}

export class FlightCorridorLabExtension implements CornFlightAppExtension {
    config!: FlightCorridorLabConfig;
    state: FlightCorridorLabState = "planetCruise";
    boost = 0;

    private _app: CornFlightApp | null = null;
    private readonly _root: HTMLElement;
    private readonly _input: FlightCorridorLabInput;
    private readonly _backdrop = new FlightCorridorBackdrop();
    private readonly _surfaceGrid = new PlanetSurfaceGridDebug();
    private readonly _debug = new FlightCorridorDebugRenderer({
        maxCorridorSamples: 160,
        radialSegments: 12,
        maxPathPoints: 320,
    });
    private readonly _preview = new RoutePreviewMesh({
        maxSamples: 256,
        radialSegments: 7,
        radius: 12,
        color: "#fff36b",
        opacity: 1,
    });
    private readonly _tunnelRender = new CorridorSectorTunnelRender({
        maxSamples: 64,
        sampleSpacing: 90,
    });
    private readonly _spaceRender = new SpaceCentrifugeRender({ count: 96, axialSpan: 3400 });
    private readonly _cameraPlanner = new CorridorVisibilityCameraPlanner();
    private readonly _chaseCameraRig = new CorridorChaseCameraRig();
    private readonly _cameraSettings = createCorridorCameraPlannerSettings();
    private readonly _cameraRoute = new CorridorCameraRouteAdapter();
    private readonly _cameraPose: CorridorCameraPose = {
        position: new THREE.Vector3(),
        lookAt: new THREE.Vector3(),
        up: new THREE.Vector3(0, 1, 0),
        fov: 58,
    };
    private readonly _cameraPlanStartPose: CorridorCameraPose = {
        position: new THREE.Vector3(),
        lookAt: new THREE.Vector3(),
        up: new THREE.Vector3(0, 1, 0),
        fov: 58,
    };
    private readonly _cameraPlanEndPose: CorridorCameraPose = {
        position: new THREE.Vector3(),
        lookAt: new THREE.Vector3(),
        up: new THREE.Vector3(0, 1, 0),
        fov: 58,
    };
    private readonly _cameraChasePose: CorridorCameraPose = {
        position: new THREE.Vector3(),
        lookAt: new THREE.Vector3(),
        up: new THREE.Vector3(0, 1, 0),
        fov: 58,
    };
    private readonly _cameraAimPose: CorridorCameraPose = {
        position: new THREE.Vector3(),
        lookAt: new THREE.Vector3(),
        up: new THREE.Vector3(0, 1, 0),
        fov: 58,
    };
    private readonly _cameraTransitionStartPose: CorridorCameraPose = {
        position: new THREE.Vector3(),
        lookAt: new THREE.Vector3(),
        up: new THREE.Vector3(0, 1, 0),
        fov: 58,
    };
    private readonly _cameraLookAt = new THREE.Vector3();
    private readonly _planeOrientation = new THREE.Quaternion();
    private readonly _forwardCorrection = new THREE.Quaternion().setFromUnitVectors(X_AXIS, Z_AXIS);
    private readonly _bank = new THREE.Quaternion();
    private readonly _flightRuntime = { inputX: 0, inputY: 0, targetY: 0, responseError: 0 };
    private readonly _surface = new PlanetSurfaceNavigator(this._createSurfaceSettings());
    private readonly _surfaceSample = new CorridorSample();
    private readonly _landingCameraSample = new CorridorSample();
    private readonly _activeRoute = new InterplanetRoutePlan();
    private readonly _candidateRoute = new InterplanetRoutePlan();
    private readonly _motion = new CorridorMotionController(this._createSpaceMotionSettings());
    private readonly _captureResolver = new FlightCorridorCaptureResolver();
    private _activePlanet: 0 | 1 = 0;
    private _stateElapsed = 0;
    private _aimRouteElapsed = 0;
    private _lastAimInputX = Number.NaN;
    private _lastAimInputY = Number.NaN;
    private _lastAimBoost = Number.NaN;
    private _captureDecisionMade = false;
    private _forceNextMiss = false;
    private _cameraStartPosePending = false;
    private _macroRouteElapsed = 0;
    private _lastMacroSteerU = 0;
    private _lastMacroSteerV = 0;
    private _spaceAimReturnState: "tunnelCruise" | "spaceCruise" = "tunnelCruise";
    private _takeoffDestination: "tunnel" | "space" = "tunnel";
    private _environmentBlend = 0;
    private _routeEnvironmentStart = 0;
    private _routeEnvironmentEnd = 1;
    private _configDirty = true;
    private _cameraDirty = true;
    private _routeDirty = false;
    private _surfaceGridDirty = true;
    private _cameraAimBlend = 0;
    private _sectorTargetU = 0;
    private _sectorTargetV = 0;
    private _spaceVisualPhase = 0;
    private _cameraTransitionActive = false;
    private _disposed = false;

    private readonly _sourceCenter = new THREE.Vector3();
    private readonly _targetCenter = new THREE.Vector3();
    private _sourceRadius = 600;
    private _targetRadius = 480;
    private readonly _travel = new THREE.Vector3();
    private readonly _routeStartPosition = new THREE.Vector3();
    private readonly _routeStartForward = new THREE.Vector3();
    private readonly _routeStartUp = new THREE.Vector3();
    private readonly _resetNormal = new THREE.Vector3();
    private readonly _resetForward = new THREE.Vector3();
    private readonly _currentPosition = new THREE.Vector3();
    private readonly _currentForward = new THREE.Vector3();
    private readonly _currentUp = new THREE.Vector3();
    private readonly _currentRight = new THREE.Vector3();
    private readonly _currentOrientation = new THREE.Quaternion();
    private readonly _cameraFrame = {
        position: this._currentPosition,
        tangent: this._currentForward,
        up: this._currentUp,
        right: this._currentRight,
    };
    private readonly _debugInput = new THREE.Vector3();
    private readonly _debugSamples: FlightCorridorDebugSample[] = Array.from({ length: 96 }, () => ({
        center: new THREE.Vector3(),
        right: new THREE.Vector3(),
        up: new THREE.Vector3(),
        radiusX: 1,
        radiusY: 1,
    }));
    private readonly _debugSample = new CorridorSample();
    private readonly _captureGateSample = new CorridorSample();
    private readonly _captureGateDebug: FlightCorridorDebugFrameMarker = {
        origin: new THREE.Vector3(),
        right: new THREE.Vector3(),
        up: new THREE.Vector3(),
        forward: new THREE.Vector3(),
        radius: 1,
        axisLength: 120,
    };
    private readonly _landingFrameDebug: FlightCorridorDebugFrameMarker = {
        origin: new THREE.Vector3(),
        right: new THREE.Vector3(),
        up: new THREE.Vector3(),
        forward: new THREE.Vector3(),
        radius: 0,
        axisLength: 140,
    };
    private readonly _heroPath: THREE.Vector3[] = Array.from({ length: 240 }, () => new THREE.Vector3());
    private _heroPathCount = 0;
    private readonly _cameraPath: THREE.Vector3[] = Array.from({ length: 72 }, () => new THREE.Vector3());
    private readonly _cameraPathPose: CorridorCameraPose = {
        position: new THREE.Vector3(),
        lookAt: new THREE.Vector3(),
        up: new THREE.Vector3(),
        fov: 58,
    };
    private readonly _frustumCorners: THREE.Vector3[] = Array.from({ length: 8 }, () => new THREE.Vector3());
    private readonly _occlusionRays: FlightCorridorOcclusionRay[] = [
        { from: new THREE.Vector3(), to: new THREE.Vector3(), blocked: false },
        { from: new THREE.Vector3(), to: new THREE.Vector3(), blocked: false },
    ];
    private readonly _rayDirection = new THREE.Vector3();
    private readonly _rayToCenter = new THREE.Vector3();
    private readonly _rayClosest = new THREE.Vector3();
    private readonly _cameraSafetyDesired = new THREE.Vector3();
    private readonly _cameraSafetyCandidate = new THREE.Vector3();
    private readonly _cameraSafetyBest = new THREE.Vector3();
    private readonly _aimOverviewCenter = new THREE.Vector3();
    private readonly _aimOverviewAxis = new THREE.Vector3();
    private readonly _aimOverviewRadial = new THREE.Vector3();
    private readonly _aimOverviewUp = new THREE.Vector3();
    private _cameraSafetySide: -1 | 1 = 1;
    private readonly _planetLocalNormal = new THREE.Vector3();
    private readonly _planetInverseRotation = new THREE.Quaternion();
    private readonly _sampleActivePlanetRadius = (normal: THREE.Vector3) => (
        this._samplePlanetSurfaceRadius(this._activeSurfacePlanet(), normal, this._sourceRadius)
    );

    constructor(root: HTMLElement) {
        this._root = root;
        this._input = new FlightCorridorLabInput(root);
    }

    onInit(app: CornFlightApp) {
        this._app = app;
        this._input.connect(app.inputRouter);
        this.config = normalizeFlightCorridorLabConfig(
            app.options.Get(FLIGHT_CORRIDOR_LAB_CONFIG_KEY, createFlightCorridorLabDefaults()),
        );
        app.options.Set(FLIGHT_CORRIDOR_LAB_CONFIG_KEY, this.config);
        app.setEditorHudVisible(false);
        app.game.runtime.status = "playing";
        app.game.runtime.energy = 100;
        app.mainGroup.attach(app.airplane);
        app.mainGroup.add(
            this._backdrop,
            this._surfaceGrid,
            this._debug,
            this._preview,
            this._tunnelRender,
            this._spaceRender,
        );
        this._root.classList.add("corn-flight-corridor-editor");
        this._input.setMouseControlEnabled(this.config.controls.mouseEnabled);
        this._root.dataset.mouseControl = this.config.controls.mouseEnabled ? "on" : "off";
        this._surface.setSurfaceRadiusProvider(this._sampleActivePlanetRadius);
        this._resetSurfaceToActive(false);
        this._readCurrentFrame();
        this._cameraLookAt.copy(this._currentPosition)
            .addScaledVector(this._currentForward, this.config.camera.surface.lookAhead);
        this.applyConfig(false);
    }

    initGUI(app: CornFlightApp, gui: any) {
        buildFlightCorridorLabGui(app, this, gui);
    }

    prepareInput(app: CornFlightApp, _delta: number) {
        const aiming = this.state === "planetAim" || this.state === "spaceAim";
        this._input.setAiming(aiming);
        this._input.setBlocked(app.isGameplayInputBlocked());
        this._input.prepare();
    }

    update(app: CornFlightApp, delta: number, input: Readonly<AppInputSnapshot>) {
        if (this._disposed) return true;
        const developmentCamera = app.isEditorDevelopmentCameraActive();
        const axes = this._input.update(input);
        if (this._input.consumeMouseControlToggle()) {
            this.config.controls.mouseEnabled = this._input.mouseControlEnabled;
            this._root.dataset.mouseControl = this.config.controls.mouseEnabled ? "on" : "off";
            this.applyConfig(true, "motion");
        }
        if (this._input.consumeAimStart()) this.beginAim();
        if (this._input.consumeAimCommit()) this.commitAim();
        if (this._configDirty) this._applyRuntimeSettings();
        if (this._surfaceGridDirty) {
            this._rebuildSurfaceGrid();
            this._surfaceGridDirty = false;
        }
        if (this._routeDirty) this._applyLiveRouteSettings();

        const aiming = this.state === "planetAim" || this.state === "spaceAim";
        const timeScale = this.config.editor.timeScale * (aiming ? this.config.aim.slowTimeScale : 1);
        const simulationDelta = delta * timeScale;
        this._stateElapsed += simulationDelta;
        this._spaceVisualPhase += simulationDelta * this.config.openSpace.centrifugeSpeed;
        if (aiming) {
            this.boost = Math.min(
                this.config.aim.boostMax,
                Math.max(this.config.aim.boostMin, this.boost + this.config.aim.boostChargeRate * delta),
            );
            this._aimRouteElapsed += delta;
            const candidateChanged = !Number.isFinite(this._lastAimInputX)
                || Math.abs(axes.x - this._lastAimInputX) > 0.025
                || Math.abs(axes.y - this._lastAimInputY) > 0.025
                || Math.abs(this.boost - this._lastAimBoost) > 0.025;
            if (candidateChanged && this._aimRouteElapsed >= 0.055) {
                this._aimRouteElapsed = 0;
                this._rebuildSpaceRoute(axes.x, axes.y);
            }
        }

        let inSpace = this._isInSpace();
        if (inSpace) {
            const localInputX = aiming || this.state === "capture" ? 0 : axes.x;
            const localInputY = aiming || this.state === "capture" ? 0 : axes.y;
            this._motion.update(simulationDelta, {
                u: localInputX,
                v: localInputY,
                throttle: aiming || this.state === "capture" ? 0 : this._input.throttle,
                macroSteering: this.state === "tunnelCruise" || this.state === "spaceCruise",
            }, this._activeRoute);
            if (!aiming && this.state !== "capture") {
                const activeRadiusX = this._isOpenSpace()
                    ? this.config.openSpace.radiusX
                    : this.config.space.radiusX;
                const activeRadiusY = this._isOpenSpace()
                    ? this.config.openSpace.radiusY
                    : this.config.space.radiusY;
                this._updateSectorTarget(localInputX, localInputY, activeRadiusX, activeRadiusY);
                this._motion.applySectorTarget(
                    simulationDelta,
                    this._sectorTargetU,
                    this._sectorTargetV,
                    this.config.controls.sectorAssist,
                    this._activeRoute,
                );
            }
            if (this.state === "takeoff" && this._stateElapsed >= TAKEOFF_TRANSITION_DURATION) {
                this._setState(this._takeoffDestination === "space" ? "spaceCruise" : "tunnelCruise");
            }
            if (this.state === "capture") {
                const captureProgress = THREE.MathUtils.inverseLerp(
                    this._activeRoute.captureStartDistance,
                    this._activeRoute.length,
                    this._motion.state.distance,
                );
                this._motion.applyCaptureAssist(
                    simulationDelta,
                    this.config.capture.assistResponse,
                    this.config.space.captureAssist * THREE.MathUtils.smoothstep(captureProgress, 0, 1),
                    this._activeRoute,
                );
                const landingSpeed = Math.min(this.config.space.speed, this.config.planet.maxSpeed);
                const speedResponse = 1 - Math.exp(-this.config.capture.assistResponse * simulationDelta);
                this._motion.state.speed = THREE.MathUtils.lerp(
                    this._motion.state.speed,
                    landingSpeed,
                    speedResponse,
                );
            }
            this._updateCaptureDecision();
            this._updateMacroRoute(delta);
            if (
                this.state === "capture"
                && this._motion.state.distance >= this._activeRoute.length - 0.01
                && this._motion.state.position.distanceTo(this._activeRoute.landingPosition)
                    <= this.config.capture.completionDistance
            ) {
                this._completeCapture();
            } else if (this.state === "spaceCruise" && this._motion.state.distance >= this._activeRoute.length - 0.01) {
                this._continueMissRoute();
            }
        } else {
            this._surface.update(simulationDelta, {
                steer: aiming ? 0 : axes.x,
                vertical: aiming ? 0 : axes.y,
                throttle: aiming ? 0 : this._input.throttle,
            });
        }
        inSpace = this._isInSpace();
        this._readCurrentFrame();

        app.airplane.updateChase(
            simulationDelta,
            axes.x,
            axes.y,
            inSpace ? this._motion.state.v : this._surface.altitude,
            this._flightRuntime,
        );
        app.airplane.position.copy(this._currentPosition);
        this._planeOrientation.copy(this._currentOrientation).multiply(this._forwardCorrection);
        this._bank.setFromAxisAngle(X_AXIS, -axes.x * 0.28);
        app.airplane.quaternion.copy(this._planeOrientation).multiply(this._bank);
        app.airplane.updateMatrixWorld(true);

        app.game.runtime.status = "playing";
        app.game.runtime.energy = 100;
        app.game.update(simulationDelta, this._currentPosition, this._readCurrentSpeed() / 230);
        app.game.runtime.status = "playing";
        app.game.runtime.energy = 100;
        app.planets.update(simulationDelta);
        if (inSpace && this._activeRoute.hasLanding && this._activeRoute.length > 0) {
            const routeProgress = THREE.MathUtils.clamp(
                this._motion.state.distance / this._activeRoute.length,
                0,
                1,
            );
            this._environmentBlend = THREE.MathUtils.lerp(
                this._routeEnvironmentStart,
                this._routeEnvironmentEnd,
                routeProgress,
            );
        } else if (!inSpace) {
            this._environmentBlend = 0;
        }
        app.applyEditorEnvironmentBlend(this._environmentBlend);
        this._backdrop.update(simulationDelta, this.config.editor.smokeSpeed);
        this._updateExperienceVisuals();

        if (this._cameraDirty) {
            if (aiming) this._buildAimOverviewPose();
            if (this._isActiveCameraDebugEnabled() || this.config.debug.occlusion) this._rebuildCameraPlan();
            else this._cameraDirty = false;
        }
        if (!developmentCamera) this._updateCamera(app, delta);
        this._updatePreview();
        this._updateDebug(axes.x, axes.y);
        this._appendHeroPath();
        return true;
    }

    getTouchControlState() {
        return this.state;
    }

    getGameplayCameraFrame(lookAt: THREE.Vector3, up: THREE.Vector3) {
        lookAt.copy(this._cameraLookAt);
        up.copy(this._currentUp);
        return true;
    }

    applyConfig(save = true, scope: FlightCorridorConfigScope = "all") {
        if (!this._app) return;
        normalizeFlightCorridorLabConfig(this.config);
        if (scope === "all" || scope === "motion" || scope === "route") this._configDirty = true;
        if (scope === "all" || scope === "camera" || scope === "route" || scope === "debug") this._cameraDirty = true;
        if (scope === "all" || scope === "route") this._routeDirty = true;
        if (scope === "all") this._surfaceGridDirty = true;
        if (scope === "all" || scope === "visual") {
            this._backdrop.apply(this.config.editor.smokeOpacity, this.config.editor.smokeDepth);
            this._tunnelRender.setOpacity(this.config.space.tunnelOpacity);
            this._spaceRender.setActiveCount(this.config.openSpace.asteroidCount);
        }
        if (scope === "all" || scope === "debug") this._applyDebugVisibility();
        if (save) this._app.options.Set(FLIGHT_CORRIDOR_LAB_CONFIG_KEY, this.config);
    }

    applyPlanetSettings(current: boolean, next: boolean) {
        if (!this._app) return;
        this._app.syncEditorPlanets(current, next, false);
        this._readPlanetPair();
        if (current && !this._isInSpace()) this._resetSurfaceToActive(true);
        else {
            if (current) this._rebuildSurfaceGrid();
            if (this.state === "planetAim" || this.state === "spaceAim") {
                this._rebuildSpaceRoute(this._input.axes.x, this._input.axes.y);
            } else if (this._isInSpace()) {
                // Planet radius/mesh edits change the real landing surface. Rebuild
                // from the current world pose so the route never targets stale geometry.
                this._routeDirty = true;
            }
            this._cameraDirty = true;
        }
    }

    toggleAim() {
        if (this.state === "planetCruise") {
            this.boost = this.config.aim.boostMin;
            this._cameraStartPosePending = true;
            this._setState("planetAim");
            this._rebuildSpaceRoute(0, 0);
            return;
        }
        if (this.state === "planetAim") {
            this._setState("planetCruise");
            return;
        }
        if (this.state === "tunnelCruise" || this.state === "spaceCruise") {
            this._spaceAimReturnState = this.state;
            this.boost = this.config.aim.boostMin;
            this._cameraStartPosePending = true;
            this._setState("spaceAim");
            this._rebuildSpaceRoute(0, 0);
            return;
        }
        if (this.state === "spaceAim") this._setState(this._spaceAimReturnState);
    }

    beginAim() {
        if (this.state === "planetCruise" || this.state === "tunnelCruise" || this.state === "spaceCruise") this.toggleAim();
    }

    commitAim() {
        if (this.state === "planetAim" || this.state === "spaceAim") this.launch();
    }

    launchTunnel() {
        if (this.state === "planetCruise" || this.state === "tunnelCruise" || this.state === "spaceCruise") {
            this.beginAim();
        }
        if (this.state === "planetAim" || this.state === "spaceAim") this.launch();
    }

    launch() {
        if (this.state !== "planetAim" && this.state !== "spaceAim") return;
        const launchingFromSpace = this.state === "spaceAim";
        const previousSpeed = launchingFromSpace ? this._motion.state.speed : this._surface.speed;
        this._buildInterplanetRoute(this._candidateRoute, this._input.axes.x, this._input.axes.y);
        this._activeRoute.copyFrom(this._candidateRoute);
        this._routeEnvironmentStart = this._environmentBlend;
        this._routeEnvironmentEnd = 1;
        this._motion.applySettings(this._createSpaceMotionSettings(false));
        if (launchingFromSpace) {
            this._rebaseMotionAlongWorldVelocity(this._activeRoute);
        } else {
            this._motion.rebase(this._activeRoute, previousSpeed);
        }
        this._captureDecisionMade = false;
        this._cameraRoute.sampler = this._activeRoute;
        this._heroPathCount = 0;
        this._sectorTargetU = 0;
        this._sectorTargetV = 0;
        this._cameraStartPosePending = true;
        this._beginTakeoff("tunnel");
    }

    launchOpenSpace() {
        if (this._isOpenSpace()) return;
        if (this._isInSpace()) {
            this._startMissRoute(true);
            return;
        }
        this._readRouteStart();
        this._activeRoute.buildMissContinuation({
            startPosition: this._routeStartPosition,
            startTangent: this._routeStartForward,
            startUp: this._routeStartUp,
            distance: this.config.capture.missContinuationDistance,
            aimX: 0,
            aimY: 0,
            settings: this._createRouteSettings(true),
        });
        this._motion.applySettings(this._createSpaceMotionSettings(true));
        this._motion.rebase(this._activeRoute, this._surface.speed);
        this._cameraRoute.sampler = this._activeRoute;
        this._captureDecisionMade = true;
        this._sectorTargetU = 0;
        this._sectorTargetV = 0;
        this._cameraStartPosePending = true;
        this._beginTakeoff("space");
    }

    resetToPlanet() {
        this._resetSurfaceToActive(false);
    }

    regenerateNextPlanet() {
        if (!this._app) return;
        this._app.config.planets.nextSeed = (
            (this._app.config.planets.nextSeed * 1664525 + 1013904223) >>> 0
        ) % 99999998 + 1;
        this._app.syncEditorPlanets(false, true, false);
        this._readPlanetPair();
        if (this.state === "planetAim" || this.state === "spaceAim") {
            this._rebuildSpaceRoute(this._input.axes.x, this._input.axes.y);
        } else if (this._isInSpace()) {
            this._routeDirty = true;
        }
        this._cameraDirty = true;
    }

    forceNextMiss() {
        this._forceNextMiss = true;
    }

    markConfigDirty(scope: FlightCorridorConfigScope = "all") {
        if (scope === "all" || scope === "motion" || scope === "route") this._configDirty = true;
        if (scope === "all" || scope === "camera" || scope === "route" || scope === "debug") this._cameraDirty = true;
        if (scope === "all" || scope === "route") this._routeDirty = true;
        if (scope === "all") this._surfaceGridDirty = true;
    }

    markSurfaceGridDirty() {
        this._surfaceGridDirty = true;
    }

    setMouseControlEnabled(enabled: boolean, save = true) {
        this.config.controls.mouseEnabled = enabled === true;
        this._input.setMouseControlEnabled(this.config.controls.mouseEnabled);
        this._root.dataset.mouseControl = this.config.controls.mouseEnabled ? "on" : "off";
        this.applyConfig(save, "motion");
    }

    focusInput() {
        // Tweakpane may restore focus to its button after the click callback.
        // Defer once so the gameplay root owns the next keyboard event.
        queueMicrotask(() => this._input.focus());
    }

    applyPlanetMotion(save = true) {
        if (!this._app) return;
        const rotationSpeed = this._app.config.planets.rotationSpeed;
        const waterRotationSpeed = this._app.config.planets.waterRotationSpeed;
        this._app.planets.currentDefinition.rotationSpeed = rotationSpeed;
        this._app.planets.nextDefinition.rotationSpeed = rotationSpeed;
        this._app.planets.currentDefinition.waterRotationSpeed = waterRotationSpeed;
        this._app.planets.nextDefinition.waterRotationSpeed = waterRotationSpeed;
        this._app.applyConfig(save);
    }

    applyPlanetDistance(save = true) {
        if (!this._app) return;
        this._app.planets.layout(this._app.config.transfer.distance);
        this._app.applyConfig(save);
        this._readPlanetPair();
        this._routeDirty = true;
        this._cameraDirty = true;
    }

    getDevelopmentCameraAnchor(out: THREE.Vector3) {
        out.copy(this._currentPosition);
        return true;
    }

    getDevelopmentCameraUp(out: THREE.Vector3) {
        out.copy(this._currentUp);
        return out.lengthSq() > 0.000001;
    }

    getDevelopmentCameraResetDistance() {
        return this._activeCameraProfile().distance;
    }

    onDevelopmentCameraInputCaptureChange(captured: boolean) {
        this._input.setBlocked(captured || this._app?.isGameplayInputBlocked() === true);
    }

    handoffDevelopmentCameraToGameplay(_camera: THREE.Camera, orbitTarget: THREE.Vector3 | null) {
        if (orbitTarget) this._cameraLookAt.copy(orbitTarget);
        else this._cameraLookAt.copy(this._currentPosition);
        return true;
    }

    dispose() {
        this._disposed = true;
        this._input.dispose();
        this._backdrop.dispose();
        this._surfaceGrid.dispose();
        this._debug.dispose();
        this._preview.dispose();
        this._tunnelRender.dispose();
        this._spaceRender.dispose();
        this._root.classList.remove("corn-flight-corridor-editor");
        delete this._root.dataset.corridorState;
        delete this._root.dataset.flightExperience;
        delete this._root.dataset.mouseControl;
        this._app = null;
    }

    private _beginTakeoff(destination: "tunnel" | "space") {
        this._takeoffDestination = destination;
        if (this._app) {
            this._cameraTransitionStartPose.position.copy(this._app.perspectCamera.position);
            this._cameraTransitionStartPose.lookAt.copy(this._cameraLookAt);
            this._cameraTransitionStartPose.up.copy(this._app.perspectCamera.up);
            this._cameraTransitionStartPose.fov = this._app.perspectCamera.fov;
            this._cameraTransitionActive = true;
        }
        this._setState("takeoff");
    }

    private _updateSectorTarget(inputX: number, inputY: number, radiusX: number, radiusY: number) {
        const magnitude = Math.hypot(inputX, inputY);
        if (magnitude <= 0.08) return;
        const angle = Math.round(Math.atan2(inputY, inputX) / SECTOR_ANGLE) * SECTOR_ANGLE;
        const strength = THREE.MathUtils.clamp(magnitude, 0.45, 1);
        this._sectorTargetU = Math.cos(angle) * radiusX * 0.68 * strength;
        this._sectorTargetV = Math.sin(angle) * radiusY * 0.68 * strength;
    }

    private _setState(state: FlightCorridorLabState) {
        const previous = this.state;
        this.state = state;
        this._root.dataset.corridorState = state;
        this._root.dataset.flightExperience = this._experienceForState(state);
        this._stateElapsed = 0;
        if (state === "planetAim" || state === "spaceAim") {
            this._lastAimInputX = Number.NaN;
            this._lastAimInputY = Number.NaN;
            this._lastAimBoost = Number.NaN;
        }
        this._preview.visible = state === "planetAim" || state === "spaceAim";
        const sameCameraShot = (previous === "takeoff" && state === "tunnelCruise")
            || (previous === "tunnelCruise" && state === "capture");
        if (previous === "takeoff" && state !== "takeoff") this._cameraTransitionActive = false;
        if (!sameCameraShot) this._cameraDirty = true;
        this._configDirty = true;
        this._applyDebugVisibility();
    }

    private _experienceForState(state: FlightCorridorLabState) {
        if (state === "planetCruise" || state === "planetAim") return "planet";
        if (state === "spaceCruise" || state === "miss") return "space";
        if (state === "takeoff" && this._takeoffDestination === "space") return "space";
        if (state === "spaceAim" && this._spaceAimReturnState === "spaceCruise") return "space";
        return "tunnel";
    }

    private _createSurfaceSettings(): PlanetSurfaceNavigationSettings {
        const config = this.config ?? createFlightCorridorLabDefaults();
        return {
            cruiseSpeed: config.planet.speed,
            minSpeed: config.planet.minSpeed,
            maxSpeed: config.planet.maxSpeed,
            acceleration: config.planet.acceleration,
            braking: config.planet.braking,
            turnRate: config.planet.turnRate,
            turnResponse: config.planet.turnResponse,
            minAltitude: config.planet.minAltitude,
            maxAltitude: config.planet.maxAltitude,
            altitudeSpeed: config.planet.altitudeSpeed,
            altitudeResponse: config.planet.altitudeResponse,
        };
    }

    private _createSpaceMotionSettings(forceOpenSpace?: boolean): CorridorMotionSettings {
        const config = this.config ?? createFlightCorridorLabDefaults();
        const openSpace = forceOpenSpace ?? (this.config ? this._isOpenSpace() : false);
        const cruiseSpeed = openSpace ? config.openSpace.speed : config.space.speed;
        return {
            minSpeed: Math.min(config.planet.minSpeed, cruiseSpeed * 0.45),
            maxSpeed: cruiseSpeed * 1.65,
            cruiseSpeed,
            acceleration: 2.4,
            braking: 3.2,
            speedResponse: 1,
            localImpulse: config.space.impulse * 235,
            localDrag: config.space.response * 0.72,
            localCentering: 0.35,
            localBoundarySpring: 8,
            maxLocalVelocity: config.space.impulse * 130,
            inputDeadzone: 0.05,
            macroDelay: 0.22,
            macroResponse: 1.7,
            macroReturn: 0.72,
            maxMacroSteerU: config.space.macroSteering,
            maxMacroSteerV: config.space.macroSteering,
        };
    }

    private _createRouteSettings(openSpace = false): InterplanetRouteSettings {
        const config = this.config ?? createFlightCorridorLabDefaults();
        return {
            arcLengthSamples: Math.max(96, config.aim.routeSamples * 2),
            frameSegments: 192,
            radiusU: openSpace ? config.openSpace.radiusX : config.space.radiusX,
            radiusV: openSpace ? config.openSpace.radiusY : config.space.radiusY,
            safetyRadius: 35,
            captureRadius: config.space.captureRadius,
            surfaceContinuationDistance: config.aim.surfaceContinuationDistance,
            departureLift: config.aim.departureLift,
            departureBlendDistance: config.aim.departureBlendDistance,
            cruiseLift: config.aim.cruiseLift,
            arrivalContinuationDistance: config.aim.landingContinuationDistance,
            arrivalLift: Math.max(40, config.aim.cruiseLift * 0.45),
            arrivalBlendDistance: config.aim.arrivalBlendDistance,
            aimLateral: config.aim.steering * 620,
            aimVertical: config.aim.steering * 460,
            boostDistance: config.aim.routeDistance * 0.22 + config.aim.departureBlendDistance * 0.15,
            protectedDistance: config.aim.protectedDistance,
        };
    }

    private _applyRuntimeSettings() {
        this._surface.applySettings(this._createSurfaceSettings());
        this._motion.applySettings(this._createSpaceMotionSettings());
        this._input.setMouseControlEnabled(this.config.controls.mouseEnabled);
        this._root.dataset.mouseControl = this.config.controls.mouseEnabled ? "on" : "off";
        this._preview.setRadius(Math.max(6, Math.min(this.config.space.radiusX, this.config.space.radiusY) * 0.09));
        this._tunnelRender.setOpacity(this.config.space.tunnelOpacity);
        this._spaceRender.setActiveCount(this.config.openSpace.asteroidCount);
        this._backdrop.apply(this.config.editor.smokeOpacity, this.config.editor.smokeDepth);
        this._configDirty = false;
    }

    private _readPlanetPair() {
        if (!this._app) return;
        if (this._activePlanet === 0) {
            this._sourceCenter.copy(this._app.planets.currentCenter);
            this._targetCenter.copy(this._app.planets.nextCenter);
            this._sourceRadius = this._app.planets.currentRadius;
            this._targetRadius = this._app.planets.nextRadius;
        } else {
            this._sourceCenter.copy(this._app.planets.nextCenter);
            this._targetCenter.copy(this._app.planets.currentCenter);
            this._sourceRadius = this._app.planets.nextRadius;
            this._targetRadius = this._app.planets.currentRadius;
        }
    }

    private _activeSurfacePlanet() {
        if (!this._app) return null;
        return this._activePlanet === 0
            ? this._app.planets.currentPlanet
            : this._app.planets.nextPlanet;
    }

    private _targetSurfacePlanet() {
        if (!this._app) return null;
        return this._activePlanet === 0
            ? this._app.planets.nextPlanet
            : this._app.planets.currentPlanet;
    }

    private _samplePlanetSurfaceRadius(
        planet: { quaternion: THREE.Quaternion; getSurfaceRadius(direction: THREE.Vector3): number } | null,
        worldNormal: THREE.Vector3,
        fallback: number,
    ) {
        if (!planet || worldNormal.lengthSq() < 0.000001) return fallback;
        this._planetInverseRotation.copy(planet.quaternion).invert();
        this._planetLocalNormal.copy(worldNormal).applyQuaternion(this._planetInverseRotation).normalize();
        const radius = Number(planet.getSurfaceRadius(this._planetLocalNormal));
        return Number.isFinite(radius) && radius > 0 ? radius : fallback;
    }

    private _resetSurfaceToActive(preserveFrame: boolean) {
        this._readPlanetPair();
        if (preserveFrame) {
            this._resetNormal.copy(this._surface.surfaceNormal);
            this._resetForward.copy(this._surface.forward);
        } else {
            this._resetNormal.copy(this._targetCenter).sub(this._sourceCenter).normalize();
            this._resetForward.crossVectors(WORLD_UP, this._resetNormal);
            if (this._resetForward.lengthSq() < 0.0001) this._resetForward.crossVectors(Z_AXIS, this._resetNormal);
            this._resetForward.normalize();
        }
        this._surface.reset(
            this._sourceCenter,
            this._sourceRadius,
            this._resetNormal,
            this._resetForward,
            this.config?.planet.altitude ?? 48,
            preserveFrame ? this._surface.speed : this.config?.planet.speed ?? 180,
        );
        this._environmentBlend = 0;
        this._routeEnvironmentStart = 0;
        this._routeEnvironmentEnd = 1;
        this._heroPathCount = 0;
        this.boost = 0;
        this._setState("planetCruise");
        this._rebuildSurfaceGrid();
    }

    private _rebuildSurfaceGrid() {
        this._readPlanetPair();
        this._surfaceGrid.rebuild(
            this._sourceCenter,
            this._sourceRadius,
            this.config.planet.longitudeSegments,
            this.config.planet.latitudeSegments,
            this._sampleActivePlanetRadius,
        );
        this._surfaceGrid.visible = this.config.debug.surfaceGrid;
    }

    private _readRouteStart() {
        if (this._isInSpace()) {
            this._routeStartPosition.copy(this._motion.state.position);
            this._routeStartForward.copy(this._motion.state.velocity);
            if (this._routeStartForward.lengthSq() < 0.000001) {
                this._routeStartForward.copy(this._motion.state.sample.tangent);
            } else {
                this._routeStartForward.normalize();
            }
            this._routeStartUp.copy(this._motion.state.sample.up);
        } else {
            this._routeStartPosition.copy(this._surface.position);
            this._routeStartForward.copy(this._surface.forward);
            this._routeStartUp.copy(this._surface.up);
        }
    }

    private _rebuildSpaceRoute(inputX: number, inputY: number) {
        this._buildInterplanetRoute(this._candidateRoute, inputX, inputY);
        this._lastAimInputX = inputX;
        this._lastAimInputY = inputY;
        this._lastAimBoost = this.boost;
        this._cameraRoute.sampler = this._candidateRoute;
        this._preview.updateFromSampler(this.config.aim.routeSamples, (progress, target) => {
            this._candidateRoute.sampleCenterline(progress * this._candidateRoute.length, target, this._travel);
            return target;
        });
        this._preview.visible = this.state === "planetAim" || this.state === "spaceAim";
        if (this._isActiveCameraDebugEnabled() || this.config.debug.occlusion) this._cameraDirty = true;
    }

    private _applyLiveRouteSettings() {
        this._routeDirty = false;
        if (this.state === "planetAim" || this.state === "spaceAim") {
            this._rebuildSpaceRoute(this._input.axes.x, this._input.axes.y);
            return;
        }
        const openSpaceTakeoff = this.state === "takeoff" && this._takeoffDestination === "space";
        if (this.state === "spaceCruise" || this.state === "miss" || openSpaceTakeoff) {
            this._activeRoute.buildMissContinuation({
                startPosition: this._motion.state.position,
                startTangent: this._motion.state.sample.tangent,
                startUp: this._motion.state.sample.up,
                distance: this.config.capture.missContinuationDistance,
                aimX: this._motion.state.macroSteerU,
                aimY: this._motion.state.macroSteerV,
                settings: this._createRouteSettings(true),
            });
            this._rebaseMotionAlongWorldVelocity(this._activeRoute);
        } else if (this.state === "takeoff" || this.state === "tunnelCruise" || this.state === "capture") {
            this._buildInterplanetRoute(
                this._activeRoute,
                this._motion.state.macroSteerU,
                this._motion.state.macroSteerV,
            );
            this._captureDecisionMade = false;
            this._rebaseMotionAlongWorldVelocity(this._activeRoute);
            // A changed landing mesh invalidates an in-progress capture. Resume
            // tunnel gameplay on the rebuilt continuous route and capture again.
            if (this.state === "capture") this._setState("tunnelCruise");
        } else {
            return;
        }
        this._cameraRoute.sampler = this._activeRoute;
        this._cameraDirty = true;
    }

    private _buildInterplanetRoute(route: InterplanetRoutePlan, inputX: number, inputY: number) {
        this._readPlanetPair();
        this._readRouteStart();
        const buildInput = {
            startPosition: this._routeStartPosition,
            startTangent: this._routeStartForward,
            startUp: this._routeStartUp,
            source: { center: this._sourceCenter, radius: this._sourceRadius },
            target: { center: this._targetCenter, radius: this._targetRadius },
            altitude: this.config.planet.altitude,
            aimX: inputX,
            aimY: inputY,
            boost: this.boost,
            startOnSurface: !this._isInSpace(),
            settings: this._createRouteSettings(false),
        };
        route.build(buildInput);
        const targetSurfaceRadius = this._samplePlanetSurfaceRadius(
            this._targetSurfacePlanet(),
            route.landingNormal,
            this._targetRadius,
        );
        if (Math.abs(targetSurfaceRadius - this._targetRadius) > 0.001) {
            buildInput.target = { center: this._targetCenter, radius: targetSurfaceRadius };
            route.build(buildInput);
        }
    }

    private _updateCaptureDecision() {
        if (
            this._captureDecisionMade
            || !this._activeRoute.hasLanding
            || this.state === "planetAim"
            || this.state === "spaceAim"
            || this.state === "capture"
        ) return;
        const decisionDistance = Math.max(
            this._activeRoute.captureStartDistance,
            this._activeRoute.length - this.config.capture.decisionDistance,
        );
        if (this._motion.state.distance < decisionDistance) return;
        this._captureDecisionMade = true;
        const result = this._captureResolver.evaluate({
            position: this._motion.state.position,
            velocity: this._motion.state.velocity,
            tangent: this._motion.state.sample.tangent,
            landingPosition: this._activeRoute.landingPosition,
            landingTangent: this._activeRoute.landingTangent,
            captureRadius: this.config.space.captureRadius,
            maxApproachAngle: this.config.capture.maxApproachAngle,
            maxLateralSpeed: this.config.capture.maxLateralSpeed,
        });
        const forcedMiss = this._forceNextMiss;
        this._forceNextMiss = false;
        if (result.eligible && !forcedMiss) this._setState("capture");
        else this._startMissRoute();
    }

    private _startMissRoute(transitionToOpenSpace = true) {
        this._activeRoute.buildMissContinuation({
            startPosition: this._motion.state.position,
            startTangent: this._motion.state.sample.tangent,
            startUp: this._motion.state.sample.up,
            distance: this.config.capture.missContinuationDistance,
            aimX: this._motion.state.macroSteerU,
            aimY: this._motion.state.macroSteerV,
            settings: this._createRouteSettings(true),
        });
        this._rebaseMotionAlongWorldVelocity(this._activeRoute);
        this._cameraRoute.sampler = this._activeRoute;
        this._cameraStartPosePending = true;
        this._sectorTargetU = 0;
        this._sectorTargetV = 0;
        if (transitionToOpenSpace && this.state !== "spaceCruise") this._beginTakeoff("space");
        else this._setState("spaceCruise");
    }

    private _continueMissRoute() {
        this._captureDecisionMade = true;
        this._startMissRoute(false);
    }

    private _updateMacroRoute(delta: number) {
        if (this.state !== "tunnelCruise" && this.state !== "spaceCruise") return;
        this._macroRouteElapsed += delta;
        if (this._macroRouteElapsed < 0.32) return;
        this._macroRouteElapsed = 0;
        const steerU = this._motion.state.macroSteerU;
        const steerV = this._motion.state.macroSteerV;
        if (
            Math.abs(steerU - this._lastMacroSteerU) < 0.045
            && Math.abs(steerV - this._lastMacroSteerV) < 0.045
        ) return;
        this._lastMacroSteerU = steerU;
        this._lastMacroSteerV = steerV;
        if (this.state === "spaceCruise") {
            this._activeRoute.buildMissContinuation({
                startPosition: this._motion.state.position,
                startTangent: this._motion.state.sample.tangent,
                startUp: this._motion.state.sample.up,
                distance: this.config.capture.missContinuationDistance,
                aimX: steerU,
                aimY: steerV,
                settings: this._createRouteSettings(true),
            });
        } else {
            this._buildInterplanetRoute(this._activeRoute, steerU, steerV);
            this._captureDecisionMade = false;
            this._routeEnvironmentStart = this._environmentBlend;
            this._routeEnvironmentEnd = 1;
        }
        this._rebaseMotionAlongWorldVelocity(this._activeRoute);
        this._cameraRoute.sampler = this._activeRoute;
        this._cameraStartPosePending = true;
        this._cameraDirty = true;
    }

    private _completeCapture() {
        if (!this._app || !this._activeRoute.hasLanding) return;
        const arrivalSpeed = this._motion.state.speed;
        this._routeStartPosition.copy(this._motion.state.position);
        this._routeStartForward.copy(this._motion.state.velocity);
        if (this._routeStartForward.lengthSq() < 0.000001) {
            this._routeStartForward.copy(this._activeRoute.landingTangent);
        } else {
            this._routeStartForward.normalize();
        }
        this._app.promoteEditorPlanetCluster(true);
        this._activePlanet = 0;
        this._readPlanetPair();
        this._resetNormal.copy(this._routeStartPosition).sub(this._sourceCenter).normalize();
        this._resetForward.copy(this._routeStartForward);
        const surfaceRadius = this._samplePlanetSurfaceRadius(
            this._activeSurfacePlanet(),
            this._resetNormal,
            this._sourceRadius,
        );
        const arrivalAltitude = THREE.MathUtils.clamp(
            this._routeStartPosition.distanceTo(this._sourceCenter) - surfaceRadius,
            this.config.planet.minAltitude,
            this.config.planet.maxAltitude,
        );
        this._surface.reset(
            this._sourceCenter,
            this._sourceRadius,
            this._resetNormal,
            this._resetForward,
            arrivalAltitude,
            Math.min(this.config.planet.maxSpeed, Math.max(this.config.planet.minSpeed, arrivalSpeed)),
        );
        this._environmentBlend = 0;
        this._routeEnvironmentStart = 0;
        this._routeEnvironmentEnd = 1;
        this._heroPathCount = 0;
        this.boost = 0;
        this._captureDecisionMade = false;
        this._setState("planetCruise");
        this._rebuildSurfaceGrid();
    }

    private _rebaseMotionAlongWorldVelocity(route: InterplanetRoutePlan) {
        const worldSpeed = this._motion.state.velocity.length();
        this._motion.rebasePreservingState(route, {
            speed: worldSpeed > 0.001 ? worldSpeed : this._motion.state.speed,
            u: 0,
            v: 0,
            uVelocity: 0,
            vVelocity: 0,
        });
    }

    private _rebuildCameraPlan() {
        if (!this._app) return;
        if (this.state === "planetCruise") {
            this._updateSurfaceCameraPath();
            this._cameraDirty = false;
            return;
        }
        this._readPlanetPair();
        const aiming = this.state === "planetAim" || this.state === "spaceAim";
        const mode: CorridorCameraMode = this.state === "planetAim"
            ? "planetAim"
            : this.state === "spaceAim"
                ? "spaceAim"
                : "spaceChase";
        this._copyCameraProfile(this._cameraSettings.profiles.planetSide, this.config.camera.surface);
        this._copyCameraProfile(this._cameraSettings.profiles.planetAim, this.config.camera.planetAim);
        this._copyCameraProfile(
            this._cameraSettings.profiles.spaceChase,
            this._isOpenSpace() ? this.config.camera.spaceChase : this.config.camera.tunnelChase,
        );
        this._copyCameraProfile(this._cameraSettings.profiles.spaceAim, this.config.camera.spaceAim);
        this._copyCameraProfile(this._cameraSettings.profiles.capture, this.config.camera.capture);
        this._cameraSettings.aspect = Math.max(0.1, this._app.perspectCamera.aspect);
        this._cameraSettings.occlusion.spherePadding = this.config.cameraSafety.occlusionMargin;
        this._cameraSettings.occlusion.sideHysteresis = this.config.cameraSafety.sideHysteresis;
        const plannedRoute = this.state === "planetAim" || this.state === "spaceAim"
            ? this._candidateRoute
            : this._activeRoute;
        this._cameraRoute.sampler = plannedRoute;
        this._cameraPlanStartPose.position.copy(this._app.perspectCamera.position);
        this._cameraPlanStartPose.lookAt.copy(this._cameraLookAt);
        this._cameraPlanStartPose.up.copy(this._app.perspectCamera.up);
        this._cameraPlanStartPose.fov = this._app.perspectCamera.fov;
        let endPose: CorridorCameraPose | undefined;
        if (plannedRoute.hasLanding) {
            this._landingCameraSample.position.copy(plannedRoute.landingPosition);
            this._landingCameraSample.tangent.copy(plannedRoute.landingTangent);
            this._landingCameraSample.up.copy(plannedRoute.landingUp);
            this._landingCameraSample.right.copy(plannedRoute.landingRight);
            this._buildSurfaceCameraPose(
                this._landingCameraSample,
                this.config.camera.surface,
                this._cameraPlanEndPose,
            );
            endPose = this._cameraPlanEndPose;
        }
        const cameraCaptureDistance = Math.max(
            this.config.capture.decisionDistance,
            this.config.aim.arrivalBlendDistance + this.config.aim.landingContinuationDistance,
        );
        const captureStartProgress = plannedRoute.hasLanding && plannedRoute.length > 0
            ? THREE.MathUtils.clamp(
                (plannedRoute.length - cameraCaptureDistance) / plannedRoute.length,
                0,
                1,
            )
            : 1;
        this._cameraPlanner.build({
            route: this._cameraRoute,
            settings: this._cameraSettings,
            mode,
            sourcePlanet: { center: this._sourceCenter, radius: this._sourceRadius },
            targetPlanet: { center: this._targetCenter, radius: this._targetRadius },
            startPose: !aiming && this._cameraStartPosePending ? this._cameraPlanStartPose : undefined,
            endPose,
            captureWeight: plannedRoute.hasLanding
                ? (progress) => THREE.MathUtils.smootherstep(progress, captureStartProgress, 1)
                : 0,
        });
        for (let index = 0; index < this._cameraPath.length; index += 1) {
            this._cameraPlanner.sample(index / (this._cameraPath.length - 1), this._cameraPathPose);
            this._cameraPath[index].copy(this._cameraPathPose.position);
        }
        this._cameraStartPosePending = false;
        this._cameraDirty = false;
    }

    private _buildAimOverviewPose() {
        if (!this._app) return;
        this._readPlanetPair();
        const profile = this.state === "planetAim"
            ? this.config.camera.planetAim
            : this.config.camera.spaceAim;
        this._aimOverviewCenter.copy(this._sourceCenter).add(this._targetCenter).multiplyScalar(0.5);
        this._aimOverviewAxis.copy(this._targetCenter).sub(this._sourceCenter);
        if (this._aimOverviewAxis.lengthSq() < 0.000001) this._aimOverviewAxis.copy(this._currentForward);
        this._aimOverviewAxis.normalize();
        const framingRadius = Math.max(
            this._aimOverviewCenter.distanceTo(this._sourceCenter) + this._sourceRadius,
            this._aimOverviewCenter.distanceTo(this._targetCenter) + this._targetRadius,
            this._aimOverviewCenter.distanceTo(this._currentPosition) + 140,
        );
        const halfVerticalFov = THREE.MathUtils.degToRad(profile.fov * 0.5);
        const halfHorizontalFov = Math.atan(
            Math.tan(halfVerticalFov) * Math.max(0.1, this._app.perspectCamera.aspect),
        );
        const limitingHalfFov = Math.max(0.08, Math.min(halfVerticalFov, halfHorizontalFov));
        const distance = framingRadius / Math.sin(limitingHalfFov) * 1.08 + profile.distance * 0.35;
        this._aimOverviewRadial.copy(this._app.perspectCamera.position).sub(this._aimOverviewCenter)
            .addScaledVector(
                this._aimOverviewAxis,
                -this._aimOverviewRadial.dot(this._aimOverviewAxis),
            );
        if (this._aimOverviewRadial.lengthSq() < 0.000001) {
            this._aimOverviewRadial.copy(this._currentUp)
                .addScaledVector(this._aimOverviewAxis, -this._currentUp.dot(this._aimOverviewAxis));
        }
        if (this._aimOverviewRadial.lengthSq() < 0.000001) this._aimOverviewRadial.copy(this._currentRight);
        this._aimOverviewRadial.normalize();
        this._aimOverviewUp.crossVectors(this._aimOverviewAxis, this._aimOverviewRadial).normalize();
        if (this._aimOverviewUp.dot(this._currentUp) < 0) this._aimOverviewUp.multiplyScalar(-1);
        this._cameraAimPose.position.copy(this._aimOverviewCenter)
            .addScaledVector(this._aimOverviewRadial, distance)
            .addScaledVector(this._aimOverviewUp, profile.height)
            .addScaledVector(this._aimOverviewAxis, profile.lateral);
        this._cameraAimPose.lookAt.copy(this._aimOverviewCenter)
            // The fixed system pane occupies the right-hand safe area. Bias the
            // optical centre towards the destination so both planets and the
            // complete candidate route remain visible in the gameplay viewport.
            .addScaledVector(this._aimOverviewAxis, profile.lookAhead + framingRadius * 0.66);
        this._cameraAimPose.up.copy(this._aimOverviewUp);
        this._cameraAimPose.fov = profile.fov;
    }

    private _copyCameraProfile(target: any, source: FlightCorridorCameraProfileConfig) {
        target.distance = source.distance;
        target.height = source.height;
        target.lateral = source.lateral;
        target.lookAhead = source.lookAhead;
        target.fov = source.fov;
    }

    private _buildSurfaceCameraPose(
        sample: CorridorSample,
        profile: FlightCorridorCameraProfileConfig,
        target: CorridorCameraPose,
    ) {
        target.position.copy(sample.position)
            .addScaledVector(sample.tangent, -profile.distance)
            .addScaledVector(sample.up, profile.height)
            .addScaledVector(sample.right, profile.lateral);
        target.lookAt.copy(sample.position).addScaledVector(sample.tangent, profile.lookAhead);
        target.up.copy(sample.up);
        target.fov = profile.fov;
        return target;
    }

    private _updateSurfaceCameraPath() {
        const profile = this.config.camera.surface;
        for (let index = 0; index < this._cameraPath.length; index += 1) {
            const distance = index / (this._cameraPath.length - 1) * this.config.planet.previewDistance;
            this._surface.sampleAhead(distance, this._surfaceSample);
            this._buildSurfaceCameraPose(this._surfaceSample, profile, this._cameraPathPose);
            this._cameraPath[index].copy(this._cameraPathPose.position);
        }
    }

    private _updateCamera(app: CornFlightApp, delta: number) {
        const aiming = this.state === "planetAim" || this.state === "spaceAim";
        const aimResponse = 1 - Math.exp(-5.2 * delta);
        this._cameraAimBlend = THREE.MathUtils.lerp(
            this._cameraAimBlend,
            aiming ? 1 : 0,
            aimResponse,
        );

        let profile = this._activeCameraProfile();
        if (this.state === "planetAim") {
            this._chaseCameraRig.writePose(this._cameraFrame, this.config.camera.surface, this._cameraChasePose);
            this._chaseCameraRig.blendPoses(
                this._cameraChasePose,
                this._cameraAimPose,
                this._cameraAimBlend,
                this._cameraPose,
            );
            profile = this.config.camera.planetAim;
        } else if (this.state === "spaceAim") {
            const baseProfile = this._spaceAimReturnState === "spaceCruise"
                ? this.config.camera.spaceChase
                : this.config.camera.tunnelChase;
            this._chaseCameraRig.writePose(this._cameraFrame, baseProfile, this._cameraChasePose);
            this._chaseCameraRig.blendPoses(
                this._cameraChasePose,
                this._cameraAimPose,
                this._cameraAimBlend,
                this._cameraPose,
            );
            profile = this.config.camera.spaceAim;
        } else if (this.state === "takeoff") {
            const takeoffProfile = this._takeoffDestination === "space"
                ? this.config.camera.spaceChase
                : this.config.camera.tunnelChase;
            this._chaseCameraRig.writePose(this._cameraFrame, takeoffProfile, this._cameraAimPose);
            if (this._cameraTransitionActive) this._cameraChasePose.position.copy(this._cameraTransitionStartPose.position);
            else this._chaseCameraRig.writePose(this._cameraFrame, this.config.camera.surface, this._cameraChasePose);
            if (this._cameraTransitionActive) {
                this._cameraChasePose.lookAt.copy(this._cameraTransitionStartPose.lookAt);
                this._cameraChasePose.up.copy(this._cameraTransitionStartPose.up);
                this._cameraChasePose.fov = this._cameraTransitionStartPose.fov;
            }
            const takeoffWeight = THREE.MathUtils.smootherstep(
                this._stateElapsed,
                0,
                TAKEOFF_TRANSITION_DURATION,
            );
            this._chaseCameraRig.blendPoses(
                this._cameraChasePose,
                this._cameraAimPose,
                takeoffWeight,
                this._cameraPose,
            );
            profile = takeoffProfile;
        } else if (this.state === "capture" && this._activeRoute.length > 0) {
            this._chaseCameraRig.writePose(this._cameraFrame, this.config.camera.capture, this._cameraChasePose);
            this._chaseCameraRig.writePose(this._cameraFrame, this.config.camera.surface, this._cameraAimPose);
            const captureStart = this._activeRoute.captureStartDistance / this._activeRoute.length;
            const routeProgress = THREE.MathUtils.clamp(
                this._motion.state.distance / this._activeRoute.length,
                0,
                1,
            );
            const captureWeight = THREE.MathUtils.smootherstep(routeProgress, captureStart, 1);
            this._chaseCameraRig.blendPoses(
                this._cameraChasePose,
                this._cameraAimPose,
                captureWeight,
                this._cameraPose,
            );
            profile = this.config.camera.capture;
        } else {
            this._chaseCameraRig.writePose(this._cameraFrame, profile, this._cameraPose);
        }
        this._keepCameraOutsidePlanets(this._cameraPose.position);
        const damping = profile.damping;
        const response = 1 - Math.exp(-damping * delta);
        app.perspectCamera.position.lerp(this._cameraPose.position, response);
        app.perspectCamera.up.lerp(this._cameraPose.up, response).normalize();
        this._cameraLookAt.lerp(this._cameraPose.lookAt, response);
        app.perspectCamera.lookAt(this._cameraLookAt);
        const nextFov = THREE.MathUtils.lerp(app.perspectCamera.fov, this._cameraPose.fov, response);
        if (Math.abs(nextFov - app.perspectCamera.fov) > 0.001) {
            app.perspectCamera.fov = nextFov;
            app.perspectCamera.updateProjectionMatrix();
        }
    }

    private _keepCameraOutsidePlanets(position: THREE.Vector3) {
        const padding = this.config.cameraSafety.occlusionMargin;
        this._cameraSafetyDesired.copy(position);
        this._pushCameraOutsideSphere(position, this._sourceCenter, this._sourceRadius + padding);
        this._pushCameraOutsideSphere(position, this._targetCenter, this._targetRadius + padding);
        if (!this._cameraRayBlocked(position)) return;

        const clearance = Math.max(this._sourceRadius, this._targetRadius) + padding;
        let bestScore = Infinity;
        let bestSide = this._cameraSafetySide;
        for (const factor of [0.28, 0.52, 0.82, 1.12]) {
            const oppositeSide = (this._cameraSafetySide * -1) as -1 | 1;
            for (const side of [this._cameraSafetySide, oppositeSide] as const) {
                this._cameraSafetyCandidate.copy(this._cameraSafetyDesired)
                    .addScaledVector(this._currentRight, clearance * factor * side)
                    .addScaledVector(this._currentUp, clearance * factor * 0.18);
                this._pushCameraOutsideSphere(
                    this._cameraSafetyCandidate,
                    this._sourceCenter,
                    this._sourceRadius + padding,
                );
                this._pushCameraOutsideSphere(
                    this._cameraSafetyCandidate,
                    this._targetCenter,
                    this._targetRadius + padding,
                );
                if (this._cameraRayBlocked(this._cameraSafetyCandidate)) continue;
                const sidePenalty = side === this._cameraSafetySide
                    ? 1
                    : 1 + this.config.cameraSafety.sideHysteresis;
                const score = this._cameraSafetyCandidate.distanceToSquared(this._cameraSafetyDesired) * sidePenalty;
                if (score >= bestScore) continue;
                bestScore = score;
                bestSide = side;
                this._cameraSafetyBest.copy(this._cameraSafetyCandidate);
            }
            if (Number.isFinite(bestScore)) break;
        }
        if (Number.isFinite(bestScore)) {
            position.copy(this._cameraSafetyBest);
            this._cameraSafetySide = bestSide;
            return;
        }
        position.addScaledVector(this._currentUp, clearance * 0.8);
        this._pushCameraOutsideSphere(position, this._sourceCenter, this._sourceRadius + padding);
        this._pushCameraOutsideSphere(position, this._targetCenter, this._targetRadius + padding);
    }

    private _cameraRayBlocked(position: THREE.Vector3) {
        return this._sphereBlocksRay(position, this._currentPosition, this._sourceCenter, this._sourceRadius)
            || this._sphereBlocksRay(position, this._currentPosition, this._targetCenter, this._targetRadius);
    }

    private _pushCameraOutsideSphere(position: THREE.Vector3, center: THREE.Vector3, radius: number) {
        this._travel.copy(position).sub(center);
        const lengthSq = this._travel.lengthSq();
        if (lengthSq >= radius * radius) return;
        if (lengthSq < 0.000001) this._travel.copy(this._currentUp);
        position.copy(center).add(this._travel.setLength(radius + 0.01));
    }

    private _activeCameraProfile() {
        if (this.state === "planetCruise") return this.config.camera.surface;
        if (this.state === "planetAim") return this.config.camera.planetAim;
        if (this.state === "spaceAim") return this.config.camera.spaceAim;
        if (this.state === "capture") return this.config.camera.capture;
        if (this.state === "spaceCruise") return this.config.camera.spaceChase;
        return this.config.camera.tunnelChase;
    }

    private _updatePreview() {
        this._preview.visible = this.state === "planetAim" || this.state === "spaceAim";
    }

    private _updateExperienceVisuals() {
        const tunnelActive = this._experienceForState(this.state) === "tunnel"
            && this.state !== "planetAim";
        const tunnelRoute = this._activeRoute;
        this._tunnelRender.setVisible(tunnelActive && tunnelRoute.length > 0);
        if (this._tunnelRender.visible) {
            const startDistance = this._isInSpace() ? this._motion.state.distance : 0;
            this._tunnelRender.update(
                tunnelRoute,
                startDistance,
                this.config.space.tunnelLookAhead,
            );
        }

        const openSpace = this._isOpenSpace();
        this._spaceRender.setVisible(openSpace);
        if (openSpace) {
            const frame = this._motion.state.sample;
            const baseRadius = Math.max(1, frame.radiusU, frame.radiusV);
            this._spaceRender.update(
                frame,
                this._spaceVisualPhase,
                frame.position,
                this.config.openSpace.asteroidSpread / baseRadius,
                this.config.openSpace.asteroidDepth / 3400,
            );
        }
    }

    private _updateDebug(inputX: number, inputY: number) {
        if (!this._hasAnyDebug()) return;
        const inSpace = this._isInSpace();
        let corridorSamples: FlightCorridorDebugSample[] = EMPTY_DEBUG_SAMPLES;
        const previewRoute = this.state === "planetAim" || this.state === "spaceAim"
            ? this._candidateRoute
            : this._activeRoute;
        const corridorRoute = inSpace ? this._activeRoute : previewRoute;
        if (inSpace && this.config.debug.spaceCorridor) {
            const count = this._debugSamples.length;
            for (let index = 0; index < count; index += 1) {
                corridorRoute.sample(index / (count - 1) * corridorRoute.length, this._debugSample);
                const target = this._debugSamples[index];
                (target.center as THREE.Vector3).copy(this._debugSample.position);
                (target.right as THREE.Vector3).copy(this._debugSample.right);
                (target.up as THREE.Vector3).copy(this._debugSample.up);
                target.radiusX = this._debugSample.radiusU;
                target.radiusY = this._debugSample.radiusV;
            }
            corridorSamples = this._debugSamples;
        }
        if (!inSpace && this.config.debug.surfaceCamera) this._updateSurfaceCameraPath();
        this._debugInput.copy(this._currentRight).multiplyScalar(inputX)
            .addScaledVector(this._currentUp, inputY);
        let captureGate: FlightCorridorDebugFrameMarker | null = null;
        let landingFrame: FlightCorridorDebugFrameMarker | null = null;
        if (this.config.debug.spaceCorridor && previewRoute.hasLanding) {
            previewRoute.sample(previewRoute.captureStartDistance, this._captureGateSample);
            (this._captureGateDebug.origin as THREE.Vector3).copy(this._captureGateSample.position);
            (this._captureGateDebug.right as THREE.Vector3).copy(this._captureGateSample.right);
            (this._captureGateDebug.up as THREE.Vector3).copy(this._captureGateSample.up);
            (this._captureGateDebug.forward as THREE.Vector3).copy(this._captureGateSample.tangent);
            this._captureGateDebug.radius = this.config.space.captureRadius;
            (this._landingFrameDebug.origin as THREE.Vector3).copy(previewRoute.landingPosition);
            (this._landingFrameDebug.right as THREE.Vector3).copy(previewRoute.landingRight);
            (this._landingFrameDebug.up as THREE.Vector3).copy(previewRoute.landingUp);
            (this._landingFrameDebug.forward as THREE.Vector3).copy(previewRoute.landingTangent);
            captureGate = this._captureGateDebug;
            landingFrame = this._landingFrameDebug;
        }
        if (this._isActiveCameraDebugEnabled() || this.config.debug.occlusion) this._updateCameraDebugGeometry();
        this._debug.updateFrame({
            corridorSamples,
            heroPath: this._heroPath,
            heroPathCount: this._heroPathCount,
            cameraPath: this._cameraPath,
            cameraFrustumCorners: this._frustumCorners,
            occlusionRays: this._occlusionRays,
            inputVector: {
                origin: this._currentPosition,
                vector: this._debugInput,
                scale: 150,
            },
            captureGate,
            landingFrame,
        });
    }

    private _applyDebugVisibility() {
        if (!this.config) return;
        const cameraDebug = this._isActiveCameraDebugEnabled();
        this._surfaceGrid.visible = this.config.debug.surfaceGrid;
        this._debug.setEnabled(this._hasAnyDebug());
        this._debug.setLayerVisibility({
            corridor: this.config.debug.spaceCorridor,
            centerline: this.config.debug.spaceCorridor,
            heroPath: this.config.debug.motion,
            cameraPath: cameraDebug,
            cameraFrustum: cameraDebug,
            occlusionRays: this.config.debug.occlusion,
            inputVector: this.config.debug.motion,
            captureGeometry: this.config.debug.spaceCorridor,
        });
    }

    private _isActiveCameraDebugEnabled() {
        if (this.state === "planetCruise") return this.config.debug.surfaceCamera;
        if (this.state === "planetAim") return this.config.debug.planetAimCamera;
        if (this.state === "spaceAim") return this.config.debug.spaceAimCamera;
        if (this.state === "capture") return this.config.debug.captureCamera;
        if (this.state === "spaceCruise" || this.state === "miss") return this.config.debug.spaceCamera;
        return this.config.debug.tunnelCamera;
    }

    private _hasAnyDebug() {
        const debug = this.config.debug;
        return debug.surfaceCamera || debug.planetAimCamera || debug.spaceAimCamera || debug.spaceCorridor
            || debug.tunnelCamera || debug.spaceCamera || debug.captureCamera || debug.motion || debug.occlusion;
    }

    private _updateCameraDebugGeometry() {
        if (!this._app) return;
        const camera = this._app.perspectCamera;
        for (let index = 0; index < this._frustumCorners.length; index += 1) {
            const point = FRUSTUM_NDC[index];
            this._frustumCorners[index].set(point[0], point[1], point[2]).unproject(camera);
        }
        const heroRay = this._occlusionRays[0];
        (heroRay.from as THREE.Vector3).copy(camera.position);
        (heroRay.to as THREE.Vector3).copy(this._currentPosition);
        heroRay.blocked = this._sphereBlocksRay(heroRay.from, heroRay.to, this._sourceCenter, this._sourceRadius)
            || this._sphereBlocksRay(heroRay.from, heroRay.to, this._targetCenter, this._targetRadius);
        const targetRay = this._occlusionRays[1];
        (targetRay.from as THREE.Vector3).copy(camera.position);
        (targetRay.to as THREE.Vector3).copy(this._targetCenter);
        targetRay.blocked = this._sphereBlocksRay(targetRay.from, targetRay.to, this._sourceCenter, this._sourceRadius);
    }

    private _sphereBlocksRay(
        from: Readonly<{ x: number; y: number; z: number }>,
        to: Readonly<{ x: number; y: number; z: number }>,
        center: Readonly<{ x: number; y: number; z: number }>,
        radius: number,
    ) {
        this._rayDirection.set(to.x - from.x, to.y - from.y, to.z - from.z);
        const length = this._rayDirection.length();
        if (length <= 0.0001) return false;
        this._rayDirection.multiplyScalar(1 / length);
        this._rayToCenter.set(center.x - from.x, center.y - from.y, center.z - from.z);
        const projection = THREE.MathUtils.clamp(this._rayToCenter.dot(this._rayDirection), 0, length);
        this._rayClosest.set(from.x, from.y, from.z).addScaledVector(this._rayDirection, projection);
        const dx = this._rayClosest.x - center.x;
        const dy = this._rayClosest.y - center.y;
        const dz = this._rayClosest.z - center.z;
        return dx * dx + dy * dy + dz * dz < radius * radius && projection < length - 24;
    }

    private _readCurrentFrame() {
        if (this._isInSpace()) {
            this._currentPosition.copy(this._motion.state.position);
            this._currentForward.copy(this._motion.state.sample.tangent);
            this._currentUp.copy(this._motion.state.sample.up);
            this._currentRight.copy(this._motion.state.sample.right);
            this._currentOrientation.copy(this._motion.state.orientation);
        } else {
            this._currentPosition.copy(this._surface.position);
            this._currentForward.copy(this._surface.forward);
            this._currentUp.copy(this._surface.up);
            this._currentRight.copy(this._surface.right);
            this._currentOrientation.copy(this._surface.orientation);
        }
    }

    private _readCurrentSpeed() {
        return this._isInSpace() ? this._motion.state.speed : this._surface.speed;
    }

    private _isInSpace() {
        return this.state === "takeoff" || this.state === "tunnelCruise" || this.state === "spaceCruise" || this.state === "spaceAim"
            || this.state === "capture" || this.state === "miss";
    }

    private _isOpenSpace() {
        return this.state === "spaceCruise"
            || (this.state === "takeoff" && this._takeoffDestination === "space")
            || (this.state === "spaceAim" && this._spaceAimReturnState === "spaceCruise")
            || this.state === "miss";
    }

    private _appendHeroPath() {
        if (!this.config.debug.motion) return;
        if (this._heroPathCount < this._heroPath.length) {
            this._heroPath[this._heroPathCount].copy(this._currentPosition);
            this._heroPathCount += 1;
            return;
        }
        const point = this._heroPath[0];
        for (let index = 1; index < this._heroPath.length; index += 1) this._heroPath[index - 1] = this._heroPath[index];
        point.copy(this._currentPosition);
        this._heroPath[this._heroPath.length - 1] = point;
    }
}
