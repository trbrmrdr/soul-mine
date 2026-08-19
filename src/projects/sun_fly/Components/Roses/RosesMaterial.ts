import { Color, DoubleSide, RawShaderMaterial, Texture, Vector2, Vector3 } from "three";

import { createWorldFieldAnalyticHeightUniforms } from "../WorldField/WorldFieldAnalyticHeightUniforms";
import type { WorldFieldHeightTextureUniforms, WorldFieldUniforms } from "../WorldField/WorldFieldTypes";
import type { RosesConfig } from "./RosesConfig";

/**
 * Один RawShaderMaterial на весь пул роз. Vertex source склеивается из тех же
 * WorldField GLSL-партиалов, что у травы (высота поверхности через
 * getPosInMesh), плюс roses.vert.glsl. Uniforms поля публикует world-port
 * через bindMaterialUniforms; собственные uniforms роз имеют префикс uRose.
 */
export const ROSES_VERTEX_SRC = `
${require("./../shaders/MorphMesh/noise.glsl")}
${require("./../shaders/helper/ease.glsl")}
${require("./../shaders/partials/perlin3d.glsl")}
${require("./../shaders/partials/perlin4d.glsl")}
${require("./../shaders/WorldField/field_core.glsl")}
${require("./../shaders/MorphMesh/displace.glsl")}
${require("./../shaders/WorldField/analytic_height.glsl")}
${require("./../shaders/MorphMesh/displace_text.glsl")}
${require("./shaders/roses.vert.glsl")}
`;

export const ROSES_FRAGMENT_SRC = require("./shaders/roses.frag.glsl");

