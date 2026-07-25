import {
    BufferAttribute,
    BufferGeometry,
    Color,
    Float32BufferAttribute,
} from "three";

/**
 * Общий геометрический слой chunk-trace (Surface Chunk Debug Contract v2 +
 * volume-расширение): писатель 12-рёберного бокса, писатели клеточной решётки
 * XZ/XYZ с cap на число делений и пул Float32-буферов. Это только запись линий:
 * state keys, transform корня и каналы остаются у trace-view владельца.
 * BoxGeometry wireframe и диагональные рёбра запрещены контрактом.
 */

/** Cap делений решётки по одной оси: большой регион не создаёт миллионы линий. */
export const CHUNK_TRACE_MAX_GRID_DIVISIONS_PER_AXIS = 32;

/**
 * Обходит границы клеток `minCell..maxCell+1` с равномерным прореживанием до
 * `cap` делений. Внешние границы всегда посещаются точно.
 */
export const forEachChunkTraceBoundary = (
    minCell: number,
    maxCell: number,
    visit: (boundaryCell: number) => void,
    cap = CHUNK_TRACE_MAX_GRID_DIVISIONS_PER_AXIS,
) => {
    const endBoundary = maxCell + 1;
    const cellCount = Math.max(1, endBoundary - minCell);
    const step = Math.max(1, Math.ceil(cellCount / Math.max(1, cap)));
    for (let boundary = minCell; boundary < endBoundary; boundary += step) {
        visit(boundary);
    }
    visit(endBoundary);
};

export type ChunkTraceCellBounds = {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
};

export type ChunkTraceCommitResult = {
    vertices: number;
    /** `true`, когда commit создал новые GPU-атрибуты (рост пула). */
    allocated: boolean;
};

const nextPowerOfTwo = (value: number) => {
    let result = 2;
    while (result < value) result *= 2;
    return result;
};

/**
 * Пишет line-segments в переиспользуемые scratch/GPU-буферы. Один builder
 * принадлежит одному trace-view: begin → segment/box/lattice → commit.
 * Scratch растёт по степеням двойки и не освобождается между rebuild-ами,
 * поэтому устоявшийся debug не аллоцирует на каждый rebuild.
 */
export class ChunkTraceGeometryBuilder {
    private _positions = new Float32Array(256 * 3);
    private _colors = new Float32Array(256 * 4);
    private _vertexCount = 0;
    private _colorItemSize: 3 | 4 = 3;
    private _bufferAllocations = 0;

    get bufferAllocations() {
        return this._bufferAllocations;
    }

    begin(colorItemSize: 3 | 4 = 3) {
        this._vertexCount = 0;
        this._colorItemSize = colorItemSize;
    }

    segment(
        ax: number, ay: number, az: number,
        bx: number, by: number, bz: number,
        color: Color,
        alpha = 1,
    ) {
        this._ensureScratch(this._vertexCount + 2);
        const positions = this._positions;
        const colors = this._colors;
        let positionOffset = this._vertexCount * 3;
        positions[positionOffset++] = ax;
        positions[positionOffset++] = ay;
        positions[positionOffset++] = az;
        positions[positionOffset++] = bx;
        positions[positionOffset++] = by;
        positions[positionOffset] = bz;
        let colorOffset = this._vertexCount * this._colorItemSize;
        for (let endpoint = 0; endpoint < 2; endpoint++) {
            colors[colorOffset++] = color.r;
            colors[colorOffset++] = color.g;
            colors[colorOffset++] = color.b;
            if (this._colorItemSize === 4) colors[colorOffset++] = alpha;
        }
        this._vertexCount += 2;
    }

    /** Ровно 12 внешних рёбер бокса: 4 вдоль X, 4 вдоль Y, 4 вдоль Z. */
    box(
        minX: number, minY: number, minZ: number,
        maxX: number, maxY: number, maxZ: number,
        color: Color,
        alpha = 1,
    ) {
        this.segment(minX, minY, minZ, maxX, minY, minZ, color, alpha);
        this.segment(minX, minY, maxZ, maxX, minY, maxZ, color, alpha);
        this.segment(minX, maxY, minZ, maxX, maxY, minZ, color, alpha);
        this.segment(minX, maxY, maxZ, maxX, maxY, maxZ, color, alpha);

        this.segment(minX, minY, minZ, minX, maxY, minZ, color, alpha);
        this.segment(maxX, minY, minZ, maxX, maxY, minZ, color, alpha);
        this.segment(minX, minY, maxZ, minX, maxY, maxZ, color, alpha);
        this.segment(maxX, minY, maxZ, maxX, maxY, maxZ, color, alpha);

        this.segment(minX, minY, minZ, minX, minY, maxZ, color, alpha);
        this.segment(maxX, minY, minZ, maxX, minY, maxZ, color, alpha);
        this.segment(minX, maxY, minZ, minX, maxY, maxZ, color, alpha);
        this.segment(maxX, maxY, minZ, maxX, maxY, maxZ, color, alpha);
    }

