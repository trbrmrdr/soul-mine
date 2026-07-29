import { Vector3 } from "three";

import {
    publishChunkTraceFrameFocus,
    readChunkTraceFrameFocus,
} from "./ChunkTraceFrameFocus";
import { createHeroLatticeConfig, normalizeHeroLatticeConfigInPlace } from "./HeroLatticeConfig";
import { HeroLatticeTrace, type HeroLatticeWorldFieldPort } from "./HeroLatticeTrace";
import type { ProductionFocusSnapshot } from "./ProductionFocus";

function assert(condition: boolean, label: string) {
    if (!condition) throw new Error(label);
}

function assertNear(actual: number, expected: number, label: string, eps = 1e-4) {
    if (Math.abs(actual - expected) > eps) {
        throw new Error(`${label}: expected ~${expected}, got ${actual}`);
    }
}

const CELL = 5;

function makeWorld(scrollX = 0, scrollZ = 0): HeroLatticeWorldFieldPort {
    const origin = new Vector3(0, 0, 0);
    return {
        chunkConfig: { chunkSize: CELL },
        origin,
        layoutFieldToWorldPosition: (fx: number, fz: number, y = 0, out = new Vector3()) =>
            out.set(origin.x + fx + scrollX, y, origin.z + fz + scrollZ),
    };
}

function makeFocus(
    cellX: number,
    cellY: number,
    cellZ: number,
    layoutX = cellX * CELL,
    layoutY = cellY * CELL,
    layoutZ = cellZ * CELL,
): ProductionFocusSnapshot {
    return {
        valid: true,
        focusCell: { x: cellX, y: cellY, z: cellZ },
        canonicalLayoutPosition: new Vector3(layoutX, layoutY, layoutZ),
        heroWorldPosition: new Vector3(layoutX, layoutY, layoutZ),
        origin: new Vector3(),
        layoutScrollOffset: new Vector3(),
        heroVelocity: new Vector3(),
        cellSize: CELL,
        travelRevision: 0,
    } as unknown as ProductionFocusSnapshot;
}

// ─── Debug Off — нулевая стоимость, ни одного upload ─────────────────────────
function testDebugOffZeroCost() {
    const config = createHeroLatticeConfig();
    const lattice = new HeroLatticeTrace(config);
    const world = makeWorld();
    for (let i = 0; i < 30; i++) lattice.update(world, makeFocus(0, 0, 0));
    assert(lattice.visible === false, "Debug Off keeps the lattice hidden");
    assert(lattice.getMetrics().geometryUploads === 0, "Debug Off does zero uploads");
    assert(lattice.getVertexCount() === 0, "Debug Off keeps zero vertices");
}

// ─── Включение: один upload, вершинный бюджет стабилен ───────────────────────
function testEnableBudgetAndTransformOnlyMotion() {
    const config = createHeroLatticeConfig();
    config.enabled = true;
    const lattice = new HeroLatticeTrace(config);
    const world = makeWorld();

    lattice.update(world, makeFocus(0, 0, 0));
    assert(lattice.visible === true, "enabled lattice is visible");
    const uploads = lattice.getMetrics().geometryUploads;
    assert(uploads === 1, `enable costs exactly one upload, got ${uploads}`);
    const vertexBudget = lattice.getVertexCount();
    // Default 5/9/15/17: 4 рамки (4×24) + near volume XYZ (3×6²×2)
    // + mid faces (16×10) = 96 + 216 + 160 = 472.
    assert(vertexBudget === 472, `default vertex budget 472, got ${vertexBudget}`);

    // Полёт героя: клетки и суб-клеточные позиции — transform-only.
    for (let i = 0; i < 60; i++) {
        const t = i * 0.37;
        lattice.update(world, makeFocus(
            Math.round(t / CELL),
            0,
            Math.round(t * 0.5 / CELL),
            t,
            1.2,
            t * 0.5,
        ));
    }
    assert(lattice.getMetrics().geometryUploads === uploads,
        "hero flight (cells + sub-cell) must not rebuild lattice geometry");
    assert(lattice.getVertexCount() === vertexBudget, "vertex budget stays constant in flight");

    // Anchor world: центр = focus cell; переключение в hero — ровно 1 repaint.
    config.debug.grid_anchor = "hero";
    lattice.update(world, makeFocus(2, 1, 0, 2 * CELL + 1.7, CELL + 0.4, 0.9));
    assert(lattice.getMetrics().geometryUploads === uploads + 1,
        "anchor switch repaints exactly once (state key)");
    for (let i = 0; i < 30; i++) {
        lattice.update(world, makeFocus(2, 1, 0, 2 * CELL + 1.7 + Math.sin(i) * 0.4, CELL + 0.4, 0.9));
    }
    assert(lattice.getMetrics().geometryUploads === uploads + 1,
        "sub-cell wobble under hero anchor stays transform-only");

    // Смена окна — честный rebuild по state key.
    config.windows.mid = 11;
    normalizeHeroLatticeConfigInPlace(config);
    lattice.update(world, makeFocus(2, 1, 0));
    assert(lattice.getMetrics().geometryUploads === uploads + 2,
        "window change costs exactly one rebuild");
}

