import type { Vector3 } from "three";

/**
 * Shared ground/surface-owner frame: ProductionFocus chooses XZ, while Y
 * remains the stable Morph owner origin. A missing focus preserves the full
 * owner transform used by neutral/lab fallbacks.
 */
export function resolveMorphSurfaceAnchor(
    out: Vector3,
    productionLocal: Readonly<Vector3> | null | undefined,
    ownerPosition: Readonly<Vector3>,
) {
    if (!productionLocal) return out.copy(ownerPosition);
    return out.set(productionLocal.x, ownerPosition.y, productionLocal.z);
}
