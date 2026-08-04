import { morphMeshTerrainConfigKey } from "../MorphMesh/MorphMeshEnvironmentConfig";
import {
    groundHeightMaskConfigKey,
    normalizeGroundHeightMaskConfig,
} from "./GroundHeightMask";
import { createWorldFieldGenerationFingerprint } from "./WorldFieldGenerationKey";

function assert(condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}

const terrainA = {
    enabled: true,
    seed: 7,
    blend: 0.4000001,
    warp_scale: 0.1,
    warp_strength: 0.2,
    macro_scale: 0.3,
    macro_strength: 0.4,
    hills_scale: 0.5,
    hills_strength: 0.6,
    ridge_scale: 0.7,
    ridge_strength: 0.8,
    detail_scale: 0.9,
    detail_strength: 0.1,
} as const;
const terrainB = { ...terrainA, blend: terrainA.blend + 0.0000001 };
const terrainKeyA = morphMeshTerrainConfigKey(terrainA);
const terrainKeyB = morphMeshTerrainConfigKey(terrainB);
assert(terrainKeyA !== terrainKeyB, "terrain identity preserves sub-1e-6 sampled changes");

const baseFingerprint = {
    chunkSize: 5,
    chunkResolution: 128,
    amplitude: 3,
    frequency: 0.1,
};
assert(
    createWorldFieldGenerationFingerprint({ ...baseFingerprint, terrainKey: terrainKeyA })
        !== createWorldFieldGenerationFingerprint({ ...baseFingerprint, terrainKey: terrainKeyB }),
    "generation fingerprint changes for every terrain sampler change",
);

const maskA = normalizeGroundHeightMaskConfig({
    enabled: true,
    heightMin: -0.2,
    heightMax: 0.3000001,
});
const maskB = { ...maskA, heightMax: maskA.heightMax + 0.0000001 };
assert(
    groundHeightMaskConfigKey(maskA) !== groundHeightMaskConfigKey(maskB),
    "ground-mask identity preserves sub-1e-6 sampled changes",
);

console.log("WorldField generation identity tests passed");
