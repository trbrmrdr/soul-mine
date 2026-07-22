import { Vector3 } from "three";
import {
    applyWorldWindConfigInPlace,
    createWorldWindConfig,
    normalizeWorldWindConfig,
    type WorldWindConfig,
    type WorldWindConsumerId,
} from "./WorldWindConfig";

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const EPSILON = 1e-8;

export type WorldWindSampleContext = {
    /** Optional density sampled from WorldMesh/terrain at the same logical position. */
    surfaceDensity01?: number;
    /** Signed world-unit distance above the sampled terrain surface. */
    surfaceDistance?: number;
    /** Cloud slab center in the same logical Y domain as `position`. */
    cloudCenterY?: number;
    /** Half of the real CloudScreenPass slab height. */
    cloudHalfHeight?: number;
};

/**
 * Stable output bag. The system mutates values, but never replaces Vector3 instances.
 * Consumers that retain a sample must create their own bag with createWorldWindSample().
 */
export type WorldWindSample = {
    frame: number;
    enabled: boolean;
    readonly base: Vector3;
    readonly gust: Vector3;
    readonly noise: Vector3;
    readonly density: Vector3;
    readonly final: Vector3;
    density01: number;
    strength01: number;
    gust01: number;
    noise01: number;
    /** Вес домена у поверхности; не зависит от включения физической модуляции профиля. */
    surfaceWeight: number;
    /** Остаточный вес свободного воздуха между Surface и Cloud. */
    airWeight: number;
    /** Вес реального CloudField slab; не зависит от включения физической модуляции. */
    cloudWeight: number;
};

export type WorldWindRuntimeState = {
    enabled: boolean;
    frame: number;
    deltaSeconds: number;
    elapsedSeconds: number;
    sampleCount: number;
    directionToDeg: number;
    baseSpeed: number;
    referenceSpeed: number;
    gustPhase: number;
    noisePhase: number;
    densityPhase: number;
    readonly direction: Vector3;
    readonly base: Vector3;
    /** Integrated world-space pattern displacement; it is not time * current speed. */
    readonly advectionOffset: Vector3;
};

export function createWorldWindSample(): WorldWindSample {
    return {
        frame: -1,
        enabled: false,
        base: new Vector3(),
        gust: new Vector3(),
        noise: new Vector3(),
        density: new Vector3(),
        final: new Vector3(),
        density01: 0,
        strength01: 0,
        gust01: 0,
        noise01: 0,
        surfaceWeight: 0,
        airWeight: 1,
        cloudWeight: 0,
    };
}

