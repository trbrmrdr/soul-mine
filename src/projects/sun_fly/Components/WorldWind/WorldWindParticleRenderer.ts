import {
    AdditiveBlending,
    BufferAttribute,
    Camera,
    Color,
    Group,
    InstancedBufferAttribute,
    InstancedBufferGeometry,
    Mesh,
    ShaderMaterial,
    Vector2,
    Vector3,
    Vector4,
    WebGLRenderer,
} from "three";

import { getChunkWindowWidth } from "../ChunkHelper";
import type { WorldField } from "../WorldField/WorldField";
import type { WorldWindDensityExternalMode } from "./WorldWindConfig";
import type { WorldWindSystem } from "./WorldWindSystem";

const QUAD_POSITIONS = new Float32Array([
    -1, -1, 0,
    1, -1, 0,
    1, 1, 0,
    -1, 1, 0,
]);

const QUAD_UVS = new Float32Array([
    0, 0,
    1, 0,
    1, 1,
    0, 1,
]);

const VERTEX_SHADER = `
    precision highp float;

    attribute vec4 aWindSeed;

    uniform float uElapsed;
    uniform vec3 uAnchorWorld;
    uniform float uWindowWorld;
    uniform vec2 uHeightRange;
    uniform vec2 uResolution;
    uniform float uSizePx;
    uniform float uOpacity;
    uniform float uStreakLength;
    uniform float uDensityVisibility;
    uniform float uSpeedVisibility;
    uniform vec3 uColorLow;
    uniform vec3 uColorHigh;

    uniform vec3 uBaseVelocity;
    uniform vec3 uWindDirection;
    uniform vec3 uAdvectionOffset;
    uniform float uReferenceSpeed;
    uniform float uGustEnabled;
    uniform float uGustSeed;
    uniform float uGustStrength;
    uniform float uGustScale;
    uniform float uGustVerticalScale;
    uniform float uGustSharpness;
    uniform float uGustPhase;
    uniform float uNoiseEnabled;
    uniform float uNoiseSeed;
    uniform float uNoiseStrength;
    uniform float uNoiseVerticalStrength;
    uniform float uNoiseScale;
    uniform float uNoiseVerticalScale;
    uniform float uNoiseOctaves;
    uniform float uNoiseAdvection;
    uniform float uNoisePhase;
    uniform float uDensityEnabled;
    uniform float uDensitySeed;
    uniform float uDensityScale;
    uniform float uDensityVerticalScale;
    uniform float uDensityOctaves;
    uniform float uDensityCoverage;
    uniform float uDensitySoftness;
    uniform float uDensityInfluence;
    uniform float uDensityFloor;
    uniform float uDensityExternalMode;
    uniform float uDensityExternalMix;
    uniform float uDensityPhase;

    uniform float uConsumerWeight;
    uniform float uConsumerResponse;
    uniform float uConsumerGustResponse;
    uniform float uConsumerNoiseResponse;
    uniform float uConsumerDensityResponse;
    uniform float uConsumerVerticalResponse;

    uniform float time;
    uniform float amplitude;
    uniform vec2 speed;
    uniform vec2 uFieldOffset;
    uniform vec3 uDpos;
    uniform sampler2D uTexture_height;
    uniform float uTexture_size;
    uniform float uTexture_px;
    uniform vec3 uSurfaceCenterWorld;
    uniform float uHasHeightTexture;
    uniform float uSurfaceBand;
    uniform float uGroundHeightMaskEnabled;
    uniform float uGroundHeightMaskMode;
    uniform float uGroundHeightMaskMin;
    uniform float uGroundHeightMaskMax;
    uniform float uGroundHeightMaskInvert;
    uniform float uGroundHeightMaskStrength;
    uniform float uGroundHeightMaskCutoff;
    uniform float uGroundHeightMaskSoftness;

    varying vec2 vUv;
    varying vec3 vColor;
    varying float vAlpha;

    const float TAU = 6.28318530718;

    float saturateValue(float value) {
        return clamp(value, 0.0, 1.0);
    }

    float smoothValue(float value) {
        value = saturateValue(value);
        return value * value * (3.0 - 2.0 * value);
    }

    float positiveMod(float value, float period) {
        return mod(mod(value, period) + period, period);
    }

    // GPU-представление использует те же масштабы, фазы и seeds, что CPU field.
    // Float hash оставляет слой доступным WebGL1 и не требует volume texture/FBO.
    // Две непрерывные волны вместо восьми hash lookup на octave: поле остаётся
    // объёмным и детерминированным, но four-vertex instance дешёв для mobile GPU.
    float valueNoise3(vec3 point, float seed) {
        float phaseA = seed * 0.000137;
        float phaseB = seed * 0.000311 + 11.73;
        float waveA = sin(dot(point, vec3(1.0, 1.37, 0.73)) + phaseA);
        float waveB = sin(dot(point.zxy, vec3(0.79, 1.21, 1.63)) + phaseB);
        return 0.5 + 0.25 * (waveA + waveB);
    }

    float fbm3(vec3 point, float seed, float octaves) {
        float value = valueNoise3(point, seed) * 0.5;
        float weight = 0.5;
        if (octaves > 1.5) {
            value += valueNoise3(point * 2.0, seed + 1013.0) * 0.25;
            weight += 0.25;
        }
        if (octaves > 2.5) {
            value += valueNoise3(point * 4.0, seed + 2026.0) * 0.125;
            weight += 0.125;
        }
        if (octaves > 3.5) {
            value += valueNoise3(point * 8.0, seed + 3039.0) * 0.0625;
            weight += 0.0625;
        }
        return value / max(0.0001, weight);
    }

    vec2 surfaceUv(vec2 worldXZ) {
        vec2 normalized = (worldXZ - uSurfaceCenterWorld.xz)
            / max(0.0001, uTexture_size) + 0.5;
        float resolution = max(1.0, floor(1.0 / max(uTexture_px, 0.000001) + 0.5));
        vec2 gridPosition = clamp(normalized, vec2(0.0), vec2(1.0)) * resolution;
        return (gridPosition + 0.5) / (resolution + 1.0);
    }

    float surfaceCoverage(vec2 worldXZ) {
        vec2 uv = (worldXZ - uSurfaceCenterWorld.xz)
            / max(0.0001, uTexture_size) + 0.5;
        vec2 inside = step(vec2(0.0), uv) * step(uv, vec2(1.0));
        return uHasHeightTexture * inside.x * inside.y;
    }

    float surfaceHeight(vec2 worldXZ) {
        vec2 uv = clamp(surfaceUv(worldXZ), vec2(0.0), vec2(1.0));
        float localHeight = texture2D(uTexture_height, uv).r * 2.0 * amplitude - amplitude;
        return uDpos.y + localHeight;
    }

    vec3 surfaceNormal(vec2 worldXZ, float centerHeight) {
        float stepWorld = max(0.001, uTexture_size * max(uTexture_px, 0.000001));
        float heightX = surfaceHeight(worldXZ + vec2(stepWorld, 0.0));
        float heightZ = surfaceHeight(worldXZ + vec2(0.0, stepWorld));
        return normalize(vec3(centerHeight - heightX, stepWorld, centerHeight - heightZ));
    }

    float groundHeightMask(float height) {
        if (uGroundHeightMaskEnabled < 0.5) return 1.0;
        float heightMax = max(uGroundHeightMaskMin + 0.0001, uGroundHeightMaskMax);
        float source = smoothstep(uGroundHeightMaskMin, heightMax, height);
        if (uGroundHeightMaskInvert > 0.5) source = 1.0 - source;
        float softness = max(0.001, uGroundHeightMaskSoftness);
        float shaped = smoothstep(
            uGroundHeightMaskCutoff - softness,
            uGroundHeightMaskCutoff + softness,
            source
        );
        float mask = mix(1.0, shaped, clamp(uGroundHeightMaskStrength, 0.0, 1.0));
        return uGroundHeightMaskMode < 0.5 ? step(0.5, mask) : mask;
    }

    void sampleParticleWind(vec3 worldPosition, float externalDensity, out vec3 flow, out float density01, out float strength01) {
        vec3 gust = vec3(0.0);
        vec3 noise = vec3(0.0);
        float baseLength = length(uBaseVelocity);

        if (uGustEnabled > 0.5 && baseLength > 0.000001 && uGustStrength > 0.000001) {
            vec3 gustPoint = vec3(
                (worldPosition.x - uAdvectionOffset.x * 0.72) / max(0.0001, uGustScale) + uGustPhase * 0.71,
                (worldPosition.y - uAdvectionOffset.y * 0.35) / max(0.0001, uGustScale) * uGustVerticalScale + uGustPhase * 0.23,
                (worldPosition.z - uAdvectionOffset.z * 0.72) / max(0.0001, uGustScale) - uGustPhase * 0.43
            );
            float gust01 = pow(smoothstep(0.08, 0.92, fbm3(gustPoint, uGustSeed, 2.0)), uGustSharpness);
            gust = uBaseVelocity * ((gust01 * 2.0 - 1.0) * uGustStrength);
        }

        if (uNoiseEnabled > 0.5 && baseLength > 0.000001) {
            vec3 noisePoint = vec3(
                (worldPosition.x - uAdvectionOffset.x * uNoiseAdvection) / max(0.0001, uNoiseScale) + uNoisePhase * 0.37,
                (worldPosition.y - uAdvectionOffset.y * uNoiseAdvection) / max(0.0001, uNoiseScale) * uNoiseVerticalScale - uNoisePhase * 0.19,
                (worldPosition.z - uAdvectionOffset.z * uNoiseAdvection) / max(0.0001, uNoiseScale) + uNoisePhase * 0.53
            );
            float lateral = fbm3(noisePoint + vec3(17.13, -5.7, 3.2), uNoiseSeed, uNoiseOctaves) * 2.0 - 1.0;
            float forward = fbm3(noisePoint + vec3(-11.8, 19.4, -7.1), uNoiseSeed + 313.0, uNoiseOctaves) * 2.0 - 1.0;
            float vertical = fbm3(noisePoint + vec3(4.9, 2.6, 23.7), uNoiseSeed + 719.0, uNoiseOctaves) * 2.0 - 1.0;
            float horizontalSpeed = length(uBaseVelocity.xz);
            vec3 side = vec3(-uWindDirection.z, 0.0, uWindDirection.x);
            noise = side * lateral * horizontalSpeed * uNoiseStrength;
            noise += uWindDirection * forward * horizontalSpeed * uNoiseStrength * 0.35;
            noise.y += vertical * baseLength * uNoiseVerticalStrength;
        }

        vec3 rawFlow = uBaseVelocity + gust + noise;
        density01 = 1.0;
        vec3 densityDelta = vec3(0.0);
        if (uDensityEnabled > 0.5) {
            vec3 densityPoint = vec3(
                (worldPosition.x - uAdvectionOffset.x) / max(0.0001, uDensityScale) + uDensityPhase * 0.29,
                (worldPosition.y - uAdvectionOffset.y) / max(0.0001, uDensityScale) * uDensityVerticalScale + uDensityPhase * 0.17,
                (worldPosition.z - uAdvectionOffset.z) / max(0.0001, uDensityScale) - uDensityPhase * 0.41
            );
            float rawDensity = fbm3(densityPoint, uDensitySeed, uDensityOctaves);
            float threshold = 1.0 - uDensityCoverage;
            density01 = smoothstep(
                threshold - uDensitySoftness,
                threshold + uDensitySoftness,
                rawDensity
            );
            if (uDensityExternalMode > 0.5 && externalDensity >= 0.0) {
                if (uDensityExternalMode > 1.5) {
                    density01 = mix(density01, density01 * externalDensity, uDensityExternalMix);
                } else {
                    density01 = mix(density01, externalDensity, uDensityExternalMix);
                }
            }
            density01 = saturateValue(density01);
            float denseSpeed = uDensityFloor + (1.0 - uDensityFloor) * density01;
            float densityMultiplier = mix(1.0, denseSpeed, uDensityInfluence);
            densityDelta = rawFlow * (densityMultiplier - 1.0);
        }

        flow = uBaseVelocity;
        flow += gust * uConsumerGustResponse;
        flow += noise * uConsumerNoiseResponse;
        flow += densityDelta * uConsumerDensityResponse;
        flow.xz *= uConsumerResponse;
        flow.y *= uConsumerResponse * uConsumerVerticalResponse;
        flow *= uConsumerWeight;
        strength01 = uReferenceSpeed > 0.000001
            ? saturateValue(length(flow) / uReferenceSpeed)
            : 0.0;
    }

    void main() {
        float windowWorld = max(0.001, uWindowWorld);
        float heightSpan = max(0.001, uHeightRange.y - uHeightRange.x);
        vec2 windowLow = uAnchorWorld.xz - vec2(windowWorld * 0.5);
        float heightLow = uAnchorWorld.y + uHeightRange.x;
        vec2 fieldPhase = vec2(
            time * speed.x - uFieldOffset.x,
            time * speed.y + uFieldOffset.y
        );
        // fieldToWorldPosition() shift. Keeping the particle lattice in this
        // phase makes it move with WORLD_SCROLL instead of sticking to camera.
        vec2 environmentShift = vec2(-fieldPhase.x, fieldPhase.y);
        vec3 worldCenter = vec3(
            windowLow.x + positiveMod(
                aWindSeed.x * windowWorld
                    + environmentShift.x
                    + uAdvectionOffset.x * uConsumerResponse * uConsumerWeight
                    - windowLow.x,
                windowWorld
            ),
            heightLow + positiveMod(
                aWindSeed.y * heightSpan
                    + uAdvectionOffset.y * uConsumerResponse * uConsumerVerticalResponse * uConsumerWeight
                    - heightLow,
                heightSpan
            ),
            windowLow.y + positiveMod(
                aWindSeed.z * windowWorld
                    + environmentShift.y
                    + uAdvectionOffset.z * uConsumerResponse * uConsumerWeight
                    - windowLow.y,
                windowWorld
            )
        );

        float hasSurface = surfaceCoverage(worldCenter.xz);
        float sampledSurfaceHeight = mix(uDpos.y, surfaceHeight(worldCenter.xz), hasSurface);
        // Negative means "no real WorldField density supplied". This mirrors
        // the CPU sampler: procedural density must stay untouched when Ground
        // Height Mask is disabled or the position is outside its texture.
        float externalDensity = -1.0;
        if (hasSurface > 0.5 && uGroundHeightMaskEnabled > 0.5) {
            externalDensity = groundHeightMask(sampledSurfaceHeight - uDpos.y);
        }
        float signedSurfaceDistance = worldCenter.y - sampledSurfaceHeight;
        float surfaceNear = hasSurface * (1.0 - smoothstep(0.0, max(0.001, uSurfaceBand), abs(signedSurfaceDistance)));
        float surfaceVisibility = mix(
            1.0,
            smoothstep(-uSurfaceBand * 0.35, uSurfaceBand * 0.15, signedSurfaceDistance),
            hasSurface
        );
        float clearance = max(0.004, uSurfaceBand * 0.025);
        worldCenter.y = mix(
            worldCenter.y,
            max(worldCenter.y, sampledSurfaceHeight + clearance),
            surfaceNear
        );

        vec3 flow;
        float density01;
        float strength01;
        vec3 logicalPosition = vec3(
            worldCenter.x - uDpos.x + fieldPhase.x,
            worldCenter.y - uDpos.y,
            worldCenter.z - uDpos.z - fieldPhase.y
        );
        sampleParticleWind(logicalPosition, externalDensity, flow, density01, strength01);

        if (surfaceNear > 0.0001) {
            vec3 normal = surfaceNormal(worldCenter.xz, sampledSurfaceHeight);
            float inwardSpeed = min(0.0, dot(flow, normal));
            vec3 tangentFlow = flow - normal * inwardSpeed;
            flow = mix(flow, tangentFlow, surfaceNear);
        }

        float flowLength = length(flow);
        vec3 flowDirection = flowLength > 0.000001
            ? flow / flowLength
            : vec3(0.0, 1.0, 0.0);
        float pulse = sin(aWindSeed.w * TAU + uElapsed * 0.37 + uNoisePhase * TAU);
        worldCenter += flow * pulse * 0.035;

        // 0 disables density culling, 1 follows density01, values above 1
        // progressively concentrate particles inside the strongest wind bands.
        float densityExponent = max(0.0, uDensityVisibility);
        float visibleDensity = densityExponent <= 0.0001
            ? 1.0
            : pow(max(0.0001, density01), densityExponent);
        float keep = step(aWindSeed.w, visibleDensity);
        float visibleStrength = saturateValue(strength01 * max(0.0, uSpeedVisibility));
        float halfWindow = windowWorld * 0.5;
        vec2 relativeXZ = abs(worldCenter.xz - uAnchorWorld.xz) / max(0.001, halfWindow);
        float edgeFadeXZ = 1.0 - smoothstep(0.82, 1.0, max(relativeXZ.x, relativeXZ.y));
        float height01 = saturateValue((worldCenter.y - heightLow) / heightSpan);
        float edgeFadeY = smoothstep(0.0, 0.08, height01) * (1.0 - smoothstep(0.92, 1.0, height01));

        float streakWorld = max(0.001, uStreakLength)
            * mix(0.3, 1.6, visibleStrength)
            * (0.55 + aWindSeed.w * 0.9);
        vec3 worldPoint = worldCenter + flowDirection * position.y * streakWorld * 0.5;
        vec4 clipPoint = projectionMatrix * viewMatrix * vec4(worldPoint, 1.0);
        vec4 clipTail = projectionMatrix * viewMatrix * vec4(worldCenter - flowDirection * streakWorld * 0.5, 1.0);
        vec4 clipHead = projectionMatrix * viewMatrix * vec4(worldCenter + flowDirection * streakWorld * 0.5, 1.0);
        vec2 screenDirection = clipHead.xy / max(0.0001, clipHead.w)
            - clipTail.xy / max(0.0001, clipTail.w);
        if (dot(screenDirection, screenDirection) < 0.0000001) screenDirection = vec2(0.0, 1.0);
        screenDirection = normalize(screenDirection);
        vec2 screenNormal = vec2(-screenDirection.y, screenDirection.x);
        clipPoint.xy += screenNormal
            * position.x
            * max(0.1, uSizePx)
            * 2.0
            / max(vec2(1.0), uResolution)
            * clipPoint.w;

        vUv = uv;
        vColor = mix(uColorLow, uColorHigh, visibleStrength);
        vAlpha = uOpacity
            * keep
            * surfaceVisibility
            * edgeFadeXZ
            * edgeFadeY
            * mix(0.35, 1.0, visibleStrength);
        gl_Position = clipPoint;
    }
`;

