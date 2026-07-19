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

const { Group, PerspectiveCamera } = require("three");
const { DebugGizmoHost } = require("../DebugGizmoHost.ts");
const { DebugGizmoStage } = require("../DebugGizmoStage.ts");

function makeCamera() {
    const camera = new PerspectiveCamera();
    camera.position.set(0, 0, 5);
    camera.updateMatrixWorld(true);
    return camera;
}

function vectorSetMeta(ownerId = "owner_a") {
    return {
        ownerId,
        items: [{
            key: "force",
            kind: "vector",
            space: "WORLD",
            anchor: { kind: "owner_origin" },
            unit: "world_units_per_s",
            color: "#ff0000",
            cost: "free",
        }],
    };
}

function makeProvider(ownerId, overrides = {}) {
    const state = { enabled: true, snapshotCalls: 0 };
    const provider = {
        setMeta: vectorSetMeta(ownerId),
        isEnabled: () => state.enabled,
        getSnapshot: () => {
            state.snapshotCalls++;
            return {
                ownerId,
                origin: { x: 0, y: 0, z: 0 },
                yaw: 0,
                data: [{
                    key: "force",
                    visible: true,
                    datum: { kind: "vector", value: { x: 1, y: 0, z: 0 }, progress: 1 },
                }],
            };
        },
        ...overrides,
    };
    return { provider, state };
}

test("host: register/unregister/dispose управляют пулом и сценой", () => {
    const scene = new Group();
    const host = new DebugGizmoHost(scene);
    const camera = makeCamera();

    assert.ok(scene.children.includes(host.stage), "host сам добавляет stage на сцену");

    const { provider } = makeProvider("owner_a");
    host.registerProvider(provider);
    host.update(camera);
    assert.equal(host.stage.visible, true, "зарегистрированный включённый провайдер рисуется");
    assert.equal(host.stage.children.length, 1);

    host.unregisterProvider("owner_a");
    assert.equal(host.stage.children.length, 0, "unregister освобождает примитивы владельца");
    host.update(camera);
    assert.equal(host.stage.visible, false);

    host.registerProvider(provider);
    host.update(camera);
    assert.equal(host.stage.visible, true, "повторная регистрация работает");

    host.dispose();
    assert.equal(scene.children.includes(host.stage), false, "dispose снимает stage со сцены");
    assert.equal(host.stage.children.length, 0);
});

test("host: один stage на host, повторные update не плодят stage", () => {
    const scene = new Group();
    const host = new DebugGizmoHost(scene);
    const camera = makeCamera();
    const stage = host.stage;

    const { provider } = makeProvider("owner_a");
    host.registerProvider(provider);
    for (let i = 0; i < 3; i++) host.update(camera);
    host.registerProvider(makeProvider("owner_b").provider);
    host.update(camera);

    assert.equal(host.stage, stage, "stage создаётся один раз");
    const stages = scene.children.filter((child) => child instanceof DebugGizmoStage);
    assert.equal(stages.length, 1, "на сцене ровно один stage host-а");
});

test("host: собираются только включённые снапшоты; D Off не опрашивается", () => {
    const scene = new Group();
    const host = new DebugGizmoHost(scene);
    const camera = makeCamera();

    const enabled = makeProvider("owner_a");
    const disabled = makeProvider("owner_b");
    disabled.state.enabled = false;
    const emptySnapshot = makeProvider("owner_c", { getSnapshot: () => null });
    host.registerProvider(enabled.provider);
    host.registerProvider(disabled.provider);
    host.registerProvider(emptySnapshot.provider);

    const frames = [];
    host.stage.update = (frame) => frames.push({ count: frame.snapshots.length });

    host.update(camera);
    assert.equal(frames[0].count, 1, "в кадр попадает только живой снапшот включённого провайдера");
    assert.equal(enabled.state.snapshotCalls, 1);
    assert.equal(disabled.state.snapshotCalls, 0, "выключенный провайдер не опрашивается вовсе");

    disabled.state.enabled = true;
    host.update(camera);
    assert.equal(frames[1].count, 2, "включение провайдера добавляет его снапшот");
    assert.equal(disabled.state.snapshotCalls, 1);
});

