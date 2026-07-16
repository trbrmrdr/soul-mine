import * as THREE from "three";
import {
    CorridorRadii,
    CorridorSample,
    CorridorSampler,
} from "./CorridorTypes";
import { ParallelTransportCorridorSampler } from "./ParallelTransportCorridorSampler";
import { SpaceSplineSampler } from "./SpaceSplineSampler";

const EPSILON = 0.000001;
const MAX_SURFACE_ARC = Math.PI * 0.9;
const ROUTE_KNOT_COUNT = 6;
const ROUTE_CONTROL_POINT_COUNT = 1 + (ROUTE_KNOT_COUNT - 1) * 3;
const HANDLE_FRACTION = 0.22;
const JOIN_GUARD_EPSILON = 0.001;

export type RoutePlanet = {
    center: THREE.Vector3;
    radius: number;
};

export type InterplanetRouteSettings = CorridorRadii & {
    arcLengthSamples: number;
    frameSegments: number;
    /** Длина продолжения фактической дуги исходной сферы до полного отрыва. */
    surfaceContinuationDistance: number;
    /** Высота конца departure blend над игровым радиусом исходной сферы. */
    departureLift: number;
    /** Длина отдельного участка мягкого отрыва после surface continuation. */
    departureBlendDistance?: number;
    /** Общий подъём двух space-cruise anchors над локальными радиальными рамками. */
    cruiseLift?: number;
    /** Длина мягкого участка захвата вдоль целевой сферы. */
    arrivalContinuationDistance: number;
    /** Высота начала capture blend над игровым радиусом целевой сферы. */
    arrivalLift: number;
    /** Длина отдельного approach-участка до начала surface capture. */
    arrivalBlendDistance?: number;
    /** Максимальный боковой сдвиг landing normal, задаваемый aimX. */
    aimLateral: number;
    /** Максимальный вертикальный сдвиг landing normal, задаваемый aimY. */
    aimVertical: number;
    /** Дополнительная длина departure и высота дуги при boost=1. */
    boostDistance: number;
    /** Неизменяемое окно активного маршрута перед героем. */
    protectedDistance: number;
    /** Минимальная дуговая дистанция до первого нового semantic join маршрута. */
    joinGuardDistance: number;
};

export type InterplanetRouteBuildInput = {
    startPosition: THREE.Vector3;
    startTangent: THREE.Vector3;
    startUp: THREE.Vector3;
    source: RoutePlanet;
    target: RoutePlanet;
    altitude: number;
    aimX: number;
    aimY: number;
    boost: number;
    startOnSurface?: boolean;
    settings: InterplanetRouteSettings;
};

export type MissContinuationBuildInput = {
    startPosition: THREE.Vector3;
    startTangent: THREE.Vector3;
    startUp: THREE.Vector3;
    distance: number;
    aimX: number;
    aimY: number;
    settings: InterplanetRouteSettings;
};

/**
 * Самодостаточный маршрут героя. Две инстанции класса безопасно используются как
 * active/candidate: spline, arc-length lookup и parallel-transport frames не общие.
 */
export class InterplanetRoutePlan implements CorridorSampler {
    readonly closed = false;
    readonly landingPosition = new THREE.Vector3();
    readonly landingNormal = new THREE.Vector3();
    readonly landingTangent = new THREE.Vector3();
    readonly landingUp = new THREE.Vector3();
    readonly landingRight = new THREE.Vector3();
    readonly landingOrientation = new THREE.Quaternion();
    captureStartDistance = Number.POSITIVE_INFINITY;
    protectedDistance = 0;
    joinGuardDistance = 0;
    firstJoinDistance = 0;
    hasLanding = false;

    private readonly _routePoints = Array.from({ length: ROUTE_CONTROL_POINT_COUNT }, (_, index) => (
        new THREE.Vector3(0, 0, index)
    ));
    private readonly _missPoints = Array.from({ length: 7 }, (_, index) => (
        new THREE.Vector3(0, 0, index)
    ));
    private _activePoints: readonly THREE.Vector3[] = this._routePoints;
    private readonly _centerline = new SpaceSplineSampler({
        controlPoints: this._routePoints,
        arcLengthSamples: 32,
    });
    private readonly _sampler = new ParallelTransportCorridorSampler(this._centerline, {
        radiusU: 1,
        radiusV: 1,
        safetyRadius: 0,
        captureRadius: 0,
        frameSegments: 16,
        initialUp: new THREE.Vector3(0, 1, 0),
    });

