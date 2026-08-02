import {
    resolveChunkTraceLatchedCell,
    combineEffectiveZones,
    createChunkTraceEffectiveField,
    resolveEffectiveVerticalZone,
    resolveEffectiveVerticalZoneFromWorld,
    resolveEffectiveZonePresentation,
} from "./ChunkTraceDebugFields";
import {
    CHUNK_TIER_COLORS,
    CHUNK_TRACE_OUT_ALPHA,
} from "./ChunkTierColors";

const EPSILON = 1e-9;

function assert(condition: boolean, label: string) {
    if (!condition) throw new Error(label);
}

function assertNear(actual: number, expected: number, label: string) {
    if (Math.abs(actual - expected) > EPSILON) {
        throw new Error(`${label}: expected ~${expected}, got ${actual}`);
    }
}

// ─── C: «Зонирование от героя» — вертикальная стадия и max-комбинация ────────
function testEffectiveZoning() {
    const thresholds = { near_end_cells: 6, fit_end_cells: 15, far_end_cells: 40 };
    // Герой на земле (0 клеток) → near: полосы остаются как статика.
    assert(resolveEffectiveVerticalZone(0, thresholds) === "near", "on the ground → near");
    assert(resolveEffectiveVerticalZone(5, thresholds) === "near", "below near_end → near");
    assert(resolveEffectiveVerticalZone(6, thresholds) === "mid", "at near_end → mid");
    assert(resolveEffectiveVerticalZone(15, thresholds) === "far", "at fit_end → far");
    assert(resolveEffectiveVerticalZone(40, thresholds) === "out", "at far_end → Out");
    assert(resolveEffectiveVerticalZone(-7, thresholds) === "mid", "distance is |Δ| (below surface too)");

    // Горизонталь + вертикаль комбинируются через max по рангу стадий.
    assert(combineEffectiveZones("near", "near") === "near", "ground keeps statics");
    assert(combineEffectiveZones("near", "far") === "far", "vertical lifts near → far");
    assert(combineEffectiveZones("far", "mid") === "far", "horizontal already farther");
    assert(combineEffectiveZones("preload", "far") === "preload", "preload stays preload");
    assert(combineEffectiveZones("preload", "out") === "out", "vertical Out ghosts everything");
    assert(combineEffectiveZones("near", "out") === "out", "whole window in Out");

    // Презентация: Out = Far-цвет с призрачной альфой; остальное — токены.
    const out = resolveEffectiveZonePresentation("out", 1);
    assert(out.color === CHUNK_TIER_COLORS.far, "Out draws with the Far token");
    assertNear(out.alpha, CHUNK_TRACE_OUT_ALPHA, "Out uses the shared ghost alpha");
    const mid = resolveEffectiveZonePresentation("mid", 0.35);
    assert(mid.color === CHUNK_TIER_COLORS.mid, "zones use tier tokens");
    assertNear(mid.alpha, 0.35, "non-Out keeps the band base alpha (inert stays inert)");

    // Из мировых координат: дистанция — разность canonical cell-индексов Y.
    const cell = 5;
    assert(resolveEffectiveVerticalZoneFromWorld(1.3, 0.4, 0, cell, thresholds) === "near",
        "hero on the ground (same cell) → near");
    assert(resolveEffectiveVerticalZoneFromWorld(0.4 + 7 * cell, 0.4, 0, cell, thresholds) === "mid",
        "hero +7 cells up → mid");
    assert(resolveEffectiveVerticalZoneFromWorld(0.4 + 41 * cell, 0.4, 0, cell, thresholds) === "out",
        "hero above far_end → Out");
    assert(resolveEffectiveVerticalZoneFromWorld(Number.NaN, 0, 0, cell, thresholds) === "near",
        "invalid hero → near (no vertical contribution)");

    // Латч Y-клетки героя (зона входит в geometry state key): дрожание на
    // границе клетки 5|6 у порога near_end=6 без латча мигало бы near↔mid.
    const latch = { heroCellY: Number.NaN };
    assert(resolveEffectiveVerticalZoneFromWorld(5.49 * cell, 0, 0, cell, thresholds, latch) === "near",
        "first frame latches the nearest cell (5 → near)");
    assert(latch.heroCellY === 5, "latch stores the quantized hero Y-cell");
    assert(resolveEffectiveVerticalZoneFromWorld(5.55 * cell, 0, 0, cell, thresholds, latch) === "near",
        "wobble past .5 stays latched (no re-upload flicker)");
    assert(resolveEffectiveVerticalZoneFromWorld(5.49 * cell, 0, 0, cell, thresholds, latch) === "near",
        "wobble back stays latched too");
    assert(resolveEffectiveVerticalZoneFromWorld(5.71 * cell, 0, 0, cell, thresholds, latch) === "mid",
        "real crossing (beyond 0.5+0.15) switches the zone");
    assert(latch.heroCellY === 6, "latch advanced to cell 6");
    assert(resolveEffectiveVerticalZoneFromWorld(5.55 * cell, 0, 0, cell, thresholds, latch) === "mid",
        "hysteresis holds on the way down");
    assert(resolveEffectiveVerticalZoneFromWorld(5.3 * cell, 0, 0, cell, thresholds, latch) === "near",
        "descending past the guard returns to near");
    // Без латча поведение прежнее (обратная совместимость по 5 аргументам).
    assert(resolveEffectiveVerticalZoneFromWorld(5.55 * cell, 0, 0, cell, thresholds) === "mid",
        "latch-less call keeps plain rounding");
}

// ─── C: единое поле Effective (disabled-опция для volume owners) ─────────────
function testEffectiveFieldFactory() {
    const model = { effective_zones: false };
    const field = createChunkTraceEffectiveField({
        model,
        key: "effective_zones",
        disabled: () => true,
        disabledReason: () => "volume",
        onChange: () => undefined,
    });
    assert(field.id === "debug_effective_zones", "stable field id");
    assert(field.kind === "boolean", "boolean toggle");
    assert(field.disabled?.() === true && field.disabledReason?.() === "volume",
        "volume owners get disabled with a reason");
}

// ─── 1.3 C: Schmitt-латч focus-клетки — один шаг с запасом, без дребезга ─────
function testFocusCellLatch() {
    // Первый кадр принимает ближайшую клетку.
    assert(resolveChunkTraceLatchedCell(0.2, Number.NaN) === 0, "first frame snaps");
    // Внутри полосы гистерезиса (0.5 + 0.15) — держит прежнюю клетку.
    assert(resolveChunkTraceLatchedCell(0.6, 0) === 0, "inside band keeps cell");
    assert(resolveChunkTraceLatchedCell(0.64, 0) === 0, "at 0.64 keeps cell");
    // За полосой — ровно один шаг.
    assert(resolveChunkTraceLatchedCell(0.66, 0) === 1, "beyond band steps once");
    // Осцилляция у границы (0.55 ↔ 0.45) после шага — без дребезга.
    assert(resolveChunkTraceLatchedCell(0.55, 1) === 1, "no flicker back at 0.55");
    assert(resolveChunkTraceLatchedCell(0.45, 1) === 1, "no flicker back at 0.45");
    assert(resolveChunkTraceLatchedCell(0.34, 1) === 0, "returns after real crossing");
    // Быстрый пролёт нескольких клеток — догоняет за один вызов.
    assert(resolveChunkTraceLatchedCell(7.3, 0) === 7, "fast travel catches up");
}

testEffectiveZoning();
testEffectiveFieldFactory();
testFocusCellLatch();

console.log("ChunkTraceDebugFields tests passed");
