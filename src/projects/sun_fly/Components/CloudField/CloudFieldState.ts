import {
    ClampToEdgeWrapping,
    LinearFilter,
    NoBlending,
    RGBAFormat,
    ShaderMaterial,
    Texture,
    UnsignedByteType,
    Vector2,
    Vector4,
    WebGLRenderer,
    WebGLRenderTarget,
} from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass";

import { CloudFieldStateConfig } from "./CloudFieldStateConfig";

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

const STATE_VERTEX = `
    varying vec2 vUv;
    void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
    }
`;

const STATE_FRAGMENT = `
    precision highp float;
    varying vec2 vUv;

    uniform sampler2D uPrevious;
    uniform float uHasPrevious;
    uniform vec2 uPreviousCenter;
    uniform vec2 uCenter;
    uniform float uWorldSize;
    uniform float uDelta;
    uniform float uTime;
    uniform vec2 uWindDirection;
    uniform float uWindSpeed;
    uniform vec2 uWindOffset;
    uniform float uUseWindOffset;
    uniform float uFrequency;
    uniform float uCoverage;
    uniform float uOpenSky;
    uniform float uSeed;
    uniform float uRefillSpeed;
    uniform float uObstacleCount;
    uniform vec4 uObstacles[8];
    uniform vec4 uObstacleMeta[8];
    uniform float uObstaclePadding;
    uniform float uObstacleStrength;

    float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33 + uSeed * 0.013);
        return fract((p3.x + p3.y) * p3.z);
    }

    float valueNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash12(i);
        float b = hash12(i + vec2(1.0, 0.0));
        float c = hash12(i + vec2(0.0, 1.0));
        float d = hash12(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }

    float fbm3(vec2 p) {
        float value = 0.0;
        float amplitude = 0.57;
        for (int i = 0; i < 3; i++) {
            value += valueNoise(p) * amplitude;
            p = p * 2.03 + vec2(17.1, -9.7);
            amplitude *= 0.48;
        }
        return value;
    }

    vec4 createBaseState(vec2 fieldPos) {
        vec2 wind = mix(
            uTime * uWindSpeed * uWindDirection,
            uWindOffset,
            clamp(uUseWindOffset, 0.0, 1.0)
        ) * 8.0;
        vec2 p = (fieldPos - wind) * max(0.002, uFrequency * 0.92);
        float macro = fbm3(p + uSeed * vec2(0.17, -0.11));
        float threshold = mix(0.76, 0.39, clamp(uCoverage, 0.0, 1.0));
        float coverage = smoothstep(threshold - 0.09, threshold + 0.09, macro);
        float gap = valueNoise(p * 0.42 + vec2(43.7, -19.3));
        float gapKeep = smoothstep(0.16 + clamp(uOpenSky, 0.0, 1.0) * 0.34, 0.72, gap);
        coverage *= mix(1.0, gapKeep, clamp(uOpenSky, 0.0, 1.0));
        float cloudType = fbm3(p * 0.53 + vec2(-31.4, 27.8));
        return vec4(clamp(coverage, 0.0, 1.0), clamp(cloudType, 0.0, 1.0), 0.0, 0.0);
    }

    void resolveIslandObstacles(
        vec2 fieldPos,
        inout vec2 advection,
        out float occupancy,
        out float flowBand
    ) {
        occupancy = 0.0;
        flowBand = 0.0;
        for (int i = 0; i < 8; i++) {
            if (float(i) >= uObstacleCount) continue;
            vec4 obstacle = uObstacles[i];
            vec4 meta = uObstacleMeta[i];
            vec2 radius = max(obstacle.zw, vec2(0.0001));
            vec2 axis = normalize(meta.xy + vec2(0.000001, 0.0));
            vec2 side = vec2(-axis.y, axis.x);
            vec2 delta = fieldPos - obstacle.xy;
            vec2 local = vec2(dot(delta, axis), dot(delta, side));
            vec2 ellipse = local / radius;
            float distanceToCenter = length(ellipse);
            float presence = clamp(meta.z, 0.0, 1.0);
            float inside = 1.0 - smoothstep(0.92, 1.04, distanceToCenter);
            float outer = 1.0 - smoothstep(
                1.0,
                1.0 + max(0.01, uObstaclePadding),
                distanceToCenter
            );
            float band = outer * smoothstep(0.72, 1.0, distanceToCenter) * presence;
            occupancy = max(occupancy, inside * presence);
            flowBand = max(flowBand, band);

            vec2 gradientLocal = vec2(
                local.x / max(0.0001, radius.x * radius.x),
                local.y / max(0.0001, radius.y * radius.y)
            );
            vec2 normal = normalize(
                axis * gradientLocal.x + side * gradientLocal.y + vec2(0.000001, 0.0)
            );
            vec2 tangent = vec2(-normal.y, normal.x);
            if (dot(tangent, advection) < 0.0) tangent = -tangent;
            vec2 deflected = tangent * length(advection);
            advection = mix(
                advection,
                deflected,
                clamp(band * uObstacleStrength, 0.0, 1.0)
            );
        }
    }

    void main() {
        vec2 fieldPos = uCenter + (vUv - 0.5) * uWorldSize;
        vec2 windDelta = uWindDirection * uWindSpeed * 8.0 * uDelta;
        float obstacleOccupancy;
        float obstacleFlowBand;
        resolveIslandObstacles(
            fieldPos,
            windDelta,
            obstacleOccupancy,
            obstacleFlowBand
        );
        vec2 previousUv = (fieldPos - windDelta - uPreviousCenter) / uWorldSize + 0.5;
        bool previousInside = uHasPrevious > 0.5
            && all(greaterThanEqual(previousUv, vec2(0.0)))
            && all(lessThanEqual(previousUv, vec2(1.0)));

        vec4 baseState = createBaseState(fieldPos);
        vec4 state = previousInside ? texture2D(uPrevious, previousUv) : baseState;
        float refill = 1.0 - exp(-max(0.0, uRefillSpeed) * max(0.0, uDelta));
        state.rg = mix(state.rg, baseState.rg, refill);
        state.r *= 1.0 - clamp(obstacleOccupancy * uObstacleStrength, 0.0, 1.0);
        state.b = clamp(obstacleOccupancy * uObstacleStrength, 0.0, 1.0);
        state.a = clamp(obstacleFlowBand * uObstacleStrength, 0.0, 1.0);

        gl_FragColor = clamp(state, 0.0, 1.0);
    }
`;

