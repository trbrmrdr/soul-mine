import * as THREE from "three";
import { InterplanetRoutePlan } from "../InterplanetRoutePlan";

const DEFAULT_MAX_CONTROL_POINTS = 32;
const MIN_DELTA = 0.000001;

export type RouteMorphSettings = {
    /** Natural frequency critically-damped spring для control points. */
    response: number;
    /** Максимальная world-space скорость одной control point; 0 снимает limit. */
    maxPointSpeed: number;
    /** Ошибка меньше epsilon считается завершённым morph. */
    epsilon: number;
    /** Защищает также outgoing handle первой редактируемой Bezier-секции. */
    preserveBoundaryTangent: boolean;
};

export const DEFAULT_ROUTE_MORPH_SETTINGS: RouteMorphSettings = {
    response: 7.5,
    maxPointSpeed: 180,
    epsilon: 0.01,
    preserveBoundaryTangent: true,
};

/** Стабильный xyz-буфер: ссылка не меняется в течение lifecycle controller. */
export class RouteControlData {
    readonly values: Float32Array;
    pointCount = 0;
    revision = 0;

    constructor(maxControlPoints: number) {
        this.values = new Float32Array(Math.max(4, Math.floor(maxControlPoints)) * 3);
    }

    capture(route: InterplanetRoutePlan) {
        this._requireCapacity(route.controlPointCount);
        this.pointCount = route.controlPointCount;
        route.copyControlPointsTo(this.values);
        this.revision += 1;
        return this;
    }

    copyFrom(source: RouteControlData) {
        this._requireCapacity(source.pointCount);
        this.pointCount = source.pointCount;
        const valueCount = source.pointCount * 3;
        for (let index = 0; index < valueCount; index += 1) {
            this.values[index] = source.values[index];
        }
        this.revision += 1;
        return this;
    }

    copyFromBuffer(values: ArrayLike<number>, pointCount: number) {
        this._requireCapacity(pointCount);
        if (values.length < pointCount * 3) {
            throw new Error("RouteControlData.copyFromBuffer: xyz-буфер слишком мал");
        }
        this.pointCount = pointCount;
        for (let index = 0; index < pointCount * 3; index += 1) {
            this.values[index] = values[index];
        }
        this.revision += 1;
        return this;
    }

    private _requireCapacity(pointCount: number) {
        if (pointCount * 3 > this.values.length) {
            throw new Error("RouteControlData: число control points превышает capacity controller");
        }
    }
}

export type RouteMorphSnapshot = {
    readonly active: RouteControlData;
    readonly desired: RouteControlData;
    readonly working: RouteControlData;
    initialized: boolean;
    topologyCompatible: boolean;
    dirty: boolean;
    settled: boolean;
    routeDistance: number;
    protectedEndDistance: number;
    protectedParameter: number;
    firstEditableControlPoint: number;
    protectedDifference: number;
    maxEditableError: number;
    revision: number;
};

/**
 * Морфит только будущий хвост cubic Bezier route. Active/desired/working data
 * существуют независимо, а production route получает один batch update за
 * вызов update независимо от числа изменённых control points.
 */
export class RouteMorphController {
    readonly snapshot: RouteMorphSnapshot;

    private readonly _settings: RouteMorphSettings = { ...DEFAULT_ROUTE_MORPH_SETTINGS };
    private readonly _velocities: Float32Array;
    private readonly _springValues = new Float64Array(6);
    private readonly _activeTemplate = new InterplanetRoutePlan();
    private readonly _desiredTemplate = new InterplanetRoutePlan();

    constructor(
        settings: Partial<RouteMorphSettings> = {},
        maxControlPoints = DEFAULT_MAX_CONTROL_POINTS,
    ) {
        const capacity = Math.max(4, Math.floor(maxControlPoints));
        const active = new RouteControlData(capacity);
        const desired = new RouteControlData(capacity);
        const working = new RouteControlData(capacity);
        this._velocities = new Float32Array(capacity * 3);
        this.snapshot = {
            active,
            desired,
            working,
            initialized: false,
            topologyCompatible: true,
            dirty: false,
            settled: true,
            routeDistance: 0,
            protectedEndDistance: 0,
            protectedParameter: 0,
            firstEditableControlPoint: 0,
            protectedDifference: 0,
            maxEditableError: 0,
            revision: 0,
        };
        this.applySettings(settings);
    }

    applySettings(settings: Partial<RouteMorphSettings>) {
        if (Number.isFinite(settings.response)) this._settings.response = Math.max(0, settings.response as number);
        if (Number.isFinite(settings.maxPointSpeed)) {
            this._settings.maxPointSpeed = Math.max(0, settings.maxPointSpeed as number);
        }
        if (Number.isFinite(settings.epsilon)) this._settings.epsilon = Math.max(0.000001, settings.epsilon as number);
        if (typeof settings.preserveBoundaryTangent === "boolean") {
            this._settings.preserveBoundaryTangent = settings.preserveBoundaryTangent;
        }
        return this;
    }

