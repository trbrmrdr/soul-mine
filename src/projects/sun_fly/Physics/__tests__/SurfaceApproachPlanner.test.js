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

const {
    getSurfaceApproachBlockReason,
    rotateVelocityTowardSurfacePath,
    shouldApplySurfaceApproach,
    SurfaceApproachPlanner,
} = require("../SurfaceApproachPlanner.ts");

const flat = {
    samples: 0,
    sampleHeightWorld() {
        this.samples += 1;
        return 0;
    },
};

function plan(overrides = {}) {
    const planner = new SurfaceApproachPlanner();
    const sampler = overrides.sampler ?? flat;
    if ("samples" in sampler) sampler.samples = 0;
    const state = planner.update({
        forecastEnabled: true,
        guidanceEnabled: true,
        guidanceBlockReason: "none",
        position: new Vector3(0, 10, 0),
        selfHorizontalVelocity: new Vector3(0, 0, 20),
        relativeHorizontalVelocity: new Vector3(0, 0, 20),
        fallbackForward: new Vector3(0, 0, 1),
        verticalVelocity: -20,
        verticalBaseAcceleration: 0,
        verticalDragK: 0,
        clearance: 1,
        curveStrength: 100,
        sampleSpacing: 0.25,
        allowClimb: true,
        delta: 1 / 60,
        sampler,
        ...overrides,
    });
    return { planner, state, sampler };
}

test("disabled planner не сэмплирует WorldField", () => {
    const sampler = { samples: 0, sampleHeightWorld() { this.samples += 1; return 0; } };
    const { state } = plan({ forecastEnabled: false, guidanceEnabled: false, guidanceBlockReason: "disabled", sampler });

    assert.equal(sampler.samples, 0);
    assert.equal(state.sampleCount, 0);
    assert.equal(state.approachK, 0);
});

test("guidance включается только от ручного Dive и уступает посадке", () => {
    const base = {
        enabled: true,
        canGlide: true,
        landingAssistActive: false,
        grounded: false,
        hasFlightImpulse: false,
        airLiftActive: false,
        manualDiveHeld: true,
        diveHeld: true,
        verticalVelocity: -2,
        speed: 4,
        minSpeed: 1,
    };

    assert.equal(shouldApplySurfaceApproach(base), true);
    assert.equal(getSurfaceApproachBlockReason({ ...base, verticalVelocity: 0.1 }), "descent");
    assert.equal(shouldApplySurfaceApproach({ ...base, landingAssistActive: true }), false);
    assert.equal(getSurfaceApproachBlockReason({ ...base, landingAssistActive: true }), "landing");
});

test("естественное и автоматическое снижение не включают guidance", () => {
    const base = {
        enabled: true,
        canGlide: true,
        landingAssistActive: false,
        grounded: false,
        hasFlightImpulse: false,
        airLiftActive: false,
        manualDiveHeld: false,
        diveHeld: false,
        verticalVelocity: -2,
        speed: 8,
        minSpeed: 1,
    };

    assert.equal(shouldApplySurfaceApproach(base), false);
    assert.equal(getSurfaceApproachBlockReason(base), "manual_dive");
    assert.equal(getSurfaceApproachBlockReason({ ...base, diveHeld: true }), "auto_input");
});

test("debug-прогноз строится без применения guidance", () => {
    const { state, sampler } = plan({
        guidanceEnabled: false,
        guidanceBlockReason: "manual_dive",
    });

    assert.ok(sampler.samples > 0);
    assert.equal(state.forecastActive, true);
    assert.equal(state.guidanceEligible, false);
    assert.equal(state.active, false);
    assert.equal(state.approachK, 0);
    assert.ok(state.sampleCount > 1);
    assert.ok(state.sampleTimeStep > 0);
    assert.equal(state.conflict, true);
});

test("быстрое падение на плоскость находит конфликт и строит flare к горизонту", () => {
    const { state } = plan();

    assert.equal(state.conflict, true);
    assert.ok(Math.abs(state.targetAngle) < 1e-6, `target=${state.targetAngle}`);
    assert.ok(state.conflictTime > 0);
    assert.ok(state.turnRadius > 0);
    assert.ok(state.minPlannedClearance > state.minFreeClearance);
});

test("поворот траектории сохраняет длину собственного speed-вектора", () => {
    const horizontal = new Vector3(0, 0, 12);
    const out = new Vector3();
    const before = Math.hypot(horizontal.x, -9, horizontal.z);

    rotateVelocityTowardSurfacePath(
        horizontal,
        -9,
        new Vector3(0, 0, 1),
        0,
        30,
        1,
        1 / 30,
        out,
    );

    const after = out.length();
    assert.ok(Math.abs(after - before) < 1e-12, `${before} -> ${after}`);
    assert.ok(out.y > -9);
    assert.ok(out.z > 12);
});

test("уклон поверхности задаёт знак целевого угла", () => {
    const uphill = plan({
        position: new Vector3(0, 8, 0),
        selfHorizontalVelocity: new Vector3(0, 0, 10),
        relativeHorizontalVelocity: new Vector3(0, 0, 10),
        verticalVelocity: -8,
        sampler: { sampleHeightWorld: (point) => point.z * 0.35 },
    }).state;
    const downhill = plan({
        position: new Vector3(0, 4, 0),
        selfHorizontalVelocity: new Vector3(0, 0, 10),
        relativeHorizontalVelocity: new Vector3(0, 0, 10),
        verticalVelocity: -8,
        sampler: { sampleHeightWorld: (point) => -point.z * 0.35 },
    }).state;

    assert.equal(uphill.conflict, true);
    assert.ok(uphill.targetAngle > 0, `uphill=${uphill.targetAngle}`);
    assert.equal(downhill.conflict, true);
    assert.ok(downhill.targetAngle < 0, `downhill=${downhill.targetAngle}`);
});

test("слабая кривизна помечает физически неизбежную траекторию", () => {
    const { state } = plan({
        position: new Vector3(0, 4, 0),
        curveStrength: 0.5,
    });

    assert.equal(state.conflict, true);
    assert.equal(state.unavoidable, true);
});
