import type { RuntimeFieldCapabilities } from "../../../base/settings/transitions";

export const SUNFLY_GRASS_PRESET_CAPABILITIES: RuntimeFieldCapabilities = {
    "tree.camera_tiles.far_per_chunk": { kind: "rebuild", rebuildGroup: "grass.tiles" },
    "tree.camera_tiles.mid_per_chunk": { kind: "rebuild", rebuildGroup: "grass.tiles" },
    "tree.interaction.resolution": { kind: "rebuild", rebuildGroup: "grass.interaction" },
    "tree.outline.enabled": "discrete",
    "tree.outline.width": "continuous",
    "tree.w": { kind: "rebuild", rebuildGroup: "grass.blades" },
};

export const SUNFLY_CLOUD_PRESET_CAPABILITIES: RuntimeFieldCapabilities = {
    "island_clouds.distribution_source": "discrete",
    screen_quality: "discrete",
    screen_scale: { kind: "rebuild", rebuildGroup: "cloud.screen-target" },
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
