import { Vector3 } from "three";

import {
    GpuRouteParticlePhase,
    type GpuRouteParticleFrame,
    type GpuRouteParticleSourcePort,
} from "../../../../base/particles/GpuRouteParticleTypes";

import type { EnergyFlow } from "./EnergyFlow";
import {
    EnergyClusterState,
    type EnergyClusterView,
} from "./EnergyFlowTypes";

const DEFAULT_BURST_SECONDS = 0.55;

/**
 * Project composition supplies the moving bird pose without coupling the
 * particle adapter to concrete Hero/HeroModel classes.
 */
export interface EnergyFlowParticlePosePort {
    readonly kind: "energy_flow_particle_pose_port";
    readonly available: boolean;
    readonly unavailableReason: string | null;
    readPose(position: Vector3, forward: Vector3): boolean;
}

export type EnergyFlowParticlePoseInput = EnergyFlowParticlePosePort | null | undefined;

/** Structural view of a Hero action event; the adapter does not import Hero. */
export type EnergyFlowParticleBurstSnapshot = {
    readonly eventId: number;
    readonly active: boolean;
    readonly origin: Vector3;
    readonly direction: Vector3;
    readonly durationSeconds: number;
    readonly strength: number;
};

export const ENERGY_FLOW_NO_PARTICLE_POSE_PORT: EnergyFlowParticlePosePort = {
    kind: "energy_flow_particle_pose_port",
    available: false,
    unavailableReason: "No moving collector pose attached",
    readPose: () => false,
};

function resolvePosePort(input: EnergyFlowParticlePoseInput) {
    return input?.kind === "energy_flow_particle_pose_port"
        ? input
        : ENERGY_FLOW_NO_PARTICLE_POSE_PORT;
}

function createClusterScratch(): EnergyClusterView {
    return {
        active: false,
        slot: 0,
        id: { chunkX: 0, chunkZ: 0, clusterIndex: 0 },
        idHash: 0,
        state: EnergyClusterState.WAITING,
        stateProgress: 0,
        sourcePosition: new Vector3(),
        targetPosition: new Vector3(),
        rootPosition: new Vector3(),
        tipPosition: new Vector3(),
        hasTarget: false,
        target: { chunkX: 0, chunkZ: 0, candidateIndex: -1, topologyRevision: 0 },
        bladeFlow: "tip_to_root",
        meetAt: 1,
        energy: 0,
    };
}

/**
 * Thin SunFly adapter from logical EnergyFlow clusters to the generic base
 * particle frame. It owns only retained scratch and short-lived burst timing.
 */
export class EnergyFlowParticleSource implements GpuRouteParticleSourcePort {
    readonly kind = "gpu_route_particle_source_port" as const;

    private readonly _flow: EnergyFlow;
    private _posePort: EnergyFlowParticlePosePort;
    private readonly _cluster = createClusterScratch();
    private readonly _collectorPosition = new Vector3();
    private readonly _collectorForward = new Vector3(0, 0, 1);
    private readonly _burstOrigin = new Vector3();
    private readonly _burstDirection = new Vector3(0, 0, 1);
    private _burstElapsedSeconds = DEFAULT_BURST_SECONDS;
    private _burstDurationSeconds = DEFAULT_BURST_SECONDS;
    private _burstStrength = 0;
    private _burstSeed = 0;
    private _lastBurstEventId = -1;

    constructor(flow: EnergyFlow, posePort: EnergyFlowParticlePoseInput = null) {
        this._flow = flow;
        this._posePort = resolvePosePort(posePort);
    }

    get available() {
        return this._flow.config.enabled === true;
    }

    get unavailableReason() {
        return this.available ? null : "Energy Flow production owner is disabled";
    }

    get capacity() {
        return this._flow.getClusterCapacity();
    }

    get lastBurstEventId() {
        return this._lastBurstEventId;
    }

    get burstProgress() {
        return Math.min(1, this._burstElapsedSeconds / this._burstDurationSeconds);
    }

    get burstActive() {
        return this._burstStrength > 0 && this.burstProgress < 1;
    }

    setPosePort(input: EnergyFlowParticlePoseInput) {
        this._posePort = resolvePosePort(input);
    }

    /** Advances only the bounded visual burst envelope; gameplay stays in EnergyFlow. */
    advance(deltaSeconds: number) {
        const finiteDelta = Number.isFinite(deltaSeconds) ? deltaSeconds : 0;
        this._burstElapsedSeconds = Math.min(
            this._burstDurationSeconds,
            this._burstElapsedSeconds + Math.max(0, finiteDelta),
        );
    }

    triggerBurst(
        origin: Vector3,
        direction: Vector3,
        strength = 1,
        durationSeconds = DEFAULT_BURST_SECONDS,
        seed = 0,
    ) {
        this._burstOrigin.copy(origin);
        this._burstDirection.copy(direction);
        if (this._burstDirection.lengthSq() <= 0.000001) this._burstDirection.set(0, 0, 1);
        else this._burstDirection.normalize();
        this._burstStrength = Math.max(0, Number.isFinite(strength) ? strength : 0);
        this._burstDurationSeconds = Math.max(
            0.001,
            Number.isFinite(durationSeconds) ? durationSeconds : DEFAULT_BURST_SECONDS,
        );
        this._burstElapsedSeconds = 0;
        this._burstSeed = Number.isFinite(seed) ? seed : 0;
    }

