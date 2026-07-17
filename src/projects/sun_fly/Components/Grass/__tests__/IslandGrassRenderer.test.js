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
    allocateIslandGrassBudget,
    IslandGrassRenderer,
} = require("../IslandGrassRenderer.ts");
const {
    sampleIslandFieldSurface,
} = require("../../IslandField/IslandFieldGenerator.ts");

const request = (key, band, requested, layoutKey = `${band}-layout`, visible = true) => ({
    key,
    band,
    visible,
    requested,
    layoutKey,
});

const existing = (key, band, allocation, layoutKey = `${band}-layout`) => ({
    key,
    band,
    allocation,
    layoutKey,
});

test("Island grass streaming сохраняет allocations и новый Near вытесняет только Far", () => {
    const allocations = allocateIslandGrassBudget([
        request("near-old", "near", 20),
        request("near-new", "near", 10),
        request("mid-old", "mid", 30),
        request("far-old", "far", 50),
    ], [
        existing("near-old", "near", 20),
        existing("mid-old", "mid", 30),
        existing("far-old", "far", 50),
    ], 100);

    assert.equal(allocations.get("near-old"), 20);
    assert.equal(allocations.get("near-new"), 10);
    assert.equal(allocations.get("mid-old"), 30);
    assert.equal(allocations.get("far-old"), 40);
});

test("Island grass новый Mid не меняет Near и вытесняет только Far", () => {
    const allocations = allocateIslandGrassBudget([
        request("near-old", "near", 30),
        request("mid-old", "mid", 30),
        request("mid-new", "mid", 20),
        request("far-old", "far", 40),
    ], [
        existing("near-old", "near", 30),
        existing("mid-old", "mid", 30),
        existing("far-old", "far", 40),
    ], 100);

    assert.equal(allocations.get("near-old"), 30);
    assert.equal(allocations.get("mid-old"), 30);
    assert.equal(allocations.get("mid-new"), 20);
    assert.equal(allocations.get("far-old"), 20);
});

test("Island grass новый Far не перераспределяет заполненный Far budget", () => {
    const allocations = allocateIslandGrassBudget([
        request("near-old", "near", 30),
        request("mid-old", "mid", 30),
        request("far-old", "far", 40),
        request("far-new", "far", 20),
    ], [
        existing("near-old", "near", 30),
        existing("mid-old", "mid", 30),
        existing("far-old", "far", 40),
    ], 100);

    assert.equal(allocations.get("near-old"), 30);
    assert.equal(allocations.get("mid-old"), 30);
    assert.equal(allocations.get("far-old"), 40);
    assert.equal(allocations.get("far-new"), 0);
});

test("Island grass освобождённый budget расширяет существующую запись без общего scale", () => {
    const allocations = allocateIslandGrassBudget([
        request("near-old", "near", 30),
        request("far-old", "far", 70),
    ], [
        existing("near-old", "near", 30),
        existing("far-old", "far", 40),
    ], 100);

    assert.equal(allocations.get("near-old"), 30);
    assert.equal(allocations.get("far-old"), 70);
});

test("Island grass видимый fresh record вытесняет prepared offscreen в том же band", () => {
    const allocations = allocateIslandGrassBudget([
        request("near-offscreen", "near", 60, "near-layout", false),
        request("near-visible", "near", 60, "near-layout", true),
    ], [
        existing("near-offscreen", "near", 60),
    ], 60);

    assert.equal(allocations.get("near-visible"), 60);
    assert.equal(allocations.get("near-offscreen"), 0);
});

const makeRecord = (key = "2:1:-3") => ({
    key,
    cellX: 2,
    cellY: 1,
    cellZ: -3,
    tier: "near",
    localX: 0,
    localY: 0,
    localZ: 0,
    hasMesh: true,
    frustumVisible: true,
    visible: true,
    triangles: 0,
    geometryBytes: 0,
    renderFade: 0.63,
    renderScale: 0.91,
    lodProgress: 1,
    retained: true,
    shape: {
        offsetXCells: 0,
        offsetYCells: 0,
        offsetZCells: 0,
        radiusXCells: 1.8,
        radiusZCells: 1.1,
        rotation: 0.73,
        topReliefCells: 0.45,
        edgeDepthCells: 0.4,
        coreDepthCells: 0.9,
        undersidePower: 1.4,
        boundaryIrregularity: 0.28,
        boundarySmoothness: 0.62,
        contourSegments: 32,
        phaseA: 0.4,
        phaseB: 1.3,
        detailPhase: 2.1,
        islandType: "balanced",
    },
});

