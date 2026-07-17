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
} = require("../../../../base/settings/transitions/index.ts");
const {
    SUNFLY_CAMERA_PRESET_CAPABILITIES,
    SUNFLY_CLOUD_PRESET_CAPABILITIES,
    SUNFLY_COLOR_ENERGY_PRESET_CAPABILITIES,
    SUNFLY_DEBUG_MAP_PRESET_CAPABILITIES,
    SUNFLY_FIELD_DEBUG_PRESET_CAPABILITIES,
    SUNFLY_GRASS_PRESET_CAPABILITIES,
    SUNFLY_HERO_AUTO_MOTION_PRESET_CAPABILITIES,
    SUNFLY_HERO_MOTION_PRESET_CAPABILITIES,
    SUNFLY_HERO_SPIRIT_PRESET_CAPABILITIES,
    SUNFLY_ISLAND_FIELD_PRESET_CAPABILITIES,
    SUNFLY_MORPH_MESH_PRESET_CAPABILITIES,
    SUNFLY_POST_EFFECTS_PRESET_CAPABILITIES,
    SUNFLY_WORLD_TRANSITION_PRESET_CAPABILITIES,
    SUNFLY_WORLD_VISUAL_PRESET_CAPABILITIES,
    SUNFLY_WORLD_WIND_PRESET_CAPABILITIES,
} = require("../SunFlyPresetCapabilities.ts");
const {
    HERO_SPIRIT_CONFIG_KEY,
    createHeroSpiritConfig,
    normalizeHeroSpiritConfig,
} = require("../../Components/HeroSpirit/HeroSpiritConfig.ts");
const {
    prepareSunFlyProjectSaveSnapshot,
} = require("../../saves/ProjectSaveCatalog.ts");
const {
    overlayDefinedProjectSaveConfig,
} = require("../SunFlyProjectSaveOverlay.ts");
const last = require("../../saves/last.json");
const variant03 = require("../../saves/variant.03.json");
const variant = require("../../saves/variant.json");

function prepare(raw) {
    return prepareSunFlyProjectSaveSnapshot(raw);
}

function extendFixtureSchema(current, saved) {
    if (saved == null || typeof saved !== "object" || Array.isArray(saved)) return saved;
    const result = current && typeof current === "object" && !Array.isArray(current)
        ? { ...current }
        : {};
    Object.keys(saved).forEach((key) => {
        const savedValue = saved[key];
        result[key] = savedValue && typeof savedValue === "object" && !Array.isArray(savedValue)
            ? extendFixtureSchema(result[key], savedValue)
            : savedValue;
    });
    return result;
}

function createRuntimeTarget(storageKey, source, knownSnapshots) {
    const schema = knownSnapshots.reduce((current, snapshot) => {
        if (typeof snapshot[storageKey] !== "string") return current;
        return extendFixtureSchema(current, JSON.parse(snapshot[storageKey]));
    }, {});
    return overlayDefinedProjectSaveConfig(schema, JSON.parse(source[storageKey]));
}

function createRegistry(source, knownSnapshots) {
    const registry = new RuntimeConfigRegistry();
    registry.ignoreStorageKey("base");
    const register = (
        id,
        storageKey,
        capabilities,
        defaultCapability = "discrete",
        normalize = null,
    ) => {
        if (typeof source[storageKey] !== "string") return;
        const runtimeTarget = createRuntimeTarget(storageKey, source, knownSnapshots);
        registry.register({
            id,
            storageKey,
            target: runtimeTarget,
            capabilities,
            defaultCapability,
            normalize: (value) => normalize
                ? normalize(value)
                : overlayDefinedProjectSaveConfig(runtimeTarget, value),
            apply() {},
            rollback() {},
        });
    };
    register("grass", "gras_config", SUNFLY_GRASS_PRESET_CAPABILITIES);
    register("cloud", "cloud_field_config_v2", SUNFLY_CLOUD_PRESET_CAPABILITIES);
    register("camera", "character-bird-confCamera", SUNFLY_CAMERA_PRESET_CAPABILITIES);
    register("effects", "post_effects_config", SUNFLY_POST_EFFECTS_PRESET_CAPABILITIES);
    register(
        "hero-spirit",
        HERO_SPIRIT_CONFIG_KEY,
        SUNFLY_HERO_SPIRIT_PRESET_CAPABILITIES,
        { kind: "rebuild", rebuildGroup: "hero-spirit.runtime" },
        normalizeHeroSpiritConfig,
    );
    register("hero", "character-bird-confHero", SUNFLY_HERO_MOTION_PRESET_CAPABILITIES);
    register("auto", "hero_auto_motion", SUNFLY_HERO_AUTO_MOTION_PRESET_CAPABILITIES);
    register("energy", "color_energy_config_v1", SUNFLY_COLOR_ENERGY_PRESET_CAPABILITIES);
    register("debug-map", "debug_map_dock_config_v1", SUNFLY_DEBUG_MAP_PRESET_CAPABILITIES);
    register("field-debug", "-field_debug_config", SUNFLY_FIELD_DEBUG_PRESET_CAPABILITIES);
    register("island", "island_field_config_v1", SUNFLY_ISLAND_FIELD_PRESET_CAPABILITIES);
    register(
        "morph",
        "morphMesh_config",
        SUNFLY_MORPH_MESH_PRESET_CAPABILITIES,
        { kind: "unsupported", reason: "MorphMesh path needs an explicit runtime owner" },
    );
    register("world-transition", "world_transition_config_v1", SUNFLY_WORLD_TRANSITION_PRESET_CAPABILITIES);
    register("world-visual", "world_visual_lab_config", SUNFLY_WORLD_VISUAL_PRESET_CAPABILITIES);
    register("world-wind", "world_wind_config_v1", SUNFLY_WORLD_WIND_PRESET_CAPABILITIES);
    return registry;
}

