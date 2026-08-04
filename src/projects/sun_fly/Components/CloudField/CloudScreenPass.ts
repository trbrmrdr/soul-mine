import {
    AlwaysDepth,
    Camera,
    Color,
    GLSL3,
    LinearFilter,
    Matrix4,
    NearestFilter,
    NoBlending,
    RGBAFormat,
    RepeatWrapping,
    ShaderMaterial,
    Texture,
    TextureLoader,
    Vector2,
    Vector3,
    WebGLRenderer,
    WebGLRenderTarget,
} from "three";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass";

import type { CloudFieldWorldContext } from "./CloudFieldWorldContext";
import type { IslandField } from "../IslandField/IslandField";
import type { IslandFieldSurfaceBounds } from "../IslandField/IslandFieldGenerator";
import {
    CloudFieldConfig,
    CloudFieldScreenMode,
    resolveCloudFieldVerticalBounds,
    type CloudFieldVerticalBounds,
} from "./CloudFieldConfig";
import {
    CloudFieldState,
    type CloudFieldStateObstacle,
    type CloudFieldStateSyncInput,
} from "./CloudFieldState";
import {
    projectCloudFieldIslandObstacle,
    type CloudFieldIslandObstacleCandidate,
    type CloudFieldIslandObstacleProjection,
} from "./CloudFieldIslandObstacles";
import { createCloudFieldStateFragment } from "./CloudFieldStateShader";
import {
    evaluateCloudFieldSkyTime,
    type CloudFieldSkyTimeEvaluation,
} from "./CloudFieldSkyTimeState";
import {
    CloudFieldCameraDemand,
    shouldRenderCloudFieldUpperLayer,
    type CloudFieldCameraDemandBounds,
} from "./CloudFieldCameraDemand";
import { createWorldFieldAnalyticHeightUniforms } from "../WorldField/WorldFieldAnalyticHeightUniforms";

export type CloudCompositeLayer = {
    /** Изолированный premultiplied RGBA-слой в разрешении composer-а. */
    colorTexture: Texture;
    /** Device depth в той же проекции камеры, что и сцена; clear-значение равно 1. */
    depthTexture: Texture;
    /** Размер одного texel color/depthTexture в UV-координатах. */
    texelSize: Vector2;
    memoryMiB: number;
    /** Радиус консервативного depth-neighborhood в texel-ах слоя. */
    depthDilate?: number;
    /** 0 воспроизводит прежний порядок «облака поверх слоя», 1 включает volumetric occlusion. */
    occlusionStrength?: number;
    /** Положительный normalized device-depth bias слегка выдвигает слой вперёд. */
    depthBias?: number;
};

export interface CloudCompositeLayerProvider {
    renderCloudCompositeLayer(
        renderer: WebGLRenderer,
        camera: Camera,
        width: number,
        height: number,
        scale: number,
    ): CloudCompositeLayer | null;
}

export type CloudScreenWindOverride = {
    speed: number;
    directionToDeg: number;
    /** Integrated world XZ displacement; null keeps the legacy time formula. */
    offset?: Vector2 | null;
};

const CLOUD_SOURCE_NOISE_URL = "/assets/noise/source-cloud-noise-256.png";
const CLOUD_SOURCE_DITHER_URL = "/assets/noise/source-cloud-dither-1024.png";

function loadCloudNoiseTexture(url: string, nearest = false) {
    const texture = new TextureLoader().load(url);
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.minFilter = nearest ? NearestFilter : LinearFilter;
    texture.magFilter = nearest ? NearestFilter : LinearFilter;
    texture.generateMipmaps = false;
    texture.flipY = false;
    return texture;
}

// Экранный volumetric cloud pass — основной визуальный слой неба.
//
// Идеи (raymarch по slab, domain warp, density-gradient light, fog/color ramp) взяты
// из Protean Clouds / IQ как референс; код собственный, дословного копирования нет
// (у референсов restrictive/noncommercial лицензии). Полноэкранного 130-step марша нет:
// шаги ограничены quality-пресетом (48/72/96), march идёт только внутри cloud slab
// и до depth сцены, сам pass рендерится в уменьшенный render target (screen_scale).
//
// Слой не зависит от chunk-window: density семплится в shader напрямую из
// непрерывных field-координат (uFieldOffset обновляется из WorldField каждый кадр),
// поэтому на границах чанков нет ни rebuild, ни затыков.
const MARCH_VERTEX = `
    varying vec2 vUv;
    void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
    }
`;

