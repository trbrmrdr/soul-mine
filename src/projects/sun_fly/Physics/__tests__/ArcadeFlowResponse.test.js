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
    computeArcadeSurfaceVerticalSpeed,
    createArcadeFlowResponseDebugState,
    solveArcadeFlowResponse,
} = require("../ArcadeFlowResponse.ts");
const {
    advanceWorldFieldSamplingTime,
    createWorldFieldSamplingClock,
    setWorldFieldSamplingVelocity,
} = require("../../Components/WorldField/WorldFieldSamplingTime.ts");
const {
    planHeroMotionSubsteps,
    resolveHeroStepSurfaceSupport,
} = require("../../Components/Hero/HeroMotionSubsteps.ts");
const { createFieldSample } = require("../FieldSample.ts");
const {
    createNearFieldResponseState,
    solveNearFieldResponse,
} = require("../NearFieldResponse.ts");

function createConfig() {
    return {
        move: {
            cruise_speed: 3,
            acc_time: 0.2,
            dec_time: 0.3,
            inertia_t: 0.4,
        },
        capture: {
            enter_speed: 1,
            full_speed: 2,
            capture_t: 0.01,
            release_t: 1,
            support_k: 1,
        },
        layer: {
            capture_layer: true,
            target_phi: 0,
            hold_k: 1,
            hold_t: 0.2,
            acc_max: 20,
            escape_up_k: 0,
            escape_down_k: 0,
        },
        surface: {
            follow_k: 1,
            follow_t: 0.05,
            follow_acc_max: 20,
            slope_k: 1,
            boundary_k: 1,
            soft_depth: 0.05,
            pass_through_k: 0,
            flow_drag_k: 1,
            rest_speed: 0.1,
        },
    };
}

function createField({
    phi = 0.5,
    boundaryW = 0,
    fieldH = 2,
    normal = new Vector3(0, 1, 0),
    flow = new Vector3(-5, 0, 0),
} = {}) {
    const field = createFieldSample();
    field.phi = phi;
    field.boundary_point.set(0, 0, 0);
    field.normal.copy(normal);
    field.flow_v.copy(flow);
    field.gravity_v.set(0, -10, 0);
    field.field_h = fieldH;
    field.field_curve_mode = "CONSTANT";
    field.field_w = 1;
    field.near_h = 0.4;
    field.boundary_w = boundaryW;
    field.hold_target_phi = phi;
    return field;
}

test("BOUNDARY_ONLY жёстко сбрасывает stale capture и не даёт скрытую поддержку", () => {
    const position = new Vector3(0, 0.5, 0);
    const velocity = new Vector3(3, -2, 0);
    const motionVelocity = velocity.clone();
    const field = createField({
        normal: new Vector3(0.4, 0.8, 0).normalize(),
    });
    const response = createNearFieldResponseState();
    const debug = createArcadeFlowResponseDebugState();
    debug.capture_w = 0.85;
    debug.support_acc = 9;
    debug.layer_acc = 9;
    debug.follow_acc = 9;
    debug.slope_acc.set(9, 9, 9);

    solveArcadeFlowResponse(
        position,
        velocity,
        field,
        0.1,
        createConfig(),
        response,
        debug,
        motionVelocity,
        "BOUNDARY_ONLY",
    );

    assert.equal(debug.capture_w, 0);
    assert.equal(debug.flow_w, 0);
    assert.equal(debug.normal_w, 0);
    assert.equal(debug.active, false);
    assert.equal(debug.layer_active, false);
    assert.equal(debug.support_acc, 0);
    assert.equal(debug.layer_acc, 0);
    assert.equal(debug.follow_acc, 0);
    assert.equal(debug.slope_acc.lengthSq(), 0);
    assert.equal(debug.flow_acc.lengthSq(), 0);
    assert.equal(debug.normal_acc.lengthSq(), 0);
    assert.equal(response.support_w, 0);
    assert.equal(response.hold_acc.lengthSq(), 0);
    assert.equal(response.slope_acc.lengthSq(), 0);
    assert.equal(debug.speed, 3);
    assert.equal(debug.speed_w, 1);
    assert.equal(debug.field_w, 1);
    assert.deepEqual(velocity.toArray(), [3, -2, 0]);
});

