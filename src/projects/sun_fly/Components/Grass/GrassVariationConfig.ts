import { Color, Vector2, Vector3 } from "three";
import type { RawShaderMaterial } from "three";

import { resolveGrassLightContext, type GrassLightInput } from "./GrassLightContext";

/**
 * Grass Variation — material-only надстройка над уже размещёнными травинками:
 * кусты (Voronoi по canonical roots), второй масштаб ветра (микрокачка кончиков
 * и поворот плоскости к ветру), бархатный свет (псевдообъёмная нормаль, блик,
 * rim, просвечивание, сияние кончиков), вариация цвета и упрощение вдали.
 *
 * Ничего из этого не входит в root/layout key: любой параметр меняет только
 * uniforms, без пересоздания чанков, LOD или instance attributes.
 *
 * Формулы адаптированы из r3f-procedural-grass и False Earth (Ming-Jyun Hung,
 * MIT): LICENSE.momentchan-r3f-procedural-grass.txt, LICENSE.momentchan-false-earth.txt.
 */

export type GrassVariationRange = { min: number; max: number };

export const GRASS_VARIATION_PRESET_NAMES = [
    "custom",
    "off",
    "meadow",
    "velvet_wind",
    "wild_clumps",
    "night_glow",
    "dry_steppe",
] as const;

export type GrassVariationPresetName = typeof GRASS_VARIATION_PRESET_NAMES[number];

export type GrassVariationLightSource = "manual" | "world";

export type GrassVariationClumpsConfig = {
    enabled: boolean;
    /** Размер клетки Voronoi в world units. */
    cell_size: number;
    /** Радиус куста в долях клетки: за ним presence падает к нулю. */
    radius: number;
    height_range: GrassVariationRange;
    width_range: GrassVariationRange;
    /** Множитель изгиба от ветра для всего куста. */
    bend_range: GrassVariationRange;
    /** 0..1: доля разворота плоскости травинки к центру куста. */
    center_yaw: number;
    /** Общий случайный поворот куста, градусы (полный разброс). */
    clump_yaw_deg: number;
    /** 0..1: насколько травинки у края куста теряют высоту. */
    edge_fade: number;
};

export type GrassVariationMicroWindConfig = {
    enabled: boolean;
    /** Амплитуда качки кончика в долях высоты травинки. */
    flutter: number;
    /** Индивидуальная базовая частота качки, Гц. */
    sway_freq: GrassVariationRange;
    /** Во сколько раз высокая гармоника быстрее базовой. */
    high_freq_mul: number;
    /** 0..1: поперечная (cross-wind) составляющая качки. */
    cross_wind: number;
    /** 0..1: медленное «дыхание» амплитуды порыва. */
    gust_breath: number;
    /** Пространственная фаза бегущей волны, рад на world unit. */
    travel_wave: number;
    /** 0..1: сила разворота плоскости травинки поперёк ветра. */
    wind_facing: number;
};

export type GrassVariationVelvetConfig = {
    enabled: boolean;
    light_source: GrassVariationLightSource;
    light_azimuth_deg: number;
    light_elevation_deg: number;
    light_color: string;
    /** Мягкость жилки: ширина перехода нормали в центре травинки. */
    normal_mid: number;
    /** Позиция загиба краёв (0 центр … 0.5 край). */
    normal_rim: number;
    /** Сила отклонения нормали по ширине. */
    normal_strength: number;
    /** 0..1: доля перехода к нормали «холма» куста. */
    clump_normal: number;
    /** View depth, на которой clump normal набирает силу. */
    clump_normal_range: GrassVariationRange;
    /** 0..1: направленная half-lambert светотень. */
    diffuse: number;
    sheen: number;
    sheen_power: number;
    specular: number;
    shininess: number;
    /** Просвечивание (backlight) от корня. */
    backlight: number;
    /** 0..1: доля оттенка самой травинки в световом слое (0 — чистый цвет света). */
    tint: number;
    /** View depth, на которой блик/rim/backlight/glow гаснут: вдали без белёсой пелены. */
    fade_range: GrassVariationRange;
    /** Сияние кончиков, питаемое flutter и бликом. */
    tip_glow: number;
    glow_color: string;
};

export type GrassVariationColorConfig = {
    enabled: boolean;
    blade_range: GrassVariationRange;
    clump_range: GrassVariationRange;
    inner_range: GrassVariationRange;
    /** Разброс оттенка между кустами, доля полного круга. */
    hue_shift: number;
};

export type GrassVariationFarConfig = {
    enabled: boolean;
    /** View depth начала и конца упрощения, world units. */
    distance: GrassVariationRange;
    desaturate: number;
    ground_color: string;
    ground_mix: number;
};