const MARCH_FRAGMENT = `
    uniform sampler2D uDepth;
    uniform sampler2D uNoiseTex;
    uniform sampler2D uDitherTex;
    uniform vec2 uResolution;
    uniform mat4 uInvProj;
    uniform mat4 uCamWorld;
    uniform vec3 uCamPos;
    uniform float uIsOrtho;
    uniform vec2 uFieldOffset;
    uniform vec2 uWindowCenter;
    uniform float uChunkSize;
    uniform float uWindowChunks;
    uniform float uCenterChunks;
    uniform float uEdgeFadeChunks;
    uniform float uTime;
    uniform float uMode;
    uniform float uBottom;
    uniform float uTop;
    uniform float uHeightSoftness;
    uniform float uSteps;
    uniform float uQuality;
    uniform float uFrequency;
    uniform float uCoverage;
    uniform float uOpenSky;
    uniform float uSoftness;
    uniform float uWarp;
    uniform float uDetail;
    uniform float uDensityModel;
    uniform float uLodChunks;
    uniform float uWind;
    uniform vec2 uWindOffset;
    uniform float uUseWindOffset;
    uniform float uOpacity;
    uniform float uLightK;
    uniform float uShadowK;
    uniform float uFog;
    uniform float uFar;
    uniform float uDepthBias;
    uniform float uDitherStrength;
    uniform float uDebugView;
    uniform float uMood;
    uniform float uExposure;
    uniform vec2 uWindDir;
    uniform vec2 uRefMouse;
    uniform float uRefTime;
    uniform vec3 uFogColor;
    uniform vec3 uSunDir;
    uniform float uSunGlow;
    uniform float uSunFlare;
    uniform float uSkyNightMix;
    uniform float uColorResponse;
#ifdef CLOUD_VOLUME_APPEARANCE
    uniform float uVolumeNightMix;
    uniform float uVolumeUndersideLift;
    uniform float uVolumeUndersideDensity;
#endif
#ifdef CLOUD_ISLANDS
    uniform float amplitude;
    uniform float uTexture_amplitude;
    uniform float frequency;
${require('../shaders/partials/perlin3d.glsl')}
${require('../shaders/WorldField/analytic_height.glsl')}
    uniform sampler2D uTexture_height;
    uniform float uTexture_size;
    uniform float uTexture_px;
    uniform vec2 uTexture_offset;
    uniform vec2 uTexture_ring_offset;
    uniform float uTexture_window_chunks;
    uniform float uTexture_chunk_resolution;
    uniform vec3 uDpos;
    uniform float uGroundHeightMaskEnabled;
    uniform float uGroundHeightMaskMode;
    uniform float uGroundHeightMaskMin;
    uniform float uGroundHeightMaskMax;
    uniform float uGroundHeightMaskInvert;
    uniform float uGroundHeightMaskStrength;
    uniform float uGroundHeightMaskCutoff;
    uniform float uGroundHeightMaskSoftness;
    uniform float uIslandEnabled;
    uniform float uIslandMode;
    uniform float uIslandShapeVariant;
    uniform float uIslandDepth;
    uniform float uIslandSurfaceGap;
    uniform float uIslandHaze;
    uniform float uIslandDensity;
    uniform float uIslandEdgeSoftness;
    uniform float uIslandDetail;
    uniform float uIslandUndersideTaper;
    uniform float uIslandSurfaceMin;
    uniform float uIslandSurfaceMax;
#endif
    uniform vec2 uSunScreen;
    uniform float uSunVisible;
    uniform vec3 uColorLow;
    uniform vec3 uColorMid;
    uniform vec3 uColorHigh;
#ifdef CLOUD_VOLUME_APPEARANCE
    uniform vec3 uVolumeDayLow;
    uniform vec3 uVolumeDayMid;
    uniform vec3 uVolumeDayHigh;
    uniform vec3 uVolumeNightLow;
    uniform vec3 uVolumeNightMid;
    uniform vec3 uVolumeNightHigh;
#endif
#ifdef CLOUD_COMPOSITE_LAYER_MRT
    uniform sampler2D uCompositeLayerDepth;
    uniform vec2 uCompositeLayerTexelSize;
    uniform float uCompositeLayerDepthDilate;
    uniform float uCompositeLayerDepthBias;
    layout(location = 0) out highp vec4 cloudTotalOutput;
    layout(location = 1) out highp vec4 cloudFrontOutput;
#endif
    varying vec2 vUv;
    const float NOISE_TEX_SIZE = 256.0;
    const float DITHER_TEX_SIZE = 1024.0;

    void writeCloudOutput(vec4 totalCloud, vec4 frontCloud) {
#ifdef CLOUD_COMPOSITE_LAYER_MRT
        cloudTotalOutput = totalCloud;
        cloudFrontOutput = frontCloud;
#else
        gl_FragColor = totalCloud;
#endif
    }

#ifdef CLOUD_COMPOSITE_LAYER_MRT
    float sampleCompositeLayerDepth(vec2 uv) {
        float closestDepth = texture2D(uCompositeLayerDepth, uv).x;
        int radius = int(floor(clamp(uCompositeLayerDepthDilate, 0.0, 2.0) + 0.5));
        if (radius <= 0) return closestDepth;
        for (int y = -2; y <= 2; y++) {
            if (y < -radius || y > radius) continue;
            for (int x = -2; x <= 2; x++) {
                if (x < -radius || x > radius) continue;
                vec2 offsetUv = vec2(float(x), float(y)) * uCompositeLayerTexelSize;
                closestDepth = min(closestDepth, texture2D(uCompositeLayerDepth, uv + offsetUv).x);
            }
        }
        return closestDepth;
    }
#endif

    float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
    }

    float hash13(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.zyx + 31.32);
        return fract((p.x + p.y) * p.z);
    }

    float vnoise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash12(i);
        float b = hash12(i + vec2(1.0, 0.0));
        float c = hash12(i + vec2(0.0, 1.0));
        float d = hash12(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }

    float vnoise3(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float n000 = hash13(i);
        float n100 = hash13(i + vec3(1.0, 0.0, 0.0));
        float n010 = hash13(i + vec3(0.0, 1.0, 0.0));
        float n110 = hash13(i + vec3(1.0, 1.0, 0.0));
        float n001 = hash13(i + vec3(0.0, 0.0, 1.0));
        float n101 = hash13(i + vec3(1.0, 0.0, 1.0));
        float n011 = hash13(i + vec3(0.0, 1.0, 1.0));
        float n111 = hash13(i + vec3(1.0, 1.0, 1.0));
        return mix(
            mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
            mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
            f.z
        );
    }

    float fbm2(vec2 p, float octaves) {
        float v = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 4; i++) {
            if (float(i) >= octaves) break;
            v += amp * vnoise2(p);
            p = p * 2.13 + 19.7;
            amp *= 0.5;
        }
        return v;
    }

    float fbm3(vec3 p, float octaves) {
        float v = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 3; i++) {
            if (float(i) >= octaves) break;
            v += amp * vnoise3(p);
            p = p * 2.07 + 13.7;
            amp *= 0.5;
        }
        return v;
    }

    float texNoise2(vec2 p) {
        return texture2D(uNoiseTex, fract((p + 0.5) / NOISE_TEX_SIZE)).r;
    }

    float texNoise2b(vec2 p) {
        return texture2D(uNoiseTex, fract((p + 0.5) / NOISE_TEX_SIZE)).g;
    }

    float texNoise3(vec3 p) {
        float z0 = floor(p.z);
        float fz = fract(p.z);
        vec2 uv0 = p.xy + vec2(37.0, 239.0) * z0;
        vec2 uv1 = p.xy + vec2(37.0, 239.0) * (z0 + 1.0);
        return mix(texNoise2(uv0), texNoise2b(uv1), fz);
    }

    float texFbm2(vec2 p, float octaves) {
        float v = 0.0;
        float amp = 0.52;
        for (int i = 0; i < 5; i++) {
            if (float(i) >= octaves) break;
            v += amp * texNoise2(p);
            p = p * 2.03 + vec2(17.7, 9.2);
            amp *= 0.52;
        }
        return v;
    }

    float texFbm3(vec3 p, float octaves) {
        float v = 0.0;
        float amp = 0.54;
        for (int i = 0; i < 4; i++) {
            if (float(i) >= octaves) break;
            v += amp * texNoise3(p);
            p = p * 2.01 + vec3(13.1, 7.7, 19.3);
            amp *= 0.5;
        }
        return v;
    }

    float coverageCut() {
        float base = mix(0.72, 0.24, clamp(uCoverage, 0.0, 1.0));
        return base + clamp(uOpenSky, 0.0, 1.0) * 0.34;
    }

    float stableJitter() {
        vec2 uv = fract((floor(gl_FragCoord.xy) + 0.5) / DITHER_TEX_SIZE);
        float texJitter = texture2D(uDitherTex, uv).r;
        return mix(0.5, texJitter, clamp(uDitherStrength, 0.0, 1.0));
    }

    // Вертикальный профиль slab: мягкий вход снизу и сверху.
    float heightProfile(float y) {
        float span = max(0.05, uTop - uBottom);
        float soft = span * mix(0.08, 0.48, clamp(uHeightSoftness, 0.0, 1.0));
        return smoothstep(uBottom - soft, uBottom + soft, y) * (1.0 - smoothstep(uTop - soft, uTop + soft, y));
    }

    float height01(float y) {
        return clamp((y - uBottom) / max(0.05, uTop - uBottom), 0.0, 1.0);
    }

#ifdef CLOUD_VOLUME_APPEARANCE
    float volumeUndersideK(float y) {
        return 1.0 - smoothstep(0.12, 0.62, height01(y));
    }

    float volumeUndersideDensityScale(float y) {
        return mix(
            clamp(uVolumeUndersideDensity, 0.25, 1.0),
            1.0,
            1.0 - volumeUndersideK(y)
        );
    }
#endif

    float boxFadeProfile(vec2 fieldXZ, float chunks, float fadeChunks) {
        float halfWidth = max(0.5, chunks * 0.5) * max(0.25, uChunkSize);
        float fadeWidth = clamp(fadeChunks * max(0.25, uChunkSize), 0.001, halfWidth);
        float edgeDist = halfWidth - max(abs(fieldXZ.x), abs(fieldXZ.y));
        return smoothstep(0.0, fadeWidth, edgeDist);
    }

    float windowProfile(vec2 fieldXZ) {
        return boxFadeProfile(fieldXZ - uWindowCenter, uWindowChunks, max(0.05, uEdgeFadeChunks));
    }

    float centerProfile(vec2 fieldXZ) {
        vec2 localXZ = fieldXZ - uWindowCenter;
        float outer = boxFadeProfile(localXZ, uCenterChunks, max(0.05, uEdgeFadeChunks * 0.55));
        float inner = boxFadeProfile(localXZ, max(1.0, uCenterChunks - 2.0), 0.25);
        return max(inner, outer * 0.75);
    }

    // Source ShaderToy cloud model adapted to the production camera/depth slab.
    mat2 sourceMm2(in float a) {
        float c = cos(a);
        float s = sin(a);
        return mat2(c, s, -s, c);
    }

    float sourceNoise1(float t) {
        return texture2D(uNoiseTex, fract(vec2(t, 0.0) / NOISE_TEX_SIZE)).r;
    }

    float sourceNoise3(in vec3 p) {
        vec3 ip = floor(p);
        vec3 fp = fract(p);
        fp = fp * fp * (3.0 - 2.0 * fp);
        vec2 tap = (ip.xy + vec2(37.0, 17.0) * ip.z) + fp.xy;
        vec2 rz = vec2(texNoise2b(tap), texNoise2(tap));
        return mix(rz.x, rz.y, fp.z);
    }

    float sourceFbm(in vec3 x) {
        float rz = 0.0;
        float a = 0.35;
        for (int i = 0; i < 2; i++) {
            rz += sourceNoise3(x) * a;
            a *= 0.35;
            x *= 4.0;
        }
        return rz;
    }

    float sourceSignedNoise3(in vec3 p) {
        return sourceNoise3(p) * 2.0 - 1.0;
    }

    float sourceSignedFbmLod(in vec3 x, in float octaves) {
        float rz = 0.0;
        float a = 0.5;
        for (int i = 0; i < 5; i++) {
            if (float(i) >= octaves) break;
            rz += sourceSignedNoise3(x) * a;
            a *= 0.5;
            if (i == 0) {
                x *= 2.02;
            } else if (i == 1) {
                x *= 2.03;
            } else if (i == 2) {
                x *= 2.01;
            } else {
                x *= 2.02;
            }
        }
        return rz;
    }

    float sourcePath(in float x) {
        return sin(x * 0.01 - 3.1415) * 28.0 + 6.5;
    }

    float sourceMap(vec3 p) {
        return p.y * 0.07
            + (sourceFbm(p * 0.3) - 0.1)
            + sin(p.x * 0.24 + sin(p.z * 0.01) * 7.0) * 0.22
            + 0.15
            + sin(p.z * 0.08) * 0.05;
    }

    float sourceMapV(vec3 p) {
        return clamp(-sourceMap(p), 0.0, 1.0);
    }

    // Mood world-режимов (аналог ShaderToy mouse_y). Раньше был завязан на uOpenSky,
    // из-за чего gaps и настроение неба нельзя было крутить независимо.
    float sourceMood() {
        return clamp(0.32 + uMood * 0.58, 0.0, 1.0);
    }

    vec3 sourceLightDir() {
        vec3 shaderToySun = normalize(vec3(-0.3, sourceMood() + 0.1, 1.0));
        return normalize(mix(shaderToySun, normalize(uSunDir), 0.88));
    }

    vec3 sourceSkyColor(vec3 rd) {
        float mood = sourceMood();
        vec3 lgt = sourceLightDir();
        float rdl = clamp(dot(rd, lgt), 0.0, 1.0);
        float sunUp = smoothstep(-0.08, 0.22, lgt.y);
        float nightK = max(1.0 - smoothstep(-0.18, 0.12, lgt.y), uSkyNightMix);
        float sunGlow = max(0.0, uSunGlow);
        float sunHorizon = smoothstep(-0.14, 0.04, lgt.y);
        vec3 sunCol = mix(vec3(1.0, 0.86, 0.55), uColorHigh, 0.38);

        vec3 hor = mix(vec3(0.9, 0.6, 0.7) * 0.35, vec3(0.5, 0.05, 0.05), rdl);
        hor = mix(hor, vec3(0.5, 0.8, 1.0), mood);
        vec3 col = mix(
            vec3(0.2, 0.2, 0.6),
            hor,
            exp2(-(1.0 + 3.0 * (1.0 - rdl)) * max(abs(rd.y), 0.0))
        ) * 0.6;

        col += sunGlow * sunHorizon * (0.8 * sunCol * exp2(rdl * 650.0 - 650.0) * mix(0.18, 1.0, sunUp));
        col += sunGlow * sunHorizon * (0.3 * mix(sunCol, vec3(1.0, 1.0, 0.1), 0.35) * exp2(rdl * 100.0 - 100.0));
        col += sunGlow * sunHorizon * (0.5 * mix(sunCol, vec3(1.0, 0.7, 0.0), 0.45) * exp2(rdl * 50.0 - 50.0));
        col += sunGlow * sunHorizon * (0.4 * mix(sunCol, vec3(1.0, 0.0, 0.05), 0.55) * exp2(rdl * 10.0 - 10.0));
        col = mix(col, col * 0.34 + vec3(0.018, 0.024, 0.075), nightK * 0.72);
        col = mix(col, uFogColor, clamp(uFog * 0.22, 0.0, 0.35));
        return clamp(col, 0.0, 2.0);
    }

    float sourceMarch(in vec3 ro, in vec3 rd) {
        float precis = 0.3;
        float h = 1.0;
        float d = 0.0;
        for (int i = 0; i < 17; i++) {
            if (abs(h) < precis || d > 70.0) break;
            d += h;
            vec3 pos = ro + rd * d;
            pos.y += 0.5;
            float res = sourceMap(pos) * 7.0;
            h = res;
        }
        return d;
    }

    vec4 sourceReferenceMarchV(in vec3 ro, in vec3 rd, in float t, in vec3 bgc, in vec3 lgt, in float mood) {
        vec4 rz = vec4(0.0);

        for (int i = 0; i < 150; i++) {
            if (rz.a > 0.99 || t > 200.0) break;

            vec3 pos = ro + t * rd;
            float den = sourceMapV(pos);

            vec4 col = vec4(mix(vec3(0.8, 0.75, 0.85), vec3(0.0), den), den);
            col.xyz *= mix(
                bgc * bgc * 2.5,
                mix(vec3(0.1, 0.2, 0.55), vec3(0.8, 0.85, 0.9), mood * 0.4),
                clamp(-(den * 40.0 + 0.0) * pos.y * 0.03 - mood * 0.5, 0.0, 1.0)
            );
            col.rgb += clamp((1.0 - den * 6.0) + pos.y * 0.13 + 0.55, 0.0, 1.0)
                * 0.35
                * mix(bgc, vec3(1.0), 0.7);
            col += clamp(den * pos.y * 0.15, -0.02, 0.0);
            col *= smoothstep(0.2 + mood * 0.05, 0.0, sourceMapV(pos + lgt)) * 0.85 + 0.15;

            col.a *= 0.95;
            col.rgb *= col.a;
            rz = rz + col * (1.0 - rz.a);

            t += max(0.3, (2.0 - den * 30.0) * t * 0.011);
        }

        return clamp(rz, 0.0, 1.0);
    }

    float sourcePent(in vec2 p) {
        vec2 q = abs(p);
        return max(max(q.x * 1.176 - p.y * 0.385, q.x * 0.727 + p.y), -p.y * 1.237);
    }

    float sourcePentPow(in vec2 p, in float power) {
        return pow(max(sourcePent(p), 0.0), power);
    }

    vec3 sourceLensFlare(vec2 p, vec2 pos) {
        vec2 q = p - pos;
        vec2 dist = p * length(p) * 0.75;
        float ang = atan(q.x, q.y);
        vec2 pp = mix(p, dist, 0.5);
        float sz = 0.01;
        float rz = pow(abs(fract(ang * 0.8 + 0.12) - 0.5), 3.0) * sourceNoise1(ang * 15.0) * 0.5;
        rz *= smoothstep(1.0, 0.0, dot(q, q));
        rz *= smoothstep(0.0, 0.01, dot(q, q));
        rz += max(1.0 / (1.0 + 30.0 * sourcePent(dist + 0.8 * pos)), 0.0) * 0.17;
        rz += clamp(sz - sourcePentPow(pp + 0.15 * pos, 1.55), 0.0, 1.0) * 5.0;
        rz += clamp(sz - sourcePentPow(pp + 0.1 * pos, 2.4), 0.0, 1.0) * 4.0;
        rz += clamp(sz - sourcePentPow(pp - 0.05 * pos, 1.2), 0.0, 1.0) * 4.0;
        rz += clamp(sz - sourcePentPow(pp + 0.5 * pos, 1.7), 0.0, 1.0) * 4.0;
        rz += clamp(sz - sourcePentPow(pp + 0.3 * pos, 1.9), 0.0, 1.0) * 3.0;
        rz += clamp(sz - sourcePentPow(pp - 0.2 * pos, 1.3), 0.0, 1.0) * 4.0;
        return vec3(clamp(rz, 0.0, 1.0));
    }

    mat3 sourceRotX(float a) {
        float sa = sin(a);
        float ca = cos(a);
        return mat3(1.0, 0.0, 0.0, 0.0, ca, sa, 0.0, -sa, ca);
    }

    mat3 sourceRotY(float a) {
        float sa = sin(a);
        float ca = cos(a);
        return mat3(ca, 0.0, sa, 0.0, 1.0, 0.0, -sa, 0.0, ca);
    }

    mat3 sourceRotZ(float a) {
        float sa = sin(a);
        float ca = cos(a);
        return mat3(ca, sa, 0.0, -sa, ca, 0.0, 0.0, 0.0, 1.0);
    }

    vec4 renderSourceReference(vec2 fragCoord, vec2 resolution) {
        vec2 q = fragCoord.xy / resolution.xy;
        vec2 p = q - 0.5;
        float asp = resolution.x / resolution.y;
        p.x *= asp;

        // Locked reference: только собственные ref-uniforms (аналог iMouse/iTime),
        // никакие world/GUI параметры (altitude/coverage/open_sky/...) сюда не попадают.
        // Дефолт uRefMouse.y=0.58 даёт mood=0.6564 — бит-в-бит прежний эталонный вид.
        vec2 mo = vec2(
            clamp(uRefMouse.x, 0.0, 1.0),
            clamp(0.32 + uRefMouse.y * 0.58, 0.0, 1.0)
        );
        float time = uRefTime;
        float st = sin(time * 0.3 - 1.3) * 0.2;
        vec3 ro = vec3(0.0, -2.0 + sin(time * 0.3 - 1.0) * 2.0, time * 30.0);
        ro.x = sourcePath(ro.z);
        vec3 ta = ro + vec3(0.0, 0.0, 1.0);
        vec3 fw = normalize(ta - ro);
        vec3 uu = normalize(cross(vec3(0.0, 1.0, 0.0), fw));
        vec3 vv = normalize(cross(fw, uu));
        const float zoom = 1.0;
        vec3 rd = normalize(p.x * uu + p.y * vv + -zoom * fw);

        float rox = sin(time * 0.2) * 0.6 + 2.9;
        rox += smoothstep(0.6, 1.2, sin(time * 0.25)) * 3.5;
        float roy = sin(time * 0.5) * 0.2;
        mat3 rotation = sourceRotX(-roy) * sourceRotY(-rox + st * 1.5) * sourceRotZ(st);
        mat3 invRotation = sourceRotZ(-st) * sourceRotY(rox - st * 1.5) * sourceRotX(roy);
        rd *= rotation;
        rd.y -= dot(p, p) * 0.06;
        rd = normalize(rd);

        vec3 col = vec3(0.0);
        vec3 lgt = normalize(vec3(-0.3, mo.y + 0.1, 1.0));
        float rdl = clamp(dot(rd, lgt), 0.0, 1.0);

        vec3 hor = mix(vec3(0.9, 0.6, 0.7) * 0.35, vec3(0.5, 0.05, 0.05), rdl);
        hor = mix(hor, vec3(0.5, 0.8, 1.0), mo.y);
        col += mix(
            vec3(0.2, 0.2, 0.6),
            hor,
            exp2(-(1.0 + 3.0 * (1.0 - rdl)) * max(abs(rd.y), 0.0))
        ) * 0.6;
        col += 0.8 * vec3(1.0, 0.9, 0.9) * exp2(rdl * 650.0 - 650.0);
        col += 0.3 * vec3(1.0, 1.0, 0.1) * exp2(rdl * 100.0 - 100.0);
        col += 0.5 * vec3(1.0, 0.7, 0.0) * exp2(rdl * 50.0 - 50.0);
        col += 0.4 * vec3(1.0, 0.0, 0.05) * exp2(rdl * 10.0 - 10.0);
        vec3 bgc = col;

        float rz = sourceMarch(ro, rd);
        if (rz < 70.0) {
            vec4 res = sourceReferenceMarchV(ro, rd, rz - 5.0, bgc, lgt, mo.y);
            col = col * (1.0 - res.w) + res.xyz;
        }

        vec3 proj = -lgt * invRotation;
        col += 1.4 * vec3(0.7, 0.7, 0.4) * clamp(sourceLensFlare(p, -proj.xy / proj.z * zoom) * proj.z, 0.0, 1.0);

        float g = smoothstep(0.03, 0.97, mo.x);
        col = mix(mix(col, col.brg * vec3(1.0, 0.75, 1.0), clamp(g * 2.0, 0.0, 1.0)), col.bgr, clamp((g - 0.5) * 2.0, 0.0, 1.0));

        col = clamp(col, 0.0, 1.0);
        col = col * 0.5 + 0.5 * col * col * (3.0 - 2.0 * col);
        col = pow(col, vec3(0.416667)) * 1.055 - 0.055;
        col *= pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.12);

        return vec4(clamp(col, 0.0, 1.0), 1.0);
    }

    // source_world: тот же source cloud model (sourceMap/sourceFbm/noise-карты), но march
    // идёт в world-space по лучу камеры внутри slab [uBottom..uTop] и до scene depth.
    // Паттерн прибит к field-space (uFieldOffset) и едет вместе с WorldField/chunk-движением,
    // altitude/height реально двигают слой, камера может лететь под/внутри/над облаками.
    vec3 sourceWorldSpace(vec3 pos) {
        vec2 fieldXZ = pos.xz - uFieldOffset;
        vec2 wind = mix(
            uTime * uWind * uWindDir,
            uWindOffset,
            clamp(uUseWindOffset, 0.0, 1.0)
        ) * 8.0;
        // s подобран так, чтобы дефолтная frequency=0.032 давала cloud-фичи ~15-30 world units.
        float s = clamp(uFrequency * 6.0, 0.02, 1.0);
        vec2 p = (fieldXZ - wind) * s;
        // slab -> вертикальная полоса source-модели вокруг iso-поверхности sourceMap==0:
        // узкий диапазон, чтобы низ слоя не был монолитным и структура читалась сверху и снизу.
        float ySrc = mix(-4.0, 3.0, height01(pos.y));
        return vec3(p.x, ySrc, p.y);
    }

    float sourceWorldVerticalProfile(float y) {
        float vertical = heightProfile(y);
        float h = height01(y);
        // Верх slab не должен оставлять тонкую "пленку": на длинных лучах она читалась
        // как разводы и полосы. Низ оставляем плотнее, верх чуть быстрее растворяем.
        float topClean = 1.0 - smoothstep(0.9, 1.0, h) * 0.24;
        return pow(max(0.0, vertical * topClean), 1.02);
    }

    vec2 sourceWorldFieldXZ(vec3 pos) {
        return pos.xz - uFieldOffset;
    }

    float densitySourceWorld(vec3 pos) {
        vec2 fieldXZ = sourceWorldFieldXZ(pos);
        float win = windowProfile(fieldXZ);
        if (win <= 0.001) return 0.0;
        float vertical = sourceWorldVerticalProfile(pos.y);
        if (vertical <= 0.001) return 0.0;
        vec3 p = sourceWorldSpace(pos);
        float centerK = centerProfile(fieldXZ);
        // Амплитуда sourceFbm мала (~0..0.47), поэтому body усиливается для контраста,
        // а coverage двигает iso-порог в рабочем диапазоне модели.
        float body = -sourceMap(p) + mix(0.08, 0.55, clamp(uCoverage, 0.0, 1.0));
        // Доп. октава того же sourceFbm: рваный край и внутренняя структура (detail slider).
        body += (sourceFbm(p * 0.7) - 0.22) * (0.35 + uDetail * 0.65) * mix(0.55, 1.0, centerK);
        float gap = texNoise2(p.xz * 0.16 + 43.7);
        body -= (1.0 - smoothstep(0.3, 0.72, gap)) * clamp(uOpenSky, 0.0, 1.0) * 0.55;
        return clamp(body * 1.8, 0.0, 1.0) * vertical * win;
    }

    float sourceWorldLodK(float t) {
        float lodDistance = max(1.0, uLodChunks) * max(0.25, uChunkSize);
        return smoothstep(lodDistance * 0.55, lodDistance * 1.35, t);
    }

    // Phase 5b: дешёвая плотность для light/shadow-сэмпла.
    // Самозатенению нужна только макро-форма облака: detail-октава и gap-шум
    // (внутренняя структура/прорехи) в тени не читаются, а стоили вторую
    // полную оценку плотности на КАЖДЫЙ принятый сэмпл марша.
    float densitySourceWorldLight(vec3 pos) {
        vec2 fieldXZ = sourceWorldFieldXZ(pos);
        float win = windowProfile(fieldXZ);
        if (win <= 0.001) return 0.0;
        float vertical = sourceWorldVerticalProfile(pos.y);
        if (vertical <= 0.001) return 0.0;
        vec3 p = sourceWorldSpace(pos);
        float body = -sourceMap(p) + mix(0.08, 0.55, clamp(uCoverage, 0.0, 1.0));
        return clamp(body * 1.8, 0.0, 1.0) * vertical * win;
    }

    float densitySourceWorldSignedLight(vec3 pos) {
        vec2 fieldXZ = sourceWorldFieldXZ(pos);
        float win = windowProfile(fieldXZ);
        if (win <= 0.001) return 0.0;
        float vertical = sourceWorldVerticalProfile(pos.y);
        if (vertical <= 0.001) return 0.0;
        vec3 p = sourceWorldSpace(pos);
        float f = sourceSignedFbmLod(p * 0.88, 2.0);
        float body = -0.44 - p.y * 0.34 + f * (0.9 + uDetail * 0.32);
        body += mix(-0.24, 0.26, clamp(uCoverage, 0.0, 1.0));
        float edge = max(0.018, uSoftness);
        return smoothstep(0.0, edge, body) * vertical * win;
    }

    float sourceWorldOctaves(float t) {
        float detailMax = mix(2.5, 5.0, clamp(uDetail * 0.55, 0.0, 1.0));
        return clamp(mix(detailMax, 2.0, sourceWorldLodK(t)), 2.0, 5.0);
    }

    float densitySourceWorldSigned(vec3 pos, float t) {
        vec2 fieldXZ = sourceWorldFieldXZ(pos);
        float win = windowProfile(fieldXZ);
        if (win <= 0.001) return 0.0;
        float vertical = sourceWorldVerticalProfile(pos.y);
        if (vertical <= 0.001) return 0.0;
        vec3 p = sourceWorldSpace(pos);
        float centerK = centerProfile(fieldXZ);
        float oct = sourceWorldOctaves(t);
        float f = sourceSignedFbmLod(p * 0.88, oct);
        float macro = sourceSignedFbmLod(p * 0.24 + vec3(11.7, 0.0, 19.3), max(2.0, oct - 2.0));
        float billow = 1.0 - abs(f);
        float body = -0.44 - p.y * 0.34 + f * (0.9 + uDetail * 0.32) + macro * 0.34 + billow * 0.18;
        body = mix(body * 0.82, body, centerK);
        body += mix(-0.24, 0.26, clamp(uCoverage, 0.0, 1.0));
        float gap = sourceNoise3(vec3(p.xz * 0.18 + vec2(43.7, -19.1), p.y * 0.12));
        body -= (1.0 - smoothstep(0.28, 0.78, gap)) * clamp(uOpenSky, 0.0, 1.0) * 0.48;
        float edge = max(0.018, uSoftness * mix(0.85, 1.35, sourceWorldLodK(t)));
        return smoothstep(0.0, edge, body) * vertical * win;
    }

    // CLOUD_FIELD_STATE_DENSITY_HOOK
    vec4 renderSourceWorld(
        vec3 ro,
        vec3 rd,
        float tStart,
        float tEnd
#ifdef CLOUD_COMPOSITE_LAYER_MRT
        , float compositeLayerT
        , out vec4 frontAcc
#endif
    ) {
        vec4 acc = vec4(0.0);
#ifdef CLOUD_COMPOSITE_LAYER_MRT
        frontAcc = vec4(0.0);
        bool frontCaptured = compositeLayerT <= tStart;
#endif
        if (tEnd <= tStart) return acc;
        float mood = sourceMood();
        vec3 lgt = sourceLightDir();
        vec3 bgc = sourceSkyColor(rd);
        float steps = clamp(uSteps, 8.0, 96.0);
        float baseStep = (tEnd - tStart) / steps;
        float t = tStart + baseStep * stableJitter();
        for (int i = 0; i < 96; i++) {
            if (float(i) >= steps || acc.a > 0.985 || t > tEnd) break;
#ifdef CLOUD_COMPOSITE_LAYER_MRT
            if (!frontCaptured && t >= compositeLayerT) {
                frontAcc = acc;
                frontCaptured = true;
            }
#endif
            vec3 pos = ro + rd * t;
            float signedModel = step(0.5, uDensityModel);
            float den;
            if (uDensityModel > 0.5) {
                den = densitySourceWorldSigned(pos, t);
            } else {
                den = densitySourceWorld(pos);
            }
#ifdef CLOUD_VOLUME_APPEARANCE
            den *= volumeUndersideDensityScale(pos.y);
#endif
            // adaptive stepping: пусто — шире шаг, плотно — мельче; early exit по alpha выше.
            // Дальний world_clouds при большом far не должен перескакивать тонкие верхние формы.
            float lodK = sourceWorldLodK(t);
            float localStep = baseStep
                * mix(1.22, 0.58, smoothstep(0.02, 0.42, den))
                * mix(1.0, 1.0 + lodK * 0.62, signedModel);
            if (den > 0.004) {
                vec3 p = sourceWorldSpace(pos);
                // Цветовая модель повторяет sourceReferenceMarchV; denCol возвращает
                // усиленную density к диапазону reference-модели, чтобы тона совпадали.
                float denCol = den * 0.55;
#ifdef CLOUD_VOLUME_APPEARANCE
                // Keep the stable artistic source available for legacy_tint.
                // true_palette replaces it below; legacy_tint blends the same
                // source formula with the canonical palette.
                vec3 col = mix(vec3(0.8, 0.75, 0.85), vec3(0.0), denCol);
                col *= mix(
                    bgc * bgc * 2.5,
                    mix(vec3(0.1, 0.2, 0.55), vec3(0.8, 0.85, 0.9), mood * 0.4),
                    clamp(-(denCol * 40.0) * p.y * 0.03 - mood * 0.5, 0.0, 1.0)
                );
                col += clamp((1.0 - denCol * 6.0) + p.y * 0.13 + 0.55, 0.0, 1.0)
                    * 0.35 * mix(bgc, vec3(1.0), 0.7);
#else
                vec3 col = mix(vec3(0.8, 0.75, 0.85), vec3(0.0), denCol);
                col *= mix(
                    bgc * bgc * 2.5,
                    mix(vec3(0.1, 0.2, 0.55), vec3(0.8, 0.85, 0.9), mood * 0.4),
                    clamp(-(denCol * 40.0) * p.y * 0.03 - mood * 0.5, 0.0, 1.0)
                );
                col += clamp((1.0 - denCol * 6.0) + p.y * 0.13 + 0.55, 0.0, 1.0) * 0.35 * mix(bgc, vec3(1.0), 0.7);
#endif
                // Light-сэмпл по world-density (raw sourceMapV здесь почти нулевой и не даёт тени).
                // uLightK (light slider) управляет глубиной самозатенения.
                // Phase 5b: дешёвая оценка (без detail/gap) + пропуск для дальних
                // сэмплов — самозатенение там неразличимо, а второй density-сэмпл
                // удваивал стоимость плотных участков марша.
                float shade = 1.0;
                if (uShadowK > 0.01 && lodK < 0.85) {
                    float lightStep = max(1.0, (uTop - uBottom) * 0.4);
                    float denSun = uDensityModel > 0.5
                        ? densitySourceWorldSignedLight(pos + lgt * lightStep)
                        : densitySourceWorldLight(pos + lgt * lightStep);
                    shade = smoothstep(0.32 + mood * 0.08, 0.0, denSun) * 0.85 + 0.15;
                    shade = mix(1.0, shade, clamp(uShadowK, 0.0, 1.0));
                }
                float heightLight = clamp(0.18 + height01(pos.y) * 0.68 + den * 0.22, 0.0, 1.0);
#ifdef CLOUD_VOLUME_APPEARANCE
                vec3 paletteLow = mix(uVolumeDayLow, uVolumeNightLow, clamp(uVolumeNightMix, 0.0, 1.0));
                vec3 paletteMid = mix(uVolumeDayMid, uVolumeNightMid, clamp(uVolumeNightMix, 0.0, 1.0));
                vec3 paletteHigh = mix(uVolumeDayHigh, uVolumeNightHigh, clamp(uVolumeNightMix, 0.0, 1.0));
                float lightResponse = clamp(uLightK * 0.5, 0.0, 1.0);
                float paletteK = mix(heightLight, heightLight * shade, lightResponse);
                paletteK += volumeUndersideK(pos.y)
                    * clamp(uVolumeUndersideLift, 0.0, 1.0)
                    * 0.42;
                paletteK = clamp(paletteK, 0.0, 1.0);
                vec3 artCol = mix(paletteLow, paletteMid, smoothstep(0.06, 0.64, paletteK));
                artCol = mix(artCol, paletteHigh, smoothstep(0.56, 0.96, paletteK));
                if (uColorResponse > 0.5) {
                    col = artCol;
                } else {
                    col = mix(col, artCol, 0.38);
                    col += paletteHigh * smoothstep(0.0, 0.36, 1.0 - denCol) * 0.06;
                    col *= mix(1.0, shade, clamp(uLightK * 0.5, 0.0, 1.0));
                }
#else
                vec3 artCol = mix(uColorLow, uColorMid, heightLight);
                artCol = mix(artCol, uColorHigh, smoothstep(0.58, 1.0, heightLight) * 0.42);
                if (uColorResponse > 0.5) {
                    col = artCol;
                } else {
                    col = mix(col, artCol, 0.38);
                    col += uColorHigh * smoothstep(0.0, 0.36, 1.0 - denCol) * 0.06;
                }
                col *= mix(1.0, shade, clamp(uLightK * 0.5, 0.0, 1.0));
#endif
                col *= uExposure;
                float fogK = uFog * smoothstep(uFar * 0.35, uFar, t);
                col = mix(col, uFogColor, fogK);
                float farFade = 1.0 - smoothstep(uFar * 0.9, uFar, t);
                float a = (1.0 - exp(-den * uOpacity * localStep * 0.8)) * farFade;
                acc.rgb += col * a * (1.0 - acc.a);
                acc.a += a * (1.0 - acc.a);
            }
            t += localStep;
        }
#ifdef CLOUD_COMPOSITE_LAYER_MRT
        if (!frontCaptured) frontAcc = acc;
#endif
        return acc;
    }

#ifdef CLOUD_ISLANDS
    bool sampleIslandSurface(vec3 pos, out float surfaceY, out float occupancy) {
        surfaceY = uDpos.y;
        occupancy = 0.0;
        if (uIslandEnabled < 0.5) return false;

        // Тот же адрес texture, что использует MorphMesh/displace_text.glsl, но
        // без clamp за окном: иначе крайняя строка height-map растягивается в полосу.
        // До готовности атласа и вне его прежнего окна используем тот же
        // deterministic analytic height, что Morph/Grass/Trees/Particle.
        vec2 localXZ = pos.xz - uDpos.xz;
        vec2 texturePos = localXZ
            + uTexture_offset
            + vec2(uTexture_size * 0.5);
        bool textureCovered = uTexture_size > 0.0001
            && uTexture_px > 0.0
            && all(greaterThanEqual(texturePos, vec2(0.0)))
            && all(lessThanEqual(texturePos, vec2(uTexture_size)));
        float localHeight = 0.0;
        if (textureCovered) {
            float windowChunks = max(1.0, floor(uTexture_window_chunks + 0.5));
            float physicalSlots = windowChunks + 1.0;
            float chunkResolution = max(1.0, floor(uTexture_chunk_resolution + 0.5));
            float logicalResolution = windowChunks * chunkResolution;
            float textureWidth = physicalSlots * (chunkResolution + 1.0);
            vec2 gridPos = texturePos / max(uTexture_size, 0.000001) * logicalResolution;
            vec2 logicalChunk = min(floor(gridPos / chunkResolution), vec2(windowChunks - 1.0));
            vec2 localGrid = gridPos - logicalChunk * chunkResolution;
            vec2 physicalChunk = mod(logicalChunk + uTexture_ring_offset, vec2(physicalSlots));
            vec2 physicalGrid = physicalChunk * (chunkResolution + 1.0) + localGrid;
            vec2 uv = (physicalGrid + vec2(0.5)) / textureWidth;
            localHeight = (texture2D(uTexture_height, uv).r * 2.0 - 1.0)
                * uTexture_amplitude;
        } else {
            localHeight = sampleWorldFieldAnalyticHeight(localXZ);
        }
        surfaceY = uDpos.y + localHeight;

        // Ground Height Mask считается сразу после дешёвой height-выборки. Только
        // занятый texel доходит до процедурного volume noise ниже.
        occupancy = 1.0;
        if (uGroundHeightMaskEnabled > 0.5) {
            float heightMax = max(uGroundHeightMaskMin + 0.0001, uGroundHeightMaskMax);
            float source = smoothstep(uGroundHeightMaskMin, heightMax, localHeight);
            if (uGroundHeightMaskInvert > 0.5) source = 1.0 - source;
            float softness = max(0.001, uGroundHeightMaskSoftness);
            float shaped = smoothstep(
                uGroundHeightMaskCutoff - softness,
                uGroundHeightMaskCutoff + softness,
                source
            );
            occupancy = mix(1.0, shaped, clamp(uGroundHeightMaskStrength, 0.0, 1.0));
            // V1 сохраняет точный production binary-mask. V2 намеренно читает
            // непрерывное значение до step(): оно нужно, чтобы толщина корпуса
            // сходила к нулю у края вместо вертикальной экструзии texel-а.
            if (uGroundHeightMaskMode < 0.5 && uIslandShapeVariant < 0.5) {
                occupancy = step(0.5, occupancy);
            }
        }
        if (textureCovered) {
            float textureEdge = min(
                min(texturePos.x, texturePos.y),
                min(uTexture_size - texturePos.x, uTexture_size - texturePos.y)
            );
            float textureFade = smoothstep(
                0.0,
                max(0.001, uTexture_px * uTexture_size * 2.0),
                textureEdge
            );
            occupancy *= textureFade;
        }
        occupancy = clamp(occupancy, 0.0, 1.0);
        return occupancy > 0.001;
    }

    vec3 sourceIslandWorldSpace(vec3 pos, float islandTop) {
        vec2 fieldXZ = sourceWorldFieldXZ(pos);
        vec2 wind = mix(
            uTime * uWind * uWindDir,
            uWindOffset,
            clamp(uUseWindOffset, 0.0, 1.0)
        ) * 8.0;
        float s = clamp(uFrequency * 6.0, 0.02, 1.0);
        float depth = max(0.1, uIslandDepth);
        float h = clamp((pos.y - (islandTop - depth)) / depth, 0.0, 1.0);
        vec2 p = (fieldXZ - wind) * s;
        return vec3(p.x, mix(-2.1, 2.6, h), p.y);
    }

    float islandVerticalProfile(float y, float islandTop) {
        float depth = max(0.1, uIslandDepth);
        float bottom = islandTop - depth;
        float soft = max(0.001, depth * clamp(uIslandEdgeSoftness, 0.001, 0.49));
        return smoothstep(bottom - soft, bottom + soft, y)
            * (1.0 - smoothstep(islandTop - soft, islandTop + soft, y));
    }

    float densityIslandWorld(
        vec3 pos,
        float t,
        float rayStepY,
        out float localHeight,
        out float islandTop
    ) {
        localHeight = 0.0;
        islandTop = uDpos.y;
        vec2 fieldXZ = sourceWorldFieldXZ(pos);
        float win = windowProfile(fieldXZ);
        if (win <= 0.001) return 0.0;

        float surfaceY;
        float occupancy;
        if (!sampleIslandSurface(pos, surfaceY, occupancy)) return 0.0;
        islandTop = surfaceY - uIslandSurfaceGap;
        float depth = max(0.1, uIslandDepth);
        localHeight = clamp((pos.y - (islandTop - depth)) / depth, 0.0, 1.0);

        if (uIslandShapeVariant > 0.5) {
            // V2 — закреплённый в field-space корпус, а не движущийся billow.
            // Плавная occupancy сужает толщину у контура, крупный XZ-шум даёт
            // каждому участку собственный низ и убирает общую плоскость среза.
            float detail = clamp(uIslandDetail * 0.5, 0.0, 1.0);
            float taper = clamp(uIslandUndersideTaper, 0.0, 1.0);
            float support = smoothstep(0.02, 0.92, occupancy);
            if (support <= 0.001) return 0.0;

            float s = clamp(uFrequency * 6.0, 0.02, 1.0);
            vec2 anchoredXZ = sourceWorldFieldXZ(pos) * s;
            float macroScale = mix(0.24, 0.42, detail);
            float macro = sourceSignedFbmLod(
                vec3(anchoredXZ.x * macroScale + 17.1, -3.7, anchoredXZ.y * macroScale + 31.9),
                2.0
            );
            float macro01 = smoothstep(0.08, 0.92, clamp(macro * 0.58 + 0.5, 0.0, 1.0));
            float supportExponent = mix(1.0, 1.65, taper);
            float supportDepth = mix(1.0, pow(support, supportExponent), taper);
            float macroDepth = mix(1.0, mix(0.38, 1.0, macro01), taper);
            float localDepth = depth * max(0.025, supportDepth * macroDepth);
            float localBottom = islandTop - localDepth;
            localHeight = clamp((pos.y - localBottom) / max(0.001, localDepth), 0.0, 1.0);

            // Не возвращаем широкий cloud-feather. Это только узкий AA-шов,
            // ограниченный локальной толщиной и примерно одним raymarch-шагом.
            float edgeControl = clamp(uIslandEdgeSoftness, 0.001, 1.0);
            float softWorld = max(
                depth * mix(0.004, 0.045, edgeControl),
                max(0.0005, rayStepY * 0.65)
            );
            softWorld = min(softWorld, max(0.001, localDepth * 0.22));
            float vertical = smoothstep(localBottom - softWorld, localBottom + softWorld, pos.y)
                * (1.0 - smoothstep(islandTop - softWorld * 0.15, islandTop + softWorld, pos.y));
            if (vertical <= 0.001) return 0.0;

            vec3 anchoredP = vec3(
                anchoredXZ.x,
                mix(-2.1, 2.6, localHeight),
                anchoredXZ.y
            );
            float grain = sourceSignedNoise3(
                anchoredP * vec3(1.08, 0.34, 1.08) + vec3(-11.3, 7.9, 23.7)
            );
            float grainK = mix(1.0, clamp(0.9 + grain * 0.1, 0.78, 1.0), detail);
            return vertical
                * support
                * grainK
                * win
                * clamp(uIslandDensity, 0.0, 2.0);
        }

        // V1 остаётся прежним cloud-body для точного A/B и старых save.
        float vertical = islandVerticalProfile(pos.y, islandTop);
        if (vertical <= 0.001) return 0.0;

        vec3 p = sourceIslandWorldSpace(pos, islandTop);
        float detail = clamp(uIslandDetail, 0.0, 2.0);
        float lodK = sourceWorldLodK(t);
        float oct = clamp(mix(2.0, 4.5, detail * 0.5) - lodK * 1.5, 2.0, 5.0);
        float fine = sourceSignedFbmLod(p * 0.82, oct);
        float macro = sourceSignedFbmLod(
            p * 0.23 + vec3(17.1, -3.7, 31.9),
            max(2.0, oct - 2.0)
        );
        float billow = 1.0 - abs(fine);
        // Под cap облако плотнее, вниз вытягиваются неодинаковые billow-языки.
        float body = -0.38
            + localHeight * 0.72
            + fine * (0.58 + detail * 0.18)
            + macro * 0.32
            + billow * 0.14;
        float edge = max(0.025, uSoftness * mix(0.7, 1.15, lodK));
        float density = smoothstep(0.0, edge, body);
        return density
            * vertical
            * occupancy
            * win
            * clamp(uIslandDensity, 0.0, 2.0);
    }

    float densityUpperLayer(vec3 pos, float t) {
#ifdef CLOUD_STATE_FIELD
        return uDensityModel > 0.5
            ? densitySourceWorldSignedState(pos, t)
            : densitySourceWorldState(pos);
#else
        return uDensityModel > 0.5
            ? densitySourceWorldSigned(pos, t)
            : densitySourceWorld(pos);
#endif
    }

    float densityUpperLayerLight(vec3 pos) {
#ifdef CLOUD_STATE_FIELD
        return uDensityModel > 0.5
            ? densitySourceWorldSignedLightState(pos)
            : densitySourceWorldLightState(pos);
#else
        return uDensityModel > 0.5
            ? densitySourceWorldSignedLight(pos)
            : densitySourceWorldLight(pos);
#endif
    }

    void rayYInterval(
        vec3 ro,
        vec3 rd,
        float bottom,
        float top,
        float sceneEnd,
        out float intervalStart,
        out float intervalEnd
    ) {
        intervalStart = 0.0;
        intervalEnd = sceneEnd;
        if (abs(rd.y) > 0.0001) {
            float tBottom = (bottom - ro.y) / rd.y;
            float tTop = (top - ro.y) / rd.y;
            intervalStart = max(0.0, min(tBottom, tTop));
            intervalEnd = min(sceneEnd, max(tBottom, tTop));
        } else if (ro.y < bottom || ro.y > top) {
            intervalEnd = -1.0;
        }
    }

    void marchCloudLayerInterval(
        vec3 ro,
        vec3 rd,
        float tStart,
        float tEnd,
        float layerType,
        inout vec4 acc
#ifdef CLOUD_COMPOSITE_LAYER_MRT
        , float compositeLayerT
        , inout vec4 frontAcc
#endif
    ) {
        if (tEnd <= tStart || acc.a > 0.985) return;
        bool islandLayer = layerType > 0.5;
        bool taperedIsland = islandLayer && uIslandShapeVariant > 0.5;
        float mood = sourceMood();
        vec3 lgt = sourceLightDir();
        vec3 bgc = sourceSkyColor(rd);
        float upperSteps = clamp(uSteps, 8.0, 96.0);
        float islandBaseSteps = ceil(
            upperSteps * mix(0.18, 0.34, clamp(uIslandDetail * 0.5, 0.0, 1.0))
        );
        // A near-horizontal ray can stay inside the global height range for a
        // long distance. Add a bounded world-step budget so thin occupied
        // islands are sampled more reliably; empty samples still exit before
        // procedural noise.
        float islandWorldSteps = ceil(
            (tEnd - tStart) / max(0.75, max(0.1, uIslandDepth) * 0.35)
        );
        float islandSteps = clamp(max(islandBaseSteps, islandWorldSteps), 8.0, 96.0);
        float steps = islandLayer ? islandSteps : upperSteps;
        float baseStep = (tEnd - tStart) / steps;
        float t = tStart + baseStep * stableJitter();
        for (int i = 0; i < 96; i++) {
            if (float(i) >= steps || acc.a > 0.985 || t > tEnd) break;
            vec3 pos = ro + rd * t;
            float layerHeight = height01(pos.y);
            float islandTop = pos.y;
            float den;
            if (islandLayer) {
                den = densityIslandWorld(
                    pos,
                    t,
                    abs(rd.y) * baseStep,
                    layerHeight,
                    islandTop
                );
            } else {
                den = densityUpperLayer(pos, t);
            }
            if (!islandLayer) den *= volumeUndersideDensityScale(pos.y);

            float lodK = sourceWorldLodK(t);
            float signedModel = step(0.5, uDensityModel);
            float localStep = baseStep;
            if (!taperedIsland) {
                localStep *= mix(1.22, 0.58, smoothstep(0.02, 0.42, den))
                    * mix(1.0, 1.0 + lodK * 0.62, islandLayer ? 0.0 : signedModel);
            }
            if (den > 0.004) {
                vec3 p = islandLayer
                    ? sourceIslandWorldSpace(pos, islandTop)
                    : sourceWorldSpace(pos);
                float denCol = den * (taperedIsland ? 0.82 : 0.55);
                vec3 col = vec3(0.0);
                if (!taperedIsland) {
                    col = mix(vec3(0.8, 0.75, 0.85), vec3(0.0), denCol);
                    col *= mix(
                        bgc * bgc * 2.5,
                        mix(vec3(0.1, 0.2, 0.55), vec3(0.8, 0.85, 0.9), mood * 0.4),
                        clamp(-(denCol * 40.0) * p.y * 0.03 - mood * 0.5, 0.0, 1.0)
                    );
                    col += clamp((1.0 - denCol * 6.0) + p.y * 0.13 + 0.55, 0.0, 1.0)
                        * 0.35 * mix(bgc, vec3(1.0), 0.7);
                }
                float shade = 1.0;
                if (uShadowK > 0.01 && lodK < 0.85) {
                    if (taperedIsland) {
                        // У цельного корпуса достаточно стабильного высотного
                        // освещения; второй полный density-fetch возвращал cloud-
                        // бархат и почти удваивал стоимость принятого сэмпла.
                        shade = mix(0.42, 0.96, smoothstep(0.03, 0.94, layerHeight));
                        shade *= mix(0.86, 1.0, clamp(lgt.y * 0.5 + 0.5, 0.0, 1.0));
                    } else {
                        float lightStep = max(
                            0.5,
                            (islandLayer ? max(0.1, uIslandDepth) : (uTop - uBottom)) * 0.4
                        );
                        float denSun;
                        if (islandLayer) {
                            float ignoredHeight;
                            float ignoredTop;
                            denSun = densityIslandWorld(
                                pos + lgt * lightStep,
                                t,
                                abs(rd.y) * baseStep,
                                ignoredHeight,
                                ignoredTop
                            );
                        } else {
                            denSun = densityUpperLayerLight(pos + lgt * lightStep);
                        }
                        shade = smoothstep(0.32 + mood * 0.08, 0.0, denSun) * 0.85 + 0.15;
                    }
                    shade = mix(1.0, shade, clamp(uShadowK, 0.0, 1.0));
                }

                float heightLight = taperedIsland
                    ? clamp(0.08 + layerHeight * 0.78 + shade * 0.12, 0.0, 1.0)
                    : clamp(0.18 + layerHeight * 0.68 + den * 0.22, 0.0, 1.0);
                vec3 paletteLow = mix(uVolumeDayLow, uVolumeNightLow, clamp(uVolumeNightMix, 0.0, 1.0));
                vec3 paletteMid = mix(uVolumeDayMid, uVolumeNightMid, clamp(uVolumeNightMix, 0.0, 1.0));
                vec3 paletteHigh = mix(uVolumeDayHigh, uVolumeNightHigh, clamp(uVolumeNightMix, 0.0, 1.0));
                float paletteK = mix(
                    heightLight,
                    heightLight * shade,
                    clamp(uLightK * 0.5, 0.0, 1.0)
                );
                float undersideK = islandLayer
                    ? 1.0 - smoothstep(0.12, 0.62, layerHeight)
                    : volumeUndersideK(pos.y);
                paletteK += undersideK
                    * clamp(uVolumeUndersideLift, 0.0, 1.0)
                    * (taperedIsland ? 0.14 : 0.42);
                paletteK = clamp(paletteK, 0.0, 1.0);
                vec3 artCol = mix(paletteLow, paletteMid, smoothstep(0.06, 0.64, paletteK));
                artCol = mix(artCol, paletteHigh, smoothstep(0.56, 0.96, paletteK));
                if (taperedIsland) {
                    col = artCol;
                    col *= mix(0.72, 1.02, smoothstep(0.0, 1.0, layerHeight));
                    col *= mix(1.0, shade, clamp(uLightK * 0.4, 0.0, 1.0));
                } else if (uColorResponse > 0.5) {
                    col = artCol;
                } else {
                    col = mix(col, artCol, 0.38);
                    col += paletteHigh * smoothstep(0.0, 0.36, 1.0 - denCol) * 0.06;
                    col *= mix(1.0, shade, clamp(uLightK * 0.5, 0.0, 1.0));
                }
#ifdef CLOUD_STATE_FIELD
                if (!islandLayer && uStateDebugView > 0.5) {
                    vec4 stateDebug = cloudStateSample(pos);
                    if (uStateDebugView < 1.5) {
                        col = mix(col, vec3(0.12, 0.95, 0.32), clamp(stateDebug.r, 0.0, 1.0) * 0.72);
                    } else {
                        col = mix(col, vec3(0.16, 0.46, 1.0), clamp(stateDebug.g, 0.0, 1.0) * 0.78);
                    }
                }
#endif
                col = col * uExposure;
                float layerHaze = islandLayer ? uIslandHaze : uFog;
                float fogK = layerHaze * smoothstep(uFar * 0.35, uFar, t);
                col = mix(col, uFogColor, fogK);
                float farFade = 1.0 - smoothstep(uFar * 0.9, uFar, t);
                float extinction = taperedIsland ? 1.18 : 0.8;
                float a = (1.0 - exp(-den * uOpacity * localStep * extinction)) * farFade;
#ifdef CLOUD_COMPOSITE_LAYER_MRT
                if (t < compositeLayerT) {
                    frontAcc.rgb += col * a * (1.0 - frontAcc.a);
                    frontAcc.a += a * (1.0 - frontAcc.a);
                }
#endif
                acc.rgb += col * a * (1.0 - acc.a);
                acc.a += a * (1.0 - acc.a);
            }
            t += localStep;
        }
    }

    vec4 renderSourceWorldWithIslands(
        vec3 ro,
        vec3 rd,
        float upperStart,
        float upperEnd,
        float sceneEnd
#ifdef CLOUD_COMPOSITE_LAYER_MRT
        , float compositeLayerT
        , out vec4 frontAcc
#endif
    ) {
        vec4 acc = vec4(0.0);
#ifdef CLOUD_COMPOSITE_LAYER_MRT
        frontAcc = vec4(0.0);
#endif
        bool wantsUpper = uIslandMode < 1.5;
        bool wantsIsland = uIslandMode > 0.5;

        float islandDepth = max(0.1, uIslandDepth);
        float islandSoft = islandDepth * clamp(uIslandEdgeSoftness, 0.001, 0.49);
        float surfaceMin = min(uIslandSurfaceMin, uIslandSurfaceMax);
        float surfaceMax = max(uIslandSurfaceMin, uIslandSurfaceMax);
        float islandBottom = surfaceMin - uIslandSurfaceGap - islandDepth - islandSoft;
        float islandTop = surfaceMax - uIslandSurfaceGap + islandSoft;
        float islandStart = 0.0;
        float islandEnd = -1.0;
        if (wantsIsland) {
            rayYInterval(ro, rd, islandBottom, islandTop, sceneEnd, islandStart, islandEnd);
        }

        bool upperValid = wantsUpper && upperEnd > upperStart;
        bool islandValid = wantsIsland && islandEnd > islandStart;
        if (upperValid && islandValid) {
            if (upperEnd <= islandStart) {
                marchCloudLayerInterval(
                    ro, rd, upperStart, upperEnd, 0.0, acc
#ifdef CLOUD_COMPOSITE_LAYER_MRT
                    , compositeLayerT, frontAcc
#endif
                );
                marchCloudLayerInterval(
                    ro, rd, islandStart, islandEnd, 1.0, acc
#ifdef CLOUD_COMPOSITE_LAYER_MRT
                    , compositeLayerT, frontAcc
#endif
                );
            } else if (islandEnd <= upperStart) {
                marchCloudLayerInterval(
                    ro, rd, islandStart, islandEnd, 1.0, acc
#ifdef CLOUD_COMPOSITE_LAYER_MRT
                    , compositeLayerT, frontAcc
#endif
                );
                marchCloudLayerInterval(
                    ro, rd, upperStart, upperEnd, 0.0, acc
#ifdef CLOUD_COMPOSITE_LAYER_MRT
                    , compositeLayerT, frontAcc
#endif
                );
            } else {
                // Upper owns the overlap, but both valid island tails remain.
                // This preserves near-to-far compositing without marching any
                // overlapping distance twice.
                float islandBeforeEnd = min(islandEnd, upperStart);
                if (islandBeforeEnd > islandStart) {
                    marchCloudLayerInterval(
                        ro, rd, islandStart, islandBeforeEnd, 1.0, acc
#ifdef CLOUD_COMPOSITE_LAYER_MRT
                        , compositeLayerT, frontAcc
#endif
                    );
                }
                marchCloudLayerInterval(
                    ro, rd, upperStart, upperEnd, 0.0, acc
#ifdef CLOUD_COMPOSITE_LAYER_MRT
                    , compositeLayerT, frontAcc
#endif
                );
                float islandAfterStart = max(islandStart, upperEnd);
                if (islandEnd > islandAfterStart) {
                    marchCloudLayerInterval(
                        ro, rd, islandAfterStart, islandEnd, 1.0, acc
#ifdef CLOUD_COMPOSITE_LAYER_MRT
                        , compositeLayerT, frontAcc
#endif
                    );
                }
            }
        } else if (upperValid) {
            marchCloudLayerInterval(
                ro, rd, upperStart, upperEnd, 0.0, acc
#ifdef CLOUD_COMPOSITE_LAYER_MRT
                , compositeLayerT, frontAcc
#endif
            );
        } else if (islandValid) {
            marchCloudLayerInterval(
                ro, rd, islandStart, islandEnd, 1.0, acc
#ifdef CLOUD_COMPOSITE_LAYER_MRT
                , compositeLayerT, frontAcc
#endif
            );
        }
        return acc;
    }
#endif

    void main() {
        if (uMode > 3.5 && uMode < 4.5) {
            vec4 referenceCloud = renderSourceReference(vUv * uResolution, uResolution);
            writeCloudOutput(referenceCloud, referenceCloud);
            return;
        }

        vec2 ndc = vUv * 2.0 - 1.0;
        vec4 nearView4 = uInvProj * vec4(ndc, -1.0, 1.0);
        vec4 farView4 = uInvProj * vec4(ndc, 1.0, 1.0);
        vec3 nearView = nearView4.xyz / nearView4.w;
        vec3 farView = farView4.xyz / farView4.w;
        vec3 rayOrigin = uCamPos;
        vec3 rayDir = normalize((uCamWorld * vec4(farView, 0.0)).xyz);
        if (uIsOrtho > 0.5) {
            rayOrigin = (uCamWorld * vec4(nearView, 1.0)).xyz;
            rayDir = normalize((uCamWorld * vec4(farView - nearView, 0.0)).xyz);
        }

        // Depth сцены -> дистанция вдоль луча: горы/герой отсекают облака.
        float zRaw = texture2D(uDepth, vUv).x;
        bool hasSceneDepth = zRaw < 0.99999;
        float tScene = 1e9;
        if (hasSceneDepth) {
            vec4 clip = vec4(ndc, zRaw * 2.0 - 1.0, 1.0);
            vec4 viewPos = uInvProj * clip;
            viewPos /= viewPos.w;
            vec3 worldPos = (uCamWorld * vec4(viewPos.xyz, 1.0)).xyz;
            tScene = max(0.0, dot(worldPos - rayOrigin, rayDir) - uDepthBias);
        }

        if (uDebugView >= 1.5 && uDebugView < 2.5) {
            // depth debug: линейная дистанция сцены.
            float shade = 1.0 - clamp(tScene / uFar, 0.0, 1.0);
            vec4 debugDepth = vec4(vec3(shade), 1.0);
            writeCloudOutput(debugDepth, debugDepth);
            return;
        }

#ifdef CLOUD_ISLANDS
        // Never disguise an unavailable Island-only request as the ordinary
        // upper slab. The composite pass still renders sky/sun behind this
        // intentionally empty cloud buffer, while GUI monitors explain why
        // the Island layer is unavailable.
        if (uIslandMode > 1.5 && uIslandEnabled < 0.5) {
            vec4 emptyCloud = vec4(0.0);
            writeCloudOutput(emptyCloud, emptyCloud);
            return;
        }
#endif

        // Пересечение луча с расширенным slab: сама density мягко гасится за uBottom/uTop.
        float tStart = 0.0;
        float tEnd = min(tScene, uFar);
        float span = max(0.05, uTop - uBottom);
        float slabSoft = span * mix(0.08, 0.48, clamp(uHeightSoftness, 0.0, 1.0));
        float marchBottom = uBottom - slabSoft;
        float marchTop = uTop + slabSoft;
#ifdef CLOUD_ISLANDS
        bool usesIslandLayer = uIslandEnabled > 0.5 && uIslandMode > 0.5;
#endif
        if (tEnd >= 0.0 && abs(rayDir.y) > 0.0001) {
            float tBot = (marchBottom - rayOrigin.y) / rayDir.y;
            float tTop = (marchTop - rayOrigin.y) / rayDir.y;
            tStart = max(0.0, min(tBot, tTop));
            tEnd = min(tEnd, max(tBot, tTop));
        } else if (tEnd >= 0.0 && (rayOrigin.y < marchBottom || rayOrigin.y > marchTop)) {
            tEnd = -1.0;
        }

#ifdef CLOUD_COMPOSITE_LAYER_MRT
        float compositeLayerT = 1e9;
        float compositeLayerDepth = sampleCompositeLayerDepth(vUv);
        bool hasCompositeLayerDepth = compositeLayerDepth < 0.99999
            && (!hasSceneDepth || compositeLayerDepth <= zRaw + uCompositeLayerDepthBias);
        if (hasCompositeLayerDepth) {
            float biasedLayerDepth = max(0.0, compositeLayerDepth - uCompositeLayerDepthBias);
            vec4 layerClip = vec4(ndc, biasedLayerDepth * 2.0 - 1.0, 1.0);
            vec4 layerViewPos = uInvProj * layerClip;
            layerViewPos /= layerViewPos.w;
            vec3 layerWorldPos = (uCamWorld * vec4(layerViewPos.xyz, 1.0)).xyz;
            compositeLayerT = max(0.0, dot(layerWorldPos - rayOrigin, rayDir));
        }
        vec4 frontAcc = vec4(0.0);
#ifdef CLOUD_ISLANDS
        vec4 acc;
        if (usesIslandLayer) {
            acc = renderSourceWorldWithIslands(
                rayOrigin,
                rayDir,
                tStart,
                tEnd,
                min(tScene, uFar),
                compositeLayerT,
                frontAcc
            );
        } else {
            acc = renderSourceWorld(
                rayOrigin,
                rayDir,
                tStart,
                tEnd,
                compositeLayerT,
                frontAcc
            );
        }
#else
        vec4 acc = renderSourceWorld(
            rayOrigin,
            rayDir,
            tStart,
            tEnd,
            compositeLayerT,
            frontAcc
        );
#endif
#else
#ifdef CLOUD_ISLANDS
        vec4 acc;
        if (usesIslandLayer) {
            acc = renderSourceWorldWithIslands(
                rayOrigin,
                rayDir,
                tStart,
                tEnd,
                min(tScene, uFar)
            );
        } else {
            acc = renderSourceWorld(rayOrigin, rayDir, tStart, tEnd);
        }
#else
        vec4 acc = renderSourceWorld(rayOrigin, rayDir, tStart, tEnd);
#endif
#endif

        if (uDebugView >= 2.5) {
            // density debug: накопленная плотность.
            vec4 debugDensity = vec4(vec3(acc.a), 1.0);
            writeCloudOutput(debugDensity, debugDensity);
            return;
        }

        // CloudField остаётся прозрачным относительно уже нарисованной сцены.
        // Это принципиально для MorphMesh/Grass: их полупрозрачные материалы
        // могут не писать depth, но их цвет уже находится в tScene. Нельзя
        // принимать отсутствие depth за пустое небо и заменять такой пиксель.
        // acc содержит premultiplied rgb + alpha; composite: scene*(1-a)+rgb.
#ifdef CLOUD_COMPOSITE_LAYER_MRT
        writeCloudOutput(acc, frontAcc);
#else
        writeCloudOutput(acc, acc);
#endif
    }
`;

