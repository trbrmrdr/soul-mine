import { Vector3 } from "three";

import type {
    WorldAuthoredSchematicChannel,
    WorldAuthoredSchematicQuery,
    WorldAuthoredSchematicSnapshot,
    WorldAuthoredSchematicSource,
    WorldAuthoredSchematicVector,
    WorldAuthoredSchematicVisitor,
    WorldAuthoredSchematicVolume,
} from "../WorldField/WorldAuthoredSchematicSource";
import type WorldWind from "./WorldWind";
import {
    WORLD_WIND_REGION_IDS,
    type WorldWindConfig,
    type WorldWindRegionConfig,
    type WorldWindRegionId,
} from "./WorldWindConfig";
import {
    WORLD_WIND_DEBUG_COLORS,
    WORLD_WIND_REGION_COLORS,
} from "./WorldWindGuiMeta";
import { createWorldWindSample } from "./WorldWindSystem";

export const WORLD_WIND_AUTHORED_VECTOR_GRID_XZ = 3 as const;
export const WORLD_WIND_AUTHORED_VECTOR_SAMPLE_CAP = (
    WORLD_WIND_REGION_IDS.length
    * WORLD_WIND_AUTHORED_VECTOR_GRID_XZ
    * WORLD_WIND_AUTHORED_VECTOR_GRID_XZ
) as 27;

export const WORLD_WIND_AUTHORED_SCHEMATIC_CHANNELS: readonly WorldAuthoredSchematicChannel[] = [
    {
        id: "ground",
        label: "Ground",
        description: "Фиксированный authored AABB региона Ground; не зависит от Camera и residency.",
        color: WORLD_WIND_REGION_COLORS.ground,
        shape: "volume",
        defaultEnabled: true,
    },
    {
        id: "mid",
        label: "Mid",
        description: "Фиксированный authored AABB региона Mid; не является окном Near/Mid/Far.",
        color: WORLD_WIND_REGION_COLORS.mid,
        shape: "volume",
        defaultEnabled: true,
    },
    {
        id: "sky",
        label: "Sky",
        description: "Фиксированный authored AABB региона Sky с реальными Y-границами owner config.",
        color: WORLD_WIND_REGION_COLORS.sky,
        shape: "volume",
        defaultEnabled: true,
    },
    {
        id: "vectors",
        label: "Vectors",
        description: "Детерминированная редкая lattice канонического World Wind sampler; по умолчанию выключена.",
        color: WORLD_WIND_DEBUG_COLORS.resolved,
        shape: "vector",
        defaultEnabled: false,
    },
] as const;

type MutableSnapshot = {
    -readonly [Key in keyof WorldAuthoredSchematicSnapshot]: WorldAuthoredSchematicSnapshot[Key];
};

type MutableVolume = {
    -readonly [Key in keyof WorldAuthoredSchematicVolume]: WorldAuthoredSchematicVolume[Key];
};

type MutableVector = {
    -readonly [Key in keyof WorldAuthoredSchematicVector]: WorldAuthoredSchematicVector[Key];
};

type ResolvedRegionBounds = {
    minX: number;
    minY: number;
    minZ: number;
    maxX: number;
    maxY: number;
    maxZ: number;
};

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const HASH_NUMBER_SCALE = 100000;

const mixHashInteger = (hash: number, value: number) => (
    Math.imul(hash ^ (value | 0), FNV_PRIME) >>> 0
);

const mixHashNumber = (hash: number, value: number) => mixHashInteger(
    hash,
    Number.isFinite(value) ? Math.round(value * HASH_NUMBER_SCALE) : 0,
);

const mixHashBoolean = (hash: number, value: boolean) => mixHashInteger(hash, value ? 1 : 0);

const mixHashString = (hash: number, value: string) => {
    let result = hash;
    for (let index = 0; index < value.length; index++) {
        result = mixHashInteger(result, value.charCodeAt(index));
    }
    return result;
};

