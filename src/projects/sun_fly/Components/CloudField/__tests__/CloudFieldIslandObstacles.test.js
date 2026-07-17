const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const test = require("node:test");
const ts = require("typescript");
const { Vector2 } = require("three");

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
    projectCloudFieldIslandObstacle,
    selectNearestCloudFieldIslandObstacles,
} = require("../CloudFieldIslandObstacles.ts");
const { createIslandFieldConfig } = require("../../IslandField/IslandFieldConfig.ts");
const { createCloudFieldStateConfig } = require("../CloudFieldStateConfig.ts");
const {
    createIslandFieldRecordShape,
    getIslandFieldSurfaceBounds,
} = require("../../IslandField/IslandFieldGenerator.ts");

function createRecord(overrides = {}) {
    const config = createIslandFieldConfig();
    const shape = createIslandFieldRecordShape(0, 0, 0, config);
    return {
        key: "0:0:0",
        cellX: 0,
        cellY: 0,
        cellZ: 0,
        tier: "near",
        localX: 0,
        localY: 0,
        localZ: 0,
        shape,
        hasMesh: false,
        frustumVisible: false,
        visible: false,
        triangles: 0,
        geometryBytes: 0,
        renderFade: 0.65,
        renderScale: 0.5,
        lodProgress: 1,
        retained: false,
        ...overrides,
    };
}

function createProjection(overrides = {}) {
    return {
        fieldCenterX: 0,
        fieldCenterZ: 0,
        stateCenterX: 0,
        stateCenterZ: 0,
        stateHalfWorld: 100,
        rootWorldY: 0,
        verticalBottom: -100,
        verticalTop: 100,
        cellSize: 2,
        ...overrides,
    };
}

test("Cloud obstacle живёт по production fade без mesh/frustum allocation", () => {
    const record = createRecord({ hasMesh: false, frustumVisible: false, retained: false });
    const obstacle = projectCloudFieldIslandObstacle(record, createProjection());
    const bounds = { radiusX: 0, radiusZ: 0, top: 0, bottom: 0 };
    getIslandFieldSurfaceBounds(record.shape, 2, bounds);

    assert.ok(obstacle);
    assert.equal(obstacle.fade, 0.65);
    assert.equal(obstacle.radiusX, bounds.radiusX * 0.5);
    assert.equal(obstacle.radiusZ, bounds.radiusZ * 0.5);
});

test("outgoing Preload живёт до fade=0, новый Preload obstacle не создаёт", () => {
    const outgoingPreload = projectCloudFieldIslandObstacle(
        createRecord({ tier: "preload", renderFade: 0.65 }),
        createProjection(),
    );
    assert.ok(outgoingPreload);
    assert.equal(outgoingPreload.tierPriority, 3);
    assert.equal(
        projectCloudFieldIslandObstacle(
            createRecord({ tier: "preload", renderFade: 0 }),
            createProjection(),
        ),
        null,
    );
    assert.equal(
        projectCloudFieldIslandObstacle(
            createRecord({ renderFade: 0 }),
            createProjection(),
        ),
        null,
    );
    assert.ok(projectCloudFieldIslandObstacle(
        createRecord({ renderFade: 0.00001, retained: false }),
        createProjection(),
    ));
});

test("vertical reject использует canonical spire bounds и renderScale", () => {
    const config = createIslandFieldConfig();
    config.generation.island_type = "spire";
    config.shape.edge_depth_cells = 0.4;
    config.shape.core_depth_cells = 4;
    const shape = createIslandFieldRecordShape(0, 0, 0, config);
    const record = createRecord({ shape, renderScale: 0.5 });
    const bounds = { radiusX: 0, radiusZ: 0, top: 0, bottom: 0 };
    getIslandFieldSurfaceBounds(shape, 2, bounds);
    const scaledBottom = bounds.bottom * 0.5;

    assert.ok(projectCloudFieldIslandObstacle(record, createProjection({
        verticalBottom: scaledBottom - 0.01,
        verticalTop: scaledBottom + 0.01,
    })));
    assert.equal(projectCloudFieldIslandObstacle(record, createProjection({
        verticalBottom: scaledBottom - 1,
        verticalTop: scaledBottom - 0.01,
    })), null);
});

