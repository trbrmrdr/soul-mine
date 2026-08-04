import type {
    WorldAuthoredSchematicChannel,
    WorldAuthoredSchematicPoint,
    WorldAuthoredSchematicQuery,
    WorldAuthoredSchematicSnapshot,
    WorldAuthoredSchematicSource,
    WorldAuthoredSchematicVisitor,
} from "../WorldField/WorldAuthoredSchematicSource";
import {
    forEachMorphMeshEnvironmentScatterCellSample,
    getMorphMeshEnvironmentScatterCellSamplerKey,
    hasMorphMeshEnvironmentScatterPopulation,
    type MorphMeshEnvironmentScatterCell,
    type MorphMeshEnvironmentScatterCellSample,
    type MorphMeshEnvironmentScatterSurfaceSampler,
} from "./MorphMeshEnvironmentScatterCellSampler";
import type { MorphMeshEnvironmentConfig } from "./MorphMeshEnvironmentConfig";
import { morphMeshTerrainConfigKey } from "./MorphMeshEnvironmentConfig";
import { MORPH_MESH_SCATTER_GUI } from "./MorphMeshGuiMeta";

export const MORPH_MESH_ENVIRONMENT_SCATTER_AUTHORED_CHANNEL_ID = "objects" as const;
export const MORPH_MESH_ENVIRONMENT_SCATTER_AUTHORED_HARD_POINT_BUDGET = 4096;
export const MORPH_MESH_ENVIRONMENT_SCATTER_AUTHORED_HARD_CANDIDATE_BUDGET = 65536;

/** Один owner-channel; presentation slot остаётся ответственностью Map. */
export const MORPH_MESH_ENVIRONMENT_SCATTER_AUTHORED_CHANNELS:
readonly WorldAuthoredSchematicChannel[] = [
    {
        id: MORPH_MESH_ENVIRONMENT_SCATTER_AUTHORED_CHANNEL_ID,
        label: "Objects",
        description: "Canonical authored rock/scrub/cover slots из production scatter sampler; Camera и retained records не читаются.",
        color: MORPH_MESH_SCATTER_GUI.accent,
        shape: "point",
        defaultEnabled: true,
    },
] as const;

/** Минимальный static WorldField port; runtime window/Camera в него не входят. */
export type MorphMeshEnvironmentScatterAuthoredWorld = {
    readonly origin: { readonly x: number; readonly y: number; readonly z: number };
    readonly chunkConfig: { readonly chunkSize: number };
    readonly amplitude: number;
    readonly frequency: number;
    sampleStaticHeightField(fieldX: number, fieldZ: number): number;
    sampleStaticGroundHeightMaskAtField(fieldX: number, fieldZ: number): number;
    getGroundHeightMaskKey(): string;
    getAuthoredGroundHeightMaskKey?(): string;
};

export type MorphMeshEnvironmentScatterAuthoredSchematicSourceInput = {
    readonly getWorldField: () => MorphMeshEnvironmentScatterAuthoredWorld | null;
    readonly getEnvironmentConfig: () => Readonly<MorphMeshEnvironmentConfig>;
};

type MutableSnapshot = {
    -readonly [Key in keyof WorldAuthoredSchematicSnapshot]: WorldAuthoredSchematicSnapshot[Key];
};

type MutablePoint = {
    -readonly [Key in keyof WorldAuthoredSchematicPoint]: WorldAuthoredSchematicPoint[Key];
};

type CellRange = {
    firstX: number;
    lastX: number;
    firstZ: number;
    lastZ: number;
};

const finiteBudget = (value: number, hardLimit: number) => {
    const normalized = Math.floor(Number(value));
    return Number.isFinite(normalized)
        ? Math.max(0, Math.min(hardLimit, normalized))
        : 0;
};

