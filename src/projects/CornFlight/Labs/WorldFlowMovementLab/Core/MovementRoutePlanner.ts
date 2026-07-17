import * as THREE from "three";
import { MovementRoute } from "./MovementRoute";
import { PlanetRegionNode } from "./WorldRegionGraph";
import {
    clampFinite,
    DEFAULT_MOVEMENT_ROUTE_SETTINGS,
    MOVEMENT_DOMAIN,
    MovementBoundaryState,
    MovementDomain,
    MovementRouteSample,
    MovementRouteSettings,
} from "./WorldFlowMovementTypes";

const EPSILON = 0.000000001;

export type MovementRoutePlanRequest = {
    domain: MovementDomain;
    start: Readonly<MovementBoundaryState>;
    sourcePlanet?: PlanetRegionNode | null;
    targetPlanet?: PlanetRegionNode | null;
    aimX?: number;
    aimY?: number;
    speedMultiplier?: number;
    obstacles?: ReadonlyArray<PlanetRegionNode>;
};

/** Builds candidate routes and protected commits from one shared evaluator. */
export class MovementRoutePlanner {
    private _settings: MovementRouteSettings = { ...DEFAULT_MOVEMENT_ROUTE_SETTINGS };
    private _candidateDomain: MovementDomain = MOVEMENT_DOMAIN.OPEN_SPACE;
    private _candidateSourcePlanet: PlanetRegionNode | null = null;
    private _candidateTargetPlanet: PlanetRegionNode | null = null;
    private _candidateAimX = 0;
    private _candidateAimY = 0;
    private _candidateSpeedMultiplier = 1;
    private _candidateObstacles: ReadonlyArray<PlanetRegionNode> = [];
    private readonly _start = new MovementBoundaryState();
    private readonly _nodeA = new MovementBoundaryState();
    private readonly _nodeB = new MovementBoundaryState();
    private readonly _nodeC = new MovementBoundaryState();
    private readonly _nodeD = new MovementBoundaryState();
    private readonly _nodeE = new MovementBoundaryState();
    private readonly _boundarySample = new MovementRouteSample();
    private readonly _probeSample = new MovementRouteSample();
    private readonly _probeRoute = new MovementRoute();
    private readonly _direction = new THREE.Vector3();
    private readonly _directionB = new THREE.Vector3();
    private readonly _radial = new THREE.Vector3();
    private readonly _radialB = new THREE.Vector3();
    private readonly _up = new THREE.Vector3();
    private readonly _right = new THREE.Vector3();
    private readonly _axis = new THREE.Vector3();
    private readonly _position = new THREE.Vector3();
    private readonly _avoidance = new THREE.Vector3();
    private readonly _segment = new THREE.Vector3();
    private readonly _quaternion = new THREE.Quaternion();

    constructor(settings: Partial<MovementRouteSettings> = {}) {
        this.applySettings(settings);
    }

    get settings(): Readonly<MovementRouteSettings> { return this._settings; }
    get candidateDomain() { return this._candidateDomain; }
    get candidateTargetRegionId() { return this._candidateTargetPlanet?.id ?? ""; }

    applySettings(settings: Partial<MovementRouteSettings>) {
        this._settings = sanitizeRouteSettings({ ...this._settings, ...settings });
        return this;
    }

    planCandidate(request: MovementRoutePlanRequest, target: MovementRoute) {
        this._rememberRequest(request);
        this._start.copyFrom(request.start);
        this._buildRememberedPlan(this._start, target, false);
        return target;
    }

    replanCandidateFrom(start: Readonly<MovementBoundaryState>, target: MovementRoute) {
        this._start.copyFrom(start);
        this._buildRememberedPlan(this._start, target, false);
        return target;
    }

    /**
     * Preserves the active prefix byte-for-byte up to current+guard, then starts
     * the new tail from the exact sampled P/V/A boundary.
     */
    commitCandidate(
        active: MovementRoute,
        currentDistance: number,
        protectedDistance: number,
        target: MovementRoute,
    ) {
        if (active.empty) {
            this._buildRememberedPlan(this._start, target, false);
            return 0;
        }
        const splitDistance = Math.min(
            active.length,
            Math.max(0, currentDistance) + Math.max(0, protectedDistance),
        );
        active.sampleDistance(splitDistance, this._boundarySample);
        this._start.copyFrom(this._boundarySample);
        target.beginBuild(this._candidateDomain, this.candidateTargetRegionId);
        target.appendPrefixFrom(active, splitDistance);
        this._appendRememberedTail(this._start, target);
        target.finishBuild();
        return splitDistance;
    }

