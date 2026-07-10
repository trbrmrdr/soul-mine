import {
    ClampToEdgeWrapping,
    LinearFilter,
    NoBlending,
    RGBAFormat,
    ShaderMaterial,
    Texture,
    UnsignedByteType,
    Vector2,
    WebGLRenderer,
    WebGLRenderTarget,
} from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass";

import { CloudFieldStateConfig } from "./CloudFieldStateConfig";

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
    uniform float uFrequency;
    uniform float uCoverage;
    uniform float uOpenSky;
    uniform float uSeed;
    uniform float uRefillSpeed;
    uniform float uWakeEnabled;
    uniform vec2 uHeroPrevious;
    uniform vec2 uHeroCurrent;
    uniform float uHeroActive;
    uniform float uWakeRadius;
    uniform float uWakeStrength;
    uniform float uWakeLifetime;
    uniform float uWakeTurbulence;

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
        vec2 wind = uTime * uWindSpeed * uWindDirection * 8.0;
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

    float segmentDistance(vec2 point, vec2 a, vec2 b) {
        vec2 ab = b - a;
        float denom = max(dot(ab, ab), 0.00001);
        float t = clamp(dot(point - a, ab) / denom, 0.0, 1.0);
        return length(point - (a + ab * t));
    }

    void main() {
        vec2 fieldPos = uCenter + (vUv - 0.5) * uWorldSize;
        vec2 windDelta = uWindDirection * uWindSpeed * 8.0 * uDelta;
        vec2 previousUv = (fieldPos - windDelta - uPreviousCenter) / uWorldSize + 0.5;
        bool previousInside = uHasPrevious > 0.5
            && all(greaterThanEqual(previousUv, vec2(0.0)))
            && all(lessThanEqual(previousUv, vec2(1.0)));

        vec4 baseState = createBaseState(fieldPos);
        vec4 state = previousInside ? texture2D(uPrevious, previousUv) : baseState;
        float refill = 1.0 - exp(-max(0.0, uRefillSpeed) * max(0.0, uDelta));
        state.rg = mix(state.rg, baseState.rg, refill);
        state.b *= exp(-max(0.0, uDelta) / max(0.25, uWakeLifetime * 0.55));
        state.a *= exp(-max(0.0, uDelta) / max(0.25, uWakeLifetime));

        if (uWakeEnabled > 0.5 && uHeroActive > 0.001 && uWakeStrength > 0.001) {
            float distanceToTrail = segmentDistance(fieldPos, uHeroPrevious, uHeroCurrent);
            float radius = max(0.05, uWakeRadius);
            float core = 1.0 - smoothstep(radius * 0.2, radius, distanceToTrail);
            float edge = smoothstep(radius * 0.25, radius * 0.72, distanceToTrail)
                * (1.0 - smoothstep(radius * 0.72, radius * 1.35, distanceToTrail));
            state.a = max(state.a, core * uWakeStrength * uHeroActive);
            state.b = max(state.b, edge * uWakeTurbulence * uHeroActive);
        }

        gl_FragColor = clamp(state, 0.0, 1.0);
    }
`;

export type CloudFieldStateSyncInput = {
    config: CloudFieldStateConfig;
    time: number;
    centerField: Vector2;
    worldSize: number;
    heroField: Vector2;
    heroActive: number;
    windDirection: Vector2;
    windSpeed: number;
    frequency: number;
    coverage: number;
    openSky: number;
    seed: number;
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
    private readonly _hero = new Vector2();
    private readonly _previousHero = new Vector2();
    private readonly _windDirection = new Vector2(1, 0);
    private _heroActive = 0;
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
                uFrequency: { value: 0.032 },
                uCoverage: { value: 0.38 },
                uOpenSky: { value: 0.58 },
                uSeed: { value: 7 },
                uRefillSpeed: { value: 0.045 },
                uWakeEnabled: { value: 1 },
                uHeroPrevious: { value: new Vector2() },
                uHeroCurrent: { value: new Vector2() },
                uHeroActive: { value: 0 },
                uWakeRadius: { value: 3.5 },
                uWakeStrength: { value: 1 },
                uWakeLifetime: { value: 12 },
                uWakeTurbulence: { value: 0.7 },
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
        this._hero.copy(input.heroField);
        this._heroActive = Math.min(1, Math.max(0, input.heroActive));
        this._windDirection.copy(input.windDirection);

        const structuralKey = [
            input.config.resolution,
            this.worldSize.toFixed(4),
            input.frequency.toFixed(6),
            input.coverage.toFixed(5),
            input.openSky.toFixed(5),
            input.seed.toFixed(4),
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
        uniforms.uFrequency.value = Math.max(0.0001, input.frequency);
        uniforms.uCoverage.value = input.coverage;
        uniforms.uOpenSky.value = input.openSky;
        uniforms.uSeed.value = input.seed;
        uniforms.uRefillSpeed.value = input.config.refill_speed;
        uniforms.uWakeEnabled.value = input.config.wake_enabled ? 1 : 0;
        uniforms.uHeroActive.value = this._heroActive;
        uniforms.uWakeRadius.value = input.config.wake_radius;
        uniforms.uWakeStrength.value = input.config.wake_strength;
        uniforms.uWakeLifetime.value = input.config.wake_lifetime;
        uniforms.uWakeTurbulence.value = input.config.wake_turbulence;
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
        (uniforms.uHeroPrevious.value as Vector2).copy(this._hasPrevious ? this._previousHero : this._hero);
        (uniforms.uHeroCurrent.value as Vector2).copy(this._hero);

        renderer.setRenderTarget(this._writeTarget);
        this._quad.render(renderer);

        const previousRead = this._readTarget;
        this._readTarget = this._writeTarget;
        this._writeTarget = previousRead;
        this._previousCenter.copy(this._center);
        this._previousHero.copy(this._hero);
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
        this._previousHero.copy(this._hero);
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
