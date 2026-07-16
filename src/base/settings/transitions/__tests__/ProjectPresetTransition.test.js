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
    ProjectPresetTransition,
    RuntimeConfigRegistry,
    interpolateLinearRgb,
} = require("../index.ts");

const LINEAR = [0, 0, 1, 1];

function snapshot(values) {
    const out = {};
    Object.entries(values).forEach(([key, value]) => { out[key] = JSON.stringify(value); });
    return out;
}

function createHarness({
    registry,
    current,
    targets,
    applied = null,
    config = {},
    confirm = true,
    commitSnapshot = null,
}) {
    const commits = [];
    const reloads = [];
    const transition = new ProjectPresetTransition({
        registry,
        getConfig: () => ({
            loadMode: "live",
            durationMs: 1000,
            easing: LINEAR,
            discreteSwitchAt: 0.5,
            rebuildSwitchAt: 0.5,
            guiRefreshHz: 0,
            retargetPolicy: "from-current",
            manualEditPolicy: "accept-current",
            ...config,
        }),
        getCurrentSnapshot: () => ({ ...current }),
        getAppliedSnapshot: applied ? () => ({ ...applied }) : undefined,
        loadTargetSnapshot: (id) => targets[id] ? { ...targets[id] } : null,
        commitSnapshot: (id, value) => commitSnapshot
            ? commitSnapshot(id, value)
            : commits.push({ id, value }),
        reloadTarget: (id) => reloads.push(id),
        confirmLiveLoad: (...args) => typeof confirm === "function" ? confirm(...args) : confirm,
    });
    return { transition, commits, reloads };
}

test("continuous поддерживает number, vector, equal numeric arrays и linear-RGB color", () => {
    const target = {
        amount: 0,
        vector: { x: 0, y: 10, z: -2 },
        values: [0, 4],
        color: "#000000",
    };
    const registry = new RuntimeConfigRegistry();
    registry.register({
        id: "visual",
        storageKey: "visual",
        target,
        capabilities: {
            amount: "continuous",
            vector: "continuous",
            values: "continuous",
            color: "color",
        },
    });
    const current = snapshot({ visual: target });
    const desired = snapshot({
        visual: {
            amount: 10,
            vector: { x: 4, y: 6, z: 2 },
            values: [2, 8],
            color: "#ffffff",
        },
    });
    const { transition, commits } = createHarness({
        registry,
        current,
        targets: { next: desired },
    });

    assert.equal(transition.request("next").action, "started");
    transition.update(0.5);
    assert.equal(target.amount, 5);
    assert.deepEqual(target.vector, { x: 2, y: 8, z: 0 });
    assert.deepEqual(target.values, [1, 6]);
    assert.equal(target.color, interpolateLinearRgb("#000000", "#ffffff", 0.5));
    assert.equal(commits.length, 0, "storage не записывается на промежуточном frame");

    transition.update(0.5);
    assert.equal(commits.length, 1);
    assert.equal(commits[0].id, "next");
    assert.deepEqual(JSON.parse(commits[0].value.visual), JSON.parse(desired.visual));
});

test("discrete и rebuild переключаются один раз, owner commit вызывается один раз", () => {
    const target = { enabled: false, resolution: 64, gain: 0 };
    const flags = { discrete: 0, rebuild: 0, commit: 0 };
    const registry = new RuntimeConfigRegistry();
    registry.register({
        id: "owner",
        storageKey: "owner",
        target,
        capabilities: {
            enabled: "discrete",
            resolution: "rebuild",
            gain: "continuous",
        },
        apply: (context) => {
            if (context.discreteChanged) flags.discrete += 1;
            if (context.rebuildChanged) flags.rebuild += 1;
        },
        commit: () => { flags.commit += 1; },
    });
    const current = snapshot({ owner: target });
    const desired = snapshot({ owner: { enabled: true, resolution: 128, gain: 1 } });
    const harness = createHarness({ registry, current, targets: { next: desired } });

    harness.transition.request("next");
    harness.transition.update(0.49);
    assert.equal(target.enabled, false);
    assert.equal(target.resolution, 64);
    harness.transition.update(0.01);
    assert.equal(target.enabled, true);
    assert.equal(target.resolution, 128);
    harness.transition.update(0.25);
    assert.equal(flags.discrete, 1);
    assert.equal(flags.rebuild, 1);
    assert.equal(harness.commits.length, 0);
    harness.transition.update(0.25);
    assert.equal(flags.commit, 1);
    assert.equal(harness.commits.length, 1);
});

