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
        description: "Детерминированная authored Grass Density в canonical WorldField cells; production records и camera tiles не читаются.",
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

        const density = this._getConfig().tree.camera_tiles.density_map;
        const cellSize = Math.max(0.0001, Number(world.getChunkWorldSize()) || 0.0001);
        const period = Math.max(0, Number(world.getWorldPeriod()) || 0);
        target.available = true;
        target.unavailableReason = "";
        target.authoredRevision = [
            "grass-authored-v1",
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
        ].join("|");
        return this._snapshot;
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

        const config = this._getConfig().tree.camera_tiles.density_map;
        const origin = field.origin;
        const cellSize = Math.max(0.0001, Number(query.baseCellSize) || 0.0001);
        const firstCellX = Math.ceil((query.bounds.minX - origin.x) / cellSize - 0.5);
        const lastCellX = Math.floor((query.bounds.maxX - origin.x) / cellSize - 0.5);
        const firstCellZ = Math.ceil((query.bounds.minZ - origin.z) / cellSize - 0.5);
        const lastCellZ = Math.floor((query.bounds.maxZ - origin.z) / cellSize - 0.5);
        if (lastCellX < firstCellX || lastCellZ < firstCellZ) return;

        const columns = lastCellX - firstCellX + 1;
        const rows = lastCellZ - firstCellZ + 1;
        const stride = Math.max(1, Math.ceil(Math.sqrt(columns * rows / limit)));
        const densityCellSize = Math.max(0.0001, Number(world.getChunkWorldSize()) || cellSize);
        const period = Math.max(0, Number(world.getWorldPeriod()) || 0);
        const datum = this._datum;
        datum.sizeX = cellSize * 0.86;
        datum.sizeZ = cellSize * 0.86;
        datum.centerY = origin.y;
        let sampled = 0;
        let emitted = 0;

        for (let cellZ = firstCellZ; cellZ <= lastCellZ; cellZ += stride) {
            const centerZ = origin.z + (cellZ + 0.5) * cellSize;
            const fieldZ = centerZ - origin.z;
            for (let cellX = firstCellX; cellX <= lastCellX; cellX += stride) {
                if (sampled >= limit) return;
                sampled++;
                const centerX = origin.x + (cellX + 0.5) * cellSize;
                const fieldX = centerX - origin.x;
                const density = Math.max(0, Math.min(1, sampleGrassDensityMap(
                    fieldX,
                    fieldZ,
                    densityCellSize,
                    config,
                    period,
                )));
                if (density <= 0.001) continue;
                datum.id = `density:${cellX}:${cellZ}`;
                datum.centerX = centerX;
                datum.centerZ = centerZ;
                datum.value = density;
                emitted++;
                if (!visitor(datum) || emitted >= limit) return;
            }
        }
    }
}