// Stable material компилируется без CLOUD_VOLUME_APPEARANCE и сохраняет
// legacy-формулу. State Field и volume appearance выбираются как отдельные lazy variants.
const STATE_FIELD_MARCH_FRAGMENT = `#define CLOUD_STATE_FIELD 1\n${createCloudFieldStateFragment(MARCH_FRAGMENT)}`;

const COMPOSITE_VERTEX = MARCH_VERTEX;

const COMPOSITE_FRAGMENT = `
    uniform sampler2D tScene;
    uniform sampler2D tCloud;
    uniform sampler2D tCloudFront;
    uniform sampler2D tDepth;
    uniform sampler2D tState;
    uniform sampler2D tCompositeLayerColor;
    uniform sampler2D tCompositeLayerDepth;
    uniform vec2 uCloudTexelSize;
    uniform vec2 uCompositeLayerTexelSize;
    uniform float uHasCloud;
    uniform float uHasDepth;
    uniform float uHasState;
    uniform float uHasCompositeLayer;
    uniform float uCompositeLayerOcclusionStrength;
    uniform float uCompositeLayerDepthDilate;
    uniform float uCompositeLayerDepthBias;
    uniform float uDebugView;
    uniform float uMapEnabled;
    uniform float uMapSizePx;
    uniform vec2 uMapOriginPx;
    uniform vec2 uOutputResolution;
    uniform float uStateWorldSize;
    uniform vec2 uMapStateUvCenter;
    uniform float uMapStateUvScale;
    uniform vec2 uCameraStateUv;
    uniform vec2 uHeroStateUv;
    uniform vec2 uCameraForwardField;
    uniform vec2 uHeroMotionField;
    uniform vec2 uMapWindDirection;
    uniform float uCameraHalfFov;
    uniform float uMapFar;
    uniform float uSkyEnabled;
    uniform float uSkyBackgroundEnabled;
    uniform float uSkyNightBackgroundEnabled;
    uniform float uSkyBackgroundMix;
    uniform float uSkyPreserveSceneEmission;
    uniform vec3 uSceneBaseColor;
    uniform float uSkyTime;
    uniform mat4 uSkyInvProj;
    uniform mat4 uSkyCamWorld;
    uniform float uSkyIsOrtho;
    uniform float uSkyDayFactor;
    uniform float uSkyTwilightFactor;
    uniform float uSkyNightFactor;
    uniform vec3 uSkyDayZenith;
    uniform vec3 uSkyDayHorizon;
    uniform vec3 uSkySunsetColor;
    uniform float uSkySunsetStrength;
    uniform vec3 uSkyNightZenith;
    uniform vec3 uSkyNightHorizon;
    uniform float uSkyStarsEnabled;
    uniform float uSkyStarsIntensity;
    uniform float uSkyStarsDensity;
    uniform float uSkyStarsTwinkle;
    uniform float uSkyStarsScale;
    uniform vec3 uSkySunDir;
    uniform float uSkySunEnabled;
    uniform float uSkySunIntensity;
    uniform float uSkySunSize;
    uniform float uSkySunGlow;
    uniform vec3 uSkySunDayColor;
    uniform vec3 uSkySunTwilightColor;
    uniform float uSkyAuroraEnabled;
    uniform float uSkyAuroraIntensity;
    uniform float uSkyAuroraSpeed;
    uniform float uSkyAuroraScale;
    uniform float uSkyAuroraSteps;
    uniform vec3 uSkyAuroraColorA;
    uniform vec3 uSkyAuroraColorB;
    varying vec2 vUv;

    #define CF_PI 3.14159265359
    #define CF_TAU 6.28318530718

    float skySaturate(float value) {
        return clamp(value, 0.0, 1.0);
    }

    float skyHash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
    }

    mat2 skyRotate(float angle) {
        float c = cos(angle);
        float s = sin(angle);
        return mat2(c, s, -s, c);
    }

    float skyTri(float value) {
        return clamp(abs(fract(value) - 0.5), 0.01, 0.49);
    }

    vec2 skyTri2(vec2 p) {
        return vec2(skyTri(p.x) + skyTri(p.y), skyTri(p.y + skyTri(p.x)));
    }

    float skyTriNoise(vec2 p) {
        float z = 1.8;
        float z2 = 2.5;
        float rz = 0.0;
        p *= skyRotate(p.x * 0.06);
        vec2 bp = p;
        for (int i = 0; i < 3; i++) {
            vec2 dg = skyTri2(bp * 1.85) * 0.75;
            dg *= skyRotate(uSkyTime * uSkyAuroraSpeed);
            p -= dg / z2;
            bp *= 1.3;
            z2 *= 0.45;
            z *= 0.42;
            p *= 1.21 + (rz - 1.0) * 0.02;
            rz += skyTri(p.x + skyTri(p.y)) * z;
            p *= -mat2(0.95534, 0.29552, -0.29552, 0.95534);
        }
        return skySaturate(1.0 / pow(max(rz * 29.0, 0.0001), 1.3));
    }

    vec3 skyRayDirection() {
        vec2 ndc = vUv * 2.0 - 1.0;
        vec4 nearView4 = uSkyInvProj * vec4(ndc, -1.0, 1.0);
        vec4 farView4 = uSkyInvProj * vec4(ndc, 1.0, 1.0);
        vec3 nearView = nearView4.xyz / max(abs(nearView4.w), 0.000001);
        vec3 farView = farView4.xyz / max(abs(farView4.w), 0.000001);
        vec3 viewDirection = uSkyIsOrtho > 0.5 ? farView - nearView : farView;
        return normalize((uSkyCamWorld * vec4(viewDirection, 0.0)).xyz);
    }

    vec3 renderSkyStars(vec3 rd) {
        vec2 skyUv = vec2(
            atan(rd.z, rd.x) / CF_TAU + 0.5,
            asin(clamp(rd.y, -1.0, 1.0)) / CF_PI + 0.5
        );
        vec3 stars = vec3(0.0);
        for (int layer = 0; layer < 4; layer++) {
            float layerF = float(layer);
            vec2 grid = vec2(260.0, 130.0) * uSkyStarsScale * (1.0 + layerF * 0.56);
            vec2 cell = floor(skyUv * grid);
            vec2 local = fract(skyUv * grid) - 0.5;
            float random = skyHash21(cell + layerF * 37.1);
            float threshold = mix(0.9988, 0.987, skySaturate(uSkyStarsDensity));
            float exists = step(threshold, random);
            float radius = mix(0.035, 0.11, random);
            float point = 1.0 - smoothstep(radius * 0.28, radius, length(local));
            float twinkle = mix(
                1.0,
                0.55 + 0.45 * sin(uSkyTime * (1.2 + random * 2.0) + random * 70.0),
                uSkyStarsTwinkle
            );
            vec3 tint = mix(vec3(0.62, 0.78, 1.0), vec3(1.0, 0.82, 0.58), skyHash21(cell.yx + 8.2));
            stars += tint * point * exists * twinkle * (0.45 + layerF * 0.22);
        }
        return stars * uSkyStarsIntensity;
    }

    vec3 renderSkyAurora(vec3 rd) {
        float elevation = asin(clamp(rd.y, -1.0, 1.0));
        float visibility = smoothstep(-0.82, -0.08, rd.y) * (1.0 - smoothstep(0.97, 1.0, rd.y));
        if (visibility <= 0.0001) return vec3(0.0);

        vec2 horizontal = normalize(rd.xz + vec2(0.00001, 0.0));
        float scale = max(0.05, uSkyAuroraScale);
        float slowTime = uSkyTime * uSkyAuroraSpeed * 0.018;

        // Один непрерывный macro-sheet на сфере. Координаты строятся из rd.xz,
        // поэтому у ленты нет atan-seam и повторяющихся азимутальных тайлов.
        float macroNoise = skyTriNoise(horizontal * scale * 0.72 + vec2(slowTime, -slowTime * 0.63));
        float slowCurve = horizontal.x * 0.13
            + horizontal.y * 0.08
            + sin(horizontal.x * 1.7 + horizontal.y * 0.9 + slowTime * 0.7) * 0.07;
        float sheetCenter = 0.08 + slowCurve + (macroNoise - 0.18) * 0.34;
        float aboveEdge = max(elevation - sheetCenter, 0.0);
        float belowEdge = max(sheetCenter - elevation, 0.0);
        float upperCut = exp(-pow(aboveEdge / 0.11, 2.0));
        float hangingTail = exp(-belowEdge / (0.28 + macroNoise * 0.12));
        float sheet = upperCut * hangingTail;
        if (sheet <= 0.0005) return vec3(0.0);

        // Все quality используют один macro-sheet. Дополнительные уровни дают
        // более тонкие продольные прожилки внутри него, а не новые параллельные
        // ленты: Low = broad, Medium = broad + medium, High = + fine.
        vec2 strandAxis = normalize(vec2(0.84, 0.54));
        float strandCoord = dot(horizontal, strandAxis) / max(scale, 0.08);
        float strandEnergy = 0.0;
        vec3 strandColor = vec3(0.0);
        float colorWeight = 0.0;
        for (int i = 0; i < 3; i++) {
            if (float(i) >= uSkyAuroraSteps) break;
            float fi = float(i);
            float frequency = 5.2 + fi * 7.4;
            float verticalWarp = sin(elevation * (2.3 + fi * 0.8) + macroNoise * 3.1) * (0.42 + fi * 0.12);
            float phase = strandCoord * frequency
                + verticalWarp
                + slowTime * (5.0 + fi * 1.7)
                + sin(strandCoord * (1.37 + fi * 0.41) - slowTime * 2.1) * 1.25;
            float ridge = pow(0.5 + 0.5 * sin(phase), 2.4 + fi * 1.5);
            vec2 p = vec2(
                strandCoord * (0.48 + fi * 0.31) + slowTime * (1.2 + fi * 0.2),
                elevation * (0.12 + fi * 0.035) - slowTime * 0.57 + fi * 9.7
            );
            float noise = skyTriNoise(p);
            float noiseGate = smoothstep(0.006, 0.18, noise);
            float curtain = noiseGate * mix(0.24, 1.0, ridge);
            float layerWeight = fi < 0.5 ? 0.82 : (fi < 1.5 ? 0.58 : 0.42);
            strandEnergy = 1.0 - (1.0 - strandEnergy) * (1.0 - curtain * layerWeight);
            strandColor += mix(
                uSkyAuroraColorA,
                uSkyAuroraColorB,
                skySaturate(0.18 + macroNoise * 0.46 + noise * 0.28)
            ) * curtain * layerWeight;
            colorWeight += curtain * layerWeight;
        }
        vec3 color = strandColor / max(colorWeight, 0.001);
        float curtainEnergy = pow(skySaturate(strandEnergy), 1.04);
        float singleLobe = mix(
            0.48,
            1.0,
            smoothstep(-0.9, 0.9, horizontal.x * 0.72 + horizontal.y * 0.28)
        );
        return color * sheet * curtainEnergy * singleLobe * visibility * uSkyAuroraIntensity * 3.0;
    }

    vec3 renderSkySun(vec3 rd) {
        float sunDot = max(dot(rd, normalize(uSkySunDir)), 0.0);
        float visible = smoothstep(-0.06, 0.025, uSkySunDir.y);
        float size = max(0.25, uSkySunSize);
        float disk = pow(sunDot, mix(1800.0, 260.0, (size - 0.25) / 3.75));
        float innerGlow = pow(sunDot, mix(180.0, 34.0, (size - 0.25) / 3.75));
        float outerGlow = pow(sunDot, 8.0);
        vec3 sunColor = mix(uSkySunTwilightColor, uSkySunDayColor, uSkyDayFactor);
        float dayVisibility = smoothstep(0.0, 0.28, uSkyDayFactor);
        return sunColor * visible * dayVisibility * uSkySunIntensity
            * (disk * 1.45 + innerGlow * uSkySunGlow * 0.62 + outerGlow * uSkySunGlow * 0.06);
    }

    float sampleSunCloudAlpha(float centerAlpha) {
        vec2 tap = uCloudTexelSize * 1.15;
        float neighborhood = centerAlpha;
        neighborhood += texture2D(tCloud, vUv + vec2(tap.x, 0.0)).a;
        neighborhood += texture2D(tCloud, vUv - vec2(tap.x, 0.0)).a;
        neighborhood += texture2D(tCloud, vUv + vec2(0.0, tap.y)).a;
        neighborhood += texture2D(tCloud, vUv - vec2(0.0, tap.y)).a;
        // Сглаживается только transmittance солнечного диска. Сама cloud alpha
        // и полноэкранное изображение туч остаются без blur.
        return max(centerAlpha, neighborhood * 0.2);
    }

    float sampleDilatedCompositeLayerDepth(vec2 uv) {
        float closestDepth = texture2D(tCompositeLayerDepth, uv).x;
        int radius = int(floor(clamp(uCompositeLayerDepthDilate, 0.0, 2.0) + 0.5));
        if (radius <= 0) return closestDepth;

        for (int y = -2; y <= 2; y++) {
            for (int x = -2; x <= 2; x++) {
                if (abs(x) > radius || abs(y) > radius) continue;
                vec2 offsetUv = vec2(float(x), float(y)) * uCompositeLayerTexelSize;
                closestDepth = min(closestDepth, texture2D(tCompositeLayerDepth, uv + offsetUv).x);
            }
        }
        return closestDepth;
    }

    float lineMask(vec2 p, vec2 a, vec2 b, float width) {
        vec2 ab = b - a;
        float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 0.0001), 0.0, 1.0);
        float d = length(p - (a + ab * t));
        return 1.0 - smoothstep(width, width + 1.25, d);
    }

    float ringMask(vec2 p, vec2 center, float radius, float width) {
        float d = abs(length(p - center) - radius);
        return 1.0 - smoothstep(width, width + 1.0, d);
    }

    vec2 rotateVector(vec2 v, float angle) {
        float c = cos(angle);
        float s = sin(angle);
        return vec2(c * v.x - s * v.y, s * v.x + c * v.y);
    }

    void main() {
        vec4 scene = texture2D(tScene, vUv);
        float sceneDepth = uHasDepth > 0.5 ? texture2D(tDepth, vUv).x : 1.0;
        gl_FragDepthEXT = sceneDepth;
        if (uHasCloud < 0.5 && uSkyEnabled < 0.5 && uHasCompositeLayer < 0.5) {
            gl_FragColor = scene;
            return;
        }
        vec4 cloud = uHasCloud > 0.5 ? texture2D(tCloud, vUv) : vec4(0.0);
        vec4 result;
        if (uDebugView >= 0.5) {
            // cloud_only / depth / density: показываем march-выход как есть.
            result = vec4(cloud.rgb, 1.0);
        } else {
            vec3 sceneColor = scene.rgb;
            vec3 skyAdd = vec3(0.0);
            vec3 sunAdd = vec3(0.0);
            if (uSkyEnabled > 0.5) {
                vec3 rd = skyRayDirection();
                float up = skySaturate(rd.y * 0.5 + 0.5);
                float farMask = uHasDepth > 0.5 ? smoothstep(0.9992, 0.99998, sceneDepth) : 0.0;
                if (uSkyBackgroundEnabled > 0.5) {
                    vec3 daySky = mix(uSkyDayHorizon, uSkyDayZenith, pow(up, 0.62));
                    vec3 nightSky = mix(uSkyNightHorizon, uSkyNightZenith, pow(up, 0.76));
                    vec3 skyColor = mix(nightSky, daySky, uSkyDayFactor);
                    float horizonBand = exp(-abs(rd.y) * 5.5);
                    skyColor = mix(
                        skyColor,
                        uSkySunsetColor,
                        uSkyTwilightFactor * horizonBand * uSkySunsetStrength
                    );
                    float nightBackgroundK = mix(1.0, uSkyNightBackgroundEnabled, uSkyNightFactor);
                    float skyMix = farMask * uSkyBackgroundMix * nightBackgroundK;
                    if (uSkyPreserveSceneEmission > 0.5) {
                        sceneColor += skyColor * skyMix;
                    } else {
                        // RenderPass has already alpha-composited transparent
                        // particles over the opaque base color. Preserve that
                        // foreground delta when the procedural sky replaces
                        // only far-depth background pixels.
                        vec3 foregroundDelta = sceneColor - uSceneBaseColor;
                        vec3 skyWithForeground = max(skyColor + foregroundDelta, vec3(0.0));
                        sceneColor = mix(sceneColor, skyWithForeground, skyMix);
                    }
                }
                if (uSkySunEnabled > 0.5) {
                    sunAdd = renderSkySun(rd) * farMask;
                }
                if (uSkyStarsEnabled > 0.5 && uSkyNightFactor > 0.001) {
                    skyAdd += renderSkyStars(rd) * uSkyNightFactor * farMask;
                }
                if (uSkyAuroraEnabled > 0.5 && uSkyNightFactor > 0.001) {
                    skyAdd += renderSkyAurora(rd) * uSkyNightFactor * farMask;
                }
            }
            float sunCloudAlpha = cloud.a;
            if (uHasCloud > 0.5 && max(max(sunAdd.r, sunAdd.g), sunAdd.b) > 0.0001) {
                sunCloudAlpha = sampleSunCloudAlpha(cloud.a);
            }
            result = vec4(
                sceneColor * (1.0 - cloud.a)
                    + cloud.rgb
                    + skyAdd * (1.0 - cloud.a)
                    + sunAdd * (1.0 - sunCloudAlpha),
                scene.a
            );

            if (uHasCompositeLayer > 0.5) {
                vec4 compositeLayer = texture2D(tCompositeLayerColor, vUv);
                float compositeLayerDepth = sampleDilatedCompositeLayerDepth(vUv);
                bool layerVisible = compositeLayer.a > 0.0001
                    && compositeLayerDepth < 0.99999
                    && (uHasDepth < 0.5 || compositeLayerDepth <= sceneDepth + uCompositeLayerDepthBias);
                if (layerVisible) {
                    vec4 frontCloud = uHasCloud > 0.5
                        ? texture2D(tCloudFront, vUv)
                        : vec4(0.0);
                    float layerAlpha = clamp(compositeLayer.a, 0.0, 1.0);
                    float frontTransmittance = 1.0 - clamp(frontCloud.a, 0.0, 1.0);
                    vec3 behindFront = max(result.rgb - frontCloud.rgb, vec3(0.0));
                    // При strength=0 сохраняем прежнюю сцену: весь cloud-слой остаётся
                    // перед Spirit, как если бы частицы уже находились в tScene.
                    vec3 legacyComposite = cloud.rgb
                        + (1.0 - cloud.a) * (
                            compositeLayer.rgb + (1.0 - layerAlpha) * sceneColor
                        )
                        + skyAdd * (1.0 - cloud.a)
                        + sunAdd * (1.0 - sunCloudAlpha);
                    vec3 volumetricComposite = frontCloud.rgb
                        + frontTransmittance * compositeLayer.rgb
                        + (1.0 - layerAlpha) * behindFront;
                    result.rgb = mix(
                        legacyComposite,
                        volumetricComposite,
                        clamp(uCompositeLayerOcclusionStrength, 0.0, 1.0)
                    );
                }
            }
        }

        // Маленькая GPU-only карта: texture sampling выполняется только внутри
        // включённого debug-rect, CPU readback и отдельный render target не нужны.
        if (uMapEnabled > 0.5 && uHasState > 0.5) {
            float mapSize = min(
                uMapSizePx,
                min(uOutputResolution.x - uMapOriginPx.x - 12.0, uOutputResolution.y - uMapOriginPx.y - 12.0)
            );
            // Нижний отступ оставляет место постоянному Q/Cam-pitch HUD; следующие
            // world-map слои смогут стековаться выше этого прямоугольника.
            vec2 mapMin = uMapOriginPx;
            vec2 mapPx = vUv * uOutputResolution - mapMin;
            if (mapSize > 24.0 && all(greaterThanEqual(mapPx, vec2(0.0))) && all(lessThanEqual(mapPx, vec2(mapSize)))) {
                vec2 mapLocalUv = clamp(mapPx / mapSize, 0.0, 1.0);
                vec2 mapUv = uMapStateUvCenter + (mapLocalUv - 0.5) * uMapStateUvScale;
                float stateInside = step(0.0, mapUv.x) * step(mapUv.x, 1.0)
                    * step(0.0, mapUv.y) * step(mapUv.y, 1.0);
                vec4 state = texture2D(tState, clamp(mapUv, 0.0, 1.0)) * stateInside;
                float coverage = smoothstep(0.02, 0.72, state.r);
                vec3 mapColor = mix(vec3(0.014, 0.024, 0.042), vec3(0.08, 0.62, 0.22), coverage);
                mapColor = mix(mapColor, vec3(0.12, 0.34, 0.88), state.g * coverage * 0.34);
                mapColor = mix(mapColor, vec3(1.0, 0.34, 0.06), clamp(state.b, 0.0, 1.0) * 0.9);

                float centerAxes = max(
                    1.0 - smoothstep(0.35, 1.2, abs(mapPx.x - mapSize * 0.5)),
                    1.0 - smoothstep(0.35, 1.2, abs(mapPx.y - mapSize * 0.5))
                );
                mapColor = mix(mapColor, vec3(0.55, 0.65, 0.78), centerAxes * 0.16);

                vec2 cameraPx = uCameraStateUv * mapSize;
                vec2 heroPx = uHeroStateUv * mapSize;
                vec2 cameraDir = normalize(uCameraForwardField + vec2(0.00001, 0.0));
                float farPx = min(mapSize * 0.48, uMapFar / max(1.0, uStateWorldSize) * mapSize);
                vec2 frustumA = rotateVector(cameraDir, uCameraHalfFov);
                vec2 frustumB = rotateVector(cameraDir, -uCameraHalfFov);
                float frustum = max(
                    lineMask(mapPx, cameraPx, cameraPx + frustumA * farPx, 0.8),
                    lineMask(mapPx, cameraPx, cameraPx + frustumB * farPx, 0.8)
                );
                frustum = max(frustum, lineMask(mapPx, cameraPx, cameraPx + cameraDir * 22.0, 1.0));
                mapColor = mix(mapColor, vec3(0.96, 0.98, 1.0), frustum * 0.88);

                float cameraMarker = ringMask(mapPx, cameraPx, 3.8, 0.9);
                mapColor = mix(mapColor, vec3(1.0), cameraMarker);
                float heroMarker = ringMask(mapPx, heroPx, 3.2, 1.0);
                mapColor = mix(mapColor, vec3(0.1, 0.88, 1.0), heroMarker);

                if (dot(uHeroMotionField, uHeroMotionField) > 0.001) {
                    vec2 motionDir = normalize(uHeroMotionField);
                    float motion = lineMask(mapPx, heroPx, heroPx + motionDir * 25.0, 1.2);
                    mapColor = mix(mapColor, vec3(0.06, 0.86, 1.0), motion);
                }
                vec2 windOrigin = vec2(mapSize * 0.14, mapSize * 0.86);
                vec2 windDir = normalize(uMapWindDirection + vec2(0.00001, 0.0));
                float wind = lineMask(mapPx, windOrigin, windOrigin + windDir * 22.0, 1.2);
                mapColor = mix(mapColor, vec3(1.0, 0.78, 0.08), wind);

                float borderDistance = min(min(mapPx.x, mapPx.y), min(mapSize - mapPx.x, mapSize - mapPx.y));
                float border = 1.0 - smoothstep(0.8, 2.0, borderDistance);
                mapColor = mix(mapColor, vec3(0.72, 0.82, 0.96), border * 0.82);
                result = mix(result, vec4(mapColor, 1.0), 0.94);
            }
        }
        gl_FragColor = result;
    }
`;

