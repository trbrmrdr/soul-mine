import type {
    ChunkRepresentationProvider,
    ChunkRepresentationSnapshot,
} from "../WorldField/ChunkRepresentation";

export const MORPH_MESH_REPRESENTATION_CONFIG_SCHEMA_VERSION = 1 as const;
export const MORPH_MESH_CHUNK_REPRESENTATION_SCHEMA_VERSION = 4 as const;
export const MORPH_MESH_MAX_SUPPORTED_LOD_COUNT = 3 as const;
export const MORPH_MESH_MAX_SUPPORTED_LOD_INDEX = 2 as const;

export type MorphMeshChunkSurfaceDisplayMode = "flat" | "wireframe" | "hidden";
export type MorphMeshRepresentationMode = "auto" | "near" | "mid" | "far" | "map_schematic";

export type MorphMeshRepresentationConfig = {
    schema_version: typeof MORPH_MESH_REPRESENTATION_CONFIG_SCHEMA_VERSION;
    mode: MorphMeshRepresentationMode;
};

export function createMorphMeshRepresentationConfig(): MorphMeshRepresentationConfig {
    return {
        schema_version: MORPH_MESH_REPRESENTATION_CONFIG_SCHEMA_VERSION,
        mode: "auto",
    };
}

export function normalizeMorphMeshRepresentationConfig(
    source: Partial<MorphMeshRepresentationConfig> | null | undefined,
): MorphMeshRepresentationConfig {
    const requested = source?.mode;
    const mode: MorphMeshRepresentationMode = requested === "near"
        || requested === "mid"
        || requested === "far"
        || requested === "map_schematic"
        ? requested
        : "auto";
    return {
        schema_version: MORPH_MESH_REPRESENTATION_CONFIG_SCHEMA_VERSION,
        mode,
    };
}

export type MorphMeshChunkRepresentationStage = {
    readonly id: "production" | "simplified" | "schematic";
    readonly title: string;
    readonly evidence: string;
    readonly usesProductionCarrier: boolean;
    readonly pbrPolicy: "optional" | "never";
};

export type MorphMeshChunkRepresentationChoice = {
    readonly id: MorphMeshRepresentationMode;
    readonly stage: "production" | "simplified" | "schematic";
    readonly lodIndex: 0 | 1 | 2 | null;
    readonly evidence: string;
    readonly usesProductionCarrier: boolean;
};

export const MORPH_MESH_CHUNK_REPRESENTATION_CHOICES: readonly MorphMeshChunkRepresentationChoice[] = [
    {
        id: "auto",
        stage: "production",
        lodIndex: null,
        evidence: "Текущая production-разбивка Near/Mid/Far",
        usesProductionCarrier: true,
    },
    {
        id: "near",
        stage: "production",
        lodIndex: 0,
        evidence: "Все текущие секторы несущей сетки перестроены с near_resolution",
        usesProductionCarrier: true,
    },
    {
        id: "mid",
        stage: "simplified",
        lodIndex: 1,
        evidence: "Все текущие секторы несущей сетки перестроены с mid_resolution",
        usesProductionCarrier: true,
    },
    {
        id: "far",
        stage: "simplified",
        lodIndex: 2,
        evidence: "Все текущие секторы несущей сетки перестроены с far_resolution",
        usesProductionCarrier: true,
    },
    {
        id: "map_schematic",
        stage: "schematic",
        lodIndex: null,
        evidence: "Подключённый schematic-хост читает выборки MorphMeshMapProjectionAdapter",
        usesProductionCarrier: false,
    },
] as const;

/**
 * Статическая декларация реально существующих представлений MorphMesh. Она не
 * переключает runtime и не выдаёт planned trace за production LOD.
 */
export const MORPH_MESH_CHUNK_REPRESENTATION_STAGES: readonly MorphMeshChunkRepresentationStage[] = [
    {
        id: "production",
        title: "Production-сетка поверхности",
        evidence: "Секторные mesh поверхности MorphMesh",
        usesProductionCarrier: true,
        pbrPolicy: "optional",
    },
    {
        id: "simplified",
        title: "Reduced-detail carrier grid",
        evidence: "Те же секторы с разрешением сегментов Mid/Far",
        usesProductionCarrier: true,
        pbrPolicy: "optional",
    },
    {
        id: "schematic",
        title: "Gizmo карты высоты / плотности",
        evidence: "MorphMeshMapProjectionAdapter читает WorldField без PBR",
        usesProductionCarrier: false,
        pbrPolicy: "never",
    },
] as const;