    /**
     * Плоская клеточная решётка XZ на высоте `y`: линии границ клеток
     * `cells` относительно `referenceCellX/Z` (границы на `index ± 0.5`).
     */
    latticeXZ(
        cells: Pick<ChunkTraceCellBounds, "minX" | "maxX" | "minZ" | "maxZ">,
        referenceCellX: number,
        referenceCellZ: number,
        cellSize: number,
        y: number,
        color: Color,
        alpha = 1,
        cap = CHUNK_TRACE_MAX_GRID_DIVISIONS_PER_AXIS,
    ) {
        const minX = (cells.minX - referenceCellX - 0.5) * cellSize;
        const maxX = (cells.maxX - referenceCellX + 0.5) * cellSize;
        const minZ = (cells.minZ - referenceCellZ - 0.5) * cellSize;
        const maxZ = (cells.maxZ - referenceCellZ + 0.5) * cellSize;
        forEachChunkTraceBoundary(cells.minX, cells.maxX, (x) => {
            const worldX = (x - referenceCellX - 0.5) * cellSize;
            this.segment(worldX, y, minZ, worldX, y, maxZ, color, alpha);
        }, cap);
        forEachChunkTraceBoundary(cells.minZ, cells.maxZ, (z) => {
            const worldZ = (z - referenceCellZ - 0.5) * cellSize;
            this.segment(minX, y, worldZ, maxX, y, worldZ, color, alpha);
        }, cap);
    }

    /**
     * Объёмная клеточная решётка XYZ: горизонтальные линии границ на каждом
     * Y-уровне и вертикальные линии на пересечениях X×Z границ. Все три оси
     * прорежены общим cap; внешний контур остаётся точным.
     */
    latticeXYZ(
        cells: ChunkTraceCellBounds,
        referenceCellX: number,
        referenceCellY: number,
        referenceCellZ: number,
        cellSize: number,
        color: Color,
        alpha = 1,
        cap = CHUNK_TRACE_MAX_GRID_DIVISIONS_PER_AXIS,
    ) {
        const minX = (cells.minX - referenceCellX - 0.5) * cellSize;
        const maxX = (cells.maxX - referenceCellX + 0.5) * cellSize;
        const minY = (cells.minY - referenceCellY - 0.5) * cellSize;
        const maxY = (cells.maxY - referenceCellY + 0.5) * cellSize;
        const minZ = (cells.minZ - referenceCellZ - 0.5) * cellSize;
        const maxZ = (cells.maxZ - referenceCellZ + 0.5) * cellSize;

        forEachChunkTraceBoundary(cells.minY, cells.maxY, (y) => {
            const worldY = (y - referenceCellY - 0.5) * cellSize;
            forEachChunkTraceBoundary(cells.minX, cells.maxX, (x) => {
                const worldX = (x - referenceCellX - 0.5) * cellSize;
                this.segment(worldX, worldY, minZ, worldX, worldY, maxZ, color, alpha);
            }, cap);
            forEachChunkTraceBoundary(cells.minZ, cells.maxZ, (z) => {
                const worldZ = (z - referenceCellZ - 0.5) * cellSize;
                this.segment(minX, worldY, worldZ, maxX, worldY, worldZ, color, alpha);
            }, cap);
        }, cap);
        forEachChunkTraceBoundary(cells.minX, cells.maxX, (x) => {
            const worldX = (x - referenceCellX - 0.5) * cellSize;
            forEachChunkTraceBoundary(cells.minZ, cells.maxZ, (z) => {
                const worldZ = (z - referenceCellZ - 0.5) * cellSize;
                this.segment(worldX, minY, worldZ, worldX, maxY, worldZ, color, alpha);
            }, cap);
        }, cap);
    }

