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
    WORLD_WIND_SCHEMA_VERSION,
    applyWorldWindConfigInPlace,
    createWorldWindConfig,
    normalizeWorldWindConfig,
} = require("../WorldWindConfig.ts");

test("fresh defaults enable canonical World Regions v1 layout", () => {
    const config = createWorldWindConfig();

    assert.equal(config.schema_version, WORLD_WIND_SCHEMA_VERSION);
    assert.equal(config.visualization.layout_mode, "world_regions_v1");
    assert.deepEqual(
        Object.keys(config.region_grid.regions),
        ["ground", "mid", "sky"],
    );
    assert.deepEqual(config.region_grid.residency, {
        near_window: 3,
        mid_window: 5,
        far_window: 7,
        preload_window: 9,
    });
    assert.equal(config.region_grid.debug.show_focus_cell, true);
    assert.equal(config.region_grid.debug.show_residency_cells, true);
    assert.equal(config.region_grid.debug.show_residency, true);
    assert.equal(config.region_grid.debug.sample_color_by, "region");
    assert.equal(config.region_grid.debug.depth_mode, "scene");
    assert.equal(config.debug.scene_scope, "slice");
});

test("stored particle appearance stays unchanged until sample coloring is explicitly saved", () => {
    const config = normalizeWorldWindConfig({
        schema_version: 8,
        visualization: {
            enabled: true,
            color_low: "#123456",
            color_high: "#abcdef",
        },
        region_grid: { debug: {} },
    });

    assert.equal(config.visualization.color_low, "#123456");
    assert.equal(config.visualization.color_high, "#abcdef");
    assert.equal(config.region_grid.debug.sample_color_by, "appearance");
});

test("pre-v8 save with an existing visualization remains legacy", () => {
    const config = normalizeWorldWindConfig({
        schema_version: 7,
        visualization: {
            enabled: true,
            window_chunks: 11,
            vertical_cells: 5,
            min_height: -2,
            max_height: 30,
        },
    });

    assert.equal(config.visualization.layout_mode, "legacy_slab");
    assert.equal(config.visualization.window_chunks, 11);
    assert.equal(config.visualization.vertical_cells, 5);
    assert.equal(config.visualization.min_height, -2);
    assert.equal(config.visualization.max_height, 30);
});

test("pre-v8 save without visualization also remains legacy", () => {
    const config = normalizeWorldWindConfig({
        schema_version: 7,
        enabled: true,
        base: { speed: 0.7 },
    });

    assert.equal(config.visualization.layout_mode, "legacy_slab");
    assert.equal(config.visualization.enabled, true);
    assert.equal(config.base.speed, 0.7);
});

test("explicit v8 region mode normalizes ordered residency windows", () => {
    const config = normalizeWorldWindConfig({
        schema_version: 8,
        visualization: { layout_mode: "world_regions_v1" },
        region_grid: {
            residency: {
                near_window: 4,
                mid_window: 2,
                far_window: 8,
                preload_window: 6,
            },
        },
    });

    assert.deepEqual(config.region_grid.residency, {
        near_window: 5,
        mid_window: 5,
        far_window: 9,
        preload_window: 9,
    });
});

test("bounded XZ extents use the same odd 1..255 contract as TwinPeek", () => {
    const config = normalizeWorldWindConfig({
        schema_version: 8,
        visualization: { layout_mode: "world_regions_v1" },
        region_grid: {
            regions: {
                ground: {
                    coverage: "bounded",
                    size_cells_x: 256,
                    size_cells_z: 12,
                },
            },
        },
    });

    assert.equal(config.region_grid.regions.ground.size_cells_x, 255);
    assert.equal(config.region_grid.regions.ground.size_cells_z, 13);
});

test("unified debug fields normalize enums and migrate the legacy residency flag", () => {
    const legacy = normalizeWorldWindConfig({
        schema_version: 8,
        visualization: { layout_mode: "world_regions_v1" },
        region_grid: {
            debug: {
                show_residency: false,
                sample_color_by: "physical_domain",
                depth_mode: "depth_aware",
            },
        },
        debug: { scene_scope: "all_regions" },
    });

    assert.equal(legacy.region_grid.debug.show_residency_cells, false);
    assert.equal(legacy.region_grid.debug.show_residency, false);
    assert.equal(legacy.region_grid.debug.sample_color_by, "physical_domain");
    assert.equal(legacy.region_grid.debug.depth_mode, "depth_aware");
    assert.equal(legacy.debug.scene_scope, "all_regions");

    const canonical = normalizeWorldWindConfig({
        schema_version: 8,
        visualization: { layout_mode: "world_regions_v1" },
        region_grid: {
            debug: {
                show_residency_cells: true,
                show_residency: false,
                sample_color_by: "unknown",
                depth_mode: "unknown",
            },
        },
        debug: { scene_scope: "unknown" },
    });

    assert.equal(canonical.region_grid.debug.show_residency_cells, true);
    assert.equal(canonical.region_grid.debug.show_residency, true);
    assert.equal(canonical.region_grid.debug.sample_color_by, "region");
    assert.equal(canonical.region_grid.debug.depth_mode, "scene");
    assert.equal(canonical.debug.scene_scope, "slice");
});

test("in-place apply preserves every object bound by TwinPeek", () => {
    const target = createWorldWindConfig();
    const refs = {
        visualization: target.visualization,
        regionGrid: target.region_grid,
        regions: target.region_grid.regions,
        ground: target.region_grid.regions.ground,
        mid: target.region_grid.regions.mid,
        sky: target.region_grid.regions.sky,
        residency: target.region_grid.residency,
        debug: target.region_grid.debug,
        sceneDebug: target.debug,
    };

    applyWorldWindConfigInPlace(target, {
        schema_version: 8,
        visualization: { layout_mode: "world_regions_v1" },
        region_grid: {
            regions: {
                ground: { base_cell_y: -4, height_cells: 3 },
                mid: { base_cell_y: 5, height_cells: 4 },
                sky: { base_cell_y: 12, height_cells: 6 },
            },
            residency: {
                near_window: 5,
                mid_window: 7,
                far_window: 11,
                preload_window: 13,
            },
            debug: {
                selected_region: "sky",
                show_focus_cell: false,
                show_residency_cells: false,
                sample_color_by: "density",
                depth_mode: "xray",
            },
        },
        debug: { scene_scope: "resident_cells" },
    });

    assert.equal(target.visualization, refs.visualization);
    assert.equal(target.region_grid, refs.regionGrid);
    assert.equal(target.region_grid.regions, refs.regions);
    assert.equal(target.region_grid.regions.ground, refs.ground);
    assert.equal(target.region_grid.regions.mid, refs.mid);
    assert.equal(target.region_grid.regions.sky, refs.sky);
    assert.equal(target.region_grid.residency, refs.residency);
    assert.equal(target.region_grid.debug, refs.debug);
    assert.equal(target.debug, refs.sceneDebug);
    assert.equal(target.region_grid.regions.ground.base_cell_y, -4);
    assert.equal(target.region_grid.regions.sky.height_cells, 6);
    assert.equal(target.region_grid.debug.selected_region, "sky");
    assert.equal(target.region_grid.debug.show_focus_cell, false);
    assert.equal(target.region_grid.debug.show_residency_cells, false);
    assert.equal(target.region_grid.debug.show_residency, false);
    assert.equal(target.region_grid.debug.sample_color_by, "density");
    assert.equal(target.region_grid.debug.depth_mode, "xray");
    assert.equal(target.debug.scene_scope, "resident_cells");
});
