import {
    cloneCurve,
    CURVE_PRESETS,
    curveFromUnknown,
    type Curve4,
    type CurvePresetName,
} from "../../../../base/tweakpane/MotionCurve";

export type HeroSpiritAmount = "4k" | "8k" | "16k" | "32k" | "65k" | "131k" | "252k" | "524k" | "1m" | "2m" | "4m";
export type HeroSpiritMotionQuality = "best" | "high" | "medium" | "low";
export type HeroSpiritEmitterMode = "point" | "surface";
export type HeroSpiritMode = "legacy" | "surface_dissolve";
export type HeroSpiritTrajectoryMode = "soft" | "balanced" | "physical";
export type HeroSpiritBirdMaterialMode = "unchanged" | "spirit_dither";
export type HeroSpiritVisualStyle = "custom" | "spirit" | "fire" | "ice";
export type HeroSpiritCloudInteractionMode = "off" | "depth_hash" | "depth_composite";
export type HeroSpiritInterval = { min: number; max: number };
export type HeroSpiritActivationMode = "flight" | "flight_smooth" | "flight_speed";
export type HeroSpiritActivationSpeedSource = "self" | "total" | "relative_air";
export type HeroSpiritActivationFinishMode = "natural_tail" | "at_landing";
export type HeroSpiritMotionSyncMode = "stylized" | "world_locked";
export type HeroSpiritTrailSolverMode = "legacy" | "spirit" | "volume_flow";

export const HERO_SPIRIT_SCHEMA_VERSION = 9;

export type HeroSpiritActivationConfig = {
    mode: HeroSpiritActivationMode;
    speed_source: HeroSpiritActivationSpeedSource;
    speed_range: HeroSpiritInterval;
    speed_mix: number;
    rise_time: number;
    fall_time: number;
    start_delay: number;
    finish_mode: HeroSpiritActivationFinishMode;
    curve_preset: CurvePresetName;
    curve: Curve4;
};

export type HeroSpiritMotionSyncConfig = {
    mode: HeroSpiritMotionSyncMode;
    /** Только внешний ветер и будущие факторы среды; перенос WorldField сюда не подмешивается. */
    external_mix: number;
    /** Доля фактического движения птицы в направленном переносе Spirit. */
    movement_mix: number;
    /** Доля компенсации переноса WorldField: 0 следует локальному кадру, 1 сохраняет world position. */
    world_lock: number;
    release_inherit: number;
};

export type HeroSpiritTrailSolverConfig = {
    mode: HeroSpiritTrailSolverMode;
    /** Wall-time переход от скорости Peel к выбранному полю свободного потока. */
    handoff_time: number;
    /** Пространственный масштаб общего связного Curl-поля. */
    curl_scale: number;
    /** Прямая скорость, которую Curl-поле вносит после Peel. */
    curl_strength: number;
    /** Независимая wall-time скорость Curl-поля; lifetime её не масштабирует. */
    noise_time_scale: number;
    /** Persistence Curl в начале released Trail. */
    persistence_start: number;
    /** Persistence Curl к концу lifetime частицы. */
    persistence_end: number;
    /** Скорость отклика velocity на поле выбранного solver. */
    response: number;
    spirit: {
        attraction: number;
        attraction_inner: number;
        attraction_outer: number;
    };
    volume_flow: {
        /** Одноразовая скорость вдоль направления схода; после detach направление птицы больше не читается. */
        base_flow: number;
    };
};

export type HeroSpiritCloudInteractionConfig = {
    mode: HeroSpiritCloudInteractionMode;
    hash_coverage: number;
    hash_alpha_cutoff: number;
    composite_scale: number;
    depth_dilate: number;
    occlusion_strength: number;
    depth_bias: number;
};

export type HeroSpiritAmountInfo = {
    width: number;
    height: number;
    radius: number;
};

