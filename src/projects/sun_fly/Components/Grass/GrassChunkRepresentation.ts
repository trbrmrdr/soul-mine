import type {
    ChunkRepresentationProvider,
    ChunkRepresentationSnapshot,
} from "../WorldField/ChunkRepresentation";

export const GRASS_CHUNK_REPRESENTATION_SCHEMA_VERSION = 1 as const;
/** Фактические канонические зоны Grass: Near / Mid / Far. */
export const GRASS_MAX_SUPPORTED_LOD_COUNT = 3 as const;
export const GRASS_MAX_SUPPORTED_LOD_INDEX = 2 as const;

export type GrassChunkRepresentationLayoutMode = "near_mid_far";

export type GrassChunkRepresentationStage = {
    readonly id: "production" | "simplified" | "schematic";
    readonly title: string;
    readonly evidence: string;
    readonly usesProductionCarrier: boolean;
    readonly pbrPolicy: "optional" | "never";
};

/**
 * Статическая декларация реально существующих представлений Grass. Она не
 * переключает runtime: у Grass нет force/preview-режима, поэтому selector не
 * создаётся, а Chunk Folder и карта читают только этот read-only descriptor.
 */
export const GRASS_CHUNK_REPRESENTATION_STAGES: readonly GrassChunkRepresentationStage[] = [
    {
        id: "production",
        title: "Blade renderer",
        evidence: "Canonical Near/Mid/Far camera tiles поверх общих uniform-параметров WorldField",
        usesProductionCarrier: true,
        pbrPolicy: "never",
    },
    {
        id: "simplified",
        title: "Reduced N / M / F density",
        evidence: "Тот же канонический root-prefix с уменьшенными бюджетами Mid/Far на чанк и смешиванием alpha coverage",
        usesProductionCarrier: true,
        pbrPolicy: "never",
    },
    {
        id: "schematic",
        title: "Authored density surface",
        evidence: "Детерминированные samples Grass Density × Ground Height Mask по canonical WorldField cells без второй texture и shader path",
        usesProductionCarrier: false,
        pbrPolicy: "never",
    },
] as const;

export type GrassChunkRepresentationSnapshot = {
    readonly schemaVersion: typeof GRASS_CHUNK_REPRESENTATION_SCHEMA_VERSION;
    readonly ownerId: "grass";
    readonly layerId: "ground_tiles";
    readonly spatialType: "surface_shell";
    readonly maximumSupportedLodCount: typeof GRASS_MAX_SUPPORTED_LOD_COUNT;
    readonly maximumSupportedLodIndex: typeof GRASS_MAX_SUPPORTED_LOD_INDEX;
    readonly layoutMode: GrassChunkRepresentationLayoutMode;
    readonly activeLodCount: number;
    readonly activeMaximumLodIndex: number;
    readonly enabled: boolean;
    /** У Grass нет сохранённого force-запроса: единственный режим — auto. */
    readonly requestedMode: "auto";
    readonly requestedAvailable: boolean;
    readonly requestedUnavailableReason: string;
    readonly effectiveMode: "auto";
    readonly effectiveAvailable: boolean;
    readonly effectiveUnavailableReason: string;
    readonly productionAvailable: boolean;
    readonly productionUnavailableReason: string;
    readonly simplifiedAvailable: boolean;
    readonly simplifiedUnavailableReason: string;
    readonly simplifiedActive: boolean;
    readonly schematicSourceAvailable: boolean;
    readonly schematicSourceUnavailableReason: string;
    readonly schematicHostAvailable: boolean;
    readonly schematicHostUnavailableReason: string;
    readonly schematicAvailable: boolean;
    readonly schematicUnavailableReason: string;
    readonly acceptedInstances: number;
    readonly submittedInstances: number;
    readonly topologyRevision: string | number;
    readonly stages: typeof GRASS_CHUNK_REPRESENTATION_STAGES;
};

