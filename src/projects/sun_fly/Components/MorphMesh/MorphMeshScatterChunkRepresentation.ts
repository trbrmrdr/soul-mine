import type {
    ChunkRepresentationProvider,
    ChunkRepresentationSnapshot,
    ChunkRepresentationStage,
} from "../WorldField/ChunkRepresentation";
import type { WorldAuthoredSchematicSource } from "../WorldField/WorldAuthoredSchematicSource";

export const MORPH_MESH_SCATTER_CHUNK_REPRESENTATION_SCHEMA_VERSION = 2 as const;
export const MORPH_MESH_SCATTER_MAX_SUPPORTED_LOD_COUNT = 2 as const;
export const MORPH_MESH_SCATTER_MAX_SUPPORTED_LOD_INDEX = 1 as const;

const MORPH_MESH_SCATTER_SCHEMATIC_HOST_MISSING_REASON =
    "Хост Schematic-представления Surface Objects не подключён";
const MORPH_MESH_SCATTER_RUNTIME_PENDING_REASON =
    "Runtime Morph scatter ещё не обновлён";
const MORPH_MESH_SCATTER_AUTHORED_SOURCE_MISSING_REASON =
    "Owner authored source Surface Objects не подключён";
const MORPH_MESH_SCATTER_SOURCE_REASON_TRANSLATIONS: Readonly<Record<string, string>> = {
    "Morph scatter runtime has not updated yet": MORPH_MESH_SCATTER_RUNTIME_PENDING_REASON,
    "MorphMesh surface is disabled": "Поверхность MorphMesh выключена",
    "MorphMesh environment is disabled": "Окружение MorphMesh выключено",
    "Surface Objects are disabled": "Surface Objects выключены",
    "Surface Objects are hidden by Vertical LOD (off)": "Surface Objects скрыты настройкой Vertical LOD (off)",
    "Surface Objects vertical detail has faded to zero": "Вертикальная детализация Surface Objects снизилась до нуля",
    "WorldField data is disabled": "Данные WorldField выключены",
};

