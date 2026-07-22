import { Vector3 } from "three";

import type {
    EnergyBladeFlowDirection,
    GrassEnergyTargetHandle,
} from "./EnergyFlowTypes";

/**
 * Кадровый contact-срез. touchRadius приходит от канонического владельца Hero /
 * Grass Interaction и намеренно не копируется в EnergyFlowConfig.
 */
export type EnergyFlowContactSample = {
    active: boolean;
    ownerPosition: Vector3;
    contactPosition: Vector3;
    forward: Vector3;
    touchRadius: number;
    pressure: number;
    speed: number;
    chunkX: number;
    chunkZ: number;
};

export interface EnergyFlowContactPort {
    readonly kind: "energy_flow_contact_port";
    readonly available: boolean;
    readonly unavailableReason: string | null;
    /** Заполняет существующий out; false означает отсутствие валидного contact. */
    readContact(out: EnergyFlowContactSample): boolean;
}

export type EnergyFlowTargetRequest = {
    sourcePosition: Vector3;
    sourceChunkX: number;
    sourceChunkZ: number;
    clusterIndex: number;
    stableSeed: number;
    searchRadius: number;
    nearestPoolSize: number;
};

/**
 * Результат production target-provider. transferDurationSeconds, bladeFlow и
 * meetAt принадлежат Grass: EnergyFlow читает ссылочное resolved-значение и не
 * заводит зеркальные настройки времени заливки травинки.
 */
export type EnergyFlowGrassTarget = {
    handle: GrassEnergyTargetHandle;
    rootPosition: Vector3;
    tipPosition: Vector3;
    position: Vector3;
    transferDurationSeconds: number;
    bladeFlow: EnergyBladeFlowDirection;
    meetAt: number;
};

export interface EnergyFlowGrassTargetPort {
    readonly kind: "energy_flow_grass_target_port";
    readonly available: boolean;
    readonly unavailableReason: string | null;
    /** Bounded nearest-target query; реализация не сканирует все roots кадра. */
    findTarget(request: EnergyFlowTargetRequest, out: EnergyFlowGrassTarget): boolean;
    /** O(1)-resolve стабильного handle и проверка topologyRevision. */
    resolveTarget(handle: GrassEnergyTargetHandle, out: EnergyFlowGrassTarget): boolean;
}

export type EnergyFlowContactInput = EnergyFlowContactPort | null | undefined;
export type EnergyFlowGrassTargetInput = EnergyFlowGrassTargetPort | null | undefined;

export function createEnergyFlowContactSample(): EnergyFlowContactSample {
    return {
        active: false,
        ownerPosition: new Vector3(),
        contactPosition: new Vector3(),
        forward: new Vector3(0, 0, 1),
        touchRadius: 0,
        pressure: 0,
        speed: 0,
        chunkX: 0,
        chunkZ: 0,
    };
}

export function createEnergyFlowTargetScratch(): EnergyFlowGrassTarget {
    return {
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
}

export const ENERGY_FLOW_NO_CONTACT_PORT: EnergyFlowContactPort = {
    kind: "energy_flow_contact_port",
    available: false,
    unavailableReason: "No Hero/Grass contact provider attached",
    readContact: (out) => {
        out.active = false;
        out.touchRadius = 0;
        out.pressure = 0;
        out.speed = 0;
        return false;
    },
};

export const ENERGY_FLOW_NO_GRASS_TARGET_PORT: EnergyFlowGrassTargetPort = {
    kind: "energy_flow_grass_target_port",
    available: false,
    unavailableReason: "No Grass energy target provider attached",
    findTarget: () => false,
    resolveTarget: () => false,
};

export function resolveEnergyFlowContactPort(input: EnergyFlowContactInput): EnergyFlowContactPort {
    return input?.kind === "energy_flow_contact_port" ? input : ENERGY_FLOW_NO_CONTACT_PORT;
}

export function resolveEnergyFlowGrassTargetPort(input: EnergyFlowGrassTargetInput): EnergyFlowGrassTargetPort {
    return input?.kind === "energy_flow_grass_target_port" ? input : ENERGY_FLOW_NO_GRASS_TARGET_PORT;
}