/** Узкий source-интерфейс: adapter читает только эти production-факты Grass. */
export type GrassChunkRepresentationSource = {
    isEnabled(): boolean;
    isWorldAttached(): boolean;
    isSchematicSourceAvailable(): boolean;
    getSchematicSourceUnavailableReason(): string;
    sampleSchematicDensity(fieldX: number, fieldZ: number, chunkWorld: number): number;
    getAcceptedInstanceCount(): number;
    getSubmittedInstanceCount(): number;
    getNearPerChunk(): number;
    getMidPerChunk(): number;
    getFarPerChunk(): number;
    getTopologyRevision(): string | number;
};

const REASON_DISABLED = "Слой Grass выключен";
const REASON_NO_WORLD = "Порт мира Grass не подключён";
const REASON_NO_INSTANCES = "Инстансы травинок ещё не размещены";
const REASON_NO_SCHEMATIC_HOST = "Хост Schematic-представления не подключён";

const localizeGrassSourceReason = (reason: string) => {
    const normalized = reason.trim();
    if (normalized === "No grass world provider attached") {
        return "Провайдер мира Grass не подключён";
    }
    if (normalized === "Grass world port is not attached") return REASON_NO_WORLD;
    return normalized;
};

const clamp01 = (value: number) => {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(0, Math.min(1, number)) : 0;
};

/**
 * Маленький read-only adapter для Chunk Folder/карты по эталону
 * MorphMeshChunkRepresentationAdapter. Snapshot сохраняет identity; adapter не
 * создаёт mesh, texture, config или update-loop.
 */
export class GrassChunkRepresentationAdapter implements ChunkRepresentationProvider {
    private _schematicHostAvailable = false;
    private _schematicHostUnavailableReason = REASON_NO_SCHEMATIC_HOST;

    private readonly _snapshot: GrassChunkRepresentationSnapshot = {
        schemaVersion: GRASS_CHUNK_REPRESENTATION_SCHEMA_VERSION,
        ownerId: "grass",
        layerId: "ground_tiles",
        spatialType: "surface_shell",
        maximumSupportedLodCount: GRASS_MAX_SUPPORTED_LOD_COUNT,
        maximumSupportedLodIndex: GRASS_MAX_SUPPORTED_LOD_INDEX,
        layoutMode: "near_mid_far",
        activeLodCount: 3,
        activeMaximumLodIndex: 2,
        enabled: false,
        requestedMode: "auto",
        requestedAvailable: true,
        requestedUnavailableReason: "",
        effectiveMode: "auto",
        effectiveAvailable: false,
        effectiveUnavailableReason: REASON_DISABLED,
        productionAvailable: false,
        productionUnavailableReason: REASON_DISABLED,
        simplifiedAvailable: false,
        simplifiedUnavailableReason: REASON_DISABLED,
        simplifiedActive: false,
        schematicSourceAvailable: false,
        schematicSourceUnavailableReason: REASON_NO_WORLD,
        schematicHostAvailable: false,
        schematicHostUnavailableReason: REASON_NO_SCHEMATIC_HOST,
        schematicAvailable: false,
        schematicUnavailableReason: REASON_NO_SCHEMATIC_HOST,
        acceptedInstances: 0,
        submittedInstances: 0,
        topologyRevision: 0,
        stages: GRASS_CHUNK_REPRESENTATION_STAGES,
    };

    constructor(private readonly _source: GrassChunkRepresentationSource) {}

    /** Composition-root status only; adapter не владеет Map config. */
    setSchematicHostAvailability(available: boolean, unavailableReason = "") {
        this._schematicHostAvailable = available === true;
        this._schematicHostUnavailableReason = this._schematicHostAvailable
            ? ""
            : unavailableReason.trim() || REASON_NO_SCHEMATIC_HOST;
        this.refresh();
    }

