const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const {
    getProjectSaveShortcutLabel,
    normalizeProjectSaveSnapshot,
} = require("../src/settings/ProjectSaveCatalog.ts");
const {
    default: ProjectSettingsManager,
} = require("../src/settings/ProjectSettingsManager.ts");

const BASE_POLICY = {
    requiredKeys: [{ key: "base", valueType: "json-object" }],
};
const CONFIG_POLICY = {
    requiredKeys: [{ key: "config", valueType: "json-object" }],
};

class MemoryStorage {
    constructor(entries = {}) {
        this.values = new Map(Object.entries(entries));
    }

    get length() { return this.values.size; }
    key(index) { return [...this.values.keys()][index] ?? null; }
    getItem(key) { return this.values.get(key) ?? null; }
    setItem(key, value) { this.values.set(key, String(value)); }
    removeItem(key) { this.values.delete(key); }
}

function createHost(storage, validationPolicy = null) {
    const alerts = [];
    let reloads = 0;
    const host = {
        label: "Test",
        namespace: "map",
        knownNamespaces: ["map"],
        validationPolicy,
        getSaveCatalog: () => ({
            directoryPath: "test/saves",
            defaultId: "00-code-defaults",
            entries: [{
                id: "00-code-defaults",
                fileName: null,
                label: "Code defaults",
                isDefault: true,
                isVirtual: true,
                load: () => null,
            }],
        }),
        platform: {
            localStorage: storage,
            sessionStorage: new MemoryStorage(),
            projectSaveSelectionSessionPrefix: "test:",
            confirm: () => true,
            alert: (message) => alerts.push(message),
            reload: () => { reloads += 1; },
        },
    };
    return { alerts, host, getReloads: () => reloads };
}

test("generic Project Save accepts a host snapshot without base", () => {
    const snapshot = normalizeProjectSaveSnapshot({
        config: { layers: [] },
    });
    assert.equal(snapshot.config, '{"layers":[]}');
    assert.equal(Object.prototype.hasOwnProperty.call(snapshot, "base"), false);
});

test("physical Project Save shortcuts use zero-based two-digit order", () => {
    const entry = { id: "v01", fileName: "v01.json", isVirtual: false };
    assert.equal(getProjectSaveShortcutLabel(entry, 0), "00");
    assert.equal(getProjectSaveShortcutLabel(entry, 1), "01");
    assert.equal(getProjectSaveShortcutLabel(entry, 99), "99");
    assert.equal(getProjectSaveShortcutLabel({ ...entry, isVirtual: true }, 0), null);
});

test("host validation policy explicitly requires base as a JSON object", () => {
    assert.throws(
        () => normalizeProjectSaveSnapshot({ config: {} }, BASE_POLICY),
        /required base key/,
    );
    assert.throws(
        () => normalizeProjectSaveSnapshot({ base: [] }, BASE_POLICY),
        /plain JSON object/,
    );
    assert.equal(
        normalizeProjectSaveSnapshot({ base: { scaleResolution: 1 } }, BASE_POLICY).base,
        '{"scaleResolution":1}',
    );
});

test("invalid import is rejected before mutation", () => {
    const storage = new MemoryStorage({
        "map-config": '{"layers":["old"]}',
        "map-other": "keep",
    });
    const before = [...storage.values];
    const { alerts, getReloads, host } = createHost(storage, CONFIG_POLICY);
    assert.equal(ProjectSettingsManager.importProjectJson(host, { config: [] }), false);
    assert.deepEqual([...storage.values], before);
    assert.equal(getReloads(), 0);
    assert.equal(alerts.length, 1);
});

