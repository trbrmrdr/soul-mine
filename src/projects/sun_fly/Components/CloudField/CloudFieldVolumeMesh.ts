import {
    BufferGeometry,
    Color,
    DoubleSide,
    Float32BufferAttribute,
    Group,
    InstancedBufferAttribute,
    InstancedMesh,
    Matrix4,
    Mesh,
    Quaternion,
    ShaderMaterial,
    SphereGeometry,
    Vector2,
    Vector3,
} from "three";

import { WorldField } from "../WorldField/WorldField";
import { CloudFieldConfig } from "./CloudFieldConfig";
import { CloudFieldMapState, sampleCloudField2D } from "./CloudFieldMap";

const _identityQuaternion = new Quaternion();
const PI2 = Math.PI * 2;

function clamp01(value: number) {
    return Math.min(1, Math.max(0, value));
}

function hash01(x: number, z: number, salt: number) {
    const v = Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453123;
    return v - Math.floor(v);
}

function normalizeOddWindow(value: number) {
    const n = Math.max(1, Math.floor(value));
    return n % 2 === 0 ? n + 1 : n;
}

// Собственный noise-блок (2D/3D value-noise FBM). Protean Clouds (nimitz, CC BY-NC-SA)
// использован только как математический ориентир: domain warp, density-gradient lighting,
// color ramp, fog tint. Код написан свой, полноэкранного raymarch здесь нет.
const VOLUME_NOISE_GLSL = `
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

    // Октавы ограничены uQuality: low = 2, medium = 3, high = 4.
    float fbm2q(vec2 p, float octaves) {
        float v = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 4; i++) {
            if (float(i) >= octaves) break;
            v += amp * vnoise2(p);
            p = p * 2.11 + 17.3;
            amp *= 0.5;
        }
        return v;
    }

    float fbm3q(vec3 p, float octaves) {
        float v = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 4; i++) {
            if (float(i) >= octaves) break;
            v += amp * vnoise3(p);
            p = p * 2.07 + 13.7;
            amp *= 0.5;
        }
        return v;
    }
`;

// field_mesh: цельная 2.5D cloud shell по chunk-window.
// Верхний и нижний листы grid-сетки; толщина/форма задаются density из той же карты,
// на нулевой density листы смыкаются, поэтому край облака закрыт без skirt-геометрии.
// Geometry хранит только field-x/z + baked density/variation/surface; вся форма по Y
// считается в vertex shader из uniforms, поэтому altitude/height/profile крутятся без rebuild.
const FIELD_VERTEX = `
    uniform float uTime;
    uniform float uAltitude;
    uniform float uHeight;
    uniform float uFollow;
    uniform float uPuff;
    uniform float uDrift;
    uniform float uQuality;
    uniform float uDetailScale;
    uniform vec2 uFadeCenter;
    uniform float uFadeInner;
    uniform float uFadeOuter;
    uniform vec3 uHero;
    uniform float uHeroRadius;
    uniform float uHeroWake;
    attribute float aDensity;
    attribute float aVariation;
    attribute float aSurface;
    attribute float aSheet;
    varying vec3 vFieldPos;
    varying float vDensity;
    varying float vSheet;
    varying float vFade;
    varying float vWake;
    varying float vDist;

    ${VOLUME_NOISE_GLSL}

    void main() {
        float d = clamp(aDensity, 0.0, 1.0);
        vec2 fieldXZ = position.xz;

        // Continuous edge fade: толщина и alpha тают к границе окна от позиции героя.
        float fadeDist = max(abs(fieldXZ.x - uFadeCenter.x), abs(fieldXZ.y - uFadeCenter.y));
        float fade = 1.0 - smoothstep(uFadeInner, uFadeOuter, fadeDist);

        // Медленное перетекание формы: только деталь, macro остаётся прибитым к field-space.
        vec2 wind = uTime * uDrift * vec2(0.8, -0.55);
        float flow = fbm2q(fieldXZ * uDetailScale * 0.7 + wind, min(uQuality + 2.0, 3.0));

        float halfH = uHeight * 0.5;
        float topShape = (0.22 + 0.78 * pow(d, 0.72)) * (0.82 + (flow - 0.5) * uPuff);
        float botShape = (0.10 + 0.38 * d) * (0.92 + (flow - 0.5) * uPuff * 0.45);
        float thickness = (aSheet > 0.0 ? halfH * topShape : -halfH * botShape);
        thickness *= fade;
        thickness *= 0.7 + aVariation * 0.6;

        // Hero wake: возле героя оболочка визуально утоньшается (без пересборки mesh).
        float y = uAltitude + aSurface * uFollow + thickness;
        vec3 posBefore = vec3(fieldXZ.x, y, fieldXZ.y);
        vec3 dh = posBefore - uHero;
        float hd = length(dh) + 0.0001;
        float wake = (1.0 - smoothstep(uHeroRadius * 0.3, uHeroRadius, hd)) * uHeroWake;
        thickness *= 1.0 - clamp(wake, 0.0, 1.0) * 0.8;
        y = uAltitude + aSurface * uFollow + thickness;

        vec3 p = vec3(fieldXZ.x, y, fieldXZ.y);
        vFieldPos = p;
        vDensity = d;
        vSheet = aSheet;
        vFade = fade;
        vWake = wake;

        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vDist = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
    }
`;

