import { GpuRouteParticleLane } from "./GpuRouteParticleTypes";

export type GpuRouteParticleLaneLayout = {
    routeCount: number;
    collectorCount: number;
    haloCount: number;
    burstCount: number;
};

/** Fixed lane ratios keep style changes out of the topology lifecycle. */
export function getGpuRouteParticleLaneLayout(budget: number): GpuRouteParticleLaneLayout {
    const routeCount = Math.floor(budget * 0.5);
    const collectorCount = Math.floor(budget * 0.25);
    const haloCount = Math.floor(budget * 0.125);
    return {
        routeCount,
        collectorCount,
        haloCount,
        burstCount: budget - routeCount - collectorCount - haloCount,
    };
}

/** Stable integer hash used only while building immutable particle attributes. */
export function hashGpuRouteParticleIndex(value: number) {
    let hash = (value | 0) ^ 0x9e3779b9;
    hash = Math.imul(hash ^ (hash >>> 16), 0x21f0aaad);
    hash = Math.imul(hash ^ (hash >>> 15), 0x735a2d97);
    return (hash ^ (hash >>> 15)) >>> 0;
}

export function gpuRouteParticleHashToUnit(hash: number) {
    // Keep the 24 most useful bits: Float32 stores them exactly.
    return ((hash >>> 8) & 0x00ffffff) / 0x01000000;
}

export type GpuRouteParticlePointLike = {
    x: number;
    y: number;
    z: number;
};

function saturate(value: number) {
    return Math.max(0, Math.min(1, value));
}

function smooth(value: number) {
    const t = saturate(value);
    return t * t * (3 - 2 * t);
}

/**
 * Pure CPU mirror of the shader's AT_TARGET segment endpoints. It is intended
 * for focused endpoint/meeting tests, not for per-particle production updates.
 */
export function sampleGpuRouteParticleSegment(
    out: GpuRouteParticlePointLike,
    source: Readonly<GpuRouteParticlePointLike>,
    target: Readonly<GpuRouteParticlePointLike>,
    progress: number,
    seedA: number,
    seedB: number,
    meetAt = -1,
) {
    const segmentT = smooth(saturate(progress) * 1.3 - saturate(seedB) * 0.3);
    let startX = source.x;
    let startY = source.y;
    let startZ = source.z;
    let endX = target.x;
    let endY = target.y;
    let endZ = target.z;
    if (Number.isFinite(meetAt) && meetAt >= 0 && meetAt <= 1) {
        endX = source.x + (target.x - source.x) * meetAt;
        endY = source.y + (target.y - source.y) * meetAt;
        endZ = source.z + (target.z - source.z) * meetAt;
        if (seedA >= 0.5) {
            startX = target.x;
            startY = target.y;
            startZ = target.z;
        }
    }
    out.x = startX + (endX - startX) * segmentT;
    out.y = startY + (endY - startY) * segmentT;
    out.z = startZ + (endZ - startZ) * segmentT;
    return out;
}

/**
 * Fills one vec4 per visual point: seedA, seedB, routeSlot, numeric lane.
 * This helper is pure/deterministic and can be tested without WebGL or Three.
 */
export function fillGpuRouteParticleStaticData(
    out: Float32Array,
    budget: number,
    routeCapacity: number,
) {
    if (out.length < budget * 4) {
        throw new RangeError("Static particle buffer is smaller than budget * 4");
    }
    const layout = getGpuRouteParticleLaneLayout(budget);
    const routeEnd = layout.routeCount;
    const collectorEnd = routeEnd + layout.collectorCount;
    const haloEnd = collectorEnd + layout.haloCount;

    for (let index = 0; index < budget; index++) {
        let lane = GpuRouteParticleLane.BURST;
        let laneStart = haloEnd;
        let laneCount = layout.burstCount;
        if (index < routeEnd) {
            lane = GpuRouteParticleLane.ROUTE;
            laneStart = 0;
            laneCount = layout.routeCount;
        } else if (index < collectorEnd) {
            lane = GpuRouteParticleLane.COLLECTOR;
            laneStart = routeEnd;
            laneCount = layout.collectorCount;
        } else if (index < haloEnd) {
            lane = GpuRouteParticleLane.HALO;
            laneStart = collectorEnd;
            laneCount = layout.haloCount;
        }

        const localIndex = index - laneStart;
        const routeSlot = Math.min(
            routeCapacity - 1,
            Math.floor(localIndex * routeCapacity / Math.max(1, laneCount)),
        );
        const hashA = hashGpuRouteParticleIndex(index + 1);
        const hashB = hashGpuRouteParticleIndex(index + 0x51f15e);
        const offset = index * 4;
        out[offset] = gpuRouteParticleHashToUnit(hashA);
        out[offset + 1] = gpuRouteParticleHashToUnit(hashB);
        out[offset + 2] = routeSlot;
        out[offset + 3] = lane;
    }
    return layout;
}
