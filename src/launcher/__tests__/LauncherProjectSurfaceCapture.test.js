const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "../../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("SITE capture берёт project root и зарегистрированные body HUD, но не launcher UI", () => {
    const source = read("src/launcher/LauncherProjectSurfaceCapture.ts");

    assert.match(source, /#projects > \[data-name\]/);
    assert.match(source, /\[data-soulmine-transition-capture-root\]/);
    assert.match(source, /\[data-game-hud-root\]/);
    assert.match(source, /#loader/);
    assert.match(source, /\.buttons-proj/);
    assert.match(source, /\.tp-dfwv/);
    assert.match(source, /data-soulmine-transition-capture-exclude/);
    assert.match(source, /window\.getComputedStyle\(document\.body\)/);
});

test("WebGL и DOM raster фиксируются синхронно после draw и сохраняют alpha", () => {
    const source = read("src/launcher/LauncherProjectSurfaceCapture.ts");
    const prepare = source.indexOf("prepared = this._prepare(options)");
    const copyCanvas = source.indexOf("function copyCanvasSynchronously");
    const manualSurface = source.indexOf("function renderManualSurface", copyCanvas);
    const alphaContext = source.indexOf('getContext("2d", { alpha: true })', copyCanvas);
    const drawCanvas = source.indexOf("context.drawImage(source", alphaContext);

    assert.ok(prepare >= 0);
    assert.ok(copyCanvas >= 0);
    assert.ok(manualSurface > copyCanvas);
    assert.ok(alphaContext > copyCanvas);
    assert.ok(drawCanvas > alphaContext);
    assert.doesNotMatch(source, /<foreignObject|XMLSerializer|createObjectURL|toDataURL/);
});

test("Canvas2D snapshot остаётся origin-clean, а ошибка оставляет WebGL fallback", () => {
    const source = read("src/launcher/LauncherProjectSurfaceCapture.ts");

    assert.match(source, /origin-clean/);
    assert.match(source, /return \{ snapshot: fallbackSnapshot \}/);
    assert.match(source, /renderManualSurface/);
    assert.match(source, /paintElementTree/);
    assert.match(source, /paintTextNode/);
    assert.match(source, /paintBackground/);
    assert.match(source, /const output = document\.createElement\("canvas"\)/);
    assert.match(source, /context\.getImageData\(0, 0, 1, 1\)/);
});

test("выключенный SITE transition ждёт render без capture и pause", () => {
    const runtime = read("src/launcher/LauncherRuntimeController.ts");
    const begin = runtime.indexOf("async beginProjectSwitch(");
    const disabledGuard = runtime.indexOf("!this._config.sceneTransition.enabled", begin);
    const captureA = runtime.indexOf('this._captureProjectFrame(active, "launcher:project-switch-old")', begin);
    const stable = runtime.indexOf("async waitForActiveStableFrame()", captureA);
    const stableEnd = runtime.indexOf("abortProjectSwitch(", stable);
    const stableBody = runtime.slice(stable, stableEnd);

    assert.ok(disabledGuard > begin);
    assert.ok(captureA > disabledGuard);
    assert.match(stableBody, /active\.waitForNextRenderFrame\(\)/);
    assert.doesNotMatch(stableBody, /captureFrameAndPause|captureProjectFrame/);
});

test("async snapshot failure освобождает pause lease", () => {
    const runtime = read("src/launcher/LauncherRuntimeController.ts");
    const captureHelper = runtime.indexOf("private async _captureProjectFrame(");
    const helperEnd = runtime.indexOf("private async _playPreview(", captureHelper);
    const helper = runtime.slice(captureHelper, helperEnd);

    assert.match(helper, /const release = releaseOnce\(capture\.release\)/);
    assert.match(helper, /const snapshot = await Promise\.resolve\(capture\.snapshot\)/);
    assert.match(helper, /catch \(error\) \{\s*release\(\);\s*throw error;/s);
});

test("Preview показывает время capture и имеет явный Refresh B", () => {
    const gui = read("src/base/tweakpane/LauncherRuntimeGui.ts");

    assert.match(gui, /formatPreviewSlot/);
    assert.match(gui, /slot\.capturedAt/);
    assert.match(gui, /Refresh B and play A → B/);
    assert.match(gui, /formatPreviewSlot\(snapshot\.preview\.target\)/);
});
