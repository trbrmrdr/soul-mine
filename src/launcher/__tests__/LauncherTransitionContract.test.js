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

test("real switch стартует outbound до загрузки bundle B", () => {
    const launcher = read("src/index.ts");
    const runtime = read("src/launcher/LauncherRuntimeController.ts");
    const beginSwitch = launcher.indexOf("await launcherRuntime.beginProjectSwitch(this.name)");
    const loadProject = launcher.indexOf("await loadProjectApp(this.name", beginSwitch);
    const beginContract = runtime.indexOf("async beginProjectSwitch(");
    const startOutbound = runtime.indexOf("this._transition.startOutbound(capture.snapshot)", beginContract);
    const completeContract = runtime.indexOf("async completeProjectSwitch(", beginContract);

    assert.ok(beginSwitch >= 0);
    assert.ok(loadProject > beginSwitch);
    assert.ok(startOutbound > beginContract);
    assert.ok(startOutbound < completeContract);
});

test("minimum cover начинается после outbound и не суммируется с slow load", () => {
    const runtime = read("src/launcher/LauncherRuntimeController.ts");
    const coverStart = runtime.indexOf("const coverReady = outbound.finished.then");
    const minimumWait = runtime.indexOf("this._config.sceneTransition.minimumCoverMs", coverStart);
    const completeContract = runtime.indexOf("async completeProjectSwitch(", coverStart);
    const awaitExistingCover = runtime.indexOf("session.coverReady", completeContract);

    assert.ok(coverStart >= 0);
    assert.ok(minimumWait > coverStart);
    assert.ok(awaitExistingCover > completeContract);
});

test("Preview использует общий timeline, запускает simulated load параллельно и возвращает A как B", () => {
    const runtime = read("src/launcher/LauncherRuntimeController.ts");
    const oneFrameTarget = runtime.indexOf("const previewTarget = target ?? source");
    const timeline = runtime.indexOf("runLauncherTransitionTimeline({", oneFrameTarget);
    const outbound = runtime.indexOf("startOutbound:", timeline);
    const simulatedLoad = runtime.indexOf("waitForTarget:", timeline);
    const simulatedDuration = runtime.indexOf("this._snapshot.preview.settings.simulatedLoadMs", simulatedLoad);
    const cover = runtime.indexOf("waitForMinimumCover:", timeline);
    const minimumCover = runtime.indexOf("this._config.sceneTransition.minimumCoverMs", cover);
    const inbound = runtime.indexOf("finishInbound:", timeline);

    assert.ok(oneFrameTarget >= 0);
    assert.ok(timeline > oneFrameTarget);
    assert.ok(outbound > timeline);
    assert.ok(simulatedLoad > outbound);
    assert.ok(simulatedDuration > simulatedLoad);
    assert.ok(simulatedDuration < cover);
    assert.ok(cover > simulatedLoad);
    assert.ok(minimumCover > cover);
    assert.ok(minimumCover < inbound);
    assert.ok(inbound > cover);
});

test("B pause release, live frame и overlay handoff идут до release A", () => {
    const runtime = read("src/launcher/LauncherRuntimeController.ts");
    const completeContract = runtime.indexOf("async completeProjectSwitch(");
    const registerLiveFrame = runtime.indexOf("const liveFrame = active.waitForNextRenderFrame()", completeContract);
    const releaseTarget = runtime.indexOf("releaseTarget();", registerLiveFrame);
    const confirmLiveFrame = runtime.indexOf("await liveFrame;", releaseTarget);
    const handoff = runtime.indexOf("this._transition.handoffToLive", confirmLiveFrame);
    const releaseSource = runtime.indexOf("session.release();", handoff);

    assert.ok(registerLiveFrame > completeContract);
    assert.ok(releaseTarget > registerLiveFrame);
    assert.ok(confirmLiveFrame > releaseTarget);
    assert.ok(handoff > confirmLiveFrame);
    assert.ok(releaseSource > handoff);
});
