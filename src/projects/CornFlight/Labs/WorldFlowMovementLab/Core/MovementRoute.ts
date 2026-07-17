import * as THREE from "three";
import { QuinticHermiteVector3Evaluator } from "../../../../../base/world-flow";
import {
    MOVEMENT_DOMAIN,
    MovementBoundaryState,
    MovementDomain,
    MovementRouteSample,
} from "./WorldFlowMovementTypes";

const EPSILON = 0.000000001;
const MAX_ARC_LENGTH_SAMPLES = 256;
const MAX_ROUTE_SEGMENTS = 24;
const QUINTIC_POOL_SIZE = 20;
const CUBIC_POOL_SIZE = 6;
const ARC_POOL_SIZE = 4;

type MovementRouteSegmentKind = "QUINTIC" | "CUBIC" | "CIRCULAR_ARC";

interface MovementRouteSegment {
    readonly kind: MovementRouteSegmentKind;
    readonly length: number;
    readonly durationSeconds: number;
    domain: MovementDomain;
    phase: string;
    sampleDistance(distance: number, target: MovementRouteSample): MovementRouteSample;
    sampleElapsed(elapsedSeconds: number, target: MovementRouteSample): MovementRouteSample;
    elapsedAtDistance(distance: number): number;
    distanceAtElapsed(elapsedSeconds: number): number;
}

abstract class ArcLengthMovementSegment implements MovementRouteSegment {
    abstract readonly kind: MovementRouteSegmentKind;
    domain: MovementDomain = MOVEMENT_DOMAIN.OPEN_SPACE;
    phase = "route";
    protected _length = 0;
    protected _durationSeconds = 1;
    protected _arcLengthSampleCount = 2;
    protected readonly _arcLengths = new Float64Array(MAX_ARC_LENGTH_SAMPLES + 1);
    protected readonly _arcScratch = new MovementRouteSample();
    protected readonly _previousPosition = new THREE.Vector3();

    get length() { return this._length; }
    get durationSeconds() { return this._durationSeconds; }

    abstract sampleElapsed(elapsedSeconds: number, target: MovementRouteSample): MovementRouteSample;

    sampleDistance(distance: number, target: MovementRouteSample) {
        const clampedDistance = clamp(distance, 0, this._length);
        this.sampleElapsed(this.elapsedAtDistance(clampedDistance), target);
        target.distance = clampedDistance;
        target.normalizedDistance = this._length > EPSILON ? clampedDistance / this._length : 0;
        return target;
    }

    elapsedAtDistance(distance: number) {
        if (distance <= 0 || this._length <= EPSILON) return 0;
        if (distance >= this._length) return this._durationSeconds;
        let low = 0;
        let high = this._arcLengthSampleCount;
        while (low + 1 < high) {
            const middle = (low + high) >> 1;
            if (this._arcLengths[middle] < distance) low = middle;
            else high = middle;
        }
        const lowerDistance = this._arcLengths[low];
        const upperDistance = this._arcLengths[high];
        const fraction = upperDistance > lowerDistance
            ? (distance - lowerDistance) / (upperDistance - lowerDistance)
            : 0;
        return ((low + fraction) / this._arcLengthSampleCount) * this._durationSeconds;
    }

    distanceAtElapsed(elapsedSeconds: number) {
        if (elapsedSeconds <= 0) return 0;
        if (elapsedSeconds >= this._durationSeconds) return this._length;
        const scaled = elapsedSeconds / this._durationSeconds * this._arcLengthSampleCount;
        const lowerIndex = Math.floor(scaled);
        const upperIndex = Math.min(this._arcLengthSampleCount, lowerIndex + 1);
        const fraction = scaled - lowerIndex;
        return THREE.MathUtils.lerp(
            this._arcLengths[lowerIndex],
            this._arcLengths[upperIndex],
            fraction,
        );
    }

