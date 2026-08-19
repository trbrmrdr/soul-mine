/**
 * False Earth Sky — тестовый слой неба оригинала False Earth (Ming-Jyun Hung,
 * MIT — LICENSE.momentchan-false-earth.txt в Components/Roses и в
 * public/assets/sky/false-earth): вращающаяся equirect-карта звёзд (NASA Deep
 * Star Maps 2020, ktx2) + 500 мерцающих звёзд-спрайтов на полусфере, как в
 * src/components/background/{Background,Stars}.tsx. Самостоятельный owner,
 * Off по умолчанию; наш SkyBox не трогает.
 */

import { SUN_FLY_STORAGE_KEYS } from "../../RuntimeConfig/SunFlyStorageKeys";

export const FALSE_EARTH_SKY_STORAGE_KEY = SUN_FLY_STORAGE_KEYS.falseEarthSky;

export type FalseEarthSkyConfig = {
    enabled: boolean;
    background: {
        enabled: boolean;
        /** Яркость карты звёзд (Leva оригинала 0.1; FPV — 1). */
        intensity: number;
        /** Скорость вращения карты, рад/с × 0.01 (оригинал speed 1.5 → 0.015 рад/с). */
        speed: number;
        axis: { x: number; y: number; z: number };
    };
    stars: {
        enabled: boolean;
        count: number;
        radius: number;
        /** Доля радиуса, с которой начинается слой звёзд (оригинал rim 0.95). */
        rim: number;
        /** Размер спрайта, world units (оригинал 0.5). */
        scale: number;
        color: string;
        hue_variation: number;
        /** Скорость мерцания (оригинал 4). */
        blink_speed: number;
        intensity: number;
    };
};

type NumberLimits = { min: number; max: number; step: number };

export const FALSE_EARTH_SKY_LIMITS = {
    background: {
        intensity: { min: 0, max: 2, step: 0.01 },
        speed: { min: 0, max: 10, step: 0.01 },
        axis: { min: -1, max: 1, step: 0.01 },
    },
    stars: {
        count: { min: 0, max: 4000, step: 50 },
        radius: { min: 20, max: 1000, step: 5 },
        rim: { min: 0.5, max: 1, step: 0.01 },
        scale: { min: 0.05, max: 5, step: 0.01 },
        hue_variation: { min: 0, max: 1, step: 0.01 },
        blink_speed: { min: 0, max: 10, step: 0.01 },
        intensity: { min: 0, max: 10, step: 0.05 },
    },
} as const;

export function createFalseEarthSkyDefaults(): FalseEarthSkyConfig {
    return {
        enabled: false,
        background: { enabled: true, intensity: 0.1, speed: 1.5, axis: { x: 0.2, y: 1, z: 0 } },
        stars: {
            enabled: true,
            count: 500,
            radius: 190,
            rim: 0.95,
            scale: 0.5,
            color: "#bbd0f5",
            hue_variation: 0.1,
            blink_speed: 4,
            intensity: 1,
        },
    };
}

const asRecord = (value: unknown): Record<string, any> => (value && typeof value === "object" ? value as Record<string, any> : {});
const clampNumber = (value: unknown, fallback: number, limits: NumberLimits) => {
    const number = Number(value);
    return Math.max(limits.min, Math.min(limits.max, Number.isFinite(number) ? number : fallback));
};
const normalizeBoolean = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback);
const normalizeHex = (value: unknown, fallback: string) => (
    typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value.trim()) ? value.trim() : fallback
);

export function normalizeFalseEarthSkyConfig(input: unknown): FalseEarthSkyConfig {
    const D = createFalseEarthSkyDefaults();
    const L = FALSE_EARTH_SKY_LIMITS;
    const raw = asRecord(input);
    const bg = asRecord(raw.background);
    const axis = asRecord(bg.axis);
    const stars = asRecord(raw.stars);
    return {
        enabled: normalizeBoolean(raw.enabled, D.enabled),
        background: {
            enabled: normalizeBoolean(bg.enabled, D.background.enabled),
            intensity: clampNumber(bg.intensity, D.background.intensity, L.background.intensity),
            speed: clampNumber(bg.speed, D.background.speed, L.background.speed),
            axis: {
                x: clampNumber(axis.x, D.background.axis.x, L.background.axis),
                y: clampNumber(axis.y, D.background.axis.y, L.background.axis),
                z: clampNumber(axis.z, D.background.axis.z, L.background.axis),
            },
        },
        stars: {
            enabled: normalizeBoolean(stars.enabled, D.stars.enabled),
            count: Math.round(clampNumber(stars.count, D.stars.count, L.stars.count)),
            radius: clampNumber(stars.radius, D.stars.radius, L.stars.radius),
            rim: clampNumber(stars.rim, D.stars.rim, L.stars.rim),
            scale: clampNumber(stars.scale, D.stars.scale, L.stars.scale),
            color: normalizeHex(stars.color, D.stars.color),
            hue_variation: clampNumber(stars.hue_variation, D.stars.hue_variation, L.stars.hue_variation),
            blink_speed: clampNumber(stars.blink_speed, D.stars.blink_speed, L.stars.blink_speed),
            intensity: clampNumber(stars.intensity, D.stars.intensity, L.stars.intensity),
        },
    };
}

const assignDeep = <T extends Record<string, any>>(target: unknown, next: T): T => {
    const out = (target && typeof target === "object" ? target : {}) as Record<string, any>;
    for (const key of Object.keys(out)) if (!(key in next)) delete out[key];
    for (const key of Object.keys(next)) {
        const value = next[key];
        out[key] = value && typeof value === "object" ? assignDeep(out[key], value) : value;
    }
    return out as T;
};

/** In-place normalize: identity вложенных объектов сохраняется для Tweakpane bindings. */
export function normalizeFalseEarthSkyConfigInPlace(config: FalseEarthSkyConfig): FalseEarthSkyConfig {
    return assignDeep(config, normalizeFalseEarthSkyConfig(config));
}
