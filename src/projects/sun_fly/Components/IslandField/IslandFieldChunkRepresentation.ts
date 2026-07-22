import type {
    ChunkRepresentationProvider,
    ChunkRepresentationSnapshot,
    ChunkRepresentationStage,
} from "../WorldField/ChunkRepresentation";

export const ISLAND_FIELD_CHUNK_REPRESENTATION_SCHEMA_VERSION = 1 as const;
export const ISLAND_FIELD_MAX_SUPPORTED_LOD_COUNT = 3 as const;
export const ISLAND_FIELD_MAX_SUPPORTED_LOD_INDEX = 2 as const;

/**
 * Статическая декларация реально существующих представлений IslandField.
 * Force/preview LOD не является capability владельца: режим всегда `auto`,
 * per-tier shell resolution остаётся canonical LOD-политикой в config.residency.
 */
export const ISLAND_FIELD_CHUNK_REPRESENTATION_STAGES: readonly ChunkRepresentationStage[] = [
    {
        id: "production",
        title: "Closed island shells",
        evidence: "Top/side/bottom shell meshes with camera-frustum allocation",
        usesProductionCarrier: true,
        pbrPolicy: "optional",
    },
    {
        id: "simplified",
        title: "Reduced shell resolution",
        evidence: "The same records with Mid/Far per-tier shell resolutions",
        usesProductionCarrier: true,
        pbrPolicy: "optional",
    },
    {
        id: "schematic",
        title: "Bounds ellipsoid gizmo",
        evidence: "getIslandFieldSurfaceBounds samples records without geometry",
        usesProductionCarrier: false,
        pbrPolicy: "never",
    },
] as const;

export type IslandFieldChunkRepresentationSnapshot = ChunkRepresentationSnapshot & {
    readonly ownerId: "island_field";
    readonly layerId: "islands";
    readonly spatialType: "volume_3d";
    readonly simplifiedAvailable: boolean;
    readonly simplifiedUnavailableReason: string;
    readonly simplifiedActive: boolean;
    readonly recordCount: number;
    readonly productionMeshCount: number;
    readonly visibleMeshCount: number;
    readonly nearResolution: number;
    readonly midResolution: number;
    readonly farResolution: number;
    readonly schematicSourceAvailable: boolean;
    readonly schematicSourceUnavailableReason: string;
    readonly schematicHostAvailable: boolean;
    readonly schematicHostUnavailableReason: string;
};

/** Узкий source-порт: адаптер не тянет concrete renderer и records. */
export type IslandFieldChunkRepresentationSource = {
    isEnabled(): boolean;
    getRecordCount(): number;
    getShellMeshCount(): number;
    getVisibleShellCount(): number;
    getNearResolution(): number;
    getMidResolution(): number;
    getFarResolution(): number;
    getTopologyRevision(): string | number;
};

type MutableSnapshot = {
    -readonly [Key in keyof IslandFieldChunkRepresentationSnapshot]:
        IslandFieldChunkRepresentationSnapshot[Key];
};

const positiveInt = (value: number, fallback = 1) => {
    const number = Math.floor(Number(value));
    return Number.isFinite(number) ? Math.max(1, number) : fallback;
};

/**
 * Маленький read-only adapter для `Chunks · Islands` и карты. Snapshot сохраняет
 * identity и обновляется in-place; adapter не создаёт mesh, texture, config
 * или update-loop и не переключает runtime IslandField.
 */
export class IslandFieldChunkRepresentationAdapter implements ChunkRepresentationProvider {
    private _schematicHostAvailable = false;
    private _schematicHostUnavailableReason = "Schematic representation host is not attached";

