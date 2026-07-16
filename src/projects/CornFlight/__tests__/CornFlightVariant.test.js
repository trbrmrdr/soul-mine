const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

require.extensions[".ts"] = (module, filename) => {
    const source = fs.readFileSync(filename, "utf8");
    const output = ts.transpileModule(source, {
        compilerOptions: {
            module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2019,
        },
        fileName: filename,
    }).outputText;
    module._compile(output, filename);
};

const {
    CORN_FLIGHT_PROJECT_CONFIG_KEY,
    CORN_FLIGHT_PROJECT_NAME,
    createCornFlightProjectConfig,
    loadCornFlightProjectConfig,
    normalizeCornFlightProjectConfig,
    readCornFlightVariantFromSearch,
    saveCornFlightProjectConfig,
} = require("../CornFlightVariant.ts");

function createStorage(initial = null) {
    const values = new Map();
    if (initial !== null) values.set(CORN_FLIGHT_PROJECT_CONFIG_KEY, initial);
    return {
        values,
        Get(key, fallback) {
            return values.has(key) ? values.get(key) : fallback;
        },
        Set(key, value) {
            values.set(key, JSON.parse(JSON.stringify(value)));
            return value;
        },
    };
}

test("CornFlight имеет одно каноническое имя и Classic по умолчанию", () => {
    assert.equal(CORN_FLIGHT_PROJECT_NAME, "Полёт туда");
    assert.deepEqual(createCornFlightProjectConfig(), { variant: "classic" });
    assert.deepEqual(normalizeCornFlightProjectConfig({ variant: "planetary" }), { variant: "planetary" });
    assert.deepEqual(normalizeCornFlightProjectConfig({ variant: "unknown" }), { variant: "classic" });
});

test("вариант сохраняется одним project-level config без mirror-state", () => {
    const storage = createStorage({ variant: "planetary", ignored: true });
    const config = loadCornFlightProjectConfig(storage);
    assert.deepEqual(config, { variant: "planetary" });

    config.variant = "classic";
    saveCornFlightProjectConfig(storage, config);
    assert.deepEqual(storage.values.get(CORN_FLIGHT_PROJECT_CONFIG_KEY), { variant: "classic" });
});

test("standalone deep-link принимает только поддержанные варианты", () => {
    assert.equal(readCornFlightVariantFromSearch("?variant=classic"), "classic");
    assert.equal(readCornFlightVariantFromSearch("?variant=planetary"), "planetary");
    assert.equal(readCornFlightVariantFromSearch("?variant=other"), null);
    assert.equal(readCornFlightVariantFromSearch(""), null);
});

test("launcher manifest и shell содержат один CornFlight project", () => {
    const root = path.resolve(__dirname, "../../../..");
    const manifest = JSON.parse(fs.readFileSync(path.join(root, "project-manifest.json"), "utf8"));
    const entries = manifest.filter((entry) => entry.id.startsWith("corn-flight"));
    assert.deepEqual(entries, [{
        id: "corn-flight",
        name: "Полёт туда",
        bundleUrl: "/projects/corn-flight/corn-flight.js",
        labUrl: "/labs/corn-flight/",
    }]);

    const html = fs.readFileSync(path.join(root, "public/index.html"), "utf8");
    const containers = html.match(/data-name="Полёт туда(?: · [^"]+)?"/g) ?? [];
    assert.deepEqual(containers, ['data-name="Полёт туда"']);

    const entry = fs.readFileSync(path.join(root, "src/projects/CornFlight/index.ts"), "utf8");
    assert.match(entry, /window\.apps\[CORN_FLIGHT_PROJECT_NAME\] = CornFlightProjectApp/);
    assert.doesNotMatch(entry, /window\.apps\["Полёт туда · (?:Classic|Planetary)"\]/);

    const targets = JSON.parse(fs.readFileSync(path.join(root, "dev-targets.json"), "utf8"));
    const target = targets.find((candidate) => candidate.id === "corn-flight");
    assert.deepEqual(target.openUrls, ["http://localhost:3336/labs/corn-flight/"]);
});