const FIELD_FRAGMENT = `
    uniform sampler2D uMap;
    uniform vec2 uMapMin;
    uniform float uMapSize;
    uniform float uTime;
    uniform float uOpacity;
    uniform float uSoftness;
    uniform float uDetail;
    uniform float uWarp;
    uniform float uDrift;
    uniform float uDetailScale;
    uniform float uLight;
    uniform float uQuality;
    uniform float uSolid;
    uniform float uFog;
    uniform float uFogFar;
    uniform vec3 uFogColor;
    uniform vec3 uSunDir;
    uniform vec3 uColorLow;
    uniform vec3 uColorMid;
    uniform vec3 uColorHigh;
    varying vec3 vFieldPos;
    varying float vDensity;
    varying float vSheet;
    varying float vFade;
    varying float vWake;
    varying float vDist;

    ${VOLUME_NOISE_GLSL}

    void main() {
        if (vFade <= 0.004 && uSolid < 0.5) discard;

        vec2 uv = (vFieldPos.xz - uMapMin) / max(0.0001, uMapSize);
        float macro = texture2D(uMap, uv).g;

        // Domain-warped detail (protean-идея, дешёвая версия: 1 warp + fbm с quality-октавами).
        vec2 wind = uTime * uDrift * vec2(0.8, -0.55);
        vec2 p = vFieldPos.xz * uDetailScale;
        float octaves = uQuality + 2.0;
        vec2 warp = vec2(
            fbm2q(p * 0.5 + wind, octaves),
            fbm2q(p * 0.5 + 9.17 - wind, octaves)
        ) - 0.5;
        float detail = fbm2q(p + warp * uWarp * 2.2 + wind * 1.5, octaves);

        float body = macro * (0.68 + (detail - 0.5) * uDetail);
        float alpha = smoothstep(0.045, 0.045 + max(0.02, uSoftness), body);
        alpha *= uOpacity * vFade;
        alpha *= 1.0 - clamp(vWake, 0.0, 1.0) * 0.85;
        if (alpha <= 0.01 && uSolid < 0.5) discard;

        // Density-gradient lighting: разница density к солнечной стороне карты.
        float lightK = 0.5;
        if (uQuality >= 1.0) {
            float lit = texture2D(uMap, uv + normalize(uSunDir.xz) * (-2.0 / max(0.0001, uMapSize))).g;
            lightK = clamp(0.55 + (macro - lit) * 2.2, 0.0, 1.0);
        }
        lightK = clamp(lightK + (detail - 0.5) * 0.3, 0.0, 1.0);
        // Верхний лист освещён, нижний в тени.
        lightK = clamp(lightK + vSheet * 0.22, 0.0, 1.0);
        lightK *= uLight;

        vec3 col = mix(uColorLow, uColorMid, clamp(lightK, 0.0, 1.0));
        col = mix(col, uColorHigh, smoothstep(0.72, 1.05, lightK) * 0.6);
        col *= 0.86 + max(vSheet, 0.0) * 0.14;

        // Atmosphere/fog tint к дальней границе окна.
        float fogK = uFog * smoothstep(uFogFar * 0.45, uFogFar, vDist);
        col = mix(col, uFogColor, fogK);

        if (uSolid > 0.5) {
            gl_FragColor = vec4(col, 1.0);
            return;
        }
        gl_FragColor = vec4(col, alpha);
    }
`;

