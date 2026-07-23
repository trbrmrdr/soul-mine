import {
    getWorldMapPresentationSlotId,
    resolveWorldMapPresentationSlotOffsets,
    type WorldMapPresentationSlotDescriptor,
} from "./WorldMapSchematicLayers";

function assertEqual<T>(actual: T, expected: T, label: string) {
    if (actual !== expected) {
        throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`);
    }
}

const morph: WorldMapPresentationSlotDescriptor = {
    key: "morph_mesh/surface",
    groupId: "morph",
};
const grass: WorldMapPresentationSlotDescriptor = {
    key: "grass/ground_tiles",
    groupId: "grass",
};
const objects: WorldMapPresentationSlotDescriptor = {
    key: "morph_mesh/environment_scatter",
    groupId: "objects",
};
const trees: WorldMapPresentationSlotDescriptor = {
    key: "world_visual_lab_trees/ground",
    groupId: "trees",
};
const wind: WorldMapPresentationSlotDescriptor = {
    key: "world_wind/region_grid_particles",
    groupId: "wind",
};
const islands: WorldMapPresentationSlotDescriptor = {
    key: "island_field/islands",
    groupId: "islands",
};

function testDescriptorIdentityOwnsPresentationSlot() {
    assertEqual(getWorldMapPresentationSlotId(morph), "morph", "Morph slot identity");
    assertEqual(getWorldMapPresentationSlotId(objects), "objects", "Objects slot identity");
    assertEqual(
        getWorldMapPresentationSlotId({ key: "future/layer", groupId: "" }),
        "future/layer",
        "descriptor key fallback",
    );

    const offsets = resolveWorldMapPresentationSlotOffsets(
        [morph, grass, objects, trees, wind, islands],
        0.5,
    );
    assertEqual(offsets.size, 6, "distinct effective Map presentation slots");
    assertEqual(offsets.get("morph"), 0.5, "Morph offset");
    assertEqual(offsets.get("grass"), 1, "Grass offset");
    assertEqual(offsets.get("objects"), 1.5, "Objects offset despite shared runtime owner");
    assertEqual(offsets.get("trees"), 2, "Trees offset");
    assertEqual(offsets.get("wind"), 2.5, "Wind offset");
    assertEqual(offsets.get("islands"), 3, "Islands offset");
}

function testRemovingIntermediateDescriptorCompactsStack() {
    const offsets = resolveWorldMapPresentationSlotOffsets(
        [morph, objects, trees, wind, islands],
        0.5,
    );
    assertEqual(offsets.size, 5, "compacted slot count");
    assertEqual(offsets.get("morph"), 0.5, "compacted Morph offset");
    assertEqual(offsets.get("objects"), 1, "compacted Objects offset");
    assertEqual(offsets.get("trees"), 1.5, "compacted Trees offset");
    assertEqual(offsets.get("wind"), 2, "compacted Wind offset");
    assertEqual(offsets.get("islands"), 2.5, "compacted Islands offset");
}

testDescriptorIdentityOwnsPresentationSlot();
testRemovingIntermediateDescriptorCompactsStack();

console.log("World Map presentation slot tests passed");
