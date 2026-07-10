import {
    Camera,
    Color,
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

import { WorldField } from "../WorldField/WorldField";
import { CloudFieldConfig, CloudFieldScreenMode } from "./CloudFieldConfig";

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
// шаги ограничены quality-пресетом (8/14/24), march идёт только внутри cloud slab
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
    // Phase 5d: wake-поле героя (chunk-aligned, field-space). uWakeStrength=0 → выключено.
    uniform sampler2D uWakeTex;
    uniform vec2 uWakeCenter;
    uniform float uWakeSize;
    uniform float uWakeStrength;
    uniform vec2 uWakeStampCenter;
    uniform float uWakeStampRadius;
    // Сила «расталкивания» (domain warp наружу от оси следа) и debug-дым.
    uniform float uWakePush;
    uniform float uWakeTint;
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
    uniform float uOpacity;
    uniform float uLightK;
    uniform float uShadowK;
    uniform float uFog;
    uniform float uFar;
    uniform float uDepthBias;
    uniform float uDitherStrength;
    uniform float uEdgeFix;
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
    uniform vec2 uSunScreen;
    uniform float uSunVisible;
    uniform vec3 uColorLow;
    uniform vec3 uColorMid;
    uniform vec3 uColorHigh;
    varying vec2 vUv;
    const float NOISE_TEX_SIZE = 256.0;
    const float DITHER_TEX_SIZE = 1024.0;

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

    float cloudShape2DCheap(vec2 fieldXZ) {
        vec2 wind = uTime * uWind * vec2(0.85, -0.55);
        vec2 p = fieldXZ * uFrequency;
        vec2 warp = vec2(
            texNoise2(p * 0.48 + wind * 0.55 + 11.1),
            texNoise2b(p * 0.48 - wind * 0.45 - 7.7)
        ) - 0.5;
        float macro = texFbm2(p + warp * uWarp * 1.9 + wind, 2.0);
        float billow = 1.0 - abs(macro * 2.0 - 1.0);
        float gap = texNoise2(p * 0.22 - wind * 0.16 + 43.7);
        float hole = (1.0 - smoothstep(0.24, 0.62, gap)) * clamp(uOpenSky, 0.0, 1.0);
        float raw = mix(macro, billow, 0.35) - coverageCut() - hole * 0.48;
        return smoothstep(-uEdgeFix * 0.18, max(0.02, uSoftness), raw);
    }

    float cloudShape2D(vec2 fieldXZ, float h) {
        vec2 wind = uTime * uWind * vec2(0.85, -0.55);
        vec2 p = fieldXZ * uFrequency;
        vec2 warp = vec2(
            texNoise2(p * 0.48 + wind * 0.55 + 11.1),
            texNoise2b(p * 0.48 - wind * 0.45 - 7.7)
        ) - 0.5;
        float macro = texFbm2(p + warp * uWarp * 2.2 + wind, 3.0);
        float detail = texFbm3(vec3(p * 3.4 + warp * (2.0 + uWarp) - wind * 1.15, h * 3.6 + uTime * uWind * 0.18), 2.0);
        float billow = 1.0 - abs(macro * 2.0 - 1.0);
        float gap = texNoise2(p * 0.22 - wind * 0.16 + 43.7);
        float hole = (1.0 - smoothstep(0.24, 0.62, gap)) * clamp(uOpenSky, 0.0, 1.0);
        float raw = mix(macro, billow, 0.4) + (detail - 0.5) * uDetail - coverageCut() - hole * 0.48;
        return smoothstep(-uEdgeFix * 0.18, max(0.02, uSoftness), raw);
    }

    float densityFast(vec3 pos, float cheapGate) {
        vec2 fieldXZ = pos.xz - uFieldOffset;
        float win = windowProfile(fieldXZ);
        if (win <= 0.001) return 0.0;
        float vertical = heightProfile(pos.y);
        if (vertical <= 0.001) return 0.0;
        float h = height01(pos.y);
        float centerK = centerProfile(fieldXZ);
        if (centerK <= 0.12) return cheapGate;
        float detailed = cloudShape2D(fieldXZ, h) * vertical * win;
        return mix(cheapGate, detailed, centerK);
    }

    float densityFastCheap(vec3 pos) {
        vec2 fieldXZ = pos.xz - uFieldOffset;
        float win = windowProfile(fieldXZ);
        if (win <= 0.001) return 0.0;
        return cloudShape2DCheap(fieldXZ) * heightProfile(pos.y) * win;
    }

    float densityFlow(vec3 pos) {
        vec2 fieldXZ = pos.xz - uFieldOffset;
        float win = windowProfile(fieldXZ);
        if (win <= 0.001) return 0.0;
        float h = height01(pos.y);
        vec3 p = vec3(fieldXZ.x * uFrequency * 1.2, h * 2.3, fieldXZ.y * uFrequency * 1.2);
        float tm = uTime * uWind;
        vec2 flow = vec2(
            texFbm2(p.xz * 0.7 + tm * 0.35, 3.0),
            texFbm2(p.zx * 0.7 - tm * 0.28 + 31.7, 3.0)
        ) - 0.5;
        p.xz += flow * uWarp * 3.2;

        float macro = texFbm3(p + vec3(tm * 0.2, 0.0, -tm * 0.16), 4.0);
        float billow = 1.0 - abs(macro * 2.0 - 1.0);
        float detail = texFbm3(p * 3.0 + vec3(flow, tm * 0.12), 2.0);
        float gap = texFbm2(p.xz * 0.22 - tm * 0.05 + 43.7, 2.0);
        float hole = (1.0 - smoothstep(0.24, 0.62, gap)) * clamp(uOpenSky, 0.0, 1.0);
        float raw = mix(macro, billow, 0.55) + (detail - 0.5) * uDetail - coverageCut() - hole * 0.42 + uEdgeFix * 0.08;
        float body = smoothstep(0.0, max(0.02, uSoftness), raw);
        float vertical = pow(max(0.0, heightProfile(pos.y)), 0.62);
        return body * vertical * win;
    }

    // Дешёвая macro-density для light-сэмпла: без detail-noise.
    float cloudDensityCheap(vec3 pos) {
        vec2 fieldXZ = pos.xz - uFieldOffset;
        float win = windowProfile(fieldXZ);
        if (win <= 0.001) return 0.0;
        vec2 wind = uTime * uWind * vec2(0.85, -0.55);
        float warp = fbm2(fieldXZ * uFrequency * 0.45 + wind * 0.6, 2.0);
        float macro = fbm2(fieldXZ * uFrequency + (warp - 0.5) * uWarp + wind, 3.0);
        float raw = macro - coverageCut();
        return smoothstep(0.0, max(0.02, uSoftness), raw) * heightProfile(pos.y) * win;
    }

    float densityRaymarch(vec3 pos) {
        vec2 fieldXZ = pos.xz - uFieldOffset;
        float win = windowProfile(fieldXZ);
        if (win <= 0.001) return 0.0;
        vec2 wind = uTime * uWind * vec2(0.85, -0.55);
        float warp = fbm2(fieldXZ * uFrequency * 0.45 + wind * 0.6, 2.0);
        float macro = fbm2(fieldXZ * uFrequency + (warp - 0.5) * uWarp + wind, 2.0 + uQuality);
        vec3 fieldPos = vec3(fieldXZ.x, pos.y, fieldXZ.y);
        float detail = fbm3(fieldPos * uFrequency * 5.2 + vec3(wind * 1.7, uTime * uWind * 0.3).xzy, 1.0 + uQuality);
        float raw = macro + (detail - 0.5) * uDetail - coverageCut();
        return smoothstep(0.0, max(0.02, uSoftness), raw) * heightProfile(pos.y) * win;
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
        float nightK = 1.0 - smoothstep(-0.18, 0.12, lgt.y);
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

    vec3 sourceWorldSunFlare(vec2 p, vec3 rd) {
        vec3 lgt = sourceLightDir();
        float rdl = clamp(dot(rd, lgt), 0.0, 1.0);
        float visible = clamp(uSunVisible, 0.0, 1.0)
            * smoothstep(-0.14, 0.04, lgt.y)
            * max(0.0, uSunGlow);
        if (visible <= 0.001) return vec3(0.0);

        float d = length(p - uSunScreen);
        vec3 sunCol = mix(vec3(1.0, 0.88, 0.58), uColorHigh, 0.42);
        float core = exp(-d * d * 1400.0);
        float halo = exp(-d * d * 95.0) * 0.38;
        float rayGlow = pow(rdl, 520.0) * 0.65 + pow(rdl, 80.0) * 0.18;
        vec3 lens = sourceLensFlare(p, uSunScreen) * mix(vec3(0.72, 0.70, 0.42), sunCol, 0.35);
        return visible * (sunCol * (core * 1.15 + halo + rayGlow) + lens * clamp(uSunFlare, 0.0, 3.0) * 1.35);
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

    vec3 sourceCloudSpace(vec3 pos) {
        vec2 fieldXZ = pos.xz - uFieldOffset;
        float h = height01(pos.y);
        float sourceScale = clamp(uFrequency / 0.032, 0.18, 4.0);
        vec2 p = fieldXZ * sourceScale;
        p.y += uTime * uWind * 30.0;
        p.x += sourcePath(p.y) * 0.018;
        p += vec2(
            sourceNoise1(p.x * 0.04 + uTime * 0.03),
            sourceNoise1(p.y * 0.035 - uTime * 0.02)
        ) * uWarp * 1.4;
        p = sourceMm2((sourceNoise1(p.y * 0.02) - 0.5) * 0.18 * clamp(uWarp, 0.0, 2.0)) * p;
        float vertical = (h - 0.58) * mix(18.0, 10.0, clamp(uHeightSoftness, 0.0, 1.0));
        return vec3(p.x, vertical, p.y);
    }

    float sourceGapMask(vec3 p) {
        float g1 = sourceNoise1(p.z * 0.047 + sourceNoise1(p.x * 0.031) * 19.0);
        float g2 = sourceNoise1((p.x + p.z) * 0.021 - uTime * uWind * 0.35 + 11.7);
        return mix(g1, g2, 0.45);
    }

    float densitySourceClouds(vec3 pos) {
        vec2 fieldXZ = pos.xz - uFieldOffset;
        float win = windowProfile(fieldXZ);
        if (win <= 0.001) return 0.0;
        float vertical = pow(max(0.0, heightProfile(pos.y)), 0.38);
        if (vertical <= 0.001) return 0.0;
        vec3 p = sourceCloudSpace(pos);
        float base = sourceMapV(p);
        float detail = sourceFbm(p * (0.72 + uDetail * 0.38) + vec3(uTime * uWind * 0.12, 0.0, -uTime * uWind * 0.08));
        float bands = 0.5 + 0.5 * sin(p.x * 0.24 + sin(p.z * 0.01) * 7.0);
        float gap = sourceGapMask(p);
        float open = smoothstep(0.05, 0.95, clamp(uOpenSky, 0.0, 1.0));
        float body = base * (0.84 + detail * (0.72 + uDetail * 0.42) + bands * 0.22);
        body -= mix(0.46, 0.08, clamp(uCoverage, 0.0, 1.0));
        body -= open * (1.0 - smoothstep(0.28, 0.78, gap)) * 0.48;
        body += uEdgeFix * 0.06;
        return smoothstep(0.0, max(0.025, uSoftness * 0.72), body) * vertical * win;
    }

    vec3 sourceCloudColor(vec3 pos, float dens, float t, vec3 bgc) {
        vec3 p = sourceCloudSpace(pos);
        float rawDen = sourceMapV(p);
        float mood = sourceMood();
        vec3 lgt = sourceLightDir();
        vec3 col = mix(vec3(0.8, 0.75, 0.85), vec3(0.0), rawDen);
        vec3 shadowRamp = mix(vec3(0.1, 0.2, 0.55), vec3(0.8, 0.85, 0.9), mood * 0.4);
        col *= mix(
            bgc * bgc * 2.5,
            shadowRamp,
            clamp(-(rawDen * 40.0) * p.y * 0.03 - mood * 0.5, 0.0, 1.0)
        );
        col += clamp((1.0 - rawDen * 6.0) + p.y * 0.13 + 0.55, 0.0, 1.0)
            * 0.35
            * mix(bgc, vec3(1.0), 0.7);
        col += clamp(rawDen * p.y * 0.15, -0.02, 0.0);
        float shade = (1.0 - smoothstep(0.0, 0.2 + mood * 0.05, sourceMapV(p + lgt))) * 0.65 + 0.35;
        col *= shade;

        float heightLight = clamp(0.2 + height01(pos.y) * 0.75 + dens * 0.12, 0.0, 1.0);
        vec3 artCol = mix(uColorLow, uColorMid, heightLight);
        artCol = mix(artCol, uColorHigh, smoothstep(0.58, 1.0, heightLight) * 0.38);
        col = mix(col, artCol, 0.52);
        col *= mix(0.72, 1.55, clamp(uLightK / 4.0, 0.0, 1.0));
        col += uColorHigh * smoothstep(0.0, 0.36, 1.0 - rawDen) * 0.08;

        float fogK = uFog * smoothstep(uFar * 0.35, uFar, t);
        return clamp(mix(col, uFogColor, fogK), 0.0, 2.0);
    }

    vec3 cloudColor(vec3 pos, float dens, float t, float lightStep, float modeK) {
        float densSun = cloudDensityCheap(pos + uSunDir * lightStep);
        float light = clamp((dens - densSun) * uLightK + (1.0 - uShadowK * 0.75), 0.0, 1.0);
        vec3 col = mix(uColorLow, uColorMid, light);
        col = mix(col, uColorHigh, smoothstep(0.76, 1.0, light) * 0.6);
        float fogK = uFog * smoothstep(uFar * 0.35, uFar, t);
        return mix(col, uFogColor, fogK);
    }

    void addCloudSample(inout vec4 acc, vec3 pos, float t, float dens, float stepSize, float modeK) {
        if (dens <= 0.003 || acc.a > 0.985) return;
        float lightStep = max(0.35, (uTop - uBottom) * 0.42);
        vec3 col = cloudColor(pos, dens, t, lightStep, modeK);
        float effectiveStep = min(stepSize, max(0.45, (uTop - uBottom) * 0.32));
        float openness = mix(1.0, 0.68, clamp(uOpenSky, 0.0, 1.0));
        float a = 1.0 - exp(-dens * uOpacity * effectiveStep * 0.82 * openness);
        acc.rgb += col * a * (1.0 - acc.a);
        acc.a += a * (1.0 - acc.a);
    }

    vec4 renderSheetSky(vec3 ro, vec3 rd, float tEnd) {
        vec4 acc = vec4(0.0);
        float planeY = mix(uBottom, uTop, 0.58);
        float t = abs(rd.y) > 0.003 ? (planeY - ro.y) / rd.y : min(tEnd, uFar * 0.45);
        if (t < 0.0) t = min(tEnd, uFar * 0.35);
        if (t <= 0.0 || t > tEnd) return acc;

        vec3 pos = ro + rd * t;
        float h = height01(pos.y);
        float dens = cloudShape2D(pos.xz - uFieldOffset, h);
        dens *= smoothstep(0.0, 0.18, h) * (1.0 - smoothstep(0.82, 1.0, h));
        addCloudSample(acc, pos, t, dens, max(0.5, (uTop - uBottom) * 0.7), 0.0);
        acc.a *= 0.72;
        return acc;
    }

    // Phase 5c: legacy-режимы (fast_field/flow_volume/raymarch_debug/source_clouds)
    // недостижимы после normalizeCloudFieldConfig, но uMode — uniform, поэтому
    // компилятор держал все пять march-циклов живыми в одной программе
    // (register pressure + время компиляции). Компилируем только по флагу.
#ifdef CLOUD_LEGACY_MODES
    vec4 renderFastField(vec3 ro, vec3 rd, float tStart, float tEnd, float maxSteps) {
        vec4 acc = vec4(0.0);
        if (tEnd <= tStart) return acc;
        float steps = clamp(min(uSteps, maxSteps), 3.0, maxSteps);
        float stepSize = (tEnd - tStart) / steps;
        float t = tStart + stepSize * stableJitter();
        for (int i = 0; i < 24; i++) {
            if (float(i) >= steps || t > tEnd || acc.a > 0.985) break;
            vec3 pos = ro + rd * t;
            float gate = densityFastCheap(pos);
            if (gate > 0.015) {
                float dens = densityFast(pos, gate);
                addCloudSample(acc, pos, t, dens, stepSize, 0.0);
            }
            t += stepSize;
        }
        return acc;
    }

    vec4 renderFlowVolume(vec3 ro, vec3 rd, float tStart, float tEnd) {
        vec4 acc = vec4(0.0);
        if (tEnd <= tStart) return acc;
        float steps = clamp(uSteps, 5.0, 20.0);
        float baseStep = (tEnd - tStart) / steps;
        float t = tStart + baseStep * stableJitter();
        for (int i = 0; i < 20; i++) {
            if (float(i) >= steps || t > tEnd || acc.a > 0.985) break;
            vec3 pos = ro + rd * t;
            float dens = densityFlow(pos);
            float solidK = smoothstep(0.02, 0.55, dens);
            float localStep = baseStep * mix(1.45, 0.72, solidK);
            addCloudSample(acc, pos, t, dens, localStep, 0.0);
            t += localStep;
        }
        return acc;
    }

    vec4 renderRaymarchDebug(vec3 ro, vec3 rd, float tStart, float tEnd) {
        vec4 acc = vec4(0.0);
        if (tEnd <= tStart) return acc;
        float steps = clamp(uSteps, 4.0, 32.0);
        float stepSize = (tEnd - tStart) / steps;
        float t = tStart + stepSize * stableJitter();
        for (int i = 0; i < 32; i++) {
            if (float(i) >= steps || acc.a > 0.985 || t > tEnd) break;
            vec3 pos = ro + rd * t;
            float dens = densityRaymarch(pos);
            addCloudSample(acc, pos, t, dens, stepSize, 1.0);
            t += stepSize;
        }
        return acc;
    }

    vec4 renderSourceClouds(vec3 ro, vec3 rd, float tStart, float tEnd) {
        vec4 acc = vec4(0.0);
        if (tEnd <= tStart) return acc;
        float steps = clamp(uSteps, 12.0, 120.0);
        float stepSize = (tEnd - tStart) / steps;
        vec3 sourceRo = sourceCloudSpace(ro);
        float sourceSurface = sourceMarch(sourceRo, normalize(vec3(rd.x, rd.y * 0.65, rd.z)));
        float t = max(tStart, min(tEnd, tStart + sourceSurface) - stepSize * 2.0);
        t += stepSize * stableJitter();
        vec3 bgc = sourceSkyColor(rd);
        for (int i = 0; i < 120; i++) {
            if (float(i) >= steps || acc.a > 0.985 || t > tEnd) break;
            vec3 pos = ro + rd * t;
            float dens = densitySourceClouds(pos);
            if (dens > 0.004) {
                vec3 col = sourceCloudColor(pos, dens, t, bgc);
                float effectiveStep = min(stepSize, max(0.35, (uTop - uBottom) * 0.24));
                float a = 1.0 - exp(-dens * uOpacity * effectiveStep * 0.95);
                acc.rgb += col * a * (1.0 - acc.a);
                acc.a += a * (1.0 - acc.a);
            }
            float adaptive = mix(1.35, 0.58, smoothstep(0.02, 0.55, dens));
            t += stepSize * adaptive;
        }
        return acc;
    }
#endif

    // source_world: тот же source cloud model (sourceMap/sourceFbm/noise-карты), но march
    // идёт в world-space по лучу камеры внутри slab [uBottom..uTop] и до scene depth.
    // Паттерн прибит к field-space (uFieldOffset) и едет вместе с WorldField/chunk-движением,
    // altitude/height реально двигают слой, камера может лететь под/внутри/над облаками.
    vec3 sourceWorldSpace(vec3 pos) {
        vec2 fieldXZ = pos.xz - uFieldOffset;
        vec2 wind = uTime * uWind * uWindDir * 8.0;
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

    // «Тучи расходятся от героя»: след вычитается из плотности марша.
    // След хранится в cloud-anchored координатах (CPU вычитает тот же ветровой
    // дрейф uTime*uWind*uWindDir*8, что двигает облачный паттерн в
    // sourceWorldSpace) — поэтому вырез едет вместе с тучами.
    //
    // Возвращает: xy — domain-warp «расталкивания» (узор выдавливается к краям
    // тоннеля по градиенту следа), z — сила следа 0..1 в этой точке.
	    vec3 wakeSample(vec2 fieldXZ) {
	        if (uWakeStrength <= 0.001 || uWakeSize <= 0.001) return vec3(0.0);
	        vec2 wind = uTime * uWind * uWindDir * 8.0;
	        vec2 uv = (fieldXZ - wind - uWakeCenter) / uWakeSize + 0.5;
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec3(0.0);
        float wake = texture2D(uWakeTex, uv).r;
        if (wake <= 0.004 && uWakePush <= 0.001) return vec3(0.0);

        vec2 push = vec2(0.0);
        if (uWakePush > 0.001) {
            // Градиент следа (2x2 доп. сэмпла маленькой текстуры): направлен
            // к оси следа. Warp домена К центру => узор визуально выдавлен наружу.
            float texel = 1.0 / 96.0;
            float wx = texture2D(uWakeTex, uv + vec2(texel, 0.0)).r - texture2D(uWakeTex, uv - vec2(texel, 0.0)).r;
            float wz = texture2D(uWakeTex, uv + vec2(0.0, texel)).r - texture2D(uWakeTex, uv - vec2(0.0, texel)).r;
            push = vec2(wx, wz) * uWakePush * uWakeSize * 0.15;
        }
	        return vec3(push, wake);
	    }

	    float wakeTrailTintMask(vec2 fieldXZ) {
	        if (uWakeStampRadius <= 0.001) return 1.0;
	        vec2 wind = uTime * uWind * uWindDir * 8.0;
	        float d = length((fieldXZ - wind) - uWakeStampCenter);
	        return smoothstep(uWakeStampRadius * 0.8, uWakeStampRadius * 1.35, d);
	    }

    float densitySourceWorld(vec3 pos) {
        vec2 fieldXZ = sourceWorldFieldXZ(pos);
        float win = windowProfile(fieldXZ);
        if (win <= 0.001) return 0.0;
        float vertical = sourceWorldVerticalProfile(pos.y);
        if (vertical <= 0.001) return 0.0;
        // Wake героя: warp домена (расталкивание узора к краям тоннеля) + вырез.
        vec3 wake = wakeSample(fieldXZ);
        vec3 posW = vec3(pos.x + wake.x, pos.y, pos.z + wake.y);
        vec3 p = sourceWorldSpace(posW);
        float centerK = centerProfile(fieldXZ);
        // Амплитуда sourceFbm мала (~0..0.47), поэтому body усиливается для контраста,
        // а coverage двигает iso-порог в рабочем диапазоне модели.
        float body = -sourceMap(p) + mix(0.08, 0.55, clamp(uCoverage, 0.0, 1.0));
        // Доп. октава того же sourceFbm: рваный край и внутренняя структура (detail slider).
        body += (sourceFbm(p * 0.7) - 0.22) * (0.35 + uDetail * 0.65) * mix(0.55, 1.0, centerK);
        float gap = texNoise2(p.xz * 0.16 + 43.7);
        body -= (1.0 - smoothstep(0.3, 0.72, gap)) * clamp(uOpenSky, 0.0, 1.0) * 0.55;
        float den = clamp(body * 1.8, 0.0, 1.0) * vertical * win;
	        den *= clamp(1.0 - wake.z * uWakeStrength, 0.0, 1.0);
	        if (uWakeTint > 0.5) {
	            // Debug «цветной дым»: тоннель заполняется дымкой, чтобы путь героя
	            // был виден с любого ракурса (подкрашивается в march-цикле).
	            den = max(den, wake.z * wakeTrailTintMask(fieldXZ) * 0.35 * vertical * win);
	        }
	        return den;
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
        vec3 wake = wakeSample(fieldXZ);
        vec3 posW = vec3(pos.x + wake.x, pos.y, pos.z + wake.y);
        vec3 p = sourceWorldSpace(posW);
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
        float den = smoothstep(0.0, edge, body) * vertical * win;
	        den *= clamp(1.0 - wake.z * uWakeStrength, 0.0, 1.0);
	        if (uWakeTint > 0.5) {
	            den = max(den, wake.z * wakeTrailTintMask(fieldXZ) * 0.35 * vertical * win);
	        }
	        return den;
	    }

    vec4 renderSourceWorld(vec3 ro, vec3 rd, float tStart, float tEnd) {
        vec4 acc = vec4(0.0);
        if (tEnd <= tStart) return acc;
        float mood = sourceMood();
        vec3 lgt = sourceLightDir();
        vec3 bgc = sourceSkyColor(rd);
        float steps = clamp(uSteps, 8.0, 96.0);
        float baseStep = (tEnd - tStart) / steps;
        float t = tStart + baseStep * stableJitter();
        for (int i = 0; i < 96; i++) {
            if (float(i) >= steps || acc.a > 0.985 || t > tEnd) break;
            vec3 pos = ro + rd * t;
            float signedModel = step(0.5, uDensityModel);
            float den = densitySourceWorld(pos);
            if (uDensityModel > 0.5) {
                den = densitySourceWorldSigned(pos, t);
            }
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
                vec3 col = mix(vec3(0.8, 0.75, 0.85), vec3(0.0), denCol);
                col *= mix(
                    bgc * bgc * 2.5,
                    mix(vec3(0.1, 0.2, 0.55), vec3(0.8, 0.85, 0.9), mood * 0.4),
                    clamp(-(denCol * 40.0) * p.y * 0.03 - mood * 0.5, 0.0, 1.0)
                );
                col += clamp((1.0 - denCol * 6.0) + p.y * 0.13 + 0.55, 0.0, 1.0) * 0.35 * mix(bgc, vec3(1.0), 0.7);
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
                vec3 artCol = mix(uColorLow, uColorMid, heightLight);
                artCol = mix(artCol, uColorHigh, smoothstep(0.58, 1.0, heightLight) * 0.42);
                col = mix(col, artCol, 0.38);
                col += uColorHigh * smoothstep(0.0, 0.36, 1.0 - denCol) * 0.06;
                col *= mix(1.0, shade, clamp(uLightK * 0.5, 0.0, 1.0));
                col *= uExposure;
	                if (uWakeTint > 0.5) {
	                    // Debug «цветной дым»: маджентовый шлейф по пути героя.
	                    vec2 tintFieldXZ = sourceWorldFieldXZ(pos);
	                    float wakeK = wakeSample(tintFieldXZ).z * wakeTrailTintMask(tintFieldXZ);
	                    col = mix(col, vec3(1.0, 0.16, 0.82), clamp(wakeK * 1.6, 0.0, 1.0) * 0.85);
	                }
                float fogK = uFog * smoothstep(uFar * 0.35, uFar, t);
                col = mix(col, uFogColor, fogK);
                float farFade = 1.0 - smoothstep(uFar * 0.9, uFar, t);
                float a = (1.0 - exp(-den * uOpacity * localStep * 0.8)) * farFade;
                acc.rgb += col * a * (1.0 - acc.a);
                acc.a += a * (1.0 - acc.a);
            }
            t += localStep;
        }
        return acc;
    }

    void main() {
        if (uMode > 3.5 && uMode < 4.5) {
            gl_FragColor = renderSourceReference(vUv * uResolution, uResolution);
            return;
        }

        vec2 ndc = vUv * 2.0 - 1.0;
        vec2 screenP = vUv - 0.5;
        screenP.x *= uResolution.x / max(1.0, uResolution.y);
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
            gl_FragColor = vec4(vec3(shade), 1.0);
            return;
        }

        // Пересечение луча с расширенным slab: сама density мягко гасится за uBottom/uTop.
        float tStart = 0.0;
        float tEnd = min(tScene, uFar);
        float span = max(0.05, uTop - uBottom);
        float slabSoft = span * mix(0.08, 0.48, clamp(uHeightSoftness, 0.0, 1.0));
        float marchBottom = uBottom - slabSoft;
        float marchTop = uTop + slabSoft;
        if (abs(rayDir.y) > 0.0001) {
            float tBot = (marchBottom - rayOrigin.y) / rayDir.y;
            float tTop = (marchTop - rayOrigin.y) / rayDir.y;
            tStart = max(0.0, min(tBot, tTop));
            tEnd = min(tEnd, max(tBot, tTop));
        } else if (rayOrigin.y < marchBottom || rayOrigin.y > marchTop) {
            tEnd = -1.0;
        }

        vec4 acc = vec4(0.0);
#ifdef CLOUD_LEGACY_MODES
        if (uMode < 0.5) {
            float fastMaxSteps = uQuality < 0.5 ? 8.0 : (uQuality > 1.5 ? 24.0 : 14.0);
            acc = renderFastField(rayOrigin, rayDir, tStart, tEnd, fastMaxSteps);
        } else if (uMode < 1.5) {
            acc = renderFlowVolume(rayOrigin, rayDir, tStart, tEnd);
        } else if (uMode < 2.5) {
            acc = renderRaymarchDebug(rayOrigin, rayDir, tStart, tEnd);
        } else if (uMode < 3.5) {
            acc = renderSourceClouds(rayOrigin, rayDir, tStart, tEnd);
        } else {
            acc = renderSourceWorld(rayOrigin, rayDir, tStart, tEnd);
        }
#else
        // Нормализатор оставляет только source_world (5); reference (4) уходит
        // ранним return в main() выше.
        acc = renderSourceWorld(rayOrigin, rayDir, tStart, tEnd);
#endif

        if (uDebugView >= 2.5) {
            // density debug: накопленная плотность.
            gl_FragColor = vec4(vec3(acc.a), 1.0);
            return;
        }

        if (uMode >= 2.5 && !hasSceneDepth && uDebugView < 0.5) {
            vec3 sky = sourceSkyColor(rayDir) + sourceWorldSunFlare(screenP, rayDir);
            gl_FragColor = vec4(sky * (1.0 - acc.a) + acc.rgb, 1.0);
            return;
        }
        // premultiplied rgb + alpha; composite: scene*(1-a)+rgb.
        gl_FragColor = acc;
    }
`;

const COMPOSITE_VERTEX = MARCH_VERTEX;

const COMPOSITE_FRAGMENT = `
    uniform sampler2D tScene;
    uniform sampler2D tCloud;
    uniform float uHasCloud;
    uniform float uDebugView;
    varying vec2 vUv;

    void main() {
        vec4 scene = texture2D(tScene, vUv);
        if (uHasCloud < 0.5) {
            gl_FragColor = scene;
            return;
        }
        vec4 cloud = texture2D(tCloud, vUv);
        if (uDebugView >= 0.5) {
            // cloud_only / depth / density: показываем march-выход как есть.
            gl_FragColor = vec4(cloud.rgb, 1.0);
            return;
        }
        gl_FragColor = vec4(scene.rgb * (1.0 - cloud.a) + cloud.rgb, scene.a);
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

    private readonly _cloudTarget: WebGLRenderTarget;
    private readonly _marchMaterial: ShaderMaterial;
    private readonly _compositeMaterial: ShaderMaterial;
    private readonly _marchQuad: FullScreenQuad;
    private readonly _compositeQuad: FullScreenQuad;
    private readonly _noiseTexture: Texture;
    private readonly _ditherTexture: Texture;
    private readonly _windowCenter = new Vector2();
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
                uOpacity: { value: 1 },
                uLightK: { value: 1.6 },
                uShadowK: { value: 0.45 },
                uFog: { value: 0.35 },
                uFar: { value: 90 },
                uDepthBias: { value: 0.05 },
                uDitherStrength: { value: 0.35 },
                uEdgeFix: { value: 0.18 },
                uDebugView: { value: 0 },
                uMood: { value: 0.58 },
                uExposure: { value: 1 },
                uWindDir: { value: new Vector2(0.8387, -0.5446) },
                uRefMouse: { value: new Vector2(0, 0.58) },
                uRefTime: { value: 0 },
                uFogColor: { value: new Color("#8fb0d8") },
                uSunDir: { value: new Vector3(-0.45, 0.28, 0.72).normalize() },
                uSunGlow: { value: 1 },
                uSunFlare: { value: 0.85 },
                uSunScreen: { value: new Vector2(999, 999) },
                uSunVisible: { value: 0 },
                uColorLow: { value: new Color() },
                uColorMid: { value: new Color() },
                uColorHigh: { value: new Color() },
	                uWakeTex: { value: null },
	                uWakeCenter: { value: new Vector2() },
	                uWakeSize: { value: 0 },
	                uWakeStrength: { value: 0 },
	                uWakeStampCenter: { value: new Vector2() },
	                uWakeStampRadius: { value: 0 },
	                uWakePush: { value: 0 },
	                uWakeTint: { value: 0 },
            },
            vertexShader: MARCH_VERTEX,
            fragmentShader: MARCH_FRAGMENT,
            blending: NoBlending,
            depthTest: false,
            depthWrite: false,
        });

        this._compositeMaterial = new ShaderMaterial({
            uniforms: {
                tScene: { value: null },
                tCloud: { value: null },
                uHasCloud: { value: 0 },
                uDebugView: { value: 0 },
            },
            vertexShader: COMPOSITE_VERTEX,
            fragmentShader: COMPOSITE_FRAGMENT,
            blending: NoBlending,
            depthTest: false,
            depthWrite: false,
        });

        this._marchQuad = new FullScreenQuad(this._marchMaterial);
        this._compositeQuad = new FullScreenQuad(this._compositeMaterial);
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
    }

    // Художественные uniforms + привязка к field-space; вызывается CloudField-ом каждый кадр.
    syncFromField(
        config: CloudFieldConfig,
        worldField: WorldField,
        time: number,
        fogColor: string,
        fieldShift: Vector3,
        wake: {
            texture: Texture;
            centerFieldX: number;
            centerFieldZ: number;
            sizeWorld: number;
            strength: number;
            stampFieldX: number;
            stampFieldZ: number;
            stampRadiusWorld: number;
        } | null = null,
    ) {
        // Phase 5d: wake-поле героя. Без wake — strength 0, ветка в шейдере мертва.
        // strength=1 → полный вырез плотности на оси следа (иначе в полупрозрачной
        // дымке тоннель неразличим).
        const wu = this._marchMaterial.uniforms;
        wu.uWakeTex.value = wake?.texture ?? null;
        wu.uWakeStrength.value = wake ? Math.max(0, Math.min(1.5, wake.strength)) : 0;
        wu.uWakePush.value = wake ? Math.max(0, Math.min(2, config.hero_wake_push)) : 0;
        wu.uWakeTint.value = wake && config.hero_wake_tint === true ? 1 : 0;
        if (wake) {
            (wu.uWakeCenter.value as Vector2).set(wake.centerFieldX, wake.centerFieldZ);
            wu.uWakeSize.value = wake.sizeWorld;
            (wu.uWakeStampCenter.value as Vector2).set(wake.stampFieldX, wake.stampFieldZ);
            wu.uWakeStampRadius.value = Math.max(0, wake.stampRadiusWorld);
        } else {
            (wu.uWakeStampCenter.value as Vector2).set(0, 0);
            wu.uWakeStampRadius.value = 0;
        }

        this.activeScale = config.screen_scale;
        this.activeSteps = config.screen_steps;
        this.activeMode = config.screen_mode;
        this.enabled = config.enabled && config.screen_enabled;
        if (!this.enabled) {
            this.depthOk = false;
            this.cloudMs = 0;
            this._lastSyncTime = null;
            return;
        }

        if (this._scale !== config.screen_scale) {
            this._scale = config.screen_scale;
            this._applyCloudTargetSize();
        }

        const u = this._marchMaterial.uniforms;
        // field = world - origin - shift: паттерн прибит к field-space и едет вместе с миром.
        (u.uFieldOffset.value as Vector2).set(
            worldField.origin.x + fieldShift.x,
            worldField.origin.z + fieldShift.z,
        );
        const cameraPos = u.uCamPos.value as Vector3;
        worldField.worldToFieldXZ(cameraPos.x, cameraPos.z, this._windowCenter);
        (u.uWindowCenter.value as Vector2).copy(this._windowCenter);
        const chunkSize = Math.max(0.25, Number(worldField.chunkConfig.chunkSize) || 1);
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
        u.uMode.value = config.screen_mode === "source_reference"
            ? 4
            : config.screen_mode === "source_world"
                ? 5
                : config.screen_mode === "flow_volume"
                    ? 1
                    : config.screen_mode === "raymarch_debug"
                        ? 2
                        : config.screen_mode === "source_clouds"
                            ? 3
                            : 0;
        u.uBottom.value = worldField.origin.y + config.altitude - config.height * 0.5;
        u.uTop.value = worldField.origin.y + config.altitude + config.height * 0.5;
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
        u.uWind.value = config.screen_wind;
        u.uOpacity.value = config.screen_opacity;
        u.uLightK.value = config.screen_light;
        u.uShadowK.value = config.screen_shadow;
        u.uFog.value = config.screen_fog;
        u.uFar.value = Math.max(chunkSize * 2, config.screen_far_chunks * chunkSize);
        u.uDepthBias.value = config.screen_depth_bias;
        u.uDitherStrength.value = config.screen_dither_strength;
        u.uEdgeFix.value = config.screen_edge_fix;
        u.uMood.value = config.screen_mood;
        u.uExposure.value = config.screen_exposure;
        const windRad = (config.screen_wind_dir * Math.PI) / 180;
        (u.uWindDir.value as Vector2).set(Math.cos(windRad), Math.sin(windRad));
        const sunElevationRad = (config.screen_sun_elevation * Math.PI) / 180;
        const sunAzimuthRad = (config.screen_sun_azimuth * Math.PI) / 180;
        const sunH = Math.cos(sunElevationRad);
        const sunDir = u.uSunDir.value as Vector3;
        sunDir.set(
            Math.cos(sunAzimuthRad) * sunH,
            Math.sin(sunElevationRad),
            Math.sin(sunAzimuthRad) * sunH,
        ).normalize();
        u.uSunGlow.value = config.screen_sun_glow;
        u.uSunFlare.value = config.screen_sun_flare;
        const camera = this._lastCamera;
        const sunScreen = u.uSunScreen.value as Vector2;
        if (camera) {
            this._sunProjectedPoint.copy(u.uCamPos.value as Vector3).add(sunDir).project(camera);
            const aspect = this._baseHeight > 0 ? this._baseWidth / this._baseHeight : 1;
            sunScreen.set(this._sunProjectedPoint.x * 0.5 * aspect, this._sunProjectedPoint.y * 0.5);
            this._sunViewDir.copy(sunDir).transformDirection(this._cameraWorldInverse);
            u.uSunVisible.value = this._sunViewDir.z < -0.001 ? 1 : 0;
        } else {
            sunScreen.set(999, 999);
            u.uSunVisible.value = 0;
        }
        u.uDebugView.value = config.screen_debug_view === "cloud_only"
            ? 1
            : config.screen_debug_view === "depth"
                ? 2
                : config.screen_debug_view === "density"
                    ? 3
                    : 0;
        (u.uFogColor.value as Color).set(fogColor);
        (u.uColorLow.value as Color).set(config.color_low);
        (u.uColorMid.value as Color).set(config.color_mid);
        (u.uColorHigh.value as Color).set(config.color_high);
        this._compositeMaterial.uniforms.uDebugView.value = u.uDebugView.value;
    }

    render(renderer: WebGLRenderer, writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget) {
        const startedAt = typeof performance !== "undefined" ? performance.now() : 0;
        const depthTexture = (readBuffer as any).depthTexture ?? null;
        this.depthOk = !!depthTexture;
        const isReferenceMode = Math.abs(Number(this._marchMaterial.uniforms.uMode.value) - 4) < 0.5;
        const shouldRenderCloud = !!depthTexture || isReferenceMode;

        if (shouldRenderCloud) {
            // 1. March облаков в уменьшенный RT.
            this._marchMaterial.uniforms.uDepth.value = depthTexture;
            renderer.setRenderTarget(this._cloudTarget);
            this._marchQuad.render(renderer);
        }

        // 2. Композит поверх цвета сцены (или прозрачный blit при отсутствии depth).
        this._compositeMaterial.uniforms.tScene.value = readBuffer.texture;
        this._compositeMaterial.uniforms.tCloud.value = this._cloudTarget.texture;
        this._compositeMaterial.uniforms.uHasCloud.value = shouldRenderCloud ? 1 : 0;
        renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
        this._compositeQuad.render(renderer);
        this.cloudMs = startedAt > 0 && typeof performance !== "undefined"
            ? performance.now() - startedAt
            : 0;
    }

    dispose() {
        this._cloudTarget.dispose();
        this._noiseTexture.dispose();
        this._ditherTexture.dispose();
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
    }
}
