import {
    AdditiveBlending,
    Box3,
    BufferAttribute,
    Camera,
    Color,
    Frustum,
    Group,
    InstancedBufferAttribute,
    InstancedBufferGeometry,
    Matrix4,
    Mesh,
    NoBlending,
    ShaderMaterial,
    Vector2,
    Vector3,
    Vector4,
    WebGLRenderer,
} from "three";

import type { WorldField } from "../WorldField/WorldField";
import type {
    WorldWindDensityExternalMode,
    WorldWindParticlePresentation,
    WorldWindParticleRenderStyle,
    WorldWindParticleShape,
    WorldWindRegionSampleColorBy,
    WorldWindVisualizationQuality,
} from "./WorldWindConfig";
import {
    WORLD_WIND_DEBUG_COLORS,
    WORLD_WIND_HEIGHT_LAYER_COLORS,
    WORLD_WIND_REGION_COLORS,
} from "./WorldWindGuiMeta";
import type { WorldWindSystem } from "./WorldWindSystem";
import { WorldWindRegionSetLayout } from "./WorldWindRegionLayout";
import { WorldWindVolumeLayout } from "./WorldWindVolumeLayout";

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

const REGION_COUNT = 3;
const REGION_HASH_PERIOD = 4093;

const positiveModulo = (value: number, period: number) => {
    const remainder = value % period;
    return remainder < 0 ? remainder + period : remainder;
};

const finiteCount = (value: unknown, fallback = 0) => {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? Math.max(0, Math.floor(numeric)) : fallback;
};

const finiteMetric = (value: unknown, fallback = 0) => {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : fallback;
};

type WorldWindRegionLayoutRuntimeContract = {
    readonly residencyFocusCell?: Vector3;
    readonly focusPosition?: Vector3;
    readonly focusCellPosition?: Vector3;
    readonly residentCellCount?: number;
    readonly preloadCellCount?: number;
    readonly visibleCellCount?: number;
    readonly sweptPreloadMaxCells?: number;
    readonly maximumSweptPreloadCellCount?: number;
    readonly retainedCellCount?: number;
    readonly incomingCellCount?: number;
    readonly outgoingCellCount?: number;
    readonly planeDeltaStable?: boolean;
    readonly sweptPreload?: boolean;
    readonly hysteresisCells?: number;
    readonly teleportReset?: boolean;
};

