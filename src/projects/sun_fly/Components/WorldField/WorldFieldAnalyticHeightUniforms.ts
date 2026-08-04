import { IUniform, Vector4 } from "three";

type UniformMap = Record<string, IUniform>;

/** Structural height-only port; WorldField must not depend on Morph presentation config. */
export type WorldFieldAnalyticTerrainConfig = {
    enabled: boolean;
    seed: number;
    blend: number;
    warp_scale: number;
    warp_strength: number;
    macro_scale: number;
    macro_strength: number;
    hills_scale: number;
    hills_strength: number;
    ridge_scale: number;
    ridge_strength: number;
    detail_scale: number;
    detail_strength: number;
};

/**
 * Compact parameters for the exact CPU `StaticHeightSampler` equivalent in GLSL.
 * Existing `amplitude` and `frequency` uniforms remain the canonical base values.
 */
export interface WorldFieldAnalyticHeightUniforms extends UniformMap {
    /** Amplitude owned by the currently bound texture snapshot. */
    uTexture_amplitude: IUniform<number>;
    /** raw field phase X/Z, layered-enabled flag, layered blend */
    uWorldFieldAnalyticMeta: IUniform<Vector4>;
    /** deterministic seed offsets X/Z, detail scale/strength */
    uWorldFieldTerrainSeedDetail: IUniform<Vector4>;
    /** warp scale/strength, macro scale/strength */
    uWorldFieldTerrainWarpMacro: IUniform<Vector4>;
    /** hills scale/strength, ridge scale/strength */
    uWorldFieldTerrainHillsRidge: IUniform<Vector4>;
}

export type WorldFieldAnalyticHeightBinding = {
    dataOffsetX: number;
    dataOffsetZ: number;
    amplitude: number;
    terrain: WorldFieldAnalyticTerrainConfig | null | undefined;
};

/** Same integer hash as `StaticHeightSampler`; exported for deterministic tests. */
export function getWorldFieldTerrainSeedOffset(seed: number, salt: number): number {
    let hash = Math.imul((Math.floor(seed) || 1) ^ salt, 0x45d9f3b);
    hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
    hash ^= hash >>> 16;
    return ((hash >>> 0) / 4294967296) * 257.0;
}

export function createWorldFieldAnalyticHeightUniforms(): WorldFieldAnalyticHeightUniforms {
    return {
        uTexture_amplitude: { value: 0 },
        uWorldFieldAnalyticMeta: { value: new Vector4(0, 0, 0, 0) },
        uWorldFieldTerrainSeedDetail: { value: new Vector4(0, 0, 1, 0) },
        uWorldFieldTerrainWarpMacro: { value: new Vector4(1, 0, 1, 0) },
        uWorldFieldTerrainHillsRidge: { value: new Vector4(1, 0, 1, 0) },
    };
}

/**
 * Bind coherent height metadata to consumers that opt into the analytic fallback.
 * Missing uniforms are deliberately ignored so legacy materials remain compatible.
 */
export function bindWorldFieldAnalyticHeightUniforms(
    uniforms: UniformMap,
    binding: WorldFieldAnalyticHeightBinding,
): void {
    const meta = uniforms.uWorldFieldAnalyticMeta?.value as Vector4 | undefined;
    const seedDetail = uniforms.uWorldFieldTerrainSeedDetail?.value as Vector4 | undefined;
    const warpMacro = uniforms.uWorldFieldTerrainWarpMacro?.value as Vector4 | undefined;
    const hillsRidge = uniforms.uWorldFieldTerrainHillsRidge?.value as Vector4 | undefined;
    if (!meta || !seedDetail || !warpMacro || !hillsRidge) return;

    const terrain = binding.terrain;
    const blend = Math.max(0, Math.min(1, Number(terrain?.blend) || 0));
    const layeredEnabled = terrain?.enabled === true
        && blend * 4 * Math.abs(binding.amplitude) >= 1e-9;
    const seed = Math.floor(Number(terrain?.seed)) || 1;
    const offsetX = getWorldFieldTerrainSeedOffset(seed, 0x68bc21eb);
    const offsetZ = getWorldFieldTerrainSeedOffset(seed, 0x02e5be93);

    meta.set(binding.dataOffsetX, binding.dataOffsetZ, layeredEnabled ? 1 : 0, blend);
    seedDetail.set(
        offsetX,
        offsetZ,
        Number(terrain?.detail_scale) || 1,
        Number(terrain?.detail_strength) || 0,
    );
    warpMacro.set(
        Number(terrain?.warp_scale) || 1,
        Number(terrain?.warp_strength) || 0,
        Number(terrain?.macro_scale) || 1,
        Number(terrain?.macro_strength) || 0,
    );
    hillsRidge.set(
        Number(terrain?.hills_scale) || 1,
        Number(terrain?.hills_strength) || 0,
        Number(terrain?.ridge_scale) || 1,
        Number(terrain?.ridge_strength) || 0,
    );
}
