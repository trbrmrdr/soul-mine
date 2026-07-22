import { Vector3 } from "three";

import type {
    GrassEnergyTransferConfig,
    GrassEnergyTransferFlow,
} from "./GrassConfig";

export const GRASS_ENERGY_TARGET_POOL_LIMIT = 8;

export type GrassResolvedEnergyContact = {
    readonly revision: number;
    readonly available: boolean;
    readonly active: boolean;
    readonly unavailableReason: string | null;
    /** Стабильный owner-buffer: consumer копирует его и никогда не изменяет. */
    readonly worldPosition: Vector3;
    /** Стабильный owner-buffer: consumer копирует его и никогда не изменяет. */
    readonly forward: Vector3;
    readonly fieldX: number;
    readonly fieldZ: number;
    readonly chunkX: number;
    readonly chunkZ: number;
    readonly radius: number;
    readonly softness: number;
    /** Итоговое давление контакта до пространственного затухания stamp. */
    readonly pressure: number;
    /** Максимальный фактический production stamp, записанный в этом Grass update. */
    readonly strength: number;
    readonly speed: number;
};

export type GrassEnergySurfaceSnapshot = {
    readonly revision: number;
    readonly transfer: {
        readonly durationSeconds: number;
        readonly flow: GrassEnergyTransferFlow;
        readonly meetAt: number;
    };
    readonly contact: GrassResolvedEnergyContact;
};

export interface GrassEnergySurfacePort {
    readonly kind: "grass_energy_surface_port";
    readonly available: boolean;
    readonly unavailableReason: string | null;
    /** Стабильный read-only snapshot, обновляемый owner-ом Grass один раз за frame. */
    getSnapshot(): Readonly<GrassEnergySurfaceSnapshot>;
}

type MutableGrassResolvedEnergyContact = {
    -readonly [Key in keyof GrassResolvedEnergyContact]: GrassResolvedEnergyContact[Key];
};

type MutableGrassEnergySurfaceSnapshot = {
    revision: number;
    transfer: {
        durationSeconds: number;
        flow: GrassEnergyTransferFlow;
        meetAt: number;
    };
    contact: MutableGrassResolvedEnergyContact;
};

/**
 * Grass-owned publisher snapshot-а. Он переиспользует один объект и два Vector3;
 * чтение порта ничего не выделяет и не обращается к debug state.
 */
export class GrassEnergySurfaceState implements GrassEnergySurfacePort {
    readonly kind = "grass_energy_surface_port" as const;

    private readonly _snapshot: MutableGrassEnergySurfaceSnapshot = {
        revision: 0,
        transfer: {
            durationSeconds: 0,
            flow: "tip_to_root",
            meetAt: 1,
        },
        contact: {
            revision: 0,
            available: false,
            active: false,
            unavailableReason: "Grass update has not published a contact sample",
            worldPosition: new Vector3(),
            forward: new Vector3(0, 0, 1),
            fieldX: 0,
            fieldZ: 0,
            chunkX: 0,
            chunkZ: 0,
            radius: 0,
            softness: 0,
            pressure: 0,
            strength: 0,
            speed: 0,
        },
    };

    get available() {
        return this._snapshot.contact.available;
    }

    get unavailableReason() {
        return this._snapshot.contact.unavailableReason;
    }

    beginFrame(config: GrassEnergyTransferConfig, unavailableReason: string) {
        const snapshot = this._snapshot;
        snapshot.revision++;
        snapshot.transfer.durationSeconds = config.duration;
        snapshot.transfer.flow = config.flow;
        snapshot.transfer.meetAt = config.meet_at;

        const contact = snapshot.contact;
        contact.revision = snapshot.revision;
        contact.available = false;
        contact.active = false;
        contact.unavailableReason = unavailableReason;
        contact.worldPosition.set(0, 0, 0);
        contact.forward.set(0, 0, 1);
        contact.fieldX = 0;
        contact.fieldZ = 0;
        contact.chunkX = 0;
        contact.chunkZ = 0;
        contact.radius = 0;
        contact.softness = 0;
        contact.pressure = 0;
        contact.strength = 0;
        contact.speed = 0;
    }

    publishContact(source: GrassResolvedEnergyContact) {
        const contact = this._snapshot.contact;
        contact.available = source.available;
        contact.active = source.active;
        contact.unavailableReason = source.unavailableReason;
        contact.worldPosition.copy(source.worldPosition);
        contact.forward.copy(source.forward);
        contact.fieldX = source.fieldX;
        contact.fieldZ = source.fieldZ;
        contact.chunkX = source.chunkX;
        contact.chunkZ = source.chunkZ;
        contact.radius = source.radius;
        contact.softness = source.softness;
        contact.pressure = source.pressure;
        contact.strength = source.strength;
        contact.speed = source.speed;
    }

    getSnapshot(): Readonly<GrassEnergySurfaceSnapshot> {
        return this._snapshot;
    }
}

export type GrassEnergyTargetHandle = {
    chunkX: number;
    chunkZ: number;
    candidateIndex: number;
    topologyRevision: number;
};

export type GrassEnergyTargetRequest = {
    sourcePosition: Vector3;
    searchRadius: number;
    stableSeed: number;
    nearestPoolSize: number;
};

export type GrassEnergyTarget = {
    handle: GrassEnergyTargetHandle;
    /** Статический production-root; caller владеет Vector3 и переиспользует его. */
    rootPosition: Vector3;
    /** Статический production-tip; wind/bend появится на этапе общего GLSL. */
    tipPosition: Vector3;
    /** Выбранная точка входа: tip либо meetAt между опубликованными endpoints. */
    position: Vector3;
    transferDurationSeconds: number;
    bladeFlow: GrassEnergyTransferFlow;
    meetAt: number;
};

export interface GrassEnergyTargetPort {
    readonly kind: "grass_energy_target_port";
    readonly available: boolean;
    readonly unavailableReason: string | null;
    /** Событийный локальный поиск только по retained chunks внутри searchRadius. */
    findTarget(request: GrassEnergyTargetRequest, out: GrassEnergyTarget): boolean;
    /** Детерминированный O(1) resolve identity кандидата с проверкой topology. */
    resolveTarget(handle: GrassEnergyTargetHandle, out: GrassEnergyTarget): boolean;
}

export type GrassEnergyTargetPortSource = {
    isAvailable(): boolean;
    getUnavailableReason(): string | null;
    findTarget(request: GrassEnergyTargetRequest, out: GrassEnergyTarget): boolean;
    resolveTarget(handle: GrassEnergyTargetHandle, out: GrassEnergyTarget): boolean;
};

/** Стабильная обёртка порта; source может внутренне заменить renderer. */
export function createGrassEnergyTargetPort(source: GrassEnergyTargetPortSource): GrassEnergyTargetPort {
    return {
        kind: "grass_energy_target_port",
        get available() {
            return source.isAvailable();
        },
        get unavailableReason() {
            return source.getUnavailableReason();
        },
        findTarget: (request, out) => source.findTarget(request, out),
        resolveTarget: (handle, out) => source.resolveTarget(handle, out),
    };
}