export class CloudScreenPass extends Pass {
    // Живые данные для GUI monitors.
    renderWidth = 0;
    renderHeight = 0;
    depthOk = false;
    cloudMs = 0;
    activeSteps = 72;
    activeScale = 0.5;
    activeMode: CloudFieldScreenMode = "source_world";
    stateEnabled = false;
    stateResolution = 0;
    stateWorldSize = 0;
    stateUpdates = 0;
    stateUpdateMs = 0;
    stateMemoryKiB = 0;
    stateObstacleCount = 0;
    externalStarsActive = false;
    cloudStarsActive = false;
    sceneDepthTexture: Texture | null = null;
    compositeLayerActive = false;
    compositeLayerMemoryMiB = 0;
    islandRequested = false;
    islandMaskAvailable = false;
    islandAvailable = false;
    islandActive = false;
    islandDepthCapSafe = false;
    upperCameraVisible = true;
    islandCameraVisible = false;
    cloudMarchCulled = false;

    private _cloudTarget: WebGLRenderTarget;
    private _cloudTargetCount = 1;
    private readonly _marchMaterial: ShaderMaterial;
    private _mrtMarchMaterial: ShaderMaterial | null = null;
    private _mrtMarchQuad: FullScreenQuad | null = null;
    private _experimentalMarchMaterial: ShaderMaterial | null = null;
    private _experimentalMarchQuad: FullScreenQuad | null = null;
    private _experimentalMrtMarchMaterial: ShaderMaterial | null = null;
    private _experimentalMrtMarchQuad: FullScreenQuad | null = null;
    private _volumeAppearanceMarchMaterial: ShaderMaterial | null = null;
    private _volumeAppearanceMarchQuad: FullScreenQuad | null = null;
    private _volumeAppearanceStateMarchMaterial: ShaderMaterial | null = null;
    private _volumeAppearanceStateMarchQuad: FullScreenQuad | null = null;
    private _volumeAppearanceMrtMarchMaterial: ShaderMaterial | null = null;
    private _volumeAppearanceMrtMarchQuad: FullScreenQuad | null = null;
    private _volumeAppearanceStateMrtMarchMaterial: ShaderMaterial | null = null;
    private _volumeAppearanceStateMrtMarchQuad: FullScreenQuad | null = null;
    private _volumeAppearanceActive = false;
    private _stateFieldActive = false;
    private _stateField: CloudFieldState | null = null;
    private _cloudCompositeLayerProvider: CloudCompositeLayerProvider | null = null;
    private readonly _compositeMaterial: ShaderMaterial;
    private readonly _marchQuad: FullScreenQuad;
    private readonly _compositeQuad: FullScreenQuad;
    private readonly _activeMarchResources: {
        material: ShaderMaterial | null;
        quad: FullScreenQuad | null;
    } = { material: null, quad: null };
    private readonly _noiseTexture: Texture;
    private readonly _ditherTexture: Texture;
    private readonly _windowCenter = new Vector2();
    private readonly _dataWindowCenterField = new Vector2();
    private readonly _heightTextureCenterWorld = new Vector3();
    private readonly _cameraDemand = new CloudFieldCameraDemand();
    private readonly _upperCameraDemandBounds = {
        minX: 0, minY: 0, minZ: 0,
        maxX: 0, maxY: 0, maxZ: 0,
        paddingXZ: 0, paddingY: 0,
    };
    private readonly _islandCameraDemandBounds = {
        minX: 0, minY: 0, minZ: 0,
        maxX: 0, maxY: 0, maxZ: 0,
        paddingXZ: 0, paddingY: 0,
    };
    private readonly _cameraDemandBounds: CloudFieldCameraDemandBounds = {
        upper: this._upperCameraDemandBounds,
        island: this._islandCameraDemandBounds,
    };
    private _worldField: CloudFieldWorldContext | null = null;
    private _skipCloudMarch = false;
    private _baseWidth = 1;
    private _baseHeight = 1;
    private _scale = 1;
    // Собственное время reference-режима: scale/pause не трогают world uTime.
    private _refTime = 0;
    private _lastSyncTime: number | null = null;
    private _lastCamera: Camera | null = null;
    private readonly _cameraWorldInverse = new Matrix4();
    private readonly _sunProjectedPoint = new Vector3();
    private readonly _sunViewDir = new Vector3();
    private readonly _stateHeroField = new Vector2();
    private readonly _previousStateHeroField = new Vector2();
    private readonly _stateHeroMotion = new Vector2();
    private _hasPreviousStateHero = false;
    private readonly _stateWindDirection = new Vector2(1, 0);
    private readonly _stateObstacles: CloudFieldStateObstacle[] = [];
    private readonly _islandFieldRootWorld = new Vector3();
    private readonly _islandObstacleFieldCenter = new Vector2();
    private readonly _islandObstacleSurfaceBounds: IslandFieldSurfaceBounds = {
        radiusX: 0,
        radiusZ: 0,
        top: 0,
        bottom: 0,
    };
    private readonly _islandObstacleProjection: CloudFieldIslandObstacleProjection = {
        fieldCenterX: 0,
        fieldCenterZ: 0,
        stateCenterX: 0,
        stateCenterZ: 0,
        stateHalfWorld: 0,
        rootWorldY: 0,
        verticalBottom: 0,
        verticalTop: 0,
        cellSize: 1,
        flowPadding: 0,
        surfaceBounds: this._islandObstacleSurfaceBounds,
    };
    private readonly _islandObstacleCandidateScratch: CloudFieldIslandObstacleCandidate = {
        centerX: 0,
        centerZ: 0,
        radiusX: 0,
        radiusZ: 0,
        axisX: 1,
        axisZ: 0,
        fade: 0,
        recordKey: "",
        tierPriority: 0,
        distanceSq: 0,
    };
    private readonly _islandObstacleCandidatePool: CloudFieldIslandObstacleCandidate[] =
        Array.from({ length: 8 }, () => ({
            centerX: 0,
            centerZ: 0,
            radiusX: 0,
            radiusZ: 0,
            axisX: 1,
            axisZ: 0,
            fade: 0,
            recordKey: "",
            tierPriority: 0,
            distanceSq: 0,
        }));
    private readonly _stateSyncInput: CloudFieldStateSyncInput = {
        config: null as unknown as CloudFieldStateSyncInput["config"],
        time: 0,
        centerField: this._windowCenter,
        worldSize: 1,
        windDirection: this._stateWindDirection,
        windSpeed: 0,
        windOffset: null,
        frequency: 0.032,
        coverage: 0.38,
        openSky: 0.58,
        seed: 7,
        islandObstacleSourceActive: false,
    };
    private readonly _cameraForwardWorld = new Vector3(0, 0, -1);
    private readonly _cameraForwardField = new Vector2(0, -1);
    private readonly _verticalBounds: CloudFieldVerticalBounds = {
        bottom: 0,
        top: 0,
        center: 0,
        halfHeight: 0,
    };
    private readonly _skyTimeEvaluation: CloudFieldSkyTimeEvaluation = {
        hour: 12,
        sun_elevation: 16,
        sun_azimuth: 122,
        sun_x: 0,
        sun_y: 1,
        sun_z: 0,
        day_factor: 1,
        twilight_factor: 0,
        night_factor: 0,
    };
    private _cameraHalfFov = Math.PI / 6;
    private _cloudsEnabled = true;
    private _debugMapRect = {
        x: 12,
        bottom: 76,
        size: 184,
        visible: true,
        centerFieldX: Number.NaN,
        centerFieldZ: Number.NaN,
        worldSize: 0,
    };

