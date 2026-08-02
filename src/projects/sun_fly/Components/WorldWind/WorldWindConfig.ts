export const WORLD_WIND_SCHEMA_VERSION = 10 as const;
const WORLD_WIND_REGION_GRID_MIGRATION_SCHEMA_VERSION = 8;

export const WORLD_WIND_CONSUMER_IDS = [
    "cloud",
    "grass",
    "surface",
    "spirit",
    "trees",
    "particles",
] as const;

export const WORLD_WIND_REGION_IDS = ["ground", "mid", "sky"] as const;
export const WORLD_WIND_REGION_PROFILES = ["ground", "mid", "sky"] as const;

export type WorldWindConsumerId = typeof WORLD_WIND_CONSUMER_IDS[number];
export type WorldWindConsumerMode = "off" | "local" | "world" | "blend";
export type WorldWindDensityExternalMode = "ignore" | "blend" | "multiply";
export type WorldWindVisualizationMode = "particles" | "vectors" | "both";
export type WorldWindVisualizationQuality = "low" | "balanced" | "high" | "custom";
export type WorldWindParticleShape = "points" | "triangles" | "streaks";
export type WorldWindParticlePresentation = "tracers" | "density" | "hybrid";
export type WorldWindParticleRenderStyle = "classic" | "lit_orbs";
export type WorldWindParticleAnchor = "hero" | "camera";
export type WorldWindParticleSizeSpace = "screen" | "world";
export type WorldWindHeightReference = "world_field" | "anchor_legacy";
export type WorldWindLayoutMode = "legacy_slab" | "world_regions_v1";
export type WorldWindRegionId = typeof WORLD_WIND_REGION_IDS[number];
export type WorldWindRegionProfile = typeof WORLD_WIND_REGION_PROFILES[number];
export type WorldWindRegionCoverage = "bounded" | "world_stratum";
export type WorldWindRegionDebugColorBy = "region" | "profile" | "residency";
export type WorldWindRegionSampleColorBy =
    | "appearance"
    | "region"
    | "physical_domain"
    | "residency"
    | "strength"
    | "density";
export type WorldWindRegionDepthMode = "scene" | "xray" | "depth_aware";
export type WorldWindDebugSource = "base" | "volume" | "resolved" | "difference";
export type WorldWindDebugSlice = "ground" | "hero" | "cloud" | "custom";
export type WorldWindSceneDepthMode = "scene" | "xray";
export type WorldWindDebugSceneScope = "slice" | "all_regions" | "resident_cells";

export type WorldWindRegionConfig = {
    enabled: boolean;
    profile: WorldWindRegionProfile;
    coverage: WorldWindRegionCoverage;
    center_cell_x: number;
    center_cell_z: number;
    size_cells_x: number;
    size_cells_z: number;
    base_cell_y: number;
    height_cells: number;
    edge_fade_cells: number;
    priority: number;
};

export type WorldWindRegionGridConfig = {
    regions: Record<WorldWindRegionId, WorldWindRegionConfig>;
    residency: {
        near_window: number;
        mid_window: number;
        far_window: number;
        preload_window: number;
        hysteresis_cells: number;
        swept_preload_max_cells: number;
    };
    debug: {
        selected_region: WorldWindRegionId;
        show_all_regions: boolean;
        show_planned: boolean;
        show_focus_cell: boolean;
        show_residency_cells: boolean;
        /** Legacy-alias синхронизируется с show_residency_cells. */
        show_residency: boolean;
        show_origin: boolean;
        color_by: WorldWindRegionDebugColorBy;
        sample_color_by: WorldWindRegionSampleColorBy;
        depth_mode: WorldWindRegionDepthMode;
    };
};

export type WorldWindConsumerConfig = {
    mode: WorldWindConsumerMode;
    mix: number;
    response: number;
    gust_response: number;
    noise_response: number;
    density_response: number;
    vertical_response: number;
};

