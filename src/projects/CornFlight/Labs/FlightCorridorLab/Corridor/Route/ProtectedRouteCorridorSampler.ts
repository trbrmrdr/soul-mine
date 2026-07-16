import * as THREE from "three";
import type { ReadonlyVector3Like } from "../../../../../../base/world-flow/Trajectory/QuinticHermite";
import { CorridorSample, type CorridorSampler } from "../CorridorTypes";
import { InterplanetRoutePlan } from "../InterplanetRoutePlan";
import {
    ProtectedRouteContinuationSegment,
    RouteKinematicSample,
    type RouteKinematicBoundary,
} from "./ProtectedRouteContinuationSegment";

const EPSILON = 0.000001;
const JOIN_GUARD_TOLERANCE = 0.01;

export type ProtectedRouteCorridorConfigureInput = {
    route: InterplanetRoutePlan;
    /** Semantic distance готового route, к которой присоединяется C2-prefix. */
    routeJoinDistance: number;
    /** Фактическая P/V/A героя в момент смены route/domain. */
    start: RouteKinematicBoundary;
    /** Скорость и ускорение целевой C2-границы; позицию и tangent задаёт route. */
    join: RouteKinematicBoundary;
    startUp: ReadonlyVector3Like;
    durationSeconds: number;
    joinGuardDistance: number;
    arcLengthSamples?: number;
};

/**
 * Один continuous sampler: C2-продолжение фактического движения, затем suffix
 * готового InterplanetRoutePlan. Горячие sample-path не создают объектов.
 */
export class ProtectedRouteCorridorSampler implements CorridorSampler {
    readonly closed = false;
    readonly prefix = new ProtectedRouteContinuationSegment();

    private _route: InterplanetRoutePlan | undefined;
    private _routeJoinDistance = 0;
    private _configurationRevision = 0;
    private _joinGuardDistance = 0;

    private readonly _startBoundary = new RouteKinematicSample();
    private readonly _joinBoundary = new RouteKinematicSample();
    private readonly _kinematicSample = new RouteKinematicSample();
    private readonly _routeJoinSample = new CorridorSample();
    private readonly _startTangent = new THREE.Vector3(0, 0, 1);
    private readonly _startUp = new THREE.Vector3(0, 1, 0);
    private readonly _transportedUp = new THREE.Vector3(0, 1, 0);
    private readonly _cross = new THREE.Vector3();
    private readonly _fallback = new THREE.Vector3();
    private readonly _transport = new THREE.Quaternion();
    private readonly _twist = new THREE.Quaternion();
    private readonly _matrix = new THREE.Matrix4();
    private readonly _emptyVector = new THREE.Vector3();
    private readonly _emptyOrientation = new THREE.Quaternion();
    private _joinTwistAngle = 0;

    get length() {
        return this.prefix.length + (this._route
            ? Math.max(0, this._route.length - this._routeJoinDistance)
            : 0);
    }
    get routeJoinDistance() { return this._routeJoinDistance; }
    get joinDistance() { return this.prefix.joinDistance; }
    get firstJoinDistance() { return this.prefix.joinDistance; }
    get joinGuardDistance() { return this._joinGuardDistance; }
    get geometryRevision() {
        return this._configurationRevision + (this._route ? this._route.geometryRevision : 0);
    }

    get hasLanding() { return this._route ? this._route.hasLanding : false; }
    get captureStartDistance() {
        if (!this._route || !this._route.hasLanding) return Number.POSITIVE_INFINITY;
        return this.compositeDistanceForRouteDistance(this._route.captureStartDistance);
    }
    get protectedDistance() {
        return this._route ? this._route.protectedDistance : 0;
    }
    get landingPosition() { return this._route ? this._route.landingPosition : this._emptyVector; }
    get landingNormal() { return this._route ? this._route.landingNormal : this._emptyVector; }
    get landingTangent() { return this._route ? this._route.landingTangent : this._emptyVector; }
    get landingUp() { return this._route ? this._route.landingUp : this._emptyVector; }
    get landingRight() { return this._route ? this._route.landingRight : this._emptyVector; }
    get landingOrientation() {
        return this._route ? this._route.landingOrientation : this._emptyOrientation;
    }

