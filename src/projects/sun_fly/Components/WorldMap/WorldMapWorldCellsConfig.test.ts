import {
    applyWorldMapConfigInPlace,
    createWorldMapConfig,
    normalizeWorldMapConfig,
} from "./WorldMapConfig";

function assert(condition: boolean, label: string) {
    if (!condition) throw new Error(label);
}

const RETIRED_RUNTIME_DIAGNOSTIC_KEYS = [
    "runtime_overlay",
    "show_zones",
    "show_records",
    "selected_layer",
    "record_limit",
] as const;

function assertRuntimeDiagnosticsDiscarded(value: unknown, label: string) {
    const record = value as Record<string, unknown>;
    RETIRED_RUNTIME_DIAGNOSTIC_KEYS.forEach((key) => {
        assert(
            !Object.prototype.hasOwnProperty.call(record, key),
            `${label}: ${key} discarded`,
        );
    });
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

// ─── Удалённая Map-owned runtime diagnostics безопасно отбрасывается ─────────
function testLegacyRuntimeDiagnosticsAreDiscarded() {
    const legacy = {
        runtime_overlay: {
            enabled: true,
            near: false,
            mid: false,
            far: false,
            preload: true,
        },
        show_zones: true,
        show_records: true,
        selected_layer: "world_wind/region_grid_particles",
        record_limit: 8192,
        schematic_layers: {
            "morph_mesh/surface": false,
        },
    };
    const normalized = normalizeWorldMapConfig(legacy as never);
    assertRuntimeDiagnosticsDiscarded(normalized, "normalize legacy save");
    assert(
        normalized.schematic_layers["morph_mesh/surface"] === false,
        "authored schematic config remains independent",
    );
    assert(
        !Object.prototype.hasOwnProperty.call(normalized.schematic_layers, "runtime_overlay"),
        "legacy diagnostics are not migrated into schematic config",
    );

    const target = createWorldMapConfig();
    const editorIdentity = target.editor;
    const documentIdentity = target.document;
    const traceIdentity = target.document_trace;
    const layersIdentity = target.schematic_layers;
    const targetRecord = target as unknown as Record<string, unknown>;
    RETIRED_RUNTIME_DIAGNOSTIC_KEYS.forEach((key) => {
        targetRecord[key] = legacy[key];
    });
    applyWorldMapConfigInPlace(target, legacy as never);
    assertRuntimeDiagnosticsDiscarded(target, "in-place apply");
    assert(target.editor === editorIdentity, "editor identity preserved");
    assert(target.document === documentIdentity, "document identity preserved");
    assert(target.document_trace === traceIdentity, "document trace identity preserved");
    assert(target.schematic_layers === layersIdentity, "schematic layers identity preserved");
    assert(
        !JSON.stringify(target).includes("runtime_overlay"),
        "canonical save does not write retired runtime_overlay",
    );
}

testWorldCellsDefaultOff();
testLegacySaveKeepsWorldCellsOff();
testExplicitChoicePersistsInPlace();
testLegacyRuntimeDiagnosticsAreDiscarded();

console.log("WorldMapWorldCellsConfig tests passed");
