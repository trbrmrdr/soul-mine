import { PerspectiveCamera } from "three";

import {
    CLOUD_FIELD_CAMERA_DEMAND_RELEASE_MS,
    CloudFieldCameraDemand,
    type CloudFieldVolumeAabb,
    shouldRenderCloudFieldUpperLayer,
} from "./CloudFieldCameraDemand";

function assertEqual<T>(actual: T, expected: T, label: string) {
    if (actual !== expected) {
        throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`);
    }
}
const assertTrue = (actual: boolean, label: string) => assertEqual(actual, true, label);
const assertFalse = (actual: boolean, label: string) => assertEqual(actual, false, label);

const frontBox = (): CloudFieldVolumeAabb => ({
    minX: -5, minY: -5, minZ: -60, maxX: 5, maxY: 5, maxZ: -40,
});

function makeCamera() {
    const cam = new PerspectiveCamera(60, 1, 0.1, 1000);
    cam.position.set(0, 0, 0);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    return cam;
}

/**
 * Выключение Island experiment всегда возвращает стабильный Upper, даже если в
 * сохранении остался режим island_only.
 */
function testShouldRenderUpperLayer() {
    assertTrue(shouldRenderCloudFieldUpperLayer(false, "island_only"), "experiment off keeps stable Upper");
    assertFalse(shouldRenderCloudFieldUpperLayer(true, "island_only"), "island_only hides Upper when experiment on");
    assertTrue(shouldRenderCloudFieldUpperLayer(true, "upper_only"), "upper_only renders Upper");
    assertTrue(shouldRenderCloudFieldUpperLayer(true, "upper_island"), "upper_island renders Upper");
}

/** Оба интервала выключены → дорогой raymarch пропускается. */
function testBothIntervalsOffSkipsMarch() {
    const demand = new CloudFieldCameraDemand();
    const state = demand.syncRenderDemand({ upper: null, island: null }, makeCamera(), 0);
    assertFalse(state.upperActive, "Upper inactive when bounds null");
    assertFalse(state.islandActive, "Island inactive when bounds null");
    assertFalse(state.renderClouds, "No cloud render with both intervals off");
    assertTrue(state.skipCloudMarch, "skipCloudMarch when nothing to render");
}

/** Без камеры helper работает fail-open: активный интервал не исчезает. */
function testNullCameraFailOpen() {
    const demand = new CloudFieldCameraDemand();
    const state = demand.syncRenderDemand({ upper: frontBox(), island: null }, null, 0);
    assertTrue(state.upperActive, "Upper active");
    assertTrue(state.renderUpper, "Null camera fail-open renders active interval");
    assertTrue(state.renderClouds, "renderClouds true under fail-open");
    assertFalse(state.renderIsland, "Island stays off when its bounds are null");
    assertFalse(state.skipCloudMarch, "March not skipped while an interval renders");
    // Стабильный snapshot: тот же объект обновляется in-place, без аллокации на кадре.
    assertTrue(state === demand.state, "syncRenderDemand returns the stable state object");
}

/**
 * Камера влияет только на видимость: interval внутри frustum рендерится, выход
 * из frustum гасит его лишь через 150 ms (edge-anti-flicker). Геометрия/материал
 * при этом не участвуют — helper знает только про bounds.
 */
function testFrustumVisibilityAndDelayedDisable() {
    const demand = new CloudFieldCameraDemand();
    const cam = makeCamera();
    const bounds = { upper: frontBox(), island: null as CloudFieldVolumeAabb | null };

    // Камера смотрит на -Z: коробка перед камерой видна и сразу рендерится.
    let state = demand.syncRenderDemand(bounds, cam, 0);
    assertTrue(state.upperBoundsValid, "Padded AABB is valid");
    assertTrue(state.upperFrustumVisible, "Box in front is frustum-visible");
    assertTrue(state.renderUpper, "Visible interval renders");

    // Разворачиваем камеру на +Z: коробка уходит за спину и выходит из frustum.
    cam.rotation.y = Math.PI;
    cam.updateMatrixWorld(true);

    // Первый невидимый кадр: render удерживается, стартует 150 ms таймер.
    state = demand.syncCamera(cam, 1000);
    assertFalse(state.upperFrustumVisible, "Box behind camera is not frustum-visible");
    assertTrue(state.renderUpper, "Render held immediately after leaving frustum");

    // До 150 ms interval ещё рендерится.
    state = demand.syncCamera(cam, 1000 + CLOUD_FIELD_CAMERA_DEMAND_RELEASE_MS - 1);
    assertTrue(state.renderUpper, "Still rendering just before release delay");

    // По достижении 150 ms interval гасится, march пропускается.
    state = demand.syncCamera(cam, 1000 + CLOUD_FIELD_CAMERA_DEMAND_RELEASE_MS);
    assertFalse(state.renderUpper, "Interval released after 150 ms outside frustum");
    assertTrue(state.skipCloudMarch, "March skipped once the only interval is released");

    // Возврат в кадр — мгновенное включение (без задержки на вход).
    cam.rotation.y = 0;
    cam.updateMatrixWorld(true);
    state = demand.syncCamera(cam, 2000);
    assertTrue(state.renderUpper, "Re-entering the frustum renders immediately");
}

testShouldRenderUpperLayer();
testBothIntervalsOffSkipsMarch();
testNullCameraFailOpen();
testFrustumVisibilityAndDelayedDisable();

console.log("CloudField Camera Demand tests passed");
