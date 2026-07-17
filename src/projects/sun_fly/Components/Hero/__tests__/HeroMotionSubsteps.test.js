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
    resolveHeroDebugTravelStep,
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

test("Debug Map travel расходует дальнюю drag-цель без туннелирования", () => {
    const step = resolveHeroDebugTravelStep({
        pendingDistance: 57,
        delta: 1 / 30,
        cruiseSpeed: 2.7,
        boostMultiplier: 1.65,
        sampleSpacing: 0.625,
    });

    assert.ok(step > 0);
    assert.ok(step < 57);
    assert.ok(step <= 0.3125 * 12);
});

test("Debug Map travel не перелетает остаток короткой команды", () => {
    assert.equal(resolveHeroDebugTravelStep({
        pendingDistance: 0.02,
        delta: 1 / 60,
        cruiseSpeed: 2.7,
        boostMultiplier: 1.65,
        sampleSpacing: 0.625,
    }), 0.02);
});
