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
    HandPoseCapture,
    HandPoseGate,
    matchHandPose,
    normalizeHandPoseTemplate,
} = require("../HandPoseTemplate.ts");
const {
    HandJoystickMapper,
    calculateRelativePalmLook,
    createHandPalmPose,
    normalizeHandJoystickConfig,
} = require("../HandJoystickMapper.ts");
const {
    createHandTrackingSystemConfig,
} = require("../HandTrackingSettings.ts");

const OPEN_HAND = [
    [0, -0.45, 0],
    [-0.28, -0.28, 0],
    [-0.45, -0.08, 0],
    [-0.58, 0.13, 0],
    [-0.7, 0.32, 0],
    [-0.24, 0, 0],
    [-0.26, 0.32, 0],
    [-0.27, 0.61, 0],
    [-0.28, 0.86, 0],
    [0, 0.05, 0],
    [0, 0.4, 0],
    [0, 0.72, 0],
    [0, 0.99, 0],
    [0.22, 0, 0],
    [0.24, 0.34, 0],
    [0.25, 0.62, 0],
    [0.26, 0.85, 0],
    [0.4, -0.04, 0],
    [0.45, 0.22, 0],
    [0.48, 0.44, 0],
    [0.51, 0.62, 0],
];

function rotatePoint(point, rotationX, rotationY) {
    const cosX = Math.cos(rotationX);
    const sinX = Math.sin(rotationX);
    const cosY = Math.cos(rotationY);
    const sinY = Math.sin(rotationY);
    const y = point[1] * cosX - point[2] * sinX;
    const zAfterX = point[1] * sinX + point[2] * cosX;
    return [
        point[0] * cosY + zAfterX * sinY,
        y,
        -point[0] * sinY + zAfterX * cosY,
    ];
}

function createHand({
    shape = OPEN_HAND,
    rotationX = 0,
    rotationY = 0,
    scale = 0.09,
    translation = [0.02, -0.01, 0.3],
    imageOffsetX = 0,
    imageOffsetY = 0,
    handedness = "Right",
    confidence = 0.99,
} = {}) {
    const worldLandmarks = shape.map((source) => {
        const point = rotatePoint(source, rotationX, rotationY);
        return {
            x: point[0] * scale + translation[0],
            y: point[1] * scale + translation[1],
            z: point[2] * scale + translation[2],
        };
    });
    const landmarks = shape.map((point) => ({
        x: 0.5 + point[0] * 0.2 + imageOffsetX,
        y: 0.6 - point[1] * 0.2 + imageOffsetY,
        z: point[2] * 0.1,
    }));
    return {
        landmarks,
        worldLandmarks,
        handedness: { label: handedness, score: confidence, index: 0 },
    };
}

function createFoldedHand() {
    const folded = OPEN_HAND.map((point) => point.slice());
    const foldedTargets = {
        3: [-0.34, -0.02, 0.25],
        4: [-0.18, -0.12, 0.38],
        7: [-0.24, 0.2, 0.34],
        8: [-0.2, 0.02, 0.42],
        11: [0, 0.23, 0.38],
        12: [0, 0.01, 0.46],
        15: [0.22, 0.2, 0.34],
        16: [0.18, 0, 0.42],
        19: [0.39, 0.14, 0.28],
        20: [0.3, -0.04, 0.36],
    };
    for (const [index, target] of Object.entries(foldedTargets)) {
        folded[Number(index)] = target;
    }
    return createHand({ shape: folded });
}

function captureTemplate() {
    const capture = new HandPoseCapture({
        minFrames: 3,
        minDurationMs: 100,
        maxDurationMs: 300,
        maxMeanDeviation: 0.04,
    });
    capture.begin(0);
    capture.addSample(createHand({ rotationX: -0.08 }), 0);
    capture.addSample(createHand({ rotationY: 0.11, scale: 0.11 }), 50);
    const result = capture.addSample(createHand({
        rotationX: 0.07,
        rotationY: -0.09,
        translation: [-0.4, 0.7, -0.2],
    }), 100);
    assert.equal(result.state, "complete");
    assert.ok(result.template);
    return result.template;
}

test("pose template переживает перенос, scale и наклон ладони", () => {
    const template = captureTemplate();
    const transformed = createHand({
        rotationX: 0.65,
        rotationY: -0.72,
        scale: 0.17,
        translation: [1.3, -0.8, 2.1],
    });
    const transformedMatch = matchHandPose(template, transformed);
    const foldedMatch = matchHandPose(template, createFoldedHand());

    assert.equal(transformedMatch.valid, true);
    assert.ok(transformedMatch.score > 0.995, `score=${transformedMatch.score}`);
    assert.ok(foldedMatch.score < 0.7, `folded score=${foldedMatch.score}`);

    const serialized = JSON.parse(JSON.stringify(template));
    assert.deepEqual(normalizeHandPoseTemplate(serialized), template);
});

test("capture отклоняет нестабильный burst по окончании окна", () => {
    const capture = new HandPoseCapture({
        minFrames: 3,
        minDurationMs: 100,
        maxDurationMs: 150,
        maxMeanDeviation: 0.001,
    });
    capture.begin(0);
    capture.addSample(createHand(), 0);
    capture.addSample(createFoldedHand(), 50);
    capture.addSample(createHand(), 100);
    const result = capture.addSample(createFoldedHand(), 150);
    assert.equal(result.state, "failed");
    assert.equal(result.failureReason, "unstable");
    assert.equal(result.template, null);
});