const finiteBudget = (value: number, hardCap: number) => {
    const normalized = Math.floor(Number(value));
    return Number.isFinite(normalized)
        ? Math.max(0, Math.min(hardCap, normalized))
        : 0;
};

const hasFiniteBounds = (bounds: Readonly<ResolvedRegionBounds>) => (
    Number.isFinite(bounds.minX)
    && Number.isFinite(bounds.minY)
    && Number.isFinite(bounds.minZ)
    && Number.isFinite(bounds.maxX)
    && Number.isFinite(bounds.maxY)
    && Number.isFinite(bounds.maxZ)
    && bounds.maxX > bounds.minX
    && bounds.maxY > bounds.minY
    && bounds.maxZ > bounds.minZ
);

const overlapsBounds = (
    a: Readonly<ResolvedRegionBounds>,
    b: Readonly<ResolvedRegionBounds>,
) => (
    a.maxX >= b.minX
    && a.minX <= b.maxX
    && a.maxY >= b.minY
    && a.minY <= b.maxY
    && a.maxZ >= b.minZ
    && a.minZ <= b.maxZ
);

const hashVerticalProfile = (
    hash: number,
    profile: Readonly<WorldWindConfig["vertical_profiles"]["surface"]>,
) => {
    let result = hash;
    result = mixHashNumber(result, profile.speed_multiplier);
    result = mixHashNumber(result, profile.direction_offset_deg);
    result = mixHashNumber(result, profile.variation_multiplier);
    result = mixHashNumber(result, profile.vertical_multiplier);
    return mixHashNumber(result, profile.density_multiplier);
};

/**
 * Owner-side authored source. It reads config and the canonical sampler only;
 * particle Region Layout, Camera, residency and retained records are absent.
 */
export class WorldWindAuthoredSchematicSource implements WorldAuthoredSchematicSource {
    readonly ownerId = "world_wind" as const;
    readonly layerId = "region_grid_particles" as const;
    readonly channels = WORLD_WIND_AUTHORED_SCHEMATIC_CHANNELS;

    private readonly _snapshot: WorldAuthoredSchematicSnapshot = {
        ownerId: this.ownerId,
        layerId: this.layerId,
        available: false,
        unavailableReason: "Region Grid ещё не проверен.",
        authoredRevision: 0,
    };
    private readonly _regionBounds: Record<WorldWindRegionId, ResolvedRegionBounds> = {
        ground: { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 },
        mid: { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 },
        sky: { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 },
    };
    private readonly _volumes: Record<WorldWindRegionId, MutableVolume> = {
        ground: this._createVolume("ground"),
        mid: this._createVolume("mid"),
        sky: this._createVolume("sky"),
    };
    private readonly _vectors: MutableVector[] = [];
    private readonly _samplePosition = new Vector3();
    private readonly _sample = createWorldWindSample();

    constructor(private readonly _owner: WorldWind) {
        for (let regionIndex = 0; regionIndex < WORLD_WIND_REGION_IDS.length; regionIndex++) {
            const regionId = WORLD_WIND_REGION_IDS[regionIndex];
            for (let z = 0; z < WORLD_WIND_AUTHORED_VECTOR_GRID_XZ; z++) {
                for (let x = 0; x < WORLD_WIND_AUTHORED_VECTOR_GRID_XZ; x++) {
                    this._vectors.push({
                        id: `world_wind.vector.${regionId}.${z}.${x}`,
                        channelId: "vectors",
                        kind: "vector",
                        startX: 0,
                        startY: 0,
                        startZ: 0,
                        vectorX: 0,
                        vectorY: 0,
                        vectorZ: 0,
                        strength: 0,
                    });
                }
            }
        }
    }

