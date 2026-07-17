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

const {
    createHeroCamera3DSteeringSample,
    sampleHeroCamera3DSteering,
    writeHeroCamera3DDesiredVelocity,
} = require("../HeroCamera3DSteering.ts");
const {
    applyHeroMotionConfig,
    createHeroMotionDefaultConfig,
    normalizeHeroMotionConfigInPlace,
} = require("../HeroMotionConfig.ts");

const LINEAR = [0, 0, 1, 1];

function close(actual, expected, epsilon = 1e-7) {
    assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} != ${expected}`);
}

function sample(viewPitch, overrides = {}) {
    const conf = {
        neutral_pitch: 0,
        pitch_deadzone: 0,
        flight_pitch_range: { min: -1.4, max: 1.4 },
        pitch_curve: LINEAR,
        ...overrides,
    };
    return sampleHeroCamera3DSteering(
        Math.sin(viewPitch),
        -1.2,
        1.25,
        conf,
        createHeroCamera3DSteeringSample(),
    );
}

test("neutral pitch отделяет ракурс камеры от ровного полёта", () => {
    const result = sample(-0.18, { neutral_pitch: -0.18, pitch_deadzone: 0.04 });

    close(result.viewPitch, -0.18);
    close(result.inputK, 0);
    close(result.flightPitch, 0);
});

test("пределы orbit независимо отображаются во весь flight pitch range", () => {
    const up = sample(1.25);
    const down = sample(-1.2);

    close(up.inputK, 1);
    close(up.flightPitch, 1.4);
    close(down.inputK, -1);
    close(down.flightPitch, -1.4);
});

test("XYZ target сохраняет общую скорость и делит её на horizontal/Y", () => {
    const desired = new Vector3();
    const steering = new Vector3();
    writeHeroCamera3DDesiredVelocity(
        desired,
        steering,
        new Vector3(0, 0, 1),
        new Vector3(-1, 0, 0),
        Math.PI / 3,
        1,
        0,
        2,
        true,
    );

    close(desired.length(), 2);
    close(Math.hypot(desired.x, desired.z), 1);
    close(desired.y, Math.sqrt(3));
});

test("side-only остаётся горизонтальным даже при вертикальном camera pitch", () => {
    const desired = new Vector3();
    writeHeroCamera3DDesiredVelocity(
        desired,
        new Vector3(),
        new Vector3(0, 0, 1),
        new Vector3(-1, 0, 0),
        1.4,
        0,
        1,
        3,
        true,
    );

    close(desired.length(), 3);
    close(desired.y, 0);
    assert.ok(desired.x < 0);
});

test("старые saves остаются на Legacy и сохраняют прежние поля", () => {
    const conf = createHeroMotionDefaultConfig();
    applyHeroMotionConfig(conf, {
        motion: {
            control: {
                mode: "CAMERA_3D",
                vertical_deadzone: 0.31,
                vertical_power: 1.7,
                vertical_t: 0.27,
            },
        },
    });
    normalizeHeroMotionConfigInPlace(conf);

    assert.equal(conf.motion.control.camera_3d_model, "LEGACY");
    assert.equal(conf.motion.control.vertical_deadzone, 0.31);
    assert.equal(conf.motion.control.vertical_power, 1.7);
    assert.equal(conf.motion.control.vertical_t, 0.27);
});

test("Directional включается только явным значением и хранит отдельный config", () => {
    const conf = createHeroMotionDefaultConfig();
    applyHeroMotionConfig(conf, {
        motion: {
            control: {
                camera_3d_model: "DIRECTIONAL",
                directional: {
                    neutral_pitch: -0.2,
                    flight_pitch_range: { min: -1.1, max: 1.3 },
                    response_t: 0.12,
                },
            },
        },
    });
    normalizeHeroMotionConfigInPlace(conf);

    assert.equal(conf.motion.control.camera_3d_model, "DIRECTIONAL");
    assert.equal(conf.motion.control.directional.neutral_pitch, -0.2);
    assert.deepEqual(conf.motion.control.directional.flight_pitch_range, { min: -1.1, max: 1.3 });
    assert.equal(conf.motion.control.directional.response_t, 0.12);
});
