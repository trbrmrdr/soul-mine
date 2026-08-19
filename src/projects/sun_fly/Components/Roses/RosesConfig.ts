/**
 * Roses — самостоятельный owner роз, растущих среди травы.
 *
 * Config хранит только сохраняемые художественные и бюджетные параметры;
 * runtime (пул, spawn, GPU-буферы) живёт в `Roses.ts`, подписи — в
 * `RosesGuiMeta.ts`. Один storage key, один normalize path.
 *
 * Lifecycle grow → hold → die и ring-pool spawn адаптированы из VAT-роз
 * False Earth (Ming-Jyun Hung, MIT — LICENSE.momentchan-false-earth.txt рядом);
 * геометрия розы процедурная, ассеты False Earth не используются.
 */

import { SUN_FLY_STORAGE_KEYS } from "../../RuntimeConfig/SunFlyStorageKeys";

export const ROSES_CONFIG_STORAGE_KEY = SUN_FLY_STORAGE_KEYS.roses;

export type RosesRange = { min: number; max: number };

export const ROSES_PRESET_NAMES = [
    "custom",
    "meadow_roses",
    "dense_bed",
    "night_neon",
    "wild_white",
    "burst_only",
] as const;

export type RosesPresetName = typeof ROSES_PRESET_NAMES[number];

export type RosesLightSource = "manual" | "world";

/** Пул и появление: сколько роз держать вокруг якоря и как их сеять. */
export type RosesSpawnConfig = {
    /** Размер GPU-пула (максимум одновременно живых роз, включая burst). */
    capacity: number;
    /** Постоянный посев вокруг якоря; выключено — только burst через порт/API. */
    ambient_enabled: boolean;
    /** Сколько живых ambient-роз поддерживать. */
    target_count: number;
    /** Кольцо посева вокруг якоря, world units. */
    radius: RosesRange;
    /** Дальше этого радиуса роза начинает увядать досрочно. */
    despawn_radius: number;
    /** Период попыток посева, с. */
    spawn_interval_s: number;
    /** Кандидатов за одну попытку. */
    spawn_batch: number;
    /** Минимальное расстояние между розами, world units. */
    min_spacing: number;
    /** Порог spawn-маски порта мира (0..1): ниже — роза тут не растёт. */
    mask_threshold: number;
    /** Число роз в одном burst (порт/кнопка). */
    burst_count: number;
    /** Радиус burst по умолчанию, world units. */
    burst_radius: number;
};

/**
 * Рост от касания травы: production-контакт травы (Grass energy surface port —
 * позиция, радиус, фактический stamp «закраски») рождает burst роз в закрашенной
 * зоне; дальше розы живут обычным lifecycle grow → hold → die.
 */
export type RosesContactSpawnConfig = {
    enabled: boolean;
    /** touch — burst в точке контакта; wave — вдоль фронта закраски травы (Island Influence). */
    mode: RosesContactSpawnMode;
    /** wave: вероятность розы на клетке фронта (0..1) — плотность волны. */
    wave_chance: number;
    /** wave: минимальная сила фронта (0..1) для посева. */
    wave_min_strength: number;
    /** Минимальный фактический stamp контакта (0..1), при котором рождается burst. */
    pressure_threshold: number;
    /** Радиус burst = радиус контакта × scale (растут только в закрашенной зоне). */
    radius_scale: number;
    /** Роз в одном burst касания. */
    count: number;
    /** Минимальное расстояние между burst-ами вдоль пути контакта, world units. */
    min_distance: number;
    /** Пауза между burst-ами, с. */
    cooldown_s: number;
    /** Доля пула, которую может занять рост от касания (остальное — ambient/burst API). */
    pool_share: number;
};

export type RosesLifecycleConfig = {
    /** Пауза после появления до начала роста, с. */
    delay_s: RosesRange;
    grow_s: RosesRange;
    hold_s: RosesRange;
    die_s: RosesRange;
};

