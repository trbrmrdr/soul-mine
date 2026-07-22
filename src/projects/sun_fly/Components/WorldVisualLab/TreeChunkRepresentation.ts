import type {
    ChunkRepresentationProvider,
    ChunkRepresentationSnapshot,
    ChunkRepresentationStage,
} from "../WorldField/ChunkRepresentation";

export const TREE_CHUNK_REPRESENTATION_SCHEMA_VERSION = 1 as const;
export const TREE_MAX_SUPPORTED_LOD_COUNT = 3 as const;
export const TREE_MAX_SUPPORTED_LOD_INDEX = 2 as const;

export type TreeSchematicBand = "near" | "mid" | "far" | "preload";
export type TreeSchematicPointVisitor = (
    fieldX: number,
    fieldY: number,
    fieldZ: number,
    band: TreeSchematicBand,
    presence: number,
    density: number,
) => void;

const TREE_LAYER_DISABLED_REASON = "Слой Trees выключен";
const TREE_CHUNK_LOD_DISABLED_REASON = "TreeChunkLodRenderer выключен";
const TREE_BUDGET_EMPTY_REASON = "Бюджет Trees равен нулю";
const TREE_RECORDS_EMPTY_REASON = "В текущем окне нет сохранённых записей Trees";
const TREE_GLTF_PENDING_REASON = "Сохранённые записи Trees ожидают загрузки GLTF-ресурсов";
const TREE_PROXY_DISABLED_REASON = "Legacy Far Proxy выключен (far_proxy_enabled=false)";
const TREE_PROXY_RECORDS_EMPTY_REASON = "Для Legacy Far Proxy нет сохранённых записей Trees";
const TREE_SCHEMATIC_RECORDS_EMPTY_REASON = "Нет сохранённых записей Trees для проекции";
const TREE_SCHEMATIC_HOST_MISSING_REASON = "Хост Schematic-представления не подключён";

const TREE_PRODUCTION_AVAILABLE_STATUS = "Доступно · Near/Mid/Far GLTF";
const TREE_SIMPLIFIED_AVAILABLE_STATUS = "Доступно · Legacy Far Proxy";
const TREE_SCHEMATIC_AVAILABLE_STATUS = "Доступно · рамки сохранённых записей + TreeDensityField";

/**
 * Реальные стадии Trees. Три production LOD являются логическими ступенями:
 * legacy-провайдер честно использует одну GLTF как запасной вариант Near/Mid/Far.
 */
export const TREE_CHUNK_REPRESENTATION_STAGES: readonly ChunkRepresentationStage[] = [
    {
        id: "production",
        title: "Near / Mid / Far GLTF",
        evidence: "TreeChunkLodRenderer выбирает TreeAssetModel.lods[tier] ?? model.gltf; legacy-модели используют один GLTF для всех трёх уровней",
        usesProductionCarrier: true,
        pbrPolicy: "optional",
    },
    {
        id: "simplified",
        title: "Legacy Far Proxy",
        evidence: "Существующие сохранённые записи Trees рисуются управляемым владельцем instanced low-poly Far proxy",
        usesProductionCarrier: true,
        pbrPolicy: "never",
    },
    {
        id: "schematic",
        title: "Retained record points / bounds",
        evidence: "TreeChunkLodRenderer.forEachSchematicPoint обходит сохранённые записи и читает TreeDensityField без TreeAssetRegistry, GLTF, текстур и animation mixer",
        usesProductionCarrier: false,
        pbrPolicy: "never",
    },
] as const;

