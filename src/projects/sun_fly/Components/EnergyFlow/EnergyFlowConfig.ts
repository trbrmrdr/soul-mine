import {
    GPU_ROUTE_PARTICLE_MAX_BUDGET,
    GPU_ROUTE_PARTICLE_MIN_BUDGET,
    createGpuRouteParticlePoolConfig,
    normalizeGpuRouteParticlePoolConfigInPlace,
    type GpuRouteParticlePoolConfig,
} from "../../../../base/particles/GpuRouteParticleTypes";
import { SUN_FLY_STORAGE_KEYS } from "../../RuntimeConfig/SunFlyStorageKeys";

export const ENERGY_FLOW_MIN_CLUSTER_CAPACITY = 32;
export const ENERGY_FLOW_MAX_CLUSTER_CAPACITY = 128;
export const ENERGY_FLOW_MAX_NEAREST_POOL_SIZE = 8;
export const ENERGY_FLOW_STORAGE_KEY = SUN_FLY_STORAGE_KEYS.energyFlow;
export const ENERGY_FLOW_SCHEMA_VERSION = 2;

export type EnergyFlowDebugGroupConfig = {
    /** Persisted local D конкретной смысловой группы. */
    enabled: boolean;
};

export type EnergyFlowDebugConfig = {
    capture: EnergyFlowDebugGroupConfig;
    clusters: EnergyFlowDebugGroupConfig;
    assignment: EnergyFlowDebugGroupConfig;
    routes: EnergyFlowDebugGroupConfig;
    blade_transfer: EnergyFlowDebugGroupConfig;
    charge: EnergyFlowDebugGroupConfig;
};

export type EnergyFlowDebugGroupKey = keyof EnergyFlowDebugConfig;

export const ENERGY_FLOW_DEBUG_GROUP_KEYS: readonly EnergyFlowDebugGroupKey[] = [
    "capture",
    "clusters",
    "assignment",
    "routes",
    "blade_transfer",
    "charge",
];

export type EnergyFlowInterval = {
    min: number;
    max: number;
};

/**
 * Project-owned projection config. `routeCapacity` intentionally stays out of
 * persistence: the renderer derives it from canonical `clusters.capacity`.
 */
export type EnergyFlowParticleVisualConfig = Omit<GpuRouteParticlePoolConfig, "routeCapacity">;

export type EnergyFlowConfig = {
    schema_version: number;
    /** Безопасный production master: default Off, update не опрашивает порты. */
    enabled: boolean;
    clusters: {
        /** Число логических CPU-скоплений, а не число GPU-светлячков. */
        capacity: number;
        wake_interval_s: number;
        wake_batch: number;
        energy_per_cluster: number;
    };
    assignment: {
        /** Радиус поиска цели Grass; не является радиусом контакта Hero. */
        search_radius: number;
        /** Детерминированный выбор одной цели из N ближайших accepted roots. */
        nearest_pool_size: number;
        retry_interval_s: number;
    };
    timing: {
        waking_s: number;
        assigning_timeout_s: number;
        /** Canonical route-time interval владельца EnergyFlow. */
        route_duration_s: EnergyFlowInterval;
        credit_to_bird_s: number;
        collected_s: number;
        recovery_s: number;
    };
    charge: {
        capacity: number;
        /** Atomic gameplay cost of one accepted Hero boost. */
        boost_cost: number;
    };
    /** Lightweight GPU projection; gameplay state remains owned by EnergyFlow. */
    particles: EnergyFlowParticleVisualConfig;
    debug: EnergyFlowDebugConfig;
};

function createEnergyFlowParticleVisualDefaults(): EnergyFlowParticleVisualConfig {
    const defaults = createGpuRouteParticlePoolConfig();
    return {
        enabled: true,
        budget: defaults.budget,
        style: { ...defaults.style },
        motion: { ...defaults.motion },
    };
}