const resolveCellRange = (
    bounds: Readonly<WorldAuthoredSchematicQuery["bounds"]>,
    originX: number,
    originZ: number,
    cellSize: number,
): CellRange | null => {
    if (!Number.isFinite(bounds.minX)
        || !Number.isFinite(bounds.maxX)
        || !Number.isFinite(bounds.minZ)
        || !Number.isFinite(bounds.maxZ)
        || !Number.isFinite(originX)
        || !Number.isFinite(originZ)
        || !Number.isFinite(cellSize)
        || cellSize <= 0) return null;
    if (!(bounds.maxX > bounds.minX) || !(bounds.maxZ > bounds.minZ)) return null;
    // Cell i owns [(i - 0.5) * size, (i + 0.5) * size). Query bounds follow
    // the same half-open WorldMap document contract.
    const firstX = Math.floor((bounds.minX - originX) / cellSize + 0.5 + 1e-9);
    const lastX = Math.ceil((bounds.maxX - originX) / cellSize + 0.5 - 1e-9) - 1;
    const firstZ = Math.floor((bounds.minZ - originZ) / cellSize + 0.5 + 1e-9);
    const lastZ = Math.ceil((bounds.maxZ - originZ) / cellSize + 0.5 - 1e-9) - 1;
    if (lastX < firstX || lastZ < firstZ) return null;
    return { firstX, lastX, firstZ, lastZ };
};

const intersectCellRanges = (a: CellRange, b: CellRange): CellRange | null => {
    const range = {
        firstX: Math.max(a.firstX, b.firstX),
        lastX: Math.min(a.lastX, b.lastX),
        firstZ: Math.max(a.firstZ, b.firstZ),
        lastZ: Math.min(a.lastZ, b.lastZ),
    };
    return range.lastX >= range.firstX && range.lastZ >= range.firstZ
        ? range
        : null;
};

const rangeCellCount = (range: CellRange | null) => range
    ? (range.lastX - range.firstX + 1) * (range.lastZ - range.firstZ + 1)
    : 0;

const containsCell = (range: CellRange | null, cellX: number, cellZ: number) => !!range
    && cellX >= range.firstX
    && cellX <= range.lastX
    && cellZ >= range.firstZ
    && cellZ <= range.lastZ;

const getPointGlyph = (sample: Readonly<MorphMeshEnvironmentScatterCellSample>) => (
    sample.kind === "scrub" ? "shrub" : sample.kind
) as "rock" | "shrub" | "cover";

/**
 * Asset-free Objects authored catalog. Source хранит только scratch views и не
 * создаёт renderer, records, textures, materials или consumer-owned state.
 */
