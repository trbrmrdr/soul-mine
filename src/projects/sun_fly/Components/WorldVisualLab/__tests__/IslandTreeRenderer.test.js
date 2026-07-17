const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const test = require("node:test");
const ts = require("typescript");
const { Group, Vector3 } = require("three");

let createdTreeCount = 0;
class MockTree extends Group {
    constructor(asset, speciesId, id) {
        super();
        createdTreeCount++;
        this.asset = asset;
        this.speciesId = speciesId;
        this.id_in_arr = id;
        this.scene = new Group();
        this.oxy_three = new Vector3();
        this.mixer = {
            update() {},
            stopAllAction() {},
        };
        this.activeAction = null;
        this.lastAction = null;
        this.add(this.scene);
    }

    setAction() {}
}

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
    if (parent?.filename?.endsWith("IslandTreeRenderer.ts")) {
        if (request === "../Three/Three") return MockTree;
        if (request === "./TreeChunkLodRenderer") {
            return { resolveTreeRuntimeScale: () => 1 };
        }
        if (request === "./TreeSpeciesCatalog") {
            return { getTreeSpeciesCatalogItem: () => ({ provider: "legacy" }) };
        }
    }
    return originalLoad.call(this, request, parent, isMain);
};

const {
    IslandTreeRenderer,
    allocateIslandTreeBudget,
    createIslandTreeCandidates,
    resolveIslandTreeCandidateSpecies,
} = require("../IslandTreeRenderer.ts");
const {
    sampleIslandFieldSurface,
} = require("../../IslandField/IslandFieldGenerator.ts");
Module._load = originalLoad;

const makeRecord = (key = "4:2:-1") => ({
    key,
    cellX: 4,
    cellY: 2,
    cellZ: -1,
    tier: "near",
    localX: 12,
    localY: 8,
    localZ: -6,
    hasMesh: true,
    frustumVisible: true,
    visible: true,
    triangles: 0,
    geometryBytes: 0,
    renderFade: 1,
    renderScale: 1,
    lodProgress: 1,
    retained: true,
    shape: {
        offsetXCells: 0,
        offsetYCells: 0,
        offsetZCells: 0,
        radiusXCells: 1.8,
        radiusZCells: 1.15,
        rotation: 0.6,
        topReliefCells: 0.45,
        edgeDepthCells: 0.4,
        coreDepthCells: 0.9,
        undersidePower: 1.4,
        boundaryIrregularity: 0.24,
        boundarySmoothness: 0.62,
        contourSegments: 32,
        phaseA: 0.4,
        phaseB: 1.3,
        detailPhase: 2.1,
        islandType: "balanced",
    },
});

const makeAsset = (name) => ({
    name,
    scene: new Group(),
    animations: [],
});

const makeModel = (name, revision, asset = makeAsset(`${name}:${revision}`)) => ({
    name,
    provider: "legacy",
    revision,
    gltf: asset,
    lods: { near: asset, mid: asset, far: asset },
});

const makeTreeConfig = () => ({
    enabled: true,
    island_surface: {
        enabled: true,
        use_density_map: false,
        density_scale: 0.1,
        edge_inset: 0.18,
        max_instances: 4,
    },
    density_seed: 731,
    fade_in_s: 0.05,
    fade_out_s: 0.2,
    lod_crossfade_s: 0.2,
    fade_curve: "linear",
    species: {},
    scale: 1,
    root_offset: 0,
    use_species_scale: false,
    calibration: { meters_per_world_unit: 1 },
});

const makeIslandField = (records) => ({
    config: { enabled: true },
    getCellSize: () => 2,
    getWorldRootPosition: (out) => out.set(0, 0, 0),
    forEachRecord: (visitor) => records.forEach(visitor),
});

const updateRenderer = (
    renderer,
    records,
    config,
    models,
    speciesIds,
    delta = 0.1,
) => renderer.update(delta, {
    islandField: makeIslandField(records),
    camera: null,
    config,
    islandConfig: config.island_surface,
    models,
    speciesIds,
    densityKey: "test-density",
    sampleDensityAtField: null,
});

