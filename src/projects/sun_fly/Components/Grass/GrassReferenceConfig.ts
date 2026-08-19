/**
 * Grass Reference Layer — самостоятельный эталонный слой «трава как в
 * r3f-procedural-grass» (Ming-Jyun Hung, MIT — LICENSE.momentchan-r3f-procedural-grass.txt).
 * Живёт рядом с production-травой как отдельный owner (свой storage key, своя
 * папка с ⏻, свой update): Grass ⏻ и Reference ⏻ независимы, поэтому можно
 * смотреть эталон вместо нашей травы. Кольца near/mid/far задают радиус,
 * плотность (травинок/м²) и число сегментов травинки — аналог наших N/M/F.
 * Config сохраняется под `grass_reference_config`.
 */

import { SUN_FLY_STORAGE_KEYS } from "../../RuntimeConfig/SunFlyStorageKeys";

export const GRASS_REFERENCE_CONFIG_STORAGE_KEY = SUN_FLY_STORAGE_KEYS.grassReference;

export type GrassReferenceRange = { min: number; max: number };
export type GrassReferenceVec3 = { x: number; y: number; z: number };
export type GrassReferenceLightSource = "manual" | "world";
/** scene — MeshStandardMaterial и лампы сцены; own — собственное освещение шейдера (как HDR + DirectionalLight оригинала). */
export type GrassReferenceLightingMode = "scene" | "own" | "fe_env";
export type GrassReferenceRingId = "near" | "mid" | "far";
export type GrassReferenceDistanceFrom = "camera" | "anchor";
export const GRASS_REFERENCE_RING_IDS: readonly GrassReferenceRingId[] = ["near", "mid", "far"];

export const GRASS_REFERENCE_PRESET_NAMES = [
    "custom",
    "false_earth",
    "r3f_default",
    "three_rings",
    "dense_low",
    "tall_sparse",
    "night_soft",
] as const;
export type GrassReferencePresetName = typeof GRASS_REFERENCE_PRESET_NAMES[number];

/** Кольцо N/M/F: радиус внешней границы, плотность и детализация травинки. */
export type GrassReferenceRingConfig = {
    enabled: boolean;
    /** Внешний радиус кольца от якоря, world units; внутренний = радиус предыдущего кольца. */
    radius: number;
    /** Травинок на м² (шаг сетки = 1/√density). */
    density: number;
    /** Сегментов травинки по высоте (rebuild геометрии кольца). */
    segments: number;
};

export type GrassReferenceConfig = {
    enabled: boolean;
    preset: GrassReferencePresetName;
    /** Смещение слоя относительно якоря (world units): x/z — рядом, y — выше/ниже рельефа. */
    offset: GrassReferenceVec3;
    /** Слой следует за якорем с snap-шагом сетки кольца, чтобы узор не полз. */
    follow_anchor: boolean;
    slope_align: boolean;
    rings: Record<GrassReferenceRingId, GrassReferenceRingConfig>;
    /** Ширина растворения на границах колец, world units. */
    ring_fade: number;
    shape: {
        height: GrassReferenceRange;
        width: GrassReferenceRange;
        bend: GrassReferenceRange;
        randomness: GrassReferenceVec3;
        base_width: number;
        tip_thin: number;
        thickness: number;
    };
    clump: {
        size: number;
        radius: number;
        type_trend_scale: number;
        center_yaw: number;
        blade_yaw: number;
        clump_yaw: number;
    };
    color: {
        tip: string;
        base: string;
        blade_seed_range: GrassReferenceRange;
        clump_internal_range: GrassReferenceRange;
        clump_seed_range: GrassReferenceRange;
        ao_power: number;
        ground: string;
        noise_freq: { x: number; y: number };
        noise_remap: GrassReferenceRange;
        dist_fade: GrassReferenceRange;
    };
    normal: {
        mid_soft: number;
        rim_pos: number;
        rim_soft: number;
        clump_normal_dist: GrassReferenceRange;
    };
    lighting: {
        mode: GrassReferenceLightingMode;
        light_source: GrassReferenceLightSource;
        light_azimuth_deg: number;
        light_elevation_deg: number;
        light_color: string;
        back_light: number;
        /** own: цвет неба и земли hemisphere-подсветки, её сила, сила солнца, блик. */
        own_sky: string;
        own_ground: string;
        own_ambient: number;
        own_sun: number;
        own_specular: number;
        own_shininess: number;
        roughness: number;
        metalness: number;
        env_map_intensity: number;
        emissive: string;
    };
    /** Изгиб травинок от актёра (герой): как космонавт в оригинале. */
    contact: {
        enabled: boolean;
        radius_scale: number;
        push: number;
        flatten: number;
    };
    /**
     * Impact-волны False Earth (там — удары лучей): расходящееся кольцо толкает
     * травинки и зажигает кончики (emissive × crackle). У нас источник — касание героя
     * (порог по силе контакта, cooldown, минимальный сдвиг) и кнопка в GUI.
     */
    impact: {
        enabled: boolean;
        from_contact: boolean;
        contact_threshold: number;
        cooldown_s: number;
        min_distance: number;
        radius: number;
        lifetime_s: number;
        push: number;
        glow: number;
        glow_color: string;
    };
    wind: {
        follow_grass_wind: boolean;
        direction_deg: number;
        speed: number;
        strength: number;
        scale: number;
        facing: number;
        sway_freq: GrassReferenceRange;
        sway_strength: number;
        distance: GrassReferenceRange;
    };
    performance: {
        lod: GrassReferenceRange;
        cull: GrassReferenceRange;
        compensation: number;
        /** От чего считать дистанции cull/растворения/ветра: camera (оригинал) или anchor (герой). */
        distance_from: GrassReferenceDistanceFrom;
    };
};

