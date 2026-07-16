const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const ts = require("typescript");
const { Points } = require("three");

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
require.extensions[".vert"] = (module, filename) => {
    module.exports = fs.readFileSync(filename, "utf8");
};
require.extensions[".frag"] = (module, filename) => {
    module.exports = fs.readFileSync(filename, "utf8");
};

const {
    COLOR_ENERGY_MAX_AURA_POINTS,
    COLOR_ENERGY_MAX_CLUSTERS,
    COLOR_ENERGY_MAX_POINTS_PER_CLUSTER,
    ColorEnergyParticleRenderer,
} = require("../ColorEnergyParticleRenderer.ts");
const { createColorEnergyConfig } = require("../ColorEnergyConfig.ts");

test("renderer is one fixed Points draw with bounded buffers", () => {
    const renderer = new ColorEnergyParticleRenderer();
    const pointCap = COLOR_ENERGY_MAX_CLUSTERS * COLOR_ENERGY_MAX_POINTS_PER_CLUSTER
        + COLOR_ENERGY_MAX_AURA_POINTS;

    assert.ok(renderer instanceof Points);
    assert.equal(renderer.geometry.getAttribute("position").count, pointCap);
    assert.equal(renderer.geometry.getAttribute("aCluster").count, pointCap);
    assert.equal(renderer.geometry.getAttribute("aParticleIndex").count, pointCap);
    assert.equal(renderer.geometry.getAttribute("aSeed").count, pointCap);
    assert.equal(renderer.material.uniforms.uClusterA.value.length, COLOR_ENERGY_MAX_CLUSTERS);
    assert.equal(renderer.material.uniforms.uClusterColor.value.length, COLOR_ENERGY_MAX_CLUSTERS);
    assert.equal(renderer.frustumCulled, false);
    assert.equal(renderer.visible, false, "пустой ambient buffer не рисуется");
    const config = createColorEnergyConfig();
    assert.equal(renderer.syncVisibility(0, config, 0), 0);
    assert.equal(renderer.visible, false);
    assert.equal(renderer.syncVisibility(1, config, 0), config.presentation.points_per_cluster);
    assert.equal(renderer.visible, true);
    renderer.dispose();
});