test("BOUNDARY_ONLY сохраняет boundary contact и grounded", () => {
    const position = new Vector3(0, 0.01, 0);
    const velocity = new Vector3(0, -0.02, 0);
    const field = createField({ phi: 0.01, boundaryW: 1 });
    const response = createNearFieldResponseState();
    const debug = createArcadeFlowResponseDebugState();

    solveArcadeFlowResponse(
        position,
        velocity,
        field,
        0.1,
        createConfig(),
        response,
        debug,
        velocity.clone(),
        "BOUNDARY_ONLY",
    );

    assert.equal(response.in_contact, true);
    assert.equal(response.on_surface, true);
    assert.equal(response.grounded, true);
    assert.equal(response.penetrating, false);
    assert.ok(response.contact_w > 0);
    assert.ok(response.boundary_acc.y > 0);
    assert.equal(velocity.y, 0);
    assert.equal(debug.capture_w, 0);
});

test("BOUNDARY_ONLY сохраняет численную коррекцию проникновения", () => {
    const position = new Vector3(0, -0.2, 0);
    const velocity = new Vector3();
    const field = createField({ phi: -0.2, boundaryW: 1 });
    const response = createNearFieldResponseState();
    const debug = createArcadeFlowResponseDebugState();

    solveArcadeFlowResponse(
        position,
        velocity,
        field,
        0.1,
        createConfig(),
        response,
        debug,
        velocity.clone(),
        "BOUNDARY_ONLY",
    );

    assert.equal(response.in_contact, true);
    assert.equal(response.penetrating, true);
    assert.ok(Math.abs(response.penetration_depth - 0.15) < 1e-12);
    assert.ok(Math.abs(position.y - (-0.05)) < 1e-12);
    assert.ok(Math.abs(response.resolved_phi - (-0.05)) < 1e-12);
    assert.equal(response.grounded, true);
    assert.equal(field.phi, -0.2);
    assert.equal(response.emergency_correction, true);
    assert.ok(Math.abs(response.correction_depth - 0.15) < 1e-12);
    assert.ok(response.penetration_acc.y > 0);
    assert.equal(debug.capture_w, 0);
});

test("NearField переводит vertical phi в корректную normal correction на склоне", () => {
    const normal = new Vector3(0.6, 0.8, 0);
    const position = new Vector3(0, -0.2, 0);
    const velocity = new Vector3();
    const field = createField({ phi: -0.2, boundaryW: 1, normal, flow: new Vector3() });
    field.soft_depth = 0;
    field.field_w = 0;
    const response = createNearFieldResponseState();

    solveNearFieldResponse(
        position,
        velocity,
        field,
        0.1,
        { mass: 1, contact_t: 0.1 },
        response,
    );

    const localPlaneHeight = -(normal.x / normal.y) * position.x;
    assert.ok(Math.abs(position.y - localPlaneHeight) < 1e-12);
    assert.ok(Math.abs(response.resolved_phi) < 1e-12);
    assert.ok(Math.abs(response.correction_depth - 0.16) < 1e-12);
});

test("обычное мелкое проникновение восстанавливается без hard projection", () => {
    const position = new Vector3(0, -0.08, 0);
    const velocity = new Vector3();
    const field = createField({ phi: -0.08, boundaryW: 1 });
    const response = createNearFieldResponseState();
    const debug = createArcadeFlowResponseDebugState();

    solveArcadeFlowResponse(
        position,
        velocity,
        field,
        0.1,
        createConfig(),
        response,
        debug,
        velocity.clone(),
        "BOUNDARY_ONLY",
    );

    assert.equal(response.emergency_correction, false);
    assert.ok(response.correction_depth > 0);
    assert.ok(response.correction_depth < response.penetration_depth);
    assert.ok(response.resolved_phi < -0.05);
    assert.equal(response.grounded, true);
});

