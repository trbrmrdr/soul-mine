import { MathUtils } from "three";

import {
    cloneCurve,
    curveFromUnknown,
    CURVE_PRESETS,
    type Curve4,
    type CurvePresetName,
} from "@soulmine/tp-menu/tweakpane/MotionCurve";

export type SkyBoxRenderType = "original" | "star_volume" | "star_morph";
export type SkyBoxColorMode = "mixed" | "spectrum" | "classic";
export type SkyBoxSpatialMode = "backdrop" | "volume" | "hybrid";
export type SkyBoxStarSource = "random" | "night_grid";
export type SkyBoxTrailPathMode = "straight" | "history" | "flow";
export type SkyBoxTrailQuality = "low" | "balanced" | "high";
export type SkyBoxStarVisualMode = "classic" | "points_laser";

export type SkyBoxInterval = {
    min: number;
    max: number;
};

export type SkyBoxStarVolumeConfig = {
    seed: number;
    count: number;
    volumeSize: number;
    spatialMode: SkyBoxSpatialMode;
    backdropShare: number;
    sizeRange: SkyBoxInterval;
    brightnessRange: SkyBoxInterval;
    twinkle: number;
    softness: number;
    headBrightness: number;
    exposure: number;
    followHero: boolean;
    manualEffect: number;
    manualYaw: number;
    manualPitch: number;
    inputScale: number;
    effectSpeedRange: SkyBoxInterval;
    effectRiseTime: number;
    effectFallTime: number;
    effectTimeRange?: SkyBoxInterval;
    effectCurve: Curve4;
    effectCurvePreset: CurvePresetName;
    directionFollowTime: number;
    directionCurve: Curve4;
    directionCurvePreset: CurvePresetName;
    travelSpeedRange: SkyBoxInterval;
    trailLengthRange: SkyBoxInterval;
    streakWidth: number;
    glow: number;
    rgbSpreadRange: SkyBoxInterval;
    saturation: number;
    colorMode: SkyBoxColorMode;
    morphRayLengthRange: SkyBoxInterval;
    morphRayWidth: number;
    morphRayShare: number;
    morphRayFadeRange: SkyBoxInterval;
    morphTrailWidth: number;
    morphTipBrightness: number;
    starVisualMode: SkyBoxStarVisualMode;
    softStarShare: number;
    crossStarShare: number;
    idleShimmer: number;
    starSource: SkyBoxStarSource;
    nightGridDensity: number;
    nightGridScale: number;
    nightGridIntensity: number;
    warpShare: number;
    trailPathMode: SkyBoxTrailPathMode;
    trailQuality: SkyBoxTrailQuality;
    historyTime: number;
    curveStrength: number;
    waveAmplitudeRange: SkyBoxInterval;
    waveFrequencyRange: SkyBoxInterval;
    debugMode: number;
};

export type SkyBoxLegacyConfig = {
    enabled: boolean;
    type: SkyBoxRenderType;
    glow: number;
    count: number;
    saturation: number;
    speed: number;
    length: number;
    width: number;
    angle: number;
    followHero: boolean;
    followGlowDelta: number;
    followSpeedDelta: number;
    volume: SkyBoxStarVolumeConfig;
};

export type SkyBoxConfig = {
    sky: SkyBoxLegacyConfig;
};

const readFinite = (value: unknown, fallback: number) => {
    const next = Number(value);
    return Number.isFinite(next) ? next : fallback;
};

const normalizeIntervalInPlace = (
    owner: Record<string, any>,
    key: string,
    fallback: SkyBoxInterval,
    minLimit: number,
    maxLimit: number,
) => {
    const source = owner[key] && typeof owner[key] === "object"
        ? owner[key]
        : { ...fallback };
    const min = MathUtils.clamp(readFinite(source.min, fallback.min), minLimit, maxLimit);
    const max = MathUtils.clamp(readFinite(source.max, fallback.max), minLimit, maxLimit);
    source.min = Math.min(min, max);
    source.max = Math.max(min, max);
    owner[key] = source;
};

const normalizeCurvePreset = (value: unknown, fallback: CurvePresetName): CurvePresetName => {
    const key = String(value || "");
    return key === "custom" || Object.prototype.hasOwnProperty.call(CURVE_PRESETS, key)
        ? key as CurvePresetName
        : fallback;
};

