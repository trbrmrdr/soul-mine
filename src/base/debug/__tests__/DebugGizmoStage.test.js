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
    DebugGizmoStage,
    resolveDebugGizmoCurve4,
    resolveDebugGizmoFill,
} = require("../DebugGizmoStage.ts");
const { createDebugGizmoChannelSource } = require("../DebugGizmoAuto.ts");
const { CURVE_PRESETS, evalCurve } = require("../../tweakpane/MotionCurve.ts");

function assertClose(actual, expected, message, epsilon = 0.000001) {
    assert.ok(Math.abs(actual - expected) <= epsilon, `${message}: ${actual} != ${expected}`);
}

function makeCamera() {
    const camera = new PerspectiveCamera();
    camera.position.set(0, 0, 5);
    camera.updateMatrixWorld(true);
    return camera;
}

function vectorMeta(extra = {}) {
    return {
        key: "force",
        kind: "vector",
        space: "WORLD",
        anchor: { kind: "owner_origin" },
        unit: "world_units_per_s",
        color: "#ff0000",
        cost: "free",
        ...extra,
    };
}

function makeSnapshot(data, overrides = {}) {
    return {
        ownerId: "test_owner",
        origin: { x: 1, y: 2, z: 3 },
        yaw: 0,
        data,
        ...overrides,
    };
}

function vectorDatum(x, y, z) {
    return { key: "force", visible: true, datum: { kind: "vector", value: { x, y, z }, progress: 1 } };
}

test("stage: пул по стабильному key переиспользует примитив", () => {
    const stage = new DebugGizmoStage();
    const camera = makeCamera();
    stage.registerSet({ ownerId: "test_owner", items: [vectorMeta()] });

    stage.update({ snapshots: [makeSnapshot([vectorDatum(1, 0, 0)])], camera });
    assert.equal(stage.visible, true, "stage видим при живом датуме");
    assert.equal(stage.children.length, 1, "создан один примитив");
    const arrow = stage.children[0];
    assert.equal(arrow.visible, true);

    stage.update({ snapshots: [makeSnapshot([vectorDatum(0, 2, 0)])], camera });
    assert.equal(stage.children.length, 1, "второй кадр не создаёт новый примитив");
    assert.equal(stage.children[0], arrow, "тот же инстанс из пула");

    stage.dispose();
});

test("stage: отсутствие снапшота владельца скрывает без update (D Off)", () => {
    const stage = new DebugGizmoStage();
    const camera = makeCamera();
    stage.registerSet({ ownerId: "test_owner", items: [vectorMeta()] });

    stage.update({ snapshots: [makeSnapshot([vectorDatum(1, 0, 0)])], camera });
    const arrow = stage.children[0];
    const frozenX = arrow.position.x;

    stage.update({ snapshots: [], camera });
    assert.equal(stage.visible, false, "пустой кадр гасит stage");
    assert.equal(arrow.visible, false, "примитив скрыт");
    assertClose(arrow.position.x, frozenX, "позиция не обновлялась");

    stage.dispose();
});

test("stage: выключенный канал прекращает update датума", () => {
    const stage = new DebugGizmoStage();
    const camera = makeCamera();
    const channelModel = { show_force: true };
    stage.registerSet(
        { ownerId: "test_owner", items: [vectorMeta({ channelKey: "show_force" })] },
        createDebugGizmoChannelSource(channelModel),
    );

    stage.update({ snapshots: [makeSnapshot([vectorDatum(1, 0, 0)])], camera });
    const arrow = stage.children[0];
    assert.equal(arrow.visible, true);
    const beforeX = arrow.position.x;

    channelModel.show_force = false;
    stage.update({
        snapshots: [makeSnapshot([vectorDatum(1, 0, 0)], { origin: { x: 50, y: 0, z: 0 } })],
        camera,
    });
    assert.equal(arrow.visible, false, "канал Off скрывает");
    assertClose(arrow.position.x, beforeX, "канал Off не обновляет transform");
    assert.equal(stage.visible, false, "единственный датум выключен");

    channelModel.show_force = true;
    stage.update({
        snapshots: [makeSnapshot([vectorDatum(1, 0, 0)], { origin: { x: 50, y: 0, z: 0 } })],
        camera,
    });
    assert.equal(arrow.visible, true, "канал On восстанавливает без пересоздания");
    assertClose(arrow.position.x, 50, "transform снова обновляется");
    assert.equal(stage.children.length, 1);

    stage.dispose();
});

