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
            minimumCoverMs: -20,
            snapshotScale: 4,
            maxDpr: 20,
        },
    });

    assert.equal(config.sceneTransition.minimumCoverMs, 0);
    assert.equal(config.sceneTransition.snapshotScale, 1);
    assert.equal(config.sceneTransition.maxDpr, 3);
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
