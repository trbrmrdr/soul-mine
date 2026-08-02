import { CHUNK_TIER_COLORS } from "../WorldField/ChunkTierColors";
import { createSurfaceVerticalLodConfig } from "../WorldField/SurfaceVerticalLodPolicy";
import type { ProductionFocusSnapshot } from "../WorldField/ProductionFocus";
import {
    buildTreeSurfaceTraceInput,
    classifyTreeLodBand,
    resolveTreeResidencyFocus,
    type TreeResidencyWindow,
    type TreeSurfaceTraceConfig,
} from "./TreeGroundResidency";

const EPSILON = 1e-6;

function assert(condition: boolean, label: string) {
    if (!condition) throw new Error(label);
}

function assertEqual<T>(actual: T, expected: T, label: string) {
    if (actual !== expected) {
        throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`);
    }
}

function assertNear(actual: number, expected: number, label: string) {
    if (Math.abs(actual - expected) > EPSILON) {
        throw new Error(`${label}: expected ~${expected}, got ${actual}`);
    }
}

/** Минимальный fake canonical snapshot: residency читает только valid + heroWorldPosition. */
function makeFocus(x: number, y: number, z: number): ProductionFocusSnapshot {
    return {
        valid: true,
        heroWorldPosition: { x, y, z },
    } as unknown as ProductionFocusSnapshot;
}

function makeWindow(patch: Partial<TreeResidencyWindow> = {}): TreeResidencyWindow {
    return {
        chunkSize: 5,
        centerChunkX: 0,
        centerChunkZ: 0,
        centerFieldX: 0,
        centerFieldZ: 0,
        ...patch,
    };
}

function makeTraceConfig(patch: Partial<TreeSurfaceTraceConfig> = {}): TreeSurfaceTraceConfig {
    return {
        nearChunks: 2,
        midChunks: 4,
        farChunks: 15,
        preloadChunks: 1,
        verticalLod: { ...createSurfaceVerticalLodConfig(), near_end_cells: 4, fit_end_cells: 8, far_end_cells: 16 },
        verticalDebugEnabled: false,
        heightOffset: 0,
        ...patch,
    };
}

// --- Residency: Hero-адрес из ProductionFocus, без камеры -------------------

function testFocusFromProductionFocus() {
    // WorldField уже спроецировал Hero в data-space F.
    const focus = resolveTreeResidencyFocus(makeFocus(12, 33, -7), makeWindow({
        centerChunkX: 2,
        centerChunkZ: -1,
        centerFieldX: 12,
        centerFieldZ: -7,
    }), 0, 0);
    assert(focus.fromProductionFocus, "focus.fromProductionFocus true");
    assertEqual(focus.focusCellX, 2, "focusCellX round(12/5)");
    assertEqual(focus.focusCellZ, -1, "focusCellZ round(-7/5)");
    assertNear(focus.centerFieldX, 12, "centerFieldX continuous");
    assertNear(focus.centerFieldZ, -7, "centerFieldZ continuous");
}

function testFocusFallbackToWindow() {
    // Без snapshot: fallback на центр окна WorldField (тоже Hero-driven, без камеры).
    const focus = resolveTreeResidencyFocus(null, makeWindow({
        centerChunkX: 3,
        centerChunkZ: -2,
        centerFieldX: 15.2,
        centerFieldZ: -9.8,
    }), 0, 0);
    assert(!focus.fromProductionFocus, "fallback fromProductionFocus false");
    assertEqual(focus.focusCellX, 3, "fallback focusCellX = centerChunkX");
    assertEqual(focus.focusCellZ, -2, "fallback focusCellZ = centerChunkZ");
    assertNear(focus.centerFieldX, 15.2, "fallback centerFieldX = window");
}

function testFocusIgnoresInvalidSnapshot() {
    const invalid = { valid: false, heroWorldPosition: { x: 999, y: 0, z: 999 } } as unknown as ProductionFocusSnapshot;
    const focus = resolveTreeResidencyFocus(invalid, makeWindow({ centerChunkX: 4, centerFieldX: 21 }), 0, 0);
    assert(!focus.fromProductionFocus, "invalid snapshot -> fallback");
    assertEqual(focus.focusCellX, 4, "invalid snapshot uses window center");
}

function testHeroMoveEqualsWorldScroll() {
    // Одна logical point уже даёт одинаковое WorldField F в обоих режимах.
    const chunkSize = 5;
    const move = 37;

    const heroMove = resolveTreeResidencyFocus(
        makeFocus(move, 10, -move),
        makeWindow({
            chunkSize,
            centerChunkX: Math.round(move / chunkSize),
            centerChunkZ: Math.round(-move / chunkSize),
            centerFieldX: move,
            centerFieldZ: -move,
        }),
        0,
        0,
    );
    const worldScroll = resolveTreeResidencyFocus(
        makeFocus(0, 10, 0),
        makeWindow({
            chunkSize,
            centerChunkX: Math.round(move / chunkSize),
            centerChunkZ: Math.round(-move / chunkSize),
            centerFieldX: move,
            centerFieldZ: -move,
        }),
        0,
        0,
    );
    assertEqual(heroMove.focusCellX, worldScroll.focusCellX, "HERO_MOVE==WORLD_SCROLL focusCellX");
    assertEqual(heroMove.focusCellZ, worldScroll.focusCellZ, "HERO_MOVE==WORLD_SCROLL focusCellZ");
    assertEqual(heroMove.focusCellX, Math.round(move / chunkSize), "focusCellX matches getChunkIndex");
    assertNear(heroMove.centerFieldX, worldScroll.centerFieldX, "HERO_MOVE==WORLD_SCROLL continuous center");
}

function testCameraCannotShiftResidency() {
    // Камера не входит в сигнатуру resolveTreeResidencyFocus вообще. Пока Hero и
    // мир не меняются, адрес детерминирован: движение/поворот камеры физически не
    // может изменить focus cell, centerField или fromProductionFocus.
    const focus = makeFocus(23.4, 5, -11.1);
    const window = makeWindow({
        chunkSize: 5,
        centerChunkX: 5,
        centerChunkZ: -2,
        centerFieldX: 23.4,
        centerFieldZ: -11.1,
    });
    const a = resolveTreeResidencyFocus(focus, window, 0, 0);
    const b = resolveTreeResidencyFocus(focus, window, 0, 0);
    assertEqual(a.focusCellX, b.focusCellX, "residency deterministic focusCellX");
    assertEqual(a.focusCellZ, b.focusCellZ, "residency deterministic focusCellZ");
    assertNear(a.centerFieldX, b.centerFieldX, "residency deterministic centerFieldX");
}

function testHeroYCannotShiftGroundResidency() {
    const window = makeWindow({
        chunkSize: 5,
        centerChunkX: 5,
        centerChunkZ: -2,
        centerFieldX: 23.4,
        centerFieldZ: -11.1,
    });
    const low = resolveTreeResidencyFocus(makeFocus(23.4, 0, -11.1), window, 0, 0);
    const high = resolveTreeResidencyFocus(makeFocus(23.4, 80, -11.1), window, 0, 0);
    assertEqual(low.focusCellX, high.focusCellX, "Hero Y must not move ground focusCellX");
    assertEqual(low.focusCellZ, high.focusCellZ, "Hero Y must not move ground focusCellZ");
    assertNear(low.centerFieldX, high.centerFieldX, "Hero Y must not move ground centerFieldX");
    assertNear(low.centerFieldZ, high.centerFieldZ, "Hero Y must not move ground centerFieldZ");
}

// --- Классификация полос -----------------------------------------------------

function testClassifyTreeLodBand() {
    assertEqual(classifyTreeLodBand(0, 1, 2, 3), "near", "d0 near");
    assertEqual(classifyTreeLodBand(1, 1, 2, 3), "near", "d1 near");
    assertEqual(classifyTreeLodBand(2, 1, 2, 3), "mid", "d2 mid");
    assertEqual(classifyTreeLodBand(3, 1, 2, 3), "far", "d3 far");
    assertEqual(classifyTreeLodBand(4, 1, 2, 3), "preload", "d4 preload");
}

// --- Surface Chunk Debug Contract v2 trace input -----------------------------

function testTraceInputBandsUseTierColors() {
    const input = buildTreeSurfaceTraceInput({ focusCellX: 0, focusCellZ: 0 }, 5, 1, makeTraceConfig());
    assertEqual(input.bands.length, 4, "four bands near/mid/far/preload");
    assertEqual(String(input.bands[0].color), CHUNK_TIER_COLORS.near, "near band ChunkTierColors");
    assertEqual(String(input.bands[1].color), CHUNK_TIER_COLORS.mid, "mid band ChunkTierColors");
    assertEqual(String(input.bands[2].color), CHUNK_TIER_COLORS.far, "far band ChunkTierColors");
    assertEqual(String(input.bands[3].color), CHUNK_TIER_COLORS.preload, "preload band ChunkTierColors");
}

function testTraceControlSizeWindows() {
    // Контрольный размер v2: base cell 5, near/mid/far chunks 2/4/15 -> окна
    // 5/9/31 -> world spans 25/45/155.
    const input = buildTreeSurfaceTraceInput(
        { focusCellX: 0, focusCellZ: 0 },
        5,
        0,
        makeTraceConfig({ nearChunks: 2, midChunks: 4, farChunks: 15, preloadChunks: 8 }),
    );
    assertEqual(input.bands[0].outerWindow, 5, "near window 5");
    assertEqual(input.bands[1].outerWindow, 9, "mid window 9");
    assertEqual(input.bands[2].outerWindow, 31, "far window 31");
    assertEqual(input.bands[3].outerWindow, 47, "preload window (15+8)*2+1=47");
    assertNear(input.bands[2].outerWindow * input.cellSize, 155, "far world span 155");
}

function testTraceBandsMonotoneWhenConfigInverted() {
    // Даже при инвертированном config зоны не пересекаются: near<=mid<=far<=preload.
    const input = buildTreeSurfaceTraceInput(
        { focusCellX: 0, focusCellZ: 0 },
        5,
        0,
        makeTraceConfig({ nearChunks: 10, midChunks: 2, farChunks: 1, preloadChunks: 0 }),
    );
    assert(input.bands[0].outerWindow <= input.bands[1].outerWindow, "near<=mid");
    assert(input.bands[1].outerWindow <= input.bands[2].outerWindow, "mid<=far");
    assert(input.bands[2].outerWindow <= input.bands[3].outerWindow, "far<=preload");
}

function testTraceCenterFollowsFocusCell() {
    // centerX/Z = focus cell center в локальном field-кадре: смена focus cell лишь
    // сдвигает трансформ на целую клетку.
    const a = buildTreeSurfaceTraceInput({ focusCellX: 3, focusCellZ: -2 }, 5, 0, makeTraceConfig());
    assertNear(a.centerX, 15, "centerX = focusCellX*cellSize");
    assertNear(a.centerZ, -10, "centerZ = focusCellZ*cellSize");
    assertEqual(a.focusCellX, 3, "input carries focusCellX");
    assertEqual(a.focusCellZ, -2, "input carries focusCellZ");
}

function testTraceConfigRevisionIndependentOfFocus() {
    // WORLD_SCROLL/смена focus cell не входят в configRevision: geometry не
    // пересобирается при движении, только при изменении config/окон/порогов.
    const config = makeTraceConfig();
    const a = buildTreeSurfaceTraceInput({ focusCellX: 0, focusCellZ: 0 }, 5, 3.2, config);
    const b = buildTreeSurfaceTraceInput({ focusCellX: 25, focusCellZ: -40 }, 5, 91.7, config);
    assertEqual(a.configRevision, b.configRevision, "configRevision stable across focus/baseY");

    const c = buildTreeSurfaceTraceInput({ focusCellX: 0, focusCellZ: 0 }, 5, 0, makeTraceConfig({ farChunks: 16 }));
    assert(a.configRevision !== c.configRevision, "configRevision changes with window config");
}

function testTraceVerticalLevels() {
    const input = buildTreeSurfaceTraceInput(
        { focusCellX: 0, focusCellZ: 0 },
        5,
        0,
        makeTraceConfig({
            nearChunks: 2,
            midChunks: 4,
            farChunks: 15,
            verticalDebugEnabled: true,
            verticalLod: { ...createSurfaceVerticalLodConfig(), near_end_cells: 4, fit_end_cells: 8, far_end_cells: 16 },
        }),
    );
    assert(input.verticalDebugEnabled, "verticalDebugEnabled reflected");
    assertEqual((input.verticalLevels ?? []).length, 3, "three vertical tiers");
    const [near, fit, far] = input.verticalLevels!;
    // Контрольный размер: пороги 4/8/16 cells на base cell 5 -> 20/40/80 world units.
    assertNear(near.height, 20, "near_end 4 cells -> 20 wu");
    assertNear(fit.height, 40, "fit_end 8 cells -> 40 wu");
    assertNear(far.height, 80, "far_end 16 cells -> 80 wu");
    // Каждый tier несёт собственный XZ footprint (Near/Mid/Far окно).
    assertEqual(near.outerWindow, 5, "near tier footprint 5");
    assertEqual(fit.outerWindow, 9, "fit tier footprint 9");
    assertEqual(far.outerWindow, 31, "far tier footprint 31");
    assertEqual(String(near.color), CHUNK_TIER_COLORS.near, "near tier ChunkTierColors");
}

function testTraceVerticalDebugGate() {
    const off = buildTreeSurfaceTraceInput({ focusCellX: 0, focusCellZ: 0 }, 5, 0, makeTraceConfig({ verticalDebugEnabled: false }));
    assert(!off.verticalDebugEnabled, "vertical debug off gate");
    const on = buildTreeSurfaceTraceInput({ focusCellX: 0, focusCellZ: 0 }, 5, 0, makeTraceConfig({ verticalDebugEnabled: true }));
    assert(on.verticalDebugEnabled, "vertical debug on gate");
}

function testTraceHeroProbeIsAdditivePresentationOnly() {
    const focus = { focusCellX: 3, focusCellZ: -2, centerFieldX: 16.4, centerFieldZ: -8.7 };
    const world = buildTreeSurfaceTraceInput(focus, 5, 0, makeTraceConfig());
    assertNear(world.centerX, 15, "primary trace snaps to the focus cell center X");
    assertNear(world.centerZ, -10, "primary trace snaps to the focus cell center Z");

    const hero = buildTreeSurfaceTraceInput(
        focus,
        5,
        0,
        makeTraceConfig({ heroProbe: true, heroValid: true, heroOffsetY: 7 }),
    );
    assertNear(hero.centerX, 15, "Hero Probe must not move the primary trace X");
    assertNear(hero.centerZ, -10, "Hero Probe must not move the primary trace Z");
    assertNear(hero.heroProbe?.centerX ?? Number.NaN, 16.4,
        "Hero Probe keeps the unquantized residency center X");
    assertNear(hero.heroProbe?.centerY ?? Number.NaN, 7,
        "Hero Probe keeps the actual Hero Y");
    assertNear(hero.heroProbe?.centerZ ?? Number.NaN, -8.7,
        "Hero Probe keeps the unquantized residency center Z");
    assert(hero.heroProbe?.valid === true, "valid ProductionFocus shows the probe");
    // Probe is only a second transform: addressing/rebuild policy remain identical.
    assertEqual(hero.focusCellX, world.focusCellX, "Hero Probe must not move the focus cell");
    assertEqual(hero.focusCellZ, world.focusCellZ, "Hero Probe must not move the focus cell Z");
    assertEqual(hero.configRevision, world.configRevision,
        "Hero Probe must not enter the geometry rebuild key");

    // Without a valid Hero snapshot the requested state remains, but projection is hidden.
    const fallback = buildTreeSurfaceTraceInput(
        { focusCellX: 3, focusCellZ: -2 },
        5,
        0,
        makeTraceConfig({ heroProbe: true, heroValid: false }),
    );
    assertNear(fallback.centerX, 15, "invalid probe leaves primary trace on world");
    assert(fallback.heroProbe?.enabled === true && fallback.heroProbe.valid === false,
        "invalid focus hides only the probe without clearing requested state");

    // 1.2 C: Effective — только презентация. Адресация и rebuild-ключ не меняются.
    const effectiveOn = buildTreeSurfaceTraceInput(
        focus,
        5,
        0,
        makeTraceConfig({ effective: { enabled: true, verticalZone: "far" } }),
    );
    assertEqual(effectiveOn.focusCellX, world.focusCellX, "Effective must not move the focus cell");
    assertEqual(effectiveOn.configRevision, world.configRevision,
        "Effective must not enter the owner config revision");
    assertEqual(effectiveOn.effective?.verticalZone, "far", "vertical zone passes to the view");
}

// A2: continuous data-центр F=C+A делает Hero Probe scene-стационарным под
// flow. Инвариант мира: centerField = canonical Hero + autonomous phase
// (комментарий TreeChunkLodRenderer), корень группы = origin + flowOffset.
// До фикса centerField обновлялся только при rebuild (ступенькой раз в клетку),
// и hero-scene дрейфовал с flow ровно как world.
function testHeroProbeSceneStationaryUnderFlow() {
    const chunkSize = 5;
    const hero = makeFocus(7.3, 0, -4.1);
    const originX = 0;
    const heroSceneXs: number[] = [];
    const worldSceneXs: number[] = [];
    for (const p of [0, 1.7, 3.9, 6.2]) {
        const centerFieldX = 7.3 + p;
        const flowOffsetX = -p;
        const window = makeWindow({
            chunkSize,
            centerFieldX,
            centerFieldZ: 0,
            centerChunkX: Math.round(centerFieldX / chunkSize),
        });
        const focus = resolveTreeResidencyFocus(hero, window, originX, 0);
        const heroInput = buildTreeSurfaceTraceInput(
            focus,
            chunkSize,
            0,
            makeTraceConfig({ heroProbe: true, heroValid: true }),
        );
        const worldInput = buildTreeSurfaceTraceInput(focus, chunkSize, 0, makeTraceConfig());
        // Scene-позиция probe = корень группы (origin + flowOffset) + local center.
        heroSceneXs.push(originX + flowOffsetX + (heroInput.heroProbe?.centerX ?? 0));
        worldSceneXs.push(originX + flowOffsetX + worldInput.centerX);
    }
    heroSceneXs.forEach((x, index) => {
        assertNear(x, 7.3, `Hero Probe is scene-stationary under flow (frame ${index})`);
    });
    // world без изменений: локальный центр — снап клетки, сцена едет с миром
    // между ре-снапами (кадры 0 и 1 дают разные scene-позиции).
    assertNear(worldSceneXs[0], 5, "world frame 0: snapped cell rides the world");
    assertNear(worldSceneXs[1], 8.3, "world frame 1: same cell, scene moved with flow");
    assert(
        Math.abs(worldSceneXs[0] - worldSceneXs[1]) > 1,
        "world anchor must NOT be scene-stationary under flow",
    );
}

const tests: Array<[string, () => void]> = [
    ["focus from ProductionFocus", testFocusFromProductionFocus],
    ["focus fallback to window", testFocusFallbackToWindow],
    ["focus ignores invalid snapshot", testFocusIgnoresInvalidSnapshot],
    ["HERO_MOVE == WORLD_SCROLL", testHeroMoveEqualsWorldScroll],
    ["camera cannot shift residency", testCameraCannotShiftResidency],
    ["Hero Y cannot shift ground residency", testHeroYCannotShiftGroundResidency],
    ["classify tree lod band", testClassifyTreeLodBand],
    ["trace bands use tier colors", testTraceInputBandsUseTierColors],
    ["trace control-size windows", testTraceControlSizeWindows],
    ["trace bands monotone", testTraceBandsMonotoneWhenConfigInverted],
    ["trace center follows focus cell", testTraceCenterFollowsFocusCell],
    ["trace configRevision independent of focus", testTraceConfigRevisionIndependentOfFocus],
    ["trace vertical levels", testTraceVerticalLevels],
    ["trace vertical debug gate", testTraceVerticalDebugGate],
    ["trace Hero Probe is additive presentation-only", testTraceHeroProbeIsAdditivePresentationOnly],
    ["Hero Probe scene-stationary under flow (A2)", testHeroProbeSceneStationaryUnderFlow],
];

let failures = 0;
for (const [label, run] of tests) {
    try {
        run();
        console.log(`ok   - ${label}`);
    } catch (error) {
        failures += 1;
        console.error(`FAIL - ${label}: ${(error as Error).message}`);
    }
}
if (failures > 0) {
    console.error(`\n${failures} test(s) failed`);
    process.exit(1);
} else {
    console.log(`\nAll ${tests.length} TreeGroundResidency tests passed`);
}
