function replaceOnce(source: string, needle: string, replacement: string) {
    const first = source.indexOf(needle);
    if (first < 0) {
        throw new Error(`[CloudFieldExperimentalLodShader] marker not found: ${needle.slice(0, 64)}`);
    }
    if (source.indexOf(needle, first + needle.length) >= 0) {
        throw new Error(`[CloudFieldExperimentalLodShader] marker is not unique: ${needle.slice(0, 64)}`);
    }
    return source.slice(0, first) + replacement + source.slice(first + needle.length);
}

const EXPERIMENTAL_UNIFORMS = `    uniform float uExpNearEnd;
    uniform float uExpMidEnd;
    uniform float uExpMidStepScale;
    uniform float uExpFarStepScale;
    uniform float uExpMidShadowScale;
    uniform float uExpFarShadowScale;
    uniform float uExpDebug;
    uniform vec3 uExpNearColor;
    uniform vec3 uExpMidColor;
    uniform vec3 uExpFarColor;
`;

const EXPERIMENTAL_RENDER_FUNCTION = `    float experimentalZoneAtDistance(float t) {
        if (t < uExpNearEnd) return 0.0;
        if (t < uExpMidEnd) return 1.0;
        return 2.0;
    }

    float experimentalZoneStepScale(float zone) {
        if (zone < 0.5) return 1.0;
        if (zone < 1.5) return uExpMidStepScale;
        return uExpFarStepScale;
    }

    float experimentalZoneShadowScale(float zone) {
        if (zone < 0.5) return 1.0;
        if (zone < 1.5) return uExpMidShadowScale;
        return uExpFarShadowScale;
    }

    vec3 experimentalZoneColor(float zone) {
        if (zone < 0.5) return uExpNearColor;
        if (zone < 1.5) return uExpMidColor;
        return uExpFarColor;
    }

    vec4 renderSourceWorldExperimental(vec3 ro, vec3 rd, float tStart, float tEnd) {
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
            float den;
            if (uDensityModel > 0.5) {
                den = densitySourceWorldSigned(pos, t);
            } else {
                den = densitySourceWorld(pos);
            }

            float zone = experimentalZoneAtDistance(t);
            float lodK = sourceWorldLodK(t);
            float localStep = baseStep
                * mix(1.22, 0.58, smoothstep(0.02, 0.42, den))
                * mix(1.0, 1.0 + lodK * 0.62, signedModel)
                * experimentalZoneStepScale(zone);
            if (den > 0.004) {
                vec3 p = sourceWorldSpace(pos);
                float denCol = den * 0.55;
                vec3 col = mix(vec3(0.8, 0.75, 0.85), vec3(0.0), denCol);
                col *= mix(
                    bgc * bgc * 2.5,
                    mix(vec3(0.1, 0.2, 0.55), vec3(0.8, 0.85, 0.9), mood * 0.4),
                    clamp(-(denCol * 40.0) * p.y * 0.03 - mood * 0.5, 0.0, 1.0)
                );
                col += clamp((1.0 - denCol * 6.0) + p.y * 0.13 + 0.55, 0.0, 1.0) * 0.35 * mix(bgc, vec3(1.0), 0.7);

                float zoneShadowScale = experimentalZoneShadowScale(zone);
                float shade = 1.0;
                if (uShadowK * zoneShadowScale > 0.01 && lodK < 0.85) {
                    float lightStep = max(1.0, (uTop - uBottom) * 0.4);
                    float denSun = uDensityModel > 0.5
                        ? densitySourceWorldSignedLight(pos + lgt * lightStep)
                        : densitySourceWorldLight(pos + lgt * lightStep);
                    shade = smoothstep(0.32 + mood * 0.08, 0.0, denSun) * 0.85 + 0.15;
                    shade = mix(1.0, shade, clamp(uShadowK * zoneShadowScale, 0.0, 1.0));
                }
                float heightLight = clamp(0.18 + height01(pos.y) * 0.68 + den * 0.22, 0.0, 1.0);
                vec3 artCol = mix(uColorLow, uColorMid, heightLight);
                artCol = mix(artCol, uColorHigh, smoothstep(0.58, 1.0, heightLight) * 0.42);
                col = mix(col, artCol, 0.38);
                col += uColorHigh * smoothstep(0.0, 0.36, 1.0 - denCol) * 0.06;
                col *= mix(1.0, shade, clamp(uLightK * 0.5, 0.0, 1.0));
                col *= uExposure;
                float fogK = uFog * smoothstep(uFar * 0.35, uFar, t);
                col = mix(col, uFogColor, fogK);
                if (uExpDebug > 0.5) {
                    vec3 zoneColor = experimentalZoneColor(zone) * mix(0.58, 1.08, heightLight);
                    col = mix(col, zoneColor, 0.9);
                }
                float farFade = 1.0 - smoothstep(uFar * 0.9, uFar, t);
                float a = (1.0 - exp(-den * uOpacity * localStep * 0.8)) * farFade;
                acc.rgb += col * a * (1.0 - acc.a);
                acc.a += a * (1.0 - acc.a);
            }
            t += localStep;
        }
        return acc;
    }

`;

export function createCloudFieldExperimentalLodFragment(stableFragment: string) {
    let fragment = replaceOnce(
        stableFragment,
        "    uniform float uDebugView;\n",
        `    uniform float uDebugView;\n${EXPERIMENTAL_UNIFORMS}`,
    );
    fragment = replaceOnce(
        fragment,
        "    vec4 renderSourceWorld(vec3 ro, vec3 rd, float tStart, float tEnd) {\n",
        `${EXPERIMENTAL_RENDER_FUNCTION}    vec4 renderSourceWorld(vec3 ro, vec3 rd, float tStart, float tEnd) {\n`,
    );
    return replaceOnce(
        fragment,
        "        vec4 acc = renderSourceWorld(rayOrigin, rayDir, tStart, tEnd);\n",
        "        vec4 acc = renderSourceWorldExperimental(rayOrigin, rayDir, tStart, tEnd);\n",
    );
}