export const HERO_SPIRIT_AMOUNT_MAP: Record<HeroSpiritAmount, HeroSpiritAmountInfo> = {
    "4k": { width: 64, height: 64, radius: 0.29 },
    "8k": { width: 128, height: 64, radius: 0.42 },
    "16k": { width: 128, height: 128, radius: 0.48 },
    "32k": { width: 256, height: 128, radius: 0.55 },
    "65k": { width: 256, height: 256, radius: 0.6 },
    "131k": { width: 512, height: 256, radius: 0.85 },
    "252k": { width: 512, height: 512, radius: 1.2 },
    "524k": { width: 1024, height: 512, radius: 1.4 },
    "1m": { width: 1024, height: 1024, radius: 1.6 },
    "2m": { width: 2048, height: 1024, radius: 2 },
    "4m": { width: 2048, height: 2048, radius: 2.5 },
};

export const HERO_SPIRIT_MOTION_QUALITY_SCALE: Record<HeroSpiritMotionQuality, number> = {
    best: 1,
    high: 0.5,
    medium: 1 / 3,
    low: 0.25,
};

export type HeroSpiritConfig = {
    schema_version: number;
    enabled: boolean;
    flight_only: boolean;
    mode: HeroSpiritMode;
    activation: HeroSpiritActivationConfig;
    motion_sync: HeroSpiritMotionSyncConfig;
    trail_solver: HeroSpiritTrailSolverConfig;
    emitter: {
        mode: HeroSpiritEmitterMode;
        follow: boolean;
        debug: boolean;
        offset_right: number;
        offset_up: number;
        offset_back: number;
        scale: number;
        reset_distance: number;
        surface_anchors: number;
        surface_offset: number;
    };
    generator: {
        emission_rate: number;
        spawn_delay: HeroSpiritInterval;
        lifetime: HeroSpiritInterval;
        start_ramp: number;
    };
    surface_flow: {
        /** @deprecated Transitional storage mirror. `mode` is the only runtime owner. */
        enabled: boolean;
        debug: boolean;
        coverage_samples: number;
        source_offset: number;
        duration: number;
        coat_fraction: number;
        follow: number;
        tangent_wind: number;
        slide: number;
        lift: number;
        clearance: number;
        jitter: number;
        curl_force: number;
        start_size: number;
        trajectory: HeroSpiritTrajectoryMode;
        speed_influence: number;
        vertical_influence: number;
        flow_smoothing: number;
        trail_drag: number;
        wind_influence: number;
        trail_curl_force: number;
        guide_strength: number;
        trail_seconds: number;
        lane_retention: number;
        guide_delay: number;
        source_color_mix: number;
        shell_opacity: number;
        release_curve_preset: CurvePresetName;
        release_curve: Curve4;
    };
    simulator: {
        amount: HeroSpiritAmount;
        speed: number;
        radius: number;
        curlSize: number;
        attraction: number;
        attach_time: number;
        surface_follow: number;
        detach_speed: number;
        spread: number;
        velocity_inherit: number;
        air_drag: number;
        wind_influence: number;
        relative_wind: number;
        curl_force: number;
        guide_strength: number;
        trail_seconds: number;
    };
    rendering: {
        style: HeroSpiritVisualStyle;
        emissive_intensity: number;
        shadowDarkness: number;
        useTriangleParticles: boolean;
        color1: string;
        color2: string;
        bgColor: string;
        particle_size: number;
        opacity: number;
    };
    bird_material: {
        mode: HeroSpiritBirdMaterialMode;
        opacity: number;
        tint: string;
        tint_mix: number;
        glow: number;
        dither_scale: number;
    };
    cloud_interaction: HeroSpiritCloudInteractionConfig;
    postprocessing: {
        fxaa: boolean;
        motionBlur: boolean;
        motionBlurPause: boolean;
        motionBlurQuality: HeroSpiritMotionQuality;
        motionMaxDistance: number;
        motionMultiplier: number;
        bloom: boolean;
        bloomRadius: number;
        bloomAmount: number;
    };
};