    protected _rebuildArcLengths(sampleCount: number) {
        this._arcLengthSampleCount = Math.max(8, Math.min(
            MAX_ARC_LENGTH_SAMPLES,
            Math.floor(Number.isFinite(sampleCount) ? sampleCount : 64),
        ));
        this._arcLengths[0] = 0;
        this.sampleElapsed(0, this._arcScratch);
        this._previousPosition.copy(this._arcScratch.position);
        let accumulated = 0;
        for (let index = 1; index <= this._arcLengthSampleCount; index += 1) {
            this.sampleElapsed(
                this._durationSeconds * index / this._arcLengthSampleCount,
                this._arcScratch,
            );
            accumulated += this._previousPosition.distanceTo(this._arcScratch.position);
            this._arcLengths[index] = accumulated;
            this._previousPosition.copy(this._arcScratch.position);
        }
        this._length = Math.max(EPSILON, accumulated);
    }
}

/** Quintic P/V/A segment. Adjacent segments sharing boundaries are C2. */
export class QuinticMovementSegment extends ArcLengthMovementSegment {
    readonly kind = "QUINTIC" as const;
    readonly start = new MovementBoundaryState();
    readonly end = new MovementBoundaryState();
    private readonly _evaluator = new QuinticHermiteVector3Evaluator();

    configure(
        start: Readonly<MovementBoundaryState>,
        end: Readonly<MovementBoundaryState>,
        durationSeconds: number,
        domain: MovementDomain,
        phase = "quintic",
        arcLengthSamples = 64,
    ) {
        this.start.copyFrom(start);
        this.end.copyFrom(end);
        this._durationSeconds = positive(durationSeconds, 1);
        this.domain = domain;
        this.phase = phase;
        this._evaluator.configure(this.start, this.end, this._durationSeconds);
        this._rebuildArcLengths(arcLengthSamples);
        return this;
    }

    copyFrom(source: QuinticMovementSegment) {
        return this.configure(
            source.start,
            source.end,
            source.durationSeconds,
            source.domain,
            source.phase,
            source._arcLengthSampleCount,
        );
    }

    sampleElapsed(elapsedSeconds: number, target: MovementRouteSample) {
        const elapsed = clamp(elapsedSeconds, 0, this._durationSeconds);
        this._evaluator.sampleElapsed(elapsed, target);
        const normalized = elapsed / this._durationSeconds;
        writeFrame(target, this.start.up, this.end.up, normalized);
        target.elapsedTime = elapsed;
        target.distance = this.distanceAtElapsed(elapsed);
        target.normalizedDistance = normalized;
        target.domain = this.domain;
        target.phase = this.phase;
        return target;
    }
}

/** Cubic Bezier whose first P/V/A exactly match the supplied start state. */
export class CubicMovementSegment extends ArcLengthMovementSegment {
    readonly kind = "CUBIC" as const;
    readonly start = new MovementBoundaryState();
    readonly requestedEnd = new MovementBoundaryState();
    private readonly _p0 = new THREE.Vector3();
    private readonly _p1 = new THREE.Vector3();
    private readonly _p2 = new THREE.Vector3();
    private readonly _p3 = new THREE.Vector3();
    private readonly _startUp = new THREE.Vector3(0, 1, 0);
    private readonly _endUp = new THREE.Vector3(0, 1, 0);

    configureStartConstrained(
        start: Readonly<MovementBoundaryState>,
        end: Readonly<MovementBoundaryState>,
        durationSeconds: number,
        domain: MovementDomain,
        phase = "cubic",
        arcLengthSamples = 64,
    ) {
        this.start.copyFrom(start);
        this.requestedEnd.copyFrom(end);
        this._durationSeconds = positive(durationSeconds, 1);
        this.domain = domain;
        this.phase = phase;
        this._startUp.copy(start.up);
        this._endUp.copy(end.up);
        const duration = this._durationSeconds;
        this._p0.copy(start.position);
        this._p1.copy(start.position).addScaledVector(start.velocity, duration / 3);
        this._p2.copy(start.acceleration)
            .multiplyScalar(duration * duration / 6)
            .addScaledVector(this._p1, 2)
            .sub(this._p0);
        this._p3.copy(end.position);
        this._rebuildArcLengths(arcLengthSamples);
        return this;
    }

    copyFrom(source: CubicMovementSegment) {
        this.start.copyFrom(source.start);
        this.requestedEnd.copyFrom(source.requestedEnd);
        this._durationSeconds = source.durationSeconds;
        this.domain = source.domain;
        this.phase = source.phase;
        this._p0.copy(source._p0);
        this._p1.copy(source._p1);
        this._p2.copy(source._p2);
        this._p3.copy(source._p3);
        this._startUp.copy(source._startUp);
        this._endUp.copy(source._endUp);
        this._rebuildArcLengths(source._arcLengthSampleCount);
        return this;
    }