const VERTEX_SHADER = `
    precision highp float;

    attribute float aWindIndex;

    uniform float uElapsed;
    uniform vec3 uAnchorWorld;
    uniform float uWindowWorld;
    uniform vec2 uHeightRange;
    uniform vec2 uResolution;
    uniform float uSizePx;
    uniform float uWorldSize;
    uniform float uSizeSpace;
    uniform float uSizeVariation;
    uniform float uOpacity;
    uniform float uStreakLength;
    uniform vec2 uLifetimeRange;
    uniform float uSpawnSpread;
    uniform float uMotionScale;
    uniform float uEdgeFade;
    uniform float uShapeMode;
    uniform float uPresentationMode;
    uniform float uIndicatorShare;
    uniform float uIndicatorThreshold;
    uniform float uChunkSize;
    uniform float uWindowChunks;
    uniform float uVerticalCells;
    uniform float uHeightReference;
    uniform vec3 uVolumeCenterCell;
    uniform vec3 uVolumeAnchorCell;
    uniform vec3 uVolumeCenterWorld;
    uniform vec3 uVolumeCellSize;
    uniform float uRegionMode;
    uniform float uRegionTotalCells;
    uniform vec3 uRegionSampleMinRelative[3];
    uniform vec3 uRegionSampleSize[3];
    uniform float uRegionSampleStep;
    uniform vec3 uRegionBoundsMinRelative[3];
    uniform vec3 uRegionBoundsSize[3];
    // x=число samples, y=edge fade, z=priority,
    // w=coverage(world_stratum=1) + frustumVisible*2.
    uniform vec4 uRegionMeta[3];
    uniform vec3 uRegionFocusModulo;
    // xyz=continuous focus offset from Schmitt-latched cell, w=hysteresis cells.
    uniform vec4 uRegionFocusOffset;
    uniform vec4 uResidencyWindows;
    uniform vec3 uGridReferenceWorld;
    uniform float uDensityVisibility;
    uniform float uSpeedVisibility;
    uniform vec3 uColorLow;
    uniform vec3 uColorHigh;
    uniform float uLayerColorMix;
    uniform vec3 uLayerColorSurface;
    uniform vec3 uLayerColorAir;
    uniform vec3 uLayerColorCloud;
    uniform float uSampleColorMode;
    uniform vec3 uRegionColorGround;
    uniform vec3 uRegionColorMid;
    uniform vec3 uRegionColorSky;
    uniform vec3 uResidencyColorNear;
    uniform vec3 uResidencyColorMid;
    uniform vec3 uResidencyColorFar;
    uniform vec3 uResidencyColorPreload;
    uniform vec3 uStrengthColorLow;
    uniform vec3 uStrengthColorHigh;
    uniform vec3 uDensityColorLow;
    uniform vec3 uDensityColorHigh;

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
    uniform float uDensityExternalSurfaceFullHeight;
    uniform float uDensityExternalSurfaceFadeHeight;
    uniform float uDensityPhase;

    uniform float uVerticalProfilesEnabled;
    uniform float uProfileSurfaceFullHeight;
    uniform float uProfileSurfaceFadeHeight;
    uniform float uProfileCloudFadeHeight;
    uniform float uCloudCenterWorldY;
    uniform float uCloudHalfHeight;
    // x=speed, y=direction offset degrees, z=variation, w=vertical response.
    uniform vec4 uProfileSurface;
    uniform vec4 uProfileAir;
    uniform vec4 uProfileCloud;
    uniform float uProfileSurfaceDensity;
    uniform float uProfileAirDensity;
    uniform float uProfileCloudDensity;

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
    uniform vec2 uTexture_ring_offset;
    uniform float uTexture_window_chunks;
    uniform float uTexture_chunk_resolution;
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
    varying float vShapeMode;
    varying float vFlowIndicator;
    varying float vStrength;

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

    vec3 regionDebugColor(float ordinal) {
        if (ordinal < 0.5) return uRegionColorGround;
        if (ordinal < 1.5) return uRegionColorMid;
        return uRegionColorSky;
    }

    vec3 residencyDebugColor(
        float distanceCells,
        float nearRadius,
        float midRadius,
        float farRadius
    ) {
        if (distanceCells <= nearRadius) return uResidencyColorNear;
        if (distanceCells <= midRadius) return uResidencyColorMid;
        if (distanceCells <= farRadius) return uResidencyColorFar;
        return uResidencyColorPreload;
    }

    vec3 strengthBrightness(vec3 color, float strength01) {
        return color * mix(0.35, 1.15, smoothValue(strength01));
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
        float windowChunks = max(1.0, floor(uTexture_window_chunks + 0.5));
        float physicalSlots = windowChunks + 1.0;
        float chunkResolution = max(1.0, floor(uTexture_chunk_resolution + 0.5));
        float logicalResolution = windowChunks * chunkResolution;
        float textureWidth = physicalSlots * (chunkResolution + 1.0);
        vec2 gridPosition = clamp(normalized, vec2(0.0), vec2(1.0)) * logicalResolution;
        vec2 logicalChunk = min(floor(gridPosition / chunkResolution), vec2(windowChunks - 1.0));
        vec2 localGrid = gridPosition - logicalChunk * chunkResolution;
        vec2 physicalChunk = mod(logicalChunk + uTexture_ring_offset, vec2(physicalSlots));
        vec2 physicalGrid = physicalChunk * (chunkResolution + 1.0) + localGrid;
        return (physicalGrid + 0.5) / textureWidth;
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

    vec3 resolveLayerWeights(
        float sampleWorldY,
        float surfaceDistance,
        float hasSurface
    ) {
        float surfaceWeight = hasSurface * (
            1.0 - smoothstep(
                uProfileSurfaceFullHeight,
                max(uProfileSurfaceFullHeight + 0.0001, uProfileSurfaceFadeHeight),
                max(0.0, surfaceDistance)
            )
        );
        float cloudOutsideDistance = max(
            0.0,
            abs(sampleWorldY - uCloudCenterWorldY) - max(0.0, uCloudHalfHeight)
        );
        float cloudRawWeight = uCloudHalfHeight > 0.0001
            ? 1.0 - smoothstep(
                0.0,
                max(0.0001, uProfileCloudFadeHeight),
                cloudOutsideDistance
            )
            : 0.0;
        float cloudWeight = cloudRawWeight * (1.0 - surfaceWeight);
        float airWeight = max(0.0, 1.0 - surfaceWeight - cloudWeight);
        return vec3(surfaceWeight, airWeight, cloudWeight);
    }

    void sampleParticleWind(
        vec3 logicalPosition,
        float sampleWorldY,
        float surfaceDistance,
        float hasSurface,
        float externalDensity,
        out vec3 flow,
        out float density01,
        out float strength01
    ) {
        vec3 gust = vec3(0.0);
        vec3 noise = vec3(0.0);
        vec3 layerWeights = resolveLayerWeights(
            sampleWorldY,
            surfaceDistance,
            hasSurface
        );
        float surfaceWeight = layerWeights.x;
        float airWeight = layerWeights.y;
        float cloudWeight = layerWeights.z;
        vec4 profile = vec4(1.0, 0.0, 1.0, 1.0);
        float profileDensity = 1.0;
        vec2 directionOffsetVector = vec2(1.0, 0.0);

        if (uVerticalProfilesEnabled > 0.5) {
            profile = uProfileSurface * surfaceWeight
                + uProfileAir * airWeight
                + uProfileCloud * cloudWeight;
            profileDensity = uProfileSurfaceDensity * surfaceWeight
                + uProfileAirDensity * airWeight
                + uProfileCloudDensity * cloudWeight;
            directionOffsetVector = vec2(
                cos(radians(uProfileSurface.y)) * surfaceWeight
                    + cos(radians(uProfileAir.y)) * airWeight
                    + cos(radians(uProfileCloud.y)) * cloudWeight,
                sin(radians(uProfileSurface.y)) * surfaceWeight
                    + sin(radians(uProfileAir.y)) * airWeight
                    + sin(radians(uProfileCloud.y)) * cloudWeight
            );
        }

        float directionOffset = length(directionOffsetVector) > 0.000001
            ? atan(directionOffsetVector.y, directionOffsetVector.x)
            : 0.0;
        float directionAngle = atan(uWindDirection.z, uWindDirection.x)
            + directionOffset;
        vec3 profileDirection = vec3(cos(directionAngle), 0.0, sin(directionAngle));
        float horizontalBaseSpeed = length(uBaseVelocity.xz) * profile.x;
        vec3 profileBase = vec3(
            profileDirection.x * horizontalBaseSpeed,
            uBaseVelocity.y * profile.x * profile.w,
            profileDirection.z * horizontalBaseSpeed
        );
        float baseLength = length(profileBase);

        if (
            uGustEnabled > 0.5
            && baseLength > 0.000001
            && uGustStrength > 0.000001
            && uConsumerGustResponse > 0.000001
        ) {
            vec3 gustPoint = vec3(
                (logicalPosition.x - uAdvectionOffset.x * 0.72) / max(0.0001, uGustScale) + uGustPhase * 0.71,
                (logicalPosition.y - uAdvectionOffset.y * 0.35) / max(0.0001, uGustScale) * uGustVerticalScale + uGustPhase * 0.23,
                (logicalPosition.z - uAdvectionOffset.z * 0.72) / max(0.0001, uGustScale) - uGustPhase * 0.43
            );
            float gust01 = pow(smoothstep(0.08, 0.92, fbm3(gustPoint, uGustSeed, 2.0)), uGustSharpness);
            gust = profileBase
                * ((gust01 * 2.0 - 1.0) * uGustStrength * profile.z);
        }

        if (
            uNoiseEnabled > 0.5
            && baseLength > 0.000001
            && uConsumerNoiseResponse > 0.000001
            && (uNoiseStrength > 0.000001 || uNoiseVerticalStrength > 0.000001)
        ) {
            vec3 noisePoint = vec3(
                (logicalPosition.x - uAdvectionOffset.x * uNoiseAdvection) / max(0.0001, uNoiseScale) + uNoisePhase * 0.37,
                (logicalPosition.y - uAdvectionOffset.y * uNoiseAdvection) / max(0.0001, uNoiseScale) * uNoiseVerticalScale - uNoisePhase * 0.19,
                (logicalPosition.z - uAdvectionOffset.z * uNoiseAdvection) / max(0.0001, uNoiseScale) + uNoisePhase * 0.53
            );
            float lateral = fbm3(noisePoint + vec3(17.13, -5.7, 3.2), uNoiseSeed, uNoiseOctaves) * 2.0 - 1.0;
            float forward = fbm3(noisePoint + vec3(-11.8, 19.4, -7.1), uNoiseSeed + 313.0, uNoiseOctaves) * 2.0 - 1.0;
            float vertical = fbm3(noisePoint + vec3(4.9, 2.6, 23.7), uNoiseSeed + 719.0, uNoiseOctaves) * 2.0 - 1.0;
            float horizontalSpeed = length(profileBase.xz);
            vec3 side = vec3(-profileDirection.z, 0.0, profileDirection.x);
            noise = side * lateral * horizontalSpeed * uNoiseStrength * profile.z;
            noise += profileDirection
                * forward
                * horizontalSpeed
                * uNoiseStrength
                * 0.35
                * profile.z;
            noise.y += vertical
                * baseLength
                * uNoiseVerticalStrength
                * profile.z
                * profile.w;
        }

        vec3 rawFlow = profileBase + gust + noise;
        density01 = 1.0;
        vec3 densityDelta = vec3(0.0);
        if (uDensityEnabled > 0.5) {
            vec3 densityPoint = vec3(
                (logicalPosition.x - uAdvectionOffset.x) / max(0.0001, uDensityScale) + uDensityPhase * 0.29,
                (logicalPosition.y - uAdvectionOffset.y) / max(0.0001, uDensityScale) * uDensityVerticalScale + uDensityPhase * 0.17,
                (logicalPosition.z - uAdvectionOffset.z) / max(0.0001, uDensityScale) - uDensityPhase * 0.41
            );
            float rawDensity = fbm3(densityPoint, uDensitySeed, uDensityOctaves);
            float threshold = 1.0 - uDensityCoverage;
            density01 = smoothstep(
                threshold - uDensitySoftness,
                threshold + uDensitySoftness,
                rawDensity
            );
            if (uDensityExternalMode > 0.5 && externalDensity >= 0.0) {
                float surfaceInfluence = hasSurface * (
                    1.0 - smoothstep(
                        uDensityExternalSurfaceFullHeight,
                        max(
                            uDensityExternalSurfaceFullHeight + 0.0001,
                            uDensityExternalSurfaceFadeHeight
                        ),
                        max(0.0, surfaceDistance)
                    )
                );
                float externalMix = uDensityExternalMix * surfaceInfluence;
                if (uDensityExternalMode > 1.5) {
                    density01 = mix(density01, density01 * externalDensity, externalMix);
                } else {
                    density01 = mix(density01, externalDensity, externalMix);
                }
            }
            density01 = saturateValue(density01 * profileDensity);
            float denseSpeed = uDensityFloor + (1.0 - uDensityFloor) * density01;
            float densityMultiplier = mix(1.0, denseSpeed, uDensityInfluence);
            densityDelta = rawFlow * (densityMultiplier - 1.0);
        }

        flow = profileBase;
        flow += gust * uConsumerGustResponse;
        flow += noise * uConsumerNoiseResponse;
        flow += densityDelta * uConsumerDensityResponse;
        flow.xz *= uConsumerResponse;
        flow.y *= uConsumerResponse * uConsumerVerticalResponse;
        flow *= uConsumerWeight;
        float profileReferenceSpeed = uReferenceSpeed
            * profile.x
            * max(1.0, max(profile.z, profile.w));
        strength01 = profileReferenceSpeed > 0.000001
            ? saturateValue(length(flow) / profileReferenceSpeed)
            : 0.0;
    }

    void main() {
        float chunkSize = max(0.001, uChunkSize);
        float regionMode = step(0.5, uRegionMode);
        float windowChunks = max(1.0, floor(uWindowChunks + 0.5));
        float xzCellCount = windowChunks * windowChunks;
        float verticalCells = max(1.0, floor(uVerticalCells + 0.5));
        float staticVolume = step(0.5, uPresentationMode);
        float tracerPresentation = 1.0 - staticVolume;
        float legacyDistributionCellCount = mix(
            xzCellCount,
            xzCellCount * verticalCells,
            staticVolume
        );
        float regionDistributionCellCount = max(1.0, floor(uRegionTotalCells + 0.5));
        float distributionCellCount = mix(
            legacyDistributionCellCount,
            regionDistributionCellCount,
            regionMode
        );
        float particleIndex = floor(aWindIndex + 0.5);
        // Legacy Slab сохраняет прежнюю перестановку. Region Grid пакуется
        // напрямую: identity клетки выводится из выровненной по глобальной
        // решётке координаты и не зависит от перестановки вокруг focus.
        float distributionStride = mix(37.0, 1.0, regionMode);
        float distributionIndex = mod(
            particleIndex * distributionStride,
            distributionCellCount
        );
        float cellIndex = mod(distributionIndex, xzCellCount);
        float verticalLayerIndex = floor(distributionIndex / xzCellCount);
        float slotIndex = floor(particleIndex / distributionCellCount);
        vec2 localCell = vec2(
            mod(cellIndex, windowChunks),
            floor(cellIndex / windowChunks)
        ) - vec2(floor(windowChunks * 0.5));

        vec2 fieldPhase = vec2(
            time * speed.x - uFieldOffset.x,
            time * speed.y + uFieldOffset.y
        );
        // WorldFieldGenerator индексирует чанки через Math.round(axis / size),
        // а chunkX * size является центром клетки. GPU-окно использует ту же
        // решётку, чтобы частицы, planned trace и density sampling совпадали.
        vec2 centerCell = uVolumeCenterCell.xz;
        vec2 legacyLogicalCell = centerCell + localCell;
        float legacyLogicalYCell = uVolumeCenterCell.y
            + verticalLayerIndex
            - floor(verticalCells * 0.5);

        // Region records are compact bounds, not particle records. The loop is
        // constant-sized for WebGL1 and maps an instance to exactly one active
        // cell in the shared Ground/Mid/Sky pool.
        vec3 regionSampleMinRelative = vec3(0.0);
        vec3 regionSampleSize = vec3(1.0);
        vec3 regionSampleStep = vec3(1.0);
        vec3 regionBoundsMinRelative = vec3(0.0);
        vec3 regionBoundsSize = vec3(1.0);
        float regionCoverage = 0.0;
        float regionEdgeFadeCells = 0.0;
        float regionFrustumVisible = 1.0;
        float regionCursor = distributionIndex;
        float regionLocalIndex = 0.0;
        float regionSelected = 0.0;
        float regionOrdinal = 0.0;
        float regionPriority = -1000000.0;
        for (int regionIndex = 0; regionIndex < 3; regionIndex++) {
            vec4 regionMeta = uRegionMeta[regionIndex];
            float regionCellCount = max(0.0, regionMeta.x);
            if (regionSelected < 0.5 && regionCellCount > 0.5 && regionCursor < regionCellCount) {
                regionSampleMinRelative = uRegionSampleMinRelative[regionIndex];
                regionSampleSize = max(vec3(1.0), uRegionSampleSize[regionIndex]);
                regionSampleStep = vec3(max(1.0, uRegionSampleStep));
                regionBoundsMinRelative = uRegionBoundsMinRelative[regionIndex];
                regionBoundsSize = max(vec3(1.0), uRegionBoundsSize[regionIndex]);
                regionCoverage = step(0.5, mod(regionMeta.w, 2.0));
                regionEdgeFadeCells = max(0.0, regionMeta.y);
                regionFrustumVisible = step(1.5, regionMeta.w);
                regionLocalIndex = regionCursor;
                regionOrdinal = float(regionIndex);
                regionPriority = regionMeta.z;
                regionSelected = 1.0;
            }
            regionCursor -= regionCellCount;
        }
        float regionLocalX = mod(regionLocalIndex, regionSampleSize.x);
        float regionPlaneIndex = floor(regionLocalIndex / regionSampleSize.x);
        float regionLocalZ = mod(regionPlaneIndex, regionSampleSize.z);
        float regionLocalY = floor(regionPlaneIndex / regionSampleSize.z);
        vec3 regionLogicalCellRelative = regionSampleMinRelative + vec3(
            regionLocalX,
            regionLocalY,
            regionLocalZ
        ) * regionSampleStep;
        // Overlapping compact boxes deliberately share one pool. Resolve their
        // owner by explicit priority and then stable region id, never draw order.
        float regionWinnerOrdinal = regionOrdinal;
        float regionWinnerPriority = regionPriority;
        for (int candidateIndex = 0; candidateIndex < 3; candidateIndex++) {
            vec4 candidateMeta = uRegionMeta[candidateIndex];
            vec3 candidateMin = uRegionBoundsMinRelative[candidateIndex];
            vec3 candidateSize = max(vec3(1.0), uRegionBoundsSize[candidateIndex]);
            vec3 candidateLocal = regionLogicalCellRelative - candidateMin;
            float candidateInsideXZ = step(0.0, candidateLocal.x)
                * step(0.0, candidateLocal.z)
                * (1.0 - step(candidateSize.x, candidateLocal.x))
                * (1.0 - step(candidateSize.z, candidateLocal.z));
            float candidateInsideY = step(0.0, candidateLocal.y)
                * (1.0 - step(candidateSize.y, candidateLocal.y));
            float candidateInside = mix(
                candidateInsideXZ * candidateInsideY,
                candidateInsideY,
                step(0.5, mod(candidateMeta.w, 2.0))
            )
                * step(0.5, candidateMeta.x);
            float candidatePriority = candidateMeta.z;
            float candidateOrdinal = float(candidateIndex);
            if (candidateInside > 0.5 && (
                candidatePriority > regionWinnerPriority + 0.0001
                || (
                    abs(candidatePriority - regionWinnerPriority) <= 0.0001
                    && candidateOrdinal < regionWinnerOrdinal
                )
            )) {
                regionWinnerPriority = candidatePriority;
                regionWinnerOrdinal = candidateOrdinal;
            }
        }
        float regionWinnerKeep = 1.0 - step(
            0.5,
            abs(regionWinnerOrdinal - regionOrdinal)
        );
        vec2 logicalCell = mix(
            legacyLogicalCell,
            regionLogicalCellRelative.xz,
            regionMode
        );
        float logicalYCell = mix(
            legacyLogicalYCell,
            regionLogicalCellRelative.y,
            regionMode
        );

        // После долгого WORLD_SCROLL координаты клетки остаются в малом точном
        // float-диапазоне. CPU передаёт focus по модулю фиксированного простого
        // периода; focus-relative клетка восстанавливает ту же стабильную
        // глобальную identity без потери точности на вычитании больших чисел.
        vec3 regionLogicalCellModulo = vec3(
            positiveMod(
                uRegionFocusModulo.x + regionLogicalCellRelative.x,
                ${REGION_HASH_PERIOD.toFixed(1)}
            ),
            positiveMod(
                uRegionFocusModulo.y + regionLogicalCellRelative.y,
                ${REGION_HASH_PERIOD.toFixed(1)}
            ),
            positiveMod(
                uRegionFocusModulo.z + regionLogicalCellRelative.z,
                ${REGION_HASH_PERIOD.toFixed(1)}
            )
        );
        float legacyTracerBaseSeed = particleHash(vec3(
            logicalCell,
            slotIndex + 0.173
        ));
        float regionCellSeed = particleHash(vec3(
            regionLogicalCellModulo.x + regionOrdinal * 307.0,
            regionLogicalCellModulo.y + regionOrdinal * 613.0,
            regionLogicalCellModulo.z + regionOrdinal * 919.0
        ));
        float regionBaseSeed = particleHash(vec3(
            regionCellSeed,
            slotIndex + 0.173,
            regionOrdinal + 47.19
        ));
        float tracerBaseSeed = mix(
            legacyTracerBaseSeed,
            regionBaseSeed,
            regionMode
        );
        float heightSpan = max(0.001, uHeightRange.y - uHeightRange.x);
        float centerYCell = uVolumeCenterCell.y;
        float legacyStaticCellSeed = particleHash(vec3(
            logicalCell.x,
            logicalYCell,
            logicalCell.y
        ));
        float staticBaseSeed = particleHash(vec3(
            legacyStaticCellSeed,
            slotIndex + 0.173,
            47.19
        ));
        staticBaseSeed = mix(staticBaseSeed, regionBaseSeed, regionMode);
        float baseSeed = mix(tracerBaseSeed, staticBaseSeed, staticVolume);
        baseSeed = mix(baseSeed, staticBaseSeed, regionMode);
        float lifetime = 1.0;
        float lifeAge = 0.0;
        float life01 = 0.0;
        float positionSeed = baseSeed;
        if (tracerPresentation > 0.5) {
            lifetime = max(0.1, mix(
                min(uLifetimeRange.x, uLifetimeRange.y),
                max(uLifetimeRange.x, uLifetimeRange.y),
                particleHash(baseSeed + 3.17)
            ));
            float phaseOffset = baseSeed * lifetime * clamp(uSpawnSpread, 0.0, 1.0);
            float cycleClock = max(0.0, uElapsed) + phaseOffset;
            float cycleIndex = floor(cycleClock / lifetime);
            lifeAge = positiveMod(cycleClock, lifetime);
            life01 = saturateValue(lifeAge / lifetime);
            vec3 cycleCell = mix(
                vec3(logicalCell.x, logicalYCell, logicalCell.y),
                regionLogicalCellModulo,
                regionMode
            );
            positionSeed = particleHash(vec3(
                cycleCell.x + cycleIndex * 0.013,
                cycleCell.z - cycleIndex * 0.017,
                cycleCell.y + slotIndex + cycleIndex * 7.31
                    + regionOrdinal * 101.0 * regionMode
            ));
        }
        float spawnX = particleHash(positionSeed + 11.13);
        float spawnY = particleHash(positionSeed + 37.71);
        float spawnZ = particleHash(positionSeed + 71.37);

        float tracerAnchorLogicalY = mix(
            uAnchorWorld.y - uDpos.y,
            0.0,
            uHeightReference
        );
        float tracerSpawnY = tracerAnchorLogicalY
            + mix(uHeightRange.x, uHeightRange.y, spawnY);
        vec3 legacyLayoutSpawnWorld = uVolumeCenterWorld + vec3(
            (logicalCell.x - centerCell.x + spawnX - 0.5) * uVolumeCellSize.x,
            (logicalYCell - centerYCell + spawnY - 0.5) * uVolumeCellSize.y,
            (logicalCell.y - centerCell.y + spawnZ - 0.5) * uVolumeCellSize.z
        );
        // Rebase around the current focus cell. This avoids cancelling huge
        // opposite WORLD_SCROLL/cell-zero values in GPU float32 after long runs.
        vec3 regionLayoutSpawnWorld = uGridReferenceWorld + vec3(
            (regionLogicalCellRelative.x + spawnX - 0.5) * chunkSize,
            (regionLogicalCellRelative.y + spawnY - 0.5) * chunkSize,
            (regionLogicalCellRelative.z + spawnZ - 0.5) * chunkSize
        );
        vec3 layoutSpawnWorld = mix(
            legacyLayoutSpawnWorld,
            regionLayoutSpawnWorld,
            regionMode
        );
        vec3 spawnWorld = vec3(
            layoutSpawnWorld.x,
            mix(
                tracerSpawnY + uDpos.y,
                layoutSpawnWorld.y,
                max(staticVolume, regionMode)
            ),
            layoutSpawnWorld.z
        );
        vec3 logicalSpawn = vec3(
            spawnWorld.x - uDpos.x + fieldPhase.x,
            spawnWorld.y - uDpos.y,
            spawnWorld.z - uDpos.z - fieldPhase.y
        );
        // Layout cells are world-stable, while the sampled procedural wind is
        // allowed to advect through them. Keep these coordinate spaces separate.

        float spawnHasSurface = surfaceCoverage(spawnWorld.xz);
        float spawnSurfaceHeight = uDpos.y;
        if (spawnHasSurface > 0.5) {
            spawnSurfaceHeight = surfaceHeight(spawnWorld.xz);
        }
        // Negative means that no canonical WorldField density was supplied.
        // Procedural volume density then stays untouched, matching the CPU path.
        float externalDensity = -1.0;
        if (spawnHasSurface > 0.5 && uGroundHeightMaskEnabled > 0.5) {
            externalDensity = groundHeightMask(spawnSurfaceHeight - uDpos.y);
        }
        float spawnSurfaceDistance = spawnWorld.y - spawnSurfaceHeight;

        vec3 flow;
        float density01;
        float strength01;
        sampleParticleWind(
            logicalSpawn,
            spawnWorld.y,
            spawnSurfaceDistance,
            spawnHasSurface,
            externalDensity,
            flow,
            density01,
            strength01
        );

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
            + flow * lifeAge * max(0.0, uMotionScale) * tracerPresentation;
        vec3 worldCenter = vec3(
            logicalCenter.x + uDpos.x - fieldPhase.x,
            logicalCenter.y + uDpos.y,
            logicalCenter.z + uDpos.z + fieldPhase.y
        );
        worldCenter = mix(worldCenter, layoutSpawnWorld, staticVolume);

        float hasSurface = surfaceCoverage(worldCenter.xz);
        float sampledSurfaceHeight = uDpos.y;
        if (hasSurface > 0.5) {
            sampledSurfaceHeight = surfaceHeight(worldCenter.xz);
        }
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
        float densityRank = particleHash(baseSeed + 101.9);
        float tracerKeep = step(densityRank, visibleDensity);
        // Статичная XYZ-решётка не перерождает точки: движущаяся density-область
        // лишь плавно проявляет или гасит стабильные samples.
        float staticKeep = smoothstep(
            max(0.0, densityRank - 0.04),
            min(1.0, densityRank + 0.04),
            visibleDensity
        );
        float keep = mix(tracerKeep, staticKeep, staticVolume);
        float visibleStrength = saturateValue(strength01 * max(0.0, uSpeedVisibility));

        float indicatorThreshold = clamp(uIndicatorThreshold, 0.0, 0.999);
        float indicatorImportance = smoothstep(
            indicatorThreshold,
            1.0,
            density01
        ) * visibleStrength;
        float indicatorProbability = clamp(uIndicatorShare, 0.0, 1.0)
            * indicatorImportance;
        float hybridPresentation = step(1.5, uPresentationMode);
        float flowIndicator = hybridPresentation
            * step(0.000001, indicatorProbability)
            * step(particleHash(baseSeed + 211.7), indicatorProbability);

        vec2 worldWindowCenter = uVolumeCenterWorld.xz;
        float halfWindow = max(0.001, uWindowWorld * 0.5);
        vec2 relativeXZ = abs(worldCenter.xz - worldWindowCenter) / halfWindow;
        float edgeWidth = clamp(uEdgeFade, 0.01, 0.49);
        float edgeFadeXZ = 1.0 - smoothstep(
            1.0 - edgeWidth,
            1.0,
            max(relativeXZ.x, relativeXZ.y)
        );
        float tracerHeightLow = mix(
            uAnchorWorld.y + uHeightRange.x,
            uDpos.y + uHeightRange.x,
            uHeightReference
        );
        float staticWindowCenterY = uVolumeCenterWorld.y;
        float staticHeightLow = staticWindowCenterY - heightSpan * 0.5;
        float heightLow = mix(tracerHeightLow, staticHeightLow, staticVolume);
        float height01 = saturateValue((worldCenter.y - heightLow) / heightSpan);
        float edgeFadeY = smoothstep(0.0, edgeWidth, height01)
            * (1.0 - smoothstep(1.0 - edgeWidth, 1.0, height01));
        // Непрерывная позиция anchor-cell гасит уходящую строку до recycle и
        // вводит новую строку с нулевого scale без CPU-таймеров на ячейку.
        float supportXZ = windowChunks * 0.5;
        float fadeCellsXZ = max(0.001, edgeWidth * windowChunks);
        vec2 cellDistanceXZ = abs(logicalCell - uVolumeAnchorCell.xz);
        float cellEntryFadeXZ = 1.0 - smoothstep(
            supportXZ - fadeCellsXZ,
            supportXZ,
            max(cellDistanceXZ.x, cellDistanceXZ.y)
        );
        float supportY = verticalCells * 0.5;
        float fadeCellsY = max(0.001, edgeWidth * verticalCells);
        float cellEntryFadeY = 1.0 - smoothstep(
            supportY - fadeCellsY,
            supportY,
            abs(logicalYCell - uVolumeAnchorCell.y)
        );
        float cellEntryFade = cellEntryFadeXZ
            * mix(1.0, cellEntryFadeY, staticVolume);
        float legacyWindowFade = mix(
            edgeFadeXZ * edgeFadeY,
            cellEntryFade,
            staticVolume
        );
        vec3 regionCellCoordinate = regionLogicalCellRelative
            - regionBoundsMinRelative
            + vec3(spawnX, spawnY, spawnZ);
        vec3 regionEdgeDistance = min(
            regionCellCoordinate,
            regionBoundsSize - regionCellCoordinate
        );
        float boundedRegionNearestEdge = min(
            regionEdgeDistance.x,
            min(regionEdgeDistance.y, regionEdgeDistance.z)
        );
        // У world stratum фиксированы границы Y, а XZ следует residency demand.
        // Поэтому физический boundary fade действует только по Y; горизонтальной
        // видимостью управляет отдельный Far residency fade ниже.
        float regionNearestEdge = mix(
            boundedRegionNearestEdge,
            regionEdgeDistance.y,
            step(0.5, regionCoverage)
        );
        float regionBoundaryFade = regionEdgeFadeCells > 0.0001
            ? smoothstep(0.0, regionEdgeFadeCells, regionNearestEdge)
            : 1.0;
        vec3 regionCellDistance = abs(
            regionLogicalCellRelative - uRegionFocusOffset.xyz
        );
        float regionChebyshevDistance = max(
            regionCellDistance.x,
            max(regionCellDistance.y, regionCellDistance.z)
        );
        vec3 latchedRegionCellDistance = abs(regionLogicalCellRelative);
        float latchedRegionChebyshevDistance = max(
            latchedRegionCellDistance.x,
            max(latchedRegionCellDistance.y, latchedRegionCellDistance.z)
        );
        float nearRadius = max(0.0, (uResidencyWindows.x - 1.0) * 0.5);
        float midRadius = max(nearRadius, (uResidencyWindows.y - 1.0) * 0.5);
        float farRadius = max(midRadius, (uResidencyWindows.z - 1.0) * 0.5);
        float hysteresisCells = clamp(uRegionFocusOffset.w, 0.0, 0.49);
        float residencyFadeCells = max(0.5, hysteresisCells);
        float nearBlend = 1.0 - smoothstep(
            nearRadius - residencyFadeCells,
            nearRadius + residencyFadeCells,
            regionChebyshevDistance
        );
        float midBlend = 1.0 - smoothstep(
            midRadius - residencyFadeCells,
            midRadius + residencyFadeCells,
            regionChebyshevDistance
        );
        // На Schmitt transition incoming cell меняет Preload -> Far при той же
        // continuous distance. Fade заканчивается ровно в этой точке, поэтому
        // prepared Preload никогда не становится видимым, а новая Far plane
        // входит с нулевой alpha без pop.
        float farBoundary = farRadius + 0.5 - hysteresisCells;
        float farVisibility = 1.0 - smoothstep(
            farBoundary - residencyFadeCells,
            farBoundary,
            regionChebyshevDistance
        );
        float latchedFarEligible = 1.0 - step(
            farRadius + 0.5,
            latchedRegionChebyshevDistance
        );
        float regionTierShare = mix(0.38, 0.68, midBlend);
        regionTierShare = mix(regionTierShare, 1.0, nearBlend);
        float regionTierKeep = step(
            particleHash(baseSeed + 631.7),
            regionTierShare
        );
        float regionWindowFade = regionBoundaryFade
            * regionTierKeep
            * regionWinnerKeep
            * regionFrustumVisible
            * farVisibility
            * latchedFarEligible;
        float windowFade = mix(legacyWindowFade, regionWindowFade, regionMode);
        float lifeFade = 1.0;
        if (tracerPresentation > 0.5) {
            float lifeFadeWidth = min(0.4, lifetime * 0.2);
            lifeFade = smoothstep(0.0, lifeFadeWidth, lifeAge)
                * (1.0 - smoothstep(lifetime - lifeFadeWidth, lifetime, lifeAge));
        }
        float sizeRandom = particleHash(positionSeed + 151.7);
        float randomizedScale = mix(
            1.0 - clamp(uSizeVariation, 0.0, 1.0),
            1.0 + clamp(uSizeVariation, 0.0, 1.0),
            sizeRandom
        );
        float particleScale = mix(randomizedScale, 1.0, staticVolume);
        particleScale *= mix(
            1.0,
            sqrt(smoothValue(cellEntryFade)),
            staticVolume * (1.0 - regionMode)
        );
        particleScale *= mix(1.0, sqrt(smoothValue(regionBoundaryFade)), regionMode);

        vec4 clipCenter = projectionMatrix * viewMatrix * vec4(worldCenter, 1.0);
        vec4 clipPoint = clipCenter;
        float effectiveShapeMode = flowIndicator > 0.5 ? 2.0 : uShapeMode;
        vec2 screenDirection = vec2(0.0, 1.0);
        vec2 screenNormal = vec2(1.0, 0.0);

        if (effectiveShapeMode > 0.5) {
            float directionProbe = max(0.02, max(uStreakLength, uSizePx * 0.002));
            vec4 clipTail = projectionMatrix * viewMatrix
                * vec4(worldCenter - flowDirection * directionProbe, 1.0);
            vec4 clipHead = projectionMatrix * viewMatrix
                * vec4(worldCenter + flowDirection * directionProbe, 1.0);
            vec2 directionNdc = clipHead.xy / max(0.0001, clipHead.w)
                - clipTail.xy / max(0.0001, clipTail.w);
            screenDirection = directionNdc * max(vec2(1.0), uResolution) * 0.5;
            if (dot(screenDirection, screenDirection) < 0.0000001) {
                screenDirection = vec2(0.0, 1.0);
            }
            screenDirection = normalize(screenDirection);
            screenNormal = vec2(screenDirection.y, -screenDirection.x);
        }

        if (effectiveShapeMode > 1.5) {
            float streakWorld = max(0.001, uStreakLength)
                * mix(0.3, 1.6, visibleStrength)
                * mix(0.55, 1.45, sizeRandom);
            vec3 worldPoint = worldCenter
                + flowDirection * position.y * streakWorld * 0.5;
            vec4 viewPoint = viewMatrix * vec4(worldPoint, 1.0);
            if (uSizeSpace > 0.5) {
                viewPoint.xy += screenNormal
                    * position.x
                    * max(0.001, uWorldSize)
                    * particleScale;
                clipPoint = projectionMatrix * viewPoint;
            } else {
                clipPoint = projectionMatrix * viewPoint;
                vec2 pixelOffset = screenNormal
                    * position.x
                    * max(0.1, uSizePx)
                    * particleScale;
                clipPoint.xy += pixelOffset
                    * 2.0
                    / max(vec2(1.0), uResolution)
                    * clipPoint.w;
            }
        } else if (effectiveShapeMode > 0.5) {
            float triangleLength = mix(0.8, 1.75, visibleStrength);
            vec2 billboardOffset = (
                screenNormal * position.x
                + screenDirection * position.y * triangleLength
            );
            if (uSizeSpace > 0.5) {
                vec4 viewPoint = viewMatrix * vec4(worldCenter, 1.0);
                viewPoint.xy += billboardOffset
                    * max(0.001, uWorldSize)
                    * particleScale;
                clipPoint = projectionMatrix * viewPoint;
            } else {
                vec2 pixelOffset = billboardOffset
                    * max(0.1, uSizePx)
                    * particleScale;
                clipPoint.xy += pixelOffset
                    * 2.0
                    / max(vec2(1.0), uResolution)
                    * clipPoint.w;
            }
        } else {
            if (uSizeSpace > 0.5) {
                vec4 viewPoint = viewMatrix * vec4(worldCenter, 1.0);
                viewPoint.xy += position.xy
                    * max(0.001, uWorldSize)
                    * particleScale;
                clipPoint = projectionMatrix * viewPoint;
            } else {
                vec2 pixelOffset = position.xy
                    * max(0.1, uSizePx)
                    * particleScale;
                clipPoint.xy += pixelOffset
                    * 2.0
                    / max(vec2(1.0), uResolution)
                    * clipPoint.w;
            }
        }

        vUv = uv;
        float tracerColorMix = saturateValue(visibleStrength * 0.8 + life01 * 0.2);
        float staticColorMix = saturateValue(visibleStrength * 0.65 + density01 * 0.35);
        vec3 fieldColor = mix(
            uColorLow,
            uColorHigh,
            mix(tracerColorMix, staticColorMix, staticVolume)
        );
        vec3 finalLayerWeights = resolveLayerWeights(
            worldCenter.y,
            signedSurfaceDistance,
            hasSurface
        );
        vec3 layerColor = uLayerColorSurface * finalLayerWeights.x
            + uLayerColorAir * finalLayerWeights.y
            + uLayerColorCloud * finalLayerWeights.z;
        vec3 appearanceColor = mix(
            fieldColor,
            layerColor,
            clamp(uLayerColorMix, 0.0, 1.0)
        );
        vec3 debugColor = appearanceColor;
        if (uSampleColorMode > 0.5 && uSampleColorMode < 1.5) {
            // У legacy slab нет канонического владельца Region. Полезный fallback —
            // реальный физический высотный домен, а не фиктивный Ground id.
            vec3 semanticColor = mix(
                layerColor,
                regionDebugColor(regionOrdinal),
                regionMode
            );
            debugColor = strengthBrightness(semanticColor, visibleStrength);
        } else if (uSampleColorMode > 1.5 && uSampleColorMode < 2.5) {
            debugColor = strengthBrightness(layerColor, visibleStrength);
        } else if (uSampleColorMode > 2.5 && uSampleColorMode < 3.5) {
            // Residency существует только в Region Grid. Для legacy slab сохраняем
            // художественный цвет и не изображаем несуществующий Near/Mid/Far tier.
            vec3 semanticColor = residencyDebugColor(
                latchedRegionChebyshevDistance,
                nearRadius,
                midRadius,
                farRadius
            );
            debugColor = mix(
                appearanceColor,
                strengthBrightness(semanticColor, visibleStrength),
                regionMode
            );
        } else if (uSampleColorMode > 3.5 && uSampleColorMode < 4.5) {
            debugColor = mix(
                uStrengthColorLow,
                uStrengthColorHigh,
                smoothValue(visibleStrength)
            );
        } else if (uSampleColorMode > 4.5) {
            vec3 densityColor = mix(
                uDensityColorLow,
                uDensityColorHigh,
                smoothValue(density01)
            );
            debugColor = strengthBrightness(densityColor, visibleStrength);
        }
        vColor = debugColor;
        vAlpha = uOpacity
            * keep
            * lifeFade
            * surfaceVisibility
            * windowFade
            * mix(mix(0.35, 1.0, visibleStrength), 1.0, staticVolume);
        vShapeMode = effectiveShapeMode;
        vFlowIndicator = flowIndicator;
        vStrength = visibleStrength;
        gl_Position = clipPoint;
    }
`;

