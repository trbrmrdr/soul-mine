const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const THREE = require("three");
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
    AsteroidSlingshotPlanner,
    MOVEMENT_DOMAIN,
    MovementBoundaryState,
    MovementRoute,
    MovementRoutePlanner,
    MovementRouteSample,
    WORLD_FLOW_FREE_FLIGHT_TARGET_ID,
    WorldFlowMovementSimulation,
    WorldRegionGraph,
} = require("../index.ts");
const { WorldFlowMovementCamera } = require("../../WorldFlowMovementCamera.ts");

function assertNear(actual, expected, epsilon = 1e-7, label = "value") {
    assert.ok(
        Math.abs(actual - expected) <= epsilon,
        `${label}: expected ${expected}, received ${actual}`,
    );
}

function assertVectorNear(actual, expected, epsilon = 1e-7, label = "vector") {
    assertNear(actual.x, expected.x, epsilon, `${label}.x`);
    assertNear(actual.y, expected.y, epsilon, `${label}.y`);
    assertNear(actual.z, expected.z, epsilon, `${label}.z`);
}

function createBoundary(position, velocity, acceleration, up = new THREE.Vector3(0, 1, 0)) {
    const boundary = new MovementBoundaryState();
    boundary.position.copy(position);
    boundary.velocity.copy(velocity);
    boundary.acceleration.copy(acceleration);
    boundary.up.copy(up);
    return boundary;
}

test("seeded world graph воспроизводит планеты, астероиды и occupied chunks", () => {
    const settings = {
        seed: "world-flow-test",
        planetCount: 7,
        asteroidCount: 30,
        boundsHalfExtentX: 4200,
        boundsHalfExtentY: 2600,
        boundsHalfExtentZ: 3900,
    };
    const first = new WorldRegionGraph().generate(settings);
    const second = new WorldRegionGraph().generate(settings);
    const different = new WorldRegionGraph().generate({ ...settings, seed: "different" });

    assert.deepEqual(first.createSnapshot(), second.createSnapshot());
    assert.notDeepEqual(first.createSnapshot(), different.createSnapshot());
    assert.ok(first.planets.length >= 6);
    assert.equal(first.asteroids.length, settings.asteroidCount);
    assert.ok(first.chunks.length > 0);

    for (const region of [...first.planets, ...first.asteroids]) {
        assert.ok(region.center.x >= first.boundsMin.x && region.center.x <= first.boundsMax.x);
        assert.ok(region.center.y >= first.boundsMin.y && region.center.y <= first.boundsMax.y);
        assert.ok(region.center.z >= first.boundsMin.z && region.center.z <= first.boundsMax.z);
        const chunk = first.getChunk(region.chunkId);
        assert.ok(chunk, `missing chunk ${region.chunkId}`);
        assert.ok(chunk.regionIds.includes(region.id));
    }
});

test("transfer route начинает движение с фактических P/V/A и C2 проходит joins", () => {
    const world = new WorldRegionGraph().generate({ seed: 99, planetCount: 6, asteroidCount: 8 });
    const targetPlanet = world.planets[2];
    const start = createBoundary(
        new THREE.Vector3(15, 270, -35),
        new THREE.Vector3(72, 6, -3),
        new THREE.Vector3(1.5, -0.75, 0.25),
    );
    const route = new MovementRoute();
    new MovementRoutePlanner({ arcLengthSamples: 128 }).planTransfer(
        start,
        world.planets[0],
        targetPlanet,
        0.35,
        -0.2,
        route,
    );
    const sample = route.sampleDistance(0, new MovementRouteSample());
    assertVectorNear(sample.position, start.position, 1e-12, "start position");
    assertVectorNear(sample.velocity, start.velocity, 1e-12, "start velocity");
    assertVectorNear(sample.acceleration, start.acceleration, 1e-12, "start acceleration");
    const timeStart = route.sampleElapsed(0, new MovementRouteSample());
    const timeEnd = route.sampleElapsed(route.durationSeconds, new MovementRouteSample());
    assertVectorNear(timeStart.position, start.position, 1e-12, "elapsed start position");
    assertNear(timeEnd.distance, route.length, 1e-7, "elapsed end distance");

    for (let joinIndex = 0; joinIndex < route.segmentCount - 1; joinIndex += 1) {
        const join = route.getSegmentEndDistance(joinIndex);
        const epsilon = Math.min(0.0001, route.length * 1e-8);
        const before = route.sampleDistance(join - epsilon, new MovementRouteSample());
        const after = route.sampleDistance(join + epsilon, new MovementRouteSample());
        assert.ok(before.position.distanceTo(after.position) < 0.001, `position jump at ${joinIndex}`);
        assert.ok(before.velocity.distanceTo(after.velocity) < 0.01, `C1 break at ${joinIndex}`);
        assert.ok(before.acceleration.distanceTo(after.acceleration) < 0.1, `C2 break at ${joinIndex}`);
    }

    let previous = route.sampleDistance(0, new MovementRouteSample()).position.clone();
    const stepLimit = route.length / 80;
    for (let index = 1; index <= 400; index += 1) {
        const current = route.sampleNormalized(index / 400, new MovementRouteSample());
        assert.ok(Number.isFinite(current.position.x + current.position.y + current.position.z));
        assert.ok(current.position.distanceTo(previous) < stepLimit, `teleport at sample ${index}`);
        previous.copy(current.position);
    }
});

