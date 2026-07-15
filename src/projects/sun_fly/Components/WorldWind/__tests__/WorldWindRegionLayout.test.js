const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const ts = require("typescript");
const { Vector2, Vector3 } = require("three");

require.extensions[".ts"] = (module, filename) => {
    const source = fs.readFileSync(filename, "utf8");
    const output = ts.transpileModule(source, {
        compilerOptions: {
            esModuleInterop: true,
            module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2019,
        },
        fileName: filename,
    }).outputText;
    module._compile(output, filename);
};

const {
    classifyWorldVolumeResidencyTier,
    createWorldVolumeCellBounds,
    intersectWorldVolumeCellBounds,
    setCenteredWorldVolumeCellBounds,
    WorldVolumeGrid,
    worldVolumeCenteredCellIndex,
} = require("../WorldVolumeGrid.ts");
const {
    selectWorldWindRegionDistributionStride,
    WorldWindRegionSetLayout,
} = require("../WorldWindRegionLayout.ts");

const createWorldFieldStub = (chunkSize = 5, origin = new Vector3()) => {
    const scroll = new Vector2();
    return {
        chunkConfig: { chunkSize },
        origin,
        scroll,
        worldToLayoutFieldXZ(worldX, worldZ, out) {
            return out.set(
                worldX - origin.x - scroll.x,
                worldZ - origin.z - scroll.y,
            );
        },
        layoutFieldToWorldPosition(fieldX, fieldZ, y, out) {
            return out.set(
                origin.x + fieldX + scroll.x,
                y,
                origin.z + fieldZ + scroll.y,
            );
        },
    };
};

const createRegion = (overrides = {}) => ({
    id: "ground",
    enabled: true,
    coverage: "bounded",
    center_cell_x: 0,
    center_cell_z: 0,
    size_cells_x: 7,
    size_cells_z: 7,
    base_cell_y: -3,
    height_cells: 7,
    edge_fade_cells: 1,
    priority: 0,
    ...overrides,
});

const residency = (near = 1, mid = 3, far = 5, preload = 7) => ({
    near,
    mid,
    far,
    preload,
});

test("WorldVolumeGrid использует общий куб WorldField и окно 7 занимает 35 world units", () => {
    const worldField = createWorldFieldStub(5);
    const grid = new WorldVolumeGrid().sync(worldField);
    const bounds = createWorldVolumeCellBounds();
    const minWorld = new Vector3();
    const maxWorld = new Vector3();
    const centerWorld = new Vector3();
    const sizeWorld = new Vector3();

    setCenteredWorldVolumeCellBounds(bounds, 0, 0, 0, 7);
    assert.equal(grid.cellBoundsToWorld(bounds, minWorld, maxWorld, centerWorld, sizeWorld), true);
    assert.equal(grid.cellSize, 5);
    assert.deepEqual(sizeWorld.toArray(), [35, 35, 35]);
    assert.deepEqual(minWorld.toArray(), [-17.5, -17.5, -17.5]);
    assert.deepEqual(maxWorld.toArray(), [17.5, 17.5, 17.5]);
});

test("center-index стабилен на отрицательных координатах и использует origin по Y", () => {
    assert.equal(worldVolumeCenteredCellIndex(-2.5, 5), 0);
    assert.equal(worldVolumeCenteredCellIndex(-2.50001, 5), -1);
    assert.equal(worldVolumeCenteredCellIndex(-7.5, 5), -1);
    assert.equal(worldVolumeCenteredCellIndex(-7.50001, 5), -2);

    const worldField = createWorldFieldStub(5, new Vector3(10, 20, -10));
    const grid = new WorldVolumeGrid().sync(worldField);
    const cell = new Vector3();
    const center = new Vector3();
    grid.worldToCell(new Vector3(10, 17.5, -10), cell);
    assert.deepEqual(cell.toArray(), [0, 0, 0]);
    grid.worldToCell(new Vector3(10, 17.49999, -10), cell);
    assert.deepEqual(cell.toArray(), [0, -1, 0]);
    grid.cellXYZToWorld(-2, 3, 4, center);
    assert.deepEqual(center.toArray(), [0, 35, 10]);
});

test("XZ identity проходит через stable layout transform WorldField", () => {
    const worldField = createWorldFieldStub(5);
    const grid = new WorldVolumeGrid().sync(worldField);
    const cell = new Vector3();
    const center = new Vector3();

    grid.worldToCell(new Vector3(0, 0, 0), cell);
    assert.deepEqual(cell.toArray(), [0, 0, 0]);
    worldField.scroll.set(5, -10);
    grid.sync(worldField).worldToCell(new Vector3(0, 0, 0), cell);
    assert.deepEqual(cell.toArray(), [-1, 0, 2]);
    grid.cellXYZToWorld(0, 0, 0, center);
    assert.deepEqual(center.toArray(), [5, 0, -10]);
});