    getWorldAuthoredSchematicSnapshot(): Readonly<WorldAuthoredSchematicSnapshot> {
        const snapshot = this._snapshot as MutableSnapshot;
        const config = this._owner.config;
        const origin = this._owner.worldField.origin;
        const cellSize = Number(this._owner.worldField.chunkConfig.chunkSize);
        const originAvailable = Number.isFinite(origin.x)
            && Number.isFinite(origin.y)
            && Number.isFinite(origin.z);
        const cellAvailable = Number.isFinite(cellSize) && cellSize > 0;
        let enabledRegionCount = 0;
        for (const regionId of WORLD_WIND_REGION_IDS) {
            if (config.region_grid.regions[regionId].enabled) enabledRegionCount++;
        }

        snapshot.available = config.visualization.layout_mode === "world_regions_v1"
            && originAvailable
            && cellAvailable
            && enabledRegionCount > 0;
        snapshot.unavailableReason = snapshot.available
            ? ""
            : config.visualization.layout_mode !== "world_regions_v1"
                ? "Wind authored source недоступен: выбрана Legacy Slab · Migration; карта поддерживает только World Region Grid."
                : !originAvailable
                    ? "Wind authored source недоступен: canonical origin WorldField содержит некорректные координаты."
                    : !cellAvailable
                        ? "Wind authored source недоступен: canonical base cell WorldField не задан."
                        : "Wind authored source недоступен: в Region Grid нет включённых регионов Ground/Mid/Sky.";
        snapshot.authoredRevision = this._resolveAuthoredRevision(config, cellSize);
        return this._snapshot;
    }

    forEachWorldAuthoredSchematicDatum(
        query: Readonly<WorldAuthoredSchematicQuery>,
        visitor: WorldAuthoredSchematicVisitor,
    ) {
        if (!this.getWorldAuthoredSchematicSnapshot().available) return;
        if (!hasFiniteBounds(query.bounds)) return;

        const totalBudget = finiteBudget(query.budget.maxTotal, Number.MAX_SAFE_INTEGER);
        const volumeBudget = finiteBudget(query.budget.maxVolumes, WORLD_WIND_REGION_IDS.length);
        const vectorBudget = finiteBudget(
            query.budget.maxVectors,
            WORLD_WIND_AUTHORED_VECTOR_SAMPLE_CAP,
        );
        if (totalBudget <= 0) return;

        const config = this._owner.config;
        let totalCount = 0;
        let volumeCount = 0;
        let accepting = true;

        for (const regionId of WORLD_WIND_REGION_IDS) {
            const region = config.region_grid.regions[regionId];
            if (!region.enabled) continue;
            const bounds = this._resolveRegionBounds(region, query, this._regionBounds[regionId]);
            if (!hasFiniteBounds(bounds) || !overlapsBounds(bounds, query.bounds)) continue;
            if (!query.isChannelEnabled(regionId)) continue;
            if (totalCount >= totalBudget || volumeCount >= volumeBudget) break;
            const volume = this._volumes[regionId];
            volume.centerX = (bounds.minX + bounds.maxX) * 0.5;
            volume.centerY = (bounds.minY + bounds.maxY) * 0.5;
            volume.centerZ = (bounds.minZ + bounds.maxZ) * 0.5;
            volume.sizeX = bounds.maxX - bounds.minX;
            volume.sizeY = bounds.maxY - bounds.minY;
            volume.sizeZ = bounds.maxZ - bounds.minZ;
            totalCount++;
            volumeCount++;
            accepting = visitor(volume);
            if (!accepting) return;
        }

        // The guard precedes every sampler call: disabled Vectors is exactly zero cost.
        if (!query.isChannelEnabled("vectors") || vectorBudget <= 0) return;

        let vectorCount = 0;
        let sampleCount = 0;
        for (let regionIndex = 0; regionIndex < WORLD_WIND_REGION_IDS.length; regionIndex++) {
            const regionId = WORLD_WIND_REGION_IDS[regionIndex];
            const region = config.region_grid.regions[regionId];
            if (!region.enabled) continue;
            const bounds = this._resolveRegionBounds(region, query, this._regionBounds[regionId]);
            if (!hasFiniteBounds(bounds) || !overlapsBounds(bounds, query.bounds)) continue;
            const minX = Math.max(bounds.minX, query.bounds.minX);
            const maxX = Math.min(bounds.maxX, query.bounds.maxX);
            const minZ = Math.max(bounds.minZ, query.bounds.minZ);
            const maxZ = Math.min(bounds.maxZ, query.bounds.maxZ);
            if (maxX <= minX || maxZ <= minZ) continue;
            const sampleY = (bounds.minY + bounds.maxY) * 0.5;

            for (let z = 0; z < WORLD_WIND_AUTHORED_VECTOR_GRID_XZ; z++) {
                for (let x = 0; x < WORLD_WIND_AUTHORED_VECTOR_GRID_XZ; x++) {
                    if (totalCount >= totalBudget
                        || vectorCount >= vectorBudget
                        || sampleCount >= WORLD_WIND_AUTHORED_VECTOR_SAMPLE_CAP) return;
                    const sampleX = minX + (x + 0.5) / WORLD_WIND_AUTHORED_VECTOR_GRID_XZ * (maxX - minX);
                    const sampleZ = minZ + (z + 0.5) / WORLD_WIND_AUTHORED_VECTOR_GRID_XZ * (maxZ - minZ);
                    this._samplePosition.set(sampleX, sampleY, sampleZ);
                    this._owner.sampleAuthoredWorld(this._samplePosition, this._sample);
                    sampleCount++;
                    if (!this._sample.enabled || this._sample.final.lengthSq() <= 1e-12) continue;

                    const vectorIndex = regionIndex
                        * WORLD_WIND_AUTHORED_VECTOR_GRID_XZ
                        * WORLD_WIND_AUTHORED_VECTOR_GRID_XZ
                        + z * WORLD_WIND_AUTHORED_VECTOR_GRID_XZ
                        + x;
                    const vector = this._vectors[vectorIndex];
                    vector.startX = sampleX;
                    vector.startY = sampleY;
                    vector.startZ = sampleZ;
                    vector.vectorX = this._sample.final.x;
                    vector.vectorY = this._sample.final.y;
                    vector.vectorZ = this._sample.final.z;
                    vector.strength = this._sample.strength01;
                    totalCount++;
                    vectorCount++;
                    accepting = visitor(vector);
                    if (!accepting) return;
                }
            }
        }
    }