test("pose gate использует dwell, hysteresis и grace без ложного re-arm", () => {
    const gate = new HandPoseGate(captureTemplate(), {
        enterScore: 0.9,
        exitScore: 0.72,
        dwellMs: 100,
        lossGraceMs: 100,
    });
    const matching = createHand();

    assert.equal(gate.update(matching, 0).state, "candidate");
    assert.equal(gate.update(matching, 99).state, "candidate");
    let snapshot = gate.update(matching, 100);
    assert.equal(snapshot.state, "armed");
    assert.equal(snapshot.newlyArmed, true);

    snapshot = gate.update(createFoldedHand(), 120);
    assert.equal(snapshot.state, "lost");
    snapshot = gate.update(matching, 180);
    assert.equal(snapshot.state, "armed");
    assert.equal(snapshot.resumed, true);

    assert.equal(gate.update(null, 200).state, "lost");
    snapshot = gate.update(null, 301);
    assert.equal(snapshot.state, "idle");
    assert.equal(snapshot.released, true);
});

test("pose gate разрешает явный quick-test без template", () => {
    const gate = new HandPoseGate(null, {
        allowAnyHandWithoutTemplate: true,
        dwellMs: 50,
        lossGraceMs: 80,
    });
    const matching = createHand();
    assert.equal(gate.update(matching, 0).state, "candidate");
    const armed = gate.update(matching, 50);
    assert.equal(armed.state, "armed");
    assert.equal(armed.score, 1);
    assert.equal(armed.newlyArmed, true);
    assert.equal(gate.update(null, 60).state, "lost");
});

test("joystick фиксирует neutral при arm и немедленно обнуляется без руки", () => {
    const template = captureTemplate();
    const mapper = new HandJoystickMapper(template, {
        mirrorX: false,
        moveRangeX: 0.1,
        moveRangeY: 0.1,
        moveDeadzone: 0,
        moveExponent: 1,
        moveResponse: 0,
        lookYawRangeRadians: 0.5,
        lookPitchRangeRadians: 0.5,
        lookDeadzone: 0,
        lookExponent: 1,
        lookResponse: 0,
        maxYawRate: 2,
        maxPitchRate: 2,
        gate: {
            enterScore: 0.9,
            exitScore: 0.72,
            dwellMs: 0,
            lossGraceMs: 100,
        },
    });

    const neutral = createHand();
    let output = mapper.update(neutral, 0, 1 / 60);
    assert.equal(output.gateState, "armed");
    assert.equal(output.moveX, 0);
    assert.equal(output.moveZ, 0);
    assert.equal(output.lookYawRate, 0);

    const moved = createHand({
        rotationX: 0.25,
        rotationY: 0.3,
        imageOffsetX: 0.05,
        imageOffsetY: -0.04,
    });
    output = mapper.update(moved, 16, 1 / 60);
    assert.equal(output.active, true);
    assert.ok(output.moveX > 0.45, `moveX=${output.moveX}`);
    assert.ok(output.moveZ > 0.35, `moveZ=${output.moveZ}`);
    assert.ok(Math.abs(output.lookYawRate) > 0.5, `yaw=${output.lookYawRate}`);
    assert.ok(Math.abs(output.lookPitchRate) > 0.5, `pitch=${output.lookPitchRate}`);

    output = mapper.update(null, 32, 1 / 60);
    assert.equal(output.gateState, "lost");
    assert.equal(output.active, false);
    assert.equal(output.moveX, 0);
    assert.equal(output.moveZ, 0);
    assert.equal(output.lookYawRate, 0);
    assert.equal(output.lookPitchRate, 0);
});

test("relative palm look равен нулю в neutral basis", () => {
    const pose = createHandPalmPose(createHand({ rotationX: 0.4, rotationY: -0.6 }));
    assert.ok(pose);
    const look = calculateRelativePalmLook(pose, pose);
    assert.ok(Math.abs(look.yaw) < 1e-12);
    assert.ok(Math.abs(look.pitch) < 1e-12);
});

test("joystick normalizer не зеркалит уже mirrored screen coordinates повторно", () => {
    assert.equal(normalizeHandJoystickConfig().mirrorX, false);
    assert.equal(normalizeHandJoystickConfig({ mirrorX: true }).mirrorX, true);
});

test("mirrored display меняет знак raw world-space yaw, но не movement mapping", () => {
    const config = {
        mirrorX: false,
        moveDeadzone: 0,
        moveExponent: 1,
        moveResponse: 0,
        lookDeadzone: 0,
        lookExponent: 1,
        lookResponse: 0,
        maxYawRate: 2,
        gate: {
            allowAnyHandWithoutTemplate: true,
            dwellMs: 0,
        },
    };
    const rawMapper = new HandJoystickMapper(null, config);
    const mirroredMapper = new HandJoystickMapper(null, config);
    const neutral = createHand();
    const tilted = createHand({ rotationY: 0.3, imageOffsetX: 0.04 });

    rawMapper.update(neutral, 0, 1 / 60, false);
    mirroredMapper.update(neutral, 0, 1 / 60, true);
    const raw = rawMapper.update(tilted, 16, 1 / 60, false);
    const rawYaw = raw.lookYawRate;
    const rawMoveX = raw.moveX;
    const mirrored = mirroredMapper.update(tilted, 16, 1 / 60, true);

    assert.ok(Math.abs(rawYaw) > 0.2, `rawYaw=${rawYaw}`);
    assert.ok(Math.abs(rawYaw + mirrored.lookYawRate) < 1e-9);
    assert.equal(rawMoveX, mirrored.moveX);
});

test("reload выключает webcam, но сохраняет выбранный режим joystick", () => {
    const restored = createHandTrackingSystemConfig({
        session: {
            trackingEnabled: true,
            debugOverlayEnabled: true,
            joystickEnabled: true,
            requirePose: false,
            preferredHand: "ANY",
        },
    }, true);

    assert.equal(restored.session.trackingEnabled, false);
    assert.equal(restored.session.joystickEnabled, true);
});