const FRAGMENT_SHADER = `
    precision highp float;

    varying vec2 vUv;
    varying vec3 vColor;
    varying float vAlpha;

    void main() {
        vec2 centered = abs(vUv - 0.5);
        float side = 1.0 - smoothstep(0.16, 0.5, centered.x);
        float cap = 1.0 - smoothstep(0.34, 0.5, centered.y);
        float alpha = vAlpha * side * cap;
        if (alpha <= 0.001) discard;
        gl_FragColor = vec4(vColor, alpha);
    }
`;

function externalDensityMode(mode: WorldWindDensityExternalMode) {
    if (mode === "blend") return 1;
    if (mode === "multiply") return 2;
    return 0;
}

function nextRandom(state: { value: number }) {
    let value = state.value | 0;
    value ^= value << 13;
    value ^= value >>> 17;
    value ^= value << 5;
    state.value = value | 0;
    return (value >>> 0) / 4294967296;
}

function qualityCount(quality: string, customCount: number) {
    if (quality === "low") return 256;
    if (quality === "balanced") return 512;
    if (quality === "high") return 2048;
    return Math.max(1, Math.floor(customCount));
}

function qualityOctaves(quality: string, configuredOctaves: number) {
    if (quality === "low") return 1;
    if (quality === "balanced") return Math.min(2, configuredOctaves);
    return configuredOctaves;
}