function createRuntimeState(): WorldWindRuntimeState {
    return {
        enabled: false,
        frame: 0,
        deltaSeconds: 0,
        elapsedSeconds: 0,
        sampleCount: 0,
        directionToDeg: 0,
        baseSpeed: 0,
        referenceSpeed: 0,
        gustPhase: 0,
        noisePhase: 0,
        densityPhase: 0,
        direction: new Vector3(1, 0, 0),
        base: new Vector3(),
        advectionOffset: new Vector3(),
    };
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth01 = (value: number) => value * value * (3 - 2 * value);

function smoothstep(edge0: number, edge1: number, value: number) {
    if (edge1 <= edge0) return value >= edge1 ? 1 : 0;
    return smooth01(clamp01((value - edge0) / (edge1 - edge0)));
}

function valueNoise3(x: number, y: number, z: number, seed: number) {
    // Mirrors the WebGL1-safe GPU visualization exactly: two continuous
    // incommensurate waves avoid integer/bitwise shader requirements while
    // keeping the field deterministic and genuinely three-dimensional.
    const phaseA = seed * 0.000137;
    const phaseB = seed * 0.000311 + 11.73;
    const waveA = Math.sin(x + y * 1.37 + z * 0.73 + phaseA);
    const waveB = Math.sin(z * 0.79 + x * 1.21 + y * 1.63 + phaseB);
    return 0.5 + 0.25 * (waveA + waveB);
}

function fbm3(x: number, y: number, z: number, seed: number, octaves: number) {
    let amplitude = 0.5;
    let total = 0;
    let weight = 0;
    let frequency = 1;
    for (let octave = 0; octave < octaves; octave += 1) {
        total += valueNoise3(x * frequency, y * frequency, z * frequency, seed + octave * 1013) * amplitude;
        weight += amplitude;
        amplitude *= 0.5;
        frequency *= 2;
    }
    return weight > 0 ? total / weight : 0.5;
}

function clearSample(sample: WorldWindSample, frame: number) {
    sample.frame = frame;
    sample.enabled = false;
    sample.base.set(0, 0, 0);
    sample.gust.set(0, 0, 0);
    sample.noise.set(0, 0, 0);
    sample.density.set(0, 0, 0);
    sample.final.set(0, 0, 0);
    sample.density01 = 0;
    sample.strength01 = 0;
    sample.gust01 = 0;
    sample.noise01 = 0;
    sample.surfaceWeight = 0;
    sample.airWeight = 1;
    sample.cloudWeight = 0;
    return sample;
}

export class WorldWindSystem {
    readonly config: WorldWindConfig;
    readonly runtime: WorldWindRuntimeState = createRuntimeState();
    /** Convenient shared result for call-sites that consume a sample immediately. */
    readonly sample = createWorldWindSample();
    /** Convenient shared result for resolveConsumer(); supply `out` when retaining it. */
    readonly consumerVelocity = new Vector3();

    private readonly _consumerSample = createWorldWindSample();
    private readonly _consumerWorld = new Vector3();
    private readonly _side = new Vector3();
    private readonly _sampleDirection = new Vector3(1, 0, 0);

    constructor(config?: unknown, legacySource?: unknown) {
        this.config = config == null
            ? createWorldWindConfig(legacySource)
            : normalizeWorldWindConfig(config, legacySource);
        this._refreshDerivedState();
    }

    /** Normalizes in place so existing GUI bindings keep their object references. */
    applyConfig(input: unknown = this.config, legacySource?: unknown) {
        applyWorldWindConfigInPlace(this.config, input, legacySource);
        this._refreshDerivedState();
        return this.config;
    }

    /**
     * Advances coherent wind phases once per rendered frame. Pattern offsets are
     * integrated, so changing speed or direction does not teleport the volume.
     */
    beginFrame(deltaSeconds: number, elapsedSeconds?: number) {
        const delta = Math.max(0, Math.min(0.25, Number.isFinite(deltaSeconds) ? deltaSeconds : 0));
        const runtime = this.runtime;
        runtime.frame += 1;
        runtime.deltaSeconds = delta;
        runtime.sampleCount = 0;
        runtime.elapsedSeconds = Number.isFinite(elapsedSeconds)
            ? Number(elapsedSeconds)
            : runtime.elapsedSeconds + delta;

        if (!this.config.enabled) {
            if (runtime.enabled) {
                runtime.enabled = false;
                runtime.base.set(0, 0, 0);
                runtime.baseSpeed = 0;
                runtime.referenceSpeed = 0;
            }
            return runtime;
        }

        this._refreshDerivedState();
        runtime.advectionOffset.addScaledVector(runtime.base, delta);
        if (this.config.gust.enabled) runtime.gustPhase += delta * this.config.gust.speed;
        if (this.config.noise.enabled) runtime.noisePhase += delta * this.config.noise.speed;
        if (this.config.density.enabled) runtime.densityPhase += delta * this.config.density.speed;
        return runtime;
    }

    /** Resets only integrated phases; it does not change config or persisted values. */
    resetIntegration() {
        this.runtime.gustPhase = 0;
        this.runtime.noisePhase = 0;
        this.runtime.densityPhase = 0;
        this.runtime.advectionOffset.set(0, 0, 0);
    }

    sampleWorld(
        /** Logical WorldField position: field X/Z and Y relative to WorldField origin. */
        position: Vector3,
        out: WorldWindSample = this.sample,
        context?: WorldWindSampleContext,
    ): WorldWindSample {
        return this._sampleWorld(position, out, context, false);
    }

    /**
     * Read-only authored preview of the same analytic field. The saved
     * production Enable is ignored without mutating config or runtime; when the
     * owner is Off, integrated phases resolve to their deterministic origin.
     */
    sampleAuthoredWorld(
        position: Vector3,
        out: WorldWindSample = this.sample,
        context?: WorldWindSampleContext,
    ): WorldWindSample {
        return this._sampleWorld(position, out, context, true);
    }

    private _sampleWorld(
        position: Vector3,
        out: WorldWindSample,
        context: WorldWindSampleContext | undefined,
        ignoreProductionEnable: boolean,
    ): WorldWindSample {
        const runtime = this.runtime;
        runtime.sampleCount += 1;
        if (!ignoreProductionEnable && (!runtime.enabled || !this.config.enabled)) {
            return clearSample(out, runtime.frame);
        }

        const config = this.config;
        const verticalProfiles = config.vertical_profiles;
        const staticAuthoredPhase = ignoreProductionEnable
            && (!config.enabled || !runtime.enabled);
        const advectionX = staticAuthoredPhase ? 0 : runtime.advectionOffset.x;
        const advectionY = staticAuthoredPhase ? 0 : runtime.advectionOffset.y;
        const advectionZ = staticAuthoredPhase ? 0 : runtime.advectionOffset.z;
        const gustPhase = staticAuthoredPhase ? 0 : runtime.gustPhase;
        const noisePhase = staticAuthoredPhase ? 0 : runtime.noisePhase;
        const densityPhase = staticAuthoredPhase ? 0 : runtime.densityPhase;
        let speedMultiplier = 1;
        let directionOffsetDeg = 0;
        let variationMultiplier = 1;
        let verticalMultiplier = 1;
        let densityMultiplier = 1;

        const rawSurfaceDistance = context?.surfaceDistance;
        const surfaceWeight = Number.isFinite(rawSurfaceDistance)
            ? 1 - smoothstep(
                verticalProfiles.surface_full_height,
                verticalProfiles.surface_fade_height,
                Math.max(0, Number(rawSurfaceDistance)),
            )
            : 0;
        const cloudCenterY = context?.cloudCenterY;
        const cloudHalfHeight = context?.cloudHalfHeight;
        const cloudOutsideDistance = Number.isFinite(cloudCenterY)
            && Number.isFinite(cloudHalfHeight)
            ? Math.max(
                0,
                Math.abs(position.y - Number(cloudCenterY))
                    - Math.max(0, Number(cloudHalfHeight)),
            )
            : Number.POSITIVE_INFINITY;
        const cloudRawWeight = Number.isFinite(cloudOutsideDistance)
            ? 1 - smoothstep(
                0,
                verticalProfiles.cloud_fade_height,
                cloudOutsideDistance,
            )
            : 0;
        const cloudWeight = cloudRawWeight * (1 - surfaceWeight);
        const airWeight = Math.max(0, 1 - surfaceWeight - cloudWeight);
        out.surfaceWeight = surfaceWeight;
        out.airWeight = airWeight;
        out.cloudWeight = cloudWeight;

        if (verticalProfiles.enabled) {
            const surface = verticalProfiles.surface;
            const air = verticalProfiles.air;
            const cloud = verticalProfiles.cloud;

            speedMultiplier = surface.speed_multiplier * surfaceWeight
                + air.speed_multiplier * airWeight
                + cloud.speed_multiplier * cloudWeight;
            const directionOffsetX = Math.cos(surface.direction_offset_deg * DEG_TO_RAD) * surfaceWeight
                + Math.cos(air.direction_offset_deg * DEG_TO_RAD) * airWeight
                + Math.cos(cloud.direction_offset_deg * DEG_TO_RAD) * cloudWeight;
            const directionOffsetY = Math.sin(surface.direction_offset_deg * DEG_TO_RAD) * surfaceWeight
                + Math.sin(air.direction_offset_deg * DEG_TO_RAD) * airWeight
                + Math.sin(cloud.direction_offset_deg * DEG_TO_RAD) * cloudWeight;
            directionOffsetDeg = Math.atan2(directionOffsetY, directionOffsetX) * RAD_TO_DEG;
            variationMultiplier = surface.variation_multiplier * surfaceWeight
                + air.variation_multiplier * airWeight
                + cloud.variation_multiplier * cloudWeight;
            verticalMultiplier = surface.vertical_multiplier * surfaceWeight
                + air.vertical_multiplier * airWeight
                + cloud.vertical_multiplier * cloudWeight;
            densityMultiplier = surface.density_multiplier * surfaceWeight
                + air.density_multiplier * airWeight
                + cloud.density_multiplier * cloudWeight;
        }

        if (verticalProfiles.enabled) {
            const directionToDeg = ignoreProductionEnable
                ? config.base.direction_to_deg
                : runtime.directionToDeg;
            const directionRadians = (directionToDeg + directionOffsetDeg) * DEG_TO_RAD;
            this._sampleDirection.set(Math.cos(directionRadians), 0, Math.sin(directionRadians));
            out.base.set(
                this._sampleDirection.x * config.base.speed * speedMultiplier,
                config.base.vertical_speed * speedMultiplier * verticalMultiplier,
                this._sampleDirection.z * config.base.speed * speedMultiplier,
            );
        } else if (ignoreProductionEnable) {
            const directionRadians = config.base.direction_to_deg * DEG_TO_RAD;
            this._sampleDirection.set(Math.cos(directionRadians), 0, Math.sin(directionRadians));
            out.base.set(
                this._sampleDirection.x * config.base.speed,
                config.base.vertical_speed,
                this._sampleDirection.z * config.base.speed,
            );
        } else {
            this._sampleDirection.copy(runtime.direction);
            out.base.copy(runtime.base);
        }
        const baseLength = out.base.length();
        out.frame = runtime.frame;
        out.enabled = true;
        out.gust.set(0, 0, 0);
        out.noise.set(0, 0, 0);
        out.density.set(0, 0, 0);
        out.gust01 = 0;
        out.noise01 = 0;

        if (config.gust.enabled && baseLength > EPSILON && config.gust.strength > EPSILON) {
            const scale = config.gust.scale;
            const x = (position.x - advectionX * 0.72) / scale + gustPhase * 0.71;
            const y = (position.y - advectionY * 0.35) / scale
                * config.gust.vertical_scale + gustPhase * 0.23;
            const z = (position.z - advectionZ * 0.72) / scale - gustPhase * 0.43;
            const raw = fbm3(x, y, z, config.gust.seed, 2);
            out.gust01 = Math.pow(smoothstep(0.08, 0.92, raw), config.gust.sharpness);
            const signedStrength = (out.gust01 * 2 - 1) * config.gust.strength;
            out.gust.copy(out.base).multiplyScalar(signedStrength * variationMultiplier);
        }

        if (config.noise.enabled
            && baseLength > EPSILON
            && (config.noise.strength > EPSILON || config.noise.vertical_strength > EPSILON)) {
            const scale = config.noise.scale;
            const advection = config.noise.advection;
            const x = (position.x - advectionX * advection) / scale + noisePhase * 0.37;
            const y = (position.y - advectionY * advection) / scale
                * config.noise.vertical_scale - noisePhase * 0.19;
            const z = (position.z - advectionZ * advection) / scale + noisePhase * 0.53;
            const octaves = config.noise.octaves;
            const lateral = fbm3(x + 17.13, y - 5.7, z + 3.2, config.noise.seed, octaves) * 2 - 1;
            const forward = fbm3(x - 11.8, y + 19.4, z - 7.1, config.noise.seed + 313, octaves) * 2 - 1;
            const vertical = fbm3(x + 4.9, y + 2.6, z + 23.7, config.noise.seed + 719, octaves) * 2 - 1;
            const horizontalSpeed = Math.sqrt(out.base.x * out.base.x + out.base.z * out.base.z);

            this._side.set(-this._sampleDirection.z, 0, this._sampleDirection.x);
            out.noise.copy(this._side).multiplyScalar(
                lateral * horizontalSpeed * config.noise.strength * variationMultiplier,
            );
            out.noise.addScaledVector(
                this._sampleDirection,
                forward * horizontalSpeed * config.noise.strength * 0.35 * variationMultiplier,
            );
            out.noise.y += vertical
                * baseLength
                * config.noise.vertical_strength
                * variationMultiplier
                * verticalMultiplier;
            out.noise01 = clamp01((Math.abs(lateral) + Math.abs(forward) + Math.abs(vertical)) / 3);
        }

        out.final.copy(out.base).add(out.gust).add(out.noise);
        out.density01 = 1;

        if (config.density.enabled) {
            const scale = config.density.scale;
            const x = (position.x - advectionX) / scale + densityPhase * 0.29;
            const y = (position.y - advectionY) / scale
                * config.density.vertical_scale + densityPhase * 0.17;
            const z = (position.z - advectionZ) / scale - densityPhase * 0.41;
            const rawDensity = fbm3(x, y, z, config.density.seed, config.density.octaves);
            const threshold = 1 - config.density.coverage;
            const proceduralDensity = smoothstep(
                threshold - config.density.softness,
                threshold + config.density.softness,
                rawDensity,
            );
            let resolvedDensity = proceduralDensity;
            const externalValue = context?.surfaceDensity01;
            if (config.density.external_mode !== "ignore"
                && Number.isFinite(externalValue)) {
                const externalDensity = clamp01(Number(externalValue));
                const rawSurfaceDistance = context?.surfaceDistance;
                const surfaceInfluence = Number.isFinite(rawSurfaceDistance)
                    ? 1 - smoothstep(
                        config.density.external_surface_full_height,
                        config.density.external_surface_fade_height,
                        Math.max(0, Number(rawSurfaceDistance)),
                    )
                    : 1;
                const externalMix = config.density.external_mix * surfaceInfluence;
                resolvedDensity = config.density.external_mode === "multiply"
                    ? mix(proceduralDensity, proceduralDensity * externalDensity, externalMix)
                    : mix(proceduralDensity, externalDensity, externalMix);
            }
            out.density01 = clamp01(resolvedDensity * densityMultiplier);
            const denseSpeed = config.density.floor
                + (1 - config.density.floor) * out.density01;
            const densitySpeedMultiplier = mix(1, denseSpeed, config.density.influence);
            out.density.copy(out.final).multiplyScalar(densitySpeedMultiplier - 1);
            out.final.add(out.density);
        }

        let referenceSpeedBase = runtime.referenceSpeed;
        if (ignoreProductionEnable) {
            const configuredBaseSpeed = Math.hypot(config.base.speed, config.base.vertical_speed);
            referenceSpeedBase = configuredBaseSpeed * (
                1
                + (config.gust.enabled ? config.gust.strength : 0)
                + (config.noise.enabled
                    ? config.noise.strength + config.noise.vertical_strength
                    : 0)
            );
        }
        const referenceSpeed = verticalProfiles.enabled
            ? referenceSpeedBase
                * speedMultiplier
                * Math.max(1, variationMultiplier, verticalMultiplier)
            : referenceSpeedBase;
        out.strength01 = referenceSpeed > EPSILON
            ? clamp01(out.final.length() / referenceSpeed)
            : 0;
        return out;
    }

    resolveConsumer(
        consumerId: WorldWindConsumerId,
        localVelocity: Vector3,
        position: Vector3,
        out: Vector3 = this.consumerVelocity,
        context?: WorldWindSampleContext,
        worldOut?: Vector3,
    ) {
        const consumer = this.config.consumers[consumerId];
        if (consumer.mode === "off") {
            worldOut?.set(0, 0, 0);
            return out.set(0, 0, 0);
        }
        if (consumer.mode === "local") {
            worldOut?.copy(localVelocity);
            return out.copy(localVelocity);
        }

        const sample = this.sampleWorld(position, this._consumerSample, context);
        this._consumerWorld.copy(sample.base);
        this._consumerWorld.addScaledVector(sample.gust, consumer.gust_response);
        this._consumerWorld.addScaledVector(sample.noise, consumer.noise_response);
        this._consumerWorld.addScaledVector(sample.density, consumer.density_response);
        this._consumerWorld.x *= consumer.response;
        this._consumerWorld.z *= consumer.response;
        this._consumerWorld.y *= consumer.response * consumer.vertical_response;
        worldOut?.copy(this._consumerWorld);

        if (consumer.mode === "blend") {
            return out.copy(localVelocity).lerp(this._consumerWorld, consumer.mix);
        }
        return out.copy(this._consumerWorld);
    }

    private _refreshDerivedState() {
        const runtime = this.runtime;
        if (!this.config.enabled) {
            runtime.enabled = false;
            runtime.base.set(0, 0, 0);
            runtime.baseSpeed = 0;
            runtime.referenceSpeed = 0;
            return;
        }

        const directionRadians = this.config.base.direction_to_deg * DEG_TO_RAD;
        runtime.enabled = true;
        runtime.directionToDeg = this.config.base.direction_to_deg;
        runtime.direction.set(Math.cos(directionRadians), 0, Math.sin(directionRadians)).normalize();
        runtime.base.set(
            runtime.direction.x * this.config.base.speed,
            this.config.base.vertical_speed,
            runtime.direction.z * this.config.base.speed,
        );
        runtime.baseSpeed = runtime.base.length();
        runtime.referenceSpeed = runtime.baseSpeed * (
            1
            + (this.config.gust.enabled ? this.config.gust.strength : 0)
            + (this.config.noise.enabled
                ? this.config.noise.strength + this.config.noise.vertical_strength
                : 0)
        );
    }
}

export default WorldWindSystem;