test("frame apply имеет две фазы и стабильный priority order", () => {
    const a = { value: 0 };
    const b = { value: 0 };
    const observations = [];
    const registry = new RuntimeConfigRegistry();
    registry.register({
        id: "b",
        storageKey: "b",
        target: b,
        priority: 20,
        capabilities: { value: "continuous" },
        apply: () => observations.push(["b", a.value, b.value]),
    });
    registry.register({
        id: "a",
        storageKey: "a",
        target: a,
        priority: 10,
        capabilities: { value: "continuous" },
        apply: () => observations.push(["a", a.value, b.value]),
    });
    const current = snapshot({ a, b });
    const desired = snapshot({ a: { value: 10 }, b: { value: 20 } });
    const { transition } = createHarness({ registry, current, targets: { next: desired } });

    transition.request("next");
    transition.update(0.5);
    assert.deepEqual(observations, [
        ["a", 5, 10],
        ["b", 5, 10],
    ]);
});

test("coverage: auto и live отказываются без скрытого reload или partial apply", () => {
    const registered = { value: 0 };
    const registry = new RuntimeConfigRegistry();
    registry.register({
        id: "known",
        storageKey: "known",
        target: registered,
        capabilities: { value: "continuous" },
    });
    const current = snapshot({ known: registered, missing: { enabled: false } });
    const desired = snapshot({ known: { value: 1 }, missing: { enabled: true } });

    const auto = createHarness({
        registry,
        current,
        targets: { next: desired },
        config: { loadMode: "auto" },
    });
    const autoResult = auto.transition.request("next");
    assert.equal(autoResult.action, "refused");
    assert.deepEqual(auto.reloads, []);
    assert.equal(registered.value, 0);

    const live = createHarness({
        registry,
        current,
        targets: { next: desired },
        config: { loadMode: "live" },
    });
    const liveResult = live.transition.request("next");
    assert.equal(liveResult.action, "refused");
    assert.equal(live.reloads.length, 0);
    assert.equal(registered.value, 0);
    assert.match(liveResult.reason, /unsupported/i);

    const explicitReload = createHarness({
        registry,
        current,
        targets: { next: desired },
        config: { loadMode: "reload" },
    });
    assert.equal(explicitReload.transition.request("next").action, "reload");
    assert.deepEqual(explicitReload.reloads, ["next"]);
});

test("save delta сохраняет runtime drift одинаковых полей и не вызывает auto reload", () => {
    const target = { value: 3 };
    const registry = new RuntimeConfigRegistry();
    registry.register({
        id: "known",
        storageKey: "known",
        target,
        capabilities: { value: "continuous" },
    });
    const applied = snapshot({ known: { value: 0 }, missing: { normalized: false } });
    const current = snapshot({ known: { value: 3 }, missing: { normalized: true } });
    const desired = snapshot({ known: { value: 10 }, missing: { normalized: false } });
    const harness = createHarness({
        registry,
        current,
        applied,
        targets: { next: desired },
        config: { loadMode: "auto" },
    });

    const result = harness.transition.request("next");
    assert.equal(result.action, "started");
    assert.equal(result.coverage.unsupported, 0);
    assert.deepEqual(harness.reloads, []);
    harness.transition.update(1);
    assert.equal(target.value, 10);
    assert.equal(harness.commits.length, 1);
    assert.deepEqual(JSON.parse(harness.commits[0].value.missing), { normalized: true });
});