    /** Converts one accepted Hero event into one visual burst, exactly once. */
    observeBurst(snapshot: EnergyFlowParticleBurstSnapshot | null | undefined) {
        if (!snapshot || !snapshot.active || snapshot.eventId === this._lastBurstEventId) return;
        this._lastBurstEventId = snapshot.eventId;
        this.triggerBurst(
            snapshot.origin,
            snapshot.direction,
            snapshot.strength,
            snapshot.durationSeconds,
            snapshot.eventId,
        );
    }

    writeFrame(out: GpuRouteParticleFrame) {
        if (!this.available || out.capacity < this.capacity) return false;

        this._readCollectorPose();
        out.setCollector(
            this._collectorPosition.x,
            this._collectorPosition.y,
            this._collectorPosition.z,
            this._flow.getChargeProgress(),
        );
        const burstProgress = this.burstProgress;
        out.setBurst(
            this._burstOrigin.x,
            this._burstOrigin.y,
            this._burstOrigin.z,
            this._burstDirection.x,
            this._burstDirection.y,
            this._burstDirection.z,
            burstProgress,
            burstProgress < 1 ? this._burstStrength : 0,
            this._burstSeed,
        );

        const capacity = this.capacity;
        for (let slot = 0; slot < capacity; slot++) {
            if (!this._flow.readCluster(slot, this._cluster) || !this._cluster.active) continue;
            this._writeCluster(out, slot);
        }
        return true;
    }

    private _readCollectorPose() {
        if (this._posePort.available
            && this._posePort.readPose(this._collectorPosition, this._collectorForward)) {
            return;
        }
        this._collectorPosition.copy(this._flow.runtimeState.ownerPosition);
        this._collectorForward.copy(this._flow.runtimeState.contactForward);
    }

    private _writeCluster(out: GpuRouteParticleFrame, slot: number) {
        const cluster = this._cluster;
        const source = cluster.sourcePosition;
        const target = cluster.targetPosition;
        const root = cluster.rootPosition!;
        const tip = cluster.tipPosition!;
        const progress = cluster.stateProgress;
        const seed = cluster.idHash / 4294967295;
        const expectedEnergy = Math.max(0.000001, this._flow.config.clusters.energy_per_cluster);
        const intensity = Math.max(0.15, Math.min(1, cluster.energy / expectedEnergy));

        if (cluster.state === EnergyClusterState.WAKING) {
            out.writeRoute(
                slot,
                GpuRouteParticlePhase.WAKE,
                progress,
                source.x, source.y, source.z,
                source.x, source.y, source.z,
                seed,
                intensity,
            );
            return;
        }
        if (cluster.state === EnergyClusterState.ASSIGNING) {
            out.writeRoute(
                slot,
                GpuRouteParticlePhase.WAKE,
                1,
                source.x, source.y, source.z,
                source.x, source.y, source.z,
                seed,
                intensity,
            );
            return;
        }
        if (cluster.state === EnergyClusterState.TRANSIT_TO_BLADE) {
            out.writeRoute(
                slot,
                GpuRouteParticlePhase.TO_TARGET,
                progress,
                source.x, source.y, source.z,
                target.x, target.y, target.z,
                seed,
                intensity,
            );
            return;
        }
        if (cluster.state === EnergyClusterState.BLADE_TRANSFER) {
            if (cluster.bladeFlow === "tip_to_root") {
                this._writeBlade(out, slot, progress, tip, root, seed, intensity, -1);
            } else if (cluster.bladeFlow === "root_to_tip") {
                this._writeBlade(out, slot, progress, root, tip, seed, intensity, -1);
            } else {
                this._writeBlade(out, slot, progress, root, tip, seed, intensity, cluster.meetAt);
            }
            return;
        }
        if (cluster.state === EnergyClusterState.CREDIT_TO_BIRD) {
            const returnOrigin = cluster.bladeFlow === "tip_to_root"
                ? root
                : cluster.bladeFlow === "root_to_tip"
                    ? tip
                    : target;
            out.writeRoute(
                slot,
                GpuRouteParticlePhase.TO_COLLECTOR,
                progress,
                returnOrigin.x, returnOrigin.y, returnOrigin.z,
                returnOrigin.x, returnOrigin.y, returnOrigin.z,
                seed,
                intensity,
            );
            return;
        }
        if (cluster.state === EnergyClusterState.COLLECTED) {
            out.writeRoute(
                slot,
                GpuRouteParticlePhase.COLLECTED,
                progress,
                this._collectorPosition.x,
                this._collectorPosition.y,
                this._collectorPosition.z,
                this._collectorPosition.x,
                this._collectorPosition.y,
                this._collectorPosition.z,
                seed,
                intensity,
            );
        }
    }

    private _writeBlade(
        out: GpuRouteParticleFrame,
        slot: number,
        progress: number,
        source: Vector3,
        target: Vector3,
        seed: number,
        intensity: number,
        meetAt: number,
    ) {
        out.writeRoute(
            slot,
            GpuRouteParticlePhase.AT_TARGET,
            progress,
            source.x, source.y, source.z,
            target.x, target.y, target.z,
            seed,
            intensity,
            meetAt,
        );
    }
}
