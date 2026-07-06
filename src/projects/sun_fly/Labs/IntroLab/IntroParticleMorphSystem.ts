import * as THREE from "three";

import { IntroLabConfig } from "./IntroLabConfig";
import { IntroTargetSet, createSeededRandom, hashStringToInt } from "./IntroCharacterTargetSampler";

// Общий вершинный код движения точек. Все фазы считаются детерминированно
// из seed-атрибутов, sim-времени и фазовых границ: скраббинг воспроизводит картину 1:1.
const INTRO_MOTION_GLSL = `
uniform float uT01;
uniform float uTimeSec;
uniform vec4 uPhaseA; // originEnd, spread2dEnd, spread3dEnd, searchEnd
uniform vec3 uPhaseB; // settleEnd, revealEnd, flashEnd
uniform float uSpread2d;
uniform float uSpread3d;
uniform vec3 uNoiseAmp;
uniform float uNoiseSpeed;
uniform float uOrbitStrength;
uniform float uSettleStrength;
uniform float uFlashStrength;
uniform float uBoundsRadius;
uniform float uPulseStrength;

attribute vec4 aSeed;

varying float vAlpha;
varying vec3 vColor;

const float TWO_PI = 6.2831853;
const float M_PI = 3.14159265;

float segT(float t, float a, float b) {
    return clamp((t - a) / max(b - a, 1e-4), 0.0, 1.0);
}

float easeOutCubic(float x) {
    float f = 1.0 - x;
    return 1.0 - f * f * f;
}

float easeSmooth(float x) {
    return x * x * (3.0 - 2.0 * x);
}

vec3 introResolve() {
    float t = uT01;
    float originEnd = uPhaseA.x;
    float spread2dEnd = uPhaseA.y;
    float spread3dEnd = uPhaseA.z;
    float searchEnd = uPhaseA.w;
    float settleEnd = uPhaseB.x;
    float revealEnd = uPhaseB.y;
    float flashEnd = uPhaseB.z;

    // Усадка: индивидуальная задержка по seed.z, сила задает крутизну easing.
    float stStart = searchEnd + aSeed.z * 0.5 * max(settleEnd - searchEnd, 1e-4);
    float st = segT(t, stStart, settleEnd);
    float settleK = easeSmooth(pow(st, mix(1.7, 0.55, clamp(uSettleStrength, 0.0, 1.0))));

    // Рождение: первая точка видна с t=0, остальные появляются внутри origin-фазы.
    float bornT = aSeed.w * max(originEnd, 1e-3) * 0.92;
    float spawnK = smoothstep(bornT, bornT + 0.05, t + 1e-4);

    // Фаза 2: разлет в 2D-диске.
    float k2 = easeOutCubic(segT(t, originEnd * (0.3 + 0.7 * aSeed.w), spread2dEnd));
    float ang = aSeed.x * TWO_PI;
    float rad = uSpread2d * sqrt(max(aSeed.y, 1e-4));
    vec3 scatter = vec3(cos(ang), sin(ang), 0.0) * rad * k2;

    // Фаза 3: глубина по Z.
    float k3 = easeSmooth(segT(t, spread2dEnd, spread3dEnd));
    scatter.z += (aSeed.z * 2.0 - 1.0) * uSpread3d * k3;
    scatter.xy *= 1.0 + 0.3 * k3;

    // Детерминированное блуждание: только sin от sim-времени и seed-фаз.
    float nt = uTimeSec * uNoiseSpeed;
    vec3 ph = aSeed.xyz * 41.7;
    vec3 wander = vec3(
        sin(nt * 1.13 + ph.x) + 0.5 * sin(nt * 2.71 + ph.y * 1.7),
        sin(nt * 0.97 + ph.y) + 0.5 * sin(nt * 2.23 + ph.z * 1.9),
        sin(nt * 1.31 + ph.z) + 0.5 * sin(nt * 1.87 + ph.x * 1.3)
    ) * 0.5;
    float noiseEnv = smoothstep(originEnd, spread2dEnd, t) * (1.0 - settleK);
    scatter += wander * uNoiseAmp * noiseEnv;

    // Фаза 4: орбита вокруг персонажа + стягивание к сфере bounds.
    float searchK = easeSmooth(segT(t, spread3dEnd, searchEnd));
    float orbitAng = uOrbitStrength * TWO_PI * searchK * (0.25 + 0.75 * aSeed.x);
    float cs = cos(orbitAng);
    float sn = sin(orbitAng);
    vec3 rp = vec3(cs * scatter.x + sn * scatter.z, scatter.y, -sn * scatter.x + cs * scatter.z);
    float len = max(length(rp), 1e-4);
    float shell = mix(len, uBoundsRadius * (1.08 + 0.4 * aSeed.y), searchK * 0.85);
    vec3 cur = mix(scatter, rp * (shell / len), searchK);

    // Фаза 5: усадка на target поверхности.
    vec3 pos = mix(cur, position, settleK);

    // Фаза 6: легкое дыхание на поверхности.
    pos += normalize(position + vec3(1e-5)) * (0.004 * uPulseStrength * sin(uTimeSec * 2.0 + aSeed.x * TWO_PI)) * settleK;

    // Фаза 7: вспышка, разлет от поверхности и растворение.
    float flashK = segT(t, revealEnd, flashEnd);
    float flashWave = sin(min(flashK * 1.25, 1.0) * M_PI);
    pos += normalize(position + vec3(1e-5)) * flashK * flashK * (0.25 + 0.5 * aSeed.y) * 0.35 * uFlashStrength;
    float dissolve = 1.0 - smoothstep(0.3, 1.0, flashK);

    float flashGlow = 1.0 + uFlashStrength * 1.8 * flashWave;
    vAlpha = spawnK * dissolve;
    vColor = mix(vec3(0.5, 0.75, 1.0), vec3(1.0, 0.82, 0.5), aSeed.y) * flashGlow;
    return pos;
}
`;

