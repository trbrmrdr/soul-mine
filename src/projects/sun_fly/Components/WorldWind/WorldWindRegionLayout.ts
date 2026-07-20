import { Vector3 } from "three";

import {
    clearWorldVolumeCellBounds,
    copyWorldVolumeCellBounds,
    createWorldVolumeCellBounds,
    equalsWorldVolumeCellBounds,
    getWorldVolumeCellCount,
    hasWorldVolumeCells,
    intersectWorldVolumeCellBounds,
    normalizeWorldVolumeWindow,
    setCenteredWorldVolumeCellBounds,
    setWorldVolumeCellBounds,
    translateWorldVolumeCellBounds,
    unionWorldVolumeCellBounds,
    worldVolumeCenteredCellIndex,
    WorldVolumeCellBounds,
    WorldVolumeGrid,
    WorldVolumeGridWorldField,
    WorldVolumeResidencyWindows,
} from "./WorldVolumeGrid";


export type WorldWindRegionId = "ground" | "mid" | "sky";
export type WorldWindRegionProfile = "ground" | "mid" | "sky";
export type WorldWindRegionCoverage = "bounded" | "world_stratum";

export interface WorldWindRegionDefinition {
    enabled: boolean;
    profile: WorldWindRegionProfile;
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
    hysteresis_cells?: number;
    swept_preload_max_cells?: number;
    hysteresisCells?: number;
    sweptPreloadMaxCells?: number;
}

export const WORLD_WIND_REGION_IDS: readonly WorldWindRegionId[] = ["ground", "mid", "sky"];

const REGION_TOPOLOGY_CHANGED = 1;
const REGION_PROFILE_CHANGED = 2;
const MAX_HYSTERESIS_CELLS = 0.49;
const MAX_SWEPT_PRELOAD_CELLS = 255;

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

const clampHysteresisCells = (value: number) => {
    return Math.min(MAX_HYSTERESIS_CELLS, nonNegativeOr(value, 0));
};

const normalizeSweptPreloadMaxCells = (value: number) => {
    return Math.min(
        MAX_SWEPT_PRELOAD_CELLS,
        Math.max(0, integerOr(value, 0)),
    );
};

const normalizeRegionProfile = (
    value: WorldWindRegionProfile | undefined,
    fallback: WorldWindRegionId,
): WorldWindRegionProfile => {
    return value === "ground" || value === "mid" || value === "sky"
        ? value
        : fallback;
};