export type GrassVariationConfig = {
    enabled: boolean;
    /** Последний применённый пресет; любая ручная правка переводит в custom. */
    preset: GrassVariationPresetName;
    clumps: GrassVariationClumpsConfig;
    micro_wind: GrassVariationMicroWindConfig;
    velvet: GrassVariationVelvetConfig;
    color: GrassVariationColorConfig;
    far: GrassVariationFarConfig;
};

/** Значения пяти блоков; `enabled`/`preset` корня пресет не трогает. */
export type GrassVariationPresetValues = Omit<GrassVariationConfig, "enabled" | "preset">;

type NumberLimits = { min: number; max: number; step: number };

export const GRASS_VARIATION_LIMITS = {
    clumps: {
        cell_size: { min: 0.2, max: 8, step: 0.01 },
        radius: { min: 0.3, max: 2, step: 0.01 },
        height_range: { min: 0.3, max: 2, step: 0.01 },
        width_range: { min: 0.4, max: 2, step: 0.01 },
        bend_range: { min: 0.3, max: 2, step: 0.01 },
        center_yaw: { min: 0, max: 1, step: 0.01 },
        clump_yaw_deg: { min: 0, max: 180, step: 1 },
        edge_fade: { min: 0, max: 1, step: 0.01 },
    },
    micro_wind: {
        flutter: { min: 0, max: 0.5, step: 0.001 },
        sway_freq: { min: 0.05, max: 6, step: 0.01 },
        high_freq_mul: { min: 1, max: 10, step: 0.1 },
        cross_wind: { min: 0, max: 1, step: 0.01 },
        gust_breath: { min: 0, max: 1, step: 0.01 },
        travel_wave: { min: 0, max: 1, step: 0.005 },
        wind_facing: { min: 0, max: 1, step: 0.01 },
    },
    velvet: {
        light_azimuth_deg: { min: 0, max: 360, step: 1 },
        light_elevation_deg: { min: 0, max: 90, step: 1 },
        normal_mid: { min: 0.01, max: 1, step: 0.01 },
        normal_rim: { min: 0, max: 0.5, step: 0.005 },
        normal_strength: { min: 0, max: 1, step: 0.01 },
        clump_normal: { min: 0, max: 1, step: 0.01 },
        clump_normal_range: { min: 0, max: 200, step: 0.5 },
        diffuse: { min: 0, max: 1, step: 0.01 },
        sheen: { min: 0, max: 1, step: 0.01 },
        sheen_power: { min: 0.5, max: 8, step: 0.05 },
        specular: { min: 0, max: 1, step: 0.01 },
        shininess: { min: 1, max: 128, step: 1 },
        backlight: { min: 0, max: 2, step: 0.01 },
        tint: { min: 0, max: 1, step: 0.01 },
        fade_range: { min: 0, max: 400, step: 0.5 },
        tip_glow: { min: 0, max: 1, step: 0.01 },
    },
    color: {
        blade_range: { min: 0.5, max: 1.5, step: 0.005 },
        clump_range: { min: 0.5, max: 1.5, step: 0.005 },
        inner_range: { min: 0.5, max: 1.5, step: 0.005 },
        hue_shift: { min: 0, max: 0.15, step: 0.001 },
    },
    far: {
        distance: { min: 0, max: 400, step: 0.5 },
        desaturate: { min: 0, max: 1, step: 0.01 },
        ground_mix: { min: 0, max: 1, step: 0.01 },
    },
} as const;

const range = (min: number, max: number): GrassVariationRange => ({ min, max });

const meadowValues = (): GrassVariationPresetValues => ({
    clumps: {
        enabled: true,
        cell_size: 0.9,
        radius: 1.2,
        height_range: range(0.85, 1.15),
        width_range: range(0.9, 1.1),
        bend_range: range(0.9, 1.1),
        center_yaw: 0.35,
        clump_yaw_deg: 40,
        edge_fade: 0.15,
    },
    micro_wind: {
        enabled: true,
        flutter: 0.08,
        sway_freq: range(0.4, 1.4),
        high_freq_mul: 4,
        cross_wind: 0.35,
        gust_breath: 0.35,
        travel_wave: 0.15,
        wind_facing: 0.35,
    },
    velvet: {
        enabled: true,
        light_source: "world",
        light_azimuth_deg: 135,
        light_elevation_deg: 40,
        light_color: "#fff1d6",
        normal_mid: 0.25,
        normal_rim: 0.42,
        normal_strength: 0.35,
        clump_normal: 0.5,
        clump_normal_range: range(4, 14),
        diffuse: 0.4,
        sheen: 0.22,
        sheen_power: 4,
        specular: 0.1,
        shininess: 24,
        backlight: 0.15,
        tint: 0.6,
        fade_range: range(12, 40),
        tip_glow: 0,
        glow_color: "#b7ffd9",
    },
    color: {
        enabled: true,
        blade_range: range(0.95, 1.03),
        clump_range: range(0.9, 1.1),
        inner_range: range(0.95, 1.05),
        hue_shift: 0.02,
    },
    far: {
        enabled: true,
        distance: range(25, 70),
        desaturate: 0.3,
        ground_color: "#45412b",
        ground_mix: 0.35,
    },
});

