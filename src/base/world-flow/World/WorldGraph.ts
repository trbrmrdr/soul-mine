import * as THREE from "three";
import {
    normalizeQuaternion,
    WorldFlowDomain,
    WorldFlowRegionId,
    WorldFlowTargetAnchorId,
    WorldFlowTransitionId,
    WorldFlowWorldAddress,
} from "../Core/WorldFlowTypes";

const EMPTY_TRANSITIONS: ReadonlyArray<WorldFlowTransitionEdge> = Object.freeze([]);
const DIRECTION_EPSILON_SQ = 0.000000000001;

export class WorldFlowRegionNode {
    readonly id: WorldFlowRegionId;
    domain: WorldFlowDomain;
    enabled = true;
    readonly position = new THREE.Vector3();
    readonly orientation = new THREE.Quaternion();

    private readonly _inverseOrientation = new THREE.Quaternion();

    constructor(id: WorldFlowRegionId, domain: WorldFlowDomain) {
        requireId("region", id);
        this.id = id;
        this.domain = domain;
    }

    setTransform(position: THREE.Vector3, orientation: THREE.Quaternion) {
        this.position.copy(position);
        this.orientation.copy(orientation);
        normalizeQuaternion(this.orientation);
        return this;
    }

    copyLocalPositionToWorld(localPosition: THREE.Vector3, target: THREE.Vector3) {
        return target.copy(localPosition).applyQuaternion(this.orientation).add(this.position);
    }

    copyWorldPositionToLocal(worldPosition: THREE.Vector3, target: THREE.Vector3) {
        this._inverseOrientation.copy(this.orientation).invert();
        return target.copy(worldPosition).sub(this.position).applyQuaternion(this._inverseOrientation);
    }

    copyLocalDirectionToWorld(localDirection: THREE.Vector3, target: THREE.Vector3) {
        return target.copy(localDirection).applyQuaternion(this.orientation).normalize();
    }

    copyWorldDirectionToLocal(worldDirection: THREE.Vector3, target: THREE.Vector3) {
        this._inverseOrientation.copy(this.orientation).invert();
        return target.copy(worldDirection).applyQuaternion(this._inverseOrientation).normalize();
    }

    copyLocalOrientationToWorld(localOrientation: THREE.Quaternion, target: THREE.Quaternion) {
        target.copy(this.orientation).multiply(localOrientation);
        return normalizeQuaternion(target);
    }

    copyWorldOrientationToLocal(worldOrientation: THREE.Quaternion, target: THREE.Quaternion) {
        this._inverseOrientation.copy(this.orientation).invert();
        target.copy(this._inverseOrientation).multiply(worldOrientation);
        return normalizeQuaternion(target);
    }
}

export class WorldFlowTargetAnchor {
    readonly id: WorldFlowTargetAnchorId;
    readonly regionId: WorldFlowRegionId;
    kind: string;
    enabled = true;
    captureRadius = 0;
    readonly localPosition = new THREE.Vector3();
    readonly localOrientation = new THREE.Quaternion();
    readonly localApproachDirection = new THREE.Vector3(0, 0, 1);

    constructor(id: WorldFlowTargetAnchorId, regionId: WorldFlowRegionId, kind = "target") {
        requireId("target anchor", id);
        requireId("target anchor region", regionId);
        this.id = id;
        this.regionId = regionId;
        this.kind = kind;
    }

    setLocalPose(position: THREE.Vector3, orientation: THREE.Quaternion) {
        this.localPosition.copy(position);
        this.localOrientation.copy(orientation);
        normalizeQuaternion(this.localOrientation);
        return this;
    }

    setApproach(localDirection: THREE.Vector3, captureRadius = this.captureRadius) {
        this.localApproachDirection.copy(localDirection);
        if (
            !isFiniteVector(this.localApproachDirection)
            || this.localApproachDirection.lengthSq() <= DIRECTION_EPSILON_SQ
        ) {
            this.localApproachDirection.set(0, 0, 1);
        } else {
            this.localApproachDirection.normalize();
        }
        this.captureRadius = Math.max(0, finiteOrZero(captureRadius));
        return this;
    }

    copyAddressTo(target: WorldFlowWorldAddress) {
        target.reset();
        target.regionId = this.regionId;
        target.anchorId = this.id;
        target.localPosition.copy(this.localPosition);
        target.localOrientation.copy(this.localOrientation);
        return target;
    }
}

