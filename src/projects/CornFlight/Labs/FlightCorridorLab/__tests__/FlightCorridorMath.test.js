const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const ts = require("typescript");

// Локальный test-only loader позволяет проверять чистую математику TypeScript
// без DOM, WebGL, dev-сервера и дополнительной test-зависимости.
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

const THREE = require("three");
const {
    CorridorCameraSafetyResult,
    createCorridorCameraPose,
} = require("../Camera/CorridorCameraDirectorTypes.ts");
const {
    CorridorCameraShotEvaluator,
} = require("../Camera/CorridorCameraShotEvaluator.ts");
const {
    CorridorCameraDirector,
} = require("../Camera/CorridorCameraDirector.ts");
const {
    CorridorCameraPoseKinematics,
    CorridorCameraPoseResidualTransition,
    CorridorCameraPoseTransitionSample,
} = require("../Camera/CorridorCameraPoseTransition.ts");
const {
    InterplanetRoutePlan,
} = require("../Corridor/InterplanetRoutePlan.ts");
const {
    RouteMorphController,
} = require("../Corridor/Route/RouteMorphController.ts");
const {
    SectorField,
} = require("../Corridor/Sectors/SectorField.ts");
const {
    CorridorMotionController,
} = require("../Corridor/CorridorMotionController.ts");
const {
    FlightCorridorInputFrameMapper,
} = require("../Runtime/FlightCorridorInputFrameMapper.ts");

const ROUTE_SETTINGS = {
    radiusU: 28,
    radiusV: 24,
    safetyRadius: 4,
    captureRadius: 18,
    arcLengthSamples: 64,
    frameSegments: 32,
    surfaceContinuationDistance: 90,
    departureLift: 35,
    arrivalContinuationDistance: 75,
    arrivalLift: 28,
    aimLateral: 120,
    aimVertical: 90,
    boostDistance: 140,
    protectedDistance: 24,
    joinGuardDistance: 0,
};

function assertNear(actual, expected, epsilon = 1e-6, label = "value") {
    assert.ok(
        Math.abs(actual - expected) <= epsilon,
        `${label}: expected ${expected}, received ${actual}`,
    );
}

function assertVectorNear(actual, expected, epsilon = 1e-6, label = "vector") {
    assertNear(actual.x, expected.x, epsilon, `${label}.x`);
    assertNear(actual.y, expected.y, epsilon, `${label}.y`);
    assertNear(actual.z, expected.z, epsilon, `${label}.z`);
}

function smootherstep01(value) {
    const t = THREE.MathUtils.clamp(value, 0, 1);
    return t * t * t * (t * (t * 6 - 15) + 10);
}

function copyControlPoints(route) {
    const values = new Float32Array(route.controlPointCount * 3);
    route.copyControlPointsTo(values);
    return values;
}

function pointDistance(a, b, pointIndex) {
    const offset = pointIndex * 3;
    return Math.hypot(
        a[offset] - b[offset],
        a[offset + 1] - b[offset + 1],
        a[offset + 2] - b[offset + 2],
    );
}

function createMissRoute(aimX, aimY) {
    return new InterplanetRoutePlan().buildMissContinuation({
        startPosition: new THREE.Vector3(0, 0, 0),
        startTangent: new THREE.Vector3(0, 0, 1),
        startUp: new THREE.Vector3(0, 1, 0),
        distance: 720,
        aimX,
        aimY,
        settings: ROUTE_SETTINGS,
    });
}

function createInterplanetRoute() {
    return new InterplanetRoutePlan().build({
        startPosition: new THREE.Vector3(0, 110, 0),
        startTangent: new THREE.Vector3(1, 0, 0),
        startUp: new THREE.Vector3(0, 1, 0),
        source: { center: new THREE.Vector3(0, 0, 0), radius: 100 },
        target: { center: new THREE.Vector3(920, 0, 0), radius: 125 },
        altitude: 10,
        aimX: 0.25,
        aimY: -0.15,
        boost: 0.4,
        settings: ROUTE_SETTINGS,
    });
}

function createCameraProfile(overrides = {}) {
    return {
        distance: 100,
        height: 20,
        lateral: 5,
        lookAhead: 30,
        fov: 56,
        damping: 6,
        framingPadding: 1.1,
        heroFramingRadius: 12,
        ...overrides,
    };
}

function createCameraInput(overrides = {}) {
    return {
        mode: "surface",
        frame: {
            position: new THREE.Vector3(10, 20, 30),
            tangent: new THREE.Vector3(0, 0, 1),
            up: new THREE.Vector3(0, 1, 0),
        },
        profile: createCameraProfile(),
        aspect: 16 / 9,
        framingWeight: 0,
        ...overrides,
    };
}

