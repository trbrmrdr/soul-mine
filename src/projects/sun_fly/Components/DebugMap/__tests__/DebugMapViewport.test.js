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
    advanceDebugMapCenter,
    clampDebugMapZoom,
    debugMapSliderToZoom,
    debugMapScreenDeltaToField,
    debugMapZoomToSlider,
    isDebugMapViewportInsideCache,
    resolveDebugMapViewportCrop,
    resolveDebugMapWorldSize,
} = require("../DebugMapViewport.ts");
const { DEBUG_MAP_DEFINITIONS } = require("../DebugMapCatalog.ts");

test("catalog хранит один screen-preview и общую world-xz систему для остальных карт", () => {
    assert.equal(
        new Set(DEBUG_MAP_DEFINITIONS.map((definition) => definition.id)).size,
        DEBUG_MAP_DEFINITIONS.length,
    );
    assert.equal(
        new Set(DEBUG_MAP_DEFINITIONS.map((definition) => definition.settingsTarget)).size,
        DEBUG_MAP_DEFINITIONS.length,
    );
    const screenPreviews = DEBUG_MAP_DEFINITIONS.filter((definition) => definition.coordinateSpace === "screen-preview");
    assert.deepEqual(screenPreviews.map((definition) => definition.id), ["camera"]);
    assert.equal(
        DEBUG_MAP_DEFINITIONS.filter((definition) => definition.coordinateSpace === "world-xz").length,
        DEBUG_MAP_DEFINITIONS.length - 1,
    );
});

test("zoom ограничен и меняет единый world span", () => {
    assert.equal(clampDebugMapZoom(0), 0.25);
    assert.equal(clampDebugMapZoom(80), 64);
    assert.equal(clampDebugMapZoom(Number.NaN), 1);
    assert.equal(resolveDebugMapWorldSize(100, 2, 5), 50);
    assert.equal(resolveDebugMapWorldSize(100, 0.5, 5), 200);
    assert.equal(resolveDebugMapWorldSize(100, 64, 5, 0.4), 1.5625);
    assert.equal(resolveDebugMapWorldSize(10, 64, 5, 0.4), 0.4);
});

test("zoom slider распределяет весь диапазон пропорционально", () => {
    assert.equal(debugMapZoomToSlider(0.25), 0);
    assert.equal(debugMapZoomToSlider(64), 1);
    assert.ok(Math.abs(debugMapZoomToSlider(4) - 0.5) < 1e-12);
    assert.ok(Math.abs(debugMapSliderToZoom(0.5) - 4) < 1e-12);
    assert.equal(debugMapSliderToZoom(-1), 0.25);
    assert.equal(debugMapSliderToZoom(2), 64);
});

test("screen drag переводится в XZ мира с инверсией экранной Y", () => {
    assert.deepEqual(debugMapScreenDeltaToField(25, -10, 100, 20), {
        x: 5,
        z: 2,
    });
    assert.deepEqual(debugMapScreenDeltaToField(-25, 10, 100, 20), {
        x: -5,
        z: -2,
    });
});

test("центр сразу инициализируется на target, затем сохраняется внутри dead zone", () => {
    const initial = advanceDebugMapCenter({
        current: { x: 0, z: 0 },
        target: { x: 12, z: -7 },
        worldSize: 100,
        delta: 1 / 60,
        initialized: false,
    });
    assert.deepEqual(initial, { x: 12, z: -7 });

    const held = advanceDebugMapCenter({
        current: initial,
        target: { x: 16, z: -7 },
        worldSize: 100,
        delta: 1 / 60,
        initialized: true,
    });
    assert.deepEqual(held, initial);
});

test("центр плавно догоняет цель за dead zone без телепорта", () => {
    const next = advanceDebugMapCenter({
        current: { x: 0, z: 0 },
        target: { x: 30, z: 0 },
        worldSize: 100,
        delta: 1 / 60,
        initialized: true,
    });
    assert.ok(next.x > 0);
    assert.ok(next.x < 24);
    assert.equal(next.z, 0);
});

test("visible viewport вырезается из overscan cache в общей системе координат", () => {
    const cache = { centerFieldX: 0, centerFieldZ: 0, worldSize: 140 };
    const centered = resolveDebugMapViewportCrop(
        cache,
        { centerFieldX: 0, centerFieldZ: 0, worldSize: 100 },
        280,
    );
    assert.deepEqual(centered, { sx: 40, sy: 40, sourceSize: 200 });

    const shifted = resolveDebugMapViewportCrop(
        cache,
        { centerFieldX: 14, centerFieldZ: -14, worldSize: 100 },
        280,
    );
    assert.deepEqual(shifted, { sx: 68, sy: 68, sourceSize: 200 });
    assert.equal(isDebugMapViewportInsideCache(cache, {
        centerFieldX: 14,
        centerFieldZ: -14,
        worldSize: 100,
    }), true);
    assert.equal(isDebugMapViewportInsideCache(cache, {
        centerFieldX: 30,
        centerFieldZ: 0,
        worldSize: 100,
    }), false);
});
