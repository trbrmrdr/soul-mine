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
require.extensions[".scss"] = (module) => {
    module.exports = {};
};

const elements = [];

class FakeClassList {
    constructor(owner) {
        this.owner = owner;
    }

    toggle() {
        this.owner.writes += 1;
    }
}

class FakeElement {
    constructor() {
        this.writes = 0;
        this.children = [];
        this.parentElement = null;
        this.className = "";
        this.innerHTML = "";
        this.classList = new FakeClassList(this);
        this.style = {
            setProperty: () => {
                this.writes += 1;
            },
        };
        this._hidden = false;
        this._title = "";
        this._textContent = "";
        this._queries = new Map();
        elements.push(this);
    }

    set hidden(value) {
        this._hidden = value;
        this.writes += 1;
    }

    get hidden() {
        return this._hidden;
    }

    set title(value) {
        this._title = value;
        this.writes += 1;
    }

    get title() {
        return this._title;
    }

    set textContent(value) {
        this._textContent = value;
        this.writes += 1;
    }

    get textContent() {
        return this._textContent;
    }

    setAttribute() {}

    appendChild(child) {
        child.parentElement = this;
        this.children.push(child);
        return child;
    }

    querySelector(selector) {
        let child = this._queries.get(selector);
        if (!child) {
            child = new FakeElement();
            this._queries.set(selector, child);
        }
        return child;
    }

    remove() {
        if (!this.parentElement) return;
        const index = this.parentElement.children.indexOf(this);
        if (index >= 0) this.parentElement.children.splice(index, 1);
        this.parentElement = null;
    }
}

const originalDocument = global.document;
global.document = {
    createElement: () => new FakeElement(),
};

const { ColorEnergyHud } = require("../ColorEnergyHud.ts");

const countWrites = () => elements.reduce((total, element) => total + element.writes, 0);

test("HUD skips DOM writes for an unchanged quantized snapshot", () => {
    let root = null;
    const hudRoot = {
        mount(role, child) {
            assert.equal(role, "energy-status");
            root = child;
            return () => undefined;
        },
        trackTouchObstacle() {
            return () => undefined;
        },
    };
    const hud = new ColorEnergyHud(hudRoot);
    const snapshot = {
        state: "running",
        energy: 31.2,
        capacity: 100,
        chargeK: 0.312,
        colorR: 0.2,
        colorG: 0.8,
        colorB: 0.4,
        boostGateEnabled: false,
        boostReady: true,
    };

    hud.update(snapshot, true);
    const firstWrites = countWrites();
    assert.ok(firstWrites > 0);
    assert.equal(root.hidden, false);

    hud.update(snapshot, true);
    assert.equal(countWrites(), firstWrites);

    snapshot.energy = 31.21;
    snapshot.chargeK = 0.3124;
    hud.update(snapshot, true);
    assert.equal(countWrites(), firstWrites, "изменения внутри тех же квантов не трогают DOM");

    snapshot.boostGateEnabled = true;
    hud.update(snapshot, true);
    assert.ok(countWrites() > firstWrites, "смена boost gate обновляет state и title");

    hud.update(snapshot, false);
    const hiddenWrites = countWrites();
    hud.update(snapshot, false);
    assert.equal(countWrites(), hiddenWrites, "повторное hidden-состояние не записывается");
    hud.dispose();
});

test.after(() => {
    global.document = originalDocument;
});