const POINTS_VERTEX = INTRO_MOTION_GLSL + `
uniform vec2 uPointSize;
uniform float uPixelRatio;
uniform float uViewScale;

void main() {
    vec3 pos = introResolve();
    float pulse = 1.0 + uPulseStrength * 0.35 * sin(uTimeSec * 3.1 + aSeed.w * TWO_PI);
    float size = mix(uPointSize.x, uPointSize.y, aSeed.z) * pulse;
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    float dist = max(-mv.z, 0.12);
    gl_PointSize = clamp(size * uPixelRatio * (uViewScale / dist), 0.5, 64.0 * uPixelRatio);
    gl_Position = projectionMatrix * mv;
}
`;

const POINTS_FRAGMENT = `
varying float vAlpha;
varying vec3 vColor;

void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv) * 2.0;
    float glow = exp(-d * d * 3.2);
    float core = smoothstep(0.34, 0.0, d);
    float a = (glow * 0.5 + core * 0.9) * vAlpha;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vColor * (0.55 + 0.95 * core), a);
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
varying float vAlpha;
varying vec3 vColor;

void main() {
    float a = vAlpha * uLineOpacity;
    if (a < 0.003) discard;
    gl_FragColor = vec4(vColor, a);
}
`;

export class IntroParticleMorphSystem extends THREE.Group {
    private readonly _uniforms = {
        uT01: { value: 0 },
        uTimeSec: { value: 0 },
        uPhaseA: { value: new THREE.Vector4(0.08, 0.2, 0.34, 0.5) },
        uPhaseB: { value: new THREE.Vector3(0.68, 0.86, 1.0) },
        uSpread2d: { value: 2.6 },
        uSpread3d: { value: 2.2 },
        uNoiseAmp: { value: new THREE.Vector3(0.35, 0.3, 0.35) },
        uNoiseSpeed: { value: 0.9 },
        uOrbitStrength: { value: 0.85 },
        uSettleStrength: { value: 0.65 },
        uFlashStrength: { value: 1.1 },
        uBoundsRadius: { value: 1.6 },
        uPulseStrength: { value: 0.55 },
        uPointSize: { value: new THREE.Vector2(1.6, 5.2) },
        uPixelRatio: { value: 1 },
        uViewScale: { value: 6 },
        uLineOpacity: { value: 0.14 },
    };

    private readonly _pointsMaterial: THREE.ShaderMaterial;
    private readonly _linesMaterial: THREE.ShaderMaterial;
    private readonly _debugTargetsMaterial: THREE.PointsMaterial;

    private _points: THREE.Points | null = null;
    private _lines: THREE.LineSegments | null = null;
    private _debugTargets: THREE.Points | null = null;
    private _boundsHelper: THREE.Box3Helper | null = null;

