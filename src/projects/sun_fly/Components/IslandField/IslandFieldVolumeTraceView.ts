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

/**
 * Один draw call для вложенных Near/Mid/Far/Preload XYZ bounds. Каждый band —
 * ровно 12 рёбер своего окна (чистая кубическая рамка), без внутренней per-cell
 * паутины: объём остаётся пустым, читаются только границы residency-зон.
 */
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
            const half = band.window * safeCellSize * 0.5;
            const minX = centerX - half;
            const maxX = centerX + half;
            const minY = centerY - half;
            const maxY = centerY + half;
            const minZ = centerZ - half;
            const maxZ = centerZ + half;
            // Ровно 12 рёбер окна: 4 вдоль X, 4 вдоль Y, 4 вдоль Z. Внутренних
            // per-cell линий нет — объём читается только границами зоны.
            push(minX, minY, minZ, maxX, minY, minZ);
            push(minX, minY, maxZ, maxX, minY, maxZ);
            push(minX, maxY, minZ, maxX, maxY, minZ);
            push(minX, maxY, maxZ, maxX, maxY, maxZ);

            push(minX, minY, minZ, minX, maxY, minZ);
            push(maxX, minY, minZ, maxX, maxY, minZ);
            push(minX, minY, maxZ, minX, maxY, maxZ);
            push(maxX, minY, maxZ, maxX, maxY, maxZ);

            push(minX, minY, minZ, minX, minY, maxZ);
            push(maxX, minY, minZ, maxX, minY, maxZ);
            push(minX, maxY, minZ, minX, maxY, maxZ);
            push(maxX, maxY, minZ, maxX, maxY, maxZ);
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
