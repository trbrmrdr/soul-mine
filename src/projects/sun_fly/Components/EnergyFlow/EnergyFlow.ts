import { Vector3 } from "three";

import { EnergyClusterStore, decodeBladeFlow } from "./EnergyClusterStore";
import {
    createEnergyFlowConfigDefaults,
    normalizeEnergyFlowConfigInPlace,
    type EnergyFlowConfig,
} from "./EnergyFlowConfig";
import {
    ENERGY_FLOW_NO_CONTACT_PORT,
    ENERGY_FLOW_NO_GRASS_TARGET_PORT,
    createEnergyFlowContactSample,
    createEnergyFlowTargetScratch,
    resolveEnergyFlowContactPort,
    resolveEnergyFlowGrassTargetPort,
    type EnergyFlowContactInput,
    type EnergyFlowContactPort,
    type EnergyFlowGrassTargetInput,
    type EnergyFlowGrassTargetPort,
    type EnergyFlowTargetRequest,
} from "./EnergyFlowPorts";
import {
    EnergyClusterState,
    clampEnergy01,
    type EnergyClusterView,
} from "./EnergyFlowTypes";

const MAX_FRAME_DELTA_SECONDS = 0.25;
const STATE_ADVANCE_GUARD = 8;
const COMMON_ENDPOINT_DELTA_EPSILON = 0.001;
const ENERGY_PAYMENT_EPSILON = 0.000000001;

type MutableEnergyFlowRuntimeState = {
    simulationSeconds: number;
    contactAvailable: boolean;
    contactActive: boolean;
    ownerPosition: Vector3;
    contactPosition: Vector3;
    contactForward: Vector3;
    touchRadius: number;
    contactPressure: number;
    contactSpeed: number;
    contactChunkX: number;
    contactChunkZ: number;
    storedEnergy: number;
    totalCreditedEnergy: number;
    assignmentFailures: number;
    droppedWakeRequests: number;
};

/** Stable read-only bag для debug/HUD; ссылка и Vector3 не заменяются на кадр. */
export type EnergyFlowRuntimeState = {
    readonly simulationSeconds: number;
    readonly contactAvailable: boolean;
    readonly contactActive: boolean;
    readonly ownerPosition: Vector3;
    readonly contactPosition: Vector3;
    readonly contactForward: Vector3;
    readonly touchRadius: number;
    readonly contactPressure: number;
    readonly contactSpeed: number;
    readonly contactChunkX: number;
    readonly contactChunkZ: number;
    readonly storedEnergy: number;
    readonly totalCreditedEnergy: number;
    readonly assignmentFailures: number;
    readonly droppedWakeRequests: number;
};

export type EnergyFlowOptions = {
    config?: EnergyFlowConfig;
    contact?: EnergyFlowContactInput;
    grassTargets?: EnergyFlowGrassTargetInput;
};

/**
 * Первый CPU-owner Energy Flow. Он хранит только 32–128 логических скоплений;
 * будущие тысячи светлячков являются одним GPU-представлением этого состояния.
 */
export class EnergyFlow {
    readonly config: EnergyFlowConfig;
    readonly runtimeState: EnergyFlowRuntimeState;

    private _clusters: EnergyClusterStore;
    private _contactPort: EnergyFlowContactPort;
    private _grassTargetPort: EnergyFlowGrassTargetPort;
    private readonly _contactSample = createEnergyFlowContactSample();
    private readonly _targetScratch = createEnergyFlowTargetScratch();
    private readonly _targetHandleScratch = {
        chunkX: 0,
        chunkZ: 0,
        candidateIndex: -1,
        topologyRevision: 0,
    };
    private readonly _targetRequest: EnergyFlowTargetRequest = {
        sourcePosition: new Vector3(),
        sourceChunkX: 0,
        sourceChunkZ: 0,
        clusterIndex: 0,
        stableSeed: 0,
        searchRadius: 0,
        nearestPoolSize: 1,
    };
    private readonly _runtimeState: MutableEnergyFlowRuntimeState = {
        simulationSeconds: 0,
        contactAvailable: false,
        contactActive: false,
        ownerPosition: new Vector3(),
        contactPosition: new Vector3(),
        contactForward: new Vector3(0, 0, 1),
        touchRadius: 0,
        contactPressure: 0,
        contactSpeed: 0,
        contactChunkX: 0,
        contactChunkZ: 0,
        storedEnergy: 0,
        totalCreditedEnergy: 0,
        assignmentFailures: 0,
        droppedWakeRequests: 0,
    };
    private _wakeAccumulatorSeconds = 0;
    private _contactWasActive = false;
    private _nextWakeSlot = 0;