    resetFrom(route: InterplanetRoutePlan) {
        const snapshot = this.snapshot;
        snapshot.active.capture(route);
        snapshot.desired.copyFrom(snapshot.active);
        snapshot.working.copyFrom(snapshot.active);
        this._activeTemplate.copyFrom(route);
        this._desiredTemplate.copyFrom(route);
        this._velocities.fill(0);
        snapshot.initialized = true;
        snapshot.topologyCompatible = true;
        snapshot.dirty = false;
        snapshot.settled = true;
        snapshot.routeDistance = 0;
        snapshot.protectedEndDistance = 0;
        snapshot.protectedParameter = 0;
        snapshot.firstEditableControlPoint = 0;
        snapshot.protectedDifference = 0;
        snapshot.maxEditableError = 0;
        snapshot.revision += 1;
        return this;
    }

    /** Возвращает false вместо topology teleport, если тип route изменился. */
    setDesiredFrom(route: InterplanetRoutePlan) {
        const snapshot = this.snapshot;
        if (!snapshot.initialized) {
            this.resetFrom(route);
            return true;
        }
        if (route.controlPointCount !== snapshot.working.pointCount) {
            snapshot.topologyCompatible = false;
            return false;
        }
        snapshot.desired.capture(route);
        this._desiredTemplate.copyFrom(route);
        snapshot.topologyCompatible = true;
        snapshot.dirty = true;
        snapshot.settled = false;
        return true;
    }

    setDesiredControlPoints(
        values: ArrayLike<number>,
        pointCount: number,
        semanticSource: InterplanetRoutePlan,
    ) {
        const snapshot = this.snapshot;
        if (!snapshot.initialized) this.resetFrom(semanticSource);
        if (pointCount !== snapshot.working.pointCount) {
            snapshot.topologyCompatible = false;
            return false;
        }
        snapshot.desired.copyFromBuffer(values, pointCount);
        this._desiredTemplate.copyFrom(semanticSource);
        this._desiredTemplate.applyControlPointBuffer(values, pointCount, semanticSource);
        snapshot.topologyCompatible = true;
        snapshot.dirty = true;
        snapshot.settled = false;
        return true;
    }

    /** Принимает текущее working-состояние как новый committed active route. */
    acceptWorking() {
        const snapshot = this.snapshot;
        if (!snapshot.initialized) return this;
        snapshot.active.copyFrom(snapshot.working);
        snapshot.desired.copyFrom(snapshot.working);
        this._activeTemplate.copyFrom(this._desiredTemplate);
        this._velocities.fill(0);
        snapshot.dirty = false;
        snapshot.settled = true;
        snapshot.maxEditableError = 0;
        snapshot.protectedDifference = 0;
        snapshot.revision += 1;
        return this;
    }

    /** Плавно возвращает desired к последнему committed active buffer. */
    revertDesiredToActive() {
        const snapshot = this.snapshot;
        if (!snapshot.initialized) return this;
        snapshot.desired.copyFrom(snapshot.active);
        this._desiredTemplate.copyFrom(this._activeTemplate);
        snapshot.dirty = true;
        snapshot.settled = false;
        return this;
    }