    configure(input: ProtectedRouteCorridorConfigureInput) {
        const route = input.route;
        const routeJoinDistance = THREE.MathUtils.clamp(
            finite(input.routeJoinDistance, route.firstJoinDistance),
            0,
            route.length,
        );
        const joinGuardDistance = Math.max(0, finite(input.joinGuardDistance, 0));
        if (routeJoinDistance + JOIN_GUARD_TOLERANCE < joinGuardDistance) {
            throw new Error(
                "ProtectedRouteCorridorSampler.configure: route join находится внутри join guard",
            );
        }

        route.sample(routeJoinDistance, this._routeJoinSample);
        this._route = route;
        this._routeJoinDistance = routeJoinDistance;
        this._joinGuardDistance = joinGuardDistance;

        this._startBoundary.copy(input.start);
        this._joinBoundary.copy(input.join);
        this._joinBoundary.position.copy(this._routeJoinSample.position);
        const requestedJoinSpeed = this._joinBoundary.velocity.length();
        const fallbackJoinSpeed = Math.max(EPSILON, this._startBoundary.velocity.length());
        this._joinBoundary.velocity.copy(this._routeJoinSample.tangent)
            .multiplyScalar(requestedJoinSpeed > EPSILON ? requestedJoinSpeed : fallbackJoinSpeed);

        this.prefix.configure({
            start: this._startBoundary,
            join: this._joinBoundary,
            durationSeconds: input.durationSeconds,
            joinGuardDistance,
            preserveJoinPosition: true,
            arcLengthSamples: input.arcLengthSamples,
        });
        if (this.prefix.joinDistance + JOIN_GUARD_TOLERANCE < joinGuardDistance) {
            throw new Error(
                "ProtectedRouteCorridorSampler.configure: C2-prefix короче join guard",
            );
        }

        this._configurePrefixFrame(input.startUp);
        this._configurationRevision += 1;
        return this;
    }

    sampleCenterline(distance: number, position: THREE.Vector3, tangent: THREE.Vector3) {
        const sampledDistance = this._clampCompositeDistance(distance);
        if (sampledDistance < this.prefix.length) {
            this.prefix.sampleCenterline(sampledDistance, position, tangent);
            return;
        }
        const route = this._requireRoute();
        route.sampleCenterline(this.routeDistanceAt(sampledDistance), position, tangent);
    }

    sample(distance: number, target: CorridorSample) {
        const sampledDistance = this._clampCompositeDistance(distance);
        if (sampledDistance >= this.prefix.length) {
            this._requireRoute().sample(this.routeDistanceAt(sampledDistance), target);
            return this._writeCompositeDistance(sampledDistance, target);
        }

        this.prefix.sampleDistance(sampledDistance, this._kinematicSample);
        target.position.copy(this._kinematicSample.position);
        target.tangent.copy(this._kinematicSample.velocity);
        if (target.tangent.lengthSq() < EPSILON) target.tangent.copy(this._startTangent);
        else target.tangent.normalize();

        const prefixProgress = this.prefix.length > EPSILON
            ? THREE.MathUtils.clamp(sampledDistance / this.prefix.length, 0, 1)
            : 1;
        this._transport.setFromUnitVectors(this._startTangent, target.tangent);
        target.up.copy(this._startUp).applyQuaternion(this._transport);
        target.up.addScaledVector(target.tangent, -target.up.dot(target.tangent));
        normalizeOrthogonal(target.up, target.tangent, this._fallback);

        const twistProgress = smootherStep(prefixProgress);
        if (Math.abs(this._joinTwistAngle) > EPSILON && twistProgress > EPSILON) {
            this._twist.setFromAxisAngle(target.tangent, this._joinTwistAngle * twistProgress);
            target.up.applyQuaternion(this._twist);
        }
        target.right.crossVectors(target.up, target.tangent);
        normalizeOrthogonal(target.right, target.tangent, this._fallback);
        target.up.crossVectors(target.tangent, target.right).normalize();
        this._matrix.makeBasis(target.right, target.up, target.tangent);
        target.orientation.setFromRotationMatrix(this._matrix).normalize();

        target.radiusU = this._routeJoinSample.radiusU;
        target.radiusV = this._routeJoinSample.radiusV;
        target.safetyRadius = this._routeJoinSample.safetyRadius;
        target.captureRadius = this._routeJoinSample.captureRadius;
        return this._writeCompositeDistance(sampledDistance, target);
    }