export type HeroSpiritQuickPatch = {
    mode?: HeroSpiritMode;
    activation_mode?: HeroSpiritActivationMode;
    activation_speed_source?: HeroSpiritActivationSpeedSource;
    activation_speed_range?: HeroSpiritInterval;
    activation_speed_mix?: number;
    activation_rise_time?: number;
    activation_fall_time?: number;
    activation_start_delay?: number;
    activation_finish_mode?: HeroSpiritActivationFinishMode;
    activation_curve_preset?: CurvePresetName;
    activation_curve?: Curve4;
    motion_sync_mode?: HeroSpiritMotionSyncMode;
    motion_external_mix?: number;
    motion_movement_mix?: number;
    motion_world_lock?: number;
    motion_release_inherit?: number;
    trail_solver_mode?: HeroSpiritTrailSolverMode;
    trail_handoff_time?: number;
    trail_curl_strength?: number;
    trail_curl_scale?: number;
    trail_noise_time_scale?: number;
    trail_spirit_attraction?: number;
    trail_volume_base_flow?: number;
    surface_duration?: number;
    emission_rate?: number;
    simulator_amount?: HeroSpiritAmount;
    spawn_delay?: HeroSpiritInterval;
    lifetime?: HeroSpiritInterval;
    relative_wind?: number;
    spread?: number;
    particle_size?: number;
    opacity?: number;
    color1?: string;
    color2?: string;
    surface_flow_enabled?: boolean;
    bird_material_mode?: HeroSpiritBirdMaterialMode;
};

const clampNumber = (value: unknown, fallback: number, min: number, max: number) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : fallback;
};

const asRecord = (value: unknown): Record<string, any> => {
    return value && typeof value === "object" ? value as Record<string, any> : {};
};

const asColor = (value: unknown, fallback: string) => {
    return typeof value === "string" && value.length > 0 ? value : fallback;
};

const normalizeInterval = (
    value: unknown,
    fallback: HeroSpiritInterval,
    min: number,
    max: number,
): HeroSpiritInterval => {
    const source = asRecord(value);
    const left = clampNumber(source.min, fallback.min, min, max);
    const right = clampNumber(source.max, fallback.max, min, max);
    return { min: Math.min(left, right), max: Math.max(left, right) };
};

export function createHeroSpiritConfig(): HeroSpiritConfig {
    return {
        schema_version: HERO_SPIRIT_SCHEMA_VERSION,
        enabled: true,
        flight_only: true,
        mode: "surface_dissolve",
        activation: {
            mode: "flight_smooth",
            speed_source: "self",
            speed_range: { min: 0.3, max: 2.5 },
            speed_mix: 0.35,
            rise_time: 1.1,
            fall_time: 0.75,
            start_delay: 0,
            finish_mode: "natural_tail",
            curve_preset: "ease_in_out",
            curve: cloneCurve(CURVE_PRESETS.ease_in_out),
        },
        motion_sync: {
            mode: "stylized",
            external_mix: 1,
            movement_mix: 0.35,
            world_lock: 1,
            release_inherit: 0,
        },
        trail_solver: {
            mode: "spirit",
            handoff_time: 0.18,
            curl_scale: 0.018,
            curl_strength: 0.55,
            noise_time_scale: 0.25,
            persistence_start: 0.1,
            persistence_end: 0.2,
            response: 8,
            spirit: {
                attraction: 0.35,
                attraction_inner: 0.08,
                attraction_outer: 1.8,
            },
            volume_flow: {
                base_flow: 0.6,
            },
        },
        emitter: {
            mode: "surface",
            follow: true,
            debug: false,
            offset_right: 0,
            offset_up: 0,
            offset_back: 0.02,
            scale: 1,
            reset_distance: 3,
            surface_anchors: 2048,
            surface_offset: 0.002,
        },
        generator: {
            emission_rate: 0.45,
            spawn_delay: { min: 0.06, max: 0.24 },
            lifetime: { min: 1.2, max: 1.8 },
            start_ramp: 0.4,
        },
        surface_flow: {
            enabled: true,
            debug: false,
            coverage_samples: 2048,
            source_offset: 0.001,
            duration: 1.15,
            coat_fraction: 0.6,
            follow: 0.995,
            tangent_wind: 0.04,
            slide: 0.008,
            lift: 0.002,
            clearance: 0.003,
            jitter: 0.12,
            curl_force: 0.025,
            start_size: 0.5,
            trajectory: "soft",
            speed_influence: 0.18,
            vertical_influence: 0.04,
            flow_smoothing: 0.92,
            trail_drag: 0.55,
            wind_influence: 0.12,
            trail_curl_force: 0.025,
            guide_strength: 0.08,
            trail_seconds: 0.8,
            lane_retention: 1,
            guide_delay: 0.45,
            source_color_mix: 1,
            shell_opacity: 0.45,
            release_curve_preset: "ease_in_out",
            release_curve: cloneCurve(CURVE_PRESETS.ease_in_out),
        },
        simulator: {
            amount: "32k",
            speed: 0.65,
            radius: HERO_SPIRIT_AMOUNT_MAP["32k"].radius,
            curlSize: 0.012,
            attraction: 0.18,
            attach_time: 0.04,
            surface_follow: 0.92,
            detach_speed: 0.08,
            spread: 0.045,
            velocity_inherit: 0.08,
            air_drag: 2.2,
            wind_influence: 1,
            relative_wind: 0.32,
            curl_force: 0.22,
            guide_strength: 0.1,
            trail_seconds: 0.9,
        },
        rendering: {
            style: "spirit",
            emissive_intensity: 1,
            shadowDarkness: 0.15,
            useTriangleParticles: false,
            color1: "#e7fbff",
            color2: "#70b8dc",
            bgColor: "#343434",
            particle_size: 0.08,
            opacity: 0.34,
        },
        bird_material: {
            mode: "spirit_dither",
            opacity: 0.82,
            tint: "#cdefff",
            tint_mix: 0.12,
            glow: 0.03,
            dither_scale: 320,
        },
        cloud_interaction: {
            mode: "off",
            hash_coverage: 0.22,
            hash_alpha_cutoff: 0.06,
            composite_scale: 1,
            depth_dilate: 1,
            occlusion_strength: 1,
            depth_bias: 0.0005,
        },
        postprocessing: {
            fxaa: false,
            motionBlur: false,
            motionBlurPause: false,
            motionBlurQuality: "medium",
            motionMaxDistance: 120,
            motionMultiplier: 7,
            bloom: false,
            bloomRadius: 1.3,
            bloomAmount: 0,
        },
    };
}