export function createEnergyFlowConfigDefaults(): EnergyFlowConfig {
    return {
        schema_version: ENERGY_FLOW_SCHEMA_VERSION,
        enabled: false,
        clusters: {
            capacity: 64,
            wake_interval_s: 0.08,
            wake_batch: 1,
            energy_per_cluster: 0.025,
        },
        assignment: {
            search_radius: 4,
            nearest_pool_size: 4,
            retry_interval_s: 0.12,
        },
        timing: {
            waking_s: 0.18,
            assigning_timeout_s: 1.2,
            route_duration_s: { min: 0.5, max: 0.8 },
            credit_to_bird_s: 0.12,
            collected_s: 0.2,
            recovery_s: 3.5,
        },
        charge: {
            capacity: 1,
            boost_cost: 0.25,
        },
        particles: createEnergyFlowParticleVisualDefaults(),
        debug: {
            capture: { enabled: false },
            clusters: { enabled: false },
            assignment: { enabled: false },
            routes: { enabled: false },
            blade_transfer: { enabled: false },
            charge: { enabled: false },
        },
    };
}

function finiteNumber(value: unknown, fallback: number) {
    const numberValue = Number(value);
    return Number.isFinite(numberValue) ? numberValue : fallback;
}

function clampNumber(value: unknown, fallback: number, min: number, max: number) {
    return Math.max(min, Math.min(max, finiteNumber(value, fallback)));
}

function clampInteger(value: unknown, fallback: number, min: number, max: number) {
    return Math.round(clampNumber(value, fallback, min, max));
}

function objectOrDefaults<T extends object>(value: T | null | undefined, defaults: T): T {
    return value && typeof value === "object" ? value : defaults;
}

function normalizeIntervalInPlace(
    interval: EnergyFlowInterval,
    defaults: EnergyFlowInterval,
    minLimit: number,
    maxLimit: number,
) {
    interval.min = clampNumber(interval.min, defaults.min, minLimit, maxLimit);
    interval.max = clampNumber(interval.max, defaults.max, minLimit, maxLimit);
    if (interval.max < interval.min) interval.max = interval.min;
}

/**
 * Нормализация сохраняет существующие ссылки вложенных config-объектов: это
 * обязательный контракт будущих Tweakpane bindings и linked references.
 */
