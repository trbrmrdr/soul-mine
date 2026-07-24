import { GrassChunkRepresentationAdapter } from "./GrassChunkRepresentation";

function assertEqual<T>(actual: T, expected: T, label: string) {
    if (actual !== expected) {
        throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`);
    }
}

function testSchematicAvailabilityDoesNotFollowProductionEnable() {
    const adapter = new GrassChunkRepresentationAdapter({
        isEnabled: () => false,
        isWorldAttached: () => true,
        isSchematicSourceAvailable: () => true,
        getSchematicSourceUnavailableReason: () => "",
        sampleSchematicDensity: () => 0.42,
        getAcceptedInstanceCount: () => 0,
        getSubmittedInstanceCount: () => 0,
        getNearPerChunk: () => 3000,
        getMidPerChunk: () => 1200,
        getFarPerChunk: () => 300,
        getTopologyRevision: () => 7,
    });
    adapter.setSchematicHostAvailability(true);

    const snapshot = adapter.getGrassChunkRepresentationSnapshot();
    assertEqual(snapshot.enabled, false, "Production owner state");
    assertEqual(snapshot.productionAvailable, false, "Production representation");
    assertEqual(snapshot.schematicSourceAvailable, true, "Authored source capability");
    assertEqual(snapshot.schematicAvailable, true, "Schematic representation");
    assertEqual(adapter.sampleSchematicDensity(1, 2, 5), 0.42, "Authored density sample");
}

testSchematicAvailabilityDoesNotFollowProductionEnable();

console.log("Grass Chunk Representation tests passed");
