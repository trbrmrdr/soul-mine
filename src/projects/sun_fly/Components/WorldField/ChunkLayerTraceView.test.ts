import {
    BufferAttribute,
    BufferGeometry,
    Group,
    LineBasicMaterial,
    LineSegments,
} from "three";

import { CHUNK_TIER_COLORS } from "./ChunkTierColors";
import {
    ChunkLayerTraceView,
    type SurfaceChunkTraceInput,
} from "./ChunkLayerTraceView";

const EPSILON = 0.000001;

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
        throw new Error(`${label}: expected ${expected}, got ${actual}`);
    }
}

function getLines(view: ChunkLayerTraceView, suffix: string) {
    const child = view.children.find((candidate) => candidate.name.endsWith(suffix));
    if (!(child instanceof LineSegments)) {
        throw new Error(`Missing LineSegments ${suffix}`);
    }
    return child;
}

function getPosition(lines: LineSegments) {
    const geometry = lines.geometry as BufferGeometry;
    const position = geometry.getAttribute("position");
    if (!(position instanceof BufferAttribute)) {
        throw new Error(`Missing position attribute on ${lines.name}`);
    }
    return position;
}

function getHeroProbe(view: ChunkLayerTraceView) {
    const group = view.children.find((candidate) => candidate.name.endsWith(":HeroProbe"));
    if (!(group instanceof Group)) throw new Error("Missing Hero Probe group");
    const lines = group.children.find((candidate) => candidate instanceof LineSegments);
    if (!(lines instanceof LineSegments)) throw new Error("Missing Hero Probe lines");
    return { group, lines };
}

function getAxisExtent(
    attribute: BufferAttribute,
    axis: 0 | 1 | 2,
    drawCount: number,
) {
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (let index = 0; index < drawCount; index++) {
        const value = attribute.getComponent(index, axis);
        min = Math.min(min, value);
        max = Math.max(max, value);
    }
    return { min, max };
}

const bands = [
    { id: "near", outerWindow: 5, color: CHUNK_TIER_COLORS.near },
    { id: "mid", outerWindow: 9, color: CHUNK_TIER_COLORS.mid },
    { id: "far", outerWindow: 31, color: CHUNK_TIER_COLORS.far },
] as const;

const verticalLevels = [
    {
        id: "near",
        height: 25,
        outerWindow: 5,
        color: CHUNK_TIER_COLORS.near,
    },
    {
        id: "fit",
        height: 45,
        outerWindow: 9,
        color: CHUNK_TIER_COLORS.mid,
    },
    {
        id: "far",
        height: 155,
        outerWindow: 31,
        color: CHUNK_TIER_COLORS.far,
    },
] as const;

function makeInput(patch: Partial<SurfaceChunkTraceInput> = {}): SurfaceChunkTraceInput {
    return {
        enabled: true,
        cellSize: 5,
        bands,
        focusCellX: 4,
        focusCellZ: -3,
        configRevision: "5/9/31",
        centerX: 22.5,
        centerZ: -17.5,
        baseY: 3,
        verticalDebugEnabled: true,
        verticalLevels,
        ...patch,
    };
}

