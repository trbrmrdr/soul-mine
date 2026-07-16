import type { RuntimeFieldCapabilities } from "../../../base/settings/transitions";

export const SUNFLY_GRASS_PRESET_CAPABILITIES: RuntimeFieldCapabilities = {
    "tree.camera_tiles.far_per_chunk": "rebuild",
    "tree.camera_tiles.mid_per_chunk": "rebuild",
    "tree.interaction.resolution": "rebuild",
    "tree.outline.enabled": "discrete",
    "tree.outline.width": "continuous",
    "tree.w": "rebuild",
};

export const SUNFLY_CLOUD_PRESET_CAPABILITIES: RuntimeFieldCapabilities = {
    "island_clouds.distribution_source": "discrete",
    screen_quality: "discrete",
    screen_scale: "rebuild",
    screen_steps: "continuous",
    "sky_time.hour": "continuous",
};

export const SUNFLY_CAMERA_PRESET_CAPABILITIES: RuntimeFieldCapabilities = {
    "param.pitch": "continuous",
    "param.yaw": "continuous",
    radius: "continuous",
};

export const SUNFLY_POST_EFFECTS_PRESET_CAPABILITIES: RuntimeFieldCapabilities = {
    "streak.intensity": "continuous",
};
