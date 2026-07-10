function replaceOnce(source: string, needle: string, replacement: string) {
    const first = source.indexOf(needle);
    if (first < 0) {
        throw new Error(`[CloudFieldStateShader] marker not found: ${needle.slice(0, 72)}`);
    }
    if (source.indexOf(needle, first + needle.length) >= 0) {
        throw new Error(`[CloudFieldStateShader] marker is not unique: ${needle.slice(0, 72)}`);
    }
    return source.slice(0, first) + replacement + source.slice(first + needle.length);
}

const STATE_UNIFORMS = `    uniform sampler2D uStateTexture;
    uniform vec2 uStateCenter;
    uniform float uStateWorldSize;
    uniform float uStateDebugView;
    uniform float uStateTurbulence;
`;

const STATE_DENSITY_FUNCTIONS = `
    vec4 cloudStateSample(vec3 pos) {
        vec2 fieldXZ = sourceWorldFieldXZ(pos);
        vec2 uv = (fieldXZ - uStateCenter) / max(1.0, uStateWorldSize) + 0.5;
        if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) {
            return vec4(1.0, 0.5, 0.0, 0.0);
        }
        return texture2D(uStateTexture, uv);
    }

    float cloudStateMask(vec4 state) {
        float coverage = smoothstep(0.025, 0.58, state.r);
        return coverage * (1.0 - clamp(state.a, 0.0, 1.0));
    }

    vec3 cloudStateWarpPosition(vec3 pos, vec4 state) {
        float turbulence = state.b * uStateTurbulence;
        vec2 direction = vec2(
            sin(pos.z * 0.071 + state.g * 6.2831),
            cos(pos.x * 0.067 - state.g * 5.173)
        );
        pos.xz += direction * turbulence * 1.35;
        return pos;
    }

    float densitySourceWorldState(vec3 pos) {
        vec4 state = cloudStateSample(pos);
        float mask = cloudStateMask(state);
        if (mask <= 0.003) return 0.0;
        return densitySourceWorld(cloudStateWarpPosition(pos, state)) * mask;
    }

    float densitySourceWorldSignedState(vec3 pos, float t) {
        vec4 state = cloudStateSample(pos);
        float mask = cloudStateMask(state);
        if (mask <= 0.003) return 0.0;
        return densitySourceWorldSigned(cloudStateWarpPosition(pos, state), t) * mask;
    }

    float densitySourceWorldLightState(vec3 pos) {
        vec4 state = cloudStateSample(pos);
        float mask = cloudStateMask(state);
        if (mask <= 0.003) return 0.0;
        return densitySourceWorldLight(cloudStateWarpPosition(pos, state)) * mask;
    }

    float densitySourceWorldSignedLightState(vec3 pos) {
        vec4 state = cloudStateSample(pos);
        float mask = cloudStateMask(state);
        if (mask <= 0.003) return 0.0;
        return densitySourceWorldSignedLight(cloudStateWarpPosition(pos, state)) * mask;
    }

`;

const STATE_DEBUG_TINT = `                if (uStateDebugView > 0.5) {
                    vec4 stateDebug = cloudStateSample(pos);
                    if (uStateDebugView < 1.5) {
                        col = mix(col, vec3(0.12, 0.95, 0.32), clamp(stateDebug.r, 0.0, 1.0) * 0.72);
                    } else if (uStateDebugView < 2.5) {
                        col = mix(col, vec3(1.0, 0.16, 0.08), clamp(stateDebug.a, 0.0, 1.0) * 0.88);
                    } else {
                        col = mix(col, vec3(0.12, 0.48, 1.0), clamp(stateDebug.b, 0.0, 1.0) * 0.82);
                    }
                }
                col *= uExposure;`;

export function createCloudFieldStateFragment(stableFragment: string) {
    let fragment = replaceOnce(
        stableFragment,
        "    uniform float uDebugView;\n",
        `    uniform float uDebugView;\n${STATE_UNIFORMS}`,
    );
    fragment = replaceOnce(
        fragment,
        "    vec4 renderSourceWorld(vec3 ro, vec3 rd, float tStart, float tEnd) {\n",
        `${STATE_DENSITY_FUNCTIONS}    vec4 renderSourceWorld(vec3 ro, vec3 rd, float tStart, float tEnd) {\n`,
    );
    fragment = replaceOnce(
        fragment,
        "                den = densitySourceWorldSigned(pos, t);\n",
        "                den = densitySourceWorldSignedState(pos, t);\n",
    );
    fragment = replaceOnce(
        fragment,
        "                den = densitySourceWorld(pos);\n",
        "                den = densitySourceWorldState(pos);\n",
    );
    fragment = replaceOnce(
        fragment,
        "                        ? densitySourceWorldSignedLight(pos + lgt * lightStep)\n                        : densitySourceWorldLight(pos + lgt * lightStep);\n",
        "                        ? densitySourceWorldSignedLightState(pos + lgt * lightStep)\n                        : densitySourceWorldLightState(pos + lgt * lightStep);\n",
    );
    fragment = replaceOnce(
        fragment,
        "                col *= uExposure;",
        STATE_DEBUG_TINT,
    );
    return fragment;
}
