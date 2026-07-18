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

const { resolveDebugMapPointerTool } = require("../DebugMapInteractionController.ts");

test("левая кнопка использует выбранный инструмент, правая всегда двигает карту", () => {
    assert.equal(resolveDebugMapPointerTool("mouse", 0, "travel"), "travel");
    assert.equal(resolveDebugMapPointerTool("mouse", 0, "map"), "map");
    assert.equal(resolveDebugMapPointerTool("mouse", 2, "travel"), "map");
    assert.equal(resolveDebugMapPointerTool("mouse", 1, "map"), null);
    assert.equal(resolveDebugMapPointerTool("touch", 0, "travel"), "travel");
});
