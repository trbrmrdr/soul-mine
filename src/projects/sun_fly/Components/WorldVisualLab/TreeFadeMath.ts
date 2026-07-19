import type { TreeFadeCurve } from "./WorldVisualLabConfig";

/**
 * Единственная точка применения tree fade curve к линейной фазе 0..1.
 * Её используют наземный TreeChunkLodRenderer, IslandTreeRenderer и read-only
 * WorldLayerSnapshot-проекция: presenceRender совпадает с фактическим визуальным
 * scale, а curve не применяется повторно ниже по цепочке.
 */
export function applyTreeFadeCurve(value: number, curve: TreeFadeCurve) {
    const t = Math.max(0, Math.min(1, value));
    if (curve === "linear") return t;
    if (curve === "smoothstep") return t * t * (3 - 2 * t);
    return t * t * t * (t * (t * 6 - 15) + 10);
}
