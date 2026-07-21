import {
    BufferAttribute,
    BufferGeometry,
    Color,
    Float32BufferAttribute,
    Group,
    LineBasicMaterial,
    LineSegments,
} from "three";

export type ChunkLayerTraceBand = {
    id: string;
    outerWindow: number;
    color: string | number;
};

export type ChunkLayerTraceCell = {
    key: string;
    centerX: number;
    centerZ: number;
    size: number;
    color: string | number;
    cornerHeights?: readonly [number, number, number, number];
};

export type ChunkLayerTraceCellOptions = {
    yOffset?: number;
    stateKey?: string;
    sampleHeight?: (x: number, z: number) => number;
};

/**
 * Горизонтальная рамка вертикальной границы тира (Единообразие owner-групп:
 * в объёме — только рёбра границ тиров без заливки и внутренних линий,
 * прозрачность падает от Near к дальним уровням).
 */
export type ChunkLayerTraceVerticalLevel = {
    id: string;
    /** Высота рамки над базовой плоскостью trace, world units. */
    height: number;
    color: string | number;
    alpha?: number;
};

/** Lightweight planned-layout view. It never creates production instances. */
export class ChunkLayerTraceView extends Group {
    private readonly _geometry = new BufferGeometry();
    private readonly _material = new LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.9,
        // Единый depth-режим trace (правило «Единообразие owner-групп»):
        // сетки прячутся за рельефом и не забивают чужие слои при наложении.
        depthTest: true,
        depthWrite: false,
    });
    private readonly _lines = new LineSegments(this._geometry, this._material);
    // Отдельный RGBA-слой рёбер вертикальных тиров: honest alpha на уровень.
    private readonly _verticalGeometry = new BufferGeometry();
    private readonly _verticalMaterial = new LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthTest: true,
        depthWrite: false,
    });
    private readonly _verticalLines = new LineSegments(this._verticalGeometry, this._verticalMaterial);
    private _stateKey = "";
    private _verticalStateKey = "";

    constructor(name: string) {
        super();
        this.name = name;
        this._lines.name = `${name}:Lines`;
        this._lines.frustumCulled = false;
        this._lines.renderOrder = 1000;
        this.add(this._lines);
        this._verticalLines.name = `${name}:VerticalTiers`;
        this._verticalLines.frustumCulled = false;
        this._verticalLines.renderOrder = 1000;
        this._verticalLines.visible = false;
        this.add(this._verticalLines);
        this.visible = false;
    }

    update(
        enabled: boolean,
        chunkSize: number,
        bands: readonly ChunkLayerTraceBand[],
        y = 0.1,
        centerX = 0,
        centerZ = 0,
        verticalLevels: readonly ChunkLayerTraceVerticalLevel[] = [],
    ) {
        this.visible = enabled;
        if (!enabled) return;
        const normalizedBands = bands
            .map((band) => ({ ...band, outerWindow: Math.max(1, Math.round(band.outerWindow)) }))
            .sort((a, b) => a.outerWindow - b.outerWindow);
        const safeSize = Math.max(0.01, Number(chunkSize) || 1);
        const farWindow = normalizedBands[normalizedBands.length - 1]?.outerWindow ?? 1;
        const radius = Math.floor(farWindow * 0.5);
        const cells: ChunkLayerTraceCell[] = [];
        for (let z = -radius; z <= radius; z++) {
            for (let x = -radius; x <= radius; x++) {
                const distance = Math.max(Math.abs(x), Math.abs(z));
                const band = normalizedBands.find((candidate) => distance <= Math.floor(candidate.outerWindow * 0.5))
                    ?? normalizedBands[normalizedBands.length - 1];
                if (!band) continue;
                cells.push({
                    key: `${x}:${z}`,
                    centerX: centerX + x * safeSize,
                    centerZ: centerZ + z * safeSize,
                    size: safeSize,
                    color: band.color,
                });
            }
        }
        this.updateCells(true, cells, {
            yOffset: y,
            stateKey: [
                "window",
                safeSize,
                centerX,
                centerZ,
                ...normalizedBands.map((band) => `${band.id}:${band.outerWindow}:${band.color}`),
            ].join("|"),
        });
        this._updateVerticalLevels(
            verticalLevels,
            radius * safeSize + safeSize * 0.5,
            y,
            centerX,
            centerZ,
        );
    }

    /**
     * Публичный слой рёбер вертикальных тиров для владельцев, которые рисуют
     * клетки через updateCells (не через update): тот же RGBA-слой и канон.
     */
    updateVerticalLevels(
        levels: readonly ChunkLayerTraceVerticalLevel[],
        halfExtent: number,
        baseY: number,
        centerX: number,
        centerZ: number,
    ) {
        this._updateVerticalLevels(levels, halfExtent, baseY, centerX, centerZ);
    }

    /** Рёбра вертикальных границ тиров: одна квадратная рамка на уровень. */
    private _updateVerticalLevels(
        levels: readonly ChunkLayerTraceVerticalLevel[],
        halfExtent: number,
        baseY: number,
        centerX: number,
        centerZ: number,
    ) {
        this._verticalLines.visible = levels.length > 0;
        if (!levels.length) return;
        const stateKey = [
            halfExtent.toFixed(4),
            baseY.toFixed(4),
            centerX.toFixed(4),
            centerZ.toFixed(4),
            ...levels.map((level) => `${level.id}:${level.height.toFixed(4)}:${level.color}:${level.alpha ?? 1}`),
        ].join("|");
        if (stateKey === this._verticalStateKey) return;
        this._verticalStateKey = stateKey;

        const positions: number[] = [];
        const colors: number[] = [];
        const scratchColor = new Color();
        const pushEdge = (
            ax: number, az: number,
            bx: number, bz: number,
            yWorld: number,
            color: Color,
            alpha: number,
        ) => {
            positions.push(ax, yWorld, az, bx, yWorld, bz);
            colors.push(
                color.r, color.g, color.b, alpha,
                color.r, color.g, color.b, alpha,
            );
        };
        let topY = baseY;
        levels.forEach((level) => {
            const yWorld = baseY + Math.max(0, Number(level.height) || 0);
            if (yWorld > topY) topY = yWorld;
            const alpha = Math.max(0, Math.min(1, level.alpha ?? 1));
            scratchColor.set(level.color as string);
            const x0 = centerX - halfExtent;
            const x1 = centerX + halfExtent;
            const z0 = centerZ - halfExtent;
            const z1 = centerZ + halfExtent;
            pushEdge(x0, z0, x1, z0, yWorld, scratchColor, alpha);
            pushEdge(x1, z0, x1, z1, yWorld, scratchColor, alpha);
            pushEdge(x1, z1, x0, z1, yWorld, scratchColor, alpha);
            pushEdge(x0, z1, x0, z0, yWorld, scratchColor, alpha);
            // Перекрестие плоскости уровня: две диагонали читаются с любого
            // ракурса и показывают высоту среза без заливки.
            pushEdge(x0, z0, x1, z1, yWorld, scratchColor, alpha * 0.45);
            pushEdge(x1, z0, x0, z1, yWorld, scratchColor, alpha * 0.45);
        });
        // Угловые стойки от базовой плоскости до верхнего уровня — рамки
        // связываются в объём (канон: только рёбра, без граней).
        if (topY > baseY + 0.0001) {
            scratchColor.set(levels[levels.length - 1].color as string);
            const postAlpha = 0.35;
            const x0 = centerX - halfExtent;
            const x1 = centerX + halfExtent;
            const z0 = centerZ - halfExtent;
            const z1 = centerZ + halfExtent;
            [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].forEach(([px, pz]) => {
                positions.push(px, baseY, pz, px, topY, pz);
                colors.push(
                    scratchColor.r, scratchColor.g, scratchColor.b, postAlpha,
                    scratchColor.r, scratchColor.g, scratchColor.b, postAlpha,
                );
            });
        }
        const previousPosition = this._verticalGeometry.getAttribute("position");
        const previousColor = this._verticalGeometry.getAttribute("color");
        if (previousPosition instanceof BufferAttribute
            && previousColor instanceof BufferAttribute
            && previousPosition.array.length === positions.length
            && previousColor.array.length === colors.length) {
            previousPosition.set(positions);
            previousColor.set(colors);
            previousPosition.needsUpdate = true;
            previousColor.needsUpdate = true;
        } else {
            if (previousPosition || previousColor) this._verticalGeometry.dispose();
            this._verticalGeometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
            this._verticalGeometry.setAttribute("color", new Float32BufferAttribute(colors, 4));
        }
        this._verticalGeometry.computeBoundingSphere();
    }

    /** Draws a complete planned layout in one LineSegments draw call. */
    updateCells(
        enabled: boolean,
        cells: readonly ChunkLayerTraceCell[],
        options: ChunkLayerTraceCellOptions = {},
    ) {
        this.visible = enabled;
        if (!enabled) return;
        const yOffset = Number.isFinite(Number(options.yOffset)) ? Number(options.yOffset) : 0;
        const cellState = options.stateKey ?? cells.map((cell) => [
            cell.key,
            cell.centerX,
            cell.centerZ,
            cell.size,
            cell.color,
            ...(cell.cornerHeights ?? []),
        ].join(":")).join("|");
        const stateKey = `${cellState}|y:${yOffset}`;
        if (stateKey === this._stateKey) return;
        this._stateKey = stateKey;

        const positions: number[] = [];
        const colors: number[] = [];
        const colorCache = new Map<string | number, Color>();
        const getColor = (value: string | number) => {
            let color = colorCache.get(value);
            if (!color) {
                color = new Color(value);
                colorCache.set(value, color);
            }
            return color;
        };
        const push = (
            ax: number, ay: number, az: number,
            bx: number, by: number, bz: number,
            color: Color,
        ) => {
            positions.push(ax, ay + yOffset, az, bx, by + yOffset, bz);
            colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
        };

        cells.forEach((cell) => {
            const size = Math.max(0.01, Number(cell.size) || 1);
            const half = size * 0.5;
            const x0 = cell.centerX - half;
            const x1 = cell.centerX + half;
            const z0 = cell.centerZ - half;
            const z1 = cell.centerZ + half;
            const sampled = options.sampleHeight
                ? [
                    options.sampleHeight(x0, z0),
                    options.sampleHeight(x1, z0),
                    options.sampleHeight(x1, z1),
                    options.sampleHeight(x0, z1),
                ] as const
                : [0, 0, 0, 0] as const;
            const [y00, y10, y11, y01] = cell.cornerHeights ?? sampled;
            const color = getColor(cell.color);
            push(x0, y00, z0, x1, y10, z0, color);
            push(x1, y10, z0, x1, y11, z1, color);
            push(x1, y11, z1, x0, y01, z1, color);
            push(x0, y01, z1, x0, y00, z0, color);
        });
        const previousPosition = this._geometry.getAttribute("position");
        const previousColor = this._geometry.getAttribute("color");
        if (previousPosition instanceof BufferAttribute
            && previousColor instanceof BufferAttribute
            && previousPosition.array.length === positions.length
            && previousColor.array.length === colors.length) {
            previousPosition.set(positions);
            previousColor.set(colors);
            previousPosition.needsUpdate = true;
            previousColor.needsUpdate = true;
        } else {
            // Three.js does not release an orphaned attribute when setAttribute
            // replaces it. Dispose the currently registered GPU buffers first;
            // the same geometry object is then uploaded again with the new size.
            if (previousPosition || previousColor) this._geometry.dispose();
            this._geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
            this._geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
        }
        this._geometry.computeBoundingSphere();
    }

    hide() {
        this.visible = false;
    }

    dispose() {
        this._geometry.dispose();
        this._material.dispose();
        this._verticalGeometry.dispose();
        this._verticalMaterial.dispose();
        this.removeFromParent();
    }
}