export type RosesShapeConfig = {
    /** Масштаб бутона, лепестков, листьев и толщины стебля (лепесток = 0.5 × size, world units). */
    size: RosesRange;
    /** Высота стебля, world units (не зависит от size). */
    stem_height: RosesRange;
    /** Максимальный угол раскрытия внешних лепестков, градусы. */
    open_deg: number;
    /** Дополнительный наклон лепестков при увядании, градусы. */
    wilt_droop_deg: number;
    /** Изгиб стебля при увядании, 0..1. */
    wilt_bend: number;
};

export type RosesColorConfig = {
    petal_base: string;
    petal_edge: string;
    /** Разброс оттенка лепестков между розами, доля круга. */
    hue_variation: number;
    stem: string;
    leaf: string;
    /** Потемнение/обесцвечивание при увядании, 0..1. */
    wilt_darken: number;
    light_source: RosesLightSource;
    light_azimuth_deg: number;
    light_elevation_deg: number;
    light_color: string;
    /** Направленная half-lambert светотень, 0..1. */
    diffuse: number;
    /** Просвечивание лепестков против света. */
    backlight: number;
    /** Fresnel-сияние контура лепестков (питает Bloom). */
    rim_glow: number;
    rim_power: number;
    glow_color: string;
    /** Бегущая световая волна по лепестку, 0..1. */
    glow_wave: number;
};

export type RosesWindSource = "world" | "local";
export type RosesContactSpawnMode = "touch" | "wave";
/** procedural — наша процедурная роза; false_earth_vat — mesh + VAT-анимация оригинала False Earth. */
export type RosesSource = "procedural" | "false_earth_vat";
export type RosesVatMesh = "auto" | "high" | "low";

/**
 * VAT-розы False Earth: параметры оригинала (Leva «Rose»): масштаб, доворот к
 * герою, качание по полю ветра, толчок героя, цвета стебля, hue-shift, шум.
 */
export type RosesVatConfig = {
    /** Высота полностью раскрытой розы, world units (min..max по seed). */
    size: RosesRange;
    /** LOD: до этой дистанции от камеры — Rose.glb, дальше — RoseLowPoly.glb. */
    lod_distance: number;
    mesh: RosesVatMesh;
    /** Доля доворота цветка к герою в 3 м (оригинал 0.2). */
    look_at: number;
    /** Амплитуда качания верхней части, world units при полной силе поля (оригинал 0.2). */
    sway: number;
    /** local — fbm-поле ветра оригинала (scale/speed/strength); world — сила = нагрузка World Wind. */
    wind_source: RosesWindSource;
    wind_scale: number;
    wind_speed: number;
    wind_strength: number;
    /** Толчок героя: радиус, сила и вертикальная составляющая (оригинал 1 / 2 / -0.3). */
    push_radius: number;
    push_amount: number;
    push_down: number;
    slope_align: boolean;
    green: string;
    green2: string;
    hue_shift: number;
    hue_randomness: number;
    /** Разброс яркости лепестков по seed (оригинал 1 — до белого; 0.35 мягче). */
    value_randomness: number;
    normal_scale: number;
    noise_scale: { x: number; y: number };
    /** Множитель emissive (fresnel + волна) оригинала. */
    emissive: number;
};

export type RosesMotionConfig = {
    wind_enabled: boolean;
    /** world — ветер порта (World Wind); local — собственное качание False Earth по local_* полям. */
    wind_source: RosesWindSource;
    /** Амплитуда качания верхушки, world units при полной скорости ветра. */
    wind_sway: number;
    /** Скорость ветра, при которой качание достигает полной амплитуды. */
    wind_full_speed: number;
    /** Частота качания, Гц. */
    wind_freq: number;
    /** Ветер без провайдера: направление и скорость local-порта. */
    local_direction_deg: number;
    local_speed: number;
    contact_enabled: boolean;
    /** Множитель радиуса контакта порта. */
    contact_radius_scale: number;
    /** Сдвиг верхушки от контакта, world units. */
    contact_push: number;
    /** Приминание по высоте, 0..1. */
    contact_flatten: number;
};

