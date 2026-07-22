import { Vector3 } from "three";

import type {
    WorldAuthoredSchematicChannel,
    WorldAuthoredSchematicQuery,
    WorldAuthoredSchematicSnapshot,
    WorldAuthoredSchematicSource,
    WorldAuthoredSchematicVisitor,
    WorldAuthoredSchematicVolume,
} from "../WorldField/WorldAuthoredSchematicSource";
import type { IslandField } from "./IslandField";
import { islandFieldGenerationStateKey } from "./IslandFieldConfig";
import { ISLAND_FIELD_GUI } from "./IslandFieldGuiMeta";
import { forEachIslandFieldPreviewVolume } from "./IslandFieldWorldLayerAdapter";

export const ISLAND_FIELD_AUTHORED_OWNER_ID = "island_field" as const;
export const ISLAND_FIELD_AUTHORED_LAYER_ID = "islands" as const;
export const ISLAND_FIELD_AUTHORED_VOLUMES_CHANNEL_ID = "volumes" as const;

export const ISLAND_FIELD_AUTHORED_SCHEMATIC_CHANNELS: readonly WorldAuthoredSchematicChannel[] = [
    {
        id: ISLAND_FIELD_AUTHORED_VOLUMES_CHANNEL_ID,
        label: "Island Volumes",
        description: "Детерминированные authored XYZ-объёмы IslandField без production residency и обхода records.",
        color: ISLAND_FIELD_GUI.accent,
        shape: "volume",
        defaultEnabled: true,
    },
] as const;

type MutableSnapshot = {
    -readonly [Key in keyof WorldAuthoredSchematicSnapshot]: WorldAuthoredSchematicSnapshot[Key];
};

type MutableVolume = {
    -readonly [Key in keyof WorldAuthoredSchematicVolume]: WorldAuthoredSchematicVolume[Key];
};

const finiteBudget = (value: number) => (
    Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0
);

/**
 * Owner-owned authored source IslandField. Он повторно использует production
 * hash/shape-функции, но не читает retained records, focus, frustum или LOD.
 */
export class IslandFieldAuthoredSchematicSource implements WorldAuthoredSchematicSource {
    readonly ownerId = ISLAND_FIELD_AUTHORED_OWNER_ID;
    readonly layerId = ISLAND_FIELD_AUTHORED_LAYER_ID;
    readonly channels = ISLAND_FIELD_AUTHORED_SCHEMATIC_CHANNELS;

    private readonly _authoredRoot = new Vector3();
    private readonly _snapshot: WorldAuthoredSchematicSnapshot = {
        ownerId: ISLAND_FIELD_AUTHORED_OWNER_ID,
        layerId: ISLAND_FIELD_AUTHORED_LAYER_ID,
        available: false,
        unavailableReason: "Размер базовой авторской ячейки IslandField недоступен.",
        authoredRevision: "unavailable",
    };
    private readonly _volume: WorldAuthoredSchematicVolume = {
        id: "",
        channelId: ISLAND_FIELD_AUTHORED_VOLUMES_CHANNEL_ID,
        kind: "volume",
        centerX: 0,
        centerY: 0,
        centerZ: 0,
        sizeX: 0,
        sizeY: 0,
        sizeZ: 0,
        shape: "ellipsoid",
    };

    constructor(private readonly _source: IslandField) {}

    getWorldAuthoredSchematicSnapshot(): Readonly<WorldAuthoredSchematicSnapshot> {
        const snapshot = this._snapshot as MutableSnapshot;
        const cellSize = this._source.getCellSize();
        this._source.getAuthoredWorldRootPosition(this._authoredRoot);
        const cellAvailable = Number.isFinite(cellSize) && cellSize > 0;
        const rootAvailable = [
            this._authoredRoot.x,
            this._authoredRoot.y,
            this._authoredRoot.z,
        ].every(Number.isFinite);
        snapshot.available = cellAvailable && rootAvailable;
        snapshot.unavailableReason = !cellAvailable
            ? "Размер базовой авторской ячейки IslandField недоступен."
            : !rootAvailable
                ? "Авторская точка отсчёта IslandField содержит нечисловые координаты."
                : "";
        snapshot.authoredRevision = snapshot.available
            ? [
                islandFieldGenerationStateKey(this._source.config),
                `cell=${cellSize}`,
                `origin=${this._authoredRoot.x},${this._authoredRoot.y},${this._authoredRoot.z}`,
            ].join("|")
            : `unavailable|${snapshot.unavailableReason}`;
        return this._snapshot;
    }

    forEachWorldAuthoredSchematicDatum(
        query: Readonly<WorldAuthoredSchematicQuery>,
        visitor: WorldAuthoredSchematicVisitor,
    ) {
        if (!query.isChannelEnabled(ISLAND_FIELD_AUTHORED_VOLUMES_CHANNEL_ID)) return;
        const limit = Math.min(
            finiteBudget(query.budget.maxTotal),
            finiteBudget(query.budget.maxVolumes),
        );
        if (limit <= 0 || !this.getWorldAuthoredSchematicSnapshot().available) return;

        const bounds = query.bounds;
        const volume = this._volume as MutableVolume;
        let emitted = 0;
        forEachIslandFieldPreviewVolume(
            this._source,
            bounds.minX,
            bounds.minY,
            bounds.minZ,
            bounds.maxX,
            bounds.maxY,
            bounds.maxZ,
            (preview) => {
                volume.id = preview.id;
                volume.centerX = preview.centerX;
                volume.centerY = preview.centerY;
                volume.centerZ = preview.centerZ;
                volume.sizeX = preview.sizeX;
                volume.sizeY = preview.sizeY;
                volume.sizeZ = preview.sizeZ;
                emitted++;
                return visitor(this._volume) && emitted < limit;
            },
        );
    }
}
