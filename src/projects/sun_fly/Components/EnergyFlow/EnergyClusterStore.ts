import type { Vector3 } from "three";

import type { EnergyFlowGrassTarget } from "./EnergyFlowPorts";
import {
    ENERGY_CLUSTER_STATE_COUNT,
    EnergyClusterState,
    hashEnergyClusterId,
    type EnergyBladeFlowDirection,
} from "./EnergyFlowTypes";

const FLOW_TIP_TO_ROOT = 0;
const FLOW_ROOT_TO_TIP = 1;
const FLOW_MEET = 2;

function encodeBladeFlow(flow: EnergyBladeFlowDirection) {
    return flow === "root_to_tip" ? FLOW_ROOT_TO_TIP : flow === "meet" ? FLOW_MEET : FLOW_TIP_TO_ROOT;
}

export function decodeBladeFlow(value: number): EnergyBladeFlowDirection {
    return value === FLOW_ROOT_TO_TIP ? "root_to_tip" : value === FLOW_MEET ? "meet" : "tip_to_root";
}

/**
 * Structure-of-arrays storage логических скоплений. Ни одна запись не является
 * JS-объектом; capacity выделяется один раз и меняется только через applyConfig.
 */
export class EnergyClusterStore {
    readonly capacity: number;
    readonly state: Uint8Array;
    readonly stateCounts = new Uint16Array(ENERGY_CLUSTER_STATE_COUNT);
    readonly stateStartedAt: Float64Array;
    readonly nextAttemptAt: Float64Array;
    readonly sourceChunkX: Int32Array;
    readonly sourceChunkZ: Int32Array;
    readonly idHash: Uint32Array;
    readonly sourceX: Float32Array;
    readonly sourceY: Float32Array;
    readonly sourceZ: Float32Array;
    readonly targetX: Float32Array;
    readonly targetY: Float32Array;
    readonly targetZ: Float32Array;
    readonly targetRootX: Float32Array;
    readonly targetRootY: Float32Array;
    readonly targetRootZ: Float32Array;
    readonly targetTipX: Float32Array;
    readonly targetTipY: Float32Array;
    readonly targetTipZ: Float32Array;
    readonly hasTarget: Uint8Array;
    readonly targetChunkX: Int32Array;
    readonly targetChunkZ: Int32Array;
    readonly targetCandidateIndex: Int32Array;
    readonly targetTopologyRevision: Int32Array;
    readonly transferDurationSeconds: Float32Array;
    readonly routeDurationSeconds: Float32Array;
    readonly bladeFlow: Uint8Array;
    readonly meetAt: Float32Array;
    readonly energy: Float32Array;
    activeCount = 0;

    constructor(capacity: number) {
        this.capacity = capacity;
        this.state = new Uint8Array(capacity);
        this.stateStartedAt = new Float64Array(capacity);
        this.nextAttemptAt = new Float64Array(capacity);
        this.sourceChunkX = new Int32Array(capacity);
        this.sourceChunkZ = new Int32Array(capacity);
        this.idHash = new Uint32Array(capacity);
        this.sourceX = new Float32Array(capacity);
        this.sourceY = new Float32Array(capacity);
        this.sourceZ = new Float32Array(capacity);
        this.targetX = new Float32Array(capacity);
        this.targetY = new Float32Array(capacity);
        this.targetZ = new Float32Array(capacity);
        this.targetRootX = new Float32Array(capacity);
        this.targetRootY = new Float32Array(capacity);
        this.targetRootZ = new Float32Array(capacity);
        this.targetTipX = new Float32Array(capacity);
        this.targetTipY = new Float32Array(capacity);
        this.targetTipZ = new Float32Array(capacity);
        this.hasTarget = new Uint8Array(capacity);
        this.targetChunkX = new Int32Array(capacity);
        this.targetChunkZ = new Int32Array(capacity);
        this.targetCandidateIndex = new Int32Array(capacity);
        this.targetTopologyRevision = new Int32Array(capacity);
        this.transferDurationSeconds = new Float32Array(capacity);
        this.routeDurationSeconds = new Float32Array(capacity);
        this.bladeFlow = new Uint8Array(capacity);
        this.meetAt = new Float32Array(capacity);
        this.energy = new Float32Array(capacity);
        this.resetAll();
    }

    resetAll() {
        this.state.fill(EnergyClusterState.WAITING);
        this.stateCounts.fill(0);
        this.stateCounts[EnergyClusterState.WAITING] = this.capacity;
        this.stateStartedAt.fill(0);
        this.nextAttemptAt.fill(0);
        this.sourceChunkX.fill(0);
        this.sourceChunkZ.fill(0);
        this.idHash.fill(0);
        this.sourceX.fill(0);
        this.sourceY.fill(0);
        this.sourceZ.fill(0);
        this.targetX.fill(0);
        this.targetY.fill(0);
        this.targetZ.fill(0);
        this.targetRootX.fill(0);
        this.targetRootY.fill(0);
        this.targetRootZ.fill(0);
        this.targetTipX.fill(0);
        this.targetTipY.fill(0);
        this.targetTipZ.fill(0);
        this.hasTarget.fill(0);
        this.targetChunkX.fill(0);
        this.targetChunkZ.fill(0);
        this.targetCandidateIndex.fill(-1);
        this.targetTopologyRevision.fill(0);
        this.transferDurationSeconds.fill(0);
        this.routeDurationSeconds.fill(0);
        this.bladeFlow.fill(FLOW_TIP_TO_ROOT);
        this.meetAt.fill(1);
        this.energy.fill(0);
        this.activeCount = 0;
    }

