import * as THREE from "three";
import { MovementRoute } from "./MovementRoute";
import { AsteroidRegionNode, PlanetRegionNode } from "./WorldRegionGraph";
import {
    DEFAULT_MOVEMENT_ROUTE_SETTINGS,
    MOVEMENT_DOMAIN,
    MovementBoundaryState,
    MovementRouteSample,
    MovementRouteSettings,
} from "./WorldFlowMovementTypes";

const EPSILON = 0.000000001;

export type AsteroidSlingshotRequest = {
    start: Readonly<MovementBoundaryState>;
    asteroid: AsteroidRegionNode;
    targetPlanet: PlanetRegionNode;
    boost?: number;
    arcRadians?: number;
};

/** Builds approach -> analytic tangential orbit -> C2 departure. */
export class AsteroidSlingshotPlanner {
    private _settings: MovementRouteSettings = { ...DEFAULT_MOVEMENT_ROUTE_SETTINGS };
    private readonly _entry = new MovementBoundaryState();
    private readonly _exit = new MovementBoundaryState();
    private readonly _landing = new MovementBoundaryState();
    private readonly _arcEndSample = new MovementRouteSample();
    private readonly _radial = new THREE.Vector3();
    private readonly _axis = new THREE.Vector3();
    private readonly _tangent = new THREE.Vector3();
    private readonly _targetDirection = new THREE.Vector3();
    private readonly _fallbackAxis = new THREE.Vector3();

    constructor(settings: Partial<MovementRouteSettings> = {}) {
        this.applySettings(settings);
    }

    applySettings(settings: Partial<MovementRouteSettings>) {
        this._settings = { ...this._settings, ...settings };
        return this;
    }

    plan(request: AsteroidSlingshotRequest, target: MovementRoute) {
        target.beginBuild(MOVEMENT_DOMAIN.TRANSFER_CORRIDOR, request.targetPlanet.id);
        this.append(request, target);
        return target.finishBuild();
    }

    /** Appends a C2 slingshot tail to a route that is already in build mode. */
    append(request: AsteroidSlingshotRequest, target: MovementRoute) {
        const boost = Math.max(0.25, Math.min(4, Number.isFinite(request.boost) ? request.boost as number : 1));
        const orbitRadius = request.asteroid.radius + Math.max(0, this._settings.slingshotClearance);
        const arcRadians = Math.max(
            0.05,
            Number.isFinite(request.arcRadians)
                ? Math.abs(request.arcRadians as number)
                : Math.abs(this._settings.slingshotArcRadians),
        );
        const arcSpeed = Math.max(
            1,
            this._settings.transferSpeed * boost * this._settings.boostReleaseMultiplier,
        );

        this._radial.copy(request.start.position).sub(request.asteroid.center);
        if (this._radial.lengthSq() <= EPSILON) this._radial.set(1, 0, 0);
        else this._radial.normalize();
        this._tangent.copy(request.start.velocity)
            .addScaledVector(this._radial, -request.start.velocity.dot(this._radial));
        if (this._tangent.lengthSq() <= EPSILON) {
            this._tangent.copy(request.targetPlanet.center).sub(request.asteroid.center);
            this._tangent.addScaledVector(this._radial, -this._tangent.dot(this._radial));
        }
        if (this._tangent.lengthSq() <= EPSILON) {
            if (Math.abs(this._radial.y) < 0.9) this._fallbackAxis.set(0, 1, 0);
            else this._fallbackAxis.set(1, 0, 0);
            this._tangent.crossVectors(this._fallbackAxis, this._radial);
        }
        this._tangent.normalize();
        this._axis.crossVectors(this._radial, this._tangent).normalize();
        if (this._axis.lengthSq() <= EPSILON) this._axis.set(0, 1, 0);

        this._entry.position.copy(request.asteroid.center).addScaledVector(this._radial, orbitRadius);
        this._entry.velocity.copy(this._tangent).multiplyScalar(arcSpeed);
        this._entry.acceleration.copy(this._radial).multiplyScalar(-arcSpeed * arcSpeed / orbitRadius);
        this._entry.up.copy(this._axis);

        const approachDistance = request.start.position.distanceTo(this._entry.position);
        const approachSpeed = Math.max(this._settings.transferSpeed, request.start.velocity.length(), 1);
        const arcDuration = orbitRadius * arcRadians / arcSpeed;
        target.appendQuintic(
            request.start,
            this._entry,
            Math.max(0.35, approachDistance / approachSpeed),
            "slingshot-approach",
            this._settings.arcLengthSamples,
        );
        target.appendCircularArc(
            request.asteroid.center,
            this._axis,
            this._radial,
            orbitRadius,
            arcRadians,
            arcDuration,
            "slingshot-arc",
        );
        target.sampleDistance(target.length, this._arcEndSample);
        this._exit.copyFrom(this._arcEndSample);

        this._radial.copy(this._exit.position).sub(request.targetPlanet.center);
        if (this._radial.lengthSq() <= EPSILON) {
            this._radial.copy(this._exit.velocity).multiplyScalar(-1);
        }
        this._radial.normalize();
        const landingRadius = request.targetPlanet.radius + request.targetPlanet.surfaceAltitude;
        this._landing.position.copy(request.targetPlanet.center).addScaledVector(this._radial, landingRadius);
        this._targetDirection.copy(this._exit.velocity)
            .addScaledVector(this._radial, -this._exit.velocity.dot(this._radial));
        if (this._targetDirection.lengthSq() <= EPSILON) {
            this._targetDirection.crossVectors(this._axis, this._radial);
        }
        this._targetDirection.normalize();
        this._landing.velocity.copy(this._targetDirection).multiplyScalar(this._settings.arrivalSpeed);
        this._landing.acceleration.copy(this._radial).multiplyScalar(
            -this._settings.arrivalSpeed * this._settings.arrivalSpeed / landingRadius,
        );
        this._landing.up.copy(this._radial);

        const departureDistance = this._exit.position.distanceTo(this._landing.position);
        target.appendQuintic(
            this._exit,
            this._landing,
            Math.max(0.5, departureDistance / Math.max(1, this._settings.transferSpeed * boost)),
            "slingshot-departure",
            this._settings.arcLengthSamples,
        );
        return target;
    }
}
