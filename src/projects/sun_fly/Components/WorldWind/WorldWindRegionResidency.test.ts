import { Vector2, Vector3 } from "three";

import { ProductionFocus, type ProductionFocusSnapshot } from "../WorldField/ProductionFocus";
import {
    getWorldVolumeCellCount,
    worldVolumeCenteredCellIndex,
    type WorldVolumeCellBounds,
    type WorldVolumeGridWorldField,
} from "./WorldVolumeGrid";
import {
    WorldWindRegionSetLayout,
    type WorldWindRegionDefinition,
    type WorldWindRegionId,
    type WorldWindRegionResidencyInput,
} from "./WorldWindRegionLayout";
import { WorldWindParticleRenderer } from "./WorldWindParticleRenderer";
import { createWorldWindConfig } from "./WorldWindConfig";
import type { WorldWind } from "./WorldWind";

/**
 * Acceptance-контракт WorldWind Region Grid ← canonical Production Focus.
 *
 * Владелец residency — Hero (Production Focus), а не камера. Region Grid residency
 * рассчитывается `WorldWindRegionSetLayout.update(worldField, focusWorld, ...)`,
 * где `focusWorld` всегда Hero-позиция. Камера в этот расчёт не входит вовсе —
 * поэтому её движение/поворот структурно не могут менять focus cell, residency,
 * stable IDs или seed. Ground/Mid/Sky остаются фиксированными world regions.
 */

const EPSILON = 1e-9;

function assert(condition: boolean, label: string) {
    if (!condition) throw new Error(label);
}
function assertNear(actual: number, expected: number, label: string, eps = EPSILON) {
    if (Math.abs(actual - expected) > eps) {
        throw new Error(`${label}: expected ~${expected}, got ${actual}`);
    }
}

// ─── Compile-time guard: adapter принимает ровно ProductionFocusSnapshot ──────
// `import type` стирается в runtime (transpile-only), поэтому tweakpane не грузится.
type WorldWindFocusAdapterArg = Parameters<WorldWind["setProductionFocus"]>[0];
const PRODUCTION_FOCUS_ADAPTER_ACCEPTS_SNAPSHOT:
    ProductionFocusSnapshot extends WorldWindFocusAdapterArg ? true : false = true;

/** Fake WorldField: те же формулы, что ProductionFocus.test / WorldVolumeGrid. */
function makeWorld(
    originX: number,
    originY: number,
    originZ: number,
    scrollX: number,
    scrollZ: number,
    chunkSize: number,
): WorldVolumeGridWorldField {
    const origin = new Vector3(originX, originY, originZ);
    return {
        chunkConfig: { chunkSize },
        origin,
        worldToLayoutFieldXZ: (x: number, z: number, out: Vector2) =>
            out.set(x - origin.x - scrollX, z - origin.z - scrollZ),
        layoutFieldToWorldPosition: (fx: number, fz: number, y: number, out: Vector3) =>
            out.set(origin.x + fx + scrollX, y, origin.z + fz + scrollZ),
    };
}

function region(
    profile: WorldWindRegionId,
    baseCellY: number,
    heightCells: number,
): WorldWindRegionDefinition {
    return {
        enabled: true,
        profile,
        coverage: "bounded",
        // Широкий фиксированный XZ-охват: preload-окно целиком помещается внутрь,
        // поэтому пересечение по краю даёт чистые X/Z-плоскости.
        center_cell_x: 0,
        center_cell_z: 0,
        size_cells_x: 41,
        size_cells_z: 41,
        base_cell_y: baseCellY,
        height_cells: heightCells,
        edge_fade_cells: 0,
        priority: 0,
    };
}

// Фиксированные Ground/Mid/Sky: разные Y-страты, не следуют за Hero по Y.
// Ground сделана достаточно высокой, чтобы preload-окно (7) целиком помещалось
// по Y вокруг focus y=0 — тогда край даёт чистую 7×7 плоскость без Y-клиппинга.
function makeRegions(): Record<WorldWindRegionId, WorldWindRegionDefinition> {
    return {
        ground: region("ground", -5, 11), // cells y∈[-5, 5]
        mid: region("mid", 6, 6), // cells y∈[6, 11]
        sky: region("sky", 14, 8), // cells y∈[14, 21]
    };
}

