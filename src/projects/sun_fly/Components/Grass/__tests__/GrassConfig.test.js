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

const motionCurvePath = require.resolve("../../../../../base/tweakpane/MotionCurve.ts");
const projectConfigPath = require.resolve("../../../config.ts");
require.cache[projectConfigPath] = {
    id: projectConfigPath,
    filename: projectConfigPath,
    loaded: true,
    exports: {
        conf_many: {
            CNT_PARTICLES_GRASS: 140000,
            CNT_PARTICLES_GRASS_OUT: 40000,
        },
        normalizeChSize: (value, minimum = 1) => {
            const rounded = Math.max(minimum, Math.round(Number(value) || minimum));
            return rounded % 2 === 0 ? rounded + 1 : rounded;
        },
    },
};
const curvePresets = {
    linear: [0, 0, 1, 1],
    ease_out: [0, 0, 0.58, 1],
    ease_in_out: [0.42, 0, 0.58, 1],
};
require.cache[motionCurvePath] = {
    id: motionCurvePath,
    filename: motionCurvePath,
    loaded: true,
    exports: {
        CURVE_PRESETS: curvePresets,
        cloneCurve: (curve) => [...curve],
        curveFromUnknown: (value, fallback) => Array.isArray(value) && value.length === 4
            ? value.map(Number)
            : [...fallback],
    },
};

const {
    createGrassConfigDefaults,
    normalizeGrassConfig,
} = require("../GrassConfig.ts");

test("Grass normalize сохраняет ссылки вложенных Interaction config", () => {
    const config = createGrassConfigDefaults();
    const interaction = config.tree.interaction;
    const pulse = interaction.pulse;
    const pulseChannels = pulse.debug_channels;
    const island = pulse.island;
    const islandChannels = island.debug_channels;

    Object.assign(pulse, { debug_map_enabled: true, mix: 0.42 });
    Object.assign(pulseChannels, { trail: false, output: true });
    Object.assign(island, { enabled: false, debug_map_enabled: true, radius: 12.5 });
    Object.assign(islandChannels, { passable: false, reachable: true });

    const normalized = normalizeGrassConfig(config);

    assert.strictEqual(normalized.tree.interaction, interaction);
    assert.strictEqual(normalized.tree.interaction.pulse, pulse);
    assert.strictEqual(normalized.tree.interaction.pulse.debug_channels, pulseChannels);
    assert.strictEqual(normalized.tree.interaction.pulse.island, island);
    assert.strictEqual(normalized.tree.interaction.pulse.island.debug_channels, islandChannels);
    assert.equal(pulse.debug_map_enabled, true);
    assert.equal(pulse.mix, 0.42);
    assert.equal(pulseChannels.trail, false);
    assert.equal(island.enabled, false);
    assert.equal(island.debug_map_enabled, true);
    assert.equal(island.radius, 12.5);
    assert.equal(islandChannels.passable, false);
    assert.equal(interaction.atlas_update_mode, "dirty_chunks");
    assert.equal("mode" in interaction, false);
    assert.equal("auto_actor" in interaction, false);
});

test("Grass normalize сохраняет A/B режим Dirty Chunks", () => {
    const config = createGrassConfigDefaults();
    config.tree.interaction.atlas_update_mode = "dirty_chunks";

    const normalized = normalizeGrassConfig(config);

    assert.equal(normalized.tree.interaction.atlas_update_mode, "dirty_chunks");
});

test("legacy Grass speed и pulse threshold мигрируют в canonical intervals", () => {
    const config = createGrassConfigDefaults();
    delete config.tree.interaction.speed_range;
    config.tree.interaction.speed_start = 0.35;
    config.tree.interaction.speed_end = 2.4;
    delete config.tree.interaction.pulse.pressure_range;
    config.tree.interaction.pulse.threshold = 0.17;

    const normalized = normalizeGrassConfig(config);

    assert.deepEqual(normalized.tree.interaction.speed_range, { min: 0.35, max: 2.4 });
    assert.equal(normalized.tree.interaction.pulse.pressure_range.min, 0.17);
    assert.ok(Math.abs(normalized.tree.interaction.pulse.pressure_range.max - 0.29) < 1e-9);
    assert.equal("speed_start" in normalized.tree.interaction, false);
    assert.equal("speed_end" in normalized.tree.interaction, false);
    assert.equal("threshold" in normalized.tree.interaction.pulse, false);
});

