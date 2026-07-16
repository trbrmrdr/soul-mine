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

const { ColorEnergyStore } = require("../ColorEnergyStore.ts");
const {
    createColorEnergyConfig,
    normalizeColorEnergyConfigInPlace,
} = require("../ColorEnergyConfig.ts");

test("fresh config keeps gameplay opt-in and resource boost gate off", () => {
    const config = createColorEnergyConfig();
    assert.equal(config.enabled, true);
    assert.equal(config.integrations.boost_gate_enabled, false);
    assert.equal(config.integrations.world_transition_hook_enabled, false);
    assert.equal(config.integrations.bird_glow_hook_enabled, false);
});

test("normalization preserves nested objects bound by Tweakpane", () => {
    const config = createColorEnergyConfig();
    const extraction = config.extraction;
    const cloud = config.cloud;
    const presentation = config.presentation;
    const integrations = config.integrations;
    config.capacity = -10;
    config.presentation.max_clusters = 99;
    config.integrations.boost_cost = 99999;

    normalizeColorEnergyConfigInPlace(config);
    assert.strictEqual(config.extraction, extraction);
    assert.strictEqual(config.cloud, cloud);
    assert.strictEqual(config.presentation, presentation);
    assert.strictEqual(config.integrations, integrations);
    assert.equal(config.capacity, 1);
    assert.equal(config.presentation.max_clusters, 16);
    assert.equal(config.integrations.boost_cost, 1);
});

test("ledger conserves extracted amount through collect, overflow and spend", () => {
    const store = new ColorEnergyStore(10);
    store.acceptExtraction(14);
    assert.equal(store.inFlight, 14);

    assert.equal(store.collect(14, 0.2, 0.8, 0.4), 10);
    assert.equal(store.energy, 10);
    assert.equal(store.inFlight, 0);
    assert.equal(store.overflowTotal, 4);
    assert.equal(store.extractedTotal, 14);
    assert.ok(Math.abs(store.colorR - 0.2) < 1e-9);
    assert.ok(Math.abs(store.colorG - 0.8) < 1e-9);

    assert.equal(store.trySpend(6), true);
    assert.equal(store.energy, 4);
    assert.equal(store.spentTotal, 6);
    assert.ok(Math.abs(
        store.extractedTotal
        - (store.inFlight + store.energy + store.spentTotal + store.overflowTotal)
    ) < 1e-9);
});

test("atomic spend refuses an underfunded boost without partial mutation", () => {
    const store = new ColorEnergyStore(100);
    store.acceptExtraction(30);
    store.collect(30, 0.1, 0.5, 1);
    const before = store.snapshot();

    assert.equal(store.trySpend(40), false);
    assert.deepEqual(store.snapshot(), before);
    assert.equal(store.trySpend(30), true);
    assert.equal(store.energy, 0);
});

test("capacity reduction accounts excess as overflow", () => {
    const store = new ColorEnergyStore(20);
    store.acceptExtraction(18);
    store.collect(18, 1, 0.5, 0.25);
    store.setCapacity(12);

    assert.equal(store.energy, 12);
    assert.equal(store.overflowTotal, 6);
    assert.ok(Math.abs(store.colorR - 1) < 1e-9);
    assert.ok(Math.abs(store.colorG - 0.5) < 1e-9);
});
