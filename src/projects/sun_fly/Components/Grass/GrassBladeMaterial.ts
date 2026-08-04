import { RawShaderMaterial, Vector2 } from "three";

import type { GrassVisualDepthConfig } from "./GrassConfig";

// Один source используется Camera Tiles и Island Surface. Material variants
// отличаются только compile defines владельцев geometry.
export const GRASS_VERTEX_SRC = `

${require('./../shaders/MorphMesh/noise.glsl')}
${require('./../shaders/helper/ease.glsl')}
${require('./../shaders/partials/perlin3d.glsl')}
${require('./../shaders/partials/perlin4d.glsl')}
${require('./../shaders/WorldField/field_core.glsl')}

${require('./../shaders/MorphMesh/displace.glsl')}
${require('./../shaders/WorldField/analytic_height.glsl')}
${require('./../shaders/MorphMesh/displace_text.glsl')}

${require("./../shaders/grass/vertex.glsl")}
`;

export const GRASS_FRAGMENT_SRC = require("./../shaders/grass/fragment.glsl");

export const GRASS_ROOT_DENSITY_ATTRIBUTE = "rootDensity";

const setDirectionFromDegrees = (target: Vector2, degrees: number) => {
    const radians = degrees * Math.PI / 180;
    target.set(Math.cos(radians), Math.sin(radians));
};

/** Новые uniforms изолированы от Grass.ts и не создают отдельный material/pass. */
export function createGrassVisualDepthUniforms(config: GrassVisualDepthConfig) {
    const lightDirection = new Vector2();
    setDirectionFromDegrees(lightDirection, config.side_light_direction_deg);
    return {
        uVisualDepthEnabled: { value: config.enabled ? 1 : 0 },
        uFastOrientationEnabled: { value: config.fast_orientation ? 1 : 0 },
        uBladeHeightScaleRange: {
            value: new Vector2(config.height_scale.min, config.height_scale.max),
        },
        uBladeWidthScaleRange: {
            value: new Vector2(config.width_scale.min, config.width_scale.max),
        },
        uNaturalEdgeEnabled: { value: config.natural_edge_enabled ? 1 : 0 },
        uNaturalEdgeDensityRange: {
            value: new Vector2(config.natural_edge_density.min, config.natural_edge_density.max),
        },
        uNaturalEdgeMinHeight: { value: config.natural_edge_min_height },
        uTextureDetailContrast: { value: config.texture_contrast },
        uRootAoStrength: { value: config.root_ao_strength },
        uRootAoHeight: { value: config.root_ao_height },
        uSideLightStrength: { value: config.side_light_strength },
        uSideLightDirection: { value: lightDirection },
    };
}

/** Uniform-only apply: ни один slider A1 не меняет root/layout key. */
export function applyGrassVisualDepthUniforms(
    material: RawShaderMaterial,
    config: GrassVisualDepthConfig,
) {
    const uniforms = material.uniforms;
    uniforms.uVisualDepthEnabled.value = config.enabled ? 1 : 0;
    uniforms.uFastOrientationEnabled.value = config.fast_orientation ? 1 : 0;
    uniforms.uBladeHeightScaleRange.value.set(config.height_scale.min, config.height_scale.max);
    uniforms.uBladeWidthScaleRange.value.set(config.width_scale.min, config.width_scale.max);
    uniforms.uNaturalEdgeEnabled.value = config.natural_edge_enabled ? 1 : 0;
    uniforms.uNaturalEdgeDensityRange.value.set(
        config.natural_edge_density.min,
        config.natural_edge_density.max,
    );
    uniforms.uNaturalEdgeMinHeight.value = config.natural_edge_min_height;
    uniforms.uTextureDetailContrast.value = config.texture_contrast;
    uniforms.uRootAoStrength.value = config.root_ao_strength;
    uniforms.uRootAoHeight.value = config.root_ao_height;
    uniforms.uSideLightStrength.value = config.side_light_strength;
    setDirectionFromDegrees(
        uniforms.uSideLightDirection.value,
        config.side_light_direction_deg,
    );
}
