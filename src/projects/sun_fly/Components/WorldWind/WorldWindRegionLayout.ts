import { Vector3 } from "three";

import {
    clearWorldVolumeCellBounds,
    createWorldVolumeCellBounds,
    getWorldVolumeCellCount,
    intersectWorldVolumeCellBounds,
    normalizeWorldVolumeWindow,
    setCenteredWorldVolumeCellBounds,
    setWorldVolumeCellBounds,
    WorldVolumeCellBounds,
    WorldVolumeGrid,
    WorldVolumeGridWorldField,
    WorldVolumeResidencyWindows,
} from "./WorldVolumeGrid";


export type WorldWindRegionId = "ground" | "mid" | "sky";
export type WorldWindRegionCoverage = "bounded" | "world_stratum";

export interface WorldWindRegionDefinition {
    enabled: boolean;
    coverage: WorldWindRegionCoverage;
    center_cell_x: number;
    center_cell_z: number;
    size_cells_x: number;
    size_cells_z: number;
    base_cell_y: number;
    height_cells: number;
    edge_fade_cells: number;
    priority: number;
}

export interface WorldWindRegionConfig extends WorldWindRegionDefinition {
    id?: WorldWindRegionId;
}

export type WorldWindRegionConfigSource = ReadonlyArray<WorldWindRegionConfig> | Readonly<
    Record<WorldWindRegionId, WorldWindRegionDefinition>
>;

export interface WorldWindRegionResidencyInput {
    near?: number;
    mid?: number;
    far?: number;
    preload?: number;
    near_window?: number;
    mid_window?: number;
    far_window?: number;
    preload_window?: number;
}

export const WORLD_WIND_REGION_IDS: readonly WorldWindRegionId[] = ["ground", "mid", "sky"];

const integerOr = (value: number, fallback: number) => {
    const numberValue = Number(value);
    return Number.isFinite(numberValue) ? Math.round(numberValue) : fallback;
};

const positiveIntegerOr = (value: number, fallback: number) => {
    return Math.max(1, integerOr(value, fallback));
};

const nonNegativeOr = (value: number, fallback: number) => {
    const numberValue = Number(value);
    return Number.isFinite(numberValue) ? Math.max(0, numberValue) : fallback;
};

const greatestCommonDivisor = (a: number, b: number) => {
    let left = Math.max(1, Math.floor(Math.abs(a)));
    let right = Math.max(1, Math.floor(Math.abs(b)));
    while (right !== 0) {
        const remainder = left % right;
        left = right;
        right = remainder;
    }
    return left;
};

/**
 * Small deterministic multiplier that permutes every compact region cell once.
 * 997 also keeps 16k instanceIndex products below exact float32 integer range.
 */
export const selectWorldWindRegionDistributionStride = (cellCount: number) => {
    const normalizedCount = Math.max(1, Math.floor(cellCount));
    if (normalizedCount <= 1) return 1;
    for (let candidate = 997; candidate > 1; candidate -= 1) {
        if (greatestCommonDivisor(candidate, normalizedCount) === 1) return candidate;
    }
    return 1;
};

const setSizedBounds = (
    out: WorldVolumeCellBounds,
    centerX: number,
    centerZ: number,
    sizeX: number,
    sizeZ: number,
    baseY: number,
    height: number,
) => {
    const minX = centerX - Math.floor(sizeX * 0.5);
    const minZ = centerZ - Math.floor(sizeZ * 0.5);
    return setWorldVolumeCellBounds(
        out,
        minX,
        baseY,
        minZ,
        minX + sizeX - 1,
        baseY + height - 1,
        minZ + sizeZ - 1,
    );
};

/** Один заранее выделенный cell/world range без records на отдельные кубы. */
export class WorldWindResolvedRegionRange {
    readonly cellBounds = createWorldVolumeCellBounds();
    readonly minCell = new Vector3();
    readonly maxCell = new Vector3();
    readonly sizeCells = new Vector3();
    readonly minWorld = new Vector3();
    readonly maxWorld = new Vector3();
    readonly centerWorld = new Vector3();
    readonly sizeWorld = new Vector3();
    cellCount = 0;