    sampleElapsed(elapsedSeconds: number, target: MovementRouteSample) {
        const elapsed = clamp(elapsedSeconds, 0, this._durationSeconds);
        const t = elapsed / this._durationSeconds;
        const inverse = 1 - t;
        const inverse2 = inverse * inverse;
        const t2 = t * t;
        target.position.set(0, 0, 0)
            .addScaledVector(this._p0, inverse2 * inverse)
            .addScaledVector(this._p1, 3 * inverse2 * t)
            .addScaledVector(this._p2, 3 * inverse * t2)
            .addScaledVector(this._p3, t2 * t);
        target.velocity.set(0, 0, 0)
            .addScaledVector(this._p1, 3 * inverse2)
            .addScaledVector(this._p0, -3 * inverse2)
            .addScaledVector(this._p2, 6 * inverse * t)
            .addScaledVector(this._p1, -6 * inverse * t)
            .addScaledVector(this._p3, 3 * t2)
            .addScaledVector(this._p2, -3 * t2)
            .divideScalar(this._durationSeconds);
        target.acceleration.set(0, 0, 0)
            .addScaledVector(this._p2, 6 * inverse)
            .addScaledVector(this._p1, -12 * inverse)
            .addScaledVector(this._p0, 6 * inverse)
            .addScaledVector(this._p3, 6 * t)
            .addScaledVector(this._p2, -12 * t)
            .addScaledVector(this._p1, 6 * t)
            .divideScalar(this._durationSeconds * this._durationSeconds);
        writeFrame(target, this._startUp, this._endUp, t);
        target.elapsedTime = elapsed;
        target.distance = this.distanceAtElapsed(elapsed);
        target.normalizedDistance = t;
        target.domain = this.domain;
        target.phase = this.phase;
        return target;
    }
}

/** Analytic constant-speed circular arc used by an asteroid slingshot. */
export class CircularArcMovementSegment implements MovementRouteSegment {
    readonly kind = "CIRCULAR_ARC" as const;
    readonly center = new THREE.Vector3();
    readonly axis = new THREE.Vector3(0, 1, 0);
    readonly startRadial = new THREE.Vector3(1, 0, 0);
    readonly startTangent = new THREE.Vector3(0, 0, 1);
    domain: MovementDomain = MOVEMENT_DOMAIN.OPEN_SPACE;
    phase = "slingshot-arc";
    private _radius = 1;
    private _angleRadians = Math.PI;
    private _durationSeconds = 1;
    private _length = Math.PI;
    private _angularVelocity = Math.PI;
    private readonly _radialScratch = new THREE.Vector3();

    get radius() { return this._radius; }
    get angleRadians() { return this._angleRadians; }
    get length() { return this._length; }
    get durationSeconds() { return this._durationSeconds; }

    configure(
        center: THREE.Vector3,
        axis: THREE.Vector3,
        startRadial: THREE.Vector3,
        radius: number,
        angleRadians: number,
        durationSeconds: number,
        domain: MovementDomain,
        phase = "slingshot-arc",
    ) {
        this.center.copy(center);
        this.axis.copy(axis);
        if (this.axis.lengthSq() <= EPSILON) this.axis.set(0, 1, 0);
        else this.axis.normalize();
        this.startRadial.copy(startRadial)
            .addScaledVector(this.axis, -startRadial.dot(this.axis));
        if (this.startRadial.lengthSq() <= EPSILON) {
            this.startRadial.set(Math.abs(this.axis.x) < 0.8 ? 1 : 0, 0, Math.abs(this.axis.x) < 0.8 ? 0 : 1)
                .addScaledVector(this.axis, -this.startRadial.dot(this.axis));
        }
        this.startRadial.normalize();
        this.startTangent.crossVectors(this.axis, this.startRadial).normalize();
        this._radius = positive(radius, 1);
        this._angleRadians = finite(angleRadians, Math.PI);
        if (Math.abs(this._angleRadians) <= EPSILON) this._angleRadians = EPSILON;
        this._durationSeconds = positive(durationSeconds, 1);
        this._length = Math.abs(this._angleRadians) * this._radius;
        this._angularVelocity = this._angleRadians / this._durationSeconds;
        this.domain = domain;
        this.phase = phase;
        return this;
    }

