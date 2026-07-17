const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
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

const listeners = new Map();
global.document = {
    addEventListener(type, listener) {
        listeners.set(type, listener);
    },
    removeEventListener(type) {
        listeners.delete(type);
    },
};
global.window = {};
global.HTMLElement = class HTMLElement {};
global.HTMLTextAreaElement = class HTMLTextAreaElement extends global.HTMLElement {};
global.HTMLSelectElement = class HTMLSelectElement extends global.HTMLElement {};
global.HTMLInputElement = class HTMLInputElement extends global.HTMLElement {};

const originalLoad = Module._load;
Module._load = function loadKeyboardDependency(request, parent, isMain) {
    if (parent?.filename?.endsWith("/src/base/Keyboard.ts") && request === "./ControlCamera") {
        return { ControlCamera: class ControlCamera {} };
    }
    if (parent?.filename?.endsWith("/src/base/Keyboard.ts") && request === "./BaseOptions") {
        return { __esModule: true, default: {} };
    }
    return originalLoad.call(this, request, parent, isMain);
};
const { Keyboard } = require("../../Keyboard.ts");
Module._load = originalLoad;

function keyEvent(code) {
    return {
        code,
        target: null,
        repeat: false,
        cancelable: true,
        shiftKey: false,
        ctrlKey: false,
        defaultPrevented: false,
        preventDefault() {
            this.defaultPrevented = true;
        },
    };
}

test("framework Keyboard preserves an early Space edge when camera ownership changes", () => {
    const keyboard = new Keyboard({}, { clearCache: () => false, hasDebug: false });
    let downCount = 0;
    let upCount = 0;
    const release = keyboard.subscribeInput({
        onKeyDown: () => { downCount += 1; },
        onKeyUp: () => { upCount += 1; },
    });
    const down = keyEvent("Space");

    keyboard.onKeyDown(down);
    const pressed = keyboard.getKeySnapshot("Space");
    assert.equal(down.defaultPrevented, true);
    assert.equal(pressed.held, true);
    assert.equal(pressed.pressId, 1);
    assert.equal(downCount, 1);

    keyboard.controlEnabled = false;
    assert.equal(keyboard.getKeySnapshot("Space").held, true);

    keyboard.onKeyUp(keyEvent("Space"));
    const released = keyboard.getKeySnapshot("Space");
    assert.equal(released.held, false);
    assert.equal(released.pressId, 1);
    assert.equal(upCount, 1);

    release();
    keyboard.dispose();
});
