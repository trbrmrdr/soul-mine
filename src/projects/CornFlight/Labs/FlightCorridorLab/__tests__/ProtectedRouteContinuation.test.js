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

const THREE = require("three");
const {
    ProtectedRouteContinuationSegment,
    RouteKinematicSample,
} = require("../Corridor/Route/ProtectedRouteContinuationSegment.ts");
const {
    InterplanetRoutePlan,
} = require("../Corridor/InterplanetRoutePlan.ts");
const {
    ProtectedRouteCorridorSampler,
} = require("../Corridor/Route/ProtectedRouteCorridorSampler.ts");
const {
    CorridorSample,
} = require("../Corridor/CorridorTypes.ts");

const ROUTE_SETTINGS = {
    radiusU: 28,
    radiusV: 24,
    safetyRadius: 4,
    captureRadius: 18,
    arcLengthSamples: 128,
    frameSegments: 48,
    surfaceContinuationDistance: 30,
    departureLift: 35,
    arrivalContinuationDistance: 75,
    arrivalLift: 28,
    aimLateral: 120,
    aimVertical: 90,
    boostDistance: 140,
    protectedDistance: 24,
    joinGuardDistance: 220,
};

function boundary(position, velocity, acceleration) {
    return { position, velocity, acceleration };
}

function assertNear(actual, expected, epsilon = 1e-8, label = "value") {
    assert.ok(
        Math.abs(actual - expected) <= epsilon,
        `${label}: expected ${expected}, received ${actual}`,
    );
}

function assertVectorNear(actual, expected, epsilon = 1e-8, label = "vector") {
    assertNear(actual.x, expected.x, epsilon, `${label}.x`);
    assertNear(actual.y, expected.y, epsilon, `${label}.y`);
    assertNear(actual.z, expected.z, epsilon, `${label}.z`);
}

function buildInterplanetRoute() {
    return new InterplanetRoutePlan().build({
        startPosition: new THREE.Vector3(0, 100, 0),
        startTangent: new THREE.Vector3(1, 0, 0),
        startUp: new THREE.Vector3(0, 1, 0),
        source: { center: new THREE.Vector3(0, 0, 0), radius: 100 },
        target: { center: new THREE.Vector3(1200, 0, 0), radius: 130 },
        altitude: 0,
        aimX: 0.2,
        aimY: -0.1,
        boost: 0,
        settings: ROUTE_SETTINGS,
    });
}

function configureComposite(route) {
    const startSample = route.sample(0, new CorridorSample());
    const joinSample = route.sample(route.firstJoinDistance, new CorridorSample());
    const start = boundary(
        startSample.position.clone(),
        startSample.tangent.clone().multiplyScalar(82),
        new THREE.Vector3(1.5, -2, 0.75),
    );
    const join = boundary(
        joinSample.position.clone(),
        joinSample.tangent.clone().multiplyScalar(88),
        new THREE.Vector3(-0.75, 1.25, 2),
    );
    const composite = new ProtectedRouteCorridorSampler().configure({
        route,
        routeJoinDistance: route.firstJoinDistance,
        start,
        join,
        startUp: startSample.up,
        durationSeconds: 3.4,
        joinGuardDistance: ROUTE_SETTINGS.joinGuardDistance,
        arcLengthSamples: 192,
    });
    return { composite, start, join, startSample, joinSample };
}

test("Protected continuation сохраняет точные P/V/A на обеих C2-границах", () => {
    const start = boundary(
        new THREE.Vector3(12, -4, 8),
        new THREE.Vector3(74, 5, -2),
        new THREE.Vector3(3, -1, 0.5),
    );
    const join = boundary(
        new THREE.Vector3(430, 90, -30),
        new THREE.Vector3(82, -7, 4),
        new THREE.Vector3(-2, 0.75, 1.25),
    );
    const segment = new ProtectedRouteContinuationSegment().configure({
        start,
        join,
        durationSeconds: 3.2,
        joinGuardDistance: 180,
        arcLengthSamples: 192,
    });
    const sample = new RouteKinematicSample();

    assert.equal(segment.sampleElapsed(0, sample), sample);
    assertVectorNear(sample.position, start.position, 1e-12, "start position");
    assertVectorNear(sample.velocity, start.velocity, 1e-12, "start velocity");
    assertVectorNear(sample.acceleration, start.acceleration, 1e-12, "start acceleration");

    assert.equal(segment.sampleElapsed(segment.durationSeconds, sample), sample);
    assertVectorNear(sample.position, segment.join.position, 1e-12, "join position");
    assertVectorNear(sample.velocity, join.velocity, 1e-12, "join velocity");
    assertVectorNear(sample.acceleration, join.acceleration, 1e-12, "join acceleration");

    segment.sampleDistance(segment.joinDistance, sample);
    assertVectorNear(sample.position, segment.join.position, 1e-12, "distance join position");
    assertVectorNear(sample.velocity, join.velocity, 1e-12, "distance join velocity");
    assertVectorNear(sample.acceleration, join.acceleration, 1e-12, "distance join acceleration");
});

