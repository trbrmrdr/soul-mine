import { Vector3 } from "three";

import { HeroDebugTravelQueue } from "./HeroDebugTravelQueue";

const EPSILON = 0.000001;

function assert(condition: boolean, label: string) {
    if (!condition) throw new Error(label);
}

function assertNear(actual: number, expected: number, label: string) {
    if (Math.abs(actual - expected) > EPSILON) {
        throw new Error(`${label}: expected ${expected}, got ${actual}`);
    }
}

function assertVector(
    actual: Readonly<{ x: number; y: number; z: number }>,
    expected: Readonly<{ x: number; y: number; z: number }>,
    label: string,
) {
    assertNear(actual.x, expected.x, `${label}.x`);
    assertNear(actual.y, expected.y, `${label}.y`);
    assertNear(actual.z, expected.z, `${label}.z`);
}

function testReleasedPointerKeepsBoundedDrain() {
    const queue = new HeroDebugTravelQueue();
    queue.setFrame(new Vector3(10, 7, 0), false);

    const active = queue.prepareFrame({
        delta: 0.1,
        cruiseSpeed: 1,
        boostMultiplier: 1,
        sampleSpacing: 1,
    });
    const snapshot = queue.getSnapshot();

    assert(active, "pending travel activates a released queue");
    assert(snapshot.frameActive, "released queue frame remains active while draining");
    assert(!snapshot.pointerActive, "pointer remains released");
    assertVector(snapshot.frameVelocity, { x: 8, y: 0, z: 0 }, "bounded velocity");
    assertVector(snapshot.pendingDelta, { x: 9.2, y: 0, z: 0 }, "pending remainder");
}

function testCancelClearsEveryRuntimeField() {
    const queue = new HeroDebugTravelQueue();
    queue.setFrame(new Vector3(4, 0, -2), true);
    queue.prepareFrame({
        delta: 0.05,
        cruiseSpeed: 2,
        boostMultiplier: 1.5,
        sampleSpacing: 0.5,
    });

    queue.cancel();
    const snapshot = queue.getSnapshot();

    assertVector(snapshot.pendingDelta, { x: 0, y: 0, z: 0 }, "cancel pending");
    assertVector(snapshot.frameVelocity, { x: 0, y: 0, z: 0 }, "cancel velocity");
    assertNear(snapshot.pendingDistance, 0, "cancel distance");
    assert(!snapshot.pointerActive, "cancel pointer");
    assert(!snapshot.frameActive, "cancel frame");
}

function testFlushTransfersOnlyUnconsumedPendingAndClears() {
    const queue = new HeroDebugTravelQueue();
    const out = new Vector3(99, 99, 99);
    queue.setFrame(new Vector3(10, 3, 0), false);
    queue.prepareFrame({
        delta: 0.1,
        cruiseSpeed: 1,
        boostMultiplier: 1,
        sampleSpacing: 1,
    });

    assert(queue.flush(out), "non-empty flush reports transferred pending travel");
    assertVector(out, { x: 9.2, y: 0, z: 0 }, "flushed pending remainder");

    const snapshot = queue.getSnapshot();
    assertVector(snapshot.pendingDelta, { x: 0, y: 0, z: 0 }, "flush pending");
    assertVector(snapshot.frameVelocity, { x: 0, y: 0, z: 0 }, "flush velocity");
    assert(!snapshot.pointerActive, "flush pointer");
    assert(!snapshot.frameActive, "flush frame");

    out.set(5, 5, 5);
    assert(!queue.flush(out), "empty flush reports no transferred travel");
    assertVector(out, { x: 0, y: 0, z: 0 }, "empty flush output");
}

function testSnapshotIsDetachedAndReadOnly() {
    const queue = new HeroDebugTravelQueue();
    queue.setFrame(new Vector3(2, 0, 3), true);
    const snapshot = queue.getSnapshot();

    assert(Object.isFrozen(snapshot), "snapshot object is frozen");
    assert(Object.isFrozen(snapshot.pendingDelta), "pending snapshot is frozen");
    assert(Object.isFrozen(snapshot.frameVelocity), "velocity snapshot is frozen");

    queue.clear();
    assertVector(
        snapshot.pendingDelta,
        { x: 2, y: 0, z: 3 },
        "previous snapshot is detached",
    );
}

testReleasedPointerKeepsBoundedDrain();
testCancelClearsEveryRuntimeField();
testFlushTransfersOnlyUnconsumedPendingAndClears();
testSnapshotIsDetachedAndReadOnly();

console.log("HeroDebugTravelQueue tests passed");