    constructor(options: EnergyFlowOptions = {}) {
        this.config = options.config ?? createEnergyFlowConfigDefaults();
        normalizeEnergyFlowConfigInPlace(this.config);
        this._clusters = new EnergyClusterStore(this.config.clusters.capacity);
        this._contactPort = resolveEnergyFlowContactPort(options.contact);
        this._grassTargetPort = resolveEnergyFlowGrassTargetPort(options.grassTargets);
        this.runtimeState = this._runtimeState;
    }

    /**
     * Нормализует текущую config-ссылку in-place. Изменение capacity — редкая
     * topology-операция: создаётся один новый SoA store, текущие фазы сбрасываются.
     */
    applyConfig() {
        normalizeEnergyFlowConfigInPlace(this.config);
        if (this._clusters.capacity !== this.config.clusters.capacity) {
            this._clusters = new EnergyClusterStore(this.config.clusters.capacity);
            this._nextWakeSlot = 0;
            this._wakeAccumulatorSeconds = 0;
        }
        this._runtimeState.storedEnergy = Math.min(
            this.config.charge.capacity,
            Math.max(0, this._runtimeState.storedEnergy),
        );
    }

    setContactPort(input: EnergyFlowContactInput) {
        this._contactPort = resolveEnergyFlowContactPort(input);
    }

    setGrassTargetPort(input: EnergyFlowGrassTargetInput) {
        this._grassTargetPort = resolveEnergyFlowGrassTargetPort(input);
    }

    /** Default-Off означает полный no-op: contact/Grass порты не опрашиваются. */
    update(deltaSeconds: number) {
        if (!this.config.enabled) {
            this._runtimeState.contactActive = false;
            this._runtimeState.contactAvailable = false;
            this._contactWasActive = false;
            this._wakeAccumulatorSeconds = 0;
            return;
        }

        const finiteDelta = Number.isFinite(deltaSeconds) ? deltaSeconds : 0;
        const dt = Math.max(0, Math.min(MAX_FRAME_DELTA_SECONDS, finiteDelta));
        const nowSeconds = this._runtimeState.simulationSeconds + dt;
        this._runtimeState.simulationSeconds = nowSeconds;
        this._readContact();
        this._wakeFromContact(dt, nowSeconds);

        for (let slot = 0; slot < this._clusters.capacity; slot++) {
            if (this._clusters.state[slot] === EnergyClusterState.WAITING) continue;
            this._advanceCluster(slot, nowSeconds);
        }
    }

    reset() {
        this._clusters.resetAll();
        this._runtimeState.simulationSeconds = 0;
        this._runtimeState.contactAvailable = false;
        this._runtimeState.contactActive = false;
        this._runtimeState.storedEnergy = 0;
        this._runtimeState.totalCreditedEnergy = 0;
        this._runtimeState.assignmentFailures = 0;
        this._runtimeState.droppedWakeRequests = 0;
        this._wakeAccumulatorSeconds = 0;
        this._contactWasActive = false;
        this._nextWakeSlot = 0;
    }

    dispose() {
        this.reset();
        this._contactPort = ENERGY_FLOW_NO_CONTACT_PORT;
        this._grassTargetPort = ENERGY_FLOW_NO_GRASS_TARGET_PORT;
    }

    getClusterCapacity() {
        return this._clusters.capacity;
    }