const RESIDENCY: WorldWindRegionResidencyInput = {
    near: 1,
    mid: 3,
    far: 5,
    preload: 7,
    hysteresis_cells: 0,
    swept_preload_max_cells: 0,
};

function boundsKey(b: WorldVolumeCellBounds) {
    return `${b.minX},${b.minY},${b.minZ}:${b.maxX},${b.maxY},${b.maxZ}`;
}

function snapshotLayout(layout: WorldWindRegionSetLayout) {
    return {
        focus: `${layout.focusCell.x},${layout.focusCell.y},${layout.focusCell.z}`,
        residencyFocus: `${layout.residencyFocusCell.x},${layout.residencyFocusCell.y},${layout.residencyFocusCell.z}`,
        residency: `${layout.residency.near},${layout.residency.mid},${layout.residency.far},${layout.residency.preload}`,
        regions: layout.regions.map(r => ({
            planned: boundsKey(r.planned.cellBounds),
            active: boundsKey(r.active.cellBounds),
            activeCount: r.active.cellCount,
        })),
        topologyRevision: layout.topologyRevision,
    };
}

// ─── #1 focusCell региона идентичен ProductionFocus.focusCell ─────────────────
function testRegionFocusEqualsProductionFocus() {
    const cell = 5;
    const world = makeWorld(2, -1, 3, 0, 0, cell);
    const regions = makeRegions();
    const layout = new WorldWindRegionSetLayout();
    const pf = new ProductionFocus();
    const samples: Array<[number, number, number]> = [
        [0, 0, 0], [12.4, 7.1, -12.4], [-13.6, 42.9, 13.6], [37, -30, -23], [-14.9, 61.2, 7.5],
    ];
    for (const [x, y, z] of samples) {
        const heroPos = { x, y, z };
        layout.update(world, heroPos, regions, RESIDENCY);
        const focus = pf.sample(world, { worldPosition: heroPos });
        assert(layout.focusCell.x === focus.focusCell.x, `focus.x @${x},${y},${z}`);
        assert(layout.focusCell.y === focus.focusCell.y, `focus.y @${x},${y},${z}`);
        assert(layout.focusCell.z === focus.focusCell.z, `focus.z @${x},${y},${z}`);
        // Feeding ProductionFocus.heroWorldPosition (то, что делает adapter) даёт
        // тот же cell, что и focus.focusCell — эквивалентность adapter-пути.
        layout.update(world, focus.heroWorldPosition, regions, RESIDENCY);
        assert(layout.focusCell.x === focus.focusCell.x
            && layout.focusCell.y === focus.focusCell.y
            && layout.focusCell.z === focus.focusCell.z,
            `adapter path focus @${x},${y},${z}`);
    }
}

// ─── #2 Layout не имеет camera-входа и идемпотентен при стоячем Hero ──────────
// Структурная гарантия: WorldWindRegionSetLayout.update(worldField, focusWorld, …)
// не принимает камеру вовсе — никакой будущий camera-параметр не должен появиться
// в этой сигнатуре. Плюс проверяем steady-state идемпотентность несущего state
// (residencyFocusCell latch, swept preload, residentDelta) при неподвижном Hero.
// Настоящий renderer-seam «camera не выбирает residency» проверяет
// testRendererCameraAnchorStillFollowsHero ниже.
function testCameraMotionDoesNotChangeResidency() {
    const cell = 4;
    const world = makeWorld(0, 0, 0, 0, 0, cell);
    const regions = makeRegions();
    const layout = new WorldWindRegionSetLayout();
    const heroPos = { x: 7.3, y: 9.8, z: -5.1 };
    layout.update(world, heroPos, regions, RESIDENCY);
    const baseline = JSON.stringify(snapshotLayout(layout));
    const baseRevision = layout.topologyRevision;
    // «Камера» летает и вертится — но layout.update её не видит и её нет в аргументах.
    for (let frame = 0; frame < 8; frame++) {
        layout.update(world, heroPos, regions, RESIDENCY);
        assert(JSON.stringify(snapshotLayout(layout)) === baseline,
            `residency stable while camera moves (frame ${frame})`);
        assert(layout.topologyRevision === baseRevision,
            `topology revision stable while camera moves (frame ${frame})`);
        assert(layout.residencyFocusDelta.x === 0
            && layout.residencyFocusDelta.y === 0
            && layout.residencyFocusDelta.z === 0,
            `no focus delta while Hero still (frame ${frame})`);
    }
}

