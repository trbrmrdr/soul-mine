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

import type { WorldField } from "../WorldField/WorldField";
import type {
    WorldWindDensityExternalMode,
    WorldWindParticleShape,
    WorldWindVisualizationQuality,
} from "./WorldWindConfig";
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

const TRIANGLE_POSITIONS = new Float32Array([
    0, 1, 0,
    -0.72, -0.65, 0,
    0.72, -0.65, 0,
]);

const TRIANGLE_UVS = new Float32Array([
    0.5, 1,
    0, 0,
    1, 0,
]);

const VERTEX_SHADER = `
    precision highp float;

    attribute float aWindIndex;

    uniform float uElapsed;
    uniform vec3 uAnchorWorld;
    uniform float uWindowWorld;
    uniform vec2 uHeightRange;
    uniform vec2 uResolution;
    uniform float uSizePx;
    uniform float uSizeVariation;
    uniform float uOpacity;
    uniform float uStreakLength;
    uniform vec2 uLifetimeRange;
    uniform float uSpawnSpread;
    uniform float uMotionScale;
    uniform float uEdgeFade;
    uniform float uShapeMode;
    uniform float uChunkSize;
    uniform float uWindowChunks;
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

    float particleHash(vec3 value) {
        return fract(sin(dot(value, vec3(127.1, 311.7, 74.7))) * 43758.5453123);
    }

    float particleHash(float value) {
        return fract(sin(value * 91.731 + 17.173) * 43758.5453123);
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
        float chunkSize = max(0.001, uChunkSize);
        float windowChunks = max(1.0, floor(uWindowChunks + 0.5));
        float cellCount = windowChunks * windowChunks;
        float particleIndex = floor(aWindIndex + 0.5);
        // 37 взаимно просто с квадратами всех допустимых нечётных окон 1..31.
        // Поэтому даже небольшой pool равномерно рассеивается по всему окну,
        // а не заполняет только первые строки сетки.
        float cellIndex = mod(particleIndex * 37.0, cellCount);
        float slotIndex = floor(particleIndex / cellCount);
        vec2 localCell = vec2(
            mod(cellIndex, windowChunks),
            floor(cellIndex / windowChunks)
        ) - vec2(floor(windowChunks * 0.5));

        vec2 fieldPhase = vec2(
            time * speed.x - uFieldOffset.x,
            time * speed.y + uFieldOffset.y
        );
        vec2 anchorLogical = vec2(
            uAnchorWorld.x - uDpos.x + fieldPhase.x,
            uAnchorWorld.z - uDpos.z - fieldPhase.y
        );
        // WorldFieldGenerator индексирует чанки через Math.round(axis / size),
        // а chunkX * size является центром клетки. GPU-окно использует ту же
        // решётку, чтобы частицы, planned trace и density sampling совпадали.
        vec2 centerCell = floor(anchorLogical / chunkSize + vec2(0.5));
        vec2 logicalCell = centerCell + localCell;

        // Hash is derived from the actual logical cell and the stable slot. The
        // same overlapping cell therefore keeps the same population when the
        // hero/camera crosses a chunk boundary; only the faded outer row recycles.
        float baseSeed = particleHash(vec3(logicalCell, slotIndex + 0.173));
        float lifetime = mix(
            min(uLifetimeRange.x, uLifetimeRange.y),
            max(uLifetimeRange.x, uLifetimeRange.y),
            particleHash(baseSeed + 3.17)
        );
        lifetime = max(0.1, lifetime);
        float phaseOffset = baseSeed * lifetime * clamp(uSpawnSpread, 0.0, 1.0);
        float cycleClock = max(0.0, uElapsed) + phaseOffset;
        float cycleIndex = floor(cycleClock / lifetime);
        float lifeAge = positiveMod(cycleClock, lifetime);
        float life01 = saturateValue(lifeAge / lifetime);
        float cycleSeed = particleHash(vec3(
            logicalCell + vec2(cycleIndex * 0.013, -cycleIndex * 0.017),
            slotIndex + cycleIndex * 7.31
        ));
        float spawnX = particleHash(cycleSeed + 11.13);
        float spawnY = particleHash(cycleSeed + 37.71);
        float spawnZ = particleHash(cycleSeed + 71.37);

        vec3 logicalSpawn = vec3(
            (logicalCell.x + spawnX - 0.5) * chunkSize,
            uAnchorWorld.y - uDpos.y + mix(uHeightRange.x, uHeightRange.y, spawnY),
            (logicalCell.y + spawnZ - 0.5) * chunkSize
        );
        vec3 spawnWorld = vec3(
            logicalSpawn.x + uDpos.x - fieldPhase.x,
            logicalSpawn.y + uDpos.y,
            logicalSpawn.z + uDpos.z + fieldPhase.y
        );

        float spawnHasSurface = surfaceCoverage(spawnWorld.xz);
        float spawnSurfaceHeight = mix(
            uDpos.y,
            surfaceHeight(spawnWorld.xz),
            spawnHasSurface
        );
        // Negative means that no canonical WorldField density was supplied.
        // Procedural volume density then stays untouched, matching the CPU path.
        float externalDensity = -1.0;
        if (spawnHasSurface > 0.5 && uGroundHeightMaskEnabled > 0.5) {
            externalDensity = groundHeightMask(spawnSurfaceHeight - uDpos.y);
        }

        vec3 flow;
        float density01;
        float strength01;
        sampleParticleWind(logicalSpawn, externalDensity, flow, density01, strength01);

        float spawnSurfaceDistance = spawnWorld.y - spawnSurfaceHeight;
        float spawnSurfaceNear = spawnHasSurface * (
            1.0 - smoothstep(0.0, max(0.001, uSurfaceBand), abs(spawnSurfaceDistance))
        );
        if (spawnSurfaceNear > 0.0001) {
            vec3 normal = surfaceNormal(spawnWorld.xz, spawnSurfaceHeight);
            float inwardSpeed = min(0.0, dot(flow, normal));
            flow -= normal * inwardSpeed * spawnSurfaceNear;
        }

        // Stateless integration keeps the one-draw/WebGL1 path, but unlike the
        // old pulse every particle really travels along its sampled field vector
        // for its own deterministic lifetime.
        vec3 logicalCenter = logicalSpawn
            + flow * lifeAge * max(0.0, uMotionScale);
        vec3 worldCenter = vec3(
            logicalCenter.x + uDpos.x - fieldPhase.x,
            logicalCenter.y + uDpos.y,
            logicalCenter.z + uDpos.z + fieldPhase.y
        );

        float hasSurface = surfaceCoverage(worldCenter.xz);
        float sampledSurfaceHeight = mix(uDpos.y, surfaceHeight(worldCenter.xz), hasSurface);
        float signedSurfaceDistance = worldCenter.y - sampledSurfaceHeight;
        float surfaceVisibility = mix(
            1.0,
            smoothstep(-uSurfaceBand * 0.35, uSurfaceBand * 0.15, signedSurfaceDistance),
            hasSurface
        );
        float surfaceNear = hasSurface * (
            1.0 - smoothstep(0.0, max(0.001, uSurfaceBand), abs(signedSurfaceDistance))
        );
        float clearance = max(0.004, uSurfaceBand * 0.025);
        worldCenter.y = mix(
            worldCenter.y,
            max(worldCenter.y, sampledSurfaceHeight + clearance),
            surfaceNear
        );

        float flowLength = length(flow);
        vec3 flowDirection = flowLength > 0.000001
            ? flow / flowLength
            : vec3(0.0, 1.0, 0.0);
        float densityExponent = max(0.0, uDensityVisibility);
        float visibleDensity = densityExponent <= 0.0001
            ? 1.0
            : pow(max(0.0001, density01), densityExponent);
        float keep = step(particleHash(baseSeed + 101.9), visibleDensity);
        float visibleStrength = saturateValue(strength01 * max(0.0, uSpeedVisibility));

        vec2 logicalWindowCenter = centerCell * chunkSize;
        vec2 worldWindowCenter = vec2(
            logicalWindowCenter.x + uDpos.x - fieldPhase.x,
            logicalWindowCenter.y + uDpos.z + fieldPhase.y
        );
        float halfWindow = max(0.001, uWindowWorld * 0.5);
        vec2 relativeXZ = abs(worldCenter.xz - worldWindowCenter) / halfWindow;
        float edgeWidth = clamp(uEdgeFade, 0.01, 0.49);
        float edgeFadeXZ = 1.0 - smoothstep(
            1.0 - edgeWidth,
            1.0,
            max(relativeXZ.x, relativeXZ.y)
        );
        float heightSpan = max(0.001, uHeightRange.y - uHeightRange.x);
        float heightLow = uAnchorWorld.y + uHeightRange.x;
        float height01 = saturateValue((worldCenter.y - heightLow) / heightSpan);
        float edgeFadeY = smoothstep(0.0, edgeWidth, height01)
            * (1.0 - smoothstep(1.0 - edgeWidth, 1.0, height01));
        float lifeFadeWidth = min(0.4, lifetime * 0.2);
        float lifeFade = smoothstep(0.0, lifeFadeWidth, lifeAge)
            * (1.0 - smoothstep(lifetime - lifeFadeWidth, lifetime, lifeAge));
        float sizeRandom = particleHash(cycleSeed + 151.7);
        float particleScale = mix(
            1.0 - clamp(uSizeVariation, 0.0, 1.0),
            1.0 + clamp(uSizeVariation, 0.0, 1.0),
            sizeRandom
        );

        float directionProbe = max(0.02, max(uStreakLength, uSizePx * 0.002));
        vec4 clipCenter = projectionMatrix * viewMatrix * vec4(worldCenter, 1.0);
        vec4 clipTail = projectionMatrix * viewMatrix
            * vec4(worldCenter - flowDirection * directionProbe, 1.0);
        vec4 clipHead = projectionMatrix * viewMatrix
            * vec4(worldCenter + flowDirection * directionProbe, 1.0);
        vec2 directionNdc = clipHead.xy / max(0.0001, clipHead.w)
            - clipTail.xy / max(0.0001, clipTail.w);
        vec2 screenDirection = directionNdc * max(vec2(1.0), uResolution) * 0.5;
        if (dot(screenDirection, screenDirection) < 0.0000001) {
            screenDirection = vec2(0.0, 1.0);
        }
        screenDirection = normalize(screenDirection);
        vec2 screenNormal = vec2(screenDirection.y, -screenDirection.x);
        vec4 clipPoint = clipCenter;

        if (uShapeMode > 1.5) {
            float streakWorld = max(0.001, uStreakLength)
                * mix(0.3, 1.6, visibleStrength)
                * mix(0.55, 1.45, sizeRandom);
            vec3 worldPoint = worldCenter
                + flowDirection * position.y * streakWorld * 0.5;
            clipPoint = projectionMatrix * viewMatrix * vec4(worldPoint, 1.0);
            vec2 pixelOffset = screenNormal
                * position.x
                * max(0.1, uSizePx)
                * particleScale;
            clipPoint.xy += pixelOffset
                * 2.0
                / max(vec2(1.0), uResolution)
                * clipPoint.w;
        } else if (uShapeMode > 0.5) {
            float triangleLength = mix(0.8, 1.75, visibleStrength);
            vec2 pixelOffset = (
                screenNormal * position.x
                + screenDirection * position.y * triangleLength
            ) * max(0.1, uSizePx) * particleScale;
            clipPoint.xy += pixelOffset
                * 2.0
                / max(vec2(1.0), uResolution)
                * clipPoint.w;
        } else {
            vec2 pixelOffset = position.xy
                * max(0.1, uSizePx)
                * particleScale;
            clipPoint.xy += pixelOffset
                * 2.0
                / max(vec2(1.0), uResolution)
                * clipPoint.w;
        }

        vUv = uv;
        vColor = mix(uColorLow, uColorHigh, saturateValue(visibleStrength * 0.8 + life01 * 0.2));
        vAlpha = uOpacity
            * keep
            * lifeFade
            * surfaceVisibility
            * edgeFadeXZ
            * edgeFadeY
            * mix(0.35, 1.0, visibleStrength);
        gl_Position = clipPoint;
    }
`;

