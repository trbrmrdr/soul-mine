import type {
    WorldAuthoredSchematicBounds,
    WorldAuthoredSchematicChannel,
    WorldAuthoredSchematicPoint,
    WorldAuthoredSchematicQuery,
    WorldAuthoredSchematicSnapshot,
    WorldAuthoredSchematicSource,
    WorldAuthoredSchematicVisitor,
} from "../WorldField/WorldAuthoredSchematicSource";
import {
    TREE_GROUND_LAYOUT_HARD_CANDIDATE_BUDGET,
    TreeGroundAuthoredLayout,
    type TreeGroundCanonicalSlot,
    type TreeGroundLayoutSamplingPort,
} from "./TreeGroundAuthoredLayout";
import type { TreesAuthoredWorldPort } from "./TreesWorldContext";
import type { WorldVisualLabConfig } from "./WorldVisualLabConfig";

export const TREE_AUTHORED_SCHEMATIC_HARD_POINT_BUDGET = 4096 as const;
export const TREE_AUTHORED_SCHEMATIC_CHANNEL_ID = "trees" as const;

export const TREE_AUTHORED_SCHEMATIC_CHANNELS:
readonly WorldAuthoredSchematicChannel[] = [
    {
        id: TREE_AUTHORED_SCHEMATIC_CHANNEL_ID,
        label: "Trees",
        description: "Детерминированные ground tree slots в authored WorldField cells; Camera, runtime focus, retained records и GLTF не читаются.",
        color: "#4f8a55",
        shape: "point",
        defaultEnabled: true,
    },
] as const;

export type TreeAuthoredSchematicSourceInput = {
    readonly layout: TreeGroundAuthoredLayout;
    readonly world: TreesAuthoredWorldPort;
    readonly getConfig: () => Readonly<WorldVisualLabConfig["trees"]>;
    readonly getSpeciesIds: () => readonly string[];
};

type MutableSnapshot = {
    -readonly [Key in keyof WorldAuthoredSchematicSnapshot]: WorldAuthoredSchematicSnapshot[Key];
};

type MutablePoint = {
    -readonly [Key in keyof WorldAuthoredSchematicPoint]: WorldAuthoredSchematicPoint[Key];
};

type MutableCellRange = {
    firstX: number;
    lastX: number;
    firstZ: number;
    lastZ: number;
    columns: number;
    rows: number;
};

const finitePointBudget = (value: number) => {
    const finite = Math.floor(Number(value));
    return Number.isFinite(finite)
        ? Math.max(0, Math.min(TREE_AUTHORED_SCHEMATIC_HARD_POINT_BUDGET, finite))
        : 0;
};

const finitePositive = (value: number) => (
    Number.isFinite(value) && value > 0
);

const pointInsideXZ = (
    fieldX: number,
    fieldZ: number,
    originX: number,
    originZ: number,
    bounds: Readonly<WorldAuthoredSchematicBounds>,
) => {
    const worldX = originX + fieldX;
    const worldZ = originZ + fieldZ;
    return worldX >= bounds.minX
        && worldX < bounds.maxX
        && worldZ >= bounds.minZ
        && worldZ < bounds.maxZ;
};

/**
 * Bounded owner-side Trees source. Он использует тот же layout, что renderer,
 * но всегда передаёт exclusion=null и static authored samplers.
 */
export class TreeAuthoredSchematicSource implements WorldAuthoredSchematicSource {
    readonly ownerId = "world_visual_lab_trees" as const;
    readonly layerId = "ground" as const;
    readonly channels = TREE_AUTHORED_SCHEMATIC_CHANNELS;