function createLinearSampler(originValue, tangentValue, upValue) {
    const origin = originValue.clone();
    const tangent = tangentValue.clone().normalize();
    const up = upValue.clone().addScaledVector(tangent, -upValue.dot(tangent)).normalize();
    const right = new THREE.Vector3().crossVectors(up, tangent).normalize();
    return {
        length: 1000,
        closed: false,
        sampleCenterline(distance, position, sampledTangent) {
            position.copy(origin).addScaledVector(tangent, distance);
            sampledTangent.copy(tangent);
        },
        sample(distance, target) {
            target.position.copy(origin).addScaledVector(tangent, distance);
            target.tangent.copy(tangent);
            target.up.copy(up);
            target.right.copy(right);
            target.orientation.identity();
            target.distance = distance;
            target.progress = distance / 1000;
            target.radiusU = 50;
            target.radiusV = 40;
            target.safetyRadius = 4;
            target.captureRadius = 12;
            return target;
        },
    };
}

function createMotionController() {
    return new CorridorMotionController({
        minSpeed: 0,
        maxSpeed: 200,
        cruiseSpeed: 50,
        acceleration: 3,
        braking: 3,
        speedResponse: 1,
        localImpulse: 30,
        localDrag: 2,
        localCentering: 1,
        localBoundarySpring: 5,
        maxLocalVelocity: 100,
        inputDeadzone: 0.05,
        macroDelay: 0.1,
        macroResponse: 4,
        macroReturn: 4,
        maxMacroSteerU: 1,
        maxMacroSteerV: 1,
    });
}

test("InputFrameMapper сохраняет экранные right/up при развороте камеры", () => {
    const mapper = new FlightCorridorInputFrameMapper();
    const camera = new THREE.PerspectiveCamera();
    const localRight = new THREE.Vector3(1, 0, 0);
    const localUp = new THREE.Vector3(0, 1, 0);

    let mapped = mapper.map(1, 0, camera, localRight, localUp);
    assertNear(mapped.x, 1, 1e-6, "identity right");
    assertNear(mapped.y, 0, 1e-6, "identity vertical");

    camera.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
    mapped = mapper.map(1, 0, camera, new THREE.Vector3(-1, 0, 0), localUp);
    assertNear(mapped.x, 1, 1e-6, "rear-camera right");
    assertNear(mapped.y, 0, 1e-6, "rear-camera vertical");

    mapped = mapper.map(0, 1, camera, new THREE.Vector3(-1, 0, 0), localUp);
    assertNear(mapped.x, 0, 1e-6, "rear-camera horizontal");
    assertNear(mapped.y, 1, 1e-6, "rear-camera up");
});

test("RouteMorph меняет tail одним batch и не трогает protected control points", () => {
    const production = createMissRoute(0, 0);
    const desired = createMissRoute(0.9, -0.6);
    const controller = new RouteMorphController({
        response: 9,
        maxPointSpeed: 24,
        epsilon: 0.001,
        preserveBoundaryTangent: true,
    });
    controller.resetFrom(production);
    assert.equal(controller.setDesiredFrom(desired), true);

    const before = copyControlPoints(production);
    const revisionBefore = production.geometryRevision;
    const changed = controller.update(0.05, 0, 1, production);
    const after = copyControlPoints(production);

    assert.equal(changed, true);
    assert.equal(controller.snapshot.firstEditableControlPoint, 5);
    assert.equal(production.geometryRevision, revisionBefore + 1);
    for (let pointIndex = 0; pointIndex < controller.snapshot.firstEditableControlPoint; pointIndex += 1) {
        assert.equal(pointDistance(before, after, pointIndex), 0, `protected point ${pointIndex}`);
    }
    for (let pointIndex = controller.snapshot.firstEditableControlPoint; pointIndex < production.controlPointCount; pointIndex += 1) {
        assert.ok(
            pointDistance(before, after, pointIndex) <= 24 * 0.05 + 1e-5,
            `editable point ${pointIndex} превысил maxPointSpeed`,
        );
    }
});

test("RouteMorph детерминированно сходится, а topology mismatch не телепортирует route", () => {
    const production = createMissRoute(0, 0);
    const desired = createMissRoute(-0.75, 0.5);
    const controller = new RouteMorphController({
        response: 12,
        maxPointSpeed: 180,
        epsilon: 0.002,
    });
    controller.resetFrom(production);
    controller.setDesiredFrom(desired);

    for (let step = 0; step < 2400 && !controller.snapshot.settled; step += 1) {
        controller.update(1 / 60, 0, 1, production);
    }
    assert.equal(controller.snapshot.settled, true);
    const actual = copyControlPoints(production);
    const expected = copyControlPoints(desired);
    for (let pointIndex = controller.snapshot.firstEditableControlPoint; pointIndex < production.controlPointCount; pointIndex += 1) {
        assert.ok(pointDistance(actual, expected, pointIndex) <= 0.003, `tail point ${pointIndex}`);
    }

    const beforeMismatch = copyControlPoints(production);
    const revisionBeforeMismatch = production.geometryRevision;
    assert.equal(controller.setDesiredFrom(createInterplanetRoute()), false);
    assert.equal(controller.update(1 / 60, 0, 1, production), false);
    assert.equal(production.geometryRevision, revisionBeforeMismatch);
    assert.deepEqual(copyControlPoints(production), beforeMismatch);
});

