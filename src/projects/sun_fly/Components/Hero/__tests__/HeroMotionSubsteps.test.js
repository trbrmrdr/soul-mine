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

const {
    planHeroMotionSubsteps,
    resolveArcadeRidePhiAfterCorrection,
    resolveHeroStepSurfaceSupport,
} = require("../HeroMotionSubsteps.ts");

test("planner безопасно нормализует нулевые и невалидные входы", () => {
    const plan = planHeroMotionSubsteps({
        delta: Number.NaN,
        relativeSpeed: -10,
        sampleSpacing: Number.NaN,
    });

    assert.equal(plan.steps, 1);
    assert.equal(plan.stepDelta, 0);
    assert.equal(plan.relativeTravel, 0);
    assert.equal(plan.saturated, false);
    assert.ok(Number.isFinite(plan.maxStepDistance));
});

test("planner масштабирует текущий Boost по времени и пройденной сетке", () => {
    const relativeSpeed = 2.952 * 10.5;
    const sampleSpacing = 5 / 8;

    const at60 = planHeroMotionSubsteps({ delta: 1 / 60, relativeSpeed, sampleSpacing });
    const at30 = planHeroMotionSubsteps({ delta: 1 / 30, relativeSpeed, sampleSpacing });
    const hitch = planHeroMotionSubsteps({ delta: 0.1, relativeSpeed, sampleSpacing });

    assert.equal(at60.steps, 2);
    assert.equal(at30.steps, 4);
    assert.equal(hitch.steps, 10);
    assert.equal(at60.maxStepDistance, 0.3125);
});

test("planner сохраняет всё frame-time даже при защитном cap", () => {
    const plan = planHeroMotionSubsteps({
        delta: 0.1,
        relativeSpeed: 1000,
        sampleSpacing: 0.625,
        maxSubsteps: 12,
    });

    assert.equal(plan.steps, 12);
    assert.equal(plan.saturated, true);
    assert.ok(plan.requestedSteps > plan.steps);
    assert.ok(Math.abs(plan.stepDelta * plan.steps - 0.1) < 1e-12);
    assert.ok(Math.abs(plan.stepTravel * plan.steps - 100) < 1e-10);
});

test("planner ограничивает tab-resume hitch безопасным simulation budget", () => {
    const plan = planHeroMotionSubsteps({
        delta: 1,
        relativeSpeed: 30.996,
        sampleSpacing: 0.625,
    });

    assert.equal(plan.simulatedDelta, 0.1);
    assert.ok(Math.abs(plan.stepDelta * plan.steps - 0.1) < 1e-12);
    assert.equal(plan.steps, 10);
});

test("planner не добавляет шаг на точной spatial-границе", () => {
    const plan = planHeroMotionSubsteps({
        delta: 0.01,
        relativeSpeed: 62.5,
        sampleSpacing: 0.625,
    });

    assert.equal(plan.relativeTravel, 0.625);
    assert.equal(plan.spatialSteps, 2);
    assert.equal(plan.steps, 2);
});

test("time-критерий работает даже без движения", () => {
    const plan = planHeroMotionSubsteps({
        delta: 0.1,
        relativeSpeed: 0,
        sampleSpacing: 0.625,
    });

    assert.equal(plan.timeSteps, 6);
    assert.equal(plan.spatialSteps, 1);
    assert.equal(plan.steps, 6);
});

test("fresh surface support снимает stale grounded над ушедшей поверхностью", () => {
    const base = {
        previousGrounded: true,
        launchContactLocked: false,
        phi: 0.2,
        fieldH: 2,
        nearH: 2,
        boundaryK: 1,
        passThroughK: 0,
        softDepth: 0,
        restSpeed: 0.1,
        verticalVelocity: 0,
        surfaceVerticalSpeed: 0,
        stepDelta: 1 / 60,
    };

    assert.equal(resolveHeroStepSurfaceSupport(base), false);
    assert.equal(resolveHeroStepSurfaceSupport({ ...base, phi: -0.2 }), true);
    assert.equal(resolveHeroStepSurfaceSupport({ ...base, phi: 0, launchContactLocked: true }), false);
});

test("fresh landing требует тихую скорость относительно поверхности", () => {
    const base = {
        previousGrounded: false,
        launchContactLocked: false,
        phi: 0.005,
        fieldH: 2,
        nearH: 2,
        boundaryK: 1,
        passThroughK: 0,
        softDepth: 0,
        restSpeed: 0.1,
        verticalVelocity: -0.5,
        surfaceVerticalSpeed: -0.5,
        stepDelta: 1 / 60,
    };

    assert.equal(resolveHeroStepSurfaceSupport(base), true);
    assert.equal(resolveHeroStepSurfaceSupport({ ...base, verticalVelocity: -1 }), false);
});

test("grounded carry не отпадает от pre-integration phi на быстром спуске", () => {
    const stepDelta = 1 / 60;
    const surfaceVerticalSpeed = -3;
    const rawPhiBeforeCarry = -surfaceVerticalSpeed * stepDelta;
    const base = {
        previousGrounded: true,
        launchContactLocked: false,
        phi: rawPhiBeforeCarry,
        fieldH: 2,
        nearH: 2,
        boundaryK: 1,
        passThroughK: 0,
        softDepth: 0,
        restSpeed: 0.1,
        verticalVelocity: surfaceVerticalSpeed,
        surfaceVerticalSpeed,
        stepDelta,
    };

    assert.equal(resolveHeroStepSurfaceSupport(base), true);
    assert.equal(resolveHeroStepSurfaceSupport({ ...base, surfaceVerticalSpeed: 0 }), false);
});

test("penetration correction не оставляет Arcade ride target внутри непроходимой границы", () => {
    const base = {
        ridePhi: -0.2,
        correctionDepth: 0.1,
        boundaryK: 1,
        passThroughK: 0,
        softDepth: 0,
        fieldH: 2,
    };

    assert.equal(resolveArcadeRidePhiAfterCorrection(base), 0);
    assert.equal(resolveArcadeRidePhiAfterCorrection({ ...base, softDepth: 0.05 }), -0.05);
    assert.equal(resolveArcadeRidePhiAfterCorrection({ ...base, correctionDepth: 0 }), -0.2);
});