export type RosesConfig = {
    enabled: boolean;
    preset: RosesPresetName;
    source: RosesSource;
    vat: RosesVatConfig;
    spawn: RosesSpawnConfig;
    contact_spawn: RosesContactSpawnConfig;
    lifecycle: RosesLifecycleConfig;
    shape: RosesShapeConfig;
    color: RosesColorConfig;
    motion: RosesMotionConfig;
};

/** Пресет не трогает `source` и `vat`: источник геометрии — отдельный выбор пользователя. */
export type RosesPresetValues = Omit<RosesConfig, "enabled" | "preset" | "source" | "vat">;

type NumberLimits = { min: number; max: number; step: number };

export const ROSES_CAPACITY_MAX = 2048;

export const ROSES_LIMITS = {
    vat: {
        size: { min: 0.05, max: 3, step: 0.01 },
        lod_distance: { min: 0.5, max: 60, step: 0.5 },
        look_at: { min: 0, max: 1, step: 0.01 },
        sway: { min: 0, max: 1, step: 0.005 },
        wind_scale: { min: 0.01, max: 2, step: 0.01 },
        wind_speed: { min: 0, max: 3, step: 0.01 },
        wind_strength: { min: 0, max: 10, step: 0.05 },
        push_radius: { min: 0.1, max: 6, step: 0.05 },
        push_amount: { min: 0, max: 6, step: 0.05 },
        push_down: { min: -2, max: 2, step: 0.05 },
        hue_shift: { min: 0, max: 1, step: 0.005 },
        hue_randomness: { min: 0, max: 0.5, step: 0.005 },
        value_randomness: { min: 0, max: 1, step: 0.01 },
        normal_scale: { min: 0, max: 5, step: 0.05 },
        noise_scale: { min: 0, max: 100, step: 0.5 },
        emissive: { min: 0, max: 3, step: 0.05 },
    },
    spawn: {
        capacity: { min: 8, max: ROSES_CAPACITY_MAX, step: 1 },
        target_count: { min: 0, max: ROSES_CAPACITY_MAX, step: 1 },
        radius: { min: 0, max: 200, step: 0.5 },
        despawn_radius: { min: 1, max: 400, step: 0.5 },
        spawn_interval_s: { min: 0.02, max: 10, step: 0.01 },
        spawn_batch: { min: 1, max: 32, step: 1 },
        min_spacing: { min: 0, max: 10, step: 0.01 },
        mask_threshold: { min: 0, max: 1, step: 0.01 },
        burst_count: { min: 1, max: 512, step: 1 },
        burst_radius: { min: 0.1, max: 50, step: 0.1 },
    },
    contact_spawn: {
        wave_chance: { min: 0, max: 1, step: 0.01 },
        wave_min_strength: { min: 0, max: 1, step: 0.01 },
        pressure_threshold: { min: 0, max: 1, step: 0.01 },
        radius_scale: { min: 0.1, max: 5, step: 0.05 },
        count: { min: 1, max: 128, step: 1 },
        min_distance: { min: 0, max: 20, step: 0.1 },
        cooldown_s: { min: 0, max: 10, step: 0.05 },
        pool_share: { min: 0, max: 1, step: 0.05 },
    },
    lifecycle: {
        delay_s: { min: 0, max: 30, step: 0.05 },
        grow_s: { min: 0.1, max: 60, step: 0.05 },
        hold_s: { min: 0, max: 600, step: 0.5 },
        die_s: { min: 0.1, max: 60, step: 0.05 },
    },
    shape: {
        size: { min: 0.1, max: 4, step: 0.01 },
        stem_height: { min: 0.05, max: 3, step: 0.01 },
        open_deg: { min: 0, max: 110, step: 1 },
        wilt_droop_deg: { min: 0, max: 90, step: 1 },
        wilt_bend: { min: 0, max: 1, step: 0.01 },
    },
    color: {
        hue_variation: { min: 0, max: 0.5, step: 0.005 },
        wilt_darken: { min: 0, max: 1, step: 0.01 },
        light_azimuth_deg: { min: 0, max: 360, step: 1 },
        light_elevation_deg: { min: 0, max: 90, step: 1 },
        diffuse: { min: 0, max: 1, step: 0.01 },
        backlight: { min: 0, max: 2, step: 0.01 },
        rim_glow: { min: 0, max: 2, step: 0.01 },
        rim_power: { min: 0.5, max: 8, step: 0.05 },
        glow_wave: { min: 0, max: 1, step: 0.01 },
    },
    motion: {
        wind_sway: { min: 0, max: 1, step: 0.005 },
        wind_full_speed: { min: 0.05, max: 20, step: 0.05 },
        wind_freq: { min: 0.05, max: 5, step: 0.01 },
        local_direction_deg: { min: 0, max: 360, step: 1 },
        local_speed: { min: 0, max: 20, step: 0.05 },
        contact_radius_scale: { min: 0.1, max: 5, step: 0.05 },
        contact_push: { min: 0, max: 2, step: 0.01 },
        contact_flatten: { min: 0, max: 1, step: 0.01 },
    },
} as const;

