// Exact GLSL counterpart of MorphMesh/heightField.ts StaticHeightSampler.
// `perlin3d`, `amplitude` and `frequency` are supplied by the owning shader.
uniform vec4 uWorldFieldAnalyticMeta;
uniform vec4 uWorldFieldTerrainSeedDetail;
uniform vec4 uWorldFieldTerrainWarpMacro;
uniform vec4 uWorldFieldTerrainHillsRidge;

float sampleWorldFieldAnalyticHeight(vec2 localXZ) {
    vec2 dataFieldOffset = uWorldFieldAnalyticMeta.xy;
    float fieldX = localXZ.x + dataFieldOffset.x;
    float fieldZ = localXZ.y + dataFieldOffset.y;
    float legacy = perlin3d(vec3(
        fieldX * frequency,
        0.0,
        -fieldZ * frequency
    ));
    if(uWorldFieldAnalyticMeta.z < 0.5) return legacy * amplitude;

    float baseFrequency = max(0.000001, abs(frequency));
    float ox = uWorldFieldTerrainSeedDetail.x;
    float oz = uWorldFieldTerrainSeedDetail.y;
    vec2 base = vec2(fieldX, -fieldZ) * baseFrequency;
    float warpScale = uWorldFieldTerrainWarpMacro.x;
    float warpStrength = uWorldFieldTerrainWarpMacro.y;
    float warpX = perlin3d(vec3(
        base.x * warpScale + ox,
        0.0,
        base.y * warpScale + oz
    )) * warpStrength;
    float warpZ = perlin3d(vec3(
        base.x * warpScale + oz + 41.7,
        0.0,
        base.y * warpScale - ox - 17.3
    )) * warpStrength;
    vec2 warped = base + vec2(warpX, warpZ);

    float macro = perlin3d(vec3(
        warped.x * uWorldFieldTerrainWarpMacro.z + ox,
        0.0,
        warped.y * uWorldFieldTerrainWarpMacro.z + oz
    ));
    float hills = perlin3d(vec3(
        warped.x * uWorldFieldTerrainHillsRidge.x - oz,
        0.0,
        warped.y * uWorldFieldTerrainHillsRidge.x + ox
    ));
    float ridgeNoise = perlin3d(vec3(
        warped.x * uWorldFieldTerrainHillsRidge.z + ox * 0.37,
        0.0,
        warped.y * uWorldFieldTerrainHillsRidge.z - oz * 0.41
    ));
    float ridge = (1.0 - min(1.0, abs(ridgeNoise))) * 2.0 - 1.0;
    float detail = perlin3d(vec3(
        warped.x * uWorldFieldTerrainSeedDetail.z - ox * 0.23,
        0.0,
        warped.y * uWorldFieldTerrainSeedDetail.z + oz * 0.29
    ));
    float weight = max(0.000001,
        uWorldFieldTerrainWarpMacro.w
        + uWorldFieldTerrainHillsRidge.y
        + uWorldFieldTerrainHillsRidge.w
        + uWorldFieldTerrainSeedDetail.w);
    float layered = clamp((
        macro * uWorldFieldTerrainWarpMacro.w
        + hills * uWorldFieldTerrainHillsRidge.y
        + ridge * uWorldFieldTerrainHillsRidge.w
        + detail * uWorldFieldTerrainSeedDetail.w
    ) / weight, -1.0, 1.0);

    return mix(legacy, layered, uWorldFieldAnalyticMeta.w) * amplitude;
}
