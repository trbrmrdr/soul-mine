import {
    BufferAttribute,
    Group,
    LineBasicMaterial,
    LineSegments,
} from "three";

import { CHUNK_TIER_COLORS } from "./ChunkTierColors";
import { normalizeChunkTraceHeroProbe } from "./ChunkTraceHeroProbe";
import {
    ChunkVolumeTraceView,
    type ChunkVolumeTraceInput,
} from "./ChunkVolumeTraceView";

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

function getLines(view: ChunkVolumeTraceView): LineSegments {
    const child = view.children.find(candidate => candidate instanceof LineSegments);
    if (!(child instanceof LineSegments)) throw new Error("Missing LineSegments child");
    return child;
}

function getHeroProbe(view: ChunkVolumeTraceView) {
    const group = view.children.find(candidate => candidate.name.endsWith(":HeroProbe"));
    if (!(group instanceof Group)) throw new Error("Missing Hero Probe group");
    const lines = group.children.find(candidate => candidate instanceof LineSegments);
    if (!(lines instanceof LineSegments)) throw new Error("Missing Hero Probe lines");
    return { group, lines };
}

function makeInput(patch: Partial<ChunkVolumeTraceInput> = {}): ChunkVolumeTraceInput {
    return {
        enabled: true,
        cellSize: 5,
        bands: [
            { id: "preload", window: 17, color: CHUNK_TIER_COLORS.preload },
            { id: "far", window: 15, color: CHUNK_TIER_COLORS.far },
            { id: "mid", window: 7, color: CHUNK_TIER_COLORS.mid },
            { id: "near", window: 3, color: CHUNK_TIER_COLORS.near },
        ],
        focusCellX: 0,
        focusCellY: 6,
        focusCellZ: 0,
        configRevision: "r1",
        centerX: 0,
        centerY: 30,
        centerZ: 0,
        heightOffset: 0,
        ...patch,
    };
}

// ─── 12 рёбер × 4 зоны, world-размеры окон, движение — только transform ──────
function testNestedFramesAndTransformOnlyMotion() {
    const view = new ChunkVolumeTraceView({ name: "VolumeTraceTest" });
    view.updateVolume(makeInput());
    const lines = getLines(view);

    assertEqual(lines.geometry.drawRange.count, 4 * 24, "4 zones × 12 edges × 2 vertices");
    assertNear(view.position.x, 0, "root X follows the anchor");
    assertNear(view.position.y, 30, "root Y follows the anchor");

    // Внешняя зона (preload 17 клеток × 5) — первая в буфере, полуразмер 42.5.
    const position = lines.geometry.getAttribute("position");
    let maxAbs = 0;
    for (let vertex = 0; vertex < 24; vertex++) {
        maxAbs = Math.max(maxAbs, Math.abs(position.getX(vertex)));
    }
    assertNear(maxAbs, 17 * 5 * 0.5, "outer window world half-span (17 cells × 5)");

    const uploadsAfterFirst = view.getMetrics().geometryUploads;
    const allocationsAfterFirst = view.getMetrics().bufferAllocations;

    // Непрерывное движение WORLD_SCROLL — только transform.
    for (let step = 0; step < 50; step++) {
        view.updateVolume(makeInput({ centerX: step * 0.37, centerZ: -step * 0.21 }));
    }
    assertNear(view.position.x, 49 * 0.37, "continuous motion lands in the transform");
    assertEqual(view.getMetrics().geometryUploads, uploadsAfterFirst,
        "continuous motion must not upload geometry");
    assertEqual(view.getMetrics().bufferAllocations, allocationsAfterFirst,
        "continuous motion must not allocate buffers");

    // Смена focus cell (re-snap на клетку) — тоже только transform + счётчик.
    const activeBefore = view.getMetrics().activeStateUpdates;
    view.updateVolume(makeInput({ focusCellX: 1, centerX: 5 }));
    assertEqual(view.getMetrics().activeStateUpdates, activeBefore + 1,
        "focus-cell crossing bumps the active-state counter once");
    assertEqual(view.getMetrics().geometryUploads, uploadsAfterFirst,
        "focus-cell crossing must not rebuild geometry");
    assertNear(view.position.x, 5, "focus-cell crossing re-snaps the transform");

    // Смена config (band window) — единственный повод пересобрать буфер.
    view.updateVolume(makeInput({
        bands: [
            { id: "preload", window: 19, color: CHUNK_TIER_COLORS.preload },
            { id: "far", window: 15, color: CHUNK_TIER_COLORS.far },
            { id: "mid", window: 7, color: CHUNK_TIER_COLORS.mid },
            { id: "near", window: 3, color: CHUNK_TIER_COLORS.near },
        ],
        configRevision: "r2",
    }));
    assertEqual(view.getMetrics().geometryUploads, uploadsAfterFirst + 1,
        "band change rebuilds geometry exactly once");
    view.dispose();
}