export type GrassReferencePresetValues = Omit<GrassReferenceConfig, "enabled" | "preset" | "offset" | "follow_anchor">;

type NumberLimits = { min: number; max: number; step: number };

/** Сетка одного кольца не больше 512×512 травинок (262 144), иначе плотность режется. */
export const GRASS_REFERENCE_MAX_RING_GRID = 512;

export const GRASS_REFERENCE_LIMITS = {
    offset: { min: -60, max: 60, step: 0.1 },
    ring: {
        radius: { min: 1, max: 200, step: 0.5 },
        density: { min: 0.25, max: 200, step: 0.25 },
        segments: { min: 2, max: 16, step: 1 },
    },
    ring_fade: { min: 0, max: 10, step: 0.1 },
    shape: {
        height: { min: 0.05, max: 3, step: 0.01 },
        width: { min: 0.002, max: 0.3, step: 0.001 },
        bend: { min: 0, max: 1.5, step: 0.01 },
        randomness: { min: 0, max: 1, step: 0.01 },
        base_width: { min: 0, max: 1, step: 0.01 },
        tip_thin: { min: 0, max: 2, step: 0.01 },
        thickness: { min: 0, max: 0.1, step: 0.001 },
    },
    clump: {
        size: { min: 0.1, max: 5, step: 0.05 },
        radius: { min: 0.3, max: 2, step: 0.05 },
        type_trend_scale: { min: 0.01, max: 1, step: 0.01 },
        center_yaw: { min: 0, max: 3, step: 0.05 },
        blade_yaw: { min: 0, max: 3, step: 0.05 },
        clump_yaw: { min: 0, max: 2, step: 0.05 },
    },
    color: {
        seed_range: { min: 0.5, max: 1.5, step: 0.01 },
        ao_power: { min: 0.1, max: 20, step: 0.1 },
        noise_freq: { min: 0.1, max: 20, step: 0.1 },
        noise_remap: { min: 0, max: 1.5, step: 0.01 },
        dist_fade: { min: 0, max: 300, step: 0.5 },
    },
    normal: {
        mid_soft: { min: 0.001, max: 1, step: 0.005 },
        rim_pos: { min: 0, max: 0.5, step: 0.005 },
        rim_soft: { min: 0.001, max: 0.3, step: 0.001 },
        clump_normal_dist: { min: 0, max: 300, step: 0.5 },
    },
    lighting: {
        light_azimuth_deg: { min: 0, max: 360, step: 1 },
        light_elevation_deg: { min: 0, max: 90, step: 1 },
        back_light: { min: 0, max: 2, step: 0.05 },
        own_ambient: { min: 0, max: 3, step: 0.01 },
        own_sun: { min: 0, max: 4, step: 0.01 },
        own_specular: { min: 0, max: 2, step: 0.01 },
        own_shininess: { min: 1, max: 128, step: 1 },
        roughness: { min: 0, max: 1, step: 0.01 },
        metalness: { min: 0, max: 1, step: 0.01 },
        env_map_intensity: { min: 0, max: 3, step: 0.05 },
    },
    contact: {
        radius_scale: { min: 0.1, max: 6, step: 0.05 },
        push: { min: 0, max: 2, step: 0.01 },
        flatten: { min: 0, max: 1, step: 0.01 },
    },
    impact: {
        contact_threshold: { min: 0, max: 1, step: 0.01 },
        cooldown_s: { min: 0.05, max: 10, step: 0.05 },
        min_distance: { min: 0, max: 20, step: 0.1 },
        radius: { min: 0.5, max: 60, step: 0.5 },
        lifetime_s: { min: 0.2, max: 20, step: 0.1 },
        push: { min: 0, max: 3, step: 0.01 },
        glow: { min: 0, max: 20, step: 0.1 },
    },
    wind: {
        direction_deg: { min: 0, max: 360, step: 1 },
        speed: { min: 0, max: 3, step: 0.01 },
        strength: { min: 0, max: 2, step: 0.01 },
        scale: { min: 0.01, max: 2, step: 0.01 },
        facing: { min: 0, max: 1, step: 0.01 },
        sway_freq: { min: 0.1, max: 10, step: 0.1 },
        sway_strength: { min: 0, max: 0.5, step: 0.001 },
        distance: { min: 0, max: 300, step: 1 },
    },
    performance: {
        lod: { min: 0, max: 300, step: 0.5 },
        cull: { min: 0, max: 400, step: 1 },
        compensation: { min: 1, max: 3, step: 0.05 },
    },
} as const;