export type MorphMeshChunkRepresentationSnapshot = {
    readonly schemaVersion: typeof MORPH_MESH_CHUNK_REPRESENTATION_SCHEMA_VERSION;
    readonly ownerId: "morph_mesh";
    readonly layerId: "surface";
    readonly spatialType: "surface_shell";
    readonly maximumSupportedLodCount: typeof MORPH_MESH_MAX_SUPPORTED_LOD_COUNT;
    readonly maximumSupportedLodIndex: typeof MORPH_MESH_MAX_SUPPORTED_LOD_INDEX;
    readonly topologyMode: "near_mid_far";
    readonly activeLodCount: 3;
    readonly activeMaximumLodIndex: 2;
    readonly displayMode: MorphMeshChunkSurfaceDisplayMode;
    readonly requestedMode: MorphMeshRepresentationMode;
    readonly requestedAvailable: boolean;
    readonly requestedUnavailableReason: string;
    readonly effectiveMode: MorphMeshRepresentationMode;
    readonly effectiveAvailable: boolean;
    readonly effectiveUnavailableReason: string;
    readonly enabled: boolean;
    readonly productionAvailable: boolean;
    readonly productionUnavailableReason: string;
    readonly productionMeshCount: number;
    readonly visibleMeshCount: number;
    readonly simplifiedAvailable: boolean;
    readonly simplifiedUnavailableReason: string;
    readonly simplifiedActive: boolean;
    readonly schematicSourceAvailable: boolean;
    readonly schematicSourceUnavailableReason: string;
    readonly schematicHostAvailable: boolean;
    readonly schematicHostUnavailableReason: string;
    readonly schematicAvailable: boolean;
    readonly schematicUnavailableReason: string;
    readonly nearResolution: number;
    readonly midResolution: number;
    readonly farResolution: number;
    readonly topologyRevision: string | number;
    readonly stages: typeof MORPH_MESH_CHUNK_REPRESENTATION_STAGES;
    readonly choices: typeof MORPH_MESH_CHUNK_REPRESENTATION_CHOICES;
};

export type MorphMeshChunkRepresentationSource = {
    isEnabled(): boolean;
    isProductionDrawRequested(): boolean;
    getSchematicSourceStatus(): {
        readonly available: boolean;
        readonly unavailableReason: string;
    };
    getDisplayMode(): MorphMeshChunkSurfaceDisplayMode;
    getRepresentationMode(): MorphMeshRepresentationMode;
    isSimplifiedActive(): boolean;
    getNearResolution(): number;
    getMidResolution(): number;
    getFarResolution(): number;
    getProductionMeshCount(): number;
    getVisibleMeshCount(): number;
    getTopologyRevision(): string | number;
};

const positiveInt = (value: number, fallback = 1) => {
    const number = Math.floor(Number(value));
    return Number.isFinite(number) ? Math.max(1, number) : fallback;
};

const MORPH_MESH_DISABLED_REASON = "Поверхность MorphMesh выключена";
const MORPH_MESH_SCHEMATIC_HOST_MISSING_REASON = "Хост Schematic-представления не подключён";

const localizeMorphMeshSourceReason = (reason: string) => {
    const normalized = reason.trim();
    if (normalized === "MorphMesh surface has not published a frame yet") {
        return "Поверхность MorphMesh ещё не опубликовала кадр";
    }
    if (normalized === "Runtime owner has not published a frame yet") {
        return "Runtime-владелец ещё не опубликовал кадр";
    }
    return normalized;
};

/**
 * Маленький read-only adapter для Chunk Folder/карты. Snapshot сохраняет
 * identity; adapter не создаёт mesh, texture, config или update-loop.
 */
export class MorphMeshChunkRepresentationAdapter implements ChunkRepresentationProvider {
    private _schematicHostAvailable = false;
    private _schematicHostUnavailableReason = MORPH_MESH_SCHEMATIC_HOST_MISSING_REASON;

    private readonly _snapshot: MorphMeshChunkRepresentationSnapshot = {
        schemaVersion: MORPH_MESH_CHUNK_REPRESENTATION_SCHEMA_VERSION,
        ownerId: "morph_mesh",
        layerId: "surface",
        spatialType: "surface_shell",
        maximumSupportedLodCount: MORPH_MESH_MAX_SUPPORTED_LOD_COUNT,
        maximumSupportedLodIndex: MORPH_MESH_MAX_SUPPORTED_LOD_INDEX,
        topologyMode: "near_mid_far",
        activeLodCount: 3,
        activeMaximumLodIndex: 2,
        displayMode: "flat",
        requestedMode: "auto",
        requestedAvailable: true,
        requestedUnavailableReason: "",
        effectiveMode: "auto",
        effectiveAvailable: false,
        effectiveUnavailableReason: MORPH_MESH_DISABLED_REASON,
        enabled: false,
        productionAvailable: false,
        productionUnavailableReason: MORPH_MESH_DISABLED_REASON,
        productionMeshCount: 0,
        visibleMeshCount: 0,
        simplifiedAvailable: false,
        simplifiedUnavailableReason: MORPH_MESH_DISABLED_REASON,
        simplifiedActive: false,
        schematicSourceAvailable: false,
        schematicSourceUnavailableReason: "Данные WorldField выключены",
        schematicHostAvailable: false,
        schematicHostUnavailableReason: MORPH_MESH_SCHEMATIC_HOST_MISSING_REASON,
        schematicAvailable: false,
        schematicUnavailableReason: MORPH_MESH_SCHEMATIC_HOST_MISSING_REASON,
        nearResolution: 1,
        midResolution: 1,
        farResolution: 1,
        topologyRevision: 0,
        stages: MORPH_MESH_CHUNK_REPRESENTATION_STAGES,
        choices: MORPH_MESH_CHUNK_REPRESENTATION_CHOICES,
    };

