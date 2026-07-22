/**
 * Generic phases understood by {@link GpuRouteParticlePool}. Project adapters
 * translate their own state machines to this small visual contract.
 */
export enum GpuRouteParticlePhase {
    HIDDEN = 0,
    WAKE = 1,
    TO_TARGET = 2,
    AT_TARGET = 3,
    TO_COLLECTOR = 4,
    COLLECTED = 5,
}

/** Static visual lanes. Every lane is a slice of one GPU point pool. */
export enum GpuRouteParticleLane {
    ROUTE = 0,
    COLLECTOR = 1,
    HALO = 2,
    BURST = 3,
}

export const GPU_ROUTE_PARTICLE_MAX_ROUTES = 128;
export const GPU_ROUTE_PARTICLE_MIN_BUDGET = 8;
export const GPU_ROUTE_PARTICLE_MAX_BUDGET = 65536;

export type GpuRouteParticlePoolConfig = {
    /** Disabled pools release geometry, materials and DataTextures. */
    enabled: boolean;
    /** Total number of visual GPU points shared by all four lanes. */
    budget: number;
    /** Capacity of the small abstract route table sampled in the vertex shader. */
    routeCapacity: number;
    style: {
        pointSizePx: number;
        opacity: number;
        routeColor: string | number;
        collectorColor: string | number;
        haloColor: string | number;
        burstColor: string | number;
        renderOrder: number;
    };
    motion: {
        wakeRadius: number;
        routeArc: number;
        routeJitter: number;
        collectorSpiral: number;
        haloRadius: number;
        haloSpeed: number;
        burstDistance: number;
        burstSpread: number;
    };
};

export function createGpuRouteParticlePoolConfig(): GpuRouteParticlePoolConfig {
    return {
        enabled: false,
        budget: 4096,
        routeCapacity: 64,
        style: {
            pointSizePx: 8,
            opacity: 0.9,
            routeColor: "#91f6ff",
            collectorColor: "#fff2a6",
            haloColor: "#ffe27a",
            burstColor: "#fff7d6",
            renderOrder: 36,
        },
        motion: {
            wakeRadius: 0.35,
            routeArc: 0.55,
            routeJitter: 0.12,
            collectorSpiral: 0.22,
            haloRadius: 0.3,
            haloSpeed: 1.4,
            burstDistance: 3,
            burstSpread: 0.7,
        },
    };
}

function finiteNumber(value: unknown, fallback: number) {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : fallback;
}

/**
 * Keeps the caller-owned config object and its nested references stable.
 * Persistence and GUI ownership intentionally remain outside the base pool.
 */
export function normalizeGpuRouteParticlePoolConfigInPlace(config: GpuRouteParticlePoolConfig) {
    const defaults = createGpuRouteParticlePoolConfig();
    config.enabled = config.enabled === true;
    config.routeCapacity = Math.max(
        1,
        Math.min(GPU_ROUTE_PARTICLE_MAX_ROUTES, Math.floor(finiteNumber(config.routeCapacity, defaults.routeCapacity))),
    );
    // Half of the static pool belongs to the route lane. Keep at least one
    // route point for every logical slot, even for hand-edited tiny configs.
    const minimumCoveringBudget = Math.max(
        GPU_ROUTE_PARTICLE_MIN_BUDGET,
        config.routeCapacity * 2,
    );
    config.budget = Math.max(
        minimumCoveringBudget,
        Math.min(GPU_ROUTE_PARTICLE_MAX_BUDGET, Math.floor(finiteNumber(config.budget, defaults.budget))),
    );

    if (!config.style || typeof config.style !== "object") config.style = defaults.style;
    config.style.pointSizePx = Math.max(0, Math.min(256, finiteNumber(config.style.pointSizePx, defaults.style.pointSizePx)));
    config.style.opacity = Math.max(0, Math.min(1, finiteNumber(config.style.opacity, defaults.style.opacity)));
    config.style.routeColor = config.style.routeColor ?? defaults.style.routeColor;
    config.style.collectorColor = config.style.collectorColor ?? defaults.style.collectorColor;
    config.style.haloColor = config.style.haloColor ?? defaults.style.haloColor;
    config.style.burstColor = config.style.burstColor ?? defaults.style.burstColor;
    config.style.renderOrder = finiteNumber(config.style.renderOrder, defaults.style.renderOrder);

    if (!config.motion || typeof config.motion !== "object") config.motion = defaults.motion;
    config.motion.wakeRadius = Math.max(0, finiteNumber(config.motion.wakeRadius, defaults.motion.wakeRadius));
    config.motion.routeArc = Math.max(0, finiteNumber(config.motion.routeArc, defaults.motion.routeArc));
    config.motion.routeJitter = Math.max(0, finiteNumber(config.motion.routeJitter, defaults.motion.routeJitter));
    config.motion.collectorSpiral = Math.max(0, finiteNumber(config.motion.collectorSpiral, defaults.motion.collectorSpiral));
    config.motion.haloRadius = Math.max(0, finiteNumber(config.motion.haloRadius, defaults.motion.haloRadius));
    config.motion.haloSpeed = finiteNumber(config.motion.haloSpeed, defaults.motion.haloSpeed);
    config.motion.burstDistance = Math.max(0, finiteNumber(config.motion.burstDistance, defaults.motion.burstDistance));
    config.motion.burstSpread = Math.max(0, finiteNumber(config.motion.burstSpread, defaults.motion.burstSpread));
    return config;
}

/**
     * Caller-owned frame packed into three RGBA float rows. Public typed arrays are
     * exposed for DataTexture binding; producers should normally use writeRoute().
     * routeMeta.w is a generic meeting coordinate: -1 means ordinary source→target
     * traversal, while 0..1 makes particles converge from both segment ends.
 */
