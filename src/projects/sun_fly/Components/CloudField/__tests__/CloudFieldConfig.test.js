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
    createCloudFieldConfig,
    normalizeCloudFieldConfig,
} = require("../CloudFieldConfig.ts");
const {
    createCloudFieldSkyTimeConfig,
    evaluateCloudFieldSkyTime,
} = require("../CloudFieldSkyTimeState.ts");

test("stable geometry восстанавливает baseline altitude/height/haze", () => {
    const source = createCloudFieldConfig();
    source.altitude = 40;
    source.height = 35;
    source.screen_fog = 0.9;
    source.volume_appearance.experimental_enabled = false;
    Object.assign(source.volume_appearance.stable, {
        altitude: 12,
        height: 18,
        haze: 0.23,
    });

    const normalized = normalizeCloudFieldConfig(source);

    assert.equal(normalized.altitude, 12);
    assert.equal(normalized.height, 18);
    assert.equal(normalized.screen_fog, 0.23);
});

test("experimental volume применяет отдельную геометрию без side-профилей", () => {
    const source = createCloudFieldConfig();
    source.volume_appearance.experimental_enabled = true;
    Object.assign(source.volume_appearance.experimental, {
        altitude: 7,
        height: 11,
        haze: 0.31,
    });

    const normalized = normalizeCloudFieldConfig(source);

    assert.equal(normalized.altitude, 7);
    assert.equal(normalized.height, 11);
    assert.equal(normalized.screen_fog, 0.31);
    assert.equal(normalized.island_clouds.mode, "upper_only");
});

test("legacy Island profile мигрирует в независимый Island layer", () => {
    const source = createCloudFieldConfig();
    source.volume_appearance = {
        experimental_enabled: true,
        profile: "island",
        profiles: {
            both: { altitude: 15, height: 16, haze: 0.1 },
            island: { altitude: 0.45, height: 9.5, haze: 0.17 },
        },
        stable: { altitude: 15, height: 16, haze: 0.1 },
        underside_lift: 0.3,
        underside_density: 0.82,
    };
    delete source.island_clouds.depth;
    delete source.island_clouds.surface_gap;
    delete source.island_clouds.haze;

    const normalized = normalizeCloudFieldConfig(source);

    assert.equal(normalized.altitude, 15);
    assert.equal(normalized.height, 16);
    assert.equal(normalized.island_clouds.surface_gap, 0.45);
    assert.equal(normalized.island_clouds.depth, 9.5);
    assert.equal(normalized.island_clouds.haze, 0.17);
    assert.equal(normalized.island_clouds.experimental_enabled, true);
    assert.equal(normalized.island_clouds.mode, "island_only");
});

test("Cloud Island distribution имеет собственный height-mask contract", () => {
    const source = createCloudFieldConfig();
    Object.assign(source.island_clouds, {
        distribution_source: "cloud_height",
        height_min: -2,
        height_max: 3,
        height_invert: true,
        height_cutoff: 0.68,
        height_softness: 0.12,
    });

    const normalized = normalizeCloudFieldConfig(source);
    assert.equal(normalized.island_clouds.distribution_source, "cloud_height");
    assert.equal(normalized.island_clouds.height_min, -2);
    assert.equal(normalized.island_clouds.height_max, 3);
    assert.equal(normalized.island_clouds.height_invert, true);
    assert.equal(normalized.island_clouds.height_cutoff, 0.68);
    assert.equal(normalized.island_clouds.height_softness, 0.12);
});

test("Cloud State Island obstacles остаются opt-in и capped", () => {
    const defaults = createCloudFieldConfig();
    assert.equal(defaults.state_field.island_obstacles_enabled, false);

    Object.assign(defaults.state_field, {
        island_obstacles_enabled: true,
        island_obstacle_limit: 99,
        island_obstacle_padding: 9,
        island_obstacle_strength: -1,
        debug_view: "obstacles",
    });
    const normalized = normalizeCloudFieldConfig(defaults);
    assert.equal(normalized.state_field.island_obstacles_enabled, true);
    assert.equal(normalized.state_field.island_obstacle_limit, 8);
    assert.equal(normalized.state_field.island_obstacle_padding, 1.5);
    assert.equal(normalized.state_field.island_obstacle_strength, 0);
    assert.equal(normalized.state_field.debug_view, "obstacles");
});

test("Tapered Island V2 является opt-in и сохраняет V1 для старых save", () => {
    const defaults = createCloudFieldConfig();
    assert.equal(defaults.island_clouds.shape_variant, "cloud_v1");
    assert.equal(defaults.island_clouds.underside_taper, 0.72);

    const v2Source = createCloudFieldConfig();
    v2Source.island_clouds.shape_variant = "tapered_v2";
    v2Source.island_clouds.underside_taper = 0.83;
    const v2 = normalizeCloudFieldConfig(v2Source);
    assert.equal(v2.island_clouds.shape_variant, "tapered_v2");
    assert.equal(v2.island_clouds.underside_taper, 0.83);

    const legacySource = createCloudFieldConfig();
    delete legacySource.island_clouds.shape_variant;
    delete legacySource.island_clouds.underside_taper;
    const legacy = normalizeCloudFieldConfig(legacySource);
    assert.equal(legacy.island_clouds.shape_variant, "cloud_v1");
    assert.equal(legacy.island_clouds.underside_taper, 0.72);

    const invalidSource = createCloudFieldConfig();
    invalidSource.island_clouds.shape_variant = "unknown";
    invalidSource.island_clouds.underside_taper = 4;
    const invalid = normalizeCloudFieldConfig(invalidSource);
    assert.equal(invalid.island_clouds.shape_variant, "cloud_v1");
    assert.equal(invalid.island_clouds.underside_taper, 1);
});