test("save delta всё ещё отказывает, если target действительно меняет owner без adapter", () => {
    const target = { value: 0 };
    const registry = new RuntimeConfigRegistry();
    registry.register({
        id: "known",
        storageKey: "known",
        target,
        capabilities: { value: "continuous" },
    });
    const applied = snapshot({ known: target, missing: { enabled: false } });
    const desired = snapshot({ known: { value: 1 }, missing: { enabled: true } });
    const harness = createHarness({
        registry,
        current: applied,
        applied,
        targets: { next: desired },
        config: { loadMode: "auto" },
    });

    assert.equal(harness.transition.request("next").action, "refused");
    assert.deepEqual(harness.reloads, []);
    assert.equal(target.value, 0);
});

test("ошибка apply откатывает все owner in-place и ничего не сохраняет", () => {
    const a = { nested: { value: 0 } };
    const nestedRef = a.nested;
    const b = { value: 0 };
    const registry = new RuntimeConfigRegistry();
    registry.register({
        id: "a",
        storageKey: "a",
        target: a,
        capabilities: { "nested.value": "continuous" },
    });
    registry.register({
        id: "b",
        storageKey: "b",
        target: b,
        capabilities: { value: "continuous" },
        apply: () => { throw new Error("apply probe"); },
        rollback: () => {},
    });
    const current = snapshot({ a, b });
    const desired = snapshot({ a: { nested: { value: 1 } }, b: { value: 1 } });
    const { transition, commits } = createHarness({ registry, current, targets: { next: desired } });

    transition.request("next");
    transition.update(0.5);
    assert.equal(transition.runtime.state, "failed");
    assert.equal(a.nested, nestedRef, "вложенная config-ссылка сохранена");
    assert.equal(a.nested.value, 0);
    assert.equal(b.value, 0);
    assert.equal(commits.length, 0);
});

test("cancel policies: rollback восстанавливает source, accept-current пишет один working snapshot", () => {
    const target = { value: 0 };
    const registry = new RuntimeConfigRegistry();
    registry.register({
        id: "owner",
        storageKey: "owner",
        target,
        capabilities: { value: "continuous" },
    });
    const current = snapshot({ owner: target });
    const desired = snapshot({ owner: { value: 10 } });
    const rollbackHarness = createHarness({ registry, current, targets: { next: desired } });
    rollbackHarness.transition.request("next");
    rollbackHarness.transition.update(0.4);
    rollbackHarness.transition.cancel("rollback");
    assert.equal(target.value, 0);
    assert.equal(rollbackHarness.commits.length, 0);

    const acceptHarness = createHarness({ registry, current, targets: { next: desired } });
    acceptHarness.transition.request("next");
    acceptHarness.transition.update(0.4);
    acceptHarness.transition.cancel("accept-current", true);
    assert.ok(Math.abs(target.value - 4) < 0.00001);
    assert.equal(acceptHarness.commits.length, 1);
    assert.equal(acceptHarness.commits[0].id, null);
    assert.ok(Math.abs(JSON.parse(acceptHarness.commits[0].value.owner).value - 4) < 0.00001);
});

test("retarget from-current назад к исходному save читает смешанный runtime, а не старый storage", () => {
    const target = { value: 0 };
    const registry = new RuntimeConfigRegistry();
    registry.register({
        id: "owner",
        storageKey: "owner",
        target,
        capabilities: { value: "continuous" },
    });
    const original = snapshot({ owner: { value: 0 } });
    const desired = snapshot({ owner: { value: 10 } });
    const harness = createHarness({
        registry,
        current: original,
        targets: { original, desired },
        config: { retargetPolicy: "from-current" },
    });

    assert.equal(harness.transition.request("desired").action, "started");
    harness.transition.update(0.4);
    assert.ok(Math.abs(target.value - 4) < 0.00001);

    const retarget = harness.transition.request("original");
    assert.equal(retarget.action, "started");
    assert.equal(retarget.coverage.unsupported, 0);
    harness.transition.update(0.5);
    assert.ok(Math.abs(target.value - 2) < 0.00001);
    harness.transition.update(0.5);
    assert.ok(Math.abs(target.value) < 0.00001);
    assert.equal(harness.commits.at(-1).id, "original");
});

