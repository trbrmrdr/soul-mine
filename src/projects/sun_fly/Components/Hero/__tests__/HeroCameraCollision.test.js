const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const ts = require("typescript");
const { Vector2, Vector3 } = require("three");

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
    getActiveHeroCameraCollisionStrategy,
    HeroCameraCollisionSolver,
} = require("../HeroCameraCollision.ts");
const { createHeroCameraConfigDefaults } = require("../HeroCameraConfig.ts");

const COLLISION_CONST = {
    pitchMin: -1.25,
    pitchMax: 1.2,
    radiusMin: 0.001,
    radiusMax: 3,
    collisionSolveIterations: 14,
};

function makeHeightField(sampleHeight) {
    return {
        worldField: {
            speed: new Vector2(),
            sampleHeightWorld: sampleHeight,
            sampleNormalWorld: () => new Vector3(0, 1, 0),
        },
    };
}

test("collision strategy remains selected independently from Spring Rig", () => {
    assert.equal(getActiveHeroCameraCollisionStrategy(true, "RIDER_HYBRID"), "RIDER_HYBRID");
    assert.equal(getActiveHeroCameraCollisionStrategy(true, "PULL_IN"), "PULL_IN");
    assert.equal(getActiveHeroCameraCollisionStrategy(true, "LEGACY_LIFT"), "LEGACY_LIFT");
    assert.equal(getActiveHeroCameraCollisionStrategy(false, "RIDER_HYBRID"), null);
});

test("Rider Hybrid may shorten below user radius_min before fallback", () => {
    const conf = createHeroCameraConfigDefaults();
    conf.radius_min = 1.5;
    conf.radius_max = 3;
    conf.collision.surface_enable = true;
    conf.collision.ray_enable = true;
    conf.collision.margin = 0.01;
    conf.collision.raySamples = 24;

    const solver = new HeroCameraCollisionSolver(conf, COLLISION_CONST);
    const mesh = makeHeightField((point) => point.x > 0.25 ? 10 : 0);
    const focus = new Vector3(0, 1, 0);
    const desired = new Vector3(2, 1, 0);
    const out = new Vector3();

    const result = solver.resolveRiderHybridTarget(
        mesh,
        focus,
        focus,
        desired,
        focus,
        0.05,
        0.05,
        out,
        false,
    );

    assert.equal(result.hasLift, false);
    assert.equal(result.hasPull, true);
    const resolvedRadius = out.distanceTo(focus);
    assert.ok(resolvedRadius < conf.radius_min, `resolved radius: ${resolvedRadius}, out: ${out.toArray()}`);
    assert.ok(resolvedRadius >= 0.05);
    assert.ok(out.x <= 0.251);
});

test("Rider Hybrid lifts an underground endpoint instead of accepting a vertical clamp", () => {
    const conf = createHeroCameraConfigDefaults();
    conf.radius_min = 0.1;
    conf.radius_max = 3;
    conf.collision.surface_enable = true;
    conf.collision.ray_enable = false;
    conf.collision.margin = 0.03;

    const solver = new HeroCameraCollisionSolver(conf, COLLISION_CONST);
    const mesh = makeHeightField(() => 0);
    const focus = new Vector3(0, 0.5, 0);
    const desired = new Vector3(2, -0.2, 0);
    const desiredRadius = desired.distanceTo(focus);
    const out = new Vector3();

    const result = solver.resolveRiderHybridTarget(
        mesh,
        focus,
        focus,
        desired,
        focus,
        0.05,
        0.05,
        out,
        false,
    );

    assert.equal(result.constrained, true);
    assert.equal(result.hasGroundClamp, true);
    assert.equal(result.hasLift, true);
    assert.equal(result.hasPull, false);
    assert.ok(out.y >= conf.collision.margin - 1e-6, `out: ${out.toArray()}`);
    assert.ok(Math.abs(out.distanceTo(focus) - desiredRadius) < 1e-5);
});

test("Rider Hybrid bounds high-resolution terrain work during pull search", () => {
    const conf = createHeroCameraConfigDefaults();
    conf.radius_min = 0.1;
    conf.radius_max = 3;
    conf.collision.surface_enable = true;
    conf.collision.ray_enable = true;
    conf.collision.margin = 0.01;
    conf.collision.raySamples = 29;

    let heightSamples = 0;
    let normalSamples = 0;
    const mesh = {
        worldField: {
            speed: new Vector2(),
            sampleHeightWorld: (point) => {
                heightSamples += 1;
                return point.x > 0.65 ? 10 : 0;
            },
            sampleNormalWorld: () => {
                normalSamples += 1;
                return new Vector3(0, 1, 0);
            },
        },
    };
    const solver = new HeroCameraCollisionSolver(conf, COLLISION_CONST);
    const focus = new Vector3(0, 1, 0);
    const desired = new Vector3(2, 1, 0);
    const out = new Vector3();

    const result = solver.resolveRiderHybridTarget(
        mesh,
        focus,
        focus,
        desired,
        focus,
        0.05,
        0.05,
        out,
        false,
    );

    assert.equal(result.hasLift, false);
    assert.equal(result.hasPull, true);
    assert.ok(out.x <= 0.651, `out: ${out.toArray()}`);
    assert.ok(heightSamples < 300, `height samples: ${heightSamples}`);
    assert.ok(normalSamples < 32, `normal samples: ${normalSamples}`);
});

test("Pull In never crosses to the opposite side of its focus", () => {
    const conf = createHeroCameraConfigDefaults();
    conf.collision.surface_enable = true;
    conf.collision.ray_enable = true;
    conf.collision.margin = 0.01;

    const solver = new HeroCameraCollisionSolver(conf, COLLISION_CONST);
    const mesh = makeHeightField((point) => point.x > 0 ? 10 : 0);
    const focus = new Vector3(0, 1, 0);
    const desired = new Vector3(2, 1, 0);
    const desiredDirection = desired.clone().sub(focus);
    const out = new Vector3();

    solver.resolvePullInTarget(mesh, focus, desired, out, false);

    assert.ok(out.clone().sub(focus).dot(desiredDirection) >= -1e-9);
});

test("Actor Exclusion is a hard camera-only endpoint boundary", () => {
    const conf = createHeroCameraConfigDefaults();
    conf.collision.surface_enable = false;
    conf.collision.ray_enable = false;

    const solver = new HeroCameraCollisionSolver(conf, COLLISION_CONST);
    const mesh = makeHeightField(() => 0);
    const center = new Vector3();
    const desired = new Vector3(0.01, 0, 0);
    const out = new Vector3();

    const result = solver.resolvePullInTarget(
        mesh,
        center,
        desired,
        out,
        false,
        center,
        0.1,
        0.1,
    );

    assert.equal(result.actorConstrained, true);
    assert.ok(out.x >= 0.1);
    assert.equal(center.lengthSq(), 0);
});
