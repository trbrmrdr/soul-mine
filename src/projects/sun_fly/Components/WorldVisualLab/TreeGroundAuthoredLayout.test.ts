import type {
    WorldAuthoredSchematicDatum,
    WorldAuthoredSchematicQuery,
} from "../WorldField/WorldAuthoredSchematicSource";
import { stableSpawnRank } from "../WorldGeneration/SeamlessSpawnContract";
import { TreeChunkRepresentationAdapter } from "./TreeChunkRepresentation";
import { TreeDensityField } from "./TreeDensityField";
import {
    getTreeGroundCanonicalSlotId,
    TREE_GROUND_LAYOUT_HARD_CANDIDATE_BUDGET,
    TreeGroundAuthoredLayout,
    type TreeGroundCanonicalSlot,
    type TreeGroundDynamicExclusion,
    type TreeGroundLayoutChunk,
    type TreeGroundLayoutSamplingPort,
} from "./TreeGroundAuthoredLayout";
import {
    TREE_AUTHORED_SCHEMATIC_CHANNEL_ID,
    TreeAuthoredSchematicSource,
    type TreeAuthoredSchematicSourceInput,
} from "./TreeAuthoredSchematicSource";
import type { TreesAuthoredWorldPort } from "./TreesWorldContext";
import type { WorldVisualLabConfig } from "./WorldVisualLabConfig";

type ForbiddenAuthoredPortKey = Extract<
    keyof TreesAuthoredWorldPort,
    "camera" | "focus" | "time" | "flow" | "records" | "gltf" | "residency"
>;
type ForbiddenSourceInputKey = Extract<
    keyof TreeAuthoredSchematicSourceInput,
    "camera" | "focus" | "records" | "retainedRecords" | "gltf" | "assetRegistry"
>;

const AUTHORED_PORT_HAS_NO_RUNTIME_KEYS:
    ForbiddenAuthoredPortKey extends never ? true : false = true;
const AUTHORED_SOURCE_HAS_NO_PRODUCTION_KEYS:
    ForbiddenSourceInputKey extends never ? true : false = true;

/** Node-test fixture не импортирует runtime config/options и связанные SCSS. */
function createTreesConfig(): WorldVisualLabConfig["trees"] {
    return {
        enabled: true,
        island_surface: {
            enabled: false,
            use_density_map: true,
            density_scale: 0.65,
            edge_inset: 0.18,
            max_instances: 32,
        },
        providers: {
            soulmine: true,
            seedthree: false,
            biome_link_enabled: true,
            biome_filter: "auto",
        },
        vertical_lod: {
            enabled: true,
            near_end_cells: 4,
            fit_end_cells: 8,
            far_end_cells: 16,
            hysteresis_cells: 1,
            smoothing_s: 0.9,
        },
        chunk_lod_enabled: true,
        near_chunks: 3,
        mid_chunks: 7,
        far_chunks: 10,
        preload_chunks: 1,
        clear_radius_ch: 0.35,
        far_proxy_enabled: false,
        fade_in_s: 1.2,
        fade_out_s: 0.8,
        lod_crossfade_s: 0.65,
        fade_curve: "smootherstep",
        fade_band_ch: 1.5,
        density_enabled: true,
        ground_mask_mode: "off",
        density_seed: 731,
        density_scale_ch: 4,
        density_coverage: 0.58,
        density_softness: 0.18,
        lod_map_debug: false,
        lod_debug: false,
        vertical_lod_debug: false,
        lod_debug_height_offset: 0,
        lod_debug_grid_anchor: "world",
        lod_debug_show_focus_cell: true,
        lod_debug_effective_zones: false,
        density_debug: false,
        ch_size: 3,
        fade_ch_size: 2,
        count: 180,
        spread: 1,
        scale: 1,
        scale_soulmine: 1,
        scale_seedthree: 0.3,
        root_offset: 0,
        use_species_scale: false,
        species: {},
        calibration: {
            enabled: false,
            layout: "selected_neighbors",
            selected_species: "dreamweaver_tree-yellow",
            neighbor_count: 1,
            meters_per_world_unit: 0.1,
            reference_width_m: 12,
            reference_height_m: 20,
            reference_depth_m: 12,
            cell_gap_m: 3,
            columns: 3,
            anchor: "morph",
            offset_x_m: 0,
            offset_y_m: 0,
            offset_z_m: 0,
            show_grid: true,
            show_reference_bounds: true,
            show_model_bounds: true,
            show_labels: true,
            animation: true,
            animation_speed: 1,
        },
    };
}

function assert(condition: boolean, label: string) {
    if (!condition) throw new Error(label);
}

