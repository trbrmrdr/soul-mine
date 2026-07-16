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
    createPortableProjectSaveSnapshot,
    createProjectSaveCatalog,
    getNextProjectSaveFileName,
    getProjectSaveShortcutLabel,
    getStorageNamespaceOwner,
    normalizeProjectSaveSnapshot,
    prepareProjectSaveSnapshot,
    ProjectSaveTransactionError,
    replaceProjectSaveSnapshotTransaction,
} = require("../ProjectSaveCatalog.ts");
const {
    clearProjectSaveSelectionSession,
} = require("../ProjectSettingsManager.ts");

class MemoryStorage {
    constructor(entries = {}) {
        this.values = new Map(Object.entries(entries));
        this.failOnSet = null;
        this.onSet = null;
        this.onRemove = null;
    }

    get length() { return this.values.size; }
    key(index) { return [...this.values.keys()][index] ?? null; }
    getItem(key) { return this.values.has(key) ? this.values.get(key) : null; }
    setItem(key, value) {
        this.onSet?.(key, value);
        if (key === this.failOnSet) throw new Error("quota probe");
        this.values.set(key, String(value));
    }
    removeItem(key) {
        this.onRemove?.(key);
        this.values.delete(key);
    }
}

function createContext(modules) {
    const context = (path) => modules[path];
    context.keys = () => Object.keys(modules);
    return context;
}

test("catalog natural-sort делает declared default первым и unwrap-ит module.default", () => {
    const context = createContext({
        "./variant-10.json": { base: "{}", value: "10" },
        "./variant-2.json": { default: { base: "{}", value: "2" } },
        "./last.json": { base: "{}", value: "0" },
    });
    const catalog = createProjectSaveCatalog({
        context,
        directoryPath: "src/example/saves",
        defaultFile: "last.json",
    });

    assert.deepEqual(catalog.entries.map((entry) => entry.id), ["last", "variant-2", "variant-10"]);
    assert.deepEqual(
        catalog.entries.map((entry, index) => getProjectSaveShortcutLabel(entry, index)),
        ["01", "02", "03"],
    );
    assert.deepEqual(
        catalog.entries.map((entry) => entry.label),
        ["00 · last · Default", "02 · variant 2", "03 · variant 10"],
    );
    assert.equal(catalog.defaultId, "last");
    assert.equal(catalog.entries[1].load().base, "{}");
});

test("empty context создаёт виртуальный code default", () => {
    const catalog = createProjectSaveCatalog({
        context: createContext({}),
        directoryPath: "src/empty/saves",
    });
    assert.equal(catalog.entries.length, 1);
    assert.equal(catalog.entries[0].isVirtual, true);
    assert.equal(catalog.entries[0].load(), null);
    assert.equal(getProjectSaveShortcutLabel(catalog.entries[0], 0), null);
});

test("shortcut после 99 использует не более двух инициалов имени", () => {
    const entry = (fileName, id = fileName.replace(/\.json$/i, "")) => ({
        id,
        fileName,
        label: fileName,
        isDefault: false,
        isVirtual: false,
        load: () => ({}),
    });

    assert.equal(getProjectSaveShortcutLabel(entry("100-forest-night.json"), 99), "FN");
    assert.equal(getProjectSaveShortcutLabel(entry("variant.json"), Number.NaN), "VA");
    assert.equal(getProjectSaveShortcutLabel(entry("ночное-небо.json"), -1), "НН");
});

test("новое имя save сохраняет существующий natural-order и не предлагает перезапись", () => {
    const virtualCatalog = createProjectSaveCatalog({
        context: createContext({}),
        directoryPath: "src/empty/saves",
    });
    assert.equal(getNextProjectSaveFileName(virtualCatalog), "00-default.json");

    const defaultOnly = createProjectSaveCatalog({
        context: createContext({ "./00-default.json": { base: "{}" } }),
        directoryPath: "src/default-only/saves",
    });
    assert.equal(getNextProjectSaveFileName(defaultOnly), "variant.v02.json");

    const modules = {
        "./last.json": { base: "{}" },
        "./variant.json": { base: "{}" },
    };
    const catalog = createProjectSaveCatalog({
        context: createContext(modules),
        directoryPath: "src/sun-fly/saves",
        defaultFile: "last.json",
    });
    const nextFileName = getNextProjectSaveFileName(catalog);
    assert.equal(nextFileName, "variant.v03.json");
    assert.ok(!catalog.entries.some((entry) => entry.fileName === nextFileName));

    const catalogWithNext = createProjectSaveCatalog({
        context: createContext({
            ...modules,
            [`./${nextFileName}`]: { base: "{}" },
        }),
        directoryPath: "src/sun-fly/saves",
        defaultFile: "last.json",
    });
    assert.deepEqual(
        catalogWithNext.entries.map((entry) => entry.fileName),
        ["last.json", "variant.json", "variant.v03.json"],
    );
    assert.deepEqual(
        catalogWithNext.entries.map((entry, index) => getProjectSaveShortcutLabel(entry, index)),
        ["01", "02", "03"],
    );
    assert.equal(getNextProjectSaveFileName(catalogWithNext), "variant.v04.json");
});