export class MorphMeshEnvironmentScatterAuthoredSchematicSource
implements WorldAuthoredSchematicSource {
    readonly ownerId = "morph_mesh" as const;
    readonly layerId = "environment_scatter" as const;
    readonly channels = MORPH_MESH_ENVIRONMENT_SCATTER_AUTHORED_CHANNELS;

    private readonly _snapshot: WorldAuthoredSchematicSnapshot = {
        ownerId: this.ownerId,
        layerId: this.layerId,
        available: false,
        unavailableReason: "Canonical MorphMesh authored WorldField ещё не подключён",
        authoredRevision: "unavailable",
    };
    private readonly _point: MutablePoint = {
        id: "",
        channelId: MORPH_MESH_ENVIRONMENT_SCATTER_AUTHORED_CHANNEL_ID,
        kind: "point",
        centerX: 0,
        centerY: 0,
        centerZ: 0,
        sizeX: 1,
        sizeY: 1,
        sizeZ: 1,
        glyph: "point",
        value: 1,
        surface: true,
    };
    private readonly _cell: MorphMeshEnvironmentScatterCell = {
        chunkX: 0,
        chunkZ: 0,
        centerX: 0,
        centerZ: 0,
        size: 1,
    };

    constructor(
        private readonly _input: MorphMeshEnvironmentScatterAuthoredSchematicSourceInput,
    ) {}

    getWorldAuthoredSchematicSnapshot(): Readonly<WorldAuthoredSchematicSnapshot> {
        const field = this._input.getWorldField();
        const snapshot = this._snapshot as MutableSnapshot;
        if (!field) {
            snapshot.available = false;
            snapshot.unavailableReason = "Canonical MorphMesh authored WorldField не подключён";
            snapshot.authoredRevision = "unavailable:no-world-field";
            return this._snapshot;
        }

        const origin = field.origin;
        const cellSize = Number(field.chunkConfig.chunkSize);
        const available = Number.isFinite(cellSize)
            && cellSize > 0
            && Number.isFinite(origin.x)
            && Number.isFinite(origin.y)
            && Number.isFinite(origin.z);
        snapshot.available = available;
        snapshot.unavailableReason = available
            ? ""
            : "Canonical MorphMesh authored grid содержит нечисловой origin или base cell size";
        if (!available) {
            snapshot.authoredRevision = "unavailable:invalid-authored-grid";
            return this._snapshot;
        }

        const environment = this._input.getEnvironmentConfig();
        snapshot.authoredRevision = [
            "morph-objects-authored-v1",
            origin.x,
            origin.y,
            origin.z,
            cellSize,
            field.amplitude,
            field.frequency,
            morphMeshTerrainConfigKey(environment.enabled ? environment.terrain : null),
            field.getAuthoredGroundHeightMaskKey?.() ?? field.getGroundHeightMaskKey(),
            getMorphMeshEnvironmentScatterCellSamplerKey(environment),
        ].join("|");
        return this._snapshot;
    }

    forEachWorldAuthoredSchematicDatum(
        query: Readonly<WorldAuthoredSchematicQuery>,
        visitor: WorldAuthoredSchematicVisitor,
    ) {
        // Channel gate идёт раньше snapshot/static samplers: Objects D Off имеет нулевую стоимость.
        if (!query.isChannelEnabled(MORPH_MESH_ENVIRONMENT_SCATTER_AUTHORED_CHANNEL_ID)) return;
        if (!this.getWorldAuthoredSchematicSnapshot().available) return;

        const pointLimit = Math.min(
            finiteBudget(query.budget.maxTotal, MORPH_MESH_ENVIRONMENT_SCATTER_AUTHORED_HARD_POINT_BUDGET),
            finiteBudget(query.budget.maxPoints, MORPH_MESH_ENVIRONMENT_SCATTER_AUTHORED_HARD_POINT_BUDGET),
        );
        const cellSize = Number(query.baseCellSize);
        if (pointLimit <= 0 || !Number.isFinite(cellSize) || cellSize <= 0) return;

        const field = this._input.getWorldField();
        if (!field) return;
        const environment = this._input.getEnvironmentConfig();
        if (!hasMorphMeshEnvironmentScatterPopulation(environment)) return;
        const origin = field.origin;
        const documentRange = resolveCellRange(query.bounds, origin.x, origin.z, cellSize);
        if (!documentRange) return;
        const rawDetailRange = resolveCellRange(query.detailBounds, origin.x, origin.z, cellSize);
        const detailRange = rawDetailRange
            ? intersectCellRanges(documentRange, rawDetailRange)
            : null;
        const detailCellCount = rangeCellCount(detailRange);
        const totalCellCount = rangeCellCount(documentRange);
        const overviewCellCount = Math.max(0, totalCellCount - detailCellCount);
        const detailPointLimit = detailCellCount > 0
            ? overviewCellCount > 0
                ? Math.max(1, Math.floor(pointLimit * 0.75))
                : pointLimit
            : 0;
        const detailCandidateLimit = detailCellCount > 0
            ? overviewCellCount > 0
                ? Math.max(1, Math.floor(
                    MORPH_MESH_ENVIRONMENT_SCATTER_AUTHORED_HARD_CANDIDATE_BUDGET * 0.75,
                ))
                : MORPH_MESH_ENVIRONMENT_SCATTER_AUTHORED_HARD_CANDIDATE_BUDGET
            : 0;
        const surface: MorphMeshEnvironmentScatterSurfaceSampler = {
            sampleHeight: (fieldX, fieldZ) => field.sampleStaticHeightField(fieldX, fieldZ),
            sampleGroundMask: (fieldX, fieldZ) => (
                field.sampleStaticGroundHeightMaskAtField(fieldX, fieldZ)
            ),
        };
        const mutableCell = this._cell as {
            chunkX: number;
            chunkZ: number;
            centerX: number;
            centerZ: number;
            size: number;
        };
        mutableCell.size = cellSize;
        const point = this._point;
        let emitted = 0;
        let testedCandidates = 0;
        let accepting = true;

        const sampleCell = (
            cellX: number,
            cellZ: number,
            maxPointsFromCell: number,
            candidateLimit: number,
        ) => {
            if (!accepting || emitted >= pointLimit || maxPointsFromCell <= 0) return;
            mutableCell.chunkX = cellX;
            mutableCell.chunkZ = cellZ;
            mutableCell.centerX = cellX * cellSize;
            mutableCell.centerZ = cellZ * cellSize;
            let emittedFromCell = 0;
            const result = forEachMorphMeshEnvironmentScatterCellSample(
                this._cell,
                environment,
                surface,
                (sample) => {
                    point.id = sample.id;
                    point.centerX = origin.x + sample.fieldX;
                    point.centerY = origin.y + sample.fieldY;
                    point.centerZ = origin.z + sample.fieldZ;
                    point.sizeX = Math.max(cellSize * 0.025, Math.abs(sample.scaleX));
                    point.sizeY = Math.max(cellSize * 0.025, Math.abs(sample.scaleY));
                    point.sizeZ = Math.max(cellSize * 0.025, Math.abs(sample.scaleZ));
                    point.glyph = getPointGlyph(sample);
                    emitted++;
                    emittedFromCell++;
                    accepting = visitor(point);
                    return accepting
                        && emitted < pointLimit
                        && emittedFromCell < maxPointsFromCell;
                },
                Math.max(0, candidateLimit),
            );
            testedCandidates += result.testedCandidates;
        };

        if (detailRange && detailPointLimit > 0) {
            for (let cellZ = detailRange.firstZ; cellZ <= detailRange.lastZ; cellZ++) {
                for (let cellX = detailRange.firstX; cellX <= detailRange.lastX; cellX++) {
                    const remainingDetailPoints = detailPointLimit - emitted;
                    const remainingDetailCandidates = detailCandidateLimit - testedCandidates;
                    if (!accepting || remainingDetailPoints <= 0 || remainingDetailCandidates <= 0) break;
                    sampleCell(
                        cellX,
                        cellZ,
                        remainingDetailPoints,
                        remainingDetailCandidates,
                    );
                }
                if (!accepting || emitted >= detailPointLimit || testedCandidates >= detailCandidateLimit) break;
            }
        }
        if (!accepting || emitted >= pointLimit) return;

        const overviewPointLimit = pointLimit - emitted;
        const overviewCandidateLimit = MORPH_MESH_ENVIRONMENT_SCATTER_AUTHORED_HARD_CANDIDATE_BUDGET
            - testedCandidates;
        if (overviewPointLimit <= 0 || overviewCandidateLimit <= 0) return;
        if (overviewCellCount <= 0) return;
        const stride = Math.max(1, Math.ceil(Math.sqrt(overviewCellCount / overviewPointLimit)));

        for (let cellZ = documentRange.firstZ; cellZ <= documentRange.lastZ; cellZ += stride) {
            for (let cellX = documentRange.firstX; cellX <= documentRange.lastX; cellX += stride) {
                if (containsCell(detailRange, cellX, cellZ)) continue;
                const remainingCandidates = MORPH_MESH_ENVIRONMENT_SCATTER_AUTHORED_HARD_CANDIDATE_BUDGET
                    - testedCandidates;
                if (!accepting || emitted >= pointLimit || remainingCandidates <= 0) return;
                // Overview получает максимум один стабильный accepted glyph на cell.
                sampleCell(cellX, cellZ, 1, remainingCandidates);
            }
        }
    }
}
