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

class FakeClassList {
    constructor() { this.values = new Set(); }
    add(...values) { values.forEach((value) => this.values.add(value)); }
    remove(...values) { values.forEach((value) => this.values.delete(value)); }
    contains(value) { return this.values.has(value); }
}

class FakeElement {
    constructor(tagName) {
        this.tagName = tagName.toUpperCase();
        this.children = [];
        this.parentElement = null;
        this.classList = new FakeClassList();
        this.dataset = {};
        this.attributes = new Map();
        this.listeners = new Map();
        this.style = {
            values: new Map(),
            setProperty: (key, value) => this.style.values.set(key, value),
            removeProperty: (key) => this.style.values.delete(key),
        };
        this.id = "";
        this.textContent = "";
        this.title = "";
    }

    set className(value) {
        this.classList = new FakeClassList();
        String(value).split(/\s+/).filter(Boolean).forEach((item) => this.classList.add(item));
    }

    appendChild(child) {
        child.remove();
        child.parentElement = this;
        this.children.push(child);
        return child;
    }

    remove() {
        if (!this.parentElement) return;
        const index = this.parentElement.children.indexOf(this);
        if (index >= 0) this.parentElement.children.splice(index, 1);
        this.parentElement = null;
    }

    addEventListener(name, listener) { this.listeners.set(name, listener); }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    removeAttribute(name) { this.attributes.delete(name); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    getBoundingClientRect() { return { width: this.children.length * 18 }; }
}

function installDom() {
    const previousDocument = globalThis.document;
    const previousHTMLElement = globalThis.HTMLElement;
    const elementsById = new Map();
    const head = new FakeElement("head");
    const originalAppend = head.appendChild.bind(head);
    head.appendChild = (child) => {
        const result = originalAppend(child);
        if (child.id) elementsById.set(child.id, child);
        return result;
    };
    globalThis.HTMLElement = FakeElement;
    globalThis.document = {
        head,
        createElement: (tagName) => new FakeElement(tagName),
        getElementById: (id) => elementsById.get(id) ?? null,
    };
    return () => {
        globalThis.document = previousDocument;
        globalThis.HTMLElement = previousHTMLElement;
    };
}

test("header action показывает local marker независимо от active", () => {
    const restore = installDom();
    try {
        const { addTweakpanePaneHeaderAction } = require("../TweakpanePaneHeaderActions.ts");
        let active = false;
        let local = false;
        const pane = { element: new FakeElement("div") };
        const handle = addTweakpanePaneHeaderAction({
            pane,
            id: "project-save:02",
            label: "02",
            tooltip: () => local ? "Локальная рабочая копия" : "Штатный Project Save",
            pressed: () => active,
            marker: () => local ? "local" : "none",
            onClick: () => {},
        });

        assert.ok(handle);
        assert.equal(handle.element.dataset.marker, "none");
        assert.equal(handle.element.getAttribute("aria-pressed"), "false");

        local = true;
        handle.refresh();
        assert.equal(handle.element.dataset.marker, "local");
        assert.equal(handle.element.getAttribute("aria-pressed"), "false");
        assert.match(handle.element.title, /Локальная рабочая копия/);

        active = true;
        handle.refresh();
        assert.equal(handle.element.dataset.marker, "local");
        assert.equal(handle.element.getAttribute("aria-pressed"), "true");
    } finally {
        restore();
    }
});