    constructor() {
        super();
        this.needsSwap = true;
        this.enabled = false;

        this._cloudTarget = new WebGLRenderTarget(1, 1, {
            minFilter: LinearFilter,
            magFilter: LinearFilter,
            format: RGBAFormat,
            depthBuffer: false,
            stencilBuffer: false,
        });
        this._noiseTexture = loadCloudNoiseTexture(CLOUD_SOURCE_NOISE_URL);
        this._ditherTexture = loadCloudNoiseTexture(CLOUD_SOURCE_DITHER_URL, true);

        this._marchMaterial = new ShaderMaterial({
            uniforms: {
                uDepth: { value: null },
                uNoiseTex: { value: this._noiseTexture },
                uDitherTex: { value: this._ditherTexture },
                uResolution: { value: new Vector2(1, 1) },
                uInvProj: { value: new Matrix4() },
                uCamWorld: { value: new Matrix4() },
                uCamPos: { value: new Vector3() },
                uIsOrtho: { value: 0 },
                uFieldOffset: { value: new Vector2() },
                uWindowCenter: { value: new Vector2() },
                uChunkSize: { value: 1 },
                uWindowChunks: { value: 9 },
                uCenterChunks: { value: 3 },
                uEdgeFadeChunks: { value: 2.5 },
                uTime: { value: 0 },
                uMode: { value: 0 },
                uBottom: { value: 0 },
                uTop: { value: 1 },
                uHeightSoftness: { value: 0.42 },
                uSteps: { value: 150 },
                uQuality: { value: 1 },
                uFrequency: { value: 0.02 },
                uCoverage: { value: 0.38 },
                uOpenSky: { value: 0.54 },
                uSoftness: { value: 0.2 },
                uWarp: { value: 0.8 },
                uDetail: { value: 0.6 },
                uDensityModel: { value: 0 },
                uLodChunks: { value: 24 },
                uWind: { value: 0.25 },
                uWindOffset: { value: new Vector2() },
                uUseWindOffset: { value: 0 },
                uOpacity: { value: 1 },
                uLightK: { value: 1.6 },
                uShadowK: { value: 0.45 },
                uFog: { value: 0.35 },
                uFar: { value: 90 },
                uDepthBias: { value: 0.05 },
                uDitherStrength: { value: 0.35 },
                uDebugView: { value: 0 },
                // Stable shader игнорирует эти uniforms. State Field material
                // разделяет тот же uniform-object и создаётся лениво.
                uStateTexture: { value: null },
                uStateCenter: { value: new Vector2() },
                uStateWorldSize: { value: 1 },
                uStateEdgeFeather: { value: 4 / 256 },
                uStateDebugView: { value: 0 },
                uMood: { value: 0.58 },
                uExposure: { value: 1 },
                uWindDir: { value: new Vector2(0.8387, -0.5446) },
                uRefMouse: { value: new Vector2(0, 0.58) },
                uRefTime: { value: 0 },
                uFogColor: { value: new Color("#8fb0d8") },
                uSunDir: { value: new Vector3(-0.45, 0.28, 0.72).normalize() },
                uSunGlow: { value: 1 },
                uSunFlare: { value: 0.85 },
                uSkyNightMix: { value: 0 },
                uColorResponse: { value: 0 },
                uVolumeAppearanceEnabled: { value: 0 },
                uVolumeNightMix: { value: 0 },
                uVolumeUndersideLift: { value: 0.3 },
                uVolumeUndersideDensity: { value: 0.82 },
                uTexture_height: { value: null },
                uTexture_size: { value: 0 },
                uTexture_px: { value: 0 },
                uTexture_offset: { value: new Vector2() },
                uTexture_ring_offset: { value: new Vector2() },
                uTexture_window_chunks: { value: 1 },
                uTexture_chunk_resolution: { value: 1 },
                uDpos: { value: new Vector3() },
                amplitude: { value: 0 },
                frequency: { value: 0 },
                ...createWorldFieldAnalyticHeightUniforms(),
                uGroundHeightMaskEnabled: { value: 0 },
                uGroundHeightMaskMode: { value: 1 },
                uGroundHeightMaskMin: { value: -0.1 },
                uGroundHeightMaskMax: { value: 0.1 },
                uGroundHeightMaskInvert: { value: 0 },
                uGroundHeightMaskStrength: { value: 1 },
                uGroundHeightMaskCutoff: { value: 0.5 },
                uGroundHeightMaskSoftness: { value: 0.08 },
                uIslandEnabled: { value: 0 },
                uIslandMode: { value: 0 },
                uIslandShapeVariant: { value: 0 },
                uIslandDepth: { value: 8 },
                uIslandSurfaceGap: { value: 0.2 },
                uIslandHaze: { value: 0.1 },
                uIslandDensity: { value: 0.8 },
                uIslandEdgeSoftness: { value: 0.2 },
                uIslandDetail: { value: 0.65 },
                uIslandUndersideTaper: { value: 0.72 },
                uIslandSurfaceMin: { value: 0 },
                uIslandSurfaceMax: { value: 0 },
                uSunScreen: { value: new Vector2(999, 999) },
                uSunVisible: { value: 0 },
                uColorLow: { value: new Color() },
                uColorMid: { value: new Color() },
                uColorHigh: { value: new Color() },
                uVolumeDayLow: { value: new Color("#526baf") },
                uVolumeDayMid: { value: new Color("#eef5ff") },
                uVolumeDayHigh: { value: new Color("#ffc77e") },
                uVolumeNightLow: { value: new Color("#25395f") },
                uVolumeNightMid: { value: new Color("#6f8fbd") },
                uVolumeNightHigh: { value: new Color("#c4d8f2") },
                uCompositeLayerDepth: { value: null },
                uCompositeLayerTexelSize: { value: new Vector2(1, 1) },
                uCompositeLayerDepthDilate: { value: 1 },
                uCompositeLayerDepthBias: { value: 0 },
            },
            vertexShader: MARCH_VERTEX,
            fragmentShader: MARCH_FRAGMENT,
            blending: NoBlending,
            depthTest: false,
            depthWrite: false,
        });
        this._marchMaterial.name = "CloudScreenPass:StableMarch";

        this._compositeMaterial = new ShaderMaterial({
            uniforms: {
                tScene: { value: null },
                tCloud: { value: null },
                tCloudFront: { value: null },
                tDepth: { value: null },
                tState: { value: null },
                tCompositeLayerColor: { value: null },
                tCompositeLayerDepth: { value: null },
                uCloudTexelSize: { value: new Vector2(1, 1) },
                uCompositeLayerTexelSize: { value: new Vector2(1, 1) },
                uHasCloud: { value: 0 },
                uHasDepth: { value: 0 },
                uHasState: { value: 0 },
                uHasCompositeLayer: { value: 0 },
                uCompositeLayerOcclusionStrength: { value: 1 },
                uCompositeLayerDepthDilate: { value: 0 },
                uCompositeLayerDepthBias: { value: 0 },
                uDebugView: { value: 0 },
                uMapEnabled: { value: 0 },
                uMapSizePx: { value: 184 },
                uMapOriginPx: { value: new Vector2(12, 76) },
                uOutputResolution: { value: new Vector2(1, 1) },
                uStateWorldSize: { value: 1 },
                uMapStateUvCenter: { value: new Vector2(0.5, 0.5) },
                uMapStateUvScale: { value: 1 },
                uCameraStateUv: { value: new Vector2(0.5, 0.5) },
                uHeroStateUv: { value: new Vector2(0.5, 0.5) },
                uCameraForwardField: { value: new Vector2(0, -1) },
                uHeroMotionField: { value: new Vector2() },
                uMapWindDirection: { value: new Vector2(1, 0) },
                uCameraHalfFov: { value: Math.PI / 6 },
                uMapFar: { value: 120 },
                uSkyEnabled: { value: 0 },
                uSkyBackgroundEnabled: { value: 0 },
                uSkyNightBackgroundEnabled: { value: 1 },
                uSkyBackgroundMix: { value: 0 },
                uSkyPreserveSceneEmission: { value: 0 },
                uSceneBaseColor: { value: new Color("#8fb0d8") },
                uSkyTime: { value: 0 },
                uSkyInvProj: { value: new Matrix4() },
                uSkyCamWorld: { value: new Matrix4() },
                uSkyIsOrtho: { value: 0 },
                uSkyDayFactor: { value: 1 },
                uSkyTwilightFactor: { value: 0 },
                uSkyNightFactor: { value: 0 },
                uSkyDayZenith: { value: new Color("#4778bd") },
                uSkyDayHorizon: { value: new Color("#c7d7ef") },
                uSkySunsetColor: { value: new Color("#f58a68") },
                uSkySunsetStrength: { value: 0.24 },
                uSkyNightZenith: { value: new Color("#030817") },
                uSkyNightHorizon: { value: new Color("#132442") },
                uSkyStarsEnabled: { value: 0 },
                uSkyStarsIntensity: { value: 0.85 },
                uSkyStarsDensity: { value: 0.45 },
                uSkyStarsTwinkle: { value: 0.28 },
                uSkyStarsScale: { value: 0.7 },
                uSkySunDir: { value: new Vector3(-0.45, 0.28, 0.72).normalize() },
                uSkySunEnabled: { value: 0 },
                uSkySunIntensity: { value: 1 },
                uSkySunSize: { value: 1 },
                uSkySunGlow: { value: 0.42 },
                uSkySunDayColor: { value: new Color("#fff1c4") },
                uSkySunTwilightColor: { value: new Color("#f58a68") },
                uSkyAuroraEnabled: { value: 0 },
                uSkyAuroraIntensity: { value: 0.85 },
                uSkyAuroraSpeed: { value: 0.06 },
                uSkyAuroraScale: { value: 1 },
                uSkyAuroraSteps: { value: 2 },
                uSkyAuroraColorA: { value: new Color("#48f0a5") },
                uSkyAuroraColorB: { value: new Color("#735cff") },
            },
            vertexShader: COMPOSITE_VERTEX,
            fragmentShader: COMPOSITE_FRAGMENT,
            extensions: { fragDepth: true } as any,
            blending: NoBlending,
            depthTest: true,
            depthFunc: AlwaysDepth,
            depthWrite: true,
        });
        this._compositeMaterial.name = "CloudScreenPass:CompositeAndDebugMap";

        this._marchQuad = new FullScreenQuad(this._marchMaterial);
        this._compositeQuad = new FullScreenQuad(this._compositeMaterial);
    }

