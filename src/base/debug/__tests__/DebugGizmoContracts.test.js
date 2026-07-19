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

const { Matrix4, PerspectiveCamera, Quaternion, Vector3 } = require("three");
const {
    clampDebug01,
    computePhaseProgress,
    normalizeToDebugRange,
} = require("../DebugGizmoContracts.ts");
const {
    createDebugGizmoCameraBasis,
    resolveDebugGizmoAnchor,
    resolveDebugGizmoDirection,
    resolveDebugGizmoPosition,
    resolveDebugGizmoQuaternion,
    syncDebugGizmoCameraBasis,
} = require("../DebugGizmoSpaceMath.ts");
const {
    createDebugGizmoChannelSource,
    createDebugGizmoLegend,
    resolveDebugGizmoLegendShape,
} = require("../DebugGizmoAuto.ts");

function assertClose(actual, expected, message, epsilon = 0.000001) {
    assert.ok(Math.abs(actual - expected) <= epsilon, `${message}: ${actual} != ${expected}`);
}

function assertVector(vector, x, y, z, message) {
    assertClose(vector.x, x, `${message}.x`);
    assertClose(vector.y, y, `${message}.y`);
    assertClose(vector.z, z, `${message}.z`);
}

function makeCameraBasis() {
    const camera = new PerspectiveCamera();
    camera.position.set(0, 0, 5);
    camera.updateMatrixWorld(true);
    const basis = createDebugGizmoCameraBasis();
    syncDebugGizmoCameraBasis(camera.matrixWorld, basis);
    return basis;
}

function makeSnapshot(overrides = {}) {
    return {
        ownerId: "test_owner",
        origin: { x: 1, y: 2, z: 3 },
        yaw: 0,
        data: [],
        ...overrides,
    };
}

test("computePhaseProgress: единственная нормализация фазы", () => {
    assertClose(computePhaseProgress(0.5, 1), 0.5, "обычная фаза");
    assertClose(computePhaseProgress(2, 1), 1, "clamp сверху");
    assertClose(computePhaseProgress(-1, 1), 0, "clamp снизу");
    assertClose(computePhaseProgress(1, 0), 0, "нулевая длительность без NaN");
    assertClose(computePhaseProgress(1, -2), 0, "отрицательная длительность");
    assertClose(computePhaseProgress(Number.NaN, 1), 0, "NaN elapsed");
});

test("normalizeToDebugRange: нормализация по диапазону", () => {
    assertClose(normalizeToDebugRange(5, { min: 0, max: 10 }), 0.5, "середина");
    assertClose(normalizeToDebugRange(-5, { min: 0, max: 10 }), 0, "clamp снизу");
    assertClose(normalizeToDebugRange(25, { min: 0, max: 10 }), 1, "clamp сверху");
    assertClose(normalizeToDebugRange(3, { min: 3, max: 3 }), 0, "вырожденный диапазон");
    assertClose(clampDebug01(1.5), 1, "clamp01");
});

test("space: WORLD и OWNER_YAW", () => {
    const camera = makeCameraBasis();
    const out = new Vector3();

    const snapshot = makeSnapshot({ yaw: Math.PI / 2 });
    assert.ok(resolveDebugGizmoPosition("WORLD", snapshot, camera, { x: 7, y: 8, z: 9 }, out));
    assertVector(out, 7, 8, 9, "WORLD passthrough");

    // yaw = 90°: локальный +Z (курс) поворачивается в мировой +X.
    assert.ok(resolveDebugGizmoDirection("OWNER_YAW", snapshot, camera, { x: 0, y: 0, z: 1 }, out));
    assertVector(out, 1, 0, 0, "OWNER_YAW направление");

    assert.ok(resolveDebugGizmoPosition("OWNER_YAW", snapshot, camera, { x: 0, y: 0, z: 1 }, out));
    assertVector(out, 2, 2, 3, "OWNER_YAW позиция = origin + повёрнутое значение");
});

