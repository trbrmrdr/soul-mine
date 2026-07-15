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
    advanceWorldFieldSamplingTime,
    computeWorldFieldSamplingTimeScale,
    createWorldFieldSamplingClock,
    setWorldFieldSamplingVelocity,
} = require("../WorldFieldSamplingTime.ts");

test("autonomous field time отбрасывает hitch сверх physics budget без последующего catch-up", () => {
    const clock = createWorldFieldSamplingClock();

    assert.equal(advanceWorldFieldSamplingTime(clock, 12, true), 12);
    assert.equal(advanceWorldFieldSamplingTime(clock, 12 + 1 / 60, true), 12 + 1 / 60);
    const afterHitch = advanceWorldFieldSamplingTime(clock, 13 + 1 / 60, true);
    assert.ok(Math.abs(afterHitch - (12 + 1 / 60 + 0.1)) < 1e-12);

    const nextFrame = advanceWorldFieldSamplingTime(clock, 13 + 2 / 60, true);
    assert.ok(Math.abs(nextFrame - (12 + 2 / 60 + 0.1)) < 1e-12);
});

test("field sampling clock сохраняет exact fixed time и явно обрабатывает scrub", () => {
    const clock = createWorldFieldSamplingClock();

    assert.equal(advanceWorldFieldSamplingTime(clock, 4, true), 4);
    assert.equal(advanceWorldFieldSamplingTime(clock, 3, true), 3);
    assert.equal(advanceWorldFieldSamplingTime(clock, 8.5, false), 8.5);
    assert.equal(advanceWorldFieldSamplingTime(clock, 20, true), 20);
});

test("нулевой physics budget после resume не продвигает поле и не создаёт catch-up", () => {
    const clock = createWorldFieldSamplingClock();
    assert.equal(advanceWorldFieldSamplingTime(clock, 2, true), 2);
    assert.equal(advanceWorldFieldSamplingTime(clock, 3, true, 0), 2);
    assert.equal(advanceWorldFieldSamplingTime(clock, 3.016, true, 0.016), 2.016);
});

test("WorldField sampling velocity учитывает противоположный знак phase по Z", () => {
    const out = { x: 0, y: 0, z: 0 };
    assert.equal(setWorldFieldSamplingVelocity({ x: 0.25, y: 0.5 }, out), out);
    assert.deepEqual(out, { x: 0.25, y: 0, z: -0.5 });
});

test("sampling time scale равен нулю для fixed time и следует реальному frame span", () => {
    assert.equal(computeWorldFieldSamplingTimeScale(5, 5, 0.1, true), 0);
    assert.ok(Math.abs(computeWorldFieldSamplingTimeScale(5, 5.05, 0.1, true) - 0.5) < 1e-12);
    assert.ok(Math.abs(computeWorldFieldSamplingTimeScale(5, 5.1, 0.1, true) - 1) < 1e-12);
    assert.equal(computeWorldFieldSamplingTimeScale(5, 5.1, 0.1, false), 0);
});
