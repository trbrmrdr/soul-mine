import * as THREE from "three";
import { FLIGHT_CORRIDOR_DEBUG_COLORS } from "./FlightCorridorDebugTokens";

/**
 * Локальная проекция неизменной мировой chunk-сетки.
 *
 * Geometry перестраивается только при изменении размера/радиуса редактора.
 * Во время полёта объект лишь переставляется на целочисленный chunk-anchor,
 * поэтому пауза и Development Camera видят ту же систему координат мира.
 */
export class SpaceChunkGridDebug extends THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial> {
    private _chunkSize = 800;
    private _radiusXZ = 2;
    private _radiusY = 1;
    private _chunkX = Number.NaN;
    private _chunkY = Number.NaN;
    private _chunkZ = Number.NaN;

    constructor() {
        super(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({
            color: FLIGHT_CORRIDOR_DEBUG_COLORS.spaceGrid,
            transparent: true,
            opacity: 0.26,
            depthTest: true,
            depthWrite: false,
            toneMapped: false,
        }));
        this.name = "corn-flight-space-chunk-grid-debug";
        this.frustumCulled = false;
        this.renderOrder = 1275;
        this.rebuild(this._chunkSize, this._radiusXZ, this._radiusY);
    }

    rebuild(chunkSize: number, radiusXZ: number, radiusY: number) {
        this._chunkSize = Math.max(100, Number(chunkSize) || 800);
        this._radiusXZ = THREE.MathUtils.clamp(Math.round(Number(radiusXZ) || 0), 1, 6);
        this._radiusY = THREE.MathUtils.clamp(Math.round(Number(radiusY) || 0), 1, 4);

        const minX = -(this._radiusXZ + 0.5) * this._chunkSize;
        const maxX = (this._radiusXZ + 0.5) * this._chunkSize;
        const minY = -(this._radiusY + 0.5) * this._chunkSize;
        const maxY = (this._radiusY + 0.5) * this._chunkSize;
        const minZ = minX;
        const maxZ = maxX;
        const positions: number[] = [];
        const line = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
            positions.push(ax, ay, az, bx, by, bz);
        };

        for (let y = -this._radiusY; y <= this._radiusY + 1; y += 1) {
            const py = (y - 0.5) * this._chunkSize;
            for (let z = -this._radiusXZ; z <= this._radiusXZ + 1; z += 1) {
                const pz = (z - 0.5) * this._chunkSize;
                line(minX, py, pz, maxX, py, pz);
            }
            for (let x = -this._radiusXZ; x <= this._radiusXZ + 1; x += 1) {
                const px = (x - 0.5) * this._chunkSize;
                line(px, py, minZ, px, py, maxZ);
            }
        }
        for (let x = -this._radiusXZ; x <= this._radiusXZ + 1; x += 1) {
            const px = (x - 0.5) * this._chunkSize;
            for (let z = -this._radiusXZ; z <= this._radiusXZ + 1; z += 1) {
                const pz = (z - 0.5) * this._chunkSize;
                line(px, minY, pz, px, maxY, pz);
            }
        }

        this.geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
        this.geometry.computeBoundingSphere();
        this._chunkX = Number.NaN;
        this._chunkY = Number.NaN;
        this._chunkZ = Number.NaN;
    }

    updateAnchor(position: Readonly<{ x: number; y: number; z: number }>) {
        const x = Math.floor(position.x / this._chunkSize);
        const y = Math.floor(position.y / this._chunkSize);
        const z = Math.floor(position.z / this._chunkSize);
        if (x === this._chunkX && y === this._chunkY && z === this._chunkZ) return false;
        this._chunkX = x;
        this._chunkY = y;
        this._chunkZ = z;
        this.position.set(x * this._chunkSize, y * this._chunkSize, z * this._chunkSize);
        return true;
    }

    dispose() {
        this.geometry.dispose();
        this.material.dispose();
    }
}

export default SpaceChunkGridDebug;
