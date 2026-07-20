import {
    BufferGeometry,
    Color,
    Float32BufferAttribute,
    LineBasicMaterial,
    LineSegments,
} from "three";

export interface IslandFieldTraceBand {
    id: string;
    window: number;
    color: string | number;
}

/** One draw call for nested Near/Mid/Far XYZ lattice windows. */
export class IslandFieldVolumeTraceView extends LineSegments<BufferGeometry, LineBasicMaterial> {
    private _stateKey = "";

    constructor() {
        super(
            new BufferGeometry(),
            new LineBasicMaterial({
                vertexColors: true,
                transparent: true,
                opacity: 0.72,
                // Единый depth-режим trace (правило «Единообразие owner-групп»).
                depthTest: true,
                depthWrite: false,
                toneMapped: false,
            }),
        );
        this.name = "IslandField:XYZTrace";
        this.frustumCulled = false;
        this.renderOrder = 1000;
        this.userData.bloom = false;
    }

    updateTrace(
        cellSize: number,
        focusCellX: number,
        focusCellY: number,
        focusCellZ: number,
        heightOffset: number,
        bands: readonly IslandFieldTraceBand[],
    ) {
        const safeCellSize = Math.max(0.01, Number(cellSize) || 1);
        const normalized = bands
            .map((band) => ({
                ...band,
                window: Math.max(1, Math.round(band.window) | 1),
            }))
            .sort((a, b) => b.window - a.window);
        const key = [
            safeCellSize,
            focusCellX,
            focusCellY,
            focusCellZ,
            heightOffset,
            ...normalized.map((band) => `${band.id}:${band.window}:${band.color}`),
        ].join("|");
        if (key === this._stateKey) return;
        this._stateKey = key;

        const positions: number[] = [];
        const colors: number[] = [];
        const color = new Color();
        const centerX = focusCellX * safeCellSize;
        const centerY = focusCellY * safeCellSize + (Number(heightOffset) || 0);
        const centerZ = focusCellZ * safeCellSize;
        const push = (
            ax: number, ay: number, az: number,
            bx: number, by: number, bz: number,
        ) => {
            positions.push(ax, ay, az, bx, by, bz);
            colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
        };

        normalized.forEach((band) => {
            color.set(band.color);
            const cells = band.window;
            const half = cells * safeCellSize * 0.5;
            const minX = centerX - half;
            const maxX = centerX + half;
            const minY = centerY - half;
            const maxY = centerY + half;
            const minZ = centerZ - half;
            const maxZ = centerZ + half;
            for (let index = 0; index <= cells; index++) {
                const axis = -half + index * safeCellSize;
                const x = centerX + axis;
                const y = centerY + axis;
                const z = centerZ + axis;
                push(x, minY, minZ, x, minY, maxZ);
                push(x, maxY, minZ, x, maxY, maxZ);
                push(x, minY, minZ, x, maxY, minZ);
                push(x, minY, maxZ, x, maxY, maxZ);

                push(minX, y, minZ, maxX, y, minZ);
                push(minX, y, maxZ, maxX, y, maxZ);
                push(minX, y, minZ, minX, y, maxZ);
                push(maxX, y, minZ, maxX, y, maxZ);

                push(minX, minY, z, maxX, minY, z);
                push(minX, maxY, z, maxX, maxY, z);
                push(minX, minY, z, minX, maxY, z);
                push(maxX, minY, z, maxX, maxY, z);
            }
        });

        this.geometry.dispose();
        this.geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
        this.geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
        this.geometry.computeBoundingSphere();
    }

    dispose() {
        this.geometry.dispose();
        this.material.dispose();
        this.removeFromParent();
    }
}

export default IslandFieldVolumeTraceView;
