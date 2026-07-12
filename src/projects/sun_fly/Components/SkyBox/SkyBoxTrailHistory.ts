import { MathUtils, Vector3 } from "three";

export const SKY_BOX_PATH_MAX_SEGMENTS = 8;

const HISTORY_CAPACITY = 256;
const HISTORY_MAX_AGE = 4.5;
const HISTORY_MIN_SAMPLE_STEP = 1 / 90;

export class SkyBoxTrailHistory {
    readonly pathPoints = Array.from(
        { length: SKY_BOX_PATH_MAX_SEGMENTS + 1 },
        () => new Vector3(),
    );

    private readonly _positions: Vector3[] = [];
    private readonly _times: number[] = [];
    private readonly _pointPool: Vector3[] = [];
    private readonly _sampled = new Vector3();
    private readonly _straight = new Vector3();

    get sampleCount() {
        return this._positions.length;
    }

    get estimatedMemoryKiB() {
        return HISTORY_CAPACITY * 32 / 1024;
    }

    reset(time: number, position: Vector3) {
        this._pointPool.push(...this._positions);
        this._positions.length = 0;
        this._times.length = 0;
        this._positions.push((this._pointPool.pop() ?? new Vector3()).copy(position));
        this._times.push(time);
        this.pathPoints.forEach((point) => point.set(0, 0, 0));
    }

    push(time: number, position: Vector3) {
        const lastIndex = this._times.length - 1;
        if (lastIndex < 0 || time < this._times[lastIndex]) {
            this.reset(time, position);
            return;
        }
        if (time - this._times[lastIndex] < HISTORY_MIN_SAMPLE_STEP) return;

        const point = this._positions.length >= HISTORY_CAPACITY
            ? this._positions.shift()!
            : this._pointPool.pop() ?? new Vector3();
        if (this._times.length >= HISTORY_CAPACITY) this._times.shift();
        point.copy(position);
        this._positions.push(point);
        this._times.push(time);

        const oldestAllowed = time - HISTORY_MAX_AGE;
        while (this._times.length > 2 && this._times[1] < oldestAllowed) {
            this._pointPool.push(this._positions.shift()!);
            this._times.shift();
        }
    }

    sample(
        time: number,
        duration: number,
        segments: number,
        trailLength: number,
        direction: Vector3,
        curveStrength: number,
    ) {
        const segmentCount = MathUtils.clamp(
            Math.floor(segments),
            1,
            SKY_BOX_PATH_MAX_SEGMENTS,
        );
        const safeTrailLength = Math.max(0, trailLength);
        const current = this._positions[this._positions.length - 1];
        this.pathPoints[0].set(0, 0, 0);

        let maxDistance = 0;
        for (let index = 1; index <= segmentCount; index++) {
            const t = index / segmentCount;
            this._samplePosition(time - Math.max(0.01, duration) * t, this._sampled);
            const point = this.pathPoints[index];
            if (current) {
                point.copy(current).sub(this._sampled);
            } else {
                point.copy(direction).multiplyScalar(safeTrailLength * t);
            }
            maxDistance = Math.max(maxDistance, point.length());
        }

        const historyAvailable = this._positions.length > 1 && maxDistance > 0.0001;
        const historyScale = historyAvailable ? safeTrailLength / maxDistance : 0;
        const historyBlend = historyAvailable ? MathUtils.clamp(curveStrength, 0, 1) : 0;
        for (let index = 1; index <= segmentCount; index++) {
            const t = index / segmentCount;
            const point = this.pathPoints[index];
            if (historyAvailable) point.multiplyScalar(historyScale);
            this._straight.copy(direction).multiplyScalar(safeTrailLength * t);
            point.lerpVectors(this._straight, point, historyBlend);
        }

        const finalPoint = this.pathPoints[segmentCount];
        for (let index = segmentCount + 1; index < this.pathPoints.length; index++) {
            this.pathPoints[index].copy(finalPoint);
        }
        return this.pathPoints;
    }

    private _samplePosition(time: number, out: Vector3) {
        const count = this._positions.length;
        if (count === 0) return out.set(0, 0, 0);
        if (time <= this._times[0]) return out.copy(this._positions[0]);
        if (time >= this._times[count - 1]) return out.copy(this._positions[count - 1]);

        for (let index = count - 2; index >= 0; index--) {
            const fromTime = this._times[index];
            if (time < fromTime) continue;
            const toTime = this._times[index + 1];
            const t = MathUtils.clamp((time - fromTime) / Math.max(0.0001, toTime - fromTime), 0, 1);
            return out.lerpVectors(this._positions[index], this._positions[index + 1], t);
        }
        return out.copy(this._positions[0]);
    }
}
