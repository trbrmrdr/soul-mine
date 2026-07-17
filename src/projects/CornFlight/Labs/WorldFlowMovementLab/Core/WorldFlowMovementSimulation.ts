import * as THREE from "three";
import { WorldFlowMotionState } from "../../../../../base/world-flow";
import { AssistedKinematicController } from "./AssistedKinematicController";
import { AsteroidSlingshotPlanner } from "./AsteroidSlingshotPlanner";
import { MovementRoute } from "./MovementRoute";
import { MovementRoutePlanRequest, MovementRoutePlanner } from "./MovementRoutePlanner";
import { SeedValue } from "./SeededRandom";
import {
    projectPointOutsideSphere,
    SphericalSweepResult,
    sweepSegmentAgainstExpandedSphere,
} from "./SphericalSafety";
import { PlanetRegionNode, WorldRegionGraph } from "./WorldRegionGraph";
import {
    DEFAULT_ASSISTED_KINEMATIC_SETTINGS,
    DEFAULT_MOVEMENT_ROUTE_SETTINGS,
    DEFAULT_WORLD_GENERATION_SETTINGS,
    MOVEMENT_DOMAIN,
    MovementBoundaryState,
    MovementDomain,
    MovementRouteSample,
    WorldFlowMovementIntent,
    WorldFlowMovementSettings,
    WorldFlowMovementSettingsPatch,
    WorldFlowMovementSimulationSnapshot,
    WORLD_FLOW_FREE_FLIGHT_TARGET_ID,
} from "./WorldFlowMovementTypes";

const ROUTE_END_EPSILON = 0.0001;
const HERO_PLANET_CLEARANCE = 16;
const HERO_ASTEROID_CLEARANCE = 10;
const COLLISION_SKIN = 0.02;

/** Headless facade used by a browser view, editor, tests, or another renderer. */
export class WorldFlowMovementSimulation {
    readonly state = new WorldFlowMotionState();
    readonly world = new WorldRegionGraph();
    readonly planner = new MovementRoutePlanner();
    readonly slingshotPlanner = new AsteroidSlingshotPlanner();
    readonly controller = new AssistedKinematicController(this.state);
    readonly snapshot: WorldFlowMovementSimulationSnapshot = {
        domain: MOVEMENT_DOMAIN.PLANET_SURFACE,
        mode: MOVEMENT_DOMAIN.PLANET_SURFACE,
        regionId: "",
        selectedTargetId: "",
        targetRegionId: "",
        aiming: false,
        aimCharge: 0,
        aimX: 0,
        aimY: 0,
        speed: 0,
        routeDistance: 0,
        routeProgress: 0,
        activeRouteLength: 0,
        candidateRouteLength: 0,
        activeRouteRevision: 0,
        candidateRouteRevision: 0,
        position: { x: 0, y: 0, z: 0 },
        velocity: { x: 0, y: 0, z: 0 },
    };

    private readonly _activeRoute = new MovementRoute();
    private readonly _candidateRoute = new MovementRoute();
    private readonly _commitRoute = new MovementRoute();
    private readonly _boundary = new MovementBoundaryState();
    private readonly _sample = new MovementRouteSample();
    private readonly _previousPosition = new THREE.Vector3();
    private readonly _safePosition = new THREE.Vector3();
    private readonly _collisionNormal = new THREE.Vector3(0, 1, 0);
    private readonly _collisionPoint = new THREE.Vector3();
    private readonly _sweep = new SphericalSweepResult();
    private _collisionBestFraction = Number.POSITIVE_INFINITY;
    private _collisionHitCenter: THREE.Vector3 | null = null;
    private _collisionHitRadius = 0;
    private _collisionHitClearance = 0;
    private _collisionStartsInside = false;
    private readonly _planRequest: MovementRoutePlanRequest = {
        domain: MOVEMENT_DOMAIN.OPEN_SPACE,
        start: this._boundary,
        sourcePlanet: null,
        targetPlanet: null,
        aimX: 0,
        aimY: 0,
        speedMultiplier: 1,
    };
    private _settings: WorldFlowMovementSettings = createDefaultSettings();
    private _selectedTargetId = "";
    private _aiming = false;
    private _aimX = 0;
    private _aimY = 0;
    private _aimCharge = 0;
    private _candidateKind: "ROUTE" | "SLINGSHOT" = "ROUTE";
    private _slingshotPlanetId = "";

