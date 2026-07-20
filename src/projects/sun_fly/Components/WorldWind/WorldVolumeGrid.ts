import { Vector2, Vector3 } from "three";


/**
 * Минимальный WorldField-контракт, необходимый мировой объёмной решётке.
 * Структурный тип позволяет тестировать адресацию без создания runtime-сцены.
 */
export interface WorldVolumeGridWorldField {
    readonly chunkConfig: {
        chunkSize: number;
    };
    readonly origin: Vector3;
    worldToLayoutFieldXZ(worldX: number, worldZ: number, out: Vector2): Vector2;
    layoutFieldToWorldPosition(fieldX: number, fieldZ: number, y: number, out: Vector3): Vector3;
}

export interface WorldVolumeCellBounds {
    minX: number;
    minY: number;
    minZ: number;
    maxX: number;
    maxY: number;
    maxZ: number;
}

export interface WorldVolumeResidencyWindows {
    near: number;
    mid: number;
    far: number;
    preload: number;
}

export type WorldVolumeResidencyTier = "near" | "mid" | "far" | "preload" | "outside";

const MIN_CELL_SIZE = 0.01;
const DEFAULT_MAX_WINDOW = 511;

const finiteOr = (value: number, fallback: number) => {
    const numberValue = Number(value);
    return Number.isFinite(numberValue) ? numberValue : fallback;
};

export const normalizeWorldVolumeCellSize = (value: number) => {
    return Math.max(MIN_CELL_SIZE, finiteOr(value, 1));
};

/** Center-index contract, одинаковый для положительных и отрицательных осей. */
export const worldVolumeCenteredCellIndex = (layoutAxis: number, cellSize: number) => {
    const safeSize = normalizeWorldVolumeCellSize(cellSize);
    return Math.floor(finiteOr(layoutAxis, 0) / safeSize + 0.5);
};

export const normalizeWorldVolumeWindow = (
    value: number,
    min = 1,
    max = DEFAULT_MAX_WINDOW,
) => {
    let safeMin = Math.max(1, Math.floor(finiteOr(min, 1)));
    let safeMax = Math.max(safeMin, Math.floor(finiteOr(max, DEFAULT_MAX_WINDOW)));
    if (safeMin % 2 === 0) safeMin += 1;
    if (safeMax % 2 === 0) safeMax -= 1;
    if (safeMax < safeMin) safeMax = safeMin;

    let normalized = Math.floor(finiteOr(value, safeMin));
    normalized = Math.max(safeMin, Math.min(safeMax, normalized));
    if (normalized % 2 === 0) {
        normalized = normalized < safeMax ? normalized + 1 : normalized - 1;
    }
    return Math.max(safeMin, normalized);
};

export const createWorldVolumeCellBounds = (): WorldVolumeCellBounds => ({
    minX: 0,
    minY: 0,
    minZ: 0,
    maxX: -1,
    maxY: -1,
    maxZ: -1,
});

export const clearWorldVolumeCellBounds = (out: WorldVolumeCellBounds) => {
    out.minX = 0;
    out.minY = 0;
    out.minZ = 0;
    out.maxX = -1;
    out.maxY = -1;
    out.maxZ = -1;
    return out;
};

export const setWorldVolumeCellBounds = (
    out: WorldVolumeCellBounds,
    minX: number,
    minY: number,
    minZ: number,
    maxX: number,
    maxY: number,
    maxZ: number,
) => {
    out.minX = minX;
    out.minY = minY;
    out.minZ = minZ;
    out.maxX = maxX;
    out.maxY = maxY;
    out.maxZ = maxZ;
    return out;
};

export const copyWorldVolumeCellBounds = (
    source: WorldVolumeCellBounds,
    out: WorldVolumeCellBounds,
) => setWorldVolumeCellBounds(
    out,
    source.minX,
    source.minY,
    source.minZ,
    source.maxX,
    source.maxY,
    source.maxZ,
);

export const equalsWorldVolumeCellBounds = (
    a: WorldVolumeCellBounds,
    b: WorldVolumeCellBounds,
) => a.minX === b.minX
    && a.minY === b.minY
    && a.minZ === b.minZ
    && a.maxX === b.maxX
    && a.maxY === b.maxY
    && a.maxZ === b.maxZ;

