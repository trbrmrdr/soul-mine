const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { loadAndValidateTargets } = require("./manifest.js");

function writeJson(filePath, value) {
    fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function createFixture() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "soulmine-dev-manifest-"));
    fs.mkdirSync(path.join(root, "src"), { recursive: true });
    fs.mkdirSync(path.join(root, "public"), { recursive: true });
    fs.writeFileSync(path.join(root, "src/index.js"), "module.exports = {};\n");
    fs.writeFileSync(path.join(root, "public/index.html"), "<!doctype html><html></html>\n");
    fs.writeFileSync(path.join(root, "webpack.dev.js"), [
        "module.exports = {",
        "    entry: './src/index.js',",
        "    output: { filename: 'bundle.js' },",
        "    devServer: { host: '0.0.0.0', port: 3378 },",
        "};",
        "",
    ].join("\n"));
    writeJson(path.join(root, "package.json"), { scripts: { "dev:site": "node src/index.js" } });
    writeJson(path.join(root, "dev-targets.json"), [{
        id: "site",
        name: "Soulmine Site",
        kind: "launcher",
        projectId: "soulmine",
        sourceRoot: "src",
        entry: "src/index.js",
        output: "bundle.js",
        html: "public/index.html",
        webpackConfig: "webpack.dev.js",
        port: 3378,
        openUrls: ["http://localhost:3378/"],
        command: ["npm", "run", "dev:site"],
    }]);
    return root;
}

