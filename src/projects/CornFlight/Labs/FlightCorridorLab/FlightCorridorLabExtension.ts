import * as THREE from "three";
import type CornFlightApp from "../../CornFlightApp";
import type { CornFlightAppExtension } from "../../CornFlightApp";
import {
    CorridorMotionController,
    CorridorSample,
    type CorridorMotionSettings,
    type CorridorSampler,
    ParallelTransportCorridorSampler,
    PlanetSurfaceNavigator,
    type PlanetSurfaceNavigationSettings,
    SpaceSplineSampler,
} from "./Corridor";
import {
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

const X_AXIS = new THREE.Vector3(1, 0, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const EMPTY_DEBUG_SAMPLES: FlightCorridorDebugSample[] = [];
const FRUSTUM_NDC = [
    [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
    [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
] as const;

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
    private readonly _preview = new RoutePreviewMesh({ maxSamples: 256, radialSegments: 7, radius: 6.5 });
    private readonly _cameraPlanner = new CorridorVisibilityCameraPlanner();
    private readonly _cameraSettings = createCorridorCameraPlannerSettings();
    private readonly _cameraRoute = new CorridorCameraRouteAdapter();
    private readonly _cameraPose: CorridorCameraPose = {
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
    private readonly _spaceControlPoints = [
        new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(),
        new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(),
    ];
    private readonly _spaceCenterline = new SpaceSplineSampler({
        controlPoints: this._spaceControlPoints,
        arcLengthSamples: 192,
    });
    private readonly _spaceSampler = new ParallelTransportCorridorSampler(this._spaceCenterline, {
        frameSegments: 160,
        initialUp: new THREE.Vector3(0, 1, 0),
        radiusU: 190,
        radiusV: 135,
        safetyRadius: 35,
        captureRadius: 260,
    });
    private readonly _motion = new CorridorMotionController(this._createSpaceMotionSettings());
    private _activePlanet: 0 | 1 = 0;
    private _stateElapsed = 0;
    private _aimRouteElapsed = 0;
    private _configDirty = true;
    private _cameraDirty = true;
    private _disposed = false;

    private readonly _sourceCenter = new THREE.Vector3();
    private readonly _targetCenter = new THREE.Vector3();
    private _sourceRadius = 600;
    private _targetRadius = 480;
    private readonly _travel = new THREE.Vector3();
    private readonly _targetNormal = new THREE.Vector3();
    private readonly _targetEntry = new THREE.Vector3();
    private readonly _targetTangent = new THREE.Vector3();
    private readonly _midpoint = new THREE.Vector3();
    private readonly _routeSide = new THREE.Vector3();
    private readonly _routeUp = new THREE.Vector3();
    private readonly _routeStartPosition = new THREE.Vector3();
    private readonly _routeStartForward = new THREE.Vector3();
    private readonly _routeStartUp = new THREE.Vector3();
    private readonly _routeStartRight = new THREE.Vector3();
    private readonly _resetNormal = new THREE.Vector3();
    private readonly _resetForward = new THREE.Vector3();
    private readonly _currentPosition = new THREE.Vector3();
    private readonly _currentForward = new THREE.Vector3();
    private readonly _currentUp = new THREE.Vector3();
    private readonly _currentRight = new THREE.Vector3();
    private readonly _currentOrientation = new THREE.Quaternion();
    private readonly _debugInput = new THREE.Vector3();
    private readonly _debugSamples: FlightCorridorDebugSample[] = Array.from({ length: 96 }, () => ({
        center: new THREE.Vector3(),
        right: new THREE.Vector3(),
        up: new THREE.Vector3(),
        radiusX: 1,
        radiusY: 1,
    }));
    private readonly _debugSample = new CorridorSample();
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

    constructor(root: HTMLElement) {
        this._root = root;
        this._input = new FlightCorridorLabInput(root);
    }

    onInit(app: CornFlightApp) {
        this._app = app;
        this.config = normalizeFlightCorridorLabConfig(
            app.options.Get(FLIGHT_CORRIDOR_LAB_CONFIG_KEY, createFlightCorridorLabDefaults()),
        );
        app.options.Set(FLIGHT_CORRIDOR_LAB_CONFIG_KEY, this.config);
        app.setGameplayInputBlocked(true);
        app.setEditorHudVisible(false);
        app.game.runtime.status = "playing";
        app.game.runtime.energy = 100;
        app.mainGroup.attach(app.airplane);
        app.mainGroup.add(this._backdrop, this._surfaceGrid, this._debug, this._preview);
        this._root.classList.add("corn-flight-corridor-editor");
        this._resetSurfaceToActive(false);
        this.applyConfig(false);
    }

    initGUI(app: CornFlightApp, gui: any) {
        buildFlightCorridorLabGui(app, this, gui);
    }

    update(app: CornFlightApp, delta: number) {
        if (this._disposed) return true;
        const developmentCamera = app.isEditorDevelopmentCameraActive();
        const aimingBeforeInput = this.state === "planetAim" || this.state === "spaceAim";
        this._input.setAiming(aimingBeforeInput);
        this._input.setBlocked(developmentCamera);
        const axes = this._input.update();
        if (this._input.consumeAimToggle()) this.toggleAim();
        if (this._input.consumeQuickLaunch()) {
            if (this.state === "planetCruise") this.toggleAim();
            if (this.state === "planetAim" || this.state === "spaceAim") this.launch();
        }
        if (this._input.consumeLaunch() && (this.state === "planetAim" || this.state === "spaceAim")) {
            this.launch();
        }
        if (this._configDirty) this._applyRuntimeSettings();

        const aiming = this.state === "planetAim" || this.state === "spaceAim";
        const timeScale = this.config.editor.timeScale * (aiming ? this.config.aim.slowTimeScale : 1);
        const simulationDelta = delta * timeScale;
        this._stateElapsed += simulationDelta;
        if (aiming) {
            this.boost = Math.min(
                this.config.aim.boostMax,
                Math.max(this.config.aim.boostMin, this.boost + this.config.aim.boostChargeRate * delta),
            );
            this._aimRouteElapsed += delta;
            if (this._aimRouteElapsed >= 0.055 || Math.abs(axes.x) > 0.01 || Math.abs(axes.y) > 0.01) {
                this._aimRouteElapsed = 0;
                this._rebuildSpaceRoute(axes.x, axes.y);
            }
        }

        const inSpace = this._isInSpace();
        if (inSpace) {
            this._motion.update(simulationDelta, {
                u: axes.x,
                v: axes.y,
                throttle: this._input.throttle,
                macroSteering: this.state === "spaceAim" || this.state === "spaceCruise",
            }, this._spaceSampler);
            if (this.state === "takeoff" && this._stateElapsed >= 0.28) this._setState("spaceCruise");
            if (this._motion.state.distance >= this._spaceSampler.length * 0.84 && this.state !== "capture") {
                this._setState("capture");
            }
            if (this._motion.state.distance >= this._spaceSampler.length - 0.01) this._completeCapture();
        } else {
            this._surface.update(simulationDelta, {
                steer: axes.x,
                vertical: axes.y,
                throttle: this._input.throttle,
            });
        }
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
        const routeProgress = inSpace && this._spaceSampler.length > 0
            ? THREE.MathUtils.clamp(this._motion.state.distance / this._spaceSampler.length, 0, 1)
            : 0;
        app.applyEditorEnvironmentBlend(inSpace
            ? (this._activePlanet === 0 ? routeProgress : 1 - routeProgress)
            : this._activePlanet);
        this._backdrop.update(simulationDelta, this.config.editor.smokeSpeed);

        if (this._cameraDirty) this._rebuildCameraPlan();
        if (!developmentCamera) this._updateCamera(app, delta);
        this._updatePreview();
        this._updateDebug(axes.x, axes.y);
        this._appendHeroPath();
        return true;
    }

    applyConfig(save = true) {
        if (!this._app) return;
        normalizeFlightCorridorLabConfig(this.config);
        this._configDirty = true;
        this._cameraDirty = true;
        this._backdrop.apply(this.config.editor.smokeOpacity, this.config.editor.smokeDepth);
        this._applyDebugVisibility();
        if (save) this._app.options.Set(FLIGHT_CORRIDOR_LAB_CONFIG_KEY, this.config);
    }

    applyPlanetSettings(current: boolean, next: boolean) {
        if (!this._app) return;
        this._app.syncEditorPlanets(current, next, false);
        this._resetSurfaceToActive(true);
    }

    toggleAim() {
        if (this.state === "planetCruise") {
            this.boost = this.config.aim.boostMin;
            this._setState("planetAim");
            this._rebuildSpaceRoute(0, 0);
            return;
        }
        if (this.state === "planetAim") {
            this._setState("planetCruise");
            return;
        }
        if (this.state === "spaceCruise") {
            this.boost = this.config.aim.boostMin;
            this._setState("spaceAim");
            this._rebuildSpaceRoute(0, 0);
            return;
        }
        if (this.state === "spaceAim") this._setState("spaceCruise");
    }

    launch() {
        if (this.state !== "planetAim" && this.state !== "spaceAim") return;
        this._rebuildSpaceRoute(this._input.axes.x, this._input.axes.y);
        this._motion.applySettings(this._createSpaceMotionSettings());
        this._motion.reset(
            this._spaceSampler,
            0,
            this.config.space.speed * THREE.MathUtils.lerp(0.72, 1.28, this.boost),
        );
        this._heroPathCount = 0;
        this._setState("takeoff");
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
        this._rebuildSpaceRoute(0, 0);
    }

    markConfigDirty() {
        this._configDirty = true;
        this._cameraDirty = true;
    }

    dispose() {
        this._disposed = true;
        this._input.dispose();
        this._backdrop.dispose();
        this._surfaceGrid.dispose();
        this._debug.dispose();
        this._preview.dispose();
        this._root.classList.remove("corn-flight-corridor-editor");
        this._app = null;
    }

    private _setState(state: FlightCorridorLabState) {
        this.state = state;
        this._stateElapsed = 0;
        this._preview.visible = state === "planetAim" || state === "spaceAim";
        this._cameraDirty = true;
        this._applyDebugVisibility();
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

    private _createSpaceMotionSettings(): CorridorMotionSettings {
        const config = this.config ?? createFlightCorridorLabDefaults();
        return {
            minSpeed: config.space.speed * 0.45,
            maxSpeed: config.space.speed * 1.65,
            cruiseSpeed: config.space.speed,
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

    private _applyRuntimeSettings() {
        this._surface.applySettings(this._createSurfaceSettings());
        this._motion.applySettings(this._createSpaceMotionSettings());
        this._spaceSampler.applySettings({
            frameSegments: 160,
            initialUp: WORLD_UP,
            radiusU: this.config.space.radiusX,
            radiusV: this.config.space.radiusY,
            safetyRadius: 35,
            captureRadius: this.config.space.captureRadius,
        });
        this._preview.setRadius(Math.max(2, Math.min(this.config.space.radiusX, this.config.space.radiusY) * 0.045));
        this._backdrop.apply(this.config.editor.smokeOpacity, this.config.editor.smokeDepth);
        this._rebuildSurfaceGrid();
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
        );
        this._surfaceGrid.visible = this.config.debug.surfaceGrid;
    }

    private _readRouteStart() {
        if (this._isInSpace()) {
            this._routeStartPosition.copy(this._motion.state.position);
            this._routeStartForward.copy(this._motion.state.sample.tangent);
            this._routeStartUp.copy(this._motion.state.sample.up);
            this._routeStartRight.copy(this._motion.state.sample.right);
        } else {
            this._routeStartPosition.copy(this._surface.position);
            this._routeStartForward.copy(this._surface.forward);
            this._routeStartUp.copy(this._surface.up);
            this._routeStartRight.copy(this._surface.right);
        }
    }

    private _rebuildSpaceRoute(inputX: number, inputY: number) {
        this._readPlanetPair();
        this._readRouteStart();
        this._spaceControlPoints[0].copy(this._routeStartPosition);
        this._travel.copy(this._targetCenter).sub(this._routeStartPosition).normalize();
        this._targetNormal.copy(this._routeStartPosition).sub(this._targetCenter).normalize();
        this._targetEntry.copy(this._targetCenter)
            .addScaledVector(this._targetNormal, this._targetRadius + this.config.planet.altitude);
        this._targetTangent.copy(this._routeStartForward)
            .addScaledVector(this._targetNormal, -this._routeStartForward.dot(this._targetNormal));
        if (this._targetTangent.lengthSq() < 0.0001) {
            this._targetTangent.crossVectors(WORLD_UP, this._targetNormal);
        }
        if (this._targetTangent.lengthSq() < 0.0001) {
            this._targetTangent.crossVectors(Z_AXIS, this._targetNormal);
        }
        this._targetTangent.normalize();
        this._routeSide.copy(this._routeStartRight);
        this._routeUp.copy(this._routeStartUp).add(WORLD_UP).normalize();
        if (this._routeUp.lengthSq() < 0.0001) this._routeUp.copy(this._routeStartUp);
        this._midpoint.copy(this._routeStartPosition).lerp(this._targetEntry, 0.5)
            .addScaledVector(this._routeSide, inputX * this.config.aim.steering * 620)
            .addScaledVector(this._routeUp, inputY * this.config.aim.steering * 460)
            .addScaledVector(this._routeUp, 180 + this.boost * 260);
        const handle = Math.min(this.config.aim.routeDistance * 0.34, 330 + this.boost * 420);
        const departureLift = Math.max(220, this._sourceRadius * 0.34) + this.boost * 180;
        const arrivalLift = Math.max(170, this._targetRadius * 0.28);
        this._spaceControlPoints[1].copy(this._routeStartPosition)
            .addScaledVector(this._routeStartForward, handle * 0.55)
            .addScaledVector(this._routeStartUp, departureLift * 0.08);
        this._spaceControlPoints[2].copy(this._routeStartPosition)
            .addScaledVector(this._routeStartForward, handle * 1.12)
            .addScaledVector(this._routeStartUp, departureLift);
        this._spaceControlPoints[3].copy(this._midpoint);
        this._spaceControlPoints[4].copy(this._midpoint).multiplyScalar(2).sub(this._spaceControlPoints[2]);
        this._spaceControlPoints[5].copy(this._targetEntry)
            .addScaledVector(this._targetTangent, -handle * 0.68)
            .addScaledVector(this._targetNormal, arrivalLift);
        this._spaceControlPoints[6].copy(this._targetEntry);
        for (let index = 0; index < this._spaceControlPoints.length; index += 1) {
            this._spaceCenterline.updateControlPoint(index, this._spaceControlPoints[index], false);
        }
        this._spaceCenterline.rebuildArcLengths();
        this._spaceSampler.rebuildFrames();
        this._cameraRoute.sampler = this._spaceSampler;
        this._preview.updateFromSampler(this.config.aim.routeSamples, (progress, target) => {
            this._spaceCenterline.sampleCenterline(progress * this._spaceCenterline.length, target, this._travel);
            return target;
        });
        this._preview.visible = this.state === "planetAim" || this.state === "spaceAim";
        this._cameraDirty = true;
    }

    private _completeCapture() {
        const arrivalSpeed = this._motion.state.speed;
        this._surface.reset(
            this._targetCenter,
            this._targetRadius,
            this._targetNormal,
            this._targetTangent,
            this.config.planet.altitude,
            Math.min(this.config.planet.maxSpeed, Math.max(this.config.planet.minSpeed, arrivalSpeed * 0.55)),
        );
        this._activePlanet = this._activePlanet === 0 ? 1 : 0;
        this._heroPathCount = 0;
        this.boost = 0;
        this._setState("planetCruise");
        this._rebuildSurfaceGrid();
    }

    private _rebuildCameraPlan() {
        if (!this._app) return;
        if (this.state === "planetCruise") {
            this._updateSurfaceCameraPath();
            this._cameraDirty = false;
            return;
        }
        this._readPlanetPair();
        const mode: CorridorCameraMode = this.state === "planetAim"
            ? "planetAim"
            : this.state === "spaceAim"
                ? "spaceAim"
                : this.state === "capture"
                    ? "capture"
                    : "spaceChase";
        this._copyCameraProfile(this._cameraSettings.profiles.planetSide, this.config.camera.surface);
        this._copyCameraProfile(this._cameraSettings.profiles.planetAim, this.config.camera.planetAim);
        this._copyCameraProfile(this._cameraSettings.profiles.spaceChase, this.config.camera.spaceChase);
        this._copyCameraProfile(this._cameraSettings.profiles.spaceAim, this.config.camera.spaceAim);
        this._copyCameraProfile(this._cameraSettings.profiles.capture, this.config.camera.capture);
        this._cameraSettings.aspect = Math.max(0.1, this._app.perspectCamera.aspect);
        this._cameraSettings.occlusion.spherePadding = this.config.cameraSafety.occlusionMargin;
        this._cameraSettings.occlusion.sideHysteresis = this.config.cameraSafety.sideHysteresis;
        this._cameraRoute.sampler = this._spaceSampler;
        this._cameraPlanner.build({
            route: this._cameraRoute,
            settings: this._cameraSettings,
            mode,
            sourcePlanet: { center: this._sourceCenter, radius: this._sourceRadius },
            targetPlanet: { center: this._targetCenter, radius: this._targetRadius },
            modeAt: this._isInSpace()
                ? (progress) => progress > 0.82 ? "capture" : mode
                : undefined,
        });
        for (let index = 0; index < this._cameraPath.length; index += 1) {
            this._cameraPlanner.sample(index / (this._cameraPath.length - 1), this._cameraPathPose);
            this._cameraPath[index].copy(this._cameraPathPose.position);
        }
        this._cameraDirty = false;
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
        const profile = this._activeCameraProfile();
        if (this.state === "planetCruise") {
            this._surface.sampleAhead(0, this._surfaceSample);
            this._buildSurfaceCameraPose(this._surfaceSample, profile, this._cameraPose);
        } else {
            const progress = this.state === "planetAim"
                ? 0
                : this._spaceSampler.length > 0
                    ? THREE.MathUtils.clamp(this._motion.state.distance / this._spaceSampler.length, 0, 1)
                    : 0;
            this._cameraPlanner.sample(progress, this._cameraPose);
        }
        const response = 1 - Math.exp(-profile.damping * delta);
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

    private _activeCameraProfile() {
        if (this.state === "planetCruise") return this.config.camera.surface;
        if (this.state === "planetAim") return this.config.camera.planetAim;
        if (this.state === "spaceAim") return this.config.camera.spaceAim;
        if (this.state === "capture") return this.config.camera.capture;
        return this.config.camera.spaceChase;
    }

    private _updatePreview() {
        this._preview.visible = this.state === "planetAim" || this.state === "spaceAim";
    }

    private _updateDebug(inputX: number, inputY: number) {
        if (!this._hasAnyDebug()) return;
        const inSpace = this._isInSpace();
        let corridorSamples: FlightCorridorDebugSample[] = EMPTY_DEBUG_SAMPLES;
        if (inSpace && this.config.debug.spaceCorridor) {
            const count = this._debugSamples.length;
            for (let index = 0; index < count; index += 1) {
                this._spaceSampler.sample(index / (count - 1) * this._spaceSampler.length, this._debugSample);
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
        });
    }

    private _isActiveCameraDebugEnabled() {
        if (this.state === "planetCruise") return this.config.debug.surfaceCamera;
        if (this.state === "planetAim") return this.config.debug.planetAimCamera;
        if (this.state === "spaceAim") return this.config.debug.spaceAimCamera;
        if (this.state === "capture") return this.config.debug.captureCamera;
        return this.config.debug.spaceCamera;
    }

    private _hasAnyDebug() {
        const debug = this.config.debug;
        return debug.surfaceGrid || debug.surfaceCamera || debug.planetAimCamera || debug.spaceAimCamera || debug.spaceCorridor
            || debug.spaceCamera || debug.captureCamera || debug.motion || debug.occlusion;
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
        return this.state === "takeoff" || this.state === "spaceCruise" || this.state === "spaceAim"
            || this.state === "capture" || this.state === "miss";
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
