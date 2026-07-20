import type { TreeAssetTier } from "./TreeAssetRegistry";
import {
    computeSurfaceRepresentationWeight,
    resolveSurfaceVerticalLod,
    type SurfaceVerticalLod,
} from "../WorldField/SurfaceVerticalLodPolicy";

// Каноническая вертикальная политика переехала в общий
// WorldField/SurfaceVerticalLodPolicy (один контракт на все surface-owners);
// Trees остаётся первым потребителем и реэкспортирует её для своих модулей.
export { computeSurfaceRepresentationWeight, resolveSurfaceVerticalLod };
export type { SurfaceVerticalLod };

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
