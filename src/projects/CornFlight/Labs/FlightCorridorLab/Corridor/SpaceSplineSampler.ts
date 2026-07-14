import * as THREE from "three";
import { CorridorCenterlineSampler } from "./CorridorTypes";

export type SpaceSplineSettings = {
    /** 4, 7, 10... точек: каждые следующие три образуют новый cubic Bezier segment. */
    controlPoints: readonly THREE.Vector3[];
    arcLengthSamples: number;
};

/** Cubic Bezier chain с arc-length lookup и обновлением существующих буферов. */
export class SpaceSplineSampler implements CorridorCenterlineSampler {
    readonly closed = false;
    length = 1;

    private _points = new Float32Array(0);
    private _pointCount = 0;
    private _segmentCount = 0;
    private _arcLengths = new Float32Array(0);
    private _arcParameters = new Float32Array(0);
    private _arcSampleCount = 0;
    private _revision = 0;
    private readonly _previous = new THREE.Vector3();
    private readonly _current = new THREE.Vector3();
    private readonly _derivative = new THREE.Vector3();

    constructor(settings: SpaceSplineSettings) {
        this.applySettings(settings);
    }

    get controlPointCount() { return this._pointCount; }
    get segmentCount() { return this._segmentCount; }
    get revision() { return this._revision; }

    applySettings(settings: SpaceSplineSettings) {
        const count = settings.controlPoints.length;
        this._setControlPointCount(count);
        for (let index = 0; index < count; index += 1) {
            settings.controlPoints[index].toArray(this._points, index * 3);
        }
        const samples = Math.max(16, Math.floor(settings.arcLengthSamples));
        if (samples !== this._arcSampleCount) {
            this._arcSampleCount = samples;
            this._arcLengths = new Float32Array(samples + 1);
            this._arcParameters = new Float32Array(samples + 1);
        }
        return this.rebuildArcLengths();
    }

    /**
     * Атомарно обновляет всю Bezier-chain. В отличие от последовательных
     * updateControlPoint arc-length lookup перестраивается только один раз.
     */
    applyControlPointBuffer(
        values: ArrayLike<number>,
        pointCount = this._pointCount,
        rebuild = true,
    ) {
        this._setControlPointCount(pointCount);
        const valueCount = pointCount * 3;
        if (values.length < valueCount) {
            throw new Error("SpaceSplineSampler.applyControlPointBuffer: буфер короче pointCount * 3");
        }
        for (let index = 0; index < valueCount; index += 1) {
            this._points[index] = values[index];
        }
        return rebuild ? this.rebuildArcLengths() : this;
    }

    copyControlPointsTo(target: Float32Array, targetOffset = 0) {
        const valueCount = this._pointCount * 3;
        if (target.length < targetOffset + valueCount) {
            throw new Error("SpaceSplineSampler.copyControlPointsTo: целевой буфер слишком мал");
        }
        for (let index = 0; index < valueCount; index += 1) {
            target[targetOffset + index] = this._points[index];
        }
        return target;
    }

    updateControlPoint(index: number, point: THREE.Vector3, rebuild = true) {
        if (index < 0 || index >= this._pointCount) return this;
        point.toArray(this._points, index * 3);
        return rebuild ? this.rebuildArcLengths() : this;
    }

    rebuildArcLengths() {
        this._arcLengths[0] = 0;
        this._arcParameters[0] = 0;
        this._evaluate(0, this._previous, this._derivative);
        let total = 0;
        for (let index = 1; index <= this._arcSampleCount; index += 1) {
            const parameter = index / this._arcSampleCount;
            this._evaluate(parameter, this._current, this._derivative);
            total += this._current.distanceTo(this._previous);
            this._arcLengths[index] = total;
            this._arcParameters[index] = parameter;
            this._previous.copy(this._current);
        }
        this.length = Math.max(0.0001, total);
        this._revision += 1;
        return this;
    }