    planSurface(
        start: Readonly<MovementBoundaryState>,
        planet: PlanetRegionNode,
        aimX: number,
        aimY: number,
        target: MovementRoute,
    ) {
        return this.planCandidate({
            domain: MOVEMENT_DOMAIN.PLANET_SURFACE,
            start,
            sourcePlanet: planet,
            targetPlanet: planet,
            aimX,
            aimY,
        }, target);
    }

    planTransfer(
        start: Readonly<MovementBoundaryState>,
        sourcePlanet: PlanetRegionNode | null,
        targetPlanet: PlanetRegionNode,
        aimX: number,
        aimY: number,
        target: MovementRoute,
        obstacles: ReadonlyArray<PlanetRegionNode> = [],
    ) {
        return this.planCandidate({
            domain: MOVEMENT_DOMAIN.TRANSFER_CORRIDOR,
            start,
            sourcePlanet,
            targetPlanet,
            aimX,
            aimY,
            obstacles,
        }, target);
    }

    planOpenSpace(
        start: Readonly<MovementBoundaryState>,
        aimX: number,
        aimY: number,
        target: MovementRoute,
        sourcePlanet: PlanetRegionNode | null = null,
        obstacles: ReadonlyArray<PlanetRegionNode> = [],
    ) {
        return this.planCandidate({
            domain: MOVEMENT_DOMAIN.OPEN_SPACE,
            start,
            aimX,
            aimY,
            sourcePlanet,
            obstacles,
        }, target);
    }

    private _rememberRequest(request: MovementRoutePlanRequest) {
        this._candidateDomain = request.domain;
        this._candidateSourcePlanet = request.sourcePlanet ?? null;
        this._candidateTargetPlanet = request.targetPlanet ?? null;
        this._candidateAimX = clampFinite(request.aimX, -1, 1, 0);
        this._candidateAimY = clampFinite(request.aimY, -1, 1, 0);
        this._candidateSpeedMultiplier = clampFinite(request.speedMultiplier, 0.25, 4, 1);
        this._candidateObstacles = request.obstacles ?? [];
    }

    private _buildRememberedPlan(
        start: Readonly<MovementBoundaryState>,
        target: MovementRoute,
        appendOnly: boolean,
    ) {
        if (!appendOnly) target.beginBuild(this._candidateDomain, this.candidateTargetRegionId);
        this._appendRememberedTail(start, target);
        if (!appendOnly) target.finishBuild();
    }

    private _appendRememberedTail(start: Readonly<MovementBoundaryState>, target: MovementRoute) {
        if (
            this._candidateDomain === MOVEMENT_DOMAIN.PLANET_SURFACE
            && this._candidateTargetPlanet
        ) {
            this._appendSurface(start, this._candidateTargetPlanet, target);
        } else if (
            this._candidateDomain === MOVEMENT_DOMAIN.TRANSFER_CORRIDOR
            && this._candidateTargetPlanet
        ) {
            this._appendTransfer(
                start,
                this._candidateSourcePlanet,
                this._candidateTargetPlanet,
                target,
            );
        } else {
            this._appendOpenSpace(start, target, this._candidateSourcePlanet);
        }
    }

