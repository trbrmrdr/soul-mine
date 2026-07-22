import type {
    ChunkRepresentationProvider,
    ChunkRepresentationSnapshot,
    ChunkRepresentationStage,
} from "../WorldField/ChunkRepresentation";

export const CLOUD_FIELD_CHUNK_REPRESENTATION_SCHEMA_VERSION = 1 as const;
export const CLOUD_FIELD_MAX_SUPPORTED_LOD_COUNT = 1 as const;
export const CLOUD_FIELD_MAX_SUPPORTED_LOD_INDEX = 0 as const;

/**
 * Статическая декларация представлений CloudField. LOD-ступеней у облаков нет
 * (качество screen_scale/steps не является LOD), force/preview не capability;
 * режим всегда `auto`.
 */
export const CLOUD_FIELD_CHUNK_REPRESENTATION_STAGES: readonly ChunkRepresentationStage[] = [
    {
        id: "production",
        title: "Fullscreen cloud raymarch",
        evidence: "CloudScreenPass обрабатывает интервалы спроса Upper/Island",
        usesProductionCarrier: true,
        pbrPolicy: "never",
    },
    {
        id: "simplified",
        title: "Reduced-quality pass",
        evidence: "Тот же проход с уменьшенными screen_scale / screen_steps",
        usesProductionCarrier: true,
        pbrPolicy: "never",
    },
    {
        id: "schematic",
        title: "Vertical-bounds volumes",
        evidence: "Объёмы resolveCloudFieldVerticalBounds без GPU state field",
        usesProductionCarrier: false,
        pbrPolicy: "never",
    },
] as const;

export type CloudFieldChunkRepresentationSnapshot = ChunkRepresentationSnapshot & {
    readonly ownerId: "cloud_field";
    readonly layerId: "screen_intervals";
    readonly spatialType: "fullscreen_field";
    readonly simplifiedActive: boolean;
    readonly upperPlanned: boolean;
    readonly islandRequested: boolean;
    readonly islandAvailable: boolean;
    readonly screenScale: number;
    readonly screenSteps: number;
    readonly schematicSourceAvailable: boolean;
    readonly schematicSourceUnavailableReason: string;
    readonly schematicHostAvailable: boolean;
    readonly schematicHostUnavailableReason: string;
};

/** Узкий source-порт: адаптер не тянет config/pass напрямую. */
export type CloudFieldChunkRepresentationSource = {
    isEnabled(): boolean;
    isScreenEnabled(): boolean;
    isCloudMarchEnabled(): boolean;
    isPassPublished(): boolean;
    isUpperPlanned(): boolean;
    isIslandRequested(): boolean;
    isIslandAvailable(): boolean;
    getScreenScale(): number;
    getScreenSteps(): number;
    getTopologyRevision(): string | number;
};

type MutableSnapshot = {
    -readonly [Key in keyof CloudFieldChunkRepresentationSnapshot]:
        CloudFieldChunkRepresentationSnapshot[Key];
};

/**
 * Маленький read-only adapter для `Cloud Intervals` и карты. Snapshot сохраняет identity и
 * обновляется in-place; adapter не создаёт pass, texture, config или update-loop.
 */
export class CloudFieldChunkRepresentationAdapter implements ChunkRepresentationProvider {
    private _schematicHostAvailable = false;
    private _schematicHostUnavailableReason = "Хост Schematic-представления не подключён";

    private readonly _snapshot: CloudFieldChunkRepresentationSnapshot = {
        schemaVersion: CLOUD_FIELD_CHUNK_REPRESENTATION_SCHEMA_VERSION,
        ownerId: "cloud_field",
        layerId: "screen_intervals",
        spatialType: "fullscreen_field",
        maximumSupportedLodCount: CLOUD_FIELD_MAX_SUPPORTED_LOD_COUNT,
        maximumSupportedLodIndex: CLOUD_FIELD_MAX_SUPPORTED_LOD_INDEX,
        activeLodCount: CLOUD_FIELD_MAX_SUPPORTED_LOD_COUNT,
        activeMaximumLodIndex: CLOUD_FIELD_MAX_SUPPORTED_LOD_INDEX,
        enabled: false,
        requestedMode: "auto",
        requestedAvailable: true,
        requestedUnavailableReason: "",
        effectiveMode: "auto",
        effectiveAvailable: false,
        effectiveUnavailableReason: "CloudField выключен",
        productionAvailable: false,
        productionUnavailableReason: "CloudField выключен",
        schematicAvailable: false,
        schematicUnavailableReason: "Хост Schematic-представления не подключён",
        topologyRevision: "",
        stages: CLOUD_FIELD_CHUNK_REPRESENTATION_STAGES,
        simplifiedActive: false,
        upperPlanned: false,
        islandRequested: false,
        islandAvailable: false,
        screenScale: 1,
        screenSteps: 1,
        schematicSourceAvailable: false,
        schematicSourceUnavailableReason: "CloudField выключен",
        schematicHostAvailable: false,
        schematicHostUnavailableReason: "Хост Schematic-представления не подключён",
    };

    constructor(private readonly _source: CloudFieldChunkRepresentationSource) {}

    /** Composition-root status only; хост не владеет config CloudField. */
    setSchematicHostAvailability(available: boolean, unavailableReason = "") {
        this._schematicHostAvailable = available === true;
        this._schematicHostUnavailableReason = this._schematicHostAvailable
            ? ""
            : unavailableReason.trim() || "Хост Schematic-представления не подключён";
        this.refresh();
    }

    refresh() {
        const source = this._source;
        const snapshot = this._snapshot as MutableSnapshot;
        const enabled = source.isEnabled();
        const screenEnabled = source.isScreenEnabled();
        const marchEnabled = source.isCloudMarchEnabled();
        const passPublished = source.isPassPublished();
        const upperPlanned = source.isUpperPlanned();
        const islandRequested = source.isIslandRequested();

        snapshot.enabled = enabled && screenEnabled && marchEnabled;
        snapshot.upperPlanned = upperPlanned;
        snapshot.islandRequested = islandRequested;
        snapshot.islandAvailable = source.isIslandAvailable();
        snapshot.screenScale = Number(source.getScreenScale()) || 0;
        snapshot.screenSteps = Math.max(1, Math.floor(Number(source.getScreenSteps()) || 1));
        // Качество ниже полного — честная simplified-стадия того же pass.
        snapshot.simplifiedActive = snapshot.screenScale < 1;

        snapshot.productionAvailable = snapshot.enabled
            && passPublished
            && (upperPlanned || islandRequested);
        snapshot.productionUnavailableReason = snapshot.productionAvailable
            ? ""
            : !enabled
                ? "CloudField выключен"
                : !screenEnabled
                    // Slab может продолжать питать атмосферный resolver при
                    // выключенном renderer; формулировка из CHUNK_SYSTEM.md.
                    ? "Границы Cloud сохранены · renderer выключен"
                    : !marchEnabled
                        ? "Cloud march выключен"
                        : !(upperPlanned || islandRequested)
                            ? "Оба интервала выключены (режим/эксперимент)"
                            : "Cloud screen pass ещё не опубликовал кадр";

        snapshot.schematicSourceAvailable = enabled;
        snapshot.schematicSourceUnavailableReason = enabled ? "" : "CloudField выключен";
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

    getCloudFieldChunkRepresentationSnapshot() {
        return this.refresh();
    }

    /** Generic-контракт `WorldField/ChunkRepresentation` для Folder и карты. */
    getChunkRepresentationSnapshot(): Readonly<ChunkRepresentationSnapshot> {
        return this.refresh();
    }
}