const range = (min: number, max: number): GrassReferenceRange => ({ min, max });
const ring = (enabled: boolean, radius: number, density: number, segments: number): GrassReferenceRingConfig => (
    { enabled, radius, density, segments }
);

/** Leva-дефолты Grass.tsx оригинала: один патч 20×20 м, 128² травинок (41/м²). */
const r3fDefault = (): GrassReferencePresetValues => ({
    slope_align: true,
    rings: {
        near: ring(true, 10, 41, 14),
        mid: ring(false, 25, 12, 8),
        far: ring(false, 60, 3, 4),
    },
    ring_fade: 1.5,
    shape: {
        height: range(0.4, 0.8),
        width: range(0.01, 0.05),
        bend: range(0.2, 0.6),
        randomness: { x: 0.3, y: 0.3, z: 0.2 },
        base_width: 0.35,
        tip_thin: 0.9,
        thickness: 0.02,
    },
    clump: {
        size: 0.8,
        radius: 1.5,
        type_trend_scale: 0.1,
        center_yaw: 1,
        blade_yaw: 1.2,
        clump_yaw: 0.5,
    },
    color: {
        tip: "#3e8d2f",
        base: "#000000",
        blade_seed_range: range(0.95, 1.03),
        clump_internal_range: range(0.95, 1.05),
        clump_seed_range: range(0.9, 1.1),
        ao_power: 5,
        ground: "#1a3310",
        noise_freq: { x: 5, y: 10 },
        noise_remap: range(0.7, 1),
        dist_fade: range(6, 14),
    },
    normal: {
        mid_soft: 0.25,
        rim_pos: 0.42,
        rim_soft: 0.03,
        clump_normal_dist: range(4, 12),
    },
    lighting: {
        mode: "own",
        light_source: "manual",
        light_azimuth_deg: 135,
        light_elevation_deg: 40,
        light_color: "#ffffff",
        back_light: 0.2,
        own_sky: "#8fb7ff",
        own_ground: "#2a3a1a",
        own_ambient: 0.9,
        own_sun: 1.2,
        own_specular: 0.35,
        own_shininess: 24,
        roughness: 0.3,
        metalness: 0.5,
        env_map_intensity: 0.5,
        emissive: "#000000",
    },
    contact: {
        enabled: true,
        radius_scale: 1.5,
        push: 0.5,
        flatten: 0.4,
    },
    impact: {
        enabled: true,
        from_contact: true,
        contact_threshold: 0.6,
        cooldown_s: 0.6,
        min_distance: 2,
        radius: 8,
        lifetime_s: 3,
        push: 0.7,
        glow: 5,
        glow_color: "#61ffef",
    },
    wind: {
        follow_grass_wind: true,
        direction_deg: 0,
        speed: 0.6,
        strength: 0.35,
        scale: 0.25,
        facing: 0.6,
        sway_freq: range(0.4, 1.5),
        sway_strength: 0.1,
        distance: range(10, 30),
    },
    performance: {
        lod: range(5, 15),
        cull: range(15, 30),
        compensation: 1.5,
        distance_from: "anchor",
    },
});

