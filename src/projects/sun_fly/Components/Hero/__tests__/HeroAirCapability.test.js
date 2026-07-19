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

const {
    applyHeroMotionConfig,
    createHeroMotionDefaultConfig,
    getHeroArcadeFlowParticipation,
    heroCanGlide,
    heroCanPoweredFlight,
    normalizeHeroMotionConfigInPlace,
} = require("../HeroMotionConfig.ts");
const {
    createHeroVerticalStepResult,
    resolveHeroVerticalAnimationSignal,
    stepVerticalMotion,
    updateJumpImpulseDelta,
} = require("../HeroForceStage.ts");
const {
    estimateHeroTimeToLanding,
} = require("../HeroLandingPredictor.ts");

function step(conf, {
    delta = 0.1,
    speed = 1,
    verticalVelocity = -2,
    diveHeld = false,
} = {}) {
    return stepVerticalMotion(
        conf,
        [],
        delta,
        false,
        diveHeld,
        speed,
        verticalVelocity,
        0,
        createHeroVerticalStepResult(),
    );
}

test("air capability helpers разделяют Jump, Glide и Powered Flight", () => {
    const conf = createHeroMotionDefaultConfig();

    conf.air_capability = "JUMP_ONLY";
    assert.equal(heroCanGlide(conf), false);
    assert.equal(heroCanPoweredFlight(conf), false);
    assert.equal(getHeroArcadeFlowParticipation(conf), "BOUNDARY_ONLY");

    conf.air_capability = "GLIDE";
    assert.equal(heroCanGlide(conf), true);
    assert.equal(heroCanPoweredFlight(conf), false);
    assert.equal(getHeroArcadeFlowParticipation(conf), "BOUNDARY_ONLY");

    conf.air_capability = "POWERED_FLIGHT";
    assert.equal(heroCanGlide(conf), true);
    assert.equal(heroCanPoweredFlight(conf), true);
    assert.equal(getHeroArcadeFlowParticipation(conf), "CAPTURED_FLOW");

    conf.field.controller = "COLLIDER_ONLY";
    assert.equal(getHeroArcadeFlowParticipation(conf), "BOUNDARY_ONLY");

    conf.field.controller = "ARCADE_FLOW";
    conf.field.arcade.capture.enabled = false;
    assert.equal(getHeroArcadeFlowParticipation(conf), "BOUNDARY_ONLY");
});

test("World Physics off оставляет программные вертикальные команды без gravity и passive drag", () => {
    const conf = createHeroMotionDefaultConfig();
    conf.air_capability = "GLIDE";
    conf.field.world_physics_enabled = false;
    conf.field.gravity = 10;
    conf.field.drag_k = 5;
    conf.motion.glide.support_k = 1;
    conf.motion.glide.speed_range.min = 0;
    conf.motion.glide.speed_range.max = 1;

    const result = step(conf, { speed: 1, verticalVelocity: -2 });
    assert.equal(result.glideWeight, 0);
    assert.equal(result.glideAccel, 0);
    assert.equal(result.dragAccel, 0);
    assert.ok(Math.abs(result.verticalVelocity - (-2)) < 1e-12);

    const landing = estimateHeroTimeToLanding({
        conf,
        fieldRuntime: {
            target_phi: 0,
            capture_w: 0,
            speed: 0,
            follow_acc: 0,
        },
        heightAboveSurface: 2,
        landHeight: 0.1,
        verticalSpeed: -2,
        verticalTakeoffSignal: false,
        hasHorizontalInput: false,
        horizontalSpeed: 0,
    });
    assert.equal(landing.source, "space");
    assert.equal(landing.reason, "direct_descent");
    assert.ok(Number.isFinite(landing.time));
});

