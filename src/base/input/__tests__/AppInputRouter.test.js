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

const { AppInputRouter } = require("../AppInputRouter.ts");

test("composition pan delta попадает в один snapshot и затем очищается", () => {
    const router = new AppInputRouter();
    const source = router.registerSource("touch", { priority: 20 });

    source.addCompositionPanDelta(0.12, -0.08);
    const first = router.sample(10);
    assert.equal(first.compositionPanXDelta, 0.12);
    assert.equal(first.compositionPanYDelta, -0.08);
    assert.equal(first.compositionPanSourceId, "touch");

    const second = router.sample(20);
    assert.equal(second.compositionPanXDelta, 0);
    assert.equal(second.compositionPanYDelta, 0);
    assert.equal(second.compositionPanSourceId, null);
});

test("composition pan соблюдает приоритет источников независимо от look", () => {
    const router = new AppInputRouter();
    const touch = router.registerSource("touch", { priority: 20 });
    const xr = router.registerSource("xr", { priority: 100 });

    touch.addCompositionPanDelta(0.1, 0.2);
    xr.addCompositionPanDelta(-0.3, -0.4);
    touch.addLookDelta(0.5, 0.6);

    const frame = router.sample(10);
    assert.equal(frame.compositionPanXDelta, -0.3);
    assert.equal(frame.compositionPanYDelta, -0.4);
    assert.equal(frame.compositionPanSourceId, "xr");
    assert.equal(frame.lookYawDelta, 0.5);
    assert.equal(frame.lookSourceId, "touch");
});

test("общий reset уведомляет legacy input и отписка прекращает уведомления", () => {
    const router = new AppInputRouter();
    let resetCount = 0;
    const release = router.subscribeReset(() => {
        resetCount += 1;
    });

    router.resetAll();
    assert.equal(resetCount, 1);

    release();
    router.resetAll();
    assert.equal(resetCount, 1);
});
