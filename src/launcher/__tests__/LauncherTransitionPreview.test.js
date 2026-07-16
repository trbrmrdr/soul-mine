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

test("timeline явно разделяет загрузку, paint и fade", () => {
    const settings = normalizeLauncherPreviewSettings({ loadPreset: "normal" });
    assert.equal(formatLauncherPreviewTimeline(settings, 1400, 420), "load 3.0 s → paint 1.4 s → fade 0.4 s");
});
