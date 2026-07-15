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
    QuinticHermiteScalarEvaluator,
    QuinticHermiteVector3Evaluator,
} = require("../Trajectory/QuinticHermite.ts");
const {
    NormalizedTransitionTimeline,
} = require("../Trajectory/TransitionTimeline.ts");
const {
    PhasedQuinticScalarTransition,
    PhasedQuinticVector3Transition,
} = require("../Trajectory/PhasedQuinticTransition.ts");

function scalar(position, velocity = 0, acceleration = 0) {
    return { position, velocity, acceleration };
}

function vector(x, y, z) {
    return { x, y, z };
}

function vectorState(position, velocity, acceleration) {
    return { position, velocity, acceleration };
}

function vectorSample() {
    return {
        position: vector(0, 0, 0),
        velocity: vector(0, 0, 0),
        acceleration: vector(0, 0, 0),
    };
}

function timelineSample() {
    return {
        normalizedTime: 0,
        elapsedSeconds: 0,
        phase: "departure",
        phaseIndex: 0,
        phaseNormalizedTime: 0,
        phaseElapsedSeconds: 0,
        phaseDurationSeconds: 0,
        phaseStartNormalized: 0,
        phaseEndNormalized: 0,
    };
}

function assertClose(actual, expected, epsilon = 1e-9) {
    assert.ok(
        Math.abs(actual - expected) <= epsilon,
        `expected ${actual} to be within ${epsilon} of ${expected}`,
    );
}

test("quintic scalar сохраняет position, velocity и acceleration на границах", () => {
    const evaluator = new QuinticHermiteScalarEvaluator().configure(
        scalar(3, -2, 0.75),
        scalar(19, 4, -1.25),
        2.5,
    );
    const sample = scalar(0);

    assert.equal(evaluator.sampleNormalized(0, sample), sample);
    assert.deepEqual(sample, scalar(3, -2, 0.75));
    evaluator.sampleNormalized(1, sample);
    assert.deepEqual(sample, scalar(19, 4, -1.25));
});

test("zero-boundary quintic совпадает с minimum-jerk профилем", () => {
    const evaluator = new QuinticHermiteScalarEvaluator().configure(
        scalar(0),
        scalar(10),
        2,
    );
    const sample = scalar(0);
    evaluator.sampleNormalized(0.5, sample);

    assertClose(sample.position, 5);
    assertClose(sample.velocity, 9.375);
    assertClose(sample.acceleration, 0);
});

test("vector evaluator пишет в существующие buffers", () => {
    const evaluator = new QuinticHermiteVector3Evaluator().configure(
        vectorState(vector(0, 10, -5), vector(1, 2, 3), vector(0, 0, 0)),
        vectorState(vector(8, -2, 7), vector(4, -1, 2), vector(0.5, 0, -0.5)),
        4,
    );
    const sample = vectorSample();
    const position = sample.position;
    const velocity = sample.velocity;
    const acceleration = sample.acceleration;

    assert.equal(evaluator.sampleNormalized(0.37, sample), sample);
    assert.equal(sample.position, position);
    assert.equal(sample.velocity, velocity);
    assert.equal(sample.acceleration, acceleration);
    evaluator.sampleNormalized(1, sample);
    assert.deepEqual(sample, vectorState(
        vector(8, -2, 7),
        vector(4, -1, 2),
        vector(0.5, 0, -0.5),
    ));
});

test("timeline переводит общий playhead в departure, cruise и arrival", () => {
    const timeline = new NormalizedTransitionTimeline().configure({
        departure: 2,
        cruise: 3,
        arrival: 5,
    });
    const sample = timelineSample();

    timeline.sampleNormalized(0.1, sample);
    assert.equal(sample.phase, "departure");
    assertClose(sample.phaseNormalizedTime, 0.5);

    timeline.sampleNormalized(0.35, sample);
    assert.equal(sample.phase, "cruise");
    assertClose(sample.phaseNormalizedTime, 0.5);

    timeline.sampleNormalized(0.75, sample);
    assert.equal(sample.phase, "arrival");
    assertClose(sample.phaseNormalizedTime, 0.5);
    assertClose(timeline.departureEndNormalized, 0.2);
    assertClose(timeline.cruiseEndNormalized, 0.5);
});

test("phased scalar transition непрерывен до второй производной", () => {
    const transition = new PhasedQuinticScalarTransition().configure(
        {
            start: scalar(-1, 0.5, 0.25),
            departureEnd: scalar(3, -0.75, 1.25),
            cruiseEnd: scalar(5, 2, -0.5),
            end: scalar(8, 1, 0),
        },
        { departure: 1, cruise: 2, arrival: 1 },
    );
    const sample = scalar(0);
    const phase = timelineSample();

    transition.sampleNormalized(0.25, sample, phase);
    assert.deepEqual(sample, scalar(3, -0.75, 1.25));
    assert.equal(phase.phase, "departure");

    transition.sampleNormalized(0.75, sample, phase);
    assert.deepEqual(sample, scalar(5, 2, -0.5));
    assert.equal(phase.phase, "cruise");

    const epsilon = 1e-7;
    const before = scalar(0);
    const after = scalar(0);
    transition.sampleNormalized(0.25 - epsilon, before);
    transition.sampleNormalized(0.25 + epsilon, after);
    assertClose(before.position, after.position, 0.00001);
    assertClose(before.velocity, after.velocity, 0.00001);
    assertClose(before.acceleration, after.acceleration, 0.001);

    transition.sampleNormalized(0.75 - epsilon, before);
    transition.sampleNormalized(0.75 + epsilon, after);
    assertClose(before.position, after.position, 0.00001);
    assertClose(before.velocity, after.velocity, 0.00001);
    assertClose(before.acceleration, after.acceleration, 0.001);
});

test("phased vector scrub детерминирован и не зависит от порядка sample", () => {
    const velocity = vector(2, -1, 0.5);
    const acceleration = vector(0, 0, 0);
    const transition = new PhasedQuinticVector3Transition().configure(
        {
            start: vectorState(vector(0, 0, 0), velocity, acceleration),
            departureEnd: vectorState(vector(2, -1, 0.5), velocity, acceleration),
            cruiseEnd: vectorState(vector(6, -3, 1.5), velocity, acceleration),
            end: vectorState(vector(8, -4, 2), velocity, acceleration),
        },
        { departure: 1, cruise: 2, arrival: 1 },
    );
    const sample = vectorSample();

    transition.sampleNormalized(0.63, sample);
    const first = JSON.parse(JSON.stringify(sample));
    transition.sampleNormalized(0.11, sample);
    transition.sampleNormalized(0.92, sample);
    transition.sampleNormalized(0.63, sample);
    assert.deepEqual(sample, first);
});
