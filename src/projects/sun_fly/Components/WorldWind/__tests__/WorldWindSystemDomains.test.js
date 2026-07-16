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

const { createWorldWindConfig } = require("../WorldWindConfig.ts");
const { createWorldWindSample, WorldWindSystem } = require("../WorldWindSystem.ts");

test("WorldWindSample публикует Surface/Air/Cloud домены независимо от physical profile enable", () => {
    const config = createWorldWindConfig();
    config.enabled = true;
    config.vertical_profiles.enabled = false;
    const system = new WorldWindSystem(config);
    system.beginFrame(1 / 60, 1 / 60);

    const surface = system.sampleWorld(
        new Vector3(0, 0, 0),
        createWorldWindSample(),
        { surfaceDistance: 0, cloudCenterY: 12, cloudHalfHeight: 2 },
    );
    assert.ok(surface.surfaceWeight > 0.99);
    assert.ok(surface.airWeight < 0.01);
    assert.ok(surface.cloudWeight < 0.01);

    const cloud = system.sampleWorld(
        new Vector3(0, 12, 0),
        createWorldWindSample(),
        { surfaceDistance: 12, cloudCenterY: 12, cloudHalfHeight: 2 },
    );
    assert.ok(cloud.surfaceWeight < 0.01);
    assert.ok(cloud.airWeight < 0.01);
    assert.ok(cloud.cloudWeight > 0.99);

    const air = system.sampleWorld(
        new Vector3(0, 100, 0),
        createWorldWindSample(),
        { surfaceDistance: 100, cloudCenterY: 12, cloudHalfHeight: 2 },
    );
    assert.ok(air.surfaceWeight < 0.01);
    assert.ok(air.airWeight > 0.99);
    assert.ok(air.cloudWeight < 0.01);
});