export class WorldWindParticleRenderer extends Group {
    private readonly _material = new ShaderMaterial({
        name: "WorldWind:Particles",
        transparent: true,
        depthTest: true,
        // Visible streak fragments intentionally enter the composer's scene
        // depth. CloudScreenPass can then march only the cloud volume in front
        // of them without another color+depth render target.
        depthWrite: true,
        blending: AdditiveBlending,
        toneMapped: false,
        uniforms: {
            uElapsed: { value: 0 },
            uAnchorWorld: { value: new Vector3() },
            uWindowWorld: { value: 1 },
            uHeightRange: { value: new Vector2(-0.2, 3) },
            uResolution: { value: new Vector2(1, 1) },
            uSizePx: { value: 2 },
            uOpacity: { value: 0.5 },
            uStreakLength: { value: 0.2 },
            uDensityVisibility: { value: 1 },
            uSpeedVisibility: { value: 1 },
            uColorLow: { value: new Color(0.4, 0.8, 1) },
            uColorHigh: { value: new Color(1, 0.95, 0.7) },

            uBaseVelocity: { value: new Vector3() },
            uWindDirection: { value: new Vector3(1, 0, 0) },
            uAdvectionOffset: { value: new Vector3() },
            uReferenceSpeed: { value: 0 },
            uGustEnabled: { value: 0 },
            uGustSeed: { value: 0 },
            uGustStrength: { value: 0 },
            uGustScale: { value: 1 },
            uGustVerticalScale: { value: 1 },
            uGustSharpness: { value: 1 },
            uGustPhase: { value: 0 },
            uNoiseEnabled: { value: 0 },
            uNoiseSeed: { value: 0 },
            uNoiseStrength: { value: 0 },
            uNoiseVerticalStrength: { value: 0 },
            uNoiseScale: { value: 1 },
            uNoiseVerticalScale: { value: 1 },
            uNoiseOctaves: { value: 1 },
            uNoiseAdvection: { value: 1 },
            uNoisePhase: { value: 0 },
            uDensityEnabled: { value: 0 },
            uDensitySeed: { value: 0 },
            uDensityScale: { value: 1 },
            uDensityVerticalScale: { value: 1 },
            uDensityOctaves: { value: 1 },
            uDensityCoverage: { value: 1 },
            uDensitySoftness: { value: 0.1 },
            uDensityInfluence: { value: 0 },
            uDensityFloor: { value: 1 },
            uDensityExternalMode: { value: 0 },
            uDensityExternalMix: { value: 0 },
            uDensityPhase: { value: 0 },

            uConsumerWeight: { value: 1 },
            uConsumerResponse: { value: 1 },
            uConsumerGustResponse: { value: 1 },
            uConsumerNoiseResponse: { value: 1 },
            uConsumerDensityResponse: { value: 1 },
            uConsumerVerticalResponse: { value: 1 },

            time: { value: 0 },
            amplitude: { value: 0 },
            frequency: { value: 1 },
            speed: { value: new Vector2() },
            uFieldOffset: { value: new Vector2() },
            uDPosMap_time: { value: new Vector2() },
            uDpos: { value: new Vector3() },
            uTexture_height: { value: null },
            uTexture_size: { value: 0 },
            uTexture_px: { value: 0 },
            uTexture_offset: { value: new Vector2() },
            uMeshFieldOffset: { value: new Vector2() },
            uSurfaceCenterWorld: { value: new Vector3() },
            uHasHeightTexture: { value: 0 },
            uSurfaceBand: { value: 0.5 },
            uGroundHeightMaskEnabled: { value: 0 },
            uGroundHeightMaskMode: { value: 1 },
            uGroundHeightMaskMin: { value: -0.1 },
            uGroundHeightMaskMax: { value: 0.1 },
            uGroundHeightMaskInvert: { value: 0 },
            uGroundHeightMaskStrength: { value: 1 },
            uGroundHeightMaskCutoff: { value: 0.5 },
            uGroundHeightMaskSoftness: { value: 0.08 },
        },
        vertexShader: VERTEX_SHADER,
        fragmentShader: FRAGMENT_SHADER,
    });

