import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function read(relativePath: string) {
    return readFileSync(resolve(process.cwd(), relativePath), "utf8");
}

function assert(condition: unknown, label: string): asserts condition {
    if (!condition) throw new Error(label);
}

function assertIncludes(source: string, expected: string, label: string) {
    assert(source.includes(expected), `${label}: missing ${expected}`);
}

function assertBefore(source: string, first: string, second: string, label: string) {
    const firstIndex = source.indexOf(first);
    const secondIndex = source.indexOf(second);
    assert(firstIndex >= 0, `${label}: missing ${first}`);
    assert(secondIndex >= 0, `${label}: missing ${second}`);
    assert(firstIndex < secondIndex, `${label}: ${first} must precede ${second}`);
}

function sliceBetween(source: string, start: string, end: string, label: string) {
    const startIndex = source.indexOf(start);
    const endIndex = source.indexOf(end, startIndex + start.length);
    assert(startIndex >= 0, `${label}: missing start ${start}`);
    assert(endIndex >= 0, `${label}: missing end ${end}`);
    return source.slice(startIndex, endIndex);
}

function count(source: string, pattern: RegExp) {
    return source.match(pattern)?.length ?? 0;
}

const particleContext = read("src/projects/sun_fly/Components/ParticleWorldContext.ts");
const particleAdapter = read("src/projects/sun_fly/Components/MorphMesh/MorphMeshParticleWorldAdapter.ts");
const particle = read("src/projects/sun_fly/Components/Particle.ts");
const grassContext = read("src/projects/sun_fly/Components/Grass/GrassWorldContext.ts");
const grassAdapter = read("src/projects/sun_fly/Components/MorphMesh/MorphMeshGrassWorldAdapter.ts");
const grass = read("src/projects/sun_fly/Components/Grass/Grass.ts");
const wind = read("src/projects/sun_fly/Components/WorldWind/WorldWindParticleRenderer.ts");
const threes = read("src/projects/sun_fly/Components/Three/Threes.ts");
const morph = read("src/projects/sun_fly/Components/MorphMesh/MorphMesh.ts");
const grassMaterial = read("src/projects/sun_fly/Components/Grass/GrassBladeMaterial.ts");
const cloud = read("src/projects/sun_fly/Components/CloudField/CloudScreenPass.ts");
const fieldCoreShader = read("src/projects/sun_fly/Components/shaders/WorldField/field_core.glsl");
const analyticHeightShader = read("src/projects/sun_fly/Components/shaders/WorldField/analytic_height.glsl");
const displacementShader = read("src/projects/sun_fly/Components/shaders/MorphMesh/displace.glsl");
const surfaceTextureShader = read("src/projects/sun_fly/Components/shaders/MorphMesh/displace_text.glsl");
const threesVertexShader = read("src/projects/sun_fly/Components/shaders/threes/vertex.glsl");

for (const [label, source] of [
    ["Particle context", particleContext],
    ["Grass context", grassContext],
] as const) {
    assertIncludes(
        source,
        "setSurfaceTextureDemand(consumerId: string, enabled: boolean): void;",
        `${label} exposes the shared demand port`,
    );
    assertIncludes(
        source,
        "setSurfaceTextureDemand: () => undefined,",
        `${label} static fallback keeps lifecycle neutral`,
    );
}

for (const [label, source] of [
    ["Particle adapter", particleAdapter],
    ["Grass adapter", grassAdapter],
] as const) {
    assertIncludes(
        source,
        "this._source.worldField?.setSurfaceTextureDemand(consumerId, enabled);",
        `${label} forwards demand to the canonical WorldField`,
    );
}

assertIncludes(
    particle,
    "this._surfaceTextureConsumerId = `particle${id}`;",
    "Each legacy Particle instance owns an independent demand id",
);
const particleRelease = sliceBetween(
    particle,
    "public releaseHeavyResources()",
    "private _applyGeometry(",
    "Particle release lifecycle",
);
assertIncludes(
    particleRelease,
    "this._world.setSurfaceTextureDemand(this._surfaceTextureConsumerId, false);",
    "Particle release clears demand",
);
const particleInit = sliceBetween(particle, "init(world:", "sceneRTT =", "Particle init lifecycle");
assertBefore(
    particleInit,
    "setSurfaceTextureDemand(this._surfaceTextureConsumerId, false)",
    "this._world = resolveParticleWorldContext(world)",
    "Particle releases the old provider before replacing it",
);
assertIncludes(
    particleInit,
    "this._world.setSurfaceTextureDemand(this._surfaceTextureConsumerId, true);",
    "Enabled Particle acquires demand during init",
);
assertIncludes(
    particle,
    "this._world.setSurfaceTextureDemand(this._surfaceTextureConsumerId, true);",
    "Enabled Particle refreshes demand before binding uniforms",
);

const grassRelease = sliceBetween(
    grass,
    "public releaseHeavyResources()",
    "private _disableAfterAllocationFailure(",
    "Grass release lifecycle",
);
assertIncludes(
    grassRelease,
    "this._syncSurfaceTextureDemand(null, false);",
    "Grass release clears demand immediately",
);
assertIncludes(
    grass,
    "this._syncSurfaceTextureDemand(world, enabled && world.worldField != null);",
    "Grass update follows enabled/world availability",
);
assertIncludes(
    grass,
    "this._surfaceTextureDemandWorld.setSurfaceTextureDemand(\"grass\", false);",
    "Grass releases a replaced provider",
);