    private _appendSurface(
        start: Readonly<MovementBoundaryState>,
        planet: PlanetRegionNode,
        target: MovementRoute,
    ) {
        const speed = this._settings.surfaceSpeed * this._candidateSpeedMultiplier;
        this._radial.copy(start.position).sub(planet.center);
        if (this._radial.lengthSq() <= EPSILON) this._radial.set(0, 1, 0);
        else this._radial.normalize();
        this._direction.copy(start.velocity)
            .addScaledVector(this._radial, -start.velocity.dot(this._radial));
        if (this._direction.lengthSq() <= EPSILON) {
            this._direction.crossVectors(start.up, this._radial);
            if (this._direction.lengthSq() <= EPSILON) this._direction.set(1, 0, 0);
        }
        this._direction.normalize();
        this._right.crossVectors(this._radial, this._direction).normalize();
        this._direction.addScaledVector(this._right, this._candidateAimX * 0.55).normalize();
        this._axis.crossVectors(this._radial, this._direction).normalize();
        if (this._axis.lengthSq() <= EPSILON) this._axis.copy(start.up).normalize();

        const totalAngle = Math.PI * 2;
        const orbitRadius = planet.radius + planet.surfaceAltitude
            + this._candidateAimY * planet.surfaceAltitude * 0.45;
        const arcSamples = this._settings.arcLengthSamples;
        let previous: Readonly<MovementBoundaryState> = start;
        const segmentCount = 8;
        for (let index = 1; index <= segmentCount; index += 1) {
            const node = index % 2 === 1 ? this._nodeA : this._nodeB;
            this._writeOrbitNode(
                planet,
                this._radial,
                this._axis,
                totalAngle * index / segmentCount,
                orbitRadius,
                speed,
                node,
            );
            target.appendQuintic(
                previous,
                node,
                durationFor(previous.position.distanceTo(node.position), speed),
                index === 1
                    ? "surface-capture"
                    : index === segmentCount ? "surface-loop" : "surface-cruise",
                arcSamples,
            );
            previous = node;
        }
    }

    private _appendTransfer(
        start: Readonly<MovementBoundaryState>,
        sourcePlanet: PlanetRegionNode | null,
        targetPlanet: PlanetRegionNode,
        target: MovementRoute,
    ) {
        const cruiseSpeed = this._settings.transferSpeed * this._candidateSpeedMultiplier;
        this._frameFromBoundary(start);
        const straightDistance = Math.max(1, start.position.distanceTo(targetPlanet.center));
        const departureDistance = Math.min(
            this._settings.departureDistance,
            straightDistance * 0.28,
        );
        const releaseSpeed = Math.min(
            cruiseSpeed,
            Math.max(1, start.velocity.length()) * 1.12,
        );

        if (sourcePlanet) {
            this._radial.copy(start.position).sub(sourcePlanet.center);
            if (this._radial.lengthSq() <= EPSILON) this._radial.copy(start.up).normalize();
            else this._radial.normalize();
            this._direction.copy(start.velocity)
                .addScaledVector(this._radial, -start.velocity.dot(this._radial));
            if (this._direction.lengthSq() <= EPSILON) {
                this._direction.crossVectors(start.up, this._radial);
            }
            this._direction.normalize();
            this._axis.crossVectors(this._radial, this._direction).normalize();
            if (this._axis.lengthSq() <= EPSILON) this._axis.copy(start.up).normalize();
            const releaseRadius = Math.max(
                start.position.distanceTo(sourcePlanet.center),
                sourcePlanet.radius + sourcePlanet.surfaceAltitude,
            );
            const releaseAngle = THREE.MathUtils.clamp(
                departureDistance / Math.max(1, releaseRadius) * 0.7,
                0.25,
                0.35,
            );
            this._writeOrbitNode(
                sourcePlanet,
                this._radial,
                this._axis,
                releaseAngle,
                releaseRadius,
                releaseSpeed,
                this._nodeA,
            );
        } else {
            this._nodeA.position.copy(start.position)
                .addScaledVector(this._direction, departureDistance * 0.45);
            writeMovingState(this._nodeA, this._nodeA.position, this._direction, releaseSpeed, this._up);
        }

        // Lift away from the source before the interplanetary chord begins.
        this._radial.copy(this._nodeA.up).normalize();
        this._nodeB.position.copy(this._nodeA.position)
            .addScaledVector(this._nodeA.velocity, departureDistance / Math.max(1, releaseSpeed))
            .addScaledVector(
                this._radial,
                Math.max(32, this._settings.departureLift)
                    * (0.85 + this._candidateAimY * 0.15),
            )
            .addScaledVector(
                this._right,
                this._candidateAimX * this._settings.aimLateralRange * 0.12,
            );

        this._radial.copy(this._nodeB.position).sub(targetPlanet.center);
        if (this._radial.lengthSq() <= EPSILON) {
            this._radial.copy(this._direction).multiplyScalar(-1);
        } else {
            this._radial.normalize();
        }
        const landingRadius = targetPlanet.radius + targetPlanet.surfaceAltitude;
        this._nodeE.position.copy(targetPlanet.center).addScaledVector(this._radial, landingRadius);

        this._directionB.copy(this._direction)
            .addScaledVector(this._radial, -this._direction.dot(this._radial));
        if (this._directionB.lengthSq() <= EPSILON) {
            this._directionB.crossVectors(this._up, this._radial);
        }
        this._directionB.normalize();
        const approachLift = Math.max(
            targetPlanet.surfaceAltitude * 2.5,
            targetPlanet.radius * 0.22,
        );
        const approachDistance = Math.max(
            departureDistance * 0.75,
            targetPlanet.radius * 0.55,
        );
        this._nodeD.position.copy(this._nodeE.position)
            .addScaledVector(this._radial, approachLift)
            .addScaledVector(this._directionB, -approachDistance);

        this._position.copy(this._nodeB.position).lerp(this._nodeD.position, 0.5);
        const bendScale = straightDistance * this._settings.routeBend;
        this._nodeC.position.copy(this._position)
            .addScaledVector(this._right, bendScale * (0.42 + this._candidateAimX * 0.36))
            .addScaledVector(this._up, bendScale * (0.35 + this._candidateAimY * 0.28));
        this._avoidCruisePlanets(this._nodeB.position, this._nodeC.position, this._nodeD.position);
        this._repairTransferCurve(
            start,
            sourcePlanet,
            targetPlanet,
            cruiseSpeed,
            releaseSpeed,
            landingRadius,
        );
        this._writeTransferNodeStates(cruiseSpeed, releaseSpeed, landingRadius);

        this._appendTransferSegments(start, sourcePlanet !== null, cruiseSpeed, target);
    }

