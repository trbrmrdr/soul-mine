/**
 * Water — самостоятельный owner водного слоя рядом с землёй.
 *
 * Config хранит только сохраняемые художественные и бюджетные параметры;
 * runtime (сетка тайлов, culling, wake, профилировщик) живёт в `Water.ts`,
 * подписи — в `WaterGuiMeta.ts`. Один storage key, один normalize path.
 *
 * Основные волны — Three.js-порт спектрального океана `dli/waves` (MIT): один
 * глобальный FFT-domain для всех Water-чанков. Сохраняемые schema-3 ручки не
 * ломались: GUI показывает их физическую проекцию 500 m / 10 m·s⁻¹ / 1.5.
 * Gerstner остаётся автоматическим fallback без WebGL2 float render targets.
 */

import {
    cloneCurve,
    CURVE_PRESETS,
    curveFromUnknown,
    type Curve4,
    type CurvePresetName,
} from "@soulmine/tp-menu/tweakpane/MotionCurve";

/** Интегратор добавляет ту же строку в `RuntimeConfig/SunFlyStorageKeys.ts` (`water`). */
export const WATER_CONFIG_STORAGE_KEY = "water_config";
export const WATER_SCHEMA_VERSION = 3;

export type WaterRange = { min: number; max: number };

export const WATER_PRESET_NAMES = [
    "custom",
    "waves_reference",
    "calm_lake",
    "sea_breeze",
    "crystal_shallows",
    "storm",
    "perf_min",
] as const;

export type WaterPresetName = typeof WATER_PRESET_NAMES[number];
export type WaterSourceMode = "manual" | "world";

/** Геометрия слоя: где лежит вода и как нарезана сетка. */
export type WaterSurfaceConfig = {
    /** Уровень воды, world Y (0 = уровень `WorldField.origin`). */
    level: number;
    /** Сторона тайла, world units (по умолчанию = базовая ячейка мира 5). */
    tile_size: number;
    /** Квадов на сторону тайла; шаг вершин = tile_size / tile_quads. */
    tile_quads: number;
    /** Радиус ближнего canonical-окна: сетка (2·radius_tiles + 1)². */
    radius_tiles: number;
    /** Плоское дальнее кольцо до горизонта (без волн, один draw). */
    far_enabled: boolean;
    /** Внешняя граница дальнего кольца от якоря, world units. */
    far_extent: number;
    /** Сегментов дальнего кольца на сторону внутреннего квадрата. */
    far_quads: number;
    /** Ширина полосы затухания волн перед границей ближней сетки, world units. */
    wave_fade: number;
};

/** Spectral-ручки в совместимой schema-3 шкале + Gerstner fallback. */
export type WaterWavesConfig = {
    enabled: boolean;
    /**
     * Главные ручки «как в примере dli/waves»: size — масштаб волнового поля
     * (множитель длин, амплитуд, микроволн; 1 = как записано ниже, 0.2 — волны в
     * пять раз мельче под масштаб птицы), wind_speed — сила ветра (множитель
     * амплитуды, ∝ V как в примере через spectrum), steepness — choppiness.
     */
    size: number;
    wind_speed: number;
    /** Множитель времени волн/микроволн: 0.5 — вдвое медленнее (камера у нас в 30 см от воды). */
    time_scale: number;
    /** Число Gerstner-волн (1..8). */
    count: number;
    /** Амплитуда самой длинной волны, world units. */
    amplitude: number;
    /** Длина самой длинной волны, world units. */
    wavelength: number;
    /** Крутизна Q (0..1): 0 — синус, 1 — острые гребни. */
    steepness: number;
    /** Фазовая скорость базовой волны, world units/s; остальные ∝ √длины. */
    speed: number;
    /** Направление распространения без ветра, градусы (0 = +X, 90 = +Z). */
    direction_deg: number;
    /** Разброс направлений между волнами, ±градусы. */
    spread_deg: number;
    /** Отношение длин соседних волн (0.4..0.95). */
    octave_ratio: number;
    /** Отношение амплитуд соседних волн (0.3..0.95). */
    amplitude_ratio: number;
    /** Брать направление и силу из wind-порта. */
    wind_follow: boolean;
    /** Насколько скорость ветра масштабирует амплитуду (0 — не влияет). */
    wind_amp: number;
    /** Скорость ветра полной амплитуды, world units/s. */
    wind_full_speed: number;
    /** Сила микроволн в нормали (только освещение), 0..1. */
    micro_strength: number;
    /** Длина микроволн, world units. */
    micro_scale: number;
    /** Скорость микроволн, world units/s. */
    micro_speed: number;
    /** Диапазон дистанций камеры, где микронормаль гаснет (алиасинг), world units. */
    micro_fade: WaterRange;
};

export type WaterShadingMode = "ocean" | "shallow";

