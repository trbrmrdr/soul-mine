import { Group, LineSegments, PerspectiveCamera, Vector2, Vector3 } from "three";

import { IslandField, type IslandFieldRecordView } from "./IslandField";
import { IslandFieldVolumeTraceView } from "./IslandFieldVolumeTraceView";
import {
    createIslandFieldConfig,
    type IslandFieldConfig,
} from "./IslandFieldConfig";
import { ProductionFocus, type ProductionFocusSnapshot } from "../WorldField/ProductionFocus";
import type { WorldVolumeGridWorldField } from "../WorldWind/WorldVolumeGrid";

// Compile-time guard: owner-local задача не имеет права вводить productionFocus,
// camera-anchor или Hero/Camera selector в сам config островов. Production Focus
// приходит в update() как отдельный аргумент, а камера остаётся только
// зависимостью visibility/culling.
type ForbiddenConfigKey = Extract<
keyof IslandFieldConfig,
"productionFocus" | "focus" | "camera" | "anchor" | "focusSource"
>;
const ISLAND_CONFIG_HAS_NO_FOCUS_SELECTOR:
ForbiddenConfigKey extends never ? true : false = true;

const EPSILON = 1e-4;
const CELL = 5; // совпадает с identity-заглушкой WorldField.chunkSize

function assert(condition: boolean, label: string) {
    if (!condition) throw new Error(label);
}

function assertNear(actual: number, expected: number, label: string, eps = EPSILON) {
    if (Math.abs(actual - expected) > eps) {
        throw new Error(`${label}: expected ~${expected}, got ${actual}`);
    }
}

/** Конфиг с включёнными островами и детерминированной генерацией. */
function makeConfig(patch?: Partial<IslandFieldConfig>): IslandFieldConfig {
    const config = createIslandFieldConfig();
    config.enabled = true;
    // Плотность повыше, чтобы в окне гарантированно было несколько записей.
    config.generation.density = 0.5;
    config.generation.spacing_cells = 3;
    config.generation.min_cell_y = 2;
    config.generation.max_cell_y = 12;
    return { ...config, ...patch };
}

/**
 * Fake WorldField, повторяющий формулы WorldField.worldToLayoutFieldXZ /
 * layoutFieldToWorldPosition с контролируемым unwrapped WORLD_SCROLL смещением.
 * scroll = (-travel) моделирует WORLD_SCROLL (мир уехал под неподвижным Hero);
 * scroll = 0 моделирует HERO_MOVE (Hero прошёл сквозь мир).
 */
function makeWorld(scrollX = 0, scrollZ = 0, chunkSize = CELL): WorldVolumeGridWorldField {
    const origin = new Vector3(0, 0, 0);
    return {
        chunkConfig: { chunkSize },
        origin,
        worldToLayoutFieldXZ: (x: number, z: number, out: Vector2) =>
            out.set(x - origin.x - scrollX, z - origin.z - scrollZ),
        layoutFieldToWorldPosition: (fx: number, fz: number, y: number, out: Vector3) =>
            out.set(origin.x + fx + scrollX, y, origin.z + fz + scrollZ),
    };
}

/** Камера-заглушка с реальной проекцией: используется только как frustum-owner. */
function makeCamera(): PerspectiveCamera {
    const camera = new PerspectiveCamera(90, 1.6, 0.1, 4000);
    camera.matrixAutoUpdate = true;
    return camera;
}

/** Наводит камеру из позиции в цель (для проверки frustum-only visibility). */
function lookCamera(camera: PerspectiveCamera, from: Vector3, at: Vector3) {
    camera.position.copy(from);
    camera.up.set(0, 1, 0);
    camera.lookAt(at);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
}

/** Один экземпляр Production Focus на тест; пересэмплируется при движении Hero. */
function sampleFocus(
    pf: ProductionFocus,
    world: WorldVolumeGridWorldField,
    x: number,
    y: number,
    z: number,
): ProductionFocusSnapshot {
    return pf.sample(world, { worldPosition: { x, y, z } });
}

function frame(
    island: IslandField,
    focus: ProductionFocusSnapshot,
    camera: PerspectiveCamera | null,
    count: number,
    dt = 1 / 60,
) {
    for (let i = 0; i < count; i++) {
        camera?.updateMatrixWorld(true);
        island.update(focus, camera, dt);
    }
}

function collectRecords(island: IslandField): IslandFieldRecordView[] {
    const records: IslandFieldRecordView[] = [];
    island.forEachRecord(record => records.push(record));
    return records;
}

