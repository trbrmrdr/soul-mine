import {
    bindWorldFieldAnalyticHeightUniforms,
    createWorldFieldAnalyticHeightUniforms,
    type WorldFieldAnalyticTerrainConfig,
} from "./WorldFieldAnalyticHeightUniforms";

function assert(condition: unknown, label: string): asserts condition {
    if (!condition) throw new Error(label);
}

function close(actual: number, expected: number, label: string) {
    assert(Math.abs(actual - expected) <= 1e-12, `${label}: ${actual} !== ${expected}`);
}

function referenceSeedOffset(seed: number, salt: number): number {
    let hash = Math.imul((Math.floor(seed) || 1) ^ salt, 0x45d9f3b);
    hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
    hash ^= hash >>> 16;
    return ((hash >>> 0) / 4294967296) * 257.0;
}

// Exact terrain parameters from saves/v01 (the 61x61 acceptance save).
const v01Terrain: WorldFieldAnalyticTerrainConfig = {
    enabled: true,
    seed: 5058,
    blend: 0.36999999999999994,
    warp_scale: 0.03,
    warp_strength: 0.8,
    macro_scale: 0.39,
    macro_strength: 0.42,
    hills_scale: 0.48,
    hills_strength: 0.72,
    ridge_scale: 0.82,
    ridge_strength: 0.22,
    detail_scale: 7.81,
    detail_strength: 0.08,
};

const uniforms = createWorldFieldAnalyticHeightUniforms();
close(uniforms.uTexture_amplitude.value, 0, "texture amplitude starts unavailable");
bindWorldFieldAnalyticHeightUniforms(uniforms, {
    dataOffsetX: -14.25,
    dataOffsetZ: 8.5,
    amplitude: 3,
    terrain: v01Terrain,
});

const meta = uniforms.uWorldFieldAnalyticMeta.value;
const seedDetail = uniforms.uWorldFieldTerrainSeedDetail.value;
const warpMacro = uniforms.uWorldFieldTerrainWarpMacro.value;
const hillsRidge = uniforms.uWorldFieldTerrainHillsRidge.value;
close(meta.x, -14.25, "data-field offset X");
close(meta.y, 8.5, "data-field offset Z");
close(meta.z, 1, "v01 layered channel enabled");
close(meta.w, v01Terrain.blend, "v01 blend");
close(seedDetail.x, referenceSeedOffset(5058, 0x68bc21eb), "seed offset X");
close(seedDetail.y, referenceSeedOffset(5058, 0x02e5be93), "seed offset Z");
close(seedDetail.z, v01Terrain.detail_scale, "detail scale");
close(seedDetail.w, v01Terrain.detail_strength, "detail strength");
close(warpMacro.x, v01Terrain.warp_scale, "warp scale");
close(warpMacro.y, v01Terrain.warp_strength, "warp strength");
close(warpMacro.z, v01Terrain.macro_scale, "macro scale");
close(warpMacro.w, v01Terrain.macro_strength, "macro strength");
close(hillsRidge.x, v01Terrain.hills_scale, "hills scale");
close(hillsRidge.y, v01Terrain.hills_strength, "hills strength");
close(hillsRidge.z, v01Terrain.ridge_scale, "ridge scale");
close(hillsRidge.w, v01Terrain.ridge_strength, "ridge strength");

bindWorldFieldAnalyticHeightUniforms(uniforms, {
    dataOffsetX: 0,
    dataOffsetZ: 0,
    amplitude: 0,
    terrain: v01Terrain,
});
close(meta.z, 0, "zero-amplitude terrain skips layered noise exactly like CPU sampler");

// Legacy materials without the opt-in uniforms remain a supported no-op target.
bindWorldFieldAnalyticHeightUniforms({}, {
    dataOffsetX: 1,
    dataOffsetZ: 2,
    amplitude: 3,
    terrain: v01Terrain,
});

console.log("WorldField analytic height uniform tests passed");