export const translateWorldVolumeCellBounds = (
    bounds: WorldVolumeCellBounds,
    offsetX: number,
    offsetY: number,
    offsetZ: number,
    out: WorldVolumeCellBounds,
) => {
    if (!hasWorldVolumeCells(bounds)) return clearWorldVolumeCellBounds(out);
    return setWorldVolumeCellBounds(
        out,
        bounds.minX + offsetX,
        bounds.minY + offsetY,
        bounds.minZ + offsetZ,
        bounds.maxX + offsetX,
        bounds.maxY + offsetY,
        bounds.maxZ + offsetZ,
    );
};

export const unionWorldVolumeCellBounds = (
    a: WorldVolumeCellBounds,
    b: WorldVolumeCellBounds,
    out: WorldVolumeCellBounds,
) => {
    if (!hasWorldVolumeCells(a)) return copyWorldVolumeCellBounds(b, out);
    if (!hasWorldVolumeCells(b)) return copyWorldVolumeCellBounds(a, out);
    return setWorldVolumeCellBounds(
        out,
        Math.min(a.minX, b.minX),
        Math.min(a.minY, b.minY),
        Math.min(a.minZ, b.minZ),
        Math.max(a.maxX, b.maxX),
        Math.max(a.maxY, b.maxY),
        Math.max(a.maxZ, b.maxZ),
    );
};

export const hasWorldVolumeCells = (bounds: WorldVolumeCellBounds) => {
    return bounds.maxX >= bounds.minX
        && bounds.maxY >= bounds.minY
        && bounds.maxZ >= bounds.minZ;
};

export const getWorldVolumeCellCount = (bounds: WorldVolumeCellBounds) => {
    if (!hasWorldVolumeCells(bounds)) return 0;
    return (bounds.maxX - bounds.minX + 1)
        * (bounds.maxY - bounds.minY + 1)
        * (bounds.maxZ - bounds.minZ + 1);
};

export const setCenteredWorldVolumeCellBounds = (
    out: WorldVolumeCellBounds,
    centerX: number,
    centerY: number,
    centerZ: number,
    windowX: number,
    windowY = windowX,
    windowZ = windowX,
) => {
    const normalizedX = normalizeWorldVolumeWindow(windowX);
    const normalizedY = normalizeWorldVolumeWindow(windowY);
    const normalizedZ = normalizeWorldVolumeWindow(windowZ);
    const radiusX = (normalizedX - 1) * 0.5;
    const radiusY = (normalizedY - 1) * 0.5;
    const radiusZ = (normalizedZ - 1) * 0.5;
    return setWorldVolumeCellBounds(
        out,
        Math.round(centerX) - radiusX,
        Math.round(centerY) - radiusY,
        Math.round(centerZ) - radiusZ,
        Math.round(centerX) + radiusX,
        Math.round(centerY) + radiusY,
        Math.round(centerZ) + radiusZ,
    );
};

export const intersectWorldVolumeCellBounds = (
    a: WorldVolumeCellBounds,
    b: WorldVolumeCellBounds,
    out: WorldVolumeCellBounds,
) => {
    const minX = Math.max(a.minX, b.minX);
    const minY = Math.max(a.minY, b.minY);
    const minZ = Math.max(a.minZ, b.minZ);
    const maxX = Math.min(a.maxX, b.maxX);
    const maxY = Math.min(a.maxY, b.maxY);
    const maxZ = Math.min(a.maxZ, b.maxZ);
    if (maxX < minX || maxY < minY || maxZ < minZ) {
        clearWorldVolumeCellBounds(out);
        return false;
    }
    setWorldVolumeCellBounds(out, minX, minY, minZ, maxX, maxY, maxZ);
    return true;
};

