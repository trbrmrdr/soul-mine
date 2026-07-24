import { Quaternion, Vector3 } from "three";

import {
    createHeroCameraResolvedActorVolume,
    HeroCameraActorVolumeProjector,
} from "./HeroCameraActorExclusion";

const EPSILON = 0.001;

function assertNear(actual: number, expected: number, label: string) {
    if (Math.abs(actual - expected) > EPSILON) {
        throw new Error(`${label}: expected ${expected}, got ${actual}`);
    }
}

function makeVolume() {
    const volume = createHeroCameraResolvedActorVolume();
    volume.center.set(0, 0, 0);
    volume.quaternion.copy(new Quaternion());
    volume.radius.set(5, 3, 12);
    return volume;
}

function testSpringArmSideIsContinuousThroughCenter() {
    const projector = new HeroCameraActorVolumeProjector();
    const volume = makeVolume();
    const armDirection = new Vector3(1, 0, 0);
    const leftOfCenter = new Vector3(-0.0001, 0, 0);
    const rightOfCenter = new Vector3(0.0001, 0, 0);

    projector.projectPoint(leftOfCenter, volume, armDirection);
    projector.projectPoint(rightOfCenter, volume, armDirection);

    assertNear(leftOfCenter.x, 5, "left crossing exits along spring arm");
    assertNear(rightOfCenter.x, 5, "right crossing exits along spring arm");
    assertNear(
        leftOfCenter.distanceTo(rightOfCenter),
        0,
        "center crossing continuity",
    );
}

function testLegacyProjectionKeepsRadialSide() {
    const projector = new HeroCameraActorVolumeProjector();
    const volume = makeVolume();
    const point = new Vector3(-0.1, 0, 0);
    projector.projectPoint(point, volume);
    assertNear(point.x, -5, "legacy radial projection");
}

testSpringArmSideIsContinuousThroughCenter();
testLegacyProjectionKeepsRadialSide();

console.log("HeroCameraActorExclusion tests passed");