    resolve(grid: WorldVolumeGrid) {
        this.cellCount = getWorldVolumeCellCount(this.cellBounds);
        if (this.cellCount === 0) {
            this.minCell.set(0, 0, 0);
            this.maxCell.set(-1, -1, -1);
            this.sizeCells.set(0, 0, 0);
            grid.cellBoundsToWorld(
                this.cellBounds,
                this.minWorld,
                this.maxWorld,
                this.centerWorld,
                this.sizeWorld,
            );
            return false;
        }

        this.minCell.set(this.cellBounds.minX, this.cellBounds.minY, this.cellBounds.minZ);
        this.maxCell.set(this.cellBounds.maxX, this.cellBounds.maxY, this.cellBounds.maxZ);
        this.sizeCells.set(
            this.cellBounds.maxX - this.cellBounds.minX + 1,
            this.cellBounds.maxY - this.cellBounds.minY + 1,
            this.cellBounds.maxZ - this.cellBounds.minZ + 1,
        );
        grid.cellBoundsToWorld(
            this.cellBounds,
            this.minWorld,
            this.maxWorld,
            this.centerWorld,
            this.sizeWorld,
        );
        return true;
    }

    clear(grid: WorldVolumeGrid) {
        clearWorldVolumeCellBounds(this.cellBounds);
        return this.resolve(grid);
    }
}

export class WorldWindResolvedRegionLayout {
    readonly id: WorldWindRegionId;
    configured = false;
    enabled = false;
    coverage: WorldWindRegionCoverage = "bounded";
    centerCellX = 0;
    centerCellZ = 0;
    sizeCellsX = 1;
    sizeCellsZ = 1;
    baseCellY = 0;
    heightCells = 1;
    edgeFadeCells = 0;
    priority = 0;
    plannedIsFocusFragment = false;
    hasActive = false;

    readonly planned = new WorldWindResolvedRegionRange();
    readonly near = new WorldWindResolvedRegionRange();
    readonly mid = new WorldWindResolvedRegionRange();
    readonly far = new WorldWindResolvedRegionRange();
    readonly active = new WorldWindResolvedRegionRange();
    readonly preload = this.active;

    // Stable aliases для renderer/trace: новые Vector3 здесь не создаются.
    readonly plannedMinWorld = this.planned.minWorld;
    readonly plannedMaxWorld = this.planned.maxWorld;
    readonly plannedCenterWorld = this.planned.centerWorld;
    readonly plannedSizeWorld = this.planned.sizeWorld;
    readonly activeMinCell = this.active.minCell;
    readonly activeMaxCell = this.active.maxCell;
    readonly activeSizeCells = this.active.sizeCells;
    readonly activeMinWorld = this.active.minWorld;
    readonly activeMaxWorld = this.active.maxWorld;
    readonly activeCenterWorld = this.active.centerWorld;
    readonly activeSizeWorld = this.active.sizeWorld;
    plannedCellCount = 0;
    activeCellCount = 0;

    constructor(id: WorldWindRegionId) {
        this.id = id;
    }
}

/**
 * Fixed-array resolver Ground/Mid/Sky. Он вычисляет только compact bounds и
 * residency intersections; particle records и physics sampler ему не принадлежат.
 */
export class WorldWindRegionSetLayout {
    readonly grid = new WorldVolumeGrid();
    readonly focusCell = new Vector3();
    readonly residency: WorldVolumeResidencyWindows = {
        near: 1,
        mid: 3,
        far: 5,
        preload: 7,
    };
    readonly nearWindow = createWorldVolumeCellBounds();
    readonly midWindow = createWorldVolumeCellBounds();
    readonly farWindow = createWorldVolumeCellBounds();
    readonly preloadWindow = createWorldVolumeCellBounds();
    readonly regions: [
        WorldWindResolvedRegionLayout,
        WorldWindResolvedRegionLayout,
        WorldWindResolvedRegionLayout,
    ];

    cellSize = 1;
    regionCount = 0;
    enabledRegionCount = 0;
    activeRegionCount = 0;
    plannedCellCount = 0;
    activeCellCount = 0;
    nearCellCount = 0;
    midCellCount = 0;
    farCellCount = 0;
    topologyRevision = 0;
    changedThisUpdate = false;

    private _initialized = false;