test("storage failure rolls a valid import back to the exact previous snapshot", () => {
    class FailOnceStorage extends MemoryStorage {
        constructor(entries) {
            super(entries);
            this.shouldFail = true;
        }

        setItem(key, value) {
            if (key === "map-config" && this.shouldFail) {
                this.shouldFail = false;
                throw new Error("synthetic write failure");
            }
            super.setItem(key, value);
        }
    }
    const storage = new FailOnceStorage({
        "map-config": '{"layers":["old"]}',
        "map-other": "keep",
    });
    const before = [...storage.values];
    const { alerts, getReloads, host } = createHost(storage, CONFIG_POLICY);
    assert.equal(ProjectSettingsManager.importProjectJson(host, {
        config: { layers: ["new"] },
    }), false);
    assert.deepEqual([...storage.values], before);
    assert.equal(getReloads(), 0);
    assert.match(alerts[0], /Предыдущие настройки восстановлены/);
});

class FakeClassList {
    constructor(owner) {
        this.owner = owner;
        this.values = new Set();
    }

    add(...values) { values.forEach((value) => this.values.add(value)); }
    remove(...values) { values.forEach((value) => this.values.delete(value)); }
    contains(value) { return this.values.has(value); }
    toggle(value, force) {
        const next = force === undefined ? !this.values.has(value) : force;
        if (next) this.values.add(value);
        else this.values.delete(value);
        return next;
    }
    toString() { return [...this.values].join(" "); }
}

class FakeElement {
    constructor(tagName, ownerDocument) {
        this.tagName = String(tagName).toUpperCase();
        this.ownerDocument = ownerDocument;
        this.parentElement = null;
        this.children = [];
        this.dataset = {};
        this.attributes = new Map();
        this.classList = new FakeClassList(this);
        this.listeners = new Map();
        this.style = {
            values: new Map(),
            setProperty: (key, value) => this.style.values.set(key, value),
            removeProperty: (key) => this.style.values.delete(key),
        };
        this.disabled = false;
        this.hidden = false;
        this.id = "";
        this.textContent = "";
        this.title = "";
        this.type = "";
    }

    set className(value) {
        this.classList.values = new Set(String(value).split(/\s+/).filter(Boolean));
    }
    get className() { return this.classList.toString(); }
    get childElementCount() { return this.children.length; }
    get isConnected() { return this === this.ownerDocument.body || this === this.ownerDocument.head || !!this.parentElement; }

    appendChild(child) {
        child.remove();
        child.parentElement = this;
        this.children.push(child);
        return child;
    }
    append(...children) { children.forEach((child) => this.appendChild(child)); }
    replaceChildren(...children) {
        this.children.forEach((child) => { child.parentElement = null; });
        this.children = [];
        this.append(...children);
    }
    remove() {
        if (!this.parentElement) return;
        this.parentElement.children = this.parentElement.children.filter((child) => child !== this);
        this.parentElement = null;
    }
    contains(target) {
        if (target === this) return true;
        return this.children.some((child) => child.contains(target));
    }
    setAttribute(key, value) {
        this.attributes.set(key, String(value));
        if (key === "id") this.id = String(value);
    }
    getAttribute(key) { return this.attributes.get(key) ?? null; }
    removeAttribute(key) { this.attributes.delete(key); }
    addEventListener(type, listener) {
        if (!this.listeners.has(type)) this.listeners.set(type, new Set());
        this.listeners.get(type).add(listener);
    }
    removeEventListener(type, listener) { this.listeners.get(type)?.delete(listener); }
    emit(type, extra = {}) {
        const event = {
            altKey: false,
            key: "",
            preventDefault() {},
            stopPropagation() {},
            target: this,
            ...extra,
        };
        [...(this.listeners.get(type) ?? [])].forEach((listener) => listener(event));
    }
    focus() { this.ownerDocument.activeElement = this; }
    getBoundingClientRect() { return { width: 240, height: 40 }; }

    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
    querySelectorAll(selector) {
        const descendants = [];
        const visit = (element) => {
            element.children.forEach((child) => {
                descendants.push(child);
                visit(child);
            });
        };
        visit(this);
        if (selector === ":scope > .tp-lblv_v") {
            return this.children.filter((child) => child.classList.contains("tp-lblv_v"));
        }
        if (selector === "button") return descendants.filter((child) => child.tagName === "BUTTON");
        const action = /button\[data-collection-action="([^"]+)"\]/.exec(selector)?.[1];
        if (action) {
            return descendants.filter((child) => (
                child.tagName === "BUTTON" && child.dataset.collectionAction === action
            ));
        }
        return [];
    }
}