    refresh() {
        const source = this._source;
        const snapshot = this._snapshot as any;
        const enabled = source.isEnabled();
        const worldAttached = source.isWorldAttached();
        const schematicSourceAvailable = source.isSchematicSourceAvailable();
        const schematicSourceUnavailableReason = schematicSourceAvailable
            ? ""
            : localizeGrassSourceReason(source.getSchematicSourceUnavailableReason())
                || REASON_NO_WORLD;
        const accepted = Math.max(0, Math.floor(Number(source.getAcceptedInstanceCount()) || 0));
        const submitted = Math.max(0, Math.min(
            accepted,
            Math.floor(Number(source.getSubmittedInstanceCount()) || 0),
        ));

        snapshot.layoutMode = "near_mid_far";
        snapshot.activeLodCount = GRASS_MAX_SUPPORTED_LOD_COUNT;
        snapshot.activeMaximumLodIndex = GRASS_MAX_SUPPORTED_LOD_INDEX;
        snapshot.enabled = enabled;
        snapshot.acceptedInstances = accepted;
        snapshot.submittedInstances = submitted;

        snapshot.productionAvailable = enabled && worldAttached && accepted > 0;
        snapshot.productionUnavailableReason = snapshot.productionAvailable
            ? ""
            : !enabled
                ? REASON_DISABLED
                : !worldAttached
                    ? REASON_NO_WORLD
                    : REASON_NO_INSTANCES;

        // Simplified — это реальный пониженный Mid/Far бюджет того же canonical
        // prefix, а не отдельная модель.
        const near = Math.max(0, Number(source.getNearPerChunk()) || 0);
        const mid = Math.max(0, Number(source.getMidPerChunk()) || 0);
        const far = Math.max(0, Number(source.getFarPerChunk()) || 0);
        snapshot.simplifiedAvailable = snapshot.productionAvailable;
        snapshot.simplifiedUnavailableReason = snapshot.simplifiedAvailable
            ? ""
            : snapshot.productionUnavailableReason;
        snapshot.simplifiedActive = snapshot.simplifiedAvailable && (mid < near || far < mid);

        snapshot.schematicSourceAvailable = schematicSourceAvailable;
        snapshot.schematicSourceUnavailableReason = schematicSourceUnavailableReason;
        snapshot.schematicHostAvailable = this._schematicHostAvailable;
        snapshot.schematicHostUnavailableReason = this._schematicHostUnavailableReason;
        snapshot.schematicAvailable = snapshot.schematicSourceAvailable
            && this._schematicHostAvailable;
        snapshot.schematicUnavailableReason = snapshot.schematicAvailable
            ? ""
            : snapshot.schematicSourceAvailable
                ? this._schematicHostUnavailableReason
                : snapshot.schematicSourceUnavailableReason;

        snapshot.requestedAvailable = true;
        snapshot.requestedUnavailableReason = "";
        snapshot.effectiveAvailable = snapshot.productionAvailable;
        snapshot.effectiveUnavailableReason = snapshot.productionUnavailableReason;
        snapshot.topologyRevision = source.getTopologyRevision();
        return this._snapshot;
    }

    getGrassChunkRepresentationSnapshot() {
        return this.refresh();
    }

    /** Плотность schematic-плоскости из owner-authored canonical sampler. */
    sampleSchematicDensity(fieldX: number, fieldZ: number, chunkWorld: number) {
        const snapshot = this.refresh();
        if (!snapshot.schematicSourceAvailable) return 0;
        return clamp01(this._source.sampleSchematicDensity(fieldX, fieldZ, chunkWorld));
    }

    /** Generic-контракт `WorldField/ChunkRepresentation` для Chunk Folder и карты. */
    getChunkRepresentationSnapshot(): Readonly<ChunkRepresentationSnapshot> {
        return this.refresh();
    }
}

// Compile-time контроль соответствия generic-форме. Assert живёт у владельца,
// потому что общий ChunkRepresentation.ts менять запрещено.
type AssertGrassSnapshotMatchesGenericContract =
    GrassChunkRepresentationSnapshot extends ChunkRepresentationSnapshot ? true : never;
export const GRASS_CHUNK_REPRESENTATION_CONTRACT_OK: AssertGrassSnapshotMatchesGenericContract = true;