    copyFrom(source: CircularArcMovementSegment) {
        return this.configure(
            source.center,
            source.axis,
            source.startRadial,
            source.radius,
            source.angleRadians,
            source.durationSeconds,
            source.domain,
            source.phase,
        );
    }

    sampleDistance(distance: number, target: MovementRouteSample) {
        const clampedDistance = clamp(distance, 0, this._length);
        const normalized = this._length > EPSILON ? clampedDistance / this._length : 0;
        this._sampleNormalized(normalized, target);
        target.distance = clampedDistance;
        return target;
    }

    sampleElapsed(elapsedSeconds: number, target: MovementRouteSample) {
        const elapsed = clamp(elapsedSeconds, 0, this._durationSeconds);
        this._sampleNormalized(elapsed / this._durationSeconds, target);
        target.elapsedTime = elapsed;
        target.distance = this.distanceAtElapsed(elapsed);
        return target;
    }

    elapsedAtDistance(distance: number) {
        return this._length > EPSILON
            ? clamp(distance, 0, this._length) / this._length * this._durationSeconds
            : 0;
    }

    distanceAtElapsed(elapsedSeconds: number) {
        return clamp(elapsedSeconds, 0, this._durationSeconds) / this._durationSeconds * this._length;
    }

    private _sampleNormalized(normalized: number, target: MovementRouteSample) {
        const t = clamp(normalized, 0, 1);
        const angle = this._angleRadians * t;
        const cosine = Math.cos(angle);
        const sine = Math.sin(angle);
        this._radialScratch.copy(this.startRadial).multiplyScalar(cosine)
            .addScaledVector(this.startTangent, sine);
        target.position.copy(this.center).addScaledVector(this._radialScratch, this._radius);
        target.velocity.copy(this.startRadial).multiplyScalar(-sine)
            .addScaledVector(this.startTangent, cosine)
            .multiplyScalar(this._radius * this._angularVelocity);
        target.acceleration.copy(this._radialScratch)
            .multiplyScalar(-this._radius * this._angularVelocity * this._angularVelocity);
        target.up.copy(this.axis);
        writeFrame(target, this.axis, this.axis, t);
        target.normalizedDistance = t;
        target.elapsedTime = t * this._durationSeconds;
        target.domain = this.domain;
        target.phase = this.phase;
        return target;
    }
}

type RouteSegmentView = {
    segment: MovementRouteSegment | null;
    fromDistance: number;
    toDistance: number;
    routeStartDistance: number;
    routeStartTime: number;
};

/** Mutable, reusable route container. Rebuilds allocate no per-segment objects. */
export class MovementRoute {
    private readonly _quinticPool: QuinticMovementSegment[] = [];
    private readonly _cubicPool: CubicMovementSegment[] = [];
    private readonly _arcPool: CircularArcMovementSegment[] = [];
    private readonly _views: RouteSegmentView[] = [];
    private readonly _defaultSample = new MovementRouteSample();
    private _quinticCount = 0;
    private _cubicCount = 0;
    private _arcCount = 0;
    private _segmentCount = 0;
    private _length = 0;
    private _durationSeconds = 0;
    private _building = false;
    domain: MovementDomain = MOVEMENT_DOMAIN.OPEN_SPACE;
    targetRegionId = "";
    revision = 0;

    constructor() {
        for (let index = 0; index < QUINTIC_POOL_SIZE; index += 1) {
            this._quinticPool.push(new QuinticMovementSegment());
        }
        for (let index = 0; index < CUBIC_POOL_SIZE; index += 1) {
            this._cubicPool.push(new CubicMovementSegment());
        }
        for (let index = 0; index < ARC_POOL_SIZE; index += 1) {
            this._arcPool.push(new CircularArcMovementSegment());
        }
        for (let index = 0; index < MAX_ROUTE_SEGMENTS; index += 1) {
            this._views.push({
                segment: null,
                fromDistance: 0,
                toDistance: 0,
                routeStartDistance: 0,
                routeStartTime: 0,
            });
        }
    }

