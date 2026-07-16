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
    GrassExtractionEventBuffer,
    shouldEmitGrassExtraction,
} = require("../GrassExtractionEvents.ts");

test("threshold crossing emits once during held contact and rearms after recovery", () => {
    const threshold = 0.2;
    assert.equal(shouldEmitGrassExtraction(0, 0.24, threshold), true);
    assert.equal(shouldEmitGrassExtraction(0.24, 0.52, threshold), false);
    assert.equal(shouldEmitGrassExtraction(0.51, 0.8, threshold), false);
    assert.equal(shouldEmitGrassExtraction(0.19, 0.25, threshold), true);
});

test("fixed buffer merges overflow while conserving amount and centroid", () => {
    const buffer = new GrassExtractionEventBuffer(2);
    buffer.beginFrame(0.2, 0.8, 0.4);
    buffer.push(0, 0, 1);
    buffer.push(2, 0, 1);
    buffer.push(4, 0, 2);

    assert.equal(buffer.count, 2);
    assert.equal(buffer.overflowMerged, 1);
    assert.equal(buffer.amountArea[0] + buffer.amountArea[1], 4);
    assert.ok(Math.abs(buffer.fieldX[1] - 10 / 3) < 1e-6);
    assert.equal(buffer.colorG, 0.8);
});

test("area-weighted yield is resolution invariant for the same touched area", () => {
    const total = (resolution) => {
        const buffer = new GrassExtractionEventBuffer(resolution * resolution);
        buffer.beginFrame(1, 1, 1);
        const cellArea = 4 / (resolution * resolution);
        for (let i = 0; i < resolution * resolution; i++) {
            buffer.push(i % resolution, Math.floor(i / resolution), cellArea * 0.75);
        }
        let amount = 0;
        for (let i = 0; i < buffer.count; i++) amount += buffer.amountArea[i];
        return amount;
    };

    assert.ok(Math.abs(total(8) - total(16)) < 1e-6);
});