test("Landing predictor не наследует Arcade capture в Jump Only и Glide", () => {
    const conf = createHeroMotionDefaultConfig();
    conf.field.controller = "ARCADE_FLOW";
    conf.field.gravity = 10;
    conf.field.arcade.capture.support_k = 2;
    conf.field.arcade.layer.hold_k = 1;
    const args = {
        conf,
        fieldRuntime: {
            target_phi: 2,
            capture_w: 1,
            speed: 5,
            follow_acc: 20,
        },
        heightAboveSurface: 2,
        landHeight: 0.1,
        verticalSpeed: 0,
        verticalTakeoffSignal: false,
        hasHorizontalInput: true,
        horizontalSpeed: 5,
    };

    conf.air_capability = "JUMP_ONLY";
    const jumpOnly = estimateHeroTimeToLanding(args);
    assert.equal(jumpOnly.source, "gravity");
    assert.equal(jumpOnly.reason, "falling");
    assert.ok(Number.isFinite(jumpOnly.time));

    conf.air_capability = "GLIDE";
    const glide = estimateHeroTimeToLanding(args);
    assert.equal(glide.source, "gravity");
    assert.ok(Number.isFinite(glide.time));

    conf.air_capability = "POWERED_FLIGHT";
    const powered = estimateHeroTimeToLanding(args);
    assert.equal(powered.source, "arcade_flow");
});

test("legacy can_fly мигрирует без сброса canonical partial apply", () => {
    const enabled = createHeroMotionDefaultConfig();
    applyHeroMotionConfig(enabled, { can_fly: true });
    assert.equal(enabled.air_capability, "POWERED_FLIGHT");

    const disabled = createHeroMotionDefaultConfig();
    applyHeroMotionConfig(disabled, { can_fly: false });
    assert.equal(disabled.air_capability, "JUMP_ONLY");

    const explicit = createHeroMotionDefaultConfig();
    applyHeroMotionConfig(explicit, {
        air_capability: "GLIDE",
        can_fly: true,
    });
    assert.equal(explicit.air_capability, "GLIDE");

    explicit.air_capability = "POWERED_FLIGHT";
    applyHeroMotionConfig(explicit, { landing: { assist_h: 0.7 } });
    assert.equal(explicit.air_capability, "POWERED_FLIGHT");
    assert.equal(explicit.landing.height_range.max, 0.7);
});

test("legacy landing heights мигрируют в один canonical interval", () => {
    const conf = createHeroMotionDefaultConfig();
    applyHeroMotionConfig(conf, {
        animation: {
            land_height: 0.19,
            vertical_pose: { x_ground_h: 0.38 },
        },
        landing: { assist_h: 0.46 },
    });
    normalizeHeroMotionConfigInPlace(conf);

    assert.deepEqual(conf.landing.height_range, { min: 0.19, max: 0.46 });
    assert.equal("land_height" in conf.animation, false);
    assert.equal("x_ground_h" in conf.animation.vertical_pose, false);
    assert.equal("assist_h" in conf.landing, false);

    applyHeroMotionConfig(conf, {
        landing: { height_range: { min: 0.21, max: 0.52 } },
    });
    normalizeHeroMotionConfigInPlace(conf);
    assert.deepEqual(conf.landing.height_range, { min: 0.21, max: 0.52 });
});

test("legacy Flight Support мигрирует только в простую Glide-модель", () => {
    const conf = createHeroMotionDefaultConfig();
    applyHeroMotionConfig(conf, {
        animation: { idle_speed: 0.2 },
        motion: {
            cruise: { max_speed: 3 },
            air_support: {
                enable: false,
                support_k: 0.72,
                hold_t: 0.31,
                speed_min: 0.08,
                speed_full: 0.34,
                post_jump_settle_enable: true,
            },
        },
    });

    assert.equal(conf.motion.glide.support_k, 0.72);
    assert.equal(conf.motion.glide.vertical_damping_t, 0.31);
    assert.deepEqual(conf.motion.glide.speed_range, { min: 0.2, max: 3 });
    assert.equal("air_support" in conf.motion, false);
    assert.equal("enable" in conf.motion.glide, false);
    assert.equal("post_jump_settle_enable" in conf.motion.glide, false);
});

