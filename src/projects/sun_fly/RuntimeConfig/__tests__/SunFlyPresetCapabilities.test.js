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

const { RuntimeConfigRegistry } = require("../../../../base/settings/transitions/index.ts");
const {
    SUNFLY_CAMERA_PRESET_CAPABILITIES,
    SUNFLY_CLOUD_PRESET_CAPABILITIES,
    SUNFLY_GRASS_PRESET_CAPABILITIES,
    SUNFLY_POST_EFFECTS_PRESET_CAPABILITIES,
} = require("../SunFlyPresetCapabilities.ts");
const {
    prepareSunFlyProjectSaveSnapshot,
} = require("../../saves/ProjectSaveCatalog.ts");
const {
    COLOR_ENERGY_CONFIG_KEY,
} = require("../../Components/ColorEnergy/ColorEnergyConfig.ts");
const {
    WORLD_TRANSITION_CONFIG_KEY,
} = require("../../Components/WorldTransition/WorldTransitionConfig.ts");
const last = require("../../saves/last.json");
const variant = require("../../saves/variant.json");

function prepare(raw) {
    const snapshot = prepareSunFlyProjectSaveSnapshot(raw);
    Object.keys(snapshot).forEach((key) => {
        if (key.endsWith("__tweakpane_ui_state__")
            || key.endsWith("__tweakpane_pane_width__")
            || key.endsWith("__release_settings_revision__")) {
            delete snapshot[key];
        }
    });
    delete snapshot.hero_spirit_config_v5;
    return snapshot;
}

function createRegistry(source) {
    const registry = new RuntimeConfigRegistry();
    registry.ignoreStorageKey("base");
    const register = (id, storageKey, capabilities) => registry.register({
        id,
        storageKey,
        target: JSON.parse(source[storageKey]),
        capabilities,
        defaultCapability: "unsupported",
    });
    register("grass", "gras_config", SUNFLY_GRASS_PRESET_CAPABILITIES);
    register("cloud", "cloud_field_config_v2", SUNFLY_CLOUD_PRESET_CAPABILITIES);
    register("camera", "character-bird-confCamera", SUNFLY_CAMERA_PRESET_CAPABILITIES);
    register("effects", "post_effects_config", SUNFLY_POST_EFFECTS_PRESET_CAPABILITIES);
    return registry;
}

test("SunFly last↔variant полностью покрыты live capability map в обе стороны", () => {
    const sourceSnapshot = prepare(last);
    const targetSnapshot = prepare(variant);
    assert.equal(sourceSnapshot[COLOR_ENERGY_CONFIG_KEY], targetSnapshot[COLOR_ENERGY_CONFIG_KEY]);
    assert.equal(sourceSnapshot[WORLD_TRANSITION_CONFIG_KEY], targetSnapshot[WORLD_TRANSITION_CONFIG_KEY]);
    const plans = [
        createRegistry(last).createPlan({
            saveId: "variant",
            sourceSnapshot,
            targetSnapshot,
        }),
        createRegistry(variant).createPlan({
            saveId: "last",
            sourceSnapshot: targetSnapshot,
            targetSnapshot: sourceSnapshot,
        }),
    ];

    plans.forEach((plan) => {
        assert.equal(plan.coverage.liveReady, true);
        assert.equal(plan.coverage.covered, 15);
        assert.equal(plan.coverage.unsupported, 0);
        assert.deepEqual(plan.owners.map((owner) => owner.adapter.id), [
            "camera",
            "cloud",
            "effects",
            "grass",
        ]);
    });
});
