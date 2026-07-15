import { Box3, Camera, Frustum, Matrix4, Vector3 } from "three";

export const CLOUD_FIELD_CAMERA_DEMAND_RELEASE_MS = 150;

export function shouldRenderCloudFieldUpperLayer(
    islandExperimentEnabled: boolean,
    mode: "upper_only" | "upper_island" | "island_only",
) {
    // Выключение Island experiment всегда возвращает стабильный Upper, даже
    // если в сохранении остался режим island_only.
    return !islandExperimentEnabled || mode !== "island_only";
}

/**
 * Мировой AABB одного облачного интервала до защитного расширения.
 * `paddingXZ` обычно равен размеру одного chunk, а `paddingY` учитывает haze.
 */
export interface CloudFieldVolumeAabb {
    minX: number;
    minY: number;
    minZ: number;
    maxX: number;
    maxY: number;
    maxZ: number;
    paddingXZ?: number;
    paddingY?: number;
}

export interface CloudFieldCameraDemandBounds {
    /** `null` означает, что верхний interval выключен текущим render mode. */
    upper: CloudFieldVolumeAabb | null;
    /** `null` означает, что Island interval выключен или недоступен. */
    island: CloudFieldVolumeAabb | null;
}

/**
 * Один стабильный snapshot: объект обновляется in-place и не аллоцируется на кадре.
 */
export interface CloudFieldCameraDemandState {
    upperActive: boolean;
    islandActive: boolean;
    upperBoundsValid: boolean;
    islandBoundsValid: boolean;
    upperFrustumVisible: boolean;
    islandFrustumVisible: boolean;
    renderUpper: boolean;
    renderIsland: boolean;
    renderClouds: boolean;
    skipCloudMarch: boolean;
}

class VolumeDemand {
    active = false;
    boundsValid = false;
    frustumVisible = false;
    render = false;
    hasCameraSample = false;
    outsideSinceMs = -1;

    constructor(readonly bounds: Box3) {}

    disable() {
        this.active = false;
        this.boundsValid = false;
        this.frustumVisible = false;
        this.render = false;
        this.hasCameraSample = false;
        this.outsideSinceMs = -1;
        this.bounds.makeEmpty();
    }

    activate() {
        if (this.active) return;
        this.active = true;
        this.frustumVisible = false;
        this.render = false;
        this.hasCameraSample = false;
        this.outsideSinceMs = -1;
    }

    failOpen() {
        this.boundsValid = false;
        this.frustumVisible = true;
        this.render = true;
        this.hasCameraSample = true;
        this.outsideSinceMs = -1;
        this.bounds.makeEmpty();
    }

    sample(visible: boolean, nowMs: number) {
        this.frustumVisible = visible;

        // Первый достоверный camera sample не требует ожидания: невидимый при
        // старте interval сразу пропускается, а появившийся включается сразу.
        if (!this.hasCameraSample) {
            this.hasCameraSample = true;
            this.render = visible;
            this.outsideSinceMs = -1;
            return;
        }

        if (visible) {
            this.render = true;
            this.outsideSinceMs = -1;
            return;
        }

        if (!this.render) {
            this.outsideSinceMs = -1;
            return;
        }

        if (this.outsideSinceMs < 0 || nowMs < this.outsideSinceMs) {
            this.outsideSinceMs = nowMs;
            return;
        }

        if (nowMs - this.outsideSinceMs >= CLOUD_FIELD_CAMERA_DEMAND_RELEASE_MS) {
            this.render = false;
            this.outsideSinceMs = -1;
        }
    }
}

function isFiniteAabb(bounds: CloudFieldVolumeAabb) {
    return Number.isFinite(bounds.minX)
        && Number.isFinite(bounds.minY)
        && Number.isFinite(bounds.minZ)
        && Number.isFinite(bounds.maxX)
        && Number.isFinite(bounds.maxY)
        && Number.isFinite(bounds.maxZ);
}

function isFiniteMatrix(matrix: Matrix4) {
    const elements = matrix.elements;
    for (let i = 0; i < elements.length; i++) {
        if (!Number.isFinite(elements[i])) return false;
    }
    return true;
}

/**
 * Консервативный camera-frustum demand для двух независимых cloud intervals.
 * Helper ничего не знает о shader/config: владелец передаёт уже вычисленные
 * world bounds, затем читает `state.renderUpper/renderIsland` перед raymarch.
 */
export class CloudFieldCameraDemand {
    readonly upperBounds = new Box3();
    readonly islandBounds = new Box3();
    readonly state: CloudFieldCameraDemandState = {
        upperActive: false,
        islandActive: false,
        upperBoundsValid: false,
        islandBoundsValid: false,
        upperFrustumVisible: false,
        islandFrustumVisible: false,
        renderUpper: false,
        renderIsland: false,
        renderClouds: false,
        skipCloudMarch: true,
    };