test("stage: снапшот visible=false и несовпадение kind скрывают датум", () => {
    const stage = new DebugGizmoStage();
    const camera = makeCamera();
    stage.registerSet({ ownerId: "test_owner", items: [vectorMeta()] });

    stage.update({
        snapshots: [makeSnapshot([
            { key: "force", visible: false, datum: { kind: "vector", value: { x: 1, y: 0, z: 0 } } },
        ])],
        camera,
    });
    assert.equal(stage.visible, false, "visible=false скрывает");

    stage.update({
        snapshots: [makeSnapshot([
            { key: "force", visible: true, datum: { kind: "scalar", current: 1 } },
        ])],
        camera,
    });
    assert.equal(stage.visible, false, "kind датума обязан совпадать с metadata");

    stage.dispose();
});

test("stage: MAP_2D объявляется, но не рисуется stage-ом", () => {
    const stage = new DebugGizmoStage();
    const camera = makeCamera();
    stage.registerSet({
        ownerId: "test_owner",
        items: [vectorMeta({ key: "map_layer", space: "MAP_2D", kind: "point", anchor: { kind: "map_uv" } })],
    });

    stage.update({
        snapshots: [makeSnapshot([
            { key: "map_layer", visible: true, datum: { kind: "point", position: { x: 0.5, y: 0.5, z: 0 } } },
        ])],
        camera,
    });
    assert.equal(stage.children.length, 0, "для MAP_2D примитив не создаётся");
    assert.equal(stage.visible, false);

    stage.dispose();
});

test("stage: X/Y/Z-разложение рисует только ненулевые компоненты", () => {
    const stage = new DebugGizmoStage();
    const camera = makeCamera();
    stage.registerSet({ ownerId: "test_owner", items: [vectorMeta({ axisDecomposition: "world" })] });

    stage.update({ snapshots: [makeSnapshot([vectorDatum(1, 2, 0)])], camera });
    assert.equal(stage.children.length, 4, "основная стрелка + три компонентные");
    const [main, ax, ay, az] = stage.children;
    assert.equal(main.visible, true);
    assert.equal(ax.visible, true, "X-компонента есть");
    assert.equal(ay.visible, true, "Y-компонента есть");
    assert.equal(az.visible, false, "нулевая Z-компонента скрыта");

    stage.update({ snapshots: [makeSnapshot([vectorDatum(1, 2, 0)])], camera, axisDecomposition: false });
    assert.equal(ax.visible, false, "frame-флаг подавляет разложение");
    assert.equal(main.visible, true, "основная стрелка остаётся");

    stage.dispose();
});

test("stage: scalar без диапазона не визуализируется, с диапазоном рисует шкалу", () => {
    const stage = new DebugGizmoStage();
    const camera = makeCamera();
    stage.registerSet({
        ownerId: "test_owner",
        items: [
            {
                key: "speed_k",
                kind: "scalar",
                space: "CAMERA_BILLBOARD",
                anchor: { kind: "screen_stack", slot: 0 },
                unit: "world_units_per_s",
                color: "#00ffcc",
                cost: "cheap",
            },
        ],
    });

    stage.update({
        snapshots: [makeSnapshot([
            { key: "speed_k", visible: true, datum: { kind: "scalar", current: 5 } },
        ])],
        camera,
    });
    assert.equal(stage.visible, false, "число без range/семантики скрыто");
    assert.equal(stage.children.length, 0, "примитив не создан впустую");

    stage.update({
        snapshots: [makeSnapshot([
            {
                key: "speed_k",
                visible: true,
                datum: { kind: "scalar", current: 5, range: { min: 0, max: 10 }, ticks: [2.5] },
            },
        ])],
        camera,
    });
    assert.equal(stage.visible, true, "с диапазоном шкала рисуется");
    assert.equal(stage.children.length, 1);

    stage.dispose();
});