test("surface route — полный C2 loop без полигонального шва и входа в планету", () => {
    const world = new WorldRegionGraph().generate({ seed: 2026, planetCount: 6, asteroidCount: 0 });
    const planet = world.planets[0];
    const orbitRadius = planet.radius + planet.surfaceAltitude;
    const speed = 180;
    const start = createBoundary(
        planet.center.clone().add(new THREE.Vector3(0, orbitRadius, 0)),
        new THREE.Vector3(speed, 0, 0),
        new THREE.Vector3(0, -speed * speed / orbitRadius, 0),
    );
    const route = new MovementRoute();
    new MovementRoutePlanner({ surfaceSpeed: speed, arcLengthSamples: 128 })
        .planSurface(start, planet, 0, 0, route);

    assert.equal(route.segmentCount, 8);
    assertNear(route.length, Math.PI * 2 * orbitRadius, orbitRadius * 0.02, "full orbit length");
    const end = route.sampleDistance(route.length, new MovementRouteSample());
    assertVectorNear(end.position, start.position, 1e-8, "loop position");
    assertVectorNear(end.velocity, start.velocity, 1e-8, "loop velocity");
    assertVectorNear(end.acceleration, start.acceleration, 1e-7, "loop acceleration");

    for (let index = 0; index <= 720; index += 1) {
        const sample = route.sampleNormalized(index / 720, new MovementRouteSample());
        assert.ok(
            sample.position.distanceTo(planet.center) >= planet.radius + 16,
            `surface route entered planet at ${index}`,
        );
    }
});

test("transfer planner repairs every sampled planet collider", () => {
    const planner = new MovementRoutePlanner({
        surfaceSpeed: 180,
        transferSpeed: 520,
        arrivalSpeed: 180,
        departureDistance: 416,
        departureLift: 208,
        routeBend: 0.42,
        arcLengthSamples: 64,
    });
    const route = new MovementRoute();
    const sample = new MovementRouteSample();
    for (let seed = 1; seed <= 8; seed += 1) {
        const world = new WorldRegionGraph().generate({ seed, planetCount: 8, asteroidCount: 0 });
        for (const source of world.planets) {
            const orbitRadius = source.radius + source.surfaceAltitude;
            const start = createBoundary(
                source.center.clone().add(new THREE.Vector3(0, orbitRadius, 0)),
                new THREE.Vector3(180, 0, 0),
                new THREE.Vector3(0, -180 * 180 / orbitRadius, 0),
            );
            for (const target of world.planets) {
                if (target === source) continue;
                planner.planTransfer(start, source, target, 0, 0, route, world.planets);
                for (let index = 0; index <= 140; index += 1) {
                    route.sampleNormalized(index / 140, sample);
                    for (const obstacle of world.planets) {
                        assert.ok(
                            sample.position.distanceTo(obstacle.center) >= obstacle.radius + 15.5,
                            `route entered ${obstacle.id}; seed=${seed}, ${source.id}->${target.id}`,
                        );
                    }
                }
            }
        }
    }
});

