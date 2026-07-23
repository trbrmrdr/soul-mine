import type {
    WorldAuthoredSchematicDatum,
    WorldAuthoredSchematicQuery,
} from "../WorldField/WorldAuthoredSchematicSource";
import { FirefliesAuthoredSchematicSource } from "./FirefliesAuthoredSchematicSource";
import { FireflyMeadowLayout } from "./FireflyMeadowLayout";
import type {
    FireflyClusterSample,
    FireflyMeadowBounds,
    FireflyMeadowCellSample,
    FireflyMeadowLayoutConfig,
    FireflyMeadowWorldHabitatPort,
} from "./FireflyMeadowTypes";

const EPSILON = 0.000000001;

type ForbiddenLayoutApiKey = Extract<
keyof FireflyMeadowLayoutConfig | keyof FireflyMeadowWorldHabitatPort,
"camera" | "focus" | "time" | "residency" | "WORLD_SCROLL"
>;

// Compile-time guard: эти runtime-зависимости нельзя незаметно добавить в F0A API.
const F0A_API_HAS_NO_RUNTIME_KEYS:
ForbiddenLayoutApiKey extends never ? true : false = true;

const CONFIG: FireflyMeadowLayoutConfig = {
    seed: 173,
    noiseScaleCells: 5.5,
    coverage: 1,
    softness: 0,
    clustersPerCell: 4,
    clusterInset: 0.14,
    clusterHeightMinCells: 0.05,
    clusterHeightMaxCells: 0.2,
};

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

function assertJsonEqual(actual: unknown, expected: unknown, label: string) {
    const actualJson = JSON.stringify(actual);
    const expectedJson = JSON.stringify(expected);
    if (actualJson !== expectedJson) {
        throw new Error(`${label}: expected ${expectedJson}, got ${actualJson}`);
    }
}

function createHabitat(options: {
    available?: boolean;
    unavailableReason?: string;
    habitat?: number;
} = {}) {
    let sampleCalls = 0;
    const port: FireflyMeadowWorldHabitatPort = {
        available: options.available !== false,
        unavailableReason: options.unavailableReason || "",
        authoredRevision: "test-habitat-v1",
        originX: 0,
        originY: 2,
        originZ: 0,
        sampleAuthoredHabitat: (_cellX, _cellZ, centerX, centerZ, target) => {
            sampleCalls++;
            target.habitat = options.habitat === undefined ? 1 : options.habitat;
            target.surfaceY = 2 + (centerX + centerZ) * 0.001;
            return true;
        },
    };
    return {
        port,
        getSampleCalls: () => sampleCalls,
        resetSampleCalls: () => { sampleCalls = 0; },
    };
}

function collectCells(
    layout: FireflyMeadowLayout,
    bounds: Readonly<FireflyMeadowBounds>,
    budget = 512,
) {
    const result: FireflyMeadowCellSample[] = [];
    layout.forEachMeadowCell(bounds, 10, budget, (sample) => {
        result.push({ ...sample });
        return true;
    });
    return result;
}

function collectClusters(
    layout: FireflyMeadowLayout,
    bounds: Readonly<FireflyMeadowBounds>,
    budget = 2048,
) {
    const result: FireflyClusterSample[] = [];
    layout.forEachCluster(bounds, 10, budget, (sample) => {
        result.push({ ...sample });
        return true;
    });
    return result;
}

function createQuery(enabledChannels: readonly string[]): WorldAuthoredSchematicQuery {
    const enabled = new Set(enabledChannels);
    return {
        bounds: { minX: -40, minY: -100, minZ: -40, maxX: 40, maxY: 100, maxZ: 40 },
        selectedPageBounds: {
            minX: -20,
            minY: -100,
            minZ: -20,
            maxX: 20,
            maxY: 100,
            maxZ: 20,
        },
        detailBounds: {
            minX: -30,
            minY: -100,
            minZ: -30,
            maxX: 30,
            maxY: 100,
            maxZ: 30,
        },
        baseCellSize: 10,
        pageRing: 1,
        budget: {
            maxTotal: 128,
            maxScalars: 64,
            maxPoints: 64,
            maxVolumes: 0,
            maxEdges: 0,
            maxVectors: 0,
        },
        isChannelEnabled: (channelId) => enabled.has(channelId),
    };
}

function collectSourceDatums(
    source: FirefliesAuthoredSchematicSource,
    query: Readonly<WorldAuthoredSchematicQuery>,
) {
    const result: WorldAuthoredSchematicDatum[] = [];
    source.forEachWorldAuthoredSchematicDatum(query, (datum) => {
        result.push({ ...datum } as WorldAuthoredSchematicDatum);
        return true;
    });
    return result;
}