    constructor(settings: WorldFlowMovementSettingsPatch = {}) {
        this._settings = mergeSettings(this._settings, settings);
        this.planner.applySettings(this._settings.route);
        this.slingshotPlanner.applySettings(this._settings.route);
        this.controller.applySettings(this._settings.controller);
        this.world.generate(this._settings.world);
        this.reset(this._settings.world.seed);
    }

    get settings(): Readonly<WorldFlowMovementSettings> { return this._settings; }
    get activeRoute() { return this._activeRoute.empty ? null : this._activeRoute; }
    get candidateRoute() { return this._aiming && !this._candidateRoute.empty ? this._candidateRoute : null; }
    get selectedTargetId() { return this._selectedTargetId; }
    get aiming() { return this._aiming; }

    applySettings(patch: WorldFlowMovementSettingsPatch) {
        const regenerateWorld = patch.world !== undefined;
        this._settings = mergeSettings(this._settings, patch);
        this.planner.applySettings(this._settings.route);
        this.slingshotPlanner.applySettings(this._settings.route);
        this.controller.applySettings(this._settings.controller);
        if (regenerateWorld) {
            this.world.generate(this._settings.world);
            this.reset(this._settings.world.seed);
            return this;
        }
        this._syncControllerSpeed(this.state.domain as MovementDomain);
        this._rebuildActiveFromCurrentState();
        if (this._aiming) this._planAimCandidate();
        this._writeSnapshot();
        return this;
    }

    reset(seed: SeedValue = this._settings.world.seed) {
        this._settings.world.seed = seed;
        this.world.generate(this._settings.world);
        const planet = this.world.planets[0];
        if (!planet) throw new Error("WorldFlowMovementSimulation: generated world has no planets");
        this._selectedTargetId = this.world.planets[1]?.id ?? planet.id;
        this._aiming = false;
        this._aimCharge = 0;
        this._aimX = 0;
        this._aimY = 0;
        this._setSurfaceStart(planet);
        this._buildSurfaceRoute(planet);
        this._writeSnapshot();
        return this;
    }

    selectTarget(regionId: string) {
        if (regionId !== WORLD_FLOW_FREE_FLIGHT_TARGET_ID
            && !this.world.getPlanet(regionId)
            && !this.world.getAsteroid(regionId)) return false;
        this._selectedTargetId = regionId;
        if (this._aiming) this._planAimCandidate();
        this._writeSnapshot();
        return true;
    }

    startScenario(domain: MovementDomain) {
        this.cancelAim();
        if (domain === MOVEMENT_DOMAIN.PLANET_SURFACE) {
            const planet = this._currentPlanet()
                ?? this.world.getPlanet(this._selectedTargetId)
                ?? this.world.planets[0];
            if (!planet) return false;
            this._setSurfaceStart(planet);
            this._buildSurfaceRoute(planet);
        } else if (domain === MOVEMENT_DOMAIN.TRANSFER_CORRIDOR) {
            const source = this._currentPlanet() ?? this.world.planets[0];
            if (!source) return false;
            let target = this.world.getPlanet(this._selectedTargetId);
            if (!target || target === source) {
                target = this.world.getPlanet(source.neighborIds[0])
                    ?? this.world.findNearestPlanet(source.center, source.id);
            }
            if (!target) return false;
            this._selectedTargetId = target.id;
            this._setSurfaceStart(source);
            this._boundary.copyFromMotion(this.state);
            this.planner.planTransfer(
                this._boundary,
                source,
                target,
                this._aimX,
                this._aimY,
                this._activeRoute,
                this.world.planets,
            );
            this.state.setRegion(MOVEMENT_DOMAIN.TRANSFER_CORRIDOR, source.id);
            this.controller.setCruiseSpeed(this._settings.route.transferSpeed);
            this.controller.setRoute(this._activeRoute, 0);
        } else {
            const source = this._currentPlanet();
            this.state.setRegion(MOVEMENT_DOMAIN.OPEN_SPACE, "open-space");
            this._boundary.copyFromMotion(this.state);
            this.planner.planOpenSpace(
                this._boundary,
                this._aimX,
                this._aimY,
                this._activeRoute,
                source,
                this.world.planets,
            );
            this.controller.setCruiseSpeed(this._settings.route.spaceSpeed);
            this.controller.setRoute(this._activeRoute, 0);
        }
        this._writeSnapshot();
        return true;
    }