// ─── Нормализация окон: чётное окно приводится к нечётному ───────────────────
function testWindowNormalization() {
    const view = new ChunkVolumeTraceView({ name: "VolumeTraceNormalize" });
    view.updateVolume(makeInput({
        bands: [{ id: "near", window: 4, color: CHUNK_TIER_COLORS.near }],
    }));
    const position = getLines(view).geometry.getAttribute("position");
    let maxAbs = 0;
    for (let vertex = 0; vertex < 24; vertex++) {
        maxAbs = Math.max(maxAbs, Math.abs(position.getX(vertex)));
    }
    assertNear(maxAbs, 5 * 5 * 0.5, "even window 4 normalizes to odd 5");
    view.dispose();
}

// ─── Debug Off — нулевая стоимость ───────────────────────────────────────────
function testDebugOffZeroCost() {
    const view = new ChunkVolumeTraceView({ name: "VolumeTraceOff" });
    view.updateVolume(makeInput());
    const metricsBefore = { ...view.getMetrics() };

    for (let step = 0; step < 20; step++) {
        view.updateVolume(makeInput({
            enabled: false,
            focusCellX: step,
            configRevision: `off-${step}`,
            centerX: step * 3,
        }));
    }
    assertEqual(view.visible, false, "Debug Off hides the trace root");
    assertEqual(view.getMetrics().geometryUploads, metricsBefore.geometryUploads,
        "Debug Off must not upload geometry");
    assertEqual(view.getMetrics().activeStateUpdates, metricsBefore.activeStateUpdates,
        "Debug Off must not track active state");
    assertEqual(view.getMetrics().bufferAllocations, metricsBefore.bufferAllocations,
        "Debug Off must not allocate");
    view.dispose();
}

// ─── C: подсветка focus-клетки — transform-only ступенька по клеткам ─────────
function testFocusCellHighlightTransformOnly() {
    const view = new ChunkVolumeTraceView({ name: "VolumeTraceFocus" });
    view.updateVolume(makeInput({ focusCellHighlightEnabled: true }));
    const focusBox = view.children.find(child => child.name.endsWith(":FocusCell")) as LineSegments;
    assert(focusBox instanceof LineSegments, "focus cell box child exists");
    assertEqual(focusBox.geometry.getAttribute("position").count, 24, "12-edge single-cell box");
    // world: якорь == центру focus-клетки → локальный ноль.
    assertNear(focusBox.position.x, 0, "world: box sits at the grid center");
    assertNear(focusBox.position.y, 0, "world: box Y at the anchored cell");
    assertNear(focusBox.scale.x, 5, "box scaled by cellSize");

    const uploads = view.getMetrics().geometryUploads;
    // hero: якорь уезжает на героя (unquantized), бокс — ступенька по клеткам.
    view.updateVolume(makeInput({
        focusCellHighlightEnabled: true,
        centerX: 1.3,
        centerY: 31.7,
        centerZ: -2.1,
    }));
    assertNear(focusBox.position.x, 0 * 5 - 1.3, "hero: box steps to the true cell (X)");
    assertNear(focusBox.position.y, 6 * 5 - 31.7, "hero: box keeps the true cell (Y)");
    assertNear(focusBox.position.z, 0 * 5 - -2.1, "hero: box keeps the true cell (Z)");
    assertEqual(view.getMetrics().geometryUploads, uploads,
        "focus highlight is transform-only (no rebuild)");

    view.updateVolume(makeInput({ focusCellHighlightEnabled: false }));
    assertEqual(focusBox.visible, false, "focus highlight can be disabled");
    view.dispose();
}