export type TreeChunkRepresentationSnapshot = ChunkRepresentationSnapshot & {
    readonly schemaVersion: typeof TREE_CHUNK_REPRESENTATION_SCHEMA_VERSION;
    readonly ownerId: "world_visual_lab_trees";
    readonly layerId: "ground";
    readonly spatialType: "surface_shell";
    readonly runtimeKind: "retained_records";
    readonly topologyMode: "near_mid_far";
    readonly maximumSupportedLodCount: typeof TREE_MAX_SUPPORTED_LOD_COUNT;
    readonly maximumSupportedLodIndex: typeof TREE_MAX_SUPPORTED_LOD_INDEX;
    readonly activeLodCount: typeof TREE_MAX_SUPPORTED_LOD_COUNT;
    readonly activeMaximumLodIndex: typeof TREE_MAX_SUPPORTED_LOD_INDEX;
    readonly requestedMode: "auto";
    readonly effectiveMode: "auto";
    readonly simplifiedAvailable: boolean;
    readonly simplifiedUnavailableReason: string;
    readonly simplifiedActive: boolean;
    readonly legacyFarProxyEnabled: boolean;
    readonly retainedRecordCount: number;
    readonly retainedInstanceCount: number;
    readonly gltfReadyInstanceCount: number;
    readonly gltfCloneCount: number;
    readonly visibleLegacyProxyInstanceCount: number;
    readonly schematicRecordCount: number;
    readonly schematicDensitySource: "TreeDensityField";
    readonly schematicSourceAvailable: boolean;
    readonly schematicSourceUnavailableReason: string;
    readonly schematicHostAvailable: boolean;
    readonly schematicHostUnavailableReason: string;
    /** Свидетельство существующей vertical policy; это не новый LOD-контрол. */
    readonly verticalDetailWeight: number;
    readonly stages: typeof TREE_CHUNK_REPRESENTATION_STAGES;
};

/** Узкий read-only порт: адаптер не знает конкретные owner, renderer или config. */
export type TreeChunkRepresentationSource = {
    isEnabled(): boolean;
    isChunkLodEnabled(): boolean;
    getTreeBudget(): number;
    isLegacyFarProxyEnabled(): boolean;
    getRetainedRecordCount(): number;
    getRetainedInstanceCount(): number;
    getWaitingAssetInstanceCount(): number;
    getGltfCloneCount(): number;
    getVisibleLegacyProxyInstanceCount(): number;
    getVerticalDetailWeight(): number;
    getTopologyRevision(): string | number;
    forEachSchematicPoint(visit: TreeSchematicPointVisitor): void;
};

type MutableSnapshot = {
    -readonly [Key in keyof TreeChunkRepresentationSnapshot]: TreeChunkRepresentationSnapshot[Key];
};

const nonNegativeInt = (value: number) => {
    const number = Math.floor(Number(value));
    return Number.isFinite(number) ? Math.max(0, number) : 0;
};

const clamp01 = (value: number) => {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(0, Math.min(1, number)) : 0;
};

/**
 * Адаптер по pull-модели для `Chunks · Trees` и schematic host. Snapshot создаётся один
 * раз и обновляется in-place; адаптер не создаёт assets, config или update-loop.
 */
export class TreeChunkRepresentationAdapter implements ChunkRepresentationProvider {
    private _schematicHostAvailable = false;
    private _schematicHostUnavailableReason = TREE_SCHEMATIC_HOST_MISSING_REASON;