test("Island Trees budget всегда отдаёт visible Near раньше Mid/Far", () => {
    const result = allocateIslandTreeBudget([
        { key: "far", band: "far", visible: true, requested: 12 },
        { key: "mid", band: "mid", visible: true, requested: 12 },
        { key: "near-off", band: "near", visible: false, requested: 12 },
        { key: "near-visible", band: "near", visible: true, requested: 12 },
    ], [], 24);

    assert.equal(result.get("near-visible"), 12);
    assert.equal(result.get("near-off"), 12);
    assert.equal(result.get("mid"), 0);
    assert.equal(result.get("far"), 0);
});

test("Island Trees roots используют XYZ identity, общий density и верх shell", () => {
    const record = makeRecord();
    const full = createIslandTreeCandidates(record, 64, 2, 0.18, ["oak", "pine"], 731, () => 1);
    const empty = createIslandTreeCandidates(record, 64, 2, 0.18, ["oak", "pine"], 731, () => 0);
    const far = createIslandTreeCandidates(record, 24, 2, 0.18, ["oak", "pine"], 731, () => 0.55);
    const near = createIslandTreeCandidates(record, 64, 2, 0.18, ["oak", "pine"], 731, () => 0.55);

    assert.equal(full.length, 64);
    assert.equal(empty.length, 0);
    assert.deepEqual(near.slice(0, far.length), far);
    const sampled = { radial: 0, inside: false, top: 0, bottom: 0, sideDistance: 0 };
    full.forEach(candidate => {
        sampleIslandFieldSurface(candidate.x, candidate.z, record.shape, 2, sampled);
        assert.equal(sampled.inside, true);
        assert.ok(sampled.radial <= 0.82001);
        assert.ok(Math.abs(sampled.top - candidate.y) < 1e-6);
    });

    const stacked = createIslandTreeCandidates(
        { ...record, key: "4:3:-1", cellY: 3 },
        64,
        2,
        0.18,
        ["oak", "pine"],
        731,
        () => 1,
    );
    assert.notDeepEqual(stacked.map(item => item.id), full.map(item => item.id));
});

test("species palette меняет asset через current/retiring без пересоздания XZ roots", () => {
    createdTreeCount = 0;
    const renderer = new IslandTreeRenderer();
    const record = makeRecord();
    const config = makeTreeConfig();
    const oakA = makeModel("oak", "oak-a");
    const pineA = makeModel("pine", "pine-a");
    const pineB = makeModel("pine", "pine-b");
    config.fade_in_s = 0.4;

    updateRenderer(renderer, [record], config, [oakA, pineA], ["oak"]);
    const recordGroup = renderer.children[0];
    assert.ok(recordGroup);
    assert.equal(createdTreeCount, 1);
    assert.equal(recordGroup.children.length, 1);
    const firstTree = recordGroup.children[0];
    const root = firstTree.position.clone();
    assert.ok(Math.abs(firstTree.scene.scale.x - 0.25) < 1e-6);

    // Finish first appearance before testing a replacement crossfade.
    updateRenderer(renderer, [record], config, [oakA, pineA], ["oak"]);
    updateRenderer(renderer, [record], config, [oakA, pineA], ["oak"]);
    updateRenderer(renderer, [record], config, [oakA, pineA], ["oak"]);
    assert.ok(Math.abs(firstTree.scene.scale.x - 1) < 1e-6);

    updateRenderer(renderer, [record], config, [oakA, pineA], ["pine"], 0.05);
    assert.equal(renderer.children[0], recordGroup);
    assert.equal(createdTreeCount, 2);
    assert.equal(recordGroup.children.length, 2);
    const current = recordGroup.children.find(child => child.speciesId === "pine");
    const retiring = recordGroup.children.find(child => child.speciesId === "oak");
    assert.ok(current);
    assert.ok(retiring);
    assert.deepEqual(current.position.toArray(), root.toArray());
    assert.deepEqual(retiring.position.toArray(), root.toArray());
    assert.ok(current.scene.scale.x > 0 && current.scene.scale.x < 1);
    assert.ok(retiring.scene.scale.x > 0 && retiring.scene.scale.x < 1);
    assert.equal(renderer.runtime.transitions, 1);

    // A provider revision for the same species follows the same crossfade and
    // keeps the canonical record/slot instead of rebuilding the whole group.
    updateRenderer(renderer, [record], config, [pineB], ["pine"], 0.05);
    assert.equal(renderer.children[0], recordGroup);
    assert.equal(createdTreeCount, 3);
    assert.equal(recordGroup.children.length, 2);
    assert.equal(renderer.runtime.instances, 1);

    updateRenderer(renderer, [record], config, [pineB], ["pine"], 0.1);
    updateRenderer(renderer, [record], config, [pineB], ["pine"], 0.1);
    assert.equal(recordGroup.children.length, 1);
    assert.equal(renderer.runtime.transitions, 0);
    assert.ok(renderer.runtime.pooled_models <= config.island_surface.max_instances);

    config.island_surface.enabled = false;
    updateRenderer(renderer, [record], config, [], []);
    assert.equal(renderer.runtime.records, 0);
    assert.equal(renderer.runtime.pooled_models, 0);
    assert.equal(renderer.children.length, 0);
});

