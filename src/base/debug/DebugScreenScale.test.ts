import { OrthographicCamera, PerspectiveCamera } from "three";

import { computeDebugScreenScale } from "./DebugScreenScale";

function assertNear(actual: number, expected: number, label: string) {
    if (Math.abs(actual - expected) > 0.0001) {
        throw new Error(`${label}: expected ${expected}, got ${actual}`);
    }
}

function testPerspectiveDistanceCompensation() {
    const camera = new PerspectiveCamera(50, 1, 0.01, 1000);
    assertNear(
        computeDebugScreenScale(camera, 2.5),
        1,
        "reference distance",
    );
    assertNear(
        computeDebugScreenScale(camera, 25),
        10,
        "large character distance",
    );
    assertNear(
        computeDebugScreenScale(camera, 1000),
        48,
        "safety cap",
    );
}

function testOrthographicViewCompensation() {
    const camera = new OrthographicCamera(-2, 2, 3, -3, 0.01, 1000);
    camera.zoom = 1.5;
    assertNear(
        computeDebugScreenScale(camera, 100, { referenceOrthoHeight: 2 }),
        2,
        "orthographic size ignores distance",
    );
}

testPerspectiveDistanceCompensation();
testOrthographicViewCompensation();

console.log("DebugScreenScale tests passed");
