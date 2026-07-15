const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const test = require("node:test");
const ts = require("typescript");

const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function resolveThreeSource(request, parent, isMain, options) {
    const resolvedRequest = request === "three/src/math/MathUtils"
        ? "three/src/math/MathUtils.js"
        : request;
    return resolveFilename.call(this, resolvedRequest, parent, isMain, options);
};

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
    applyHeroActorProfileConfig,
    createHeroActorProfileDefaults,
} = require("../HeroActorProfileConfig.ts");

test("actor profile apply сохраняет identity объектов для Tweakpane bindings", () => {
    const target = createHeroActorProfileDefaults();
    const bounds = target.bounds;
    const center = target.bounds.center;
    const interaction = target.interaction;
    const contactOffset = target.interaction.contactOffset;
    const debug = target.debug;

    applyHeroActorProfileConfig(target, {
        bounds: {
            height: 2,
            width: 3,
            depth: 4,
            radius: 1.5,
            sphereRadius: 2.5,
            center: { x: 1, y: 2, z: 3 },
        },
        interaction: {
            auto: true,
            contactOffset: { x: 4, y: 5, z: 6 },
            radiusScale: 2,
            heightScale: 3,
            pressureScale: 4,
            softnessScale: 0.5,
        },
        debug: {
            enabled: true,
            bounds: false,
            interaction: true,
        },
    });

    assert.equal(target.bounds, bounds);
    assert.equal(target.bounds.center, center);
    assert.equal(target.interaction, interaction);
    assert.equal(target.interaction.contactOffset, contactOffset);
    assert.equal(target.debug, debug);
    assert.deepEqual(target.bounds.center.toArray(), [1, 2, 3]);
    assert.deepEqual(target.interaction.contactOffset.toArray(), [4, 5, 6]);
    assert.equal(target.interaction.auto, true);
    assert.equal(target.debug.bounds, false);
});
