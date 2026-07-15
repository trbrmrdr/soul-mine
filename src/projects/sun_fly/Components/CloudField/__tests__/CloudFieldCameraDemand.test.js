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

const { PerspectiveCamera } = require("three");
const {
    CLOUD_FIELD_CAMERA_DEMAND_RELEASE_MS,
    CloudFieldCameraDemand,
    shouldRenderCloudFieldUpperLayer,
} = require("../CloudFieldCameraDemand.ts");

function createCamera() {
    const camera = new PerspectiveCamera(60, 1, 0.1, 100);
    camera.position.set(0, 0, 0);
    camera.lookAt(0, 0, -1);
    camera.updateProjectionMatrix();
    camera.updateWorldMatrix(true, false);
    return camera;
}

function aabb(minX, minY, minZ, maxX, maxY, maxZ, paddingXZ = 0, paddingY = 0) {
    return { minX, minY, minZ, maxX, maxY, maxZ, paddingXZ, paddingY };
}

test("Upper и Island проверяются двумя независимыми AABB", () => {
    const demand = new CloudFieldCameraDemand();
    const camera = createCamera();
    const state = demand.syncRenderDemand({
        upper: aabb(-1, -1, -8, 1, 1, -4),
        island: aabb(-1, -1, 4, 1, 1, 8),
    }, camera, 0);

    assert.equal(state.upperFrustumVisible, true);
    assert.equal(state.islandFrustumVisible, false);
    assert.equal(state.renderUpper, true);
    assert.equal(state.renderIsland, false);
    assert.equal(state.renderClouds, true);
    assert.equal(state.skipCloudMarch, false);
});

test("padding расширяет volume до входа исходного AABB в кадр", () => {
    const camera = createCamera();
    const outside = aabb(6.1, -0.2, -10.2, 6.3, 0.2, -9.8);
    const padded = { ...outside, paddingXZ: 1 };

    const withoutPadding = new CloudFieldCameraDemand().syncRenderDemand({
        upper: outside,
        island: null,
    }, camera, 0);
    const withPadding = new CloudFieldCameraDemand().syncRenderDemand({
        upper: padded,
        island: null,
    }, camera, 0);

    assert.equal(withoutPadding.renderUpper, false);
    assert.equal(withPadding.renderUpper, true);
});

test("камера внутри cloud volume сохраняет demand независимо от направления", () => {
    const demand = new CloudFieldCameraDemand();
    const camera = createCamera();
    camera.lookAt(0, 0, -1);

    const state = demand.syncRenderDemand({
        upper: aabb(-1, -1, 0, 1, 1, 2),
        island: null,
    }, camera, 0);

    assert.equal(demand.upperBounds.containsPoint(camera.position), true);
    assert.equal(state.upperFrustumVisible, true);
    assert.equal(state.renderUpper, true);
});

test("включение немедленное, выключение ждёт 150 ms", () => {
    const demand = new CloudFieldCameraDemand();
    const camera = createCamera();
    const bounds = {
        upper: aabb(-1, -1, -8, 1, 1, -4),
        island: null,
    };

    assert.equal(demand.syncRenderDemand(bounds, camera, 0).renderUpper, true);

    camera.lookAt(0, 0, 1);
    camera.updateWorldMatrix(true, false);
    assert.equal(demand.syncCamera(camera, 10).upperFrustumVisible, false);
    assert.equal(demand.state.renderUpper, true);
    assert.equal(
        demand.syncCamera(camera, 10 + CLOUD_FIELD_CAMERA_DEMAND_RELEASE_MS - 1).renderUpper,
        true,
    );
    assert.equal(
        demand.syncCamera(camera, 10 + CLOUD_FIELD_CAMERA_DEMAND_RELEASE_MS).renderUpper,
        false,
    );

    camera.lookAt(0, 0, -1);
    camera.updateWorldMatrix(true, false);
    assert.equal(demand.syncCamera(camera, 161).renderUpper, true);
});

test("выключенный interval снимается сразу, без задержки", () => {
    const demand = new CloudFieldCameraDemand();
    const camera = createCamera();
    demand.syncRenderDemand({
        upper: aabb(-1, -1, -8, 1, 1, -4),
        island: null,
    }, camera, 0);

    const state = demand.syncBounds({ upper: null, island: null });
    assert.equal(state.renderUpper, false);
    assert.equal(state.renderClouds, false);
    assert.equal(state.skipCloudMarch, true);
});

test("ошибочный активный bounds работает fail-open", () => {
    const demand = new CloudFieldCameraDemand();
    const state = demand.syncRenderDemand({
        upper: aabb(Number.NaN, -1, -8, 1, 1, -4),
        island: null,
    }, createCamera(), 0);

    assert.equal(state.upperActive, true);
    assert.equal(state.upperBoundsValid, false);
    assert.equal(state.renderUpper, true);
    assert.equal(state.skipCloudMarch, false);
});

test("snapshot и Three scratch-объекты переиспользуются между кадрами", () => {
    const demand = new CloudFieldCameraDemand();
    const camera = createCamera();
    const state = demand.state;
    const upperBounds = demand.upperBounds;
    const islandBounds = demand.islandBounds;
    const bounds = {
        upper: aabb(-1, -1, -8, 1, 1, -4),
        island: aabb(-2, -4, -12, 2, -2, -6),
    };

    for (let frame = 0; frame < 5; frame++) {
        assert.strictEqual(demand.syncRenderDemand(bounds, camera, frame * 16), state);
        assert.strictEqual(demand.upperBounds, upperBounds);
        assert.strictEqual(demand.islandBounds, islandBounds);
    }
});

test("выключение Island experiment всегда возвращает Upper", () => {
    assert.equal(shouldRenderCloudFieldUpperLayer(false, "island_only"), true);
    assert.equal(shouldRenderCloudFieldUpperLayer(true, "island_only"), false);
    assert.equal(shouldRenderCloudFieldUpperLayer(true, "upper_island"), true);
});
