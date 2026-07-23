import { keepSpawnByDensity } from "../WorldGeneration/SeamlessSpawnContract";
import type { MorphMeshEnvironmentConfig } from "./MorphMeshEnvironmentConfig";

export type MorphMeshEnvironmentScatterKind = "rock" | "scrub" | "cover";

export type MorphMeshEnvironmentScatterCell = {
    readonly chunkX: number;
    readonly chunkZ: number;
    /** Canonical authored field-space center, without origin/WORLD_SCROLL. */
    readonly centerX: number;
    readonly centerZ: number;
    readonly size: number;
};

export type MorphMeshEnvironmentScatterSurfaceSampler = {
    sampleHeight(fieldX: number, fieldZ: number): number;
    sampleGroundMask(fieldX: number, fieldZ: number): number;
};

export type MorphMeshEnvironmentScatterCellSample = {
    readonly id: string;
    readonly chunkX: number;
    readonly chunkZ: number;
    readonly kind: MorphMeshEnvironmentScatterKind;
    readonly slot: number;
    readonly fieldX: number;
    readonly fieldY: number;
    readonly fieldZ: number;
    readonly normalX: number;
    readonly normalY: number;
    readonly normalZ: number;
    readonly yaw: number;
    readonly scaleX: number;
    readonly scaleY: number;
    readonly scaleZ: number;
    readonly variant: number;
};

export type MorphMeshEnvironmentScatterCellSampleVisitor = (
    sample: Readonly<MorphMeshEnvironmentScatterCellSample>,
) => boolean;

export type MorphMeshEnvironmentScatterCellSampleResult = {
    readonly testedCandidates: number;
    readonly acceptedSamples: number;
    readonly completed: boolean;
};

const KIND_ORDER: readonly MorphMeshEnvironmentScatterKind[] = [
    "rock",
    "scrub",
    "cover",
] as const;

const KIND_SALTS: Readonly<Record<MorphMeshEnvironmentScatterKind, number>> = {
    rock: 101,
    scrub: 211,
    cover: 307,
};

const NORMAL_EPSILON = 0.45;

function hash01(x: number, z: number, seed: number, salt = 0) {
    let h = Math.imul((x | 0) ^ seed, 0x45d9f3b);
    h = Math.imul(h ^ (z | 0), 0x45d9f3b);
    h = Math.imul(h ^ salt, 0x45d9f3b);
    h ^= h >>> 16;
    return (h >>> 0) / 0xffffffff;
}

function canonicalCellIndex(value: number) {
    const normalized = Math.trunc(Number(value) || 0);
    return Object.is(normalized, -0) ? 0 : normalized;
}

function getKindEnabled(
    environment: Readonly<MorphMeshEnvironmentConfig>,
    kind: MorphMeshEnvironmentScatterKind,
) {
    const scatter = environment.scatter;
    if (kind === "rock") return scatter.rocks === true;
    if (kind === "scrub") return scatter.scrub === true;
    return scatter.ground_cover === true;
}

function getKindSlotCount(
    environment: Readonly<MorphMeshEnvironmentConfig>,
    kind: MorphMeshEnvironmentScatterKind,
) {
    const scatter = environment.scatter;
    const raw = kind === "rock"
        ? scatter.rock_per_chunk
        : kind === "scrub"
            ? scatter.scrub_per_chunk
            : scatter.cover_per_chunk;
    return Math.max(0, Math.floor(Number(raw) || 0));
}

function getKindBaseSizeMeters(
    environment: Readonly<MorphMeshEnvironmentConfig>,
    kind: MorphMeshEnvironmentScatterKind,
) {
    const scatter = environment.scatter;
    return kind === "rock"
        ? scatter.rock_size_m
        : kind === "scrub"
            ? scatter.scrub_size_m
            : scatter.cover_size_m;
}

export function hasMorphMeshEnvironmentScatterPopulation(
    environment: Readonly<MorphMeshEnvironmentConfig>,
) {
    return KIND_ORDER.some((kind) => (
        getKindEnabled(environment, kind) && getKindSlotCount(environment, kind) > 0
    ));
}

export function getMorphMeshEnvironmentScatterCanonicalId(
    chunkX: number,
    chunkZ: number,
    kind: MorphMeshEnvironmentScatterKind,
    slot: number,
) {
    return `${canonicalCellIndex(chunkX)}/${canonicalCellIndex(chunkZ)}/${kind}/${Math.max(0, Math.floor(slot))}`;
}

/**
 * Один ключ всех полей, способных изменить authored/production cell layout.
 * `cast_shadows` сохранён в ключе ради прежней production invalidation-семантики,
 * хотя сам чистый sampler его не читает.
 */
export function getMorphMeshEnvironmentScatterCellSamplerKey(
    environment: Readonly<MorphMeshEnvironmentConfig>,
) {
    const scatter = environment.scatter;
    const scale = environment.scale;
    return [
        scatter.seed,
        scatter.rocks,
        scatter.scrub,
        scatter.ground_cover,
        scatter.ground_mask_mode,
        scatter.rock_per_chunk,
        scatter.scrub_per_chunk,
        scatter.cover_per_chunk,
        scatter.max_slope,
        scatter.rock_size_m,
        scatter.scrub_size_m,
        scatter.cover_size_m,
        scatter.cast_shadows,
        scale.meters_per_unit,
        scale.object_scale,
    ].join("|");
}