test("SectorField сохраняет знаки восьми секторов и независимость local/route", () => {
    const field = new SectorField({
        deadzone: 0.1,
        angularHysteresis: 0,
        switchCooldown: 0,
        localResponse: 10,
        routeResponse: 10,
        releaseResponse: 4,
    });
    const radii = { localU: 20, localV: 15, routeU: 80, routeV: 60 };
    const directions = [
        [1, 0, 0],
        [0, 1, 2],
        [-1, 0, 4],
        [0, -1, 6],
    ];

    for (const [u, v, sector] of directions) {
        field.reset();
        const snapshot = field.update(0.1, u, v, "local", radii);
        assert.equal(snapshot.local.sector, sector);
    }

    field.reset();
    field.update(0.1, 1, 0, "local", radii);
    const localBeforeRouteEdit = field.snapshot.local.targetU;
    assert.ok(localBeforeRouteEdit > 0);
    field.update(0.05, 0, 1, "route", radii);
    assert.equal(field.snapshot.route.sector, 2);
    assert.ok(field.snapshot.route.targetV > 0);
    assert.ok(field.snapshot.local.targetU > 0);
    assert.ok(field.snapshot.local.targetU < localBeforeRouteEdit);
    assert.equal(field.snapshot.local.targetV, 0);

    field.reset();
    field.update(0.1, 0.05, 0.05, "local", radii);
    assert.equal(field.snapshot.local.sector, -1);
    assert.equal(field.snapshot.local.targetU, 0);
    assert.equal(field.snapshot.local.targetV, 0);
});

test("Motion rebase проецирует world velocity и сохраняет macro state", () => {
    const controller = createMotionController();
    const oldSampler = createLinearSampler(
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0, 1),
        new THREE.Vector3(0, 1, 0),
    );
    controller.rebase(oldSampler, 50, 7, -5, {
        u: 4,
        v: -3,
        macroSteerU: 0.45,
        macroSteerV: -0.3,
        macroHoldTime: 0.8,
    });
    const currentPosition = controller.state.position.clone();
    const currentVelocity = controller.state.velocity.clone();
    const newSampler = createLinearSampler(
        currentPosition,
        new THREE.Vector3(0, 0, 1),
        new THREE.Vector3(1, 0, 0),
    );

    controller.rebasePreservingWorldState(newSampler, { distance: 0 });
    assertNear(controller.state.u, 0, 1e-6, "rebase u");
    assertNear(controller.state.v, 0, 1e-6, "rebase v");
    assertNear(
        controller.state.uVelocity,
        currentVelocity.dot(controller.state.sample.right),
        1e-6,
        "rebase uVelocity",
    );
    assertNear(
        controller.state.vVelocity,
        currentVelocity.dot(controller.state.sample.up),
        1e-6,
        "rebase vVelocity",
    );
    assertNear(controller.state.macroSteerU, 0.45, 1e-6, "macroSteerU");
    assertNear(controller.state.macroSteerV, -0.3, 1e-6, "macroSteerV");
    assertNear(controller.state.macroHoldTime, 0.8, 1e-6, "macroHoldTime");
});

test("CameraShotEvaluator строит точную hero-relative chase pose", () => {
    const evaluator = new CorridorCameraShotEvaluator();
    const raw = createCorridorCameraPose();
    const safe = createCorridorCameraPose();
    const result = new CorridorCameraSafetyResult();
    const input = createCameraInput({
        targetPlanet: { center: new THREE.Vector3(2000, -500, 700), radius: 400 },
    });

    evaluator.evaluate(input, raw, safe, result);
    assertVectorNear(raw.position, new THREE.Vector3(15, 40, -70), 1e-6, "raw.position");
    assertVectorNear(raw.lookAt, new THREE.Vector3(10, 20, 60), 1e-6, "raw.lookAt");
    assertVectorNear(raw.up, new THREE.Vector3(0, 1, 0), 1e-6, "raw.up");
    assertNear(raw.fov, 56, 1e-6, "raw.fov");
    assertVectorNear(safe.position, raw.position, 1e-6, "safe.position");

    const secondRaw = createCorridorCameraPose();
    const secondSafe = createCorridorCameraPose();
    evaluator.resetContinuity();
    evaluator.evaluate(
        createCameraInput({
            targetPlanet: { center: new THREE.Vector3(-900, 800, -1200), radius: 700 },
        }),
        secondRaw,
        secondSafe,
        new CorridorCameraSafetyResult(),
    );
    assertVectorNear(secondRaw.position, raw.position, 1e-6, "framingWeight=0 position");
    assertVectorNear(secondRaw.lookAt, raw.lookAt, 1e-6, "framingWeight=0 lookAt");
});

