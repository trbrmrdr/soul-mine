import { LineSegments, Vector3 } from "three";

import { WorldWindRegionTraceView } from "./WorldWindRegionTraceView";
import type { WorldWindRegionSetLayout } from "./WorldWindRegionLayout";
import { createWorldWindConfig, type WorldWindRegionGridConfig } from "./WorldWindConfig";

const EPSILON = 1e-6;
const CELL = 5;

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

type MutableRange = {
    cellCount: number;
    cellBounds: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
};

function makeRange(min: number, max: number): MutableRange {
    const size = max - min + 1;
    return {
        cellCount: size * size * size,
        cellBounds: { minX: min, maxX: max, minY: min, maxY: max, minZ: min, maxZ: max },
    };
}

function makeRegion(id: "ground" | "mid" | "sky", configured: boolean) {
    return {
        id,
        configured,
        enabled: configured,
        profile: id,
        planned: makeRange(0, 2),
        near: makeRange(0, 0),
        mid: makeRange(0, 1),
        far: makeRange(0, 2),
        active: makeRange(0, 2),
    };
}

/**
 * Duck-typed layout: trace-view читает residencyFocusCell (латченная клетка —
 * rebase-референс), focusCell (сырой, в rebase больше не участвует),
 * grid.cellXYZToWorld, cellSize, topologyRevision и regions.
 */
function makeLayout(topologyRevision = 1) {
    const focusCell = new Vector3(0, 0, 0);
    const residencyFocusCell = new Vector3(0, 0, 0);
    return {
        focusCell,
        residencyFocusCell,
        cellSize: CELL,
        topologyRevision,
        grid: {
            cellXYZToWorld: (x: number, y: number, z: number, out: Vector3) =>
                out.set(x * CELL, y * CELL, z * CELL),
        },
        regions: [makeRegion("ground", true), makeRegion("mid", false), makeRegion("sky", false)],
    } as unknown as WorldWindRegionSetLayout;
}

function makeDebug(): WorldWindRegionGridConfig["debug"] {
    return {
        selected_region: "ground",
        show_all_regions: true,
        show_planned: true,
        show_residency: false,
        show_residency_cells: false,
        show_focus_cell: false,
        show_origin: false,
        color_by: "region",
        sample_color_by: "region",
        depth_mode: "scene",
    } as WorldWindRegionGridConfig["debug"];
}

function getLines(view: WorldWindRegionTraceView): LineSegments {
    const child = view.children.find(candidate => candidate instanceof LineSegments);
    if (!(child instanceof LineSegments)) throw new Error("Missing region LineSegments");
    return child;
}

// ─── Каркас на общем слое: точный line count решётки и стабильный rebuild ────
function testPlannedLatticeAndStableRebuild() {
    const view = new WorldWindRegionTraceView();
    const layout = makeLayout();
    const debug = makeDebug();
    view.update(true, layout, debug, 0.08, "scene");

    const lines = getLines(view);
    // Регион 3×3×3 клетки: 4 boundary/ось → 4×(4+4) горизонтальных + 4×4
    // вертикальных = 48 сегментов = 96 вершин (та же решётка, что до миграции).
    assertEqual(lines.geometry.drawRange.count, 96, "planned lattice line count is unchanged");
    assertNear(view.position.x, 0, "root follows the focus cell center");
    assertNear(view.position.y, 0.08, "height offset lands on the root Y");

    const positionAttribute = lines.geometry.getAttribute("position");
    view.update(true, layout, debug, 0.08, "scene");
    assertEqual(
        lines.geometry.getAttribute("position"),
        positionAttribute,
        "same state key must not rebuild geometry",
    );

    // Смена ЛАТЧЕННОЙ клетки — rebase: geometry key другой, буфер переиспользуется.
    layout.focusCell.set(1, 0, 0);
    layout.residencyFocusCell.set(1, 0, 0);
    view.update(true, layout, debug, 0.08, "scene");
    assertNear(view.position.x, CELL, "rebased root follows the latched residency cell");
    assertEqual(
        lines.geometry.getAttribute("position"),
        positionAttribute,
        "rebase reuses the pooled buffer",
    );
    view.dispose();
}

