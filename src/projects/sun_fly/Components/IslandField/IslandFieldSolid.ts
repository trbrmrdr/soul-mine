import { Vector3 } from "three";

import {
    sampleIslandFieldSurface,
    type IslandFieldRecordShape,
    type IslandFieldSurfaceSample,
} from "./IslandFieldGenerator";

export type IslandFieldBoundaryRegion = "top" | "side" | "bottom";

export interface IslandFieldSolidSample {
    hit: boolean;
    phi: number;
    boundaryPoint: Vector3;
    normal: Vector3;
    region: IslandFieldBoundaryRegion;
    recordKey: string | null;
}

export interface IslandFieldSolidSource {
    sampleSolidWorld(position: Vector3, out: IslandFieldSolidSample): boolean;
}

export function createIslandFieldSolidSample(): IslandFieldSolidSample {
    return {
        hit: false,
        phi: Number.POSITIVE_INFINITY,
        boundaryPoint: new Vector3(),
        normal: new Vector3(0, 1, 0),
        region: "top",
        recordKey: null,
    };
}

const center: IslandFieldSurfaceSample = {
    radial: 0,
    inside: false,
    top: 0,
    bottom: 0,
    sideDistance: 0,
};
const xMinus = { ...center };
const xPlus = { ...center };
const zMinus = { ...center };
const zPlus = { ...center };
const topNormal = new Vector3();
const bottomNormal = new Vector3();
const sideNormal = new Vector3();

/**
 * Samples the same analytic shell as the renderer. `positionLocal` is relative
 * to the stable record anchor. The returned phi is Euclidean-like: positive
 * outside, zero on the expanded boundary and negative inside the solid.
 */
export function sampleIslandFieldRecordSolid(
    positionLocal: Vector3,
    shape: IslandFieldRecordShape,
    cellSize: number,
    clearance: number,
    out: IslandFieldSolidSample,
) {
    const safeCellSize = Math.max(0.01, Number(cellSize) || 1);
    const epsilon = Math.max(0.002, safeCellSize * 0.0125);
    const x = positionLocal.x;
    const z = positionLocal.z;
    sampleIslandFieldSurface(x, z, shape, safeCellSize, center);
    sampleIslandFieldSurface(x - epsilon, z, shape, safeCellSize, xMinus);
    sampleIslandFieldSurface(x + epsilon, z, shape, safeCellSize, xPlus);
    sampleIslandFieldSurface(x, z - epsilon, shape, safeCellSize, zMinus);
    sampleIslandFieldSurface(x, z + epsilon, shape, safeCellSize, zPlus);

    const invSpan = 1 / (epsilon * 2);
    const topDx = (xPlus.top - xMinus.top) * invSpan;
    const topDz = (zPlus.top - zMinus.top) * invSpan;
    topNormal.set(-topDx, 1, -topDz);
    const topGradientLength = Math.max(0.000001, topNormal.length());
    topNormal.multiplyScalar(1 / topGradientLength);

    const bottomDx = (xPlus.bottom - xMinus.bottom) * invSpan;
    const bottomDz = (zPlus.bottom - zMinus.bottom) * invSpan;
    bottomNormal.set(bottomDx, -1, bottomDz);
    const bottomGradientLength = Math.max(0.000001, bottomNormal.length());
    bottomNormal.multiplyScalar(1 / bottomGradientLength);

    const sideDx = (xPlus.sideDistance - xMinus.sideDistance) * invSpan;
    const sideDz = (zPlus.sideDistance - zMinus.sideDistance) * invSpan;
    sideNormal.set(sideDx, 0, sideDz);
    const sideGradientLength = Math.max(0.000001, sideNormal.length());
    sideNormal.multiplyScalar(1 / sideGradientLength);

    const safeClearance = Math.max(0, Number(clearance) || 0);
    const topPhi = (positionLocal.y - center.top) / topGradientLength - safeClearance;
    const bottomPhi = (center.bottom - positionLocal.y) / bottomGradientLength - safeClearance;
    const sidePhi = center.sideDistance / sideGradientLength - safeClearance;

    let phi = topPhi;
    let region: IslandFieldBoundaryRegion = "top";
    let normal = topNormal;
    if (sidePhi > phi) {
        phi = sidePhi;
        region = "side";
        normal = sideNormal;
    }
    if (bottomPhi > phi) {
        phi = bottomPhi;
        region = "bottom";
        normal = bottomNormal;
    }

    out.hit = true;
    out.phi = phi;
    out.normal.copy(normal);
    out.boundaryPoint.copy(positionLocal).addScaledVector(out.normal, -phi);
    out.region = region;
    return out;
}

