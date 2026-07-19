import type { RuntimeFieldCapabilities } from "../../../base/settings/transitions";

export const SUNFLY_GRASS_PRESET_CAPABILITIES: RuntimeFieldCapabilities = {
    "tree.camera_tiles.far_per_chunk": { kind: "rebuild", rebuildGroup: "grass.tiles" },
    "tree.camera_tiles.mid_per_chunk": { kind: "rebuild", rebuildGroup: "grass.tiles" },
    "tree.interaction.resolution": { kind: "rebuild", rebuildGroup: "grass.interaction" },
    "tree.outline.enabled": "discrete",
    "tree.outline.width": "continuous",
    "tree.w": { kind: "rebuild", rebuildGroup: "grass.blades" },
    "tree.island_surface": { kind: "rebuild", rebuildGroup: "grass.island-surface" },
    "tree.camera_tiles.stream_fade.curve": "continuous",
    "tree.camera_tiles.lod_transition.curve": "continuous",
    "tree.interaction.actor_radius_scale": "continuous",
    "tree.interaction.actor_height_scale": "continuous",
    "tree.interaction.actor_pressure_gain": "continuous",
    "tree.interaction.actor_softness_scale": "continuous",
    "tree.interaction.speed_range.min": "continuous",
    "tree.interaction.speed_range.max": "continuous",
    "tree.interaction.pulse.pressure_range.min": "continuous",
    "tree.interaction.pulse.pressure_range.max": "continuous",
    "tree.interaction.pulse.island.radius": "continuous",
    "tree.interaction.pulse.island.speed": "continuous",
    "tree.interaction.pulse.island.life": "continuous",
    "tree.interaction.pulse.island.fade_in_time": "continuous",
    "tree.interaction.pulse.island.end_falloff_width": "continuous",
    "tree.interaction.pulse.island.release_time": "continuous",
    "tree.interaction.pulse.island.color": "discrete",
    "tree.interaction.pulse.island.connect": "continuous",
    "tree.interaction.pulse.island.mix": "continuous",
    "tree.interaction.preview.height": "continuous",
    "tree.interaction.preview.opacity": "continuous",
};

export const SUNFLY_CLOUD_PRESET_CAPABILITIES: RuntimeFieldCapabilities = {
    "island_clouds.distribution_source": "discrete",
    screen_quality: "discrete",
    screen_scale: { kind: "rebuild", rebuildGroup: "cloud.screen-target" },
    screen_steps: "continuous",
    "sky_time.hour": "continuous",
    "sky.day_night_mix": "continuous",
};

export const SUNFLY_CAMERA_PRESET_CAPABILITIES: RuntimeFieldCapabilities = {
    "param.pitch": "continuous",
    "param.yaw": "continuous",
    radius: "continuous",
    "collision.actor_exclusion.center_offset": "continuous",
    "collision.actor_exclusion.radius_xz_k": "continuous",
    "collision.actor_exclusion.radius_y_k": "continuous",
};

export const SUNFLY_POST_EFFECTS_PRESET_CAPABILITIES: RuntimeFieldCapabilities = {
    "streak.intensity": "continuous",
};

/** HeroSpirit owns one GPU pool, so a save switch rebuilds it atomically once. */
export const SUNFLY_HERO_SPIRIT_PRESET_CAPABILITIES: RuntimeFieldCapabilities = {
    "**": { kind: "rebuild", rebuildGroup: "hero-spirit.runtime" },
};

/**
 * Эти владельцы переключают уже существующий runtime state. Числа без отдельной
 * декларации меняются дискретно: Project Save не симулирует движение GUI-слайдера,
 * а атомарно применяет выбранный TwinBake-вариант в работающей сцене.
 */
