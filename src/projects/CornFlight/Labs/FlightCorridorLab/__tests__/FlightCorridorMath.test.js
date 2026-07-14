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