// ─── Canonical layout-root + якорь world|hero ────────────────────────────────
function testLayoutRootAndAnchor() {
    const config = createHeroLatticeConfig();
    config.enabled = true;
    const lattice = new HeroLatticeTrace(config);
    const world = makeWorld(7.5, -3.25);

    lattice.update(world, makeFocus(3, 2, -1));
    assertNear(lattice.position.x, 7.5, "root X = canonical layout-root (origin + scroll)");
    assertNear(lattice.position.z, -3.25, "root Z = canonical layout-root");
    const view = lattice.children.find(child => child.name === "HeroLatticeTraceView")!;
    assertNear(view.position.x, 3 * CELL, "world anchor X snaps to the focus cell");
    assertNear(view.position.y, 2 * CELL, "world anchor follows hero Y cell (кубы)");
    assertNear(view.position.z, -1 * CELL, "world anchor Z snaps to the focus cell");

    config.debug.grid_anchor = "hero";
    lattice.update(world, makeFocus(3, 2, -1, 3 * CELL + 1.1, 2 * CELL + 0.6, -CELL + 0.2));
    assertNear(view.position.x, 3 * CELL + 1.1, "hero anchor X is unquantized (XYZ axes)");
    assertNear(view.position.y, 2 * CELL + 0.6, "hero anchor Y is unquantized");
    assertNear(view.position.z, -CELL + 0.2, "hero anchor Z is unquantized");

    // Без снапшота hero ведёт себя как world на layout-нуле.
    lattice.update(world, null);
    assertNear(view.position.x, 0, "no snapshot → cell 0 (hero behaves as world)");
    assert(lattice.visible === true, "lattice stays visible without a snapshot");
}

// ─── Презентационный канал кадра ─────────────────────────────────────────────
function testFrameFocusChannel() {
    publishChunkTraceFrameFocus(null);
    assert(readChunkTraceFrameFocus() === null, "channel starts empty");
    const focus = makeFocus(1, 0, 2);
    publishChunkTraceFrameFocus(focus);
    assert(readChunkTraceFrameFocus() === focus, "channel returns the published snapshot by reference");
    publishChunkTraceFrameFocus(null);
    assert(readChunkTraceFrameFocus() === null, "publish(null) clears the channel");
}

// ─── Normalize: нечётность, порядок окон, identity вложенных объектов ────────
function testConfigNormalize() {
    const config = createHeroLatticeConfig();
    const windowsRef = config.windows;
    const debugRef = config.debug;
    config.windows.near = 8 as any;
    config.windows.mid = 3 as any;
    config.windows.far = "abc" as any;
    (config.debug as any).grid_anchor = "banana";
    normalizeHeroLatticeConfigInPlace(config);
    assert(config.windows.near === 9, "near snaps to odd");
    assert(config.windows.mid >= config.windows.near, "mid >= near");
    assert(config.windows.far >= config.windows.mid, "far falls back and keeps order");
    assert(config.windows.preload >= config.windows.far, "preload >= far");
    assert(config.debug.grid_anchor === "world", "invalid anchor normalizes to world");
    assert(config.windows === windowsRef && config.debug === debugRef,
        "normalize preserves nested identity (Tweakpane bindings)");
}

testDebugOffZeroCost();
testEnableBudgetAndTransformOnlyMotion();
testLayoutRootAndAnchor();
testFrameFocusChannel();
testConfigNormalize();

console.log("HeroLatticeTrace tests passed");