    setSkyBoxEmissionComposition(enabled: boolean) {
        this.externalStarsActive = enabled;
        this._compositeMaterial.uniforms.uSkyPreserveSceneEmission.value = enabled ? 1 : 0;
    }

    setIslandDepthCapSafe(safe: boolean) {
        this.islandDepthCapSafe = safe === true;
    }

    setCloudCompositeLayerProvider(provider: CloudCompositeLayerProvider | null) {
        this._cloudCompositeLayerProvider = provider;
        if (provider) return;
        this.compositeLayerActive = false;
        this.compositeLayerMemoryMiB = 0;
        this._clearCompositeLayerUniforms();
        this._ensureCloudTargetCount(1);
    }

    setSize(width: number, height: number) {
        this._baseWidth = Math.max(1, Math.floor(width));
        this._baseHeight = Math.max(1, Math.floor(height));
        this._applyCloudTargetSize();
    }

    // Камера кадра: матрицы для реконструкции world ray из пикселя.
    syncCamera(camera: Camera) {
        this._lastCamera = camera;
        camera.updateMatrixWorld();
        this._cameraWorldInverse.copy(camera.matrixWorld).invert();
        const u = this._marchMaterial.uniforms;
        (u.uInvProj.value as Matrix4).copy((camera as any).projectionMatrixInverse);
        (u.uCamWorld.value as Matrix4).copy(camera.matrixWorld);
        (u.uCamPos.value as Vector3).setFromMatrixPosition(camera.matrixWorld);
        u.uIsOrtho.value = camera.type === "OrthographicCamera" ? 1 : 0;
        const compositeUniforms = this._compositeMaterial.uniforms;
        (compositeUniforms.uSkyInvProj.value as Matrix4).copy((camera as any).projectionMatrixInverse);
        (compositeUniforms.uSkyCamWorld.value as Matrix4).copy(camera.matrixWorld);
        compositeUniforms.uSkyIsOrtho.value = camera.type === "OrthographicCamera" ? 1 : 0;
        camera.getWorldDirection(this._cameraForwardWorld);
        this._cameraForwardField.set(this._cameraForwardWorld.x, this._cameraForwardWorld.z);
        if (this._cameraForwardField.lengthSq() < 0.000001) {
            this._cameraForwardField.set(0, -1);
        } else {
            this._cameraForwardField.normalize();
        }
        const perspective = camera as any;
        const verticalFov = Number.isFinite(Number(perspective.fov))
            ? Number(perspective.fov) * Math.PI / 180
            : Math.PI / 3;
        const aspect = Math.max(0.01, Number(perspective.aspect) || this._baseWidth / Math.max(1, this._baseHeight));
        this._cameraHalfFov = Math.atan(Math.tan(verticalFov * 0.5) * aspect);
    }

    setDebugMapRect(rect: {
        x: number;
        bottom: number;
        size: number;
        visible?: boolean;
        centerFieldX?: number;
        centerFieldZ?: number;
        worldSize?: number;
    } | null) {
        if (!rect) {
            this._debugMapRect.visible = false;
            return;
        }
        this._debugMapRect.x = rect.x;
        this._debugMapRect.bottom = rect.bottom;
        this._debugMapRect.size = rect.size;
        this._debugMapRect.visible = rect.visible !== false;
        this._debugMapRect.centerFieldX = Number(rect.centerFieldX);
        this._debugMapRect.centerFieldZ = Number(rect.centerFieldZ);
        this._debugMapRect.worldSize = Math.max(0, Number(rect.worldSize) || 0);
    }