test("CameraShotEvaluator ограничивает overview радиусом героя и не уводит focus к планетам", () => {
    const evaluator = new CorridorCameraShotEvaluator();
    const raw = createCorridorCameraPose();
    const safe = createCorridorCameraPose();
    const hero = new THREE.Vector3(40, 10, -20);
    const input = createCameraInput({
        mode: "aim",
        frame: {
            position: hero,
            tangent: new THREE.Vector3(0, 0, 1),
            up: new THREE.Vector3(0, 1, 0),
        },
        profile: createCameraProfile({
            distance: 1600,
            height: 480,
            lateral: 720,
            lookAhead: 60,
            heroFramingRadius: 25,
            maxHeroRadius: 140,
        }),
        sourcePlanet: { center: new THREE.Vector3(-4000, 0, 0), radius: 800 },
        targetPlanet: { center: new THREE.Vector3(5200, 900, 600), radius: 1200 },
        framingWeight: 1,
        safety: { enabled: false },
    });

    evaluator.evaluate(input, raw, safe, new CorridorCameraSafetyResult());
    assert.ok(raw.position.distanceTo(hero) <= 140 + 1e-6);
    assert.ok(safe.position.distanceTo(hero) <= 140 + 1e-6);
    assertVectorNear(
        raw.lookAt,
        new THREE.Vector3(40, 10, 40),
        1e-6,
        "overview hero-relative lookAt",
    );
    assert.ok(raw.lookAt.distanceTo(hero) <= 60 + 25 + 1e-6);
});

test("CameraShotEvaluator ограничивает каждую planet-safety candidate hero-радиусом", () => {
    const evaluator = new CorridorCameraShotEvaluator();
    const raw = createCorridorCameraPose();
    const safe = createCorridorCameraPose();
    const result = new CorridorCameraSafetyResult();
    const hero = new THREE.Vector3(0, 0, 70);
    const input = createCameraInput({
        frame: {
            position: hero,
            tangent: new THREE.Vector3(0, 0, 1),
            up: new THREE.Vector3(0, 1, 0),
        },
        profile: createCameraProfile({
            distance: 170,
            height: 0,
            lateral: 0,
            maxHeroRadius: 180,
        }),
        sourcePlanet: { center: new THREE.Vector3(0, 0, 0), radius: 50 },
        targetPlanet: { center: new THREE.Vector3(200, 0, 0), radius: 1 },
        safety: {
            enabled: true,
            spherePadding: 5,
            heroEndpointAllowance: 0,
            angularStep: THREE.MathUtils.degToRad(15),
            maxAngle: THREE.MathUtils.degToRad(90),
            radialGrowth: 8,
            radialAttempts: 3,
            sideHysteresis: 0,
            sideSwitchImprovement: 0,
        },
    });

    evaluator.evaluate(input, raw, safe, result);
    assert.equal(result.corrected, true);
    assert.equal(result.blocked, false);
    assert.notEqual(result.selectedAngle, 0);
    assert.ok(safe.position.distanceTo(hero) <= 180 + 1e-6);
});

test("Camera hero-bound удаляет только наружные radial derivatives", () => {
    const evaluator = new CorridorCameraShotEvaluator();
    const pose = createCorridorCameraPose();
    const motion = new CorridorCameraPoseKinematics();
    const input = createCameraInput({
        frame: {
            position: new THREE.Vector3(0, 0, 0),
            tangent: new THREE.Vector3(0, 0, 1),
            up: new THREE.Vector3(0, 1, 0),
        },
        profile: createCameraProfile({
            lookAhead: 10,
            heroFramingRadius: 5,
            maxHeroRadius: 50,
        }),
    });
    pose.position.set(100, 0, 0);
    pose.lookAt.set(30, 0, 0);
    motion.positionVelocity.set(8, 3, 0);
    motion.positionAcceleration.set(4, -2, 0);
    motion.lookAtVelocity.set(6, 2, 0);
    motion.lookAtAcceleration.set(3, -1, 0);

    evaluator.enforceHeroBounds(input, pose, motion);
    assertVectorNear(pose.position, new THREE.Vector3(50, 0, 0), 1e-9, "bounded camera");
    assertVectorNear(pose.lookAt, new THREE.Vector3(15, 0, 0), 1e-9, "bounded focus");
    assertVectorNear(motion.positionVelocity, new THREE.Vector3(0, 3, 0), 1e-9, "camera velocity");
    assertVectorNear(motion.positionAcceleration, new THREE.Vector3(0, -2, 0), 1e-9, "camera acceleration");
    assertVectorNear(motion.lookAtVelocity, new THREE.Vector3(0, 2, 0), 1e-9, "focus velocity");
    assertVectorNear(motion.lookAtAcceleration, new THREE.Vector3(0, -1, 0), 1e-9, "focus acceleration");
});

