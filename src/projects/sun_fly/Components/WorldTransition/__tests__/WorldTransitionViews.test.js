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

const { Vector3 } = require("three");
const { UpperWorldPreview } = require("../UpperWorldPreview.ts");
const { WorldTransitionDebugView } = require("../WorldTransitionDebugView.ts");
const { createWorldTransitionConfig } = require("../WorldTransitionConfig.ts");

test("debug view reuses fixed buffers when only the focus cell moves", () => {
    const view = new WorldTransitionDebugView();
    view.sync(new Vector3(1, 2, 3), 4, 10, 20);
    const position = view.geometry.getAttribute("position");
    const array = position.array;
    const version = position.version;
    const boundingSphere = view.geometry.boundingSphere;

    view.sync(new Vector3(5, 6, 7), 8, 10, 20);
    assert.strictEqual(view.geometry.getAttribute("position"), position);
    assert.strictEqual(position.array, array);
    assert.strictEqual(view.geometry.boundingSphere, boundingSphere);
    assert.equal(position.version, version);
    assert.deepEqual(view.position.toArray(), [5, 8, 7]);

    view.sync(new Vector3(5, 6, 7), 8, 12, 20);
    assert.strictEqual(view.geometry.getAttribute("position"), position);
    assert.strictEqual(position.array, array);
    assert.equal(position.version, version + 1);
    let geometryDisposed = false;
    let materialDisposed = false;
    view.geometry.addEventListener("dispose", () => { geometryDisposed = true; });
    view.material.addEventListener("dispose", () => { materialDisposed = true; });
    view.dispose();
    assert.equal(geometryDisposed, true);
    assert.equal(materialDisposed, true);
});

test("preview updates color only on change and disposes its GPU resources", () => {
    const view = new UpperWorldPreview();
    const config = createWorldTransitionConfig().upper_preview;
    const originalSet = view.material.color.set.bind(view.material.color);
    let colorSetCount = 0;
    view.material.color.set = (value) => {
        colorSetCount += 1;
        return originalSet(value);
    };

    view.sync(new Vector3(), 0, 10, 0.5, config);
    view.sync(new Vector3(1, 0, 1), 0, 10, 0.75, config);
    assert.equal(colorSetCount, 1);
    config.color = "#ffffff";
    view.sync(new Vector3(1, 0, 1), 0, 10, 0.75, config);
    assert.equal(colorSetCount, 2);

    let geometryDisposed = false;
    let materialDisposed = false;
    view.geometry.addEventListener("dispose", () => { geometryDisposed = true; });
    view.material.addEventListener("dispose", () => { materialDisposed = true; });
    view.dispose();
    assert.equal(geometryDisposed, true);
    assert.equal(materialDisposed, true);
});