    // Художественные uniforms + привязка к field-space; вызывается CloudField-ом каждый кадр.
    syncFromField(
        config: CloudFieldConfig,
        worldField: CloudFieldWorldContext,
        time: number,
        fogColor: string,
        fieldShift: Vector3,
        heroWorldPosition: Vector3 | null = null,
        windOverride: CloudScreenWindOverride | null = null,
        islandField: IslandField | null = null,
    ) {
        this.activeScale = config.screen_scale;
        this.activeSteps = config.screen_steps;
        this.activeMode = config.screen_mode;
        this.enabled = config.enabled && config.screen_enabled;
        this._cloudsEnabled = config.screen_clouds_enabled;
        const u = this._marchMaterial.uniforms;
        const volumeAppearance = config.volume_appearance;
        const islandClouds = config.island_clouds;
        const volumeAppearanceExperimental = this.enabled
            && config.screen_mode === "source_world"
            && volumeAppearance.experimental_enabled;
        this.islandRequested = volumeAppearanceExperimental
            && this._cloudsEnabled
            && islandClouds.experimental_enabled
            && islandClouds.mode !== "upper_only";
        if (this._worldField && this._worldField !== worldField) {
            this._worldField.setSurfaceTextureDemand("cloud_field_islands", false);
        }
        this._worldField = worldField;
        const heightSourceEnabled = worldField.chunkConfig.enabled;
        const heightSourceWindowReady = heightSourceEnabled
            && worldField.activeChunks.size > 0;
        worldField.setSurfaceTextureDemand(
            "cloud_field_islands",
            this.islandRequested && heightSourceEnabled,
        );
        this.islandMaskAvailable = heightSourceWindowReady
            && (islandClouds.distribution_source !== "world_height_mask"
                || worldField.isGroundHeightMaskEnabled());
        // Morph visibility/material only affects visual depth occlusion. The
        // production height source is independently owned by WorldField.
        this.islandAvailable = this.islandMaskAvailable;
        this.islandActive = this.islandRequested && this.islandAvailable;
        // A requested but unavailable Island still needs the Island-aware
        // shader so Island-only resolves to an explicit empty layer instead of
        // silently falling back to the stable upper slab.
        const experimentalVolumeVariant = volumeAppearanceExperimental || this.islandRequested;
        if (this._volumeAppearanceActive && !experimentalVolumeVariant) {
            this._disposeVolumeAppearanceMarchResources();
        }
        this._volumeAppearanceActive = experimentalVolumeVariant;
        u.uVolumeAppearanceEnabled.value = experimentalVolumeVariant ? 1 : 0;
        u.uIslandEnabled.value = this.islandActive ? 1 : 0;
        const chunkSize = Math.max(0.25, Number(worldField.chunkConfig.chunkSize) || 1);
        const cameraPos = u.uCamPos.value as Vector3;
        worldField.worldToFieldXZ(cameraPos.x, cameraPos.z, this._windowCenter);
        this._stateFieldActive = this.enabled
            && config.screen_mode === "source_world"
            && config.state_field.enabled;
        if (!this._stateFieldActive) {
            this._disposeStateFieldResources();
        }
        if (!this.enabled) {
            this.depthOk = false;
            this.cloudMs = 0;
            this.cloudStarsActive = false;
            this._lastSyncTime = null;
            this._disposeStateFieldResources();
            u.uTexture_height.value = null;
            this._skipCloudMarch = false;
            this.cloudMarchCulled = false;
            return;
        }

        if (this._scale !== config.screen_scale) {
            this._scale = config.screen_scale;
            this._applyCloudTargetSize();
        }

        // Stable OFF does not bind the height texture. Island owns only mask
        // shaping; the source texture itself remains the shared WorldField data.
        if (this.islandActive) {
            worldField.bindMaterialUniforms(this._marchMaterial);
            if (islandClouds.distribution_source === "cloud_height") {
                u.uGroundHeightMaskEnabled.value = 1;
                u.uGroundHeightMaskMode.value = 1;
                u.uGroundHeightMaskMin.value = islandClouds.height_min;
                u.uGroundHeightMaskMax.value = islandClouds.height_max;
                u.uGroundHeightMaskInvert.value = islandClouds.height_invert ? 1 : 0;
                u.uGroundHeightMaskStrength.value = 1;
                u.uGroundHeightMaskCutoff.value = islandClouds.height_cutoff;
                u.uGroundHeightMaskSoftness.value = islandClouds.height_softness;
            } else if (islandClouds.distribution_source === "full_surface") {
                u.uGroundHeightMaskEnabled.value = 0;
            }
        } else {
            u.uTexture_height.value = null;
            u.uGroundHeightMaskEnabled.value = 0;
        }
        // field = world - origin - shift: паттерн прибит к field-space и едет вместе с миром.
        (u.uFieldOffset.value as Vector2).set(
            worldField.origin.x + fieldShift.x,
            worldField.origin.z + fieldShift.z,
        );
        (u.uWindowCenter.value as Vector2).copy(this._windowCenter);
        u.uChunkSize.value = chunkSize;
        u.uWindowChunks.value = config.chunk_window;
        u.uCenterChunks.value = config.center_chunk_window;
        u.uEdgeFadeChunks.value = config.edge_fade_chunks;
        u.uTime.value = time;
        const refDelta = this._lastSyncTime === null ? 0 : Math.max(0, time - this._lastSyncTime);
        this._lastSyncTime = time;
        if (!config.ref_pause) {
            this._refTime += refDelta * config.ref_time_scale;
        }
        u.uRefTime.value = this._refTime;
        (u.uRefMouse.value as Vector2).set(config.ref_mouse_x, config.ref_mouse_y);
        u.uMode.value = config.screen_mode === "source_reference" ? 4 : 5;
        // The cloud volume is world-anchored. Following camera.y made the slab
        // run away from the Hero, so entering a cloud was mathematically
        // impossible. clearance=0 restores the original terrain overlap/haze;
        // a positive value is an explicit elevated-layer mode.
        const verticalBounds = resolveCloudFieldVerticalBounds(
            config,
            worldField.origin.y,
            worldField.amplitude,
            this._verticalBounds,
        );
        u.uBottom.value = verticalBounds.bottom;
        u.uTop.value = verticalBounds.top;
        u.uHeightSoftness.value = config.screen_height_softness;
        u.uSteps.value = config.screen_steps;
        u.uQuality.value = config.screen_quality === "low" ? 0 : config.screen_quality === "high" ? 2 : 1;
        u.uFrequency.value = Math.max(0.0001, config.frequency);
        u.uCoverage.value = config.coverage;
        u.uOpenSky.value = config.screen_open_sky;
        u.uSoftness.value = config.softness;
        u.uWarp.value = config.screen_warp;
        u.uDetail.value = config.screen_detail;
        u.uDensityModel.value = config.screen_density_model === "signed_lod" ? 1 : 0;
        u.uLodChunks.value = config.screen_lod_chunks;
        const windSpeed = Math.max(0, Number(windOverride?.speed ?? config.screen_wind) || 0);
        const windDirectionToDeg = Number.isFinite(windOverride?.directionToDeg)
            ? Number(windOverride?.directionToDeg)
            : config.screen_wind_dir;
        u.uWind.value = windSpeed;
        if (windOverride?.offset) {
            (u.uWindOffset.value as Vector2).copy(windOverride.offset);
            u.uUseWindOffset.value = 1;
        } else {
            (u.uWindOffset.value as Vector2).set(0, 0);
            u.uUseWindOffset.value = 0;
        }
        u.uOpacity.value = config.screen_opacity;
        u.uLightK.value = config.screen_light;
        u.uShadowK.value = config.screen_shadow;
        u.uFog.value = config.screen_fog;
        u.uFar.value = Math.max(chunkSize * 2, config.screen_far_chunks * chunkSize);
        u.uDepthBias.value = config.screen_depth_bias;
        u.uDitherStrength.value = config.screen_dither_strength;
        u.uMood.value = config.screen_mood;
        u.uExposure.value = config.screen_exposure;
        const windRad = (windDirectionToDeg * Math.PI) / 180;
        this._stateWindDirection.set(Math.cos(windRad), Math.sin(windRad));
        (u.uWindDir.value as Vector2).copy(this._stateWindDirection);
        const skyTime = evaluateCloudFieldSkyTime(
            config.sky_time,
            config.screen_sun_elevation,
            config.screen_sun_azimuth,
            this._skyTimeEvaluation,
        );
        const sunDir = u.uSunDir.value as Vector3;
        sunDir.set(skyTime.sun_x, skyTime.sun_y, skyTime.sun_z).normalize();
        const camera = this._lastCamera;
        const sunScreen = u.uSunScreen.value as Vector2;
        let sunInCamera = false;
        if (camera) {
            this._sunProjectedPoint.copy(u.uCamPos.value as Vector3).add(sunDir).project(camera);
            const aspect = this._baseHeight > 0 ? this._baseWidth / this._baseHeight : 1;
            sunScreen.set(this._sunProjectedPoint.x * 0.5 * aspect, this._sunProjectedPoint.y * 0.5);
            this._sunViewDir.copy(sunDir).transformDirection(this._cameraWorldInverse);
            const inFront = this._sunViewDir.z < -0.001;
            const inExtendedViewport = camera.type === "OrthographicCamera"
                || (Math.abs(this._sunProjectedPoint.x) < 1.45 && Math.abs(this._sunProjectedPoint.y) < 1.45);
            sunInCamera = inFront && inExtendedViewport;
            u.uSunVisible.value = sunInCamera ? 1 : 0;
        } else {
            sunScreen.set(999, 999);
            u.uSunVisible.value = 0;
        }
        const compositeUniforms = this._compositeMaterial.uniforms;
        compositeUniforms.uMapEnabled.value = this._stateFieldActive
            && config.state_field.debug_map_enabled
            && this._debugMapRect.visible ? 1 : 0;
        compositeUniforms.uMapSizePx.value = this._debugMapRect.size || config.state_field.debug_map_size;
        (compositeUniforms.uMapOriginPx.value as Vector2).set(
            this._debugMapRect.x,
            this._debugMapRect.bottom,
        );
        (compositeUniforms.uCameraForwardField.value as Vector2).copy(this._cameraForwardField);
        (compositeUniforms.uMapWindDirection.value as Vector2).copy(this._stateWindDirection);
        compositeUniforms.uCameraHalfFov.value = this._cameraHalfFov;
        compositeUniforms.uMapFar.value = Math.max(chunkSize * 2, config.screen_far_chunks * chunkSize);
        const skyExperimental = config.screen_mode === "source_world"
            && config.sky.experimental_enabled;
        const nightMix = config.sky.transition_mode === "manual"
            ? config.sky.day_night_mix
            : skyTime.night_factor;
        const twilightMix = config.sky.transition_mode === "manual"
            ? 1 - Math.abs(nightMix * 2 - 1)
            : skyTime.twilight_factor;
        u.uSkyNightMix.value = skyExperimental ? nightMix : 0;
        (u.uVolumeDayLow.value as Color).set(config.appearance.day.shadow);
        (u.uVolumeDayMid.value as Color).set(config.appearance.day.body);
        (u.uVolumeDayHigh.value as Color).set(config.appearance.day.light);
        (u.uVolumeNightLow.value as Color).set(config.appearance.night.shadow);
        (u.uVolumeNightMid.value as Color).set(config.appearance.night.body);
        (u.uVolumeNightHigh.value as Color).set(config.appearance.night.light);
        if (experimentalVolumeVariant) {
            u.uVolumeNightMix.value = skyExperimental ? nightMix : 0;
            u.uVolumeUndersideLift.value = volumeAppearance.underside_lift;
            u.uVolumeUndersideDensity.value = volumeAppearance.underside_density;
        }
        u.uIslandDepth.value = islandClouds.depth;
        u.uIslandSurfaceGap.value = islandClouds.surface_gap;
        u.uIslandHaze.value = islandClouds.haze;
        u.uIslandDensity.value = islandClouds.density;
        u.uIslandEdgeSoftness.value = islandClouds.edge_softness;
        u.uIslandDetail.value = islandClouds.detail;
        u.uIslandShapeVariant.value = islandClouds.shape_variant === "tapered_v2" ? 1 : 0;
        u.uIslandUndersideTaper.value = islandClouds.underside_taper;
        const surfaceFallback = worldField.origin.y;
        const surfaceMin = Number(worldField.chunkDebug.surfaceMin);
        const surfaceMax = Number(worldField.chunkDebug.surfaceMax);
        u.uIslandSurfaceMin.value = Number.isFinite(surfaceMin) ? surfaceMin : surfaceFallback;
        u.uIslandSurfaceMax.value = Number.isFinite(surfaceMax) ? surfaceMax : surfaceFallback;
        this._syncCameraVolumeDemand(
            config,
            worldField,
            time,
            cameraPos,
            verticalBounds,
            chunkSize,
            Number(u.uIslandSurfaceMin.value),
            Number(u.uIslandSurfaceMax.value),
            volumeAppearanceExperimental,
        );
        u.uColorResponse.value = config.appearance.color_response === "true_palette" ? 1 : 0;
        if (experimentalVolumeVariant) {
            u.uLightK.value = config.screen_light;
            u.uExposure.value = config.screen_exposure;
        } else {
            u.uLightK.value = config.screen_light * (skyExperimental ? 1 - nightMix * 0.72 : 1);
            u.uExposure.value = config.screen_exposure * (skyExperimental ? 1 - nightMix * 0.45 : 1);
        }
        compositeUniforms.uSkyEnabled.value = skyExperimental ? 1 : 0;
        compositeUniforms.uSkyBackgroundEnabled.value = skyExperimental && config.sky.enabled ? 1 : 0;
        compositeUniforms.uSkyNightBackgroundEnabled.value = config.sky.night_background_enabled ? 1 : 0;
        compositeUniforms.uSkyBackgroundMix.value = config.sky.background_mix;
        compositeUniforms.uSkyTime.value = time;
        compositeUniforms.uSkyDayFactor.value = 1 - nightMix;
        compositeUniforms.uSkyTwilightFactor.value = twilightMix;
        compositeUniforms.uSkyNightFactor.value = nightMix;
        (compositeUniforms.uSkyDayZenith.value as Color).set(config.sky.day_zenith);
        (compositeUniforms.uSkyDayHorizon.value as Color).set(config.sky.day_horizon);
        (compositeUniforms.uSkySunsetColor.value as Color).set(config.sky.sunset_color);
        compositeUniforms.uSkySunsetStrength.value = config.sky.sunset_strength;
        (compositeUniforms.uSkyNightZenith.value as Color).set(config.sky.night_zenith);
        (compositeUniforms.uSkyNightHorizon.value as Color).set(config.sky.night_horizon);
        this.cloudStarsActive = skyExperimental
            && config.sky.stars_enabled
            && nightMix > 0.001
            && !this.externalStarsActive;
        compositeUniforms.uSkyStarsEnabled.value = this.cloudStarsActive ? 1 : 0;
        compositeUniforms.uSkyStarsIntensity.value = config.sky.stars_intensity;
        compositeUniforms.uSkyStarsDensity.value = config.sky.stars_density;
        compositeUniforms.uSkyStarsTwinkle.value = config.sky.stars_twinkle;
        compositeUniforms.uSkyStarsScale.value = config.sky.stars_scale;
        (compositeUniforms.uSkySunDir.value as Vector3).copy(sunDir);
        compositeUniforms.uSkySunEnabled.value = skyExperimental
            && config.sky.sun_enabled
            && skyTime.sun_y > -0.065
            && nightMix < 0.999
            && sunInCamera ? 1 : 0;
        compositeUniforms.uSkySunIntensity.value = config.sky.sun_intensity;
        compositeUniforms.uSkySunSize.value = config.sky.sun_size;
        compositeUniforms.uSkySunGlow.value = config.sky.sun_glow;
        (compositeUniforms.uSkySunDayColor.value as Color).set(config.appearance.sun_day_color);
        (compositeUniforms.uSkySunTwilightColor.value as Color).set(config.appearance.sun_twilight_color);
        compositeUniforms.uSkyAuroraEnabled.value = skyExperimental
            && config.sky.aurora_enabled
            && nightMix > 0.001 ? 1 : 0;
        compositeUniforms.uSkyAuroraIntensity.value = config.sky.aurora_intensity;
        compositeUniforms.uSkyAuroraSpeed.value = config.sky.aurora_speed;
        compositeUniforms.uSkyAuroraScale.value = config.sky.aurora_scale;
        compositeUniforms.uSkyAuroraSteps.value = config.sky.aurora_quality === "low"
            ? 1
            : config.sky.aurora_quality === "high"
                ? 3
                : 2;
        (compositeUniforms.uSkyAuroraColorA.value as Color).set(config.sky.aurora_color_a);
        (compositeUniforms.uSkyAuroraColorB.value as Color).set(config.sky.aurora_color_b);
        if (this._stateFieldActive) {
            const stateField = this._ensureStateField();
            if (heroWorldPosition) {
                worldField.worldToFieldPosition(heroWorldPosition, this._stateHeroField);
                if (this._hasPreviousStateHero) {
                    this._stateHeroMotion.subVectors(this._stateHeroField, this._previousStateHeroField);
                    if (this._stateHeroMotion.lengthSq() > 0.000004) {
                        this._stateHeroMotion.normalize();
                    } else {
                        this._stateHeroMotion.set(0, 0);
                    }
                } else {
                    this._stateHeroMotion.set(0, 0);
                    this._hasPreviousStateHero = true;
                }
                this._previousStateHeroField.copy(this._stateHeroField);
            } else {
                this._stateHeroField.copy(this._windowCenter);
                this._stateHeroMotion.set(0, 0);
                this._hasPreviousStateHero = false;
            }
            // Storage следует за активной render-камерой. Hero используется только
            // как дешёвый marker debug-map и никак не меняет cloud density.
            const stateCenter = this._windowCenter;
            const marchFar = Math.max(chunkSize * 2, config.screen_far_chunks * chunkSize);
            const stateGuard = Math.max(chunkSize * 2, marchFar * 0.12);
            const stateWorldSize = Math.max(chunkSize * 3, (marchFar + stateGuard) * 2);
            const stateSyncInput = this._stateSyncInput;
            stateSyncInput.config = config.state_field;
            stateSyncInput.time = time;
            stateSyncInput.centerField = stateCenter;
            stateSyncInput.worldSize = stateWorldSize;
            stateSyncInput.windDirection = this._stateWindDirection;
            stateSyncInput.windSpeed = windSpeed;
            stateSyncInput.windOffset = windOverride?.offset ?? null;
            stateSyncInput.frequency = config.frequency;
            stateSyncInput.coverage = config.coverage;
            stateSyncInput.openSky = config.screen_open_sky;
            stateSyncInput.seed = config.seed;
            stateSyncInput.islandObstacleSourceActive =
                config.state_field.island_obstacles_enabled
                && config.state_field.island_obstacle_strength > 0
                && islandField?.config.enabled === true;
            stateSyncInput.obstacles = this._collectStateIslandObstacles(
                islandField,
                stateCenter,
                stateWorldSize,
                config,
            );
            stateField.sync(stateSyncInput);
            (u.uStateCenter.value as Vector2).copy(stateCenter);
            u.uStateWorldSize.value = stateWorldSize;
            u.uStateEdgeFeather.value = 4 / Math.max(1, config.state_field.resolution);
            u.uStateDebugView.value = config.state_field.debug_view === "coverage"
                ? 1
                : config.state_field.debug_view === "cloud_type"
                    ? 2
                    : config.state_field.debug_view === "obstacles"
                        ? 3
                    : 0;
            const mapCenterX = Number.isFinite(this._debugMapRect.centerFieldX)
                ? this._debugMapRect.centerFieldX
                : stateCenter.x;
            const mapCenterZ = Number.isFinite(this._debugMapRect.centerFieldZ)
                ? this._debugMapRect.centerFieldZ
                : stateCenter.y;
            const mapWorldSize = this._debugMapRect.worldSize > 0
                ? this._debugMapRect.worldSize
                : stateWorldSize;
            compositeUniforms.uStateWorldSize.value = mapWorldSize;
            (compositeUniforms.uMapStateUvCenter.value as Vector2).set(
                (mapCenterX - stateCenter.x) / stateWorldSize + 0.5,
                (mapCenterZ - stateCenter.y) / stateWorldSize + 0.5,
            );
            compositeUniforms.uMapStateUvScale.value = mapWorldSize / stateWorldSize;
            (compositeUniforms.uCameraStateUv.value as Vector2).set(
                (stateCenter.x - mapCenterX) / mapWorldSize + 0.5,
                (stateCenter.y - mapCenterZ) / mapWorldSize + 0.5,
            );
            (compositeUniforms.uHeroStateUv.value as Vector2).set(
                (this._stateHeroField.x - mapCenterX) / mapWorldSize + 0.5,
                (this._stateHeroField.y - mapCenterZ) / mapWorldSize + 0.5,
            );
            (compositeUniforms.uHeroMotionField.value as Vector2).copy(this._stateHeroMotion);
            this.stateEnabled = true;
            this.stateWorldSize = stateWorldSize;
            this.stateObstacleCount = stateSyncInput.obstacles.length;
        } else {
            this._hasPreviousStateHero = false;
            this._stateHeroMotion.set(0, 0);
            this.stateObstacleCount = 0;
        }
        const sunDayK = skyExperimental ? 1 - nightMix : 1;
        u.uSunGlow.value = config.screen_sun_glow * sunDayK;
        u.uSunFlare.value = config.screen_sun_flare * sunDayK;
        u.uDebugView.value = config.screen_debug_view === "cloud_only"
            ? 1
            : config.screen_debug_view === "depth"
                ? 2
                : config.screen_debug_view === "density"
                    ? 3
                    : 0;
        (u.uFogColor.value as Color).set(fogColor);
        (compositeUniforms.uSceneBaseColor.value as Color).set(fogColor);
        const stableNightMix = skyExperimental ? nightMix : 0;
        (u.uColorLow.value as Color)
            .set(config.appearance.day.shadow)
            .lerp(u.uVolumeNightLow.value as Color, stableNightMix);
        (u.uColorMid.value as Color)
            .set(config.appearance.day.body)
            .lerp(u.uVolumeNightMid.value as Color, stableNightMix);
        (u.uColorHigh.value as Color)
            .set(config.appearance.day.light)
            .lerp(u.uVolumeNightHigh.value as Color, stableNightMix);
        this._compositeMaterial.uniforms.uDebugView.value = u.uDebugView.value;
    }

    private _syncCameraVolumeDemand(
        config: CloudFieldConfig,
        worldField: CloudFieldWorldContext,
        time: number,
        cameraPos: Vector3,
        verticalBounds: CloudFieldVerticalBounds,
        chunkSize: number,
        surfaceMin: number,
        surfaceMax: number,
        experimental: boolean,
    ) {
        const u = this._marchMaterial.uniforms;
        if (!experimental || !this._cloudsEnabled) {
            this._cameraDemandBounds.upper = null;
            this._cameraDemandBounds.island = null;
            this._cameraDemand.syncBounds(this._cameraDemandBounds);
            this.upperCameraVisible = this.enabled && this._cloudsEnabled;
            this.islandCameraVisible = false;
            this._skipCloudMarch = false;
            this.cloudMarchCulled = false;
            u.uIslandMode.value = 0;
            u.uIslandEnabled.value = 0;
            return;
        }

        // Island's own safety gate is also its fallback switch. Turning the
        // experiment OFF must restore Upper even if the saved mode was
        // `island_only`; an enabled but unavailable Island-only request stays
        // explicitly empty so the diagnostics remain truthful.
        const wantsUpper = shouldRenderCloudFieldUpperLayer(
            config.island_clouds.experimental_enabled,
            config.island_clouds.mode,
        );
        const wantsIsland = this.islandActive && config.island_clouds.mode !== "upper_only";
        const marchFar = Math.max(chunkSize * 2, config.screen_far_chunks * chunkSize);
        const upperHalfXZ = Math.max(
            chunkSize,
            Math.min(marchFar, config.chunk_window * chunkSize * 0.5),
        );
        const upperSoft = Math.max(0.05, verticalBounds.top - verticalBounds.bottom)
            * (0.08 + (0.48 - 0.08) * Math.min(1, Math.max(0, config.screen_height_softness)));
        const upper = this._upperCameraDemandBounds;
        upper.minX = cameraPos.x - upperHalfXZ;
        upper.maxX = cameraPos.x + upperHalfXZ;
        upper.minZ = cameraPos.z - upperHalfXZ;
        upper.maxZ = cameraPos.z + upperHalfXZ;
        upper.minY = verticalBounds.bottom - upperSoft;
        upper.maxY = verticalBounds.top + upperSoft;
        upper.paddingXZ = chunkSize;
        upper.paddingY = upperSoft * 0.25;
        this._cameraDemandBounds.upper = wantsUpper ? upper : null;

        const island = this._islandCameraDemandBounds;
        if (wantsIsland) {
            const dataWindowReady = worldField.activeChunks.size > 0;
            const textureWindowReady = !!worldField.heightTexture
                && worldField.heightTextureSize > 0
                && worldField.heightTexturePx > 0;
            // surfaceMin/surfaceMax above belong to the published data window.
            // Keep XZ bounds on that same snapshot while an older atlas is
            // still visible; mixing old texture-center with new Y extrema can
            // incorrectly cull the island volume during live_apply/placement.
            if (dataWindowReady) {
                worldField.getDataWindowCenterField(this._dataWindowCenterField);
                worldField.dataFieldToWorldPosition(
                    this._dataWindowCenterField.x,
                    this._dataWindowCenterField.y,
                    worldField.origin.y,
                    this._heightTextureCenterWorld,
                );
            } else if (textureWindowReady) {
                worldField.getHeightTextureCenterWorld(worldField.origin.y, this._heightTextureCenterWorld);
            } else {
                this._heightTextureCenterWorld.copy(worldField.origin);
            }
            const dataWindowSize = chunkSize * Math.max(1, Math.sqrt(worldField.activeChunks.size));
            const islandHalfXZ = Math.max(
                chunkSize,
                (dataWindowReady
                    ? dataWindowSize
                    : textureWindowReady
                        ? worldField.heightTextureSize
                        : chunkSize) * 0.5,
            );
            const islandSoft = Math.max(
                0.001,
                config.island_clouds.depth * Math.min(0.49, Math.max(0.001, config.island_clouds.edge_softness)),
            );
            island.minX = this._heightTextureCenterWorld.x - islandHalfXZ;
            island.maxX = this._heightTextureCenterWorld.x + islandHalfXZ;
            island.minZ = this._heightTextureCenterWorld.z - islandHalfXZ;
            island.maxZ = this._heightTextureCenterWorld.z + islandHalfXZ;
            island.minY = Math.min(surfaceMin, surfaceMax)
                - config.island_clouds.surface_gap
                - config.island_clouds.depth
                - islandSoft;
            island.maxY = Math.max(surfaceMin, surfaceMax)
                - config.island_clouds.surface_gap
                + islandSoft;
            island.paddingXZ = chunkSize;
            island.paddingY = islandSoft * 0.25;
        }
        this._cameraDemandBounds.island = wantsIsland ? island : null;

        const demandNowMs = typeof performance !== "undefined"
            ? performance.now()
            : Math.max(0, time) * 1000;
        const demand = this._cameraDemand.syncRenderDemand(
            this._cameraDemandBounds,
            config.screen_debug_view === "final" ? this._lastCamera : null,
            demandNowMs,
        );
        const renderUpper = wantsUpper && demand.renderUpper;
        const renderIsland = wantsIsland && demand.renderIsland;
        this.upperCameraVisible = wantsUpper && demand.upperFrustumVisible;
        this.islandCameraVisible = wantsIsland && demand.islandFrustumVisible;
        this._skipCloudMarch = demand.skipCloudMarch;
        this.cloudMarchCulled = this._skipCloudMarch;
        u.uIslandEnabled.value = renderIsland ? 1 : 0;
        u.uIslandMode.value = renderUpper
            ? renderIsland ? 1 : 0
            : renderIsland ? 2 : config.island_clouds.mode === "island_only" ? 2 : 0;
    }

    render(renderer: WebGLRenderer, writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget) {
        const startedAt = typeof performance !== "undefined" ? performance.now() : 0;
        const depthTexture = (readBuffer as any).depthTexture ?? null;
        this.sceneDepthTexture = depthTexture;
        this.depthOk = !!depthTexture;
        const isReferenceMode = Math.abs(Number(this._marchMaterial.uniforms.uMode.value) - 4) < 0.5;
        const canRenderCloud = this._cloudsEnabled && (!!depthTexture || isReferenceMode);
        const shouldRenderCloud = canRenderCloud && !this._skipCloudMarch;
        const compositeLayer = shouldRenderCloud
            ? this._requestCloudCompositeLayer(renderer, isReferenceMode)
            : null;
        // Frustum skip is temporary. Preserve an already allocated MRT while
        // the depth-composite provider is connected, otherwise every camera
        // boundary crossing would dispose/recreate a 1↔2 attachment target.
        const keepMrtWhileCulled = !shouldRenderCloud
            && !isReferenceMode
            && this._cloudTargetCount === 2
            && this._cloudCompositeLayerProvider !== null;
        this._ensureCloudTargetCount(compositeLayer || keepMrtWhileCulled ? 2 : 1);
        this._syncCompositeLayerUniforms(compositeLayer);

        let activeStateTexture: Texture | null = null;
        let useExperimental = false;
        const debugMapNeedsState = Number(this._compositeMaterial.uniforms.uMapEnabled.value) > 0.5;
        if (this._stateFieldActive && !isReferenceMode && (shouldRenderCloud || debugMapNeedsState)) {
            const stateField = this._ensureStateField();
            const stateTexture = stateField.update(renderer);
            this._marchMaterial.uniforms.uStateTexture.value = stateTexture;
            activeStateTexture = stateTexture;
            this.stateResolution = stateField.resolution;
            this.stateWorldSize = stateField.worldSize;
            this.stateUpdates = stateField.updateCount;
            this.stateUpdateMs = stateField.updateMs;
            this.stateMemoryKiB = stateField.memoryKiB;
        }
        if (shouldRenderCloud) {
            // 1. March облаков в уменьшенный RT.
            useExperimental = this._stateFieldActive
                && !isReferenceMode
                && !!this._marchMaterial.uniforms.uStateTexture.value;
            const useVolumeAppearance = !isReferenceMode
                && Number(this._marchMaterial.uniforms.uVolumeAppearanceEnabled.value) > 0.5;
            const marchResources = compositeLayer
                ? this._ensureMrtMarchResources(useExperimental, useVolumeAppearance)
                : useVolumeAppearance
                    ? this._ensureVolumeAppearanceMarchResources(useExperimental)
                    : useExperimental
                        ? this._ensureExperimentalMarchResources()
                        : this._useMarchResources(this._marchMaterial, this._marchQuad);
            const marchMaterial = marchResources.material!;
            const marchQuad = marchResources.quad!;
            marchMaterial.uniforms.uDepth.value = depthTexture;
            renderer.setRenderTarget(this._cloudTarget);
            marchQuad.render(renderer);
        }

        // 2. Композит поверх цвета сцены (или прозрачный blit при отсутствии depth).
        this._compositeMaterial.uniforms.tScene.value = readBuffer.texture;
        this._compositeMaterial.uniforms.tCloud.value = this._cloudTarget.texture;
        this._compositeMaterial.uniforms.tCloudFront.value = compositeLayer
            ? this._cloudTarget.textures[1]
            : this._cloudTarget.texture;
        this._compositeMaterial.uniforms.tDepth.value = depthTexture;
        this._compositeMaterial.uniforms.tState.value = activeStateTexture;
        this._compositeMaterial.uniforms.uHasCloud.value = shouldRenderCloud ? 1 : 0;
        this._compositeMaterial.uniforms.uHasDepth.value = depthTexture ? 1 : 0;
        this._compositeMaterial.uniforms.uHasState.value = activeStateTexture ? 1 : 0;
        renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
        this._compositeQuad.render(renderer);
        this.cloudMs = startedAt > 0 && typeof performance !== "undefined"
            ? performance.now() - startedAt
            : 0;
    }