function testWorldUnitGeometryAndPolicyBounds() {
    const view = new ChunkLayerTraceView("SurfaceContractTest");
    view.updateSurface(makeInput());

    const surface = getLines(view, ":SurfaceXZ");
    const surfaceGeometry = surface.geometry as BufferGeometry;
    const surfacePosition = getPosition(surface);
    assertEqual(surfaceGeometry.drawRange.count, 31 * 31 * 8, "Surface vertex count");
    const xExtent = getAxisExtent(
        surfacePosition,
        0,
        surfaceGeometry.drawRange.count,
    );
    const zExtent = getAxisExtent(
        surfacePosition,
        2,
        surfaceGeometry.drawRange.count,
    );
    assertNear(xExtent.min, -77.5, "Far X min");
    assertNear(xExtent.max, 77.5, "Far X max");
    assertNear(zExtent.min, -77.5, "Far Z min");
    assertNear(zExtent.max, 77.5, "Far Z max");

    const policy = getLines(view, ":SurfacePolicy");
    const policyGeometry = policy.geometry as BufferGeometry;
    const policyPosition = getPosition(policy);
    // 12 prism edges plus one XY and one ZY threshold segment per tier.
    assertEqual(policyGeometry.drawRange.count, 3 * 28, "Policy vertex count");
    const policyY = getAxisExtent(
        policyPosition,
        1,
        policyGeometry.drawRange.count,
    );
    assertNear(policyY.min, 0, "Policy local base");
    assertNear(policyY.max, 155, "Far vertical threshold");
    const policyX = getAxisExtent(
        policyPosition,
        0,
        policyGeometry.drawRange.count,
    );
    assertNear(policyX.min, -77.5, "Far policy X min");
    assertNear(policyX.max, 77.5, "Far policy X max");

    assertNear(view.position.x, 22.5, "Canonical cell transform X");
    assertNear(view.position.y, 3, "Trace base transform Y");
    assertNear(view.position.z, -17.5, "Canonical cell transform Z");
    view.dispose();
}

function testTransformOnlyScrollAndCellUpdates() {
    const view = new ChunkLayerTraceView("SurfaceScrollTest");
    view.updateSurface(makeInput());
    const surface = getLines(view, ":SurfaceXZ");
    const policy = getLines(view, ":SurfacePolicy");
    const surfacePosition = getPosition(surface);
    const policyPosition = getPosition(policy);
    const surfaceVersion = surfacePosition.version;
    const policyVersion = policyPosition.version;
    const initialMetrics = { ...view.getMetrics() };

    view.updateSurface(makeInput({
        centerX: 22.625,
        centerZ: -17.375,
    }));
    assertNear(view.position.x, 22.625, "WORLD_SCROLL transform X");
    assertNear(view.position.z, -17.375, "WORLD_SCROLL transform Z");
    assertEqual(getPosition(surface), surfacePosition, "Surface buffer reused on scroll");
    assertEqual(getPosition(policy), policyPosition, "Policy buffer reused on scroll");
    assertEqual(surfacePosition.version, surfaceVersion, "No surface GPU upload on scroll");
    assertEqual(policyPosition.version, policyVersion, "No policy GPU upload on scroll");
    assertEqual(
        view.getMetrics().activeBandUpdates,
        initialMetrics.activeBandUpdates,
        "No active update inside the same focus cell",
    );

    view.updateSurface(makeInput({
        focusCellX: 5,
        centerX: 27.5,
    }));
    assertEqual(
        view.getMetrics().activeBandUpdates,
        initialMetrics.activeBandUpdates + 1,
        "One active update at focus-cell crossing",
    );
    assertEqual(
        view.getMetrics().surfaceGeometryUploads,
        initialMetrics.surfaceGeometryUploads,
        "Relative surface geometry reused at focus-cell crossing",
    );
    assertEqual(
        view.getMetrics().policyGeometryUploads,
        initialMetrics.policyGeometryUploads,
        "Relative policy geometry reused at focus-cell crossing",
    );
    view.dispose();
}

function testDebugHierarchyGates() {
    const view = new ChunkLayerTraceView("SurfaceDebugGateTest");
    view.updateSurface(makeInput({ verticalDebugEnabled: false }));
    const policy = getLines(view, ":SurfacePolicy");
    assertEqual(view.visible, true, "Root D keeps Surface XZ visible");
    assertEqual(policy.visible, false, "Vertical child D is independent");

    const beforeOff = { ...view.getMetrics() };
    view.updateSurface(makeInput({
        enabled: false,
        focusCellX: 99,
        configRevision: "off-must-not-update",
    }));
    assertEqual(view.visible, false, "Root D hides the complete subtree");
    assertEqual(
        view.getMetrics().activeBandUpdates,
        beforeOff.activeBandUpdates,
        "Root D Off skips active sampling/update",
    );
    assertEqual(
        view.getMetrics().surfaceGeometryUploads,
        beforeOff.surfaceGeometryUploads,
        "Root D Off skips surface rebuild/upload",
    );
    assertEqual(
        view.getMetrics().policyGeometryUploads,
        beforeOff.policyGeometryUploads,
        "Root D Off skips policy rebuild/upload",
    );
    view.dispose();
}