    /**
     * Клеточная разлиновка только на ГРАНЯХ бокса окна (без внутренних
     * сечений): полные XZ-решётки на верхней и нижней гранях + вертикальные
     * линии на 4 боковых гранях (на X-гранях — по Z-границам, на Z-гранях —
     * по X-границам). Все оси прорежены общим cap; внешний контур точен.
     */
    boxFaceLattice(
        cells: ChunkTraceCellBounds,
        referenceCellX: number,
        referenceCellY: number,
        referenceCellZ: number,
        cellSize: number,
        color: Color,
        alpha = 1,
        cap = CHUNK_TRACE_MAX_GRID_DIVISIONS_PER_AXIS,
    ) {
        const minX = (cells.minX - referenceCellX - 0.5) * cellSize;
        const maxX = (cells.maxX - referenceCellX + 0.5) * cellSize;
        const minY = (cells.minY - referenceCellY - 0.5) * cellSize;
        const maxY = (cells.maxY - referenceCellY + 0.5) * cellSize;
        const minZ = (cells.minZ - referenceCellZ - 0.5) * cellSize;
        const maxZ = (cells.maxZ - referenceCellZ + 0.5) * cellSize;

        // Верхняя и нижняя XZ-грани — полные клеточные решётки.
        this.latticeXZ(cells, referenceCellX, referenceCellZ, cellSize, minY, color, alpha, cap);
        this.latticeXZ(cells, referenceCellX, referenceCellZ, cellSize, maxY, color, alpha, cap);

        // Боковые грани — только вертикальные линии на границах клеток.
        forEachChunkTraceBoundary(cells.minX, cells.maxX, (x) => {
            const worldX = (x - referenceCellX - 0.5) * cellSize;
            this.segment(worldX, minY, minZ, worldX, maxY, minZ, color, alpha);
            this.segment(worldX, minY, maxZ, worldX, maxY, maxZ, color, alpha);
        }, cap);
        forEachChunkTraceBoundary(cells.minZ, cells.maxZ, (z) => {
            const worldZ = (z - referenceCellZ - 0.5) * cellSize;
            this.segment(minX, minY, worldZ, minX, maxY, worldZ, color, alpha);
            this.segment(maxX, minY, worldZ, maxX, maxY, worldZ, color, alpha);
        }, cap);
    }

    /**
     * Переносит накопленные сегменты в geometry. GPU-атрибуты переиспользуются,
     * пока их capacity достаточна и colorItemSize совпадает; фактическая длина
     * задаётся draw range. Пустая запись даёт нулевой draw range без release.
     */
    commit(geometry: BufferGeometry): ChunkTraceCommitResult {
        const required = Math.max(2, this._vertexCount);
        const previousPosition = geometry.getAttribute("position");
        const previousColor = geometry.getAttribute("color");
        let position: BufferAttribute;
        let color: BufferAttribute;
        let allocated = false;
        if (previousPosition instanceof BufferAttribute
            && previousColor instanceof BufferAttribute
            && previousPosition.count >= required
            && previousColor.count >= required
            && previousColor.itemSize === this._colorItemSize) {
            position = previousPosition;
            color = previousColor;
        } else {
            const capacity = nextPowerOfTwo(required);
            if (previousPosition || previousColor) geometry.dispose();
            position = new Float32BufferAttribute(new Float32Array(capacity * 3), 3);
            color = new Float32BufferAttribute(
                new Float32Array(capacity * this._colorItemSize),
                this._colorItemSize,
            );
            geometry.setAttribute("position", position);
            geometry.setAttribute("color", color);
            this._bufferAllocations += 1;
            allocated = true;
        }
        (position.array as Float32Array).set(
            this._positions.subarray(0, this._vertexCount * 3),
        );
        (color.array as Float32Array).set(
            this._colors.subarray(0, this._vertexCount * this._colorItemSize),
        );
        position.needsUpdate = true;
        color.needsUpdate = true;
        geometry.setDrawRange(0, this._vertexCount);
        geometry.computeBoundingSphere();
        return { vertices: this._vertexCount, allocated };
    }

    private _ensureScratch(requiredVertices: number) {
        if (this._positions.length >= requiredVertices * 3
            && this._colors.length >= requiredVertices * 4) {
            return;
        }
        const capacity = nextPowerOfTwo(requiredVertices);
        const positions = new Float32Array(capacity * 3);
        positions.set(this._positions.subarray(0, this._vertexCount * 3));
        this._positions = positions;
        const colors = new Float32Array(capacity * 4);
        colors.set(this._colors.subarray(0, this._vertexCount * this._colorItemSize));
        this._colors = colors;
    }
}