test("host: камера и lineScale/vec_scale передаются без выбора камеры внутри host", () => {
    const scene = new Group();
    const style = { line_w: 3, vec_scale: 0.5 };
    const host = new DebugGizmoHost(scene, { getDebugDrawStyle: () => style });
    const cameraA = makeCamera();
    const cameraB = makeCamera();

    const frames = [];
    host.stage.update = (frame) => frames.push({
        camera: frame.camera,
        lineScale: frame.lineScale,
        vectorScale: frame.vectorScale,
    });

    host.update(cameraA);
    assert.equal(frames[0].camera, cameraA, "host передаёт тот же инстанс камеры");
    assert.equal(frames[0].lineScale, 3, "line_w из Base DebugDraw");
    assert.equal(frames[0].vectorScale, 0.5, "vec_scale из Base DebugDraw");

    host.update(cameraB);
    assert.equal(frames[1].camera, cameraB, "смена активной камеры проходит насквозь");

    style.vec_scale = 0;
    host.update(cameraA);
    assert.equal(frames[2].vectorScale, 0, "vec_scale=0 не подменяется единицей");

    const bareHost = new DebugGizmoHost(new Group());
    const bareFrames = [];
    bareHost.stage.update = (frame) => bareFrames.push({ lineScale: frame.lineScale, vectorScale: frame.vectorScale });
    bareHost.update(cameraA);
    assert.equal(bareFrames[0].lineScale, 1, "без источника стиля line_w=1");
    assert.equal(bareFrames[0].vectorScale, 1, "без источника стиля vec_scale=1");
});

test("host: beginFrame опрашивает провайдера один раз на кадр при любом числе render pass", () => {
    const scene = new Group();
    const host = new DebugGizmoHost(scene);
    const cameraMain = makeCamera();
    const cameraPreview = makeCamera();

    const { provider, state } = makeProvider("owner_a");
    host.registerProvider(provider);

    host.beginFrame();
    host.prepareRender(cameraMain);
    host.prepareRender(cameraPreview);
    assert.equal(state.snapshotCalls, 1, "два render pass — один вызов getSnapshot");
    assert.equal(host.stage.visible, true, "preview pass рисует из cached snapshot");

    host.beginFrame();
    host.prepareRender(cameraMain);
    assert.equal(state.snapshotCalls, 2, "следующий кадр опрашивает заново");

    host.update(cameraMain);
    assert.equal(state.snapshotCalls, 3, "update = beginFrame + prepareRender");

    host.dispose();
});

test("host: две камеры получают две подготовки stage из одного снапшота", () => {
    const scene = new Group();
    const host = new DebugGizmoHost(scene);

    // Основная камера смотрит на -Z (right = +X), preview развёрнута на 180° (right = -X).
    const cameraMain = makeCamera();
    const cameraPreview = new PerspectiveCamera();
    cameraPreview.position.set(0, 0, -5);
    cameraPreview.lookAt(0, 0, 0);
    cameraPreview.updateMatrixWorld(true);

    const state = { snapshotCalls: 0 };
    host.registerProvider({
        setMeta: {
            ownerId: "owner_a",
            items: [{
                key: "speed_k",
                kind: "scalar",
                space: "CAMERA_BILLBOARD",
                anchor: { kind: "screen_stack", slot: 0 },
                unit: "world_units_per_s",
                color: "#00ffcc",
                cost: "cheap",
            }],
        },
        isEnabled: () => true,
        getSnapshot: () => {
            state.snapshotCalls++;
            return {
                ownerId: "owner_a",
                origin: { x: 0, y: 0, z: 0 },
                yaw: 0,
                data: [{
                    key: "speed_k",
                    visible: true,
                    datum: { kind: "scalar", current: 5, range: { min: 0, max: 10 } },
                }],
            };
        },
    });

    host.beginFrame();
    host.prepareRender(cameraMain);
    const bar = host.stage.children[0];
    const mainX = bar.position.x;
    assert.ok(mainX > 0.01, "стек шкал уходит вправо от основной камеры (+X)");

    host.prepareRender(cameraPreview);
    const previewX = bar.position.x;
    assert.ok(previewX < -0.01, "preview-камера перепроецирует стек в свой right (-X)");
    assert.ok(Math.abs(Math.abs(previewX) - Math.abs(mainX)) < 0.000001, "та же раскладка, другой базис");
    assert.equal(state.snapshotCalls, 1, "обе подготовки построены из одного снапшота");

    host.dispose();
});

test("host: пустой host не обходит providers и stage pool", () => {
    const scene = new Group();
    const host = new DebugGizmoHost(scene);
    const camera = makeCamera();

    let hidePasses = 0;
    host.stage._hideAllEntries = () => hidePasses++;

    for (let i = 0; i < 3; i++) {
        host.beginFrame();
        host.prepareRender(camera);
    }
    assert.equal(hidePasses, 0, "без провайдеров пул не обходится ни разу");
    assert.equal(host.stage.visible, false);

    host.dispose();
});

test("host: повторная регистрация ownerId заменяет провайдера", () => {
    const scene = new Group();
    const host = new DebugGizmoHost(scene);
    const camera = makeCamera();

    const first = makeProvider("owner_a");
    const second = makeProvider("owner_a");
    host.registerProvider(first.provider);
    host.registerProvider(second.provider);

    host.update(camera);
    assert.equal(first.state.snapshotCalls, 0, "заменённый провайдер не опрашивается");
    assert.equal(second.state.snapshotCalls, 1, "активен последний зарегистрированный");
    assert.equal(host.stage.children.length, 1, "пул не дублируется");

    host.dispose();
});
