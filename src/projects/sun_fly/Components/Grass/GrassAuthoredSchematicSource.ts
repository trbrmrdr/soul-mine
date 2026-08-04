import type {
    WorldAuthoredSchematicChannel,
    WorldAuthoredSchematicQuery,
    WorldAuthoredSchematicSnapshot,
    WorldAuthoredSchematicSource,
    WorldAuthoredSchematicVisitor,
} from "../WorldField/WorldAuthoredSchematicSource";
import type { GrassConfigRoot } from "./GrassConfig";
import { sampleGrassDensityMap } from "./GrassDensityMap";
import { GRASS_VISUAL_TOKENS } from "./GrassVisualTokens";
import type { GrassWorldContext } from "./GrassWorldContext";

export const GRASS_AUTHORED_SCHEMATIC_COLORS = {
    density: GRASS_VISUAL_TOKENS.accent,
} as const;

export const GRASS_AUTHORED_SCHEMATIC_CHANNELS: readonly WorldAuthoredSchematicChannel[] = [
    {
        id: "density",
        label: "Density",
        description: "Детерминированная authored Grass Density × Ground Height Mask в canonical WorldField cells; production records и camera tiles не читаются.",
        color: GRASS_AUTHORED_SCHEMATIC_COLORS.density,
        shape: "area",
        defaultEnabled: true,
        surfaceStackOrder: 2,
    },
] as const;

/**
 * Owner-side authored density source. The attached context supplies only the
 * canonical origin/cell scale; production Enable and residency are irrelevant.
 */
export class GrassAuthoredSchematicSource implements WorldAuthoredSchematicSource {
    readonly ownerId = "grass" as const;
    readonly layerId = "ground_tiles" as const;
    readonly channels = GRASS_AUTHORED_SCHEMATIC_CHANNELS;

    private _world: GrassWorldContext | null = null;
    private readonly _snapshot: WorldAuthoredSchematicSnapshot = {
        ownerId: this.ownerId,
        layerId: this.layerId,
        available: false,
        unavailableReason: "Grass authored world context has not been attached",
        authoredRevision: "unavailable",
    };
    private readonly _datum = {
        id: "",
        channelId: "density",
        kind: "scalar" as const,
        centerX: 0,
        centerY: 0,
        centerZ: 0,
        sizeX: 1,
        sizeZ: 1,
        value: 1,
        surface: true,
    };

    constructor(private readonly _getConfig: () => Readonly<GrassConfigRoot>) {}

    /** Composition input only; no update loop or mirror config is created. */
    setWorldContext(world: GrassWorldContext) {
        this._world = world;
    }

    getWorldAuthoredSchematicSnapshot() {
        const world = this._world;
        const field = world?.worldField ?? null;
        const target = this._snapshot as {
            available: boolean;
            unavailableReason: string;
            authoredRevision: string | number;
        };
        if (!world || !field) {
            target.available = false;
            target.unavailableReason = "Canonical WorldField authored transform is unavailable for Grass";
            target.authoredRevision = "unavailable";
            return this._snapshot;
        }

        const cameraTiles = this._getConfig().tree.camera_tiles;
        const density = cameraTiles.density_map;
        const cellSize = Math.max(0.0001, Number(world.getChunkWorldSize()) || 0.0001);
        const period = Math.max(
            0,
            Number(world.getAuthoredWorldPeriod?.() ?? world.getWorldPeriod()) || 0,
        );
        target.available = true;
        target.unavailableReason = "";
        target.authoredRevision = [
            "grass-authored-v2",
            field.origin.x,
            field.origin.y,
            field.origin.z,
            cellSize,
            period,
            density.enabled ? 1 : 0,
            density.scale_ch,
            density.coverage,
            density.softness,
            density.seed,
            density.samples_per_chunk,
            cameraTiles.ground_mask.mode,
            cameraTiles.ground_mask.mode === "off"
                ? "-"
                : world.getAuthoredGroundHeightMaskKey?.()
                    ?? world.getGroundHeightMaskKey(),
        ].join("|");
        return this._snapshot;
    }

    sampleDensityAtField(fieldX: number, fieldZ: number, chunkWorld: number) {
        const world = this._world;
        if (!world?.worldField) return 0;
        const cameraTiles = this._getConfig().tree.camera_tiles;
        return this._sampleEffectiveDensity(
            world,
            fieldX,
            fieldZ,
            Math.max(0.0001, Number(chunkWorld) || world.getChunkWorldSize()),
            cameraTiles.density_map,
            Math.max(
                0,
                Number(world.getAuthoredWorldPeriod?.() ?? world.getWorldPeriod()) || 0,
            ),
            cameraTiles.ground_mask.mode,
        );
    }