    beginAim(targetRegionId = this._selectedTargetId) {
        if (targetRegionId && !this.selectTarget(targetRegionId)) return false;
        if (!this._selectedTargetId) {
            const nearest = this.world.findNearestPlanet(this.state.position, this.state.regionId);
            if (!nearest) return false;
            this._selectedTargetId = nearest.id;
        }
        this._aiming = true;
        this._aimCharge = 0;
        this._planAimCandidate();
        this._writeSnapshot();
        return !this._candidateRoute.empty;
    }

    updateAim(aimX: number, aimY: number) {
        if (!this._aiming) this.beginAim();
        this._aimX = clampAxis(aimX);
        this._aimY = clampAxis(aimY);
        this._planAimCandidate();
        this._writeSnapshot();
        return !this._candidateRoute.empty;
    }

    commitAim(protectedDistance = this._settings.route.protectedDistance) {
        if (!this._aiming || this._candidateRoute.empty) return false;
        const guardedDistance = Math.max(0, Number.isFinite(protectedDistance) ? protectedDistance : 0);
        if (this._candidateKind === "SLINGSHOT") {
            const asteroid = this.world.getAsteroid(this._selectedTargetId);
            const targetPlanet = this.world.getPlanet(this._slingshotPlanetId);
            if (!asteroid || !targetPlanet) return false;
            const splitDistance = Math.min(
                this._activeRoute.length,
                this.state.routeDistance + guardedDistance,
            );
            this._activeRoute.sampleDistance(splitDistance, this._sample);
            this._boundary.copyFrom(this._sample);
            this._commitRoute.beginBuild(MOVEMENT_DOMAIN.TRANSFER_CORRIDOR, targetPlanet.id);
            this._commitRoute.appendPrefixFrom(this._activeRoute, splitDistance);
            this.slingshotPlanner.append({
                start: this._boundary,
                asteroid,
                targetPlanet,
                boost: 1 + this._aimCharge * (this._settings.route.boostReleaseMultiplier - 1),
                arcRadians: this._settings.route.slingshotArcRadians * (1 + this._aimX * 0.22),
            }, this._commitRoute);
            this._commitRoute.finishBuild();
        } else {
            this.planner.commitCandidate(
                this._activeRoute,
                this.state.routeDistance,
                guardedDistance,
                this._commitRoute,
            );
        }
        this._activeRoute.copyFrom(this._commitRoute);
        this.controller.setRoute(this._activeRoute, this.state.routeDistance);
        this._syncControllerSpeed(this._activeRoute.domain);
        this._aiming = false;
        this._aimCharge = 0;
        this._candidateRoute.clear(this.state.domain as MovementDomain);
        this._writeSnapshot();
        return true;
    }

    cancelAim() {
        this._aiming = false;
        this._aimCharge = 0;
        this._candidateRoute.clear(this.state.domain as MovementDomain);
        this._writeSnapshot();
        return this;
    }

    update(deltaSeconds: number, intent: Readonly<WorldFlowMovementIntent> = {}) {
        const delta = Math.max(0, Number.isFinite(deltaSeconds) ? deltaSeconds : 0);
        if (this._aiming && delta > 0) {
            this._aimCharge = Math.min(
                1,
                this._aimCharge + delta / Math.max(0.001, this._settings.route.aimChargeSeconds),
            );
            this._planAimCandidate();
        }
        const gameplayScale = intent.timeScale === undefined
            ? 1
            : Math.max(0.05, Math.min(1, Number.isFinite(intent.timeScale) ? intent.timeScale : 1));
        this._previousPosition.copy(this.state.position);
        this.controller.update(delta * gameplayScale, intent);
        this._applyWorldSafety(this._previousPosition);
        if (
            this.state.domain === MOVEMENT_DOMAIN.OPEN_SPACE
            && this.state.regionId !== "open-space"
        ) {
            this.state.setRegion(MOVEMENT_DOMAIN.OPEN_SPACE, "open-space");
        }
        if (
            !this._aiming
            && !this._activeRoute.empty
            && this.state.routeDistance >= this._activeRoute.length - ROUTE_END_EPSILON
        ) {
            this._continueAtRouteEnd();
        }
        this._writeSnapshot();
        return this.snapshot;
    }

    sampleActiveRoute(distance: number, target: MovementRouteSample = this._sample) {
        return this._activeRoute.sampleDistance(distance, target);
    }

    sampleCandidateRoute(distance: number, target: MovementRouteSample = this._sample) {
        return this._candidateRoute.sampleDistance(distance, target);
    }

    copyActiveRoutePoints(target: Float32Array, pointCount = Math.floor(target.length / 3)) {
        return this._activeRoute.copyPointsTo(target, pointCount);
    }

