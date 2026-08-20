import { Color, FrontSide, RawShaderMaterial, Vector2, Vector3, Vector4 } from "three";

import { createWorldFieldAnalyticHeightUniforms } from "../WorldField/WorldFieldAnalyticHeightUniforms";
import type { WorldFieldHeightTextureUniforms, WorldFieldUniforms } from "../WorldField/WorldFieldTypes";
import {
    WATER_WAKE_CAPACITY_MAX,
    WATER_WAVE_COUNT_MAX,
    type WaterConfig,
} from "./WaterConfig";

/**
 * Один RawShaderMaterial на тайлы и дальнее кольцо. Обе стадии склеиваются из
 * тех же WorldField GLSL-партиалов, что у травы/роз (высота рельефа через
 * getPosInMesh), плюс water_common.glsl и стадия. Uniforms поля публикует
 * world-port через bindMaterialUniforms; собственные uniforms воды — uWater*/
const WORLD_FIELD_PARTIALS = `
${require("./../shaders/MorphMesh/noise.glsl")}
${require("./../shaders/helper/ease.glsl")}
${require("./../shaders/partials/perlin3d.glsl")}
${require("./../shaders/partials/perlin4d.glsl")}
${require("./../shaders/WorldField/field_core.glsl")}
${require("./../shaders/MorphMesh/displace.glsl")}
${require("./../shaders/WorldField/analytic_height.glsl")}
${require("./../shaders/MorphMesh/displace_text.glsl")}
${require("./shaders/water_common.glsl")}
`;

// Fragment stage не имеет default precision для float: объявляем первой строкой
// в обеих стадиях, чтобы общие uniforms совпадали по точности.
const PRECISION_HEADER = "precision highp float;\nprecision highp int;\n";

export const WATER_VERTEX_SRC = `${PRECISION_HEADER}${WORLD_FIELD_PARTIALS}
${require("./shaders/water.vert.glsl")}
`;

export const WATER_FRAGMENT_SRC = `${PRECISION_HEADER}${WORLD_FIELD_PARTIALS}
${require("./shaders/water.frag.glsl")}
`;

const degToRad = Math.PI / 180;

const makeVector4Array = (count: number) => {
    const out: Vector4[] = [];
    for (let i = 0; i < count; i++) out.push(new Vector4());
    return out;
};

const makeVector2Array = (count: number) => {
    const out: Vector2[] = [];
    for (let i = 0; i < count; i++) out.push(new Vector2(1, 0));
    return out;
};

