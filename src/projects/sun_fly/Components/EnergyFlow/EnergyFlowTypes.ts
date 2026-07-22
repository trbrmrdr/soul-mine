import type { Vector3 } from "three";

/**
 * Логическое состояние энергетического скопления. Числовые значения являются
 * форматом Uint8Array и поэтому не переставляются без миграции runtime-снимков.
 */
export enum EnergyClusterState {
    WAITING = 0,
    WAKING = 1,
    ASSIGNING = 2,
    TRANSIT_TO_BLADE = 3,
    BLADE_TRANSFER = 4,
    CREDIT_TO_BIRD = 5,
    COLLECTED = 6,
    RECOVERY = 7,
}

export const ENERGY_CLUSTER_STATE_COUNT = 8;

export const ENERGY_CLUSTER_STATE_NAMES: readonly string[] = [
    "waiting",
    "waking",
    "assigning",
    "transit_to_blade",
    "blade_transfer",
    "credit_to_bird",
    "collected",
    "recovery",
];

/** Стабильная identity логического скопления в XZ surface-shell. */
export type EnergyClusterId = {
    chunkX: number;
    chunkZ: number;
    clusterIndex: number;
};

/** Стабильная ссылка на production-root Grass, не на compact instance index. */
export type GrassEnergyTargetHandle = {
    chunkX: number;
    chunkZ: number;
    candidateIndex: number;
    topologyRevision: number;
};

export type EnergyBladeFlowDirection = "tip_to_root" | "root_to_tip" | "meet";

/**
 * Переиспользуемое read-only представление одного CPU-скопления. Владелец
 * заполняет переданный объект; JS-объект на каждый cluster в runtime не создаётся.
 */
export type EnergyClusterView = {
    active: boolean;
    slot: number;
    id: EnergyClusterId;
    idHash: number;
    state: EnergyClusterState;
    stateProgress: number;
    sourcePosition: Vector3;
    targetPosition: Vector3;
    /** Optional only for backward-compatible debug views; particle consumers provide it. */
    rootPosition?: Vector3;
    /** Optional only for backward-compatible debug views; particle consumers provide it. */
    tipPosition?: Vector3;
    hasTarget: boolean;
    target: GrassEnergyTargetHandle;
    bladeFlow: EnergyBladeFlowDirection;
    meetAt: number;
    energy: number;
};

export function getEnergyClusterStateName(state: EnergyClusterState) {
    return ENERGY_CLUSTER_STATE_NAMES[state] ?? "unknown";
}

/** Stable unsigned hash для GPU seed/debug; identity остаётся самой тройкой полей. */
export function hashEnergyClusterId(chunkX: number, chunkZ: number, clusterIndex: number) {
    let hash = 2166136261;
    hash = Math.imul(hash ^ (chunkX | 0), 16777619);
    hash = Math.imul(hash ^ (chunkZ | 0), 16777619);
    hash = Math.imul(hash ^ (clusterIndex | 0), 16777619);
    return hash >>> 0;
}

export function clampEnergy01(value: number) {
    if (!Number.isFinite(value)) return 0;
    return Math.max(0, Math.min(1, value));
}