/** Цвет тела воды, небо/френель, солнце, пена, даль. */
export type WaterColorConfig = {
    /**
     * ocean — шейдинг примера dli/waves: непрозрачная вода, HDR-небо × френель +
     * тёмный ocean_color × небо × диффуз солнца, экспозиция 1−exp(−c·exposure);
     * shallow — прозрачная вода по глубине (shallow/deep/absorption/opacity).
     */
    shading: WaterShadingMode;
    ocean_color: string;
    sky_color: string;
    /** HDR-множитель sky_color (в примере небо (3.2, 9.6, 12.8) ≈ цвет × 12.8). */
    sky_intensity: number;
    /** Экспозиция tone-map режима ocean (в примере 0.35). */
    exposure: number;
    shallow: string;
    deep: string;
    /** Поглощение по глубине, 1/world unit: mix(shallow, deep, 1-exp(-depth·absorption)). */
    absorption: number;
    /** Максимальная непрозрачность тела воды. */
    opacity: number;
    /** Глубина, на которой alpha выходит на opacity (мягкий берег), world units. */
    shore_fade: number;
    /** Небо для отражения: manual — цвета ниже, world — light-порт. */
    sky_source: WaterSourceMode;
    zenith: string;
    horizon: string;
    /** Показатель Шлика: больше — уже полоса отражения у горизонта. */
    fresnel_power: number;
    /** Сила отражения неба, 0..1. */
    fresnel_strength: number;
    /** Насколько френель поднимает alpha (мелководье под скользящим взглядом). */
    fresnel_alpha: number;
    sun_source: WaterSourceMode;
    sun_azimuth_deg: number;
    sun_elevation_deg: number;
    sun_color: string;
    /** Показатель Блинна-Фонга солнечного блика. */
    sun_power: number;
    /** Сила блика (питает Bloom). */
    sun_strength: number;
    foam_enabled: boolean;
    foam_color: string;
    /** Глубина береговой пены, world units. */
    foam_shore_depth: number;
    /** Пена на гребнях (по сжатию Gerstner), 0..1. */
    foam_crest: number;
    /** Общая яркость пены. */
    foam_intensity: number;
    /** Дистанции камеры, между которыми цвет уходит к horizon, world units. */
    far_fade: WaterRange;
    /** Доля ухода к horizon вдали, 0..1. */
    far_color_mix: number;
};

/** След героя: кольцевой буфер контактов, круги и пена. */
export type WaterWakeConfig = {
    enabled: boolean;
    /** Ёмкость кольцевого буфера точек (4..32) — размер uniform-массивов. */
    capacity: number;
    /** Минимальный сдвиг между точками, world units. */
    spacing: number;
    /** Минимальный интервал между точками, с. */
    interval_s: number;
    /** Жизнь точки, с. */
    life_s: number;
    /** Радиус пятна = радиус actor × множитель. */
    radius_scale: number;
    /** Скорость расширения кольца, world units/s. */
    ring_speed: number;
    /** Длина кольцевой волны, world units. */
    ring_wavelength: number;
    /** Амплитуда колец, world units. */
    height: number;
    /** Пена в следе, 0..1. */
    foam: number;
    /** Высота контакта над уровнем воды, до которой след пишется, world units. */
    touch_height: number;
    /** Ниже этой скорости следа нет, world units/s. */
    speed_min: number;
    /** Скорость полной силы следа, world units/s. */
    speed_full: number;
    /** Скачок контакта больше этого — телепорт: буфер очищается, world units. */
    teleport_distance: number;
};

/** Отсечение и CPU-бюджет проверки покрытия. */
export type WaterCullConfig = {
    /** Тайл без воды по inverse Ground Height Mask (fallback: выше level) не рисуется. */
    coverage: boolean;
    /** Точек высоты на сторону тайла (2..5). */
    coverage_samples: number;
    /** Запас над уровнем + амплитудой, world units. */
    coverage_margin: number;
    /** Бюджет CPU-выборок высоты за кадр. */
    samples_per_frame: number;
    /** Период повторной проверки тайла, с (0 — не обновлять). */
    refresh_s: number;
    /** Плавное появление/уход canonical Water records при смене focus cell. */
    stream_fade: WaterStreamFadeConfig;
};

export type WaterStreamFadeMode = "time" | "depth" | "hybrid";

export type WaterStreamFadeConfig = {
    mode: WaterStreamFadeMode;
    /** Время появления и ухода record, с. */
    time: number;
    /** Путь incoming record от внешней границы внутрь окна, в чанках. */
    depth_ch: number;
    curve_preset: CurvePresetName;
    curve: Curve4;
};

export type WaterRenderConfig = {
    /** Глубина/берег по height texture на фрагмент (иначе интерполяция по вершинам). */
    shore_per_fragment: boolean;
    /**
     * Прибавка к мягкому берегу на единицу дистанции камеры (wu/wu): вдали
     * мелководье гаснет раньше, чем начинает мерцать z-fighting с рельефом
     * (near 0.01 / far 20000 без log-depth).
     */
    depth_bias: number;
    /** Писать depth: screen-облака и spirit видят воду как поверхность. */
    depth_write: boolean;
    /** polygonOffset против z-fighting с почти горизонтальным берегом вдали. */
    polygon_offset: boolean;
    render_order: number;
};

export type WaterDebugChannels = {
    tiles: boolean;
    culled: boolean;
    wake: boolean;
    anchor: boolean;
};

