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
    computeProjectedSampleErrorPx,
    computeSurfaceRepresentationWeight,
    resolveSurfaceVerticalLod,
} = require("../WorldTransitionMath.ts");
const {
    createWorldTransitionConfig,
    normalizeWorldTransitionConfigInPlace,
} = require("../WorldTransitionConfig.ts");

test("default transition proof is opt-in", () => {
    const config = createWorldTransitionConfig();
    assert.equal(config.enabled, false);
    assert.equal(config.automatic_mode_enabled, false);
    assert.equal(config.debug.enabled, false);
});

test("normalization preserves nested objects bound by Tweakpane", () => {
    const config = createWorldTransitionConfig();
    const transition = config.transition;
    const surfaceLod = config.surface_lod;
    const upperPreview = config.upper_preview;
    const debug = config.debug;
    config.surface_lod.near_end_cells = 20;
    config.surface_lod.fit_end_cells = 2;
    config.surface_lod.far_end_cells = 1;
    config.surface_lod.hysteresis_cells = 999;
    config.transition.return_surface_cells = 200;

    normalizeWorldTransitionConfigInPlace(config);
    assert.strictEqual(config.transition, transition);
    assert.strictEqual(config.surface_lod, surfaceLod);
    assert.strictEqual(config.upper_preview, upperPreview);
    assert.strictEqual(config.debug, debug);
    assert.ok(config.surface_lod.near_end_cells < config.surface_lod.fit_end_cells);
    assert.ok(config.surface_lod.fit_end_cells < config.surface_lod.far_end_cells);
    assert.ok(config.transition.return_surface_cells < config.transition.enter_upper_cells);
});

test("vertical LOD hysteresis rejects threshold chatter and supports large jumps", () => {
    const lod = createWorldTransitionConfig().surface_lod;
    let tier = resolveSurfaceVerticalLod(lod.near_end_cells + 0.1, "near", lod);
    assert.equal(tier, "near");
    tier = resolveSurfaceVerticalLod(lod.near_end_cells + lod.hysteresis_cells + 0.01, tier, lod);
    assert.equal(tier, "fit");
    tier = resolveSurfaceVerticalLod(lod.near_end_cells - 0.1, tier, lod);
    assert.equal(tier, "fit");
    tier = resolveSurfaceVerticalLod(1000, tier, lod);
    assert.equal(tier, "off");
    tier = resolveSurfaceVerticalLod(0, tier, lod);
    assert.equal(tier, "near");
});

test("every previous LOD tier resolves a large jump in one update", () => {
    const lod = createWorldTransitionConfig().surface_lod;
    for (const previous of ["near", "fit", "far", "off"]) {
        assert.equal(resolveSurfaceVerticalLod(1000, previous, lod), "off");
        assert.equal(resolveSurfaceVerticalLod(0, previous, lod), "near");
    }
});

test("hysteresis is symmetric at every LOD boundary", () => {
    const lod = createWorldTransitionConfig().surface_lod;
    const boundaries = [
        [lod.near_end_cells, "near", "fit"],
        [lod.fit_end_cells, "fit", "far"],
        [lod.far_end_cells, "far", "off"],
    ];
    for (const [boundary, lower, upper] of boundaries) {
        assert.equal(
            resolveSurfaceVerticalLod(boundary + lod.hysteresis_cells, lower, lod),
            lower,
        );
        assert.equal(
            resolveSurfaceVerticalLod(boundary + lod.hysteresis_cells + 0.001, lower, lod),
            upper,
        );
        assert.equal(
            resolveSurfaceVerticalLod(boundary - lod.hysteresis_cells, upper, lod),
            upper,
        );
        assert.equal(
            resolveSurfaceVerticalLod(boundary - lod.hysteresis_cells - 0.001, upper, lod),
            lower,
        );
    }
});

test("surface representation weight stays continuous from fit to far", () => {
    const lod = createWorldTransitionConfig().surface_lod;
    assert.equal(computeSurfaceRepresentationWeight(0, lod), 1);
    assert.equal(computeSurfaceRepresentationWeight(lod.fit_end_cells, lod), 1);
    assert.equal(computeSurfaceRepresentationWeight(lod.far_end_cells, lod), 0);
    const middle = computeSurfaceRepresentationWeight(
        (lod.fit_end_cells + lod.far_end_cells) * 0.5,
        lod,
    );
    assert.ok(Math.abs(middle - 0.5) < 1e-9);
});

test("projected sample error follows distance, resolution, and viewport scale", () => {
    const base = {
        baseCellSize: 100,
        samplesPerCell: 100,
        distance: 10,
        viewportHeight: 1000,
        verticalFovRadians: Math.PI / 2,
    };
    const error = computeProjectedSampleErrorPx(base);
    assert.ok(Math.abs(error - 50) < 1e-9);
    assert.ok(Math.abs(computeProjectedSampleErrorPx({ ...base, distance: 20 }) - 25) < 1e-9);
    assert.ok(Math.abs(computeProjectedSampleErrorPx({ ...base, samplesPerCell: 200 }) - 25) < 1e-9);
    assert.ok(Math.abs(computeProjectedSampleErrorPx({ ...base, viewportHeight: 500 }) - 25) < 1e-9);
});
