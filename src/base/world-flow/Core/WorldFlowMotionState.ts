import * as THREE from "three";
import {
    normalizeQuaternion,
    WORLD_FLOW_DOMAIN,
    WorldFlowDomain,
    WorldFlowRegionId,
    WorldFlowWorldAddress,
} from "./WorldFlowTypes";

const FRAME_EPSILON_SQ = 0.000000000001;

/**
 * Единственный переносимый state героя. Все Vector3/Quaternion создаются один
 * раз; controller-владелец меняет их через copy/set, не заменяя ссылки.
 */
export class WorldFlowMotionState {
    readonly position = new THREE.Vector3();
    readonly velocity = new THREE.Vector3();
    readonly acceleration = new THREE.Vector3();
    readonly tangent = new THREE.Vector3(0, 0, 1);
    readonly up = new THREE.Vector3(0, 1, 0);
    readonly right = new THREE.Vector3(1, 0, 0);
    readonly orientation = new THREE.Quaternion();
    /** Угловая скорость в мировых координатах, радианы в секунду. */
    readonly angularVelocity = new THREE.Vector3();
    /** x = right/u, y = up/v, z = tangent/longitudinal offset. */
    readonly localOffset = new THREE.Vector3();
    /** Производная localOffset в той же локальной системе координат. */
    readonly localVelocity = new THREE.Vector3();
    readonly address = new WorldFlowWorldAddress();

    domain: WorldFlowDomain = WORLD_FLOW_DOMAIN.UNASSIGNED;
    regionId: WorldFlowRegionId = "";
    speed = 0;
    routeDistance = 0;
    elapsedTime = 0;

    private readonly _frameMatrix = new THREE.Matrix4();

    reset() {
        this.position.set(0, 0, 0);
        this.velocity.set(0, 0, 0);
        this.acceleration.set(0, 0, 0);
        this.tangent.set(0, 0, 1);
        this.up.set(0, 1, 0);
        this.right.set(1, 0, 0);
        this.orientation.identity();
        this.angularVelocity.set(0, 0, 0);
        this.localOffset.set(0, 0, 0);
        this.localVelocity.set(0, 0, 0);
        this.address.reset();
        this.domain = WORLD_FLOW_DOMAIN.UNASSIGNED;
        this.regionId = "";
        this.speed = 0;
        this.routeDistance = 0;
        this.elapsedTime = 0;
        return this;
    }

    copyFrom(source: Readonly<WorldFlowMotionState>) {
        this.copyKinematicsFrom(source);
        this.domain = source.domain;
        this.regionId = source.regionId;
        this.address.copyFrom(source.address);
        return this;
    }

    /** Копирует непрерывную кинематику, оставляя текущую область и адрес. */
    copyKinematicsFrom(source: Readonly<WorldFlowMotionState>) {
        this.position.copy(source.position);
        this.velocity.copy(source.velocity);
        this.acceleration.copy(source.acceleration);
        this.tangent.copy(source.tangent);
        this.up.copy(source.up);
        this.right.copy(source.right);
        this.orientation.copy(source.orientation);
        this.angularVelocity.copy(source.angularVelocity);
        this.localOffset.copy(source.localOffset);
        this.localVelocity.copy(source.localVelocity);
        this.speed = source.speed;
        this.routeDistance = source.routeDistance;
        this.elapsedTime = source.elapsedTime;
        return this;
    }

    setRegion(domain: WorldFlowDomain, regionId: WorldFlowRegionId) {
        this.domain = domain;
        this.regionId = regionId;
        this.address.regionId = regionId;
        return this;
    }

    copyAddressFrom(address: Readonly<WorldFlowWorldAddress>) {
        this.address.copyFrom(address);
        this.regionId = address.regionId;
        return this;
    }

    setFrame(tangent: THREE.Vector3, up: THREE.Vector3) {
        this.tangent.copy(tangent);
        this.up.copy(up);
        return this.orthonormalizeFrame(true);
    }

    /**
     * Исправляет frame без временных объектов. Здесь используется контракт
     * right = up × tangent, затем up восстанавливается как tangent × right.
     */
    orthonormalizeFrame(syncOrientation = true) {
        if (!isFiniteVector(this.tangent) || this.tangent.lengthSq() <= FRAME_EPSILON_SQ) {
            this.tangent.set(0, 0, 1);
        } else {
            this.tangent.normalize();
        }

        if (!isFiniteVector(this.up)) this.up.set(0, 1, 0);
        this.up.addScaledVector(this.tangent, -this.up.dot(this.tangent));
        if (this.up.lengthSq() <= FRAME_EPSILON_SQ) {
            if (Math.abs(this.tangent.y) < 0.9) this.up.set(0, 1, 0);
            else this.up.set(1, 0, 0);
            this.up.addScaledVector(this.tangent, -this.up.dot(this.tangent));
        }
        this.up.normalize();
        this.right.crossVectors(this.up, this.tangent).normalize();
        this.up.crossVectors(this.tangent, this.right).normalize();

        if (syncOrientation) {
            this._frameMatrix.makeBasis(this.right, this.up, this.tangent);
            this.orientation.setFromRotationMatrix(this._frameMatrix);
            normalizeQuaternion(this.orientation);
        }
        return this;
    }

    syncFrameFromOrientation() {
        normalizeQuaternion(this.orientation);
        this.right.set(1, 0, 0).applyQuaternion(this.orientation).normalize();
        this.up.set(0, 1, 0).applyQuaternion(this.orientation).normalize();
        this.tangent.set(0, 0, 1).applyQuaternion(this.orientation).normalize();
        return this.orthonormalizeFrame(false);
    }

    syncOrientationFromFrame() {
        return this.orthonormalizeFrame(true);
    }

    updateSpeedFromVelocity() {
        this.speed = isFiniteVector(this.velocity) ? this.velocity.length() : 0;
        return this.speed;
    }
}

export function copyWorldFlowMotionState(
    target: WorldFlowMotionState,
    source: Readonly<WorldFlowMotionState>,
) {
    return target.copyFrom(source);
}

export function resetWorldFlowMotionState(target: WorldFlowMotionState) {
    return target.reset();
}

function isFiniteVector(value: THREE.Vector3) {
    return Number.isFinite(value.x) && Number.isFinite(value.y) && Number.isFinite(value.z);
}