    private _writeTransferNodeStates(
        cruiseSpeed: number,
        releaseSpeed: number,
        landingRadius: number,
    ) {
        this._directionB.copy(this._nodeB.position).sub(this._nodeA.position).normalize();
        writeMovingState(
            this._nodeB,
            this._nodeB.position,
            this._directionB,
            Math.min(cruiseSpeed, releaseSpeed * 1.45),
            this._nodeA.up,
        );
        this._directionB.copy(this._nodeD.position).sub(this._nodeB.position).normalize();
        writeMovingState(this._nodeC, this._nodeC.position, this._directionB, cruiseSpeed, this._up);
        this._directionB.copy(this._nodeE.position).sub(this._nodeC.position).normalize();
        writeMovingState(this._nodeD, this._nodeD.position, this._directionB, cruiseSpeed, this._radial);
        this._directionB.copy(this._direction)
            .addScaledVector(this._radial, -this._direction.dot(this._radial));
        if (this._directionB.lengthSq() <= EPSILON) {
            this._directionB.crossVectors(this._up, this._radial);
        }
        this._directionB.normalize();
        writeMovingState(
            this._nodeE,
            this._nodeE.position,
            this._directionB,
            this._settings.arrivalSpeed * this._candidateSpeedMultiplier,
            this._radial,
        );
        this._nodeE.acceleration.copy(this._radial).multiplyScalar(
            -this._nodeE.velocity.lengthSq() / landingRadius,
        );
    }

    private _appendTransferSegments(
        start: Readonly<MovementBoundaryState>,
        hasSourcePlanet: boolean,
        cruiseSpeed: number,
        target: MovementRoute,
    ) {
        const arcSamples = this._settings.arcLengthSamples;
        target.appendQuintic(
            start,
            this._nodeA,
            durationFor(start.position.distanceTo(this._nodeA.position), cruiseSpeed),
            hasSourcePlanet ? "surface-release" : "transfer-departure",
            arcSamples,
        );
        target.appendQuintic(
            this._nodeA,
            this._nodeB,
            durationFor(this._nodeA.position.distanceTo(this._nodeB.position), cruiseSpeed),
            "departure-lift",
            arcSamples,
        );
        target.appendQuintic(
            this._nodeB,
            this._nodeC,
            durationFor(this._nodeB.position.distanceTo(this._nodeC.position), cruiseSpeed),
            "transfer-cruise-a",
            arcSamples,
        );
        target.appendQuintic(
            this._nodeC,
            this._nodeD,
            durationFor(this._nodeC.position.distanceTo(this._nodeD.position), cruiseSpeed),
            "transfer-cruise-b",
            arcSamples,
        );
        target.appendQuintic(
            this._nodeD,
            this._nodeE,
            durationFor(this._nodeD.position.distanceTo(this._nodeE.position), cruiseSpeed),
            "transfer-arrival",
            arcSamples,
        );
    }