    get length() { return this._length; }
    get durationSeconds() { return this._durationSeconds; }
    get segmentCount() { return this._segmentCount; }
    get empty() { return this._segmentCount === 0; }

    getSegmentStartDistance(index: number) {
        if (index < 0 || index >= this._segmentCount) return 0;
        return this._views[index].routeStartDistance;
    }

    getSegmentEndDistance(index: number) {
        if (index < 0 || index >= this._segmentCount) return 0;
        const view = this._views[index];
        return view.routeStartDistance + view.toDistance - view.fromDistance;
    }

    getSegmentPhase(index: number) {
        if (index < 0 || index >= this._segmentCount) return "";
        return this._views[index].segment?.phase ?? "";
    }

    beginBuild(domain: MovementDomain, targetRegionId = "") {
        this.domain = domain;
        this.targetRegionId = targetRegionId;
        this._quinticCount = 0;
        this._cubicCount = 0;
        this._arcCount = 0;
        this._segmentCount = 0;
        this._length = 0;
        this._durationSeconds = 0;
        this._building = true;
        return this;
    }

    appendQuintic(
        start: Readonly<MovementBoundaryState>,
        end: Readonly<MovementBoundaryState>,
        durationSeconds: number,
        phase = "quintic",
        arcLengthSamples = 64,
        domain = this.domain,
    ) {
        this._requireBuildCapacity();
        if (this._quinticCount >= this._quinticPool.length) {
            throw new Error("MovementRoute: quintic segment pool exhausted");
        }
        const segment = this._quinticPool[this._quinticCount++].configure(
            start,
            end,
            durationSeconds,
            domain,
            phase,
            arcLengthSamples,
        );
        return this._appendView(segment, 0, segment.length);
    }

    appendCubicStartConstrained(
        start: Readonly<MovementBoundaryState>,
        end: Readonly<MovementBoundaryState>,
        durationSeconds: number,
        phase = "cubic",
        arcLengthSamples = 64,
        domain = this.domain,
    ) {
        this._requireBuildCapacity();
        if (this._cubicCount >= this._cubicPool.length) {
            throw new Error("MovementRoute: cubic segment pool exhausted");
        }
        const segment = this._cubicPool[this._cubicCount++].configureStartConstrained(
            start,
            end,
            durationSeconds,
            domain,
            phase,
            arcLengthSamples,
        );
        return this._appendView(segment, 0, segment.length);
    }

    appendCircularArc(
        center: THREE.Vector3,
        axis: THREE.Vector3,
        startRadial: THREE.Vector3,
        radius: number,
        angleRadians: number,
        durationSeconds: number,
        phase = "slingshot-arc",
        domain = this.domain,
    ) {
        this._requireBuildCapacity();
        if (this._arcCount >= this._arcPool.length) {
            throw new Error("MovementRoute: circular arc pool exhausted");
        }
        const segment = this._arcPool[this._arcCount++].configure(
            center,
            axis,
            startRadial,
            radius,
            angleRadians,
            durationSeconds,
            domain,
            phase,
        );
        return this._appendView(segment, 0, segment.length);
    }

    appendPrefixFrom(source: MovementRoute, endDistance: number) {
        if (!this._building) throw new Error("MovementRoute: beginBuild() must be called first");
        const prefixEnd = clamp(endDistance, 0, source.length);
        for (let index = 0; index < source._segmentCount; index += 1) {
            const sourceView = source._views[index];
            if (sourceView.routeStartDistance >= prefixEnd - EPSILON) break;
            const visibleLength = sourceView.toDistance - sourceView.fromDistance;
            const routeEnd = sourceView.routeStartDistance + visibleLength;
            const copyLength = Math.min(prefixEnd, routeEnd) - sourceView.routeStartDistance;
            if (copyLength <= EPSILON || !sourceView.segment) continue;
            const copiedSegment = this._copySegment(sourceView.segment);
            this._appendView(
                copiedSegment,
                sourceView.fromDistance,
                sourceView.fromDistance + copyLength,
            );
        }
        return this;
    }

    finishBuild() {
        if (!this._building) return this;
        this._building = false;
        this.revision += 1;
        return this;
    }

    clear(domain = this.domain) {
        return this.beginBuild(domain).finishBuild();
    }

