import type { ColorEnergyConfig } from "./ColorEnergyTypes";

export const COLOR_ENERGY_CONFIG_KEY = "color_energy_config_v1";

const clamp = (value: unknown, fallback: number, min: number, max: number) => {
    const n = Number(value);
    return Math.max(min, Math.min(max, Number.isFinite(n) ? n : fallback));
};

const clampInt = (value: unknown, fallback: number, min: number, max: number) => {
    return Math.floor(clamp(value, fallback, min, max));
};

const COLOR_ENERGY_DEFAULTS: ColorEnergyConfig = {
    enabled: true,
    capacity: 100,
    extraction: {
        threshold: 0.2,
        yield_per_area: 12,
        cluster_merge_radius: 1.6,
    },
    cloud: {
        burst_time: 0.22,
        drift_time: 0.42,
        magnet_time: 0.58,
        absorb_time: 0.26,
        burst_radius: 0.85,
        drift_speed: 0.7,
        wind_response: 0.42,
        collect_height: 0.18,
    },
    presentation: {
        particles_enabled: true,
        aura_enabled: true,
        hud_enabled: true,
        points_per_cluster: 44,
        aura_points: 112,
        point_size: 13,
        opacity: 0.9,
        aura_radius: 0.42,
        max_clusters: 12,
    },
    integrations: {
        wind_enabled: true,
        boost_gate_enabled: false,
        boost_cost: 100,
        bird_glow_hook_enabled: false,
        world_transition_hook_enabled: false,
    },
};

export function createColorEnergyConfig(): ColorEnergyConfig {
    return {
        enabled: COLOR_ENERGY_DEFAULTS.enabled,
        capacity: COLOR_ENERGY_DEFAULTS.capacity,
        extraction: { ...COLOR_ENERGY_DEFAULTS.extraction },
        cloud: { ...COLOR_ENERGY_DEFAULTS.cloud },
        presentation: { ...COLOR_ENERGY_DEFAULTS.presentation },
        integrations: { ...COLOR_ENERGY_DEFAULTS.integrations },
    };
}

export function normalizeColorEnergyConfigInPlace(config: ColorEnergyConfig): ColorEnergyConfig {
    const defaults = COLOR_ENERGY_DEFAULTS;
    const source = (config ?? createColorEnergyConfig()) as ColorEnergyConfig;
    const extraction = source.extraction ?? { ...defaults.extraction };
    const cloud = source.cloud ?? { ...defaults.cloud };
    const presentation = source.presentation ?? { ...defaults.presentation };
    const integrations = source.integrations ?? { ...defaults.integrations };

    source.enabled = source.enabled !== false;
    source.capacity = clamp(source.capacity, defaults.capacity, 1, 100000);

    extraction.threshold = clamp(extraction.threshold, defaults.extraction.threshold, 0.01, 0.95);
    extraction.yield_per_area = clamp(extraction.yield_per_area, defaults.extraction.yield_per_area, 0.001, 10000);
    extraction.cluster_merge_radius = clamp(extraction.cluster_merge_radius, defaults.extraction.cluster_merge_radius, 0.05, 100);

    cloud.burst_time = clamp(cloud.burst_time, defaults.cloud.burst_time, 0.01, 10);
    cloud.drift_time = clamp(cloud.drift_time, defaults.cloud.drift_time, 0, 20);
    cloud.magnet_time = clamp(cloud.magnet_time, defaults.cloud.magnet_time, 0.01, 20);
    cloud.absorb_time = clamp(cloud.absorb_time, defaults.cloud.absorb_time, 0.01, 10);
    cloud.burst_radius = clamp(cloud.burst_radius, defaults.cloud.burst_radius, 0.01, 20);
    cloud.drift_speed = clamp(cloud.drift_speed, defaults.cloud.drift_speed, 0, 20);
    cloud.wind_response = clamp(cloud.wind_response, defaults.cloud.wind_response, 0, 5);
    cloud.collect_height = clamp(cloud.collect_height, defaults.cloud.collect_height, -10, 20);

    presentation.particles_enabled = presentation.particles_enabled !== false;
    presentation.aura_enabled = presentation.aura_enabled !== false;
    presentation.hud_enabled = presentation.hud_enabled !== false;
    presentation.points_per_cluster = clampInt(presentation.points_per_cluster, defaults.presentation.points_per_cluster, 1, 64);
    presentation.aura_points = clampInt(presentation.aura_points, defaults.presentation.aura_points, 0, 256);
    presentation.point_size = clamp(presentation.point_size, defaults.presentation.point_size, 0.5, 80);
    presentation.opacity = clamp(presentation.opacity, defaults.presentation.opacity, 0, 1);
    presentation.aura_radius = clamp(presentation.aura_radius, defaults.presentation.aura_radius, 0.01, 10);
    presentation.max_clusters = clampInt(presentation.max_clusters, defaults.presentation.max_clusters, 1, 16);

    integrations.wind_enabled = integrations.wind_enabled !== false;
    integrations.boost_gate_enabled = integrations.boost_gate_enabled === true;
    integrations.boost_cost = clamp(integrations.boost_cost, source.capacity, 0.001, source.capacity);
    integrations.bird_glow_hook_enabled = integrations.bird_glow_hook_enabled === true;
    integrations.world_transition_hook_enabled = integrations.world_transition_hook_enabled === true;

    source.extraction = extraction;
    source.cloud = cloud;
    source.presentation = presentation;
    source.integrations = integrations;
    return source;
}

export function applyColorEnergyDefaultsInPlace(config: ColorEnergyConfig) {
    const defaults = createColorEnergyConfig();
    config.enabled = defaults.enabled;
    config.capacity = defaults.capacity;
    Object.assign(config.extraction, defaults.extraction);
    Object.assign(config.cloud, defaults.cloud);
    Object.assign(config.presentation, defaults.presentation);
    Object.assign(config.integrations, defaults.integrations);
    return config;
}