test("Protected continuation выносит единственный новый join за guard и не создаёт внутренних узлов", () => {
    const guard = 240;
    const start = boundary(
        new THREE.Vector3(10, 20, 30),
        new THREE.Vector3(50, 0, 0),
        new THREE.Vector3(0, 2, 0),
    );
    const segment = new ProtectedRouteContinuationSegment().configure({
        start,
        join: boundary(
            new THREE.Vector3(-20, 80, 35),
            new THREE.Vector3(45, 8, 0),
            new THREE.Vector3(0, 0, 0),
        ),
        durationSeconds: 2.4,
        joinGuardDistance: guard,
    });
    const knotDistances = new Float64Array(2);

    assert.equal(segment.copyKnotDistancesTo(knotDistances), 2);
    assert.equal(segment.knotCount, 2);
    assert.equal(knotDistances[0], 0);
    assert.equal(knotDistances[1], segment.joinDistance);
    assert.ok(segment.joinDistance >= guard, "join arc-length должен лежать за guard");
    assert.ok(
        segment.join.position.clone().sub(start.position).dot(start.velocity.clone().normalize()) >= guard,
        "join должен продолжать фактическое направление движения",
    );
    assert.equal(
        Array.from(knotDistances).some((distance) => distance > 0 && distance < guard),
        false,
        "внутри guard не должно быть нового knot/anchor",
    );
});

test("Interplanet и miss routes держат первый semantic join за joinGuardDistance", () => {
    const interplanet = buildInterplanetRoute();
    assert.equal(interplanet.joinGuardDistance, ROUTE_SETTINGS.joinGuardDistance);
    assert.ok(
        interplanet.firstJoinDistance >= ROUTE_SETTINGS.joinGuardDistance - 0.001,
        `interplanet first join ${interplanet.firstJoinDistance}`,
    );

    const miss = new InterplanetRoutePlan().buildMissContinuation({
        startPosition: new THREE.Vector3(0, 0, 0),
        startTangent: new THREE.Vector3(0, 0, 1),
        startUp: new THREE.Vector3(0, 1, 0),
        distance: 100,
        aimX: 0.7,
        aimY: -0.4,
        settings: ROUTE_SETTINGS,
    });
    assert.equal(miss.joinGuardDistance, ROUTE_SETTINGS.joinGuardDistance);
    assert.ok(
        miss.firstJoinDistance >= ROUTE_SETTINGS.joinGuardDistance - 0.001,
        `miss first join ${miss.firstJoinDistance}`,
    );
});

test("Protected route composite сохраняет P/V/A старта и точно входит во frame готового route", () => {
    const route = buildInterplanetRoute();
    const { composite, start, join, joinSample } = configureComposite(route);
    const kinematic = new RouteKinematicSample();

    composite.prefix.sampleElapsed(0, kinematic);
    assertVectorNear(kinematic.position, start.position, 1e-12, "composite start position");
    assertVectorNear(kinematic.velocity, start.velocity, 1e-12, "composite start velocity");
    assertVectorNear(kinematic.acceleration, start.acceleration, 1e-12, "composite start acceleration");

    composite.prefix.sampleElapsed(composite.prefix.durationSeconds, kinematic);
    assertVectorNear(kinematic.position, joinSample.position, 1e-10, "prefix join position");
    assertVectorNear(kinematic.velocity, join.velocity, 1e-9, "prefix join velocity");
    assertVectorNear(kinematic.acceleration, join.acceleration, 1e-10, "prefix join acceleration");

    const exactJoin = composite.sample(composite.joinDistance, new CorridorSample());
    assertVectorNear(exactJoin.position, joinSample.position, 1e-9, "exact route join position");
    assertVectorNear(exactJoin.tangent, joinSample.tangent, 1e-9, "exact route join tangent");
    assertVectorNear(exactJoin.up, joinSample.up, 1e-9, "exact route join up");
    assertVectorNear(exactJoin.right, joinSample.right, 1e-9, "exact route join right");
    assertNear(
        Math.abs(exactJoin.orientation.dot(joinSample.orientation)),
        1,
        1e-9,
        "exact route join orientation",
    );

    const centerlinePosition = new THREE.Vector3();
    const centerlineTangent = new THREE.Vector3();
    composite.sampleCenterline(composite.joinDistance, centerlinePosition, centerlineTangent);
    assertVectorNear(centerlinePosition, joinSample.position, 1e-9, "join centerline position");
    assertVectorNear(centerlineTangent, joinSample.tangent, 1e-9, "join centerline tangent");
});