/**
 * Чистый deterministic sampler одной canonical Morph/Objects cell.
 *
 * Он ничего не знает о Camera, activeChunks, residency, retained records или
 * renderer-е. Production и authored source передают только разные read-only
 * surface ports: алгоритм seed/hash, density, slope, transform и identity общий.
 */
export function forEachMorphMeshEnvironmentScatterCellSample(
    cell: Readonly<MorphMeshEnvironmentScatterCell>,
    environment: Readonly<MorphMeshEnvironmentConfig>,
    surface: Readonly<MorphMeshEnvironmentScatterSurfaceSampler>,
    visitor: MorphMeshEnvironmentScatterCellSampleVisitor,
    maxCandidates = Number.POSITIVE_INFINITY,
): MorphMeshEnvironmentScatterCellSampleResult {
    const chunkX = canonicalCellIndex(cell.chunkX);
    const chunkZ = canonicalCellIndex(cell.chunkZ);
    const centerX = Number(cell.centerX) || 0;
    const centerZ = Number(cell.centerZ) || 0;
    const cellSize = Math.max(0.0001, Math.abs(Number(cell.size) || 0));
    const candidateLimit = Number.isFinite(maxCandidates)
        ? Math.max(0, Math.floor(maxCandidates))
        : Number.POSITIVE_INFINITY;
    const scatter = environment.scatter;
    const seed = (Number(scatter.seed) || 0) | 0;
    const baseSeed = seed
        ^ Math.imul(chunkX, 73856093)
        ^ Math.imul(chunkZ, 19349663);
    const physical = (Number(environment.scale.object_scale) || 0)
        / Math.max(0.001, Number(environment.scale.meters_per_unit) || 0);
    const maxSlope = Number(scatter.max_slope) || 0;
    const sample = {
        get id() {
            return getMorphMeshEnvironmentScatterCanonicalId(
                sample.chunkX,
                sample.chunkZ,
                sample.kind,
                sample.slot,
            );
        },
        chunkX,
        chunkZ,
        kind: "rock" as MorphMeshEnvironmentScatterKind,
        slot: 0,
        fieldX: 0,
        fieldY: 0,
        fieldZ: 0,
        normalX: 0,
        normalY: 1,
        normalZ: 0,
        yaw: 0,
        scaleX: 1,
        scaleY: 1,
        scaleZ: 1,
        variant: 0,
    };
    let testedCandidates = 0;
    let acceptedSamples = 0;

    for (const kind of KIND_ORDER) {
        if (!getKindEnabled(environment, kind)) continue;
        const count = getKindSlotCount(environment, kind);
        const salt = KIND_SALTS[kind];
        const baseSize = (Number(getKindBaseSizeMeters(environment, kind)) || 0) * physical;

        for (let slot = 0; slot < count; slot++) {
            if (testedCandidates >= candidateLimit) {
                return { testedCandidates, acceptedSamples, completed: false };
            }
            testedCandidates++;
            const fieldX = centerX + (hash01(slot, salt, baseSeed, 1) - 0.5) * cellSize * 0.92;
            const fieldZ = centerZ + (hash01(slot, salt, baseSeed, 2) - 0.5) * cellSize * 0.92;
            if (scatter.ground_mask_mode === "replace") {
                const groundMask = surface.sampleGroundMask(fieldX, fieldZ);
                if (!keepSpawnByDensity(slot, groundMask, baseSeed ^ salt ^ 0x474d)) continue;
            }

            const fieldY = surface.sampleHeight(fieldX, fieldZ);
            const heightX = surface.sampleHeight(fieldX + NORMAL_EPSILON, fieldZ);
            const heightZ = surface.sampleHeight(fieldX, fieldZ + NORMAL_EPSILON);
            const normalXRaw = -(heightX - fieldY);
            const normalYRaw = NORMAL_EPSILON;
            const normalZRaw = -(heightZ - fieldY);
            const normalLength = Math.sqrt(
                normalXRaw * normalXRaw
                + normalYRaw * normalYRaw
                + normalZRaw * normalZRaw,
            ) || 1;
            const normalX = normalXRaw / normalLength;
            const normalY = normalYRaw / normalLength;
            const normalZ = normalZRaw / normalLength;
            if (1 - normalY > maxSlope) continue;

            const sizeNoise = 0.65 + hash01(slot, salt, baseSeed, 4) * 0.8;
            const size = baseSize * sizeNoise;
            sample.kind = kind;
            sample.slot = slot;
            sample.fieldX = fieldX;
            sample.fieldY = fieldY;
            sample.fieldZ = fieldZ;
            sample.normalX = normalX;
            sample.normalY = normalY;
            sample.normalZ = normalZ;
            sample.yaw = hash01(slot, salt, baseSeed, 3) * Math.PI * 2;
            sample.scaleX = kind === "rock" ? size * 1.15 : size;
            sample.scaleY = kind === "rock" ? size * 0.72 : size;
            sample.scaleZ = size;
            sample.variant = Math.floor(hash01(slot, salt, baseSeed, 5) * 3);
            acceptedSamples++;
            if (!visitor(sample)) {
                return { testedCandidates, acceptedSamples, completed: false };
            }
        }
    }

    return { testedCandidates, acceptedSamples, completed: true };
}