// ─── #3 Hero пересекает одну XYZ-границу → меняется одна плоскость входа/выхода ─
function testHeroCrossesOneBoundaryUpdatesOnePlane() {
    const cell = 5;
    const world = makeWorld(0, 0, 0, 0, 0, cell);
    const regions = makeRegions();
    const layout = new WorldWindRegionSetLayout();
    // Стартуем в центре клетки (0,0,0) ground-страты.
    layout.update(world, { x: 0, y: 0, z: 0 }, regions, RESIDENCY);
    // Смещаемся ровно на одну клетку по +X (в world units = cell).
    layout.update(world, { x: cell, y: 0, z: 0 }, regions, RESIDENCY);
    assert(layout.residencyFocusDelta.x === 1
        && layout.residencyFocusDelta.y === 0
        && layout.residencyFocusDelta.z === 0,
        "single-cell +X focus delta");
    assert(layout.planeStableThisUpdate === true, "plane-stable on 1-cell move");
    const ground = layout.regions[0];
    const delta = ground.residentDelta;
    // preload window 7 → shell 7×7 на каждой X-плоскости.
    assert(delta.retainedCellCount > 0, "retained intersection preserved");
    assertNearInt(delta.incomingCellCount, 49, "incoming = one X plane (7×7)");
    assertNearInt(delta.outgoingCellCount, 49, "outgoing = one X plane (7×7)");
    assert(delta.planeStableThisUpdate === true, "region plane stable");
    // Входящая плоскость — единичная X-плоскость.
    assert(delta.incomingPlaneCellBounds.minX === delta.incomingPlaneCellBounds.maxX,
        "incoming plane is a single X slice");
    assert(delta.outgoingPlaneCellBounds.minX === delta.outgoingPlaneCellBounds.maxX,
        "outgoing plane is a single X slice");
}
function assertNearInt(actual: number, expected: number, label: string) {
    if (actual !== expected) throw new Error(`${label}: expected ${expected}, got ${actual}`);
}

// ─── #4 Ground/Mid/Sky не следуют за Hero по Y ───────────────────────────────
function testRegionsDoNotFollowHeroByY() {
    const cell = 5;
    const world = makeWorld(0, 0, 0, 0, 0, cell);
    const regions = makeRegions();
    const layout = new WorldWindRegionSetLayout();
    layout.update(world, { x: 0, y: 0, z: 0 }, regions, RESIDENCY);
    const plannedY = layout.regions.map(r => ({
        minY: r.planned.cellBounds.minY,
        maxY: r.planned.cellBounds.maxY,
    }));
    // Поднимаем Hero высоко по Y (несколько страт).
    const heights = [10, 25, 45, 80, 150, -40];
    for (const y of heights) {
        layout.update(world, { x: 0, y, z: 0 }, regions, RESIDENCY);
        for (let i = 0; i < layout.regions.length; i++) {
            const r = layout.regions[i];
            assert(r.planned.cellBounds.minY === plannedY[i].minY,
                `region ${r.id} base Y fixed @heroY=${y}`);
            assert(r.planned.cellBounds.maxY === plannedY[i].maxY,
                `region ${r.id} top Y fixed @heroY=${y}`);
        }
        // Focus Y при этом реально меняется (residency следует за Hero, регион — нет).
        const expectedFocusY = Math.floor(y / cell + 0.5);
        assert(layout.residencyFocusCell.y === expectedFocusY,
            `residency focus Y follows Hero @heroY=${y}`);
    }
    // Не-тавтологичная часть: фиксированный регион по Y НЕ переезжает за Hero. Его
    // резидентное пересечение (active = planned ∩ preload-window) должно пустеть,
    // когда Hero поднимается выше Y-полосы региона, а не рецентрироваться на Hero.
    const ground = layout.regions[0]; // y∈[-5,5]
    const sky = layout.regions[2]; // y∈[14,21]
    layout.update(world, { x: 0, y: 0, z: 0 }, regions, RESIDENCY);
    assert(getWorldVolumeCellCount(ground.active.cellBounds) > 0,
        "ground resident when Hero inside its Y band");
    assert(getWorldVolumeCellCount(sky.active.cellBounds) === 0,
        "sky NOT resident when Hero near ground");
    // Hero взлетает высоко в полосу Sky (y=90 → focus cell 18, preload y∈[15,21]).
    layout.update(world, { x: 0, y: 90, z: 0 }, regions, RESIDENCY);
    assert(getWorldVolumeCellCount(ground.active.cellBounds) === 0,
        "ground left behind (empty) — region did NOT follow Hero up in Y");
    assert(getWorldVolumeCellCount(sky.active.cellBounds) > 0,
        "sky becomes resident as Hero enters its fixed Y band");
    // Planned Y границ обоих регионов при этом остались на своих config-местах.
    assert(ground.planned.cellBounds.minY === -5 && ground.planned.cellBounds.maxY === 5,
        "ground planned Y stays fixed after flight");
    assert(sky.planned.cellBounds.minY === 14 && sky.planned.cellBounds.maxY === 21,
        "sky planned Y stays fixed after flight");
}

