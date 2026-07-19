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
    advanceChunkPresence,
    canReleaseChunkPresence,
    createChunkPresence,
    getChunkPresencePhase,
    raiseChunkPresence,
    retargetChunkPresence,
} = require("../ChunkPresenceLifecycle.ts");

test("presence: enter и retire остаются обратимыми", () => {
    const state = createChunkPresence(0);
    retargetChunkPresence(state, 1);
    advanceChunkPresence(state, 0.4);
    assert.equal(state.linearPresence, 0.4);
    assert.equal(getChunkPresencePhase(state), "entering");

    retargetChunkPresence(state, 0);
    assert.equal(state.linearPresence, 0.4, "retarget не сбрасывает текущую фазу");
    advanceChunkPresence(state, 0.1);
    assert.ok(Math.abs(state.linearPresence - 0.3) < 0.000001);
    assert.equal(getChunkPresencePhase(state), "retiring");

    retargetChunkPresence(state, 1);
    assert.ok(Math.abs(state.linearPresence - 0.3) < 0.000001, "re-entry продолжает с текущего места");
    advanceChunkPresence(state, 0.7);
    assert.equal(state.linearPresence, 1);
    assert.equal(getChunkPresencePhase(state), "resident");
});

test("presence: normal release только при K=0 и снятом retention", () => {
    const state = createChunkPresence(1);
    retargetChunkPresence(state, 0);
    advanceChunkPresence(state, 0.75);
    assert.equal(canReleaseChunkPresence(state, false), false, "видимый outgoing record ещё жив");
    advanceChunkPresence(state, 0.25);
    assert.equal(getChunkPresencePhase(state), "hidden");
    assert.equal(canReleaseChunkPresence(state, true), false, "preload/retained record сохраняется");
    assert.equal(canReleaseChunkPresence(state, false), true, "нулевой outgoing record можно удалить");
});

test("presence: absolute driver только поднимает входящую фазу", () => {
    const state = createChunkPresence(0);
    retargetChunkPresence(state, 1);
    assert.equal(raiseChunkPresence(state, 0.65), true);
    assert.equal(state.linearPresence, 0.65);
    assert.equal(raiseChunkPresence(state, 0.2), false, "depth/time driver не откатывает фазу");
    assert.equal(state.linearPresence, 0.65);

    retargetChunkPresence(state, 0);
    assert.equal(raiseChunkPresence(state, 1), false, "absolute driver не вмешивается в retirement");
    assert.equal(state.linearPresence, 0.65);
});

test("presence: invalid delta не создаёт NaN и не меняет состояние", () => {
    const state = createChunkPresence(0);
    retargetChunkPresence(state, 1);
    assert.equal(advanceChunkPresence(state, Number.NaN), false);
    assert.equal(state.linearPresence, 0);
    assert.equal(getChunkPresencePhase(state), "entering");

    state.linearPresence = Number.NaN;
    retargetChunkPresence(state, 0);
    state.linearPresence = Number.NaN;
    assert.equal(canReleaseChunkPresence(state, false), false, "повреждённое состояние не освобождается молча");
});