    private readonly _viewport = new Vector4();
    private readonly _surfaceCenterWorld = new Vector3();
    private _mesh: Mesh<InstancedBufferGeometry, ShaderMaterial> | null = null;
    private _layoutKey = "";
    private _committedCount: number;

    constructor(private readonly _worldWind: WorldWindSystem) {
        super();
        this._committedCount = qualityCount(
            this._worldWind.config.visualization.quality,
            this._worldWind.config.visualization.count,
        );
        this.name = "WorldWindParticleRenderer";
        this.visible = false;
    }

    /** Topology changes are latched on GUI/Quick commit, never on live drag. */
    commitLayout() {
        this._committedCount = qualityCount(
            this._worldWind.config.visualization.quality,
            this._worldWind.config.visualization.count,
        );
    }

    update(
        worldField: WorldField | null,
        anchorWorld: Vector3,
        _camera: Camera | null = null,
        _deltaSeconds = 0,
    ) {
        const config = this._worldWind.config;
        const visualization = config.visualization;
        const consumer = config.consumers.particles;
        const modeVisible = visualization.mode === "particles" || visualization.mode === "both";
        const hasWorldConsumer = consumer.mode === "world"
            || (consumer.mode === "blend" && consumer.mix > 0.0001);
        const enabled = config.enabled
            && this._worldWind.runtime.enabled
            && visualization.enabled
            && modeVisible
            && hasWorldConsumer
            && visualization.opacity > 0.0001;

        this.visible = enabled;
        if (!enabled) {
            if (this._mesh) this._mesh.visible = false;
            return;
        }

        this._ensureLayout(this._committedCount);
        if (!this._mesh) return;
        this._mesh.visible = true;

        const runtime = this._worldWind.runtime;
        const uniforms = this._material.uniforms;
        const heightSpan = Math.max(0.001, visualization.max_height - visualization.min_height);
        const windowWorld = worldField
            ? getChunkWindowWidth(worldField, visualization.window_chunks, 1)
            : Math.max(1, visualization.window_chunks);
        const consumerWeight = consumer.mode === "blend" ? consumer.mix : 1;

        uniforms.uElapsed.value = runtime.elapsedSeconds;
        uniforms.uAnchorWorld.value.copy(anchorWorld);
        uniforms.uWindowWorld.value = windowWorld;
        uniforms.uHeightRange.value.set(visualization.min_height, visualization.max_height);
        uniforms.uSizePx.value = visualization.size;
        uniforms.uOpacity.value = visualization.opacity;
        uniforms.uStreakLength.value = visualization.streak_length;
        uniforms.uDensityVisibility.value = visualization.density_response;
        uniforms.uSpeedVisibility.value = visualization.speed_response;
        uniforms.uColorLow.value.set(config.visualization.color_low);
        uniforms.uColorHigh.value.set(config.visualization.color_high);

        uniforms.uBaseVelocity.value.copy(runtime.base);
        uniforms.uWindDirection.value.copy(runtime.direction);
        uniforms.uAdvectionOffset.value.copy(runtime.advectionOffset);
        uniforms.uReferenceSpeed.value = runtime.referenceSpeed;
        uniforms.uGustEnabled.value = config.gust.enabled ? 1 : 0;
        uniforms.uGustSeed.value = config.gust.seed;
        uniforms.uGustStrength.value = config.gust.strength;
        uniforms.uGustScale.value = config.gust.scale;
        uniforms.uGustVerticalScale.value = config.gust.vertical_scale;
        uniforms.uGustSharpness.value = config.gust.sharpness;
        uniforms.uGustPhase.value = runtime.gustPhase;
        uniforms.uNoiseEnabled.value = config.noise.enabled ? 1 : 0;
        uniforms.uNoiseSeed.value = config.noise.seed;
        uniforms.uNoiseStrength.value = config.noise.strength;
        uniforms.uNoiseVerticalStrength.value = config.noise.vertical_strength;
        uniforms.uNoiseScale.value = config.noise.scale;
        uniforms.uNoiseVerticalScale.value = config.noise.vertical_scale;
        uniforms.uNoiseOctaves.value = qualityOctaves(
            visualization.quality,
            config.noise.octaves,
        );
        uniforms.uNoiseAdvection.value = config.noise.advection;
        uniforms.uNoisePhase.value = runtime.noisePhase;
        uniforms.uDensityEnabled.value = config.density.enabled ? 1 : 0;
        uniforms.uDensitySeed.value = config.density.seed;
        uniforms.uDensityScale.value = config.density.scale;
        uniforms.uDensityVerticalScale.value = config.density.vertical_scale;
        uniforms.uDensityOctaves.value = qualityOctaves(
            visualization.quality,
            config.density.octaves,
        );
        uniforms.uDensityCoverage.value = config.density.coverage;
        uniforms.uDensitySoftness.value = config.density.softness;
        uniforms.uDensityInfluence.value = config.density.influence;
        uniforms.uDensityFloor.value = config.density.floor;
        uniforms.uDensityExternalMode.value = externalDensityMode(config.density.external_mode);
        uniforms.uDensityExternalMix.value = config.density.external_mix;
        uniforms.uDensityPhase.value = runtime.densityPhase;

        uniforms.uConsumerWeight.value = consumerWeight;
        uniforms.uConsumerResponse.value = consumer.response;
        uniforms.uConsumerGustResponse.value = consumer.gust_response;
        uniforms.uConsumerNoiseResponse.value = consumer.noise_response;
        uniforms.uConsumerDensityResponse.value = consumer.density_response;
        uniforms.uConsumerVerticalResponse.value = consumer.vertical_response;
        uniforms.uSurfaceBand.value = Math.max(
            0.05,
            Math.min(heightSpan * 0.25, Math.max(0.2, visualization.size * 0.1)),
        );

        if (worldField) {
            worldField.bindMaterialUniforms(this._material);
            worldField.getHeightTextureCenterWorld(
                worldField.origin.y,
                this._surfaceCenterWorld,
            );
            uniforms.uSurfaceCenterWorld.value.copy(this._surfaceCenterWorld);
            uniforms.uHasHeightTexture.value = worldField.heightTexture
                && worldField.heightTextureSize > 0
                ? 1
                : 0;
        } else {
            uniforms.uHasHeightTexture.value = 0;
            uniforms.uTexture_height.value = null;
            uniforms.uGroundHeightMaskEnabled.value = 0;
        }
    }