test("Island grass polar-area roots всегда набирают count и сохраняют LOD prefix", () => {
    const renderer = new IslandGrassRenderer({
        uniforms: {},
        vertexShader: "void main(){gl_Position=vec4(0.0);}",
        fragmentShader: "void main(){gl_FragColor=vec4(1.0);}",
    });
    renderer._syncBladeGeometries(0.08, 0.7);
    const record = makeRecord();
    const far = renderer._createGeometry(record, "far", 64, 2, 0.45);
    const near = renderer._createGeometry(record, "near", 128, 2, 0.45);
    const farOffsets = far.getAttribute("offset").array;
    const nearOffsets = near.getAttribute("offset").array;

    assert.equal(far.instanceCount, 64);
    assert.equal(near.instanceCount, 128);
    assert.deepEqual(
        Array.from(nearOffsets.slice(0, farOffsets.length)),
        Array.from(farOffsets),
    );

    const sampled = { radial: 0, inside: false, top: 0, bottom: 0, sideDistance: 0 };
    for (let index = 0; index < near.instanceCount; index++) {
        const offset = index * 3;
        sampleIslandFieldSurface(
            nearOffsets[offset],
            nearOffsets[offset + 2],
            record.shape,
            2,
            sampled,
        );
        assert.equal(sampled.inside, true);
        assert.ok(sampled.radial <= 0.55001);
        assert.ok(Math.abs(sampled.top - nearOffsets[offset + 1]) < 1e-5);
    }

    far.dispose();
    near.dispose();
    renderer.dispose();
});

test("Island grass наследует shell LOD crossfade без второго таймера", () => {
    const renderer = new IslandGrassRenderer({
        uniforms: {},
        vertexShader: "void main(){gl_Position=vec4(0.0);}",
        fragmentShader: "void main(){gl_FragColor=vec4(1.0);}",
    });
    let record = makeRecord("lod-record");
    const islandField = {
        config: { enabled: true },
        getCellSize: () => 2,
        getWorldRootPosition: out => out.set(0, 0, 0),
        forEachRecord: visitor => visitor(record),
    };
    const input = {
        islandField,
        camera: null,
        config: { enabled: true, density_scale: 0.2, edge_inset: 0.1, max_instances: 50 },
        nearPerChunk: 100,
        midPerChunk: 100,
        farPerChunk: 100,
        bladeW: 0.08,
        bladeH: 0.7,
    };
    renderer.update(input);
    const nearEntry = renderer._entries.get(record.key);
    assert.ok(nearEntry);
    assert.equal(nearEntry.outgoingMesh, null);

    record = { ...record, tier: "mid", lodProgress: 0.25 };
    renderer.update(input);
    const midEntry = renderer._entries.get(record.key);
    assert.ok(midEntry?.outgoingMesh);
    assert.notStrictEqual(midEntry.mesh, nearEntry.mesh);
    assert.strictEqual(midEntry.outgoingMesh, nearEntry.mesh);
    assert.ok(Math.abs(midEntry.mesh.userData.islandGrassFade - record.renderFade * 0.25) < 1e-9);
    assert.ok(Math.abs(midEntry.outgoingMesh.userData.islandGrassFade - record.renderFade * 0.75) < 1e-9);
    assert.ok(renderer.monitors.instances <= input.config.max_instances);
    assert.equal(renderer.monitors.resident_instances, 100);
    assert.equal(midEntry.mesh.geometry.instanceCount, 50);
    assert.equal(midEntry.outgoingMesh.geometry.instanceCount, 50);

    record = { ...record, lodProgress: 1 };
    renderer.update(input);
    const settledEntry = renderer._entries.get(record.key);
    assert.equal(settledEntry.outgoingMesh, null);
    assert.ok(Math.abs(settledEntry.mesh.userData.islandGrassFade - record.renderFade) < 1e-9);
    renderer.dispose();
});

test("Island grass detach shared blade attributes before entry disposal", () => {
    const renderer = new IslandGrassRenderer({
        uniforms: {},
        vertexShader: "void main(){gl_Position=vec4(0.0);}",
        fragmentShader: "void main(){gl_FragColor=vec4(1.0);}",
    });
    renderer._syncBladeGeometries(0.08, 0.7);
    const first = renderer._createEntry(makeRecord("first"), "far", 8, 2, 0.1, "far-layout");
    const second = renderer._createEntry(makeRecord("second"), "far", 8, 2, 0.1, "far-layout");
    const sharedPosition = second.mesh.geometry.getAttribute("position");

    assert.strictEqual(first.mesh.geometry.getAttribute("position"), sharedPosition);
    renderer._removeEntry(first);
    assert.equal(first.mesh.geometry.getAttribute("position"), undefined);
    assert.strictEqual(second.mesh.geometry.getAttribute("position"), sharedPosition);
    assert.ok(second.mesh.geometry.getIndex());

    renderer._removeEntry(second);
    renderer.dispose();
});