export type CloudFieldStateSyncInput = {
    config: CloudFieldStateConfig;
    time: number;
    centerField: Vector2;
    worldSize: number;
    windDirection: Vector2;
    windSpeed: number;
    /** Integrated XZ displacement. Avoids time*currentSpeed phase jumps. */
    windOffset?: Vector2 | null;
    frequency: number;
    coverage: number;
    openSky: number;
    seed: number;
    obstacles?: readonly CloudFieldStateObstacle[];
    /** True while the opt-in IslandField obstacle source itself is active. */
    islandObstacleSourceActive?: boolean;
};

export type CloudFieldStateObstacle = {
    centerX: number;
    centerZ: number;
    radiusX: number;
    radiusZ: number;
    axisX: number;
    axisZ: number;
    fade: number;
};

export class CloudFieldState {
    updateCount = 0;
    updateMs = 0;
    resolution = 0;
    worldSize = 0;
    memoryKiB = 0;

    private readonly _material: ShaderMaterial;
    private readonly _quad: FullScreenQuad;
    private _readTarget: WebGLRenderTarget | null = null;
    private _writeTarget: WebGLRenderTarget | null = null;
    private _hasPrevious = false;
    private _lastUpdateTime: number | null = null;
    private _structuralKey = "";
    private readonly _center = new Vector2();
    private readonly _previousCenter = new Vector2();
    private readonly _windDirection = new Vector2(1, 0);
    private _config: CloudFieldStateConfig | null = null;
    private _time = 0;

