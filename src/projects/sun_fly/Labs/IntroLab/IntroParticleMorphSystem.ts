import * as THREE from "three";

import {
    INTRO_PHASE_NAMES,
    IntroLabConfig,
    getIntroEaseCode,
} from "./IntroLabConfig";
import { IntroTargetSet, createSeededRandom, hashStringToInt } from "./IntroCharacterTargetSampler";
import { INTRO_LAB_DEBUG_COLORS } from "./IntroLabDebugColors";

const INTRO_MOTION_GLSL = `
uniform float uT01;
uniform float uTimeSec;
uniform vec4 uPhaseStartA; // origin, birth, spread2d, spread3d
uniform vec4 uPhaseStartB; // graph, search, settle, reveal
uniform vec4 uPhaseStartC; // flash, unused...
uniform vec4 uPhaseEndA;
uniform vec4 uPhaseEndB;
uniform vec4 uPhaseEndC;
uniform vec4 uPhaseEnabledA;
uniform vec4 uPhaseEnabledB;
uniform vec4 uPhaseEnabledC;
uniform vec4 uPhaseEaseA;
uniform vec4 uPhaseEaseB;
uniform vec4 uPhaseEaseC;
uniform float uSpread2d;
uniform float uSpread3d;
uniform vec3 uNoiseAmp;
uniform vec3 uNoiseFrequency;
uniform float uNoiseSpeed;
uniform float uOrbitStrength;
uniform float uSettleStrength;
uniform float uFlashStrength;
uniform float uBoundsRadius;
uniform float uPulseStrength;
uniform vec4 uBirthCount;
uniform vec4 uBirthAt;
uniform float uBirthSizeBoost;
uniform float uBirthEase;
uniform vec3 uBaseColor;
uniform float uBaseIntensity;
uniform vec3 uRevealColorA;
uniform vec3 uRevealColorB;
uniform float uColorRevealStart;
uniform float uColorRevealStrength;
uniform vec4 uPhaseSizeMinA;
uniform vec4 uPhaseSizeMinB;
uniform vec4 uPhaseSizeMinC;
uniform vec4 uPhaseSizeMaxA;
uniform vec4 uPhaseSizeMaxB;
uniform vec4 uPhaseSizeMaxC;
uniform vec4 uPhaseBoundsStartXA;
uniform vec4 uPhaseBoundsStartXB;
uniform vec4 uPhaseBoundsStartXC;
uniform vec4 uPhaseBoundsStartYA;
uniform vec4 uPhaseBoundsStartYB;
uniform vec4 uPhaseBoundsStartYC;
uniform vec4 uPhaseBoundsStartZA;
uniform vec4 uPhaseBoundsStartZB;
uniform vec4 uPhaseBoundsStartZC;
uniform vec4 uPhaseBoundsEndXA;
uniform vec4 uPhaseBoundsEndXB;
uniform vec4 uPhaseBoundsEndXC;
uniform vec4 uPhaseBoundsEndYA;
uniform vec4 uPhaseBoundsEndYB;
uniform vec4 uPhaseBoundsEndYC;
uniform vec4 uPhaseBoundsEndZA;
uniform vec4 uPhaseBoundsEndZB;
uniform vec4 uPhaseBoundsEndZC;
uniform vec4 uPhaseRandomnessA;
uniform vec4 uPhaseRandomnessB;
uniform vec4 uPhaseRandomnessC;
uniform vec4 uPhasePulseA;
uniform vec4 uPhasePulseB;
uniform vec4 uPhasePulseC;
uniform vec4 uPhasePulseSpeedA;
uniform vec4 uPhasePulseSpeedB;
uniform vec4 uPhasePulseSpeedC;
uniform float uLineEarlyStrength;

attribute vec4 aSeed;
attribute float aSpawnRank;

varying float vAlpha;
varying float vLineAlpha;
varying float vRankGlow;
varying vec2 vPointSizeRange;
varying vec2 vPhasePulse;
varying vec3 vColor;

const float TWO_PI = 6.2831853;
const float M_PI = 3.14159265;

float segT(float t, float a, float b) {
    return clamp((t - a) / max(b - a, 1e-4), 0.0, 1.0);
}

float applyEase(float x, float easeCode) {
    float t = clamp(x, 0.0, 1.0);
    if (easeCode < 0.5) return t;
    if (easeCode < 1.5) return t * t * (3.0 - 2.0 * t);
    if (easeCode < 2.5) {
        return t < 0.5 ? 2.0 * t * t : 1.0 - pow(-2.0 * t + 2.0, 2.0) * 0.5;
    }
    if (easeCode < 3.5) {
        float f = 1.0 - t;
        return 1.0 - f * f * f;
    }
    return t * t * t;
}

float phaseT(float start, float end, float enabled, float easeCode) {
    if (enabled < 0.5) return 0.0;
    return applyEase(segT(uT01, start, end), easeCode);
}

float phaseRawT(float start, float end, float enabled) {
    if (enabled < 0.5) return 0.0;
    return segT(uT01, start, end);
}

float phaseWindow(float start, float end, float enabled) {
    if (enabled < 0.5) return 0.0;
    float width = min(0.025, max((end - start) * 0.25, 0.004));
    float enterK = start <= 0.0001 ? 1.0 : smoothstep(start, start + width, uT01);
    float leaveK = end >= 0.9999 ? 1.0 : 1.0 - smoothstep(end - width, end, uT01);
    return max(0.0, enterK * leaveK);
}

vec2 resolvePointSizeRange() {
    float w0 = phaseWindow(uPhaseStartA.x, uPhaseEndA.x, uPhaseEnabledA.x);
    float w1 = phaseWindow(uPhaseStartA.y, uPhaseEndA.y, uPhaseEnabledA.y);
    float w2 = phaseWindow(uPhaseStartA.z, uPhaseEndA.z, uPhaseEnabledA.z);
    float w3 = phaseWindow(uPhaseStartA.w, uPhaseEndA.w, uPhaseEnabledA.w);
    float w4 = phaseWindow(uPhaseStartB.x, uPhaseEndB.x, uPhaseEnabledB.x);
    float w5 = phaseWindow(uPhaseStartB.y, uPhaseEndB.y, uPhaseEnabledB.y);
    float w6 = phaseWindow(uPhaseStartB.z, uPhaseEndB.z, uPhaseEnabledB.z);
    float w7 = phaseWindow(uPhaseStartB.w, uPhaseEndB.w, uPhaseEnabledB.w);
    float w8 = phaseWindow(uPhaseStartC.x, uPhaseEndC.x, uPhaseEnabledC.x);
    float sumW = max(w0 + w1 + w2 + w3 + w4 + w5 + w6 + w7 + w8, 1e-4);
    float minSize = dot(uPhaseSizeMinA, vec4(w0, w1, w2, w3))
        + dot(uPhaseSizeMinB, vec4(w4, w5, w6, w7))
        + uPhaseSizeMinC.x * w8;
    float maxSize = dot(uPhaseSizeMaxA, vec4(w0, w1, w2, w3))
        + dot(uPhaseSizeMaxB, vec4(w4, w5, w6, w7))
        + uPhaseSizeMaxC.x * w8;
    return vec2(minSize / sumW, maxSize / sumW);
}

float resolvePhaseScalar(vec4 valuesA, vec4 valuesB, vec4 valuesC) {
    float w0 = phaseWindow(uPhaseStartA.x, uPhaseEndA.x, uPhaseEnabledA.x);
    float w1 = phaseWindow(uPhaseStartA.y, uPhaseEndA.y, uPhaseEnabledA.y);
    float w2 = phaseWindow(uPhaseStartA.z, uPhaseEndA.z, uPhaseEnabledA.z);
    float w3 = phaseWindow(uPhaseStartA.w, uPhaseEndA.w, uPhaseEnabledA.w);
    float w4 = phaseWindow(uPhaseStartB.x, uPhaseEndB.x, uPhaseEnabledB.x);
    float w5 = phaseWindow(uPhaseStartB.y, uPhaseEndB.y, uPhaseEnabledB.y);
    float w6 = phaseWindow(uPhaseStartB.z, uPhaseEndB.z, uPhaseEnabledB.z);
    float w7 = phaseWindow(uPhaseStartB.w, uPhaseEndB.w, uPhaseEnabledB.w);
    float w8 = phaseWindow(uPhaseStartC.x, uPhaseEndC.x, uPhaseEnabledC.x);
    float sumW = max(w0 + w1 + w2 + w3 + w4 + w5 + w6 + w7 + w8, 1e-4);
    float value = dot(valuesA, vec4(w0, w1, w2, w3))
        + dot(valuesB, vec4(w4, w5, w6, w7))
        + valuesC.x * w8;
    return value / sumW;
}

float resolvePhaseRawProgress() {
    float w0 = phaseWindow(uPhaseStartA.x, uPhaseEndA.x, uPhaseEnabledA.x);
    float w1 = phaseWindow(uPhaseStartA.y, uPhaseEndA.y, uPhaseEnabledA.y);
    float w2 = phaseWindow(uPhaseStartA.z, uPhaseEndA.z, uPhaseEnabledA.z);
    float w3 = phaseWindow(uPhaseStartA.w, uPhaseEndA.w, uPhaseEnabledA.w);
    float w4 = phaseWindow(uPhaseStartB.x, uPhaseEndB.x, uPhaseEnabledB.x);
    float w5 = phaseWindow(uPhaseStartB.y, uPhaseEndB.y, uPhaseEnabledB.y);
    float w6 = phaseWindow(uPhaseStartB.z, uPhaseEndB.z, uPhaseEnabledB.z);
    float w7 = phaseWindow(uPhaseStartB.w, uPhaseEndB.w, uPhaseEnabledB.w);
    float w8 = phaseWindow(uPhaseStartC.x, uPhaseEndC.x, uPhaseEnabledC.x);
    float sumW = max(w0 + w1 + w2 + w3 + w4 + w5 + w6 + w7 + w8, 1e-4);
    float value =
        phaseRawT(uPhaseStartA.x, uPhaseEndA.x, uPhaseEnabledA.x) * w0 +
        phaseRawT(uPhaseStartA.y, uPhaseEndA.y, uPhaseEnabledA.y) * w1 +
        phaseRawT(uPhaseStartA.z, uPhaseEndA.z, uPhaseEnabledA.z) * w2 +
        phaseRawT(uPhaseStartA.w, uPhaseEndA.w, uPhaseEnabledA.w) * w3 +
        phaseRawT(uPhaseStartB.x, uPhaseEndB.x, uPhaseEnabledB.x) * w4 +
        phaseRawT(uPhaseStartB.y, uPhaseEndB.y, uPhaseEnabledB.y) * w5 +
        phaseRawT(uPhaseStartB.z, uPhaseEndB.z, uPhaseEnabledB.z) * w6 +
        phaseRawT(uPhaseStartB.w, uPhaseEndB.w, uPhaseEnabledB.w) * w7 +
        phaseRawT(uPhaseStartC.x, uPhaseEndC.x, uPhaseEnabledC.x) * w8;
    return clamp(value / sumW, 0.0, 1.0);
}

vec3 resolvePhaseBounds() {
    vec3 startBounds = vec3(
        resolvePhaseScalar(uPhaseBoundsStartXA, uPhaseBoundsStartXB, uPhaseBoundsStartXC),
        resolvePhaseScalar(uPhaseBoundsStartYA, uPhaseBoundsStartYB, uPhaseBoundsStartYC),
        resolvePhaseScalar(uPhaseBoundsStartZA, uPhaseBoundsStartZB, uPhaseBoundsStartZC)
    );
    vec3 endBounds = vec3(
        resolvePhaseScalar(uPhaseBoundsEndXA, uPhaseBoundsEndXB, uPhaseBoundsEndXC),
        resolvePhaseScalar(uPhaseBoundsEndYA, uPhaseBoundsEndYB, uPhaseBoundsEndYC),
        resolvePhaseScalar(uPhaseBoundsEndZA, uPhaseBoundsEndZB, uPhaseBoundsEndZC)
    );
    return max(mix(startBounds, endBounds, resolvePhaseRawProgress()), vec3(0.001));
}

vec3 introResolve() {
    float originK = phaseT(uPhaseStartA.x, uPhaseEndA.x, uPhaseEnabledA.x, uPhaseEaseA.x);
    float birthRaw = phaseRawT(uPhaseStartA.y, uPhaseEndA.y, uPhaseEnabledA.y);
    float birthT = applyEase(birthRaw, uBirthEase);
    float spread2dK = phaseT(uPhaseStartA.z, uPhaseEndA.z, uPhaseEnabledA.z, uPhaseEaseA.z);
    float spread3dK = phaseT(uPhaseStartA.w, uPhaseEndA.w, uPhaseEnabledA.w, uPhaseEaseA.w);
    float graphK = phaseT(uPhaseStartB.x, uPhaseEndB.x, uPhaseEnabledB.x, uPhaseEaseB.x);
    float searchK = phaseT(uPhaseStartB.y, uPhaseEndB.y, uPhaseEnabledB.y, uPhaseEaseB.y);
    float revealK = phaseT(uPhaseStartB.w, uPhaseEndB.w, uPhaseEnabledB.w, uPhaseEaseB.w);
    float flashK = phaseT(uPhaseStartC.x, uPhaseEndC.x, uPhaseEnabledC.x, uPhaseEaseC.x);

    float settleStart = uPhaseStartB.z + aSeed.z * 0.5 * max(uPhaseEndB.z - uPhaseStartB.z, 1e-4);
    float settleRaw = uPhaseEnabledB.z < 0.5 ? 0.0 : segT(uT01, settleStart, uPhaseEndB.z);
    float settleCurve = pow(settleRaw, mix(1.7, 0.55, clamp(uSettleStrength, 0.0, 1.0)));
    float settleK = applyEase(settleCurve, uPhaseEaseB.z);

    float spawnAt = uBirthAt.w;
    if (aSpawnRank < uBirthCount.x) {
        spawnAt = uBirthAt.x;
    } else if (aSpawnRank < uBirthCount.y) {
        spawnAt = uBirthAt.y;
    } else if (aSpawnRank < uBirthCount.z) {
        spawnAt = uBirthAt.z;
    } else {
        spawnAt = mix(uBirthAt.z, uBirthAt.w, aSeed.w);
    }
    float originSpawnK = aSpawnRank < uBirthCount.x
        ? smoothstep(0.0, 0.18, originK)
        : 0.0;
    float birthSpawnK = smoothstep(spawnAt, min(spawnAt + 0.04, 1.0), birthT + 0.015);
    float postBirthK = clamp(max(max(spread2dK, spread3dK), max(max(graphK, searchK), max(settleK, max(revealK, flashK)))), 0.0, 1.0);
    float spawnK = uPhaseEnabledA.y < 0.5
        ? max(originSpawnK, postBirthK)
        : max(originSpawnK, birthSpawnK);

    float rankGlow = 0.0;
    if (aSpawnRank < uBirthCount.x) {
        rankGlow = 1.0;
    } else if (aSpawnRank < uBirthCount.y) {
        rankGlow = 0.68;
    } else if (aSpawnRank < uBirthCount.z) {
        rankGlow = 0.38;
    }
    rankGlow *= 1.0 - clamp(settleK + revealK, 0.0, 1.0);

    vec3 phaseBounds = resolvePhaseBounds();
    float phaseRandomness = clamp(resolvePhaseScalar(uPhaseRandomnessA, uPhaseRandomnessB, uPhaseRandomnessC), 0.0, 1.0);
    float phasePulseStrength = resolvePhaseScalar(uPhasePulseA, uPhasePulseB, uPhasePulseC);
    float phasePulseSpeed = resolvePhaseScalar(uPhasePulseSpeedA, uPhasePulseSpeedB, uPhasePulseSpeedC);

    vec3 targetDir = normalize(position + vec3(1e-5));
    vec3 targetBox = clamp(position / max(uBoundsRadius, 1e-4), vec3(-1.0), vec3(1.0)) * phaseBounds;
    vec3 randomBox = vec3(
        (aSeed.x * 2.0 - 1.0) * phaseBounds.x,
        (aSeed.y * 2.0 - 1.0) * phaseBounds.y,
        (aSeed.z * 2.0 - 1.0) * phaseBounds.z
    );
    float spreadXYBoost = 1.0 + spread2dK * uSpread2d * 0.08;
    float spreadZBoost = 1.0 + spread3dK * uSpread3d * 0.08;
    targetBox.xy *= spreadXYBoost;
    randomBox.xy *= spreadXYBoost;
    targetBox.z *= spreadZBoost;
    randomBox.z *= spreadZBoost;

    float earlySpreadK = clamp(max(birthT * 0.92, max(spread2dK, spread3dK)), 0.0, 1.0);
    float firstPointSplitK = aSpawnRank < uBirthCount.x
        ? smoothstep(uBirthAt.y, max(uBirthAt.w, uBirthAt.y + 0.001), birthT)
        : 1.0;
    vec3 phaseScatter = mix(targetBox, randomBox, phaseRandomness);
    if (aSpawnRank < uBirthCount.z) {
        vec3 rankScatter = phaseScatter;
        if (aSpawnRank < uBirthCount.y) {
            float side = aSpawnRank < uBirthCount.x ? -1.0 : 1.0;
            rankScatter = vec3(side * phaseBounds.x * 0.78, 0.0, 0.0);
        } else {
            float idx = max(aSpawnRank - uBirthCount.y, 0.0);
            float count = max(uBirthCount.z - uBirthCount.y, 1.0);
            float rankAng = idx / count * TWO_PI + aSeed.x * 0.25;
            rankScatter = vec3(
                cos(rankAng) * phaseBounds.x * 0.74,
                sin(rankAng) * phaseBounds.y * 0.74,
                (aSeed.z * 2.0 - 1.0) * phaseBounds.z * 0.55
            );
        }
        float rankBirthK = (1.0 - clamp(max(spread2dK, settleK), 0.0, 1.0))
            * (1.0 - smoothstep(uBirthAt.w, 1.0, birthT));
        phaseScatter = mix(phaseScatter, rankScatter, rankBirthK);
    }
    vec3 scatter = phaseScatter * earlySpreadK * firstPointSplitK;

    float nt = uTimeSec * uNoiseSpeed;
    vec3 ph = (targetDir * 0.85 + aSeed.xyz * 0.15) * 41.7;
    vec3 wander = vec3(
        sin(nt * uNoiseFrequency.x + ph.x) + 0.5 * sin(nt * (uNoiseFrequency.x + 1.37) + ph.y * 1.7),
        sin(nt * uNoiseFrequency.y + ph.y) + 0.5 * sin(nt * (uNoiseFrequency.y + 1.26) + ph.z * 1.9),
        sin(nt * uNoiseFrequency.z + ph.z) + 0.5 * sin(nt * (uNoiseFrequency.z + 0.56) + ph.x * 1.3)
    ) * 0.5;
    float noiseEnv = max(spread2dK, spread3dK) * (1.0 - settleK);
    scatter += wander * uNoiseAmp * noiseEnv;
    scatter += normalize(scatter + vec3(1e-5)) * phasePulseStrength * 0.018
        * sin(uTimeSec * (1.0 + phasePulseSpeed) + aSeed.y * TWO_PI)
        * spawnK * (1.0 - settleK);

    float orbitAng = uOrbitStrength * TWO_PI * searchK * (0.25 + 0.75 * aSeed.x);
    float cs = cos(orbitAng);
    float sn = sin(orbitAng);
    vec3 rp = vec3(cs * scatter.x + sn * scatter.z, scatter.y, -sn * scatter.x + cs * scatter.z);
    float len = max(length(rp), 1e-4);
    float targetBoxLen = max(length(targetBox), 1e-4);
    float shell = mix(len, targetBoxLen * (1.0 + 0.035 * aSeed.y), searchK * 0.72);
    vec3 shellPos = mix(rp * (shell / len), normalize(targetBox + vec3(1e-5)) * shell, 0.78);
    vec3 cur = mix(scatter, shellPos, searchK);

    vec3 pos = mix(cur, position, settleK);
    pos += normalize(position + vec3(1e-5)) * (0.004 * uPulseStrength * sin(uTimeSec * 2.0 + aSeed.x * TWO_PI)) * settleK;

    float flashWave = sin(min(flashK * 1.25, 1.0) * M_PI);
    pos += normalize(position + vec3(1e-5)) * flashK * flashK * (0.25 + 0.5 * aSeed.y) * 0.35 * uFlashStrength;
    float dissolve = 1.0 - smoothstep(0.3, 1.0, flashK);

    float colorGate = max(settleK, revealK);
    float colorK = smoothstep(uColorRevealStart, max(uColorRevealStart + 0.001, uPhaseEndB.w), uT01) * colorGate;
    colorK = clamp(colorK * uColorRevealStrength, 0.0, 1.0);
    vec3 milk = uBaseColor * uBaseIntensity;
    vec3 revealColor = mix(uRevealColorA, uRevealColorB, aSeed.y) * (uBaseIntensity + 0.25);
    vec3 resolvedColor = mix(milk, revealColor, colorK);
    resolvedColor = mix(resolvedColor, vec3(1.0) * (uBaseIntensity + uFlashStrength * 1.6), flashWave);

    float earlyLineK = clamp(max(birthT * 0.28, max(spread2dK, spread3dK) * 0.72) * uLineEarlyStrength, 0.0, 1.0);
    vAlpha = spawnK * dissolve;
    vLineAlpha = vAlpha * max(graphK, earlyLineK);
    vRankGlow = rankGlow;
    vPointSizeRange = resolvePointSizeRange();
    vPhasePulse = vec2(phasePulseStrength, phasePulseSpeed);
    vColor = resolvedColor * (1.0 + rankGlow * uBirthSizeBoost * 0.18);
    return pos;
}
`;

