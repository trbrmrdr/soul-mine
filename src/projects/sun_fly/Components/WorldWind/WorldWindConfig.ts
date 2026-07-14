export const WORLD_WIND_SCHEMA_VERSION = 1 as const;

export const WORLD_WIND_CONSUMER_IDS = [
    "cloud",
    "grass",
    "surface",
    "spirit",
    "trees",
    "particles",
] as const;

export type WorldWindConsumerId = typeof WORLD_WIND_CONSUMER_IDS[number];
export type WorldWindConsumerMode = "off" | "local" | "world" | "blend";
export type WorldWindDensityExternalMode = "ignore" | "blend" | "multiply";
export type WorldWindVisualizationMode = "particles" | "vectors" | "both";
export type WorldWindVisualizationQuality = "low" | "balanced" | "high" | "custom";
export type WorldWindDebugSource = "base" | "volume" | "resolved" | "difference";
export type WorldWindDebugSlice = "ground" | "hero" | "cloud" | "custom";

export type WorldWindConsumerConfig = {
    mode: WorldWindConsumerMode;
    mix: number;
    response: number;
    gust_response: number;
    noise_response: number;
    density_response: number;
    vertical_response: number;
};

export type WorldWindConfig = {
    schema_version: typeof WORLD_WIND_SCHEMA_VERSION;
    enabled: boolean;
    base: {
        /** Азимут направления, куда движется воздух: 0 = +X, 90 = +Z. */
        direction_to_deg: number;
        /** Горизонтальная скорость в world units / second. */
        speed: number;
        /** Вертикальная скорость: положительная направлена по +Y. */
        vertical_speed: number;
    };
    gust: {
        enabled: boolean;
        seed: number;
        strength: number;
        scale: number;
        vertical_scale: number;
        speed: number;
        sharpness: number;
    };
    noise: {
        enabled: boolean;
        seed: number;
        strength: number;
        vertical_strength: number;
        scale: number;
        vertical_scale: number;
        speed: number;
        octaves: number;
        advection: number;
    };
    density: {
        enabled: boolean;
        seed: number;
        scale: number;
        vertical_scale: number;
        speed: number;
        octaves: number;
        coverage: number;
        softness: number;
        influence: number;
        floor: number;
        external_mode: WorldWindDensityExternalMode;
        external_mix: number;
    };
    consumers: Record<WorldWindConsumerId, WorldWindConsumerConfig>;
    visualization: {
        enabled: boolean;
        mode: WorldWindVisualizationMode;
        quality: WorldWindVisualizationQuality;
        count: number;
        size: number;
        opacity: number;
        streak_length: number;
        window_chunks: number;
        min_height: number;
        max_height: number;
        density_response: number;
        speed_response: number;
        color_low: string;
        color_high: string;
    };
    debug: {
        enabled: boolean;
        map_enabled: boolean;
        source: WorldWindDebugSource;
        slice: WorldWindDebugSlice;
        slice_height: number;
        grid_xz: number;
        grid_y: number;
        vector_scale: number;
    };
};

export type WorldWindLegacyConfig = {
    enabled?: boolean;
    sync_grass?: boolean;
    sync_clouds?: boolean;
    direction?: number;
    speed?: number;
    strength?: number;
    wave_scale?: number;
    cloud_speed_scale?: number;
};

const asRecord = (value: unknown): Record<string, any> => {
    return value != null && typeof value === "object" ? value as Record<string, any> : {};
};

const finite = (value: unknown, fallback: number) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

const clamp = (value: unknown, fallback: number, min: number, max: number) => {
    return Math.max(min, Math.min(max, finite(value, fallback)));
};

const clampInt = (value: unknown, fallback: number, min: number, max: number) => {
    return Math.floor(clamp(value, fallback, min, max));
};

const normalizeOddInt = (value: unknown, fallback: number, min: number, max: number) => {
    let result = clampInt(value, fallback, min, max);
    if (result % 2 === 0) result = Math.min(max, result + 1);
    return result;
};

