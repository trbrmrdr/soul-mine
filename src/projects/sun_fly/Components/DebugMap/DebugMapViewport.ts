export type DebugMapFollowTarget = "hero" | "camera" | "world" | "free";

export const DEBUG_MAP_ZOOM_MIN = 0.25;
export const DEBUG_MAP_ZOOM_MAX = 64;
export const DEBUG_MAP_ZOOM_STEP_FACTOR = Math.SQRT2;
export const DEBUG_MAP_CACHE_OVERSCAN = 1.4;

export type DebugMapPoint = {
    x: number;
    z: number;
};

export type DebugMapViewportSnapshot = {
    centerFieldX: number;
    centerFieldZ: number;
    worldSize: number;
};

export type DebugMapViewportCrop = {
    sx: number;
    sy: number;
    sourceSize: number;
};

export function clampDebugMapZoom(value: number) {
    const zoom = Number(value);
    if (!Number.isFinite(zoom)) return 1;
    return Math.max(DEBUG_MAP_ZOOM_MIN, Math.min(DEBUG_MAP_ZOOM_MAX, zoom));
}

export function debugMapZoomToSlider(
    zoom: number,
    min = DEBUG_MAP_ZOOM_MIN,
    max = DEBUG_MAP_ZOOM_MAX,
) {
    const safeMin = Math.max(0.000001, Number(min) || DEBUG_MAP_ZOOM_MIN);
    const safeMax = Math.max(safeMin, Number(max) || DEBUG_MAP_ZOOM_MAX);
    if (safeMax <= safeMin) return 0;
    const safeZoom = Math.max(safeMin, Math.min(safeMax, Number(zoom) || 1));
    return Math.log(safeZoom / safeMin) / Math.log(safeMax / safeMin);
}

export function debugMapSliderToZoom(
    slider: number,
    min = DEBUG_MAP_ZOOM_MIN,
    max = DEBUG_MAP_ZOOM_MAX,
) {
    const safeMin = Math.max(0.000001, Number(min) || DEBUG_MAP_ZOOM_MIN);
    const safeMax = Math.max(safeMin, Number(max) || DEBUG_MAP_ZOOM_MAX);
    const t = Math.max(0, Math.min(1, Number(slider) || 0));
    return clampDebugMapZoom(safeMin * Math.pow(safeMax / safeMin, t));
}

export function resolveDebugMapWorldSize(
    baseWorldSize: number,
    zoom: number,
    chunkSize: number,
    minimumWorldSize?: number,
) {
    const safeChunkSize = Math.max(0.0001, Number(chunkSize) || 1);
    const safeBase = Math.max(safeChunkSize, Number(baseWorldSize) || safeChunkSize);
    const safeMinimum = minimumWorldSize == null
        ? safeChunkSize * 0.5
        : Math.max(safeChunkSize * 0.05, Number(minimumWorldSize) || 0);
    return Math.max(safeMinimum, safeBase / clampDebugMapZoom(zoom));
}

export function debugMapScreenDeltaToField(
    deltaX: number,
    deltaY: number,
    pixelSize: number,
    worldSize: number,
) {
    const safePixels = Math.max(1, Number(pixelSize) || 1);
    const worldPerPixel = Math.max(0.000001, Number(worldSize) || 1) / safePixels;
    return {
        x: (Number(deltaX) || 0) * worldPerPixel,
        z: -(Number(deltaY) || 0) * worldPerPixel,
    };
}

export function advanceDebugMapCenter(input: {
    current: DebugMapPoint;
    target: DebugMapPoint;
    worldSize: number;
    delta: number;
    initialized: boolean;
    deadZoneShare?: number;
    followTime?: number;
}) {
    const targetX = Number(input.target.x) || 0;
    const targetZ = Number(input.target.z) || 0;
    if (!input.initialized) return { x: targetX, z: targetZ };

    const currentX = Number(input.current.x) || 0;
    const currentZ = Number(input.current.z) || 0;
    const dx = targetX - currentX;
    const dz = targetZ - currentZ;
    const distance = Math.hypot(dx, dz);
    const deadZone = Math.max(0, input.worldSize) * Math.max(0, input.deadZoneShare ?? 0.06);
    if (distance <= deadZone || distance <= 0.000001) return { x: currentX, z: currentZ };

    const desiredDistance = distance - deadZone;
    const desiredX = currentX + dx / distance * desiredDistance;
    const desiredZ = currentZ + dz / distance * desiredDistance;
    const delta = Math.max(0, Math.min(0.25, Number(input.delta) || 0));
    const followTime = Math.max(0.001, Number(input.followTime) || 0.16);
    const blend = 1 - Math.exp(-delta / followTime);
    return {
        x: currentX + (desiredX - currentX) * blend,
        z: currentZ + (desiredZ - currentZ) * blend,
    };
}

export function resolveDebugMapViewportCrop(
    cache: DebugMapViewportSnapshot,
    viewport: DebugMapViewportSnapshot,
    cachePixelSize: number,
): DebugMapViewportCrop {
    const cacheWorldSize = Math.max(0.0001, cache.worldSize);
    const pixelSize = Math.max(1, cachePixelSize);
    const viewportWorldSize = Math.max(0.0001, viewport.worldSize);
    const sourceSize = viewportWorldSize / cacheWorldSize * pixelSize;
    const leftField = viewport.centerFieldX - viewportWorldSize * 0.5;
    const topField = viewport.centerFieldZ + viewportWorldSize * 0.5;
    return {
        sx: (leftField - (cache.centerFieldX - cacheWorldSize * 0.5)) / cacheWorldSize * pixelSize,
        sy: (cache.centerFieldZ + cacheWorldSize * 0.5 - topField) / cacheWorldSize * pixelSize,
        sourceSize,
    };
}

export function isDebugMapViewportInsideCache(
    cache: DebugMapViewportSnapshot,
    viewport: DebugMapViewportSnapshot,
) {
    const cacheHalf = Math.max(0, cache.worldSize) * 0.5;
    const viewportHalf = Math.max(0, viewport.worldSize) * 0.5;
    return Math.abs(viewport.centerFieldX - cache.centerFieldX) + viewportHalf <= cacheHalf
        && Math.abs(viewport.centerFieldZ - cache.centerFieldZ) + viewportHalf <= cacheHalf;
}