    private _createVolume(regionId: WorldWindRegionId): MutableVolume {
        return {
            id: `world_wind.region.${regionId}`,
            channelId: regionId,
            kind: "volume",
            centerX: 0,
            centerY: 0,
            centerZ: 0,
            sizeX: 0,
            sizeY: 0,
            sizeZ: 0,
            shape: "box",
        };
    }

    private _resolveRegionBounds(
        region: Readonly<WorldWindRegionConfig>,
        query: Readonly<WorldAuthoredSchematicQuery>,
        out: ResolvedRegionBounds,
    ) {
        const origin = this._owner.worldField.origin;
        const cellSize = Number(this._owner.worldField.chunkConfig.chunkSize);
        const baseCellY = Math.round(region.base_cell_y);
        const heightCells = Math.max(1, Math.round(region.height_cells));
        out.minY = origin.y + (baseCellY - 0.5) * cellSize;
        out.maxY = origin.y + (baseCellY + heightCells - 0.5) * cellSize;

        if (region.coverage === "world_stratum") {
            out.minX = query.bounds.minX;
            out.maxX = query.bounds.maxX;
            out.minZ = query.bounds.minZ;
            out.maxZ = query.bounds.maxZ;
            return out;
        }

        const sizeCellsX = Math.max(1, Math.round(region.size_cells_x));
        const sizeCellsZ = Math.max(1, Math.round(region.size_cells_z));
        const minCellX = Math.round(region.center_cell_x) - Math.floor(sizeCellsX * 0.5);
        const minCellZ = Math.round(region.center_cell_z) - Math.floor(sizeCellsZ * 0.5);
        out.minX = origin.x + (minCellX - 0.5) * cellSize;
        out.maxX = origin.x + (minCellX + sizeCellsX - 0.5) * cellSize;
        out.minZ = origin.z + (minCellZ - 0.5) * cellSize;
        out.maxZ = origin.z + (minCellZ + sizeCellsZ - 0.5) * cellSize;
        return out;
    }