const withEnabled = (values: GrassVariationPresetValues, enabled: boolean): GrassVariationPresetValues => {
    values.clumps.enabled = enabled;
    values.micro_wind.enabled = enabled;
    values.velvet.enabled = enabled;
    values.color.enabled = enabled;
    values.far.enabled = enabled;
    return values;
};

/**
 * Пресеты — художественные наборы значений пяти блоков. Каждый пресет — только
 * uniforms, поэтому переключение мгновенно и не пересобирает roots.
 */
export const GRASS_VARIATION_PRESETS: Record<
    Exclude<GrassVariationPresetName, "custom">,
    () => GrassVariationPresetValues
> = {
    off: () => withEnabled(meadowValues(), false),
    meadow: () => meadowValues(),
    velvet_wind: () => {
        const values = meadowValues();
        values.clumps = {
            ...values.clumps,
            cell_size: 1,
            height_range: range(0.9, 1.1),
            width_range: range(0.9, 1.1),
            bend_range: range(0.85, 1.2),
            center_yaw: 0.2,
            clump_yaw_deg: 25,
            edge_fade: 0,
        };
        values.micro_wind = {
            ...values.micro_wind,
            flutter: 0.16,
            sway_freq: range(0.5, 1.8),
            high_freq_mul: 5,
            cross_wind: 0.5,
            gust_breath: 0.45,
            travel_wave: 0.18,
            wind_facing: 0.7,
        };
        values.velvet = {
            ...values.velvet,
            diffuse: 0.55,
            sheen: 0.6,
            sheen_power: 2.5,
            specular: 0.35,
            shininess: 32,
            backlight: 0.45,
            tip_glow: 0.15,
        };
        values.color = {
            ...values.color,
            blade_range: range(0.94, 1.04),
            clump_range: range(0.92, 1.08),
            inner_range: range(0.96, 1.04),
            hue_shift: 0.015,
        };
        return values;
    },
    wild_clumps: () => {
        const values = meadowValues();
        values.clumps = {
            ...values.clumps,
            cell_size: 1.4,
            radius: 1,
            height_range: range(0.55, 1.55),
            width_range: range(0.8, 1.35),
            bend_range: range(0.7, 1.4),
            center_yaw: 0.8,
            clump_yaw_deg: 90,
            edge_fade: 0.7,
        };
        values.micro_wind = {
            ...values.micro_wind,
            flutter: 0.1,
            wind_facing: 0.45,
        };
        values.velvet = {
            ...values.velvet,
            clump_normal: 0.8,
            clump_normal_range: range(3, 12),
            diffuse: 0.5,
            sheen: 0.4,
            backlight: 0.3,
        };
        values.color = {
            ...values.color,
            blade_range: range(0.9, 1.05),
            clump_range: range(0.75, 1.2),
            inner_range: range(0.85, 1.1),
            hue_shift: 0.05,
        };
        return values;
    },
    night_glow: () => {
        const values = meadowValues();
        values.micro_wind = {
            ...values.micro_wind,
            flutter: 0.1,
            gust_breath: 0.5,
            wind_facing: 0.4,
        };
        values.velvet = {
            ...values.velvet,
            light_color: "#9fb8ff",
            diffuse: 0.25,
            sheen: 0.5,
            sheen_power: 4,
            specular: 0.25,
            shininess: 48,
            backlight: 0.15,
            tip_glow: 0.75,
            glow_color: "#63c8ff",
        };
        values.color = {
            ...values.color,
            clump_range: range(0.85, 1.12),
            hue_shift: 0.04,
        };
        values.far = {
            ...values.far,
            desaturate: 0.5,
            ground_mix: 0.5,
        };
        return values;
    },
    dry_steppe: () => {
        const values = meadowValues();
        values.clumps = {
            ...values.clumps,
            cell_size: 1.1,
            height_range: range(0.7, 1.4),
            width_range: range(0.85, 1.3),
            bend_range: range(0.8, 1.3),
            center_yaw: 0.5,
            clump_yaw_deg: 60,
            edge_fade: 0.4,
        };
        values.micro_wind = {
            ...values.micro_wind,
            flutter: 0.12,
            sway_freq: range(0.6, 2),
            high_freq_mul: 5,
            cross_wind: 0.3,
            gust_breath: 0.5,
            travel_wave: 0.2,
            wind_facing: 0.55,
        };
        values.velvet = {
            ...values.velvet,
            light_color: "#ffe6b0",
            diffuse: 0.6,
            sheen: 0.25,
            specular: 0.1,
            shininess: 16,
            backlight: 0.6,
            tip_glow: 0.05,
            glow_color: "#ffd9a0",
        };
        values.color = {
            ...values.color,
            blade_range: range(0.9, 1.06),
            clump_range: range(0.85, 1.15),
            inner_range: range(0.9, 1.08),
            hue_shift: 0.06,
        };
        values.far = {
            ...values.far,
            distance: range(20, 60),
            desaturate: 0.45,
            ground_color: "#6b5a33",
            ground_mix: 0.5,
        };
        return values;
    },
};