const POINTS_VERTEX = INTRO_MOTION_GLSL + `
uniform vec2 uPointSize;
uniform float uPixelRatio;
uniform float uViewScale;

void main() {
    vec3 pos = introResolve();
    float pulseStrength = uPulseStrength + vPhasePulse.x;
    float pulseSpeed = 3.1 + vPhasePulse.y;
    float pulse = 1.0 + pulseStrength * 0.22 * sin(uTimeSec * pulseSpeed + aSeed.w * TWO_PI);
    float rankSize = 1.0 + vRankGlow * uBirthSizeBoost;
    vec2 phaseSize = max(vPointSizeRange, vec2(0.2));
    float size = mix(phaseSize.x, phaseSize.y, aSeed.z) * pulse * rankSize;
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    float dist = max(-mv.z, 0.12);
    gl_PointSize = clamp(size * uPixelRatio * (uViewScale / dist), 0.5, 96.0 * uPixelRatio);
    gl_Position = projectionMatrix * mv;
}
`;

const POINTS_FRAGMENT = `
uniform float uWhiteCoreStrength;
varying float vAlpha;
varying float vRankGlow;
varying vec3 vColor;

void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv) * 2.0;
    float glow = exp(-d * d * 3.2);
    float core = smoothstep(0.34, 0.0, d);
    float a = (glow * 0.5 + core * 0.9) * vAlpha;
    if (a < 0.004) discard;
    vec3 color = mix(vColor, vec3(1.0), core * uWhiteCoreStrength);
    color *= 0.55 + 0.95 * core + vRankGlow * 0.22;
    gl_FragColor = vec4(color, a);
}
`;