test("legacy Glide range учитывает arcade cruise alias", () => {
    const support = createHeroMotionDefaultConfig();
    applyHeroMotionConfig(support, {
        animation: { idle_speed: 0.2 },
        motion: { air_support: { support_k: 0.7 } },
        field: { arcade: { move: { cruise_speed: 3 } } },
    });
    assert.deepEqual(support.motion.glide.speed_range, { min: 0.2, max: 3 });

    const hover = createHeroMotionDefaultConfig();
    applyHeroMotionConfig(hover, {
        animation: { idle_speed: 0.25 },
        fall: { hover_k: 0.6 },
        field: { arcade: { move: { cruise_speed: 2.5 } } },
    });
    assert.deepEqual(hover.motion.glide.speed_range, { min: 0.25, max: 2.5 });
});

test("normalize Glide сохраняет ссылку interval и приводит границы", () => {
    const conf = createHeroMotionDefaultConfig();
    const speedRange = conf.motion.glide.speed_range;
    speedRange.min = 4;
    speedRange.max = 1;
    conf.motion.glide.support_k = 7;
    conf.motion.glide.vertical_damping_t = 0;

    normalizeHeroMotionConfigInPlace(conf);

    assert.equal(conf.motion.glide.speed_range, speedRange);
    assert.deepEqual(speedRange, { min: 1, max: 4 });
    assert.equal(conf.motion.glide.support_k, 1);
    assert.ok(conf.motion.glide.vertical_damping_t >= 0.01);
});

test("JUMP_ONLY не получает скрытый Glide lift или drag", () => {
    const conf = createHeroMotionDefaultConfig();
    conf.air_capability = "JUMP_ONLY";
    conf.field.gravity = 10;
    conf.field.drag_k = 0;
    conf.motion.glide.support_k = 1;
    conf.motion.glide.speed_range.min = 0;
    conf.motion.glide.speed_range.max = 1;
    conf.motion.glide.vertical_damping_t = 0.1;

    const result = step(conf);
    assert.equal(result.glideWeight, 0);
    assert.equal(result.glideAccel, 0);
    assert.ok(Math.abs(result.verticalVelocity - (-3)) < 1e-9);
});

test("Glide зависит от XZ speed, замедляет падение и не создаёт подъём", () => {
    const conf = createHeroMotionDefaultConfig();
    conf.air_capability = "GLIDE";
    conf.field.gravity = 10;
    conf.field.drag_k = 0;
    conf.motion.glide.support_k = 1;
    conf.motion.glide.speed_range.min = 0.5;
    conf.motion.glide.speed_range.max = 1;
    conf.motion.glide.vertical_damping_t = 0.1;

    const belowRange = step(conf, { speed: 0.25 });
    assert.equal(belowRange.glideWeight, 0);
    assert.ok(Math.abs(belowRange.verticalVelocity - (-3)) < 1e-9);

    const gliding = step(conf, { speed: 1 });
    assert.equal(gliding.glideWeight, 1);
    assert.equal(gliding.verticalVelocity, 0);
    assert.ok(gliding.glideAccel > 0);

    let verticalVelocity = -2;
    for (let i = 0; i < 30; i++) {
        verticalVelocity = step(conf, {
            delta: 1 / 60,
            speed: 1,
            verticalVelocity,
        }).verticalVelocity;
        assert.ok(verticalVelocity <= 0, `frame ${i}: vy=${verticalVelocity}`);
    }
});

test("Glide не демпфирует восходящий импульс, Dive отключает Glide", () => {
    const conf = createHeroMotionDefaultConfig();
    conf.air_capability = "GLIDE";
    conf.field.gravity = 10;
    conf.field.drag_k = 0;
    conf.motion.glide.support_k = 1;
    conf.motion.glide.speed_range.min = 0;
    conf.motion.glide.speed_range.max = 1;
    conf.motion.glide.vertical_damping_t = 0.01;

    const rising = step(conf, { speed: 1, verticalVelocity: 2 });
    assert.equal(rising.glideWeight, 0);
    assert.ok(Math.abs(rising.verticalVelocity - 1) < 1e-9);

    conf.air_capability = "POWERED_FLIGHT";
    const diving = step(conf, { speed: 1, diveHeld: true });
    assert.equal(diving.glideWeight, 0);
    assert.ok(diving.diveAccel > 0);
});