    constructor(private readonly _source: MorphMeshChunkRepresentationSource) {}

    /** Composition-root status only; it never owns or mutates Map config. */
    setSchematicHostAvailability(available: boolean, unavailableReason = "") {
        this._schematicHostAvailable = available === true;
        this._schematicHostUnavailableReason = this._schematicHostAvailable
            ? ""
            : unavailableReason.trim() || MORPH_MESH_SCHEMATIC_HOST_MISSING_REASON;
        this.refresh();
    }

    refresh() {
        const source = this._source;
        const snapshot = this._snapshot as any;
        const displayMode = source.getDisplayMode();
        const requestedMode = source.getRepresentationMode();
        const enabled = source.isEnabled();
        const productionDrawRequested = source.isProductionDrawRequested();
        const schematicSourceStatus = source.getSchematicSourceStatus();
        const schematicSourceAvailable = schematicSourceStatus.available === true;
        const schematicSourceUnavailableReason = schematicSourceAvailable
            ? ""
            : localizeMorphMeshSourceReason(schematicSourceStatus.unavailableReason)
                || "Schematic-источник недоступен";
        const nearResolution = positiveInt(source.getNearResolution());
        const midResolution = positiveInt(source.getMidResolution());
        const farResolution = positiveInt(source.getFarResolution());
        const meshCount = Math.max(0, Math.floor(Number(source.getProductionMeshCount()) || 0));
        const visibleMeshCount = Math.max(
            0,
            Math.min(meshCount, Math.floor(Number(source.getVisibleMeshCount()) || 0)),
        );

        snapshot.topologyMode = "near_mid_far";
        snapshot.activeLodCount = 3;
        snapshot.activeMaximumLodIndex = 2;
        snapshot.displayMode = displayMode;
        snapshot.requestedMode = requestedMode;
        snapshot.enabled = enabled;
        snapshot.productionAvailable = enabled && productionDrawRequested && meshCount > 0;
        snapshot.productionUnavailableReason = snapshot.productionAvailable
            ? ""
            : enabled
                ? productionDrawRequested
                    ? "Несущие mesh поверхности ещё не подготовлены"
                    : "Отображение поверхности скрыто либо opacity равна нулю"
                : MORPH_MESH_DISABLED_REASON;
        snapshot.productionMeshCount = meshCount;
        snapshot.visibleMeshCount = visibleMeshCount;
        snapshot.simplifiedAvailable = snapshot.productionAvailable;
        snapshot.simplifiedUnavailableReason = snapshot.simplifiedAvailable
            ? ""
            : snapshot.productionUnavailableReason;
        snapshot.simplifiedActive = snapshot.simplifiedAvailable
            && source.isSimplifiedActive();
        snapshot.schematicSourceAvailable = schematicSourceAvailable;
        snapshot.schematicSourceUnavailableReason = schematicSourceUnavailableReason;
        snapshot.schematicHostAvailable = this._schematicHostAvailable;
        snapshot.schematicHostUnavailableReason = this._schematicHostUnavailableReason;
        // Schematic is a map representation of the canonical WorldField data,
        // not another production MorphMesh draw mode. It remains testable when
        // the expensive carrier mesh is disabled, provided the data source and
        // the Map host are available.
        snapshot.schematicAvailable = schematicSourceAvailable
            && this._schematicHostAvailable;
        snapshot.schematicUnavailableReason = snapshot.schematicAvailable
            ? ""
            : schematicSourceAvailable
                ? this._schematicHostUnavailableReason
                : schematicSourceUnavailableReason;

        if (requestedMode === "map_schematic") {
            snapshot.requestedAvailable = snapshot.schematicAvailable;
            snapshot.requestedUnavailableReason = snapshot.schematicUnavailableReason;
            snapshot.effectiveMode = snapshot.schematicAvailable ? "map_schematic" : "auto";
        } else {
            snapshot.requestedAvailable = true;
            snapshot.requestedUnavailableReason = "";
            snapshot.effectiveMode = requestedMode;
        }
        snapshot.effectiveAvailable = snapshot.effectiveMode === "map_schematic"
            ? snapshot.schematicAvailable
            : snapshot.productionAvailable;
        snapshot.effectiveUnavailableReason = snapshot.effectiveAvailable
            ? ""
            : snapshot.effectiveMode === "map_schematic"
                ? snapshot.schematicUnavailableReason
                : snapshot.productionUnavailableReason;
        snapshot.nearResolution = nearResolution;
        snapshot.midResolution = midResolution;
        snapshot.farResolution = farResolution;
        snapshot.topologyRevision = source.getTopologyRevision();
        return this._snapshot;
    }

    getMorphMeshChunkRepresentationSnapshot() {
        return this.refresh();
    }

    /** Generic-контракт `WorldField/ChunkRepresentation` для Chunk Folder и карты. */
    getChunkRepresentationSnapshot(): Readonly<ChunkRepresentationSnapshot> {
        return this.refresh();
    }
}
