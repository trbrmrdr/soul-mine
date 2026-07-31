import {
    evaluateGrassIslandEdgeStrength,
    getGrassIslandBandWidthWorld,
    getGrassIslandFullReachWorld,
    getGrassIslandReachWorld,
    resolveGrassInteractionPressureUv,
    resolveGrassInteractionRenderRelative,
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

// Pressure-frame regression: все значения намеренно ненулевые.
// C = canonical Hero, R = rebase, L = C - R, O = WorldField.origin,
// B = data-field origin and F = atlas/data-window center.
const canonicalHero = { x: 347.5, y: 58, z: -221.25 };
const renderRebase = { x: 120, y: 0, z: -65 };
const localHero = {
    x: canonicalHero.x - renderRebase.x,
    y: canonicalHero.y - renderRebase.y,
    z: canonicalHero.z - renderRebase.z,
};
const worldFieldOrigin = { x: 13.25, y: 2.5, z: -41.75 };
const dataFieldOriginB = { x: 89.5, y: -133.75 };
const dataFieldShiftWorld = {
    x: -dataFieldOriginB.x,
    y: -dataFieldOriginB.y,
};
const dataWindowCenterF = {
    x: localHero.x - worldFieldOrigin.x + dataFieldOriginB.x,
    y: localHero.z - worldFieldOrigin.z + dataFieldOriginB.y,
};
const meshFieldCenter = { ...dataWindowCenterF };
const rootField = {
    x: dataWindowCenterF.x + 6.25,
    y: dataWindowCenterF.y - 8.75,
};
const centerRender = { x: 0, y: 0 };
const rootRender = { x: 0, y: 0 };
resolveGrassInteractionRenderRelative(dataWindowCenterF, dataFieldShiftWorld, centerRender);
resolveGrassInteractionRenderRelative(rootField, dataFieldShiftWorld, rootRender);

assertNear(localHero.x, 227.5, "C - R local Hero X");
assertNear(localHero.z, -156.25, "C - R local Hero Z");
assertNear(dataWindowCenterF.x, 303.75, "non-zero data-window F X");
assertNear(dataWindowCenterF.y, -248.25, "non-zero data-window F Z");
assertNear(centerRender.x, localHero.x - worldFieldOrigin.x, "F - B render center X");
assertNear(centerRender.y, localHero.z - worldFieldOrigin.z, "F - B render center Z");
assertNear(centerRender.x, 214.25, "render-relative atlas center X");
assertNear(centerRender.y, -114.5, "render-relative atlas center Z");
assertNear(rootRender.x, 220.5, "camera-tile root render X");
assertNear(rootRender.y, -123.25, "camera-tile root render Z");

const shaderPressureUv = { x: 0, y: 0 };
resolveGrassInteractionPressureUv(rootRender, centerRender, 50, shaderPressureUv);
const atlasPressureUv = {
    x: (rootField.x - dataWindowCenterF.x) / 50 + 0.5,
    y: (rootField.y - dataWindowCenterF.y) / 50 + 0.5,
};
assertNear(shaderPressureUv.x, 0.625, "shader pressure UV X");
assertNear(shaderPressureUv.y, 0.325, "shader pressure UV Z");
assertNear(shaderPressureUv.x, atlasPressureUv.x, "root and atlas pressure UV X");
assertNear(shaderPressureUv.y, atlasPressureUv.y, "root and atlas pressure UV Z");

const oldMixedFrameCenter = {
    x: dataWindowCenterF.x - meshFieldCenter.x,
    y: dataWindowCenterF.y - meshFieldCenter.y,
};
if (oldMixedFrameCenter.x === centerRender.x && oldMixedFrameCenter.y === centerRender.y) {
    throw new Error("legacy F - meshFieldCenter must not equal non-zero render-relative F - B");
}

const localLegacy = {
    x: rootRender.x - oldMixedFrameCenter.x,
    y: rootRender.y - oldMixedFrameCenter.y,
};
const localCarrier = {
    x: rootRender.x - centerRender.x,
    y: rootRender.y - centerRender.y,
};
const centerDelta = {
    x: centerRender.x - oldMixedFrameCenter.x,
    y: centerRender.y - oldMixedFrameCenter.y,
};
assertNear(
    localLegacy.x - localCarrier.x,
    centerDelta.x,
    "legacy/carrier local delta equals center delta X",
);
assertNear(
    localLegacy.y - localCarrier.y,
    centerDelta.y,
    "legacy/carrier local delta equals center delta Z",
);

// Отдельный render rebase и новый data-field origin не меняют canonical pressure UV.
const renderRebaseAfter = { x: 176.25, y: 0, z: -102.5 };
const localHeroAfter = {
    x: canonicalHero.x - renderRebaseAfter.x,
    y: canonicalHero.y - renderRebaseAfter.y,
    z: canonicalHero.z - renderRebaseAfter.z,
};
const dataFieldOriginBAfter = { x: 142.75, y: -79.25 };
const dataFieldShiftWorldAfter = {
    x: -dataFieldOriginBAfter.x,
    y: -dataFieldOriginBAfter.y,
};
const dataWindowCenterFAfter = {
    x: localHeroAfter.x - worldFieldOrigin.x + dataFieldOriginBAfter.x,
    y: localHeroAfter.z - worldFieldOrigin.z + dataFieldOriginBAfter.y,
};
const meshFieldCenterAfter = {
    x: dataWindowCenterFAfter.x - 17.5,
    y: dataWindowCenterFAfter.y + 9.25,
};
const contactFieldAfter = {
    x: dataWindowCenterFAfter.x + 6.25,
    y: dataWindowCenterFAfter.y - 8.75,
};
const carrierCenterAfter = { x: 0, y: 0 };
const carrierContactAfter = { x: 0, y: 0 };
resolveGrassInteractionRenderRelative(
    dataWindowCenterFAfter,
    dataFieldShiftWorldAfter,
    carrierCenterAfter,
);
resolveGrassInteractionRenderRelative(
    contactFieldAfter,
    dataFieldShiftWorldAfter,
    carrierContactAfter,
);
const legacyCenterAfter = {
    x: dataWindowCenterFAfter.x - meshFieldCenterAfter.x,
    y: dataWindowCenterFAfter.y - meshFieldCenterAfter.y,
};
const localLegacyAfter = {
    x: carrierContactAfter.x - legacyCenterAfter.x,
    y: carrierContactAfter.y - legacyCenterAfter.y,
};
const localCarrierAfter = {
    x: carrierContactAfter.x - carrierCenterAfter.x,
    y: carrierContactAfter.y - carrierCenterAfter.y,
};
const centerDeltaAfter = {
    x: carrierCenterAfter.x - legacyCenterAfter.x,
    y: carrierCenterAfter.y - legacyCenterAfter.y,
};
assertNear(
    localLegacyAfter.x - localCarrierAfter.x,
    centerDeltaAfter.x,
    "rebase legacy/carrier local delta equals center delta X",
);
assertNear(
    localLegacyAfter.y - localCarrierAfter.y,
    centerDeltaAfter.y,
    "rebase legacy/carrier local delta equals center delta Z",
);

const shaderPressureUvAfter = { x: 0, y: 0 };
resolveGrassInteractionPressureUv(
    carrierContactAfter,
    carrierCenterAfter,
    50,
    shaderPressureUvAfter,
);
assertNear(shaderPressureUvAfter.x, atlasPressureUv.x, "rebase keeps canonical pressure UV X");
assertNear(shaderPressureUvAfter.y, atlasPressureUv.y, "rebase keeps canonical pressure UV Z");

console.log("GrassInteractionMath tests passed");