export function createWaterMaterial(config: WaterConfig) {
    const material = new RawShaderMaterial({
        transparent: true,
        depthTest: true,
        uniforms: {
            ...({
                time: { value: 0.0 },
                amplitude: { value: 0 },
                frequency: { value: 0 },
                speed: { value: new Vector2() },
                uFieldOffset: { value: new Vector2() },
                uDPosMap_time: { value: null },
                uDpos: { value: new Vector3() },
            } as WorldFieldUniforms),
            ...({
                uTexture_height: { value: null },
                uTexture_size: { value: 0 },
                uTexture_px: { value: 0 },
                uTexture_offset: { value: new Vector2() },
                uTexture_ring_offset: { value: new Vector2() },
                uTexture_window_chunks: { value: 1 },
                uTexture_chunk_resolution: { value: 1 },
                uMeshFieldOffset: { value: new Vector2() },
            } as WorldFieldHeightTextureUniforms),
            // uTexture_amplitude и analytic height приходят из общей фабрики.
            ...createWorldFieldAnalyticHeightUniforms(),

            uGroundHeightMaskEnabled: { value: 0 },
            uGroundHeightMaskMode: { value: 1 },
            uGroundHeightMaskMin: { value: -0.1 },
            uGroundHeightMaskMax: { value: 0.1 },
            uGroundHeightMaskInvert: { value: 0 },
            uGroundHeightMaskStrength: { value: 1 },
            uGroundHeightMaskCutoff: { value: 0.5 },
            uGroundHeightMaskSoftness: { value: 0.08 },

            uWaterTime: { value: 0 },
            uWaterFieldOrigin: { value: new Vector3() },
            uWaterLevel: { value: config.surface.level },
            uWaterAnchor: { value: new Vector2() },
            uWaterWaveFade: { value: new Vector2(0, 1) },
            // Волны автоматически затухают на этой глубине, чтобы shoreline
            // оставался неподвижным даже при сильном FFT choppiness.
            uWaterShoreWaveDepth: { value: 0.5 },
            // Global dli/waves textures; ready=0 keeps the existing Gerstner path.
            uWaterSpectralReady: { value: 0 },
            uWaterSpectralSize: { value: Math.max(1, config.waves.size * 500) },
            uWaterDisplacementMap: { value: null },
            uWaterNormalMap: { value: null },

            uWaveCount: { value: 0 },
            uWaveParams: { value: makeVector4Array(WATER_WAVE_COUNT_MAX) },
            uWaveDir: { value: makeVector2Array(WATER_WAVE_COUNT_MAX) },

            uWakeCount: { value: 0 },
            uWakeA: { value: makeVector4Array(WATER_WAKE_CAPACITY_MAX) },
            uWakeB: { value: makeVector4Array(WATER_WAKE_CAPACITY_MAX) },
            uWakeParams: { value: new Vector4(1, 1, 1, 0) },
            uWakeBounds: { value: new Vector4(0, 0, 0, 0) },

            // Режим ocean (пример dli/waves): (shading flag, exposure, world sky flag, sky_intensity)
            uWaterOceanMode: { value: new Vector4(1, 0.35, 0, 12.8) },
            uWaterOcean: { value: new Color(config.color.ocean_color) },
            uWaterSkyHdr: { value: new Color(config.color.sky_color) },
            uWaterDepthBias: { value: config.render.depth_bias },
            uWaterShallow: { value: new Color(config.color.shallow) },
            uWaterDeep: { value: new Color(config.color.deep) },
            uWaterAbsorption: { value: config.color.absorption },
            uWaterOpacity: { value: config.color.opacity },
            uWaterShoreFade: { value: config.color.shore_fade },
            uWaterZenith: { value: new Color(config.color.zenith) },
            uWaterHorizon: { value: new Color(config.color.horizon) },
            uWaterFresnel: { value: new Vector4(config.color.fresnel_power, config.color.fresnel_strength, config.color.fresnel_alpha, 0) },
            uWaterSunDir: { value: new Vector3(0, 1, 0) },
            uWaterSunColor: { value: new Color(config.color.sun_color) },
            uWaterSun: { value: new Vector2(config.color.sun_power, config.color.sun_strength) },
            uWaterFoamColor: { value: new Color(config.color.foam_color) },
            uWaterFoam: { value: new Vector4(1, 0.25, 0.4, 0.6) },
            uWaterWakeFoam: { value: config.wake.foam },
            uWaterMicro: { value: new Vector4(0.35, 1, 0.4, 0) },
            uWaterMicroFade: { value: new Vector2(6, 30) },
            uWaterFarFade: { value: new Vector2(60, 400) },
            uWaterFarMix: { value: config.color.far_color_mix },
        },
        vertexShader: WATER_VERTEX_SRC,
        fragmentShader: WATER_FRAGMENT_SRC,
    });
    material.name = "Water:SurfaceMaterial";
    material.defines = { WATER_SHORE_PER_FRAGMENT: 1 };
    applyWaterStaticUniforms(material, config);
    return material;
}

/**
 * Uniform-only apply художественных и render-параметров. Единственная
 * перекомпиляция — смена shore_per_fragment (define).
 */
export function applyWaterStaticUniforms(material: RawShaderMaterial, config: WaterConfig) {
    const u = material.uniforms;
    const color = config.color;
    const waves = config.waves;
    const size = Math.max(0.01, waves.size);
    const timeScale = Math.max(0, waves.time_scale);
    u.uWaterLevel.value = config.surface.level;
    const oceanMode = u.uWaterOceanMode.value as Vector4;
    oceanMode.x = color.shading === "ocean" ? 1 : 0;
    oceanMode.y = color.exposure;
    oceanMode.w = color.sky_intensity;
    (u.uWaterOcean.value as Color).set(color.ocean_color);
    (u.uWaterSkyHdr.value as Color).set(color.sky_color).multiplyScalar(color.sky_intensity);
    u.uWaterDepthBias.value = config.render.depth_bias;
    (u.uWaterShallow.value as Color).set(color.shallow);
    (u.uWaterDeep.value as Color).set(color.deep);
    u.uWaterAbsorption.value = color.absorption;
    u.uWaterOpacity.value = color.opacity;
    u.uWaterShoreFade.value = Math.max(0.001, color.shore_fade);
    (u.uWaterZenith.value as Color).set(color.zenith);
    (u.uWaterHorizon.value as Color).set(color.horizon);
    (u.uWaterFresnel.value as Vector4).set(color.fresnel_power, color.fresnel_strength, color.fresnel_alpha, 0);
    (u.uWaterSunColor.value as Color).set(color.sun_color);
    (u.uWaterSun.value as Vector2).set(color.sun_power, color.sun_strength);
    (u.uWaterFoamColor.value as Color).set(color.foam_color);
    (u.uWaterFoam.value as Vector4).set(color.foam_enabled ? 1 : 0, color.foam_shore_depth, color.foam_crest, color.foam_intensity);
    u.uWaterWakeFoam.value = config.wake.enabled ? config.wake.foam : 0;
    // Микроволны масштабируются size и time_scale вместе с Gerstner-набором.
    (u.uWaterMicro.value as Vector4).set(
        waves.enabled ? waves.micro_strength : 0,
        (Math.PI * 2) / Math.max(0.005, waves.micro_scale * size),
        waves.micro_speed * timeScale,
        0,
    );
    (u.uWaterMicroFade.value as Vector2).set(waves.micro_fade.min, Math.max(waves.micro_fade.min + 0.01, waves.micro_fade.max));
    (u.uWaterFarFade.value as Vector2).set(color.far_fade.min, Math.max(color.far_fade.min + 0.01, color.far_fade.max));
    u.uWaterFarMix.value = color.far_color_mix;
    (u.uWakeParams.value as Vector4).set(
        Math.max(0.05, config.wake.life_s),
        config.wake.ring_speed,
        (Math.PI * 2) / Math.max(0.005, config.wake.ring_wavelength),
        config.wake.enabled ? config.wake.height : 0,
    );

    const render = config.render;
    material.depthWrite = render.depth_write;
    material.side = FrontSide;
    material.polygonOffset = render.polygon_offset;
    material.polygonOffsetFactor = render.polygon_offset ? -1 : 0;
    material.polygonOffsetUnits = render.polygon_offset ? -1 : 0;
    const wantPerFragment = render.shore_per_fragment;
    const hasPerFragment = !!material.defines && material.defines.WATER_SHORE_PER_FRAGMENT !== undefined;
    if (wantPerFragment !== hasPerFragment) {
        material.defines = wantPerFragment ? { WATER_SHORE_PER_FRAGMENT: 1 } : {};
        material.needsUpdate = true;
    }
}