// debug_lobes: прежний instanced-режим (аморфные sphere-lobes), оставлен для отладки carrier-а.
const LOBE_VERTEX = `
    uniform float uTime;
    uniform float uPuff;
    uniform vec2 uFadeCenter;
    uniform float uFadeInner;
    uniform float uFadeOuter;
    uniform vec3 uHero;
    uniform float uHeroRadius;
    uniform float uHeroWake;
    attribute float aSeed;
    attribute float aDensity;
    varying vec3 vNormalV;
    varying vec3 vViewV;
    varying vec3 vNormalW;
    varying vec3 vFieldPos;
    varying float vDensity;
    varying float vSeed;
    varying float vFade;
    varying float vWake;
    varying float vTopK;

    ${VOLUME_NOISE_GLSL}

    void main() {
        vec3 dir = normalize(position);
        float puff = fbm3q(dir * 2.3 + vec3(aSeed * 43.7) + vec3(uTime * 0.05, 0.0, -uTime * 0.04), 3.0);
        vec3 p = position * (1.0 + (puff - 0.5) * uPuff);

        vec4 lp = instanceMatrix * vec4(p, 1.0);
        vec3 center = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);

        float fadeDist = max(abs(center.x - uFadeCenter.x), abs(center.z - uFadeCenter.y));
        float fade = 1.0 - smoothstep(uFadeInner, uFadeOuter, fadeDist);
        lp.xyz = mix(center, lp.xyz, fade);

        vec3 dh = lp.xyz - uHero;
        float hd = length(dh) + 0.0001;
        float wake = (1.0 - smoothstep(uHeroRadius * 0.35, uHeroRadius, hd)) * uHeroWake;
        lp.xyz += (dh / hd) * wake * 0.55;

        vFade = fade;
        vWake = wake;
        vDensity = aDensity;
        vSeed = aSeed;
        vFieldPos = lp.xyz;
        vTopK = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);

        vec3 nrm = normalize(mat3(instanceMatrix) * dir);
        vNormalW = nrm;
        vNormalV = normalize(normalMatrix * nrm);
        vec4 mv = modelViewMatrix * lp;
        vViewV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
    }
`;

const LOBE_FRAGMENT = `
    uniform float uTime;
    uniform float uOpacity;
    uniform float uNoiseScale;
    uniform float uEdgeSoft;
    uniform float uLight;
    uniform float uSolid;
    uniform vec3 uSunDir;
    uniform vec3 uColorLow;
    uniform vec3 uColorMid;
    uniform vec3 uColorHigh;
    varying vec3 vNormalV;
    varying vec3 vViewV;
    varying vec3 vNormalW;
    varying vec3 vFieldPos;
    varying float vDensity;
    varying float vSeed;
    varying float vFade;
    varying float vWake;
    varying float vTopK;

    ${VOLUME_NOISE_GLSL}

    void main() {
        if (vFade <= 0.004 && uSolid < 0.5) discard;

        float rim = abs(dot(normalize(vNormalV), normalize(vViewV)));
        float n = fbm3q(vFieldPos * uNoiseScale + vec3(vSeed * 19.0) + vec3(uTime * 0.02, 0.0, uTime * 0.015), 3.0);
        float edge = rim + (n - 0.5) * 0.55;
        float alpha = smoothstep(0.08, 0.08 + max(0.02, uEdgeSoft), edge);
        alpha *= uOpacity * vFade * (0.45 + vDensity * 0.55);
        alpha *= 1.0 - clamp(vWake, 0.0, 1.0) * 0.85;
        if (alpha <= 0.01 && uSolid < 0.5) discard;

        float lightK = clamp(0.5 + 0.5 * dot(vNormalW, normalize(uSunDir)), 0.0, 1.0) * uLight;
        lightK = clamp(lightK + (n - 0.5) * 0.25, 0.0, 1.0);
        vec3 col = mix(uColorLow, uColorMid, lightK);
        col = mix(col, uColorHigh, smoothstep(0.65, 1.0, lightK * (0.6 + vTopK * 0.4)) * 0.55);
        col *= 0.86 + vTopK * 0.14;

        gl_FragColor = vec4(col, uSolid > 0.5 ? 1.0 : alpha);
    }
`;