// ─── D/1.2 E: faces-lattice — только по флагу band, в geometry key ───────────
function testInnerLattice() {
    const view = new ChunkVolumeTraceView({ name: "VolumeTraceLattice" });
    const lines = getLines(view);
    // off: 4 рамки = 96 вершин (default-вид не меняется).
    view.updateVolume(makeInput());
    assertEqual(lines.geometry.drawRange.count, 96, "lattice off keeps 4 frames (96 vertices)");

    // near (faces): окно W → B=W+1 границ, 8B линий = 16B вершин на гранях
    // (верх/низ XZ + вертикали 4 боков, без внутренних сечений). W=3 → 64.
    const uploads = view.getMetrics().geometryUploads;
    view.updateVolume(makeInput({
        bands: [
            { id: "preload", window: 17, color: CHUNK_TIER_COLORS.preload },
            { id: "far", window: 15, color: CHUNK_TIER_COLORS.far },
            { id: "mid", window: 7, color: CHUNK_TIER_COLORS.mid },
            { id: "near", window: 3, color: CHUNK_TIER_COLORS.near, lattice: true },
        ],
    }));
    assertEqual(view.getMetrics().geometryUploads, uploads + 1, "lattice change rebuilds once");
    assertEqual(lines.geometry.drawRange.count, 96 + 16 * 4,
        "near face-lattice adds 16×(W+1) vertices");

    // Полная XYZ-разлиновка owner-window — 3 семейства ×
    // (W+1)² линий × 2 вершины; W=3 → 96. Смена режима — один rebuild.
    view.updateVolume(makeInput({
        bands: [
            { id: "preload", window: 17, color: CHUNK_TIER_COLORS.preload },
            { id: "far", window: 15, color: CHUNK_TIER_COLORS.far },
            { id: "mid", window: 7, color: CHUNK_TIER_COLORS.mid },
            { id: "near", window: 3, color: CHUNK_TIER_COLORS.near, lattice: "volume" },
        ],
    }));
    assertEqual(view.getMetrics().geometryUploads, uploads + 2, "faces→volume rebuilds once (state key)");
    assertEqual(lines.geometry.drawRange.count, 96 + 3 * 16 * 2,
        "near volume-lattice adds 3×(W+1)²×2 vertices");
    // Алиас legacy true ≡ faces: возврат — снова один rebuild, те же 64.
    view.updateVolume(makeInput({
        bands: [
            { id: "preload", window: 17, color: CHUNK_TIER_COLORS.preload },
            { id: "far", window: 15, color: CHUNK_TIER_COLORS.far },
            { id: "mid", window: 7, color: CHUNK_TIER_COLORS.mid },
            { id: "near", window: 3, color: CHUNK_TIER_COLORS.near, lattice: "faces" },
        ],
    }));
    assertEqual(lines.geometry.drawRange.count, 96 + 16 * 4,
        "explicit 'faces' matches legacy true vertex count");
    view.dispose();
}

// ─── B: inert-зона несёт пониженную альфу в RGBA-буфере ──────────────────────
function testInertBandAlpha() {
    const view = new ChunkVolumeTraceView({ name: "VolumeTraceInert" });
    view.updateVolume(makeInput({
        bands: [
            { id: "far", window: 7, color: CHUNK_TIER_COLORS.far },
            { id: "preload", window: 9, color: CHUNK_TIER_COLORS.preload, alpha: 0.35 },
        ],
    }));
    const lines = getLines(view);
    const colors = lines.geometry.getAttribute("color");
    assertEqual(colors.itemSize, 4, "volume colors carry alpha (RGBA)");
    // Внешняя зона (preload, inert) пишется первой: её вершины с альфой 0.35.
    assertNear(colors.getW(0), 0.35, "inert band uses the reduced alpha");
    assertNear(colors.getW(25), 1, "real band keeps full alpha");
    view.dispose();
}

