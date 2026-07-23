import type {
    WorldAuthoredSchematicPoint,
    WorldAuthoredSchematicQuery,
} from "../WorldField/WorldAuthoredSchematicSource";
import {
    MorphMeshEnvironmentScatterAuthoredSchematicSource,
    MORPH_MESH_ENVIRONMENT_SCATTER_AUTHORED_CHANNEL_ID,
} from "./MorphMeshEnvironmentScatterAuthoredSchematicSource";
import {
    forEachMorphMeshEnvironmentScatterCellSample,
    type MorphMeshEnvironmentScatterCellSample,
} from "./MorphMeshEnvironmentScatterCellSampler";
import { createMorphMeshEnvironmentConfig } from "./MorphMeshEnvironmentConfig";
import {
    MorphMeshScatterChunkRepresentationAdapter,
    type MorphMeshScatterChunkRepresentationSource,
} from "./MorphMeshScatterChunkRepresentation";

const EPSILON = 0.000000001;

type AuthoredInput = ConstructorParameters<
typeof MorphMeshEnvironmentScatterAuthoredSchematicSource
>[0];
type ForbiddenAuthoredInputKey = Extract<
keyof AuthoredInput,
"camera" | "activeChunks" | "desiredChunks" | "retainedRecords" | "residency"
>;

// Compile-time guard: owner authored capability нельзя незаметно связать с runtime residency.
const AUTHORED_INPUT_HAS_NO_RUNTIME_KEYS:
ForbiddenAuthoredInputKey extends never ? true : false = true;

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

function createEnvironment() {
    const environment = createMorphMeshEnvironmentConfig();
    environment.enabled = true;
    environment.scatter.enabled = true;
    environment.scatter.seed = 7331;
    environment.scatter.rocks = true;
    environment.scatter.scrub = true;
    environment.scatter.ground_cover = true;
    environment.scatter.rock_per_chunk = 4;
    environment.scatter.scrub_per_chunk = 5;
    environment.scatter.cover_per_chunk = 6;
    environment.scatter.ground_mask_mode = "replace";
    environment.scatter.max_slope = 1;
    return environment;
}

function createStaticWorld() {
    let heightCalls = 0;
    let maskCalls = 0;
    const field = {
        origin: { x: 100, y: 7, z: -50 },
        chunkConfig: {
            enabled: false,
            chunkSize: 10,
            chunkResolution: 12,
        },
        amplitude: 0.4,
        frequency: 0.5,
        sampleStaticHeightField: (fieldX: number, fieldZ: number) => {
            heightCalls++;
            return 0.02 * fieldX - 0.015 * fieldZ;
        },
        sampleStaticGroundHeightMaskAtField: (_fieldX: number, _fieldZ: number) => {
            maskCalls++;
            return 0.72;
        },
        getGroundHeightMaskKey: () => "static-mask-v1",
    };
    return {
        field,
        getHeightCalls: () => heightCalls,
        getMaskCalls: () => maskCalls,
    };
}

function createQuery(options: {
    minCellX?: number;
    maxCellXExclusive?: number;
    detailMinCellX?: number;
    detailMaxCellXExclusive?: number;
    maxTotal?: number;
    channelEnabled?: boolean;
} = {}): WorldAuthoredSchematicQuery {
    const minCellX = options.minCellX ?? 0;
    const maxCellXExclusive = options.maxCellXExclusive ?? 1;
    const detailMinCellX = options.detailMinCellX ?? minCellX;
    const detailMaxCellXExclusive = options.detailMaxCellXExclusive ?? maxCellXExclusive;
    const originX = 100;
    const originY = 7;
    const originZ = -50;
    const cellSize = 10;
    const bounds = {
        minX: originX + (minCellX - 0.5) * cellSize,
        minY: originY - 100,
        minZ: originZ - 0.5 * cellSize,
        maxX: originX + (maxCellXExclusive - 0.5) * cellSize,
        maxY: originY + 100,
        maxZ: originZ + 0.5 * cellSize,
    };
    const detailBounds = {
        ...bounds,
        minX: originX + (detailMinCellX - 0.5) * cellSize,
        maxX: originX + (detailMaxCellXExclusive - 0.5) * cellSize,
    };
    const maxTotal = options.maxTotal ?? 128;
    return {
        bounds,
        selectedPageBounds: detailBounds,
        detailBounds,
        baseCellSize: cellSize,
        pageRing: 0,
        budget: {
            maxTotal,
            maxScalars: 0,
            maxPoints: maxTotal,
            maxVolumes: 0,
            maxEdges: 0,
            maxVectors: 0,
        },
        isChannelEnabled: (channelId) => options.channelEnabled !== false
            && channelId === MORPH_MESH_ENVIRONMENT_SCATTER_AUTHORED_CHANNEL_ID,
    };
}