test("physical catalog требует однозначный default", () => {
    assert.throws(() => createProjectSaveCatalog({
        context: createContext({ "./variant.json": { base: "{}" } }),
        directoryPath: "src/example/saves",
    }), /must contain one/);
});

test("portable snapshot фильтрует framework service keys", () => {
    const normalized = normalizeProjectSaveSnapshot({
        base: "{}",
        config: "{\"x\":1}",
        __release_settings_revision__: "v3",
        __tweakpane_ui_state__: "layout",
        __tweakpane_pane_width__: "440",
        "character-bird-__tweakpane_ui_state__": "character-layout",
    }, { requireBase: true });

    assert.deepEqual({ ...normalized }, {
        base: "{}",
        config: "{\"x\":1}",
    });
});

test("physical snapshot отклоняет повреждённый или не-object base до transaction", () => {
    [
        "",
        "garbage",
        "null",
        "[]",
        "\"text\"",
        "42",
    ].forEach((base) => {
        assert.throws(
            () => normalizeProjectSaveSnapshot({ base }, { requireBase: true }),
            /base/i,
        );
    });
    assert.deepEqual(
        { ...normalizeProjectSaveSnapshot({ base: "{\"ok\":true}" }, { requireBase: true }) },
        { base: "{\"ok\":true}" },
    );
});

test("target prepare работает на клоне и одинаково чистит load/export", () => {
    const source = { base: "{}", hero_spirit_config_v5: "captured" };
    const prepare = (snapshot) => {
        delete snapshot.hero_spirit_config_v5;
        return snapshot;
    };

    const loaded = prepareProjectSaveSnapshot(
        source,
        prepare,
        { direction: "load", saveId: "last" },
        { requireBase: true },
    );
    const exported = prepareProjectSaveSnapshot(
        source,
        prepare,
        { direction: "export", saveId: null },
    );
    assert.equal(source.hero_spirit_config_v5, "captured");
    assert.equal(loaded.hero_spirit_config_v5, undefined);
    assert.equal(exported.hero_spirit_config_v5, undefined);
});

test("longest namespace защищает lab от production prefix", () => {
    const known = ["Corn-Flight", "Corn-Flight-Lab", "CornFlight-Lab"];
    assert.equal(getStorageNamespaceOwner("Corn-Flight-base", known), "Corn-Flight");
    assert.equal(getStorageNamespaceOwner("Corn-Flight-Lab-base", known), "Corn-Flight-Lab");
    assert.equal(getStorageNamespaceOwner("CornFlight-Lab-base", known), "CornFlight-Lab");
});

test("transaction заменяет только owner и сохраняет UI/release service", () => {
    const storage = new MemoryStorage({
        "Corn-Flight-base": "old-base",
        "Corn-Flight-config": "old-config",
        "Corn-Flight-__tweakpane_ui_state__": "layout",
        "Corn-Flight-__release_settings_revision__": "v2",
        "Corn-Flight-Lab-base": "legacy-lab",
        "CornFlight-Lab-base": "current-lab",
        "Other-base": "other",
    });
    replaceProjectSaveSnapshotTransaction({
        storage,
        namespace: "Corn-Flight",
        knownNamespaces: ["Corn-Flight", "Corn-Flight-Lab", "CornFlight-Lab", "Other"],
        snapshot: { base: "new-base", config: "new-config" },
        releaseSettingsRevision: "v4",
    });

    assert.equal(storage.getItem("Corn-Flight-base"), "new-base");
    assert.equal(storage.getItem("Corn-Flight-config"), "new-config");
    assert.equal(storage.getItem("Corn-Flight-__tweakpane_ui_state__"), "layout");
    assert.equal(storage.getItem("Corn-Flight-__release_settings_revision__"), "v4");
    assert.equal(storage.getItem("Corn-Flight-Lab-base"), "legacy-lab");
    assert.equal(storage.getItem("CornFlight-Lab-base"), "current-lab");
    assert.equal(storage.getItem("Other-base"), "other");
});

