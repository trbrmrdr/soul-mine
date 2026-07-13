import * as THREE from "three";
import { CorridorSample, type CorridorSampler } from "../Corridor";

const SECTOR_COUNT = 8;
const EPSILON = 0.0001;

export type CorridorSectorTunnelRenderOptions = {
    maxSamples?: number;
    sampleSpacing?: number;
    railOpacity?: number;
    ringOpacity?: number;
};

/**
 * Лёгкая игровая сетка тоннеля. Восемь постоянных rails читаются как сектора,
 * а поперечные кольца показывают изгиб и масштаб локального corridor frame.
 * Все GPU/CPU buffers создаются один раз и только перезаписываются в update().
 */
export class CorridorSectorTunnelRender extends THREE.Group {
    readonly sectorCount = SECTOR_COUNT;

    private readonly _maxSamples: number;
    private readonly _sampleSpacing: number;
    private readonly _ringPoints: Float32Array;
    private readonly _railPositions: Float32Array;
    private readonly _ringPositions: Float32Array;
    private readonly _railGeometry: THREE.BufferGeometry;
    private readonly _ringGeometry: THREE.BufferGeometry;
    private readonly _railMaterial: THREE.LineBasicMaterial;
    private readonly _ringMaterial: THREE.LineBasicMaterial;
    private readonly _rails: THREE.LineSegments;
    private readonly _rings: THREE.LineSegments;
    private readonly _sample = new CorridorSample();

    constructor(options: CorridorSectorTunnelRenderOptions = {}) {
        super();
        this.name = "corn-flight-corridor-sector-tunnel";
        this._maxSamples = Math.max(2, Math.floor(options.maxSamples ?? 72));
        this._sampleSpacing = Math.max(1, options.sampleSpacing ?? 42);

        const maxRingPointCount = this._maxSamples * SECTOR_COUNT;
        const maxRailVertexCount = (this._maxSamples - 1) * SECTOR_COUNT * 2;
        const maxRingVertexCount = this._maxSamples * SECTOR_COUNT * 2;
        this._ringPoints = new Float32Array(maxRingPointCount * 3);
        this._railPositions = new Float32Array(maxRailVertexCount * 3);
        this._ringPositions = new Float32Array(maxRingVertexCount * 3);

        this._railGeometry = createDynamicLineGeometry(this._railPositions);
        this._ringGeometry = createDynamicLineGeometry(this._ringPositions);
        this._railMaterial = new THREE.LineBasicMaterial({
            color: "#42f5e9",
            transparent: true,
            opacity: THREE.MathUtils.clamp(options.railOpacity ?? 0.68, 0, 1),
            depthTest: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            toneMapped: false,
        });
        this._ringMaterial = new THREE.LineBasicMaterial({
            color: "#36bfff",
            transparent: true,
            opacity: THREE.MathUtils.clamp(options.ringOpacity ?? 0.24, 0, 1),
            depthTest: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            toneMapped: false,
        });
        this._rails = new THREE.LineSegments(this._railGeometry, this._railMaterial);
        this._rings = new THREE.LineSegments(this._ringGeometry, this._ringMaterial);
        this._rails.name = "corn-flight-corridor-sector-rails";
        this._rings.name = "corn-flight-corridor-sector-rings";
        this._rails.frustumCulled = false;
        this._rings.frustumCulled = false;
        this._rails.renderOrder = 34;
        this._rings.renderOrder = 33;
        this.add(this._rings, this._rails);
        this.visible = false;
    }

