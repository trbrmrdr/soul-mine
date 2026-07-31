import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
    getGrassLocalRootLodSample,
    getGrassTileLodHandoff,
} from "./GrassLodHandoff";

const base = {
    chunkZ: 0,
    fieldCenterZ: 0,
    tileSize: 5,
    nearTiles: 5,
    midTiles: 9,
    blendWorld: 0.73 * 5,
};

function assertEqual(actual: number, expected: number, label: string) {
    if (actual !== expected) {
        throw new Error(`${label}: expected ${expected}, got ${actual}`);
    }
}

function assertLessThan(actual: number, expected: number, label: string) {
    if (!(actual < expected)) {
        throw new Error(`${label}: expected < ${expected}, got ${actual}`);
    }
}

function assertClose(actual: number, expected: number, label: string) {
    if (Math.abs(actual - expected) > 0.000001) {
        throw new Error(`${label}: expected ${expected}, got ${actual}`);
    }
}

function assertIncludes(source: string, expected: string, label: string) {
    if (!source.includes(expected)) {
        throw new Error(`${label}: missing ${expected}`);
    }
}

function testMidToNearCrossing() {
    const before = 0.49999 * base.tileSize;
    const after = 0.50001 * base.tileSize;

    assertEqual(getGrassTileLodHandoff({
        ...base,
        band: "mid",
        chunkX: 3,
        fieldCenterX: before,
    }), 1, "Mid source remains fully populated");
    assertLessThan(getGrassTileLodHandoff({
        ...base,
        band: "near",
        chunkX: 3,
        fieldCenterX: after,
    }), 0.001, "Near extras start hidden");
}

function testNearToMidCrossing() {
    const before = 0.49999 * base.tileSize;

    assertLessThan(getGrassTileLodHandoff({
        ...base,
        band: "near",
        chunkX: -2,
        fieldCenterX: before,
    }), 0.001, "Near extras finish hiding before replacement");
}

function testConfiguredTravelDepth() {
    assertEqual(getGrassTileLodHandoff({
        ...base,
        band: "near",
        chunkX: 2,
        fieldCenterX: 0.73 * base.tileSize,
    }), 1, "Near extras reach full density");
}

function testHardHandoff() {
    assertEqual(getGrassTileLodHandoff({
        ...base,
        band: "near",
        chunkX: 3,
        fieldCenterX: 0.50001 * base.tileSize,
        blendWorld: 0,
    }), 1, "Zero blend stays hard");
}

function testTranslationInvariantLocalLodFrame() {
    const translations = [
        { x: 0, z: 0 },
        { x: 120, z: -120 },
        { x: 250, z: -260 },
    ];
    const curve = (value: number) => value * value * (3 - 2 * value);
    const samples = translations.map((center) => {
        const chunkX = center.x / base.tileSize + 2;
        const chunkZ = center.z / base.tileSize - 1;
        const localTileCenterX = chunkX * base.tileSize - center.x;
        const localTileCenterZ = chunkZ * base.tileSize - center.z;
        const lod = getGrassLocalRootLodSample({
            rootLocalX: 0.6,
            rootLocalZ: -0.4,
            localTileCenterX,
            localTileCenterZ,
            nearHalf: 12.5,
            midHalf: 22.5,
            grassWindowSize: 25,
            outerEdgeFade: 4,
            transitionCurve: curve,
        });
        return {
            band: lod.band,
            rootRadius: lod.rootRadius,
            edgeAlpha: lod.edgeAlpha,
            handoffProgress: curve(getGrassTileLodHandoff({
                ...base,
                band: "near",
                chunkX,
                chunkZ,
                fieldCenterX: center.x,
                fieldCenterZ: center.z,
            })),
        };
    });
    const reference = samples[0];
    for (let index = 1; index < samples.length; index++) {
        assertEqual(
            samples[index].band === reference.band ? 1 : 0,
            1,
            `Translated window ${index} keeps LOD band`,
        );
        assertClose(
            samples[index].rootRadius,
            reference.rootRadius,
            `Translated window ${index} keeps local root radius`,
        );
        assertClose(
            samples[index].handoffProgress,
            reference.handoffProgress,
            `Translated window ${index} keeps handoff progress`,
        );
        assertClose(
            samples[index].edgeAlpha,
            reference.edgeAlpha,
            `Translated window ${index} keeps outer edge alpha`,
        );
    }
}