/**
 * Пересчёт Gerstner-набора из конфига: длины/амплитуды по геометрической
 * прогрессии, направления — базовое ± детерминированный разброс, скорость по
 * дисперсии глубокой воды (c ∝ √L). Возвращает суммарную амплитуду и
 * горизонтальный дрейф для AABB тайлов.
 */
const SPREAD_PATTERN = [0, 0.7, -0.5, 1, -0.85, 0.3, -1, 0.55];

export type WaterWaveBounds = { amplitude: number; drift: number };

export function applyWaterWaveUniforms(
    material: RawShaderMaterial,
    config: WaterConfig,
    directionDeg: number,
    amplitudeScale: number,
    out: WaterWaveBounds,
): WaterWaveBounds {
    const u = material.uniforms;
    const waves = config.waves;
    const params = u.uWaveParams.value as Vector4[];
    const dirs = u.uWaveDir.value as Vector2[];
    const count = waves.enabled ? Math.max(0, Math.min(WATER_WAVE_COUNT_MAX, Math.round(waves.count))) : 0;
    // size масштабирует длины и амплитуды (как «Size» примера), wind_speed —
    // амплитуды (сила ветра), time_scale — угловые частоты. Фазовая скорость по
    // дисперсии глубокой воды ∝ √L, поэтому мелкие волны сами замедляются.
    const size = Math.max(0.01, waves.size);
    const windAmp = Math.max(0, waves.wind_speed) * amplitudeScale;
    const timeScale = Math.max(0, waves.time_scale);
    let sumA = 0;
    let sumDrift = 0;
    for (let i = 0; i < WATER_WAVE_COUNT_MAX; i++) {
        if (i >= count) {
            params[i].set(0, 1, 0, 0);
            dirs[i].set(1, 0);
            continue;
        }
        const wavelength = Math.max(0.01, waves.wavelength * size * Math.pow(waves.octave_ratio, i));
        const amplitude = Math.max(0, waves.amplitude * size * windAmp * Math.pow(waves.amplitude_ratio, i));
        const k = (Math.PI * 2) / wavelength;
        const phaseSpeed = waves.speed * Math.sqrt(wavelength / Math.max(0.05, waves.wavelength));
        const omega = phaseSpeed * k * timeScale;
        // Q_i = steepness / (k·A·N): сумма смещений не заворачивается в петлю.
        const q = amplitude > 1e-6 && count > 0 ? Math.min(1, waves.steepness / (k * amplitude * count)) : 0;
        const angle = (directionDeg + waves.spread_deg * SPREAD_PATTERN[i % SPREAD_PATTERN.length]) * degToRad;
        params[i].set(amplitude, k, omega, q);
        dirs[i].set(Math.cos(angle), Math.sin(angle));
        sumA += amplitude;
        sumDrift += q * amplitude;
    }
    u.uWaveCount.value = count;
    out.amplitude = sumA;
    out.drift = sumDrift;
    return out;
}

/** Uniform-only switch between the shared FFT textures and Gerstner fallback. */
export function applyWaterSpectralUniforms(
    material: RawShaderMaterial,
    displacement: unknown,
    normal: unknown,
    physicalSize: number,
    ready: boolean,
) {
    const u = material.uniforms;
    u.uWaterSpectralReady.value = ready ? 1 : 0;
    u.uWaterSpectralSize.value = Math.max(1, physicalSize);
    u.uWaterDisplacementMap.value = displacement;
    u.uWaterNormalMap.value = normal;
}