    copyCandidateRoutePoints(target: Float32Array, pointCount = Math.floor(target.length / 3)) {
        return this._aiming ? this._candidateRoute.copyPointsTo(target, pointCount) : 0;
    }

    private _planAimCandidate() {
        this._boundary.copyFromMotion(this.state);
        if (this._selectedTargetId === WORLD_FLOW_FREE_FLIGHT_TARGET_ID) {
            this._candidateKind = "ROUTE";
            this._slingshotPlanetId = "";
            this._planRequest.domain = MOVEMENT_DOMAIN.OPEN_SPACE;
            this._planRequest.sourcePlanet = this._currentPlanet();
            this._planRequest.targetPlanet = null;
            this._planRequest.obstacles = this.world.planets;
            this._planRequest.aimX = this._aimX;
            this._planRequest.aimY = this._aimY;
            this._planRequest.speedMultiplier = 1
                + this._aimCharge * (this._settings.route.boostReleaseMultiplier - 1);
            this.planner.planCandidate(this._planRequest, this._candidateRoute);
            return;
        }
        const asteroid = this.world.getAsteroid(this._selectedTargetId);
        if (asteroid) {
            const currentPlanetId = this._currentPlanet()?.id ?? "";
            const targetPlanet = this.world.findNearestPlanet(asteroid.center, currentPlanetId);
            if (!targetPlanet) {
                this._candidateRoute.clear(MOVEMENT_DOMAIN.TRANSFER_CORRIDOR);
                return;
            }
            this._candidateKind = "SLINGSHOT";
            this._slingshotPlanetId = targetPlanet.id;
            this.slingshotPlanner.plan({
                start: this._boundary,
                asteroid,
                targetPlanet,
                boost: 1 + this._aimCharge * (this._settings.route.boostReleaseMultiplier - 1)
                    + Math.max(0, this._aimY) * 0.25,
                arcRadians: this._settings.route.slingshotArcRadians * (1 + this._aimX * 0.22),
            }, this._candidateRoute);
            return;
        }
        this._candidateKind = "ROUTE";
        this._slingshotPlanetId = "";
        const targetPlanet = this.world.getPlanet(this._selectedTargetId);
        const sourcePlanet = this._currentPlanet();
        const domain = targetPlanet && (!sourcePlanet || targetPlanet.id !== sourcePlanet.id)
            ? MOVEMENT_DOMAIN.TRANSFER_CORRIDOR
            : this.state.domain === MOVEMENT_DOMAIN.PLANET_SURFACE
                ? MOVEMENT_DOMAIN.PLANET_SURFACE
                : MOVEMENT_DOMAIN.OPEN_SPACE;
        this._planRequest.domain = domain;
        this._planRequest.sourcePlanet = sourcePlanet;
        this._planRequest.targetPlanet = targetPlanet;
        this._planRequest.obstacles = this.world.planets;
        this._planRequest.aimX = this._aimX;
        this._planRequest.aimY = this._aimY;
        this._planRequest.speedMultiplier = 1
            + this._aimCharge * (this._settings.route.boostReleaseMultiplier - 1);
        this.planner.planCandidate(this._planRequest, this._candidateRoute);
    }

    private _continueAtRouteEnd() {
        if (this._activeRoute.domain === MOVEMENT_DOMAIN.PLANET_SURFACE) {
            // The surface path is a closed C2 loop. Wrapping the distance keeps
            // the same evaluator and avoids a visible one-second route rebuild.
            this.controller.setRoute(this._activeRoute, 0);
            return;
        }
        if (
            this._activeRoute.domain === MOVEMENT_DOMAIN.TRANSFER_CORRIDOR
            && this._activeRoute.targetRegionId
        ) {
            const arrivedPlanet = this.world.getPlanet(this._activeRoute.targetRegionId);
            if (arrivedPlanet) {
                this.state.setRegion(MOVEMENT_DOMAIN.PLANET_SURFACE, arrivedPlanet.id);
                this._selectedTargetId = arrivedPlanet.neighborIds[0] ?? this._selectedTargetId;
                this._buildSurfaceRoute(arrivedPlanet);
                return;
            }
        }
        this._rebuildActiveFromCurrentState();
    }