const LINES_VERTEX = INTRO_MOTION_GLSL + `
void main() {
    vec3 pos = introResolve();
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`;

const LINES_FRAGMENT = `
uniform float uLineOpacity;
uniform float uLineIntensity;
varying float vLineAlpha;
varying vec3 vColor;

void main() {
    float a = vLineAlpha * uLineOpacity;
    if (a < 0.003) discard;
    gl_FragColor = vec4(vColor * uLineIntensity, a);
}
`;

type Edge = [number, number];

export class IntroParticleMorphSystem extends THREE.Group {
    private readonly _uniforms = {
        uT01: { value: 0 },
        uTimeSec: { value: 0 },
        uPhaseStartA: { value: new THREE.Vector4(0, 0.02, 0.16, 0.28) },
        uPhaseStartB: { value: new THREE.Vector4(0.36, 0.42, 0.54, 0.68) },
        uPhaseStartC: { value: new THREE.Vector4(0.84, 0, 0, 0) },
        uPhaseEndA: { value: new THREE.Vector4(0.055, 0.18, 0.3, 0.42) },
        uPhaseEndB: { value: new THREE.Vector4(0.55, 0.58, 0.72, 0.86) },
        uPhaseEndC: { value: new THREE.Vector4(1, 0, 0, 0) },
        uPhaseEnabledA: { value: new THREE.Vector4(1, 1, 1, 1) },
        uPhaseEnabledB: { value: new THREE.Vector4(1, 1, 1, 1) },
        uPhaseEnabledC: { value: new THREE.Vector4(1, 0, 0, 0) },
        uPhaseEaseA: { value: new THREE.Vector4(1, 1, 3, 1) },
        uPhaseEaseB: { value: new THREE.Vector4(1, 1, 1, 1) },
        uPhaseEaseC: { value: new THREE.Vector4(3, 0, 0, 0) },
        uSpread2d: { value: 2.6 },
        uSpread3d: { value: 2.2 },
        uNoiseAmp: { value: new THREE.Vector3(0.35, 0.3, 0.35) },
        uNoiseFrequency: { value: new THREE.Vector3(1.13, 0.97, 1.31) },
        uNoiseSpeed: { value: 0.9 },
        uOrbitStrength: { value: 0.85 },
        uSettleStrength: { value: 0.65 },
        uFlashStrength: { value: 1.1 },
        uBoundsRadius: { value: 1.6 },
        uPulseStrength: { value: 0.55 },
        uBirthCount: { value: new THREE.Vector4(1, 2, 6, 6000) },
        uBirthAt: { value: new THREE.Vector4(0, 0.28, 0.55, 0.94) },
        uBirthSizeBoost: { value: 2.4 },
        uBirthEase: { value: 1 },
        uBaseColor: { value: new THREE.Color("#fff8e8") },
        uBaseIntensity: { value: 1.2 },
        uRevealColorA: { value: new THREE.Color("#79d7ff") },
        uRevealColorB: { value: new THREE.Color("#ffd36c") },
        uColorRevealStart: { value: 0.58 },
        uColorRevealStrength: { value: 0.9 },
        uPhaseSizeMinA: { value: new THREE.Vector4(7.5, 4.4, 2.2, 1.8) },
        uPhaseSizeMinB: { value: new THREE.Vector4(1.5, 1.4, 1.2, 1.0) },
        uPhaseSizeMinC: { value: new THREE.Vector4(3.5, 0, 0, 0) },
        uPhaseSizeMaxA: { value: new THREE.Vector4(18, 12, 6.2, 5.2) },
        uPhaseSizeMaxB: { value: new THREE.Vector4(4.4, 3.8, 3.2, 2.8) },
        uPhaseSizeMaxC: { value: new THREE.Vector4(9.5, 0, 0, 0) },
        uPhaseBoundsStartXA: { value: new THREE.Vector4(0.015, 0.035, 0.34, 1.35) },
        uPhaseBoundsStartXB: { value: new THREE.Vector4(1.58, 1.35, 1.1, 0.34) },
        uPhaseBoundsStartXC: { value: new THREE.Vector4(0.08, 0, 0, 0) },
        uPhaseBoundsStartYA: { value: new THREE.Vector4(0.015, 0.035, 0.24, 0.82) },
        uPhaseBoundsStartYB: { value: new THREE.Vector4(1.02, 0.88, 0.7, 0.26) },
        uPhaseBoundsStartYC: { value: new THREE.Vector4(0.08, 0, 0, 0) },
        uPhaseBoundsStartZA: { value: new THREE.Vector4(0.015, 0.02, 0.08, 0.2) },
        uPhaseBoundsStartZB: { value: new THREE.Vector4(0.82, 0.68, 0.52, 0.22) },
        uPhaseBoundsStartZC: { value: new THREE.Vector4(0.08, 0, 0, 0) },
        uPhaseBoundsEndXA: { value: new THREE.Vector4(0.035, 0.34, 1.55, 1.7) },
        uPhaseBoundsEndXB: { value: new THREE.Vector4(1.35, 1.15, 0.34, 0.08) },
        uPhaseBoundsEndXC: { value: new THREE.Vector4(1.8, 0, 0, 0) },
        uPhaseBoundsEndYA: { value: new THREE.Vector4(0.035, 0.24, 0.92, 1.08) },
        uPhaseBoundsEndYB: { value: new THREE.Vector4(0.88, 0.74, 0.26, 0.08) },
        uPhaseBoundsEndYC: { value: new THREE.Vector4(1.2, 0, 0, 0) },
        uPhaseBoundsEndZA: { value: new THREE.Vector4(0.035, 0.08, 0.22, 0.92) },
        uPhaseBoundsEndZB: { value: new THREE.Vector4(0.68, 0.55, 0.22, 0.08) },
        uPhaseBoundsEndZC: { value: new THREE.Vector4(0.9, 0, 0, 0) },
        uPhaseRandomnessA: { value: new THREE.Vector4(0.02, 0.36, 0.28, 0.2) },
        uPhaseRandomnessB: { value: new THREE.Vector4(0.08, 0.06, 0.03, 0.02) },
        uPhaseRandomnessC: { value: new THREE.Vector4(0.18, 0, 0, 0) },
        uPhasePulseA: { value: new THREE.Vector4(1.1, 1.35, 0.85, 0.65) },
        uPhasePulseB: { value: new THREE.Vector4(0.45, 0.35, 0.3, 0.22) },
        uPhasePulseC: { value: new THREE.Vector4(0.9, 0, 0, 0) },
        uPhasePulseSpeedA: { value: new THREE.Vector4(1.2, 2.3, 1.8, 1.35) },
        uPhasePulseSpeedB: { value: new THREE.Vector4(1.15, 0.95, 0.75, 0.55) },
        uPhasePulseSpeedC: { value: new THREE.Vector4(2.6, 0, 0, 0) },
        uLineEarlyStrength: { value: 0.42 },
        uWhiteCoreStrength: { value: 0.55 },
        uPointSize: { value: new THREE.Vector2(1.6, 5.2) },
        uPixelRatio: { value: 1 },
        uViewScale: { value: 6 },
        uLineOpacity: { value: 0.16 },
        uLineIntensity: { value: 2.4 },
    };