test("stage: CHUNK_LOCAL bounds требует chunkBasis из снапшота", () => {
    const stage = new DebugGizmoStage();
    const camera = makeCamera();
    stage.registerSet({
        ownerId: "test_owner",
        items: [
            {
                key: "cell",
                kind: "bounds",
                space: "CHUNK_LOCAL",
                anchor: { kind: "chunk_cell" },
                unit: "world_units",
                color: "#ffaa00",
                cost: "cheap",
            },
        ],
    });
    const boundsDatum = {
        key: "cell",
        visible: true,
        datum: {
            kind: "bounds",
            center: { x: 2, y: 0, z: 0 },
            extents: { x: 0.5, y: 0.5, z: 0.5 },
            shape: "box",
        },
    };

    stage.update({ snapshots: [makeSnapshot([boundsDatum])], camera });
    assert.equal(stage.visible, false, "без chunkBasis клетка честно скрыта");

    stage.update({
        snapshots: [makeSnapshot([boundsDatum], {
            chunkBasis: { origin: { x: 10, y: 0, z: 0 }, cellSize: 5 },
        })],
        camera,
    });
    assert.equal(stage.visible, true);
    const wire = stage.children[0];
    assertClose(wire.position.x, 20, "центр клетки: origin + 2 * cellSize");
    assertClose(wire.scale.x, 2.5, "extents масштабированы клеткой");

    stage.dispose();
});

test("stage: path рисует полилинию и frustum по числу точек", () => {
    const stage = new DebugGizmoStage();
    const camera = makeCamera();
    stage.registerSet({
        ownerId: "test_owner",
        items: [
            {
                key: "trace",
                kind: "path",
                space: "WORLD",
                anchor: { kind: "world_point" },
                unit: "world_units",
                color: "#66ccff",
                cost: "cheap",
            },
        ],
    });

    stage.update({
        snapshots: [makeSnapshot([
            {
                key: "trace",
                visible: true,
                datum: {
                    kind: "path",
                    form: "polyline",
                    points: [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 1, y: 1, z: 0 }],
                },
            },
        ])],
        camera,
    });
    assert.equal(stage.visible, true);
    const path = stage.children[0];
    assert.equal(path.children[0].geometry.drawRange.count, 4, "3 точки = 2 сегмента = 4 вершины");

    stage.update({
        snapshots: [makeSnapshot([
            {
                key: "trace",
                visible: true,
                datum: { kind: "path", form: "frustum", points: [{ x: 0, y: 0, z: 0 }] },
            },
        ])],
        camera,
    });
    assert.equal(path.visible, false, "frustum без 8 точек скрыт");

    stage.dispose();
});

test("stage: unregister и dispose освобождают пул", () => {
    const stage = new DebugGizmoStage();
    const camera = makeCamera();
    stage.registerSet({ ownerId: "test_owner", items: [vectorMeta()] });
    stage.update({ snapshots: [makeSnapshot([vectorDatum(1, 0, 0)])], camera });
    assert.equal(stage.children.length, 1);

    stage.unregisterSet("test_owner");
    assert.equal(stage.children.length, 0, "unregister убирает примитивы владельца");

    stage.update({ snapshots: [makeSnapshot([vectorDatum(1, 0, 0)])], camera });
    assert.equal(stage.visible, false, "незарегистрированный владелец игнорируется");

    stage.registerSet({ ownerId: "test_owner", items: [vectorMeta()] });
    stage.update({ snapshots: [makeSnapshot([vectorDatum(1, 0, 0)])], camera });
    assert.equal(stage.children.length, 1, "повторная регистрация снова строит пул");
    stage.dispose();
    assert.equal(stage.children.length, 0, "dispose очищает всё");
});

test("stage: cost=dense не рисуется пообъектным пулом", () => {
    const stage = new DebugGizmoStage();
    const camera = makeCamera();
    stage.registerSet({
        ownerId: "test_owner",
        items: [vectorMeta({ cost: "dense", backendHint: "field_vector_buffer" })],
    });

    stage.update({ snapshots: [makeSnapshot([vectorDatum(1, 0, 0)])], camera });
    assert.equal(stage.children.length, 0, "dense-датум пропущен: его рисует специализированный backend");
    assert.equal(stage.visible, false);

    stage.dispose();
});