test("CameraShotEvaluator не оставляет final pose внутри safety-сферы", () => {
    const evaluator = new CorridorCameraShotEvaluator();
    const raw = createCorridorCameraPose();
    const safe = createCorridorCameraPose();
    const result = new CorridorCameraSafetyResult();
    const sourcePlanet = { center: new THREE.Vector3(0, 0, 0), radius: 50 };
    const input = createCameraInput({
        frame: {
            position: new THREE.Vector3(0, 0, 60),
            tangent: new THREE.Vector3(0, 0, 1),
            up: new THREE.Vector3(0, 1, 0),
        },
        profile: createCameraProfile({
            distance: 20,
            height: 0,
            lateral: 0,
            lookAhead: 8,
        }),
        sourcePlanet,
        safety: {
            enabled: true,
            spherePadding: 5,
            heroEndpointAllowance: 100,
            angularStep: THREE.MathUtils.degToRad(12),
            maxAngle: THREE.MathUtils.degToRad(96),
            radialGrowth: 1.25,
            radialAttempts: 3,
            sideHysteresis: 0.18,
            sideSwitchImprovement: 0.12,
        },
    });

    evaluator.evaluate(input, raw, safe, result);
    assert.ok(raw.position.distanceTo(sourcePlanet.center) < 55);
    assert.ok(safe.position.distanceTo(sourcePlanet.center) >= 55 - 1e-6);
    assert.equal(result.corrected, true);
    assert.equal(result.blocked, false);
});

test("CameraDirector начинает mode transition с предыдущей final pose без clamp-jump", () => {
    const director = new CorridorCameraDirector();
    const surfaceInput = createCameraInput();
    let snapshot = director.update(surfaceInput, 1 / 60);
    const previousFinal = {
        position: snapshot.final.position.clone(),
        lookAt: snapshot.final.lookAt.clone(),
        up: snapshot.final.up.clone(),
        fov: snapshot.final.fov,
    };
    const aimInput = createCameraInput({
        mode: "aim",
        profile: createCameraProfile({
            distance: 2400,
            height: 900,
            lateral: -750,
            lookAhead: 480,
            fov: 74,
            damping: 3,
            focusMaxLag: 120,
            operatorMaxLag: 160,
        }),
        transitionDuration: 0.48,
    });

    snapshot = director.update(aimInput, 1 / 60);
    assert.equal(snapshot.mode, "aim");
    assert.equal(snapshot.modeTransitionActive, true);
    assert.equal(snapshot.modeTransitionFrom, "surface");
    assert.equal(snapshot.modeTransitionTo, "aim");
    assertNear(snapshot.modeTransitionWeight, 0, 1e-9, "transition start weight");
    assertVectorNear(snapshot.final.position, previousFinal.position, 1e-9, "transition start position");
    assertVectorNear(snapshot.final.lookAt, previousFinal.lookAt, 1e-9, "transition start lookAt");
    assertVectorNear(snapshot.final.up, previousFinal.up, 1e-9, "transition start up");
    assertNear(snapshot.final.fov, previousFinal.fov, 1e-9, "transition start fov");
    assert.ok(snapshot.operatorTarget.distanceTo(previousFinal.position) > 1000);

    snapshot = director.update(aimInput, 0.24);
    assert.equal(snapshot.modeTransitionActive, true);
    assertNear(snapshot.modeTransitionWeight, 0.5, 1e-9, "transition midpoint weight");

    for (let frame = 0; frame < 30; frame += 1) snapshot = director.update(aimInput, 1 / 60);
    assert.equal(snapshot.modeTransitionActive, false);
    assertNear(snapshot.modeTransitionWeight, 1, 1e-9, "transition completion weight");
});