test("retarget rollback строит plan без confirm и откатывает старый transition", () => {
    const target = { value: 0 };
    const registry = new RuntimeConfigRegistry();
    registry.register({
        id: "owner",
        storageKey: "owner",
        target,
        capabilities: { value: "continuous" },
    });
    const harness = createHarness({
        registry,
        current: snapshot({ owner: { value: 0 } }),
        targets: {
            first: snapshot({ owner: { value: 10 } }),
            second: snapshot({ owner: { value: 20 } }),
        },
        config: { retargetPolicy: "rollback" },
        confirm: () => { throw new Error("ordinary save load must not prompt"); },
    });

    harness.transition.request("first");
    harness.transition.update(0.4);
    assert.ok(Math.abs(target.value - 4) < 0.00001);

    const retarget = harness.transition.request("second");
    assert.equal(retarget.action, "started");
    assert.equal(target.value, 0);
    harness.transition.update(0.5);
    assert.ok(Math.abs(target.value - 10) < 0.00001);
});

test("unsupported retarget не меняет старый transition, а valid retarget не запрашивает confirm", () => {
    const target = { value: 0 };
    const registry = new RuntimeConfigRegistry();
    registry.register({
        id: "owner",
        storageKey: "owner",
        target,
        capabilities: { value: "continuous" },
    });
    let confirmationCalls = 0;
    const harness = createHarness({
        registry,
        current: snapshot({ owner: { value: 0 } }),
        targets: {
            first: snapshot({ owner: { value: 10 } }),
            candidate: snapshot({ owner: { value: 20 } }),
            unsupported: snapshot({
                owner: { value: 20 },
                missing: { enabled: true },
            }),
        },
        confirm: () => {
            confirmationCalls += 1;
            return false;
        },
    });

    assert.equal(harness.transition.request("first").action, "started");
    harness.transition.update(0.4);
    const before = { ...harness.transition.runtime };
    const beforeValue = target.value;

    const unsupported = harness.transition.request("unsupported");
    assert.equal(unsupported.action, "refused");
    assert.equal(target.value, beforeValue);
    assert.deepEqual(harness.transition.runtime, before);
    assert.equal(harness.transition.isActive, true);

    const valid = harness.transition.request("candidate");
    assert.equal(valid.action, "started");
    assert.equal(target.value, beforeValue);
    assert.equal(harness.transition.isActive, true);
    assert.equal(confirmationCalls, 0);

    harness.transition.update(0.1);
    assert.ok(target.value > beforeValue);
});

test("prepare-owner, который мутировал config и бросил, входит в reverse rollback", () => {
    const first = { value: 0 };
    const second = { value: 0 };
    const rollbackOrder = [];
    const registry = new RuntimeConfigRegistry();
    registry.register({
        id: "first",
        storageKey: "first",
        target: first,
        priority: 10,
        capabilities: { value: "continuous" },
        prepare: () => { first.value = 101; },
        rollback: () => rollbackOrder.push("first"),
    });
    registry.register({
        id: "second",
        storageKey: "second",
        target: second,
        priority: 20,
        capabilities: { value: "continuous" },
        prepare: () => {
            second.value = 202;
            throw new Error("prepare probe");
        },
        rollback: () => rollbackOrder.push("second"),
    });
    const harness = createHarness({
        registry,
        current: snapshot({ first, second }),
        targets: { next: snapshot({ first: { value: 1 }, second: { value: 1 } }) },
    });

    const result = harness.transition.request("next");
    assert.equal(result.action, "refused");
    assert.deepEqual(first, { value: 0 });
    assert.deepEqual(second, { value: 0 });
    assert.deepEqual(rollbackOrder, ["second", "first"]);
    assert.equal(harness.transition.runtime.state, "failed");
});