    update(sampler: CorridorSampler, distance: number, lookAhead: number, radiusScale = 1) {
        if (!this.visible || !sampler || sampler.length <= EPSILON) return 0;
        const requestedLookAhead = Math.max(0, finiteOr(lookAhead, 0));
        if (requestedLookAhead <= EPSILON) {
            this._clearDrawRanges();
            return 0;
        }

        const startDistance = sampler.closed
            ? wrapDistance(finiteOr(distance, 0), sampler.length)
            : THREE.MathUtils.clamp(finiteOr(distance, 0), 0, sampler.length);
        const availableDistance = sampler.closed
            ? Math.min(requestedLookAhead, sampler.length)
            : Math.min(requestedLookAhead, Math.max(0, sampler.length - startDistance));
        if (availableDistance <= EPSILON) {
            this._clearDrawRanges();
            return 0;
        }

        const sampleCount = Math.min(
            this._maxSamples,
            Math.max(2, Math.ceil(availableDistance / this._sampleSpacing) + 1),
        );
        const distanceStep = availableDistance / Math.max(1, sampleCount - 1);
        const scale = THREE.MathUtils.clamp(finiteOr(radiusScale, 1), 0.05, 4);

        let ringVertex = 0;
        for (let sampleIndex = 0; sampleIndex < sampleCount; sampleIndex += 1) {
            sampler.sample(startDistance + distanceStep * sampleIndex, this._sample);
            const radiusU = Math.max(0.01, this._sample.radiusU * scale);
            const radiusV = Math.max(0.01, this._sample.radiusV * scale);
            const ringOffset = sampleIndex * SECTOR_COUNT * 3;
            for (let sector = 0; sector < SECTOR_COUNT; sector += 1) {
                const angle = sector / SECTOR_COUNT * Math.PI * 2;
                const cos = Math.cos(angle);
                const sin = Math.sin(angle);
                const pointOffset = ringOffset + sector * 3;
                this._ringPoints[pointOffset] = this._sample.position.x
                    + this._sample.right.x * cos * radiusU
                    + this._sample.up.x * sin * radiusV;
                this._ringPoints[pointOffset + 1] = this._sample.position.y
                    + this._sample.right.y * cos * radiusU
                    + this._sample.up.y * sin * radiusV;
                this._ringPoints[pointOffset + 2] = this._sample.position.z
                    + this._sample.right.z * cos * radiusU
                    + this._sample.up.z * sin * radiusV;
            }
            for (let sector = 0; sector < SECTOR_COUNT; sector += 1) {
                const pointOffset = ringOffset + sector * 3;
                const nextOffset = ringOffset + ((sector + 1) % SECTOR_COUNT) * 3;
                ringVertex = copyPoint(this._ringPoints, pointOffset, this._ringPositions, ringVertex);
                ringVertex = copyPoint(this._ringPoints, nextOffset, this._ringPositions, ringVertex);
            }
        }

        let railVertex = 0;
        for (let sampleIndex = 0; sampleIndex + 1 < sampleCount; sampleIndex += 1) {
            const ringOffset = sampleIndex * SECTOR_COUNT * 3;
            const nextRingOffset = (sampleIndex + 1) * SECTOR_COUNT * 3;
            for (let sector = 0; sector < SECTOR_COUNT; sector += 1) {
                railVertex = copyPoint(
                    this._ringPoints,
                    ringOffset + sector * 3,
                    this._railPositions,
                    railVertex,
                );
                railVertex = copyPoint(
                    this._ringPoints,
                    nextRingOffset + sector * 3,
                    this._railPositions,
                    railVertex,
                );
            }
        }

        this._railGeometry.setDrawRange(0, railVertex);
        this._ringGeometry.setDrawRange(0, ringVertex);
        (this._railGeometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
        (this._ringGeometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
        return sampleCount;
    }

    setVisible(visible: boolean) {
        this.visible = visible;
        return this;
    }

    setOpacity(opacity: number) {
        const value = THREE.MathUtils.clamp(Number.isFinite(opacity) ? opacity : 0, 0, 1);
        this._railMaterial.opacity = value;
        this._ringMaterial.opacity = value * 0.38;
        return this;
    }

    dispose() {
        this._railGeometry.dispose();
        this._ringGeometry.dispose();
        this._railMaterial.dispose();
        this._ringMaterial.dispose();
        this.clear();
    }

    private _clearDrawRanges() {
        this._railGeometry.setDrawRange(0, 0);
        this._ringGeometry.setDrawRange(0, 0);
    }
}

function createDynamicLineGeometry(positions: Float32Array) {
    const geometry = new THREE.BufferGeometry();
    const attribute = new THREE.BufferAttribute(positions, 3);
    attribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("position", attribute);
    geometry.setDrawRange(0, 0);
    return geometry;
}

function copyPoint(source: Float32Array, sourceOffset: number, target: Float32Array, targetVertex: number) {
    const targetOffset = targetVertex * 3;
    target[targetOffset] = source[sourceOffset];
    target[targetOffset + 1] = source[sourceOffset + 1];
    target[targetOffset + 2] = source[sourceOffset + 2];
    return targetVertex + 1;
}

function wrapDistance(distance: number, length: number) {
    return ((distance % length) + length) % length;
}

function finiteOr(value: number, fallback: number) {
    return Number.isFinite(value) ? value : fallback;
}