export const SUNFLY_HERO_MOTION_PRESET_CAPABILITIES: RuntimeFieldCapabilities = {
    "motion.start.speed_curve": "continuous",
    "motion.cruise.acc_curve": "continuous",
    "motion.cruise.dec_curve": "continuous",
    "motion.control.directional.pitch_curve": "continuous",
    "field.field_curve": "continuous",
    "animation.yz_pose.curve": "continuous",
    "animation.y_curve": "continuous",
    "animation.z_turn_curve": "continuous",
    "animation.vertical_pose.x_curve": "continuous",
    "jump.jump_curve": "continuous",
    "jump.jump_1_curve": "continuous",
    "jump.jump_2_curve": "continuous",
    "jump.air_lift_curve": "continuous",
    "jump.air_lift_release_curve": "continuous",
    "boost.boost_curve": "continuous",
    "fall.dive_curve": "continuous",
};

export const SUNFLY_DEBUG_MAP_PRESET_CAPABILITIES: RuntimeFieldCapabilities = {
    world_zoom: "continuous",
};

export const SUNFLY_FIELD_DEBUG_PRESET_CAPABILITIES: RuntimeFieldCapabilities = {
    focus_dim: "continuous",
    focus_fade_t: "continuous",
    focus_surface_opacity: "continuous",
    focus_vector_thickness: "continuous",
    vector_scale: "continuous",
    vector_band: "continuous",
    point_size: "continuous",
    field_extent_mul: "continuous",
    surface_opacity: "continuous",
    render_chunk_resolution: { kind: "rebuild", rebuildGroup: "field-debug.surface" },
    render_chunk_window: { kind: "rebuild", rebuildGroup: "field-debug.surface" },
    render_chunk_padding: { kind: "rebuild", rebuildGroup: "field-debug.surface" },
    sample_resolution: { kind: "rebuild", rebuildGroup: "field-debug.volume" },
    vector_chunk_window: { kind: "rebuild", rebuildGroup: "field-debug.volume" },
};

export const SUNFLY_ISLAND_FIELD_PRESET_CAPABILITIES: RuntimeFieldCapabilities = {
    generation: { kind: "rebuild", rebuildGroup: "island-field.generation" },
    shape: { kind: "rebuild", rebuildGroup: "island-field.generation" },
    "appearance.flat_shading": { kind: "rebuild", rebuildGroup: "island-field.appearance" },
};

export const SUNFLY_MORPH_MESH_PRESET_CAPABILITIES: RuntimeFieldCapabilities = {
    "shaderMat.display": "discrete",
    "shaderMat.wirframe": "discrete",
};

export const SUNFLY_WORLD_VISUAL_PRESET_CAPABILITIES: RuntimeFieldCapabilities = {
    trees: { kind: "rebuild", rebuildGroup: "world-visual.trees" },
};

export const SUNFLY_WORLD_TRANSITION_PRESET_CAPABILITIES: RuntimeFieldCapabilities = {
    "transition.enter_upper_cells": "continuous",
};

export const SUNFLY_COLOR_ENERGY_PRESET_CAPABILITIES: RuntimeFieldCapabilities = {
    "presentation.point_size": "continuous",
};

export const SUNFLY_WORLD_WIND_PRESET_CAPABILITIES: RuntimeFieldCapabilities = {};

/**
 * World Map is an editor/presentation owner. Document extents are applied
 * atomically, while visual sampling controls can participate in live preset
 * transitions without rebuilding any production owner.
 */
export const SUNFLY_WORLD_MAP_PRESET_CAPABILITIES: RuntimeFieldCapabilities = {
    "surface_opacity": "continuous",
    "height_exaggeration": "continuous",
    "refresh_interval_s": "continuous",
    "document": { kind: "rebuild", rebuildGroup: "world-map.document" },
};

export const SUNFLY_HERO_AUTO_MOTION_PRESET_CAPABILITIES: RuntimeFieldCapabilities = {
    "forward.curve": "continuous",
    "sequence.vertical.curve": "continuous",
    "sequence.horizontal.curve": "continuous",
};