test("Protected route composite не создаёт knot внутри guard и непрерывен возле join", () => {
    const route = buildInterplanetRoute();
    const { composite } = configureComposite(route);
    const knotDistances = new Float64Array(2);
    composite.prefix.copyKnotDistancesTo(knotDistances);

    assert.ok(composite.firstJoinDistance >= ROUTE_SETTINGS.joinGuardDistance - 0.01);
    assert.equal(knotDistances[0], 0);
    assert.equal(knotDistances[1], composite.firstJoinDistance);
    assert.equal(
        Array.from(knotDistances).some((distance) => distance > 0
            && distance < ROUTE_SETTINGS.joinGuardDistance - 0.01),
        false,
    );

    const before = composite.sample(composite.joinDistance - 0.01, new CorridorSample());
    const at = composite.sample(composite.joinDistance, new CorridorSample());
    const after = composite.sample(composite.joinDistance + 0.01, new CorridorSample());
    assert.ok(before.position.distanceTo(at.position) < 0.03, "нет скачка позиции перед join");
    assert.ok(at.position.distanceTo(after.position) < 0.03, "нет скачка позиции после join");
    assert.ok(before.tangent.dot(at.tangent) > 0.99999, "tangent непрерывен перед join");
    assert.ok(at.tangent.dot(after.tangent) > 0.99999, "tangent непрерывен после join");
    assert.ok(before.up.dot(at.up) > 0.9999, "up мягко приходит в route frame");
});

test("Protected route composite корректно отображает distance и semantic metadata", () => {
    const route = buildInterplanetRoute();
    const { composite } = configureComposite(route);

    assertNear(
        composite.length,
        composite.prefix.length + route.length - route.firstJoinDistance,
        1e-8,
        "composite length",
    );
    const routeDistances = [0, route.firstJoinDistance * 0.4, route.firstJoinDistance, route.length * 0.7, route.length];
    for (const routeDistance of routeDistances) {
        const compositeDistance = composite.compositeDistanceForRouteDistance(routeDistance);
        assertNear(
            composite.routeDistanceAt(compositeDistance),
            routeDistance,
            1e-7,
            `distance roundtrip ${routeDistance}`,
        );
    }

    assert.equal(composite.hasLanding, route.hasLanding);
    assert.equal(composite.protectedDistance, route.protectedDistance);
    assertNear(
        composite.captureStartDistance,
        composite.compositeDistanceForRouteDistance(route.captureStartDistance),
        1e-8,
        "capture start mapping",
    );
    assertVectorNear(composite.landingPosition, route.landingPosition, 1e-12, "landing position");
    assertVectorNear(composite.landingTangent, route.landingTangent, 1e-12, "landing tangent");
    assertVectorNear(composite.landingUp, route.landingUp, 1e-12, "landing up");
    assertVectorNear(composite.landingRight, route.landingRight, 1e-12, "landing right");

    const revision = composite.geometryRevision;
    route.build({
        startPosition: new THREE.Vector3(0, 100, 0),
        startTangent: new THREE.Vector3(1, 0, 0),
        startUp: new THREE.Vector3(0, 1, 0),
        source: { center: new THREE.Vector3(0, 0, 0), radius: 100 },
        target: { center: new THREE.Vector3(1200, 0, 0), radius: 130 },
        altitude: 0,
        aimX: 0.25,
        aimY: -0.1,
        boost: 0,
        settings: ROUTE_SETTINGS,
    });
    assert.ok(composite.geometryRevision > revision, "delegated route revision меняет composite revision");
    assertNear(
        composite.length,
        composite.prefix.length + Math.max(0, route.length - composite.routeJoinDistance),
        1e-8,
        "live composite length",
    );
    assertNear(composite.routeDistanceAt(composite.length), route.length, 1e-8, "live route end mapping");
    assertNear(composite.sample(composite.length, new CorridorSample()).progress, 1, 1e-12, "live progress");
});

test("Protected route composite отклоняет semantic join внутри guard", () => {
    const route = buildInterplanetRoute();
    const startSample = route.sample(0, new CorridorSample());
    const joinSample = route.sample(100, new CorridorSample());
    assert.throws(() => new ProtectedRouteCorridorSampler().configure({
        route,
        routeJoinDistance: 100,
        start: boundary(
            startSample.position,
            startSample.tangent.clone().multiplyScalar(80),
            new THREE.Vector3(),
        ),
        join: boundary(
            joinSample.position,
            joinSample.tangent.clone().multiplyScalar(80),
            new THREE.Vector3(),
        ),
        startUp: startSample.up,
        durationSeconds: 2,
        joinGuardDistance: ROUTE_SETTINGS.joinGuardDistance,
    }), /join guard/);
});
