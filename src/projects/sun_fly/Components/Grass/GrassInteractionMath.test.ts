import {
    evaluateGrassIslandEdgeStrength,
    getGrassIslandBandWidthWorld,
    getGrassIslandFullReachWorld,
    getGrassIslandReachWorld,
} from "./GrassInteractionMath";

const EPSILON = 0.000001;

function assertNear(actual: number, expected: number, label: string) {
    if (Math.abs(actual - expected) > EPSILON) {
        throw new Error(`${label}: expected ${expected}, got ${actual}`);
    }
}

const island = {
    radius: 12,
    speed: 2.5,
    life: 6,
    fade_in_time: 0.25,
    end_falloff_width: 3,
    release_time: 1,
};

assertNear(getGrassIslandReachWorld(island), 12, "radius limits reach");
assertNear(getGrassIslandFullReachWorld(island), 9, "edge fade limits full color");
assertNear(
    getGrassIslandBandWidthWorld(island, 0.1),
    3.125,
    "release controls moving band width",
);
assertNear(evaluateGrassIslandEdgeStrength(9, island), 1, "edge fade starts");
assertNear(evaluateGrassIslandEdgeStrength(10.5, island), 0.5, "edge fade midpoint");
assertNear(evaluateGrassIslandEdgeStrength(12, island), 0, "edge fade ends");

console.log("GrassInteractionMath tests passed");