export class GpuRouteParticleFrame {
    readonly sourcePhase: Float32Array;
    readonly targetProgress: Float32Array;
    readonly routeMeta: Float32Array;

    activeRouteCount = 0;
    collectorX = 0;
    collectorY = 0;
    collectorZ = 0;
    collectorCharge = 0;
    burstOriginX = 0;
    burstOriginY = 0;
    burstOriginZ = 0;
    burstDirectionX = 0;
    burstDirectionY = 0;
    burstDirectionZ = 1;
    burstProgress = 1;
    burstStrength = 0;
    burstSeed = 0;

    constructor(readonly capacity: number) {
        this.sourcePhase = new Float32Array(capacity * 4);
        this.targetProgress = new Float32Array(capacity * 4);
        this.routeMeta = new Float32Array(capacity * 4);
    }

    reset() {
        this.sourcePhase.fill(0);
        this.targetProgress.fill(0);
        this.routeMeta.fill(0);
        this.activeRouteCount = 0;
        this.collectorX = 0;
        this.collectorY = 0;
        this.collectorZ = 0;
        this.collectorCharge = 0;
        this.burstOriginX = 0;
        this.burstOriginY = 0;
        this.burstOriginZ = 0;
        this.burstDirectionX = 0;
        this.burstDirectionY = 0;
        this.burstDirectionZ = 1;
        this.burstProgress = 1;
        this.burstStrength = 0;
        this.burstSeed = 0;
    }

    writeRoute(
        index: number,
        phase: GpuRouteParticlePhase,
        progress: number,
        sourceX: number,
        sourceY: number,
        sourceZ: number,
        targetX: number,
        targetY: number,
        targetZ: number,
        seed: number,
        intensity = 1,
        meetAt = -1,
    ) {
        if (!Number.isInteger(index) || index < 0 || index >= this.capacity) return false;
        const offset = index * 4;
        const visiblePhase = phase >= GpuRouteParticlePhase.WAKE
            && phase <= GpuRouteParticlePhase.COLLECTED
            ? phase
            : GpuRouteParticlePhase.HIDDEN;
        this.sourcePhase[offset] = Number.isFinite(sourceX) ? sourceX : 0;
        this.sourcePhase[offset + 1] = Number.isFinite(sourceY) ? sourceY : 0;
        this.sourcePhase[offset + 2] = Number.isFinite(sourceZ) ? sourceZ : 0;
        this.sourcePhase[offset + 3] = visiblePhase;
        this.targetProgress[offset] = Number.isFinite(targetX) ? targetX : 0;
        this.targetProgress[offset + 1] = Number.isFinite(targetY) ? targetY : 0;
        this.targetProgress[offset + 2] = Number.isFinite(targetZ) ? targetZ : 0;
        this.targetProgress[offset + 3] = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
        this.routeMeta[offset] = Number.isFinite(seed) ? seed : 0;
        this.routeMeta[offset + 1] = Math.max(0, Number.isFinite(intensity) ? intensity : 0);
        this.routeMeta[offset + 2] = visiblePhase === GpuRouteParticlePhase.HIDDEN ? 0 : 1;
        this.routeMeta[offset + 3] = Number.isFinite(meetAt) && meetAt >= 0 && meetAt <= 1
            ? meetAt
            : -1;
        if (visiblePhase !== GpuRouteParticlePhase.HIDDEN) this.activeRouteCount++;
        return true;
    }

    setCollector(x: number, y: number, z: number, charge: number) {
        this.collectorX = Number.isFinite(x) ? x : 0;
        this.collectorY = Number.isFinite(y) ? y : 0;
        this.collectorZ = Number.isFinite(z) ? z : 0;
        this.collectorCharge = Math.max(0, Math.min(1, Number.isFinite(charge) ? charge : 0));
    }

    setBurst(
        originX: number,
        originY: number,
        originZ: number,
        directionX: number,
        directionY: number,
        directionZ: number,
        progress: number,
        strength: number,
        seed = 0,
    ) {
        this.burstOriginX = Number.isFinite(originX) ? originX : 0;
        this.burstOriginY = Number.isFinite(originY) ? originY : 0;
        this.burstOriginZ = Number.isFinite(originZ) ? originZ : 0;
        this.burstDirectionX = Number.isFinite(directionX) ? directionX : 0;
        this.burstDirectionY = Number.isFinite(directionY) ? directionY : 0;
        this.burstDirectionZ = Number.isFinite(directionZ) ? directionZ : 1;
        this.burstProgress = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 1));
        this.burstStrength = Math.max(0, Number.isFinite(strength) ? strength : 0);
        this.burstSeed = Number.isFinite(seed) ? seed : 0;
    }
}

export interface GpuRouteParticleSourcePort {
    readonly kind: "gpu_route_particle_source_port";
    readonly available: boolean;
    readonly unavailableReason: string | null;
    /** Number of route records the producer may write. Must be <= frame capacity. */
    readonly capacity: number;
    /** Producer writes into the retained frame and must not replace its arrays. */
    writeFrame(out: GpuRouteParticleFrame): boolean;
}

export type GpuRouteParticleSourceInput = GpuRouteParticleSourcePort | null | undefined;

export const GPU_ROUTE_PARTICLE_NO_SOURCE: GpuRouteParticleSourcePort = {
    kind: "gpu_route_particle_source_port",
    available: false,
    unavailableReason: "No route particle source attached",
    capacity: 0,
    writeFrame: () => false,
};

export function resolveGpuRouteParticleSourcePort(input: GpuRouteParticleSourceInput) {
    return input?.kind === "gpu_route_particle_source_port"
        ? input
        : GPU_ROUTE_PARTICLE_NO_SOURCE;
}