test("stage: пустой кадр скрывает пул один раз и дальше не обходит его", () => {
    const stage = new DebugGizmoStage();
    const camera = makeCamera();
    stage.registerSet({ ownerId: "test_owner", items: [vectorMeta()] });

    stage.update({ snapshots: [makeSnapshot([vectorDatum(1, 0, 0)])], camera });
    const arrow = stage.children[0];
    assert.equal(arrow.visible, true);

    stage.update({ snapshots: [], camera });
    assert.equal(arrow.visible, false, "переход active → empty скрывает пул");

    // Маркер обхода: если бы пустой кадр снова прошёл hide-pass, флаг сбросился бы.
    arrow.visible = true;
    stage.update({ snapshots: [], camera });
    assert.equal(arrow.visible, true, "повторный пустой кадр не обходит пул");

    stage.update({ snapshots: [makeSnapshot([vectorDatum(1, 0, 0)])], camera });
    assert.equal(arrow.visible, true, "активный кадр снова обновляет пул");
    stage.update({ snapshots: [], camera });
    assert.equal(arrow.visible, false, "новый переход active → empty снова скрывает");

    stage.dispose();
});

test("stage: vec_scale масштабирует только отображение вектора", () => {
    const stage = new DebugGizmoStage();
    const camera = makeCamera();
    stage.registerSet({ ownerId: "test_owner", items: [vectorMeta()] });

    stage.update({ snapshots: [makeSnapshot([vectorDatum(1, 0, 0)])], camera, vectorScale: 1 });
    const arrow = stage.children[0];
    const head = arrow.children[2];
    const baseHeadY = head.position.y;

    stage.update({ snapshots: [makeSnapshot([vectorDatum(1, 0, 0)])], camera, vectorScale: 2 });
    assertClose(head.position.y - baseHeadY, 1, "длина стрелки удвоена (физический вектор 1)", 0.01);

    stage.update({ snapshots: [makeSnapshot([vectorDatum(1, 0, 0)])], camera, vectorScale: 0 });
    assert.equal(arrow.visible, false, "vec_scale=0 гасит отображение, данные не трогаются");

    stage.dispose();
});

test("stage: цвета осей разложения берутся из BASE_DEBUG_COLORS", () => {
    const { BASE_DEBUG_COLORS } = require("../../BaseDebugColors.ts");
    const stage = new DebugGizmoStage();
    const camera = makeCamera();
    stage.registerSet({ ownerId: "test_owner", items: [vectorMeta({ axisDecomposition: "world" })] });

    stage.update({ snapshots: [makeSnapshot([vectorDatum(1, 2, 3)])], camera });
    const [, ax, ay, az] = stage.children;
    const hex = (arrow) => `#${arrow.children[0].material.color.getHexString()}`;
    assert.equal(hex(ax), BASE_DEBUG_COLORS.worldAxisX.toLowerCase(), "ось X — общий токен");
    assert.equal(hex(ay), BASE_DEBUG_COLORS.worldAxisY.toLowerCase(), "ось Y — общий токен");
    assert.equal(hex(az), BASE_DEBUG_COLORS.worldAxisZ.toLowerCase(), "ось Z — общий токен");

    stage.dispose();
});

test("fill: curve применяется к нормализованной фазе ровно один раз", () => {
    const easeCurve = CURVE_PRESETS.ease_in_out;
    assertClose(resolveDebugGizmoFill(null, 0.37, null), 0.37, "без кривой fill = progress");
    assertClose(resolveDebugGizmoFill(null, 0.37, 0.9), 0.9, "готовый eased побеждает");
    assertClose(
        resolveDebugGizmoFill(easeCurve, 0.37, null),
        evalCurve(easeCurve, 0.37),
        "объявленная кривая применяется stage-ом",
    );
    assertClose(resolveDebugGizmoFill(easeCurve, 2, null), 1, "фаза нормализуется до применения");
});

test("fill: resolveDebugGizmoCurve4 разрешает пресеты и явные кривые", () => {
    const meta = vectorMeta({ curve: { curve: "ease_out" } });
    assert.deepEqual(resolveDebugGizmoCurve4(meta), CURVE_PRESETS.ease_out, "пресет по имени");
    const explicit = vectorMeta({ curve: { curve: [0.2, 0, 0.8, 1] } });
    assert.deepEqual(resolveDebugGizmoCurve4(explicit), [0.2, 0, 0.8, 1], "явный Curve4");
    assert.equal(resolveDebugGizmoCurve4(vectorMeta()), null, "без кривой");
    assert.equal(resolveDebugGizmoCurve4(vectorMeta({ curve: { curve: "custom" } })), null, "custom без кривой");
});
