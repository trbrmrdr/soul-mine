import type {
    ChunkRepresentationProvider,
    ChunkRepresentationSnapshot,
    ChunkRepresentationStage,
} from "../WorldField/ChunkRepresentation";

export const WORLD_WIND_CHUNK_REPRESENTATION_SCHEMA_VERSION = 1 as const;
export const WORLD_WIND_MAX_SUPPORTED_LOD_COUNT = 3 as const;
export const WORLD_WIND_MAX_SUPPORTED_LOD_INDEX = 2 as const;

const OWNER_DISABLED_REASON = "World Wind выключен";
const PARTICLE_LAYER_DISABLED_REASON = "Production-слой Wind Particles выключен";
const LEGACY_SLAB_REASON = "Region Grid недоступен, пока выбрана раскладка Legacy Slab";
const CONSUMER_UNAVAILABLE_REASON = "Потребитель частиц работает в Off/Local либо его доля World Wind равна нулю";
const OPACITY_UNAVAILABLE_REASON = "Прозрачность Wind Particles равна нулю";
const EMPTY_REGION_REASON = "Нет активных резидентных ячеек регионов Ground/Mid/Sky";
const EMPTY_POOL_REASON = "В упакованном пуле частиц Region Grid нет активных выборок";

/**
 * Wind has one production carrier (the packed Region Grid particle pool) and
 * one real schematic carrier (the owner Region Grid trace). Tracers, Density
 * and Hybrid are presentation policies of that same production carrier, not
 * extra Representation stages.
 */
export const WORLD_WIND_CHUNK_REPRESENTATION_STAGES: readonly ChunkRepresentationStage[] = [
    {
        id: "production",
        title: "Packed Ground / Mid / Sky particles",
        evidence: "WorldWindParticleRenderer упаковывает реальные резидентные XYZ-диапазоны в единый GPU-пул владельца",
        usesProductionCarrier: true,
        pbrPolicy: "never",
    },
    {
        id: "schematic",
        title: "Region Grid bounds and residency",
        evidence: "WorldWindRegionTraceView читает существующий WorldWindRegionSetLayout и его XYZ-окна Near/Mid/Far/Preload",
        usesProductionCarrier: false,
        pbrPolicy: "never",
    },
] as const;

export type WorldWindChunkRepresentationSnapshot = ChunkRepresentationSnapshot & {
    readonly ownerId: "world_wind";
    readonly layerId: "region_grid_particles";
    readonly spatialType: "volume_3d";
    readonly runtimeKind: "gpu_packed_xyz_regions";
    readonly requestedMode: "auto";
    readonly activeRegionCount: number;
    readonly residentCellCount: number;
    readonly visibleCellCount: number;
    readonly packedRangeCount: number;
    readonly activeParticleCount: number;
    readonly poolCapacity: number;
    readonly presentation: string;
    readonly regionGridActive: boolean;
    readonly legacySlabActive: boolean;
};

export type WorldWindChunkRepresentationSource = {
    isOwnerEnabled(): boolean;
    isParticleLayerEnabled(): boolean;
    isRegionGridActive(): boolean;
    isParticleConsumerActive(): boolean;
    isParticleOpacityVisible(): boolean;
    isParticleRendererVisible(): boolean;
    isTraceEnabled(): boolean;
    getActiveRegionCount(): number;
    getResidentCellCount(): number;
    getVisibleCellCount(): number;
    getPackedRangeCount(): number;
    getActiveParticleCount(): number;
    getPoolCapacity(): number;
    getPresentation(): string;
    getTopologyRevision(): string | number;
};

type MutableSnapshot = {
    -readonly [Key in keyof WorldWindChunkRepresentationSnapshot]:
        WorldWindChunkRepresentationSnapshot[Key];
};

const count = (value: number) => {
    const normalized = Math.floor(Number(value));
    return Number.isFinite(normalized) ? Math.max(0, normalized) : 0;
};

/** Read-only pull adapter; it creates no config, grid, renderer or update loop. */
export class WorldWindChunkRepresentationAdapter implements ChunkRepresentationProvider {
    private readonly _snapshot: WorldWindChunkRepresentationSnapshot = {
        schemaVersion: WORLD_WIND_CHUNK_REPRESENTATION_SCHEMA_VERSION,
        ownerId: "world_wind",
        layerId: "region_grid_particles",
        spatialType: "volume_3d",
        runtimeKind: "gpu_packed_xyz_regions",
        maximumSupportedLodCount: WORLD_WIND_MAX_SUPPORTED_LOD_COUNT,
        maximumSupportedLodIndex: WORLD_WIND_MAX_SUPPORTED_LOD_INDEX,
        activeLodCount: 0,
        activeMaximumLodIndex: -1,
        enabled: false,
        requestedMode: "auto",
        requestedAvailable: true,
        requestedUnavailableReason: "",
        effectiveMode: "auto",
        effectiveAvailable: false,
        effectiveUnavailableReason: OWNER_DISABLED_REASON,
        productionAvailable: false,
        productionUnavailableReason: OWNER_DISABLED_REASON,
        schematicAvailable: false,
        schematicUnavailableReason: OWNER_DISABLED_REASON,
        topologyRevision: 0,
        stages: WORLD_WIND_CHUNK_REPRESENTATION_STAGES,
        activeRegionCount: 0,
        residentCellCount: 0,
        visibleCellCount: 0,
        packedRangeCount: 0,
        activeParticleCount: 0,
        poolCapacity: 0,
        presentation: "tracers",
        regionGridActive: false,
        legacySlabActive: false,
    };

