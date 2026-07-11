export type HeroSpiritQuality = "low" | "medium" | "high" | "ultra";
export type HeroSpiritBlend = "additive" | "alpha";

export type HeroSpiritConfig = {
    enabled: boolean;
    flight_only: boolean;
    quality: HeroSpiritQuality;
    density: number;
    emission: {
        radius: number;
        lifetime: number;
        lifetime_variation: number;
        offset_right: number;
        offset_up: number;
        offset_back: number;
        reset_distance: number;
    };
    flow: {
        speed: number;
        curl_strength: number;
        curl_scale: number;
        curl_speed: number;
        turbulence: number;
        radial_speed: number;
        velocity_inherit: number;
        attraction: number;
        direction_x: number;
        direction_y: number;
        direction_z: number;
    };
    appearance: {
        color_start: string;
        color_end: string;
        color_speed: string;
        speed_color_mix: number;
        opacity: number;
        width: number;
        fade_in: number;
        fade_out: number;
        blend: HeroSpiritBlend;
        depth_test: boolean;
    };
    trail: {
        base_length: number;
        speed_length: number;
        motion_mix: number;
        boost_multiplier: number;
    };
};

export const HERO_SPIRIT_QUALITY_SIZE: Record<HeroSpiritQuality, readonly [number, number]> = {
    low: [64, 64],
    medium: [128, 128],
    high: [256, 128],
    ultra: [256, 256],
};

const number = (value: unknown, fallback: number, min: number, max: number) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : fallback;
};

const record = (value: unknown): Record<string, any> => {
    return value && typeof value === "object" ? value as Record<string, any> : {};
};

const color = (value: unknown, fallback: string) => {
    return typeof value === "string" && value.length > 0 ? value : fallback;
};

export function createHeroSpiritConfig(): HeroSpiritConfig {
    return {
        enabled: true,
        flight_only: true,
        quality: "medium",
        density: 0.16,
        emission: {
            radius: 0.045,
            lifetime: 1.25,
            lifetime_variation: 0.32,
            offset_right: 0,
            offset_up: 0,
            offset_back: 0.02,
            reset_distance: 3,
        },
        flow: {
            speed: 1,
            curl_strength: 0.0018,
            curl_scale: 1.8,
            curl_speed: 0.16,
            turbulence: 0.22,
            radial_speed: 0.028,
            velocity_inherit: 0.025,
            attraction: 0,
            direction_x: 0,
            direction_y: 0.006,
            direction_z: 0,
        },
        appearance: {
            color_start: "#fff4d6",
            color_end: "#63c8ff",
            color_speed: "#ff70c9",
            speed_color_mix: 0.38,
            opacity: 0.16,
            width: 0.007,
            fade_in: 0.12,
            fade_out: 0.3,
            blend: "additive",
            depth_test: true,
        },
        trail: {
            base_length: 0.012,
            speed_length: 0.12,
            motion_mix: 0.82,
            boost_multiplier: 1.35,
        },
    };
}

export function normalizeHeroSpiritConfig(input: unknown): HeroSpiritConfig {
    const defaults = createHeroSpiritConfig();
    const source = record(input);
    const emission = record(source.emission);
    const flow = record(source.flow);
    const appearance = record(source.appearance);
    const trail = record(source.trail);
    const quality = typeof source.quality === "string" && source.quality in HERO_SPIRIT_QUALITY_SIZE
        ? source.quality as HeroSpiritQuality
        : defaults.quality;
    const blend = appearance.blend === "alpha" || appearance.blend === "additive"
        ? appearance.blend
        : defaults.appearance.blend;

    return {
        enabled: source.enabled !== false,
        flight_only: source.flight_only !== false,
        quality,
        density: number(source.density, defaults.density, 0.01, 1),
        emission: {
            radius: number(emission.radius, defaults.emission.radius, 0, 2),
            lifetime: number(emission.lifetime, defaults.emission.lifetime, 0.1, 10),
            lifetime_variation: number(emission.lifetime_variation, defaults.emission.lifetime_variation, 0, 0.9),
            offset_right: number(emission.offset_right, defaults.emission.offset_right, -5, 5),
            offset_up: number(emission.offset_up, defaults.emission.offset_up, -5, 5),
            offset_back: number(emission.offset_back, defaults.emission.offset_back, -5, 5),
            reset_distance: number(emission.reset_distance, defaults.emission.reset_distance, 0.1, 100),
        },
        flow: {
            speed: number(flow.speed, defaults.flow.speed, 0, 5),
            curl_strength: number(flow.curl_strength, defaults.flow.curl_strength, 0, 2),
            curl_scale: number(flow.curl_scale, defaults.flow.curl_scale, 0.01, 20),
            curl_speed: number(flow.curl_speed, defaults.flow.curl_speed, -5, 5),
            turbulence: number(flow.turbulence, defaults.flow.turbulence, 0, 1),
            radial_speed: number(flow.radial_speed, defaults.flow.radial_speed, -2, 2),
            velocity_inherit: number(flow.velocity_inherit, defaults.flow.velocity_inherit, -1, 1),
            attraction: number(flow.attraction, defaults.flow.attraction, -3, 3),
            direction_x: number(flow.direction_x, defaults.flow.direction_x, -3, 3),
            direction_y: number(flow.direction_y, defaults.flow.direction_y, -3, 3),
            direction_z: number(flow.direction_z, defaults.flow.direction_z, -3, 3),
        },
        appearance: {
            color_start: color(appearance.color_start, defaults.appearance.color_start),
            color_end: color(appearance.color_end, defaults.appearance.color_end),
            color_speed: color(appearance.color_speed, defaults.appearance.color_speed),
            speed_color_mix: number(appearance.speed_color_mix, defaults.appearance.speed_color_mix, 0, 1),
            opacity: number(appearance.opacity, defaults.appearance.opacity, 0, 1),
            width: number(appearance.width, defaults.appearance.width, 0.001, 1),
            fade_in: number(appearance.fade_in, defaults.appearance.fade_in, 0.001, 1),
            fade_out: number(appearance.fade_out, defaults.appearance.fade_out, 0.001, 1),
            blend,
            depth_test: appearance.depth_test !== false,
        },
        trail: {
            base_length: number(trail.base_length, defaults.trail.base_length, 0, 2),
            speed_length: number(trail.speed_length, defaults.trail.speed_length, 0, 4),
            motion_mix: number(trail.motion_mix, defaults.trail.motion_mix, 0, 1),
            boost_multiplier: number(trail.boost_multiplier, defaults.trail.boost_multiplier, 0, 5),
        },
    };
}