export function normalizeEnergyFlowConfigInPlace(config: EnergyFlowConfig): EnergyFlowConfig {
    const defaults = createEnergyFlowConfigDefaults();
    const mutable = config as EnergyFlowConfig;
    mutable.schema_version = ENERGY_FLOW_SCHEMA_VERSION;
    mutable.enabled = mutable.enabled === true;

    mutable.clusters = objectOrDefaults(mutable.clusters, defaults.clusters);
    mutable.clusters.capacity = clampInteger(
        mutable.clusters.capacity,
        defaults.clusters.capacity,
        ENERGY_FLOW_MIN_CLUSTER_CAPACITY,
        ENERGY_FLOW_MAX_CLUSTER_CAPACITY,
    );
    mutable.clusters.wake_interval_s = clampNumber(
        mutable.clusters.wake_interval_s,
        defaults.clusters.wake_interval_s,
        0.01,
        5,
    );
    mutable.clusters.wake_batch = clampInteger(
        mutable.clusters.wake_batch,
        defaults.clusters.wake_batch,
        1,
        16,
    );
    mutable.clusters.energy_per_cluster = clampNumber(
        mutable.clusters.energy_per_cluster,
        defaults.clusters.energy_per_cluster,
        0,
        1000,
    );

    mutable.assignment = objectOrDefaults(mutable.assignment, defaults.assignment);
    mutable.assignment.search_radius = clampNumber(
        mutable.assignment.search_radius,
        defaults.assignment.search_radius,
        0.05,
        1000,
    );
    mutable.assignment.nearest_pool_size = clampInteger(
        mutable.assignment.nearest_pool_size,
        defaults.assignment.nearest_pool_size,
        1,
        ENERGY_FLOW_MAX_NEAREST_POOL_SIZE,
    );
    mutable.assignment.retry_interval_s = clampNumber(
        mutable.assignment.retry_interval_s,
        defaults.assignment.retry_interval_s,
        0.01,
        10,
    );

    mutable.timing = objectOrDefaults(mutable.timing, defaults.timing);
    mutable.timing.waking_s = clampNumber(mutable.timing.waking_s, defaults.timing.waking_s, 0, 60);
    mutable.timing.assigning_timeout_s = clampNumber(
        mutable.timing.assigning_timeout_s,
        defaults.timing.assigning_timeout_s,
        0,
        60,
    );
    mutable.timing.route_duration_s = objectOrDefaults(
        mutable.timing.route_duration_s,
        defaults.timing.route_duration_s,
    );
    normalizeIntervalInPlace(mutable.timing.route_duration_s, defaults.timing.route_duration_s, 0, 60);
    mutable.timing.credit_to_bird_s = clampNumber(
        mutable.timing.credit_to_bird_s,
        defaults.timing.credit_to_bird_s,
        0,
        60,
    );
    mutable.timing.collected_s = clampNumber(mutable.timing.collected_s, defaults.timing.collected_s, 0, 60);
    mutable.timing.recovery_s = clampNumber(mutable.timing.recovery_s, defaults.timing.recovery_s, 0, 3600);

    mutable.charge = objectOrDefaults(mutable.charge, defaults.charge);
    mutable.charge.capacity = clampNumber(mutable.charge.capacity, defaults.charge.capacity, 0.0001, 1000000);
    mutable.charge.boost_cost = clampNumber(
        mutable.charge.boost_cost,
        defaults.charge.boost_cost,
        0,
        1000000,
    );

    mutable.particles = objectOrDefaults(mutable.particles, defaults.particles);
    mutable.particles.style = objectOrDefaults(mutable.particles.style, defaults.particles.style);
    mutable.particles.motion = objectOrDefaults(mutable.particles.motion, defaults.particles.motion);
    // Reuse the base normalizer without persisting a second route-capacity owner.
    normalizeGpuRouteParticlePoolConfigInPlace({
        ...mutable.particles,
        style: mutable.particles.style,
        motion: mutable.particles.motion,
        routeCapacity: mutable.clusters.capacity,
    });
    mutable.particles.enabled = mutable.particles.enabled === true;
    mutable.particles.budget = clampInteger(
        mutable.particles.budget,
        defaults.particles.budget,
        GPU_ROUTE_PARTICLE_MIN_BUDGET,
        GPU_ROUTE_PARTICLE_MAX_BUDGET,
    );

    mutable.debug = objectOrDefaults(mutable.debug, defaults.debug);
    mutable.debug.capture = objectOrDefaults(mutable.debug.capture, defaults.debug.capture);
    mutable.debug.clusters = objectOrDefaults(mutable.debug.clusters, defaults.debug.clusters);
    mutable.debug.assignment = objectOrDefaults(mutable.debug.assignment, defaults.debug.assignment);
    mutable.debug.routes = objectOrDefaults(mutable.debug.routes, defaults.debug.routes);
    mutable.debug.blade_transfer = objectOrDefaults(
        mutable.debug.blade_transfer,
        defaults.debug.blade_transfer,
    );
    mutable.debug.charge = objectOrDefaults(mutable.debug.charge, defaults.debug.charge);
    mutable.debug.capture.enabled = mutable.debug.capture.enabled === true;
    mutable.debug.clusters.enabled = mutable.debug.clusters.enabled === true;
    mutable.debug.assignment.enabled = mutable.debug.assignment.enabled === true;
    mutable.debug.routes.enabled = mutable.debug.routes.enabled === true;
    mutable.debug.blade_transfer.enabled = mutable.debug.blade_transfer.enabled === true;
    mutable.debug.charge.enabled = mutable.debug.charge.enabled === true;
    return mutable;
}

/** Root/parent D не хранится в config: Tweakpane агрегирует эти локальные флаги. */
export function isAnyEnergyFlowDebugGroupEnabled(debug: EnergyFlowDebugConfig) {
    for (let index = 0; index < ENERGY_FLOW_DEBUG_GROUP_KEYS.length; index++) {
        if (debug[ENERGY_FLOW_DEBUG_GROUP_KEYS[index]].enabled) return true;
    }
    return false;
}

export function isEnergyFlowDebugGroupEnabled(debug: EnergyFlowDebugConfig, key: string) {
    for (let index = 0; index < ENERGY_FLOW_DEBUG_GROUP_KEYS.length; index++) {
        const groupKey = ENERGY_FLOW_DEBUG_GROUP_KEYS[index];
        if (groupKey === key) return debug[groupKey].enabled;
    }
    return false;
}