    private readonly _snapshot: TreeChunkRepresentationSnapshot = {
        schemaVersion: TREE_CHUNK_REPRESENTATION_SCHEMA_VERSION,
        ownerId: "world_visual_lab_trees",
        layerId: "ground",
        spatialType: "surface_shell",
        runtimeKind: "retained_records",
        topologyMode: "near_mid_far",
        maximumSupportedLodCount: TREE_MAX_SUPPORTED_LOD_COUNT,
        maximumSupportedLodIndex: TREE_MAX_SUPPORTED_LOD_INDEX,
        activeLodCount: TREE_MAX_SUPPORTED_LOD_COUNT,
        activeMaximumLodIndex: TREE_MAX_SUPPORTED_LOD_INDEX,
        enabled: false,
        requestedMode: "auto",
        requestedAvailable: true,
        requestedUnavailableReason: "",
        effectiveMode: "auto",
        effectiveAvailable: false,
        effectiveUnavailableReason: TREE_LAYER_DISABLED_REASON,
        productionAvailable: false,
        productionUnavailableReason: TREE_LAYER_DISABLED_REASON,
        simplifiedAvailable: false,
        simplifiedUnavailableReason: TREE_PROXY_DISABLED_REASON,
        simplifiedActive: false,
        legacyFarProxyEnabled: false,
        retainedRecordCount: 0,
        retainedInstanceCount: 0,
        gltfReadyInstanceCount: 0,
        gltfCloneCount: 0,
        visibleLegacyProxyInstanceCount: 0,
        schematicRecordCount: 0,
        schematicDensitySource: "TreeDensityField",
        schematicSourceAvailable: false,
        schematicSourceUnavailableReason: TREE_SCHEMATIC_RECORDS_EMPTY_REASON,
        schematicHostAvailable: false,
        schematicHostUnavailableReason: TREE_SCHEMATIC_HOST_MISSING_REASON,
        schematicAvailable: false,
        schematicUnavailableReason: TREE_SCHEMATIC_RECORDS_EMPTY_REASON,
        verticalDetailWeight: 1,
        topologyRevision: "",
        stages: TREE_CHUNK_REPRESENTATION_STAGES,
    };

    constructor(private readonly _source: TreeChunkRepresentationSource) {}

    /** Корень композиции сообщает только наличие host и не получает config owner-а. */
    setSchematicHostAvailability(available: boolean, unavailableReason = "") {
        this._schematicHostAvailable = available === true;
        this._schematicHostUnavailableReason = this._schematicHostAvailable
            ? ""
            : unavailableReason.trim() || TREE_SCHEMATIC_HOST_MISSING_REASON;
        this.refresh();
    }

