import * as THREE from "three";
import { FLIGHT_CORRIDOR_DEBUG_COLORS } from "./FlightCorridorDebugTokens";
import type { FlightCorridorVectorLike } from "./FlightCorridorDebugRenderer";

export type RoutePreviewMeshOptions = {
    maxSamples?: number;
    radialSegments?: number;
    radius?: number;
    color?: THREE.ColorRepresentation;
    opacity?: number;
};

export type RoutePreviewSampler = (normalizedDistance: number, target: THREE.Vector3) => THREE.Vector3 | undefined;

/**
 * Стабильная tube-лента для Q-preview. Geometry, attributes, index и material
 * создаются один раз; update меняет только существующие typed arrays и drawRange.
 */
export class RoutePreviewMesh extends THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
    private readonly _maxSamples: number;
    private readonly _radialSegments: number;
    private readonly _centers: Float32Array;
    private readonly _positions: Float32Array;
    private readonly _sampleTarget: THREE.Vector3;
    private _radius: number;

    constructor(options: RoutePreviewMeshOptions = {}) {
        const maxSamples = Math.max(2, Math.floor(options.maxSamples ?? 256));
        const radialSegments = Math.max(3, Math.floor(options.radialSegments ?? 6));
        const maxVertices = maxSamples * radialSegments;
        const positions = new Float32Array(maxVertices * 3);
        const indexCount = (maxSamples - 1) * radialSegments * 6;
        const indices = maxVertices > 65535
            ? new Uint32Array(indexCount)
            : new Uint16Array(indexCount);
        let indexOffset = 0;
        for (let sample = 0; sample + 1 < maxSamples; sample += 1) {
            const ring = sample * radialSegments;
            const nextRing = (sample + 1) * radialSegments;
            for (let radial = 0; radial < radialSegments; radial += 1) {
                const nextRadial = (radial + 1) % radialSegments;
                indices[indexOffset++] = ring + radial;
                indices[indexOffset++] = nextRing + radial;
                indices[indexOffset++] = nextRing + nextRadial;
                indices[indexOffset++] = ring + radial;
                indices[indexOffset++] = nextRing + nextRadial;
                indices[indexOffset++] = ring + nextRadial;
            }
        }
        const geometry = new THREE.BufferGeometry();
        const positionAttribute = new THREE.BufferAttribute(positions, 3);
        positionAttribute.setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute("position", positionAttribute);
        geometry.setIndex(new THREE.BufferAttribute(indices, 1));
        geometry.setDrawRange(0, 0);
        const material = new THREE.MeshBasicMaterial({
            color: options.color ?? FLIGHT_CORRIDOR_DEBUG_COLORS.routePreview,
            transparent: true,
            opacity: THREE.MathUtils.clamp(options.opacity ?? 0.88, 0, 1),
            depthTest: false,
            depthWrite: false,
            side: THREE.DoubleSide,
            toneMapped: false,
            fog: false,
        });
        super(geometry, material);
        this.name = "corn-flight-corridor-route-preview";
        this._maxSamples = maxSamples;
        this._radialSegments = radialSegments;
        this._radius = Math.max(0.01, options.radius ?? 5);
        this._centers = new Float32Array(maxSamples * 3);
        this._positions = positions;
        this._sampleTarget = new THREE.Vector3();
        this.visible = false;
        this.frustumCulled = false;
        this.renderOrder = 1500;
    }

    setRadius(radius: number) {
        this._radius = Math.max(0.01, radius);
    }

    setColor(color: THREE.ColorRepresentation) {
        this.material.color.set(color);
    }

    setOpacity(opacity: number) {
        this.material.opacity = THREE.MathUtils.clamp(opacity, 0, 1);
    }

    updatePoints(points: readonly FlightCorridorVectorLike[]) {
        const count = Math.min(points.length, this._maxSamples);
        for (let index = 0; index < count; index += 1) {
            const offset = index * 3;
            const point = points[index];
            this._centers[offset] = point.x;
            this._centers[offset + 1] = point.y;
            this._centers[offset + 2] = point.z;
        }
        this._rebuildTube(count);
        return count;
    }

    updateFromSampler(sampleCount: number, sampler: RoutePreviewSampler) {
        const count = Math.min(Math.max(0, Math.floor(sampleCount)), this._maxSamples);
        const divisor = Math.max(1, count - 1);
        for (let index = 0; index < count; index += 1) {
            this._sampleTarget.set(0, 0, 0);
            const returned = sampler(index / divisor, this._sampleTarget);
            const point = returned ?? this._sampleTarget;
            const offset = index * 3;
            this._centers[offset] = point.x;
            this._centers[offset + 1] = point.y;
            this._centers[offset + 2] = point.z;
        }
        this._rebuildTube(count);
        return count;
    }

    clearPreview() {
        this.geometry.setDrawRange(0, 0);
    }

    dispose() {
        this.geometry.dispose();
        this.material.dispose();
    }

    private _rebuildTube(count: number) {
        if (count < 2) {
            this.clearPreview();
            return;
        }
        let previousSideX = 0;
        let previousSideY = 0;
        let previousSideZ = 0;
        for (let index = 0; index < count; index += 1) {
            const previous = Math.max(0, index - 1) * 3;
            const next = Math.min(count - 1, index + 1) * 3;
            let tangentX = this._centers[next] - this._centers[previous];
            let tangentY = this._centers[next + 1] - this._centers[previous + 1];
            let tangentZ = this._centers[next + 2] - this._centers[previous + 2];
            const tangentLength = Math.hypot(tangentX, tangentY, tangentZ) || 1;
            tangentX /= tangentLength;
            tangentY /= tangentLength;
            tangentZ /= tangentLength;

            let referenceX = 0;
            let referenceY = Math.abs(tangentY) < 0.92 ? 1 : 0;
            let referenceZ = referenceY === 0 ? 1 : 0;
            let sideX = tangentY * referenceZ - tangentZ * referenceY;
            let sideY = tangentZ * referenceX - tangentX * referenceZ;
            let sideZ = tangentX * referenceY - tangentY * referenceX;
            const sideLength = Math.hypot(sideX, sideY, sideZ) || 1;
            sideX /= sideLength;
            sideY /= sideLength;
            sideZ /= sideLength;
            if (index > 0 && sideX * previousSideX + sideY * previousSideY + sideZ * previousSideZ < 0) {
                sideX *= -1;
                sideY *= -1;
                sideZ *= -1;
            }
            let upX = sideY * tangentZ - sideZ * tangentY;
            let upY = sideZ * tangentX - sideX * tangentZ;
            let upZ = sideX * tangentY - sideY * tangentX;
            const upLength = Math.hypot(upX, upY, upZ) || 1;
            upX /= upLength;
            upY /= upLength;
            upZ /= upLength;
            previousSideX = sideX;
            previousSideY = sideY;
            previousSideZ = sideZ;

            const centerOffset = index * 3;
            for (let radial = 0; radial < this._radialSegments; radial += 1) {
                const angle = radial / this._radialSegments * Math.PI * 2;
                const sideScale = Math.cos(angle) * this._radius;
                const upScale = Math.sin(angle) * this._radius;
                const vertex = (index * this._radialSegments + radial) * 3;
                this._positions[vertex] = this._centers[centerOffset] + sideX * sideScale + upX * upScale;
                this._positions[vertex + 1] = this._centers[centerOffset + 1] + sideY * sideScale + upY * upScale;
                this._positions[vertex + 2] = this._centers[centerOffset + 2] + sideZ * sideScale + upZ * upScale;
            }
        }
        const positionAttribute = this.geometry.getAttribute("position") as THREE.BufferAttribute;
        positionAttribute.needsUpdate = true;
        this.geometry.setDrawRange(0, (count - 1) * this._radialSegments * 6);
    }
}