test("space: OWNER_LOCAL берёт полную ориентацию", () => {
    const camera = makeCameraBasis();
    const out = new Vector3();
    const orientation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
    const snapshot = makeSnapshot({
        orientation: { x: orientation.x, y: orientation.y, z: orientation.z, w: orientation.w },
    });
    assert.ok(resolveDebugGizmoDirection("OWNER_LOCAL", snapshot, camera, { x: 0, y: 0, z: 1 }, out));
    assertVector(out, 1, 0, 0, "OWNER_LOCAL направление");
});

test("space: CAMERA_BILLBOARD раскладывает по right/up", () => {
    const camera = makeCameraBasis();
    const out = new Vector3();
    const snapshot = makeSnapshot();
    // Камера в (0,0,5) смотрит на -Z: right=+X, up=+Y.
    assert.ok(resolveDebugGizmoPosition("CAMERA_BILLBOARD", snapshot, camera, { x: 2, y: 3, z: 0 }, out));
    assertVector(out, 3, 5, 3, "billboard позиция");
});

test("space: SURFACE_TANGENT строит базис из нормали", () => {
    const camera = makeCameraBasis();
    const out = new Vector3();
    const snapshot = makeSnapshot({
        surfaceNormal: { x: 1, y: 0, z: 0 },
        surfacePoint: { x: 10, y: 20, z: 30 },
    });
    // Локальный +Y (вдоль нормали) уходит в мировой +X.
    assert.ok(resolveDebugGizmoDirection("SURFACE_TANGENT", snapshot, camera, { x: 0, y: 1, z: 0 }, out));
    assertVector(out, 1, 0, 0, "нормаль как локальный up");
    // Позиция отсчитывается от surfacePoint, а не от origin.
    assert.ok(resolveDebugGizmoPosition("SURFACE_TANGENT", snapshot, camera, { x: 0, y: 0, z: 0 }, out));
    assertVector(out, 10, 20, 30, "база = surfacePoint");
});

test("space: CHUNK_LOCAL масштабирует клеткой и честно скрывается без базиса", () => {
    const camera = makeCameraBasis();
    const out = new Vector3();
    const withBasis = makeSnapshot({
        chunkBasis: { origin: { x: 10, y: 0, z: -5 }, cellSize: 5 },
    });
    assert.ok(resolveDebugGizmoPosition("CHUNK_LOCAL", withBasis, camera, { x: 1, y: 2, z: 3 }, out));
    assertVector(out, 15, 10, 10, "позиция клетки");
    assert.ok(resolveDebugGizmoDirection("CHUNK_LOCAL", withBasis, camera, { x: 1, y: 0, z: 0 }, out));
    assertVector(out, 5, 0, 0, "направление в клетках");

    const withoutBasis = makeSnapshot();
    assert.equal(resolveDebugGizmoPosition("CHUNK_LOCAL", withoutBasis, camera, { x: 1, y: 0, z: 0 }, out), false);
    assert.equal(resolveDebugGizmoDirection("CHUNK_LOCAL", withoutBasis, camera, { x: 1, y: 0, z: 0 }, out), false);
});

test("space: MAP_2D не разрешается в сцену", () => {
    const camera = makeCameraBasis();
    const out = new Vector3();
    const quat = new Quaternion();
    const snapshot = makeSnapshot();
    assert.equal(resolveDebugGizmoPosition("MAP_2D", snapshot, camera, { x: 0.5, y: 0.5, z: 0 }, out), false);
    assert.equal(resolveDebugGizmoDirection("MAP_2D", snapshot, camera, { x: 1, y: 0, z: 0 }, out), false);
    assert.equal(resolveDebugGizmoQuaternion("MAP_2D", snapshot, camera, quat), false);
});