    private _repairTransferCurve(
        start: Readonly<MovementBoundaryState>,
        sourcePlanet: PlanetRegionNode | null,
        targetPlanet: PlanetRegionNode,
        cruiseSpeed: number,
        releaseSpeed: number,
        landingRadius: number,
    ) {
        const probeCount = 96;
        for (let attempt = 0; attempt < 5; attempt += 1) {
            this._writeTransferNodeStates(cruiseSpeed, releaseSpeed, landingRadius);
            this._probeRoute.beginBuild(MOVEMENT_DOMAIN.TRANSFER_CORRIDOR, targetPlanet.id);
            this._appendTransferSegments(start, sourcePlanet !== null, cruiseSpeed, this._probeRoute);
            this._probeRoute.finishBuild();

            let worstPenetration = 0;
            let worstObstacle: PlanetRegionNode | null = null;
            let worstPhase = "";
            for (let sampleIndex = 0; sampleIndex <= probeCount; sampleIndex += 1) {
                this._probeRoute.sampleDistance(
                    this._probeRoute.length * sampleIndex / probeCount,
                    this._probeSample,
                );
                for (let obstacleIndex = 0; obstacleIndex < this._candidateObstacles.length; obstacleIndex += 1) {
                    const obstacle = this._candidateObstacles[obstacleIndex];
                    const clearance = obstacle.radius + 16;
                    const penetration = clearance
                        - this._probeSample.position.distanceTo(obstacle.center);
                    if (penetration <= worstPenetration) continue;
                    worstPenetration = penetration;
                    worstObstacle = obstacle;
                    worstPhase = this._probeSample.phase;
                    this._position.copy(this._probeSample.position);
                }
            }
            if (!worstObstacle || worstPenetration <= 0.02) return;

            this._avoidance.copy(this._position).sub(worstObstacle.center);
            if (this._avoidance.lengthSq() <= EPSILON) {
                this._avoidance.copy(this._right).add(this._up).normalize();
            } else {
                this._avoidance.normalize();
            }
            const correction = worstPenetration * 1.8 + 28;
            if (worstObstacle === targetPlanet && worstPhase === "transfer-arrival") {
                this._nodeD.position.addScaledVector(this._radial, correction);
            } else {
                this._nodeC.position.addScaledVector(this._avoidance, correction);
            }
        }
    }