export const GRASS_VARIATION_DEFAULT_PRESET: GrassVariationPresetName = "meadow";

export function createGrassVariationDefaults(): GrassVariationConfig {
    return {
        // По умолчанию слой выключен: трава выглядит ровно как до его появления
        // (выключенный master не выполняет ни одной ветки в shader). Включается
        // пользователем через ⏻ Folder «Variation» и настраивается пресетами.
        enabled: false,
        preset: GRASS_VARIATION_DEFAULT_PRESET,
        ...GRASS_VARIATION_PRESETS.meadow(),
    };
}

const asRecord = (value: unknown): Record<string, any> => {
    if (!value || typeof value !== "object") return {};
    return value as Record<string, any>;
};

const clampNumber = (value: unknown, fallback: number, limits: NumberLimits) => {
    const number = Number(value);
    return Math.max(limits.min, Math.min(limits.max, Number.isFinite(number) ? number : fallback));
};

const normalizeRange = (
    value: unknown,
    fallback: GrassVariationRange,
    limits: NumberLimits,
): GrassVariationRange => {
    const raw = asRecord(value);
    const min = clampNumber(raw.min, fallback.min, limits);
    const max = clampNumber(raw.max, fallback.max, limits);
    return min <= max ? { min, max } : { min: max, max: min };
};

const normalizeHex = (value: unknown, fallback: string) => (
    typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value.trim()) ? value.trim() : fallback
);

const normalizeBoolean = (value: unknown, fallback: boolean) => (
    typeof value === "boolean" ? value : fallback
);

export function normalizeGrassVariationPresetName(value: unknown): GrassVariationPresetName {
    return typeof value === "string" && (GRASS_VARIATION_PRESET_NAMES as readonly string[]).includes(value)
        ? value as GrassVariationPresetName
        : "custom";
}

