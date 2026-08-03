export const WORLD_FIELD_GENERATION_FORMAT_VERSION = "height-f32-v1";

export type WorldFieldGenerationFingerprintInput = {
    readonly chunkSize: number;
    readonly chunkResolution: number;
    readonly amplitude: number;
    readonly frequency: number;
    readonly terrainKey: string;
    readonly formatVersion?: string;
};

function finiteNumberKey(value: number, fallback: number) {
    const numeric = Number(value);
    const safe = Number.isFinite(numeric) ? numeric : fallback;
    return Object.is(safe, -0) ? "0" : String(safe);
}

/**
 * Стабильный fingerprint данных одного семейства height-cell.
 *
 * Ширина окна (`ch_size`) намеренно отсутствует: она меняет запрошенную
 * topology, но не детерминированные данные отдельной canonical-клетки.
 */
export function createWorldFieldGenerationFingerprint(
    input: WorldFieldGenerationFingerprintInput,
) {
    const chunkSize = Math.max(1, Number(input.chunkSize) || 1);
    const chunkResolution = Math.max(2, Math.floor(Number(input.chunkResolution) || 2));
    return [
        input.formatVersion || WORLD_FIELD_GENERATION_FORMAT_VERSION,
        `size=${finiteNumberKey(chunkSize, 1)}`,
        `resolution=${chunkResolution}`,
        `amplitude=${finiteNumberKey(input.amplitude, 0)}`,
        `frequency=${finiteNumberKey(input.frequency, 1)}`,
        `terrain=${String(input.terrainKey || "legacy")}`,
    ].join("|");
}

export function createWorldFieldChunkCacheKey(
    generationFingerprint: string,
    chunkX: number,
    chunkZ: number,
) {
    const x = Number.isFinite(chunkX) ? Math.trunc(chunkX) : 0;
    const z = Number.isFinite(chunkZ) ? Math.trunc(chunkZ) : 0;
    return `${generationFingerprint}|cell=${x}:${z}`;
}