// ─── #5 HERO_MOVE и WORLD_SCROLL дают один canonical focus/residency ──────────
function testHeroMoveWorldScrollParity() {
    const cell = 5;
    const spawn = new Vector3(3, 20, -7);
    const travels: Array<[number, number, number]> = [
        [37, 0, -23], [-52, 6, 41], [5, -5, 5], [0, 0, 0], [115, 8, -90],
    ];
    for (const [tx, ty, tz] of travels) {
        const regions = makeRegions();
        const moveLayout = new WorldWindRegionSetLayout();
        const worldMove = makeWorld(1, 2, -3, 0, 0, cell);
        moveLayout.update(
            worldMove,
            { x: spawn.x + tx, y: spawn.y + ty, z: spawn.z + tz },
            regions,
            RESIDENCY,
        );
        const scrollLayout = new WorldWindRegionSetLayout();
        const worldScroll = makeWorld(1, 2, -3, -tx, -tz, cell);
        scrollLayout.update(
            worldScroll,
            { x: spawn.x, y: spawn.y + ty, z: spawn.z },
            regions,
            RESIDENCY,
        );
        assert(moveLayout.focusCell.equals(scrollLayout.focusCell),
            `parity focus cell @travel(${tx},${ty},${tz})`);
        assert(moveLayout.residencyFocusCell.equals(scrollLayout.residencyFocusCell),
            `parity residency focus @travel(${tx},${ty},${tz})`);
        for (let i = 0; i < moveLayout.regions.length; i++) {
            assert(
                boundsKey(moveLayout.regions[i].active.cellBounds)
                    === boundsKey(scrollLayout.regions[i].active.cellBounds),
                `parity active bounds region ${i} @travel(${tx},${ty},${tz})`,
            );
        }
    }
}

// ─── #6 Стоячий Hero не бампит topology revision ─────────────────────────────
function testStationaryHeroNoTopologyChurn() {
    const cell = 5;
    const world = makeWorld(0, 0, 0, 0, 0, cell);
    const regions = makeRegions();
    const layout = new WorldWindRegionSetLayout();
    layout.update(world, { x: 2.0, y: 3.0, z: 4.0 }, regions, RESIDENCY);
    const revAfterFirst = layout.topologyRevision;
    for (let i = 0; i < 5; i++) {
        layout.update(world, { x: 2.0, y: 3.0, z: 4.0 }, regions, RESIDENCY);
    }
    assert(layout.topologyRevision === revAfterFirst,
        "stationary Hero does not churn topology revision");
    assert(getWorldVolumeCellCount(layout.regions[0].active.cellBounds) > 0,
        "ground region has resident cells at focus");
}