test("soft_depth zero оставляет numerical skin вместо покадрового teleport", () => {
    const config = createConfig();
    config.surface.soft_depth = 0;
    const position = new Vector3(0, -0.005, 0);
    const velocity = new Vector3();
    const field = createField({ phi: -0.005, boundaryW: 1 });
    const response = createNearFieldResponseState();
    const debug = createArcadeFlowResponseDebugState();

    solveArcadeFlowResponse(
        position,
        velocity,
        field,
        1 / 60,
        config,
        response,
        debug,
        velocity.clone(),
        "BOUNDARY_ONLY",
    );

    assert.equal(response.emergency_correction, false);
    assert.ok(response.correction_depth > 0);
    assert.ok(response.correction_depth < response.penetration_depth);
    assert.ok(response.resolved_phi < 0);
    assert.equal(response.grounded, true);
});

test("Arcade Flow сохраняет движение вместе со склоном вверх и вниз", () => {
    for (const slopeX of [-0.2, 0.2]) {
        const config = createConfig();
        config.surface.slope_k = 0;
        config.surface.flow_drag_k = 0;
        const normal = new Vector3(slopeX, 1, 0).normalize();
        const surfaceVerticalSpeed = -(3 * normal.x) / normal.y;
        const position = new Vector3(0, 0.01, 0);
        const velocity = new Vector3(3, surfaceVerticalSpeed, 0);
        const motionVelocity = velocity.clone();
        const field = createField({ phi: 0.01, boundaryW: 1, normal });
        const response = createNearFieldResponseState();
        const debug = createArcadeFlowResponseDebugState();

        solveArcadeFlowResponse(
            position,
            velocity,
            field,
            0.1,
            config,
            response,
            debug,
            motionVelocity,
            "CAPTURED_FLOW",
        );

        assert.ok(Math.abs(velocity.y - surfaceVerticalSpeed) < 1e-12);
        assert.ok(Math.abs(debug.follow_acc) < 1e-12);
        assert.ok(Math.abs(debug.support_acc) < 1e-12);
        assert.ok(Math.abs(debug.layer_acc) < 1e-12);
        assert.ok(Math.abs(response.boundary_acc.y) < 1e-12);
        assert.equal(response.grounded, true);
    }
});

test("surface vertical speed использует инвертированную WorldField phase по Z", () => {
    const samplingVelocity = new Vector3();
    setWorldFieldSamplingVelocity({ x: 0, y: 0.5 }, samplingVelocity);
    const slopeZ = 0.4;
    const normal = new Vector3(0, 1, -slopeZ).normalize();

    assert.ok(Math.abs(
        computeArcadeSurfaceVerticalSpeed(normal, samplingVelocity)
        - slopeZ * samplingVelocity.z
    ) < 1e-12);
    assert.ok(computeArcadeSurfaceVerticalSpeed(normal, samplingVelocity) < 0);
});

test("BOUNDARY_ONLY гасит только скорость проникновения относительно склона", () => {
    const config = createConfig();
    const normal = new Vector3(0.2, 1, 0).normalize();
    const surfaceVerticalSpeed = -(3 * normal.x) / normal.y;
    const position = new Vector3(0, 0, 0);
    const velocity = new Vector3(3, surfaceVerticalSpeed - 0.2, 0);
    const motionVelocity = velocity.clone();
    const field = createField({ phi: 0, boundaryW: 1, normal });
    const response = createNearFieldResponseState();
    const debug = createArcadeFlowResponseDebugState();

    solveArcadeFlowResponse(
        position,
        velocity,
        field,
        0.1,
        config,
        response,
        debug,
        motionVelocity,
        "BOUNDARY_ONLY",
    );

    assert.ok(Math.abs(velocity.y - surfaceVerticalSpeed) < 1e-12);
    assert.ok(Math.abs(response.boundary_acc.y - 2) < 1e-12);
    assert.equal(response.grounded, true);
    assert.equal(debug.capture_w, 0);
});

