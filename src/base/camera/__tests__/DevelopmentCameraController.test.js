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

const { PerspectiveCamera, Vector3 } = require("three");
const { DevelopmentCameraController } = require("../DevelopmentCameraController.ts");

test("development observer переносит camera и orbit target одним actor delta", () => {
    const controller = new DevelopmentCameraController();
    const camera = new PerspectiveCamera();
    camera.position.set(0, 2, 5);
    const target = new Vector3(0, 1, 0);
    const anchor = new Vector3(0, 1, 0);
    const actor = {
        getAnchor: (out) => {
            out.copy(anchor);
            return true;
        },
        handoffToGameplay: () => true,
    };

    controller.setMode(true, true, actor, camera, target);
    assert.equal(controller.focusActor(target, actor), true);

    anchor.set(2, 3, -1);
    controller.updateFollow(camera, target, actor, true);

    assert.deepEqual(camera.position.toArray(), [2, 4, 4]);
    assert.deepEqual(target.toArray(), [2, 3, -1]);
    assert.deepEqual(camera.position.clone().sub(target).toArray(), [0, 1, 5]);

    controller.setMode(false, false, actor, camera, target);
    anchor.set(10, 10, 10);
    controller.updateFollow(camera, target, actor, true);
    assert.deepEqual(camera.position.toArray(), [2, 4, 4]);
    assert.deepEqual(target.toArray(), [2, 3, -1]);
});