function assertEqual<T>(actual: T, expected: T, label: string) {
    if (actual !== expected) {
        throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`);
    }
}

function assertJsonEqual(actual: unknown, expected: unknown, label: string) {
    const actualJson = JSON.stringify(actual);
    const expectedJson = JSON.stringify(expected);
    if (actualJson !== expectedJson) {
        throw new Error(`${label}: expected ${expectedJson}, got ${actualJson}`);
    }
}

const legacyHash01 = (x: number, z: number, seed: number, salt = 0) => {
    let hash = Math.imul((x | 0) ^ seed, 0x45d9f3b);
    hash = Math.imul(hash ^ (z | 0), 0x45d9f3b);
    hash = Math.imul(hash ^ salt, 0x45d9f3b);
    hash ^= hash >>> 16;
    return (hash >>> 0) / 0xffffffff;
};

function createSlotTarget(): TreeGroundCanonicalSlot {
    return {
        canonicalId: "",
        numericId: 0,
        chunkX: 0,
        chunkZ: 0,
        slot: 0,
        fieldX: 0,
        fieldZ: 0,
        localHeight: 0,
        density: 0,
        speciesId: "",
        rank: 0,
        yaw: 0,
    };
}

class CountingTreeGroundAuthoredLayout extends TreeGroundAuthoredLayout {
    chunkVisits = 0;

    override forEachChunkSlot(
        ...args: Parameters<TreeGroundAuthoredLayout["forEachChunkSlot"]>
    ) {
        this.chunkVisits++;
        return super.forEachChunkSlot(...args);
    }
}

function collectLayoutSlots(
    layout: TreeGroundAuthoredLayout,
    chunk: Readonly<TreeGroundLayoutChunk>,
    config: Readonly<WorldVisualLabConfig["trees"]>,
    speciesIds: readonly string[],
    populationCellCount: number,
    sampling: Readonly<TreeGroundLayoutSamplingPort>,
    exclusion: TreeGroundDynamicExclusion | null,
) {
    const result: TreeGroundCanonicalSlot[] = [];
    layout.forEachChunkSlot(
        chunk,
        { config, speciesIds, populationCellCount, sampling, exclusion },
        TREE_GROUND_LAYOUT_HARD_CANDIDATE_BUDGET,
        createSlotTarget(),
        (slot) => {
            result.push({ ...slot });
            return true;
        },
    );
    return result;
}

/** Зафиксированная формула renderer-а до выноса в TreeGroundAuthoredLayout. */
function collectLegacyProductionSlots(
    chunk: Readonly<TreeGroundLayoutChunk>,
    config: Readonly<WorldVisualLabConfig["trees"]>,
    speciesIds: readonly string[],
    populationCellCount: number,
    sampling: Readonly<TreeGroundLayoutSamplingPort>,
    exclusion: TreeGroundDynamicExclusion | null,
) {
    const densityField = new TreeDensityField();
    const groundMaskMode = sampling.groundMaskContextAvailable
        ? config.ground_mask_mode
        : "off";
    const usesOwnDensity = groundMaskMode !== "replace" && config.density_enabled;
    const expectedDensity = usesOwnDensity ? Math.max(0.1, config.density_coverage) : 1;
    const candidates = Math.max(
        1,
        Math.ceil(config.count / populationCellCount / expectedDensity),
    );
    const acceptance = Math.min(
        1,
        config.count / Math.max(
            1,
            populationCellCount * candidates * expectedDensity,
        ),
    );
    const result: TreeGroundCanonicalSlot[] = [];

    for (let slot = 0; slot < candidates; slot++) {
        const numericId = (
            (chunk.chunkX * 73856093)
            ^ (chunk.chunkZ * 19349663)
            ^ (slot * 83492791)
        ) | 0;
        if (stableSpawnRank(numericId, config.density_seed + 1709) > acceptance) continue;
        const fieldX = chunk.centerX + (
            legacyHash01(chunk.chunkX, chunk.chunkZ, config.density_seed, slot * 7 + 1) - 0.5
        ) * chunk.size * 0.9;
        const fieldZ = chunk.centerZ + (
            legacyHash01(chunk.chunkX, chunk.chunkZ, config.density_seed, slot * 7 + 2) - 0.5
        ) * chunk.size * 0.9;
        if (exclusion && Math.max(
            Math.abs(fieldX - exclusion.centerX),
            Math.abs(fieldZ - exclusion.centerZ),
        ) < exclusion.radius) continue;
        const ownDensity = groundMaskMode === "replace"
            ? 1
            : densityField.sample(fieldX, fieldZ, chunk.size, config);
        const groundDensity = groundMaskMode === "off"
            ? 1
            : sampling.sampleGroundHeightMaskAtField(fieldX, fieldZ);
        const density = groundMaskMode === "replace"
            ? groundDensity
            : groundMaskMode === "multiply"
                ? ownDensity * groundDensity
                : ownDensity;
        if (stableSpawnRank(numericId, config.density_seed + 2903) > density) continue;
        const speciesId = speciesIds[Math.floor(legacyHash01(
            chunk.chunkX,
            chunk.chunkZ,
            config.density_seed,
            slot * 7 + 3,
        ) * speciesIds.length) % speciesIds.length];
        result.push({
            canonicalId: getTreeGroundCanonicalSlotId(
                chunk.chunkX,
                chunk.chunkZ,
                slot,
                config.density_seed,
            ),
            numericId,
            chunkX: chunk.chunkX,
            chunkZ: chunk.chunkZ,
            slot,
            fieldX,
            fieldZ,
            localHeight: sampling.sampleHeightField(fieldX, fieldZ),
            density,
            speciesId,
            rank: stableSpawnRank(numericId, config.density_seed + 4973),
            yaw: legacyHash01(
                chunk.chunkX,
                chunk.chunkZ,
                config.density_seed,
                slot * 7 + 4,
            ) * Math.PI * 2,
        });
    }
    return result;
}

function createAuthoredWorld() {
    let heightSamples = 0;
    let maskSamples = 0;
    const port: TreesAuthoredWorldPort = {
        available: true,
        unavailableReason: null,
        originX: 0,
        originY: 2,
        originZ: 0,
        canonicalChunkSize: 5,
        cameraIndependentRevision: "test-authored-world-v1",
        sampleStaticHeightField: (fieldX, fieldZ) => {
            heightSamples++;
            return fieldX * 0.03 + fieldZ * 0.01;
        },
        sampleStaticGroundHeightMaskAtField: () => {
            maskSamples++;
            return 1;
        },
    };
    return {
        port,
        getHeightSamples: () => heightSamples,
        getMaskSamples: () => maskSamples,
    };
}

function createQuery(maxTotal = 100): WorldAuthoredSchematicQuery {
    return {
        bounds: {
            minX: -12.5,
            minY: -100,
            minZ: -12.5,
            maxX: 12.5,
            maxY: 100,
            maxZ: 12.5,
        },
        selectedPageBounds: {
            minX: -2.5,
            minY: -100,
            minZ: -2.5,
            maxX: 2.5,
            maxY: 100,
            maxZ: 2.5,
        },
        detailBounds: {
            minX: -2.5,
            minY: -100,
            minZ: -2.5,
            maxX: 2.5,
            maxY: 100,
            maxZ: 2.5,
        },
        baseCellSize: 5,
        pageRing: 0,
        budget: {
            maxTotal,
            maxScalars: 0,
            maxPoints: maxTotal,
            maxVolumes: 0,
            maxEdges: 0,
            maxVectors: 0,
        },
        isChannelEnabled: (channelId) => channelId === TREE_AUTHORED_SCHEMATIC_CHANNEL_ID,
    };
}

function collectSourceDatums(
    source: TreeAuthoredSchematicSource,
    query: Readonly<WorldAuthoredSchematicQuery>,
) {
    const result: WorldAuthoredSchematicDatum[] = [];
    source.forEachWorldAuthoredSchematicDatum(query, (datum) => {
        result.push({ ...datum } as WorldAuthoredSchematicDatum);
        return true;
    });
    return result;
}

function testProductionCandidatesArePreserved() {
    const config = createTreesConfig();
    config.count = 180;
    config.far_chunks = 4;
    config.density_enabled = true;
    config.ground_mask_mode = "multiply";
    config.density_seed = 731;
    const speciesIds = [
        "dreamweaver_tree-yellow",
        "nimbus_willow_tree-green2",
        "riverwood_tree-red",
    ];
    const chunk = {
        chunkX: 1,
        chunkZ: -2,
        centerX: 5,
        centerZ: -10,
        size: 5,
    };
    const sampling: TreeGroundLayoutSamplingPort = {
        groundMaskContextAvailable: true,
        sampleHeightField: (fieldX, fieldZ) => fieldX * 0.1 - fieldZ * 0.04,
        sampleGroundHeightMaskAtField: () => 0.82,
    };
    const exclusion = { centerX: 5, centerZ: -10, radius: 0.7 };
    const populationCellCount = 49;
    const layout = new TreeGroundAuthoredLayout();
    const actual = collectLayoutSlots(
        layout,
        chunk,
        config,
        speciesIds,
        populationCellCount,
        sampling,
        exclusion,
    );
    const expected = collectLegacyProductionSlots(
        chunk,
        config,
        speciesIds,
        populationCellCount,
        sampling,
        exclusion,
    );
    assert(expected.length > 0, "production regression fixture must contain candidates");
    assertJsonEqual(actual, expected, "extracted production candidate sequence");
}

function testAuthoredSourceIsCameraIndependentAndHasNoMovingHole() {
    assert(AUTHORED_PORT_HAS_NO_RUNTIME_KEYS, "authored port runtime-key guard");
    assert(AUTHORED_SOURCE_HAS_NO_PRODUCTION_KEYS, "authored source production-key guard");
    const config = createTreesConfig();
    config.count = 90;
    config.far_chunks = 1;
    config.density_enabled = false;
    config.ground_mask_mode = "multiply";
    config.clear_radius_ch = 8;
    const world = createAuthoredWorld();
    const source = new TreeAuthoredSchematicSource({
        layout: new TreeGroundAuthoredLayout(),
        world: world.port,
        getConfig: () => config,
        getSpeciesIds: () => ["dreamweaver_tree-yellow", "riverwood_tree-red"],
    });
    const cameraState = { x: -1000, z: 500, focusX: 40, focusZ: -20 };
    const revisionBefore = source.getWorldAuthoredSchematicSnapshot().authoredRevision;
    const before = collectSourceDatums(source, createQuery());
    cameraState.x = 9000;
    cameraState.z = -7000;
    cameraState.focusX = -300;
    cameraState.focusZ = 800;
    config.clear_radius_ch = 0;
    const revisionAfter = source.getWorldAuthoredSchematicSnapshot().authoredRevision;
    const after = collectSourceDatums(source, createQuery());
    assertEqual(revisionAfter, revisionBefore, "camera-independent authored revision");
    assertJsonEqual(after, before, "camera/focus cannot change authored Trees output");
    assert(before.some((datum) => datum.kind === "point"
        && Math.abs(datum.centerX) < 2.5
        && Math.abs(datum.centerZ) < 2.5),
    "authored exclusion=null must preserve center-cell candidates");
    assert(world.getMaskSamples() > 0, "authored source must use static ground mask");
}

function testOverviewAndDetailScopes() {
    const config = createTreesConfig();
    config.count = 90;
    config.far_chunks = 1;
    config.density_enabled = false;
    config.ground_mask_mode = "off";
    const world = createAuthoredWorld();
    const source = new TreeAuthoredSchematicSource({
        layout: new TreeGroundAuthoredLayout(),
        world: world.port,
        getConfig: () => config,
        getSpeciesIds: () => ["dreamweaver_tree-yellow"],
    });
    const datums = collectSourceDatums(source, createQuery());
    const points = datums.filter((datum) => datum.kind === "point");
    const countsByCell = new Map<string, number>();
    points.forEach((point) => {
        const parts = point.id.split(":");
        const cellKey = `${parts[1]}:${parts[2]}`;
        countsByCell.set(cellKey, (countsByCell.get(cellKey) ?? 0) + 1);
    });
    assertEqual(countsByCell.get("0:0"), 10, "selected detail cell full candidate slots");
    countsByCell.forEach((count, cellKey) => {
        if (cellKey !== "0:0") assert(count <= 1, `${cellKey} overview representative cap`);
    });
    assert(countsByCell.size > 1, "overview must cover cells outside selected detail");
}

function testSourceAndRepresentationNeedNoRecordsOrGltf() {
    const config = createTreesConfig();
    config.enabled = false;
    config.count = 90;
    config.far_chunks = 1;
    config.density_enabled = false;
    const world = createAuthoredWorld();
    const source = new TreeAuthoredSchematicSource({
        layout: new TreeGroundAuthoredLayout(),
        world: world.port,
        getConfig: () => config,
        getSpeciesIds: () => ["dreamweaver_tree-yellow"],
    });
    assert(!("records" in source), "authored source must not expose retained records");
    assert(!("gltf" in source), "authored source must not expose GLTF");
    assert(!("update" in source) && !("render" in source),
        "authored source must not expose a second runtime renderer");
    assertEqual(source.ownerId, "world_visual_lab_trees", "Trees authored owner id");
    assertEqual(source.channels.length, 1, "Trees owner channel count");
    assertEqual(source.channels[0].id, TREE_AUTHORED_SCHEMATIC_CHANNEL_ID,
        "Trees owner channel id");
    assertEqual(source.channels[0].surfaceStackOrder, undefined,
        "Map owns the Trees presentation slot");
    assert(collectSourceDatums(source, createQuery()).length > 0,
        "disabled production owner still has deterministic authored data");

    const representation = new TreeChunkRepresentationAdapter({
        isEnabled: () => false,
        isChunkLodEnabled: () => true,
        getTreeBudget: () => config.count,
        isLegacyFarProxyEnabled: () => false,
        getRetainedRecordCount: () => 0,
        getRetainedInstanceCount: () => 0,
        getWaitingAssetInstanceCount: () => 0,
        getGltfCloneCount: () => 0,
        getVisibleLegacyProxyInstanceCount: () => 0,
        getVerticalDetailWeight: () => 1,
        getTopologyRevision: () => "no-production-records",
        getAuthoredSchematicSnapshot: () => source.getWorldAuthoredSchematicSnapshot(),
    });
    representation.setSchematicHostAvailability(true);
    const snapshot = representation.getTreeChunkRepresentationSnapshot();
    assertEqual(snapshot.productionAvailable, false, "production remains unavailable");
    assertEqual(snapshot.schematicSourceAvailable, true, "authored source before records");
    assertEqual(snapshot.schematicAvailable, true, "schematic capability before GLTF");
}

function testHardBudgetsAndVisitorStop() {
    const config = createTreesConfig();
    config.count = 1000;
    config.far_chunks = 1;
    config.density_enabled = false;
    config.ground_mask_mode = "multiply";
    const world = createAuthoredWorld();
    const source = new TreeAuthoredSchematicSource({
        layout: new TreeGroundAuthoredLayout(),
        world: world.port,
        getConfig: () => config,
        getSpeciesIds: () => ["dreamweaver_tree-yellow"],
    });
    const query = createQuery(3);
    assert(collectSourceDatums(source, query).length <= 3, "source total/point budget");
    assert(world.getHeightSamples() <= TREE_GROUND_LAYOUT_HARD_CANDIDATE_BUDGET,
        "static height work hard budget");
    assert(world.getMaskSamples() <= TREE_GROUND_LAYOUT_HARD_CANDIDATE_BUDGET,
        "static mask work hard budget");

    const heightSamples = world.getHeightSamples();
    const maskSamples = world.getMaskSamples();
    source.forEachWorldAuthoredSchematicDatum(
        { ...createQuery(100), isChannelEnabled: () => false },
        () => true,
    );
    assertEqual(world.getHeightSamples(), heightSamples, "disabled channel height work");
    assertEqual(world.getMaskSamples(), maskSamples, "disabled channel mask work");

    let visited = 0;
    source.forEachWorldAuthoredSchematicDatum(createQuery(100), () => {
        visited++;
        return false;
    });
    assertEqual(visited, 1, "consumer visitor stop");
}

function testEmptyCanonicalCatalogSkipsCellTraversal() {
    const hugeBounds = {
        minX: -500_000,
        minY: -100,
        minZ: -500_000,
        maxX: 500_000,
        maxY: 100,
        maxZ: 500_000,
    };
    const hugeQuery: WorldAuthoredSchematicQuery = {
        ...createQuery(100),
        bounds: hugeBounds,
        selectedPageBounds: hugeBounds,
        detailBounds: hugeBounds,
    };
    const cases: Array<{
        label: string;
        count: number;
        speciesIds: readonly string[];
    }> = [
        {
            label: "zero canonical candidate count",
            count: 0,
            speciesIds: ["dreamweaver_tree-yellow"],
        },
        {
            label: "empty species catalog",
            count: 90,
            speciesIds: [],
        },
    ];

    cases.forEach(({ label, count, speciesIds }) => {
        const config = createTreesConfig();
        config.count = count;
        const world = createAuthoredWorld();
        const layout = new CountingTreeGroundAuthoredLayout();
        const source = new TreeAuthoredSchematicSource({
            layout,
            world: world.port,
            getConfig: () => config,
            getSpeciesIds: () => speciesIds,
        });
        const datums = collectSourceDatums(source, hugeQuery);
        assertEqual(datums.length, 0, `${label} emitted datums`);
        assertEqual(layout.chunkVisits, 0, `${label} cell traversal`);
        assertEqual(world.getHeightSamples(), 0, `${label} height sampling`);
        assertEqual(world.getMaskSamples(), 0, `${label} ground-mask sampling`);
    });
}

testProductionCandidatesArePreserved();
testAuthoredSourceIsCameraIndependentAndHasNoMovingHole();
testOverviewAndDetailScopes();
testSourceAndRepresentationNeedNoRecordsOrGltf();
testHardBudgetsAndVisitorStop();
testEmptyCanonicalCatalogSkipsCellTraversal();

console.log("TreeGroundAuthoredLayout tests passed");