export type WorldWindVerticalProfileConfig = {
    speed_multiplier: number;
    direction_offset_deg: number;
    variation_multiplier: number;
    vertical_multiplier: number;
    density_multiplier: number;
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
        /** Surface-map influence stays full up to this signed height above terrain. */
        external_surface_full_height: number;
        /** Surface-map influence fades to zero at this signed height above terrain. */
        external_surface_fade_height: number;
    };
    vertical_profiles: {
        enabled: boolean;
        /** Surface profile is fully active up to this height above terrain. */
        surface_full_height: number;
        /** Surface profile fades into free Air at this height above terrain. */
        surface_fade_height: number;
        /** Soft distance outside the real cloud slab used for Cloud/Air blending. */
        cloud_fade_height: number;
        surface: WorldWindVerticalProfileConfig;
        air: WorldWindVerticalProfileConfig;
        cloud: WorldWindVerticalProfileConfig;
    };
    consumers: Record<WorldWindConsumerId, WorldWindConsumerConfig>;
    visualization: {
        enabled: boolean;
        /** Legacy single slab or the fixed-cell Ground/Mid/Sky region registry. */
        layout_mode: WorldWindLayoutMode;
        /** Legacy display selector kept for save compatibility. New GUI owns vectors through Debug D. */
        mode: WorldWindVisualizationMode;
        /** Moving legacy tracers, static density probes, or probes plus sparse flow indicators. */
        presentation: WorldWindParticlePresentation;
        /** Orthogonal visual style; never changes wind sampling or lifecycle semantics. */
        render_style: WorldWindParticleRenderStyle;
        shape: WorldWindParticleShape;
        quality: WorldWindVisualizationQuality;
        /** Hard total pool cap. Quality presets may provide a lower fixed cap. */
        count: number;
        /** Desired population for one logical WorldField XZ cell before total-cap clamping. */
        particles_per_chunk: number;
        /** Нечётное число стабильных ячеек визуализации по Y. */
        vertical_cells: number;
        /** Legacy screen-size или перспективно корректный world-space размер. */
        size_space: WorldWindParticleSizeSpace;
        size: number;
        world_size: number;
        size_variation: number;
        opacity: number;
        streak_length: number;
        lifetime_min: number;
        lifetime_max: number;
        spawn_spread: number;
        motion_scale: number;
        edge_fade: number;
        /** XZ always follows anchor; this selects only the vertical frame of reference. */
        height_reference: WorldWindHeightReference;
        anchor: WorldWindParticleAnchor;
        /** Lightweight fixed-region/residency trace; never creates more particles. */
        chunk_debug_enabled: boolean;
        chunk_debug_height_offset: number;
        /** Additive residency-window probe at Hero; fixed Ground/Mid/Sky stay authored. */
        chunk_debug_hero_probe: boolean;
        /** «Зонирование от героя»: у volume-владельца поле disabled (residency). */
        chunk_debug_effective_zones: boolean;
        window_chunks: number;
        min_height: number;
        max_height: number;
        density_response: number;
        speed_response: number;
        /** Maximum candidate share eligible for Hybrid direction indicators. */
        indicator_share: number;
        /** Density/strength importance threshold for Hybrid direction indicators. */
        indicator_threshold: number;
        /** Mix semantic Surface/Air/Cloud domain colors over the strength gradient. */
        layer_color_mix: number;
        orb_light: number;
        orb_rim: number;
        orb_emission: number;
        color_low: string;
        color_high: string;
    };
    region_grid: WorldWindRegionGridConfig;
    debug: {
        /** Сценовые 3D-вектора. Это локальный D-флаг Scene Vectors. */
        enabled: boolean;
        /** Локальный D-флаг карты плотности. Не включает сценовые вектора. */
        map_density_enabled: boolean;
        /** Локальный D-флаг карты векторов. Не включает сценовые вектора. */
        map_vectors_enabled: boolean;
        /** Resolved consumer maps use each owner's real local branch input. */
        map_surface_enabled: boolean;
        map_grass_enabled: boolean;
        map_cloud_enabled: boolean;
        map_trees_enabled: boolean;
        source: WorldWindDebugSource;
        slice: WorldWindDebugSlice;
        slice_height: number;
        /** Scene-only sampling grid; independent from particle population and Debug Map. */
        scene_grid_xz: number;
        scene_grid_y: number;
        scene_scope: WorldWindDebugSceneScope;
        scene_depth_mode: WorldWindSceneDepthMode;
        scene_window_chunks: number;
        scene_min_height: number;
        scene_max_height: number;
        /** Debug Map resolution; grid_y never affects the 2D maps. */
        map_grid_xz: number;
        /** Масштаб только сценовых 3D-векторов. */
        vector_scale: number;
        /** Масштаб только 2D-векторов Debug Map. */
        map_vector_scale: number;
        map_flow_enabled: boolean;
        map_flow_speed: number;
        density_points: number;
        density_size: number;
        density_opacity: number;
        density_jitter: number;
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

const particleSizeSpace = (
    value: unknown,
    fallback: WorldWindParticleSizeSpace,
): WorldWindParticleSizeSpace => value === "screen" || value === "world" ? value : fallback;

const particleRenderStyle = (
    value: unknown,
    fallback: WorldWindParticleRenderStyle,
): WorldWindParticleRenderStyle => value === "classic" || value === "lit_orbs"
    ? value
    : fallback;

const heightReference = (
    value: unknown,
    fallback: WorldWindHeightReference,
): WorldWindHeightReference => value === "world_field" || value === "anchor_legacy"
    ? value
    : fallback;

const layoutMode = (
    value: unknown,
    fallback: WorldWindLayoutMode,
): WorldWindLayoutMode => value === "legacy_slab" || value === "world_regions_v1"
    ? value
    : fallback;

const regionId = (
    value: unknown,
    fallback: WorldWindRegionId,
): WorldWindRegionId => value === "ground" || value === "mid" || value === "sky"
    ? value
    : fallback;

const regionCoverage = (
    value: unknown,
    fallback: WorldWindRegionCoverage,
): WorldWindRegionCoverage => value === "bounded" || value === "world_stratum"
    ? value
    : fallback;

const regionProfile = (
    value: unknown,
    fallback: WorldWindRegionProfile,
): WorldWindRegionProfile => value === "ground" || value === "mid" || value === "sky"
    ? value
    : fallback;

const regionDebugColorBy = (
    value: unknown,
    fallback: WorldWindRegionDebugColorBy,
): WorldWindRegionDebugColorBy => {
    // В schema 8 назначенные профили Region назывались `domain`. Сохраняем этот
    // выбор, но не смешиваем его с семплируемыми Surface/Air/Cloud domains.
    if (value === "domain") return "profile";
    return value === "region" || value === "profile" || value === "residency"
        ? value
        : fallback;
};

const regionSampleColorBy = (
    value: unknown,
    fallback: WorldWindRegionSampleColorBy,
): WorldWindRegionSampleColorBy => value === "appearance"
    || value === "region"
    || value === "physical_domain"
    || value === "residency"
    || value === "strength"
    || value === "density"
    ? value
    : fallback;

const regionDepthMode = (
    value: unknown,
    fallback: WorldWindRegionDepthMode,
): WorldWindRegionDepthMode => value === "scene" || value === "xray" || value === "depth_aware"
    ? value
    : fallback;

const sceneDepthMode = (
    value: unknown,
    fallback: WorldWindSceneDepthMode,
): WorldWindSceneDepthMode => value === "scene" || value === "xray" ? value : fallback;

const debugSceneScope = (
    value: unknown,
    fallback: WorldWindDebugSceneScope,
): WorldWindDebugSceneScope => value === "slice"
    || value === "all_regions"
    || value === "resident_cells"
    ? value
    : fallback;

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

const particlePresentation = (
    value: unknown,
    fallback: WorldWindParticlePresentation,
): WorldWindParticlePresentation => {
    return value === "tracers" || value === "density" || value === "hybrid"
        ? value
        : fallback;
};

const particleShape = (
    value: unknown,
    fallback: WorldWindParticleShape,
): WorldWindParticleShape => {
    return value === "points" || value === "triangles" || value === "streaks"
        ? value
        : fallback;
};

const particleAnchor = (
    value: unknown,
    fallback: WorldWindParticleAnchor,
): WorldWindParticleAnchor => {
    return value === "hero" || value === "camera" ? value : fallback;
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

function createVerticalProfileDefaults(
    values: Partial<WorldWindVerticalProfileConfig> = {},
): WorldWindVerticalProfileConfig {
    return {
        speed_multiplier: values.speed_multiplier ?? 1,
        direction_offset_deg: values.direction_offset_deg ?? 0,
        variation_multiplier: values.variation_multiplier ?? 1,
        vertical_multiplier: values.vertical_multiplier ?? 1,
        density_multiplier: values.density_multiplier ?? 1,
    };
}

function createRegionDefaults(
    values: Partial<WorldWindRegionConfig> = {},
): WorldWindRegionConfig {
    return {
        enabled: values.enabled ?? true,
        profile: values.profile ?? "ground",
        coverage: values.coverage ?? "world_stratum",
        center_cell_x: values.center_cell_x ?? 0,
        center_cell_z: values.center_cell_z ?? 0,
        size_cells_x: values.size_cells_x ?? 9,
        size_cells_z: values.size_cells_z ?? 9,
        base_cell_y: values.base_cell_y ?? 0,
        height_cells: values.height_cells ?? 2,
        edge_fade_cells: values.edge_fade_cells ?? 1,
        priority: values.priority ?? 0,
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
            external_surface_full_height: 0.4,
            external_surface_fade_height: 4,
        },
        vertical_profiles: {
            // Opt-in so schema migration cannot alter existing consumer motion.
            enabled: false,
            surface_full_height: 0.4,
            surface_fade_height: 4,
            cloud_fade_height: 5,
            surface: createVerticalProfileDefaults({
                speed_multiplier: 0.65,
                variation_multiplier: 1.25,
                vertical_multiplier: 0.35,
                density_multiplier: 0.85,
            }),
            air: createVerticalProfileDefaults(),
            cloud: createVerticalProfileDefaults({
                speed_multiplier: 1.15,
                direction_offset_deg: 12,
                variation_multiplier: 0.75,
                vertical_multiplier: 0.5,
                density_multiplier: 1.15,
            }),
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
            layout_mode: "world_regions_v1",
            mode: "particles",
            presentation: "tracers",
            render_style: "classic",
            shape: "points",
            quality: "balanced",
            count: 4096,
            particles_per_chunk: 48,
            vertical_cells: 5,
            size_space: "world",
            size: 2.2,
            world_size: 0.055,
            size_variation: 0,
            opacity: 0.55,
            streak_length: 0.18,
            lifetime_min: 1.6,
            lifetime_max: 3.8,
            spawn_spread: 1,
            motion_scale: 0.65,
            edge_fade: 0.18,
            height_reference: "world_field",
            anchor: "hero",
            chunk_debug_enabled: false,
            chunk_debug_height_offset: 0.08,
            chunk_debug_hero_probe: false,
            chunk_debug_effective_zones: false,
            window_chunks: 5,
            min_height: -0.2,
            // Covers the default terrain, free-air and CloudField slab
            // (roughly Y=7..23) in one immediately readable XYZ volume.
            max_height: 24,
            density_response: 1,
            speed_response: 1,
            indicator_share: 0.12,
            indicator_threshold: 0.62,
            layer_color_mix: 1,
            orb_light: 0.72,
            orb_rim: 0.18,
            orb_emission: 0.65,
            color_low: "#63c9ff",
            color_high: "#fff0a6",
        },
        region_grid: {
            regions: {
                ground: createRegionDefaults({
                    profile: "ground",
                }),
                mid: createRegionDefaults({
                    profile: "mid",
                    base_cell_y: 2,
                    priority: 1,
                }),
                sky: createRegionDefaults({
                    profile: "sky",
                    base_cell_y: 4,
                    height_cells: 3,
                    priority: 2,
                }),
            },
            residency: {
                near_window: 3,
                mid_window: 5,
                far_window: 7,
                preload_window: 9,
                hysteresis_cells: 0.15,
                swept_preload_max_cells: 8,
            },
            debug: {
                selected_region: "ground",
                show_all_regions: true,
                show_planned: true,
                show_focus_cell: true,
                show_residency_cells: true,
                show_residency: true,
                show_origin: true,
                // Default residency: чанковый D из коробки в общих тир-цветах
                // CHUNK_TIER_COLORS; Region/Profile остаются документированными
                // режимами слоёв ветра и выбираются селектором. Сейвы не
                // мигрируются — сохранённый color_by остаётся как есть.
                color_by: "residency",
                sample_color_by: "region",
                depth_mode: "scene",
            },
        },
        debug: {
            enabled: false,
            map_density_enabled: false,
            map_vectors_enabled: false,
            map_surface_enabled: false,
            map_grass_enabled: false,
            map_cloud_enabled: false,
            map_trees_enabled: false,
            source: "resolved",
            slice: "hero",
            slice_height: 0,
            scene_grid_xz: 9,
            scene_grid_y: 3,
            scene_scope: "slice",
            scene_depth_mode: "scene",
            scene_window_chunks: 5,
            scene_min_height: -0.2,
            scene_max_height: 3,
            map_grid_xz: 9,
            vector_scale: 0.65,
            map_vector_scale: 0.65,
            map_flow_enabled: true,
            map_flow_speed: 1,
            density_points: 6,
            density_size: 0.16,
            density_opacity: 0.72,
            density_jitter: 0.82,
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

function normalizeVerticalProfile(
    value: unknown,
    fallback: WorldWindVerticalProfileConfig,
): WorldWindVerticalProfileConfig {
    const source = asRecord(value);
    return {
        speed_multiplier: clamp(source.speed_multiplier, fallback.speed_multiplier, 0, 4),
        direction_offset_deg: normalizeDegrees(
            source.direction_offset_deg,
            fallback.direction_offset_deg,
        ),
        variation_multiplier: clamp(
            source.variation_multiplier,
            fallback.variation_multiplier,
            0,
            4,
        ),
        vertical_multiplier: clamp(
            source.vertical_multiplier,
            fallback.vertical_multiplier,
            0,
            4,
        ),
        density_multiplier: clamp(
            source.density_multiplier,
            fallback.density_multiplier,
            0,
            4,
        ),
    };
}

function normalizeRegion(
    value: unknown,
    fallback: WorldWindRegionConfig,
): WorldWindRegionConfig {
    const source = asRecord(value);
    const coverage = regionCoverage(source.coverage, fallback.coverage);
    const sizeCellsX = normalizeOddInt(source.size_cells_x, fallback.size_cells_x, 1, 255);
    const sizeCellsZ = normalizeOddInt(source.size_cells_z, fallback.size_cells_z, 1, 255);
    const heightCells = clampInt(source.height_cells, fallback.height_cells, 1, 4096);
    const boundedSmallestExtent = Math.min(sizeCellsX, sizeCellsZ, heightCells);
    const smallestExtent = coverage === "bounded" ? boundedSmallestExtent : heightCells;

    return {
        enabled: bool(source.enabled, fallback.enabled),
        profile: regionProfile(source.profile, fallback.profile),
        coverage,
        center_cell_x: clampInt(source.center_cell_x, fallback.center_cell_x, -1000000, 1000000),
        center_cell_z: clampInt(source.center_cell_z, fallback.center_cell_z, -1000000, 1000000),
        size_cells_x: sizeCellsX,
        size_cells_z: sizeCellsZ,
        base_cell_y: clampInt(source.base_cell_y, fallback.base_cell_y, -4096, 4096),
        height_cells: heightCells,
        edge_fade_cells: clamp(
            source.edge_fade_cells,
            fallback.edge_fade_cells,
            0,
            smallestExtent * 0.5,
        ),
        priority: clampInt(source.priority, fallback.priority, -1024, 1024),
    };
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
    const verticalProfiles = asRecord(source.vertical_profiles);
    const consumers = asRecord(source.consumers);
    const visualization = asRecord(source.visualization);
    const regionGrid = asRecord(source.region_grid);
    const regionGridRegions = asRecord(regionGrid.regions);
    const regionGridResidency = asRecord(regionGrid.residency);
    const regionGridDebug = asRecord(regionGrid.debug);
    const debug = asRecord(source.debug);
    const sourceSchema = clampInt(source.schema_version, 0, 0, WORLD_WIND_SCHEMA_VERSION);
    const hasStoredVisualization = Object.keys(visualization).length > 0;
    const hasStoredWorldWindConfig = Object.keys(source).length > 0;
    const hasStoredDebug = Object.keys(debug).length > 0;
    const storedVisualizationMode = visualizationMode(
        visualization.mode,
        defaults.visualization.mode,
    );
    const legacyVectorDisplay = sourceSchema < WORLD_WIND_REGION_GRID_MIGRATION_SCHEMA_VERSION
        && (storedVisualizationMode === "vectors" || storedVisualizationMode === "both");
    const legacyMapEnabled = bool(debug.map_enabled, defaults.debug.map_density_enabled);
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
        minHeight + 0.001,
        clamp(visualization.max_height, defaults.visualization.max_height, -300, 300),
    );
    const lifetimeMin = clamp(
        visualization.lifetime_min,
        defaults.visualization.lifetime_min,
        0.1,
        30,
    );
    const lifetimeMax = Math.max(
        lifetimeMin,
        clamp(visualization.lifetime_max, defaults.visualization.lifetime_max, 0.1, 30),
    );
    const sceneMinHeight = clamp(
        debug.scene_min_height ?? visualization.min_height,
        defaults.debug.scene_min_height,
        -300,
        300,
    );
    const sceneMaxHeight = Math.max(
        sceneMinHeight + 0.001,
        clamp(
            debug.scene_max_height ?? visualization.max_height,
            defaults.debug.scene_max_height,
            -300,
            300,
        ),
    );
    const externalSurfaceFullHeight = clamp(
        density.external_surface_full_height,
        defaults.density.external_surface_full_height,
        0,
        100,
    );
    const externalSurfaceFadeHeight = Math.max(
        externalSurfaceFullHeight + 0.001,
        clamp(
            density.external_surface_fade_height,
            defaults.density.external_surface_fade_height,
            0.001,
            500,
        ),
    );
    const surfaceFullHeight = clamp(
        verticalProfiles.surface_full_height,
        defaults.vertical_profiles.surface_full_height,
        0,
        100,
    );
    const surfaceFadeHeight = Math.max(
        surfaceFullHeight + 0.001,
        clamp(
            verticalProfiles.surface_fade_height,
            defaults.vertical_profiles.surface_fade_height,
            0.001,
            500,
        ),
    );
    const regionNearWindow = normalizeOddInt(
        regionGridResidency.near_window,
        defaults.region_grid.residency.near_window,
        1,
        31,
    );
    const regionMidWindow = Math.max(
        regionNearWindow,
        normalizeOddInt(
            regionGridResidency.mid_window,
            defaults.region_grid.residency.mid_window,
            1,
            31,
        ),
    );
    const regionFarWindow = Math.max(
        regionMidWindow,
        normalizeOddInt(
            regionGridResidency.far_window,
            defaults.region_grid.residency.far_window,
            1,
            31,
        ),
    );
    const regionPreloadWindow = Math.max(
        regionFarWindow,
        normalizeOddInt(
            regionGridResidency.preload_window,
            defaults.region_grid.residency.preload_window,
            1,
            31,
        ),
    );
    const regionHysteresisCells = clamp(
        regionGridResidency.hysteresis_cells,
        defaults.region_grid.residency.hysteresis_cells,
        0,
        0.49,
    );
    const regionSweptPreloadMaxCells = clampInt(
        regionGridResidency.swept_preload_max_cells,
        defaults.region_grid.residency.swept_preload_max_cells,
        0,
        31,
    );
    const showResidencyCells = bool(
        regionGridDebug.show_residency_cells ?? regionGridDebug.show_residency,
        defaults.region_grid.debug.show_residency_cells,
    );
    const hasStoredSampleColorBy = Object.prototype.hasOwnProperty.call(
        regionGridDebug,
        "sample_color_by",
    );
    const sampleColorFallback: WorldWindRegionSampleColorBy = hasStoredVisualization
        && !hasStoredSampleColorBy
        ? "appearance"
        : defaults.region_grid.debug.sample_color_by;
    const hasValidStoredLayoutMode = visualization.layout_mode === "legacy_slab"
        || visualization.layout_mode === "world_regions_v1";
    const normalizedLayoutMode = layoutMode(
        visualization.layout_mode,
        sourceSchema < WORLD_WIND_REGION_GRID_MIGRATION_SCHEMA_VERSION
            && hasStoredWorldWindConfig
            && !hasValidStoredLayoutMode
            ? "legacy_slab"
            : defaults.visualization.layout_mode,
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
            external_surface_full_height: externalSurfaceFullHeight,
            external_surface_fade_height: externalSurfaceFadeHeight,
        },
        vertical_profiles: {
            enabled: bool(verticalProfiles.enabled, defaults.vertical_profiles.enabled),
            surface_full_height: surfaceFullHeight,
            surface_fade_height: surfaceFadeHeight,
            cloud_fade_height: clamp(
                verticalProfiles.cloud_fade_height,
                defaults.vertical_profiles.cloud_fade_height,
                0.01,
                500,
            ),
            surface: normalizeVerticalProfile(
                verticalProfiles.surface,
                defaults.vertical_profiles.surface,
            ),
            air: normalizeVerticalProfile(
                verticalProfiles.air,
                defaults.vertical_profiles.air,
            ),
            cloud: normalizeVerticalProfile(
                verticalProfiles.cloud,
                defaults.vertical_profiles.cloud,
            ),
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
            // Schema v3 owns scene vectors through Debug Views. Migrate the old
            // Vectors-only selector without leaving an invisible particle layer
            // that has no editable mode control in the new GUI.
            enabled: sourceSchema < WORLD_WIND_REGION_GRID_MIGRATION_SCHEMA_VERSION
                && storedVisualizationMode === "vectors"
                ? false
                : bool(visualization.enabled, defaults.visualization.enabled),
            layout_mode: normalizedLayoutMode,
            mode: "particles",
            presentation: particlePresentation(
                visualization.presentation,
                defaults.visualization.presentation,
            ),
            render_style: particleRenderStyle(
                visualization.render_style,
                defaults.visualization.render_style,
            ),
            shape: particleShape(visualization.shape, defaults.visualization.shape),
            quality: visualizationQuality(visualization.quality, defaults.visualization.quality),
            count: clampInt(visualization.count, defaults.visualization.count, 16, 16384),
            particles_per_chunk: clampInt(
                visualization.particles_per_chunk,
                defaults.visualization.particles_per_chunk,
                1,
                512,
            ),
            vertical_cells: normalizeOddInt(
                visualization.vertical_cells,
                defaults.visualization.vertical_cells,
                1,
                15,
            ),
            size_space: particleSizeSpace(
                visualization.size_space,
                sourceSchema < 6 && hasStoredVisualization
                    ? "screen"
                    : defaults.visualization.size_space,
            ),
            size: clamp(visualization.size, defaults.visualization.size, 0.05, 20),
            world_size: clamp(
                visualization.world_size,
                defaults.visualization.world_size,
                0.001,
                5,
            ),
            size_variation: clamp(
                visualization.size_variation,
                defaults.visualization.size_variation,
                0,
                1,
            ),
            opacity: clamp(visualization.opacity, defaults.visualization.opacity, 0, 1),
            streak_length: clamp(visualization.streak_length, defaults.visualization.streak_length, 0, 20),
            lifetime_min: lifetimeMin,
            lifetime_max: lifetimeMax,
            spawn_spread: clamp(
                visualization.spawn_spread,
                defaults.visualization.spawn_spread,
                0,
                1,
            ),
            motion_scale: clamp(
                visualization.motion_scale,
                defaults.visualization.motion_scale,
                0,
                4,
            ),
            edge_fade: clamp(
                visualization.edge_fade,
                defaults.visualization.edge_fade,
                0.01,
                0.49,
            ),
            height_reference: heightReference(
                visualization.height_reference,
                sourceSchema < WORLD_WIND_REGION_GRID_MIGRATION_SCHEMA_VERSION
                    && hasStoredVisualization
                    ? "anchor_legacy"
                    : defaults.visualization.height_reference,
            ),
            anchor: particleAnchor(visualization.anchor, defaults.visualization.anchor),
            chunk_debug_enabled: bool(
                visualization.chunk_debug_enabled,
                defaults.visualization.chunk_debug_enabled,
            ),
            chunk_debug_height_offset: clamp(
                visualization.chunk_debug_height_offset,
                defaults.visualization.chunk_debug_height_offset,
                -20,
                20,
            ),
            chunk_debug_hero_probe: visualization.chunk_debug_hero_probe === true
                || (
                    visualization.chunk_debug_hero_probe == null
                    && (
                        visualization as typeof visualization & {
                            chunk_debug_grid_anchor?: unknown;
                        }
                    ).chunk_debug_grid_anchor === "hero"
                ),
            chunk_debug_effective_zones: visualization.chunk_debug_effective_zones === true,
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
            indicator_share: clamp(
                visualization.indicator_share,
                defaults.visualization.indicator_share,
                0,
                1,
            ),
            indicator_threshold: clamp(
                visualization.indicator_threshold,
                defaults.visualization.indicator_threshold,
                0,
                0.99,
            ),
            layer_color_mix: clamp(
                visualization.layer_color_mix,
                sourceSchema < WORLD_WIND_REGION_GRID_MIGRATION_SCHEMA_VERSION
                    && hasStoredVisualization
                    ? 0
                    : defaults.visualization.layer_color_mix,
                0,
                1,
            ),
            orb_light: clamp(
                visualization.orb_light,
                defaults.visualization.orb_light,
                0,
                2,
            ),
            orb_rim: clamp(
                visualization.orb_rim,
                defaults.visualization.orb_rim,
                0,
                1,
            ),
            orb_emission: clamp(
                visualization.orb_emission,
                defaults.visualization.orb_emission,
                0,
                3,
            ),
            color_low: color(visualization.color_low, defaults.visualization.color_low),
            color_high: color(visualization.color_high, defaults.visualization.color_high),
        },
        region_grid: {
            regions: {
                ground: normalizeRegion(
                    regionGridRegions.ground,
                    defaults.region_grid.regions.ground,
                ),
                mid: normalizeRegion(
                    regionGridRegions.mid,
                    defaults.region_grid.regions.mid,
                ),
                sky: normalizeRegion(
                    regionGridRegions.sky,
                    defaults.region_grid.regions.sky,
                ),
            },
            residency: {
                near_window: regionNearWindow,
                mid_window: regionMidWindow,
                far_window: regionFarWindow,
                preload_window: regionPreloadWindow,
                hysteresis_cells: regionHysteresisCells,
                swept_preload_max_cells: regionSweptPreloadMaxCells,
            },
            debug: {
                selected_region: regionId(
                    regionGridDebug.selected_region,
                    defaults.region_grid.debug.selected_region,
                ),
                show_all_regions: bool(
                    regionGridDebug.show_all_regions,
                    defaults.region_grid.debug.show_all_regions,
                ),
                show_planned: bool(
                    regionGridDebug.show_planned,
                    defaults.region_grid.debug.show_planned,
                ),
                show_focus_cell: bool(
                    regionGridDebug.show_focus_cell,
                    defaults.region_grid.debug.show_focus_cell,
                ),
                show_residency_cells: showResidencyCells,
                show_residency: showResidencyCells,
                show_origin: bool(
                    regionGridDebug.show_origin,
                    defaults.region_grid.debug.show_origin,
                ),
                color_by: regionDebugColorBy(
                    regionGridDebug.color_by,
                    defaults.region_grid.debug.color_by,
                ),
                sample_color_by: regionSampleColorBy(
                    regionGridDebug.sample_color_by,
                    sampleColorFallback,
                ),
                depth_mode: regionDepthMode(
                    regionGridDebug.depth_mode,
                    defaults.region_grid.debug.depth_mode,
                ),
            },
        },
        debug: {
            enabled: bool(debug.enabled, legacyVectorDisplay || defaults.debug.enabled),
            map_density_enabled: bool(debug.map_density_enabled, legacyMapEnabled),
            map_vectors_enabled: bool(debug.map_vectors_enabled, legacyMapEnabled),
            map_surface_enabled: bool(debug.map_surface_enabled, defaults.debug.map_surface_enabled),
            map_grass_enabled: bool(debug.map_grass_enabled, defaults.debug.map_grass_enabled),
            map_cloud_enabled: bool(debug.map_cloud_enabled, defaults.debug.map_cloud_enabled),
            map_trees_enabled: bool(debug.map_trees_enabled, defaults.debug.map_trees_enabled),
            source: debugSource(debug.source, defaults.debug.source),
            slice: debugSlice(debug.slice, defaults.debug.slice),
            slice_height: clamp(debug.slice_height, defaults.debug.slice_height, -500, 500),
            scene_grid_xz: normalizeOddInt(
                debug.scene_grid_xz ?? debug.grid_xz,
                defaults.debug.scene_grid_xz,
                1,
                15,
            ),
            scene_grid_y: normalizeOddInt(
                debug.scene_grid_y ?? debug.grid_y,
                defaults.debug.scene_grid_y,
                1,
                7,
            ),
            scene_scope: debugSceneScope(
                debug.scene_scope,
                defaults.debug.scene_scope,
            ),
            scene_depth_mode: sceneDepthMode(
                debug.scene_depth_mode,
                sourceSchema < 6 && hasStoredDebug
                    ? "xray"
                    : defaults.debug.scene_depth_mode,
            ),
            scene_window_chunks: normalizeOddInt(
                debug.scene_window_chunks ?? visualization.window_chunks,
                defaults.debug.scene_window_chunks,
                1,
                31,
            ),
            scene_min_height: sceneMinHeight,
            scene_max_height: sceneMaxHeight,
            map_grid_xz: normalizeOddInt(
                debug.map_grid_xz ?? debug.grid_xz,
                defaults.debug.map_grid_xz,
                1,
                31,
            ),
            vector_scale: clamp(debug.vector_scale, defaults.debug.vector_scale, 0, 10),
            map_vector_scale: clamp(
                debug.map_vector_scale ?? debug.vector_scale,
                defaults.debug.map_vector_scale,
                0,
                10,
            ),
            map_flow_enabled: bool(debug.map_flow_enabled, defaults.debug.map_flow_enabled),
            map_flow_speed: clamp(
                debug.map_flow_speed,
                defaults.debug.map_flow_speed,
                0,
                4,
            ),
            density_points: clampInt(debug.density_points, defaults.debug.density_points, 1, 16),
            density_size: clamp(debug.density_size, defaults.debug.density_size, 0.02, 0.8),
            density_opacity: clamp(debug.density_opacity, defaults.debug.density_opacity, 0, 1),
            density_jitter: clamp(debug.density_jitter, defaults.debug.density_jitter, 0, 1),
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
    const verticalProfiles = asRecord(target.vertical_profiles) as WorldWindConfig["vertical_profiles"];
    const surfaceProfile = asRecord(verticalProfiles.surface) as WorldWindVerticalProfileConfig;
    const airProfile = asRecord(verticalProfiles.air) as WorldWindVerticalProfileConfig;
    const cloudProfile = asRecord(verticalProfiles.cloud) as WorldWindVerticalProfileConfig;
    const consumers = asRecord(target.consumers) as WorldWindConfig["consumers"];
    const visualization = asRecord(target.visualization) as WorldWindConfig["visualization"];
    const regionGrid = asRecord(target.region_grid) as WorldWindRegionGridConfig;
    const regions = asRecord(regionGrid.regions) as WorldWindRegionGridConfig["regions"];
    const groundRegion = asRecord(regions.ground) as WorldWindRegionConfig;
    const midRegion = asRecord(regions.mid) as WorldWindRegionConfig;
    const skyRegion = asRecord(regions.sky) as WorldWindRegionConfig;
    const regionResidency = asRecord(
        regionGrid.residency,
    ) as WorldWindRegionGridConfig["residency"];
    const regionDebug = asRecord(regionGrid.debug) as WorldWindRegionGridConfig["debug"];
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
    Object.assign(surfaceProfile, next.vertical_profiles.surface);
    Object.assign(airProfile, next.vertical_profiles.air);
    Object.assign(cloudProfile, next.vertical_profiles.cloud);
    Object.assign(verticalProfiles, next.vertical_profiles);
    Object.assign(consumers, next.consumers);
    Object.assign(visualization, next.visualization);
    Object.assign(groundRegion, next.region_grid.regions.ground);
    Object.assign(midRegion, next.region_grid.regions.mid);
    Object.assign(skyRegion, next.region_grid.regions.sky);
    Object.assign(regions, next.region_grid.regions);
    Object.assign(regionResidency, next.region_grid.residency);
    Object.assign(regionDebug, next.region_grid.debug);
    Object.assign(regionGrid, next.region_grid);
    Object.assign(debug, next.debug);

    target.base = base;
    target.gust = gust;
    target.noise = noise;
    target.density = density;
    target.vertical_profiles = verticalProfiles;
    target.vertical_profiles.surface = surfaceProfile;
    target.vertical_profiles.air = airProfile;
    target.vertical_profiles.cloud = cloudProfile;
    target.consumers = consumers;
    target.visualization = visualization;
    target.region_grid = regionGrid;
    target.region_grid.regions = regions;
    target.region_grid.regions.ground = groundRegion;
    target.region_grid.regions.mid = midRegion;
    target.region_grid.regions.sky = skyRegion;
    target.region_grid.residency = regionResidency;
    target.region_grid.debug = regionDebug;
    target.debug = debug;
    for (const id of WORLD_WIND_CONSUMER_IDS) target.consumers[id] = consumerRefs[id];
    return target;
}
