import type { Camera, OrthographicCamera, PerspectiveCamera } from "three";

export type DebugScreenScaleOptions = {
    referenceDistance?: number;
    referenceFovDeg?: number;
    referenceOrthoHeight?: number;
    min?: number;
    max?: number;
};

/**
 * World-размер debug-примитива → приблизительно стабильный экранный размер.
 * Физические данные не масштабируются: коэффициент применяется только
 * renderer-ом к толщине, точкам и UI-gauges.
 */
export function computeDebugScreenScale(
    camera: Camera,
    distance: number,
    options: DebugScreenScaleOptions = {},
) {
    const min = Math.max(0.001, Number(options.min) || 1);
    const max = Math.max(min, Number(options.max) || 48);
    const referenceDistance = Math.max(0.001, Number(options.referenceDistance) || 2.5);
    const safeDistance = Math.max(0, Number(distance) || 0);
    let scale = safeDistance / referenceDistance;

    if ((camera as PerspectiveCamera).isPerspectiveCamera) {
        const perspective = camera as PerspectiveCamera;
        const referenceFov = Math.max(1, Number(options.referenceFovDeg) || 50);
        const effectiveFov = typeof perspective.getEffectiveFOV === "function"
            ? perspective.getEffectiveFOV()
            : perspective.fov;
        const fovK = Math.tan(Math.max(0.001, effectiveFov) * Math.PI / 360)
            / Math.tan(referenceFov * Math.PI / 360);
        scale *= fovK;
    } else if ((camera as OrthographicCamera).isOrthographicCamera) {
        const orthographic = camera as OrthographicCamera;
        const viewHeight = Math.abs(orthographic.top - orthographic.bottom)
            / Math.max(0.001, orthographic.zoom);
        scale = viewHeight / Math.max(
            0.001,
            Number(options.referenceOrthoHeight) || 2,
        );
    }

    return Math.max(min, Math.min(max, scale));
}
