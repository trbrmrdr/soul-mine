#!/usr/bin/env node

const crypto = require("node:crypto");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const ts = require("typescript");

const repoRoot = path.resolve(__dirname, "../..");
const tpMenuSourceRoot = path.join(repoRoot, "packages/tp-menu/src");
const cliArgs = process.argv.slice(2);
const checkMode = cliArgs.includes("--check");
const positionalArgs = cliArgs.filter((argument) => !argument.startsWith("--"));

if (positionalArgs.length > 1) {
    throw new Error("Usage: export-reference.js [output-root] [--check]");
}

const outputRoot = path.resolve(
    positionalArgs[0] || path.join(repoRoot, "../SoulmineUnreal/Migration"),
);
const checkFailures = [];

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

// Этот CLI загружает TypeScript напрямую, вне tsconfig/Webpack resolution.
// Сохраняем те же публичные package specifiers, но разрешаем их в workspace source
// без обязательного npm symlink в node_modules.
const originalResolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
    const leaf = /^@soulmine\/tp-menu\/(tweakpane|settings|transitions)\/([A-Za-z0-9_-]+)$/.exec(request);
    if (leaf) return path.join(tpMenuSourceRoot, leaf[1], `${leaf[2]}.ts`);

    const entry = /^@soulmine\/tp-menu\/(tweakpane|settings|transitions)$/.exec(request);
    if (entry) return path.join(tpMenuSourceRoot, entry[1], "index.ts");

    return originalResolveFilename.call(this, request, parent, isMain, options);
};

const {
    StaticHeightSampler,
    heightValueStatic,
} = require(path.join(
    repoRoot,
    "src/projects/sun_fly/Components/MorphMesh/heightField.ts",
));
const { WorldFieldChunk } = require(path.join(
    repoRoot,
    "src/projects/sun_fly/Components/WorldField/WorldFieldChunk.ts",
));
const {
    computeFieldHeightWeight,
    computeNearFieldWeight,
} = require(path.join(repoRoot, "src/projects/sun_fly/Physics/FieldSample.ts"));
const {
    normalizeWorldVolumeWindow,
    worldVolumeCenteredCellIndex,
} = require(path.join(
    repoRoot,
    "src/projects/sun_fly/Components/WorldWind/WorldVolumeGrid.ts",
));
const { CURVE_PRESETS } = require("@soulmine/tp-menu/tweakpane/MotionCurve");
const { prepareSunFlyProjectSaveSnapshot } = require(path.join(
    repoRoot,
    "src/projects/sun_fly/saves/ProjectSaveCatalog.ts",
));

function sha256(value) {
    return crypto.createHash("sha256").update(value).digest("hex");
}

function sha256File(filename) {
    return sha256(fs.readFileSync(filename));
}

function stableValue(value) {
    if (Array.isArray(value)) return value.map(stableValue);
    if (value && typeof value === "object") {
        return Object.fromEntries(
            Object.keys(value)
                .sort()
                .map((key) => [key, stableValue(value[key])]),
        );
    }
    return value;
}

function assertPortableNumbers(value, location = "root") {
    if (typeof value === "number" && !Number.isFinite(value)) {
        throw new Error(`Non-finite number at ${location}`);
    }
    if (Array.isArray(value)) {
        value.forEach((entry, index) => assertPortableNumbers(entry, `${location}[${index}]`));
        return;
    }
    if (value && typeof value === "object") {
        for (const [key, entry] of Object.entries(value)) {
            assertPortableNumbers(entry, `${location}.${key}`);
        }
    }
}

function jsonText(value) {
    assertPortableNumbers(value);
    return `${JSON.stringify(value, null, 2)}\n`;
}

function writeJson(relativePath, value) {
    const target = path.join(outputRoot, relativePath);
    const nextText = jsonText(value);

    if (checkMode) {
        if (!fs.existsSync(target)) {
            checkFailures.push(`${relativePath}: missing`);
            return;
        }
        const currentText = fs.readFileSync(target, "utf8");
        if (currentText !== nextText) {
            checkFailures.push(`${relativePath}: stale`);
            return;
        }
        process.stdout.write(`OK ${relativePath}\n`);
        return;
    }

    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, nextText);
    process.stdout.write(`WRITE ${target}\n`);
}