    private _targetSet: IntroTargetSet | null = null;
    private _seeds: Float32Array | null = null;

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
            color: 0x46ff9a,
            transparent: true,
            opacity: 0.85,
            depthWrite: false,
        });
    }

    get pointCount() {
        return this._targetSet?.count ?? 0;
    }

    // Полная пересборка attribute-буферов. Вызывается только при смене
    // персонажа или pointCount, никогда per-frame.
    rebuild(targetSet: IntroTargetSet, config: IntroLabConfig) {
        this._targetSet = targetSet;
        this._disposePoints();
        this._disposeDebug();

        const count = targetSet.count;
        const seedRng = createSeededRandom(hashStringToInt(targetSet.characterId) ^ Math.imul(count, 0x9e3779b9));
        const seeds = new Float32Array(count * 4);
        for (let i = 0; i < count * 4; i++) {
            seeds[i] = seedRng();
        }
        this._seeds = seeds;

        const geom = new THREE.BufferGeometry();
        geom.setAttribute("position", new THREE.BufferAttribute(targetSet.targets, 3));
        geom.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
        const points = new THREE.Points(geom, this._pointsMaterial);
        // Точки двигаются в шейдере, CPU-bounding недостоверен — отключаем culling.
        points.frustumCulled = false;
        this.add(points);
        this._points = points;

        this._uniforms.uBoundsRadius.value = targetSet.boundsRadius;

        this.rebuildLines(config);

        // Debug: сырые target-точки и bounds нормализованной модели.
        const dbgGeom = new THREE.BufferGeometry();
        dbgGeom.setAttribute("position", new THREE.BufferAttribute(targetSet.targets, 3));
        const dbg = new THREE.Points(dbgGeom, this._debugTargetsMaterial);
        dbg.frustumCulled = false;
        this.add(dbg);
        this._debugTargets = dbg;

        const bounds = new THREE.Box3Helper(targetSet.box.clone(), new THREE.Color(0x2f8fbf));
        this.add(bounds);
        this._boundsHelper = bounds;

        this.syncDebugVisibility(config);
    }

    // Пересборка только линий (детерминированные пары точек).
    rebuildLines(config: IntroLabConfig) {
        this._disposeLines();
        const targetSet = this._targetSet;
        const seeds = this._seeds;
        if (!targetSet || !seeds) return;

        const count = targetSet.count;
        const lineCount = Math.max(0, Math.min(config.lineCount, count - 1));
        if (lineCount < 1) return;

        const rng = createSeededRandom(hashStringToInt(targetSet.characterId + ":lines") ^ Math.imul(lineCount, 0x85ebca6b));
        const positions = new Float32Array(lineCount * 2 * 3);
        const lineSeeds = new Float32Array(lineCount * 2 * 4);

        for (let k = 0; k < lineCount; k++) {
            const a = Math.min(count - 1, Math.floor(rng() * count));
            let b = Math.min(count - 1, Math.floor(rng() * count));
            if (b === a) b = (a + 1) % count;
            const pair = [a, b];
            for (let e = 0; e < 2; e++) {
                const src = pair[e];
                const v = k * 2 + e;
                positions[v * 3] = targetSet.targets[src * 3];
                positions[v * 3 + 1] = targetSet.targets[src * 3 + 1];
                positions[v * 3 + 2] = targetSet.targets[src * 3 + 2];
                lineSeeds[v * 4] = seeds[src * 4];
                lineSeeds[v * 4 + 1] = seeds[src * 4 + 1];
                lineSeeds[v * 4 + 2] = seeds[src * 4 + 2];
                lineSeeds[v * 4 + 3] = seeds[src * 4 + 3];
            }
        }

        const geom = new THREE.BufferGeometry();
        geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        geom.setAttribute("aSeed", new THREE.BufferAttribute(lineSeeds, 4));
        const lines = new THREE.LineSegments(geom, this._linesMaterial);
        lines.frustumCulled = false;
        lines.visible = config.lineEnable === true;
        this.add(lines);
        this._lines = lines;
    }

    // Per-frame обновление: только uniforms, без записи в geometry.
    updateUniforms(t01: number, timeSec: number, config: IntroLabConfig) {
        const u = this._uniforms;
        u.uT01.value = t01;
        u.uTimeSec.value = timeSec;
        u.uPhaseA.value.set(config.phase.originEnd, config.phase.spread2dEnd, config.phase.spread3dEnd, config.phase.searchEnd);
        u.uPhaseB.value.set(config.phase.settleEnd, config.phase.revealEnd, config.phase.flashEnd);
        u.uSpread2d.value = config.spread2dRadius;
        u.uSpread3d.value = config.spread3dDepth;
        u.uNoiseAmp.value.set(config.noiseAmpX, config.noiseAmpY, config.noiseAmpZ);
        u.uNoiseSpeed.value = config.noiseSpeed;
        u.uOrbitStrength.value = config.orbitStrength;
        u.uSettleStrength.value = config.settleStrength;
        u.uFlashStrength.value = config.flashStrength;
        u.uPulseStrength.value = config.pulseStrength;
        u.uPointSize.value.set(config.pointSizeMin, config.pointSizeMax);
        u.uLineOpacity.value = config.lineOpacity;
        if (this._lines) {
            this._lines.visible = config.lineEnable === true;
        }
    }

    setViewport(pixelRatio: number, heightPx: number) {
        this._uniforms.uPixelRatio.value = Math.max(0.5, pixelRatio || 1);
        this._uniforms.uViewScale.value = Math.max(1, heightPx || 800) * 0.0075;
    }

    syncDebugVisibility(config: IntroLabConfig) {
        if (this._debugTargets) this._debugTargets.visible = config.debugShowTargets === true;
        if (this._boundsHelper) this._boundsHelper.visible = config.debugShowBounds === true;
    }

    dispose() {
        this._disposePoints();
        this._disposeDebug();
        this._pointsMaterial.dispose();
        this._linesMaterial.dispose();
        this._debugTargetsMaterial.dispose();
        this._targetSet = null;
        this._seeds = null;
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
    }
}