export type CloudFieldVolumeFrame = {
    time: number;
    heroFieldX: number;
    heroFieldZ: number;
    heroLocalY: number;
    heroRadius: number;
    fadeInner: number;
    fadeOuter: number;
    fogColor: string;
};

export class CloudFieldVolumeMesh {
    // Живые счётчики для GUI monitors; CloudField копирует их в свой runtime.
    builds = 0;
    vertices = 0;
    triangles = 0;
    chunks = 0;
    count = 0;

    private _fieldMesh: Mesh | null = null;
    private _fieldGeometry: BufferGeometry | null = null;
    private _fieldMaterial: ShaderMaterial | null = null;
    private _fieldStateKey = "";
    private _lobeMesh: InstancedMesh | null = null;
    private _lobeGeometry: SphereGeometry | null = null;
    private _lobeMaterial: ShaderMaterial | null = null;
    private _lobeStateKey = "";
    private _lobeCapacity = 0;
    private _lobeSegments = 0;
    private readonly _matrix = new Matrix4();
    private readonly _position = new Vector3();
    private readonly _scale = new Vector3();

    // Общие uniforms обоих режимов: per-frame обновляются только они, geometry не трогается.
    readonly uniforms = {
        uMap: { value: null as any },
        uMapMin: { value: new Vector2() },
        uMapSize: { value: 1 },
        uTime: { value: 0 },
        uAltitude: { value: 0 },
        uHeight: { value: 1 },
        uFollow: { value: 0 },
        uPuff: { value: 0.5 },
        uDrift: { value: 0.1 },
        uDetail: { value: 0.6 },
        uWarp: { value: 0.6 },
        uDetailScale: { value: 0.1 },
        uSoftness: { value: 0.2 },
        uNoiseScale: { value: 0.5 },
        uEdgeSoft: { value: 0.35 },
        uQuality: { value: 1 },
        uSolid: { value: 0 },
        uFadeCenter: { value: new Vector2() },
        uFadeInner: { value: 0 },
        uFadeOuter: { value: 1 },
        uHero: { value: new Vector3() },
        uHeroRadius: { value: 2 },
        uHeroWake: { value: 0 },
        uOpacity: { value: 0.8 },
        uLight: { value: 1 },
        uFog: { value: 0.35 },
        uFogFar: { value: 30 },
        uFogColor: { value: new Color("#8fb0d8") },
        uSunDir: { value: new Vector3(-0.45, 0.28, 0.72) },
        uColorLow: { value: new Color() },
        uColorMid: { value: new Color() },
        uColorHigh: { value: new Color() },
    };

    setVisible(visible: boolean) {
        if (this._fieldMesh) this._fieldMesh.visible = visible && this._fieldStateKey !== "";
        if (this._lobeMesh) this._lobeMesh.visible = visible && this._lobeStateKey !== "";
    }

    // Rebuild только при смене chunk-center (mapState.state_key) или layout/config-key.
    update(parent: Group, worldField: WorldField, config: CloudFieldConfig, mapState: CloudFieldMapState) {
        const chunkWindow = normalizeOddWindow(config.chunk_window);
        this.chunks = chunkWindow * chunkWindow;
        if (config.volume_mode === "debug_lobes") {
            if (this._fieldMesh) this._fieldMesh.visible = false;
            return this._updateLobes(parent, worldField, config, mapState.state_key);
        }
        if (this._lobeMesh) this._lobeMesh.visible = false;
        return this._updateFieldMesh(parent, worldField, config, mapState);
    }