    refresh(): Readonly<TreeChunkRepresentationSnapshot> {
        const source = this._source;
        const snapshot = this._snapshot as MutableSnapshot;
        const ownerEnabled = source.isEnabled();
        const chunkLodEnabled = source.isChunkLodEnabled();
        const enabled = ownerEnabled && chunkLodEnabled;
        const budget = nonNegativeInt(source.getTreeBudget());
        const retainedRecordCount = nonNegativeInt(source.getRetainedRecordCount());
        const retainedInstanceCount = nonNegativeInt(source.getRetainedInstanceCount());
        const waitingAssetInstanceCount = Math.min(
            retainedInstanceCount,
            nonNegativeInt(source.getWaitingAssetInstanceCount()),
        );
        const gltfReadyInstanceCount = retainedInstanceCount - waitingAssetInstanceCount;
        const gltfCloneCount = nonNegativeInt(source.getGltfCloneCount());
        const visibleLegacyProxyInstanceCount = Math.min(
            retainedInstanceCount,
            nonNegativeInt(source.getVisibleLegacyProxyInstanceCount()),
        );
        const legacyFarProxyEnabled = source.isLegacyFarProxyEnabled();

        snapshot.enabled = enabled;
        snapshot.retainedRecordCount = retainedRecordCount;
        snapshot.retainedInstanceCount = retainedInstanceCount;
        snapshot.gltfReadyInstanceCount = gltfReadyInstanceCount;
        snapshot.gltfCloneCount = gltfCloneCount;
        snapshot.visibleLegacyProxyInstanceCount = visibleLegacyProxyInstanceCount;
        snapshot.legacyFarProxyEnabled = legacyFarProxyEnabled;
        snapshot.verticalDetailWeight = clamp01(source.getVerticalDetailWeight());

        snapshot.productionAvailable = enabled
            && budget > 0
            && retainedRecordCount > 0
            && retainedInstanceCount > 0
            && gltfReadyInstanceCount > 0;
        snapshot.productionUnavailableReason = snapshot.productionAvailable
            ? ""
            : !ownerEnabled
                ? TREE_LAYER_DISABLED_REASON
                : !chunkLodEnabled
                    ? TREE_CHUNK_LOD_DISABLED_REASON
                    : budget <= 0
                        ? TREE_BUDGET_EMPTY_REASON
                        : retainedRecordCount <= 0 || retainedInstanceCount <= 0
                            ? TREE_RECORDS_EMPTY_REASON
                            : TREE_GLTF_PENDING_REASON;

        snapshot.simplifiedAvailable = legacyFarProxyEnabled
            && enabled
            && budget > 0
            && retainedRecordCount > 0
            && retainedInstanceCount > 0;
        snapshot.simplifiedUnavailableReason = snapshot.simplifiedAvailable
            ? ""
            : !legacyFarProxyEnabled
                ? TREE_PROXY_DISABLED_REASON
                : !ownerEnabled
                    ? TREE_LAYER_DISABLED_REASON
                    : !chunkLodEnabled
                        ? TREE_CHUNK_LOD_DISABLED_REASON
                        : budget <= 0
                            ? TREE_BUDGET_EMPTY_REASON
                            : TREE_PROXY_RECORDS_EMPTY_REASON;
        snapshot.simplifiedActive = snapshot.simplifiedAvailable
            && visibleLegacyProxyInstanceCount > 0;

        snapshot.schematicRecordCount = retainedRecordCount;
        snapshot.schematicSourceAvailable = retainedRecordCount > 0
            && retainedInstanceCount > 0;
        snapshot.schematicSourceUnavailableReason = snapshot.schematicSourceAvailable
            ? ""
            : TREE_SCHEMATIC_RECORDS_EMPTY_REASON;
        snapshot.schematicHostAvailable = this._schematicHostAvailable;
        snapshot.schematicHostUnavailableReason = this._schematicHostUnavailableReason;
        snapshot.schematicAvailable = snapshot.schematicSourceAvailable
            && this._schematicHostAvailable;
        snapshot.schematicUnavailableReason = snapshot.schematicAvailable
            ? ""
            : snapshot.schematicSourceAvailable
                ? this._schematicHostUnavailableReason
                : snapshot.schematicSourceUnavailableReason;

        snapshot.effectiveAvailable = snapshot.productionAvailable
            || snapshot.simplifiedAvailable;
        snapshot.effectiveUnavailableReason = snapshot.effectiveAvailable
            ? ""
            : snapshot.productionUnavailableReason;
        snapshot.topologyRevision = source.getTopologyRevision();
        return this._snapshot;
    }

    /** Pull-строки для ленивых read-only-мониторов Representation. */
    get productionStatus() {
        const snapshot = this.refresh();
        return snapshot.productionAvailable
            ? TREE_PRODUCTION_AVAILABLE_STATUS
            : snapshot.productionUnavailableReason;
    }

    get simplifiedStatus() {
        const snapshot = this.refresh();
        return snapshot.simplifiedAvailable
            ? TREE_SIMPLIFIED_AVAILABLE_STATUS
            : snapshot.simplifiedUnavailableReason;
    }

    get schematicStatus() {
        const snapshot = this.refresh();
        return snapshot.schematicAvailable
            ? TREE_SCHEMATIC_AVAILABLE_STATUS
            : snapshot.schematicUnavailableReason;
    }

    getTreeChunkRepresentationSnapshot() {
        return this.refresh();
    }

    getChunkRepresentationSnapshot(): Readonly<ChunkRepresentationSnapshot> {
        return this.refresh();
    }

    forEachSchematicPoint(visit: TreeSchematicPointVisitor) {
        this._source.forEachSchematicPoint(visit);
    }
}

type AssertTreeSnapshotMatchesGeneric =
    TreeChunkRepresentationSnapshot extends ChunkRepresentationSnapshot ? true : never;
export const TREE_CHUNK_REPRESENTATION_GENERIC_OK: AssertTreeSnapshotMatchesGeneric = true;