    /**
     * @returns true, если productionRoute получил новый batch геометрии.
     */
    update(
        delta: number,
        routeDistance: number,
        protectedDistance: number,
        productionRoute: InterplanetRoutePlan,
    ) {
        const snapshot = this.snapshot;
        if (!snapshot.initialized) this.resetFrom(productionRoute);
        if (!snapshot.topologyCompatible || productionRoute.controlPointCount !== snapshot.working.pointCount) {
            snapshot.topologyCompatible = false;
            snapshot.dirty = false;
            snapshot.settled = true;
            return false;
        }

        const safeRouteDistance = THREE.MathUtils.clamp(
            Number.isFinite(routeDistance) ? routeDistance : 0,
            0,
            productionRoute.length,
        );
        const protectedEnd = THREE.MathUtils.clamp(
            safeRouteDistance + Math.max(0, Number.isFinite(protectedDistance) ? protectedDistance : 0),
            0,
            productionRoute.length,
        );
        const parameter = productionRoute.parameterAtDistance(protectedEnd);
        const pointCount = snapshot.working.pointCount;
        const segmentCount = (pointCount - 1) / 3;
        const boundarySegment = Math.min(segmentCount - 1, Math.floor(parameter * segmentCount));
        const boundaryAnchor = protectedEnd >= productionRoute.length - 0.0001
            ? pointCount - 1
            : Math.min(pointCount - 1, (boundarySegment + 1) * 3);
        const firstEditable = protectedEnd >= productionRoute.length - 0.0001
            ? pointCount
            : Math.min(
                pointCount,
                boundaryAnchor + (this._settings.preserveBoundaryTangent ? 2 : 1),
            );

        snapshot.routeDistance = safeRouteDistance;
        snapshot.protectedEndDistance = protectedEnd;
        snapshot.protectedParameter = parameter;
        snapshot.firstEditableControlPoint = firstEditable;

        const epsilon = this._settings.epsilon;
        const dt = THREE.MathUtils.clamp(Number.isFinite(delta) ? delta : 0, 0, 0.1);
        const omega = Math.max(0.0001, this._settings.response);
        const omegaDt = omega * dt;
        const decay = 1 / (1 + omegaDt + 0.48 * omegaDt * omegaDt + 0.235 * omegaDt * omegaDt * omegaDt);
        const maxStep = this._settings.maxPointSpeed > 0
            ? this._settings.maxPointSpeed * dt
            : Number.POSITIVE_INFINITY;
        const working = snapshot.working.values;
        const desired = snapshot.desired.values;
        let changed = false;
        let maxEditableError = 0;
        let protectedDifference = 0;

        for (let pointIndex = 0; pointIndex < pointCount; pointIndex += 1) {
            const offset = pointIndex * 3;
            const errorX = desired[offset] - working[offset];
            const errorY = desired[offset + 1] - working[offset + 1];
            const errorZ = desired[offset + 2] - working[offset + 2];
            const errorLength = Math.sqrt(errorX * errorX + errorY * errorY + errorZ * errorZ);
            if (pointIndex < firstEditable) {
                protectedDifference = Math.max(protectedDifference, errorLength);
                this._velocities[offset] = 0;
                this._velocities[offset + 1] = 0;
                this._velocities[offset + 2] = 0;
                continue;
            }
            maxEditableError = Math.max(maxEditableError, errorLength);
            if (dt <= MIN_DELTA) continue;

            const oldX = working[offset];
            const oldY = working[offset + 1];
            const oldZ = working[offset + 2];
            springAxis(oldX, desired[offset], this._velocities[offset], omega, dt, decay, this._springValues, 0);
            springAxis(oldY, desired[offset + 1], this._velocities[offset + 1], omega, dt, decay, this._springValues, 2);
            springAxis(oldZ, desired[offset + 2], this._velocities[offset + 2], omega, dt, decay, this._springValues, 4);
            let moveX = this._springValues[0] - oldX;
            let moveY = this._springValues[2] - oldY;
            let moveZ = this._springValues[4] - oldZ;
            const moveLength = Math.sqrt(moveX * moveX + moveY * moveY + moveZ * moveZ);
            let rateScale = 1;
            if (moveLength > maxStep) {
                rateScale = maxStep / Math.max(MIN_DELTA, moveLength);
                moveX *= rateScale;
                moveY *= rateScale;
                moveZ *= rateScale;
            }

            if (errorLength <= epsilon && errorLength <= maxStep + MIN_DELTA) {
                working[offset] = desired[offset];
                working[offset + 1] = desired[offset + 1];
                working[offset + 2] = desired[offset + 2];
                this._velocities[offset] = 0;
                this._velocities[offset + 1] = 0;
                this._velocities[offset + 2] = 0;
            } else {
                working[offset] += moveX;
                working[offset + 1] += moveY;
                working[offset + 2] += moveZ;
                this._velocities[offset] = this._springValues[1] * rateScale;
                this._velocities[offset + 1] = this._springValues[3] * rateScale;
                this._velocities[offset + 2] = this._springValues[5] * rateScale;
            }
            if (
                Math.abs(working[offset] - oldX) > MIN_DELTA
                || Math.abs(working[offset + 1] - oldY) > MIN_DELTA
                || Math.abs(working[offset + 2] - oldZ) > MIN_DELTA
            ) {
                changed = true;
            }
        }

        snapshot.maxEditableError = maxEditableError;
        snapshot.protectedDifference = protectedDifference;
        const velocityEpsilonSq = epsilon * epsilon;
        let moving = false;
        for (let index = firstEditable * 3; index < pointCount * 3; index += 3) {
            const vx = this._velocities[index];
            const vy = this._velocities[index + 1];
            const vz = this._velocities[index + 2];
            if (vx * vx + vy * vy + vz * vz > velocityEpsilonSq) {
                moving = true;
                break;
            }
        }
        snapshot.settled = maxEditableError <= epsilon && !moving;
        snapshot.dirty = !snapshot.settled;

        if (!changed) return false;
        snapshot.working.revision += 1;
        productionRoute.applyControlPointBuffer(
            snapshot.working.values,
            pointCount,
            this._desiredTemplate,
        );
        snapshot.revision += 1;
        return true;
    }
}

function springAxis(
    current: number,
    target: number,
    velocity: number,
    omega: number,
    delta: number,
    decay: number,
    result: Float64Array,
    offset: number,
) {
    const change = current - target;
    const temporary = (velocity + omega * change) * delta;
    result[offset] = target + (change + temporary) * decay;
    result[offset + 1] = (velocity - omega * temporary) * decay;
}