function recordKeySet(island: IslandField): Set<string> {
    const keys = new Set<string>();
    island.forEachRecord(record => keys.add(record.key));
    return keys;
}

function findRecord(island: IslandField, key: string): IslandFieldRecordView | null {
    let found: IslandFieldRecordView | null = null;
    island.forEachRecord(record => { if (record.key === key) found = record; });
    return found;
}

// Focus-cell (0,6,0) в identity-мире = мировая точка (0, 30, 0): середина
// воздушного слоя островов, вокруг неё есть Near/Mid/Far записи по всем осям.
const BAND_Y = 30;

// ─── Acceptance #1: камера меняет только frustum/visibility, не residency ────
function testCameraMotionDoesNotChangeResidency() {
    const world = makeWorld();
    const island = new IslandField({ worldField: world, config: makeConfig() });
    const pf = new ProductionFocus();
    const focus = sampleFocus(pf, world, 0, BAND_Y, 0);

    // Оседание без камеры: все resident-записи полностью появляются (frustum не
    // отсекает, everAppeared латчится), поэтому дальше камера трогает только draw.
    frame(island, focus, null, 220);

    const focusCellX = island.metrics.focusCellX;
    const focusCellY = island.metrics.focusCellY;
    const focusCellZ = island.metrics.focusCellZ;
    const rebuilds = island.metrics.geometryRebuilds;
    const created = island.metrics.createdRecords;
    const released = island.metrics.releasedRecords;
    const revision = island.metrics.residencyRevision;
    const keys0 = recordKeySet(island);
    const meshCount = island.metrics.meshCount;
    assert(meshCount > 0, "test setup: expected resident island meshes after settle");

    const camera = makeCamera();
    const target = new Vector3(0, BAND_Y, 0);
    let sawAllVisible = false;
    let sawNoneVisible = false;
    // Полный оборот + облёт вокруг неподвижного focus. Focus НЕ пересэмплируется:
    // Hero стоит, двигается только камера.
    for (let i = 0; i < 240; i++) {
        const angle = (i / 240) * Math.PI * 2;
        const radius = 18 + (i % 3) * 6;
        lookCamera(
            camera,
            new Vector3(Math.sin(angle) * radius, BAND_Y + Math.sin(angle * 2) * 8, Math.cos(angle) * radius),
            target,
        );
        island.update(focus, camera, 1 / 60);
        if (island.metrics.meshCount > 0 && island.metrics.visibleMeshes === island.metrics.meshCount) {
            sawAllVisible = true;
        }
    }
    // Явная поза «камера смотрит прочь от островов» — frustum обязан их скрыть.
    lookCamera(camera, new Vector3(0, BAND_Y, -600), new Vector3(0, BAND_Y, -1200));
    island.update(focus, camera, 1 / 60);
    if (island.metrics.visibleMeshes === 0) sawNoneVisible = true;

    // Residency-инварианты не изменились ни на одном кадре сдвига/поворота камеры.
    assert(island.metrics.focusCellX === focusCellX
        && island.metrics.focusCellY === focusCellY
        && island.metrics.focusCellZ === focusCellZ,
        "camera motion must not move focus cell");
    assert(island.metrics.residencyRevision === revision,
        "camera motion must not bump residency revision");
    assert(island.metrics.createdRecords === created,
        "camera motion must not create records");
    assert(island.metrics.releasedRecords === released,
        "camera motion must not release records");
    assert(island.metrics.geometryRebuilds === rebuilds,
        `camera motion must not recreate geometry: ${rebuilds} -> ${island.metrics.geometryRebuilds}`);
    const keys1 = recordKeySet(island);
    assert(keys0.size === keys1.size && [...keys0].every(k => keys1.has(k)),
        "camera motion must not change the retained record identity set");
    // Proof, что камера ДЕЙСТВИТЕЛЬНО правит visibility: её frustum дал и полный
    // набор видимых мешей, и ноль видимых, пока residency оставался неизменным.
    assert(sawAllVisible, "camera must be able to submit all resident meshes when aimed at them");
    assert(sawNoneVisible, "camera must be able to cull all meshes (frustum-only) without touching residency");
    island.dispose();
}