    private readonly _snapshot: WorldAuthoredSchematicSnapshot = {
        ownerId: this.ownerId,
        layerId: this.layerId,
        available: false,
        unavailableReason: "Trees authored world port ещё не проверен",
        authoredRevision: "unavailable",
    };
    private readonly _point: MutablePoint = {
        id: "",
        channelId: TREE_AUTHORED_SCHEMATIC_CHANNEL_ID,
        kind: "point",
        centerX: 0,
        centerY: 0,
        centerZ: 0,
        sizeX: 1,
        sizeY: 1,
        sizeZ: 1,
        glyph: "tree",
        value: 1,
        surface: true,
    };
    private readonly _slot: TreeGroundCanonicalSlot = {
        canonicalId: "",
        numericId: 0,
        chunkX: 0,
        chunkZ: 0,
        slot: 0,
        fieldX: 0,
        fieldZ: 0,
        localHeight: 0,
        density: 0,
        speciesId: "",
        rank: 0,
        yaw: 0,
    };
    private readonly _chunk: {
        chunkX: number;
        chunkZ: number;
        centerX: number;
        centerZ: number;
        size: number;
    } = {
        chunkX: 0,
        chunkZ: 0,
        centerX: 0,
        centerZ: 0,
        size: 1,
    };
    private readonly _documentRange: MutableCellRange = {
        firstX: 0,
        lastX: -1,
        firstZ: 0,
        lastZ: -1,
        columns: 0,
        rows: 0,
    };
    private readonly _detailRange: MutableCellRange = {
        firstX: 0,
        lastX: -1,
        firstZ: 0,
        lastZ: -1,
        columns: 0,
        rows: 0,
    };
    private readonly _speciesIds: string[] = [];
    private readonly _sampling: TreeGroundLayoutSamplingPort = {
        groundMaskContextAvailable: true,
        sampleHeightField: (fieldX, fieldZ) => (
            this._input.world.sampleStaticHeightField(fieldX, fieldZ)
        ),
        sampleGroundHeightMaskAtField: (fieldX, fieldZ) => (
            this._input.world.sampleStaticGroundHeightMaskAtField(fieldX, fieldZ)
        ),
    };

    constructor(private readonly _input: TreeAuthoredSchematicSourceInput) {}

    getWorldAuthoredSchematicSnapshot(): Readonly<WorldAuthoredSchematicSnapshot> {
        const world = this._input.world;
        const snapshot = this._snapshot as MutableSnapshot;
        const finiteOrigin = Number.isFinite(world.originX)
            && Number.isFinite(world.originY)
            && Number.isFinite(world.originZ);
        const validChunkSize = finitePositive(world.canonicalChunkSize);
        snapshot.available = world.available && finiteOrigin && validChunkSize;
        snapshot.unavailableReason = snapshot.available
            ? ""
            : !world.available
                ? world.unavailableReason || "Trees authored world port недоступен"
                : !finiteOrigin
                    ? "Trees authored origin содержит нечисловые координаты"
                    : "Trees canonical chunk size должен быть положительным";
        if (!snapshot.available) {
            snapshot.authoredRevision = [
                "trees-authored:unavailable",
                world.cameraIndependentRevision,
                snapshot.unavailableReason,
            ].join("|");
            return this._snapshot;
        }

        const config = this._input.getConfig();
        const speciesIds = this._resolveSpeciesIds();
        const populationCellCount = this._getPopulationCellCount(config);
        snapshot.authoredRevision = [
            this._input.layout.getCameraIndependentRevision(
                config,
                speciesIds,
                populationCellCount,
                world.cameraIndependentRevision,
            ),
            world.originX,
            world.originY,
            world.originZ,
            world.canonicalChunkSize,
        ].join("|");
        return this._snapshot;
    }