    copyFrom(source: MovementRoute) {
        this.beginBuild(source.domain, source.targetRegionId);
        this.appendPrefixFrom(source, source.length);
        return this.finishBuild();
    }

    sampleDistance(distance: number, target: MovementRouteSample = this._defaultSample) {
        if (this._segmentCount === 0) {
            resetSample(target, this.domain);
            return target;
        }
        const routeDistance = clamp(distance, 0, this._length);
        let viewIndex = this._segmentCount - 1;
        for (let index = 0; index < this._segmentCount; index += 1) {
            const view = this._views[index];
            const viewLength = view.toDistance - view.fromDistance;
            if (routeDistance <= view.routeStartDistance + viewLength + EPSILON) {
                viewIndex = index;
                break;
            }
        }
        const view = this._views[viewIndex];
        const segment = view.segment as MovementRouteSegment;
        const localRouteDistance = routeDistance - view.routeStartDistance;
        const segmentDistance = view.fromDistance + clamp(
            localRouteDistance,
            0,
            view.toDistance - view.fromDistance,
        );
        segment.sampleDistance(segmentDistance, target);
        target.distance = routeDistance;
        target.normalizedDistance = this._length > EPSILON ? routeDistance / this._length : 0;
        target.elapsedTime = view.routeStartTime
            + segment.elapsedAtDistance(segmentDistance)
            - segment.elapsedAtDistance(view.fromDistance);
        target.segmentIndex = viewIndex;
        return target;
    }

    sampleNormalized(normalizedDistance: number, target: MovementRouteSample = this._defaultSample) {
        return this.sampleDistance(clamp(normalizedDistance, 0, 1) * this._length, target);
    }

    /** Samples physical route time, including partial protected-prefix views. */
    sampleElapsed(elapsedSeconds: number, target: MovementRouteSample = this._defaultSample) {
        if (this._segmentCount === 0) {
            resetSample(target, this.domain);
            return target;
        }
        const routeElapsed = clamp(elapsedSeconds, 0, this._durationSeconds);
        let viewIndex = this._segmentCount - 1;
        for (let index = 0; index < this._segmentCount; index += 1) {
            const view = this._views[index];
            const segment = view.segment as MovementRouteSegment;
            const viewDuration = segment.elapsedAtDistance(view.toDistance)
                - segment.elapsedAtDistance(view.fromDistance);
            if (routeElapsed <= view.routeStartTime + viewDuration + EPSILON) {
                viewIndex = index;
                break;
            }
        }
        const view = this._views[viewIndex];
        const segment = view.segment as MovementRouteSegment;
        const segmentStartElapsed = segment.elapsedAtDistance(view.fromDistance);
        const segmentEndElapsed = segment.elapsedAtDistance(view.toDistance);
        const segmentElapsed = clamp(
            segmentStartElapsed + routeElapsed - view.routeStartTime,
            segmentStartElapsed,
            segmentEndElapsed,
        );
        segment.sampleElapsed(segmentElapsed, target);
        const segmentDistance = segment.distanceAtElapsed(segmentElapsed);
        target.distance = view.routeStartDistance + segmentDistance - view.fromDistance;
        target.normalizedDistance = this._length > EPSILON ? target.distance / this._length : 0;
        target.elapsedTime = routeElapsed;
        target.segmentIndex = viewIndex;
        return target;
    }

    copyPointsTo(target: Float32Array, pointCount = Math.floor(target.length / 3)) {
        const count = Math.max(0, Math.min(Math.floor(target.length / 3), Math.floor(pointCount)));
        if (count === 0) return 0;
        if (count === 1 || this._length <= EPSILON) {
            const sample = this.sampleDistance(0, this._defaultSample);
            target[0] = sample.position.x;
            target[1] = sample.position.y;
            target[2] = sample.position.z;
            return 1;
        }
        for (let index = 0; index < count; index += 1) {
            const sample = this.sampleDistance(this._length * index / (count - 1), this._defaultSample);
            const offset = index * 3;
            target[offset] = sample.position.x;
            target[offset + 1] = sample.position.y;
            target[offset + 2] = sample.position.z;
        }
        return count;
    }