class FakeStyleElement extends FakeElement {}

class FakeEventOwner {
    constructor() { this.listeners = new Map(); }
    addEventListener(type, listener) {
        if (!this.listeners.has(type)) this.listeners.set(type, new Set());
        this.listeners.get(type).add(listener);
    }
    removeEventListener(type, listener) { this.listeners.get(type)?.delete(listener); }
    listenerCount(type) { return this.listeners.get(type)?.size ?? 0; }
}

class FakeDocument extends FakeEventOwner {
    constructor() {
        super();
        this.activeElement = null;
        this.defaultView = new FakeEventOwner();
        this.defaultView.innerWidth = 1280;
        this.defaultView.innerHeight = 720;
        this.defaultView.nextTimer = 1;
        this.defaultView.timers = new Map();
        this.defaultView.setTimeout = (callback) => {
            const id = this.defaultView.nextTimer++;
            this.defaultView.timers.set(id, callback);
            return id;
        };
        this.defaultView.clearTimeout = (id) => this.defaultView.timers.delete(id);
        this.head = new FakeElement("head", this);
        this.body = new FakeElement("body", this);
        this.documentElement = new FakeElement("html", this);
    }
    createElement(tagName) {
        return tagName === "style"
            ? new FakeStyleElement(tagName, this)
            : new FakeElement(tagName, this);
    }
    getElementById(id) {
        const find = (root) => {
            if (root.id === id) return root;
            for (const child of root.children) {
                const value = find(child);
                if (value) return value;
            }
            return null;
        };
        return find(this.head) || find(this.body);
    }
}

function withFakeDom(run) {
    const previous = {
        document: global.document,
        window: global.window,
        HTMLElement: global.HTMLElement,
        HTMLStyleElement: global.HTMLStyleElement,
        Node: global.Node,
    };
    const document = new FakeDocument();
    global.document = document;
    global.window = document.defaultView;
    global.HTMLElement = FakeElement;
    global.HTMLStyleElement = FakeStyleElement;
    global.Node = FakeElement;
    try {
        return run(document);
    } finally {
        Object.assign(global, previous);
    }
}

test("context menu and toast share one document owner and dispose at refcount zero", () => {
    withFakeDom((document) => {
        const {
            retainTweakpaneContextMenu,
        } = require("../src/tweakpane/TweakpaneContextMenu.ts");
        const {
            retainTweakpaneToast,
            showTweakpaneToast,
        } = require("../src/tweakpane/TweakpaneToast.ts");
        const releaseMenuA = retainTweakpaneContextMenu(document);
        const releaseMenuB = retainTweakpaneContextMenu(document);
        assert.equal(document.listenerCount("pointerdown"), 1);
        assert.equal(document.body.children.filter((child) => child.classList.contains("tp-menu-context-menu")).length, 1);
        releaseMenuA();
        assert.equal(document.listenerCount("pointerdown"), 1);
        releaseMenuB();
        assert.equal(document.listenerCount("pointerdown"), 0);
        assert.equal(document.body.children.filter((child) => child.classList.contains("tp-menu-context-menu")).length, 0);

        const releaseToastA = retainTweakpaneToast(document);
        const releaseToastB = retainTweakpaneToast(document);
        showTweakpaneToast("saved", "success", 5000, document);
        assert.equal(document.defaultView.timers.size, 1);
        assert.equal(document.body.children.filter((child) => child.classList.contains("soulmine-tweakpane-toast")).length, 1);
        releaseToastA();
        assert.equal(document.defaultView.timers.size, 1);
        releaseToastB();
        assert.equal(document.defaultView.timers.size, 0);
        assert.equal(document.body.children.filter((child) => child.classList.contains("tp-menu-toast")).length, 0);
    });
});