    forEachWorldAuthoredSchematicDatum(
        query: Readonly<WorldAuthoredSchematicQuery>,
        visitor: WorldAuthoredSchematicVisitor,
    ) {
        if (!query.isChannelEnabled(TREE_AUTHORED_SCHEMATIC_CHANNEL_ID)) return;
        if (!this.getWorldAuthoredSchematicSnapshot().available) return;

        const totalLimit = Math.min(
            finitePointBudget(query.budget.maxTotal),
            finitePointBudget(query.budget.maxPoints),
        );
        if (totalLimit <= 0) return;

        const config = this._input.getConfig();
        const speciesIds = this._speciesIds;
        if (speciesIds.length === 0) return;
        const request = {
            config,
            speciesIds,
            populationCellCount: this._getPopulationCellCount(config),
            sampling: this._sampling,
            exclusion: null,
        };
        if (this._input.layout.getCandidateSlotCount(request) <= 0) return;

        const world = this._input.world;
        const chunkSize = world.canonicalChunkSize;
        const documentRange = this._resolveCellRange(query.bounds, this._documentRange);
        if (!documentRange) return;
        const rawDetailRange = this._resolveCellRange(query.detailBounds, this._detailRange);
        const detailRange = rawDetailRange
            ? this._intersectCellRange(rawDetailRange, documentRange)
            : null;

        const detailLimit = detailRange && totalLimit > 1
            ? Math.max(1, Math.floor(totalLimit * 0.75))
            : detailRange ? totalLimit : 0;
        const detailWorkLimit = detailRange
            ? Math.max(1, Math.floor(
                TREE_GROUND_LAYOUT_HARD_CANDIDATE_BUDGET * 0.75,
            ))
            : 0;
        let emitted = 0;
        let checked = 0;
        let accepting = true;
        let detailWorkExhausted = false;

        // Selected page/ring получает полные canonical slots до своей доли budget.
        if (detailRange && detailLimit > 0) {
            for (let cellZ = detailRange.firstZ;
                cellZ <= detailRange.lastZ
                    && accepting
                    && emitted < detailLimit
                    && !detailWorkExhausted;
                cellZ++) {
                for (let cellX = detailRange.firstX;
                    cellX <= detailRange.lastX
                        && accepting
                        && emitted < detailLimit
                        && !detailWorkExhausted;
                    cellX++) {
                    this._setChunk(cellX, cellZ, chunkSize);
                    const remainingWork = detailWorkLimit - checked;
                    if (remainingWork <= 0) {
                        detailWorkExhausted = true;
                        break;
                    }
                    checked += this._input.layout.forEachChunkSlot(
                        this._chunk,
                        request,
                        remainingWork,
                        this._slot,
                        (slot) => {
                            if (!pointInsideXZ(
                                slot.fieldX,
                                slot.fieldZ,
                                world.originX,
                                world.originZ,
                                query.detailBounds,
                            )) return true;
                            this._writePoint(slot, chunkSize, true);
                            emitted++;
                            accepting = visitor(this._point);
                            return accepting && emitted < detailLimit;
                        },
                    );
                }
            }
        }
        if (!accepting || emitted >= totalLimit) return;

        // Overview оставляет по одному первому canonical candidate на sampled cell.
        const overviewLimit = totalLimit - emitted;
        const detailCellCount = detailRange
            ? detailRange.columns * detailRange.rows
            : 0;
        const stride = this._resolveOverviewStride(
            documentRange,
            detailCellCount,
            overviewLimit,
        );
        for (let cellZ = documentRange.firstZ;
            cellZ <= documentRange.lastZ && accepting && emitted < totalLimit;
            cellZ += stride) {
            for (let cellX = documentRange.firstX;
                cellX <= documentRange.lastX && accepting && emitted < totalLimit;
                cellX += stride) {
                if (detailRange && this._cellInsideRange(cellX, cellZ, detailRange)) continue;
                this._setChunk(cellX, cellZ, chunkSize);
                const remainingWork = TREE_GROUND_LAYOUT_HARD_CANDIDATE_BUDGET - checked;
                if (remainingWork <= 0) return;
                checked += this._input.layout.forEachChunkSlot(
                    this._chunk,
                    request,
                    remainingWork,
                    this._slot,
                    (slot) => {
                        if (!pointInsideXZ(
                            slot.fieldX,
                            slot.fieldZ,
                            world.originX,
                            world.originZ,
                            query.bounds,
                        )) return true;
                        this._writePoint(slot, chunkSize, false);
                        emitted++;
                        accepting = visitor(this._point);
                        return false;
                    },
                );
                if (!accepting || emitted >= totalLimit) return;
            }
        }
    }

    private _resolveSpeciesIds() {
        this._speciesIds.length = 0;
        this._input.getSpeciesIds().forEach((id) => {
            if (!this._speciesIds.includes(id)) this._speciesIds.push(id);
        });
        return this._speciesIds;
    }