// ── C: подсветка focus-клетки — transform-only ступенька по клеткам ───────────
function testFocusCellHighlightTransformOnly() {
    const view = new ChunkLayerTraceView("SurfaceFocusCellTest");
    // world: якорь совпадает с центром клетки героя → локальный ноль.
    view.updateSurface(makeInput({
        focusCell: { enabled: true, centerX: 22.5, centerZ: -17.5 },
    }));
    const focus = getLines(view, ":FocusCell");
    assertEqual(focus.visible, true, "focus box visible inside D");
    assertEqual(focus.geometry.getAttribute("position").count, 24, "12-edge single-cell box");
    assertNear(focus.position.x, 0, "world: box at the grid center X");
    assertNear(focus.position.z, 0, "world: box at the grid center Z");
    assertNear(focus.scale.x, 5, "box scaled by cellSize");

    const metricsBefore = { ...view.getMetrics() };
    // hero: якорь уехал на героя (unquantized), бокс — ступенька к своей клетке.
    view.updateSurface(makeInput({
        centerX: 23.8,
        centerZ: -16.1,
        focusCell: { enabled: true, centerX: 22.5, centerZ: -17.5 },
    }));
    assertNear(focus.position.x, 22.5 - 23.8, "hero: box steps to the true cell X");
    assertNear(focus.position.z, -17.5 + 16.1, "hero: box steps to the true cell Z");
    assertEqual(view.getMetrics().surfaceGeometryUploads, metricsBefore.surfaceGeometryUploads,
        "focus highlight is transform-only (no surface rebuild)");

    view.updateSurface(makeInput({ focusCell: { enabled: false, centerX: 0, centerZ: 0 } }));
    assertEqual(focus.visible, false, "focus highlight can be disabled");
    view.dispose();
}

// ── E: активная vertical-призма — transform/uniform, без geometry rebuild ─────
function testActivePrismTransformOnly() {
    const view = new ChunkLayerTraceView("SurfaceActivePrismTest");
    view.updateSurface(makeInput({ activeVerticalLevelId: "near" }));
    const active = getLines(view, ":ActivePolicy");
    assertEqual(active.visible, true, "active prism visible for the production tier");
    // near: окно 5 (half 12.5 → scale 25), высота порога 25.
    assertNear(active.scale.x, 25, "active prism footprint = tier window");
    assertNear(active.scale.y, 25, "active prism height = tier threshold");

    const metricsBefore = { ...view.getMetrics() };
    // Смена production-tier: только transform/uniform, никаких upload.
    view.updateSurface(makeInput({ activeVerticalLevelId: "fit" }));
    assertNear(active.scale.x, 45, "tier switch rescales the prism (fit footprint)");
    assertEqual(view.getMetrics().policyGeometryUploads, metricsBefore.policyGeometryUploads,
        "tier switch must not rebuild policy geometry");
    assertEqual(view.getMetrics().surfaceGeometryUploads, metricsBefore.surfaceGeometryUploads,
        "tier switch must not rebuild surface geometry");

    // off / нет уровня → призма гаснет; выключенный Vertical D тоже гасит.
    view.updateSurface(makeInput({ activeVerticalLevelId: null }));
    assertEqual(active.visible, false, "no active tier hides the prism");
    view.updateSurface(makeInput({
        activeVerticalLevelId: "near",
        verticalDebugEnabled: false,
    }));
    assertEqual(active.visible, false, "vertical D off hides the active prism");
    view.dispose();
}