test("write failure восстанавливает owner snapshot byte-for-byte", () => {
    const storage = new MemoryStorage({
        "App-base": "old-base",
        "App-config": "old-config",
        "App-__tweakpane_pane_width__": "360",
        "Other-base": "other",
    });
    const before = [...storage.values.entries()].sort(([a], [b]) => a.localeCompare(b));
    storage.failOnSet = "App-broken";

    assert.throws(() => replaceProjectSaveSnapshotTransaction({
        storage,
        namespace: "App",
        knownNamespaces: ["App", "Other"],
        snapshot: { base: "new-base", broken: "boom" },
    }), /quota probe/);
    assert.deepEqual(
        [...storage.values.entries()].sort(([a], [b]) => a.localeCompare(b)),
        before,
    );
});

test("remove failure с успешным rollback сообщает restored и возвращает snapshot", () => {
    const storage = new MemoryStorage({
        "App-base": "old-base",
        "App-config": "old-config",
        "Other-base": "other",
    });
    const before = [...storage.values.entries()].sort(([a], [b]) => a.localeCompare(b));
    let remainingRemoveFailures = 1;
    storage.onRemove = (key) => {
        if (key === "App-config" && remainingRemoveFailures > 0) {
            remainingRemoveFailures -= 1;
            throw new Error("remove probe");
        }
    };

    let caught = null;
    try {
        replaceProjectSaveSnapshotTransaction({
            storage,
            namespace: "App",
            knownNamespaces: ["App", "Other"],
            snapshot: { base: "new-base", config: "new-config" },
        });
    } catch (error) {
        caught = error;
    }

    assert.ok(caught instanceof ProjectSaveTransactionError);
    assert.equal(caught.rollbackStatus, "restored");
    assert.deepEqual(
        [...storage.values.entries()].sort(([a], [b]) => a.localeCompare(b)),
        before,
    );
});

test("rollback failure сообщает failed и не обещает восстановленный snapshot", () => {
    const storage = new MemoryStorage({
        "App-base": "old-base",
        "App-config": "old-config",
        "Other-base": "other",
    });
    const before = [...storage.values.entries()].sort(([a], [b]) => a.localeCompare(b));
    let operationFailed = false;
    storage.onSet = (key) => {
        if (key === "App-broken") {
            operationFailed = true;
            throw new Error("write probe");
        }
        if (operationFailed && key === "App-base") {
            throw new Error("rollback probe");
        }
    };

    let caught = null;
    try {
        replaceProjectSaveSnapshotTransaction({
            storage,
            namespace: "App",
            knownNamespaces: ["App", "Other"],
            snapshot: { base: "new-base", broken: "new-broken" },
        });
    } catch (error) {
        caught = error;
    }

    assert.ok(caught instanceof ProjectSaveTransactionError);
    assert.equal(caught.rollbackStatus, "failed");
    assert.match(caught.message, /rollback failed/i);
    assert.notDeepEqual(
        [...storage.values.entries()].sort(([a], [b]) => a.localeCompare(b)),
        before,
    );
});

test("site cleanup удаляет все session selection keys и сохраняет остальные", () => {
    const storage = new MemoryStorage({
        "__soulmine_project_save_selection__:Sun-Flay": "last",
        "__soulmine_project_save_selection__:Corn-Flight": "00-code-defaults",
        "dev-reload-mode": "locked",
    });

    clearProjectSaveSelectionSession(storage);

    assert.equal(storage.getItem("__soulmine_project_save_selection__:Sun-Flay"), null);
    assert.equal(storage.getItem("__soulmine_project_save_selection__:Corn-Flight"), null);
    assert.equal(storage.getItem("dev-reload-mode"), "locked");
});

test("portable storage snapshot не захватывает child target и service", () => {
    const storage = new MemoryStorage({
        "App-base": "{}",
        "App-character-bird-confHero": "hero",
        "App-character-bird-__tweakpane_ui_state__": "layout",
        "App-Lab-base": "lab",
    });
    const snapshot = createPortableProjectSaveSnapshot(
        storage,
        "App",
        ["App", "App-Lab"],
    );
    assert.deepEqual({ ...snapshot }, {
        base: "{}",
        "character-bird-confHero": "hero",
    });
});

test("SunFly active top-level catalog содержит только last и variant", () => {
    const savesDirectory = require("node:path").resolve(
        __dirname,
        "../../../projects/sun_fly/saves",
    );
    const activePattern = /\.json$/i;
    const activeFiles = fs.readdirSync(savesDirectory)
        .filter((fileName) => activePattern.test(fileName))
        .sort();
    assert.deepEqual(activeFiles, ["last.json", "variant.json"]);
});