const FRAGMENT_SHADER = `
    precision highp float;

    uniform float uShapeMode;

    varying vec2 vUv;
    varying vec3 vColor;
    varying float vAlpha;

    void main() {
        float shapeAlpha = 1.0;
        if (uShapeMode > 1.5) {
            vec2 centered = abs(vUv - 0.5);
            float side = 1.0 - smoothstep(0.16, 0.5, centered.x);
            float cap = 1.0 - smoothstep(0.34, 0.5, centered.y);
            shapeAlpha = side * cap;
        } else if (uShapeMode > 0.5) {
            float triangleEdge = min(
                vUv.y,
                min(vUv.x - vUv.y * 0.5, 1.0 - vUv.y * 0.5 - vUv.x)
            );
            shapeAlpha = smoothstep(0.0, 0.035, triangleEdge);
        } else {
            float radius = length(vUv - 0.5);
            shapeAlpha = 1.0 - smoothstep(0.32, 0.5, radius);
        }
        float alpha = vAlpha * shapeAlpha;
        if (alpha <= 0.001) discard;
        gl_FragColor = vec4(vColor, alpha);
    }
`;

function externalDensityMode(mode: WorldWindDensityExternalMode) {
    if (mode === "blend") return 1;
    if (mode === "multiply") return 2;
    return 0;
}