    private readonly _sourceNormal = new THREE.Vector3();
    private readonly _startTangent = new THREE.Vector3();
    private readonly _startUp = new THREE.Vector3();
    private readonly _startRight = new THREE.Vector3();
    private readonly _departureNormal = new THREE.Vector3();
    private readonly _departureTangent = new THREE.Vector3();
    private readonly _nearNormal = new THREE.Vector3();
    private readonly _landingFrameX = new THREE.Vector3();
    private readonly _landingFrameY = new THREE.Vector3();
    private readonly _captureNormal = new THREE.Vector3();
    private readonly _captureTangent = new THREE.Vector3();
    private readonly _missMidTangent = new THREE.Vector3();
    private readonly _missEndTangent = new THREE.Vector3();
    private readonly _routeKnots = Array.from({ length: ROUTE_KNOT_COUNT }, () => new THREE.Vector3());
    private readonly _routeTangents = Array.from({ length: ROUTE_KNOT_COUNT }, () => new THREE.Vector3());
    private readonly _routeChords = Array.from({ length: ROUTE_KNOT_COUNT - 1 }, () => new THREE.Vector3());
    private readonly _routeChordLengths = new Float32Array(ROUTE_KNOT_COUNT - 1);
    private readonly _routeHandles = new Float32Array(ROUTE_KNOT_COUNT);
    private readonly _frameInitialUp = new THREE.Vector3(0, 1, 0);
    private readonly _appliedSettings: InterplanetRouteSettings = {
        radiusU: 1,
        radiusV: 1,
        safetyRadius: 0,
        captureRadius: 0,
        arcLengthSamples: 32,
        frameSegments: 16,
        surfaceContinuationDistance: 1,
        departureLift: 0,
        arrivalContinuationDistance: 1,
        arrivalLift: 0,
        aimLateral: 0,
        aimVertical: 0,
        boostDistance: 0,
        protectedDistance: 0,
        joinGuardDistance: 0,
    };
    private readonly _fallback = new THREE.Vector3();
    private readonly _matrix = new THREE.Matrix4();
    private _geometryRevision = 0;

    get length() { return this._sampler.length; }
    get controlPointCount() { return this._activePoints.length; }
    get geometryRevision() { return this._geometryRevision; }

    /** Только актуальные control points: 16 у перелёта, 7 у miss continuation. */
    get controlPoints() { return this._activePoints; }

    /** Parameter общей Bezier-chain в точке пройденной длины. */
    parameterAtDistance(distance: number) {
        return this._centerline.parameterAtDistance(distance);
    }

    distanceAtParameter(parameter: number) {
        return this._centerline.distanceAtParameter(parameter);
    }

    /** Копирует control points в заранее выделенный xyz-буфер. */
    copyControlPointsTo(target: Float32Array, targetOffset = 0) {
        return this._centerline.copyControlPointsTo(target, targetOffset);
    }

    /**
     * Одним batch применяет готовый xyz-буфер к существующему route. Arc-length
     * lookup и parallel-transport frames пересчитываются по одному разу.
     * semanticSource передаёт landing/capture metadata от desired route.
     */
    applyControlPointBuffer(
        values: ArrayLike<number>,
        pointCount = this._activePoints.length,
        semanticSource?: InterplanetRoutePlan,
    ) {
        const destination = pointCount === this._missPoints.length
            ? this._missPoints
            : pointCount === this._routePoints.length
                ? this._routePoints
                : undefined;
        if (!destination) {
            throw new Error("InterplanetRoutePlan.applyControlPointBuffer: неподдерживаемое число control points");
        }
        if (values.length < pointCount * 3) {
            throw new Error("InterplanetRoutePlan.applyControlPointBuffer: xyz-буфер слишком мал");
        }
        for (let index = 0; index < pointCount; index += 1) {
            const offset = index * 3;
            destination[index].set(values[offset], values[offset + 1], values[offset + 2]);
        }

        if (this._activePoints !== destination) {
            this._activePoints = destination;
            this._apply(destination, this._frameInitialUp, this._appliedSettings);
        } else {
            this._centerline.applyControlPointBuffer(values, pointCount);
            this._sampler.rebuildFrames();
            this._geometryRevision += 1;
        }

        if (semanticSource && semanticSource !== this) {
            this._copySemanticMetadata(semanticSource);
        }
        this._refreshJoinMetadata();
        this.captureStartDistance = this.hasLanding
            ? this._centerline.distanceAtParameter(4 / 5)
            : Number.POSITIVE_INFINITY;
        return this;
    }