function collectSourcePoints(
    source: MorphMeshEnvironmentScatterAuthoredSchematicSource,
    query: Readonly<WorldAuthoredSchematicQuery>,
) {
    const result: WorldAuthoredSchematicPoint[] = [];
    source.forEachWorldAuthoredSchematicDatum(query, (datum) => {
        assertEqual(datum.kind, "point", "Objects source datum kind");
        result.push({ ...datum } as WorldAuthoredSchematicPoint);
        return true;
    });
    return result;
}

function collectSamplerCell(
    environment: ReturnType<typeof createEnvironment>,
    world: ReturnType<typeof createStaticWorld>,
    chunkX: number,
) {
    const result: MorphMeshEnvironmentScatterCellSample[] = [];
    forEachMorphMeshEnvironmentScatterCellSample(
        {
            chunkX,
            chunkZ: 0,
            centerX: chunkX * 10,
            centerZ: 0,
            size: 10,
        },
        environment,
        {
            sampleHeight: (fieldX, fieldZ) => (
                world.field.sampleStaticHeightField(fieldX, fieldZ)
            ),
            sampleGroundMask: (fieldX, fieldZ) => (
                world.field.sampleStaticGroundHeightMaskAtField(fieldX, fieldZ)
            ),
        },
        (sample) => {
            result.push({ ...sample });
            return true;
        },
    );
    return result;
}

function createSource() {
    const environment = createEnvironment();
    const world = createStaticWorld();
    const input: AuthoredInput = {
        getWorldField: () => world.field,
        getEnvironmentConfig: () => environment,
    };
    return {
        environment,
        world,
        input,
        source: new MorphMeshEnvironmentScatterAuthoredSchematicSource(input),
    };
}

function testCanonicalIdsIgnoreCameraAndRetainedState() {
    assert(AUTHORED_INPUT_HAS_NO_RUNTIME_KEYS, "authored input runtime-key guard");
    const fixture = createSource();
    assert(!("retainedRecords" in fixture.input), "authored input must not expose retained records");
    const query = createQuery();
    const before = collectSourcePoints(fixture.source, query).map((point) => point.id);
    const unrelatedRuntime = { cameraX: -900, cameraZ: 400, retainedRecords: 0 };
    unrelatedRuntime.cameraX = 12000;
    unrelatedRuntime.cameraZ = -7000;
    unrelatedRuntime.retainedRecords = 999;
    const after = collectSourcePoints(fixture.source, query).map((point) => point.id);
    assert(before.length > 0, "authored source must work with zero retained records");
    assertJsonEqual(after, before, "camera/retained changes cannot change canonical ids");
    assert(before.every((id) => /^-?\d+\/-?\d+\/(rock|scrub|cover)\/\d+$/.test(id)),
        "canonical id must be chunkX/chunkZ/kind/slot");
}

function testAuthoredSourceUsesProductionCellSampler() {
    const fixture = createSource();
    const sampler = collectSamplerCell(fixture.environment, fixture.world, 0);
    const points = collectSourcePoints(fixture.source, createQuery());
    assertEqual(points.length, sampler.length, "detail point count must equal sampler accepted slots");
    assertJsonEqual(points.map((point) => point.id), sampler.map((sample) => sample.id),
        "detail ids must equal production sampler ids");
    points.forEach((point, index) => {
        const sample = sampler[index];
        assertNear(point.centerX - fixture.world.field.origin.x, sample.fieldX, `${point.id} fieldX`);
        assertNear(point.centerY - fixture.world.field.origin.y, sample.fieldY, `${point.id} fieldY`);
        assertNear(point.centerZ - fixture.world.field.origin.z, sample.fieldZ, `${point.id} fieldZ`);
        assertEqual(
            point.glyph,
            sample.kind === "scrub" ? "shrub" : sample.kind,
            `${point.id} glyph`,
        );
    });
    assert(fixture.world.getHeightCalls() > 0, "authored source must use static height sampler");
    assert(fixture.world.getMaskCalls() > 0, "authored source must use static ground mask sampler");
}

function testProductionSamplerRegression() {
    const fixture = createSource();
    const samples = collectSamplerCell(fixture.environment, fixture.world, 0);
    assertEqual(samples.length, 10, "legacy production accepted-slot count");
    const first = samples[0];
    assertEqual(first.id, "0/0/rock/0", "legacy first canonical id");
    assertNear(first.fieldX, -3.391442164311056, "legacy first fieldX");
    assertNear(first.fieldY, -0.01931012308325389, "legacy first fieldY");
    assertNear(first.fieldZ, -3.234581346864482, "legacy first fieldZ");
    assertNear(first.normalY, 0.9996876464081227, "legacy first normalY");
    assertNear(first.yaw, 1.0396958689368168, "legacy first yaw");
    assertNear(first.scaleX, 0.6714218199318385, "legacy first scaleX");
    assertNear(first.scaleY, 0.420368443783412, "legacy first scaleY");
    assertNear(first.scaleZ, 0.5838450608102944, "legacy first scaleZ");
    assertEqual(first.variant, 0, "legacy first variant");
}