// ─── Acceptance #2: движение Hero внутри одной cell не перестраивает residency ─
function testHeroMovesWithinOneCellNoRebuild() {
    const world = makeWorld();
    const island = new IslandField({ worldField: world, config: makeConfig() });
    const pf = new ProductionFocus();
    frame(island, sampleFocus(pf, world, 0, BAND_Y, 0), null, 200);

    const focusCellX = island.metrics.focusCellX;
    const focusCellY = island.metrics.focusCellY;
    const focusCellZ = island.metrics.focusCellZ;
    const revision = island.metrics.residencyRevision;
    const created = island.metrics.createdRecords;
    const rebuilds = island.metrics.geometryRebuilds;

    // Клетка 0 по каждой оси покрывает layout [-2.5, 2.5). Двигаем Hero под-клеточно
    // по всем осям, оставаясь в тех же (0,6,0): focus cell не имеет права сместиться.
    const subCell = [
        [2.4, 0, 0], [0, 2.4, 0], [0, 0, 2.4], [-2.4, -2.4, 2.4], [2.4, 2.4, -2.4], [1.1, -1.9, 0.7],
    ];
    for (const [dx, dy, dz] of subCell) {
        const focus = sampleFocus(pf, world, dx, BAND_Y + dy, dz);
        assert(focus.focusCell.x === focusCellX
            && focus.focusCell.y === focusCellY
            && focus.focusCell.z === focusCellZ,
            `sub-cell move must stay in same focus cell (${dx},${dy},${dz})`);
        frame(island, focus, null, 20);
    }

    assert(island.metrics.residencyRevision === revision,
        "sub-cell Hero motion must not bump residency revision");
    assert(island.metrics.createdRecords === created,
        "sub-cell Hero motion must not create records");
    assert(island.metrics.geometryRebuilds === rebuilds,
        "sub-cell Hero motion must not recreate geometry");
    island.dispose();
}

// ─── Acceptance #3: пересечение одной X/Z/Y границы обновляет residency один раз ─
function testHeroCrossesOneBoundaryUpdatesOnce() {
    for (const axis of ["x", "y", "z"] as const) {
        const world = makeWorld();
        const island = new IslandField({ worldField: world, config: makeConfig() });
        const pf = new ProductionFocus();
        frame(island, sampleFocus(pf, world, 0, BAND_Y, 0), null, 200);

        const revisionBefore = island.metrics.residencyRevision;
        const keysBefore = recordKeySet(island);
        const shapesBefore = new Map<string, IslandFieldRecordView["shape"]>();
        island.forEachRecord(r => shapesBefore.set(r.key, r.shape));

        // Смещаем Hero ровно на одну клетку по выбранной оси: пересекается одна
        // граница (0 -> 1 по этой оси), остальные оси неизменны.
        const px = axis === "x" ? CELL : 0;
        const py = axis === "y" ? BAND_Y + CELL : BAND_Y;
        const pz = axis === "z" ? CELL : 0;
        const crossed = sampleFocus(pf, world, px, py, pz);
        const expectCell = {
            x: axis === "x" ? 1 : 0,
            y: axis === "y" ? 7 : 6,
            z: axis === "z" ? 1 : 0,
        };
        assert(crossed.focusCell.x === expectCell.x
            && crossed.focusCell.y === expectCell.y
            && crossed.focusCell.z === expectCell.z,
            `boundary cross must move focus exactly one cell on ${axis}`);

        // Один update с новым focus: ровно одна перестройка residency.
        island.update(crossed, null, 1 / 60);
        assert(island.metrics.residencyRevision === revisionBefore + 1,
            `single boundary cross on ${axis} must rebuild residency exactly once`);

        // Удержание нового focus не перестраивает residency повторно.
        frame(island, crossed, null, 60);
        assert(island.metrics.residencyRevision === revisionBefore + 1,
            `holding new cell on ${axis} must not rebuild residency again`);

        // Пересечение окон переиспользуется: общие записи сохраняют identity/seed.
        const keysAfter = recordKeySet(island);
        const intersection = [...keysBefore].filter(k => keysAfter.has(k));
        assert(intersection.length > 0,
            `boundary cross on ${axis} must reuse the overlapping window records`);
        for (const key of intersection) {
            const before = shapesBefore.get(key)!;
            const after = findRecord(island, key)!.shape;
            assertNear(after.radiusXCells, before.radiusXCells, `reuse shape.radiusX @${key} on ${axis}`);
            assertNear(after.rotation, before.rotation, `reuse shape.rotation @${key} on ${axis}`);
            assertNear(after.topReliefCells, before.topReliefCells, `reuse shape.topRelief @${key} on ${axis}`);
        }
        island.dispose();
    }
}