test("protected commit сохраняет prefix и перестраивает только editable tail", () => {
    const planner = new MovementRoutePlanner({ protectedDistance: 180, arcLengthSamples: 128 });
    const start = createBoundary(
        new THREE.Vector3(-20, 40, 10),
        new THREE.Vector3(84, 2, 5),
        new THREE.Vector3(0.25, -0.1, 0.05),
    );
    const active = new MovementRoute();
    const candidate = new MovementRoute();
    const committed = new MovementRoute();
    planner.planOpenSpace(start, 0, 0, active);
    const currentDistance = active.length * 0.12;
    const protectedDistance = active.length * 0.24;
    const movingBoundary = active.sampleDistance(currentDistance, new MovementRouteSample());
    planner.planOpenSpace(movingBoundary, 0.9, -0.65, candidate);
    const split = planner.commitCandidate(
        active,
        currentDistance,
        protectedDistance,
        committed,
    );
    assertNear(split, currentDistance + protectedDistance, 1e-9, "split");

    const protectedSamples = [0, currentDistance * 0.5, currentDistance, split * 0.85, split];
    for (const distance of protectedSamples) {
        const expected = active.sampleDistance(distance, new MovementRouteSample());
        const actual = committed.sampleDistance(distance, new MovementRouteSample());
        assertVectorNear(actual.position, expected.position, 1e-8, `prefix position ${distance}`);
        assertVectorNear(actual.velocity, expected.velocity, 1e-8, `prefix velocity ${distance}`);
        assertVectorNear(actual.acceleration, expected.acceleration, 1e-7, `prefix acceleration ${distance}`);
    }
    const epsilon = 0.0001;
    const before = committed.sampleDistance(split - epsilon, new MovementRouteSample());
    const after = committed.sampleDistance(split + epsilon, new MovementRouteSample());
    assert.ok(before.position.distanceTo(after.position) < 0.001, "protected join teleported");
    assert.ok(before.velocity.distanceTo(after.velocity) < 0.01, "protected join lost C1");
    assert.ok(before.acceleration.distanceTo(after.acceleration) < 0.1, "protected join lost C2");
    assert.ok(
        committed.sampleDistance(committed.length, new MovementRouteSample()).position
            .distanceTo(active.sampleDistance(active.length, new MovementRouteSample()).position) > 100,
        "editable tail did not change",
    );
});

test("asteroid slingshot содержит касательную дугу и C2 departure к планете", () => {
    const world = new WorldRegionGraph().generate({ seed: 404, planetCount: 6, asteroidCount: 20 });
    const asteroid = world.asteroids[0];
    const targetPlanet = world.planets[3];
    const start = createBoundary(
        asteroid.center.clone().add(new THREE.Vector3(-420, 70, 0)),
        new THREE.Vector3(18, 0, 92),
        new THREE.Vector3(0.4, -0.2, 0.1),
    );
    const route = new MovementRoute();
    const settings = {
        slingshotClearance: 58,
        slingshotArcRadians: Math.PI * 1.2,
        arcLengthSamples: 160,
    };
    new AsteroidSlingshotPlanner(settings).plan({
        start,
        asteroid,
        targetPlanet,
        boost: 1.3,
    }, route);

    assert.equal(route.segmentCount, 3);
    assert.equal(route.getSegmentPhase(1), "slingshot-arc");
    const arcStart = route.getSegmentStartDistance(1);
    const arcEnd = route.getSegmentEndDistance(1);
    const orbitRadius = asteroid.radius + settings.slingshotClearance;
    for (const distance of [arcStart + 0.001, (arcStart + arcEnd) * 0.5, arcEnd - 0.001]) {
        const sample = route.sampleDistance(distance, new MovementRouteSample());
        const radial = sample.position.clone().sub(asteroid.center);
        assertNear(radial.length(), orbitRadius, 0.001, "slingshot radius");
        assertNear(radial.dot(sample.velocity), 0, 0.05, "slingshot tangent");
    }

    for (const join of [arcStart, arcEnd]) {
        const before = route.sampleDistance(join - 0.0001, new MovementRouteSample());
        const after = route.sampleDistance(join + 0.0001, new MovementRouteSample());
        assert.ok(before.position.distanceTo(after.position) < 0.002, "slingshot join teleported");
        assert.ok(before.velocity.distanceTo(after.velocity) < 0.03, "slingshot join lost C1");
        assert.ok(before.acceleration.distanceTo(after.acceleration) < 0.4, "slingshot join lost C2");
    }

    const end = route.sampleDistance(route.length, new MovementRouteSample());
    assertNear(
        end.position.distanceTo(targetPlanet.center),
        targetPlanet.radius + targetPlanet.surfaceAltitude,
        0.001,
        "planet landing radius",
    );
});

