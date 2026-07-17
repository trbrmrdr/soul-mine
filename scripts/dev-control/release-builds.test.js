const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { PassThrough } = require("node:stream");
const test = require("node:test");

const {
    ReleaseBuildController,
    inspectReleaseBundle,
    loadReleaseBuildManifest,
} = require("./release-builds.js");
const { ROOT } = require("./manifest.js");

function withTempRoot(callback) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "soulmine-release-status-"));
    try {
        fs.mkdirSync(path.join(root, "src/Labs"), { recursive: true });
        fs.mkdirSync(path.join(root, "src/core/__tests__"), { recursive: true });
        fs.mkdirSync(path.join(root, "public"), { recursive: true });
        fs.writeFileSync(path.join(root, "src/main.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, "src/Labs/lab.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, "src/core/__tests__/runtime.test.js"), "export {};\n");
        fs.writeFileSync(path.join(root, "src/runtime.spec.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, "src/README.md"), "docs\n");
        callback(root);
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
}

test("release status различает missing, fresh и stale, учитывает exclude и игнорирует tests/docs", () => {
    withTempRoot((root) => {
        const bundle = {
            id: "demo",
            name: "Demo",
            kind: "project",
            output: "public/demo.js",
            inputs: [{ path: "src", exclude: ["Labs"] }],
        };
        assert.equal(inspectReleaseBundle(bundle, root).status, "missing");

        const sourceTime = new Date("2026-01-01T00:00:00Z");
        const outputTime = new Date("2026-01-02T00:00:00Z");
        fs.writeFileSync(path.join(root, "public/demo.js"), "bundle");
        fs.utimesSync(path.join(root, "src/main.ts"), sourceTime, sourceTime);
        fs.utimesSync(path.join(root, "public/demo.js"), outputTime, outputTime);
        fs.utimesSync(path.join(root, "src/Labs/lab.ts"), new Date("2026-01-03T00:00:00Z"), new Date("2026-01-03T00:00:00Z"));
        const ignoredTime = new Date("2026-01-05T00:00:00Z");
        fs.utimesSync(path.join(root, "src/core/__tests__/runtime.test.js"), ignoredTime, ignoredTime);
        fs.utimesSync(path.join(root, "src/runtime.spec.ts"), ignoredTime, ignoredTime);
        fs.utimesSync(path.join(root, "src/README.md"), ignoredTime, ignoredTime);
        assert.equal(inspectReleaseBundle(bundle, root).status, "fresh");

        const staleTime = new Date("2026-01-04T00:00:00Z");
        fs.utimesSync(path.join(root, "src/main.ts"), staleTime, staleTime);
        const status = inspectReleaseBundle(bundle, root);
        assert.equal(status.status, "stale");
        assert.equal(status.newestInput.path, "src/main.ts");
    });
});

test("build controller не запускает второй job параллельно", () => {
    const manifest = loadReleaseBuildManifest();
    const children = [];
    const spawnProcess = (command, args) => {
        assert.equal(command, "npm");
        assert.equal(args[0], "run");
        const child = new EventEmitter();
        child.pid = 98765 + children.length;
        child.stdout = new PassThrough();
        child.stderr = new PassThrough();
        children.push(child);
        return child;
    };
    const controller = new ReleaseBuildController({
        root: ROOT,
        manifest,
        sessionId: "test",
        spawnProcess,
    });

    const first = controller.run("launcher");
    assert.equal(first.status, "running");
    assert.throws(() => controller.run("sun-fly"), (error) => error.statusCode === 409);
    children[0].stdout.end("готово\n");
    children[0].stderr.end();
    children[0].emit("close", 0, null);
    assert.equal(controller.createState().actions.find((action) => action.id === "launcher").status, "success");
});

test("release manifest отслеживает launcher runtime и ясно называет aggregate сцен", () => {
    const manifest = loadReleaseBuildManifest();
    const launcher = manifest.bundles.find((bundle) => bundle.id === "launcher");
    const inputs = launcher.inputs.map((input) => input.path);

    assert.ok(inputs.includes("src/launcher"));
    assert.ok(inputs.includes("src/base/launcher"));
    assert.ok(inputs.includes("src/base/loader"));
    assert.ok(inputs.includes("src/base/settings/transitions/PresetTransitionConfig.ts"));
    assert.equal(manifest.actions.find((action) => action.id === "projects").name, "Собрать обе сцены");
});

test("release manifest отклоняет npm script вне белого списка", () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "soulmine-release-manifest-"));
    const manifestPath = path.join(directory, "release-builds.json");
    try {
        const source = JSON.parse(fs.readFileSync(path.join(__dirname, "release-builds.json"), "utf8"));
        source.actions[0].script = "deploy";
        fs.writeFileSync(manifestPath, JSON.stringify(source));
        assert.throws(
            () => loadReleaseBuildManifest({ root: ROOT, manifestPath }),
            /не входит в белый список/,
        );
    } finally {
        fs.rmSync(directory, { recursive: true, force: true });
    }
});
