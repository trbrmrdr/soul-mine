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

const { createHeroMotionDefaultConfig } = require("../HeroMotionConfig.ts");
const { HeroProceduralPose } = require("../HeroProceduralPose.ts");

const CAPABILITIES = ["JUMP_ONLY", "GLIDE", "POWERED_FLIGHT"];

function createArgs(conf, overrides = {}) {
    return {
        conf,
        delta: 1,
        effectiveMoveVelocity: new Vector3(1, 0, 0),
        forwardVelocity: new Vector3(1, 0, 0),
        inputDir: new Vector3(1, 0, 0),
        idleSpeed: 0.18,
        verticalSignal: 1,
        phi: 0.1,
        landHeight: 0.1,
        flightAirTime: 0,
        ...overrides,
    };
}

test("surface pose safety одинаково работает во всех air capability", () => {
    for (const capability of CAPABILITIES) {
        const conf = createHeroMotionDefaultConfig();
        conf.air_capability = capability;
        conf.surface.align_h = 1.1;

        const pose = new HeroProceduralPose();
        const atSurface = pose.update(createArgs(conf));

        assert.equal(atSurface.poseK, 0, `${capability}: pose_k у поверхности`);
        assert.ok(Math.abs(atSurface.pitchTarget) < 1e-12, `${capability}: pitch защищён у поверхности`);
        assert.ok(atSurface.yaw > 0, `${capability}: yaw остаётся свободным`);

        const midway = pose.update(createArgs(conf, {
            phi: 0.6,
            verticalSignal: 0,
            flightAirTime: 1,
        }));
        assert.ok(Math.abs(midway.poseK - 0.5) < 1e-9, `${capability}: pose_k следует высоте`);
    }
});

test("forward pose читает собственную скорость вдоль heading и не меняет вертикальную цель", () => {
    const conf = createHeroMotionDefaultConfig();
    conf.surface.align_h = 0.2;
    conf.animation.forward_pose.speed_range = { min: 0.1, max: 0.5 };
    conf.animation.forward_pose.forward_offset = 0.2;
    conf.animation.forward_pose.pitch = -0.1;
    conf.animation.forward_pose.in_t = 0.001;

    const pose = new HeroProceduralPose();
    const frame = pose.update(createArgs(conf, {
        effectiveMoveVelocity: new Vector3(0, 0, 1),
        forwardVelocity: new Vector3(0, 0, 1),
        inputDir: new Vector3(0, 0, 1),
        verticalSignal: 0,
        phi: 1,
        flightAirTime: 1,
    }));

    assert.ok(frame.forwardK > 0.99);
    assert.ok(Math.abs(frame.forwardOffset - 0.2) < 1e-6);
    assert.ok(Math.abs(frame.forwardPitch + 0.1) < 1e-6);
    assert.equal(frame.pitchTarget, 0);
    assert.ok(Math.abs(frame.pitch + 0.1) < 1e-6);
});

test("forward pose не реагирует на боковую или внешнюю effective-скорость", () => {
    const conf = createHeroMotionDefaultConfig();
    conf.surface.align_h = 0.2;
    conf.animation.forward_pose.speed_range = { min: 0.1, max: 0.5 };
    conf.animation.forward_pose.in_t = 0.001;

    const pose = new HeroProceduralPose();
    const frame = pose.update(createArgs(conf, {
        effectiveMoveVelocity: new Vector3(0, 0, 3),
        forwardVelocity: new Vector3(1, 0, 0),
        inputDir: new Vector3(0, 0, 1),
        verticalSignal: 0,
        phi: 1,
        flightAirTime: 1,
    }));

    assert.equal(frame.forwardK, 0);
    assert.equal(frame.forwardOffset, 0);
});

test("bank activation gate не зависит от air capability", () => {
    for (const capability of CAPABILITIES) {
        const conf = createHeroMotionDefaultConfig();
        conf.air_capability = capability;
        conf.animation.yz_pose.min_speed = 2;
        conf.animation.yz_pose.full_speed = 4;
        conf.animation.yz_pose.min_height = 0.5;
        conf.animation.yz_pose.full_height = 1;
        conf.animation.yz_pose.takeoff_delay = 0.5;
        conf.animation.yz_pose.out_t = 0.001;

        const pose = new HeroProceduralPose();
        const frame = pose.update(createArgs(conf, {
            effectiveMoveVelocity: new Vector3(1, 0, 0),
            phi: 0.25,
            flightAirTime: 0.1,
            verticalSignal: 0,
        }));

        assert.equal(frame.yzSpeedK, 0, `${capability}: speed gate`);
        assert.equal(frame.yzHeightK, 0, `${capability}: height gate`);
        assert.equal(frame.yzTakeoffK, 0, `${capability}: takeoff gate`);
        assert.equal(frame.yzMotionK, 0, `${capability}: итоговый bank gate`);
        assert.ok(frame.yaw > 0, `${capability}: bank gate не блокирует yaw`);
    }
});
