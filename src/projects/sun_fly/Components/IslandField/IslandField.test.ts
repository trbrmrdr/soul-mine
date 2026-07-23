import { PerspectiveCamera } from "three";

import { IslandField, type IslandFieldRecordView } from "./IslandField";
import {
    createIslandFieldConfig,
    type IslandFieldConfig,
} from "./IslandFieldConfig";

// Compile-time guard: owner-local задача не имеет права вводить productionFocus,
// camera-anchor или Hero/Camera selector в сам config островов. Camera остаётся
// только переданной в update() зависимостью для visibility/culling.
type ForbiddenConfigKey = Extract<
keyof IslandFieldConfig,
"productionFocus" | "focus" | "camera" | "anchor" | "focusSource"
>;
const ISLAND_CONFIG_HAS_NO_FOCUS_SELECTOR:
ForbiddenConfigKey extends never ? true : false = true;

const EPSILON = 1e-4;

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

/** Камера-заглушка с реальной проекцией: focus = позиция, frustum = проекция. */
function makeCamera(): PerspectiveCamera {
    const camera = new PerspectiveCamera(90, 1.6, 0.1, 4000);
    camera.matrixAutoUpdate = true;
    return camera;
}

function placeCamera(camera: PerspectiveCamera, x: number, y: number, z: number, yaw = 0) {
    camera.position.set(x, y, z);
    camera.rotation.set(0, yaw, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
}

function frame(island: IslandField, camera: PerspectiveCamera, count: number, dt = 1 / 60) {
    for (let i = 0; i < count; i++) {
        camera.updateMatrixWorld(true);
        island.update(camera, dt);
    }
}

function collectRecords(island: IslandField): IslandFieldRecordView[] {
    const records: IslandFieldRecordView[] = [];
    island.forEachRecord(record => records.push(record));
    return records;
}

function findRecord(island: IslandField, key: string): IslandFieldRecordView | null {
    let found: IslandFieldRecordView | null = null;
    island.forEachRecord(record => { if (record.key === key) found = record; });
    return found;
}

// Focus-cell (0,6,0) в identity-мире = мировая точка (0, 30, 0): середина
// воздушного слоя островов, вокруг неё есть Near/Mid/Far записи по всем осям.
const BAND_Y = 30;

function testStationaryIsStable() {
    const island = new IslandField({ worldField: null, config: makeConfig() });
    const camera = makeCamera();
    placeCamera(camera, 0, BAND_Y, 0);
    frame(island, camera, 200); // settle

    const rebuilds = island.metrics.geometryRebuilds;
    const created = island.metrics.createdRecords;
    const released = island.metrics.releasedRecords;
    const revision = island.metrics.residencyRevision;

    frame(island, camera, 180); // stay put

    assert(island.metrics.geometryRebuilds === rebuilds,
        "stationary camera must not rebuild geometry");
    assert(island.metrics.createdRecords === created,
        "stationary camera must not create records");
    assert(island.metrics.releasedRecords === released,
        "stationary camera must not release records");
    assert(island.metrics.residencyRevision === revision,
        "stationary camera must not re-run residency");
    island.dispose();
}

function testRotationDoesNotRecreateGeometry() {
    const island = new IslandField({ worldField: null, config: makeConfig() });
    const camera = makeCamera();
    placeCamera(camera, 0, BAND_Y, 0);
    frame(island, camera, 220); // settle with meshes resident on all sides

    const rebuilds = island.metrics.geometryRebuilds;
    const created = island.metrics.createdRecords;
    const revision = island.metrics.residencyRevision;

    // Полный оборот на месте: позиция фиксирована => focus-cell не меняется,
    // меняется только frustum. Геометрия обязана остаться прежней.
    for (let i = 0; i < 240; i++) {
        placeCamera(camera, 0, BAND_Y, 0, (i / 240) * Math.PI * 2);
        island.update(camera, 1 / 60);
    }

    assert(island.metrics.residencyRevision === revision,
        "pure rotation must not change residency (focus fixed)");
    assert(island.metrics.createdRecords === created,
        "pure rotation must not create records");
    assert(island.metrics.geometryRebuilds === rebuilds,
        `pure rotation must not recreate geometry: rebuilds ${rebuilds} -> ${island.metrics.geometryRebuilds}`);
    island.dispose();
}

function testRenderScaleIsMonotonePerIdentity() {
    const island = new IslandField({ worldField: null, config: makeConfig() });
    const camera = makeCamera();
    placeCamera(camera, 0, BAND_Y, 0);
    frame(island, camera, 200);

    const lastScale = new Map<string, number>();
    const present = new Set<string>();
    let violations = 0;

    // Колебание focus вокруг band: записи мигрируют между Near/Mid/Far/Preload,
    // но остаются retained. Ни одна живая запись не должна уменьшить renderScale.
    for (let i = 0; i < 900; i++) {
        const x = Math.sin(i / 40 * Math.PI) * 10; // ±2 клетки, внутри preload
        placeCamera(camera, x, BAND_Y, 0, (i / 120) * Math.PI * 2);
        island.update(camera, 1 / 60);

        present.clear();
        island.forEachRecord(record => {
            present.add(record.key);
            const prev = lastScale.get(record.key);
            if (prev != null && record.renderScale + EPSILON < prev) violations++;
            lastScale.set(record.key, Math.max(prev ?? 0, record.renderScale));
        });
        // Запись, покинувшая residency (удалена), при возврате законно стартует
        // заново — сбрасываем её baseline, чтобы не считать это регрессом.
        for (const key of [...lastScale.keys()]) {
            if (!present.has(key)) lastScale.delete(key);
        }
    }

    assert(violations === 0,
        `resident island renderScale must never shrink (regrow guard): ${violations} shrink events`);
    island.dispose();
}

function testLeaveToPreloadAndReturnKeepsIdentityAndScale() {
    const island = new IslandField({ worldField: null, config: makeConfig() });
    const camera = makeCamera();
    placeCamera(camera, 0, BAND_Y, 0);
    // Оборот на месте + оседание, чтобы записи со всех сторон реально появились.
    for (let i = 0; i < 320; i++) {
        placeCamera(camera, 0, BAND_Y, 0, (i / 80) * Math.PI * 2);
        island.update(camera, 1 / 60);
    }

    // Берём запись, которая полностью появилась (renderScale==1) и лежит сбоку.
    const fullyGrown = collectRecords(island).find(record =>
        record.renderScale >= 1 - EPSILON && record.cellX !== 0);
    assert(!!fullyGrown, "test setup: need a fully grown side record");
    const key = fullyGrown!.key;
    const shapeBefore = fullyGrown!.shape;
    const cellBefore = { x: fullyGrown!.cellX, y: fullyGrown!.cellY, z: fullyGrown!.cellZ };

    // Уводим focus далеко по X, чтобы запись ушла в Preload/за край и растворилась,
    // но осталась retained (в пределах preload) либо была удалена — проверяем оба.
    for (let i = 0; i < 200; i++) {
        placeCamera(camera, fullyGrown!.cellX < 0 ? 60 : -60, BAND_Y, 0);
        island.update(camera, 1 / 60);
    }

    // Возврат focus на исходную точку и повторное оседание.
    let minScaleAfterReturn = 1;
    let sawKey = false;
    for (let i = 0; i < 320; i++) {
        placeCamera(camera, 0, BAND_Y, 0, (i / 80) * Math.PI * 2);
        island.update(camera, 1 / 60);
        const record = findRecord(island, key);
        if (record) { sawKey = true; minScaleAfterReturn = Math.min(minScaleAfterReturn, record.renderScale); }
    }

    const after = findRecord(island, key);
    assert(!!after, "canonical record identity must return under same cell key");
    // Identity: та же ячейка и та же детерминированная форма (seed/shape сохранены).
    assertNear(after!.cellX, cellBefore.x, "returned record cellX identity");
    assertNear(after!.cellY, cellBefore.y, "returned record cellY identity");
    assertNear(after!.cellZ, cellBefore.z, "returned record cellZ identity");
    assertNear(after!.shape.radiusXCells, shapeBefore.radiusXCells, "returned record shape.radiusXCells stable");
    assertNear(after!.shape.radiusZCells, shapeBefore.radiusZCells, "returned record shape.radiusZCells stable");
    assertNear(after!.shape.rotation, shapeBefore.rotation, "returned record shape.rotation stable");
    // Финальное присутствие снова полное.
    assertNear(after!.renderScale, 1, "returned record settles back to full authored scale");
    assert(sawKey, "record key must have been observed during return");
    island.dispose();
}

function testLodChangeDoesNotRestartAppearance() {
    const island = new IslandField({ worldField: null, config: makeConfig() });
    const camera = makeCamera();
    // Ставим focus выше band, чтобы записи были Far, затем опускаем к band -> Near.
    placeCamera(camera, 0, BAND_Y, 0);
    for (let i = 0; i < 320; i++) {
        placeCamera(camera, 0, BAND_Y, 0, (i / 80) * Math.PI * 2);
        island.update(camera, 1 / 60);
    }
    const grown = collectRecords(island).find(record =>
        record.renderScale >= 1 - EPSILON && record.tier !== "near");
    assert(!!grown, "test setup: need a fully grown non-near record to promote");
    const key = grown!.key;
    const resolutionBefore = findRecord(island, key)!.shape.contourSegments; // contour стабилен

    // Двигаем focus прямо к записи -> tier повышается (Far/Mid -> Near): смена LOD.
    const target = { x: grown!.localX, y: grown!.localY, z: grown!.localZ };
    let minFadeDuringLod = 1;
    for (let i = 0; i < 120; i++) {
        placeCamera(camera, target.x, target.y, target.z);
        island.update(camera, 1 / 60);
        const record = findRecord(island, key);
        if (record) minFadeDuringLod = Math.min(minFadeDuringLod, record.renderFade);
    }

    const after = findRecord(island, key);
    assert(!!after, "record must persist across LOD change");
    // Appear-анимация не перезапускается: presence не падает к нулю при смене LOD.
    assert(minFadeDuringLod > 0.5,
        `LOD change must not restart appearance (renderFade dipped to ${minFadeDuringLod})`);
    assertNear(after!.renderScale, 1, "LOD change keeps full authored scale");
    // Внешний контур одинаков для всех LOD (меняются только внутренние кольца).
    assertNear(after!.shape.contourSegments, resolutionBefore, "contour segments constant across LOD");
    island.dispose();
}

function testDeterministicIdentityIndependentOfCamera() {
    const a = new IslandField({ worldField: null, config: makeConfig() });
    const b = new IslandField({ worldField: null, config: makeConfig() });
    const camA = makeCamera();
    const camB = makeCamera();
    placeCamera(camA, 0, BAND_Y, 0);
    placeCamera(camB, 25, BAND_Y + 10, -15, Math.PI); // другая камера/ракурс
    frame(a, camA, 120);
    frame(b, camB, 120);

    // Для общих ключей форма (seed-детерминированная) обязана совпасть до бита,
    // независимо от того, какая камера их материализовала.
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

function testPresenceReversibleAtFullScale() {
    // Requirement 3: presence/fade выражается opacity/dither при полном масштабе.
    const island = new IslandField({ worldField: null, config: makeConfig() });
    const camera = makeCamera();
    for (let i = 0; i < 320; i++) {
        placeCamera(camera, 0, BAND_Y, 0, (i / 80) * Math.PI * 2);
        island.update(camera, 1 / 60);
    }
    const grown = collectRecords(island).find(record =>
        record.renderScale >= 1 - EPSILON && record.cellX !== 0);
    assert(!!grown, "test setup: need a fully grown record");
    const key = grown!.key;

    // Уводим focus так, чтобы запись ушла в Preload и начала растворяться.
    let sawFadeOutAtFullScale = false;
    for (let i = 0; i < 120; i++) {
        placeCamera(camera, grown!.cellX < 0 ? 40 : -40, BAND_Y, 0);
        island.update(camera, 1 / 60);
        const record = findRecord(island, key);
        if (record && record.renderFade < 0.98 && record.renderFade > 0.02) {
            // Пока presence падает, авторский масштаб остаётся полным.
            if (record.renderScale >= 1 - EPSILON) sawFadeOutAtFullScale = true;
        }
    }
    assert(sawFadeOutAtFullScale,
        "fade-out presence must be a dissolve at full authored scale (renderScale stays 1)");
    island.dispose();
}

testStationaryIsStable();
testRotationDoesNotRecreateGeometry();
testRenderScaleIsMonotonePerIdentity();
testLeaveToPreloadAndReturnKeepsIdentityAndScale();
testLodChangeDoesNotRestartAppearance();
testDeterministicIdentityIndependentOfCamera();
testPresenceReversibleAtFullScale();

void ISLAND_CONFIG_HAS_NO_FOCUS_SELECTOR;
console.log("IslandField stability tests passed");
