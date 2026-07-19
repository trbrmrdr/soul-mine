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
    applyHeroMotionConfig,
    createHeroMotionDefaultConfig,
    heroUsesArcadeFieldSolver,
    heroUsesSpaceField,
    heroUsesWorldPhysics,
    normalizeHeroMotionConfigInPlace,
} = require("../HeroMotionConfig.ts");
const {
    sampleHeroVerticalForces,
    updateHorizontalMotionState,
} = require("../HeroForceStage.ts");
const { estimateHeroTimeToLanding } = require("../HeroLandingPredictor.ts");

test("Space Field enable сохраняется и старые конфиги мигрируют во включённое состояние", () => {
    const conf = createHeroMotionDefaultConfig();
    assert.equal(conf.field.enabled, true);

    applyHeroMotionConfig(conf, { field: { enabled: false } });
    assert.equal(heroUsesSpaceField(conf), false);
    assert.equal(heroUsesWorldPhysics(conf), false);
    assert.equal(heroUsesArcadeFieldSolver(conf), false);

    applyHeroMotionConfig(conf, { motion: { cruise: { max_speed: 3 } } });
    assert.equal(conf.field.enabled, false);

    delete conf.field.enabled;
    normalizeHeroMotionConfigInPlace(conf);
    assert.equal(conf.field.enabled, true);
});

test("Space Field off обнуляет мировые силы, но не собственный Dive", () => {
    const conf = createHeroMotionDefaultConfig();
    conf.field.enabled = false;
    conf.field.world_physics_enabled = true;
    conf.field.gravity = 12;
    conf.field.drag_k = 4;
    conf.motion.glide.enabled = true;

    const forces = sampleHeroVerticalForces(conf, {
        delta: 0.1,
        grounded: false,
        diveHeld: true,
        flightMotionSpeed: 3,
        verticalVelocity: -1,
        diveHeldTime: 0,
    });

    assert.equal(forces.glideWeight, 0);
    assert.equal(forces.glideAccel, 0);
    assert.equal(forces.dragAccel, 0);
    assert.ok(forces.diveAccel > 0);
    assert.ok(forces.acceleration < 0);
});

test("Space Field off сохраняет self/inertia и не добавляет carrier в effective velocity", () => {
    const conf = createHeroMotionDefaultConfig();
    conf.field.enabled = false;
    conf.field.world_physics_enabled = true;
    const state = {
        moveVelocity: new Vector3(1, 0, 0),
        inertiaVelocity: new Vector3(0.25, 0, 0),
        appliedMoveVelocity: new Vector3(),
        effectiveMoveVelocity: new Vector3(),
    };

    updateHorizontalMotionState(
        conf,
        new Vector3(),
        new Vector3(5, 0, 0),
        new Vector3(0, 0, 3),
        0.1,
        state,
        { hasCommand: false, grounded: false },
        true,
    );

    assert.deepEqual(state.moveVelocity.toArray(), [1, 0, 0]);
    assert.deepEqual(state.inertiaVelocity.toArray(), [0.25, 0, 0]);
    assert.deepEqual(state.appliedMoveVelocity.toArray(), [1.25, 0, 0]);
    assert.deepEqual(state.effectiveMoveVelocity.toArray(), [1.25, 0, 0]);
});

test("Space Field off запрещает surface landing prediction", () => {
    const conf = createHeroMotionDefaultConfig();
    conf.field.enabled = false;

    const estimate = estimateHeroTimeToLanding({
        conf,
        fieldRuntime: {
            target_phi: 0,
            capture_w: 1,
            speed: 2,
            follow_acc: 10,
        },
        heightAboveSurface: 0,
        landHeight: 0.2,
        verticalSpeed: -1,
        verticalTakeoffSignal: false,
        hasHorizontalInput: false,
        horizontalSpeed: 0,
    });

    assert.equal(estimate.time, Infinity);
    assert.equal(estimate.blocked, true);
    assert.equal(estimate.reason, "field_disabled");
});
