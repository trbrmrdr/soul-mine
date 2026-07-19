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
const COAST = { hasCommand: false, grounded: false };
const COMMAND = { hasCommand: true, grounded: false };
const GROUND_IDLE = { hasCommand: false, grounded: true };

test("космос-скольжение: в воздухе без команды скорость и инерция сохраняются", () => {
    const conf = makeConf();
    conf.field.world_physics_enabled = false;
    const state = makeState(0.3, 0.1, 0.05, 0);
    for (let i = 0; i < 120; i++) {
        updateHorizontalMotionState(conf, zero, zero, zero, 1 / 60, state, COAST);
    }
    assert.ok(Math.abs(state.moveVelocity.x - 0.3) < 1e-9, `moveVelocity.x упала: ${state.moveVelocity.x}`);
    assert.ok(Math.abs(state.moveVelocity.z - 0.1) < 1e-9, `moveVelocity.z упала: ${state.moveVelocity.z}`);
    assert.ok(Math.abs(state.inertiaVelocity.x - 0.05) < 1e-9, `inertia.x распалась: ${state.inertiaVelocity.x}`);
});

test("космос: команда торможения (нулевой desired при нажатой клавише) гасит скорость", () => {
    const conf = makeConf();
    conf.field.world_physics_enabled = false;
    const state = makeState(0.3, 0, 0.05, 0);
    for (let i = 0; i < 240; i++) {
        updateHorizontalMotionState(conf, zero, zero, zero, 1 / 60, state, COMMAND);
    }
    assert.ok(state.moveVelocity.x < 0.01, `торможение не сработало: ${state.moveVelocity.x}`);
    assert.ok(state.inertiaVelocity.x < 0.01, `inertia не распалась при команде: ${state.inertiaVelocity.x}`);
});

test("reverse brake с нулевым target не меняет знак скорости около остановки", () => {
    const conf = makeConf();
    conf.field.world_physics_enabled = false;
    const state = makeState(0.012, 0.004);
    const initialDirection = state.moveVelocity.clone().normalize();

    for (let i = 0; i < 360; i++) {
        updateHorizontalMotionState(conf, zero, zero, zero, 1 / 60, state, COMMAND);
        assert.ok(
            state.moveVelocity.dot(initialDirection) >= -1e-12,
            `скорость прошла через ноль в обратный курс: ${state.moveVelocity.toArray()}`,
        );
    }

    assert.deepEqual(state.moveVelocity.toArray(), [0, 0, 0]);
});

test("космос: на земле без команды скорость гасится как обычно", () => {
    const conf = makeConf();
    conf.field.world_physics_enabled = false;
    const state = makeState(0.3, 0, 0.05, 0);
    for (let i = 0; i < 240; i++) {
        updateHorizontalMotionState(conf, zero, zero, zero, 1 / 60, state, GROUND_IDLE);
    }
    assert.ok(state.moveVelocity.x < 0.01, `на земле не остановились: ${state.moveVelocity.x}`);
});

test("world physics on: без input скорость и инерция гасятся как раньше", () => {
    const conf = makeConf();
    conf.field.world_physics_enabled = true;
    const state = makeState(0.3, 0, 0.05, 0);
    for (let i = 0; i < 120; i++) {
        updateHorizontalMotionState(conf, zero, zero, zero, 1 / 60, state, COAST);
    }
    assert.ok(state.moveVelocity.x < 0.01, `moveVelocity.x не погасла: ${state.moveVelocity.x}`);
    assert.ok(state.inertiaVelocity.x < 0.01, `inertia.x не распалась: ${state.inertiaVelocity.x}`);
});

test("космос: активный input по-прежнему меняет вектор", () => {
    const conf = makeConf();
    conf.field.world_physics_enabled = false;
    conf.motion.agility.enabled = false;
    const state = makeState(0.3, 0);
    const desired = new Vector3(0, 0, 0.3);
    for (let i = 0; i < 240; i++) {
        updateHorizontalMotionState(conf, desired, zero, zero, 1 / 60, state, COMMAND);
    }
    assert.ok(Math.abs(state.moveVelocity.z - 0.3) < 0.01, `не довернулась к desired: ${state.moveVelocity.z}`);
    assert.ok(Math.abs(state.moveVelocity.x) < 0.01, `не ушла старая ось: ${state.moveVelocity.x}`);
});

