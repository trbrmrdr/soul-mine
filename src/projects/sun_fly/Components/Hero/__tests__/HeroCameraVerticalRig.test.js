const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const test = require("node:test");
const ts = require("typescript");
const { Vector3 } = require("three");

const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function resolveThreeSource(request, parent, isMain, options) {
    const resolvedRequest = request === "three/src/math/MathUtils"
        ? "three/src/math/MathUtils.js"
        : request;
    return resolveFilename.call(this, resolvedRequest, parent, isMain, options);
};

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
const {
    HERO_CAMERA_RIG_MODE_NUM,
    HeroCameraVerticalRig,
} = require("../HeroCameraVerticalRig.ts");

function createMotionState() {
    return {
        selfVelocity: new Vector3(0, 1, 0),
        worldVelocity: new Vector3(),
        totalVelocity: new Vector3(0, -1, 0),
        jumpRawVelocity: 1,
        airLiftSignalVelocity: 0,
        controlledMotionK: 1,
        externalMotionK: 0,
        externalVerticalSpeed: 0,
        surfaceK: 0,
        supportK: 0,
        grounded: false,
        fieldNormal: new Vector3(0, 1, 0),
        externalVelocity: new Vector3(),
        externalLiftAcceleration: 0,
        poseYaw: 0,
        jumpK: 1,
        doubleJumpK: 0,
        jumpMotionK: 1,
        jumpEventId: 1,
        jumpEventAge: 0,
        jumpEventKind: "ground",
        jumpLiftK: 1,
        diveK: 1,
        fallK: 0,
        cameraPitchIntent: 0,
        verticalIntent: -1,
        resolvedVelocity: new Vector3(0, -1, 0),
        resolvedAcceleration: new Vector3(),
        intentVelocity: new Vector3(0, -1, 0),
        intentAppliedK: 1,
        externalResolvedVelocity: new Vector3(),
        surfaceConstrained: false,
        teleported: false,
    };
}

test("явный Dive имеет приоритет над остаточным Lift без return-кадра", () => {
    const conf = createHeroCameraConfigDefaults();
    conf.vertical_rig.enable = true;
    conf.vertical_rig.dive_in_t = 0;
    conf.vertical_rig.dive_lag_t = 1;
    conf.vertical_rig.dive_k = 1;
    conf.vertical_rig.dive_y_max = 2;
    const focusDebug = { rig_mode: 0, ride_k: 0 };
    const rig = new HeroCameraVerticalRig(conf, focusDebug);

    rig.update(
        createMotionState(),
        0.1,
        0,
        0,
        "ACTIVE_VERTICAL",
        { controlled: true, external: false },
    );

    assert.equal(focusDebug.rig_mode, HERO_CAMERA_RIG_MODE_NUM.dive);
    assert.ok(rig.offsetY < 0);
});

test("естественный Fall имеет приоритет над остаточным Lift без return-кадра", () => {
    const conf = createHeroCameraConfigDefaults();
    conf.vertical_rig.enable = true;
    conf.vertical_rig.fall_enable = true;
    conf.vertical_rig.fall_in_t = 0;
    conf.vertical_rig.fall_follow_k = 1;
    conf.vertical_rig.fall_y_max = 2;
    const focusDebug = { rig_mode: 0, ride_k: 0 };
    const rig = new HeroCameraVerticalRig(conf, focusDebug);
    const motionState = createMotionState();
    motionState.diveK = 0;
    motionState.verticalIntent = 0;
    motionState.fallK = 1;

    rig.update(
        motionState,
        0.1,
        0,
        0,
        "ACTIVE_VERTICAL",
        { controlled: true, external: false },
    );

    assert.equal(focusDebug.rig_mode, HERO_CAMERA_RIG_MODE_NUM.fall);
    assert.ok(rig.offsetY < 0);
});
