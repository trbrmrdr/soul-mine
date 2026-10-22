import { stableSpawnRank } from "../WorldGeneration/SeamlessSpawnContract";
import { shapeTreeDensity, TreeDensityField } from "./TreeDensityField";
import type { WorldVisualLabConfig } from "./WorldVisualLabConfig";

/** Верхняя граница проверок canonical slots за один синхронный authored-обход. */
export const TREE_GROUND_LAYOUT_HARD_CANDIDATE_BUDGET = 65536 as const;

export type TreeGroundLayoutChunk = Readonly<{
    chunkX: number;
    chunkZ: number;
    centerX: number;
    centerZ: number;
    size: number;
}>;

export type TreeGroundDynamicExclusion = Readonly<{
    centerX: number;
    centerZ: number;
    radius: number;
}>;

/**
 * Минимальный sampler generation-layout. Production передаёт runtime surface,
 * authored source — camera-independent static surface.
 */
export type TreeGroundLayoutSamplingPort = Readonly<{
    groundMaskContextAvailable: boolean;
    sampleHeightField(fieldX: number, fieldZ: number): number;
    sampleGroundHeightMaskAtField(fieldX: number, fieldZ: number): number;
    /**
     * Raw tree density из канала WorldFieldChunk (`tree_density`), если world
     * публикует его; `null`/отсутствие — layout считает тот же шум сам.
     */
    sampleTreeDensityRawAtField?(fieldX: number, fieldZ: number): number | null;
}>;

export type TreeGroundLayoutRequest = Readonly<{
    config: Readonly<WorldVisualLabConfig["trees"]>;
    speciesIds: readonly string[];
    /** Число cells, между которыми production распределяет общий count. */
    populationCellCount: number;
    sampling: TreeGroundLayoutSamplingPort;
    /** Runtime focus exclusion; authored-каталог всегда передаёт null. */
    exclusion: TreeGroundDynamicExclusion | null;
}>;

export type TreeGroundCanonicalSlot = {
    canonicalId: string;
    numericId: number;
    chunkX: number;
    chunkZ: number;
    slot: number;
    fieldX: number;
    fieldZ: number;
    localHeight: number;
    density: number;
    speciesId: string;
    rank: number;
    yaw: number;
};

export type TreeGroundCanonicalSlotVisitor = (
    slot: Readonly<TreeGroundCanonicalSlot>,
) => boolean;

const normalizeCandidateBudget = (value: number) => {
    const finite = Math.floor(Number(value));
    return Number.isFinite(finite)
        ? Math.max(0, Math.min(TREE_GROUND_LAYOUT_HARD_CANDIDATE_BUDGET, finite))
        : 0;
};

const hash01 = (x: number, z: number, seed: number, salt = 0) => {
    let hash = Math.imul((x | 0) ^ seed, 0x45d9f3b);
    hash = Math.imul(hash ^ (z | 0), 0x45d9f3b);
    hash = Math.imul(hash ^ salt, 0x45d9f3b);
    hash ^= hash >>> 16;
    // 0xffffffff намеренно сохраняет прежнюю production-последовательность.
    return (hash >>> 0) / 0xffffffff;
};

const numericCanonicalId = (chunkX: number, chunkZ: number, slot: number) => (
    ((chunkX * 73856093) ^ (chunkZ * 19349663) ^ (slot * 83492791)) | 0
);

export const getTreeGroundCanonicalSlotId = (
    chunkX: number,
    chunkZ: number,
    slot: number,
    seed: number,
) => `trees.ground:${chunkX}:${chunkZ}:${slot}:${seed}`;

/**
 * Единый deterministic generation-layout наземных Trees.
 *
 * Класс не знает о Camera, retained records, GLTF или Map. Разница production
 * и authored вызовов исчерпывается sampling-port и optional exclusion.
 */
export class TreeGroundAuthoredLayout {
    private readonly _density = new TreeDensityField();

    getCandidateSlotCount(request: Readonly<TreeGroundLayoutRequest>) {
        const config = request.config;
        if (config.count <= 0 || request.speciesIds.length === 0) return 0;
        const cells = Math.max(1, Math.floor(request.populationCellCount));
        const groundMaskMode = request.sampling.groundMaskContextAvailable
            ? config.ground_mask_mode
            : "off";
        const usesOwnDensity = groundMaskMode !== "replace" && config.density_enabled;
        const expectedDensity = usesOwnDensity
            ? Math.max(0.1, config.density_coverage)
            : 1;
        return Math.max(1, Math.ceil(config.count / cells / expectedDensity));
    }

    getCameraIndependentRevision(
        config: Readonly<WorldVisualLabConfig["trees"]>,
        speciesIds: readonly string[],
        populationCellCount: number,
        worldRevision: string | number,
    ) {
        return [
            "tree-ground-authored-layout-v1",
            config.count,
            Math.max(1, Math.floor(populationCellCount)),
            config.density_enabled ? 1 : 0,
            config.ground_mask_mode,
            config.density_seed,
            config.density_scale_ch.toFixed(6),
            config.density_coverage.toFixed(6),
            config.density_softness.toFixed(6),
            speciesIds.join(","),
            worldRevision,
        ].join("|");
    }