    private readonly _pointsMaterial: THREE.ShaderMaterial;
    private readonly _linesMaterial: THREE.ShaderMaterial;
    private readonly _debugTargetsMaterial: THREE.PointsMaterial;

    private _points: THREE.Points | null = null;
    private _lines: THREE.LineSegments | null = null;
    private _debugTargets: THREE.Points | null = null;
    private _boundsHelper: THREE.Box3Helper | null = null;
    private _phaseBoundsStartHelper: THREE.Box3Helper | null = null;
    private _phaseBoundsEndHelper: THREE.Box3Helper | null = null;
    private readonly _phaseBoundsStartBox = new THREE.Box3();
    private readonly _phaseBoundsEndBox = new THREE.Box3();

    private _targetSet: IntroTargetSet | null = null;
    private _seeds: Float32Array | null = null;
    private _spawnRanks: Float32Array | null = null;

    constructor() {
        super();

        this._pointsMaterial = new THREE.ShaderMaterial({
            uniforms: this._uniforms,
            vertexShader: POINTS_VERTEX,
            fragmentShader: POINTS_FRAGMENT,
            transparent: true,
            depthWrite: false,
            depthTest: true,
            blending: THREE.AdditiveBlending,
        });
        this._linesMaterial = new THREE.ShaderMaterial({
            uniforms: this._uniforms,
            vertexShader: LINES_VERTEX,
            fragmentShader: LINES_FRAGMENT,
            transparent: true,
            depthWrite: false,
            depthTest: true,
            blending: THREE.AdditiveBlending,
        });
        this._debugTargetsMaterial = new THREE.PointsMaterial({
            size: 0.035,
            sizeAttenuation: true,
            color: INTRO_LAB_DEBUG_COLORS.targets,
            transparent: true,
            opacity: 0.85,
            depthWrite: false,
        });
    }

