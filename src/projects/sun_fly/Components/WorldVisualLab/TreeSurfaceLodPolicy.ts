import type { SurfaceVerticalLod } from "../WorldTransition/WorldTransitionTypes";
import type { TreeAssetTier } from "./TreeAssetRegistry";

export type TreeHorizontalLodBand = TreeAssetTier | "preload";

const TIER_RANK: Record<TreeAssetTier, number> = { near: 0, mid: 1, far: 2 };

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