export function normalizeHeroSpiritConfig(input: unknown): HeroSpiritConfig {
    const defaults = createHeroSpiritConfig();
    const source = asRecord(input);
    const hasActivationBlock = source.activation != null && typeof source.activation === "object";
    const activation = asRecord(source.activation);
    const motionSync = asRecord(source.motion_sync);
    const trailSolver = asRecord(source.trail_solver);
    const trailSpirit = asRecord(trailSolver.spirit);
    const trailVolumeFlow = asRecord(trailSolver.volume_flow);
    const emitter = asRecord(source.emitter);
    const generator = asRecord(source.generator);
    const surfaceFlow = asRecord(source.surface_flow);
    const simulator = asRecord(source.simulator);
    const rendering = asRecord(source.rendering);
    const birdMaterial = asRecord(source.bird_material);
    // Старые hero_spirit_config_v5 не содержат этот блок и безопасно
    // мигрируют в `off`, не меняя прежний cloud/Spirit composite.
    const cloudInteraction = asRecord(source.cloud_interaction);
    const postprocessing = asRecord(source.postprocessing);
    const amount = typeof simulator.amount === "string" && simulator.amount in HERO_SPIRIT_AMOUNT_MAP
        ? simulator.amount as HeroSpiritAmount
        : defaults.simulator.amount;
    const motionQuality = typeof postprocessing.motionBlurQuality === "string"
        && postprocessing.motionBlurQuality in HERO_SPIRIT_MOTION_QUALITY_SCALE
        ? postprocessing.motionBlurQuality as HeroSpiritMotionQuality
        : defaults.postprocessing.motionBlurQuality;
    const emitterMode = emitter.mode === "point" || emitter.mode === "surface"
        ? emitter.mode as HeroSpiritEmitterMode
        : defaults.emitter.mode;
    const birdMaterialMode = birdMaterial.mode === "unchanged" || birdMaterial.mode === "spirit_dither"
        ? birdMaterial.mode as HeroSpiritBirdMaterialMode
        : defaults.bird_material.mode;
    const cloudInteractionMode: HeroSpiritCloudInteractionMode = cloudInteraction.mode === "depth_hash"
        || cloudInteraction.mode === "depth_composite"
        || cloudInteraction.mode === "off"
        ? cloudInteraction.mode
        : defaults.cloud_interaction.mode;
    const visualStyle = rendering.style === "spirit"
        || rendering.style === "fire"
        || rendering.style === "ice"
        || rendering.style === "custom"
        ? rendering.style as HeroSpiritVisualStyle
        : defaults.rendering.style;
    const releaseCurvePreset = typeof surfaceFlow.release_curve_preset === "string"
        && (surfaceFlow.release_curve_preset === "custom" || surfaceFlow.release_curve_preset in CURVE_PRESETS)
        ? surfaceFlow.release_curve_preset as CurvePresetName
        : defaults.surface_flow.release_curve_preset;
    const activationCurvePreset = typeof activation.curve_preset === "string"
        && (activation.curve_preset === "custom" || activation.curve_preset in CURVE_PRESETS)
        ? activation.curve_preset as CurvePresetName
        : defaults.activation.curve_preset;
    const activationCurve = activationCurvePreset === "custom"
        ? curveFromUnknown(activation.curve, defaults.activation.curve)
        : cloneCurve(CURVE_PRESETS[activationCurvePreset] ?? CURVE_PRESETS.ease_in_out);
    const activationMode: HeroSpiritActivationMode = activation.mode === "flight"
        || activation.mode === "flight_smooth"
        || activation.mode === "flight_speed"
        ? activation.mode
        : hasActivationBlock ? defaults.activation.mode : "flight";
    const activationSpeedSource: HeroSpiritActivationSpeedSource = activation.speed_source === "self"
        || activation.speed_source === "total"
        || activation.speed_source === "relative_air"
        ? activation.speed_source
        : defaults.activation.speed_source;
    const activationFinishMode: HeroSpiritActivationFinishMode = activation.finish_mode === "natural_tail"
        || activation.finish_mode === "at_landing"
        ? activation.finish_mode
        : defaults.activation.finish_mode;
    const motionSyncMode: HeroSpiritMotionSyncMode = motionSync.mode === "stylized"
        || motionSync.mode === "world_locked"
        ? motionSync.mode
        : defaults.motion_sync.mode;
    const trailSolverMode: HeroSpiritTrailSolverMode = trailSolver.mode === "legacy"
        || trailSolver.mode === "spirit"
        || trailSolver.mode === "volume_flow"
        ? trailSolver.mode
        : defaults.trail_solver.mode;
    const trailAttractionInner = clampNumber(
        trailSpirit.attraction_inner,
        defaults.trail_solver.spirit.attraction_inner,
        0,
        20,
    );
    const trailAttractionOuter = Math.min(20, Math.max(
        trailAttractionInner + 0.001,
        clampNumber(
            trailSpirit.attraction_outer,
            defaults.trail_solver.spirit.attraction_outer,
            0,
            20,
        ),
    ));
    const mode: HeroSpiritMode = source.mode === "legacy" || source.mode === "surface_dissolve"
        ? source.mode
        : surfaceFlow.enabled === true ? "surface_dissolve" : "legacy";
    const trajectory: HeroSpiritTrajectoryMode = surfaceFlow.trajectory === "soft"
        || surfaceFlow.trajectory === "balanced"
        || surfaceFlow.trajectory === "physical"
        ? surfaceFlow.trajectory
        : defaults.surface_flow.trajectory;

    return {
        schema_version: HERO_SPIRIT_SCHEMA_VERSION,
        enabled: source.enabled !== false,
        // Spirit — полётный эффект. Legacy false больше не возвращает частицы
        // на стоящую птицу, но поле сохраняется для совместимости storage.
        flight_only: true,
        mode,
        activation: {
            mode: activationMode,
            speed_source: activationSpeedSource,
            speed_range: normalizeInterval(activation.speed_range, defaults.activation.speed_range, 0, 20),
            speed_mix: clampNumber(activation.speed_mix, defaults.activation.speed_mix, 0, 1),
            rise_time: clampNumber(activation.rise_time, defaults.activation.rise_time, 0, 8),
            fall_time: clampNumber(activation.fall_time, defaults.activation.fall_time, 0, 8),
            start_delay: clampNumber(activation.start_delay, defaults.activation.start_delay, 0, 5),
            finish_mode: activationFinishMode,
            curve_preset: activationCurvePreset,
            curve: activationCurve,
        },
        motion_sync: {
            mode: motionSyncMode,
            external_mix: clampNumber(motionSync.external_mix, defaults.motion_sync.external_mix, 0, 1),
            movement_mix: clampNumber(motionSync.movement_mix, defaults.motion_sync.movement_mix, 0, 1),
            world_lock: clampNumber(motionSync.world_lock, defaults.motion_sync.world_lock, 0, 1),
            release_inherit: clampNumber(
                motionSync.release_inherit,
                defaults.motion_sync.release_inherit,
                0,
                1,
            ),
        },
        trail_solver: {
            mode: trailSolverMode,
            handoff_time: clampNumber(
                trailSolver.handoff_time,
                defaults.trail_solver.handoff_time,
                0,
                2,
            ),
            curl_scale: clampNumber(
                trailSolver.curl_scale,
                defaults.trail_solver.curl_scale,
                0.001,
                0.2,
            ),
            curl_strength: clampNumber(
                trailSolver.curl_strength,
                defaults.trail_solver.curl_strength,
                0,
                5,
            ),
            noise_time_scale: clampNumber(
                trailSolver.noise_time_scale,
                defaults.trail_solver.noise_time_scale,
                0,
                3,
            ),
            persistence_start: clampNumber(
                trailSolver.persistence_start,
                defaults.trail_solver.persistence_start,
                0,
                1,
            ),
            persistence_end: clampNumber(
                trailSolver.persistence_end,
                defaults.trail_solver.persistence_end,
                0,
                1,
            ),
            response: clampNumber(
                trailSolver.response,
                defaults.trail_solver.response,
                0,
                30,
            ),
            spirit: {
                attraction: clampNumber(
                    trailSpirit.attraction,
                    defaults.trail_solver.spirit.attraction,
                    -2,
                    2,
                ),
                attraction_inner: trailAttractionInner,
                attraction_outer: trailAttractionOuter,
            },
            volume_flow: {
                // До schema 9 знак умножал каждый живой texel на текущую
                // Trail-направляющую. Новый solver применяет только величину
                // одноразового backward-импульса в момент Peel.
                base_flow: Math.abs(clampNumber(
                    trailVolumeFlow.base_flow,
                    defaults.trail_solver.volume_flow.base_flow,
                    -5,
                    5,
                )),
            },
        },
        emitter: {
            mode: emitterMode,
            follow: emitter.follow !== false,
            debug: emitter.debug === true,
            offset_right: clampNumber(emitter.offset_right, defaults.emitter.offset_right, -5, 5),
            offset_up: clampNumber(emitter.offset_up, defaults.emitter.offset_up, -5, 5),
            offset_back: clampNumber(emitter.offset_back, defaults.emitter.offset_back, -5, 5),
            scale: clampNumber(emitter.scale, defaults.emitter.scale, 0.05, 20),
            reset_distance: clampNumber(emitter.reset_distance, defaults.emitter.reset_distance, 0.1, 100),
            surface_anchors: Math.round(clampNumber(emitter.surface_anchors, defaults.emitter.surface_anchors, 256, 8192)),
            surface_offset: clampNumber(emitter.surface_offset, defaults.emitter.surface_offset, -0.05, 0.1),
        },
        generator: {
            emission_rate: clampNumber(generator.emission_rate, defaults.generator.emission_rate, 0.01, 3),
            spawn_delay: normalizeInterval(generator.spawn_delay, defaults.generator.spawn_delay, 0, 2),
            lifetime: normalizeInterval(generator.lifetime, defaults.generator.lifetime, 0.1, 5),
            start_ramp: clampNumber(generator.start_ramp, defaults.generator.start_ramp, 0, 5),
        },
        surface_flow: {
            enabled: mode === "surface_dissolve",
            debug: surfaceFlow.debug === true,
            coverage_samples: Math.round(clampNumber(
                surfaceFlow.coverage_samples,
                defaults.surface_flow.coverage_samples,
                256,
                8192,
            )),
            source_offset: clampNumber(
                surfaceFlow.source_offset,
                defaults.surface_flow.source_offset,
                -0.05,
                0.1,
            ),
            duration: clampNumber(surfaceFlow.duration, defaults.surface_flow.duration, 0.02, 2),
            coat_fraction: clampNumber(surfaceFlow.coat_fraction, defaults.surface_flow.coat_fraction, 0.05, 0.9),
            follow: clampNumber(surfaceFlow.follow, defaults.surface_flow.follow, 0, 1),
            tangent_wind: clampNumber(surfaceFlow.tangent_wind, defaults.surface_flow.tangent_wind, 0, 3),
            slide: clampNumber(surfaceFlow.slide, defaults.surface_flow.slide, 0, 1),
            lift: clampNumber(surfaceFlow.lift, defaults.surface_flow.lift, 0, 1),
            clearance: clampNumber(surfaceFlow.clearance, defaults.surface_flow.clearance, 0, 0.2),
            jitter: clampNumber(surfaceFlow.jitter, defaults.surface_flow.jitter, 0, 3),
            curl_force: clampNumber(surfaceFlow.curl_force, defaults.surface_flow.curl_force, 0, 5),
            start_size: clampNumber(surfaceFlow.start_size, defaults.surface_flow.start_size, 0.02, 1),
            trajectory,
            speed_influence: clampNumber(surfaceFlow.speed_influence, defaults.surface_flow.speed_influence, 0, 2),
            vertical_influence: clampNumber(surfaceFlow.vertical_influence, defaults.surface_flow.vertical_influence, 0, 1),
            flow_smoothing: clampNumber(surfaceFlow.flow_smoothing, defaults.surface_flow.flow_smoothing, 0, 1),
            trail_drag: clampNumber(surfaceFlow.trail_drag, defaults.surface_flow.trail_drag, 0, 20),
            wind_influence: clampNumber(surfaceFlow.wind_influence, defaults.surface_flow.wind_influence, 0, 4),
            trail_curl_force: clampNumber(surfaceFlow.trail_curl_force, defaults.surface_flow.trail_curl_force, 0, 5),
            guide_strength: clampNumber(surfaceFlow.guide_strength, defaults.surface_flow.guide_strength, 0, 5),
            trail_seconds: clampNumber(surfaceFlow.trail_seconds, defaults.surface_flow.trail_seconds, 0.1, 5),
            lane_retention: clampNumber(surfaceFlow.lane_retention, defaults.surface_flow.lane_retention, 0, 1),
            guide_delay: clampNumber(surfaceFlow.guide_delay, defaults.surface_flow.guide_delay, 0, 2),
            source_color_mix: clampNumber(surfaceFlow.source_color_mix, defaults.surface_flow.source_color_mix, 0, 1),
            shell_opacity: clampNumber(surfaceFlow.shell_opacity, defaults.surface_flow.shell_opacity, 0, 1),
            release_curve_preset: releaseCurvePreset,
            release_curve: curveFromUnknown(surfaceFlow.release_curve, defaults.surface_flow.release_curve),
        },
        simulator: {
            amount,
            speed: clampNumber(simulator.speed, defaults.simulator.speed, 0, 3),
            radius: clampNumber(simulator.radius, HERO_SPIRIT_AMOUNT_MAP[amount].radius, 0.2, 3),
            curlSize: clampNumber(simulator.curlSize, defaults.simulator.curlSize, 0.001, 0.05),
            attraction: clampNumber(simulator.attraction, defaults.simulator.attraction, -2, 2),
            attach_time: clampNumber(simulator.attach_time, defaults.simulator.attach_time, 0, 2),
            surface_follow: clampNumber(simulator.surface_follow, defaults.simulator.surface_follow, 0, 1),
            detach_speed: clampNumber(simulator.detach_speed, defaults.simulator.detach_speed, 0, 3),
            spread: clampNumber(simulator.spread, defaults.simulator.spread, 0, 3),
            velocity_inherit: clampNumber(simulator.velocity_inherit, defaults.simulator.velocity_inherit, 0, 2),
            air_drag: clampNumber(simulator.air_drag, defaults.simulator.air_drag, 0, 20),
            wind_influence: clampNumber(simulator.wind_influence, defaults.simulator.wind_influence, 0, 4),
            relative_wind: clampNumber(simulator.relative_wind, defaults.simulator.relative_wind, 0, 3),
            curl_force: clampNumber(simulator.curl_force, defaults.simulator.curl_force, 0, 5),
            guide_strength: clampNumber(simulator.guide_strength, defaults.simulator.guide_strength, 0, 5),
            trail_seconds: clampNumber(simulator.trail_seconds, defaults.simulator.trail_seconds, 0.1, 5),
        },
        rendering: {
            style: visualStyle,
            emissive_intensity: clampNumber(rendering.emissive_intensity, defaults.rendering.emissive_intensity, 0, 6),
            shadowDarkness: clampNumber(rendering.shadowDarkness, defaults.rendering.shadowDarkness, 0, 1),
            useTriangleParticles: rendering.useTriangleParticles === true,
            color1: asColor(rendering.color1, defaults.rendering.color1),
            color2: asColor(rendering.color2, defaults.rendering.color2),
            bgColor: asColor(rendering.bgColor, defaults.rendering.bgColor),
            particle_size: clampNumber(rendering.particle_size, defaults.rendering.particle_size, 0.005, 5),
            opacity: clampNumber(rendering.opacity, defaults.rendering.opacity, 0.01, 1),
        },
        bird_material: {
            mode: birdMaterialMode,
            opacity: clampNumber(birdMaterial.opacity, defaults.bird_material.opacity, 0.05, 1),
            tint: asColor(birdMaterial.tint, defaults.bird_material.tint),
            tint_mix: clampNumber(birdMaterial.tint_mix, defaults.bird_material.tint_mix, 0, 1),
            glow: clampNumber(birdMaterial.glow, defaults.bird_material.glow, 0, 2),
            dither_scale: clampNumber(birdMaterial.dither_scale, defaults.bird_material.dither_scale, 1, 1000),
        },
        cloud_interaction: {
            mode: cloudInteractionMode,
            hash_coverage: clampNumber(
                cloudInteraction.hash_coverage,
                defaults.cloud_interaction.hash_coverage,
                0,
                1,
            ),
            hash_alpha_cutoff: clampNumber(
                cloudInteraction.hash_alpha_cutoff,
                defaults.cloud_interaction.hash_alpha_cutoff,
                0,
                1,
            ),
            composite_scale: clampNumber(
                cloudInteraction.composite_scale,
                defaults.cloud_interaction.composite_scale,
                0.5,
                1,
            ),
            depth_dilate: clampNumber(
                cloudInteraction.depth_dilate,
                defaults.cloud_interaction.depth_dilate,
                0,
                2,
            ),
            occlusion_strength: clampNumber(
                cloudInteraction.occlusion_strength,
                defaults.cloud_interaction.occlusion_strength,
                0,
                1,
            ),
            depth_bias: clampNumber(
                cloudInteraction.depth_bias,
                defaults.cloud_interaction.depth_bias,
                0,
                0.01,
            ),
        },
        postprocessing: {
            fxaa: postprocessing.fxaa === true,
            motionBlur: postprocessing.motionBlur === true,
            motionBlurPause: postprocessing.motionBlurPause === true,
            motionBlurQuality: motionQuality,
            motionMaxDistance: clampNumber(postprocessing.motionMaxDistance, defaults.postprocessing.motionMaxDistance, 1, 300),
            motionMultiplier: clampNumber(postprocessing.motionMultiplier, defaults.postprocessing.motionMultiplier, 0.1, 15),
            bloom: postprocessing.bloom !== false,
            bloomRadius: clampNumber(postprocessing.bloomRadius, defaults.postprocessing.bloomRadius, 0, 3),
            bloomAmount: clampNumber(postprocessing.bloomAmount, defaults.postprocessing.bloomAmount, 0, 3),
        },
    };
}