function parseStorageJson(storage, key) {
    const rawValue = storage[key];
    if (typeof rawValue !== "string") {
        throw new Error(`Project Save key ${key} is missing or is not a raw string`);
    }
    return JSON.parse(rawValue);
}

function pick(source, keys) {
    return Object.fromEntries(keys.map((key) => [key, source[key]]));
}

function isPortableStorageKey(key) {
    if (key === "__release_settings_revision__") return false;
    if (key === "__tweakpane_ui_state__" || key.endsWith("-__tweakpane_ui_state__")) return false;
    if (key === "__tweakpane_pane_width__" || key.endsWith("-__tweakpane_pane_width__")) return false;
    if (key === "hero_spirit_config") return false;
    return true;
}

function float32Bytes(values) {
    const bytes = Buffer.alloc(values.length * Float32Array.BYTES_PER_ELEMENT);
    for (let index = 0; index < values.length; index += 1) {
        bytes.writeFloatLE(values[index], index * Float32Array.BYTES_PER_ELEMENT);
    }
    return bytes;
}

function bilinearHeight(chunk, x, z) {
    const half = chunk.size * 0.5;
    const localX = Math.max(0, Math.min(chunk.size, x - (chunk.centerX - half)));
    const localZ = Math.max(0, Math.min(chunk.size, z - (chunk.centerZ - half)));
    const gridX = localX / chunk.px;
    const gridZ = localZ / chunk.px;
    const x0 = Math.max(0, Math.min(chunk.resolution, Math.floor(gridX)));
    const z0 = Math.max(0, Math.min(chunk.resolution, Math.floor(gridZ)));
    const x1 = Math.max(0, Math.min(chunk.resolution, x0 + 1));
    const z1 = Math.max(0, Math.min(chunk.resolution, z0 + 1));
    const tx = Math.max(0, Math.min(1, gridX - x0));
    const tz = Math.max(0, Math.min(1, gridZ - z0));
    const width = chunk.resolution + 1;
    const h00 = chunk.heights[z0 * width + x0];
    const h10 = chunk.heights[z0 * width + x1];
    const h01 = chunk.heights[z1 * width + x0];
    const h11 = chunk.heights[z1 * width + x1];
    const hx0 = h00 + (h10 - h00) * tx;
    const hx1 = h01 + (h11 - h01) * tx;
    return hx0 + (hx1 - hx0) * tz;
}

function buildHeightChunk(chunkX, chunkZ, heightConfig) {
    const size = heightConfig.chunkSize;
    const resolution = heightConfig.chunkResolution;
    const px = size / resolution;
    const centerX = chunkX * size;
    const centerZ = chunkZ * size;
    const half = size * 0.5;
    const heights = new Float32Array((resolution + 1) * (resolution + 1));
    const sampler = new StaticHeightSampler().configure(
        heightConfig.amplitude,
        heightConfig.frequency,
        heightConfig.terrain,
    );

    for (let iz = 0; iz <= resolution; iz += 1) {
        const fieldZ = centerZ - half + iz * px;
        const row = iz * (resolution + 1);
        for (let ix = 0; ix <= resolution; ix += 1) {
            const fieldX = centerX - half + ix * px;
            heights[row + ix] = sampler.sample(fieldX, fieldZ);
        }
    }

    const runtimeChunk = new WorldFieldChunk({
        key: `${chunkX}:${chunkZ}`,
        chunkX,
        chunkZ,
        centerX,
        centerZ,
        size,
        resolution,
        px,
        heights,
        revision: 0,
    });

    const localProbes = [
        [-2.1, -1.7],
        [0.13, 0.29],
        [1.12, -0.43],
        [2.49, 2.49],
    ];
    const interpolationProbes = localProbes.map(([localX, localZ]) => {
        const x = centerX + localX;
        const z = centerZ + localZ;
        const triangle = runtimeChunk.sampleHeightWorld(x, z);
        const bilinear = bilinearHeight(runtimeChunk, x, z);
        const normal = runtimeChunk.sampleNormalWorld(x, z);
        return {
            field: [x, z],
            triangle,
            bilinear,
            triangleMinusBilinear: triangle - bilinear,
            triangleNormal: [normal.x, normal.y, normal.z],
        };
    });

    return {
        runtimeChunk,
        fixture: {
            chunk: [chunkX, chunkZ],
            center: [centerX, centerZ],
            size,
            resolution,
            pixelSize: px,
            valuesF32: Array.from(heights),
            sha256F32LE: sha256(float32Bytes(heights)),
            interpolationProbes,
        },
    };
}