test("anchor: owner_origin с offset, world_point, screen_stack, chunk_cell", () => {
    const camera = makeCameraBasis();
    const out = new Vector3();
    const stack = { sideOffset: 0.4, step: 0.05, verticalOffset: -0.15 };

    // offset задаётся в пространстве датума: OWNER_YAW с yaw=90° уводит +Z в +X.
    const snapshot = makeSnapshot({ yaw: Math.PI / 2 });
    assert.ok(resolveDebugGizmoAnchor(
        { kind: "owner_origin", offset: { x: 0, y: 0, z: 1 } },
        "OWNER_YAW", snapshot, camera, stack, out,
    ));
    assertVector(out, 2, 2, 3, "owner_origin + повёрнутый offset");

    assert.ok(resolveDebugGizmoAnchor({ kind: "world_point" }, "WORLD", snapshot, camera, stack, out));
    assertVector(out, 0, 0, 0, "world_point — координаты несёт датум");

    assert.ok(resolveDebugGizmoAnchor({ kind: "screen_stack", slot: 2 }, "CAMERA_BILLBOARD", snapshot, camera, stack, out));
    assertVector(out, 1 + 0.4 + 2 * 0.05, 2 - 0.15, 3, "слот стека");

    assert.equal(resolveDebugGizmoAnchor({ kind: "chunk_cell" }, "CHUNK_LOCAL", snapshot, camera, stack, out), false);
    assert.equal(resolveDebugGizmoAnchor({ kind: "map_uv" }, "MAP_2D", snapshot, camera, stack, out), false);
});

test("auto: формы легенды по kind и явный legendShape", () => {
    const meta = (kind, extra = {}) => ({
        key: `k_${kind}`,
        kind,
        space: "WORLD",
        anchor: { kind: "owner_origin" },
        unit: "world_units",
        color: "#123456",
        cost: "free",
        ...extra,
    });
    assert.equal(resolveDebugGizmoLegendShape(meta("vector")), "line");
    assert.equal(resolveDebugGizmoLegendShape(meta("phase")), "area");
    assert.equal(resolveDebugGizmoLegendShape(meta("point")), "point");
    assert.equal(resolveDebugGizmoLegendShape(meta("bounds")), "volume");
    assert.equal(resolveDebugGizmoLegendShape(meta("path", { legendShape: "frustum" })), "frustum");
});

test("auto: легенда с общим каналом пишет маску владельца", () => {
    const channelModel = { show_force: true };
    let changes = 0;
    const setMeta = {
        ownerId: "test_owner",
        items: [
            {
                key: "force",
                kind: "vector",
                space: "WORLD",
                anchor: { kind: "owner_origin" },
                unit: "world_units_per_s",
                color: "#ff0000",
                cost: "free",
                label: "force",
                description: "вектор силы",
                channelKey: "show_force",
            },
            {
                key: "force_target",
                kind: "vector",
                space: "WORLD",
                anchor: { kind: "owner_origin" },
                unit: "world_units_per_s",
                color: "#00ff00",
                cost: "free",
                channelKey: "show_force",
            },
            {
                key: "no_channel",
                kind: "point",
                space: "WORLD",
                anchor: { kind: "world_point" },
                unit: "world_units",
                color: "#0000ff",
                cost: "free",
            },
        ],
    };
    const legend = createDebugGizmoLegend({ setMeta, channelModel, onChange: () => changes++ });

    assert.equal(legend.length, 3);
    assert.equal(legend[0].id, "force");
    assert.equal(legend[0].shape, "line");
    assert.ok(legend[0].channel, "канал у строки с channelKey");
    assert.equal(legend[0].channel, legend[1].channel, "общий channelKey = общий channel-объект");
    assert.equal(legend[2].channel, undefined, "без channelKey строка некликабельна");

    assert.equal(legend[0].channel.isEnabled(), true);
    legend[0].channel.setEnabled(false);
    assert.equal(channelModel.show_force, false, "маска хранится в config владельца");
    assert.equal(changes, 1, "onChange вызван обычным save-путём");
    assert.equal(legend[1].channel.isEnabled(), false);
});

test("auto: channel source по умолчанию включён", () => {
    const source = createDebugGizmoChannelSource({ off_key: false, on_key: true });
    assert.equal(source.isEnabled("missing_key"), true, "отсутствующий ключ = включён");
    assert.equal(source.isEnabled("off_key"), false);
    assert.equal(source.isEnabled("on_key"), true);
});