// ─── Acceptance #4: HERO_MOVE и WORLD_SCROLL в одной точке = одинаковые cells/IDs/seed ─
function testHeroMoveWorldScrollParity() {
    const spawn = new Vector3(0, BAND_Y, 0);
    const travel = new Vector3(37, 0, -23);

    // (a) Паритет самого Production Focus.
    const worldMove = makeWorld(0, 0);
    const focusMove = new ProductionFocus().sample(worldMove, {
        worldPosition: { x: spawn.x + travel.x, y: spawn.y + travel.y, z: spawn.z + travel.z },
    });
    const worldScroll = makeWorld(-travel.x, -travel.z);
    const focusScroll = new ProductionFocus().sample(worldScroll, {
        worldPosition: { x: spawn.x, y: spawn.y, z: spawn.z },
    });
    assert(focusMove.focusCell.x === focusScroll.focusCell.x
        && focusMove.focusCell.y === focusScroll.focusCell.y
        && focusMove.focusCell.z === focusScroll.focusCell.z,
        "HERO_MOVE and WORLD_SCROLL must resolve to the same focus cell");
    assertNear(focusMove.canonicalLayoutPosition.x, focusScroll.canonicalLayoutPosition.x, "parity canonical layout X");
    assertNear(focusMove.canonicalLayoutPosition.y, focusScroll.canonicalLayoutPosition.y, "parity canonical layout Y");
    assertNear(focusMove.canonicalLayoutPosition.z, focusScroll.canonicalLayoutPosition.z, "parity canonical layout Z");

    // (b) Паритет IslandField residency: одинаковые cells, IDs и seed-детерминированная форма.
    const islandMove = new IslandField({ worldField: worldMove, config: makeConfig() });
    const islandScroll = new IslandField({ worldField: worldScroll, config: makeConfig() });
    frame(islandMove, focusMove, null, 200);
    frame(islandScroll, focusScroll, null, 200);

    const keysMove = recordKeySet(islandMove);
    const keysScroll = recordKeySet(islandScroll);
    assert(keysMove.size > 0, "parity test setup: expected records around the focus point");
    assert(keysMove.size === keysScroll.size && [...keysMove].every(k => keysScroll.has(k)),
        "HERO_MOVE and WORLD_SCROLL must retain identical record identity sets");
    islandMove.forEachRecord(record => {
        const other = findRecord(islandScroll, record.key)!;
        assertNear(record.cellX, other.cellX, `parity cellX @${record.key}`);
        assertNear(record.cellY, other.cellY, `parity cellY @${record.key}`);
        assertNear(record.cellZ, other.cellZ, `parity cellZ @${record.key}`);
        assertNear(record.shape.radiusXCells, other.shape.radiusXCells, `parity shape.radiusX @${record.key}`);
        assertNear(record.shape.rotation, other.shape.rotation, `parity shape.rotation @${record.key}`);
        assertNear(record.shape.contourSegments, other.shape.contourSegments, `parity contour @${record.key}`);
    });
    islandMove.dispose();
    islandScroll.dispose();
}

// ─── Стабильность при неподвижных Hero и камере ──────────────────────────────
function testStationaryIsStable() {
    const world = makeWorld();
    const island = new IslandField({ worldField: world, config: makeConfig() });
    const pf = new ProductionFocus();
    const focus = sampleFocus(pf, world, 0, BAND_Y, 0);
    frame(island, focus, null, 200); // settle

    const rebuilds = island.metrics.geometryRebuilds;
    const created = island.metrics.createdRecords;
    const released = island.metrics.releasedRecords;
    const revision = island.metrics.residencyRevision;

    frame(island, focus, null, 180); // stay put

    assert(island.metrics.geometryRebuilds === rebuilds,
        "stationary focus must not rebuild geometry");
    assert(island.metrics.createdRecords === created,
        "stationary focus must not create records");
    assert(island.metrics.releasedRecords === released,
        "stationary focus must not release records");
    assert(island.metrics.residencyRevision === revision,
        "stationary focus must not re-run residency");
    island.dispose();
}