export type WaterDebugConfig = {
    /** Master `D`: world-debug сетки/следа. */
    enabled: boolean;
    channels: WaterDebugChannels;
    /** GPU timer query + CPU ms в мониторах ⓘ (сами по себе — доли микросекунды). */
    profiler: boolean;
};

export type WaterConfig = {
    schema_version: number;
    enabled: boolean;
    preset: WaterPresetName;
    surface: WaterSurfaceConfig;
    waves: WaterWavesConfig;
    color: WaterColorConfig;
    wake: WaterWakeConfig;
    cull: WaterCullConfig;
    render: WaterRenderConfig;
    debug: WaterDebugConfig;
};

export type WaterPresetValues = Omit<WaterConfig, "schema_version" | "enabled" | "preset" | "debug">;

type NumberLimits = { min: number; max: number; step: number };

export const WATER_WAVE_COUNT_MAX = 8;
export const WATER_WAKE_CAPACITY_MAX = 32;
export const WATER_RADIUS_TILES_MAX = 24;
export const WATER_TILE_QUADS_MAX = 64;

export const WATER_LIMITS = {
    surface: {
        level: { min: -50, max: 50, step: 0.01 },
        tile_size: { min: 1, max: 40, step: 0.5 },
        tile_quads: { min: 2, max: WATER_TILE_QUADS_MAX, step: 1 },
        radius_tiles: { min: 1, max: WATER_RADIUS_TILES_MAX, step: 1 },
        far_extent: { min: 20, max: 5000, step: 10 },
        far_quads: { min: 4, max: 256, step: 1 },
        wave_fade: { min: 0, max: 100, step: 0.5 },
    },
    waves: {
        size: { min: 0.05, max: 20, step: 0.01 },
        wind_speed: { min: 0, max: 3, step: 0.01 },
        time_scale: { min: 0, max: 3, step: 0.01 },
        count: { min: 1, max: WATER_WAVE_COUNT_MAX, step: 1 },
        amplitude: { min: 0, max: 2, step: 0.005 },
        wavelength: { min: 0.2, max: 60, step: 0.05 },
        // Storage value projects to physical Choppiness ×1.5 in Simple Settings.
        steepness: { min: 0, max: 2.5 / 1.5, step: 0.01 },
        speed: { min: 0, max: 20, step: 0.05 },
        direction_deg: { min: 0, max: 360, step: 1 },
        spread_deg: { min: 0, max: 180, step: 1 },
        octave_ratio: { min: 0.4, max: 0.95, step: 0.01 },
        amplitude_ratio: { min: 0.3, max: 0.95, step: 0.01 },
        wind_amp: { min: 0, max: 1, step: 0.01 },
        wind_full_speed: { min: 0.1, max: 30, step: 0.1 },
        micro_strength: { min: 0, max: 1, step: 0.01 },
        micro_scale: { min: 0.05, max: 10, step: 0.01 },
        micro_speed: { min: 0, max: 10, step: 0.05 },
        micro_fade: { min: 0, max: 400, step: 0.5 },
    },
    color: {
        sky_intensity: { min: 0, max: 30, step: 0.1 },
        exposure: { min: 0.02, max: 3, step: 0.01 },
        absorption: { min: 0, max: 10, step: 0.01 },
        opacity: { min: 0, max: 1, step: 0.01 },
        shore_fade: { min: 0.001, max: 5, step: 0.005 },
        fresnel_power: { min: 0.5, max: 12, step: 0.05 },
        fresnel_strength: { min: 0, max: 1, step: 0.01 },
        fresnel_alpha: { min: 0, max: 1, step: 0.01 },
        sun_azimuth_deg: { min: 0, max: 360, step: 1 },
        sun_elevation_deg: { min: 0, max: 90, step: 1 },
        sun_power: { min: 1, max: 2000, step: 1 },
        sun_strength: { min: 0, max: 4, step: 0.01 },
        foam_shore_depth: { min: 0, max: 3, step: 0.005 },
        foam_crest: { min: 0, max: 1, step: 0.01 },
        foam_intensity: { min: 0, max: 2, step: 0.01 },
        far_fade: { min: 0, max: 5000, step: 1 },
        far_color_mix: { min: 0, max: 1, step: 0.01 },
    },
    wake: {
        capacity: { min: 4, max: WATER_WAKE_CAPACITY_MAX, step: 1 },
        spacing: { min: 0.01, max: 5, step: 0.01 },
        interval_s: { min: 0, max: 1, step: 0.005 },
        life_s: { min: 0.2, max: 20, step: 0.05 },
        radius_scale: { min: 0.1, max: 8, step: 0.05 },
        ring_speed: { min: 0, max: 10, step: 0.01 },
        ring_wavelength: { min: 0.02, max: 5, step: 0.005 },
        height: { min: 0, max: 0.5, step: 0.001 },
        foam: { min: 0, max: 1, step: 0.01 },
        touch_height: { min: 0, max: 5, step: 0.01 },
        speed_min: { min: 0, max: 20, step: 0.05 },
        speed_full: { min: 0.05, max: 40, step: 0.05 },
        teleport_distance: { min: 0.5, max: 200, step: 0.5 },
    },
    cull: {
        coverage_samples: { min: 2, max: 5, step: 1 },
        coverage_margin: { min: 0, max: 5, step: 0.01 },
        samples_per_frame: { min: 0, max: 512, step: 1 },
        refresh_s: { min: 0, max: 60, step: 0.5 },
        stream_time: { min: 0, max: 10, step: 0.01 },
        stream_depth_ch: { min: 0, max: 8, step: 0.05 },
    },
    render: {
        depth_bias: { min: 0, max: 0.05, step: 0.0005 },
        render_order: { min: -100, max: 100, step: 1 },
    },
} as const;