    build(input: InterplanetRouteBuildInput) {
        const settings = input.settings;
        const startOnSurface = input.startOnSurface !== false;
        const altitude = Math.max(0, finite(input.altitude, 0));
        const expectedSourceRadius = Math.max(1, finite(input.source.radius, 1) + altitude);
        const actualSourceRadius = input.startPosition.distanceTo(input.source.center);
        const sourceRadius = actualSourceRadius > EPSILON ? actualSourceRadius : expectedSourceRadius;
        const targetRadius = Math.max(1, finite(input.target.radius, 1) + altitude);
        const boost = Math.max(0, finite(input.boost, 0));
        const aimX = THREE.MathUtils.clamp(finite(input.aimX, 0), -1, 1);
        const aimY = THREE.MathUtils.clamp(finite(input.aimY, 0), -1, 1);
        const joinGuardDistance = Math.max(0, finite(settings.joinGuardDistance, 0));

        this._sourceNormal.copy(input.startPosition).sub(input.source.center);
        normalizeOr(this._sourceNormal, this._startUp.copy(input.startUp));
        tangentOnPlane(this._startTangent, input.startTangent, this._sourceNormal, this._startUp);
        orthogonalUp(this._startUp, input.startUp, this._startTangent, this._sourceNormal);
        this._startRight.crossVectors(this._startUp, this._startTangent).normalize();

        const boostDistance = Math.max(0, finite(settings.boostDistance, 0));
        const departureDistance = Math.max(
            1,
            joinGuardDistance,
            startOnSurface
                ? finite(settings.surfaceContinuationDistance, 1) + boost * boostDistance
                : finite(settings.protectedDistance, 1),
        );
        const departureAngle = startOnSurface
            ? THREE.MathUtils.clamp(departureDistance / sourceRadius, 0.001, MAX_SURFACE_ARC)
            : 0;
        const departureLift = (startOnSurface ? Math.max(0, finite(settings.departureLift, 0)) : 0)
            + boost * boostDistance * 0.35;

        if (startOnSurface) {
            this._departureNormal.copy(this._sourceNormal).multiplyScalar(Math.cos(departureAngle))
                .addScaledVector(this._startTangent, Math.sin(departureAngle)).normalize();
            this._departureTangent.copy(this._startTangent).multiplyScalar(Math.cos(departureAngle))
                .addScaledVector(this._sourceNormal, -Math.sin(departureAngle)).normalize();
        } else {
            this._departureTangent.copy(this._startTangent);
            this._departureNormal.copy(input.startPosition).addScaledVector(this._startTangent, departureDistance)
                .sub(input.source.center);
            normalizeOr(this._departureNormal, this._sourceNormal);
        }

        const knots = this._routeKnots;
        knots[0].copy(input.startPosition);
        if (startOnSurface) {
            knots[1].copy(input.source.center).addScaledVector(this._departureNormal, sourceRadius);
        } else {
            knots[1].copy(knots[0]).addScaledVector(this._startTangent, departureDistance);
        }
        ensureForwardGuard(
            knots[1],
            knots[0],
            this._startTangent,
            joinGuardDistance,
            this._fallback,
        );

        // Landing-frame использует конец surface continuation как устойчивую near-side опору.
        this._routePoints[3].copy(knots[1]);

        this._buildLandingFrame(input.target, targetRadius, aimX, aimY, settings);
        const arrivalDistance = Math.max(1, finite(settings.arrivalContinuationDistance, 1));
        const arrivalAngle = THREE.MathUtils.clamp(arrivalDistance / targetRadius, 0.001, MAX_SURFACE_ARC);
        const arrivalLift = Math.max(0, finite(settings.arrivalLift, 0));

        this._captureNormal.copy(this.landingNormal).multiplyScalar(Math.cos(arrivalAngle))
            .addScaledVector(this.landingTangent, -Math.sin(arrivalAngle)).normalize();
        this._captureTangent.copy(this.landingTangent).multiplyScalar(Math.cos(arrivalAngle))
            .addScaledVector(this.landingNormal, Math.sin(arrivalAngle)).normalize();

        knots[4].copy(input.target.center)
            .addScaledVector(this._captureNormal, targetRadius + arrivalLift);
        knots[5].copy(this.landingPosition);

        const bridgeDistance = Math.max(1, knots[1].distanceTo(knots[4]));
        const maxBlendDistance = Math.max(1, bridgeDistance * 0.28);
        const departureBlendDistance = THREE.MathUtils.clamp(
            Math.max(1, finite(settings.departureBlendDistance, departureDistance * 0.35)
                + boost * boostDistance * 0.2),
            1,
            maxBlendDistance,
        );
        const arrivalBlendDistance = THREE.MathUtils.clamp(
            Math.max(1, finite(settings.arrivalBlendDistance, arrivalDistance * 0.45)),
            1,
            maxBlendDistance,
        );
        const cruiseLift = Math.max(
            0,
            finite(settings.cruiseLift, Math.max(departureLift, arrivalLift) * 0.5),
        );
        const maxClearance = bridgeDistance * 0.35;
        const departureClearance = Math.min(maxClearance, departureLift + cruiseLift);
        const arrivalClearance = Math.min(maxClearance, arrivalLift + cruiseLift);

        knots[2].copy(knots[1])
            .addScaledVector(this._departureTangent, departureBlendDistance)
            .addScaledVector(this._departureNormal, departureClearance);
        knots[3].copy(knots[4])
            .addScaledVector(this._captureTangent, -arrivalBlendDistance)
            .addScaledVector(this._captureNormal, arrivalClearance);

        this._buildFivePartControls(
            startOnSurface ? circularArcHandle(sourceRadius, departureAngle) : departureDistance / 3,
            circularArcHandle(targetRadius, arrivalAngle),
        );

        const points = this._routePoints;
        this._activePoints = points;
        this._apply(points, this._startUp, settings);
        this._refreshJoinMetadata(joinGuardDistance);
        this.captureStartDistance = this._centerline.distanceAtParameter(4 / 5);
        this.protectedDistance = THREE.MathUtils.clamp(
            Math.max(0, finite(settings.protectedDistance, 0)),
            0,
            this.length,
        );
        this.hasLanding = true;
        return this;
    }

