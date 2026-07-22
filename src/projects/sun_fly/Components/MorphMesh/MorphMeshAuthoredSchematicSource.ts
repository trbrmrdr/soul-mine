import type {
    WorldAuthoredSchematicChannel,
    WorldAuthoredSchematicQuery,
    WorldAuthoredSchematicSnapshot,
    WorldAuthoredSchematicSource,
    WorldAuthoredSchematicVisitor,
} from "../WorldField/WorldAuthoredSchematicSource";
import type { WorldField } from "../WorldField/WorldField";
import {
    morphMeshTerrainConfigKey,
    type MorphMeshEnvironmentConfig,
} from "./MorphMeshEnvironmentConfig";
import { MORPH_MESH_GUI } from "./MorphMeshGuiMeta";

export const MORPH_MESH_AUTHORED_SCHEMATIC_COLORS = {
    heightLow: "#17354f",
    heightHigh: MORPH_MESH_GUI.accent,
    noiseMaskLow: "#151b24",
    noiseMaskHigh: "#8fdc9a",
    combined: "#7fc9a2",
    combinedEmpty: "#151b24",
} as const;

/** Owner-owned metadata; Map only binds its own channel mask to these ids. */
export const MORPH_MESH_AUTHORED_SCHEMATIC_CHANNELS: readonly WorldAuthoredSchematicChannel[] = [
    {
        id: "height",
        label: "Height",
        description: "Статическая authored-высота WorldField без runtime phase, camera focus и WORLD_SCROLL.",
        color: MORPH_MESH_AUTHORED_SCHEMATIC_COLORS.heightHigh,
        palette: {
            low: MORPH_MESH_AUTHORED_SCHEMATIC_COLORS.heightLow,
            high: MORPH_MESH_AUTHORED_SCHEMATIC_COLORS.heightHigh,
        },
        shape: "area",
        defaultEnabled: true,
        surfaceStackOrder: 0,
    },
    {
        id: "noise_mask",
        label: "Noise / Mask",
        description: "Фактический Ground Height Mask; при выключенном mask источник возвращает нейтральную единицу.",
        color: MORPH_MESH_AUTHORED_SCHEMATIC_COLORS.noiseMaskHigh,
        palette: {
            low: MORPH_MESH_AUTHORED_SCHEMATIC_COLORS.noiseMaskLow,
            high: MORPH_MESH_AUTHORED_SCHEMATIC_COLORS.noiseMaskHigh,
        },
        shape: "area",
        defaultEnabled: true,
        surfaceStackOrder: 1,
    },
    {
        id: "combined",
        label: "Combined",
        description: "Композиция Height × Ground Height Mask. Это режим той же поверхности, а не отдельный stack-slot.",
        color: MORPH_MESH_AUTHORED_SCHEMATIC_COLORS.combined,
        palette: {
            low: MORPH_MESH_AUTHORED_SCHEMATIC_COLORS.heightLow,
            high: MORPH_MESH_AUTHORED_SCHEMATIC_COLORS.combined,
            empty: MORPH_MESH_AUTHORED_SCHEMATIC_COLORS.combinedEmpty,
        },
        shape: "area",
        defaultEnabled: true,
        surfaceStackOrder: 0,
    },
] as const;

export type MorphMeshAuthoredSchematicSourceInput = {
    readonly getWorldField: () => WorldField;
    readonly getEnvironmentConfig: () => Readonly<MorphMeshEnvironmentConfig>;
};

const finite = (value: number) => Number.isFinite(value);

/**
 * Neutral authored projection of Morph surface data. It deliberately ignores
 * production Enable, retained meshes, residency windows, camera and LOD.
 */
export class MorphMeshAuthoredSchematicSource implements WorldAuthoredSchematicSource {
    readonly ownerId = "morph_mesh" as const;
    readonly layerId = "surface" as const;
    readonly channels = MORPH_MESH_AUTHORED_SCHEMATIC_CHANNELS;

    private readonly _snapshot: WorldAuthoredSchematicSnapshot = {
        ownerId: this.ownerId,
        layerId: this.layerId,
        available: true,
        unavailableReason: "",
        authoredRevision: "uninitialized",
    };
    private readonly _datum = {
        id: "",
        channelId: "height",
        kind: "scalar" as const,
        centerX: 0,
        centerY: 0,
        centerZ: 0,
        sizeX: 1,
        sizeZ: 1,
        value: 1,
        surface: true,
    };

    constructor(private readonly _input: MorphMeshAuthoredSchematicSourceInput) {}