/** Три кольца по образцу наших N/M/F: дальние дистанции, растворение и cull отодвинуты. */
const threeRings = (): GrassReferencePresetValues => {
    const v = r3fDefault();
    v.rings.near = ring(true, 12.5, 60, 14);
    v.rings.mid = ring(true, 25, 20, 8);
    v.rings.far = ring(true, 60, 4, 4);
    v.color.dist_fade = range(20, 60);
    v.normal.clump_normal_dist = range(6, 25);
    v.wind.distance = range(30, 90);
    v.performance.lod = range(10, 35);
    v.performance.cull = range(45, 90);
    return v;
};

/** Leva-дефолты False Earth (grassControls.ts): 1024² травинок на 80 м (164/м²), LOD 15/5/2 сегментов до 5/20 м. */
const falseEarth = (): GrassReferencePresetValues => {
    const v = r3fDefault();
    v.rings.near = ring(true, 5, 164, 15);
    v.rings.mid = ring(true, 20, 164, 5);
    v.rings.far = ring(true, 40, 60, 2);
    v.ring_fade = 1.5;
    v.shape.thickness = 0.1;
    v.clump.size = 1.5;
    v.clump.center_yaw = 0.1;
    v.clump.blade_yaw = 1.2;
    v.clump.clump_yaw = 2.7;
    v.color.tip = "#2e698c";
    v.color.base = "#000000";
    v.color.dist_fade = range(20, 60);
    v.normal.clump_normal_dist = range(6, 25);
    v.lighting.mode = "fe_env";
    v.lighting.roughness = 0.35;
    v.lighting.metalness = 0.5;
    v.lighting.env_map_intensity = 0.5;
    v.lighting.emissive = "#000000";
    v.contact.radius_scale = 1.4;
    v.contact.push = 0.4;
    v.contact.flatten = 0.05;
    v.impact.enabled = true;
    v.wind.speed = 0.35;
    v.wind.strength = 4.5;
    v.wind.scale = 0.1;
    v.wind.facing = 1;
    v.wind.sway_freq = range(0.4, 1.5);
    v.wind.sway_strength = 0.01;
    v.wind.distance = range(50, 100);
    v.performance.lod = range(20, 40);
    v.performance.cull = range(60, 90);
    v.performance.compensation = 1;
    return v;
};

export const GRASS_REFERENCE_PRESETS: Record<Exclude<GrassReferencePresetName, "custom">, () => GrassReferencePresetValues> = {
    false_earth: () => falseEarth(),
    r3f_default: () => r3fDefault(),
    three_rings: () => threeRings(),
    dense_low: () => {
        const v = r3fDefault();
        v.rings.near = ring(true, 8, 100, 12);
        v.shape.height = range(0.25, 0.5);
        v.shape.width = range(0.012, 0.045);
        v.clump.size = 0.6;
        v.color.tip = "#5aa63a";
        v.color.base = "#102608";
        return v;
    },
    tall_sparse: () => {
        const v = r3fDefault();
        v.rings.near = ring(true, 12, 25, 14);
        v.shape.height = range(0.7, 1.4);
        v.shape.width = range(0.015, 0.06);
        v.shape.bend = range(0.3, 0.9);
        v.clump.size = 1.2;
        v.clump.radius = 1.2;
        v.wind.strength = 0.5;
        v.wind.sway_strength = 0.14;
        return v;
    },
    night_soft: () => {
        const v = r3fDefault();
        v.color.tip = "#2e698c";
        v.color.base = "#050a12";
        v.color.ground = "#0a1420";
        v.lighting.light_color = "#9fb8ff";
        v.lighting.own_sky = "#3a4f8a";
        v.lighting.own_ground = "#0a1420";
        v.lighting.own_ambient = 0.7;
        v.lighting.own_sun = 0.8;
        v.lighting.back_light = 0.5;
        v.lighting.roughness = 0.45;
        v.lighting.metalness = 0.2;
        v.lighting.emissive = "#08182a";
        return v;
    },
};