test("ошибка accept-current commit не выходит наружу и откатывает owners reverse", () => {
    const first = { value: 0 };
    const second = { value: 0 };
    const rollbackOrder = [];
    const registry = new RuntimeConfigRegistry();
    registry.register({
        id: "first",
        storageKey: "first",
        target: first,
        priority: 10,
        capabilities: { value: "continuous" },
        rollback: () => rollbackOrder.push("first"),
    });
    registry.register({
        id: "second",
        storageKey: "second",
        target: second,
        priority: 20,
        capabilities: { value: "continuous" },
        rollback: () => rollbackOrder.push("second"),
    });
    const harness = createHarness({
        registry,
        current: snapshot({ first, second }),
        targets: { next: snapshot({ first: { value: 1 }, second: { value: 1 } }) },
        commitSnapshot: () => { throw new Error("quota probe"); },
    });

    harness.transition.request("next");
    harness.transition.update(0.4);
    let cancelResult = false;
    assert.doesNotThrow(() => {
        cancelResult = harness.transition.cancel("accept-current", true);
    });
    assert.equal(cancelResult, true);
    assert.deepEqual(first, { value: 0 });
    assert.deepEqual(second, { value: 0 });
    assert.deepEqual(rollbackOrder, ["second", "first"]);
    assert.equal(harness.transition.runtime.state, "failed");
    assert.match(harness.transition.runtime.error, /quota probe/);
    assert.equal(harness.transition.isActive, false);
});

test("timing config фиксируется на start и не переоткрывает discrete/rebuild switch", () => {
    const target = { enabled: false, resolution: 64, gain: 0 };
    const flags = { discrete: 0, rebuild: 0 };
    const mutableConfig = {
        durationMs: 1000,
        discreteSwitchAt: 0.25,
        rebuildSwitchAt: 0.25,
    };
    const registry = new RuntimeConfigRegistry();
    registry.register({
        id: "owner",
        storageKey: "owner",
        target,
        capabilities: {
            enabled: "discrete",
            resolution: "rebuild",
            gain: "continuous",
        },
        apply: (context) => {
            if (context.discreteChanged) flags.discrete += 1;
            if (context.rebuildChanged) flags.rebuild += 1;
        },
    });
    const harness = createHarness({
        registry,
        current: snapshot({ owner: target }),
        targets: { next: snapshot({ owner: { enabled: true, resolution: 128, gain: 1 } }) },
        config: mutableConfig,
    });

    harness.transition.request("next");
    harness.transition.update(0.3);
    assert.equal(target.enabled, true);
    assert.equal(target.resolution, 128);
    assert.deepEqual(flags, { discrete: 1, rebuild: 1 });

    mutableConfig.durationMs = 10000;
    mutableConfig.discreteSwitchAt = 0.9;
    mutableConfig.rebuildSwitchAt = 0.9;
    harness.transition.update(0.1);
    assert.equal(target.enabled, true);
    assert.equal(target.resolution, 128);
    assert.deepEqual(flags, { discrete: 1, rebuild: 1 });

    mutableConfig.durationMs = 100;
    mutableConfig.discreteSwitchAt = 0;
    mutableConfig.rebuildSwitchAt = 0;
    harness.transition.update(0.1);
    harness.transition.update(0.5);
    assert.deepEqual(flags, { discrete: 1, rebuild: 1 });
    assert.equal(harness.commits.length, 1);
});

test("Runtime Sync snapshot применяется через owner callbacks атомарно без confirm", () => {
    const target = { value: 1, enabled: false };
    const callbacks = [];
    const registry = new RuntimeConfigRegistry();
    registry.register({
        id: "owner",
        storageKey: "owner",
        target,
        capabilities: { value: "continuous", enabled: "discrete" },
        prepare: () => callbacks.push("prepare"),
        apply: (context) => callbacks.push(`apply:${context.final}`),
        commit: () => callbacks.push("commit"),
    });
    const current = snapshot({ owner: target });
    const remote = snapshot({ owner: { value: 7, enabled: true } });
    const harness = createHarness({
        registry,
        current,
        targets: {},
        confirm: () => { throw new Error("external snapshot must not prompt"); },
    });

    const result = harness.transition.applyExternalSnapshot("last", remote);
    assert.equal(result.action, "started");
    assert.equal(harness.transition.runtime.state, "completed");
    assert.deepEqual(target, { value: 7, enabled: true });
    assert.deepEqual(callbacks, ["prepare", "apply:true", "commit"]);
    assert.equal(harness.commits.length, 1);
    assert.equal(harness.commits[0].id, "last");
    assert.deepEqual(JSON.parse(harness.commits[0].value.owner), target);
});
