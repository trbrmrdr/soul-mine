const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const ts = require("typescript");

require.extensions[".ts"] = (module, filename) => {
    const source = fs.readFileSync(filename, "utf8");
    const output = ts.transpileModule(source, {
        compilerOptions: {
            esModuleInterop: true,
            module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2019,
        },
        fileName: filename,
    }).outputText;
    module._compile(output, filename);
};

require.extensions[".glsl"] = (module, filename) => {
    module.exports = fs.readFileSync(filename, "utf8");
};

const projectConfigPath = require.resolve("../../../config.ts");
require.cache[projectConfigPath] = {
    id: projectConfigPath,
    filename: projectConfigPath,
    loaded: true,
    exports: {
        normalizeChSize: (value, minimum = 1) => {
            const rounded = Math.max(minimum, Math.round(Number(value) || minimum));
            return rounded % 2 === 0 ? rounded + 1 : rounded;
        },
    },
};

const { Group, Vector3 } = require("three");
const { GrassInteractionField } = require("../GrassInteractionField.ts");
const { GrassTrailConfigModel } = require("../GrassTrailConfig.ts");

const makeWorldField = () => ({
    chunkConfig: { chunkSize: 2 },
    origin: { y: 0 },
    generator: {
        getChunkIndex: (value, chunkSize) => Math.round(value / chunkSize),
    },
    worldToFieldPosition: (position, out) => out.set(position.x, position.z),
    fieldToWorldPosition: (fieldX, fieldZ, y, out) => out.set(fieldX, y, fieldZ),
    sampleHeightWorld: () => 0,
});

const makeState = (x, z) => ({
    position: new Vector3(x, 0, z),
    forward: new Vector3(1, 0, 0),
    up: new Vector3(0, 1, 0),
    heightAboveSurface: 0,
});

const makeConfig = (atlasUpdateMode) => {
    const config = GrassTrailConfigModel.createDefaults();
    config.atlas_update_mode = atlasUpdateMode;
    config.resolution = 48;
    config.radius = 0.42;
    config.softness = 0.08;
    config.scatter = 0;
    config.open = 0;
    config.close = 2;
    config.pulse.threshold = 0.08;
    config.pulse.island.enabled = true;
    return config;
};

const textureData = (field) => Array.from(field.texture.image.data);

test("Full Atlas и Dirty Chunks дают одинаковый RGBA atlas", () => {
    const worldField = makeWorldField();
    const full = new GrassInteractionField(new Group());
    const dirty = new GrassInteractionField(new Group());
    const fullConfig = makeConfig("full_atlas");
    const dirtyConfig = makeConfig("dirty_chunks");
    const frames = [
        { elapsed: 0, state: makeState(0, 0) },
        { elapsed: 0.1, state: makeState(0.35, 0) },
        { elapsed: 0.2, state: makeState(2.25, 0.15) },
        { elapsed: 0.35, state: null },
    ];

    frames.forEach(({ elapsed, state }, frameIndex) => {
        full.update(null, 0.1, elapsed, state, worldField, 6, fullConfig, 0.35);
        dirty.update(null, 0.1, elapsed, state, worldField, 6, dirtyConfig, 0.35);
        assert.deepEqual(
            textureData(dirty),
            textureData(full),
            `atlas differs on frame ${frameIndex}`,
        );
    });

    assert.equal(full.debugState.atlas_mode, 0);
    assert.equal(dirty.debugState.atlas_mode, 1);
    assert.ok(
        dirty.debugState.atlas_pixels_written < full.debugState.atlas_pixels_written,
        "steady Dirty Chunks frame writes fewer CPU pixels",
    );
    full.dispose();
    dirty.dispose();
});

test("atlas mode можно переключать без сброса или изменения следа", () => {
    const worldField = makeWorldField();
    const reference = new GrassInteractionField(new Group());
    const switched = new GrassInteractionField(new Group());
    const referenceConfig = makeConfig("full_atlas");
    const switchedConfig = makeConfig("full_atlas");
    const frames = [
        { elapsed: 0, state: makeState(0, 0), mode: "full_atlas" },
        { elapsed: 0.08, state: makeState(0.3, 0.1), mode: "dirty_chunks" },
        { elapsed: 0.16, state: makeState(2.2, 0.2), mode: "dirty_chunks" },
        { elapsed: 0.28, state: null, mode: "full_atlas" },
    ];

    frames.forEach(({ elapsed, state, mode }, frameIndex) => {
        switchedConfig.atlas_update_mode = mode;
        reference.update(null, 0.08, elapsed, state, worldField, 6, referenceConfig, 0.35);
        switched.update(null, 0.08, elapsed, state, worldField, 6, switchedConfig, 0.35);
        assert.deepEqual(
            textureData(switched),
            textureData(reference),
            `mode switch differs on frame ${frameIndex}`,
        );
    });

    reference.dispose();
    switched.dispose();
});

test("Island получает один явный seed текущего контакта", () => {
    const worldField = makeWorldField();
    const field = new GrassInteractionField(new Group());
    const config = makeConfig("dirty_chunks");

    field.update(null, 1 / 60, 0, makeState(0.4, -0.2), worldField, 6, config, 0.35);
    assert.equal(field.getPulseSeeds().length, 4, "contact emits one x/z/strength/age seed");
    assert.equal(field.getPulseSeeds()[0], 0.4);
    assert.equal(field.getPulseSeeds()[1], -0.2);
    assert.equal(field.getPulseSeeds()[3], 0);

    field.update(null, 1 / 60, 1 / 60, null, worldField, 6, config, 0.35);
    assert.equal(field.getPulseSeeds().length, 0, "historic trail pixels do not emit new seeds");
    field.dispose();
});