    dispose() {
        if (this._mesh) {
            this.remove(this._mesh);
            this._mesh.geometry.dispose();
            this._mesh.onBeforeRender = () => undefined;
            this._mesh = null;
        }
        this._material.dispose();
        this._layoutKey = "";
        this.visible = false;
    }

    private _ensureLayout(count: number) {
        const nextKey = `${count}`;
        if (this._mesh && this._layoutKey === nextKey) return;

        const geometry = new InstancedBufferGeometry();
        geometry.setAttribute("position", new BufferAttribute(QUAD_POSITIONS, 3));
        geometry.setAttribute("uv", new BufferAttribute(QUAD_UVS, 2));
        geometry.setIndex([0, 1, 2, 0, 2, 3]);

        const seeds = new Float32Array(count * 4);
        const randomState = { value: 0x6d2b79f5 | 0 };
        for (let index = 0; index < count; index += 1) {
            const offset = index * 4;
            seeds[offset] = nextRandom(randomState);
            seeds[offset + 1] = nextRandom(randomState);
            seeds[offset + 2] = nextRandom(randomState);
            seeds[offset + 3] = nextRandom(randomState);
        }
        geometry.setAttribute("aWindSeed", new InstancedBufferAttribute(seeds, 4));
        geometry.instanceCount = count;

        if (!this._mesh) {
            this._mesh = new Mesh(geometry, this._material);
            this._mesh.name = "WorldWind:ParticleStreaks";
            this._mesh.frustumCulled = false;
            this._mesh.renderOrder = 35;
            this._mesh.userData.bloom = false;
            this._mesh.onBeforeRender = (renderer: WebGLRenderer) => {
                renderer.getCurrentViewport(this._viewport);
                this._material.uniforms.uResolution.value.set(
                    Math.max(1, this._viewport.z),
                    Math.max(1, this._viewport.w),
                );
            };
            this.add(this._mesh);
        } else {
            this._mesh.geometry.dispose();
            this._mesh.geometry = geometry;
        }
        this._layoutKey = nextKey;
    }
}

export default WorldWindParticleRenderer;