    get pointCount() {
        return this._targetSet?.count ?? 0;
    }

    rebuild(targetSet: IntroTargetSet, config: IntroLabConfig) {
        this._targetSet = targetSet;
        this._disposePoints();
        this._disposeDebug();

        const count = targetSet.count;
        const seedRng = createSeededRandom(hashStringToInt(targetSet.characterId) ^ Math.imul(count, 0x9e3779b9));
        const seeds = new Float32Array(count * 4);
        const spawnRanks = new Float32Array(count);
        for (let i = 0; i < count * 4; i++) {
            seeds[i] = seedRng();
        }
        for (let i = 0; i < count; i++) {
            spawnRanks[i] = i;
        }
        this._seeds = seeds;
        this._spawnRanks = spawnRanks;

        const geom = new THREE.BufferGeometry();
        geom.setAttribute("position", new THREE.BufferAttribute(targetSet.targets, 3));
        geom.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
        geom.setAttribute("aSpawnRank", new THREE.BufferAttribute(spawnRanks, 1));
        const points = new THREE.Points(geom, this._pointsMaterial);
        points.frustumCulled = false;
        this.add(points);
        this._points = points;

        this._uniforms.uBoundsRadius.value = targetSet.boundsRadius;

        this.rebuildLines(config);

        const dbgGeom = new THREE.BufferGeometry();
        dbgGeom.setAttribute("position", new THREE.BufferAttribute(targetSet.targets, 3));
        const dbg = new THREE.Points(dbgGeom, this._debugTargetsMaterial);
        dbg.frustumCulled = false;
        this.add(dbg);
        this._debugTargets = dbg;

        const bounds = new THREE.Box3Helper(targetSet.box.clone(), new THREE.Color(INTRO_LAB_DEBUG_COLORS.modelBounds));
        this.add(bounds);
        this._boundsHelper = bounds;

        this.syncDebugVisibility(config);
    }