    private _rebuildActiveFromCurrentState() {
        this._boundary.copyFromMotion(this.state);
        const domain = this.state.domain as MovementDomain;
        if (domain === MOVEMENT_DOMAIN.PLANET_SURFACE) {
            const planet = this._currentPlanet() ?? this.world.findNearestPlanet(this.state.position);
            if (planet) this.planner.planSurface(this._boundary, planet, 0, 0, this._activeRoute);
            else this.planner.planOpenSpace(
                this._boundary,
                0,
                0,
                this._activeRoute,
                null,
                this.world.planets,
            );
        } else if (domain === MOVEMENT_DOMAIN.TRANSFER_CORRIDOR) {
            const target = this.world.getPlanet(this._selectedTargetId)
                ?? this.world.findNearestPlanet(this.state.position, this.state.regionId);
            if (target) {
                this.planner.planTransfer(
                    this._boundary,
                    this._currentPlanet(),
                    target,
                    0,
                    0,
                    this._activeRoute,
                    this.world.planets,
                );
            } else {
                this.planner.planOpenSpace(
                    this._boundary,
                    0,
                    0,
                    this._activeRoute,
                    null,
                    this.world.planets,
                );
            }
        } else {
            this.planner.planOpenSpace(
                this._boundary,
                0,
                0,
                this._activeRoute,
                null,
                this.world.planets,
            );
        }
        this.controller.setRoute(this._activeRoute, 0);
        this._syncControllerSpeed(this._activeRoute.domain);
    }

    private _setSurfaceStart(planet: PlanetRegionNode) {
        const orbitRadius = planet.radius + planet.surfaceAltitude;
        this.state.position.copy(planet.center).add(new THREE.Vector3(0, orbitRadius, 0));
        this.state.velocity.set(this._settings.route.surfaceSpeed, 0, 0);
        this.state.acceleration.set(0, -(this._settings.route.surfaceSpeed ** 2) / orbitRadius, 0);
        this.state.up.set(0, 1, 0);
        this.state.tangent.set(1, 0, 0);
        this.state.orthonormalizeFrame(true);
        this.state.localOffset.set(0, 0, 0);
        this.state.localVelocity.set(0, 0, 0);
        this.state.setRegion(MOVEMENT_DOMAIN.PLANET_SURFACE, planet.id);
        this.state.routeDistance = 0;
        this.state.elapsedTime = 0;
        this.state.updateSpeedFromVelocity();
        this._boundary.copyFromMotion(this.state);
        this.controller.resetFromBoundary(this._boundary, 0);
    }

    private _buildSurfaceRoute(planet: PlanetRegionNode) {
        this._boundary.copyFromMotion(this.state);
        this.planner.planSurface(this._boundary, planet, 0, 0, this._activeRoute);
        this.state.setRegion(MOVEMENT_DOMAIN.PLANET_SURFACE, planet.id);
        this.controller.setCruiseSpeed(this._settings.route.surfaceSpeed);
        this.controller.setRoute(this._activeRoute, 0);
    }

    private _currentPlanet() {
        return this.world.getPlanet(this.state.regionId);
    }

    private _syncControllerSpeed(domain: MovementDomain) {
        if (domain === MOVEMENT_DOMAIN.PLANET_SURFACE) {
            this.controller.setCruiseSpeed(this._settings.route.surfaceSpeed);
        } else if (domain === MOVEMENT_DOMAIN.TRANSFER_CORRIDOR) {
            this.controller.setCruiseSpeed(this._settings.route.transferSpeed);
        } else {
            this.controller.setCruiseSpeed(this._settings.route.spaceSpeed);
        }
    }

