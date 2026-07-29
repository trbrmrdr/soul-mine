import {
    applyWorldMapConfigInPlace,
    createWorldMapConfig,
    normalizeWorldMapConfig,
} from "./WorldMapConfig";

function assert(condition: boolean, label: string) {
    if (!condition) throw new Error(label);
}

// ─── world_cells: default-off канал document_trace ───────────────────────────
function testWorldCellsDefaultOff() {
    const defaults = createWorldMapConfig();
    assert(defaults.document_trace.world_cells === false, "world_cells default off");
    const normalized = normalizeWorldMapConfig(null);
    assert(normalized.document_trace.world_cells === false, "normalize(null) keeps off");
}

// ─── Legacy save без document_trace не включает новый канал ─────────────────
function testLegacySaveKeepsWorldCellsOff() {
    const legacy = normalizeWorldMapConfig({
        enabled: true,
        show_grid: true,
        show_origin: true,
    } as never);
    assert(legacy.document_trace.enabled === true, "legacy grid flag maps to trace");
    assert(legacy.document_trace.world_cells === false, "legacy save keeps world_cells off");
}

// ─── Явный выбор пользователя сохраняется и применяется in-place ─────────────
function testExplicitChoicePersistsInPlace() {
    const config = createWorldMapConfig();
    const traceIdentity = config.document_trace;
    applyWorldMapConfigInPlace(config, { document_trace: { world_cells: true } });
    assert(config.document_trace === traceIdentity, "document_trace identity preserved");
    assert(config.document_trace.world_cells === true, "explicit world_cells=true applied");
    const roundTrip = normalizeWorldMapConfig(JSON.parse(JSON.stringify(config)));
    assert(roundTrip.document_trace.world_cells === true, "world_cells survives save round-trip");
    applyWorldMapConfigInPlace(config, { document_trace: { world_cells: false } });
    assert(config.document_trace.world_cells === false, "world_cells can be turned off");
}

testWorldCellsDefaultOff();
testLegacySaveKeepsWorldCellsOff();
testExplicitChoicePersistsInPlace();

console.log("WorldMapWorldCellsConfig tests passed");