    sampleCenterline(distance: number, position: THREE.Vector3, tangent: THREE.Vector3) {
        const clampedDistance = THREE.MathUtils.clamp(distance, 0, this.length);
        const parameter = this.parameterAtDistance(clampedDistance);
        this._evaluate(parameter, position, tangent);
        tangent.normalize();
    }

    /** Общий parameter Bezier-chain в точке пройденной длины. */
    parameterAtDistance(distance: number) {
        const sampledDistance = THREE.MathUtils.clamp(distance, 0, this.length);
        let low = 0;
        let high = this._arcSampleCount;
        while (low < high) {
            const middle = (low + high) >>> 1;
            if (this._arcLengths[middle] < sampledDistance) low = middle + 1;
            else high = middle;
        }
        const upper = Math.min(this._arcSampleCount, low);
        const lower = Math.max(0, upper - 1);
        const startLength = this._arcLengths[lower];
        const range = Math.max(0.000001, this._arcLengths[upper] - startLength);
        const mix = (sampledDistance - startLength) / range;
        return THREE.MathUtils.lerp(this._arcParameters[lower], this._arcParameters[upper], mix);
    }

    /** Пройденная длина в точке общего параметра Bezier chain. */
    distanceAtParameter(parameter: number) {
        const clampedParameter = THREE.MathUtils.clamp(parameter, 0, 1);
        const sample = clampedParameter * this._arcSampleCount;
        const lower = Math.min(this._arcSampleCount, Math.floor(sample));
        const upper = Math.min(this._arcSampleCount, lower + 1);
        return THREE.MathUtils.lerp(this._arcLengths[lower], this._arcLengths[upper], sample - lower);
    }

    private _setControlPointCount(count: number) {
        if (count < 4 || (count - 1) % 3 !== 0) {
            throw new Error("SpaceSplineSampler: controlPoints должны содержать 4 + 3n точек");
        }
        if (this._points.length !== count * 3) this._points = new Float32Array(count * 3);
        this._pointCount = count;
        this._segmentCount = (count - 1) / 3;
    }

    private _evaluate(parameter: number, position: THREE.Vector3, tangent: THREE.Vector3) {
        const scaled = THREE.MathUtils.clamp(parameter, 0, 1) * this._segmentCount;
        const segment = Math.min(this._segmentCount - 1, Math.floor(scaled));
        const t = segment === this._segmentCount - 1 && parameter >= 1 ? 1 : scaled - segment;
        const inverse = 1 - t;
        const base = segment * 9;
        const p0x = this._points[base];
        const p0y = this._points[base + 1];
        const p0z = this._points[base + 2];
        const p1x = this._points[base + 3];
        const p1y = this._points[base + 4];
        const p1z = this._points[base + 5];
        const p2x = this._points[base + 6];
        const p2y = this._points[base + 7];
        const p2z = this._points[base + 8];
        const p3x = this._points[base + 9];
        const p3y = this._points[base + 10];
        const p3z = this._points[base + 11];
        const b0 = inverse * inverse * inverse;
        const b1 = 3 * inverse * inverse * t;
        const b2 = 3 * inverse * t * t;
        const b3 = t * t * t;
        position.set(
            b0 * p0x + b1 * p1x + b2 * p2x + b3 * p3x,
            b0 * p0y + b1 * p1y + b2 * p2y + b3 * p3y,
            b0 * p0z + b1 * p1z + b2 * p2z + b3 * p3z,
        );
        tangent.set(
            3 * inverse * inverse * (p1x - p0x) + 6 * inverse * t * (p2x - p1x) + 3 * t * t * (p3x - p2x),
            3 * inverse * inverse * (p1y - p0y) + 6 * inverse * t * (p2y - p1y) + 3 * t * t * (p3y - p2y),
            3 * inverse * inverse * (p1z - p0z) + 6 * inverse * t * (p2z - p1z) + 3 * t * t * (p3z - p2z),
        );
    }
}