test("agility: на большой скорости доворот медленнее, чем на малой", () => {
    const conf = makeConf();
    conf.motion.agility.enabled = true;
    conf.motion.agility.speed_range = { min: 0.1, max: 0.3 };
    conf.motion.agility.response_mul = { min: 0.5, max: 3 };
    normalizeHeroMotionConfigInPlace(conf);

    const turnAfterStep = (speed) => {
        const state = makeState(speed, 0);
        const desired = new Vector3(0, 0, speed);
        updateHorizontalMotionState(conf, desired, zero, zero, 1 / 60, state, COMMAND);
        return state.moveVelocity.z / speed;
    };

    const slowTurn = turnAfterStep(0.1);
    const fastTurn = turnAfterStep(0.35);
    assert.ok(slowTurn > fastTurn * 1.5, `agility не работает: slow=${slowTurn}, fast=${fastTurn}`);

    const state = makeState(0.35, 0);
    updateHorizontalMotionState(conf, new Vector3(0, 0, 0.35), zero, zero, 1 / 60, state, COMMAND);
    assert.ok(state.agilityK > 0.99, `agilityK на max скорости: ${state.agilityK}`);
    assert.ok(Math.abs(state.agilityMul - 3) < 0.01, `agilityMul на max скорости: ${state.agilityMul}`);
});

test("agility не замедляет прямолинейный разгон и торможение", () => {
    const conf = makeConf();
    conf.motion.agility.speed_range = { min: 0.1, max: 0.3 };
    conf.motion.agility.response_mul = { min: 0.5, max: 3 };
    normalizeHeroMotionConfigInPlace(conf);

    const accelStep = (agilityEnabled) => {
        conf.motion.agility.enabled = agilityEnabled;
        const state = makeState(0.35, 0);
        // desired строго вдоль текущего курса: чистый разгон без поворота.
        updateHorizontalMotionState(conf, new Vector3(0.9, 0, 0), zero, zero, 1 / 60, state, COMMAND);
        return state.moveVelocity.x;
    };

    const withAgility = accelStep(true);
    const withoutAgility = accelStep(false);
    assert.ok(
        Math.abs(withAgility - withoutAgility) < 1e-9,
        `agility влияет на прямолинейный разгон: ${withAgility} vs ${withoutAgility}`,
    );
});

test("agility disabled: множитель равен 1", () => {
    const conf = makeConf();
    conf.motion.agility.enabled = false;
    const state = makeState(0.35, 0);
    updateHorizontalMotionState(conf, new Vector3(0, 0, 0.35), zero, zero, 1 / 60, state, COMMAND);
    assert.equal(state.agilityMul, 1);
    assert.equal(state.agilityK, 0);
});

test("нормализация мигрирует непромасштабированное окно agility под cruise-скорости", () => {
    const conf = makeConf();
    conf.motion.cruise.base_speed = 1.393;
    conf.motion.cruise.max_speed = 2.952;
    conf.motion.agility.speed_range = { min: 0.18, max: 0.34 };
    normalizeHeroMotionConfigInPlace(conf);
    assert.ok(Math.abs(conf.motion.agility.speed_range.min - 1.393) < 1e-9, `min: ${conf.motion.agility.speed_range.min}`);
    assert.ok(Math.abs(conf.motion.agility.speed_range.max - 2.952) < 1e-9, `max: ${conf.motion.agility.speed_range.max}`);

    // Пользовательское окно с крупным cruise не трогаем.
    conf.motion.agility.speed_range = { min: 0.5, max: 1.8 };
    normalizeHeroMotionConfigInPlace(conf);
    assert.ok(Math.abs(conf.motion.agility.speed_range.min - 0.5) < 1e-9);
    assert.ok(Math.abs(conf.motion.agility.speed_range.max - 1.8) < 1e-9);

    // Дефолтная связка (малый cruise) остаётся как есть.
    const fresh = makeConf();
    assert.ok(Math.abs(fresh.motion.agility.speed_range.min - 0.18) < 1e-9);
    assert.ok(Math.abs(fresh.motion.agility.speed_range.max - 0.34) < 1e-9);
});