test("Far -> Preload сохраняет старые деревья до renderFade 0, новый preload только demands", () => {
    createdTreeCount = 0;
    const renderer = new IslandTreeRenderer();
    const config = makeTreeConfig();
    const model = makeModel("oak", "oak-a");
    const far = { ...makeRecord("far-old"), tier: "far" };

    updateRenderer(renderer, [far], config, [model], ["oak"]);
    const recordGroup = renderer.children[0];
    const tree = recordGroup.children[0];
    assert.equal(createdTreeCount, 1);
    assert.equal(renderer.runtime.instances, 1);

    const demoted = {
        ...far,
        tier: "preload",
        hasMesh: false,
        renderFade: 0.6,
    };
    const preloadOnly = {
        ...makeRecord("preload-new"),
        cellX: 9,
        tier: "preload",
        hasMesh: false,
        renderFade: 0,
        visible: false,
        frustumVisible: false,
    };
    updateRenderer(renderer, [demoted, preloadOnly], config, [model], ["oak"]);
    assert.equal(renderer.children[0], recordGroup);
    assert.equal(createdTreeCount, 1);
    assert.equal(renderer.runtime.records, 1);
    assert.equal(renderer.runtime.instances, 1);
    assert.equal(renderer.runtime.preload_requests, 2);
    assert.ok(Math.abs(tree.scene.scale.x - 0.6) < 1e-6);
    assert.deepEqual(renderer.getDemandedSpeciesIds(), ["oak"]);

    updateRenderer(renderer, [{ ...demoted, renderFade: 0, visible: false }, preloadOnly], config, [model], ["oak"]);
    assert.equal(createdTreeCount, 1);
    assert.equal(renderer.runtime.records, 0);
    assert.equal(renderer.children.length, 0);
    assert.equal(renderer.runtime.pooled_models, 1);

    config.enabled = false;
    updateRenderer(renderer, [preloadOnly], config, [model], ["oak"]);
    assert.equal(renderer.runtime.pooled_models, 0);
});

test("неретейнящийся Far сохраняет деревья до общего outgoing fade", () => {
    const renderer = new IslandTreeRenderer();
    const config = makeTreeConfig();
    const model = makeModel("oak", "oak-a");
    const far = { ...makeRecord("far-outgoing"), tier: "far" };

    updateRenderer(renderer, [far], config, [model], ["oak"]);
    const recordGroup = renderer.children[0];
    const tree = recordGroup.children[0];

    const outgoing = { ...far, retained: false, renderFade: 0.4 };
    updateRenderer(renderer, [outgoing], config, [model], ["oak"]);
    assert.equal(renderer.children[0], recordGroup);
    assert.equal(renderer.runtime.records, 1);
    assert.ok(Math.abs(tree.scene.scale.x - 0.4) < 1e-6);

    updateRenderer(renderer, [{ ...outgoing, renderFade: 0, visible: false }], config, [model], ["oak"]);
    assert.equal(renderer.runtime.records, 0);
    assert.equal(renderer.children.length, 0);
    renderer.dispose();
});

test("empty provider keeps canonical candidate slots without cloning", () => {
    const record = makeRecord();
    const candidates = createIslandTreeCandidates(record, 8, 2, 0.18, [], 731, () => 1);
    assert.equal(candidates.length, 8);
    assert.ok(candidates.every(candidate => candidate.speciesId === ""));
    assert.equal(resolveIslandTreeCandidateSpecies(record, 0, [], 731), null);
});