test("Camera pose residual сохраняет C2-границу и приходит в движущийся baseline", () => {
    const transition = new CorridorCameraPoseResidualTransition();
    const rendered = createCorridorCameraPose();
    rendered.position.set(4, 8, 12);
    rendered.lookAt.set(0, 2, 20);
    rendered.up.set(0, 1, 0);
    rendered.fov = 58;
    const renderedMotion = new CorridorCameraPoseKinematics();
    renderedMotion.positionVelocity.set(3, -1, 7);
    renderedMotion.positionAcceleration.set(0.5, 0, -0.25);
    renderedMotion.lookAtVelocity.set(1, 2, 5);
    renderedMotion.fovVelocity = 2;

    const baseline = createCorridorCameraPose();
    baseline.position.set(80, 50, -120);
    baseline.lookAt.set(20, 10, 40);
    baseline.up.set(0, 1, 0);
    baseline.fov = 72;
    const baselineMotion = new CorridorCameraPoseKinematics();
    baselineMotion.positionVelocity.set(-4, 3, 9);
    baselineMotion.positionAcceleration.set(1, -0.5, 0.25);
    baselineMotion.lookAtVelocity.set(2, 0, 6);
    baselineMotion.fovVelocity = -1;

    const sample = new CorridorCameraPoseTransitionSample();
    transition.configure(rendered, renderedMotion, baseline, baselineMotion, 0.8);
    transition.sampleElapsed(0, baseline, baselineMotion, sample);
    assertVectorNear(sample.pose.position, rendered.position, 1e-9, "residual start position");
    assertVectorNear(
        sample.kinematics.positionVelocity,
        renderedMotion.positionVelocity,
        1e-9,
        "residual start velocity",
    );
    assertVectorNear(
        sample.kinematics.positionAcceleration,
        renderedMotion.positionAcceleration,
        1e-9,
        "residual start acceleration",
    );
    assertNear(sample.pose.fov, rendered.fov, 1e-9, "residual start fov");
    assertNear(sample.kinematics.fovVelocity, renderedMotion.fovVelocity, 1e-9, "residual start fov velocity");

    baseline.position.addScaledVector(baselineMotion.positionVelocity, 0.8);
    baseline.lookAt.addScaledVector(baselineMotion.lookAtVelocity, 0.8);
    baseline.fov += baselineMotion.fovVelocity * 0.8;
    transition.sampleElapsed(0.8, baseline, baselineMotion, sample);
    assertVectorNear(sample.pose.position, baseline.position, 1e-9, "residual end position");
    assertVectorNear(
        sample.kinematics.positionVelocity,
        baselineMotion.positionVelocity,
        1e-9,
        "residual end velocity",
    );
    assertVectorNear(
        sample.kinematics.positionAcceleration,
        baselineMotion.positionAcceleration,
        1e-9,
        "residual end acceleration",
    );
    assertNear(sample.pose.fov, baseline.fov, 1e-9, "residual end fov");
});

test("CameraDirector не вставляет остановку при смене режима движущегося героя", () => {
    const director = new CorridorCameraDirector();
    const delta = 1 / 240;
    const frame = {
        position: new THREE.Vector3(0, 20, 0),
        tangent: new THREE.Vector3(0, 0, 1),
        up: new THREE.Vector3(0, 1, 0),
    };
    const surfaceInput = createCameraInput({
        frame,
        profile: createCameraProfile({ damping: 10 }),
        safety: { enabled: false },
    });
    let previous = new THREE.Vector3();
    let current = new THREE.Vector3();
    for (let index = 0; index < 240; index += 1) {
        frame.position.z += 90 * delta;
        previous.copy(current);
        current.copy(director.update(surfaceInput, delta).final.position);
    }
    const velocityBefore = current.clone().sub(previous).multiplyScalar(1 / delta);
    const tunnelInput = {
        ...surfaceInput,
        mode: "tunnel",
        profile: createCameraProfile({
            distance: 420,
            height: 90,
            lateral: -120,
            damping: 4,
            transitionDuration: 0.8,
        }),
        transitionDuration: 0.8,
    };
    const transitionStart = director.update(tunnelInput, delta).final.position.clone();
    assertVectorNear(transitionStart, current, 1e-9, "moving transition start");

    frame.position.z += 90 * delta;
    const transitionNext = director.update(tunnelInput, delta).final.position.clone();
    const velocityAfter = transitionNext.sub(transitionStart).multiplyScalar(1 / delta);
    assert.ok(
        velocityAfter.length() >= velocityBefore.length() * 0.75,
        `camera inserted a stop: before=${velocityBefore.toArray()} after=${velocityAfter.toArray()}`,
    );
    assert.ok(
        velocityAfter.dot(velocityBefore) > velocityBefore.lengthSq() * 0.75,
        `camera reversed transition velocity: before=${velocityBefore.toArray()} after=${velocityAfter.toArray()}`,
    );
    assert.ok(
        velocityAfter.distanceTo(velocityBefore) < velocityBefore.length() * 0.75,
        `camera transition impulse is too large: before=${velocityBefore.toArray()} after=${velocityAfter.toArray()}`,
    );
});

test("CameraDirector держит hard radius на каждом sample C2 mode transition", () => {
    const director = new CorridorCameraDirector();
    const delta = 1 / 120;
    const frame = {
        position: new THREE.Vector3(0, 30, 0),
        tangent: new THREE.Vector3(0, 0, 1),
        up: new THREE.Vector3(0, 1, 0),
    };
    const surfaceInput = createCameraInput({
        frame,
        profile: createCameraProfile({
            distance: 90,
            height: 20,
            maxHeroRadius: 130,
        }),
        safety: { enabled: false },
    });
    for (let index = 0; index < 60; index += 1) {
        frame.position.z += 80 * delta;
        director.update(surfaceInput, delta);
    }

    const overviewInput = createCameraInput({
        mode: "transfer",
        frame,
        profile: createCameraProfile({
            distance: 2600,
            height: 900,
            lateral: 700,
            lookAhead: 75,
            heroFramingRadius: 30,
            maxHeroRadius: 130,
            damping: 4,
        }),
        sourcePlanet: { center: new THREE.Vector3(-4200, 0, 0), radius: 900 },
        targetPlanet: { center: new THREE.Vector3(5600, 1200, 400), radius: 1400 },
        framingWeight: 1,
        transitionDuration: 0.8,
        safety: { enabled: false },
    });

    for (let index = 0; index < 180; index += 1) {
        frame.position.z += 80 * delta;
        const snapshot = director.update(overviewInput, delta);
        assert.ok(
            snapshot.final.position.distanceTo(frame.position) <= 130 + 1e-6,
            `camera escaped on transition sample ${index}`,
        );
        assert.ok(
            snapshot.final.lookAt.distanceTo(frame.position) <= 105 + 1e-6,
            `focus escaped on transition sample ${index}`,
        );
    }
});

