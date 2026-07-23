export type GrassNumericInterval = {
    min: number;
    max: number;
};

export const evaluateGrassPressure = (value: number, range: GrassNumericInterval) => {
    const min = Math.min(range.min, range.max);
    const max = Math.max(range.min, range.max);
    if (max - min <= 0.00001) return value >= max ? 1 : 0;
    const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
    return t * t * (3 - 2 * t);
};

type GrassIslandEnvelopeConfig = {
    radius: number;
    speed: number;
    life: number;
    end_falloff_width: number;
};

type GrassIslandBandConfig = GrassIslandEnvelopeConfig & {
    fade_in_time: number;
    release_time: number;
};

export const getGrassIslandReachWorld = (config: GrassIslandEnvelopeConfig) => {
    const radius = Math.max(0, Number(config.radius) || 0);
    const speed = Math.max(0, Number(config.speed) || 0);
    const life = Math.max(0, Number(config.life) || 0);
    return Math.min(radius, speed * life);
};

export const getGrassIslandFullReachWorld = (config: GrassIslandEnvelopeConfig) => {
    const reach = getGrassIslandReachWorld(config);
    const falloff = Math.min(reach, Math.max(0, Number(config.end_falloff_width) || 0));
    return Math.max(0, reach - falloff);
};

export const getGrassIslandBandWidthWorld = (
    config: GrassIslandBandConfig,
    pulseTravelTime: number,
) => {
    const speed = Math.max(0, Number(config.speed) || 0);
    const fadeIn = Math.max(0, Number(config.fade_in_time) || 0);
    const travel = Math.max(0, Number(pulseTravelTime) || 0);
    const release = Math.max(0, Number(config.release_time) || 0);
    return Math.min(
        getGrassIslandReachWorld(config),
        speed * (Math.max(fadeIn, travel) + release),
    );
};

export const evaluateGrassIslandEdgeStrength = (
    distance: number,
    config: GrassIslandEnvelopeConfig,
) => {
    const reach = getGrassIslandReachWorld(config);
    const path = Math.max(0, Number(distance) || 0);
    if (path > reach) return 0;
    const falloff = Math.min(reach, Math.max(0, Number(config.end_falloff_width) || 0));
    if (falloff <= 0.00001) return 1;
    return Math.max(0, Math.min(1, (reach - path) / falloff));
};
