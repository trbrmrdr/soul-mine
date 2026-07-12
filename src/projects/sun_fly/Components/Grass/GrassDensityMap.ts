import { smoothstep01 } from "../WorldGeneration/SeamlessSpawnContract";

export type GrassDensityMapLike = {
    enabled: boolean;
    scale_ch: number;
    coverage: number;
    softness: number;
    seed: number;
    samples_per_chunk?: number;
};

export const GRASS_DENSITY_SAMPLES_PER_CHUNK = [2, 4, 8, 16] as const;

export const GRASS_DENSITY_QUALITY_OPTIONS = {
    Low: 2,
    Balanced: 4,
    High: 8,
    Ultra: 16,
} as const;

export const normalizeGrassDensitySamplesPerChunk = (value: unknown) => {
    const requested = Number(value);
    if (!Number.isFinite(requested)) return GRASS_DENSITY_QUALITY_OPTIONS.Balanced;
    return GRASS_DENSITY_SAMPLES_PER_CHUNK.reduce((closest, candidate) => (
        Math.abs(candidate - requested) < Math.abs(closest - requested) ? candidate : closest
    ));
};

const fract = (value: number) => value - Math.floor(value);

// Integer hash keeps large CPU compactions cheap. A sin-hash here is visually
// fine, but at 500k candidate roots it turns a safe rebuild into millions of
// expensive trigonometric calls.
const hash2 = (x: number, z: number, seed: number) => {
    let h = 0x6A09E667
        ^ Math.imul(x | 0, 0x9E3779B1)
        ^ Math.imul(z | 0, 0x85EBCA77)
        ^ Math.imul(seed | 0, 0xC2B2AE3D);
    h = Math.imul(h ^ (h >>> 15), 0x2C1B3C6D);
    h = Math.imul(h ^ (h >>> 12), 0x297A2D39);
    return ((h ^ (h >>> 15)) >>> 0) / 4294967295;
};

const valueNoise = (x: number, z: number, seed: number) => {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = smoothstep01(fract(x));
    const fz = smoothstep01(fract(z));
    const a = hash2(ix, iz, seed);
    const b = hash2(ix + 1, iz, seed);
    const c = hash2(ix, iz + 1, seed);
    const d = hash2(ix + 1, iz + 1, seed);
    const x0 = a + (b - a) * fx;
    const x1 = c + (d - c) * fx;
    return x0 + (x1 - x0) * fz;
};

const positiveModulo = (value: number, period: number) => ((value % period) + period) % period;

const periodicValueNoise = (x: number, z: number, seed: number, cells: number) => {
    const safeCells = Math.max(1, Math.floor(cells));
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = smoothstep01(fract(x));
    const fz = smoothstep01(fract(z));
    const x0 = positiveModulo(ix, safeCells);
    const z0 = positiveModulo(iz, safeCells);
    const x1 = positiveModulo(ix + 1, safeCells);
    const z1 = positiveModulo(iz + 1, safeCells);
    const a = hash2(x0, z0, seed);
    const b = hash2(x1, z0, seed);
    const c = hash2(x0, z1, seed);
    const d = hash2(x1, z1, seed);
    const nx0 = a + (b - a) * fx;
    const nx1 = c + (d - c) * fx;
    return nx0 + (nx1 - nx0) * fz;
};

export function sampleGrassDensityNoise(
    fieldX: number,
    fieldZ: number,
    chunkWorld: number,
    config: GrassDensityMapLike,
    worldPeriod = 0,
) {
    const scale = Math.max(0.25, chunkWorld * Math.max(0.25, config.scale_ch));
    let amplitude = 1;
    let total = 0;
    let sum = 0;
    const safePeriod = Math.max(0, Number(worldPeriod) || 0);
    if (safePeriod > 0.0001) {
        const baseCells = Math.max(1, Math.min(4096, Math.round(safePeriod / scale)));
        for (let octave = 0; octave < 3; octave++) {
            const cells = baseCells * (1 << octave);
            sum += periodicValueNoise(
                fieldX / safePeriod * cells,
                fieldZ / safePeriod * cells,
                config.seed + octave * 37,
                cells,
            ) * amplitude;
            total += amplitude;
            amplitude *= 0.52;
        }
    } else {
        let frequency = 1 / scale;
        for (let octave = 0; octave < 3; octave++) {
            sum += valueNoise(fieldX * frequency, fieldZ * frequency, config.seed + octave * 37) * amplitude;
            total += amplitude;
            amplitude *= 0.52;
            frequency *= 2;
        }
    }
    return total > 0 ? sum / total : 0;
}

export function shapeGrassDensity(raw: number, config: GrassDensityMapLike) {
    if (!config.enabled) return 1;
    const threshold = 1 - Math.max(0, Math.min(1, config.coverage));
    const halfSoft = Math.max(0.0001, config.softness) * 0.5;
    return smoothstep01((raw - (threshold - halfSoft)) / (halfSoft * 2));
}

export function sampleGrassDensityMap(
    fieldX: number,
    fieldZ: number,
    chunkWorld: number,
    config: GrassDensityMapLike,
    worldPeriod = 0,
) {
    if (!config.enabled) return 1;
    return shapeGrassDensity(
        sampleGrassDensityNoise(fieldX, fieldZ, chunkWorld, config, worldPeriod),
        config,
    );
}
