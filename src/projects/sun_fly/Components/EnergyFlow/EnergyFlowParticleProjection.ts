import type { Vector3, WebGLRenderer } from "three";

import {
    GpuRouteParticlePool,
    createGpuRouteParticlePoolConfig,
    type GpuRouteParticlePoolConfig,
} from "../../../../base/particles";

import type { EnergyFlow } from "./EnergyFlow";
import {
    EnergyFlowParticleSource,
    type EnergyFlowParticleBurstSnapshot,
    type EnergyFlowParticlePoseInput,
} from "./EnergyFlowParticleSource";

type ParticleConfigSnapshot = {
    enabled: boolean;
    budget: number;
    routeCapacity: number;
    pointSizePx: number;
    opacity: number;
    routeColor: string | number;
    collectorColor: string | number;
    haloColor: string | number;
    burstColor: string | number;
    renderOrder: number;
    wakeRadius: number;
    routeArc: number;
    routeJitter: number;
    collectorSpiral: number;
    haloRadius: number;
    haloSpeed: number;
    burstDistance: number;
    burstSpread: number;
};

function createSnapshot(config: GpuRouteParticlePoolConfig): ParticleConfigSnapshot {
    return {
        enabled: !config.enabled,
        budget: -1,
        routeCapacity: -1,
        pointSizePx: Number.NaN,
        opacity: Number.NaN,
        routeColor: "",
        collectorColor: "",
        haloColor: "",
        burstColor: "",
        renderOrder: Number.NaN,
        wakeRadius: Number.NaN,
        routeArc: Number.NaN,
        routeJitter: Number.NaN,
        collectorSpiral: Number.NaN,
        haloRadius: Number.NaN,
        haloSpeed: Number.NaN,
        burstDistance: Number.NaN,
        burstSpread: Number.NaN,
    };
}

/**
 * SunFly-owned composition wrapper. It maps persisted EnergyFlow visual config
 * to the generic base pool and keeps the base runtime project-agnostic.
 */
export class EnergyFlowParticleProjection extends GpuRouteParticlePool {
    readonly source: EnergyFlowParticleSource;

    private readonly _flow: EnergyFlow;
    private readonly _snapshot: ParticleConfigSnapshot;

    constructor(flow: EnergyFlow, posePort: EnergyFlowParticlePoseInput = null) {
        const source = new EnergyFlowParticleSource(flow, posePort);
        const poolConfig = createGpuRouteParticlePoolConfig();
        super(poolConfig, source);
        this._flow = flow;
        this.source = source;
        this._snapshot = createSnapshot(poolConfig);
        this.name = "EnergyFlowParticleProjection";
        this._syncProjectConfig(true);
    }

    setPosePort(input: EnergyFlowParticlePoseInput) {
        this.source.setPosePort(input);
    }

    triggerBurst(
        origin: Vector3,
        direction: Vector3,
        strength = 1,
        durationSeconds = 0.55,
        seed = 0,
    ) {
        this.source.triggerBurst(origin, direction, strength, durationSeconds, seed);
    }

    observeBurst(snapshot: EnergyFlowParticleBurstSnapshot | null | undefined) {
        this.source.observeBurst(snapshot);
    }

    override update(renderer: WebGLRenderer, deltaSeconds: number) {
        this._syncProjectConfig(false);
        this.source.advance(deltaSeconds);
        super.update(renderer, deltaSeconds);
    }

    /** Explicit hook for GUI/preset commits; update() also detects external edits. */
    applyEnergyFlowConfig() {
        this._syncProjectConfig(true);
    }

    private _syncProjectConfig(force: boolean) {
        const visual = this._flow.config.particles;
        const style = visual.style;
        const motion = visual.motion;
        const enabled = this._flow.config.enabled === true && visual.enabled === true;
        const routeCapacity = this._flow.getClusterCapacity();
        const snapshot = this._snapshot;
        const changed = force
            || snapshot.enabled !== enabled
            || snapshot.budget !== visual.budget
            || snapshot.routeCapacity !== routeCapacity
            || snapshot.pointSizePx !== style.pointSizePx
            || snapshot.opacity !== style.opacity
            || snapshot.routeColor !== style.routeColor
            || snapshot.collectorColor !== style.collectorColor
            || snapshot.haloColor !== style.haloColor
            || snapshot.burstColor !== style.burstColor
            || snapshot.renderOrder !== style.renderOrder
            || snapshot.wakeRadius !== motion.wakeRadius
            || snapshot.routeArc !== motion.routeArc
            || snapshot.routeJitter !== motion.routeJitter
            || snapshot.collectorSpiral !== motion.collectorSpiral
            || snapshot.haloRadius !== motion.haloRadius
            || snapshot.haloSpeed !== motion.haloSpeed
            || snapshot.burstDistance !== motion.burstDistance
            || snapshot.burstSpread !== motion.burstSpread;
        if (!changed) return;

        const poolConfig = this.config;
        poolConfig.enabled = enabled;
        poolConfig.budget = visual.budget;
        poolConfig.routeCapacity = routeCapacity;
        poolConfig.style = style;
        poolConfig.motion = motion;
        snapshot.enabled = enabled;
        snapshot.budget = visual.budget;
        snapshot.routeCapacity = routeCapacity;
        snapshot.pointSizePx = style.pointSizePx;
        snapshot.opacity = style.opacity;
        snapshot.routeColor = style.routeColor;
        snapshot.collectorColor = style.collectorColor;
        snapshot.haloColor = style.haloColor;
        snapshot.burstColor = style.burstColor;
        snapshot.renderOrder = style.renderOrder;
        snapshot.wakeRadius = motion.wakeRadius;
        snapshot.routeArc = motion.routeArc;
        snapshot.routeJitter = motion.routeJitter;
        snapshot.collectorSpiral = motion.collectorSpiral;
        snapshot.haloRadius = motion.haloRadius;
        snapshot.haloSpeed = motion.haloSpeed;
        snapshot.burstDistance = motion.burstDistance;
        snapshot.burstSpread = motion.burstSpread;
        super.applyConfig();
    }
}
