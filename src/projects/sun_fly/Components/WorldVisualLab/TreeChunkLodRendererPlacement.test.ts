import { Group } from "three";

import { TreeChunkLodRenderer } from "./TreeChunkLodRenderer";

function assert(condition: unknown, label: string): asserts condition {
    if (!condition) throw new Error(label);
}

function assertNear(actual: number, expected: number, label: string) {
    if (Math.abs(actual - expected) > 1e-6) {
        throw new Error(`${label}: expected ${expected}, got ${actual}`);
    }
}

type TreeRecord = {
    id: string;
    sourceKey: string;
    chunkX: number;
    chunkZ: number;
    centerX: number;
    centerZ: number;
    size: number;
    revision: number;
    band: "near";
    group: Group;
    entries: [];
    proxy: null;
    fade: number;
    targetFade: number;
    detailFade: number;
    targetDetailFade: number;
    retained: boolean;
    frustumVisible: boolean;
};

type TreeInternals = {
    _records: Map<string, TreeRecord>;
    _placementDiscontinuityPending: boolean;
    _budgetDeferredRecordIds: Set<string>;
    _budgetDeferredEntries: Map<string, unknown[]>;
    _cleared: boolean;
    _syncRecords(
        desired: Map<string, { chunk: Record<string, unknown>; band: "near" }>,
        world: unknown,
        config: Record<string, unknown>,
    ): void;
    _updateRecords(delta: number, config: Record<string, unknown>): void;
};

function makeRecord(id: string, fade: number): TreeRecord {
    return {
        id,
        sourceKey: id,
        chunkX: 0,
        chunkZ: 0,
        centerX: 0,
        centerZ: 0,
        size: 5,
        revision: 1,
        band: "near",
        group: new Group(),
        entries: [],
        proxy: null,
        fade,
        targetFade: fade,
        detailFade: 0,
        targetDetailFade: 0,
        retained: true,
        frustumVisible: true,
    };
}

function testPlacementReleasesOutgoingAndPreservesOverlap() {
    const trees = new TreeChunkLodRenderer();
    const internals = trees as unknown as TreeInternals;
    const keep = makeRecord("keep", 1);
    const outgoing = makeRecord("outgoing", 0.75);
    internals._records.set(keep.id, keep);
    internals._records.set(outgoing.id, outgoing);
    internals._budgetDeferredRecordIds.add(outgoing.id);
    internals._budgetDeferredEntries.set(outgoing.id, []);
    internals._cleared = false;
    trees.add(keep.group, outgoing.group);

    const desired = new Map<string, { chunk: Record<string, unknown>; band: "near" }>([
        ["keep", {
            chunk: { key: "keep", revision: 1 },
            band: "near",
        }],
    ]);
    const config = { count: 1 };

    // Ordinary movement keeps the outgoing record on its fade/release grace.
    internals._syncRecords(desired, {}, config);
    assert(internals._records.get("keep") === keep, "ordinary sync preserves overlap identity");
    assert(internals._records.has("outgoing"), "ordinary sync retains outgoing fade generation");
    assertNear(outgoing.targetFade, 0, "ordinary outgoing record targets fade-out");

    trees.markHeroPlacementDiscontinuity();
    internals._syncRecords(desired, {}, config);
    assert(internals._records.get("keep") === keep, "placement preserves overlapping record identity");
    assert(!internals._records.has("outgoing"), "placement immediately releases non-overlap");
    assert(outgoing.group.parent == null, "released outgoing group is detached");
    assert(!internals._budgetDeferredRecordIds.has("outgoing"), "released budget marker is cleared");
    assert(!internals._budgetDeferredEntries.has("outgoing"), "released deferred entries are cleared");
    assertNear(trees.forcedReleaseRecords, 1, "visible placement release is counted once");
    assert(!internals._placementDiscontinuityPending, "placement latch is consumed once");

    trees.dispose();
}

function testExplicitEditorDeltaAdvancesPausedFade() {
    const trees = new TreeChunkLodRenderer();
    const internals = trees as unknown as TreeInternals;
    const record = makeRecord("paused", 0);
    record.targetFade = 1;
    internals._records.set(record.id, record);
    internals._cleared = false;
    trees.add(record.group);

    const config = {
        fade_in_s: 1,
        fade_out_s: 1,
        lod_crossfade_s: 1,
        far_proxy_enabled: true,
        fade_curve: "linear",
    };

    internals._updateRecords(0, config);
    assertNear(record.fade, 0, "zero simulation delta leaves fade paused");
    internals._updateRecords(0.04, config);
    assertNear(record.fade, 0.04, "explicit editor delta advances fade while simulation is paused");

    trees.dispose();
}

testPlacementReleasesOutgoingAndPreservesOverlap();
testExplicitEditorDeltaAdvancesPausedFade();

console.log("TreeChunkLodRenderer placement tests passed");