    copySegmentBoundariesTo(target: Float32Array) {
        const count = Math.min(this._segmentCount + 1, Math.floor(target.length / 3));
        if (count <= 0) return 0;
        for (let index = 0; index < count; index += 1) {
            const distance = index < this._segmentCount
                ? this._views[index].routeStartDistance
                : this._length;
            const sample = this.sampleDistance(distance, this._defaultSample);
            const offset = index * 3;
            target[offset] = sample.position.x;
            target[offset + 1] = sample.position.y;
            target[offset + 2] = sample.position.z;
        }
        return count;
    }

    private _appendView(segment: MovementRouteSegment, fromDistance: number, toDistance: number) {
        if (this._segmentCount >= MAX_ROUTE_SEGMENTS) {
            throw new Error("MovementRoute: segment capacity exhausted");
        }
        const from = clamp(fromDistance, 0, segment.length);
        const to = clamp(toDistance, from, segment.length);
        const view = this._views[this._segmentCount++];
        view.segment = segment;
        view.fromDistance = from;
        view.toDistance = to;
        view.routeStartDistance = this._length;
        view.routeStartTime = this._durationSeconds;
        this._length += to - from;
        this._durationSeconds += segment.elapsedAtDistance(to) - segment.elapsedAtDistance(from);
        return this;
    }

    private _copySegment(source: MovementRouteSegment) {
        if (source.kind === "QUINTIC") {
            if (this._quinticCount >= this._quinticPool.length) {
                throw new Error("MovementRoute: quintic segment pool exhausted");
            }
            return this._quinticPool[this._quinticCount++].copyFrom(source as QuinticMovementSegment);
        }
        if (source.kind === "CUBIC") {
            if (this._cubicCount >= this._cubicPool.length) {
                throw new Error("MovementRoute: cubic segment pool exhausted");
            }
            return this._cubicPool[this._cubicCount++].copyFrom(source as CubicMovementSegment);
        }
        if (this._arcCount >= this._arcPool.length) {
            throw new Error("MovementRoute: circular arc pool exhausted");
        }
        return this._arcPool[this._arcCount++].copyFrom(source as CircularArcMovementSegment);
    }

    private _requireBuildCapacity() {
        if (!this._building) throw new Error("MovementRoute: beginBuild() must be called first");
        if (this._segmentCount >= MAX_ROUTE_SEGMENTS) {
            throw new Error("MovementRoute: segment capacity exhausted");
        }
    }
}

function writeFrame(
    target: MovementRouteSample,
    startUp: THREE.Vector3,
    endUp: THREE.Vector3,
    normalized: number,
) {
    target.tangent.copy(target.velocity);
    if (target.tangent.lengthSq() <= EPSILON) {
        target.tangent.copy(target.acceleration);
        if (target.tangent.lengthSq() <= EPSILON) target.tangent.set(0, 0, 1);
    }
    target.tangent.normalize();
    target.up.copy(startUp).lerp(endUp, clamp(normalized, 0, 1));
    target.up.addScaledVector(target.tangent, -target.up.dot(target.tangent));
    if (target.up.lengthSq() <= EPSILON) {
        if (Math.abs(target.tangent.y) < 0.92) target.up.set(0, 1, 0);
        else target.up.set(1, 0, 0);
        target.up.addScaledVector(target.tangent, -target.up.dot(target.tangent));
    }
    target.up.normalize();
    target.right.crossVectors(target.up, target.tangent).normalize();
    target.up.crossVectors(target.tangent, target.right).normalize();
}

function resetSample(target: MovementRouteSample, domain: MovementDomain) {
    target.position.set(0, 0, 0);
    target.velocity.set(0, 0, 0);
    target.acceleration.set(0, 0, 0);
    target.tangent.set(0, 0, 1);
    target.up.set(0, 1, 0);
    target.right.set(1, 0, 0);
    target.distance = 0;
    target.normalizedDistance = 0;
    target.elapsedTime = 0;
    target.segmentIndex = 0;
    target.domain = domain;
    target.phase = "empty";
}

function clamp(value: number, minimum: number, maximum: number) {
    if (!Number.isFinite(value)) return minimum;
    return Math.max(minimum, Math.min(maximum, value));
}

function finite(value: number, fallback: number) {
    return Number.isFinite(value) ? value : fallback;
}

function positive(value: number, fallback: number) {
    const normalized = finite(value, fallback);
    return normalized > EPSILON ? normalized : fallback;
}