    /** Mapping для edit/capture metadata между composite и semantic route. */
    routeDistanceAt(compositeDistance: number) {
        const sampledDistance = this._clampCompositeDistance(compositeDistance);
        if (sampledDistance <= this.prefix.length) {
            if (this.prefix.length <= EPSILON) return this._routeJoinDistance;
            return this._routeJoinDistance * sampledDistance / this.prefix.length;
        }
        const route = this._requireRoute();
        return THREE.MathUtils.clamp(
            this._routeJoinDistance + sampledDistance - this.prefix.length,
            0,
            route.length,
        );
    }

    compositeDistanceForRouteDistance(routeDistance: number) {
        const route = this._requireRoute();
        const sampledRouteDistance = THREE.MathUtils.clamp(finite(routeDistance, 0), 0, route.length);
        if (sampledRouteDistance <= this._routeJoinDistance) {
            if (this._routeJoinDistance <= EPSILON) return this.prefix.length;
            return this.prefix.length * sampledRouteDistance / this._routeJoinDistance;
        }
        return THREE.MathUtils.clamp(
            this.prefix.length + sampledRouteDistance - this._routeJoinDistance,
            0,
            this.length,
        );
    }

    private _configurePrefixFrame(startUp: ReadonlyVector3Like) {
        this._startTangent.copy(this.prefix.start.velocity);
        if (this._startTangent.lengthSq() < EPSILON) {
            this._startTangent.copy(this._routeJoinSample.tangent);
        }
        normalizeOr(this._startTangent, this._fallback.set(0, 0, 1));

        copyFiniteVector(this._startUp, startUp);
        normalizeOrthogonal(this._startUp, this._startTangent, this._fallback);

        this._transport.setFromUnitVectors(this._startTangent, this._routeJoinSample.tangent);
        this._transportedUp.copy(this._startUp).applyQuaternion(this._transport);
        this._transportedUp.addScaledVector(
            this._routeJoinSample.tangent,
            -this._transportedUp.dot(this._routeJoinSample.tangent),
        );
        normalizeOrthogonal(this._transportedUp, this._routeJoinSample.tangent, this._fallback);
        this._cross.crossVectors(this._transportedUp, this._routeJoinSample.up);
        this._joinTwistAngle = Math.atan2(
            this._routeJoinSample.tangent.dot(this._cross),
            THREE.MathUtils.clamp(this._transportedUp.dot(this._routeJoinSample.up), -1, 1),
        );
    }

    private _writeCompositeDistance(distance: number, target: CorridorSample) {
        target.distance = distance;
        target.progress = this.length > EPSILON ? distance / this.length : 0;
        return target;
    }

    private _clampCompositeDistance(distance: number) {
        return THREE.MathUtils.clamp(finite(distance, 0), 0, this.length);
    }

    private _requireRoute() {
        if (!this._route) {
            throw new Error("ProtectedRouteCorridorSampler: sampler ещё не настроен");
        }
        return this._route;
    }
}

function finite(value: number, fallback: number) {
    return Number.isFinite(value) ? value : fallback;
}

function copyFiniteVector(target: THREE.Vector3, source: ReadonlyVector3Like) {
    target.set(finite(source.x, 0), finite(source.y, 0), finite(source.z, 0));
    return target;
}

function normalizeOr(target: THREE.Vector3, fallback: THREE.Vector3) {
    if (target.lengthSq() < EPSILON) target.copy(fallback);
    if (target.lengthSq() < EPSILON) target.set(0, 0, 1);
    return target.normalize();
}

function normalizeOrthogonal(target: THREE.Vector3, tangent: THREE.Vector3, fallback: THREE.Vector3) {
    target.addScaledVector(tangent, -target.dot(tangent));
    if (target.lengthSq() < EPSILON) {
        fallback.set(Math.abs(tangent.y) < 0.9 ? 0 : 1, Math.abs(tangent.y) < 0.9 ? 1 : 0, 0);
        target.copy(fallback).addScaledVector(tangent, -fallback.dot(tangent));
    }
    return target.normalize();
}

function smootherStep(value: number) {
    const clamped = THREE.MathUtils.clamp(value, 0, 1);
    return clamped * clamped * clamped * (clamped * (clamped * 6 - 15) + 10);
}
