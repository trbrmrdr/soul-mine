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

test("stable profile восстанавливает baseline altitude/height/haze", () => {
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

test("experimental profile применяет собственную геометрию и side gate", () => {
    const source = createCloudFieldConfig();
    source.volume_appearance.experimental_enabled = true;
    source.volume_appearance.profile = "below";
    Object.assign(source.volume_appearance.profiles.below, {
        altitude: 7,
        height: 11,
        haze: 0.31,
    });

    const normalized = normalizeCloudFieldConfig(source);

    assert.equal(normalized.altitude, 7);
    assert.equal(normalized.height, 11);
    assert.equal(normalized.screen_fog, 0.31);
    assert.equal(normalized.volume_appearance.render_sides, "below");
    assert.equal(normalized.island_clouds.mode, "upper_only");
});

test("Island profile хранит surface-relative gap/depth и включает safety gate", () => {
    const source = createCloudFieldConfig();
    source.volume_appearance.experimental_enabled = true;
    source.volume_appearance.profile = "island";
    Object.assign(source.volume_appearance.profiles.island, {
        altitude: 0.45,
        height: 9.5,
        haze: 0.17,
    });

    const normalized = normalizeCloudFieldConfig(source);

    assert.equal(normalized.altitude, 0.45);
    assert.equal(normalized.height, 9.5);
    assert.equal(normalized.screen_fog, 0.17);
    assert.equal(normalized.island_clouds.experimental_enabled, true);
    assert.equal(normalized.island_clouds.mode, "island_only");
});

test("legacy colors мигрируют в единую appearance palette", () => {
    const source = createCloudFieldConfig();
    delete source.appearance;
    source.color_low = "#112233";
    source.color_mid = "#445566";
    source.color_high = "#778899";
    delete source.volume_appearance.day;
    delete source.volume_appearance.night;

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