const localizeMorphMeshScatterSourceReason = (reason: string) => {
    const normalized = reason.trim();
    return MORPH_MESH_SCATTER_SOURCE_REASON_TRANSLATIONS[normalized] ?? normalized;
};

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
        title: "Production-инстансы объектов поверхности",
        evidence: "Mesh ChunkRecord: THREE.InstancedMesh для камней и card-batch для кустарников/покрытия; текущий carrier не использует GLTF",
        usesProductionCarrier: true,
        pbrPolicy: "optional",
    },
    {
        id: "simplified",
        title: "Near / Mid / Purple geometry and scale fade",
        evidence: "Near использует камни detail-1 и перекрёстные cards; Mid/Purple повторно используют камни detail-0 и одиночные cards со стабильными transform записей",
        usesProductionCarrier: true,
        pbrPolicy: "optional",
    },
    {
        id: "schematic",
        title: "Authored Objects cell points",
        evidence: "Owner source использует общий production/authored sampler canonical cells без Camera, retained records, геометрии, материалов и текстур",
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
    readonly identityEvidence: "Владелец morph_mesh · слой environment_scatter";
    readonly stageEvidence: "Стадии: Production · Simplified · Schematic";
    readonly lodEvidence: "LOD: Near 0 · Mid/Purple 1 · Purple использует scale-fade";
    readonly productionRecordCount: number;
    readonly productionInstanceCount: number;
    readonly simplifiedAvailable: boolean;
    readonly simplifiedUnavailableReason: string;
    readonly simplifiedActive: boolean;
    readonly retainedPointCount: number;
    /** Compatibility field name; truth now comes from the owner authored source. */
    readonly densitySamplerAvailable: boolean;
    readonly schematicSource: "density_sampler" | "none";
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
    private _authoredSchematicSource: WorldAuthoredSchematicSource | null = null;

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
        effectiveUnavailableReason: MORPH_MESH_SCATTER_RUNTIME_PENDING_REASON,
        productionAvailable: false,
        productionUnavailableReason: MORPH_MESH_SCATTER_RUNTIME_PENDING_REASON,
        schematicAvailable: false,
        schematicUnavailableReason: MORPH_MESH_SCATTER_RUNTIME_PENDING_REASON,
        topologyRevision: 0,
        identityEvidence: "Владелец morph_mesh · слой environment_scatter",
        stageEvidence: "Стадии: Production · Simplified · Schematic",
        lodEvidence: "LOD: Near 0 · Mid/Purple 1 · Purple использует scale-fade",
        productionRecordCount: 0,
        productionInstanceCount: 0,
        simplifiedAvailable: false,
        simplifiedUnavailableReason: MORPH_MESH_SCATTER_RUNTIME_PENDING_REASON,
        simplifiedActive: false,
        retainedPointCount: 0,
        densitySamplerAvailable: false,
        schematicSource: "none",
        schematicSourceAvailable: false,
        schematicSourceUnavailableReason: MORPH_MESH_SCATTER_RUNTIME_PENDING_REASON,
        schematicHostAvailable: false,
        schematicHostUnavailableReason: MORPH_MESH_SCATTER_SCHEMATIC_HOST_MISSING_REASON,
        stages: MORPH_MESH_SCATTER_CHUNK_REPRESENTATION_STAGES,
    };

    constructor(private readonly _source: MorphMeshScatterChunkRepresentationSource) {}

    /** Owner wiring only: capability truth comes from the neutral authored source. */
    setAuthoredSchematicSource(source: WorldAuthoredSchematicSource | null) {
        this._authoredSchematicSource = source;
        this.refresh();
    }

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
        const authoredSource = this._authoredSchematicSource;
        const authoredSnapshot = authoredSource?.getWorldAuthoredSchematicSnapshot() ?? null;
        const authoredIdentityMatches = authoredSource?.ownerId === "morph_mesh"
            && authoredSource.layerId === "environment_scatter";
        const densitySamplerAvailable = authoredIdentityMatches
            && authoredSnapshot?.available === true;
        const authoredSourceUnavailableReason = densitySamplerAvailable
            ? ""
            : !authoredSource
                ? MORPH_MESH_SCATTER_AUTHORED_SOURCE_MISSING_REASON
                : !authoredIdentityMatches
                    ? "Owner authored source имеет неверный ownerId/layerId"
                    : authoredSnapshot?.unavailableReason
                        || "Canonical authored layout/world Surface Objects недоступен";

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
                ? localizeMorphMeshScatterSourceReason(source.getProductionDisabledReason())
                : !worldDataAvailable
                    ? localizeMorphMeshScatterSourceReason(source.getWorldDataUnavailableReason())
                    : !productionVisible
                        ? localizeMorphMeshScatterSourceReason(source.getProductionVisibilityUnavailableReason())
                        : !source.hasActiveChunks()
                            ? "В WorldField нет активных scatter-чанков"
                            : !source.hasEnabledPopulation()
                                ? "Не включена ни одна популяция Surface Objects"
                                : retainedRecords <= 0
                                    ? "Записи scatter-чанков ещё не подготовлены"
                                    : "Scatter-записи не содержат принятых инстансов";
        snapshot.simplifiedAvailable = snapshot.productionAvailable;
        snapshot.simplifiedUnavailableReason = snapshot.simplifiedAvailable
            ? ""
            : snapshot.productionUnavailableReason;
        snapshot.simplifiedActive = snapshot.simplifiedAvailable
            && source.isSimplifiedActive();

        // Schematic capability не наследует Camera/residency/retained lifecycle.
        // Retained counts остаются только production evidence выше.
        snapshot.schematicSource = densitySamplerAvailable ? "density_sampler" : "none";
        snapshot.schematicSourceAvailable = densitySamplerAvailable;
        snapshot.schematicSourceUnavailableReason = snapshot.schematicSourceAvailable
            ? ""
            : authoredSourceUnavailableReason;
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