function testHeroProbeSharesVolumeGeometryAndMovesByTransform() {
    const view = new ChunkVolumeTraceView({ name: "VolumeHeroProbe" });
    view.updateVolume(makeInput({
        heightOffset: 4,
        heroProbe: {
            enabled: true,
            valid: true,
            centerX: 80,
            centerY: 120,
            centerZ: -35,
        },
    }));

    const primary = getLines(view);
    const { group: probe, lines: probeLines } = getHeroProbe(view);
    assertEqual(probe.visible, true, "valid Hero Probe is visible");
    assertEqual(probeLines.geometry, primary.geometry, "Hero Probe shares full XYZ geometry");
    assertNear(view.position.x + probe.position.x, 80, "probe absolute Hero X");
    assertNear(view.position.y + probe.position.y, 124,
        "probe keeps owner height offset above Hero Y");
    assertNear(view.position.z + probe.position.z, -35, "probe absolute Hero Z");

    const metrics = { ...view.getMetrics() };
    const position = primary.geometry.getAttribute("position");
    if (!(position instanceof BufferAttribute)) throw new Error("Primary position is not BufferAttribute");
    const positionVersion = position.version;
    view.updateVolume(makeInput({
        heightOffset: 4,
        heroProbe: {
            enabled: true,
            valid: true,
            centerX: 82.5,
            centerY: 123,
            centerZ: -31,
            opacityScale: 0.4,
        },
    }));
    assertNear(view.position.x + probe.position.x, 82.5, "volume probe transform X");
    assertNear(view.position.y + probe.position.y, 127, "volume probe transform Y");
    assertNear(view.position.z + probe.position.z, -31, "volume probe transform Z");
    assertEqual(view.getMetrics().geometryUploads, metrics.geometryUploads,
        "probe motion does not rebuild the volume geometry");
    assertEqual(view.getMetrics().bufferAllocations, metrics.bufferAllocations,
        "probe motion does not allocate volume buffers");
    assertEqual(position.version, positionVersion,
        "probe motion does not upload the shared position buffer");
    const probeMaterial = probeLines.material;
    if (!(probeMaterial instanceof LineBasicMaterial)) throw new Error("Probe material is not LineBasicMaterial");
    const primaryMaterial = primary.material;
    if (!(primaryMaterial instanceof LineBasicMaterial)) throw new Error("Primary material is not LineBasicMaterial");
    assertNear(probeMaterial.opacity, primaryMaterial.opacity * 0.4,
        "volume probe opacity is an independent source multiplier");

    view.updateVolume(makeInput({
        heroProbe: {
            enabled: false,
            valid: true,
            centerX: 0,
            centerY: 0,
            centerZ: 0,
        },
    }));
    assertEqual(probe.visible, false, "Hero Probe request Off hides only probe");
    assertEqual(view.visible, true, "Hero Probe request Off keeps primary volume");
    view.dispose();
}

function testHeroProbeConfigMigration() {
    assertEqual(normalizeChunkTraceHeroProbe(true, "world"), true,
        "explicit Hero Probe On wins over legacy anchor");
    assertEqual(normalizeChunkTraceHeroProbe(false, "hero"), false,
        "explicit Hero Probe Off wins over legacy anchor");
    assertEqual(normalizeChunkTraceHeroProbe(undefined, "hero"), true,
        "legacy hero anchor migrates to Hero Probe On");
    assertEqual(normalizeChunkTraceHeroProbe(undefined, "world", true), true,
        "fallback is preserved without legacy hero anchor");
}

testNestedFramesAndTransformOnlyMotion();
testWindowNormalization();
testDebugOffZeroCost();
testFocusCellHighlightTransformOnly();
testInnerLattice();
testInertBandAlpha();
testHeroProbeSharesVolumeGeometryAndMovesByTransform();
testHeroProbeConfigMigration();

console.log("ChunkVolumeTraceView tests passed");