    constructor(private readonly _source: WorldWindChunkRepresentationSource) {}

    refresh(): Readonly<WorldWindChunkRepresentationSnapshot> {
        const source = this._source;
        const snapshot = this._snapshot as MutableSnapshot;
        const ownerEnabled = source.isOwnerEnabled();
        const particleLayerEnabled = source.isParticleLayerEnabled();
        const regionGridActive = source.isRegionGridActive();
        const particleConsumerActive = source.isParticleConsumerActive();
        const particleOpacityVisible = source.isParticleOpacityVisible();
        const rendererVisible = source.isParticleRendererVisible();
        const activeRegionCount = count(source.getActiveRegionCount());
        const residentCellCount = count(source.getResidentCellCount());
        const visibleCellCount = count(source.getVisibleCellCount());
        const packedRangeCount = count(source.getPackedRangeCount());
        const activeParticleCount = count(source.getActiveParticleCount());
        const poolCapacity = count(source.getPoolCapacity());

        snapshot.enabled = ownerEnabled && particleLayerEnabled;
        snapshot.regionGridActive = regionGridActive;
        snapshot.legacySlabActive = !regionGridActive;
        snapshot.activeRegionCount = activeRegionCount;
        snapshot.residentCellCount = residentCellCount;
        snapshot.visibleCellCount = visibleCellCount;
        snapshot.packedRangeCount = packedRangeCount;
        snapshot.activeParticleCount = activeParticleCount;
        snapshot.poolCapacity = poolCapacity;
        snapshot.presentation = source.getPresentation();
        snapshot.activeLodCount = regionGridActive ? WORLD_WIND_MAX_SUPPORTED_LOD_COUNT : 0;
        snapshot.activeMaximumLodIndex = regionGridActive ? WORLD_WIND_MAX_SUPPORTED_LOD_INDEX : -1;

        snapshot.productionAvailable = ownerEnabled
            && particleLayerEnabled
            && regionGridActive
            && particleConsumerActive
            && particleOpacityVisible
            && rendererVisible
            && activeRegionCount > 0
            && residentCellCount > 0
            && packedRangeCount > 0
            && activeParticleCount > 0
            && poolCapacity > 0;
        snapshot.productionUnavailableReason = snapshot.productionAvailable
            ? ""
            : !ownerEnabled
                ? OWNER_DISABLED_REASON
                : !particleLayerEnabled
                    ? PARTICLE_LAYER_DISABLED_REASON
                    : !regionGridActive
                        ? LEGACY_SLAB_REASON
                        : !particleConsumerActive
                            ? CONSUMER_UNAVAILABLE_REASON
                            : !particleOpacityVisible
                                ? OPACITY_UNAVAILABLE_REASON
                                : !rendererVisible
                                    ? "WorldWindParticleRenderer ещё не видим"
                                    : activeRegionCount <= 0 || residentCellCount <= 0
                                        ? EMPTY_REGION_REASON
                                        : EMPTY_POOL_REASON;

        snapshot.schematicAvailable = regionGridActive && activeRegionCount > 0;
        snapshot.schematicUnavailableReason = snapshot.schematicAvailable
            ? ""
            : !regionGridActive
                ? LEGACY_SLAB_REASON
                : "Нет включённого региона Ground/Mid/Sky для трассировки";

        if (snapshot.productionAvailable) {
            snapshot.effectiveMode = "production";
            snapshot.effectiveAvailable = true;
            snapshot.effectiveUnavailableReason = "";
        } else if (source.isTraceEnabled() && snapshot.schematicAvailable) {
            snapshot.effectiveMode = "schematic";
            snapshot.effectiveAvailable = true;
            snapshot.effectiveUnavailableReason = "";
        } else {
            snapshot.effectiveMode = "auto";
            snapshot.effectiveAvailable = false;
            snapshot.effectiveUnavailableReason = snapshot.productionUnavailableReason;
        }
        snapshot.topologyRevision = source.getTopologyRevision();
        return this._snapshot;
    }

    getWorldWindChunkRepresentationSnapshot() {
        return this.refresh();
    }

    getChunkRepresentationSnapshot(): Readonly<ChunkRepresentationSnapshot> {
        return this.refresh();
    }
}