// ─── Requirement: renderScale монотонен по identity записи ───────────────────
function testRenderScaleIsMonotonePerIdentity() {
    const world = makeWorld();
    const island = new IslandField({ worldField: world, config: makeConfig() });
    const pf = new ProductionFocus();
    frame(island, sampleFocus(pf, world, 0, BAND_Y, 0), null, 200);

    const lastScale = new Map<string, number>();
    const present = new Set<string>();
    let violations = 0;

    // Колебание Hero вокруг band: записи мигрируют между Near/Mid/Far/Preload,
    // но остаются retained. Ни одна живая запись не должна уменьшить renderScale.
    for (let i = 0; i < 900; i++) {
        const x = Math.sin(i / 40 * Math.PI) * 10; // ±2 клетки, внутри preload
        island.update(sampleFocus(pf, world, x, BAND_Y, 0), null, 1 / 60);

        present.clear();
        island.forEachRecord(record => {
            present.add(record.key);
            const prev = lastScale.get(record.key);
            if (prev != null && record.renderScale + EPSILON < prev) violations++;
            lastScale.set(record.key, Math.max(prev ?? 0, record.renderScale));
        });
        for (const key of [...lastScale.keys()]) {
            if (!present.has(key)) lastScale.delete(key);
        }
    }

    assert(violations === 0,
        `resident island renderScale must never shrink (regrow guard): ${violations} shrink events`);
    island.dispose();
}

// ─── Уход в Preload и возврат сохраняют identity и полный масштаб ────────────
function testLeaveToPreloadAndReturnKeepsIdentityAndScale() {
    const world = makeWorld();
    const island = new IslandField({ worldField: world, config: makeConfig() });
    const pf = new ProductionFocus();
    frame(island, sampleFocus(pf, world, 0, BAND_Y, 0), null, 320);

    const fullyGrown = collectRecords(island).find(record =>
        record.renderScale >= 1 - EPSILON && record.cellX !== 0);
    assert(!!fullyGrown, "test setup: need a fully grown side record");
    const key = fullyGrown!.key;
    const shapeBefore = fullyGrown!.shape;
    const cellBefore = { x: fullyGrown!.cellX, y: fullyGrown!.cellY, z: fullyGrown!.cellZ };

    // Уводим Hero далеко по X, чтобы запись ушла за край и растворилась.
    frame(island, sampleFocus(pf, world, fullyGrown!.cellX < 0 ? 60 : -60, BAND_Y, 0), null, 200);

    // Возврат Hero на исходную точку и повторное оседание.
    let sawKey = false;
    for (let i = 0; i < 320; i++) {
        island.update(sampleFocus(pf, world, 0, BAND_Y, 0), null, 1 / 60);
        if (findRecord(island, key)) sawKey = true;
    }

    const after = findRecord(island, key);
    assert(!!after, "canonical record identity must return under same cell key");
    assertNear(after!.cellX, cellBefore.x, "returned record cellX identity");
    assertNear(after!.cellY, cellBefore.y, "returned record cellY identity");
    assertNear(after!.cellZ, cellBefore.z, "returned record cellZ identity");
    assertNear(after!.shape.radiusXCells, shapeBefore.radiusXCells, "returned record shape.radiusXCells stable");
    assertNear(after!.shape.radiusZCells, shapeBefore.radiusZCells, "returned record shape.radiusZCells stable");
    assertNear(after!.shape.rotation, shapeBefore.rotation, "returned record shape.rotation stable");
    assertNear(after!.renderScale, 1, "returned record settles back to full authored scale");
    assert(sawKey, "record key must have been observed during return");
    island.dispose();
}

// ─── Смена LOD не перезапускает appearance ──────────────────────────────────
function testLodChangeDoesNotRestartAppearance() {
    const world = makeWorld();
    const island = new IslandField({ worldField: world, config: makeConfig() });
    const pf = new ProductionFocus();
    frame(island, sampleFocus(pf, world, 0, BAND_Y, 0), null, 320);

    const grown = collectRecords(island).find(record =>
        record.renderScale >= 1 - EPSILON && record.tier !== "near");
    assert(!!grown, "test setup: need a fully grown non-near record to promote");
    const key = grown!.key;
    const contourBefore = findRecord(island, key)!.shape.contourSegments;

    // Двигаем Hero прямо к записи -> tier повышается (Far/Mid -> Near): смена LOD.
    let minFadeDuringLod = 1;
    for (let i = 0; i < 120; i++) {
        island.update(sampleFocus(pf, world, grown!.localX, grown!.localY, grown!.localZ), null, 1 / 60);
        const record = findRecord(island, key);
        if (record) minFadeDuringLod = Math.min(minFadeDuringLod, record.renderFade);
    }

    const after = findRecord(island, key);
    assert(!!after, "record must persist across LOD change");
    assert(minFadeDuringLod > 0.5,
        `LOD change must not restart appearance (renderFade dipped to ${minFadeDuringLod})`);
    assertNear(after!.renderScale, 1, "LOD change keeps full authored scale");
    assertNear(after!.shape.contourSegments, contourBefore, "contour segments constant across LOD");
    island.dispose();
}

