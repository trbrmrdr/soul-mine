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

const {
    WORLD_LAYER_SNAPSHOT_SCHEMA_VERSION,
    countWorldLayerWindowCells,
    isWorldLayerWindowCanonical,
} = require("../WorldLayerSnapshot.ts");

test("world layer: schema v1 и расчёт XZ/XYZ бюджета", () => {
    assert.equal(WORLD_LAYER_SNAPSHOT_SCHEMA_VERSION, 1);
    assert.equal(countWorldLayerWindowCells({ xz: 7, y: 1 }), 49);
    assert.equal(countWorldLayerWindowCells({ xz: 7, y: 5 }), 245);
    assert.equal(countWorldLayerWindowCells(null), 0);
});

test("world layer: canonical windows нечётные, surface не создаёт Y-копии", () => {
    assert.equal(isWorldLayerWindowCanonical({ xz: 7, y: 5 }), true);
    assert.equal(isWorldLayerWindowCanonical({ xz: 7, y: 1 }, true), true);
    assert.equal(isWorldLayerWindowCanonical({ xz: 7, y: 3 }, true), false);
    assert.equal(isWorldLayerWindowCanonical({ xz: 6, y: 5 }), false);
    assert.equal(isWorldLayerWindowCanonical({ xz: 7, y: 4 }), false);
    assert.equal(isWorldLayerWindowCanonical(null), true);
});