const bool = (value: unknown, fallback: boolean) => {
    return value == null ? fallback : value === true;
};

const color = (value: unknown, fallback: string) => {
    return typeof value === "string" && value.trim().length > 0 ? value : fallback;
};

const normalizeDegrees = (value: unknown, fallback: number) => {
    const degrees = finite(value, fallback);
    return ((degrees + 180) % 360 + 360) % 360 - 180;
};

const consumerMode = (value: unknown, fallback: WorldWindConsumerMode): WorldWindConsumerMode => {
    return value === "off" || value === "local" || value === "world" || value === "blend"
        ? value
        : fallback;
};

const densityExternalMode = (
    value: unknown,
    fallback: WorldWindDensityExternalMode,
): WorldWindDensityExternalMode => {
    return value === "ignore" || value === "blend" || value === "multiply"
        ? value
        : fallback;
};

const visualizationMode = (
    value: unknown,
    fallback: WorldWindVisualizationMode,
): WorldWindVisualizationMode => {
    return value === "particles" || value === "vectors" || value === "both"
        ? value
        : fallback;
};

const visualizationQuality = (
    value: unknown,
    fallback: WorldWindVisualizationQuality,
): WorldWindVisualizationQuality => {
    return value === "low" || value === "balanced" || value === "high" || value === "custom"
        ? value
        : fallback;
};

const debugSource = (value: unknown, fallback: WorldWindDebugSource): WorldWindDebugSource => {
    return value === "base" || value === "volume" || value === "resolved" || value === "difference"
        ? value
        : fallback;
};

const debugSlice = (value: unknown, fallback: WorldWindDebugSlice): WorldWindDebugSlice => {
    return value === "ground" || value === "hero" || value === "cloud" || value === "custom"
        ? value
        : fallback;
};

function createConsumerDefaults(mode: WorldWindConsumerMode = "world"): WorldWindConsumerConfig {
    return {
        mode,
        mix: 1,
        response: 1,
        gust_response: 1,
        noise_response: 1,
        density_response: 1,
        vertical_response: 1,
    };
}

function createRawDefaults(): WorldWindConfig {
    return {
        schema_version: WORLD_WIND_SCHEMA_VERSION,
        enabled: false,
        base: {
            direction_to_deg: 32,
            speed: 0.32,
            vertical_speed: 0,
        },
        gust: {
            enabled: true,
            seed: 1709,
            strength: 0.34,
            scale: 18,
            vertical_scale: 0.42,
            speed: 0.11,
            sharpness: 1.35,
        },
        noise: {
            enabled: true,
            seed: 4919,
            strength: 0.22,
            vertical_strength: 0.12,
            scale: 8,
            vertical_scale: 0.55,
            speed: 0.08,
            octaves: 2,
            advection: 1,
        },
        density: {
            enabled: true,
            seed: 7319,
            scale: 14,
            vertical_scale: 0.38,
            speed: 0.035,
            octaves: 2,
            coverage: 0.58,
            softness: 0.18,
            influence: 0.42,
            floor: 0.28,
            // WorldField contributes only when a real surface mask is supplied.
            // Without it sampleWorld keeps the procedural volume unchanged.
            external_mode: "blend",
            external_mix: 0.45,
        },
        consumers: {
            cloud: createConsumerDefaults(),
            grass: createConsumerDefaults(),
            surface: createConsumerDefaults(),
            spirit: createConsumerDefaults(),
            trees: createConsumerDefaults("off"),
            particles: createConsumerDefaults(),
        },
        visualization: {
            enabled: true,
            mode: "particles",
            quality: "balanced",
            count: 512,
            size: 2.2,
            opacity: 0.55,
            streak_length: 0.18,
            window_chunks: 5,
            min_height: -0.2,
            max_height: 3,
            density_response: 1,
            speed_response: 1,
            color_low: "#63c9ff",
            color_high: "#fff0a6",
        },
        debug: {
            enabled: false,
            map_enabled: false,
            source: "resolved",
            slice: "hero",
            slice_height: 0,
            grid_xz: 9,
            grid_y: 3,
            vector_scale: 0.65,
        },
    };
}