    buildMissContinuation(input: MissContinuationBuildInput) {
        const settings = input.settings;
        const joinGuardDistance = Math.max(0, finite(settings.joinGuardDistance, 0));
        const distance = Math.max(1, finite(input.distance, 1), joinGuardDistance * 2 + JOIN_GUARD_EPSILON);
        const aimX = THREE.MathUtils.clamp(finite(input.aimX, 0), -1, 1);
        const aimY = THREE.MathUtils.clamp(finite(input.aimY, 0), -1, 1);
        normalizeOr(this._startTangent.copy(input.startTangent), this._fallback.set(0, 0, 1));
        orthogonalUp(this._startUp, input.startUp, this._startTangent, this._fallback.set(0, 1, 0));
        this._startRight.crossVectors(this._startUp, this._startTangent).normalize();

        const lateral = aimX * Math.max(0, finite(settings.aimLateral, 0));
        const vertical = aimY * Math.max(0, finite(settings.aimVertical, 0));
        this._missMidTangent.copy(this._startTangent)
            .addScaledVector(this._startRight, lateral / distance)
            .addScaledVector(this._startUp, vertical / distance)
            .normalize();
        this._missEndTangent.copy(this._startTangent)
            .addScaledVector(this._startRight, lateral * 2 / distance)
            .addScaledVector(this._startUp, vertical * 2 / distance)
            .normalize();

        const handle = distance / 6;
        const points = this._missPoints;
        points[0].copy(input.startPosition);
        points[1].copy(points[0]).addScaledVector(this._startTangent, handle);
        points[3].copy(points[0]).addScaledVector(this._startTangent, distance * 0.5)
            .addScaledVector(this._startRight, lateral * 0.25)
            .addScaledVector(this._startUp, vertical * 0.25);
        points[2].copy(points[3]).addScaledVector(this._missMidTangent, -handle);
        points[4].copy(points[3]).addScaledVector(this._missMidTangent, handle);
        points[6].copy(points[0]).addScaledVector(this._startTangent, distance)
            .addScaledVector(this._startRight, lateral)
            .addScaledVector(this._startUp, vertical);
        points[5].copy(points[6]).addScaledVector(this._missEndTangent, -handle);

        this._activePoints = points;
        this._apply(points, this._startUp, settings);
        this._refreshJoinMetadata(joinGuardDistance);
        this.captureStartDistance = Number.POSITIVE_INFINITY;
        this.protectedDistance = THREE.MathUtils.clamp(
            Math.max(0, finite(settings.protectedDistance, 0)),
            0,
            this.length,
        );
        this.hasLanding = false;
        this.landingPosition.set(0, 0, 0);
        this.landingNormal.set(0, 0, 0);
        this.landingTangent.set(0, 0, 0);
        this.landingUp.set(0, 0, 0);
        this.landingRight.set(0, 0, 0);
        this.landingOrientation.identity();
        return this;
    }