/** Возвращает новый нормализованный объект; identity вложенных объектов не сохраняет. */
export function normalizeGrassVariationConfig(input: unknown): GrassVariationConfig {
    const defaults = createGrassVariationDefaults();
    const raw = asRecord(input);
    const clumpsRaw = asRecord(raw.clumps);
    const microRaw = asRecord(raw.micro_wind);
    const velvetRaw = asRecord(raw.velvet);
    const colorRaw = asRecord(raw.color);
    const farRaw = asRecord(raw.far);
    const L = GRASS_VARIATION_LIMITS;
    const D = defaults;
    return {
        enabled: normalizeBoolean(raw.enabled, D.enabled),
        preset: raw.preset === undefined ? D.preset : normalizeGrassVariationPresetName(raw.preset),
        clumps: {
            enabled: normalizeBoolean(clumpsRaw.enabled, D.clumps.enabled),
            cell_size: clampNumber(clumpsRaw.cell_size, D.clumps.cell_size, L.clumps.cell_size),
            radius: clampNumber(clumpsRaw.radius, D.clumps.radius, L.clumps.radius),
            height_range: normalizeRange(clumpsRaw.height_range, D.clumps.height_range, L.clumps.height_range),
            width_range: normalizeRange(clumpsRaw.width_range, D.clumps.width_range, L.clumps.width_range),
            bend_range: normalizeRange(clumpsRaw.bend_range, D.clumps.bend_range, L.clumps.bend_range),
            center_yaw: clampNumber(clumpsRaw.center_yaw, D.clumps.center_yaw, L.clumps.center_yaw),
            clump_yaw_deg: clampNumber(clumpsRaw.clump_yaw_deg, D.clumps.clump_yaw_deg, L.clumps.clump_yaw_deg),
            edge_fade: clampNumber(clumpsRaw.edge_fade, D.clumps.edge_fade, L.clumps.edge_fade),
        },
        micro_wind: {
            enabled: normalizeBoolean(microRaw.enabled, D.micro_wind.enabled),
            flutter: clampNumber(microRaw.flutter, D.micro_wind.flutter, L.micro_wind.flutter),
            sway_freq: normalizeRange(microRaw.sway_freq, D.micro_wind.sway_freq, L.micro_wind.sway_freq),
            high_freq_mul: clampNumber(microRaw.high_freq_mul, D.micro_wind.high_freq_mul, L.micro_wind.high_freq_mul),
            cross_wind: clampNumber(microRaw.cross_wind, D.micro_wind.cross_wind, L.micro_wind.cross_wind),
            gust_breath: clampNumber(microRaw.gust_breath, D.micro_wind.gust_breath, L.micro_wind.gust_breath),
            travel_wave: clampNumber(microRaw.travel_wave, D.micro_wind.travel_wave, L.micro_wind.travel_wave),
            wind_facing: clampNumber(microRaw.wind_facing, D.micro_wind.wind_facing, L.micro_wind.wind_facing),
        },
        velvet: {
            enabled: normalizeBoolean(velvetRaw.enabled, D.velvet.enabled),
            light_source: velvetRaw.light_source === "manual" ? "manual" : "world",
            light_azimuth_deg: clampNumber(velvetRaw.light_azimuth_deg, D.velvet.light_azimuth_deg, L.velvet.light_azimuth_deg),
            light_elevation_deg: clampNumber(velvetRaw.light_elevation_deg, D.velvet.light_elevation_deg, L.velvet.light_elevation_deg),
            light_color: normalizeHex(velvetRaw.light_color, D.velvet.light_color),
            normal_mid: clampNumber(velvetRaw.normal_mid, D.velvet.normal_mid, L.velvet.normal_mid),
            normal_rim: clampNumber(velvetRaw.normal_rim, D.velvet.normal_rim, L.velvet.normal_rim),
            normal_strength: clampNumber(velvetRaw.normal_strength, D.velvet.normal_strength, L.velvet.normal_strength),
            clump_normal: clampNumber(velvetRaw.clump_normal, D.velvet.clump_normal, L.velvet.clump_normal),
            clump_normal_range: normalizeRange(velvetRaw.clump_normal_range, D.velvet.clump_normal_range, L.velvet.clump_normal_range),
            diffuse: clampNumber(velvetRaw.diffuse, D.velvet.diffuse, L.velvet.diffuse),
            sheen: clampNumber(velvetRaw.sheen, D.velvet.sheen, L.velvet.sheen),
            sheen_power: clampNumber(velvetRaw.sheen_power, D.velvet.sheen_power, L.velvet.sheen_power),
            specular: clampNumber(velvetRaw.specular, D.velvet.specular, L.velvet.specular),
            shininess: clampNumber(velvetRaw.shininess, D.velvet.shininess, L.velvet.shininess),
            backlight: clampNumber(velvetRaw.backlight, D.velvet.backlight, L.velvet.backlight),
            tint: clampNumber(velvetRaw.tint, D.velvet.tint, L.velvet.tint),
            fade_range: normalizeRange(velvetRaw.fade_range, D.velvet.fade_range, L.velvet.fade_range),
            tip_glow: clampNumber(velvetRaw.tip_glow, D.velvet.tip_glow, L.velvet.tip_glow),
            glow_color: normalizeHex(velvetRaw.glow_color, D.velvet.glow_color),
        },
        color: {
            enabled: normalizeBoolean(colorRaw.enabled, D.color.enabled),
            blade_range: normalizeRange(colorRaw.blade_range, D.color.blade_range, L.color.blade_range),
            clump_range: normalizeRange(colorRaw.clump_range, D.color.clump_range, L.color.clump_range),
            inner_range: normalizeRange(colorRaw.inner_range, D.color.inner_range, L.color.inner_range),
            hue_shift: clampNumber(colorRaw.hue_shift, D.color.hue_shift, L.color.hue_shift),
        },
        far: {
            enabled: normalizeBoolean(farRaw.enabled, D.far.enabled),
            distance: normalizeRange(farRaw.distance, D.far.distance, L.far.distance),
            desaturate: clampNumber(farRaw.desaturate, D.far.desaturate, L.far.desaturate),
            ground_color: normalizeHex(farRaw.ground_color, D.far.ground_color),
            ground_mix: clampNumber(farRaw.ground_mix, D.far.ground_mix, L.far.ground_mix),
        },
    };
}

const assignRange = (target: unknown, next: GrassVariationRange): GrassVariationRange => {
    const out = target && typeof target === "object"
        ? target as GrassVariationRange
        : { min: 0, max: 0 };
    out.min = next.min;
    out.max = next.max;
    return out;
};