function hasLegacyShape(value: Record<string, any>) {
    return value.direction != null
        || value.sync_grass != null
        || value.sync_clouds != null
        || value.strength != null
        || value.wave_scale != null
        || value.cloud_speed_scale != null;
}

function findLegacyConfig(value: unknown): WorldWindLegacyConfig | null {
    const source = asRecord(value);
    const environment = asRecord(source.environment);
    const candidates = [source.wind, environment.wind, source];
    for (const candidate of candidates) {
        const record = asRecord(candidate);
        if (hasLegacyShape(record)) return record as WorldWindLegacyConfig;
    }
    return null;
}

function normalizeConsumer(
    value: unknown,
    fallback: WorldWindConsumerConfig,
): WorldWindConsumerConfig {
    const source = asRecord(value);
    return {
        mode: consumerMode(source.mode, fallback.mode),
        mix: clamp(source.mix, fallback.mix, 0, 1),
        response: clamp(source.response, fallback.response, 0, 4),
        gust_response: clamp(source.gust_response, fallback.gust_response, 0, 4),
        noise_response: clamp(source.noise_response, fallback.noise_response, 0, 4),
        density_response: clamp(source.density_response, fallback.density_response, 0, 4),
        vertical_response: clamp(source.vertical_response, fallback.vertical_response, 0, 4),
    };
}

function normalizeParticleConsumer(
    value: unknown,
    fallback: WorldWindConsumerConfig,
) {
    const consumer = normalizeConsumer(value, fallback);
    // The visualization has no separate local velocity source. Treat legacy or
    // hand-edited Local as Off instead of presenting two visually identical modes.
    if (consumer.mode === "local") consumer.mode = "off";
    return consumer;
}

/**
 * Нормализует и новый config, и старый MorphMesh `environment.wind`.
 * Второй аргумент позволяет прочитать legacy-владелец только при отсутствии
 * соответствующих полей нового config и не создаёт скрытый runtime mirror.
 */
