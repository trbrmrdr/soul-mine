import { Vector3 } from "three";

import { HeroWorldPlacementState } from "./HeroWorldPlacementState";

const EPSILON = 1e-6;

function assert(condition: boolean, label: string) {
    if (!condition) throw new Error(label);
}

function assertNear(actual: number, expected: number, label: string) {
    if (Math.abs(actual - expected) > EPSILON) {
        throw new Error(`${label}: expected ${expected}, got ${actual}`);
    }
}

function assertVector(
    actual: Readonly<Vector3>,
    expected: Readonly<Vector3>,
    label: string,
) {
    assertNear(actual.x, expected.x, `${label}.x`);
    assertNear(actual.y, expected.y, `${label}.y`);
    assertNear(actual.z, expected.z, `${label}.z`);
}

function testLiveAndPausedTicksPinTheExactSameTarget() {
    const state = new HeroWorldPlacementState();
    const first = new Vector3(4, 7, -9);
    assert(state.update({
        target: first,
        editorDelta: 1 / 60,
        sampleVelocity: false,
        cruiseSpeed: 2,
        boostMultiplier: 3,
    }), "first update begins placement");

    const livePosition = new Vector3(99, 99, 99);
    assert(state.pin(livePosition), "live placement pins");
    assertVector(livePosition, first, "live exact target");

    const pausedTarget = new Vector3(14, 11, -23);
    state.update({
        target: pausedTarget,
        editorDelta: 0,
        sampleVelocity: false,
        cruiseSpeed: 2,
        boostMultiplier: 3,
    });
    const pausedPosition = new Vector3(-1, -1, -1);
    assert(state.pin(pausedPosition), "paused placement pins");
    assertVector(pausedPosition, pausedTarget, "paused exact target");
}

function testDragVelocityIsBoundedAndNeverBecomesReleaseVelocity() {
    const state = new HeroWorldPlacementState();
    state.update({
        target: new Vector3(),
        editorDelta: 0,
        sampleVelocity: false,
        cruiseSpeed: 2,
        boostMultiplier: 3,
    });
    state.update({
        target: new Vector3(1000, 500, -750),
        editorDelta: 1 / 120,
        sampleVelocity: true,
        cruiseSpeed: 2,
        boostMultiplier: 3,
    });

    assertNear(state.speedCap, 12, "placement speed cap");
    assert(state.dragVelocity.length() <= state.speedCap + EPSILON, "drag velocity is capped");
    assert(state.dragVelocity.length() > 0, "drag velocity is observable while active");

    assert(state.finish(), "release ends active placement");
    assertNear(state.dragVelocity.length(), 0, "release velocity is zero");
    assert(!state.active, "release clears active state");
    assert(state.releasePinPending, "release schedules the terminal exact-target frame");

    const afterRelease = new Vector3(3, 4, 5);
    assert(state.pin(afterRelease), "release pins the committed target");
    assertVector(afterRelease, state.target, "release exact target");

    state.completeFrame(0);
    assert(state.pin(afterRelease.set(3, 4, 5)), "paused release keeps the terminal pin");
    assertVector(afterRelease, state.target, "paused release exact target");

    state.completeFrame(1 / 60);
    assert(!state.pin(afterRelease.set(3, 4, 5)), "live frame completes the terminal pin");
    assertVector(afterRelease, new Vector3(3, 4, 5), "ordinary physics may resume after terminal frame");
}

testLiveAndPausedTicksPinTheExactSameTarget();
testDragVelocityIsBoundedAndNeverBecomesReleaseVelocity();

console.log("HeroWorldPlacementState tests passed");