const assignBlock = <T extends Record<string, any>>(target: unknown, next: T): T => {
    const out = (target && typeof target === "object" ? target : {}) as Record<string, any>;
    for (const key of Object.keys(out)) {
        if (!(key in next)) delete out[key];
    }
    for (const key of Object.keys(next)) {
        const value = next[key];
        if (value && typeof value === "object" && "min" in value && "max" in value) {
            out[key] = assignRange(out[key], value as GrassVariationRange);
        } else {
            out[key] = value;
        }
    }
    return out as T;
};

/**
 * Пишет нормализованные значения в существующие вложенные объекты: Tweakpane
 * bindings и runtime держат ссылки на `config.tree.variation.*`, поэтому
 * замена объекта целиком запрещена (GUI_META_RULES §4).
 */
export function assignGrassVariationConfigInPlace(
    target: unknown,
    next: GrassVariationConfig,
): GrassVariationConfig {
    const out = (target && typeof target === "object" ? target : {}) as Record<string, any>;
    for (const key of Object.keys(out)) {
        if (!(key in next)) delete out[key];
    }
    out.enabled = next.enabled;
    out.preset = next.preset;
    out.clumps = assignBlock(out.clumps, next.clumps);
    out.micro_wind = assignBlock(out.micro_wind, next.micro_wind);
    out.velvet = assignBlock(out.velvet, next.velvet);
    out.color = assignBlock(out.color, next.color);
    out.far = assignBlock(out.far, next.far);
    return out as GrassVariationConfig;
}

/**
 * Применяет пресет in-place (кроме `custom`, который означает «как есть»).
 * Master `enabled` не меняется: пресет описывает вид, а не включение системы.
 */
export function applyGrassVariationPreset(
    config: GrassVariationConfig,
    name: GrassVariationPresetName,
): GrassVariationConfig {
    if (name === "custom") {
        config.preset = "custom";
        return config;
    }
    const values = GRASS_VARIATION_PRESETS[name]();
    assignBlock(config.clumps, values.clumps);
    assignBlock(config.micro_wind, values.micro_wind);
    assignBlock(config.velvet, values.velvet);
    assignBlock(config.color, values.color);
    assignBlock(config.far, values.far);
    config.preset = name;
    return config;
}

// ---------------------------------------------------------------------------
// Uniforms
// ---------------------------------------------------------------------------

type ColorUniformCache = { hex: string; color: Color };

const createColorUniform = (hex: string) => ({ value: new Color(hex) });

const setDirectionFromAngles = (out: Vector3, azimuthDeg: number, elevationDeg: number) => {
    const azimuth = azimuthDeg * Math.PI / 180;
    const elevation = elevationDeg * Math.PI / 180;
    const horizontal = Math.cos(elevation);
    // Азимут в плоскости XZ совпадает с side_light_direction_deg (cos → X, sin → Z).
    return out.set(
        Math.cos(azimuth) * horizontal,
        Math.sin(elevation),
        Math.sin(azimuth) * horizontal,
    );
};

/** Диагностика источника света для GUI monitor; runtime-only, не сохраняется. */
export type GrassVariationRuntimeState = {
    light_source: string;
    wind_activity: number;
};

export function createGrassVariationRuntimeState(): GrassVariationRuntimeState {
    return { light_source: "manual", wind_activity: 0 };
}