export function normalizeWorldWindConfig(
    input: unknown,
    legacySource?: unknown,
): WorldWindConfig {
    const defaults = createRawDefaults();
    const source = asRecord(input);
    const base = asRecord(source.base);
    const gust = asRecord(source.gust);
    const noise = asRecord(source.noise);
    const density = asRecord(source.density);
    const consumers = asRecord(source.consumers);
    const visualization = asRecord(source.visualization);
    const debug = asRecord(source.debug);
    const legacy = findLegacyConfig(legacySource) ?? findLegacyConfig(input);

    const legacyEnabled = legacy?.enabled === true;
    const legacyCloudMode: WorldWindConsumerMode = legacy
        ? (legacyEnabled
            ? (legacy.sync_clouds !== false ? "world" : "local")
            : defaults.consumers.cloud.mode)
        : defaults.consumers.cloud.mode;
    const legacyGrassMode: WorldWindConsumerMode = legacy
        ? (legacyEnabled
            ? (legacy.sync_grass !== false ? "world" : "local")
            : defaults.consumers.grass.mode)
        : defaults.consumers.grass.mode;

    const cloudDefaults = createConsumerDefaults(legacyCloudMode);
    cloudDefaults.response = clamp(legacy?.cloud_speed_scale, 1, 0, 4);
    const grassDefaults = createConsumerDefaults(legacyGrassMode);
    const surfaceDefaults = createConsumerDefaults(legacyEnabled ? "world" : defaults.consumers.surface.mode);
    const spiritDefaults = createConsumerDefaults(legacyEnabled ? "world" : defaults.consumers.spirit.mode);

    const minHeight = clamp(
        visualization.min_height,
        defaults.visualization.min_height,
        -300,
        300,
    );
    const maxHeight = Math.max(
        minHeight,
        clamp(visualization.max_height, defaults.visualization.max_height, -300, 300),
    );

    return {
        schema_version: WORLD_WIND_SCHEMA_VERSION,
        // The new owner is opt-in even when legacy Surface Wind was enabled.
        // Legacy values seed direction/speed and branch modes, but must never
        // silently add visualization cost to an existing save.
        enabled: bool(source.enabled, defaults.enabled),
        base: {
            direction_to_deg: normalizeDegrees(
                base.direction_to_deg ?? source.direction_to_deg ?? legacy?.direction,
                defaults.base.direction_to_deg,
            ),
            speed: clamp(base.speed ?? source.speed ?? legacy?.speed, defaults.base.speed, 0, 50),
            vertical_speed: clamp(base.vertical_speed, defaults.base.vertical_speed, -20, 20),
        },
        gust: {
            enabled: bool(gust.enabled, defaults.gust.enabled),
            seed: clampInt(gust.seed, defaults.gust.seed, 0, 2147483647),
            strength: clamp(gust.strength, defaults.gust.strength, 0, 3),
            scale: clamp(gust.scale, defaults.gust.scale, 0.05, 10000),
            vertical_scale: clamp(gust.vertical_scale, defaults.gust.vertical_scale, 0.01, 10),
            speed: clamp(gust.speed, defaults.gust.speed, -10, 10),
            sharpness: clamp(gust.sharpness, defaults.gust.sharpness, 0.1, 8),
        },
        noise: {
            enabled: bool(noise.enabled, defaults.noise.enabled),
            seed: clampInt(noise.seed, defaults.noise.seed, 0, 2147483647),
            strength: clamp(noise.strength, defaults.noise.strength, 0, 4),
            vertical_strength: clamp(noise.vertical_strength, defaults.noise.vertical_strength, 0, 4),
            scale: clamp(noise.scale, defaults.noise.scale, 0.05, 10000),
            vertical_scale: clamp(noise.vertical_scale, defaults.noise.vertical_scale, 0.01, 10),
            speed: clamp(noise.speed, defaults.noise.speed, -10, 10),
            octaves: clampInt(noise.octaves, defaults.noise.octaves, 1, 4),
            advection: clamp(noise.advection, defaults.noise.advection, 0, 2),
        },
        density: {
            enabled: bool(density.enabled, defaults.density.enabled),
            seed: clampInt(density.seed, defaults.density.seed, 0, 2147483647),
            scale: clamp(density.scale, defaults.density.scale, 0.05, 10000),
            vertical_scale: clamp(density.vertical_scale, defaults.density.vertical_scale, 0.01, 10),
            speed: clamp(density.speed, defaults.density.speed, -10, 10),
            octaves: clampInt(density.octaves, defaults.density.octaves, 1, 4),
            coverage: clamp(density.coverage, defaults.density.coverage, 0, 1),
            softness: clamp(density.softness, defaults.density.softness, 0.001, 0.5),
            influence: clamp(density.influence, defaults.density.influence, 0, 1),
            floor: clamp(density.floor, defaults.density.floor, 0, 1),
            external_mode: densityExternalMode(density.external_mode, defaults.density.external_mode),
            external_mix: clamp(density.external_mix, defaults.density.external_mix, 0, 1),
        },
        consumers: {
            cloud: normalizeConsumer(consumers.cloud, cloudDefaults),
            grass: normalizeConsumer(consumers.grass, grassDefaults),
            surface: normalizeConsumer(consumers.surface, surfaceDefaults),
            spirit: normalizeConsumer(consumers.spirit, spiritDefaults),
            trees: normalizeConsumer(consumers.trees, defaults.consumers.trees),
            particles: normalizeParticleConsumer(consumers.particles, defaults.consumers.particles),
        },
        visualization: {
            enabled: bool(visualization.enabled, defaults.visualization.enabled),
            mode: visualizationMode(visualization.mode, defaults.visualization.mode),
            quality: visualizationQuality(visualization.quality, defaults.visualization.quality),
            count: clampInt(visualization.count, defaults.visualization.count, 16, 4096),
            size: clamp(visualization.size, defaults.visualization.size, 0.05, 20),
            opacity: clamp(visualization.opacity, defaults.visualization.opacity, 0, 1),
            streak_length: clamp(visualization.streak_length, defaults.visualization.streak_length, 0, 20),
            window_chunks: normalizeOddInt(
                visualization.window_chunks,
                defaults.visualization.window_chunks,
                1,
                31,
            ),
            min_height: minHeight,
            max_height: maxHeight,
            density_response: clamp(
                visualization.density_response,
                defaults.visualization.density_response,
                0,
                4,
            ),
            speed_response: clamp(
                visualization.speed_response,
                defaults.visualization.speed_response,
                0,
                4,
            ),
            color_low: color(visualization.color_low, defaults.visualization.color_low),
            color_high: color(visualization.color_high, defaults.visualization.color_high),
        },
        debug: {
            enabled: bool(debug.enabled, defaults.debug.enabled),
            map_enabled: bool(debug.map_enabled, defaults.debug.map_enabled),
            source: debugSource(debug.source, defaults.debug.source),
            slice: debugSlice(debug.slice, defaults.debug.slice),
            slice_height: clamp(debug.slice_height, defaults.debug.slice_height, -500, 500),
            grid_xz: normalizeOddInt(debug.grid_xz, defaults.debug.grid_xz, 1, 15),
            grid_y: normalizeOddInt(debug.grid_y, defaults.debug.grid_y, 1, 7),
            vector_scale: clamp(debug.vector_scale, defaults.debug.vector_scale, 0, 10),
        },
    };
}

