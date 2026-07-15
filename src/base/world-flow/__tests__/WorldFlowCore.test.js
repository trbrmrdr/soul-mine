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
    WORLD_FLOW_DOMAIN,
    WorldFlowWorldAddress,
} = require("../Core/WorldFlowTypes.ts");
const {
    WorldFlowMotionState,
} = require("../Core/WorldFlowMotionState.ts");
const {
    WorldFlowRegionNode,
    WorldFlowTargetAnchor,
    WorldFlowTransitionEdge,
    WorldFlowWorldGraph,
} = require("../World/WorldGraph.ts");

function assertClose(actual, expected, epsilon = 1e-9) {
    assert.ok(
        Math.abs(actual - expected) <= epsilon,
        `expected ${actual} to be within ${epsilon} of ${expected}`,
    );
}

function assertVectorClose(actual, expected, epsilon = 1e-9) {
    assertClose(actual.x, expected.x, epsilon);
    assertClose(actual.y, expected.y, epsilon);
    assertClose(actual.z, expected.z, epsilon);
}

function assertQuaternionEquivalent(actual, expected, epsilon = 1e-9) {
    assertClose(Math.abs(actual.dot(expected)), 1, epsilon);
}

test("motion state сохраняет ссылки на runtime buffers", () => {
    const state = new WorldFlowMotionState();
    const source = new WorldFlowMotionState();
    const references = {
        position: state.position,
        velocity: state.velocity,
        acceleration: state.acceleration,
        tangent: state.tangent,
        up: state.up,
        right: state.right,
        orientation: state.orientation,
        angularVelocity: state.angularVelocity,
        localOffset: state.localOffset,
        localVelocity: state.localVelocity,
        address: state.address,
        addressPosition: state.address.localPosition,
        addressOrientation: state.address.localOrientation,
    };

    source.position.set(1, 2, 3);
    source.velocity.set(4, 5, 6);
    source.address.setRegion("source").setLocalPose(
        new THREE.Vector3(7, 8, 9),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.4),
    );
    state.copyFrom(source);
    state.setFrame(new THREE.Vector3(2, 1, 4), new THREE.Vector3(0, 3, 1));
    state.reset();

    for (const [field, reference] of Object.entries(references)) {
        if (field === "addressPosition") assert.equal(state.address.localPosition, reference);
        else if (field === "addressOrientation") assert.equal(state.address.localOrientation, reference);
        else assert.equal(state[field], reference);
    }
});

test("frame ортонормализуется и orientation описывает тот же правый basis", () => {
    const state = new WorldFlowMotionState();
    state.setFrame(
        new THREE.Vector3(0, 12, 0),
        new THREE.Vector3(0, 5, 0),
    );

    assertClose(state.tangent.length(), 1);
    assertClose(state.up.length(), 1);
    assertClose(state.right.length(), 1);
    assertClose(state.tangent.dot(state.up), 0);
    assertClose(state.tangent.dot(state.right), 0);
    assertClose(state.up.dot(state.right), 0);

    const expectedRight = new THREE.Vector3().crossVectors(state.up, state.tangent);
    assertVectorClose(state.right, expectedRight);
    assertVectorClose(
        new THREE.Vector3(1, 0, 0).applyQuaternion(state.orientation),
        state.right,
    );
    assertVectorClose(
        new THREE.Vector3(0, 1, 0).applyQuaternion(state.orientation),
        state.up,
    );
    assertVectorClose(
        new THREE.Vector3(0, 0, 1).applyQuaternion(state.orientation),
        state.tangent,
    );
});

