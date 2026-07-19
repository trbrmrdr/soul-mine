const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const ts = require("typescript");
const { Vector3 } = require("three");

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

const { createHeroCameraConfigDefaults } = require("../HeroCameraConfig.ts");
const { HeroCameraSpringRig } = require("../HeroCameraSpringRig.ts");

test("operator collision snap сохраняет Focus Spring и убирает подземное состояние камеры", () => {
    const conf = createHeroCameraConfigDefaults();
    const rig = new HeroCameraSpringRig(conf);
    const focus = new Vector3(0, 0.5, 0);
    const undergroundOperator = new Vector3(2, -0.4, 0);
    const safeOperator = new Vector3(2, 0.03, 0);

    rig.snap(focus, undergroundOperator);
    rig.snapOperator(safeOperator);

    assert.deepEqual(rig.focusPoint.toArray(), focus.toArray());
    assert.deepEqual(rig.focusTarget.toArray(), focus.toArray());
    assert.deepEqual(rig.operatorPoint.toArray(), safeOperator.toArray());
    assert.deepEqual(rig.operatorTarget.toArray(), safeOperator.toArray());
    assert.equal(rig.debug.operator_lag, 0);
    assert.equal(rig.debug.operator_speed, 0);
});