test("sparse Project Save сохраняет runtime-поля, рекурсивно объединяет объекты и заменяет массивы", () => {
    const current = {
        camera: { yaw: 12, pitch: 4, collision: { enabled: true, radius: 3 } },
        palette: ["#111111", "#222222"],
        enabled: true,
    };
    const saved = {
        camera: {
            yaw: 28,
            pitch: undefined,
            collision: { radius: 7, removedLegacyField: true },
            removedLegacyGroup: { enabled: true },
        },
        palette: ["#abcdef"],
        enabled: undefined,
        removedRootField: 42,
    };

    const merged = overlayDefinedProjectSaveConfig(current, saved);

    assert.deepEqual(merged, {
        camera: { yaw: 28, pitch: 4, collision: { enabled: true, radius: 7 } },
        palette: ["#abcdef"],
        enabled: true,
    });
    assert.notEqual(merged, current);
    assert.notEqual(merged.camera, current.camera);
    assert.notEqual(merged.palette, current.palette);
});

test("HeroSpirit Project Save сохраняет v5 и дополняет старые варианты code defaults", () => {
    const preparedLegacy = prepare({ legacy: "true" });
    assert.deepEqual(
        JSON.parse(preparedLegacy[HERO_SPIRIT_CONFIG_KEY]),
        createHeroSpiritConfig(),
    );

    const saved = normalizeHeroSpiritConfig({
        enabled: false,
        simulator: { amount: "4k" },
    });
    const preparedCurrent = prepare({
        [HERO_SPIRIT_CONFIG_KEY]: JSON.stringify(saved),
    });
    assert.deepEqual(JSON.parse(preparedCurrent[HERO_SPIRIT_CONFIG_KEY]), saved);
});

test("SunFly 01/02/03 применяются только live и никогда не вызывают reload", () => {
    const saves = [
        { id: "last", raw: last },
        { id: "variant.03", raw: variant03 },
        { id: "variant", raw: variant },
    ];

    const preparedSaves = saves.map((save) => ({ ...save, snapshot: prepare(save.raw) }));
    const knownSnapshots = preparedSaves.map((save) => save.snapshot);

    preparedSaves.forEach((source) => preparedSaves.forEach((target) => {
        if (source.id === target.id) return;
        const sourceSnapshot = source.snapshot;
        const targetSnapshot = target.snapshot;
        const registry = createRegistry(sourceSnapshot, knownSnapshots);
        const plan = registry.createPlan({
            saveId: target.id,
            sourceSnapshot,
            targetSnapshot,
            definitionSourceSnapshot: sourceSnapshot,
        });
        const commits = [];
        const transition = new ProjectPresetTransition({
            registry,
            getConfig: () => ({ loadMode: "auto", durationMs: 0 }),
            getCurrentSnapshot: () => ({ ...sourceSnapshot }),
            getAppliedSnapshot: () => ({ ...sourceSnapshot }),
            loadTargetSnapshot: (saveId) => saveId === target.id
                ? { ...targetSnapshot }
                : null,
            commitSnapshot: (saveId, snapshot) => commits.push({ saveId, snapshot }),
            reloadTarget: () => { throw new Error("Project Save must never reload the page"); },
        });

        const result = transition.request(target.id);
        const route = `${source.id} → ${target.id}`;
        assert.equal(
            plan.coverage.liveReady,
            true,
            `${route}: ${JSON.stringify(plan.coverage.items.filter((item) => item.capability === "unsupported"))}`,
        );
        assert.equal(plan.coverage.unsupported, 0, route);
        plan.owners.forEach((owner) => owner.operations.forEach((operation) => {
            assert.notEqual(operation.from, undefined, `${route}: ${owner.adapter.id}.${operation.pathText} from`);
            assert.notEqual(operation.to, undefined, `${route}: ${owner.adapter.id}.${operation.pathText} to`);
        }));
        assert.equal(result.action, "started", route);
        for (let frame = 0; frame < 16 && commits.length === 0; frame += 1) {
            transition.update(0);
        }
        assert.equal(commits.at(-1)?.saveId, target.id, route);
    }));
});
