import {
    CLOUD_FIELD_SCHEMATIC_SOURCE_UNAVAILABLE_REASON,
    CloudFieldChunkRepresentationAdapter,
    type CloudFieldChunkRepresentationSource,
} from "./CloudFieldChunkRepresentation";

function assertEqual<T>(actual: T, expected: T, label: string) {
    if (actual !== expected) {
        throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`);
    }
}

function assertTrue(actual: boolean, label: string) {
    assertEqual(actual, true, label);
}

/** Изменяемый source-порт: флаги переключаются между проверками. */
type MutableSource = {
    -readonly [K in keyof CloudFieldChunkRepresentationSource]: CloudFieldChunkRepresentationSource[K];
};

function createSource(): {
    port: CloudFieldChunkRepresentationSource;
    flags: {
        enabled: boolean;
        screen: boolean;
        march: boolean;
        pass: boolean;
        upperPlanned: boolean;
        islandRequested: boolean;
        islandAvailable: boolean;
        screenScale: number;
        screenSteps: number;
        topology: string | number;
    };
} {
    const flags = {
        enabled: true,
        screen: true,
        march: true,
        pass: true,
        upperPlanned: true,
        islandRequested: false,
        islandAvailable: false,
        screenScale: 1,
        screenSteps: 72,
        topology: "source_world|upper_only|0" as string | number,
    };
    const port: MutableSource = {
        isEnabled: () => flags.enabled,
        isScreenEnabled: () => flags.screen,
        isCloudMarchEnabled: () => flags.march,
        isPassPublished: () => flags.pass,
        isUpperPlanned: () => flags.upperPlanned,
        isIslandRequested: () => flags.islandRequested,
        isIslandAvailable: () => flags.islandAvailable,
        getScreenScale: () => flags.screenScale,
        getScreenSteps: () => flags.screenSteps,
        getTopologyRevision: () => flags.topology,
    };
    return { port, flags };
}

/** spatialType остаётся fullscreen_field: у облаков нет чанковых LOD-ступеней. */
function testFullscreenFieldDeclaration() {
    const { port } = createSource();
    const adapter = new CloudFieldChunkRepresentationAdapter(port);
    const s = adapter.getCloudFieldChunkRepresentationSnapshot();
    assertEqual(s.spatialType, "fullscreen_field", "Spatial type");
    assertEqual(s.ownerId, "cloud_field", "Owner id");
    assertEqual(s.layerId, "screen_intervals", "Layer id");
    assertEqual(s.maximumSupportedLodCount, 1, "Maximum LOD count");
    assertEqual(s.maximumSupportedLodIndex, 0, "Maximum LOD index");
    assertEqual(s.requestedMode, "auto", "Requested mode is auto (no selector)");
    assertEqual(s.effectiveMode, "auto", "Effective mode is auto");
}

/** Production доступен только когда реальный fullscreen pass действительно идёт. */
function testProductionFollowsRealPass() {
    const { port, flags } = createSource();
    const adapter = new CloudFieldChunkRepresentationAdapter(port);

    let s = adapter.getCloudFieldChunkRepresentationSnapshot();
    assertTrue(s.productionAvailable, "Production available when enabled+screen+march+pass+planned");
    assertTrue(s.effectiveAvailable, "Effective available mirrors production");

    flags.pass = false;
    s = adapter.getCloudFieldChunkRepresentationSnapshot();
    assertEqual(s.productionAvailable, false, "Production unavailable without a published pass");
    assertEqual(
        s.productionUnavailableReason,
        "Cloud screen pass ещё не опубликовал кадр",
        "Pass-not-published reason",
    );

    flags.pass = true;
    flags.enabled = false;
    s = adapter.getCloudFieldChunkRepresentationSnapshot();
    assertEqual(s.productionAvailable, false, "Production unavailable when CloudField disabled");
    assertEqual(s.productionUnavailableReason, "CloudField выключен", "Disabled reason");

    flags.enabled = true;
    flags.upperPlanned = false;
    flags.islandRequested = false;
    s = adapter.getCloudFieldChunkRepresentationSnapshot();
    assertEqual(s.productionAvailable, false, "Production unavailable when both intervals off");
    assertEqual(
        s.productionUnavailableReason,
        "Оба интервала выключены (режим/эксперимент)",
        "Both-intervals-off reason",
    );
}

/** Simplified — реальная стадия того же прохода: активна при screen_scale < 1. */
function testSimplifiedIsRealReducedQuality() {
    const { port, flags } = createSource();
    const adapter = new CloudFieldChunkRepresentationAdapter(port);

    flags.screenScale = 1;
    let s = adapter.getCloudFieldChunkRepresentationSnapshot();
    assertEqual(s.simplifiedActive, false, "Simplified inactive at full scale");

    flags.screenScale = 0.5;
    s = adapter.getCloudFieldChunkRepresentationSnapshot();
    assertEqual(s.screenScale, 0.5, "Reduced screen scale reflected");
    assertTrue(s.simplifiedActive, "Simplified active when screen_scale < 1");
}

/**
 * Schematic честно недоступен по source-side причине (нет bounded authored
 * climate/weather source) — независимо от enable, режима и host-подключения.
 * Это ядро req #5: карта не рисует fake Cloud geometry.
 */
function testSchematicAlwaysUnavailableWithAuthoredSourceReason() {
    const { port, flags } = createSource();
    const adapter = new CloudFieldChunkRepresentationAdapter(port);

    // Даже при полностью включённом CloudField Schematic недоступен.
    let s = adapter.getCloudFieldChunkRepresentationSnapshot();
    assertEqual(s.schematicSourceAvailable, false, "Schematic source unavailable (no authored source)");
    assertEqual(s.schematicAvailable, false, "Schematic unavailable while enabled");
    assertEqual(
        s.schematicUnavailableReason,
        CLOUD_FIELD_SCHEMATIC_SOURCE_UNAVAILABLE_REASON,
        "Schematic reason is the precise authored-source reason",
    );

    // Подключение host из World Map wiring не делает Schematic доступным.
    adapter.setSchematicHostAvailability(true);
    s = adapter.getCloudFieldChunkRepresentationSnapshot();
    assertEqual(s.schematicAvailable, false, "Host attach does not fabricate availability");
    assertEqual(
        s.schematicUnavailableReason,
        CLOUD_FIELD_SCHEMATIC_SOURCE_UNAVAILABLE_REASON,
        "Reason stays source-side after host attach",
    );

    // Выключение CloudField не подменяет причину на generic 'CloudField выключен'.
    flags.enabled = false;
    s = adapter.getCloudFieldChunkRepresentationSnapshot();
    assertEqual(
        s.schematicUnavailableReason,
        CLOUD_FIELD_SCHEMATIC_SOURCE_UNAVAILABLE_REASON,
        "Schematic reason is authored-source even when disabled (not enable-derived)",
    );
}

testFullscreenFieldDeclaration();
testProductionFollowsRealPass();
testSimplifiedIsRealReducedQuality();
testSchematicAlwaysUnavailableWithAuthoredSourceReason();

console.log("CloudField Chunk Representation tests passed");