    constructor() {
        this._material = new ShaderMaterial({
            uniforms: {
                uPrevious: { value: null },
                uHasPrevious: { value: 0 },
                uPreviousCenter: { value: new Vector2() },
                uCenter: { value: new Vector2() },
                uWorldSize: { value: 1 },
                uDelta: { value: 0 },
                uTime: { value: 0 },
                uWindDirection: { value: new Vector2(1, 0) },
                uWindSpeed: { value: 0 },
                uWindOffset: { value: new Vector2() },
                uUseWindOffset: { value: 0 },
                uFrequency: { value: 0.032 },
                uCoverage: { value: 0.38 },
                uOpenSky: { value: 0.58 },
                uSeed: { value: 7 },
                uRefillSpeed: { value: 0.045 },
                uObstacleCount: { value: 0 },
                uObstacles: { value: Array.from({ length: 8 }, () => new Vector4()) },
                uObstacleMeta: { value: Array.from({ length: 8 }, () => new Vector4(1, 0, 0, 0)) },
                uObstaclePadding: { value: 0.35 },
                uObstacleStrength: { value: 0 },
            },
            vertexShader: STATE_VERTEX,
            fragmentShader: STATE_FRAGMENT,
            blending: NoBlending,
            depthTest: false,
            depthWrite: false,
        });
        this._quad = new FullScreenQuad(this._material);
    }

    sync(input: CloudFieldStateSyncInput) {
        this._config = input.config;
        this._time = input.time;
        this._center.copy(input.centerField);
        this.worldSize = Math.max(1, input.worldSize);
        this._windDirection.copy(input.windDirection);

        const structuralKey = [
            input.config.resolution,
            this.worldSize.toFixed(4),
            input.frequency.toFixed(6),
            input.coverage.toFixed(5),
            input.openSky.toFixed(5),
            input.seed.toFixed(4),
            // Source lifecycle меняет историю один раз; пустой текущий slab не
            // считается Off. limit/padding остаются live uniforms.
            input.config.island_obstacles_enabled
                && input.islandObstacleSourceActive === true ? 1 : 0,
        ].join("|");
        if (this._structuralKey && this._structuralKey !== structuralKey) {
            this.reset();
        }
        this._structuralKey = structuralKey;

        const uniforms = this._material.uniforms;
        uniforms.uTime.value = input.time;
        uniforms.uWorldSize.value = this.worldSize;
        (uniforms.uCenter.value as Vector2).copy(this._center);
        (uniforms.uWindDirection.value as Vector2).copy(this._windDirection);
        uniforms.uWindSpeed.value = Math.max(0, input.windSpeed);
        if (input.windOffset) {
            (uniforms.uWindOffset.value as Vector2).copy(input.windOffset);
            uniforms.uUseWindOffset.value = 1;
        } else {
            (uniforms.uWindOffset.value as Vector2).set(0, 0);
            uniforms.uUseWindOffset.value = 0;
        }
        uniforms.uFrequency.value = Math.max(0.0001, input.frequency);
        uniforms.uCoverage.value = input.coverage;
        uniforms.uOpenSky.value = input.openSky;
        uniforms.uSeed.value = input.seed;
        uniforms.uRefillSpeed.value = input.config.refill_speed;
        const obstacles = input.config.island_obstacles_enabled
            ? input.obstacles ?? []
            : [];
        const obstacleCount = Math.min(
            8,
            input.config.island_obstacle_limit,
            obstacles.length,
        );
        uniforms.uObstacleCount.value = obstacleCount;
        uniforms.uObstaclePadding.value = input.config.island_obstacle_padding;
        uniforms.uObstacleStrength.value = input.config.island_obstacles_enabled
            ? input.config.island_obstacle_strength
            : 0;
        const obstacleUniforms = uniforms.uObstacles.value as Vector4[];
        const obstacleMeta = uniforms.uObstacleMeta.value as Vector4[];
        for (let index = 0; index < 8; index++) {
            const obstacle = obstacles[index];
            if (index < obstacleCount && obstacle) {
                obstacleUniforms[index].set(
                    obstacle.centerX,
                    obstacle.centerZ,
                    Math.max(0.0001, obstacle.radiusX),
                    Math.max(0.0001, obstacle.radiusZ),
                );
                obstacleMeta[index].set(
                    obstacle.axisX,
                    obstacle.axisZ,
                    clamp01(obstacle.fade),
                    0,
                );
            } else {
                obstacleUniforms[index].set(0, 0, 0.0001, 0.0001);
                obstacleMeta[index].set(1, 0, 0, 0);
            }
        }
    }