// ─── Deterministic identity независим от камеры (теперь тривиально) ──────────
function testDeterministicIdentityIndependentOfCamera() {
    const world = makeWorld();
    const a = new IslandField({ worldField: world, config: makeConfig() });
    const b = new IslandField({ worldField: world, config: makeConfig() });
    const pfA = new ProductionFocus();
    const pfB = new ProductionFocus();
    const focus = sampleFocus(pfA, world, 0, BAND_Y, 0);
    const focusB = sampleFocus(pfB, world, 0, BAND_Y, 0);
    // Разные камеры/ракурсы, но один и тот же Hero focus.
    const camA = makeCamera();
    const camB = makeCamera();
    lookCamera(camA, new Vector3(0, BAND_Y, 30), new Vector3(0, BAND_Y, 0));
    lookCamera(camB, new Vector3(25, BAND_Y + 10, -15), new Vector3(0, BAND_Y, 0));
    frame(a, focus, camA, 120);
    frame(b, focusB, camB, 120);

    const mapB = new Map<string, IslandFieldRecordView>();
    b.forEachRecord(record => mapB.set(record.key, record));
    let compared = 0;
    a.forEachRecord(record => {
        const other = mapB.get(record.key);
        if (!other) return;
        compared++;
        assertNear(record.shape.radiusXCells, other.shape.radiusXCells, `shape radiusX @${record.key}`);
        assertNear(record.shape.topReliefCells, other.shape.topReliefCells, `shape topRelief @${record.key}`);
        assertNear(record.localX, other.localX, `localX @${record.key}`);
        assertNear(record.localY, other.localY, `localY @${record.key}`);
        assertNear(record.localZ, other.localZ, `localZ @${record.key}`);
    });
    assert(compared > 0, "two cameras must materialize overlapping canonical records");
    a.dispose();
    b.dispose();
}

// ─── Requirement 3: presence/fade — растворение при полном масштабе ──────────
function testPresenceReversibleAtFullScale() {
    const world = makeWorld();
    const island = new IslandField({ worldField: world, config: makeConfig() });
    const pf = new ProductionFocus();
    frame(island, sampleFocus(pf, world, 0, BAND_Y, 0), null, 320);

    const grown = collectRecords(island).find(record =>
        record.renderScale >= 1 - EPSILON && record.cellX !== 0);
    assert(!!grown, "test setup: need a fully grown record");
    const key = grown!.key;

    // Уводим Hero так, чтобы запись ушла в Preload и начала растворяться.
    let sawFadeOutAtFullScale = false;
    for (let i = 0; i < 120; i++) {
        island.update(sampleFocus(pf, world, grown!.cellX < 0 ? 40 : -40, BAND_Y, 0), null, 1 / 60);
        const record = findRecord(island, key);
        if (record && record.renderFade < 0.98 && record.renderFade > 0.02) {
            if (record.renderScale >= 1 - EPSILON) sawFadeOutAtFullScale = true;
        }
    }
    assert(sawFadeOutAtFullScale,
        "fade-out presence must be a dissolve at full authored scale (renderScale stays 1)");
    island.dispose();
}

// ─── Per-mesh материалы: dither одного острова не утекает на остальные ────────
// three сортирует opaque по material.id и заливает material-uniforms только при
// смене материала, поэтому per-mesh значения обязаны жить в СОБСТВЕННЫХ
// материалах mesh, а compiled program остаётся общей через customProgramCacheKey.
function testPerMeshMaterialsIsolateDitherState() {
    const world = makeWorld();
    const island = new IslandField({ worldField: world, config: makeConfig() });
    const pf = new ProductionFocus();
    frame(island, sampleFocus(pf, world, 0, BAND_Y, 0), null, 260);

    type FadeMaterial = {
        userData: { islandFadeUniforms?: { presence: { value: number } } };
        customProgramCacheKey: () => string;
    };
    const meshes: Array<{ key: string; materials: FadeMaterial[]; fade: number }> = [];
    island.forEachRecord(record => {
        const anyRecord = record as unknown as { mesh: { material: FadeMaterial[] } | null };
        if (anyRecord.mesh) {
            meshes.push({
                key: record.key,
                materials: anyRecord.mesh.material,
                fade: record.renderFade,
            });
        }
    });
    assert(meshes.length >= 2, "test setup: need at least two island meshes");

    // 1) Материалы разных mesh — разные объекты (нет общих uniform-носителей).
    const [a, b] = meshes;
    for (let index = 0; index < 3; index++) {
        assert(a.materials[index] !== b.materials[index],
            "meshes must not share material instances (uniform leak guard)");
        assert(a.materials[index].userData.islandFadeUniforms
            !== b.materials[index].userData.islandFadeUniforms,
            "meshes must not share fade uniform objects");
    }
    // 2) Но shader-программа одна: одинаковый customProgramCacheKey у всех трио.
    const cacheKey = a.materials[0].customProgramCacheKey();
    meshes.forEach(entry => entry.materials.forEach(material => {
        assert(material.customProgramCacheKey() === cacheKey,
            "all island materials must share one compiled program cache key");
    }));
    // 3) Uniform presence каждого mesh равен fade ЕГО записи (после update-кадра).
    meshes.forEach(entry => entry.materials.forEach(material => {
        const uniforms = material.userData.islandFadeUniforms;
        assert(!!uniforms, "island material must carry its fade uniforms");
        assertNear(uniforms!.presence.value, entry.fade,
            `material presence must match its own record fade @${entry.key}`, 0.01);
    }));
    island.dispose();
}