test("CameraDirector плавно уменьшает radius-envelope без first-frame clamp-jump", () => {
    const director = new CorridorCameraDirector();
    const frame = {
        position: new THREE.Vector3(0, 0, 0),
        tangent: new THREE.Vector3(0, 0, 1),
        up: new THREE.Vector3(0, 1, 0),
    };
    const largeInput = createCameraInput({
        mode: "aim",
        frame,
        profile: createCameraProfile({
            distance: 800,
            height: 0,
            lateral: 0,
            maxHeroRadius: 1000,
            damping: 12,
        }),
        framingWeight: 0,
        safety: { enabled: false },
    });
    const before = director.update(largeInput, 0).final.position.clone();
    assertNear(before.distanceTo(frame.position), 800, 1e-6, "large profile radius");

    const smallInput = createCameraInput({
        mode: "tunnel",
        frame,
        profile: createCameraProfile({
            distance: 80,
            height: 0,
            lateral: 0,
            maxHeroRadius: 100,
            damping: 12,
        }),
        framingWeight: 0,
        transitionDuration: 0.8,
        safety: { enabled: false },
    });
    let snapshot = director.update(smallInput, 1 / 120);
    assertNear(snapshot.modeTransitionWeight, 0, 1e-9, "shrink transition start weight");
    assertVectorNear(snapshot.final.position, before, 1e-9, "shrink transition first pose");

    for (let index = 0; index < 100; index += 1) {
        snapshot = director.update(smallInput, 1 / 120);
        const envelope = THREE.MathUtils.lerp(
            1000,
            100,
            smootherstep01(snapshot.modeTransitionWeight),
        );
        assert.ok(
            snapshot.final.position.distanceTo(frame.position) <= envelope + 1e-6,
            `camera escaped shrinking envelope on sample ${index}`,
        );
    }
    assert.equal(snapshot.modeTransitionActive, false);
    assert.ok(snapshot.final.position.distanceTo(frame.position) <= 100 + 1e-6);
});

test("CameraDirector даёт observer handoff приоритет и snap детерминированно отменяет transitions", () => {
    const director = new CorridorCameraDirector();
    const surfaceInput = createCameraInput();
    const aimInput = createCameraInput({
        mode: "aim",
        profile: createCameraProfile({ distance: 1800, height: 600 }),
        transitionDuration: 0.48,
    });
    director.update(surfaceInput, 1 / 60);
    director.update(aimInput, 1 / 60);
    assert.equal(director.snapshot.modeTransitionActive, true);

    const observer = new THREE.PerspectiveCamera(67, 16 / 9, 0.1, 10000);
    observer.position.set(-800, 420, -350);
    observer.up.set(0, 1, 0);
    const observerTarget = new THREE.Vector3(20, 10, 120);
    director.beginObserverHandoff(observer, observerTarget, 0.4);
    let snapshot = director.update(aimInput, 0.1);
    assert.equal(snapshot.handoffActive, true);
    assert.equal(snapshot.modeTransitionActive, false);
    assert.ok(snapshot.handoffWeight > 0 && snapshot.handoffWeight < 1);

    snapshot = director.update({ ...surfaceInput, snap: true }, 0);
    assert.equal(snapshot.handoffActive, false);
    assert.equal(snapshot.modeTransitionActive, false);
    assertNear(snapshot.handoffWeight, 1, 1e-9, "snap handoff weight");
    assertNear(snapshot.modeTransitionWeight, 1, 1e-9, "snap transition weight");
    assertVectorNear(snapshot.final.position, snapshot.safety.position, 1e-9, "snap final position");
    assertVectorNear(snapshot.final.lookAt, snapshot.safety.lookAt, 1e-9, "snap final lookAt");
    assertNear(snapshot.final.fov, snapshot.safety.fov, 1e-9, "snap final fov");
});