test("focus-cell rebase stays local after a very long WORLD_SCROLL", () => {
    const worldField = createWorldFieldStub(5);
    const grid = new WorldVolumeGrid().sync(worldField);
    const focusCell = new Vector3();
    const referenceWorld = new Vector3();

    worldField.scroll.set(1_000_000_000, -1_000_000_000);
    grid.sync(worldField).worldToCell(new Vector3(0, 0, 0), focusCell);
    grid.cellToWorld(focusCell, referenceWorld);

    assert.deepEqual(focusCell.toArray(), [-200_000_000, 0, 200_000_000]);
    assert.deepEqual(referenceWorld.toArray(), [0, 0, 0]);
});

test("intersection и tier classification используют вложенные XYZ-окна", () => {
    const region = createWorldVolumeCellBounds();
    const window = createWorldVolumeCellBounds();
    const intersection = createWorldVolumeCellBounds();
    setCenteredWorldVolumeCellBounds(region, 0, 0, 0, 9);
    setCenteredWorldVolumeCellBounds(window, 0, 0, 0, 7);
    assert.equal(intersectWorldVolumeCellBounds(region, window, intersection), true);
    assert.deepEqual(intersection, {
        minX: -3,
        minY: -3,
        minZ: -3,
        maxX: 3,
        maxY: 3,
        maxZ: 3,
    });

    const focus = { x: 0, y: 0, z: 0 };
    const windows = residency(3, 5, 7, 9);
    assert.equal(classifyWorldVolumeResidencyTier(1, 0, 0, focus, windows), "near");
    assert.equal(classifyWorldVolumeResidencyTier(0, 2, 0, focus, windows), "mid");
    assert.equal(classifyWorldVolumeResidencyTier(0, 0, -3, focus, windows), "far");
    assert.equal(classifyWorldVolumeResidencyTier(4, 0, 0, focus, windows), "preload");
    assert.equal(classifyWorldVolumeResidencyTier(5, 0, 0, focus, windows), "outside");
});

test("region distribution stride is coprime for arbitrary summed cell counts", () => {
    const gcd = (a, b) => b === 0 ? a : gcd(b, a % b);
    for (const cellCount of [1, 2, 37, 74, 343, 997, 30030, 89373]) {
        const stride = selectWorldWindRegionDistributionStride(cellCount);
        assert.equal(gcd(stride, cellCount), 1, `${stride} must permute ${cellCount} cells`);
        assert.ok(stride <= 997);
    }
});

test("bounded region сохраняет fixed world Y при вертикальном движении focus", () => {
    const worldField = createWorldFieldStub(5);
    const layout = new WorldWindRegionSetLayout();
    const regions = [createRegion({ base_cell_y: 2, height_cells: 3 })];

    layout.update(worldField, new Vector3(0, 0, 0), regions, residency(3, 5, 7, 9));
    const ground = layout.regions[0];
    const firstMinY = ground.plannedMinWorld.y;
    const firstCenterY = ground.plannedCenterWorld.y;
    const firstSizeY = ground.plannedSizeWorld.y;

    layout.update(worldField, new Vector3(0, 40, 0), regions, residency(3, 5, 7, 9));
    assert.equal(ground.plannedMinWorld.y, firstMinY);
    assert.equal(ground.plannedCenterWorld.y, firstCenterY);
    assert.equal(ground.plannedSizeWorld.y, firstSizeY);
    assert.equal(firstMinY, 7.5);
    assert.equal(firstCenterY, 15);
    assert.equal(firstSizeY, 15);
});

test("world_stratum следует focus только по XZ и сохраняет фиксированный Y range", () => {
    const worldField = createWorldFieldStub(5);
    const layout = new WorldWindRegionSetLayout();
    const regions = [createRegion({
        id: "sky",
        coverage: "world_stratum",
        base_cell_y: 10,
        height_cells: 2,
    })];

    layout.update(worldField, new Vector3(0.1, 50, 0), regions, residency(1, 3, 5, 7));
    const sky = layout.regions[2];
    const firstMinY = sky.plannedMinWorld.y;
    const firstMaxY = sky.plannedMaxWorld.y;
    const firstCenterX = sky.plannedCenterWorld.x;
    assert.equal(sky.plannedIsFocusFragment, true);
    assert.deepEqual(sky.plannedSizeWorld.toArray(), [35, 10, 35]);

    layout.update(worldField, new Vector3(5.1, 50, 0), regions, residency(1, 3, 5, 7));
    assert.equal(sky.plannedMinWorld.y, firstMinY);
    assert.equal(sky.plannedMaxWorld.y, firstMaxY);
    assert.equal(sky.plannedCenterWorld.x, firstCenterX + 5);
});