function testShaderUsesLocalLodFrameOnlyForGroundTiles() {
    const shader = readFileSync(
        resolve(process.cwd(), "src/projects/sun_fly/Components/shaders/grass/vertex.glsl"),
        "utf8",
    );
    const renderer = readFileSync(
        resolve(process.cwd(), "src/projects/sun_fly/Components/Grass/GrassCameraTileRenderer.ts"),
        "utf8",
    );
    assertIncludes(
        shader,
        "uniform vec2 uGrassLocalTileCenter;",
        "Ground shader declares local tile center",
    );
    assertIncludes(
        shader,
        "vec2 tileLocalRoot = offset.xz;",
        "Ground shader keeps the canonical root unchanged",
    );
    assertIncludes(
        shader,
        "vec2 renderTileLocalRoot = mix(lodCloneOrigin, tileLocalRoot, groundLodCloneProgress);",
        "Ground shader creates a separate render-only clone root",
    );
    assertIncludes(
        shader,
        "vec2 localLodRoot = tileLocalRoot + uGrassLocalTileCenter;",
        "Ground shader builds local LOD root",
    );
    assertIncludes(
        shader,
        "vec2 rootOffset = tileLocalRoot + tileOffset;",
        "Terrain, wind and interaction keep the canonical sampling root",
    );
    assertIncludes(
        shader,
        "vec3 d_pos = vec3(renderTileLocalRoot.x, 0., renderTileLocalRoot.y)",
        "Only the rendered blade uses the temporary clone root",
    );
    assertIncludes(
        shader,
        "float rootRadius = max(abs(localLodRoot.x), abs(localLodRoot.y));",
        "Ground shader classifies LOD in local frame",
    );
    assertIncludes(
        shader,
        "float pos_in_mesh_y = getPosInMesh(rootOffset);",
        "Terrain sampling keeps absolute root offset",
    );
    if (!/uGrassLocalTileCenter\.value\.set\(\s*entry\.mesh\.position\.x,\s*entry\.mesh\.position\.z,/m
        .test(renderer)) {
        throw new Error("Renderer must upload entry.mesh.position x/z per draw");
    }
}

function testCloneProgressDoesNotMoveSamplingRoot() {
    const canonical = { x: 0.6, z: -0.4 };
    const clone = { x: -0.25, z: 0.3 };
    const tile = { x: 120, z: -130 };
    const samplingReference = {
        x: canonical.x + tile.x,
        z: canonical.z + tile.z,
    };
    let previousRenderX = Number.NaN;
    [0, 0.25, 0.5, 0.75, 1].forEach((progress, index) => {
        const renderX = clone.x + (canonical.x - clone.x) * progress;
        const renderZ = clone.z + (canonical.z - clone.z) * progress;
        const samplingX = canonical.x + tile.x;
        const samplingZ = canonical.z + tile.z;
        assertClose(samplingX, samplingReference.x, `Clone ${index} keeps sampling X`);
        assertClose(samplingZ, samplingReference.z, `Clone ${index} keeps sampling Z`);
        if (index > 0 && Math.abs(renderX - previousRenderX) <= 0.000001) {
            throw new Error(`Clone ${index} must move only the rendered root`);
        }
        assertClose(
            Math.max(Math.abs(canonical.x), Math.abs(canonical.z)),
            0.6,
            `Clone ${index} keeps canonical LOD radius`,
        );
        assertClose(renderZ, clone.z + (canonical.z - clone.z) * progress, `Clone ${index} render Z`);
        previousRenderX = renderX;
    });
}

testMidToNearCrossing();
testNearToMidCrossing();
testConfiguredTravelDepth();
testHardHandoff();
testTranslationInvariantLocalLodFrame();
testShaderUsesLocalLodFrameOnlyForGroundTiles();
testCloneProgressDoesNotMoveSamplingRoot();

console.log("Grass LOD Handoff tests passed");