test("частичная correction не создаёт ложный grounded", () => {
    const config = createConfig();
    config.surface.boundary_k = 0.5;
    const position = new Vector3(0, -0.2, 0);
    const velocity = new Vector3();
    const field = createField({ phi: -0.2, boundaryW: 1 });
    const response = createNearFieldResponseState();
    const debug = createArcadeFlowResponseDebugState();

    solveArcadeFlowResponse(
        position,
        velocity,
        field,
        0.1,
        config,
        response,
        debug,
        velocity.clone(),
        "BOUNDARY_ONLY",
    );

    assert.ok(Math.abs(response.resolved_phi - (-0.125)) < 1e-12);
    assert.equal(response.grounded, false);
});

test("CAPTURED_FLOW сохраняет speed capture, support, follow и flow drag", () => {
    const position = new Vector3(0, 0.5, 0);
    const velocity = new Vector3(3, -2, 0);
    const motionVelocity = velocity.clone();
    const field = createField();
    const response = createNearFieldResponseState();
    const debug = createArcadeFlowResponseDebugState();

    solveArcadeFlowResponse(
        position,
        velocity,
        field,
        0.1,
        createConfig(),
        response,
        debug,
        motionVelocity,
        "CAPTURED_FLOW",
    );

    assert.equal(debug.active, true);
    assert.ok(debug.capture_w > 0.99);
    assert.equal(debug.flow_w, debug.capture_w);
    assert.equal(response.support_w, debug.capture_w);
    assert.ok(debug.follow_acc > 0);
    assert.ok(debug.support_acc > 0);
    assert.ok(velocity.y > -2);
    assert.ok(velocity.x < 3);
});

test("capture smoothing сохраняет тот же elapsed time при substeps", () => {
    const makeState = () => ({
        position: new Vector3(0, 0.5, 0),
        velocity: new Vector3(3, 0, 0),
        field: createField(),
        response: createNearFieldResponseState(),
        debug: createArcadeFlowResponseDebugState(),
    });
    const config = createConfig();
    config.capture.capture_t = 0.496;
    config.capture.support_k = 0;
    config.layer.capture_layer = false;
    config.surface.follow_k = 0;
    config.surface.slope_k = 0;
    config.surface.flow_drag_k = 0;

    const single = makeState();
    solveArcadeFlowResponse(
        single.position,
        single.velocity,
        single.field,
        0.1,
        config,
        single.response,
        single.debug,
        single.velocity.clone(),
        "CAPTURED_FLOW",
    );

    const sliced = makeState();
    for (let index = 0; index < 10; index++) {
        solveArcadeFlowResponse(
            sliced.position,
            sliced.velocity,
            sliced.field,
            0.01,
            config,
            sliced.response,
            sliced.debug,
            sliced.velocity.clone(),
            "CAPTURED_FLOW",
        );
    }

    assert.ok(Math.abs(single.debug.capture_w - sliced.debug.capture_w) < 1e-12);
    assert.ok(Math.abs(single.debug.capture_w - (1 - Math.exp(-0.1 / 0.496))) < 1e-12);
});