test("facade exposes three explicit editor scenarios and deterministic simulation", () => {
    const first = new WorldFlowMovementSimulation({ world: { seed: 8128, asteroidCount: 12 } });
    const second = new WorldFlowMovementSimulation({ world: { seed: 8128, asteroidCount: 12 } });
    assert.equal(first.startScenario(MOVEMENT_DOMAIN.OPEN_SPACE), true);
    assert.equal(second.startScenario(MOVEMENT_DOMAIN.OPEN_SPACE), true);
    for (let frame = 0; frame < 180; frame += 1) {
        const intent = { steerX: 0.35, steerY: -0.2, throttle: 0.1 };
        first.update(1 / 60, intent);
        second.update(1 / 60, intent);
    }
    assertVectorNear(first.state.position, second.state.position, 1e-9, "deterministic position");
    assertVectorNear(first.state.velocity, second.state.velocity, 1e-9, "deterministic velocity");
    assert.equal(first.snapshot.mode, MOVEMENT_DOMAIN.OPEN_SPACE);
    assert.ok(first.snapshot.activeRouteLength > 0);
    assert.equal(first.startScenario(MOVEMENT_DOMAIN.TRANSFER_CORRIDOR), true);
    assert.equal(first.activeRoute.domain, MOVEMENT_DOMAIN.TRANSFER_CORRIDOR);
    assert.equal(first.startScenario(MOVEMENT_DOMAIN.PLANET_SURFACE), true);
    assert.equal(first.activeRoute.domain, MOVEMENT_DOMAIN.PLANET_SURFACE);
});

test("surface steering остаётся мягким и sphere guard не пускает героя в mesh", () => {
    const simulation = new WorldFlowMovementSimulation({
        world: { seed: 77, planetCount: 6, asteroidCount: 0 },
        route: { surfaceSpeed: 180 },
        controller: { maximumSteerOffset: 128, lookAheadDistance: 91 },
    });
    const planet = simulation.world.planets[0];
    let minimumClearance = Number.POSITIVE_INFINITY;
    for (let frame = 0; frame < 1200; frame += 1) {
        simulation.update(1 / 60, { steerY: -1 });
        minimumClearance = Math.min(
            minimumClearance,
            simulation.state.position.distanceTo(planet.center) - planet.radius,
        );
    }
    assert.ok(minimumClearance >= 16, `surface clearance dropped to ${minimumClearance}`);
    assert.ok(simulation.state.localOffset.y >= -(planet.surfaceAltitude - 16));
    assert.equal(simulation.snapshot.domain, MOVEMENT_DOMAIN.PLANET_SURFACE);
});

test("play flow reaches Space and returns through Transfer to Surface", () => {
    const simulation = new WorldFlowMovementSimulation({
        world: { seed: 4404, planetCount: 6, asteroidCount: 12 },
        route: { protectedDistance: 42, aimChargeSeconds: 0.2 },
    });
    assert.equal(simulation.selectTarget(WORLD_FLOW_FREE_FLIGHT_TARGET_ID), true);
    assert.equal(simulation.beginAim(WORLD_FLOW_FREE_FLIGHT_TARGET_ID), true);
    simulation.updateAim(0.25, -0.1);
    assert.equal(simulation.commitAim(42), true);

    let reachedSpace = false;
    for (let frame = 0; frame < 3000; frame += 1) {
        simulation.update(0.05, { throttle: 1 });
        if (simulation.snapshot.domain === MOVEMENT_DOMAIN.OPEN_SPACE) {
            reachedSpace = true;
            break;
        }
    }
    assert.equal(reachedSpace, true, "Surface never reached Open Space");
    assert.equal(simulation.snapshot.regionId, "open-space");

    const target = simulation.world.findNearestPlanet(simulation.state.position);
    assert.ok(target);
    assert.equal(simulation.selectTarget(target.id), true);
    assert.equal(simulation.beginAim(target.id), true);
    simulation.updateAim(-0.15, 0.2);
    assert.equal(simulation.commitAim(42), true);

    let sawTransfer = false;
    let landed = false;
    for (let frame = 0; frame < 6000; frame += 1) {
        simulation.update(0.05, { throttle: 1 });
        if (simulation.snapshot.domain === MOVEMENT_DOMAIN.TRANSFER_CORRIDOR) sawTransfer = true;
        if (sawTransfer && simulation.snapshot.domain === MOVEMENT_DOMAIN.PLANET_SURFACE) {
            landed = true;
            break;
        }
    }
    assert.equal(sawTransfer, true, "Open Space never entered Transfer");
    assert.equal(landed, true, "Transfer never landed on Surface");
});