export class WorldFlowTransitionEdge {
    readonly id: WorldFlowTransitionId;
    readonly fromRegionId: WorldFlowRegionId;
    readonly toRegionId: WorldFlowRegionId;
    readonly departureAnchorId: WorldFlowTargetAnchorId;
    readonly arrivalAnchorId: WorldFlowTargetAnchorId;
    enabled = true;

    constructor(
        id: WorldFlowTransitionId,
        fromRegionId: WorldFlowRegionId,
        toRegionId: WorldFlowRegionId,
        departureAnchorId: WorldFlowTargetAnchorId = "",
        arrivalAnchorId: WorldFlowTargetAnchorId = "",
    ) {
        requireId("transition", id);
        requireId("transition source", fromRegionId);
        requireId("transition target", toRegionId);
        this.id = id;
        this.fromRegionId = fromRegionId;
        this.toRegionId = toRegionId;
        this.departureAnchorId = departureAnchorId;
        this.arrivalAnchorId = arrivalAnchorId;
    }
}

/**
 * Топология мира и преобразования region-local ↔ world. Изменение topology
 * выполняется редактором/генератором, а resolve-методы не создают объектов.
 */
export class WorldFlowWorldGraph {
    private readonly _regions = new Map<WorldFlowRegionId, WorldFlowRegionNode>();
    private readonly _transitions = new Map<WorldFlowTransitionId, WorldFlowTransitionEdge>();
    private readonly _anchors = new Map<WorldFlowTargetAnchorId, WorldFlowTargetAnchor>();
    private readonly _outgoing = new Map<WorldFlowRegionId, WorldFlowTransitionEdge[]>();

    addRegion(region: WorldFlowRegionNode) {
        if (this._regions.has(region.id)) {
            throw new Error(`WorldFlowWorldGraph: duplicate region: ${region.id}`);
        }
        this._regions.set(region.id, region);
        this._outgoing.set(region.id, []);
        return region;
    }

    addTargetAnchor(anchor: WorldFlowTargetAnchor) {
        if (this._anchors.has(anchor.id)) {
            throw new Error(`WorldFlowWorldGraph: duplicate target anchor: ${anchor.id}`);
        }
        if (!this._regions.has(anchor.regionId)) {
            throw new Error(`WorldFlowWorldGraph: missing anchor region: ${anchor.regionId}`);
        }
        this._anchors.set(anchor.id, anchor);
        return anchor;
    }

    addTransition(transition: WorldFlowTransitionEdge) {
        if (this._transitions.has(transition.id)) {
            throw new Error(`WorldFlowWorldGraph: duplicate transition: ${transition.id}`);
        }
        if (!this._regions.has(transition.fromRegionId)) {
            throw new Error(`WorldFlowWorldGraph: missing source region: ${transition.fromRegionId}`);
        }
        if (!this._regions.has(transition.toRegionId)) {
            throw new Error(`WorldFlowWorldGraph: missing target region: ${transition.toRegionId}`);
        }
        this._validateTransitionAnchor(
            transition.departureAnchorId,
            transition.fromRegionId,
            "departure",
        );
        this._validateTransitionAnchor(
            transition.arrivalAnchorId,
            transition.toRegionId,
            "arrival",
        );
        this._transitions.set(transition.id, transition);
        const outgoing = this._outgoing.get(transition.fromRegionId);
        if (!outgoing) throw new Error("WorldFlowWorldGraph: source adjacency is missing");
        outgoing.push(transition);
        return transition;
    }

    getRegion(id: WorldFlowRegionId) {
        return this._regions.get(id) ?? null;
    }

    getTargetAnchor(id: WorldFlowTargetAnchorId) {
        return this._anchors.get(id) ?? null;
    }

    getTransition(id: WorldFlowTransitionId) {
        return this._transitions.get(id) ?? null;
    }

    getOutgoing(regionId: WorldFlowRegionId): ReadonlyArray<WorldFlowTransitionEdge> {
        return this._outgoing.get(regionId) ?? EMPTY_TRANSITIONS;
    }

    findTransition(fromRegionId: WorldFlowRegionId, toRegionId: WorldFlowRegionId) {
        const outgoing = this._outgoing.get(fromRegionId);
        if (!outgoing) return null;
        for (let index = 0; index < outgoing.length; index += 1) {
            const edge = outgoing[index];
            if (edge.toRegionId === toRegionId) return edge;
        }
        return null;
    }

