import type { WorldLayerSpatialType } from "./WorldLayerSnapshot";
import type { MorphMeshChunkRepresentationSnapshot } from "../MorphMesh/MorphMeshChunkRepresentation";

/**
 * Generic-контракт Representation для всех chunk-aware владельцев.
 *
 * Owner-снапшоты (эталон — MorphMeshChunkRepresentationSnapshot) могут нести
 * дополнительные поля, но обязаны структурно удовлетворять этой общей форме:
 * обычная `Chunks · Owner` Folder и карта читают только её и не знают
 * owner-специфику.
 */
export const CHUNK_REPRESENTATION_STAGE_IDS = ["production", "simplified", "schematic"] as const;
export type ChunkRepresentationStageId = (typeof CHUNK_REPRESENTATION_STAGE_IDS)[number];

export type ChunkRepresentationPbrPolicy = "optional" | "never";

/** Статическая декларация одной реально существующей стадии вида владельца. */
export type ChunkRepresentationStage = {
    readonly id: ChunkRepresentationStageId;
    readonly title: string;
    readonly evidence: string;
    readonly usesProductionCarrier: boolean;
    readonly pbrPolicy: ChunkRepresentationPbrPolicy;
};

export type ChunkRepresentationSnapshot = {
    readonly schemaVersion: number;
    readonly ownerId: string;
    readonly layerId: string;
    readonly spatialType: WorldLayerSpatialType;
    /** Capability владельца, а не приказ всегда создавать все уровни. */
    readonly maximumSupportedLodCount: number;
    readonly maximumSupportedLodIndex: number;
    readonly activeLodCount: number;
    readonly activeMaximumLodIndex: number;
    readonly enabled: boolean;
    /** Сохранённый запрос владельца (auto/принудительная ступень/схема). */
    readonly requestedMode: string;
    readonly requestedAvailable: boolean;
    readonly requestedUnavailableReason: string;
    /** Фактически применённый режим после availability-фолбэков. */
    readonly effectiveMode: string;
    readonly effectiveAvailable: boolean;
    readonly effectiveUnavailableReason: string;
    readonly productionAvailable: boolean;
    readonly productionUnavailableReason: string;
    /** Owner может уточнить Simplified отдельно от production carrier. */
    readonly simplifiedAvailable?: boolean;
    readonly simplifiedUnavailableReason?: string;
    readonly simplifiedActive?: boolean;
    readonly schematicAvailable: boolean;
    readonly schematicUnavailableReason: string;
    readonly topologyRevision: string | number;
    readonly stages: readonly ChunkRepresentationStage[];
};

/** Read-only проекция; provider не владеет config/apply/save владельца. */
export interface ChunkRepresentationProvider {
    getChunkRepresentationSnapshot(): Readonly<ChunkRepresentationSnapshot>;
}

// Compile-time контроль соответствия эталона generic-форме. Import type-only и
// стирается при сборке, runtime-цикла WorldField → MorphMesh не возникает.
type AssertMorphMeshEtalonMatches =
    MorphMeshChunkRepresentationSnapshot extends ChunkRepresentationSnapshot ? true : never;
export const CHUNK_REPRESENTATION_MORPH_ETALON_OK: AssertMorphMeshEtalonMatches = true;
