import { MathUtils } from "three";

export type CloudFieldSkyTimeConfig = {
    enabled: boolean;
    play: boolean;
    hour: number;
    cycle_seconds: number;
    sunrise_hour: number;
    sunset_hour: number;
    sunrise_azimuth: number;
    sunset_azimuth: number;
    twilight_degrees: number;
};

export type CloudFieldSkyConfig = {
    experimental_enabled: boolean;
    enabled: boolean;
    transition_mode: "manual" | "timeline";
    day_night_mix: number;
    night_background_enabled: boolean;
    background_mix: number;
    day_zenith: string;
    day_horizon: string;
    sunset_color: string;
    sunset_strength: number;
    night_zenith: string;
    night_horizon: string;
    stars_enabled: boolean;
    stars_intensity: number;
    stars_density: number;
    stars_twinkle: number;
    stars_scale: number;
    sun_enabled: boolean;
    sun_intensity: number;
    sun_size: number;
    sun_glow: number;
    aurora_enabled: boolean;
    aurora_intensity: number;
    aurora_speed: number;
    aurora_scale: number;
    aurora_quality: "low" | "medium" | "high";
    aurora_color_a: string;
    aurora_color_b: string;
};

export type CloudFieldSkyTimeEvaluation = {
    hour: number;
    sun_elevation: number;
    sun_azimuth: number;
    sun_x: number;
    sun_y: number;
    sun_z: number;
    day_factor: number;
    twilight_factor: number;
    night_factor: number;
};

export type CloudFieldSkyTimeRuntime = CloudFieldSkyTimeEvaluation & {
    active: boolean;
};

export function createCloudFieldSkyTimeConfig(): CloudFieldSkyTimeConfig {
    return {
        enabled: false,
        play: false,
        hour: 12,
        cycle_seconds: 180,
        sunrise_hour: 6,
        sunset_hour: 19,
        sunrise_azimuth: -92,
        sunset_azimuth: 92,
        twilight_degrees: 8,
    };
}

export function createCloudFieldSkyConfig(): CloudFieldSkyConfig {
    return {
        experimental_enabled: false,
        enabled: true,
        transition_mode: "manual",
        day_night_mix: 0,
        night_background_enabled: true,
        background_mix: 0.72,
        day_zenith: "#4778bd",
        day_horizon: "#c7d7ef",
        sunset_color: "#f58a68",
        sunset_strength: 0.24,
        night_zenith: "#030817",
        night_horizon: "#132442",
        stars_enabled: true,
        stars_intensity: 1.1,
        stars_density: 0.65,
        stars_twinkle: 0.28,
        stars_scale: 0.7,
        sun_enabled: true,
        sun_intensity: 1,
        sun_size: 1,
        sun_glow: 0.42,
        aurora_enabled: true,
        aurora_intensity: 0.85,
        aurora_speed: 0.06,
        aurora_scale: 0.32,
        aurora_quality: "medium",
        aurora_color_a: "#48f0a5",
        aurora_color_b: "#735cff",
    };
}

const finiteNumber = (value: unknown, fallback: number) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

const clampHour = (value: unknown, fallback: number) => MathUtils.clamp(finiteNumber(value, fallback), 0, 24);
const wrapHour = (value: number) => ((value % 24) + 24) % 24;