test("ProjectRuntimeTools disposes its owned folder exactly once", () => {
    const { ProjectRuntimeTools } = require("../src/tweakpane/ProjectRuntimeTools.ts");
    const tools = new ProjectRuntimeTools({
        gui: null,
        mainKey: "test",
        getSaves: () => ({}),
    });
    let disposed = 0;
    tools._toolsFolder = { dispose: () => { disposed += 1; } };
    tools.dispose();
    tools.dispose();
    assert.equal(disposed, 1);
});

test("collection list projects actions, keyboard navigation and symmetric dispose", () => {
    withFakeDom((document) => {
        const {
            addTweakpaneCollectionList,
        } = require("../src/tweakpane/TweakpaneCollectionList.ts");
        const blade = document.createElement("div");
        blade.classList.add("tp-lblv");
        const valueHost = document.createElement("div");
        valueHost.classList.add("tp-lblv_v");
        blade.appendChild(valueHost);
        document.body.appendChild(blade);
        let apiDisposeCount = 0;
        const api = {
            element: blade,
            dispose: () => {
                apiDisposeCount += 1;
                blade.remove();
            },
        };
        const items = [
            { id: "one", label: "One", selected: true, visible: true },
            { id: "two", label: "Two", selected: false, visible: false },
        ];
        const handle = addTweakpaneCollectionList({
            parent: { addBlade: () => api },
            getItems: () => items,
            onSelect: (item) => items.forEach((candidate) => { candidate.selected = candidate === item; }),
            onVisibleChange: (item, visible) => { item.visible = visible; },
            onMove: (item, direction) => {
                const from = items.indexOf(item);
                const to = from + direction;
                items.splice(from, 1);
                items.splice(to, 0, item);
            },
            onDelete: (item) => items.splice(items.indexOf(item), 1),
        });
        assert.ok(handle);
        const selectButtons = handle.element.querySelectorAll('button[data-collection-action="select"]');
        assert.equal(selectButtons.length, 2);
        assert.equal(selectButtons[0].getAttribute("role"), "option");
        selectButtons[0].focus();
        selectButtons[0].emit("keydown", { key: "ArrowDown" });
        assert.equal(document.activeElement.dataset.itemId, "two");

        const visibility = handle.element.querySelectorAll('button[data-collection-action="visible"]')[1];
        visibility.emit("click");
        assert.equal(items[1].visible, true);
        const up = handle.element.querySelectorAll('button[data-collection-action="up"]')[1];
        up.emit("click");
        assert.equal(items[0].id, "two");
        const remove = handle.element.querySelectorAll('button[data-collection-action="delete"]')[0];
        remove.emit("click");
        assert.equal(items.length, 1);

        handle.dispose();
        handle.dispose();
        assert.equal(apiDisposeCount, 1);
        assert.equal(blade.isConnected, false);
    });
});

test("legacy and TP-menu DOM/CSS aliases remain present", () => {
    const packageRoot = path.resolve(__dirname, "..");
    const read = (relativePath) => fs.readFileSync(path.join(packageRoot, relativePath), "utf8");
    const resizer = read("src/tweakpane/TweakpanePaneResizer.ts");
    const theme = read("src/tweakpane/TweakpaneTheme.scss");
    const contextMenu = read("src/tweakpane/TweakpaneContextMenu.ts");
    assert.match(resizer, /--tp-menu-width/);
    assert.match(resizer, /--soulmine-tp-width/);
    assert.match(resizer, /tp-menu-resizable/);
    assert.match(resizer, /soulmine-tp-resizable/);
    assert.match(theme, /\.tp-menu-project-save-owner-marker/);
    assert.match(theme, /\.soulmine-tp-project-save-owner-marker/);
    assert.match(contextMenu, /tp-menu-context-menu/);
    assert.match(contextMenu, /soulmine-tweakpane-context-menu/);
});
