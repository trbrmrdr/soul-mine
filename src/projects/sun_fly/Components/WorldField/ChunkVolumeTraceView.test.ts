import { LineSegments } from "three";

import { CHUNK_TIER_COLORS } from "./ChunkTierColors";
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

    // Непрерывное движение (WORLD_SCROLL/Grid Anchor) — только transform.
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

testNestedFramesAndTransformOnlyMotion();
testWindowNormalization();
testDebugOffZeroCost();

console.log("ChunkVolumeTraceView tests passed");