    forEachWorldAuthoredSchematicDatum(
        query: Readonly<WorldAuthoredSchematicQuery>,
        visitor: WorldAuthoredSchematicVisitor,
    ) {
        if (!query.isChannelEnabled("density")) return;
        if (!this.getWorldAuthoredSchematicSnapshot().available) return;
        const world = this._world;
        const field = world?.worldField ?? null;
        if (!world || !field) return;

        const limit = Math.max(0, Math.floor(Math.min(
            query.budget.maxTotal,
            query.budget.maxScalars,
        )));
        if (limit <= 0) return;

        const cameraTiles = this._getConfig().tree.camera_tiles;
        const config = cameraTiles.density_map;
        const groundMaskMode = cameraTiles.ground_mask.mode;
        const origin = field.origin;
        const cellSize = Math.max(0.0001, Number(query.baseCellSize) || 0.0001);
        const firstCellX = Math.ceil((query.bounds.minX - origin.x) / cellSize - 0.5);
        const lastCellX = Math.floor((query.bounds.maxX - origin.x) / cellSize - 0.5);
        const firstCellZ = Math.ceil((query.bounds.minZ - origin.z) / cellSize - 0.5);
        const lastCellZ = Math.floor((query.bounds.maxZ - origin.z) / cellSize - 0.5);
        if (lastCellX < firstCellX || lastCellZ < firstCellZ) return;

        const columns = lastCellX - firstCellX + 1;
        const rows = lastCellZ - firstCellZ + 1;
        const baseCellCount = columns * rows;
        const stride = Math.max(1, Math.ceil(Math.sqrt(baseCellCount / limit)));
        const sampledColumns = Math.ceil(columns / stride);
        const sampledRows = Math.ceil(rows / stride);
        const sampledCellCount = Math.max(1, sampledColumns * sampledRows);
        const desiredSubdivision = Math.max(1, Math.min(
            4,
            Math.floor(Number(config.samples_per_chunk) || 1),
        ));
        const budgetSubdivision = Math.max(
            1,
            Math.floor(Math.sqrt(limit / sampledCellCount)),
        );
        const subdivision = Math.min(desiredSubdivision, budgetSubdivision);
        const subCellSize = cellSize / subdivision;
        const densityCellSize = Math.max(0.0001, Number(world.getChunkWorldSize()) || cellSize);
        const period = Math.max(
            0,
            Number(world.getAuthoredWorldPeriod?.() ?? world.getWorldPeriod()) || 0,
        );
        const datum = this._datum;
        datum.sizeX = subCellSize;
        datum.sizeZ = subCellSize;
        datum.centerY = origin.y;
        let sampled = 0;
        let emitted = 0;

        for (let cellZ = firstCellZ; cellZ <= lastCellZ; cellZ += stride) {
            for (let cellX = firstCellX; cellX <= lastCellX; cellX += stride) {
                for (let subZ = 0; subZ < subdivision; subZ++) {
                    const centerZ = origin.z
                        + cellZ * cellSize
                        + (subZ + 0.5) * subCellSize;
                    const fieldZ = centerZ - origin.z;
                    for (let subX = 0; subX < subdivision; subX++) {
                        if (sampled >= limit) return;
                        sampled++;
                        const centerX = origin.x
                            + cellX * cellSize
                            + (subX + 0.5) * subCellSize;
                        const fieldX = centerX - origin.x;
                        const density = this._sampleEffectiveDensity(
                            world,
                            fieldX,
                            fieldZ,
                            densityCellSize,
                            config,
                            period,
                            groundMaskMode,
                        );
                        if (density <= 0.001) continue;
                        datum.id = `density:${cellX}:${cellZ}:${subX}:${subZ}:${subdivision}`;
                        datum.centerX = centerX;
                        datum.centerZ = centerZ;
                        datum.value = density;
                        emitted++;
                        if (!visitor(datum) || emitted >= limit) return;
                    }
                }
            }
        }
    }

    private _sampleEffectiveDensity(
        world: GrassWorldContext,
        fieldX: number,
        fieldZ: number,
        chunkWorld: number,
        config: GrassConfigRoot["tree"]["camera_tiles"]["density_map"],
        worldPeriod: number,
        groundMaskMode: GrassConfigRoot["tree"]["camera_tiles"]["ground_mask"]["mode"],
    ) {
        const ownDensity = sampleGrassDensityMap(
            fieldX,
            fieldZ,
            chunkWorld,
            config,
            worldPeriod,
        );
        if (groundMaskMode === "off") return ownDensity;
        const groundDensity = Math.max(
            0,
            Math.min(
                1,
                world.sampleAuthoredGroundHeightMaskAtField?.(fieldX, fieldZ)
                    ?? world.sampleGroundHeightMaskAtField(fieldX, fieldZ),
            ),
        );
        return groundMaskMode === "replace"
            ? groundDensity
            : ownDensity * groundDensity;
    }
}