    sampleCenterline(distance: number, position: THREE.Vector3, tangent: THREE.Vector3) {
        this._sampler.sampleCenterline(distance, position, tangent);
    }

    sample(distance: number, target: CorridorSample) {
        return this._sampler.sample(distance, target);
    }

    /** Атомарно принимает точную геометрию candidate без повторного planning. */
    copyFrom(source: InterplanetRoutePlan) {
        if (source === this) return this;
        const sourcePoints = source._activePoints;
        const destination = sourcePoints.length === this._missPoints.length
            ? this._missPoints
            : this._routePoints;
        if (sourcePoints.length !== destination.length) {
            throw new Error("InterplanetRoutePlan.copyFrom: несовместимое число control points");
        }
        for (let index = 0; index < sourcePoints.length; index += 1) {
            destination[index].copy(sourcePoints[index]);
        }
        this._activePoints = destination;
        this._apply(destination, source._frameInitialUp, source._appliedSettings);
        this.captureStartDistance = source.captureStartDistance;
        this.protectedDistance = source.protectedDistance;
        this.joinGuardDistance = source.joinGuardDistance;
        this.firstJoinDistance = source.firstJoinDistance;
        this.hasLanding = source.hasLanding;
        this.landingPosition.copy(source.landingPosition);
        this.landingNormal.copy(source.landingNormal);
        this.landingTangent.copy(source.landingTangent);
        this.landingUp.copy(source.landingUp);
        this.landingRight.copy(source.landingRight);
        this.landingOrientation.copy(source.landingOrientation);
        return this;
    }