const range = (min: number, max: number): RosesRange => ({ min, max });

const meadowRoses = (): RosesPresetValues => ({
    spawn: {
        capacity: 384,
        ambient_enabled: true,
        target_count: 96,
        radius: range(2, 26),
        despawn_radius: 40,
        spawn_interval_s: 0.35,
        spawn_batch: 4,
        min_spacing: 0.9,
        mask_threshold: 0.35,
        burst_count: 48,
        burst_radius: 3,
    },
    contact_spawn: {
        enabled: true,
        mode: "wave",
        wave_chance: 0.12,
        wave_min_strength: 0.15,
        pressure_threshold: 0.25,
        radius_scale: 1.2,
        count: 10,
        min_distance: 1.5,
        cooldown_s: 0.3,
        pool_share: 0.6,
    },
    lifecycle: {
        delay_s: range(0, 1.5),
        grow_s: range(3, 6),
        hold_s: range(20, 45),
        die_s: range(4, 8),
    },
    shape: {
        // size масштабирует бутон/лепестки/листья/толщину стебля (лепесток 0.5 × size);
        // при 0.28..0.4 головка ≈ 14..20 см на стебле 0.5..0.8 — пропорции False Earth.
        size: range(0.28, 0.4),
        stem_height: range(0.5, 0.8),
        open_deg: 70,
        wilt_droop_deg: 40,
        wilt_bend: 0.5,
    },
    color: {
        petal_base: "#8f1030",
        petal_edge: "#ff7aa8",
        hue_variation: 0.05,
        stem: "#2f6a2a",
        leaf: "#3f8f38",
        wilt_darken: 0.55,
        light_source: "world",
        light_azimuth_deg: 135,
        light_elevation_deg: 40,
        light_color: "#fff1d6",
        diffuse: 0.55,
        backlight: 0.35,
        rim_glow: 0.25,
        rim_power: 3,
        glow_color: "#ffb3cf",
        glow_wave: 0.15,
    },
    motion: {
        wind_enabled: true,
        wind_source: "local",
        wind_sway: 0.12,
        wind_full_speed: 2,
        wind_freq: 0.9,
        local_direction_deg: 45,
        local_speed: 0.5,
        contact_enabled: true,
        contact_radius_scale: 1.5,
        contact_push: 0.6,
        contact_flatten: 0.45,
    },
});