// ─── #7 Renderer seam: anchor="camera" всё равно кормит regionLayout Hero focus ─
// Прямая проверка фактического места прежнего бага: WorldWindParticleRenderer.update
// передаёт в regionLayout.update `heroFocusWorld` (Hero), а `_selectedAnchorWorld`
// (Hero/Camera по visualization.anchor) остаётся только у legacy slab. Здесь
// anchor="camera" — старый триггер утечки; residency обязана остаться у Hero.
// residencyFocusCell — это seed-якорь (uRegionFocusModulo = positiveModulo(
// residencyFocusCell, PERIOD)), поэтому его camera-независимость покрывает и
// стабильность seed / packed pool identity (regionId,cellX,cellY,cellZ,slot).
function makeRendererOwner() {
    const config = createWorldWindConfig();
    config.enabled = true;
    config.visualization.enabled = true;
    config.visualization.layout_mode = "world_regions_v1";
    config.visualization.anchor = "camera"; // старый триггер camera→residency
    const g = config.region_grid.regions.ground;
    g.enabled = true;
    g.coverage = "bounded";
    g.center_cell_x = 0;
    g.center_cell_z = 0;
    g.size_cells_x = 41;
    g.size_cells_z = 41;
    g.base_cell_y = -5;
    g.height_cells = 11;
    // runtime.enabled=false → update() выполнит regionLayout.update (ранний seam) и
    // вернётся до тяжёлого GPU/height-texture биндинга: минимальная поверхность мока.
    return { config, runtime: { enabled: false } };
}

function makeCamera(x: number, y: number, z: number) {
    const world = new Vector3(x, y, z);
    return { getWorldPosition: (out: Vector3) => out.copy(world) };
}

function testRendererCameraAnchorStillFollowsHero() {
    const cell = 5;
    const world = makeWorld(0, 0, 0, 0, 0, cell);
    const owner = makeRendererOwner();
    const renderer = new WorldWindParticleRenderer(owner as any);
    const rl = renderer.regionLayout;
    const heroPos = new Vector3(1.0, 2.0, 3.0);
    // Камера — далеко (клетка ~100 по X) при anchor="camera". Под старым багом
    // focus.x поехал бы к камере; под фиксом остаётся у Hero (0).
    renderer.update(world as any, heroPos, makeCamera(500, 250, -400) as any, 1 / 60);
    assert(rl.focusCell.x === worldVolumeCenteredCellIndex(heroPos.x, cell) && rl.focusCell.x === 0,
        "renderer region focus.x follows Hero (0), not camera (~100)");
    assert(rl.focusCell.y === worldVolumeCenteredCellIndex(heroPos.y, cell),
        "renderer region focus.y follows Hero, not camera");
    assert(rl.focusCell.z === worldVolumeCenteredCellIndex(heroPos.z, cell),
        "renderer region focus.z follows Hero, not camera");
    const seed0 = { x: rl.residencyFocusCell.x, y: rl.residencyFocusCell.y, z: rl.residencyFocusCell.z };
    const activeGround0 = getWorldVolumeCellCount(rl.regions[0].active.cellBounds);
    assert(activeGround0 > 0, "ground residency non-empty at Hero focus");
    // Камера летит в совершенно другую клетку; Hero стоит → seed/residency неизменны.
    renderer.update(world as any, heroPos, makeCamera(-900, -50, 900) as any, 1 / 60);
    assert(rl.residencyFocusCell.x === seed0.x
        && rl.residencyFocusCell.y === seed0.y
        && rl.residencyFocusCell.z === seed0.z,
        "seed anchor (residencyFocusCell) unchanged while ONLY the camera moved");
    assert(getWorldVolumeCellCount(rl.regions[0].active.cellBounds) === activeGround0,
        "resident cell count unchanged while ONLY the camera moved");
    (renderer as any).dispose?.();
}

testRegionFocusEqualsProductionFocus();
testCameraMotionDoesNotChangeResidency();
testRendererCameraAnchorStillFollowsHero();
testHeroCrossesOneBoundaryUpdatesOnePlane();
testRegionsDoNotFollowHeroByY();
testHeroMoveWorldScrollParity();
testStationaryHeroNoTopologyChurn();

void PRODUCTION_FOCUS_ADAPTER_ACCEPTS_SNAPSHOT;
console.log("WorldWind Region Grid residency (Production Focus) tests passed");