    private _resolveAuthoredRevision(config: Readonly<WorldWindConfig>, cellSize: number) {
        let hash = FNV_OFFSET;
        const origin = this._owner.worldField.origin;
        hash = mixHashString(hash, config.visualization.layout_mode);
        hash = mixHashNumber(hash, origin.x);
        hash = mixHashNumber(hash, origin.y);
        hash = mixHashNumber(hash, origin.z);
        hash = mixHashNumber(hash, cellSize);

        for (const regionId of WORLD_WIND_REGION_IDS) {
            const region = config.region_grid.regions[regionId];
            hash = mixHashString(hash, regionId);
            hash = mixHashBoolean(hash, region.enabled);
            hash = mixHashString(hash, region.profile);
            hash = mixHashString(hash, region.coverage);
            hash = mixHashNumber(hash, region.center_cell_x);
            hash = mixHashNumber(hash, region.center_cell_z);
            hash = mixHashNumber(hash, region.size_cells_x);
            hash = mixHashNumber(hash, region.size_cells_z);
            hash = mixHashNumber(hash, region.base_cell_y);
            hash = mixHashNumber(hash, region.height_cells);
            hash = mixHashNumber(hash, region.edge_fade_cells);
            hash = mixHashNumber(hash, region.priority);
        }

        hash = mixHashNumber(hash, config.base.direction_to_deg);
        hash = mixHashNumber(hash, config.base.speed);
        hash = mixHashNumber(hash, config.base.vertical_speed);
        hash = mixHashBoolean(hash, config.gust.enabled);
        hash = mixHashNumber(hash, config.gust.seed);
        hash = mixHashNumber(hash, config.gust.strength);
        hash = mixHashNumber(hash, config.gust.scale);
        hash = mixHashNumber(hash, config.gust.vertical_scale);
        hash = mixHashNumber(hash, config.gust.speed);
        hash = mixHashNumber(hash, config.gust.sharpness);
        hash = mixHashBoolean(hash, config.noise.enabled);
        hash = mixHashNumber(hash, config.noise.seed);
        hash = mixHashNumber(hash, config.noise.strength);
        hash = mixHashNumber(hash, config.noise.vertical_strength);
        hash = mixHashNumber(hash, config.noise.scale);
        hash = mixHashNumber(hash, config.noise.vertical_scale);
        hash = mixHashNumber(hash, config.noise.speed);
        hash = mixHashNumber(hash, config.noise.octaves);
        hash = mixHashNumber(hash, config.noise.advection);
        hash = mixHashBoolean(hash, config.density.enabled);
        hash = mixHashNumber(hash, config.density.seed);
        hash = mixHashNumber(hash, config.density.scale);
        hash = mixHashNumber(hash, config.density.vertical_scale);
        hash = mixHashNumber(hash, config.density.speed);
        hash = mixHashNumber(hash, config.density.octaves);
        hash = mixHashNumber(hash, config.density.coverage);
        hash = mixHashNumber(hash, config.density.softness);
        hash = mixHashNumber(hash, config.density.influence);
        hash = mixHashNumber(hash, config.density.floor);
        hash = mixHashString(hash, config.density.external_mode);
        hash = mixHashNumber(hash, config.density.external_mix);
        hash = mixHashNumber(hash, config.density.external_surface_full_height);
        hash = mixHashNumber(hash, config.density.external_surface_fade_height);
        hash = mixHashBoolean(hash, config.vertical_profiles.enabled);
        hash = mixHashNumber(hash, config.vertical_profiles.surface_full_height);
        hash = mixHashNumber(hash, config.vertical_profiles.surface_fade_height);
        hash = mixHashNumber(hash, config.vertical_profiles.cloud_fade_height);
        hash = hashVerticalProfile(hash, config.vertical_profiles.surface);
        hash = hashVerticalProfile(hash, config.vertical_profiles.air);
        return hashVerticalProfile(hash, config.vertical_profiles.cloud);
    }
}

export default WorldWindAuthoredSchematicSource;