export const GRASS_REFERENCE_DEFAULT_PRESET: GrassReferencePresetName = "false_earth";

export function createGrassReferenceDefaults(): GrassReferenceConfig {
    return {
        // Эталон выключен по умолчанию: это слой для сравнения, не production.
        enabled: false,
        preset: GRASS_REFERENCE_DEFAULT_PRESET,
        offset: { x: 0, y: 0, z: 0 },
        follow_anchor: true,
        ...GRASS_REFERENCE_PRESETS.false_earth(),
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

const normalizeRange = (value: unknown, fallback: GrassReferenceRange, limits: NumberLimits): GrassReferenceRange => {
    const raw = asRecord(value);
    const min = clampNumber(raw.min, fallback.min, limits);
    const max = clampNumber(raw.max, fallback.max, limits);
    return min <= max ? { min, max } : { min: max, max: min };
};

const normalizeVec3 = (value: unknown, fallback: GrassReferenceVec3, limits: NumberLimits): GrassReferenceVec3 => {
    const raw = asRecord(value);
    return {
        x: clampNumber(raw.x, fallback.x, limits),
        y: clampNumber(raw.y, fallback.y, limits),
        z: clampNumber(raw.z, fallback.z, limits),
    };
};

const normalizeHex = (value: unknown, fallback: string) => (
    typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value.trim()) ? value.trim() : fallback
);

const normalizeBoolean = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback);

const normalizeRing = (value: unknown, fallback: GrassReferenceRingConfig): GrassReferenceRingConfig => {
    const raw = asRecord(value);
    const L = GRASS_REFERENCE_LIMITS.ring;
    return {
        enabled: normalizeBoolean(raw.enabled, fallback.enabled),
        radius: clampNumber(raw.radius, fallback.radius, L.radius),
        density: clampNumber(raw.density, fallback.density, L.density),
        segments: Math.round(clampNumber(raw.segments, fallback.segments, L.segments)),
    };
};

export function normalizeGrassReferencePresetName(value: unknown): GrassReferencePresetName {
    return typeof value === "string" && (GRASS_REFERENCE_PRESET_NAMES as readonly string[]).includes(value)
        ? value as GrassReferencePresetName
        : "custom";
}

