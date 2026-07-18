const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const ts = require("typescript");
const { Vector3 } = require("three");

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

const { FieldFocusHistoryVolume } = require("../FieldFocusHistoryVolume.ts");
const {
    createHeroFieldDebugVectorList,
    createHeroMotionDebugVectors,
} = require("../../Components/Hero/HeroMotionDebug.ts");

function updateHistory(history, sectorX, vector, overrides = {}) {
    history.update({
        enabled: true,
        time: sectorX,
        fade_t: 100,
        sector_x: sectorX,
        sector_y: 0,
        sector_z: 0,
        layer_a: 0,
        layer_b: 1,
        hero_vectors: [{
            key: "gravity",
            owner: "world_physics",
            color: "#ff0000",
            radius: 0.01,
            vector,
        }],
        max_entries: 2,
        max_vectors: 1,
        ...overrides,
    });
}

test("focus history keeps a bounded copy of consumer vectors", () => {
    const history = new FieldFocusHistoryVolume();
    const source = new Vector3(1, 2, 3);

    updateHistory(history, 1, source);
    source.set(9, 9, 9);
    const copied = history.getVectorEntries(1, 100);
    assert.deepEqual(copied[0].hero_vectors[0].vector.toArray(), [1, 2, 3]);
    updateHistory(history, 2, new Vector3(2, 0, 0));
    updateHistory(history, 3, new Vector3(3, 0, 0));

    const entries = history.getVectorEntries(3, 100);
    assert.equal(entries.length, 2);
    assert.deepEqual(entries.map((entry) => entry.sector_x), [2, 3]);
    assert.equal(entries[0].hero_vectors.length, 1);
    assert.deepEqual(entries[0].hero_vectors[0].vector.toArray(), [2, 0, 0]);
});

test("disabled focus history releases retained sectors", () => {
    const history = new FieldFocusHistoryVolume();
    updateHistory(history, 1, new Vector3(1, 0, 0));
    history.update({
        enabled: false,
        time: 2,
        fade_t: 1,
        sector_x: 0,
        sector_y: 0,
        sector_z: 0,
        layer_a: 0,
        layer_b: 0,
        hero_vectors: [],
        max_entries: 2,
        max_vectors: 1,
    });
    assert.equal(history.getVectorEntries(2, 1).length, 0);
});

test("Space Field applied contract excludes composed hero motion", () => {
    const vectors = createHeroFieldDebugVectorList(createHeroMotionDebugVectors());
    const keys = vectors.map((entry) => entry.key);

    assert.equal(keys.includes("env"), false);
    assert.equal(keys.includes("total"), false);
    assert.equal(keys.includes("drag"), true);
    assert.ok(vectors.every((entry) => typeof entry.owner === "string"));
});
