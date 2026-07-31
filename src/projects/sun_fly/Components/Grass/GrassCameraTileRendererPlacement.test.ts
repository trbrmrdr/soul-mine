import { createRequire } from "node:module";
import { resolve } from "node:path";
import { Vector3 } from "three";

import type { GrassWorldFieldPort } from "./GrassWorldContext";

const nodeRequire = createRequire(resolve(process.cwd(), "package.json"));
const mockModule = (file: string, exports: Record<string, unknown>) => {
    const filename = nodeRequire.resolve(file);
    nodeRequire.cache[filename] = {
        id: filename,
        filename,
        loaded: true,
        exports,
        children: [],
        paths: [],
    } as NodeModule;
};
mockModule(
    resolve(process.cwd(), "src/projects/sun_fly/Components/Grass/GrassGuiMeta.ts"),
    {
        GRASS_CAMERA_TILES_DEBUG_COLORS: {
            near: 0x54d37c,
            mid: 0xf2cf63,
            far: 0xe35b5b,
        },
    },
);
mockModule(
    resolve(process.cwd(), "src/projects/sun_fly/Components/Grass/GrassBladeMaterial.ts"),
    { GRASS_ROOT_DENSITY_ATTRIBUTE: "rootDensity" },
);
const { GrassCameraTileRenderer } = nodeRequire(
    resolve(
        process.cwd(),
        "src/projects/sun_fly/Components/Grass/GrassCameraTileRenderer.ts",
    ),
) as typeof import("./GrassCameraTileRenderer");

function assert(condition: unknown, label: string): asserts condition {
    if (!condition) throw new Error(label);
}

const worldField: GrassWorldFieldPort = {
    origin: new Vector3(),
    amplitude: 0,
    chunkConfig: { chunkSize: 5 },
    generator: {
        getChunkIndex: (value, chunkSize) => Math.round(value / chunkSize),
    },
    bindMaterialUniforms: () => undefined,
    getFieldShiftWorld: (_scale, out = new Vector3()) => out.set(0, 0, 0),
    getDataFieldShiftWorld: (_scale, out = new Vector3()) => out.set(0, 0, 0),
    worldToFieldPosition: (world, out) => out.set(world.x, world.z),
    worldToDataFieldPosition: (world, out) => out.set(world.x, world.z),
    fieldToWorldPosition: (fieldX, fieldZ, y, out) => out.set(fieldX, y, fieldZ),
    dataFieldToWorldPosition: (fieldX, fieldZ, y, out) => out.set(fieldX, y, fieldZ),
    worldToLayoutFieldXZ: (worldX, worldZ, out) => out.set(worldX, worldZ),
    layoutFieldToWorldPosition: (fieldX, fieldZ, y, out) => out.set(fieldX, y, fieldZ),
    getWorldPeriod: () => 0,
    sampleHeightWorld: () => 0,
    sampleGroundHeightMaskAtField: () => 1,
    getGroundHeightMaskKey: () => "placement-test",
};

const renderer = new GrassCameraTileRenderer({
    uniforms: {},
    vertexShader: "void main() { gl_Position = vec4(0.0); }",
    fragmentShader: "void main() { gl_FragColor = vec4(1.0); }",
});

const densityMap = {
    enabled: false,
    scale_ch: 1,
    coverage: 1,
    softness: 0.1,
    seed: 1,
    samples_per_chunk: 2,
};

const updateAt = (fieldCenterX: number, fieldCenterZ: number, delta: number) => {
    renderer.update({
        camera: null,
        tileSize: 5,
        windowTiles: 5,
        nearTiles: 3,
        midTiles: 3,
        densityMap,
        groundMaskMode: "off",
        worldField,
        densityPeriod: 0,
        fieldCenterX,
        fieldCenterZ,
        fieldCenterUnwrapped: true,
        delta,
        streamFade: {
            mode: "time",
            time: 0.5,
            depthCh: 1.75,
            curve: [0, 0, 1, 1],
        },
        frustumCullingEnabled: false,
        debugEnabled: false,
        nearInstances: 27,
        midInstances: 0,
        farInstances: 16,
        maxInstances: 1000,
        lodTransitionBlendWorld: 0.73 * 5,
        amplitude: 0,
        bladeW: 0.1,
        bladeH: 0.5,
    });
};

updateAt(0, 0, 0);
assert(renderer.worldLayerState.retiringRecords === 0, "Initial window has no outgoing records");

updateAt(250, -260, 0.1);
assert(
    renderer.worldLayerState.retiringRecords > 0,
    "Placement retains a bounded outgoing shell long enough to fade",
);
assert(
    renderer.worldLayerState.retiringRecords <= renderer.worldLayerState.transitionRecordCap,
    "Placement outgoing shell stays within transition reserve",
);

for (let frame = 0; frame < 8; frame++) {
    updateAt(250, -260, 0.1);
}

assert(
    renderer.worldLayerState.retiringRecords === 0,
    "Placement outgoing shell finishes instead of becoming permanent",
);
assert(
    renderer.worldLayerState.retainedRecordCount === 25,
    "Only the current 5x5 production window remains after fade",
);

renderer.dispose();

console.log("Grass camera tile placement lifecycle tests passed");
