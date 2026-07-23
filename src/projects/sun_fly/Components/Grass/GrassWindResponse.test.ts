import {
    computeGrassWindLoadedPoseLoad,
    computeGrassWindPhaseRate,
    grassWindDegreesToRadians,
} from "./GrassWindResponse";

const EPSILON = 0.000001;

function assertNear(actual: number, expected: number, label: string) {
    if (Math.abs(actual - expected) > EPSILON) {
        throw new Error(`${label}: expected ${expected}, got ${actual}`);
    }
}

function testLoadCurve() {
    assertNear(computeGrassWindLoadedPoseLoad(0, 2), 0, "zero wind");
    assertNear(computeGrassWindLoadedPoseLoad(1, 2), 0.5, "half speed");
    assertNear(computeGrassWindLoadedPoseLoad(2, 2), 1, "full speed");
    assertNear(computeGrassWindLoadedPoseLoad(20, 2), 1, "speed saturation");
    assertNear(computeGrassWindLoadedPoseLoad(-1, 2), 0.5, "speed magnitude");
}

function testAngleConversion() {
    assertNear(grassWindDegreesToRadians(180), Math.PI, "degrees to radians");
}

function testPhaseRate() {
    assertNear(computeGrassWindPhaseRate(4, 0.5, false, 1), 2, "legacy physical phase");
    assertNear(computeGrassWindPhaseRate(20, 0.5, true, 1), 0.5, "loaded phase cap");
    assertNear(computeGrassWindPhaseRate(1, 0.5, true, 0.5), 0.3, "loaded partial phase");
    assertNear(computeGrassWindPhaseRate(0, 0.5, true, 0), 0, "loaded zero wind");
}

testLoadCurve();
testAngleConversion();
testPhaseRate();

console.log("GrassWindResponse tests passed");
