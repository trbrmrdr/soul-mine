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
    SphericalCameraResolveResult,
    SphericalSafetyScratch,
    SphericalSweepResult,
    projectPointOutsideSphere,
    resolveCameraPointAlongHeroLine,
    sweepSegmentAgainstExpandedSphere,
} = require("../index.ts");

function assertNear(actual, expected, epsilon = 1e-8, label = "value") {
    assert.ok(
        Math.abs(actual - expected) <= epsilon,
        `${label}: expected ${expected}, received ${actual}`,
    );
}

test("inside point is projected to expanded sphere without allocation", () => {
    const center = new THREE.Vector3(3, -2, 5);
    const point = new THREE.Vector3(4, -2, 5);
    const out = new THREE.Vector3();
    assert.equal(
        projectPointOutsideSphere(point, center, 10, 2, null, out),
        true,
    );
    assertNear(out.distanceTo(center), 12, 1e-10, "expanded radius");
    assert.deepEqual(out.toArray(), [15, -2, 5]);

    // The centre has no radial direction; the caller-provided fallback makes
    // the projection deterministic.
    assert.equal(
        projectPointOutsideSphere(center, center, 10, 2, new THREE.Vector3(0, 0, -4), out),
        true,
    );
    assert.deepEqual(out.toArray(), [3, -2, -7]);
});

test("tangent segment is reported as one continuous contact", () => {
    const hit = new SphericalSweepResult();
    const didHit = sweepSegmentAgainstExpandedSphere(
        new THREE.Vector3(-20, 12, 0),
        new THREE.Vector3(20, 12, 0),
        new THREE.Vector3(),
        10,
        2,
        hit,
    );
    assert.equal(didHit, true);
    assert.equal(hit.hit, true);
    assert.equal(hit.startsInside, false);
    assertNear(hit.fraction, 0.5, 1e-12, "tangent time");
    assertNear(hit.exitFraction, 0.5, 1e-12, "tangent exit time");
    assertNear(hit.point.x, 0, 1e-12, "contact x");
    assertNear(hit.point.y, 12, 1e-12, "contact y");
    assertNear(hit.normal.y, 1, 1e-12, "contact normal");
});

test("high-speed segment cannot tunnel through an expanded sphere", () => {
    const hit = new SphericalSweepResult();
    assert.equal(sweepSegmentAgainstExpandedSphere(
        new THREE.Vector3(-10000, 0, 0),
        new THREE.Vector3(10000, 0, 0),
        new THREE.Vector3(),
        80,
        20,
        hit,
    ), true);
    assertNear(hit.fraction, 0.495, 1e-12, "high-speed entry");
    assertNear(hit.exitFraction, 0.505, 1e-12, "high-speed exit");
    assertNear(hit.point.x, -100, 1e-9, "high-speed contact");
    assertNear(hit.normal.x, -1, 1e-12, "high-speed normal");
});

test("camera line is radius-clamped and stops before the first planet", () => {
    const hero = new THREE.Vector3(-20, 0, 0);
    const desired = new THREE.Vector3(100, 0, 0);
    const planets = [
        { center: new THREE.Vector3(0, 0, 0), radius: 10 },
        { center: new THREE.Vector3(55, 0, 0), radius: 8 },
    ];
    const result = new SphericalCameraResolveResult();
    const scratch = new SphericalSafetyScratch();
    resolveCameraPointAlongHeroLine(hero, desired, planets, 2, 50, result, scratch);

    assert.equal(result.safe, true);
    assert.equal(result.blocked, true);
    assert.equal(result.radiusClamped, true);
    assert.equal(result.obstacleIndex, 0);
    assert.ok(result.position.x < -12);
    assert.ok(result.position.distanceTo(hero) <= 50);
    assert.ok(result.position.distanceTo(planets[0].center) >= 12);
});

test("camera already inside exits overlapping safety volumes on the same line", () => {
    const hero = new THREE.Vector3(0, 0, 0);
    const desired = new THREE.Vector3(40, 0, 0);
    const planets = [
        { center: new THREE.Vector3(0, 0, 0), radius: 10 },
        { center: new THREE.Vector3(9, 0, 0), radius: 5 },
    ];
    const result = new SphericalCameraResolveResult();
    resolveCameraPointAlongHeroLine(
        hero,
        desired,
        planets,
        1,
        100,
        result,
        new SphericalSafetyScratch(),
    );
    assert.equal(result.startedInside, true);
    assert.equal(result.safe, true);
    assert.ok(result.position.x > 15);
    assert.ok(result.position.distanceTo(planets[0].center) >= 11);
    assert.ok(result.position.distanceTo(planets[1].center) >= 6);
});