    getActiveClusterCount() {
        return this._clusters.activeCount;
    }

    getStateCount(state: EnergyClusterState) {
        return this._clusters.stateCounts[state] ?? 0;
    }

    getChargeProgress() {
        return clampEnergy01(this._runtimeState.storedEnergy / this.config.charge.capacity);
    }

    hasEnergy(amount: number) {
        const requested = Math.max(0, Number.isFinite(amount) ? amount : 0);
        return this._runtimeState.storedEnergy + ENERGY_PAYMENT_EPSILON >= requested;
    }

    /** Атомарная gameplay-оплата: при нехватке запас не меняется. */
    tryConsumeEnergy(amount: number) {
        const requested = Math.max(0, Number.isFinite(amount) ? amount : 0);
        if (!this.hasEnergy(requested)) return false;
        this._runtimeState.storedEnergy = Math.max(0, this._runtimeState.storedEnergy - requested);
        return true;
    }

    /** Возвращает реально списанное значение для частичных/non-action consumers. */
    consumeEnergy(amount: number) {
        const requested = Math.max(0, Number.isFinite(amount) ? amount : 0);
        const consumed = Math.min(requested, this._runtimeState.storedEnergy);
        this._runtimeState.storedEnergy -= consumed;
        return consumed;
    }

    /** Заполняет caller-owned view; используется renderer/debug без per-frame allocation. */
    readCluster(slot: number, out: EnergyClusterView) {
        if (!this._clusters.isValidSlot(slot)) return false;
        const state = this._clusters.state[slot] as EnergyClusterState;
        out.active = state !== EnergyClusterState.WAITING;
        out.slot = slot;
        out.id.chunkX = this._clusters.sourceChunkX[slot];
        out.id.chunkZ = this._clusters.sourceChunkZ[slot];
        out.id.clusterIndex = slot;
        out.idHash = this._clusters.idHash[slot];
        out.state = state;
        out.stateProgress = this.getClusterStateProgress(slot);
        out.sourcePosition.set(
            this._clusters.sourceX[slot],
            this._clusters.sourceY[slot],
            this._clusters.sourceZ[slot],
        );
        out.targetPosition.set(
            this._clusters.targetX[slot],
            this._clusters.targetY[slot],
            this._clusters.targetZ[slot],
        );
        out.rootPosition?.set(
            this._clusters.targetRootX[slot],
            this._clusters.targetRootY[slot],
            this._clusters.targetRootZ[slot],
        );
        out.tipPosition?.set(
            this._clusters.targetTipX[slot],
            this._clusters.targetTipY[slot],
            this._clusters.targetTipZ[slot],
        );
        out.hasTarget = this._clusters.hasTarget[slot] !== 0;
        out.target.chunkX = this._clusters.targetChunkX[slot];
        out.target.chunkZ = this._clusters.targetChunkZ[slot];
        out.target.candidateIndex = this._clusters.targetCandidateIndex[slot];
        out.target.topologyRevision = this._clusters.targetTopologyRevision[slot];
        out.bladeFlow = decodeBladeFlow(this._clusters.bladeFlow[slot]);
        out.meetAt = this._clusters.meetAt[slot];
        out.energy = this._clusters.energy[slot];
        return true;
    }

    getClusterStateProgress(slot: number) {
        if (!this._clusters.isValidSlot(slot)) return 0;
        const state = this._clusters.state[slot] as EnergyClusterState;
        if (state === EnergyClusterState.WAITING) return 0;
        const duration = this._getStateDurationSeconds(slot, state);
        if (duration <= 0) return 1;
        return clampEnergy01(
            (this._runtimeState.simulationSeconds - this._clusters.stateStartedAt[slot]) / duration,
        );
    }

