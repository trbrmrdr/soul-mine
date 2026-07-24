import { BufferGeometry, Color } from "three";

import {
    CHUNK_TRACE_MAX_GRID_DIVISIONS_PER_AXIS,
    ChunkTraceGeometryBuilder,
    forEachChunkTraceBoundary,
} from "./ChunkTraceGeometry";

const EPSILON = 1e-6;

function assert(condition: boolean, label: string) {
    if (!condition) throw new Error(label);
}

function assertEqual<T>(actual: T, expected: T, label: string) {
    if (actual !== expected) {
        throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`);
    }
}

type Segment = [number, number, number, number, number, number];

function readSegments(geometry: BufferGeometry): Segment[] {
    const position = geometry.getAttribute("position");
    const count = geometry.drawRange.count;
    const segments: Segment[] = [];
    for (let vertex = 0; vertex < count; vertex += 2) {
        segments.push([
            position.getX(vertex), position.getY(vertex), position.getZ(vertex),
            position.getX(vertex + 1), position.getY(vertex + 1), position.getZ(vertex + 1),
        ]);
    }
    return segments;
}

function isAxisAligned(segment: Segment) {
    const dx = Math.abs(segment[3] - segment[0]) > EPSILON ? 1 : 0;
    const dy = Math.abs(segment[4] - segment[1]) > EPSILON ? 1 : 0;
    const dz = Math.abs(segment[5] - segment[2]) > EPSILON ? 1 : 0;
    return dx + dy + dz === 1;
}

// ─── Писатель бокса: ровно 12 осевых рёбер, без диагоналей ───────────────────
function testBoxWritesTwelveEdges() {
    const builder = new ChunkTraceGeometryBuilder();
    const geometry = new BufferGeometry();
    builder.begin(3);
    builder.box(-2, -3, -4, 2, 3, 4, new Color("#ffffff"));
    const result = builder.commit(geometry);
    assertEqual(result.vertices, 24, "box must produce 12 edges (24 vertices)");

    const segments = readSegments(geometry);
    assertEqual(segments.length, 12, "box must contain exactly 12 segments");
    segments.forEach((segment, index) => {
        assert(isAxisAligned(segment), `edge ${index} must be axis-aligned (no diagonals)`);
    });
    const alongX = segments.filter(s => Math.abs(s[3] - s[0]) > EPSILON).length;
    const alongY = segments.filter(s => Math.abs(s[4] - s[1]) > EPSILON).length;
    const alongZ = segments.filter(s => Math.abs(s[5] - s[2]) > EPSILON).length;
    assertEqual(alongX, 4, "4 edges along X");
    assertEqual(alongY, 4, "4 edges along Y");
    assertEqual(alongZ, 4, "4 edges along Z");
    geometry.dispose();
}

// ─── Cap делений: внешние границы точны, внутренние прорежены ────────────────
function testBoundaryCap() {
    const visited: number[] = [];
    forEachChunkTraceBoundary(0, 63, (boundary) => visited.push(boundary));
    assert(visited[0] === 0, "first boundary must stay exact");
    assert(visited[visited.length - 1] === 64, "outer boundary must stay exact");
    assert(
        visited.length <= CHUNK_TRACE_MAX_GRID_DIVISIONS_PER_AXIS + 2,
        `cap must bound divisions: got ${visited.length}`,
    );

    const small: number[] = [];
    forEachChunkTraceBoundary(-2, 2, (boundary) => small.push(boundary));
    assertEqual(small.join(","), "-2,-1,0,1,2,3", "small ranges keep every cell line");
}

// ─── Решётка XYZ: маленький диапазон полный, большой — ограничен cap-ом ──────
function testLatticeCap() {
    const builder = new ChunkTraceGeometryBuilder();
    const geometry = new BufferGeometry();
    builder.begin(3);
    builder.latticeXYZ(
        { minX: 0, maxX: 199, minY: 0, maxY: 199, minZ: 0, maxZ: 199 },
        0, 0, 0, 1, new Color("#00ff00"),
    );
    const result = builder.commit(geometry);
    const boundaries = CHUNK_TRACE_MAX_GRID_DIVISIONS_PER_AXIS + 2;
    const maxSegments = boundaries * boundaries * 3;
    assert(
        result.vertices / 2 <= maxSegments,
        `capped lattice must stay bounded: ${result.vertices / 2} > ${maxSegments}`,
    );
    geometry.dispose();
}

// ─── Пул буферов: rewrite того же объёма не аллоцирует заново ────────────────
function testBufferPoolReuse() {
    const builder = new ChunkTraceGeometryBuilder();
    const geometry = new BufferGeometry();
    const color = new Color("#ff0000");

    builder.begin(3);
    builder.box(0, 0, 0, 1, 1, 1, color);
    const first = builder.commit(geometry);
    assert(first.allocated, "first commit allocates GPU attributes");
    const firstPosition = geometry.getAttribute("position");

    builder.begin(3);
    builder.box(0, 0, 0, 2, 2, 2, color);
    const second = builder.commit(geometry);
    assert(!second.allocated, "same-size rewrite must reuse pooled attributes");
    assertEqual(
        geometry.getAttribute("position"),
        firstPosition,
        "pooled position attribute identity must survive rewrite",
    );
    assertEqual(geometry.drawRange.count, 24, "draw range equals written vertices");

    builder.begin(3);
    for (let index = 0; index < 40; index++) builder.box(index, 0, 0, index + 1, 1, 1, color);
    const grown = builder.commit(geometry);
    assert(grown.allocated, "growth beyond capacity allocates a bigger pool once");

    builder.begin(3);
    builder.box(0, 0, 0, 1, 1, 1, color);
    const shrunk = builder.commit(geometry);
    assert(!shrunk.allocated, "smaller write reuses the grown pool via draw range");
    assertEqual(geometry.drawRange.count, 24, "shrunk draw range hides unused capacity");
    geometry.dispose();
}

testBoxWritesTwelveEdges();
testBoundaryCap();
testLatticeCap();
testBufferPoolReuse();

console.log("ChunkTraceGeometry tests passed");