    rebuildLines(config: IntroLabConfig) {
        this._disposeLines();
        const targetSet = this._targetSet;
        const seeds = this._seeds;
        const spawnRanks = this._spawnRanks;
        if (!targetSet || !seeds || !spawnRanks) return;
        if (config.lineMode === "off") return;

        const count = targetSet.count;
        const maxLines = Math.max(0, Math.min(config.lineCount, count * Math.max(1, config.lineNeighbors)));
        if (maxLines < 1) return;

        const edges = config.lineMode === "random"
            ? this._buildRandomEdges(targetSet, maxLines, config)
            : config.lineMode === "surfaceNearest"
                ? this._buildSurfaceNearestEdges(targetSet, maxLines, config)
                : this._buildNearestEdges(targetSet, maxLines, config);
        if (!edges.length) return;

        const positions = new Float32Array(edges.length * 2 * 3);
        const lineSeeds = new Float32Array(edges.length * 2 * 4);
        const lineRanks = new Float32Array(edges.length * 2);

        edges.forEach((edge, k) => {
            for (let e = 0; e < 2; e++) {
                const src = edge[e];
                const v = k * 2 + e;
                positions[v * 3] = targetSet.targets[src * 3];
                positions[v * 3 + 1] = targetSet.targets[src * 3 + 1];
                positions[v * 3 + 2] = targetSet.targets[src * 3 + 2];
                lineSeeds[v * 4] = seeds[src * 4];
                lineSeeds[v * 4 + 1] = seeds[src * 4 + 1];
                lineSeeds[v * 4 + 2] = seeds[src * 4 + 2];
                lineSeeds[v * 4 + 3] = seeds[src * 4 + 3];
                lineRanks[v] = spawnRanks[src];
            }
        });

        const geom = new THREE.BufferGeometry();
        geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        geom.setAttribute("aSeed", new THREE.BufferAttribute(lineSeeds, 4));
        geom.setAttribute("aSpawnRank", new THREE.BufferAttribute(lineRanks, 1));
        const lines = new THREE.LineSegments(geom, this._linesMaterial);
        lines.frustumCulled = false;
        lines.visible = true;
        this.add(lines);
        this._lines = lines;
    }

    updateUniforms(t01: number, timeSec: number, config: IntroLabConfig) {
        const u = this._uniforms;
        u.uT01.value = t01;
        u.uTimeSec.value = timeSec;
        this._updatePhaseUniforms(config);
        u.uSpread2d.value = config.spread2dRadius;
        u.uSpread3d.value = config.spread3dDepth;
        u.uNoiseAmp.value.set(config.noiseAmp.x, config.noiseAmp.y, config.noiseAmp.z);
        u.uNoiseFrequency.value.set(config.noiseFrequency.x, config.noiseFrequency.y, config.noiseFrequency.z);
        u.uNoiseSpeed.value = config.noiseSpeed;
        u.uOrbitStrength.value = config.orbitStrength;
        u.uSettleStrength.value = config.settleStrength;
        u.uFlashStrength.value = config.flashStrength;
        u.uPulseStrength.value = config.pulseStrength;
        u.uBirthCount.value.set(config.birth1Count, config.birth2Count, config.birth3Count, this.pointCount);
        u.uBirthAt.value.set(config.birth1At, config.birth2At, config.birth3At, config.birthFullAt);
        u.uBirthSizeBoost.value = config.birthSizeBoost;
        u.uBirthEase.value = getIntroEaseCode(config.birthEase);
        this._setColor(u.uBaseColor.value, config.baseColor, "#fff8e8");
        u.uBaseIntensity.value = config.baseIntensity;
        this._setColor(u.uRevealColorA.value, config.revealColorA, "#79d7ff");
        this._setColor(u.uRevealColorB.value, config.revealColorB, "#ffd36c");
        u.uColorRevealStart.value = config.colorRevealStart;
        u.uColorRevealStrength.value = config.colorRevealStrength;
        this._updatePhasePointSizeUniforms(config);
        this._updatePhaseMotionUniforms(config);
        u.uLineEarlyStrength.value = config.lineEarlyStrength;
        u.uWhiteCoreStrength.value = config.whiteCoreStrength;
        u.uPointSize.value.set(config.pointSizeMin, config.pointSizeMax);
        u.uLineOpacity.value = config.lineOpacity;
        u.uLineIntensity.value = config.lineIntensity;
        if (this._lines) {
            this._lines.visible = config.lineMode !== "off";
        }
    }

    setViewport(pixelRatio: number, heightPx: number) {
        this._uniforms.uPixelRatio.value = Math.max(0.5, pixelRatio || 1);
        this._uniforms.uViewScale.value = Math.max(1, heightPx || 800) * 0.0075;
    }

    syncDebugVisibility(config: IntroLabConfig) {
        if (this._debugTargets) this._debugTargets.visible = config.debugShowTargets === true;
        if (this._boundsHelper) this._boundsHelper.visible = config.debugShowBounds === true;
        this.syncPhaseBoundsDebug(config);
    }

    syncPhaseBoundsDebug(config: IntroLabConfig) {
        const show = config.debugShowPhaseBounds === true;
        if (!show) {
            if (this._phaseBoundsStartHelper) this._phaseBoundsStartHelper.visible = false;
            if (this._phaseBoundsEndHelper) this._phaseBoundsEndHelper.visible = false;
            return;
        }

        const motion = config.phaseMotion?.[config.selectedPhase];
        if (!motion) return;
        this._ensurePhaseBoundsDebug();
        this._setBoxFromBounds(this._phaseBoundsStartBox, motion.boundsStart);
        this._setBoxFromBounds(this._phaseBoundsEndBox, motion.boundsEnd);

        if (this._phaseBoundsStartHelper) {
            this._phaseBoundsStartHelper.visible = true;
            this._phaseBoundsStartHelper.updateMatrixWorld(true);
        }
        if (this._phaseBoundsEndHelper) {
            this._phaseBoundsEndHelper.visible = true;
            this._phaseBoundsEndHelper.updateMatrixWorld(true);
        }
    }

    dispose() {
        this._disposePoints();
        this._disposeDebug();
        this._pointsMaterial.dispose();
        this._linesMaterial.dispose();
        this._debugTargetsMaterial.dispose();
        this._targetSet = null;
        this._seeds = null;
        this._spawnRanks = null;
    }

    private _updatePhaseUniforms(config: IntroLabConfig) {
        const starts = INTRO_PHASE_NAMES.map((name) => config.phase[name].start);
        const ends = INTRO_PHASE_NAMES.map((name) => config.phase[name].end);
        const enabled = INTRO_PHASE_NAMES.map((name) => config.phase[name].enabled ? 1 : 0);
        const ease = INTRO_PHASE_NAMES.map((name) => getIntroEaseCode(config.phase[name].ease));

        this._uniforms.uPhaseStartA.value.set(starts[0], starts[1], starts[2], starts[3]);
        this._uniforms.uPhaseStartB.value.set(starts[4], starts[5], starts[6], starts[7]);
        this._uniforms.uPhaseStartC.value.set(starts[8], 0, 0, 0);
        this._uniforms.uPhaseEndA.value.set(ends[0], ends[1], ends[2], ends[3]);
        this._uniforms.uPhaseEndB.value.set(ends[4], ends[5], ends[6], ends[7]);
        this._uniforms.uPhaseEndC.value.set(ends[8], 0, 0, 0);
        this._uniforms.uPhaseEnabledA.value.set(enabled[0], enabled[1], enabled[2], enabled[3]);
        this._uniforms.uPhaseEnabledB.value.set(enabled[4], enabled[5], enabled[6], enabled[7]);
        this._uniforms.uPhaseEnabledC.value.set(enabled[8], 0, 0, 0);
        this._uniforms.uPhaseEaseA.value.set(ease[0], ease[1], ease[2], ease[3]);
        this._uniforms.uPhaseEaseB.value.set(ease[4], ease[5], ease[6], ease[7]);
        this._uniforms.uPhaseEaseC.value.set(ease[8], 0, 0, 0);
    }