const range = (min: number, max: number): WaterRange => ({ min, max });

const calmLake = (): WaterPresetValues => ({
    surface: {
        level: 0,
        // Масштаб птицы (v01: радиус героя ≈ 0.13 wu, камера ≈ 0.8 wu): canonical
        // тайл 5 wu совпадает с базовой ячейкой WorldField; 24 квада держат форму
        // длинной волны ≈ 1 wu, а внешний пояс 7.5 wu плавно сводит её к far-ring.
        tile_size: 5,
        tile_quads: 24,
        radius_tiles: 6,
        far_enabled: true,
        far_extent: 600,
        far_quads: 48,
        wave_fade: 7.5,
    },
    waves: {
        enabled: true,
        // Масштаб птицы (v01: герой ~0.13 wu, камера в ~0.8 wu): волны в 3–4 раза
        // мельче «человеческого» набора ниже и вдвое медленнее.
        size: 0.3,
        wind_speed: 1,
        time_scale: 0.6,
        count: 4,
        amplitude: 0.05,
        wavelength: 3.5,
        steepness: 0.6,
        speed: 1.2,
        direction_deg: 35,
        spread_deg: 40,
        octave_ratio: 0.6,
        amplitude_ratio: 0.6,
        // World Wind пока «так себе» и крутит направление волн: по умолчанию ветер
        // ручной (direction_deg/wind_speed), порт — по явному включению.
        wind_follow: false,
        wind_amp: 0.5,
        wind_full_speed: 4,
        micro_strength: 0.2,
        micro_scale: 0.6,
        micro_speed: 0.4,
        micro_fade: range(3, 12),
    },
    color: {
        // Шейдинг примера dli/waves: непрозрачная вода, HDR-небо, экспозиция.
        shading: "ocean",
        // Константы примера: OCEAN_COLOR (0.004, 0.016, 0.047) = linear(#0d223d),
        // SKY_COLOR (3.2, 9.6, 12.8) = linear(#88e0ff) × 12.8, EXPOSURE 0.35.
        // Пример смотрит на воду с 1500 единиц под 29°; камера птицы видит воду
        // от крутого до скользящего угла, поэтому небо чуть тише (8) — глубже
        // синий вблизи, горизонт всё равно светлый. sea_breeze — ровно 12.8.
        ocean_color: "#0d223d",
        sky_color: "#88e0ff",
        sky_intensity: 6,
        exposure: 0.35,
        shallow: "#3fa9b8",
        deep: "#0b3550",
        absorption: 0.9,
        opacity: 1,
        shore_fade: 0.08,
        sky_source: "manual",
        zenith: "#4778bd",
        horizon: "#c7d7ef",
        fresnel_power: 5,
        fresnel_strength: 1,
        fresnel_alpha: 0.35,
        sun_source: "world",
        sun_azimuth_deg: 135,
        sun_elevation_deg: 40,
        sun_color: "#fff1c4",
        sun_power: 180,
        sun_strength: 0.8,
        foam_enabled: true,
        foam_color: "#e9f6ff",
        foam_shore_depth: 0.06,
        foam_crest: 0.15,
        foam_intensity: 0.5,
        far_fade: range(60, 400),
        far_color_mix: 0.5,
    },
    wake: {
        enabled: true,
        capacity: 32,
        spacing: 0.15,
        interval_s: 0.06,
        life_s: 3.5,
        radius_scale: 1.4,
        ring_speed: 0.9,
        ring_wavelength: 0.35,
        height: 0.03,
        foam: 0.7,
        touch_height: 0.25,
        speed_min: 0.3,
        speed_full: 4,
        teleport_distance: 6,
    },
    cull: {
        coverage: true,
        coverage_samples: 3,
        coverage_margin: 0.4,
        samples_per_frame: 96,
        refresh_s: 4,
        stream_fade: {
            mode: "hybrid",
            time: 0.42,
            depth_ch: 1,
            curve_preset: "ease_out",
            curve: cloneCurve(CURVE_PRESETS.ease_out),
        },
    },
    render: {
        shore_per_fragment: true,
        depth_bias: 0.004,
        depth_write: true,
        polygon_offset: true,
        render_order: 0,
    },
});

