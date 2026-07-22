import type {
    ChunkRepresentationProvider,
    ChunkRepresentationSnapshot,
    ChunkRepresentationStage,
} from "../WorldField/ChunkRepresentation";

export const MORPH_MESH_SCATTER_CHUNK_REPRESENTATION_SCHEMA_VERSION = 2 as const;
export const MORPH_MESH_SCATTER_MAX_SUPPORTED_LOD_COUNT = 2 as const;
export const MORPH_MESH_SCATTER_MAX_SUPPORTED_LOD_INDEX = 1 as const;

const MORPH_MESH_SCATTER_SCHEMATIC_HOST_MISSING_REASON =
    "Surface Objects schematic representation host is not attached";

export type MorphMeshScatterSchematicPointKind = "rock" | "scrub" | "cover" | "record";
export type MorphMeshScatterSchematicBand = "near" | "mid" | "preload";
export type MorphMeshScatterSchematicPointVisitor = (
    fieldX: number,
    fieldY: number,
    fieldZ: number,
    kind: MorphMeshScatterSchematicPointKind,
    band: MorphMeshScatterSchematicBand,
    presence: number,
) => void;

/** Реальные стадии scatter; Purple/Preload является presence, а не третьим LOD. */
export const MORPH_MESH_SCATTER_CHUNK_REPRESENTATION_STAGES: readonly ChunkRepresentationStage[] = [
    {
        id: "production",
        title: "Production instanced surface objects",
        evidence: "ChunkRecord meshes: THREE.InstancedMesh rocks and shrub/cover card batches; current carrier is not GLTF",
        usesProductionCarrier: true,
        pbrPolicy: "optional",
    },
    {
        id: "simplified",
        title: "Near / Mid / Purple geometry and scale-fade",
        evidence: "Near uses detail-1 rocks and crossed cards; Mid/Purple reuse detail-0 rocks and single cards with stable record transforms",
        usesProductionCarrier: true,
        pbrPolicy: "optional",
    },
    {
        id: "schematic",
        title: "Scatter record / density points",
        evidence: "Retained record points or the same density/slope candidate sampler without geometry, materials or textures",
        usesProductionCarrier: false,
        pbrPolicy: "never",
    },
];

export type MorphMeshScatterChunkRepresentationSnapshot = ChunkRepresentationSnapshot & {
    readonly schemaVersion: typeof MORPH_MESH_SCATTER_CHUNK_REPRESENTATION_SCHEMA_VERSION;
    readonly ownerId: "morph_mesh";
    readonly layerId: "environment_scatter";
    readonly spatialType: "surface_shell";
    readonly runtimeKind: "retained_records";
    readonly presenceMode: "record_presence";
    readonly maximumSupportedLodCount: typeof MORPH_MESH_SCATTER_MAX_SUPPORTED_LOD_COUNT;
    readonly maximumSupportedLodIndex: typeof MORPH_MESH_SCATTER_MAX_SUPPORTED_LOD_INDEX;
    readonly activeLodCount: 2;
    readonly activeMaximumLodIndex: 1;
    readonly activeBandCount: 3;
    readonly requestedMode: "auto";
    readonly effectiveMode: "auto";
    readonly identityEvidence: "morph_mesh / environment_scatter";
    readonly stageEvidence: "Production · Simplified · Schematic";
    readonly lodEvidence: "Near LOD 0 · Mid/Purple LOD 1 · Purple scale-fade";
    readonly productionRecordCount: number;
    readonly productionInstanceCount: number;
    readonly simplifiedAvailable: boolean;
    readonly simplifiedUnavailableReason: string;
    readonly simplifiedActive: boolean;
    readonly retainedPointCount: number;
    readonly densitySamplerAvailable: boolean;
    readonly schematicSource: "retained_records" | "density_sampler" | "none";
    readonly schematicSourceAvailable: boolean;
    readonly schematicSourceUnavailableReason: string;
    readonly schematicHostAvailable: boolean;
    readonly schematicHostUnavailableReason: string;
    readonly stages: typeof MORPH_MESH_SCATTER_CHUNK_REPRESENTATION_STAGES;
};

type AssertScatterMatchesGeneric =
    MorphMeshScatterChunkRepresentationSnapshot extends ChunkRepresentationSnapshot ? true : never;
export const MORPH_MESH_SCATTER_REPRESENTATION_GENERIC_OK: AssertScatterMatchesGeneric = true;

export type MorphMeshScatterChunkRepresentationSource = {
    isProductionEnabled(): boolean;
    getProductionDisabledReason(): string;
    isProductionVisible(): boolean;
    getProductionVisibilityUnavailableReason(): string;
    isSimplifiedActive(): boolean;
    isWorldDataAvailable(): boolean;
    getWorldDataUnavailableReason(): string;
    hasActiveChunks(): boolean;
    hasEnabledPopulation(): boolean;
    getRetainedRecordCount(): number;
    getRetainedInstanceCount(): number;
    getRetainedPointCount(): number;
    getTopologyRevision(): string | number;
    forEachSchematicPoint(visit: MorphMeshScatterSchematicPointVisitor): void;
};

/** Адаптер представления только для чтения: snapshot и вложенные значения стабильны. */
export class MorphMeshScatterChunkRepresentationAdapter implements ChunkRepresentationProvider {
    private _schematicHostAvailable = false;
    private _schematicHostUnavailableReason = MORPH_MESH_SCATTER_SCHEMATIC_HOST_MISSING_REASON;