export function createWorldWindConfig(legacySource?: unknown): WorldWindConfig {
    return normalizeWorldWindConfig({}, legacySource);
}

/** Сохраняет ссылки на вложенные объекты, к которым уже привязан Tweakpane. */
export function applyWorldWindConfigInPlace(
    target: WorldWindConfig,
    input: unknown,
    legacySource?: unknown,
): WorldWindConfig {
    const next = normalizeWorldWindConfig(input, legacySource);
    const base = asRecord(target.base) as WorldWindConfig["base"];
    const gust = asRecord(target.gust) as WorldWindConfig["gust"];
    const noise = asRecord(target.noise) as WorldWindConfig["noise"];
    const density = asRecord(target.density) as WorldWindConfig["density"];
    const consumers = asRecord(target.consumers) as WorldWindConfig["consumers"];
    const visualization = asRecord(target.visualization) as WorldWindConfig["visualization"];
    const debug = asRecord(target.debug) as WorldWindConfig["debug"];
    const consumerRefs = {} as Record<WorldWindConsumerId, WorldWindConsumerConfig>;

    for (const id of WORLD_WIND_CONSUMER_IDS) {
        consumerRefs[id] = asRecord(consumers[id]) as WorldWindConsumerConfig;
        Object.assign(consumerRefs[id], next.consumers[id]);
    }

    Object.assign(target, next);
    Object.assign(base, next.base);
    Object.assign(gust, next.gust);
    Object.assign(noise, next.noise);
    Object.assign(density, next.density);
    Object.assign(consumers, next.consumers);
    Object.assign(visualization, next.visualization);
    Object.assign(debug, next.debug);

    target.base = base;
    target.gust = gust;
    target.noise = noise;
    target.density = density;
    target.consumers = consumers;
    target.visualization = visualization;
    target.debug = debug;
    for (const id of WORLD_WIND_CONSUMER_IDS) target.consumers[id] = consumerRefs[id];
    return target;
}