    private _buildFivePartControls(sourceArcHandle: number, targetArcHandle: number) {
        const knots = this._routeKnots;
        const tangents = this._routeTangents;
        const chords = this._routeChords;
        const lengths = this._routeChordLengths;
        const handles = this._routeHandles;

        for (let index = 0; index < chords.length; index += 1) {
            chords[index].copy(knots[index + 1]).sub(knots[index]);
            lengths[index] = Math.max(0.001, chords[index].length());
            chords[index].multiplyScalar(1 / lengths[index]);
        }

        tangents[0].copy(this._startTangent);
        tangents[1].copy(this._departureTangent);
        bisectDirections(tangents[2], chords[1], chords[2], tangents[1]);
        bisectDirections(tangents[3], chords[2], chords[3], this._captureTangent);
        tangents[4].copy(this._captureTangent);
        tangents[5].copy(this.landingTangent);

        handles[0] = boundedHandle(sourceArcHandle, lengths[0] * 0.28);
        handles[1] = boundedHandle(sourceArcHandle, lengths[0] * 0.28, lengths[1] * HANDLE_FRACTION);
        handles[2] = boundedHandle(lengths[1] * HANDLE_FRACTION, lengths[2] * HANDLE_FRACTION);
        handles[3] = boundedHandle(lengths[2] * HANDLE_FRACTION, lengths[3] * HANDLE_FRACTION);
        handles[4] = boundedHandle(targetArcHandle, lengths[3] * HANDLE_FRACTION, lengths[4] * 0.28);
        handles[5] = boundedHandle(targetArcHandle, lengths[4] * 0.28);

        const points = this._routePoints;
        for (let segment = 0; segment < ROUTE_KNOT_COUNT - 1; segment += 1) {
            const base = segment * 3;
            points[base].copy(knots[segment]);
            points[base + 1].copy(knots[segment])
                .addScaledVector(tangents[segment], handles[segment]);
            points[base + 2].copy(knots[segment + 1])
                .addScaledVector(tangents[segment + 1], -handles[segment + 1]);
            points[base + 3].copy(knots[segment + 1]);
        }
    }

    private _buildLandingFrame(
        target: RoutePlanet,
        targetRadius: number,
        aimX: number,
        aimY: number,
        settings: InterplanetRouteSettings,
    ) {
        this._nearNormal.copy(this._routePoints[3]).sub(target.center);
        normalizeOr(this._nearNormal, this._sourceNormal);

        tangentOnPlane(this._landingFrameY, this._startUp, this._nearNormal, this._startTangent);
        this._landingFrameX.crossVectors(this._landingFrameY, this._nearNormal);
        if (this._landingFrameX.lengthSq() < EPSILON) {
            tangentOnPlane(this._landingFrameX, this._startRight, this._nearNormal, this._startTangent);
        } else {
            this._landingFrameX.normalize();
        }
        this._landingFrameY.crossVectors(this._nearNormal, this._landingFrameX).normalize();

        this.landingNormal.copy(this._nearNormal)
            .addScaledVector(
                this._landingFrameX,
                aimX * Math.max(0, finite(settings.aimLateral, 0)) / targetRadius,
            )
            .addScaledVector(
                this._landingFrameY,
                aimY * Math.max(0, finite(settings.aimVertical, 0)) / targetRadius,
            )
            .normalize();
        tangentOnPlane(this.landingTangent, this._departureTangent, this.landingNormal, this._landingFrameY);
        if (this.landingTangent.dot(this._departureTangent) < 0) this.landingTangent.negate();
        this.landingUp.copy(this.landingNormal);
        this.landingRight.crossVectors(this.landingUp, this.landingTangent).normalize();
        this.landingUp.crossVectors(this.landingTangent, this.landingRight).normalize();
        this.landingPosition.copy(target.center).addScaledVector(this.landingNormal, targetRadius);
        this._matrix.makeBasis(this.landingRight, this.landingUp, this.landingTangent);
        this.landingOrientation.setFromRotationMatrix(this._matrix).normalize();
    }

    private _apply(
        controlPoints: readonly THREE.Vector3[],
        initialUp: THREE.Vector3,
        settings: InterplanetRouteSettings,
    ) {
        Object.assign(this._appliedSettings, settings);
        this._appliedSettings.departureBlendDistance = settings.departureBlendDistance;
        this._appliedSettings.cruiseLift = settings.cruiseLift;
        this._appliedSettings.arrivalBlendDistance = settings.arrivalBlendDistance;
        this._frameInitialUp.copy(initialUp);
        this._centerline.applySettings({
            controlPoints,
            arcLengthSamples: Math.max(24, Math.floor(finite(settings.arcLengthSamples, 24))),
        });
        this._sampler.applySettings({
            radiusU: Math.max(0.001, finite(settings.radiusU, 1)),
            radiusV: Math.max(0.001, finite(settings.radiusV, 1)),
            safetyRadius: Math.max(0, finite(settings.safetyRadius, 0)),
            captureRadius: Math.max(0, finite(settings.captureRadius, 0)),
            frameSegments: Math.max(8, Math.floor(finite(settings.frameSegments, 8))),
            initialUp,
        });
        this._geometryRevision += 1;
    }

