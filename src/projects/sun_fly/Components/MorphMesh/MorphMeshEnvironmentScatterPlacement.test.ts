import { Group, Vector2, Vector3 } from "three";

const originalScssLoader = (require as any).extensions[".scss"];
(require as any).extensions[".scss"] = () => undefined;
const { MorphMeshEnvironmentScatter } = require("./MorphMeshEnvironmentScatter") as typeof import("./MorphMeshEnvironmentScatter");
if (originalScssLoader) {
    (require as any).extensions[".scss"] = originalScssLoader;
} else {
    delete (require as any).extensions[".scss"];
}

function assert(condition: unknown, label: string): asserts condition {
    if (!condition) throw new Error(label);
}

function assertNear(actual: number, expected: number, label: string) {
    if (Math.abs(actual - expected) > 1e-6) {
        throw new Error(`${label}: expected ${expected}, got ${actual}`);
    }
}

type ScatterRecord = {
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
    meshes: [];
    fade: number;
    targetFade: number;
    retained: boolean;
    instances: number;
    debugPoints: number[];
};

type ScatterInternals = {
    _records: Map<string, ScatterRecord>;
    _placementDiscontinuityPending: boolean;
    _syncChunkRecords(
        desired: Map<string, { chunk: Record<string, unknown>; band: "near" }>,
        worldField: unknown,
        environment: unknown,
    ): void;
    _syncRepresentationWorldTopology(worldField: unknown): void;
    _syncVerticalLod(worldField: unknown, environment: unknown, delta: number): boolean;
};

function makeRecord(id: string, fade: number): ScatterRecord {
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
        meshes: [],
        fade,
        targetFade: fade,
        retained: true,
        instances: 0,
        debugPoints: [],
    };
}

function testPlacementReleasesOnlyOutgoingGeneration() {
    const scatter = new MorphMeshEnvironmentScatter();
    const internals = scatter as unknown as ScatterInternals;
    const keep = makeRecord("keep", 1);
    const outgoing = makeRecord("outgoing", 0.75);
    internals._records.set(keep.id, keep);
    internals._records.set(outgoing.id, outgoing);
    scatter.add(keep.group, outgoing.group);

    const desired = new Map<string, { chunk: Record<string, unknown>; band: "near" }>([
        ["keep", {
            chunk: { key: "keep", revision: 1 },
            band: "near",
        }],
    ]);

    // Ordinary residency keeps the outgoing record for its existing fade path.
    internals._syncChunkRecords(desired, {}, {});
    assert(internals._records.get("keep") === keep, "ordinary sync preserves overlap identity");
    assert(internals._records.has("outgoing"), "ordinary sync retains outgoing fade generation");
    assertNear(outgoing.targetFade, 0, "ordinary outgoing record targets fade-out");

    scatter.markHeroPlacementDiscontinuity();
    internals._syncChunkRecords(desired, {}, {});
    assert(internals._records.get("keep") === keep, "placement preserves overlapping record identity");
    assert(!internals._records.has("outgoing"), "placement immediately releases non-overlap");
    assert(outgoing.group.parent == null, "released outgoing group is detached");
    assert(!internals._placementDiscontinuityPending, "placement latch is consumed once");

    scatter.dispose();
}

function testPausedTransitionDeltaOverridesFrozenElapsed() {
    const scatter = new MorphMeshEnvironmentScatter();
    const internals = scatter as unknown as ScatterInternals;
    const sampledDeltas: number[] = [];
    internals._syncRepresentationWorldTopology = () => undefined;
    internals._syncVerticalLod = (_world, _environment, delta) => {
        sampledDeltas.push(delta);
        return false;
    };
    (scatter.chunkRepresentationProvider as any).refresh = () => undefined;

    const worldField = {
        isGroundHeightMaskEnabled: () => false,
        getDataFieldShiftWorld: (_scale: number, out: Vector3) => out.set(0, 0, 0),
        getDataWindowCenterField: (out: Vector2) => out.set(0, 0),
    };
    const environment = {
        enabled: false,
        scatter: {
            enabled: false,
            debug_enabled: false,
            map_debug_enabled: false,
            ground_mask_mode: "off",
        },
    };

    // elapsed intentionally stays frozen: only editor/placement delta advances.
    scatter.update(42, worldField as any, environment as any, false, null, null, 0.0375);
    scatter.update(42, worldField as any, environment as any, false, null, null, 0.025);
    scatter.update(42, worldField as any, environment as any, false, null, null, 1);
    scatter.update(42, worldField as any, environment as any, false, null, null, -1);

    assertNear(sampledDeltas[0], 0.0375, "paused frame uses explicit placement delta");
    assertNear(sampledDeltas[1], 0.025, "frozen elapsed does not zero the next placement delta");
    assertNear(sampledDeltas[2], 0.1, "explicit transition delta keeps runtime upper clamp");
    assertNear(sampledDeltas[3], 0, "explicit transition delta keeps runtime lower clamp");

    scatter.dispose();
}

testPlacementReleasesOnlyOutgoingGeneration();
testPausedTransitionDeltaOverridesFrozenElapsed();

console.log("MorphMeshEnvironmentScatter placement tests passed");
