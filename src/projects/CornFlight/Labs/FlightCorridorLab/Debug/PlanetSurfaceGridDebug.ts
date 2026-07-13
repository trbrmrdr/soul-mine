import * as THREE from "three";
import { FLIGHT_CORRIDOR_DEBUG_COLORS } from "./FlightCorridorDebugTokens";

export class PlanetSurfaceGridDebug extends THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial> {
    private readonly _positions: Float32Array;
    private readonly _maxLongitudeLines: number;
    private readonly _maxLatitudeLines: number;
    private readonly _curveSegments: number;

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
        this.name = "corn-flight-planet-surface-grid-debug";
        this._positions = positions;
        this._maxLongitudeLines = longitudeCount;
        this._maxLatitudeLines = latitudeCount;
        this._curveSegments = segments;
        this.frustumCulled = false;
        this.renderOrder = 1300;
    }

    rebuild(center: THREE.Vector3, radius: number, longitudeLines: number, latitudeLines: number) {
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
        const gridRadius = Math.max(1, radius) + 3;
        let vertex = 0;
        for (let longitudeIndex = 0; longitudeIndex < longitudes; longitudeIndex += 1) {
            const longitude = longitudeIndex / longitudes * Math.PI * 2;
            for (let segment = 0; segment < this._curveSegments; segment += 1) {
                const t0 = segment / this._curveSegments * Math.PI * 2;
                const t1 = (segment + 1) / this._curveSegments * Math.PI * 2;
                vertex = this._writeSpherical(vertex, center, gridRadius, t0, longitude);
                vertex = this._writeSpherical(vertex, center, gridRadius, t1, longitude);
            }
        }
        for (let latitudeIndex = 1; latitudeIndex <= latitudes; latitudeIndex += 1) {
            const latitude = -Math.PI * 0.5 + latitudeIndex / (latitudes + 1) * Math.PI;
            const ringRadius = Math.cos(latitude) * gridRadius;
            const y = center.y + Math.sin(latitude) * gridRadius;
            for (let segment = 0; segment < this._curveSegments; segment += 1) {
                const a0 = segment / this._curveSegments * Math.PI * 2;
                const a1 = (segment + 1) / this._curveSegments * Math.PI * 2;
                vertex = this._writeCartesian(vertex, center.x + Math.cos(a0) * ringRadius, y, center.z + Math.sin(a0) * ringRadius);
                vertex = this._writeCartesian(vertex, center.x + Math.cos(a1) * ringRadius, y, center.z + Math.sin(a1) * ringRadius);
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
    ) {
        const sin = Math.sin(polar);
        return this._writeCartesian(
            vertex,
            center.x + Math.cos(longitude) * sin * radius,
            center.y + Math.cos(polar) * radius,
            center.z + Math.sin(longitude) * sin * radius,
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