export function createSkyBoxConfigDefaults(type: SkyBoxRenderType = "original"): SkyBoxConfig {
    return {
        sky: {
            enabled: true,
            type,
            glow: 2.4,
            count: 420,
            saturation: 1.6,
            speed: 1.0,
            length: 1.4,
            width: 1.15,
            angle: 0,
            followHero: false,
            followGlowDelta: 0.5,
            followSpeedDelta: 0.75,
            volume: {
                seed: 731,
                count: 6000,
                volumeSize: 900,
                spatialMode: "hybrid",
                backdropShare: 0.68,
                sizeRange: { min: 0.72, max: 1.85 },
                brightnessRange: { min: 0.42, max: 1.35 },
                twinkle: 0.45,
                softness: 0.62,
                headBrightness: 0.48,
                exposure: 1.15,
                followHero: true,
                manualEffect: 0.65,
                manualYaw: 0,
                manualPitch: 0,
                inputScale: 1,
                effectSpeedRange: { min: 0.08, max: 2.2 },
                effectRiseTime: 1.2,
                effectFallTime: 1.2,
                effectCurve: cloneCurve(CURVE_PRESETS.ease_in_out),
                effectCurvePreset: "ease_in_out",
                directionFollowTime: 0.65,
                directionCurve: cloneCurve(CURVE_PRESETS.ease_in_out),
                directionCurvePreset: "ease_in_out",
                travelSpeedRange: { min: 0, max: 260 },
                trailLengthRange: { min: 0, max: 120 },
                streakWidth: 1,
                glow: 1.25,
                rgbSpreadRange: { min: 0, max: 1.1 },
                saturation: 1,
                colorMode: "mixed",
                morphRayLengthRange: { min: 2.6, max: 7.2 },
                morphRayWidth: 0.16,
                morphRayShare: 0.18,
                morphRayFadeRange: { min: 0.08, max: 0.72 },
                morphTrailWidth: 0.42,
                morphTipBrightness: 1.35,
                starVisualMode: "classic",
                softStarShare: 0.28,
                crossStarShare: 0.18,
                idleShimmer: 0.55,
                starSource: "night_grid",
                nightGridDensity: 0.65,
                nightGridScale: 0.7,
                nightGridIntensity: 1.1,
                warpShare: 0.45,
                trailPathMode: "straight",
                trailQuality: "balanced",
                historyTime: 1.1,
                curveStrength: 0.82,
                waveAmplitudeRange: { min: 0.01, max: 0.055 },
                waveFrequencyRange: { min: 0.55, max: 1.25 },
                debugMode: 0,
            },
        },
    };
}