function readEdge(chunk, edge) {
    const values = [];
    const width = chunk.resolution + 1;
    for (let index = 0; index <= chunk.resolution; index += 1) {
        if (edge === "left") values.push(chunk.heights[index * width]);
        if (edge === "right") values.push(chunk.heights[index * width + chunk.resolution]);
        if (edge === "bottom") values.push(chunk.heights[index]);
        if (edge === "top") values.push(chunk.heights[chunk.resolution * width + index]);
    }
    return values;
}

function buildSeamCase(id, first, firstEdge, second, secondEdge) {
    const firstValues = readEdge(first, firstEdge);
    const secondValues = readEdge(second, secondEdge);
    const maxAbsDifference = Math.max(
        ...firstValues.map((value, index) => Math.abs(value - secondValues[index])),
    );
    return {
        id,
        firstChunk: [first.chunkX, first.chunkZ],
        firstEdge,
        secondChunk: [second.chunkX, second.chunkZ],
        secondEdge,
        valuesF32: firstValues,
        firstSha256F32LE: sha256(float32Bytes(firstValues)),
        secondSha256F32LE: sha256(float32Bytes(secondValues)),
        maxAbsDifference,
        bitExact: firstValues.every((value, index) => Object.is(value, secondValues[index])),
    };
}

function collectGltfDependencies(sourcePath) {
    if (path.extname(sourcePath).toLowerCase() !== ".gltf" || !fs.existsSync(sourcePath)) return [];
    const document = JSON.parse(fs.readFileSync(sourcePath, "utf8"));
    const uris = [
        ...(document.buffers || []).map((entry) => entry.uri),
        ...(document.images || []).map((entry) => entry.uri),
    ].filter((uri) => typeof uri === "string" && !uri.startsWith("data:"));

    return [...new Set(uris)].sort().map((uri) => {
        const absolute = path.resolve(path.dirname(sourcePath), decodeURIComponent(uri));
        const relative = path.relative(repoRoot, absolute);
        if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
            throw new Error(`glTF dependency escapes repository root: ${uri}`);
        }
        return {
            uri,
            source: relative.split(path.sep).join("/"),
            exists: fs.existsSync(absolute),
            bytes: fs.existsSync(absolute) ? fs.statSync(absolute).size : 0,
            sha256: fs.existsSync(absolute) ? sha256File(absolute) : null,
        };
    });
}

const savePath = path.join(repoRoot, "src/projects/sun_fly/saves/v01.json");
const sourceSave = prepareSunFlyProjectSaveSnapshot(
    JSON.parse(fs.readFileSync(savePath, "utf8")),
);
const worldConfig = parseStorageJson(sourceSave, "-world_config");
const worldChunkConfig = parseStorageJson(sourceSave, "-world_chunk_config");
const morphConfig = parseStorageJson(sourceSave, "morphMesh_config");
const heroConfig = parseStorageJson(sourceSave, "character-bird-confHero");
const windConfig = parseStorageJson(sourceSave, "world_wind_config");
const cloudFieldConfig = parseStorageJson(sourceSave, "cloud_field_config");

const selectedConfig = {
    world_mode: worldConfig,
    world_chunk: worldChunkConfig,
    morph: {
        shaderMat: morphConfig.shaderMat,
        environment: {
            terrain: morphConfig.environment.terrain,
        },
    },
    hero: pick(heroConfig, [
        "air_capability",
        "motion",
        "field",
        "move",
        "jump",
        "landing",
        "boost",
        "fall",
        "body",
    ]),
    wind: windConfig,
};
const selectedConfigCanonical = jsonText(stableValue(selectedConfig));
const selectedConfigSha256 = sha256(selectedConfigCanonical);

const heightConfig = {
    amplitude: morphConfig.shaderMat.amplitude,
    frequency: morphConfig.shaderMat.frequency,
    terrain: morphConfig.environment.terrain,
    chunkSize: worldChunkConfig.chunkSize,
    chunkResolution: worldChunkConfig.chunkResolution,
};

