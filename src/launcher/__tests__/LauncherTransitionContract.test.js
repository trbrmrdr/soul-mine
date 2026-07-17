const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "../../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("cold start использует тёмный видимый loader и project accent", () => {
    const html = read("public/index.html");
    const manifest = JSON.parse(read("project-manifest.json"));

    assert.match(html, /id="loader"[^>]*class="full_back show"/);
    assert.match(html, /data-initial="true"[^>]*style="display: flex;"/);
    assert.match(html, /html, body \{ background: #02070f; \}/);
    assert.ok(manifest.length >= 2);
    manifest.forEach((entry) => {
        assert.match(entry.loaderAccent, /^#[0-9a-f]{6}$/i);
        assert.match(entry.loaderAccentEnd, /^#[0-9a-f]{6}$/i);
    });
});

test("infinity progress — один растущий сегмент без независимого runner", () => {
    const loaderStyle = read("styles/loader.scss");
    const launcher = read("src/index.ts");

    assert.doesNotMatch(loaderStyle, /loader-progress-travel/);
    assert.match(loaderStyle, /stroke-dasharray 300ms/);
    assert.match(loaderStyle, /stroke-dashoffset 300ms/);
    assert.match(launcher, /strokeDasharray = `\$\{percent\}/);
    assert.match(launcher, /strokeDashoffset = progress >= 0\.999/);
});

test("snapshot callback выполняется после полного project draw", () => {
    const baseApp = read("src/base/BaseApp.ts");
    const draw = baseApp.indexOf("this.draw(hasAnimationElapsed");
    const flush = baseApp.indexOf("this.flushAfterRenderFrameRequests();", draw);

    assert.ok(draw >= 0);
    assert.ok(flush > draw);
    assert.match(baseApp, /captureNextRenderFrameAndPause<T>/);
    assert.match(baseApp, /acquireRenderPause\(reason/);
});