    constructor() {
        this.regions = [
            new WorldWindResolvedRegionLayout("ground"),
            new WorldWindResolvedRegionLayout("mid"),
            new WorldWindResolvedRegionLayout("sky"),
        ];
    }

    update(
        worldField: WorldVolumeGridWorldField,
        focusWorld: { x: number; y: number; z: number; },
        configs: WorldWindRegionConfigSource,
        residencyInput: WorldWindRegionResidencyInput,
    ) {
        const previousCellSize = this.cellSize;
        const previousFocusX = this.focusCell.x;
        const previousFocusY = this.focusCell.y;
        const previousFocusZ = this.focusCell.z;
        const previousNear = this.residency.near;
        const previousMid = this.residency.mid;
        const previousFar = this.residency.far;
        const previousPreload = this.residency.preload;

        this.grid.sync(worldField);
        this.cellSize = this.grid.cellSize;
        this.grid.worldToCell(focusWorld, this.focusCell);
        this.residency.near = normalizeWorldVolumeWindow(
            residencyInput.near ?? residencyInput.near_window ?? 1,
            1,
            255,
        );
        this.residency.mid = normalizeWorldVolumeWindow(
            residencyInput.mid ?? residencyInput.mid_window ?? this.residency.near,
            this.residency.near,
            255,
        );
        this.residency.far = normalizeWorldVolumeWindow(
            residencyInput.far ?? residencyInput.far_window ?? this.residency.mid,
            this.residency.mid,
            255,
        );
        this.residency.preload = normalizeWorldVolumeWindow(
            residencyInput.preload ?? residencyInput.preload_window ?? this.residency.far,
            this.residency.far,
            255,
        );

        setCenteredWorldVolumeCellBounds(
            this.nearWindow,
            this.focusCell.x,
            this.focusCell.y,
            this.focusCell.z,
            this.residency.near,
        );
        setCenteredWorldVolumeCellBounds(
            this.midWindow,
            this.focusCell.x,
            this.focusCell.y,
            this.focusCell.z,
            this.residency.mid,
        );
        setCenteredWorldVolumeCellBounds(
            this.farWindow,
            this.focusCell.x,
            this.focusCell.y,
            this.focusCell.z,
            this.residency.far,
        );
        setCenteredWorldVolumeCellBounds(
            this.preloadWindow,
            this.focusCell.x,
            this.focusCell.y,
            this.focusCell.z,
            this.residency.preload,
        );

        let changed = !this._initialized
            || previousCellSize !== this.cellSize
            || previousFocusX !== this.focusCell.x
            || previousFocusY !== this.focusCell.y
            || previousFocusZ !== this.focusCell.z
            || previousNear !== this.residency.near
            || previousMid !== this.residency.mid
            || previousFar !== this.residency.far
            || previousPreload !== this.residency.preload;

        this.regionCount = 0;
        this.enabledRegionCount = 0;
        this.activeRegionCount = 0;
        this.plannedCellCount = 0;
        this.activeCellCount = 0;
        this.nearCellCount = 0;
        this.midCellCount = 0;
        this.farCellCount = 0;

        for (let entryIndex = 0; entryIndex < this.regions.length; entryIndex++) {
            const entry = this.regions[entryIndex];
            let config: WorldWindRegionDefinition | null = null;
            if (Array.isArray(configs)) {
                for (let configIndex = 0; configIndex < configs.length; configIndex++) {
                    if (configs[configIndex].id === entry.id) {
                        config = configs[configIndex];
                        break;
                    }
                }
            }
            else config = configs[entry.id] ?? null;
            if (this._resolveRegion(entry, config)) changed = true;
            if (!entry.configured) continue;
            this.regionCount += 1;
            this.plannedCellCount += entry.plannedCellCount;
            if (!entry.enabled) continue;
            this.enabledRegionCount += 1;
            this.activeCellCount += entry.activeCellCount;
            this.nearCellCount += entry.near.cellCount;
            this.midCellCount += entry.mid.cellCount;
            this.farCellCount += entry.far.cellCount;
            if (entry.hasActive) this.activeRegionCount += 1;
        }

        this.changedThisUpdate = changed;
        if (changed) this.topologyRevision += 1;
        this._initialized = true;
        return this;
    }