// ─── Acceptance: additive owner-scoped Hero Probe ───────────────────────────
function testHeroProbeIsAdditivePresentationOnly() {
    const world = makeWorld();
    const config = makeConfig();
    config.debug.enabled = true;
    const island = new IslandField({ worldField: world, config });
    const pf = new ProductionFocus();
    // Hero внутри клетки (0,6,0), намеренно мимо её центра.
    const heroX = 1.3;
    const heroY = BAND_Y + 1.7;
    const heroZ = -2.1;
    const focus = sampleFocus(pf, world, heroX, heroY, heroZ);
    frame(island, focus, null, 200);

    const trace = island.children.find(
        child => child.name === "IslandField:XYZTrace",
    ) as IslandFieldVolumeTraceView | undefined;
    assert(!!trace, "debug on must attach the volume trace");

    // Primary trace always stays on the canonical owner/content cell.
    assertNear(trace!.position.x, 0, "primary X snaps to the focus cell center");
    assertNear(trace!.position.y, BAND_Y, "primary Y snaps to the focus cell center");
    assertNear(trace!.position.z, 0, "primary Z snaps to the focus cell center");
    const probe = trace!.children.find(
        child => child.name === "IslandField:XYZTrace:HeroProbe",
    ) as Group | undefined;
    assert(!!probe, "volume trace owns one additive Hero Probe projection");
    assert(probe!.visible === false, "Hero Probe is off by default");

    const uploads = trace!.getMetrics().geometryUploads;
    const revision = island.metrics.residencyRevision;
    const created = island.metrics.createdRecords;
    const released = island.metrics.releasedRecords;
    const focusCellX = island.metrics.focusCellX;
    const keys0 = recordKeySet(island);

    // Enabling the probe keeps primary content trace in place and adds a
    // second shared-geometry projection at canonical Hero XYZ.
    config.debug.hero_probe = true;
    island.update(focus, null, 1 / 60);
    assertNear(trace!.position.x, 0, "probe must not move primary X");
    assertNear(trace!.position.y, BAND_Y, "probe must not move primary Y");
    assertNear(trace!.position.z, 0, "probe must not move primary Z");
    assert(probe!.visible, "requested valid Hero Probe is visible");
    assertNear(probe!.position.x, heroX, "probe local X reaches unquantized Hero");
    assertNear(probe!.position.y, heroY - BAND_Y, "probe local Y reaches unquantized Hero");
    assertNear(probe!.position.z, heroZ, "probe local Z reaches unquantized Hero");
    const primaryLines = trace!.children.find(
        child => child.name === "IslandField:XYZTrace:Lines",
    ) as LineSegments | undefined;
    const probeLines = probe!.children.find(
        child => child.name === "IslandField:XYZTrace:HeroProbe:Lines",
    ) as LineSegments | undefined;
    assert(primaryLines?.geometry === probeLines?.geometry,
        "Hero Probe reuses primary BufferGeometry");

    // Sub-cell Hero motion updates only the additive transform.
    for (let step = 0; step < 30; step++) {
        const wobble = sampleFocus(pf, world, heroX + step * 0.02, heroY, heroZ - step * 0.01);
        island.update(wobble, null, 1 / 60);
    }
    assert(island.metrics.residencyRevision === revision,
        "Hero Probe switch must not bump residency revision");
    assert(island.metrics.createdRecords === created,
        "Hero Probe switch must not create records");
    assert(island.metrics.releasedRecords === released,
        "Hero Probe switch must not release records");
    assert(island.metrics.focusCellX === focusCellX,
        "Hero Probe switch must not move the focus cell");
    const keys1 = recordKeySet(island);
    assert(keys0.size === keys1.size && [...keys0].every(k => keys1.has(k)),
        "Hero Probe switch must keep the retained record identity set");
    assert(trace!.getMetrics().geometryUploads === uploads,
        "probe toggle/motion must not upload geometry");

    // Turning the probe off hides only the copy.
    config.debug.hero_probe = false;
    island.update(sampleFocus(pf, world, heroX, heroY, heroZ), null, 1 / 60);
    assertNear(trace!.position.x, 0, "primary trace remains snapped");
    assert(probe!.visible === false, "probe toggle off hides the projection");
    assert(trace!.getMetrics().geometryUploads === uploads,
        "probe toggle off adds no upload");

    // Debug Off — трейс освобождается, нулевая стоимость.
    config.debug.enabled = false;
    island.update(sampleFocus(pf, world, heroX, heroY, heroZ), null, 1 / 60);
    assert(
        island.children.every(child => child.name !== "IslandField:XYZTrace"),
        "debug off must release the volume trace",
    );
    island.dispose();
}

