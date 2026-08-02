import { BufferAttribute, BufferGeometry, Group, LineSegments } from "three";

import { ChunkLayerTraceView } from "../WorldField/ChunkLayerTraceView";
import { MorphMeshLodDebug, type MorphMeshLodDebugInput } from "./MorphMeshLodDebug";

function assertEqual<T>(actual: T, expected: T, label: string) {
    if (actual !== expected) {
        throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`);
    }
}

function assertNear(actual: number, expected: number, label: string, eps = 1e-6) {
    if (Math.abs(actual - expected) > eps) {
        throw new Error(`${label}: expected ~${expected}, got ${actual}`);
    }
}

// Контрольный размер v2 (CHUNK_SYSTEM): base cell 5, XZ окна 5/9/31 → spans
// 25/45/155; vertical пороги 5/9/31 клеток. Owner (MorphMeshLodDebug) обязан
// прокинуть эти входы в updateSurface без изменения контракта.
function makeInput(patch: Partial<MorphMeshLodDebugInput> = {}): MorphMeshLodDebugInput {
    return {
        cellSize: 5,
        nearWindow: 5,
        midWindow: 9,
        farWindow: 31,
        focusCellX: 4,
        focusCellZ: -3,
        centerX: 22.5,
        centerZ: -17.5,
        baseY: 3,
        configRevision: "5|5|9|31|5|9|31|0",
        verticalDebugEnabled: true,
        verticalLod: { nearEndCells: 5, fitEndCells: 9, farEndCells: 31 },
        ...patch,
    };
}

function getTrace(debug: MorphMeshLodDebug): ChunkLayerTraceView {
    const trace = debug.children[0];
    if (!(trace instanceof ChunkLayerTraceView)) throw new Error("Trace child missing");
    return trace;
}

function getLines(debug: MorphMeshLodDebug, suffix: string): LineSegments {
    const found = getTrace(debug).children.find((child) => child.name.endsWith(suffix));
    if (!(found instanceof LineSegments)) throw new Error(`Missing LineSegments ${suffix}`);
    return found;
}

function getHeroProbe(debug: MorphMeshLodDebug) {
    const probe = getTrace(debug).children.find((child) => child.name.endsWith(":HeroProbe"));
    if (!(probe instanceof Group)) throw new Error("Missing Hero Probe group");
    const lines = probe.children.find((child) => child.name.endsWith(":Lines"));
    if (!(lines instanceof LineSegments)) throw new Error("Missing Hero Probe lines");
    return { probe, lines };
}

function drawCount(lines: LineSegments) {
    return (lines.geometry as BufferGeometry).drawRange.count;
}

function positionVersion(lines: LineSegments) {
    const position = (lines.geometry as BufferGeometry).getAttribute("position");
    if (!(position instanceof BufferAttribute)) throw new Error("no position");
    return position.version;
}

// ── Owner прокидывает окна и focus-cell → канонический v2 grid ────────────────
function testControlGeometryAndTransform() {
    const debug = new MorphMeshLodDebug();
    debug.sync(makeInput());
    const surface = getLines(debug, ":SurfaceXZ");
    // Единые 4 зоны: inert preload = far + 2 → сетка 33×33 (внешнее кольцо —
    // приглушённая полоса preload; runtime-тира у Morph terrain нет).
    assertEqual(drawCount(surface), 33 * 33 * 8, "Surface vertex count (far 31 + inert preload 33)");
    const surfaceColors = (surface.geometry as BufferGeometry).getAttribute("color");
    assertEqual(surfaceColors.itemSize, 4, "Surface colors carry alpha (RGBA)");
    // Первая клетка обхода (угол z=-16) лежит в inert preload-кольце.
    assertNear(surfaceColors.getW(0), 0.35, "Inert preload ring uses the shared reduced alpha");
    const policy = getLines(debug, ":SurfacePolicy");
    assertEqual(drawCount(policy), 3 * 28, "Policy vertex count (3 tiers × 28)");
    const trace = getTrace(debug);
    assertNear(trace.position.x, 22.5, "trace transform X = canonical cell center");
    assertNear(trace.position.y, 3, "trace transform Y = baseY");
    assertNear(trace.position.z, -17.5, "trace transform Z = canonical cell center");
    debug.dispose();
}

// ── WORLD_SCROLL только через transform; один active-update на пересечение ────
function testTransformOnlyScrollAndCrossing() {
    const debug = new MorphMeshLodDebug();
    debug.sync(makeInput());
    const surface = getLines(debug, ":SurfaceXZ");
    const trace = getTrace(debug);
    const version0 = positionVersion(surface);
    const active0 = trace.getMetrics().activeBandUpdates;
    const uploads0 = trace.getMetrics().surfaceGeometryUploads;

    // Та же focus-cell, только сдвиг center → transform-only, без upload/active.
    debug.sync(makeInput({ centerX: 22.625, centerZ: -17.375 }));
    assertNear(trace.position.x, 22.625, "scroll transform X");
    assertNear(trace.position.z, -17.375, "scroll transform Z");
    assertEqual(positionVersion(surface), version0, "No surface upload inside same focus cell");
    assertEqual(trace.getMetrics().activeBandUpdates, active0, "No active update inside same focus cell");

    // Пересечение focus-cell → один active-update, геометрия относительная (reuse).
    debug.sync(makeInput({ focusCellX: 5, centerX: 27.5 }));
    assertEqual(trace.getMetrics().activeBandUpdates, active0 + 1, "One active update at focus-cell crossing");
    assertEqual(trace.getMetrics().surfaceGeometryUploads, uploads0, "Relative geometry reused at focus-cell crossing");
    assertNear(trace.position.x, 27.5, "crossing transform X");
    debug.dispose();
}

// ── Дочерний Vertical D независим от surface XZ (root Chunks D — Group.visible)─
function testVerticalDebugGate() {
    const debug = new MorphMeshLodDebug();
    debug.sync(makeInput({ verticalDebugEnabled: false }));
    const policy = getLines(debug, ":SurfacePolicy");
    assertEqual(debug.visible, true, "Surface XZ stays visible");
    assertEqual(policy.visible, false, "Vertical policy hidden when child D off");

    debug.sync(makeInput({ verticalDebugEnabled: true }));
    assertEqual(policy.visible, true, "Vertical policy visible when child D on");
    debug.dispose();
}

// ── hide() (root Chunks D off) гасит всю сетку ────────────────────────────────
function testHide() {
    const debug = new MorphMeshLodDebug();
    debug.sync(makeInput());
    debug.hide();
    assertEqual(debug.visible, false, "Root hide clears the whole trace");
    debug.dispose();
}

// ── Hero Probe additive: same topology, continuous independent XYZ transform ─
function testHeroProbeIsAdditiveAndTransformOnly() {
    const debug = new MorphMeshLodDebug();
    debug.sync(makeInput({
        heroProbe: {
            enabled: true,
            valid: true,
            centerX: 30.25,
            centerY: 17.5,
            centerZ: -4.75,
        },
    }));
    const surface = getLines(debug, ":SurfaceXZ");
    const surfaceVersion = positionVersion(surface);
    const { probe, lines } = getHeroProbe(debug);
    assertEqual(probe.visible, true, "Hero Probe visible when requested and valid");
    assertEqual(lines.geometry, surface.geometry, "Hero Probe shares owner topology geometry");
    assertNear(probe.position.x, 30.25 - 22.5, "Hero Probe local X");
    assertNear(probe.position.y, 17.5 - 3, "Hero Probe local Y");
    assertNear(probe.position.z, -4.75 - (-17.5), "Hero Probe local Z");

    debug.sync(makeInput({
        heroProbe: {
            enabled: true,
            valid: true,
            centerX: 31.5,
            centerY: 19,
            centerZ: -3.25,
        },
    }));
    assertEqual(positionVersion(surface), surfaceVersion, "Hero movement does not upload owner geometry");
    assertNear(probe.position.x, 31.5 - 22.5, "Hero Probe follows continuous X");
    assertNear(probe.position.y, 19 - 3, "Hero Probe follows continuous Y");
    assertNear(probe.position.z, -3.25 - (-17.5), "Hero Probe follows continuous Z");

    debug.sync(makeInput({
        heroProbe: {
            enabled: false,
            valid: true,
            centerX: 31.5,
            centerY: 19,
            centerZ: -3.25,
        },
    }));
    assertEqual(probe.visible, false, "Hero Probe hides without changing primary trace");
    assertEqual(debug.visible, true, "Primary Morph trace remains visible");
    debug.dispose();
}

testControlGeometryAndTransform();
testTransformOnlyScrollAndCrossing();
testVerticalDebugGate();
testHide();
testHeroProbeIsAdditiveAndTransformOnly();

console.log("MorphMeshLodDebug v2 trace tests passed");