    private _resolveRegion(
        entry: WorldWindResolvedRegionLayout,
        config: WorldWindRegionDefinition | null,
    ) {
        const configured = config != null;
        const enabled = config?.enabled === true;
        const coverage: WorldWindRegionCoverage = config?.coverage === "world_stratum"
            ? "world_stratum"
            : "bounded";
        const centerCellX = integerOr(config?.center_cell_x ?? 0, 0);
        const centerCellZ = integerOr(config?.center_cell_z ?? 0, 0);
        const sizeCellsX = positiveIntegerOr(config?.size_cells_x ?? 1, 1);
        const sizeCellsZ = positiveIntegerOr(config?.size_cells_z ?? 1, 1);
        const baseCellY = integerOr(config?.base_cell_y ?? 0, 0);
        const heightCells = positiveIntegerOr(config?.height_cells ?? 1, 1);
        const edgeFadeCells = nonNegativeOr(config?.edge_fade_cells ?? 0, 0);
        const priority = integerOr(config?.priority ?? 0, 0);
        const changed = entry.configured !== configured
            || entry.enabled !== enabled
            || entry.coverage !== coverage
            || entry.centerCellX !== centerCellX
            || entry.centerCellZ !== centerCellZ
            || entry.sizeCellsX !== sizeCellsX
            || entry.sizeCellsZ !== sizeCellsZ
            || entry.baseCellY !== baseCellY
            || entry.heightCells !== heightCells
            || entry.edgeFadeCells !== edgeFadeCells
            || entry.priority !== priority;

        entry.configured = configured;
        entry.enabled = enabled;
        entry.coverage = coverage;
        entry.centerCellX = centerCellX;
        entry.centerCellZ = centerCellZ;
        entry.sizeCellsX = sizeCellsX;
        entry.sizeCellsZ = sizeCellsZ;
        entry.baseCellY = baseCellY;
        entry.heightCells = heightCells;
        entry.edgeFadeCells = edgeFadeCells;
        entry.priority = priority;
        entry.plannedIsFocusFragment = coverage === "world_stratum";

        if (!configured) {
            entry.planned.clear(this.grid);
            entry.plannedCellCount = 0;
            this._clearActiveRanges(entry);
            return changed;
        }

        if (coverage === "world_stratum") {
            setWorldVolumeCellBounds(
                entry.planned.cellBounds,
                this.preloadWindow.minX,
                baseCellY,
                this.preloadWindow.minZ,
                this.preloadWindow.maxX,
                baseCellY + heightCells - 1,
                this.preloadWindow.maxZ,
            );
        }
        else {
            setSizedBounds(
                entry.planned.cellBounds,
                centerCellX,
                centerCellZ,
                sizeCellsX,
                sizeCellsZ,
                baseCellY,
                heightCells,
            );
        }
        entry.planned.resolve(this.grid);
        entry.plannedCellCount = entry.planned.cellCount;

        if (!enabled) {
            this._clearActiveRanges(entry);
            return changed;
        }

        this._resolveIntersection(entry.planned.cellBounds, this.nearWindow, entry.near);
        this._resolveIntersection(entry.planned.cellBounds, this.midWindow, entry.mid);
        this._resolveIntersection(entry.planned.cellBounds, this.farWindow, entry.far);
        this._resolveIntersection(entry.planned.cellBounds, this.preloadWindow, entry.active);
        entry.activeCellCount = entry.active.cellCount;
        entry.hasActive = entry.activeCellCount > 0;
        return changed;
    }

    private _resolveIntersection(
        regionBounds: WorldVolumeCellBounds,
        windowBounds: WorldVolumeCellBounds,
        out: WorldWindResolvedRegionRange,
    ) {
        intersectWorldVolumeCellBounds(regionBounds, windowBounds, out.cellBounds);
        out.resolve(this.grid);
    }

    private _clearActiveRanges(entry: WorldWindResolvedRegionLayout) {
        entry.near.clear(this.grid);
        entry.mid.clear(this.grid);
        entry.far.clear(this.grid);
        entry.active.clear(this.grid);
        entry.activeCellCount = 0;
        entry.hasActive = false;
    }
}

export default WorldWindRegionSetLayout;