// ─── A3: rebase на латченной клетке — сырой focusCell не даёт ±cell прыжков ──
function testRawFocusFlipDoesNotJumpOrRebuild() {
    const view = new WorldWindRegionTraceView();
    const layout = makeLayout();
    const debug = makeDebug();
    view.update(true, layout, debug, 0, "scene");
    const lines = getLines(view);
    const positionAttribute = lines.geometry.getAttribute("position");
    const versionBefore = (positionAttribute as any).version;

    // Hero колеблется у границы: СЫРАЯ клетка мигает 0↔1, латченная (Schmitt,
    // hysteresis) стоит. До фикса трейс прыгал на ±cell и пересобирался.
    const rootPositions: number[] = [];
    for (let step = 0; step < 6; step++) {
        layout.focusCell.set(step % 2 === 0 ? 1 : 0, 0, 0);
        view.update(true, layout, debug, 0, "scene");
        rootPositions.push(view.position.x);
    }
    rootPositions.forEach((x, index) => {
        assertNear(x, 0, `world root stays on the latched cell (step ${index}, no ±cell jump)`);
    });
    assertEqual(
        (lines.geometry.getAttribute("position") as any).version,
        versionBefore,
        "raw focus flips must not rebuild geometry",
    );

    // В hero тот же флип сырой клетки не двигает корень (он на позиции Hero).
    const heroXZ = { x: 3.7, z: -1.2 };
    for (let step = 0; step < 4; step++) {
        layout.focusCell.set(step % 2 === 0 ? 1 : 0, 0, 0);
        view.update(true, layout, debug, 0, "scene", heroXZ);
        assertNear(view.position.x, 3.7, `hero root is flip-free (step ${step})`);
        assertNear(view.position.z, -1.2, `hero root Z is flip-free (step ${step})`);
    }
    view.dispose();
}

// ─── Grid Anchor hero: только XZ transform, fixed Y и rebase сохраняются ─────
function testHeroAnchorOverridesOnlyXZ() {
    const view = new WorldWindRegionTraceView();
    const layout = makeLayout();
    layout.focusCell.set(0, 3, 0);
    layout.residencyFocusCell.set(0, 3, 0);
    const debug = makeDebug();

    view.update(true, layout, debug, 0.08, "scene");
    const lines = getLines(view);
    const positionAttribute = lines.geometry.getAttribute("position");
    assertNear(view.position.y, 3 * CELL + 0.08, "world anchor Y = focus cell Y + offset");

    view.update(true, layout, debug, 0.08, "scene", { x: 7.3, z: -2.2 });
    assertNear(view.position.x, 7.3, "hero anchor drives root X (unquantized)");
    assertNear(view.position.z, -2.2, "hero anchor drives root Z (unquantized)");
    assertNear(view.position.y, 3 * CELL + 0.08, "hero mode keeps the fixed region Y");
    assertEqual(
        lines.geometry.getAttribute("position"),
        positionAttribute,
        "hero anchor is transform-only: no geometry rebuild",
    );
    view.dispose();
}

// ─── Debug Off — нулевая стоимость ───────────────────────────────────────────
function testOffHidesWithoutWork() {
    const view = new WorldWindRegionTraceView();
    view.update(false, makeLayout(), makeDebug(), 0);
    assertEqual(view.visible, false, "disabled trace stays hidden");
    // Главный line-буфер не записан (unit-бокс focus-клетки — константная
    // геометрия конструктора и скрыт вместе с корнем).
    const lines = getLines(view);
    assertEqual(lines.geometry.getAttribute("position") == null, true,
        "disabled trace must not build region geometry");
    view.dispose();
}

// ─── 1.2 A: чанковый D из коробки в residency-цветах ─────────────────────────
function testDefaultColorByIsResidency() {
    const config = createWorldWindConfig(null as any);
    assertEqual(config.region_grid.debug.color_by, "residency",
        "factory default color_by is residency (CHUNK_TIER_COLORS)");
    // Region/Profile остаются доступными режимами: normalize сохраняет
    // сохранённое значение (сейвы не мигрируются).
    assertEqual(config.region_grid.debug.sample_color_by, "region",
        "sample palette default is untouched");
}

testPlannedLatticeAndStableRebuild();
testRawFocusFlipDoesNotJumpOrRebuild();
testHeroAnchorOverridesOnlyXZ();
testOffHidesWithoutWork();
testDefaultColorByIsResidency();

console.log("WorldWindRegionTraceView tests passed");