// ─── Часть D: inner_lattice off|near|all — только trace, не пересборка островов ─
function testInnerLatticeIsTraceOnly() {
    const world = makeWorld();
    const config = makeConfig();
    config.debug.enabled = true;
    const island = new IslandField({ worldField: world, config });
    const pf = new ProductionFocus();
    const focus = sampleFocus(pf, world, 0, BAND_Y, 0);
    frame(island, focus, null, 200);

    const trace = island.children.find(
        child => child.name === "IslandField:XYZTrace",
    ) as IslandFieldVolumeTraceView;
    assert(!!trace, "trace attached");
    const lines = trace.children.find(
        child => child.name === "IslandField:XYZTrace:Lines",
    ) as unknown as { geometry: { drawRange: { count: number } } } | undefined;
    assert(!!lines, "trace line child present");

    // Default off: только 4 рамки × 12 рёбер = 96 вершин (вид не меняется).
    assert(lines!.geometry.drawRange.count === 96, "default off keeps the 4-frame view");

    const rebuilds = island.metrics.geometryRebuilds;
    const created = island.metrics.createdRecords;
    const revision = island.metrics.residencyRevision;

    // Faces-lattice (1.2 E): окно W → B=W+1 границ, 16B вершин на окно
    // (верх/низ XZ-решётки + вертикали 4 боковых граней, без внутренних
    // сечений). Дефолты 5/9/15/17 → 96/160/256/288 вершин.
    config.debug.inner_lattice = "near";
    island.update(focus, null, 1 / 60);
    assert(lines!.geometry.drawRange.count === 96 + 96,
        `near face-lattice = frames 96 + faces 96, got ${lines!.geometry.drawRange.count}`);
    const nearCount = lines!.geometry.drawRange.count;

    config.debug.inner_lattice = "all";
    island.update(focus, null, 1 / 60);
    assert(lines!.geometry.drawRange.count === 96 + 96 + 160 + 256 + 288,
        `all face-lattices = frames + 96+160+256+288, got ${lines!.geometry.drawRange.count}`);
    assert(lines!.geometry.drawRange.count > nearCount, "all adds faces of every window");

    config.debug.inner_lattice = "off";
    island.update(focus, null, 1 / 60);
    assert(lines!.geometry.drawRange.count === 96, "off returns to the default 4-frame view");

    assert(island.metrics.geometryRebuilds === rebuilds,
        "lattice switching must not rebuild island geometry");
    assert(island.metrics.createdRecords === created,
        "lattice switching must not create records");
    assert(island.metrics.residencyRevision === revision,
        "lattice switching must not bump residency revision");
    island.dispose();
}

testCameraMotionDoesNotChangeResidency();
testPerMeshMaterialsIsolateDitherState();
testHeroMovesWithinOneCellNoRebuild();
testHeroCrossesOneBoundaryUpdatesOnce();
testHeroMoveWorldScrollParity();
testStationaryIsStable();
testRenderScaleIsMonotonePerIdentity();
testLeaveToPreloadAndReturnKeepsIdentityAndScale();
testLodChangeDoesNotRestartAppearance();
testDeterministicIdentityIndependentOfCamera();
testPresenceReversibleAtFullScale();
testHeroProbeIsAdditivePresentationOnly();
testInnerLatticeIsTraceOnly();

void ISLAND_CONFIG_HAS_NO_FOCUS_SELECTOR;
console.log("IslandField stability tests passed");