export const ROSES_PRESETS: Record<Exclude<RosesPresetName, "custom">, () => RosesPresetValues> = {
    meadow_roses: () => meadowRoses(),
    dense_bed: () => {
        const values = meadowRoses();
        values.spawn = {
            ...values.spawn,
            capacity: 768,
            target_count: 320,
            radius: range(1.5, 20),
            despawn_radius: 32,
            spawn_interval_s: 0.2,
            spawn_batch: 8,
            min_spacing: 0.55,
        };
        values.lifecycle = {
            ...values.lifecycle,
            hold_s: range(40, 90),
        };
        values.shape = { ...values.shape, size: range(0.24, 0.34) };
        return values;
    },
    night_neon: () => {
        const values = meadowRoses();
        values.color = {
            ...values.color,
            petal_base: "#3a0a5c",
            petal_edge: "#ff4de3",
            hue_variation: 0.08,
            stem: "#173a3a",
            leaf: "#1f5a52",
            light_color: "#9fb8ff",
            diffuse: 0.35,
            backlight: 0.5,
            rim_glow: 1.2,
            rim_power: 2.5,
            glow_color: "#63c8ff",
            glow_wave: 0.6,
        };
        values.lifecycle = {
            ...values.lifecycle,
            grow_s: range(2, 4),
            hold_s: range(15, 30),
        };
        return values;
    },
    wild_white: () => {
        const values = meadowRoses();
        values.spawn = { ...values.spawn, target_count: 60, radius: range(3, 30), min_spacing: 1.4 };
        values.shape = {
            ...values.shape,
            size: range(0.32, 0.5),
            stem_height: range(0.55, 1.0),
            open_deg: 85,
        };
        values.color = {
            ...values.color,
            petal_base: "#d9c9a8",
            petal_edge: "#fffaf0",
            hue_variation: 0.02,
            backlight: 0.6,
            rim_glow: 0.15,
            glow_color: "#fff3d0",
            glow_wave: 0.05,
        };
        return values;
    },
    burst_only: () => {
        const values = meadowRoses();
        values.spawn = {
            ...values.spawn,
            ambient_enabled: false,
            target_count: 0,
            burst_count: 96,
            burst_radius: 4,
        };
        values.lifecycle = {
            ...values.lifecycle,
            delay_s: range(0, 0.8),
            grow_s: range(1.5, 3),
            hold_s: range(8, 16),
            die_s: range(3, 6),
        };
        return values;
    },
};

export const ROSES_DEFAULT_PRESET: RosesPresetName = "meadow_roses";

export function createRosesVatDefaults(): RosesVatConfig {
    return {
        size: range(0.32, 0.55),
        lod_distance: 5,
        mesh: "auto",
        look_at: 0.2,
        sway: 0.2,
        wind_source: "local",
        wind_scale: 0.1,
        wind_speed: 0.35,
        wind_strength: 4.5,
        push_radius: 1,
        push_amount: 2,
        push_down: -0.3,
        slope_align: true,
        green: "#325825",
        green2: "#699555",
        // Значения Leva оригинала: hueShift 0.5 (текстура розовая → голубовато-белые
        // «инопланетные» розы False Earth), valueShift до +1. hue_shift 0 — цвет текстуры.
        hue_shift: 0.5,
        hue_randomness: 0.1,
        value_randomness: 1,
        normal_scale: 5,
        noise_scale: { x: 1, y: 100 },
        emissive: 1,
    };
}

export function createRosesConfigDefaults(): RosesConfig {
    return {
        // По умолчанию система выключена: розы включает пользователь/пресет мира.
        enabled: false,
        preset: ROSES_DEFAULT_PRESET,
        // Тест оригинала: по умолчанию VAT-розы False Earth.
        source: "false_earth_vat",
        vat: createRosesVatDefaults(),
        ...ROSES_PRESETS.meadow_roses(),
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

const normalizeRange = (value: unknown, fallback: RosesRange, limits: NumberLimits): RosesRange => {
    const raw = asRecord(value);
    const min = clampNumber(raw.min, fallback.min, limits);
    const max = clampNumber(raw.max, fallback.max, limits);
    return min <= max ? { min, max } : { min: max, max: min };
};

const normalizeHex = (value: unknown, fallback: string) => (
    typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value.trim()) ? value.trim() : fallback
);

const normalizeBoolean = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback);

export function normalizeRosesPresetName(value: unknown): RosesPresetName {
    return typeof value === "string" && (ROSES_PRESET_NAMES as readonly string[]).includes(value)
        ? value as RosesPresetName
        : "custom";
}

