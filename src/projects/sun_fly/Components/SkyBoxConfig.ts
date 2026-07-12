import { MathUtils } from "three";

import {
    cloneCurve,
    curveFromUnknown,
    CURVE_PRESETS,
    type Curve4,
    type CurvePresetName,
} from "../../../base/tweakpane/MotionCurve";

export type SkyBoxRenderType = "original" | "star_volume";
export type SkyBoxColorMode = "mixed" | "spectrum" | "classic";

export type SkyBoxInterval = {
    min: number;
    max: number;
};

export type SkyBoxStarVolumeConfig = {
    seed: number;
    count: number;
    volumeSize: number;
    sizeRange: SkyBoxInterval;
    brightnessRange: SkyBoxInterval;
    twinkle: number;
    followHero: boolean;
    manualEffect: number;
    manualYaw: number;
    manualPitch: number;
    inputScale: number;
    effectSpeedRange: SkyBoxInterval;
    effectTimeRange: SkyBoxInterval;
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
                count: 1800,
                volumeSize: 720,
                sizeRange: { min: 0.85, max: 2.1 },
                brightnessRange: { min: 0.45, max: 1.15 },
                twinkle: 0.45,
                followHero: true,
                manualEffect: 0.65,
                manualYaw: 0,
                manualPitch: 0,
                inputScale: 1,
                effectSpeedRange: { min: 0.08, max: 2.2 },
                effectTimeRange: { min: 0.75, max: 1.15 },
                effectCurve: cloneCurve(CURVE_PRESETS.ease_in_out),
                effectCurvePreset: "ease_in_out",
                directionFollowTime: 0.65,
                directionCurve: cloneCurve(CURVE_PRESETS.ease_in_out),
                directionCurvePreset: "ease_in_out",
                travelSpeedRange: { min: 0, max: 260 },
                trailLengthRange: { min: 0, max: 100 },
                streakWidth: 1,
                glow: 1.25,
                rgbSpreadRange: { min: 0, max: 1.1 },
                saturation: 1,
                colorMode: "mixed",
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
    sky.type = sky.type === "star_volume" || sky.type === "original"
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
    volume.count = MathUtils.clamp(Math.floor(readFinite(volume.count, volumeDefaults.count)), 64, 4096);
    volume.volumeSize = MathUtils.clamp(readFinite(volume.volumeSize, volumeDefaults.volumeSize), 80, 4000);
    normalizeIntervalInPlace(volume as unknown as Record<string, any>, "sizeRange", volumeDefaults.sizeRange, 0.2, 8);
    normalizeIntervalInPlace(volume as unknown as Record<string, any>, "brightnessRange", volumeDefaults.brightnessRange, 0.02, 4);
    volume.twinkle = MathUtils.clamp(readFinite(volume.twinkle, volumeDefaults.twinkle), 0, 1);
    volume.followHero = volume.followHero !== false;
    volume.manualEffect = MathUtils.clamp(readFinite(volume.manualEffect, volumeDefaults.manualEffect), 0, 1);
    volume.manualYaw = MathUtils.clamp(readFinite(volume.manualYaw, volumeDefaults.manualYaw), -180, 180);
    volume.manualPitch = MathUtils.clamp(readFinite(volume.manualPitch, volumeDefaults.manualPitch), -89, 89);
    volume.inputScale = MathUtils.clamp(readFinite(volume.inputScale, volumeDefaults.inputScale), 0, 10);
    normalizeIntervalInPlace(volume as unknown as Record<string, any>, "effectSpeedRange", volumeDefaults.effectSpeedRange, 0, 20);
    normalizeIntervalInPlace(volume as unknown as Record<string, any>, "effectTimeRange", volumeDefaults.effectTimeRange, 0.01, 8);
    normalizeIntervalInPlace(volume as unknown as Record<string, any>, "travelSpeedRange", volumeDefaults.travelSpeedRange, 0, 1200);
    normalizeIntervalInPlace(volume as unknown as Record<string, any>, "trailLengthRange", volumeDefaults.trailLengthRange, 0, 500);
    normalizeIntervalInPlace(volume as unknown as Record<string, any>, "rgbSpreadRange", volumeDefaults.rgbSpreadRange, 0, 3);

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
    volume.colorMode = volume.colorMode === "spectrum" || volume.colorMode === "classic"
        ? volume.colorMode
        : "mixed";
    volume.debugMode = MathUtils.clamp(Math.floor(readFinite(volume.debugMode, volumeDefaults.debugMode)), 0, 3);

    return config;
}