assertIncludes(
    wind,
    "this._syncSurfaceTextureDemand(enabled ? worldField : null);",
    "World Wind demand follows renderer activity",
);
assertIncludes(
    wind,
    "this._surfaceTextureDemandWorld.setSurfaceTextureDemand(\"world_wind_particles\", false);",
    "World Wind releases a replaced or disabled provider",
);
const windDispose = sliceBetween(wind, "dispose()", "private _latchLayoutConfig(", "World Wind dispose lifecycle");
assertIncludes(
    windDispose,
    "this._syncSurfaceTextureDemand(null);",
    "World Wind dispose clears demand",
);

assert(
    count(threes, /require\('\.\/\.\.\/shaders\/MorphMesh\/displace_text\.glsl'\)/g) === 1,
    "Threes must compose displace_text.glsl exactly once",
);
assertBefore(
    threes,
    "require('./../shaders/MorphMesh/displace.glsl')",
    "require('./../shaders/MorphMesh/displace_text.glsl')",
    "Threes surface sampler follows displacement helpers",
);
assertBefore(
    threes,
    "require('./../shaders/MorphMesh/displace_text.glsl')",
    "require(\"./../shaders/threes/vertex.glsl\")",
    "Threes surface sampler is defined before its call site",
);

const composedThreesShader = [
    fieldCoreShader,
    displacementShader,
    analyticHeightShader,
    surfaceTextureShader,
    threesVertexShader,
].join("\n");
assert(
    count(composedThreesShader, /float\s+getPosInMesh\s*\(/g) === 1,
    "Threes composed shader must define getPosInMesh exactly once",
);
for (const uniform of [
    "uTexture_ring_offset",
    "uTexture_window_chunks",
    "uTexture_chunk_resolution",
]) {
    assert(
        count(composedThreesShader, new RegExp(`uniform\\s+(?:vec2|float)\\s+${uniform}\\s*;`, "g")) === 1,
        `Threes composed shader must declare ${uniform} exactly once`,
    );
}

for (const [label, source, includePath] of [
    ["Morph", morph, "require('./../shaders/MorphMesh/displace_text.glsl')"],
    ["Grass", grassMaterial, "require('./../shaders/MorphMesh/displace_text.glsl')"],
    ["Particle", particle, "require('./shaders/MorphMesh/displace_text.glsl')"],
    ["Trees", threes, "require('./../shaders/MorphMesh/displace_text.glsl')"],
] as const) {
    const analyticPath = includePath.replace(
        "MorphMesh/displace_text.glsl",
        "WorldField/analytic_height.glsl",
    );
    assertBefore(
        source,
        analyticPath,
        includePath,
        `${label} composes the exact analytic fallback before the shared texture sampler`,
    );
}

assertIncludes(
    surfaceTextureShader,
    "if(uTexture_size <= 0.0001",
    "Shared surface sampler guards a missing texture window",
);
assertIncludes(
    surfaceTextureShader,
    "any(lessThan(fieldPos, vec2(0.0)))",
    "Shared surface sampler rejects points before the lagging texture window",
);
assertIncludes(
    surfaceTextureShader,
    "any(greaterThan(fieldPos, vec2(uTexture_size)))",
    "Shared surface sampler rejects points after the lagging texture window",
);
assertIncludes(
    surfaceTextureShader,
    "return get_analytic_pos(pos);",
    "Missing or out-of-window texture data uses the analytic height channel",
);
assertIncludes(
    surfaceTextureShader,
    "sampleWorldFieldAnalyticHeight(localXZ)",
    "Shared surface sampler uses the layered analytic height contract",
);
assertIncludes(
    surfaceTextureShader,
    "uniform float uTexture_amplitude;",
    "Shared surface sampler keeps texture-owned decode metadata",
);
assertIncludes(
    surfaceTextureShader,
    "- uTexture_amplitude;",
    "Lagging texture must not be decoded with the active data amplitude",
);
assertBefore(
    surfaceTextureShader,
    "if(uTexture_size <= 0.0001",
    "texture2D(uTexture_height",
    "Surface fallback must run before the first texture sample",
);
assertIncludes(
    analyticHeightShader,
    "float fieldZ = localXZ.y + dataFieldOffset.y;",
    "Analytic fallback preserves the canonical WorldField data-coordinate mapping",
);
for (const term of [
    "float warpX = perlin3d",
    "float warpZ = perlin3d",
    "float macro = perlin3d",
    "float hills = perlin3d",
    "float ridgeNoise = perlin3d",
    "float detail = perlin3d",
    "return mix(legacy, layered, uWorldFieldAnalyticMeta.w) * amplitude;",
]) {
    assertIncludes(analyticHeightShader, term, "Analytic GLSL keeps CPU layered terrain parity");
}
assertIncludes(
    cloud,
    "bool textureCovered = uTexture_size > 0.0001",
    "Cloud Island treats its atlas as optional coverage",
);
assertIncludes(
    cloud,
    "localHeight = sampleWorldFieldAnalyticHeight(localXZ);",
    "Cloud Island falls back to deterministic analytic height outside the atlas",
);
assertIncludes(
    cloud,
    "* uTexture_amplitude;",
    "Cloud decodes a lagging atlas with atlas-owned amplitude",
);
assertIncludes(
    cloud,
    "this.islandMaskAvailable = heightSourceWindowReady",
    "Cloud Island becomes available from published data without waiting for atlas completion",
);
assertIncludes(
    wind,
    "return uHasHeightTexture * inside.x * inside.y;",
    "World Wind rejects missing and out-of-window terrain before sampling",
);

console.log("WorldField surface-texture consumer lifecycle tests passed");