/** Новые uniforms живут в общем uniform-map травы; отдельного material/pass нет. */
export function createGrassVariationUniforms(config: GrassVariationConfig) {
    const lightDir = setDirectionFromAngles(
        new Vector3(),
        config.velvet.light_azimuth_deg,
        config.velvet.light_elevation_deg,
    );
    return {
        uVarEnabled: { value: config.enabled ? 1 : 0 },
        uVarClumpEnabled: { value: config.clumps.enabled ? 1 : 0 },
        uVarClumpCellSize: { value: config.clumps.cell_size },
        uVarClumpRadius: { value: config.clumps.radius },
        uVarClumpHeightRange: { value: new Vector2(config.clumps.height_range.min, config.clumps.height_range.max) },
        uVarClumpWidthRange: { value: new Vector2(config.clumps.width_range.min, config.clumps.width_range.max) },
        uVarClumpBendRange: { value: new Vector2(config.clumps.bend_range.min, config.clumps.bend_range.max) },
        uVarClumpCenterYaw: { value: config.clumps.center_yaw },
        uVarClumpYaw: { value: config.clumps.clump_yaw_deg * Math.PI / 180 },
        uVarClumpEdgeFade: { value: config.clumps.edge_fade },
        uVarMicroWindEnabled: { value: config.micro_wind.enabled ? 1 : 0 },
        uVarFlutterStrength: { value: config.micro_wind.flutter },
        uVarSwayFreq: { value: new Vector2(config.micro_wind.sway_freq.min, config.micro_wind.sway_freq.max) },
        uVarHighFreqMul: { value: config.micro_wind.high_freq_mul },
        uVarCrossWind: { value: config.micro_wind.cross_wind },
        uVarGustBreath: { value: config.micro_wind.gust_breath },
        uVarTravelWave: { value: config.micro_wind.travel_wave },
        uVarWindFacing: { value: config.micro_wind.wind_facing },
        uVarTime: { value: 0 },
        uVarWindActivity: { value: 0 },
        uVarVelvetEnabled: { value: config.velvet.enabled ? 1 : 0 },
        uVarLightDir: { value: lightDir },
        uVarLightColor: createColorUniform(config.velvet.light_color),
        uVarNormalMid: { value: config.velvet.normal_mid },
        uVarNormalRim: { value: config.velvet.normal_rim },
        uVarNormalStrength: { value: config.velvet.normal_strength },
        uVarClumpNormal: { value: config.velvet.clump_normal },
        uVarClumpNormalRange: { value: new Vector2(config.velvet.clump_normal_range.min, config.velvet.clump_normal_range.max) },
        uVarDiffuse: { value: config.velvet.diffuse },
        uVarSheen: { value: config.velvet.sheen },
        uVarSheenPower: { value: config.velvet.sheen_power },
        uVarSpecular: { value: config.velvet.specular },
        uVarShininess: { value: config.velvet.shininess },
        uVarBacklight: { value: config.velvet.backlight },
        uVarSheenTint: { value: config.velvet.tint },
        uVarLightFadeRange: { value: new Vector2(config.velvet.fade_range.min, config.velvet.fade_range.max) },
        uVarTipGlow: { value: config.velvet.tip_glow },
        uVarGlowColor: createColorUniform(config.velvet.glow_color),
        uVarColorEnabled: { value: config.color.enabled ? 1 : 0 },
        uVarBladeColorRange: { value: new Vector2(config.color.blade_range.min, config.color.blade_range.max) },
        uVarClumpColorRange: { value: new Vector2(config.color.clump_range.min, config.color.clump_range.max) },
        uVarClumpInnerRange: { value: new Vector2(config.color.inner_range.min, config.color.inner_range.max) },
        uVarHueShift: { value: config.color.hue_shift },
        uVarFarEnabled: { value: config.far.enabled ? 1 : 0 },
        uVarFarDistance: { value: new Vector2(config.far.distance.min, config.far.distance.max) },
        uVarFarDesaturate: { value: config.far.desaturate },
        uVarFarGroundColor: createColorUniform(config.far.ground_color),
        uVarFarGroundMix: { value: config.far.ground_mix },
    };
}

export type GrassVariationUniformsRuntimeInput = {
    /** Секунды приложения; используются только для частот микрокачки. */
    elapsed: number;
    /**
     * Активность применённого ветра 0..1 (нагрузка Loaded Wind Pose или
     * нормированный direct bend). Ноль выключает всю работу микроветра в shader.
     */
    windActivity: number;
    lightInput: GrassLightInput;
};

const lightDirScratch = new Vector3();
const lightColorScratch = new Color();
const colorCaches = new WeakMap<object, ColorUniformCache>();

const syncColorUniform = (uniform: { value: Color }, hex: string) => {
    let cache = colorCaches.get(uniform);
    if (!cache) {
        cache = { hex: "", color: uniform.value };
        colorCaches.set(uniform, cache);
    }
    if (cache.hex !== hex) {
        cache.hex = hex;
        uniform.value.set(hex);
    }
};

/**
 * Uniform-only apply каждый кадр: ни один параметр не меняет root/layout key.
 * Свет читается через light-port; без провайдера или в режиме `manual` берётся
 * ручное направление, о чём сообщает `state.light_source`.
 */