/** Возвращает новый нормализованный объект (identity вложенных объектов не сохраняет). */
export function normalizeRosesConfig(input: unknown): RosesConfig {
    const D = createRosesConfigDefaults();
    const L = ROSES_LIMITS;
    const raw = asRecord(input);
    const spawnRaw = asRecord(raw.spawn);
    const vatRaw = asRecord(raw.vat);
    const vatNoise = asRecord(vatRaw.noise_scale);
    const contactRaw = asRecord(raw.contact_spawn);
    const lifeRaw = asRecord(raw.lifecycle);
    const shapeRaw = asRecord(raw.shape);
    const colorRaw = asRecord(raw.color);
    const motionRaw = asRecord(raw.motion);
    const capacity = clampInt(spawnRaw.capacity, D.spawn.capacity, L.spawn.capacity);
    return {
        enabled: normalizeBoolean(raw.enabled, D.enabled),
        preset: raw.preset === undefined ? D.preset : normalizeRosesPresetName(raw.preset),
        source: raw.source === "procedural" ? "procedural" : (raw.source === "false_earth_vat" ? "false_earth_vat" : D.source),
        vat: {
            size: normalizeRange(vatRaw.size, D.vat.size, L.vat.size),
            lod_distance: clampNumber(vatRaw.lod_distance, D.vat.lod_distance, L.vat.lod_distance),
            mesh: vatRaw.mesh === "high" ? "high" : (vatRaw.mesh === "low" ? "low" : "auto"),
            look_at: clampNumber(vatRaw.look_at, D.vat.look_at, L.vat.look_at),
            sway: clampNumber(vatRaw.sway, D.vat.sway, L.vat.sway),
            wind_source: vatRaw.wind_source === "world" ? "world" : (vatRaw.wind_source === "local" ? "local" : D.vat.wind_source),
            wind_scale: clampNumber(vatRaw.wind_scale, D.vat.wind_scale, L.vat.wind_scale),
            wind_speed: clampNumber(vatRaw.wind_speed, D.vat.wind_speed, L.vat.wind_speed),
            wind_strength: clampNumber(vatRaw.wind_strength, D.vat.wind_strength, L.vat.wind_strength),
            push_radius: clampNumber(vatRaw.push_radius, D.vat.push_radius, L.vat.push_radius),
            push_amount: clampNumber(vatRaw.push_amount, D.vat.push_amount, L.vat.push_amount),
            push_down: clampNumber(vatRaw.push_down, D.vat.push_down, L.vat.push_down),
            slope_align: normalizeBoolean(vatRaw.slope_align, D.vat.slope_align),
            green: normalizeHex(vatRaw.green, D.vat.green),
            green2: normalizeHex(vatRaw.green2, D.vat.green2),
            hue_shift: clampNumber(vatRaw.hue_shift, D.vat.hue_shift, L.vat.hue_shift),
            hue_randomness: clampNumber(vatRaw.hue_randomness, D.vat.hue_randomness, L.vat.hue_randomness),
            value_randomness: clampNumber(vatRaw.value_randomness, D.vat.value_randomness, L.vat.value_randomness),
            normal_scale: clampNumber(vatRaw.normal_scale, D.vat.normal_scale, L.vat.normal_scale),
            noise_scale: {
                x: clampNumber(vatNoise.x, D.vat.noise_scale.x, L.vat.noise_scale),
                y: clampNumber(vatNoise.y, D.vat.noise_scale.y, L.vat.noise_scale),
            },
            emissive: clampNumber(vatRaw.emissive, D.vat.emissive, L.vat.emissive),
        },
        spawn: {
            capacity,
            ambient_enabled: normalizeBoolean(spawnRaw.ambient_enabled, D.spawn.ambient_enabled),
            target_count: Math.min(capacity, clampInt(spawnRaw.target_count, D.spawn.target_count, L.spawn.target_count)),
            radius: normalizeRange(spawnRaw.radius, D.spawn.radius, L.spawn.radius),
            despawn_radius: clampNumber(spawnRaw.despawn_radius, D.spawn.despawn_radius, L.spawn.despawn_radius),
            spawn_interval_s: clampNumber(spawnRaw.spawn_interval_s, D.spawn.spawn_interval_s, L.spawn.spawn_interval_s),
            spawn_batch: clampInt(spawnRaw.spawn_batch, D.spawn.spawn_batch, L.spawn.spawn_batch),
            min_spacing: clampNumber(spawnRaw.min_spacing, D.spawn.min_spacing, L.spawn.min_spacing),
            mask_threshold: clampNumber(spawnRaw.mask_threshold, D.spawn.mask_threshold, L.spawn.mask_threshold),
            burst_count: clampInt(spawnRaw.burst_count, D.spawn.burst_count, L.spawn.burst_count),
            burst_radius: clampNumber(spawnRaw.burst_radius, D.spawn.burst_radius, L.spawn.burst_radius),
        },
        contact_spawn: {
            enabled: normalizeBoolean(contactRaw.enabled, D.contact_spawn.enabled),
            mode: contactRaw.mode === "touch" ? "touch" : (contactRaw.mode === "wave" ? "wave" : D.contact_spawn.mode),
            wave_chance: clampNumber(contactRaw.wave_chance, D.contact_spawn.wave_chance, L.contact_spawn.wave_chance),
            wave_min_strength: clampNumber(contactRaw.wave_min_strength, D.contact_spawn.wave_min_strength, L.contact_spawn.wave_min_strength),
            pressure_threshold: clampNumber(contactRaw.pressure_threshold, D.contact_spawn.pressure_threshold, L.contact_spawn.pressure_threshold),
            radius_scale: clampNumber(contactRaw.radius_scale, D.contact_spawn.radius_scale, L.contact_spawn.radius_scale),
            count: clampInt(contactRaw.count, D.contact_spawn.count, L.contact_spawn.count),
            min_distance: clampNumber(contactRaw.min_distance, D.contact_spawn.min_distance, L.contact_spawn.min_distance),
            cooldown_s: clampNumber(contactRaw.cooldown_s, D.contact_spawn.cooldown_s, L.contact_spawn.cooldown_s),
            pool_share: clampNumber(contactRaw.pool_share, D.contact_spawn.pool_share, L.contact_spawn.pool_share),
        },
        lifecycle: {
            delay_s: normalizeRange(lifeRaw.delay_s, D.lifecycle.delay_s, L.lifecycle.delay_s),
            grow_s: normalizeRange(lifeRaw.grow_s, D.lifecycle.grow_s, L.lifecycle.grow_s),
            hold_s: normalizeRange(lifeRaw.hold_s, D.lifecycle.hold_s, L.lifecycle.hold_s),
            die_s: normalizeRange(lifeRaw.die_s, D.lifecycle.die_s, L.lifecycle.die_s),
        },
        shape: {
            size: normalizeRange(shapeRaw.size, D.shape.size, L.shape.size),
            stem_height: normalizeRange(shapeRaw.stem_height, D.shape.stem_height, L.shape.stem_height),
            open_deg: clampNumber(shapeRaw.open_deg, D.shape.open_deg, L.shape.open_deg),
            wilt_droop_deg: clampNumber(shapeRaw.wilt_droop_deg, D.shape.wilt_droop_deg, L.shape.wilt_droop_deg),
            wilt_bend: clampNumber(shapeRaw.wilt_bend, D.shape.wilt_bend, L.shape.wilt_bend),
        },
        color: {
            petal_base: normalizeHex(colorRaw.petal_base, D.color.petal_base),
            petal_edge: normalizeHex(colorRaw.petal_edge, D.color.petal_edge),
            hue_variation: clampNumber(colorRaw.hue_variation, D.color.hue_variation, L.color.hue_variation),
            stem: normalizeHex(colorRaw.stem, D.color.stem),
            leaf: normalizeHex(colorRaw.leaf, D.color.leaf),
            wilt_darken: clampNumber(colorRaw.wilt_darken, D.color.wilt_darken, L.color.wilt_darken),
            light_source: colorRaw.light_source === "manual" ? "manual" : "world",
            light_azimuth_deg: clampNumber(colorRaw.light_azimuth_deg, D.color.light_azimuth_deg, L.color.light_azimuth_deg),
            light_elevation_deg: clampNumber(colorRaw.light_elevation_deg, D.color.light_elevation_deg, L.color.light_elevation_deg),
            light_color: normalizeHex(colorRaw.light_color, D.color.light_color),
            diffuse: clampNumber(colorRaw.diffuse, D.color.diffuse, L.color.diffuse),
            backlight: clampNumber(colorRaw.backlight, D.color.backlight, L.color.backlight),
            rim_glow: clampNumber(colorRaw.rim_glow, D.color.rim_glow, L.color.rim_glow),
            rim_power: clampNumber(colorRaw.rim_power, D.color.rim_power, L.color.rim_power),
            glow_color: normalizeHex(colorRaw.glow_color, D.color.glow_color),
            glow_wave: clampNumber(colorRaw.glow_wave, D.color.glow_wave, L.color.glow_wave),
        },
        motion: {
            wind_enabled: normalizeBoolean(motionRaw.wind_enabled, D.motion.wind_enabled),
            wind_source: motionRaw.wind_source === "world" ? "world" : (motionRaw.wind_source === "local" ? "local" : D.motion.wind_source),
            wind_sway: clampNumber(motionRaw.wind_sway, D.motion.wind_sway, L.motion.wind_sway),
            wind_full_speed: clampNumber(motionRaw.wind_full_speed, D.motion.wind_full_speed, L.motion.wind_full_speed),
            wind_freq: clampNumber(motionRaw.wind_freq, D.motion.wind_freq, L.motion.wind_freq),
            local_direction_deg: clampNumber(motionRaw.local_direction_deg, D.motion.local_direction_deg, L.motion.local_direction_deg),
            local_speed: clampNumber(motionRaw.local_speed, D.motion.local_speed, L.motion.local_speed),
            contact_enabled: normalizeBoolean(motionRaw.contact_enabled, D.motion.contact_enabled),
            contact_radius_scale: clampNumber(motionRaw.contact_radius_scale, D.motion.contact_radius_scale, L.motion.contact_radius_scale),
            contact_push: clampNumber(motionRaw.contact_push, D.motion.contact_push, L.motion.contact_push),
            contact_flatten: clampNumber(motionRaw.contact_flatten, D.motion.contact_flatten, L.motion.contact_flatten),
        },
    };
}

