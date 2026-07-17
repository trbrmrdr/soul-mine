const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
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

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
    if (request === "../../config" && parent?.filename?.endsWith("WorldVisualLabConfig.ts")) {
        return {
            normalizeChSize(value, fallback = 3) {
                const number = Math.floor(Number(value));
                if (!Number.isFinite(number)) return fallback;
                return Math.max(1, Math.min(31, number % 2 === 0 ? number + 1 : number));
            },
        };
    }
    return originalLoad.call(this, request, parent, isMain);
};

const {
    createWorldVisualLabConfig,
    normalizeWorldVisualLabConfig,
} = require("../WorldVisualLabConfig.ts");
const {
    TREE_SPECIES_CATALOG,
    isTreeSpeciesAvailable,
} = require("../TreeSpeciesCatalog.ts");
Module._load = originalLoad;

test("SeedThree is opt-in while its complete species catalog remains configurable", () => {
    const config = createWorldVisualLabConfig();
    assert.equal(config.trees.providers.soulmine, true);
    assert.equal(config.trees.providers.seedthree, false);
    const seedThree = TREE_SPECIES_CATALOG.filter(item => item.provider === "seedthree");
    assert.equal(seedThree.length, 10);
    seedThree.forEach(item => assert.equal(config.trees.species[item.id].enabled, true));
});

test("legacy saves migrate without enabling the SeedThree runtime", () => {
    const config = normalizeWorldVisualLabConfig({
        trees: {
            enabled: true,
            count: 12,
            species: {
                "dreamweaver_tree-yellow": { enabled: false },
            },
        },
    });
    assert.equal(config.trees.providers.seedthree, false);
    assert.equal(config.trees.providers.soulmine, true);
    assert.equal(config.trees.species["dreamweaver_tree-yellow"].enabled, false);
    assert.ok(config.trees.species["seedthree-white-oak"]);
});

test("tree vertical thresholds normalize monotonically and stay opt-in", () => {
    const config = normalizeWorldVisualLabConfig({
        trees: {
            vertical_lod: {
                enabled: true,
                near_end_cells: 20,
                fit_end_cells: 2,
                far_end_cells: 1,
                hysteresis_cells: 999,
            },
        },
    });
    assert.equal(config.trees.vertical_lod.enabled, true);
    assert.equal(config.trees.vertical_lod.near_end_cells, 20);
    assert.equal(config.trees.vertical_lod.fit_end_cells, 20.05);
    assert.equal(config.trees.vertical_lod.far_end_cells, 20.1);
    assert.ok(config.trees.vertical_lod.hysteresis_cells < 0.025);
    assert.equal(createWorldVisualLabConfig().trees.vertical_lod.enabled, false);
});

test("Island Trees остаются opt-in и имеют отдельный малый budget", () => {
    const defaults = createWorldVisualLabConfig().trees.island_surface;
    assert.equal(defaults.enabled, false);
    assert.equal(defaults.use_density_map, true);

    const config = normalizeWorldVisualLabConfig({
        trees: {
            island_surface: {
                enabled: true,
                use_density_map: false,
                density_scale: 999,
                edge_inset: -1,
                max_instances: 50_000,
            },
        },
    });
    assert.equal(config.trees.island_surface.enabled, true);
    assert.equal(config.trees.island_surface.use_density_map, false);
    assert.equal(config.trees.island_surface.density_scale, 8);
    assert.equal(config.trees.island_surface.edge_inset, 0);
    assert.equal(config.trees.island_surface.max_instances, 512);
});

test("provider and Morph-biome gates form one eligible palette", () => {
    const oak = TREE_SPECIES_CATALOG.find(item => item.id === "seedthree-white-oak");
    const saguaro = TREE_SPECIES_CATALOG.find(item => item.id === "seedthree-saguaro");
    const providers = { soulmine: true, seedthree: true };
    assert.equal(isTreeSpeciesAvailable(oak, providers, "temperate"), true);
    assert.equal(isTreeSpeciesAvailable(oak, providers, "desert"), false);
    assert.equal(isTreeSpeciesAvailable(saguaro, providers, "desert"), true);
    assert.equal(isTreeSpeciesAvailable(saguaro, { ...providers, seedthree: false }, "all"), false);
});