    private _appendOpenSpace(
        start: Readonly<MovementBoundaryState>,
        target: MovementRoute,
        sourcePlanet: PlanetRegionNode | null,
    ) {
        const speed = this._settings.spaceSpeed * this._candidateSpeedMultiplier;
        this._frameFromBoundary(start);
        const distance = this._settings.aimDistance;
        if (sourcePlanet) {
            this._radial.copy(start.position).sub(sourcePlanet.center);
            if (this._radial.lengthSq() <= EPSILON) this._radial.copy(start.up);
            else this._radial.normalize();
            this._direction.copy(start.velocity)
                .addScaledVector(this._radial, -start.velocity.dot(this._radial));
            if (this._direction.lengthSq() <= EPSILON) this._direction.crossVectors(start.up, this._radial);
            this._direction.normalize();
            this._axis.crossVectors(this._radial, this._direction).normalize();
            if (this._axis.lengthSq() <= EPSILON) this._axis.copy(start.up).normalize();
            this._writeOrbitNode(
                sourcePlanet,
                this._radial,
                this._axis,
                0.3,
                Math.max(
                    start.position.distanceTo(sourcePlanet.center),
                    sourcePlanet.radius + sourcePlanet.surfaceAltitude,
                ),
                Math.min(speed, Math.max(1, start.velocity.length()) * 1.12),
                this._nodeA,
            );
            this._nodeB.position.copy(this._nodeA.position)
                .addScaledVector(this._nodeA.velocity, distance * 0.2 / Math.max(1, this._nodeA.velocity.length()))
                .addScaledVector(this._nodeA.up, Math.max(40, this._settings.departureLift));
            this._nodeC.position.copy(this._nodeB.position)
                .addScaledVector(this._direction, distance * 0.8)
                .addScaledVector(this._right, this._candidateAimX * this._settings.aimLateralRange)
                .addScaledVector(this._up, this._candidateAimY * this._settings.aimVerticalRange);
            this._directionB.copy(this._nodeB.position).sub(this._nodeA.position).normalize();
            writeMovingState(this._nodeB, this._nodeB.position, this._directionB, speed, this._nodeA.up);
            this._directionB.copy(this._nodeC.position).sub(this._nodeB.position).normalize();
            writeMovingState(this._nodeC, this._nodeC.position, this._directionB, speed, this._up);
        } else {
            this._nodeA.position.copy(start.position)
                .addScaledVector(this._direction, distance * 0.48)
                .addScaledVector(this._right, this._candidateAimX * this._settings.aimLateralRange * 0.42)
                .addScaledVector(this._up, this._candidateAimY * this._settings.aimVerticalRange * 0.42);
            this._nodeB.position.copy(start.position)
                .addScaledVector(this._direction, distance)
                .addScaledVector(this._right, this._candidateAimX * this._settings.aimLateralRange)
                .addScaledVector(this._up, this._candidateAimY * this._settings.aimVerticalRange);
            this._directionB.copy(this._nodeB.position).sub(start.position).normalize();
            writeMovingState(this._nodeA, this._nodeA.position, this._directionB, speed, this._up);
            writeMovingState(this._nodeB, this._nodeB.position, this._directionB, speed, this._up);
        }
        this._repairOpenSpaceCurve(start, sourcePlanet, speed);
        this._writeOpenSpaceNodeStates(sourcePlanet, speed);
        this._appendOpenSpaceSegments(start, sourcePlanet, speed, target);
    }

    private _writeOpenSpaceNodeStates(sourcePlanet: PlanetRegionNode | null, speed: number) {
        if (sourcePlanet) {
            this._directionB.copy(this._nodeB.position).sub(this._nodeA.position).normalize();
            writeMovingState(this._nodeB, this._nodeB.position, this._directionB, speed, this._nodeA.up);
            this._directionB.copy(this._nodeC.position).sub(this._nodeB.position).normalize();
            writeMovingState(this._nodeC, this._nodeC.position, this._directionB, speed, this._up);
            return;
        }
        this._directionB.copy(this._nodeB.position).sub(this._start.position).normalize();
        writeMovingState(this._nodeA, this._nodeA.position, this._directionB, speed, this._up);
        writeMovingState(this._nodeB, this._nodeB.position, this._directionB, speed, this._up);
    }

    private _appendOpenSpaceSegments(
        start: Readonly<MovementBoundaryState>,
        sourcePlanet: PlanetRegionNode | null,
        speed: number,
        target: MovementRoute,
    ) {
        const samples = this._settings.arcLengthSamples;
        if (sourcePlanet) {
            target.appendQuintic(
                start,
                this._nodeA,
                durationFor(start.position.distanceTo(this._nodeA.position), speed),
                "space-surface-release",
                samples,
            );
            target.appendQuintic(
                this._nodeA,
                this._nodeB,
                durationFor(this._nodeA.position.distanceTo(this._nodeB.position), speed),
                "space-departure-lift",
                samples,
            );
            target.appendQuintic(
                this._nodeB,
                this._nodeC,
                durationFor(this._nodeB.position.distanceTo(this._nodeC.position), speed),
                "space-continuation",
                samples,
            );
            return;
        }
        target.appendQuintic(
            start,
            this._nodeA,
            durationFor(start.position.distanceTo(this._nodeA.position), speed),
            "space-aim",
            samples,
        );
        target.appendQuintic(
            this._nodeA,
            this._nodeB,
            durationFor(this._nodeA.position.distanceTo(this._nodeB.position), speed),
            "space-continuation",
            samples,
        );
    }