const scalarPoints = [
    [0, 0],
    [0.125, -0.25],
    [1, 1],
    [-2.5, 7.75],
    [17.25, -31.5],
    [123.456, -987.654],
];
const currentHeightSampler = new StaticHeightSampler().configure(
    heightConfig.amplitude,
    heightConfig.frequency,
    heightConfig.terrain,
);
const heightCases = scalarPoints.map(([x, z]) => ({
    field: [x, z],
    value: currentHeightSampler.sample(x, z),
}));
const legacyHeightCases = scalarPoints.map(([x, z]) => ({
    field: [x, z],
    value: heightValueStatic(x, z, 0.4, 0.5, null),
}));

const fieldCases = [-0.8, -0.4, -0.1, 0, 0.1, 0.4, 0.8].map((phi) => ({
    phi,
    nearWeight: computeNearFieldWeight(phi, 0.4),
    linearWeight: computeFieldHeightWeight(phi, 0.8, CURVE_PRESETS.linear, "CURVE"),
    easeInOutWeight: computeFieldHeightWeight(phi, 0.8, CURVE_PRESETS.ease_in_out, "CURVE"),
    constantWeight: computeFieldHeightWeight(phi, 0.8, CURVE_PRESETS.linear, "CONSTANT"),
}));

const cellCases = [-7.50001, -7.5, -2.50001, -2.5, 0, 2.49999, 2.5, 7.5].map((axis) => ({
    axis,
    cellSize: 5,
    index: worldVolumeCenteredCellIndex(axis, 5),
}));
const windowCases = [0, 1, 2, 6, 7, 8, 512].map((value) => ({
    value,
    normalized: normalizeWorldVolumeWindow(value),
}));

const builtChunks = [
    buildHeightChunk(0, 0, heightConfig),
    buildHeightChunk(1, 0, heightConfig),
    buildHeightChunk(0, 1, heightConfig),
];
const sourceContractPaths = [
    "src/projects/sun_fly/Components/MorphMesh/heightField.ts",
    "src/projects/sun_fly/Components/WorldField/WorldFieldChunk.ts",
    "src/projects/sun_fly/Physics/FieldSample.ts",
    "src/projects/sun_fly/Components/WorldWind/WorldVolumeGrid.ts",
];

writeJson("Golden/reference-v1.json", {
    schema: "soulmine.sunfly.core-golden",
    version: 1,
    source: {
        selectedConfigPath: "src/projects/sun_fly/saves/v01.json",
        selectedConfigCanonicalizer: "json-stringify-deep-sort-v1",
        selectedConfigSha256,
        contracts: sourceContractPaths.map((relativePath) => ({
            path: relativePath,
            sha256: sha256File(path.join(repoRoot, relativePath)),
        })),
    },
    numeric: {
        scalar: "ieee754-binary64",
        heightStorage: "ieee754-binary32-le",
        heightMaxUlps: 2,
        fieldAbsTolerance: 0.000001,
        motionAbsTolerance: 0.00001,
    },
    coordinates: {
        sourceHandedness: "right",
        sourceUp: "+Y",
        heroForwardFallback: "+Z",
        heroRight: "up_x_forward=-X",
        unrealAdapter: {
            X: "+sourceZ",
            Y: "-sourceX",
            Z: "+sourceY",
            centimetersPerSourceUnit: 100,
        },
    },
    input: selectedConfig,
    cases: {
        currentHeightScalars: heightCases,
        legacyHeightSmoke: {
            amplitude: 0.4,
            frequency: 0.5,
            values: legacyHeightCases,
        },
        heightChunks: builtChunks.map(({ fixture }) => fixture),
        heightSeams: [
            buildSeamCase(
                "chunk-0-0-right-to-1-0-left",
                builtChunks[0].runtimeChunk,
                "right",
                builtChunks[1].runtimeChunk,
                "left",
            ),
            buildSeamCase(
                "chunk-0-0-top-to-0-1-bottom",
                builtChunks[0].runtimeChunk,
                "top",
                builtChunks[2].runtimeChunk,
                "bottom",
            ),
        ],
        fieldWeights: {
            nearHeight: 0.4,
            fieldHeight: 0.8,
            values: fieldCases,
        },
        volumeGrid: {
            centeredCellIndex: cellCases,
            normalizedWindows: windowCases,
        },
    },
});