    update(renderer: WebGLRenderer): Texture | null {
        const config = this._config;
        if (!config?.enabled) return null;
        this._ensureTargets(config.resolution);
        if (!this._readTarget || !this._writeTarget) return null;

        const interval = 1 / Math.max(1, config.update_hz);
        if (this._lastUpdateTime !== null && this._time - this._lastUpdateTime < interval) {
            return this._hasPrevious ? this._readTarget.texture : null;
        }

        const startedAt = typeof performance !== "undefined" ? performance.now() : 0;
        const delta = this._lastUpdateTime === null
            ? interval
            : Math.min(0.25, Math.max(0, this._time - this._lastUpdateTime));
        const uniforms = this._material.uniforms;
        uniforms.uPrevious.value = this._readTarget.texture;
        uniforms.uHasPrevious.value = this._hasPrevious ? 1 : 0;
        uniforms.uDelta.value = delta;
        (uniforms.uPreviousCenter.value as Vector2).copy(this._hasPrevious ? this._previousCenter : this._center);

        renderer.setRenderTarget(this._writeTarget);
        this._quad.render(renderer);

        const previousRead = this._readTarget;
        this._readTarget = this._writeTarget;
        this._writeTarget = previousRead;
        this._previousCenter.copy(this._center);
        this._hasPrevious = true;
        this._lastUpdateTime = this._time;
        this.updateCount++;
        this.updateMs = startedAt > 0 && typeof performance !== "undefined"
            ? performance.now() - startedAt
            : 0;
        return this._readTarget.texture;
    }

    reset() {
        this._hasPrevious = false;
        this._lastUpdateTime = null;
        this._previousCenter.copy(this._center);
        this.updateCount = 0;
        this.updateMs = 0;
    }

    dispose() {
        this._readTarget?.dispose();
        this._writeTarget?.dispose();
        this._readTarget = null;
        this._writeTarget = null;
        this._quad.dispose();
        this._material.dispose();
        this.resolution = 0;
        this.memoryKiB = 0;
        this.reset();
    }

    private _ensureTargets(resolution: number) {
        const safeResolution = Math.max(16, Math.floor(resolution));
        if (this._readTarget && this._writeTarget && this.resolution === safeResolution) return;
        this._readTarget?.dispose();
        this._writeTarget?.dispose();
        this._readTarget = this._createTarget(safeResolution);
        this._writeTarget = this._createTarget(safeResolution);
        this.resolution = safeResolution;
        this.memoryKiB = (safeResolution * safeResolution * 4 * 2) / 1024;
        this.reset();
    }

    private _createTarget(resolution: number) {
        const target = new WebGLRenderTarget(resolution, resolution, {
            minFilter: LinearFilter,
            magFilter: LinearFilter,
            format: RGBAFormat,
            type: UnsignedByteType,
            depthBuffer: false,
            stencilBuffer: false,
        });
        target.texture.wrapS = ClampToEdgeWrapping;
        target.texture.wrapT = ClampToEdgeWrapping;
        target.texture.generateMipmaps = false;
        return target;
    }
}