function withFixture(callback) {
    const root = createFixture();
    try {
        return callback(root);
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
}

function localTarget(overrides = {}) {
    return {
        id: "external-demo",
        name: "External Demo",
        kind: "external-app",
        workspaceRoot: ".local-projects/external-demo",
        port: 3410,
        openUrls: ["http://localhost:3410/"],
        healthUrl: "http://localhost:3410/health",
        command: ["npm", "run", "dev"],
        ...overrides,
    };
}

function writeLocalManifest(root, targets) {
    writeJson(path.join(root, "dev-targets.local.json"), targets);
}

function createWorkspace(root, name = "external-demo", scripts = { dev: "node server.js" }) {
    const workspace = path.join(root, ".local-projects", name);
    fs.mkdirSync(workspace, { recursive: true });
    writeJson(path.join(workspace, "package.json"), { scripts });
    return workspace;
}

test("отсутствующий local manifest является штатным", () => {
    withFixture((root) => {
        const targets = loadAndValidateTargets({ root });
        assert.deepEqual(targets.map((target) => target.id), ["site"]);
    });
});

test("versioned и существующий local target объединяются без ослабления webpack-проверки", () => {
    withFixture((root) => {
        const workspace = createWorkspace(root);
        writeLocalManifest(root, [localTarget()]);

        const targets = loadAndValidateTargets({ root });
        assert.deepEqual(targets.map((target) => target.id), ["site", "external-demo"]);
        assert.equal(targets[1].cwd, fs.realpathSync(workspace));
        assert.equal(targets[1].kind, "external-app");
    });
});

test("local target сохраняет необязательный projectId для группировки Dev Control", () => {
    withFixture((root) => {
        createWorkspace(root);
        writeLocalManifest(root, [localTarget({ projectId: "sun-fly" })]);

        const targets = loadAndValidateTargets({ root });
        assert.equal(targets[1].projectId, "sun-fly");
    });
});

test("local target отклоняет небезопасный projectId до проверки workspace", () => {
    withFixture((root) => {
        writeLocalManifest(root, [localTarget({ projectId: "sun-fly/escape" })]);
        assert.throws(
            () => loadAndValidateTargets({ root, checkWebpack: false }),
            /неверный projectId/,
        );
    });
});

test("сырой cwd versioned target всегда заменяется корнем Soulmine", () => {
    withFixture((root) => {
        const manifestPath = path.join(root, "dev-targets.json");
        const targets = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
        targets[0].cwd = path.join(root, "outside-workspace");
        writeJson(manifestPath, targets);

        const [target] = loadAndValidateTargets({ root, checkWebpack: false });
        assert.equal(target.cwd, path.resolve(root));
    });
});

test("local target не скрывает ошибку webpack versioned target", () => {
    withFixture((root) => {
        createWorkspace(root);
        writeLocalManifest(root, [localTarget()]);
        fs.writeFileSync(path.join(root, "webpack.dev.js"), "module.exports = { entry: './src/index.js', output: { filename: 'bundle.js' }, devServer: { host: '0.0.0.0', port: 9999 } };\n");

        assert.throws(
            () => loadAndValidateTargets({ root }),
            /webpack port не совпадает с manifest/,
        );
    });
});

test("общая проверка отклоняет дубли id, port и output", async (context) => {
    const cases = [
        ["id", { id: "site" }, /dev target id/],
        ["port", { port: 3378 }, /порт dev target/],
        ["output", { output: "bundle.js" }, /output dev target/],
    ];
    for (const [name, overrides, expected] of cases) {
        await context.test(name, () => {
            withFixture((root) => {
                createWorkspace(root);
                writeLocalManifest(root, [localTarget(overrides)]);
                assert.throws(() => loadAndValidateTargets({ root, checkWebpack: false }), expected);
            });
        });
    }
});

test("общая проверка отклоняет небезопасный id и порт вне TCP-диапазона", async (context) => {
    const cases = [
        ["numeric id", { id: 1 }, /Неверный dev target id/],
        ["route-breaking id", { id: "bad/id" }, /Неверный dev target id/],
        ["zero port", { port: 0, openUrls: ["http://localhost:0/"], healthUrl: "http://localhost:0/health" }, /неверный порт dev target/],
        ["oversized port", { port: 65536, openUrls: ["http://localhost:65536/"], healthUrl: "http://localhost:65536/health" }, /неверный порт dev target/],
    ];
    for (const [name, overrides, expected] of cases) {
        await context.test(name, () => {
            withFixture((root) => {
                writeLocalManifest(root, [localTarget(overrides)]);
                assert.throws(() => loadAndValidateTargets({ root, checkWebpack: false }), expected);
            });
        });
    }
});

test("workspaceRoot отклоняет absolute и .. до проверки существования workspace", async (context) => {
    const cases = [
        ["absolute", (root) => path.join(root, "external-demo"), /абсолютный workspaceRoot запрещён/],
        ["parent traversal", () => ".local-projects/../external-demo", /\.\. в workspaceRoot запрещён/],
    ];
    for (const [name, workspaceRoot, expected] of cases) {
        await context.test(name, () => {
            withFixture((root) => {
                writeLocalManifest(root, [localTarget({ workspaceRoot: workspaceRoot(root) })]);
                assert.throws(() => loadAndValidateTargets({ root, checkWebpack: false }), expected);
            });
        });
    }
});

test("workspaceRoot отклоняет symlink escape после realpath", () => {
    withFixture((root) => {
        const outside = path.join(root, "outside-workspace");
        fs.mkdirSync(outside);
        writeJson(path.join(outside, "package.json"), { scripts: { dev: "node server.js" } });
        fs.mkdirSync(path.join(root, ".local-projects"));
        fs.symlinkSync(outside, path.join(root, ".local-projects/external-demo"), "dir");
        writeLocalManifest(root, [localTarget()]);

        assert.throws(
            () => loadAndValidateTargets({ root, checkWebpack: false }),
            /выходит за пределы \.local-projects\/ после realpath/,
        );
    });
});

test("symlink самой .local-projects наружу не становится разрешённым root", () => {
    withFixture((root) => {
        const outsideRoot = fs.mkdtempSync(path.join(os.tmpdir(), "soulmine-external-projects-"));
        try {
            const workspace = path.join(outsideRoot, "external-demo");
            fs.mkdirSync(workspace);
            writeJson(path.join(workspace, "package.json"), { scripts: { dev: "node server.js" } });
            fs.symlinkSync(outsideRoot, path.join(root, ".local-projects"), "dir");
            writeLocalManifest(root, [localTarget()]);

            assert.throws(
                () => loadAndValidateTargets({ root, checkWebpack: false }),
                /\.local-projects не может быть symlink за пределы корня Soulmine/,
            );
        } finally {
            fs.rmSync(outsideRoot, { recursive: true, force: true });
        }
    });
});

test("openUrls и healthUrl принимают только protocol http:", async (context) => {
    const cases = [
        ["openUrls", { openUrls: ["https://localhost:3410/"] }],
        ["healthUrl", { healthUrl: "https://localhost:3410/health" }],
    ];
    for (const [name, overrides] of cases) {
        await context.test(name, () => {
            withFixture((root) => {
                createWorkspace(root);
                writeLocalManifest(root, [localTarget(overrides)]);
                assert.throws(
                    () => loadAndValidateTargets({ root, checkWebpack: false }),
                    /должен использовать protocol http:/,
                );
            });
        });
    }
});

test("openUrls и healthUrl не допускают credentials", async (context) => {
    const cases = [
        ["openUrls", { openUrls: ["http://user:password@localhost:3410/"] }],
        ["healthUrl", { healthUrl: "http://user:password@localhost:3410/health" }],
    ];
    for (const [name, overrides] of cases) {
        await context.test(name, () => {
            withFixture((root) => {
                writeLocalManifest(root, [localTarget(overrides)]);
                assert.throws(
                    () => loadAndValidateTargets({ root, checkWebpack: false }),
                    /не должен содержать username или password/,
                );
            });
        });
    }
});

test("openUrls не допускает нестроковые URL", () => {
    withFixture((root) => {
        writeLocalManifest(root, [localTarget({ openUrls: [["http://localhost:3410/"]] })]);
        assert.throws(
            () => loadAndValidateTargets({ root, checkWebpack: false }),
            /должен быть непустой строкой URL/,
        );
    });
});

test("корректная local entry с отсутствующим workspace штатно пропускается", () => {
    withFixture((root) => {
        writeLocalManifest(root, [localTarget()]);
        const targets = loadAndValidateTargets({ root, checkWebpack: false });
        assert.deepEqual(targets.map((target) => target.id), ["site"]);
    });
});

test("отсутствующий workspace не скрывает malformed local entry", () => {
    withFixture((root) => {
        writeLocalManifest(root, [localTarget({ command: ["node", "server.js"] })]);
        assert.throws(
            () => loadAndValidateTargets({ root, checkWebpack: false }),
            /разрешена только command-маска npm run <script>/,
        );
    });
});

test("external-app запускает только существующий script workspace package.json", () => {
    withFixture((root) => {
        createWorkspace(root, "external-demo", { build: "node build.js" });
        writeLocalManifest(root, [localTarget()]);
        assert.throws(
            () => loadAndValidateTargets({ root, checkWebpack: false }),
            /не найден package script dev/,
        );
    });
});

test("malformed local manifest падает с именем файла", () => {
    withFixture((root) => {
        fs.writeFileSync(path.join(root, "dev-targets.local.json"), "{broken", "utf8");
        assert.throws(
            () => loadAndValidateTargets({ root, checkWebpack: false }),
            /Локальный dev manifest: некорректный JSON.*dev-targets\.local\.json/,
        );
    });
});
