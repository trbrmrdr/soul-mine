import { Vector3 } from "three";

import type {
    GrassEnergySurfacePort,
    GrassEnergyTarget,
    GrassEnergyTargetPort,
    GrassEnergyTargetRequest,
} from "../Grass/GrassEnergyPorts";
import type {
    EnergyFlowContactPort,
    EnergyFlowContactSample,
    EnergyFlowGrassTarget,
    EnergyFlowGrassTargetPort,
    EnergyFlowTargetRequest,
} from "./EnergyFlowPorts";

export type GrassEnergyFlowAdapterOptions = {
    surface: GrassEnergySurfacePort;
    targets: GrassEnergyTargetPort;
    /** Bird/Hero position is not owned by Grass, so the composition root supplies it. */
    readOwnerPosition?: ((out: Vector3) => boolean) | null;
};

export type GrassEnergyFlowPorts = {
    readonly contact: EnergyFlowContactPort;
    readonly grassTargets: EnergyFlowGrassTargetPort;
};

/**
 * Adapts the two Grass-owned production ports to EnergyFlow's narrow inputs.
 * Scratch objects are retained by the adapter: contact and target queries do
 * not allocate in the frame loop.
 */
export function createGrassEnergyFlowPorts({
    surface,
    targets,
    readOwnerPosition = null,
}: GrassEnergyFlowAdapterOptions): GrassEnergyFlowPorts {
    const targetRequest: GrassEnergyTargetRequest = {
        sourcePosition: new Vector3(),
        searchRadius: 0,
        stableSeed: 0,
        nearestPoolSize: 1,
    };
    const targetScratch: GrassEnergyTarget = {
        handle: {
            chunkX: 0,
            chunkZ: 0,
            candidateIndex: -1,
            topologyRevision: 0,
        },
        rootPosition: new Vector3(),
        tipPosition: new Vector3(),
        position: new Vector3(),
        transferDurationSeconds: 0,
        bladeFlow: "tip_to_root",
        meetAt: 1,
    };

    const copyTarget = (source: GrassEnergyTarget, out: EnergyFlowGrassTarget) => {
        out.handle.chunkX = source.handle.chunkX;
        out.handle.chunkZ = source.handle.chunkZ;
        out.handle.candidateIndex = source.handle.candidateIndex;
        out.handle.topologyRevision = source.handle.topologyRevision;
        out.rootPosition.copy(source.rootPosition);
        out.tipPosition.copy(source.tipPosition);
        out.position.copy(source.position);
        out.transferDurationSeconds = source.transferDurationSeconds;
        out.bladeFlow = source.bladeFlow;
        out.meetAt = source.meetAt;
    };

    const contact: EnergyFlowContactPort = {
        kind: "energy_flow_contact_port",
        get available() {
            return surface.available;
        },
        get unavailableReason() {
            return surface.unavailableReason;
        },
        readContact: (out: EnergyFlowContactSample) => {
            const snapshot = surface.getSnapshot();
            const resolved = snapshot.contact;
            if (!resolved.available) {
                out.active = false;
                out.touchRadius = 0;
                out.pressure = 0;
                out.speed = 0;
                return false;
            }

            out.contactPosition.copy(resolved.worldPosition);
            if (!readOwnerPosition?.(out.ownerPosition)) {
                out.ownerPosition.copy(resolved.worldPosition);
            }
            out.forward.copy(resolved.forward);
            out.active = resolved.active;
            out.touchRadius = resolved.radius;
            // `strength` is the actual strongest production stamp this frame;
            // raw configured pressure remains visible only at its Grass owner.
            out.pressure = resolved.strength;
            out.speed = resolved.speed;
            out.chunkX = resolved.chunkX;
            out.chunkZ = resolved.chunkZ;
            return true;
        },
    };

    const grassTargets: EnergyFlowGrassTargetPort = {
        kind: "energy_flow_grass_target_port",
        get available() {
            return targets.available;
        },
        get unavailableReason() {
            return targets.unavailableReason;
        },
        findTarget: (request: EnergyFlowTargetRequest, out: EnergyFlowGrassTarget) => {
            targetRequest.sourcePosition.copy(request.sourcePosition);
            targetRequest.searchRadius = request.searchRadius;
            targetRequest.stableSeed = request.stableSeed;
            targetRequest.nearestPoolSize = request.nearestPoolSize;
            if (!targets.findTarget(targetRequest, targetScratch)) return false;
            copyTarget(targetScratch, out);
            return true;
        },
        resolveTarget: (handle, out) => {
            if (!targets.resolveTarget(handle, targetScratch)) return false;
            copyTarget(targetScratch, out);
            return true;
        },
    };

    return { contact, grassTargets };
}