export function applyGrassVariationUniforms(
    material: RawShaderMaterial,
    config: GrassVariationConfig,
    runtime: GrassVariationUniformsRuntimeInput,
    state: GrassVariationRuntimeState,
) {
    const u = material.uniforms;
    if (!u.uVarEnabled) return;
    const enabled = config.enabled;
    u.uVarEnabled.value = enabled ? 1 : 0;
    u.uVarClumpEnabled.value = enabled && config.clumps.enabled ? 1 : 0;
    u.uVarClumpCellSize.value = config.clumps.cell_size;
    u.uVarClumpRadius.value = config.clumps.radius;
    u.uVarClumpHeightRange.value.set(config.clumps.height_range.min, config.clumps.height_range.max);
    u.uVarClumpWidthRange.value.set(config.clumps.width_range.min, config.clumps.width_range.max);
    u.uVarClumpBendRange.value.set(config.clumps.bend_range.min, config.clumps.bend_range.max);
    u.uVarClumpCenterYaw.value = config.clumps.center_yaw;
    u.uVarClumpYaw.value = config.clumps.clump_yaw_deg * Math.PI / 180;
    u.uVarClumpEdgeFade.value = config.clumps.edge_fade;

    u.uVarMicroWindEnabled.value = enabled && config.micro_wind.enabled ? 1 : 0;
    u.uVarFlutterStrength.value = config.micro_wind.flutter;
    u.uVarSwayFreq.value.set(config.micro_wind.sway_freq.min, config.micro_wind.sway_freq.max);
    u.uVarHighFreqMul.value = config.micro_wind.high_freq_mul;
    u.uVarCrossWind.value = config.micro_wind.cross_wind;
    u.uVarGustBreath.value = config.micro_wind.gust_breath;
    u.uVarTravelWave.value = config.micro_wind.travel_wave;
    u.uVarWindFacing.value = config.micro_wind.wind_facing;
    u.uVarTime.value = runtime.elapsed % 4096;
    const windActivity = Math.max(0, Math.min(1, runtime.windActivity));
    u.uVarWindActivity.value = windActivity;
    state.wind_activity = windActivity;

    u.uVarVelvetEnabled.value = enabled && config.velvet.enabled ? 1 : 0;
    const light = resolveGrassLightContext(runtime.lightInput);
    let lightSource = "manual";
    let hasWorldDirection = false;
    if (config.velvet.light_source === "world") {
        if (light.available && light.getSunDirectionWorld(lightDirScratch) && lightDirScratch.lengthSq() > 1e-8) {
            hasWorldDirection = true;
            lightSource = "world";
        } else {
            lightSource = light.available
                ? "manual · провайдер без направления"
                : `manual · ${light.unavailableReason ?? "нет провайдера"}`;
        }
    }
    if (!hasWorldDirection) {
        setDirectionFromAngles(
            lightDirScratch,
            config.velvet.light_azimuth_deg,
            config.velvet.light_elevation_deg,
        );
    }
    u.uVarLightDir.value.copy(lightDirScratch).normalize();
    if (hasWorldDirection && light.getSunColor(lightColorScratch)) {
        u.uVarLightColor.value.copy(lightColorScratch);
        // Провайдер переписал цвет: кэш hex сбрасывается, чтобы возврат к manual
        // снова записал light_color.
        const cache = colorCaches.get(u.uVarLightColor);
        if (cache) cache.hex = "";
        lightSource = "world · цвет провайдера";
    } else {
        syncColorUniform(u.uVarLightColor, config.velvet.light_color);
    }
    state.light_source = lightSource;
    u.uVarNormalMid.value = config.velvet.normal_mid;
    u.uVarNormalRim.value = config.velvet.normal_rim;
    u.uVarNormalStrength.value = config.velvet.normal_strength;
    u.uVarClumpNormal.value = config.clumps.enabled ? config.velvet.clump_normal : 0;
    u.uVarClumpNormalRange.value.set(config.velvet.clump_normal_range.min, config.velvet.clump_normal_range.max);
    u.uVarDiffuse.value = config.velvet.diffuse;
    u.uVarSheen.value = config.velvet.sheen;
    u.uVarSheenPower.value = config.velvet.sheen_power;
    u.uVarSpecular.value = config.velvet.specular;
    u.uVarShininess.value = config.velvet.shininess;
    u.uVarBacklight.value = config.velvet.backlight;
    u.uVarSheenTint.value = config.velvet.tint;
    u.uVarLightFadeRange.value.set(config.velvet.fade_range.min, config.velvet.fade_range.max);
    u.uVarTipGlow.value = config.velvet.tip_glow;
    syncColorUniform(u.uVarGlowColor, config.velvet.glow_color);

    u.uVarColorEnabled.value = enabled && config.color.enabled ? 1 : 0;
    u.uVarBladeColorRange.value.set(config.color.blade_range.min, config.color.blade_range.max);
    u.uVarClumpColorRange.value.set(config.color.clump_range.min, config.color.clump_range.max);
    u.uVarClumpInnerRange.value.set(config.color.inner_range.min, config.color.inner_range.max);
    u.uVarHueShift.value = config.color.hue_shift;

    u.uVarFarEnabled.value = enabled && config.far.enabled ? 1 : 0;
    u.uVarFarDistance.value.set(config.far.distance.min, config.far.distance.max);
    u.uVarFarDesaturate.value = config.far.desaturate;
    syncColorUniform(u.uVarFarGroundColor, config.far.ground_color);
    u.uVarFarGroundMix.value = config.far.ground_mix;
}