    // Per-frame стоимость слоя: только uniforms.
    updateFrameUniforms(config: CloudFieldConfig, frame: CloudFieldVolumeFrame) {
        const u = this.uniforms;
        u.uTime.value = frame.time;
        u.uAltitude.value = config.altitude;
        u.uHeight.value = Math.max(0.01, config.height);
        u.uFollow.value = config.surface_follow;
        u.uPuff.value = config.volume_puff;
        u.uDrift.value = config.soft_drift;
        u.uDetail.value = config.soft_detail;
        u.uWarp.value = config.soft_warp;
        u.uDetailScale.value = Math.max(0.0005, config.frequency * 6);
        u.uSoftness.value = config.softness;
        u.uNoiseScale.value = Math.max(0.01, config.volume_noise);
        u.uEdgeSoft.value = config.volume_edge_soft;
        u.uQuality.value = config.volume_quality === "low" ? 0 : config.volume_quality === "high" ? 2 : 1;
        u.uSolid.value = config.volume_solid_debug ? 1 : 0;
        u.uFadeCenter.value.set(frame.heroFieldX, frame.heroFieldZ);
        u.uFadeInner.value = frame.fadeInner;
        u.uFadeOuter.value = frame.fadeOuter;
        u.uHero.value.set(frame.heroFieldX, frame.heroLocalY, frame.heroFieldZ);
        u.uHeroRadius.value = Math.max(0.0001, frame.heroRadius);
        u.uHeroWake.value = config.hero_wake;
        u.uOpacity.value = config.volume_opacity;
        u.uLight.value = config.volume_light;
        u.uFog.value = config.volume_fog;
        u.uFogFar.value = Math.max(1, frame.fadeOuter * 1.6);
        u.uFogColor.value.set(frame.fogColor);
        u.uColorLow.value.set(config.color_low);
        u.uColorMid.value.set(config.color_mid);
        u.uColorHigh.value.set(config.color_high);

        // Debug-режимы должны реально показывать volume mesh.
        const wireframe = config.volume_wireframe;
        const depthWrite = config.volume_solid_debug;
        [this._fieldMaterial, this._lobeMaterial].forEach(material => {
            if (!material) return;
            if (material.wireframe !== wireframe) {
                material.wireframe = wireframe;
                material.needsUpdate = true;
            }
            material.depthWrite = depthWrite;
        });
    }

    dispose() {
        this._disposeFieldMesh();
        this._disposeLobes();
        this.count = 0;
        this.vertices = 0;
        this.triangles = 0;
        this.chunks = 0;
    }

    // --- field_mesh: основной цельный объём ---