function runDeterministicHighSpeedPipeline(frameDeltas) {
    const selfSpeed = 2.952 * 10.5;
    const phaseSpeed = { x: 0.001, y: 0 };
    const samplingVelocity = new Vector3();
    setWorldFieldSamplingVelocity(phaseSpeed, samplingVelocity);
    const relativeSpeed = selfSpeed + samplingVelocity.x;
    const config = createConfig();
    config.capture.support_k = 0;
    config.layer.capture_layer = false;
    config.surface.soft_depth = 0;
    config.surface.slope_k = 0;
    config.surface.flow_drag_k = 0;

    const clock = createWorldFieldSamplingClock();
    advanceWorldFieldSamplingTime(clock, 0, true);
    const debug = createArcadeFlowResponseDebugState();
    const response = createNearFieldResponseState();
    const position = new Vector3(0, 0, 0);
    const velocity = new Vector3(selfSpeed, 0, 0);
    let rawTime = 0;
    let samplingTime = 0;
    let scroll = 0;
    let grounded = true;
    let emergencyCount = 0;
    let maxCorrection = 0;
    const progress = [];

    for (const frameDelta of frameDeltas) {
        const startSamplingTime = samplingTime;
        rawTime += frameDelta;
        samplingTime = advanceWorldFieldSamplingTime(clock, rawTime, true);
        const plan = planHeroMotionSubsteps({
            delta: frameDelta,
            relativeSpeed,
            sampleSpacing: 5 / 8,
        });

        for (let step = 0; step < plan.steps; step++) {
            const k = (step + 1) / plan.steps;
            const stepTime = startSamplingTime + (samplingTime - startSamplingTime) * k;
            progress.push(stepTime);
            scroll += selfSpeed * plan.stepDelta;

            const fieldX = scroll + phaseSpeed.x * stepTime;
            const height = 0.08 * Math.sin(fieldX * 0.7);
            const slopeX = 0.08 * 0.7 * Math.cos(fieldX * 0.7);
            const normal = new Vector3(-slopeX, 1, 0).normalize();
            const motionVelocity = new Vector3(relativeSpeed, velocity.y, 0);
            const surfaceVerticalSpeed = computeArcadeSurfaceVerticalSpeed(normal, motionVelocity);
            const rawPhi = position.y - height;
            grounded = resolveHeroStepSurfaceSupport({
                previousGrounded: grounded,
                launchContactLocked: false,
                phi: rawPhi,
                fieldH: 2,
                nearH: 0.4,
                boundaryK: 1,
                passThroughK: 0,
                softDepth: 0,
                restSpeed: 0.1,
                verticalVelocity: velocity.y,
                surfaceVerticalSpeed,
                stepDelta: plan.stepDelta,
            });
            if (grounded) {
                velocity.y = surfaceVerticalSpeed;
                position.y += surfaceVerticalSpeed * plan.stepDelta;
            }

            const field = createField({
                phi: position.y - height,
                boundaryW: 1,
                normal,
                flow: new Vector3(),
            });
            field.soft_depth = 0;
            field.hold_target_phi = 0;
            motionVelocity.y = velocity.y;
            solveArcadeFlowResponse(
                position,
                velocity,
                field,
                plan.stepDelta,
                config,
                response,
                debug,
                motionVelocity,
                "CAPTURED_FLOW",
            );
            grounded = response.grounded;
            emergencyCount += response.emergency_correction ? 1 : 0;
            maxCorrection = Math.max(maxCorrection, response.correction_depth);
            velocity.x = selfSpeed;
        }
    }

    return {
        captureW: debug.capture_w,
        emergencyCount,
        grounded,
        maxCorrection,
        progress,
        samplingTime,
        scroll,
        velocityY: velocity.y,
        y: position.y,
    };
}

test("x10 adaptive frame совпадает с десятью reference frames на меняющейся поверхности", () => {
    const adaptive = runDeterministicHighSpeedPipeline([0.1]);
    const reference = runDeterministicHighSpeedPipeline(Array.from({ length: 10 }, () => 0.01));

    assert.ok(Math.abs(adaptive.scroll - 3.0996) < 1e-12);
    assert.ok(adaptive.progress.every((value, index, values) => index === 0 || value > values[index - 1]));
    assert.ok(Math.abs(adaptive.samplingTime - 0.1) < 1e-12);
    assert.equal(adaptive.emergencyCount, 0);
    assert.ok(adaptive.maxCorrection < 0.02);
    assert.ok(Math.abs(adaptive.y - reference.y) < 1e-12);
    assert.ok(Math.abs(adaptive.velocityY - reference.velocityY) < 1e-12);
    assert.equal(adaptive.grounded, reference.grounded);
    assert.ok(Math.abs(adaptive.captureW - reference.captureW) < 1e-12);
});