    private _repairOpenSpaceCurve(
        start: Readonly<MovementBoundaryState>,
        sourcePlanet: PlanetRegionNode | null,
        speed: number,
    ) {
        const probeCount = 96;
        for (let attempt = 0; attempt < 5; attempt += 1) {
            this._writeOpenSpaceNodeStates(sourcePlanet, speed);
            this._probeRoute.beginBuild(MOVEMENT_DOMAIN.OPEN_SPACE);
            this._appendOpenSpaceSegments(start, sourcePlanet, speed, this._probeRoute);
            this._probeRoute.finishBuild();

            let worstPenetration = 0;
            let worstObstacle: PlanetRegionNode | null = null;
            let worstPhase = "";
            for (let sampleIndex = 0; sampleIndex <= probeCount; sampleIndex += 1) {
                this._probeRoute.sampleDistance(
                    this._probeRoute.length * sampleIndex / probeCount,
                    this._probeSample,
                );
                for (let obstacleIndex = 0; obstacleIndex < this._candidateObstacles.length; obstacleIndex += 1) {
                    const obstacle = this._candidateObstacles[obstacleIndex];
                    const penetration = obstacle.radius + 16
                        - this._probeSample.position.distanceTo(obstacle.center);
                    if (penetration <= worstPenetration) continue;
                    worstPenetration = penetration;
                    worstObstacle = obstacle;
                    worstPhase = this._probeSample.phase;
                    this._position.copy(this._probeSample.position);
                }
            }
            if (!worstObstacle || worstPenetration <= 0.02) return;

            this._avoidance.copy(this._position).sub(worstObstacle.center);
            if (this._avoidance.lengthSq() <= EPSILON) {
                this._avoidance.copy(this._right).add(this._up).normalize();
            } else {
                this._avoidance.normalize();
            }
            const correction = worstPenetration * 1.9 + 28;
            if (sourcePlanet) {
                if (worstPhase === "space-surface-release" || worstPhase === "space-departure-lift") {
                    this._nodeB.position.addScaledVector(this._nodeA.up, correction);
                } else {
                    this._nodeC.position.addScaledVector(this._avoidance, correction);
                }
            } else {
                this._nodeA.position.addScaledVector(this._avoidance, correction * 0.55);
                this._nodeB.position.addScaledVector(this._avoidance, correction);
            }
        }
    }

    /** Pushes the cruise midpoint away from any non-endpoint planet proxy. */
    private _avoidCruisePlanets(
        start: THREE.Vector3,
        midpoint: THREE.Vector3,
        end: THREE.Vector3,
    ) {
        for (let pass = 0; pass < 3; pass += 1) {
            for (let index = 0; index < this._candidateObstacles.length; index += 1) {
                const obstacle = this._candidateObstacles[index];
                const endpointMargin = obstacle === this._candidateSourcePlanet
                    ? 80
                    : obstacle === this._candidateTargetPlanet ? 50 : 20;
                const clearance = obstacle.radius + obstacle.surfaceAltitude + endpointMargin;
                this._pushMidpointFromSegmentObstacle(start, midpoint, obstacle, clearance);
                this._pushMidpointFromSegmentObstacle(midpoint, end, obstacle, clearance);
            }
        }
    }

    private _pushMidpointFromSegmentObstacle(
        segmentStart: THREE.Vector3,
        segmentEnd: THREE.Vector3,
        obstacle: PlanetRegionNode,
        clearance: number,
    ) {
        this._segment.copy(segmentEnd).sub(segmentStart);
        const lengthSq = this._segment.lengthSq();
        const fraction = lengthSq > EPSILON
            ? THREE.MathUtils.clamp(
                this._avoidance.copy(obstacle.center).sub(segmentStart).dot(this._segment) / lengthSq,
                0,
                1,
            )
            : 0;
        this._position.copy(segmentStart).addScaledVector(this._segment, fraction);
        this._avoidance.copy(this._position).sub(obstacle.center);
        const distance = this._avoidance.length();
        if (distance >= clearance) return;
        if (distance <= EPSILON) this._avoidance.copy(this._right).add(this._up).normalize();
        else this._avoidance.multiplyScalar(1 / distance);
        this._nodeC.position.addScaledVector(
            this._avoidance,
            clearance - distance + Math.max(24, obstacle.surfaceAltitude),
        );
    }