    private _readContact() {
        const valid = this._contactPort.available && this._contactPort.readContact(this._contactSample);
        const sample = this._contactSample;
        this._runtimeState.contactAvailable = valid;
        this._runtimeState.contactActive = valid && sample.active === true;
        if (!valid) return;
        this._runtimeState.ownerPosition.copy(sample.ownerPosition);
        this._runtimeState.contactPosition.copy(sample.contactPosition);
        this._runtimeState.contactForward.copy(sample.forward);
        this._runtimeState.touchRadius = Math.max(0, Number.isFinite(sample.touchRadius) ? sample.touchRadius : 0);
        this._runtimeState.contactPressure = clampEnergy01(sample.pressure);
        this._runtimeState.contactSpeed = Math.max(0, Number.isFinite(sample.speed) ? sample.speed : 0);
        this._runtimeState.contactChunkX = sample.chunkX | 0;
        this._runtimeState.contactChunkZ = sample.chunkZ | 0;
    }

    private _wakeFromContact(deltaSeconds: number, nowSeconds: number) {
        const active = this._runtimeState.contactActive;
        if (!active) {
            this._contactWasActive = false;
            this._wakeAccumulatorSeconds = 0;
            return;
        }

        const interval = this.config.clusters.wake_interval_s;
        this._wakeAccumulatorSeconds = this._contactWasActive
            ? this._wakeAccumulatorSeconds + deltaSeconds
            : interval;
        this._contactWasActive = true;

        while (this._wakeAccumulatorSeconds >= interval) {
            let wokeAny = false;
            for (let batchIndex = 0; batchIndex < this.config.clusters.wake_batch; batchIndex++) {
                const slot = this._clusters.findWaitingSlot(this._nextWakeSlot);
                if (slot < 0) {
                    this._runtimeState.droppedWakeRequests++;
                    this._wakeAccumulatorSeconds = 0;
                    return;
                }
                this._clusters.activate(
                    slot,
                    this._runtimeState.contactChunkX,
                    this._runtimeState.contactChunkZ,
                    this._runtimeState.contactPosition,
                    nowSeconds,
                    this.config.clusters.energy_per_cluster,
                );
                this._nextWakeSlot = (slot + 1) % this._clusters.capacity;
                wokeAny = true;
            }
            this._wakeAccumulatorSeconds -= interval;
            if (!wokeAny) break;
        }
    }

    private _advanceCluster(slot: number, nowSeconds: number) {
        for (let guard = 0; guard < STATE_ADVANCE_GUARD; guard++) {
            const state = this._clusters.state[slot] as EnergyClusterState;
            const elapsed = Math.max(0, nowSeconds - this._clusters.stateStartedAt[slot]);
            if (state === EnergyClusterState.WAKING) {
                if (elapsed < this.config.timing.waking_s) return;
                this._clusters.setState(slot, EnergyClusterState.ASSIGNING, nowSeconds);
                this._clusters.nextAttemptAt[slot] = nowSeconds;
                continue;
            }
            if (state === EnergyClusterState.ASSIGNING) {
                if (nowSeconds >= this._clusters.nextAttemptAt[slot]) {
                    if (this._tryAssignTarget(slot, nowSeconds)) continue;
                    this._clusters.nextAttemptAt[slot] = nowSeconds + this.config.assignment.retry_interval_s;
                }
                if (elapsed >= this.config.timing.assigning_timeout_s) {
                    this._runtimeState.assignmentFailures++;
                    this._clusters.setState(slot, EnergyClusterState.RECOVERY, nowSeconds);
                    continue;
                }
                return;
            }
            if (state === EnergyClusterState.TRANSIT_TO_BLADE) {
                // Stable handle, not another nearest scan: keep the endpoint in
                // the current world frame while chunks/world origin move.
                if (!this._refreshTarget(slot)) {
                    this._clusters.clearTarget(slot);
                    this._clusters.setState(slot, EnergyClusterState.ASSIGNING, nowSeconds);
                    this._clusters.nextAttemptAt[slot] = nowSeconds;
                    continue;
                }
                if (elapsed < this._clusters.routeDurationSeconds[slot]) return;
                this._clusters.setState(slot, EnergyClusterState.BLADE_TRANSFER, nowSeconds);
                continue;
            }
            if (state === EnergyClusterState.BLADE_TRANSFER) {
                if (!this._refreshTarget(slot)) {
                    this._clusters.clearTarget(slot);
                    this._clusters.setState(slot, EnergyClusterState.ASSIGNING, nowSeconds);
                    this._clusters.nextAttemptAt[slot] = nowSeconds;
                    continue;
                }
                if (elapsed < this._clusters.transferDurationSeconds[slot]) return;
                this._clusters.setState(slot, EnergyClusterState.CREDIT_TO_BIRD, nowSeconds);
                continue;
            }
            if (state === EnergyClusterState.CREDIT_TO_BIRD) {
                // Best-effort O(1) resolve keeps the return origin attached while
                // a retained chunk moves. If it retires, the last valid endpoint
                // is preferable to restarting a completed blade transfer.
                this._refreshTarget(slot);
                if (elapsed < this.config.timing.credit_to_bird_s) return;
                // State transition is the exactly-once credit guard: charge becomes
                // gameplay-visible only when the route has reached the bird.
                this._creditCluster(slot);
                this._clusters.setState(slot, EnergyClusterState.COLLECTED, nowSeconds);
                continue;
            }
            if (state === EnergyClusterState.COLLECTED) {
                if (elapsed < this.config.timing.collected_s) return;
                this._clusters.setState(slot, EnergyClusterState.RECOVERY, nowSeconds);
                continue;
            }
            if (state === EnergyClusterState.RECOVERY) {
                if (elapsed < this.config.timing.recovery_s) return;
                this._clusters.release(slot, nowSeconds);
                return;
            }
            return;
        }
    }

