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

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
    if (request === "three/examples/jsm/loaders/GLTFLoader") {
        return { GLTFLoader: class GLTFLoader {} };
    }
    return originalLoad.call(this, request, parent, isMain);
};
const { SeedThreeTreeProvider } = require("../SeedThreeTrees/SeedThreeTreeProvider.ts");
Module._load = originalLoad;

test("provider Off performs no manifest or asset request", async () => {
    const previousFetch = global.fetch;
    let calls = 0;
    global.fetch = async () => { calls++; throw new Error("unexpected fetch"); };
    try {
        const provider = new SeedThreeTreeProvider();
        assert.deepEqual(await provider.requestCatalog(), []);
        assert.equal(await provider.requestSpecies("seedthree-white-oak"), null);
        assert.equal(calls, 0);
        assert.equal(provider.runtime.status, "off");
        provider.dispose();
    } finally {
        global.fetch = previousFetch;
    }
});

test("catalog fetch exposes every resource as metadata without image fetch", async () => {
    const previousFetch = global.fetch;
    const requests = [];
    global.fetch = async url => {
        requests.push(String(url));
        return new Response(JSON.stringify({
            source: { revision: "test" },
            assetBaseUrl: "/__seedthree-assets__",
            packBaseUrl: "/__seedthree-packs__",
            species: [],
            resources: [
                { path: "bark/a_albedo.png", category: "bark", extension: "png", bytes: 1048576, preview: "image" },
                { path: "leaves/b_albedo.png", category: "leaves", extension: "png", bytes: 524288, preview: "image" },
            ],
        }), { status: 200, headers: { "content-type": "application/json" } });
    };
    try {
        const provider = new SeedThreeTreeProvider({ manifestUrl: "http://localhost/manifest.json" });
        provider.configure(true);
        const resources = await provider.requestCatalog();
        assert.equal(resources.length, 2);
        assert.deepEqual(requests, ["http://localhost/manifest.json"]);
        assert.equal(provider.runtime.catalog_files, 2);
        assert.equal(provider.runtime.catalog_megabytes, 1.5);
        assert.equal(provider.runtime.catalog_groups, "bark, leaves");
        provider.configure(false);
        assert.equal(provider.runtime.catalog_files, 0);
        assert.equal(provider.getCatalogResources().length, 0);
        provider.dispose();
    } finally {
        global.fetch = previousFetch;
    }
});