export function normalizeGrassReferenceConfig(input: unknown): GrassReferenceConfig {
    const D = createGrassReferenceDefaults();
    const L = GRASS_REFERENCE_LIMITS;
    const raw = asRecord(input);
    const rings = asRecord(raw.rings);
    const shape = asRecord(raw.shape);
    const clump = asRecord(raw.clump);
    const color = asRecord(raw.color);
    const normal = asRecord(raw.normal);
    const lighting = asRecord(raw.lighting);
    const contact = asRecord(raw.contact);
    const impact = asRecord(raw.impact);
    const wind = asRecord(raw.wind);
    const performance = asRecord(raw.performance);
    const noiseFreq = asRecord(color.noise_freq);
    const near = normalizeRing(rings.near, D.rings.near);
    const mid = normalizeRing(rings.mid, D.rings.mid);
    const far = normalizeRing(rings.far, D.rings.far);
    // Кольца вложены: радиусы не убывают.
    mid.radius = Math.max(mid.radius, near.radius);
    far.radius = Math.max(far.radius, mid.radius);
    return {
        enabled: normalizeBoolean(raw.enabled, D.enabled),
        preset: raw.preset === undefined ? D.preset : normalizeGrassReferencePresetName(raw.preset),
        offset: normalizeVec3(raw.offset, D.offset, L.offset),
        follow_anchor: normalizeBoolean(raw.follow_anchor, D.follow_anchor),
        slope_align: normalizeBoolean(raw.slope_align, D.slope_align),
        rings: { near, mid, far },
        ring_fade: clampNumber(raw.ring_fade, D.ring_fade, L.ring_fade),
        shape: {
            height: normalizeRange(shape.height, D.shape.height, L.shape.height),
            width: normalizeRange(shape.width, D.shape.width, L.shape.width),
            bend: normalizeRange(shape.bend, D.shape.bend, L.shape.bend),
            randomness: normalizeVec3(shape.randomness, D.shape.randomness, L.shape.randomness),
            base_width: clampNumber(shape.base_width, D.shape.base_width, L.shape.base_width),
            tip_thin: clampNumber(shape.tip_thin, D.shape.tip_thin, L.shape.tip_thin),
            thickness: clampNumber(shape.thickness, D.shape.thickness, L.shape.thickness),
        },
        clump: {
            size: clampNumber(clump.size, D.clump.size, L.clump.size),
            radius: clampNumber(clump.radius, D.clump.radius, L.clump.radius),
            type_trend_scale: clampNumber(clump.type_trend_scale, D.clump.type_trend_scale, L.clump.type_trend_scale),
            center_yaw: clampNumber(clump.center_yaw, D.clump.center_yaw, L.clump.center_yaw),
            blade_yaw: clampNumber(clump.blade_yaw, D.clump.blade_yaw, L.clump.blade_yaw),
            clump_yaw: clampNumber(clump.clump_yaw, D.clump.clump_yaw, L.clump.clump_yaw),
        },
        color: {
            tip: normalizeHex(color.tip, D.color.tip),
            base: normalizeHex(color.base, D.color.base),
            blade_seed_range: normalizeRange(color.blade_seed_range, D.color.blade_seed_range, L.color.seed_range),
            clump_internal_range: normalizeRange(color.clump_internal_range, D.color.clump_internal_range, L.color.seed_range),
            clump_seed_range: normalizeRange(color.clump_seed_range, D.color.clump_seed_range, L.color.seed_range),
            ao_power: clampNumber(color.ao_power, D.color.ao_power, L.color.ao_power),
            ground: normalizeHex(color.ground, D.color.ground),
            noise_freq: {
                x: clampNumber(noiseFreq.x, D.color.noise_freq.x, L.color.noise_freq),
                y: clampNumber(noiseFreq.y, D.color.noise_freq.y, L.color.noise_freq),
            },
            noise_remap: normalizeRange(color.noise_remap, D.color.noise_remap, L.color.noise_remap),
            dist_fade: normalizeRange(color.dist_fade, D.color.dist_fade, L.color.dist_fade),
        },
        normal: {
            mid_soft: clampNumber(normal.mid_soft, D.normal.mid_soft, L.normal.mid_soft),
            rim_pos: clampNumber(normal.rim_pos, D.normal.rim_pos, L.normal.rim_pos),
            rim_soft: clampNumber(normal.rim_soft, D.normal.rim_soft, L.normal.rim_soft),
            clump_normal_dist: normalizeRange(normal.clump_normal_dist, D.normal.clump_normal_dist, L.normal.clump_normal_dist),
        },
        lighting: {
            mode: lighting.mode === "scene" || lighting.mode === "own" || lighting.mode === "fe_env"
                ? lighting.mode
                : D.lighting.mode,
            light_source: lighting.light_source === "world" ? "world" : (lighting.light_source === "manual" ? "manual" : D.lighting.light_source),
            light_azimuth_deg: clampNumber(lighting.light_azimuth_deg, D.lighting.light_azimuth_deg, L.lighting.light_azimuth_deg),
            light_elevation_deg: clampNumber(lighting.light_elevation_deg, D.lighting.light_elevation_deg, L.lighting.light_elevation_deg),
            light_color: normalizeHex(lighting.light_color, D.lighting.light_color),
            back_light: clampNumber(lighting.back_light, D.lighting.back_light, L.lighting.back_light),
            own_sky: normalizeHex(lighting.own_sky, D.lighting.own_sky),
            own_ground: normalizeHex(lighting.own_ground, D.lighting.own_ground),
            own_ambient: clampNumber(lighting.own_ambient, D.lighting.own_ambient, L.lighting.own_ambient),
            own_sun: clampNumber(lighting.own_sun, D.lighting.own_sun, L.lighting.own_sun),
            own_specular: clampNumber(lighting.own_specular, D.lighting.own_specular, L.lighting.own_specular),
            own_shininess: clampNumber(lighting.own_shininess, D.lighting.own_shininess, L.lighting.own_shininess),
            roughness: clampNumber(lighting.roughness, D.lighting.roughness, L.lighting.roughness),
            metalness: clampNumber(lighting.metalness, D.lighting.metalness, L.lighting.metalness),
            env_map_intensity: clampNumber(lighting.env_map_intensity, D.lighting.env_map_intensity, L.lighting.env_map_intensity),
            emissive: normalizeHex(lighting.emissive, D.lighting.emissive),
        },
        contact: {
            enabled: normalizeBoolean(contact.enabled, D.contact.enabled),
            radius_scale: clampNumber(contact.radius_scale, D.contact.radius_scale, L.contact.radius_scale),
            push: clampNumber(contact.push, D.contact.push, L.contact.push),
            flatten: clampNumber(contact.flatten, D.contact.flatten, L.contact.flatten),
        },
        impact: {
            enabled: normalizeBoolean(impact.enabled, D.impact.enabled),
            from_contact: normalizeBoolean(impact.from_contact, D.impact.from_contact),
            contact_threshold: clampNumber(impact.contact_threshold, D.impact.contact_threshold, L.impact.contact_threshold),
            cooldown_s: clampNumber(impact.cooldown_s, D.impact.cooldown_s, L.impact.cooldown_s),
            min_distance: clampNumber(impact.min_distance, D.impact.min_distance, L.impact.min_distance),
            radius: clampNumber(impact.radius, D.impact.radius, L.impact.radius),
            lifetime_s: clampNumber(impact.lifetime_s, D.impact.lifetime_s, L.impact.lifetime_s),
            push: clampNumber(impact.push, D.impact.push, L.impact.push),
            glow: clampNumber(impact.glow, D.impact.glow, L.impact.glow),
            glow_color: normalizeHex(impact.glow_color, D.impact.glow_color),
        },
        wind: {
            follow_grass_wind: normalizeBoolean(wind.follow_grass_wind, D.wind.follow_grass_wind),
            direction_deg: clampNumber(wind.direction_deg, D.wind.direction_deg, L.wind.direction_deg),
            speed: clampNumber(wind.speed, D.wind.speed, L.wind.speed),
            strength: clampNumber(wind.strength, D.wind.strength, L.wind.strength),
            scale: clampNumber(wind.scale, D.wind.scale, L.wind.scale),
            facing: clampNumber(wind.facing, D.wind.facing, L.wind.facing),
            sway_freq: normalizeRange(wind.sway_freq, D.wind.sway_freq, L.wind.sway_freq),
            sway_strength: clampNumber(wind.sway_strength, D.wind.sway_strength, L.wind.sway_strength),
            distance: normalizeRange(wind.distance, D.wind.distance, L.wind.distance),
        },
        performance: {
            lod: normalizeRange(performance.lod, D.performance.lod, L.performance.lod),
            cull: normalizeRange(performance.cull, D.performance.cull, L.performance.cull),
            compensation: clampNumber(performance.compensation, D.performance.compensation, L.performance.compensation),
            distance_from: performance.distance_from === "camera" ? "camera" : (performance.distance_from === "anchor" ? "anchor" : D.performance.distance_from),
        },
    };
}

