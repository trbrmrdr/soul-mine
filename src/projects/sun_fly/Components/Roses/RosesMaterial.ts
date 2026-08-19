import { Color, DoubleSide, RawShaderMaterial, Texture, Vector2, Vector3 } from "three";

import { createWorldFieldAnalyticHeightUniforms } from "../WorldField/WorldFieldAnalyticHeightUniforms";
import type { AnyUniformMap, WorldFieldHeightTextureUniforms, WorldFieldUniforms } from "../WorldField/WorldFieldTypes";
import type { RosesConfig } from "./RosesConfig";

/**
 * Материалы роз False Earth (порт vatMaterial.ts, Ming-Jyun Hung, MIT —
 * LICENSE.momentchan-false-earth.txt). Один общий uniform-map на owner (мир,
 * lifecycle-время, ветер, контакт, свет) и по RawShaderMaterial на LOD-меш:
 * материалы строятся spread-ом общих uniform-объектов, поэтому per-frame apply
 * делается один раз. Vertex source склеивается из тех же WorldField
 * GLSL-партиалов, что у травы (высота поверхности через getPosInMesh).
 */
export const ROSES_VAT_VERTEX_SRC = `
${require("./../shaders/MorphMesh/noise.glsl")}
${require("./../shaders/helper/ease.glsl")}
${require("./../shaders/partials/perlin3d.glsl")}
${require("./../shaders/partials/perlin4d.glsl")}
${require("./../shaders/WorldField/field_core.glsl")}
${require("./../shaders/MorphMesh/displace.glsl")}
${require("./../shaders/WorldField/analytic_height.glsl")}
${require("./../shaders/MorphMesh/displace_text.glsl")}
${require("./shaders/roses_vat.vert.glsl")}
`;
// highp во fragment обязателен: snoise (mod289 и большие константы) в mediump
// переполняется → NaN → жёлтая заливка всей розы.
export const ROSES_VAT_FRAGMENT_SRC = `precision highp float;
${require("./../shaders/MorphMesh/noise.glsl")}
${String(require("./shaders/roses_vat.frag.glsl")).replace(/^precision (highp|mediump) float;\s*/, "")}
`;

/** Общие uniforms owner-а: WorldField + lifecycle/ветер/контакт/свет (префикс uRose). */
export function createRosesSharedUniforms(config: RosesConfig): AnyUniformMap {
    return {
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

        uRoseTime: { value: 0 },
        uRoseFieldOrigin: { value: new Vector3() },
        uRoseWindDir: { value: new Vector2(1, 0) },
        uRoseWindLoad: { value: 0 },
        uRoseContactEnabled: { value: 0 },
        uRoseContactPos: { value: new Vector3() },
        uRoseContactRadius: { value: 1 },
        uRoseContactStrength: { value: 0 },
        uRoseLightDir: { value: new Vector3(0, 1, 0) },
        uRoseLightColor: { value: new Color(config.color.light_color) },
        uRoseGlowColor: { value: new Color(config.color.glow_color) },
        uRoseDiffuse: { value: config.color.diffuse },
        uRoseBacklight: { value: config.color.backlight },
        uRoseRimGlow: { value: config.color.rim_glow },
        uRoseRimPower: { value: config.color.rim_power },
        uRoseGlowWave: { value: config.color.glow_wave },
    };
}

/** Uniform-only apply блока `color` (свет/сияние). */
export function applyRosesStaticUniforms(uniforms: AnyUniformMap, config: RosesConfig) {
    (uniforms.uRoseLightColor.value as Color).set(config.color.light_color);
    (uniforms.uRoseGlowColor.value as Color).set(config.color.glow_color);
    uniforms.uRoseDiffuse.value = config.color.diffuse;
    uniforms.uRoseBacklight.value = config.color.backlight;
    uniforms.uRoseRimGlow.value = config.color.rim_glow;
    uniforms.uRoseRimPower.value = config.color.rim_power;
    uniforms.uRoseGlowWave.value = config.color.glow_wave;
}

export type RosesVatMaterialTextures = {
    posTex: Texture;
    nrmTex: Texture;
    petalDiffuse: Texture;
    petalNormal: Texture;
    outline: Texture;
    frameCount: number;
    textureWidth: number;
    compressNormal: boolean;
    maxHeightUnits: number;
    label: string;
};

