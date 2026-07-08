import {
    Camera,
    Color,
    DataTexture,
    LinearFilter,
    Matrix4,
    NoBlending,
    RGBAFormat,
    RepeatWrapping,
    ShaderMaterial,
    Texture,
    UnsignedByteType,
    Vector2,
    Vector3,
    WebGLRenderer,
    WebGLRenderTarget,
} from "three";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass";

import { WorldField } from "../WorldField/WorldField";
import { CloudFieldConfig, CloudFieldScreenMode } from "./CloudFieldConfig";

function random01(seed: number) {
    const v = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
    return v - Math.floor(v);
}

function createCloudNoiseTexture(size = 256) {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const i = (y * size + x) * 4;
            const s = x + y * size;
            data[i] = Math.floor(random01(s + 11.13) * 255);
            data[i + 1] = Math.floor(random01(s + 73.91) * 255);
            data[i + 2] = Math.floor(random01(s + 151.37) * 255);
            data[i + 3] = Math.floor(random01(s + 269.53) * 255);
        }
    }

    const texture = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.minFilter = LinearFilter;
    texture.magFilter = LinearFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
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
    uniform vec3 uFogColor;
    uniform vec3 uSunDir;
    uniform vec3 uColorLow;
    uniform vec3 uColorMid;
    uniform vec3 uColorHigh;
    varying vec2 vUv;
    const float NOISE_TEX_SIZE = 256.0;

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
        return mix(0.5, hash12(floor(gl_FragCoord.xy)), clamp(uDitherStrength, 0.0, 1.0));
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

    void main() {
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
        float tScene = 1e9;
        if (zRaw < 0.99999) {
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
        if (uMode < 0.5) {
            float fastMaxSteps = uQuality < 0.5 ? 8.0 : (uQuality > 1.5 ? 24.0 : 14.0);
            acc = renderFastField(rayOrigin, rayDir, tStart, tEnd, fastMaxSteps);
        } else if (uMode < 1.5) {
            acc = renderFlowVolume(rayOrigin, rayDir, tStart, tEnd);
        } else {
            acc = renderRaymarchDebug(rayOrigin, rayDir, tStart, tEnd);
        }

        if (uDebugView >= 2.5) {
            // density debug: накопленная плотность.
            gl_FragColor = vec4(vec3(acc.a), 1.0);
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
    activeSteps = 14;
    activeScale = 0.5;
    activeMode: CloudFieldScreenMode = "fast_field";

    private readonly _cloudTarget: WebGLRenderTarget;
    private readonly _marchMaterial: ShaderMaterial;
    private readonly _compositeMaterial: ShaderMaterial;
    private readonly _marchQuad: FullScreenQuad;
    private readonly _compositeQuad: FullScreenQuad;
    private readonly _noiseTexture: Texture;
    private readonly _windowCenter = new Vector2();
    private _baseWidth = 1;
    private _baseHeight = 1;
    private _scale = 0.5;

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
        this._noiseTexture = createCloudNoiseTexture();

        this._marchMaterial = new ShaderMaterial({
            uniforms: {
                uDepth: { value: null },
                uNoiseTex: { value: this._noiseTexture },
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
                uSteps: { value: 14 },
                uQuality: { value: 1 },
                uFrequency: { value: 0.02 },
                uCoverage: { value: 0.45 },
                uOpenSky: { value: 0.36 },
                uSoftness: { value: 0.2 },
                uWarp: { value: 0.8 },
                uDetail: { value: 0.6 },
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
                uFogColor: { value: new Color("#8fb0d8") },
                uSunDir: { value: new Vector3(-0.45, 0.28, 0.72).normalize() },
                uColorLow: { value: new Color() },
                uColorMid: { value: new Color() },
                uColorHigh: { value: new Color() },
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
        camera.updateMatrixWorld();
        const u = this._marchMaterial.uniforms;
        (u.uInvProj.value as Matrix4).copy((camera as any).projectionMatrixInverse);
        (u.uCamWorld.value as Matrix4).copy(camera.matrixWorld);
        (u.uCamPos.value as Vector3).setFromMatrixPosition(camera.matrixWorld);
        u.uIsOrtho.value = camera.type === "OrthographicCamera" ? 1 : 0;
    }

    // Художественные uniforms + привязка к field-space; вызывается CloudField-ом каждый кадр.
    syncFromField(config: CloudFieldConfig, worldField: WorldField, time: number, fogColor: string, fieldShift: Vector3) {
        this.activeScale = config.screen_scale;
        this.activeSteps = config.screen_steps;
        this.activeMode = config.screen_mode;
        this.enabled = config.enabled && config.screen_enabled;
        if (!this.enabled) {
            this.depthOk = false;
            this.cloudMs = 0;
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
        worldField.worldToFieldXZ(worldField.origin.x, worldField.origin.z, this._windowCenter);
        (u.uWindowCenter.value as Vector2).copy(this._windowCenter);
        u.uChunkSize.value = Math.max(0.25, Number(worldField.chunkConfig.chunkSize) || 1);
        u.uWindowChunks.value = config.chunk_window;
        u.uCenterChunks.value = config.center_chunk_window;
        u.uEdgeFadeChunks.value = config.edge_fade_chunks;
        u.uTime.value = time;
        u.uMode.value = config.screen_mode === "flow_volume"
            ? 1
            : config.screen_mode === "raymarch_debug"
                ? 2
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
        u.uWind.value = config.screen_wind;
        u.uOpacity.value = config.screen_opacity;
        u.uLightK.value = config.screen_light;
        u.uShadowK.value = config.screen_shadow;
        u.uFog.value = config.screen_fog;
        u.uFar.value = config.screen_far;
        u.uDepthBias.value = config.screen_depth_bias;
        u.uDitherStrength.value = config.screen_dither_strength;
        u.uEdgeFix.value = config.screen_edge_fix;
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

        if (depthTexture) {
            // 1. March облаков в уменьшенный RT.
            this._marchMaterial.uniforms.uDepth.value = depthTexture;
            renderer.setRenderTarget(this._cloudTarget);
            this._marchQuad.render(renderer);
        }

        // 2. Композит поверх цвета сцены (или прозрачный blit при отсутствии depth).
        this._compositeMaterial.uniforms.tScene.value = readBuffer.texture;
        this._compositeMaterial.uniforms.tCloud.value = this._cloudTarget.texture;
        this._compositeMaterial.uniforms.uHasCloud.value = depthTexture ? 1 : 0;
        renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
        this._compositeQuad.render(renderer);
        this.cloudMs = startedAt > 0 && typeof performance !== "undefined"
            ? performance.now() - startedAt
            : 0;
    }

    dispose() {
        this._cloudTarget.dispose();
        this._noiseTexture.dispose();
        this._marchMaterial.dispose();
        this._compositeMaterial.dispose();
        this._marchQuad.dispose();
        this._compositeQuad.dispose();
    }

    private _applyCloudTargetSize() {
        this.renderWidth = Math.max(1, Math.floor(this._baseWidth * this._scale));
        this.renderHeight = Math.max(1, Math.floor(this._baseHeight * this._scale));
        this._cloudTarget.setSize(this.renderWidth, this.renderHeight);
    }
}
