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

export class TreeDensityField {
    sampleRaw(fieldX: number, fieldZ: number, chunkSize: number, config: WorldVisualLabConfig["trees"]) {
        const scale = Math.max(0.0001, chunkSize * config.density_scale_ch);
        let amplitude = 1;
        let frequency = 1;
        let sum = 0;
        let weight = 0;
        for (let octave = 0; octave < 3; octave++) {
            sum += valueNoise(fieldX / scale * frequency, fieldZ / scale * frequency, config.density_seed + octave * 1013) * amplitude;
            weight += amplitude;
            amplitude *= 0.5;
            frequency *= 2;
        }
        return weight > 0 ? sum / weight : 0;
    }

    sample(fieldX: number, fieldZ: number, chunkSize: number, config: WorldVisualLabConfig["trees"]) {
        if (!config.density_enabled) return 1;
        const raw = this.sampleRaw(fieldX, fieldZ, chunkSize, config);
        const threshold = 1 - config.density_coverage;
        return smoothstep(
            threshold - config.density_softness,
            threshold + config.density_softness,
            raw,
        );
    }
}