test("world address проходит region-local → world → region-local без потерь", () => {
    const graph = new WorldFlowWorldGraph();
    const region = graph.addRegion(new WorldFlowRegionNode("planet", WORLD_FLOW_DOMAIN.SURFACE));
    region.setTransform(
        new THREE.Vector3(11, -3, 7),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0.25, -0.7, 0.4)),
    );

    const source = new WorldFlowWorldAddress()
        .setRegion("planet")
        .setCell("hex-4", 2, -1, 4)
        .setAnchor("landing")
        .setLocalPose(
            new THREE.Vector3(3, 5, -2),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.2, 0.1, 0.8)),
        );
    const worldPosition = new THREE.Vector3();
    const worldOrientation = new THREE.Quaternion();
    assert.equal(graph.resolveAddress(source, worldPosition, worldOrientation), true);

    const captured = new WorldFlowWorldAddress();
    const localPositionReference = captured.localPosition;
    const localOrientationReference = captured.localOrientation;
    assert.equal(
        graph.captureAddress("planet", worldPosition, worldOrientation, captured),
        true,
    );

    assert.equal(captured.localPosition, localPositionReference);
    assert.equal(captured.localOrientation, localOrientationReference);
    assert.equal(captured.regionId, source.regionId);
    assertVectorClose(captured.localPosition, source.localPosition);
    assertQuaternionEquivalent(captured.localOrientation, source.localOrientation);

    const resolvedAgain = new THREE.Vector3();
    const orientationAgain = new THREE.Quaternion();
    graph.resolveAddress(captured, resolvedAgain, orientationAgain);
    assertVectorClose(resolvedAgain, worldPosition);
    assertQuaternionEquivalent(orientationAgain, worldOrientation);
});

test("world graph запрещает дубли и некорректные transition edges", () => {
    const graph = new WorldFlowWorldGraph();
    graph.addRegion(new WorldFlowRegionNode("a", WORLD_FLOW_DOMAIN.SURFACE));
    graph.addRegion(new WorldFlowRegionNode("b", WORLD_FLOW_DOMAIN.SPACE));

    assert.throws(
        () => graph.addRegion(new WorldFlowRegionNode("a", WORLD_FLOW_DOMAIN.SPACE)),
        /duplicate region: a/,
    );
    assert.throws(
        () => graph.addTargetAnchor(new WorldFlowTargetAnchor("orphan", "missing")),
        /missing anchor region: missing/,
    );

    graph.addTargetAnchor(new WorldFlowTargetAnchor("depart-a", "a"));
    graph.addTargetAnchor(new WorldFlowTargetAnchor("arrive-b", "b"));
    assert.throws(
        () => graph.addTargetAnchor(new WorldFlowTargetAnchor("depart-a", "a")),
        /duplicate target anchor: depart-a/,
    );
    assert.throws(
        () => graph.addTransition(new WorldFlowTransitionEdge("missing-source", "x", "b")),
        /missing source region: x/,
    );
    assert.throws(
        () => graph.addTransition(new WorldFlowTransitionEdge("missing-target", "a", "x")),
        /missing target region: x/,
    );
    assert.throws(
        () => graph.addTransition(new WorldFlowTransitionEdge(
            "missing-anchor",
            "a",
            "b",
            "unknown",
            "arrive-b",
        )),
        /missing departure anchor: unknown/,
    );
    assert.throws(
        () => graph.addTransition(new WorldFlowTransitionEdge(
            "wrong-anchor-region",
            "a",
            "b",
            "arrive-b",
            "depart-a",
        )),
        /departure anchor arrive-b belongs to b, expected a/,
    );

    const transition = graph.addTransition(new WorldFlowTransitionEdge(
        "a-to-b",
        "a",
        "b",
        "depart-a",
        "arrive-b",
    ));
    assert.equal(graph.getTransition("a-to-b"), transition);
    assert.deepEqual(graph.getOutgoing("a"), [transition]);
    assert.equal(graph.findTransition("a", "b"), transition);
    assert.throws(
        () => graph.addTransition(new WorldFlowTransitionEdge("a-to-b", "a", "b")),
        /duplicate transition: a-to-b/,
    );
});