    private _updateFieldMesh(parent: Group, worldField: WorldField, config: CloudFieldConfig, mapState: CloudFieldMapState) {
        const chunkSize = Math.max(0.25, Number(worldField.chunkConfig.chunkSize) || 1);
        const chunkWindow = normalizeOddWindow(config.chunk_window);
        const res = Math.max(2, Math.floor(config.volume_res));
        const cells = chunkWindow * res;
        const centerFieldX = mapState.center_field.x;
        const centerFieldZ = mapState.center_field.y;

        const stateKey = [
            "field",
            mapState.state_key,
            chunkSize.toFixed(6),
            chunkWindow,
            res,
            config.surface_follow > 0 ? 1 : 0,
        ].join("|");
        if (this._fieldMesh && this._fieldStateKey === stateKey) {
            this._fieldMesh.visible = true;
            return this.count;
        }

        const side = cells + 1;
        const vertexCount = side * side * 2;
        const positions = new Float32Array(vertexCount * 3);
        const densities = new Float32Array(vertexCount);
        const variations = new Float32Array(vertexCount);
        const surfaces = new Float32Array(vertexCount);
        const sheets = new Float32Array(vertexCount);
        const half = chunkSize * chunkWindow * 0.5;
        const step = (chunkSize * chunkWindow) / cells;
        const needSurface = config.surface_follow > 0;

        // Один CPU-проход по сетке на rebuild; вершины обоих листов делят одни density-сэмплы.
        for (let iz = 0; iz < side; iz++) {
            const fieldZ = centerFieldZ - half + iz * step;
            for (let ix = 0; ix < side; ix++) {
                const fieldX = centerFieldX - half + ix * step;
                const sample = sampleCloudField2D(fieldX, fieldZ, config);
                const surfaceY = needSurface ? worldField.sampleHeightField(fieldX, fieldZ) : 0;
                const top = iz * side + ix;
                const bottom = side * side + top;

                positions[top * 3] = fieldX;
                positions[top * 3 + 1] = 0;
                positions[top * 3 + 2] = fieldZ;
                positions[bottom * 3] = fieldX;
                positions[bottom * 3 + 1] = 0;
                positions[bottom * 3 + 2] = fieldZ;
                densities[top] = sample.density;
                densities[bottom] = sample.density;
                variations[top] = sample.variation;
                variations[bottom] = sample.variation;
                surfaces[top] = surfaceY;
                surfaces[bottom] = surfaceY;
                sheets[top] = 1;
                sheets[bottom] = -1;
            }
        }

        const indices: number[] = [];
        const pushSheet = (offset: number, flip: boolean) => {
            for (let iz = 0; iz < cells; iz++) {
                for (let ix = 0; ix < cells; ix++) {
                    const a = offset + iz * side + ix;
                    const b = a + 1;
                    const c = a + side;
                    const d = c + 1;
                    if (flip) {
                        indices.push(a, b, c, b, d, c);
                    } else {
                        indices.push(a, c, b, b, c, d);
                    }
                }
            }
        };
        // Нижний лист первым: чаще смотрим сверху, верхний лист рисуется последним.
        pushSheet(side * side, true);
        pushSheet(0, false);

        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
        geometry.setAttribute("aDensity", new Float32BufferAttribute(densities, 1));
        geometry.setAttribute("aVariation", new Float32BufferAttribute(variations, 1));
        geometry.setAttribute("aSurface", new Float32BufferAttribute(surfaces, 1));
        geometry.setAttribute("aSheet", new Float32BufferAttribute(sheets, 1));
        geometry.setIndex(indices);

        if (!this._fieldMaterial) {
            this._fieldMaterial = new ShaderMaterial({
                transparent: true,
                depthWrite: false,
                side: DoubleSide,
                uniforms: this.uniforms,
                vertexShader: FIELD_VERTEX,
                fragmentShader: FIELD_FRAGMENT,
            });
        }
        this.uniforms.uMap.value = mapState.texture;
        this.uniforms.uMapMin.value.set(
            mapState.center_field.x - mapState.size * 0.5,
            mapState.center_field.y - mapState.size * 0.5,
        );
        this.uniforms.uMapSize.value = mapState.size;

        if (!this._fieldMesh) {
            this._fieldMesh = new Mesh(geometry, this._fieldMaterial);
            this._fieldMesh.name = "CloudFieldVolumeMesh";
            this._fieldMesh.frustumCulled = false;
            this._fieldMesh.renderOrder = -119;
            parent.add(this._fieldMesh);
        } else {
            this._fieldMesh.geometry.dispose();
            this._fieldMesh.geometry = geometry;
        }
        this._fieldGeometry = geometry;
        this._fieldMesh.visible = true;
        this._fieldStateKey = stateKey;
        this.count = 1;
        this.vertices = vertexCount;
        this.triangles = Math.floor(indices.length / 3);
        this.builds++;
        return this.count;
    }

    private _disposeFieldMesh() {
        if (this._fieldMesh) {
            this._fieldMesh.removeFromParent();
        }
        this._fieldGeometry?.dispose();
        this._fieldMaterial?.dispose();
        this._fieldMesh = null;
        this._fieldGeometry = null;
        this._fieldMaterial = null;
        this._fieldStateKey = "";
    }

    // --- debug_lobes: прежний instanced-режим ---