    private _refreshJoinMetadata(joinGuardDistance = this.joinGuardDistance) {
        const segmentCount = Math.max(1, (this._activePoints.length - 1) / 3);
        this.joinGuardDistance = Math.max(0, finite(joinGuardDistance, 0));
        this.firstJoinDistance = this._centerline.distanceAtParameter(1 / segmentCount);
    }

    private _copySemanticMetadata(source: InterplanetRoutePlan) {
        this.protectedDistance = source.protectedDistance;
        this.joinGuardDistance = source.joinGuardDistance;
        this.hasLanding = source.hasLanding;
        this.landingPosition.copy(source.landingPosition);
        this.landingNormal.copy(source.landingNormal);
        this.landingTangent.copy(source.landingTangent);
        this.landingUp.copy(source.landingUp);
        this.landingRight.copy(source.landingRight);
        this.landingOrientation.copy(source.landingOrientation);
    }
}

function ensureForwardGuard(
    join: THREE.Vector3,
    start: THREE.Vector3,
    forward: THREE.Vector3,
    guardDistance: number,
    scratch: THREE.Vector3,
) {
    if (guardDistance <= 0) return join;
    const projectedDistance = scratch.copy(join).sub(start).dot(forward);
    if (projectedDistance < guardDistance) {
        join.addScaledVector(forward, guardDistance - projectedDistance + JOIN_GUARD_EPSILON);
    }
    return join;
}

function finite(value: number, fallback: number) {
    return Number.isFinite(value) ? value : fallback;
}

function circularArcHandle(radius: number, angle: number) {
    return Math.max(0.001, 4 / 3 * Math.tan(angle * 0.25) * radius);
}

function boundedHandle(...limits: number[]) {
    let result = Number.POSITIVE_INFINITY;
    for (const limit of limits) result = Math.min(result, Math.max(0.001, limit));
    return Number.isFinite(result) ? result : 0.001;
}

function bisectDirections(
    target: THREE.Vector3,
    before: THREE.Vector3,
    after: THREE.Vector3,
    fallback: THREE.Vector3,
) {
    target.copy(before).add(after);
    if (target.lengthSq() < EPSILON) target.copy(fallback);
    normalizeOr(target, before);
    if (target.dot(before) < 0) target.negate();
    return target;
}

function normalizeOr(target: THREE.Vector3, fallback: THREE.Vector3) {
    if (target.lengthSq() < EPSILON) target.copy(fallback);
    if (target.lengthSq() < EPSILON) target.set(0, 1, 0);
    return target.normalize();
}

function tangentOnPlane(
    target: THREE.Vector3,
    direction: THREE.Vector3,
    normal: THREE.Vector3,
    fallback: THREE.Vector3,
) {
    target.copy(direction).addScaledVector(normal, -direction.dot(normal));
    if (target.lengthSq() < EPSILON) {
        target.copy(fallback).addScaledVector(normal, -fallback.dot(normal));
    }
    if (target.lengthSq() < EPSILON) {
        target.set(Math.abs(normal.y) < 0.9 ? 0 : 1, Math.abs(normal.y) < 0.9 ? 1 : 0, 0)
            .addScaledVector(normal, -target.dot(normal));
    }
    return target.normalize();
}

function orthogonalUp(
    target: THREE.Vector3,
    preferredUp: THREE.Vector3,
    tangent: THREE.Vector3,
    fallback: THREE.Vector3,
) {
    target.copy(preferredUp).addScaledVector(tangent, -preferredUp.dot(tangent));
    if (target.lengthSq() < EPSILON) {
        target.copy(fallback).addScaledVector(tangent, -fallback.dot(tangent));
    }
    if (target.lengthSq() < EPSILON) {
        target.set(Math.abs(tangent.y) < 0.9 ? 0 : 1, Math.abs(tangent.y) < 0.9 ? 1 : 0, 0)
            .addScaledVector(tangent, -target.dot(tangent));
    }
    return target.normalize();
}