const assignRange = (target: unknown, next: RosesRange): RosesRange => {
    const out = target && typeof target === "object" ? target as RosesRange : { min: 0, max: 0 };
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
            out[key] = assignRange(out[key], value as RosesRange);
        } else if (value && typeof value === "object") {
            // Вложенный объект (например, noise_scale {x,y}): identity сохраняется для bindings.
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
export function normalizeRosesConfigInPlace(config: RosesConfig): RosesConfig {
    const next = normalizeRosesConfig(config);
    const target = config as unknown as Record<string, any>;
    for (const key of Object.keys(target)) {
        if (!(key in next)) delete target[key];
    }
    target.enabled = next.enabled;
    target.preset = next.preset;
    target.source = next.source;
    target.vat = assignBlock(target.vat, next.vat);
    target.spawn = assignBlock(target.spawn, next.spawn);
    target.contact_spawn = assignBlock(target.contact_spawn, next.contact_spawn);
    target.lifecycle = assignBlock(target.lifecycle, next.lifecycle);
    target.shape = assignBlock(target.shape, next.shape);
    target.color = assignBlock(target.color, next.color);
    target.motion = assignBlock(target.motion, next.motion);
    return config;
}

/** Применяет пресет in-place; `custom` только помечает config. Master `enabled` не трогает. */
export function applyRosesPreset(config: RosesConfig, name: RosesPresetName): RosesConfig {
    if (name === "custom") {
        config.preset = "custom";
        return config;
    }
    const values = ROSES_PRESETS[name]();
    assignBlock(config.spawn, values.spawn);
    assignBlock(config.contact_spawn, values.contact_spawn);
    assignBlock(config.lifecycle, values.lifecycle);
    assignBlock(config.shape, values.shape);
    assignBlock(config.color, values.color);
    assignBlock(config.motion, values.motion);
    config.preset = name;
    return config;
}