    private _updateLobes(parent: Group, worldField: WorldField, config: CloudFieldConfig, mapStateKey: string) {
        const chunkSize = Math.max(0.25, Number(worldField.chunkConfig.chunkSize) || 1);
        const chunkWindow = normalizeOddWindow(config.chunk_window);
        const centerChunkWindow = Math.min(chunkWindow, normalizeOddWindow(config.center_chunk_window));
        const outerResolution = Math.max(1, Math.floor(config.chunk_resolution));
        const centerResolution = Math.max(1, Math.floor(config.center_chunk_resolution));
        const lobesPerCell = Math.max(1, Math.floor(config.lobes_per_cell));
        const segments = Math.max(6, Math.floor(config.volume_segments));
        const capacity = this._computeLobeCapacity(chunkWindow, outerResolution, centerChunkWindow, centerResolution, lobesPerCell);
        const centerFieldX = worldField.chunkDebug.centerChunkX * chunkSize;
        const centerFieldZ = worldField.chunkDebug.centerChunkZ * chunkSize;

        if (!this._lobeMesh || capacity !== this._lobeCapacity || segments !== this._lobeSegments) {
            this._recreateLobes(parent, capacity, segments);
        }
        if (!this._lobeMesh) return 0;
        this._lobeMesh.visible = true;

        const stateKey = [
            "lobes",
            mapStateKey,
            chunkSize.toFixed(6),
            chunkWindow,
            outerResolution,
            centerChunkWindow,
            centerResolution,
            lobesPerCell,
            config.altitude.toFixed(6),
            config.height.toFixed(6),
            config.surface_follow.toFixed(6),
            config.radius_min.toFixed(6),
            config.radius_max.toFixed(6),
            config.lobe_spread.toFixed(6),
            config.lobe_scale_jitter.toFixed(6),
            config.vertical_scale.toFixed(6),
        ].join("|");
        if (this._lobeStateKey === stateKey) return this.count;
        this._lobeStateKey = stateKey;

        const seedAttr = this._lobeMesh.geometry.getAttribute("aSeed") as InstancedBufferAttribute;
        const densityAttr = this._lobeMesh.geometry.getAttribute("aDensity") as InstancedBufferAttribute;
        const seedArray = seedAttr.array as Float32Array;
        const densityArray = densityAttr.array as Float32Array;

        const chunkRadius = Math.floor(chunkWindow * 0.5);
        const centerRadius = Math.floor(centerChunkWindow * 0.5);
        const hashCell = chunkSize / Math.max(1, Math.max(outerResolution, centerResolution));
        let count = 0;

        // Позиции lobes стабильно хэшируются от глобальной field-cell, не от локального ix/iz окна.
        for (let chunkZ = -chunkRadius; chunkZ <= chunkRadius; chunkZ++) {
            for (let chunkX = -chunkRadius; chunkX <= chunkRadius; chunkX++) {
                const isCenterChunk = Math.abs(chunkX) <= centerRadius && Math.abs(chunkZ) <= centerRadius;
                const resolution = isCenterChunk ? centerResolution : outerResolution;
                const cell = chunkSize / Math.max(1, resolution);
                const minFieldX = centerFieldX + chunkX * chunkSize - chunkSize * 0.5;
                const minFieldZ = centerFieldZ + chunkZ * chunkSize - chunkSize * 0.5;

                for (let iz = 0; iz < resolution; iz++) {
                    const fieldZ = minFieldZ + (iz + 0.5) * cell;
                    for (let ix = 0; ix < resolution; ix++) {
                        const fieldX = minFieldX + (ix + 0.5) * cell;
                        const sample = sampleCloudField2D(fieldX, fieldZ, config);
                        if (sample.density <= 0.02) continue;

                        const fieldCellX = Math.floor(fieldX / hashCell);
                        const fieldCellZ = Math.floor(fieldZ / hashCell);
                        const density = sample.density;
                        const jitterX = (hash01(fieldCellX, fieldCellZ, config.seed + 1) - 0.5) * cell * 0.62;
                        const jitterZ = (hash01(fieldCellX, fieldCellZ, config.seed + 2) - 0.5) * cell * 0.62;
                        const radiusT = clamp01(density * 0.7 + sample.variation * 0.3);
                        const baseRadius = config.radius_min + (config.radius_max - config.radius_min) * radiusT;
                        if (baseRadius <= 0.001) continue;
                        const surfaceY = worldField.sampleHeightField(fieldX, fieldZ) * config.surface_follow;
                        const yJitter = (sample.variation - 0.5) * config.height;

                        for (let lobe = 0; lobe < lobesPerCell; lobe++) {
                            if (count >= this._lobeCapacity) break;
                            if (lobe > 0 && hash01(fieldCellX, fieldCellZ, config.seed + 20 + lobe) > density) continue;

                            const lobeAngle = hash01(fieldCellX, fieldCellZ, config.seed + 31 + lobe * 3) * PI2;
                            const lobeRadiusT = lobe === 0 ? 0.08 : 0.35 + hash01(fieldCellX, fieldCellZ, config.seed + 32 + lobe * 3) * 0.65;
                            const lobeOffset = baseRadius * config.lobe_spread * lobeRadiusT;
                            const lobeScaleJitter = 1 - config.lobe_scale_jitter * 0.5
                                + hash01(fieldCellX, fieldCellZ, config.seed + 33 + lobe * 3) * config.lobe_scale_jitter;
                            const lobeRadius = baseRadius * (lobe === 0 ? 1 : 0.55 + lobeRadiusT * 0.55) * lobeScaleJitter;
                            const lobeY = (hash01(fieldCellX, fieldCellZ, config.seed + 34 + lobe * 3) - 0.5)
                                * lobeRadius
                                * Math.max(0.2, config.vertical_scale);

                            this._position.set(
                                fieldX + jitterX + Math.cos(lobeAngle) * lobeOffset,
                                config.altitude + surfaceY + yJitter + lobeY,
                                fieldZ + jitterZ + Math.sin(lobeAngle) * lobeOffset,
                            );
                            this._scale.set(
                                lobeRadius * (0.75 + hash01(fieldCellX, fieldCellZ, config.seed + 3 + lobe) * 0.8),
                                Math.max(0.01, lobeRadius * config.vertical_scale * (0.75 + density * 0.5)),
                                lobeRadius * (0.75 + hash01(fieldCellX, fieldCellZ, config.seed + 4 + lobe) * 0.8),
                            );
                            this._matrix.compose(this._position, _identityQuaternion, this._scale);
                            this._lobeMesh.setMatrixAt(count, this._matrix);
                            seedArray[count] = hash01(fieldCellX, fieldCellZ, config.seed + 57 + lobe);
                            densityArray[count] = density;
                            count++;
                        }
                    }
                }
            }
        }

        this._lobeMesh.count = count;
        this._lobeMesh.instanceMatrix.needsUpdate = true;
        seedAttr.needsUpdate = true;
        densityAttr.needsUpdate = true;
        this.count = count;
        const sphereVertices = this._lobeGeometry?.attributes.position.count ?? 0;
        const sphereTriangles = Math.floor((this._lobeGeometry?.index?.count ?? 0) / 3);
        this.vertices = count * sphereVertices;
        this.triangles = count * sphereTriangles;
        this.builds++;
        return count;
    }