function qualityCap(quality: WorldWindVisualizationQuality, customCount: number) {
    if (quality === "low") return 512;
    if (quality === "balanced") return 2048;
    if (quality === "high") return 8192;
    return Math.max(1, Math.floor(customCount));
}

function poolCount(
    quality: WorldWindVisualizationQuality,
    hardCap: number,
    windowChunks: number,
    particlesPerChunk: number,
) {
    const normalizedHardCap = Math.max(1, Math.floor(hardCap));
    const cells = Math.max(1, Math.floor(windowChunks)) ** 2;
    const spatialBudget = cells * Math.max(1, Math.floor(particlesPerChunk));
    return Math.max(1, Math.min(
        qualityCap(quality, normalizedHardCap),
        normalizedHardCap,
        spatialBudget,
    ));
}

function shapeMode(shape: WorldWindParticleShape) {
    if (shape === "triangles") return 1;
    if (shape === "streaks") return 2;
    return 0;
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
            uSizeVariation: { value: 0.4 },
            uOpacity: { value: 0.5 },
            uStreakLength: { value: 0.2 },
            uLifetimeRange: { value: new Vector2(1.6, 3.8) },
            uSpawnSpread: { value: 1 },
            uMotionScale: { value: 0.65 },
            uEdgeFade: { value: 0.18 },
            uShapeMode: { value: 0 },
            uChunkSize: { value: 1 },
            uWindowChunks: { value: 1 },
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
    private readonly _selectedAnchorWorld = new Vector3();
    private _mesh: Mesh<InstancedBufferGeometry, ShaderMaterial> | null = null;
    private _layoutKey = "";
    private _committedCount = 1;
    private _committedWindowChunks = 1;
    private _committedParticlesPerChunk = 1;
    private _committedShape: WorldWindParticleShape = "points";
    private _committedQuality: WorldWindVisualizationQuality = "balanced";

    readonly runtime = {
        active_cells: 0,
        active_particles: 0,
        particles_per_cell: 0,
        quality_cap: 0,
        pool_capacity: 0,
        window_chunks: 0,
    };

    constructor(private readonly _worldWind: WorldWindSystem) {
        super();
        this._latchLayoutConfig();
        this.name = "WorldWindParticleRenderer";
        this.visible = false;
    }

    /** Topology changes are latched on GUI/Quick commit, never on live drag. */
    commitLayout() {
        this._latchLayoutConfig();
    }

    update(
        worldField: WorldField | null,
        anchorWorld: Vector3,
        camera: Camera | null = null,
        _deltaSeconds = 0,
    ) {
        const config = this._worldWind.config;
        const visualization = config.visualization;
        const consumer = config.consumers.particles;
        const hasWorldConsumer = consumer.mode === "world"
            || (consumer.mode === "blend" && consumer.mix > 0.0001);
        const enabled = config.enabled
            && this._worldWind.runtime.enabled
            && visualization.enabled
            && hasWorldConsumer
            && visualization.opacity > 0.0001;

        this.visible = enabled;
        if (!enabled) {
            if (this._mesh) this._mesh.visible = false;
            this.runtime.active_cells = 0;
            this.runtime.active_particles = 0;
            this.runtime.particles_per_cell = 0;
            this.runtime.window_chunks = 0;
            return;
        }

        this._ensureLayout(this._committedCount, this._committedShape);
        if (!this._mesh) return;
        this._mesh.visible = true;

        const runtime = this._worldWind.runtime;
        const uniforms = this._material.uniforms;
        const heightSpan = Math.max(0.001, visualization.max_height - visualization.min_height);
        const chunkSize = worldField
            ? Math.max(1, Number(worldField.chunkConfig.chunkSize) || 1)
            : 1;
        // Ветер является глобальным аналитическим полем и не ограничивается
        // окном загруженных surface-data чанков WorldField.
        const activeWindowChunks = this._committedWindowChunks;
        const windowWorld = chunkSize * activeWindowChunks;
        const activeCells = activeWindowChunks * activeWindowChunks;
        const activeParticles = Math.min(
            this._committedCount,
            activeCells * this._committedParticlesPerChunk,
        );
        const consumerWeight = consumer.mode === "blend" ? consumer.mix : 1;
        if (visualization.anchor === "camera" && camera) {
            camera.getWorldPosition(this._selectedAnchorWorld);
        } else {
            this._selectedAnchorWorld.copy(anchorWorld);
        }
        this._mesh.geometry.instanceCount = activeParticles;
        this.runtime.active_cells = activeCells;
        this.runtime.active_particles = activeParticles;
        this.runtime.particles_per_cell = activeCells > 0
            ? activeParticles / activeCells
            : 0;
        this.runtime.window_chunks = activeWindowChunks;

        uniforms.uElapsed.value = runtime.elapsedSeconds;
        uniforms.uAnchorWorld.value.copy(this._selectedAnchorWorld);
        uniforms.uWindowWorld.value = windowWorld;
        uniforms.uChunkSize.value = chunkSize;
        uniforms.uWindowChunks.value = activeWindowChunks;
        uniforms.uHeightRange.value.set(visualization.min_height, visualization.max_height);
        uniforms.uSizePx.value = visualization.size;
        uniforms.uSizeVariation.value = visualization.size_variation;
        uniforms.uOpacity.value = visualization.opacity;
        uniforms.uStreakLength.value = visualization.streak_length;
        uniforms.uLifetimeRange.value.set(
            visualization.lifetime_min,
            visualization.lifetime_max,
        );
        uniforms.uSpawnSpread.value = visualization.spawn_spread;
        uniforms.uMotionScale.value = visualization.motion_scale;
        uniforms.uEdgeFade.value = visualization.edge_fade;
        uniforms.uShapeMode.value = shapeMode(this._committedShape);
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
            this._committedQuality,
            config.noise.octaves,
        );
        uniforms.uNoiseAdvection.value = config.noise.advection;
        uniforms.uNoisePhase.value = runtime.noisePhase;
        uniforms.uDensityEnabled.value = config.density.enabled ? 1 : 0;
        uniforms.uDensitySeed.value = config.density.seed;
        uniforms.uDensityScale.value = config.density.scale;
        uniforms.uDensityVerticalScale.value = config.density.vertical_scale;
        uniforms.uDensityOctaves.value = qualityOctaves(
            this._committedQuality,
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
        this.runtime.active_cells = 0;
        this.runtime.active_particles = 0;
        this.runtime.particles_per_cell = 0;
        this.runtime.window_chunks = 0;
        this.visible = false;
    }

    private _latchLayoutConfig() {
        const visualization = this._worldWind.config.visualization;
        this._committedQuality = visualization.quality;
        this._committedShape = visualization.shape;
        this._committedWindowChunks = Math.max(1, Math.floor(visualization.window_chunks));
        this._committedParticlesPerChunk = Math.max(
            1,
            Math.floor(visualization.particles_per_chunk),
        );
        this._committedCount = poolCount(
            this._committedQuality,
            visualization.count,
            this._committedWindowChunks,
            this._committedParticlesPerChunk,
        );
        this.runtime.quality_cap = qualityCap(
            this._committedQuality,
            visualization.count,
        );
        this.runtime.pool_capacity = this._committedCount;
    }

    private _ensureLayout(count: number, shape: WorldWindParticleShape) {
        const nextKey = `${shape}|${count}`;
        if (this._mesh && this._layoutKey === nextKey) return;

        const geometry = new InstancedBufferGeometry();
        if (shape === "triangles") {
            geometry.setAttribute("position", new BufferAttribute(TRIANGLE_POSITIONS, 3));
            geometry.setAttribute("uv", new BufferAttribute(TRIANGLE_UVS, 2));
            geometry.setIndex([0, 1, 2]);
        } else {
            geometry.setAttribute("position", new BufferAttribute(QUAD_POSITIONS, 3));
            geometry.setAttribute("uv", new BufferAttribute(QUAD_UVS, 2));
            geometry.setIndex([0, 1, 2, 0, 2, 3]);
        }

        const indices = new Float32Array(count);
        for (let index = 0; index < count; index += 1) {
            indices[index] = index;
        }
        geometry.setAttribute("aWindIndex", new InstancedBufferAttribute(indices, 1));
        geometry.instanceCount = count;

        if (!this._mesh) {
            this._mesh = new Mesh(geometry, this._material);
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
        this._mesh.name = shape === "points"
            ? "WorldWind:ParticlePoints"
            : shape === "triangles"
                ? "WorldWind:ParticleTriangles"
                : "WorldWind:ParticleStreaks";
        this._layoutKey = nextKey;
    }
}

export default WorldWindParticleRenderer;