const resolveHystereticCellAxis = (
    gridAxis: number,
    currentCell: number,
    hysteresisCells: number,
) => {
    if (gridAxis >= currentCell + 0.5 + hysteresisCells) {
        return Math.floor(gridAxis - hysteresisCells + 0.5);
    }
    if (gridAxis < currentCell - 0.5 - hysteresisCells) {
        return Math.floor(gridAxis + hysteresisCells + 0.5);
    }
    return currentCell;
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

const setDifferencePlane = (
    whole: WorldVolumeCellBounds,
    retained: WorldVolumeCellBounds,
    axis: 0 | 1 | 2,
    expectedCount: number,
    out: WorldVolumeCellBounds,
) => {
    if (expectedCount === 0) {
        clearWorldVolumeCellBounds(out);
        return true;
    }
    if (!hasWorldVolumeCells(retained)) {
        copyWorldVolumeCellBounds(whole, out);
        return getWorldVolumeCellCount(out) === expectedCount;
    }

    copyWorldVolumeCellBounds(whole, out);
    if (axis === 0) {
        if (whole.minY !== retained.minY
            || whole.maxY !== retained.maxY
            || whole.minZ !== retained.minZ
            || whole.maxZ !== retained.maxZ) {
            clearWorldVolumeCellBounds(out);
            return false;
        }
        if (whole.minX < retained.minX && whole.maxX === retained.maxX) {
            out.maxX = retained.minX - 1;
        }
        else if (whole.maxX > retained.maxX && whole.minX === retained.minX) {
            out.minX = retained.maxX + 1;
        }
        else {
            clearWorldVolumeCellBounds(out);
            return false;
        }
    }
    else if (axis === 1) {
        if (whole.minX !== retained.minX
            || whole.maxX !== retained.maxX
            || whole.minZ !== retained.minZ
            || whole.maxZ !== retained.maxZ) {
            clearWorldVolumeCellBounds(out);
            return false;
        }
        if (whole.minY < retained.minY && whole.maxY === retained.maxY) {
            out.maxY = retained.minY - 1;
        }
        else if (whole.maxY > retained.maxY && whole.minY === retained.minY) {
            out.minY = retained.maxY + 1;
        }
        else {
            clearWorldVolumeCellBounds(out);
            return false;
        }
    }
    else {
        if (whole.minX !== retained.minX
            || whole.maxX !== retained.maxX
            || whole.minY !== retained.minY
            || whole.maxY !== retained.maxY) {
            clearWorldVolumeCellBounds(out);
            return false;
        }
        if (whole.minZ < retained.minZ && whole.maxZ === retained.maxZ) {
            out.maxZ = retained.minZ - 1;
        }
        else if (whole.maxZ > retained.maxZ && whole.minZ === retained.minZ) {
            out.minZ = retained.maxZ + 1;
        }
        else {
            clearWorldVolumeCellBounds(out);
            return false;
        }
    }
    return getWorldVolumeCellCount(out) === expectedCount;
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

/**
 * Компактный delta одного resident AABB. Bounds для плоскостей валидны только
 * при planeStableThisUpdate; произвольный jump остаётся представлен счётчиками.
 */
export class WorldWindResidentRangeDelta {
    readonly previousCellBounds = createWorldVolumeCellBounds();
    readonly currentCellBounds = createWorldVolumeCellBounds();
    readonly retainedCellBounds = createWorldVolumeCellBounds();
    readonly incomingPlaneCellBounds = createWorldVolumeCellBounds();
    readonly outgoingPlaneCellBounds = createWorldVolumeCellBounds();
    retainedCellCount = 0;
    incomingCellCount = 0;
    outgoingCellCount = 0;
    planeStableThisUpdate = true;

    capturePrevious(bounds: WorldVolumeCellBounds) {
        copyWorldVolumeCellBounds(bounds, this.previousCellBounds);
    }

    resolveCurrent(
        bounds: WorldVolumeCellBounds,
        planeCandidate: boolean,
        movementAxis: -1 | 0 | 1 | 2,
    ) {
        copyWorldVolumeCellBounds(bounds, this.currentCellBounds);
        intersectWorldVolumeCellBounds(
            this.previousCellBounds,
            this.currentCellBounds,
            this.retainedCellBounds,
        );
        this.retainedCellCount = getWorldVolumeCellCount(this.retainedCellBounds);
        this.incomingCellCount = Math.max(
            0,
            getWorldVolumeCellCount(this.currentCellBounds) - this.retainedCellCount,
        );
        this.outgoingCellCount = Math.max(
            0,
            getWorldVolumeCellCount(this.previousCellBounds) - this.retainedCellCount,
        );
        clearWorldVolumeCellBounds(this.incomingPlaneCellBounds);
        clearWorldVolumeCellBounds(this.outgoingPlaneCellBounds);

        if (!planeCandidate) {
            this.planeStableThisUpdate = false;
            return;
        }
        if (this.incomingCellCount === 0 && this.outgoingCellCount === 0) {
            this.planeStableThisUpdate = true;
            return;
        }
        if (movementAxis < 0) {
            this.planeStableThisUpdate = false;
            return;
        }
        const stableAxis = movementAxis as 0 | 1 | 2;

        const incomingStable = setDifferencePlane(
            this.currentCellBounds,
            this.retainedCellBounds,
            stableAxis,
            this.incomingCellCount,
            this.incomingPlaneCellBounds,
        );
        const outgoingStable = setDifferencePlane(
            this.previousCellBounds,
            this.retainedCellBounds,
            stableAxis,
            this.outgoingCellCount,
            this.outgoingPlaneCellBounds,
        );
        this.planeStableThisUpdate = incomingStable && outgoingStable;
        if (!this.planeStableThisUpdate) {
            clearWorldVolumeCellBounds(this.incomingPlaneCellBounds);
            clearWorldVolumeCellBounds(this.outgoingPlaneCellBounds);
        }
    }
}

export class WorldWindResolvedRegionLayout {
    readonly id: WorldWindRegionId;
    configured = false;
    enabled = false;
    profile: WorldWindRegionProfile;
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
    hasResident = false;
    hasVisible = false;
    profileRevision = 0;
    profileChangedThisUpdate = false;

    readonly planned = new WorldWindResolvedRegionRange();
    readonly near = new WorldWindResolvedRegionRange();
    readonly mid = new WorldWindResolvedRegionRange();
    readonly far = new WorldWindResolvedRegionRange();
    readonly active = new WorldWindResolvedRegionRange();
    readonly preload = this.active;
    readonly resident = this.active;
    readonly visible = this.far;
    readonly residentDelta = new WorldWindResidentRangeDelta();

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
    readonly residentMinCell = this.active.minCell;
    readonly residentMaxCell = this.active.maxCell;
    readonly residentSizeCells = this.active.sizeCells;
    readonly residentMinWorld = this.active.minWorld;
    readonly residentMaxWorld = this.active.maxWorld;
    readonly residentCenterWorld = this.active.centerWorld;
    readonly residentSizeWorld = this.active.sizeWorld;
    plannedCellCount = 0;
    activeCellCount = 0;
    residentCellCount = 0;
    visibleCellCount = 0;
    preloadCellCount = 0;
    preloadShellCellCount = 0;

    constructor(id: WorldWindRegionId) {
        this.id = id;
        this.profile = id;
    }
}

/**
 * Fixed-array resolver Ground/Mid/Sky. Он вычисляет только compact bounds и
 * residency intersections; particle records и physics sampler ему не принадлежат.
 */
export class WorldWindRegionSetLayout {
    readonly grid = new WorldVolumeGrid();
    /** Непрерывная позиция focus в координатах общей решётки. */
    readonly focusGrid = new Vector3();
    readonly focusPosition = this.focusGrid;
    readonly focusCellPosition = this.focusGrid;
    /** Raw center-index без hysteresis; нужен для диагностики границы. */
    readonly focusCell = new Vector3();
    /** Schmitt-latched cell, вокруг которого строятся residency windows. */
    readonly residencyFocusCell = new Vector3();
    readonly residencyFocusDelta = new Vector3();
    readonly sweptPreloadSpanCells = new Vector3();
    readonly residency: WorldVolumeResidencyWindows = {
        near: 1,
        mid: 3,
        far: 5,
        preload: 7,
    };
    readonly nearWindow = createWorldVolumeCellBounds();
    readonly midWindow = createWorldVolumeCellBounds();
    readonly farWindow = createWorldVolumeCellBounds();
    readonly nominalPreloadWindow = createWorldVolumeCellBounds();
    /** Рабочее resident-окно: nominal Preload либо удерживаемый swept AABB. */
    readonly preloadWindow = createWorldVolumeCellBounds();
    readonly regions: [
        WorldWindResolvedRegionLayout,
        WorldWindResolvedRegionLayout,
        WorldWindResolvedRegionLayout,
    ];

    cellSize = 1;
    hysteresisCells = 0;
    sweptPreloadMaxCells = 0;
    maximumSweptPreloadCellCount = 0;
    sweptPreloadThisUpdate = false;
    sweptPreloadActive = false;
    sweptPreload = false;
    teleportResetThisUpdate = false;
    teleportReset = false;
    regionCount = 0;
    enabledRegionCount = 0;
    activeRegionCount = 0;
    residentRegionCount = 0;
    visibleRegionCount = 0;
    plannedCellCount = 0;
    activeCellCount = 0;
    residentCellCount = 0;
    visibleCellCount = 0;
    preloadCellCount = 0;
    preloadShellCellCount = 0;
    nearCellCount = 0;
    midCellCount = 0;
    farCellCount = 0;
    retainedCellCount = 0;
    incomingCellCount = 0;
    outgoingCellCount = 0;
    planeStableThisUpdate = true;
    planeDeltaStable = true;
    topologyRevision = 0;
    profileRevision = 0;
    changedThisUpdate = false;
    profileChangedThisUpdate = false;

    private readonly _previousNominalPreloadWindow = createWorldVolumeCellBounds();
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
        const wasInitialized = this._initialized;
        const previousCellSize = this.cellSize;
        const previousResidencyFocusX = this.residencyFocusCell.x;
        const previousResidencyFocusY = this.residencyFocusCell.y;
        const previousResidencyFocusZ = this.residencyFocusCell.z;
        const previousNear = this.residency.near;
        const previousMid = this.residency.mid;
        const previousFar = this.residency.far;
        const previousPreload = this.residency.preload;
        const previousHysteresis = this.hysteresisCells;
        const previousSweptMax = this.sweptPreloadMaxCells;
        copyWorldVolumeCellBounds(
            this.nominalPreloadWindow,
            this._previousNominalPreloadWindow,
        );

        this.grid.sync(worldField);
        this.cellSize = this.grid.cellSize;
        this.grid.worldToGrid(focusWorld, this.focusGrid);
        this.focusCell.set(
            worldVolumeCenteredCellIndex(this.focusGrid.x, 1),
            worldVolumeCenteredCellIndex(this.focusGrid.y, 1),
            worldVolumeCenteredCellIndex(this.focusGrid.z, 1),
        );
        this.hysteresisCells = clampHysteresisCells(
            residencyInput.hysteresis_cells
                ?? residencyInput.hysteresisCells
                ?? 0,
        );
        this.sweptPreloadMaxCells = normalizeSweptPreloadMaxCells(
            residencyInput.swept_preload_max_cells
                ?? residencyInput.sweptPreloadMaxCells
                ?? 0,
        );

        if (!wasInitialized || previousCellSize !== this.cellSize) {
            this.residencyFocusCell.copy(this.focusCell);
        }
        else {
            this.residencyFocusCell.set(
                resolveHystereticCellAxis(
                    this.focusGrid.x,
                    previousResidencyFocusX,
                    this.hysteresisCells,
                ),
                resolveHystereticCellAxis(
                    this.focusGrid.y,
                    previousResidencyFocusY,
                    this.hysteresisCells,
                ),
                resolveHystereticCellAxis(
                    this.focusGrid.z,
                    previousResidencyFocusZ,
                    this.hysteresisCells,
                ),
            );
        }
        this.residencyFocusDelta.set(
            wasInitialized ? this.residencyFocusCell.x - previousResidencyFocusX : 0,
            wasInitialized ? this.residencyFocusCell.y - previousResidencyFocusY : 0,
            wasInitialized ? this.residencyFocusCell.z - previousResidencyFocusZ : 0,
        );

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
            this.residencyFocusCell.x,
            this.residencyFocusCell.y,
            this.residencyFocusCell.z,
            this.residency.near,
        );
        setCenteredWorldVolumeCellBounds(
            this.midWindow,
            this.residencyFocusCell.x,
            this.residencyFocusCell.y,
            this.residencyFocusCell.z,
            this.residency.mid,
        );
        setCenteredWorldVolumeCellBounds(
            this.farWindow,
            this.residencyFocusCell.x,
            this.residencyFocusCell.y,
            this.residencyFocusCell.z,
            this.residency.far,
        );
        setCenteredWorldVolumeCellBounds(
            this.nominalPreloadWindow,
            this.residencyFocusCell.x,
            this.residencyFocusCell.y,
            this.residencyFocusCell.z,
            this.residency.preload,
        );

        const residencyFocusChanged = this.residencyFocusDelta.x !== 0
            || this.residencyFocusDelta.y !== 0
            || this.residencyFocusDelta.z !== 0;
        const residencyPolicyChanged = !wasInitialized
            || previousCellSize !== this.cellSize
            || previousNear !== this.residency.near
            || previousMid !== this.residency.mid
            || previousFar !== this.residency.far
            || previousPreload !== this.residency.preload
            || previousHysteresis !== this.hysteresisCells
            || previousSweptMax !== this.sweptPreloadMaxCells;
        const preloadPolicyChanged = !wasInitialized
            || previousCellSize !== this.cellSize
            || previousPreload !== this.residency.preload
            || previousSweptMax !== this.sweptPreloadMaxCells;
        const movementDistance = Math.max(
            Math.abs(this.residencyFocusDelta.x),
            Math.abs(this.residencyFocusDelta.y),
            Math.abs(this.residencyFocusDelta.z),
        );
        this.sweptPreloadThisUpdate = false;
        this.teleportResetThisUpdate = false;

        if (preloadPolicyChanged) {
            copyWorldVolumeCellBounds(this.nominalPreloadWindow, this.preloadWindow);
        }
        else if (movementDistance > 0 && movementDistance <= 1) {
            // Удерживаем однажды расширенный swept span и переносим его вместе
            // с focus: stop/reverse не сжимают окно и не создают ping-pong.
            translateWorldVolumeCellBounds(
                this.preloadWindow,
                this.residencyFocusDelta.x,
                this.residencyFocusDelta.y,
                this.residencyFocusDelta.z,
                this.preloadWindow,
            );
        }
        else if (movementDistance > 1
            && movementDistance <= this.sweptPreloadMaxCells) {
            // Swept corridor хранится компактным AABB между двумя nominal окнами;
            // длина каждой добавленной оси ограничена swept_preload_max_cells.
            unionWorldVolumeCellBounds(
                this._previousNominalPreloadWindow,
                this.nominalPreloadWindow,
                this.preloadWindow,
            );
            this.sweptPreloadThisUpdate = true;
        }
        else if (movementDistance > 1) {
            copyWorldVolumeCellBounds(this.nominalPreloadWindow, this.preloadWindow);
            this.teleportResetThisUpdate = true;
        }

        this.sweptPreloadActive = !equalsWorldVolumeCellBounds(
            this.preloadWindow,
            this.nominalPreloadWindow,
        );
        this.sweptPreload = this.sweptPreloadActive;
        this.teleportReset = this.teleportResetThisUpdate;
        this.sweptPreloadSpanCells.set(
            Math.max(
                0,
                this.preloadWindow.maxX - this.preloadWindow.minX + 1
                    - this.residency.preload,
            ),
            Math.max(
                0,
                this.preloadWindow.maxY - this.preloadWindow.minY + 1
                    - this.residency.preload,
            ),
            Math.max(
                0,
                this.preloadWindow.maxZ - this.preloadWindow.minZ + 1
                    - this.residency.preload,
            ),
        );

        let topologyChanged = residencyPolicyChanged || residencyFocusChanged;
        let profileChanged = false;
        const movementAxis: -1 | 0 | 1 | 2 = movementDistance === 1
            && Math.abs(this.residencyFocusDelta.x)
                + Math.abs(this.residencyFocusDelta.y)
                + Math.abs(this.residencyFocusDelta.z) === 1
            ? this.residencyFocusDelta.x !== 0
                ? 0
                : this.residencyFocusDelta.y !== 0
                    ? 1
                    : 2
            : -1;
        const residentPlaneCandidate = wasInitialized
            && !residencyPolicyChanged
            && !this.sweptPreloadThisUpdate
            && !this.teleportResetThisUpdate
            && (movementDistance === 0 || movementAxis >= 0);

        this.regionCount = 0;
        this.enabledRegionCount = 0;
        this.activeRegionCount = 0;
        this.residentRegionCount = 0;
        this.visibleRegionCount = 0;
        this.plannedCellCount = 0;
        this.activeCellCount = 0;
        this.residentCellCount = 0;
        this.visibleCellCount = 0;
        this.preloadCellCount = 0;
        this.preloadShellCellCount = 0;
        this.nearCellCount = 0;
        this.midCellCount = 0;
        this.farCellCount = 0;
        this.retainedCellCount = 0;
        this.incomingCellCount = 0;
        this.outgoingCellCount = 0;
        this.planeStableThisUpdate = residentPlaneCandidate;

        for (let entryIndex = 0; entryIndex < this.regions.length; entryIndex++) {
            const entry = this.regions[entryIndex];
            entry.residentDelta.capturePrevious(entry.active.cellBounds);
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

            const changeMask = this._resolveRegion(entry, config);
            const entryTopologyChanged = (changeMask & REGION_TOPOLOGY_CHANGED) !== 0;
            const entryProfileChanged = (changeMask & REGION_PROFILE_CHANGED) !== 0;
            if (entryTopologyChanged) topologyChanged = true;
            if (entryProfileChanged) profileChanged = true;
            entry.residentDelta.resolveCurrent(
                entry.active.cellBounds,
                residentPlaneCandidate && !entryTopologyChanged,
                movementAxis,
            );
            this.planeStableThisUpdate = this.planeStableThisUpdate
                && entry.residentDelta.planeStableThisUpdate;
            this.retainedCellCount += entry.residentDelta.retainedCellCount;
            this.incomingCellCount += entry.residentDelta.incomingCellCount;
            this.outgoingCellCount += entry.residentDelta.outgoingCellCount;

            if (!entry.configured) continue;
            this.regionCount += 1;
            this.plannedCellCount += entry.plannedCellCount;
            if (!entry.enabled) continue;
            this.enabledRegionCount += 1;
            this.activeCellCount += entry.activeCellCount;
            this.residentCellCount += entry.residentCellCount;
            this.visibleCellCount += entry.visibleCellCount;
            this.preloadCellCount += entry.preloadCellCount;
            this.preloadShellCellCount += entry.preloadShellCellCount;
            this.nearCellCount += entry.near.cellCount;
            this.midCellCount += entry.mid.cellCount;
            this.farCellCount += entry.far.cellCount;
            if (entry.hasResident) this.residentRegionCount += 1;
            if (entry.hasVisible) this.visibleRegionCount += 1;
        }

        this.activeRegionCount = this.residentRegionCount;
        this.activeCellCount = this.residentCellCount;
        this.preloadCellCount = this.preloadShellCellCount;
        this.maximumSweptPreloadCellCount = this._estimateMaximumSweptPreloadCellCount();
        this.planeDeltaStable = this.planeStableThisUpdate;
        this.changedThisUpdate = topologyChanged;
        this.profileChangedThisUpdate = profileChanged;
        if (topologyChanged) this.topologyRevision += 1;
        if (profileChanged) this.profileRevision += 1;
        this._initialized = true;
        return this;
    }

    private _resolveRegion(
        entry: WorldWindResolvedRegionLayout,
        config: WorldWindRegionDefinition | null,
    ) {
        const configured = config != null;
        const enabled = config?.enabled === true;
        const profile = normalizeRegionProfile(config?.profile, entry.id);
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
        const topologyChanged = entry.configured !== configured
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
        const profileChanged = entry.profile !== profile;

        entry.configured = configured;
        entry.enabled = enabled;
        entry.profile = profile;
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
        entry.profileChangedThisUpdate = profileChanged;
        if (profileChanged) entry.profileRevision += 1;

        if (!configured) {
            entry.planned.clear(this.grid);
            entry.plannedCellCount = 0;
            this._clearActiveRanges(entry);
            return (topologyChanged ? REGION_TOPOLOGY_CHANGED : 0)
                | (profileChanged ? REGION_PROFILE_CHANGED : 0);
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
            return (topologyChanged ? REGION_TOPOLOGY_CHANGED : 0)
                | (profileChanged ? REGION_PROFILE_CHANGED : 0);
        }

        this._resolveIntersection(entry.planned.cellBounds, this.nearWindow, entry.near);
        this._resolveIntersection(entry.planned.cellBounds, this.midWindow, entry.mid);
        this._resolveIntersection(entry.planned.cellBounds, this.farWindow, entry.far);
        this._resolveIntersection(entry.planned.cellBounds, this.preloadWindow, entry.active);
        entry.activeCellCount = entry.active.cellCount;
        entry.residentCellCount = entry.active.cellCount;
        entry.visibleCellCount = entry.far.cellCount;
        entry.preloadShellCellCount = Math.max(
            0,
            entry.residentCellCount - entry.visibleCellCount,
        );
        entry.preloadCellCount = entry.preloadShellCellCount;
        entry.hasActive = entry.activeCellCount > 0;
        entry.hasResident = entry.residentCellCount > 0;
        entry.hasVisible = entry.visibleCellCount > 0;
        return (topologyChanged ? REGION_TOPOLOGY_CHANGED : 0)
            | (profileChanged ? REGION_PROFILE_CHANGED : 0);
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
        entry.residentCellCount = 0;
        entry.visibleCellCount = 0;
        entry.preloadCellCount = 0;
        entry.preloadShellCellCount = 0;
        entry.hasActive = false;
        entry.hasResident = false;
        entry.hasVisible = false;
    }

    private _estimateMaximumSweptPreloadCellCount() {
        const maximumWindow = this.residency.preload + this.sweptPreloadMaxCells;
        let count = 0;
        for (let index = 0; index < this.regions.length; index++) {
            const region = this.regions[index];
            if (!region.configured || !region.enabled) continue;
            const sizeX = region.coverage === "world_stratum"
                ? maximumWindow
                : Math.min(region.sizeCellsX, maximumWindow);
            const sizeY = Math.min(region.heightCells, maximumWindow);
            const sizeZ = region.coverage === "world_stratum"
                ? maximumWindow
                : Math.min(region.sizeCellsZ, maximumWindow);
            count += sizeX * sizeY * sizeZ;
        }
        return count;
    }
}

export default WorldWindRegionSetLayout;