    private _updatePhasePointSizeUniforms(config: IntroLabConfig) {
        const mins = INTRO_PHASE_NAMES.map((name) => config.phasePointSize[name].min);
        const maxs = INTRO_PHASE_NAMES.map((name) => config.phasePointSize[name].max);
        this._uniforms.uPhaseSizeMinA.value.set(mins[0], mins[1], mins[2], mins[3]);
        this._uniforms.uPhaseSizeMinB.value.set(mins[4], mins[5], mins[6], mins[7]);
        this._uniforms.uPhaseSizeMinC.value.set(mins[8], 0, 0, 0);
        this._uniforms.uPhaseSizeMaxA.value.set(maxs[0], maxs[1], maxs[2], maxs[3]);
        this._uniforms.uPhaseSizeMaxB.value.set(maxs[4], maxs[5], maxs[6], maxs[7]);
        this._uniforms.uPhaseSizeMaxC.value.set(maxs[8], 0, 0, 0);
    }

    private _updatePhaseMotionUniforms(config: IntroLabConfig) {
        const startX = INTRO_PHASE_NAMES.map((name) => config.phaseMotion[name].boundsStart.x);
        const startY = INTRO_PHASE_NAMES.map((name) => config.phaseMotion[name].boundsStart.y);
        const startZ = INTRO_PHASE_NAMES.map((name) => config.phaseMotion[name].boundsStart.z);
        const endX = INTRO_PHASE_NAMES.map((name) => config.phaseMotion[name].boundsEnd.x);
        const endY = INTRO_PHASE_NAMES.map((name) => config.phaseMotion[name].boundsEnd.y);
        const endZ = INTRO_PHASE_NAMES.map((name) => config.phaseMotion[name].boundsEnd.z);
        const randomness = INTRO_PHASE_NAMES.map((name) => config.phaseMotion[name].randomness);
        const pulse = INTRO_PHASE_NAMES.map((name) => config.phaseMotion[name].pulseStrength);
        const pulseSpeed = INTRO_PHASE_NAMES.map((name) => config.phaseMotion[name].pulseSpeed);

        this._uniforms.uPhaseBoundsStartXA.value.set(startX[0], startX[1], startX[2], startX[3]);
        this._uniforms.uPhaseBoundsStartXB.value.set(startX[4], startX[5], startX[6], startX[7]);
        this._uniforms.uPhaseBoundsStartXC.value.set(startX[8], 0, 0, 0);
        this._uniforms.uPhaseBoundsStartYA.value.set(startY[0], startY[1], startY[2], startY[3]);
        this._uniforms.uPhaseBoundsStartYB.value.set(startY[4], startY[5], startY[6], startY[7]);
        this._uniforms.uPhaseBoundsStartYC.value.set(startY[8], 0, 0, 0);
        this._uniforms.uPhaseBoundsStartZA.value.set(startZ[0], startZ[1], startZ[2], startZ[3]);
        this._uniforms.uPhaseBoundsStartZB.value.set(startZ[4], startZ[5], startZ[6], startZ[7]);
        this._uniforms.uPhaseBoundsStartZC.value.set(startZ[8], 0, 0, 0);

        this._uniforms.uPhaseBoundsEndXA.value.set(endX[0], endX[1], endX[2], endX[3]);
        this._uniforms.uPhaseBoundsEndXB.value.set(endX[4], endX[5], endX[6], endX[7]);
        this._uniforms.uPhaseBoundsEndXC.value.set(endX[8], 0, 0, 0);
        this._uniforms.uPhaseBoundsEndYA.value.set(endY[0], endY[1], endY[2], endY[3]);
        this._uniforms.uPhaseBoundsEndYB.value.set(endY[4], endY[5], endY[6], endY[7]);
        this._uniforms.uPhaseBoundsEndYC.value.set(endY[8], 0, 0, 0);
        this._uniforms.uPhaseBoundsEndZA.value.set(endZ[0], endZ[1], endZ[2], endZ[3]);
        this._uniforms.uPhaseBoundsEndZB.value.set(endZ[4], endZ[5], endZ[6], endZ[7]);
        this._uniforms.uPhaseBoundsEndZC.value.set(endZ[8], 0, 0, 0);

        this._uniforms.uPhaseRandomnessA.value.set(randomness[0], randomness[1], randomness[2], randomness[3]);
        this._uniforms.uPhaseRandomnessB.value.set(randomness[4], randomness[5], randomness[6], randomness[7]);
        this._uniforms.uPhaseRandomnessC.value.set(randomness[8], 0, 0, 0);
        this._uniforms.uPhasePulseA.value.set(pulse[0], pulse[1], pulse[2], pulse[3]);
        this._uniforms.uPhasePulseB.value.set(pulse[4], pulse[5], pulse[6], pulse[7]);
        this._uniforms.uPhasePulseC.value.set(pulse[8], 0, 0, 0);
        this._uniforms.uPhasePulseSpeedA.value.set(pulseSpeed[0], pulseSpeed[1], pulseSpeed[2], pulseSpeed[3]);
        this._uniforms.uPhasePulseSpeedB.value.set(pulseSpeed[4], pulseSpeed[5], pulseSpeed[6], pulseSpeed[7]);
        this._uniforms.uPhasePulseSpeedC.value.set(pulseSpeed[8], 0, 0, 0);
    }

    private _buildRandomEdges(targetSet: IntroTargetSet, maxLines: number, config: IntroLabConfig): Edge[] {
        const count = targetSet.count;
        const maxDist2 = config.lineMaxDistance * config.lineMaxDistance;
        const rng = createSeededRandom(hashStringToInt(targetSet.characterId + ":lines:random") ^ Math.imul(maxLines, 0x85ebca6b));
        const edgeSet = new Set<string>();
        const edges: Edge[] = [];
        const maxAttempts = Math.max(maxLines * 12, 256);

        for (let attempt = 0; attempt < maxAttempts && edges.length < maxLines; attempt++) {
            const a = Math.min(count - 1, Math.floor(rng() * count));
            let b = Math.min(count - 1, Math.floor(rng() * count));
            if (b === a) b = (a + 1) % count;
            if (this._targetDistanceSq(targetSet, a, b) > maxDist2) continue;
            this._pushUniqueEdge(a, b, edgeSet, edges);
        }

        return edges;
    }

    private _buildNearestEdges(targetSet: IntroTargetSet, maxLines: number, config: IntroLabConfig): Edge[] {
        return this._buildNearestEdgesInternal(targetSet, maxLines, config, false);
    }

    private _buildSurfaceNearestEdges(targetSet: IntroTargetSet, maxLines: number, config: IntroLabConfig): Edge[] {
        return this._buildNearestEdgesInternal(targetSet, maxLines, config, true);
    }