const portableStorage = Object.fromEntries(
    Object.entries(sourceSave)
        .filter(([key]) => isPortableStorageKey(key))
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
);
const storageCanonical = JSON.stringify(portableStorage);

writeJson("Config/sunfly-config-v1.json", {
    schema: "soulmine.sunfly.config",
    version: 1,
    project: "sun-fly",
    source: {
        kind: "project-save",
        path: "src/projects/sun_fly/saves/v01.json",
        sha256: sha256File(savePath),
        selectedCoreSha256: selectedConfigSha256,
        preparationContract: {
            path: "src/projects/sun_fly/saves/ProjectSaveCatalog.ts",
            sha256: sha256File(path.join(
                repoRoot,
                "src/projects/sun_fly/saves/ProjectSaveCatalog.ts",
            )),
        },
    },
    storageRevision: 0,
    storageEncoding: "localstorage-raw-string-map-v1",
    storageSha256: sha256(storageCanonical),
    storage: portableStorage,
});

writeJson("Config/sunfly-owner-manifest-v1.json", {
    schema: "soulmine.sunfly.owner-manifest",
    version: 1,
    projectId: "sun-fly",
    sourceStorageValueSha256: sha256(sourceSave.cloud_field_config),
    owners: [
        {
            ownerId: "sunfly.cloud-field",
            storageKey: "cloud_field_config",
            ownerSchemaVersion: 2,
            paths: [
                {
                    path: "/sky_time/hour",
                    type: "number",
                    minimum: 0,
                    maximum: 24,
                    step: 0.01,
                    capability: "continuous",
                    initialValue: cloudFieldConfig.sky_time.hour,
                },
                {
                    path: "/height",
                    type: "number",
                    minimum: 0,
                    maximum: 80,
                    step: 0.01,
                    capability: "continuous",
                    initialValue: cloudFieldConfig.height,
                },
            ],
        },
    ],
});

const assetEntries = [
    {
        id: "hero.kingfisher",
        role: "hero",
        phase: "vertical-slice",
        required: true,
        source: "public/assets/sun_fly/bird/glb_common_kingfisher_runtime/scene.gltf",
        licenseSource: "public/assets/sun_fly/bird/glb_common_kingfisher_runtime/license.txt",
        destination: "/Game/SunFly/Characters/Kingfisher",
    },
    {
        id: "environment.sunset_forest",
        role: "lighting-reference",
        phase: "vertical-slice",
        required: false,
        source: "public/assets/sun_fly/bird/environment/sunset_forest_1k.hdr",
        licenseSource: "public/assets/sun_fly/bird/environment/sunset_forest_LICENSE.txt",
        destination: "/Game/SunFly/Environment/HDRI",
    },
    {
        id: "tree.riverwood_red",
        role: "vegetation-prototype",
        phase: "gpu-risk",
        required: true,
        source: "public/assets/sun_fly/VEGETATION_TREE/riverwood_tree-red/scene.gltf",
        licenseSource: "public/assets/sun_fly/VEGETATION_TREE/riverwood_tree-red/license.txt",
        destination: "/Game/SunFly/Environment/Trees/RiverwoodRed",
    },
].map((entry) => {
    const absolute = path.join(repoRoot, entry.source);
    const absoluteLicense = path.join(repoRoot, entry.licenseSource);
    const exists = fs.existsSync(absolute);
    const licenseExists = fs.existsSync(absoluteLicense);
    return {
        ...entry,
        exists,
        bytes: exists ? fs.statSync(absolute).size : 0,
        sha256: exists ? sha256File(absolute) : null,
        license: {
            source: entry.licenseSource,
            exists: licenseExists,
            sha256: licenseExists ? sha256File(absoluteLicense) : null,
        },
        dependencies: collectGltfDependencies(absolute),
        import: {
            automated: true,
            replaceExisting: true,
            preserveSourceHierarchy: true,
        },
    };
});

writeJson("Assets/asset-import-manifest-v1.json", {
    schema: "soulmine.unreal.asset-import",
    version: 1,
    sourceRoot: "../Soulmine",
    entries: assetEntries,
});

if (checkFailures.length > 0) {
    process.stderr.write(`Reference export check failed:\n${checkFailures.map((item) => `- ${item}`).join("\n")}\n`);
    process.exitCode = 1;
}