test("legacy Island fade мигрирует во внешний градиент и release", () => {
    const config = createGrassConfigDefaults();
    const island = config.tree.interaction.pulse.island;
    island.speed = 2.5;
    island.fade = 1.2;
    delete island.fade_in_time;
    delete island.end_falloff_width;
    delete island.release_time;
    delete island.color;

    const normalized = normalizeGrassConfig(config);

    assert.ok(Math.abs(normalized.tree.interaction.pulse.island.end_falloff_width - 3) < 1e-9);
    assert.ok(Math.abs(normalized.tree.interaction.pulse.island.release_time - 1.2) < 1e-9);
    assert.equal(normalized.tree.interaction.pulse.island.fade_in_time, 0.25);
    assert.equal(normalized.tree.interaction.pulse.island.color, "#7d5cff");
    assert.equal("fade" in normalized.tree.interaction.pulse.island, false);
});

test("текущий Island tail_width мигрирует без скачка внешнего вида", () => {
    const config = createGrassConfigDefaults();
    const island = config.tree.interaction.pulse.island;
    island.speed = 2;
    island.tail_width = 4;
    delete island.end_falloff_width;
    delete island.release_time;

    const normalized = normalizeGrassConfig(config);

    assert.equal(normalized.tree.interaction.pulse.island.end_falloff_width, 4);
    assert.equal(normalized.tree.interaction.pulse.island.release_time, 2);
    assert.equal("tail_width" in normalized.tree.interaction.pulse.island, false);
});

test("Grass Island Surface ограничивает отдельный budget", () => {
    const config = createGrassConfigDefaults();
    const islandSurface = config.tree.island_surface;
    Object.assign(islandSurface, {
        enabled: true,
        use_density_map: true,
        interaction_enabled: true,
        density_scale: 9,
        edge_inset: -1,
        max_instances: 900_000,
    });

    const normalized = normalizeGrassConfig(config);

    assert.equal(normalized.tree.island_surface.enabled, true);
    assert.equal(normalized.tree.island_surface.use_density_map, true);
    assert.equal(normalized.tree.island_surface.interaction_enabled, true);
    assert.equal(normalized.tree.island_surface.density_scale, 2);
    assert.equal(normalized.tree.island_surface.edge_inset, 0);
    assert.equal(normalized.tree.island_surface.max_instances, 100_000);
});

test("legacy Grass Island Surface не включает новые consumers сам", () => {
    const config = createGrassConfigDefaults();
    delete config.tree.island_surface.use_density_map;
    delete config.tree.island_surface.interaction_enabled;

    const normalized = normalizeGrassConfig(config);

    assert.equal(normalized.tree.island_surface.use_density_map, false);
    assert.equal(normalized.tree.island_surface.interaction_enabled, false);
});

test("legacy Grass save получает независимые Contact и Island debug defaults", () => {
    const config = createGrassConfigDefaults();
    delete config.tree.interaction.pulse.debug_map_enabled;
    delete config.tree.interaction.pulse.debug_channels;
    delete config.tree.interaction.pulse.island.debug_channels;

    const normalized = normalizeGrassConfig(config);

    assert.equal(normalized.tree.interaction.pulse.debug_map_enabled, false);
    assert.deepEqual(normalized.tree.interaction.pulse.debug_channels, {
        trail: true,
        pressure: true,
        fresh: true,
        output: true,
    });
    assert.deepEqual(normalized.tree.interaction.pulse.island.debug_channels, {
        passable: true,
        reachable: true,
        seed: true,
        frontier: true,
        active: true,
    });
});