    dispose() {
        this.sceneDepthTexture = null;
        this.islandRequested = false;
        this.islandMaskAvailable = false;
        this.islandAvailable = false;
        this.islandActive = false;
        this._worldField?.setSurfaceTextureDemand("cloud_field_islands", false);
        this._worldField = null;
        this._skipCloudMarch = false;
        this.cloudMarchCulled = false;
        this._marchMaterial.uniforms.uTexture_height.value = null;
        this._marchMaterial.uniforms.uIslandEnabled.value = 0;
        this._cloudCompositeLayerProvider = null;
        this._clearCompositeLayerUniforms();
        this._cloudTarget.dispose();
        this._noiseTexture.dispose();
        this._ditherTexture.dispose();
        this._disposeStateFieldResources();
        this._disposeVolumeAppearanceMarchResources();
        this._disposeMrtMarchResources();
        this._marchMaterial.dispose();
        this._compositeMaterial.dispose();
        this._marchQuad.dispose();
        this._compositeQuad.dispose();
    }

    private _applyCloudTargetSize() {
        this.renderWidth = Math.max(1, Math.floor(this._baseWidth * this._scale));
        this.renderHeight = Math.max(1, Math.floor(this._baseHeight * this._scale));
        this._cloudTarget.setSize(this.renderWidth, this.renderHeight);
        (this._marchMaterial.uniforms.uResolution.value as Vector2).set(this.renderWidth, this.renderHeight);
        (this._compositeMaterial.uniforms.uOutputResolution.value as Vector2).set(this._baseWidth, this._baseHeight);
        (this._compositeMaterial.uniforms.uCloudTexelSize.value as Vector2).set(
            1 / this.renderWidth,
            1 / this.renderHeight,
        );
    }

    private _requestCloudCompositeLayer(renderer: WebGLRenderer, isReferenceMode: boolean) {
        const provider = this._cloudCompositeLayerProvider;
        const camera = this._lastCamera;
        if (!provider || !camera || isReferenceMode || !renderer.capabilities.isWebGL2) {
            return null;
        }
        const layer = provider.renderCloudCompositeLayer(
            renderer,
            camera,
            this._baseWidth,
            this._baseHeight,
            this._scale,
        );
        if (!layer?.colorTexture || !layer.depthTexture || !layer.texelSize) return null;
        return layer;
    }

    private _syncCompositeLayerUniforms(layer: CloudCompositeLayer | null) {
        if (!layer) {
            this.compositeLayerActive = false;
            this.compositeLayerMemoryMiB = 0;
            this._clearCompositeLayerUniforms();
            return;
        }

        const requestedDepthDilate = Number(layer.depthDilate ?? 1);
        const depthDilate = Math.max(0, Math.min(2, Number.isFinite(requestedDepthDilate) ? requestedDepthDilate : 1));
        const occlusionStrength = Math.max(0, Math.min(1, Number(layer.occlusionStrength ?? 1) || 0));
        const depthBias = Math.max(0, Math.min(0.05, Number(layer.depthBias) || 0));
        const texelX = Number.isFinite(layer.texelSize.x) && layer.texelSize.x > 0
            ? layer.texelSize.x
            : 1 / Math.max(1, this._baseWidth);
        const texelY = Number.isFinite(layer.texelSize.y) && layer.texelSize.y > 0
            ? layer.texelSize.y
            : 1 / Math.max(1, this._baseHeight);

        const marchUniforms = this._marchMaterial.uniforms;
        marchUniforms.uCompositeLayerDepth.value = layer.depthTexture;
        (marchUniforms.uCompositeLayerTexelSize.value as Vector2).set(texelX, texelY);
        marchUniforms.uCompositeLayerDepthDilate.value = depthDilate;
        marchUniforms.uCompositeLayerDepthBias.value = depthBias;

        const compositeUniforms = this._compositeMaterial.uniforms;
        compositeUniforms.tCompositeLayerColor.value = layer.colorTexture;
        compositeUniforms.tCompositeLayerDepth.value = layer.depthTexture;
        (compositeUniforms.uCompositeLayerTexelSize.value as Vector2).set(texelX, texelY);
        compositeUniforms.uHasCompositeLayer.value = 1;
        compositeUniforms.uCompositeLayerOcclusionStrength.value = occlusionStrength;
        compositeUniforms.uCompositeLayerDepthDilate.value = depthDilate;
        compositeUniforms.uCompositeLayerDepthBias.value = depthBias;

        this.compositeLayerActive = true;
        this.compositeLayerMemoryMiB = Math.max(0, Number(layer.memoryMiB) || 0);
    }

    private _clearCompositeLayerUniforms() {
        const marchUniforms = this._marchMaterial.uniforms;
        marchUniforms.uCompositeLayerDepth.value = null;
        marchUniforms.uCompositeLayerDepthDilate.value = 0;
        marchUniforms.uCompositeLayerDepthBias.value = 0;

        const compositeUniforms = this._compositeMaterial.uniforms;
        compositeUniforms.tCompositeLayerColor.value = null;
        compositeUniforms.tCompositeLayerDepth.value = null;
        compositeUniforms.uHasCompositeLayer.value = 0;
        compositeUniforms.uCompositeLayerOcclusionStrength.value = 1;
        compositeUniforms.uCompositeLayerDepthDilate.value = 0;
        compositeUniforms.uCompositeLayerDepthBias.value = 0;
    }

    private _ensureCloudTargetCount(count: 1 | 2) {
        if (this._cloudTargetCount === count) return;
        const previous = this._cloudTarget;
        this._cloudTarget = new WebGLRenderTarget(
            Math.max(1, this.renderWidth),
            Math.max(1, this.renderHeight),
            {
                minFilter: LinearFilter,
                magFilter: LinearFilter,
                format: RGBAFormat,
                depthBuffer: false,
                stencilBuffer: false,
                count,
            },
        );
        this._cloudTarget.textures.forEach((texture, index) => {
            texture.generateMipmaps = false;
            texture.name = index === 0
                ? "cloud_screen_total"
                : "cloud_screen_front_composite_layer";
        });
        this._cloudTargetCount = count;
        previous.dispose();
    }

    private _ensureMrtMarchResources(experimental: boolean, volumeAppearance: boolean) {
        if (volumeAppearance) {
            if (experimental) {
                if (!this._volumeAppearanceStateMrtMarchMaterial || !this._volumeAppearanceStateMrtMarchQuad) {
                    this._volumeAppearanceStateMrtMarchMaterial = this._createMrtMarchMaterial(
                        STATE_FIELD_MARCH_FRAGMENT,
                        "CloudScreenPass:VolumeAppearanceStateFieldMrtMarch",
                        true,
                    );
                    this._volumeAppearanceStateMrtMarchQuad = new FullScreenQuad(
                        this._volumeAppearanceStateMrtMarchMaterial,
                    );
                }
                return this._useMarchResources(
                    this._volumeAppearanceStateMrtMarchMaterial,
                    this._volumeAppearanceStateMrtMarchQuad,
                );
            }
            if (!this._volumeAppearanceMrtMarchMaterial || !this._volumeAppearanceMrtMarchQuad) {
                this._volumeAppearanceMrtMarchMaterial = this._createMrtMarchMaterial(
                    MARCH_FRAGMENT,
                    "CloudScreenPass:VolumeAppearanceMrtMarch",
                    true,
                );
                this._volumeAppearanceMrtMarchQuad = new FullScreenQuad(this._volumeAppearanceMrtMarchMaterial);
            }
            return this._useMarchResources(
                this._volumeAppearanceMrtMarchMaterial,
                this._volumeAppearanceMrtMarchQuad,
            );
        }
        if (experimental) {
            if (!this._experimentalMrtMarchMaterial || !this._experimentalMrtMarchQuad) {
                this._experimentalMrtMarchMaterial = this._createMrtMarchMaterial(
                    STATE_FIELD_MARCH_FRAGMENT,
                    "CloudScreenPass:StateFieldMrtMarch",
                );
                this._experimentalMrtMarchQuad = new FullScreenQuad(this._experimentalMrtMarchMaterial);
            }
            return this._useMarchResources(
                this._experimentalMrtMarchMaterial,
                this._experimentalMrtMarchQuad,
            );
        }

        if (!this._mrtMarchMaterial || !this._mrtMarchQuad) {
            this._mrtMarchMaterial = this._createMrtMarchMaterial(
                MARCH_FRAGMENT,
                "CloudScreenPass:StableMrtMarch",
            );
            this._mrtMarchQuad = new FullScreenQuad(this._mrtMarchMaterial);
        }
        return this._useMarchResources(this._mrtMarchMaterial, this._mrtMarchQuad);
    }

    private _createMrtMarchMaterial(fragmentShader: string, name: string, volumeAppearance = false) {
        const material = new ShaderMaterial({
            uniforms: this._marchMaterial.uniforms,
            defines: volumeAppearance
                ? { CLOUD_COMPOSITE_LAYER_MRT: 1, CLOUD_VOLUME_APPEARANCE: 1, CLOUD_ISLANDS: 1 }
                : { CLOUD_COMPOSITE_LAYER_MRT: 1 },
            glslVersion: GLSL3,
            vertexShader: MARCH_VERTEX,
            fragmentShader,
            blending: NoBlending,
            depthTest: false,
            depthWrite: false,
        });
        material.name = name;
        return material;
    }

    private _disposeMrtMarchResources() {
        this._mrtMarchMaterial?.dispose();
        this._mrtMarchQuad?.dispose();
        this._experimentalMrtMarchMaterial?.dispose();
        this._experimentalMrtMarchQuad?.dispose();
        this._volumeAppearanceMrtMarchMaterial?.dispose();
        this._volumeAppearanceMrtMarchQuad?.dispose();
        this._volumeAppearanceStateMrtMarchMaterial?.dispose();
        this._volumeAppearanceStateMrtMarchQuad?.dispose();
        this._mrtMarchMaterial = null;
        this._mrtMarchQuad = null;
        this._experimentalMrtMarchMaterial = null;
        this._experimentalMrtMarchQuad = null;
        this._volumeAppearanceMrtMarchMaterial = null;
        this._volumeAppearanceMrtMarchQuad = null;
        this._volumeAppearanceStateMrtMarchMaterial = null;
        this._volumeAppearanceStateMrtMarchQuad = null;
    }

    private _disposeVolumeAppearanceMarchResources() {
        this._volumeAppearanceMarchMaterial?.dispose();
        this._volumeAppearanceMarchQuad?.dispose();
        this._volumeAppearanceStateMarchMaterial?.dispose();
        this._volumeAppearanceStateMarchQuad?.dispose();
        this._volumeAppearanceMrtMarchMaterial?.dispose();
        this._volumeAppearanceMrtMarchQuad?.dispose();
        this._volumeAppearanceStateMrtMarchMaterial?.dispose();
        this._volumeAppearanceStateMrtMarchQuad?.dispose();
        this._volumeAppearanceMarchMaterial = null;
        this._volumeAppearanceMarchQuad = null;
        this._volumeAppearanceStateMarchMaterial = null;
        this._volumeAppearanceStateMarchQuad = null;
        this._volumeAppearanceMrtMarchMaterial = null;
        this._volumeAppearanceMrtMarchQuad = null;
        this._volumeAppearanceStateMrtMarchMaterial = null;
        this._volumeAppearanceStateMrtMarchQuad = null;
        this._volumeAppearanceActive = false;
    }

    private _ensureVolumeAppearanceMarchResources(experimental: boolean) {
        if (experimental) {
            if (!this._volumeAppearanceStateMarchMaterial || !this._volumeAppearanceStateMarchQuad) {
                this._volumeAppearanceStateMarchMaterial = new ShaderMaterial({
                    uniforms: this._marchMaterial.uniforms,
                    defines: { CLOUD_VOLUME_APPEARANCE: 1, CLOUD_ISLANDS: 1 },
                    vertexShader: MARCH_VERTEX,
                    fragmentShader: STATE_FIELD_MARCH_FRAGMENT,
                    blending: NoBlending,
                    depthTest: false,
                    depthWrite: false,
                });
                this._volumeAppearanceStateMarchMaterial.name = "CloudScreenPass:VolumeAppearanceStateFieldMarch";
                this._volumeAppearanceStateMarchQuad = new FullScreenQuad(this._volumeAppearanceStateMarchMaterial);
            }
            return this._useMarchResources(
                this._volumeAppearanceStateMarchMaterial,
                this._volumeAppearanceStateMarchQuad,
            );
        }
        if (!this._volumeAppearanceMarchMaterial || !this._volumeAppearanceMarchQuad) {
            this._volumeAppearanceMarchMaterial = new ShaderMaterial({
                uniforms: this._marchMaterial.uniforms,
                defines: { CLOUD_VOLUME_APPEARANCE: 1, CLOUD_ISLANDS: 1 },
                vertexShader: MARCH_VERTEX,
                fragmentShader: MARCH_FRAGMENT,
                blending: NoBlending,
                depthTest: false,
                depthWrite: false,
            });
            this._volumeAppearanceMarchMaterial.name = "CloudScreenPass:VolumeAppearanceMarch";
            this._volumeAppearanceMarchQuad = new FullScreenQuad(this._volumeAppearanceMarchMaterial);
        }
        return this._useMarchResources(
            this._volumeAppearanceMarchMaterial,
            this._volumeAppearanceMarchQuad,
        );
    }

    private _ensureExperimentalMarchResources() {
        if (!this._experimentalMarchMaterial || !this._experimentalMarchQuad) {
            this._experimentalMarchMaterial = new ShaderMaterial({
                // Uniform objects разделяются со stable material: camera/field sync
                // остаётся одним, а выключение experiment просто выбирает stable quad.
                uniforms: this._marchMaterial.uniforms,
                vertexShader: MARCH_VERTEX,
                fragmentShader: STATE_FIELD_MARCH_FRAGMENT,
                blending: NoBlending,
                depthTest: false,
                depthWrite: false,
            });
            this._experimentalMarchMaterial.name = "CloudScreenPass:StateFieldMarch";
            this._experimentalMarchQuad = new FullScreenQuad(this._experimentalMarchMaterial);
        }
        return this._useMarchResources(
            this._experimentalMarchMaterial!,
            this._experimentalMarchQuad!,
        );
    }

    private _useMarchResources(material: ShaderMaterial, quad: FullScreenQuad) {
        this._activeMarchResources.material = material;
        this._activeMarchResources.quad = quad;
        return this._activeMarchResources;
    }

    private _disposeExperimentalMarchResources() {
        this._experimentalMarchMaterial?.dispose();
        this._experimentalMarchQuad?.dispose();
        this._volumeAppearanceStateMarchMaterial?.dispose();
        this._volumeAppearanceStateMarchQuad?.dispose();
        this._experimentalMrtMarchMaterial?.dispose();
        this._experimentalMrtMarchQuad?.dispose();
        this._volumeAppearanceStateMrtMarchMaterial?.dispose();
        this._volumeAppearanceStateMrtMarchQuad?.dispose();
        this._experimentalMarchMaterial = null;
        this._experimentalMarchQuad = null;
        this._volumeAppearanceStateMarchMaterial = null;
        this._volumeAppearanceStateMarchQuad = null;
        this._experimentalMrtMarchMaterial = null;
        this._experimentalMrtMarchQuad = null;
        this._volumeAppearanceStateMrtMarchMaterial = null;
        this._volumeAppearanceStateMrtMarchQuad = null;
    }

    private _collectStateIslandObstacles(
        islandField: IslandField | null,
        center: Vector2,
        worldSize: number,
        config: CloudFieldConfig,
    ) {
        this._stateObstacles.length = 0;
        const obstacleConfig = config.state_field;
        if (!obstacleConfig.island_obstacles_enabled
            || obstacleConfig.island_obstacle_strength <= 0
            || !islandField?.config.enabled) {
            return this._stateObstacles;
        }

        const limit = Math.max(1, Math.min(8, obstacleConfig.island_obstacle_limit));
        const halfWorld = Math.max(1, worldSize) * 0.5;
        const cellSize = islandField.getCellSize();
        islandField.getWorldRootPosition(this._islandFieldRootWorld);
        const projection = this._islandObstacleProjection;
        projection.stateCenterX = center.x;
        projection.stateCenterZ = center.y;
        projection.stateHalfWorld = halfWorld;
        projection.rootWorldY = this._islandFieldRootWorld.y;
        projection.verticalBottom = this._verticalBounds.bottom;
        projection.verticalTop = this._verticalBounds.top;
        projection.cellSize = cellSize;
        projection.flowPadding = obstacleConfig.island_obstacle_padding;
        let rankedCount = 0;
        islandField.forEachRecord(record => {
            // IslandField records live in the unwrapped layout frame while the
            // cloud State Field is sampled in the procedural field frame. Go
            // through world-space so world scroll / autonomous phase cannot
            // detach the obstacle from the visible shell.
            const worldX = this._islandFieldRootWorld.x + record.localX;
            const worldZ = this._islandFieldRootWorld.z + record.localZ;
            const obstacleFieldCenter = this._worldField?.worldToFieldXZ(
                worldX,
                worldZ,
                this._islandObstacleFieldCenter,
            ) ?? this._islandObstacleFieldCenter.set(worldX, worldZ);
            projection.fieldCenterX = obstacleFieldCenter.x;
            projection.fieldCenterZ = obstacleFieldCenter.y;
            const candidate = projectCloudFieldIslandObstacle(
                record,
                projection,
                this._islandObstacleCandidateScratch,
            );
            if (candidate) {
                rankedCount = this._insertStateIslandObstacleCandidate(
                    candidate,
                    rankedCount,
                    limit,
                );
            }
        });
        for (let index = 0; index < rankedCount; index++) {
            this._stateObstacles.push(this._islandObstacleCandidatePool[index]);
        }
        return this._stateObstacles;
    }

    /** Bounded nearest-eight insertion over reusable objects; no frame-array sort/GC. */
    private _insertStateIslandObstacleCandidate(
        candidate: CloudFieldIslandObstacleCandidate,
        count: number,
        limit: number,
    ) {
        let insertAt = count;
        for (let index = 0; index < count; index++) {
            if (this._compareStateIslandObstacle(candidate, this._islandObstacleCandidatePool[index]) < 0) {
                insertAt = index;
                break;
            }
        }
        if (insertAt >= limit) return count;
        const nextCount = Math.min(limit, count + 1);
        for (let index = nextCount - 1; index > insertAt; index--) {
            this._copyStateIslandObstacle(
                this._islandObstacleCandidatePool[index - 1],
                this._islandObstacleCandidatePool[index],
            );
        }
        this._copyStateIslandObstacle(candidate, this._islandObstacleCandidatePool[insertAt]);
        return nextCount;
    }

    private _compareStateIslandObstacle(
        a: CloudFieldIslandObstacleCandidate,
        b: CloudFieldIslandObstacleCandidate,
    ) {
        if (a.distanceSq !== b.distanceSq) return a.distanceSq - b.distanceSq;
        if (a.tierPriority !== b.tierPriority) return a.tierPriority - b.tierPriority;
        return a.recordKey < b.recordKey ? -1 : a.recordKey > b.recordKey ? 1 : 0;
    }

    private _copyStateIslandObstacle(
        source: CloudFieldIslandObstacleCandidate,
        target: CloudFieldIslandObstacleCandidate,
    ) {
        target.centerX = source.centerX;
        target.centerZ = source.centerZ;
        target.radiusX = source.radiusX;
        target.radiusZ = source.radiusZ;
        target.axisX = source.axisX;
        target.axisZ = source.axisZ;
        target.fade = source.fade;
        target.recordKey = source.recordKey;
        target.tierPriority = source.tierPriority;
        target.distanceSq = source.distanceSq;
    }

    private _ensureStateField() {
        if (!this._stateField) {
            this._stateField = new CloudFieldState();
        }
        return this._stateField;
    }

    private _disposeStateFieldResources() {
        this._disposeExperimentalMarchResources();
        this._stateField?.dispose();
        this._stateField = null;
        this._marchMaterial.uniforms.uStateTexture.value = null;
        this._compositeMaterial.uniforms.tState.value = null;
        this._compositeMaterial.uniforms.uHasState.value = 0;
        this._compositeMaterial.uniforms.uMapEnabled.value = 0;
        this._hasPreviousStateHero = false;
        this._stateHeroMotion.set(0, 0);
        this.stateEnabled = false;
        this.stateResolution = 0;
        this.stateWorldSize = 0;
        this.stateUpdates = 0;
        this.stateUpdateMs = 0;
        this.stateMemoryKiB = 0;
        this.stateObstacleCount = 0;
    }
}
