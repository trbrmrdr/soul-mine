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
    formatLauncherPreviewTimeline,
    mergeLauncherPreviewSettings,
    normalizeLauncherPreviewSettings,
} = require("../LauncherTransitionPreview.ts");

test("preview presets задают 1/3/5 секунд", () => {
    assert.equal(normalizeLauncherPreviewSettings({ loadPreset: "fast" }).simulatedLoadMs, 1000);
    assert.equal(normalizeLauncherPreviewSettings({ loadPreset: "normal" }).simulatedLoadMs, 3000);
    assert.equal(normalizeLauncherPreviewSettings({ loadPreset: "slow" }).simulatedLoadMs, 5000);
});

test("custom preview timing ограничен безопасным диапазоном", () => {
    assert.equal(normalizeLauncherPreviewSettings({ loadPreset: "custom", simulatedLoadMs: -1 }).simulatedLoadMs, 0);
    assert.equal(normalizeLauncherPreviewSettings({ loadPreset: "custom", simulatedLoadMs: 50000 }).simulatedLoadMs, 15000);
});

test("смена preset не сохраняет старое custom-время", () => {
    const custom = normalizeLauncherPreviewSettings({ loadPreset: "custom", simulatedLoadMs: 7200 });
    const fast = mergeLauncherPreviewSettings(custom, { loadPreset: "fast" });
    assert.equal(fast.simulatedLoadMs, 1000);
});

test("timeline показывает parallel outbound/load, а не последовательную загрузку до эффекта", () => {
    const settings = normalizeLauncherPreviewSettings({ loadPreset: "normal" });
    const timeline = formatLauncherPreviewTimeline(settings, 1400, 140, 1400, 420);

    assert.match(
        timeline,
        /^out 1\.4 s (?:∥|parallel) load 3\.0 s → hold ≥0\.1 s → in 1\.4 s → (?:handoff|live fade) 0\.4 s$/i,
    );
});