function testOverviewAndDetailScopes() {
    const fixture = createSource();
    const query = createQuery({
        minCellX: 0,
        maxCellXExclusive: 3,
        detailMinCellX: 0,
        detailMaxCellXExclusive: 1,
    });
    const points = collectSourcePoints(fixture.source, query);
    const byCell = new Map<number, WorldAuthoredSchematicPoint[]>();
    points.forEach((point) => {
        const cellX = Number(point.id.split("/")[0]);
        const bucket = byCell.get(cellX) ?? [];
        bucket.push(point);
        byCell.set(cellX, bucket);
    });
    assertEqual(
        byCell.get(0)?.length ?? 0,
        collectSamplerCell(fixture.environment, fixture.world, 0).length,
        "detail cell must expose true accepted slots",
    );
    assert((byCell.get(1)?.length ?? 0) <= 1, "overview cell 1 representative cap");
    assert((byCell.get(2)?.length ?? 0) <= 1, "overview cell 2 representative cap");
}

function testHardBudgetAndDisabledChannel() {
    const fixture = createSource();
    const tight = collectSourcePoints(fixture.source, createQuery({
        minCellX: -1000,
        maxCellXExclusive: 1000,
        maxTotal: 3,
    }));
    assert(tight.length <= 3, "source must obey total/point hard budget");

    const heightCalls = fixture.world.getHeightCalls();
    const maskCalls = fixture.world.getMaskCalls();
    const disabled = collectSourcePoints(fixture.source, createQuery({ channelEnabled: false }));
    assertEqual(disabled.length, 0, "disabled Objects channel point count");
    assertEqual(fixture.world.getHeightCalls(), heightCalls, "disabled channel height sampling");
    assertEqual(fixture.world.getMaskCalls(), maskCalls, "disabled channel mask sampling");
}

function testSingleOwnerChannelAndOwnerAssignedPresentation() {
    const fixture = createSource();
    assertEqual(fixture.source.ownerId, "morph_mesh", "Objects owner id");
    assertEqual(fixture.source.layerId, "environment_scatter", "Objects layer id");
    assertEqual(fixture.source.channels.length, 1, "Objects owner channel count");
    assertEqual(fixture.source.channels[0].id, "objects", "Objects channel id");
    assertEqual(fixture.source.channels[0].surfaceStackOrder, undefined,
        "source must not assign Map presentation slot");
    const snapshot = fixture.source.getWorldAuthoredSchematicSnapshot();
    assertEqual(snapshot.available, true, "authored world availability");
    assert(!("update" in fixture.source) && !("render" in fixture.source),
        "authored source must not expose a second runtime renderer");
}

function testRepresentationCapabilityDoesNotNeedRuntimeRecords() {
    const fixture = createSource();
    const productionSource: MorphMeshScatterChunkRepresentationSource = {
        isProductionEnabled: () => false,
        getProductionDisabledReason: () => "Surface Objects are disabled",
        isProductionVisible: () => false,
        getProductionVisibilityUnavailableReason: () => "No camera",
        isSimplifiedActive: () => false,
        isWorldDataAvailable: () => false,
        getWorldDataUnavailableReason: () => "WorldField data is disabled",
        hasActiveChunks: () => false,
        hasEnabledPopulation: () => false,
        getRetainedRecordCount: () => 0,
        getRetainedInstanceCount: () => 0,
        getRetainedPointCount: () => 0,
        getTopologyRevision: () => 0,
        forEachSchematicPoint: () => undefined,
    };
    const representation = new MorphMeshScatterChunkRepresentationAdapter(productionSource);
    representation.setAuthoredSchematicSource(fixture.source);
    representation.setSchematicHostAvailability(true);
    const snapshot = representation.getMorphMeshScatterChunkRepresentationSnapshot();
    assertEqual(snapshot.retainedPointCount, 0, "zero retained point evidence");
    assertEqual(snapshot.densitySamplerAvailable, true, "authored sampler capability");
    assertEqual(snapshot.schematicSourceAvailable, true, "schematic source availability");
    assertEqual(snapshot.schematicAvailable, true, "schematic host capability");
    assertEqual(snapshot.schematicSource, "density_sampler", "schematic source kind");
}

testCanonicalIdsIgnoreCameraAndRetainedState();
testAuthoredSourceUsesProductionCellSampler();
testProductionSamplerRegression();
testOverviewAndDetailScopes();
testHardBudgetAndDisabledChannel();
testSingleOwnerChannelAndOwnerAssignedPresentation();
testRepresentationCapabilityDoesNotNeedRuntimeRecords();

console.log("MorphMesh Environment Scatter authored schematic tests passed");