    private _tryAssignTarget(slot: number, nowSeconds: number) {
        if (!this._grassTargetPort.available) return false;
        const request = this._targetRequest;
        request.sourcePosition.set(
            this._clusters.sourceX[slot],
            this._clusters.sourceY[slot],
            this._clusters.sourceZ[slot],
        );
        request.sourceChunkX = this._clusters.sourceChunkX[slot];
        request.sourceChunkZ = this._clusters.sourceChunkZ[slot];
        request.clusterIndex = slot;
        request.stableSeed = this._clusters.idHash[slot];
        request.searchRadius = this.config.assignment.search_radius;
        request.nearestPoolSize = this.config.assignment.nearest_pool_size;
        this._resetTargetScratch();
        if (!this._grassTargetPort.findTarget(request, this._targetScratch)) return false;
        if (!this._isTargetScratchValid()) return false;
        this._clusters.setTarget(slot, this._targetScratch);
        this._clusters.routeDurationSeconds[slot] = this._resolveRouteDurationSeconds(this._clusters.idHash[slot]);
        this._clusters.setState(slot, EnergyClusterState.TRANSIT_TO_BLADE, nowSeconds);
        return true;
    }

    private _refreshTarget(slot: number) {
        if (!this._grassTargetPort.available || this._clusters.hasTarget[slot] === 0) return false;
        const handle = this._targetHandleScratch;
        handle.chunkX = this._clusters.targetChunkX[slot];
        handle.chunkZ = this._clusters.targetChunkZ[slot];
        handle.candidateIndex = this._clusters.targetCandidateIndex[slot];
        handle.topologyRevision = this._clusters.targetTopologyRevision[slot];
        this._resetTargetScratch();
        if (!this._grassTargetPort.resolveTarget(handle, this._targetScratch)) return false;
        if (!this._isTargetScratchValid()) return false;
        const rootDeltaX = this._targetScratch.rootPosition.x - this._clusters.targetRootX[slot];
        const rootDeltaY = this._targetScratch.rootPosition.y - this._clusters.targetRootY[slot];
        const rootDeltaZ = this._targetScratch.rootPosition.z - this._clusters.targetRootZ[slot];
        const tipDeltaX = this._targetScratch.tipPosition.x - this._clusters.targetTipX[slot];
        const tipDeltaY = this._targetScratch.tipPosition.y - this._clusters.targetTipY[slot];
        const tipDeltaZ = this._targetScratch.tipPosition.z - this._clusters.targetTipZ[slot];
        if (Math.abs(rootDeltaX - tipDeltaX) <= COMMON_ENDPOINT_DELTA_EPSILON
            && Math.abs(rootDeltaY - tipDeltaY) <= COMMON_ENDPOINT_DELTA_EPSILON
            && Math.abs(rootDeltaZ - tipDeltaZ) <= COMMON_ENDPOINT_DELTA_EPSILON) {
            // WORLD_SCROLL translates the whole retained blade in presentation
            // space. Moving the captured source by the same common delta preserves
            // the route shape; a non-coherent endpoint change is blade deformation
            // and must not drag the source with it.
            this._clusters.translateSource(
                slot,
                (rootDeltaX + tipDeltaX) * 0.5,
                (rootDeltaY + tipDeltaY) * 0.5,
                (rootDeltaZ + tipDeltaZ) * 0.5,
            );
        }
        this._clusters.setTarget(slot, this._targetScratch);
        return true;
    }

