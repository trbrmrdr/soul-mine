import {
    applyMorphMeshLodConfigInPlace,
    createMorphMeshLodConfig,
    MORPH_MESH_LOD_CONFIG_SCHEMA_VERSION,
    normalizeMorphMeshLodConfig,
} from "./MorphMeshLodConfig";
import {
    applyMorphMeshEnvironmentConfigInPlace,
    createMorphMeshEnvironmentConfig,
    MORPH_MESH_ENVIRONMENT_CONFIG_SCHEMA_VERSION,
    normalizeMorphMeshEnvironmentConfig,
} from "./MorphMeshEnvironmentConfig";
import { createSurfaceVerticalLodConfig } from "../WorldField/SurfaceVerticalLodPolicy";
import { createSurfaceVerticalLodSection } from "../WorldField/SurfaceVerticalLodGui";

function assertEqual<T>(actual: T, expected: T, label: string) {
    if (actual !== expected) {
        throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`);
    }
}

function assertTrue(value: unknown, label: string) {
    if (value !== true) throw new Error(`${label}: expected true`);
}

// ── Morph lod: дочерний Vertical D отдельно от root Chunks D (schema 8) ───────
function testMorphLodConfig() {
    const defaults = createMorphMeshLodConfig();
    assertEqual(
        defaults.schema_version,
        MORPH_MESH_LOD_CONFIG_SCHEMA_VERSION,
        "lod schema uses current version",
    );
    assertEqual(defaults.debug.vertical_lod_enabled, false, "vertical debug default false");
    assertEqual(defaults.debug.hero_probe, false, "hero probe default false");

    // Legacy save без нового поля → default false, root D сохранён.
    const legacy = normalizeMorphMeshLodConfig({ debug: { enabled: true } } as any);
    assertEqual(legacy.debug.enabled, true, "root Chunks D preserved from legacy save");
    assertEqual(legacy.debug.vertical_lod_enabled, false, "vertical D default when absent");

    // Vertical D читается независимо от root D.
    const verticalOnly = normalizeMorphMeshLodConfig({
        debug: { vertical_lod_enabled: true },
    } as any);
    assertEqual(verticalOnly.debug.vertical_lod_enabled, true, "vertical D read from save");
    assertEqual(verticalOnly.debug.enabled, false, "root D independent of vertical D");

    const migratedProbe = normalizeMorphMeshLodConfig({
        debug: { grid_anchor: "hero" },
    } as any);
    assertEqual(migratedProbe.debug.hero_probe, true, "legacy hero anchor migrates to probe");
    assertEqual(
        Object.prototype.hasOwnProperty.call(migratedProbe.debug, "grid_anchor"),
        false,
        "normalized lod debug drops legacy grid_anchor",
    );

    const explicitOff = normalizeMorphMeshLodConfig({
        debug: { hero_probe: false, grid_anchor: "hero" },
    } as any);
    assertEqual(explicitOff.debug.hero_probe, false, "explicit lod hero_probe wins over legacy");

    const target = createMorphMeshLodConfig() as any;
    target.debug.grid_anchor = "hero";
    applyMorphMeshLodConfigInPlace(target, explicitOff);
    assertEqual(
        Object.prototype.hasOwnProperty.call(target.debug, "grid_anchor"),
        false,
        "in-place lod apply removes legacy grid_anchor",
    );
}

// ── Scatter: additive debug_vertical_lod_enabled, default false ──────────────
function testScatterConfig() {
    const defaults = createMorphMeshEnvironmentConfig();
    assertEqual(
        defaults.schema_version,
        MORPH_MESH_ENVIRONMENT_CONFIG_SCHEMA_VERSION,
        "environment schema uses current version",
    );
    assertEqual(defaults.scatter.debug_vertical_lod_enabled, false, "scatter vertical debug default false");
    assertEqual(defaults.scatter.debug_hero_probe, false, "scatter hero probe default false");

    const legacy = normalizeMorphMeshEnvironmentConfig({
        scatter: { debug_enabled: true },
    } as any);
    assertEqual(legacy.scatter.debug_enabled, true, "scatter root D preserved");
    assertEqual(legacy.scatter.debug_vertical_lod_enabled, false, "scatter vertical D default when absent");

    const on = normalizeMorphMeshEnvironmentConfig({
        scatter: { debug_vertical_lod_enabled: true },
    } as any);
    assertEqual(on.scatter.debug_vertical_lod_enabled, true, "scatter vertical D read from save");

    const migratedProbe = normalizeMorphMeshEnvironmentConfig({
        scatter: { debug_grid_anchor: "hero" },
    } as any);
    assertEqual(
        migratedProbe.scatter.debug_hero_probe,
        true,
        "legacy scatter hero anchor migrates to probe",
    );
    assertEqual(
        Object.prototype.hasOwnProperty.call(migratedProbe.scatter, "debug_grid_anchor"),
        false,
        "normalized scatter drops legacy debug_grid_anchor",
    );

    const explicitOff = normalizeMorphMeshEnvironmentConfig({
        scatter: { debug_hero_probe: false, debug_grid_anchor: "hero" },
    } as any);
    assertEqual(
        explicitOff.scatter.debug_hero_probe,
        false,
        "explicit scatter debug_hero_probe wins over legacy",
    );

    const target = createMorphMeshEnvironmentConfig() as any;
    target.scatter.debug_grid_anchor = "hero";
    applyMorphMeshEnvironmentConfigInPlace(target, explicitOff);
    assertEqual(
        Object.prototype.hasOwnProperty.call(target.scatter, "debug_grid_anchor"),
        false,
        "in-place environment apply removes legacy debug_grid_anchor",
    );
}

// ── Smoothing честность: surface скрывает поле (не применяет), scatter показывает
function makeSection(smoothing: { applied: boolean; hidden?: boolean; unavailableReason?: string }) {
    return createSurfaceVerticalLodSection({
        config: createSurfaceVerticalLodConfig(),
        debug: {
            model: { vertical_lod_enabled: false },
            key: "vertical_lod_enabled",
            tooltip: "",
            legend: [],
            onChange: () => undefined,
        },
        info: [],
        getDefaults: createSurfaceVerticalLodConfig,
        onChange: () => undefined,
        onReset: () => undefined,
        resetTooltip: "",
        smoothing,
    });
}

function testSmoothingHonesty() {
    // MorphMesh surface: temporal smoothing не применяется → поле скрыто.
    const surface = makeSection({ applied: false, hidden: true });
    assertEqual(
        surface.fields.find((field) => field.id === "vertical_smoothing"),
        undefined,
        "surface hides smoothing_s (owner does not apply it)",
    );
    assertEqual(surface.headerEnableFieldId, "vertical_enabled", "header ⏻ binds vertical enable");
    assertEqual(surface.debug?.key, "vertical_lod_enabled", "child Vertical D binding present");

    // Surface Objects scatter: smoothing применяется → поле показано.
    const scatter = makeSection({ applied: true });
    assertTrue(
        scatter.fields.some((field) => field.id === "vertical_smoothing"),
        "scatter shows smoothing_s (owner applies it)",
    );
}

// ── A1: in-place normalize сохраняет identity debug И vertical_lod ────────────
// Регресс identity-orphan бага: normalize каждый кадр подменял объект
// vertical_lod свежим литералом, GUI-секция оставалась привязанной к сироте, а
// production (_syncVerticalLodTier) вечно читал enabled=false.
function testLodInPlaceIdentity() {
    const config = createMorphMeshLodConfig();
    const debugRef = config.debug;
    const verticalRef = config.vertical_lod;

    // Кадровый normalize (путь applyChunkGuiConfig → _normalizeLodConfigInPlace).
    applyMorphMeshLodConfigInPlace(config, normalizeMorphMeshLodConfig(config));
    assertTrue(config.debug === debugRef, "debug identity survives normalize");
    assertTrue(config.vertical_lod === verticalRef, "vertical_lod identity survives normalize");

    // GUI-binding пишет enabled=true через ЗАХВАЧЕННУЮ ссылку; последующие
    // normalize-кадры не отрывают её, production видит true.
    verticalRef.enabled = true;
    applyMorphMeshLodConfigInPlace(config, normalizeMorphMeshLodConfig(config));
    assertTrue(config.vertical_lod === verticalRef, "identity stable across repeated frames");
    assertEqual(config.vertical_lod.enabled, true, "production reads enabled=true from the live object");
    assertEqual(verticalRef.enabled, true, "captured GUI reference stays live");

    // Reset-путь (resetSurfaceLayoutConfig) — тот же identity-контракт.
    applyMorphMeshLodConfigInPlace(config, createMorphMeshLodConfig());
    assertTrue(config.debug === debugRef, "debug identity survives reset");
    assertTrue(config.vertical_lod === verticalRef, "vertical_lod identity survives reset");
    assertEqual(config.vertical_lod.enabled, false, "reset restores defaults in place");
}

// ── 1.3 B2: локальный ↺ секции Vertical LOD сохраняет текущий enabled ────────
function testSectionResetPreservesEnabled() {
    const model = { ...createSurfaceVerticalLodConfig(), enabled: true, near_end_cells: 3 };
    const section = createSurfaceVerticalLodSection({
        config: model as any,
        debug: { model: { d: false }, key: "d", tooltip: "t", legend: [], onChange: () => undefined },
        info: [],
        getDefaults: () => createSurfaceVerticalLodConfig(),
        onChange: () => undefined,
        onReset: () => undefined,
        resetTooltip: "reset",
        smoothing: { applied: false, hidden: true },
    } as any);
    const defaults = section.reset!.getDefaults() as Record<string, any>;
    assertEqual(defaults.enabled, true, "reset preserves the live enabled=true");
    assertEqual(defaults.near_end_cells, 6, "thresholds return to factory defaults");
    model.enabled = false;
    assertEqual((section.reset!.getDefaults() as Record<string, any>).enabled, false,
        "reset preserves the live enabled=false too");
}

testMorphLodConfig();
testScatterConfig();
testSmoothingHonesty();
testLodInPlaceIdentity();
testSectionResetPreservesEnabled();

console.log("MorphMesh vertical LOD config + section tests passed");