test("facade asteroid target строит и protected-commit slingshot tail", () => {
    const simulation = new WorldFlowMovementSimulation({
        world: { seed: 5501, planetCount: 6, asteroidCount: 18 },
        route: { protectedDistance: 42, aimChargeSeconds: 0.5 },
    });
    const asteroid = simulation.world.asteroids[0];
    assert.equal(simulation.selectTarget(asteroid.id), true);
    assert.equal(simulation.beginAim(asteroid.id), true);
    simulation.updateAim(0.35, 0.2);
    const initialDistance = simulation.state.routeDistance;
    simulation.update(0.25, { timeScale: 0.1 });
    assertNear(simulation.snapshot.aimCharge, 0.5, 1e-9, "real-time aim charge");
    assert.ok(
        simulation.state.routeDistance - initialDistance < simulation.state.speed * 0.04,
        "gameplay did not use slow time",
    );
    assert.ok(simulation.candidateRoute);
    assert.ok(
        Array.from({ length: simulation.candidateRoute.segmentCount }, (_, index) => (
            simulation.candidateRoute.getSegmentPhase(index)
        )).includes("slingshot-arc"),
    );

    const prefixDistance = Math.min(
        simulation.activeRoute.length,
        simulation.state.routeDistance + 42,
    );
    const prefixBefore = simulation.activeRoute.sampleDistance(
        prefixDistance * 0.75,
        new MovementRouteSample(),
    ).position.clone();
    assert.equal(simulation.commitAim(42), true);
    assertVectorNear(
        simulation.activeRoute.sampleDistance(prefixDistance * 0.75, new MovementRouteSample()).position,
        prefixBefore,
        1e-8,
        "facade protected prefix",
    );
    assert.ok(
        Array.from({ length: simulation.activeRoute.segmentCount }, (_, index) => (
            simulation.activeRoute.getSegmentPhase(index)
        )).includes("slingshot-arc"),
    );
    assert.equal(simulation.snapshot.domain, MOVEMENT_DOMAIN.PLANET_SURFACE);

    let sawTransfer = false;
    let arrivedSurface = false;
    for (let frame = 0; frame < 5000; frame += 1) {
        simulation.update(0.05, { throttle: 1 });
        if (simulation.snapshot.domain === MOVEMENT_DOMAIN.TRANSFER_CORRIDOR) sawTransfer = true;
        if (sawTransfer && simulation.snapshot.domain === MOVEMENT_DOMAIN.PLANET_SURFACE) {
            arrivedSurface = true;
            break;
        }
    }
    assert.equal(sawTransfer, true, "slingshot never entered transfer domain");
    assert.equal(arrivedSurface, true, "slingshot never arrived to surface domain");
});

test("camera spring остаётся конечным и сходится при 20 FPS", () => {
    const director = new WorldFlowMovementCamera();
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 10000);
    const input = {
        position: new THREE.Vector3(),
        tangent: new THREE.Vector3(0, 0, 1),
        up: new THREE.Vector3(0, 1, 0),
        right: new THREE.Vector3(1, 0, 0),
        targetPosition: null,
        aimBlend: 0,
        orbitYaw: 0,
        orbitPitch: 0,
    };
    const config = {
        distance: 720,
        height: 240,
        lookAhead: 300,
        maxHeroRadius: 1200,
        response: 5.5,
    };
    director.reset(input, camera, config);
    input.position.set(900, 320, -480);
    for (let frame = 0; frame < 120; frame += 1) {
        director.update(input, camera, config, 1 / 20, true);
        assert.ok(Number.isFinite(camera.position.x + camera.position.y + camera.position.z));
        assert.ok(director.snapshot.radius <= config.maxHeroRadius + 1e-7);
    }
    assert.ok(
        director.snapshot.finalPosition.distanceTo(director.snapshot.desiredPosition) < 0.01,
        "camera did not converge at 20 FPS",
    );
});