    findWaitingSlot(startIndex: number) {
        if (this.activeCount >= this.capacity) return -1;
        const start = Math.max(0, Math.min(this.capacity - 1, startIndex | 0));
        for (let offset = 0; offset < this.capacity; offset++) {
            const slot = (start + offset) % this.capacity;
            if (this.state[slot] === EnergyClusterState.WAITING) return slot;
        }
        return -1;
    }

    activate(
        slot: number,
        chunkX: number,
        chunkZ: number,
        sourcePosition: Vector3,
        nowSeconds: number,
        energy: number,
    ) {
        if (!this.isValidSlot(slot) || this.state[slot] !== EnergyClusterState.WAITING) return false;
        this.sourceChunkX[slot] = chunkX | 0;
        this.sourceChunkZ[slot] = chunkZ | 0;
        this.idHash[slot] = hashEnergyClusterId(chunkX, chunkZ, slot);
        this.sourceX[slot] = sourcePosition.x;
        this.sourceY[slot] = sourcePosition.y;
        this.sourceZ[slot] = sourcePosition.z;
        this.energy[slot] = Math.max(0, Number.isFinite(energy) ? energy : 0);
        this.clearTarget(slot);
        this.activeCount++;
        this.setState(slot, EnergyClusterState.WAKING, nowSeconds);
        return true;
    }

    setState(slot: number, nextState: EnergyClusterState, nowSeconds: number) {
        if (!this.isValidSlot(slot)) return;
        const previousState = this.state[slot] as EnergyClusterState;
        if (previousState !== nextState) {
            if (this.stateCounts[previousState] > 0) this.stateCounts[previousState]--;
            this.stateCounts[nextState]++;
            this.state[slot] = nextState;
        }
        this.stateStartedAt[slot] = nowSeconds;
    }

    setTarget(slot: number, target: EnergyFlowGrassTarget) {
        if (!this.isValidSlot(slot)) return;
        this.hasTarget[slot] = 1;
        this.targetChunkX[slot] = target.handle.chunkX | 0;
        this.targetChunkZ[slot] = target.handle.chunkZ | 0;
        this.targetCandidateIndex[slot] = target.handle.candidateIndex | 0;
        this.targetTopologyRevision[slot] = target.handle.topologyRevision | 0;
        this.targetX[slot] = target.position.x;
        this.targetY[slot] = target.position.y;
        this.targetZ[slot] = target.position.z;
        this.targetRootX[slot] = target.rootPosition.x;
        this.targetRootY[slot] = target.rootPosition.y;
        this.targetRootZ[slot] = target.rootPosition.z;
        this.targetTipX[slot] = target.tipPosition.x;
        this.targetTipY[slot] = target.tipPosition.y;
        this.targetTipZ[slot] = target.tipPosition.z;
        this.transferDurationSeconds[slot] = Math.max(
            0,
            Number.isFinite(target.transferDurationSeconds) ? target.transferDurationSeconds : 0,
        );
        this.bladeFlow[slot] = encodeBladeFlow(target.bladeFlow);
        this.meetAt[slot] = Math.max(0, Math.min(1, Number.isFinite(target.meetAt) ? target.meetAt : 1));
    }

    clearTarget(slot: number) {
        if (!this.isValidSlot(slot)) return;
        this.hasTarget[slot] = 0;
        this.targetChunkX[slot] = 0;
        this.targetChunkZ[slot] = 0;
        this.targetCandidateIndex[slot] = -1;
        this.targetTopologyRevision[slot] = 0;
        this.targetX[slot] = 0;
        this.targetY[slot] = 0;
        this.targetZ[slot] = 0;
        this.targetRootX[slot] = 0;
        this.targetRootY[slot] = 0;
        this.targetRootZ[slot] = 0;
        this.targetTipX[slot] = 0;
        this.targetTipY[slot] = 0;
        this.targetTipZ[slot] = 0;
        this.transferDurationSeconds[slot] = 0;
        this.routeDurationSeconds[slot] = 0;
        this.bladeFlow[slot] = FLOW_TIP_TO_ROOT;
        this.meetAt[slot] = 1;
    }

    translateSource(slot: number, deltaX: number, deltaY: number, deltaZ: number) {
        if (!this.isValidSlot(slot)) return;
        this.sourceX[slot] += deltaX;
        this.sourceY[slot] += deltaY;
        this.sourceZ[slot] += deltaZ;
    }

    release(slot: number, nowSeconds: number) {
        if (!this.isValidSlot(slot) || this.state[slot] === EnergyClusterState.WAITING) return;
        this.clearTarget(slot);
        this.energy[slot] = 0;
        this.activeCount = Math.max(0, this.activeCount - 1);
        this.setState(slot, EnergyClusterState.WAITING, nowSeconds);
    }

    isValidSlot(slot: number) {
        return Number.isInteger(slot) && slot >= 0 && slot < this.capacity;
    }
}