// ── B: RGBA-полосы — inert-зона с пониженной альфой в общем буфере ────────────
function testInertBandAlphaInSurfaceGrid() {
    const view = new ChunkLayerTraceView("SurfaceInertBandTest");
    view.updateSurface(makeInput({
        bands: [
            { id: "near", outerWindow: 3, color: CHUNK_TIER_COLORS.near },
            { id: "preload", outerWindow: 5, color: CHUNK_TIER_COLORS.preload, alpha: 0.35 },
        ],
    }));
    const surface = getLines(view, ":SurfaceXZ");
    const colors = surface.geometry.getAttribute("color");
    assertEqual(colors.itemSize, 4, "surface colors carry alpha (RGBA)");
    // Обход клеток идёт с угла (-2,-2) — это inert preload-кольцо.
    assertNear(colors.getW(0), 0.35, "inert ring uses the reduced alpha");
    view.dispose();
}

// ── 1.2 C: Effective — перекраска полос от героя по state key ────────────────
function testEffectiveZoneRecolorByStateKey() {
    const view = new ChunkLayerTraceView("SurfaceEffectiveTest");
    // Герой на земле: раскраска идентична статике (near-полоса зелёная).
    view.updateSurface(makeInput({ effective: { enabled: true, verticalZone: "near" } }));
    const surface = getLines(view, ":SurfaceXZ");
    const colors = surface.geometry.getAttribute("color");
    const center = 31 * 31 * 4; // вершина внутри near-полосы (центр обхода)
    const nearColor = { r: colors.getX(center), a: colors.getW(center) };
    assertNear(nearColor.a, 1, "ground: near band keeps full alpha");
    const uploadsGround = view.getMetrics().surfaceGeometryUploads;

    // Та же зона на следующих кадрах → rebuild НЕ повторяется (state key).
    view.updateSurface(makeInput({ effective: { enabled: true, verticalZone: "near" } }));
    assertEqual(view.getMetrics().surfaceGeometryUploads, uploadsGround,
        "same hero cell keeps the buffer (state-key gating)");

    // Герой поднялся: вертикаль far → ВСЕ полосы не ниже far (сдвиг к far).
    view.updateSurface(makeInput({ effective: { enabled: true, verticalZone: "far" } }));
    assertEqual(view.getMetrics().surfaceGeometryUploads, uploadsGround + 1,
        "zone change recolors exactly once");
    const farRed = colors.getX(center);
    assert(Math.abs(farRed - nearColor.r) > 0.1,
        "near band recolored towards far when the hero climbs");

    // Ещё выше: Out — весь трейс уходит в призрачную альфу Far-цвета.
    view.updateSurface(makeInput({ effective: { enabled: true, verticalZone: "out" } }));
    assertNear(colors.getW(center), 0.25, "Out ghosts the whole trace (shared alpha)");
    const cornerAlpha = colors.getW(0);
    assertNear(cornerAlpha, 0.25, "outer band is ghosted too (everything in Out)");

    // Выключение Effective возвращает статику.
    view.updateSurface(makeInput());
    assertNear(colors.getW(center), 1, "Effective off restores the static palette");
    view.dispose();
}