/** Материал одного LOD-меша: общие uniform-объекты + VAT-специфичные (префикс uVat). */
export function createRosesVatMaterial(shared: AnyUniformMap, textures: RosesVatMaterialTextures, config: RosesConfig) {
    const material = new RawShaderMaterial({
        side: DoubleSide,
        uniforms: {
            ...shared,
            uVatPosTex: { value: textures.posTex },
            uVatNrmTex: { value: textures.nrmTex },
            uVatPetalDiffuse: { value: textures.petalDiffuse },
            uVatPetalNormal: { value: textures.petalNormal },
            uVatOutline: { value: textures.outline },
            uVatFrames: { value: textures.frameCount },
            uVatTexWidth: { value: textures.textureWidth },
            uVatCompressNormal: { value: textures.compressNormal ? 1 : 0 },
            uVatMaxHeight: { value: textures.maxHeightUnits },
            uVatScale: { value: new Vector2(1, 1) },
            uVatLodBand: { value: new Vector2(0, 1e9) },
            uVatLookAt: { value: config.rose.look_at },
            uVatSway: { value: config.rose.sway },
            uVatWindMode: { value: config.motion.wind_source === "world" ? 1 : 0 },
            uVatWindScale: { value: config.rose.wind_scale },
            uVatWindSpeed: { value: config.rose.wind_speed },
            uVatWindStrength: { value: config.rose.wind_strength },
            uVatPushRadius: { value: config.rose.push_radius },
            uVatPushAmount: { value: config.rose.push_amount },
            uVatPushDown: { value: config.rose.push_down },
            uVatSlopeAlign: { value: config.rose.slope_align ? 1 : 0 },
            uVatFrustumCull: { value: config.rose.frustum_cull ? 1 : 0 },
            uVatNormalScale: { value: config.rose.normal_scale },
            uVatGreen: { value: new Color(config.rose.green) },
            uVatGreen2: { value: new Color(config.rose.green2) },
            uVatNoiseScale: { value: new Vector2(config.rose.noise_scale.x, config.rose.noise_scale.y) },
            uVatHueShift: { value: config.rose.hue_shift },
            uVatHueRandomness: { value: config.rose.hue_randomness },
            uVatValueRandomness: { value: config.rose.value_randomness },
            uVatEmissive: { value: config.rose.emissive },
        },
        vertexShader: ROSES_VAT_VERTEX_SRC,
        fragmentShader: ROSES_VAT_FRAGMENT_SRC,
    });
    material.name = `Roses:VatMaterial:${textures.label}`;
    return material;
}

/** Uniform-only apply блока `rose` (масштаб world/VAT-единица считается из размера и высоты меша). */
export function applyRosesVatUniforms(material: RawShaderMaterial, config: RosesConfig, maxHeightUnits: number) {
    const u = material.uniforms;
    const v = config.rose;
    const unit = Math.max(1e-4, maxHeightUnits);
    u.uVatScale.value.set(v.size.min / unit, v.size.max / unit);
    u.uVatLookAt.value = v.look_at;
    u.uVatSway.value = config.motion.wind_enabled ? v.sway : 0;
    u.uVatWindMode.value = config.motion.wind_source === "world" ? 1 : 0;
    u.uVatWindScale.value = v.wind_scale;
    u.uVatWindSpeed.value = v.wind_speed;
    u.uVatWindStrength.value = v.wind_strength;
    u.uVatPushRadius.value = v.push_radius;
    u.uVatPushAmount.value = v.push_amount;
    u.uVatPushDown.value = v.push_down;
    u.uVatSlopeAlign.value = v.slope_align ? 1 : 0;
    u.uVatFrustumCull.value = v.frustum_cull ? 1 : 0;
    u.uVatNormalScale.value = v.normal_scale;
    (u.uVatGreen.value as Color).set(v.green);
    (u.uVatGreen2.value as Color).set(v.green2);
    u.uVatNoiseScale.value.set(v.noise_scale.x, v.noise_scale.y);
    u.uVatHueShift.value = v.hue_shift;
    u.uVatHueRandomness.value = v.hue_randomness;
    u.uVatValueRandomness.value = v.value_randomness;
    u.uVatEmissive.value = v.emissive;
}