export const WATER_PRESETS: Record<Exclude<WaterPresetName, "custom">, () => WaterPresetValues> = {
    waves_reference: () => {
        const values = calmLake();
        values.waves = {
            ...values.waves,
            size: 0.5,
            wind_speed: 1.41,
            time_scale: 1,
            count: 6,
            amplitude: 0.12,
            wavelength: 6,
            steepness: 1,
            speed: 1.8,
            direction_deg: 45,
            spread_deg: 55,
            micro_strength: 0,
        };
        values.color = {
            ...values.color,
            shading: "ocean",
            ocean_color: "#0d223d",
            sky_color: "#88e0ff",
            sky_intensity: 12.8,
            exposure: 0.35,
            sky_source: "manual",
            sun_source: "manual",
            sun_azimuth_deg: 135,
            sun_elevation_deg: 35.264,
            sun_strength: 0,
            foam_enabled: false,
            foam_crest: 0,
            foam_intensity: 0,
            far_color_mix: 0,
            opacity: 1,
        };
        values.render = { ...values.render, depth_write: true, polygon_offset: true };
        return values;
    },
    calm_lake: () => calmLake(),
    sea_breeze: () => {
        const values = calmLake();
        values.waves = {
            ...values.waves,
            size: 0.5,
            wind_speed: 1.4,
            time_scale: 0.7,
            count: 6,
            amplitude: 0.12,
            wavelength: 6,
            steepness: 1,
            speed: 1.8,
            spread_deg: 55,
            micro_strength: 0.5,
        };
        values.color = {
            ...values.color,
            // Ровно константы примера dli/waves.
            sky_intensity: 12.8,
            shallow: "#3aa0a8",
            deep: "#0a2c48",
            foam_crest: 0.35,
            foam_intensity: 0.7,
        };
        values.wake = { ...values.wake, height: 0.035, ring_speed: 1.1 };
        return values;
    },
    crystal_shallows: () => {
        const values = calmLake();
        values.waves = {
            ...values.waves,
            size: 0.25,
            wind_speed: 0.6,
            time_scale: 0.5,
            count: 3,
            amplitude: 0.025,
            wavelength: 2.2,
            steepness: 0.4,
            speed: 0.8,
            micro_strength: 0.25,
            micro_scale: 0.4,
        };
        values.color = {
            ...values.color,
            shading: "shallow",
            sky_source: "world",
            shallow: "#7fe3e6",
            deep: "#1a6f8f",
            absorption: 0.45,
            opacity: 0.8,
            shore_fade: 0.15,
            fresnel_strength: 0.75,
            fresnel_alpha: 0.5,
            foam_shore_depth: 0.06,
            foam_crest: 0.15,
        };
        return values;
    },
    storm: () => {
        const values = calmLake();
        values.surface = { ...values.surface, tile_quads: 32, wave_fade: 5 };
        values.waves = {
            ...values.waves,
            size: 0.6,
            wind_speed: 2,
            time_scale: 0.8,
            count: 8,
            amplitude: 0.35,
            wavelength: 12,
            steepness: 1,
            speed: 3.2,
            spread_deg: 70,
            octave_ratio: 0.55,
            amplitude_ratio: 0.62,
            wind_amp: 0.3,
            micro_strength: 0.7,
            micro_scale: 0.9,
            micro_speed: 1.2,
        };
        values.color = {
            ...values.color,
            ocean_color: "#0a1a2c",
            sky_color: "#7f97b3",
            sky_intensity: 9,
            exposure: 0.4,
            shallow: "#3d7d86",
            deep: "#071c2b",
            absorption: 1.3,
            opacity: 0.97,
            zenith: "#4c5b73",
            horizon: "#9aa5b5",
            fresnel_power: 4,
            sun_power: 90,
            sun_strength: 0.5,
            foam_crest: 0.9,
            foam_intensity: 1.1,
            foam_shore_depth: 0.1,
        };
        values.wake = { ...values.wake, height: 0.045, foam: 0.9, life_s: 4.5 };
        values.cull = { ...values.cull, coverage_margin: 0.8 };
        return values;
    },
    perf_min: () => {
        const values = calmLake();
        values.surface = {
            ...values.surface,
            tile_quads: 12,
            radius_tiles: 4,
            far_enabled: true,
            far_quads: 24,
            wave_fade: 3,
        };
        values.waves = {
            ...values.waves,
            count: 2,
            micro_strength: 0.2,
            time_scale: 0.6,
        };
        values.color = {
            ...values.color,
            foam_enabled: false,
        };
        values.wake = { ...values.wake, enabled: false, capacity: 8 };
        values.cull = {
            ...values.cull,
            coverage_samples: 2,
            samples_per_frame: 48,
            stream_fade: {
                ...values.cull.stream_fade,
                time: 0.24,
                curve: cloneCurve(values.cull.stream_fade.curve),
            },
        };
        values.render = { ...values.render, shore_per_fragment: false };
        return values;
    },
};

export const WATER_DEFAULT_PRESET: WaterPresetName = "waves_reference";

export function createWaterDebugDefaults(): WaterDebugConfig {
    return {
        enabled: false,
        channels: { tiles: true, culled: true, wake: true, anchor: false },
        profiler: false,
    };
}

