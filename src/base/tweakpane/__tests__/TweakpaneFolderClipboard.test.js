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

class FakeElement {
    constructor() { this.isConnected = true; }
    querySelector() { return null; }
}

test("folder payload сохраняет technical keys и вложенную GUI-структуру", () => {
    const previousHTMLElement = globalThis.HTMLElement;
    globalThis.HTMLElement = FakeElement;
    try {
        const folderClipboardModule = require("../TweakpaneFolderClipboard.ts");
        const TweakpaneFolderClipboard = folderClipboardModule.default;
        const registry = new TweakpaneFolderClipboard("sun-fly");
        const root = { element: new FakeElement() };
        const visual = { element: new FakeElement(), title: "Visual World" };
        const grass = { element: new FakeElement(), title: "Grass" };
        const tabs = { element: new FakeElement() };
        const layoutPage = { element: new FakeElement(), title: "Layout" };
        const visualModel = { enabled: true, mode: "world" };
        const curveModel = { lift_curve: [0.2, 0, 0.8, 1] };
        const grassModel = { density: 0.65 };
        const pageModel = { near: 3, far: 9 };

        registry.registerRoot(root, "pane:sun-fly");
        registry.registerFolder(visual, "pane:sun-fly/folder:visual#0", "pane:sun-fly");
        registry.registerInput({}, visualModel, "enabled", "pane:sun-fly/folder:visual#0/input:enabled#0", "pane:sun-fly/folder:visual#0");
        registry.registerInput({}, visualModel, "mode", "pane:sun-fly/folder:visual#0/input:mode#0", "pane:sun-fly/folder:visual#0");
        folderClipboardModule.registerTweakpaneSerializableValue(visual, curveModel, "lift_curve");
        registry.registerFolder(grass, "pane:sun-fly/folder:visual#0/folder:grass#0", "pane:sun-fly/folder:visual#0");
        registry.registerInput({}, grassModel, "density", "pane:sun-fly/folder:visual#0/folder:grass#0/input:density#0", "pane:sun-fly/folder:visual#0/folder:grass#0");
        registry.registerTab(tabs, "pane:sun-fly/folder:visual#0/tab:layout#0", "pane:sun-fly/folder:visual#0");
        registry.registerPage(layoutPage, "pane:sun-fly/folder:visual#0/tab:layout#0/page:layout#0", "pane:sun-fly/folder:visual#0/tab:layout#0");
        registry.registerInput({}, pageModel, "near", "pane:sun-fly/folder:visual#0/tab:layout#0/page:layout#0/input:near#0", "pane:sun-fly/folder:visual#0/tab:layout#0/page:layout#0");
        registry.registerInput({}, pageModel, "far", "pane:sun-fly/folder:visual#0/tab:layout#0/page:layout#0/input:far#0", "pane:sun-fly/folder:visual#0/tab:layout#0/page:layout#0");

        assert.deepEqual(registry.buildPayload("pane:sun-fly/folder:visual#0"), {
            $schema: "soulmine.tweakpane-folder.v1",
            folder: "Visual World",
            project: "sun-fly",
            settings: {
                enabled: true,
                mode: "world",
                lift_curve: [0.2, 0, 0.8, 1],
                Grass: { density: 0.65 },
                Layout: { near: 3, far: 9 },
            },
        });
        registry.dispose();
    } finally {
        globalThis.HTMLElement = previousHTMLElement;
    }
});