test("state-window reject учитывает поворот canonical footprint", () => {
    const base = createRecord({ renderScale: 1 });
    const shape = {
        ...base.shape,
        radiusXCells: 5,
        radiusZCells: 1,
        boundaryIrregularity: 0,
        rotation: Math.PI * 0.5,
    };
    const record = { ...base, shape };

    assert.equal(projectCloudFieldIslandObstacle(record, createProjection({
        cellSize: 1,
        stateHalfWorld: 10,
        fieldCenterX: 11.1,
    })), null);
    assert.ok(projectCloudFieldIslandObstacle(record, createProjection({
        cellSize: 1,
        stateHalfWorld: 10,
        fieldCenterZ: 14.9,
    })));
    assert.ok(projectCloudFieldIslandObstacle(record, createProjection({
        cellSize: 1,
        stateHalfWorld: 10,
        fieldCenterX: 12.9,
        flowPadding: 2,
    })));
});

test("selection берёт действительно ближайшие records, а tier служит tie-break", () => {
    const candidate = (recordKey, tierPriority, distanceSq, centerX) => ({
        recordKey,
        tierPriority,
        distanceSq,
        centerX,
        centerZ: 0,
        radiusX: 1,
        radiusZ: 1,
        axisX: 1,
        axisZ: 0,
        fade: 1,
    });
    const selected = selectNearestCloudFieldIslandObstacles([
        candidate("near-far-away", 0, 100, 100),
        candidate("far-nearby", 2, 1, 1),
        candidate("mid-nearby", 1, 4, 2),
    ], 2);
    assert.deepEqual(selected.map(item => item.centerX), [1, 2]);

    const tied = selectNearestCloudFieldIslandObstacles([
        candidate("far", 2, 9, 2),
        candidate("near", 0, 9, 0),
    ], 2);
    assert.deepEqual(tied.map(item => item.centerX), [0, 2]);
});

test("live obstacle uniforms не сбрасывают накопленный State Field", () => {
    const originalLoad = Module._load;
    Module._load = function(request, parent, isMain) {
        if (request === "three/examples/jsm/postprocessing/Pass") {
            return {
                FullScreenQuad: class {
                    render() {}
                    dispose() {}
                },
            };
        }
        return originalLoad.call(this, request, parent, isMain);
    };
    let CloudFieldState;
    try {
        ({ CloudFieldState } = require("../CloudFieldState.ts"));
    } finally {
        Module._load = originalLoad;
    }

    const config = createCloudFieldStateConfig();
    config.enabled = true;
    const input = {
        config,
        time: 1,
        centerField: new Vector2(),
        worldSize: 128,
        windDirection: new Vector2(1, 0),
        windSpeed: 1,
        frequency: 0.03,
        coverage: 0.4,
        openSky: 0.5,
        seed: 7,
        islandObstacleSourceActive: false,
    };
    const state = new CloudFieldState();
    state.sync(input);
    state._hasPrevious = true;
    state._lastUpdateTime = 1;
    state.updateCount = 3;

    config.island_obstacle_limit = 2;
    config.island_obstacle_padding = 1.1;
    config.island_obstacle_strength = 0.35;
    state.sync({ ...input, time: 2 });
    assert.equal(state._hasPrevious, true);
    assert.equal(state._lastUpdateTime, 1);
    assert.equal(state.updateCount, 3);

    config.island_obstacles_enabled = true;
    state.sync({ ...input, time: 3, islandObstacleSourceActive: true });
    assert.equal(state._hasPrevious, false);
    assert.equal(state._lastUpdateTime, null);
    assert.equal(state.updateCount, 0);

    state._hasPrevious = true;
    state._lastUpdateTime = 3;
    state.updateCount = 1;
    state.sync({ ...input, time: 4, islandObstacleSourceActive: false });
    assert.equal(state._hasPrevious, false);
    assert.equal(state._lastUpdateTime, null);
    assert.equal(state.updateCount, 0);
    state.dispose();
});
