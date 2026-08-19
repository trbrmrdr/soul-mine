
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
    // CLOUD_FIELD_WORLD_PARTIALS_HOOK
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