const assignDeep = <T extends Record<string, any>>(target: unknown, next: T): T => {
    const out = (target && typeof target === "object" ? target : {}) as Record<string, any>;
    for (const key of Object.keys(out)) {
        if (!(key in next)) delete out[key];
    }
    for (const key of Object.keys(next)) {
        const value = next[key];
        if (value && typeof value === "object") {
            out[key] = assignDeep(out[key], value);
        } else {
            out[key] = value;
        }
    }
    return out as T;
};

/** In-place: identity вложенных объектов сохраняется для Tweakpane bindings. */
export function assignGrassReferenceConfigInPlace(target: unknown, next: GrassReferenceConfig): GrassReferenceConfig {
    return assignDeep(target, next);
}

/** In-place normalize: identity config и вложенных блоков сохраняется. */
export function normalizeGrassReferenceConfigInPlace(config: GrassReferenceConfig): GrassReferenceConfig {
    return assignGrassReferenceConfigInPlace(config, normalizeGrassReferenceConfig(config));
}

/** Пресет переписывает всё, кроме master `enabled`, `offset` и `follow_anchor`. */
export function applyGrassReferencePreset(config: GrassReferenceConfig, name: GrassReferencePresetName) {
    if (name === "custom") {
        config.preset = "custom";
        return config;
    }
    const values = GRASS_REFERENCE_PRESETS[name]();
    config.slope_align = values.slope_align;
    config.ring_fade = values.ring_fade;
    assignDeep(config.rings, values.rings);
    assignDeep(config.shape, values.shape);
    assignDeep(config.clump, values.clump);
    assignDeep(config.color, values.color);
    assignDeep(config.normal, values.normal);
    assignDeep(config.lighting, values.lighting);
    assignDeep(config.contact, values.contact);
    assignDeep(config.impact, values.impact);
    assignDeep(config.wind, values.wind);
    assignDeep(config.performance, values.performance);
    config.preset = name;
    return config;
}