    private readonly _snapshot: MorphMeshScatterChunkRepresentationSnapshot = {
        schemaVersion: MORPH_MESH_SCATTER_CHUNK_REPRESENTATION_SCHEMA_VERSION,
        ownerId: "morph_mesh",
        layerId: "environment_scatter",
        spatialType: "surface_shell",
        runtimeKind: "retained_records",
        presenceMode: "record_presence",
        maximumSupportedLodCount: MORPH_MESH_SCATTER_MAX_SUPPORTED_LOD_COUNT,
        maximumSupportedLodIndex: MORPH_MESH_SCATTER_MAX_SUPPORTED_LOD_INDEX,
        activeLodCount: 2,
        activeMaximumLodIndex: 1,
        activeBandCount: 3,
        enabled: false,
        requestedMode: "auto",
        requestedAvailable: true,
        requestedUnavailableReason: "",
        effectiveMode: "auto",
        effectiveAvailable: false,
        effectiveUnavailableReason: "Morph scatter runtime has not updated yet",
        productionAvailable: false,
        productionUnavailableReason: "Morph scatter runtime has not updated yet",
        schematicAvailable: false,
        schematicUnavailableReason: "Morph scatter runtime has not updated yet",
        topologyRevision: 0,
        identityEvidence: "morph_mesh / environment_scatter",
        stageEvidence: "Production · Simplified · Schematic",
        lodEvidence: "Near LOD 0 · Mid/Purple LOD 1 · Purple scale-fade",
        productionRecordCount: 0,
        productionInstanceCount: 0,
        simplifiedAvailable: false,
        simplifiedUnavailableReason: "Morph scatter runtime has not updated yet",
        simplifiedActive: false,
        retainedPointCount: 0,
        densitySamplerAvailable: false,
        schematicSource: "none",
        schematicSourceAvailable: false,
        schematicSourceUnavailableReason: "Morph scatter runtime has not updated yet",
        schematicHostAvailable: false,
        schematicHostUnavailableReason: MORPH_MESH_SCATTER_SCHEMATIC_HOST_MISSING_REASON,
        stages: MORPH_MESH_SCATTER_CHUNK_REPRESENTATION_STAGES,
    };

    constructor(private readonly _source: MorphMeshScatterChunkRepresentationSource) {}

    /** Composition root сообщает только наличие schematic host, не меняя owner config. */
    setSchematicHostAvailability(available: boolean, unavailableReason = "") {
        this._schematicHostAvailable = available === true;
        this._schematicHostUnavailableReason = this._schematicHostAvailable
            ? ""
            : unavailableReason.trim() || MORPH_MESH_SCATTER_SCHEMATIC_HOST_MISSING_REASON;
        this.refresh();
    }

    refresh() {
        const source = this._source;
        const snapshot = this._snapshot as any;
        const enabled = source.isProductionEnabled();
        const worldDataAvailable = source.isWorldDataAvailable();
        const retainedRecords = Math.max(0, Math.floor(source.getRetainedRecordCount()));
        const retainedInstances = Math.max(0, Math.floor(source.getRetainedInstanceCount()));
        const retainedPoints = Math.max(0, Math.floor(source.getRetainedPointCount()));
        const productionVisible = source.isProductionVisible();
        const densitySamplerAvailable = worldDataAvailable
            && source.hasActiveChunks()
            && source.hasEnabledPopulation();

        snapshot.enabled = enabled;
        snapshot.productionRecordCount = retainedRecords;
        snapshot.productionInstanceCount = retainedInstances;
        snapshot.retainedPointCount = retainedPoints;
        snapshot.densitySamplerAvailable = densitySamplerAvailable;
        snapshot.productionAvailable = enabled
            && worldDataAvailable
            && productionVisible
            && retainedRecords > 0
            && retainedInstances > 0;
        snapshot.productionUnavailableReason = snapshot.productionAvailable
            ? ""
            : !enabled
                ? source.getProductionDisabledReason()
                : !worldDataAvailable
                    ? source.getWorldDataUnavailableReason()
                    : !productionVisible
                        ? source.getProductionVisibilityUnavailableReason()
                        : !source.hasActiveChunks()
                            ? "WorldField has no active scatter chunks"
                            : !source.hasEnabledPopulation()
                                ? "No Surface Object population is enabled"
                                : retainedRecords <= 0
                                    ? "Scatter chunk records have not been prepared yet"
                                    : "Scatter records contain no accepted instances";
        snapshot.simplifiedAvailable = snapshot.productionAvailable;
        snapshot.simplifiedUnavailableReason = snapshot.simplifiedAvailable
            ? ""
            : snapshot.productionUnavailableReason;
        snapshot.simplifiedActive = snapshot.simplifiedAvailable
            && source.isSimplifiedActive();

        snapshot.schematicSource = retainedPoints > 0
            ? "retained_records"
            : densitySamplerAvailable
                ? "density_sampler"
                : "none";
        snapshot.schematicSourceAvailable = snapshot.schematicSource !== "none";
        snapshot.schematicSourceUnavailableReason = snapshot.schematicSourceAvailable
            ? ""
            : !worldDataAvailable
                ? source.getWorldDataUnavailableReason()
                : !source.hasActiveChunks()
                    ? "WorldField has no active scatter chunks"
                    : "No Surface Object population is enabled";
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

    getMorphMeshScatterChunkRepresentationSnapshot() {
        return this.refresh();
    }

    getChunkRepresentationSnapshot(): Readonly<ChunkRepresentationSnapshot> {
        return this.refresh();
    }

    forEachSchematicPoint(visit: MorphMeshScatterSchematicPointVisitor) {
        this._source.forEachSchematicPoint(visit);
    }
}