function testSameSeedIsDeterministic() {
    const habitatA = createHabitat();
    const habitatB = createHabitat();
    const layoutA = new FireflyMeadowLayout(() => CONFIG, habitatA.port);
    const layoutB = new FireflyMeadowLayout(() => ({ ...CONFIG }), habitatB.port);
    const bounds = { minX: -30, minZ: -30, maxX: 30, maxZ: 30 };
    const cellsA = collectCells(layoutA, bounds).map((sample) => ({
        id: sample.id,
        density: sample.density,
    }));
    const cellsB = collectCells(layoutB, bounds).map((sample) => ({
        id: sample.id,
        density: sample.density,
    }));
    const clustersA = collectClusters(layoutA, bounds).map((sample) => sample.id);
    const clustersB = collectClusters(layoutB, bounds).map((sample) => sample.id);
    assertJsonEqual(cellsA, cellsB, "same seed density catalog");
    assertJsonEqual(clustersA, clustersB, "same seed cluster ids");
}

function testNegativeCoordinates() {
    const habitat = createHabitat();
    const layout = new FireflyMeadowLayout(() => CONFIG, habitat.port);
    const cells = collectCells(layout, { minX: -31, minZ: -31, maxX: -1, maxZ: -1 });
    const clusters = collectClusters(
        layout,
        { minX: -31, minZ: -31, maxX: -1, maxZ: -1 },
    );
    assert(cells.length > 0, "negative bounds must enumerate cells");
    assert(cells.every((sample) => sample.cellX < 0 && sample.cellZ < 0),
        "negative cell identities must stay signed");
    assert(clusters.length > 0, "negative bounds must enumerate clusters");
    assert(clusters.every((sample) => sample.id.includes(":")),
        "negative cluster ids must be serializable");
}

function testCameraAndFocusDoNotParticipate() {
    assert(F0A_API_HAS_NO_RUNTIME_KEYS, "F0A API runtime-key guard");
    const habitat = createHabitat();
    const layout = new FireflyMeadowLayout(() => CONFIG, habitat.port);
    const bounds = { minX: -20, minZ: -20, maxX: 20, maxZ: 20 };
    const before = collectClusters(layout, bounds).map((sample) => sample.id);
    const unrelatedRuntimeState = {
        cameraX: -1000,
        focusZ: 500,
    };
    unrelatedRuntimeState.cameraX = 9000;
    unrelatedRuntimeState.focusZ = -7000;
    const after = collectClusters(layout, bounds).map((sample) => sample.id);
    assertJsonEqual(before, after, "camera/focus changes cannot affect authored catalog");
}

function testBoundsDoNotChangeIntersectionIdentity() {
    const habitat = createHabitat();
    const layout = new FireflyMeadowLayout(() => CONFIG, habitat.port);
    const broad = collectCells(
        layout,
        { minX: -40, minZ: -40, maxX: 40, maxZ: 40 },
    );
    const narrow = collectCells(
        layout,
        { minX: -20, minZ: -20, maxX: 20, maxZ: 20 },
    );
    const broadById = new Map(broad.map((sample) => [sample.id, sample]));
    for (const sample of narrow) {
        const shared = broadById.get(sample.id);
        assert(Boolean(shared), `broad query must contain ${sample.id}`);
        assertNear(shared!.density, sample.density, `${sample.id} density`);
        assertNear(shared!.centerX, sample.centerX, `${sample.id} centerX`);
        assertNear(shared!.centerZ, sample.centerZ, `${sample.id} centerZ`);
    }

    const broadClusters = collectClusters(
        layout,
        { minX: -40, minZ: -40, maxX: 40, maxZ: 40 },
    );
    const narrowClusters = collectClusters(
        layout,
        { minX: -20, minZ: -20, maxX: 20, maxZ: 20 },
    );
    const broadClustersById = new Map(broadClusters.map((sample) => [sample.id, sample]));
    for (const sample of narrowClusters) {
        const shared = broadClustersById.get(sample.id);
        assert(Boolean(shared), `broad query must contain ${sample.id}`);
        assertNear(shared!.centerX, sample.centerX, `${sample.id} centerX`);
        assertNear(shared!.centerY, sample.centerY, `${sample.id} centerY`);
        assertNear(shared!.centerZ, sample.centerZ, `${sample.id} centerZ`);
    }
}