test("target anchor разрешается через живой transform региона", () => {
    const graph = new WorldFlowWorldGraph();
    const region = graph.addRegion(new WorldFlowRegionNode("planet", WORLD_FLOW_DOMAIN.SURFACE));
    const anchor = graph.addTargetAnchor(new WorldFlowTargetAnchor("landing", "planet"));
    anchor.setLocalPose(
        new THREE.Vector3(2, 0, 0),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 4),
    );
    anchor.setApproach(new THREE.Vector3(0, 0, 5), 3);

    region.setTransform(
        new THREE.Vector3(10, 1, -4),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2),
    );
    const worldPosition = new THREE.Vector3();
    const worldOrientation = new THREE.Quaternion();
    const worldApproach = new THREE.Vector3();
    assert.equal(
        graph.resolveTargetAnchor("landing", worldPosition, worldOrientation, worldApproach),
        true,
    );
    assertVectorClose(worldPosition, new THREE.Vector3(10, 1, -6));
    assertQuaternionEquivalent(
        worldOrientation,
        region.orientation.clone().multiply(anchor.localOrientation),
    );
    assertVectorClose(
        worldApproach,
        anchor.localApproachDirection.clone().applyQuaternion(region.orientation),
    );

    region.setTransform(new THREE.Vector3(-2, 3, 4), new THREE.Quaternion());
    graph.resolveTargetAnchor("landing", worldPosition, worldOrientation, worldApproach);
    assertVectorClose(worldPosition, new THREE.Vector3(0, 3, 4));
    assertVectorClose(worldApproach, new THREE.Vector3(0, 0, 1));
    assert.equal(anchor.captureRadius, 3);
});

test("motion state полностью копируется и reset возвращает defaults", () => {
    const source = new WorldFlowMotionState();
    source.position.set(1, 2, 3);
    source.velocity.set(-4, 5, 6);
    source.acceleration.set(0.5, -0.25, 1.5);
    source.setFrame(new THREE.Vector3(1, 2, 3), new THREE.Vector3(-1, 4, 0));
    source.angularVelocity.set(0.1, 0.2, 0.3);
    source.localOffset.set(7, 8, 9);
    source.localVelocity.set(-1, -2, -3);
    source.setRegion(WORLD_FLOW_DOMAIN.TRANSFER, "transfer-a-b");
    source.address
        .setCell("corridor-2", 2, 3, 4)
        .setAnchor("arrival-b")
        .setLocalPose(new THREE.Vector3(4, 5, 6), source.orientation);
    source.speed = 12.5;
    source.routeDistance = 91;
    source.elapsedTime = 7.25;

    const copy = new WorldFlowMotionState();
    copy.copyFrom(source);
    assertVectorClose(copy.position, source.position);
    assertVectorClose(copy.velocity, source.velocity);
    assertVectorClose(copy.acceleration, source.acceleration);
    assertVectorClose(copy.tangent, source.tangent);
    assertVectorClose(copy.up, source.up);
    assertVectorClose(copy.right, source.right);
    assertQuaternionEquivalent(copy.orientation, source.orientation);
    assertVectorClose(copy.angularVelocity, source.angularVelocity);
    assertVectorClose(copy.localOffset, source.localOffset);
    assertVectorClose(copy.localVelocity, source.localVelocity);
    assert.equal(copy.domain, source.domain);
    assert.equal(copy.regionId, source.regionId);
    assert.equal(copy.address.equals(source.address), true);
    assert.equal(copy.speed, source.speed);
    assert.equal(copy.routeDistance, source.routeDistance);
    assert.equal(copy.elapsedTime, source.elapsedTime);

    source.position.set(100, 100, 100);
    source.address.localPosition.set(100, 100, 100);
    assertVectorClose(copy.position, new THREE.Vector3(1, 2, 3));
    assertVectorClose(copy.address.localPosition, new THREE.Vector3(4, 5, 6));

    copy.reset();
    assertVectorClose(copy.position, new THREE.Vector3());
    assertVectorClose(copy.velocity, new THREE.Vector3());
    assertVectorClose(copy.acceleration, new THREE.Vector3());
    assertVectorClose(copy.tangent, new THREE.Vector3(0, 0, 1));
    assertVectorClose(copy.up, new THREE.Vector3(0, 1, 0));
    assertVectorClose(copy.right, new THREE.Vector3(1, 0, 0));
    assertQuaternionEquivalent(copy.orientation, new THREE.Quaternion());
    assert.equal(copy.domain, WORLD_FLOW_DOMAIN.UNASSIGNED);
    assert.equal(copy.regionId, "");
    assert.equal(copy.address.isValid(), false);
    assert.equal(copy.speed, 0);
    assert.equal(copy.routeDistance, 0);
    assert.equal(copy.elapsedTime, 0);
});