    sampleOwnDensityAtField(
        fieldX: number,
        fieldZ: number,
        chunkSize: number,
        config: Readonly<WorldVisualLabConfig["trees"]>,
    ) {
        return this._density.sample(fieldX, fieldZ, chunkSize, config);
    }

    sampleDistributionDensityAtField(
        fieldX: number,
        fieldZ: number,
        chunkSize: number,
        config: Readonly<WorldVisualLabConfig["trees"]>,
        sampling: Readonly<TreeGroundLayoutSamplingPort>,
    ) {
        const groundMaskMode = sampling.groundMaskContextAvailable
            ? config.ground_mask_mode
            : "off";
        const ownDensity = groundMaskMode === "replace"
            ? 1
            : this._sampleOwnDensity(fieldX, fieldZ, chunkSize, config, sampling);
        const groundDensity = groundMaskMode === "off"
            ? 1
            : sampling.sampleGroundHeightMaskAtField(fieldX, fieldZ);
        if (groundMaskMode === "replace") return groundDensity;
        if (groundMaskMode === "multiply") return ownDensity * groundDensity;
        return ownDensity;
    }

    /** Канал мира (если опубликован) → тот же raw-шум без пересчёта; иначе owner-sampler. */
    private _sampleOwnDensity(
        fieldX: number,
        fieldZ: number,
        chunkSize: number,
        config: Readonly<WorldVisualLabConfig["trees"]>,
        sampling: Readonly<TreeGroundLayoutSamplingPort>,
    ) {
        if (!config.density_enabled) return 1;
        const channelRaw = sampling.sampleTreeDensityRawAtField?.(fieldX, fieldZ) ?? null;
        if (channelRaw != null) return shapeTreeDensity(channelRaw, config);
        return this._density.sample(fieldX, fieldZ, chunkSize, config);
    }

    /** Возвращает число проверенных slots; emitted дополнительно ограничивает visitor. */
    forEachChunkSlot(
        chunk: Readonly<TreeGroundLayoutChunk>,
        request: Readonly<TreeGroundLayoutRequest>,
        maxCandidateChecks: number,
        target: TreeGroundCanonicalSlot,
        visitor: TreeGroundCanonicalSlotVisitor,
    ) {
        const config = request.config;
        const speciesIds = request.speciesIds;
        const candidateCount = this.getCandidateSlotCount(request);
        const checkLimit = Math.min(
            candidateCount,
            normalizeCandidateBudget(maxCandidateChecks),
        );
        if (checkLimit <= 0) return 0;

        const cells = Math.max(1, Math.floor(request.populationCellCount));
        const groundMaskMode = request.sampling.groundMaskContextAvailable
            ? config.ground_mask_mode
            : "off";
        const usesOwnDensity = groundMaskMode !== "replace" && config.density_enabled;
        const expectedDensity = usesOwnDensity
            ? Math.max(0.1, config.density_coverage)
            : 1;
        const acceptance = Math.min(
            1,
            config.count / Math.max(1, cells * candidateCount * expectedDensity),
        );
        let checked = 0;

        for (let slot = 0; slot < checkLimit; slot++) {
            checked++;
            const numericId = numericCanonicalId(chunk.chunkX, chunk.chunkZ, slot);
            if (stableSpawnRank(numericId, config.density_seed + 1709) > acceptance) {
                continue;
            }
            const fieldX = chunk.centerX + (
                hash01(chunk.chunkX, chunk.chunkZ, config.density_seed, slot * 7 + 1) - 0.5
            ) * chunk.size * 0.9;
            const fieldZ = chunk.centerZ + (
                hash01(chunk.chunkX, chunk.chunkZ, config.density_seed, slot * 7 + 2) - 0.5
            ) * chunk.size * 0.9;
            const exclusion = request.exclusion;
            if (exclusion && Math.max(
                Math.abs(fieldX - exclusion.centerX),
                Math.abs(fieldZ - exclusion.centerZ),
            ) < exclusion.radius) continue;

            const density = this.sampleDistributionDensityAtField(
                fieldX,
                fieldZ,
                chunk.size,
                config,
                request.sampling,
            );
            if (stableSpawnRank(numericId, config.density_seed + 2903) > density) {
                continue;
            }
            const speciesIndex = Math.floor(hash01(
                chunk.chunkX,
                chunk.chunkZ,
                config.density_seed,
                slot * 7 + 3,
            ) * speciesIds.length) % speciesIds.length;

            target.canonicalId = getTreeGroundCanonicalSlotId(
                chunk.chunkX,
                chunk.chunkZ,
                slot,
                config.density_seed,
            );
            target.numericId = numericId;
            target.chunkX = chunk.chunkX;
            target.chunkZ = chunk.chunkZ;
            target.slot = slot;
            target.fieldX = fieldX;
            target.fieldZ = fieldZ;
            target.localHeight = request.sampling.sampleHeightField(fieldX, fieldZ);
            target.density = density;
            target.speciesId = speciesIds[speciesIndex];
            target.rank = stableSpawnRank(numericId, config.density_seed + 4973);
            target.yaw = hash01(
                chunk.chunkX,
                chunk.chunkZ,
                config.density_seed,
                slot * 7 + 4,
            ) * Math.PI * 2;
            if (!visitor(target)) return checked;
        }
        return checked;
    }
}
