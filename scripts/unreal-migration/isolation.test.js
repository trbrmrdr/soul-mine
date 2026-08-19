const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "../..");
const read = (filePath) => fs.readFileSync(path.join(root, filePath), "utf8");

test("обычный SunFly runtime не подключает experimental native sync", () => {
    const baseApp = read("src/base/BaseApp.ts");
    const baseOptions = read("src/base/BaseOptions.ts");
    const sunFlyOptions = read("src/projects/sun_fly/options.ts");
    const devTargets = JSON.parse(read("dev-targets.json"));
    const packageJson = JSON.parse(read("package.json"));

    assert.doesNotMatch(baseApp, /ProjectRuntimeBridge|runtime-sync/);
    assert.doesNotMatch(baseOptions, /runtimeProjectId|runtimeSyncNamespace/);
    assert.match(sunFlyOptions, /static mainKey = ["']Sun-Flay["']/);
    assert.doesNotMatch(sunFlyOptions, /runtimeProjectId|runtimeSyncNamespace/);
    assert.equal(packageJson.scripts["dev:target"], undefined);

    const sunFly = devTargets.find((target) => target.id === "sun-fly");
    assert.ok(sunFly, "sun-fly target должен существовать");
    // Приложение открывается в корне: отдельного пути у единственного проекта нет.
    assert.deepEqual(sunFly.openUrls, ["http://127.0.0.1:3379/"]);
    assert.equal(devTargets.some((target) => target.id === "sun-fly-native"), false);
});

test("обычные Dev Control и webpack не публикуют native runtime state", () => {
    // Dev Control переведён на контракт v1: супервизор и его страница живут в
    // scripts/dev-control, панель больше не отдельный набор файлов в public.
    const server = read("scripts/dev-control/server.cjs");
    const reloadGate = read("webpack/dev-reload-gate.js");

    assert.doesNotMatch(server, /RuntimeBridge|SOULMINE_RUNTIME_BRIDGE/);
    assert.doesNotMatch(reloadGate, /SOULMINE_RUNTIME_BRIDGE|SOULMINE_RUNTIME_TICKET/);
    assert.doesNotMatch(server, /soulmine\.project-config|renderRuntime|runtimeProfiles/);
});
