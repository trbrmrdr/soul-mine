export type SeamlessSpawnTransition = {
    rank: number;
    visibility: number;
    softness?: number;
};

const clamp01 = (value: number) => Math.max(0, Math.min(1, Number(value) || 0));

export function smoothstep01(value: number) {
    const t = clamp01(value);
    return t * t * (3 - 2 * t);
}

// Общий CPU-контракт появления generated object (grass, rocks, bushes, props).
// Один logical object сохраняет id/rank между LOD; более детальный LOD лишь
// добавляет identities. Shader-consumers повторяют эту формулу: stable rank
// определяет момент рождения, visibility приходит из LOD, а scale плавно идёт
// 0 -> 1 без синхронной полосы. Density решает allocation отдельно через
// keepSpawnByDensity и не должна менять stable rank.
export function evaluateSeamlessSpawnScale({
    rank,
    visibility,
    softness = 0.06,
}: SeamlessSpawnTransition) {
    const safeRank = clamp01(rank);
    const safeVisibility = clamp01(visibility);
    const safeSoftness = Math.max(0.0001, Math.abs(Number(softness) || 0.06));
    if (safeVisibility <= 0.0001) return 0;
    if (safeVisibility >= 0.9999) return 1;
    return smoothstep01((safeVisibility - (safeRank - safeSoftness)) / (safeSoftness * 2));
}

export function stableSpawnRank(id: number, seed = 0) {
    let h = 0x6A09E667
        ^ Math.imul(id | 0, 0x9E3779B1)
        ^ Math.imul(seed | 0, 0x85EBCA77);
    h = Math.imul(h ^ (h >>> 15), 0x2C1B3C6D);
    h = Math.imul(h ^ (h >>> 12), 0x297A2D39);
    return (((h ^ (h >>> 15)) >>> 0) + 0.5) / 4294967296;
}

export function keepSpawnByDensity(id: number, density: number, seed = 0) {
    return stableSpawnRank(id, seed) < clamp01(density);
}