    private _getPopulationCellCount(config: Readonly<WorldVisualLabConfig["trees"]>) {
        const radius = Math.max(0, Math.floor(config.far_chunks));
        return Math.max(1, (radius * 2 + 1) ** 2);
    }

    private _setChunk(chunkX: number, chunkZ: number, chunkSize: number) {
        const chunk = this._chunk;
        chunk.chunkX = chunkX;
        chunk.chunkZ = chunkZ;
        chunk.centerX = chunkX * chunkSize;
        chunk.centerZ = chunkZ * chunkSize;
        chunk.size = chunkSize;
    }

    private _writePoint(
        slot: Readonly<TreeGroundCanonicalSlot>,
        chunkSize: number,
        detail: boolean,
    ) {
        const world = this._input.world;
        const point = this._point;
        point.id = slot.canonicalId;
        point.centerX = world.originX + slot.fieldX;
        point.centerY = world.originY + slot.localHeight;
        point.centerZ = world.originZ + slot.fieldZ;
        point.sizeX = chunkSize * (detail ? 0.11 : 0.16);
        point.sizeY = chunkSize * (detail ? 0.32 : 0.42);
        point.sizeZ = point.sizeX;
        point.value = 1;
    }

    private _resolveCellRange(
        bounds: Readonly<WorldAuthoredSchematicBounds>,
        target: MutableCellRange,
    ) {
        const world = this._input.world;
        const chunkSize = world.canonicalChunkSize;
        if (!finitePositive(chunkSize)
            || !Number.isFinite(bounds.minX)
            || !Number.isFinite(bounds.maxX)
            || !Number.isFinite(bounds.minZ)
            || !Number.isFinite(bounds.maxZ)
            || bounds.maxX < bounds.minX
            || bounds.maxZ < bounds.minZ) return null;

        // Cell i owns [(i - 0.5)s, (i + 0.5)s); берём все пересекающие bounds cells.
        target.firstX = Math.floor((bounds.minX - world.originX) / chunkSize + 0.5 + 1e-9);
        target.lastX = Math.ceil((bounds.maxX - world.originX) / chunkSize + 0.5 - 1e-9) - 1;
        target.firstZ = Math.floor((bounds.minZ - world.originZ) / chunkSize + 0.5 + 1e-9);
        target.lastZ = Math.ceil((bounds.maxZ - world.originZ) / chunkSize + 0.5 - 1e-9) - 1;
        if (target.lastX < target.firstX || target.lastZ < target.firstZ) return null;
        target.columns = target.lastX - target.firstX + 1;
        target.rows = target.lastZ - target.firstZ + 1;
        return target;
    }

    private _intersectCellRange(
        range: MutableCellRange,
        container: Readonly<MutableCellRange>,
    ) {
        range.firstX = Math.max(range.firstX, container.firstX);
        range.lastX = Math.min(range.lastX, container.lastX);
        range.firstZ = Math.max(range.firstZ, container.firstZ);
        range.lastZ = Math.min(range.lastZ, container.lastZ);
        if (range.lastX < range.firstX || range.lastZ < range.firstZ) return null;
        range.columns = range.lastX - range.firstX + 1;
        range.rows = range.lastZ - range.firstZ + 1;
        return range;
    }

    private _resolveOverviewStride(
        range: Readonly<MutableCellRange>,
        excludedCellCount: number,
        targetCount: number,
    ) {
        const safeTarget = Math.max(1, Math.floor(targetCount));
        const cells = Math.min(
            Number.MAX_SAFE_INTEGER,
            Math.max(0, range.columns * range.rows - excludedCellCount),
        );
        return Math.max(1, Math.ceil(Math.sqrt(cells / safeTarget)));
    }

    private _cellInsideRange(
        cellX: number,
        cellZ: number,
        range: Readonly<MutableCellRange>,
    ) {
        return cellX >= range.firstX
            && cellX <= range.lastX
            && cellZ >= range.firstZ
            && cellZ <= range.lastZ;
    }
}