    private _buildNearestEdgesInternal(
        targetSet: IntroTargetSet,
        maxLines: number,
        config: IntroLabConfig,
        sortedDegreeCap: boolean,
    ): Edge[] {
        const count = targetSet.count;
        const cellSize = Math.max(config.lineMaxDistance, 0.001);
        const maxDist2 = config.lineMaxDistance * config.lineMaxDistance;
        const grid = new Map<string, number[]>();
        const targets = targetSet.targets;
        const keyFor = (x: number, y: number, z: number) => {
            return `${Math.floor(x / cellSize)}:${Math.floor(y / cellSize)}:${Math.floor(z / cellSize)}`;
        };

        for (let i = 0; i < count; i++) {
            const x = targets[i * 3];
            const y = targets[i * 3 + 1];
            const z = targets[i * 3 + 2];
            const key = keyFor(x, y, z);
            let bucket = grid.get(key);
            if (!bucket) {
                bucket = [];
                grid.set(key, bucket);
            }
            bucket.push(i);
        }

        const edgeSet = new Set<string>();
        const edges: Edge[] = [];
        const neighbors = Math.max(2, Math.min(6, config.lineNeighbors));
        const degree = new Int16Array(count);
        const candidates: Array<{ a: number; b: number; d2: number; }> = [];
        const offset = Math.floor(createSeededRandom(hashStringToInt(targetSet.characterId + ":nearest-offset"))() * count);

        for (let step = 0; step < count && edges.length < maxLines; step++) {
            const i = (offset + step) % count;
            const x = targets[i * 3];
            const y = targets[i * 3 + 1];
            const z = targets[i * 3 + 2];
            const cx = Math.floor(x / cellSize);
            const cy = Math.floor(y / cellSize);
            const cz = Math.floor(z / cellSize);
            const bestIndex = new Array<number>(neighbors).fill(-1);
            const bestDist = new Array<number>(neighbors).fill(Number.POSITIVE_INFINITY);

            for (let dx = -1; dx <= 1; dx++) {
                for (let dy = -1; dy <= 1; dy++) {
                    for (let dz = -1; dz <= 1; dz++) {
                        const bucket = grid.get(`${cx + dx}:${cy + dy}:${cz + dz}`);
                        if (!bucket) continue;
                        for (let bi = 0; bi < bucket.length; bi++) {
                            const j = bucket[bi];
                            if (j === i) continue;
                            const d2 = this._targetDistanceSq(targetSet, i, j);
                            if (d2 > maxDist2) continue;
                            this._insertNearest(j, d2, bestIndex, bestDist);
                        }
                    }
                }
            }

            for (let n = 0; n < bestIndex.length && edges.length < maxLines; n++) {
                if (bestIndex[n] < 0) continue;
                if (sortedDegreeCap) {
                    candidates.push({
                        a: i,
                        b: bestIndex[n],
                        d2: bestDist[n],
                    });
                } else {
                    this._pushUniqueEdge(i, bestIndex[n], edgeSet, edges);
                }
            }
        }

        if (sortedDegreeCap) {
            candidates.sort((a, b) => a.d2 - b.d2);
            for (let i = 0; i < candidates.length && edges.length < maxLines; i++) {
                const item = candidates[i];
                if (degree[item.a] >= neighbors || degree[item.b] >= neighbors) continue;
                const before = edges.length;
                this._pushUniqueEdge(item.a, item.b, edgeSet, edges);
                if (edges.length !== before) {
                    degree[item.a]++;
                    degree[item.b]++;
                }
            }
        }

        return edges;
    }

    private _insertNearest(index: number, distanceSq: number, bestIndex: number[], bestDist: number[]) {
        for (let i = 0; i < bestIndex.length; i++) {
            if (bestIndex[i] === index) return;
        }
        for (let i = 0; i < bestDist.length; i++) {
            if (distanceSq >= bestDist[i]) continue;
            for (let j = bestDist.length - 1; j > i; j--) {
                bestDist[j] = bestDist[j - 1];
                bestIndex[j] = bestIndex[j - 1];
            }
            bestDist[i] = distanceSq;
            bestIndex[i] = index;
            return;
        }
    }

    private _pushUniqueEdge(a: number, b: number, edgeSet: Set<string>, edges: Edge[]) {
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        if (lo === hi) return;
        const key = `${lo}:${hi}`;
        if (edgeSet.has(key)) return;
        edgeSet.add(key);
        edges.push([lo, hi]);
    }

    private _targetDistanceSq(targetSet: IntroTargetSet, a: number, b: number) {
        const t = targetSet.targets;
        const ax = t[a * 3];
        const ay = t[a * 3 + 1];
        const az = t[a * 3 + 2];
        const bx = t[b * 3];
        const by = t[b * 3 + 1];
        const bz = t[b * 3 + 2];
        const dx = ax - bx;
        const dy = ay - by;
        const dz = az - bz;
        return dx * dx + dy * dy + dz * dz;
    }

    private _setColor(target: THREE.Color, value: string, fallback: string) {
        try {
            target.set(value || fallback);
        } catch (_) {
            target.set(fallback);
        }
    }

    private _ensurePhaseBoundsDebug() {
        if (!this._phaseBoundsStartHelper) {
            this._phaseBoundsStartHelper = new THREE.Box3Helper(this._phaseBoundsStartBox, new THREE.Color(INTRO_LAB_DEBUG_COLORS.phaseStartBounds));
            this.add(this._phaseBoundsStartHelper);
        }
        if (!this._phaseBoundsEndHelper) {
            this._phaseBoundsEndHelper = new THREE.Box3Helper(this._phaseBoundsEndBox, new THREE.Color(INTRO_LAB_DEBUG_COLORS.phaseEndBounds));
            this.add(this._phaseBoundsEndHelper);
        }
    }

    private _setBoxFromBounds(box: THREE.Box3, bounds: { x: number; y: number; z: number; }) {
        box.min.set(-bounds.x, -bounds.y, -bounds.z);
        box.max.set(bounds.x, bounds.y, bounds.z);
    }

    private _disposePoints() {
        if (this._points) {
            this.remove(this._points);
            this._points.geometry.dispose();
            this._points = null;
        }
        this._disposeLines();
    }

    private _disposeLines() {
        if (this._lines) {
            this.remove(this._lines);
            this._lines.geometry.dispose();
            this._lines = null;
        }
    }

    private _disposeDebug() {
        if (this._debugTargets) {
            this.remove(this._debugTargets);
            this._debugTargets.geometry.dispose();
            this._debugTargets = null;
        }
        if (this._boundsHelper) {
            this.remove(this._boundsHelper);
            this._boundsHelper.geometry?.dispose?.();
            (this._boundsHelper.material as THREE.Material)?.dispose?.();
            this._boundsHelper = null;
        }
        if (this._phaseBoundsStartHelper) {
            this.remove(this._phaseBoundsStartHelper);
            this._phaseBoundsStartHelper.geometry?.dispose?.();
            (this._phaseBoundsStartHelper.material as THREE.Material)?.dispose?.();
            this._phaseBoundsStartHelper = null;
        }
        if (this._phaseBoundsEndHelper) {
            this.remove(this._phaseBoundsEndHelper);
            this._phaseBoundsEndHelper.geometry?.dispose?.();
            (this._phaseBoundsEndHelper.material as THREE.Material)?.dispose?.();
            this._phaseBoundsEndHelper = null;
        }
    }
}
