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
    createLauncherGlobalConfig,
    mergeLauncherGlobalConfig,
} = require("../LauncherRuntimeConfig.ts");

test("launcher config не переносит project-only presetTransition", () => {
    const config = createLauncherGlobalConfig({
        loader: {
            profile: "development",
            presetTransition: { enabled: true },
        },
    });

    assert.equal(config.loader.profile, "development");
    assert.equal("presetTransition" in config.loader, false);
});

test("launcher config нормализует стоимость snapshot и minimum cover", () => {
    const config = createLauncherGlobalConfig({
        sceneTransition: {
            enabled: true,
            outboundMs: -20,
            minimumCoverMs: -20,
            inboundMs: 50000,
            handoffFadeMs: -20,
            snapshotScale: 4,
            maxDpr: 20,
        },
    });

    assert.equal(config.sceneTransition.outboundMs, 16);
    assert.equal(config.sceneTransition.minimumCoverMs, 0);
    assert.equal(config.sceneTransition.inboundMs, 30000);
    assert.equal(config.sceneTransition.handoffFadeMs, 0);
    assert.equal(config.sceneTransition.snapshotScale, 1);
    assert.equal(config.sceneTransition.maxDpr, 3);
});

test("launcher config хранит отдельные timing двух фаз и live handoff", () => {
    const config = createLauncherGlobalConfig();

    assert.equal(config.sceneTransition.outboundMs, 1400);
    assert.equal(config.sceneTransition.minimumCoverMs, 140);
    assert.equal(config.sceneTransition.inboundMs, 1400);
    assert.equal(config.sceneTransition.handoffFadeMs, 420);
});

test("legacy wind lifetime и loader fade мигрируют в новые scene timing", () => {
    const config = createLauncherGlobalConfig({
        loader: {
            transition: {
                fadeDurationMs: 730,
                windDissolve: {
                    lifetimeMs: 2600,
                },
            },
        },
    });

    assert.equal(config.sceneTransition.outboundMs, 2600);
    assert.equal(config.sceneTransition.inboundMs, 2600);
    assert.equal(config.sceneTransition.handoffFadeMs, 730);
});

test("legacy loader fade 0 сохраняет мгновенный handoff", () => {
    const config = createLauncherGlobalConfig({
        loader: {
            transition: { fadeDurationMs: 0 },
        },
    });

    assert.equal(config.sceneTransition.handoffFadeMs, 0);
});

test("явные scene timing имеют приоритет над legacy loader timing", () => {
    const config = createLauncherGlobalConfig({
        loader: {
            transition: {
                fadeDurationMs: 730,
                windDissolve: {
                    lifetimeMs: 2600,
                },
            },
        },
        sceneTransition: {
            outboundMs: 800,
            inboundMs: 900,
            handoffFadeMs: 210,
        },
    });

    assert.equal(config.sceneTransition.outboundMs, 800);
    assert.equal(config.sceneTransition.inboundMs, 900);
    assert.equal(config.sceneTransition.handoffFadeMs, 210);
});

test("partial update сохраняет соседние loader transition поля", () => {
    const initial = createLauncherGlobalConfig();
    const updated = mergeLauncherGlobalConfig(initial, {
        loader: {
            transition: {
                fadeDurationMs: 880,
                windDissolve: { speed: 2.5 },
            },
        },
    });

    assert.equal(updated.loader.transition.fadeDurationMs, 880);
    assert.equal(updated.loader.transition.windDissolve.speed, 2.5);
    assert.equal(
        updated.loader.transition.windDissolve.color,
        initial.loader.transition.windDissolve.color,
    );
    assert.notEqual(updated, initial);
});
