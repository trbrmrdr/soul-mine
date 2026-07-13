import * as THREE from "three";
import { FLIGHT_CORRIDOR_DEBUG_COLORS } from "./FlightCorridorDebugTokens";

export class PlanetSurfaceGridDebug extends THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial> {
    private readonly _positions: Float32Array;
    private readonly _maxLongitudeLines: number;
    private readonly _maxLatitudeLines: number;
    private readonly _curveSegments: number;
    private readonly _normal: THREE.Vector3;

    constructor(maxLongitudeLines = 24, maxLatitudeLines = 16, curveSegments = 64) {
        const longitudeCount = Math.max(4, Math.floor(maxLongitudeLines));
        const latitudeCount = Math.max(2, Math.floor(maxLatitudeLines));
        const segments = Math.max(12, Math.floor(curveSegments));
        const maxLineSegments = (longitudeCount + latitudeCount) * segments;
        const positions = new Float32Array(maxLineSegments * 2 * 3);
        const geometry = new THREE.BufferGeometry();
        const attribute = new THREE.BufferAttribute(positions, 3);
        attribute.setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute("position", attribute);
        geometry.setDrawRange(0, 0);
        const material = new THREE.LineBasicMaterial({
            color: FLIGHT_CORRIDOR_DEBUG_COLORS.surfaceGrid,
            transparent: true,
            opacity: 0.54,
            depthTest: true,
            depthWrite: false,
            toneMapped: false,
        });
        super(geometry, material);
        this._normal = new THREE.Vector3();
        this.name = "corn-flight-planet-surface-grid-debug";
        this._positions = positions;
        this._maxLongitudeLines = longitudeCount;
        this._maxLatitudeLines = latitudeCount;
        this._curveSegments = segments;
        this.frustumCulled = false;
        this.renderOrder = 1300;
    }

    rebuild(
        center: THREE.Vector3,
        radius: number,
        longitudeLines: number,
        latitudeLines: number,
        surfaceRadius?: (normal: THREE.Vector3) => number,
    ) {
        const longitudes = THREE.MathUtils.clamp(
            Math.floor(longitudeLines),
            4,
            this._maxLongitudeLines,
        );
        const latitudes = THREE.MathUtils.clamp(
            Math.floor(latitudeLines),
            2,
            this._maxLatitudeLines,
        );
        const gridRadius = Math.max(1, radius);
        let vertex = 0;
        for (let longitudeIndex = 0; longitudeIndex < longitudes; longitudeIndex += 1) {
            const longitude = longitudeIndex / longitudes * Math.PI * 2;
            for (let segment = 0; segment < this._curveSegments; segment += 1) {
                const t0 = segment / this._curveSegments * Math.PI * 2;
                const t1 = (segment + 1) / this._curveSegments * Math.PI * 2;
                vertex = this._writeSpherical(vertex, center, gridRadius, t0, longitude, surfaceRadius);
                vertex = this._writeSpherical(vertex, center, gridRadius, t1, longitude, surfaceRadius);
            }
        }
        for (let latitudeIndex = 1; latitudeIndex <= latitudes; latitudeIndex += 1) {
            const latitude = -Math.PI * 0.5 + latitudeIndex / (latitudes + 1) * Math.PI;
            for (let segment = 0; segment < this._curveSegments; segment += 1) {
                const a0 = segment / this._curveSegments * Math.PI * 2;
                const a1 = (segment + 1) / this._curveSegments * Math.PI * 2;
                vertex = this._writeLatitude(vertex, center, gridRadius, latitude, a0, surfaceRadius);
                vertex = this._writeLatitude(vertex, center, gridRadius, latitude, a1, surfaceRadius);
            }
        }
        this.geometry.setDrawRange(0, vertex);
        (this.geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    }

    dispose() {
        this.geometry.dispose();
        this.material.dispose();
    }

    private _writeSpherical(
        vertex: number,
        center: THREE.Vector3,
        radius: number,
        polar: number,
        longitude: number,
        surfaceRadius?: (normal: THREE.Vector3) => number,
    ) {
        const sin = Math.sin(polar);
        this._normal.set(
            Math.cos(longitude) * sin,
            Math.cos(polar),
            Math.sin(longitude) * sin,
        );
        return this._writeSurfacePoint(vertex, center, radius, surfaceRadius);
    }

    private _writeLatitude(
        vertex: number,
        center: THREE.Vector3,
        radius: number,
        latitude: number,
        longitude: number,
        surfaceRadius?: (normal: THREE.Vector3) => number,
    ) {
        const ring = Math.cos(latitude);
        this._normal.set(
            Math.cos(longitude) * ring,
            Math.sin(latitude),
            Math.sin(longitude) * ring,
        );
        return this._writeSurfacePoint(vertex, center, radius, surfaceRadius);
    }

    private _writeSurfacePoint(
        vertex: number,
        center: THREE.Vector3,
        fallbackRadius: number,
        surfaceRadius?: (normal: THREE.Vector3) => number,
    ) {
        const sampled = Number(surfaceRadius?.(this._normal));
        const radius = (Number.isFinite(sampled) && sampled > 0 ? sampled : fallbackRadius) + 3;
        return this._writeCartesian(
            vertex,
            center.x + this._normal.x * radius,
            center.y + this._normal.y * radius,
            center.z + this._normal.z * radius,
        );
    }

    private _writeCartesian(vertex: number, x: number, y: number, z: number) {
        const offset = vertex * 3;
        this._positions[offset] = x;
        this._positions[offset + 1] = y;
        this._positions[offset + 2] = z;
        return vertex + 1;
    }
}