export const classifyWorldVolumeResidencyTier = (
    cellX: number,
    cellY: number,
    cellZ: number,
    focusCell: { x: number; y: number; z: number; },
    windows: WorldVolumeResidencyWindows,
): WorldVolumeResidencyTier => {
    const distance = Math.max(
        Math.abs(cellX - focusCell.x),
        Math.abs(cellY - focusCell.y),
        Math.abs(cellZ - focusCell.z),
    );
    const nearRadius = (normalizeWorldVolumeWindow(windows.near) - 1) * 0.5;
    const midRadius = (normalizeWorldVolumeWindow(windows.mid, windows.near) - 1) * 0.5;
    const farRadius = (normalizeWorldVolumeWindow(windows.far, windows.mid) - 1) * 0.5;
    const preloadRadius = (normalizeWorldVolumeWindow(windows.preload, windows.far) - 1) * 0.5;
    if (distance <= nearRadius) return "near";
    if (distance <= midRadius) return "mid";
    if (distance <= farRadius) return "far";
    if (distance <= preloadRadius) return "preload";
    return "outside";
};

/**
 * Единая адресация кубов WorldField. Класс хранит только ссылку на transform и
 * scratch-вектор; сами volume records ему не принадлежат.
 */
export class WorldVolumeGrid {
    readonly origin = new Vector3();
    cellSize = 1;

    private _worldField: WorldVolumeGridWorldField | null = null;
    private readonly _layoutXZ = new Vector2();

    sync(worldField: WorldVolumeGridWorldField) {
        this._worldField = worldField;
        this.cellSize = normalizeWorldVolumeCellSize(worldField.chunkConfig.chunkSize);
        this.origin.copy(worldField.origin);
        return this;
    }

    /** Дробные координаты общей кубической решётки до center-index округления. */
    worldToGrid(world: { x: number; y: number; z: number; }, out: Vector3) {
        const worldField = this._requireWorldField();
        worldField.worldToLayoutFieldXZ(world.x, world.z, this._layoutXZ);
        return out.set(
            this._layoutXZ.x / this.cellSize,
            (world.y - this.origin.y) / this.cellSize,
            this._layoutXZ.y / this.cellSize,
        );
    }

    worldToCell(world: { x: number; y: number; z: number; }, out: Vector3) {
        this.worldToGrid(world, out);
        return out.set(
            worldVolumeCenteredCellIndex(out.x, 1),
            worldVolumeCenteredCellIndex(out.y, 1),
            worldVolumeCenteredCellIndex(out.z, 1),
        );
    }

    cellToWorld(cell: { x: number; y: number; z: number; }, out: Vector3) {
        return this.cellXYZToWorld(cell.x, cell.y, cell.z, out);
    }

    cellXYZToWorld(cellX: number, cellY: number, cellZ: number, out: Vector3) {
        const worldField = this._requireWorldField();
        return worldField.layoutFieldToWorldPosition(
            cellX * this.cellSize,
            cellZ * this.cellSize,
            this.origin.y + cellY * this.cellSize,
            out,
        );
    }

    cellBoundsToWorld(
        bounds: WorldVolumeCellBounds,
        minWorld: Vector3,
        maxWorld: Vector3,
        centerWorld: Vector3,
        sizeWorld: Vector3,
    ) {
        if (!hasWorldVolumeCells(bounds)) {
            minWorld.set(0, 0, 0);
            maxWorld.set(0, 0, 0);
            centerWorld.set(0, 0, 0);
            sizeWorld.set(0, 0, 0);
            return false;
        }

        const worldField = this._requireWorldField();
        worldField.layoutFieldToWorldPosition(
            (bounds.minX - 0.5) * this.cellSize,
            (bounds.minZ - 0.5) * this.cellSize,
            this.origin.y + (bounds.minY - 0.5) * this.cellSize,
            minWorld,
        );
        worldField.layoutFieldToWorldPosition(
            (bounds.maxX + 0.5) * this.cellSize,
            (bounds.maxZ + 0.5) * this.cellSize,
            this.origin.y + (bounds.maxY + 0.5) * this.cellSize,
            maxWorld,
        );
        centerWorld.addVectors(minWorld, maxWorld).multiplyScalar(0.5);
        sizeWorld.subVectors(maxWorld, minWorld);
        return true;
    }

    private _requireWorldField() {
        if (!this._worldField) {
            throw new Error("WorldVolumeGrid.sync(worldField) must run before coordinate conversion.");
        }
        return this._worldField;
    }
}

export default WorldVolumeGrid;
