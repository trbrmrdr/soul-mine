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

test("root D restores only the saved debug subset across a pane reload", () => {
    const toolsPath = require.resolve("../TweakpaneTools.ts");
    const headerPath = require.resolve("../TweakpanePaneHeaderActions.ts");
    const controllerPath = require.resolve("../TweakpaneDebugMaster.ts");
    const previousTools = require.cache[toolsPath];
    const previousHeader = require.cache[headerPath];
    const previousWindow = globalThis.window;
    const entries = [
        { id: "debug-a", enabled: true },
        { id: "debug-b", enabled: false },
        { id: "debug-c", enabled: true },
    ];
    const storage = new Map();
    let debugListener = null;
    let actionOptions = null;

    const installModule = (filename, exports) => {
        require.cache[filename] = {
            children: [],
            exports,
            filename,
            id: filename,
            loaded: true,
            paths: [],
        };
    };

    installModule(toolsPath, {
        applyConfigDebugMasterEntries: (_pane, enabledIds) => {
            entries.forEach((entry) => {
                entry.enabled = enabledIds?.has(entry.id) === true;
            });
            debugListener?.("change");
        },
        getConfigDebugMasterEntries: () => entries.map((entry) => ({ ...entry })),
        subscribeConfigDebugToggles: (listener) => {
            debugListener = listener;
            return () => {
                if (debugListener === listener) debugListener = null;
            };
        },
    });
    installModule(headerPath, {
        addTweakpanePaneHeaderAction: (options) => {
            actionOptions = options;
            const handle = {
                dispose: () => undefined,
                element: { style: { display: "" } },
                refresh: () => undefined,
            };
            return handle;
        },
    });
    globalThis.window = {
        sessionStorage: {
            getItem: (key) => storage.get(key) ?? null,
            removeItem: (key) => storage.delete(key),
            setItem: (key, value) => storage.set(key, String(value)),
        },
    };

    try {
        delete require.cache[controllerPath];
        const TweakpaneDebugMaster = require(controllerPath).default;
        const first = new TweakpaneDebugMaster({}, "sun-fly");
        assert.equal(actionOptions.pressed(), true);

        actionOptions.onClick();
        assert.deepEqual(entries.map((entry) => entry.enabled), [false, false, false]);
        assert.equal(storage.size, 1);
        first.dispose();

        const reloaded = new TweakpaneDebugMaster({}, "sun-fly");
        assert.equal(actionOptions.pressed(), false);
        actionOptions.onClick();
        assert.deepEqual(entries.map((entry) => entry.enabled), [true, false, true]);
        assert.equal(storage.size, 0);

        actionOptions.onClick();
        assert.deepEqual(entries.map((entry) => entry.enabled), [false, false, false]);
        entries[1].enabled = true;
        debugListener("change");
        assert.equal(storage.size, 0);

        actionOptions.onClick();
        assert.deepEqual(entries.map((entry) => entry.enabled), [false, false, false]);
        actionOptions.onClick();
        assert.deepEqual(entries.map((entry) => entry.enabled), [false, true, false]);
        reloaded.dispose();
    } finally {
        delete require.cache[controllerPath];
        if (previousTools) require.cache[toolsPath] = previousTools;
        else delete require.cache[toolsPath];
        if (previousHeader) require.cache[headerPath] = previousHeader;
        else delete require.cache[headerPath];
        globalThis.window = previousWindow;
    }
});