    resolveAddress(
        address: Readonly<WorldFlowWorldAddress>,
        worldPosition: THREE.Vector3,
        worldOrientation?: THREE.Quaternion,
    ) {
        const region = this._regions.get(address.regionId);
        if (!region) return false;
        region.copyLocalPositionToWorld(address.localPosition, worldPosition);
        if (worldOrientation) {
            region.copyLocalOrientationToWorld(address.localOrientation, worldOrientation);
        }
        return true;
    }

    captureAddress(
        regionId: WorldFlowRegionId,
        worldPosition: THREE.Vector3,
        worldOrientation: THREE.Quaternion | null,
        target: WorldFlowWorldAddress,
    ) {
        const region = this._regions.get(regionId);
        if (!region) return false;
        target.reset();
        target.regionId = regionId;
        region.copyWorldPositionToLocal(worldPosition, target.localPosition);
        if (worldOrientation) {
            region.copyWorldOrientationToLocal(worldOrientation, target.localOrientation);
        }
        return true;
    }

    resolveTargetAnchor(
        anchorId: WorldFlowTargetAnchorId,
        worldPosition: THREE.Vector3,
        worldOrientation?: THREE.Quaternion,
        worldApproachDirection?: THREE.Vector3,
    ) {
        const anchor = this._anchors.get(anchorId);
        if (!anchor) return false;
        const region = this._regions.get(anchor.regionId);
        if (!region) return false;
        region.copyLocalPositionToWorld(anchor.localPosition, worldPosition);
        if (worldOrientation) {
            region.copyLocalOrientationToWorld(anchor.localOrientation, worldOrientation);
        }
        if (worldApproachDirection) {
            region.copyLocalDirectionToWorld(anchor.localApproachDirection, worldApproachDirection);
        }
        return true;
    }

    removeTransition(id: WorldFlowTransitionId) {
        const transition = this._transitions.get(id);
        if (!transition) return false;
        const outgoing = this._outgoing.get(transition.fromRegionId);
        if (outgoing) {
            const index = outgoing.indexOf(transition);
            if (index >= 0) outgoing.splice(index, 1);
        }
        this._transitions.delete(id);
        return true;
    }

    /** Не удаляет anchor, пока его использует хотя бы один transition. */
    removeTargetAnchor(id: WorldFlowTargetAnchorId) {
        if (!this._anchors.has(id)) return false;
        for (const transition of this._transitions.values()) {
            if (transition.departureAnchorId === id || transition.arrivalAnchorId === id) return false;
        }
        this._anchors.delete(id);
        return true;
    }

    /** Не удаляет region с anchor или входящими/исходящими transition. */
    removeRegion(id: WorldFlowRegionId) {
        if (!this._regions.has(id)) return false;
        if ((this._outgoing.get(id)?.length ?? 0) > 0) return false;
        for (const transition of this._transitions.values()) {
            if (transition.toRegionId === id) return false;
        }
        for (const anchor of this._anchors.values()) {
            if (anchor.regionId === id) return false;
        }
        this._outgoing.delete(id);
        this._regions.delete(id);
        return true;
    }

    clear() {
        this._transitions.clear();
        this._anchors.clear();
        this._outgoing.clear();
        this._regions.clear();
    }

    private _validateTransitionAnchor(
        anchorId: WorldFlowTargetAnchorId,
        expectedRegionId: WorldFlowRegionId,
        role: string,
    ) {
        if (!anchorId) return;
        const anchor = this._anchors.get(anchorId);
        if (!anchor) {
            throw new Error(`WorldFlowWorldGraph: missing ${role} anchor: ${anchorId}`);
        }
        if (anchor.regionId !== expectedRegionId) {
            throw new Error(
                `WorldFlowWorldGraph: ${role} anchor ${anchorId} belongs to ${anchor.regionId}, expected ${expectedRegionId}`,
            );
        }
    }
}

function requireId(label: string, id: string) {
    if (!id || id.trim().length === 0) {
        throw new Error(`WorldFlowWorldGraph: ${label} id is required`);
    }
}

function finiteOrZero(value: number) {
    return Number.isFinite(value) ? value : 0;
}

function isFiniteVector(value: THREE.Vector3) {
    return Number.isFinite(value.x) && Number.isFinite(value.y) && Number.isFinite(value.z);
}