test("CameraDirector возвращает далёкую observer pose через плавную radius-envelope", () => {
    const director = new CorridorCameraDirector();
    const input = createCameraInput({
        frame: {
            position: new THREE.Vector3(0, 0, 0),
            tangent: new THREE.Vector3(0, 0, 1),
            up: new THREE.Vector3(0, 1, 0),
        },
        profile: createCameraProfile({
            distance: 80,
            height: 0,
            lateral: 0,
            maxHeroRadius: 100,
            damping: 10,
        }),
        safety: { enabled: false },
    });
    director.update(input, 0);
    const observer = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 10000);
    observer.position.set(800, 0, 0);
    const observerTarget = new THREE.Vector3(0, 0, 0);
    director.beginObserverHandoff(observer, observerTarget, 0.5);

    let snapshot = director.update(input, 0);
    assertVectorNear(snapshot.final.position, observer.position, 1e-9, "observer first pose");
    for (let index = 0; index < 65; index += 1) {
        snapshot = director.update(input, 1 / 120);
        const envelope = THREE.MathUtils.lerp(
            800,
            100,
            smootherstep01(snapshot.handoffWeight),
        );
        assert.ok(
            snapshot.final.position.distanceTo(input.frame.position) <= envelope + 1e-6,
            `observer escaped handoff envelope on sample ${index}`,
        );
    }
    assert.equal(snapshot.handoffActive, false);
    assert.ok(snapshot.final.position.distanceTo(input.frame.position) <= 100 + 1e-6);
});

test("Corridor принимает внешний world-flow boundary без потери P/V и transverse derivatives", () => {
    const controller = createMotionController();
    const origin = new THREE.Vector3(10, 20, 30);
    const sampler = createLinearSampler(
        origin,
        new THREE.Vector3(0, 0, 1),
        new THREE.Vector3(0, 1, 0),
    );
    controller.rebase(sampler, 50, 0, 0, {
        macroSteerU: 0.35,
        macroSteerV: -0.2,
        macroHoldTime: 0.65,
    });
    const boundary = {
        position: new THREE.Vector3(16, 16, 30),
        velocity: new THREE.Vector3(7, -3, 80),
        speed: 80,
    };

    controller.adoptWorldFlowState(sampler, boundary);
    assertVectorNear(controller.state.position, boundary.position, 1e-9, "corridor boundary position");
    assertVectorNear(controller.state.velocity, boundary.velocity, 1e-9, "corridor boundary velocity");
    assertNear(controller.state.u, 6, 1e-9, "corridor boundary u");
    assertNear(controller.state.v, -4, 1e-9, "corridor boundary v");
    assertNear(controller.state.speed, 80, 1e-9, "corridor boundary speed");
    assertNear(controller.state.uVelocity, 7, 1e-9, "corridor boundary uVelocity");
    assertNear(controller.state.vVelocity, -3, 1e-9, "corridor boundary vVelocity");
    assertNear(controller.state.macroSteerU, 0.35, 1e-9, "corridor macroSteerU");
    assertNear(controller.state.macroSteerV, -0.2, 1e-9, "corridor macroSteerV");
    assertNear(controller.state.macroHoldTime, 0.65, 1e-9, "corridor macroHoldTime");

    controller.setSpeed(999, sampler);
    assertNear(controller.state.speed, 200, 1e-9, "corridor clamped speed");
    assertVectorNear(
        controller.state.velocity,
        new THREE.Vector3(7, -3, 200),
        1e-9,
        "corridor synchronized velocity",
    );
});

test("Surface принимает world-flow boundary без сброса radial и turn derivatives", () => {
    const { PlanetSurfaceNavigator } = require("../Corridor/PlanetSurfaceNavigator.ts");
    const surface = new PlanetSurfaceNavigator({
        cruiseSpeed: 70,
        minSpeed: 0,
        maxSpeed: 200,
        acceleration: 3,
        braking: 3,
        turnRate: 2,
        turnResponse: 2,
        minAltitude: 0,
        maxAltitude: 100,
        altitudeSpeed: 30,
        altitudeResponse: 2,
    });
    const boundary = {
        position: new THREE.Vector3(0, 130, 0),
        velocity: new THREE.Vector3(0, 5, 70),
        tangent: new THREE.Vector3(0, 0, 1),
        up: new THREE.Vector3(0, 1, 0),
        angularVelocity: new THREE.Vector3(0, 0.4, 0),
        speed: Math.hypot(5, 70),
        routeDistance: 420,
    };

    surface.adoptWorldFlowState(new THREE.Vector3(), 100, boundary);
    assertVectorNear(surface.position, boundary.position, 1e-9, "surface boundary position");
    assertVectorNear(surface.velocity, boundary.velocity, 1e-9, "surface boundary velocity");
    assertVectorNear(surface.forward, new THREE.Vector3(0, 0, 1), 1e-9, "surface forward");
    assertNear(surface.altitude, 30, 1e-9, "surface altitude");
    assertNear(surface.speed, 70, 1e-9, "surface tangent speed");
    assertNear(surface.altitudeVelocity, 5, 1e-9, "surface altitude velocity");
    assertNear(surface.turnVelocity, 0.4, 1e-9, "surface turn velocity");
    assertNear(surface.travelled, 420, 1e-9, "surface travelled");

    surface.update(1 / 60, { steer: 0, vertical: 0, throttle: 0 });
    assert.ok(surface.altitudeVelocity > 0, "surface radial derivative was reset");
    assert.ok(surface.turnVelocity > 0, "surface turn derivative was reset");
});