test("естественный сход с поверхности продолжает обычную дугу тела во всех capability", () => {
    const conf = createHeroMotionDefaultConfig();
    conf.field.gravity = 10;
    conf.field.drag_k = 0;
    conf.motion.glide.support_k = 1;
    conf.motion.glide.speed_range.min = 0;
    conf.motion.glide.speed_range.max = 1;

    for (const capability of ["JUMP_ONLY", "GLIDE", "POWERED_FLIGHT"]) {
        conf.air_capability = capability;
        const result = step(conf, {
            delta: 0.1,
            speed: 1,
            verticalVelocity: 2,
        });

        assert.equal(result.glideWeight, 0, capability);
        assert.ok(Math.abs(result.verticalVelocity - 1) < 1e-12, capability);
        assert.ok(Math.abs(result.positionDeltaY - 0.1) < 1e-12, capability);
    }
});

test("Dive немедленно заменяет активную jump-curve", () => {
    const conf = createHeroMotionDefaultConfig();
    conf.air_capability = "POWERED_FLIGHT";
    conf.field.gravity = 0;
    conf.field.drag_k = 0;
    conf.fall.dive_acc = 4;
    conf.fall.dive_t = 0.01;
    const impulses = [{
        amplitude: 1,
        duration: 1,
        elapsed: 0.2,
        curve: [0, 0, 1, 1],
        kind: "ground",
    }];

    const result = stepVerticalMotion(
        conf,
        impulses,
        0.1,
        false,
        true,
        1,
        0,
        0,
        createHeroVerticalStepResult(),
    );

    assert.equal(impulses.length, 0);
    assert.equal(result.jumpLiftVelocity, 0);
    assert.ok(result.verticalVelocity < 0);
    assert.ok(result.positionDeltaY < 0);
});

test("линейный takeoff impulse сохраняет подъём после первого кадра без release-скачка", () => {
    const conf = createHeroMotionDefaultConfig();
    const impulses = [{
        amplitude: 0.6,
        duration: 0.3,
        elapsed: 0,
        curve: [0, 0, 1, 1],
        kind: "start",
    }];
    let totalHeight = 0;

    for (let frame = 0; frame < 3; frame++) {
        const result = updateJumpImpulseDelta(conf, impulses, 0.1);
        totalHeight += result.deltaY;
        assert.ok(result.deltaY > 0.19, `frame ${frame}: deltaY=${result.deltaY}`);
        assert.equal(result.releasedVelocity, 0, `frame ${frame}: release velocity`);
    }

    assert.equal(impulses.length, 0);
    assert.ok(Math.abs(totalHeight - 0.6) < 1e-9, `height=${totalHeight}`);
});

test("вертикальная анимация отличает естественное падение от явного Dive", () => {
    const naturalFall = resolveHeroVerticalAnimationSignal({
        diveHeld: false,
        physicalVelocity: -3,
        diveSignalFloor: 0.5,
        jumpVelocity: 0,
        airLiftVelocity: 0,
        cameraControlActive: false,
        cameraVelocity: 0,
    });
    assert.equal(naturalFall, 0, "гравитация сама не кладёт модель в dive-pose");

    const jump = resolveHeroVerticalAnimationSignal({
        diveHeld: false,
        physicalVelocity: -1,
        diveSignalFloor: 0.5,
        jumpVelocity: 0.7,
        airLiftVelocity: 0,
        cameraControlActive: false,
        cameraVelocity: 0,
    });
    assert.equal(jump, 0.7, "активная jump-curve остаётся владельцем позы");

    const dive = resolveHeroVerticalAnimationSignal({
        diveHeld: true,
        physicalVelocity: 0.4,
        diveSignalFloor: 0.6,
        jumpVelocity: 0.7,
        airLiftVelocity: 0.5,
        cameraControlActive: false,
        cameraVelocity: 0,
    });
    assert.equal(dive, -0.6, "явный Dive сразу заменяет остаток подъёма");
});
