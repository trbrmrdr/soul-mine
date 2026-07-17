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

const { resolveTreeEffectiveAssetTier } = require("../TreeSurfaceLodPolicy.ts");

test("vertical flight only caps surface-shell quality", () => {
    assert.equal(resolveTreeEffectiveAssetTier("near", "near"), "near");
    assert.equal(resolveTreeEffectiveAssetTier("near", "fit"), "mid");
    assert.equal(resolveTreeEffectiveAssetTier("near", "far"), "far");
    assert.equal(resolveTreeEffectiveAssetTier("near", "off"), "far");
    assert.equal(resolveTreeEffectiveAssetTier("mid", "near"), "mid");
    assert.equal(resolveTreeEffectiveAssetTier("far", "near"), "far");
    assert.equal(resolveTreeEffectiveAssetTier("preload", "near"), "far");
});

test("horizontal distance can never be upgraded by vertical Near", () => {
    for (const vertical of ["near", "fit", "far", "off"]) {
        assert.equal(resolveTreeEffectiveAssetTier("far", vertical), "far");
        assert.equal(resolveTreeEffectiveAssetTier("preload", vertical), "far");
    }
});