    private _creditCluster(slot: number) {
        const energy = Math.max(0, this._clusters.energy[slot]);
        this._runtimeState.totalCreditedEnergy += energy;
        this._runtimeState.storedEnergy = Math.min(
            this.config.charge.capacity,
            this._runtimeState.storedEnergy + energy,
        );
    }

    private _getStateDurationSeconds(slot: number, state: EnergyClusterState) {
        if (state === EnergyClusterState.WAKING) return this.config.timing.waking_s;
        if (state === EnergyClusterState.ASSIGNING) return this.config.timing.assigning_timeout_s;
        if (state === EnergyClusterState.TRANSIT_TO_BLADE) return this._clusters.routeDurationSeconds[slot];
        if (state === EnergyClusterState.BLADE_TRANSFER) return this._clusters.transferDurationSeconds[slot];
        if (state === EnergyClusterState.CREDIT_TO_BIRD) return this.config.timing.credit_to_bird_s;
        if (state === EnergyClusterState.COLLECTED) return this.config.timing.collected_s;
        if (state === EnergyClusterState.RECOVERY) return this.config.timing.recovery_s;
        return 0;
    }

    private _resolveRouteDurationSeconds(seed: number) {
        const range = this.config.timing.route_duration_s;
        const mixed = Math.imul((seed ^ 0x9e3779b9) >>> 0, 1597334677) >>> 0;
        const unit = mixed / 4294967295;
        return range.min + (range.max - range.min) * unit;
    }

    private _resetTargetScratch() {
        const target = this._targetScratch;
        target.handle.chunkX = 0;
        target.handle.chunkZ = 0;
        target.handle.candidateIndex = -1;
        target.handle.topologyRevision = 0;
        target.rootPosition.set(0, 0, 0);
        target.tipPosition.set(0, 0, 0);
        target.position.set(0, 0, 0);
        target.transferDurationSeconds = 0;
        target.bladeFlow = "tip_to_root";
        target.meetAt = 1;
    }

    private _isTargetScratchValid() {
        const target = this._targetScratch;
        return Number.isInteger(target.handle.chunkX)
            && Number.isInteger(target.handle.chunkZ)
            && Number.isInteger(target.handle.candidateIndex)
            && target.handle.candidateIndex >= 0
            && Number.isInteger(target.handle.topologyRevision)
            && Number.isFinite(target.rootPosition.x)
            && Number.isFinite(target.rootPosition.y)
            && Number.isFinite(target.rootPosition.z)
            && Number.isFinite(target.tipPosition.x)
            && Number.isFinite(target.tipPosition.y)
            && Number.isFinite(target.tipPosition.z)
            && Number.isFinite(target.position.x)
            && Number.isFinite(target.position.y)
            && Number.isFinite(target.position.z)
            && Number.isFinite(target.transferDurationSeconds)
            && target.transferDurationSeconds >= 0;
    }
}