/** Бюджеты production-травы, из которых строятся кольца («как у нашей травы»). */
export type GrassReferenceGrassBudgets = {
    /** Сторона чанка, world units. */
    chunkWorld: number;
    /** Окна N/M/F в чанках (нечётные стороны квадратов). */
    nearChunks: number;
    midChunks: number;
    farChunks: number;
    /** Травинок на чанк по зонам. */
    nearPerChunk: number;
    midPerChunk: number;
    farPerChunk: number;
};

/**
 * Кольца из бюджетов травы: радиус = половина стороны окна, плотность =
 * травинок на чанк / площадь чанка. Дистанции cull/LOD/fade раздвигаются под
 * дальнее кольцо, чтобы эталон не гас раньше нашей травы. Возвращает true, если
 * что-то изменилось.
 */
export function applyGrassReferenceRingsFromGrassBudgets(config: GrassReferenceConfig, budgets: GrassReferenceGrassBudgets) {
    const chunk = Math.max(0.5, budgets.chunkWorld);
    const area = chunk * chunk;
    const L = GRASS_REFERENCE_LIMITS.ring;
    const clampR = (value: number) => Math.max(L.radius.min, Math.min(L.radius.max, value));
    const clampD = (value: number) => Math.max(L.density.min, Math.min(L.density.max, value));
    const nearRadius = clampR(Math.max(1, budgets.nearChunks) * chunk * 0.5);
    const midRadius = clampR(Math.max(nearRadius, Math.max(1, budgets.midChunks) * chunk * 0.5));
    const farRadius = clampR(Math.max(midRadius, Math.max(1, budgets.farChunks) * chunk * 0.5));
    const next: Record<GrassReferenceRingId, GrassReferenceRingConfig> = {
        near: ring(true, nearRadius, clampD(budgets.nearPerChunk / area), config.rings.near.segments),
        mid: ring(midRadius > nearRadius, midRadius, clampD(budgets.midPerChunk / area), config.rings.mid.segments),
        far: ring(farRadius > midRadius, farRadius, clampD(budgets.farPerChunk / area), config.rings.far.segments),
    };
    const before = JSON.stringify(config.rings) + JSON.stringify(config.performance) + JSON.stringify(config.color.dist_fade) + JSON.stringify(config.wind.distance);
    assignDeep(config.rings, next);
    config.performance.cull = range(Math.round(farRadius * 0.7), Math.round(farRadius * 1.05));
    config.performance.lod = range(Math.round(nearRadius * 0.8), Math.round(midRadius));
    config.color.dist_fade = range(Math.round(nearRadius), Math.round(midRadius * 1.5));
    config.normal.clump_normal_dist = range(Math.round(nearRadius * 0.5), Math.round(midRadius));
    config.wind.distance = range(Math.round(midRadius), Math.round(farRadius * 1.1));
    config.preset = "custom";
    const after = JSON.stringify(config.rings) + JSON.stringify(config.performance) + JSON.stringify(config.color.dist_fade) + JSON.stringify(config.wind.distance);
    return before !== after;
}

/** Геометрия кольца по конфигу: шаг сетки и число травинок по стороне (с cap). */
export function resolveGrassReferenceRingGrid(ringConfig: GrassReferenceRingConfig) {
    const spacingByDensity = 1 / Math.sqrt(Math.max(0.0001, ringConfig.density));
    const patchSize = Math.max(0.5, ringConfig.radius * 2);
    let grid = Math.ceil(patchSize / spacingByDensity);
    grid = Math.max(2, Math.min(GRASS_REFERENCE_MAX_RING_GRID, grid));
    const spacing = patchSize / grid;
    return { grid, spacing, patchSize, capped: patchSize / spacingByDensity > GRASS_REFERENCE_MAX_RING_GRID };
}