export function createWaterConfigDefaults(): WaterConfig {
    return {
        schema_version: WATER_SCHEMA_VERSION,
        // По умолчанию система выключена: старые saves не меняют вид и не платят за кадр.
        enabled: false,
        preset: WATER_DEFAULT_PRESET,
        ...WATER_PRESETS.waves_reference(),
        debug: createWaterDebugDefaults(),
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

const clampInt = (value: unknown, fallback: number, limits: NumberLimits) => Math.round(clampNumber(value, fallback, limits));

const normalizeRange = (value: unknown, fallback: WaterRange, limits: NumberLimits): WaterRange => {
    const raw = asRecord(value);
    const min = clampNumber(raw.min, fallback.min, limits);
    const max = clampNumber(raw.max, fallback.max, limits);
    return min <= max ? { min, max } : { min: max, max: min };
};

const normalizeHex = (value: unknown, fallback: string) => (
    typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value.trim()) ? value.trim() : fallback
);

const normalizeBoolean = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback);

const normalizeSource = (value: unknown, fallback: WaterSourceMode): WaterSourceMode => (
    value === "manual" || value === "world" ? value : fallback
);

export function normalizeWaterPresetName(value: unknown): WaterPresetName {
    return typeof value === "string" && (WATER_PRESET_NAMES as readonly string[]).includes(value)
        ? value as WaterPresetName
        : "custom";
}