// ── 1.2 D: колонна и дубль бокса на высоте героя — transform-only ────────────
function testFocusHeroColumnTransformOnly() {
    const view = new ChunkLayerTraceView("SurfaceFocusColumnTest");
    // Герой на земле: дубль совпадает с боксом, колонна скрыта.
    view.updateSurface(makeInput({
        focusCell: { enabled: true, centerX: 22.5, centerZ: -17.5, heroOffsetY: 0 },
    }));
    const box = getLines(view, ":FocusCell");
    const dupe = getLines(view, ":FocusHeroDupe");
    const column = getLines(view, ":FocusColumn");
    // 1.3 C2: герой в приповерхностной Y-клетке (0) → дубль и колонна СКРЫТЫ.
    assertEqual(box.visible, true, "focus box visible with Focus Cell");
    assertEqual(dupe.visible, false, "near-surface hero hides the Y-cell dupe");
    assertEqual(column.visible, false, "no column when the hero is on the plane");

    const uploads = view.getMetrics().surfaceGeometryUploads;
    // Герой поднялся на 2.5 Y-клетки (12.5 wu при cell 5): дубль КВАНТУЕТСЯ в
    // Y-клетку героя (латч: клетка 2, center-index), колонна — до её центра.
    view.updateSurface(makeInput({
        focusCell: { enabled: true, centerX: 22.5, centerZ: -17.5, heroOffsetY: 12.5 },
    }));
    assertEqual(column.visible, true, "column appears for an airborne hero");
    assertNear(column.scale.y, 2 * 5, "column spans plane → hero Y-cell center");
    assertNear(dupe.position.y, (2 - 0.5) * 5, "dupe snaps to the hero Y-cell (center-index)");
    // Скольжение внутри Y-клетки не двигает дубль (шагает по клеткам).
    view.updateSurface(makeInput({
        focusCell: { enabled: true, centerX: 22.5, centerZ: -17.5, heroOffsetY: 11.4 },
    }));
    assertNear(dupe.position.y, (2 - 0.5) * 5, "dupe does not slide inside the cell");
    assertEqual(view.getMetrics().surfaceGeometryUploads, uploads,
        "column/dupe are transform-only (no rebuild)");
    view.dispose();
}

// ── 1.3 C: латч бокса + клеточно-стабильные призмы при continuous center ─────
function testFocusLatchAndPrismOffsetUnderContinuousCenter() {
    const view = new ChunkLayerTraceView("SurfaceFocusLatchTest");
    const focusCell = { enabled: true, centerX: 22.5, centerZ: -17.5, heroOffsetY: 0 };
    // Hero-якорь: сетка стоит на герое; герой в 0.4 клетки от центра raw-клетки.
    view.updateSurface(makeInput({
        centerX: 24.5,
        centerZ: -17.5,
        focusCell,
    }));
    const box = getLines(view, ":FocusCell");
    const policy = getLines(view, ":SurfacePolicy");
    const active = getLines(view, ":ActivePolicy");
    assertNear(box.position.x, -2, "latched box sits on the hero cell");
    assertNear(policy.position.x, -2, "policy prisms share the latched cell offset");

    // Осцилляция героя у границы клетки (raw мигает) — бокс НЕ дребезжит.
    view.updateSurface(makeInput({
        centerX: 25.2, // continuous 4.54 клетки — внутри полосы гистерезиса
        focusCellX: 5,
        focusCell: { ...focusCell, centerX: 27.5 },
    }));
    assertNear(box.position.x, 22.5 - 25.2, "box keeps the latched cell inside the band");
    view.updateSurface(makeInput({
        centerX: 25.8, // continuous 5.16 — за полосой: ровно один шаг
        focusCellX: 5,
        focusCell: { ...focusCell, centerX: 27.5 },
    }));
    assertNear(box.position.x, 27.5 - 25.8, "box steps exactly one cell with margin");
    view.updateSurface(makeInput({ activeVerticalLevelId: "near", centerX: 25.8, focusCellX: 5, focusCell: { ...focusCell, centerX: 27.5 } }));
    assertNear(active.position.x, 27.5 - 25.8, "active prism shares the latched offset");
    view.dispose();
}

// ── 1.3 D: Effective инвалидирует state key, transform — нет ─────────────────
function testEffectiveInvalidatesStateKey() {
    const view = new ChunkLayerTraceView("SurfaceEffectiveKeyTest");
    view.updateSurface(makeInput());
    const uploads = view.getMetrics().surfaceGeometryUploads;
    view.updateSurface(makeInput({ centerX: 123.5, centerZ: -77.25 }));
    assertEqual(view.getMetrics().surfaceGeometryUploads, uploads,
        "continuous primary transform does not upload geometry");
    view.updateSurface(makeInput({
        effective: { enabled: true, verticalZone: "near" },
    }));
    assertEqual(view.getMetrics().surfaceGeometryUploads, uploads + 1,
        "Effective toggle repaints immediately (state key)");
    view.dispose();
}