test("движение внутри клетки не меняет topology revision, переход границы сдвигает окно", () => {
    const worldField = createWorldFieldStub(5);
    const layout = new WorldWindRegionSetLayout();
    const regions = [createRegion({ coverage: "world_stratum" })];

    layout.update(worldField, new Vector3(0.1, 0, 0), regions, residency());
    const initialRevision = layout.topologyRevision;
    const initialMinX = layout.regions[0].planned.minCell.x;

    layout.update(worldField, new Vector3(2.49, 0, 0), regions, residency());
    assert.equal(layout.changedThisUpdate, false);
    assert.equal(layout.topologyRevision, initialRevision);
    assert.equal(layout.regions[0].planned.minCell.x, initialMinX);

    layout.update(worldField, new Vector3(2.50001, 0, 0), regions, residency());
    assert.equal(layout.changedThisUpdate, true);
    assert.equal(layout.topologyRevision, initialRevision + 1);
    assert.equal(layout.focusCell.x, 1);
    assert.equal(layout.regions[0].planned.minCell.x, initialMinX + 1);
});

test("resolved regions публикуют planned и Near/Mid/Far/Preload intersections", () => {
    const worldField = createWorldFieldStub(5);
    const layout = new WorldWindRegionSetLayout();
    const regions = [createRegion({
        size_cells_x: 9,
        size_cells_z: 9,
        base_cell_y: -4,
        height_cells: 9,
    })];

    layout.update(worldField, new Vector3(0, 0, 0), regions, residency(1, 3, 5, 7));
    const ground = layout.regions[0];
    assert.equal(layout.regionCount, 1);
    assert.equal(layout.enabledRegionCount, 1);
    assert.equal(layout.activeRegionCount, 1);
    assert.equal(ground.plannedCellCount, 9 * 9 * 9);
    assert.equal(ground.near.cellCount, 1);
    assert.equal(ground.mid.cellCount, 3 * 3 * 3);
    assert.equal(ground.far.cellCount, 5 * 5 * 5);
    assert.equal(ground.activeCellCount, 7 * 7 * 7);
    assert.equal(layout.plannedCellCount, 9 * 9 * 9);
    assert.equal(layout.activeCellCount, 7 * 7 * 7);
    assert.deepEqual(ground.activeSizeCells.toArray(), [7, 7, 7]);
    assert.equal(ground.preload, ground.active);
});

test("layout напрямую принимает Config v8 record и *_window residency", () => {
    const worldField = createWorldFieldStub(5);
    const layout = new WorldWindRegionSetLayout();
    const ground = createRegion();
    const mid = createRegion({ id: "mid", base_cell_y: 4 });
    const sky = createRegion({ id: "sky", base_cell_y: 8 });
    delete ground.id;
    delete mid.id;
    delete sky.id;

    layout.update(
        worldField,
        new Vector3(0, 0, 0),
        { ground, mid, sky },
        {
            near_window: 3,
            mid_window: 5,
            far_window: 7,
            preload_window: 9,
        },
    );

    assert.equal(layout.regionCount, 3);
    assert.deepEqual(layout.residency, { near: 3, mid: 5, far: 7, preload: 9 });
    assert.equal(layout.regions[1].baseCellY, 4);
    assert.equal(layout.regions[2].baseCellY, 8);
});

test("planned counters include configured regions even when their runtime is disabled", () => {
    const worldField = createWorldFieldStub(5);
    const layout = new WorldWindRegionSetLayout();
    const ground = createRegion({ enabled: false, size_cells_x: 3, size_cells_z: 3, height_cells: 2 });
    delete ground.id;

    layout.update(
        worldField,
        new Vector3(0, 0, 0),
        { ground },
        residency(),
    );

    assert.equal(layout.regionCount, 1);
    assert.equal(layout.enabledRegionCount, 0);
    assert.equal(layout.plannedCellCount, 18);
    assert.equal(layout.activeCellCount, 0);
    assert.equal(layout.regions[0].planned.cellCount, 18);
});