    private readonly _snapshot: IslandFieldChunkRepresentationSnapshot = {
        schemaVersion: ISLAND_FIELD_CHUNK_REPRESENTATION_SCHEMA_VERSION,
        ownerId: "island_field",
        layerId: "islands",
        spatialType: "volume_3d",
        maximumSupportedLodCount: ISLAND_FIELD_MAX_SUPPORTED_LOD_COUNT,
        maximumSupportedLodIndex: ISLAND_FIELD_MAX_SUPPORTED_LOD_INDEX,
        activeLodCount: ISLAND_FIELD_MAX_SUPPORTED_LOD_COUNT,
        activeMaximumLodIndex: ISLAND_FIELD_MAX_SUPPORTED_LOD_INDEX,
        enabled: false,
        requestedMode: "auto",
        requestedAvailable: true,
        requestedUnavailableReason: "",
        effectiveMode: "auto",
        effectiveAvailable: false,
        effectiveUnavailableReason: "IslandField is disabled",
        productionAvailable: false,
        productionUnavailableReason: "IslandField is disabled",
        schematicAvailable: false,
        schematicUnavailableReason: "Schematic representation host is not attached",
        topologyRevision: "",
        stages: ISLAND_FIELD_CHUNK_REPRESENTATION_STAGES,
        simplifiedAvailable: false,
        simplifiedUnavailableReason: "IslandField is disabled",
        simplifiedActive: false,
        recordCount: 0,
        productionMeshCount: 0,
        visibleMeshCount: 0,
        nearResolution: 1,
        midResolution: 1,
        farResolution: 1,
        schematicSourceAvailable: false,
        schematicSourceUnavailableReason: "IslandField is disabled",
        schematicHostAvailable: false,
        schematicHostUnavailableReason: "Schematic representation host is not attached",
    };

    constructor(private readonly _source: IslandFieldChunkRepresentationSource) {}

    /** Composition-root status only; хост не владеет config IslandField. */
    setSchematicHostAvailability(available: boolean, unavailableReason = "") {
        this._schematicHostAvailable = available === true;
        this._schematicHostUnavailableReason = this._schematicHostAvailable
            ? ""
            : unavailableReason.trim() || "Schematic representation host is not attached";
        this.refresh();
    }

    refresh() {
        const source = this._source;
        const snapshot = this._snapshot as MutableSnapshot;
        const enabled = source.isEnabled();
        const recordCount = Math.max(0, Math.floor(Number(source.getRecordCount()) || 0));
        const meshCount = Math.max(0, Math.floor(Number(source.getShellMeshCount()) || 0));
        const visibleMeshCount = Math.max(
            0,
            Math.min(meshCount, Math.floor(Number(source.getVisibleShellCount()) || 0)),
        );
        const nearResolution = positiveInt(source.getNearResolution());
        const midResolution = positiveInt(source.getMidResolution());
        const farResolution = positiveInt(source.getFarResolution());

        snapshot.enabled = enabled;
        snapshot.recordCount = recordCount;
        snapshot.productionMeshCount = meshCount;
        snapshot.visibleMeshCount = visibleMeshCount;
        snapshot.nearResolution = nearResolution;
        snapshot.midResolution = midResolution;
        snapshot.farResolution = farResolution;
        snapshot.productionAvailable = enabled && meshCount > 0;
        snapshot.productionUnavailableReason = snapshot.productionAvailable
            ? ""
            : enabled
                ? recordCount > 0
                    ? "Shell meshes are not allocated yet (records are outside the camera frustum)"
                    : "No island records inside the current XYZ windows"
                : "IslandField is disabled";
        snapshot.simplifiedAvailable = snapshot.productionAvailable;
        snapshot.simplifiedUnavailableReason = snapshot.simplifiedAvailable
            ? ""
            : snapshot.productionUnavailableReason;
        snapshot.simplifiedActive = snapshot.simplifiedAvailable
            && (midResolution < nearResolution || farResolution < midResolution);

        snapshot.schematicSourceAvailable = enabled && recordCount > 0;
        snapshot.schematicSourceUnavailableReason = snapshot.schematicSourceAvailable
            ? ""
            : enabled
                ? "No island records to project"
                : "IslandField is disabled";
        snapshot.schematicHostAvailable = this._schematicHostAvailable;
        snapshot.schematicHostUnavailableReason = this._schematicHostUnavailableReason;
        snapshot.schematicAvailable = snapshot.schematicSourceAvailable
            && this._schematicHostAvailable;
        snapshot.schematicUnavailableReason = snapshot.schematicAvailable
            ? ""
            : snapshot.schematicSourceAvailable
                ? this._schematicHostUnavailableReason
                : snapshot.schematicSourceUnavailableReason;

        snapshot.effectiveAvailable = snapshot.productionAvailable;
        snapshot.effectiveUnavailableReason = snapshot.productionUnavailableReason;
        snapshot.topologyRevision = source.getTopologyRevision();
        return this._snapshot;
    }

    getIslandFieldChunkRepresentationSnapshot() {
        return this.refresh();
    }

    /** Generic-контракт `WorldField/ChunkRepresentation` для Folder и карты. */
    getChunkRepresentationSnapshot(): Readonly<ChunkRepresentationSnapshot> {
        return this.refresh();
    }
}