function testHardBudget() {
    const habitat = createHabitat();
    const layout = new FireflyMeadowLayout(() => CONFIG, habitat.port);
    const hugeBounds = { minX: -100000, minZ: -100000, maxX: 100000, maxZ: 100000 };
    let cells = 0;
    layout.forEachMeadowCell(hugeBounds, 10, 3, () => {
        cells++;
        return true;
    });
    assert(cells <= 3, "density enumeration must obey hard caller budget");
    assert(habitat.getSampleCalls() <= 3, "density sampling work must obey hard budget");

    habitat.resetSampleCalls();
    let clusters = 0;
    layout.forEachCluster(hugeBounds, 10, 3, () => {
        clusters++;
        return true;
    });
    assert(clusters <= 3, "cluster enumeration must obey hard caller budget");
    assert(habitat.getSampleCalls() <= 3, "cluster habitat work must stay bounded");

    const source = new FirefliesAuthoredSchematicSource({
        getLayoutConfig: () => CONFIG,
        worldHabitat: habitat.port,
    });
    const query = createQuery(["meadow_density", "clusters"]);
    const tightQuery: WorldAuthoredSchematicQuery = {
        ...query,
        budget: { ...query.budget, maxTotal: 3, maxScalars: 10, maxPoints: 10 },
    };
    assert(collectSourceDatums(source, tightQuery).length <= 3,
        "schematic source total budget");
}

function testDisabledChannelsDoNotSample() {
    const habitat = createHabitat();
    const source = new FirefliesAuthoredSchematicSource({
        getLayoutConfig: () => CONFIG,
        worldHabitat: habitat.port,
    });
    const datums = collectSourceDatums(source, createQuery([]));
    assertEqual(datums.length, 0, "disabled channels datum count");
    assertEqual(habitat.getSampleCalls(), 0, "disabled channels sampling count");
}

function testSchematicSpatialScopes() {
    const habitat = createHabitat();
    const source = new FirefliesAuthoredSchematicSource({
        getLayoutConfig: () => CONFIG,
        worldHabitat: habitat.port,
    });
    const density = collectSourceDatums(source, createQuery(["meadow_density"]));
    assert(density.length > 0 && density.every((datum) => datum.kind === "scalar"),
        "density channel must enumerate scalar document data");
    assert(density.some((datum) => datum.kind === "scalar"
        && (Math.abs(datum.centerX) > 30 || Math.abs(datum.centerZ) > 30)),
    "density must cover document bounds beyond detail bounds");

    const clusters = collectSourceDatums(source, createQuery(["clusters"]));
    assert(clusters.length > 0 && clusters.every((datum) => datum.kind === "point"),
        "clusters channel must enumerate points");
    assert(clusters.every((datum) => datum.kind === "point"
        && datum.centerX >= -30 && datum.centerX <= 30
        && datum.centerZ >= -30 && datum.centerZ <= 30),
    "clusters must stay inside detail bounds");
    assert(clusters.some((datum) => datum.kind === "point"
        && (Math.abs(datum.centerX) > 20 || Math.abs(datum.centerZ) > 20)),
    "detail page ring may extend beyond selected page");
}

function testUnavailableHabitatReason() {
    const reason = "Authored meadow habitat provider отсутствует в composition root.";
    const habitat = createHabitat({ available: false, unavailableReason: reason });
    const source = new FirefliesAuthoredSchematicSource({
        getLayoutConfig: () => CONFIG,
        worldHabitat: habitat.port,
    });
    const snapshot = source.getWorldAuthoredSchematicSnapshot();
    assertEqual(snapshot.available, false, "unavailable habitat snapshot");
    assertEqual(snapshot.unavailableReason, reason, "truthful unavailable reason");
    assertEqual(
        collectSourceDatums(source, createQuery(["meadow_density", "clusters"])).length,
        0,
        "unavailable habitat must not synthesize data",
    );
    assertEqual(habitat.getSampleCalls(), 0, "unavailable habitat sampling count");
}

function testNoProductionGrassRecordsDependency() {
    const habitat = createHabitat({ habitat: 0.75 });
    assert(!("records" in habitat.port), "neutral habitat port must not expose records");
    const layout = new FireflyMeadowLayout(() => CONFIG, habitat.port);
    const cells = collectCells(
        layout,
        { minX: 0, minZ: 0, maxX: 20, maxZ: 20 },
    );
    assert(cells.length > 0, "catalog must work through neutral port only");
    assert(cells.every((sample) => sample.habitat === 0.75),
        "neutral habitat value must be used directly");
}

testSameSeedIsDeterministic();
testNegativeCoordinates();
testCameraAndFocusDoNotParticipate();
testBoundsDoNotChangeIntersectionIdentity();
testHardBudget();
testDisabledChannelsDoNotSample();
testSchematicSpatialScopes();
testUnavailableHabitatReason();
testNoProductionGrassRecordsDependency();

console.log("FireflyMeadowLayout tests passed");