export function normalizeSkyBoxConfigInPlace(
    config: SkyBoxConfig,
    defaultType: SkyBoxRenderType = "original",
): SkyBoxConfig {
    const defaults = createSkyBoxConfigDefaults(defaultType);
    const sky = config.sky ?? defaults.sky;
    config.sky = sky;

    sky.enabled = sky.enabled !== false;
    sky.type = sky.type === "star_volume" || sky.type === "star_morph" || sky.type === "original"
        ? sky.type
        : defaultType;
    sky.glow = MathUtils.clamp(readFinite(sky.glow, defaults.sky.glow), 0, 8);
    sky.count = MathUtils.clamp(Math.floor(readFinite(sky.count, defaults.sky.count)), 16, 2048);
    sky.saturation = MathUtils.clamp(readFinite(sky.saturation, defaults.sky.saturation), 0, 3);
    sky.speed = MathUtils.clamp(readFinite(sky.speed, defaults.sky.speed), 0, 5);
    sky.length = MathUtils.clamp(readFinite(sky.length, defaults.sky.length), 0.1, 5);
    sky.width = MathUtils.clamp(readFinite(sky.width, defaults.sky.width), 0.1, 5);
    sky.angle = MathUtils.clamp(readFinite(sky.angle, defaults.sky.angle), -180, 180);
    sky.followHero = sky.followHero === true;
    sky.followGlowDelta = MathUtils.clamp(readFinite(sky.followGlowDelta, defaults.sky.followGlowDelta), 0, 1);
    sky.followSpeedDelta = MathUtils.clamp(readFinite(sky.followSpeedDelta, defaults.sky.followSpeedDelta), 0, 5);

    const volume = sky.volume && typeof sky.volume === "object"
        ? sky.volume
        : createSkyBoxConfigDefaults(defaultType).sky.volume;
    sky.volume = volume;
    const volumeDefaults = defaults.sky.volume;

    volume.seed = MathUtils.clamp(Math.floor(readFinite(volume.seed, volumeDefaults.seed)), 1, 2147483646);
    volume.count = MathUtils.clamp(Math.floor(readFinite(volume.count, volumeDefaults.count)), 64, 16384);
    volume.volumeSize = MathUtils.clamp(readFinite(volume.volumeSize, volumeDefaults.volumeSize), 80, 4000);
    volume.spatialMode = volume.spatialMode === "backdrop" || volume.spatialMode === "volume"
        ? volume.spatialMode
        : "hybrid";
    volume.backdropShare = MathUtils.clamp(readFinite(volume.backdropShare, volumeDefaults.backdropShare), 0, 1);
    normalizeIntervalInPlace(volume as unknown as Record<string, any>, "sizeRange", volumeDefaults.sizeRange, 0.2, 8);
    normalizeIntervalInPlace(volume as unknown as Record<string, any>, "brightnessRange", volumeDefaults.brightnessRange, 0.02, 4);
    volume.twinkle = MathUtils.clamp(readFinite(volume.twinkle, volumeDefaults.twinkle), 0, 1);
    volume.softness = MathUtils.clamp(readFinite(volume.softness, volumeDefaults.softness), 0, 1);
    volume.headBrightness = MathUtils.clamp(readFinite(volume.headBrightness, volumeDefaults.headBrightness), 0, 1.5);
    volume.exposure = MathUtils.clamp(readFinite(volume.exposure, volumeDefaults.exposure), 0.05, 4);
    volume.followHero = volume.followHero !== false;
    volume.manualEffect = MathUtils.clamp(readFinite(volume.manualEffect, volumeDefaults.manualEffect), 0, 1);
    volume.manualYaw = MathUtils.clamp(readFinite(volume.manualYaw, volumeDefaults.manualYaw), -180, 180);
    volume.manualPitch = MathUtils.clamp(readFinite(volume.manualPitch, volumeDefaults.manualPitch), -89, 89);
    volume.inputScale = MathUtils.clamp(readFinite(volume.inputScale, volumeDefaults.inputScale), 0, 10);
    normalizeIntervalInPlace(volume as unknown as Record<string, any>, "effectSpeedRange", volumeDefaults.effectSpeedRange, 0, 20);
    volume.effectRiseTime = MathUtils.clamp(
        readFinite(volume.effectRiseTime, volumeDefaults.effectRiseTime),
        0.01,
        8,
    );
    volume.effectFallTime = MathUtils.clamp(
        readFinite(volume.effectFallTime, volumeDefaults.effectFallTime),
        0.01,
        8,
    );
    delete volume.effectTimeRange;
    normalizeIntervalInPlace(volume as unknown as Record<string, any>, "travelSpeedRange", volumeDefaults.travelSpeedRange, 0, 1200);
    normalizeIntervalInPlace(volume as unknown as Record<string, any>, "trailLengthRange", volumeDefaults.trailLengthRange, 0, 500);
    normalizeIntervalInPlace(volume as unknown as Record<string, any>, "rgbSpreadRange", volumeDefaults.rgbSpreadRange, 0, 3);
    normalizeIntervalInPlace(volume as unknown as Record<string, any>, "morphRayLengthRange", volumeDefaults.morphRayLengthRange, 0.5, 12);
    normalizeIntervalInPlace(volume as unknown as Record<string, any>, "morphRayFadeRange", volumeDefaults.morphRayFadeRange, 0, 1);
    normalizeIntervalInPlace(volume as unknown as Record<string, any>, "waveAmplitudeRange", volumeDefaults.waveAmplitudeRange, 0, 0.2);
    normalizeIntervalInPlace(volume as unknown as Record<string, any>, "waveFrequencyRange", volumeDefaults.waveFrequencyRange, 0.1, 3);

    volume.effectCurvePreset = normalizeCurvePreset(volume.effectCurvePreset, volumeDefaults.effectCurvePreset);
    volume.effectCurve = curveFromUnknown(volume.effectCurve, volumeDefaults.effectCurve);
    if (volume.effectCurvePreset !== "custom") {
        volume.effectCurve = cloneCurve(CURVE_PRESETS[volume.effectCurvePreset] ?? CURVE_PRESETS.ease_in_out);
    }
    volume.directionCurvePreset = normalizeCurvePreset(volume.directionCurvePreset, volumeDefaults.directionCurvePreset);
    volume.directionCurve = curveFromUnknown(volume.directionCurve, volumeDefaults.directionCurve);
    if (volume.directionCurvePreset !== "custom") {
        volume.directionCurve = cloneCurve(CURVE_PRESETS[volume.directionCurvePreset] ?? CURVE_PRESETS.ease_in_out);
    }

    volume.directionFollowTime = MathUtils.clamp(
        readFinite(volume.directionFollowTime, volumeDefaults.directionFollowTime),
        0.01,
        8,
    );
    volume.streakWidth = MathUtils.clamp(readFinite(volume.streakWidth, volumeDefaults.streakWidth), 0.2, 5);
    volume.glow = MathUtils.clamp(readFinite(volume.glow, volumeDefaults.glow), 0, 4);
    volume.saturation = MathUtils.clamp(readFinite(volume.saturation, volumeDefaults.saturation), 0, 2);
    volume.morphRayWidth = MathUtils.clamp(readFinite(volume.morphRayWidth, volumeDefaults.morphRayWidth), 0.04, 0.8);
    volume.morphRayShare = MathUtils.clamp(readFinite(volume.morphRayShare, volumeDefaults.morphRayShare), 0, 1);
    volume.morphTrailWidth = MathUtils.clamp(readFinite(volume.morphTrailWidth, volumeDefaults.morphTrailWidth), 0.08, 1.5);
    volume.morphTipBrightness = MathUtils.clamp(readFinite(volume.morphTipBrightness, volumeDefaults.morphTipBrightness), 0.25, 3);
    volume.starVisualMode = volume.starVisualMode === "points_laser" ? "points_laser" : "classic";
    volume.softStarShare = MathUtils.clamp(readFinite(volume.softStarShare, volumeDefaults.softStarShare), 0, 1);
    volume.crossStarShare = MathUtils.clamp(readFinite(volume.crossStarShare, volumeDefaults.crossStarShare), 0, 1);
    volume.idleShimmer = MathUtils.clamp(readFinite(volume.idleShimmer, volumeDefaults.idleShimmer), 0, 3);
    volume.starSource = volume.starSource === "random" ? "random" : "night_grid";
    volume.nightGridDensity = MathUtils.clamp(readFinite(volume.nightGridDensity, volumeDefaults.nightGridDensity), 0, 1);
    volume.nightGridScale = MathUtils.clamp(readFinite(volume.nightGridScale, volumeDefaults.nightGridScale), 0.2, 1.5);
    volume.nightGridIntensity = MathUtils.clamp(readFinite(volume.nightGridIntensity, volumeDefaults.nightGridIntensity), 0, 4);
    volume.warpShare = MathUtils.clamp(readFinite(volume.warpShare, volumeDefaults.warpShare), 0, 1);
    volume.trailPathMode = volume.trailPathMode === "history" || volume.trailPathMode === "flow"
        ? volume.trailPathMode
        : "straight";
    volume.trailQuality = volume.trailQuality === "low" || volume.trailQuality === "high"
        ? volume.trailQuality
        : "balanced";
    volume.historyTime = MathUtils.clamp(readFinite(volume.historyTime, volumeDefaults.historyTime), 0.1, 4);
    volume.curveStrength = MathUtils.clamp(readFinite(volume.curveStrength, volumeDefaults.curveStrength), 0, 1);
    volume.colorMode = volume.colorMode === "spectrum" || volume.colorMode === "classic"
        ? volume.colorMode
        : "mixed";
    volume.debugMode = MathUtils.clamp(Math.floor(readFinite(volume.debugMode, volumeDefaults.debugMode)), 0, 6);

    return config;
}
