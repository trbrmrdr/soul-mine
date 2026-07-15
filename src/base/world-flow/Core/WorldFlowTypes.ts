import * as THREE from "three";

export type WorldFlowRegionId = string;
export type WorldFlowTransitionId = string;
export type WorldFlowTargetAnchorId = string;
export type WorldFlowCellId = string;
export type WorldFlowDomain = string;

export const WORLD_FLOW_DOMAIN = Object.freeze({
    UNASSIGNED: "unassigned",
    SURFACE: "surface",
    TRANSFER: "transfer",
    SPACE: "space",
});

/**
 * Стабильный адрес внутри локальной системы координат региона. cellId и
 * anchorId являются семантическими ссылками; local pose всегда остаётся
 * непосредственно region-local и поэтому не зависит от смены world transform.
 */
export class WorldFlowWorldAddress {
    regionId: WorldFlowRegionId = "";
    cellId: WorldFlowCellId = "";
    anchorId: WorldFlowTargetAnchorId = "";
    cellX = 0;
    cellY = 0;
    cellZ = 0;
    readonly localPosition = new THREE.Vector3();
    readonly localOrientation = new THREE.Quaternion();

    reset() {
        this.regionId = "";
        this.cellId = "";
        this.anchorId = "";
        this.cellX = 0;
        this.cellY = 0;
        this.cellZ = 0;
        this.localPosition.set(0, 0, 0);
        this.localOrientation.identity();
        return this;
    }

    setRegion(regionId: WorldFlowRegionId) {
        this.regionId = regionId;
        return this;
    }

    setCell(cellId: WorldFlowCellId, cellX = 0, cellY = 0, cellZ = 0) {
        this.cellId = cellId;
        this.cellX = finiteOrZero(cellX);
        this.cellY = finiteOrZero(cellY);
        this.cellZ = finiteOrZero(cellZ);
        return this;
    }

    setAnchor(anchorId: WorldFlowTargetAnchorId) {
        this.anchorId = anchorId;
        return this;
    }

    setLocalPose(position: THREE.Vector3, orientation?: THREE.Quaternion) {
        this.localPosition.copy(position);
        if (orientation) this.localOrientation.copy(orientation);
        else this.localOrientation.identity();
        normalizeQuaternion(this.localOrientation);
        return this;
    }

    copyFrom(source: Readonly<WorldFlowWorldAddress>) {
        this.regionId = source.regionId;
        this.cellId = source.cellId;
        this.anchorId = source.anchorId;
        this.cellX = source.cellX;
        this.cellY = source.cellY;
        this.cellZ = source.cellZ;
        this.localPosition.copy(source.localPosition);
        this.localOrientation.copy(source.localOrientation);
        return this;
    }

    equals(other: Readonly<WorldFlowWorldAddress>, epsilon = 0) {
        if (
            this.regionId !== other.regionId
            || this.cellId !== other.cellId
            || this.anchorId !== other.anchorId
            || this.cellX !== other.cellX
            || this.cellY !== other.cellY
            || this.cellZ !== other.cellZ
        ) {
            return false;
        }
        if (epsilon <= 0) {
            return this.localPosition.equals(other.localPosition)
                && this.localOrientation.equals(other.localOrientation);
        }
        const positionDistanceSq = this.localPosition.distanceToSquared(other.localPosition);
        const orientationDot = Math.abs(this.localOrientation.dot(other.localOrientation));
        return positionDistanceSq <= epsilon * epsilon && 1 - orientationDot <= epsilon;
    }

    isValid() {
        return this.regionId.length > 0;
    }
}

export function copyWorldFlowWorldAddress(
    target: WorldFlowWorldAddress,
    source: Readonly<WorldFlowWorldAddress>,
) {
    return target.copyFrom(source);
}

export function resetWorldFlowWorldAddress(target: WorldFlowWorldAddress) {
    return target.reset();
}

export function normalizeQuaternion(target: THREE.Quaternion) {
    const lengthSq = target.lengthSq();
    if (
        !Number.isFinite(lengthSq)
        || lengthSq <= 0.000000000001
    ) {
        return target.identity();
    }
    return target.normalize();
}

function finiteOrZero(value: number) {
    return Number.isFinite(value) ? value : 0;
}
