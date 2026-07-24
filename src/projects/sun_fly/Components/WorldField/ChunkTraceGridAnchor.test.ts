import {
    CHUNK_TRACE_GRID_ANCHOR_AXES_XYZ,
    CHUNK_TRACE_GRID_ANCHOR_AXES_XZ,
    CHUNK_TRACE_GRID_ANCHOR_DEFAULT,
    createChunkTraceGridAnchorField,
    normalizeChunkTraceGridAnchor,
    resolveChunkTraceGridAnchor,
    type ChunkTraceGridAnchorFocusLike,
} from "./ChunkTraceGridAnchor";

const EPSILON = 1e-9;

function assert(condition: boolean, label: string) {
    if (!condition) throw new Error(label);
}

function assertNear(actual: number, expected: number, label: string) {
    if (Math.abs(actual - expected) > EPSILON) {
        throw new Error(`${label}: expected ~${expected}, got ${actual}`);
    }
}

const FOCUS: ChunkTraceGridAnchorFocusLike = {
    focusCellX: 2,
    focusCellY: 6,
    focusCellZ: -1,
    cellSize: 5,
    heroLayoutX: 11.3,
    heroLayoutY: 31.7,
    heroLayoutZ: -4.2,
    heroValid: true,
};

// ─── Normalize: default world, только точное "hero" включает hero ────────────
function testNormalize() {
    assert(CHUNK_TRACE_GRID_ANCHOR_DEFAULT === "world", "default mode is world");
    assert(normalizeChunkTraceGridAnchor(undefined) === "world", "undefined → world");
    assert(normalizeChunkTraceGridAnchor("hero") === "hero", "hero → hero");
    assert(normalizeChunkTraceGridAnchor("camera") === "world", "unknown → world");
    assert(normalizeChunkTraceGridAnchor(1) === "world", "non-string → world");
}

// ─── world: центр canonical focus cell (границы клеток контента) ─────────────
function testWorldAnchor() {
    const out = { x: 0, y: 0, z: 0 };
    resolveChunkTraceGridAnchor("world", FOCUS, CHUNK_TRACE_GRID_ANCHOR_AXES_XYZ, out);
    assertNear(out.x, 10, "world X = focusCellX × cellSize");
    assertNear(out.y, 30, "world Y = focusCellY × cellSize");
    assertNear(out.z, -5, "world Z = focusCellZ × cellSize");
}

// ─── hero XYZ: canonical layout-позиция Hero без квантования ─────────────────
function testHeroAnchorXYZ() {
    const out = { x: 0, y: 0, z: 0 };
    resolveChunkTraceGridAnchor("hero", FOCUS, CHUNK_TRACE_GRID_ANCHOR_AXES_XYZ, out);
    assertNear(out.x, 11.3, "hero X unquantized");
    assertNear(out.y, 31.7, "hero Y unquantized");
    assertNear(out.z, -4.2, "hero Z unquantized");
}

// ─── hero XZ (surface/Wind): Y остаётся world (fixed region Y) ───────────────
function testHeroAnchorXZKeepsWorldY() {
    const out = { x: 0, y: 0, z: 0 };
    resolveChunkTraceGridAnchor("hero", FOCUS, CHUNK_TRACE_GRID_ANCHOR_AXES_XZ, out);
    assertNear(out.x, 11.3, "hero XZ: X follows hero");
    assertNear(out.y, 30, "hero XZ: Y stays at the focus cell (fixed Y)");
    assertNear(out.z, -4.2, "hero XZ: Z follows hero");
}

// ─── Недоступный Hero: hero временно ведёт себя как world ────────────────────
function testHeroFallsBackToWorldWithoutHero() {
    const out = { x: 0, y: 0, z: 0 };
    resolveChunkTraceGridAnchor(
        "hero",
        { ...FOCUS, heroValid: false },
        CHUNK_TRACE_GRID_ANCHOR_AXES_XYZ,
        out,
    );
    assertNear(out.x, 10, "invalid hero → world X");
    assertNear(out.y, 30, "invalid hero → world Y");
    assertNear(out.z, -5, "invalid hero → world Z");
}

// ─── Единое поле Debug Display: два коротких варианта, стабильный id ─────────
function testSharedFieldFactory() {
    const model = { grid_anchor: "world" };
    const field = createChunkTraceGridAnchorField({
        model,
        key: "grid_anchor",
        onChange: () => undefined,
    });
    assert(field.id === "debug_grid_anchor", "stable field id");
    assert(field.kind === "select", "select kind (2 options → segmented)");
    assert(field.model === model && field.key === "grid_anchor", "binds the owner config");
    const options = field.options ?? {};
    assert(options.world === "world" && options.hero === "hero", "exactly world|hero options");
    assert(Object.keys(options).length === 2, "no third mode");
}

testNormalize();
testWorldAnchor();
testHeroAnchorXYZ();
testHeroAnchorXZKeepsWorldY();
testHeroFallsBackToWorldWithoutHero();
testSharedFieldFactory();

console.log("ChunkTraceGridAnchor tests passed");