    private readonly _upper = new VolumeDemand(this.upperBounds);
    private readonly _island = new VolumeDemand(this.islandBounds);
    private readonly _frustum = new Frustum();
    private readonly _projectionView = new Matrix4();
    private readonly _viewMatrix = new Matrix4();
    private readonly _cameraPosition = new Vector3();

    /** Обновляет AABB без создания Vector3/Box3 на кадре. */
    syncBounds(bounds: CloudFieldCameraDemandBounds) {
        this._syncVolumeBounds(this._upper, bounds.upper);
        this._syncVolumeBounds(this._island, bounds.island);
        return this._publishState();
    }

    /**
     * Обновляет demand от активной игровой камеры.
     * `nowMs` передаётся владельцем из его render clock для детерминированного
     * 150 ms delayed-disable; при отсутствии камеры helper работает fail-open.
     */
    syncCamera(camera: Camera | null, nowMs: number) {
        const safeNowMs = Number.isFinite(nowMs) ? nowMs : 0;

        // Для WebXR ArrayCamera нужен union frustum двух глаз. Пока его нет,
        // безопаснее оставить активные intervals, чем отсечь один глаз.
        if (!camera || (camera as any).isArrayCamera === true) {
            this._sampleFailOpen(this._upper, safeNowMs);
            this._sampleFailOpen(this._island, safeNowMs);
            return this._publishState();
        }

        camera.updateWorldMatrix(true, false);
        if (!isFiniteMatrix(camera.matrixWorld) || !isFiniteMatrix(camera.projectionMatrix)) {
            this._sampleFailOpen(this._upper, safeNowMs);
            this._sampleFailOpen(this._island, safeNowMs);
            return this._publishState();
        }

        this._cameraPosition.setFromMatrixPosition(camera.matrixWorld);
        this._viewMatrix.copy(camera.matrixWorld).invert();
        this._projectionView.multiplyMatrices(camera.projectionMatrix, this._viewMatrix);
        this._frustum.setFromProjectionMatrix(this._projectionView);

        this._sampleVolume(this._upper, safeNowMs);
        this._sampleVolume(this._island, safeNowMs);
        return this._publishState();
    }

    /** Атомарный путь для render-loop: bounds → camera → стабильный snapshot. */
    syncRenderDemand(bounds: CloudFieldCameraDemandBounds, camera: Camera | null, nowMs: number) {
        this.syncBounds(bounds);
        return this.syncCamera(camera, nowMs);
    }

    private _syncVolumeBounds(volume: VolumeDemand, source: CloudFieldVolumeAabb | null) {
        if (!source) {
            volume.disable();
            return;
        }

        volume.activate();
        if (!isFiniteAabb(source)) {
            // Ошибка расчёта bounds не должна визуально удалить облака.
            volume.failOpen();
            return;
        }

        const paddingXZ = Number.isFinite(source.paddingXZ)
            ? Math.max(0, source.paddingXZ as number)
            : 0;
        const paddingY = Number.isFinite(source.paddingY)
            ? Math.max(0, source.paddingY as number)
            : 0;

        volume.boundsValid = true;
        volume.bounds.min.set(
            Math.min(source.minX, source.maxX) - paddingXZ,
            Math.min(source.minY, source.maxY) - paddingY,
            Math.min(source.minZ, source.maxZ) - paddingXZ,
        );
        volume.bounds.max.set(
            Math.max(source.minX, source.maxX) + paddingXZ,
            Math.max(source.minY, source.maxY) + paddingY,
            Math.max(source.minZ, source.maxZ) + paddingXZ,
        );
    }

    private _sampleFailOpen(volume: VolumeDemand, nowMs: number) {
        if (!volume.active) return;
        volume.sample(true, nowMs);
    }

    private _sampleVolume(volume: VolumeDemand, nowMs: number) {
        if (!volume.active) return;
        if (!volume.boundsValid) {
            volume.sample(true, nowMs);
            return;
        }

        // Явная camera-inside проверка нужна для толстого cloud slab: near plane
        // может уже лежать за одной из граней, хотя камера находится в объёме.
        const visible = volume.bounds.containsPoint(this._cameraPosition)
            || this._frustum.intersectsBox(volume.bounds);
        volume.sample(visible, nowMs);
    }

    private _publishState() {
        const state = this.state;
        state.upperActive = this._upper.active;
        state.islandActive = this._island.active;
        state.upperBoundsValid = this._upper.boundsValid;
        state.islandBoundsValid = this._island.boundsValid;
        state.upperFrustumVisible = this._upper.frustumVisible;
        state.islandFrustumVisible = this._island.frustumVisible;
        state.renderUpper = this._upper.active && this._upper.render;
        state.renderIsland = this._island.active && this._island.render;
        state.renderClouds = state.renderUpper || state.renderIsland;
        state.skipCloudMarch = !state.renderClouds;
        return state;
    }
}