    private _applyWorldSafety(previousPosition: THREE.Vector3) {
        this._collisionBestFraction = Number.POSITIVE_INFINITY;
        this._collisionHitCenter = null;

        for (let index = 0; index < this.world.planets.length; index += 1) {
            const planet = this.world.planets[index];
            this._inspectSafetyObstacle(
                previousPosition,
                planet.center,
                planet.radius,
                HERO_PLANET_CLEARANCE,
            );
        }
        for (let index = 0; index < this.world.asteroids.length; index += 1) {
            const asteroid = this.world.asteroids[index];
            this._inspectSafetyObstacle(
                previousPosition,
                asteroid.center,
                asteroid.radius,
                HERO_ASTEROID_CLEARANCE,
            );
        }
        const hitCenter = this._collisionHitCenter;
        if (!hitCenter) return;

        if (this._collisionStartsInside) {
            projectPointOutsideSphere(
                this.state.position,
                hitCenter,
                this._collisionHitRadius,
                this._collisionHitClearance + COLLISION_SKIN,
                this.state.up,
                this._safePosition,
            );
            this.state.position.copy(this._safePosition);
            this._collisionNormal.copy(this.state.position).sub(hitCenter).normalize();
        } else {
            this.state.position.copy(this._collisionPoint)
                .addScaledVector(this._collisionNormal, COLLISION_SKIN);
        }
        const inwardVelocity = this.state.velocity.dot(this._collisionNormal);
        if (inwardVelocity < 0) {
            this.state.velocity.addScaledVector(this._collisionNormal, -inwardVelocity);
        }
        const inwardAcceleration = this.state.acceleration.dot(this._collisionNormal);
        if (inwardAcceleration < 0) {
            this.state.acceleration.addScaledVector(this._collisionNormal, -inwardAcceleration);
        }
        if (this.state.domain === MOVEMENT_DOMAIN.PLANET_SURFACE) {
            const planet = this._currentPlanet();
            if (planet) {
                const minimumOffset = -(planet.surfaceAltitude - HERO_PLANET_CLEARANCE);
                this.state.localOffset.y = Math.max(minimumOffset, this.state.localOffset.y);
                if (this.state.localOffset.y <= minimumOffset + 0.001) {
                    this.state.localVelocity.y = Math.max(0, this.state.localVelocity.y);
                }
            }
        }
        this.state.tangent.copy(this.state.velocity);
        if (this.state.tangent.lengthSq() > 1e-9) this.state.tangent.normalize();
        this.state.orthonormalizeFrame(true);
        this.state.updateSpeedFromVelocity();
    }

    private _inspectSafetyObstacle(
        previousPosition: THREE.Vector3,
        center: THREE.Vector3,
        radius: number,
        clearance: number,
    ) {
        if (!sweepSegmentAgainstExpandedSphere(
            previousPosition,
            this.state.position,
            center,
            radius,
            clearance,
            this._sweep,
        )) return;
        if (this._sweep.fraction > this._collisionBestFraction) return;
        this._collisionBestFraction = this._sweep.fraction;
        this._collisionHitCenter = center;
        this._collisionHitRadius = radius;
        this._collisionHitClearance = clearance;
        this._collisionStartsInside = this._sweep.startsInside;
        this._collisionNormal.copy(this._sweep.normal);
        this._collisionPoint.copy(this._sweep.point);
    }

    private _writeSnapshot() {
        const activeLength = this._activeRoute.length;
        this.snapshot.domain = this.state.domain as MovementDomain;
        this.snapshot.mode = this.snapshot.domain;
        this.snapshot.regionId = this.state.regionId;
        this.snapshot.selectedTargetId = this._selectedTargetId;
        this.snapshot.targetRegionId = this._activeRoute.targetRegionId || this._selectedTargetId;
        this.snapshot.aiming = this._aiming;
        this.snapshot.aimCharge = this._aimCharge;
        this.snapshot.aimX = this._aimX;
        this.snapshot.aimY = this._aimY;
        this.snapshot.speed = this.state.speed;
        this.snapshot.routeDistance = this.state.routeDistance;
        this.snapshot.routeProgress = activeLength > 0 ? this.state.routeDistance / activeLength : 0;
        this.snapshot.activeRouteLength = activeLength;
        this.snapshot.candidateRouteLength = this._aiming ? this._candidateRoute.length : 0;
        this.snapshot.activeRouteRevision = this._activeRoute.revision;
        this.snapshot.candidateRouteRevision = this._candidateRoute.revision;
        this.snapshot.position.x = this.state.position.x;
        this.snapshot.position.y = this.state.position.y;
        this.snapshot.position.z = this.state.position.z;
        this.snapshot.velocity.x = this.state.velocity.x;
        this.snapshot.velocity.y = this.state.velocity.y;
        this.snapshot.velocity.z = this.state.velocity.z;
    }
}

function createDefaultSettings(): WorldFlowMovementSettings {
    return {
        world: { ...DEFAULT_WORLD_GENERATION_SETTINGS },
        route: { ...DEFAULT_MOVEMENT_ROUTE_SETTINGS },
        controller: { ...DEFAULT_ASSISTED_KINEMATIC_SETTINGS },
    };
}

function mergeSettings(
    current: WorldFlowMovementSettings,
    patch: WorldFlowMovementSettingsPatch,
): WorldFlowMovementSettings {
    return {
        world: { ...current.world, ...(patch.world ?? {}) },
        route: { ...current.route, ...(patch.route ?? {}) },
        controller: { ...current.controller, ...(patch.controller ?? {}) },
    };
}

function clampAxis(value: number) {
    if (!Number.isFinite(value)) return 0;
    return Math.max(-1, Math.min(1, value));
}
