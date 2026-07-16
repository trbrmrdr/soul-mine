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

const { WorldTransitionStateMachine } = require("../WorldTransitionState.ts");
const { createWorldTransitionConfig } = require("../WorldTransitionConfig.ts");

test("one state owner moves surface -> transition -> upper deterministically", () => {
    const machine = new WorldTransitionStateMachine();
    assert.equal(machine.requestUpper("test"), true);
    assert.equal(machine.requestUpper("duplicate"), false);
    assert.equal(machine.runtime.mode, "transition");
    assert.equal(machine.runtime.direction, "to_upper");

    machine.update(1, 2);
    assert.equal(machine.runtime.progress, 0.5);
    assert.ok(Math.abs(machine.runtime.upper_weight - 0.5) < 1e-9);
    machine.update(1, 2);
    assert.equal(machine.runtime.mode, "upper");
    assert.equal(machine.runtime.direction, "none");
    assert.equal(machine.runtime.upper_weight, 1);
    assert.equal(machine.runtime.surface_weight, 0);
});

test("mid-transition reversal is continuous", () => {
    const machine = new WorldTransitionStateMachine();
    machine.requestUpper("test");
    machine.update(0.5, 2);
    const before = machine.runtime.upper_weight;
    assert.equal(machine.requestSurface("reverse"), true);
    machine.update(0, 2);
    assert.ok(Math.abs(machine.runtime.upper_weight - before) < 1e-9);
    machine.update(1.5, 2);
    assert.equal(machine.runtime.mode, "surface");
    assert.equal(machine.runtime.upper_weight, 0);
});

test("repeated reversals preserve the blend and finish in proportional remaining time", () => {
    const machine = new WorldTransitionStateMachine();
    machine.requestUpper("test");
    machine.update(0.4, 2);
    const risingWeight = machine.runtime.upper_weight;

    assert.equal(machine.requestSurface("reverse_down"), true);
    machine.update(0, 2);
    assert.ok(Math.abs(machine.runtime.upper_weight - risingWeight) < 1e-12);

    machine.update(0.1, 2);
    const fallingWeight = machine.runtime.upper_weight;
    assert.ok(fallingWeight < risingWeight);
    assert.equal(machine.requestUpper("reverse_up"), true);
    machine.update(0, 2);
    assert.ok(Math.abs(machine.runtime.upper_weight - fallingWeight) < 1e-12);

    const remainingSeconds = (1 - machine.runtime.progress) * 2;
    machine.update(remainingSeconds, 2);
    assert.equal(machine.runtime.mode, "upper");
    assert.equal(machine.runtime.upper_weight, 1);
});

test("automatic altitude requests only at stable surface or upper boundaries", () => {
    const machine = new WorldTransitionStateMachine();
    const config = createWorldTransitionConfig().transition;
    assert.equal(machine.syncAutomatic(config.enter_upper_cells - 0.01, config), false);
    assert.equal(machine.syncAutomatic(config.enter_upper_cells, config), true);
    assert.equal(machine.syncAutomatic(0, config), false);
    machine.update(config.duration_s, config.duration_s);
    assert.equal(machine.runtime.mode, "upper");
    assert.equal(machine.syncAutomatic(config.return_surface_cells + 0.01, config), false);
    assert.equal(machine.syncAutomatic(config.return_surface_cells, config), true);
    machine.update(config.duration_s, config.duration_s);
    assert.equal(machine.runtime.mode, "surface");
});

test("reset restores a stable surface state without replacing the runtime object", () => {
    const machine = new WorldTransitionStateMachine();
    const runtime = machine.runtime;
    machine.requestUpper("test");
    machine.update(1, 2);
    machine.reset("disabled");
    assert.strictEqual(machine.runtime, runtime);
    assert.deepEqual(
        {
            mode: runtime.mode,
            direction: runtime.direction,
            progress: runtime.progress,
            upper_weight: runtime.upper_weight,
            surface_weight: runtime.surface_weight,
        },
        {
            mode: "surface",
            direction: "none",
            progress: 0,
            upper_weight: 0,
            surface_weight: 1,
        },
    );
});
