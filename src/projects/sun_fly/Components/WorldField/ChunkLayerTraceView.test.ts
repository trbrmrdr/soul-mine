import {
    BufferAttribute,
    BufferGeometry,
    LineSegments,
} from "three";

import { CHUNK_TIER_COLORS } from "./ChunkTierColors";
import {
    ChunkLayerTraceView,
    type SurfaceChunkTraceInput,
} from "./ChunkLayerTraceView";

const EPSILON = 0.000001;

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

testWorldUnitGeometryAndPolicyBounds();
testTransformOnlyScrollAndCellUpdates();
testDebugHierarchyGates();

console.log("Surface Chunk Trace v2 tests passed");
