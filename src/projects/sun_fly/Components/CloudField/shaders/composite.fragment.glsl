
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