function testHeroProbeSharesSurfaceGeometryAndMovesByTransform() {
    const view = new ChunkLayerTraceView("SurfaceHeroProbeTest");
    view.updateSurface(makeInput({
        verticalDebugEnabled: false,
        heroProbe: {
            enabled: true,
            valid: true,
            centerX: 101.25,
            centerY: 44,
            centerZ: -55.5,
        },
    }));

    const surface = getLines(view, ":SurfaceXZ");
    const { group: probe, lines: probeLines } = getHeroProbe(view);
    assertEqual(probe.visible, true, "Hero Probe is independent from Vertical D");
    assertEqual(probeLines.geometry, surface.geometry, "Hero Probe shares Surface XZ geometry");
    assertNear(view.position.x + probe.position.x, 101.25, "probe absolute Hero X");
    assertNear(view.position.y + probe.position.y, 44, "probe absolute Hero Y");
    assertNear(view.position.z + probe.position.z, -55.5, "probe absolute Hero Z");

    const metrics = { ...view.getMetrics() };
    const positionVersion = getPosition(surface).version;
    view.updateSurface(makeInput({
        verticalDebugEnabled: false,
        heroProbe: {
            enabled: true,
            valid: true,
            centerX: 103,
            centerY: 47.5,
            centerZ: -51,
            opacityScale: 0.5,
        },
    }));
    assertNear(view.position.x + probe.position.x, 103, "probe moves by transform X");
    assertNear(view.position.y + probe.position.y, 47.5, "probe moves by transform Y");
    assertNear(view.position.z + probe.position.z, -51, "probe moves by transform Z");
    assertEqual(view.getMetrics().surfaceGeometryUploads, metrics.surfaceGeometryUploads,
        "probe motion does not rebuild Surface XZ");
    assertEqual(view.getMetrics().policyGeometryUploads, metrics.policyGeometryUploads,
        "probe motion does not rebuild vertical policy");
    assertEqual(getPosition(surface).version, positionVersion,
        "probe motion does not upload the shared position buffer");
    const probeMaterial = probeLines.material;
    if (!(probeMaterial instanceof LineBasicMaterial)) throw new Error("Probe material is not LineBasicMaterial");
    const surfaceMaterial = surface.material;
    if (!(surfaceMaterial instanceof LineBasicMaterial)) throw new Error("Surface material is not LineBasicMaterial");
    assertNear(probeMaterial.opacity, surfaceMaterial.opacity * 0.5,
        "probe opacity is an independent source multiplier");

    view.updateSurface(makeInput({
        verticalDebugEnabled: false,
        heroProbe: {
            enabled: true,
            valid: false,
            centerX: 0,
            centerY: 0,
            centerZ: 0,
        },
    }));
    assertEqual(probe.visible, false, "invalid ProductionFocus hides only Hero Probe");
    assertEqual(view.visible, true, "invalid Hero Probe does not hide primary trace");
    view.dispose();
}

testWorldUnitGeometryAndPolicyBounds();
testTransformOnlyScrollAndCellUpdates();
testDebugHierarchyGates();
testFocusCellHighlightTransformOnly();
testActivePrismTransformOnly();
testInertBandAlphaInSurfaceGrid();
testEffectiveZoneRecolorByStateKey();
testFocusHeroColumnTransformOnly();
testFocusLatchAndPrismOffsetUnderContinuousCenter();
testEffectiveInvalidatesStateKey();
testHeroProbeSharesSurfaceGeometryAndMovesByTransform();

console.log("Surface Chunk Trace v2 tests passed");
