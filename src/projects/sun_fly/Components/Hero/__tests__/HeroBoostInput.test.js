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
    shouldStartBoostFromExplicitInput,
    shouldStartBoostFromForwardDoubleTap,
} = require("../HeroBoostInput.ts");

test("reverse brake blocks explicit boost before resource spend", () => {
    assert.equal(shouldStartBoostFromExplicitInput(true, true), false);
    assert.equal(shouldStartBoostFromExplicitInput(true, false), true);
    assert.equal(shouldStartBoostFromExplicitInput(false, false), false);
});

test("reverse brake blocks forward double-tap boost before resource spend", () => {
    assert.equal(shouldStartBoostFromForwardDoubleTap(true, 1120, 1000, 180, true), false);
    assert.equal(shouldStartBoostFromForwardDoubleTap(true, 1120, 1000, 180, false), true);
    assert.equal(shouldStartBoostFromForwardDoubleTap(true, 1300, 1000, 180, false), false);
});