/** Возвращает новый нормализованный объект (identity вложенных объектов не сохраняет). */
export function normalizeWaterConfig(input: unknown): WaterConfig {
    const D = createWaterConfigDefaults();
    const L = WATER_LIMITS;
    const raw = asRecord(input);
    const surfaceRaw = asRecord(raw.surface);
    const wavesRaw = asRecord(raw.waves);
    const colorRaw = asRecord(raw.color);
    const wakeRaw = asRecord(raw.wake);
    const cullRaw = asRecord(raw.cull);
    const streamFadeRaw = asRecord(cullRaw.stream_fade);
    const renderRaw = asRecord(raw.render);
    const debugRaw = asRecord(raw.debug);
    const channelsRaw = asRecord(debugRaw.channels);
    return {
        schema_version: WATER_SCHEMA_VERSION,
        enabled: normalizeBoolean(raw.enabled, D.enabled),
        preset: raw.preset === undefined ? D.preset : normalizeWaterPresetName(raw.preset),
        surface: {
            level: clampNumber(surfaceRaw.level, D.surface.level, L.surface.level),
            tile_size: clampNumber(surfaceRaw.tile_size, D.surface.tile_size, L.surface.tile_size),
            tile_quads: clampInt(surfaceRaw.tile_quads, D.surface.tile_quads, L.surface.tile_quads),
            radius_tiles: clampInt(surfaceRaw.radius_tiles, D.surface.radius_tiles, L.surface.radius_tiles),
            far_enabled: normalizeBoolean(surfaceRaw.far_enabled, D.surface.far_enabled),
            far_extent: clampNumber(surfaceRaw.far_extent, D.surface.far_extent, L.surface.far_extent),
            far_quads: clampInt(surfaceRaw.far_quads, D.surface.far_quads, L.surface.far_quads),
            wave_fade: clampNumber(surfaceRaw.wave_fade, D.surface.wave_fade, L.surface.wave_fade),
        },
        waves: {
            enabled: normalizeBoolean(wavesRaw.enabled, D.waves.enabled),
            size: clampNumber(wavesRaw.size, D.waves.size, L.waves.size),
            wind_speed: clampNumber(wavesRaw.wind_speed, D.waves.wind_speed, L.waves.wind_speed),
            time_scale: clampNumber(wavesRaw.time_scale, D.waves.time_scale, L.waves.time_scale),
            count: clampInt(wavesRaw.count, D.waves.count, L.waves.count),
            amplitude: clampNumber(wavesRaw.amplitude, D.waves.amplitude, L.waves.amplitude),
            wavelength: clampNumber(wavesRaw.wavelength, D.waves.wavelength, L.waves.wavelength),
            steepness: clampNumber(wavesRaw.steepness, D.waves.steepness, L.waves.steepness),
            speed: clampNumber(wavesRaw.speed, D.waves.speed, L.waves.speed),
            direction_deg: clampNumber(wavesRaw.direction_deg, D.waves.direction_deg, L.waves.direction_deg),
            spread_deg: clampNumber(wavesRaw.spread_deg, D.waves.spread_deg, L.waves.spread_deg),
            octave_ratio: clampNumber(wavesRaw.octave_ratio, D.waves.octave_ratio, L.waves.octave_ratio),
            amplitude_ratio: clampNumber(wavesRaw.amplitude_ratio, D.waves.amplitude_ratio, L.waves.amplitude_ratio),
            wind_follow: normalizeBoolean(wavesRaw.wind_follow, D.waves.wind_follow),
            wind_amp: clampNumber(wavesRaw.wind_amp, D.waves.wind_amp, L.waves.wind_amp),
            wind_full_speed: clampNumber(wavesRaw.wind_full_speed, D.waves.wind_full_speed, L.waves.wind_full_speed),
            micro_strength: clampNumber(wavesRaw.micro_strength, D.waves.micro_strength, L.waves.micro_strength),
            micro_scale: clampNumber(wavesRaw.micro_scale, D.waves.micro_scale, L.waves.micro_scale),
            micro_speed: clampNumber(wavesRaw.micro_speed, D.waves.micro_speed, L.waves.micro_speed),
            micro_fade: normalizeRange(wavesRaw.micro_fade, D.waves.micro_fade, L.waves.micro_fade),
        },
        color: {
            shading: colorRaw.shading === "shallow" ? "shallow" : "ocean",
            ocean_color: normalizeHex(colorRaw.ocean_color, D.color.ocean_color),
            sky_color: normalizeHex(colorRaw.sky_color, D.color.sky_color),
            sky_intensity: clampNumber(colorRaw.sky_intensity, D.color.sky_intensity, L.color.sky_intensity),
            exposure: clampNumber(colorRaw.exposure, D.color.exposure, L.color.exposure),
            shallow: normalizeHex(colorRaw.shallow, D.color.shallow),
            deep: normalizeHex(colorRaw.deep, D.color.deep),
            absorption: clampNumber(colorRaw.absorption, D.color.absorption, L.color.absorption),
            opacity: clampNumber(colorRaw.opacity, D.color.opacity, L.color.opacity),
            shore_fade: clampNumber(colorRaw.shore_fade, D.color.shore_fade, L.color.shore_fade),
            sky_source: normalizeSource(colorRaw.sky_source, D.color.sky_source),
            zenith: normalizeHex(colorRaw.zenith, D.color.zenith),
            horizon: normalizeHex(colorRaw.horizon, D.color.horizon),
            fresnel_power: clampNumber(colorRaw.fresnel_power, D.color.fresnel_power, L.color.fresnel_power),
            fresnel_strength: clampNumber(colorRaw.fresnel_strength, D.color.fresnel_strength, L.color.fresnel_strength),
            fresnel_alpha: clampNumber(colorRaw.fresnel_alpha, D.color.fresnel_alpha, L.color.fresnel_alpha),
            sun_source: normalizeSource(colorRaw.sun_source, D.color.sun_source),
            sun_azimuth_deg: clampNumber(colorRaw.sun_azimuth_deg, D.color.sun_azimuth_deg, L.color.sun_azimuth_deg),
            sun_elevation_deg: clampNumber(colorRaw.sun_elevation_deg, D.color.sun_elevation_deg, L.color.sun_elevation_deg),
            sun_color: normalizeHex(colorRaw.sun_color, D.color.sun_color),
            sun_power: clampNumber(colorRaw.sun_power, D.color.sun_power, L.color.sun_power),
            sun_strength: clampNumber(colorRaw.sun_strength, D.color.sun_strength, L.color.sun_strength),
            foam_enabled: normalizeBoolean(colorRaw.foam_enabled, D.color.foam_enabled),
            foam_color: normalizeHex(colorRaw.foam_color, D.color.foam_color),
            foam_shore_depth: clampNumber(colorRaw.foam_shore_depth, D.color.foam_shore_depth, L.color.foam_shore_depth),
            foam_crest: clampNumber(colorRaw.foam_crest, D.color.foam_crest, L.color.foam_crest),
            foam_intensity: clampNumber(colorRaw.foam_intensity, D.color.foam_intensity, L.color.foam_intensity),
            far_fade: normalizeRange(colorRaw.far_fade, D.color.far_fade, L.color.far_fade),
            far_color_mix: clampNumber(colorRaw.far_color_mix, D.color.far_color_mix, L.color.far_color_mix),
        },
        wake: {
            enabled: normalizeBoolean(wakeRaw.enabled, D.wake.enabled),
            capacity: clampInt(wakeRaw.capacity, D.wake.capacity, L.wake.capacity),
            spacing: clampNumber(wakeRaw.spacing, D.wake.spacing, L.wake.spacing),
            interval_s: clampNumber(wakeRaw.interval_s, D.wake.interval_s, L.wake.interval_s),
            life_s: clampNumber(wakeRaw.life_s, D.wake.life_s, L.wake.life_s),
            radius_scale: clampNumber(wakeRaw.radius_scale, D.wake.radius_scale, L.wake.radius_scale),
            ring_speed: clampNumber(wakeRaw.ring_speed, D.wake.ring_speed, L.wake.ring_speed),
            ring_wavelength: clampNumber(wakeRaw.ring_wavelength, D.wake.ring_wavelength, L.wake.ring_wavelength),
            height: clampNumber(wakeRaw.height, D.wake.height, L.wake.height),
            foam: clampNumber(wakeRaw.foam, D.wake.foam, L.wake.foam),
            touch_height: clampNumber(wakeRaw.touch_height, D.wake.touch_height, L.wake.touch_height),
            speed_min: clampNumber(wakeRaw.speed_min, D.wake.speed_min, L.wake.speed_min),
            speed_full: clampNumber(wakeRaw.speed_full, D.wake.speed_full, L.wake.speed_full),
            teleport_distance: clampNumber(wakeRaw.teleport_distance, D.wake.teleport_distance, L.wake.teleport_distance),
        },
        cull: {
            coverage: normalizeBoolean(cullRaw.coverage, D.cull.coverage),
            coverage_samples: clampInt(cullRaw.coverage_samples, D.cull.coverage_samples, L.cull.coverage_samples),
            coverage_margin: clampNumber(cullRaw.coverage_margin, D.cull.coverage_margin, L.cull.coverage_margin),
            samples_per_frame: clampInt(cullRaw.samples_per_frame, D.cull.samples_per_frame, L.cull.samples_per_frame),
            refresh_s: clampNumber(cullRaw.refresh_s, D.cull.refresh_s, L.cull.refresh_s),
            stream_fade: {
                mode: streamFadeRaw.mode === "time" || streamFadeRaw.mode === "depth"
                    ? streamFadeRaw.mode
                    : "hybrid",
                time: clampNumber(streamFadeRaw.time, D.cull.stream_fade.time, L.cull.stream_time),
                depth_ch: clampNumber(streamFadeRaw.depth_ch, D.cull.stream_fade.depth_ch, L.cull.stream_depth_ch),
                curve_preset: typeof streamFadeRaw.curve_preset === "string"
                    && (streamFadeRaw.curve_preset === "custom" || streamFadeRaw.curve_preset in CURVE_PRESETS)
                    ? streamFadeRaw.curve_preset as CurvePresetName
                    : D.cull.stream_fade.curve_preset,
                curve: curveFromUnknown(streamFadeRaw.curve, D.cull.stream_fade.curve),
            },
        },
        render: {
            shore_per_fragment: normalizeBoolean(renderRaw.shore_per_fragment, D.render.shore_per_fragment),
            depth_bias: clampNumber(renderRaw.depth_bias, D.render.depth_bias, L.render.depth_bias),
            depth_write: normalizeBoolean(renderRaw.depth_write, D.render.depth_write),
            polygon_offset: normalizeBoolean(renderRaw.polygon_offset, D.render.polygon_offset),
            render_order: clampInt(renderRaw.render_order, D.render.render_order, L.render.render_order),
        },
        debug: {
            enabled: normalizeBoolean(debugRaw.enabled, D.debug.enabled),
            channels: {
                tiles: normalizeBoolean(channelsRaw.tiles, D.debug.channels.tiles),
                culled: normalizeBoolean(channelsRaw.culled, D.debug.channels.culled),
                wake: normalizeBoolean(channelsRaw.wake, D.debug.channels.wake),
                anchor: normalizeBoolean(channelsRaw.anchor, D.debug.channels.anchor),
            },
            profiler: normalizeBoolean(debugRaw.profiler, D.debug.profiler),
        },
    };
}