    private _frameFromBoundary(start: Readonly<MovementBoundaryState>) {
        this._direction.copy(start.velocity);
        if (this._direction.lengthSq() <= EPSILON) this._direction.set(0, 0, 1);
        else this._direction.normalize();
        this._up.copy(start.up).addScaledVector(this._direction, -start.up.dot(this._direction));
        if (this._up.lengthSq() <= EPSILON) {
            if (Math.abs(this._direction.y) < 0.9) this._up.set(0, 1, 0);
            else this._up.set(1, 0, 0);
            this._up.addScaledVector(this._direction, -this._up.dot(this._direction));
        }
        this._up.normalize();
        this._right.crossVectors(this._up, this._direction).normalize();
    }

    private _writeOrbitNode(
        planet: PlanetRegionNode,
        startRadial: THREE.Vector3,
        axis: THREE.Vector3,
        angle: number,
        orbitRadius: number,
        speed: number,
        target: MovementBoundaryState,
    ) {
        this._quaternion.setFromAxisAngle(axis, angle);
        this._radialB.copy(startRadial).applyQuaternion(this._quaternion).normalize();
        this._directionB.crossVectors(axis, this._radialB).normalize();
        this._position.copy(planet.center).addScaledVector(this._radialB, orbitRadius);
        writeMovingState(target, this._position, this._directionB, speed, this._radialB);
        target.acceleration.copy(this._radialB).multiplyScalar(-speed * speed / orbitRadius);
    }
}

function writeMovingState(
    target: MovementBoundaryState,
    position: THREE.Vector3,
    direction: THREE.Vector3,
    speed: number,
    up: THREE.Vector3,
) {
    target.position.copy(position);
    target.velocity.copy(direction).normalize().multiplyScalar(speed);
    target.acceleration.set(0, 0, 0);
    target.up.copy(up);
    return target;
}

function durationFor(distance: number, speed: number) {
    return Math.max(0.3, distance / Math.max(1, speed));
}

function sanitizeRouteSettings(settings: MovementRouteSettings): MovementRouteSettings {
    return {
        cruiseSpeed: positive(settings.cruiseSpeed, 1),
        surfaceSpeed: positive(settings.surfaceSpeed, 1),
        transferSpeed: positive(settings.transferSpeed, 1),
        spaceSpeed: positive(settings.spaceSpeed, 1),
        arrivalSpeed: positive(settings.arrivalSpeed, 1),
        departureDistance: positive(settings.departureDistance, 1),
        departureLift: Math.max(0, finite(settings.departureLift, 0)),
        routeBend: clampFinite(settings.routeBend, 0, 1, 0.18),
        aimDistance: positive(settings.aimDistance, 1),
        aimLateralRange: Math.max(0, finite(settings.aimLateralRange, 0)),
        aimVerticalRange: Math.max(0, finite(settings.aimVerticalRange, 0)),
        protectedDistance: Math.max(0, finite(settings.protectedDistance, 0)),
        arcLengthSamples: Math.max(8, Math.min(256, Math.floor(finite(settings.arcLengthSamples, 64)))),
        previewPointCount: Math.max(2, Math.floor(finite(settings.previewPointCount, 96))),
        slingshotClearance: Math.max(0, finite(settings.slingshotClearance, 0)),
        slingshotArcRadians: Math.max(0.05, finite(settings.slingshotArcRadians, Math.PI)),
        aimChargeSeconds: positive(settings.aimChargeSeconds, 0.72),
        boostReleaseMultiplier: Math.max(1, finite(settings.boostReleaseMultiplier, 1)),
    };
}

function finite(value: number, fallback: number) {
    return Number.isFinite(value) ? value : fallback;
}

function positive(value: number, fallback: number) {
    const normalized = finite(value, fallback);
    return normalized > EPSILON ? normalized : fallback;
}