/** VAT-роза False Earth: те же WorldField-партиалы + roses_vat.vert; во fragment нужен snoise. */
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
${String(require("./shaders/roses_vat.frag.glsl")).replace(/^precision mediump float;\s*/, "")}
`;

const degToRad = Math.PI / 180;

export function createRosesMaterial(config: RosesConfig) {
    const material = new RawShaderMaterial({
        side: DoubleSide,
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

            uRoseTime: { value: 0 },
            uRoseFieldOrigin: { value: new Vector3() },
            uRoseSize: { value: new Vector2(config.shape.size.min, config.shape.size.max) },
            uRoseStemHeight: { value: new Vector2(config.shape.stem_height.min, config.shape.stem_height.max) },
            uRoseOpenAngle: { value: config.shape.open_deg * degToRad },
            uRoseWiltDroop: { value: config.shape.wilt_droop_deg * degToRad },
            uRoseWiltBend: { value: config.shape.wilt_bend },
            uRoseWindDir: { value: new Vector2(1, 0) },
            uRoseWindSway: { value: config.motion.wind_sway },
            uRoseWindLoad: { value: 0 },
            uRoseWindFreq: { value: config.motion.wind_freq },
            uRoseContactEnabled: { value: 0 },
            uRoseContactPos: { value: new Vector3() },
            uRoseContactRadius: { value: 1 },
            uRoseContactPush: { value: config.motion.contact_push },
            uRoseContactFlatten: { value: config.motion.contact_flatten },
            uRoseContactStrength: { value: 0 },

            uRosePetalBase: { value: new Color(config.color.petal_base) },
            uRosePetalEdge: { value: new Color(config.color.petal_edge) },
            uRoseStemColor: { value: new Color(config.color.stem) },
            uRoseLeafColor: { value: new Color(config.color.leaf) },
            uRoseLightDir: { value: new Vector3(0, 1, 0) },
            uRoseLightColor: { value: new Color(config.color.light_color) },
            uRoseGlowColor: { value: new Color(config.color.glow_color) },
            uRoseHueVariation: { value: config.color.hue_variation },
            uRoseWiltDarken: { value: config.color.wilt_darken },
            uRoseDiffuse: { value: config.color.diffuse },
            uRoseBacklight: { value: config.color.backlight },
            uRoseRimGlow: { value: config.color.rim_glow },
            uRoseRimPower: { value: config.color.rim_power },
            uRoseGlowWave: { value: config.color.glow_wave },
        },
        vertexShader: ROSES_VERTEX_SRC,
        fragmentShader: ROSES_FRAGMENT_SRC,
    });
    material.name = "Roses:PoolMaterial";
    return material;
}

/** Uniform-only apply художественных параметров; ни один не пересобирает пул. */
export function applyRosesStaticUniforms(material: RawShaderMaterial, config: RosesConfig) {
    const u = material.uniforms;
    u.uRoseSize.value.set(config.shape.size.min, config.shape.size.max);
    u.uRoseStemHeight.value.set(config.shape.stem_height.min, config.shape.stem_height.max);
    u.uRoseOpenAngle.value = config.shape.open_deg * degToRad;
    u.uRoseWiltDroop.value = config.shape.wilt_droop_deg * degToRad;
    u.uRoseWiltBend.value = config.shape.wilt_bend;
    u.uRoseWindSway.value = config.motion.wind_enabled ? config.motion.wind_sway : 0;
    u.uRoseWindFreq.value = config.motion.wind_freq;
    u.uRoseContactPush.value = config.motion.contact_push;
    u.uRoseContactFlatten.value = config.motion.contact_flatten;
    (u.uRosePetalBase.value as Color).set(config.color.petal_base);
    (u.uRosePetalEdge.value as Color).set(config.color.petal_edge);
    (u.uRoseStemColor.value as Color).set(config.color.stem);
    (u.uRoseLeafColor.value as Color).set(config.color.leaf);
    (u.uRoseGlowColor.value as Color).set(config.color.glow_color);
    u.uRoseHueVariation.value = config.color.hue_variation;
    u.uRoseWiltDarken.value = config.color.wilt_darken;
    u.uRoseDiffuse.value = config.color.diffuse;
    u.uRoseBacklight.value = config.color.backlight;
    u.uRoseRimGlow.value = config.color.rim_glow;
    u.uRoseRimPower.value = config.color.rim_power;
    u.uRoseGlowWave.value = config.color.glow_wave;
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

/**
 * Материал VAT-роз одного LOD: uniform-объекты мира/lifecycle/света/контакта
 * общие с процедурным материалом (spread того же map), поэтому per-frame apply
 * идёт один раз; VAT-специфичные uniforms имеют префикс uVat.
 */
export function createRosesVatMaterial(base: RawShaderMaterial, textures: RosesVatMaterialTextures, config: RosesConfig) {
    const material = new RawShaderMaterial({
        side: DoubleSide,
        uniforms: {
            ...base.uniforms,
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
            uVatLookAt: { value: config.vat.look_at },
            uVatSway: { value: config.vat.sway },
            uVatWindMode: { value: config.vat.wind_source === "world" ? 1 : 0 },
            uVatWindScale: { value: config.vat.wind_scale },
            uVatWindSpeed: { value: config.vat.wind_speed },
            uVatWindStrength: { value: config.vat.wind_strength },
            uVatPushRadius: { value: config.vat.push_radius },
            uVatPushAmount: { value: config.vat.push_amount },
            uVatPushDown: { value: config.vat.push_down },
            uVatSlopeAlign: { value: config.vat.slope_align ? 1 : 0 },
            uVatNormalScale: { value: config.vat.normal_scale },
            uVatGreen: { value: new Color(config.vat.green) },
            uVatGreen2: { value: new Color(config.vat.green2) },
            uVatNoiseScale: { value: new Vector2(config.vat.noise_scale.x, config.vat.noise_scale.y) },
            uVatHueShift: { value: config.vat.hue_shift },
            uVatHueRandomness: { value: config.vat.hue_randomness },
            uVatValueRandomness: { value: config.vat.value_randomness },
            uVatEmissive: { value: config.vat.emissive },
        },
        vertexShader: ROSES_VAT_VERTEX_SRC,
        fragmentShader: ROSES_VAT_FRAGMENT_SRC,
    });
    material.name = `Roses:VatMaterial:${textures.label}`;
    return material;
}

/** Uniform-only apply блока `vat` (масштаб world/VAT-единица считается из размера и высоты меша). */
export function applyRosesVatUniforms(material: RawShaderMaterial, config: RosesConfig, maxHeightUnits: number) {
    const u = material.uniforms;
    const v = config.vat;
    const unit = Math.max(1e-4, maxHeightUnits);
    u.uVatScale.value.set(v.size.min / unit, v.size.max / unit);
    u.uVatLookAt.value = v.look_at;
    u.uVatSway.value = v.sway;
    u.uVatWindMode.value = v.wind_source === "world" ? 1 : 0;
    u.uVatWindScale.value = v.wind_scale;
    u.uVatWindSpeed.value = v.wind_speed;
    u.uVatWindStrength.value = v.wind_strength;
    u.uVatPushRadius.value = v.push_radius;
    u.uVatPushAmount.value = v.push_amount;
    u.uVatPushDown.value = v.push_down;
    u.uVatSlopeAlign.value = v.slope_align ? 1 : 0;
    u.uVatNormalScale.value = v.normal_scale;
    (u.uVatGreen.value as Color).set(v.green);
    (u.uVatGreen2.value as Color).set(v.green2);
    u.uVatNoiseScale.value.set(v.noise_scale.x, v.noise_scale.y);
    u.uVatHueShift.value = v.hue_shift;
    u.uVatHueRandomness.value = v.hue_randomness;
    u.uVatValueRandomness.value = v.value_randomness;
    u.uVatEmissive.value = v.emissive;
}
