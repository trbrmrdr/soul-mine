import type { TreeAssetTier } from "./TreeAssetRegistry";
import type { TreeSurfaceVerticalLodConfig } from "./WorldVisualLabConfig";

export type SurfaceVerticalLod = "near" | "fit" | "far" | "off";

export type TreeHorizontalLodBand = TreeAssetTier | "preload";

const SURFACE_VERTICAL_LODS: readonly SurfaceVerticalLod[] = ["near", "fit", "far", "off"];
const TIER_RANK: Record<TreeAssetTier, number> = { near: 0, mid: 1, far: 2 };

const smootherstep01 = (value: number) => {
    const t = Math.max(0, Math.min(1, Number(value) || 0));
    return t * t * t * (t * (t * 6 - 15) + 10);
};

const lodBoundaryAfter = (index: number, config: TreeSurfaceVerticalLodConfig) => {
    if (index === 0) return config.near_end_cells;
    if (index === 1) return config.fit_end_cells;
    return config.far_end_cells;
};

/** Стабильный вертикальный tier с мёртвой зоной Шмитта у каждой границы. */
export function resolveSurfaceVerticalLod(
    distanceCells: number,
    previous: SurfaceVerticalLod,
    config: TreeSurfaceVerticalLodConfig,
): SurfaceVerticalLod {
    const distance = Math.max(0, Math.abs(Number(distanceCells) || 0));
    const hysteresis = Math.max(0, Number(config.hysteresis_cells) || 0);
    let index = Math.max(0, SURFACE_VERTICAL_LODS.indexOf(previous));

    while (index < SURFACE_VERTICAL_LODS.length - 1
        && distance > lodBoundaryAfter(index, config) + hysteresis) {
        index += 1;
    }
    while (index > 0 && distance < lodBoundaryAfter(index - 1, config) - hysteresis) {
        index -= 1;
    }
    return SURFACE_VERTICAL_LODS[index];
}

export function computeSurfaceRepresentationWeight(
    distanceCells: number,
    config: TreeSurfaceVerticalLodConfig,
) {
    const distance = Math.max(0, Math.abs(Number(distanceCells) || 0));
    const span = Math.max(0.0001, config.far_end_cells - config.fit_end_cells);
    return 1 - smootherstep01((distance - config.fit_end_cells) / span);
}

/**
 * Trees are a surface shell: vertical flight changes representation quality,
 * never the XZ retained identity or chunk address.
 */
export function resolveTreeEffectiveAssetTier(
    horizontal: TreeHorizontalLodBand,
    vertical: SurfaceVerticalLod,
): TreeAssetTier {
    const horizontalTier: TreeAssetTier = horizontal === "preload" ? "far" : horizontal;
    const verticalTier: TreeAssetTier = vertical === "near"
        ? "near"
        : vertical === "fit" ? "mid" : "far";
    return TIER_RANK[verticalTier] > TIER_RANK[horizontalTier]
        ? verticalTier
        : horizontalTier;
}