const isRange = (value: unknown): value is WaterRange => (
    !!value && typeof value === "object" && "min" in (value as any) && "max" in (value as any)
);

const assignRange = (target: unknown, next: WaterRange): WaterRange => {
    const out = isRange(target) ? target : { min: 0, max: 0 };
    out.min = next.min;
    out.max = next.max;
    return out;
};

/** Копирует блок в существующий объект: вложенные объекты сохраняют identity для bindings. */
const assignBlock = <T extends Record<string, any>>(target: unknown, next: T): T => {
    const out = (target && typeof target === "object" ? target : {}) as Record<string, any>;
    for (const key of Object.keys(out)) {
        if (!(key in next)) delete out[key];
    }
    for (const key of Object.keys(next)) {
        const value = next[key];
        if (Array.isArray(value)) {
            out[key] = value.slice();
        } else if (isRange(value)) {
            out[key] = assignRange(out[key], value);
        } else if (value && typeof value === "object") {
            out[key] = assignBlock(out[key], value as Record<string, any>);
        } else {
            out[key] = value;
        }
    }
    return out as T;
};

/**
 * Нормализует in-place: вложенные объекты сохраняют identity для Tweakpane
 * bindings и preset transition adapter (GUI_META_RULES §4).
 */
export function normalizeWaterConfigInPlace(config: WaterConfig): WaterConfig {
    const next = normalizeWaterConfig(config);
    const target = config as unknown as Record<string, any>;
    for (const key of Object.keys(target)) {
        if (!(key in next)) delete target[key];
    }
    target.schema_version = next.schema_version;
    target.enabled = next.enabled;
    target.preset = next.preset;
    target.surface = assignBlock(target.surface, next.surface);
    target.waves = assignBlock(target.waves, next.waves);
    target.color = assignBlock(target.color, next.color);
    target.wake = assignBlock(target.wake, next.wake);
    target.cull = assignBlock(target.cull, next.cull);
    target.render = assignBlock(target.render, next.render);
    target.debug = assignBlock(target.debug, next.debug);
    return config;
}

/** Применяет пресет in-place; `custom` только помечает config. Master `enabled` и `debug` не трогает. */
export function applyWaterPreset(config: WaterConfig, name: WaterPresetName): WaterConfig {
    if (name === "custom") {
        config.preset = "custom";
        return config;
    }
    const values = WATER_PRESETS[name]();
    assignBlock(config.surface, values.surface);
    assignBlock(config.waves, values.waves);
    assignBlock(config.color, values.color);
    assignBlock(config.wake, values.wake);
    assignBlock(config.cull, values.cull);
    assignBlock(config.render, values.render);
    config.preset = name;
    return config;
}