const smoothstep = (edge0: number, edge1: number, value: number) => {
    const t = MathUtils.clamp((value - edge0) / Math.max(0.000001, edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
};

const lerpAngleDeg = (from: number, to: number, t: number) => {
    const delta = MathUtils.radToDeg(Math.atan2(
        Math.sin(MathUtils.degToRad(to - from)),
        Math.cos(MathUtils.degToRad(to - from)),
    ));
    return from + delta * t;
};

const unwrapAngleDegNear = (value: number, reference: number) => {
    const delta = MathUtils.radToDeg(Math.atan2(
        Math.sin(MathUtils.degToRad(value - reference)),
        Math.cos(MathUtils.degToRad(value - reference)),
    ));
    return reference + delta;
};

const cubicHermite = (from: number, to: number, fromTangent: number, toTangent: number, t: number) => {
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * from
        + (t3 - 2 * t2 + t) * fromTangent
        + (-2 * t3 + 3 * t2) * to
        + (t3 - t2) * toTangent;
};

// Непрерывная солнечная дуга через sunrise -> artistic apex -> sunset.
// Общая касательная в apex убирает излом, но не заставляет восход и закат
// быть противоположными: это важно для длинного северного дня.
const interpolateSolarAzimuthDeg = (
    sunriseAzimuth: number,
    apexAzimuth: number,
    sunsetAzimuth: number,
    dayT: number,
) => {
    const apex = MathUtils.clamp(apexAzimuth, -180, 180);
    const sunrise = unwrapAngleDegNear(sunriseAzimuth, apex);
    const sunset = unwrapAngleDegNear(sunsetAzimuth, apex);
    const morningSlope = 2 * (apex - sunrise);
    const eveningSlope = 2 * (sunset - apex);
    const apexSlope = morningSlope * eveningSlope > 0
        ? 2 * morningSlope * eveningSlope / (morningSlope + eveningSlope)
        : 0;

    if (dayT <= 0.5) {
        return cubicHermite(
            sunrise,
            apex,
            morningSlope * 0.5,
            apexSlope * 0.5,
            MathUtils.clamp(dayT * 2, 0, 1),
        );
    }
    return cubicHermite(
        apex,
        sunset,
        apexSlope * 0.5,
        eveningSlope * 0.5,
        MathUtils.clamp((dayT - 0.5) * 2, 0, 1),
    );
};

export function normalizeCloudFieldSkyTimeConfig(raw: Partial<CloudFieldSkyTimeConfig> | null | undefined): CloudFieldSkyTimeConfig {
    const defaults = createCloudFieldSkyTimeConfig();
    const sunrise = clampHour(raw?.sunrise_hour, defaults.sunrise_hour);
    let sunset = clampHour(raw?.sunset_hour, defaults.sunset_hour);
    if (sunset <= sunrise + 0.25) sunset = Math.min(24, sunrise + 0.25);
    return {
        enabled: raw?.enabled === true,
        play: raw?.play === true,
        hour: clampHour(raw?.hour, defaults.hour),
        cycle_seconds: MathUtils.clamp(finiteNumber(raw?.cycle_seconds, defaults.cycle_seconds), 10, 3600),
        sunrise_hour: sunrise,
        sunset_hour: sunset,
        sunrise_azimuth: MathUtils.clamp(finiteNumber(raw?.sunrise_azimuth, defaults.sunrise_azimuth), -180, 180),
        sunset_azimuth: MathUtils.clamp(finiteNumber(raw?.sunset_azimuth, defaults.sunset_azimuth), -180, 180),
        twilight_degrees: MathUtils.clamp(finiteNumber(raw?.twilight_degrees, defaults.twilight_degrees), 1, 24),
    };
}

export function normalizeCloudFieldSkyConfig(raw: Partial<CloudFieldSkyConfig> | null | undefined): CloudFieldSkyConfig {
    const defaults = createCloudFieldSkyConfig();
    const quality = raw?.aurora_quality;
    const stringValue = (value: unknown, fallback: string) => typeof value === "string" ? value : fallback;
    return {
        experimental_enabled: raw?.experimental_enabled === true,
        enabled: raw?.enabled !== false,
        transition_mode: raw?.transition_mode === "timeline" ? "timeline" : "manual",
        day_night_mix: MathUtils.clamp(finiteNumber(raw?.day_night_mix, defaults.day_night_mix), 0, 1),
        night_background_enabled: raw?.night_background_enabled !== false,
        background_mix: MathUtils.clamp(finiteNumber(raw?.background_mix, defaults.background_mix), 0, 1),
        day_zenith: stringValue(raw?.day_zenith, defaults.day_zenith),
        day_horizon: stringValue(raw?.day_horizon, defaults.day_horizon),
        sunset_color: stringValue(raw?.sunset_color, defaults.sunset_color),
        sunset_strength: MathUtils.clamp(finiteNumber(raw?.sunset_strength, defaults.sunset_strength), 0, 1),
        night_zenith: stringValue(raw?.night_zenith, defaults.night_zenith),
        night_horizon: stringValue(raw?.night_horizon, defaults.night_horizon),
        stars_enabled: raw?.stars_enabled !== false,
        stars_intensity: MathUtils.clamp(finiteNumber(raw?.stars_intensity, defaults.stars_intensity), 0, 4),
        stars_density: MathUtils.clamp(finiteNumber(raw?.stars_density, defaults.stars_density), 0, 1),
        stars_twinkle: MathUtils.clamp(finiteNumber(raw?.stars_twinkle, defaults.stars_twinkle), 0, 1),
        stars_scale: MathUtils.clamp(finiteNumber(raw?.stars_scale, defaults.stars_scale), 0.2, 3),
        sun_enabled: raw?.sun_enabled !== false,
        sun_intensity: MathUtils.clamp(finiteNumber(raw?.sun_intensity, defaults.sun_intensity), 0, 4),
        sun_size: MathUtils.clamp(finiteNumber(raw?.sun_size, defaults.sun_size), 0.25, 4),
        sun_glow: MathUtils.clamp(finiteNumber(raw?.sun_glow, defaults.sun_glow), 0, 2),
        aurora_enabled: raw?.aurora_enabled !== false,
        aurora_intensity: MathUtils.clamp(finiteNumber(raw?.aurora_intensity, defaults.aurora_intensity), 0, 4),
        aurora_speed: MathUtils.clamp(finiteNumber(raw?.aurora_speed, defaults.aurora_speed), 0, 1),
        aurora_scale: MathUtils.clamp(finiteNumber(raw?.aurora_scale, defaults.aurora_scale), 0.05, 3),
        aurora_quality: quality === "low" || quality === "high" ? quality : "medium",
        aurora_color_a: stringValue(raw?.aurora_color_a, defaults.aurora_color_a),
        aurora_color_b: stringValue(raw?.aurora_color_b, defaults.aurora_color_b),
    };
}

export function evaluateCloudFieldSkyTime(
    config: CloudFieldSkyTimeConfig,
    manualElevation: number,
    manualAzimuth: number,
    out?: CloudFieldSkyTimeEvaluation,
): CloudFieldSkyTimeEvaluation {
    const hour = config.enabled ? wrapHour(config.hour) : 12;
    const apexElevation = MathUtils.clamp(finiteNumber(manualElevation, 16), 1, 89);
    const manualAzimuthSafe = MathUtils.clamp(finiteNumber(manualAzimuth, 122), -180, 180);
    let elevation = MathUtils.clamp(finiteNumber(manualElevation, 16), -89, 89);
    let azimuth = manualAzimuthSafe;

    if (config.enabled) {
        const sunrise = config.sunrise_hour;
        const sunset = config.sunset_hour;
        const daySpan = Math.max(0.25, sunset - sunrise);
        if (hour >= sunrise && hour <= sunset) {
            const dayT = MathUtils.clamp((hour - sunrise) / daySpan, 0, 1);
            elevation = Math.sin(dayT * Math.PI) * apexElevation;
            azimuth = interpolateSolarAzimuthDeg(
                config.sunrise_azimuth,
                manualAzimuthSafe,
                config.sunset_azimuth,
                dayT,
            );
        } else {
            const nightSpan = Math.max(0.25, 24 - daySpan);
            const nightElapsed = hour > sunset ? hour - sunset : 24 - sunset + hour;
            const nightT = MathUtils.clamp(nightElapsed / nightSpan, 0, 1);
            elevation = -Math.sin(nightT * Math.PI) * Math.max(12, apexElevation * 0.55);
            azimuth = lerpAngleDeg(
                config.sunset_azimuth,
                config.sunrise_azimuth,
                smoothstep(0, 1, nightT),
            );
        }
    }

    const twilightDegrees = Math.max(1, config.twilight_degrees);
    const dayFactor = smoothstep(-twilightDegrees * 0.35, twilightDegrees * 0.75, elevation);
    const nightFactor = 1 - smoothstep(-twilightDegrees, -twilightDegrees * 0.15, elevation);
    const twilightFactor = MathUtils.clamp(1 - Math.abs(elevation) / twilightDegrees, 0, 1)
        * (1 - nightFactor * 0.35);
    const elevationRad = MathUtils.degToRad(elevation);
    const azimuthRad = MathUtils.degToRad(azimuth);
    const horizontal = Math.cos(elevationRad);
    const result = out ?? {
        hour: 12,
        sun_elevation: 16,
        sun_azimuth: 122,
        sun_x: 0,
        sun_y: 1,
        sun_z: 0,
        day_factor: 1,
        twilight_factor: 0,
        night_factor: 0,
    };
    result.hour = hour;
    result.sun_elevation = elevation;
    result.sun_azimuth = azimuth;
    result.sun_x = Math.cos(azimuthRad) * horizontal;
    result.sun_y = Math.sin(elevationRad);
    result.sun_z = Math.sin(azimuthRad) * horizontal;
    result.day_factor = dayFactor;
    result.twilight_factor = twilightFactor;
    result.night_factor = nightFactor;
    return result;
}

export class CloudFieldSkyTimeState {
    readonly runtime: CloudFieldSkyTimeRuntime = {
        active: false,
        hour: 12,
        sun_elevation: 16,
        sun_azimuth: 122,
        sun_x: 0,
        sun_y: 1,
        sun_z: 0,
        day_factor: 1,
        twilight_factor: 0,
        night_factor: 0,
    };

    update(delta: number, config: CloudFieldSkyTimeConfig, manualElevation: number, manualAzimuth: number) {
        if (config.enabled && config.play && delta > 0) {
            config.hour = wrapHour(config.hour + delta * 24 / Math.max(10, config.cycle_seconds));
        }
        evaluateCloudFieldSkyTime(config, manualElevation, manualAzimuth, this.runtime);
        this.runtime.active = config.enabled;
        return this.runtime;
    }
}