const FRAGMENT_SHADER = `
    precision highp float;

    uniform float uPresentationMode;
    uniform float uRenderStyle;
    uniform float uOrbLight;
    uniform float uOrbRim;
    uniform float uOrbEmission;

    varying vec2 vUv;
    varying vec3 vColor;
    varying float vAlpha;
    varying float vShapeMode;
    varying float vFlowIndicator;
    varying float vStrength;

    void main() {
        float shapeAlpha = 1.0;
        if (vShapeMode > 1.5) {
            vec2 centered = abs(vUv - 0.5);
            float side = 1.0 - smoothstep(0.16, 0.5, centered.x);
            float cap = 1.0 - smoothstep(0.34, 0.5, centered.y);
            shapeAlpha = side * cap;
            if (vFlowIndicator > 0.5) {
                float along = clamp(vUv.y, 0.0, 1.0);
                float headWidth = max(0.0, (1.0 - along) * 0.78);
                float head = smoothstep(0.54, 0.58, along)
                    * (1.0 - smoothstep(headWidth, headWidth + 0.045, centered.x));
                shapeAlpha = max(shapeAlpha * mix(0.24, 0.88, along), head);
            }
        } else if (vShapeMode > 0.5) {
            float triangleEdge = min(
                vUv.y,
                min(vUv.x - vUv.y * 0.5, 1.0 - vUv.y * 0.5 - vUv.x)
            );
            shapeAlpha = smoothstep(0.0, 0.035, triangleEdge);
        } else if (uRenderStyle > 0.5) {
            vec2 spherePoint = (vUv - 0.5) * 2.0;
            float sphereRadiusSq = dot(spherePoint, spherePoint);
            shapeAlpha = 1.0 - smoothstep(0.82, 1.0, sphereRadiusSq);
        } else {
            float radius = length(vUv - 0.5);
            shapeAlpha = 1.0 - smoothstep(0.32, 0.5, radius);
        }
        float alpha = vAlpha * shapeAlpha;
        float alphaCutoff = uPresentationMode < 0.5 ? 0.001 : 0.02;
        if (alpha <= alphaCutoff) discard;
        #ifdef WORLD_WIND_DEPTH_PROXY
            gl_FragColor = vec4(1.0);
        #else
            vec3 finalColor = vColor;
            if (uRenderStyle > 0.5 && vShapeMode < 0.5) {
                vec2 spherePoint = (vUv - 0.5) * 2.0;
                float sphereRadiusSq = min(1.0, dot(spherePoint, spherePoint));
                float normalZ = sqrt(max(0.0, 1.0 - sphereRadiusSq));
                vec3 sphereNormal = normalize(vec3(spherePoint, normalZ));
                vec3 lightDirection = normalize(vec3(-0.35, 0.55, 0.76));
                float diffuse = max(dot(sphereNormal, lightDirection), 0.0);
                float core = normalZ * normalZ;
                float rim = 1.0 - normalZ;
                rim *= rim;
                float lighting = 0.34 + uOrbLight * 0.66 * diffuse;
                float energy = uOrbEmission
                    * core
                    * mix(0.55, 1.35, clamp(vStrength, 0.0, 1.0));
                finalColor *= lighting + energy + uOrbRim * rim;
            }
            gl_FragColor = vec4(finalColor, alpha);
        #endif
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

function presentationMode(presentation: WorldWindParticlePresentation) {
    if (presentation === "density") return 1;
    if (presentation === "hybrid") return 2;
    return 0;
}

function renderStyleMode(style: WorldWindParticleRenderStyle) {
    return style === "lit_orbs" ? 1 : 0;
}

function sampleColorMode(mode: WorldWindRegionSampleColorBy) {
    if (mode === "region") return 1;
    if (mode === "physical_domain") return 2;
    if (mode === "residency") return 3;
    if (mode === "strength") return 4;
    if (mode === "density") return 5;
    return 0;
}

function qualityOctaves(quality: string, configuredOctaves: number) {
    if (quality === "low") return 1;
    if (quality === "balanced") return Math.min(2, configuredOctaves);
    return configuredOctaves;
}

function normalizeOddWindow(value: number, max: number) {
    let normalized = Math.max(1, Math.min(max, Math.floor(Number(value) || 1)));
    if (normalized % 2 === 0) normalized = Math.min(max, normalized + 1);
    return normalized;
}

export class WorldWindParticleRenderer extends Group {
    private readonly _material = new ShaderMaterial({
        name: "WorldWind:Particles",
        transparent: true,
        depthTest: true,
        // Additive instances must accumulate without hiding each other. A second
        // colorless proxy writes their nearest visible depth after this pass.
        depthWrite: false,
        blending: AdditiveBlending,
        toneMapped: false,
        uniforms: {
            uElapsed: { value: 0 },
            uAnchorWorld: { value: new Vector3() },
            uWindowWorld: { value: 1 },
            uHeightRange: { value: new Vector2(-0.2, 3) },
            uResolution: { value: new Vector2(1, 1) },
            uSizePx: { value: 2 },
            uWorldSize: { value: 0.055 },
            uSizeSpace: { value: 0 },
            uSizeVariation: { value: 0.4 },
            uOpacity: { value: 0.5 },
            uStreakLength: { value: 0.2 },
            uLifetimeRange: { value: new Vector2(1.6, 3.8) },
            uSpawnSpread: { value: 1 },
            uMotionScale: { value: 0.65 },
            uEdgeFade: { value: 0.18 },
            uShapeMode: { value: 0 },
            uPresentationMode: { value: 0 },
            uRenderStyle: { value: 0 },
            uOrbLight: { value: 0.72 },
            uOrbRim: { value: 0.18 },
            uOrbEmission: { value: 0.65 },
            uIndicatorShare: { value: 0.12 },
            uIndicatorThreshold: { value: 0.62 },
            uChunkSize: { value: 1 },
            uWindowChunks: { value: 1 },
            uVerticalCells: { value: 5 },
            uHeightReference: { value: 1 },
            uVolumeCenterCell: { value: new Vector3() },
            uVolumeAnchorCell: { value: new Vector3() },
            uVolumeCenterWorld: { value: new Vector3() },
            uVolumeCellSize: { value: new Vector3(1, 1, 1) },
            uRegionMode: { value: 0 },
            uRegionTotalCells: { value: 1 },
            uRegionSampleMinRelative: {
                value: [new Vector3(), new Vector3(), new Vector3()],
            },
            uRegionSampleSize: {
                value: [new Vector3(1, 1, 1), new Vector3(1, 1, 1), new Vector3(1, 1, 1)],
            },
            uRegionSampleStep: { value: 1 },
            uRegionBoundsMinRelative: {
                value: [new Vector3(), new Vector3(), new Vector3()],
            },
            uRegionBoundsSize: {
                value: [new Vector3(1, 1, 1), new Vector3(1, 1, 1), new Vector3(1, 1, 1)],
            },
            uRegionMeta: {
                value: [new Vector4(), new Vector4(), new Vector4()],
            },
            uRegionFocusModulo: { value: new Vector3() },
            uRegionFocusOffset: { value: new Vector4(0, 0, 0, 0.5) },
            uResidencyWindows: { value: new Vector4(1, 3, 5, 7) },
            uGridReferenceWorld: { value: new Vector3() },
            uDensityVisibility: { value: 1 },
            uSpeedVisibility: { value: 1 },
            uColorLow: { value: new Color(0.4, 0.8, 1) },
            uColorHigh: { value: new Color(1, 0.95, 0.7) },
            uLayerColorMix: { value: 1 },
            uLayerColorSurface: { value: new Color(WORLD_WIND_HEIGHT_LAYER_COLORS.surface) },
            uLayerColorAir: { value: new Color(WORLD_WIND_HEIGHT_LAYER_COLORS.air) },
            uLayerColorCloud: { value: new Color(WORLD_WIND_HEIGHT_LAYER_COLORS.cloud) },
            uSampleColorMode: { value: 0 },
            uRegionColorGround: { value: new Color(WORLD_WIND_REGION_COLORS.ground) },
            uRegionColorMid: { value: new Color(WORLD_WIND_REGION_COLORS.mid) },
            uRegionColorSky: { value: new Color(WORLD_WIND_REGION_COLORS.sky) },
            uResidencyColorNear: { value: new Color(WORLD_WIND_REGION_COLORS.near) },
            uResidencyColorMid: { value: new Color(WORLD_WIND_REGION_COLORS.midResidency) },
            uResidencyColorFar: { value: new Color(WORLD_WIND_REGION_COLORS.far) },
            uResidencyColorPreload: { value: new Color(WORLD_WIND_REGION_COLORS.preload) },
            uStrengthColorLow: { value: new Color(WORLD_WIND_DEBUG_COLORS.base) },
            uStrengthColorHigh: { value: new Color(WORLD_WIND_DEBUG_COLORS.resolved) },
            uDensityColorLow: { value: new Color(WORLD_WIND_REGION_COLORS.preload) },
            uDensityColorHigh: { value: new Color(WORLD_WIND_DEBUG_COLORS.density) },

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
            uDensityExternalSurfaceFullHeight: { value: 0.4 },
            uDensityExternalSurfaceFadeHeight: { value: 4 },
            uDensityPhase: { value: 0 },

            uVerticalProfilesEnabled: { value: 0 },
            uProfileSurfaceFullHeight: { value: 0.4 },
            uProfileSurfaceFadeHeight: { value: 4 },
            uProfileCloudFadeHeight: { value: 5 },
            uCloudCenterWorldY: { value: 0 },
            uCloudHalfHeight: { value: 0 },
            uProfileSurface: { value: new Vector4(0.65, 0, 1.25, 0.35) },
            uProfileAir: { value: new Vector4(1, 0, 1, 1) },
            uProfileCloud: { value: new Vector4(1.15, 12, 0.75, 0.5) },
            uProfileSurfaceDensity: { value: 0.85 },
            uProfileAirDensity: { value: 1 },
            uProfileCloudDensity: { value: 1.15 },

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
            uTexture_ring_offset: { value: new Vector2() },
            uTexture_window_chunks: { value: 1 },
            uTexture_chunk_resolution: { value: 1 },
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
    private readonly _gridReferenceWorld = new Vector3();
    private readonly _continuousFocusCell = new Vector3();
    private readonly _focusLayoutXZ = new Vector2();
    private readonly _viewProjection = new Matrix4();
    private readonly _frustum = new Frustum();
    private readonly _frustumBox = new Box3();
    private readonly _previousResidentMin = [new Vector3(), new Vector3(), new Vector3()];
    private readonly _previousResidentMax = [new Vector3(), new Vector3(), new Vector3()];
    private readonly _previousResidentCounts = [0, 0, 0];
    private _hasPreviousResidentRanges = false;
    private readonly _depthMaterial: ShaderMaterial;
    private _mesh: Mesh<InstancedBufferGeometry, ShaderMaterial> | null = null;
    private _depthMesh: Mesh<InstancedBufferGeometry, ShaderMaterial> | null = null;
    private _layoutKey = "";
    private _committedCount = 1;
    private _committedWindowChunks = 1;
    private _committedVerticalCells = 1;
    private _committedParticlesPerChunk = 1;
    private _committedShape: WorldWindParticleShape = "points";
    private _committedPresentation: WorldWindParticlePresentation = "tracers";
    private _committedRenderStyle: WorldWindParticleRenderStyle = "classic";
    private _committedQuality: WorldWindVisualizationQuality = "balanced";
    private _surfaceTextureDemandWorld: WorldField | null = null;

    readonly volumeLayout = new WorldWindVolumeLayout();
    readonly regionLayout = new WorldWindRegionSetLayout();

    readonly runtime = {
        layout_mode: "legacy_slab",
        planned_regions: 0,
        active_regions: 0,
        planned_region_cells: 0,
        active_region_cells: 0,
        resident_region_cells: 0,
        preload_region_cells: 0,
        visible_region_cells: 0,
        sampled_resident_cells: 0,
        packed_resident_ranges: 0,
        cell_size: 0,
        focus_cell_x: 0,
        focus_cell_y: 0,
        focus_cell_z: 0,
        residency_focus_cell_x: 0,
        residency_focus_cell_y: 0,
        residency_focus_cell_z: 0,
        ground_min_y: 0,
        ground_max_y: 0,
        mid_min_y: 0,
        mid_max_y: 0,
        sky_min_y: 0,
        sky_max_y: 0,
        active_cells: 0,
        active_volume_cells: 0,
        active_particles: 0,
        particles_per_cell: 0,
        particles_per_volume_cell: 0,
        stable_particles_per_cell: 0,
        sparse_pool: false,
        sparse_step_x: 1,
        sparse_step_y: 1,
        sparse_step_z: 1,
        distribution_stride: 1,
        retained_region_cells: 0,
        incoming_region_cells: 0,
        outgoing_region_cells: 0,
        plane_delta_stable: true,
        swept_preload: false,
        hysteresis_cells: 0,
        teleport_reset: false,
        residency_culled_cells: 0,
        frustum_culled_cells: 0,
        altitude_policy_culled_cells: 0,
        surface_full_delta_y: 0,
        surface_fade_delta_y: 0,
        cloud_core_bottom_y: 0,
        cloud_core_top_y: 0,
        cloud_fade_bottom_y: 0,
        cloud_fade_top_y: 0,
        ground_profile: "ground",
        mid_profile: "mid",
        sky_profile: "sky",
        quality_cap: 0,
        pool_capacity: 0,
        window_chunks: 0,
        vertical_layers: 0,
        draw_calls: 0,
    };

    constructor(private readonly _worldWind: WorldWindSystem) {
        super();
        this._depthMaterial = this._material.clone();
        this._depthMaterial.name = "WorldWind:ParticleDepthProxy";
        this._depthMaterial.uniforms = this._material.uniforms;
        this._depthMaterial.defines = { WORLD_WIND_DEPTH_PROXY: 1 };
        this._depthMaterial.transparent = true;
        this._depthMaterial.blending = NoBlending;
        this._depthMaterial.colorWrite = false;
        this._depthMaterial.depthTest = true;
        this._depthMaterial.depthWrite = true;
        this._depthMaterial.toneMapped = false;
        this._latchLayoutConfig();
        this.name = "WorldWindParticleRenderer";
        this.visible = false;
    }

    /** Topology changes are latched on GUI/Quick commit, never on live drag. */
    commitLayout() {
        this._latchLayoutConfig();
    }

    private _syncSurfaceTextureDemand(worldField: WorldField | null) {
        if (this._surfaceTextureDemandWorld && this._surfaceTextureDemandWorld !== worldField) {
            this._surfaceTextureDemandWorld.setSurfaceTextureDemand("world_wind_particles", false);
        }
        if (worldField) {
            worldField.setSurfaceTextureDemand("world_wind_particles", true);
        }
        this._surfaceTextureDemandWorld = worldField;
    }

    update(
        worldField: WorldField | null,
        // `heroFocusWorld` — canonical Production Focus (Hero-адрес) для Region Grid
        // residency. Он всегда приходит от Hero через WorldWind.update; камера сюда
        // не подставляется и не выбирает focus cell, seed или packed pool identity.
        // `_selectedAnchorWorld` (Hero или Camera по `visualization.anchor`) остаётся
        // якорем только у Legacy Slab · Migration.
        heroFocusWorld: Vector3,
        camera: Camera | null = null,
        _deltaSeconds = 0,
        cloudCenterWorldY = 0,
        cloudHalfHeight = 0,
    ) {
        const config = this._worldWind.config;
        const visualization = config.visualization;
        const consumer = config.consumers.particles;
        const useRegionLayout = visualization.layout_mode === "world_regions_v1"
            && worldField != null;
        // Legacy Slab anchor (Hero или Camera) — comparison-only якорь окна; он не
        // выбирает Region Grid residency, focus cell, seed или packed pool identity.
        if (visualization.anchor === "camera" && camera) {
            camera.getWorldPosition(this._selectedAnchorWorld);
        } else {
            this._selectedAnchorWorld.copy(heroFocusWorld);
        }
        if (useRegionLayout && worldField) {
            // Region residency всегда следует Hero Production Focus, а не Camera:
            // optimizationCamera остаётся только frustum/visibility ниже.
            this.regionLayout.update(
                worldField,
                heroFocusWorld,
                config.region_grid.regions,
                config.region_grid.residency,
            );
        }
        const regionLayoutRuntime: WorldWindRegionLayoutRuntimeContract = this.regionLayout;
        const residencyFocusCell = regionLayoutRuntime.residencyFocusCell
            ?? this.regionLayout.focusCell;
        const layoutFocusPosition = regionLayoutRuntime.focusPosition
            ?? regionLayoutRuntime.focusCellPosition;
        if (useRegionLayout && worldField) {
            if (layoutFocusPosition) {
                this._continuousFocusCell.copy(layoutFocusPosition);
            } else {
                // Fallback непрерывного focus — тоже от Hero focus, не от Camera.
                worldField.worldToLayoutFieldXZ(
                    heroFocusWorld.x,
                    heroFocusWorld.z,
                    this._focusLayoutXZ,
                );
                const cellSize = Math.max(0.01, this.regionLayout.cellSize);
                this._continuousFocusCell.set(
                    this._focusLayoutXZ.x / cellSize,
                    (heroFocusWorld.y - worldField.origin.y) / cellSize,
                    this._focusLayoutXZ.y / cellSize,
                );
            }
        } else {
            this._continuousFocusCell.set(0, 0, 0);
        }
        const residentCellCount = useRegionLayout
            ? finiteCount(
                regionLayoutRuntime.residentCellCount,
                this.regionLayout.activeCellCount,
            )
            : 0;
        const visibleCellCount = useRegionLayout
            ? finiteCount(
                regionLayoutRuntime.visibleCellCount,
                this.regionLayout.farCellCount,
            )
            : 0;
        const preloadCellCount = useRegionLayout
            ? finiteCount(
                regionLayoutRuntime.preloadCellCount,
                Math.max(0, residentCellCount - visibleCellCount),
            )
            : 0;
        this.runtime.layout_mode = useRegionLayout ? "world_regions_v1" : "legacy_slab";
        this.runtime.planned_regions = useRegionLayout
            ? this.regionLayout.regionCount
            : 0;
        this.runtime.active_regions = useRegionLayout
            ? this._countResidentRegions()
            : 0;
        this.runtime.planned_region_cells = useRegionLayout
            ? this.regionLayout.plannedCellCount
            : 0;
        this.runtime.active_region_cells = useRegionLayout
            ? residentCellCount
            : 0;
        this.runtime.resident_region_cells = residentCellCount;
        this.runtime.preload_region_cells = preloadCellCount;
        this.runtime.visible_region_cells = visibleCellCount;
        this.runtime.cell_size = useRegionLayout ? this.regionLayout.cellSize : 0;
        this.runtime.focus_cell_x = useRegionLayout ? this.regionLayout.focusCell.x : 0;
        this.runtime.focus_cell_y = useRegionLayout ? this.regionLayout.focusCell.y : 0;
        this.runtime.focus_cell_z = useRegionLayout ? this.regionLayout.focusCell.z : 0;
        this.runtime.residency_focus_cell_x = useRegionLayout ? residencyFocusCell.x : 0;
        this.runtime.residency_focus_cell_y = useRegionLayout ? residencyFocusCell.y : 0;
        this.runtime.residency_focus_cell_z = useRegionLayout ? residencyFocusCell.z : 0;
        this.runtime.residency_culled_cells = useRegionLayout
            ? Math.max(0, this.regionLayout.plannedCellCount - residentCellCount)
            : 0;
        this.runtime.hysteresis_cells = useRegionLayout
            ? finiteMetric(
                regionLayoutRuntime.hysteresisCells,
                config.region_grid.residency.hysteresis_cells,
            )
            : 0;
        this.runtime.swept_preload = useRegionLayout
            && regionLayoutRuntime.sweptPreload === true;
        this.runtime.teleport_reset = useRegionLayout
            && regionLayoutRuntime.teleportReset === true;
        this._syncRegionTransitionRuntime(useRegionLayout, regionLayoutRuntime);
        this._syncRegionRuntimeBounds(useRegionLayout);
        const verticalProfiles = config.vertical_profiles;
        const resolvedCloudCenterY = Number.isFinite(cloudCenterWorldY)
            ? cloudCenterWorldY
            : 0;
        const resolvedCloudHalfHeight = Number.isFinite(cloudHalfHeight)
            ? Math.max(0, cloudHalfHeight)
            : 0;
        this.runtime.surface_full_delta_y = verticalProfiles.surface_full_height;
        this.runtime.surface_fade_delta_y = verticalProfiles.surface_fade_height;
        this.runtime.cloud_core_bottom_y = resolvedCloudCenterY - resolvedCloudHalfHeight;
        this.runtime.cloud_core_top_y = resolvedCloudCenterY + resolvedCloudHalfHeight;
        this.runtime.cloud_fade_bottom_y = this.runtime.cloud_core_bottom_y
            - verticalProfiles.cloud_fade_height;
        this.runtime.cloud_fade_top_y = this.runtime.cloud_core_top_y
            + verticalProfiles.cloud_fade_height;
        this.runtime.ground_profile = useRegionLayout
            ? this.regionLayout.regions[0].profile
            : config.region_grid.regions.ground.profile;
        this.runtime.mid_profile = useRegionLayout
            ? this.regionLayout.regions[1].profile
            : config.region_grid.regions.mid.profile;
        this.runtime.sky_profile = useRegionLayout
            ? this.regionLayout.regions[2].profile
            : config.region_grid.regions.sky.profile;
        const hasWorldConsumer = consumer.mode === "world"
            || (consumer.mode === "blend" && consumer.mix > 0.0001);
        const enabled = config.enabled
            && this._worldWind.runtime.enabled
            && visualization.enabled
            && hasWorldConsumer
            && visualization.opacity > 0.0001;

        this._syncSurfaceTextureDemand(enabled ? worldField : null);
        this.visible = enabled;
        if (!enabled) {
            if (this._mesh) this._mesh.visible = false;
            if (this._depthMesh) this._depthMesh.visible = false;
            this.runtime.active_cells = 0;
            this.runtime.active_volume_cells = 0;
            this.runtime.active_particles = 0;
            this.runtime.particles_per_cell = 0;
            this.runtime.particles_per_volume_cell = 0;
            this.runtime.stable_particles_per_cell = 0;
            this.runtime.sparse_pool = false;
            this.runtime.sampled_resident_cells = 0;
            this.runtime.packed_resident_ranges = 0;
            this.runtime.sparse_step_x = 1;
            this.runtime.sparse_step_y = 1;
            this.runtime.sparse_step_z = 1;
            this.runtime.distribution_stride = 1;
            this.runtime.frustum_culled_cells = 0;
            this.runtime.altitude_policy_culled_cells = 0;
            this.runtime.window_chunks = 0;
            this.runtime.vertical_layers = 0;
            this.runtime.draw_calls = 0;
            return;
        }

        this._ensureLayout(
            this._committedCount,
            this._committedShape,
            this._committedPresentation,
            this._committedRenderStyle,
        );
        if (!this._mesh) return;
        this._mesh.visible = true;
        if (this._depthMesh) this._depthMesh.visible = true;

        const runtime = this._worldWind.runtime;
        const uniforms = this._material.uniforms;
        const legacyHeightSpan = Math.max(
            0.001,
            visualization.max_height - visualization.min_height,
        );
        const chunkSize = worldField
            ? Math.max(1, Number(worldField.chunkConfig.chunkSize) || 1)
            : 1;
        // Ветер является глобальным аналитическим полем и не ограничивается
        // окном загруженных surface-data чанков WorldField.
        // Window dimensions are cheap uniforms/layout and preview live. Pool
        // capacity and geometry remain latched until the final UI commit.
        const activeWindowChunks = useRegionLayout
            ? 1
            : normalizeOddWindow(visualization.window_chunks, 31);
        const activeVerticalCells = useRegionLayout
            ? 1
            : normalizeOddWindow(visualization.vertical_cells, 15);
        const windowWorld = chunkSize * activeWindowChunks;
        const legacyActiveCells = activeWindowChunks * activeWindowChunks;
        const activeCells = useRegionLayout
            ? residentCellCount
            : legacyActiveCells;
        const maxRegionResidentCells = useRegionLayout
            ? finiteCount(
                regionLayoutRuntime.maximumSweptPreloadCellCount,
                this._estimateMaximumRegionPreloadCells(),
            )
            : 0;
        const fullCoverageRegionSlots = useRegionLayout && maxRegionResidentCells > 0
            ? Math.floor(this._committedCount / maxRegionResidentCells)
            : this._committedParticlesPerChunk;
        const stableParticlesPerCell = useRegionLayout
            ? Math.max(1, Math.min(
                this._committedParticlesPerChunk,
                fullCoverageRegionSlots,
            ))
            : this._committedParticlesPerChunk;
        const sparseRegionPool = useRegionLayout
            && maxRegionResidentCells > this._committedCount;
        const sampledCellBudget = Math.max(
            1,
            Math.floor(this._committedCount / stableParticlesPerCell),
        );
        const sparseStep = sparseRegionPool
            ? this._selectStableSparseStep(sampledCellBudget)
            : 1;
        const sampledResidentCells = useRegionLayout
            ? this._countSampledResidentCells(sparseStep)
            : activeCells;
        const activeParticles = useRegionLayout
            ? Math.min(
                this._committedCount,
                sampledResidentCells * stableParticlesPerCell,
            )
            : Math.min(
                this._committedCount,
                activeCells * stableParticlesPerCell,
            );
        const consumerWeight = consumer.mode === "blend" ? consumer.mix : 1;
        if (!useRegionLayout) {
            this.volumeLayout.update(worldField, this._selectedAnchorWorld, {
                windowChunks: activeWindowChunks,
                verticalCells: activeVerticalCells,
                minHeight: visualization.min_height,
                maxHeight: visualization.max_height,
                heightReference: visualization.height_reference,
            });
        }
        this._mesh.geometry.instanceCount = activeParticles;
        const activeVolumeCells = useRegionLayout
            ? activeCells
            : this._committedPresentation === "tracers"
                ? activeCells
                : this.volumeLayout.activeVolumeCells;
        this.runtime.active_cells = activeCells;
        this.runtime.active_volume_cells = activeVolumeCells;
        this.runtime.active_particles = activeParticles;
        this.runtime.particles_per_cell = activeCells > 0
            ? activeParticles / activeCells
            : 0;
        this.runtime.particles_per_volume_cell = activeVolumeCells > 0
            ? activeParticles / activeVolumeCells
            : 0;
        this.runtime.stable_particles_per_cell = useRegionLayout
            ? stableParticlesPerCell
            : this._committedParticlesPerChunk;
        this.runtime.sparse_pool = useRegionLayout && sparseStep > 1;
        this.runtime.sampled_resident_cells = useRegionLayout
            ? sampledResidentCells
            : 0;
        this.runtime.sparse_step_x = useRegionLayout ? sparseStep : 1;
        this.runtime.sparse_step_y = useRegionLayout ? sparseStep : 1;
        this.runtime.sparse_step_z = useRegionLayout ? sparseStep : 1;
        this.runtime.distribution_stride = useRegionLayout ? 1 : 37;
        this.runtime.window_chunks = useRegionLayout
            ? this.regionLayout.residency.preload
            : activeWindowChunks;
        this.runtime.vertical_layers = useRegionLayout
            ? this._countActiveRegionLayers()
            : this._committedPresentation === "tracers"
                ? 1
                : activeVerticalCells;

        uniforms.uElapsed.value = runtime.elapsedSeconds;
        uniforms.uAnchorWorld.value.copy(this._selectedAnchorWorld);
        uniforms.uWindowWorld.value = windowWorld;
        uniforms.uChunkSize.value = chunkSize;
        uniforms.uWindowChunks.value = activeWindowChunks;
        uniforms.uVerticalCells.value = activeVerticalCells;
        uniforms.uHeightReference.value = !useRegionLayout
            && visualization.height_reference === "world_field"
            ? 1
            : 0;
        if (useRegionLayout) {
            uniforms.uVolumeCenterCell.value.set(0, 0, 0);
            uniforms.uVolumeAnchorCell.value.set(0, 0, 0);
            uniforms.uVolumeCenterWorld.value.set(0, 0, 0);
            uniforms.uVolumeCellSize.value.setScalar(chunkSize);
        } else {
            uniforms.uVolumeCenterCell.value.copy(this.volumeLayout.centerCell);
            uniforms.uVolumeAnchorCell.value.copy(this.volumeLayout.anchorCell);
            uniforms.uVolumeCenterWorld.value.copy(this.volumeLayout.centerWorld);
            uniforms.uVolumeCellSize.value.set(
                this.volumeLayout.chunkSize,
                this.volumeLayout.verticalCellSize,
                this.volumeLayout.chunkSize,
            );
        }
        uniforms.uRegionMode.value = useRegionLayout ? 1 : 0;
        uniforms.uRegionFocusModulo.value.set(
            positiveModulo(residencyFocusCell.x, REGION_HASH_PERIOD),
            positiveModulo(residencyFocusCell.y, REGION_HASH_PERIOD),
            positiveModulo(residencyFocusCell.z, REGION_HASH_PERIOD),
        );
        uniforms.uRegionFocusOffset.value.set(
            this._continuousFocusCell.x - residencyFocusCell.x,
            this._continuousFocusCell.y - residencyFocusCell.y,
            this._continuousFocusCell.z - residencyFocusCell.z,
            this.runtime.hysteresis_cells,
        );
        uniforms.uResidencyWindows.value.set(
            this.regionLayout.residency.near,
            this.regionLayout.residency.mid,
            this.regionLayout.residency.far,
            this.regionLayout.residency.preload,
        );
        if (useRegionLayout) {
            this.regionLayout.grid.cellXYZToWorld(
                residencyFocusCell.x,
                residencyFocusCell.y,
                residencyFocusCell.z,
                this._gridReferenceWorld,
            );
        } else {
            this._gridReferenceWorld.set(0, 0, 0);
        }
        uniforms.uGridReferenceWorld.value.copy(this._gridReferenceWorld);
        if (useRegionLayout) {
            uniforms.uVolumeCenterWorld.value.copy(this._gridReferenceWorld);
        }
        if (useRegionLayout && camera) {
            this._viewProjection.multiplyMatrices(
                camera.projectionMatrix,
                camera.matrixWorldInverse,
            );
            this._frustum.setFromProjectionMatrix(this._viewProjection);
        }
        // Region AABB можно отсекать только с верхней границей фактического
        // shader displacement. runtime.referenceSpeed сам по себе не включает
        // profile/consumer multipliers и потому не является conservative bound.
        const maxProfileSpeed = verticalProfiles.enabled
            ? Math.max(
                verticalProfiles.surface.speed_multiplier,
                verticalProfiles.air.speed_multiplier,
                verticalProfiles.cloud.speed_multiplier,
            )
            : 1;
        const maxProfileVariation = verticalProfiles.enabled
            ? Math.max(
                verticalProfiles.surface.variation_multiplier,
                verticalProfiles.air.variation_multiplier,
                verticalProfiles.cloud.variation_multiplier,
            )
            : 1;
        const maxProfileVertical = verticalProfiles.enabled
            ? Math.max(
                verticalProfiles.surface.vertical_multiplier,
                verticalProfiles.air.vertical_multiplier,
                verticalProfiles.cloud.vertical_multiplier,
            )
            : 1;
        const profiledBaseBound = runtime.baseSpeed
            * maxProfileSpeed
            * Math.max(1, maxProfileVertical);
        const gustFlowBound = config.gust.enabled
            ? profiledBaseBound * config.gust.strength * maxProfileVariation
            : 0;
        const noiseHorizontalBound = config.noise.enabled
            ? runtime.baseSpeed
                * maxProfileSpeed
                * config.noise.strength
                * maxProfileVariation
                * 1.35
            : 0;
        const noiseVerticalBound = config.noise.enabled
            ? profiledBaseBound
                * config.noise.vertical_strength
                * maxProfileVariation
                * maxProfileVertical
            : 0;
        const noiseFlowBound = noiseHorizontalBound + noiseVerticalBound;
        const rawFlowBound = profiledBaseBound + gustFlowBound + noiseFlowBound;
        // densityMultiplier находится в [0, 1], поэтому |densityDelta| <= |rawFlow|.
        const densityFlowBound = config.density.enabled
            ? rawFlowBound * consumer.density_response
            : 0;
        const consumerAxisBound = consumer.response
            * Math.max(1, consumer.vertical_response)
            * consumerWeight;
        const particleFlowBound = (
            profiledBaseBound
            + gustFlowBound * consumer.gust_response
            + noiseFlowBound * consumer.noise_response
            + densityFlowBound
        ) * consumerAxisBound;
        const travelPadding = particleFlowBound
            * Math.max(0, visualization.lifetime_max)
            * Math.max(0, visualization.motion_scale);
        // Covers world-space point/triangle width and the maximum shader streak
        // half-length (including strength/random variation). Screen-space shapes
        // have no finite camera-independent world extent, so their region test is
        // conservatively treated as visible.
        const geometryPadding = visualization.world_size * 4
            + visualization.streak_length * 2;
        const frustumPadding = chunkSize
            + travelPadding
            + geometryPadding
            + verticalProfiles.surface_fade_height;
        const canUseConservativeRegionFrustum = visualization.size_space === "world";
        let activeRegionCellCount = 0;
        let packedResidentRanges = 0;
        let frustumCulledCells = 0;
        uniforms.uRegionSampleStep.value = sparseStep;
        for (let regionIndex = 0; regionIndex < REGION_COUNT; regionIndex += 1) {
            const region = this.regionLayout.regions[regionIndex];
            const range = useRegionLayout ? region.active : null;
            const rawCount = range?.cellCount ?? 0;
            const sampleMin: Vector3 = uniforms
                .uRegionSampleMinRelative.value[regionIndex];
            const sampleSize: Vector3 = uniforms
                .uRegionSampleSize.value[regionIndex];
            let count = 0;
            if (range && rawCount > 0) {
                const firstX = range.minCell.x
                    + positiveModulo(-range.minCell.x, sparseStep);
                const firstY = range.minCell.y
                    + positiveModulo(-range.minCell.y, sparseStep);
                const firstZ = range.minCell.z
                    + positiveModulo(-range.minCell.z, sparseStep);
                const countX = firstX <= range.maxCell.x
                    ? Math.floor((range.maxCell.x - firstX) / sparseStep) + 1
                    : 0;
                const countY = firstY <= range.maxCell.y
                    ? Math.floor((range.maxCell.y - firstY) / sparseStep) + 1
                    : 0;
                const countZ = firstZ <= range.maxCell.z
                    ? Math.floor((range.maxCell.z - firstZ) / sparseStep) + 1
                    : 0;
                count = countX * countY * countZ;
                sampleMin.set(
                    firstX - residencyFocusCell.x,
                    firstY - residencyFocusCell.y,
                    firstZ - residencyFocusCell.z,
                );
                sampleSize.set(countX, countY, countZ);
            } else {
                sampleMin.set(0, 0, 0);
                sampleSize.set(1, 1, 1);
            }
            const boundsMin: Vector3 = uniforms
                .uRegionBoundsMinRelative.value[regionIndex];
            const boundsSize: Vector3 = uniforms
                .uRegionBoundsSize.value[regionIndex];
            let coverageFlag = 0;
            if (region.coverage === "world_stratum") {
                boundsMin.set(0, region.baseCellY - residencyFocusCell.y, 0);
                boundsSize.set(1, region.heightCells, 1);
                coverageFlag = 1;
            } else if (region.planned.cellCount > 0) {
                boundsMin.set(
                    region.planned.minCell.x - residencyFocusCell.x,
                    region.planned.minCell.y - residencyFocusCell.y,
                    region.planned.minCell.z - residencyFocusCell.z,
                );
                boundsSize.copy(region.planned.sizeCells);
            } else {
                boundsMin.set(0, 0, 0);
                boundsSize.set(1, 1, 1);
            }
            const farRange = useRegionLayout ? region.far : null;
            let frustumVisible = farRange != null && farRange.cellCount > 0;
            if (frustumVisible && camera && canUseConservativeRegionFrustum) {
                this._frustumBox.min.copy(farRange.minWorld).addScalar(-frustumPadding);
                this._frustumBox.max.copy(farRange.maxWorld).addScalar(frustumPadding);
                frustumVisible = this._frustum.intersectsBox(this._frustumBox);
            }
            (uniforms.uRegionMeta.value[regionIndex] as Vector4).set(
                count,
                region.edgeFadeCells,
                region.priority,
                coverageFlag + (frustumVisible ? 2 : 0),
            );
            if (farRange && farRange.cellCount > 0 && !frustumVisible) {
                frustumCulledCells += farRange.cellCount;
            }
            if (count > 0) packedResidentRanges += 1;
            activeRegionCellCount += count;
        }
        uniforms.uRegionTotalCells.value = Math.max(1, activeRegionCellCount);
        this.runtime.packed_resident_ranges = useRegionLayout
            ? packedResidentRanges
            : 0;
        this.runtime.frustum_culled_cells = useRegionLayout
            ? frustumCulledCells
            : 0;
        this.runtime.altitude_policy_culled_cells = 0;
        const visibleSubmittedCells = useRegionLayout
            ? Math.max(0, visibleCellCount - frustumCulledCells)
            : activeCells;
        const hasVisibleDraw = activeParticles > 0 && visibleSubmittedCells > 0;
        this._mesh.visible = hasVisibleDraw;
        if (this._depthMesh) this._depthMesh.visible = hasVisibleDraw;
        this.runtime.draw_calls = hasVisibleDraw
            ? this._depthMesh ? 2 : 1
            : 0;
        uniforms.uHeightRange.value.set(
            useRegionLayout ? 0 : visualization.min_height,
            useRegionLayout ? chunkSize : visualization.max_height,
        );
        uniforms.uSizePx.value = visualization.size;
        uniforms.uWorldSize.value = visualization.world_size;
        uniforms.uSizeSpace.value = visualization.size_space === "world" ? 1 : 0;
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
        uniforms.uShapeMode.value = this._committedPresentation === "tracers"
            && this._committedRenderStyle === "classic"
            ? shapeMode(this._committedShape)
            : 0;
        uniforms.uPresentationMode.value = presentationMode(this._committedPresentation);
        uniforms.uRenderStyle.value = renderStyleMode(this._committedRenderStyle);
        uniforms.uOrbLight.value = visualization.orb_light;
        uniforms.uOrbRim.value = visualization.orb_rim;
        uniforms.uOrbEmission.value = visualization.orb_emission;
        uniforms.uIndicatorShare.value = visualization.indicator_share;
        uniforms.uIndicatorThreshold.value = visualization.indicator_threshold;
        uniforms.uDensityVisibility.value = visualization.density_response;
        uniforms.uSpeedVisibility.value = visualization.speed_response;
        uniforms.uColorLow.value.set(config.visualization.color_low);
        uniforms.uColorHigh.value.set(config.visualization.color_high);
        uniforms.uLayerColorMix.value = visualization.layer_color_mix;
        uniforms.uSampleColorMode.value = sampleColorMode(
            config.region_grid.debug.sample_color_by,
        );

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
        uniforms.uDensityExternalSurfaceFullHeight.value = config.density.external_surface_full_height;
        uniforms.uDensityExternalSurfaceFadeHeight.value = config.density.external_surface_fade_height;
        uniforms.uDensityPhase.value = runtime.densityPhase;

        uniforms.uVerticalProfilesEnabled.value = verticalProfiles.enabled ? 1 : 0;
        uniforms.uProfileSurfaceFullHeight.value = verticalProfiles.surface_full_height;
        uniforms.uProfileSurfaceFadeHeight.value = verticalProfiles.surface_fade_height;
        uniforms.uProfileCloudFadeHeight.value = verticalProfiles.cloud_fade_height;
        uniforms.uCloudCenterWorldY.value = resolvedCloudCenterY;
        uniforms.uCloudHalfHeight.value = resolvedCloudHalfHeight;
        uniforms.uProfileSurface.value.set(
            verticalProfiles.surface.speed_multiplier,
            verticalProfiles.surface.direction_offset_deg,
            verticalProfiles.surface.variation_multiplier,
            verticalProfiles.surface.vertical_multiplier,
        );
        uniforms.uProfileAir.value.set(
            verticalProfiles.air.speed_multiplier,
            verticalProfiles.air.direction_offset_deg,
            verticalProfiles.air.variation_multiplier,
            verticalProfiles.air.vertical_multiplier,
        );
        uniforms.uProfileCloud.value.set(
            verticalProfiles.cloud.speed_multiplier,
            verticalProfiles.cloud.direction_offset_deg,
            verticalProfiles.cloud.variation_multiplier,
            verticalProfiles.cloud.vertical_multiplier,
        );
        uniforms.uProfileSurfaceDensity.value = verticalProfiles.surface.density_multiplier;
        uniforms.uProfileAirDensity.value = verticalProfiles.air.density_multiplier;
        uniforms.uProfileCloudDensity.value = verticalProfiles.cloud.density_multiplier;

        uniforms.uConsumerWeight.value = consumerWeight;
        uniforms.uConsumerResponse.value = consumer.response;
        uniforms.uConsumerGustResponse.value = consumer.gust_response;
        uniforms.uConsumerNoiseResponse.value = consumer.noise_response;
        uniforms.uConsumerDensityResponse.value = consumer.density_response;
        uniforms.uConsumerVerticalResponse.value = consumer.vertical_response;
        const particleWorldSize = visualization.size_space === "world"
            ? visualization.world_size
            : visualization.size * 0.01;
        uniforms.uSurfaceBand.value = Math.max(
            0.05,
            Math.min(
                (useRegionLayout ? chunkSize : legacyHeightSpan) * 0.25,
                Math.max(0.2, particleWorldSize * 2),
            ),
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

    private _countResidentRegions() {
        let count = 0;
        for (const region of this.regionLayout.regions) {
            if (region.active.cellCount > 0) count += 1;
        }
        return count;
    }

    /**
     * Focus-independent верхняя граница сохраняет число slots при движении swept
     * Preload между регионами. Overlap намеренно считается повторно: до выбора
     * владельца по priority каждый регион остаётся отдельным packed-кандидатом.
     */
    private _estimateMaximumRegionPreloadCells() {
        return this._estimateMaximumSampledRegionPreloadCells(1);
    }

    private _estimateMaximumSampledRegionPreloadCells(step: number) {
        const normalizedStep = Math.max(1, Math.floor(step));
        const sweptCells = finiteCount(
            this.regionLayout.sweptPreloadMaxCells,
            this._worldWind.config.region_grid.residency.swept_preload_max_cells,
        );
        const preloadWindow = Math.max(
            1,
            this.regionLayout.residency.preload + sweptCells,
        );
        let count = 0;
        for (const region of this.regionLayout.regions) {
            if (!region.configured || !region.enabled) continue;
            const sizeX = region.coverage === "world_stratum"
                ? preloadWindow
                : Math.min(region.sizeCellsX, preloadWindow);
            const sizeZ = region.coverage === "world_stratum"
                ? preloadWindow
                : Math.min(region.sizeCellsZ, preloadWindow);
            const sizeY = Math.min(region.heightCells, preloadWindow);
            count += Math.ceil(sizeX / normalizedStep)
                * Math.ceil(sizeY / normalizedStep)
                * Math.ceil(sizeZ / normalizedStep);
        }
        return Math.max(1, count);
    }

    /**
     * Одна глобальная XYZ-решётка используется всеми ranges. Step выбирается
     * только из не зависящих от focus максимальных swept-габаритов регионов,
     * поэтому остановка, реверс и переход границы не меняют sparse lattice.
     */
    private _selectStableSparseStep(cellBudget: number) {
        const normalizedBudget = Math.max(1, Math.floor(cellBudget));
        const maximumStep = Math.max(
            1,
            this.regionLayout.residency.preload
                + finiteCount(this.regionLayout.sweptPreloadMaxCells),
        ) + 1;
        let step = 1;
        while (step < maximumStep
            && this._estimateMaximumSampledRegionPreloadCells(step) > normalizedBudget) {
            step += 1;
        }
        return step;
    }

    private _countSampledResidentCells(step: number) {
        const normalizedStep = Math.max(1, Math.floor(step));
        let count = 0;
        for (const region of this.regionLayout.regions) {
            const range = region.active;
            if (range.cellCount <= 0) continue;
            count += this._countSampledAxis(
                range.minCell.x,
                range.maxCell.x,
                normalizedStep,
            ) * this._countSampledAxis(
                range.minCell.y,
                range.maxCell.y,
                normalizedStep,
            ) * this._countSampledAxis(
                range.minCell.z,
                range.maxCell.z,
                normalizedStep,
            );
        }
        return count;
    }

    private _countSampledAxis(minCell: number, maxCell: number, step: number) {
        if (maxCell < minCell) return 0;
        const first = minCell + positiveModulo(-minCell, step);
        return first <= maxCell
            ? Math.floor((maxCell - first) / step) + 1
            : 0;
    }

    private _countActiveRegionLayers() {
        let count = 0;
        for (const region of this.regionLayout.regions) {
            if (region.active.cellCount > 0) count += region.active.sizeCells.y;
        }
        return count;
    }

    private _syncRegionTransitionRuntime(
        enabled: boolean,
        layoutRuntime: WorldWindRegionLayoutRuntimeContract,
    ) {
        if (!enabled) {
            this.runtime.retained_region_cells = 0;
            this.runtime.incoming_region_cells = 0;
            this.runtime.outgoing_region_cells = 0;
            this.runtime.plane_delta_stable = true;
            this._hasPreviousResidentRanges = false;
            return;
        }

        let retained = 0;
        let incoming = 0;
        let outgoing = 0;
        for (let regionIndex = 0; regionIndex < REGION_COUNT; regionIndex += 1) {
            const range = this.regionLayout.regions[regionIndex].active;
            const currentCount = range.cellCount;
            let overlap = 0;
            if (this._hasPreviousResidentRanges
                && currentCount > 0
                && this._previousResidentCounts[regionIndex] > 0) {
                const previousMin = this._previousResidentMin[regionIndex];
                const previousMax = this._previousResidentMax[regionIndex];
                const overlapX = Math.max(
                    0,
                    Math.min(previousMax.x, range.maxCell.x)
                        - Math.max(previousMin.x, range.minCell.x)
                        + 1,
                );
                const overlapY = Math.max(
                    0,
                    Math.min(previousMax.y, range.maxCell.y)
                        - Math.max(previousMin.y, range.minCell.y)
                        + 1,
                );
                const overlapZ = Math.max(
                    0,
                    Math.min(previousMax.z, range.maxCell.z)
                        - Math.max(previousMin.z, range.minCell.z)
                        + 1,
                );
                overlap = overlapX * overlapY * overlapZ;
            }
            retained += overlap;
            incoming += Math.max(0, currentCount - overlap);
            outgoing += Math.max(
                0,
                this._previousResidentCounts[regionIndex] - overlap,
            );
            if (currentCount > 0) {
                this._previousResidentMin[regionIndex].copy(range.minCell);
                this._previousResidentMax[regionIndex].copy(range.maxCell);
            } else {
                this._previousResidentMin[regionIndex].set(0, 0, 0);
                this._previousResidentMax[regionIndex].set(-1, -1, -1);
            }
            this._previousResidentCounts[regionIndex] = currentCount;
        }
        if (!this._hasPreviousResidentRanges) {
            retained = 0;
            outgoing = 0;
        }
        this._hasPreviousResidentRanges = true;
        this.runtime.retained_region_cells = finiteCount(
            layoutRuntime.retainedCellCount,
            retained,
        );
        this.runtime.incoming_region_cells = finiteCount(
            layoutRuntime.incomingCellCount,
            incoming,
        );
        this.runtime.outgoing_region_cells = finiteCount(
            layoutRuntime.outgoingCellCount,
            outgoing,
        );
        this.runtime.plane_delta_stable = typeof layoutRuntime.planeDeltaStable === "boolean"
            ? layoutRuntime.planeDeltaStable
            : true;
    }

    private _syncRegionRuntimeBounds(enabled: boolean) {
        const ground = this.regionLayout.regions[0].planned;
        const mid = this.regionLayout.regions[1].planned;
        const sky = this.regionLayout.regions[2].planned;
        this.runtime.ground_min_y = enabled && ground.cellCount > 0 ? ground.minWorld.y : 0;
        this.runtime.ground_max_y = enabled && ground.cellCount > 0 ? ground.maxWorld.y : 0;
        this.runtime.mid_min_y = enabled && mid.cellCount > 0 ? mid.minWorld.y : 0;
        this.runtime.mid_max_y = enabled && mid.cellCount > 0 ? mid.maxWorld.y : 0;
        this.runtime.sky_min_y = enabled && sky.cellCount > 0 ? sky.minWorld.y : 0;
        this.runtime.sky_max_y = enabled && sky.cellCount > 0 ? sky.maxWorld.y : 0;
    }

    dispose() {
        this._syncSurfaceTextureDemand(null);
        if (this._mesh) {
            this.remove(this._mesh);
            this._mesh.geometry.dispose();
            this._mesh.onBeforeRender = () => undefined;
            this._mesh = null;
        }
        if (this._depthMesh) {
            this.remove(this._depthMesh);
            this._depthMesh = null;
        }
        this._material.dispose();
        this._depthMaterial.dispose();
        this._layoutKey = "";
        this.runtime.active_cells = 0;
        this.runtime.active_volume_cells = 0;
        this.runtime.active_particles = 0;
        this.runtime.particles_per_cell = 0;
        this.runtime.particles_per_volume_cell = 0;
        this.runtime.stable_particles_per_cell = 0;
        this.runtime.sparse_pool = false;
        this.runtime.sampled_resident_cells = 0;
        this.runtime.packed_resident_ranges = 0;
        this.runtime.sparse_step_x = 1;
        this.runtime.sparse_step_y = 1;
        this.runtime.sparse_step_z = 1;
        this.runtime.distribution_stride = 1;
        this.runtime.retained_region_cells = 0;
        this.runtime.incoming_region_cells = 0;
        this.runtime.outgoing_region_cells = 0;
        this.runtime.plane_delta_stable = true;
        this.runtime.swept_preload = false;
        this.runtime.hysteresis_cells = 0;
        this.runtime.teleport_reset = false;
        this.runtime.residency_culled_cells = 0;
        this.runtime.frustum_culled_cells = 0;
        this.runtime.altitude_policy_culled_cells = 0;
        this.runtime.window_chunks = 0;
        this.runtime.vertical_layers = 0;
        this.runtime.draw_calls = 0;
        this.runtime.planned_regions = 0;
        this.runtime.active_regions = 0;
        this.runtime.planned_region_cells = 0;
        this.runtime.active_region_cells = 0;
        this.runtime.resident_region_cells = 0;
        this.runtime.preload_region_cells = 0;
        this.runtime.visible_region_cells = 0;
        this.runtime.cell_size = 0;
        this.runtime.focus_cell_x = 0;
        this.runtime.focus_cell_y = 0;
        this.runtime.focus_cell_z = 0;
        this.runtime.residency_focus_cell_x = 0;
        this.runtime.residency_focus_cell_y = 0;
        this.runtime.residency_focus_cell_z = 0;
        this._hasPreviousResidentRanges = false;
        this._syncRegionRuntimeBounds(false);
        this.visible = false;
    }

    private _latchLayoutConfig() {
        const visualization = this._worldWind.config.visualization;
        this._committedQuality = visualization.quality;
        this._committedShape = visualization.shape;
        this._committedPresentation = visualization.presentation;
        this._committedRenderStyle = visualization.render_style;
        this._committedWindowChunks = Math.max(1, Math.floor(visualization.window_chunks));
        this._committedVerticalCells = Math.max(1, Math.floor(visualization.vertical_cells));
        this._committedParticlesPerChunk = Math.max(
            1,
            Math.floor(visualization.particles_per_chunk),
        );
        this._committedCount = visualization.layout_mode === "world_regions_v1"
            ? Math.max(1, Math.min(
                qualityCap(this._committedQuality, visualization.count),
                Math.max(1, Math.floor(visualization.count)),
            ))
            : poolCount(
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

    private _ensureLayout(
        count: number,
        shape: WorldWindParticleShape,
        presentation: WorldWindParticlePresentation,
        renderStyle: WorldWindParticleRenderStyle,
    ) {
        const nextKey = `${presentation}|${renderStyle}|${shape}|${count}`;
        if (this._mesh && this._layoutKey === nextKey) return;

        const geometry = new InstancedBufferGeometry();
        // Static modes intentionally render soft points; Hybrid promotes only
        // selected instances to streaks in the same quad draw. Legacy tracer
        // topology remains untouched and its saved shape becomes active again
        // when Presentation returns to Tracers.
        if (renderStyle === "classic"
            && shape === "triangles"
            && presentation === "tracers") {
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
            this._mesh.renderOrder = 34;
            this._mesh.userData.bloom = false;
            this._mesh.onBeforeRender = (renderer: WebGLRenderer) => {
                renderer.getCurrentViewport(this._viewport);
                this._material.uniforms.uResolution.value.set(
                    Math.max(1, this._viewport.z),
                    Math.max(1, this._viewport.w),
                );
            };
            this._depthMesh = new Mesh(geometry, this._depthMaterial);
            this._depthMesh.frustumCulled = false;
            this._depthMesh.renderOrder = 35;
            this._depthMesh.userData.bloom = false;
            this.add(this._mesh, this._depthMesh);
        } else {
            const previousGeometry = this._mesh.geometry;
            this._mesh.geometry = geometry;
            if (this._depthMesh) this._depthMesh.geometry = geometry;
            previousGeometry.dispose();
        }
        this._mesh.name = presentation === "density"
            ? "WorldWind:DensityVolume"
            : presentation === "hybrid"
                ? "WorldWind:HybridVolume"
                : shape === "points"
                    ? "WorldWind:ParticlePoints"
                    : shape === "triangles"
                        ? "WorldWind:ParticleTriangles"
                        : "WorldWind:ParticleStreaks";
        if (this._depthMesh) this._depthMesh.name = `${this._mesh.name}:DepthProxy`;
        this._layoutKey = nextKey;
    }
}

export default WorldWindParticleRenderer;
