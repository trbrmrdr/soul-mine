const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const test = require("node:test");
const ts = require("typescript");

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

const { Vector3 } = require("three");
const { createHeroMotionDefaultConfig, normalizeHeroMotionConfigInPlace } = require("../HeroMotionConfig.ts");
const { updateHorizontalMotionState } = require("../HeroForceStage.ts");

function makeConf() {
    const conf = createHeroMotionDefaultConfig();
    normalizeHeroMotionConfigInPlace(conf);
    return conf;
}

function makeState(vx, vz, ix = 0, iz = 0) {
    return {
        moveVelocity: new Vector3(vx, 0, vz),
        inertiaVelocity: new Vector3(ix, 0, iz),
        appliedMoveVelocity: new Vector3(),
        effectiveMoveVelocity: new Vector3(),
        agilityK: 0,
        agilityMul: 1,
    };
}

const zero = new Vector3();

test("world physics off: без input собственная скорость и инерция сохраняются", () => {
    const conf = makeConf();
    conf.field.world_physics_enabled = false;
    const state = makeState(0.3, 0.1, 0.05, 0);
    for (let i = 0; i < 120; i++) {
        updateHorizontalMotionState(conf, zero, zero, zero, 1 / 60, state);
    }
    assert.ok(Math.abs(state.moveVelocity.x - 0.3) < 1e-9, `moveVelocity.x упала: ${state.moveVelocity.x}`);
    assert.ok(Math.abs(state.moveVelocity.z - 0.1) < 1e-9, `moveVelocity.z упала: ${state.moveVelocity.z}`);
    assert.ok(Math.abs(state.inertiaVelocity.x - 0.05) < 1e-9, `inertia.x распалась: ${state.inertiaVelocity.x}`);
});

test("world physics on: без input скорость и инерция гасятся как раньше", () => {
    const conf = makeConf();
    conf.field.world_physics_enabled = true;
    const state = makeState(0.3, 0, 0.05, 0);
    for (let i = 0; i < 120; i++) {
        updateHorizontalMotionState(conf, zero, zero, zero, 1 / 60, state);
    }
    assert.ok(state.moveVelocity.x < 0.01, `moveVelocity.x не погасла: ${state.moveVelocity.x}`);
    assert.ok(state.inertiaVelocity.x < 0.01, `inertia.x не распалась: ${state.inertiaVelocity.x}`);
});

test("world physics off: активный input по-прежнему меняет вектор", () => {
    const conf = makeConf();
    conf.field.world_physics_enabled = false;
    conf.motion.agility.enabled = false;
    const state = makeState(0.3, 0);
    const desired = new Vector3(0, 0, 0.3);
    for (let i = 0; i < 240; i++) {
        updateHorizontalMotionState(conf, desired, zero, zero, 1 / 60, state);
    }
    assert.ok(Math.abs(state.moveVelocity.z - 0.3) < 0.01, `не довернулась к desired: ${state.moveVelocity.z}`);
    assert.ok(Math.abs(state.moveVelocity.x) < 0.01, `не ушла старая ось: ${state.moveVelocity.x}`);
});

test("agility: на большой скорости отклик направления медленнее, чем на малой", () => {
    const conf = makeConf();
    conf.motion.agility.enabled = true;
    conf.motion.agility.speed_range = { min: 0.1, max: 0.3 };
    conf.motion.agility.response_mul = { min: 0.5, max: 3 };

    const turnAfterStep = (speed) => {
        const state = makeState(speed, 0);
        const desired = new Vector3(0, 0, speed);
        updateHorizontalMotionState(conf, desired, zero, zero, 1 / 60, state);
        return state.moveVelocity.z / speed;
    };

    const slowTurn = turnAfterStep(0.1);
    const fastTurn = turnAfterStep(0.35);
    assert.ok(slowTurn > fastTurn * 1.5, `agility не работает: slow=${slowTurn}, fast=${fastTurn}`);

    const state = makeState(0.35, 0);
    updateHorizontalMotionState(conf, new Vector3(0, 0, 0.35), zero, zero, 1 / 60, state);
    assert.ok(state.agilityK > 0.99, `agilityK на max скорости: ${state.agilityK}`);
    assert.ok(Math.abs(state.agilityMul - 3) < 0.01, `agilityMul на max скорости: ${state.agilityMul}`);
});

test("agility disabled: множитель равен 1", () => {
    const conf = makeConf();
    conf.motion.agility.enabled = false;
    const state = makeState(0.35, 0);
    updateHorizontalMotionState(conf, new Vector3(0, 0, 0.35), zero, zero, 1 / 60, state);
    assert.equal(state.agilityMul, 1);
    assert.equal(state.agilityK, 0);
});
