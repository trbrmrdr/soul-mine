import type { WorldVisualLabConfig } from "./WorldVisualLabConfig";

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const smoothstep = (edge0: number, edge1: number, value: number) => {
    const t = clamp01((value - edge0) / Math.max(0.00001, edge1 - edge0));
    return t * t * (3 - 2 * t);
};

function hash01(x: number, z: number, seed: number) {
    let h = Math.imul((x | 0) ^ seed, 0x45d9f3b);
    h = Math.imul(h ^ (z | 0), 0x45d9f3b);
    h = Math.imul(h ^ (h >>> 16), 0x27d4eb2d);
    return ((h ^ (h >>> 15)) >>> 0) / 0xffffffff;
}

function valueNoise(x: number, z: number, seed: number) {
    const x0 = Math.floor(x);
    const z0 = Math.floor(z);
    const tx = x - x0;
    const tz = z - z0;
    const sx = tx * tx * (3 - 2 * tx);
    const sz = tz * tz * (3 - 2 * tz);
    const a = hash01(x0, z0, seed);
    const b = hash01(x0 + 1, z0, seed);
    const c = hash01(x0, z0 + 1, seed);
    const d = hash01(x0 + 1, z0 + 1, seed);
    const top = a + (b - a) * sx;
    const bottom = c + (d - c) * sx;
    return top + (bottom - top) * sz;
}

/** Параметры raw-шума деревьев: только то, что меняет сам noise, без coverage/softness. */
export type TreeDensityNoiseRecipe = Readonly<{
    density_seed: number;
    density_scale_ch: number;
}>;

/**
 * Чистый raw-шум плотности деревьев (0..1) до coverage/softness. Та же функция
 * используется WorldField-каналом `tree_density` и прямым owner-сэмплером,
 * поэтому значения на решётке чанка и на лету совпадают бит-в-бит.
 */
export function sampleTreeDensityRaw(
    fieldX: number,
    fieldZ: number,
    chunkSize: number,
    recipe: TreeDensityNoiseRecipe,
) {
    const scale = Math.max(0.0001, chunkSize * recipe.density_scale_ch);
    let amplitude = 1;
    let frequency = 1;
    let sum = 0;
    let weight = 0;
    for (let octave = 0; octave < 3; octave++) {
        sum += valueNoise(fieldX / scale * frequency, fieldZ / scale * frequency, recipe.density_seed + octave * 1013) * amplitude;
        weight += amplitude;
        amplitude *= 0.5;
        frequency *= 2;
    }
    return weight > 0 ? sum / weight : 0;
}

/** Coverage/softness применяются к raw-шуму на чтении: канал хранит только raw. */
export function shapeTreeDensity(raw: number, config: Pick<WorldVisualLabConfig["trees"], "density_enabled" | "density_coverage" | "density_softness">) {
    if (!config.density_enabled) return 1;
    const threshold = 1 - config.density_coverage;
    return smoothstep(
        threshold - config.density_softness,
        threshold + config.density_softness,
        raw,
    );
}

export class TreeDensityField {
    sampleRaw(fieldX: number, fieldZ: number, chunkSize: number, config: WorldVisualLabConfig["trees"]) {
        return sampleTreeDensityRaw(fieldX, fieldZ, chunkSize, config);
    }

    sample(fieldX: number, fieldZ: number, chunkSize: number, config: WorldVisualLabConfig["trees"]) {
        if (!config.density_enabled) return 1;
        return shapeTreeDensity(this.sampleRaw(fieldX, fieldZ, chunkSize, config), config);
    }
}