    private _computeLobeCapacity(
        chunkWindow: number,
        outerResolution: number,
        centerChunkWindow: number,
        centerResolution: number,
        lobesPerCell: number,
    ) {
        const chunkRadius = Math.floor(chunkWindow * 0.5);
        const centerRadius = Math.floor(centerChunkWindow * 0.5);
        let cells = 0;
        for (let chunkZ = -chunkRadius; chunkZ <= chunkRadius; chunkZ++) {
            for (let chunkX = -chunkRadius; chunkX <= chunkRadius; chunkX++) {
                const isCenterChunk = Math.abs(chunkX) <= centerRadius && Math.abs(chunkZ) <= centerRadius;
                const resolution = isCenterChunk ? centerResolution : outerResolution;
                cells += resolution * resolution;
            }
        }
        return Math.max(1, cells * lobesPerCell);
    }

    private _recreateLobes(parent: Group, capacity: number, segments: number) {
        this._disposeLobes();
        this._lobeCapacity = Math.max(1, capacity);
        this._lobeSegments = segments;
        this._lobeGeometry = new SphereGeometry(1, segments, Math.max(4, Math.round(segments * 0.7)));
        this._lobeGeometry.setAttribute("aSeed", new InstancedBufferAttribute(new Float32Array(this._lobeCapacity), 1));
        this._lobeGeometry.setAttribute("aDensity", new InstancedBufferAttribute(new Float32Array(this._lobeCapacity), 1));
        this._lobeMaterial = new ShaderMaterial({
            transparent: true,
            depthWrite: false,
            uniforms: this.uniforms,
            vertexShader: LOBE_VERTEX,
            fragmentShader: LOBE_FRAGMENT,
        });
        this._lobeMesh = new InstancedMesh(this._lobeGeometry, this._lobeMaterial, this._lobeCapacity);
        this._lobeMesh.name = "CloudFieldVolumeLobes";
        this._lobeMesh.frustumCulled = false;
        this._lobeMesh.renderOrder = -119;
        parent.add(this._lobeMesh);
        this._lobeStateKey = "";
    }

    private _disposeLobes() {
        if (this._lobeMesh) {
            this._lobeMesh.removeFromParent();
            this._lobeMesh.dispose();
        }
        this._lobeGeometry?.dispose();
        this._lobeMaterial?.dispose();
        this._lobeMesh = null;
        this._lobeGeometry = null;
        this._lobeMaterial = null;
        this._lobeCapacity = 0;
        this._lobeSegments = 0;
        this._lobeStateKey = "";
    }
}