    getWorldAuthoredSchematicSnapshot() {
        const field = this._input.getWorldField();
        const environment = this._input.getEnvironmentConfig();
        const material = environment.material;
        const origin = field.origin;
        const cellSize = Number(field.chunkConfig.chunkSize);
        const available = finite(cellSize) && cellSize > 0
            && finite(origin.x) && finite(origin.y) && finite(origin.z);
        const target = this._snapshot as {
            available: boolean;
            unavailableReason: string;
            authoredRevision: string | number;
        };
        target.available = available;
        target.unavailableReason = available
            ? ""
            : "Canonical WorldField authored grid is unavailable";
        const groundMaskRevision = environment.enabled
            && material.alpha_enabled
            && material.alpha_source === "height"
            ? [
                material.alpha_mode,
                material.alpha_height_min_m,
                material.alpha_height_max_m,
                environment.scale.meters_per_unit,
                material.alpha_invert ? 1 : 0,
                material.alpha_strength,
                material.alpha_cutoff,
                material.alpha_softness,
            ].join(":")
            : "off";
        target.authoredRevision = available
            ? [
                "morph-authored-v1",
                origin.x,
                origin.y,
                origin.z,
                cellSize,
                field.amplitude,
                field.frequency,
                morphMeshTerrainConfigKey(environment.enabled ? environment.terrain : null),
                groundMaskRevision,
            ].join("|")
            : "unavailable";
        return this._snapshot;
    }

    forEachWorldAuthoredSchematicDatum(
        query: Readonly<WorldAuthoredSchematicQuery>,
        visitor: WorldAuthoredSchematicVisitor,
    ) {
        if (!this.getWorldAuthoredSchematicSnapshot().available) return;
        const heightEnabled = query.isChannelEnabled("height");
        const maskEnabled = query.isChannelEnabled("noise_mask");
        const combinedEnabled = query.isChannelEnabled("combined");
        const enabledChannelCount = Number(heightEnabled)
            + Number(maskEnabled)
            + Number(combinedEnabled);
        if (enabledChannelCount <= 0) return;

        const limit = Math.max(0, Math.floor(Math.min(
            query.budget.maxTotal,
            query.budget.maxScalars,
        )));
        if (limit <= 0) return;

        const field = this._input.getWorldField();
        const origin = field.origin;
        const cellSize = Math.max(0.0001, Number(query.baseCellSize) || 0.0001);
        const firstCellX = Math.ceil((query.bounds.minX - origin.x) / cellSize - 0.5);
        const lastCellX = Math.floor((query.bounds.maxX - origin.x) / cellSize - 0.5);
        const firstCellZ = Math.ceil((query.bounds.minZ - origin.z) / cellSize - 0.5);
        const lastCellZ = Math.floor((query.bounds.maxZ - origin.z) / cellSize - 0.5);
        if (lastCellX < firstCellX || lastCellZ < firstCellZ) return;

        const columns = lastCellX - firstCellX + 1;
        const rows = lastCellZ - firstCellZ + 1;
        const targetCellCount = Math.max(1, Math.floor(limit / enabledChannelCount));
        const stride = Math.max(1, Math.ceil(Math.sqrt(columns * rows / targetCellCount)));
        const datum = this._datum;
        datum.sizeX = cellSize * 0.92;
        datum.sizeZ = cellSize * 0.92;
        let emitted = 0;

        for (let cellZ = firstCellZ; cellZ <= lastCellZ; cellZ += stride) {
            const centerZ = origin.z + (cellZ + 0.5) * cellSize;
            const fieldZ = centerZ - origin.z;
            for (let cellX = firstCellX; cellX <= lastCellX; cellX += stride) {
                const centerX = origin.x + (cellX + 0.5) * cellSize;
                const fieldX = centerX - origin.x;
                const height = field.sampleStaticHeightField(fieldX, fieldZ);
                const centerY = origin.y + height;
                const mask = maskEnabled || combinedEnabled
                    ? Math.max(0, Math.min(1, field.sampleStaticGroundHeightMaskAtField(fieldX, fieldZ)))
                    : 1;
                datum.centerX = centerX;
                datum.centerY = centerY;
                datum.centerZ = centerZ;

                if (heightEnabled) {
                    datum.id = `height:${cellX}:${cellZ}`;
                    datum.channelId = "height";
                    datum.value = 1;
                    emitted++;
                    if (!visitor(datum) || emitted >= limit) return;
                }
                if (maskEnabled) {
                    datum.id = `noise_mask:${cellX}:${cellZ}`;
                    datum.channelId = "noise_mask";
                    datum.value = mask;
                    emitted++;
                    if (!visitor(datum) || emitted >= limit) return;
                }
                if (combinedEnabled) {
                    datum.id = `combined:${cellX}:${cellZ}`;
                    datum.channelId = "combined";
                    datum.value = mask;
                    emitted++;
                    if (!visitor(datum) || emitted >= limit) return;
                }
            }
        }
    }
}