test("Upper и Island сохраняют независимую geometry без третьего combined-профиля", () => {
    const source = createCloudFieldConfig();
    source.volume_appearance.experimental_enabled = true;
    Object.assign(source.volume_appearance.experimental, {
        altitude: 21,
        height: 14,
        haze: 0.27,
    });
    Object.assign(source.island_clouds, {
        experimental_enabled: true,
        mode: "upper_island",
        surface_gap: 1.75,
        depth: 9.5,
        haze: 0.63,
    });

    const normalized = normalizeCloudFieldConfig(source);

    assert.equal(normalized.altitude, 21);
    assert.equal(normalized.height, 14);
    assert.equal(normalized.screen_fog, 0.27);
    assert.equal(normalized.island_clouds.surface_gap, 1.75);
    assert.equal(normalized.island_clouds.depth, 9.5);
    assert.equal(normalized.island_clouds.haze, 0.63);
    assert.equal("profiles" in normalized.island_clouds, false);
});

test("legacy colors мигрируют в единую appearance palette", () => {
    const source = createCloudFieldConfig();
    delete source.appearance;
    source.color_low = "#112233";
    source.color_mid = "#445566";
    source.color_high = "#778899";
    const normalized = normalizeCloudFieldConfig(source);

    assert.deepEqual(normalized.appearance.day, {
        shadow: "#112233",
        body: "#445566",
        light: "#778899",
    });
    assert.equal("color_low" in normalized, false);
    assert.equal("color_mid" in normalized, false);
    assert.equal("color_high" in normalized, false);
});

test("legacy carrier, Soft, Cluster и CPU preview поля удаляются из save", () => {
    const removedKeys = [
        "mesh_enabled",
        "soft_enabled",
        "soft_layers",
        "soft_detail",
        "soft_warp",
        "soft_drift",
        "soft_light",
        "soft_opacity",
        "cluster_enabled",
        "cluster_wireframe",
        "cluster_resolution",
        "cluster_threshold",
        "cluster_min_cells",
        "cluster_max_count",
        "cluster_segments",
        "cluster_padding",
        "cluster_vertical_scale",
        "wireframe",
        "chunk_resolution",
        "center_chunk_resolution",
        "map_resolution",
        "preview_enabled",
        "preview_size",
        "screen_far",
        "screen_edge_fix",
        "octaves",
        "lacunarity",
        "gain",
        "surface_follow",
        "radius_min",
        "radius_max",
        "lobes_per_cell",
        "lobe_spread",
        "lobe_scale_jitter",
        "vertical_scale",
        "opacity",
    ];
    const defaults = createCloudFieldConfig();
    const source = {
        ...defaults,
        ...Object.fromEntries(removedKeys.map((key) => [key, 999])),
    };

    const normalized = normalizeCloudFieldConfig(source);

    removedKeys.forEach((key) => {
        assert.equal(key in defaults, false, `default still contains ${key}`);
        assert.equal(key in normalized, false, `normalized save still contains ${key}`);
    });
    assert.equal(normalized.chunk_window, defaults.chunk_window);
    assert.equal(normalized.frequency, defaults.frequency);
});

test("screen debug view сохраняется и не форсируется обратно в Final", () => {
    const source = createCloudFieldConfig();
    source.screen_debug_view = "density";

    const normalized = normalizeCloudFieldConfig(source);

    assert.equal(normalized.screen_debug_view, "density");
});

test("sky-time evaluator переиспользует переданный runtime snapshot", () => {
    const config = createCloudFieldSkyTimeConfig();
    const out = {
        hour: 0,
        sun_elevation: 0,
        sun_azimuth: 0,
        sun_x: 0,
        sun_y: 0,
        sun_z: 0,
        day_factor: 0,
        twilight_factor: 0,
        night_factor: 0,
    };

    assert.strictEqual(evaluateCloudFieldSkyTime(config, 45, 10, out), out);
});

test("solar runtime проходит sunrise → apex → sunset по одной азимутальной дуге", () => {
    const config = createCloudFieldSkyTimeConfig();
    Object.assign(config, {
        enabled: true,
        sunrise_hour: 6,
        sunset_hour: 18,
        sunrise_azimuth: -90,
        sunset_azimuth: 90,
    });

    config.hour = 6;
    const sunrise = evaluateCloudFieldSkyTime(config, 45, 10);
    config.hour = 12;
    const apex = evaluateCloudFieldSkyTime(config, 45, 10);
    config.hour = 18;
    const sunset = evaluateCloudFieldSkyTime(config, 45, 10);
    config.hour = 0;
    const midnight = evaluateCloudFieldSkyTime(config, 45, 10);

    assert.ok(Math.abs(sunrise.sun_elevation) < 1e-7);
    assert.ok(Math.abs(sunrise.sun_azimuth + 90) < 1e-7);
    assert.ok(Math.abs(apex.sun_elevation - 45) < 1e-7);
    assert.ok(Math.abs(apex.sun_azimuth - 10) < 1e-7);
    assert.ok(Math.abs(sunset.sun_elevation) < 1e-7);
    assert.ok(Math.abs(sunset.sun_azimuth - 90) < 1e-7);
    assert.ok(midnight.sun_elevation < 0);
});
